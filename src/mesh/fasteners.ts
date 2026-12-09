import { cosDeg, sinDeg } from "#core/trig.ts";
import { cross, type V3 } from "#core/vec.ts";
import { frameMatrix, joinMeshes, type Mat4, type MeshData } from "./data.ts";
import { prismMesh } from "./items.ts";
import type { FastenerShape, ViewConnectorFasteners, ViewFastenerPart } from "./model.ts";
import type { P2 } from "./outline.ts";
import { boxMesh } from "./solids.ts";

/**
 * The meshes of a connector's fastener sets (`fastener-sets.ts`), for the viewer and the GLB alike:
 * each part from its shape alone (`FastenerShape`), in its own frame, z along its hole's axis and
 * y along the groove. Simple solids, flat-shaded as `solids.ts`'s are: round parts in
 * `FASTENER_SIDES` sides, a hexagon nut in six, hammer heads and T-nuts as boxes. What isn't drawn:
 * threads, a socket, a spring washer's split and twist, a hammer head's bevels and serrations.
 * They read the same at a joint's size, and every size comes from the part's item. Nothing here
 * renders. The same shape always gives the same bytes.
 */

/** Sides of a round fastener part: a washer, a shank, a screw's head, a nut's hole. */
export const FASTENER_SIDES = 16;

/** A circle of `r` in the x–y plane, counter-clockwise from +x. */
function circle(r: number, sides = FASTENER_SIDES, from = 0): P2[] {
  return Array.from({ length: sides }, (_, i) => {
    const deg = from + (360 * i) / sides;
    return [r * cosDeg(deg), r * sinDeg(deg)] as P2;
  });
}

/** A ring in x–y, with an opening, swept along z from `z0` to `z1`. */
function swept(ring: readonly P2[], opening: readonly P2[] | undefined, z0: number, z1: number) {
  return prismMesh({
    ring,
    holes: opening ? [[...opening].reverse()] : [],
    from: z0,
    to: z1,
    axes: [0, 1, 2],
  });
}

/** A part's triangles in its own frame. */
export function fastenerMesh(shape: FastenerShape): MeshData {
  switch (shape.kind) {
    case "hammer-screw": {
      const { head_l: L, head_w: W, head_h: H, neck_w: N, neck_h: nh, d, len } = shape;
      return joinMeshes([
        boxMesh([-L / 2, -W / 2, -H], [L / 2, W / 2, 0]),
        boxMesh([-N / 2, -N / 2, 0], [N / 2, N / 2, nh]),
        swept(circle(d / 2), undefined, nh, len),
      ]);
    }
    case "socket-screw": {
      const { dk, k, d, len } = shape;
      return joinMeshes([
        swept(circle(dk / 2), undefined, 0, k),
        swept(circle(d / 2), undefined, -len, 0),
      ]);
    }
    case "washer":
      return swept(circle(shape.d2 / 2), circle(shape.d1 / 2), 0, shape.h);
    case "hex-nut": {
      // Its corners at 30° and on: its flats face ±x, so they run along the groove (y).
      const R = shape.s / Math.sqrt(3);
      return swept(circle(R, 6, 30), circle(shape.d / 2), 0, shape.m);
    }
    case "t-nut": {
      const { l, h, neck_w: N, neck_h: nh } = shape;
      return joinMeshes([
        boxMesh([-l / 2, -l / 2, -(h - nh)], [l / 2, l / 2, 0]),
        boxMesh([-N / 2, -l / 2, 0], [N / 2, l / 2, nh]),
      ]);
    }
    default:
      return shape satisfies never;
  }
}

/** A part's frame in its connector's: x across the groove, y along it, z along the hole's axis. */
export function fastenerPartMatrix(
  hole: Extract<ViewConnectorFasteners, { holes: unknown }>["holes"][number],
  part: ViewFastenerPart,
): Mat4 {
  const { origin, y, z } = hole;
  const x: V3 = cross(y, z);
  const o: V3 = [
    origin[0] + z[0] * part.at_mm,
    origin[1] + z[1] * part.at_mm,
    origin[2] + z[2] * part.at_mm,
  ];
  return frameMatrix(x, y, z, o);
}
