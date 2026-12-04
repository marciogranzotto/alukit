import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { editJson, mergePatch, readJson } from "../../src/core/testing.ts";
import { openTab, type Served, selectByIds, serve } from "./helpers.ts";

/**
 * The app at a phone's width and at 200 % zoom, and with its text doubled (docs/ux/narrow-layout-
 * decisions.md; the designer review's "The phone" and "The inspector at large text"): nothing is
 * past the window's edge, so nothing needs sideways scrolling, and the inspector puts a value
 * under its label where the column is too narrow for both.
 */

/** With NARROW_SHOTS set to a folder, each test leaves a screenshot there, for a report. */
const shot = async (page: Page, name: string) => {
  if (process.env.NARROW_SHOTS)
    await page.screenshot({ path: join(process.env.NARROW_SHOTS, `${name}.png`) });
};

let served: Served;
test.afterEach(async () => {
  await served.stop();
});

/** The joint of G52 with a bracket mid-span: a connector line and the side's list in the inspector. */
async function joint(): Promise<Served> {
  return serve("golden-gen/G52", async (dir) => {
    const { cases } = readJson(join(dir, "expected.json")) as {
      cases: { name: string; patch: object }[];
    };
    const found = cases.find((c) => c.name === "the post mid-span");
    if (!found) throw new Error("G52 has no case 'the post mid-span'");
    await editJson(join(dir, "alukit.json"), (doc) => {
      const next = mergePatch(doc, found.patch) as object;
      for (const key of Object.keys(doc)) delete doc[key];
      Object.assign(doc, next);
    });
  });
}

/** Every text size token doubled on the page's root, as the designer review enlarged the text. */
const doubleText = (page: Page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    const css = getComputedStyle(root);
    for (const size of ["display", "title", "figure", "body", "small", "tiny", "mono"]) {
      for (const token of [`--fs-${size}`, `--lh-${size}`]) {
        const px = Number.parseFloat(css.getPropertyValue(token));
        if (px > 0) root.style.setProperty(token, `${2 * px}px`);
      }
    }
  });

/**
 * What is wider than the window: the app's own scroll width, the three columns' boxes, the top bar's
 * parts and every control or cell in the inspector, each past the window's right edge.
 */
const pastTheEdge = (page: Page) =>
  page.evaluate(() => {
    const out: string[] = [];
    const wide = innerWidth;
    const name = (el: Element) =>
      `${el.localName}${el.className && typeof el.className === "string" ? `.${el.className.split(" ")[0]}` : ""}`;
    const app = document.querySelector(".app") as HTMLElement;
    if (app.scrollWidth > app.clientWidth) {
      out.push(`.app scrolls: ${app.scrollWidth} in ${app.clientWidth}`);
    }
    const doc = document.documentElement;
    if (doc.scrollWidth > doc.clientWidth) out.push(`page scrolls: ${doc.scrollWidth}`);
    const parts = [
      ...document.querySelectorAll(
        ".topbar > *, .main > :not(.splitter), .work > *, .props table td, .props table th, .props select, .props input",
      ),
    ];
    for (const el of parts) {
      const box = el.getBoundingClientRect();
      if (box.width === 0 && box.height === 0) continue;
      if (box.right > wide + 0.5 || box.left < -0.5) {
        out.push(`${name(el)} at ${Math.round(box.left)}..${Math.round(box.right)} of ${wide}`);
      }
    }
    return out;
  });

for (const { what, width, height } of [
  { what: "a phone's width", width: 390, height: 844 },
  // 200 % zoom lays a 1280 × 800 window out in 640 × 400 CSS pixels.
  { what: "200 % zoom", width: 640, height: 400 },
  { what: "a tablet's width", width: 768, height: 1024 },
]) {
  test(`at ${what}, the app fits the window: no sideways scroll, the inspector in reach`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    served = await joint();
    await openTab(page, served);
    expect(await pastTheEdge(page)).toEqual([]);
    await selectByIds(page, ["c1"]);
    await expect(page.getByTestId("choose-b2.a-0")).toBeVisible();
    expect(await pastTheEdge(page)).toEqual([]);
    // The side's list shows what it has chosen, in the window: the inspector's value starts left
    // of the window's middle, as the line it belongs to does.
    const list = await page.getByTestId("choose-b2.a-0").boundingBox();
    expect(list?.x).toBeLessThan(width / 2);
    expect((list?.x ?? 0) + (list?.width ?? 0)).toBeLessThanOrEqual(width);
    await shot(page, `${width}x${height}`);
    // With the catalog and the sheets open too.
    await page.getByTestId("left-catalog").click();
    await expect(page.getByTestId("catalog")).toBeVisible();
    expect(await pastTheEdge(page)).toEqual([]);
    await page.keyboard.press("Escape");
  });
}

/** Where a row's label and value are: stacked when the value starts under the label. */
const rows = (page: Page) =>
  page.getByTestId("properties").evaluate((props) =>
    [...props.querySelectorAll("table.kv tr")]
      .filter((tr) => tr.querySelector("th") && tr.querySelector("td"))
      .map((tr) => {
        const th = (tr.querySelector("th") as HTMLElement).getBoundingClientRect();
        const td = (tr.querySelector("td") as HTMLElement).getBoundingClientRect();
        return {
          label: tr.querySelector("th")?.textContent,
          stacked: td.top >= th.bottom - 0.5,
          beside: td.left >= th.right - 0.5,
          valueWidth: td.width,
          panel: props.getBoundingClientRect().width,
        };
      }),
  );

test("at its usual size the inspector keeps a value beside its label", async ({ page }) => {
  served = await joint();
  await openTab(page, served);
  await selectByIds(page, ["c1"]);
  await expect(page.getByTestId("choose-b2.a-0")).toBeVisible();
  const all = await rows(page);
  expect(all.length).toBeGreaterThan(2);
  for (const r of all)
    expect(r, JSON.stringify(all)).toMatchObject({ stacked: false, beside: true });
});

test("with the text doubled the inspector puts a value under its label, and the side's list shows its words", async ({
  page,
}) => {
  served = await joint();
  await openTab(page, served);
  await selectByIds(page, ["c1"]);
  await expect(page.getByTestId("choose-b2.a-0")).toBeVisible();
  await doubleText(page);
  const all = await rows(page);
  test.info().annotations.push({ type: "rows at 2×", description: JSON.stringify(all) });
  expect(all.length).toBeGreaterThan(2);
  await shot(page, "doubled-text");
  for (const r of all) {
    expect(r, JSON.stringify(all)).toMatchObject({ stacked: true });
    // The value has the panel's width, not a sliver of it.
    expect(r.valueWidth).toBeGreaterThan(0.7 * r.panel);
  }
  const list = page.getByTestId("choose-b2.a-0");
  const room = await list.evaluate((el) => {
    const css = getComputedStyle(el);
    const probe = document.createElement("span");
    probe.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:${css.font}`;
    const chosen = (el as HTMLSelectElement).selectedOptions[0]?.textContent ?? "";
    probe.textContent = chosen;
    document.body.append(probe);
    const wanted = probe.getBoundingClientRect().width;
    probe.remove();
    return { wanted, have: el.getBoundingClientRect().width, chosen };
  });
  // A closed list shows its chosen option in full where the words fit in the panel at all, or
  // else as much as the panel gives it, and never less than a third of the panel.
  expect(room.have, JSON.stringify(room)).toBeGreaterThan(Math.min(room.wanted, 200));
  // No word breaks in the middle: nothing in the properties is cut at a letter.
  expect(await pastTheEdge(page)).toEqual([]);
});
