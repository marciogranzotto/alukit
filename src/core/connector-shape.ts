import type { Valued } from "#catalog/schema/common.ts";
import type { ConnectorItem } from "#catalog/schema/items.ts";
import { type SurfaceOf, surfaceOf } from "#catalog/schema/surface.ts";
import { isValuedObject, num } from "#catalog/schema/valued.ts";
import { area2, distanceToEdges, inPolygon, type P2 } from "./derive/polygon.ts";
import { TOL } from "./tolerances.ts";
import type { V3 } from "./vec.ts";

/**
 * What a connector is drawn from (docs/notes/butt-connectors-3d-plan.md §4, "bc"): its shape in
 * its own frame (`ConnectorShape`), from its item's sourced data alone. Derive reads its fidelity,
 * the catalog check its validity, the view model and the GLB its shape, and the catalog's pictures
 * the same shape, so no two of them can disagree. `src/mesh/connectors.ts` makes its triangles and
 * edges.
 *
 * The core and the catalog import this file, so it imports nothing from `src/mesh/` or `src/ui/`
 * and no three.js (§10). It reads an item, never a joint, a derived model or a bar.
 *
 * **One set of rules.** `connectorShapeProblems` says what is wrong with an item's `shape`, the
 * catalog check reports it, and `connectorDrawing` draws the shape only when there is nothing. So
 * a shape the check refuses is never drawn, and none is made up: no length is filled in.
 */

/**
 * How much of a connector's shape is sourced: the first that applies.
 *
 * - `partial`: a pin's head, and its neck as far as its joint says;
 * - `parametric`: a valid `shape` with no estimated value: each is printed (`src`), or measured to
 *   scale on the vendor's own drawing (`meas`, with its uncertainty and how it was measured);
 * - `estimated`: a valid `shape` with at least one;
 * - `box`: a `bbox_mm`, and no valid `shape`. A pin has this only if it is a corner too, and then
 *   it never has a pose (`connectorDrawing`);
 * - `none`: nothing to draw.
 *
 * It describes the item, never its pose: how sure a pose is, is its record's `status` (bc 13).
 */
export type ConnectorFidelity = "parametric" | "estimated" | "partial" | "box" | "none";

/**
 * A connector's shape, as JSON: what every renderer reads. An angle and a box are in their item's
 * frame (§3.2), and a pin is in its pose's, from the middle of its head's bearing face.
 *
 * - `angle`: a profile in the x–z plane, swept along y from `y0` to `y1`. Each point is `[x, z]`.
 *   `ring` is its outline and `holes` its openings, such as the one a strut closes off: none is
 *   `[]`, never absent. A solid chamfer across the inside corner is part of the outline, and
 *   makes no opening. By the sign of `area2` of those points, `ring` runs counter-clockwise
 *   (positive) and each hole clockwise (negative). The outline and each hole are simple; each
 *   hole lies strictly inside the outline, and no two holes touch or overlap; and the area left,
 *   the sum of their `area2`, is positive. A shape that breaks any of this is not made: its item
 *   is drawn as its box.
 *   `drills` are its mount holes (`ConnectorDrill`), each cut square through its leg, every one
 *   its mounts record: each lies on its leg's flat faces, clear of the other holes, its tip's round
 *   and the corner's chamfer or strut, or the shape is not made.
 * - `pin`: a head `head_d` across, from z = 0 to −`head_h`, flat unless `dome_r` gives its top's
 *   radius, and a neck `neck_d` across from z = 0 toward +z. How much of the neck is known is its
 *   joint's to say, so the neck's length is given to whoever draws it.
 * - `box`: the item's bounding box, and no more. A pin has one only if it is a corner too. Its holes
 *   are not cut: a box is not the part, and holes through it would draw a block that isn't there.
 */
export type ConnectorShape =
  | {
      kind: "angle";
      ring: P2[];
      holes: P2[][];
      y0: number;
      y1: number;
      drills: ConnectorDrill[];
    }
  | { kind: "pin"; head_d: number; head_h: number; dome_r?: number; neck_d: number }
  | { kind: "box"; box: readonly [V3, V3] };

/**
 * A mount hole cut through an angle's leg (`ConnectorShape`), as its mount records it: through the
 * base leg along z (`axis` "z", centred at x = `at`) or through the standing leg along x (`axis`
 * "x", at z = `at`), at `y`, `d` across, from the leg's mounting face (`from`) to its inner face
 * (`to`). `mount` and `hole` say which hole of the item's it is.
 */
export interface ConnectorDrill {
  axis: "x" | "z";
  at: number;
  y: number;
  d: number;
  from: number;
  to: number;
  mount: number;
  hole: number;
}

/** An estimated or measured value a shape uses, with its uncertainty where its item gives one. */
export interface ConnectorEstimate {
  /**
   * Where the item holds it: the keys down to the value from the item itself, joined by "/", as
   * the catalog names a field (`getAt` in `src/catalog/merge.ts`). `shape/stand_mm`,
   * `shape/strut/t_mm`, `dims/k_mm`.
   */
  field: string;
  value: number;
  low?: number;
  high?: number;
  note?: string;
}

