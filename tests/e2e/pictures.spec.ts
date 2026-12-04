import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { cli, dev, openTab, raw, type Served, serve, serveNew, waitDrawn } from "./helpers.ts";

/**
 * Pictures in the catalog (design §8; docs/notes/catalog-pictures.md, "cp"): every item's photo,
 * drawing or kind, in the list and on its card, with the catalog's photos and without them. The
 * photos come from the local server with the token, and nothing is asked of any other host.
 */

const THREE = ["--catalog", "forseti", "--catalog", "std", "--catalog", "ref-hiwin"];
const PROJECT = [...THREE, "--currency", "BRL"];
/** A folder that is not there: the catalog as it is without its photos. */
const NO_PHOTOS = { FORSETI_PICTURES: join("no", "such", "folder") };

let served: Served | undefined;
test.afterEach(async () => {
  await served?.stop();
  served = undefined;
});

/** What a page asked for, and what went wrong in it. */
function watch(page: Page) {
  const asked: { url: URL; authorization: string | undefined }[] = [];
  const problems: string[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.protocol.startsWith("http")) {
      asked.push({ url, authorization: r.headers().authorization });
    }
  });
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(m.text());
  });
  return {
    problems,
    photos: () => asked.filter((a) => a.url.pathname === "/api/catalog/picture"),
    hosts: () => [...new Set(asked.map((a) => a.url.host))],
  };
}

async function openCatalog(page: Page) {
  await page.keyboard.press("/");
  await expect(page.getByTestId("catalog")).toBeVisible();
}

async function openKind(page: Page, kind: string) {
  await page.locator(`.kind-row [data-kind="${kind}"]`).click();
  await expect(page.getByTestId("catalog-count")).not.toHaveText("Searching…");
  await expect(page.locator(`.kind-row [data-kind="${kind}"]`)).toHaveAttribute(
    "aria-pressed",
    "true",
  );
}

/** Finds an item, of any kind, and opens its card. */
async function openCard(page: Page, id: string): Promise<Locator> {
  await page.getByRole("button", { name: "Any kind" }).click();
  await page.getByTestId("catalog-search").fill(id.slice(id.indexOf(":") + 1));
  await page.locator(`.card[data-id="${id}"]`).click();
  const card = page.getByTestId("catalog-card");
  await expect(card).toHaveAttribute("data-id", id);
  return card;
}

const row = (page: Page, id: string) => page.locator(`.card[data-id="${id}"]`);

/** The natural width of an image that has loaded, else 0. */
const loaded = (img: Locator) =>
  img.evaluate((i: HTMLImageElement) => (i.complete ? i.naturalWidth : 0));

