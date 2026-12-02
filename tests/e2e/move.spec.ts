import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { latticeBatch } from "../../src/core/testing.ts";
import {
  cli,
  lastStepWords,
  openTab,
  type Served,
  selectByIds,
  serve,
  waitDrawn,
} from "./helpers.ts";

/**
 * The Move tool, D (docs/ux/drag-ends-decisions.md, "The Move tool"), on tests/fixtures/ux/move:
 * b1 a rail along +X, 1000 long; b2 up +Y from b1's end b, butted on it by c1 (cut 580); b3 a
 * free brace at x = 500 from y = 600 to 300; b4 a free post; p1 a bracket on b1 at 300; D = 150.
 * Every outcome is checked against the project as written, and the cut list against the CLI.
 */

type V3 = [number, number, number];

let served: Served;
test.afterEach(async () => {
  await served.stop();
});

async function doc(dir: string): Promise<{
  bars: Record<string, { a: unknown; b: unknown }>;
  connections?: Record<string, unknown>;
  parts?: Record<string, { on?: { at_mm: unknown } }>;
}> {
  return JSON.parse(await readFile(join(dir, "alukit.json"), "utf8"));
}

async function cutOf(dir: string, id: string): Promise<number> {
  const r = await cli(["cutlist", dir, "--format", "json"]);
  expect(r.code, r.err).toBe(0);
  const cl = JSON.parse(r.out) as { groups: { lines: { cut_mm: number; sources: string[] }[] }[] };
  for (const g of cl.groups) for (const l of g.lines) if (l.sources.includes(id)) return l.cut_mm;
  throw new Error(`${id} is not on the cut list`);
}

async function pick(page: Page, id: string): Promise<void> {
  await page.getByTestId("tree").locator(`[data-id="${id}"]`).first().click();
  await expect(page.getByTestId("properties").locator("h2")).toContainText(id);
}

async function screen(page: Page, p: V3): Promise<[number, number]> {
  const s = await page.evaluate((q) => window.__alukit?.screen(q), p);
  if (!s) throw new Error(`${p} is off the screen`);
  return s;
}

/** Picks the Move tool with its key, the focus on the view. */
async function moveTool(page: Page): Promise<void> {
  await page.keyboard.press("d");
  await expect(page.getByTestId("tool-move")).toHaveAttribute("aria-pressed", "true");
}

/** The gesture's offset, as the command bar reads it: `by [x, y, z]`. */
async function offset(page: Page): Promise<number[]> {
  const reading = (await page.evaluate(() => window.__alukit?.gesture()?.reading)) ?? "";
  const m = /by \[([^\]]+)\]/.exec(reading);
  if (!m) throw new Error(`no offset in "${reading}"`);
  return (m[1] as string).split(",").map((x) => Number(x.trim()));
}

test("a free bar moves by a drag along a locked axis: one step, where the drag said", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  served = await serve("ux/move");
  await openTab(page, served, 0);
  await pick(page, "b3");
  await moveTool(page);
  const from = await screen(page, [500, 450, 0]);
  await page.mouse.move(from[0], from[1]);
  await page.mouse.down();
  await page.mouse.move(from[0] + 10, from[1], { steps: 2 });
  await page.keyboard.press("ArrowRight");
  const to = await screen(page, [720, 450, 0]);
  await page.mouse.move(to[0], to[1], { steps: 10 });
  await expect.poll(() => page.evaluate(() => window.__alukit?.gesture()?.kind)).toBe("move");
  await expect(page.getByTestId("command-bar")).toHaveAttribute("data-tool", "move");
  const [dx, dy, dz] = await offset(page);
  expect(dx).toBeGreaterThan(150);
  expect([dy, dz]).toEqual([0, 0]);
  await page.mouse.up();
  await waitDrawn(page, 1);
  expect((await doc(served.dir)).bars.b3).toMatchObject({ a: [500 + (dx as number), 600, 0] });
  expect(await lastStepWords(served.dir)).toBe(`move b3 by [${dx}, 0, 0]`);
  expect(await cutOf(served.dir, "b3")).toBe(300);
  // One undo takes it back.
  await page.getByTestId("undo").click();
  await waitDrawn(page, 2);
  expect((await doc(served.dir)).bars.b3).toMatchObject({ a: [500, 600, 0], b: [500, 300, 0] });
  expect(errors).toEqual([]);
});

