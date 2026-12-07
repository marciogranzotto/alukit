import { describe, expect, it } from "vitest";
import type { ConnectorDrawing } from "#core/connector-shape.ts";
import type { ConnectorJson } from "../mesh/model.ts";
import { type Model, meshInput } from "./model.ts";

/** What the viewer is given of the view model (design §8). */

describe("meshInput", () => {
  it("passes on the connectors' records and their items' drawings, as the model has them (bc)", () => {
    const record: ConnectorJson = {
      id: "c1.k1",
      connection: "c1",
      item: "test-bc:B100",
      end: "b2.a",
      fidelity: "box",
      pose: { origin: [40, 0, 20], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] },
      side: { face: "+x", across_mm: 0 },
      status: "placed",
      by: "fit",
    };
    const drawing: ConnectorDrawing = {
      fidelity: "box",
      shape: {
        kind: "box",
        box: [
          [0, -19, 0],
          [100, 19, 100],
        ],
      },
      estimated: [],
      surface: { is: "aluminium", src: "src" },
    };
    const derived = { bars: {}, parts: {}, connectors: [record] };
    const display = {
      bars: {},
      sections: {},
      parts: {},
      fasteners: [],
      connectors: { "test-bc:B100": drawing },
    };
    const input = meshInput({ derived, display } as unknown as Model);
    expect(input.connectors).toBe(derived.connectors);
    expect(input.display).toBe(display);
    expect(Object.keys(input).sort()).toEqual(["bars", "connectors", "display", "parts"]);
  });
});