for (const theme of ["dark", "light"] as const) {
  test.describe(`with the catalog's photos, ${theme}`, () => {
    test.use({ colorScheme: theme });

    test("the list and the card show each item's photo, and say whose it is", async ({ page }) => {
      const seen = watch(page);
      served = await serveNew(PROJECT);
      await openTab(page, served);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await openCatalog(page);
      await openKind(page, "accessory");

      // The list: decorative photos, whole and uncropped, on white in both themes.
      const first = page.locator('.cat-results .pic[data-how="photo"]').first();
      await expect.poll(() => loaded(first.locator("img"))).toBeGreaterThan(0);
      await expect(first).toHaveAttribute("aria-hidden", "true");
      await expect(first.locator("img")).toHaveAttribute("alt", "");
      await expect(first.locator("img")).toHaveCSS("object-fit", "contain");
      await expect(first).toHaveCSS("background-color", "rgb(255, 255, 255)");
      const box = await first.boundingBox();
      expect([box?.width, box?.height]).toEqual([56, 56]);
      // Every row has one, and none is a bare letter.
      const rows = page.locator(".cat-results .card");
      expect(await rows.count()).toBe(80);
      await expect(page.locator('.cat-results .pic[data-how="photo"]')).toHaveCount(80);
      expect((await page.locator(".cat-results .pic").allTextContents()).join("")).toBe("");
      await expect(row(page, "forseti:BF20-01")).toContainText("product photo");
      await expect(row(page, "forseti:ACBC01-PL-P")).not.toContainText("photo");

      // The card: the product's photo, which says that it may show another size.
      const shared = await openCard(page, "forseti:BF20-01");
      const picture = shared.getByTestId("card-picture");
      await expect(picture).toHaveAttribute("data-how", "photo");
      const img = picture.locator("img");
      await expect.poll(() => loaded(img)).toBeGreaterThanOrEqual(320);
      await expect(img).toHaveAttribute(
        "alt",
        /^The shop's photo of the product .+, which may show another size, colour or version$/,
      );
      await expect(picture.locator("figcaption")).toHaveText(
        "The shop's photo for this product. It may show another size, colour or version, and more or less than you get.",
      );
      const large = await picture.locator(".pic").boundingBox();
      expect([large?.width, large?.height]).toEqual([160, 160]);

      // A profile: this item's own photo, in the finish it shows, and its section beside it.
      const profile = await openCard(page, "forseti:PF40-01");
      await expect(profile.getByTestId("card-picture").locator("figcaption")).toHaveText(
        "Photo of this item, with finish anodised. It may show more or less than you get.",
      );
      await expect(profile.getByTestId("card-picture").getByRole("img")).toHaveAccessibleName(
        /^Photo of .+, with finish anodised$/,
      );
      await expect(profile.getByTestId("card-section").getByRole("img")).toHaveAccessibleName(
        "section, 40 × 40 mm",
      );
      await expect(
        row(page, "forseti:PF40-01").locator('.pic[data-how="section"] svg'),
      ).toBeVisible();

      // From this server alone, with the token in the header and never in the address.
      expect(seen.hosts()).toEqual([new URL(served.url).host]);
      expect(seen.photos().length).toBeGreaterThan(0);
      for (const { url, authorization } of seen.photos()) {
        expect(authorization).toBe(`Bearer ${served.token}`);
        expect(url.href).not.toContain(served.token);
        expect([...url.searchParams.keys()]).toEqual(["id", "v"]);
      }
      const source = await page
        .locator(".pic img")
        .evaluateAll((all) => all.map((i) => i.getAttribute("src")));
      for (const src of source) expect(src).toMatch(/^blob:http:\/\/127\.0\.0\.1:/);
      expect(seen.problems).toEqual([]);
    });
  });

  test.describe(`without the photos, ${theme}`, () => {
    test.use({ colorScheme: theme });

    test("each item is drawn, or is its kind's symbol and says so", async ({ page }) => {
      const seen = watch(page);
      served = await serveNew(PROJECT, undefined, NO_PHOTOS);
      await openTab(page, served);
      await openCatalog(page);

      // An accessory has no shape in the catalog: its kind's symbol, with the words beside it.
      await openKind(page, "accessory");
      const none = row(page, "forseti:BF20-01");
      await expect(none).toContainText("no picture");
      await expect(none.locator('.pic[data-how="none"] svg')).toBeVisible();
      // Its dashed frame is four gradients: the browser draws a dashed border slowly, in each
      // part of the list it draws as it scrolls (cp, "Scrolling: the cause").
      const frame = await none.locator(".pic").evaluate((p) => {
        const s = getComputedStyle(p);
        return [s.borderTopStyle, s.backgroundImage.match(/linear-gradient/g)?.length ?? 0];
      });
      expect(frame).toEqual(["solid", 4]);
      expect((await page.locator(".cat-results .pic").allTextContents()).join("")).toBe("");
      const noCard = (await openCard(page, "forseti:BF20-01")).getByTestId("card-picture");
      await expect(noCard.locator("figcaption")).toHaveText("No picture.");
      await expect(noCard.getByRole("img")).toHaveAccessibleName(/^No picture of /);

      // A carriage is its box, and says that it is only that.
      const box = (await openCard(page, "ref-hiwin:HGH20CA")).getByTestId("card-picture");
      await expect(box).toHaveAttribute("data-how", "drawing");
      await expect(box.locator("figcaption")).toHaveText(
        "Drawing of its bounding box only: its real shape is not known.",
      );
      await expect(row(page, "ref-hiwin:HGH20CA")).toContainText("drawn as its box");

      // A profile is a piece of its own section, and the section is beside it.
      const bar = (await openCard(page, "forseti:PF40-01")).getByTestId("card-picture");
      await expect(bar.locator("figcaption")).toHaveText(
        "Drawing of a short piece, from its exact section.",
      );
      await expect(bar.getByRole("img")).toHaveAccessibleName(/^Drawing of /);
      expect(await bar.locator("svg.fig path").count()).toBeGreaterThan(50);
      await expect(page.getByTestId("card-section")).toBeVisible();

      // Its outline stands out from its ground, as the theme colours them (WCAG 1.4.11).
      const colours = await bar.locator("svg.fig").evaluate((svg) => {
        const edge = svg.querySelector(".edge") as SVGPathElement;
        const ground = svg.parentElement as HTMLElement;
        return [getComputedStyle(edge).stroke, getComputedStyle(ground).backgroundColor];
      });
      expect(colours[0]).not.toBe(colours[1]);

      expect(seen.photos()).toEqual([]);
      expect(seen.hosts()).toEqual([new URL(served.url).host]);
      expect(seen.problems).toEqual([]);
    });
  });
}

