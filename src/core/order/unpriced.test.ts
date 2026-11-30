import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { Offer } from "#catalog/schema/offers.ts";
import { bom } from "../bom/bom.ts";
import { cutList } from "../cutlist/cutlist.ts";
import { cutListMarkdown } from "../cutlist/format.ts";
import { derive } from "../derive/derive.ts";
import { type ItemSource, type OfferInfo, offerInfo } from "../items.ts";
import { openProject } from "../project/open.ts";
import { FIXTURES, mergePatch } from "../testing.ts";
import { type Order, order } from "./order.ts";
import { fromPrice } from "./price.ts";

/**
 * A price an offer does not give (docs/notes/zero-price.md), on tests/fixtures/order with some
 * items' offers replaced. Each replacement goes through `offerInfo`, which reads a lock's offers
 * and a live catalog's alike.
 */

let base: unknown;
let items: ItemSource;
beforeAll(async () => {
  const p = await openProject(join(FIXTURES, "order"));
  expect(p.diagnostics).toEqual([]);
  base = p.raw;
  items = p.items;
});

type Price = Record<string, unknown>;

/** An offer of `test-order:<code>` as offers.json writes it. */
function offer(code: string, key: string, price: Price, extra: Record<string, unknown> = {}) {
  const { supplier = "shop-a", currency = "BRL", ...rest } = extra;
  return offerInfo({ id: "test-order", vendor: "shop-a", currency: currency as string }, key, {
    item: code,
    supplier,
    price: { sale_minor: null, per: "unit", read: "2026-11-26", src: "src", ...price },
    ...rest,
  } as Offer);
}

/** The fixture's items, with the offers of one of them replaced. */
function selling(code: string, offers: OfferInfo[]): ItemSource {
  const sorted = [...offers].sort((a, b) => (a.sku < b.sku ? -1 : 1));
  return {
    ...items,
    item: (ref) => items.item(ref),
    material: (ref) => items.material(ref),
    offers: (id) => (id === `test-order:${code}` ? sorted : items.offers(id)),
  };
}

function build(patch: unknown, source: ItemSource) {
  const derived = derive(mergePatch(base, patch), source);
  const cl = cutList({ derived, items: source });
  const b = bom({ derived, items: source });
  const o = order({
    derived,
    items: source,
    bom: b,
    cutList: cl,
    diagnostics: [...derived.diagnostics, ...cl.diagnostics, ...b.diagnostics],
    asOf: "2026-11-26",
  });
  return { cl, o };
}

const lines = (o: Order, code: string) =>
  o.suppliers.flatMap((s) => s.lines.filter((l) => l.item === `test-order:${code}`));
const bought = (o: Order, code: string) =>
  lines(o, code).map((l) => [l.sku, l.qty, l.likely_minor]);
const reasons = (o: Order, rule: string) =>
  o.suppliers.flatMap((s) => s.reasons.filter((r) => r.rule === rule).map((r) => r.message));

const NONE = { regular_minor: { v: 0, src: "src" } };
const need = (code: string, qty: number, extra: object = {}) => ({
  parts: { p1: null, p3: { item: `test-order:${code}`, qty, unplaced: true, why: "x" } },
  ...extra,
});

describe("an offer with no price beside one with a price", () => {
  it("is not chosen, however many units its pack holds", () => {
    const source = selling("SCR-O", [
      offer("SCR-O", "P10", NONE, { pack: 10 }),
      offer("SCR-O", "P50", { regular_minor: 2700 }, { pack: 50 }),
    ]);
    const { o } = build(need("SCR-O", 37), source);
    expect(bought(o, "SCR-O")).toEqual([["P50", 1, 2700]]);
    expect(o.status).toBe("READY");
  });

  it("is still bought when the project chooses it, and holds the order", () => {
    const source = selling("SCR-O", [
      offer("SCR-O", "P10", NONE, { pack: 10 }),
      offer("SCR-O", "P50", { regular_minor: 2700 }, { pack: 50 }),
    ]);
    const { o } = build(
      need("SCR-O", 37, { order: { "test-order:SCR-O": { offer: "P10" } } }),
      source,
    );
    expect(bought(o, "SCR-O")).toEqual([["P10", 4, undefined]]);
    expect(reasons(o, "missing-price")).toEqual([
      "test-order:SCR-O, offer test-order:P10: no price",
    ]);
    expect(o.totals.unpriced).toBe(1);
  });

  it("gives way to a price with no exchange rate, which a rate would fix", () => {
    const source = selling("SCR-O", [
      offer("SCR-O", "A", NONE),
      offer("SCR-O", "B", { regular_minor: 300 }, { currency: "USD", supplier: "shop-us" }),
    ]);
    const { o } = build(need("SCR-O", 2), source);
    expect(lines(o, "SCR-O").map((l) => l.sku)).toEqual(["B"]);
    expect(reasons(o, "missing-price")).toEqual(["test-order:B: no exchange rate for USD"]);
  });

  it("is a kit not chosen for an item sold only in kits", () => {
    const kit = (key: string, price: Price) =>
      offer("BOX-O", key, price, { kit: [{ item: "BOX-O", qty: 2 }] });
    const both = selling("BOX-O", [kit("K1", NONE), kit("K2", { regular_minor: 3000 })]);
    expect(bought(build(need("BOX-O", 2), both).o, "BOX-O")).toEqual([["K2", 1, 3000]]);
    const alone = build(need("BOX-O", 2), selling("BOX-O", [kit("K1", NONE)])).o;
    expect(bought(alone, "BOX-O")).toEqual([["K1", 1, undefined]]);
    expect(reasons(alone, "missing-price")).toEqual([
      "test-order:BOX-O, offer test-order:K1: no price",
    ]);
  });
});

