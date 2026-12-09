import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, type Page, type Request, test } from "@playwright/test";
import { editJson, latticeBatch, mergePatch, readJson } from "../../src/core/testing.ts";
import type { ConnectorJson } from "../../src/mesh/model.ts";
import { viewTheme } from "../../src/ui/theme/tokens.ts";
import { DASH, dashScale } from "../../src/viewer/connectors.ts";
import { ASSUMED_FILL, casingInk, connectorInk } from "../../src/viewer/look.ts";
import {
  cli,
  contextMenu,
  docOf,
  openTab,
  type Served,
  selectByIds,
  serve,
  waitDrawn,
} from "./helpers.ts";

/**
 * The butts' connectors in the app (docs/notes/butt-connectors-3d-plan.md §7.4), on small copies
 * of the golden projects, with the test catalog's items:
 *
 * - G52: a rail b1 along X, 0 to 600, and a post b2 on it, butted at b2.a by c1 with a B100, which
 *   is a box, 100 × 38 × 100. As written the post is at the rail's end, so the bracket's one place
 *   is x 40 to 140, z 20 to 120. In the middle (`T`) it could go on either side: x 320 to 420 is
 *   AluKit's guess, and x 180 to 280 the other.
 * - G54: the same with 80 wide bars, whose faces have a groove 20 to each side of their middles.
 * - G55: two posts on one rail, each held by a pin whose neck is known only in part.
 * - G56: two posts on one rail, whose brackets can be in each other's way.
 *
 * What the app draws is checked against `alukit derive`, what a step writes against the file, and
 * what it costs against the server's own answers.
 */

type V3 = [number, number, number];
type P2 = [number, number];
type RGB = [number, number, number];

interface Joint {
  type: string;
  through: string;
  ends: string[];
  connector_sides?: Record<string, unknown>;
}

/** A step the app sent: the body of its request. */
interface Sent {
  commands: { cmd: string; args: object }[];
  baseRev?: number;
  strict?: boolean;
  dryRun?: boolean;
}

/** What the tests that count shader links keep in the page. */
interface Counts {
  __links: number;
  __leftOut: number;
  /** The revision of the server's problems that the page took last. */
  __problems?: number;
}

/** On each test that checks, prints or saves how long something took, so a run can leave it out. */
const TIMING = "@timing";

const THEMES = ["dark", "light"] as const;
const T = "the post mid-span";
const TWO = "the post mid-span, two brackets";
const CHOSEN = "the post mid-span, -x chosen";
const ACROSS = "two 80 faces, 20 across chosen";
const TWO_ENDS = "the inner sides chosen on one butt's two ends";

const BOX = "box only, its shape isn't sourced";
const ONLY = "no other place is left for it, so there is nothing to choose";
const STALE = "the project changed meanwhile; try again on the new revision";

const NO_CONNECTOR = { connections: { c1: { connector: null } } };

/** A place's option in a side's list: its face, how far across, and whether its face has others. */
const option = (face: string, across = 0, several = false) =>
  JSON.stringify([face, across, several]);

const setJoint = (id: string, set: object) => ({ cmd: "setConnection", args: { id, set } });
const setPost = (x: number, y = 0) => ({
  cmd: "setBar",
  args: { id: "b2", set: { a: [x, y, 0], b: [x, y, 520] } },
});

const running: Served[] = [];
test.afterEach(async () => {
  for (const s of running.splice(0)) await s.stop();
});

/**
 * A copy of a golden project with one of its cases' patches, then `more`, served at revision 0.
 * `prepare` runs on the copy before that.
 */
async function project(
  golden: string,
  name?: string,
  more: object = {},
  prepare?: (dir: string) => Promise<unknown>,
): Promise<Served> {
  const s = await serve(`golden-gen/${golden}`, async (dir) => {
    const { cases } = readJson(join(dir, "expected.json")) as {
      cases: { name: string; patch: object }[];
    };
    const found = name === undefined ? { patch: {} } : cases.find((c) => c.name === name);
    if (!found) throw new Error(`${golden} has no case "${name}"`);
    await editJson(join(dir, "alukit.json"), (doc) => {
      const next = mergePatch(mergePatch(doc, found.patch), more) as object;
      for (const key of Object.keys(doc)) delete doc[key];
      Object.assign(doc, next);
    });
    await prepare?.(dir);
  });
  running.push(s);
  return s;
}

/** Makes a step with the CLI, as its own process; when it had exited. */
async function step(dir: string, commands: object[]): Promise<number> {
  const r = await cli(["do", dir, JSON.stringify(commands)]);
  expect(r.code, r.err).toBe(0);
  return r.exitedAt;
}

const text = (dir: string) => readFile(join(dir, "alukit.json"), "utf8");
const derive = async (dir: string) => (await cli(["derive", dir, "--json"])).out;
const jointsOf = async (dir: string) => (await docOf(dir)).connections as Record<string, Joint>;

async function recordsOf(dir: string): Promise<ConnectorJson[]> {
  return (JSON.parse(await derive(dir)) as { connectors: ConnectorJson[] }).connectors;
}

/** Where `alukit derive` places each connector it places, by its id. */
async function placesOf(dir: string): Promise<[string, number[]][]> {
  return (await recordsOf(dir)).flatMap((r): [string, number[]][] =>
    r.status === "unplaced" ? [] : [[r.id, [...r.pose.origin]]],
  );
}

async function cutsOf(dir: string): Promise<Record<string, number>> {
  const r = await cli(["cutlist", dir, "--format", "json"]);
  expect(r.code, r.err).toBe(0);
  const list = JSON.parse(r.out) as {
    groups: { lines: { cut_mm: number; sources: string[] }[] }[];
  };
  const lines = list.groups.flatMap((g) => g.lines);
  return Object.fromEntries(lines.flatMap((l) => l.sources.map((s) => [s, l.cut_mm])));
}

const drawn = (page: Page) => page.evaluate(() => window.__alukit?.connectors() ?? []);
const stats = (page: Page) => page.evaluate(() => window.__alukit?.stats());
const rev = (page: Page) => page.evaluate(() => window.__alukit?.rev());
const selected = (page: Page) => page.evaluate(() => window.__alukit?.selection() ?? []);
const hidden = (page: Page) => page.evaluate(() => window.__alukit?.hidden() ?? []);
const hovered = (page: Page) => page.evaluate(() => window.__alukit?.hovered() ?? []);
const modelFrame = (page: Page) => page.evaluate(() => window.__alukit?.frames()?.modelFrame ?? 0);
/** How many times Select has looked for what is under the pointer. */
const looks = (page: Page) => page.evaluate(() => window.__alukit?.frames()?.hovers ?? 0);

/** Where the view draws each connector, by its id. */
const scenePlaces = async (page: Page) =>
  (await drawn(page)).map((c): [string, number[]] => [c.id, [...c.origin]]);

/** The errors the page throws, from now on. */
function pageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

/** The steps the page sends, from now on; a preview's dry run is none. */
function sentBy(page: Page): Sent[] {
  const out: Sent[] = [];
  page.on("request", (r) => {
    if (r.method() !== "POST" || !r.url().endsWith("/api/commands")) return;
    const body = r.postDataJSON() as Sent;
    if (!body.dryRun) out.push(body);
  });
  return out;
}

/** Two frames: what the last input did is worked out and on the page. */
async function painted(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
}

async function screen(page: Page, p: V3): Promise<P2> {
  const s = await page.evaluate((q) => window.__alukit?.screen(q), p);
  if (!s) throw new Error(`${p} is not on the screen`);
  return s;
}

async function setTheme(page: Page, theme: (typeof THEMES)[number]): Promise<void> {
  await page.emulateMedia({ colorScheme: theme });
}

/** The camera at rest: a move is marked as one when it is asked for, before any frame draws it. */
async function atRest(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => window.__alukit?.camera()?.moving)).toBe(false);
}

/**
 * The view quite still, for what a pixel decides. `atRest` can come with up to 0.01 of the zoom
 * still to go, which is much of it once the view is zoomed far out.
 */
async function still(page: Page): Promise<void> {
  const places = () =>
    page.evaluate(() =>
      JSON.stringify([window.__alukit?.screen([0, 0, 0]), window.__alukit?.screen([600, 0, 520])]),
    );
  await expect
    .poll(async () => {
      const was = await places();
      await painted(page);
      return (await places()) === was;
    })
    .toBe(true);
}

const FROM = { Front: [0, -1, 0], Left: [-1, 0, 0], Right: [1, 0, 0], Top: [0, 0, 1] } as const;

/** Looks along an axis, without perspective. */
async function look(page: Page, view: keyof typeof FROM): Promise<void> {
  const flat = page.getByTestId("projection");
  if ((await flat.getAttribute("aria-pressed")) !== "true") await flat.click();
  await expect(flat).toHaveAttribute("aria-pressed", "true");
  await page
    .getByTestId("gizmo")
    .getByRole("button", { name: `${view} view` })
    .click();
  await atRest(page);
  const from = await page.evaluate(() => {
    const c = window.__alukit?.camera();
    const d = [0, 1, 2].map((i) => (c?.position[i] as number) - (c?.target[i] as number));
    return d.map((x) => Math.round((x / Math.hypot(...d)) * 100) / 100 + 0);
  });
  expect(from).toEqual(FROM[view]);
}

/** Fits the view; where the camera is and what it looks at, to a tenth of a millimetre. */
async function fitView(page: Page): Promise<{ position: number[]; target: number[] }> {
  await page.getByTestId("fit").click();
  await atRest(page);
  return page.evaluate(() => {
    const c = window.__alukit?.camera();
    const round = (p: readonly number[] = []) => p.map((x) => Math.round(x * 10) / 10 + 0);
    return { position: round(c?.position), target: round(c?.target) };
  });
}

async function selectNone(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  await expect.poll(() => selected(page)).toEqual([]);
}

/** Frames one connection's connectors as close as they fit, with nothing selected. */
async function frameOn(page: Page, connection: string): Promise<void> {
  await selectByIds(page, [connection]);
  await fitView(page);
  await selectNone(page);
}

/** Steps the Joints button to a state: the open and failed markers, none, or all of them. */
async function setJoints(page: Page, want: "problems" | "off" | "all"): Promise<void> {
  const button = page.getByTestId("toggle-joints");
  for (let i = 0; i < 3; i++) {
    const now = (await button.getAttribute("data-state")) ?? "";
    if (now === want) return;
    await button.click();
    await expect(button).not.toHaveAttribute("data-state", now);
  }
  await expect(button).toHaveAttribute("data-state", want);
}

async function showConnectors(page: Page, on: boolean): Promise<void> {
  const button = page.getByTestId("toggle-connectors");
  if ((await button.getAttribute("aria-pressed")) !== String(on)) await button.click();
  await expect(button).toHaveAttribute("aria-pressed", String(on));
}

/** Brings the pointer to a world point from off the view, in Select, once it has been looked at. */
async function hover(page: Page, p: V3): Promise<P2> {
  await page.mouse.move(0, 0);
  await painted(page);
  const before = await looks(page);
  const at = await screen(page, p);
  await page.mouse.move(at[0], at[1]);
  await expect.poll(() => looks(page)).toBeGreaterThan(before);
  await painted(page);
  return at;
}

/** Brings the pointer to a world point, in any tool. */
async function point(page: Page, p: V3): Promise<P2> {
  const at = await screen(page, p);
  await page.mouse.move(at[0], at[1]);
  await painted(page);
  return at;
}

/** Presses Tab until the focus is on an element, as a person without a pointer reaches it. */
async function tabTo(page: Page, testid: string): Promise<void> {
  for (let i = 0; i < 300; i++) {
    await page.keyboard.press("Tab");
    const on = await page.evaluate(() => document.activeElement?.getAttribute("data-testid"));
    if (on === testid) return;
  }
  throw new Error(`Tab never reached ${testid}`);
}

/** The WebGL canvas's own pixels (no label or button over it) at points on the page. */
async function pixelsAt(page: Page, points: readonly P2[]): Promise<RGB[]> {
  await painted(page);
  return page.evaluate((at) => {
    const gl = document.querySelector('[data-testid="viewport"] canvas') as HTMLCanvasElement;
    const box = gl.getBoundingClientRect();
    const k = gl.width / box.width;
    const copy = document.createElement("canvas");
    copy.width = gl.width;
    copy.height = gl.height;
    const ctx = copy.getContext("2d") as CanvasRenderingContext2D;
    ctx.drawImage(gl, 0, 0);
    const { data, width, height } = ctx.getImageData(0, 0, copy.width, copy.height);
    return at.map(([x, y]): [number, number, number] => {
      const i = Math.floor((x - box.left) * k);
      const j = Math.floor((y - box.top) * k);
      if (i < 0 || j < 0 || i >= width || j >= height) throw new Error(`${x}, ${y}: off the view`);
      const o = (j * width + i) * 4;
      return [data[o] as number, data[o + 1] as number, data[o + 2] as number];
    });
  }, points);
}

/** Points all over a rectangle, every `by` pixels. */
function grid([x0, y0]: P2, [x1, y1]: P2, by = 1): P2[] {
  const out: P2[] = [];
  for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x += by)
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y += by) out.push([x, y]);
  return out;
}

const distance = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The selection's amber, as it shows over grey: much more red than blue. */
const amber = ([r, , b]: RGB) => r > 150 && r - b > 60;

