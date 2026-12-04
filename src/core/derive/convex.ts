import type { BuiltSection } from "#catalog/link.ts";
import type { Ring } from "../section-properties.ts";
import { TOL } from "../tolerances.ts";
import { add, addScaled, dot, scale, sub, type V3 } from "../vec.ts";
import type { DerivedBar } from "./derive.ts";
import { outlineFaces } from "./outline.ts";
import { localOf } from "./place.ts";
import { convexPieces } from "./polygon.ts";
import type { Box } from "./types.ts";

/**
 * Members as convex bodies, and whether two go into each other. What covers a hole's mouth (X9,
 * `cover.ts`) and what stands in a bracket's way (bc 4, `connectors.ts`) read the same bodies: a
 * bar's closed outline in convex pieces between its two end faces, and a placed part's box.
 */

/** A convex prism of a body: its corners, its edges, its faces and its box in world terms. */
export interface Prism {
  pts: V3[];
  edges: [number, number][];
  /** Each face's corners, round it. One of each parallel pair is enough. */
  faces: number[][];
  lo: V3;
  hi: V3;
  /**
   * Its face normals and edge directions, which `goesInto` works out from the rest when it first
   * needs them, and keeps here. Nothing else sets it. A body was once looked up in a WeakMap
   * instead, and adding to it took as long as working the directions out (measured).
   */
  axes?: Axes;
}

/** A body's face normals and edge directions: what can separate it from another. */
export interface Axes {
  normals: V3[];
  dirs: V3[];
}

/** Where an item stands: its origin and its own axes, in world terms. */
export interface Pose {
  origin: V3;
  x: V3;
  y: V3;
  z: V3;
}

export function boxOf(pts: readonly V3[]): { lo: V3; hi: V3 } {
  const lo: [number, number, number] = [Infinity, Infinity, Infinity];
  const hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const p of pts) {
    for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i] as number, p[i] as number);
      hi[i] = Math.max(hi[i] as number, p[i] as number);
    }
  }
  return { lo, hi };
}

/** A point of a bar's section, local (lx, ly) off its design line, on one of its end planes. */
function onEnd(b: DerivedBar, lx: number, ly: number, e: { point: V3; normal: V3 }): V3 {
  const { A, frame } = b.placed;
  const O = add(A, add(scale(frame.x, lx), scale(frame.y, ly)));
  return addScaled(O, frame.t, dot(sub(e.point, O), e.normal) / dot(frame.t, e.normal));
}

/** What a bar's body is made from: its closed outline, and where that lies off its design line. */
function outlineOf(b: DerivedBar): { section: BuiltSection; ring: Ring; dx: number; dy: number } {
  const { section } = b.placed.item;
  const [dx, dy] = localOf(b.placed, 0, 0);
  return { section, ring: outlineFaces(section).ring, dx, dy };
}

/** A bar's body as convex prisms: its closed outline's convex pieces between its end faces. */
export function barPrisms(b: DerivedBar): Prism[] {
  const { ring, dx, dy } = outlineOf(b);
  return convexPieces(ring).map((piece) => {
    const k = piece.length;
    const pts = [
      ...piece.map(([x, y]) => onEnd(b, x + dx, y + dy, b.ends.a)),
      ...piece.map(([x, y]) => onEnd(b, x + dx, y + dy, b.ends.b)),
    ];
    const edges: [number, number][] = [];
    const faces: number[][] = [piece.map((_, i) => i), piece.map((_, i) => k + i)];
    for (let i = 0; i < k; i++) {
      const j = (i + 1) % k;
      edges.push([i, j], [k + i, k + j], [i, k + i]);
      faces.push([i, j, k + j, k + i]);
    }
    return { pts, edges, faces, ...boxOf(pts) };
  });
}

const extents = new WeakMap<BuiltSection, Box | undefined>();