export interface ConnectorDrawing {
  fidelity: Exclude<ConnectorFidelity, "none">;
  shape: ConnectorShape;
  /** What it is made of, which its colour is (`surface.ts`): its item's, or plain steel. */
  surface: SurfaceOf;
  /** The estimated values this shape uses, for the app's words. They make it `estimated`. */
  estimated: readonly ConnectorEstimate[];
  /**
   * The measured values it uses, for the app's words, when it uses any: sourced, not estimates,
   * so they don't make it `estimated`, and the words still say where each came from.
   */
  measured?: readonly ConnectorEstimate[];
}

/**
 * A connector item's drawable shape, or undefined when it has none (its fidelity is then `none`).
 * Pure, so it can be cached per item.
 *
 * **A pin is drawn from its own sizes or not at all, even when it has a `bbox_mm`** (the plan's
 * §2.5). Its pose starts at the middle of its head's bearing face, with z toward the butting bar.
 * That pose isn't built from the item frame (§3.2), which the box is in: the pose's x comes from
 * the butting bar, while §3.2's runs along the bar the item mounts on. So the box could be in the
 * wrong place or face the wrong way, and yet look placed.
 *
 * An item that is a pin and a corner at once contradicts itself, so it is drawn as neither, only as
 * its box. It never has a pose (`no-rule`), so that box never stands at a joint.
 */
export function connectorDrawing(item: ConnectorItem): ConnectorDrawing | undefined {
  const surface = surfaceOf(item);
  if (headOf(item) && !cornerPlanes(item)) {
    const pin = pinDrawing(item);
    return pin && { ...pin, surface };
  }
  // One that has a head too is refused its shape (`connectorShapeProblems`).
  const angle = angleDrawing(item);
  if (angle) return { ...angle, surface };
  const box = boxOf(item);
  return box && { fidelity: "box", shape: { kind: "box", box }, estimated: [], surface };
}

/** Plane normals, plane offsets and limits that must agree exactly, but for rounding. */
const EXACT = 1e-9;

const ARC_HALVINGS = 3;

/** Chords in each arc, a tip's or a dome's: 11.25° each in a tip, so it draws smooth. */
export const ARC_CHORDS = 2 ** ARC_HALVINGS;

/** The size that gives a connector a head, and so makes it a pin (§2.5), whole or not. */
function headOf(item: ConnectorItem): "dw_mm" | "dk_mm" | undefined {
  return (["dw_mm", "dk_mm"] as const).find((k) => item.dims?.[k] !== undefined);
}

/**
 * That size, when the connector's mounts make it a corner too. Undefined for any other connector.
 */
function cornerHead(item: ConnectorItem): string | undefined {
  const field = headOf(item);
  return field && cornerPlanes(item) ? `dims/${field}` : undefined;
}

/** The item's box, when there is room in it for a body. */
function boxOf(item: ConnectorItem): readonly [V3, V3] | undefined {
  const box = item.bbox_mm;
  return box?.[0].every((lo, k) => (box[1][k] as number) - lo >= TOL.len) ? box : undefined;
}

/** The estimates among the values a shape uses, in order. */
function estimates(used: readonly (readonly [string, Valued])[]): ConnectorEstimate[] {
  return sourced(used, "est");
}

/** The measured values among those a shape uses, in order: a drawing's `measured`, if any. */
function measured(used: readonly (readonly [string, Valued])[]): {
  measured?: ConnectorEstimate[];
} {
  const list = sourced(used, "meas");
  return list.length > 0 ? { measured: list } : {};
}

/** The values among those a shape uses whose source is `src`, in order. */
function sourced(
  used: readonly (readonly [string, Valued])[],
  src: "est" | "meas",
): ConnectorEstimate[] {
  return used.flatMap(([field, v]) =>
    isValuedObject(v) && v.src === src
      ? [
          {
            field,
            value: v.v,
            ...(v.low !== undefined ? { low: v.low } : {}),
            ...(v.high !== undefined ? { high: v.high } : {}),
            ...(v.note !== undefined ? { note: v.note } : {}),
          },
        ]
      : [],
  );
}

// Pins.

type PinShape = Extract<ConnectorShape, { kind: "pin" }>;

/** How tall a head's dome is: radius `rf` on a head of radius `R`. Undefined when it makes none. */
function domeHeight(R: number, rf: number, k: number): number | undefined {
  if (!(rf >= R)) return undefined;
  const h = rf - Math.sqrt(rf * rf - R * R);
  return h <= k ? h : undefined;
}

/**
 * A pin's drawing (§2.5): a head whose diameter is `dw_mm`, or else `dk_mm`, and whose height is
 * `k_mm`, wider than its neck, `d_mm`. A radius that can't make its dome leaves the head flat.
 */
