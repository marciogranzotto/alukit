import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, type Locator, type Page, type Route, test } from "@playwright/test";
import {
  cli,
  contextMenu,
  docOf,
  openTab,
  type Served,
  serve,
  sideOf,
  waitDrawn,
} from "./helpers.ts";

/**
 * The parts of the app that load later (src/ui/lazy.tsx, docs/ux/integration-decisions.md), while
 * their chunk is on its way and when it does not load. Each test stands between the page and a
 * chunk, and holds, fails or answers each request for it, so what it waits for is a request, never
 * a time. Chromium fetches a module again after its import() failed, which Try again needs; no
 * other browser is tested.
 */

let served: Served;
test.afterEach(async () => {
  await served.stop();
});

type Answer = "hold" | "fail" | "pass";

/** Answers the page's requests for a chunk as `now` says, and keeps what was asked. */
async function standBefore(page: Page, chunk: string, first: Answer) {
  let now = first;
  const held: Route[] = [];
  const answers: Answer[] = [];
  const urls = new Set<string>();
  const give = (route: Route, answer: Answer) =>
    answer === "fail" ? route.abort("connectionrefused") : route.continue();
  await page.route(new RegExp(`/assets/${chunk}-[\\w-]+\\.js`), async (route) => {
    answers.push(now);
    urls.add(route.request().url());
    if (now === "hold") held.push(route);
    else await give(route, now);
  });
  return {
    /** How each request so far was met, in order. */
    answers,
    /** Every address asked for. */
    urls,
    /** Meets the requests from now on as it says, and answers those held when it is no hold. */
    async meet(answer: Answer) {
      now = answer;
      if (answer === "hold") return;
      for (const route of held.splice(0)) await give(route, answer);
    },
  };
}

/** Two frames: by the end of them, what a render's effects do has been done. */
const settled = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

const row = (page: Page, id: string) =>
  page.getByTestId("tree").locator(`[data-id="${id}"]`).first();
/** An entity's row, found with the outline's filter: the groups of joints start closed. */
async function findRow(page: Page, id: string): Promise<Locator> {
  await page.getByRole("searchbox", { name: "Filter the outline" }).fill(id);
  return row(page, id);
}
const tryAgain = (scope: Page | Locator) => scope.getByRole("button", { name: /^Try/ });
/** How far an element starts from the left edge of the nearest box that clips it, px. */
const fromEdge = (el: Locator) =>
  el.evaluate((e) => {
    let box = e.parentElement;
    while (box && getComputedStyle(box).overflowX === "visible") box = box.parentElement;
    return e.getBoundingClientRect().left - (box?.getBoundingClientRect().left ?? 0);
  });

const DID_NOT_LOAD = /^This part of the app did not load \(/;
const STILL_DID_NOT = /^This part of the app still did not load \(/;
const HAS_LOADED = "This part of the app has loaded.";

/**
 * Keeps what a screen reader is given to announce about a part, from now on: the words of a live
 * region when they change in it, and of an alert when it comes. A region that comes with its words
 * does not count: it may not be announced. Answers what there was, in order.
 */
async function listen(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    const heard: string[] = [];
    (window as unknown as { heard: string[] }).heard = heard;
    new MutationObserver((changes) => {
      const said = new Set<Element>();
      for (const c of changes) {
        if (c.type === "childList" && c.addedNodes.length === 0) continue;
        const el = c.target instanceof Element ? c.target : c.target.parentElement;
        const region = el?.closest('[role="status"], [role="alert"], [aria-live]');
        if (region) said.add(region);
        for (const n of c.addedNodes) {
          if (!(n instanceof Element)) continue;
          if (n.matches('[role="alert"]')) said.add(n);
          for (const a of n.querySelectorAll('[role="alert"]')) said.add(a);
        }
      }
      for (const el of said) {
        const words = el.textContent ?? "";
        if (el.isConnected && words.includes("This part of the app")) heard.push(words);
      }
    }).observe(document.body, { childList: true, characterData: true, subtree: true });
  });
  return () => page.evaluate(() => (window as unknown as { heard: string[] }).heard);
}

/** The first control of each sheet that has one before its first heading. */
const selectionOnly = (page: Page) => page.locator("#sheet-panel").getByTestId("selection-only");

/** Where each element is and how large, px. */
const places = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return `${el.tagName} ${el.getAttribute("class")}: ${r.x}, ${r.y}, ${r.width} × ${r.height}`;
    }),
  );
/** The app's own layout, which no part that loads later may move. */
const FRAME = ".topbar, .work, .main > *, .canvas > *, .sheets";
/** With what is above a part, and the failure in its place. */
const FAILED = `${FRAME}, .insp-head, .insp-head *, .lazy-failed, .lazy-failed *`;

/**
 * A part's headings and controls in view, counted, and those that something else is drawn over, at
 * their middle or just inside a corner.
 */
const covered = (part: Locator) =>
  part.evaluate((root) => {
    const over: string[] = [];
    let headings = 0;
    let controls = 0;
    for (const el of root.querySelectorAll("h2, h3, button, input, select, textarea")) {
      // What of it shows: whatever holds it may scroll.
      const r = el.getBoundingClientRect();
      let [left, top, right, bottom] = [r.left, r.top, r.right, r.bottom];
      const clip = (l: number, t: number, w: number, h: number) => {
        left = Math.max(left, l);
        top = Math.max(top, t);
        right = Math.min(right, l + w);
        bottom = Math.min(bottom, t + h);
      };
      clip(0, 0, innerWidth, innerHeight);
      for (let up = el.parentElement; up; up = up.parentElement) {
        if (getComputedStyle(up).overflow === "visible") continue;
        const c = up.getBoundingClientRect();
        clip(c.left, c.top, c.width, c.height);
      }
      if (right - left < 8 || bottom - top < 8) continue;
      if (el.matches("h2, h3")) headings++;
      else controls++;
      // 3 px in from a corner; from a round one (an anchor's dot is a circle), from its curve.
      const set = getComputedStyle(el).borderTopLeftRadius;
      const size = Number.parseFloat(set);
      const radius = set.includes("%") ? (size / 100) * Math.min(r.width, r.height) : size;
      const inset = 3 + (1 - Math.SQRT1_2) * radius;
      const dx = Math.min(inset, (right - left) / 2);
      const dy = Math.min(inset, (bottom - top) / 2);
      for (const [x, y] of [
        [(left + right) / 2, (top + bottom) / 2],
        [left + dx, top + dy],
        [right - dx, top + dy],
        [left + dx, bottom - dy],
        [right - dx, bottom - dy],
      ] as const) {
        const at = document.elementFromPoint(x, y);
        if (at && (el.contains(at) || at.contains(el))) continue;
        over.push(`${el.tagName} "${el.textContent}" under ${at?.tagName} ${at?.className}`);
        break;
      }
    }
    return { headings, controls, over };
  });

/**
 * Keeps, from now on and in order, what Enter and the focus do anywhere but on Try again: each
 * Enter, by what had the focus, and whether the key repeats; each focus and blur; and each click,
 * submit, input or change. Also whether each Enter on Try again repeats, and each POST. What it
 * answers waits for each POST's answer: the server answers an edit once it has saved it, so the
 * project's file can be read after.
 */
