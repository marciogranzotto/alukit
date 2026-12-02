import {
  type BuiltSection,
  buildSection,
  type CatalogSet,
  computedSrc,
  generatorContext,
} from "#catalog/link.ts";
import { type LoadedSection, splitRef } from "#catalog/load.ts";
import type { Face, Minor, Src } from "#catalog/schema/common.ts";
import { type GrooveDim, mergeGroove } from "#catalog/schema/groove.ts";
import type { BarItem, Item } from "#catalog/schema/items.ts";
import type { Offer } from "#catalog/schema/offers.ts";
import { isValuedObject, num } from "#catalog/schema/valued.ts";
import { GENERATORS } from "#catalog/sections/generators/index.ts";
import { sectionProperties } from "./section-properties.ts";
import type { V3 } from "./vec.ts";

/**
 * What derive needs from catalogs: items by full id, bar sections built, and offers. Derive
 * reads only this interface. M3a backs it with live catalogs (`catalogItems`); M3b's lock file
 * (§4.13) implements the same interface, so derive never reads live catalogs once a lock exists.
 */

/**
 * A section's groove, with its dimensions where they are known (§3.3, §4.5): its groove type's,
 * with the section's own over them (after the round-4 acceptance, F9).
 */
export interface BarGroove {
  face: Face;
  at_mm: number;
  /** Its groove type, as a full id (`test:c8`), when known. */
  type?: string;
  /** The lip's thickness: a T-nut's grip counts the grooved layer to it (§4.5). */
  lip_mm?: number;
  /** The opening's width at the face: a head seated over it bears only on the lips. */
  opening_mm?: number;
  /**
   * The groove's depth from the face, and its chamber's width under the lips: the room a screw
   * head (and a T-nut seat) under the lips needs (after the alternative frame's acceptance, F2b).
   */
  depth_mm?: number;
  undercut_mm?: number;
  /** Where the chamber starts to narrow, and its width at `depth_mm`, when it does (§3.3). */
  taper_from_mm?: number;
  bottom_mm?: number;
  /** A lip whose underside is a hook narrower than the chamber, and the face wall beyond it (F8). */
  hook_mm?: number;
  wall_mm?: number;
  /**
   * The dimensions the section's own drawing does not give reliably (F9): the values above keep
   * the groove type's for them, which no judgement under the lips rests on. `why`: the section's
   * word on it.
   */
  unread?: readonly GrooveDim[];
  why?: string;
}

/** A mass with the provenance of the value it came from (§3.5's authority rule). */
export interface MassInfo {
  v: number;
  /**
   * `src`, `meas` or `est` as published; when computed from an area and a density, `calc`, or the
   * provenance of the section's computed area when nothing published it (`est` for a traced
   * outline, *2.3*).
   */
  src: Src;
}

export interface BarItemInfo {
  /** Full item id. */
  id: string;
  name: string;
  shape: string;
  /** Full section id. */
  sectionId: string;
  section: BuiltSection;
  /** A parametric section's generator params, for `sec()` (§4.9); empty otherwise. */
  sectionParams: Readonly<Record<string, number>>;
  options: Readonly<Record<string, readonly string[]>>;
  /** The system, as a full id (`test:s40-c8`): what fits it (§3.3). */
  system?: string;
  /** The section's grooves, with their lips. */
  grooves: readonly BarGroove[];
  /** Mass per metre by §3.5's authority rule; undefined when nothing gives one. */
  mass_kg_per_m?: MassInfo;
  /** A threaded rod's thread (`M10`). */
  thread?: string;
}

export interface SaleInfo {
  mode: "cut" | "stock";
  /** cut */
  min_mm?: number;
  max_mm?: number;
  res_mm?: number;
  step_mm?: number;
  min_bill_mm?: number;
  bill?: "piece" | "line";
  /** stock */
  length_mm?: number;
  /**
   * stock, rails: the end distance at both ends of the stock length as the maker drills it
   * (§3.2, §4.7). Linking fills it with the centred layout's, tagged `est`, when the seller
   * does not state it.
   */
  factory_E_mm?: number;
}

/**
 * One of an offer's prices (§3.2), in minor units of the offer's currency. A valued field with
 * `low` and `high` is a quoted range (draft 2.1): it gives an order line its low and high, and no
 * price band applies (§4.11).
 */