function pinDrawing(item: ConnectorItem): Omit<ConnectorDrawing, "surface"> | undefined {
  const { dw_mm: dw, dk_mm: dk, k_mm: k, d_mm: d, rf_mm: rf } = item.dims ?? {};
  const head = dw ?? dk;
  if (head === undefined || k === undefined || d === undefined) return undefined;
  const [head_d, head_h, neck_d] = [num(head), num(k), num(d)];
  if (!(head_h >= TOL.len && neck_d >= TOL.len && head_d > neck_d)) return undefined;
  const domed = rf !== undefined && domeHeight(head_d / 2, num(rf), head_h) !== undefined;
  const used = [
    [dw === undefined ? "dims/dk_mm" : "dims/dw_mm", head],
    ["dims/k_mm", k],
    ["dims/d_mm", d],
    ...(domed ? [["dims/rf_mm", rf] as const] : []),
  ] as const;
  return {
    fidelity: "partial",
    shape: { kind: "pin", head_d, head_h, ...(domed ? { dome_r: num(rf) } : {}), neck_d },
    estimated: estimates(used),
    ...measured(used),
  };
}

/**
 * Half of a pin's head, as `[radius, z]` points from its bearing face's edge, at z = 0, to the
 * middle of its top: what every renderer turns about the axis. A dome is its last `ARC_CHORDS` steps.
 */
export function pinHead({ head_d, head_h, dome_r }: PinShape): P2[] {
  const R = head_d / 2;
  const top: P2 = [0, -head_h];
  const dome = dome_r === undefined ? undefined : domeHeight(R, dome_r, head_h);
  if (dome_r === undefined || dome === undefined) return [[R, 0], [R, -head_h], top];
  // Where the dome starts: below that, the head's side is straight, if there is any of it.
  const rim: P2 = [R, dome - head_h];
  return distinct([[R, 0], ...arc([0, dome_r - head_h], rim, top)]);
}

// Angles.

/** Something wrong with an item's `shape`: the field to fix, as `ConnectorEstimate` names one. */
export interface ConnectorShapeProblem {
  field: string;
  message: string;
}

/** The lengths of an angle's shape, by field, in the schema's order. */
type ShapeField =
  | "shape/base_mm"
  | "shape/stand_mm"
  | "shape/tip_r_mm"
  | "shape/strut/base_at_mm"
  | "shape/strut/stand_at_mm"
  | "shape/strut/t_mm"
  | "shape/chamfer/base_at_mm"
  | "shape/chamfer/stand_at_mm"
  | "shape/chamfer/r_mm";
type Lengths = Partial<Record<ShapeField, number>>;

function shapeValues(shape: NonNullable<ConnectorItem["shape"]>): [ShapeField, Valued][] {
  const { tip_r_mm: tip, strut, chamfer } = shape;
  const blend = chamfer?.r_mm;
  return [
    ["shape/base_mm", shape.base_mm],
    ["shape/stand_mm", shape.stand_mm],
    ...(tip !== undefined ? [["shape/tip_r_mm", tip] as [ShapeField, Valued]] : []),
    ...(strut
      ? ([
          ["shape/strut/base_at_mm", strut.base_at_mm],
          ["shape/strut/stand_at_mm", strut.stand_at_mm],
          ["shape/strut/t_mm", strut.t_mm],
        ] as [ShapeField, Valued][])
      : []),
    ...(chamfer
      ? ([
          ["shape/chamfer/base_at_mm", chamfer.base_at_mm],
          ["shape/chamfer/stand_at_mm", chamfer.stand_at_mm],
          ...(blend !== undefined ? [["shape/chamfer/r_mm", blend]] : []),
        ] as [ShapeField, Valued][])
      : []),
  ];
}

/**
 * The planes of a **corner** (§2.3): its base's z and its standing leg's x. A corner has exactly
 * two mounts, one facing −z and the other −x, each with a hole on its own plane. Undefined for
 * any other connector.
 */
export function cornerPlanes(item: ConnectorItem): { x0: number; z0: number } | undefined {
  const [a, b, ...more] = item.mounts ?? [];
  if (!a || !b || more.length > 0) return undefined;
  const faces = (m: typeof a, n: V3) =>
    n.every((x, k) => Math.abs((m.plane.normal[k] as number) - x) <= EXACT);
  const [base, stand] = faces(a, [0, 0, -1]) ? [a, b] : [b, a];
  if (!faces(base, [0, 0, -1]) || !faces(stand, [-1, 0, 0])) return undefined;
  const z0 = base.plane.point_mm[2];
  const x0 = stand.plane.point_mm[0];
  const hole = (m: typeof a, k: 0 | 2, at: number) =>
    m.holes?.some((h) => Math.abs(h.at_mm[k] - at) <= EXACT) === true;
  return hole(base, 2, z0) && hole(stand, 0, x0) ? { x0, z0 } : undefined;
}

/**
 * Everything wrong with an item's `shape`, or nothing when it has none. Its box and mounts must
 * give a corner's legs, its lengths a profile, its values their own sources, and its estimates
 * their range and note. It must not also have a pin's head.
 *
 * **Ranges.** Each value in a value's `low` to `high` may be the true one, so every mix of them
 * must make a profile. If one doesn't, the data contradicts itself: it doesn't yet say what the
 * part looks like, even where its own values do. The fix is to measure better, or to narrow the
 * range where another printed length limits it, or to leave the shape out. Trying each value's
 * own, `low` and `high` is enough: every rule in `lengthProblem` gets no better as a length moves
 * one way, so the mixes of ends hold its worst case.
 */
