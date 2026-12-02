import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { ConnectorItem } from "#catalog/schema/items.ts";
import type { ItemSource } from "../items.ts";
import { openProject } from "../project/open.ts";
import { FIXTURES, mergePatch } from "../testing.ts";
import { type Derived, derive } from "./derive.ts";

/**
 * What is said of a side chosen for a bracket (`connector_sides`, bc 7) that can't be used, and
 * where: each error is at the path of what it is about. That is the whole field, one end
 * (`connector_sides/b2.a`), or one entry (`connector_sides/b2.a/1`), counted from 0 in the list as
 * it is saved. A wrong entry changes nothing else, so each case also says how its brackets stand.
 * Conflicts and what edits do to a path are tested in `connectors.test.ts` and
 * `connector-sides.test.ts`.
 */

let items: ItemSource;
beforeAll(async () => {
  const project = await openProject(join(FIXTURES, "golden-gen", "G56"));
  expect(project.diagnostics).toEqual([]);
  items = project.items;
});

type Json = Record<string, unknown>;
type Side = string | { face: string; across_mm: number };

const bar = (item: string, a: number[], b: number[], more: Json = {}): Json => ({
  item: `test-bc:${item}`,
  a,
  b,
  ...more,
});

/** A rail along X from 0 to 600, and a post on it at x = 300, both 40 x 40, with one bracket. */
function joint(...patches: Json[]): Json {
  return patches.reduce((doc, patch) => mergePatch(doc, patch) as Json, {
    schema: "alukit.project/1",
    name: "errors",
    catalogs: ["../../catalogs/test-bc"],
    bars: {
      b1: bar("Q40", [0, 0, 0], [600, 0, 0]),
      b2: bar("Q40", [300, 0, 0], [300, 0, 520]),
    },
    connections: {
      c1: { type: "butt", through: "b1", ends: ["b2.a"], connector: "test-bc:B38" },
    },
  });
}

const c1 = (more: Json): Json => ({ connections: { c1: more } });
const named = (sides: Record<string, Side[]>): Json => c1({ connector_sides: sides });
const both = (item: string): Json => ({
  bars: { b1: { item: `test-bc:${item}` }, b2: { item: `test-bc:${item}` } },
});

/** Errors in full: code, entity, field, the entities they name, and the message. */
const said = (d: Derived): string[] =>
  d.diagnostics
    .filter((x) => x.severity === "error")
    .map(
      (x) =>
        `${x.code} ${x.entity}${x.field ? ` ${x.field}` : ""} [${(x.refs ?? []).join(" ")}]: ${x.message}`,
    );

/** An error of c1's sides, as `said` writes it. */
const wrong = (path: string, refs: string, text: string) =>
  `connection c1 connector_sides${path} [${refs}]: connector_sides: ${text}`;

/** How each bracket stands, in order: its end, its status, and why. */
const stands = (d: Derived): string[] =>
  d.connectors.map((c) => {
    const why = c.status === "placed" ? c.by : c.status === "assumed" ? c.why : c.reason;
    const side = c.status === "unplaced" || !c.side ? "" : ` ${c.side.face} ${c.side.across}`;
    return `${c.end} ${c.status} ${why}${side}`;
  });

/** The same items, with one changed. */
function changed(id: string, change: (item: ConnectorItem) => void): ItemSource {
  const found = items.item(id);
  if (!found.ok || found.item.kind !== "connector") throw new Error(`${id} is no connector`);
  const item = structuredClone(found.item);
  change(item);
  const made = { ok: true, id, item } as ReturnType<ItemSource["item"]>;
  return { ...items, item: (ref) => (ref === id ? made : items.item(ref)) };
}

