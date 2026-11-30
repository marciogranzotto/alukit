import type { CatalogEntry } from "#catalog/search.ts";
import type { OfferCard } from "../../server/catalog.ts";
import { money } from "../format.ts";

/**
 * Prices in the catalog's words (§8, "zp"): a price that is not given is said, never shown as
 * 0.00. Owner: S2.
 */

/**
 * A row's price: the lowest an item is sold at, "no price" when its offers give none, and nothing
 * when no single price says it (nothing sells it, or it is sold only in kits).
 */
export function fromWords(e: Pick<CatalogEntry, "from" | "no_price">): string | undefined {
  if (e.from) {
    const currency = e.from.currency ? ` ${e.from.currency}` : "";
    return `from ${money(e.from.minor)}${currency}/${e.from.per === "m" ? "m" : "unit"}`;
  }
  return e.no_price ? "no price" : undefined;
}

/** An offer's price on its item's card, and its sale price when it has one. */
export function offerPrice(o: Pick<OfferCard, "price" | "currency">): {
  price: string;
  sale?: string;
} {
  const { regular_minor, sale_minor, per } = o.price;
  const sale =
    sale_minor === null
      ? {}
      : { sale: `sale ${money(sale_minor)}${o.currency ? ` ${o.currency}` : ""}` };
  if (regular_minor !== null) {
    return { price: `${money(regular_minor)} ${o.currency ?? ""}/${per}`, ...sale };
  }
  return { price: sale_minor === null ? "no price" : "no regular price", ...sale };
}
