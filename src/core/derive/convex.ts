import type { BuiltSection } from "#catalog/link.ts";
import type { Ring } from "../section-properties.ts";
import { TOL } from "../tolerances.ts";
import { add, addScaled, cross, dot, norm, scale, sub, type V3 } from "../vec.ts";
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
  return boxOf(
    [b.ends.a, b.ends.b].flatMap((e) =>
      [x0, x1].flatMap((x) => [y0, y1].map((y) => onEnd(b, x, y, e))),
    ),
  );
}

/** A box of an item's frame, at its pose. */
export function boxPrism(pose: Pose, box: readonly [V3, V3]): Prism {
  const pts: V3[] = [];
  for (let i = 0; i < 8; i++) {
    const c = [0, 1, 2].map((a) => (box[(i >> a) & 1] as V3)[a] as number);
    pts.push(
      add(
        pose.origin,
        add(
          add(scale(pose.x, c[0] as number), scale(pose.y, c[1] as number)),
          scale(pose.z, c[2] as number),
        ),
      ),
    );
  }
  const edges: [number, number][] = [];
  for (let i = 0; i < 8; i++) {
    for (let a = 0; a < 3; a++) {
      const j = i | (1 << a);
      if (j !== i) edges.push([i, j]);
    }
  }
  const faces = [
    [0, 2, 6, 4],
    [0, 1, 5, 4],
    [0, 1, 3, 2],
  ];
  return { pts, edges, faces, ...boxOf(pts) };
}

/** Directions closer than this, as the length of their cross product, are one direction. */
const PARALLEL = 1e-9;

/** Each direction once, as a unit vector, whichever way it points. One too short is left out. */
function directions(vs: readonly V3[]): V3[] {
  const out: V3[] = [];
  for (const v of vs) {
    const n = norm(v);
    if (!(n > PARALLEL)) continue;
    const d = scale(v, 1 / n);
    if (out.every((o) => norm(cross(o, d)) > PARALLEL)) out.push(d);
  }
  return out;
}

/** A body's face normals and edge directions: what can separate it from another. */
interface Axes {
  normals: V3[];
  dirs: V3[];
}

const axes = new WeakMap<Prism, Axes>();

function axesOf(p: Prism): Axes {
  let a = axes.get(p);
  if (!a) {
    // Newell's method: a face's normal from all its corners, so three in a line don't matter.
    const normal = (face: readonly number[]) =>
      face.reduce<V3>(
        (n, i, k) => {
          const u = sub(p.pts[i] as V3, p.pts[face[0] as number] as V3);
          const v = sub(
            p.pts[face[(k + 1) % face.length] as number] as V3,
            p.pts[face[0] as number] as V3,
          );
          return add(n, cross(u, v));
        },
        [0, 0, 0],
      );
    a = {
      normals: directions(p.faces.map(normal)),
      dirs: directions(p.edges.map(([i, j]) => sub(p.pts[j] as V3, p.pts[i] as V3))),
    };
    axes.set(p, a);
  }
  return a;
}

/** Whether one direction shows that moving a body by tol.len or less would part them. */
function parts(a: Prism, b: Prism, n: V3): boolean {
  let a0 = Infinity;
  let a1 = -Infinity;
  for (const p of a.pts) {
    const h = dot(p, n);
    if (h < a0) a0 = h;
    if (h > a1) a1 = h;
  }
  let b0 = Infinity;
  let b1 = -Infinity;
  for (const p of b.pts) {
    const h = dot(p, n);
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
  for (const n of A.normals) if (parts(a, b, n)) return false;
  for (const n of B.normals) if (parts(a, b, n)) return false;
  for (const u of A.dirs) {
    for (const v of B.dirs) {
      const c = cross(u, v);
      const length = norm(c);
      if (length > PARALLEL && parts(a, b, scale(c, 1 / length))) return false;
    }
  }
  return true;
}