/** WCAG 2's relative luminance. */
function luminance(c: RGB): number {
  const [r, g, bl] = c.map((x) => {
    const v = x / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as RGB;
  return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
}

/** WCAG 2's contrast ratio, not rounded. */
function contrast(a: RGB, b: RGB): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as P2;
  return (x + 0.05) / (y + 0.05);
}

/** A 0xRRGGBB colour's channels. */
const rgbOf = (c: number): RGB => [(c >> 16) & 255, (c >> 8) & 255, c & 255];

/** A point on a line, and one beside it on the body that the line is the edge of. */
interface OnLine {
  at: V3;
  body: V3;
}

/** Sixty points along a straight edge, clear of its ends; `into` points from it into its face. */
function edge(a: V3, b: V3, into: V3): OnLine[] {
  return Array.from({ length: 60 }, (_, i) => {
    const t = 0.15 + (0.7 * i) / 59;
    const at = a.map((x, k) => x + ((b[k] as number) - x) * t) as V3;
    return { at, body: at.map((x, k) => x + (into[k] as number)) as V3 };
  });
}

/** Where a strip reads across a line: every quarter pixel, 2.5 pixels each way. */
const STRIP = Array.from({ length: 21 }, (_, k) => -2.5 + k * 0.25);

/**
 * How a line reads between its body and what is past it, both taken 8 pixels away: the best
 * contrast it has with the two at once, from the colours that were drawn, and the share of it
 * that is there, from how far each point's strip stands out (`distances`). In a dash's gap, no
 * pixel stands out from both. A strip runs square to the line on the screen and reads a pixel
 * every quarter pixel, so it can't miss one the line crosses: one pixel apart, and aslant, it
 * could step from one side of the line's core to the other and read only its fringe. `off` moves
 * each strip that many pixels towards the body, or past the line when negative, for a control
 * that reads where nothing is drawn. Read once the view is still, so the points and the pixels
 * are of the same frame. `along` is each point's place along the line on the screen, in pixels from
 * the first. `strips` is what each point's strip read: past, body and the pixels across.
 */
async function lineLook(
  page: Page,
  line: readonly OnLine[],
  off = 0,
): Promise<{
  best: number;
  share: number;
  most: number;
  distances: number[];
  along: number[];
  strips: { past: RGB; body: RGB; across: RGB[] }[];
}> {
  await still(page);
  const at: P2[] = [];
  for (const p of line) at.push(await screen(page, p.at));
  const strips: P2[][] = [];
  for (const [i, { body }] of line.entries()) {
    const [x, y] = at[i] as P2;
    // Along the line here, from the points on either side of this one.
    const [x0, y0] = at[Math.max(i - 1, 0)] as P2;
    const [x1, y1] = at[Math.min(i + 1, at.length - 1)] as P2;
    const t = Math.hypot(x1 - x0, y1 - y0);
    let [nx, ny] = [-(y1 - y0) / t, (x1 - x0) / t];
    // Square to it, turned towards the body.
    const [u, v] = await screen(page, body);
    if (nx * (u - x) + ny * (v - y) < 0) [nx, ny] = [-nx, -ny];
    const beside = (px: number): P2 => [x + nx * px, y + ny * px];
    strips.push([beside(-8), beside(8), ...STRIP.map((px) => beside(off + px))]);
  }
  const pixels = await pixelsAt(page, strips.flat());
  const read = strips.map((strip, i) => {
    const [past, body, ...across] = pixels.slice(i * strip.length, (i + 1) * strip.length);
    return { past: past as RGB, body: body as RGB, across };
  });
  const looks = read.map(({ past, body, across }) => {
    const apart = (how: (a: RGB, b: RGB) => number) =>
      Math.max(...across.map((c) => Math.min(how(c, past), how(c, body))));
    return { contrast: apart(contrast), distance: apart(distance) };
  });
  const most = Math.max(...looks.map((l) => l.distance));
  const along = [0];
  for (const [i, p] of at.entries()) {
    if (i === 0) continue;
    const q = at[i - 1] as P2;
    along.push((along[i - 1] as number) + Math.hypot(p[0] - q[0], p[1] - q[1]));
  }
  return {
    best: Math.max(...looks.map((l) => l.contrast)),
    share: looks.filter((l) => l.distance > most / 3).length / looks.length,
    most,
    distances: looks.map((l) => l.distance),
    along,
    strips: read,
  };
}

/**
 * Whether a strip shows a cased line's casing (bc 14): a pixel beyond both the surfaces either side
 * (past and body), on the casing's side of them, by a third of how far beyond them the casing's ink
 * is, in luminance. The third is `dashesOf`'s own share, taken of the casing's ink as it is of the
 * line's brightest pixel. Beyond both, a blend of the two surfaces (a silhouette's antialiasing)
 * can't pass for it. Where the ink isn't beyond both, the casing can't be told from them, and this
 * says no.
 */
function casingShows(
  { past, body, across }: { past: RGB; body: RGB; across: readonly RGB[] },
  casing: RGB,
): boolean {
  const [lo, hi] = [
    Math.min(luminance(past), luminance(body)),
    Math.max(luminance(past), luminance(body)),
  ];
  const ink = luminance(casing);
  if (ink < lo) return across.some((c) => lo - luminance(c) >= (lo - ink) / 3);
  if (ink > hi) return across.some((c) => luminance(c) - hi >= (ink - hi) / 3);
  return false;
}

/** The pixels a millimetre at the camera's target, across the screen, as the view works them out. */
async function pxPerMm(page: Page): Promise<number> {
  const cam = await page.evaluate(() => window.__alukit?.camera());
  if (!cam) throw new Error("no camera");
  const { target, right } = cam;
  const a = await screen(page, [...target]);
  const b = await screen(page, target.map((c, k) => c + 10 * (right[k] as number)) as V3);
  return Math.hypot(b[0] - a[0], b[1] - a[1]) / 10;
}

/** A drawn run, or one between dashes: its pixels on the screen, and those it should have. */
interface Run {
  px: number;
  want: number;
}

/**
 * A dashed line's dashes and gaps as drawn, beside what the app's dash settings give at this
 * camera (the note's stricter check, written before anyone saw pixels). `line` runs densely along
 * the line, in order. Expected: a dash and a gap of `DASH.on_px` and `DASH.off_px` over the dash
 * scale, in millimetres (`dashScale`, from `pxPerMm`), so each run should have that many
 * millimetres times its own pixels a millimetre, which a line seen aslant, as a tilted ring,
 * changes along it. As drawn: runs of points that stand out (`lineLook`) and of points that don't.
 * A run of undrawn points under a pixel long is part of its dash, as a gap that short can't show on
 * the screen. That rule came after a probe saw such runs of 0.4 to 0.6 pixels inside dashes, whose
 * cause wasn't found. It can't let a bad line pass: a real gap joined to its dashes makes a dash
 * longer than `expectDashed` allows, and a solid line has too few gaps for its count. The first and
 * the last run may be cut short by where the points start and end, so they are left out of `gaps`
 * and `dashes`, though `count` counts every gap.
 *
 * A connector's edge lies on a casing in `casing`'s ink, dashed in step with it (bc 14), so a point
 * is drawn where its core stands out as above, or where its casing shows (`casingShows`). The core
 * is one device pixel wide: where it lies across two pixels, each holds it at half coverage, mixed
 * by the multisampling with the casing under it, not with the surfaces as an uncased line is. On the
 * pin's dark head, in the dark theme, that mix (#7f7b8a, half #e8e5f3 and half #161120) stood only
 * 41.8 off the neck's face (#635c89) where the core whole stood 218.4, under the third (72.8); so
 * the core alone read whole dashes as gaps there (measured, the ring's second stretch).
 */
async function dashesOf(
  page: Page,
  line: readonly OnLine[],
  casing: number,
): Promise<{
  dashMm: number;
  gapMm: number;
  periods: number;
  count: number;
  gaps: Run[];
  dashes: Run[];
}> {
  const { most, distances, along, strips } = await lineLook(page, line);
  const scale = dashScale(await pxPerMm(page));
  const [dashMm, gapMm] = [DASH.on_px / scale, DASH.off_px / scale];
  const ink = rgbOf(casing);
  // Runs, in pixels along the line and in millimetres: each point stands for the stretch to the
  // next one.
  const runs: { drawn: boolean; px: number; mm: number }[] = [];
  for (const [i, d] of distances.entries()) {
    const drawn = d > most / 3 || casingShows(strips[i] as (typeof strips)[number], ink);
    const [p, q] = [line[i] as OnLine, line[i + 1]];
    const px = q ? (along[i + 1] as number) - (along[i] as number) : 0;
    const mm = q ? Math.hypot(...p.at.map((c, k) => (q.at[k] as number) - c)) : 0;
    const last = runs[runs.length - 1];
    if (last && last.drawn === drawn) [last.px, last.mm] = [last.px + px, last.mm + mm];
    else runs.push({ drawn, px, mm });
  }
  // A gap under a pixel joins the dashes on either side of it.
  const joined: { drawn: boolean; px: number; mm: number }[] = [];
  for (const r of runs) {
    const last = joined[joined.length - 1];
    if (last && (last.drawn === r.drawn || (!r.drawn && r.px < 1))) {
      [last.px, last.mm] = [last.px + r.px, last.mm + r.mm];
    } else joined.push({ ...r });
  }
  const inner = joined.slice(1, -1);
  const run = (r: { px: number; mm: number }, mm: number): Run => ({
    px: r.px,
    want: (mm * r.px) / r.mm,
  });
  return {
    dashMm,
    gapMm,
    periods: runs.reduce((s, r) => s + r.mm, 0) / (dashMm + gapMm),
    count: joined.filter((r) => !r.drawn).length,
    gaps: inner.filter((r) => !r.drawn).map((r) => run(r, gapMm)),
    dashes: inner.filter((r) => r.drawn).map((r) => run(r, dashMm)),
  };
}

/**
 * The check on a dashed line's gaps: each gap within the gap it should have, a pixel's
 * antialiasing at each end either way; each dash no longer than its own and those two pixels; and
 * as many gaps as the line's length holds periods, but for the one that a start or an end can cut.
 * The two pixels over are the note's, written before any run; the two under mirror them. The runs
 * so far left about a pixel of margin, so another renderer, CI's say, may need watching.
 */
function expectDashed(d: Awaited<ReturnType<typeof dashesOf>>, label: string): void {
  const tenths = (x: number) => Math.round(x * 10) / 10;
  const pairs = (rs: Run[]) => rs.map((r) => [tenths(r.px), tenths(r.want)]);
  const said = `${label}: ${JSON.stringify({ ...d, periods: tenths(d.periods), gaps: pairs(d.gaps), dashes: pairs(d.dashes) })}`;
  for (const g of d.gaps) {
    expect.soft(g.px, said).toBeGreaterThanOrEqual(g.want - 2);
    expect.soft(g.px, said).toBeLessThanOrEqual(g.want + 2);
  }
  for (const dash of d.dashes) expect.soft(dash.px, said).toBeLessThanOrEqual(dash.want + 2);
  expect(d.count, said).toBeGreaterThanOrEqual(Math.floor(d.periods) - 1);
}

/** Where on the page each world point is, in one call. */
async function screens(page: Page, ps: readonly V3[]): Promise<P2[]> {
  const all = await page.evaluate((qs) => qs.map((q) => window.__alukit?.screen(q)), ps as V3[]);
  return all.map((s, i) => {
    if (!s) throw new Error(`${ps[i]} is not on the screen`);
    return s;
  });
}

/** The least distance between two sets of points. */
function nearest(a: readonly P2[], b: readonly P2[]): number {
  let least = Number.POSITIVE_INFINITY;
  for (const [x, y] of a) for (const [u, v] of b) least = Math.min(least, Math.hypot(x - u, y - v));
  return least;
}

/** How far a point is from a segment. */
function toSegment([px, py]: P2, [[ax, ay], [bx, by]]: readonly [P2, P2]): number {
  const [dx, dy] = [bx - ax, by - ay];
  const long = dx * dx + dy * dy;
  const t = long > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / long)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * G55's pin c1: its dashed ring, where its known neck ends, its neck, and the edges of the pin
 * that can be seen beside the ring, as the connector layer draws them (a probe of its lines):
 * circles about the pin's axis, x 300 and y 0, radius and height in millimetres. Of the neck's
 * base, where it meets the head, and of the head's bottom rim, only the half towards the camera
 * shows: the neck's body and the head's hide the rest, as the pin is opaque.
 */
const PIN = {
  ring: { r: 3.9, z: 20 },
  neck: { r: 3.9, from: 16.21, to: 20 },
  others: [
    { r: 3.9, z: 16.21, near: true },
    { r: 9, z: 16.21, near: false },
    { r: 9, z: 14.22, near: true },
  ],
} as const;

/**
 * How far, in pixels, the ring must stand from any other line for `lineLook` to read the ring
 * alone: past its strips' farthest samples, 8 pixels out, by half a line and a pixel of
 * antialiasing. WebGL draws a line one pixel wide, and three's line materials have no width of
 * their own.
 */
const CLEAR_PX = 8 + 0.5 + 1;

/**
 * The least tilt from the pin's axis, in radians, at which its ring stands `CLEAR_PX` from the
 * pin's other edges, without perspective, at so many pixels a millimetre. Tilted by t, a circle of
 * radius r at height z is drawn as the ellipse (r cos f, r sin f cos t + z sin t), and its near
 * half is where sin f ≤ 0. The gap to the neck's base grows with the tilt and the gap to the head's
 * top rim shrinks, so the least tilt that clears both is found by halving, up to 45°.
 */
function leastTilt(ppm: number): number {
  const N = 1440;
  const circle = (r: number, z: number, t: number, near: boolean): P2[] =>
    Array.from({ length: N }, (_, i) => (2 * Math.PI * i) / N)
      .filter((f) => !near || Math.sin(f) <= 0)
      .map((f) => [r * Math.cos(f), r * Math.sin(f) * Math.cos(t) + z * Math.sin(t)]);
  const clear = (t: number) => {
    const ring = circle(PIN.ring.r, PIN.ring.z, t, false);
    return ppm * Math.min(...PIN.others.map((o) => nearest(ring, circle(o.r, o.z, t, o.near))));
  };
  let [lo, hi] = [0, Math.PI / 4];
  if (clear(hi) < CLEAR_PX) throw new Error(`no tilt up to 45° clears the ring at ${ppm} px/mm`);
  for (let k = 0; k < 30; k++) {
    const mid = (lo + hi) / 2;
    if (clear(mid) >= CLEAR_PX) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** Whether the view's canvas is what is at a point of the page, as a release there finds it. */
const onView = (page: Page, at: P2) =>
  page.evaluate(
    ([x, y]) =>
      document.elementFromPoint(x, y) === document.querySelector('[data-testid="viewport"] canvas'),
    at,
  );

/** The first of some points of the page where the view's canvas is, and none of its controls. */
async function firstOnView(page: Page, points: readonly P2[]): Promise<P2> {
  for (const p of points) if (await onView(page, p)) return p;
  throw new Error(`the view's controls cover ${JSON.stringify(points)}`);
}

/** The view's canvas on the page. */
async function viewBox(
  page: Page,
): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await page.getByTestId("viewport").locator("canvas").boundingBox();
  if (!box) throw new Error("no view");
  return box;
}

/** Counts the WebGL program links, from the page's first, and notes the problems it takes. */
async function countLinks(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as Counts;
    w.__links = 0;
    const link = WebGL2RenderingContext.prototype.linkProgram;
    WebGL2RenderingContext.prototype.linkProgram = function (p) {
      w.__links++;
      link.call(this, p);
    };
    const json = Response.prototype.json;
    Response.prototype.json = async function () {
      const body = await json.call(this);
      if (/\/api\/problems(\?|$)/.test(this.url)) w.__problems = body.rev;
      return body;
    };
  });
}

/**
 * Waits until a frame has drawn a revision's model and its last badges, on a page that
 * `countLinks` watches. The badges are the check's at first, and the server's once its problems
 * come. The page gives the view those in the task that reads them, which sets `badgeFrame` back to
 * 0. So once their revision is noted, `badgeFrame` is above 0 only after a frame has drawn them.
 */
async function allDrawn(page: Page, rev: number): Promise<void> {
  await page.waitForFunction(
    (r) => {
      const { modelFrame = 0, badgeFrame = 0 } = window.__alukit?.frames() ?? {};
      return (
        window.__alukit?.drawnRev() === r &&
        (window as unknown as Counts).__problems === r &&
        modelFrame > 0 &&
        badgeFrame > 0
      );
    },
    rev,
    { timeout: 15_000, polling: 10 },
  );
}

/**
 * Keeps an object out of every compile of the scene, as if the viewer had none: a lasting object
 * is there so that its program is linked by the startup's compile. three hands each new renderer,
 * once its methods are set, to the devtools' event target, if the page has one.
 */
async function leaveOut(page: Page, name: string): Promise<void> {
  await page.addInitScript((left) => {
    interface Node {
      name: string;
      parent: Node | null;
      add(o: Node): void;
      remove(o: Node): void;
      traverse(f: (o: Node) => void): void;
    }
    interface Renderer {
      isWebGLRenderer?: boolean;
      compile(scene: Node, ...rest: unknown[]): unknown;
    }
    const w = window as unknown as Counts & { __THREE_DEVTOOLS__: EventTarget };
    w.__leftOut = 0;
    w.__THREE_DEVTOOLS__ = new EventTarget();
    w.__THREE_DEVTOOLS__.addEventListener("observe", (e) => {
      const renderer = (e as CustomEvent<Renderer>).detail;
      if (!renderer.isWebGLRenderer) return;
      const compile = renderer.compile;
      renderer.compile = function (scene, ...rest) {
        const out: { o: Node; parent: Node }[] = [];
        scene.traverse((o) => {
          if (o.name === left && o.parent) out.push({ o, parent: o.parent });
        });
        for (const { o, parent } of out) parent.remove(o);
        w.__leftOut += out.length;
        const done = compile.call(this, scene, ...rest);
        for (const { o, parent } of out) parent.add(o);
        return done;
      };
    });
  }, name);
}

/**
 * The hover label's lines, in order. A connector's are its item and status, then its connection
 * with its bar and side, then the rest.
 */
const hoverLines = (page: Page) => page.getByTestId("hover-label").locator(":scope > div");

/** The minus sign that the words write for a face's or a world direction's minus. */
const M = "−";
/** G52's and G56's posts face along the world's axes, so their +x side is said so. */
const PLUS_X = "world +X face of b2 (+x)";
const MINUS_X = `world ${M}X face of b2 (${M}x)`;
/** What the hover says of G52's B100 placed on b2's +x side. */
const PLUS_LINES = ["B100 · placed", `c1  ⊥ butt · ${PLUS_X}`, BOX];

/** How a connector must look where its place is certain, and where it is AluKit's guess. */
/**
 * The casing under a resting record's edges: its edges take the ink its body asks for, of its own
 * and the theme's other one, and the casing is the opposite (design call 200).
 */
function casingAtRest(
  theme: Parameters<typeof viewTheme>[0],
  r: { tone: number; fill: string; line: string },
): number {
  const v = viewTheme(theme);
  const own = r.line === "dashed" ? v.edge.assumed : v.edge.connector;
  const clear =
    r.fill === "opaque" ? false : r.fill === "faint" ? ASSUMED_FILL * v.translucent : true;
  return casingInk(v, connectorInk(v, [own], r.tone, clear), own);
}

const CERTAIN = { status: "placed", line: "solid" } as const;
const GUESS = { status: "assumed", line: "dashed", fill: "faint" } as const;

test("a placed bracket says what it is, and its click and menu are its connection's", async ({
  page,
}) => {
  const errors = pageErrors(page);
  const s = await project("G52");
  const sent = sentBy(page);
  const before = await text(s.dir);
  await openTab(page, s);
  await look(page, "Front");
  expect(await drawn(page)).toMatchObject([
    { id: "c1.k1", connection: "c1", origin: [40, 0, 20], ...CERTAIN, shown: true },
  ]);

  const at = await hover(page, [90, -19, 70]);
  await expect(hoverLines(page)).toHaveText(PLUS_LINES);
  // The connection is what is under the pointer: the record's own id is only in the words.
  expect(await hovered(page)).toEqual(["c1"]);
  await page.mouse.click(at[0], at[1]);
  await expect.poll(() => selected(page)).toEqual(["c1"]);
  await expect(page.getByTestId("properties").locator("h2")).toContainText("c1");
  const line = page.getByTestId("connector-c1.k1");
  for (const words of ["B100", "placed", `Side: ${PLUS_X}`, ONLY, BOX]) {
    await expect(line).toContainText(words);
  }
  // No other place is left, so there is nothing to choose, and no problem to send anyone to.
  await expect(page.getByTestId("choose-b2.a-0")).toHaveCount(0);

  const menu = await contextMenu(page, [90, -19, 70]);
  await expect(menu).toHaveAttribute("aria-label", /^Actions on c1\b/);
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Problems" }).click();
  await expect(page.getByTestId("problems").getByTestId("problem-counts")).toBeVisible();
  await expect(page.getByTestId("problems")).not.toContainText("joint problem");
  expect(sent).toEqual([]);
  expect(await text(s.dir)).toBe(before);
  expect(errors).toEqual([]);
});

for (const theme of THEMES) {
  test(`a bracket's body and its joint's marker are drawn in the ${theme} theme`, async ({
    page,
  }) => {
    await setTheme(page, theme);
    const s = await project("G52");
    await openTab(page, s);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await page.getByTestId("toggle-problems").click();
    await look(page, "Front");
    const body = await screen(page, [90, -19, 70]);
    const marker = await screen(page, [20, 0, 0]);

    await setJoints(page, "all");
    expect((await stats(page))?.joints).toMatchObject({ joined: 1 });
    const [on, dot] = await pixelsAt(page, [body, marker]);
    await showConnectors(page, false);
    const [off, same] = await pixelsAt(page, [body, marker]);
    expect(off).not.toEqual(on);
    // The marker doesn't depend on its connectors.
    expect(same).toEqual(dot);
    expect((await stats(page))?.joints).toMatchObject({ joined: 1 });
    await setJoints(page, "off");
    const [gone] = await pixelsAt(page, [marker]);
    expect(gone).not.toEqual(dot);
  });

  for (const { what, name, x, dashed } of [
    { what: "a placed bracket's edge is solid", name: undefined, x: 40, dashed: false },
    { what: "an assumed bracket's edge is dashed", name: T, x: 320, dashed: true },
  ]) {
    test(`${what}, and stands out at 3:1 or more, in the ${theme} theme`, async ({ page }) => {
      await setTheme(page, theme);
      const s = await project("G52", name);
      await openTab(page, s);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      // The problem badges off, so what is measured is the edge, not a badge's tint.
      await page.getByTestId("toggle-problems").click();
      await frameOn(page, "c1");
      const records = await drawn(page);
      expect(records).toMatchObject([dashed ? GUESS : CERTAIN]);
      // The top's far edge: its face on one side, and nothing but the background on the other.
      const far = edge([x, 19, 120], [x + 100, 19, 120], [0, -19, 0]);
      const { best, share, most } = await lineLook(page, far);
      test.info().annotations.push({
        type: "edge",
        description: `${best.toFixed(3)}:1, ${Math.round(share * 1000) / 10} % drawn`,
      });
      // The control: the same strips 6 pixels off the line, on its face and on the background,
      // find nothing drawn there, so what finds the line drawn isn't too generous.
      for (const off of [6, -6]) {
        const { distances } = await lineLook(page, far, off);
        expect(
          distances.filter((d) => d > most / 3),
          `${off} pixels off the line`,
        ).toEqual([]);
      }
      expect(best).toBeGreaterThanOrEqual(3);
      if (dashed) {
        expect(share).toBeGreaterThan(0.2);
        expect(share).toBeLessThan(0.9);
        // Its gaps, densely, along 70 mm clear of the edge's ends.
        const dense = Array.from({ length: 301 }, (_, i): OnLine => {
          const at: V3 = [x + 15 + (70 * i) / 300, 19, 120];
          return { at, body: [at[0], 0, 120] };
        });
        const casing = casingAtRest(theme, records[0] as Parameters<typeof casingAtRest>[1]);
        expectDashed(await dashesOf(page, dense, casing), `${theme} edge`);
      } else {
        expect(share).toBeGreaterThan(0.95);
      }
    });
  }
}

test("a joint's marker is picked before the bracket under the pointer, and the bracket without it", async ({
  page,
}) => {
  const s = await project("G52");
  await openTab(page, s);
  await look(page, "Front");
  await setJoints(page, "all");
  // From here the bracket is a square, x 40 to 140 and z 20 to 120, and the marker, at x 20 and
  // z 0, is picked up to 9 pixels away. `inset` is how far inside the square's near corner the
  // pointer goes, each way. With k pixels to a millimetre, it is then √2 (20 k + inset) from the
  // marker, and 100 k - inset inside the two far edges. A browser can drop the fraction of where a
  // pointer is, up to a pixel each way. Even so, with 3.2, it is:
  // - 2.2 inside the two near edges;
  // - at least 2 inside the far ones when 100 k - 3.2 - 1 ≥ 2, so when k ≥ 0.062;
  // - in the marker's reach when √2 (20 k + 3.2 + 1) ≤ 9, so when k ≤ 0.108.
  const inset = 3.2;
  const middle = 0.085;
  const zoom = async () => {
    const [a, b] = [await screen(page, [40, -19, 20]), await screen(page, [140, -19, 20])];
    return (b[0] - a[0]) / 100;
  };
  // A turn of the wheel multiplies the zoom by the same again each time, and by how much depends
  // on the system. So one turn measures it, and another goes the rest of the way.
  const turn = async (by: number) => {
    const was = await zoom();
    await page.mouse.wheel(0, by);
    await expect.poll(zoom).toBeLessThan(was);
    await still(page);
    return zoom();
  };
  await point(page, [90, -19, 70]);
  await still(page);
  const before = await zoom();
  const once = await turn(100);
  const k = await turn((100 * Math.log(middle / once)) / Math.log(once / before));
  const on: V3 = [40 + inset / k, -19, 20 + inset / k];
  const [mark, near, far, there] = [
    await screen(page, [20, 0, 0]),
    await screen(page, [40, -19, 20]),
    await screen(page, [140, -19, 120]),
    await screen(page, on),
  ];
  const inside = Math.min(
    there[0] - near[0],
    near[1] - there[1],
    far[0] - there[0],
    there[1] - far[1],
  );
  const away = Math.hypot(there[0] - mark[0], there[1] - mark[1]);
  expect(inside - 1, `${k} pixels to a millimetre`).toBeGreaterThanOrEqual(2);
  expect(away + Math.SQRT2, `${k} pixels to a millimetre`).toBeLessThanOrEqual(9);

  let at = await hover(page, on);
  await expect(page.getByTestId("hover-label")).toBeVisible();
  await expect(page.getByTestId("hover-label")).not.toContainText("B100");
  await page.mouse.click(at[0], at[1]);
  await expect(page.getByTestId("properties")).toHaveAttribute("data-corner", "20,0,0");
  await selectNone(page);

  await setJoints(page, "off");
  at = await hover(page, on);
  await expect(page.getByTestId("hover-label")).toContainText("B100");
  await page.mouse.click(at[0], at[1]);
  await expect.poll(() => selected(page)).toEqual(["c1"]);
});

