import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { CatalogSet } from "#catalog/link.ts";
import { applyBatch } from "../commands/apply.ts";
import { History } from "../commands/history.ts";
import type { CommandEnv, RawDoc, State } from "../commands/types.ts";
import { pinLock } from "../lock/pin.ts";
import { documentRefs } from "../lock/refs.ts";
import { lockItems } from "../lock/source.ts";
import { openLiveCatalogs } from "../project/open.ts";
import type { ConnectorSide } from "../project/schema.ts";
import { FIXTURES, mergePatch } from "../testing.ts";
import type { V3 } from "../vec.ts";
import { type Derived, derive } from "./derive.ts";
import { connectorJson } from "./output.ts";
import type { ConnectorInstance } from "./types.ts";

/**
 * A butt's chosen sides through edits (bc 7; docs/notes/butt-connectors-3d-plan.md §2.6). A side is
 * the physical one, so an edit that keeps a joint's bodies must keep its bracket where it is in the
 * world, whatever the side is then called, and one that copies or moves them must take it along.
 * So these compare world poses, for every place each joint has, and not the names written.
 */

let set: CatalogSet;
let ENV: CommandEnv;
beforeAll(async () => {
  const live = await openLiveCatalogs(join(FIXTURES, "golden-gen", "G56"), {
    catalogs: ["../../catalogs/test-bc"],
  });
  expect(live.diagnostics).toEqual([]);
  set = live.set;
  ENV = { today: "2026-11-30", live: set };
});

type Json = Record<string, unknown>;
type End = "a" | "b";

interface Shape {
  /** Both bars' section. */
  item: string;
  roll: number;
  /** The post's end on the rail's top. */
  end: End;
}

/** A rail along X, and a post on its top at x = 400 whose end `end` is there. */
function doc({ item, roll, end }: Shape, patch: Json = {}): RawDoc {
  const foot = [400, 0, 0];
  const top = [400, 0, 600];
  return mergePatch(
    {
      schema: "alukit.project/1",
      name: "sides",
      catalogs: ["../../catalogs/test-bc"],
      bars: {
        b1: { item: `test-bc:${item}`, a: [0, 0, 0], b: [1400, 0, 0] },
        b2: {
          item: `test-bc:${item}`,
          ...(end === "a" ? { a: foot, b: top } : { a: top, b: foot }),
          ...(roll === 0 ? {} : { roll_deg: roll }),
        },
      },
      connections: {
        c1: { type: "butt", through: "b1", ends: [`b2.${end}`], connector: "test-bc:B38" },
      },
    },
    patch,
  ) as RawDoc;
}

function stateOf(document: RawDoc): State {
  const r = pinLock(set, documentRefs(document), undefined, { kind: "refresh" });
  expect(r.missing).toEqual([]);
  return { doc: document, lock: r.lock };
}

const derived = (s: State, variant?: string): Derived =>
  derive(s.doc, lockItems(s.lock), variant === undefined ? {} : { variant });

/** Applies commands that must succeed. */
function ok(s: State, ...commands: object[]): State {
  const r = applyBatch(s, commands, ENV);
  if (!r.ok) throw new Error(`refused: ${JSON.stringify(r.failed)}`);
  return r.state;
}

const conn = (s: State, id = "c1") => (s.doc.connections as Record<string, Json>)[id] as Json;

const errors = (d: Derived) =>
  d.diagnostics
    .filter((x) => x.severity === "error")
    .map((x) => `${x.entity} ${x.field}: ${x.message}`);

type Pose = { origin: V3; x: V3; y: V3; z: V3 };
const keep = (p: V3): V3 => p;

/** Where each bracket stands, through a map of the world, in one order whatever the ids. */
function stand(
  list: readonly ConnectorInstance[],
  point: (p: V3) => V3 = keep,
  dir: (v: V3) => V3 = point,
  hand: 1 | -1 = 1,
) {
  const show = (v: readonly number[]) =>
    v.map((c) => (Math.abs(c) < 5e-7 ? 0 : c).toFixed(6)).join(" ");
  return list
    .map((c) => {
      if (c.status === "unplaced") return `${c.item} ${c.reason}`;
      const { origin, x, y, z } = c.pose as Pose;
      // A mirror turns y over: the pose stays right-handed, and the bracket is its own image in y.
      const turned = dir(y).map((v) => hand * v);
      const how = c.status === "placed" ? c.by : c.why;
      return [c.item, how, show(point(origin)), show(dir(x)), show(turned), show(dir(z))].join(
        " | ",
      );
    })
    .sort();
}

