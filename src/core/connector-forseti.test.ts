import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { CatalogSet } from "#catalog/link.ts";
import { BUILTIN_DIR, openCatalog } from "#catalog/open.ts";
import type { BarItem, ConnectorItem } from "#catalog/schema/items.ts";
import { type Derived, derive } from "./derive/derive.ts";
import type { ConnectorInstance } from "./derive/types.ts";
import { catalogItems, type ItemSource } from "./items.ts";
import { addScaled, type V3 } from "./vec.ts";

/**
 * Forseti's CT100 brackets on every ordered pair of its systems (bc 1, §2.1 check 5): a bracket is
 * placed or assumed only where both bars' systems are in its `fits`, however the through bar is
 * held. Nothing expected here comes from placement: whether a pair fits is read from the catalog's
 * `fits` and the bars' systems, and the poses and holes are worked out by hand below.
 *
 * The holder and the screwed bracket are made up, in a catalog of their own. No CT100 requires a
 * hole, so none of them can be held by a screw through the rail. A sleeve has no valid joint that
 * could show a wrong place (`derive/connectors.test.ts`).
 */

const SYSTEMS = ["s20-c6", "s30-c8", "s40-c8", "s45-c8", "s45-c10", "s50-c8"] as const;
type System = (typeof SYSTEMS)[number];

const PLANES = {
  base: { point_mm: [0, 0, 0], normal: [0, 0, -1] },
  standing: { point_mm: [0, 0, 0], normal: [-1, 0, 0] },
};

const TEST_CATALOG = {
  schema: "alukit.catalog/1",
  id: "test-joints",
  name: "A holder and a screwed bracket for Forseti's bars (synthetic)",
  vendor: "test-joints-vendor",
  currency: "BRL",
  prov: { src: "est", note: "synthetic test data: no item here is a vendor's" },
  items: {
    HOLDER: {
      kind: "connector",
      subtype: "end-connector",
      recipe: true,
      name: "A hole through any rail, for a fastener that also holds a butt on its far side (synthetic)",
      fits: SYSTEMS.map((s) => `forseti:${s}`),
      requires: [{ op: "through-hole", on: "through", d_mm: 9 }],
    },
    SCREWED: {
      kind: "connector",
      subtype: "bracket",
      name: "A bracket with a screw through the rail into the post, which holds the rail (synthetic)",
      fits: ["forseti:s40-c8"],
      bbox_mm: [
        [0, -13, 0],
        [61, 13, 61],
      ],
      mounts: [
        {
          plane: PLANES.base,
          holes: [{ at_mm: [23, 0, 0], d_mm: 8 }],
          fasteners: { "forseti:s40-c8": [{ item: "SCR-M16x90", qty: 1 }] },
        },
        { plane: PLANES.standing, holes: [{ at_mm: [0, 0, 23], d_mm: 8 }] },
      ],
      requires: [
        { op: "end-tap", on: "butting", thread: "M16", depth_mm: 30 },
        { op: "through-hole", on: "through", d_mm: 17.5 },
      ],
    },
    "SCR-M16x90": {
      kind: "fastener",
      subtype: "screw",
      name: "Socket head cap screw M16x90 (synthetic)",
      thread: "M16",
      length_mm: 90,
      dims: { dk_mm: 24, k_mm: 16 },
    },
  },
};

/** A bar: half its thickness across the joint, and its grooves across the face a bracket is on. */
interface Bar {
  code: string;
  half: number;
  grooves: readonly number[];
  /** Its wide side is along its section's y: a rail is turned to lie flat, and a post isn't. */
  wide?: true;
}

const PLAIN: Record<System, Bar> = {
  "s20-c6": { code: "PF20-11", half: 10, grooves: [0] },
  "s30-c8": { code: "PF30-01", half: 15, grooves: [0] },
  "s40-c8": { code: "PF40-01", half: 20, grooves: [0] },
  "s45-c8": { code: "PF45-11", half: 22.5, grooves: [0] },
  "s45-c10": { code: "PF45-01", half: 22.5, grooves: [0] },
  "s50-c8": { code: "PF50-01", half: 25, grooves: [0] },
};