describe("an error of the whole field (bc 7)", () => {
  // In words, with no field's name (the designer's re-check): the app shows them as a reason.
  const NO_RULE = (id: string, lacks: string) =>
    `${id} has no rule to place it: a corner bracket has two mounts, facing (0, 0, -1) and (-1, 0, 0), each with its holes on its own plane, and a box, but ${lacks}; a pin has a head diameter`;
  // A wrong end beside it says nothing more: with no bracket, no end of the field is used.
  const sides = named({ "b2.a": ["+x"], "b2.b": ["+x"] });
  const whole = (text: string) => wrong("", "", `${text}, so the sides named for it are not used`);

  const NO_SIDE: [string, string | null, string][] = [
    ["no connector", null, "c1 has no connector"],
    ["a joint recipe", "R-HOLD", "test-bc:R-HOLD is a joint recipe, which has no body"],
    ["an item of another kind", "SCR-M8x16", "test-bc:SCR-M8x16 is no connector"],
    [
      "a pin",
      "QC40",
      "test-bc:QC40 is a pin, which stands where its head is seated and takes no side",
    ],
    ["a bracket with no data", "B38-BARE", NO_RULE("test-bc:B38-BARE", "it has no mounts")],
    ["a plate", "PLATE", NO_RULE("test-bc:PLATE", "it has 1 mount")],
    [
      "a bracket with a stray hole",
      "B38-STRAY",
      NO_RULE("test-bc:B38-STRAY", "a hole of its first mount is off its plane"),
    ],
    [
      "one that has both a head and two mounts",
      "B38-HEAD",
      "test-bc:B38-HEAD has a pin's head diameter and a corner's two mounts, and it can't be both",
    ],
  ];

  it.each(NO_SIDE)("says why no side can be used, once: %s", (_name, item, text) => {
    const connector = c1({ connector: item === null ? null : `test-bc:${item}` });
    const before = said(derive(joint(connector), items));
    expect(said(derive(joint(connector, sides), items))).toEqual([whole(text), ...before]);
    expect(before).toEqual([]);

    // The default connector is the butt's own when it names none, and is named itself.
    if (item === null) return;
    const byDefault = { defaults: { butt: { connector: `test-bc:${item}` } } };
    const d = derive(joint(c1({ connector: null }), byDefault, sides), items);
    expect(said(d)).toEqual([whole(text)]);
  });

  it.each(NO_SIDE)("says nothing of a field that names no side: %s", (_name, item) => {
    const connector = item === null ? null : `test-bc:${item}`;
    const own = [c1({ connector })];
    const byDefault = [c1({ connector: null }), { defaults: { butt: { connector } } }];
    for (const patches of item === null ? [own] : [own, byDefault]) {
      const doc = joint(...patches, named({}));
      expect(doc).toHaveProperty("connections.c1.connector_sides", {});
      const d = derive(doc, items);
      const without = derive(joint(...patches), items);
      expect(d.diagnostics).toEqual(without.diagnostics);
      expect(d.connectors).toEqual(without.connectors);
    }
  });

  type Mounts = NonNullable<ConnectorItem["mounts"]>;
  const mounts = (item: ConnectorItem) => item.mounts as Mounts;
  it.each<[string, (item: ConnectorItem) => void]>([
    ["it has no box", (b) => delete (b as Partial<ConnectorItem>).bbox_mm],
    [
      "its box has no room in it",
      (b) => {
        b.bbox_mm = [
          [0, -14, 0],
          [38, -14, 38],
        ];
      },
    ],
    ["it has 1 mount", (b) => mounts(b).pop()],
    ["it has 3 mounts", (b) => mounts(b).push(structuredClone(mounts(b)[0] as Mounts[number]))],
    [
      "its mounts face other ways",
      (b) => {
        (mounts(b)[1] as Mounts[number]).plane.normal = [1, 0, 0];
      },
    ],
    [
      "one of its mounts has no hole on its plane",
      (b) => {
        (mounts(b)[1] as Mounts[number]).holes = [];
      },
    ],
    [
      "a hole of its second mount is off its plane",
      (b) => {
        mounts(b)[1]?.holes?.push({ at_mm: [2, 0, 10], d_mm: 5 });
      },
    ],
  ])("says what the item lacks: %s", (lacks, change) => {
    const d = derive(joint(sides), changed("test-bc:B38", change));
    expect(said(d)).toEqual([whole(NO_RULE("test-bc:B38", lacks))]);
    expect(stands(d)).toEqual(["b2.a unplaced no-rule"]);
  });

  it("adds nothing to an item that isn't there, which is its own error", () => {
    const missing = c1({ connector: "test-bc:NONE" });
    const own = ["item c1 connector []: no item test-bc:NONE"];
    expect(said(derive(joint(missing), items))).toEqual(own);
    expect(said(derive(joint(missing, sides), items))).toEqual(own);
  });

  it("uses the sides for a default bracket, as for the butt's own", () => {
    const byDefault = { defaults: { butt: { connector: "test-bc:B38" } } };
    const d = derive(joint(c1({ connector: null }), byDefault, named({ "b2.a": ["-x"] })), items);
    expect(said(d)).toEqual([]);
    expect(stands(d)).toEqual(["b2.a placed chosen -x 0"]);
  });
});

