import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ConnectorShape } from "#core/connector-shape.ts";
import { connectorBounds } from "./connector-bounds.ts";

/**
 * A connector's bounds in its shape's own frame (docs/notes/butt-connectors-3d-plan.md §4, "bc").
 * The expected corners are read off each shape by hand.
 */

describe("a connector's bounds (bc)", () => {
  it("are an angle's profile in x and z, and its width in y", () => {
    const shape: ConnectorShape = {
      kind: "angle",
      // Not at the origin, with a point of its own at each extreme.
      ring: [
        [10, -3],
        [71, -2],
        [19, 8],
        [12, 58],
      ],
      // An opening is inside the outline, so it never counts: this one isn't, to show it.
      holes: [
        [
          [-900, -900],
          [-900, 900],
          [900, 900],
        ],
      ],
      y0: -13,
      y1: 14,
      drills: [],
    };
    expect(connectorBounds(shape)).toEqual([
      [10, -13, -3],
      [71, 14, 58],
    ]);
    // Only a pin has a neck.
    expect(connectorBounds(shape, 100)).toEqual(connectorBounds(shape));
  });

  it("are a box's corners", () => {
    const shape: ConnectorShape = {
      kind: "box",
      box: [
        [0, -17, 1],
        [113, 17, 114],
      ],
    };
    expect(connectorBounds(shape)).toEqual(shape.box);
    expect(connectorBounds(shape, 100)).toEqual(shape.box);
  });

  it("are a pin's whole head, its dome included, and as much of its neck as is known", () => {
    const flat: ConnectorShape = { kind: "pin", head_d: 18, head_h: 4.48, neck_d: 7.8 };
    // The dome's top is at −4.48, and the bearing face at 0.
    for (const shape of [flat, { ...flat, dome_r: 17.5 }]) {
      expect(connectorBounds(shape)).toEqual([
        [-9, -9, -4.48],
        [9, 9, 0],
      ]);
      expect(connectorBounds(shape, 0)).toEqual(connectorBounds(shape));
      expect(connectorBounds(shape, 3.79)).toEqual([
        [-9, -9, -4.48],
        [9, 9, 3.79],
      ]);
    }
  });
});

/** Each way a module loads another at run time. An import of types alone loads nothing. */
function loads(text: string): string[] {
  const code = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  return [
    ...code.matchAll(/\b(?:import|export)\s+(?!type\b)[^"';]*?\bfrom\s*["']([^"']+)["']/g),
    ...code.matchAll(/\bimport\s*["']([^"']+)["']/g),
    ...code.matchAll(/\b(?:import|require)\s*\(\s*["'`]([^"'`]+)["'`]/g),
  ].map((m) => m[1] as string);
}

describe("what the bounds load (bc)", () => {
  const text = readFileSync(new URL("./connector-bounds.ts", import.meta.url), "utf8");

  it("is nothing, so neither three.js nor the core comes with them", () => {
    expect(text).toMatch(/^import type /m);
    expect(loads(text)).toEqual([]);
  });

  it.each([
    ['import { Box3 } from "three";', "three"],
    ['import * as THREE from "three";', "three"],
    ['import "three";', "three"],
    ['export { Box3 } from "three";', "three"],
    ['export * from "./connectors.ts";', "./connectors.ts"],
    ['const three = await import("three");', "three"],
    ['import {\n  type MeshData,\n  meshData,\n} from "./data.ts";', "./data.ts"],
  ])("would be found: %s", (line, module) => {
    expect(loads(`${line}\n${text}`)).toEqual([module]);
    expect(loads(`${text}\n${line}`)).toEqual([module]);
  });
});