async function watch(page: Page) {
  const sent: string[] = [];
  const answers: Promise<unknown>[] = [];
  page.on("request", (r) => {
    if (r.method() !== "POST") return;
    sent.push(new URL(r.url()).pathname);
    answers.push(r.response());
  });
  await page.evaluate(() => {
    const again: boolean[] = [];
    const log: string[] = [];
    Object.assign(window, { again, log });
    for (const type of ["keydown", "focus", "blur", "click", "submit", "input", "change"]) {
      const keep = (e: Event) => {
        const { key, repeat } = e as KeyboardEvent;
        // The window has a focus and a blur of its own.
        if (!(e.target instanceof Element) || (type === "keydown" && key !== "Enter")) return;
        const onAgain = e.target.closest(".lazy-failed") !== null;
        if (onAgain && type === "keydown") again.push(repeat);
        if (onAgain) return;
        const words = `${e.target.tagName} ${e.target.textContent?.trim().slice(0, 40)}`;
        const name = e.target.getAttribute("data-testid") ?? (e.target.id || words);
        const what = type !== "keydown" ? type : repeat ? "Enter again" : "Enter";
        log.push(`${what}: ${name}`);
      };
      window.addEventListener(type, keep, { capture: true });
    }
  });
  return async () => {
    await Promise.all(answers);
    const { again, log } = await page.evaluate(() => {
      const w = window as unknown as { again: boolean[]; log: string[] };
      return { again: w.again, log: w.log };
    });
    const only = (types: RegExp) => log.filter((line) => types.test(line));
    return {
      /** Whether each Enter on Try again repeats. */
      again,
      /** Each Enter after that: `Enter` or, when it repeats, `Enter again`. */
      enters: only(/^Enter/),
      /** What an Enter, or anything else, did. */
      acts: only(/^(click|submit|input|change): /),
      /** Where the focus went, and what it left. */
      focus: only(/^(focus|blur): /),
      /** All of it but the focus, in order. */
      steps: only(/^(?!focus|blur)/),
      sent,
    };
  };
}

/**
 * Holds Enter on the Try again that shows: a first press, then repeats while it tries, as the part
 * loads, and after. Lets it go, checks that the page got the key as it is held, and answers what
 * came of it.
 */
async function holdEnter(page: Page, asked: { meet(answer: Answer): Promise<void> }) {
  const again = tryAgain(page.locator(".lazy-failed"));
  await expect(again).toBeVisible();
  await again.focus();
  const watched = await watch(page);
  await asked.meet("hold");
  await page.keyboard.down("Enter");
  await expect(again).toHaveAccessibleName("Trying again…");
  await page.keyboard.down("Enter");
  await asked.meet("pass");
  // A part that never comes fails here, saying so, well within the test's own limit.
  const until = Date.now() + 15_000;
  for (let after = 0; after < 10; ) {
    if (Date.now() > until) throw new Error("the part did not load within 15 s of Try again");
    await page.keyboard.down("Enter");
    await settled(page);
    if ((await page.locator(".lazy-failed").count()) === 0) after++;
  }
  await page.keyboard.up("Enter");
  await settled(page);

  const did = await watched();
  // A first press and repeats on Try again, and only repeats once it had gone.
  expect(did.again[0]).toBe(false);
  expect(did.again.length).toBeGreaterThan(1);
  expect(did.again.slice(1)).not.toContain(false);
  expect(did.enters.length).toBeGreaterThanOrEqual(5);
  expect(did.enters.filter((enter) => !enter.startsWith("Enter again: "))).toEqual([]);
  return did;
}

/**
 * What a key could have changed: what is selected, the step, the tool, what is open on the page,
 * and all of the part, what its fields hold included. Not which element has the focus.
 */
const stateOf = async (page: Page, part: Locator) => ({
  ...(await page.evaluate(() => ({
    selection: window.__alukit?.selection(),
    rev: window.__alukit?.rev(),
    tool: window.__alukit?.tool().name,
    open: document.querySelectorAll('[role="dialog"], .popover, [aria-expanded="true"]').length,
  }))),
  part: await part.evaluateAll((roots) =>
    roots.flatMap((root) =>
      [root, ...root.querySelectorAll("*")].map((el) =>
        [
          el.tagName,
          el.getAttribute("class"),
          el.getAttribute("aria-expanded"),
          el.getAttribute("aria-pressed"),
          (el as HTMLInputElement).value,
          el.childElementCount === 0 ? el.textContent : "",
        ].join("|"),
      ),
    ),
  ),
});

/** A part in another tab, where it loads as usual and no key is pressed, with all it shows there. */
async function asUsual(
  page: Page,
  open: (page: Page) => Promise<void>,
  part: (page: Page) => Locator,
): Promise<Page> {
  const usual = await page.context().newPage();
  await openTab(usual, served, 0);
  await open(usual);
  await expect(part(usual)).toBeVisible();
  await expect(part(usual).locator('[aria-busy="true"]')).toHaveCount(0);
  return usual;
}

