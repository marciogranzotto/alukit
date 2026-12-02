import { cp, rm } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { editJson, mergePatch, readJson, scratchFixtures } from "#core/testing.ts";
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
  pickedConnector,
  select,
  selection,
  show,
  showAll,
  shown,
} from "./focus.ts";
import { hookFields } from "./hook.ts";
import type { Model } from "./model.ts";
import { model } from "./store.ts";
import { SMALL, viewOf } from "./testing.ts";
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

  // The designer review's finding 6: a click on a bracket selects its joint, and the inspector
  // brings that bracket's line and its side's list into view.
  it("keeps the connector a click selected a joint by, for the selection it made only", () => {
    select(["c1"], "replace", undefined, "c1.k2");
    expect(pickedConnector()).toBe("c1.k2");
    // The same joint selected again another way, or by another of its connectors.
    select(["c1"], "replace");
    expect(pickedConnector()).toBeUndefined();
    select(["c1"], "replace", undefined, "c1.k1");
    expect(pickedConnector()).toBe("c1.k1");
    // Any other change of the selection leaves it behind, one not made by `select` too.
    selection.value = new Set(["c1"]);
    expect(pickedConnector()).toBeUndefined();
    select(["c1"], "replace", undefined, "c1.k1");
    show({ refs: ["c1"] });
    expect(pickedConnector()).toBeUndefined();
  });

  it("is the selection store.ts re-exports", async () => {
    const store = await import("./store.ts");
    expect(store.selection).toBe(selection);
    expect(store.select).toBe(select);
  });
});

describe("hiding connectors (bc)", () => {
  /**
   * A sample with every kind at once, which no one golden case has. b1 and b2 are joined by c1,
   * which has two connectors to draw; c2 has fasteners and a connector; c3's is unplaced; c4's is
   * a pin whose item has no drawing; and c5 has fasteners alone.
   */
  const M = (() => {
    const record = (id: string, item: string) => ({
      id,
      connection: id.split(".")[0] as string,
      item,
      end: "b2.a",
    });
    const pose = { origin: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] } as const;
    const bracket = (id: string, face: "+x" | "-x" = "+x") => ({
      ...record(id, "t:box"),
      fidelity: "box",
      pose,
      side: { face, across_mm: 0 },
      status: "placed",
      by: "fit",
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
          bracket("c1.k1"),
          bracket("c1.k2", "-x"),
          bracket("c2.k1"),
          {
            ...record("c3.k1", "t:box"),
            fidelity: "box",
            status: "unplaced",
            reason: "unresolved",
            text: "b2.a has no face to bear on, and Problems says why",
            refs: ["b2"],
          },
          {
            ...record("c4.k1", "t:none"),
            fidelity: "none",
            pose,
            neck_mm: 40,
            status: "placed",
            by: "seat",
          },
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
        connectors: {
          "t:box": {
            fidelity: "box",
            shape: {
              kind: "box",
              box: [
                [0, -14, 0],
                [38, 14, 38],
              ],
            },
            estimated: [],
          },
        },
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

  describe("derive's own records", () => {
    let root: string;
    beforeAll(async () => {
      root = await scratchFixtures();
    });
    afterAll(async () => {
      await rm(root, { recursive: true, force: true });
    });

    it.each([
      ["two brackets, once", "G52", "the post mid-span, two brackets", 2, ["b1", "b2", "c1"]],
      [
        "one that isn't placed, not at all",
        "G52",
        "the post 5 off the rail's groove",
        1,
        ["b1", "b2"],
      ],
      [
        "a seated pin with no drawing, not at all",
        "G55",
        "a head on the far face, its height not given",
        1,
        ["b1", "b2"],
      ],
    ])("count %s", async (what, golden, change, records, drawn) => {
      const from = join(root, "golden-gen", golden);
      const dir = `${from}-${what.replaceAll(/\W/g, "-")}`;
      await cp(from, dir, { recursive: true });
      const { cases } = readJson(join(from, "expected.json")) as {
        cases: { name: string; patch: object }[];
      };
      const patch = cases.find((c) => c.name === change)?.patch;
      if (!patch) throw new Error(`${golden} has no case "${change}"`);
      await editJson(join(dir, "alukit.json"), (doc) => Object.assign(doc, mergePatch(doc, patch)));
      const m = await viewOf(dir);
      expect(m.derived.connectors).toHaveLength(records);
      expect([...drawnBodies(m)].sort()).toEqual(drawn);
    });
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
