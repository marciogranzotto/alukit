import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { getAt, type Tree } from "#catalog/merge.ts";
import { BUILTIN_DIR, openCatalog } from "#catalog/open.ts";
import type { Valued } from "#catalog/schema/common.ts";
import { ConnectorItem } from "#catalog/schema/items.ts";
import { isValuedObject } from "#catalog/schema/valued.ts";
import {
  type ConnectorDrawing,
  connectorDrawing,
  connectorHoleProblems,
  connectorShapeProblems,
  cornerPlanes,
  pinHead,
  profileProblem,
} from "./connector-shape.ts";
import { area2, type P2 } from "./derive/polygon.ts";
import { FIXTURES, subdirs } from "./testing.ts";

/**
 * What a connector is drawn from (docs/notes/butt-connectors-3d-plan.md §4, "bc"): the contract,
 * the rules that make a shape, and what each catalog's connectors give. Expected points are worked
 * out by hand from the lengths beside them.
 */

/**
 * What is wrong with a drawing's estimates and measured values: each must be its item's own
 * estimated, or measured, value.
 */
function estimateProblems(item: ConnectorItem, d: ConnectorDrawing): string[] {
  const check =
    (src: "est" | "meas", what: string) => (e: ConnectorDrawing["estimated"][number]) => {
      const at = getAt(item as unknown as Tree, e.field);
      if (!isValuedObject(at)) return [`${e.field}: no valued field there`];
      if (at.src !== src) return [`${e.field}: not ${what}`];
      const said = { value: e.value, low: e.low, high: e.high, note: e.note };
      const held = { value: at.v, low: at.low, high: at.high, note: at.note };
      return JSON.stringify(said) === JSON.stringify(held) ? [] : [`${e.field}: another value`];
    };
  return [
    ...d.estimated.flatMap(check("est", "an estimate")),
    ...(d.measured ?? []).flatMap(check("meas", "measured")),
  ];
}

const src = (v: number) => ({ v, src: "src" as const });
const est = (v: number, low: number, high: number) => ({
  v,
  src: "est" as const,
  low,
  high,
  note: "synthetic",
});
const meas = (v: number, low: number, high: number, note = "measured on a synthetic drawing") => ({
  v,
  src: "meas" as const,
  low,
  high,
  note,
});

interface Mount {
  plane: { point_mm: number[]; normal: number[] };
  holes: { at_mm: number[]; d_mm: number }[];
}

/** The two mounts of a corner (the plan, §2.3), its heel at (x0, z0). */
const mounts = (x0 = 0, z0 = 0): [Mount, Mount] => [
  {
    plane: { point_mm: [x0, 0, z0], normal: [0, 0, -1] },
    holes: [{ at_mm: [x0 + 23, 0, z0], d_mm: 8 }],
  },
  {
    plane: { point_mm: [x0, 0, z0], normal: [-1, 0, 0] },
    holes: [{ at_mm: [x0, 0, z0 + 23], d_mm: 8 }],
  },
];

/** A synthetic connector, as a catalog writes it; `undefined` takes a field out. */
function connector(fields: Record<string, unknown>): ConnectorItem {
  const raw: Record<string, unknown> = {
    kind: "connector",
    subtype: "bracket",
    name: "a synthetic connector",
    fits: ["s40-c8"],
    prov: { src: "src", ref: "synthetic" },
    ...fields,
  };
  for (const k of Object.keys(raw)) if (raw[k] === undefined) delete raw[k];
  return ConnectorItem.parse(raw);
}

/** Made up, as every angle here is: 113 × 113 legs, 34 wide, a strut, and some estimates. */
const STRUTTED_FIELDS = {
  bbox_mm: [
    [0, -17, 0],
    [113, 17, 113],
  ],
  mounts: mounts(),
  shape: {
    kind: "angle",
    base_mm: src(13),
    stand_mm: est(12.4, 12.1, 12.9),
    strut: { base_at_mm: est(82, 81, 83), stand_at_mm: est(76, 75, 77), t_mm: src(9) },
  },
};
const STRUTTED = connector({
  ...STRUTTED_FIELDS,
  dims: { k_mm: { v: 3.2, src: "est", low: 3.1, high: 3.4, note: "synthetic" }, d_mm: 6 },
});

/** 61 × 61 legs, 26 wide, 11 and 9 thick, every length printed. */
const PLAIN_FIELDS = {
  bbox_mm: [
    [0, -13, 0],
    [61, 13, 61],
  ],
  mounts: mounts(),
  shape: { kind: "angle", base_mm: src(11), stand_mm: src(9) },
};

const PIN_DIMS = { dk_mm: 18, d_mm: 7.8, k_mm: 4.48, rf_mm: 17.5 };

function angleOf(item: ConnectorItem) {
  const d = connectorDrawing(item);
  if (d?.shape.kind !== "angle") throw new Error(`not an angle: ${JSON.stringify(d)}`);
  return { ...d, shape: d.shape };
}

const net = (s: { ring: readonly P2[]; holes: readonly (readonly P2[])[] }) =>
  [s.ring, ...s.holes].reduce((a, r) => a + area2(r), 0);

function closeTo(got: readonly P2[], want: readonly P2[]) {
  expect(got).toHaveLength(want.length);
  for (const [i, p] of want.entries()) {
    expect(got[i]?.[0], `point ${i} x`).toBeCloseTo(p[0], 9);
    expect(got[i]?.[1], `point ${i} z`).toBeCloseTo(p[1], 9);
  }
}