test("a first click while the fields load: all it showed stays in place, and they arrive and work", async ({
  page,
}) => {
  test.setTimeout(60_000);
  served = await serve("cart");
  const fields = await standBefore(page, "SelectedFields", "hold");
  await openTab(page, served, 0);
  await expect.poll(() => fields.answers).toEqual(["hold"]);

  // Their column always has room for its scrollbar. A table's right-aligned heads, which have the
  // class `right` too, must not: it would move them off their numbers. Headless Chromium hides
  // scrollbars, so this reads the styles, not the room they take.
  const gutters = (selector: string) =>
    page
      .locator(selector)
      .evaluateAll((els) => els.map((el) => getComputedStyle(el).scrollbarGutter));
  expect(await gutters("aside.right")).toEqual(["stable"]);
  expect(await gutters("th.right")).toEqual(["auto", "auto"]);

  // What is selected shows at once, with its actions; the fields' place is empty, and busy.
  const props = page.getByTestId("properties");
  const area = page.getByTestId("insp-fields");
  await row(page, "b1").click();
  await expect(props.locator("h2")).toContainText("b1");
  await expect(area).toHaveAttribute("aria-busy", "true");
  await expect(area).toBeEmpty();
  // Its key works as ever, and so does its row in the help.
  await page.keyboard.press("Delete");
  await expect(page.getByTestId("delete-dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("delete-dialog")).toBeHidden();
  await page.keyboard.press("?");
  await expect(page.getByTestId("help")).toContainText("Delete the selection in Select");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("help")).toBeHidden();
  // And so does another click, with nothing asked for again.
  await row(page, "b2").click();
  await expect(props.locator("h2")).toContainText("b2");
  expect(fields.answers).toEqual(["hold"]);

  // Delete is pressed as the fields arrive, and let go after: nothing above them, nor the view,
  // moves or is made again, and the focus stays on it.
  const look = () =>
    page.evaluate(() => {
      const w = window as unknown as { kept?: Element[] };
      const now = [
        ...document.querySelectorAll(
          '[data-testid="viewport"], [data-testid="insp-fields"], .insp-head, .insp-head *',
        ),
        document.activeElement as Element,
      ];
      w.kept ??= now;
      return {
        same: now.length === w.kept.length && now.every((el, i) => el === w.kept?.[i]),
        at: now.map((el) => {
          const r = el.getBoundingClientRect();
          // The fields' place grows down as they come: where it starts and its width stay.
          return el.getAttribute("data-testid") === "insp-fields"
            ? [r.x, r.y, r.width]
            : [r.x, r.y, r.width, r.height];
        }),
      };
    });
  const del = props.locator('.insp-head [data-action="delete"]');
  const box = await del.boundingBox();
  if (!box) throw new Error("Delete is not shown");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(del).toBeFocused();
  const before = await look();
  await fields.meet("pass");
  await expect(page.getByTestId("row-length")).toBeVisible();
  await expect(area).toHaveAttribute("aria-busy", "false");
  await settled(page);
  expect(await look()).toEqual({ ...before, same: true });
  expect(await page.evaluate(() => window.__alukit?.selection())).toEqual(["b2"]);
  await page.mouse.up();
  await expect(page.getByTestId("delete-dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("delete-dialog")).toBeHidden();

  // They are b2's, and they work: an edit is one step, and one undo takes it back.
  const label = page.getByTestId("field-label");
  await label.fill("front right post");
  await label.press("Enter");
  await waitDrawn(page, 1);
  const b2 = async () =>
    ((await docOf(served.dir)).bars as Record<string, { label?: string }>).b2?.label;
  expect(await b2()).toBe("front right post");
  await expect(props.locator("h2")).toContainText("front right post");
  await page.getByTestId("undo").click();
  await waitDrawn(page, 2);
  expect(await b2()).toBeUndefined();
  await expect(label).toHaveValue("");
  expect(fields.answers).toEqual(["hold"]);
});

test("the fields that do not load: quiet until needed, then Try again, by keyboard, until they do", async ({
  page,
}) => {
  test.setTimeout(60_000);
  served = await serve("cart");
  const fields = await standBefore(page, "SelectedFields", "fail");
  const failed = page.waitForEvent("requestfailed", (r) => /SelectedFields/.test(r.url()));
  await openTab(page, served, 0);
  const heard = await listen(page);

  // Nobody needs them yet: the request made ahead fails, and nothing says so.
  await failed;
  await settled(page);
  expect(fields.answers).toEqual(["fail"]);
  await expect(page.locator(".lazy-failed")).toHaveCount(0);

  // Selecting something asks again. Until that fails there is no failure, only their busy place.
  const area = page.getByTestId("insp-fields");
  await fields.meet("hold");
  await row(page, "b1").click();
  await expect.poll(() => fields.answers).toEqual(["fail", "hold"]);
  await expect(area).toHaveAttribute("aria-busy", "true");
  await expect(area).toBeEmpty();
  const rowFocused = () =>
    page.evaluate(() => document.activeElement?.closest("[data-id]")?.getAttribute("data-id"));
  const focusBefore = await rowFocused();
  await fields.meet("fail");
  await expect(area.getByRole("alert")).toHaveText(DID_NOT_LOAD);
  await expect(area).toContainText("reload the page");
  await expect(area).toHaveAttribute("aria-busy", "false");
  expect(await rowFocused()).toBe(focusBefore);
  expect(await heard()).toEqual([expect.stringMatching(DID_NOT_LOAD)]);

  // Tab reaches Try again from the actions above it.
  const again = tryAgain(area);
  await page.locator(".insp-head button").last().focus();
  await page.keyboard.press("Tab");
  await expect(again).toBeFocused();

  // It says that it is trying and keeps the focus; pressed again, it asks for nothing more.
  await fields.meet("hold");
  await page.keyboard.press("Enter");
  await expect(again).toHaveText(/Trying again…/);
  await expect(again).toHaveAccessibleName("Trying again…");
  await expect(again).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Enter");
  await settled(page);
  expect(fields.answers).toEqual(["fail", "hold", "hold"]);
  await expect(again).toBeFocused();

  // It fails again, which is announced, once; the focus stays on Try again.
  await fields.meet("fail");
  await expect(again).not.toHaveAttribute("aria-disabled");
  await expect(again).toHaveAccessibleName("Try again");
  await expect(area).toContainText("did not load");
  await settled(page);
  await expect(again).toBeFocused();
  const twice = [expect.stringMatching(DID_NOT_LOAD), expect.stringMatching(STILL_DID_NOT)];
  expect(await heard()).toEqual(twice);

  // Then it loads, from the same address. That is announced once, the focus goes to the fields'
  // heading, and on to their first control with Tab, and the selection is as it was.
  await fields.meet("pass");
  await page.keyboard.press("Space");
  await expect(page.getByTestId("row-length")).toBeVisible();
  await expect(page.locator(".lazy-failed")).toHaveCount(0);
  await settled(page);
  await expect(area.getByRole("heading", { name: "Bar", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(area.getByRole("button", { name: "Split b1 at…" })).toBeFocused();
  expect(await heard()).toEqual([...twice, HAS_LOADED]);
  expect(fields.answers).toEqual(["fail", "hold", "hold", "pass"]);
  expect([...fields.urls]).toHaveLength(1);
  expect([...fields.urls][0]).toMatch(/\.js$/);
  expect(await page.evaluate(() => window.__alukit?.selection())).toEqual(["b1"]);
  const label = page.getByTestId("field-label");
  await label.fill("front left post");
  await label.press("Enter");
  await waitDrawn(page, 1);
  await expect(page.getByTestId("properties").locator("h2")).toContainText("front left post");
});

test("Try again works in every other part that loads later", async ({ page }) => {
  test.setTimeout(120_000);
  served = await serve("cart");
  await openTab(page, served, 0);
  const corner = await page.evaluate(() => window.__alukit?.corners()[0]?.key);
  if (!corner) throw new Error("the cart has no corner");
  const tab = (name: RegExp) => () => page.getByRole("tab", { name }).click();
  const records = page.getByTestId("records").first();
  const inspector = page.locator(`[data-testid="properties"][data-corner="${corner}"]`);
  const parts: {
    chunk: string;
    open: () => Promise<void>;
    shows: Locator;
    /** Where the focus goes: what holds the part, unless a heading of its comes first. */
    to?: Locator;
    /** The part's first control, where Tab goes from there. */
    first?: Locator;
  }[] = [
    { chunk: "Bom", open: tab(/^BOM/), shows: page.getByTestId("bom").first() },
    { chunk: "Machining", open: tab(/^Machining/), shows: page.getByTestId("machining").first() },
    { chunk: "OrderCosts", open: tab(/^Order/), shows: page.getByTestId("order").first() },
    {
      chunk: "ProblemsSheet",
      open: tab(/^Problems/),
      shows: page.getByTestId("problems").first(),
    },
    {
      chunk: "Records",
      open: tab(/^Records/),
      shows: records,
      to: records.getByRole("heading").first(),
      first: records.locator("a[href], button, input, select, textarea").first(),
    },
    {
      chunk: "Settings",
      open: () => page.getByTestId("open-settings").click(),
      shows: page.getByTestId("settings-form"),
    },
    {
      chunk: "CornerInspector",
      open: () => row(page, `corner:${corner}`).click(),
      shows: inspector,
      to: inspector.getByRole("heading", { level: 2 }),
      first: inspector.locator(".corner-ends").getByRole("button").first(),
    },
  ];
  const heard = await listen(page);
  for (const {
    chunk,
    open,
    shows,
    to = page.locator("#sheet-panel"),
    first = selectionOnly(page),
  } of parts) {
    await test.step(chunk, async () => {
      const before = (await heard()).length;
      const part = await standBefore(page, chunk, "fail");
      await open();
      const failure = page.locator(".lazy-failed");
      const again = tryAgain(failure);
      await expect(failure.getByRole("alert")).toContainText("did not load");
      await expect(failure.getByRole("alert")).toContainText("reload the page");
      await expect(again).toBeInViewport();
      // Off the edge of what holds them, which would cut off the button's focus ring (3 px).
      for (const el of [failure.getByRole("alert"), again]) {
        expect.soft(await fromEdge(el), chunk).toBeGreaterThanOrEqual(3);
      }
      await again.focus();
      await page.keyboard.press("Enter");
      await expect.poll(() => part.answers).toEqual(["fail", "fail"]);
      await expect(again).not.toHaveAttribute("aria-disabled");
      await expect(again).toBeFocused();
      await part.meet("pass");
      await page.keyboard.press("Enter");
      await expect(shows).toBeVisible();
      await expect(failure).toHaveCount(0);
      expect(part.answers).toEqual(["fail", "fail", "pass"]);
      expect([...part.urls]).toHaveLength(1);
      await settled(page);
      expect((await heard()).slice(before)).toEqual([
        expect.stringMatching(DID_NOT_LOAD),
        expect.stringMatching(STILL_DID_NOT),
        HAS_LOADED,
      ]);
      if (chunk === "Settings") {
        // A dialog takes the focus itself. Closed, it gives it back to what opened it: Try again,
        // which had it when the dialog took it, has gone.
        await expect(shows.getByTestId("settings-name")).toBeFocused();
        await page.keyboard.press("Escape");
        await expect(shows).toBeHidden();
        await expect(page.getByTestId("open-settings")).toBeFocused();
      } else {
        // Every other part leaves it on none of its controls, and Tab goes on to the first.
        await expect(to).toBeFocused();
        await page.keyboard.press("Tab");
        await expect(first).toBeFocused();
      }
    });
  }
});

test("Try again asks again for a chunk that the part's own chunk imports", async ({ page }) => {
  test.setTimeout(60_000);
  served = await serve("cart");
  // The Problems sheet's chunk loads; the open items it shares with Order & costs do not.
  const shared = await standBefore(page, "OpenItems", "fail");
  const own = await standBefore(page, "ProblemsSheet", "pass");
  await openTab(page, served, 0);
  await page.getByRole("tab", { name: /^Problems/ }).click();
  const failure = page.locator(".lazy-failed");
  await expect(failure.getByRole("alert")).toContainText("did not load");
  expect(own.answers).toContain("pass");
  expect(new Set(shared.answers)).toEqual(new Set(["fail"]));
  await shared.meet("pass");
  await tryAgain(failure).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("problems").first()).toBeVisible();
  await expect(failure).toHaveCount(0);
  expect(shared.answers.at(-1)).toBe("pass");
  expect([...shared.urls]).toHaveLength(1);
  await settled(page);
  await expect(page.locator("#sheet-panel")).toBeFocused();
});

/** The parts whose Try again is looked at closely: one below what is selected, one over the app,
 * and one that fills the column. */
const CLOSELY: Record<
  string,
  {
    chunk: string;
    open: (page: Page) => Promise<void>;
    part: (page: Page) => Locator;
    /** Where the focus goes as it loads: its heading; or, in a dialog, the field it chooses. */
    to: (part: Locator) => Locator;
    /** Its first control, where Tab goes from there: none for a dialog, which is the exception. */
    first?: (part: Locator) => Locator;
  }
> = {
  "the fields": {
    chunk: "SelectedFields",
    open: (page) => row(page, "b1").click(),
    part: (page) => page.getByTestId("insp-fields").filter({ has: page.locator("h3") }),
    to: (part) => part.getByRole("heading", { name: "Bar", exact: true }),
    first: (part) => part.getByRole("button", { name: "Split b1 at…" }),
  },
  Settings: {
    chunk: "Settings",
    open: (page) => page.getByTestId("open-settings").click(),
    part: (page) => page.getByRole("dialog"),
    to: (part) => part.getByTestId("settings-name"),
  },
  "the corner inspector": {
    chunk: "CornerInspector",
    open: async (page) => {
      const corner = await page.evaluate(() => window.__alukit?.corners()[0]?.key);
      await row(page, `corner:${corner}`).click();
    },
    part: (page) => page.locator(".props.corner"),
    to: (part) => part.getByRole("heading", { level: 2 }),
    first: (part) => part.locator(".corner-ends").getByRole("button").first(),
  },
};

/**
 * What Enter, held, does on Settings' own button with no failure, and so what it may do once
 * Settings has loaded after Try again: in its name, it saves the form, which nothing has changed,
 * so that closes; on the button, which then has the focus, it opens it again. Measured on `main`
 * (`1fd6794`), before any of this: there too, nothing is sent and the project stays as it is.
 */
const heldInSettings = (enters: number) =>
  Array.from({ length: enters }, (_, i) =>
    i % 2 === 0
      ? ["Enter again: settings-name", "click: settings-save", "submit: settings-form"]
      : ["Enter again: open-settings", "click: open-settings"],
  ).flat();

const LOOKS: Record<string, (page: Page) => Promise<void>> = {
  "at its usual size": async () => {},
  // Its text alone, as WCAG 1.4.4 has it.
  "with its text doubled": (page) =>
    page.evaluate(() => {
      const root = document.documentElement;
      const set = getComputedStyle(root);
      for (const size of ["display", "title", "figure", "body", "small", "tiny", "mono"]) {
        for (const token of [`--fs-${size}`, `--lh-${size}`]) {
          const px = Number.parseFloat(set.getPropertyValue(token));
          if (px > 0) root.style.setProperty(token, `${2 * px}px`);
        }
      }
    }),
  "in a narrow window": (page) => page.setViewportSize({ width: 1000, height: 700 }),
};

for (const [name, { chunk, open, part, to, first }] of Object.entries(CLOSELY)) {
  for (const [look, setLook] of Object.entries(LOOKS)) {
    test(`${name}, ${look}: Try again by keyboard leads into it, and moves and covers nothing`, async ({
      page,
    }) => {
      test.setTimeout(60_000);
      served = await serve("cart");
      const asked = await standBefore(page, chunk, "fail");
      await openTab(page, served, 0);
      await setLook(page);
      await settled(page);
      const heard = await listen(page);
      const frame = await places(page, FRAME);
      await open(page);
      const again = tryAgain(page.locator(".lazy-failed"));
      await expect(again).toBeInViewport({ ratio: 1 });
      await again.focus();
      const failed = await places(page, FAILED);
      const above = await places(page, ".insp-head, .insp-head *");

      // While it tries, and once it has failed again, all of it is where it was.
      await asked.meet("hold");
      await page.keyboard.press("Enter");
      await expect(again).toHaveAccessibleName("Trying again…");
      await settled(page);
      expect(await places(page, FAILED)).toEqual(failed);
      await asked.meet("fail");
      await expect(again).toHaveAccessibleName("Try again");
      await settled(page);
      expect(await places(page, FAILED)).toEqual(failed);
      await expect(again).toBeFocused();
      const twice = [expect.stringMatching(DID_NOT_LOAD), expect.stringMatching(STILL_DID_NOT)];
      expect(await heard()).toEqual(twice);

      // Once it loads, the person is in it, and sees where. The focus goes straight there: no
      // control has it, or loses it, on the way.
      const watched = await watch(page);
      await asked.meet("pass");
      await page.keyboard.press("Enter");
      await expect(part(page)).toBeVisible();
      await settled(page);
      expect(await heard()).toEqual([...twice, HAS_LOADED]);
      await expect(to(part(page))).toBeFocused();
      expect((await watched()).focus).toEqual([expect.stringMatching(/^focus: /)]);
      await expect(page.locator(":focus-visible")).toBeInViewport({ ratio: 1 });
      const { headings, controls, over } = await covered(part(page));
      expect(over).toEqual([]);
      expect(headings).toBeGreaterThan(0);
      expect(controls).toBeGreaterThan(0);
      expect(await places(page, FRAME)).toEqual(frame);
      expect(await places(page, ".insp-head, .insp-head *")).toEqual(above);
      if (first) {
        await page.keyboard.press("Tab");
        await expect(first(part(page))).toBeFocused();
      }
    });
  }

  test(`${name}: Try again does not take back the focus from where it has gone meanwhile`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    served = await serve("cart");
    const asked = await standBefore(page, chunk, "fail");
    await openTab(page, served, 0);
    const heard = await listen(page);
    await open(page);
    const again = tryAgain(page.locator(".lazy-failed"));
    // The first request has failed before any is held.
    await expect(again).toBeVisible();
    /** Tries again, by keyboard, and goes back one stop before the answer: where that is. */
    const goOn = async () => {
      await asked.meet("hold");
      await again.focus();
      await page.keyboard.press("Enter");
      await expect(again).toHaveAccessibleName("Trying again…");
      await page.keyboard.press("Shift+Tab");
      await expect(again).not.toBeFocused();
      const at = await page.evaluateHandle(() => document.activeElement);
      expect(await at.evaluate((el) => el !== null && el !== document.body)).toBe(true);
      return () => at.evaluate((el) => el === document.activeElement);
    };

    let stays = await goOn();
    await asked.meet("fail");
    await expect(again).toHaveAccessibleName("Try again");
    await settled(page);
    expect(await stays()).toBe(true);

    stays = await goOn();
    await asked.meet("pass");
    await expect(part(page)).toBeVisible();
    await settled(page);
    expect(await heard()).toEqual([
      expect.stringMatching(DID_NOT_LOAD),
      expect.stringMatching(STILL_DID_NOT),
      HAS_LOADED,
    ]);
    if (!first) {
      // It is modal, so it has the focus while it is open; closed, it gives it back.
      await expect(to(part(page))).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(part(page)).toBeHidden();
    }
    expect(await stays()).toBe(true);
  });

  const held = first ? "nothing in it" : "only what it does on the button that opens it";
  test(`${name}: Enter held on Try again, and on past its load, does ${held}`, async ({ page }) => {
    test.setTimeout(60_000);
    served = await serve("cart");
    const file = join(served.dir, "alukit.json");
    const saved = await readFile(file, "utf8");
    const usual = await asUsual(page, open, part);

    const asked = await standBefore(page, chunk, "fail");
    await openTab(page, served, 0);
    await open(page);
    const did = await holdEnter(page, asked);

    // It sent nothing, and changed nothing in the project.
    expect.soft(did.sent).toEqual([]);
    expect.soft(await readFile(file, "utf8")).toBe(saved);
    if (first) {
      // Nothing in the part, or elsewhere, took it. The focus went straight to where it stays.
      expect.soft(did.acts).toEqual([]);
      expect.soft(did.enters.filter((enter) => enter.includes("BODY"))).toEqual([]);
      expect.soft(did.focus).toEqual([expect.stringMatching(/^focus: /)]);
      await expect.soft(to(part(page))).toBeFocused();
    } else {
      // This, in this order, and nothing more: so it is closed after an odd number of them.
      expect(did.steps).toEqual(heldInSettings(did.enters.length));
      const closed = did.enters.length % 2 === 1;
      if (closed) await usual.keyboard.press("Escape");
      await expect(part(usual)).toHaveCount(closed ? 0 : 1);
      await expect(closed ? page.getByTestId("open-settings") : to(part(page))).toBeFocused();
    }
    // All it shows is what it shows where nothing failed, and no key was pressed but Escape.
    const normal = await stateOf(usual, part(usual));
    await expect.soft.poll(() => stateOf(page, part(page))).toEqual(normal);
  });

  if (first) {
    test(`${name}: Enter pressed again once it has loaded does nothing, and Tab goes to its first control`, async ({
      page,
    }) => {
      test.setTimeout(60_000);
      served = await serve("cart");
      const file = join(served.dir, "alukit.json");
      const saved = await readFile(file, "utf8");
      const usual = await asUsual(page, open, part);
      const asked = await standBefore(page, chunk, "fail");
      await openTab(page, served, 0);
      await open(page);
      const again = tryAgain(page.locator(".lazy-failed"));
      await expect(again).toBeVisible();
      await again.focus();
      await asked.meet("pass");
      await page.keyboard.press("Enter");
      await expect(part(page)).toBeVisible();
      await expect(again).toHaveCount(0);
      await settled(page);
      const watched = await watch(page);
      await page.keyboard.press("Enter");
      await settled(page);
      const did = await watched();
      expect(did.enters).toEqual([expect.stringMatching(/^Enter: (?!BODY)/)]);
      expect.soft(did.acts).toEqual([]);
      expect.soft(did.focus).toEqual([]);
      expect.soft(did.sent).toEqual([]);
      expect.soft(await readFile(file, "utf8")).toBe(saved);
      // What it shows comes to what it shows where no key was pressed. Some of it may have been on
      // its way as Enter was, such as the corner inspector's arrangements.
      const normal = await stateOf(usual, part(usual));
      await expect.soft.poll(() => stateOf(page, part(page))).toEqual(normal);
      // The part is still there, for Tab to go to its first control.
      await expect(part(page)).toBeVisible();
      await page.keyboard.press("Tab");
      await expect(first(part(page))).toBeFocused();
    });
  }
}

/** Where the focus is when it is on what holds a part: whether its ring shows, and where. */
const ring = (page: Page) =>
  page.locator(":focus").evaluate((el) => {
    const s = getComputedStyle(el);
    const { width, height } = el.getBoundingClientRect();
    return {
      shows: el.matches(":focus-visible") && s.outlineStyle !== "none" && width > 0 && height > 0,
      inside: Number.parseFloat(s.outlineOffset) + Number.parseFloat(s.outlineWidth) <= 0,
    };
  });

/**
 * Loads a part with Enter held on its Try again, then presses Enter once more. Neither does
 * anything, or changes the project. The focus goes to `to` and nowhere else on the way, shows
 * there, and stays.
 */
async function loadQuietly(
  page: Page,
  asked: { meet(answer: Answer): Promise<void> },
  to: Locator,
) {
  const file = join(served.dir, "alukit.json");
  const saved = await readFile(file, "utf8");
  const selection = () => page.evaluate(() => window.__alukit?.selection());
  const selected = await selection();

  const held = await holdEnter(page, asked);
  expect.soft(held.acts).toEqual([]);
  expect.soft(held.sent).toEqual([]);
  expect.soft(held.enters.filter((enter) => enter.includes("BODY"))).toEqual([]);
  expect.soft(held.focus).toEqual([expect.stringMatching(/^focus: /)]);
  await expect(to).toBeFocused();
  expect((await ring(page)).shows).toBe(true);

  const watched = await watch(page);
  await page.keyboard.press("Enter");
  await settled(page);
  const pressed = await watched();
  expect(pressed.enters).toEqual([expect.stringMatching(/^Enter: (?!BODY)/)]);
  expect.soft(pressed.acts).toEqual([]);
  expect.soft(pressed.sent).toEqual([]);
  expect.soft(pressed.focus).toEqual([]);
  await expect(to).toBeFocused();
  expect.soft(await selection()).toEqual(selected);
  expect.soft(await readFile(file, "utf8")).toBe(saved);
}

test("a sheet whose first control comes before its first heading: its panel has the focus, and Tab goes to that control", async ({
  page,
}) => {
  test.setTimeout(60_000);
  served = await serve("cart");
  const asked = await standBefore(page, "ProblemsSheet", "fail");
  await openTab(page, served, 0);
  await page.getByRole("tab", { name: /^Problems/ }).click();
  const panel = page.locator("#sheet-panel");
  await loadQuietly(page, asked, panel);
  expect(await ring(page)).toEqual({ shows: true, inside: true });
  await expect(panel.getByRole("heading").first()).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(selectionOnly(page)).toBeFocused();
  // It is no place to go to once it is left.
  await expect(panel).not.toHaveAttribute("tabindex");
});

test("a sheet whose only control before its first heading is hidden: that heading has the focus", async ({
  page,
}) => {
  test.setTimeout(60_000);
  served = await serve("cart");
  const asked = await standBefore(page, "ProblemsSheet", "fail");
  await openTab(page, served, 0);
  // In a sheet of the page's own, as the policy lets no style in.
  await page.evaluate(() => {
    const hide = new CSSStyleSheet();
    hide.replaceSync(".sel-only { visibility: hidden; }");
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, hide];
  });
  await page.getByRole("tab", { name: /^Problems/ }).click();
  const panel = page.locator("#sheet-panel");
  await loadQuietly(page, asked, panel.getByRole("heading").first());
  await expect(selectionOnly(page)).toBeHidden();
});

for (const { sheet, chunk, data, waits, shows } of [
  {
    sheet: "Machining",
    chunk: "Machining",
    data: /\/api\/machining/,
    waits: /^Reading the machining sheet/,
    shows: "machining",
  },
  {
    sheet: "Order & costs",
    chunk: "OrderCosts",
    data: /\/api\/(order|costs)/,
    waits: /^Pricing step/,
    shows: "order",
  },
]) {
  test(`${sheet}, which starts with no control: its panel has the focus, and keeps it when the sheet is drawn again, and Tab then goes to its first control`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    served = await serve("cart");
    const asked = await standBefore(page, chunk, "fail");
    const held: Route[] = [];
    let holding = true;
    await page.route(data, async (route) => {
      if (holding) held.push(route);
      else await route.continue();
    });
    await openTab(page, served, 0);
    await page.getByRole("tab", { name: new RegExp(`^${sheet.split(" ")[0]}`) }).click();
    const panel = page.locator("#sheet-panel");
    await loadQuietly(page, asked, panel);
    await expect(panel).toHaveText(waits);
    await expect(panel.getByRole("heading")).toHaveCount(0);
    expect(await ring(page)).toEqual({ shows: true, inside: true });

    // What it showed is replaced, not the panel.
    await expect.poll(() => held.length).toBeGreaterThan(0);
    holding = false;
    for (const route of held.splice(0)) await route.continue();
    await expect(page.getByTestId(shows).first()).toBeVisible();
    await settled(page);
    await expect(panel).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(selectionOnly(page)).toBeFocused();
    // It is no place to go to once it is left.
    await expect(panel).not.toHaveAttribute("tabindex");
  });
}

test("fields with no control: the focus goes to their heading", async ({ page }) => {
  test.setTimeout(60_000);
  // A point that nothing uses, in a project that a hand edit then makes read-only.
  served = await serve("cart", async (dir) => {
    const point = JSON.stringify({ cmd: "addNode", args: { at: [1, 2, 3] } });
    expect((await cli(["do", dir, point])).code).toBe(0);
  });
  const asked = await standBefore(page, "SelectedFields", "fail");
  await openTab(page, served, 0);
  await writeFile(join(served.dir, "alukit.json"), "{");
  await expect(page.getByTestId("read-only")).toBeVisible();
  // The nodes' group starts closed, and its name selects them: its arrow opens it.
  const nodes = page.getByTestId("tree").getByRole("treeitem", { name: /^Nodes/ });
  await nodes.locator(".twisty").click();
  await row(page, "n1").click();
  const heading = page.getByTestId("insp-fields").getByRole("heading", { name: "Point" });
  await loadQuietly(page, asked, heading);
  await expect(heading).toBeInViewport({ ratio: 1 });
  // It is no place to go to once it is left.
  await page.keyboard.press("Shift+Tab");
  await expect(heading).not.toBeFocused();
  await expect(heading).not.toHaveAttribute("tabindex");
});

test("fields with nothing to show: the focus goes to what holds them and takes up room", async ({
  page,
}) => {
  test.setTimeout(60_000);
  served = await serve("cart");
  const asked = await standBefore(page, "SelectedFields", "fail");
  await openTab(page, served, 0);
  // A pattern's copy of a connection with no connector records, which has no fields and derives
  // nothing of its own: the corner inspector, a part of its own, selects it. The cart's copies
  // are of butts that name no connector (c26, c27). A copy that has connector records shows a
  // Connectors heading instead, which by the rule takes the focus after Try again, as any part's
  // first heading does; no test covers that case.
  const at = await page.evaluate(() => {
    for (const c of window.__alukit?.corners() ?? []) {
      const copy = c.connections.find((id) => /^c\d+@/.test(id));
      if (copy) return { corner: c.key, copy };
    }
    return undefined;
  });
  if (!at) throw new Error("the cart has no corner with a pattern's copy of a connection");
  await row(page, `corner:${at.corner}`).click();
  await page
    .getByTestId("corner-connections")
    .getByRole("button", { name: at.copy, exact: true })
    .click();
  const panel = page.getByTestId("properties");
  await loadQuietly(page, asked, panel);
  expect(await ring(page)).toEqual({ shows: true, inside: true });
  await expect(page.getByTestId("insp-fields")).toBeEmpty();
  // The part has no control for Tab to go to. It goes on from the panel, to the panel's first:
  // that is the shell's, above where the fields would be, and no part of them.
  await page.keyboard.press("Tab");
  await expect(panel.locator(".insp-head").getByRole("button").first()).toBeFocused();
  await expect(page.locator(":focus")).toHaveText(/^Leave out/);
  await expect(panel).not.toHaveAttribute("tabindex");
});

test("a problem's Show while the fields load lights its field when they arrive", async ({
  page,
}) => {
  // The order's project with one bar, sold only with a finish, and the finish taken away.
  served = await serve("order", async (dir) => {
    const edit = [
      { cmd: "removeEntity", args: { id: "b1" } },
      { cmd: "setBar", args: { id: "b2", set: { opt: null } } },
    ];
    expect((await cli(["do", dir, JSON.stringify(edit)])).code).toBe(0);
  });
  const fields = await standBefore(page, "SelectedFields", "hold");
  await openTab(page, served, 0);
  await page.getByRole("tab", { name: /^Problems/ }).click();
  const problem = page
    .getByTestId("problems")
    .locator("li.problem")
    .filter({ hasText: "No finish chosen for b2" })
    .first();
  await problem.getByTestId("show").click();
  await expect(page.getByTestId("properties").locator("h2")).toContainText("b2");
  await expect(page.getByTestId("insp-fields")).toHaveAttribute("aria-busy", "true");
  await fields.meet("pass");
  const finish = page.getByTestId("row-opt-finish");
  await expect(finish).toHaveClass(/pointed/);
  await expect(finish).toBeInViewport();
});

test("fields that come late show the newest revision, and keep what is typed over the next", async ({
  page,
}) => {
  test.setTimeout(60_000);
  served = await serve("cart");
  const fields = await standBefore(page, "SelectedFields", "hold");
  await openTab(page, served, 0);
  await row(page, "b1").click();
  await expect(page.getByTestId("insp-fields")).toHaveAttribute("aria-busy", "true");

  // A revision made while they load is the one they show.
  const labelled = JSON.stringify({ cmd: "label", args: { id: "b1", label: "from the CLI" } });
  expect((await cli(["do", served.dir, labelled])).code).toBe(0);
  await waitDrawn(page, 1);
  await fields.meet("pass");
  const label = page.getByTestId("field-label");
  await expect(label).toHaveValue("from the CLI");

  // Typed and not sent, when the next revision comes: the same field, with its text and the focus.
  await label.fill("typed here");
  const typedIn = await label.elementHandle();
  const add = ["add", "bar", served.dir, "--a", "0,0,0", "--b", "0,-300,0"];
  expect((await cli(add)).code).toBe(0);
  await waitDrawn(page, 2);
  await expect(label).toHaveValue("typed here");
  await expect(label).toBeFocused();
  expect(await label.evaluate((el, was) => el === was, typedIn)).toBe(true);
  await label.press("Enter");
  await waitDrawn(page, 3);
  const bars = (await docOf(served.dir)).bars as Record<string, { label?: string }>;
  expect(bars.b1?.label).toBe("typed here");
});

test("fields that come late to a read-only project are off, and work once it is valid again", async ({
  page,
}) => {
  test.setTimeout(60_000);
  served = await serve("cart");
  const fields = await standBefore(page, "SelectedFields", "hold");
  await openTab(page, served, 0);
  await row(page, "b1").click();
  await expect(page.getByTestId("insp-fields")).toHaveAttribute("aria-busy", "true");

  // A hand edit breaks the file while they load.
  const file = join(served.dir, "alukit.json");
  const good = await readFile(file, "utf8");
  await writeFile(file, "{");
  await expect(page.getByTestId("read-only")).toBeVisible();
  await fields.meet("pass");
  const label = page.getByTestId("field-label");
  await expect(label).toBeVisible();
  await expect(label).toBeDisabled();

  // A valid edit, which is a step, ends it: the same field works.
  await writeFile(file, good.replace('"Hb": "100"', '"Hb": "150"'));
  await waitDrawn(page, 1);
  await expect(page.getByTestId("read-only")).toBeHidden();
  await expect(label).toBeEnabled();
  await label.fill("front left post");
  await label.press("Enter");
  await waitDrawn(page, 2);
  const bars = (await docOf(served.dir)).bars as Record<string, { label?: string }>;
  expect(bars.b1?.label).toBe("front left post");
});

test("an action asked while the fields load: they open it, take no typing, and forget it once deselected", async ({
  page,
}) => {
  test.setTimeout(90_000);
  served = await serve("cart");
  /** A new tab with the fields held, on which the outline's menu was asked to edit c5. */
  const askToEdit = async () => {
    const tab = await page.context().newPage();
    const fields = await standBefore(tab, "SelectedFields", "hold");
    await openTab(tab, served, 0);
    await tab.getByRole("tab", { name: /^Records/ }).click();
    await expect(tab.getByTestId("decision-text")).toBeVisible();
    await (await findRow(tab, "c5")).click({ button: "right" });
    await tab
      .getByTestId("context-menu")
      .getByRole("menuitem", { name: /^Edit c5/ })
      .click();
    await expect(tab.getByTestId("context-menu")).toHaveCount(0);
    await expect(tab.getByTestId("properties").locator("h2")).toContainText("c5");
    await expect(tab.getByTestId("insp-fields")).toHaveAttribute("aria-busy", "true");
    return { tab, fields };
  };
  const through = (tab: Page) => tab.getByTestId("properties").getByTestId("field-through");

  // As it would have, had they been there: the focus goes to the connection's first field.
  const asked = await askToEdit();
  await asked.fields.meet("pass");
  await expect(through(asked.tab)).toBeFocused();
  await asked.tab.close();

  // But the person went on to type elsewhere: every key goes on to what they type in.
  const typing = await askToEdit();
  const text = typing.tab.getByTestId("decision-text");
  await text.click();
  await typing.tab.keyboard.type("glue ");
  await typing.fields.meet("pass");
  await expect(through(typing.tab)).toBeVisible();
  await settled(typing.tab);
  await expect(text).toBeFocused();
  await typing.tab.keyboard.type("the panel");
  await expect(text).toHaveValue("glue the panel");
  await typing.tab.close();

  // And one whose selection went before they came is not taken when it is selected again.
  const left = await askToEdit();
  await (await findRow(left.tab, "b1")).click();
  await left.fields.meet("pass");
  await expect(left.tab.getByTestId("row-length")).toBeVisible();
  await (await findRow(left.tab, "c5")).click();
  await expect(through(left.tab)).toBeVisible();
  await settled(left.tab);
  await expect(through(left.tab)).not.toBeFocused();
  await left.tab.close();
});

/**
 * The fields failed for b1, which was said once; then selected anew, with b2, so that they mount
 * again and ask again, held: the failure they showed shows on, and they are trying again.
 */
async function failThenMountAgain(page: Page) {
  served = await serve("cart");
  const fields = await standBefore(page, "SelectedFields", "fail");
  await openTab(page, served, 0);
  const heard = await listen(page);
  const area = page.getByTestId("insp-fields");
  await row(page, "b1").click();
  await expect(area.getByRole("alert")).toHaveText(DID_NOT_LOAD);
  const asks = fields.answers.length;
  await fields.meet("hold");
  await row(page, "b2").click({ modifiers: ["ControlOrMeta"] });
  await expect.poll(() => fields.answers.length).toBe(asks + 1);
  await expect(area).toContainText("did not load");
  await expect(tryAgain(area)).toHaveAccessibleName("Trying again…");
  await settled(page);
  return { fields, area, heard, once: [expect.stringMatching(DID_NOT_LOAD)] };
}

test("fields that mount again while they do not load: the failure they show is not said again, and their own new one is one alert", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const { fields, area, heard, once } = await failThenMountAgain(page);
  expect.soft(await heard()).toEqual(once);
  await fields.meet("fail");
  await expect(tryAgain(area)).toHaveAccessibleName("Try again");
  await settled(page);
  expect.soft(await heard()).toEqual([...once, expect.stringMatching(DID_NOT_LOAD)]);
  await expect(area.getByRole("alert")).toHaveCount(1);
});

test("fields that mount again while they do not load, and then load: nothing is said", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const { fields, area, heard, once } = await failThenMountAgain(page);
  expect.soft(await heard()).toEqual(once);
  await fields.meet("pass");
  await expect(page.locator(".lazy-failed")).toHaveCount(0);
  await expect(area.locator("h3").first()).toBeVisible();
  await settled(page);
  expect.soft(await heard()).toEqual(once);
});

