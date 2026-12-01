import { barFigure, type Figure } from "../../mesh/figure.ts";
import type { Thumb } from "../../server/catalog.ts";
import type { Photo } from "../../server/photos.ts";

/**
 * What a catalog item is shown by, and what its label says (design §8; docs/ux/contracts.md;
 * notes/catalog-pictures.md, "cp"). In order: its photo, a drawing from its own data, and a
 * drawing of its kind that says there is no picture. A photo that does not load counts as none.
 * A bar is its section in the list, where sections are compared; its card shows a picture too.
 *
 * A label says only what is known. A photo is this item's when no other item has it; else it is
 * its product's, and may show another size, colour or version. Neither says how many you get or
 * what comes with it, so a photo's caption says that it may show more or less (cp 20). A drawing
 * says that it is one and how exact it is.
 */

/** What an item can be shown by: a list entry's fields, or a card's. */
export interface Pictured {
  kind: string;
  name: string;
  photo?: Photo;
  figure?: Figure;
  section?: Pick<Thumb, "outline" | "holes" | "bbox">;
  /** How exact a bar's section is (§3.5). */
  fidelity?: string;
}

export type Picture =
  | { how: "photo"; photo: Photo }
  | { how: "section" }
  | { how: "drawing"; figure: Figure }
  | { how: "none" };

/** What a list row shows; `failed`: its photo did not load. */
export function listPicture(p: Pictured, failed: boolean): Picture {
  if (p.kind === "bar" && p.section) return { how: "section" };
  if (p.photo && !failed) return { how: "photo", photo: p.photo };
  return p.figure ? { how: "drawing", figure: p.figure } : { how: "none" };
}

/** What a card shows large; a bar's section is beside it. */
export function cardPicture(p: Pictured, failed: boolean): Picture {
  if (p.photo && !failed) return { how: "photo", photo: p.photo };
  const figure = p.figure ?? (p.section ? barFigure(p.section) : undefined);
  return figure ? { how: "drawing", figure } : { how: "none" };
}

/** How exact a piece of a bar is: as exact as its section. */
const BAR: Readonly<Record<string, string>> = {
  exact: "Drawing of a short piece, from its exact section.",
  traced: "Drawing of a short piece, from its section as traced from a picture of it.",
  parametric: "Drawing of a short piece, from its sizes: its real section may differ.",
  box: "Drawing of a short piece as its bounding box only: its real section is not known.",
};

const DRAWN: Readonly<Record<Exclude<Figure["kind"], "bar">, string>> = {
  shape: "Drawing from its own sizes, as the 3D view shows it.",
  turned: "Drawing from its standard's sizes, with no threads, chamfers or socket depth.",
  box: "Drawing of its bounding box only: its real shape is not known.",
};

const withOptions = (photo: Photo): string =>
  photo.options
    ? `, with ${Object.entries(photo.options)
        .map(([k, v]) => `${k.replace(/_/g, " ")} ${v}`)
        .join(", ")}`
    : "";

/** The card's caption. */
export function caption(p: Pictured, pic: Picture): string {
  switch (pic.how) {
    case "photo":
      return pic.photo.shows === "item"
        ? `Photo of this item${withOptions(pic.photo)}. It may show more or less than you get.`
        : `The shop's photo for this product${withOptions(pic.photo)}. It may show another size, colour or version, and more or less than you get.`;
    case "section":
      return "Section.";
    case "drawing":
      return pic.figure.kind === "bar"
        ? (BAR[p.fidelity ?? ""] ?? "Drawing of a short piece, from its section.")
        : DRAWN[pic.figure.kind];
    case "none":
      return "No picture.";
  }
}

/** The card picture's text alternative: what it is of, then what the caption adds. */
export function altText(p: Pictured, pic: Picture): string {
  switch (pic.how) {
    case "photo":
      return pic.photo.shows === "item"
        ? `Photo of ${p.name}${withOptions(pic.photo)}`
        : `The shop's photo of the product ${p.name}${withOptions(pic.photo)}, which may show another size, colour or version`;
    case "section":
      return `Section of ${p.name}`;
    case "drawing":
      return pic.figure.kind === "box"
        ? `Drawing of the bounding box of ${p.name}`
        : `Drawing of ${p.name}`;
    case "none":
      return `No picture of ${p.name}`;
  }
}

/** What a list row says of its picture, beside its name, unless it is this item's own photo. */
export function listWord(p: Pictured, pic: Picture): string | undefined {
  switch (pic.how) {
    case "photo":
      return pic.photo.shows === "item" ? undefined : "product photo";
    case "section":
      return undefined; // the row says how exact a section is
    case "drawing":
      return pic.figure.kind === "box" || (pic.figure.kind === "bar" && p.fidelity === "box")
        ? "drawn as its box"
        : "drawing";
    case "none":
      return "no picture";
  }
}