describe("a connector's drawing: the contract (bc)", () => {
  it("names each estimate by its path in the item, which leads to its value and range", () => {
    const d = angleOf(STRUTTED);
    expect(d.fidelity).toBe("estimated");
    // What the shape uses, in the schema's order: not the item's other estimate, dims/k_mm.
    expect(d.estimated).toEqual([
      { field: "shape/stand_mm", value: 12.4, low: 12.1, high: 12.9, note: "synthetic" },
      { field: "shape/strut/base_at_mm", value: 82, low: 81, high: 83, note: "synthetic" },
      { field: "shape/strut/stand_at_mm", value: 76, low: 75, high: 77, note: "synthetic" },
    ]);
    expect(estimateProblems(STRUTTED, d)).toEqual([]);
    // Each wrong one is found: another separator, no prefix, a printed value, a bare number, a
    // group of fields, and a value or a range that is not the item's.
    const [first] = d.estimated;
    if (!first) throw new Error("no estimate");
    for (const [wrong, problem] of [
      [{ ...first, field: "shape.stand_mm" }, "shape.stand_mm: no valued field there"],
      [{ ...first, field: "stand_mm" }, "stand_mm: no valued field there"],
      [{ ...first, field: "shape/base_mm" }, "shape/base_mm: not an estimate"],
      [{ ...first, field: "dims/d_mm" }, "dims/d_mm: no valued field there"],
      [{ ...first, field: "shape/strut" }, "shape/strut: no valued field there"],
      [{ ...first, value: 12.5 }, "shape/stand_mm: another value"],
      [{ ...first, low: undefined }, "shape/stand_mm: another value"],
    ] as const) {
      expect(estimateProblems(STRUTTED, { ...d, estimated: [wrong] })).toEqual([problem]);
    }
  });

  // A size measured to scale on the vendor's own drawing is sourced, not a guess: the shape is
  // parametric, drawn as plain metal, and the drawing still names each such size with its range
  // and its note, so the words can say where it came from.
  it("names each measured value, which leaves the shape parametric", () => {
    const item = connector({
      ...PLAIN_FIELDS,
      shape: {
        ...PLAIN_FIELDS.shape,
        stand_mm: meas(9, 8.95, 9.05),
        chamfer: { base_at_mm: meas(27, 26.9, 27.1), stand_at_mm: src(29) },
      },
    });
    const d = angleOf(item);
    expect([d.fidelity, d.estimated]).toEqual(["parametric", []]);
    const note = "measured on a synthetic drawing";
    expect(d.measured).toEqual([
      { field: "shape/stand_mm", value: 9, low: 8.95, high: 9.05, note },
      { field: "shape/chamfer/base_at_mm", value: 27, low: 26.9, high: 27.1, note },
    ]);
    expect(estimateProblems(item, d)).toEqual([]);
    // With one an estimate, it is estimated, and each list holds its own.
    const mixed = connector({
      ...PLAIN_FIELDS,
      shape: { ...PLAIN_FIELDS.shape, stand_mm: meas(9, 8.95, 9.05), base_mm: est(11, 10.8, 11.2) },
    });
    const m = angleOf(mixed);
    expect(m.fidelity).toBe("estimated");
    expect([m.estimated.map((e) => e.field), m.measured?.map((e) => e.field)]).toEqual([
      ["shape/base_mm"],
      ["shape/stand_mm"],
    ]);
    // A shape with no measured value has no `measured`, as before.
    expect(angleOf(connector(PLAIN_FIELDS))).not.toHaveProperty("measured");
  });

  it("gives the same drawing each time, and one that travels as JSON", () => {
    for (const item of [
      STRUTTED,
      connector(PLAIN_FIELDS),
      connector({ dims: PIN_DIMS }),
      connector({ bbox_mm: PLAIN_FIELDS.bbox_mm }),
    ]) {
      const d = connectorDrawing(item);
      expect(d).toBeDefined();
      expect(connectorDrawing(item)).toEqual(d);
      expect(JSON.parse(JSON.stringify(d))).toEqual(d);
    }
  });
});

