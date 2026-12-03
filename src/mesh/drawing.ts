import { cosDeg, sinDeg } from "#core/trig.ts";
import { cross, dot, unit } from "#core/vec.ts";
import { type Figure, figureSolids, type Mark, type Solid } from "./figure.ts";
import type { V3 } from "./model.ts";
import type { P2 } from "./outline.ts";

/**
 * A figure (`figure.ts`) as a shaded drawing for an SVG: a parallel projection, the faces turned
 * to the eye painted back to front, each in one of a few tones by how it faces the light, with
 * its sharp edges and silhouette as lines (design §8; notes/catalog-pictures.md, "cp"). No WebGL,
 * so no context, no shader program and nothing shared with the 3D view. It is arithmetic alone,
 * rounded to a hundredth of the drawing's hundred units, so one figure always gives one drawing;
 * the tones are the stylesheet's, so it follows the theme.
 *
 * **Hidden faces.** Between solids the order is the figure's. Within one, a prism, the near end
 * is in front of every wall, and which of two walls is in front is the same question in its
 * plane: of two segments on one line of sight, the nearer. Segments that do not cross can always
 * be put in such an order, so the walls are sorted by it pair by pair (a topological sort).
 * Sorting by a face's middle instead, as painters often do, is wrong for a slot's lips and the
 * walls behind them. `figure.test.ts` checks the order against ray casting.
 */

/** Where a figure is seen from: unit vectors toward the eye, and to the drawing's right and top. */
export interface View {
  toward: V3;
  right: V3;
  up: V3;
}

/** A face as painted: its rings (even-odd) in the figure's frame, and the lines drawn on it. */
export interface Face3 {
  rings: V3[][];
  normal: V3;
  /** A hole's mouth, or a socket. */
  mark: boolean;
  lines: (readonly [V3, V3])[];
  /**
   * Its smooth edges with faces painted after it. Two fills that meet along an edge let what is
   * behind show through as a hairline, so each such edge is first drawn in this face's tone and
   * the later face covers its half. Nothing else is widened, so no line is painted over.
   */
  seams: (readonly [V3, V3])[];
}

/** The tones faces are drawn in, 0 the darkest. */
export const TONES = 6;

export interface DrawingPath {
  d: string;
  /** A face's tone, a mark, or lines. */
  tone: number | "hole" | "edge";
  /** Lines in a face's tone: its seams. */
  seam?: true;
}

/** Paths in paint order, in a square from 0 to 100, y down. */
export interface Drawing {
  paths: DrawingPath[];
}

/** An edge is drawn where its faces turn by more than this, as in the 3D view (`bars.ts`). */
const EDGE_COS = cosDeg(30);
const EPS = 1e-9;
/** Kept clear around the figure, in the drawing's hundred units. */
const MARGIN = 5;

/** The view along `toward`, with `up` as near the top as it can be, then turned by `roll`. */
function look(toward: V3, up: V3, roll = 0): View {
  const t = unit(toward) as V3;
  const r0 = unit(cross(up, t)) as V3;
  const u0 = cross(t, r0);
  const c = cosDeg(roll);
  const s = sinDeg(roll);
  const turn = (a: V3, b: V3, x: number, y: number): V3 => [
    a[0] * x + b[0] * y,
    a[1] * x + b[1] * y,
    a[2] * x + b[2] * y,
  ];
  return { toward: t, right: turn(r0, u0, c, s), up: turn(r0, u0, -s, c) };
}

/** Each kind of figure's view: what tells it apart is turned to the eye. */
export function viewOf(f: Figure): View {
  switch (f.kind) {
    case "bar": // the section first, then a little of its length
      return look([0.46, 0.4, 0.8], [0, 1, 0]);
    case "shape": // a bent angle from inside its legs, a plate from above
      return f.shape.kind === "bent-angle"
        ? look([0.62, 0.58, 0.53], [0, 0, 1])
        : look([0.35, -0.6, 0.72], [0, 0, 1]);
    case "turned": {
      // A long one lies across the square, its head to the upper right; a short one is seen
      // from above.
      const tall =
        Math.max(...f.slabs.map((s) => s.z[1])) - Math.min(...f.slabs.map((s) => s.z[0]));
      const wide = Math.max(...f.slabs.map((s) => s.across));
      return tall > wide
        ? look([0.3, -0.8, 0.52], [0, 0, 1], 45)
        : look([0.3, -0.7, 0.65], [0, 0, 1]);
    }
    case "connector":
      return connectorView(f.drawing.shape);
    case "box":
      return look([0.5, -0.66, 0.56], [0, 0, 1]);
  }
}