/**
 * Three grooves a side, one at 0, for each roll and end: the sides are ±x or ±y, and their across
 * is 0 or turns over. And one groove a side, whose side is written as its face alone.
 */
const SHAPES: Shape[] = [
  ...[0, 90, 180, 270].flatMap((roll) =>
    (["a", "b"] as const).map((end): Shape => ({ item: "Q120", roll, end })),
  ),
  { item: "Q40", roll: 0, end: "a" },
  { item: "Q40", roll: 90, end: "b" },
];

/** Every place a joint's bracket could take, as a person would write it. */
function places(shape: Shape): ConnectorSide[] {
  const [c] = derived(stateOf(doc(shape))).connectors.map(connectorJson);
  if (c?.status !== "assumed") throw new Error(`${shape.item}: ${c?.status}`);
  return c.choices.map(({ face, across_mm, several }) => (several ? { face, across_mm } : face));
}

/** Each shape with each of its places chosen. */
function chosen(
  shape: Shape,
  patch: Json = {},
): { side: ConnectorSide; state: State; was: Derived }[] {
  return places(shape).map((side) => {
    const state = stateOf(
      doc(
        shape,
        mergePatch(
          { connections: { c1: { connector_sides: { [`b2.${shape.end}`]: [side] } } } },
          patch,
        ) as Json,
      ),
    );
    const was = derived(state);
    expect(errors(was)).toEqual([]);
    expect(was.connectors.map((c) => c.status === "placed" && c.by)).toEqual(["chosen"]);
    return { side, state, was };
  });
}

const named = SHAPES.map((s) => [`${s.item} rolled ${s.roll}, on its end ${s.end}`, s] as const);
const other = (end: End): End => (end === "a" ? "b" : "a");

/** The sides written for an end, and nothing else in the field. */
function only(s: State, id: string, end: string): ConnectorSide[] {
  const sides = conn(s, id).connector_sides as Record<string, ConnectorSide[]>;
  expect(Object.keys(sides)).toEqual([end]);
  return sides[end] as ConnectorSide[];
}

/** An entry keeps its form, and 0 across is never written as -0. */
function sameForm(side: ConnectorSide, now: readonly ConnectorSide[]): void {
  expect(now).toHaveLength(1);
  const [n] = now as [ConnectorSide];
  expect(typeof n).toBe(typeof side);
  if (typeof n === "string" || typeof side === "string") return;
  expect(Object.keys(n)).toEqual(["face", "across_mm"]);
  expect(Math.abs(n.across_mm)).toBe(Math.abs(side.across_mm));
  expect(Object.is(n.across_mm, -0)).toBe(false);
}

describe("the places these tests choose from", () => {
  it.each(named)("are every side of the joint, at each of its grooves: %s", (_n, shape) => {
    const faces = shape.roll % 180 === 0 ? (["+x", "-x"] as const) : (["+y", "-y"] as const);
    const want = faces.flatMap((face): ConnectorSide[] =>
      shape.item === "Q40" ? [face] : [-40, 0, 40].map((across_mm) => ({ face, across_mm })),
    );
    expect(places(shape)).toHaveLength(want.length);
    expect(places(shape)).toEqual(expect.arrayContaining(want));
  });
});

describe("reversing a bar (bc 7)", () => {
  it.each(named)(
    "keeps each bracket where it stands, under its end's new name: %s",
    (_n, shape) => {
      for (const { side, state, was } of chosen(shape)) {
        const now = ok(state, { cmd: "reverseBar", args: { id: "b2" } });
        const end = `b2.${other(shape.end)}`;
        expect(conn(now).ends).toEqual([end]);
        sameForm(side, only(now, "c1", end));
        const d = derived(now);
        expect(errors(d)).toEqual([]);
        expect(stand(d.connectors), JSON.stringify(side)).toEqual(stand(was.connectors));
        // Twice is the document as it was.
        expect(ok(now, { cmd: "reverseBar", args: { id: "b2" } }).doc).toEqual(state.doc);
      }
    },
  );

  it.each(named)("changes no side when the through bar is the one reversed: %s", (_n, shape) => {
    for (const { side, state, was } of chosen(shape)) {
      const now = ok(state, { cmd: "reverseBar", args: { id: "b1" } });
      expect(only(now, "c1", `b2.${shape.end}`)).toEqual([side]);
      const d = derived(now);
      expect(errors(d)).toEqual([]);
      expect(stand(d.connectors), JSON.stringify(side)).toEqual(stand(was.connectors));
    }
  });
});