describe("an angle's profile (bc, §4)", () => {
  it("is an L from its legs, its box's lengths and its mounts' planes, all printed: parametric", () => {
    const d = angleOf(connector(PLAIN_FIELDS));
    expect(d.fidelity).toBe("parametric");
    expect(d.estimated).toEqual([]);
    expect(d.shape).toEqual({
      kind: "angle",
      ring: [
        [0, 0],
        [61, 0],
        [61, 11],
        [9, 11],
        [9, 61],
        [0, 61],
      ],
      holes: [],
      y0: -13,
      y1: 13,
      // Each mount hole cut square through its leg, from the mounting face to the inner one.
      drills: [
        { axis: "z", at: 23, y: 0, d: 8, from: 0, to: 11, mount: 0, hole: 0 },
        { axis: "x", at: 23, y: 0, d: 8, from: 0, to: 9, mount: 1, hole: 0 },
      ],
    });
    // 61 × 11 + 9 × 50.
    expect(area2(d.shape.ring)).toBe(1121);
  });

  it("stands at its heel wherever that is, in either order of its mounts", () => {
    const fields = {
      ...PLAIN_FIELDS,
      bbox_mm: [
        [10, -13, -3],
        [71, 13, 58],
      ],
    };
    const d = angleOf(connector({ ...fields, mounts: mounts(10, -3) }));
    closeTo(d.shape.ring, [
      [10, -3],
      [71, -3],
      [71, 8],
      [19, 8],
      [19, 58],
      [10, 58],
    ]);
    const turned = angleOf(connector({ ...fields, mounts: mounts(10, -3).reverse() }));
    // The same shape; only its drills name each mount by its place in the list.
    const drills = d.shape.drills.map((x) => ({ ...x, mount: 1 - x.mount }));
    expect(turned).toEqual({ ...d, shape: { ...d.shape, drills } });
  });

  it("rounds each tip's corner away from its mounting face, in 8 chords", () => {
    const d = angleOf(
      connector({ ...PLAIN_FIELDS, shape: { ...PLAIN_FIELDS.shape, tip_r_mm: src(7) } }),
    );
    const { ring } = d.shape;
    // The L's corners at (61, 11) and (9, 61) become 9 points each.
    expect(ring).toHaveLength(22);
    expect(ring.slice(0, 2)).toEqual([
      [0, 0],
      [61, 0],
    ]);
    const base = ring.slice(2, 11);
    const stand = ring.slice(12, 21);
    for (const [arc, centre, from, to] of [
      [base, [54, 4], [61, 4], [54, 11]],
      [stand, [2, 54], [9, 54], [2, 61]],
    ] as const) {
      expect(arc[0]).toEqual(from);
      expect(arc[8]).toEqual(to);
      for (const [i, p] of arc.entries()) {
        expect(Math.hypot(p[0] - centre[0], p[1] - centre[1])).toBeCloseTo(7, 12);
        // Equal steps of 11.25°.
        const deg = (Math.atan2(p[1] - centre[1], p[0] - centre[0]) * 180) / Math.PI;
        expect(deg).toBeCloseTo(11.25 * i, 9);
      }
    }
    expect(ring[11]).toEqual([9, 11]);
    expect(ring[21]).toEqual([0, 61]);
    // Each corner loses the square less the 8 triangles its chords make: (49 − 4 · 49 sin 11.25°).
    const cut = 49 - 196 * Math.sin((11.25 * Math.PI) / 180);
    expect(area2(ring)).toBeCloseTo(1121 - 2 * cut, 9);
  });

  it("takes a tip radius as large as a leg is thick, without repeating a corner", () => {
    const d = angleOf(
      connector({
        ...PLAIN_FIELDS,
        shape: { ...PLAIN_FIELDS.shape, stand_mm: src(11), tip_r_mm: src(11) },
      }),
    );
    expect(d.shape.ring).toHaveLength(20);
    expect(profileProblem(d.shape.ring, d.shape.holes)).toBeUndefined();
  });

  it("leaves a strut's opening open: a triangle beside the outline, wound the other way", () => {
    const { shape } = angleOf(STRUTTED);
    // The strut's outer face runs from (82, 13) to (12.4, 76): 69.6 along x and 63 along z from
    // the corner (12.4, 13), which is h = 69.6 · 63 / √(69.6² + 63²) = 46.707 from it. Its inner
    // face is 9 nearer, so the opening is that triangle scaled by 1 − 9 / h.
    const h = (69.6 * 63) / Math.sqrt(69.6 ** 2 + 63 ** 2);
    const k = 1 - 9 / h;
    closeTo(shape.ring, [
      [0, 0],
      [113, 0],
      [113, 13],
      [82, 13],
      [12.4, 76],
      [12.4, 113],
      [0, 113],
    ]);
    expect(shape.holes).toHaveLength(1);
    closeTo(shape.holes[0] as P2[], [
      [12.4, 13],
      [12.4, 13 + 63 * k],
      [12.4 + 69.6 * k, 13],
    ]);
    expect(area2(shape.ring)).toBeGreaterThan(0);
    expect(area2(shape.holes[0] as P2[])).toBeLessThan(0);
    // The legs, 113 × 13 + 12.4 × 100, and the strut, the two triangles' difference.
    expect(net(shape)).toBeCloseTo(1469 + 12.4 * 100 + (69.6 * 63 * (1 - k * k)) / 2, 9);
  });

  it("lets a strut reach the edge of a tip, and be thin", () => {
    const at = (base_at: number, t: number, tip?: number) =>
      angleOf(
        connector({
          ...STRUTTED_FIELDS,
          shape: {
            ...STRUTTED_FIELDS.shape,
            ...(tip ? { tip_r_mm: src(tip) } : {}),
            strut: { base_at_mm: src(base_at), stand_at_mm: src(76), t_mm: src(t) },
          },
        }),
      );
    expect(at(113, 9).shape.ring).toHaveLength(6);
    expect(at(108, 9, 5).shape.ring.length).toBe(at(107, 9, 5).shape.ring.length - 1);
    expect(at(82, 0.02).shape.holes).toHaveLength(1);
  });

  it("fills the inside corner with a chamfer, and blends each of its ends into a leg", () => {
    // The legs' inner faces meet at (9, 11). The chamfer runs from (27, 11) to (9, 29): p = q =
    // 18, at 45°, so each end turns 45° and a blend of 5 runs 5 · tan 22.5° along both faces.
    const t = 5 * Math.tan(Math.PI / 8);
    const s = t / Math.SQRT2;
    const item = connector({
      ...PLAIN_FIELDS,
      shape: {
        ...PLAIN_FIELDS.shape,
        chamfer: { base_at_mm: src(27), stand_at_mm: src(29), r_mm: src(5) },
      },
    });
    expect(connectorShapeProblems(item)).toEqual([]);
    const { shape, fidelity } = angleOf(item);
    expect(fidelity).toBe("parametric");
    expect(shape.holes).toEqual([]);
    // The heel, the base's end, then the base end's blend in 2 chords, then the standing end's.
    const ring = shape.ring;
    expect(ring).toHaveLength(2 + 1 + 3 + 3 + 2);
    closeTo(ring.slice(0, 3), [
      [0, 0],
      [61, 0],
      [61, 11],
    ]);
    closeTo(
      [ring[3] as P2, ring[5] as P2, ring[6] as P2, ring[8] as P2],
      [
        [27 + t, 11],
        [27 - s, 11 + s],
        [9 + s, 29 - s],
        [9, 29 + t],
      ],
    );
    // Each blend's middle point is 5 from its centre, which is 5 off the leg's face.
    for (const [m, c] of [
      [ring[4], [27 + t, 16]],
      [ring[7], [14, 29 + t]],
    ] as [P2, P2][]) {
      expect(Math.hypot(m[0] - c[0], m[1] - c[1])).toBeCloseTo(5, 9);
    }
    closeTo(ring.slice(9), [
      [9, 61],
      [0, 61],
    ]);
    // The legs and the triangle the chamfer fills, and what each blend adds in its corner: r²
    // (tan(φ/2) − φ/2) to the arc, for a turn φ of 45°, and to its 2 chords of 22.5° each the
    // segments between them and the arc, r² (θ − sin θ) / 2 each.
    const legs = 61 * 11 + 9 * 50;
    const filled = (18 * 18) / 2;
    const corner = 25 * (Math.tan(Math.PI / 8) - Math.PI / 8);
    const segment = (25 * (Math.PI / 8 - Math.sin(Math.PI / 8))) / 2;
    expect(net(shape)).toBeCloseTo(legs + filled + 2 * corner + 4 * segment, 9);
  });

  it("draws a chamfer with no blend as two corners, and with a blend of 0 refuses it", () => {
    const sharp = (over: Record<string, unknown>) =>
      connector({
        ...PLAIN_FIELDS,
        shape: {
          ...PLAIN_FIELDS.shape,
          chamfer: { base_at_mm: src(27), stand_at_mm: src(29), ...over },
        },
      });
    closeTo(angleOf(sharp({})).shape.ring, [
      [0, 0],
      [61, 0],
      [61, 11],
      [27, 11],
      [9, 29],
      [9, 61],
      [0, 61],
    ]);
    expect(connectorShapeProblems(sharp({ r_mm: src(0) })).map((p) => p.field)).toEqual([
      "shape/chamfer/r_mm",
    ]);
  });

  it("names a chamfer's estimates, so a CT38-like corner is drawn as estimated", () => {
    const item = connector({
      bbox_mm: [
        [0, -14, 0],
        [38, 14, 38],
      ],
      mounts: mounts(),
      shape: {
        kind: "angle",
        base_mm: src(6),
        stand_mm: est(6, 5.95, 6.05),
        tip_r_mm: src(4),
        chamfer: {
          base_at_mm: est(12, 11.95, 12.05),
          stand_at_mm: est(12, 11.95, 12.05),
          r_mm: est(4, 3.9, 4.1),
        },
      },
    });
    expect(connectorShapeProblems(item)).toEqual([]);
    const d = angleOf(item);
    expect(d.fidelity).toBe("estimated");
    expect(d.estimated.map((e) => e.field)).toEqual([
      "shape/stand_mm",
      "shape/chamfer/base_at_mm",
      "shape/chamfer/stand_at_mm",
      "shape/chamfer/r_mm",
    ]);
    expect(estimateProblems(item, d)).toEqual([]);
  });
});