/**
 * How far a section's closed outline reaches, worked out once per section. Undefined when it has
 * fewer than three points or a value that isn't finite, which no valid catalog can store: from no
 * points at all, it would be a box that nothing is near, and so hide the bar.
 */
function extentsOf(section: BuiltSection, ring: Ring): Box | undefined {
  if (!extents.has(section)) {
    const usable = ring.length >= 3 && ring.every((p) => p.every(Number.isFinite));
    const box = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    for (const [x, y] of usable ? ring : []) {
      box.x0 = Math.min(box.x0, x);
      box.x1 = Math.max(box.x1, x);
      box.y0 = Math.min(box.y0, y);
      box.y1 = Math.max(box.y1, y);
    }
    extents.set(section, usable ? box : undefined);
  }
  return extents.get(section);
}

/**
 * A world box that holds a bar's body, without cutting it into prisms. What is in a bracket's way
 * is looked for among these boxes (bc 4), so one that left part of a body out could hide that bar.
 * One larger than the body is safe: `goesInto` decides.
 *
 * It is made from the outline that `barPrisms` cuts, not from the section's declared box, which an
 * outline can go past: `catalog check` only warns of that, and only above 0.1 mm. No end plane is
 * parallel to its bar (`finish` in ends.ts refuses one), so each coordinate of the point where an
 * end plane cuts the section's (x, y) is a constant plus a multiple of x plus a multiple of y. The
 * points of the outline's extents' four corners therefore enclose those of the whole outline, and
 * `convexPieces` adds no points to it. That holds but for rounding, as the corners and the body
 * are worked out apart: far less than the tol.len by which a body must go into another to count.
 *
 * A section whose outline can't bound a body (`extentsOf`) keeps its declared box.
 */
export function barWorldBox(b: DerivedBar): { lo: V3; hi: V3 } {
  const { section, ring, dx, dy } = outlineOf(b);
  const e = extentsOf(section, ring);
  const { x0, x1, y0, y1 } = e
    ? { x0: e.x0 + dx, x1: e.x1 + dx, y0: e.y0 + dy, y1: e.y1 + dy }
    : b.placed.box;
  // The eight points `onEnd` gives, worked out in place with its sums in its order: placing
  // connectors boxes every member of a derive this way (bc).
  const { A, frame } = b.placed;
  const { x: X, y: Y, t } = frame;
  const lo: [number, number, number] = [Infinity, Infinity, Infinity];
  const hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const { point: P, normal: n } of [b.ends.a, b.ends.b]) {
    const across = t[0] * n[0] + t[1] * n[1] + t[2] * n[2];
    for (const x of [x0, x1]) {
      for (const y of [y0, y1]) {
        const ox = A[0] + (X[0] * x + Y[0] * y);
        const oy = A[1] + (X[1] * x + Y[1] * y);
        const oz = A[2] + (X[2] * x + Y[2] * y);
        const s = ((P[0] - ox) * n[0] + (P[1] - oy) * n[1] + (P[2] - oz) * n[2]) / across;
        const px = ox + t[0] * s;
        const py = oy + t[1] * s;
        const pz = oz + t[2] * s;
        lo[0] = Math.min(lo[0], px);
        lo[1] = Math.min(lo[1], py);
        lo[2] = Math.min(lo[2], pz);
        hi[0] = Math.max(hi[0], px);
        hi[1] = Math.max(hi[1], py);
        hi[2] = Math.max(hi[2], pz);
      }
    }
  }
  return { lo, hi };
}

/**
 * A box's edges and faces, by corner: corner i is at the box's high end along each axis a whose
 * bit (i >> a) & 1 is set. The same for every box, so every box prism shares them; nothing changes
 * a prism's edges or faces once it is made.
 */
const BOX_EDGES: [number, number][] = [];
for (let i = 0; i < 8; i++) {
  for (let a = 0; a < 3; a++) {
    const j = i | (1 << a);
    if (j !== i) BOX_EDGES.push([i, j]);
  }
}
const BOX_FACES = [
  [0, 2, 6, 4],
  [0, 1, 5, 4],
  [0, 1, 3, 2],
];

