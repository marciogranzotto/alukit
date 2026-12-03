import { effect, untracked } from "@preact/signals";
import { useLayoutEffect, useRef } from "preact/hooks";
import { clearOfFirst, EDGE_GAP_PX, nudgeAlong, type PageBox } from "../../viewer/labels.ts";
import type { ToolPointer, Viewer } from "../../viewer/scene.ts";
import { hidden, selection } from "../focus.ts";
import { model } from "../store.ts";
import { sectionPlane, showConnectors, viewer, viewPointer } from "./viewer.ts";

/**
 * The labels by the pointer (the hover label, a tool's hint).
 *
 * - **Where they go:** inside the 3D view and clear of the pointer. A label's size and the view's
 *   box are kept, and read again only when they can have changed, so a move of the pointer never
 *   makes the browser lay the page out.
 * - **When what a press would do is worked out** (`checkPointer`), for the tools whose label says
 *   it: at most once a frame, and only while the pointer rests or moves over the view.
 */

/** How far a label starts from the pointer, on both axes, CSS pixels. */
export const POINTER_GAP_PX = 14;

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  w: number;
  h: number;
}

/**
 * Where a label starts on one axis: after the pointer, else before it, where that lies inside the
 * view `EDGE_GAP_PX` from its edges; else whichever of the two is moved inside the less
 * (`nudgeAlong`), after the pointer on a tie. The gap is the one every place `clearOf` moves it
 * to keeps: a label that started within it could be moved nowhere (the designer's second
 * re-check). Where one side fits without the gap, it is moved by at most the gap, which is less
 * than `POINTER_GAP_PX`, so it stays off the pointer.
 */
function beside(at: number, size: number, lo: number, hi: number): number {
  const after = at + POINTER_GAP_PX;
  const before = at - POINTER_GAP_PX - size;
  const toAfter = nudgeAlong(after, after + size, lo, hi, EDGE_GAP_PX);
  const toBefore = nudgeAlong(before, before + size, lo, hi, EDGE_GAP_PX);
  if (toAfter === 0) return after;
  if (toBefore === 0) return before;
  return Math.abs(toBefore) < Math.abs(toAfter) ? before + toBefore : after + toAfter;
}

/**
 * Where a label's top left corner goes, on the page: right of the pointer and below it, or
 * across it on each axis where it would come within `EDGE_GAP_PX` of the view's edges. An axis on
 * which neither side fits is moved inside, the side that moves the less (`beside`, `nudgeAlong`,
 * which keeps the start of a label larger than the view), so the label covers the pointer only
 * where none of the four places fits. Then it is moved out of anything in `avoid` that it covers,
 * as the selection's label is (`clearOf`): the hover label keeps off what it names, whose box
 * holds the pointer, so it stays off the pointer too. Where no such move stays in the view, it
 * stays where it was. With `also`, it keeps clear of those as well where one move can, and of
 * `avoid` alone where not (`clearOfFirst`): the hover label and the bars its words name, near the
 * joint (the designer's re-check). Pure.
 */
export function pointerLabelAt(
  at: Point,
  size: Size,
  view: PageBox,
  avoid: readonly PageBox[] = [],
  also: readonly PageBox[] = [],
): Point {
  const p = {
    x: beside(at.x, size.w, view.left, view.right),
    y: beside(at.y, size.h, view.top, view.bottom),
  };
  if (avoid.length === 0 && also.length === 0) return p;
  const box = { left: p.x, top: p.y, right: p.x + size.w, bottom: p.y + size.h };
  const lists = also.length > 0 ? [[...avoid, ...also], avoid] : [avoid];
  const [cx, cy] = clearOfFirst(box, view, lists, EDGE_GAP_PX);
  return { x: p.x + cx, y: p.y + cy };
}

/** The widest a label may be in a view, so its words wrap rather than leave it. */
export function labelWidth(view: PageBox): number {
  return Math.max(view.right - view.left - 2 * EDGE_GAP_PX, 1);
}

/** What a label by the pointer is measured and moved with. */
export interface LabelPage {
  /** The label's size now. The browser may have to lay the page out to say. */
  size(): Size;
  /** The 3D view's box on the page now, if there is a view. */
  view(): PageBox | undefined;
  /** Sets the widest the label may be. */
  limit(width: number): void;
  /** Puts the label's top left corner at a point on the page. */
  put(at: Point): void;
  /**
   * What the label keeps clear of on the page, given the view's box there: asked each time it is
   * placed, so it must lay nothing out to say.
   */
  avoid?(view: PageBox): readonly PageBox[];
  /** What it keeps clear of as well where it can (`pointerLabelAt`'s `also`), asked as `avoid`. */
  also?(view: PageBox): readonly PageBox[];
}

const sameBox = (a: PageBox, b: PageBox) =>
  a.left === b.left && a.top === b.top && a.right === b.right && a.bottom === b.bottom;

/** One label by the pointer while it is shown, with the sizes it was last measured at. */
export class PointerLabel {
  private readonly page: LabelPage;
  private view: PageBox | undefined;
  private size: Size | undefined;
  private text: string | undefined;
  private at: Point | undefined;

