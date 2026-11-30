import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contentHash } from "#core/lock/pin.ts";
import { type Lock, LockFile, lockText } from "#core/lock/schema.ts";
import { capture } from "./testing.ts";

/**
 * An offer with no price is never free (docs/notes/zero-price.md). Through the CLI: the reported
 * case, a lock from before `null` that holds the shop's 0, and an item nothing sells at a price.
 */

const AT = ["--as-of", "2026-11-26"];

interface OrderJson {
  status: string;
  suppliers: {
    supplier: string | null;
    reasons: { rule: string; action: string; message: string; entities?: string[] }[];
    lines: {
      item: string;
      sku?: string;
      unit_price_minor?: number;
      likely_minor?: number;
    }[];
  }[];
  totals: { total: { likely_minor: number }; unpriced: number };
}

async function orderOf(dir: string) {
  const r = await capture(["order", dir, "--format", "json", ...AT]);
  return { code: r.code, err: r.err, order: JSON.parse(r.out) as OrderJson };
}

const lineOf = (o: OrderJson, item: string) =>
  o.suppliers.flatMap((s) => s.lines).find((l) => l.item === item);

const unplaced = (item: string, qty = 2) => ({
  cmd: "addPart",
  args: { item, qty, unplaced: true, why: "a test" },
});

/** A new project naming one catalog, with `batch` applied. */
async function project(catalog: string, batch: object[], root?: string): Promise<string> {
  const dir = join(root ?? (await mkdtemp(join(tmpdir(), "alukit-zero-"))), "project");
  const made = await capture(["new", dir, "--catalog", catalog, "--currency", "BRL"]);
  expect(made.code, made.err).toBe(0);
  const done = await capture(["do", dir, JSON.stringify(batch)]);
  expect(done.code, done.err).toBe(0);
  return dir;
}

/** The lock as written before `null`: each price the shop does not give, as its 0. */
async function writeOldLock(dir: string): Promise<{ text: string; zeros: number }> {
  const path = join(dir, "alukit.lock.json");
  const lock: Lock = LockFile.parse(JSON.parse(readFileSync(path, "utf8")));
  let zeros = 0;
  for (const e of Object.values(lock.offers)) {
    const price = e.offer.price as Record<string, unknown>;
    const regular = price.regular_minor as null | number | { v: number };
    if (regular !== null && (typeof regular === "number" ? regular : regular.v) !== 0) continue;
    const { note: _, ...rest } = price;
    e.offer.price = {
      ...rest,
      regular_minor: { v: 0, src: "src", note: "as the shop lists it" },
    } as typeof e.offer.price;
    e.hash = contentHash(e.offer);
    zeros++;
  }
  const text = lockText(lock);
  await writeFile(path, text);
  return { text, zeros };
}