describe("what is not a shape is its box, or nothing (bc, §4)", () => {
  const box = { kind: "box", box: PLAIN_FIELDS.bbox_mm };
  const shape = PLAIN_FIELDS.shape;
  const strut = { base_at_mm: src(45), stand_at_mm: src(45), t_mm: src(3) };
  const withShape = (over: Record<string, unknown>) => ({ shape: { ...shape, ...over } });
  const [base, stand] = mounts();
  const plane = (point_mm: number[], normal: number[]) => ({ plane: { point_mm, normal } });

  it.each([
    // Its values.
    ["a leg with no thickness", withShape({ base_mm: src(0) }), "shape/base_mm", "0.01"],
    ["a negative thickness", withShape({ stand_mm: src(-5) }), "shape/stand_mm", "0.01"],
    ["a base as thick as its box", withShape({ base_mm: src(61) }), "shape/base_mm", "no leg"],
    ["a leg as thick as its box", withShape({ stand_mm: src(61) }), "shape/stand_mm", "no leg"],
    ["a tip radius of 0", withShape({ tip_r_mm: src(0) }), "shape/tip_r_mm", "0.01"],
    ["a tip rounder than its leg", withShape({ tip_r_mm: src(9.5) }), "shape/tip_r_mm", "thick"],
    // Its strut.
    [
      "a strut with no thickness",
      withShape({ strut: { ...strut, t_mm: src(0) } }),
      "shape/strut/t_mm",
      "0.01",
    ],
    [
      "a strut that leaves no opening",
      withShape({ strut: { ...strut, t_mm: src(26) } }),
      "shape/strut/t_mm",
      "opening",
    ],
    [
      "a strut that starts inside the standing leg",
      withShape({ strut: { ...strut, base_at_mm: src(9) } }),
      "shape/strut/base_at_mm",
      "standing leg",
    ],
    [
      "a strut that starts inside the base leg",
      withShape({ strut: { ...strut, stand_at_mm: src(8) } }),
      "shape/strut/stand_at_mm",
      "base leg",
    ],
    [
      "a strut past the base leg's end",
      withShape({ strut: { ...strut, base_at_mm: src(61.1) } }),
      "shape/strut/base_at_mm",
      "past",
    ],
    [
      "a strut on the standing leg's rounded tip",
      withShape({ tip_r_mm: src(7), strut: { ...strut, stand_at_mm: src(54.1) } }),
      "shape/strut/stand_at_mm",
      "past",
    ],
    // Its chamfer.
    [
      "a chamfer and a strut in the one corner",
      withShape({ strut, chamfer: { base_at_mm: src(27), stand_at_mm: src(29) } }),
      "shape/chamfer",
      "one or the other",
    ],
    [
      "a chamfer that starts inside the standing leg",
      withShape({ chamfer: { base_at_mm: src(9), stand_at_mm: src(29) } }),
      "shape/chamfer/base_at_mm",
      "standing leg",
    ],
    [
      "a chamfer past the standing leg's end",
      withShape({ chamfer: { base_at_mm: src(27), stand_at_mm: src(61.1) } }),
      "shape/chamfer/stand_at_mm",
      "past",
    ],
    [
      "a chamfer whose blends are longer than it",
      // 18.4 long at 45°: two blends of 23 run 9.5 each.
      withShape({ chamfer: { base_at_mm: src(22), stand_at_mm: src(24), r_mm: src(23) } }),
      "shape/chamfer/r_mm",
      "whole length",
    ],
    [
      "a chamfer blended past the base leg's flat face",
      // It meets the base 0.2 short of its end, and a blend of 4 runs 0.53 along it.
      withShape({ chamfer: { base_at_mm: src(60.8), stand_at_mm: src(25), r_mm: src(4) } }),
      "shape/chamfer/r_mm",
      "past the end of the base leg",
    ],
    [
      "a chamfer blended onto the standing leg's rounded tip",
      withShape({
        tip_r_mm: src(7),
        chamfer: { base_at_mm: src(25), stand_at_mm: src(53.5), r_mm: src(4) },
      }),
      "shape/chamfer/r_mm",
      "past the end of the standing leg",
    ],
    // Its sources.
    ["a bare number", withShape({ base_mm: 11 }), "shape/base_mm", "src"],
    ["a value with no source", withShape({ stand_mm: { v: 9 } }), "shape/stand_mm", "src"],
    [
      "an estimate with no low",
      withShape({ stand_mm: { v: 9, src: "est", high: 9.2, note: "synthetic" } }),
      "shape/stand_mm",
      "low",
    ],
    [
      "an estimate with no high",
      withShape({ stand_mm: { v: 9, src: "est", low: 8.8, note: "synthetic" } }),
      "shape/stand_mm",
      "high",
    ],
    [
      "an estimate with a blank note",
      withShape({ stand_mm: { ...est(9, 8.8, 9.2), note: " " } }),
      "shape/stand_mm",
      "note",
    ],
    // A value measured on a drawing says how sure it is and how it was measured, as an estimate.
    [
      "a measured value with no range",
      withShape({ stand_mm: { v: 9, src: "meas", note: "synthetic" } }),
      "shape/stand_mm",
      "is measured, so it also needs low, high",
    ],
    [
      "a measured value with no note",
      withShape({ chamfer: { base_at_mm: src(27), stand_at_mm: meas(29, 28.9, 29.1, "") } }),
      "shape/chamfer/stand_at_mm",
      "is measured, so it also needs note",
    ],
    // Its box and mounts.
    [
      "a box that starts behind its standing mount",
      {
        bbox_mm: [
          [-1, -13, 0],
          [61, 13, 61],
        ],
      },
      "bbox_mm",
      "mounts",
    ],
    ["no mounts", { mounts: undefined }, "mounts", "two mounts"],
    ["one mount", { mounts: [base] }, "mounts", "two mounts"],
    ["three mounts", { mounts: [base, stand, stand] }, "mounts", "two mounts"],
    ["two base mounts", { mounts: [base, base] }, "mounts", "two mounts"],
    [
      "a standing mount that faces the other way",
      { mounts: [base, { ...plane([0, 0, 0], [1, 0, 0]), holes: stand.holes }] },
      "mounts",
      "two mounts",
    ],
    [
      "a tilted mount",
      { mounts: [base, { ...plane([0, 0, 0], [-1, 0, 1e-6]), holes: stand.holes }] },
      "mounts",
      "two mounts",
    ],
    [
      "a mount with no hole",
      { mounts: [base, plane([0, 0, 0], [-1, 0, 0])] },
      "mounts",
      "two mounts",
    ],
    [
      "a hole off its mount's plane",
      { mounts: [{ ...base, holes: [{ at_mm: [23, 0, 1], d_mm: 8 }] }, stand] },
      "mounts",
      "two mounts",
    ],
  ] as [string, Record<string, unknown>, string, string][])("%s", (_, over, field, word) => {
    const item = connector({ ...PLAIN_FIELDS, ...over });
    const problems = connectorShapeProblems(item);
    expect(problems.map((p) => p.field)).toContain(field);
    expect(problems.find((p) => p.field === field)?.message).toContain(word);
    expect(connectorDrawing(item)).toEqual({
      fidelity: "box",
      shape: { ...box, box: item.bbox_mm },
      estimated: [],
      surface: { is: "steel", src: "default" },
    });
  });

  it("has no drawing when there is no box to fall back to", () => {
    const item = connector({ ...PLAIN_FIELDS, bbox_mm: undefined });
    expect(connectorShapeProblems(item).map((p) => p.field)).toEqual(["bbox_mm"]);
    expect(connectorDrawing(item)).toBeUndefined();
    expect(connectorDrawing(connector({}))).toBeUndefined();
  });

  it("finds no body in a box with no room in it", () => {
    for (const k of [0, 1, 2]) {
      const lo = [0, -13, 0];
      const hi = [61, 13, 61];
      hi[k] = lo[k] as number;
      expect(connectorDrawing(connector({ bbox_mm: [lo, hi] }))).toBeUndefined();
    }
  });

  it("says nothing about a connector that gives no shape", () => {
    expect(connectorShapeProblems(connector({}))).toEqual([]);
    expect(connectorShapeProblems(connector({ bbox_mm: PLAIN_FIELDS.bbox_mm }))).toEqual([]);
  });
});

