import { expect, test } from "@playwright/test";
import { isTabStop } from "../../src/ui/tab-stop.ts";

/**
 * What `isTabStop` (src/ui/tab-stop.ts) answers, against where the Tab key really goes in
 * Chromium. No other browser is tested.
 */

/** A name, whether Tab stops at the element marked `IT`, and the page's HTML for it. */
const CASES: readonly (readonly [name: string, stops: boolean, html: string])[] = [
  ["a button", true, "<button IT>x</button>"],
  ["a disabled button", false, "<button IT disabled>x</button>"],
  ["a button off only by its words", true, '<button IT aria-disabled="true">x</button>'],
  ["a button out of the Tab order", false, '<button IT tabindex="-1">x</button>'],
  [
    "a button in a disabled fieldset",
    false,
    "<fieldset disabled><div><button IT>x</button></div></fieldset>",
  ],
  [
    "a button in a disabled fieldset's legend",
    true,
    "<fieldset disabled><legend><button IT>x</button></legend></fieldset>",
  ],
  ["an input", true, "<input IT>"],
  ["an input in a disabled fieldset", false, "<fieldset disabled><input IT></fieldset>"],
  ["a hidden input", false, '<input IT type="hidden">'],
  ["a list", true, "<select IT><option>x</option></select>"],
  ["a text area", true, "<textarea IT></textarea>"],
  ["a link", true, '<a IT href="#x">x</a>'],
  ["a link with no address", false, "<a IT>x</a>"],
  ["a link with no address, in the Tab order", true, '<a IT tabindex="0">x</a>'],
  ["a summary", true, "<details><summary IT>x</summary></details>"],
  [
    "a button in closed details",
    false,
    '<details><summary tabindex="-1">x</summary><button IT>x</button></details>',
  ],
  ["a custom control", true, '<div IT role="button" tabindex="0">x</div>'],
  ["what only a script focuses", false, '<div IT tabindex="-1">x</div>'],
  ["a heading", false, "<h3 IT>x</h3>"],
  ["a button with the hidden attribute", false, "<button IT hidden>x</button>"],
  [
    "a button in what is not displayed",
    false,
    '<div style="display: none"><p><button IT>x</button></p></div>',
  ],
  [
    "a button in what is not visible",
    false,
    '<div style="visibility: hidden"><p><button IT>x</button></p></div>',
  ],
  [
    "a visible button in what is not",
    true,
    '<div style="visibility: hidden"><button IT style="visibility: visible">x</button></div>',
  ],
  ["a transparent button", true, '<button IT style="opacity: 0">x</button>'],
  ["a button in what is inert", false, "<div inert><p><button IT>x</button></p></div>"],
];

test("isTabStop answers what the Tab key does, and focuses nothing to find out", async ({
  page,
}) => {
  const html = CASES.map(([name, , code]) => code.replace("IT", `data-it="${name}"`));
  await page.setContent(
    `<button id="start">x</button>${html.join("\n")}<button id="end">x</button>`,
  );

  // Where Tab goes, from the start to the end.
  await page.locator("#start").focus();
  const went: string[] = [];
  for (let i = 0; i <= CASES.length && went.at(-1) !== "end"; i++) {
    await page.keyboard.press("Tab");
    went.push(
      await page.evaluate(() => {
        const at = document.activeElement;
        return at?.getAttribute("data-it") ?? at?.id ?? "";
      }),
    );
  }
  expect(went).toEqual([...CASES.filter(([, stops]) => stops).map(([name]) => name), "end"]);

  // And what the app's own function answers.
  await page.evaluate(() => {
    const moved: string[] = [];
    Object.assign(window, { moved });
    for (const type of ["focus", "blur"]) {
      const keep = (e: Event) => moved.push(`${type}: ${(e.target as Element).tagName}`);
      window.addEventListener(type, keep, { capture: true });
    }
  });
  for (const [name, stops] of CASES) {
    const it = page.locator(`[data-it="${name}"]`);
    expect.soft(await it.evaluate(isTabStop), name).toBe(stops);
  }
  expect(await page.evaluate(() => (window as unknown as { moved: string[] }).moved)).toEqual([]);
  await expect(page.locator("#end")).toBeFocused();
});