describe("the price basis, with one of the two prices not given", () => {
  const on = (price_basis: string, price: Price) =>
    build(need("OLD-O", 1, { price_basis }), selling("OLD-O", [offer("OLD-O", "X", price)])).o;

  it.each(["regular", "sale", "lowest"])("takes no sale price of 0 (%s)", (basis) => {
    for (const sale_minor of [0, { v: 0, src: "src" }]) {
      const o = on(basis, { regular_minor: 1200, sale_minor });
      expect(bought(o, "OLD-O")).toEqual([["X", 1, 1200]]);
      expect(lines(o, "OLD-O")[0]).not.toHaveProperty("on_sale");
    }
  });

  it("takes a sale price whose regular price is not given only where the project takes sales", () => {
    for (const regular_minor of [null, 0]) {
      const price = { regular_minor, sale_minor: 900 };
      expect(bought(on("regular", price), "OLD-O")).toEqual([["X", 1, undefined]]);
      for (const basis of ["sale", "lowest"]) {
        expect(bought(on(basis, price), "OLD-O")).toEqual([["X", 1, 900]]);
        expect(lines(on(basis, price), "OLD-O")[0]?.on_sale).toBe(true);
      }
    }
  });

  it.each(["regular", "sale", "lowest"])("has no price when neither is given (%s)", (basis) => {
    const o = on(basis, { regular_minor: null, sale_minor: 0 });
    expect(reasons(o, "missing-price")).toEqual(["test-order:OLD-O, offer test-order:X: no price"]);
  });
});

describe("bars", () => {
  const cut = { mode: "cut", min_mm: 40, max_mm: 3000, tol_mm: 1, res_mm: 1, step_mm: 10 };
  const bar = (key: string, price: Price, sale: object) =>
    offer("FLAT-O", key, { per: "m", ...price }, { sale, options: { finish: "raw" } });

  it("are cut by the offer with a price, and still cut, unpriced, when none has one", () => {
    const priced = build(
      {},
      selling("FLAT-O", [bar("A", NONE, cut), bar("B", { regular_minor: 5000 }, cut)]),
    );
    expect(priced.cl.groups[0]?.offer).toBe("test-order:B");
    expect(priced.o.status).toBe("READY");

    const alone = build({}, selling("FLAT-O", [bar("A", NONE, cut)]));
    const g = alone.cl.groups[0];
    // What is cut does not depend on a price: the same lengths, ordered and billed the same.
    expect([g?.mode, g?.offer]).toEqual(["cut", "test-order:A"]);
    expect(g?.lines).toEqual(priced.cl.groups[0]?.lines);
    expect(alone.cl.oldest_read).toBeNull();
    expect(lines(alone.o, "FLAT-O")[0]).not.toHaveProperty("likely_minor");
    expect(reasons(alone.o, "missing-price")).toEqual([
      // With its options, as every reason that names a line's item.
      "test-order:FLAT-O (finish raw), offer test-order:A: no price",
    ]);
  });

  const stock = (key: string, length_mm: number, price: Price) =>
    bar(key, { per: "bar", ...price }, { mode: "stock", length_mm });

  it("nest into stock with a price first, and say which stock bars have none", () => {
    const priced = build(
      {},
      selling("FLAT-O", [stock("S1", 2000, NONE), stock("S2", 2000, { regular_minor: 900 })]),
    );
    const g = priced.cl.groups[0];
    expect([g?.stock?.map((b) => b.sku), g?.cost_minor]).toEqual([["test-order:S2"], 900]);
    expect(g).not.toHaveProperty("unpriced");
    expect(priced.o.status).toBe("READY");

    const alone = build({}, selling("FLAT-O", [stock("S1", 2000, NONE)]));
    const h = alone.cl.groups[0];
    expect(h?.stock?.map((b) => [b.sku, b.pieces.length])).toEqual([["test-order:S1", 2]]);
    expect(h?.stock?.[0]).not.toHaveProperty("price_minor");
    expect([h?.cost_minor, h?.unpriced]).toEqual([0, 1]);
    const md = cutListMarkdown(alone.cl);
    expect(md).toContain("| 1: test-order:S1 | 2000.00 | no price |");
    expect(md).toContain("1 stock bar has no price and is left out.");
    expect(lines(alone.o, "FLAT-O")[0]).not.toHaveProperty("likely_minor");
    expect(reasons(alone.o, "missing-price")).toEqual([
      "test-order:FLAT-O (finish raw), offer test-order:S1: no price",
    ]);
  });
});

