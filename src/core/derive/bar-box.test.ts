import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { CatalogSet } from "#catalog/link.ts";
import { pinLock } from "../lock/pin.ts";
import { documentRefs } from "../lock/refs.ts";
import { lockItems } from "../lock/source.ts";
import { openLiveCatalogs } from "../project/open.ts";
import { FIXTURES } from "../testing.ts";
import { add, dot, scale, type V3 } from "../vec.ts";
import { BoxIndex } from "./connector-index.ts";
import { barPrisms, barWorldBox, boxOf, boxPrism, goesInto, type Prism } from "./convex.ts";
import { type Derived, type DerivedBar, derive } from "./derive.ts";

/**
 * A bar's world box (`barWorldBox`, bc 4) holds its whole body, wherever its section lies off its
 * design line. What stands in a bracket's way is looked for among these boxes, so a bar whose box
 * were wrong would be missed, with nothing to say so. Every bar here is a real derived one.
 */

const CATALOGS = ["test", "test-open", "test-bc", "test-geo"].map((c) => `../../catalogs/${c}`);
let set: CatalogSet;
beforeAll(async () => {
  const live = await openLiveCatalogs(join(FIXTURES, "golden-gen", "G56"), { catalogs: CATALOGS });
  expect(live.diagnostics).toEqual([]);
  set = live.set;
});

type Json = Record<string, unknown>;

/** Derives bars (and joints) that must have no error. */
function derived(bars: Json, connections: Json = {}): Derived {
  const doc = {
    schema: "alukit.project/1",
    name: "boxes",
    catalogs: CATALOGS,
    bars,
    connections,
  } as never;
  const pinned = pinLock(set, documentRefs(doc), undefined, { kind: "refresh" });
  expect(pinned.missing).toEqual([]);
  const d = derive(doc, lockItems(pinned.lock));
  const errors = d.diagnostics.filter((x) => x.severity === "error");
  expect(errors.map((x) => `${x.entity} ${x.field}: ${x.message}`)).toEqual([]);
  return d;
}

const one = (bar: Json): DerivedBar => derived({ b1: bar }).bars.get("b1") as DerivedBar;

describe("a bar's world box, worked by hand", () => {
  /**
   * A channel 50 x 100, about its centre in its own section. Anchored by its -x-y corner and moved
   * by [10, 5], it lies from 10 to 60 along its x and from 5 to 105 along its y, all on one side of
   * the design line. Centred, its box would be -25 to 25 and -50 to 50.
   */
  const channel = (a: V3, b: V3, more: Json = {}): Json => ({
    item: "test-open:C-100x50x6x8",
    a,
    b,
    anchor: "-x-y",
    off_mm: [10, 5],
    ...more,
  });
  const A: V3 = [100, 200, 300];
  const B: V3 = [500, 200, 300];

  it.each<[string, Json, V3, V3]>([
    // Along +X, y is up (+Z) and x = y × t is +Y.
    ["along +X", channel(A, B), [100, 210, 305], [500, 260, 405]],
    // A roll of 90 turns x to +Z and y to -Y; 180 turns both over; 270 gives -Z and +Y.
    ["rolled 90", channel(A, B, { roll_deg: 90 }), [100, 95, 310], [500, 195, 360]],
    ["rolled 180", channel(A, B, { roll_deg: 180 }), [100, 140, 195], [500, 190, 295]],
    ["rolled 270", channel(A, B, { roll_deg: 270 }), [100, 205, 240], [500, 305, 290]],
    // The other way, along -X, x is -Y.
    ["its ends in the other order", channel(B, A), [100, 140, 305], [500, 190, 405]],
    // End b is cut on the plane X + Z = 800: at Z = 305 it is at X = 495, the farthest it reaches.
    [
      "one end cut at 45",
      channel(A, B, { ends: { b: { plane: { point: B, normal: [1, 0, 1] }, cut: "angle" } } }),
      [100, 210, 305],
      [495, 260, 405],
    ],
    // Up a 3-4-5 slope, t = (0.8, 0, 0.6), so y = (-0.6, 0, 0.8) and x = +Y. Its corners are 5 and
    // 105 along y from each end: (-3, 4) and (-63, 84) from A, (397, 304) and (337, 384) at B.
    ["sloping", channel([0, 0, 0], [400, 0, 300]), [-63, 10, 4], [397, 60, 384]],
    // An equal angle, 76.2 each way about its origin, with its heel at (-38.1, -38.1). Anchored by
    // that datum, it lies from 10 to 86.2 along its x and from 5 to 81.2 along its y.
    [
      "anchored by its section's own datum, an angle's heel",
      { item: "test-open:L-76.2x6.35", a: A, b: B, anchor: "heel", off_mm: [10, 5] },
      [100, 210, 305],
      [500, 286.2, 381.2],
    ],
  ])("%s", (_name, bar, lo, hi) => {
    const box = barWorldBox(one(bar));
    for (const [got, want] of [
      [box.lo, lo],
      [box.hi, hi],
    ] as const) {
      got.forEach((v, i) => {
        expect(v).toBeCloseTo(want[i] as number, 9);
      });
    }
  });
});