describe("the reported case: 2 × forseti:CA40-01 beside 2 × forseti:CA40-02", () => {
  const parts = [unplaced("forseti:CA40-01"), unplaced("forseti:CA40-02")];

  it("buys CA40-01 at the price the shop sells it at, not at the 0 of its unpriced variation", async () => {
    const dir = await project("forseti", parts);
    const { code, order } = await orderOf(dir);
    // By hand from the shop's records: 2 × 27.53 (product 4736) + 2 × 24.41 = 103.88.
    expect(lineOf(order, "forseti:CA40-01")).toMatchObject({
      sku: "CA40-01",
      unit_price_minor: 2753,
      likely_minor: 5506,
    });
    expect(order.totals.total.likely_minor).toBe(5506 + 4882);
    expect(order.totals.unpriced).toBe(0);
    expect([order.status, code]).toEqual(["READY", 0]);
    const costs = await capture(["costs", dir, "--format", "json", ...AT]);
    expect(JSON.parse(costs.out).totals.total.likely_minor).toBe(10388);
  });

  it("blocks when the project chooses the unpriced variation, naming the item and the offer", async () => {
    const dir = await project("forseti", [
      ...parts,
      { cmd: "chooseOffer", args: { item: "forseti:CA40-01", offer: "CA40-01-00" } },
    ]);
    const { code, err, order } = await orderOf(dir);
    const line = lineOf(order, "forseti:CA40-01");
    expect(line?.sku).toBe("CA40-01-00");
    expect(line).not.toHaveProperty("likely_minor");
    expect(line).not.toHaveProperty("unit_price_minor");
    expect(order.totals.total.likely_minor).toBe(4882);
    expect(order.totals.unpriced).toBe(1);
    expect([order.status, code]).toEqual(["BLOCKED", 1]);
    expect(err).toBe(
      "BLOCKED forseti: missing-price: forseti:CA40-01, offer forseti:CA40-01-00: no price",
    );
  });

  it("gives the same from a lock that holds the 0, unchanged, and after lock update", async () => {
    const dir = await project("forseti", parts);
    const old = await writeOldLock(dir);
    expect(old.zeros).toBeGreaterThan(0);

    const before = await orderOf(dir);
    expect(lineOf(before.order, "forseti:CA40-01")).toMatchObject({
      sku: "CA40-01",
      likely_minor: 5506,
    });
    expect([before.order.status, before.code]).toEqual(["READY", 0]);
    expect(before.order.totals.total.likely_minor).toBe(10388);
    // Reading it changes nothing in it: no lock update was needed.
    expect(readFileSync(join(dir, "alukit.lock.json"), "utf8")).toBe(old.text);
    expect((await capture(["order", dir, "--frozen", ...AT])).code).toBe(0);

    const updated = await capture(["lock", "update", dir]);
    expect(updated.code, updated.err).toBe(0);
    expect(updated.out).toContain("changed offer forseti:CA40-01-00");
    const after = await orderOf(dir);
    expect(after.order.suppliers).toEqual(before.order.suppliers);
    expect(after.order.totals).toEqual(before.order.totals);
    expect(after.code).toBe(0);
  });
});

/** A catalog whose item A is offered once, at `price`, beside item B at 24.41. */
async function ownCatalog(price: unknown): Promise<{ root: string; catalog: string }> {
  const root = await mkdtemp(join(tmpdir(), "alukit-zero-"));
  const catalog = join(root, "own");
  await mkdir(catalog);
  const item = (name: string) => ({ kind: "generic", name, mass_kg: 0.1 });
  await writeFile(
    join(catalog, "catalog.json"),
    JSON.stringify({
      schema: "alukit.catalog/1",
      id: "own",
      name: "A catalog of its own (synthetic)",
      vendor: "shop",
      currency: "BRL",
      prov: { src: "est", note: "synthetic test data" },
      items: { A: item("Plate A"), B: item("Plate B"), C: item("Plate C, nobody sells") },
    }),
  );
  const offer = (code: string, regular_minor: unknown) => ({
    item: code,
    price: { regular_minor, per: "unit", read: "2026-11-26", src: "src" },
  });
  await writeFile(
    join(catalog, "offers.json"),
    JSON.stringify({
      schema: "alukit.offers/1",
      offers: { "A-1": offer("A", price), "B-1": offer("B", 2441) },
    }),
  );
  return { root, catalog };
}

