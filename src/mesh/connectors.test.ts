import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ConnectorShape } from "#core/connector-shape.ts";
import { LockFile } from "#core/lock/schema.ts";
import { lockItems } from "#core/lock/source.ts";
import { FIXTURES, readJson } from "#core/testing.ts";
import { projectGlb } from "../export/project.ts";
import { connectorEdges, connectorMesh } from "./connectors.ts";
import { meshDisplay } from "./display.ts";

/**
 * A connector's triangles and edges (docs/notes/butt-connectors-3d-plan.md §4, "bc"), before they
 * are built: both functions throw, so an empty mesh can't be taken for a connector's, and nothing
 * calls them, since no connector has a drawing.
 */

// Spies that still run the real functions, in every module that imports them.
vi.mock("./connectors.ts", { spy: true });

beforeEach(() => {
  vi.clearAllMocks();
});

const SHAPES: ConnectorShape[] = [
  {
    kind: "angle",
    ring: [
      [0, 0],
      [100, 0],
      [0, 100],
    ],
    holes: [
      [
        [10, 10],
        [10, 30],
        [30, 10],
      ],
    ],
    y0: -19,
    y1: 19,
  },
  { kind: "pin", head_d: 18, head_h: 4.48, dome_r: 17.5, neck_d: 7.8 },
  {
    kind: "box",
    box: [
      [0, -19, 0],
      [100, 19, 100],
    ],
  },
];

describe("the connector generator, not built yet (bc)", () => {
  it.each(SHAPES.map((s) => [s.kind, s] as const))("throws for a shape: %s", (kind, shape) => {
    for (const neck of [undefined, 0, 3.79]) {
      expect(() => connectorMesh(shape, neck)).toThrow(`connectorMesh is not built yet (${kind})`);
      expect(() => connectorEdges(shape, neck)).toThrow(
        `connectorEdges is not built yet (${kind})`,
      );
    }
    // The spies see a call, so the next test would too.
    expect(connectorMesh).toHaveBeenCalledTimes(3);
    expect(connectorEdges).toHaveBeenCalledTimes(3);
  });

  // The projects whose butts bill a connector with a body (the plan, §1.1).
  it.each([
    "cart",
    "golden-gen/G30",
    "golden-gen/G31",
    "golden-gen/G47",
    "golden-gen/G49",
    "golden-gen/G50",
  ])("has no drawing to make, so showing and exporting a project calls neither: %s", (name) => {
    const raw = readJson(join(FIXTURES, name, "alukit.json"));
    const lock = LockFile.parse(readJson(join(FIXTURES, name, "alukit.lock.json")));
    const items = lockItems(lock);
    const { derived, bytes } = projectGlb({
      raw,
      lock,
      items,
      version: "0.0.0",
      git: null,
      asOf: "2026-11-26",
    });
    expect(bytes.length).toBeGreaterThan(1000);
    expect(derived.connectors).toEqual([]);
    const display = meshDisplay(derived, items);
    expect(display.connectors).toEqual({});
    expect(Object.keys(display)).toEqual(["bars", "sections", "parts", "fasteners", "connectors"]);
    expect(connectorMesh).not.toHaveBeenCalled();
    expect(connectorEdges).not.toHaveBeenCalled();
  });
});
