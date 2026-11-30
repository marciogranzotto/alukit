import { writeFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { cli, openTab, type Served, serve, serveNew } from "./helpers.ts";
import { decodePng } from "./png.ts";

// Diagnosis only (branch diag/ci-e2e): item 1 at the test's own pace, and item 3's pixels.
let served: Served | undefined;
test.afterEach(async () => {
  await served?.stop();
  served = undefined;
});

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

test("probe 1: the first hover at the test's own pace", async ({ page }) => {
  served = await serveNew(NEW, async (dir) => {
    const r = await cli(["do", dir, JSON.stringify(FRAME)]);
    expect(r.code, r.err || r.out).toBe(0);
  });
  // When the palette first holds a bar (it is kept in the session's storage), and each move.
  await page.addInitScript(() => {
    const w = window as unknown as { __p: { armedAt?: number; moves: number[]; keys: number[] } };
    w.__p = { moves: [], keys: [] };
    const t = setInterval(() => {
      try {
        if ((sessionStorage.getItem("alukit.palette") ?? "").includes('"bar"')) {
          w.__p.armedAt = performance.now();
          clearInterval(t);
        }
      } catch {}
    }, 2);
    document.addEventListener("pointermove", () => w.__p.moves.push(performance.now()), true);
    document.addEventListener("keydown", () => w.__p.keys.push(performance.now()), true);
  });
  await openTab(page, served, 0);
  await expect
    .poll(async () => page.evaluate(() => window.__alukit?.camera()?.moving), { timeout: 10_000 })
    .toBe(false);
  await page.keyboard.press("b");
  const at = (await page.evaluate(() => window.__alukit?.screen([40, 580, 100]))) as [
    number,
    number,
  ];
  await page.mouse.move(at[0], at[1], { steps: 4 });
  const look = (label: string) =>
    page.evaluate(
      ([p, l]) => {
        const w = window as unknown as {
          __p: { armedAt?: number; moves: number[]; keys: number[] };
        };
        const [x, y] = p as [number, number];
        return {
          label: l,
          now: performance.now(),
          tool: window.__alukit?.tool(),
          armed:
            document.querySelector('[data-testid="palette-bar"]')?.getAttribute("data-id") ?? null,
          ...w.__p,
          card: performance
            .getEntriesByType("resource")
            .filter((e) => e.name.includes("/api/catalog/item?"))
            .map((e) => [e.startTime, (e as PerformanceResourceTiming).responseEnd]),
          under: document
            .elementsFromPoint(x, y)
            .slice(0, 3)
            .map((e) => `${e.tagName}.${e.className}`),
          at: p,
        };
      },
      [at, label] as const,
    );
  console.log("PROBE1", JSON.stringify(await look("at once")));
  await page.waitForTimeout(5000);
  console.log("PROBE1", JSON.stringify(await look("after 5 s")));
  await page.mouse.move(at[0] + 1, at[1]);
  await page.mouse.move(at[0], at[1]);
  await page.waitForTimeout(500);
  console.log("PROBE1", JSON.stringify(await look("nudged")));
});

async function shot(page: Page, key: "a" | "b") {
  await page.mouse.move(0, 0);
  const png = await page.getByTestId("viewport").locator("canvas").screenshot();
  const camera = await page.evaluate((k) => {
    const gl = document.querySelector('[data-testid="viewport"] canvas') as HTMLCanvasElement;
    const copy = document.createElement("canvas");
    copy.width = gl.width;
    copy.height = gl.height;
    const ctx = copy.getContext("2d") as CanvasRenderingContext2D;
    ctx.drawImage(gl, 0, 0);
    const w = window as unknown as { __c: Record<string, ImageData> };
    w.__c ??= {};
    w.__c[k] = ctx.getImageData(0, 0, copy.width, copy.height);
    return JSON.stringify(window.__alukit?.camera());
  }, key);
  return { png, camera };
}

// The test's own steps, from its two pictures' point of view (view.spec.ts, "the section plane").
test("probe 3: which pixels differ, and what is drawn there", async ({ page }, info) => {
  served = await serve("cart");
  await openTab(page, served, 0);
  const a = await shot(page, "a");
  const [x, y] = (await page.evaluate(() => window.__alukit?.screen([1220, -20, 450]))) as [
    number,
    number,
  ];
  await page.mouse.click(x, y);
  await expect(page.getByTestId("properties").locator("h2")).toContainText("b2");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("properties")).toHaveCount(0);
  await page.getByTestId("section").click();
  await expect(page.getByTestId("section-tools")).toBeVisible();
  await page.getByTestId("section-at").fill("300");
  await expect.poll(() => page.evaluate(() => window.__alukit?.section()?.at_mm)).toBe(300);
  await page.mouse.move(0, 0);
  await page.getByTestId("viewport").locator("canvas").screenshot();
  await page.mouse.click(x, y);
  await expect(page.getByTestId("properties")).toHaveCount(0);
  await page.getByTestId("section-flip").click();
  await page.getByTestId("section-y").click();
  await page.getByTestId("section").click();
  await expect(page.getByTestId("section-tools")).toHaveCount(0);
  await page.mouse.move(0, 0);
  await expect.poll(() => page.evaluate(() => window.__alukit?.hovered())).toBeUndefined();
  const b = await shot(page, "b");

  const A = decodePng(a.png);
  const B = decodePng(b.png);
  const px: { x: number; y: number; a: number[]; b: number[] }[] = [];
  for (let i = 0; i < A.data.length; i += 4) {
    if ([0, 1, 2].some((k) => A.data[i + k] !== B.data[i + k])) {
      const p = i / 4;
      px.push({
        x: p % A.width,
        y: Math.floor(p / A.width),
        a: [...A.data.subarray(i, i + 3)],
        b: [...B.data.subarray(i, i + 3)],
      });
    }
  }
  const page1 = await page.evaluate(
    (pts) => {
      const w = window as unknown as { __c: Record<string, ImageData> };
      const ca = (w.__c.a as ImageData).data;
      const cb = (w.__c.b as ImageData).data;
      let canvasDiffers = 0;
      for (let i = 0; i < ca.length; i += 4)
        if (ca[i] !== cb[i] || ca[i + 1] !== cb[i + 1] || ca[i + 2] !== cb[i + 2]) canvasDiffers++;
      const vp = document.querySelector('[data-testid="viewport"]') as HTMLElement;
      const c = (vp.querySelector("canvas") as HTMLCanvasElement).getBoundingClientRect();
      const g = vp.querySelector(".gizmo")?.getBoundingClientRect();
      // Every element whose box holds the point (hit testing misses `pointer-events: none`).
      const at = pts.map((p) => {
        const X = c.left + p.x + 0.5;
        const Y = c.top + p.y + 0.5;
        return [...vp.querySelectorAll("*")]
          .filter((e) => {
            const r = e.getBoundingClientRect();
            return (
              e.tagName !== "CANVAS" &&
              X >= r.left - 1 &&
              X <= r.right + 1 &&
              Y >= r.top - 1 &&
              Y <= r.bottom + 1
            );
          })
          .map((e) => {
            const id = e.getAttribute("data-testid");
            return `${e.tagName}.${e.getAttribute("class") ?? ""}${id ? `#${id}` : ""}`;
          });
      });
      return {
        canvasDiffers,
        canvas: [c.left, c.top, c.width, c.height],
        gizmo: g ? [g.left, g.top, g.width, g.height] : null,
        focused: (document.activeElement as HTMLElement | null)?.dataset.testid ?? null,
        at,
      };
    },
    px.slice(0, 40).map((p) => ({ x: p.x, y: p.y })),
  );
  console.log(
    "PROBE3",
    JSON.stringify({
      differ: px.length,
      px: px.slice(0, 40),
      sameCamera: a.camera === b.camera,
      ...page1,
    }),
  );
  if (px.length > 0) {
    await writeFile(info.outputPath("before.png"), a.png);
    await writeFile(info.outputPath("after.png"), b.png);
  }
});
