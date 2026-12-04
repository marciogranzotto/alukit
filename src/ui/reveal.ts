/**
 * Bringing elements into view in the scroller that holds them, and nowhere else (the re-check of
 * the designer review, 4a). `Element.scrollIntoView` scrolls every scrolling ancestor (CSSOM View,
 * "scroll an element into view"), and the app clips the page (`.app`'s `overflow: hidden` makes it
 * one): where the columns keep their least widths and are wider than the window, at a phone's
 * width or at 200 %, it scrolled the whole app sideways, its header with it.
 */

/** What of a scroller this uses: where it is on the page, and how far down it is scrolled. */
export interface Scroller {
  clientTop: number;
  clientHeight: number;
  scrollTop: number;
  getBoundingClientRect(): Pick<DOMRect, "top">;
}

/** What of an element this uses: where it is on the page. */
interface Shown {
  getBoundingClientRect(): Pick<DOMRect, "top" | "bottom">;
}

/**
 * How far a view from `from` to `to` must scroll down for `[top, bottom]` to be in it, as little as
 * it can (scrollIntoView's `nearest`). Something taller than the view shows its top.
 */
export function nearestShift(from: number, to: number, top: number, bottom: number): number {
  if (top < from || bottom - top > to - from) return top - from;
  if (bottom > to) return bottom - to;
  return 0;
}

/**
 * Brings each element into the scroller's view in turn, so that the last one is in view at the
 * end, whatever that does to those before it. Nothing else on the page scrolls.
 */
export function revealIn(s: Scroller, els: readonly (Shown | null | undefined)[]): void {
  for (const el of els) {
    if (!el) continue;
    const from = s.getBoundingClientRect().top + s.clientTop;
    const box = el.getBoundingClientRect();
    s.scrollTop += nearestShift(from, from + s.clientHeight, box.top, box.bottom);
  }
}

/**
 * Brings an element into view in the nearest scroller that holds it, and scrolls nothing else: the
 * shared form of `scrollIntoView({ block: "nearest" })` for the app's panels, which would slide the
 * whole clipped app sideways at narrow widths.
 */
export function revealNearest(el: Element | null | undefined): void {
  const s = el && scrollerOf(el);
  if (s) revealIn(s, [el]);
}

/** The nearest ancestor that scrolls up and down: for an inspector row, the inspector's column. */
export function scrollerOf(el: Element): HTMLElement | undefined {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const y = getComputedStyle(p).overflowY;
    if (y === "auto" || y === "scroll") return p;
  }
  return undefined;
}
