import type { ConnectorEstimate } from "#core/connector-shape.ts";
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

type ConnectorFigure = Extract<Figure, { kind: "connector" }>;

const DRAWN: Readonly<Record<Exclude<Figure["kind"], "bar" | "connector">, string>> = {
  shape: "Drawing from its own sizes, as the 3D view shows it.",
  turned: "Drawing from its standard's sizes, with no threads, chamfers or socket depth.",
  box: "Drawing of its bounding box only: its real shape is not known.",
};

/** What a size that a connector is drawn from is called, by its field (`ConnectorEstimate`). */
const SIZES: Readonly<Record<string, string>> = {
  "shape/base_mm": "base leg thickness",
  "shape/stand_mm": "standing leg thickness",
  "shape/tip_r_mm": "tip radius",
  "shape/strut/base_at_mm": "strut position on the base leg",
  "shape/strut/stand_at_mm": "strut position on the standing leg",
  "shape/strut/t_mm": "strut thickness",
  "shape/chamfer/base_at_mm": "chamfer position on the base leg",
  "shape/chamfer/stand_at_mm": "chamfer position on the standing leg",
  "shape/chamfer/r_mm": "chamfer blend radius",
  "dims/dw_mm": "head diameter",
  "dims/dk_mm": "head diameter",
  "dims/k_mm": "head height",
  "dims/rf_mm": "dome radius",
};

/** A pin's neck, which its picture does not draw: no joint says how much of it there is. */
const NECK = "dims/d_mm";

/** Sizes named in a sentence ("a, b and c"), a pin's neck left out; undefined for none. */
function sizeList(values: readonly ConnectorEstimate[]): string | undefined {
  const names = values.filter((e) => e.field !== NECK).map((e) => SIZES[e.field] ?? e.field);
  const last = names.pop();
  return names.length > 0 ? `${names.join(", ")} and ${last}` : last;
}

/**
 * What a connector's drawing says of itself, by how much of its shape is known (bc): the caption,
 * the text alternative and the list's words, which say the same. None calls it exact. A size
 * with no name here is called by its field, so that no estimate goes unsaid.
 */
function connectorWords({ drawing }: ConnectorFigure, name: string) {
  const sizes = sizeList(drawing.estimated);
  const measured = sizeList(drawing.measured ?? []);
  switch (drawing.fidelity) {
    case "parametric": {
      const some = measured ? `, some of them measured on the vendor's drawing (${measured})` : "";
      const how = `from the sizes its data gives${some}: its real shape may have more detail`;
      return {
        caption: `Drawing ${how}.`,
        alt: `Drawing of ${name} ${how}`,
        list: `drawn from its sizes${measured ? ", some measured on a drawing" : ""}`,
      };
    }
    case "estimated": {
      const how = `from its sizes, some of them estimated (${sizes}): its real shape may differ`;
      return {
        caption: `Drawing ${how}.`,
        alt: `Drawing of ${name} ${how}`,
        list: "drawn with some sizes estimated",
      };
    }
    case "partial": {
      const some = sizes ? `, some of its sizes estimated (${sizes})` : "";
      const how = `${some}: the rest of it is not drawn`;
      return {
        caption: `Drawing of its head only${how}.`,
        alt: `Drawing of the head only of ${name}${how}`,
        list: `only its head is drawn${sizes ? ", some sizes estimated" : ""}`,
      };
    }
    case "box":
      return { caption: DRAWN.box, alt: boxAlt(name), list: BOX_WORD };
  }
}

const boxAlt = (name: string) => `Drawing of the bounding box of ${name}`;
const BOX_WORD = "drawn as its box";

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
      switch (pic.figure.kind) {
        case "bar":
          return BAR[p.fidelity ?? ""] ?? "Drawing of a short piece, from its section.";
        case "connector":
          return connectorWords(pic.figure, p.name).caption;
        default:
          return DRAWN[pic.figure.kind];
      }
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
      if (pic.figure.kind === "connector") return connectorWords(pic.figure, p.name).alt;
      return pic.figure.kind === "box" ? boxAlt(p.name) : `Drawing of ${p.name}`;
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
      if (pic.figure.kind === "connector") return connectorWords(pic.figure, p.name).list;
      return pic.figure.kind === "box" || (pic.figure.kind === "bar" && p.fidelity === "box")
        ? BOX_WORD
        : "drawing";
    case "none":
      return "no picture";
  }
}
