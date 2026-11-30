import type { ConnectorShape } from "#core/connector-shape.ts";
import type { MeshData } from "./data.ts";

/**
 * A connector's triangles and edges, in its item's frame (§3.2), for the viewer and the GLB alike
 * (docs/notes/butt-connectors-3d-plan.md §4, "bc"). They are made from its shape alone
 * (`src/core/connector-shape.ts`), never from a joint, a derived model or a bar. Nothing here
 * renders.
 *
 * This file may use three.js's triangulator, as `items.ts` does, so nothing the core or the
 * catalog reaches may import it, `display.ts` above all (§10; `src/core/conventions.test.ts`).
 *
 * **Not built yet**: both functions throw, so nothing can take an empty mesh for a connector's.
 * Items have drawings now, but neither the GLB nor the app calls these. Nothing may, until they
 * are built.
 */

/**
 * Triangles in the item frame, wound counter-clockwise seen from outside, an angle's openings cut
 * through its ends and walled inside. `neck` is how much of a pin's neck to make, in mm, none by
 * default; any other shape ignores it.
 */
export function connectorMesh(shape: ConnectorShape, _neck?: number): MeshData {
  throw new Error(`connectorMesh is not built yet (${shape.kind})`);
}

/**
 * Sharp edges as pairs of end points (x, y, z each) in the item frame, an angle's openings
 * included. `open` is the ring where a pin's known neck stops: an edge, never a face. It is pairs
 * of end points too, and closed: its last pair ends at its first point.
 */
export function connectorEdges(
  shape: ConnectorShape,
  _neck?: number,
): { edges: Float32Array; open?: Float32Array } {
  throw new Error(`connectorEdges is not built yet (${shape.kind})`);
}