describe("an error of one end (bc 7)", () => {
  it("names each end that isn't the butt's, and uses the others", () => {
    const sides = { "b10.a": ["+x"], "b2.b": ["+x"], "b2.a": ["-x"], "b1.a": ["+x"] };
    const d = derive(joint(named(sides)), items);
    // Diagnostics of one entity and code are in the order of their fields, as text.
    expect(said(d)).toEqual(
      ["b1.a", "b10.a", "b2.b"].map((end) =>
        wrong(
          `/${end}`,
          end.slice(0, -2),
          `${end} is not one of c1's ends, so its sides are not used`,
        ),
      ),
    );
    expect(stands(d)).toEqual(["b2.a placed chosen -x 0"]);
  });

  const under = { b3: bar("Q40", [300, 0, -400], [300, 0, 0]) };
  const across = (z: number) => bar("Q40", [300, -100, z], [300, 100, z]);
  const tail = "between b1 and b2.a, and nothing says which of them the bracket bears on";
  it.each<[string, Json[], string, string]>([
    [
      "body",
      [c1({ through: { body: "test-bc:CUBE", at: [300, 0, 0] } })],
      "b2",
      "the joint is through test-bc:CUBE, a body, which has no grooves",
    ],
    [
      "end-face",
      [{ bars: under }, c1({ through: "b3.b" })],
      "b2 b3",
      "the joint is through b3.b, a bar's end, which has no grooves",
    ],
    ["lifted", [c1({ spacer_mm: 5 })], "b2 b1", `a spacer lies ${tail}`],
    // Held by its own screw through the stack, so that derive has nothing to say of it.
    [
      "lifted",
      [{ bars: { b3: across(40) } }, c1({ connector: "test-bc:B38-SCREW", stack: ["b3"] })],
      "b2 b1 b3",
      `b3 lies ${tail}`,
    ],
    [
      "angled",
      // Leaning 100 in 520: atan(100 / 520) = 10.885 degrees.
      [{ bars: { b2: { b: [400, 0, 520], ends: { a: { cut: "angle" } } } } }],
      "b2 b1",
      "b2 is 10.89° off square to b1's face +y",
    ],
  ])(
    "says once why its brackets take no side, however many it names: %s",
    (reason, ps, refs, text) => {
      expect(said(derive(joint(...ps), items))).toEqual([]);
      const d = derive(joint(...ps, named({ "b2.a": ["+x", "-x", "+y"] })), items);
      expect(said(d)).toEqual([wrong("/b2.a", refs, `${text}, so b2.a's sides are not used`)]);
      expect(stands(d)).toEqual([`b2.a unplaced ${reason}`]);
    },
  );

  it("is said of that end alone", () => {
    const lean = { b2: { b: [400, 0, 520], ends: { a: { cut: "angle" } } } };
    const two = { bars: { ...lean, b3: bar("Q40", [100, 0, 0], [100, 0, 520]) } };
    const sides = named({ "b3.a": ["-x"], "b2.a": ["-x"] });
    const d = derive(joint(two, c1({ ends: ["b3.a", "b2.a"] }), sides), items);
    const text = "b2 is 10.89° off square to b1's face +y, so b2.a's sides are not used";
    expect(said(d)).toEqual([wrong("/b2.a", "b2 b1", text)]);
    expect(stands(d)).toEqual(["b3.a placed chosen -x 0", "b2.a unplaced angled"]);
  });
});

