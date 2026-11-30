import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { ConnectorItem } from "#catalog/schema/items.ts";
import type { ItemSource } from "../items.ts";
import { openProject } from "../project/open.ts";
import { FIXTURES, mergePatch } from "../testing.ts";
import { type Derived, derive } from "./derive.ts";

/**
 * Where the connectors that butts count stand (bc; docs/notes/butt-connectors-3d-plan.md §2).
 * G52 to G57 work the poses, words and records by hand; these tests are for what a golden can't
 * show: the rule at its edges, what it must not read or change, and edits to a chosen side.
 */

/** The items of `test-bc`, which G56's document names. */
let items: ItemSource;
beforeAll(async () => {
  const project = await openProject(join(FIXTURES, "golden-gen", "G56"));
  expect(project.diagnostics).toEqual([]);
  items = project.items;
});

type Json = Record<string, unknown>;

/** A 600 rail along X and a post on it at x = 300, both 40 x 40, with one connector between. */
function joint(connector: string, patch: Json = {}): Json {
  return mergePatch(
    {
      schema: "alukit.project/1",
      name: "joint",
      catalogs: ["../../catalogs/test-bc"],
      bars: {
        b1: { item: "test-bc:Q40", a: [0, 0, 0], b: [600, 0, 0] },
        b2: { item: "test-bc:Q40", a: [300, 0, 0], b: [300, 0, 520] },
      },
      connections: {
        c1: { type: "butt", through: "b1", ends: ["b2.a"], connector: `test-bc:${connector}` },
      },
    },
    patch,
  ) as Json;
}

const rail = (item: string): Json => ({ bars: { b1: { item: `test-bc:${item}` } } });
const post = (item: string): Json => ({ bars: { b2: { item: `test-bc:${item}` } } });
const all = (...patches: Json[]): Json => patches.reduce((a, b) => mergePatch(a, b) as Json, {});

/** The same items, with some changed: what a document can name beyond the fixture catalog. */
function changed(extra: Record<string, (from: ItemSource) => ConnectorItem>): ItemSource {
  return {
    ...items,
    item: (ref) => {
      const make = extra[ref];
      if (!make) return items.item(ref);
      return { ok: true, id: ref, item: make(items) } as ReturnType<ItemSource["item"]>;
    },
  };
}

function connectorOf(from: ItemSource, id: string): ConnectorItem {
  const found = from.item(id);
  if (!found.ok || found.item.kind !== "connector") throw new Error(`${id} is no connector`);
  return found.item;
}

/** Errors, as code, entity, field and message. */
function errors(d: Derived): string[] {
  return d.diagnostics
    .filter((x) => x.severity === "error")
    .map((x) => `${x.code} ${x.entity}${x.field ? ` ${x.field}` : ""}: ${x.message}`);
}

/** What became of each record: its status, and why. */
function outcomes(d: Derived): string[] {
  return d.connectors.map((c) => {
    const why = c.status === "placed" ? c.by : c.status === "assumed" ? c.why : c.reason;
    return `${c.id} ${c.status} ${why}`;
  });
}