test("a standard's screw is drawn from its sizes, and the one item with none says so", async ({
  page,
}) => {
  served = await serveNew(PROJECT);
  await openTab(page, served);
  await openCatalog(page);
  await page.getByTestId("catalog-search").fill("std");
  await openKind(page, "fastener");
  const cards = page.locator('.cat-results .card[data-id^="std:"]');
  await expect(cards).toHaveCount(10);
  await expect(page.locator('.card[data-id^="std:"] .pic[data-how="drawing"]')).toHaveCount(9);
  await expect(row(page, "std:anchor-M10-wedge")).toContainText("no picture");
  const id = await cards
    .filter({ has: page.locator("svg.fig") })
    .first()
    .getAttribute("data-id");
  await page.locator(`.card[data-id="${id}"]`).click();
  await expect(page.getByTestId("card-picture").locator("figcaption")).toHaveText(
    "Drawing from its standard's sizes, with no threads, chamfers or socket depth.",
  );
  // A seam keeps its width in the list, where a nut's bore would otherwise look hatched, and a
  // face has no stroke to paint over another's lines.
  const nut = row(page, "std:ISO4032-M8").locator("svg.fig");
  const seam = nut.locator("path.seam").first();
  await expect(seam).toHaveCSS("vector-effect", "non-scaling-stroke");
  await expect(seam).toHaveCSS("stroke-width", "1px");
  await expect(seam).toHaveCSS("fill", "none");
  await expect(nut.locator("path:not(.seam, .edge)").first()).toHaveCSS("stroke", "none");
});

test("a project's own items are drawn as the 3D view shows them, or as their box", async ({
  page,
}) => {
  served = await serve("cart");
  await openTab(page, served);
  await openCatalog(page);
  const says: Record<string, RegExp> = {
    "plate-a": /^Drawing from its own sizes, as the 3D view shows it\.$/,
    "angle-a": /^Drawing from its own sizes, as the 3D view shows it\.$/,
    motor: /^Drawing of its bounding box only/,
  };
  const names = { "plate-a": "Motor plate", "angle-a": "Sensor bracket", motor: "Gear motor" };
  for (const [id, caption] of Object.entries(says)) {
    await page.getByTestId("catalog-search").fill(names[id as keyof typeof names]);
    await row(page, `project:${id}`).click();
    await expect(page.getByTestId("catalog-card")).toHaveAttribute("data-id", `project:${id}`);
    await expect(row(page, `project:${id}`).locator("svg.fig path").first()).toBeVisible();
    await expect(page.getByTestId("card-picture").locator("figcaption")).toHaveText(caption);
  }
});

for (const [why, answer] of [
  ["is missing", { status: 404, contentType: "application/json", body: '{"ok":false}' }],
  ["is not an image", { status: 200, contentType: "image/webp", body: "not an image" }],
] as const) {
  test(`a photo that ${why} gives way to the drawing or symbol, and nothing moves`, async ({
    page,
  }) => {
    served = await serveNew(PROJECT);
    await page.route("**/api/catalog/picture?*", (r) => r.fulfill(answer));
    await openTab(page, served);
    await openCatalog(page);
    await openKind(page, "carriage");
    // A carriage with a photo has a box to draw instead; an accessory has no shape.
    const carriage = row(page, "forseti:HGH20-01CA");
    await expect(carriage.locator('.pic[data-how="drawing"] svg.fig')).toBeVisible();
    await expect(carriage).toContainText("drawn as its box");
    await openKind(page, "accessory");
    const accessory = row(page, "forseti:BF20-01");
    await expect(accessory.locator('.pic[data-how="none"] svg')).toBeVisible();
    await expect(accessory).toContainText("no picture");
    const box = await accessory.locator(".pic").boundingBox();
    expect([box?.width, box?.height]).toEqual([56, 56]);
    const card = (await openCard(page, "forseti:BF20-01")).getByTestId("card-picture");
    await expect(card.locator("figcaption")).toHaveText("No picture.");
    await expect(page.locator(".pic img")).toHaveCount(0);
  });
}

