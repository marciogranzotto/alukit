import { join } from "node:path";
import type { CatalogSet } from "#catalog/link.ts";
import { BUILTIN_DIR } from "#catalog/open.ts";
import { applyBatch } from "../commands/apply.ts";
import type { RawDoc } from "../commands/types.ts";
import { catalogItems, type ItemSource } from "../items.ts";
import { pinLock } from "../lock/pin.ts";
import { documentRefs } from "../lock/refs.ts";
import { openLiveCatalogs } from "../project/open.ts";
import type { Vec2 } from "../section-properties.ts";
import { FIXTURES, latticeBatch, withOutline } from "../testing.ts";
import type { PlaceGroup } from "./connector-rounds.ts";
import { barPrisms, boxPrism, type Prism } from "./convex.ts";
import { type Derived, derive } from "./derive.ts";

/**
 * The models that placing connectors is timed on (the butt connectors plan, §6), for the tests
 * only. `connector-models.test.ts` checks them and counts what they make the overlap test do, and
 * times nothing. The files that time them check them again, the same way, before they do:
 * `connectors-cost.test.ts`, and `src/server/connector-move-cost.test.ts`. `connector-probes.ts`
 * has what counts and what times.
 *
 * Every size and count below is worked out by hand from how the model is laid out, but for what
 * one overlap costs (`PAIR`), which is counted.
 */

/** What a model is made of, and what derive makes of it. */
export interface Size {
  bars: number;
  butts: number;
  /** How many records say what, such as "placed fit". */
  records: Record<string, number>;
  errors: number;
}

/** What the overlap test, `goesInto`, was asked and did. */
export interface Overlaps {
  calls: number;
  /** Those whose world boxes overlap, so that the bodies themselves were tested. */
  past: number;
  /** The directions those were tested along, and the points projected on them. */
  axes: number;
  points: number;
}

export interface Model {
  doc: RawDoc;
  size: Size;
  overlaps: Overlaps;
}

export function sizeOf(d: Derived): Size {
  const records: Record<string, number> = {};
  for (const c of d.connectors) {
    const why = c.status === "placed" ? c.by : c.status === "assumed" ? c.why : c.reason;
    records[`${c.status} ${why}`] = (records[`${c.status} ${why}`] ?? 0) + 1;
  }
  return {
    bars: d.bars.size,
    butts: Object.values(d.doc.connections).filter((c) => c.type === "butt").length,
    records,
    errors: d.diagnostics.filter((x) => x.severity === "error").length,
  };
}

/** One overlap of B38's body with a bar that runs across its empty corner, by the bar's item. */
export const PAIR = {
  /** 3 directions of the box's faces, 3 of the bar's, and 6 of two edges; 24 + 8 points. */
  "test-bc:Q40": { axes: 12, points: 384 },
  /** Its ring has 724 points, most of them round its four corners; 1,448 + 8 points. */
  "test-bc:RHS40": { axes: 1452, points: 2_114_112 },
} as const;

/** One overlap of two boxes that lie along the world axes: 12 directions, and 8 + 8 points. */
const BOXES = { axes: 12, points: 192 };

const none: Overlaps = { calls: 0, past: 0, axes: 0, points: 0 };

/** The overlaps of some pairs that each go past the box check, and of calls that don't. */
function overlaps(past: number, each: { axes: number; points: number }, others = 0): Overlaps {
  return {
    calls: past + others,
    past,
    axes: past * each.axes,
    points: past * each.points,
  };
}

const TEST = ["../../catalogs/test-bc"];

function project(name: string, bars: object, connections: object, catalogs = TEST): RawDoc {
  return { schema: "alukit.project/1", name, catalogs, bars, connections } as RawDoc;
}

const butt = (through: string, ends: string[], connector: string) => ({
  type: "butt",
  through,
  ends,
  connector,
});

/**
 * The 1,008-bar lattice (`latticeBatch`: 84 box frames and 672 butts), of the test catalog's Q40,
 * whose butts have `connector`, if any. A bracket has one place at each of their 1,344 ends: its
 * other side is past the end of the post it stands on, and its box meets no other member.
 */
export function lattice(set: CatalogSet, connector?: string): Model {
  const env = { today: "2026-11-30", live: set };
  const empty = {
    ...project("lattice", {}, {}),
    defaults: { bar: { item: "test-bc:Q40" } },
  } as RawDoc;
  const { lock } = pinLock(set, documentRefs(empty), undefined, { kind: "refresh" });
  const run = (state: Parameters<typeof applyBatch>[0], commands: object[]) => {
    const r = applyBatch(state, commands, env);
    if (!r.ok) throw new Error(JSON.stringify(r.failed));
    return r.state;
  };
  let state = run({ doc: empty, lock }, latticeBatch());
  if (connector) {
    const defaults = { butt: { connector } };
    state = run(state, [{ cmd: "setProject", args: { defaults } }]);
  }
  return {
    doc: state.doc,
    size: {
      bars: 84 * 12,
      butts: 84 * 8,
      records: connector ? { "placed fit": 84 * 8 * 2 } : {},
      errors: 0,
    },
    overlaps: none,
  };
}