describe("a corner bracket's legs each fit their own bar's system (bc 1, §2.1 check 5)", () => {
  /** A post under the rail, its bracket held by the fastener of the post above. */
  const below = (held: boolean): Json => ({
    bars: { b3: { item: "test-bc:Q40", a: [300, 0, -520], b: [300, 0, 0] } },
    connections: {
      c2: {
        type: "butt",
        through: "b1",
        ends: ["b3.b"],
        connector: "test-bc:B38",
        ...(held ? { held_by: "c1" } : {}),
      },
    },
  });
  const misfit = (item: string, ...bars: string[]) =>
    `${item} fits test-bc:s40q, and each leg is fixed in its own bar's grooves: ${bars.join(" and ")}`;

  it("refuses a through bar of another system that another butt's fastener holds", () => {
    // Its holes line up with O40's grooves, which are Q40's: only its system is wrong.
    const d = derive(joint("R-HOLD", all(rail("O40"), below(true))), items);
    expect(errors(d)).toEqual([]);
    expect(d.connectors).toEqual([
      expect.objectContaining({
        id: "c2.k1",
        status: "unplaced",
        reason: "fit",
        text: misfit("test-bc:B38", "b1 is a test-bc:s40o"),
        refs: ["b1"],
      }),
    ]);
    // Derive says it when nothing holds the bar, so it is held that derive went by.
    const loose = derive(joint("R-HOLD", all(rail("O40"), below(false))), items);
    expect(errors(loose)).toEqual([
      "fit c2 connector: test-bc:B38 fits test-bc:s40q; b1 is a test-bc:s40o, and no fastener set of the connector sets a sleeve in it",
    ]);
  });

  it("places it in the same joint of the right system, as the rule has it", () => {
    const d = derive(joint("R-HOLD", below(true)), items);
    expect(errors(d)).toEqual([]);
    expect(outcomes(d)).toEqual(["c2.k1 assumed sides"]);
    const short = all(below(true), { bars: { b1: { b: [320, 0, 0] } } });
    expect(outcomes(derive(joint("R-HOLD", short), items))).toEqual(["c2.k1 placed fit"]);
  });

  it("refuses one that a screw through it holds, and takes the right system", () => {
    const d = derive(joint("B38-SCREW", rail("O40")), items);
    expect(errors(d)).toEqual([]);
    expect(outcomes(d)).toEqual(["c1.k1 unplaced fit"]);
    const right = derive(joint("B38-SCREW"), items);
    expect(errors(right)).toEqual([]);
    expect(outcomes(right)).toEqual(["c1.k1 assumed sides"]);
  });

  it("refuses one whose set has a sleeve for its bore, and takes the right system", () => {
    // A bar hollow enough for a sleeve has no grooves, so no valid joint could place a bracket
    // on it. On a grooved bar, derive still passes over the system, and says something else.
    const sleeve = (b1: string) => [
      `fit c1 connector: a sleeve of test-bc:RHS40 needs a hollow through bar (RHS or tube); b1 is test-bc:${b1}`,
    ];
    const d = derive(joint("B38-SLEEVE", rail("O40")), items);
    expect(errors(d)).toEqual(sleeve("O40"));
    expect(outcomes(d)).toEqual(["c1.k1 unplaced fit"]);
    const right = derive(joint("B38-SLEEVE"), items);
    expect(errors(right)).toEqual(sleeve("Q40"));
    expect(outcomes(right)).toEqual(["c1.k1 assumed sides"]);
    const hollow = derive(joint("B38-SLEEVE", rail("RHS40")), items);
    expect(errors(hollow)).toEqual([]);
    expect(hollow.connectors).toEqual([
      expect.objectContaining({
        reason: "fit",
        text: misfit("test-bc:B38-SLEEVE", "b1 is test-bc:RHS40, of no system"),
      }),
    ]);
  });

  it("refuses a butting bar of another system, and one of none", () => {
    const d = derive(joint("B38", post("O40")), items);
    expect(errors(d)).toEqual([
      "fit c1 connector: test-bc:B38 fits test-bc:s40q; b2 is a test-bc:s40o",
    ]);
    expect(d.connectors).toEqual([
      expect.objectContaining({
        reason: "fit",
        text: misfit("test-bc:B38", "b2 is a test-bc:s40o"),
        refs: ["b2"],
      }),
    ]);
    const none = derive(joint("B38", post("QBLOCK-80")), items);
    expect(none.connectors).toEqual([
      expect.objectContaining({
        reason: "fit",
        text: misfit("test-bc:B38", "b2 is test-bc:QBLOCK-80, of no system"),
      }),
    ]);
  });

  it("names both bars when neither fits, though derive judges only the butting bar", () => {
    const d = derive(joint("B38", all(rail("O40"), post("O40"))), items);
    expect(errors(d)).toEqual([
      "fit c1 connector: test-bc:B38 fits test-bc:s40q; b2 is a test-bc:s40o",
    ]);
    expect(d.connectors).toEqual([
      expect.objectContaining({
        reason: "fit",
        text: misfit("test-bc:B38", "b1 is a test-bc:s40o", "b2 is a test-bc:s40o"),
        refs: ["b1", "b2"],
      }),
    ]);
  });

  it("takes two systems when the item fits both", () => {
    for (const patch of [rail("O40"), post("O40")]) {
      const d = derive(joint("B38-BOTH", patch), items);
      expect(errors(d)).toEqual([]);
      expect(outcomes(d)).toEqual(["c1.k1 assumed sides"]);
    }
  });

  it("reads a system's name from its item's own catalog", () => {
    const of = (fits: string[]) =>
      changed({ "other:B38": (from) => ({ ...connectorOf(from, "test-bc:B38"), fits }) });
    const named = joint("B38", { connections: { c1: { connector: "other:B38" } } });
    expect(outcomes(derive(named, of(["test-bc:s40q"])))).toEqual(["c1.k1 assumed sides"]);
    // The same short name is another system in the other catalog.
    const d = derive(named, of(["s40q"]));
    expect(d.connectors).toEqual([
      expect.objectContaining({
        reason: "fit",
        text: "other:B38 fits other:s40q, and each leg is fixed in its own bar's grooves: b1 is a test-bc:s40q and b2 is a test-bc:s40q",
      }),
    ]);
  });

  it("says so at an end whose side is chosen, where derive doesn't, and once", () => {
    const sides = (id: string, end: string): Json => ({
      connections: { [id]: { connector_sides: { [end]: ["+x"] } } },
    });
    const text = `${misfit("test-bc:B38", "b1 is a test-bc:s40o")}, so b3.b's sides are not used`;
    const d = derive(joint("R-HOLD", all(rail("O40"), below(true), sides("c2", "b3.b"))), items);
    expect(errors(d)).toEqual([`connection c2 connector_sides/b3.b: connector_sides: ${text}`]);
    expect(d.diagnostics.find((x) => x.entity === "c2")?.refs).toEqual(["b3", "b1"]);
    // Where derive says it, that error is enough.
    const loose = derive(
      joint("R-HOLD", all(rail("O40"), below(false), sides("c2", "b3.b"))),
      items,
    );
    expect(errors(loose).map((e) => e.split(":")[0])).toEqual(["fit c2 connector"]);
    const butting = derive(joint("B38", all(post("O40"), sides("c1", "b2.a"))), items);
    expect(errors(butting).map((e) => e.split(":")[0])).toEqual(["fit c1 connector"]);
  });

  it("refuses a live pattern's copies too, and only the template says so", () => {
    const d = derive(
      joint(
        "R-HOLD",
        all(rail("O40"), below(true), {
          bars: { b1: { b: [1200, 0, 0] } },
          connections: { c2: { connector_sides: { "b3.b": ["+x"] } } },
          patterns: {
            pt1: { template: ["b2", "b3", "c1", "c2"], along: "b1", pitch_mm: 200, count: 3 },
          },
        }),
      ),
      items,
    );
    expect(outcomes(d)).toEqual([
      "c2.k1 unplaced fit",
      "c2@1.k1 unplaced fit",
      "c2@2.k1 unplaced fit",
    ]);
    expect(errors(d).map((e) => e.split(":")[0])).toEqual(["connection c2 connector_sides/b3.b"]);
  });

  it("changes nothing for a pin, under the lips or on the far face", () => {
    // A pin's head is checked against the groove it is seated in, or needs none.
    for (const pin of ["QC40", "QC40-FAR"]) {
      const right = derive(joint(pin), items);
      expect(outcomes(right), pin).toEqual(["c1.k1 placed seat"]);
      const held = derive(
        joint(
          "R-HOLD",
          all(rail("O40"), below(true), { connections: { c2: { connector: `test-bc:${pin}` } } }),
        ),
        items,
      );
      const other = errors(held);
      const c2 = held.connectors.find((c) => c.connection === "c2");
      if (pin === "QC40") {
        expect(other, pin).toEqual([]);
        expect(c2, pin).toMatchObject({ status: "placed", by: "seat" });
      } else {
        // It requires a hole through the rail, so it can't be held by another's fastener.
        expect(
          other.map((e) => e.split(":")[0]),
          pin,
        ).toContain("connection c2 held_by");
      }
    }
  });

  it("gives the reasons before it first", () => {
    const body = all(rail("O40"), { connections: { c1: { through: "b1.a" } } });
    const moved = { bars: { b2: { a: [0, 0, 0], b: [-520, 0, 0] } } };
    expect(outcomes(derive(joint("B38", all(body, moved)), items))).toEqual([
      "c1.k1 unplaced end-face",
    ]);
    // And it comes before a spacer, and before a joint off square.
    const spaced = all(rail("O40"), below(true), { connections: { c2: { spacer_mm: 5 } } });
    expect(outcomes(derive(joint("R-HOLD", spaced), items))).toEqual(["c2.k1 unplaced fit"]);
  });
});

