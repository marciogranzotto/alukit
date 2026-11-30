import { rm } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { scratchFixtures } from "#core/testing.ts";
import { hidden } from "../focus.ts";
import type { Model } from "../model.ts";
import { viewOf } from "../testing.ts";
import { sizeOf, sizeText } from "./size.ts";
import { showConnectors } from "./viewer.ts";

/**
 * The size readout (editing audit E2.5): the bounding W × D × H of the selection's bodies, or of
 * the model's when nothing is selected, on the audit's box frame (1000 × 600 × 750 of 40 × 40).
 */

let frame: Model;
let root: string;
beforeAll(async () => {
  root = await scratchFixtures();
  frame = await viewOf(join(root, "brace"));
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("sizeOf", () => {
  it("reads the model's size when nothing is selected", () => {
    const box = sizeOf(frame);
    expect(box && sizeText(box)).toBe("1000 × 600 × 750 mm");
  });

  it("reads the selection's bodies: a post, a rail, a corner's bars", () => {
    expect(sizeText(sizeOf(frame, ["b1"]) as never)).toBe("40 × 40 × 750 mm");
    expect(sizeText(sizeOf(frame, ["b1", "b2"]) as never)).toBe("1000 × 40 × 750 mm");
    // A joint stands for the bars it joins: c1 butts the base rails b5 (x 40 to 960) and b7
    // (y 40 to 560) on the post b1.
    expect(sizeText(sizeOf(frame, ["c1"]) as never)).toBe("960 × 560 × 750 mm");
  });

  it("is nothing for a selection that draws nothing", () => {
    expect(sizeOf(frame, ["b99"])).toBeUndefined();
  });

  describe("with a connector of c1's outside the frame (bc)", () => {
    const withOne = (): Model => ({
      ...frame,
      derived: {
        ...frame.derived,
        connectors: [
          {
            id: "c1.k1",
            connection: "c1",
            item: "t:B38",
            end: "b5.a",
            fidelity: "box",
            status: "placed",
            by: "fit",
            pose: { origin: [-100, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] },
          },
        ],
      },
      display: {
        ...frame.display,
        connectors: {
          "t:B38": {
            fidelity: "box",
            shape: {
              kind: "box",
              box: [
                [0, 0, 0],
                [10, 10, 10],
              ],
            },
            estimated: [],
          },
        },
      },
    });
    const size = (m: Model, refs?: string[]) => sizeText(sizeOf(m, refs) as never);
    const PLAIN = "960 × 560 × 750 mm";
    const WITH = "1060 × 560 × 750 mm";
    afterEach(() => {
      showConnectors.value = true;
      hidden.value = new Set();
    });

    it("counts it in its connection's size only while connectors are on", () => {
      const m = withOne();
      expect(size(m, ["c1"])).toBe(WITH);
      showConnectors.value = false;
      expect(size(m, ["c1"])).toBe(PLAIN);
      showConnectors.value = true;
      expect(size(m, ["c1"])).toBe(WITH);
    });

    it("doesn't count it while its connection is hidden, but does while its bars are", () => {
      const m = withOne();
      hidden.value = new Set(["c1"]);
      expect(size(m, ["c1"])).toBe(PLAIN);
      hidden.value = new Set(["b1", "b5", "b7"]);
      expect(size(m, ["c1"])).toBe(WITH);
    });

    it("never counts it in the model's size, or in another selection's", () => {
      const m = withOne();
      expect(size(m)).toBe("1000 × 600 × 750 mm");
      expect(size(m, ["b1"])).toBe("40 × 40 × 750 mm");
    });
  });
});