describe("mirroring (bc 7)", () => {
  const flip =
    (k: 0 | 1 | 2, at: number) =>
    (p: V3): V3 =>
      p.map((c, i) => (i === k ? 2 * at - c : c)) as unknown as V3;

  it.each(
    named.flatMap(([name, shape]) =>
      (
        [
          ["x", 0, 700, ["b2"]],
          ["y", 1, 300, ["b1", "b2"]],
          ["z", 2, 0, ["b2"]],
        ] as const
      ).map(([axis, k, at, ids]) => [`${name}, across ${axis}`, shape, axis, k, at, ids] as const),
    ),
  )("gives each copy the mirror image of its bracket: %s", (_n, shape, axis, k, at, ids) => {
    for (const { side, state, was } of chosen(shape)) {
      const now = ok(state, { cmd: "mirror", args: { ids, plane: { axis, at_mm: at } } });
      const made = Object.keys(now.doc.connections as Json).filter((c) => c !== "c1");
      expect(made).toEqual(["c2"]);
      const [end] = conn(now, "c2").ends as [string];
      sameForm(side, only(now, "c2", end));
      expect(only(now, "c1", `b2.${shape.end}`)).toEqual([side]);
      const d = derived(now);
      expect(errors(d)).toEqual([]);
      const of = (id: string) => d.connectors.filter((c) => c.connection === id);
      expect(stand(of("c1"))).toEqual(stand(was.connectors));
      expect(stand(of("c2")), JSON.stringify(side)).toEqual(
        stand(was.connectors, flip(k, at), flip(k, 0), -1),
      );
    }
  });

  it.each(named)("names the side of the bar that stands at the image: %s", (_n, shape) => {
    // b3 stands where b2's image would, however it is rolled and whichever end is down. With the
    // same end down, its section is b2's turned over, and mirror takes every roll. With its other
    // end down, b2's image has its section's axes only at b2's own roll: at +90, +180 and +270 its
    // section is also turned round, and mirror refuses those three, though the section is the
    // same at each (its maps have no quarter or half turn; an existing limit, not changed here).
    for (const end of ["a", "b"] as const) {
      const taken = [0, 90, 180, 270].filter((roll) => {
        const { bars } = doc({ item: shape.item, roll, end }) as unknown as { bars: { b2: Json } };
        const shift = (v: unknown) => [1000, ...(v as number[]).slice(1)];
        const b3 = { ...bars.b2, a: shift(bars.b2.a), b: shift(bars.b2.b) };
        return chosen(shape, { bars: { b3 } }).every(({ side, state, was }) => {
          const r = applyBatch(
            state,
            [{ cmd: "mirror", args: { ids: ["c1"], plane: { axis: "x", at_mm: 700 } } }],
            ENV,
          );
          if (!r.ok) {
            expect(r.failed.errors.map((e) => e.message).join()).toContain(
              "is not its mirror image",
            );
            return false;
          }
          expect(conn(r.state, "c2").ends).toEqual([`b3.${end}`]);
          sameForm(side, only(r.state, "c2", `b3.${end}`));
          const d = derived(r.state);
          expect(errors(d)).toEqual([]);
          const of = d.connectors.filter((c) => c.connection === "c2");
          expect(stand(of), `${JSON.stringify(side)}, onto ${roll} on ${end}`).toEqual(
            stand(was.connectors, flip(0, 700), flip(0, 0), -1),
          );
          return true;
        });
      });
      expect(taken, end).toEqual(end === shape.end ? [0, 90, 180, 270] : [shape.roll]);
    }
  });
});