describe("an item whose only offer gives no price", () => {
  it.each([
    ["the shop's 0, with its source", { v: 0, src: "src", note: "listed at 0" }],
    ["a bare 0", 0],
    ["null", null],
  ])("holds the order and is left out of the totals: %s", async (_, price) => {
    const { root, catalog } = await ownCatalog(price);
    const dir = await project(catalog, [unplaced("own:A"), unplaced("own:B")], root);
    const { code, err, order } = await orderOf(dir);
    expect(order.suppliers).toHaveLength(1);
    expect(order.suppliers[0]?.reasons).toEqual([
      {
        rule: "missing-price",
        action: "block",
        message: "own:A, offer own:A-1: no price",
        entities: ["own:A"],
        // As data, which the problem list words it from.
        offer: "own:A-1",
      },
    ]);
    expect(err).toBe("BLOCKED shop: missing-price: own:A, offer own:A-1: no price");
    expect(lineOf(order, "own:A")).not.toHaveProperty("likely_minor");
    expect(order.totals.total.likely_minor).toBe(4882);
    expect(order.totals.unpriced).toBe(1);

    // The exit code of any other blocked order: one with an item nobody sells.
    const other = await project(catalog, [unplaced("own:C")], join(root, "other"));
    const blocked = await orderOf(other);
    expect(blocked.order.status).toBe("BLOCKED");
    expect([order.status, code]).toEqual(["BLOCKED", blocked.code]);
    expect(code).toBe(1);

    // In the words every unpriced line has, in the order and the costs.
    const md = (await capture(["order", dir, ...AT])).out;
    expect(md).toContain("| no price |");
    expect(md).not.toMatch(/\| 0\.00 BRL \|/);
    for (const cmd of ["order", "costs"]) {
      expect((await capture([cmd, dir, ...AT])).out, cmd).toContain(
        "1 order line has no price and is left out.",
      );
    }
    const csv = (await capture(["order", dir, "--format", "csv", ...AT])).out;
    const [head, ...rows] = csv.split("\n").map((r) => r.split(","));
    const row = rows.find((r) => r[head?.indexOf("offer") ?? -1] === "own:A-1");
    expect(row?.[head?.indexOf("unit_price") ?? -1]).toBe("");
    expect(row?.[head?.indexOf("likely") ?? -1]).toBe("");
  });

  it("is one problem that names it and says what to do, and stops a check that reads cost()", async () => {
    const { root, catalog } = await ownCatalog({ v: 0, src: "src" });
    const dir = await project(catalog, [unplaced("own:A"), unplaced("own:B")], root);
    const r = await capture(["problems", dir, "--json", ...AT]);
    expect(r.code).toBe(1);
    const missing = JSON.parse(r.out).problems.filter(
      (p: { rule?: string }) => p.rule === "missing-price",
    );
    expect(missing).toHaveLength(1);
    expect(missing[0].title).toBe("No price for Plate A (own:A)");
    expect(missing[0].detail).toContain("own:A-1 gives no price");
    expect(missing[0].detail).toContain("cost line");
    expect(missing[0].fixes).toEqual([]);

    const path = join(dir, "alukit.json");
    const doc = JSON.parse(readFileSync(path, "utf8"));
    doc.checks = [{ id: "C1", value: "cost()", op: "<=", limit: "1000" }];
    await writeFile(path, JSON.stringify(doc));
    const check = await capture(["check", dir, "--json"]);
    expect(check.out).toContain("cost(): 1 order line has no price");
  });

  it("shows no price in the search, and a real one when an offer has it", async () => {
    const search = async (catalog: string) => {
      const r = await capture(["catalog", "search", "plate", "--catalog", catalog, "--json"]);
      const items = JSON.parse(r.out).items as { id: string; from?: unknown; no_price?: true }[];
      return Object.fromEntries(items.map((i) => [i.id, [i.from, i.no_price]]));
    };
    const { catalog } = await ownCatalog({ v: 0, src: "src" });
    expect(await search(catalog)).toEqual({
      "own:A": [undefined, true],
      "own:B": [{ minor: 2441, currency: "BRL", per: "unit" }, undefined],
      // Nothing sells it: it has no offer, which is another thing.
      "own:C": [undefined, undefined],
    });
    const r = await capture([
      ...["catalog", "search", "CA40-01", "--catalog", "forseti", "--limit", "1", "--json"],
    ]);
    expect(JSON.parse(r.out).items[0]).toMatchObject({
      id: "forseti:CA40-01",
      from: { minor: 2753, currency: "BRL", per: "unit" },
    });
  });

  it("is said by catalog check where a person writes a 0, which is read as no price", async () => {
    const zero = await ownCatalog(0);
    const r = await capture(["catalog", "check", zero.catalog, "--json"]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("offer-price-zero");
    const none = await ownCatalog(null);
    const clean = await capture(["catalog", "check", none.catalog, "--json"]);
    expect(clean.out).not.toContain("offer-price-zero");
  });
});
