import { describe, expect, it } from "vitest";
import { fromWords, offerPrice } from "./price.ts";

/** What the catalog's rows and cards say of prices (docs/notes/zero-price.md). */

describe("a list row", () => {
  it("gives the lowest price, says when no offer gives one, and nothing when nothing sells it", () => {
    expect(fromWords({ from: { minor: 2753, currency: "BRL", per: "unit" } })).toBe(
      "from 27.53 BRL/unit",
    );
    expect(fromWords({ from: { minor: 12650, currency: "BRL", per: "m" } })).toBe(
      "from 126.50 BRL/m",
    );
    expect(fromWords({ no_price: true })).toBe("no price");
    expect(fromWords({})).toBeUndefined();
  });
});

describe("an offer on an item's card", () => {
  const offer = (regular_minor: number | null, sale_minor: number | null = null) => ({
    currency: "BRL",
    price: { regular_minor, sale_minor, per: "unit", read: "2026-11-26" },
  });

  it("gives its price and its sale price", () => {
    expect(offerPrice(offer(2753))).toEqual({ price: "27.53 BRL/unit" });
    expect(offerPrice(offer(2753, 2000)).sale).toBe("sale 20.00 BRL");
  });

  it("says it has no price, never 0.00", () => {
    expect(offerPrice(offer(null))).toEqual({ price: "no price" });
    expect(offerPrice(offer(null, 2000))).toEqual({
      price: "no regular price",
      sale: "sale 20.00 BRL",
    });
  });
});