  constructor(page: LabelPage) {
    this.page = page;
    this.view = page.view();
    if (this.view) page.limit(labelWidth(this.view));
  }

  /** The words it shows, already in the page, by the pointer: measured only for new words. */
  show(text: string, at: Point): void {
    if (text !== this.text) this.size = undefined;
    this.text = text;
    this.at = at;
    this.place();
  }

  /** The view moved, or changed size: then the label may wrap otherwise, so it is measured. */
  viewChanged(view: PageBox): void {
    const was = this.view;
    if (was && sameBox(was, view)) return;
    this.view = view;
    if (!was || labelWidth(was) !== labelWidth(view)) {
      this.page.limit(labelWidth(view));
      this.size = undefined;
    }
    this.place();
  }

  /** The label's size changed, as with a font or a zoom, and the browser says what it is now. */
  sizeChanged(size: Size): void {
    if (this.size?.w === size.w && this.size.h === size.h) return;
    this.size = size;
    this.place();
  }

  /** What it keeps clear of may have moved (the camera did): it is placed again, measuring nothing. */
  avoidChanged(): void {
    this.place();
  }

  private place(): void {
    const { at, view } = this;
    if (!at) return;
    if (!view) {
      this.page.put({ x: at.x + POINTER_GAP_PX, y: at.y + POINTER_GAP_PX });
      return;
    }
    this.size ??= this.page.size();
    this.page.put(
      pointerLabelAt(at, this.size, view, this.page.avoid?.(view), this.page.also?.(view)),
    );
  }
}

const boxOf = (el: Element): PageBox => {
  const { left, top, right, bottom } = el.getBoundingClientRect();
  return { left, top, right, bottom };
};

/** Each hundredth of an element seen, so that a move of one already cut off is seen too. */
const THRESHOLDS = Array.from({ length: 101 }, (_, i) => i / 100);

/**
 * Calls `changed` with an element's box on the page each time it changes: its size, a scroll, the
 * window, or the element pushed along by what is beside it. No event tells of the last, so an
 * IntersectionObserver whose margins leave just the element's place reports when the element is no
 * longer all there, as Floating UI's `autoUpdate` does for layout shifts. Returns what stops it.
 */
export function watchBox(el: Element, changed: (box: PageBox) => void): () => void {
  let stopped = false;
  let box = boxOf(el);
  let moves: IntersectionObserver | undefined;
  const update = () => {
    if (stopped) return;
    const now = boxOf(el);
    if (sameBox(now, box)) return;
    box = now;
    follow();
    changed(now);
  };
  const follow = () => {
    moves?.disconnect();
    moves = undefined;
    // With no size there is nothing to see move: the resize that brings it back starts again.
    if (box.right <= box.left || box.bottom <= box.top) return;
    const { clientWidth, clientHeight } = el.ownerDocument.documentElement;
    const insets = [box.top, clientWidth - box.right, clientHeight - box.bottom, box.left];
    const rootMargin = insets.map((x) => `${-Math.floor(x)}px`).join(" ");
    moves = new IntersectionObserver(update, { rootMargin, threshold: THRESHOLDS });
    moves.observe(el);
  };
  const sizes = new ResizeObserver(update);
  sizes.observe(el);
  follow();
  // Captured: a scroll of any element reaches the window only on its way down.
  const scroll = { capture: true, passive: true };
  window.addEventListener("scroll", update, scroll);
  window.addEventListener("resize", update);
  return () => {
    stopped = true;
    sizes.disconnect();
    moves?.disconnect();
    window.removeEventListener("scroll", update, scroll);
    window.removeEventListener("resize", update);
  };
}

// ---------------------------------------------------------------------------------------------
// When what a label says is worked out

/** A label that says what a press at the pointer would do. */
export interface PointerCheck {
  /** Whether the label is wanted now. Each signal it reads asks again when it changes. */
  on(): boolean;
  /** Works out what a press there would do, and says it. */
  check(e: ToolPointer): void;
  /** Takes away what `check` said. */
  clear(): void;
}

/**
 * Keeps `viewPointer` at the pointer while it is on a canvas. It listens in the capture phase, so
 * a press is known before the view and the tools act on it. Returns what stops it.
 */
export function trackPointer(canvas: EventTarget): () => void {
  const here = (e: Event) => {
    const p = e as PointerEvent;
    viewPointer.value = { e: p, pressed: p.buttons !== 0 };
  };
  const gone = () => {
    viewPointer.value = undefined;
  };
  // The view holds the pointer from a left press, so the release comes to the canvas wherever it
  // is let go: let go off it, the pointer isn't on it.
  const up = (e: Event) => {
    const p = e as PointerEvent;
    if (document.elementFromPoint(p.clientX, p.clientY) === canvas) here(e);
    else gone();
  };
  const listeners = [
    ["pointermove", here],
    ["pointerdown", here],
    ["pointerup", up],
    ["pointercancel", gone],
    ["pointerleave", gone],
  ] as const;
  for (const [type, listener] of listeners) canvas.addEventListener(type, listener, true);
  return () => {
    for (const [type, listener] of listeners) canvas.removeEventListener(type, listener, true);
    gone();
  };
}

