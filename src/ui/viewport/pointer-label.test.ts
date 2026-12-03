import { signal } from "@preact/signals";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EDGE_GAP_PX, type PageBox } from "../../viewer/labels.ts";
import { hidden, selection } from "../focus.ts";
import { model } from "../store.ts";
import { SMALL } from "../testing.ts";
import {
  checkPointer,
  labelWidth,
  POINTER_GAP_PX,
  type Point,
  PointerLabel,
  pointerLabelAt,
  type Size,
  trackPointer,
  watchBox,
} from "./pointer-label.ts";
import { sectionPlane, showConnectors, viewPointer } from "./viewer.ts";

/**
 * Where a label by the pointer goes (the hover label, a tool's hint): inside the 3D view, clear
 * of the pointer, and measured only when its size can have changed. And when what a press would
 * do is worked out for one: at most once a frame, and never while it can't be right.
 */

const G = POINTER_GAP_PX;
/** A view that does not start at the page's corner. */
const VIEW: PageBox = { left: 300, top: 80, right: 1100, bottom: 680 };
const SIZE: Size = { w: 200, h: 40 };

const boxAt = (p: Point, s: Size): PageBox => ({
  left: p.x,
  top: p.y,
  right: p.x + s.w,
  bottom: p.y + s.h,
});
const inside = (b: PageBox, v: PageBox) =>
  b.left >= v.left && b.top >= v.top && b.right <= v.right && b.bottom <= v.bottom;
const covers = (b: PageBox, p: Point) =>
  p.x >= b.left && p.x <= b.right && p.y >= b.top && p.y <= b.bottom;