test("Try again pressed while fields that mounted again ask again: what comes of it is said once, by the status, and no alert", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const { fields, area, heard, once } = await failThenMountAgain(page);
  expect.soft(await heard()).toEqual(once);
  const asks = fields.answers.length;
  await tryAgain(area).focus();
  await page.keyboard.press("Enter");
  await settled(page);
  // It is the request on its way, now asked for by a press too.
  expect(fields.answers).toHaveLength(asks);
  await fields.meet("fail");
  await expect(tryAgain(area)).toHaveAccessibleName("Try again");
  await settled(page);
  expect.soft(await heard()).toEqual([...once, expect.stringMatching(STILL_DID_NOT)]);
  await expect(area.getByRole("alert")).toHaveCount(0);
  await expect(tryAgain(area)).toBeFocused();
});

/**
 * With something asked of the fields while they do not load: Enter held on Try again, then pressed
 * again, and Space too where `to` is a label, do nothing (`loadQuietly`). The focus goes to `to`,
 * which holds `control` and is no control, with its ring, and one Tab goes on to `control`. Left,
 * `to` is no place to go to again.
 */
async function intoAsked(
  page: Page,
  fields: { meet(answer: Answer): Promise<void> },
  to: Locator,
  control: Locator,
  label: boolean,
) {
  await loadQuietly(page, fields, to);
  expect(await ring(page)).toEqual({ shows: true, inside: true });
  if (label) {
    // A label that is clicked focuses its field; a key on the label must not.
    const watched = await watch(page);
    await page.keyboard.press("Space");
    await settled(page);
    const pressed = await watched();
    expect.soft(pressed.acts).toEqual([]);
    expect.soft(pressed.focus).toEqual([]);
    expect.soft(pressed.sent).toEqual([]);
    await expect(to).toBeFocused();
  }
  await page.keyboard.press("Tab");
  await expect(control).toBeFocused();
  // It is no place to go to once it is left: neither a Tab stop nor ringed from inside.
  await expect.soft(to).not.toHaveAttribute("tabindex");
  await expect.soft(to).not.toHaveAttribute("data-lazy-place");
}