export function connectorShapeProblems(item: ConnectorItem): ConnectorShapeProblem[] {
  if (!item.shape) return [];
  const values = shapeValues(item.shape);
  const problems = values.flatMap(([field, v]) => sourceProblems(field, v));
  const head = cornerHead(item);
  if (head) {
    const message = "gives it a pin's head, but its two mounts make it a corner: it can't be both";
    problems.unshift({ field: head, message });
  }
  if (item.shape.strut && item.shape.chamfer) {
    // Both stand in the one inside corner: a strut leaves an opening there and a chamfer fills it.
    const message = "fills the inside corner, where its strut stands too: give it one or the other";
    return [...problems, { field: "shape/chamfer", message }];
  }
  const corner = cornerOf(item);
  if ("field" in corner) return [...problems, corner];
  const lengths: Lengths = Object.fromEntries(values.map(([f, v]) => [f, num(v)]));
  const wrong = lengthProblem(corner, lengths);
  if (wrong) return [...problems, wrong];
  if (problems.length > 0) return problems;
  const range = rangeProblem(corner, values, lengths);
  if (range) return [range];
  // The lengths' rules leave nothing for these to find (a test); they hold the contract itself.
  const { ring, holes } = angleProfile(corner, lengths);
  const why = profileProblem(ring, holes);
  return why ? [{ field: "shape", message: `makes no profile: ${why}` }] : [];
}

function angleDrawing(item: ConnectorItem): Omit<ConnectorDrawing, "surface"> | undefined {
  if (!item.shape || connectorShapeProblems(item).length > 0) return undefined;
  const corner = cornerOf(item);
  if ("field" in corner) return undefined;
  const values = shapeValues(item.shape);
  const lengths: Lengths = Object.fromEntries(values.map(([f, v]) => [f, num(v)]));
  const { ring, holes } = angleProfile(corner, lengths);
  const estimated = estimates(values);
  return {
    fidelity: estimated.length > 0 ? "estimated" : "parametric",
    shape: {
      kind: "angle",
      ring,
      holes,
      y0: corner.y0,
      y1: corner.y1,
      drills: angleDrills(corner, lengths),
    },
    estimated,
    ...measured(values),
  };
}

/**
 * A value with no source of its own, or an estimate or a measurement that does not say how sure it
 * is and how it was found.
 */
function sourceProblems(field: string, v: Valued): ConnectorShapeProblem[] {
  if (!isValuedObject(v) || v.src === undefined) {
    return [{ field, message: "needs its own src: no default says where a drawn length is from" }];
  }
  if (v.src !== "est" && v.src !== "meas") return [];
  const missing = [
    ...(v.low === undefined ? ["low"] : []),
    ...(v.high === undefined ? ["high"] : []),
    ...(v.note === undefined || v.note.trim() === "" ? ["note"] : []),
  ];
  const what = v.src === "est" ? "an estimate" : "measured";
  return missing.length > 0
    ? [{ field, message: `is ${what}, so it also needs ${missing.join(", ")}` }]
    : [];
}

/**
 * A corner's extent: its heel is at (x0, z0), and its legs end at x1 and z1. Its mount holes: on
 * the base leg at x = `at`, on the standing leg at z = `at`, each with its mount's index and its
 * own, and its diameter.
 */
interface Corner {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
  base: readonly CornerHole[];
  stand: readonly CornerHole[];
}

interface CornerHole {
  mount: number;
  hole: number;
  at: number;
  y: number;
  d: number;
}

function cornerOf(item: ConnectorItem): Corner | ConnectorShapeProblem {
  const box = boxOf(item);
  if (!box) {
    return { field: "bbox_mm", message: "a shape needs a box with room in it, for its legs" };
  }
  const planes = cornerPlanes(item);
  if (!planes) {
    return {
      field: "mounts",
      message:
        "a shape needs exactly two mounts, one facing -z and one facing -x, each with a hole on its plane",
    };
  }
  const { x0, z0 } = planes;
  const [[bx, y0, bz], [x1, y1, z1]] = box;
  if (Math.abs(bx - x0) > EXACT || Math.abs(bz - z0) > EXACT) {
    return {
      field: "bbox_mm",
      message: `starts at x ${bx} and z ${bz}, but its mounts' planes are at x ${x0} and z ${z0}`,
    };
  }
  const mounts = item.mounts ?? [];
  const holesOf = (normal: 0 | 2, along: 0 | 2): CornerHole[] =>
    mounts.flatMap((m, mount) =>
      Math.abs((m.plane.normal[normal] as number) + 1) <= EXACT
        ? (m.holes ?? []).map((h, hole) => ({
            mount,
            hole,
            at: h.at_mm[along],
            y: h.at_mm[1],
            d: num(h.d_mm),
          }))
        : [],
    );
  return { x0, x1, y0, y1, z0, z1, base: holesOf(2, 0), stand: holesOf(0, 2) };
}

type Span = readonly [number, number];

/**
 * Where each leg's inner face is flat: x on the base leg, z on the standing leg. Beyond the
 * corner's chamfer, strut or inside corner it runs to its tip's round; a strut leaves a second
 * flat inside its opening, from the inside corner to the opening's own corner on that leg. A mount
 * hole is cut square through its leg, so it must lie on one flat and the mounting face behind it.
 */