describe("what does not depend on the price is still said of an offer without one", () => {
  it("is out of stock", () => {
    const source = selling("OLD-O", [offer("OLD-O", "X", NONE, { in_stock: false })]);
    const { o } = build(need("OLD-O", 1, { order_rules: { "missing-price": "warn" } }), source);
    expect(reasons(o, "out-of-stock")).toEqual([
      "test-order:X: out of stock as read on 2026-11-26",
    ]);
    expect(o.suppliers.find((s) => s.supplier === "shop-a")?.status).toBe("BLOCKED");
  });

  it("is selected by a price band, which is then no misspelling", () => {
    const source = selling("OLD-O", [offer("OLD-O", "X", NONE)]);
    const band = { item: "test-order:OLD-O", low_pct: -10, high_pct: 10, src: "est" };
    const { o } = build(need("OLD-O", 1, { price_bands: [band] }), source);
    expect(o.diagnostics.filter((d) => d.code === "price-band")).toEqual([]);
    expect(reasons(o, "missing-price")).toHaveLength(1);
  });

  it("is not stale, and dates no output: no price of it is used", () => {
    const source = selling("OLD-O", [offer("OLD-O", "X", { ...NONE, read: "2026-01-01" })]);
    const { o } = build(need("OLD-O", 1), source);
    expect(reasons(o, "stale-price")).toEqual([]);
    expect(o.oldest_read).toBe("2026-11-26");
  });
});

describe("what is a price stays one", () => {
  it("is one minor unit, or a quote whose low is 0", () => {
    for (const regular_minor of [1, { v: 500, low: 0, high: 900 }]) {
      const source = selling("OLD-O", [offer("OLD-O", "X", { regular_minor })]);
      const { o } = build(need("OLD-O", 1), source);
      expect(reasons(o, "missing-price")).toEqual([]);
      expect(o.status).toBe("READY");
      expect(lines(o, "OLD-O")[0]?.likely_minor).toBeGreaterThan(0);
    }
  });

  it("is a 0 a person gives a project's own item, with its source", () => {
    const own = (price_minor: unknown) =>
      build(
        {
          items: {
            offcut: {
              kind: "generic",
              name: "Offcut already here",
              supplier: "shop-a",
              price_minor,
            },
          },
          parts: { p9: { item: "project:offcut", qty: 1, unplaced: true, why: "x" } },
        },
        items,
      ).o;
    const free = own({ v: 0, src: "src", ref: "in the workshop" });
    const line = free.suppliers.flatMap((s) => s.lines).find((l) => l.item === "project:offcut");
    expect([line?.unit_price_minor, line?.likely_minor]).toEqual([0, 0]);
    expect([free.status, free.totals.unpriced]).toEqual(["READY", 0]);
    // A bare number is an estimate, as any price of a project's own item (§4.8).
    expect(reasons(own(0), "est-price")).toEqual(["project:offcut: its price is an estimate"]);
  });

  it("is a 0 cost line that covers a catalog item, the way to say it is already here", () => {
    const source = selling("OLD-O", [offer("OLD-O", "X", NONE)]);
    const { o } = build(
      need("OLD-O", 1, {
        costs: [
          {
            id: "K1",
            label: "already in the workshop",
            kind: "other",
            low_minor: 0,
            likely_minor: 0,
            high_minor: 0,
            src: "src",
            covers: { items: ["test-order:OLD-O"] },
          },
        ],
      }),
      source,
    );
    expect(reasons(o, "missing-price")).toEqual([]);
    expect([o.status, o.totals.unpriced]).toEqual(["READY", 0]);
    expect(lines(o, "OLD-O")[0]?.covered_by).toBe("K1");
  });
});

describe("the catalog's from price", () => {
  it("is the lowest price an offer gives, never one it does not give", () => {
    const none = offer("OLD-O", "A", NONE);
    const dear = offer("OLD-O", "B", { regular_minor: 1200 });
    expect(fromPrice([none, dear])).toEqual({ minor: 1200, currency: "BRL", per: "unit" });
    expect(fromPrice([none])).toBeUndefined();
    // An offer with no price is in no currency to compare.
    const usd = offer("OLD-O", "C", NONE, { currency: "USD" });
    expect(fromPrice([usd, dear])).toEqual({ minor: 1200, currency: "BRL", per: "unit" });
  });
});
