import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ConnectorItem } from "#catalog/schema/items.ts";
import { type ConnectorShape, connectorDrawing, pinHead } from "#core/connector-shape.ts";
import { type Derived, derive } from "#core/derive/derive.ts";
import { area2, inPolygon, type P2 } from "#core/derive/polygon.ts";
import type { ConnectorInstance } from "#core/derive/types.ts";
import type { ItemSource } from "#core/items.ts";
import { LockFile } from "#core/lock/schema.ts";
import { lockItems } from "#core/lock/source.ts";
import { FIXTURES, readJson } from "#core/testing.ts";
import { connectorBounds } from "./connector-bounds.ts";
import { connectorEdges, connectorMesh, HOLE_SIDES } from "./connectors.ts";
import type { MeshData } from "./data.ts";
import { meshDisplay } from "./display.ts";

/**
 * The connectors' drawings in the display model, and their triangles and edges
 * (docs/notes/butt-connectors-3d-plan.md §4, "bc").
 */

/** An unplaced record: the display model reads a record's item and nothing else. */
const record = (n: number, item: string): ConnectorInstance => ({
  id: `c${n}.k1`,
  connection: `c${n}`,
  item,
  end: "b2.a",
  fidelity: "none",
  status: "unplaced",
  reason: "no-rule",
  text: "a sample record",
});

describe("the items' drawings in the display model (bc)", () => {
  function open(name: string): { derived: Derived; items: ItemSource } {
    const raw = readJson(join(FIXTURES, name, "alukit.json"));
    const lock = LockFile.parse(readJson(join(FIXTURES, name, "alukit.lock.json")));
    const items = lockItems(lock);
    return { derived: derive(raw, items), items };
  }

  it("is empty with no records", () => {
    const { derived, items } = open("golden-gen/G47");
    expect(meshDisplay({ ...derived, connectors: [] }, items).connectors).toEqual({});
  });

  it("has each recorded item that has a drawing, read once, in id order", () => {
    const { derived, items } = open("golden-gen/G47");
    const read: string[] = [];
    const counted: ItemSource = {
      ...items,
      item: (ref) => {
        read.push(ref);
        return items.item(ref);
      },
    };
    const before = meshDisplay({ ...derived, connectors: [] }, counted);
    const others = read.length;
    read.length = 0;
    const pin = "test-qc:QC40";
    // A pin on two joints, then items with no drawing: a recipe, a bar, and one that isn't there.
    const records = ["test-qc:QC-2", pin, "test-qc:Q40", pin, "test-qc:NO-SUCH"];
    const display = meshDisplay(
      { ...derived, connectors: records.map((item, i) => record(i + 1, item)) },
      counted,
    );
    const found = items.item(pin);
    if (!found.ok) throw new Error("no pin in the lock");
    expect(display.connectors).toEqual({ [pin]: connectorDrawing(found.item as ConnectorItem) });
    expect(display.connectors[pin]?.fidelity).toBe("partial");
    // One read for each different item, and nothing else in the display model moves.
    expect(read.length - others).toBe(4);
    expect(read.filter((r) => r === pin)).toHaveLength(1);
    expect({ ...display, connectors: {} }).toEqual(before);
  });

  it("does not depend on the records' order", () => {
    const { derived, items } = open("golden-ends/G27");
    const bracket = (leg: number) => ({
      kind: "connector",
      subtype: "bracket",
      name: "a synthetic bracket",
      fits: ["s"],
      prov: { src: "src" },
      bbox_mm: [
        [0, -17, 0],
        [leg, 17, leg],
      ],
    });
    const own: Record<string, unknown> = { "x:B2": bracket(47), "x:B10": bracket(113) };
    const source: ItemSource = {
      ...items,
      item: (ref) =>
        own[ref]
          ? ({ ok: true, id: ref, item: own[ref] } as ReturnType<ItemSource["item"]>)
          : items.item(ref),
    };
    const drawings = (ids: string[]) =>
      meshDisplay({ ...derived, connectors: ids.map((id, i) => record(i + 1, id)) }, source)
        .connectors;
    const a = drawings(["x:B10", "x:B2"]);
    // In id order, where B2 comes before B10, not in the order of their characters.
    expect(Object.keys(a)).toEqual(["x:B2", "x:B10"]);
    expect(JSON.stringify(a)).toBe(JSON.stringify(drawings(["x:B2", "x:B10"])));
  });

  // The projects whose butts bill a connector with a body (the plan, §1.1), with the items the
  // display model must draw. Read from each project's own files, apart from AluKit's code: the
  // item a butt's `connector` names in its alukit.json, and that item in its alukit.lock.json.
  // - cart: c33 names test-geo:PLT-8, a plate with a `bbox_mm`. Its pivots' hinge has a box too,
  //   but a pivot is no butt, so it has no records.
  // - G30, G31: test-joint:BUSH-END and test-joint:END-AX, end connectors with no `shape`,
  //   `bbox_mm` or head in their `dims`, so nothing is drawn.
  // - G47, G49: test-qc:QC40 and test-cover:HC40, pins, with a head in their `dims`.
  // - G50: test-cover:HR-2, a recipe whose mount holds HC40, which is what is drawn.
  it.each([
    ["cart", ["test-geo:PLT-8"]],
    ["golden-gen/G30", []],
    ["golden-gen/G31", []],
    ["golden-gen/G47", ["test-qc:QC40"]],
    ["golden-gen/G49", ["test-cover:HC40"]],
    ["golden-gen/G50", ["test-cover:HC40"]],
  ] as const)(
    "holds each item its records name that has a drawing, and no other: %s",
    (name, drawn) => {
      const { derived, items } = open(name);
      const display = meshDisplay(derived, items);
      expect(Object.keys(display.connectors)).toEqual(drawn);
      expect(Object.keys(display)).toEqual([
        "bars",
        "sections",
        "parts",
        "fasteners",
        "connectors",
        "connectorFasteners",
      ]);
    },
  );
});

