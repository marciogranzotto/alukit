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

// The app's page, as App.tsx and Viewport.tsx lay it out: the view's region holds the viewport,
// then the command bar under it; the viewport holds the tool rail and the view's toggles along its
// top. Beside the region are the outline and the inspector.
const body = new El("body");
const region = new El("main", { id: "canvas", class: "canvas", tabindex: "-1" }, body);
const viewport = new El("div", { "data-testid": "viewport" }, region);
const viewTop = new El("div", { class: "viewport-top" }, viewport);
const rail = new El("div", { "data-testid": "tool-rail" }, viewTop);
const tool = new El("button", { "data-testid": "tool-move" }, rail);
const head = new El("div", { class: "viewport-head" }, viewTop);
const toggles = new El("div", { "data-testid": "toolbar" }, head);
const toggle = new El("button", { "data-testid": "fit" }, toggles);
const inView = new El("div", { class: "hover-label" }, viewport);
const commandBar = new El("section", { "data-testid": "command-bar" }, region);
const commandValue = new El("label", { class: "cb-value" }, commandBar);
const commandField = new El("input", { "data-testid": "command-value" }, commandValue);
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
    // A button isn't typing: the tool rail's and the view toggles' are inside the viewport.
    ["a button of the tool rail, inside the viewport", tool],
    ["a button of the view's toggles, inside the viewport", toggle],
    ["the outline", tree],
    ["a row of the outline", row],
  ])("with the focus on %s, they take them", (_, el) => {
    focusOn(el);
    expect(onTheView()).toBe(true);
  });

  it.each([
    ["the command bar's field, in the view's region but not the viewport", commandField],
    ["a field in the inspector", field],
  ])("with the focus on %s, the page keeps them", (_, el) => {
    focusOn(el);
    expect(onTheView()).toBe(false);
  });
});