describe("an end that has no face to bear on (bc 7)", () => {
  const Q = "test-bc:Q40";
  const NONE = "test-bc:NONE";
  const gone = (id: string) => `item ${id} item []: no item test-bc:NONE`;
  const fails = (id: string) => `depends on ${id}, which could not be resolved`;
  /** Across the rail's top at z, under the post and not under one at x = 100. */
  const across = (z: number, item = "Q40") => bar(item, [300, -100, z], [300, 100, z]);
  /** Its end b is under the post's foot. */
  const under = (more: Json = {}) => ({ b3: bar("Q40", [300, 0, -400], [300, 0, 0], more) });
  const other = { b4: bar("Q40", [100, 0, 0], [100, 0, 520]) };
  const body = (at: unknown, item = "CUBE") => c1({ through: { body: `test-bc:${item}`, at } });
  const on = (st: Json) => body({ on: { at_mm: 300, ...st } });
  const run = {
    bars: {
      b6: bar("Q40", [0, 900, 0], [300, 900, 0]),
      b7: bar("Q40", [300, 900, 0], [600, 900, 0]),
    },
    runs: { r1: ["b6", "b7"] },
    connections: { c9: { type: "splice", ends: ["b6.b", "b7.a"] } },
  };
  const miss = (end: string, text: string) => `butt-miss c1 [${end}]: ${end}${text}`;
  const stack = (refs: string, text: string) => `connection c1 stack [${refs}]: stack: ${text}`;
  const misses = stack("b5", "b4.a: the centre line of b4 misses stack[0] b5");
  const leaning = "b2.a is cut at 10.89° by c1: declare its cut";
  const uncut = `angled-end b2.a [c1]: ${leaning} ("angle" or "square"); it is drawn square at its design point`;
  const grazes = "plane b2.a [c1]: c1: the plane is parallel to b2's axis";
  /** The stack's bracket has a screw of its own, which needs a hole. */
  const undrilled = "connection c1 []: b2.a meets b1 at an angle: no face to drill";
  const twice = (names: string) =>
    `two-providers b2.a [${names}]: b2.a has 2 providers (${names.replace(" ", ", ")}); it falls back to the default`;
  const again = { connections: { c2: { type: "butt", through: "b1", ends: ["b2.a"] } } };
  const stacked = [
    { bars: { ...other, b5: across(40) } },
    // Its own screw holds the stack.
    c1({ ends: ["b2.a", "b4.a"], stack: ["b5"], connector: "test-bc:B38-SCREW" }),
  ];

  /** A bar from a node that stands on it. Only these, runs, pivots and params can be in a cycle. */
  const loop = (id: string) => ({
    nodes: { n1: { on: { bar: id, at_mm: 100 } } },
    bars: { [id]: { a: "n1" } },
  });
  const cycle = (id: string) =>
    [id, "n1"].map((x) => `cycle ${x} []: a dependency cycle: n1 → ${id} → n1`);

  type Case = [name: string, end: string, patches: Json[], derives: string[]];
  /** Each case's end has no face, and what derive says of it, as it did before there were sides. */
  const check = (end: string, patches: Json[], derives: string[], own: boolean) => {
    const before = said(derive(joint(...patches), items));
    expect([...before].sort()).toEqual([...derives].sort());
    const d = derive(joint(...patches, named({ [end]: ["+x", "-x"] })), items);
    const why = `${end} has no face to bear on, and Problems says why`;
    const id = end.slice(0, -2);
    expect(said(d).filter((x) => !before.includes(x))).toEqual(
      own ? [wrong(`/${end}`, id, `${why}, so ${end}'s sides are not used`)] : [],
    );
    expect(said(d).filter((x) => before.includes(x))).toEqual(before);
    const its = d.connectors.filter((c) => c.end === end);
    expect(its).toEqual([
      expect.objectContaining({ status: "unplaced", reason: "unresolved", text: why, refs: [id] }),
    ]);
  };

  it.each<Case>([
    [
      "its through bar isn't there",
      "b2.a",
      [c1({ through: "b9" })],
      ["ref c1 [b9]: through: no bar b9"],
    ],
    [
      "its through bar did not derive",
      "b2.a",
      [{ bars: { b1: { item: NONE } } }],
      [gone("b1"), `ref c1 through [b1]: through: ${fails("b1")}`],
    ],
    [
      "its through bar is in a cycle",
      "b2.a",
      [loop("b1")],
      [...cycle("b1"), `ref c1 through [b1]: through: ${fails("b1")}`],
    ],
    [
      "its own bar isn't there",
      "b9.a",
      [c1({ ends: ["b9.a"] })],
      ["ref c1 [b9]: no bar b9 (in b9.a)"],
    ],
    [
      "its line misses the through bar",
      "b2.a",
      [{ bars: { b2: { a: [300, 100, 0], b: [300, 100, 520] } } }],
      [miss("b2.a", ": the centre line of b2 misses b1")],
    ],
    [
      "its line meets an edge",
      "b2.a",
      [{ bars: { b2: { a: [300, 19.995, 0], b: [300, 19.995, 520] } } }],
      [miss("b2.a", ": the centre line of b2 crosses b1 within 0.01 mm of an edge")],
    ],
    [
      "it is the through bar's own",
      "b1.a",
      [c1({ ends: ["b2.a", "b1.a"] })],
      [
        "two-providers b1.a [c1 c1]: b1.a has 2 providers (c1, c1); it falls back to the default",
        miss("b1.a", " is an end of the through bar itself"),
      ],
    ],
    [
      "its line is parallel to the end face",
      "b2.b",
      [
        { bars: { ...under(), b2: { a: [0, 0, 100], b: [280, 0, 100] } } },
        c1({ through: "b3.b", ends: ["b2.b"] }),
      ],
      [miss("b2.b", ": the centre line is parallel to b3.b's end face")],
    ],
    [
      "its line is outside the end face",
      "b2.a",
      [{ bars: { ...under(), b2: { a: [340, 0, 0], b: [340, 0, 520] } } }, c1({ through: "b3.b" })],
      [
        miss(
          "b2.a",
          ": the centre line crosses b3.b's end face outside b3's prism, or within 0.01 mm of a side face",
        ),
      ],
    ],
    ["its stack isn't there", "b2.a", [c1({ stack: ["b9"] })], ["ref c1 [b9]: stack: no bar b9"]],
    [
      "its stack did not derive",
      "b2.a",
      [{ bars: { b3: across(40, "NONE") } }, c1({ stack: ["b3"] })],
      [gone("b3"), `ref c1 stack [b3]: stack: ${fails("b3")}`],
    ],
    [
      "its stack lies off the face",
      "b2.a",
      [{ bars: { b3: across(50) } }, c1({ stack: ["b3"] })],
      [
        stack(
          "b3",
          "stack[0] b3 does not lie on b1's face +y: its face -y is 10.00 mm off it along its normal",
        ),
      ],
    ],
    ["its own line misses the stack, and another's doesn't", "b4.a", stacked, [misses]],
    [
      "its joint has a stack and a spacer",
      "b2.a",
      [{ bars: { b3: across(40) } }, c1({ stack: ["b3"], spacer_mm: 5 })],
      [stack("", "give spacer_mm or a stack, not both: the stack's bars are the spacer")],
    ],
    [
      "its joint has both, and its own bar did not derive",
      "b2.a",
      [...stacked, { bars: { b2: { item: NONE } } }, c1({ spacer_mm: 5 })],
      [
        gone("b2"),
        stack("", "give spacer_mm or a stack, not both: the stack's bars are the spacer"),
      ],
    ],
    [
      "its spacer can't be read",
      "b2.a",
      [c1({ spacer_mm: "nope + 1" })],
      ['expr c1 spacer_mm []: spacer_mm: unknown name "nope"'],
    ],
    [
      "its spacer is a parameter in a cycle",
      "b2.a",
      [{ params: { p: "q", q: "p" } }, c1({ spacer_mm: "p" })],
      [
        "expr c1 spacer_mm []: spacer_mm: param p has an error",
        "cycle p []: a dependency cycle: p → q → p",
        "cycle q []: a dependency cycle: p → q → p",
      ],
    ],
    [
      "its body isn't there",
      "b2.a",
      [body([300, 0, 0], "NONE")],
      ["item c1 through/body []: no item test-bc:NONE"],
    ],
    [
      "its body has no box",
      "b2.a",
      [body([300, 0, 0], "B38-BARE")],
      ["item c1 through/body []: test-bc:B38-BARE has no bounding box to act as a through member"],
    ],
    [
      "its line misses the body",
      "b2.a",
      [body([300, 100, 0])],
      [miss("b2.a", ": the centre line of b2 misses the body")],
    ],
    [
      "its body is at a node that isn't there",
      "b2.a",
      [body("n9")],
      ["ref c1 through/at [n9]: through/at: no node n9"],
    ],
    [
      "its body is at a point that can't be read",
      "b2.a",
      [body(["nope", 0, 0])],
      ['expr c1 through/at[0] []: through/at[0]: unknown name "nope"'],
    ],
    [
      "its body is at a pivot that isn't there",
      "b2.a",
      [body({ pivot: "c8" })],
      ["ref c1 through/at [c8]: through/at: no connection c8"],
    ],
    [
      "its body is on a bar that isn't there",
      "b2.a",
      [on({ bar: "b9" })],
      ["ref c1 through/at/on [b9]: through/at/on: no bar b9"],
    ],
    [
      "its body is on a bar that did not derive",
      "b2.a",
      [{ bars: { b3: across(40, "NONE") } }, on({ bar: "b3" })],
      [gone("b3"), `ref c1 through/at/on [b3]: through/at/on: ${fails("b3")}`],
    ],
    [
      "its body's offset can't be read",
      "b2.a",
      [on({ bar: "b1", off_mm: ["nope", 0] })],
      ['expr c1 through/at/on/off_mm[0] []: through/at/on/off_mm[0]: unknown name "nope"'],
    ],
    // Codes of a station's own: any error of where the joint's body is says why.
    [
      "its body is placed from a cut",
      "b2.a",
      [on({ bar: "b1", from: "a.cut" })],
      [
        'station c1 through/at/on/from []: through/at/on: a point other bars depend on measures from a design point, not from "a.cut"',
      ],
    ],
    [
      "its body is in a groove that isn't there",
      "b2.a",
      [on({ bar: "b1", groove: "+y.2" })],
      [
        "station c1 through/at/on/groove []: through/at/on: section test-bc:Q40 has 1 groove on +y, not 2",
      ],
    ],
    [
      "its body is on a run's joint",
      "b2.a",
      [run, on({ bar: "r1" })],
      [
        "joint c1 through/at/on [r1]: through/at/on: the station is on r1's joint between b6 and b7; name the piece instead",
      ],
    ],
  ])("adds nothing where the butt's own error says why: %s", (_name, end, patches, derives) => {
    check(end, patches, derives, false);
  });

  it.each<Case>([
    [
      "the end face's bar isn't there",
      "b2.a",
      [c1({ through: "b9.b" })],
      ["ref b2.a [b9]: c1: no bar b9"],
    ],
    [
      "the end face's bar did not derive",
      "b2.a",
      [{ bars: under({ item: NONE }) }, c1({ through: "b3.b" })],
      [`ref b2.a c1 [b3.b]: c1: ${fails("b3.b")}`, gone("b3")],
    ],
    [
      "the end face comes from another end's",
      "b2.a",
      [
        {
          bars: {
            ...under({ ends: { b: { plane: { of: "b4.a" } } } }),
            b4: { item: Q, a: [300, 0, 0], b: [300, 400, 0] },
          },
        },
        c1({ through: "b3.b" }),
      ],
      [
        "chain b2.a [b3.b c1]: c1 reads b3.b, whose own plane comes from another end (b3.ends.b.plane): a chain of end providers; b2.a falls back to the default",
        "plane b3.b [b3.ends.b.plane]: b3.ends.b.plane: the plane is parallel to b3's axis",
      ],
    ],
    ["its own bar did not derive", "b2.a", [{ bars: { b2: { item: NONE } } }], [gone("b2")]],
    ["its own bar is in a cycle", "b2.a", [loop("b2")], cycle("b2")],
    [
      "its own bar's point isn't there",
      "b2.a",
      [{ bars: { b2: { a: "n9" } } }],
      ["ref b2 a [n9]: a: no node n9"],
    ],
    [
      "its own bar has no length",
      "b2.a",
      [{ bars: { b2: { b: [300, 0, 0] } } }],
      ["zero-length b2 b []: the bar is shorter than 0.01 mm"],
    ],
    ["another butt has the end too", "b2.a", [again], [twice("c1 c2")]],
    [
      "the end has a plane of its own",
      "b2.a",
      [{ bars: { b2: { ends: { a: { plane: { point: [300, 0, 20], normal: [0, 0, 1] } } } } } }],
      [twice("b2.ends.a.plane c1")],
    ],
    ["the end's cut is not declared", "b2.a", [{ bars: { b2: { b: [400, 0, 520] } } }], [uncut]],
    [
      // It slopes by 1e-5, or 0.0006 degrees, down through the rail's top at x = 500.
      "its line only grazes the face",
      "b2.a",
      [{ bars: { b2: { a: [400, 0, 19.999], b: [2400, 0, 20.019] } } }],
      [grazes],
    ],
    // An error of the butt that isn't this end's reason says nothing of it.
    [
      "another end's line misses the through bar",
      "b2.a",
      [
        { bars: { b2: { b: [400, 0, 520] }, b4: bar("Q40", [100, 90, 0], [100, 90, 520]) } },
        c1({ ends: ["b2.a", "b4.a"] }),
      ],
      [uncut, miss("b4.a", ": the centre line of b4 misses b1")],
    ],
    [
      "another end's bar isn't there",
      "b2.a",
      [{ bars: { b2: { b: [400, 0, 520] } } }, c1({ ends: ["b2.a", "b9.a"] })],
      [uncut, "ref c1 [b9]: no bar b9 (in b9.a)"],
    ],
    [
      "another end's line misses the stack, and two butts have this one",
      "b2.a",
      [...stacked, again],
      [misses, twice("c1 c2")],
    ],
    [
      "another end's line misses the stack, and this one's cut is not declared",
      "b2.a",
      [...stacked, { bars: { b2: { b: [400, 0, 520] } } }],
      [misses, uncut, undrilled],
    ],
    [
      // The same slope leaves the rail's top, at z = 60, at x = 3 km, and the stack's at 7 km. The
      // stack lies along one side of a wider rail, and b4 stands on the other.
      "another end's line misses the stack, and this one's only grazes the face",
      "b2.a",
      [
        ...stacked,
        {
          bars: {
            b1: { item: "test-bc:Q120", b: [1e7, 0, 0] },
            b2: { a: [2.9e6, -40, 59], b: [8e6, -40, 110] },
            b4: { a: [100, 40, 0], b: [100, 40, 520] },
            b5: { a: [0, -40, 80], b: [1e7, -40, 80] },
          },
        },
      ],
      [misses, grazes, undrilled],
    ],
    [
      "another end's line misses the stack, and this one's bar did not derive",
      "b2.a",
      [...stacked, { bars: { b2: { item: NONE } } }],
      [misses, gone("b2")],
    ],
    [
      "its through_end doesn't apply, and its cut is not declared",
      "b2.a",
      [
        { bars: { ...under(), b2: { b: [400, 0, 520] } } },
        c1({ through: "b3.b", through_end: "node" }),
      ],
      [
        uncut,
        "connection c1 through_end []: through_end does not apply when through is a bar's end",
      ],
    ],
    [
      // The body stands unturned, so this isn't why.
      "its body's turn can't be read, and its cut is not declared",
      "b2.a",
      [{ bars: { b2: { b: [400, 0, 520] } } }, body({ pos: [300, 0, 0], rot_deg: ["nope", 0, 0] })],
      [uncut, 'expr c1 through/at/rot_deg[0] []: through/at/rot_deg[0]: unknown name "nope"'],
    ],
  ])("says so at the end where only something else does: %s", (_name, end, patches, derives) => {
    check(end, patches, derives, true);
  });

  it("gives an end named twice its sides once, at the first", () => {
    const own = "connection c1 [b2.a]: c1 names b2.a twice";
    const ends = c1({ ends: ["b2.a", "b2.a"] });
    expect(said(derive(joint(ends), items))).toEqual([own]);
    const d = derive(joint(ends, named({ "b2.a": ["-x", "+x"] })), items);
    expect(said(d)).toEqual([own, wrong("/b2.a/1", "b2", "b2.a has 1 bracket, so +x is not used")]);
    // The chosen side takes its place, so the second bracket has only the other.
    expect(stands(d)).toEqual(["b2.a placed chosen -x 0", "b2.a placed fit +x 0"]);
  });

  it("refuses a stack with a connector's own spacer, once, and says why (X2)", () => {
    // This spacer is made up. The committed items that have one have no rule to place them.
    const id = "test-bc:B38-SCREW";
    const spaced = changed(id, (item) => {
      item.spacer_mm = 5;
    });
    // Two posts, so that the same refusal at each end could be said twice. One stack bar lies
    // along the rail, under both.
    const posts = [{ bars: other }, c1({ ends: ["b2.a", "b4.a"], connector: id })];
    const stack = [{ bars: { b3: bar("Q40", [0, 0, 40], [600, 0, 40]) } }, c1({ stack: ["b3"] })];
    const feet = (d: Derived, z: number, cut: number) => {
      for (const post of ["b2", "b4"]) {
        expect(d.bars.get(post)?.ends.a.point[2]).toBeCloseTo(z, 6);
        expect(d.bars.get(post)?.lengths.cut).toBeCloseTo(cut, 6);
      }
    };

    // By hand: each post is drawn from z = 0 to 520, and the rail's top is at 40 / 2 = 20. Without
    // its spacer, the same connector takes the stack, 40 deep: 20 + 40 = 60, and 520 - 60 = 460.
    const control = derive(joint(...posts, ...stack), items);
    expect(said(control)).toEqual([]);
    feet(control, 60, 460);
    expect(control.butts.get("c1")?.ends.map((e) => e.end)).toEqual(["b2.a", "b4.a"]);
    expect(stands(control)).toEqual(["b2.a unplaced lifted", "b4.a unplaced lifted"]);
    // Without the stack, its spacer lifts the ends: 20 + 5 = 25, and 520 - 25 = 495.
    feet(derive(joint(...posts), spaced), 25, 495);

    // With both, neither does: each end stays on its default plane, at its design point.
    const d = derive(joint(...posts, ...stack), spaced);
    const errors = d.diagnostics.filter((x) => x.severity === "error");
    expect(errors.map(({ message: _, ...rest }) => rest)).toEqual([
      { severity: "error", code: "connection", entity: "c1", field: "stack", refs: [] },
    ]);
    feet(d, 0, 520);
    expect(d.butts.has("c1")).toBe(false);
    expect(d.connectors).toEqual(
      ["b2", "b4"].map((post, i) =>
        expect.objectContaining({
          id: `c1.k${i + 1}`,
          item: id,
          end: `${post}.a`,
          status: "unplaced",
          reason: "unresolved",
          text: `${post}.a has no face to bear on, and Problems says why`,
          refs: [post],
        }),
      ),
    );
    // Its words are last, so that a wrong one can't hide what is checked above.
    expect(errors.map((x) => x.message)).toEqual([
      `stack: the connector ${id} has a spacer_mm of its own, and nothing says whether its spacer or the stack lies nearer the face`,
    ]);
  });
});

