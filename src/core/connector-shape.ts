import type { ConnectorItem } from "#catalog/schema/items.ts";
import type { P2 } from "./derive/polygon.ts";
import type { V3 } from "./vec.ts";

/**
 * What a connector is drawn from (docs/notes/butt-connectors-3d-plan.md §4, "bc"): its shape in
 * its own frame (§3.2), from its item's sourced data alone. Derive reads its fidelity, the catalog
 * check its validity, the view model and the GLB its shape, and the catalog's pictures the same
 * shape, so no two of them can disagree. `src/mesh/connectors.ts` makes its triangles and edges.
 *
 * The core and the catalog import this file, so it imports nothing from `src/mesh/` or `src/ui/`
 * and no three.js (§10). It reads an item, never a joint, a derived model or a bar.
 */

/**
 * How much of a connector's shape is sourced: the first that applies.
 *
 * - `partial`: a pin's head, and its neck as far as its joint says;
 * - `parametric`: a valid `shape` with no estimated value;
 * - `estimated`: a valid `shape` with at least one;
 * - `box`: a `bbox_mm`, and no valid `shape`;
 * - `none`: nothing to draw.
 *
 * It describes the item, never its pose: how sure a pose is, is its record's `status` (bc 13).
 */
export type ConnectorFidelity = "parametric" | "estimated" | "partial" | "box" | "none";

/**
 * A connector's shape in its item's frame, as JSON: what every renderer reads.
 *
 * - `angle`: a profile in the x–z plane, swept along y from `y0` to `y1`. Each point is `[x, z]`.
 *   `ring` is its outline and `holes` its openings, such as the one a strut closes off: none is
 *   `[]`, never absent. By the sign of `area2` of those points, `ring` runs counter-clockwise
 *   (positive) and each hole clockwise (negative). The outline and each hole are simple; each
 *   hole lies strictly inside the outline, and no two holes touch or overlap; and the area left,
 *   the sum of their `area2`, is positive. A shape that breaks any of this is not made: its item
 *   is drawn as its box.
 * - `pin`: a head `head_d` across, from z = 0 to −`head_h`, flat unless `dome_r` gives its top's
 *   radius, and a neck `neck_d` across from z = 0 toward +z. How much of the neck is known is its
 *   joint's to say, so the neck's length is given to whoever draws it.
 * - `box`: the item's bounding box, and no more.
 */
export type ConnectorShape =
  | { kind: "angle"; ring: P2[]; holes: P2[][]; y0: number; y1: number }
  | { kind: "pin"; head_d: number; head_h: number; dome_r?: number; neck_d: number }
  | { kind: "box"; box: readonly [V3, V3] };

/** An estimated value a shape uses, with its uncertainty where its item gives one. */
export interface ConnectorEstimate {
  /**
   * Where the item holds it: the keys down to the value from the item itself, joined by "/", as
   * the catalog names a field (`getAt` in `src/catalog/merge.ts`). `shape/stand_mm`,
   * `shape/strut/t_mm`, `dims/k_mm`.
   */
  field: string;
  value: number;
  low?: number;
  high?: number;
  note?: string;
}

export interface ConnectorDrawing {
  fidelity: Exclude<ConnectorFidelity, "none">;
  shape: ConnectorShape;
  /** The estimated values this shape uses, for the app's words. */
  estimated: readonly ConnectorEstimate[];
}

/**
 * A connector item's drawable shape, or undefined when it has none (its fidelity is then `none`).
 * Pure, so it can be cached per item.
 *
 * **Not built yet**: the contract alone, so no connector has a drawing.
 */
export function connectorDrawing(_item: ConnectorItem): ConnectorDrawing | undefined {
  return undefined;
}