type Angle = Extract<ConnectorShape, { kind: "angle" }>;
type Pin = Extract<ConnectorShape, { kind: "pin" }>;

/**
 * The shape of a synthetic angle, made from its lengths as a catalog's is. Its two mount holes,
 * one a leg, are 5 across at the middle of each leg unless `holes` gives where and how wide.
 */
function angle(
  [X, W, Z]: readonly [number, number, number],
  base: number,
  stand: number,
  more: {
    tip?: number;
    strut?: readonly [number, number, number];
    chamfer?: readonly [number, number, number?];
    holes?: { x: number; z: number; d: number };
  } = {},
): Angle {
  const src = (v: number) => ({ v, src: "src" });
  const { tip, strut, chamfer } = more;
  const holes = more.holes ?? { x: X / 2, z: Z / 2, d: 5 };
  const item = ConnectorItem.parse({
    kind: "connector",
    subtype: "bracket",
    name: "a synthetic angle",
    fits: ["s"],
    prov: { src: "src" },
    bbox_mm: [
      [0, -W / 2, 0],
      [X, W / 2, Z],
    ],
    mounts: [
      {
        plane: { point_mm: [0, 0, 0], normal: [0, 0, -1] },
        holes: [{ at_mm: [holes.x, 0, 0], d_mm: holes.d }],
      },
      {
        plane: { point_mm: [0, 0, 0], normal: [-1, 0, 0] },
        holes: [{ at_mm: [0, 0, holes.z], d_mm: holes.d }],
      },
    ],
    shape: {
      kind: "angle",
      base_mm: src(base),
      stand_mm: src(stand),
      ...(tip ? { tip_r_mm: src(tip) } : {}),
      ...(strut
        ? { strut: { base_at_mm: src(strut[0]), stand_at_mm: src(strut[1]), t_mm: src(strut[2]) } }
        : {}),
      ...(chamfer
        ? {
            chamfer: {
              base_at_mm: src(chamfer[0]),
              stand_at_mm: src(chamfer[1]),
              ...(chamfer[2] !== undefined ? { r_mm: src(chamfer[2]) } : {}),
            },
          }
        : {}),
    },
  });
  const d = connectorDrawing(item);
  if (d?.shape.kind !== "angle") throw new Error("the lengths make no angle");
  return d.shape;
}