describe("an error of one entry (bc 7)", () => {
  const X = (across_mm: number): Side => ({ face: "+x", across_mm });
  const qty = (n: number) => c1({ qty: n });
  const short = { bars: { b1: { b: [320, 0, 0] } } };
  const low = { bars: { b2: { b: [300, 0, 40] } } };
  type Case = [name: string, Json[], Side[], string[], string[]];
  const at = (i: number, text: string, refs = "b2") => wrong(`/b2.a/${i}`, refs, text);
  const noFit = (why: string) => `no bracket fits on b2.a's side +x (${why}), so it is not used`;

  it.each<Case>([
    [
      "each past the number of brackets",
      [],
      ["+x", "-x", X(0)],
      [
        at(1, "b2.a has 1 bracket, so -x is not used"),
        at(2, "b2.a has 1 bracket, so +x at 0.00 is not used"),
      ],
      ["b2.a placed chosen +x 0"],
    ],
    [
      // The first two are all it looks at, used or not.
      "one past it, after one that isn't used",
      [qty(2)],
      ["+y", "+x", "-x"],
      [
        at(0, "b2's side +y does not face along b1, so it is not used", "b2 b1"),
        at(2, "b2.a has 2 brackets, so -x is not used"),
      ],
      ["b2.a placed chosen +x 0", "b2.a placed fit -x 0"],
    ],
    [
      "a side named again as an object",
      [qty(2)],
      ["+x", X(0)],
      [at(1, "b2.a's side +x is named twice, so the second is not used")],
      ["b2.a placed chosen +x 0", "b2.a placed fit -x 0"],
    ],
    [
      "a side named again as a face",
      [qty(2)],
      [X(0), "+x"],
      [at(1, "b2.a's side +x is named twice, so the second is not used")],
      ["b2.a placed chosen +x 0", "b2.a placed fit -x 0"],
    ],
    [
      "a side turned 45° from the rail",
      [{ bars: { b2: { roll_deg: 45 } } }],
      ["+x"],
      [at(0, "b2's side +x does not face along b1, so it is not used", "b2 b1")],
      ["b2.a unplaced turned"],
    ],
    [
      // The post's side is at x = 320, and the bracket's hole 25 from it, at 345.
      "a side past the rail's end",
      [short],
      ["+x"],
      [at(0, noFit("a hole is past b1's end"), "b2 b1")],
      ["b2.a placed fit -x 0"],
    ],
    [
      // The post is cut at z = 20, and the bracket's hole is 25 above that, at 45.
      "a side past the post's own end",
      [low],
      ["+x"],
      [at(0, noFit("a hole is past b2's end"))],
      ["b2.a unplaced no-side"],
    ],
    [
      "a side past both, which names the rail",
      [low, short],
      ["+x"],
      [at(0, noFit("a hole is past b1's end"), "b2 b1")],
      ["b2.a unplaced no-side"],
    ],
    [
      // The pad is round the hole at x = 345, and b3 stands on 330 to 370.
      "a side under a bar",
      [{ bars: { b3: bar("Q40", [350, 0, 20], [350, 0, 300]) } }],
      ["+x"],
      [at(0, noFit("under b3"), "b2 b3")],
      ["b2.a placed fit -x 0"],
    ],
    [
      "a side whose grooves don't meet the rail's",
      [{ bars: { b2: { a: [300, 10, 0], b: [300, 10, 520] } } }],
      ["+x"],
      [at(0, noFit("no groove lines up"))],
      ["b2.a unplaced no-side"],
    ],
    [
      "a place that isn't there",
      [],
      [X(5)],
      [
        at(
          0,
          "no bracket stands at 5.00 on b2.a's side +x, so it is not used; one can stand at 0.00",
        ),
      ],
      ["b2.a assumed sides +x 0"],
    ],
    [
      "a place just over tol.len away",
      [],
      [X(0.0101)],
      [
        at(
          0,
          "no bracket stands at 0.01 on b2.a's side +x, so it is not used; one can stand at 0.00",
        ),
      ],
      ["b2.a assumed sides +x 0"],
    ],
    ["and none for one just within it", [], [X(0.0099)], [], ["b2.a placed chosen +x 0"]],
    ["nor on the other side", [], [X(-0.0099)], [], ["b2.a placed chosen +x 0"]],
  ])("is at its place in the list: %s", (_name, patches, sides, errors, want) => {
    expect(said(derive(joint(...patches), items))).toEqual([]);
    const d = derive(joint(...patches, named({ "b2.a": sides })), items);
    expect(said(d)).toEqual(errors);
    expect(stands(d)).toEqual(want);
  });

  // Q80's grooves are 20 either side of the middle of each face, and Q120's are there and at 40.
  it.each([
    ["Q80", "2 places", "-20.00 and 20.00", 20],
    ["Q120", "3 places", "-40.00, 0.00 and 40.00", 40],
  ])("lists a face's places where one has to be named: on %s", (item, count, places, good) => {
    const on = (sides: Side[], n = 1) =>
      derive(joint(both(item), qty(n), named({ "b2.a": sides })), items);
    expect(said(on(["+x"]))).toEqual([
      at(0, `b2.a's side +x has ${count}, so it needs an across_mm (${places}) and is not used`),
    ]);
    expect(said(on([X(5)]))).toEqual([
      at(
        0,
        `no bracket stands at 5.00 on b2.a's side +x, so it is not used; one can stand at ${places}`,
      ),
    ]);
    const near = on([X(good + 0.005)]);
    expect(said(near)).toEqual([]);
    expect(stands(near)).toEqual([`b2.a placed chosen +x ${good}`]);
    expect(said(on([X(good), X(good + 0.005)], 2))).toEqual([
      at(1, `b2.a's side +x at ${good}.00 is named twice, so the second is not used`),
    ]);
  });

  it("names every bar in the way of a face's places", () => {
    // The rail's top is at z = 40, and the post's side at x = 340. Its two places' holes are at
    // x = 365, at y = -20 and 20: b3 stands on one and b4 on the other.
    const stand = (y: number) => bar("Q40", [365, y, 40], [365, y, 300]);
    const bars = { bars: { b4: stand(20), b3: stand(-20) } };
    const d = derive(joint(both("Q80"), bars, named({ "b2.a": ["+x"] })), items);
    expect(said(d)).toEqual([at(0, noFit("under b3 and b4"), "b2 b3 b4")]);
  });

  it("keeps each end's own path, and each entry's own place in it", () => {
    // Brackets 38 long stand in the 60 between the posts at 300 and 400, on facing sides.
    const two = { bars: { b3: bar("Q40", [400, 0, 0], [400, 0, 520]) } };
    const ends = c1({ ends: ["b3.a", "b2.a"], qty: 2 });
    const sides = named({ "b3.a": ["-x", "+y"], "b2.a": ["+y", "+x"] });
    const d = derive(joint(two, ends, sides), items);
    const faces = (b: string) => `${b}'s side +y does not face along b1, so it is not used`;
    const meets = (end: string, side: string, other: string) =>
      `${end}'s side ${side} meets c1's at ${other}, which is chosen too, so its bracket is not drawn`;
    expect([...said(d)].sort()).toEqual([
      wrong("/b2.a/0", "b2 b1", faces("b2")),
      wrong("/b2.a/1", "b2 b3 c1", meets("b2.a", "+x", "b3.a")),
      wrong("/b3.a/0", "b3 b2 c1", meets("b3.a", "-x", "b2.a")),
      wrong("/b3.a/1", "b3 b1", faces("b3")),
    ]);
  });
});
