import { type ConnectorDrawing, pinHead } from "#core/connector-shape.ts";
import { cosDeg, sinDeg } from "#core/trig.ts";
import type { V3, ViewHole, ViewShape } from "./model.ts";
import type { P2 } from "./outline.ts";
import { type Axis, area2, cleanRing, shapePrism } from "./shapes.ts";

/**
 * What the catalog draws an item from when it has no photo (design §8; notes/catalog-pictures.md,
 * "cp"). A **figure** is a small description of a shape, as JSON the server sends, holding only
 * lengths the item's data gives: nothing is filled in. `itemFigure` (`item-figure.ts`, on the
 * server) makes one from an item, or none; `drawing.ts` draws it.
 *
 * To add a shape: a member of `Figure`, its case in `figureSolids`, and its view in `drawing.ts`'s
 * `viewOf`. A shape is a list of **solids** in the order they are painted, each a prism: a ring
 * and its holes, extruded along an axis. A later solid must never be behind an earlier one, seen
 * from that view; inside one solid, `drawing.ts` finds the order itself. Nothing here uses
 * three.js, and the 3D view draws none of it.
 *
 * How exact a figure is follows from its kind, and for a connector from its drawing's `fidelity`:
 *
 * - `bar`: a short piece of a bar's own section, as exact as the section (§3.5);
 * - `shape`: a project plate or bent angle, as the view and the GLB draw it (§4.8);
 * - `turned`: a screw, nut or washer as layers about its axis, from its standard's sizes, with no
 *   threads, chamfers, or socket depth, which its sizes do not give;
 * - `connector`: what `connectorDrawing` gives, which the 3D view and the GLB draw too, with none
 *   of a pin's neck, since no joint says how much of it there is
 *   (docs/notes/butt-connectors-3d-plan.md §4, "bc");
 * - `box`: the item's bounding box, and no more.
 */
export type Figure =
  | { kind: "bar"; section: { outline: P2[]; holes: P2[][] }; length: number }
  | { kind: "shape"; shape: ViewShape }
  | { kind: "turned"; slabs: Slab[] }
  | { kind: "connector"; drawing: ConnectorDrawing }
  | { kind: "box"; box: readonly [V3, V3] };

/** One layer of a turned part, between two planes square to its axis, z. */
export interface Slab {
  form: "round" | "hex";
  /** A round layer's diameter, or a hexagonal one's width across its flats. */
  across: number;
  /** A round layer's diameter at its top, when it narrows. */
  top?: number;
  z: readonly [number, number];
  /** The diameter of a round hole through it. */
  bore?: number;
  /** A hexagonal socket in its top, its width across flats: its depth is not known. */
  socket?: number;
}

/** A flat mark on a face: a hole's mouth, filled, or the wider rim of a countersink, outlined. */
export interface Mark {
  ring: V3[];
  centre: V3;
  normal: V3;
  fill: boolean;
}

/**
 * A prism to draw: its rings in the (u, v) plane, from `from` to `to` along w (`Prism`, §4.8).
 * `to` is the end nearer the eye, and may be the lower of the two, as down a pin's head.
 */
export interface Solid {
  /** Counter-clockwise. */
  ring: P2[];
  /** Clockwise, so every wall's outward normal is on the same side of its edges. */
  holes: P2[][];
  from: number;
  to: number;
  axes: readonly [Axis, Axis, Axis];
  /** How much smaller the ring is at `to`, about the axis (1: the same; 0: a point). */
  taper: number;
  /** Whether its near end is a face, and not covered by the next solid. */
  cap: boolean;
  /** Whether its far end is an edge, and not the top of the one before. */
  foot: boolean;
  marks: Mark[];
}

/** Sides of a circle: 11.25° each, under the angle an edge is drawn at. */
const SIDES = 32;

/** A circle's ring, or a hexagon's across its flats, counter-clockwise about the axis. */
function ringOf(form: Slab["form"], across: number): P2[] {
  const n = form === "hex" ? 6 : SIDES;
  const r = form === "hex" ? across / (2 * cosDeg(30)) : across / 2;
  return Array.from({ length: n }, (_, i) => {
    const deg = (360 * i) / n;
    return [r * cosDeg(deg), r * sinDeg(deg)] as P2;
  });
}

const clockwise = (r: readonly P2[]): P2[] => {
  const ring = cleanRing(r);
  return area2(ring) > 0 ? ring.reverse() : ring;
};

const UPRIGHT = [0, 1, 2] as const;

const plain = { taper: 1, cap: true, foot: true, marks: [] as Mark[] };

function turnedSolids(slabs: readonly Slab[]): Solid[] {
  return slabs.map((s, i) => {
    const prev = slabs[i - 1];
    const next = slabs[i + 1];
    const top = s.top ?? s.across;
    const z = s.z[1];
    const marks: Mark[] = s.socket
      ? [
          {
            ring: ringOf("hex", s.socket).map(([x, y]) => [x, y, z] as V3),
            centre: [0, 0, z],
            normal: [0, 0, 1],
            fill: true,
          },
        ]
      : [];
    return {
      ring: ringOf(s.form, s.across),
      holes: s.bore ? [clockwise(ringOf("round", s.bore))] : [],
      from: s.z[0],
      to: z,
      axes: UPRIGHT,
      taper: top / s.across,
      cap: !(next && next.z[0] === z && next.across >= top),
      foot: !(prev && prev.z[1] === s.z[0] && (prev.top ?? prev.across) === s.across),
      marks,
    };
  });
}