describe("a live pattern's copies (bc 7)", () => {
  it("stand on the side chosen for the template's end, each at its own end", () => {
    const d = derive(
      joint("B38", {
        bars: { b1: { b: [1200, 0, 0] } },
        connections: { c1: { connector_sides: { "b2.a": ["-x"] } } },
        patterns: { pt1: { template: ["b2", "c1"], along: "b1", pitch_mm: 200, count: 3 } },
      }),
      items,
    );
    expect(errors(d)).toEqual([]);
    expect(
      d.connectors.map((c) => [
        c.id,
        c.end,
        c.status === "placed" ? c.by : c.status,
        c.status === "unplaced" ? undefined : c.pose.origin,
      ]),
    ).toEqual([
      ["c1.k1", "b2.a", "chosen", [280, 0, 20]],
      ["c1@1.k1", "b2@1.a", "chosen", [480, 0, 20]],
      ["c1@2.k1", "b2@2.a", "chosen", [680, 0, 20]],
    ]);
  });

  it("report none of the errors that the template reports", () => {
    const d = derive(
      joint("B38", {
        bars: { b1: { b: [1200, 0, 0] } },
        connections: { c1: { connector_sides: { "b2.a": ["+y", "-x"] } } },
        patterns: { pt1: { template: ["b2", "c1"], along: "b1", pitch_mm: 200, count: 3 } },
      }),
      items,
    );
    expect(errors(d).map((e) => e.split(":")[0])).toEqual([
      "connection c1 connector_sides/b2.a/0",
      "connection c1 connector_sides/b2.a/1",
    ]);
    expect(outcomes(d)).toEqual([
      "c1.k1 assumed sides",
      "c1@1.k1 assumed sides",
      "c1@2.k1 assumed sides",
    ]);
  });
});