describe("splitting, copying and exploding (bc 7)", () => {
  it.each(named)(
    "splitting the post keeps its bracket, under the new piece's end: %s",
    (_n, shape) => {
      for (const { side, state, was } of chosen(shape)) {
        const now = ok(state, { cmd: "splitBar", args: { id: "b2", at_mm: 250, run: true } });
        const end = shape.end === "a" ? "b2.a" : "b3.b";
        expect(conn(now).ends).toEqual([end]);
        expect(only(now, "c1", end)).toEqual([side]);
        const d = derived(now);
        expect(errors(d)).toEqual([]);
        expect(stand(d.connectors), JSON.stringify(side)).toEqual(stand(was.connectors));
      }
    },
  );

  const along = { along: "b1", pitch_mm: 300, count: 3 };
  const copies = (was: Derived) =>
    [0, 300, 600].flatMap((s) => stand(was.connectors, ([x, y, z]) => [x + s, y, z], keep)).sort();

  it.each(named)(
    "array, a live pattern and exploding it give the same brackets: %s",
    (_n, shape) => {
      for (const { side, state, was } of chosen(shape)) {
        const array = ok(state, { cmd: "array", args: { ids: ["b2"], ...along } });
        expect(only(array, "c2", `b3.${shape.end}`)).toEqual([side]);
        expect(only(array, "c3", `b4.${shape.end}`)).toEqual([side]);
        const live = ok(state, {
          cmd: "addPattern",
          args: { template: ["b2", "c1"], ...along },
        });
        const exploded = ok(live, { cmd: "explodePattern", args: { id: "pt1" } });
        for (const s of [array, live, exploded]) {
          const d = derived(s);
          expect(errors(d)).toEqual([]);
          expect(stand(d.connectors), JSON.stringify(side)).toEqual(copies(was));
        }
      }
    },
  );
});

describe("moving and turning (bc 7)", () => {
  /** A turn about a world axis through the origin, by a multiple of 90°. */
  function turn(axis: "x" | "y" | "z", deg: number) {
    const [c, s] = { 90: [0, 1], 180: [-1, 0], 270: [0, -1] }[deg] as [number, number];
    return ([x, y, z]: V3): V3 => {
      if (axis === "x") return [x, c * y - s * z, s * y + c * z];
      if (axis === "y") return [c * x + s * z, y, c * z - s * x];
      return [c * x - s * y, s * x + c * y, z];
    };
  }

  it.each(
    named.flatMap(([name, shape]) =>
      (["x", "y", "z"] as const).flatMap((axis) =>
        ([90, 180, 270] as const).map(
          (deg) => [`${name}, turned ${deg}° about ${axis}`, shape, axis, deg] as const,
        ),
      ),
    ),
  )("a turn of the whole joint takes its bracket along, and its side stays: %s", (...row) => {
    const [, shape, axis, deg] = row;
    for (const { side, state, was } of chosen(shape)) {
      const now = ok(state, {
        cmd: "transform",
        args: { ids: ["b1", "b2"], rotate: { axis, deg, about: [0, 0, 0] } },
      });
      expect(only(now, "c1", `b2.${shape.end}`)).toEqual([side]);
      const d = derived(now);
      expect(errors(d)).toEqual([]);
      expect(stand(d.connectors), JSON.stringify(side)).toEqual(
        stand(was.connectors, turn(axis, deg)),
      );
    }
  });

  it("a move takes it along, and a roll turns the side with its bar", () => {
    const shape: Shape = { item: "Q40", roll: 0, end: "a" };
    const { state, was } = chosen(shape)[0] as { state: State; was: Derived };
    const moved = derived(
      ok(state, { cmd: "transform", args: { ids: ["b1", "b2"], by: [7, 8, 9] } }),
    );
    expect(stand(moved.connectors)).toEqual(
      stand(was.connectors, ([x, y, z]) => [x + 7, y + 8, z + 9], keep),
    );
    const roll = (deg: number) => {
      const now = ok(state, { cmd: "setBar", args: { id: "b2", set: { roll_deg: deg } } });
      expect(conn(now).connector_sides).toEqual(conn(state).connector_sides);
      return derived(now);
    };
    const turned = roll(180);
    expect(errors(turned)).toEqual([]);
    expect(stand(turned.connectors)).toEqual(
      stand(
        was.connectors,
        ([x, y, z]) => [800 - x, -y, z],
        ([x, y, z]) => [-x, -y, z],
      ),
    );
    // Turned a quarter, the side no longer faces along the rail, and derive says so.
    expect(errors(roll(90))).toEqual([
      "c1 connector_sides/b2.a/0: connector_sides: b2's side +x does not face along b1, so it is not used",
    ]);
  });
});