/** The +x bracket of two; its hover says `PLUS_LINES`, whichever record it has. */
const PLUS: V3 = [370, -19, 70];
/** Saves the other bracket's side. Chosen ones are numbered first, so the two records swap. */
const SWAP = setJoint("c1", { connector_sides: { "b2.a": ["-x"] } });

test("a revision says again what a resting pointer is on, by its new record, or that nothing is there", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const errors = pageErrors(page);
  const s = await project("G52", TWO);
  await openTab(page, s);
  await look(page, "Front");
  const label = page.getByTestId("hover-label");
  expect(await placesOf(s.dir)).toEqual([
    ["c1.k1", [320, 0, 20]],
    ["c1.k2", [280, 0, 20]],
  ]);
  await hover(page, PLUS);
  await expect(hoverLines(page)).toHaveText(PLUS_LINES);
  const before = await looks(page);

  // The record that was this bracket's is the other's now.
  await step(s.dir, [SWAP]);
  await waitDrawn(page, 1);
  expect(await placesOf(s.dir)).toEqual([
    ["c1.k1", [280, 0, 20]],
    ["c1.k2", [320, 0, 20]],
  ]);
  await expect(hoverLines(page)).toHaveText(PLUS_LINES);
  expect(await hovered(page)).toEqual(["c1"]);
  expect(await looks(page)).toBe(before + 1);

  // No brackets: their connection is still there, but nothing is under the pointer.
  await step(s.dir, [setJoint("c1", { connector: null, connector_sides: null, qty: null })]);
  await waitDrawn(page, 2);
  await expect(label).toHaveCount(0);
  await expect.poll(() => looks(page)).toBe(before + 2);
  expect(await hovered(page)).toEqual([]);
  // Once for each, however many frames there are.
  await painted(page);
  expect(await looks(page)).toBe(before + 2);
  expect(errors).toEqual([]);
});

const setBox = (x: number) => ({
  cmd: "setPart",
  args: { id: "p1", set: { at: { pos: [x, 0, 300] } } },
});
for (const { what, id, on, away, back } of [
  { what: "a bar", id: "b2", on: [300, -20, 420] as V3, away: setPost(100), back: setPost(300) },
  { what: "a part", id: "p1", on: [460, -10, 320] as V3, away: setBox(100), back: setBox(450) },
]) {
  test(`${what} moved away from a resting pointer stops hovering, and moved back, hovers`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const s = await project("G52", T, {
      parts: { p1: { item: "test-bc:BOX40", at: { pos: [450, 0, 300] } } },
    });
    await openTab(page, s);
    await look(page, "Front");
    const label = page.getByTestId("hover-label");
    await hover(page, on);
    await expect(label).toContainText(id);
    expect(await hovered(page)).toEqual([id]);
    await step(s.dir, [away]);
    await waitDrawn(page, 1);
    await expect(label).toHaveCount(0);
    expect(await hovered(page)).toEqual([]);
    await step(s.dir, [back]);
    await waitDrawn(page, 2);
    await expect(label).toContainText(id);
    expect(await hovered(page)).toEqual([id]);
  });
}

// A part's frame is set by hand, and three.js applies such a frame to the world matrix only when
// told to (scene.ts). The first view is fitted to the model's box before any frame is drawn, so it
// shows whether the box had the part where it is.
test("the first view frames a part away from the bars as Fit does", async ({ page }) => {
  const s = await project("G52", undefined, {
    parts: { p1: { item: "test-bc:BOX40", at: { pos: [2000, 0, 300] } } },
  });
  await openTab(page, s);
  await atRest(page);
  const first = await page.evaluate(() => window.__alukit?.camera());
  const fitted = await fitView(page);
  const near = (a: readonly number[] = [], b: readonly number[] = []) =>
    a.length === 3 && a.every((x, i) => Math.abs(x - (b[i] as number)) < 0.5);
  expect(near(first?.target, fitted.target), `${first?.target} and ${fitted.target}`).toBe(true);
  expect(near(first?.position, fitted.position), `${first?.position} and ${fitted.position}`).toBe(
    true,
  );
});

for (const { what, leave } of [
  { what: "the pointer has left the view", leave: (page: Page) => page.mouse.move(0, 0) },
  {
    what: "a tool is armed",
    leave: async (page: Page) => {
      await page.keyboard.press("d");
      await expect(page.getByTestId("tool-move")).toHaveAttribute("aria-pressed", "true");
    },
  },
  {
    // The canvas holds the pointer until it comes up, so the box ends there.
    what: "a box has been dragged off the view",
    leave: async (page: Page) => {
      await page.keyboard.down("Shift");
      await page.mouse.down();
      await page.mouse.move(0, 0, { steps: 5 });
      await page.mouse.up();
      await page.keyboard.up("Shift");
    },
  },
]) {
  test(`a revision hovers nothing once ${what}`, async ({ page }) => {
    const s = await project("G52", TWO);
    await openTab(page, s);
    await look(page, "Front");
    await hover(page, PLUS);
    await expect(hoverLines(page)).toHaveText(PLUS_LINES);
    await leave(page);
    await painted(page);
    const before = await looks(page);
    await step(s.dir, [SWAP]);
    await waitDrawn(page, 1);
    await painted(page);
    expect(await looks(page)).toBe(before);
    expect(await hovered(page)).toEqual([]);
    await expect(page.getByTestId("hover-label")).toHaveCount(0);
  });
}

test("a revision hovers nothing after a part's arrow is dragged, until the pointer moves", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const s = await serve("ux/move");
  running.push(s);
  await openTab(page, s);
  await selectByIds(page, ["p1"]);
  const gizmo = () => page.evaluate(() => window.__alukit?.gizmo() as { at: V3 } | undefined);
  await expect.poll(gizmo).toMatchObject({ parts: ["move-x"] });
  const { at } = (await gizmo()) as { at: V3 };
  // The arrow's shaft, 40 px out along it, then 150 mm along X.
  const [o, ten] = [await screen(page, at), await screen(page, [at[0] + 10, at[1], at[2]])];
  const out = 400 / Math.hypot(ten[0] - o[0], ten[1] - o[1]);
  await hover(page, [at[0] + out, at[1], at[2]]);
  const end = await screen(page, [at[0] + out + 150, at[1], at[2]]);
  const before = await looks(page);
  await page.mouse.down();
  await page.mouse.move(end[0], end[1], { steps: 12 });
  await expect(page.getByTestId("command-result")).toContainText("by [150, 0, 0]");
  await page.mouse.up();
  await waitDrawn(page, 1);
  await painted(page);
  // Where the drag began isn't where the pointer is.
  expect(await looks(page)).toBe(before);
  expect(await hovered(page)).toEqual([]);
  await page.mouse.move(end[0] + 1, end[1]);
  await expect.poll(() => looks(page)).toBe(before + 1);
});

/**
 * Keeps the camera moving, with a little turn of the wheel each frame, in and then out, until it
 * is let go. It turns out as often as in, so the view ends about as it began.
 */
async function sway(page: Page, at: P2): Promise<() => Promise<void>> {
  await page.evaluate(([clientX, clientY]) => {
    const canvas = document.querySelector('[data-testid="viewport"] canvas') as HTMLElement;
    const w = window as unknown as { __sway: boolean };
    w.__sway = true;
    let deltaY = -3;
    const notch = () => {
      const how = { deltaY, clientX, clientY, bubbles: true, cancelable: true };
      canvas.dispatchEvent(new WheelEvent("wheel", how));
      deltaY = -deltaY;
      if (w.__sway || deltaY > 0) requestAnimationFrame(notch);
    };
    notch();
  }, at);
  return () =>
    page.evaluate(() => {
      (window as unknown as { __sway: boolean }).__sway = false;
    });
}

/** What a revision's look waits for, and how each starts and ends with the pointer at rest. */
const WAITS: { what: string; start: (page: Page, at: P2) => Promise<() => Promise<unknown>> }[] = [
  ...(["left", "middle"] as const).map((button) => ({
    what: `the ${button} button to come up`,
    start: async (page: Page) => {
      await page.mouse.down({ button });
      return () => page.mouse.up({ button });
    },
  })),
  {
    what: "a Duplicate to end",
    start: async (page) => {
      const gesture = () => page.evaluate(() => window.__alukit?.gesture()?.kind);
      await page.keyboard.press("ControlOrMeta+d");
      await expect.poll(gesture).toBeDefined();
      return async () => {
        await page.keyboard.press("Escape");
        await expect.poll(gesture).toBeUndefined();
      };
    },
  },
  { what: "the camera to be still", start: sway },
];
for (const { what, start } of WAITS) {
  test(`a revision waits for ${what}, then looks once where the pointer rests`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const s = await project("G52", TWO);
    await openTab(page, s);
    await look(page, "Front");
    // The post, selected for Duplicate.
    const at = await hover(page, [300, -20, 420]);
    await page.mouse.click(at[0], at[1]);
    await expect.poll(() => selected(page)).toEqual(["b2"]);
    await expect.poll(() => hovered(page)).toEqual(["b2"]);
    await painted(page);
    const before = await looks(page);

    const end = await start(page, at);
    await step(s.dir, [SWAP]);
    await waitDrawn(page, 1);
    await painted(page);
    expect(await looks(page)).toBe(before);
    expect(await hovered(page)).toEqual([]);
    await expect(page.getByTestId("hover-label")).toHaveCount(0);

    await end();
    await expect(page.getByTestId("hover-label")).toContainText("b2");
    expect(await hovered(page)).toEqual(["b2"]);
    await painted(page);
    expect(await looks(page)).toBe(before + 1);
  });
}

test("an assumed side chosen with the keyboard is one step, and Undo takes it all back", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const errors = pageErrors(page);
  const s = await project("G52", T);
  const sent = sentBy(page);
  await openTab(page, s);
  const doc = await docOf(s.dir);
  const model = await derive(s.dir);
  await look(page, "Front");
  const guess = { id: "c1.k1", origin: [320, 0, 20], ...GUESS };
  expect(await drawn(page)).toMatchObject([guess]);

  const at = await hover(page, [370, -19, 70]);
  // Nobody needs to see the dashes to know that it is a guess.
  await expect(hoverLines(page).first()).toHaveText("B100 · side assumed");
  await expect(page.getByTestId("hover-label")).toContainText(
    `+X or ${M}X fits; choose it in the inspector`,
  );
  await page.mouse.click(at[0], at[1]);
  const line = page.getByTestId("connector-c1.k1");
  // Its places are listed once, under Places.
  for (const words of ["side assumed", "each listed place fits", `Places: ${PLUS_X}; ${MINUS_X}`]) {
    await expect(line).toContainText(words);
  }

  const choose = page.getByTestId("choose-b2.a-0");
  await expect(choose).toHaveAccessibleName("Side at b2.a");
  // The list says each side by its world direction's sign first, which typing it takes.
  await expect(choose.locator("option").first()).toHaveText(
    "Guessed by AluKit: +X face of b2 (+x)",
  );
  await tabTo(page, "choose-b2.a-0");
  // A closed list takes the option that starts with what is typed. What its arrow keys do depends
  // on the system: they choose at once, or open it.
  await page.keyboard.type("-");
  await waitDrawn(page, 1);
  await expect(line).toContainText("placed, side chosen");
  await expect(choose).toHaveValue(option("-x"));
  await expect(choose).toBeFocused();
  expect(await drawn(page)).toMatchObject([{ id: "c1.k1", origin: [280, 0, 20], ...CERTAIN }]);
  expect(await scenePlaces(page)).toEqual(await placesOf(s.dir));
  expect(sent).toMatchObject([
    {
      commands: [setJoint("c1", { connector_sides: { "b2.a": ["-x"] } })],
      baseRev: 0,
      strict: true,
    },
  ]);
  expect(sent[0]?.commands).toHaveLength(1);
  expect((await jointsOf(s.dir)).c1?.connector_sides).toEqual({ "b2.a": ["-x"] });

  await page.getByTestId("undo").click();
  await waitDrawn(page, 2);
  expect(await drawn(page)).toMatchObject([guess]);
  await expect(line).toContainText("side assumed");
  await expect(choose).toHaveValue("");
  expect(await docOf(s.dir)).toEqual(doc);
  expect(await derive(s.dir)).toBe(model);
  expect(sent).toHaveLength(1);
  expect(errors).toEqual([]);
});

test("a side chosen in the app writes the same file and derives the same as with alukit do", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const app = await project("G52", T);
  const other = await project("G52", T);
  await openTab(page, app);
  await selectByIds(page, ["c1"]);
  await page.getByTestId("choose-b2.a-0").selectOption(option("-x"));
  await waitDrawn(page, 1);
  await step(other.dir, [setJoint("c1", { connector_sides: { "b2.a": ["-x"] } })]);
  expect(await text(app.dir)).toBe(await text(other.dir));
  expect(await derive(app.dir)).toBe(await derive(other.dir));
});

test("a side chosen with the CLI moves its bracket in two open tabs within 1 s", {
  tag: TIMING,
}, async ({ context }) => {
  const s = await project("G52", T);
  const tabs = [await context.newPage(), await context.newPage()];
  for (const tab of tabs) await openTab(tab, s);
  // Show connectors is each tab's own, and a revision leaves it as it is.
  await showConnectors(tabs[1] as Page, false);
  const exited = await step(s.dir, [setJoint("c1", { connector_sides: { "b2.a": ["-x"] } })]);
  await Promise.all(
    tabs.map((tab) =>
      tab.waitForFunction(
        () => {
          const [c, ...others] = window.__alukit?.connectors() ?? [];
          return (
            window.__alukit?.rev() === 1 &&
            window.__alukit.drawnRev() === 1 &&
            (window.__alukit.frames()?.modelFrame ?? 0) > 0 &&
            others.length === 0 &&
            c?.status === "placed" &&
            c.origin.join() === "280,0,20"
          );
        },
        undefined,
        { timeout: 1000, polling: 10 },
      ),
    ),
  );
  const ms = Date.now() - exited;
  test.info().annotations.push({ type: "timing", description: `in both tabs after ${ms} ms` });
  expect(ms).toBeLessThan(1000);
  expect(await drawn(tabs[0] as Page)).toMatchObject([{ shown: true }]);
  expect(await drawn(tabs[1] as Page)).toMatchObject([{ shown: false }]);
});

test("a wrong side says so by its list and in Problems, with AluKit's own bracket still drawn", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const s = await project("G52", T);
  await openTab(page, s);
  await selectByIds(page, ["c1"]);
  await step(s.dir, [setJoint("c1", { connector_sides: { "b2.a": ["+y"] } })]);
  await waitDrawn(page, 1);
  const why = "b2's side +y does not face along b1, so it is not used";
  expect(await drawn(page)).toMatchObject([{ origin: [320, 0, 20], ...GUESS }]);

  const problem = page.getByTestId("problems-connector_sides/b2.a/0");
  await expect(problem).toContainText(why);
  // It is read with the list, which still shows what is saved, and can't choose it again.
  const choose = page.getByTestId("choose-b2.a-0");
  await expect(choose).toHaveAccessibleDescription(/does not face along b1, so it is not used/);
  // Said as the list's other options are (call 172): its world direction first.
  await expect(choose.locator("option:checked")).toHaveText(
    /^\+Y face of b2 \(\+y\), not one of these places$/,
  );
  await expect(choose.locator("option:checked")).toBeDisabled();
  await page.getByRole("tab", { name: "Problems" }).click();
  const problems = page.getByTestId("problems");
  await expect(problems).toContainText(why);

  await choose.selectOption(option("-x"));
  await waitDrawn(page, 2);
  await expect(problem).toHaveCount(0);
  await expect(problems).not.toContainText(why);
  expect(await drawn(page)).toMatchObject([{ origin: [280, 0, 20], ...CERTAIN }]);
  expect((await jointsOf(s.dir)).c1?.connector_sides).toEqual({ "b2.a": ["-x"] });
});

/**
 * The edits that carry a saved side with its end: the place, 20 across, is the same one on the
 * bar, whatever its end is called. The cuts are by hand: the posts stand 40 above the rail's
 * axis, where their design points are.
 */
const SAVED = [{ face: "+x", across_mm: 20 }];
const OTHER_WAY = [{ face: "-x", across_mm: 20 }];
const CARRIED: {
  what: string;
  commands: object[];
  sides: object;
  places: [string, number[]][];
  cuts: Record<string, number>;
}[] = [
  {
    what: "reversing the post",
    commands: [{ cmd: "reverseBar", args: { id: "b2" } }],
    sides: { c1: { "b2.b": OTHER_WAY } },
    places: [["c1.k1", [80, 20, 40]]],
    cuts: { b1: 600, b2: 600 },
  },
  {
    what: "reversing the rail",
    commands: [{ cmd: "reverseBar", args: { id: "b1" } }],
    sides: { c1: { "b2.a": SAVED } },
    places: [["c1.k1", [80, 20, 40]]],
    cuts: { b1: 600, b2: 600 },
  },
  {
    what: "splitting the rail",
    commands: [{ cmd: "splitBar", args: { id: "b1", at_mm: 300 } }],
    sides: { c1: { "b2.a": SAVED } },
    places: [["c1.k1", [80, 20, 40]]],
    cuts: { b1: 300, b2: 600, b3: 300 },
  },
  {
    what: "splitting the post",
    commands: [{ cmd: "splitBar", args: { id: "b2", at_mm: 300 } }],
    sides: { c1: { "b2.a": SAVED } },
    places: [["c1.k1", [80, 20, 40]]],
    cuts: { b1: 600, b2: 260, b3: 340 },
  },
  {
    what: "mirroring the post",
    commands: [{ cmd: "mirror", args: { ids: ["b2", "c1"], plane: { axis: "x", at_mm: 300 } } }],
    sides: { c1: { "b2.a": SAVED }, c2: { "b3.a": OTHER_WAY } },
    places: [
      ["c1.k1", [80, 20, 40]],
      ["c2.k1", [520, 20, 40]],
    ],
    cuts: { b1: 600, b2: 600, b3: 600 },
  },
  {
    what: "an array of the post",
    commands: [
      {
        cmd: "array",
        args: { ids: ["b2", "c1"], along: { dir: [1, 0, 0] }, pitch_mm: 200, count: 2 },
      },
    ],
    sides: { c1: { "b2.a": SAVED }, c2: { "b3.a": SAVED } },
    places: [
      ["c1.k1", [80, 20, 40]],
      ["c2.k1", [280, 20, 40]],
    ],
    cuts: { b1: 600, b2: 600, b3: 600 },
  },
];

const sidesOf = async (dir: string) =>
  Object.fromEntries(Object.entries(await jointsOf(dir)).map(([id, c]) => [id, c.connector_sides]));

for (const { what, commands, sides, places, cuts } of CARRIED) {
  test(`${what} keeps a chosen side where it is on the bar, and Undo restores the project`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const s = await project("G54", ACROSS);
    await openTab(page, s);
    const doc = await docOf(s.dir);
    expect(await scenePlaces(page)).toEqual([["c1.k1", [80, 20, 40]]]);

    await step(s.dir, commands);
    await waitDrawn(page, 1);
    expect(await sidesOf(s.dir)).toEqual(sides);
    expect(await scenePlaces(page)).toEqual(places);
    expect(await placesOf(s.dir)).toEqual(places);
    expect(await drawn(page)).toMatchObject(places.map(() => CERTAIN));
    expect(await cutsOf(s.dir)).toEqual(cuts);

    // The step was the CLI's, so the tab asks first.
    await page.getByTestId("undo").click();
    await page.getByTestId("undo-confirm").click();
    await waitDrawn(page, 2);
    expect(await docOf(s.dir)).toEqual(doc);
    expect(await scenePlaces(page)).toEqual([["c1.k1", [80, 20, 40]]]);
  });
}

