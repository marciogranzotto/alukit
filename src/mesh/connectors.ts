import { ShapeUtils, Vector2 } from "three";
import {
  ARC_CHORDS,
  type ConnectorDrill,
  type ConnectorShape,
  pinHead,
} from "#core/connector-shape.ts";
import { area2, type P2 } from "#core/derive/polygon.ts";
import { cosDeg, sinDeg } from "#core/trig.ts";
import { joinMeshes, type MeshData } from "./data.ts";
import { HOLE_SEGMENTS, prismMesh } from "./items.ts";
import type { V3 } from "./model.ts";

/**
 * A connector's triangles and edges, in its shape's own frame (`ConnectorShape`), for the viewer
 * and the GLB alike (docs/notes/butt-connectors-3d-plan.md §4, "bc"). They are made from its shape
 * alone (`src/core/connector-shape.ts`), never from a joint, a derived model or a bar. Nothing here
 * renders. The same shape always gives the same bytes.
 *
 * - An angle, and a box as a plain rectangle, is a profile in the x–z plane, swept along y
 *   (`prismMesh`). Either winding of its rings makes the same solid.
 * - A pin is turned about z in 32 flat sides: its head (`pinHead`) and the neck it is given. The
 *   mesh closes a known neck's end with a face, so it is a solid. `connectorEdges` gives that end
 *   as its `open` ring, which says that the neck is not known beyond it.
 *
 * This file reaches three.js's triangulator through `items.ts`, so nothing the core or the catalog
 * reaches may import it, `display.ts` above all (§10; `src/core/conventions.test.ts`).
 */

/** How far two faces must turn from each other to show an edge between them: a bar's (`bars.ts`). */
const SHARP_COS = cosDeg(30);

/** Sides of a pin's circles: 11.25° each, so they draw smooth, and each axis has a corner. */
const SIDES = 32;

/** Each side's direction, the first at +x. */
const AROUND: readonly P2[] = Array.from({ length: SIDES }, (_, i) => {
  const deg = (360 * i) / SIDES;
  return [cosDeg(deg), sinDeg(deg)];
});

/**
 * Corners of a mount hole cut through an angle's leg (`ConnectorDrill`): a regular polygon with a
 * corner on each axis, as a hole's marker on a plate has (`HOLE_SEGMENTS`).
 */
export const HOLE_SIDES = HOLE_SEGMENTS;

/**
 * Triangles in the shape's own frame (`ConnectorShape`), wound counter-clockwise seen from outside,
 * an angle's openings cut through its ends and walled inside. `neck` is how much of a pin's neck to
 * make, in mm, none by default; any other shape ignores it. `drilled` cuts an angle's mount holes
 * through its legs (`ConnectorDrill`): the view draws them only close up, where they show, so that
 * many brackets seen from afar cost what they did (`ConnectorLayer`), and the GLB always.
 */
export function connectorMesh(shape: ConnectorShape, neck = 0, drilled = false): MeshData {
  if (shape.kind === "pin") return turned(pinBands(shape, neck));
  const { ring, holes, y0, y1 } = profileOf(shape);
  const cuts = drilled && shape.kind === "angle" ? drillCuts(shape, [ring, ...holes]) : [];
  // z, x and y are the prism's u, v and w: z × x = y. Naming z before x turns the rings the other
  // way, so each is read backwards, and edge j of a ring of n is the prism's edge n − 2 − j.
  const zx = (r: readonly P2[]) => r.map(([x, z]) => [z, x] as P2).reverse();
  const rings = [ring, ...holes];
  const skipped = new Set(
    cuts.map((c) => {
      const n = (rings[c.ring] as readonly P2[]).length;
      return `${c.ring} ${(n - 2 - c.edge + n) % n}`;
    }),
  );
  const prism = prismMesh({
    ring: zx(ring),
    holes: holes.map(zx),
    from: y0,
    to: y1,
    axes: [2, 0, 1],
    skip: (k, i) => skipped.has(`${k} ${i}`),
  });
  if (cuts.length === 0 || shape.kind !== "angle") return prism;
  return joinMeshes([prism, ...drilledFaces(rings, cuts, y0, y1), drillWalls(shape.drills)]);
}

/**
 * Sharp edges as pairs of end points (x, y, z each) in the shape's own frame (`ConnectorShape`), an
 * angle's openings included. `open` is the ring where a pin's known neck stops: an edge, never a
 * face. It is pairs of end points too, and closed: its last pair ends at its first point. It is
 * there only when some neck is, and is not among `edges`. `rims` are an angle's mount holes at both
 * faces of their legs, apart, as they show only on the drilled mesh (`connectorMesh`); there only
 * when it has some.
 */