/**
 * Corner i of a box at a pose, coordinate k: `origin + ((x·cx + y·cy) + z·cz)`, the same sums in
 * the same order as `add` and `scale` would make them.
 */
function corner(pose: Pose, box: readonly [V3, V3], i: number, k: 0 | 1 | 2): number {
  const cx = (box[i & 1] as V3)[0];
  const cy = (box[(i >> 1) & 1] as V3)[1];
  const cz = (box[(i >> 2) & 1] as V3)[2];
  return pose.origin[k] + (pose.x[k] * cx + pose.y[k] * cy + pose.z[k] * cz);
}

/**
 * A box of an item's frame, at its pose. Placing connectors makes three for each place a bracket
 * could take (bc), and most are only ever compared by their world boxes, so its corners are kept
 * only once something asks for them (`pts`): the same numbers either way.
 */
class BoxPrism implements Prism {
  readonly edges = BOX_EDGES;
  readonly faces = BOX_FACES;
  readonly lo: V3;
  readonly hi: V3;
  axes: Axes | undefined = undefined;
  readonly #pose: Pose;
  readonly #box: readonly [V3, V3];
  #pts: V3[] | undefined;

  constructor(pose: Pose, box: readonly [V3, V3]) {
    this.#pose = pose;
    this.#box = box;
    // The same `Math.min` and `Math.max` as `boxOf`, over the same corners.
    const lo: [number, number, number] = [Infinity, Infinity, Infinity];
    const hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < 8; i++) {
      const cx = corner(pose, box, i, 0);
      const cy = corner(pose, box, i, 1);
      const cz = corner(pose, box, i, 2);
      lo[0] = Math.min(lo[0], cx);
      lo[1] = Math.min(lo[1], cy);
      lo[2] = Math.min(lo[2], cz);
      hi[0] = Math.max(hi[0], cx);
      hi[1] = Math.max(hi[1], cy);
      hi[2] = Math.max(hi[2], cz);
    }
    this.lo = lo;
    this.hi = hi;
  }

  get pts(): V3[] {
    if (!this.#pts) {
      const p = this.#pose;
      const b = this.#box;
      const pts: V3[] = [];
      for (let i = 0; i < 8; i++) {
        pts.push([corner(p, b, i, 0), corner(p, b, i, 1), corner(p, b, i, 2)]);
      }
      this.#pts = pts;
    }
    return this.#pts;
  }
}

/** A box of an item's frame, at its pose. */
export function boxPrism(pose: Pose, box: readonly [V3, V3]): Prism {
  return new BoxPrism(pose, box);
}

/** Directions closer than this, as the length of their cross product, are one direction. */
const PARALLEL = 1e-9;

/*
 * The overlap test runs thousands of times in a derive that places connectors (bc), on bodies made
 * for it, so what follows works in plain numbers and makes no vector it doesn't keep. Each sum is
 * the one `add`, `sub`, `scale`, `dot`, `cross` and `norm` make, in the same order, so every
 * direction and every projection is the same number to the last bit.
 */

/**
 * Adds a direction to `out`, once, as a unit vector, whichever way it points: unless it is too
 * short, or parallel to one already there.
 */
function addDirection(out: V3[], vx: number, vy: number, vz: number): void {
  const n = Math.sqrt(vx * vx + vy * vy + vz * vz);
  if (!(n > PARALLEL)) return;
  const s = 1 / n;
  const dx = vx * s;
  const dy = vy * s;
  const dz = vz * s;
  for (const o of out) {
    const cx = o[1] * dz - o[2] * dy;
    const cy = o[2] * dx - o[0] * dz;
    const cz = o[0] * dy - o[1] * dx;
    if (!(Math.sqrt(cx * cx + cy * cy + cz * cz) > PARALLEL)) return;
  }
  out.push([dx, dy, dz]);
}