describe("pointerLabelAt", () => {
  const E = EDGE_GAP_PX;

  it("leaves a label that fits where it was, right up to the gap it keeps from the view's edges", () => {
    for (const at of [
      { x: 300, y: 80 },
      { x: 600, y: 300 },
      // It ends exactly that gap from the right and bottom edges.
      { x: 1100 - E - G - SIZE.w, y: 680 - E - G - SIZE.h },
    ]) {
      expect(pointerLabelAt(at, SIZE, VIEW)).toEqual({ x: at.x + G, y: at.y + G });
    }
    // Ending on the edges themselves is within that gap, so it goes across the pointer, as the
    // places it is moved to keep that gap too (`clearOf`).
    const on = { x: 1100 - G - SIZE.w, y: 680 - G - SIZE.h };
    expect(pointerLabelAt(on, SIZE, VIEW)).toEqual({
      x: on.x - G - SIZE.w,
      y: on.y - G - SIZE.h,
    });
  });

  // The designer's second re-check: a label placed within that gap of the view's left edge could
  // be moved nowhere, as every place it was moved to kept the gap and it didn't, so it stayed over
  // a bar its words name. One gap for both now.
  it("can still be moved out of what it keeps clear of when it lies by the view's edge", () => {
    const wide: Size = { w: 390, h: 40 };
    // Neither side fits the gap: before the pointer is 2 px short of it, after it 14 px past.
    // The one moved the less goes in, and stays off the pointer.
    const at = { x: 300 + G + wide.w + 2, y: 300 };
    expect.soft(pointerLabelAt(at, wide, VIEW)).toEqual({ x: 300 + E, y: 300 + G });
    // The bracket under the pointer, and a bar's end under the label: up is the shortest way out.
    const named: PageBox = { left: 700, top: 250, right: 780, bottom: 350 };
    const end: PageBox = { left: 560, top: 300, right: 620, bottom: 380 };
    expect.soft(pointerLabelAt(at, wide, VIEW, [named], [end])).toEqual({
      x: 300 + E,
      y: 300 - E - wide.h,
    });
  });

  const right = { x: 1090, y: 300 };
  const bottom = { x: 600, y: 670 };
  const cases: [string, Point, Point][] = [
    ["the right edge: to its left", right, { x: 1090 - G - 200, y: 300 + G }],
    ["the bottom edge: above it", bottom, { x: 600 + G, y: 670 - G - 40 }],
    ["the left edge: to its right", { x: 301, y: 300 }, { x: 301 + G, y: 300 + G }],
    ["the top edge: below it", { x: 600, y: 81 }, { x: 600 + G, y: 81 + G }],
    ["the top left corner", { x: 301, y: 81 }, { x: 301 + G, y: 81 + G }],
    ["the top right corner", { x: 1099, y: 81 }, { x: 1099 - G - 200, y: 81 + G }],
    ["the bottom left corner", { x: 301, y: 679 }, { x: 301 + G, y: 679 - G - 40 }],
    ["the bottom right corner", { x: 1099, y: 679 }, { x: 1099 - G - 200, y: 679 - G - 40 }],
  ];
  it.each(cases)("moves across the pointer at %s", (_, at, want) => {
    expect(pointerLabelAt(at, SIZE, VIEW)).toEqual(want);
  });

  it("is inside the view and clear of the pointer wherever one of the four places fits", () => {
    for (const size of [SIZE, { w: 390, h: 280 }, { w: 60, h: 300 }]) {
      for (let x = VIEW.left; x <= VIEW.right; x += 7) {
        for (let y = VIEW.top; y <= VIEW.bottom; y += 7) {
          const at = { x, y };
          const four = [x + G, x - G - size.w].flatMap((l) =>
            [y + G, y - G - size.h].map((t) => boxAt({ x: l, y: t }, size)),
          );
          const got = boxAt(pointerLabelAt(at, size, VIEW), size);
          expect(inside(got, VIEW), `${x},${y}`).toBe(true);
          if (four.some((b) => inside(b, VIEW))) {
            expect(covers(got, at), `${x},${y}`).toBe(false);
          }
        }
      }
    }
  });

  it("only goes over the pointer in a view too small for all four places", () => {
    const narrow: PageBox = { left: 10, top: 10, right: 230, bottom: 600 };
    // Too narrow beside the pointer: moved inside, and still below or above it.
    const low = pointerLabelAt({ x: 120, y: 300 }, SIZE, narrow);
    expect(inside(boxAt(low, SIZE), narrow)).toBe(true);
    expect(low.y).toBe(300 + G);
    const high = pointerLabelAt({ x: 120, y: 590 }, SIZE, narrow);
    expect(inside(boxAt(high, SIZE), narrow)).toBe(true);
    expect(covers(boxAt(high, SIZE), { x: 120, y: 590 })).toBe(false);
    // Too short above and below it: moved inside, and still beside it.
    const short: PageBox = { left: 10, top: 10, right: 800, bottom: 70 };
    const side = pointerLabelAt({ x: 790, y: 40 }, SIZE, short);
    expect(inside(boxAt(side, SIZE), short)).toBe(true);
    expect(covers(boxAt(side, SIZE), { x: 790, y: 40 })).toBe(false);
    // Too small both ways: inside all the same.
    const tiny: PageBox = { left: 10, top: 10, right: 230, bottom: 70 };
    expect(inside(boxAt(pointerLabelAt({ x: 120, y: 40 }, SIZE, tiny), SIZE), tiny)).toBe(true);
  });

  it("shows the first line of a label taller than the view, and the start of one wider", () => {
    const big = { w: 2000, h: 900 };
    const got = pointerLabelAt({ x: 700, y: 600 }, big, VIEW);
    expect(got.y).toBeGreaterThanOrEqual(VIEW.top);
    expect(got.y).toBeLessThan(VIEW.top + 8);
    expect(got.x).toBeGreaterThanOrEqual(VIEW.left);
    expect(got.x).toBeLessThan(VIEW.left + 8);
  });

  it("keeps clear of what it names, whose box holds the pointer, the shortest way out", () => {
    // The pointer in the middle of a bracket 120 wide and 100 high: right of it and below, the
    // label would be over the bracket.
    const at = { x: 600, y: 300 };
    const named: PageBox = { left: 540, top: 250, right: 660, bottom: 350 };
    const got = pointerLabelAt(at, SIZE, VIEW, [named]);
    const box = boxAt(got, SIZE);
    expect(inside(box, VIEW)).toBe(true);
    expect(covers(box, at)).toBe(false);
    const clear =
      box.right <= named.left ||
      box.left >= named.right ||
      box.bottom <= named.top ||
      box.top >= named.bottom;
    expect(clear).toBe(true);
    // Down by 40 is shorter than right by 50, up by 108 or left by 278.
    expect(got).toEqual({ x: 600 + G, y: 350 + EDGE_GAP_PX });
  });

  // The designer's re-check (finding 1's residual): the hover label kept off the bracket but not
  // off the bars its words name, beside it.
  it("keeps clear of what else it names where it can, and of what it names first where not", () => {
    const at = { x: 600, y: 300 };
    const named: PageBox = { left: 540, top: 250, right: 660, bottom: 350 };
    // A bar's end below the bracket: down by 40 would cover it, so right by 50 is the way out.
    const below: PageBox = { left: 560, top: 360, right: 640, bottom: 420 };
    expect(pointerLabelAt(at, SIZE, VIEW, [named], [below])).toEqual({
      x: 660 + EDGE_GAP_PX,
      y: 300 + G,
    });
    // Where no move keeps clear of them all, it keeps clear of what it names first, as before.
    const everywhere: PageBox = { left: 290, top: 70, right: 1110, bottom: 690 };
    expect(pointerLabelAt(at, SIZE, VIEW, [named], [everywhere])).toEqual({
      x: 600 + G,
      y: 350 + EDGE_GAP_PX,
    });
  });

  it("stays by the pointer where no place clear of what it names is in the view", () => {
    const all: PageBox = { left: 290, top: 70, right: 1110, bottom: 690 };
    expect(pointerLabelAt({ x: 600, y: 300 }, SIZE, VIEW, [all])).toEqual({
      x: 600 + G,
      y: 300 + G,
    });
  });

  it("comes back into the view when a drag takes the pointer out of it", () => {
    for (const at of [
      { x: 100, y: 300 },
      { x: 1400, y: 300 },
      { x: 600, y: 10 },
      { x: 600, y: 900 },
    ]) {
      expect(inside(boxAt(pointerLabelAt(at, SIZE, VIEW), SIZE), VIEW)).toBe(true);
    }
  });
});