test("a joined bar moved: its joined end follows by default, as the preview says first", async ({
  page,
}) => {
  test.setTimeout(120_000);
  served = await serve("ux/move");
  await openTab(page, served, 0);
  await pick(page, "b1");
  await moveTool(page);
  // A click on b1 is the base point; a typed offset, then Enter.
  const at = await screen(page, [700, 0, 0]);
  await page.mouse.click(at[0], at[1]);
  await page.keyboard.type("0, -100, 0");
  await expect(page.getByTestId("command-value")).toBeFocused();
  await expect(page.getByTestId("joint-preview")).toContainText(
    "b2.a, p1 follow · cut b2 580 → 680",
  );
  await page.keyboard.press("Enter");
  await waitDrawn(page, 1);
  const d = await doc(served.dir);
  expect(d.bars.b2).toMatchObject({ a: [1000, -100, 0], b: [1000, 600, 0] });
  expect(Object.keys(d.connections ?? {})).toEqual(["c1"]);
  expect(await cutOf(served.dir, "b2")).toBe(680);
  expect(await lastStepWords(served.dir)).toBe("move b1 by [0, -100, 0], b2.a and p1 following");
});

test("a joined bar moved with Alt: the joint is freed, as the preview says first", async ({
  page,
}) => {
  test.setTimeout(120_000);
  served = await serve("ux/move");
  await openTab(page, served, 0);
  await pick(page, "b2");
  await moveTool(page);
  const from = await screen(page, [1000, 300, 0]);
  await page.mouse.move(from[0], from[1]);
  await page.mouse.down();
  await page.mouse.move(from[0], from[1] - 10, { steps: 2 });
  await page.keyboard.press("ArrowUp");
  const up = await screen(page, [1000, 300, 120]);
  await page.mouse.move(up[0], up[1], { steps: 10 });
  // Following, b2.a would leave b1: the preview says so, and how to free it.
  await expect(page.getByTestId("joint-preview")).toContainText("would break a joint");
  const mac = await page.evaluate(() => /Mac|iPhone|iPad/.test(navigator.userAgent));
  await expect(page.getByTestId("joint-preview")).toContainText(
    `hold ${mac ? "Option" : "Alt"} to detach it`,
  );
  await page.keyboard.down("Alt");
  await page.mouse.move(up[0], up[1] - 2, { steps: 2 });
  await expect(page.getByTestId("joint-preview")).toContainText("frees c1");
  const [, , dz] = await offset(page);
  expect(dz).toBeGreaterThan(50);
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await waitDrawn(page, 1);
  const d = await doc(served.dir);
  expect(d.connections).toEqual({});
  expect(d.bars.b2).toEqual({ a: [1000, 0, dz], b: [1000, 600, dz], label: "rail butted on b1" });
  expect(await cutOf(served.dir, "b2")).toBe(600);
  expect(await lastStepWords(served.dir)).toBe(`move b2 by [0, 0, ${dz}], freed from c1`);
});

test("a part on a bar slides along it: a typed distance moves its station", async ({ page }) => {
  test.setTimeout(120_000);
  served = await serve("ux/move");
  await openTab(page, served, 0);
  await pick(page, "p1");
  await moveTool(page);
  // A click on open ground is the base point; the part can only go along b1.
  const at = await screen(page, [800, 300, 0]);
  await page.mouse.click(at[0], at[1]);
  await expect(page.getByTestId("command-bar")).toContainText("along b1");
  await page.keyboard.type("100");
  await expect(page.getByTestId("command-result")).toContainText("by [100, 0, 0]");
  await page.keyboard.press("Enter");
  await waitDrawn(page, 1);
  expect((await doc(served.dir)).parts?.p1?.on?.at_mm).toBe(400);
  expect(await lastStepWords(served.dir)).toBe("move p1 by [100, 0, 0]");
});