/** The bracket lattice with as many bars again of `item`, far below it: only their boxes count. */
export function withFarBars(model: Model, item: string): Model {
  const bars = Object.fromEntries(
    Array.from({ length: model.size.bars }, (_, i) => {
      const [x, y] = [(i % 42) * 200, Math.floor(i / 42) * 200];
      return [`b${i + 10_001}`, { item, a: [x, y, -2000], b: [x, y, -1500] }];
    }),
  );
  const doc = { ...model.doc, bars: { ...(model.doc.bars as object), ...bars } } as RawDoc;
  return { ...model, doc, size: { ...model.size, bars: 2 * model.size.bars } };
}

/**
 * Parallel rails along X, `gap` apart, each with a row of posts 140 apart and B38 beside each: two
 * places each, which none of the others meets. Bars of `across` run over all the rails, one beside
 * each post, 5 off it and 5 off the rail, in the empty corner of every bracket on its +x side.
 * Each of those brackets' bodies goes into the bar, and its two pads are clear of the bar's box.
 * Its other side is clear, so each bracket is assumed there.
 */
export function crossed(
  { rails, posts, gap, after }: { rails: number; posts: number; gap: number; after: number },
  across: keyof typeof PAIR,
): Model {
  const x = (k: number) => 100 + 140 * k;
  const bars: Record<string, object> = {};
  const connections: Record<string, object> = {};
  let n = 0;
  const add = (item: string, a: number[], b: number[]) => {
    bars[`b${++n}`] = { item, a, b };
    return `b${n}`;
  };
  for (let j = 0; j < rails; j++) {
    const y = j * gap;
    const rail = add("test-bc:Q40", [0, y, 0], [x(posts - 1) + after, y, 0]);
    for (let k = 0; k < posts; k++) {
      const post = add("test-bc:Q40", [x(k), y, 0], [x(k), y, 300]);
      const id = `c${j * posts + k + 1}`;
      connections[id] = butt(rail, [`${post}.a`], "test-bc:B38");
    }
  }
  for (let k = 0; k < posts; k++) {
    add(across, [x(k) + 45, -50, 45], [x(k) + 45, (rails - 1) * gap + 50, 45]);
  }
  const brackets = rails * posts;
  return {
    doc: project("crossed", bars, connections),
    size: {
      bars: rails + brackets + posts,
      butts: brackets,
      records: { "assumed sides": brackets },
      errors: 0,
    },
    overlaps: overlaps(brackets, PAIR[across], 2 * brackets),
  };
}

/**
 * B38's body on the +x side of `crossed`'s first post, and the bar that runs through its empty
 * corner: new ones each time, so nothing is kept about either.
 */
export function pair(items: ItemSource, across: keyof typeof PAIR): () => [Prism, Prism] {
  const { doc } = crossed({ rails: 1, posts: 1, gap: 100, after: 100 }, across);
  const bar = derive(doc, items).bars.get("b3");
  if (!bar) throw new Error("no bar across");
  const heel = { origin: [120, 0, 20], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] } as const;
  return () => {
    const pieces = barPrisms(bar);
    if (pieces.length !== 1) throw new Error(`${across} is ${pieces.length} pieces`);
    return [
      boxPrism(heel, [
        [0, -14, 0],
        [38, 14, 38],
      ]),
      pieces[0] as Prism,
    ];
  };
}

/** Close members: 1,344 brackets, each with a bar in its empty corner on one side. */
export const DENSE = { rails: 28, posts: 48, gap: 100, after: 100 };

/**
 * A duct (a 40 x 40 tube) laid over 24 parallel rails 600 apart, close to a post on each, in the
 * brackets' empty corners. Someone might run cables or an air line so, along a conveyor or a row
 * of racks, where it is out of the way and can be clipped to every rail. No such project was
 * looked at. std's two RHS are 200 x 100, far too big for B38's 38 mm legs, so its tube is the
 * test catalog's, and so are its bars and brackets.
 */
export const DUCT = { rails: 24, posts: 1, gap: 600, after: 1000 };

/**
 * A stress case, not one that someone would build: 12 tubes side by side over four rails, each in
 * four brackets' empty corners. On its own, it is no reason to change anything.
 */
export const STRESS = { rails: 4, posts: 12, gap: 100, after: 100 };