export function connectorEdges(
  shape: ConnectorShape,
  neck = 0,
): { edges: Float32Array; open?: Float32Array; rims?: Float32Array } {
  const out: number[] = [];
  if (shape.kind === "pin") {
    const bands = pinBands(shape, neck);
    for (const [i, band] of bands.entries()) {
      const next = bands[i + 1];
      if (!next) continue;
      const [a, b] = [band.normals[1], next.normals[0]];
      // With a neck, its first band is its end face, whose rim is `open`.
      if (neck > 0 && i === 0) continue;
      if (a[0] * b[0] + a[1] * b[1] < SHARP_COS) circle(out, band.to);
    }
    if (!(neck > 0)) return { edges: Float32Array.from(out) };
    const open: number[] = [];
    circle(open, [shape.neck_d / 2, neck]);
    return { edges: Float32Array.from(out), open: Float32Array.from(open) };
  }
  const { ring, holes, y0, y1 } = profileOf(shape);
  for (const r of [ring, ...holes]) {
    const n = r.length;
    for (const [i, p] of r.entries()) {
      const q = r[(i + 1) % n] as P2;
      for (const y of [y0, y1]) out.push(p[0], y, p[1], q[0], y, q[1]);
      if (turnCos(r[(i + n - 1) % n] as P2, p, q) < SHARP_COS) {
        out.push(p[0], y0, p[1], p[0], y1, p[1]);
      }
    }
  }
  const edges = Float32Array.from(out);
  return shape.kind === "angle" && shape.drills.length > 0
    ? { edges, rims: drillRims(shape.drills) }
    : { edges };
}

// Mount holes.

type Angle = Extract<ConnectorShape, { kind: "angle" }>;

/** Each corner of a hole's polygon, the first at +x of its own plane's along-axis. */
const HOLE_AROUND: readonly P2[] = Array.from({ length: HOLE_SIDES }, (_, i) => {
  const deg = (360 * i) / HOLE_SIDES;
  return [cosDeg(deg), sinDeg(deg)];
});

/**
 * Corner `i` of a drill's polygon on the plane at `plane` along its axis: x, y, z. Every face and
 * wall takes its corners from here, so they meet at the same 32-bit points.
 */
function drillPoint(d: ConnectorDrill, plane: number, i: number): V3 {
  const [c, s] = HOLE_AROUND[i % HOLE_SIDES] as P2;
  const r = d.d / 2;
  const across = d.at + r * c;
  const y = d.y + r * s;
  return d.axis === "z" ? [across, y, plane] : [plane, y, across];
}

/** A side of the profile that a drill passes: its ring (0 the outline) and edge, and the drill. */
interface Cut {
  ring: number;
  edge: number;
  drill: ConnectorDrill;
}

/**
 * The sides each drill passes, at its mounting face and at its leg's inner face: the one edge of a
 * ring that lies on that plane and holds the hole across it (the catalog check's rule,
 * `connector-shape.ts`). One that finds none, or two, breaks the shape's contract.
 */
function drillCuts(shape: Angle, rings: readonly (readonly P2[])[]): Cut[] {
  const out: Cut[] = [];
  for (const drill of shape.drills) {
    // In a profile's [x, z]: the plane fixes z for a hole along z, x for one along x.
    const k = drill.axis === "z" ? 1 : 0;
    const o = drill.axis === "z" ? 0 : 1;
    const r = drill.d / 2;
    for (const plane of [drill.from, drill.to]) {
      const found: Cut[] = [];
      for (const [ring, points] of rings.entries()) {
        for (const [edge, p] of points.entries()) {
          const q = points[(edge + 1) % points.length] as P2;
          if (p[k] !== plane || q[k] !== plane) continue;
          const [lo, hi] = p[o] < q[o] ? [p[o], q[o]] : [q[o], p[o]];
          if (drill.at - r >= lo && drill.at + r <= hi) found.push({ ring, edge, drill });
        }
      }
      if (found.length !== 1) {
        throw new Error(`a hole at ${drill.at} meets ${found.length} sides at ${plane}`);
      }
      out.push(found[0] as Cut);
    }
  }
  return out;
}

/** Pushes a triangle wound to face `toward`. */
function facing(out: number[], positions: readonly number[], t: readonly number[], toward: V3) {
  const [a, b, c] = t as [number, number, number];
  const p = (i: number): V3 => [
    positions[3 * i] as number,
    positions[3 * i + 1] as number,
    positions[3 * i + 2] as number,
  ];
  const [pa, pb, pc] = [p(a), p(b), p(c)];
  const u = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
  const v = [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]];
  const n = [
    (u[1] as number) * (v[2] as number) - (u[2] as number) * (v[1] as number),
    (u[2] as number) * (v[0] as number) - (u[0] as number) * (v[2] as number),
    (u[0] as number) * (v[1] as number) - (u[1] as number) * (v[0] as number),
  ];
  const ok =
    (n[0] as number) * toward[0] + (n[1] as number) * toward[1] + (n[2] as number) * toward[2];
  if (ok >= 0) out.push(a, b, c);
  else out.push(a, c, b);
}

