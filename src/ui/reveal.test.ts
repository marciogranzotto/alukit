import { describe, expect, it } from "vitest";
import { nearestShift, revealIn, type Scroller } from "./reveal.ts";

// The re-check of the designer review, 4a and 4b.
describe("bringing elements into a scroller's view, and nothing else", () => {
  it("moves as little as it can, and puts a top that doesn't fit at the top", () => {
    // A view from 100 to 319, the inspector's 219 px at 200 %.
    expect(nearestShift(100, 319, 150, 174)).toBe(0);
    expect(nearestShift(100, 319, 40, 64)).toBe(-60);
    expect(nearestShift(100, 319, 400, 424)).toBe(105);
    // Taller than the view: its top comes first.
    expect(nearestShift(100, 319, 400, 700)).toBe(300);
    expect(nearestShift(100, 319, 0, 400)).toBe(-100);
  });

  /** A scroller on the page at `top`, `height` tall, holding items laid out from its own top. */
  function page(top: number, height: number, items: Record<string, [number, number]>) {
    const s: Scroller = {
      clientTop: 1,
      clientHeight: height,
      scrollTop: 0,
      getBoundingClientRect: () => ({ top }) as DOMRect,
    };
    const el = (name: string) => ({
      getBoundingClientRect: () => {
        const [from, to] = items[name] as [number, number];
        const at = top + s.clientTop - s.scrollTop;
        return { top: at + from, bottom: at + to } as DOMRect;
      },
    });
    return { s, el };
  }

  it("brings each in turn, so the last one is in view at the end", () => {
    // A line 120 tall and its list under it, in a view 219 tall scrolled to its top.
    const { s, el } = page(80, 219, { line: [300, 420], list: [430, 454] });
    revealIn(s, [el("line"), el("list")]);
    const view = (name: string) => {
      const box = el(name).getBoundingClientRect();
      return box.top >= 81 && box.bottom <= 81 + 219;
    };
    expect(view("list")).toBe(true);
    expect(view("line")).toBe(true);
    expect(s.scrollTop).toBe(235);
  });

  it("puts the last one in view where both don't fit", () => {
    const { s, el } = page(80, 219, { line: [300, 500], list: [510, 534] });
    revealIn(s, [el("line"), el("list")]);
    const box = el("list").getBoundingClientRect();
    expect(box.top).toBeGreaterThanOrEqual(81);
    expect(box.bottom).toBeLessThanOrEqual(81 + 219);
    expect(s.scrollTop).toBe(315);
  });

  it("leaves out what isn't there", () => {
    const { s, el } = page(80, 219, { list: [430, 454] });
    revealIn(s, [undefined, null, el("list")]);
    expect(s.scrollTop).toBe(235);
  });
});

describe("revealNearest", () => {
  it("scrolls the nearest vertical scroller and no ancestor above it", async () => {
    const { revealNearest } = await import("./reveal.ts");
    const mk = (overflowY: string, extra: object = {}) => ({
      overflowY,
      scrollTop: 0,
      scrollLeft: 0,
      clientTop: 0,
      clientHeight: 100,
      parentElement: null as unknown,
      getBoundingClientRect: () => ({ top: 0 }),
      ...extra,
    });
    const app = mk("hidden");
    const panel = mk("auto", { parentElement: app });
    const el = { parentElement: panel, getBoundingClientRect: () => ({ top: 300, bottom: 324 }) };
    const was = globalThis.getComputedStyle;
    globalThis.getComputedStyle = ((p: { overflowY: string }) => p) as never;
    try {
      revealNearest(el as never);
    } finally {
      globalThis.getComputedStyle = was;
    }
    expect(panel.scrollTop).toBe(224);
    expect(app.scrollTop).toBe(0);
    expect(app.scrollLeft).toBe(0);
  });

  it("does nothing for a missing element", async () => {
    const { revealNearest } = await import("./reveal.ts");
    expect(() => revealNearest(null)).not.toThrow();
  });
});