function connectorView(shape: Extract<Figure, { kind: "connector" }>["drawing"]["shape"]): View {
  switch (shape.kind) {
    case "angle": // its end, with its openings, and the inside of its legs
      return look([0.45, -0.75, 0.48], [0, 0, 1]);
    case "pin": // its head's top, at -z: its bearing face would look like the pin's real end
      return look([0.3, -0.7, -0.65], [0, 0, -1]);
    case "box":
      return viewOf(shape);
  }
}

/** A wall of a prism that faces the eye, as a segment of its ring. */
interface Wall {
  a: P2;
  b: P2;
  normal: V3;
  face: Face3;
}

/** The walls from the farthest to the nearest, along the sight line (pu, pv) in their plane. */
function backToFront(walls: readonly Wall[], pu: number, pv: number): Wall[] {
  const l = Math.hypot(pu, pv);
  if (l < EPS || walls.length < 2) return [...walls];
  const across = (p: P2) => (p[0] * pv - p[1] * pu) / l;
  const near = (p: P2) => (p[0] * pu + p[1] * pv) / l;
  const spans = walls.map(({ a, b }) => {
    const [p, q] = across(a) <= across(b) ? [a, b] : [b, a];
    return { x0: across(p), x1: across(q), y0: near(p), y1: near(q) };
  });
  type Span = (typeof spans)[number];
  const at = (s: Span, x: number) => s.y0 + ((s.y1 - s.y0) * (x - s.x0)) / (s.x1 - s.x0);
  const before: Set<number>[] = walls.map(() => new Set());
  const waits = walls.map(() => 0);
  const behind = (i: number, j: number) => {
    before[i]?.add(j);
    waits[j] = (waits[j] as number) + 1;
  };
  for (let i = 0; i < spans.length; i++) {
    for (let j = i + 1; j < spans.length; j++) {
      const [s, t] = [spans[i] as Span, spans[j] as Span];
      const lo = Math.max(s.x0, t.x0);
      const hi = Math.min(s.x1, t.x1);
      if (hi - lo <= EPS) continue;
      const d = at(s, (lo + hi) / 2) - at(t, (lo + hi) / 2);
      if (d < -EPS) behind(i, j);
      else if (d > EPS) behind(j, i);
    }
  }
  // Of the walls that nothing still to be painted is behind, the farthest, by its nearer end. The
  // others do not hide it, but a line is wider than its edge: one on a wall beside them, painted
  // after them, would spill onto them, as a slot's inner lines did onto the corner in front.
  const nearest = spans.map((s) => Math.max(s.y0, s.y1));
  const out: Wall[] = [];
  const left = new Set(walls.keys());
  while (left.size > 0) {
    let next: number | undefined;
    for (const i of left) {
      if (waits[i] !== 0) continue;
      if (next === undefined || (nearest[i] as number) < (nearest[next] as number)) next = i;
    }
    // Only walls that cross could leave none; the rings of a figure do not cross themselves.
    const i = next ?? (left.values().next().value as number);
    left.delete(i);
    out.push(walls[i] as Wall);
    for (const j of before[i] ?? []) waits[j] = (waits[j] as number) - 1;
  }
  return out;
}