/**
 * 1,344 posts on one rail, 180 apart, the first flush with its end. B100 reaches 100 of the 140
 * between two posts, so each post's +x place meets the next one's -x place. The first has only
 * its +x place, so it takes it, which leaves the next one only its own, and so on: 1,344 rounds.
 */
export function chain(): Model {
  const posts = 1344;
  const x = (k: number) => 20 + 180 * k;
  const bars: Record<string, object> = {
    b1: { item: "test-bc:Q40", a: [0, 0, 0], b: [x(posts - 1) + 200, 0, 0] },
  };
  const connections: Record<string, object> = {};
  for (let k = 0; k < posts; k++) {
    bars[`b${k + 2}`] = { item: "test-bc:Q40", a: [x(k), 0, 0], b: [x(k), 0, 300] };
    connections[`c${k + 1}`] = butt("b1", [`b${k + 2}.a`], "test-bc:B100");
  }
  return {
    doc: project("chain", bars, connections),
    size: { bars: posts + 1, butts: posts, records: { "placed fit": posts }, errors: 0 },
    // The pads on the rail: the first pair tried, which meet.
    overlaps: overlaps(posts - 1, BOXES),
  };
}

/** 672 rails 140 long, with a post flush with each end, whose only places meet: all clash. */
export function clashing(): Model {
  const bars: Record<string, object> = {};
  const connections: Record<string, object> = {};
  const rails = 672;
  for (let i = 0; i < rails; i++) {
    const [x0, y] = [(i % 28) * 300, Math.floor(i / 28) * 100];
    const n = 3 * i;
    const at = (x: number) => ({ item: "test-bc:Q40", a: [x, y, 0], b: [x, y, 300] });
    bars[`b${n + 1}`] = { item: "test-bc:Q40", a: [x0, y, 0], b: [x0 + 140, y, 0] };
    bars[`b${n + 2}`] = at(x0 + 20);
    bars[`b${n + 3}`] = at(x0 + 120);
    connections[`c${2 * i + 1}`] = butt(`b${n + 1}`, [`b${n + 2}.a`], "test-bc:B38");
    connections[`c${2 * i + 2}`] = butt(`b${n + 1}`, [`b${n + 3}.a`], "test-bc:B38");
  }
  return {
    doc: project("clashing", bars, connections),
    size: {
      bars: 3 * rails,
      butts: 2 * rails,
      records: { "unplaced clash": 2 * rails },
      errors: 0,
    },
    overlaps: overlaps(rails, BOXES),
  };
}

export const RHS = "std:RHS-200x100x4.75";
/** `RHS` as `smallRings` names it: the same declared box, but with a ring of 12 points. */
export const SMALL_RHS = "std:RHS-small-ring";

/**
 * A machine's base, as someone might build it: two RHS 200 x 100 beams 2 m long, 800 apart, and
 * two between them. On each long beam lies a PF40-01 rail, with three PF40-01 posts and a second
 * rail along their tops, and two PF40-01 rails join those. CT100-388 is at every T-slot joint,
 * which is where it can be fixed: above the lower rails, under the upper ones, and level with them
 * between. The RHS have no grooves, so no bracket is on them, and none of their bodies comes near
 * a bracket's box. Both are Forseti's, and the RHS is std's: nothing is from a test catalog.
 *
 * Beside the two posts near each rail's ends only one side fits, and the middle post's and the
 * joining rails' brackets have two sides.
 */
export function frame(rhs: string): Model {
  const bars: Record<string, object> = {};
  const pf = (a: number[], b: number[]) => ({ item: "forseti:PF40-01", a, b });
  const steel = (a: number[], b: number[]) => ({ item: rhs, a, b });
  const sides = [0, 800];
  const connections: Record<string, object> = {};
  let n = 0;
  let c = 0;
  const add = (bar: object) => {
    bars[`b${++n}`] = bar;
    return `b${n}`;
  };
  const join = (through: string, ends: string[]) => {
    connections[`c${++c}`] = butt(through, ends, "forseti:CT100-388");
  };
  const upper: string[] = [];
  for (const y of sides) {
    add(steel([0, y, -100], [2000, y, -100]));
    const low = add(pf([0, y, 20], [2000, y, 20]));
    const posts = [100, 1000, 1900].map((x) => add(pf([x, y, 20], [x, y, 720])));
    const high = add(pf([0, y, 720], [2000, y, 720]));
    upper.push(high);
    join(
      low,
      posts.map((p) => `${p}.a`),
    );
    join(
      high,
      posts.map((p) => `${p}.b`),
    );
  }
  const [first, second] = upper as [string, string];
  for (const x of [500, 1500]) {
    add(steel([x, 50, -100], [x, 750, -100]));
    const across = add(pf([x, 0, 720], [x, 800, 720]));
    join(first, [`${across}.a`]);
    join(second, [`${across}.b`]);
  }
  return {
    doc: project("frame", bars, connections, ["forseti", "std"]),
    size: {
      // 2 long beams and 2 between; 2 lower and 2 upper rails, 6 posts, and 2 joining rails.
      bars: 4 + 4 + 6 + 2,
      butts: 4 + 4,
      // The four end posts, at both ends; the two middle ones, at both, and the joining rails'.
      records: { "placed fit": 8, "assumed sides": 4 + 4 },
      errors: 0,
    },
    overlaps: none,
  };
}

