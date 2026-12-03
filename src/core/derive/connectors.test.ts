import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { BUILTIN_DIR } from "#catalog/open.ts";
import type { ConnectorItem } from "#catalog/schema/items.ts";
import { catalogItems, type ItemSource } from "../items.ts";
import { openLiveCatalogs, openProject } from "../project/open.ts";
import { FIXTURES, mergePatch, readJson, withOutline } from "../testing.ts";
import { BoxIndex } from "./connector-index.ts";
import { barPrisms, barWorldBox, boxPrism, goesInto, type Prism } from "./convex.ts";
import { type Derived, type DerivedBar, derive } from "./derive.ts";
import { connectorJson, derivedJson } from "./output.ts";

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

describe("what counts as a corner bracket (bc 1, §2.3)", () => {
  // Only a corner is `turned`: each one is, on a post rolled 45°, whatever its size or holes.
  const rolled = { bars: { b2: { roll_deg: 45 } } };
  const brackets = Object.entries(
    (
      readJson(join(FIXTURES, "catalogs", "test-bc", "catalog.json")) as {
        items: Record<string, { subtype?: string }>;
      }
    ).items,
  ).flatMap(([id, item]) => (item.subtype === "bracket" ? [id] : []));
  /** No geometry; a pin's head too; a hole off its mount's plane. */
  const not = ["B38-BARE", "B38-HEAD", "B38-STRAY"];

  it.each(brackets)("one of the test catalog's, but for three that lack something: %s", (id) => {
    const why = not.includes(id) ? "no-rule" : "turned";
    expect(outcomes(derive(joint(id, rolled), items))).toEqual([`c1.k1 unplaced ${why}`]);
  });

  it("has every one of the three, and more that count", () => {
    expect(brackets.filter((id) => not.includes(id))).toEqual(not);
    expect(brackets.length).toBeGreaterThan(not.length + 10);
  });

  // The brackets that connector-shape.test.ts draws as angles, with the fixture's system.
  const mounts = (x0 = 0, z0 = 0) => [
    {
      plane: { point_mm: [x0, 0, z0], normal: [0, 0, -1] },
      holes: [{ at_mm: [x0 + 25, 0, z0], d_mm: 9 }],
    },
    {
      plane: { point_mm: [x0, 0, z0], normal: [-1, 0, 0] },
      holes: [{ at_mm: [x0, 0, z0 + 25], d_mm: 9 }],
    },
  ];
  const box = (x0: number, z0: number, leg: number, half: number) => [
    [x0, -half, z0],
    [x0 + leg, half, z0 + leg],
  ];
  it.each<[string, Json]>([
    [
      "with a strut, and a pin's height and neck but no head",
      { bbox_mm: box(0, 0, 100, 19), mounts: mounts(), dims: { k_mm: 4.48, d_mm: 7.8 } },
    ],
    ["with no strut", { bbox_mm: box(0, 0, 38, 14), mounts: mounts() }],
    ["with its heel elsewhere", { bbox_mm: box(10, -3, 38, 14), mounts: mounts(10, -3) }],
  ])("one that is drawn as an angle: %s", (_name, fields) => {
    const ref = "test-bc:B38";
    const from = changed({
      [ref]: (all) => ({ ...connectorOf(all, ref), ...fields }) as ConnectorItem,
    });
    expect(outcomes(derive(joint("B38", rolled), from))).toEqual(["c1.k1 unplaced turned"]);
  });

  describe("each of Forseti's CT100s", () => {
    const CT100 = ["CT100-286", "CT100-388", "CT100-788", "CT100-888"];
    /** A bar of each system they fit. */
    const BAR: Record<string, string> = {
      "forseti:s30-c8": "forseti:PF30-01",
      "forseti:s40-c8": "forseti:PF40-01",
      "forseti:s45-c10": "forseti:PF45-01",
    };
    let forseti: ItemSource;
    beforeAll(async () => {
      const raw = { schema: "alukit.project/1", catalogs: ["forseti"] };
      forseti = catalogItems((await openLiveCatalogs(BUILTIN_DIR, raw)).set);
    });

    it("is one of four", () => {
      const { items: made } = readJson(
        join(BUILTIN_DIR, "forseti", "families", "connectors.json"),
      ) as { items: object };
      expect(Object.keys(made).filter((id) => id.startsWith("CT100-"))).toEqual(CT100);
    });

    it.each(CT100)("%s", (id) => {
      const { fits } = connectorOf(forseti, `forseti:${id}`);
      const system = fits[0] as string;
      const bar = BAR[system.includes(":") ? system : `forseti:${system}`] as string;
      expect(bar, system).toBeDefined();
      const doc = joint("B38", {
        catalogs: ["forseti"],
        bars: { b1: { item: bar }, b2: { item: bar, roll_deg: 45 } },
        connections: { c1: { connector: `forseti:${id}` } },
      });
      expect(outcomes(derive(doc, forseti))).toEqual(["c1.k1 unplaced turned"]);
    });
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

describe("a pin that has a box, but no shape of its own (bc, §2.5)", () => {
  it("stands at its seat, with nothing to draw, and its box changes nothing", () => {
    // The box is made up, and only here. The pin has no head height, which its body needs and a
    // seat on the far face doesn't.
    const id = "test-bc:QC40-FAR-NOK";
    const bbox_mm: ConnectorItem["bbox_mm"] = [
      [-9, -9, -5],
      [9, 9, 60],
    ];
    const boxed = changed({ [id]: (from) => ({ ...connectorOf(from, id), bbox_mm }) });
    const d = derive(joint("QC40-FAR-NOK"), boxed);

    // By hand: the post's axis leaves the rail, 40 high about z = 0, at (300, 0, -20), and its near
    // face is 40 above that. z is that face's normal. With no cross hole, x is the post's own +x,
    // which is +X as it isn't rolled, and y = z × x.
    expect(d.connectors).toHaveLength(1);
    const record = connectorJson(d.connectors[0] as (typeof d.connectors)[number]);
    expect(record).toMatchObject({
      id: "c1.k1",
      item: id,
      end: "b2.a",
      status: "placed",
      by: "seat",
      pose: { origin: [300, 0, -20], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] },
      neck_mm: 40,
    });
    expect(record.fidelity).toBe("none");
    // Nothing else derive gives differs either, from the same joint with no box on its pin.
    expect(derivedJson(d)).toEqual(derivedJson(derive(joint("QC40-FAR-NOK"), items)));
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

describe("a bar that lies off its design line, in a bracket's way (bc 4)", () => {
  // b3 runs along Y over the rail at x = 370, 350 to 390. Its line is at z = 240. There its y is up,
  // so anchored by its +y face and moved by -180 it lies from z = 20 to 60: on the rail, over the
  // +x base pad (320 to 420 along the rail, z = 20 to 20.1). Centred on its line, it would lie from
  // z = 220 to 260, and not even touch that bracket's whole box, which ends at z = 120: a world box
  // that forgot where the section is would not be found near it.
  const over = (placed: Json): Json =>
    joint("B100", {
      bars: {
        b3: { item: "test-bc:Q40", a: [370, -200, 240], b: [370, 200, 240], ...placed },
      },
    });
  const off = { anchor: "+y", off_mm: [0, -180] };

  it("blocks the place it stands on, so the other side is the only one", () => {
    const d = derive(over(off), items);
    expect(errors(d)).toEqual([]);
    expect(outcomes(d)).toEqual(["c1.k1 placed fit"]);
    expect(d.connectors[0]).toMatchObject({
      side: { face: "-x" },
      pose: { origin: [280, 0, 20] },
    });
    // With -x off the rail, the words say what is on +x.
    const short = mergePatch(over(off), { bars: { b1: { a: [250, 0, 0] } } }) as Json;
    expect(derive(short, items).connectors).toEqual([
      expect.objectContaining({
        reason: "no-side",
        text: "+x: under b3; -x: a hole is past b1's end",
        refs: ["b1", "b3"],
      }),
    ]);
    // On its line it is clear of both.
    const centred = derive(over({}), items);
    expect(errors(centred)).toEqual([]);
    expect(outcomes(centred)).toEqual(["c1.k1 assumed sides"]);
    expect(centred.connectors[0]).toMatchObject({ side: { face: "+x" } });
    expect(centred.connectors[0]).not.toHaveProperty("reaches");
  });

  it("is found by the index as by a scan of every member's prisms", () => {
    const d = derive(over(off), items);
    const ids = [...d.bars.keys()];
    const bars = ids.map((id) => d.bars.get(id) as DerivedBar);
    const index = new BoxIndex();
    bars.forEach((b, i) => {
      const { lo, hi } = barWorldBox(b);
      index.add(i, lo, hi);
    });
    const prisms = bars.map(barPrisms);
    const frame = (s: 1 | -1) =>
      ({
        origin: [300 + 20 * s, 0, 20],
        x: [s, 0, 0],
        y: [0, s, 0],
        z: [0, 0, 1],
      }) as const;
    const body = (s: 1 | -1, x: number, z: number) =>
      boxPrism(frame(s), [
        [0, -19, 0],
        [x, 19, z],
      ]);
    const into = (b: Prism) => (i: number) => (prisms[i] as Prism[]).some((p) => goesInto(b, p));
    for (const [b, want] of [
      [body(1, 100, 0.1), ["b3"]], // +x's base pad, its standing pad, and its box
      [body(1, 0.1, 100), []],
      [body(1, 100, 100), ["b3"]],
      [body(-1, 100, 0.1), []], // and -x's
      [body(-1, 0.1, 100), []],
      [body(-1, 100, 100), []],
    ] as const) {
      const scan = bars.map((_, i) => i).filter(into(b));
      expect(scan.map((i) => ids[i])).toEqual(want);
      expect(index.near(b.lo, b.hi).filter(into(b))).toEqual(scan);
    }
    expect(barWorldBox(d.bars.get("b3") as DerivedBar)).toEqual({
      lo: [350, -200, 20],
      hi: [390, 200, 60],
    });
  });
});

describe("what each listed place's box would reach (the designer review's finding 2)", () => {
  // A bar along Y at z = 70, 50 above the rail: through the empty corner of the bracket's box on
  // +x (x 320 to 420) at x = 370, or on -x (180 to 280) at x = 230, and clear of both pads.
  const through = (x: number): Json => ({ item: "test-bc:Q40", a: [x, -100, 70], b: [x, 100, 70] });

  it("lists, for each place, the members its box goes into there, as its record would", () => {
    const d = derive(joint("B100", { bars: { b4: through(370), b5: through(230) } }), items);
    expect(errors(d)).toEqual([]);
    expect(outcomes(d)).toEqual(["c1.k1 assumed sides"]);
    expect(d.connectors.map(connectorJson)).toMatchObject([
      {
        side: { face: "+x", across_mm: 0 },
        reaches: ["b4"],
        choices: [
          { face: "+x", across_mm: 0, reaches: ["b4"] },
          { face: "-x", across_mm: 0, reaches: ["b5"] },
        ],
      },
    ]);
  });

  it("lists nothing for a place whose box reaches nothing, where the guess goes", () => {
    const d = derive(joint("B100", { bars: { b4: through(370) } }), items);
    expect(errors(d)).toEqual([]);
    expect(outcomes(d)).toEqual(["c1.k1 assumed sides"]);
    const [r] = d.connectors.map(connectorJson);
    expect(r).toMatchObject({ side: { face: "-x" } });
    expect(r).not.toHaveProperty("reaches");
    expect(r?.status === "assumed" && r.choices).toEqual([
      { face: "+x", across_mm: 0, reaches: ["b4"] },
      { face: "-x", across_mm: 0 },
    ]);
  });
});

describe("a bar whose outline goes past its declared box, beside a bracket (bc 4)", () => {
  // A 40 x 40 block whose outline goes 0.09 past its declared box on -x: under the 0.1 that the
  // catalog check allows. Along +X its x is +Y, so that side faces the brackets, which end at
  // y = 19. Centred at y = 39.04, its declared box starts at 19.04, clear of all of them, but its
  // body starts at 18.95: 0.05 into the +x base pad (x = 320 to 420, z = 20 to 20.1). It starts at
  // x = 330, past the standing pad.
  const withBlock = (past: number): ItemSource =>
    withOutline(items, "test-bc:RHS40", "other:BLOCK", [
      [-20 - past, -20],
      [20, -20],
      [20, 20],
      [-20 - past, 20],
    ]);
  const beside = (y: number, railFrom: number): Json =>
    joint("B100", {
      bars: {
        b1: { a: [railFrom, 0, 0] },
        b3: { item: "other:BLOCK", a: [330, y, 40], b: [700, y, 40] },
      },
    });

  it("blocks the place it goes into, so the other side is the only one", () => {
    const d = derive(beside(39.04, 0), withBlock(0.09));
    expect(errors(d)).toEqual([]);
    // As they are written, whole: derive's own axes can hold -0.
    expect(d.connectors.map(connectorJson)).toEqual([
      {
        id: "c1.k1",
        connection: "c1",
        item: "test-bc:B100",
        end: "b2.a",
        fidelity: "box",
        pose: { origin: [280, 0, 20], x: [-1, 0, 0], y: [0, -1, 0], z: [0, 0, 1] },
        side: { face: "-x", across_mm: 0 },
        status: "placed",
        by: "fit",
      },
    ]);
  });

  it("leaves no side when the other is off the rail: never a wrong place that looks certain", () => {
    const d = derive(beside(39.04, 250), withBlock(0.09));
    expect(errors(d)).toEqual([]);
    expect(d.connectors.map(connectorJson)).toEqual([
      {
        id: "c1.k1",
        connection: "c1",
        item: "test-bc:B100",
        end: "b2.a",
        fidelity: "box",
        status: "unplaced",
        reason: "no-side",
        text: "+x: under b3; -x: a hole is past b1's end",
        refs: ["b1", "b3"],
      },
    ]);
  });

  it.each([
    ["drawn as its declared box says", 0, 39.04],
    ["0.16 mm farther away, where its outline starts at y = 19.11", 0.09, 39.2],
  ])("blocks nothing when it is %s", (_name, past, y) => {
    const guess = derive(beside(y, 0), withBlock(past));
    expect(errors(guess)).toEqual([]);
    expect(outcomes(guess)).toEqual(["c1.k1 assumed sides"]);
    expect(guess.connectors[0]).toMatchObject({ side: { face: "+x" } });
    expect(guess.connectors[0]).not.toHaveProperty("reaches");
    const only = derive(beside(y, 250), withBlock(past));
    expect(errors(only)).toEqual([]);
    expect(outcomes(only)).toEqual(["c1.k1 placed fit"]);
    expect(only.connectors[0]).toMatchObject({ side: { face: "+x" } });
    expect(only.connectors[0]).not.toHaveProperty("reaches");
  });

  it("is found by the index as by a scan of every member's prisms", () => {
    const d = derive(beside(39.04, 0), withBlock(0.09));
    const ids = [...d.bars.keys()];
    const bars = ids.map((id) => d.bars.get(id) as DerivedBar);
    const prisms = bars.map(barPrisms);
    const index = new BoxIndex();
    bars.forEach((b, i) => {
      const { lo, hi } = barWorldBox(b);
      index.add(i, lo, hi);
    });
    const part = (s: 1 | -1, x: number, z: number) =>
      boxPrism({ origin: [300 + 20 * s, 0, 20], x: [s, 0, 0], y: [0, s, 0], z: [0, 0, 1] }, [
        [0, -19, 0],
        [x, 19, z],
      ]);
    for (const [s, want] of [
      [1, ["b3"]],
      [-1, []],
    ] as const) {
      // As placement looks: near the whole place, and then into each of its bodies.
      const { lo, hi } = part(s, 100, 100);
      for (const [body, goes] of [
        [part(s, 100, 0.1), want], // its base pad, its standing pad, and its box
        [part(s, 0.1, 100), []],
        [part(s, 100, 100), want],
      ] as const) {
        const into = (i: number) => (prisms[i] as Prism[]).some((p) => goesInto(body, p));
        const scan = bars.map((_, i) => i).filter(into);
        expect(scan.map((i) => ids[i])).toEqual(goes);
        expect(index.near(lo, hi).filter(into)).toEqual(scan);
        expect(index.near(body.lo, body.hi).filter(into)).toEqual(scan);
      }
    }
  });
});

describe("a conflicting choice keeps its place from any guess (bc 5)", () => {
  type P = readonly [number, number, number];
  const bar = (a: P, b: P): Json => ({ item: "test-bc:Q40", a, b });
  /** A post on the lower rail, whose axis is at z = 0, or under an upper one. */
  const upright = (x: number, from: number, to: number) => bar([x, 0, from], [x, 0, to]);
  const butt = (through: string, end: string, sides?: string[], more: Json = {}): Json => ({
    type: "butt",
    through,
    ends: [end],
    connector: "test-bc:B100",
    ...(sides ? { connector_sides: { [end]: sides } } : {}),
    ...more,
  });
  /** Rails along X, b1 at z = 0 and b4 above it, with what each case puts between them. */
  const frame = (b4: Json, bars: Json, connections: Json, more: Json = {}): Json => ({
    schema: "alukit.project/1",
    name: "conflict",
    catalogs: ["../../catalogs/test-bc"],
    bars: { b1: bar([0, 0, 0], [900, 0, 0]), b4, ...bars },
    connections,
    ...more,
  });
  const b4 = (from: number, to: number, z: number) => bar([from, 0, z], [to, 0, z]);
  const recordOf = (d: Derived, id: string) => d.connectors.find((c) => c.id === id);

  /**
   * b2 is on b1 alone. b3 is between the rails, which are 200 apart: c2's bracket stands on it
   * from z = 20 to 120 and c3's from 80 to 180. c1 and c2 name the sides that face each other,
   * whose base pads meet, so both conflict. So c3's bracket on that same side would meet c2's.
   */
  const shared = (right: boolean, from = 0): Json =>
    frame(
      b4(from, 900, 200),
      {
        b2: upright(right ? 450 : 300, 0, 160),
        b3: upright(right ? 300 : 450, 0, 200),
      },
      {
        c1: butt("b1", "b2.a", [right ? "-x" : "+x"]),
        c2: butt("b1", "b3.a", [right ? "+x" : "-x"]),
        c3: butt("b4", "b3.b"),
      },
    );

  it.each([
    [
      "its -x, as +x would meet c2's",
      true,
      '{"id":"c3.k1","connection":"c3","item":"test-bc:B100","end":"b3.b","fidelity":"box","pose":{"origin":[280,0,180],"x":[-1,0,0],"y":[0,1,0],"z":[0,0,-1]},"side":{"face":"-x","across_mm":0},"status":"assumed","why":"conflict","choices":[{"face":"-x","across_mm":0}]}',
      ["-x", "+x"],
    ],
    [
      "its +x, as -x would meet c2's",
      false,
      '{"id":"c3.k1","connection":"c3","item":"test-bc:B100","end":"b3.b","fidelity":"box","pose":{"origin":[470,0,180],"x":[1,0,0],"y":[0,-1,0],"z":[0,0,-1]},"side":{"face":"+x","across_mm":0},"status":"assumed","why":"conflict","choices":[{"face":"+x","across_mm":0}]}',
      ["+x", "-x"],
    ],
  ] as const)("draws and lists only the side that can be saved: %s", (_n, right, want, sides) => {
    const d = derive(shared(right), items);
    expect(outcomes(d)).toEqual([
      "c1.k1 unplaced clash",
      "c2.k1 unplaced clash",
      "c3.k1 assumed conflict",
    ]);
    const c3 = recordOf(d, "c3.k1");
    expect(c3 && JSON.stringify(connectorJson(c3))).toBe(want);
    // It can be saved, and the side it leaves out can't.
    const save = (side: string) =>
      derive(
        mergePatch(shared(right), {
          connections: { c3: { connector_sides: { "b3.b": [side] } } },
        }) as Json,
        items,
      );
    const [listed, left] = sides;
    expect(outcomes(save(listed)).at(-1)).toBe("c3.k1 placed chosen");
    expect(errors(save(listed)).filter((e) => e.includes(" c3 "))).toEqual([]);
    expect(outcomes(save(left)).at(-1)).toBe("c3.k1 unplaced clash");
    expect(errors(save(left)).filter((e) => e.includes(" c3 "))).toEqual([
      `connection c3 connector_sides/b3.b/0: connector_sides: b3.b's side ${left} meets c2's at b3.a, which is chosen too, so its bracket is not drawn`,
    ]);
  });

  /** What c3's (or another's) bracket with no pose says. */
  const says = (doc: Json, id = "c3.k1", from: ItemSource = items) => {
    const c = recordOf(derive(doc, from), id);
    if (c?.status !== "unplaced") throw new Error(`${id} is ${c?.status}`);
    return { reason: c.reason, text: c.text, refs: c.refs };
  };

  it("names one that a forced place clashes with", () => {
    // b4 starts at 260, so c3's -x (a hole at 245) is off it, and +x is its only place.
    expect(says(shared(true, 260))).toEqual({
      reason: "clash",
      text: "+x: one would meet c2's at b3.a, which is chosen but conflicts; -x: a hole is past b4's end",
      refs: ["b3", "b4", "c2"],
    });
  });

  it("names several together: c2's beside the post, and c4's under the rail", () => {
    // b2 is between the rails too, and c4's -x under b4 meets c1's on the same side of b2, so it
    // conflicts. c3's +x would meet c2's on b3, and c4's under b4 (330 to 420).
    const doc = mergePatch(shared(true, 260), {
      bars: { b2: { b: [450, 0, 200] } },
      connections: { c4: butt("b4", "b2.b", ["-x"]) },
    }) as Json;
    expect(says(doc)).toEqual({
      reason: "clash",
      text: "+x: one would meet c2's at b3.a and c4's at b2.b, which are chosen but conflict; -x: a hole is past b4's end",
      refs: ["b2", "b3", "b4", "c2", "c4"],
    });
  });

  it("names the one in the way of each side, where it had more than one place", () => {
    // c2 has a bracket chosen on each side of b3, and each meets a neighbour's. c3 has a place on
    // each side too, so it isn't forced, but neither is open.
    const doc = frame(
      b4(0, 900, 200),
      {
        b2: upright(600, 0, 160),
        b3: upright(450, 0, 200),
        b5: upright(300, 0, 160),
      },
      {
        c1: butt("b1", "b2.a", ["-x"]),
        c2: butt("b1", "b3.a", ["+x", "-x"], { qty: 2 }),
        c3: butt("b4", "b3.b"),
        c4: butt("b1", "b5.a", ["+x"]),
      },
    );
    const it = "one would meet c2's at b3.a, which is chosen but conflicts";
    expect(says(doc)).toEqual({
      reason: "clash",
      text: `+x: ${it}; -x: ${it}`,
      refs: ["b3", "c2"],
    });
  });

  it("gives it a clause of its own, beside a held bracket and a guess", () => {
    // The rails are 236 apart. On b1, c1 (b2) and c2 (b3) conflict. Under b4, b5 has both sides and
    // c3 guesses +x (330 to 430). b4 ends at 640, so b6 has only -x (480 to 580), and the box p1 is
    // in its corner: c4 is held. c5 is b3's other end: its +x would meet c4's held bracket, and its
    // -x both c3's guess and c2's choice, on the same side of b3 (z = 116 to 120).
    const doc = frame(
      b4(0, 640, 236),
      {
        b2: upright(300, 0, 115),
        b3: upright(450, 0, 236),
        b5: upright(310, 121, 236),
        b6: upright(600, 100, 236),
      },
      {
        c1: butt("b1", "b2.a", ["+x"]),
        c2: butt("b1", "b3.a", ["-x"]),
        c3: butt("b4", "b5.b"),
        c4: butt("b4", "b6.b"),
        c5: butt("b4", "b3.b"),
      },
      { parts: { p1: { item: "test-bc:BOX20", at: { pos: [540, 0, 160] } } } },
    );
    expect(outcomes(derive(doc, items))).toEqual([
      "c1.k1 unplaced clash",
      "c2.k1 unplaced clash",
      "c3.k1 assumed sides",
      "c4.k1 assumed clearance",
      "c5.k1 unplaced clash",
    ]);
    expect(says(doc, "c5.k1")).toEqual({
      reason: "clash",
      text: "+x: one would meet c4's at b6.b; -x: one would meet c3's at b5.b, and one would meet c2's at b3.a, which is chosen but conflicts",
      refs: ["b3", "b5", "b6", "c2", "c3", "c4"],
    });
  });

  it("names its own on each side, when they alone leave no side", () => {
    // 80 x 80 bars, with c1's three 50 wide brackets. -20 (-45 to 5 across) is chosen on each side
    // of b2. +x's (440 to 478) meets c2's on b3 (462 to 500), and -x's (322 to 360) c3's on b4 (300
    // to 338). On each side, 20 (-5 to 45) overlaps that chosen place and nothing else: the
    // neighbours' 28 wide brackets end at -6. Every hole is on the rail, so both sides have both
    // places, and only c1's own choices are in the way of its third bracket.
    const wide = (x: number): Json => ({ item: "test-bc:Q80", a: [x, 0, 0], b: [x, 0, 640] });
    const at = (face: string) => [{ face, across_mm: -20 }];
    const doc = joint("B50", {
      bars: {
        b1: { item: "test-bc:Q80", b: [800, 0, 0] },
        b2: wide(400),
        b3: wide(540),
        b4: wide(260),
      },
      connections: {
        c1: { qty: 3, connector_sides: { "b2.a": [...at("+x"), ...at("-x")] } },
        c2: butt("b1", "b3.a", undefined, {
          connector: "test-bc:B38",
          connector_sides: { "b3.a": at("-x") },
        }),
        c3: butt("b1", "b4.a", undefined, {
          connector: "test-bc:B38",
          connector_sides: { "b4.a": at("+x") },
        }),
      },
    });
    const d = derive(doc, items);
    expect(outcomes(d)).toEqual([
      "c1.k1 unplaced clash",
      "c1.k2 unplaced clash",
      "c1.k3 unplaced no-side",
      "c2.k1 unplaced clash",
      "c3.k1 unplaced clash",
    ]);
    expect(says(doc, "c1.k1")).toEqual({
      reason: "clash",
      text: "+x at -20.00 meets c2's at b3.a, which is chosen too",
      refs: ["b3", "c2"],
    });
    expect(says(doc, "c1.k2")).toEqual({
      reason: "clash",
      text: "-x at -20.00 meets c3's at b4.a, which is chosen too",
      refs: ["b4", "c3"],
    });
    const why = "a place chosen there meets another, and two of its own places meet";
    expect(says(doc, "c1.k3")).toEqual({
      reason: "no-side",
      text: `+x: ${why}; -x: ${why}`,
      refs: undefined,
    });
    // The only errors are the four conflicting choices': nothing else is wrong with the joints.
    const fields = d.diagnostics.filter((x) => x.severity === "error").map((x) => x.field);
    expect(fields.sort()).toEqual([
      "connector_sides/b2.a/0",
      "connector_sides/b2.a/1",
      "connector_sides/b3.a/0",
      "connector_sides/b4.a/0",
    ]);
  });

  it("names its own on the other side, when that alone leaves no side", () => {
    // B38 with a box that reaches 30 back over its post, so its brackets on +x (290 to 358) and -x
    // (242 to 310) meet. c1's +x is chosen, and meets c2's chosen -x on b3 (342 to 380). Saving
    // another side for c1 would leave room for -x, so the words say what is in the way. G56 has
    // the same for two places on one side.
    const back = changed({
      "other:BACK": (from) => ({
        ...connectorOf(from, "test-bc:B38"),
        fits: ["test-bc:s40q"],
        bbox_mm: [
          [-30, -14, 0],
          [38, 14, 38],
        ],
      }),
    });
    const doc = joint("B38", {
      bars: { b3: upright(400, 0, 520) },
      connections: {
        c1: { connector: "other:BACK", qty: 2, connector_sides: { "b2.a": ["+x"] } },
        c2: butt("b1", "b3.a", ["-x"], { connector: "test-bc:B38" }),
      },
    });
    expect(outcomes(derive(doc, back))).toEqual([
      "c1.k1 unplaced clash",
      "c1.k2 unplaced no-side",
      "c2.k1 unplaced clash",
    ]);
    expect(says(doc, "c1.k2", back)).toEqual({
      reason: "no-side",
      text: "+x: a place chosen there meets another; -x: one would meet its own on +x, which is chosen but conflicts",
      refs: undefined,
    });
  });
});

describe("a listed choice, saved beside another for the same end (bc 7)", () => {
  const at = (across_mm: number) => ({ face: "+x", across_mm });
  const error = (i: number, side: string, other: string) =>
    `connection c1 connector_sides/b2.a/${i}: connector_sides: b2.a's side +x at ${side} meets its own on +x at ${other}, which is chosen too, so its bracket is not drawn`;

  it("can meet it, and each entry then has its own error: `choices` is for one side alone", () => {
    // 50 wide brackets on an 80 face: at -20 (-45 to 5) and 20 (-5 to 45), they overlap by 10. With
    // -20 chosen, the second bracket is a guess on -x, and both records list all four places.
    const saved = (...sides: Json[]) =>
      derive(
        joint(
          "B50",
          all(rail("Q80"), post("Q80"), {
            connections: { c1: { qty: 2, connector_sides: { "b2.a": sides } } },
          }),
        ),
        items,
      );
    const one = saved(at(-20));
    expect(errors(one)).toEqual([]);
    expect(outcomes(one)).toEqual(["c1.k1 placed chosen", "c1.k2 assumed sides"]);
    for (const c of one.connectors) {
      expect(c.status !== "unplaced" && c.choices?.map((x) => `${x.face} ${x.across}`)).toEqual([
        "+x -20",
        "+x 20",
        "-x -20",
        "-x 20",
      ]);
    }
    // Each can be saved alone, but these two can't be saved together.
    expect(outcomes(saved(at(20)))).toEqual(["c1.k1 placed chosen", "c1.k2 assumed sides"]);
    const two = saved(at(-20), at(20));
    expect(outcomes(two)).toEqual(["c1.k1 unplaced clash", "c1.k2 unplaced clash"]);
    expect(errors(two)).toEqual([error(0, "-20.00", "20.00"), error(1, "20.00", "-20.00")]);
  });

  it("meets it on a live pattern's copy too, where only the template reports it", () => {
    // The same joint on a 1,200 rail, with a copy 400 along it: the copy's two clash as the
    // template's do, and the errors are the template's two alone (a copy reports none).
    const d = derive(
      joint(
        "B50",
        all(rail("Q80"), post("Q80"), {
          bars: { b1: { b: [1200, 0, 0] } },
          connections: { c1: { qty: 2, connector_sides: { "b2.a": [at(-20), at(20)] } } },
          patterns: { pt1: { template: ["b2", "c1"], along: "b1", pitch_mm: 400, count: 2 } },
        }),
      ),
      items,
    );
    expect(outcomes(d)).toEqual([
      "c1.k1 unplaced clash",
      "c1.k2 unplaced clash",
      "c1@1.k1 unplaced clash",
      "c1@1.k2 unplaced clash",
    ]);
    expect(errors(d)).toEqual([error(0, "-20.00", "20.00"), error(1, "20.00", "-20.00")]);
  });
});
