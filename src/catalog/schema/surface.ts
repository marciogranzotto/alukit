/**
 * What a bought part is made of and how it is finished, as far as its look goes (design §3.4,
 * "Surface"): the 3D view, the GLB and the catalog's pictures draw a connector or a fastener in
 * the colour of its surface, as a bar is drawn by its finish. This module loads nothing, so code
 * the page loads at startup can read it without Zod.
 *
 * - `aluminium`: bare or clear-anodised aluminium, drawn as an anodised bar is;
 * - `aluminium-black`: aluminium painted or anodised black, drawn as a black bar is;
 * - `zinc-plated`: steel plated with zinc, the bright bluish silver of "zincado" or "galvanizado"
 *   hardware;
 * - `stainless`: stainless steel ("inox");
 * - `steel`: plain steel, and the default where an item gives no surface (`DEFAULT_SURFACE`).
 */
export const SURFACES = [
  "aluminium",
  "aluminium-black",
  "zinc-plated",
  "stainless",
  "steel",
] as const;

export type Surface = (typeof SURFACES)[number];

/**
 * The surface a part is drawn with when its item gives none: plain steel. The words say so where
 * they name the part (a connector's hover and inspector line).
 */
export const DEFAULT_SURFACE: Surface = "steel";

/** A part's surface as drawn: its item's, and how that is known, or the default. */
export interface SurfaceOf {
  is: Surface;
  /** `src`: the vendor's own words; `est`: inferred; `default`: the item gives none. */
  src: "src" | "est" | "default";
}

/** An item's surface as drawn, from its `surface` field when it has one. */
export function surfaceOf(item: { surface?: { is: Surface; src: string } }): SurfaceOf {
  const s = item.surface;
  if (!s) return { is: DEFAULT_SURFACE, src: "default" };
  return { is: s.is, src: s.src === "src" ? "src" : "est" };
}