// Made-up sizes: no real bracket's.
const PLAIN = angle([61, 26, 61], 11, 9);
const ROUNDED = angle([61, 26, 61], 11, 9, { tip: 7 });
const STRUTTED = angle([113, 34, 113], 13, 12.4, { tip: 5, strut: [82, 76, 9] });
const THIN = angle([113, 34, 113], 13, 12, { strut: [82, 79, 0.05] });
/** A solid chamfer across the inside corner, blended into both legs, and rounded tips. */
const CHAMFERED = angle([61, 26, 61], 11, 9, {
  tip: 7,
  chamfer: [27, 29, 5],
  holes: { x: 40, z: 40, d: 9 },
});
/** The same chamfer with sharp ends. */
const SHARP_CHAMFER = angle([61, 26, 61], 11, 9, {
  chamfer: [27, 29],
  holes: { x: 40, z: 40, d: 9 },
});
/** An outline with two concave corners and two openings, one of them concave. */
const CONCAVE: Angle = {
  kind: "angle",
  ring: [
    [0, 0],
    [60, 0],
    [60, 40],
    [40, 40],
    [40, 25],
    [30, 25],
    [30, 40],
    [0, 40],
  ],
  holes: [
    [
      [5, 5],
      [5, 35],
      [25, 35],
      [25, 30],
      [10, 30],
      [10, 5],
    ],
    [
      [45, 5],
      [45, 35],
      [55, 35],
      [55, 5],
    ],
  ],
  y0: 3,
  y1: 10,
  drills: [],
};
/** The same shape, every ring of it wound the wrong way. */
const REVERSED: Angle = {
  ...STRUTTED,
  ring: [...STRUTTED.ring].reverse(),
  holes: STRUTTED.holes.map((h) => [...h].reverse()),
};
const ANGLES = {
  plain: PLAIN,
  "rounded tips": ROUNDED,
  "a strut": STRUTTED,
  "a thin strut": THIN,
  "a blended chamfer": CHAMFERED,
  "a sharp chamfer": SHARP_CHAMFER,
  "a concave outline and openings": CONCAVE,
  "reversed winding": REVERSED,
} satisfies Record<string, Angle>;

const FLAT: Pin = { kind: "pin", head_d: 18, head_h: 4.48, neck_d: 7.8 };
const DOMED: Pin = { ...FLAT, dome_r: 17.5 };
const HALF: Pin = { ...FLAT, head_h: 9, dome_r: 9 };
const PINS = { "a flat head": FLAT, "a domed head": DOMED, "a half-sphere head": HALF };

const BOX: ConnectorShape = {
  kind: "box",
  box: [
    [-15, -40.1, 0],
    [15.3, 40, 2.5],
  ],
};

type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const at = (a: Float32Array, i: number): V => [
  a[3 * i] as number,
  a[3 * i + 1] as number,
  a[3 * i + 2] as number,
];
const key = (p: V) => p.map((x) => (x === 0 ? 0 : x)).join(",");

/** A mesh's triangles, as points with their vertices' normals. */
function triangles(m: MeshData): { p: [V, V, V]; n: [V, V, V] }[] {
  const idx = m.indices ?? Uint32Array.from({ length: m.positions.length / 3 }, (_, i) => i);
  const out = [];
  for (let t = 0; t < idx.length; t += 3) {
    const [i, j, k] = [idx[t], idx[t + 1], idx[t + 2]] as [number, number, number];
    out.push({
      p: [at(m.positions, i), at(m.positions, j), at(m.positions, k)] as [V, V, V],
      n: [at(m.normals, i), at(m.normals, j), at(m.normals, k)] as [V, V, V],
    });
  }
  return out;
}