/**
 * Keeps a label that says what a press at the pointer would do. While it is wanted and the
 * pointer is on the view with no button down, `check` runs at most once a frame, at the pointer's
 * last place, and only after something changed:
 *
 * - the pointer moved, or the camera did, which is when the rays by the pointer change;
 * - the selection, what is hidden, the section plane, Show connectors or the model changed. What
 *   was said may be wrong now, so it goes at once, and never names what is deleted or hidden.
 *
 * A press checks for itself and takes nothing from here. While a button is down nothing is
 * checked, and a camera that moves takes the words away until it comes up. Returns what stops it.
 */
export function checkPointer(
  viewer: Pick<Viewer, "ray" | "onRender">,
  label: PointerCheck,
): () => void {
  let wanted = false;
  let said = false;
  let frame: number | undefined;
  /** The rays by the pointer when it was last checked. */
  let seen = "";
  let offRender: (() => void) | undefined;

  // Two pixels' rays, so that a zoom about the pointer, which moves neither alone, is seen too.
  const rays = ({ clientX: x, clientY: y }: ToolPointer) =>
    JSON.stringify([viewer.ray(x, y), viewer.ray(x + 1, y)]);
  const cancel = () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
  };
  const clear = () => {
    if (!said) return;
    said = false;
    label.clear();
  };
  const run = () => {
    frame = undefined;
    const p = viewPointer.peek();
    if (!wanted || !p || p.pressed) return;
    seen = rays(p.e);
    said = true;
    label.check(p.e);
  };
  const ask = () => {
    const p = viewPointer.peek();
    if (!wanted || !p || p.pressed) cancel();
    else frame ??= requestAnimationFrame(run);
  };
  const rendered = () => {
    const p = viewPointer.peek();
    if (!said || !p || rays(p.e) === seen) return;
    if (p.pressed) clear();
    else ask();
  };

  const offState = effect(() => {
    const on = label.on();
    if (on) {
      // Anything these change can change what a press would do.
      void selection.value;
      void hidden.value;
      void sectionPlane.value;
      void showConnectors.value;
      void model.value;
    }
    untracked(() => {
      wanted = on;
      if (on) offRender ??= viewer.onRender(rendered);
      else {
        offRender?.();
        offRender = undefined;
      }
      clear();
      ask();
    });
  });
  const offPointer = effect(() => {
    const p = viewPointer.value;
    untracked(() => {
      if (!p) clear();
      ask();
    });
  });
  return () => {
    offState();
    offPointer();
    wanted = false;
    cancel();
    clear();
    offRender?.();
    offRender = undefined;
  };
}

/**
 * Keeps a label by the pointer (`at`, page pixels) while it shows `text`, both undefined while
 * it isn't shown. It is placed as the words reach the page, before they are painted. With
 * `avoid`, it keeps clear of what that says, as each frame draws it (`LabelPage.avoid`), and with
 * `also` of that too where it can (`LabelPage.also`).
 */
export function usePointerLabel(
  host: { current: HTMLElement | null },
  text: string | undefined,
  at: Point | undefined,
  avoid?: (view: PageBox) => readonly PageBox[],
  also?: (view: PageBox) => readonly PageBox[],
): void {
  const label = useRef<PointerLabel | undefined>(undefined);
  // The last given, read as the label is placed: what it keeps clear of changes with the hover.
  const keepClear = useRef(avoid);
  keepClear.current = avoid;
  const keepAlso = useRef(also);
  keepAlso.current = also;
  const v = viewer.value;
  const canvas = v?.canvas;
  const shown = text !== undefined && at !== undefined;
  const avoids = avoid !== undefined || also !== undefined;
  useLayoutEffect(() => {
    const el = host.current;
    if (!shown || !el) return;
    // Not `offsetWidth`, which is rounded: part of a pixel would leave the view.
    const size = () => {
      const { width, height } = el.getBoundingClientRect();
      return { w: width, h: height };
    };
    const own = new PointerLabel({
      size,
      view: () => canvas && boxOf(canvas),
      limit: (width) => {
        el.style.maxWidth = `${width}px`;
      },
      put: (p) => {
        el.style.left = `${p.x}px`;
        el.style.top = `${p.y}px`;
      },
      avoid: (view) => keepClear.current?.(view) ?? [],
      also: (view) => keepAlso.current?.(view) ?? [],
    });
    label.current = own;
    const offView = canvas && watchBox(canvas, (view) => own.viewChanged(view));
    // Told after the browser's own layout and before it paints, so reading the size costs none.
    const sizes = new ResizeObserver(() => own.sizeChanged(size()));
    sizes.observe(el, { box: "border-box" });
    // The camera moves what it keeps clear of under a pointer at rest.
    const offFrames = avoids ? v?.onRender(() => own.avoidChanged()) : undefined;
    return () => {
      label.current = undefined;
      sizes.disconnect();
      offView?.();
      offFrames?.();
    };
  }, [shown, canvas, avoids]);
  useLayoutEffect(() => {
    if (text !== undefined && at !== undefined) label.current?.show(text, at);
  }, [text, at?.x, at?.y, canvas]);
}