function axesOf(p: Prism): Axes {
  let a = p.axes;
  if (!a) {
    const { pts } = p;
    const normals: V3[] = [];
    for (const face of p.faces) {
      // Newell's method: a face's normal from all its corners, so three in a line don't matter.
      const f = pts[face[0] as number] as V3;
      let nx = 0;
      let ny = 0;
      let nz = 0;
      for (let k = 0; k < face.length; k++) {
        const P = pts[face[k] as number] as V3;
        const Q = pts[face[(k + 1) % face.length] as number] as V3;
        const ux = P[0] - f[0];
        const uy = P[1] - f[1];
        const uz = P[2] - f[2];
        const vx = Q[0] - f[0];
        const vy = Q[1] - f[1];
        const vz = Q[2] - f[2];
        nx = nx + (uy * vz - uz * vy);
        ny = ny + (uz * vx - ux * vz);
        nz = nz + (ux * vy - uy * vx);
      }
      addDirection(normals, nx, ny, nz);
    }
    const dirs: V3[] = [];
    const { edges } = p;
    for (let e = 0; e < edges.length; e++) {
      const [i, j] = edges[e] as [number, number];
      const P = pts[i] as V3;
      const Q = pts[j] as V3;
      addDirection(dirs, Q[0] - P[0], Q[1] - P[1], Q[2] - P[2]);
    }
    a = { normals, dirs };
    p.axes = a;
  }
  return a;
}

/** Whether one direction, (nx, ny, nz), shows that moving a body by tol.len or less would part them. */
function parts(a: Prism, b: Prism, nx: number, ny: number, nz: number): boolean {
  let a0 = Infinity;
  let a1 = -Infinity;
  for (const p of a.pts) {
    const h = p[0] * nx + p[1] * ny + p[2] * nz;
    if (h < a0) a0 = h;
    if (h > a1) a1 = h;
  }
  let b0 = Infinity;
  let b1 = -Infinity;
  for (const p of b.pts) {
    const h = p[0] * nx + p[1] * ny + p[2] * nz;
    if (h < b0) b0 = h;
    if (h > b1) b1 = h;
  }
  // How far one would move to clear the other, not the length they share: a sheet thinner than
  // tol.len, well inside a body, still goes into it.
  return Math.min(a1 - b0, b1 - a0) <= TOL.len;
}

/**
 * Whether two convex bodies go into each other by more than tol.len (the separating-axis theorem):
 * along every face normal of either, and every cross product of an edge of each, one would have to
 * move more than that to clear the other. Touching is not going in. Any direction that shows they
 * part is enough, so their world boxes are compared first, and edges that are nearly parallel are
 * passed over: their faces' normals already show what they could.
 */
export function goesInto(a: Prism, b: Prism): boolean {
  for (let i = 0; i < 3; i++) {
    const into = Math.min(
      (a.hi[i] as number) - (b.lo[i] as number),
      (b.hi[i] as number) - (a.lo[i] as number),
    );
    if (into <= TOL.len) return false;
  }
  const A = axesOf(a);
  const B = axesOf(b);
  for (const n of A.normals) if (parts(a, b, n[0], n[1], n[2])) return false;
  for (const n of B.normals) if (parts(a, b, n[0], n[1], n[2])) return false;
  for (const u of A.dirs) {
    for (const v of B.dirs) {
      const cx = u[1] * v[2] - u[2] * v[1];
      const cy = u[2] * v[0] - u[0] * v[2];
      const cz = u[0] * v[1] - u[1] * v[0];
      const length = Math.sqrt(cx * cx + cy * cy + cz * cz);
      if (!(length > PARALLEL)) continue;
      const s = 1 / length;
      if (parts(a, b, cx * s, cy * s, cz * s)) return false;
    }
  }
  return true;
}
