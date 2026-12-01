import { describe, expect, it } from "vitest";
import type { Model } from "../model.ts";
import { faceDirection, faceWords } from "./words.ts";

describe("which way a bar's face looks", () => {
  const s = Math.SQRT1_2;
  const bar = (x: number[], y: number[]) => ({ frame: { x, y, z: [0, 0, 1] } });
  // b1's section axes run along the world's, and b2's halfway between them.
  const m = {
    derived: { bars: { b1: bar([0, 1, 0], [-1, 0, 0]), b2: bar([s, s, 0], [-s, s, 0]) } },
  } as unknown as Model;

  const faces: [bar: string, face: string, direction: string | undefined, words: string][] = [
    ["b1", "+x", "+Y", "face +x (world +Y)"],
    ["b1", "-x", "-Y", "face -x (world -Y)"],
    ["b1", "+y", "-X", "face +y (world -X)"],
    ["b1", "-y", "+X", "face -y (world +X)"],
    ["b2", "+x", undefined, "face +x"],
    ["b2", "-y", undefined, "face -y"],
    // An end's face, and a bar that isn't there.
    ["b1", "a", undefined, "face a"],
    ["b9", "+x", undefined, "face +x"],
  ];
  it.each(faces)("is said where it is along an axis: %s's %s", (id, face, direction, words) => {
    expect(faceDirection(m, id, face)).toBe(direction);
    expect(faceWords(m, id, face)).toBe(words);
  });
});