test("Reverse in the app writes what alukit do writes, a chosen side's end and face with it", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const app = await project("G54", ACROSS);
  const other = await project("G54", ACROSS);
  await openTab(page, app);
  await selectByIds(page, ["b2"]);
  await page.getByTestId("skip-link").focus();
  await page.keyboard.press("Shift+F10");
  await page.getByTestId("context-menu").locator('[data-action="reverse"]').click();
  await waitDrawn(page, 1);
  await step(other.dir, [{ cmd: "reverseBar", args: { id: "b2" } }]);
  expect(await text(app.dir)).toBe(await text(other.dir));
  expect(await derive(app.dir)).toBe(await derive(other.dir));
  expect(await scenePlaces(page)).toEqual([["c1.k1", [80, 20, 40]]]);
});

test("Duplicate carries the post's joint and its chosen side, and draws none before its step", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const s = await project("G54", ACROSS);
  const sent = sentBy(page);
  await openTab(page, s);
  const doc = await docOf(s.dir);
  await selectByIds(page, ["b2"]);
  await page.keyboard.press("ControlOrMeta+d");
  await page.keyboard.type("200, 0, 0");
  await expect(page.getByTestId("joint-preview")).toContainText("makes b3");
  expect(await scenePlaces(page)).toEqual([["c1.k1", [80, 20, 40]]]);
  expect(sent).toEqual([]);

  await page.keyboard.press("Enter");
  await waitDrawn(page, 1);
  expect(await sidesOf(s.dir)).toEqual({ c1: { "b2.a": SAVED }, c2: { "b3.a": SAVED } });
  const places = [
    ["c1.k1", [80, 20, 40]],
    ["c2.k1", [280, 20, 40]],
  ];
  expect(await scenePlaces(page)).toEqual(places);
  expect(await placesOf(s.dir)).toEqual(places);
  expect(await cutsOf(s.dir)).toEqual({ b1: 600, b2: 600, b3: 600 });
  await page.getByTestId("undo").click();
  await waitDrawn(page, 2);
  expect(await docOf(s.dir)).toEqual(doc);
});

test("hiding, isolating, the section plane and the view's toggles change what is drawn and picked alone", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const errors = pageErrors(page);
  const s = await project("G52");
  const sent = sentBy(page);
  const order = async () =>
    (await cli(["order", s.dir, "--format", "json", "--as-of", "2026-01-01"])).out;
  const before = { doc: await text(s.dir), order: await order() };
  await openTab(page, s);
  await look(page, "Front");
  await setJoints(page, "all");
  const markers = (await stats(page))?.joints;
  // The bracket's front, with nothing behind it.
  const on: V3 = [90, -19, 70];
  const picks = async () => {
    await hover(page, on);
    return hovered(page);
  };
  const isShown = async () => (await drawn(page)).map((c) => c.shown);
  const showAll = async () => {
    await page.locator("body").press("Alt+h");
    await expect.poll(() => hidden(page)).toEqual([]);
    expect(await isShown()).toEqual([true]);
    expect(await picks()).toEqual(["c1"]);
  };
  expect(await picks()).toEqual(["c1"]);

  // The connection, hidden with its bars: its bracket goes, and can't be picked.
  await selectByIds(page, ["c1"]);
  await page.locator("body").press("h");
  await expect.poll(() => hidden(page)).toContain("c1");
  expect(await isShown()).toEqual([false]);
  expect(await picks()).toEqual([]);
  await showAll();

  // Its post, hidden: the bracket is the connection's, and stays.
  await selectByIds(page, ["b2"]);
  await page.locator("body").press("h");
  await expect.poll(() => hidden(page)).toEqual(["b2"]);
  expect(await isShown()).toEqual([true]);
  expect(await picks()).toEqual(["c1"]);
  await showAll();

  // Its post, alone: the connection isn't part of it.
  await selectByIds(page, ["b2"]);
  await page.locator("body").press("Shift+H");
  await expect.poll(() => hidden(page)).toContain("c1");
  expect(await isShown()).toEqual([false]);
  expect(await picks()).toEqual([]);
  await showAll();

  // Connectors off: none is drawn or picked. The selection and the markers stay as they are.
  await selectByIds(page, ["c1"]);
  await showConnectors(page, false);
  expect(await isShown()).toEqual([false]);
  expect(await picks()).toEqual([]);
  expect(await selected(page)).toEqual(["c1"]);
  expect((await stats(page))?.joints).toEqual(markers);
  await showConnectors(page, true);
  expect(await picks()).toEqual(["c1"]);
  await selectNone(page);

  // By item: its colour is its item's, and its lines still say that its place is certain.
  const was = await drawn(page);
  const body = await screen(page, on);
  await page.mouse.move(0, 0);
  const [plain] = await pixelsAt(page, [body]);
  await page.getByTestId("colour-by").click();
  await expect(page.getByTestId("legend").locator('[data-item="test-bc:B100"]')).toBeVisible();
  expect((await pixelsAt(page, [body]))[0]).not.toEqual(plain);
  expect(await drawn(page)).toEqual(was);
  await page.getByTestId("colour-by").click();
  await expect(page.getByTestId("legend")).toHaveCount(0);

  // The section plane, across the rail's middle: what it hides can't be picked.
  await page.getByTestId("section").click();
  await expect(page.getByTestId("section-tools")).toBeVisible();
  const clipped = () => page.evaluate((p) => window.__alukit?.clipped(p), on);
  if (await clipped()) await page.getByTestId("section-flip").click();
  await expect.poll(clipped).toBe(false);
  expect(await picks()).toEqual(["c1"]);
  await page.getByTestId("section-flip").click();
  await expect.poll(clipped).toBe(true);
  expect(await picks()).toEqual([]);
  expect(await drawn(page)).toEqual(was);
  await page.getByTestId("section").click();
  await expect(page.getByTestId("section-tools")).toHaveCount(0);
  expect(await picks()).toEqual(["c1"]);

  expect((await stats(page))?.joints).toEqual(markers);
  expect(sent).toEqual([]);
  expect(await rev(page)).toBe(0);
  expect({ doc: await text(s.dir), order: await order() }).toEqual(before);
  expect(errors).toEqual([]);
});

test("the section plane cuts what is drawn of a bracket, and leaves its other side as it was", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const s = await project("G52");
  await openTab(page, s);
  await page.getByTestId("toggle-problems").click();
  await look(page, "Front");
  await still(page);
  // The bracket each side of x 90, where the plane goes, and clear of the line drawn there. Its
  // top edge and its far one are in these too, and nothing else is.
  const sides = [
    grid(await screen(page, [45, -19, 25]), await screen(page, [85, -19, 125])),
    grid(await screen(page, [95, -19, 25]), await screen(page, [145, -19, 125])),
  ];
  /** How many pixels of each side show the bracket: those that change when it isn't drawn. */
  const showing = async () => {
    const on: RGB[][] = [];
    for (const side of sides) on.push(await pixelsAt(page, side));
    await showConnectors(page, false);
    const counts: number[] = [];
    for (const [i, side] of sides.entries()) {
      const off = await pixelsAt(page, side);
      counts.push(off.filter((c, n) => distance(c, on[i]?.[n] as RGB) > 0).length);
    }
    await showConnectors(page, true);
    return counts;
  };
  // Uncut, it fills most of both.
  const whole = await showing();
  for (const [i, side] of sides.entries()) {
    expect(whole[i]).toBeGreaterThan(side.length / 2);
  }

  await page.getByTestId("section").click();
  await page.getByTestId("section-at").fill("90");
  await expect.poll(() => page.evaluate(() => window.__alukit?.section()?.at_mm)).toBe(90);
  const cut = () =>
    page.evaluate(() => [
      window.__alukit?.clipped([65, -19, 70]),
      window.__alukit?.clipped([120, -19, 70]),
    ]);
  if ((await cut())[0]) await page.getByTestId("section-flip").click();
  await expect.poll(cut).toEqual([false, true]);
  expect(await showing()).toEqual([whole[0], 0]);
  await page.getByTestId("section-flip").click();
  await expect.poll(cut).toEqual([true, false]);
  expect(await showing()).toEqual([0, whole[1]]);
  await page.getByTestId("section").click();
  await expect(page.getByTestId("section-tools")).toHaveCount(0);
  expect(await showing()).toEqual(whole);
});

test("hiding a post doesn't hide its pin", async ({ page }) => {
  const s = await project("G55");
  await openTab(page, s);
  expect(await drawn(page)).toMatchObject([
    { id: "c1.k1", shown: true },
    { id: "c2.k1", shown: true },
  ]);
  await selectByIds(page, ["b2"]);
  await page.locator("body").press("h");
  await expect.poll(() => hidden(page)).toEqual(["b2"]);
  expect(await drawn(page)).toMatchObject([
    { id: "c1.k1", shown: true },
    { id: "c2.k1", shown: true },
  ]);
});

for (const { what, name, view, x, line } of [
  { what: "a placed", name: CHOSEN, view: "Right", x: 180, line: "solid" },
  { what: "an assumed", name: T, view: "Left", x: 320, line: "dashed" },
] as const) {
  test(`${what} bracket hidden behind its post shows through it while selected`, async ({
    page,
  }) => {
    const s = await project("G52", name);
    await openTab(page, s);
    await page.getByTestId("toggle-problems").click();
    await look(page, view);
    expect(await drawn(page)).toMatchObject([{ line }]);
    await selectByIds(page, ["c1"]);
    await page.mouse.move(0, 0);
    // All of it is behind the post from here, so what shows in amber is drawn over the post.
    const box = grid(await screen(page, [x, -19, 20]), await screen(page, [x + 100, 19, 120]));
    const amberNow = async () => (await pixelsAt(page, box)).filter(amber).length;
    const on = await amberNow();
    await showConnectors(page, false);
    const off = await amberNow();
    expect(on).toBeGreaterThan(off + 20);
    // Its edges, and nothing between them.
    expect(on - off).toBeLessThan(box.length / 2);
  });
}

test("Move previews no bracket; Esc changes nothing, and Enter moves the post and its bracket", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const errors = pageErrors(page);
  const s = await project("G52", T);
  const sent = sentBy(page);
  await openTab(page, s);
  const before = await text(s.dir);
  const was = await drawn(page);
  await selectByIds(page, ["b2"]);
  const type = async () => {
    await page.keyboard.press("d");
    await expect(page.getByTestId("tool-move")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.type("50, 0, 0");
    await expect(page.getByTestId("command-result")).toContainText("by [50, 0, 0]");
    await expect(page.getByTestId("joint-preview")).not.toBeEmpty();
    await painted(page);
    expect(await drawn(page)).toEqual(was);
    expect(sent).toEqual([]);
  };

  await type();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect.poll(() => page.evaluate(() => window.__alukit?.gesture())).toBeUndefined();
  expect(await drawn(page)).toEqual(was);
  expect(await text(s.dir)).toBe(before);
  expect(await rev(page)).toBe(0);

  await page.getByTestId("tool-select").click();
  await selectByIds(page, ["b2"]);
  await type();
  await page.keyboard.press("Enter");
  await waitDrawn(page, 1);
  expect(sent).toHaveLength(1);
  expect(await rev(page)).toBe(1);
  expect(await drawn(page)).toMatchObject([{ id: "c1.k1", origin: [370, 0, 20], ...GUESS }]);
  expect(await scenePlaces(page)).toEqual(await placesOf(s.dir));
  expect(errors).toEqual([]);
});

test("Draw previews no bracket; Esc changes nothing, and Enter draws the new joint's", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const s = await project("G52", T, {
    defaults: { bar: { item: "test-bc:Q40" }, butt: { connector: "test-bc:B100" } },
  });
  const sent = sentBy(page);
  await openTab(page, s);
  const before = await text(s.dir);
  const was = await drawn(page);
  // A post up from the rail's free end, which then butts on it.
  const draw = async () => {
    await page.getByTestId("tool-draw").click();
    const tool = () => page.evaluate(() => window.__alukit?.tool());
    const at = await point(page, [600, 0, 0]);
    await expect.poll(async () => (await tool())?.snap).toBe("end b1.b");
    await page.mouse.click(at[0], at[1]);
    await expect.poll(async () => (await tool())?.start).toContain("b1.b");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.type("300");
    await expect.poll(async () => (await tool())?.typed).toBe("300");
    await painted(page);
    expect(await drawn(page)).toEqual(was);
    expect(sent).toEqual([]);
  };

  await draw();
  for (let i = 0; i < 3; i++) await page.keyboard.press("Escape");
  await page.getByTestId("tool-select").click();
  expect(await drawn(page)).toEqual(was);
  expect(await text(s.dir)).toBe(before);

  await draw();
  await page.keyboard.press("Enter");
  await waitDrawn(page, 1);
  expect(await rev(page)).toBe(1);
  expect(await scenePlaces(page)).toEqual([
    ["c1.k1", [320, 0, 20]],
    ["c2.k1", [580, 0, 20]],
  ]);
  expect(await scenePlaces(page)).toEqual(await placesOf(s.dir));
});

for (const { item, name, words, how } of [
  {
    item: "B38-SHAPE",
    name: undefined,
    words: "its shape is sourced",
    how: { fill: "opaque", hatched: false, open: false },
  },
  {
    item: "B38-EST",
    name: undefined,
    words: "some of its sizes are estimated",
    how: { fill: "opaque", hatched: true, open: false },
  },
  {
    item: "B100",
    name: undefined,
    words: BOX,
    how: { fill: "translucent", hatched: false, open: false },
  },
  {
    item: "QC40",
    name: T,
    words: "head and 3.79 mm of its neck; the rest isn't sourced",
    how: { fill: "opaque", hatched: false, open: true },
  },
]) {
  test(`${item} is drawn as far as its shape is known, and its words say how far`, async ({
    page,
  }) => {
    const s = await project("G52", name, {
      connections: { c1: { connector: `test-bc:${item}` } },
    });
    await openTab(page, s);
    expect(await drawn(page)).toMatchObject([
      { item: `test-bc:${item}`, ...CERTAIN, ...how, shown: true },
    ]);
    // A connector is never drawn as a part or a placeholder too.
    expect(await stats(page)).toMatchObject({ bars: 2, parts: 0, placeholders: 0 });
    await selectByIds(page, ["c1"]);
    await expect(page.getByTestId("connector-c1.k1")).toContainText(words);
  });
}

for (const { what, name, item, words } of [
  {
    what: "an item with no rule to place it",
    name: undefined,
    item: "B38-BARE",
    words: [
      "not placed",
      "test-bc:B38-BARE has no rule to place it: a corner bracket has two mounts",
      "but it has no mounts; a pin has a head diameter",
      "not drawn, as it isn't placed",
    ],
  },
  {
    what: "a pin that is a corner bracket too",
    name: undefined,
    item: "B38-HEAD",
    // Nothing is drawn, so its words say nothing of a box (the designer review's finding 10).
    words: [
      "not placed",
      "a pin's head diameter and a corner's two mounts",
      "not drawn, as it isn't placed",
    ],
  },
]) {
  test(`${what} gives its reason, draws nothing and keeps its marker`, async ({ page }) => {
    const s = await project("G52", name, {
      connections: { c1: { connector: `test-bc:${item}` } },
    });
    await openTab(page, s);
    await setJoints(page, "all");
    expect(await drawn(page)).toEqual([]);
    expect(await stats(page)).toMatchObject({
      parts: 0,
      placeholders: 0,
      joints: { joined: 1 },
    });
    await selectByIds(page, ["c1"]);
    for (const w of words) {
      await expect(page.getByTestId("connector-c1.k1")).toContainText(w);
    }
    await expect(page.getByTestId("connector-c1.k1")).not.toContainText("box only");
    await expect(page.getByTestId("choose-b2.a-0")).toHaveCount(0);
  });
}

test("an estimated shape's faces are hatched, and a sourced one's are plain", async ({ page }) => {
  test.setTimeout(60_000);
  // Both are test-bc's B38: legs 6 thick and 28 wide, posed in G52 at (40, 0, 20) with no turn, so
  // the standing leg's inner face is x 46. Its one hole, Ø9 at 25 up the leg, is cut close up
  // (call 196), so the face is sampled to either side of it: from 1.5 past the hole's rim to 3
  // short of the leg's side, and from 15 up the leg, clear of the base leg, to 30.
  const [X, Z0, HALF, HOLE_Z, HOLE_R] = [46, 20, 14, 25, 4.5];
  const near = HOLE_R + 1.5;
  const far = HALF - 3;
  const spreadOf = (px: readonly RGB[]) => {
    const sums = px.map(([r, g, b]) => r + g + b);
    return Math.max(...sums) - Math.min(...sums);
  };
  const spread: number[] = [];
  let holed = 0;
  for (const item of ["B38-SHAPE", "B38-EST"]) {
    const s = await project("G52", undefined, {
      connections: { c1: { connector: `test-bc:${item}` } },
    });
    await openTab(page, s);
    await page.getByTestId("toggle-problems").click();
    await look(page, "Right");
    await frameOn(page, "c1");
    expect(await drawn(page)).toMatchObject([{ id: "c1.k1", near: true }]);
    const px: RGB[] = [];
    for (const side of [-1, 1]) {
      const [a, b] = [side * near, side * far];
      px.push(
        ...(await pixelsAt(
          page,
          grid(await screen(page, [X, a, Z0 + 15]), await screen(page, [X, b, Z0 + 30])),
        )),
      );
    }
    spread.push(spreadOf(px));
    // The control: across the hole itself the face isn't plain, which is why the area keeps
    // clear of it.
    if (item === "B38-SHAPE") {
      const at = Z0 + HOLE_Z;
      holed = spreadOf(
        await pixelsAt(
          page,
          grid(
            await screen(page, [X, -HOLE_R, at - HOLE_R]),
            await screen(page, [X, HOLE_R, at + HOLE_R]),
          ),
        ),
      );
    }
  }
  const [plain, hatched] = spread as P2;
  test.info().annotations.push({
    type: "spread",
    description: `plain ${plain}, hatched ${hatched}, across the hole ${holed}`,
  });
  expect(holed).toBeGreaterThan(30);
  expect(plain).toBeLessThan(30);
  expect(hatched).toBeGreaterThan(plain + 60);
});

