import { afterEach, describe, expect, it, vi } from "vitest";
import { onTheView } from "./duplicate.ts";

/**
 * An element of the page, as far as `onTheView` asks of it: its name, attributes and parent, and
 * the selectors it uses, of a name, an id and one attribute's value. Any other selector throws,
 * so the test can't pass on one this page doesn't read.
 */
class El {
  readonly localName: string;
  readonly attrs: Readonly<Record<string, string>>;
  readonly parentElement: El | null;
  constructor(
    localName: string,
    attrs: Readonly<Record<string, string>> = {},
    parentElement: El | null = null,
  ) {
    this.localName = localName;
    this.attrs = attrs;
    this.parentElement = parentElement;
  }
  get id(): string {
    return this.attrs.id ?? "";
  }
  getAttribute(name: string): string | null {
    return this.attrs[name] ?? null;
  }
  matches(selectors: string): boolean {
    return selectors.split(",").some((s) => {
      const m = /^([a-z]+)?(?:#([\w-]+))?(?:\[([\w-]+)="([^"]*)"\])?$/.exec(s.trim());
      if (!m || s.trim() === "") throw new Error(`a selector the test doesn't read: ${s}`);
      const [, name, id, attr, value] = m;
      return (
        (name === undefined || name === this.localName) &&
        (id === undefined || id === this.id) &&
        (attr === undefined || this.getAttribute(attr) === value)
      );
    });
  }
  closest(selectors: string): El | null {
    for (let at: El | null = this; at; at = at.parentElement) if (at.matches(selectors)) return at;
    return null;
  }
}

// The app's page, as App.tsx lays it out: the view's region holds the toolbar, the command bar
// and the viewport, beside the outline and the inspector.
const body = new El("body");
const region = new El("main", { id: "canvas", class: "canvas", tabindex: "-1" }, body);
const toolbar = new El("button", { "data-testid": "tool-move" }, region);
const commandBar = new El("input", { "aria-label": "the command bar's field" }, region);
const viewport = new El("div", { "data-testid": "viewport" }, region);
const inView = new El("div", { class: "hover-label" }, viewport);
const tree = new El("div", { "data-testid": "tree" }, body);
const row = new El("div", { role: "treeitem" }, tree);
const inspector = new El("aside", { class: "right" }, body);
const field = new El("input", { "data-testid": "end-extend-b" }, inspector);

const focusOn = (el: El | null) => vi.stubGlobal("document", { activeElement: el, body });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Duplicate, Copy and Paste take their keys from the view and the outline (onTheView)", () => {
  it.each([
    ["nothing", null],
    ["the page itself", body],
    // A click in the view leaves the focus here: the canvas can't have it, and the region can.
    ["the view's region itself", region],
    ["what is inside the viewport", inView],
    ["the outline", tree],
    ["a row of the outline", row],
  ])("with the focus on %s, they take them", (_, el) => {
    focusOn(el);
    expect(onTheView()).toBe(true);
  });

  it.each([
    ["a toolbar button in the view's region", toolbar],
    ["the command bar's field in the view's region", commandBar],
    ["a field in the inspector", field],
  ])("with the focus on %s, the page keeps them", (_, el) => {
    focusOn(el);
    expect(onTheView()).toBe(false);
  });
});