interface Bracket {
  id: string;
  /** Each hole's distance from the heel on both legs, and the holes' rows across: pp. 34 and 35. */
  holes: readonly number[];
  rows: readonly number[];
  bars: Record<System, Bar>;
  /** The systems whose bars its rows line up with: on these, only its `fits` can refuse it. */
  aligned: readonly System[];
  /** Every ordered pair, through then butting, that it should take. */
  takes: readonly (readonly [System, System])[];
}

const BRACKETS: readonly Bracket[] = [
  {
    id: "CT100-286",
    holes: [35, 90],
    rows: [0],
    bars: PLAIN,
    aligned: SYSTEMS,
    takes: [["s30-c8", "s30-c8"]],
  },
  {
    id: "CT100-388",
    holes: [35, 90],
    rows: [0],
    bars: PLAIN,
    aligned: SYSTEMS,
    takes: [
      ["s40-c8", "s40-c8"],
      ["s40-c8", "s45-c10"],
      ["s45-c10", "s40-c8"],
      ["s45-c10", "s45-c10"],
    ],
  },
  {
    id: "CT100-788",
    holes: [35, 90],
    rows: [-20, 20],
    bars: {
      ...PLAIN,
      // 20 x 60: its outer grooves are 40 apart, as the 40 x 80's are, but in another system.
      "s20-c6": { code: "PF20-14", half: 10, grooves: [-20, 0, 20], wide: true },
      "s40-c8": { code: "PF40-02", half: 20, grooves: [-20, 20], wide: true },
    },
    aligned: ["s20-c6", "s40-c8"],
    takes: [["s40-c8", "s40-c8"]],
  },
  {
    id: "CT100-888",
    holes: [35, 90],
    rows: [-22.5, 22.5],
    bars: {
      ...PLAIN,
      // The two 45 x 90s have their grooves in the same places, in two systems.
      "s45-c8": { code: "PF45-12", half: 22.5, grooves: [-22.5, 22.5], wide: true },
      "s45-c10": { code: "PF45-02", half: 22.5, grooves: [-22.5, 22.5], wide: true },
    },
    aligned: ["s45-c8", "s45-c10"],
    takes: [["s45-c10", "s45-c10"]],
  },
];

const PAIRS = SYSTEMS.flatMap((t) => SYSTEMS.map((k) => [t, k] as const));