describe("pins that stand in one place (bc, §2.5)", () => {
  type At = [item: string, x: number, y: number];

  /** What a recipe of one pin per mount, each at its own hole, gives: each pin's place and result. */
  function pins(list: readonly At[]): string[] {
    const from = changed({
      "other:PINS": (source) => ({
        ...connectorOf(source, "test-bc:R-QC2"),
        fits: ["test-bc:s40q"],
        mounts: list.map(([item, x, y]) => ({
          plane: { point_mm: [0, 0, 0], normal: [0, 0, -1] },
          holes: [{ at_mm: [x, y, 0], d_mm: 13.7 }],
          fasteners: { "test-bc:s40q": [{ item: `test-bc:${item}`, qty: 1 }] },
        })),
      }),
    });
    const doc = joint("QC40", { connections: { c1: { connector: "other:PINS" } } });
    return derive(doc, from).connectors.map((c) => {
      const what = c.status === "unplaced" ? `${c.reason}: ${c.text}` : c.status;
      return `${c.item} (${c.at?.join(", ")}) ${what}`;
    });
  }

  /** Every order of a list. */
  function orders<T>(xs: readonly T[]): T[][] {
    if (xs.length < 2) return [[...xs]];
    return xs.flatMap((x, i) => orders(xs.filter((_, j) => j !== i)).map((rest) => [x, ...rest]));
  }

  it("takes two on either side of a rounding boundary as one place, in either order", () => {
    // 0.002 apart: to 0.01, one is at 0.00 and the other at 0.01.
    for (const list of orders<At>([
      ["QC40", 0.004, 0],
      ["QC40", 0.006, 0],
    ])) {
      expect([...pins(list)].sort()).toEqual([
        "test-bc:QC40 (0.004, 0) counted: 2 x test-bc:QC40 stand in one place at b2.a, where one fits",
        "test-bc:QC40 (0.006, 0) counted: 2 x test-bc:QC40 stand in one place at b2.a (0.01, 0.00), where one fits",
      ]);
    }
  });

  it("counts by the distance that derive counts by: within tol.len is one place, and more is two", () => {
    const at = (x: number, y = 0) =>
      pins([
        ["QC40", 0, 0],
        ["QC40", x, y],
      ]).map((r) => r.split(" ")[3]);
    expect(at(0.01)).toEqual(["counted:", "counted:"]);
    expect(at(0.0101)).toEqual(["placed", "placed"]);
    // The distance between them, and not how far apart they are along each axis.
    expect(at(0.0071, 0.0071)).toEqual(["placed", "placed"]);
    expect(at(0.007, 0.007)).toEqual(["counted:", "counted:"]);
    // Both are at (0.01, 0.01) to 0.01, and 0.0139 apart.
    const cell = pins([
      ["QC40", 0.0051, 0.0051],
      ["QC40", 0.0149, 0.0149],
    ]);
    expect(cell.map((r) => r.split(" ")[3])).toEqual(["placed", "placed"]);
  });

  it("takes a chain of them as one place, whatever their order, and leaves one apart alone", () => {
    const chain: At[] = [
      ["QC40", 0, 0],
      ["QC40", 0.008, 0],
      ["QC40", 0.016, 0],
      ["QC40", 0.05, 0],
    ];
    const want = [
      "test-bc:QC40 (0, 0) counted: 3 x test-bc:QC40 stand in one place at b2.a, where one fits",
      "test-bc:QC40 (0.008, 0) counted: 3 x test-bc:QC40 stand in one place at b2.a (0.01, 0.00), where one fits",
      "test-bc:QC40 (0.016, 0) counted: 3 x test-bc:QC40 stand in one place at b2.a (0.02, 0.00), where one fits",
      "test-bc:QC40 (0.05, 0) placed",
    ];
    for (const list of orders(chain)) expect([...pins(list)].sort()).toEqual(want);
  });

  it("names two different pins in the same words, whatever their order", () => {
    for (const list of orders<At>([
      ["QC40-PLAIN", 0, 0],
      ["QC40", 0, 0],
    ])) {
      const text =
        "counted: 1 x test-bc:QC40 and 1 x test-bc:QC40-PLAIN stand in one place at b2.a, where one fits";
      expect([...pins(list)].sort()).toEqual([
        `test-bc:QC40 (0, 0) ${text}`,
        `test-bc:QC40-PLAIN (0, 0) ${text}`,
      ]);
    }
  });
});