/** Selects `id` from the outline while the fields do not load, and opens its menu there. */
async function failedThenMenu(page: Page, id: string) {
  served = await serve("cart");
  const fields = await standBefore(page, "SelectedFields", "fail");
  await openTab(page, served, 0);
  const entity = await findRow(page, id);
  await entity.click();
  await expect(tryAgain(page.getByTestId("insp-fields"))).toBeVisible();
  await entity.click({ button: "right" });
  return { fields, menu: page.getByTestId("context-menu") };
}

test("Split asked while the fields do not load: after Try again, its field's label has the focus, and Tab goes to the field", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const { fields, menu } = await failedThenMenu(page, "b1");
  await menu.getByRole("menuitem", { name: "Split b1 at…" }).click();
  await expect(menu).toHaveCount(0);
  const form = page.getByTestId("split-form");
  const label = form.locator("label", { has: page.getByTestId("split-at") });
  await intoAsked(page, fields, label, form.getByTestId("split-at"), true);
});

test("a hole asked while the fields do not load: after Try again, its distance's label has the focus, and Tab goes to the distance", async ({
  page,
}) => {
  test.setTimeout(60_000);
  served = await serve("cart");
  const fields = await standBefore(page, "SelectedFields", "fail");
  await openTab(page, served, 0);
  await row(page, "b1").click();
  await expect(tryAgain(page.getByTestId("insp-fields"))).toBeVisible();
  const menu = await contextMenu(page, await sideOf(page, served.dir, "b1", 300));
  await menu.getByRole("menuitem", { name: /^Add a hole on b1's face/ }).click();
  await expect(menu).toHaveCount(0);
  const form = page.getByTestId("hole-form");
  const label = form.locator("label", { has: page.getByTestId("hole-at") });
  await intoAsked(page, fields, label, form.getByTestId("hole-at"), true);
});

test("a joint of b5 asked while the fields do not load: after Try again, what holds its first chip has the focus, and Tab goes to the chip", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const { fields, menu } = await failedThenMenu(page, "b5");
  await menu.getByRole("menuitem", { name: "Edit a joint of b5…" }).click();
  await expect(menu).toHaveCount(0);
  const chips = page.getByTestId("row-joints").locator(".joint-list .chips").first();
  await intoAsked(page, fields, chips, chips.getByRole("button").first(), false);
});

test("Edit c5 asked while the fields do not load: after Try again, the cell of its first field has the focus, and Tab goes to the field", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const { fields, menu } = await failedThenMenu(page, "c5");
  await menu.getByRole("menuitem", { name: /^Edit c5/ }).click();
  await expect(menu).toHaveCount(0);
  const through = page.getByTestId("row-through");
  await intoAsked(page, fields, through.locator("td"), through.getByTestId("field-through"), false);
});