test("a pin's known neck ends closed, in a dashed ring", async ({ page }) => {
  const s = await project("G55");
  await openTab(page, s);
  await page.getByTestId("toggle-problems").click();
  // Placed, so opaque: its body hides the far half of its neck's base (`PIN`).
  expect(await drawn(page)).toMatchObject([
    { id: "c1.k1", origin: [300, 0, 16.21], ...CERTAIN, fill: "opaque", open: true },
    { id: "c2.k1", origin: [300, 0, -16.21], ...CERTAIN, open: true },
  ]);
  // c1's pin alone, from above: its neck, 7.8 across, stops at z 20, and its head is below.
  await selectByIds(page, ["b1", "b2", "b3", "c2"]);
  await page.locator("body").press("h");
  await expect.poll(() => hidden(page)).toHaveLength(4);
  await selectNone(page);
  await look(page, "Top");
  const { target } = await fitView(page);
  expect(target[0]).toBeCloseTo(300, 0);
  expect(target[1]).toBeCloseTo(0, 0);

  // Looked at along its axis, the ring can't be checked: the neck's solid base, 3.79 mm below it,
  // has its radius, so both are drawn on one circle of the screen, and the base shows in the ring's
  // gaps. So the view is tilted from there just enough that the ring stands `CLEAR_PX` from every
  // edge of the pin that shows, worked out from the projection at the view's zoom (`leastTilt`).
  // A drag turns the camera 2π for each height of the view that it goes (camera-controls'
  // `_rotateInternal`), up from the top; the whole pixels round it up.
  const tilt = leastTilt(await pxPerMm(page));
  const view = await viewBox(page);
  const drag = Math.ceil((tilt * view.height) / (2 * Math.PI));
  // From beside the pin, on the view's right or its left edge, clear of the tools along its left.
  const level = view.y + view.height / 2 + drag / 2;
  const from = await firstOnView(page, [
    [view.x + view.width - 60, level],
    [view.x + 4, level],
  ]);
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(from[0], from[1] - drag, { steps: 8 });
  await page.mouse.up();
  await atRest(page);
  await page.mouse.move(0, 0);
  await still(page);
  const cam = await page.evaluate(() => window.__alukit?.camera());
  if (!cam) throw new Error("no camera");
  const eye = cam.position.map((c, k) => c - (cam.target[k] as number));
  expect(Math.acos((eye[2] as number) / Math.hypot(...eye))).toBeGreaterThanOrEqual(tilt);
  // As drawn: the ring stands that far from each edge, the near halves facing the camera.
  const toward = Math.atan2(eye[1] as number, eye[0] as number);
  const around = (r: number, z: number, near: boolean): V3[] =>
    Array.from({ length: 720 }, (_, i) => (i * Math.PI) / 360)
      .filter((f) => !near || Math.cos(f - toward) >= 0)
      .map((f) => [300 + r * Math.cos(f), r * Math.sin(f), z]);
  const rim = await screens(page, around(PIN.ring.r, PIN.ring.z, false));
  const edges: P2[][] = [];
  for (const o of PIN.others) {
    edges.push(await screens(page, around(o.r, o.z, o.near)));
    const apart = nearest(rim, edges[edges.length - 1] as P2[]);
    expect(apart, `the ring from r ${o.r} at z ${o.z}`).toBeGreaterThanOrEqual(CLEAR_PX);
  }

  // Its gaps, as the dash settings give them at this camera. How much of it is drawn isn't
  // checked: a share can't tell a dashed ring from a solid one at this zoom.
  const ring = Array.from({ length: 1000 }, (_, i): OnLine => {
    const [c, si] = [Math.cos((i * Math.PI) / 500), Math.sin((i * Math.PI) / 500)];
    return { at: [300 + 3.9 * c, 3.9 * si, 20], body: [300 + 2 * c, 2 * si, 20] };
  });
  // Where something else is drawn beside the ring, its gaps can't be told from what shows there,
  // so the ring is checked only `CLEAR_PX` from all of it. The edges above are that far at this
  // tilt. The neck's silhouettes, where its side turns from the camera, touch the ring at its two
  // sides at any tilt, and its side shows between them and the ring: on its darker side, it stands
  // out from the faces around as much as a dash does, and a probe found the ring's gaps there read
  // as drawn. So the ring's points within `CLEAR_PX` of an edge or a silhouette, as projected, are
  // left out, and each stretch that is left is checked as a line of its own.
  const silhouettes: [P2, P2][] = [];
  for (const f of [toward + Math.PI / 2, toward - Math.PI / 2]) {
    const [x, y] = [300 + PIN.neck.r * Math.cos(f), PIN.neck.r * Math.sin(f)];
    const [a, b] = await screens(page, [
      [x, y, PIN.neck.from],
      [x, y, PIN.neck.to],
    ]);
    silhouettes.push([a as P2, b as P2]);
  }
  const onScreen = await screens(
    page,
    ring.map((p) => p.at),
  );
  const kept = onScreen.map(
    (p) =>
      edges.every((e) => nearest([p], e) >= CLEAR_PX) &&
      silhouettes.every((s) => toSegment(p, s) >= CLEAR_PX),
  );
  const share = kept.filter((k) => !k).length / kept.length;
  // What that should leave out, from the geometry alone, at the tilt and zoom the camera has.
  // Without perspective (`look`), the ring is an ellipse of semi-axes R and R cos t, R its radius in
  // pixels, and each silhouette runs from one of its two sides along the short axis, for the neck's
  // height drawn, (to − from) sin t. The edges stand `CLEAR_PX` from the ring (above), so only the
  // silhouettes should leave points out; a point an edge left out too would show as a larger share.
  // At each side, an angle f from it round the ring: on the half the silhouette runs beside, the
  // points within `CLEAR_PX` of it across, R(1 − cos f) under it; on the other half, those within
  // `CLEAR_PX` of its end.
  await expect(page.getByTestId("projection")).toHaveAttribute("aria-pressed", "true");
  const t = Math.acos((eye[2] as number) / Math.hypot(...eye));
  const ppm = await pxPerMm(page);
  const R = PIN.ring.r * ppm;
  const beside = Math.acos(1 - CLEAR_PX / R);
  // That holds while those points are beside the silhouette, not past its far end.
  const neckPx = (PIN.neck.to - PIN.neck.from) * Math.sin(t) * ppm;
  expect(R * Math.cos(t) * Math.sin(beside)).toBeLessThanOrEqual(neckPx);
  // The distance to the silhouette's end grows with f up to a quarter turn: found by halving.
  const fromEnd = (f: number) => Math.hypot(R * (1 - Math.cos(f)), R * Math.cos(t) * Math.sin(f));
  let [lo, hi] = [0, Math.PI / 2];
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2;
    if (fromEnd(mid) < CLEAR_PX) lo = mid;
    else hi = mid;
  }
  // Two sides, each an arc of `beside + lo` out of 2π.
  const expected = (beside + lo) / Math.PI;
  test.info().annotations.push({
    type: "ring",
    description: `${Math.round(share * 1000) / 10} % left out, near something else drawn; ${Math.round(expected * 10000) / 100} % from the geometry, at ${Math.round((t * 1800) / Math.PI) / 10}° and ${Math.round(ppm * 100) / 100} px/mm`,
  });
  // Each of the two arcs holds as many of the ring's points as its length in points, to within
  // one. The camera has no perspective, so nothing else parts the two.
  expect(Math.abs(share - expected)).toBeLessThanOrEqual(2 / ring.length);
  // The stretches, in order round the ring from a point left out, so none is cut in two.
  const first = kept.indexOf(false);
  const stretches: OnLine[][] = first < 0 ? [ring] : [];
  if (first >= 0) {
    let stretch: OnLine[] = [];
    for (let k = 1; k <= ring.length; k++) {
      const i = (first + k) % ring.length;
      if (kept[i]) stretch.push(ring[i] as OnLine);
      else if (stretch.length > 0) {
        stretches.push(stretch);
        stretch = [];
      }
    }
  }
  // A placed pin's ring is in its solid edges' ink at rest, on the dark theme the app opens in, so
  // its casing is theirs.
  const pin = (await drawn(page)).find((r) => r.id === "c1.k1");
  const casing = casingAtRest("dark", pin as Parameters<typeof casingAtRest>[1]);
  for (const [k, s] of stretches.entries()) {
    expectDashed(await dashesOf(page, s, casing), `ring, stretch ${k + 1} of ${stretches.length}`);
  }
  // Closed: what is inside the ring isn't what is past the pin, 10 mm to its side, square to the
  // way the camera leans, where the head, 9 mm in radius, doesn't reach.
  const side = toward + Math.PI / 2;
  const [inside, past] = await pixelsAt(page, [
    await screen(page, [300, 0, 20]),
    await screen(page, [300 + 10 * Math.cos(side), 10 * Math.sin(side), 20]),
  ]);
  expect(distance(inside as RGB, past as RGB)).toBeGreaterThan(20);
});

test("a set that can't all fit: a guess among several places, and two saved sides that meet", async ({
  page,
}) => {
  test.setTimeout(60_000);
  // c1's certain place takes one of c2's, c3's and c4's saved sides meet, and c3's places meet
  // c2's: c2's second bracket is a guess, on one of the three places listed for its end.
  const post = (item: string, x: number, y = 0) => ({ item, a: [x, y, 0], b: [x, y, 640] });
  const facing = (end: string, face: string) => ({
    type: "butt",
    through: "b1",
    ends: [end],
    connector: "test-bc:B38",
    connector_sides: { [end]: [{ face, across_mm: -20 }] },
  });
  const s = await project("G56", undefined, {
    bars: {
      b1: { item: "test-bc:Q80", b: [600, 0, 0] },
      b2: post("test-bc:Q40", 20, -20),
      b3: post("test-bc:Q80", 140),
      b4: post("test-bc:Q80", 280),
      b5: post("test-bc:Q80", 420),
    },
    connections: {
      c1: { connector: "test-bc:B38" },
      c2: { ...facing("b3.a", "+x"), connector: "test-bc:B50", qty: 2 },
      c3: facing("b4.a", "+x"),
      c4: facing("b5.a", "-x"),
    },
  });
  await openTab(page, s);
  expect(await drawn(page)).toMatchObject([
    { id: "c1.k1", ...CERTAIN },
    { id: "c2.k1", origin: [180, -20, 40], ...CERTAIN },
    { id: "c2.k2", origin: [100, 20, 40], ...GUESS },
  ]);

  await selectByIds(page, ["c2"]);
  const guess = page.getByTestId("connector-c2.k2");
  await expect(guess).toContainText("side assumed");
  // Its places are listed once, under Places.
  await expect(guess).toContainText("the connectors near it don't all fit");
  await expect(guess).not.toContainText("its choices are");
  await expect(page.getByTestId("properties")).not.toContainText("only side left");
  await expect(page.getByTestId("together-b3.a")).toContainText("they may not all work together");
  // The place that the first side has can't be chosen for the second.
  const second = page.getByTestId("choose-b3.a-1");
  await expect(second).toHaveAccessibleName("Side 2 of 2 at b3.a");
  await expect(second.locator(`option[value='${option("+x", -20, true)}']`)).toBeDisabled();
  await expect(second.locator(`option[value='${option("-x", 20, true)}']`)).toBeEnabled();

  // Each saved side that meets another is still there, with derive's words and its Clear.
  for (const [id, end, words] of [
    ["c3", "b4.a", "+x at -20.00 meets c4's at b5.a, which is chosen too"],
    ["c4", "b5.a", "-x at -20.00 meets c3's at b4.a, which is chosen too"],
  ] as const) {
    await selectByIds(page, [id]);
    await expect(page.getByTestId(`connector-${id}.k1`)).toContainText(words);
    await expect(page.getByTestId(`problems-connector_sides/${end}/0`)).toContainText("meets");
    await expect(page.getByTestId(`meets-${end}`)).toContainText("clear either one");
    await expect(page.getByTestId(`choose-${end}-0`)).toHaveCount(0);
    await expect(page.getByTestId(`clear-${end}-0`)).toBeEnabled();
  }
});

test("the only place left is still a guess until it is chosen", async ({ page }) => {
  const s = await project("G52", "a bar through the empty corner");
  await openTab(page, s);
  expect(await drawn(page)).toMatchObject([{ origin: [40, 0, 20], ...GUESS }]);
  await selectByIds(page, ["c1"]);
  const line = page.getByTestId("connector-c1.k1");
  await expect(line).toContainText("+X is the only side left, but it may not clear what's near it");
  // Its only place says what its box reaches, once (the designer's re-check).
  await expect(line).toContainText(`Places: ${PLUS_X}, its box reaches b4`);
  await expect(line).toContainText("its real shape may clear b4");
  await expect(line).not.toContainText("its box reaches b4; ");
  const choose = page.getByTestId("choose-b2.a-0");
  await expect(choose.locator("option")).toHaveCount(2);
  await choose.selectOption(option("+x"));
  await waitDrawn(page, 1);
  await expect(line).toContainText("placed, side chosen");
  expect(await drawn(page)).toMatchObject([{ origin: [40, 0, 20], ...CERTAIN }]);
  expect((await jointsOf(s.dir)).c1?.connector_sides).toEqual({ "b2.a": ["+x"] });
});

/**
 * The text in an element that is fainter than 4.5:1 on what is behind it, each translucent
 * colour blended first, and how many texts there are. A control that is off is exempt.
 */
async function faintText(page: Page, testid: string): Promise<{ read: number; faint: string[] }> {
  return page.evaluate((id) => {
    type C = [number, number, number, number];
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext("2d", {
      willReadFrequently: true,
    }) as CanvasRenderingContext2D;
    // Any CSS colour, as the browser itself reads it.
    const rgba = (css: string): C => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      return [d[0] as number, d[1] as number, d[2] as number, (d[3] as number) / 255];
    };
    const over = (top: C, under: C): C => {
      const mix = (i: 0 | 1 | 2) => top[i] * top[3] + under[i] * (1 - top[3]);
      return [mix(0), mix(1), mix(2), 1];
    };
    const lum = (c: C) => {
      const [r, g, b] = c.slice(0, 3).map((x) => {
        const v = x / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      }) as [number, number, number];
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const root = document.querySelector(`[data-testid="${id}"]`) as HTMLElement;
    let read = 0;
    const faint: string[] = [];
    for (const el of root.querySelectorAll<HTMLElement>("*")) {
      const own = [...el.childNodes].some(
        (n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim() !== "",
      );
      if (!own || el.closest(":disabled, option") || el.getBoundingClientRect().width === 0) {
        continue;
      }
      const layers: C[] = [];
      for (let n: HTMLElement | null = el; n; n = n.parentElement) {
        const c = rgba(getComputedStyle(n).backgroundColor);
        if (c[3] > 0) layers.push(c);
        if (c[3] >= 1) break;
      }
      const behind = layers.reduceRight<C>((under, top) => over(top, under), [0, 0, 0, 1]);
      const ink = over(rgba(getComputedStyle(el).color), behind);
      const [x, y] = [lum(ink), lum(behind)].sort((p, q) => q - p) as [number, number];
      const ratio = (x + 0.05) / (y + 0.05);
      read++;
      if (ratio < 4.5) faint.push(`${ratio.toFixed(3)}:1 ${(el.textContent ?? "").trim()}`);
    }
    return { read, faint };
  }, testid);
}

/**
 * What in a row reaches past the inspector's right side, or past its own box, instead of
 * wrapping. The row's own side would move out with it.
 */
async function tooWide(page: Page, row: string): Promise<string[]> {
  return page.evaluate((id) => {
    const find = (x: string) => document.querySelector(`[data-testid="${x}"]`) as HTMLElement;
    const right = find("properties").getBoundingClientRect().right;
    return [...find(id).querySelectorAll<HTMLElement>("p, li, dt, dd, button, select")]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        if (r.width === 0) return false;
        const spills = el.tagName !== "SELECT" && el.scrollWidth > el.clientWidth + 1;
        return r.right > right + 0.5 || (spills && getComputedStyle(el).display !== "inline");
      })
      .map((el) => `${el.tagName} ${(el.textContent ?? "").slice(0, 60)}`);
  }, row);
}

/** A note as long as a real one, with what would be markup if it weren't shown as text. */
const NOTE =
  "<b>read</b> & scaled from the only view the sheet gives, where the leg's two lines are " +
  "1 pixel apart at the resolution it can be had in, so the lower bound is the sheet's own " +
  "thinnest wall and the upper one is what the bolt's length leaves";

for (const theme of THEMES) {
  for (const { what, golden, name, more, shows } of [
    {
      what: "an estimate's note",
      golden: "G52",
      name: undefined,
      more: { connections: { c1: { connector: "test-bc:B38-EST" } } },
      shows: {
        at: "estimates-B38-EST",
        words: ["standing leg's thickness", "5.5 to 6.1 mm", NOTE],
      },
    },
    {
      what: "a long reason",
      golden: "G52",
      name: undefined,
      more: { connections: { c1: { connector: "test-bc:B38-BARE" } } },
      shows: { at: "connector-c1.k1", words: ["a pin has a head diameter"] },
    },
    {
      what: "a long list of places",
      golden: "G56",
      name: "a guess takes the room",
      more: {},
      // The reason lists none of the six: Places gives them all.
      shows: { at: "connector-c1.k1", words: ["each listed place fits", "Places: "] },
    },
  ]) {
    test(`${what} is shown in full, readable when narrow or twice as large, in the ${theme} theme`, async ({
      page,
    }) => {
      test.setTimeout(60_000);
      await setTheme(page, theme);
      await page.setViewportSize({ width: 1000, height: 700 });
      const s = await project(golden, name, more, (dir) =>
        editJson(join(dir, "../../catalogs/test-bc/catalog.json"), (catalog) => {
          catalog.items["B38-EST"].shape.stand_mm.note = NOTE;
        }),
      );
      await openTab(page, s);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await selectByIds(page, ["c1"]);
      const at = page.getByTestId(shows.at);
      const readable = async () => {
        for (const words of shows.words) await expect(at).toContainText(words);
        await expect(at.locator("b")).toHaveCount(0);
        expect(await tooWide(page, "row-connectors-b2.a")).toEqual([]);
        expect(await tooWide(page, shows.at)).toEqual([]);
        const { read, faint } = await faintText(page, "properties");
        expect(read).toBeGreaterThan(5);
        expect(faint).toEqual([]);
      };
      await readable();

      // Text twice as large: the sizes are the theme's own, so the panel's are doubled.
      const size = () => at.evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize));
      const was = await size();
      await page.getByTestId("properties").evaluate((el) => {
        const style = getComputedStyle(el);
        for (const name of ["title", "figure", "body", "small", "tiny", "mono"]) {
          const px = Number.parseFloat(style.getPropertyValue(`--fs-${name}`));
          (el as HTMLElement).style.setProperty(`--fs-${name}`, `${2 * px}px`);
        }
        (el as HTMLElement).style.fontSize = "var(--fs-body)";
      });
      expect(await size()).toBeGreaterThan(1.9 * was);
      await readable();
    });
  }
}

/**
 * Lasting objects that each prime a program: the first measured change that draws with it, and
 * whether the section plane is off or on when leaving it out shows. Any connector makes both kinds
 * of edge, and three.js takes an object's program before it looks at how much of it there is to
 * draw. So a solid bracket needs the dashed edges' program, though it has none of them. The casing
 * under both kinds of edge is three's wide-line program, which nothing else in the view uses.
 */
const PRIMERS: { primer: string; first: string; planes: readonly ("off" | "on")[] }[] = [
  { primer: "opaque primer", first: "a bracket", planes: ["off", "on"] },
  { primer: "translucent primer", first: "assumed", planes: ["off", "on"] },
  { primer: "dashed edge primer", first: "a bracket", planes: ["off", "on"] },
  { primer: "casing primer", first: "a bracket", planes: ["off", "on"] },
  { primer: "selection x-ray (dashed)", first: "selected", planes: ["on"] },
];

/**
 * The exceptions: each should have the same program as something that is linked anyway, so leaving
 * it out shows nothing. With the plane on, the x-ray is cut and the tools' guide isn't, so their
 * programs differ. src/viewer/connectors.test.ts compares the connectors' own programs alone, so it
 * still shows that each is needed.
 */
const SHARED: { primer: string; like: string; planes: readonly ("off" | "on")[] }[] = [
  { primer: "solid edge primer", like: "the bars' outlines", planes: ["off", "on"] },
  { primer: "selection x-ray (dashed)", like: "the tools' guide", planes: ["off"] },
];

/**
 * Takes a project opened with no connectors through every way one is drawn. It gives the shader
 * links of each change, read once its model and badges have been drawn, not after some frames. It
 * also gives their total since the first count, which has any link made between two changes too.
 */