/**
 * That a mesh is one closed skin wound outward, and its volume. Every edge is used once each way,
 * with corners matched by their exact 32-bit points, no triangle is flat, and each vertex's
 * normal is a unit one on its triangle's side. A closed skin whose volume is positive faces out.
 */
function closedVolume(m: MeshData): number {
  const used = new Map<string, number>();
  let six = 0;
  for (const { p, n } of triangles(m)) {
    const [a, b, c] = p;
    const face = cross(sub(b, a), sub(c, a));
    expect(dot(face, face)).toBeGreaterThan(0);
    for (const v of n) {
      expect(Math.hypot(...v)).toBeCloseTo(1, 6);
      expect(dot(v, face)).toBeGreaterThan(0);
    }
    six += dot(a, cross(b, c));
    for (const [from, to] of [
      [a, b],
      [b, c],
      [c, a],
    ] as [V, V][]) {
      const k = `${key(from)} > ${key(to)}`;
      used.set(k, (used.get(k) ?? 0) + 1);
    }
  }
  expect(used.size).toBeGreaterThan(0);
  const unmatched = [...used].filter(
    ([k, times]) => times !== 1 || used.get(k.split(" > ").reverse().join(" > ")) !== 1,
  );
  expect(unmatched).toEqual([]);
  return six / 6;
}

function bounds(a: Float32Array): [V, V] {
  const lo: V = [Infinity, Infinity, Infinity];
  const hi: V = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < a.length / 3; i++) {
    for (const k of [0, 1, 2] as const) {
      lo[k] = Math.min(lo[k], at(a, i)[k]);
      hi[k] = Math.max(hi[k], at(a, i)[k]);
    }
  }
  return [lo, hi];
}

/** Bounds exact to a mesh's 32-bit numbers: a circle has corners on both axes, so none is lost. */
function expectExactBounds(a: Float32Array, shape: ConnectorShape, neck?: number) {
  const want = connectorBounds(shape, neck).map((v) => v.map((x) => Math.fround(x) + 0));
  expect(bounds(a).map((v) => v.map((x) => x + 0))).toEqual(want);
}

const net = (s: Angle) =>
  Math.abs(area2(s.ring)) - s.holes.reduce((sum, h) => sum + Math.abs(area2(h)), 0);

const segments = (a: Float32Array): [V, V][] =>
  Array.from({ length: a.length / 6 }, (_, i) => [at(a, 2 * i), at(a, 2 * i + 1)]);

/** Every edge of a mesh's triangles, both ways. */
const meshEdges = (m: MeshData) =>
  new Set(
    triangles(m).flatMap(({ p: [a, b, c] }) =>
      (
        [
          [a, b],
          [b, c],
          [c, a],
        ] as [V, V][]
      ).flatMap(([p, q]) => [`${key(p)} > ${key(q)}`, `${key(q)} > ${key(p)}`]),
    ),
  );

