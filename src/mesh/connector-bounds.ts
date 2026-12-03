import type { ConnectorShape } from "#core/connector-shape.ts";
import type { V3 } from "./model.ts";

/**
 * A connector's bounds (docs/notes/butt-connectors-3d-plan.md §4, "bc"), apart from its mesh
 * (`connectors.ts`) because the app reads them outside the viewer. So this file imports **types
 * alone**: nothing loads with it, neither three.js nor the core (a test).
 */

/**
 * The low and high corners of a connector's shape, exactly, in its own frame (`ConnectorShape`).
 *
 * `neck` is how much of a pin's neck to count, in mm, none by default; any other shape ignores it
 * (as `connectorMesh` does). A pin's head counts whole, its dome's height included. An angle's
 * rounded tips are points of its outline, and its openings are inside that.
 */
export function connectorBounds(shape: ConnectorShape, neck = 0): readonly [V3, V3] {
  switch (shape.kind) {
    case "angle": {
      const xs = shape.ring.map((p) => p[0]);
      const zs = shape.ring.map((p) => p[1]);
      return [
        [Math.min(...xs), shape.y0, Math.min(...zs)],
        [Math.max(...xs), shape.y1, Math.max(...zs)],
      ];
    }
    case "pin": {
      const r = Math.max(shape.head_d, neck > 0 ? shape.neck_d : 0) / 2;
      return [
        [-r, -r, -shape.head_h],
        [r, r, Math.max(0, neck)],
      ];
    }
    case "box":
      return shape.box;
  }
}