function flats(c: Corner, L: Lengths): { base: Span[]; stand: Span[] } {
  const { base, stand, tip, strut, chamfer } = named(L);
  const xs = c.x0 + stand;
  const zb = c.z0 + base;
  const xe = c.x1 - tip;
  const ze = c.z1 - tip;
  if (strut) {
    const p = strut.baseAt - xs;
    const q = strut.standAt - zb;
    const k = 1 - strut.t / strutDepth(p, q);
    return {
      base: [
        [xs, xs + p * k],
        [strut.baseAt, xe],
      ],
      stand: [
        [zb, zb + q * k],
        [strut.standAt, ze],
      ],
    };
  }
  if (chamfer) {
    const { atBase, atStand } =
      chamfer.r > 0
        ? blends(chamfer.baseAt - xs, chamfer.standAt - zb, chamfer.r)
        : { atBase: 0, atStand: 0 };
    return {
      base: [[chamfer.baseAt + atBase, xe]],
      stand: [[chamfer.standAt + atStand, ze]],
    };
  }
  return { base: [[xs, xe]], stand: [[zb, ze]] };
}

/**
 * Each mount hole that can't be cut through its leg as drawn, by its field: one less than the least
 * length across, one past its leg's flat inner face (`flats`) or its width, or one that touches
 * an earlier hole of its leg. A hole is cut square through its leg and a fastener set stands on
 * its leg's face, so where the drawn leg has no flat for it, it is neither cut nor given one; the
 * shape is drawn all the same, as its outline holds (2026-12-07).
 */
function holeProblems(c: Corner, L: Lengths): Map<string, ConnectorShapeProblem> {
  const out = new Map<string, ConnectorShapeProblem>();
  const flat = flats(c, L);
  const fmt = (x: number) => String(Math.round(x * 1000) / 1000);
  const problem = (field: string, message: string) => {
    if (!out.has(field)) out.set(field, { field, message });
  };
  for (const [leg, holes, spans, axis] of [
    ["base", c.base, flat.base, "x"],
    ["standing", c.stand, flat.stand, "z"],
  ] as const) {
    for (const [i, h] of holes.entries()) {
      const field = `mounts/${h.mount}/holes/${h.hole}`;
      const r = h.d / 2;
      if (!(h.d >= TOL.len)) {
        problem(field, `is ${h.d} across, less than ${TOL.len}, the least length there is`);
      }
      const on = spans.some(([lo, hi]) => h.at - r >= lo + TOUCH && h.at + r <= hi - TOUCH);
      if (!on) {
        const where = spans.map(([lo, hi]) => `${axis} ${fmt(lo)} to ${fmt(hi)}`).join(" or ");
        problem(
          field,
          `reaches ${axis} ${fmt(h.at - r)} to ${fmt(h.at + r)}, off the ${leg} leg's flat inner face (${where}), so it can't be cut square through it`,
        );
      }
      if (h.y - r < c.y0 + TOUCH || h.y + r > c.y1 - TOUCH) {
        problem(field, `reaches y ${h.y - r} to ${h.y + r}, past the width, y ${c.y0} to ${c.y1}`);
      }
      for (const g of holes.slice(0, i)) {
        if (Math.hypot(h.at - g.at, h.y - g.y) <= r + g.d / 2 + TOUCH) {
          problem(field, `touches mounts/${g.mount}/holes/${g.hole} on the ${leg} leg`);
        }
      }
    }
  }
  return out;
}

/**
 * The mount holes of an item drawn as an angle that aren't cut through its legs, nor given a
 * fastener set, at its values (`holeProblems`); none for any other item. `catalog check` warns of
 * each: the bracket is still drawn and counted, but a hole the data puts off its leg's flat face
 * says the data and the drawing disagree.
 */
export function connectorHoleProblems(item: ConnectorItem): ConnectorShapeProblem[] {
  if (!item.shape || connectorShapeProblems(item).length > 0) return [];
  const corner = cornerOf(item);
  if ("field" in corner) return [];
  const lengths: Lengths = Object.fromEntries(shapeValues(item.shape).map(([f, v]) => [f, num(v)]));
  return [...holeProblems(corner, lengths).values()];
}

/**
 * A corner's mount holes as cut through its legs (`ConnectorDrill`), base leg first: each but
 * those that can't be (`holeProblems`).
 */
function angleDrills(c: Corner, L: Lengths): ConnectorDrill[] {
  const { base, stand } = named(L);
  const refused = holeProblems(c, L);
  const cut = (d: ConnectorDrill) => !refused.has(`mounts/${d.mount}/holes/${d.hole}`);
  return [
    ...c.base.map((h) => ({
      axis: "z" as const,
      at: h.at,
      y: h.y,
      d: h.d,
      from: c.z0,
      to: c.z0 + base,
      mount: h.mount,
      hole: h.hole,
    })),
    ...c.stand.map((h) => ({
      axis: "x" as const,
      at: h.at,
      y: h.y,
      d: h.d,
      from: c.x0,
      to: c.x0 + stand,
      mount: h.mount,
      hole: h.hole,
    })),
  ].filter(cut);
}