describe("a connector's triangles (bc)", () => {
  it.each(Object.entries(ANGLES))("close round an angle's net profile: %s", (_, shape) => {
    const m = connectorMesh(shape);
    const width = shape.y1 - shape.y0;
    // The rounded tips' chords are corners of the profile itself, so its area is the mesh's to
    // the 32-bit numbers: one part in a million.
    expect(closedVolume(m) / (net(shape) * width)).toBeCloseTo(1, 6);
    expectExactBounds(m.positions, shape);
    // Only a pin has a neck.
    expect(connectorMesh(shape, 5)).toEqual(m);
  });

  it("lose at most 0.1 % of a rounded tip's leg to its chords", () => {
    // Each tip loses the corner outside its arc: r² (1 − π/4).
    const round = (11 * 61 + 9 * 50 - 2 * 49 * (1 - Math.PI / 4)) * 26;
    const volume = closedVolume(connectorMesh(ROUNDED));
    expect(volume).toBeLessThan(round);
    expect(volume).toBeGreaterThan(round * 0.999);
  });

  it.each(Object.entries(ANGLES))(
    "cut each opening through both end faces, and wall it: %s",
    (_, shape) => {
      const tris = triangles(connectorMesh(shape));
      const corners = [shape.ring, ...shape.holes].reduce((sum, r) => sum + r.length, 0);
      const inside = (h: readonly P2[], t: P2) => inPolygon(t, h);
      for (const y of [shape.y0, shape.y1]) {
        const cap = tris.filter(({ p }) => p.every((v) => v[1] === Math.fround(y)));
        // All of a face's corners are used: n + 2h − 2 triangles.
        expect(cap).toHaveLength(corners + 2 * shape.holes.length - 2);
        for (const { p, n } of cap) {
          expect(n[0]).toEqual([0, y === shape.y0 ? -1 : 1, 0].map((x) => x + 0));
          const mid: P2 = [(p[0][0] + p[1][0] + p[2][0]) / 3, (p[0][2] + p[1][2] + p[2][2]) / 3];
          expect(inPolygon(mid, shape.ring)).toBe(true);
          for (const h of shape.holes) expect(inside(h, mid)).toBe(false);
        }
      }
      // Two triangles wall each side of an opening, facing into it.
      for (const h of shape.holes) {
        for (const [i, a] of h.entries()) {
          const b = h[(i + 1) % h.length] as P2;
          const ends = [a, b].flatMap(([x, z]) =>
            [shape.y0, shape.y1].map((y) => key([x, y, z].map(Math.fround) as V)),
          );
          const wall = tris.filter(({ p }) => p.every((v) => ends.includes(key(v))));
          expect(wall).toHaveLength(2);
          const n = wall[0]?.n[0] as V;
          const step = 1e-4;
          const beside: P2 = [(a[0] + b[0]) / 2 + n[0] * step, (a[1] + b[1]) / 2 + n[2] * step];
          expect(inside(h, beside)).toBe(true);
        }
      }
    },
  );

  it.each(
    Object.entries(PINS).flatMap(([name, s]) =>
      [undefined, 0, 3.79].map((neck) => [`${name}, neck ${neck}`, s, neck] as const),
    ),
  )("close round a pin: %s", (_, shape, neck) => {
    const m = connectorMesh(shape, neck);
    const volume = closedVolume(m);
    expectExactBounds(m.positions, shape, neck);
    // Its circles have 32 sides: each slice is a 32-sided frustum, of 16 sin 11.25° r².
    const sides = 16 * Math.sin((11.25 * Math.PI) / 180);
    const profile = pinHead(shape);
    let exact = sides * (shape.neck_d / 2) ** 2 * (neck ?? 0);
    for (let i = 1; i < profile.length; i++) {
      const [r0, z0] = profile[i - 1] as P2;
      const [r1, z1] = profile[i] as P2;
      exact += (sides * (z0 - z1) * (r0 * r0 + r0 * r1 + r1 * r1)) / 3;
    }
    expect(volume / exact).toBeCloseTo(1, 6);
    // Under the round pin, whose dome is a spherical cap: its sides lose 0.64 %, and with its
    // chords CN40-01's head loses 0.86 % and a half sphere, the steepest dome, 1.60 %.
    const R = shape.head_d / 2;
    const dome = shape.dome_r ? shape.dome_r - Math.sqrt(shape.dome_r ** 2 - R * R) : 0;
    const cap = ((Math.PI * dome) / 6) * (3 * R * R + dome * dome);
    const round =
      Math.PI * R * R * (shape.head_h - dome) +
      cap +
      Math.PI * (shape.neck_d / 2) ** 2 * (neck ?? 0);
    expect(volume).toBeLessThan(round);
    expect(volume).toBeGreaterThan(round * (shape === HALF ? 0.98 : 0.99));
  });

  it("shade a pin's dome round, and everything else flat along its axis", () => {
    const centre = 17.5 - 4.48;
    let dome = 0;
    for (const { p, n } of triangles(connectorMesh(DOMED, 3.79))) {
      for (const k of [0, 1, 2] as const) {
        const [x, y, z] = p[k];
        // Below its rim, 1.988 down, only the dome is there.
        const below = p.every((v) => v[2] < -1.98);
        if (below) {
          dome++;
          const want = [x / 17.5, y / 17.5, (z - centre) / 17.5];
          for (const j of [0, 1, 2] as const) expect(n[k][j]).toBeCloseTo(want[j] as number, 5);
        } else expect(Math.abs(n[k][2])).toSatisfy((v: number) => v === 0 || v === 1);
      }
    }
    expect(dome).toBeGreaterThan(100);
  });

  it("take no neck from a length below 0", () => {
    expect(connectorMesh(DOMED, -1)).toEqual(connectorMesh(DOMED));
    expect(connectorEdges(DOMED, -1)).toEqual(connectorEdges(DOMED));
  });

  it("are a box's 12", () => {
    const m = connectorMesh(BOX);
    expect(closedVolume(m)).toBeCloseTo(30.3 * 80.1 * 2.5, 2);
    expect(triangles(m)).toHaveLength(12);
    expectExactBounds(m.positions, BOX);
  });

  it("close for every strutted angle in a fixed random sweep", () => {
    let seed = 4;
    const random = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let i = 0; i < 150; i++) {
      const d = i % 3;
      const pick = (lo: number, hi: number) => Number((lo + random() * (hi - lo)).toFixed(d));
      const [X, Z] = [pick(50, 120), pick(50, 120)];
      const [tb, ts] = [pick(4, 9), pick(4, 9)];
      const tip = random() < 0.5 ? Math.min(tb, ts, 3) : undefined;
      const strut = [pick(ts + 25, X - 4), pick(tb + 25, Z - 4), pick(1, 8)] as const;
      // Each hole in the last millimetre of its leg's flat, which the strut never reaches.
      const end = tip ?? 0;
      const holes = { x: X - end - 0.5, z: Z - end - 0.5, d: 0.5 };
      const shape = angle([X, pick(10, 90), Z], tb, ts, {
        ...(tip ? { tip } : {}),
        strut,
        holes,
      });
      const volume = net(shape) * (shape.y1 - shape.y0);
      expect(closedVolume(connectorMesh(shape)) / volume).toBeCloseTo(1, 5);
    }
  });

  it("keep the bracket lattice's 1,344 under its 150,000", () => {
    // The most an angle takes: a strut and rounded tips, or a blended chamfer and rounded tips.
    expect(triangles(connectorMesh(STRUTTED)).length * 1344).toBeLessThan(150_000);
    expect(triangles(connectorMesh(CHAMFERED)).length * 1344).toBeLessThan(150_000);
  });
});

