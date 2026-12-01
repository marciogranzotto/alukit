import { vi } from "vitest";
import type { ItemSource } from "../items.ts";
import { TOL } from "../tolerances.ts";
import type { Overlaps } from "./connector-models.ts";
import type { Prism } from "./convex.ts";
import type { derive } from "./derive.ts";

/**
 * Derives that count a part of their work, or time it, for the tests of what placing connectors
 * costs (the butt connectors plan, §6). Each has modules of its own, because counting or timing
 * something slows it. So neither touches the derive and the overlap test that a file imports, nor
 * another probe's.
 */

type Derive = typeof derive;
type Convex = typeof import("./convex.ts");
type Connectors = typeof import("./connectors.ts");

/** A derive in modules of its own, the one at `path` changed. */
async function deriveWith<M extends object>(
  path: string,
  change: (real: M) => Partial<M>,
): Promise<Derive> {
  vi.resetModules();
  vi.doMock(path, async (original) => {
    const real = await original<M>();
    return { ...real, ...change(real) };
  });
  const own = await import("./derive.ts");
  vi.doUnmock(path);
  vi.resetModules();
  return own.derive;
}

/** Whether the overlap test goes past its box check, to the bodies themselves. */
function pastBoxes(p: Prism, q: Prism): boolean {
  return ([0, 1, 2] as const).every(
    (i) => Math.min(p.hi[i] - q.lo[i], q.hi[i] - p.lo[i]) > TOL.len,
  );
}

/** A body's points, counting each time they are all gone through, as every direction does once. */
class CountedPoints extends Array<Prism["pts"][number]> {
  passes = 0;
  override [Symbol.iterator]() {
    this.passes++;
    return super[Symbol.iterator]();
  }
}

export interface Counting {
  derive: Derive;
  /** Its overlap test, and the one that this counts and asks. */
  goesInto: Convex["goesInto"];
  real: Convex["goesInto"];
  /** What `run` gives, and what it asked this overlap test and made it do. */
  count: <T>(run: () => T) => { value: T; overlaps: Overlaps };
}

/** A derive whose overlap test counts what it is asked and does. It times nothing. */
export async function countingDerive(): Promise<Counting> {
  const zero = (): Overlaps => ({ calls: 0, past: 0, axes: 0, points: 0 });
  let n = zero();
  const bodies = new WeakMap<Prism, Prism & { pts: CountedPoints }>();
  const body = (p: Prism) => {
    let b = bodies.get(p);
    if (!b) {
      const pts = new CountedPoints();
      for (let i = 0; i < p.pts.length; i++) pts.push(p.pts[i] as Prism["pts"][number]);
      b = { ...p, pts };
      bodies.set(p, b);
    }
    b.pts.passes = 0;
    return b;
  };
  let tests: Pick<Counting, "goesInto" | "real"> | undefined;
  const own = await deriveWith<Convex>("./convex.ts", ({ goesInto: real }) => {
    const goesInto = (p: Prism, q: Prism): boolean => {
      n.calls++;
      if (!pastBoxes(p, q)) return real(p, q);
      const [a, b] = [body(p), body(q)];
      const into = real(a, b);
      if (a.pts.passes !== b.pts.passes) throw new Error("each direction projects both bodies");
      n.past++;
      n.axes += a.pts.passes;
      n.points += a.pts.passes * (a.pts.length + b.pts.length);
      return into;
    };
    tests = { goesInto, real };
    return { goesInto };
  });
  if (!tests) throw new Error("derive has no overlap test");
  return {
    derive: own,
    ...tests,
    count: (run) => {
      n = zero();
      const value = run();
      return { value, overlaps: n };
    },
  };
}

/** How long one derive took, and a part of it: in all, and in how many calls. */
export interface Took {
  derive: number;
  part: number;
  calls: number;
}

/**
 * A derive that times itself and a part of its work: placing its connectors, or every overlap test
 * that goes past its box check. `clock` gives the time, and a test can give one that only counts.
 */
export async function timingDerive(
  part: "placing" | "overlaps",
  clock: () => number,
): Promise<(doc: unknown, items: ItemSource) => Took> {
  let took = 0;
  let calls = 0;
  const time = <T>(run: () => T): T => {
    calls++;
    const from = clock();
    const value = run();
    took += clock() - from;
    return value;
  };
  const own = await (part === "placing"
    ? deriveWith<Connectors>("./connectors.ts", ({ placeConnectors }) => ({
        placeConnectors: (input) => time(() => placeConnectors(input)),
      }))
    : deriveWith<Convex>("./convex.ts", ({ goesInto }) => ({
        goesInto: (p, q) => (pastBoxes(p, q) ? time(() => goesInto(p, q)) : goesInto(p, q)),
      })));
  return (doc, items) => {
    took = 0;
    calls = 0;
    const from = clock();
    own(doc, items);
    return { derive: clock() - from, part: took, calls };
  };
}
