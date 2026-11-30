import { describe, expect, it } from "vitest";
import type { V3 } from "../vec.ts";
import { BoxIndex } from "./connector-index.ts";

/** Which boxes are near a box (docs/notes/butt-connectors-3d-plan.md §6). */

type Box = readonly [V3, V3];

/** What the index must return: every box that isn't clear of the one asked about. */
function byScan(boxes: readonly Box[], [lo, hi]: Box): number[] {
  return boxes.flatMap(([l, h], i) =>
    [0, 1, 2].some(
      (a) => (l[a] as number) > (hi[a] as number) || (h[a] as number) < (lo[a] as number),
    )
      ? []
      : [i],
  );
}

function indexOf(boxes: readonly Box[]): BoxIndex {
  const index = new BoxIndex();
  boxes.forEach(([lo, hi], i) => {
    index.add(i, lo, hi);
  });
  return index;
}

describe("the index of boxes (bc)", () => {
  it("finds each box once, in order, whatever cells it covers", () => {
    const boxes: Box[] = [
      [
        [0, 0, 0],
        [10, 10, 10],
      ],
      [
        [-600, -10, -10],
        [900, 10, 10],
      ], // across several cells
      [
        [240, 0, 0],
        [260, 10, 10],
      ], // across a cell's edge
      [
        [5000, 0, 0],
        [5010, 10, 10],
      ],
    ];
    const index = indexOf(boxes);
    expect(index.near([-1000, -50, -50], [1000, 50, 50])).toEqual([0, 1, 2]);
    expect(index.near([5, 5, 5], [6, 6, 6])).toEqual([0, 1]);
    expect(index.near([5005, 5, 5], [5006, 6, 6])).toEqual([3]);
    expect(index.near([0, 500, 0], [10, 510, 10])).toEqual([]);
  });

  it("counts boxes that only touch, and leaves out those in the same cell that don't", () => {
    const index = indexOf([
      [
        [0, 0, 0],
        [10, 10, 10],
      ],
      [
        [20, 0, 0],
        [30, 10, 10],
      ],
    ]);
    expect(index.near([10, 0, 0], [15, 10, 10])).toEqual([0]);
  });

  it("hides no box far outside its cells: both ends are clamped the same way", () => {
    const far = 250 * 2 ** 17;
    const boxes: Box[] = [
      [
        [far, 0, 0],
        [far + 10, 10, 10],
      ],
      [
        [3 * far, 0, 0],
        [3 * far + 10, 10, 10],
      ],
      [
        [-3 * far, 0, 0],
        [-3 * far + 10, 10, 10],
      ],
    ];
    const index = indexOf(boxes);
    expect(index.near([far + 5, 0, 0], [far + 6, 1, 1])).toEqual([0]);
    expect(index.near([3 * far + 5, 0, 0], [3 * far + 6, 1, 1])).toEqual([1]);
    expect(index.near([-3 * far + 5, 0, 0], [-3 * far + 6, 1, 1])).toEqual([2]);
  });

  it("takes boxes that would fill too many cells, and asks about them, without filling them", () => {
    const boxes: Box[] = [
      [
        [0, 0, 0],
        [10, 10, 10],
      ],
      [
        [-1e6, -1e6, -1e6],
        [1e6, 1e6, 1e6],
      ],
      [
        [5000, 5000, 5000],
        [5010, 5010, 5010],
      ],
    ];
    const index = indexOf(boxes);
    expect(index.near([0, 0, 0], [1, 1, 1])).toEqual([0, 1]);
    expect(index.near([-1e7, -1e7, -1e7], [1e7, 1e7, 1e7])).toEqual([0, 1, 2]);
  });

  it("never hides a box that isn't finite", () => {
    const index = indexOf([
      [
        [0, 0, 0],
        [10, 10, 10],
      ],
      [
        [Number.NaN, 0, 0],
        [10, 10, 10],
      ],
      [
        [0, 0, 0],
        [Number.POSITIVE_INFINITY, 10, 10],
      ],
    ]);
    expect(index.near([5, 5, 5], [6, 6, 6])).toEqual([0, 1, 2]);
    expect(index.near([Number.NaN, 5, 5], [6, 6, 6])).toEqual([0, 1, 2]);
  });

  it("finds exactly what a scan of every box finds, at random", () => {
    let seed = 9;
    const next = () => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };
    const box = (): Box => {
      const lo: V3 = [next() * 4000 - 2000, next() * 4000 - 2000, next() * 1000 - 500];
      const size = () => (next() < 0.1 ? 3000 * next() : 200 * next());
      return [lo, [lo[0] + size(), lo[1] + size(), lo[2] + size()]];
    };
    const boxes = Array.from({ length: 300 }, box);
    const index = indexOf(boxes);
    for (let k = 0; k < 300; k++) {
      const [lo, hi] = box();
      expect(index.near(lo, hi)).toEqual(byScan(boxes, [lo, hi]));
    }
  });
});