describe("an angle's mount holes, cut through its legs (2026-12-07)", () => {
  /** A drill's opening, as the mesh cuts it: a regular polygon of `HOLE_SIDES` corners. */
  const opening = (d: number) =>
    (HOLE_SIDES / 2) * (d / 2) ** 2 * Math.sin((2 * Math.PI) / HOLE_SIDES);
  const drilled = Object.entries(ANGLES).filter(([, s]) => s.drills.length > 0);

  it("has a drill for each mount hole, through its leg from its mounting face", () => {
    expect(drilled.map(([name]) => name)).toEqual(
      Object.keys(ANGLES).filter((k) => k !== "a concave outline and openings"),
    );
    expect(PLAIN.drills).toEqual([
      { axis: "z", at: 30.5, y: 0, d: 5, from: 0, to: 11, mount: 0, hole: 0 },
      { axis: "x", at: 30.5, y: 0, d: 5, from: 0, to: 9, mount: 1, hole: 0 },
    ]);
  });

  it.each(drilled)("close round the profile less each hole: %s", (_, shape) => {
    const m = connectorMesh(shape, 0, true);
    const width = shape.y1 - shape.y0;
    const cut = shape.drills.reduce((sum, d) => sum + opening(d.d) * (d.to - d.from), 0);
    expect(cut).toBeGreaterThan(0);
    expect(closedVolume(m) / (net(shape) * width - cut)).toBeCloseTo(1, 5);
    expectExactBounds(m.positions, shape);
  });

  it.each(drilled)("wall each hole with faces toward its axis: %s", (_, shape) => {
    const m = connectorMesh(shape, 0, true);
    for (const d of shape.drills) {
      // A wall's triangle lies on the hole's cylinder, between its two faces.
      const onWall = triangles(m).filter(({ p }) =>
        p.every((v) => {
          const [u, w] = d.axis === "z" ? [v[0], v[1]] : [v[2], v[1]];
          const along = d.axis === "z" ? v[2] : v[0];
          return (
            Math.abs(Math.hypot(u - d.at, w - d.y) - d.d / 2) < 1e-4 &&
            along >= d.from - 1e-6 &&
            along <= d.to + 1e-6
          );
        }),
      );
      expect(onWall).toHaveLength(2 * HOLE_SIDES);
      for (const { p, n } of onWall) {
        const [u, w] = d.axis === "z" ? [p[0][0], p[0][1]] : [p[0][2], p[0][1]];
        const inward = d.axis === "z" ? [d.at - u, d.y - w, 0] : [0, d.y - w, d.at - u];
        expect(dot(n[0], inward as V)).toBeGreaterThan(0);
      }
    }
  });

  it("are not cut in the plain mesh, which the view draws from afar", () => {
    for (const [, shape] of drilled) {
      const plain = connectorMesh(shape);
      expect(closedVolume(plain) / (net(shape) * (shape.y1 - shape.y0))).toBeCloseTo(1, 6);
      expect(triangles(connectorMesh(shape, 0, true)).length).toBeGreaterThan(
        triangles(plain).length,
      );
    }
  });

  it.each(drilled)("ring each hole at both faces, apart from the edges: %s", (_, shape) => {
    const { edges, rims } = connectorEdges(shape);
    expect(rims).toBeDefined();
    const all = meshEdges(connectorMesh(shape, 0, true));
    const plain = new Set(segments(edges).map(([a, b]) => `${key(a)} > ${key(b)}`));
    const rim = segments(rims as Float32Array);
    expect(rim).toHaveLength(2 * HOLE_SIDES * shape.drills.length);
    for (const [a, b] of rim) {
      expect(all).toContain(`${key(a)} > ${key(b)}`);
      expect(plain).not.toContain(`${key(a)} > ${key(b)}`);
    }
  });
});