/**
 * A project shape's holes that show on the faces turned to the eye: a plate's face away from the
 * one it mounts on, a leg's inside. A through hole shows on both faces, any other on its own.
 */
function holeMarks(s: ViewShape): Mark[] {
  const T = s.thickness;
  const circle = (h: ViewHole, d: number, fill: boolean): Mark => {
    const onB = s.kind === "bent-angle" && h.leg === "b";
    const place = (a: number, b: number): V3 => (onB ? [a, T, b] : [a, b, T]);
    return {
      ring: ringOf("round", d).map(([a, b]) => place(h.at[0] + a, h.at[1] + b)),
      centre: place(h.at[0], h.at[1]),
      normal: onB ? [0, 1, 0] : [0, 0, 1],
      fill,
    };
  };
  return s.holes.flatMap((h) => {
    if (h.face !== "front" && h.depth !== undefined) return [];
    const mouth = h.mouth && h.face === "front" ? [circle(h, h.mouth.d, false)] : [];
    return [...mouth, circle(h, h.d, true)];
  });
}

type ConnectorShape = ConnectorDrawing["shape"];

/** How far an outline must turn for its edge to be drawn, as everywhere else. */
const SHARP_COS = cosDeg(30);

/**
 * A pin's head: each step of `pinHead` turned about the axis, from its bearing face to its top. A
 * step that stays level is a flat top, which is the end of the layer before it.
 */
function headSolids(shape: Extract<ConnectorShape, { kind: "pin" }>): Solid[] {
  const points = pinHead(shape);
  const steps = points.flatMap((to, i) => {
    const from = points[i - 1];
    return from && from[1] !== to[1] ? [{ from, to }] : [];
  });
  return steps.map(({ from, to }, i) => {
    const before = steps[i - 1];
    return {
      ...plain,
      ring: ringOf("round", 2 * from[0]),
      holes: [],
      from: from[1],
      to: to[1],
      axes: UPRIGHT,
      taper: to[0] / from[0],
      cap: i === steps.length - 1 && to[0] > 0,
      foot: !before || turnCos(before.from, from, to) < SHARP_COS,
    };
  });
}

/** The cosine of how far an outline turns at `p`. */
function turnCos(before: P2, p: P2, after: P2): number {
  const [ax, ay] = [p[0] - before[0], p[1] - before[1]];
  const [bx, by] = [after[0] - p[0], after[1] - p[1]];
  return (ax * bx + ay * by) / Math.sqrt((ax * ax + ay * ay) * (bx * bx + by * by));
}

function connectorSolids(shape: ConnectorShape): Solid[] {
  switch (shape.kind) {
    case "box":
      return figureSolids(shape);
    case "pin":
      return headSolids(shape);
    case "angle": {
      // Its points are [x, z], swept along y, toward the eye at −y. z × x = y, so z is u and x is
      // v, which turns each ring the other way: they are read backwards.
      const zx = (ring: readonly P2[]) => ring.map(([x, z]) => [z, x] as P2).reverse();
      const { ring, holes, y0, y1 } = shape;
      return [
        { ...plain, ring: zx(ring), holes: holes.map(zx), from: y1, to: y0, axes: [2, 0, 1] },
      ];
    }
  }
}

/** A figure's solids, in the order they are painted (above). */
export function figureSolids(f: Figure): Solid[] {
  switch (f.kind) {
    case "bar":
      return [
        {
          ...plain,
          ring: cleanRing(f.section.outline),
          holes: f.section.holes.map(clockwise),
          from: 0,
          to: f.length,
          axes: UPRIGHT,
        },
      ];
    case "shape": {
      const { ring, depth, axes } = shapePrism(f.shape);
      return [{ ...plain, ring, holes: [], from: 0, to: depth, axes, marks: holeMarks(f.shape) }];
    }
    case "turned":
      return turnedSolids(f.slabs);
    case "connector":
      return connectorSolids(f.drawing.shape);
    case "box": {
      const [[x0, y0, z0], [x1, y1, z1]] = f.box;
      const ring: P2[] = [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ];
      return [{ ...plain, ring, holes: [], from: z0, to: z1, axes: UPRIGHT }];
    }
  }
}

/** The figure of a short piece of a bar: its section, as long as it is wide and a quarter more. */
export function barFigure(s: { outline: P2[]; holes: P2[][]; bbox: readonly [P2, P2] }): Figure {
  const [[x0, y0], [x1, y1]] = s.bbox;
  return {
    kind: "bar",
    section: { outline: s.outline, holes: s.holes },
    length: 1.25 * Math.max(x1 - x0, y1 - y0),
  };
}
