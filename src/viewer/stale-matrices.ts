import type { Object3D } from "three";

/**
 * World matrices that a build leaves out of date until something reads them
 * (docs/notes/butt-connectors-3d.md, "Every pick before the first frame"). three.js works out an
 * object's world matrix only when asked: as a frame is drawn, which brings every one up to date, or
 * by `updateMatrixWorld`. A ray reads them without asking (three's Raycaster), and a click, a
 * right-click, a tool's pick or a revision's hover can come before the frame that draws a new
 * model. So the scene marks the model's and the connectors' roots after each build (`built`), and
 * the first pick after it brings them up to date and clears the mark (`fresh`), as a frame does
 * (`drawn`).
 */
export interface StaleMatrices {
  /** New objects are under the roots: their world matrices wait for a pick or a frame. */
  built(): void;
  /** Before a ray is cast: brings the roots' world matrices up to date, once after each build. */
  fresh(): void;
  /** A frame was drawn, which brought every world matrix up to date. */
  drawn(): void;
}

export function staleMatrices(roots: readonly Object3D[]): StaleMatrices {
  let stale = false;
  return {
    built() {
      stale = true;
    },
    fresh() {
      if (!stale) return;
      for (const root of roots) root.updateMatrixWorld();
      stale = false;
    },
    drawn() {
      stale = false;
    },
  };
}