/**
 * Sections that are symmetric, and two that aren't: a channel and an angle. Each one's box is
 * centred on its own origin: it is the bars that are set off their design lines.
 */
const SECTIONS = [
  "test-open:C-100x50x6x8",
  "test-open:L-76.2x6.35",
  "test-geo:FB-50x10",
  "test-geo:RHS-100x50x4",
  "test-geo:TUBE-18x2",
  "test-bc:Q80",
];
/**
 * Anchors and offsets: the centre, the middle of a side and a corner, some with an offset, small
 * or large. A section's own datum is the kind not here: it is worked by hand above.
 */
const PLACED: (readonly [string, readonly [number, number]])[] = [
  ["c", [0, 0]],
  ["c", [13, -7]],
  ["+x", [0, 0]],
  ["-y", [-120, 85]],
  ["-x-y", [0, 0]],
  ["-x-y", [13, -7]],
  ["+x+y", [-120, 85]],
  ["-x+y", [13, -7]],
];
const ROLLS = [0, 90, 180, 270];
/** Along each axis and on a slope, with the ends in both orders. */
const LINES: [V3, V3][] = (
  [
    [
      [0, 0, 0],
      [900, 0, 0],
    ],
    [
      [0, 0, 0],
      [0, 900, 0],
    ],
    [
      [0, 0, 0],
      [0, 0, 900],
    ],
    [
      [0, 0, 0],
      [700, 300, 500],
    ],
  ] as [V3, V3][]
).flatMap(([p, q]): [V3, V3][] => [
  [p, q],
  [q, p],
]);

/** Whether every point is in a box, but for rounding. */
const holds = (box: { lo: V3; hi: V3 }, p: V3) =>
  p.every((v, i) => v >= (box.lo[i] as number) - 1e-9 && v <= (box.hi[i] as number) + 1e-9);

/** The bars of one section, each with a name that says how it is placed. */
function field(item: string, angled: boolean): { names: string[]; bars: DerivedBar[] } {
  const names: string[] = [];
  const bars: Json = {};
  for (const [anchor, off] of PLACED) {
    for (const roll of ROLLS) {
      for (const [a, b] of LINES) {
        const along = b.map((v, i) => v - (a[i] as number)) as unknown as V3;
        // Cut planes through the ends, tilted off square two different ways.
        const n = (tilt: V3): V3 => add(scale(along, 1 / Math.sqrt(dot(along, along))), tilt);
        const ends = {
          a: { plane: { point: a, normal: n([0.1, 0.35, -0.2]) }, cut: "angle" },
          b: { plane: { point: b, normal: n([-0.3, 0.15, 0.25]) }, cut: "angle" },
        };
        names.push(`${anchor} [${off}] rolled ${roll}, ${a} to ${b}`);
        bars[`b${names.length}`] = {
          item,
          a,
          b,
          anchor,
          off_mm: off,
          roll_deg: roll,
          ...(angled ? { ends } : {}),
        };
      }
    }
  }
  const d = derived(bars);
  return { names, bars: names.map((_, i) => d.bars.get(`b${i + 1}`) as DerivedBar) };
}