/**
 * The sides the drills pass, each a rectangle across the width with its holes cut out: earcut's
 * triangles (three's `ShapeUtils`, as `prismMesh` uses), flat, facing out of the solid. A ring
 * runs counter-clockwise, an opening clockwise, so (dz, −dx) along an edge points out of either.
 */
function drilledFaces(
  rings: readonly (readonly P2[])[],
  cuts: readonly Cut[],
  y0: number,
  y1: number,
): MeshData[] {
  const sides = new Map<string, Cut[]>();
  for (const c of cuts) {
    const key = `${c.ring} ${c.edge}`;
    sides.set(key, [...(sides.get(key) ?? []), c]);
  }
  const out: MeshData[] = [];
  for (const group of sides.values()) {
    const { ring, edge } = group[0] as Cut;
    const points = rings[ring] as readonly P2[];
    const P = points[edge] as P2;
    const Q = points[(edge + 1) % points.length] as P2;
    const L = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
    const dir: P2 = [(Q[0] - P[0]) / L, (Q[1] - P[1]) / L];
    const normal: V3 = [dir[1], 0, -dir[0]];
    const plane = (c: Cut) => (c.drill.axis === "z" ? P[1] : P[0]);
    // The rectangle's corners, then each hole's, as earcut numbers them; and where each is on the
    // side, along it from P and across it in y.
    const corners: V3[] = [
      [P[0], y0, P[1]],
      [Q[0], y0, Q[1]],
      [Q[0], y1, Q[1]],
      [P[0], y1, P[1]],
    ];
    const holes = group.map((c) =>
      Array.from({ length: HOLE_SIDES }, (_, i) => drillPoint(c.drill, plane(c), i)),
    );
    const flat = (v: V3) => new Vector2((v[0] - P[0]) * dir[0] + (v[2] - P[1]) * dir[1], v[1]);
    const triangles = ShapeUtils.triangulateShape(
      corners.map(flat),
      holes.map((h) => h.map(flat)),
    );
    const positions = [...corners, ...holes.flat()].flat();
    const indices: number[] = [];
    for (const t of triangles) facing(indices, positions, t, normal);
    out.push({
      positions: Float32Array.from(positions),
      normals: Float32Array.from(Array.from({ length: positions.length / 3 }, () => normal).flat()),
      indices: Uint32Array.from(indices),
    });
  }
  return out;
}

/** Each drill's wall: a quad between its two faces for each side of its polygon, facing its axis. */
function drillWalls(drills: readonly ConnectorDrill[]): MeshData {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (const d of drills) {
    const base = positions.length / 3;
    for (let i = 0; i < HOLE_SIDES; i++) {
      const [c, s] = HOLE_AROUND[i] as P2;
      const inward: V3 = d.axis === "z" ? [-c, -s, 0] : [0, -s, -c];
      for (const plane of [d.from, d.to]) {
        positions.push(...drillPoint(d, plane, i));
        normals.push(...inward);
      }
    }
    for (let i = 0; i < HOLE_SIDES; i++) {
      const [a0, a1] = [base + 2 * i, base + 2 * i + 1];
      const j = (i + 1) % HOLE_SIDES;
      const [b0, b1] = [base + 2 * j, base + 2 * j + 1];
      // Toward the axis from the middle of this side.
      const deg = (360 * (i + 0.5)) / HOLE_SIDES;
      const [hc, hs] = [cosDeg(deg), sinDeg(deg)];
      const toward: V3 = d.axis === "z" ? [-hc, -hs, 0] : [0, -hs, -hc];
      facing(indices, positions, [a0, b0, b1], toward);
      facing(indices, positions, [a0, b1, a1], toward);
    }
  }
  return {
    positions: Float32Array.from(positions),
    normals: Float32Array.from(normals),
    indices: Uint32Array.from(indices),
  };
}

/** Each drill's polygon at both its faces, as pairs of end points: `connectorEdges`'s `rims`. */
function drillRims(drills: readonly ConnectorDrill[]): Float32Array {
  const out: number[] = [];
  for (const d of drills) {
    for (const plane of [d.from, d.to]) {
      for (let i = 0; i < HOLE_SIDES; i++) {
        out.push(...drillPoint(d, plane, i), ...drillPoint(d, plane, i + 1));
      }
    }
  }
  return Float32Array.from(out);
}

