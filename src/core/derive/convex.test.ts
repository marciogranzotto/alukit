import { describe, expect, it } from "vitest";
import { add, cross, dot, scale, unit, type V3 } from "../vec.ts";
import { boxPrism, goesInto, type Pose, type Prism } from "./convex.ts";

/** Convex bodies that go into each other (bc 4; docs/notes/butt-connectors-3d-plan.md §2.3). */

const WORLD: Pose = { origin: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const box = (lo: V3, hi: V3, pose: Pose = WORLD): Prism => boxPrism(pose, [lo, hi]);

/** A pose turned `deg` about an axis, at a point. */
function turned(axis: V3, deg: number, origin: V3 = [0, 0, 0]): Pose {
  const k = unit(axis) as V3;
  const a = (deg * Math.PI) / 180;
  const turn = (v: V3): V3 =>
    add(
      add(scale(v, Math.cos(a)), scale(cross(k, v), Math.sin(a))),
      scale(k, dot(k, v) * (1 - Math.cos(a))),
    );
  return { origin, x: turn([1, 0, 0]), y: turn([0, 1, 0]), z: turn([0, 0, 1]) };
}

/** Both ways round: it can't matter which body is asked about. */
function into(a: Prism, b: Prism): boolean {
  const r = goesInto(a, b);
  expect(goesInto(b, a)).toBe(r);
  return r;
}

describe("bodies that go into each other by more than tol.len (bc 4)", () => {
  const a = box([0, 0, 0], [10, 10, 10]);

  it("does not count touching, nor an overlap of tol.len or less", () => {
    expect(into(a, box([10, 0, 0], [20, 10, 10]))).toBe(false);
    expect(into(a, box([9.995, 0, 0], [20, 10, 10]))).toBe(false);
    expect(into(a, box([9.98, 0, 0], [20, 10, 10]))).toBe(true);
    expect(into(a, box([12, 0, 0], [20, 10, 10]))).toBe(false);
  });

  it("counts a body inside another, and a thin one as deep as it would have to move", () => {
    expect(into(a, box([4, 4, 4], [6, 6, 6]))).toBe(true);
    // Thinner than tol.len, well inside: their shared length is 0.005, but to get it out it
    // would have to move 5 and more.
    expect(into(a, box([5, 2, 2], [5.005, 8, 8]))).toBe(true);
    // The same sheet on the surface.
    expect(into(a, box([9.998, 2, 2], [10.003, 8, 8]))).toBe(false);
  });

  it("finds a gap that only a face's normal shows", () => {
    // A bar's corner points at the box's edge at 45 degrees: their world boxes overlap.
    const b = box([0, -5, 0], [20, 5, 10], turned([0, 0, 1], 45, [13, 13, 0]));
    expect(into(a, b)).toBe(false);
    expect(into(a, box([0, -5, 0], [20, 5, 10], turned([0, 0, 1], 45, [9, 9, 0])))).toBe(true);
  });

  it("finds a gap that only the cross product of two edges shows", () => {
    // Two long bars crossing edge to edge, each turned 45 degrees about its own axis: no face
    // normal separates them, only the line across both.
    const r = 10 / Math.SQRT2;
    const along = (pose: Pose) => box([-50, -5, -5], [50, 5, 5], pose);
    const lower = along(turned([1, 0, 0], 45));
    const second = (z: number): Pose => {
      // Along Y, its edge down.
      const t = turned([1, 0, 0], 45);
      return {
        origin: [0, 0, z],
        x: [0, 1, 0],
        y: [-(t.y[1] as number), 0, t.y[2]] as V3,
        z: [-(t.z[1] as number), 0, t.z[2]] as V3,
      };
    };
    const at = (z: number) => into(lower, along(second(z)));
    expect(at(2 * r + 0.02)).toBe(false);
    expect(at(2 * r + 0.001)).toBe(false);
    expect(at(2 * r - 0.02)).toBe(true);
  });

  it("finds an edge-to-edge gap where every face's normal shows an overlap", () => {
    // Two long boxes. Their closest points are 1.83 apart (worked without any of these axes, by
    // projecting a point onto one box and then the other until it settled), yet each of their six
    // face normals has them overlapping, by 1.77 at least.
    const one = box([-10, -1, -1], [10, 1, 1], turned([1, 1, 0], 35));
    const two = box([-10, -1, -1], [10, 1, 1], turned([0, 1, 1], 70, [1.75, 3, 3]));
    const span = (p: Prism, n: V3) => {
      const h = p.pts.map((q) => dot(q, n));
      return [Math.min(...h), Math.max(...h)] as const;
    };
    const faces = (pose: Pose) => [pose.x, pose.y, pose.z];
    const normals = [...faces(turned([1, 1, 0], 35)), ...faces(turned([0, 1, 1], 70))];
    const shared = normals.map((n) => {
      const [lo1, hi1] = span(one, n);
      const [lo2, hi2] = span(two, n);
      return Math.min(hi1 - lo2, hi2 - lo1);
    });
    expect(Math.min(...shared)).toBeCloseTo(1.7742, 4);
    expect(into(one, two)).toBe(false);
  });

  it("is the same wherever the pair stands and however it is turned", () => {
    for (const deg of [0, 17, 53.130102, 90, 133]) {
      for (const axis of [
        [0, 0, 1],
        [1, 2, 3],
        [1, 0, 0],
      ] as V3[]) {
        const pose = turned(axis, deg, [1234.5, -987.6, 543.2]);
        expect(
          into(box([0, 0, 0], [10, 10, 10], pose), box([9.98, 0, 0], [20, 10, 10], pose)),
        ).toBe(true);
        expect(
          into(box([0, 0, 0], [10, 10, 10], pose), box([9.995, 0, 0], [20, 10, 10], pose)),
        ).toBe(false);
      }
    }
  });

  it("agrees with what points inside both bodies show, on boxes at random", () => {
    let seed = 5;
    const next = () => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };
    const num = (lo: number, hi: number) => lo + (hi - lo) * next();
    let hits = 0;
    let misses = 0;
    for (let k = 0; k < 400; k++) {
      const make = (at: V3): [Prism, (p: V3) => boolean] => {
        const size: V3 = [num(1, 6), num(1, 6), num(1, 6)];
        const pose = turned([num(-1, 1), num(-1, 1), num(-1, 1) + 1e-3], num(0, 180), at);
        const inside = (p: V3) => {
          const d: V3 = [p[0] - at[0], p[1] - at[1], p[2] - at[2]];
          return [pose.x, pose.y, pose.z].every(
            (n, i) => Math.abs(dot(d, n)) <= (size[i] as number) / 2,
          );
        };
        const h = size.map((s) => s / 2) as unknown as V3;
        return [box([-h[0], -h[1], -h[2]], h, pose), inside];
      };
      const [a1, in1] = make([0, 0, 0]);
      const [b1, in2] = make([num(-5, 5), num(-5, 5), num(-5, 5)]);
      let shared = false;
      for (let i = 0; i < 3000 && !shared; i++) {
        const p: V3 = [num(-6, 6), num(-6, 6), num(-6, 6)];
        shared = in1(p) && in2(p);
      }
      const says = into(a1, b1);
      // A shared point proves they overlap. No sample proves they don't, so only this way round.
      if (shared) expect(says, `pair ${k}`).toBe(true);
      if (says) hits++;
      else misses++;
    }
    expect(hits).toBeGreaterThan(50);
    expect(misses).toBeGreaterThan(50);
  });
});
