import type { FastenerItem, Item } from "#catalog/schema/items.ts";
import { isValuedObject } from "#catalog/schema/valued.ts";
import { connectorDrawing } from "#core/connector-shape.ts";
import type { ResolvedProjectItem } from "#core/project-items/resolve.ts";
import { threadDiameter } from "#core/threads.ts";
import { projectShape } from "./display.ts";
import type { Figure, Slab } from "./figure.ts";
import type { V3 } from "./model.ts";

/**
 * An item's figure (`figure.ts`) from its own data, or none (design §8; notes/catalog-pictures.md,
 * "cp"). Every length is one the item gives or its thread names, so a missing one means no figure:
 * nothing is assumed. Read on the server, which has the catalogs.
 *
 * - **A fastener** takes its form from the standard it is made to, since its sizes alone do not
 *   give it: `dk`, `k` and `s` are a cylinder head's and a button head's alike. A washer's inside
 *   and outside diameters make it a ring whatever its standard.
 * - **Any other part with a box** (a carriage) is its box.
 * - **A connector** is what `connectorDrawing` gives, as in the 3D view and the GLB, its box
 *   included, or it has none: never its `bbox_mm` on its own ("bc").
 * - **A bar** is drawn from its section, which the catalog sends already (`barFigure`); a panel
 *   has a thickness and no shape.
 */

type Head = "cylinder" | "button" | "hex";

/** The head each standard gives a screw or a bolt. */
const HEADS: Readonly<Record<string, Head>> = {
  ISO4762: "cylinder",
  DIN7984: "cylinder",
  "ISO7380-1": "button",
  ISO4014: "hex",
  ISO4017: "hex",
};

/** The hexagon nuts, and the size that is each one's whole height. */
const NUTS: Readonly<Record<string, string>> = { ISO4032: "m_mm", DIN985: "h_mm" };

/** The washers whose thickness is `s`; in any other it is `h`. */
const THICKNESS_S: ReadonlySet<string> = new Set(["DIN127B", "DIN7349"]);

/** A button head's bands, enough for its dome to look round. */
const BANDS = 6;

const positive = (x: unknown): number | undefined => {
  const v = isValuedObject(x) ? x.v : x;
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined;
};

/**
 * A button head: a dome on the axis through its rim (`dk` across, at 0) and the corners of its
 * socket (at `k`, its height), which leave the sphere no other freedom.
 */
function dome(dk: number, k: number, s: number): Slab[] | undefined {
  const rim = dk / 2;
  const mouth = s / Math.sqrt(3);
  if (mouth >= rim) return undefined;
  const centre = (mouth * mouth + k * k - rim * rim) / (2 * k);
  const R2 = rim * rim + centre * centre;
  const at = (i: number) => (i === BANDS ? k : (k * i) / BANDS);
  const across = (z: number) =>
    z === 0 ? dk : 2 * Math.sqrt(Math.max(0, R2 - (z - centre) * (z - centre)));
  return Array.from({ length: BANDS }, (_, i) => ({
    form: "round" as const,
    across: across(at(i)),
    top: across(at(i + 1)),
    z: [at(i), at(i + 1)] as const,
    ...(i === BANDS - 1 ? { socket: s } : {}),
  }));
}

function fastenerFigure(item: FastenerItem): Figure | undefined {
  const named = item.head ?? item.standard?.id.replace(/^.*:/, "");
  const standard = named?.replace(/\s+/g, "") ?? "";
  const size = (k: string) => positive(item.dims?.[k]);
  const turned = (slabs: Slab[] | undefined): Figure | undefined =>
    slabs && { kind: "turned", slabs };

  if (item.subtype === "washer") {
    const d1 = size("d1_mm");
    const d2 = size("d2_mm");
    const h = size(THICKNESS_S.has(standard) ? "s_mm" : "h_mm");
    if (!d1 || !d2 || !h || d1 >= d2) return undefined;
    return turned([{ form: "round", across: d2, z: [0, h], bore: d1 }]);
  }

  const d = item.thread === undefined ? undefined : threadDiameter(item.thread);
  const s = size("s_mm");
  if (!d || !s) return undefined;
  if (item.subtype === "nut") {
    const height = NUTS[standard];
    const h = height === undefined ? undefined : size(height);
    if (!h || d >= s) return undefined;
    return turned([{ form: "hex", across: s, z: [0, h], bore: d }]);
  }

  const head = HEADS[standard];
  const k = size("k_mm");
  const length = positive(item.length_mm);
  if (!head || !k || !length) return undefined;
  const shank: Slab = { form: "round", across: d, z: [-length, 0] };
  if (head === "hex") return turned([shank, { form: "hex", across: s, z: [0, k] }]);
  const dk = size("dk_mm");
  if (!dk) return undefined;
  const top =
    head === "button"
      ? dome(dk, k, s)
      : [{ form: "round" as const, across: dk, z: [0, k] as const, socket: s }];
  return turned(top && [shank, ...top]);
}

/** A box with room in it, or none. */
function boxFigure(box: readonly [V3, V3] | undefined): Figure | undefined {
  if (!box) return undefined;
  const [a, b] = box;
  return a.every((v, i) => v < (b[i] as number)) ? { kind: "box", box } : undefined;
}

/** A catalog item's figure, or none. */
export function itemFigure(item: Item): Figure | undefined {
  switch (item.kind) {
    case "fastener":
      return fastenerFigure(item) ?? boxFigure(item.bbox_mm);
    case "carriage":
    case "accessory":
    case "generic":
      return boxFigure(item.bbox_mm);
    case "connector": {
      const drawing = connectorDrawing(item);
      return drawing && { kind: "connector", drawing };
    }
    default:
      return undefined;
  }
}

/** A project item's figure (§4.8): its shape as the view draws it, else its box, else none. */
export function projectFigure(r: ResolvedProjectItem): Figure | undefined {
  const shape = projectShape(r);
  return shape ? { kind: "shape", shape } : boxFigure(r.view.bbox_mm);
}