async function linksOf(
  page: Page,
  s: Served,
  section: boolean,
): Promise<{ changes: { what: string; links: number }[]; total: number }> {
  const links = () => page.evaluate(() => (window as unknown as Counts).__links);
  const frames = () => page.evaluate(() => window.__alukit?.frames()?.frames ?? 0);
  await openTab(page, s);
  await allDrawn(page, 0);
  expect(await drawn(page)).toEqual([]);
  expect(await links()).toBeGreaterThan(0);
  if (section) {
    // Turning the plane on may link, so it is measured on its own.
    const before = { links: await links(), frames: await frames() };
    await page.getByTestId("section").click();
    await expect(page.getByTestId("section-tools")).toBeVisible();
    await expect.poll(frames).toBeGreaterThan(before.frames);
    await painted(page);
    await allDrawn(page, 0);
    test.info().annotations.push({
      type: "links",
      description: `turning the section plane on: ${(await links()) - before.links}`,
    });
  }

  const first = await links();
  const changes: { what: string; links: number }[] = [];
  const measure = async (what: string, change: () => Promise<void>) => {
    const before = await links();
    await change();
    changes.push({ what, links: (await links()) - before });
  };
  let n = 0;
  const revision = (what: string, commands: object[], as: object[]) =>
    measure(what, async () => {
      const was = await modelFrame(page);
      await step(s.dir, commands);
      await allDrawn(page, ++n);
      await expect.poll(() => modelFrame(page)).toBeGreaterThan(was);
      expect(await drawn(page)).toMatchObject(as);
    });
  const view = (what: string, change: () => Promise<unknown>) =>
    measure(what, async () => {
      const was = await frames();
      await change();
      await expect.poll(frames).toBeGreaterThan(was);
      await painted(page);
      await allDrawn(page, n);
    });

  const sourced = { item: "test-bc:B38-SHAPE", fill: "opaque", ...CERTAIN };
  await revision("a bracket", [setJoint("c1", { connector: "test-bc:B38-SHAPE" })], [sourced]);
  await revision("assumed", [setPost(300)], [GUESS]);
  await view("selected", () => selectByIds(page, ["c1"]));
  await view("connectors off", () => showConnectors(page, false));
  await view("connectors on again", () => showConnectors(page, true));
  await revision(
    "chosen",
    [setJoint("c1", { connector_sides: { "b2.a": ["-x"] } })],
    [{ ...sourced, origin: [280, 0, 20] }],
  );
  await view("hidden", async () => {
    await page.locator("body").press("h");
    await expect.poll(() => hidden(page)).toContain("c1");
  });
  await view("shown again", async () => {
    await page.locator("body").press("Alt+h");
    await expect.poll(() => hidden(page)).toEqual([]);
  });
  await revision("unplaced", [setPost(300, 5)], []);
  await revision(
    "a pin",
    [setPost(300), setJoint("c1", { connector: "test-bc:QC40", connector_sides: null })],
    [{ item: "test-bc:QC40", open: true, fill: "opaque", ...CERTAIN }],
  );
  // At the rail's end again, where a bracket has one place.
  await revision(
    "an estimated shape",
    [setPost(20), setJoint("c1", { connector: "test-bc:B38-EST" })],
    [{ item: "test-bc:B38-EST", fill: "opaque", hatched: true, ...CERTAIN }],
  );
  await revision(
    "a box",
    [setJoint("c1", { connector: "test-bc:B100" })],
    [{ item: "test-bc:B100", fill: "translucent", hatched: false, ...CERTAIN }],
  );
  return { changes, total: (await links()) - first };
}

for (const section of [false, true]) {
  const plane = section ? "on" : "off";
  for (const theme of THEMES) {
    test(`no way a connector is drawn links a shader program (${theme} theme, section plane ${plane})`, async ({
      page,
    }) => {
      test.setTimeout(90_000);
      await countLinks(page);
      await setTheme(page, theme);
      const s = await project("G52", undefined, NO_CONNECTOR);
      const { changes, total } = await linksOf(page, s, section);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      expect(changes).toHaveLength(12);
      expect(changes.filter((c) => c.links !== 0)).toEqual([]);
      expect(total).toBe(0);
    });
  }

  /**
   * Counts the links without one of the lasting objects, and checks that it was there to leave out
   * of each compile: the startup's, and the plane's.
   */
  const linksWithout = async (page: Page, primer: string) => {
    await countLinks(page);
    await leaveOut(page, primer);
    const s = await project("G52", undefined, NO_CONNECTOR);
    const found = await linksOf(page, s, section);
    const left = await page.evaluate(() => (window as unknown as Counts).__leftOut);
    expect(left).toBe(section ? 2 : 1);
    return found;
  };

  // The test above can fail: without any one of these, it does.
  for (const { primer, first, planes } of PRIMERS) {
    if (!planes.includes(plane)) continue;
    test(`without the ${primer}, "${first}" links a shader program (section plane ${plane})`, async ({
      page,
    }) => {
      test.setTimeout(90_000);
      const { changes } = await linksWithout(page, primer);
      expect(changes.find((c) => c.what === first)?.links).toBeGreaterThan(0);
    });
  }

  // The exceptions: without one of these, the test above shouldn't fail. If leaving one out links a
  // program after all, its own test here fails.
  for (const { primer, like, planes } of SHARED) {
    if (!planes.includes(plane)) continue;
    test(`without the ${primer}, nothing links a shader program, as it shares its own with ${like} (section plane ${plane})`, async ({
      page,
    }) => {
      test.setTimeout(90_000);
      const { changes, total } = await linksWithout(page, primer);
      expect(changes.filter((c) => c.links !== 0)).toEqual([]);
      expect(total).toBe(0);
    });
  }
}

const TOOLS = [
  "move",
  "rotate",
  "draw",
  "connect",
  "place",
  "pattern",
  "measure",
  "frame",
] as const;

/** What a tool says and has done: the hint by the pointer, its snap, and what is picked. */
const toolState = (page: Page) =>
  page.evaluate(() => {
    const t = window.__alukit?.tool();
    return {
      hint: t?.hint,
      snap: t?.snap,
      start: t?.start,
      stage: t?.stage,
      gesture: window.__alukit?.gesture()?.kind,
      hovered: window.__alukit?.hovered(),
      selection: window.__alukit?.selection(),
    };
  });

/**
 * Opens a project on a new page, and checks that no tool has anything yet. It has to be a new one:
 * the app takes the token out of its address, so going to the same one again only changes what is
 * after its #, which keeps the page and all its tools have.
 */
async function openFresh(page: Page, s: Served): Promise<void> {
  await openTab(page, s);
  expect(await page.evaluate(() => window.__alukit?.tool())).toEqual({
    name: "select",
    anchor: "c",
    roll: 0,
  });
  expect(await toolState(page)).toEqual({ selection: [] });
}

test("each tool says and does the same through a bracket as with it hidden, or with none", async ({
  context,
}) => {
  test.setTimeout(180_000);
  const errors: string[][] = [];
  const sent: Sent[][] = [];
  // Draw does nothing without a bar.
  const bar = { defaults: { bar: { item: "test-bc:Q40" } } };
  const bracket = await project("G52", undefined, bar);
  const none = await project("G52", undefined, { ...bar, ...NO_CONNECTOR });
  // From the right, all of the post that is behind the bracket is a press away. Draw starts only at
  // a snap, and a line has to be within 7 pixels to give one. So Draw's point is 2 mm from the line
  // down the middle of the post's face. The other tools' is 8 mm from the nearest line.
  const through = async (s: Served, on: boolean) => {
    const page = await context.newPage();
    errors.push(pageErrors(page));
    sent.push(sentBy(page));
    await openFresh(page, s);
    await showConnectors(page, on);
    await look(page, "Right");
    const out: Record<string, Awaited<ReturnType<typeof toolState>>[]> = {};
    for (const tool of TOOLS) {
      await page.getByTestId(`tool-${tool}`).click();
      await expect(page.getByTestId(`tool-${tool}`)).toHaveAttribute("aria-pressed", "true");
      if (tool === "draw") {
        // Its bar comes after the model.
        await expect(page.getByTestId("palette-bar")).toHaveAttribute("data-id", "test-bc:Q40");
      }
      const at = await point(page, [140, tool === "draw" ? 2 : 12, 70]);
      const says = await toolState(page);
      await page.mouse.click(at[0], at[1]);
      await painted(page);
      out[tool] = [says, await toolState(page)];
      for (let i = 0; i < 4; i++) await page.keyboard.press("Escape");
      await page.getByTestId("tool-select").click();
      await selectNone(page);
    }
    await page.close();
    return out;
  };
  const shown = await through(bracket, true);
  expect(await through(bracket, false)).toEqual(shown);
  expect(await through(none, true)).toEqual(shown);

  // They are about the post, not all silent.
  expect(shown.move?.[0]?.hint).toContain("moves b2 · base point: ");
  expect(shown.move?.[1]).toMatchObject({ gesture: "move", selection: ["b2"] });
  expect(shown.rotate?.[0]?.hint).toContain("selects b2, to turn it");
  expect(shown.rotate?.[1]).toMatchObject({ selection: ["b2"] });
  expect(shown.draw?.[0]).toMatchObject({ snap: "b2 +x face at 70" });
  expect(shown.draw?.[1]).toMatchObject({ start: "b2 +x face at 70" });
  expect(shown.connect?.[0]?.hint).toContain("b2");
  for (const states of Object.values(shown)) {
    for (const { hint, selection } of states) {
      expect(hint ?? "").not.toContain("c1");
      expect(selection).not.toContain("c1");
    }
  }
  expect(sent.flat()).toEqual([]);
  expect(errors.flat()).toEqual([]);
});

test("Move's label comes with the pointer at rest, and says what its press takes", async ({
  page,
}) => {
  const s = await project("G52");
  const sent = sentBy(page);
  await openTab(page, s);
  await look(page, "Front");
  const hint = page.getByTestId("tool-hint");
  // Right after a resting hover label, with no move of the pointer.
  await hover(page, [20, -20, 300]);
  await expect(page.getByTestId("hover-label")).toContainText("b2");
  await page.keyboard.press("d");
  await expect(hint).toContainText("moves b2 · base point: ");
  await expect(page.getByTestId("hover-label")).toHaveCount(0);
  await point(page, [400, 0, 300]);
  await expect(hint).toContainText("nothing here to move");
  // In the bracket, with nothing behind it: no tool takes a connector.
  await point(page, [90, -19, 70]);
  await expect(hint).toContainText("nothing here to move");

  await page.getByTestId("tool-select").click();
  await selectByIds(page, ["b1"]);
  await page.keyboard.press("d");
  const at = await point(page, [20, -20, 300]);
  await expect(hint).toContainText("moves b2, not the selection");
  await page.mouse.click(at[0], at[1]);
  await expect.poll(() => selected(page)).toEqual(["b2"]);
  await expect.poll(() => page.evaluate(() => window.__alukit?.gesture()?.kind)).toBe("move");
  await page.keyboard.press("Escape");
  expect(sent).toEqual([]);
});

test("Move's label passes over what is hidden or cut away, and names the snap it is on", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const s = await project("G52");
  const sent = sentBy(page);
  await openTab(page, s);
  await look(page, "Front");
  const post: V3 = [20, -20, 300];
  const says = async (p: V3) => {
    await page.getByTestId("tool-move").click();
    await point(page, p);
    const { hint, snap } = await toolState(page);
    await page.getByTestId("tool-select").click();
    return { hint, snap };
  };
  expect((await says(post)).hint).toContain("moves b2 · ");

  await selectByIds(page, ["b2"]);
  await page.locator("body").press("h");
  await expect.poll(() => hidden(page)).toEqual(["b2"]);
  expect((await says(post)).hint).toContain("nothing here to move");
  await page.locator("body").press("Alt+h");
  await expect.poll(() => hidden(page)).toEqual([]);

  await page.getByTestId("section").click();
  await expect(page.getByTestId("section-tools")).toBeVisible();
  const clipped = () => page.evaluate((p) => window.__alukit?.clipped(p), post);
  if (!(await clipped())) await page.getByTestId("section-flip").click();
  await expect.poll(clipped).toBe(true);
  expect((await says(post)).hint).toContain("nothing here to move");
  await page.getByTestId("section").click();
  await expect(page.getByTestId("section-tools")).toHaveCount(0);

  await selectByIds(page, ["b1"]);
  const end = await says([600, 0, 0]);
  expect(end.snap).toBe("end b1.b");
  expect(end.hint).toContain("moves b1 · base point: end b1.b · ");
  expect(sent).toEqual([]);
});

/**
 * Drags the camera from an empty part of the view to the page's corner, and lets go there, where
 * the view isn't told that the button came up. Then it looks from the front again.
 */
async function dragOff(page: Page): Promise<void> {
  const position = () => page.evaluate(() => window.__alukit?.camera()?.position);
  const before = await position();
  await point(page, [400, 0, 300]);
  await page.mouse.down();
  await page.mouse.move(0, 0, { steps: 12 });
  await page.mouse.up();
  await atRest(page);
  expect(await position()).not.toEqual(before);
  await look(page, "Front");
}

test("after a camera drag that ends off the view, what the pointer is on hovers", async ({
  page,
}) => {
  const s = await project("G52");
  await openTab(page, s);
  await look(page, "Front");
  const label = page.getByTestId("hover-label");
  await point(page, [20, -20, 300]);
  await expect(label).toContainText("b2");
  await dragOff(page);
  await expect(label).toHaveCount(0);
  await point(page, [20, -20, 300]);
  await expect(label).toContainText("b2");
  expect(await hovered(page)).toEqual(["b2"]);
});

test("after a camera drag that ends off the view, a tool shows its preview", async ({ page }) => {
  const s = await project("G52");
  await openTab(page, s);
  await look(page, "Front");
  // The view sends Connect a move only while it thinks no button is down. Move and Rotate can also
  // get one through their drags, which don't depend on that.
  const tool = page.getByTestId("tool-connect");
  await tool.click();
  await expect(tool).toHaveAttribute("aria-pressed", "true");
  const hint = page.getByTestId("tool-hint");
  await point(page, [20, -20, 300]);
  await expect(hint).toContainText("bar b2");
  await dragOff(page);
  await expect(tool).toHaveAttribute("aria-pressed", "true");
  expect((await toolState(page)).hint).toBeUndefined();
  await point(page, [20, -20, 300]);
  await expect(hint).toContainText("bar b2");
});

test("a press on the view let go just off it, within a click's 4 pixels, clicks nothing", async ({
  page,
}) => {
  const s = await project("G52");
  await openTab(page, s);
  await look(page, "Front");
  await selectByIds(page, ["b2"]);
  expect(await selected(page)).toEqual(["b2"]);
  // Halfway down the view's left side: pressed 2 pixels inside it, let go 2 pixels outside.
  const view = await viewBox(page);
  const y = view.y + view.height / 2;
  const [press, release]: [P2, P2] = [
    [view.x + 2, y],
    [view.x - 2, y],
  ];
  expect(await onView(page, press)).toBe(true);
  expect(await onView(page, release)).toBe(false);
  await page.mouse.move(...press);
  await page.mouse.down();
  await page.mouse.move(...release);
  await page.mouse.up();
  await painted(page);
  expect(await selected(page)).toEqual(["b2"]);
});

test("an armed end pick says and tints what its click takes, with brackets shown, hidden or absent", async ({
  context,
}) => {
  test.setTimeout(90_000);
  const sent: Sent[][] = [];
  const bracket = await project("G52", T);
  const none = await project("G52", T, NO_CONNECTOR);
  const picking = async (s: Served, on: boolean) => {
    const page = await context.newPage();
    sent.push(sentBy(page));
    await openFresh(page, s);
    const note = page.getByTestId("end-pick-note");
    await showConnectors(page, on);
    await setJoints(page, "all");
    await look(page, "Front");
    await selectByIds(page, ["b2"]);
    await page.getByTestId("end-plane-a").selectOption("face");
    await page.getByTestId("end-pick-a").click();
    await expect(note).toContainText("click the face b2.a stops at");
    const out: Record<string, { hint?: string | undefined; hovered?: readonly string[] }> = {};
    const points: Record<string, V3> = {
      rail: [450, -20, 0],
      // The marker is drawn over the rail: a pick doesn't take it.
      marker: [300, -20, 0],
      // Its own bar, which it can't stop at.
      refused: [300, -20, 300],
      bracket: [370, -19, 70],
      nothing: [500, 0, 300],
    };
    for (const [where, p] of Object.entries(points)) {
      await point(page, p);
      const { hint, hovered: tinted } = await toolState(page);
      out[where] = { hint, ...(tinted ? { hovered: tinted } : {}) };
    }
    const cursor = () => page.locator(".viewport canvas").evaluate((c) => c.style.cursor);
    expect(await cursor()).toBe("crosshair");
    // Esc takes the pick back, and what it said and tinted with it.
    await page.keyboard.press("Escape");
    await expect(note).toHaveCount(0);
    expect((await toolState(page)).hint).toBeUndefined();
    await page.close();
    return out;
  };
  const shown = await picking(bracket, true);
  expect(await picking(bracket, false)).toEqual(shown);
  expect(await picking(none, true)).toEqual(shown);

  const takes = /^click: b2\.a stops at b1's face .* · Esc cancels$/;
  expect(shown.rail?.hint).toMatch(takes);
  expect(shown.rail?.hovered).toEqual(["b1"]);
  expect(shown.marker?.hint).toMatch(takes);
  expect(shown.marker?.hovered).toEqual(["b1"]);
  expect(shown.refused?.hint).toContain(" · click the face b2.a stops at · Esc cancels");
  expect(shown.refused?.hint).not.toMatch(/^click: /);
  expect(shown.refused?.hovered).toBeUndefined();
  for (const where of ["bracket", "nothing"]) {
    expect(shown[where]?.hint).toContain("a click here cancels the pick · ");
    expect(shown[where]?.hovered).toBeUndefined();
  }
  expect(sent.flat()).toEqual([]);
});

test("a face picked in the view frees the end and its chosen side in one step, and Undo restores both", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const s = await project("G52", CHOSEN);
  const sent = sentBy(page);
  await openTab(page, s);
  const doc = await docOf(s.dir);
  await look(page, "Front");
  await selectByIds(page, ["b2"]);
  await page.getByTestId("end-plane-a").selectOption("face");
  await page.getByTestId("end-pick-a").click();
  const at = await point(page, [450, -20, 0]);
  const hint = (await toolState(page)).hint ?? "";
  const face = /stops at b1's face (\S+)/.exec(hint)?.[1];
  expect(face, hint).toBeDefined();
  await page.mouse.click(at[0], at[1]);
  await waitDrawn(page, 1);
  // What the label said, and the joint it was the only end of went with its side.
  const after = (await docOf(s.dir)) as { bars: Record<string, { ends?: unknown }> };
  expect(after.bars.b2?.ends).toMatchObject({ a: { plane: { face: { bar: "b1", face } } } });
  expect(await jointsOf(s.dir)).toEqual({});
  expect(await drawn(page)).toEqual([]);
  expect(sent).toMatchObject([{ baseRev: 0, strict: true }]);

  await page.getByTestId("undo").click();
  await waitDrawn(page, 2);
  expect(await docOf(s.dir)).toEqual(doc);
  expect(await drawn(page)).toMatchObject([{ origin: [280, 0, 20], ...CERTAIN }]);
});

/** Points on the canvas itself, as near its sides and corners as what is over it leaves. */
async function canvasEdges(page: Page): Promise<P2[]> {
  return page.evaluate(() => {
    const canvas = document.querySelector('[data-testid="viewport"] canvas') as HTMLElement;
    const box = canvas.getBoundingClientRect();
    const out: [number, number][] = [];
    for (const fx of [0, 0.5, 1]) {
      for (const fy of [0, 0.5, 1]) {
        // From the side toward the middle, the first point that nothing covers.
        for (let t = 0; t < 1; t += 0.01) {
          const x = box.left + 2 + (fx + (0.5 - fx) * t) * (box.width - 4);
          const y = box.top + 2 + (fy + (0.5 - fy) * t) * (box.height - 4);
          if (document.elementFromPoint(x, y) !== canvas) continue;
          out.push([x, y]);
          break;
        }
      }
    }
    return out;
  });
}

for (const { what, label } of [
  { what: "a tool's hint", label: "tool-hint" },
  { what: "a bracket's hover label", label: "hover-label" },
]) {
  test(`${what} stays in the view and off the pointer, at every side and corner`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const s = await project("G52");
    await openTab(page, s);
    if (label === "hover-label") {
      // The bracket alone, so near that its front is all there is under the pointer.
      await look(page, "Front");
      await selectByIds(page, ["b1", "b2"]);
      await page.locator("body").press("h");
      await expect.poll(() => hidden(page)).toEqual(["b1", "b2"]);
      await fitView(page);
      const view = await page.getByTestId("viewport").boundingBox();
      if (!view) throw new Error("no view");
      const spans = async () => {
        const [a, b] = [await screen(page, [41, -19, 21]), await screen(page, [139, -19, 119])];
        return Math.min(
          view.x - a[0],
          b[0] - (view.x + view.width),
          view.y - b[1],
          a[1] - (view.y + view.height),
        );
      };
      await point(page, [90, -19, 70]);
      for (let now = await spans(); now < 0; now = await spans()) {
        await page.mouse.wheel(0, -200);
        await expect.poll(spans).toBeGreaterThan(now);
        await atRest(page);
      }
    } else {
      await page.getByTestId("tool-move").click();
    }
    const points = await canvasEdges(page);
    expect(points).toHaveLength(9);
    for (const [x, y] of points) {
      await page.mouse.move(x, y);
      await painted(page);
      const at = `at ${Math.round(x)}, ${Math.round(y)}`;
      await expect(page.getByTestId(label), at).toBeVisible();
      const box = await page.getByTestId(label).boundingBox();
      const view = await page.getByTestId("viewport").boundingBox();
      if (!box || !view) throw new Error(`no label ${at}`);
      expect(box.x, at).toBeGreaterThanOrEqual(view.x - 0.5);
      expect(box.y, at).toBeGreaterThanOrEqual(view.y - 0.5);
      expect(box.x + box.width, at).toBeLessThanOrEqual(view.x + view.width + 0.5);
      expect(box.y + box.height, at).toBeLessThanOrEqual(view.y + view.height + 0.5);
      const covers = x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height;
      expect(covers, `the label covers the pointer ${at}`).toBe(false);
    }
  });
}