/**
 * The first length that can't be what it says, or undefined when they make a profile. Each rule
 * gets no better as any one length grows, or no better as it shrinks: `connectorShapeProblems`
 * relies on that, so keep it true. The one rule that holds it only in part is a chamfer's blend
 * past a leg's flat face: there the blend's end moves out with the chamfer's own end wherever the
 * blend is shorter than the chamfer, which the rule before it requires.
 */
function lengthProblem(c: Corner, L: Lengths): ConnectorShapeProblem | undefined {
  const thick = [
    "shape/base_mm",
    "shape/stand_mm",
    "shape/tip_r_mm",
    "shape/strut/t_mm",
    "shape/chamfer/r_mm",
  ] as const;
  for (const field of thick) {
    const v = L[field];
    if (v !== undefined && !(v >= TOL.len)) {
      return { field, message: `${v} is less than ${TOL.len}, the least length there is` };
    }
  }
  const { base, stand, tip, strut, chamfer } = named(L);
  if (tip > base || tip > stand) {
    return {
      field: "shape/tip_r_mm",
      message: `${tip} is more than a leg is thick (${Math.min(base, stand)})`,
    };
  }
  // Where each leg's flat inner face starts, at the other leg, and ends, at its tip.
  const xs = c.x0 + stand;
  const zb = c.z0 + base;
  const xe = c.x1 - tip;
  const ze = c.z1 - tip;
  if (!(ze - zb >= TOL.len)) {
    return { field: "shape/base_mm", message: `${base} leaves no leg between it and the tip` };
  }
  if (!(xe - xs >= TOL.len)) {
    return { field: "shape/stand_mm", message: `${stand} leaves no leg between it and the tip` };
  }
  // A strut's outer face and a chamfer both run from the base leg's inner face to the standing
  // leg's, so the same rules place them.
  const across = strut ?? chamfer;
  if (!across) return undefined;
  const of = strut ? "strut" : "chamfer";
  const p = across.baseAt - xs;
  const q = across.standAt - zb;
  if (!(p >= TOL.len)) {
    return {
      field: `shape/${of}/base_at_mm`,
      message: `${across.baseAt} is not past the standing leg, whose inner face is at x ${xs}`,
    };
  }
  if (!(q >= TOL.len)) {
    return {
      field: `shape/${of}/stand_at_mm`,
      message: `${across.standAt} is not past the base leg, whose inner face is at z ${zb}`,
    };
  }
  if (across.baseAt > xe + EXACT) {
    return {
      field: `shape/${of}/base_at_mm`,
      message: `${across.baseAt} is past the end of the base leg's flat inner face, x ${xe}`,
    };
  }
  if (across.standAt > ze + EXACT) {
    return {
      field: `shape/${of}/stand_at_mm`,
      message: `${across.standAt} is past the end of the standing leg's flat inner face, z ${ze}`,
    };
  }
  if (strut) {
    if (!(strutDepth(p, q) - strut.t >= TOL.len)) {
      return {
        field: "shape/strut/t_mm",
        message: `${strut.t} leaves no opening between the strut and the legs`,
      };
    }
    return undefined;
  }
  if (!chamfer || chamfer.r === 0) return undefined;
  const { atBase, atStand, length } = blends(p, q, chamfer.r);
  if (atBase + atStand > length + EXACT) {
    return {
      field: "shape/chamfer/r_mm",
      message: `${chamfer.r} blends more than the chamfer's whole length (${length}) at its two ends`,
    };
  }
  if (chamfer.baseAt + atBase > xe + EXACT) {
    return {
      field: "shape/chamfer/r_mm",
      message: `${chamfer.r} blends past the end of the base leg's flat inner face, x ${xe}`,
    };
  }
  if (chamfer.standAt + atStand > ze + EXACT) {
    return {
      field: "shape/chamfer/r_mm",
      message: `${chamfer.r} blends past the end of the standing leg's flat inner face, z ${ze}`,
    };
  }
  return undefined;
}

function named(L: Lengths) {
  const baseAt = L["shape/strut/base_at_mm"];
  const standAt = L["shape/strut/stand_at_mm"];
  const t = L["shape/strut/t_mm"];
  const cBase = L["shape/chamfer/base_at_mm"];
  const cStand = L["shape/chamfer/stand_at_mm"];
  return {
    base: L["shape/base_mm"] as number,
    stand: L["shape/stand_mm"] as number,
    tip: L["shape/tip_r_mm"] ?? 0,
    ...(baseAt !== undefined && standAt !== undefined && t !== undefined
      ? { strut: { baseAt, standAt, t } }
      : {}),
    ...(cBase !== undefined && cStand !== undefined
      ? { chamfer: { baseAt: cBase, standAt: cStand, r: L["shape/chamfer/r_mm"] ?? 0 } }
      : {}),
  };
}