describe("a connector's edges (bc)", () => {
  it.each([...Object.entries(ANGLES), ["a box", BOX] as const])(
    "are edges of its triangles, each once: %s",
    (_, shape) => {
      const { edges, open } = connectorEdges(shape);
      expect(open).toBeUndefined();
      expect("open" in connectorEdges(shape, 5)).toBe(false);
      const all = meshEdges(connectorMesh(shape));
      const seen = new Set<string>();
      for (const [a, b] of segments(edges)) {
        expect(all).toContain(`${key(a)} > ${key(b)}`);
        expect(seen).not.toContain(`${key(a)} > ${key(b)}`);
        seen.add(`${key(a)} > ${key(b)}`).add(`${key(b)} > ${key(a)}`);
      }
      expectExactBounds(edges, shape);
    },
  );

  it("are both ends of every ring, openings included, and the sharp corners between them", () => {
    // [the profile's corners, those that are sharp]
    for (const [shape, corners, sharp] of [
      [PLAIN, 6, 6],
      // The two rounded corners, 9 points each, are smooth. The other four are sharp.
      [ROUNDED, 22, 4],
      // Of the L's 6, the tips' 2 are smooth and the strut's 2 ends stand for the inside 1; then
      // the opening's 3.
      [STRUTTED, 23 + 3, 5 + 3],
      // A chamfer's blends, 3 points each, turn 22.5° a chord: smooth, as are the tips. Only the
      // three corners on the mounting faces are sharp: ROUNDED's inside corner is gone.
      [CHAMFERED, 2 + 9 + 3 + 3 + 9 + 1, 3],
      // With sharp ends, each end of the chamfer turns 45°: all 7 corners are sharp.
      [SHARP_CHAMFER, 7, 7],
      [CONCAVE, 8 + 6 + 4, 8 + 6 + 4],
    ] as const) {
      const all = segments(connectorEdges(shape).edges);
      const along = all.filter(([a, b]) => a[0] === b[0] && a[2] === b[2]);
      expect(all).toHaveLength(2 * corners + sharp);
      expect(along).toHaveLength(sharp);
      for (const [x, z] of shape.holes.flat()) {
        const here = along.filter(([a]) => a[0] === Math.fround(x) && a[2] === Math.fround(z));
        expect(here).toHaveLength(1);
      }
    }
    expect(segments(connectorEdges(BOX).edges)).toHaveLength(12);
  });

  it.each([
    // A flat head: the edges of its bearing face and its top.
    ["a flat head", FLAT, [0, -4.48]],
    // A dome that meets its rim at 59°.
    ["a domed head", DOMED, [0, -(4.48 - (17.5 - Math.sqrt(17.5 ** 2 - 81)))]],
    // A half sphere's rim is its bearing face's edge.
    ["a half-sphere head", HALF, [0]],
    // And a half sphere on a straight side meets it smoothly, so only the bearing face has one.
    ["a smooth dome", { ...HALF, head_h: 12 }, [0]],
  ] as [string, Pin, number[]][])("are a pin's sharp circles: %s", (_, shape, levels) => {
    const circles = (edges: Float32Array) => {
      const out = new Map<number, number>();
      for (const [a, b] of segments(edges)) {
        expect(a[2]).toBe(b[2]);
        out.set(a[2], (out.get(a[2]) ?? 0) + 1);
      }
      return out;
    };
    const head = connectorEdges(shape);
    expect(head).not.toHaveProperty("open");
    expect(circles(head.edges)).toEqual(new Map(levels.map((z) => [Math.fround(z), 32])));
    // A neck adds the circle where it meets the bearing face, at z = 0 too, and its open end.
    const { edges, open } = connectorEdges(shape, 3.79);
    const want = new Map(levels.map((z) => [Math.fround(z), z === 0 ? 64 : 32]));
    expect(circles(edges)).toEqual(want);
    expect(circles(open as Float32Array)).toEqual(new Map([[Math.fround(3.79), 32]]));
    const all = meshEdges(connectorMesh(shape, 3.79));
    for (const [a, b] of [...segments(edges), ...segments(open as Float32Array)]) {
      expect(all).toContain(`${key(a)} > ${key(b)}`);
    }
  });

  it("end a known neck in one closed ring of end-point pairs, in order", () => {
    const { open } = connectorEdges(DOMED, 3.79);
    const ring = segments(open as Float32Array);
    expect(ring).toHaveLength(32);
    for (const [i, [a, b]] of ring.entries()) {
      // Each pair starts where the last one ended, and the last ends at the first point.
      expect(b).toEqual(ring[(i + 1) % ring.length]?.[0]);
      expect(Math.hypot(a[0], a[1])).toBeCloseTo(3.9, 6);
      expect(a[2]).toBe(Math.fround(3.79));
    }
    expect(new Set(ring.map(([a]) => key(a))).size).toBe(32);
  });
});
