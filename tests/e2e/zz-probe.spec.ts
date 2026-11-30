import { expect, type Page, test } from "@playwright/test";
import { cli, openTab, type Served, serveNew } from "./helpers.ts";

// Probe for docs/notes/ci-e2e.md row 1.4; never committed to the fix branch.
const NEW = ["--catalog", "forseti", "--currency", "BRL"];
const FRAME = [
  {
    cmd: "setProject",
    args: {
      defaults: {
        bar: { item: "forseti:PF40-01", opt: { finish: "anodised" } },
        butt: { connector: "forseti:CT38-06" },
      },
    },
  },
  { cmd: "addFrame", args: { at: [0, 0, 0], size: [1000, 600, 750], shelf_mm: 250, params: true } },
];
let served: Served | undefined;
test.afterEach(async () => {
  await served?.stop();
  served = undefined;
});

const state = (page: Page, at: [number, number]) =>
  page.evaluate((p) => {
    const els = document.elementsFromPoint(p[0], p[1]).slice(0, 3);
    return {
      tool: window.__alukit?.tool(),
      armed: document.querySelector('[data-testid="palette-bar"]')?.getAttribute("data-id") ?? null,
      under: els.map((e) => `${e.tagName}.${e.className}`),
      size: [window.innerWidth, window.innerHeight],
      at: p,
    };
  }, at);

for (const hold of [false, true]) {
  test(`probe 1.4: card ${hold ? "held" : "not held"}`, async ({ page }) => {
    served = await serveNew(NEW, async (dir) => {
      const r = await cli(["do", dir, JSON.stringify(FRAME)]);
      expect(r.code, r.err || r.out).toBe(0);
    });
    let release = () => {};
    const gate = new Promise<void>((ok) => {
      release = ok;
    });
    let asked = 0;
    await page.route("**/api/catalog/item?*", async (route) => {
      asked++;
      if (hold) await gate;
      await route.continue();
    });
    await openTab(page, served, 0);
    await expect
      .poll(() => page.evaluate(() => window.__alukit?.camera()?.moving), { timeout: 10_000 })
      .toBe(false);
    if (!hold) await page.waitForTimeout(1500);
    await page.keyboard.press("b");
    const at = (await page.evaluate(() => window.__alukit?.screen([40, 580, 100]))) as [
      number,
      number,
    ];
    await page.mouse.move(at[0], at[1], { steps: 4 });
    await page.waitForTimeout(1500);
    console.log(`PROBE hold=${hold} asked=${asked} before`, JSON.stringify(await state(page, at)));
    release();
    await page.waitForTimeout(2500);
    console.log(
      `PROBE hold=${hold} asked=${asked} released`,
      JSON.stringify(await state(page, at)),
    );
    await page.mouse.move(at[0] + 1, at[1]);
    await page.mouse.move(at[0], at[1]);
    await page.waitForTimeout(500);
    console.log(`PROBE hold=${hold} asked=${asked} nudged`, JSON.stringify(await state(page, at)));
  });
}