/**
 * Where a chamfer's blends leave it, when it meets the legs `p` and `q` from the inside corner and
 * each of its two ends is rounded to radius `r`: how far each blend runs, from that end, along the
 * chamfer and along the leg's face alike (`atBase`, `atStand`), and the chamfer's length. An end
 * turns by the angle φ between the chamfer and the leg's face, and a blend there runs r·tan(φ/2):
 * q / (L + p) at the base, where tan φ = q / p, and p / (L + q) at the standing leg.
 */
function blends(p: number, q: number, r: number) {
  const length = Math.sqrt(p * p + q * q);
  return { atBase: (r * q) / (length + p), atStand: (r * p) / (length + q), length };
}

/**
 * How far a strut's outer face is from the inside corner, square to it, when it meets the legs `p`
 * and `q` from that corner: a right triangle's height on its long side, which grows with each.
 */
const strutDepth = (p: number, q: number) => (p * q) / Math.sqrt(p * p + q * q);

/** A value in some value's range, or a mix of several, that makes no profile. */
function rangeProblem(
  c: Corner,
  values: readonly (readonly [ShapeField, Valued])[],
  lengths: Lengths,
): ConnectorShapeProblem | undefined {
  let mixes: [ShapeField, number][][] = [[]];
  for (const [field, v] of values) {
    if (!isValuedObject(v)) continue;
    const ends = [v.low, v.high].filter((x): x is number => x !== undefined && x !== v.v);
    mixes = mixes.flatMap((m) => [m, ...ends.map((x) => [...m, [field, x]] as typeof m)]);
  }
  // Those with the fewest ends first, so the message names no more values than it must.
  mixes.sort((a, b) => a.length - b.length);
  for (const mix of mixes) {
    const why = lengthProblem(c, { ...lengths, ...Object.fromEntries(mix) });
    const field = mix[0]?.[0];
    if (!why || !field) continue;
    const tried = mix.map(([f, x]) => `${f} ${x}`).join(" and ");
    return {
      field,
      message: `its range allows what makes no profile: with ${tried}, ${why.field}: ${why.message}`,
    };
  }
  return undefined;
}

/**
 * An angle's outline and openings, from lengths that make them (`lengthProblem`). Each tip's corner
 * on the leg's inner side is rounded, and its corner on the mounting face is square.
 */
function angleProfile(c: Corner, L: Lengths): { ring: P2[]; holes: P2[][] } {
  const { base, stand, tip, strut, chamfer } = named(L);
  const { x0, x1, z0, z1 } = c;
  const xs = x0 + stand;
  const zb = z0 + base;
  // Each written from its own face, so a tip as round as its leg is thick ends exactly on it.
  const zt = z0 + (base - tip);
  const xt = x0 + (stand - tip);
  const baseTip: P2[] = tip > 0 ? arc([x1 - tip, zt], [x1, zt], [x1 - tip, zb]) : [[x1, zb]];
  const standTip: P2[] = tip > 0 ? arc([xt, z1 - tip], [xs, z1 - tip], [xt, z1]) : [[xs, z1]];
  const inside: P2[] = strut
    ? [
        [strut.baseAt, zb],
        [xs, strut.standAt],
      ]
    : chamfer
      ? chamferPath(xs, zb, chamfer)
      : [[xs, zb]];
  const ring = distinct([[x0, z0], [x1, z0], ...baseTip, ...inside, ...standTip, [x0, z1]]);
  if (!strut) return { ring, holes: [] };
  // The strut's inner face is parallel to its outer one, so the opening is the triangle between
  // the outer face and the inside corner, made smaller about that corner.
  const p = strut.baseAt - xs;
  const q = strut.standAt - zb;
  const k = 1 - strut.t / strutDepth(p, q);
  return {
    ring,
    holes: [
      [
        [xs, zb],
        [xs, zb + q * k],
        [xs + p * k, zb],
      ],
    ],
  };
}

/**
 * Halvings of each blend of a chamfer: 2 chords. A chamfer's two ends turn 90° between them, a
 * tip's turn, so its blends together take 4 chords where a tip takes `ARC_CHORDS`. That keeps the
 * most an angle can take, two rounded tips and a blended chamfer, under the bracket lattice's
 * budget (150,000 triangles for 1,344 brackets: docs/notes/butt-connectors-3d-plan.md §6), and a
 * chord of a 45° chamfer's blend turns 22.5°, under the 30° that shows an edge.
 */
const BLEND_HALVINGS = 1;

/**
 * A chamfer's path across the inside corner (`xs`, `zb`: where the legs' inner faces meet), as the
 * ring runs: from the base leg's face to the standing leg's, each end rounded to `r` when it has
 * one. The material is on the heel's side, so each blend's centre is on the other side, `r` from
 * the leg's face where its blend leaves it (`blends`).
 */
function chamferPath(
  xs: number,
  zb: number,
  { baseAt, standAt, r }: { baseAt: number; standAt: number; r: number },
): P2[] {
  if (r === 0) {
    return [
      [baseAt, zb],
      [xs, standAt],
    ];
  }
  const p = baseAt - xs;
  const q = standAt - zb;
  const { atBase, atStand, length } = blends(p, q, r);
  // Along the chamfer, from its base end to its standing end.
  const [ux, uz] = [-p / length, q / length];
  const onBase: P2 = [baseAt + atBase, zb];
  const fromBase: P2 = [baseAt + ux * atBase, zb + uz * atBase];
  const toStand: P2 = [xs - ux * atStand, standAt - uz * atStand];
  const onStand: P2 = [xs, standAt + atStand];
  return [
    ...arc([baseAt + atBase, zb + r], onBase, fromBase, BLEND_HALVINGS),
    ...arc([xs + r, standAt + atStand], toStand, onStand, BLEND_HALVINGS),
  ];
}