describe("what goes with an end, and what undo brings back (bc 7)", () => {
  const shape: Shape = { item: "Q40", roll: 0, end: "a" };
  const X0 = [{ face: "+x", across_mm: 0 }];
  /** b2, b3 and, for three ends, b4 on the rail, with the sides chosen for them. */
  const joint = (ends: string[], sides: Json): RawDoc =>
    doc(shape, {
      bars: Object.fromEntries(
        ends.slice(1).map((end, i) => {
          const x = 800 + 400 * i;
          return [end.slice(0, 2), { item: "test-bc:Q40", a: [x, 0, 0], b: [x, 0, 600] }];
        }),
      ),
      connections: { c1: { ends, connector_sides: sides } },
    });

  const TWO = ["b2.a", "b3.a"];
  const THREE = ["b2.a", "b3.a", "b4.a"];
  /** c1's ends and sides, and its sides once b2 has gone: undefined for no field. */
  const GONE: [string, string[], Json, Json | undefined][] = [
    ["two ends, each with a side", TWO, { "b2.a": ["-x"], "b3.a": X0 }, { "b3.a": X0 }],
    ["two ends, and only b2's has one: the field goes too", TWO, { "b2.a": ["-x"] }, undefined],
    ["two ends, and only the other has one", TWO, { "b3.a": X0 }, { "b3.a": X0 }],
    [
      "three ends, each with a side, the others in their order",
      THREE,
      { "b4.a": ["+x"], "b2.a": ["-x"], "b3.a": X0 },
      { "b4.a": ["+x"], "b3.a": X0 },
    ],
    ["three ends, and only b2's has one: the field goes too", THREE, { "b2.a": ["-x"] }, undefined],
    ["three ends, and only another has one", THREE, { "b4.a": ["-x"] }, { "b4.a": ["-x"] }],
  ];

  it.each(GONE)(
    "removing a post by cascade drops its end and its side: %s",
    (_n, ends, was, want) => {
      const start = stateOf(joint(ends, was));
      expect(errors(derived(start))).toEqual([]);
      const refused = applyBatch(start, [{ cmd: "removeEntity", args: { id: "b2" } }], ENV);
      expect(refused.ok).toBe(false);

      const h = new History(start);
      const remove = { cmd: "removeEntity", args: { id: "b2", cascade: true } };
      expect(h.apply([remove], ENV).ok).toBe(true);
      const now = h.current;
      expect(conn(now).ends).toEqual(ends.slice(1));
      expect(JSON.stringify(conn(now).connector_sides)).toBe(JSON.stringify(want));
      expect("connector_sides" in conn(now)).toBe(want !== undefined);
      expect(errors(derived(now))).toEqual([]);

      expect(h.undo().ok).toBe(true);
      expect(h.current).toBe(start);
      expect(h.redo().ok).toBe(true);
      expect(h.current).toBe(now);
    },
  );

  it.each(GONE)("a variant without the post leaves out the same: %s", (_n, ends, was, want) => {
    const s = stateOf(
      mergePatch(joint(ends, was), {
        bars: { b2: { only_in: ["full"] } },
        variants: { list: { full: {}, short: {} } },
      }) as RawDoc,
    );
    const full = derived(s, "full");
    expect(errors(full)).toEqual([]);
    expect(full.connectors.map((c) => c.end)).toEqual(ends);
    expect(full.doc.connections.c1).toMatchObject({ ends, connector_sides: was });
    const short = derived(s, "short");
    expect(errors(short)).toEqual([]);
    expect(short.connectors.map((c) => c.end)).toEqual(ends.slice(1));
    const c1 = short.doc.connections.c1 as unknown as Json;
    expect(c1.ends).toEqual(ends.slice(1));
    expect(JSON.stringify(c1.connector_sides)).toBe(JSON.stringify(want));
    expect("connector_sides" in c1).toBe(want !== undefined);
  });

  it("removing the last post takes the butt with it", () => {
    const s = stateOf(joint(TWO, { "b2.a": ["-x"], "b3.a": X0 }));
    const remove = (id: string) => ({ cmd: "removeEntity", args: { id, cascade: true } });
    expect(ok(s, remove("b2"), remove("b3")).doc.connections ?? {}).toEqual({});
  });

  it("undo and redo restore the exact states, for a choice and for an edit that renames it", () => {
    const h = new History(stateOf(doc(shape)));
    const states = [h.current];
    for (const command of [
      { cmd: "setConnection", args: { id: "c1", set: { connector_sides: { "b2.a": ["-x"] } } } },
      { cmd: "reverseBar", args: { id: "b2" } },
      { cmd: "setConnection", args: { id: "c1", set: { connector_sides: { "b2.b": null } } } },
      { cmd: "setConnection", args: { id: "c1", set: { connector_sides: null } } },
    ]) {
      expect(h.apply([command], ENV).ok, JSON.stringify(command)).toBe(true);
      states.push(h.current);
    }
    expect(states.map((s) => conn(s).connector_sides)).toEqual([
      undefined,
      { "b2.a": ["-x"] },
      { "b2.b": ["+x"] },
      {},
      undefined,
    ]);
    expect(conn(states.at(-1) as State)).not.toHaveProperty("connector_sides");
    for (const s of states.slice(0, -1).reverse()) {
      expect(h.undo().ok).toBe(true);
      expect(h.current).toBe(s);
    }
    for (const s of states.slice(1)) {
      expect(h.redo().ok).toBe(true);
      expect(h.current).toBe(s);
    }
  });
});