/** A solid's faces turned to the eye, the farthest first, its marks on the faces they lie on. */
function solidFaces(s: Solid, { toward }: View): Face3[] {
  const [U, V, W] = s.axes;
  const point = (u: number, v: number, w: number): V3 => {
    const p: [number, number, number] = [0, 0, 0];
    p[U] = u;
    p[V] = v;
    p[W] = w;
    return p;
  };
  const height = s.to - s.from;
  const foot = (p: P2) => point(p[0], p[1], s.from);
  const top = (p: P2) => point(p[0] * s.taper, p[1] * s.taper, s.to);

  const walls: Wall[] = [];
  const creases: { p: P2; on: (Wall | undefined)[] }[] = [];
  for (const ring of [s.ring, ...s.holes]) {
    const n = ring.length;
    const sides = ring.map((a, i) => {
      const b = ring[(i + 1) % n] as P2;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const nu = (b[1] - a[1]) / len;
      const nv = -(b[0] - a[0]) / len;
      // A wall that leans in as it rises faces up by as much.
      const lean = ((nu * a[0] + nv * a[1]) * (1 - s.taper)) / height;
      const normal = unit(point(nu, nv, lean)) as V3;
      if (dot(normal, toward) <= EPS) return { normal, wall: undefined };
      const face: Face3 = {
        // Where the ring narrows to a point, a wall has one corner there.
        rings: [s.taper === 0 ? [foot(a), foot(b), top(a)] : [foot(a), foot(b), top(b), top(a)]],
        normal,
        mark: false,
        lines: s.foot ? [[foot(a), foot(b)]] : [],
        seams: [],
      };
      const wall: Wall = { a, b, normal, face };
      walls.push(wall);
      return { normal, wall };
    });
    ring.forEach((p, i) => {
      const prev = sides[(i - 1 + n) % n] as (typeof sides)[number];
      const next = sides[i] as (typeof sides)[number];
      // A sharp edge, or one where the surface turns away from the eye.
      const sharp = dot(prev.normal, next.normal) < EDGE_COS;
      if ((prev.wall && next.wall && sharp) || !prev.wall !== !next.wall) {
        creases.push({ p, on: [prev.wall, next.wall] });
      }
    });
  }

  const order = backToFront(walls, toward[U], toward[V]);
  const rank = new Map(order.map((w, i) => [w, i]));
  for (const { p, on } of creases) {
    // On the later of its walls, so the other does not paint over it.
    const last = on
      .filter((w): w is Wall => w !== undefined)
      .sort((x, y) => (rank.get(y) as number) - (rank.get(x) as number))[0];
    last?.face.lines.push([foot(p), top(p)]);
  }
  const faces = order.map((w) => w.face);

  if (s.cap && Math.abs(toward[W]) > EPS) {
    const end = toward[W] * height > 0 ? top : foot;
    const rings = [s.ring, ...s.holes].map((r) => r.map(end));
    const lines = rings.flatMap((r) => r.map((p, i) => [p, r[(i + 1) % r.length] as V3] as const));
    const normal = point(0, 0, Math.sign(toward[W]));
    faces.push({ rings, normal, mark: false, lines, seams: [] });
  }

  for (const m of s.marks) {
    const host = faces.find((f) => !f.mark && liesOn(m, f));
    if (!host) continue;
    const ring = m.ring.map((p, i) => [p, m.ring[(i + 1) % m.ring.length] as V3] as const);
    if (!m.fill) host.lines.push(...ring);
    else
      faces.splice(lastOn(faces, host) + 1, 0, {
        rings: [m.ring],
        normal: m.normal,
        mark: true,
        lines: ring,
        seams: [],
      });
  }
  return faces;
}

/** Whether a mark lies in a face's plane, on the side the face shows. */
function liesOn(m: Mark, f: Face3): boolean {
  const p = f.rings[0]?.[0] as V3;
  const off = dot(f.normal, m.centre) - dot(f.normal, p);
  return dot(f.normal, m.normal) > 1 - EPS && Math.abs(off) < 1e-6;
}

/** The index of the last thing painted on a face: itself, or the last mark after it. */
function lastOn(faces: readonly Face3[], host: Face3): number {
  let i = faces.indexOf(host);
  while (faces[i + 1]?.mark) i++;
  return i;
}

/** An edge, whichever way along it, to a millionth of a millimetre. */
function edgeKey(a: V3, b: V3): string {
  const k = (p: V3) => p.map((x) => Math.round(x * 1e6)).join();
  const [ka, kb] = [k(a), k(b)];
  return ka < kb ? `${ka} ${kb}` : `${kb} ${ka}`;
}