describe("an estimate's range (bc, §4)", () => {
  const withTip = (stand: ReturnType<typeof est>) =>
    connector({
      ...PLAIN_FIELDS,
      shape: { ...PLAIN_FIELDS.shape, stand_mm: stand, tip_r_mm: src(7) },
    });

  it("may hold any value that makes a shape, its ends included", () => {
    expect(connectorShapeProblems(withTip(est(9, 7, 11)))).toEqual([]);
    expect(connectorDrawing(withTip(est(9, 7, 11)))?.fidelity).toBe("estimated");
  });

  it("refuses the shape when some value in it makes none, though its own value does", () => {
    const item = withTip(est(9, 6.9, 11));
    const [problem, ...rest] = connectorShapeProblems(item);
    expect(rest).toEqual([]);
    expect(problem?.field).toBe("shape/stand_mm");
    expect(problem?.message).toContain("6.9");
    expect(connectorDrawing(item)?.fidelity).toBe("box");
  });

  it("finds one that only two ends together break, and names both", () => {
    const strutted = (t: ReturnType<typeof est>, at: ReturnType<typeof est>) =>
      connector({
        ...PLAIN_FIELDS,
        shape: {
          ...PLAIN_FIELDS.shape,
          strut: { base_at_mm: at, stand_at_mm: src(48), t_mm: t },
        },
      });
    // From the corner (9, 11) the strut's outer face is 37 away along z and 39, or 24 at the low
    // end, along x: 26.84 and 20.14 square to it. 19 fits both, and 22 fits only the first.
    const t = est(17, 15, 22);
    const at = est(48, 33, 48);
    expect(connectorShapeProblems(strutted(est(17, 15, 19), at))).toEqual([]);
    expect(connectorShapeProblems(strutted(t, est(48, 47, 48)))).toEqual([]);
    const [problem] = connectorShapeProblems(strutted(t, at));
    expect(problem?.field).toBe("shape/strut/base_at_mm");
    expect(problem?.message).toContain("shape/strut/base_at_mm 33");
    expect(problem?.message).toContain("shape/strut/t_mm 22");
  });

  it("holds a chamfer's blends to their ranges: no value inside an accepted range breaks it", () => {
    // A fixed sequence (mulberry32). The check tries only each range's ends, which holds where each
    // rule gets no better one way: here, every value inside must make a shape when the ends do.
    let seed = 20261204;
    const random = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const span = (v: number, w: number) => ({ v, lo: v - w * random(), hi: v + w * random() });
    let accepted = 0;
    for (let i = 0; i < 400; i++) {
      const X = 30 + 60 * random();
      const v = {
        base: span(3 + 6 * random(), 2),
        stand: span(3 + 6 * random(), 2),
        tip: span(1 + 2 * random(), 1),
        at: span(12 + 0.5 * X * random(), 6),
        up: span(12 + 0.5 * X * random(), 6),
        r: span(1 + 0.4 * X * random(), 6),
      };
      const item = (pick: (s: { v: number; lo: number; hi: number }) => Valued) =>
        connector({
          bbox_mm: [
            [0, -5, 0],
            [X, 5, X],
          ],
          mounts: mounts(),
          shape: {
            kind: "angle",
            base_mm: pick(v.base),
            stand_mm: pick(v.stand),
            tip_r_mm: pick(v.tip),
            chamfer: { base_at_mm: pick(v.at), stand_at_mm: pick(v.up), r_mm: pick(v.r) },
          },
        });
      const ranged = item((s) => ({
        v: s.v,
        src: "est" as const,
        low: s.lo,
        high: s.hi,
        note: "synthetic",
      }));
      if (connectorShapeProblems(ranged).length > 0) continue;
      accepted++;
      for (let k = 0; k < 20; k++) {
        const inside = item((s) => src(s.lo + (s.hi - s.lo) * random()));
        expect(connectorShapeProblems(inside), JSON.stringify(inside.shape)).toEqual([]);
      }
    }
    expect(accepted).toBeGreaterThan(40);
  });

  it("counts a printed value's range too", () => {
    const shape = { ...PLAIN_FIELDS.shape, stand_mm: { ...src(9), low: 6.9, high: 9.1 } };
    const item = connector({ ...PLAIN_FIELDS, shape: { ...shape, tip_r_mm: src(7) } });
    expect(connectorShapeProblems(item).map((p) => p.field)).toEqual(["shape/stand_mm"]);
  });
});

describe("the whole profile's rules (bc, the contract)", () => {
  const SQUARE: P2[] = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ];
  const hole = (x: number, z: number, s = 2): P2[] => [
    [x, z],
    [x, z + s],
    [x + s, z + s],
    [x + s, z],
  ];

  it("accepts a simple outline with openings inside it", () => {
    expect(profileProblem(SQUARE, [])).toBeUndefined();
    expect(profileProblem(SQUARE, [hole(1, 1), hole(6, 6)])).toBeUndefined();
  });

  it.each([
    ["two corners", SQUARE.slice(0, 2), [], "three corners"],
    ["not a number", [...SQUARE.slice(0, 3), [0, Number.NaN]], [], "not finite"],
    ["a repeated corner", [SQUARE[0], ...SQUARE], [], "repeats a corner"],
    ["an outline run the wrong way", [...SQUARE].reverse(), [], "counter-clockwise"],
    [
      "an outline that crosses itself",
      [
        [0, 0],
        [10, 0],
        [0, 10],
        [10, 12],
      ],
      [],
      "crosses or touches itself",
    ],
    [
      "an outline that touches itself",
      [
        [0, 0],
        [10, 0],
        [10, 10],
        [5, 0],
        [0, 10],
      ],
      [],
      "crosses or touches itself",
    ],
    [
      "an outline that turns back on itself",
      [
        [0, 0],
        [10, 0],
        [10, 10],
        [10, 5],
        [0, 5],
      ],
      [],
      "crosses or touches itself",
    ],
    ["an opening run the wrong way", SQUARE, [hole(1, 1).reverse()], "clockwise"],
    ["an opening on the outline", SQUARE, [hole(0, 4)], "touches the outline"],
    ["an opening across the outline", SQUARE, [hole(9, 4)], "touches the outline"],
    ["an opening outside the outline", SQUARE, [hole(20, 4)], "outside the outline"],
    ["openings that touch", SQUARE, [hole(1, 1), hole(3, 1)], "touch"],
    ["openings that cross", SQUARE, [hole(1, 1), hole(2, 2)], "touch"],
    ["an opening inside another", SQUARE, [hole(1, 1, 8), hole(4, 4)], "inside another"],
    ["the same the other way round", SQUARE, [hole(4, 4), hole(1, 1, 8)], "inside another"],
  ] as [string, P2[], P2[][], string][])("refuses %s", (_, ring, holes, word) => {
    expect(profileProblem(ring, holes) ?? "no problem").toContain(word);
  });

  it("holds for every angle its lengths allow", () => {
    // A fixed sequence (mulberry32), so a failure can be repeated.
    let seed = 20261130;
    const random = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    // Often an end of its range, and sometimes past it, where the limits are.
    const pick = (lo: number, hi: number) => {
      const r = random();
      if (r < 0.1) return lo;
      if (r < 0.2) return hi;
      return Math.round((lo + random() * (hi - lo) * 1.05) * 1000) / 1000;
    };
    let made = 0;
    let refused = 0;
    for (let i = 0; i < 4000; i++) {
      const [X, Z] = [pick(5, 120), pick(5, 120)];
      const [tb, ts] = [pick(0.01, Z / 3), pick(0.01, X / 3)];
      const r = random() < 0.5 ? pick(0.01, Math.min(tb, ts)) : undefined;
      const strut =
        random() < 0.6
          ? {
              base_at_mm: src(pick(ts, X - (r ?? 0))),
              stand_at_mm: src(pick(tb, Z - (r ?? 0))),
              t_mm: src(pick(0.01, Math.min(X, Z) / 3)),
            }
          : undefined;
      const chamfer =
        !strut && random() < 0.6
          ? {
              base_at_mm: src(pick(ts, X - (r ?? 0))),
              stand_at_mm: src(pick(tb, Z - (r ?? 0))),
              ...(random() < 0.7 ? { r_mm: src(pick(0.01, Math.min(X, Z) / 4)) } : {}),
            }
          : undefined;
      const item = connector({
        bbox_mm: [
          [0, -5, 0],
          [X, 5, Z],
        ],
        mounts: mounts(),
        shape: {
          kind: "angle",
          base_mm: src(tb),
          stand_mm: src(ts),
          ...(r === undefined ? {} : { tip_r_mm: src(r) }),
          ...(strut ? { strut } : {}),
          ...(chamfer ? { chamfer } : {}),
        },
      });
      const problems = connectorShapeProblems(item);
      // Only the lengths' own limits may refuse one: the whole profile's rules never have to.
      expect(
        problems.filter((p) => p.field === "shape"),
        JSON.stringify(item.shape),
      ).toEqual([]);
      if (problems.length > 0) {
        refused++;
        continue;
      }
      made++;
      const { shape } = angleOf(item);
      expect(profileProblem(shape.ring, shape.holes)).toBeUndefined();
      const xs = shape.ring.map((p) => p[0]);
      const zs = shape.ring.map((p) => p[1]);
      expect([Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]).toEqual([
        0,
        X,
        0,
        Z,
      ]);
    }
    // Both sides of the limits were tried.
    expect(made).toBeGreaterThan(1000);
    expect(refused).toBeGreaterThan(300);
  });
});

