import { expect, test } from "@playwright/test";
import { cli, openTab, type Served, serve, serveNew } from "./helpers.ts";

// Probes for docs/notes/ci-e2e.md rows 2.1, 2.2 and 4.1 to 4.3; never committed to the fix branch.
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

test("probe 2: the command bar's widths and fonts at 1440 px, in Draw", async ({ page }) => {
  served = await serve("base-frame/empty");
  await page.setViewportSize({ width: 1440, height: 900 });
  await openTab(page, served, 0);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("start-card")).toBeHidden();
  await page.keyboard.press("b");
  const at = (await page.evaluate(() => window.__alukit?.screen([0, 0, 0]))) as [number, number];
  await page.mouse.move(at[0], at[1], { steps: 4 });
  await expect
    .poll(async () => (await page.evaluate(() => window.__alukit?.tool()))?.snap ?? "")
    .toMatch("grid (0, 0, 0)");
  await page.mouse.click(at[0], at[1]);
  await page.keyboard.type("800");
  await expect(page.getByTestId("command-result")).toContainText("point the way");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("tool-result")).toContainText("Which way?");
  const bar = await page.getByTestId("command-bar").evaluate((e) => ({
    scrollWidth: e.scrollWidth,
    clientWidth: e.clientWidth,
    width: e.getBoundingClientRect().width,
    right: e.getBoundingClientRect().right,
    kids: [...e.children].map((c) => {
      const r = c.getBoundingClientRect();
      return {
        is: `${c.tagName}.${c.className}`,
        id: c.getAttribute("data-testid"),
        text: (c.textContent ?? "").slice(0, 60),
        left: r.left,
        width: r.width,
        right: r.right,
        sw: c.scrollWidth,
        cw: c.clientWidth,
      };
    }),
  }));
  console.log("PROBE2 dpr", await page.evaluate(() => window.devicePixelRatio));
  console.log("PROBE2 bar", JSON.stringify(bar));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument", { depth: 0 });
  const { nodeIds } = await cdp.send("DOM.querySelectorAll", {
    nodeId: root.nodeId,
    selector: '[data-testid="command-bar"] > *, [data-testid="command-bar"] > * *',
  });
  for (const nodeId of nodeIds) {
    const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
    if (fonts.length === 0) continue;
    const { outerHTML } = await cdp.send("DOM.getOuterHTML", { nodeId });
    console.log(
      "PROBE2 font",
      JSON.stringify({
        el: outerHTML.slice(0, 110),
        fonts: fonts.map((f) => [f.familyName, f.isCustomFont, f.glyphCount]),
      }),
    );
  }
});

for (const rest of ["row", "away"] as const) {
  test(`probe 4: Shift+F10, D with the pointer resting on the ${rest}`, async ({ page }) => {
    served = await serveNew(NEW, async (dir) => {
      const r = await cli(["do", dir, JSON.stringify(FRAME)]);
      expect(r.code, r.err || r.out).toBe(0);
    });
    await openTab(page, served, 0);
    const row = page.getByTestId("tree").locator('[data-id="b14"]').first();
    await row.click();
    await expect(page.getByTestId("properties").locator("h2")).toContainText("b14");
    const box = (await row.boundingBox()) as { x: number; y: number; width: number; height: number };
    const rested: [number, number] =
      rest === "row" ? [box.x + box.width / 2, box.y + box.height / 2] : [0, 0];
    if (rest === "away") await page.mouse.move(0, 0);
    await page.evaluate(() => {
      const w = window as unknown as { __ev: unknown[] };
      w.__ev = [];
      const note = (e: Event) => {
        const t = e.target as Element;
        w.__ev.push([
          Math.round(performance.now()),
          e.type,
          e instanceof KeyboardEvent ? e.key : (t.getAttribute?.("data-action") ?? t.tagName),
          document.activeElement?.getAttribute("data-action") ?? null,
        ]);
      };
      for (const t of ["keydown", "contextmenu", "pointerenter", "pointermove", "focusin"])
        document.addEventListener(t, note, true);
    });
    await row.focus();
    await page.keyboard.press("Shift+F10");
    await page.keyboard.press("d");
    await expect(page.getByTestId("context-menu")).toBeVisible();
    await page.waitForTimeout(1500);
    const out = await page.evaluate((p) => {
      const m = document.querySelector('[data-testid="context-menu"]')?.getBoundingClientRect();
      const under = document.elementFromPoint(p[0], p[1])?.closest("[data-action]");
      return {
        focused: document.activeElement?.getAttribute("data-action") ?? null,
        first: document.querySelector("[data-action]")?.getAttribute("data-action") ?? null,
        under: under?.getAttribute("data-action") ?? null,
        menu: m ? [m.left, m.top, m.right, m.bottom] : null,
        events: (window as unknown as { __ev: unknown[] }).__ev,
      };
    }, rested);
    console.log(
      `PROBE4 rest=${rest}`,
      JSON.stringify({ row: [box.x, box.y, box.width, box.height], rested, ...out }),
    );
  });
}