describe("labelWidth", () => {
  it("is what the view holds, and never nothing", () => {
    expect(labelWidth(VIEW)).toBeGreaterThan(780);
    expect(labelWidth(VIEW)).toBeLessThanOrEqual(800);
    expect(labelWidth({ ...VIEW, right: VIEW.left + 3 })).toBeGreaterThan(0);
  });
});

describe("PointerLabel", () => {
  /** A page that counts what is measured: each count makes the browser lay out. */
  function pageOf() {
    const now: { view: PageBox | undefined; size: Size } = { view: VIEW, size: SIZE };
    const page = {
      now,
      sizes: 0,
      views: 0,
      limits: [] as number[],
      puts: [] as Point[],
      size() {
        page.sizes += 1;
        return page.now.size;
      },
      view() {
        page.views += 1;
        return page.now.view;
      },
      limit(width: number) {
        page.limits.push(width);
      },
      put(at: Point) {
        page.puts.push(at);
      },
    };
    return page;
  }

  it("keeps clear of what the page names, asked again as that moves, measuring nothing", () => {
    let named: PageBox = { left: 540, top: 250, right: 660, bottom: 350 };
    const asked: PageBox[] = [];
    const page = Object.assign(pageOf(), {
      avoid(view: PageBox) {
        asked.push(view);
        return [named];
      },
    });
    const label = new PointerLabel(page);
    label.show("B100 · side assumed", { x: 600, y: 300 });
    expect(page.puts.at(-1)).toEqual({ x: 600 + G, y: 350 + EDGE_GAP_PX });
    expect(asked).toEqual([VIEW]);
    // The camera moved it away, above the label's place by the pointer.
    named = { left: 540, top: 250, right: 700, bottom: 300 };
    label.avoidChanged();
    expect(page.puts.at(-1)).toEqual({ x: 600 + G, y: 300 + G });
    expect(asked).toEqual([VIEW, VIEW]);
    expect([page.sizes, page.views]).toEqual([1, 1]);
  });

  it("measures nothing as the pointer moves", () => {
    const page = pageOf();
    const label = new PointerLabel(page);
    label.show("moves b2", { x: 600, y: 300 });
    expect([page.sizes, page.views]).toEqual([1, 1]);
    for (let i = 0; i < 200; i++) label.show("moves b2", { x: 600 + i, y: 300 });
    expect([page.sizes, page.views]).toEqual([1, 1]);
    expect(page.limits).toEqual([labelWidth(VIEW)]);
    expect(page.puts.at(-1)).toEqual({ x: 799 + G, y: 300 + G });
  });

  it("measures once for new words, and places it by its new size at once", () => {
    const page = pageOf();
    const label = new PointerLabel(page);
    label.show("moves b2", { x: 800, y: 300 });
    page.now.size = { w: 400, h: 40 };
    label.show("moves the selection (3)", { x: 800, y: 300 });
    expect([page.sizes, page.views]).toEqual([2, 1]);
    expect(page.puts.at(-1)).toEqual({ x: 800 - G - 400, y: 300 + G });
  });

  it("limits its width before it measures it", () => {
    const page = pageOf();
    const order: string[] = [];
    new PointerLabel({
      size: () => {
        order.push("size");
        return SIZE;
      },
      view: page.view,
      limit: () => order.push("limit"),
      put: () => order.push("put"),
    }).show("x", { x: 400, y: 100 });
    expect(order).toEqual(["limit", "size", "put"]);
  });

  it("follows the view: its new box, and a new size only when the view's size changed", () => {
    const page = pageOf();
    const label = new PointerLabel(page);
    label.show("moves b2", { x: 1000, y: 300 });
    // The same box again: nothing to do.
    label.viewChanged({ ...VIEW });
    expect([page.sizes, page.puts.length]).toEqual([1, 1]);
    // Moved by 200 px, the same size: the label fits to the pointer's right now.
    label.viewChanged({ ...VIEW, left: 500, right: 1300 });
    expect(page.sizes).toBe(1);
    expect(page.puts.at(-1)).toEqual({ x: 1000 + G, y: 300 + G });
    // Narrower: a new limit, so it may wrap, so it is measured.
    const narrow = { ...VIEW, left: 500, right: 1050 };
    page.now.size = { w: 150, h: 80 };
    label.viewChanged(narrow);
    expect(page.sizes).toBe(2);
    expect(page.limits).toEqual([labelWidth(VIEW), labelWidth(narrow)]);
    expect(page.puts.at(-1)).toEqual({ x: 1000 - G - 150, y: 300 + G });
    // The box was told each time: the page was asked for it once, at the start.
    expect(page.views).toBe(1);
  });

  it("takes a size told to it (a font or zoom change) without measuring", () => {
    const page = pageOf();
    const label = new PointerLabel(page);
    label.show("moves b2", { x: 800, y: 300 });
    label.sizeChanged({ w: 320, h: 60 });
    expect([page.sizes, page.views]).toEqual([1, 1]);
    expect(page.puts.at(-1)).toEqual({ x: 800 - G - 320, y: 300 + G });
    const puts = page.puts.length;
    label.sizeChanged({ w: 320, h: 60 });
    expect(page.puts.length).toBe(puts);
  });

  it("starts by the pointer where there is no view to keep it in", () => {
    const page = pageOf();
    page.now.view = undefined;
    new PointerLabel(page).show("x", { x: 5, y: 6 });
    expect(page.puts).toEqual([{ x: 5 + G, y: 6 + G }]);
  });
});

