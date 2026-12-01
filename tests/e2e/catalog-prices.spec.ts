import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { openTab, type Served, serveNew } from "./helpers.ts";

/**
 * Prices beside pictures in the catalog (design §8; docs/notes/zero-price.md, "zp", and
 * docs/notes/catalog-pictures.md, "cp"): a row and a card say what an item costs, or that its
 * offers give no price, and never show 0.00, next to what its picture is. The items that no
 * built-in catalog has come from a catalog made for this test.
 */

/** Items whose prices no built-in catalog has (synthetic). */
const OWN = {
  schema: "alukit.catalog/1",
  id: "own",
  name: "Prices of every kind (synthetic)",
  vendor: "shop",
  currency: "BRL",
  prov: { src: "est", note: "synthetic, for a test of prices in the catalog" },
  items: {
    NONE: { kind: "generic", name: "Plate nobody prices", mass_kg: 0.1 },
    SALE: { kind: "generic", name: "Plate only on sale", mass_kg: 0.1 },
    PRICED: { kind: "generic", name: "Plate with a price", mass_kg: 0.1 },
  },
};

const price = (regular_minor: number | null, sale_minor: number | null = null) => ({
  regular_minor,
  sale_minor,
  per: "unit",
  read: "2026-11-26",
  src: "src",
});

const OFFERS = {
  schema: "alukit.offers/1",
  offers: {
    "NONE-1": { item: "NONE", price: price(null) },
    "NONE-2": { item: "NONE", price: price(null), pack: 10 },
    "SALE-1": { item: "SALE", price: price(null, 1990) },
    "PRICED-1": { item: "PRICED", price: price(2441, 1990) },
  },
};

/** Puts the catalog in the project's folder, and names it in the project. */
async function ownCatalog(dir: string): Promise<void> {
  const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;
  const cat = join(dir, "own");
  await mkdir(cat);
  await writeFile(join(cat, "catalog.json"), json(OWN));
  await writeFile(join(cat, "offers.json"), json(OFFERS));
  const file = join(dir, "alukit.json");
  const doc = JSON.parse(await readFile(file, "utf8")) as { catalogs: string[] };
  doc.catalogs.push("./own");
  await writeFile(file, json(doc));
}

let served: Served;
test.beforeEach(async () => {
  served = await serveNew(["--catalog", "forseti", "--currency", "BRL"], ownCatalog);
});
test.afterEach(async () => {
  await served.stop();
});

const row = (page: Page, id: string) => page.locator(`.cat-results .card[data-id="${id}"]`);

/** Finds an item of any kind by its name, and opens its card. */
async function openCard(page: Page, id: string, search: string): Promise<Locator> {
  await page.getByRole("button", { name: "Any kind" }).click();
  await page.getByTestId("catalog-search").fill(search);
  await row(page, id).click();
  const card = page.getByTestId("catalog-card");
  await expect(card).toHaveAttribute("data-id", id);
  return card;
}

/** An offer's line on a card, by its exact code: CA40-01 is the start of CA40-01-00. */
const offer = (card: Locator, code: string) =>
  card
    .getByTestId("catalog-offers")
    .locator("tbody tr")
    .filter({ has: card.page().locator("code", { hasText: new RegExp(`^${code}$`) }) });

for (const theme of ["dark", "light"] as const) {
  test.describe(theme, () => {
    test.use({ colorScheme: theme });

    test("a row says its price, or that its offers give none, beside what its picture is", async ({
      page,
    }) => {
      await openTab(page, served);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await page.getByTestId("left-catalog").click();
      await page.getByRole("button", { name: "Any kind" }).click();

      // Sold at 27.53, beside a variation the shop gives no price for.
      await page.getByTestId("catalog-search").fill("CA40-01");
      await expect(row(page, "forseti:CA40-01")).toContainText("from 27.53 BRL/unit");
      await expect(row(page, "forseti:CA40-01")).not.toContainText("no price");
      await expect(row(page, "forseti:CA40-01").locator('.pic[data-how="photo"]')).toBeVisible();

      // Only unpriced offers: no price, and no picture either.
      await page.getByTestId("catalog-search").fill("Plate nobody prices");
      await expect(row(page, "own:NONE")).toContainText("no price · no picture");
      await page.getByTestId("catalog-search").fill("Plate with a price");
      await expect(row(page, "own:PRICED")).toContainText("from 24.41 BRL/unit · no picture");
      await expect(page.locator(".cat-results")).not.toContainText("0.00");
    });

    test("a card gives each offer's price, its sale price, or that it has none", async ({
      page,
    }) => {
      await openTab(page, served);
      await page.getByTestId("left-catalog").click();

      // The same item, with its photo: one offer at its price, and one with none.
      const ca40 = await openCard(page, "forseti:CA40-01", "CA40-01");
      await expect(offer(ca40, "CA40-01")).toContainText("27.53 BRL/unit");
      await expect(offer(ca40, "CA40-01-00")).toContainText("no price");
      await expect(offer(ca40, "CA40-01-00")).not.toContainText("no regular price");
      await expect(ca40.getByTestId("card-picture").locator("figcaption")).toHaveText(
        "Photo of this item. It may show more or less than you get.",
      );
      await expect(ca40.getByTestId("catalog-offers")).not.toContainText("0.00");

      // Two offers, neither with a price; and no picture.
      const none = await openCard(page, "own:NONE", "Plate nobody prices");
      for (const code of ["NONE-1", "NONE-2"]) {
        await expect(offer(none, code)).toContainText("no price");
        await expect(offer(none, code)).not.toContainText("no regular price");
      }
      await expect(none.getByTestId("card-picture").locator("figcaption")).toHaveText(
        "No picture.",
      );

      // A sale price without a regular one, and one with.
      const sale = await openCard(page, "own:SALE", "Plate only on sale");
      await expect(offer(sale, "SALE-1")).toContainText("no regular price");
      await expect(offer(sale, "SALE-1")).toContainText("sale 19.90 BRL");
      const priced = await openCard(page, "own:PRICED", "Plate with a price");
      await expect(offer(priced, "PRICED-1")).toContainText("24.41 BRL/unit");
      await expect(offer(priced, "PRICED-1")).toContainText("sale 19.90 BRL");
      await expect(priced.getByTestId("catalog-offers")).not.toContainText("0.00");
    });
  });
}