/**
 * The arc from `p` to `q` about `c`, both included, in `ARC_CHORDS` chords. Halving it takes
 * square roots alone, which are the same on every machine, unlike sines.
 */
function arc(c: P2, p: P2, q: P2, halvings = ARC_HALVINGS): P2[] {
  if (halvings === 0) return [p, q];
  const [mx, mz] = [(p[0] + q[0]) / 2 - c[0], (p[1] + q[1]) / 2 - c[1]];
  const r = Math.sqrt((p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2);
  const k = r / Math.sqrt(mx * mx + mz * mz);
  const m: P2 = [c[0] + mx * k, c[1] + mz * k];
  return [...arc(c, p, m, halvings - 1), ...arc(c, m, q, halvings - 1).slice(1)];
}

// Any profile.

/**
 * Corners this close (mm) are one corner, and edges this close touch. It is under any drawing's
 * precision, under every limit in `lengthProblem`, and over the step between a mesh's 32-bit
 * numbers at a connector's size (6e-5 at 1 m), so corners that differ here differ in the mesh.
 */
const TOUCH = 1e-3;

const apart = (a: P2, b: P2) => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2);

/** The points with no corner next to itself, each time keeping the first. */
function distinct(points: readonly P2[]): P2[] {
  const out: P2[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (!last || apart(last, p) > TOUCH) out.push(p);
  }
  return out;
}

type Edge = readonly [P2, P2];

const edgesOf = (ring: readonly P2[]): Edge[] =>
  ring.map((p, i) => [p, ring[(i + 1) % ring.length] as P2]);

const turn = (a: P2, b: P2, c: P2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** Whether two edges cross, or come closer than `TOUCH`. */
function touch([a, b]: Edge, [c, d]: Edge): boolean {
  if (turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0) return true;
  const near = (p: P2, e: readonly P2[]) => distanceToEdges(p, e) <= TOUCH;
  return near(a, [c, d]) || near(b, [c, d]) || near(c, [a, b]) || near(d, [a, b]);
}

/** Whether any edge of one ring crosses or touches any edge of the other. */
const ringsTouch = (r: readonly P2[], s: readonly P2[]) => {
  const others = edgesOf(s);
  return edgesOf(r).some((e) => others.some((f) => touch(e, f)));
};

/** What keeps one ring from being simple. */
function ringProblem(ring: readonly P2[]): string | undefined {
  const n = ring.length;
  if (n < 3) return "has fewer than three corners";
  if (!ring.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))) {
    return "has a corner that is not finite";
  }
  const edges = edgesOf(ring);
  if (edges.some(([p, q]) => apart(p, q) <= TOUCH)) return "repeats a corner";
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const e = edges[i] as Edge;
      const f = edges[j] as Edge;
      // Edges that share a corner only touch elsewhere when one turns back along the other.
      const shares = j === i + 1 ? ([e, f] as const) : i === 0 && j === n - 1 ? [f, e] : undefined;
      const [first, second] = shares ?? [];
      const bad =
        first && second
          ? distanceToEdges(second[1], first) <= TOUCH || distanceToEdges(first[0], second) <= TOUCH
          : touch(e, f);
      if (bad) return "crosses or touches itself";
    }
  }
  return undefined;
}

/**
 * What keeps an outline and its openings from being an angle's profile (`ConnectorShape`), or
 * undefined when they are one. Points are `[x, z]`.
 */
export function profileProblem(
  ring: readonly P2[],
  holes: readonly (readonly P2[])[],
): string | undefined {
  const outline = ringProblem(ring);
  if (outline) return `the outline ${outline}`;
  if (!(area2(ring) > 0)) return "the outline does not run counter-clockwise";
  for (const [i, hole] of holes.entries()) {
    const name = `opening ${i + 1}`;
    const why = ringProblem(hole);
    if (why) return `${name} ${why}`;
    if (!(area2(hole) < 0)) return `${name} does not run clockwise`;
    if (ringsTouch(hole, ring)) return `${name} crosses or touches the outline`;
    // Their edges are apart, so one corner's side is every corner's.
    if (!inPolygon(hole[0] as P2, ring)) return `${name} is outside the outline`;
    for (const [j, other] of holes.slice(0, i).entries()) {
      if (ringsTouch(hole, other)) return `openings ${j + 1} and ${i + 1} cross or touch`;
      if (inPolygon(hole[0] as P2, other) || inPolygon(other[0] as P2, hole)) {
        return `of openings ${j + 1} and ${i + 1}, one is inside another`;
      }
    }
  }
  const left = [ring, ...holes].reduce((sum, r) => sum + area2(r), 0);
  return left > 0 ? undefined : "the openings leave no area";
}