/** The page's animation frames, stood in for, so that a test says when one comes. */
function stubFrames() {
  const asked = new Map<number, () => void>();
  let n = 0;
  vi.stubGlobal("requestAnimationFrame", (cb: () => void) => {
    asked.set(++n, cb);
    return n;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    asked.delete(id);
  });
  return {
    asked,
    next() {
      const now = [...asked.values()];
      asked.clear();
      for (const cb of now) cb();
    },
  };
}

const pointerAt = (clientX: number, clientY: number, buttons = 0) => ({
  clientX,
  clientY,
  buttons,
  shiftKey: false,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
});

describe("trackPointer", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    viewPointer.value = undefined;
  });
  const fire = (on: EventTarget, type: string, e: object = {}) =>
    on.dispatchEvent(Object.assign(new Event(type), e));
  /** The page, as far as what is at a point of it: the canvas, but left of x 0. */
  const page = (canvas: EventTarget, elsewhere = new EventTarget()) =>
    vi.stubGlobal("document", {
      elementFromPoint: (x: number) => (x < 0 ? elsewhere : canvas),
    });

  it("holds the pointer while it is on the canvas, and whether a button is down", () => {
    const canvas = new EventTarget();
    page(canvas);
    const off = trackPointer(canvas);
    expect(viewPointer.value).toBeUndefined();
    fire(canvas, "pointermove", pointerAt(10, 20));
    expect(viewPointer.value).toMatchObject({ e: { clientX: 10, clientY: 20 }, pressed: false });
    fire(canvas, "pointerdown", pointerAt(10, 20, 1));
    expect(viewPointer.value?.pressed).toBe(true);
    fire(canvas, "pointermove", pointerAt(40, 50, 1));
    expect(viewPointer.value).toMatchObject({ e: { clientX: 40 }, pressed: true });
    // One of two buttons came up: the other is still down.
    fire(canvas, "pointerup", pointerAt(40, 50, 2));
    expect(viewPointer.value?.pressed).toBe(true);
    fire(canvas, "pointerup", pointerAt(40, 50));
    expect(viewPointer.value?.pressed).toBe(false);
    for (const gone of ["pointerleave", "pointercancel"]) {
      fire(canvas, "pointermove", pointerAt(10, 20));
      fire(canvas, gone, pointerAt(-5, 20));
      expect(viewPointer.value, gone).toBeUndefined();
    }
    fire(canvas, "pointermove", pointerAt(10, 20));
    off();
    expect(viewPointer.value).toBeUndefined();
    fire(canvas, "pointermove", pointerAt(10, 20));
    expect(viewPointer.value).toBeUndefined();
  });

  it("forgets the pointer when a press is let go off the canvas, which holds it till then", () => {
    // The view holds the pointer from a left press, so the release comes to the canvas wherever it
    // is let go. What the page has at that point says whether the pointer is on the canvas.
    const canvas = new EventTarget();
    page(canvas);
    const off = trackPointer(canvas);
    fire(canvas, "pointerdown", pointerAt(2, 20, 1));
    fire(canvas, "pointermove", pointerAt(-3, 20, 1));
    fire(canvas, "pointerup", pointerAt(-3, 20));
    expect(viewPointer.value).toBeUndefined();
    // Let go on it, the pointer is held as before.
    fire(canvas, "pointerdown", pointerAt(2, 20, 1));
    fire(canvas, "pointerup", pointerAt(3, 20));
    expect(viewPointer.value).toMatchObject({ e: { clientX: 3 }, pressed: false });
    off();
  });

  it("knows of a press before the view acts on it", () => {
    // Node's EventTarget calls listeners in the order they were added. A browser calls an
    // element's capturing ones first, as this does.
    const all: { type: string; cb: (e: unknown) => void; capture: boolean }[] = [];
    const canvas = {
      addEventListener(type: string, cb: (e: unknown) => void, capture = false) {
        all.push({ type, cb, capture });
      },
      removeEventListener() {},
    };
    const seen: unknown[] = [];
    canvas.addEventListener("pointerdown", () => seen.push(viewPointer.value?.pressed));
    const off = trackPointer(canvas as unknown as EventTarget);
    const now = all.filter((x) => x.type === "pointerdown");
    for (const capture of [true, false]) {
      for (const x of now) if (x.capture === capture) x.cb(pointerAt(1, 2, 1));
    }
    expect(seen).toEqual([true]);
    off();
  });
});