test("Try again pressed, then the focus taken elsewhere: what the fields open when they come takes no focus", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const { fields, menu } = await failedThenMenu(page, "b1");
  await menu.getByRole("menuitem", { name: "Split b1 at…" }).click();
  await expect(menu).toHaveCount(0);
  const again = tryAgain(page.getByTestId("insp-fields"));
  await fields.meet("hold");
  await again.focus();
  await page.keyboard.press("Enter");
  await expect(again).toHaveAccessibleName("Trying again…");
  // Back one stop, to no field, before they come.
  await page.keyboard.press("Shift+Tab");
  await expect(again).not.toBeFocused();
  const at = await page.evaluateHandle(() => document.activeElement);
  expect(await at.evaluate((el) => el !== null && el !== document.body)).toBe(true);
  await fields.meet("pass");
  await expect(page.getByTestId("split-form")).toBeVisible();
  await settled(page);
  expect(await at.evaluate((el) => el === document.activeElement)).toBe(true);
});

test("fields that come after Try again and go before their effects run: what is asked of the next fields takes the focus", async ({
  page,
}) => {
  test.setTimeout(60_000);
  served = await serve("cart");
  const fields = await standBefore(page, "SelectedFields", "fail");
  await openTab(page, served, 0);
  await row(page, "b1").click();
  const again = tryAgain(page.getByTestId("insp-fields"));
  await expect(again).toBeVisible();
  await fields.meet("hold");
  await again.focus();
  await page.keyboard.press("Enter");
  await expect(again).toHaveAccessibleName("Trying again…");
  // The render that brings the fields runs in one microtask, their layout effects with it; this
  // observer's callback is the next. Selecting b2 there takes those fields away in the render that
  // follows, another microtask, before the frame after which their passive effects would run.
  await page.evaluate(() => {
    new MutationObserver((_, observer) => {
      const area = document.querySelector('[data-testid="insp-fields"]');
      if (!area || area.childElementCount === 0 || area.querySelector(".lazy-failed")) return;
      observer.disconnect();
      const at = document.activeElement;
      const gone = { focus: `${at?.tagName} ${at?.textContent?.trim()}`, in: area.contains(at) };
      Object.assign(window, { gone });
      document.querySelector<HTMLElement>('[data-testid="tree"] [data-id="b2"]')?.click();
    }).observe(document.body, { childList: true, subtree: true });
  });
  await fields.meet("pass");
  // They came, and their place had the focus, as after any Try again; then b2 was selected.
  const gone = () => page.evaluate(() => (window as unknown as { gone?: object }).gone);
  await expect.poll(gone).toEqual({ focus: expect.stringMatching(/^H3 /), in: true });
  await expect.poll(() => page.evaluate(() => window.__alukit?.selection())).toEqual(["b2"]);
  await settled(page);
  await expect(page.locator(".lazy-failed")).toHaveCount(0);

  // Asked the usual way, with nothing failing: Split's field takes the focus.
  await row(page, "b1").click();
  await row(page, "b1").click({ button: "right" });
  await page.getByTestId("context-menu").getByRole("menuitem", { name: "Split b1 at…" }).click();
  await expect(page.getByTestId("split-at")).toBeFocused();
});

test("Split's field takes the focus as it opens, and not again: a revision leaves the focus in the field typed in", async ({
  page,
}) => {
  test.setTimeout(60_000);
  served = await serve("cart");
  await openTab(page, served, 0);
  await row(page, "b1").click();
  await row(page, "b1").click({ button: "right" });
  await page.getByTestId("context-menu").getByRole("menuitem", { name: "Split b1 at…" }).click();
  await expect(page.getByTestId("split-at")).toBeFocused();
  const tags = page.getByTestId("field-tags");
  const had = await tags.inputValue();
  await tags.click();
  await page.keyboard.press("End");
  await page.keyboard.type(", front");
  // A revision from elsewhere draws the fields again.
  const labelled = JSON.stringify({ cmd: "label", args: { id: "b2", label: "from the CLI" } });
  expect((await cli(["do", served.dir, labelled])).code).toBe(0);
  await waitDrawn(page, 1);
  await settled(page);
  await expect(tags).toBeFocused();
  await expect(tags).toHaveValue(`${had}, front`);
});