/** The same items, and `SMALL_RHS`: `RHS` with a ring of 12 points, three at each corner. */
export function smallRings(items: ItemSource): ItemSource {
  const [w, h, r] = [50, 100, 10];
  const corner = (sx: number, sy: number): Vec2[] => [
    [sx * w, sy * (h - r)],
    [sx * (w - 0.3 * r), sy * (h - 0.3 * r)],
    [sx * (w - r), sy * h],
  ];
  const ring = [
    ...corner(1, 1),
    ...corner(-1, 1).reverse(),
    ...corner(-1, -1),
    ...corner(1, -1).reverse(),
  ];
  return withOutline(items, RHS, SMALL_RHS, ring);
}

/** The catalogs the models name: the test catalog, and Forseti's and std. */
export interface Catalogs {
  set: CatalogSet;
  test: ItemSource;
  builtin: ItemSource;
}

export async function openCatalogs(): Promise<Catalogs> {
  const open = async (dir: string, catalogs: string[]) => {
    const live = await openLiveCatalogs(dir, { catalogs });
    if (live.diagnostics.length > 0) throw new Error(JSON.stringify(live.diagnostics));
    return live.set;
  };
  const set = await open(join(FIXTURES, "golden-gen", "G56"), TEST);
  const builtin = await open(BUILTIN_DIR, ["forseti", "std"]);
  return { set, test: catalogItems(set), builtin: catalogItems(builtin) };
}

/** Every model, with the items its document names. Pairs differ only in how many points a ring has. */
export const MODELS = {
  "plain lattice": (c) => [lattice(c.set), c.test],
  "bracket lattice": (c) => [lattice(c.set, "test-bc:B100"), c.test],
  dense: (c) => [crossed(DENSE, "test-bc:Q40"), c.test],
  chain: (c) => [chain(), c.test],
  clashing: (c) => [clashing(), c.test],
  "far bars, 12-point rings": (c) => [
    withFarBars(lattice(c.set, "test-bc:B100"), "test-bc:Q40"),
    c.test,
  ],
  "far bars, 724-point rings": (c) => [
    withFarBars(lattice(c.set, "test-bc:B100"), "test-bc:RHS40"),
    c.test,
  ],
  "frame, 12-point rings": (c) => [frame(SMALL_RHS), smallRings(c.builtin)],
  "frame, 724-point rings": (c) => [frame(RHS), c.builtin],
  "duct, 12-point rings": (c) => [crossed(DUCT, "test-bc:Q40"), c.test],
  "duct, 724-point rings": (c) => [crossed(DUCT, "test-bc:RHS40"), c.test],
  "stress, 12-point rings": (c) => [crossed(STRESS, "test-bc:Q40"), c.test],
  "stress, 724-point rings": (c) => [crossed(STRESS, "test-bc:RHS40"), c.test],
} as const satisfies Record<string, (c: Catalogs) => [Model, ItemSource]>;

export type ModelName = keyof typeof MODELS;

/**
 * One group's places on every groove of a face `lines` wide, on each of `sides` sides. Each place
 * meets the two either side of it. With `ring`, the last of each side also meets the first two of
 * the next, as brackets round a bar's corners can, so no place's neighbours all meet each other.
 * Every second one reaches a member, so it comes after the clear ones. It has as many brackets as
 * can stand. Taking the first that fit would stand fewer.
 */
export function grooved(
  lines: number,
  sides: number,
  ring: boolean,
): { groups: PlaceGroup[]; meets: number[][]; reaches: boolean[]; most: number } {
  const n = lines * sides;
  const meets = Array.from({ length: n }, (_, p) => {
    const near: number[] = [];
    for (const step of [-2, -1, 1, 2]) {
      const q = p + step;
      if (ring) near.push((q + n) % n);
      else if (q >= 0 && q < n && Math.floor(q / lines) === Math.floor(p / lines)) near.push(q);
    }
    return near;
  });
  const most = ring ? Math.floor(n / 3) : sides * Math.ceil(lines / 3);
  return {
    groups: [{ qty: most, places: Array.from({ length: n }, (_, p) => p), chosen: [] }],
    meets,
    reaches: Array.from({ length: n }, (_, p) => p % 2 === 1),
    most,
  };
}