test("the list keeps its place while its photos load, and fetches only those near the view", async ({
  page,
}) => {
  const seen = watch(page);
  served = await serveNew(PROJECT);
  // The photos wait until the list has been measured without them.
  let go = () => {};
  const held = new Promise<void>((ok) => {
    go = ok;
  });
  await page.route("**/api/catalog/picture?*", async (r) => {
    await held;
    await r.continue();
  });
  await openTab(page, served);
  await openCatalog(page);
  const items = page.waitForResponse(
    (r) => r.url().includes("/api/catalog/items") && r.url().includes("kind=accessory"),
  );
  await openKind(page, "accessory");
  const listed = (await (await items).json()) as {
    items: { id: string; photo?: { v: string } }[];
  };
  const photoOf = new Map(listed.items.map((e) => [e.id, e.photo?.v]));
  const tops = () =>
    page
      .locator(".cat-results .card")
      .evaluateAll((all) => all.slice(0, 20).map((c) => c.getBoundingClientRect().top));
  await expect.poll(() => page.locator(".cat-results .card").count()).toBe(80);
  await expect.poll(() => seen.photos().length).toBeGreaterThan(0);
  // A few at once, so the event stream and the next request always have a connection.
  expect(seen.photos().length).toBeLessThanOrEqual(4);
  await expect(page.locator(".cat-results .pic img")).toHaveCount(0);
  const before = await tops();
  go();
  const first = page.locator(".cat-results .pic img").first();
  await expect.poll(() => loaded(first)).toBeGreaterThan(0);
  expect(await tops()).toEqual(before);

  // Far enough ahead to be in before the browser draws the row: it draws rows well below the
  // window before they scroll in, and a photo that arrived after made it draw them again, which
  // slowed the scroll (cp, "Scrolling: the cause").
  const list = page.locator(".cat-results");
  const asked = () => new Set(seen.photos().map((a) => a.url.searchParams.get("v")));
  const ahead = await list.evaluate((el) => {
    const bottom = el.getBoundingClientRect().bottom;
    return [...el.querySelectorAll<HTMLElement>(".card")]
      .filter((c) => c.getBoundingClientRect().top < bottom + 1000)
      .map((c) => c.dataset.id ?? "");
  });
  const wanted = new Set(ahead.map((id) => photoOf.get(id)).filter((v) => v !== undefined));
  expect(wanted.size).toBeGreaterThan(4);
  await expect.poll(() => [...wanted].filter((v) => !asked().has(v))).toEqual([]);

  // Only what is near the view, and a photo several rows share only once.
  const distinct = () => asked().size;
  await expect.poll(distinct).toBeGreaterThan(2);
  expect(seen.photos()).toHaveLength(distinct());
  const top = distinct();
  expect(top).toBeLessThan(40);
  await list.evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
  await expect.poll(distinct).toBeGreaterThan(top);
  const last = page.locator(".cat-results .card").last().locator("img");
  await expect.poll(() => loaded(last)).toBeGreaterThan(0);
  expect(seen.photos()).toHaveLength(distinct());
  expect(seen.problems).toEqual([]);
});

for (const [shape, id] of [
  ["tall", "forseti:PL60-3060"],
  ["wide", "forseti:TEC-114"],
] as const) {
  test(`a ${shape} photo is whole in the list and on the card`, async ({ page }) => {
    served = await serveNew(PROJECT);
    await openTab(page, served);
    await openCatalog(page);
    const card = await openCard(page, id);
    for (const frame of [row(page, id).locator(".pic"), card.locator(".pic.large")]) {
      await expect.poll(() => loaded(frame.locator("img"))).toBeGreaterThan(0);
      // "contain" fits a photo in its own box, so that box must not reach past the frame, which
      // hides what does.
      const past = await frame.evaluate((el) => {
        const f = el.getBoundingClientRect();
        const i = (el.querySelector("img") as HTMLImageElement).getBoundingClientRect();
        return Math.max(f.left - i.left, f.top - i.top, i.right - f.right, i.bottom - f.bottom);
      });
      expect(past).toBeLessThanOrEqual(0);
    }
  });
}

test("pnpm dev serves the photos too, under the same checks", async ({ page }) => {
  const seen = watch(page);
  served = await dev("cart", async (dir) => {
    const doc = JSON.parse(await readFile(join(dir, "alukit.json"), "utf8"));
    const args = { catalogs: [...doc.catalogs, "forseti"] };
    const done = await cli(["do", dir, JSON.stringify({ cmd: "setProject", args })]);
    expect(done.code, done.err).toBe(0);
  });
  await page.goto(served.appUrl);
  // The first load may wait for Vite to bundle the dependencies.
  await waitDrawn(page, 0, 60_000);
  await openCatalog(page);
  const card = await openCard(page, "forseti:BF20-01");
  await expect
    .poll(() => loaded(card.getByTestId("card-picture").locator("img")))
    .toBeGreaterThan(0);
  expect(seen.hosts()).toEqual([new URL(served.url).host]);

  const path = "/api/catalog/picture?id=forseti:BF20-01";
  const auth = { authorization: `Bearer ${served.token}` };
  expect((await raw(served.port, path, { headers: auth })).headers["content-type"]).toBe(
    "image/webp",
  );
  const refused: Record<string, string>[] = [
    {},
    { authorization: "Bearer wrong" },
    { ...auth, origin: "http://evil.example" },
    { ...auth, host: `evil.example:${served.port}` },
    { ...auth, "sec-fetch-site": "cross-site" },
  ];
  for (const headers of refused) {
    expect((await raw(served.port, path, { headers })).status, JSON.stringify(headers)).toBe(403);
  }
});