describe("a corner's two planes (bc, §2.3)", () => {
  it("are its base's z and its standing leg's x, to 1e-9", () => {
    expect(cornerPlanes(connector({ mounts: mounts(10, -3) }))).toEqual({ x0: 10, z0: -3 });
    const [a, b] = mounts();
    const near = { plane: { point_mm: [0, 0, 0], normal: [-1, 0, 1e-10] }, holes: b.holes };
    expect(cornerPlanes(connector({ mounts: [a, near] }))).toEqual({ x0: 0, z0: 0 });
    expect(cornerPlanes(connector({ mounts: [a] }))).toBeUndefined();
  });
});

describe("a pin (bc, §4)", () => {
  const pin = (dims: Record<string, unknown>, over: Record<string, unknown> = {}) =>
    connectorDrawing(connector({ subtype: "end-connector", dims, ...over }));

  it("is its head and its neck's diameter, in part", () => {
    expect(pin(PIN_DIMS)).toEqual({
      fidelity: "partial",
      shape: { kind: "pin", head_d: 18, head_h: 4.48, dome_r: 17.5, neck_d: 7.8 },
      estimated: [],
      surface: { is: "steel", src: "default" },
    });
    // The head's diameter is dw_mm, or else dk_mm.
    expect(pin({ ...PIN_DIMS, dw_mm: 16 })?.shape).toMatchObject({ head_d: 16 });
    expect(pin({ dw_mm: 16, d_mm: 8, k_mm: 5 })?.shape).toEqual({
      kind: "pin",
      head_d: 16,
      head_h: 5,
      neck_d: 8,
    });
  });

  it("names the estimates it uses, and only those", () => {
    const k = { v: 4.48, src: "est", low: 4.3, high: 4.7, note: "synthetic" };
    const rf = { v: 17.5, src: "est", note: "synthetic" };
    const dk = { v: 18, src: "est" };
    const item = connector({ dims: { ...PIN_DIMS, k_mm: k, rf_mm: rf, dk_mm: dk, dw_mm: 18 } });
    const d = connectorDrawing(item) as ConnectorDrawing;
    expect(d.estimated).toEqual([
      { field: "dims/k_mm", value: 4.48, low: 4.3, high: 4.7, note: "synthetic" },
      { field: "dims/rf_mm", value: 17.5, note: "synthetic" },
    ]);
    expect(estimateProblems(item, d)).toEqual([]);
    // A radius that makes no dome is not used, so it is not named.
    const flat = connectorDrawing(
      connector({ dims: { ...PIN_DIMS, k_mm: k, rf_mm: { ...rf, v: 8 } } }),
    );
    expect(flat?.shape).not.toHaveProperty("dome_r");
    expect(flat?.estimated.map((e) => e.field)).toEqual(["dims/k_mm"]);
  });

  it("has a flat head where its radius can't make a cap: too small, or taller than the head", () => {
    // R = 9: rf 8.99 is under it, and rf 9 is a half sphere 9 tall.
    for (const [rf, k, domed] of [
      [8.99, 10, false],
      [9, 10, true],
      [9, 9, true],
      [9, 8.99, false],
      [0, 5, false],
      [-20, 5, false],
    ] as const) {
      const shape = pin({ ...PIN_DIMS, rf_mm: rf, k_mm: k })?.shape;
      expect(shape?.kind === "pin" && shape.dome_r !== undefined, `${rf}, ${k}`).toBe(domed);
    }
  });

  it.each([
    ["no height", { dk_mm: 18, d_mm: 7.8 }],
    ["no neck", { dk_mm: 18, k_mm: 4.48 }],
    ["a height of 0", { ...PIN_DIMS, k_mm: 0 }],
    ["a negative neck", { ...PIN_DIMS, d_mm: -7.8 }],
    ["a neck as wide as its head", { ...PIN_DIMS, d_mm: 18 }],
    ["a dw_mm of 0 beside a good dk_mm", { ...PIN_DIMS, dw_mm: 0 }],
  ])("has no drawing with %s, even when it has a box (§2.5)", (_, dims) => {
    expect(pin(dims)).toBeUndefined();
    expect(pin(dims, { bbox_mm: PLAIN_FIELDS.bbox_mm })).toBeUndefined();
  });

  it("is not one with no head diameter: its box, or nothing", () => {
    const dims = { d_mm: 7.8, k_mm: 4.48 };
    expect(pin(dims)).toBeUndefined();
    const bbox_mm = PLAIN_FIELDS.bbox_mm;
    expect(pin(dims, { bbox_mm })).toEqual({
      fidelity: "box",
      shape: { kind: "box", box: bbox_mm },
      estimated: [],
      surface: { is: "steel", src: "default" },
    });
  });

  it("comes before a shape that isn't a corner's, and a joint recipe has no drawing at all", () => {
    const item = connector({ ...PLAIN_FIELDS, mounts: undefined, dims: PIN_DIMS });
    expect(connectorDrawing(item)?.fidelity).toBe("partial");
    const recipe = { recipe: true, mounts: mounts() };
    expect(connectorDrawing(connector(recipe))).toBeUndefined();
  });

  describe("that is a corner too contradicts itself, so it is neither (bc)", () => {
    const { shape, bbox_mm } = PLAIN_FIELDS;
    const box = {
      fidelity: "box",
      shape: { kind: "box", box: bbox_mm },
      estimated: [],
      surface: { is: "steel", src: "default" },
    };
    // A head is enough to make it one, whole or not.
    const heads = [
      ["a whole pin", PIN_DIMS, "dims/dk_mm"],
      ["a dw_mm", { dw_mm: 16, d_mm: 8, k_mm: 5 }, "dims/dw_mm"],
      ["both diameters", { ...PIN_DIMS, dw_mm: 16 }, "dims/dw_mm"],
      ["a dk_mm alone", { dk_mm: 18 }, "dims/dk_mm"],
    ] as const;

    it.each(heads)("is its box, or nothing, with no shape: %s", (_, dims) => {
      const item = connector({ mounts: mounts(), dims, bbox_mm });
      expect(connectorDrawing(item)).toEqual(box);
      expect(connectorDrawing(connector({ mounts: mounts(), dims }))).toBeUndefined();
      // Nothing says it should have had one.
      expect(connectorShapeProblems(item)).toEqual([]);
    });

    it.each(heads)("is refused with a shape, though that is valid: %s", (_, dims, field) => {
      const item = connector({ ...PLAIN_FIELDS, dims });
      expect(connectorShapeProblems(connector(PLAIN_FIELDS))).toEqual([]);
      const problems = connectorShapeProblems(item);
      expect(problems.map((p) => p.field)).toEqual([field]);
      expect(problems[0]?.message).toContain("two mounts");
      expect(connectorDrawing(item)).toEqual(box);
      expect(connectorDrawing(connector({ shape, mounts: mounts(), dims }))).toBeUndefined();
    });

    it("needs both: a head's height is no head, and one mount is no corner", () => {
      const tall = connector({ ...PLAIN_FIELDS, dims: { k_mm: 4.48, d_mm: 7.8 } });
      expect(connectorDrawing(tall)?.fidelity).toBe("parametric");
      const pin = connector({ mounts: mounts().slice(0, 1), dims: PIN_DIMS, bbox_mm });
      expect(connectorDrawing(pin)?.fidelity).toBe("partial");
    });
  });

  it("gives half its head's outline, from its bearing face's edge to the middle of its top", () => {
    const flat = { kind: "pin", head_d: 18, head_h: 4.48, neck_d: 7.8 } as const;
    expect(pinHead(flat)).toEqual([
      [9, 0],
      [9, -4.48],
      [0, -4.48],
    ]);
    // The dome is 17.5 − √(17.5² − 9²) = 2.492 tall, so its rim is 1.988.
    const domed = pinHead({ ...flat, dome_r: 17.5 });
    const rim = 4.48 - (17.5 - Math.sqrt(17.5 ** 2 - 81));
    expect(domed).toHaveLength(10);
    expect(domed[0]).toEqual([9, 0]);
    expect(domed[1]?.[0]).toBe(9);
    expect(domed[1]?.[1]).toBeCloseTo(-rim, 12);
    expect(domed[9]).toEqual([0, -4.48]);
    for (const [r, z] of domed.slice(1)) {
      expect(Math.hypot(r, z - (17.5 - 4.48))).toBeCloseTo(17.5, 12);
    }
    for (let i = 2; i < domed.length; i++) {
      expect(domed[i]?.[0]).toBeLessThan(domed[i - 1]?.[0] as number);
      expect(domed[i]?.[1]).toBeLessThan(domed[i - 1]?.[1] as number);
    }
    // A cap as tall as its head has no rim, and its bearing face's edge is not repeated.
    const half = pinHead({ ...flat, head_h: 9, dome_r: 9 });
    expect(half).toHaveLength(9);
    expect(half[0]).toEqual([9, 0]);
    expect(half[8]).toEqual([0, -9]);
  });
});