describe("a corner bracket with something between its faces (bc, §2.1 check 6)", () => {
  const across = (z: number): Json => ({
    item: "test-bc:Q40",
    a: [300, -100, z],
    b: [300, 100, z],
  });
  const lifted = (text: string, ...refs: string[]) =>
    expect.objectContaining({ status: "unplaced", reason: "lifted", text, refs });

  it("says what lies there: a spacer, a bar of a stack, or several", () => {
    const tail = "between b1 and b2.a, and nothing says which of them the bracket bears on";
    const spacer = derive(joint("B38", { connections: { c1: { spacer_mm: 5 } } }), items);
    expect(spacer.connectors).toEqual([lifted(`a spacer lies ${tail}`, "b1", "b2")]);
    // Its own screw holds the stack, so derive has nothing to say of either joint.
    const one = derive(
      joint("B38-SCREW", { bars: { b4: across(40) }, connections: { c1: { stack: ["b4"] } } }),
      items,
    );
    expect(errors(one)).toEqual([]);
    expect(one.connectors).toEqual([lifted(`b4 lies ${tail}`, "b1", "b2", "b4")]);
    const two = derive(
      joint("B38-SCREW", {
        bars: { b4: across(40), b10: across(80) },
        connections: { c1: { stack: ["b4", "b10"] } },
      }),
      items,
    );
    expect(errors(two)).toEqual([]);
    expect(two.connectors).toEqual([lifted(`b4 and b10 lie ${tail}`, "b1", "b2", "b4", "b10")]);
  });
});
