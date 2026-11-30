import { afterEach, describe, expect, it } from "vitest";
import {
  clearShow,
  crossedEnds,
  drawnBodies,
  hidden,
  hiddenCount,
  hide,
  hover,
  isolate,
  isolated,
  select,
  selection,
  show,
  showAll,
  shown,
} from "./focus.ts";
import { hookFields } from "./hook.ts";
import type { Model } from "./model.ts";
import { model } from "./store.ts";
import { SMALL } from "./testing.ts";
import { showConnectors, viewHover } from "./viewport/viewer.ts";

/** The selection, the hover and Show (focus.ts), outside a browser. */

afterEach(() => {
  selection.value = new Set();
  hover.value = undefined;
  clearShow();
  model.value = undefined;
});

describe("select", () => {
  it("replaces, toggles and adds", () => {
    select(["b1", "b2"], "replace");
    expect([...selection.value]).toEqual(["b1", "b2"]);
    select(["b2", "b3"], "toggle");
    expect([...selection.value]).toEqual(["b1", "b3"]);
    select(["b1", "b4"], "add");
    expect([...selection.value]).toEqual(["b1", "b3", "b4"]);
    select([], "replace");
    expect(selection.value.size).toBe(0);
  });

  it("keeps what a crossing box held in part, for the selection it made only", () => {
    // A crossing box: b2 and b8 held whole, b5 and b9 crossed with their end b inside.
    const crossed = new Map<string, ("a" | "b")[]>([
      ["b5", ["b"]],
      ["b9", ["b"]],
    ]);
    select(["b2", "b5", "b8", "b9"], "replace", crossed);
    expect(crossedEnds()).toEqual(crossed);
    // Another box added: b9 held whole now, b6 crossed at end b; b2 stays whole.
    select(
      ["b2", "b6", "b9"],
      "add",
      new Map<string, ("a" | "b")[]>([
        ["b6", ["b"]],
        ["b2", ["a"]],
      ]),
    );
    expect(crossedEnds()).toEqual(
      new Map([
        ["b5", ["b"]],
        ["b6", ["b"]],
      ]),
    );
    // A window box adds nothing held in part; a click leaves the boxes' record behind.
    select(["b4"], "add", new Map());
    expect(crossedEnds()?.size).toBe(2);
    select(["b4"], "toggle");
    expect(crossedEnds()).toBeUndefined();
    select(["b1"], "replace", new Map());
    expect(crossedEnds()).toBeUndefined();
  });

  it("is the selection store.ts re-exports", async () => {
    const store = await import("./store.ts");
    expect(store.selection).toBe(selection);
    expect(store.select).toBe(select);
  });
});

describe("hiding connectors (bc)", () => {
  /**
   * b1 and b2 joined by c1, which has two connectors to draw; c2 has fasteners and a connector;
   * c3's is unplaced, c4's item has no drawing, and c5 has fasteners alone.
   */
  const M = (() => {
    const posed = (id: string, item = "t:B38") => ({
      id,
      connection: id.split(".")[0],
      item,
      status: "placed",
      pose: {},
    });
    return {
      doc: {
        bars: { b1: {}, b2: {} },
        connections: {
          c1: { type: "butt", through: "b1", ends: ["b2.a"] },
          c2: { type: "butt", through: "b1", ends: ["b2.b"] },
        },
      },
      derived: {
        bars: { b1: {}, b2: {} },
        parts: {},
        connectors: [
          posed("c1.k1"),
          posed("c1.k2"),
          posed("c2.k1"),
          { ...posed("c3.k1"), status: "unplaced" },
          posed("c4.k1", "t:none"),
        ],
      },
      display: {
        bars: {},
        sections: {},
        parts: {},
        fasteners: ["c2", "c2", "c5"].map((connection) => ({
          connection,
          head: [0, 0, 0],
          axis: [0, 0, 1],
          len: 10,
        })),
        connectors: { "t:B38": {} },
      },
    } as unknown as Model;
  })();
  afterEach(() => {
    showAll();
    showConnectors.value = true;
  });

  it("counts each connection that draws something once, connectors on or off", () => {
    for (const on of [true, false]) {
      showConnectors.value = on;
      expect([...drawnBodies(M)].sort()).toEqual(["b1", "b2", "c1", "c2", "c5"]);
      expect(hiddenCount(M, new Set(["c1", "c2", "c3", "c4", "b1"]))).toBe(3);
    }
  });

  it("isolates and hides by the connection, never by its bars alone", () => {
    isolate(M, ["b1"]);
    expect([...hidden.value].sort()).toEqual(["b2", "c1", "c2", "c5"]);
    expect(hiddenCount(M, hidden.value)).toBe(4);
    isolate(M, ["c1"]);
    expect([...hidden.value].sort()).toEqual(["c2", "c5"]);
    showAll();
    hide(M, ["b1"]);
    expect([...hidden.value]).toEqual(["b1"]);
    hide(M, ["c1"]);
    expect(hidden.value.has("c1")).toBe(true);
  });

  it("keeps what is hidden, and what is isolated, when connectors go off and on", () => {
    isolate(M, ["b1"]);
    select(["b1"], "replace");
    const [was, kept, sel] = [hidden.value, isolated.value, selection.value];
    showConnectors.value = false;
    showConnectors.value = true;
    expect([hidden.value, isolated.value, selection.value]).toEqual([was, kept, sel]);
    expect(hidden.value).toBe(was);
    expect(hidden.value.has("c1")).toBe(true);
  });
});

