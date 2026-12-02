import { expect, type Page, test } from "@playwright/test";
import { type Served, serve, waitDrawn } from "./helpers.ts";

/**
 * The app's chunks (docs/ux/integration-decisions.md): until a frame has drawn the model, the page
 * loads the app and three.js's two chunks, and nothing else; then the fields of what is selected,
 * and nothing a flow it has not opened needs. Each sheet but the cut list, project settings and
 * the corner inspector load the first time they open. Every chunk comes from the server's own
 * origin, under its Content-Security-Policy (`default-src 'self'`), with nothing refused, thrown
 * or logged as an error.
 */

let served: Served;
test.afterEach(async () => {
  await served.stop();
});

/** A lazy chunk's file, by the module it starts from (Vite names a chunk after it). */
const LAZY =
  /\/assets\/(SelectedFields|Bom|Machining|OrderCosts|ProblemsSheet|Records|Settings|CornerInspector|SKILL|schema)-[\w-]+\.js$/;

/**
 * Holds every animation frame the page asks for, until the returned call lets them go. The viewer
 * draws only in one, so the model can arrive, and the scene be built from it, with nothing drawn.
 */
async function holdFrames(page: Page): Promise<() => Promise<void>> {
  await page.addInitScript(() => {
    const request = window.requestAnimationFrame.bind(window);
    const cancel = window.cancelAnimationFrame.bind(window);
    const held = new Map<number, FrameRequestCallback>();
    let next = 1_000_000;
    let holding = true;
    window.requestAnimationFrame = (cb) => {
      if (!holding) return request(cb);
      held.set(++next, cb);
      return next;
    };
    window.cancelAnimationFrame = (id) => {
      if (!held.delete(id)) cancel(id);
    };
    Object.assign(window, {
      letFramesGo() {
        holding = false;
        for (const cb of held.values()) request(cb);
        held.clear();
      },
    });
  });
  return () => page.evaluate(() => (window as unknown as { letFramesGo(): void }).letFramesGo());
}

test("the page loads the app and three.js; each flow's chunk loads when it opens, under the policy", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" || /content security policy/i.test(m.text())) problems.push(m.text());
  });
  const scripts: { url: string; status: number }[] = [];
  page.on("response", (r) => {
    if (r.url().endsWith(".js")) scripts.push({ url: r.url(), status: r.status() });
  });
  // What the page asked for, answered or not: a chunk still on its way counts too.
  const asked: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith(".js")) asked.push(r.url());
  });
  const named = (url: string) => new URL(url).pathname.replace(/-[\w-]{8}\.js$/, "");
  const names = () => scripts.map((s) => named(s.url));
  served = await serve("cart");
  const origin = new URL(served.appUrl).origin;

  // Until the model is drawn: the app's chunk and three.js's two. With the frames held, the model
  // has arrived and its scene is built, its problems are in (the rail counts those that block the
  // order), and the page has been idle: all that could ask for a chunk too soon, but a draw.
  const letFramesGo = await holdFrames(page);
  await page.goto(served.appUrl);
  await page.waitForFunction(() => window.__alukit?.drawnRev() === 0, undefined, { polling: 10 });
  await expect(page.getByRole("tab", { name: /^Problems/ })).toContainText("6");
  await page.evaluate(() => new Promise((idle) => requestIdleCallback(() => idle(undefined))));
  const START = ["/assets/index", "/assets/three", "/assets/three-core"];
  expect(await page.evaluate(() => window.__alukit?.frames()?.modelFrame)).toBe(0);
  expect(asked.map(named).sort()).toEqual(START);

  // The frame that draws it: then the fields' chunk too, once, and no other. It needs no shared
  // chunk, as all it shares with the rest of the app is in the app's own. Its import(), which
  // settles once everything it needs has loaded, finds none on its way.
  const answered = page.waitForResponse((r) => named(r.url()) === "/assets/SelectedFields");
  await letFramesGo();
  await waitDrawn(page, 0);
  const fields = (await answered).url();
  await page.evaluate((url) => import(url).then(() => undefined), fields);
  expect(asked.map(named).sort()).toEqual(["/assets/SelectedFields", ...START]);

  // Each sheet's body comes with its first showing.
  for (const [tab, testid, chunk] of [
    [/^BOM/, "bom", "Bom"],
    [/^Machining/, "machining", "Machining"],
    [/^Order & costs/, "order", "OrderCosts"],
    [/^Problems/, "problems", "ProblemsSheet"],
    [/^Records/, "records", "Records"],
  ] as const) {
    expect(names(), chunk).not.toContain(`/assets/${chunk}`);
    await page.getByRole("tab", { name: tab }).click();
    await expect(page.getByTestId(testid).first()).toBeVisible();
    expect(names(), chunk).toContain(`/assets/${chunk}`);
  }

  // Project settings.
  await page.getByTestId("open-settings").click();
  await expect(page.getByTestId("settings-form")).toBeVisible();
  expect(names()).toContain("/assets/Settings");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("settings")).toBeHidden();

  // The corner inspector, on a corner chosen in the outline's Joints group.
  const corner = await page.evaluate(() => window.__alukit?.corners()[0]);
  if (!corner) throw new Error("the cart has no corner");
  await page.locator(`[data-id="corner:${corner.key}"]`).click();
  await expect(page.getByTestId("properties")).toHaveAttribute("data-corner", corner.key);
  expect(names()).toContain("/assets/CornerInspector");

  // Every script came from the server's origin, whole, and the lazy ones are what loaded late.
  for (const s of scripts) {
    expect(new URL(s.url).origin, s.url).toBe(origin);
    expect(s.status, s.url).toBe(200);
  }
  expect(scripts.filter((s) => LAZY.test(s.url)).length).toBeGreaterThanOrEqual(8);
  expect(problems).toEqual([]);
});
