import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { BUILTIN_DIR, openCatalog } from "#catalog/open.ts";
import type { Item } from "#catalog/schema/items.ts";
import { localId } from "#catalog/search.ts";
import { emptyLock } from "#core/lock/schema.ts";
import { figureDrawing } from "../mesh/drawing.ts";
import {
  caption,
  cardPicture,
  listPicture,
  type Picture,
  type Pictured,
} from "../ui/catalog/picture.ts";
import { catalogIndex, itemCard, type ListedEntry, listed } from "./catalog.ts";
import { Photos, photoDir } from "./photos.ts";

/**
 * Every item of every built-in catalog is shown by something (design §8; notes/
 * catalog-pictures.md, "cp"): a photo, a drawing from its own data, or a drawing of its kind that
 * says there is no picture. Each is counted, so nothing is left out, and an empty list fails.
 *
 * With the photos, which come with the catalog, only an item named in `NO_PICTURE` may have
 * neither a photo nor a drawing. Without them (a folder removed, or damaged), each still has a
 * drawing of its own or its kind's, counted by kind.
 */

const LOCK = emptyLock();

/** The items with no photo and no shape, by catalog, each with the reason. */
const NO_PICTURE: Readonly<Record<string, string>> = {
  "std:anchor-M10-wedge": "its data gives its thread alone",
};

/**
 * Forseti's connectors that can be drawn without a photo, and how. Worked out from the catalog's
 * own files with a separate script, by the rules of docs/notes/butt-connectors-3d-plan.md (§4) and
 * the contract in docs/ux/contracts.md, and not from what AluKit draws (bc):
 *
 * - CN30-01, CN30-01R, CN40-01, CN45-01 and CN50-01 are pins: each gives its head's diameter
 *   and height, and its neck's diameter.
 * - The eight CT38s, three CT75s and CTP01-01 give an L shape whose every size is printed or
 *   measured on a vector drawing; the four CT100s one with estimates, read off raster drawings.
 * - PLU40-01 gives a box, and no shape.
 * - None of the other 78 gives a head, a shape or a box.
 */
const DRAWN_CONNECTORS: Readonly<Record<string, "partial" | "parametric" | "estimated" | "box">> = {
  "forseti:CN30-01": "partial",
  "forseti:CN30-01R": "partial",
  "forseti:CN40-01": "partial",
  "forseti:CN45-01": "partial",
  "forseti:CN50-01": "partial",
  "forseti:CT100-286": "estimated",
  "forseti:CT100-388": "estimated",
  "forseti:CT100-788": "estimated",
  "forseti:CT100-888": "estimated",
  "forseti:CT38-03": "parametric",
  "forseti:CT38-06": "parametric",
  "forseti:CT38-07": "parametric",
  "forseti:CT38-08": "parametric",
  "forseti:CT38-09": "parametric",
  "forseti:CT38-09-PP": "parametric",
  "forseti:CT38-11-4": "parametric",
  "forseti:CT38-11-24": "parametric",
  "forseti:CT75-05": "parametric",
  "forseti:CT75-06": "parametric",
  "forseti:CT75-07": "parametric",
  "forseti:CTP01-01": "parametric",
  "forseti:PLU40-01": "box",
};

/** How many of each catalog's items of each kind their cards show in each way. */
const WITH_PHOTOS = {
  forseti: {
    accessory: { item: 18, product: 133 },
    bar: { item: 26, product: 4, drawing: 1 },
    carriage: { product: 8 },
    connector: { item: 29, product: 71 },
    fastener: { item: 6, product: 229 },
    generic: { item: 152, product: 345 },
    panel: { item: 2, product: 10 },
  },
  std: { bar: { drawing: 9 }, fastener: { drawing: 9, none: 1 } },
  "ref-hiwin": { bar: { drawing: 4 }, carriage: { drawing: 8 } },
} as const;
const WITHOUT_PHOTOS = {
  ...WITH_PHOTOS,
  forseti: {
    accessory: { none: 151 },
    bar: { drawing: 31 },
    carriage: { drawing: 8 },
    connector: { drawing: 22, none: 78 },
    fastener: { drawing: 99, none: 136 },
    generic: { none: 497 },
    panel: { none: 12 },
  },
} as const;
const TOTAL = { forseti: 1034, std: 19, "ref-hiwin": 12 } as const;
type Id = keyof typeof TOTAL;
const IDS = Object.keys(TOTAL) as Id[];

type Shown = { e: ListedEntry; list: Picture; card: Picture; pictured: Pictured };
const shown = new Map<Id, Shown[]>();
const shownWithPhotos = new Map<Id, Shown[]>();
const photos = new Photos(photoDir(BUILTIN_DIR, {}));

/** What the list and the card show of every item of a catalog, as the server answers them. */
async function show(id: Id, photos: Photos): Promise<Shown[]> {
  const { set } = await openCatalog(join(BUILTIN_DIR, id), { cwd: BUILTIN_DIR });
  const entries = catalogIndex(set, LOCK).filter((e) => e.catalog === id);
  const index = await photos.index(id);
  const photo = (e: { id: string }) => index.get(localId(e.id) ?? "");
  return listed(entries, set, LOCK, { photo }).map((e) => {
    const card = itemCard(e.id, set, LOCK, entries, undefined, photo);
    if (!card) throw new Error(`no card of ${e.id}`);
    const inList: Pictured = { ...e, ...(e.thumb ? { section: e.thumb } : {}) };
    const onCard: Pictured = {
      ...card,
      kind: e.kind,
      name: e.name,
      ...(e.fidelity ? { fidelity: e.fidelity } : {}),
    };
    return {
      e,
      pictured: onCard,
      list: listPicture(inList, false),
      card: cardPicture(onCard, false),
    };
  });
}

