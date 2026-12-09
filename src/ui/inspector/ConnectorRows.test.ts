import { cp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { editJson, mergePatch, readJson, scratchFixtures } from "#core/testing.ts";
import { capture } from "../../cli/testing.ts";
import type { ProjectHost } from "../../server/host.ts";
import type { Diagnostic, Model } from "../model.ts";
import { busy, model, summary } from "../store.ts";
import { viewOf } from "../testing.ts";
import { sharesEnd } from "../viewport/words.ts";
import {
  ConnectorRows,
  CopyConnectors,
  connectorLines,
  connectorModel,
  estimatesOf,
  problemsAt,
  sideProblems,
} from "./ConnectorRows.tsx";
import { type FakeElement, FakePage } from "./fake-page.ts";
import { SelectedFields } from "./SelectedFields.tsx";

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
/** What the test catalog's items are drawn as: it gives no surface (2026-12-07). */
const STEEL = "drawn as steel: its catalog doesn't say what it is made of";
/**
 * The minus sign that the words write for a face's or a world direction's minus (the designer
 * review's finding 8). The golden cases' posts look along the world's axes: +x along +X, +y +Y.
 */
const M = "−";
/** A post's side, its world direction first, then the face its document saves. */
const PX = (bar = "b2") => `world +X face of ${bar} (+x)`;
const MX = (bar = "b2") => `world ${M}X face of ${bar} (${M}x)`;
/** As the side's list says them: its world direction's sign first, as a keyboard types it. */
const LIST_PX = "+X face of b2 (+x)";
const LIST_MX = "-X face of b2 (-x)";
const sides = (id: string, of: O): O => ({ connections: { [id]: { connector_sides: of } } });

/**
 * Derive's problem with a side as its row shows it: without the field's name, which the row
 * already says (the designer review's finding 10).
 */
const underRow = (message = "no problem"): string => {
  const lead = "connector_sides: ";
  expect(message.startsWith(lead), message).toBe(true);
  return `error ${message.slice(lead.length)}`;
};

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
        side: PX(),
        choices: [],
        shape: BOX,
        made: STEEL,
        context: false,
      },
    ]);
  });

  // Its places are listed once, under Places (the designer review's finding 10).
  it("says that a side is assumed, why, and each place it could take", async () => {
    expect(connectorLines(await golden("G56", ROOM), "c1", "b2.a")).toEqual([
      {
        id: "c1.k1",
        item: "B100",
        status: "warn",
        word: "side assumed",
        why: "each listed place fits",
        side: PX(),
        choices: [PX(), MX()],
        shape: BOX,
        made: STEEL,
        context: false,
      },
    ]);
  });

  // The designer review's finding 10: B38-HEAD has no rule that places it, so nothing is drawn.
  it("says that a connector with no place isn't drawn, whatever its shape would be", async () => {
    const seat = { b2: { a: [300, 0, 0], b: [300, 0, 520] } };
    const head = { connections: { c1: { connector: "test-bc:B38-HEAD" } } };
    const [line, ...rest] = connectorLines(await golden("G52", { bars: seat }, head), "c1", "b2.a");
    expect(rest).toEqual([]);
    expect(line).toMatchObject({ word: "not placed", shape: "not drawn, as it isn't placed" });
  });

  // The designer review's finding 2: G52's post mid-span, with a bar through each place's box.
  it("says what each place's box reaches, in its line and in the side's list, and none fits", async () => {
    const through = (x: number): O => ({ item: "test-bc:Q40", a: [x, -100, 70], b: [x, 100, 70] });
    const m = await golden("G52", "the post mid-span", {
      bars: { b4: through(370), b5: through(230) },
    });
    const places = [`${PX()}, its box reaches b4`, `${MX()}, its box reaches b5`];
    // Places say what its box reaches at its own place, so the line beside its shape doesn't say
    // it again (the designer's re-check).
    expect(connectorLines(m, "c1", "b2.a")).toEqual([
      {
        id: "c1.k1",
        item: "B100",
        status: "warn",
        word: "side assumed",
        side: PX(),
        choices: places,
        shape: BOX,
        made: STEEL,
        reaches: "its real shape may clear b4",
        context: false,
      },
    ]);
    const w = (m.doc.connections as Record<string, O>).c1 ?? {};
    const [end] = connectorModel(m, "c1", w).ends;
    expect(end?.rows[0]?.choice?.places.map((p) => p.words)).toEqual([
      `${LIST_PX}, its box reaches b4`,
      `${LIST_MX}, its box reaches b5`,
    ]);
  });

  it("gives every place in full, and its reason names none of them", async () => {
    const [line] = connectorLines(await golden("G56", "a guess takes the room"), "c1", "b2.a");
    expect(line?.why).toBe("each listed place fits");
    // Across a ±x face is along the post's y, world Y: -40 is 40 mm toward −Y.
    expect(line?.choices).toEqual([
      `${PX()}, 40 mm toward ${M}Y`,
      `${PX()}, at its middle`,
      `${PX()}, 40 mm toward +Y`,
      `${MX()}, 40 mm toward ${M}Y`,
      `${MX()}, at its middle`,
      `${MX()}, 40 mm toward +Y`,
    ]);
  });

  it("never says that places fit where they may not: clearance, and a conflict", async () => {
    const cases = [
      ["a held bracket takes nothing", "c1", "b2.a"],
      ["a place beside a clash, after round 1", "c3", "b2.b"],
    ] as const;
    for (const [name, id, end] of cases) {
      const [line] = connectorLines(await golden("G56", name), id, end);
      expect(line, name).toMatchObject({ status: "warn", word: "side assumed" });
      expect(line?.choices.length, name).toBe(1);
      expect(line?.why?.replace("don't all fit", ""), name).not.toMatch(/\bfits?\b/);
      // The row's own select is the choice, so its words ask for none.
      expect(line?.why, name).not.toMatch(/(choose|confirm) it/);
    }
    // A bracket beside a conflicting saved side is never guessed into its place.
    const conflicting = await golden("G56", "a conflicting choice beside its own place");
    expect(
      connectorLines(conflicting, "c1", "b2.a").map((l) => [l.word, l.why, l.choices]),
    ).toEqual([
      ["not placed", "+x at -20.00 meets c2's at b3.a, which is chosen too", []],
      [
        "not placed",
        "+x: a place chosen there meets another, and two of its own places meet; -x: a hole is past b1's end",
        [],
      ],
    ]);
    // Its only place says what its box reaches, so the line beside its shape doesn't again.
    const held = connectorLines(await golden("G56", cases[0][0]), "c1", "b2.a")[0];
    expect(held?.choices).toEqual([`${PX()}, its box reaches p1`]);
    expect(held?.reaches).toBe("its real shape may clear p1");
  });

  it("never says a conflict's places fit, or that one is the only one, where it lists three", async () => {
    const [chosen, guess] = connectorLines(await golden("G56", GUESSED), "c2", "b3.a");
    const choices = [
      `${PX("b3")}, 20 mm toward ${M}Y`,
      `${PX("b3")}, 20 mm toward +Y`,
      `${MX("b3")}, 20 mm toward +Y`,
    ];
    expect(chosen).toMatchObject({ word: "placed, side chosen", choices });
    expect(guess).toMatchObject({
      status: "warn",
      word: "side assumed",
      side: choices[2],
      choices,
    });
    expect(guess?.why).toBe("the connectors near it don't all fit");
    expect(guess?.why).not.toContain("only side left");
  });

  it("says how far across beside a blocked place, and away from the centre", async () => {
    // c2's saved bracket is in the way of c1's +x at -20.
    expect(connectorLines(await golden("G56", BLOCKED), "c1", "b2.a")[0]).toMatchObject({
      side: `${PX()}, 20 mm toward +Y`,
      choices: [
        `${PX()}, 20 mm toward +Y`,
        `${MX()}, 20 mm toward ${M}Y`,
        `${MX()}, 20 mm toward +Y`,
      ],
    });
    expect(connectorLines(await golden("G54", "a handed bracket"), "c1", "b2.a")[0]).toMatchObject({
      word: "placed",
      side: `${PX()}, 20 mm toward ${M}Y`,
      choices: [],
    });
  });

  it("says that a side was chosen, and still gives the other places", async () => {
    const m = await golden("G56", ROOM, sides("c1", { "b2.a": ["-x"] }));
    expect(connectorLines(m, "c1", "b2.a")[0]).toMatchObject({
      status: "ready",
      word: "placed, side chosen",
      side: MX(),
      choices: [PX(), MX()],
    });
    expect(connectorLines(m, "c1", "b2.a")[0]).not.toHaveProperty("why");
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
      },
    });
    const [line] = connectorLines(fit, "c2", "b3.b");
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
    expect(connectorLines(await golden("G55"), "c1", "b2.a")).toEqual([
      {
        id: "c1.k1",
        item: "QC40",
        status: "ready",
        word: "placed at its seat",
        choices: [],
        shape: "head and 3.79 mm of its neck; the rest isn't sourced",
        made: STEEL,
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
      why: "each listed place fits",
      side: PX("b2@1"),
      choices: [PX("b2@1"), MX("b2@1")],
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
        how: "estimated",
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

  it("gives a sourced shape's measured sizes, each with its range and where it came from", async () => {
    const m = await golden("G56", estimated);
    const drawing = m.display.connectors[EST];
    if (!drawing) throw new Error("B38-EST has no drawing");
    const note = "measured on p. 9's vector drawing, ±0.05 mm";
    const sourced: Model = {
      ...m,
      display: {
        ...m.display,
        connectors: {
          [EST]: {
            ...drawing,
            fidelity: "parametric",
            estimated: [],
            measured: [{ field: "shape/stand_mm", value: 6, low: 5.95, high: 6.05, note }],
          },
        },
      },
    };
    expect(estimatesOf(sourced, "c1")).toEqual([
      {
        item: "B38-EST",
        how: "measured",
        records: ["c1.k1"],
        list: [{ name: "standing leg's thickness", value: "6 mm (5.95 to 6.05 mm)", note }],
      },
    ]);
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

// The rows themselves, drawn by Preact on a stand-in page, with the app's real edits sent to a
// real host.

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
  /**
   * Uses a control, and waits for the answer to what that sends. The rows are drawn meanwhile, as
   * on a page, with their controls off until then: `act` would hold that back until the end.
   */
  async function use(control: () => void): Promise<void> {
    control();
    await vi.waitFor(() => expect(busy.value).toBe(false));
    await act(() => {});
  }
  /** Clicks, waits for what it sends to be answered, and draws the revision that comes of it. */
  async function click(testid: string, connection: string): Promise<Model> {
    await use(() => get(testid).click());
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
    for (const part of ["c1.k1", "B50", "side assumed", "each listed place fits", BOX]) {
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
    ["c1", "b2.a", PX(), "c2"],
    ["c2", "b3.a", MX("b3"), "c1"],
  ])("clear %s's side that meets another's, in one step", async (id, end, side, other) => {
    await open(await project("G56", TWO));
    const before = await draw(id);
    expect(errors(before)).toEqual(["c1 connector_sides/b2.a/0", "c2 connector_sides/b3.a/0"]);
    // Derive's problem is below its own side, and describes the button that clears it.
    expect(get(`side-${end}-0`).text).toContain(side);
    const said = get(`problems-connector_sides/${end}/0`);
    expect(said.text).toBe(underRow(sideProblems(before, id)[0]?.message));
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
      `Clear side 1 of 2 at b2.a: ${PX()}, 20 mm toward ${M}Y`,
      `Clear side 2 of 2 at b2.a: ${PX()}, 20 mm toward +Y`,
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
    const saved = { "b2.a": ["+y", "-x", "+x"], "b3.b": ["+x"] };
    await open(await project("G56", ROOM, sides("c1", saved)));
    await draw("c1");
    // A face that isn't along the rail, two more sides than brackets, and an end that isn't c1's.
    for (const at of ["b2.a/0", "b2.a/1", "b2.a/2"]) {
      expect(get(`problems-connector_sides/${at}`).text).not.toBe("");
    }
    expect(get("side-b3.b-0").text).toContain("+x");
    expect(get("problems-connector_sides/b3.b").text).toContain("b3.b is not one of c1's ends");

    await click("clear-b2.a-0", "c1");
    expect(page.activeElement).toBe(get("connectors-b2.a"));
    await click("clear-b3.b-0", "c1");
    expect(sent).toEqual([
      clearing("c1", { "b2.a": ["-x", "+x"] }),
      clearing("c1", { "b3.b": null }),
    ]);
    // That end's rows are gone, so the focus is on the first that are left.
    expect(find("connectors-b3.b")).toBeUndefined();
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
    // Its button is gone now, so the refusal isn't lost, nor the focus.
    expect(find("clear-b2.a-1")).toBeUndefined();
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
    await use(() => get("clear-b2.a-1").click());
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
    await use(() => page.activeElement.click());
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

  it("put the focus on the end that a revision brings back, from the line that says no sides are saved", async () => {
    const none = { connections: { c1: { connector: null } } };
    await open(await project("G56", sides("c1", { "b2.a": ["+x"] }), none));
    await draw("c1");
    await click("clear-b2.a-0", "c1");
    expect(page.activeElement.text).toBe("No sides are saved now.");
    // Undone from elsewhere: the line goes, and the end comes back.
    await host?.undo("test");
    await draw("c1");
    expect(focused()).toBe("connectors-b2.a");
  });

  it("give the focus back to a Clear that another request turned off, once that is answered", async () => {
    await open(await project("G56", WIDE));
    await draw("c1");
    get("clear-b2.a-0").focus();
    // Every control is off until the other request is answered, and the page takes the focus.
    await act(() => {
      busy.value = true;
    });
    expect(get("clear-b2.a-0").disabled).toBe(true);
    expect(focused()).toBeUndefined();
    await act(() => {
      busy.value = false;
    });
    expect(focused()).toBe("clear-b2.a-0");
  });

  it("leave the focus where the person has moved it meanwhile", async () => {
    await open(await project("G56", WIDE));
    await draw("c1");
    const other = page.createElementNS("", "input");
    await use(() => {
      get("clear-b2.a-0").click();
      page.body.insertBefore(other, null);
      other.focus();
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
    // Listed once, under Places (the designer review's finding 10).
    expect(line).not.toContain("its choices are");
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
      expect(get(`problems-${p.field}`).text).toBe(underRow(p.message));
    }
    expect(get("side-b2.a-0").text).toContain(`${PX()}, 20 mm toward ${M}Y`);
    expect(get("side-b2.a-1").text).toContain(`${PX()}, 20 mm toward +Y`);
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
    expect(line).toContain(`Side: ${PX()}`);
    expect(line).toContain("no places are listed for it");
    expect(line).not.toContain("Places");
    expect(line).not.toMatch(/[-−]x/);
  });

  it("can't change anything while the project is read-only", async () => {
    await open(await project("G56", TWO));
    summary.value = { status: { readOnly: true } } as never;
    await draw("c1");
    expect(get("clear-b2.a-0").disabled).toBe(true);
    get("clear-b2.a-0").click();
    expect(sent).toEqual([]);
  });

  /** A place as a select's value: its face, how far across, and whether its face has others. */
  const place = (face: string, across = 0, several = false) =>
    JSON.stringify([face, across, several]);
  const selects = () => named("select").map((el) => el.attrs.get("data-testid"));
  /** A select's options: each one's value and words, and whether it can be chosen. */
  const options = (id: string) =>
    (find(id)?.all((el) => el.localName === "option") ?? []).map(
      (el) => [el.value, el.text, !el.disabled] as const,
    );
  /** Chooses, waits for the answer to what that sends, and draws the revision that comes of it. */
  async function choose(id: string, value: string, connection: string): Promise<Model> {
    expect(selects()).toContain(id);
    await use(() => get(id).choose(value));
    return draw(connection);
  }
  const savedAt = (m: Model, id: string, end: string) =>
    (m.doc.connections as Record<string, { connector_sides?: O }>)[id]?.connector_sides?.[end];
  /** The places of an end's brackets that stand where they were chosen to, in their order. */
  const chosenAt = (m: Model, end: string) =>
    (m.derived.connectors ?? []).flatMap((r) =>
      r.end === end && r.status === "placed" && r.by === "chosen" ? [r.side] : [],
    );
  const brackets = (item: string, qty: number | null): O => ({
    connections: { c1: { connector: `test-bc:${item}`, qty } },
  });
  const BEHIND = { face: "-x", across_mm: 20 };

  describe("choosing a side", () => {
    type Choice = {
      from: (string | O)[];
      id?: string;
      end?: string;
      index?: number;
      to: string;
      /** The end's whole list as it is sent, and the place that must be chosen then. */
      sent: string;
      at: O;
    };
    const cases: [string, Choice][] = [
      [
        "its face's only place, by the face alone",
        { from: [ROOM], to: place("-x"), sent: '["-x"]', at: { face: "-x", across_mm: 0 } },
      ],
      [
        "one of its face's places, with how far across",
        {
          from: [SHARED, brackets("B38", null)],
          to: place("+x", 20, true),
          sent: '[{"face":"+x","across_mm":20}]',
          at: RIGHT,
        },
      ],
      [
        "its face's only open place, with how far across, as another is blocked",
        {
          from: [BLOCKED],
          to: place("+x", 20, true),
          sent: '[{"face":"+x","across_mm":20}]',
          at: RIGHT,
        },
      ],
      [
        "another place, instead of a saved one",
        {
          from: [ROOM, sides("c1", { "b2.a": [{ face: "-x", across_mm: 0 }] })],
          to: place("+x"),
          sent: '["+x"]',
          at: { face: "+x", across_mm: 0 },
        },
      ],
      [
        "another place, instead of one that can't be used",
        {
          from: [SHARED, sides("c1", { "b2.a": ["+x"] })],
          to: place("-x", 20, true),
          sent: '[{"face":"-x","across_mm":20}]',
          at: BEHIND,
        },
      ],
      [
        "a second one, beside the first as it was saved",
        {
          from: [SHARED, sides("c1", { "b2.a": [{ across_mm: -20, face: "+x" }] })],
          index: 1,
          to: place("-x", 20, true),
          sent: '[{"across_mm":-20,"face":"+x"},{"face":"-x","across_mm":20}]',
          at: BEHIND,
        },
      ],
      [
        "the first of two, and the second stays",
        {
          from: [SHARED, sides("c1", { "b2.a": [LEFT, BEHIND] })],
          to: place("+x", 20, true),
          sent: '[{"face":"+x","across_mm":20},{"face":"-x","across_mm":20}]',
          at: RIGHT,
        },
      ],
      [
        "a guess's place in a set that can't all fit",
        {
          from: [GUESSED],
          id: "c2",
          end: "b3.a",
          index: 1,
          to: place("-x", 20, true),
          sent: '[{"face":"+x","across_mm":-20},{"face":"-x","across_mm":20}]',
          at: BEHIND,
        },
      ],
    ];

    it.each(cases)("saves %s, as the CLI does", async (_, c) => {
      const { id = "c1", end = "b2.a", index = 0 } = c;
      const dir = await project("G56", ...c.from);
      const copy = `${dir}-cli`;
      await cp(dir, copy, { recursive: true });
      await open(dir);
      const before = await draw(id);
      expect(options(`choose-${end}-${index}`).map(([value]) => value)).toContain(c.to);
      expect(sent).toEqual([]);

      const after = await choose(`choose-${end}-${index}`, c.to, id);
      const text = `[{"cmd":"setConnection","args":{"id":"${id}","set":{"connector_sides":{"${end}":${c.sent}}}}}]`;
      expect(sent.map((x) => JSON.stringify(x))).toEqual([text]);
      expect(sentAs).toEqual([{ source: "ui", baseRev: before.rev, strict: true }]);
      expect(after.rev).toBe(before.rev + 1);
      expect(JSON.stringify(savedAt(after, id, end))).toBe(c.sent);
      // It stands there, for certain, and nothing is wrong that wasn't.
      expect(chosenAt(after, end)).toContainEqual(c.at);
      expect(errors(after).filter((e) => e.startsWith(`${id} `))).toEqual([]);
      expect(find(`choose-${end}-${index}`)?.value).toBe(c.to);

      // The same text gives the same file, byte for byte.
      const done = await capture(["do", copy, text]);
      expect(done.code, done.err).toBe(0);
      const file = (at: string) => readFile(join(at, "alukit.json"), "utf8");
      expect(await file(copy)).toBe(await file(dir));

      await host?.undo("test");
      expect((await view()).doc).toEqual(before.doc);
    });

    it.each<[string, unknown]>([
      ["its face", "-x"],
      ["its face and how far across", { face: "-x", across_mm: 0 }],
    ])("shows a face's only place as chosen, saved as %s, and keeps that", async (_, saved) => {
      await open(await project("G56", ROOM, sides("c1", { "b2.a": [saved] })));
      const before = await draw("c1");
      expect(find("choose-b2.a-0")?.value).toBe(place("-x"));
      // Neither opening it nor choosing the same place again sends anything.
      const same = await choose("choose-b2.a-0", place("-x"), "c1");
      expect(sent).toEqual([]);
      expect([same.rev, same.doc]).toEqual([before.rev, before.doc]);

      // As the first of two, its place isn't offered again, and it stays as it's saved.
      await close();
      const two = { connections: { c1: { qty: 2 } } };
      await open(await project("G56", ROOM, two, sides("c1", { "b2.a": [saved] })));
      await draw("c1");
      expect(options("choose-b2.a-1")).toEqual([
        ["", `Settled by AluKit: ${LIST_PX}`, true],
        [place("+x"), LIST_PX, true],
        [place("-x"), `${LIST_MX}, chosen for side 1`, false],
      ]);
      await choose("choose-b2.a-1", place("-x"), "c1");
      expect(sent).toEqual([]);
      const after = await choose("choose-b2.a-1", place("+x"), "c1");
      expect(JSON.stringify(sent)).toBe(
        JSON.stringify([clearing("c1", { "b2.a": [saved, "+x"] })]),
      );
      expect(chosenAt(after, "b2.a")).toHaveLength(2);
    });

    it("says what AluKit does now, and whether it's a guess, only where a record shows it", async () => {
      const says = (id: string) => options(id)[0]?.[1];
      await open(await project("G56", SHARED));
      await draw("c1");
      expect(selects()).toEqual(["choose-b2.a-0", "choose-b2.a-1"]);
      // Whether it's a guess comes first, so a closed list too narrow for the rest still shows it
      // (the designer review's finding 6); then how far across, as places share each face (the
      // designer's re-check, 4c).
      expect(says("choose-b2.a-0")).toBe(`Guessed by AluKit: 20 mm toward -Y on the ${LIST_PX}`);
      expect(says("choose-b2.a-1")).toBe(`Guessed by AluKit: 20 mm toward -Y on the ${LIST_MX}`);
      // One is saved: what AluKit would choose in its place isn't known.
      await choose("choose-b2.a-0", place("+x", -20, true), "c1");
      expect(says("choose-b2.a-0")).toBe("AluKit will choose");
      expect(says("choose-b2.a-1")).toBe(`Guessed by AluKit: 20 mm toward -Y on the ${LIST_MX}`);
      // One can't be used, so nothing says which record is whose.
      await close();
      await open(await project("G56", SHARED, sides("c1", { "b2.a": ["+x"] })));
      await draw("c1");
      expect(says("choose-b2.a-0")).toBe("AluKit will choose");
      expect(says("choose-b2.a-1")).toBe("AluKit will choose");
      // One has no place now.
      await close();
      await open(await project("G56", WIDE, sides("c1", { "b2.a": [LEFT] })));
      await draw("c1");
      expect(says("choose-b2.a-1")).toBe("AluKit's choice: none, as it can't be placed now");
    });

    it("says what leaving a side to AluKit clears with it, before it does", async () => {
      const three = { "b2.a": [LEFT, BEHIND, RIGHT] };
      await open(await project("G56", SHARED, brackets("B38", 3), sides("c1", three)));
      const before = await draw("c1");
      // Each select is its own saved side's, though the records are in the order of their places.
      expect(chosenAt(before, "b2.a")).toEqual([LEFT, RIGHT, BEHIND]);
      expect(selects().map((id) => find(id ?? "")?.value)).toEqual([
        place("+x", -20, true),
        place("-x", 20, true),
        place("+x", 20, true),
      ]);
      const warned = (i: number, words: string | undefined) => {
        const note = find(`also-clears-b2.a-${i}`);
        expect(note?.text).toBe(words);
        const told = get(`choose-b2.a-${i}`).attrs.get("aria-describedby")?.split(" ") ?? [];
        expect(told).toEqual(note ? [note.attrs.get("id")] : []);
      };
      warned(0, "AluKit's choice here also clears sides 2 and 3.");
      warned(1, "AluKit's choice here also clears side 3.");
      warned(2, undefined);
      expect(options("choose-b2.a-0")[0]).toEqual([
        "",
        "AluKit will choose, and clear sides 2 and 3",
        true,
      ]);
      expect(options("choose-b2.a-2")[0]).toEqual(["", "AluKit will choose", true]);

      // Clear takes out its own side alone; AluKit's choice takes the ones after it too.
      await click("clear-b2.a-1", "c1");
      await host?.undo("test");
      await draw("c1");
      const after = await choose("choose-b2.a-1", "", "c1");
      await host?.undo("test");
      await draw("c1");
      await choose("choose-b2.a-0", "", "c1");
      expect(sent).toEqual([
        clearing("c1", { "b2.a": [LEFT, RIGHT] }),
        clearing("c1", { "b2.a": [LEFT] }),
        clearing("c1", null),
      ]);
      expect(chosenAt(after, "b2.a")).toEqual([LEFT]);
      await host?.undo("test");
      expect((await view()).doc).toEqual(before.doc);
    });

    it("names a side past the brackets there are, when leaving one to AluKit clears it", async () => {
      await open(await project("G56", ROOM, sides("c1", { "b2.a": ["-x", "+x", "+y"] })));
      await draw("c1");
      expect(selects()).toEqual(["choose-b2.a-0"]);
      expect(get("also-clears-b2.a-0").text).toBe(
        "AluKit's choice here also clears sides 2 and 3.",
      );
      // Those have a Clear, and no choice. Their problems are below them.
      for (const [i, words] of [PX(), "world +Y face of b2 (+y)"].entries()) {
        expect(get(`side-b2.a-${i + 1}`).text).toContain(words);
        expect(get(`clear-b2.a-${i + 1}`).disabled).toBe(false);
        expect(get(`problems-connector_sides/b2.a/${i + 1}`).text).toContain("has 1 bracket");
      }
      await choose("choose-b2.a-0", "", "c1");
      expect(sent).toEqual([clearing("c1", null)]);
    });

    it("chooses a side only once the ones before it are, and says so", async () => {
      await open(await project("G56", SHARED, brackets("B38", 3)));
      await draw("c1");
      const off = () => selects().map((id) => find(id ?? "")?.disabled);
      expect(off()).toEqual([false, true, true]);
      expect(find("waits-b2.a-0")).toBeUndefined();
      for (const i of [1, 2]) {
        const why = get(`waits-b2.a-${i}`);
        expect(why.text).toBe("Choose side 1 first.");
        expect(get(`choose-b2.a-${i}`).attrs.get("aria-describedby")).toBe(why.attrs.get("id"));
      }
      await choose("choose-b2.a-0", place("-x", 20, true), "c1");
      expect(off()).toEqual([false, false, true]);
      expect(get("waits-b2.a-2").text).toBe("Choose side 2 first.");
    });

    it("keeps a side that isn't a listed place in view, chosen, and offers it no more", async () => {
      await open(await project("G56", SHARED, sides("c1", { "b2.a": ["+x"] })));
      const m = await draw("c1");
      const select = find("choose-b2.a-0");
      const own = options("choose-b2.a-0").find(([value]) => value === select?.value);
      // Said as the list's other options say theirs (call 172), so it reads as one of them.
      expect(own?.slice(1)).toEqual([`${LIST_PX}, not one of these places`, false]);
      const problem = sideProblems(m, "c1")[0];
      expect(problem?.message).toContain("needs an across_mm");
      const said = get("problems-connector_sides/b2.a/0");
      expect(said.text).toBe(underRow(problem?.message));
      expect(select?.attrs.get("aria-describedby")).toBe(said.attrs.get("id"));
      await click("clear-b2.a-0", "c1");
      expect(sent).toEqual([clearing("c1", null)]);
    });

    it("says what each select and Clear is for", async () => {
      const name = (id: string) => find(id)?.attrs.get("aria-label");
      await open(await project("G56", ROOM, sides("c1", { "b2.a": ["-x"] })));
      await draw("c1");
      expect(name("choose-b2.a-0")).toBe("Side at b2.a");
      expect(name("clear-b2.a-0")).toBe(`Clear the side at b2.a: ${MX()}`);
      await close();
      await open(await project("G56", SHARED, sides("c1", { "b2.a": [LEFT] })));
      await draw("c1");
      expect(name("choose-b2.a-0")).toBe("Side 1 of 2 at b2.a");
      expect(name("choose-b2.a-1")).toBe("Side 2 of 2 at b2.a");
      expect(name("clear-b2.a-0")).toBe(`Clear side 1 of 2 at b2.a: ${PX()}, 20 mm toward ${M}Y`);
      expect(find("clear-b2.a-1")).toBeUndefined();
    });

    it("says exactly what derive does when a choice meets its end's other, and each can be changed", async () => {
      await open(await project("G56", WIDE, sides("c1", { "b2.a": [LEFT] })));
      const before = await draw("c1");
      expect(errors(before)).toEqual([]);
      expect(get("together-b2.a").text).toContain("they may not all work together");
      const both = await choose("choose-b2.a-1", place("+x", 20, true), "c1");
      expect(sent).toEqual([clearing("c1", { "b2.a": [LEFT, RIGHT] })]);
      const meets = (a: string, b: string) =>
        `b2.a's side +x at ${a} meets its own on +x at ${b}, which is chosen too, so its bracket is not drawn`;
      const want = [meets("-20.00", "20.00"), meets("20.00", "-20.00")];
      expect(sideProblems(both, "c1").map((d) => [d.field, d.message])).toEqual(
        want.map((text, i) => [`connector_sides/b2.a/${i}`, `connector_sides: ${text}`]),
      );
      // Under its row, without the field's name, which the row already says (the designer
      // review's finding 10).
      for (const [i, text] of want.entries()) {
        expect(get(`problems-connector_sides/b2.a/${i}`).text).toBe(`error ${text}`);
      }
      // Nothing is listed while they meet, so each has a Clear, and the focus has a place to be.
      expect(selects()).toEqual([]);
      expect(page.activeElement).toBe(get("connectors-b2.a"));

      // Clear the first, and the place it had can be chosen again.
      const one = await click("clear-b2.a-0", "c1");
      expect(errors(one)).toEqual([]);
      const again = await choose("choose-b2.a-1", place("+x", -20, true), "c1");
      expect(sent.slice(1)).toEqual([
        clearing("c1", { "b2.a": [RIGHT] }),
        clearing("c1", { "b2.a": [RIGHT, LEFT] }),
      ]);
      expect(errors(again)).toHaveLength(2);
      for (const doc of [one.doc, both.doc, before.doc]) {
        await host?.undo("test");
        expect((await view()).doc).toEqual(doc);
      }
    });

    const seat = { b2: { a: [300, 0, 0], b: [300, 0, 520] } };
    const c1 = (of: O): O => ({ connections: { c1: of } });
    /** Every state whose record lists no place, each with a side saved as well. */
    const none: [string, string, (string | O)[]][] = [
      ["placed fit", "G52", []],
      ["placed seat", "G55", []],
      ["unplaced no-rule", "G52", [{ bars: seat }, c1({ connector: "test-bc:B38-HEAD" })]],
      ["unplaced unresolved", "G52", [{ bars: { b2: { a: [300, 200, 0], b: [300, 200, 520] } } }]],
      [
        "unplaced body",
        "G52",
        [{ bars: seat }, c1({ through: { body: "test-bc:B38", at: [285, 0, 0] } })],
      ],
      [
        "unplaced end-face",
        "G52",
        [{ bars: { b2: { a: [600, 0, 0], b: [1100, 0, 0] } } }, c1({ through: "b1.b" })],
      ],
      [
        "unplaced fit",
        "G52",
        [{ bars: { b2: { ...seat.b2, item: "test-bc:O40" } } }, c1({ connector: "test-bc:B38" })],
      ],
      ["unplaced lifted", "G52", [{ bars: seat }, c1({ spacer_mm: 5 })]],
      ["unplaced angled", "G53", ["a 45 degree brace"]],
      ["unplaced turned", "G53", ["the post not rolled"]],
      ["unplaced no-side", "G52", ["the post 5 off the rail's groove"]],
      ["unplaced clash", "G56", [TWO, sides("c1", { "b2.a": ["+x"] })]],
      ["unplaced counted", "G55", ["two counted in one place"]],
      ["unplaced no-seat", "G55", ["the post off the groove"]],
    ];
    it.each(none)("offers nothing when %s, and its side can go", async (state, from, changes) => {
      const saved = from === "G56" ? "+x" : "-x";
      await open(await project(from, sides("c1", { "b2.a": [saved] }), ...changes));
      const m = await draw("c1");
      expect(statuses(m).filter((s) => s.startsWith("c1.k1 "))).toEqual([`c1.k1 ${state}`]);
      expect(selects()).toEqual([]);
      const certain = state === "placed fit" ? ONLY : "placed at its seat";
      for (const r of m.derived.connectors ?? []) {
        if (r.connection !== "c1") continue;
        const why = r.status === "unplaced" ? r.text : certain;
        expect(get(`connector-${r.id}`).text).toContain(why);
      }
      // The saved side is still there to see and to clear, whatever derive says of it.
      expect(get("side-b2.a-0").text).toContain(saved.replace("-", M));
      const after = await click("clear-b2.a-0", "c1");
      expect(sent).toEqual([clearing("c1", null)]);
      expect(savedAt(after, "c1", "b2.a")).toBeUndefined();
    });

    it("offers nothing at an end whose bar doesn't exist, in the joint or not", async () => {
      for (const ends of [["b2.a"], ["b2.a", "b9.a"]]) {
        const gone = c1({ ends, connector_sides: { "b9.a": ["+x"] } });
        await open(await project("G56", ROOM, gone));
        const m = await draw("c1");
        expect((m.doc.bars as O).b9).toBeUndefined();
        expect(selects()).toEqual(["choose-b2.a-0"]);
        expect(get("side-b9.a-0").text).toContain("+x");
        expect(find("clear-b9.a-0")).toBeUndefined();
        expect(get("clear-missing").disabled).toBe(false);
        await act(() => render(null, page.body as never));
        await close();
      }
    });

    it.each<[string, boolean, string, unknown[]]>([
      ["a place, on an older page", false, place("-x"), ["-x"]],
      ["a place, with the store ahead", true, place("-x"), ["-x"]],
      ["AluKit's choice, on an older page", false, "", []],
      ["AluKit's choice, with the store ahead", true, "", []],
    ])("refuses %s, changes nothing, and says why below it", async (_, ahead, to, list) => {
      await open(await project("G56", ROOM, sides("c1", { "b2.a": ["+x"] })));
      const shown = await draw("c1");
      await theyLeave({ "b3.a": ["+x"] });
      const theirs = await view();
      if (ahead) model.value = theirs;
      expect(selects()).toContain("choose-b2.a-0");
      const select = get("choose-b2.a-0");
      await use(() => select.choose(to));
      expect(sentAs).toEqual([{ source: "ui", baseRev: shown.rev, strict: true }]);
      const now = await view();
      expect([now.rev, now.doc]).toEqual([theirs.rev, theirs.doc]);
      expect(get("row-side-b2.a-0-errors").text).toContain("the project changed meanwhile");
      // It shows what is saved, not what was refused, and has the focus: waited for, as the rows
      // give it back in an effect once the answer is drawn.
      expect(select.value).toBe(place("+x"));
      // The wait passes at the first look that finds the focus there, so it can't see an effect
      // still on Preact's after-paint timer then, which could move the focus on
      // (docs/notes/butt-connectors-3d.md, "Separate findings", a follow-up).
      await vi.waitFor(() => expect(focused()).toBe("choose-b2.a-0"));

      // On the new revision it's done, with the other's side as they left it.
      await draw("c1");
      const done = await choose("choose-b2.a-0", to, "c1");
      const kept = { ...(list.length > 0 ? { "b2.a": list } : {}), "b3.a": ["+x"] };
      expect((done.doc.connections as { c1: O }).c1.connector_sides).toEqual(kept);
      expect(find("row-side-b2.a-0-errors")).toBeUndefined();
      await host?.undo("test");
      expect((await view()).doc).toEqual(theirs.doc);
    });

    it("never saves a place from a list that has changed since, and says why", async () => {
      await open(await project("G56", BLOCKED));
      await draw("c1");
      const old = place("+x", 20, true);
      const values = () => options("choose-b2.a-0").map(([value]) => value);
      expect(values()).toContain(old);
      // Another writer moves c2's bracket in front of that place, while the list is open.
      const moved = { "b3.a": [{ face: "-x", across_mm: 20 }] };
      const r = await host?.commands({ commands: clearing("c2", moved) as never, source: "cli" });
      expect(r?.ok, JSON.stringify(r)).toBe(true);
      const m = await draw("c1");
      expect(values()).not.toContain(old);
      expect(values()).toContain(place("+x", -20, true));
      await act(() => get("choose-b2.a-0").change(old));
      expect(sent).toEqual([]);
      expect(get("row-side-b2.a-0-errors").text).toContain(
        "that place is not listed for b2.a now: its places may have changed",
      );
      expect(get("choose-b2.a-0").value).toBe("");
      expect((await view()).rev).toBe(m.rev);
    });

    it("shows a refusal exactly as the server words it", async () => {
      await open(await project("G56", ROOM));
      await draw("c1");
      const message = "connector_sides/b9.b: there is no bar b9";
      const refused = [{ code: "ref", message, field: "connector_sides/b9.b" }];
      answer = { ok: false, failed: { index: 0, cmd: "setConnection", errors: refused } };
      await choose("choose-b2.a-0", place("-x"), "c1");
      const said = get("row-side-b2.a-0-errors").text;
      expect(said).toBe(`refused connector_sides/b9.b ${message}`);
    });

    it("can't be used while a command runs or the project is read-only", async () => {
      await open(await project("G56", SHARED, sides("c1", { "b2.a": [LEFT] })));
      await draw("c1");
      const off = () => named("select", "button").map((el) => el.disabled);
      expect(off()).toEqual([false, false, false]);
      let during: boolean[] = [];
      answering = async () => {
        during = off();
        get("choose-b2.a-0").choose(place("-x", 20, true));
      };
      await choose("choose-b2.a-1", place("-x", -20, true), "c1");
      answering = undefined;
      expect(during).toEqual([true, true, true]);
      expect(sent).toHaveLength(1);

      summary.value = { status: { readOnly: true } } as never;
      await draw("c1");
      expect(off()).toEqual([true, true, true, true]);
      get("choose-b2.a-0").choose(place("-x", 20, true));
      get("clear-b2.a-0").click();
      expect(sent).toHaveLength(1);
    });

    // A browser may or may not take the focus from a select while its edit is sent.
    describe.each([false, true])("when a disabled select keeps the focus: %s", (keeps) => {
      const start = async (...changes: (string | O)[]) => {
        page.keepsDisabled = keeps;
        await open(await project("G56", ...changes));
        return draw("c1");
      };

      it("keeps the focus on its own select, or on its end's connectors once that has gone", async () => {
        await start(SHARED);
        await choose("choose-b2.a-0", place("+x", -20, true), "c1");
        expect(focused()).toBe("choose-b2.a-0");
        await choose("choose-b2.a-1", place("-x", 20, true), "c1");
        expect(focused()).toBe("choose-b2.a-1");
        await choose("choose-b2.a-0", place("+x", 20, true), "c1");
        expect(focused()).toBe("choose-b2.a-0");
        await choose("choose-b2.a-0", "", "c1");
        expect(focused()).toBe("choose-b2.a-0");
        expect(get("choose-b2.a-0").value).toBe("");
        // These two meet, so no place is listed.
        await choose("choose-b2.a-0", place("+x", 20, true), "c1");
        await choose("choose-b2.a-1", place("+x", -20, true), "c1");
        expect(focused()).toBe("connectors-b2.a");
      });

      it("never puts the focus on another side's select", async () => {
        await start(SHARED, sides("c1", { "b2.a": [LEFT, BEHIND] }));
        expect(selects()).toEqual(["choose-b2.a-0", "choose-b2.a-1"]);
        get("choose-b2.a-0").focus();
        await theyLeave({ "b2.a": [BEHIND] });
        await draw("c1");
        expect(focused()).toBe("connectors-b2.a");
        // A side that stays keeps it, wherever it is now.
        get("choose-b2.a-0").focus();
        await theyLeave({ "b2.a": [LEFT, BEHIND] });
        await draw("c1");
        expect(focused()).toBe("choose-b2.a-1");
        // One that AluKit has doesn't turn into one that another writer has saved.
        await theyLeave({ "b2.a": [LEFT] });
        await draw("c1");
        expect(focused()).toBe("connectors-b2.a");
        get("choose-b2.a-1").focus();
        await theyLeave({ "b2.a": [LEFT, BEHIND] });
        await draw("c1");
        expect(focused()).toBe("connectors-b2.a");
        // Nor into one that waits.
        await theyLeave({ "b2.a": [LEFT] });
        await draw("c1");
        get("choose-b2.a-1").focus();
        await theyLeave(null);
        await draw("c1");
        expect(get("choose-b2.a-1").disabled).toBe(true);
        expect(focused()).toBe("connectors-b2.a");
        expect(sent).toEqual([]);
      });

      it("goes on with the focus as before, after an edit that another writer takes back at once", async () => {
        await start(SHARED, sides("c1", { "b2.a": [LEFT, BEHIND] }));
        answering = async () => void (await host?.undo("cli"));
        await choose("choose-b2.a-1", place("-x", -20, true), "c1");
        answering = undefined;
        expect(focused()).toBe("connectors-b2.a");
        // The next revision takes away what has the focus, and that is still seen to.
        get("choose-b2.a-1").focus();
        await theyLeave({ "b2.a": [LEFT] });
        await draw("c1");
        expect(focused()).toBe("connectors-b2.a");
      });
    });
  });

  // An edit that writes the butt is refused while any of these is left, so they go together.
  describe("sides saved for bars that don't exist", () => {
    let dir: string;
    /** c1 with these sides: only a file edited by hand can have a missing bar's. */
    async function start(of: O, ...changes: (string | O)[]): Promise<Model> {
      dir = await project("G56", ROOM, sides("c1", of), ...changes);
      await open(dir);
      return draw("c1");
    }
    /** Another such edit of the file, which the host takes in as its watcher does. */
    async function byHand(of: O): Promise<void> {
      const { rev } = await view();
      await editJson(
        join(dir, "alukit.json"),
        (doc: { connections: { c1: { connector_sides: O } } }) => {
          doc.connections.c1.connector_sides = of;
        },
      );
      await host?.checkFiles();
      const now = await view();
      expect([now.rev, saved(now)]).toEqual([rev + 1, of]);
    }
    const saved = (m: Model) =>
      (m.doc.connections as { c1: { connector_sides?: O } }).c1.connector_sides;
    /** The revision and the document, as text: in its order too. */
    const exactly = (m: Model) => [m.rev, JSON.stringify(m.doc)];
    const buttons = () => named("button").map((el) => el.attrs.get("data-testid"));
    const button = (): FakeElement => {
      expect(buttons()).toContain("clear-missing");
      return get("clear-missing");
    };
    /** All that a person can do here: each button that says it clears one, while it's there. */
    async function clearThem(): Promise<Model> {
      const used = new Set<string | undefined>();
      for (;;) {
        const at = named("button")
          .filter((el) => /\bb(8|9|10)\.[ab]\b/.test(el.attrs.get("aria-label") ?? el.text))
          .map((el) => el.attrs.get("data-testid"))
          .find((id) => !used.has(id));
        if (at === undefined) return view();
        used.add(at);
        await click(at, "c1");
      }
    }
    const QTY = [{ cmd: "setConnection", args: { id: "c1", set: { qty: 1 } } }];
    const cli = (commands: unknown) =>
      host?.commands({ commands: commands as never, source: "cli" });

    it.each<[string, O, O, string]>([
      ["several sides of one end", { "b9.a": ["+x", "-x"] }, { "b9.a": ["-x"] }, "b9"],
      ["the sides of two bars", { "b9.a": ["+x"], "b8.a": ["-x"] }, { "b9.a": null }, "b8"],
    ])("clears %s in one step, as one at a time is refused", async (_, of, one, bar) => {
      const before = await start(of);
      const copy = `${dir}-cli`;
      await cp(dir, copy, { recursive: true });
      const field = `connector_sides/${bar}.a`;
      const message = `${field}: there is no bar ${bar}`;
      expect(await cli(clearing("c1", one))).toMatchObject({
        ok: false,
        failed: { index: 0, errors: [{ code: "ref", entity: "c1", field, refs: [bar], message }] },
      });
      expect(await cli(QTY)).toMatchObject({ ok: false });
      expect(exactly(await view())).toEqual(exactly(before));

      const after = await clearThem();
      expect(saved(after), "after each button that clears one").toBeUndefined();
      expect(sent).toEqual([clearing("c1", null)]);
      expect(sentAs).toEqual([{ source: "ui", baseRev: before.rev, strict: true }]);
      expect(after.rev).toBe(before.rev + 1);
      expect(errors(after)).toEqual([]);
      // The same text gives the same file, byte for byte.
      const done = await capture(["do", copy, JSON.stringify(sent[0])]);
      expect(done.code, done.err).toBe(0);
      const file = (at: string) => readFile(join(at, "alukit.json"), "utf8");
      expect(await file(copy)).toBe(await file(dir));

      await host?.undo("test");
      expect(JSON.stringify((await view()).doc)).toBe(JSON.stringify(before.doc));
      await host?.redo("test");
      expect(await cli(QTY)).toMatchObject({ ok: true });
    });

    const clearReal = () => click("clear-b2.a-0", "c1");
    const chooseReal = () => choose("choose-b2.a-0", place("-x"), "c1");
    it.each<[string, () => Promise<Model>, O, O | undefined]>([
      ["clearing", clearReal, { "b2.a": ["-x"] }, undefined],
      ["choosing", chooseReal, {}, { "b2.a": ["-x"] }],
    ])("lets %s a real end's side work, refused until then", async (_, edit, real, to) => {
      const before = await start({ ...real, "b9.a": ["+x", "-x"] });
      expect(exactly(await edit())).toEqual(exactly(before));
      const field = "connector_sides/b9.a";
      expect(get("row-side-b2.a-0-errors").text).toBe(
        `refused ${field} ${field}: there is no bar b9`,
      );

      sent = [];
      const after = await clearThem();
      const only = Object.keys(real).length === 0;
      expect(saved(after), "after each button that clears one").toEqual(only ? undefined : real);
      expect(sent).toEqual([clearing("c1", only ? null : { "b9.a": null })]);
      expect(after.rev).toBe(before.rev + 1);
      await host?.undo("test");
      expect(JSON.stringify((await view()).doc)).toBe(JSON.stringify(before.doc));

      await host?.redo("test");
      await draw("c1");
      const done = await edit();
      expect(find("row-side-b2.a-0-errors")).toBeUndefined();
      expect(saved(done)).toEqual(to);
    });

    it("says what it clears, and keeps every other side as it's written", async () => {
      const real = { "b3.b": ["+x"], "b2.a": [{ across_mm: 0, face: "-x" }] };
      const missing = { "b10.a": ["+x"], "b9.a": ["-x", { across_mm: 0, face: "+x" }] };
      const before = await start({ ...missing, ...real });
      // Each is still shown, with derive's problem with it, and so is one for a bar that exists.
      // A bar that doesn't exist faces no world direction.
      for (const [at, words] of [
        ["b9.a-0", `${M}x face of b9`],
        ["b9.a-1", "+x face of b9, at its middle"],
        ["b10.a-0", "+x face of b10"],
      ]) {
        expect(get(`side-${at}`).text).toContain(words);
      }
      // In derive's words, without the field's name (the designer review's finding 10).
      for (const end of ["b9.a", "b10.a", "b3.b"]) {
        expect(get(`problems-connector_sides/${end}`).text).toBe(
          `error ${end} is not one of c1's ends, so its sides are not used`,
        );
      }
      expect(buttons().sort()).toEqual(["clear-b2.a-0", "clear-b3.b-0", "clear-missing"]);
      expect(button().text).toBe("Clear 3 sides saved for b9.a and b10.a");
      const why = get("missing-why");
      expect(why.text).toBe(
        "b9 and b10 don't exist. Changes to c1 are refused while these sides are saved.",
      );
      expect(button().attrs.get("aria-describedby")).toBe(why.attrs.get("id"));

      // Until then, the one for a bar that exists is refused, in the server's words.
      expect(exactly(await click("clear-b3.b-0", "c1"))).toEqual(exactly(before));
      for (const bar of ["b9", "b10"]) {
        expect(get("row-side-b3.b-0-errors").text).toContain(
          `connector_sides/${bar}.a: there is no bar ${bar}`,
        );
      }
      const after = await click("clear-missing", "c1");
      expect(JSON.stringify(sent[1])).toBe(
        JSON.stringify(clearing("c1", { "b9.a": null, "b10.a": null })),
      );
      const kept = Object.entries(saved(before) ?? {}).filter(([end]) => end in real);
      expect(JSON.stringify(saved(after))).toBe(JSON.stringify(Object.fromEntries(kept)));
      expect(buttons()).not.toContain("clear-missing");
      await click("clear-b3.b-0", "c1");
      expect(saved(await view())).toEqual({ "b2.a": real["b2.a"] });
    });

    it("names one side, and each bar once", async () => {
      await start({ "b9.a": ["+x"] });
      expect(button().text).toBe("Clear 1 side saved for b9.a");
      expect(get("missing-why").text).toBe(
        "b9 doesn't exist. Changes to c1 are refused while this side is saved.",
      );
      await byHand({ "b9.b": ["+x"], "b9.a": ["+x"] });
      await draw("c1");
      expect(button().text).toBe("Clear 2 sides saved for b9.a and b9.b");
      expect(get("missing-why").text).toContain("b9 doesn't exist.");
    });

    it.each<[string, O, string | undefined]>([
      ["it can't be derived", { bars: { b3: { a: [700, 0, 0], b: [700, 0, 0] } } }, undefined],
      [
        "this variant hasn't got it",
        { bars: { b3: { not_in: ["short"] } }, variants: { list: { full: {}, short: {} } } },
        "short",
      ],
    ])("keeps a side's own button if its bar exists, though %s", async (_, change, variant) => {
      dir = await project("G56", ROOM, sides("c1", { "b3.a": ["+x"], "b9.a": ["+x"] }), change);
      await open(dir);
      const m = await draw("c1", variant);
      expect(Object.keys(m.doc.bars as O)).toContain("b3");
      expect(Object.keys(m.derived.bars)).not.toContain("b3");
      expect(buttons()).toEqual(["clear-b3.a-0", "clear-missing"]);
      expect(button().text).toBe("Clear 1 side saved for b9.a");
      const after = await click("clear-missing", "c1");
      expect(saved(after)).toEqual({ "b3.a": ["+x"] });
      await click("clear-b3.a-0", "c1");
      expect(sent).toEqual([clearing("c1", { "b9.a": null }), clearing("c1", null)]);
      expect(saved(await view())).toBeUndefined();
    });

    it("offers no place at a missing bar's end, even if its record lists some", async () => {
      const m = await golden("G56", ROOM);
      const w = (m.doc.connections as { c1: O }).c1;
      const offered = () =>
        connectorModel(m, "c1", w).ends.flatMap((e) =>
          e.rows.flatMap((r) => (r.choice ? [`${e.end} ${r.choice.places.length}`] : [])),
        );
      expect(offered()).toEqual(["b2.a 2"]);
      // Made up: derive lists no place for a bar that isn't there. These are b2's, from before.
      delete (m.doc.bars as O).b2;
      expect(offered()).toEqual([]);
    });

    // Another writer adds a side at a real end. This page would clear the whole field.
    describe.each<[string, () => Promise<void>, boolean]>([
      ["beside it, by hand", () => byHand({ "b9.a": ["+x"], "b2.a": ["-x"] }), true],
      ["and clears it", () => theyLeave({ "b9.a": null, "b2.a": ["-x"] }), false],
    ])("when another writer saves a side %s", (_, change, stays) => {
      it.each([
        ["on an older page", false],
        ["with the store ahead", true],
      ])("clears nothing, says why, and keeps the focus, %s", async (_, ahead) => {
        const shown = await start({ "b9.a": ["+x"] });
        const pressed = button();
        await change();
        const theirs = await view();
        if (ahead) model.value = theirs;
        await use(() => pressed.click());
        expect(sent).toEqual([clearing("c1", null)]);
        expect(sentAs).toEqual([{ source: "ui", baseRev: shown.rev, strict: true }]);
        expect(exactly(await view())).toEqual(exactly(theirs));
        const refusals = () =>
          ["row-missing-errors", "row-sides-errors"].filter((at) =>
            find(at)?.text.includes("the project changed meanwhile"),
          );
        expect(refusals()).toEqual(["row-missing-errors"]);
        // Waited for, as the rows give the focus back in an effect once the answer is drawn. The
        // wait passes at the first look that finds it there, so it can't see an effect still on
        // Preact's after-paint timer then, which could move it on (see the wait above).
        await vi.waitFor(() => expect(focused()).toBe("clear-missing"));

        // Drawn again, the refusal is still by the button, or after the rows once that has gone.
        await draw("c1");
        expect(buttons().includes("clear-missing")).toBe(stays);
        expect(refusals()).toEqual([stays ? "row-missing-errors" : "row-sides-errors"]);
        // As above, blind to an effect still on Preact's after-paint timer when it passes.
        await vi.waitFor(() => expect(focused()).toBe(stays ? "clear-missing" : "connectors-b2.a"));
        if (!stays) return;
        const after = await click("clear-missing", "c1");
        expect(sent[1]).toEqual(clearing("c1", { "b9.a": null }));
        expect(saved(after)).toEqual({ "b2.a": ["-x"] });
        expect(find("row-missing-errors")).toBeUndefined();
      });
    });

    it("never keeps the focus once it would clear something else", async () => {
      await start({ "b2.a": ["-x"], "b9.a": ["+x"] });
      const first = button();
      first.focus();
      await byHand({ "b2.a": ["+x"], "b9.a": ["+x"] });
      await draw("c1");
      expect(focused()).toBe("clear-missing");
      expect(page.activeElement === first).toBe(true);
      await byHand({ "b2.a": ["+x"], "b9.a": ["+x", "-x"] });
      await draw("c1");
      expect(button().text).toBe("Clear 2 sides saved for b9.a");
      expect(focused()).toBe("connectors-b9.a");
      button().focus();
      await byHand({ "b2.a": ["+x"] });
      await draw("c1");
      expect(focused()).toBe("connectors-b2.a");
      expect(sent).toEqual([]);
    });

    it("puts the focus on an end that is left, when a revision takes away the one that has it", async () => {
      await start({ "b2.a": ["-x"], "b9.a": ["+x"] });
      get("connectors-b9.a").focus();
      expect(focused()).toBe("connectors-b9.a");
      await byHand({ "b2.a": ["-x"] });
      await draw("c1");
      expect(find("connectors-b9.a")).toBeUndefined();
      expect(focused()).toBe("connectors-b2.a");
    });

    it.each([false, true])(
      "puts the focus on what is left, or back when refused (a disabled button keeps it: %s)",
      async (keeps) => {
        page.keepsDisabled = keeps;
        await start({ "b2.a": ["-x"], "b9.a": ["+x", "-x"] });
        button();
        await click("clear-missing", "c1");
        expect(focused()).toBe("connectors-b2.a");
        await act(() => render(null, page.body as never));
        await close();

        await start({ "b9.a": ["+x"] }, { connections: { c1: { connector: null } } });
        button();
        const errors = [{ code: "x", message: "refused, for a reason" }];
        answer = { ok: false, failed: { index: 0, cmd: "setConnection", errors } };
        await click("clear-missing", "c1");
        answer = undefined;
        expect(get("row-missing-errors").text).toBe("refused  refused, for a reason");
        expect(focused()).toBe("clear-missing");
        await click("clear-missing", "c1");
        expect(page.activeElement.text).toBe("No sides are saved now.");
      },
    );

    it.each<[string, O, string, string]>([
      ["hole_faces name a missing bar", { hole_faces: { "b7.a": "+x" } }, "hole_faces/b7.a", "b7"],
      ["ends name it", { ends: ["b2.a", "b9.a"] }, "ends/1", "b9"],
    ])("shows a refusal as the server words it, when its %s", async (_, more, field, bar) => {
      const before = await start({ "b9.a": ["+x"] }, { connections: { c1: more } });
      button();
      const after = await click("clear-missing", "c1");
      expect(sent).toEqual([clearing("c1", null)]);
      expect(exactly(after)).toEqual(exactly(before));
      expect(get("row-missing-errors").text).toBe(
        `refused ${field} ${field}: there is no bar ${bar}`,
      );
      expect(focused()).toBe("clear-missing");
    });

    it("can't be used while a command runs or the project is read-only", async () => {
      await start({ "b9.a": ["+x", "-x"] });
      button();
      let during: boolean | undefined;
      answering = async () => {
        during = get("clear-missing").disabled;
        get("clear-missing").click();
      };
      await click("clear-missing", "c1");
      answering = undefined;
      expect(during).toBe(true);
      expect(sent).toHaveLength(1);
      await host?.undo("test");
      summary.value = { status: { readOnly: true } } as never;
      await draw("c1");
      expect(button().disabled).toBe(true);
      button().click();
      expect(sent).toHaveLength(1);
    });
  });

  it("say a pattern copy's in the same words, with its estimates and no control", async () => {
    await open(await project("G56", COPIED));
    const m = await view();
    const copy = "c1@1";
    await act(() => render(h(CopyConnectors, { m, id: copy }), page.body as never));
    const record = "c1@1.k1";
    const line = get(`connector-${record}`).text;
    for (const part of ["side assumed", "each listed place fits", MX("b2@1"), "are estimated"]) {
      expect(line).toContain(part);
    }
    expect(line).not.toMatch(/(choose|confirm) it/);
    expect(get("estimates-B38-EST").text).toContain(LONG);
    expect(named("button", "select", "input")).toEqual([]);
    await act(() => render(h(CopyConnectors, { m, id: "b2@1" }), page.body as never));
    expect(page.body.childNodes).toEqual([]);
  });

  it("show a pattern copy's in the inspector's fields, under their own heading", async () => {
    // The test above draws them alone; here they come as the inspector shows a copy, through its
    // fields (SelectedFields.tsx), which is the only place that puts them on the page.
    await open(await project("G56", COPIED));
    const m = await view();
    const copy = "c1@1";
    await act(() => {
      model.value = m;
      render(h(SelectedFields, { m, ids: [copy] }), page.body as never);
    });
    const table = get("copy-connectors");
    const section = table.parentNode;
    expect(section?.localName).toBe("section");
    const heading = section?.childNodes[0] as FakeElement | undefined;
    expect([heading?.localName, heading?.text]).toEqual(["h3", "Connectors"]);
    const row = get("row-connectors-b2@1.a");
    const line = get(`connector-${copy}.k1`);
    expect(table.all((el) => el === row)).toEqual([row]);
    expect(row.all((el) => el === line)).toEqual([line]);
    expect(line.text).toContain("side assumed");
  });
});