// Profiles swept along y.

interface Profile {
  ring: readonly P2[];
  holes: readonly (readonly P2[])[];
  y0: number;
  y1: number;
}

/** An angle's or a box's profile, its outline counter-clockwise and its openings clockwise. */
function profileOf(shape: Exclude<ConnectorShape, { kind: "pin" }>): Profile {
  if (shape.kind === "box") {
    const [[x0, y0, z0], [x1, y1, z1]] = shape.box;
    const ring: P2[] = [
      [x0, z0],
      [x1, z0],
      [x1, z1],
      [x0, z1],
    ];
    return { ring, holes: [], y0, y1 };
  }
  const wound = (r: readonly P2[], sign: 1 | -1) => (area2(r) * sign < 0 ? [...r].reverse() : r);
  return {
    ring: wound(shape.ring, 1),
    holes: shape.holes.map((h) => wound(h, -1)),
    y0: shape.y0,
    y1: shape.y1,
  };
}

/** The cosine of how far a ring turns at `p`. */
function turnCos(before: P2, p: P2, after: P2): number {
  const [ax, az] = [p[0] - before[0], p[1] - before[1]];
  const [bx, bz] = [after[0] - p[0], after[1] - p[1]];
  return (ax * bx + az * bz) / Math.sqrt((ax * ax + az * az) * (bx * bx + bz * bz));
}

// Pins.

type PinShape = Extract<ConnectorShape, { kind: "pin" }>;

/**
 * One straight step of half a pin's outline, turned about z: from one `[radius, z]` point to the
 * next, with the outward normal at each, also `[radial, z]`.
 */
interface Band {
  from: P2;
  to: P2;
  normals: readonly [P2, P2];
}

/**
 * A pin's bands, from the middle of its neck's end, or of its bearing face when it has no neck,
 * round the outside to the middle of its top. A dome's normals are its sphere's, so it shades
 * round. Every other band is flat along its outline.
 */
function pinBands(shape: PinShape, neck: number): Band[] {
  const head = pinHead(shape);
  const r = shape.neck_d / 2;
  const under: P2[] =
    neck > 0
      ? [
          [0, neck],
          [r, neck],
          [r, 0],
        ]
      : [[0, 0]];
  const points = [...under, ...head];
  // A dome is the head's last chords. A flat head has too few steps to be one.
  const flat = head.length > ARC_CHORDS ? points.length - 1 - ARC_CHORDS : points.length;
  const rf = shape.dome_r ?? 0;
  const sphere = ([x, z]: P2): P2 => [x / rf, (z - (rf - shape.head_h)) / rf];
  return points.slice(1).map((to, i) => {
    const from = points[i] as P2;
    if (i >= flat) return { from, to, normals: [sphere(from), sphere(to)] };
    const [dr, dz] = [to[0] - from[0], to[1] - from[1]];
    const l = Math.sqrt(dr * dr + dz * dz);
    const n: P2 = [0 - dz / l, dr / l];
    return { from, to, normals: [n, n] };
  });
}

const around = ([r, z]: P2, i: number): V3 => {
  const [x, y] = AROUND[i % SIDES] as P2;
  return [r * x, r * y, z];
};

/** The bands turned about z. A band that starts or ends on the axis has one point there. */
function turned(bands: readonly Band[]): MeshData {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  /** A circle's corners, or the one point on the axis: how to find the i-th one's index. */
  const corners = (p: P2, n: P2): ((i: number) => number) => {
    const base = positions.length / 3;
    const count = p[0] === 0 ? 1 : SIDES;
    for (let i = 0; i < count; i++) {
      positions.push(...around(p, i));
      // On the axis, a normal's radial part is 0.
      normals.push(...around(n, i));
    }
    return (i) => base + (i % count);
  };
  for (const {
    from,
    to,
    normals: [n0, n1],
  } of bands) {
    const a = corners(from, n0);
    const b = corners(to, n1);
    for (let i = 0; i < SIDES; i++) {
      if (to[0] !== 0) indices.push(a(i), b(i), b(i + 1));
      if (from[0] !== 0) indices.push(a(i), b(i + 1), a(i + 1));
    }
  }
  return {
    positions: Float32Array.from(positions),
    normals: Float32Array.from(normals),
    indices: Uint32Array.from(indices),
  };
}

/** A circle about z through a `[radius, z]` point: pairs of end points, back to the first. */
function circle(out: number[], p: P2): void {
  for (let i = 0; i < SIDES; i++) out.push(...around(p, i), ...around(p, i + 1));
}