beforeAll(async () => {
  const none = new Photos(() => undefined);
  for (const id of IDS) {
    shown.set(id, await show(id, none));
    shownWithPhotos.set(id, await show(id, photos));
  }
});

const of = (id: Id) => shown.get(id) as Shown[];

/** How many of each kind are shown in each way: a photo of the item or its product, or not. */
function tally(all: readonly Shown[]): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  for (const { e, card } of all) {
    const how = card.how === "photo" ? card.photo.shows : card.how;
    const kind = out[e.kind] ?? {};
    kind[how] = (kind[how] ?? 0) + 1;
    out[e.kind] = kind;
  }
  return out;
}

describe("every built-in item is shown by something, without photos", () => {
  it.each(IDS)("answers for every item of %s, each once", (id) => {
    const all = of(id);
    const file = JSON.parse(readFileSync(join(BUILTIN_DIR, id, "catalog.json"), "utf8")) as {
      items: Record<string, unknown>;
    };
    const wanted = Object.keys(file.items).map((code) => `${id}:${code}`);
    expect(wanted).toHaveLength(TOTAL[id]);
    expect(all.map((s) => s.e.id).sort()).toEqual(wanted.sort());
    expect(tally(all)).toEqual(WITHOUT_PHOTOS[id]);
  });

  it.each(IDS)("shows each item of %s by its section, its drawing, or its kind's", (id) => {
    for (const { e, list, card, pictured } of of(id)) {
      expect(list.how, e.id).not.toBe("photo");
      // A bar is its section in the list and a piece of it on the card, always.
      if (e.kind === "bar") {
        expect([list.how, card.how], e.id).toEqual(["section", "drawing"]);
      } else {
        expect(list, e.id).toEqual(card);
      }
      // Each connector is drawn as the list above says, or not at all.
      if (e.kind === "connector") {
        const drawn =
          card.how === "drawing" && card.figure.kind === "connector"
            ? card.figure.drawing.fidelity
            : card.how;
        expect(drawn, e.id).toBe(DRAWN_CONNECTORS[e.id] ?? "none");
      }
      if (card.how === "drawing") {
        expect(figureDrawing(card.figure).paths.length, e.id).toBeGreaterThan(0);
      }
      const text = caption(pictured, card);
      expect(text, e.id).toMatch(card.how === "none" ? /^No picture/ : /^Drawing/);
    }
  });

  it("has every connector listed as drawn, and 100 connectors to check", () => {
    const connectors = IDS.flatMap(of).filter((s) => s.e.kind === "connector");
    expect(connectors).toHaveLength(100);
    expect(connectors.map((s) => s.e.id)).toEqual(
      expect.arrayContaining(Object.keys(DRAWN_CONNECTORS)),
    );
  });

  it("draws every std and ref-hiwin item but those listed, with a reason each", () => {
    const none = (["std", "ref-hiwin"] as const).flatMap((id) =>
      of(id)
        .filter((s) => s.card.how === "none")
        .map((s) => s.e.id),
    );
    expect(none).toEqual(Object.keys(NO_PICTURE));
    expect(of("std").filter((s) => s.card.how === "drawing")).toHaveLength(18);
    expect(of("ref-hiwin").filter((s) => s.card.how === "drawing")).toHaveLength(12);
  });

  it("uses only lengths the data gives: each turned part's figure comes from its item", async () => {
    const { set } = await openCatalog(join(BUILTIN_DIR, "std"), { cwd: BUILTIN_DIR });
    const items = set.catalogs.get("std")?.items;
    const figures = of("std").filter(
      (s) => s.card.how === "drawing" && s.card.figure.kind === "turned",
    );
    expect(figures.length).toBeGreaterThan(0);
    for (const { e } of figures) {
      const item = items?.get(localId(e.id) ?? "")?.item as Item & { dims?: object };
      expect(Object.keys(item.dims ?? {}).length, e.id).toBeGreaterThan(0);
    }
  });
});

describe("every built-in item is shown by something, with the catalog's photos", () => {
  it.each(IDS)(
    "shows each item of %s by a photo, a drawing, or a listed reason for neither",
    async (id) => {
      const all = shownWithPhotos.get(id) as Shown[];
      expect(all.map((s) => s.e.id)).toEqual(of(id).map((s) => s.e.id));
      expect(all).toHaveLength(TOTAL[id]);
      expect(tally(all)).toEqual(WITH_PHOTOS[id]);
      for (const { e, list, card, pictured } of all) {
        if (card.how === "none") expect(NO_PICTURE, e.id).toHaveProperty([e.id]);
        if (card.how !== "photo") continue;
        // What is listed can be served, and its label claims no more than it shows.
        const file = await photos.read(id, localId(e.id) ?? "");
        expect([file?.type, file?.v], e.id).toEqual(["image/webp", card.photo.v]);
        expect(caption(pictured, card), e.id).toMatch(
          card.photo.shows === "item"
            ? /^Photo of this item.*\. It may show more or less than you get\.$/
            : /may show another size, colour or version, and more or less than you get\.$/,
        );
        // In the list, a bar's section is what tells it from the others.
        expect(list.how, e.id).toBe(e.kind === "bar" ? "section" : "photo");
      }
    },
  );

  it("has neither for exactly the items listed, in all three catalogs", () => {
    const all = IDS.flatMap((id) => shownWithPhotos.get(id) as Shown[]);
    expect(all).toHaveLength(1034 + 19 + 12);
    const none = all.filter((s) => s.card.how === "none").map((s) => s.e.id);
    expect(none).toEqual(Object.keys(NO_PICTURE));
  });
});