test("a typed offset over a param, from the keyboard: the param is kept; Esc cancels", async ({
  page,
}) => {
  test.setTimeout(120_000);
  served = await serve("ux/move");
  await openTab(page, served, 0);
  await pick(page, "b3");
  await moveTool(page);
  const before = await readFile(join(served.dir, "alukit.json"), "utf8");
  // Esc first: a move begun and cancelled writes nothing.
  await page.keyboard.type("0");
  await expect.poll(() => page.evaluate(() => window.__alukit?.gesture()?.kind)).toBe("move");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect.poll(() => page.evaluate(() => window.__alukit?.gesture())).toBeUndefined();
  expect(await readFile(join(served.dir, "alukit.json"), "utf8")).toBe(before);
  // Then 0, D, 0: b3 moves 150 along Y, written over D.
  await page.keyboard.type("0, D, 0");
  await expect(page.getByTestId("command-result")).toContainText("by [0, D, 0]");
  await page.keyboard.press("Enter");
  await waitDrawn(page, 1);
  expect((await doc(served.dir)).bars.b3).toMatchObject({
    a: [500, "600 + D", 0],
    b: [500, "300 + D", 0],
  });
  expect(await lastStepWords(served.dir)).toBe("move b3 by [0, D, 0], keeping b3.a y: 600 + D");
});

/**
 * Keeps the pointer id of the next press on the view's canvas, for `sendPointer`, and counts the
 * steps the page sends from now on (`stepsSent`): requests to `/api/commands` that aren't a
 * preview's dry run, which goes there too. A step's request leaves as it is committed, in the same
 * task (`sendCommands` calls `fetch` before it first waits), so a count read after an event says
 * whether that event sent one.
 */
async function notePress(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __pressed: number; __steps: number };
    const canvas = document.querySelector('[data-testid="viewport"] canvas') as HTMLElement;
    const keep = (e: PointerEvent) => {
      w.__pressed = e.pointerId;
    };
    canvas.addEventListener("pointerdown", keep, { once: true });
    w.__steps = 0;
    const send = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const body = typeof init?.body === "string" ? (JSON.parse(init.body) as object) : {};
      if (String(input).includes("/api/commands") && !("dryRun" in body)) w.__steps++;
      return send(input, init);
    };
  });
}

/** The steps the page has sent since `notePress`. */
const stepsSent = (page: Page) =>
  page.evaluate(() => (window as unknown as { __steps: number }).__steps);

/**
 * Sends the view's canvas an event of the pointer that `notePress` saw pressed, at a point of the
 * page. A `pointercancel` is what a browser sends when it takes a pointer for itself, a touch it
 * scrolls with, say, and it comes where that pointer's last event was (W3C Pointer Events 3,
 * "The pointercancel event"). A mouse can't make the browser send one, so the test does. A
 * `pointermove` here has no button down.
 */
async function sendPointer(
  page: Page,
  type: "pointercancel" | "pointermove",
  [x, y]: readonly [number, number],
): Promise<void> {
  await page.evaluate(
    ([type, clientX, clientY]) => {
      const canvas = document.querySelector('[data-testid="viewport"] canvas') as HTMLElement;
      const pointerId = (window as unknown as { __pressed: number }).__pressed;
      const how = { pointerId, pointerType: "mouse", clientX, clientY, buttons: 0, bubbles: true };
      canvas.dispatchEvent(new PointerEvent(type, how));
    },
    [type, x, y] as const,
  );
}

/** How far the camera is from what it looks at, which the wheel changes. */
const reach = (page: Page) =>
  page.evaluate(() => {
    const c = window.__alukit?.camera();
    if (!c) throw new Error("no camera");
    return Math.hypot(...c.position.map((x, k) => x - (c.target[k] as number)));
  });