export interface PriceField {
  v: number;
  low?: number;
  high?: number;
  /** The valued field's own provenance, else the price's. */
  src: Src;
}

export interface OfferPrice {
  /**
   * null when the source gives no price. An unknown price is never 0: a line bought at it has no
   * price (`missing-price`, §5.5), and no choice of offers compares it (§5.4; "zp").
   */
  regular: PriceField | null;
  /** null when there is no sale. */
  sale: PriceField | null;
  /** What a price is for: one offer unit (a pack, a kit), a metre, a whole bar. */
  per: "unit" | "m" | "bar";
  /** The date the price was read. */
  read: string;
}

/** A kit's content (§3.2): the first entry is the kit's main item. */
export interface KitEntry {
  /** Full item id. */
  item: string;
  qty: number;
  opt: Readonly<Record<string, string>>;
}

export interface OfferInfo {
  /** `<catalog>:<key>`: the offer's key in its catalog's offers.json. */
  sku: string;
  /** The SKU to order: the offer's `sku` when its key is not the SKU (M2a #8), else its key. */
  code: string;
  supplier: string;
  currency?: string;
  options: Readonly<Record<string, string>>;
  /** Units of the item per offer: 1 unless a pack. */
  pack: number;
  kit?: readonly KitEntry[];
  sale?: SaleInfo;
  price: OfferPrice;
  /** As read; absent when the source does not say. */
  in_stock?: boolean;
}

/**
 * A project item (design §4.8) as derive and the outputs read it: the fields of the catalog
 * envelope that apply to it, and its box and datums in its own frame (§3.2), so it is placed,
 * borne on and counted like a catalog item. Its mass is computed (a plate, a bent angle) or
 * entered (a placeholder, a generic item). The full resolution, holes and blank included, is
 * `ResolvedProjectItem` (project-items/resolve.ts).
 */
export interface ProjectItemView {
  kind: "plate" | "bent-angle" | "generic" | "placeholder";
  name: string;
  /** Project items have no options. */
  options?: undefined;
  material?: string;
  prov: { src: Src };
  mass_kg?: MassInfo;
  bbox_mm?: readonly [V3, V3];
  datums?: Readonly<Record<string, V3>>;
}

/** An item from a catalog, or one of the project's own. */
export type AnyItem = Item | ProjectItemView;

export type ItemLookup =
  | { ok: true; id: string; item: AnyItem; bar?: BarItemInfo }
  | { ok: false; message: string };

/** A catalog material as project items read it (§3.3): its density, for a computed mass. */
export interface MaterialInfo {
  /** Full id. */
  id: string;
  name?: string;
  density_kg_per_m3?: number;
}