describe("checkPointer", () => {
  const on = signal(false);
  let frames: ReturnType<typeof stubFrames>;
  let renders: Set<() => void>;
  let camera = 0;
  let calls: string[];
  let off: () => void;
  beforeEach(() => {
    frames = stubFrames();
    renders = new Set();
    camera = 0;
    calls = [];
    on.value = false;
    off = checkPointer(
      {
        ray: (x, y) => ({ o: [x + camera, y, 0], d: [0, 0, 1] }),
        onRender(cb) {
          renders.add(cb);
          return () => renders.delete(cb);
        },
      },
      {
        on: () => on.value,
        check: (e) => calls.push(`check ${e.clientX}`),
        clear: () => calls.push("clear"),
      },
    );
  });
  afterEach(() => {
    off();
    vi.unstubAllGlobals();
    viewPointer.value = undefined;
    selection.value = new Set();
    hidden.value = new Set();
    sectionPlane.value = undefined;
    showConnectors.value = true;
    model.value = undefined;
  });
  const point = (x: number, pressed = false) => {
    viewPointer.value = { e: pointerAt(x, 0), pressed };
  };
  const taken = () => calls.splice(0);
  const render = () => {
    for (const cb of renders) cb();
  };

  it("checks once a frame, at the pointer's last place", () => {
    on.value = true;
    for (let x = 0; x < 200; x++) point(x);
    expect(taken()).toEqual([]);
    expect(frames.asked.size).toBe(1);
    frames.next();
    expect(taken()).toEqual(["check 199"]);
    // Nothing has changed: no frame is asked for.
    expect(frames.asked.size).toBe(0);
  });

  it("checks where the pointer already is once it is wanted, and stops when it isn't", () => {
    point(5);
    expect(frames.asked.size).toBe(0);
    on.value = true;
    frames.next();
    expect(taken()).toEqual(["check 5"]);
    on.value = false;
    expect(taken()).toEqual(["clear"]);
    point(6);
    expect(frames.asked.size).toBe(0);
    expect(renders.size).toBe(0);
  });

  it("checks nothing while the pointer is away, and says nothing then", () => {
    on.value = true;
    point(5);
    frames.next();
    point(6);
    viewPointer.value = undefined;
    expect(taken()).toEqual(["check 5", "clear"]);
    selection.value = new Set(["b1"]);
    camera = 9;
    render();
    expect(frames.asked.size).toBe(0);
    expect(taken()).toEqual([]);
    point(7);
    frames.next();
    expect(taken()).toEqual(["check 7"]);
  });

  it("checks nothing while a button is down: a camera move then takes the words away", () => {
    on.value = true;
    point(5);
    frames.next();
    // Moved, and back, then pressed before the next frame, which it no longer needs.
    point(6);
    point(5);
    point(5, true);
    expect(frames.asked.size).toBe(0);
    render();
    expect(taken()).toEqual(["check 5"]);
    camera = 9;
    render();
    expect(taken()).toEqual(["clear"]);
    hidden.value = new Set(["b1"]);
    expect(frames.asked.size).toBe(0);
    point(8);
    frames.next();
    expect(taken()).toEqual(["check 8"]);
    // A drag leaves what was said behind, so that goes too; nothing is checked on the way.
    point(8, true);
    for (let x = 9; x < 50; x++) point(x, true);
    render();
    expect([frames.asked.size, ...taken()]).toEqual([0, "clear"]);
  });

  const changes: [string, () => void][] = [
    ["the selection", () => (selection.value = new Set(["b1"]))],
    ["what is hidden", () => (hidden.value = new Set(["b1"]))],
    ["the section plane", () => (sectionPlane.value = { axis: "x", at_mm: 5, flip: false })],
    ["Show connectors", () => (showConnectors.value = false)],
    ["the model", () => (model.value = SMALL)],
  ];
  it.each(changes)("takes the words away at once for %s, and checks again", (_, change) => {
    on.value = true;
    point(5);
    frames.next();
    taken();
    change();
    expect(taken()).toEqual(["clear"]);
    frames.next();
    expect(taken()).toEqual(["check 5"]);
  });

  it("checks again when the camera moves, and not for a frame that moves nothing", () => {
    on.value = true;
    point(5);
    frames.next();
    taken();
    render();
    expect(frames.asked.size).toBe(0);
    camera = 3;
    render();
    render();
    expect(frames.asked.size).toBe(1);
    frames.next();
    expect(taken()).toEqual(["check 5"]);
    render();
    expect(frames.asked.size).toBe(0);
  });

  it("lets go of everything", () => {
    on.value = true;
    point(5);
    frames.next();
    point(6);
    off();
    expect(taken()).toEqual(["check 5", "clear"]);
    expect([frames.asked.size, renders.size]).toEqual([0, 0]);
    selection.value = new Set(["b2"]);
    point(7);
    expect([frames.asked.size, ...taken()]).toEqual([0]);
  });
});

