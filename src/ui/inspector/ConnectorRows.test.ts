import { cp, rm } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { editJson, mergePatch, readJson, scratchFixtures } from "#core/testing.ts";
import type { Diagnostic, Model } from "../model.ts";
import { viewOf } from "../testing.ts";
import { connectorLines, estimatesOf, problemsAt, sideProblems } from "./ConnectorRows.tsx";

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
  });
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

let copies = 0;
/** A golden's project as the app is given it, changed by its own cases (by name) and patches. */
async function golden(name: string, ...changes: (string | O)[]): Promise<Model> {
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
  return viewOf(dir);
}

const ROOM = "a longer rail, with room on both sides";
const BOX = "box only, its shape isn't sourced";
const sides = (id: string, of: O): O => ({ connections: { [id]: { connector_sides: of } } });

describe("a connector's line", () => {
  it("says a placed one's item, side and shape, and gives no reason", async () => {
    expect(connectorLines(await golden("G56"), "c1", "b2.a")).toEqual([
      {
        id: "c1.k1",
        item: "B100",
        status: "ready",
        word: "placed",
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

  it("never says that places fit where they may not: clearance, and a conflict of one or two", async () => {
    const cases = [
      ["a held bracket takes nothing", "c1", "b2.a", 1],
      ["a place beside a clash, after round 1", "c3", "b2.b", 1],
      ["a conflicting choice beside its own place", "c1", "b2.a", 2],
    ] as const;
    for (const [name, id, end, places] of cases) {
      const [line] = connectorLines(await golden("G56", name), id, end, "below");
      expect(line, name).toMatchObject({ status: "warn", word: "side assumed" });
      expect(line?.choices.length, name).toBe(places);
      expect(line?.why?.replace("don't all fit", ""), name).not.toMatch(/\bfits?\b/);
      expect(line?.why, name).toContain(places === 1 ? "; confirm it below" : "; choose it below");
    }
    const held = connectorLines(await golden("G56", cases[0][0]), "c1", "b2.a")[0];
    expect(held?.reaches).toBe("its box reaches p1; its real shape may clear it");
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