describe("the hover's connector record (bc)", () => {
  it("is a new hover for each record, and is gone once the pointer is off a connector", () => {
    const seen: unknown[] = [];
    const off = hover.subscribe((h) => {
      seen.push(h);
    });
    hover.value = viewHover("c1", "c1.k1");
    // Another connector of the same connection: a new value, so the label's words change.
    hover.value = viewHover("c1", "c1.k2");
    hover.value = viewHover("c1");
    off();
    expect(seen).toEqual([
      undefined,
      { ids: ["c1"], from: "view", connector: "c1.k1" },
      { ids: ["c1"], from: "view", connector: "c1.k2" },
      { ids: ["c1"], from: "view" },
    ]);
    expect(hover.value && "connector" in hover.value).toBe(false);
  });

  it("is never selected, shown, hidden or isolated: only its connection is a ref", () => {
    hover.value = viewHover("c1", "c1.k1");
    expect(selection.value.size).toBe(0);
    expect(hidden.value.size).toBe(0);
    expect(hover.value.ids).toEqual(["c1"]);
    // Even given as a ref, a record's id stands for its connection, as any part of one does: it
    // is never itself what is selected or hidden.
    model.value = SMALL;
    show({ refs: ["c1.k1"] });
    expect([...selection.value]).toEqual(["c1"]);
    hide(SMALL, ["c1.k1"]);
    expect(hidden.value.has("c1.k1")).toBe(false);
    showAll();
  });
});

describe("show", () => {
  it("selects what the refs stand for, and records each request", () => {
    model.value = SMALL;
    select(["b2"], "replace");
    show({ refs: ["b1.a", "c1", "O1"], problem: "open-item/O1", field: "opt.finish" });
    expect([...selection.value]).toEqual(["b1", "c1"]);
    const first = shown.value;
    expect(first).toMatchObject({
      refs: ["b1.a", "c1", "O1"],
      problem: "open-item/O1",
      field: "opt.finish",
      isolate: false,
    });
    // The same refs again are a new request: the scene pulses again.
    show({ refs: ["b1.a", "c1", "O1"], isolate: true });
    expect(shown.value?.n).toBe((first?.n ?? 0) + 1);
    expect(shown.value).not.toHaveProperty("problem");
    expect(shown.value?.isolate).toBe(true);
    clearShow();
    expect(shown.value).toBeUndefined();
  });

  it("selects nothing before a model is drawn", () => {
    select(["b2"], "replace");
    show({ refs: ["b1"] });
    expect(selection.value.size).toBe(0);
  });
});

describe("the hook", () => {
  it("answers the revision and read-only state from the store, undefined before the server", () => {
    const h = hookFields();
    expect(h.rev?.()).toBeUndefined();
    expect(h.readOnly?.()).toBe(false);
  });
});