export interface ItemSource {
  /** An item by full id (`<catalog>:<code>`). */
  item(ref: string): ItemLookup;
  /** Every offer of an item, by SKU order. */
  offers(itemId: string): readonly OfferInfo[];
  /** A material by full id (`<catalog>:<id>`). */
  material(ref: string): MaterialInfo | undefined;
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Items from linked catalogs, with sections built once per item. */
export function catalogItems(set: CatalogSet): ItemSource {
  const cache = new Map<string, ItemLookup>();
  const offerCache = new Map<string, OfferInfo[]>();
  return {
    item(ref: string): ItemLookup {
      const hit = cache.get(ref);
      if (hit) return hit;
      const out = lookup(set, ref);
      cache.set(ref, out);
      return out;
    },
    offers(itemId: string): readonly OfferInfo[] {
      const hit = offerCache.get(itemId);
      if (hit) return hit;
      const out = set
        .offersOf(itemId)
        .map(({ catalog, sku, offer }) => offerInfo(catalog, sku, offer))
        .sort((a, b) => cmp(a.sku, b.sku));
      offerCache.set(itemId, out);
      return out;
    },
    material(ref: string): MaterialInfo | undefined {
      if (!ref.includes(":")) return undefined;
      const found = set.get("material", ref, "");
      if (!found) return undefined;
      const m = found.value;
      return {
        id: found.id,
        ...(m.name !== undefined ? { name: m.name } : {}),
        ...(m.density_kg_per_m3 !== undefined
          ? { density_kg_per_m3: num(m.density_kg_per_m3) }
          : {}),
      };
    },
  };
}

/** A catalog's identity as its offers need it: its id, vendor and currency. */
export interface OfferHome {
  id: string;
  vendor?: string;
  currency?: string;
}

/**
 * A price as a valued field (§2), where a bare number takes the price's provenance; null when the
 * source gives none. An offer's 0 is no price either (§3.2, "zp"): a shop lists 0 where it has
 * none, and catalogs and locks written before `null` hold that 0. Every reader of an offer's
 * price, live or locked, gets it from here, so none of them sees the 0.
 */
function priceField(x: Minor | null, src: Src): PriceField | null {
  if (x === null || num(x) === 0) return null;
  if (!isValuedObject(x)) return { v: x as number, src };
  return {
    v: x.v,
    ...(x.low !== undefined ? { low: x.low } : {}),
    ...(x.high !== undefined ? { high: x.high } : {}),
    src: x.src ?? src,
  };
}

/**
 * An offer as derive and the order list read it, from its entry in a catalog's offers.json: full
 * ids for the SKU and a kit's contents, the supplier (the catalog's vendor by default, §3.2), and
 * both prices with their provenance and quoted ranges. The lock file (§4.13) pins the same entries,
 * so whichever source backs an `ItemSource`, the order list prices from this one shape.
 */
export function offerInfo(home: OfferHome, key: string, offer: Offer): OfferInfo {
  const s = offer.sale;
  const sale: SaleInfo | undefined =
    s === undefined
      ? undefined
      : s.mode === "cut"
        ? {
            mode: "cut",
            min_mm: s.min_mm,
            max_mm: s.max_mm,
            res_mm: s.res_mm,
            step_mm: s.step_mm,
            ...(s.min_bill_mm !== undefined ? { min_bill_mm: s.min_bill_mm } : {}),
            ...(s.bill !== undefined ? { bill: s.bill } : {}),
          }
        : {
            mode: "stock",
            length_mm: s.length_mm,
            ...(s.factory_E_mm !== undefined ? { factory_E_mm: num(s.factory_E_mm) } : {}),
          };
  const p = offer.price;
  return {
    sku: `${home.id}:${key}`,
    code: offer.sku ?? key,
    supplier: offer.supplier ?? home.vendor ?? home.id,
    ...(home.currency ? { currency: home.currency } : {}),
    options: offer.options ?? {},
    pack: offer.pack ?? 1,
    ...(offer.kit
      ? {
          kit: offer.kit.map((k) => ({
            item: fullRef(k.item, home.id),
            qty: k.qty,
            opt: k.options ?? {},
          })),
        }
      : {}),
    ...(sale ? { sale } : {}),
    price: {
      regular: priceField(p.regular_minor, p.src),
      sale: priceField(p.sale_minor, p.src),
      per: p.per,
      read: p.read,
    },
    ...(offer.in_stock !== undefined ? { in_stock: offer.in_stock } : {}),
  };
}

function lookup(set: CatalogSet, ref: string): ItemLookup {
  if (!ref.includes(":")) return { ok: false, message: `"${ref}" names no catalog` };
  const { catalog } = splitRef(ref, "");
  if (!set.catalogs.has(catalog)) {
    return { ok: false, message: `catalog "${catalog}" is not loaded (add it to "catalogs")` };
  }
  const found = set.get("item", ref, catalog);
  if (!found) return { ok: false, message: `no item ${ref}` };
  const item = found.value.item;
  if (item.kind !== "bar") return { ok: true, id: found.id, item };
  const ls = set.get("section", item.section, found.value.catalog);
  if (!ls) return { ok: false, message: `${found.id}: no section "${item.section}"` };
  const built = buildSection(set, ls.value);
  if ("problems" in built) {
    return { ok: false, message: `${found.id}: section ${ls.id}: ${built.problems.join("; ")}` };
  }
  const s = ls.value.section;
  const sectionParams: Record<string, number> = {};
  if (s.fidelity === "parametric") {
    for (const [k, v] of Object.entries(s.params as Record<string, unknown>)) {
      if (typeof v === "number") sectionParams[k] = v;
    }
  }
  const home = found.value.catalog;
  const system = item.system === undefined ? undefined : fullRef(item.system, home);
  const mass = barMass(set, item, home, ls.value, built);
  return {
    ok: true,
    id: found.id,
    item,
    bar: {
      id: found.id,
      name: item.name,
      shape: item.shape,
      sectionId: ls.id,
      section: built,
      sectionParams,
      options: item.options ?? {},
      ...(system ? { system } : {}),
      grooves: barGrooves(set, built, ls.value.catalog, system),
      ...(mass ? { mass_kg_per_m: mass } : {}),
      ...(item.thread ? { thread: item.thread } : {}),
    },
  };
}

/** A reference written in catalog `from`, as a full id. */
export function fullRef(ref: string, from: string): string {
  const { catalog, local } = splitRef(ref, from);
  return `${catalog}:${local}`;
}

/**
 * Each groove with its dimensions: its groove type's (the groove's own type, resolved in the
 * section's catalog, else the bar system's groove type), with the section's own over them (F9).
 */
function barGrooves(
  set: CatalogSet,
  built: BuiltSection,
  sectionCatalog: string,
  system: string | undefined,
): BarGroove[] {
  const sys = system ? set.get("system", system, "")?.value : undefined;
  const fallback =
    sys?.type === "tslot" ? fullRef(sys.groove, splitRef(system as string, "").catalog) : undefined;
  const own = built.own;
  return built.grooves.map((g) => {
    const type = g.type ? fullRef(g.type, sectionCatalog) : fallback;
    const gt = type ? set.get("groove", type, "")?.value : undefined;
    const dims: Omit<BarGroove, "face" | "at_mm" | "type" | "unread" | "why"> = gt
      ? {
          lip_mm: num(gt.lip_mm),
          opening_mm: num(gt.opening_mm),
          depth_mm: num(gt.depth_mm),
          undercut_mm: num(gt.undercut_mm),
          ...(gt.taper_from_mm !== undefined && gt.bottom_mm !== undefined
            ? { taper_from_mm: num(gt.taper_from_mm), bottom_mm: num(gt.bottom_mm) }
            : {}),
          ...(gt.hook_mm !== undefined && gt.wall_mm !== undefined
            ? { hook_mm: num(gt.hook_mm), wall_mm: num(gt.wall_mm) }
            : {}),
        }
      : {};
    return {
      face: g.face,
      at_mm: g.at_mm,
      ...(type ? { type } : {}),
      ...mergeGroove(dims, own),
      ...(own && own.unread.length > 0 ? { unread: own.unread } : {}),
      ...(own?.note ? { why: own.note } : {}),
    };
  });
}

/**
 * A bar's mass per metre (§3.5's authority rule): the published `mass_kg_per_m`, after
 * overrides; otherwise its area times its material's density, the area being the published
 * `area_mm2`, else the section's computed area when its `props_ok` is true. A parametric
 * section's computed area is its generator's closed form (exact); an outline's is the polygon's.
 * The mass is `calc`, calculated, from a published area; from a computed one it takes the
 * section's provenance (`computedSrc`): a traced outline's area, and so its mass, is `est`.
 */
function barMass(
  set: CatalogSet,
  item: BarItem,
  home: string,
  section: LoadedSection,
  built: BuiltSection,
): MassInfo | undefined {
  if (item.mass_kg_per_m !== undefined) {
    const m = item.mass_kg_per_m;
    return { v: num(m), src: (isValuedObject(m) ? m.src : undefined) ?? item.prov.src };
  }
  const density = item.material
    ? set.get("material", item.material, home)?.value.density_kg_per_m3
    : undefined;
  if (density === undefined) return undefined;
  let area: number | undefined;
  let src: Src = "calc";
  if (item.area_mm2 !== undefined) area = num(item.area_mm2);
  else if (built.props_ok) {
    const s = section.section;
    if (s.fidelity === "parametric") {
      area = GENERATORS[s.generator]?.closedForm(s.params, generatorContext(set, section)).area_mm2;
    } else area = sectionProperties([built.props]).area_mm2;
    src = computedSrc(built.fidelity);
  }
  if (area === undefined) return undefined;
  return { v: (area * num(density)) / 1e6, src };
}