test("Fit and the section plane's range leave connectors out, but for a selected or lone one", async ({
  page,
}) => {
  test.setTimeout(90_000);
  // A rail that ends between the bracket's last hole and its tip, which is then past every bar.
  const short = { bars: { b1: { b: [135, 0, 0] } } };
  const s = await project("G52", undefined, short);
  const none = await project("G52", undefined, mergePatch(short, NO_CONNECTOR) as object);
  const range = async () => {
    await page.getByTestId("section").click();
    const slider = page.getByTestId("section-at");
    await expect(slider).toBeVisible();
    const of = [await slider.getAttribute("min"), await slider.getAttribute("max")];
    await page.getByTestId("section").click();
    await expect(slider).toHaveCount(0);
    return of;
  };
  await openTab(page, none);
  await look(page, "Front");
  const bare = { whole: await fitView(page), range: await range() };

  await openTab(page, s);
  await look(page, "Front");
  expect(await drawn(page)).toMatchObject([{ origin: [40, 0, 20], ...CERTAIN }]);
  expect({ whole: await fitView(page), range: await range() }).toEqual(bare);
  await showConnectors(page, false);
  expect({ whole: await fitView(page), range: await range() }).toEqual(bare);

  // Its connection selected: its bracket while it is shown, else the whole model.
  const onBracket = async () => {
    const { target } = await fitView(page);
    const inside = (i: number, lo: number, hi: number) => {
      expect(target[i]).toBeGreaterThanOrEqual(lo);
      expect(target[i]).toBeLessThanOrEqual(hi);
    };
    inside(0, 85, 95);
    inside(1, -5, 5);
    inside(2, 65, 75);
  };
  await selectByIds(page, ["c1"]);
  expect(await fitView(page)).toEqual(bare.whole);
  await showConnectors(page, true);
  await onBracket();

  // Every bar hidden, and nothing selected: the same.
  await selectByIds(page, ["b1", "b2"]);
  await page.locator("body").press("h");
  await expect.poll(() => hidden(page)).toEqual(["b1", "b2"]);
  await onBracket();
  await showConnectors(page, false);
  expect((await fitView(page)).target).toEqual(bare.whole.target);
});

test("freeing one end of a joint keeps the other end's chosen side", async ({ page }) => {
  test.setTimeout(60_000);
  const s = await project("G56", TWO_ENDS);
  await openTab(page, s);
  // The two meet, so neither is drawn.
  expect(await drawn(page)).toEqual([]);
  const doc = await docOf(s.dir);
  await selectByIds(page, ["b2"]);
  await page.getByTestId("end-detach-a").click();
  await waitDrawn(page, 1);
  expect((await jointsOf(s.dir)).c1).toMatchObject({
    ends: ["b3.a"],
    connector_sides: { "b3.a": ["-x"] },
  });
  expect((await jointsOf(s.dir)).c1?.connector_sides).toEqual({ "b3.a": ["-x"] });
  expect(await drawn(page)).toMatchObject([{ id: "c1.k1", origin: [380, 0, 20], ...CERTAIN }]);
  await page.getByTestId("undo").click();
  await waitDrawn(page, 2);
  expect(await docOf(s.dir)).toEqual(doc);
});

test("deleting a post removes its chosen side from a joint it shares, and no other", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const s = await project("G56", TWO_ENDS);
  await openTab(page, s);
  const doc = await docOf(s.dir);
  await selectByIds(page, ["b2"]);
  await page.keyboard.press("Delete");
  // The joint changes too, so it asks.
  await page.getByTestId("delete-dialog").getByTestId("delete-confirm").click();
  await waitDrawn(page, 1);
  const { c1 } = await jointsOf(s.dir);
  expect(c1?.ends).toEqual(["b3.a"]);
  expect(c1?.connector_sides).toEqual({ "b3.a": ["-x"] });
  expect(await drawn(page)).toMatchObject([{ id: "c1.k1", origin: [380, 0, 20], ...CERTAIN }]);
  await page.getByTestId("undo").click();
  await waitDrawn(page, 2);
  expect(await docOf(s.dir)).toEqual(doc);
});

test("the corner tool's Apply drops the side of an end it frees, and it doesn't come back", async ({
  page,
}) => {
  test.setTimeout(90_000);
  // A true corner, joined with the rail through, and its bracket's side chosen.
  const s = await project(
    "G52",
    undefined,
    {
      defaults: { butt: { connector: "test-bc:B100" } },
      bars: { b2: { a: [0, 0, 0], b: [0, 0, 520] } },
      connections: { c1: null },
    },
    async (dir) => {
      await step(dir, [{ cmd: "autoConnect", args: { at: [0, 0, 0], prefer: "x" } }]);
      await step(dir, [setJoint("c1", { connector_sides: { "b2.a": ["+x"] } })]);
    },
  );
  await openTab(page, s);
  expect(await recordsOf(s.dir)).toMatchObject([{ end: "b2.a", by: "chosen" }]);
  const at = await screen(page, [0, 0, 0]);
  await page.mouse.click(at[0], at[1]);
  await expect(page.getByTestId("properties")).toHaveAttribute("data-corner", "0,0,0");

  // The other bar through, then this one again.
  const other = page
    .locator('[data-testid="arrangement"][data-kind="butt"]')
    .filter({ hasNotText: "(now)" });
  for (const [n, through, end] of [
    [1, "b2", "b1.a"],
    [2, "b1", "b2.a"],
  ] as const) {
    await expect(other).toHaveCount(1);
    await other.click();
    await page.getByTestId("arrangement-apply").click();
    await waitDrawn(page, n);
    const joints = Object.values(await jointsOf(s.dir));
    expect(joints).toMatchObject([{ through, ends: [end] }]);
    expect(await text(s.dir)).not.toContain("connector_sides");
    expect(await recordsOf(s.dir)).toMatchObject([{ end, status: "placed", by: "fit" }]);
    expect(await scenePlaces(page)).toEqual(await placesOf(s.dir));
  }
});

test("Clear with the keyboard is one step, and leaves the focus by its end, not on another Clear", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const s = await project("G52", CHOSEN);
  const sent = sentBy(page);
  await openTab(page, s);
  await selectByIds(page, ["c1"]);
  const clear = page.getByTestId("clear-b2.a-0");
  await expect(clear).toHaveAccessibleName(`Clear the side at b2.a: ${MINUS_X}`);
  await tabTo(page, "clear-b2.a-0");
  await page.keyboard.press("Enter");
  await waitDrawn(page, 1);
  await expect(page.getByTestId("connectors-b2.a")).toBeFocused();
  await expect(clear).toHaveCount(0);
  expect(sent).toMatchObject([
    { commands: [setJoint("c1", { connector_sides: null })], baseRev: 0, strict: true },
  ]);
  expect((await jointsOf(s.dir)).c1?.connector_sides).toBeUndefined();
  expect(await drawn(page)).toMatchObject([{ origin: [320, 0, 20], ...GUESS }]);

  // A choice, then AluKit's again: the focus stays on the list, though it is off meanwhile. (The
  // second isn't typed: a list takes letters typed soon after others as one word.)
  const choose = page.getByTestId("choose-b2.a-0");
  await choose.focus();
  await page.keyboard.type("-");
  await waitDrawn(page, 2);
  await expect(choose).toBeFocused();
  await expect(choose).toBeEnabled();
  await choose.selectOption("");
  await waitDrawn(page, 3);
  await expect(choose).toBeFocused();
  await expect(choose).toHaveValue("");
  expect((await jointsOf(s.dir)).c1?.connector_sides).toBeUndefined();
});

/**
 * Edits that would each lose the other side, +x, that another writer saves first. A choice is
 * AluKit's here: the only other place is the other writer's, which would hide what was lost.
 */
const RACED: { what: string; on: string; edit: (page: Page) => Promise<unknown> }[] = [
  { what: "Clear", on: "c1", edit: (page) => page.getByTestId("clear-b2.a-0").click() },
  {
    what: "AluKit's choice of a side",
    on: "c1",
    edit: (page) => page.getByTestId("choose-b2.a-0").selectOption(""),
  },
  { what: "Free", on: "b2", edit: (page) => page.getByTestId("end-detach-a").click() },
  {
    what: "a face to stop at, from its list",
    on: "b2",
    edit: async (page) => {
      await page.getByTestId("end-plane-a").selectOption("face");
      await page.getByTestId("end-face-a").selectOption({ index: 1 });
    },
  },
  {
    what: "a face to stop at, picked in the view",
    on: "b2",
    edit: async (page) => {
      await page.getByTestId("end-plane-a").selectOption("face");
      await page.getByTestId("end-pick-a").click();
      const at = await point(page, [450, -20, 0]);
      await page.mouse.click(at[0], at[1]);
    },
  },
  {
    what: "an end to be flush with, from its list",
    on: "b2",
    edit: async (page) => {
      await page.getByTestId("end-plane-a").selectOption("end");
      await page.getByTestId("end-flush-a").selectOption("b3.a");
    },
  },
  {
    what: "an end to be flush with, picked in the view",
    on: "b2",
    edit: async (page) => {
      await page.getByTestId("end-plane-a").selectOption("end");
      await page.getByTestId("end-pick-a").click();
      const at = await point(page, [500, -20, 120]);
      await expect(page.getByTestId("tool-hint")).toContainText("click: b2.a ");
      await page.mouse.click(at[0], at[1]);
    },
  },
];
/** A post off the rail, whose lower end, at z 100, another post's can be flush with. */
const FLUSH = { bars: { b3: { item: "test-bc:Q40", a: [500, 0, 100], b: [500, 0, 520] } } };

for (const { what, on, edit } of RACED) {
  test(`${what}: refused when another step comes first, whose side is kept`, async ({ page }) => {
    test.setTimeout(60_000);
    const s = await project("G52", CHOSEN, FLUSH);
    await openTab(page, s);
    await look(page, "Front");
    await selectByIds(page, [on]);
    // The CLI's step comes after the page sends its own, and before the server gets it.
    let raced = 0;
    await page.route("**/api/commands", async (route) => {
      const body = route.request().postDataJSON() as Sent;
      if (!body.dryRun && raced++ === 0) {
        expect(body).toMatchObject({ baseRev: 0, strict: true });
        await step(s.dir, [setJoint("c1", { connector_sides: { "b2.a": ["+x"] } })]);
      }
      await route.continue();
    });
    const answered = page.waitForResponse((r) => {
      const request = r.request();
      return r.url().endsWith("/api/commands") && !(request.postDataJSON() as Sent).dryRun;
    });
    await edit(page);
    await answered;
    expect(raced).toBe(1);
    await waitDrawn(page, 1);
    await expect(page.getByText(STALE).first()).toBeVisible();
    expect(await rev(page)).toBe(1);
    expect((await jointsOf(s.dir)).c1).toMatchObject({
      ends: ["b2.a"],
      connector_sides: { "b2.a": ["+x"] },
    });
    const after = (await docOf(s.dir)) as { bars: Record<string, { ends?: unknown }> };
    expect(after.bars.b2?.ends).toBeUndefined();
    expect(await drawn(page)).toMatchObject([{ origin: [320, 0, 20], ...CERTAIN }]);
  });
}

test("another writer's edit never leaves the focus on another side's Clear", async ({ page }) => {
  test.setTimeout(60_000);
  const sides = [
    { face: "+x", across_mm: 20 },
    { face: "-x", across_mm: 20 },
  ];
  const s = await project("G54", ACROSS, {
    bars: { b2: { a: [300, 0, 0], b: [300, 0, 640] } },
    connections: { c1: { qty: 2, connector_sides: { "b2.a": sides } } },
  });
  await openTab(page, s);
  await selectByIds(page, ["c1"]);
  const save = (to: object[]) => step(s.dir, [setJoint("c1", { connector_sides: { "b2.a": to } })]);
  const focused = () =>
    page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? "");

  // Moved: the focus goes with its side, whose button is another place's now. A button names its
  // side as its row does, in world words (call 172).
  const minusX = "world −X face of b2 (−x)";
  await page.getByTestId("clear-b2.a-1").focus();
  expect(await focused()).toContain(`side 2 of 2 at b2.a: ${minusX}`);
  await save([...sides].reverse());
  await waitDrawn(page, 1);
  await expect.poll(focused).toContain(`side 1 of 2 at b2.a: ${minusX}`);
  // Removed: it goes to the end's connectors, and never to the side that is left.
  await save(sides.slice(0, 1));
  await waitDrawn(page, 2);
  await expect(page.getByTestId("connectors-b2.a")).toBeFocused();
});

test("one button clears every side saved for a missing bar, and what it blocked goes through", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const s = await project("G52", undefined, {
    connections: { c1: { connector_sides: { "b9.a": ["+x", "-x"], "b10.a": ["+x"] } } },
  });
  const sent = sentBy(page);
  await page.setViewportSize({ width: 1000, height: 700 });
  await openTab(page, s);
  const blocked = await cli([
    "do",
    s.dir,
    JSON.stringify([setJoint("c1", { connector: "test-bc:B38" })]),
  ]);
  expect(blocked.code).not.toBe(0);
  await selectByIds(page, ["c1"]);
  // Each side is still listed, with no Clear of its own: that would be refused for the others.
  for (const at of ["b9.a-0", "b9.a-1", "b10.a-0"]) {
    await expect(page.getByTestId(`side-${at}`)).toBeVisible();
    await expect(page.getByTestId(`clear-${at}`)).toHaveCount(0);
  }
  const clear = page.getByTestId("clear-missing");
  await expect(clear).toHaveAccessibleName("Clear 3 sides saved for b9.a and b10.a");
  await expect(clear).toHaveAccessibleDescription(
    "b9 and b10 don't exist. Changes to c1 are refused while these sides are saved.",
  );
  expect(await tooWide(page, "sides-missing")).toEqual([]);
  await tabTo(page, "clear-missing");
  await page.keyboard.press("Enter");
  await waitDrawn(page, 1);
  expect(sent).toMatchObject([
    { commands: [setJoint("c1", { connector_sides: null })], baseRev: 0, strict: true },
  ]);
  await expect(clear).toHaveCount(0);
  await expect(page.getByTestId("connectors-b2.a")).toBeFocused();
  expect((await jointsOf(s.dir)).c1?.connector_sides).toBeUndefined();
  await step(s.dir, [setJoint("c1", { connector: "test-bc:B38" })]);
  await waitDrawn(page, 2);
  expect(await drawn(page)).toMatchObject([{ item: "test-bc:B38", ...CERTAIN }]);
});

// Where the focus should go in five more cases. Only a browser can say whether it does, as only it
// takes the focus from what is turned off or taken away.

test("Ctrl+Z on the line that says no sides are saved puts the focus on the end it brings back", async ({
  page,
}) => {
  const s = await project("G52", undefined, {
    connections: { c1: { connector: null, connector_sides: { "b2.a": ["+x"] } } },
  });
  await openTab(page, s);
  await selectByIds(page, ["c1"]);
  await tabTo(page, "clear-b2.a-0");
  await page.keyboard.press("Enter");
  await waitDrawn(page, 1);
  const line = page.getByText("No sides are saved now.");
  await expect(line).toBeFocused();

  await page.keyboard.press("ControlOrMeta+z");
  await waitDrawn(page, 2);
  await expect(line).toHaveCount(0);
  await painted(page);
  await expect(page.getByTestId("connectors-b2.a")).toBeFocused();
});

test("a revision that takes away a missing bar's end, with the focus on it, puts it on one that is left", async ({
  page,
}) => {
  const s = await project("G52", undefined, {
    connections: { c1: { connector_sides: { "b9.a": ["+x"] } } },
  });
  const byHand = (sides: object | undefined) =>
    editJson(join(s.dir, "alukit.json"), (doc) => {
      doc.connections.c1.connector_sides = sides;
    });
  await openTab(page, s);
  await selectByIds(page, ["c1"]);
  await tabTo(page, "clear-missing");
  // The button clears something else now, so it is a new one, and the focus goes to the end.
  await byHand({ "b9.a": ["+x", "-x"] });
  await waitDrawn(page, 1);
  const end = page.getByTestId("connectors-b9.a");
  await expect(end).toBeFocused();

  await byHand(undefined);
  await waitDrawn(page, 2);
  await expect(end).toHaveCount(0);
  await painted(page);
  await expect(page.getByTestId("connectors-b2.a")).toBeFocused();
});

/**
 * Holds what the page sends to `url`, except a preview's dry run. `sent` resolves when the first is
 * sent, and `go` lets it and any later ones reach the server.
 */
async function hold(page: Page, url: string): Promise<{ sent: Promise<void>; go: () => void }> {
  let took = () => {};
  const sent = new Promise<void>((done) => {
    took = done;
  });
  let go = () => {};
  const until = new Promise<void>((done) => {
    go = done;
  });
  await page.route(url, async (route) => {
    if (!(route.request().postDataJSON() as Sent).dryRun) {
      took();
      await until;
    }
    await route.continue();
  });
  return { sent, go };
}

test("Ctrl+Z on a Clear keeps the focus there, though it is off until the undo is answered", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const s = await project("G52", CHOSEN);
  await openTab(page, s);
  // This page made the step, so it undoes it without asking first. The step leaves c1 as it is.
  await selectByIds(page, ["b1"]);
  const field = page.getByTestId("end-extend-b");
  await field.fill("5");
  await field.press("Enter");
  await waitDrawn(page, 1);

  await selectByIds(page, ["c1"]);
  const clear = page.getByTestId("clear-b2.a-0");
  await tabTo(page, "clear-b2.a-0");
  const undo = await hold(page, "**/api/undo");
  await page.keyboard.press("ControlOrMeta+z");
  await undo.sent;
  await expect(clear).toBeDisabled();
  await painted(page);
  undo.go();
  await waitDrawn(page, 2);
  await expect(clear).toBeEnabled();
  await painted(page);
  await expect(clear).toBeFocused();
});

/** The rail's free end, 10 longer, with nothing else: clearing that is refused on an older page. */
const LONGER = { bars: { b1: { ends: { b: { extend_mm: 10 } } } } };

/** An empty part of the inspector's column, where a click leaves the focus on nothing. */
async function emptyPart(page: Page): Promise<P2> {
  const at = await page.evaluate((): [number, number] | undefined => {
    const column = document.querySelector("aside.right") as HTMLElement;
    const box = column.getBoundingClientRect();
    for (let y = box.bottom - 5; y > box.top; y -= 5) {
      for (let x = box.left + 5; x < box.left + column.clientWidth; x += 5) {
        const on = document.elementFromPoint(x, y);
        if (on === column || on?.getAttribute("data-testid") === "properties") return [x, y];
      }
    }
    return undefined;
  });
  if (!at) throw new Error("the inspector's column has no empty part");
  return at;
}

test("a refused clear of an extension leaves the focus where a click put it, and the next key a shortcut", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const s = await project("G52", T, LONGER);
  await openTab(page, s);
  await selectByIds(page, ["b1"]);
  const field = page.getByTestId("end-extend-b");
  await expect(field).toHaveValue("10");
  const edit = await hold(page, "**/api/commands");
  await field.fill("0");
  await field.press("Enter");
  await edit.sent;
  await expect(field).toBeDisabled();
  const at = await emptyPart(page);
  await page.mouse.click(at[0], at[1]);
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  expect(await selected(page)).toEqual(["b1"]);

  // Another writer's step comes first, and is drawn before the edit is refused.
  await step(s.dir, [setJoint("c1", { connector_sides: { "b2.a": ["-x"] } })]);
  await waitDrawn(page, 1);
  edit.go();
  await expect(page.getByTestId("form-errors")).toContainText(STALE);
  await expect(field).toBeEnabled();
  await expect(field).toHaveValue("10");
  await painted(page);
  // Soft, so each is checked whatever the others find. A focused field takes the key as text.
  await expect.soft(field).not.toBeFocused();
  await page.keyboard.press("d");
  await expect.soft(page.getByTestId("tool-move")).toHaveAttribute("aria-pressed", "true");
  await expect.soft(field).toHaveValue("10");
});