let set: CatalogSet;
let items: ItemSource;
beforeAll(async () => {
  const dir = await mkdtemp(join(tmpdir(), "alukit-forseti-joints-"));
  await writeFile(join(dir, "catalog.json"), JSON.stringify(TEST_CATALOG));
  const opened = await openCatalog(dir, { extra: [join(BUILTIN_DIR, "forseti")], cwd: dir });
  expect(opened.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  set = opened.set;
  items = catalogItems(set);
});

function forseti<T>(id: string, kind: "bar" | "connector"): T {
  const item = set.catalogs.get("forseti")?.items.get(id)?.item;
  if (item?.kind !== kind) throw new Error(`${id} is no ${kind}`);
  return item as T;
}
const bracketItem = (id: string) => forseti<ConnectorItem>(id, "connector");

/**
 * A rail along X from 0, and a post on top of it at x = 500, joined by a bracket. When it is held,
 * the post with the bracket is below the rail (c2), held by a holder above it (c1).
 */
function joint(connector: string, T: Bar, K: Bar, how: "plain" | "held", rail = 1000): object {
  const post = { item: `forseti:${K.code}` };
  const above = { ...post, a: [500, 0, 0], b: [500, 0, 600] };
  return {
    schema: "alukit.project/1",
    name: "joint",
    catalogs: ["forseti"],
    currency: "BRL",
    bars: {
      b1: {
        item: `forseti:${T.code}`,
        a: [0, 0, 0],
        b: [rail, 0, 0],
        ...(T.wide ? { roll_deg: 90 } : {}),
      },
      b2: above,
      ...(how === "held" ? { b3: { ...post, a: [500, 0, -600], b: [500, 0, 0] } } : {}),
    },
    connections:
      how === "plain"
        ? { c1: { type: "butt", through: "b1", ends: ["b2.a"], connector } }
        : {
            c1: { type: "butt", through: "b1", ends: ["b2.a"], connector: "test-joints:HOLDER" },
            c2: { type: "butt", through: "b1", ends: ["b3.b"], connector, held_by: "c1" },
          },
  };
}

/** The one record a joint's bracket gets: the holder is a recipe, which has none. */
function recordOf(d: Derived, how: "plain" | "held"): ConnectorInstance {
  expect(d.connectors.map((c) => [c.id, c.end])).toEqual([
    how === "plain" ? ["c1.k1", "b2.a"] : ["c2.k1", "b3.b"],
  ]);
  return d.connectors[0] as ConnectorInstance;
}

const errors = (d: Derived) =>
  d.diagnostics.filter((x) => x.severity === "error").map((x) => `${x.code} ${x.entity}`);

/** A point or a direction to 1e-6, with no -0. */
const round = (v: readonly number[]) => v.map((x) => Math.round(x * 1e6) / 1e6 + 0);
const sorted = (points: readonly (readonly number[])[]) =>
  points.map((p) => round(p).join(" ")).sort();

/**
 * By hand: the bracket on the post's side toward `dir` along X, on the rail's top (`up` 1) or under
 * it (-1). Its z is the rail's face normal, its x the post's side's, and y = z × x. Its heel is
 * where the two faces meet, and the bars' grooves are symmetric about y = 0.
 */
function poseByHand(T: Bar, K: Bar, dir: 1 | -1, up: 1 | -1) {
  return {
    origin: round([500 + dir * K.half, 0, up * T.half]),
    x: round([dir, 0, 0]),
    y: round([0, up * dir, 0]),
    z: round([0, 0, up]),
  };
}

/** By hand: the centre of each hole, from the sizes printed and the pose above. */
function holesByHand(b: Bracket, T: Bar, K: Bar, dir: 1 | -1, up: 1 | -1) {
  return {
    base: sorted(
      b.holes.flatMap((h) => b.rows.map((y) => [500 + dir * (K.half + h), y, up * T.half])),
    ),
    standing: sorted(
      b.holes.flatMap((h) => b.rows.map((y) => [500 + dir * K.half, y, up * (T.half + h)])),
    ),
  };
}

/** Checks a drawn record's pose, and its item's own holes there, against the ones by hand. */
function expectStands(
  c: ConnectorInstance,
  b: Bracket,
  T: Bar,
  K: Bar,
  dir: 1 | -1,
  up: 1 | -1,
): void {
  if (c.status === "unplaced") throw new Error(`${c.item}: ${c.reason}: ${c.text}`);
  const { origin, x, y, z } = c.pose;
  expect({ origin: round(origin), x: round(x), y: round(y), z: round(z) }).toEqual(
    poseByHand(T, K, dir, up),
  );
  const world = ([px, py, pz]: V3): V3 =>
    addScaled(addScaled(addScaled(origin, x, px), y, py), z, pz);
  const [base, standing] = (bracketItem(b.id).mounts ?? []).map((m) =>
    sorted((m.holes ?? []).map((h) => world(h.at_mm as V3))),
  );
  expect({ base, standing }).toEqual(holesByHand(b, T, K, dir, up));
}

describe("Forseti's CT100 brackets on every ordered pair of its systems (bc)", () => {
  it("has a bar of each system, with its grooves where the poses by hand have them", () => {
    const used = new Set(BRACKETS.flatMap((b) => Object.entries(b.bars).map(([s]) => s)));
    expect([...used].sort()).toEqual([...SYSTEMS].sort());
    const systems = set.catalogs.get("forseti")?.systems;
    const all = [...(systems ?? [])].flatMap(([id, s]) => (s.type === "tslot" ? [id] : []));
    // Every T-slot system that a Forseti bar is made in.
    const made = all.filter((id) =>
      [...(set.catalogs.get("forseti")?.items.values() ?? [])].some(
        (li) => li.item.kind === "bar" && li.item.system === id,
      ),
    );
    expect(made.sort()).toEqual([...SYSTEMS].sort());
    for (const b of BRACKETS) {
      for (const [system, bar] of Object.entries(b.bars)) {
        expect(forseti<BarItem>(bar.code, "bar").system, bar.code).toBe(system);
        const d = derive(joint(`forseti:${b.id}`, bar, bar, "plain"), items);
        for (const [id, up] of [
          ["b1", [0, 0, 1]],
          ["b2", [1, 0, 0]],
        ] as const) {
          const P = d.bars.get(id)?.placed;
          if (!P) throw new Error(`${id} is not placed`);
          // The face a bracket is on is one of the section's x faces where it is wide, else a y
          // face of the rail or an x face of the post.
          const along = (v: V3) => v[0] * up[0] + v[1] * up[1] + v[2] * up[2];
          const face = along(P.frame.x) > 0.99 ? "+x" : along(P.frame.y) > 0.99 ? "+y" : "none";
          const [lo, hi] = face === "+x" ? [P.box.x0, P.box.x1] : [P.box.y0, P.box.y1];
          expect([lo, hi], `${bar.code} ${id}`).toEqual([-bar.half, bar.half]);
          const at = P.item.grooves.filter((g) => g.face === face).map((g) => g.at_mm + 0);
          expect(at, `${bar.code} ${id} ${face}`).toEqual(bar.grooves);
        }
      }
    }
  });

  it.each(BRACKETS.map((b) => [b.id, b] as const))(
    "takes only the pairs %s lists both systems of",
    (id, b) => {
      const { fits, requires } = bracketItem(id);
      const fitting = PAIRS.filter(([t, k]) => fits.includes(t) && fits.includes(k));
      expect(fitting).toEqual(b.takes);
      // So no screw through the rail can hold it: the made-up one below stands in for that.
      expect(requires).toBeUndefined();
      for (const [t, k] of b.takes) expect(b.aligned).toEqual(expect.arrayContaining([t, k]));
    },
  );

  const cases = BRACKETS.flatMap((b) => [[b.id, "plain", b] as const, [b.id, "held", b] as const]);

  /** Every pair with a system that a bracket doesn't list, derived. */
  function wrongPairs(b: Bracket, how: "plain" | "held") {
    const { fits } = bracketItem(b.id);
    const wrong = PAIRS.filter(([t, k]) => !(fits.includes(t) && fits.includes(k)));
    expect(wrong).toHaveLength(PAIRS.length - b.takes.length);
    return wrong.map(([t, k]) => {
      const d = derive(joint(`forseti:${b.id}`, b.bars[t], b.bars[k], how), items);
      return { t, k, d, c: recordOf(d, how), label: `${t} through, ${k} butting` };
    });
  }

  // One list of every pair it stands on, so that no other check can hide a wrong one.
  it.each(cases)("%s, %s: is placed or assumed on no other pair", (_, how, b) => {
    const drawn = wrongPairs(b, how).filter(({ c }) => c.status !== "unplaced");
    expect(drawn.map(({ label, c }) => `${label}: ${c.status}`)).toEqual([]);
  });

  it.each(cases)("%s, %s: says fit on every other pair, and names each bar", (id, how, b) => {
    const { fits } = bracketItem(id);
    const butting = how === "plain" ? "b2" : "b3";
    for (const { t, k, c, label } of wrongPairs(b, how)) {
      const wrong = new Map<string, System>([
        ...(fits.includes(t) ? [] : [["b1", t] as const]),
        ...(fits.includes(k) ? [] : [[butting, k] as const]),
      ]);
      expect(c, label).toMatchObject({
        status: "unplaced",
        reason: "fit",
        refs: [...wrong.keys()],
      });
      const text = c.status === "unplaced" ? c.text : "";
      for (const bar of ["b1", butting]) {
        const system = wrong.get(bar);
        if (system) expect(text, label).toContain(`${bar} is a forseti:${system}`);
        else expect(text, label).not.toContain(`${bar} is`);
      }
    }
  });

  it.each(BRACKETS.map((b) => [b.id, b] as const))(
    "%s, held: derive has no error for a rail of the wrong system, so only placement refuses it",
    (id, b) => {
      const { fits } = bracketItem(id);
      const held = wrongPairs(b, "held").filter(({ k }) => fits.includes(k));
      // Each system it takes as the post's, on each of the others as the rail's.
      expect(held).toHaveLength(fits.length * (SYSTEMS.length - fits.length));
      for (const { d, label } of held) expect(errors(d), label).toEqual([]);
    },
  );

  it.each(cases)(
    "%s, %s: stands on each pair it takes, its printed holes on the grooves",
    (id, how, b) => {
      const up = how === "plain" ? 1 : -1;
      for (const [t, k] of b.takes) {
        const [T, K] = [b.bars[t], b.bars[k]];
        const label = `${t} through, ${k} butting`;
        // In the rail's middle, either side could take it: the first, +x, is assumed.
        const middle = derive(joint(`forseti:${id}`, T, K, how), items);
        expect(errors(middle), label).toEqual([]);
        const either = recordOf(middle, how);
        expect(either, label).toMatchObject({
          status: "assumed",
          why: "sides",
          fidelity: "estimated",
          choices: [{ face: "+x" }, { face: "-x" }],
        });
        expectStands(either, b, T, K, 1, up);
        // Where the rail ends at 600, the far hole on that side is past its end, so only -x fits.
        const short = derive(joint(`forseti:${id}`, T, K, how, 600), items);
        expect(errors(short), label).toEqual([]);
        expect(500 + K.half + 90, label).toBeGreaterThan(600);
        const only = recordOf(short, how);
        expect(only, label).toMatchObject({
          status: "placed",
          by: "fit",
          fidelity: "estimated",
          side: { face: "-x" },
        });
        expectStands(only, b, T, K, -1, up);
      }
    },
  );

  it.each(cases)(
    "%s, %s: stands on every lined-up pair if it fits every system, so only fit refuses them",
    (id, how, b) => {
      const ref = `forseti:${id}`;
      const real = bracketItem(id);
      const any = {
        ...real,
        fits: SYSTEMS.map((s) => `forseti:${s}`),
        mounts: (real.mounts ?? []).map(({ fasteners: _, ...m }) => m),
      } as ConnectorItem;
      const widened: ItemSource = {
        ...items,
        item: (r) =>
          r === ref
            ? ({ ok: true, id: ref, item: any } as ReturnType<ItemSource["item"]>)
            : items.item(r),
      };
      let stands = 0;
      for (const [t, k] of PAIRS) {
        if (!b.aligned.includes(t) || !b.aligned.includes(k)) continue;
        const [T, K] = [b.bars[t], b.bars[k]];
        const d = derive(joint(ref, T, K, how), widened);
        expectStands(recordOf(d, how), b, T, K, 1, how === "plain" ? 1 : -1);
        stands++;
      }
      expect(stands).toBe(b.aligned.length ** 2);
      // At least one of those pairs is one its real fits refuse.
      expect(stands).toBeGreaterThan(b.takes.length);
    },
  );
});

describe("a bracket held by a screw through the rail, on Forseti's bars (bc; made up)", () => {
  it.each(SYSTEMS)("on a post of its own system, and a rail of %s", (t) => {
    const d = derive(joint("test-joints:SCREWED", PLAIN[t], PLAIN["s40-c8"], "plain"), items);
    // The screw holds the rail, so whatever its system is, derive has no error.
    expect(errors(d)).toEqual([]);
    expect(recordOf(d, "plain")).toMatchObject(
      t === "s40-c8"
        ? { status: "assumed", why: "sides" }
        : { status: "unplaced", reason: "fit", refs: ["b1"] },
    );
  });
});