/**
 * Draws the rest of a connector's outline: each edge that only one drawn face has, where the
 * surface turns away from the eye. Between two of a steep dome's smooth layers nothing else draws
 * it, and a gap would look like a dash, which says that something is not known. A connector's
 * layers meet along one ring. In other figures, one may cover another's edge, as a screw's head
 * covers its shank's, so an edge that one face has need not be on the outline.
 */
function closeOutline(faces: readonly Face3[]): void {
  const lined = new Set(faces.flatMap((f) => f.lines.map(([a, b]) => edgeKey(a, b))));
  const sides = faces.flatMap((face) =>
    face.rings.flatMap((ring) =>
      ring.map((a, i) => {
        const b = ring[(i + 1) % ring.length] as V3;
        return { face, side: [a, b] as const, key: edgeKey(a, b) };
      }),
    ),
  );
  const times = new Map<string, number>();
  for (const { key } of sides) times.set(key, (times.get(key) ?? 0) + 1);
  for (const { face, side, key } of sides) {
    if (times.get(key) === 1 && !lined.has(key)) face.lines.push(side);
  }
}

/** Gives the first painted of two faces each edge they share with no line on it, as its seam. */
function closeSeams(faces: readonly Face3[]): void {
  const lined = new Set(faces.flatMap((f) => f.lines.map(([a, b]) => edgeKey(a, b))));
  const firstOn = new Map<string, Face3>();
  for (const face of faces) {
    if (face.mark) continue;
    for (const ring of face.rings) {
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length] as V3;
        const key = edgeKey(a, b);
        const first = firstOn.get(key);
        if (!first) firstOn.set(key, face);
        else if (!lined.has(key)) first.seams.push([a, b]);
      });
    }
  }
}

/** Every face of a figure turned to the eye, in the order they are painted. */
export function figureFaces(f: Figure): Face3[] {
  const view = viewOf(f);
  const faces = figureSolids(f).flatMap((s) => solidFaces(s, view));
  if (f.kind === "connector") closeOutline(faces);
  // Over all of it, since a domed head's layers meet along smooth edges too.
  closeSeams(faces);
  return faces;
}

const round = (x: number) => `${Number(x.toFixed(2))}`;

/** A figure drawn to fill its square. */
export function figureDrawing(f: Figure): Drawing {
  const view = viewOf(f);
  const { toward, right, up } = view;
  const faces = figureFaces(f);
  const flat = (p: V3): P2 => [dot(p, right), -dot(p, up)];
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const face of faces) {
    for (const p of face.rings.flat()) {
      const [x, y] = flat(p);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  const k = (100 - 2 * MARGIN) / Math.max(x1 - x0, y1 - y0);
  const xy = (p: V3) => {
    const [x, y] = flat(p);
    return `${round(50 + k * (x - (x0 + x1) / 2))} ${round(50 + k * (y - (y0 + y1) / 2))}`;
  };

  // From the upper left, toward the figure, wherever it is seen from.
  const light = unit([
    -0.45 * right[0] + 0.75 * up[0] + 0.55 * toward[0],
    -0.45 * right[1] + 0.75 * up[1] + 0.55 * toward[1],
    -0.45 * right[2] + 0.75 * up[2] + 0.55 * toward[2],
  ]) as V3;
  const paths: DrawingPath[] = [];
  for (const face of faces) {
    const lit = Math.max(0, dot(face.normal, light));
    const tone = face.mark ? "hole" : Math.min(TONES - 1, Math.floor(lit * TONES));
    const along = (all: Face3["lines"]) => all.map(([p, q]) => `M${xy(p)}L${xy(q)}`).join("");
    paths.push({
      d: face.rings.map((r) => `${r.map((p, i) => `${i ? "L" : "M"}${xy(p)}`).join("")}Z`).join(""),
      tone,
    });
    if (face.seams.length > 0) paths.push({ d: along(face.seams), tone, seam: true });
    if (face.lines.length > 0) paths.push({ d: along(face.lines), tone: "edge" });
  }
  return { paths };
}