/**
 * After a drag that the view held the pointer for is cancelled: it ended as Esc ends a drag, with
 * no step sent and the project as it was; the wheel moves the camera again; and a move with no
 * button down drives nothing. Soft, so each is checked whatever the others find.
 */
async function abortedByCancel(page: Page, at: readonly [number, number], project: string) {
  const soft = expect.configure({ soft: true });
  soft(await stepsSent(page), "no step sent").toBe(0);
  soft(await page.evaluate(() => window.__alukit?.gesture()), "the drag is over").toBeUndefined();
  const far = await reach(page);
  await page.mouse.wheel(0, -240);
  await soft.poll(() => reach(page), "the wheel moves the camera").toBeLessThan(far);
  await sendPointer(page, "pointermove", [at[0] + 80, at[1]]);
  const gesture = await page.evaluate(() => window.__alukit?.gesture());
  soft(gesture, "a move with no button down drives nothing").toBeUndefined();
  // The button the test still holds comes up, which a cancelled pointer's never does.
  await page.mouse.up();
  soft(await stepsSent(page), "still no step sent").toBe(0);
  soft(await page.evaluate(() => window.__alukit?.rev()), "the first revision still").toBe(0);
  const now = await readFile(join(served.dir, "alukit.json"), "utf8");
  soft(now, "what was dragged is where it started").toBe(project);
}

/** Select's arrow on p1, and the screen points 40 px out along it and 150 mm further. */
async function arrowOfP1(page: Page): Promise<{ press: [number, number]; end: [number, number] }> {
  await selectByIds(page, ["p1"]);
  const gizmo = () => page.evaluate(() => window.__alukit?.gizmo() as { at: V3 } | undefined);
  await expect.poll(gizmo).toMatchObject({ parts: ["move-x"] });
  const { at } = (await gizmo()) as { at: V3 };
  const [o, ten] = [await screen(page, at), await screen(page, [at[0] + 10, at[1], at[2]])];
  const out = 400 / Math.hypot(ten[0] - o[0], ten[1] - o[1]);
  return {
    press: await screen(page, [at[0] + out, at[1], at[2]]),
    end: await screen(page, [at[0] + out + 150, at[1], at[2]]),
  };
}

test("a cancelled pointer aborts a drag of a part's arrow, as Esc does", async ({ page }) => {
  test.setTimeout(120_000);
  served = await serve("ux/move");
  await openTab(page, served, 0);
  const project = await readFile(join(served.dir, "alukit.json"), "utf8");
  const { press, end } = await arrowOfP1(page);
  await notePress(page);
  await page.mouse.move(press[0], press[1]);
  await page.mouse.down();
  await page.mouse.move(end[0], end[1], { steps: 12 });
  await expect.poll(() => page.evaluate(() => window.__alukit?.gesture()?.kind)).toBe("move");
  const [dx] = await offset(page);
  expect(dx).toBeGreaterThan(100);
  await sendPointer(page, "pointercancel", end);
  await abortedByCancel(page, end, project);
});

test("a cancelled pointer aborts a Move tool's drag, as Esc does", async ({ page }) => {
  test.setTimeout(120_000);
  served = await serve("ux/move");
  await openTab(page, served, 0);
  const project = await readFile(join(served.dir, "alukit.json"), "utf8");
  await pick(page, "b3");
  await moveTool(page);
  const from = await screen(page, [500, 450, 0]);
  await notePress(page);
  await page.mouse.move(from[0], from[1]);
  await page.mouse.down();
  await page.mouse.move(from[0] + 10, from[1], { steps: 2 });
  await page.keyboard.press("ArrowRight");
  const to = await screen(page, [720, 450, 0]);
  await page.mouse.move(to[0], to[1], { steps: 10 });
  await expect.poll(() => page.evaluate(() => window.__alukit?.gesture()?.kind)).toBe("move");
  const [dx] = await offset(page);
  expect(dx).toBeGreaterThan(150);
  await sendPointer(page, "pointercancel", to);
  await abortedByCancel(page, to, project);
});