describe("the catalogs' connectors (bc)", () => {
  const items: [string, ConnectorItem][] = [];
  beforeAll(async () => {
    const dirs = [join(BUILTIN_DIR, "forseti"), ...subdirs(join(FIXTURES, "catalogs"))];
    const seen = new Set<string>();
    for (const dir of dirs) {
      const { set } = await openCatalog(dir, { cwd: dir });
      for (const catalog of set.catalogs.values()) {
        for (const li of catalog.items.values()) {
          if (li.item.kind !== "connector" || seen.has(li.id)) continue;
          seen.add(li.id);
          items.push([li.id, li.item]);
        }
      }
    }
  });

  it("draws Forseti's sixteen L shapes, one box and five pins, and nothing else of its 100", () => {
    const forseti = items.filter(([id]) => id.startsWith("forseti:"));
    expect(forseti).toHaveLength(100);
    const drawn = forseti.flatMap(([id, item]) => {
      const d = connectorDrawing(item);
      return d ? [`${id} ${d.fidelity}`] : [];
    });
    expect(drawn.sort()).toEqual([
      "forseti:CN30-01 partial",
      "forseti:CN30-01R partial",
      "forseti:CN40-01 partial",
      "forseti:CN45-01 partial",
      "forseti:CN50-01 partial",
      "forseti:CT100-286 estimated",
      "forseti:CT100-388 estimated",
      "forseti:CT100-788 estimated",
      "forseti:CT100-888 estimated",
      "forseti:CT38-03 parametric",
      "forseti:CT38-06 parametric",
      "forseti:CT38-07 parametric",
      "forseti:CT38-08 parametric",
      "forseti:CT38-09 parametric",
      "forseti:CT38-09-PP parametric",
      "forseti:CT38-11-24 parametric",
      "forseti:CT38-11-4 parametric",
      "forseti:CT75-05 parametric",
      "forseti:CT75-06 parametric",
      "forseti:CT75-07 parametric",
      "forseti:CTP01-01 parametric",
      "forseti:PLU40-01 box",
    ]);
    const pin = connectorDrawing(
      forseti.find(([id]) => id === "forseti:CN40-01")?.[1] as ConnectorItem,
    );
    expect(pin?.shape).toEqual({
      kind: "pin",
      head_d: 18,
      head_h: 4.48,
      dome_r: 17.5,
      neck_d: 7.8,
    });
    expect(pin?.estimated.map((e) => e.field)).toEqual(["dims/k_mm", "dims/rf_mm"]);
    // Each other base's pin is drawn from p. 24's head and neck and the height and dome read off
    // its own drawing; CN50-01 is CN40-01's part.
    const pins = Object.fromEntries(
      ["CN30-01", "CN30-01R", "CN45-01", "CN50-01"].map((code) => {
        const item = forseti.find(([id]) => id === `forseti:${code}`)?.[1] as ConnectorItem;
        const d = connectorDrawing(item);
        expect(d && estimateProblems(item, d), code).toEqual([]);
        expect(
          d?.estimated.map((e) => e.field),
          code,
        ).toEqual(["dims/k_mm", "dims/rf_mm"]);
        return [code, d?.shape];
      }),
    );
    const head = (head_d: number, head_h: number, dome_r: number, neck_d: number) => ({
      kind: "pin",
      head_d,
      head_h,
      dome_r,
      neck_d,
    });
    expect(pins).toEqual({
      "CN30-01": head(13.5, 3.5, 10.4, 8),
      "CN30-01R": head(13.5, 3.5, 10.4, 8),
      "CN45-01": head(18, 4, 17.9, 10),
      "CN50-01": pin?.shape,
    });
  });

  // Every L shape's unprinted sizes are read off the vendor's drawings. One measured to scale on a
  // page's vector drawing, which agrees with every size the drawing prints, is measured: sourced,
  // so the CT38s, the CT75s and CTP01-01 are parametric, and drawn as plain metal. One read off a
  // raster drawing with a wide range, as the CT100s' are, is an estimate, so they are estimated and
  // hatched. Each measured size still says where it came from, and the check must pass each shape.
  it("gives each L shape its family's parts, sourced or estimated as they were read", () => {
    const forseti = items.filter(([id]) => id.startsWith("forseti:"));
    const shaped = forseti.filter(([, i]) => i.shape !== undefined);
    const family = (id: string) => id.replace(/^forseti:(CT\d+|CTP).*$/, "$1");
    const PAGE: Record<string, number> = { CT38: 33, CT75: 34, CTP: 31 };
    for (const [id, item] of shaped) {
      expect(connectorShapeProblems(item), id).toEqual([]);
      const d = connectorDrawing(item);
      const page = PAGE[family(id)];
      if (page === undefined) {
        expect([d?.fidelity, d?.measured], id).toEqual(["estimated", undefined]);
      } else {
        expect([d?.fidelity, d?.estimated], id).toEqual(["parametric", []]);
        expect(d?.measured?.length, id).toBeGreaterThan(0);
        for (const v of d?.measured ?? []) {
          expect(v.note, `${id} ${v.field}`).toMatch(
            new RegExp(`^measured on p\\. ${page}'s vector drawing, ±0\\.(0[25]|1) mm, `),
          );
          expect(
            [v.low, v.high].every((x) => x !== undefined),
            `${id} ${v.field}`,
          ).toBe(true);
        }
      }
      expect(d && estimateProblems(item, d), id).toEqual([]);
      const s = item.shape;
      const parts = [
        s?.strut ? "strut" : "",
        s?.chamfer ? "chamfer" : "",
        s?.tip_r_mm ? "tip" : "",
      ];
      expect([family(id), ...parts.filter(Boolean)], id).toEqual(
        {
          CT38: ["CT38", "chamfer", "tip"],
          CT75: ["CT75", "strut", "tip"],
          CT100: ["CT100", "strut"],
          CTP: ["CTP"],
        }[family(id)],
      );
    }
    expect(shaped).toHaveLength(16);
  });

  // p. 33's table gives a CT38's box, planes and holes, and its section the legs, the tips and the
  // solid chamfer in its inside corner. CT38-10's two sources disagree: it is not drawn. CT38-11-4
  // and -24 are row CT38-11's one part, in packs of 4 and 24.
  it("draws eight CT38s as L shapes, with their corner's chamfer, and no other CT38", () => {
    const ct38 = items.filter(([id]) => id.startsWith("forseti:CT38-"));
    expect(ct38).toHaveLength(9);
    const drawn = ["03", "06", "07", "08", "09", "09-PP", "11-4", "11-24"].map(
      (n) => `forseti:CT38-${n}`,
    );
    for (const [id, item] of ct38) {
      if (drawn.includes(id)) {
        expect(item.mounts, id).toHaveLength(2);
        const d = connectorDrawing(item);
        if (d?.shape.kind !== "angle") throw new Error(`${id} is not an angle`);
        // The heel, the base's end and its tip's 9 points, 3 for each blend of the chamfer, the
        // standing tip's 9 and the standing leg's end: no opening.
        expect(d.shape.ring, id).toHaveLength(2 + 9 + 3 + 3 + 9 + 1);
        expect(d.shape.holes, id).toEqual([]);
      } else {
        expect([item.bbox_mm, item.mounts, item.shape], id).toEqual([
          undefined,
          undefined,
          undefined,
        ]);
        expect(connectorDrawing(item), id).toBeUndefined();
      }
    }
  });

  it("have only one that is a pin and a corner too, made to be both, and it is drawn as its box", () => {
    const heads = items.filter(
      ([, i]) => i.dims?.dw_mm !== undefined || i.dims?.dk_mm !== undefined,
    );
    const corners = items.filter(([, i]) => cornerPlanes(i));
    // Both kinds are there to compare.
    expect(heads.map(([id]) => id)).toContain("forseti:CN40-01");
    expect(corners.map(([id]) => id)).toContain("forseti:CT100-388");
    const both = heads.filter(([id]) => corners.some(([other]) => other === id));
    expect(both.map(([id]) => id)).toEqual(["test-bc:B38-HEAD"]);
    for (const [id, item] of both) {
      expect(connectorDrawing(item), id).toEqual({
        fidelity: "box",
        shape: { kind: "box", box: item.bbox_mm },
        estimated: [],
        surface: { is: "steel", src: "default" },
      });
    }
  });

  it("gives each drawing a whole shape, its own estimates, and the level its shape has", () => {
    let drawings = 0;
    for (const [id, item] of items) {
      const d = connectorDrawing(item);
      if (item.recipe) expect(d, id).toBeUndefined();
      if (!d) continue;
      drawings++;
      expect(estimateProblems(item, d), id).toEqual([]);
      const level = {
        pin: ["partial"],
        angle: ["parametric", "estimated"],
        box: ["box"],
      }[d.shape.kind];
      expect(level, id).toContain(d.fidelity);
      if (d.shape.kind === "angle") {
        expect(profileProblem(d.shape.ring, d.shape.holes), id).toBeUndefined();
        expect(d.fidelity === "estimated", id).toBe(d.estimated.length > 0);
      }
    }
    expect(drawings).toBeGreaterThan(10);
  });
});

describe("an angle's mount holes, cut through its legs (2026-12-07)", () => {
  it("cuts each hole that lies on its leg's flat face, and names each that doesn't", () => {
    expect(connectorHoleProblems(connector(PLAIN_FIELDS))).toEqual([]);
    // The base's hole moved to x 5, under the standing leg's 9: no flat face there to cut it from.
    const [base, stand] = mounts();
    const off = connector({
      ...PLAIN_FIELDS,
      mounts: [{ ...base, holes: [{ at_mm: [5, 0, 0], d_mm: 8 }] }, stand],
    });
    expect(connectorHoleProblems(off)).toEqual([
      {
        field: "mounts/0/holes/0",
        message:
          "reaches x 1 to 9, off the base leg's flat inner face (x 9 to 61), so it can't be cut square through it",
      },
    ]);
    // Its outline holds, so it is drawn all the same, with the one hole it can cut.
    const d = angleOf(off);
    expect(d.fidelity).toBe("parametric");
    expect(d.shape.drills.map((x) => [x.mount, x.hole])).toEqual([[1, 0]]);
    expect(connectorShapeProblems(off)).toEqual([]);
  });
});