describe("watchBox", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** The page's observers and listeners, stood in for: Node has none, and a test must fire them. */
  function stubPage() {
    interface Meet {
      fire(ratio: number): void;
      margin: string;
    }
    const live = { resize: new Set<() => void>(), meet: new Set<Meet>() };
    const listeners = new Map<string, Set<() => void>>();
    vi.stubGlobal("window", {
      addEventListener: (type: string, cb: () => void) => {
        const all = listeners.get(type) ?? new Set();
        all.add(cb);
        listeners.set(type, all);
      },
      removeEventListener: (type: string, cb: () => void) => {
        listeners.get(type)?.delete(cb);
      },
    });
    vi.stubGlobal(
      "ResizeObserver",
      class {
        private readonly cb: () => void;
        constructor(cb: () => void) {
          this.cb = cb;
        }
        observe() {
          live.resize.add(this.cb);
        }
        disconnect() {
          live.resize.delete(this.cb);
        }
      },
    );
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        private readonly meet: Meet;
        constructor(cb: (e: { intersectionRatio: number }[]) => void, o: { rootMargin: string }) {
          this.meet = {
            fire: (intersectionRatio) => cb([{ intersectionRatio }]),
            margin: o.rootMargin,
          };
        }
        observe() {
          live.meet.add(this.meet);
        }
        disconnect() {
          live.meet.delete(this.meet);
        }
      },
    );
    const fire = (type: string) => {
      for (const cb of [...(listeners.get(type) ?? [])]) cb();
    };
    const count = () =>
      live.resize.size + live.meet.size + [...listeners.values()].reduce((n, s) => n + s.size, 0);
    return { live, fire, count };
  }

  const elementAt = (box: PageBox) => {
    const el = {
      box,
      getBoundingClientRect: () => el.box,
      ownerDocument: { documentElement: { clientWidth: 1400, clientHeight: 900 } },
    };
    return el;
  };

  it("tells of a resize, a scroll and a window's resize that change its box, and no other", () => {
    const { live, fire } = stubPage();
    const changed = vi.fn();
    const el = elementAt(VIEW);
    const stop = watchBox(el as unknown as Element, changed);
    const ways = [
      () => {
        for (const cb of [...live.resize]) cb();
      },
      () => fire("scroll"),
      () => fire("resize"),
    ];
    for (const [i, way] of ways.entries()) {
      way();
      expect(changed).toHaveBeenCalledTimes(i);
      el.box = { ...el.box, right: el.box.right - 10 };
      way();
      expect(changed).toHaveBeenCalledTimes(i + 1);
      expect(changed).toHaveBeenLastCalledWith(el.box);
    }
    // Its place is watched from its last box, once.
    expect([...live.meet].map((x) => x.margin)).toEqual(["-80px -330px -220px -300px"]);
    stop();
  });

  it("tells of a move that changes no size, and watches its new place", () => {
    const { live } = stubPage();
    const changed = vi.fn();
    const el = elementAt(VIEW);
    const stop = watchBox(el as unknown as Element, changed);
    const first = [...live.meet][0];
    expect(first?.margin).toBe("-80px -300px -220px -300px");
    // The first report says only where it is.
    first?.fire(1);
    expect(changed).not.toHaveBeenCalled();
    el.box = { ...VIEW, left: 340, right: 1140 };
    first?.fire(0.95);
    expect(changed).toHaveBeenCalledTimes(1);
    expect([...live.meet].map((x) => x.margin)).toEqual(["-80px -260px -220px -340px"]);
    stop();
  });

  it("lets go of every observer and listener", () => {
    const { live, fire, count } = stubPage();
    const changed = vi.fn();
    const el = elementAt(VIEW);
    const stop = watchBox(el as unknown as Element, changed);
    expect(count()).toBeGreaterThanOrEqual(4);
    const late = [...live.meet];
    stop();
    expect(count()).toBe(0);
    el.box = { ...VIEW, left: 340 };
    fire("scroll");
    for (const x of late) x.fire(0.5);
    expect(changed).not.toHaveBeenCalled();
    expect(count()).toBe(0);
  });
});
