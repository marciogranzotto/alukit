import { cp, rm } from "node:fs/promises";
import { join } from "node:path";
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { editJson, mergePatch, readJson, scratchFixtures } from "#core/testing.ts";
import type { ProjectHost } from "../../server/host.ts";
import type { Diagnostic, Model } from "../model.ts";
import { busy, model, summary } from "../store.ts";
import { viewOf } from "../testing.ts";
import { sharesEnd } from "../viewport/words.ts";
import {
  ConnectorRows,
  CopyConnectors,
  connectorLines,
  estimatesOf,
  problemsAt,
  sideProblems,
} from "./ConnectorRows.tsx";

/**
 * What the inspector says of a butt's connectors (bc), on the records that derive gives for the
 * golden cases G55 and G56 and the cart. The made-up item with estimated sizes is added to a
 * scratch copy of their catalog, so its estimates and notes come the same way as any item's.
 */

type O = Record<string, unknown>;

/** As long as a note can be, with markup in it: both are shown as they are. */
const LONG = `Simplified: <b>the round channel</b> at the heel & the fillets aren't drawn. ${"Read it all. ".repeat(40)}`;
const EST = "test-bc:B38-EST";

let root: string;
let cart: Model;
beforeAll(async () => {
  root = await scratchFixtures();
  cart = await viewOf(join(root, "cart"));
  await editJson(join(root, "catalogs/test-bc/catalog.json"), (c: { items: Record<string, O> }) => {
    const est = (v: number, low: number, high: number, note: string) => {
      return { v, src: "est", low, high, note };
    };
    c.items["B38-EST"] = {
      ...c.items.B38,
      shape: {
        kind: "angle",
        base_mm: est(4, 3.8, 4.2, LONG),
        stand_mm: est(5, 4.5, 5.5, "Read off a photo."),
      },
    };
    // Made up too: no item there has a bracket in its fastener set and is one itself.
    const [base, stand] = (c.items.B38?.mounts ?? []) as O[];
    c.items["B38-PAIR"] = {
      ...c.items.B38,
      mounts: [{ ...base, fasteners: { s40q: [{ item: "B38", qty: 1 }] } }, stand],
    };
  });
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

let copies = 0;
/** A copy of a golden's project, changed by its own cases (by name) and by patches. */
async function project(name: string, ...changes: (string | O)[]): Promise<string> {
  const from = join(root, "golden-gen", name);
  const dir = `${from}-rows-${++copies}`;
  await cp(from, dir, { recursive: true });
  const { cases = [] } = readJson(join(from, "expected.json")) as {
    cases?: { name: string; patch: O }[];
  };
  await editJson(join(dir, "alukit.json"), (doc: O) => {
    let next: unknown = structuredClone(doc);
    for (const change of changes) {
      const found = cases.find((c) => c.name === change);
      if (typeof change === "string" && !found) throw new Error(`${name} has no case "${change}"`);
      next = mergePatch(next, typeof change === "string" ? found?.patch : change);
    }
    for (const key of Object.keys(doc)) delete doc[key];
    Object.assign(doc, next);
  });
  return dir;
}

/** That project as the app is given it. */
const golden = async (name: string, ...changes: (string | O)[]): Promise<Model> =>
  viewOf(await project(name, ...changes));

const ROOM = "a longer rail, with room on both sides";
const BOX = "box only, its shape isn't sourced";
const sides = (id: string, of: O): O => ({ connections: { [id]: { connector_sides: of } } });

/** c2's saved bracket is in the way of c1's +x at -20, so c1 lists one place on +x. */
const BLOCKED: O = {
  bars: {
    b1: { item: "test-bc:Q80", b: [900, 0, 0] },
    b2: { item: "test-bc:Q80", a: [300, 0, 0], b: [300, 0, 640] },
    b3: { item: "test-bc:Q80", a: [440, 0, 0], b: [440, 0, 640] },
  },
  connections: {
    c1: { connector: "test-bc:B38" },
    c2: {
      connector: "test-bc:B38",
      connector_sides: { "b3.a": [{ face: "-x", across_mm: -20 }] },
    },
  },
};

const post = (item: string, x: number, y = 0): O => ({ item, a: [x, y, 0], b: [x, y, 640] });
/** A butt on the rail b1, with one side saved, 20 to the left of its post's centre. */
const facing = (end: string, face: string): O => ({
  type: "butt",
  through: "b1",
  ends: [end],
  connector: "test-bc:B38",
  connector_sides: { [end]: [{ face, across_mm: -20 }] },
});

/**
 * c2's second bracket is a guess in a set that can't all fit. It lists three places: its own, its
 * end's saved one, and one that the saved one meets. c1's certain place takes c2's -x at -20,
 * c3's and c4's saved sides meet, and c3's places meet c2's. Worked out by hand from the rule.
 */
const GUESSED: O = {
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
};

/** Why a bracket that AluKit placed for certain gives nothing to choose. */
const ONLY = "no other place is left for it, so there is nothing to choose";

describe("a connector's line", () => {
  it("says a placed one's item, side and shape, and why it gives no choice", async () => {
    expect(connectorLines(await golden("G56"), "c1", "b2.a")).toEqual([
      {
        id: "c1.k1",
        item: "B100",
        status: "ready",
        word: "placed",
        why: ONLY,
        side: "+x (world +X)",
        choices: [],
        shape: BOX,
        context: false,
      },
    ]);
  });

  it("says that a side is assumed, why, and each place it could take", async () => {
    expect(connectorLines(await golden("G56", ROOM), "c1", "b2.a", "below")).toEqual([
      {
        id: "c1.k1",
        item: "B100",
        status: "warn",
        word: "side assumed",
        why: "+x or -x fits; choose it below",
        side: "+x (world +X)",
        choices: ["+x (world +X)", "-x (world -X)"],
        shape: BOX,
        context: false,
      },
    ]);
  });

  it("gives every place in full where the reason only counts them", async () => {
    const [line] = connectorLines(await golden("G56", "a guess takes the room"), "c1", "b2.a");
    expect(line?.why).toBe("6 places on +x or -x fit");
    expect(line?.choices).toEqual([
      "+x, -40 mm across (world +X)",
      "+x, 0 mm across (world +X)",
      "+x, 40 mm across (world +X)",
      "-x, -40 mm across (world -X)",
      "-x, 0 mm across (world -X)",
      "-x, 40 mm across (world -X)",
    ]);
  });

  it("never says that places fit where they may not: clearance, and a conflict", async () => {
    const cases = [
      ["a held bracket takes nothing", "c1", "b2.a"],
      ["a place beside a clash, after round 1", "c3", "b2.b"],
    ] as const;
    for (const [name, id, end] of cases) {
      const [line] = connectorLines(await golden("G56", name), id, end, "below");
      expect(line, name).toMatchObject({ status: "warn", word: "side assumed" });
      expect(line?.choices.length, name).toBe(1);
      expect(line?.why?.replace("don't all fit", ""), name).not.toMatch(/\bfits?\b/);
      expect(line?.why, name).toContain("; confirm it below");
    }
    // A bracket beside a conflicting saved side is never guessed into its place.
    const conflicting = await golden("G56", "a conflicting choice beside its own place");
    expect(
      connectorLines(conflicting, "c1", "b2.a", "below").map((l) => [l.word, l.why, l.choices]),
    ).toEqual([
      ["not placed", "+x at -20.00 meets c2's at b3.a, which is chosen too", []],
      [
        "not placed",
        "+x: a place chosen there meets another, and two of its own places meet; -x: a hole is past b1's end",
        [],
      ],
    ]);
    const held = connectorLines(await golden("G56", cases[0][0]), "c1", "b2.a")[0];
    expect(held?.reaches).toBe("its box reaches p1; its real shape may clear it");
  });

  it("never says a conflict's places fit, or that one is the only one, where it lists three", async () => {
    const [chosen, guess] = connectorLines(await golden("G56", GUESSED), "c2", "b3.a", "below");
    const choices = [
      "+x, -20 mm across (world +X)",
      "+x, 20 mm across (world +X)",
      "-x, 20 mm across (world -X)",
    ];
    expect(chosen).toMatchObject({ word: "placed, side chosen", choices });
    expect(guess).toMatchObject({
      status: "warn",
      word: "side assumed",
      side: choices[2],
      choices,
    });
    expect(guess?.why).toBe(
      "the connectors near it don't all fit; its choices are +x (-20 mm across), +x (20 mm across) and -x (20 mm across); choose it below",
    );
    expect(guess?.why).not.toContain("only side left");
  });

  it("says how far across beside a blocked place, and away from the centre", async () => {
    // c2's saved bracket is in the way of c1's +x at -20.
    expect(connectorLines(await golden("G56", BLOCKED), "c1", "b2.a")[0]).toMatchObject({
      side: "+x, 20 mm across (world +X)",
      choices: [
        "+x, 20 mm across (world +X)",
        "-x, -20 mm across (world -X)",
        "-x, 20 mm across (world -X)",
      ],
    });
    expect(connectorLines(await golden("G54", "a handed bracket"), "c1", "b2.a")[0]).toMatchObject({
      word: "placed",
      side: "+x, -20 mm across (world +X)",
      choices: [],
    });
  });

  it("says that a side was chosen, and still gives the other places", async () => {
    const m = await golden("G56", ROOM, sides("c1", { "b2.a": ["-x"] }));
    expect(connectorLines(m, "c1", "b2.a", "below")[0]).toMatchObject({
      status: "ready",
      word: "placed, side chosen",
      side: "-x (world -X)",
      choices: ["+x (world +X)", "-x (world -X)"],
    });
    expect(connectorLines(m, "c1", "b2.a", "below")[0]).not.toHaveProperty("why");
  });

  it("gives why one isn't placed in derive's own words, all of them, with or without a problem", async () => {
    const clash = await golden("G56", "a guess takes the room");
    expect(connectorLines(clash, "c2", "b3.a")[1]).toMatchObject({
      id: "c2.k2",
      status: "info",
      word: "not placed",
      why: "+x: a hole is past b1's end; -x: its own bracket is there, two of its own places meet, and one would meet c1's at b2.a",
    });
    // A bracket must fit both bars' systems, whatever holds them: nothing is in Problems here.
    const fit = await golden("G56", {
      bars: { b1: { item: "test-bc:O40" }, b3: { a: [250, 0, -520], b: [250, 0, 0] } },
      connections: {
        c1: { connector: "test-bc:R-HOLD" },
        c2: { ends: ["b3.b"], connector: "test-bc:B38", held_by: "c1" },
        b2: null,
      },
    });
    const [line] = connectorLines(fit, "c2", "b3.b", "below");
    expect(line).toMatchObject({ status: "info", word: "not placed" });
    expect(line?.why).toBe(
      "test-bc:B38 fits test-bc:s40q, and each leg is fixed in its own bar's grooves: b1 is a test-bc:s40o",
    );
    const none = connectorLines(cart, "c33", "b32.b")[0];
    const record = (cart.derived.connectors ?? []).find((r) => r.id === "c33.k1");
    expect(record?.status === "unplaced" && none?.why === record.text).toBe(true);
    expect(none?.why?.length).toBeGreaterThan(200);
  });

  it("only explains a pin's seat, and how much of it is known", async () => {
    expect(connectorLines(await golden("G55"), "c1", "b2.a", "below")).toEqual([
      {
        id: "c1.k1",
        item: "QC40",
        status: "ready",
        word: "placed at its seat",
        choices: [],
        shape: "head and 3.79 mm of its neck; the rest isn't sourced",
        context: false,
      },
    ]);
  });

  it("has one line for each connector at the end, and none of another connection's", async () => {
    const m = await golden("G56", "two wide brackets on one side");
    expect(connectorLines(m, "c1", "b2.a").map((l) => [l.id, l.word])).toEqual([
      ["c1.k1", "side assumed"],
      ["c1.k2", "not placed"],
    ]);
    expect(connectorLines(m, "c2", "b2.a")).toEqual([]);
  });

  it("gives a pattern copy's own line, in its own bar's directions, with nothing to ask", async () => {
    const m = await golden("G56", {
      bars: { b1: { b: [1200, 0, 0] }, b2: { a: [300, 0, 0], b: [300, 0, 520] }, b3: null },
      connections: { c1: { connector: "test-bc:B38" }, c2: null },
      patterns: { pt1: { template: ["b2", "c1"], along: "b1", pitch_mm: 200, count: 3 } },
    });
    const [line] = connectorLines(m, "c1@1", "b2@1.a");
    expect(line).toMatchObject({
      id: "c1@1.k1",
      word: "side assumed",
      why: "+x or -x fits",
      side: "+x (world +X)",
      choices: ["+x (world +X)", "-x (world -X)"],
    });
  });
});

describe("brackets that share an end", () => {
  const post: O = {
    bars: {
      b1: { item: "test-bc:Q80", b: [900, 0, 0] },
      b2: { item: "test-bc:Q80", a: [450, 0, 0], b: [450, 0, 640] },
      b3: null,
    },
  };
  const butt = (c1: O): O => ({ connections: { c1, c2: null } });
  const saved = { "b2.a": [{ face: "+x", across_mm: -20 }] };
  const copies = { pt1: { template: ["b2", "c1"], along: "b1", pitch_mm: 200, count: 3 } };

  /** Each record in its own words, and whether it shares its end. */
  async function shares(name: string, ...changes: (string | O)[]): Promise<string[]> {
    const m = await golden(name, ...changes);
    return (m.derived.connectors ?? []).map((r) => {
      const place = r.at_mm ? ` at ${r.at_mm.join(", ")}` : "";
      return `${r.id}${place} ${r.status} ${sharesEnd(m, r)}`;
    });
  }

  const cases: [name: string, golden: string, changes: (string | O)[], want: string[]][] = [
    ["one", "G56", [ROOM], ["c1.k1 assumed false", "c2.k1 assumed false"]],
    [
      "two, with a side saved for one",
      "G56",
      [post, butt({ connector: "test-bc:B50", qty: 2, connector_sides: saved })],
      ["c1.k1 placed true", "c1.k2 assumed true"],
    ],
    [
      "two, with none saved",
      "G56",
      [post, butt({ connector: "test-bc:B50", qty: 2 })],
      ["c1.k1 assumed true", "c1.k2 assumed true"],
    ],
    [
      "two, one of them with no place",
      "G56",
      ["two wide brackets on one side"],
      ["c1.k1 assumed true", "c1.k2 unplaced false"],
    ],
    [
      "one, and one that its fastener set holds",
      "G56",
      [
        { bars: { b1: { b: [700, 0, 0] }, b2: { a: [250, 0, 0], b: [250, 0, 520] } } },
        butt({ connector: "test-bc:B38-PAIR" }),
      ],
      ["c1.k1 assumed false", "c1.k2 at 25, 0 unplaced false"],
    ],
    [
      "two pins",
      "G55",
      [{ connections: { c1: { qty: 2 }, c2: null } }],
      ["c1.k1 unplaced false", "c1.k2 unplaced false"],
    ],
    [
      "one, and its pattern's copies",
      "G56",
      [
        {
          bars: { b1: { b: [1200, 0, 0] }, b2: { a: [300, 0, 0], b: [300, 0, 520] }, b3: null },
          patterns: copies,
        },
        butt({ connector: "test-bc:B38" }),
      ],
      ["c1.k1 assumed false", "c1@1.k1 assumed false", "c1@2.k1 assumed false"],
    ],
  ];
  it.each(cases)("are counted at one end of one joint: %s", async (_, name, changes, want) => {
    expect((await shares(name, ...changes)).sort()).toEqual([...want].sort());
  });
});

describe("a shape's estimates", () => {
  const estimated: O = {
    bars: { b1: { b: [700, 0, 0] }, b2: { a: [250, 0, 0], b: [250, 0, 520] } },
    connections: { c1: { connector: EST }, c2: null },
  };

  it("gives each value with its range and its note, as written, however long", async () => {
    const m = await golden("G56", estimated);
    expect(connectorLines(m, "c1", "b2.a")[0]?.shape).toBe("some of its sizes are estimated");
    expect(estimatesOf(m, "c1")).toEqual([
      {
        item: "B38-EST",
        records: ["c1.k1"],
        list: [
          { name: "base leg's thickness", value: "4 mm (3.8 to 4.2 mm)", note: LONG },
          {
            name: "standing leg's thickness",
            value: "5 mm (4.5 to 5.5 mm)",
            note: "Read off a photo.",
          },
        ],
      },
    ]);
  });

  it("gives them once for all the records they apply to, placed or not", async () => {
    const m = await golden("G56", "two wide brackets on one side", {
      connections: { c1: { connector: EST, qty: 5 } },
    });
    const lines = connectorLines(m, "c1", "b2.a");
    expect(new Set(lines.map((l) => l.word))).toContain("not placed");
    const [only, ...others] = estimatesOf(m, "c1");
    expect(only?.records).toEqual(lines.map((l) => l.id));
    expect(others).toEqual([]);
  });

  it("gives a pattern copy's", async () => {
    const m = await golden("G56", estimated, {
      bars: { b1: { b: [1200, 0, 0] }, b3: null },
      patterns: { pt1: { template: ["b2", "c1"], along: "b1", pitch_mm: 200, count: 3 } },
    });
    expect(estimatesOf(m, "c1@2").map((e) => e.records)).toEqual([["c1@2.k1"]]);
    expect(estimatesOf(m, "c1@2")[0]?.list).toHaveLength(2);
  });

  it("makes up no note or range, and gives none for an item with no estimate", async () => {
    const m = await golden("G55");
    expect(estimatesOf(m, "c1")).toEqual([]);
    // A catalog's pin can give an estimate with neither; none of the goldens' does.
    const shape = m.display.connectors["test-bc:QC40"];
    if (!shape) throw new Error("QC40 has no drawing");
    const bare: Model = {
      ...m,
      display: {
        ...m.display,
        connectors: {
          "test-bc:QC40": { ...shape, estimated: [{ field: "dims/k_mm", value: 4.48 }] },
        },
      },
    };
    expect(estimatesOf(bare, "c1")[0]?.list).toEqual([{ name: "head height", value: "4.48 mm" }]);
  });
});

describe("the problems with the sides a butt names", () => {
  const at = (list: readonly Diagnostic[]) => list.map((d) => d.field);

  it("are derive's own on that connection, each at its entry", async () => {
    const m = await golden("G56", "the inner sides chosen on one butt's two ends");
    expect(at(sideProblems(m, "c1"))).toEqual(["connector_sides/b2.a/0", "connector_sides/b3.a/0"]);
    const two = await golden("G56", "the inner sides chosen on two butts");
    expect(at(sideProblems(two, "c1"))).toEqual(["connector_sides/b2.a/0"]);
    expect(at(sideProblems(two, "c2"))).toEqual(["connector_sides/b3.a/0"]);
    expect(sideProblems(cart, "c33")).toEqual([]);
  });

  it("are shown once, at the most specific field there is, and none is dropped", async () => {
    const m = await golden(
      "G56",
      ROOM,
      sides("c1", { "b2.a": ["+y", "-x"], "b9.b": ["+x"] }),
      sides("c2", { "b3.a": ["-x"] }),
    );
    const list = sideProblems(m, "c1");
    expect(at(list)).toEqual([
      "connector_sides/b2.a/0",
      "connector_sides/b2.a/1",
      "connector_sides/b9.b",
    ]);
    const shown = (...fields: string[]) =>
      Object.fromEntries([...problemsAt(list, fields)].map(([f, ds]) => [f, at(ds)]));
    // With a control for each entry, each of their problems is at its own.
    expect(
      shown("connector_sides/b2.a", "connector_sides/b2.a/0", "connector_sides/b2.a/1"),
    ).toEqual({
      "connector_sides/b2.a/0": ["connector_sides/b2.a/0"],
      "connector_sides/b2.a/1": ["connector_sides/b2.a/1"],
      connector_sides: ["connector_sides/b9.b"],
    });
    // Without one, they are at their end, and with no end, at the field.
    expect(shown("connector_sides/b2.a", "connector_sides/b2.a/0")).toEqual({
      "connector_sides/b2.a/0": ["connector_sides/b2.a/0"],
      "connector_sides/b2.a": ["connector_sides/b2.a/1"],
      connector_sides: ["connector_sides/b9.b"],
    });
    expect(shown()).toEqual({ connector_sides: at(list) });
  });

  it("are told apart by whole ends and entries, though an end's id has a dot", () => {
    const problem = (field: string): Diagnostic => {
      return { severity: "error", code: "connection", entity: "c1", field, message: field };
    };
    const fields = ["connector_sides/b1.a", "connector_sides/b1.a/1", "connector_sides/b1.b"];
    const list = ["b1.a/1", "b1.a/10", "b1.b/0", "b11.a/1", "b1.ab"].map((f) =>
      problem(`connector_sides/${f}`),
    );
    const got = problemsAt(list, fields);
    expect(Object.fromEntries([...got].map(([f, ds]) => [f, at(ds)]))).toEqual({
      "connector_sides/b1.a/1": ["connector_sides/b1.a/1"],
      "connector_sides/b1.a": ["connector_sides/b1.a/10"],
      "connector_sides/b1.b": ["connector_sides/b1.b/0"],
      connector_sides: ["connector_sides/b11.a/1", "connector_sides/b1.ab"],
    });
  });
});

// The rows themselves, drawn by Preact on a page of the few calls it makes, with the app's real
// edits sent to a real host. A browser shows how they look; this shows what they say, send and
// focus.

class FakeNode {
  nodeType: number;
  ownerDocument: FakePage;
  parentNode: FakeElement | null = null;
  constructor(nodeType: number, page: FakePage) {
    this.nodeType = nodeType;
    this.ownerDocument = page;
  }
  get nextSibling(): FakeNode | null {
    const all = this.parentNode?.childNodes ?? [];
    return all[all.indexOf(this) + 1] ?? null;
  }
  get isConnected(): boolean {
    const { body } = this.ownerDocument;
    let at: FakeNode | null = this;
    while (at && at !== body) at = at.parentNode;
    return at === body;
  }
  /**
   * As a browser does: what leaves the page takes the focus with it, and putting it back doesn't
   * return it. Preact moves elements this way too, where a browser has no `moveBefore`.
   */
  remove(): void {
    const all = this.parentNode?.childNodes;
    all?.splice(all.indexOf(this), 1);
    this.parentNode = null;
    const page = this.ownerDocument;
    if (page.focused && !page.focused.isConnected) page.focused = undefined;
  }
}

class FakeText extends FakeNode {
  data: string;
  constructor(data: unknown, page: FakePage) {
    super(3, page);
    this.data = String(data);
  }
}

class FakeElement extends FakeNode {
  localName: string;
  namespaceURI: string;
  childNodes: FakeNode[] = [];
  style: Record<string, string> = {};
  // What Preact sets as properties; all else is an attribute, as a page keeps them, in lower case.
  value = "";
  attrs = new Map<string, string>();
  #disabled = false;
  #on = new Map<string, (this: FakeElement, e: unknown) => void>();
  constructor(namespace: string, name: string, page: FakePage) {
    super(1, page);
    this.namespaceURI = namespace;
    this.localName = name;
  }
  get disabled(): boolean {
    return this.#disabled;
  }
  /** A browser can take the focus from a control that is disabled, and doesn't give it back. */
  set disabled(v: boolean) {
    this.#disabled = v;
    if (v && this.ownerDocument.focused === this) this.ownerDocument.focused = undefined;
  }
  get firstChild(): FakeNode | null {
    return this.childNodes[0] ?? null;
  }
  insertBefore(node: FakeNode, before: FakeNode | null): void {
    node.remove();
    const at = before ? this.childNodes.indexOf(before) : this.childNodes.length;
    if (at < 0) throw new Error("the node to insert before isn't a child");
    this.childNodes.splice(at, 0, node);
    node.parentNode = this;
  }
  setAttribute(name: string, value: unknown): void {
    this.attrs.set(name.toLowerCase(), String(value));
  }
  removeAttribute(name: string): void {
    this.attrs.delete(name.toLowerCase());
  }
  addEventListener(type: string, on: (this: FakeElement, e: unknown) => void): void {
    this.#on.set(type, on);
  }
  removeEventListener(type: string): void {
    this.#on.delete(type);
  }
  focus(): void {
    if (!this.disabled && this.isConnected) this.ownerDocument.focused = this;
  }
  /** As a browser does: a control that is disabled or gone can't be used. */
  click(): void {
    if (this.disabled || !this.isConnected) return;
    this.focus();
    this.#on.get("click")?.call(this, { currentTarget: this, target: this });
  }
  get text(): string {
    return this.childNodes
      .map((n) => (n instanceof FakeText ? n.data : n instanceof FakeElement ? n.text : ""))
      .join("");
  }
  all(match: (el: FakeElement) => boolean): FakeElement[] {
    const inside = this.childNodes.flatMap((n) => (n instanceof FakeElement ? n.all(match) : []));
    return match(this) ? [this, ...inside] : inside;
  }
}

class FakePage {
  focused: FakeElement | undefined;
  body = new FakeElement("http://www.w3.org/1999/xhtml", "body", this);
  createElementNS(namespace: string, name: string): FakeElement {
    return new FakeElement(namespace, name, this);
  }
  createTextNode(data: unknown): FakeText {
    return new FakeText(data, this);
  }
  /** A control, or what has a tabindex, can have the focus. Without one, the body has it. */
  get activeElement(): FakeElement {
    const el = this.focused;
    const takes =
      el?.isConnected &&
      !el.disabled &&
      (["button", "select", "input"].includes(el.localName) || el.attrs.has("tabindex"));
    return el && takes ? el : this.body;
  }
}

describe("the rows", () => {
  let page: FakePage;
  let host: ProjectHost | undefined;
  /** What the page sent: each request's commands. */
  let sent: unknown[][];
  /** All else that each request says. */
  let sentAs: unknown[];
  /** What to answer the next requests with, instead of the host's answer. */
  let answer: unknown;
  /** What happens after the host has its answer, and before the page does. */
  let answering: (() => Promise<void>) | undefined;

  beforeEach(() => {
    page = new FakePage();
    sent = [];
    sentAs = [];
    answer = undefined;
    answering = undefined;
    vi.stubGlobal("document", page);
    vi.stubGlobal("sessionStorage", { getItem: () => null });
    vi.stubGlobal("fetch", async (_path: string, o: { body: string }) => {
      // The whole request goes to the host, as the server gives it: the revision it was made on
      // and whether a later one refuses it too.
      const { commands, ...how } = JSON.parse(o.body) as { commands: unknown[] };
      const request = { commands, ...how };
      sent.push(commands);
      sentAs.push(how);
      if (answer) return { status: 422, json: async () => answer };
      const r = await host?.commands(request as never);
      await answering?.();
      const refused = r && !r.ok && r.kind === "refused" ? 422 : 409;
      return { status: r?.ok ? 200 : refused, json: async () => r };
    });
  });
  afterEach(async () => {
    await act(() => render(null, page.body as never));
    await close();
    model.value = undefined;
    summary.value = undefined;
    vi.unstubAllGlobals();
  });

  async function open(dir: string): Promise<void> {
    const { ProjectHost } = await import("../../server/host.ts");
    host = await ProjectHost.open({ dir, watch: false });
  }
  async function close(): Promise<void> {
    await host?.close();
    host = undefined;
  }
  async function view(variant?: string): Promise<Model> {
    const { viewModel } = await import("../../server/view.ts");
    if (!host) throw new Error("no project is open");
    return JSON.parse(JSON.stringify(viewModel(host.snapshot(variant)))) as Model;
  }
  /** Draws a connection's rows from the host's model as it is now, as a new revision would. */
  async function draw(id: string, variant?: string): Promise<Model> {
    const m = await view(variant);
    const w = (m.doc.connections as Record<string, O>)[id] ?? {};
    await act(() => {
      model.value = m;
      render(h(ConnectorRows, { m, id, w }), page.body as never);
    });
    return m;
  }
  const find = (id: string) => page.body.all((el) => el.attrs.get("data-testid") === id)[0];
  function get(id: string): FakeElement {
    const el = find(id);
    if (!el) throw new Error(`nothing has the test id ${id}: ${page.body.text}`);
    return el;
  }
  const named = (...names: string[]) => page.body.all((el) => names.includes(el.localName));
  /** Clicks, waits for what it sends to be answered, and draws the revision that comes of it. */
  async function click(testid: string, connection: string): Promise<Model> {
    await act(async () => {
      get(testid).click();
      await vi.waitFor(() => expect(busy.value).toBe(false));
    });
    return draw(connection);
  }
  const errors = (m: Model) =>
    m.derived.diagnostics
      .filter((d) => d.severity === "error")
      .map((d) => `${d.entity} ${d.field ?? ""}`);
  const statuses = (m: Model) =>
    (m.derived.connectors ?? []).map((r) => {
      const how = r.status === "placed" ? r.by : r.status === "assumed" ? r.why : r.reason;
      return `${r.id} ${r.status} ${how}`;
    });
  const clearing = (id: string, of: O | null) => [
    { cmd: "setConnection", args: { id, set: { connector_sides: of } } },
  ];

  const TWO = "the inner sides chosen on two butts";
  const WIDE = "two wide brackets on one side, both chosen";
  /** Two 50 wide brackets at one end, with places on grooves 40 apart: LEFT and RIGHT meet. */
  const SHARED: O = {
    bars: {
      b1: { item: "test-bc:Q80", b: [900, 0, 0] },
      b2: { item: "test-bc:Q80", a: [450, 0, 0], b: [450, 0, 640] },
      b3: null,
    },
    connections: { c1: { connector: "test-bc:B50", qty: 2 }, c2: null },
  };
  const LEFT = { face: "+x", across_mm: -20 };
  const RIGHT = { face: "+x", across_mm: 20 };
  const COPIED: O = {
    bars: { b1: { b: [1200, 0, 0] }, b2: { a: [300, 0, 0], b: [300, 0, 520] }, b3: null },
    connections: { c1: { connector: EST }, c2: null },
    patterns: { pt1: { template: ["b2", "c1"], along: "b1", pitch_mm: 200, count: 3 } },
  };

  it("say each connector in words, and each place in full, and send nothing", async () => {
    await open(await project("G56", "a guess takes the room"));
    const m = await draw("c1");
    const line = get("connector-c1.k1").text;
    for (const part of ["c1.k1", "B50", "side assumed", "6 places on +x or -x fit", BOX]) {
      expect(line).toContain(part);
    }
    const places = connectorLines(m, "c1", "b2.a")[0]?.choices ?? [];
    expect(places).toHaveLength(6);
    for (const place of places) expect(line).toContain(place);
    await draw("c2");
    expect(get("connector-c2.k2").text).toContain(
      "+x: a hole is past b1's end; -x: its own bracket is there, two of its own places meet, and one would meet c1's at b2.a",
    );
    expect(sent).toEqual([]);
    expect((await view()).rev).toBe(m.rev);
  });

  it("show an item's notes whole, as plain text, with their values, and name its records", async () => {
    await open(await project("G56", COPIED));
    await draw("c1");
    const row = get("estimates-B38-EST");
    expect(row.text).toContain("c1.k1");
    expect(row.all((el) => el.localName === "dd").map((el) => el.text)).toEqual([
      `4 mm (3.8 to 4.2 mm)${LONG}`,
      "5 mm (4.5 to 5.5 mm)Read off a photo.",
    ]);
    expect(named("b")).toEqual([]);
    expect(page.body.all((el) => el.attrs.has("title"))).toEqual([]);
  });

  it("are none for a butt with no connector and no side, and explain a pin's seat alone", async () => {
    await open(await project("G56", { connections: { c1: { connector: null } } }));
    await draw("c1");
    expect(page.body.childNodes).toEqual([]);
    await close();
    await open(await project("G55"));
    await draw("c1");
    expect(get("connector-c1.k1").text).toContain("placed at its seat");
    expect(named("button", "select")).toEqual([]);
  });

  it.each([
    ["c1", "b2.a", "+x (world +X)", "c2"],
    ["c2", "b3.a", "-x (world -X)", "c1"],
  ])("clear %s's side that meets another's, in one step", async (id, end, side, other) => {
    await open(await project("G56", TWO));
    const before = await draw(id);
    expect(errors(before)).toEqual(["c1 connector_sides/b2.a/0", "c2 connector_sides/b3.a/0"]);
    // Derive's problem is below its own side, and describes the button that clears it.
    expect(get(`side-${end}-0`).text).toContain(side);
    const said = get(`problems-connector_sides/${end}/0`);
    expect(said.text).toContain(sideProblems(before, id)[0]?.message ?? "no problem");
    const button = get(`clear-${end}-0`);
    expect(button.text).toBe("Clear");
    expect(button.attrs.get("aria-label")).toBe(`Clear the side at ${end}: ${side}`);
    expect(button.attrs.get("aria-describedby")).toBe(said.attrs.get("id"));
    expect(get(`meets-${end}`).text).toBe(
      "If two chosen sides meet, clear either one, then choose another if AluKit lists any.",
    );

    const after = await click(`clear-${end}-0`, id);
    expect(sent).toEqual([clearing(id, null)]);
    expect(after.rev).toBe(before.rev + 1);
    // The other side is used now. It leaves this bracket one place, so there is none to choose.
    expect(errors(after)).toEqual([]);
    expect(statuses(after).sort()).toEqual(
      [`${id}.k1 placed fit`, `${other}.k1 placed chosen`].sort(),
    );
    expect(get(`connector-${id}.k1`).text).toContain(ONLY);
    expect(find(`clear-${end}-0`)).toBeUndefined();
    expect(find(`meets-${end}`)).toBeUndefined();
    expect(page.activeElement).toBe(get(`connectors-${end}`));

    await host?.undo("test");
    expect((await view()).doc).toEqual(before.doc);
    expect(errors(await view())).toEqual(errors(before));
  });

  it.each([0, 1])("clear side %i of two that meet at one end, and no other", async (index) => {
    await open(await project("G56", WIDE));
    const before = await draw("c1");
    expect(errors(before)).toEqual(["c1 connector_sides/b2.a/0", "c1 connector_sides/b2.a/1"]);
    expect(named("button").map((el) => el.attrs.get("aria-label"))).toEqual([
      "Clear side 1 of 2 at b2.a: +x, -20 mm across (world +X)",
      "Clear side 2 of 2 at b2.a: +x, 20 mm across (world +X)",
    ]);
    const after = await click(`clear-b2.a-${index}`, "c1");
    const left = { face: "+x", across_mm: index === 0 ? 20 : -20 };
    expect(sent).toEqual([clearing("c1", { "b2.a": [left] })]);
    expect(errors(after)).toEqual([]);
    expect(statuses(after)[0]).toBe("c1.k1 placed chosen");
    // Not on the other side's button: a second press must not clear that one too.
    expect(page.activeElement).toBe(get("connectors-b2.a"));
    await host?.undo("test");
    expect((await view()).doc).toEqual(before.doc);
  });

  it("show and clear the sides that nothing uses, wherever they are, and keep the rest", async () => {
    const saved = { "b2.a": ["+y", "-x", "+x"], "b9.b": ["+x"] };
    await open(await project("G56", ROOM, sides("c1", saved)));
    await draw("c1");
    // A face that isn't along the rail, two more sides than brackets, and another butt's end.
    for (const at of ["b2.a/0", "b2.a/1", "b2.a/2"]) {
      expect(get(`problems-connector_sides/${at}`).text).not.toBe("");
    }
    expect(get("side-b9.b-0").text).toContain("+x");
    expect(get("problems-connector_sides/b9.b").text).toContain("b9.b is not one of c1's ends");

    await click("clear-b2.a-0", "c1");
    expect(page.activeElement).toBe(get("connectors-b2.a"));
    await click("clear-b9.b-0", "c1");
    expect(sent).toEqual([
      clearing("c1", { "b2.a": ["-x", "+x"] }),
      clearing("c1", { "b9.b": null }),
    ]);
    // That end's rows are gone, so the focus is on the first that are left.
    expect(find("connectors-b9.b")).toBeUndefined();
    expect(page.activeElement).toBe(get("connectors-b2.a"));
  });

  it("show and clear a side of a butt with no connector, and keep the focus", async () => {
    const none = { connections: { c1: { connector: null } } };
    await open(await project("G56", sides("c1", { "b2.a": ["+x"] }), none));
    await draw("c1");
    expect(get("problems-connector_sides").text).toContain("c1 has no connector");
    await click("clear-b2.a-0", "c1");
    expect(sent).toEqual([clearing("c1", null)]);
    expect(page.activeElement.text).toBe("No sides are saved now.");
  });

  it("show a refusal below its own side alone, and give it the focus back", async () => {
    await open(await project("G56", WIDE));
    const before = await draw("c1");
    const refused = [{ code: "x", message: "refused, for a reason", field: "connector_sides" }];
    answer = { ok: false, failed: { index: 0, cmd: "setConnection", errors: refused } };
    expect((await click("clear-b2.a-1", "c1")).doc).toEqual(before.doc);
    expect(get("row-side-b2.a-1-errors").text).toContain("refused, for a reason");
    expect(find("row-side-b2.a-0-errors")).toBeUndefined();
    expect(page.activeElement).toBe(get("clear-b2.a-1"));
  });

  it("clear nothing on a page older than another's edit, and say so where it is", async () => {
    await open(await project("G56", WIDE));
    await draw("c1");
    // Another writer takes out the side this page clears, before this page has drawn that.
    const theirs = { "b2.a": [{ face: "+x", across_mm: -20 }] };
    const r = await host?.commands({ commands: clearing("c1", theirs) as never, source: "cli" });
    expect(r?.ok).toBe(true);
    const saved = (await view()).doc;
    const after = await click("clear-b2.a-1", "c1");
    expect(sent).toHaveLength(1);
    expect(after.doc).toEqual(saved);
    // Its row is gone now, so the refusal isn't lost, nor the focus.
    expect(find("side-b2.a-1")).toBeUndefined();
    expect(page.body.text).toContain("the project changed meanwhile");
    expect(page.activeElement).toBe(get("connectors-b2.a"));
    // What is drawn now can be cleared.
    await click("clear-b2.a-0", "c1");
    expect(sent[1]).toEqual(clearing("c1", null));
    expect(page.body.text).not.toContain("the project changed meanwhile");
  });

  // What another writer does, and where the side to clear is then.
  it.each<[string, unknown[], number]>([
    ["of these sides", clearing("c1", { "b2.a": [{ face: "+x", across_mm: 20 }] }), 0],
    ["of something else", [{ cmd: "setProject", args: { name: "Another name" } }], 1],
  ])("send the revision they show, so a later one %s refuses a clear", async (_, theirs, now) => {
    await open(await project("G56", WIDE));
    const shown = await draw("c1");
    const r = await host?.commands({ commands: theirs as never, source: "cli" });
    expect(r?.ok, JSON.stringify(r)).toBe(true);
    // The store has it before the rows do, but the rows' sides are still the older ones.
    const later = await view();
    model.value = later;
    await act(async () => {
      get("clear-b2.a-1").click();
      await vi.waitFor(() => expect(busy.value).toBe(false));
    });
    expect(sentAs).toEqual([{ source: "ui", baseRev: shown.rev, strict: true }]);
    expect(get("row-side-b2.a-1-errors").text).toContain("the project changed meanwhile");
    const kept = await view();
    expect([kept.rev, kept.doc]).toEqual([later.rev, later.doc]);

    // What is drawn now can be cleared, from its own revision.
    await draw("c1");
    const after = await click(`clear-b2.a-${now}`, "c1");
    expect(sentAs[1]).toEqual({ source: "ui", baseRev: later.rev, strict: true });
    expect(after.rev).toBe(later.rev + 1);
    await host?.undo("test");
    expect((await view()).doc).toEqual(later.doc);
  });

  it("send the revision of the document they show in a variant", async () => {
    const named = { variants: { list: { tall: {}, wide: {} }, default: "tall" } };
    await open(await project("G56", WIDE, named));
    const shown = await draw("c1", "wide");
    expect([shown.variant, shown.rev]).toEqual(["wide", 0]);
    await host?.commands({
      commands: [{ cmd: "setProject", args: { name: "Another name" } }],
      source: "cli",
    } as never);
    await click("clear-b2.a-1", "c1");
    expect(sentAs[0]).toEqual({ source: "ui", baseRev: 0, strict: true });
    expect((await view()).rev).toBe(1);
    // Each variant's model has the revision of the document it has, the same for all.
    const models = [await view(), await view("tall"), await view("wide")];
    expect(models.map((m) => [m.variant, m.rev, m.doc.name])).toEqual([
      ["tall", 1, "Another name"],
      ["tall", 1, "Another name"],
      ["wide", 1, "Another name"],
    ]);
    await draw("c1", "wide");
    await click("clear-b2.a-1", "c1");
    expect(sentAs[1]).toEqual({ source: "ui", baseRev: 1, strict: true });
    expect((await view("wide")).rev).toBe(2);
  });

  it("keep the focus when another's edit takes away the button that has it, and only then", async () => {
    await open(await project("G56", WIDE));
    await draw("c1");
    const theirs = { "b2.a": [{ face: "+x", across_mm: -20 }] };
    get("clear-b2.a-1").focus();
    await host?.commands({ commands: clearing("c1", theirs) as never, source: "cli" });
    await draw("c1");
    expect(page.activeElement).toBe(get("connectors-b2.a"));
    expect(sent).toEqual([]);
    // With the focus elsewhere on the page, or nowhere, it stays there.
    page.focused = undefined;
    await host?.undo("cli");
    await draw("c1");
    await host?.redo("cli");
    await draw("c1");
    expect(page.activeElement).toBe(page.body);
  });

  /** Another writer's edit of c1's sides, which this page has not drawn yet. */
  async function theyLeave(of: O | null): Promise<void> {
    const r = await host?.commands({ commands: clearing("c1", of) as never, source: "cli" });
    expect(r?.ok, JSON.stringify(r)).toBe(true);
  }
  /** What has the focus, by its test id: comparing the elements themselves prints them whole. */
  const focused = () => page.activeElement.attrs.get("data-testid");

  // The saved sides, the one whose button has the focus, what another writer leaves, and where
  // that side is then. Where it isn't there, or can't be told from another, the focus goes to the
  // end's connectors.
  it.each<[string, unknown[], number, unknown[], number | undefined]>([
    ["it is removed, and another takes its place", [LEFT, RIGHT], 0, [RIGHT], undefined],
    ["the one before it is removed", [LEFT, RIGHT], 1, [RIGHT], 0],
    ["one is put before it", [RIGHT], 0, [LEFT, RIGHT], 1],
    ["it and the one after it change places", [LEFT, RIGHT], 0, [RIGHT, LEFT], 1],
    ["it and the one before it change places", [LEFT, RIGHT], 1, [RIGHT, LEFT], 0],
    ["it is written another way", ["-x"], 0, [{ face: "-x", across_mm: 0 }], undefined],
    ["one the same as it is removed, and it was first", [LEFT, LEFT], 0, [LEFT], undefined],
    ["one the same as it is removed, and it was second", [LEFT, LEFT], 1, [LEFT], undefined],
    ["one the same as it is added", [LEFT], 0, [LEFT, LEFT], undefined],
    ["one of two others that are the same is removed", [LEFT, LEFT, RIGHT], 2, [LEFT, RIGHT], 1],
    ["it can't be used and is removed", ["+y", "-x"], 0, ["-x"], undefined],
    ["one before it that can't be used is removed", ["+y", "-x"], 1, ["-x"], 0],
    ["it can't be used and the one before it is removed", ["-x", "+y"], 1, ["+y"], 0],
  ])("never put the focus on another side's button when %s", async (_, from, index, to, now) => {
    await open(await project("G56", WIDE, sides("c1", { "b2.a": from })));
    await draw("c1");
    const button = get(`clear-b2.a-${index}`);
    button.focus();
    await theyLeave({ "b2.a": to });
    const m = await draw("c1");
    expect(focused()).toBe(now === undefined ? "connectors-b2.a" : `clear-b2.a-${now}`);
    expect(page.activeElement === button).toBe(now !== undefined);
    expect(sent).toEqual([]);
    // Pressing what has the focus clears that side, or nothing.
    await act(async () => {
      page.activeElement.click();
      await vi.waitFor(() => expect(busy.value).toBe(false));
    });
    const left = to.filter((_, i) => i !== now);
    expect(sent).toEqual(
      now === undefined ? [] : [clearing("c1", left.length > 0 ? { "b2.a": left } : null)],
    );
    expect((await view()).rev).toBe(now === undefined ? m.rev : m.rev + 1);
  });

  it.each<[string, unknown[], number, unknown[], string, string]>([
    ["it goes", [LEFT, RIGHT], 0, [RIGHT], "row-sides-errors", "connectors-b2.a"],
    ["one the same goes", [LEFT, LEFT], 0, [LEFT], "row-sides-errors", "connectors-b2.a"],
    ["it can't be used and goes", ["+y", "-x"], 0, ["-x"], "row-sides-errors", "connectors-b2.a"],
    ["it moves up", [LEFT, RIGHT], 1, [RIGHT], "row-side-b2.a-0-errors", "clear-b2.a-0"],
  ])("%s: a refusal stays by its side, or after the rows", async (_, from, index, to, at, on) => {
    for (const early of [false, true]) {
      await open(await project("G56", WIDE, sides("c1", { "b2.a": from })));
      await draw("c1");
      await theyLeave({ "b2.a": to });
      const { doc } = await view();
      sent = [];
      // The revision that it's refused for can be drawn before the answer comes, or after it.
      answering = early ? async () => void (await draw("c1")) : undefined;
      expect((await click(`clear-b2.a-${index}`, "c1")).doc).toEqual(doc);
      answering = undefined;
      expect(sent).toHaveLength(1);
      const when = early ? "drawn first" : "answered first";
      const refusals = page.body
        .all((el) => /^row-.*-errors$/.test(el.attrs.get("data-testid") ?? ""))
        .map((el) => el.attrs.get("data-testid"));
      expect(refusals, when).toEqual([at]);
      expect(get(at).text).toContain("the project changed meanwhile");
      expect(focused(), when).toBe(on);
      await act(() => render(null, page.body as never));
      await close();
    }
  });

  it("keep the focus when another writer clears the last side of a butt with no connector", async () => {
    const none = { connections: { c1: { connector: null } } };
    await open(await project("G56", sides("c1", { "b2.a": ["+x"] }), none));
    await draw("c1");
    get("clear-b2.a-0").focus();
    await theyLeave(null);
    await draw("c1");
    expect(page.activeElement.text).toBe("No sides are saved now.");
    // It's still there, with the focus, at the next revision.
    await draw("c1");
    expect(page.activeElement.text).toBe("No sides are saved now.");
    expect(sent).toEqual([]);
  });

  it("leave the focus where the person has moved it meanwhile", async () => {
    await open(await project("G56", WIDE));
    await draw("c1");
    const other = page.createElementNS("", "input");
    await act(async () => {
      get("clear-b2.a-0").click();
      page.body.insertBefore(other, null);
      other.focus();
      await vi.waitFor(() => expect(busy.value).toBe(false));
    });
    await draw("c1");
    expect(sent).toHaveLength(1);
    expect(page.activeElement).toBe(other);
    other.remove();
  });

  it("say that places at one end may not work together, and never that they fit", async () => {
    await open(await project("G56", SHARED, sides("c1", { "b2.a": [LEFT] })));
    const m = await draw("c1");
    const note = "each listed place is a possible side, but they may not all work together";
    expect(get("together-b2.a").text).toBe(note);
    const line = get("connector-c1.k2").text;
    expect(line).toContain("its choices are 4 places on +x and -x");
    expect(line).not.toMatch(/\bfits?\b/);
    const places = connectorLines(m, "c1", "b2.a")[1]?.choices ?? [];
    expect(places).toHaveLength(4);
    for (const place of places) expect(line).toContain(place);

    // A copy lists them too, so it says so too.
    await close();
    const copies = { pt1: { template: ["b2", "c1"], along: "b1", pitch_mm: 300, count: 2 } };
    const long = { bars: { b1: { b: [1500, 0, 0] } }, patterns: copies };
    await open(await project("G56", SHARED, long));
    const copied = await view();
    const copy = "c1@1";
    await act(() => render(h(CopyConnectors, { m: copied, id: copy }), page.body as never));
    expect(page.body.text).toContain(note);

    // One bracket at an end has no other's place to meet.
    await close();
    await open(await project("G56", ROOM));
    await draw("c1");
    expect(page.body.text).not.toContain(note);
  });

  it("show what derive says of a place that meets one saved for its end, and clear it alone", async () => {
    await open(await project("G56", SHARED, sides("c1", { "b2.a": [LEFT] })));
    const before = await draw("c1");
    expect(errors(before)).toEqual([]);
    // Saved as the app's own edit will save it. It is one of the places listed for c1.k2.
    const both = { "b2.a": [LEFT, RIGHT] };
    const r = await host?.commands({ commands: clearing("c1", both) as never, source: "ui" });
    expect(r?.ok).toBe(true);
    const m = await draw("c1");
    expect(errors(m)).toEqual(["c1 connector_sides/b2.a/0", "c1 connector_sides/b2.a/1"]);
    for (const p of sideProblems(m, "c1")) {
      expect(p.message).toContain("which is chosen too");
      expect(get(`problems-${p.field}`).text).toContain(p.message);
    }
    expect(get("side-b2.a-0").text).toContain("+x, -20 mm across (world +X)");
    expect(get("side-b2.a-1").text).toContain("+x, 20 mm across (world +X)");
    // Neither has a place listed now, so nothing is offered or said of any.
    expect(connectorLines(m, "c1", "b2.a").flatMap((l) => l.choices)).toEqual([]);
    expect(find("together-b2.a")).toBeUndefined();

    sent = [];
    const after = await click("clear-b2.a-1", "c1");
    expect(sent).toEqual([clearing("c1", { "b2.a": [LEFT] })]);
    expect(after.doc).toEqual(before.doc);
    expect(errors(after)).toEqual([]);
    expect(statuses(after)).toEqual(statuses(before));
  });

  it("show the state of a record that lists no place, and offer it none", async () => {
    await open(await project("G56", ROOM));
    const m = await view();
    // Made up: derive always lists an assumed record's own side.
    const connectors = (m.derived.connectors ?? []).map((r) =>
      r.status === "assumed" ? { ...r, choices: [] } : r,
    );
    const bare = { ...m, derived: { ...m.derived, connectors } };
    const w = (m.doc.connections as Record<string, O>).c1 ?? {};
    await act(() => render(h(ConnectorRows, { m: bare, id: "c1", w }), page.body as never));
    const line = get("connector-c1.k1").text;
    expect(line).toContain("side assumed");
    expect(line).toContain("Side: +x (world +X)");
    expect(line).toContain("no places are listed for it");
    expect(line).not.toContain("Places");
    expect(line).not.toContain("-x");
  });

  it("can't change anything while the project is read-only", async () => {
    await open(await project("G56", TWO));
    summary.value = { status: { readOnly: true } } as never;
    await draw("c1");
    expect(get("clear-b2.a-0").disabled).toBe(true);
    get("clear-b2.a-0").click();
    expect(sent).toEqual([]);
  });

  it("say a pattern copy's in the same words, with its estimates and no control", async () => {
    await open(await project("G56", COPIED));
    const m = await view();
    const copy = "c1@1";
    await act(() => render(h(CopyConnectors, { m, id: copy }), page.body as never));
    const record = "c1@1.k1";
    const line = get(`connector-${record}`).text;
    for (const part of ["side assumed", "+x or -x fits", "-x (world -X)", "are estimated"]) {
      expect(line).toContain(part);
    }
    expect(line).not.toMatch(/(choose|confirm) it/);
    expect(get("estimates-B38-EST").text).toContain(LONG);
    expect(named("button", "select", "input")).toEqual([]);
    await act(() => render(h(CopyConnectors, { m, id: "b2@1" }), page.body as never));
    expect(page.body.childNodes).toEqual([]);
  });
});