describe("an error's path names the end as the edit leaves it (bc 7)", () => {
  /** Two sides for one bracket: the second is an error, at its own index. */
  const extra = (end: End, patch: Json = {}) => {
    const shape: Shape = { item: "Q40", roll: 0, end };
    const sides = { connections: { c1: { connector_sides: { [`b2.${end}`]: ["+x", "-x"] } } } };
    return stateOf(doc(shape, mergePatch(sides, patch) as Json));
  };
  const fields = (s: State) =>
    derived(s)
      .diagnostics.filter((d) => d.severity === "error")
      .map((d) => `${d.entity} ${d.field} ${d.refs}`);

  it("when the bar is reversed, split or copied", () => {
    expect(fields(extra("a"))).toEqual(["c1 connector_sides/b2.a/1 b2"]);
    const reversed = ok(extra("a"), { cmd: "reverseBar", args: { id: "b2" } });
    expect(fields(reversed)).toEqual(["c1 connector_sides/b2.b/1 b2"]);
    const split = ok(extra("b"), { cmd: "splitBar", args: { id: "b2", at_mm: 250, run: true } });
    expect(fields(split)).toEqual(["c1 connector_sides/b3.b/1 b3"]);
    const copied = ok(extra("a"), {
      cmd: "array",
      args: { ids: ["b2"], along: "b1", pitch_mm: 300, count: 2 },
    });
    expect(fields(copied)).toEqual([
      "c1 connector_sides/b2.a/1 b2",
      "c2 connector_sides/b3.a/1 b3",
    ]);
    const mirrored = ok(extra("b"), {
      cmd: "mirror",
      args: { ids: ["b2"], plane: { axis: "x", at_mm: 700 } },
    });
    const [end] = conn(mirrored, "c2").ends as [string];
    expect(fields(mirrored)).toEqual([
      "c1 connector_sides/b2.b/1 b2",
      `c2 connector_sides/${end}/1 b3`,
    ]);
  });
});

describe("what is written", () => {
  /** Every number in a value that is -0, by its path. JSON text can't show one: it says 0. */
  function minusZeros(v: unknown, path = ""): string[] {
    if (typeof v === "number") return Object.is(v, -0) ? [path] : [];
    if (typeof v !== "object" || v === null) return [];
    return Object.entries(v).flatMap(([k, x]) => minusZeros(x, `${path}/${k}`));
  }

  it("has no -0, though derive's own records do", () => {
    const own: string[] = [];
    for (const [name, shape] of named) {
      const records = [
        ...derived(stateOf(doc(shape))).connectors,
        ...chosen(shape).flatMap(({ was }) => was.connectors),
      ];
      expect(records.length).toBeGreaterThan(1);
      const sides = records.flatMap((r) =>
        r.status === "unplaced" ? [] : [r.side, ...(r.choices ?? [])],
      );
      if (minusZeros(sides).length > 0) own.push(name);
      expect(
        records.flatMap((r) => minusZeros(connectorJson(r))),
        name,
      ).toEqual([]);
    }
    // The joints that make this a test: without one, it would pass whatever was written.
    expect(own).toContain("Q120 rolled 180, on its end a");
    expect(own).toContain("Q120 rolled 270, on its end b");
  });
});