test("a refused clear of an extension gives its field the focus back, even if it is still off at first", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const s = await project("G52", undefined, LONGER);
  await openTab(page, s);
  await selectByIds(page, ["b1"]);
  const field = page.getByTestId("end-extend-b");
  await expect(field).toHaveValue("10");
  const edit = await hold(page, "**/api/commands");
  await field.fill("0");
  await field.press("Enter");
  await edit.sent;

  // A hand edit that isn't valid makes the project read-only, so the field stays off.
  const readOnly = () => page.evaluate(() => window.__alukit?.readOnly());
  const good = await text(s.dir);
  await writeFile(join(s.dir, "alukit.json"), "{");
  await expect.poll(readOnly).toBe(true);
  edit.go();
  await expect(page.getByTestId("form-errors")).toContainText("the files are not valid");
  await expect(field).toBeDisabled();
  await expect(field).toHaveValue("10");
  await painted(page);

  await writeFile(join(s.dir, "alukit.json"), good);
  await expect.poll(readOnly).toBe(false);
  await expect(field).toBeEnabled();
  await painted(page);
  await expect(field).toBeFocused();
  expect(await rev(page)).toBe(0);
});

// Where another of the joint's fields names a missing bar too, no edit of one field alone goes
// through, and the app has no control that fixes both: deleting the joint is its way out.
for (const { what, more } of [
  { what: "a hole's face", more: { hole_faces: { "b7.a": "+x" } } },
  { what: "an end", more: { ends: ["b2.a", "b9.a"] } },
]) {
  test(`a joint with ${what} and a side for missing bars can be deleted`, async ({ page }) => {
    const s = await project("G52", undefined, {
      connections: { c1: { connector_sides: { "b9.a": ["+x"] }, ...more } },
    });
    await openTab(page, s);
    await selectByIds(page, ["c1"]);
    await page.keyboard.press("Delete");
    await waitDrawn(page, 1);
    expect(await jointsOf(s.dir)).toEqual({});
    expect(await drawn(page)).toEqual([]);
  });
}

test("on the 1,008-bar lattice with a bracket at every butting end, a Move's preview and its step each answer within 500 ms at the server", {
  tag: TIMING,
}, async ({ page }) => {
  test.setTimeout(300_000);
  const s = await serve("ux/lattice", async (dir) => {
    await editJson(join(dir, "alukit.json"), (doc) => {
      doc.catalogs = ["../../catalogs/test-bc"];
      doc.defaults = {
        bar: { item: "test-bc:Q40" },
        butt: { connector: "test-bc:B38-SHAPE" },
      };
    });
    await step(dir, latticeBatch());
  });
  running.push(s);
  // What is timed has every bar, butt and bracket: an empty model would be fast.
  const joints = Object.values(await jointsOf(s.dir));
  expect(joints).toHaveLength(672);
  expect(joints.filter((j) => j.type !== "butt")).toEqual([]);
  const records = await recordsOf(s.dir);
  expect(records).toHaveLength(1344);
  expect(records.filter((r) => r.status === "placed")).toHaveLength(1344);
  await page.goto(s.appUrl);
  await waitDrawn(page, 0, 120_000);
  const now = await stats(page);
  expect(now?.bars).toBe(1008);
  expect(now?.connectors).toMatchObject({ placed: 1344, assumed: 0, context: 0 });
  const triangles = now?.connectors.triangles ?? 0;
  expect(triangles).toBeGreaterThan(0);
  expect(triangles).toBeLessThanOrEqual(150_000);

  await selectByIds(page, ["b21"]);
  await page.getByTestId("skip-link").focus();
  await page.keyboard.press("Shift+F10");
  const menu = page.getByTestId("context-menu");
  await expect(menu).toHaveAttribute("aria-label", "Actions on b21");
  await menu.locator('[data-action="select-assembly"]').click();
  await expect.poll(async () => (await selected(page)).length).toBe(12);
  const answers: { request: Request; dry: boolean; ms: number }[] = [];
  page.on("requestfinished", (request) => {
    if (request.method() !== "POST" || !request.url().endsWith("/api/commands")) return;
    const dry = (request.postDataJSON() as Sent).dryRun === true;
    answers.push({ request, dry, ms: request.timing().responseEnd });
  });
  await page.keyboard.press("d");
  await expect(page.getByTestId("tool-move")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.type("0, 0, 300");
  await expect
    .poll(() => answers.filter((a) => a.dry).length, { timeout: 30_000 })
    .toBeGreaterThan(0);
  await expect(page.getByTestId("joint-preview")).not.toBeEmpty();
  await page.keyboard.press("Enter");
  await waitDrawn(page, 1, 60_000);
  await expect.poll(() => answers.filter((a) => !a.dry).length).toBe(1);
  expect((await stats(page))?.connectors).toMatchObject({ placed: 1344, assumed: 0 });

  // The total, and how much of it was the wait for the server and how much the transfer. The
  // server doesn't say how its part is split between derive and JSON, so that isn't here.
  const said = [`${triangles} triangles`];
  for (const { request, dry, ms } of answers) {
    const { requestStart, responseStart } = request.timing();
    const { responseBodySize } = await request.sizes();
    said.push(
      `${dry ? "dry run" : "step"} ${ms.toFixed(0)} ms: ` +
        `${(responseStart - requestStart).toFixed(0)} waiting, ` +
        `${(ms - responseStart).toFixed(0)} for ${responseBodySize} bytes`,
    );
  }
  test.info().annotations.push({ type: "server times", description: said.join("; ") });
  for (const { dry, ms } of answers) {
    const what = dry ? "the preview's dry run" : "the step";
    expect(ms, `${what}: ${ms.toFixed(0)} ms`).toBeLessThan(500);
  }
});

/** A box from the page and a box of points on it: whether they overlap. */
function overlaps(
  a: { x: number; y: number; width: number; height: number },
  points: readonly P2[],
): boolean {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return (
    a.x < Math.max(...xs) &&
    a.x + a.width > Math.min(...xs) &&
    a.y < Math.max(...ys) &&
    a.y + a.height > Math.min(...ys)
  );
}

test("a long hover stays clear of the bracket it names, and wraps at about 45 characters", async ({
  page,
}) => {
  const s = await project("G52", T);
  await openTab(page, s);
  await look(page, "Front");
  expect(await drawn(page)).toMatchObject([{ id: "c1.k1", origin: [320, 0, 20], ...GUESS }]);
  // AluKit's guess from the front: x 320 to 420, z 20 to 120.
  const bracket = await screens(page, [
    [320, -19, 20],
    [420, -19, 20],
    [320, -19, 120],
    [420, -19, 120],
  ]);
  await hover(page, [370, -19, 70]);
  const label = page.getByTestId("hover-label");
  await expect(label).toContainText("choose it in the inspector");
  const box = await label.boundingBox();
  const view = await page.getByTestId("viewport").boundingBox();
  if (!box || !view) throw new Error("no label or no view");
  const at = JSON.stringify({ label: box, bracket });
  const soft = expect.configure({ soft: true });
  soft(overlaps(box, bracket), `the label is over the bracket: ${at}`).toBe(false);
  soft(box.x, at).toBeGreaterThanOrEqual(view.x - 0.5);
  soft(box.y, at).toBeGreaterThanOrEqual(view.y - 0.5);
  soft(box.x + box.width, at).toBeLessThanOrEqual(view.x + view.width + 0.5);
  soft(box.y + box.height, at).toBeLessThanOrEqual(view.y + view.height + 0.5);
  // 45 characters as CSS counts them (`ch`, a zero's width), its padding and its border.
  const most = await label.evaluate((el) => {
    const css = getComputedStyle(el);
    const pen = document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;
    pen.font = `${css.fontSize} ${css.fontFamily}`;
    const sides = ["paddingLeft", "paddingRight", "borderLeftWidth", "borderRightWidth"] as const;
    const edges = sides.reduce((n, k) => n + parseFloat(css[k]), 0);
    return pen.measureText("0".repeat(45)).width + edges;
  });
  soft(box.width, `${box.width} px wide, at most ${most}`).toBeLessThanOrEqual(most + 0.5);
});

/** The corners of a box in the world, from its lowest corner to its highest. */
const cornersOf = ([x0, y0, z0]: V3, [x1, y1, z1]: V3): V3[] =>
  [x0, x1].flatMap((x) => [y0, y1].flatMap((y) => [z0, z1].map((z): V3 => [x, y, z])));

// The designer's re-check (finding 1's residual): the label kept off the bracket, but not off the
// bars its words name. G52's post mid-span with a bar along Y through each place's box, 50 above
// the rail and 200 long: b4 through +x's (x 350 to 390), b5 through -x's (210 to 250). From the
// front each is seen end on. The hover names both ("its box reaches b4 at … and b5 at …") and the
// post, b2, whose joint is at the rail's top. The second re-check found it still over b5 and the
// post with the pointer by the bracket's left side, where the label lay by the view's left edge.
const HOVERED: V3[] = [
  [370, -19, 70],
  [330, -19, 30],
  [330, -19, 110],
];
for (const on of HOVERED) {
  test(`a hover at ${on.join(", ")} keeps clear of the bars it names near the joint, as of the bracket`, async ({
    page,
  }) => {
    await hoverClearOfNamed(page, on);
  });
}

async function hoverClearOfNamed(page: Page, on: V3): Promise<void> {
  const through = (x: number) => ({ item: "test-bc:Q40", a: [x, -100, 70], b: [x, 100, 70] });
  const s = await project("G52", T, { bars: { b4: through(370), b5: through(230) } });
  await openTab(page, s);
  await look(page, "Front");
  expect(await drawn(page)).toMatchObject([{ id: "c1.k1", origin: [320, 0, 20], ...GUESS }]);
  const named = {
    bracket: await screens(page, cornersOf([320, -19, 20], [420, 19, 120])),
    b4: await screens(page, cornersOf([350, -100, 50], [390, 100, 90])),
    b5: await screens(page, cornersOf([210, -100, 50], [250, 100, 90])),
    // The post near the joint (design call 178): from the rail's top to the bracket's own size,
    // its diagonal of about 146 mm, above the bracket's top.
    b2: await screens(page, cornersOf([280, -20, 20], [320, 20, 266])),
  };
  await hover(page, on);
  const label = page.getByTestId("hover-label");
  await expect(label).toContainText("its box reaches b4 at");
  const box = await label.boundingBox();
  const view = await page.getByTestId("viewport").boundingBox();
  if (!box || !view) throw new Error("no label or no view");
  const at = JSON.stringify({ label: box, ...named });
  test.info().annotations.push({ type: "placed", description: at });
  const soft = expect.configure({ soft: true });
  for (const [what, points] of Object.entries(named)) {
    soft(overlaps(box, points), `the label is over ${what}: ${at}`).toBe(false);
  }
  soft(box.x, at).toBeGreaterThanOrEqual(view.x - 0.5);
  soft(box.y, at).toBeGreaterThanOrEqual(view.y - 0.5);
  soft(box.x + box.width, at).toBeLessThanOrEqual(view.x + view.width + 0.5);
  soft(box.y + box.height, at).toBeLessThanOrEqual(view.y + view.height + 0.5);
}

test("Fit on a pin's connection frames its joint: the pin, the post's end and the rail there", async ({
  page,
}) => {
  const s = await project("G55");
  await openTab(page, s);
  await selectByIds(page, ["c1"]);
  await fitView(page);
  // c1's pin at x 300 and y 0, its neck up to the post's end at z 20; the post's end face round
  // it, x 280 to 320; and the rail's section under it, y and z -20 to 20.
  const points: V3[] = [
    [300, 0, 17],
    ...[-20, 20].flatMap((y): V3[] => [
      [280, y, 20],
      [320, y, 20],
      [300, y, -20],
      [300, y, 20],
    ]),
  ];
  const seen = await page.evaluate(
    (ps) => ps.map((p) => window.__alukit?.screen(p) ?? null),
    points as V3[],
  );
  const view = await page.getByTestId("viewport").boundingBox();
  if (!view) throw new Error("no view");
  const soft = expect.configure({ soft: true });
  seen.forEach((p, i) => {
    const what = `(${points[i]?.join(", ")}) at ${JSON.stringify(p)}, view ${JSON.stringify(view)}`;
    soft(p, `${what}: in front of the camera`).not.toBeNull();
    if (!p) return;
    soft(p[0] >= view.x && p[0] <= view.x + view.width, `${what}: in the view`).toBe(true);
    soft(p[1] >= view.y && p[1] <= view.y + view.height, `${what}: in the view`).toBe(true);
  });
});

test("a click on a bracket brings its line and its side's list into the inspector's view", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const s = await project("G52", T);
  await openTab(page, s);
  // The sheets open, as the review had them: the inspector is shorter then.
  const sheets = page.getByTestId("sheets-toggle");
  if ((await sheets.getAttribute("aria-expanded")) !== "true") await sheets.click();
  await expect(sheets).toHaveAttribute("aria-expanded", "true");
  await look(page, "Front");
  const at = await hover(page, [370, -19, 70]);
  await page.mouse.click(at[0], at[1]);
  await expect.poll(() => selected(page)).toEqual(["c1"]);
  await expect(page.getByTestId("connector-c1.k1")).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId("choose-b2.a-0")).toBeInViewport({ ratio: 1 });
});

/**
 * What has scrolled from a side's list up to the page, but for the inspector's own scroller, and
 * where the list is in that scroller: whether all of it is in what the scroller shows.
 */
const afterScroll = (page: Page, testid: string) =>
  page.getByTestId(testid).evaluate((list) => {
    // The nearest ancestor that scrolls up and down: the inspector's column, or, where the columns
    // stack (under 800 px), the work area that holds them.
    let scroller = list.parentElement as HTMLElement;
    while (!["auto", "scroll"].includes(getComputedStyle(scroller).overflowY)) {
      scroller = scroller.parentElement as HTMLElement;
    }
    const others: string[] = [];
    for (let el = list.parentElement; el; el = el.parentElement) {
      if (el === scroller) continue;
      if (el.scrollLeft !== 0 || el.scrollTop !== 0) {
        others.push(`${el.localName}.${el.className} at (${el.scrollLeft}, ${el.scrollTop})`);
      }
    }
    const view = scroller.getBoundingClientRect();
    const top = view.top + scroller.clientTop;
    const box = list.getBoundingClientRect();
    const inView = box.top >= top - 0.5 && box.bottom <= top + scroller.clientHeight + 0.5;
    return {
      others,
      inView,
      list: [box.left, box.top, box.right, box.bottom],
      view: [top, top + scroller.clientHeight],
      window: innerWidth,
    };
  });

// The re-check of the designer review (4a, 4b). The columns keep their least widths, so at these
// sizes the app is wider than the window and clips it. The click's scroll moved every scrolling
// ancestor, the app too, so the page slid sideways under its header; and it brought the line in
// last, which pushed the side's list out of a short inspector. Only the inspector scrolls now,
// its list last.
for (const { what, width, height } of [
  { what: "a phone's width", width: 390, height: 844 },
  // 200 % zoom lays a 1280 × 800 window out in 640 × 400 CSS pixels.
  { what: "200 % zoom", width: 640, height: 400 },
]) {
  test(`at ${what}, a click on a bracket scrolls the inspector alone, its side's list last`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const s = await project("G52", T);
    await openTab(page, s);
    // The view is turned while all of the page is in the window: the gizmo is past its edge later.
    await look(page, "Front");
    await page.setViewportSize({ width, height });
    await page.keyboard.press("f");
    await atRest(page);
    const app = page.locator(".app");
    expect(await app.evaluate((el) => [el.scrollLeft, el.scrollTop])).toEqual([0, 0]);
    const header = await page.locator("header.topbar").boundingBox();
    const at = await hover(page, [370, -19, 70]);
    expect(at[0], `the bracket at (${at.join(", ")}), in a ${width} px window`).toBeLessThan(width);
    await page.mouse.click(at[0], at[1]);
    await expect.poll(() => selected(page)).toEqual(["c1"]);
    await expect(page.getByTestId("choose-b2.a-0")).toBeVisible();
    // The list ends in what the inspector shows, then nothing else has scrolled, nor does later.
    await expect.poll(async () => (await afterScroll(page, "choose-b2.a-0")).inView).toBe(true);
    await painted(page);
    const after = await afterScroll(page, "choose-b2.a-0");
    test.info().annotations.push({ type: "after the click", description: JSON.stringify(after) });
    expect(after.others).toEqual([]);
    expect(after.inView, JSON.stringify(after)).toBe(true);
    expect(await page.locator("header.topbar").boundingBox()).toEqual(header);
  });
}

test("a hover asks for no choice while the project can't be changed, as the side's list is off", async ({
  page,
}) => {
  const s = await project("G52", T);
  await openTab(page, s);
  await look(page, "Front");
  await hover(page, [370, -19, 70]);
  const label = page.getByTestId("hover-label");
  await expect(label).toContainText(`+X or ${M}X fits; choose it in the inspector`);
  // A hand edit that isn't valid makes the project read-only.
  const readOnly = () => page.evaluate(() => window.__alukit?.readOnly());
  const good = await text(s.dir);
  await writeFile(join(s.dir, "alukit.json"), "{");
  await expect.poll(readOnly).toBe(true);
  await expect(label).toContainText(`+X or ${M}X fits`);
  await expect(label).not.toContainText("choose it");
  await selectByIds(page, ["c1"]);
  await expect(page.getByTestId("choose-b2.a-0")).toBeDisabled();
  await writeFile(join(s.dir, "alukit.json"), good);
  await expect.poll(readOnly).toBe(false);
});

// The designer review's finding 7: with the text twice as large, the side's list stayed at 13.3 px
// in the browser's own font, and its words broke mid-word in the narrow value column.
test("the inspector's lists are in its text, and grow with it as the rest of it does", async ({
  page,
}) => {
  const s = await project("G52", T);
  await openTab(page, s);
  await selectByIds(page, ["c1"]);
  await expect(page.getByTestId("choose-b2.a-0")).toBeVisible();
  // Every list in the joint's inspector, each measured alike: five on the post mid-span (its
  // through bar, its connector, the side, the through bar's end and the hole).
  const lists = page.getByTestId("properties").locator("select.insp-select");
  const looks = () =>
    lists.evaluateAll((els) =>
      els.map((el) => {
        const css = getComputedStyle(el);
        const { width, height } = el.getBoundingClientRect();
        const id = el.getAttribute("data-testid");
        return { id, size: Number.parseFloat(css.fontSize), family: css.fontFamily, width, height };
      }),
    );
  const bodyFont = () =>
    page.evaluate(() => {
      const css = getComputedStyle(document.body);
      return { size: Number.parseFloat(css.fontSize), family: css.fontFamily };
    });
  const at1 = await looks();
  test.info().annotations.push({ type: "the lists at 1×", description: JSON.stringify(at1) });
  expect(at1.map((l) => l.id)).toContain("choose-b2.a-0");
  expect(at1.length).toBeGreaterThan(1);
  // At 1× each is in the inspector's text, as its fields and buttons are, and as tall as it was.
  const body = await bodyFont();
  for (const l of at1) {
    expect(l, JSON.stringify(at1)).toMatchObject({ ...body, height: 24 });
  }
  // Every text size token doubled on the page's root, as the review enlarged the text.
  await page.evaluate(() => {
    const root = document.documentElement;
    const css = getComputedStyle(root);
    for (const t of ["display", "title", "figure", "body", "small", "tiny", "mono"]) {
      const name = `--fs-${t}`;
      root.style.setProperty(name, `${Number.parseFloat(css.getPropertyValue(name)) * 2}px`);
    }
  });
  expect((await bodyFont()).size).toBe(body.size * 2);
  const at2 = await looks();
  test.info().annotations.push({ type: "the lists at 2×", description: JSON.stringify(at2) });
  expect(at2.map((l) => l.size)).toEqual(at1.map((l) => l.size * 2));
});