describe("a bar's world box holds every point of its body", () => {
  it.each(
    SECTIONS.flatMap((item) => [[item, "square", false] as const, [item, "angled", true] as const]),
  )("%s, with %s ends", (item, _ends, angled) => {
    const { names, bars } = field(item, angled);
    expect(bars).toHaveLength(PLACED.length * ROLLS.length * LINES.length);
    const outside: string[] = [];
    let offCentre = 0;
    let tilted = 0;
    bars.forEach((b, i) => {
      const box = barWorldBox(b);
      const points = barPrisms(b).flatMap((p) => p.pts);
      expect(points.length).toBeGreaterThan(7);
      const bad = points.filter((p) => !holds(box, p));
      if (bad.length > 0) outside.push(`${names[i]}: ${bad.length} of ${points.length} points`);
      const { x0, x1, y0, y1 } = b.placed.box;
      if (Math.abs(x0 + x1) > 1 || Math.abs(y0 + y1) > 1) offCentre++;
      const square = (e: { normal: V3 }) => Math.abs(dot(e.normal, b.placed.frame.t)) > 1 - 1e-9;
      if (!square(b.ends.a) && !square(b.ends.b)) tilted++;
      // A flat bar is its section's box, so its body reaches every side of its world box too.
      if (item === "test-geo:FB-50x10") {
        const own = boxOf(points);
        for (const k of [0, 1, 2]) {
          expect(box.lo[k]).toBeCloseTo(own.lo[k] as number, 9);
          expect(box.hi[k]).toBeCloseTo(own.hi[k] as number, 9);
        }
      }
    });
    expect(outside).toEqual([]);
    // What the sweep is for: most of its bars lie off their line, and every angled one is cut so.
    expect(offCentre).toBeGreaterThan(bars.length / 2);
    expect(tilted).toBe(angled ? bars.length : 0);
  });

  it.each(SECTIONS)("%s, mitred at a corner", (item) => {
    for (const anchor of ["c", "-y", "+y"]) {
      for (const dy of [0, 45]) {
        const placed = { item, anchor, off_mm: [0, dy] };
        const d = derived(
          {
            b1: { ...placed, a: [0, 0, 0], b: [1000, 0, 0] },
            b2: { ...placed, a: [1000, 0, 0], b: [1000, 600, 0] },
          },
          { c1: { type: "miter", ends: ["b1.b", "b2.a"] } },
        );
        for (const id of ["b1", "b2"]) {
          const b = d.bars.get(id) as DerivedBar;
          const end = id === "b1" ? b.ends.b : b.ends.a;
          expect(Math.abs(dot(end.normal, b.placed.frame.t))).toBeCloseTo(Math.SQRT1_2, 9);
          const box = barWorldBox(b);
          const points = barPrisms(b).flatMap((p) => p.pts);
          expect(points.filter((p) => !holds(box, p))).toEqual([]);
        }
      }
    }
  });
});

describe("the index, with these boxes", () => {
  it("finds every bar that goes into a body, as a scan of all of their prisms does", () => {
    // Channels and angles that cross the same 900 mm cube, each off its own line, and cubes of 60
    // all through it.
    const bars: Json = {};
    const lines: [V3, V3][] = [
      [
        [0, 300, 300],
        [900, 300, 300],
      ],
      [
        [450, 0, 450],
        [450, 900, 450],
      ],
      [
        [600, 600, 900],
        [600, 600, 0],
      ],
      [
        [0, 0, 100],
        [800, 700, 800],
      ],
    ];
    lines.forEach(([a, b], i) => {
      ["-x-y", "+x+y"].forEach((anchor, j) => {
        bars[`b${2 * i + j + 1}`] = {
          item: j === 0 ? "test-open:C-100x50x6x8" : "test-open:L-76.2x6.35",
          a,
          b,
          anchor,
          off_mm: [j === 0 ? 90 : -110, 60],
          roll_deg: 90 * i,
        };
      });
    });
    const d = derived(bars);
    const members = [...d.bars.values()];
    const index = new BoxIndex();
    members.forEach((b, i) => {
      const { lo, hi } = barWorldBox(b);
      index.add(i, lo, hi);
    });
    const prisms = members.map(barPrisms);
    const into = (body: Prism) => (i: number) =>
      (prisms[i] as Prism[]).some((p) => goesInto(body, p));
    let found = 0;
    const world = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] } as const;
    for (let x = -100; x < 1000; x += 100) {
      for (let y = -100; y < 1000; y += 100) {
        for (let z = -100; z < 1000; z += 100) {
          const cube = boxPrism({ origin: [x, y, z], ...world }, [
            [0, 0, 0],
            [60, 60, 60],
          ]);
          const scan = members.map((_, i) => i).filter(into(cube));
          expect(index.near(cube.lo, cube.hi).filter(into(cube)), `${x} ${y} ${z}`).toEqual(scan);
          found += scan.length;
        }
      }
    }
    expect(found).toBeGreaterThan(50);
  });
});