test("a tool chosen during a drag of a part's arrow gives the camera back", async ({ page }) => {
  test.setTimeout(120_000);
  served = await serve("ux/move");
  await openTab(page, served, 0);
  const { press, end } = await arrowOfP1(page);
  await notePress(page);
  await page.mouse.move(press[0], press[1]);
  await page.mouse.down();
  await page.mouse.move(end[0], end[1], { steps: 12 });
  await expect.poll(() => page.evaluate(() => window.__alukit?.gesture()?.kind)).toBe("move");
  // D, with the button still held: Move takes over, and Select's arrow, which was being
  // dragged, goes.
  await page.keyboard.press("d");
  await expect(page.getByTestId("tool-move")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => page.evaluate(() => window.__alukit?.gizmo())).toBeUndefined();
  await page.mouse.up();
  const far = await reach(page);
  await page.mouse.wheel(0, -240);
  await expect.poll(() => reach(page), "the wheel moves the camera").toBeLessThan(far);
  expect(await stepsSent(page)).toBe(0);
});

test("on the 1,008-bar lattice a Move's preview and its step each answer within 500 ms at the server (review M6)", async ({
  page,
}) => {
  test.setTimeout(300_000);
  served = await serve("ux/lattice", async (dir) => {
    const r = await cli(["do", dir, JSON.stringify(latticeBatch())]);
    expect(r.code, r.err).toBe(0);
  });
  await page.goto(served.appUrl);
  await waitDrawn(page, 0, 120_000);
  // The second frame, as a person picks it: its front top rail in the outline, then, from the
  // menu (Shift+F10), the whole assembly that rail is joined in.
  await selectByIds(page, ["b21"]);
  await page.getByTestId("skip-link").focus();
  await page.keyboard.press("Shift+F10");
  const menu = page.getByTestId("context-menu");
  await expect(menu).toHaveAttribute("aria-label", "Actions on b21");
  await menu.locator('[data-action="select-assembly"]').click();
  await expect.poll(() => page.evaluate(() => window.__alukit?.selection().length)).toBe(12);
  // Each step request the app sends, timed by the browser from request to response: the
  // server's work, which the review measured at about 2 s each for the preview and the step.
  const answers: { dry: boolean; ms: number }[] = [];
  page.on("requestfinished", (req) => {
    if (req.method() !== "POST" || !req.url().endsWith("/api/commands")) return;
    const body = JSON.parse(req.postData() ?? "{}") as { dryRun?: boolean };
    answers.push({ dry: body.dryRun === true, ms: req.timing().responseEnd });
  });
  await moveTool(page);
  await page.keyboard.type("0, 0, 300");
  await expect
    .poll(() => answers.filter((a) => a.dry).length, { timeout: 30_000 })
    .toBeGreaterThan(0);
  await expect(page.getByTestId("joint-preview")).not.toBeEmpty();
  await page.keyboard.press("Enter");
  await waitDrawn(page, 1, 60_000);
  await expect.poll(() => answers.filter((a) => !a.dry).length).toBe(1);
  const said = answers.map((a) => `${a.dry ? "dry run" : "step"} ${a.ms.toFixed(0)} ms`);
  test.info().annotations.push({ type: "server times", description: said.join(", ") });
  // The frame's ends all stay joined, and no free end waits where one lands: the step is the
  // transform alone, with no join to ask for.
  const log = await cli(["log", served.dir, "--json"]);
  const entries = (JSON.parse(log.out) as { entries: { what: string }[] }).entries;
  expect(entries.at(-1)?.what).toBe("transform");
  for (const a of answers) {
    const what = a.dry ? "the preview's dry run" : "the step";
    expect(a.ms, `${what}: ${a.ms.toFixed(0)} ms`).toBeLessThan(500);
  }
});
