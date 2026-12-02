import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { CatalogSet } from "#catalog/link.ts";
import { endsAt } from "../corners/arrange.ts";
import { arrangeBatch, takeOut } from "../corners/batch.ts";
import { clearSides } from "../corners/sides.ts";
import { derive } from "../derive/derive.ts";
import { pinLock } from "../lock/pin.ts";
import { documentRefs } from "../lock/refs.ts";
import { lockItems } from "../lock/source.ts";
import { projectText } from "../project/canonical.ts";
import { openLiveCatalogs } from "../project/open.ts";
import { FIXTURES } from "../testing.ts";
import { History } from "./history.ts";
import type { CommandEnv, RawDoc, State } from "./types.ts";

/**
 * Taking an end out of a butt takes out the sides chosen for it (bc 7). Four edits do: `transform`
 * and `moveEnd` when they detach, the corner tool (`takeOut`), and the app's Detach, which sends
 * the `setConnection` that `clearSides` completes. Before, each left the entry, which derive then
 * reported, and which chose the side again when the end came back.
 */

let set: CatalogSet;
let ENV: CommandEnv;
beforeAll(async () => {
  const live = await openLiveCatalogs(join(FIXTURES, "golden-gen", "G56"), {
    catalogs: ["../../catalogs/test-bc"],
  });
  expect(live.diagnostics).toEqual([]);
  set = live.set;
  ENV = { today: "2026-11-30", live: set };
});

type Json = Record<string, unknown>;

/** A rail along X with a post at its end a, b2, whose end a is at a corner, and two more on it. */
function doc(c1: Json): RawDoc {
  const post = (x: number) => ({ item: "test-bc:Q40", a: [x, 0, 0], b: [x, 0, 600] });
  return {
    schema: "alukit.project/1",
    name: "leave",
    catalogs: ["../../catalogs/test-bc"],
    bars: {
      b1: { item: "test-bc:Q40", a: [0, 0, 0], b: [1800, 0, 0] },
      b2: post(0),
      b3: post(600),
      b4: post(1200),
    },
    connections: { c1: { type: "butt", through: "b1", ...c1 } },
  } as RawDoc;
}

function stateOf(document: RawDoc): State {
  const r = pinLock(set, documentRefs(document), undefined, { kind: "refresh" });
  return { doc: document, lock: r.lock };
}

const derived = (s: State) => derive(s.doc, lockItems(s.lock));
const conns = (s: State) => (s.doc.connections ?? {}) as Record<string, Json>;
const errors = (s: State) =>
  derived(s)
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => `${d.entity} ${d.field}: ${d.message}`);

/** The corner at the rail's end a, as the corner tool finds it. Its ends include the rail's own. */
function corner(s: State) {
  const at = [0, 0, 0] as const;
  const ends = endsAt(derived(s), at);
  expect(ends).toEqual(["b1.a", "b2.a"]);
  return { at, ends };
}

/** Each edit that takes b2.a out of c1, as one step; and how b2.a then comes back to c1. */
const EDITS: Record<string, { out: (s: State) => object[]; back: (s: State) => object[] }> = {
  "transform, detaching": {
    out: () => [{ cmd: "transform", args: { ids: ["b2"], by: [0, 300, 0], joined: "detach" } }],
    back: () => [{ cmd: "transform", args: { ids: ["b2"], by: [0, -300, 0] } }],
  },
  "moveEnd, detaching": {
    out: () => [{ cmd: "moveEnd", args: { end: "b2.a", by_mm: -100, detach: true } }],
    back: () => [{ cmd: "moveEnd", args: { end: "b2.a", by_mm: 100 } }],
  },
  "the corner tool": {
    out: (s) => arrangeBatch(s.doc, [corner(s)], "x"),
    back: () => [{ cmd: "removeEntity", args: { id: "c2" } }],
  },
  "setConnection, as the app's Detach completes it": {
    out: (s) => {
      const c = conns(s).c1 as Json;
      const ends = (c.ends as string[]).filter((e) => e !== "b2.a");
      return ends.length === 0
        ? [{ cmd: "removeEntity", args: { id: "c1" } }]
        : [
            {
              cmd: "setConnection",
              args: { id: "c1", set: { ends, ...clearSides(c, ["b2.a"]) } },
            },
          ];
    },
    back: () => [],
  },
};
const NAMES = Object.keys(EDITS);
const edit = (name: string) => EDITS[name] as (typeof EDITS)[string];

/** Applies a batch that must succeed. It is one step of the history. */
function apply(h: History, commands: object[]): void {
  if (commands.length === 0) return;
  const rev = h.rev;
  const r = h.apply(commands, ENV);
  if (!r.ok) throw new Error(`refused: ${JSON.stringify(r.failed)}`);
  expect(h.rev).toBe(rev + 1);
}

const X = ["+x"];
const M = ["-x"];
const THREE = ["b2.a", "b3.a", "b4.a"];
/** c1's ends and sides, and the sides it has once b2.a is out: undefined for no field. */
const SIDES: [string, string[], Json | undefined, Json | undefined][] = [
  ["one of two ends", ["b2.a", "b3.a"], { "b2.a": X, "b3.a": M }, { "b3.a": M }],
  [
    "one of three, the others in their order",
    THREE,
    { "b4.a": X, "b2.a": X, "b3.a": M },
    { "b4.a": X, "b3.a": M },
  ],
  ["the last entry: the field goes too", THREE, { "b2.a": X }, undefined],
  [
    "entries with an across",
    THREE,
    { "b2.a": [{ face: "+x", across_mm: 0 }], "b3.a": [{ face: "-x", across_mm: 0 }] },
    { "b3.a": [{ face: "-x", across_mm: 0 }] },
  ],
  [
    "an entry already wrong, for an end that c1 doesn't have",
    THREE,
    { "b3.b": ["+y"], "b2.a": X },
    { "b3.b": ["+y"] },
  ],
  [
    "one for the corner's other end, which c1 doesn't have either",
    THREE,
    { "b1.a": X, "b2.a": X },
    { "b1.a": X },
  ],
  ["only that one", THREE, { "b1.a": X }, { "b1.a": X }],
  ["none for the end", THREE, { "b3.a": M }, { "b3.a": M }],
  ["a field already empty", THREE, {}, {}],
  ["no field", THREE, undefined, undefined],
];

describe("taking an end out of a butt (bc 7)", () => {
  it.each(SIDES)(
    "leaves the same sides, whichever edit takes it out: %s",
    (_n, ends, was, want) => {
      // Every other field stays, and in its place: hole_faces too, whose entry none of them drops.
      const rest = { hole_faces: { "b2.a": "+x" }, connector: "test-bc:B38", label: "kept" };
      const sides = (s: Json | undefined) => (s === undefined ? {} : { connector_sides: s });
      const start = stateOf(doc({ ends, ...sides(was), ...rest }));
      const c1 = {
        type: "butt",
        through: "b1",
        ends: ends.filter((e) => e !== "b2.a"),
        ...sides(want),
        ...rest,
      };
      const all = NAMES.map((name) => {
        const h = new History(start);
        apply(h, edit(name).out(h.current));
        return [name, JSON.stringify(conns(h.current).c1)];
      });
      expect(all).toEqual(NAMES.map((name) => [name, JSON.stringify(c1)]));
    },
  );

  /** Two ends, each with its side chosen; and how c1's brackets stand, by end. */
  const chosen = () =>
    stateOf(
      doc({
        ends: ["b2.a", "b3.a"],
        connector_sides: { "b2.a": X, "b3.a": M },
        connector: "test-bc:B38",
      }),
    );
  const how = (s: State) =>
    derived(s)
      .connectors.filter((c) => c.connection === "c1")
      .map((c) => `${c.end} ${c.status === "placed" ? c.by : c.status}`);

  it.each(NAMES)("adds no error: %s", (name) => {
    const h = new History(chosen());
    expect(errors(h.current)).toEqual([]);
    expect(how(h.current)).toEqual(["b2.a chosen", "b3.a chosen"]);
    apply(h, edit(name).out(h.current));
    expect(errors(h.current)).toEqual([]);
    expect(how(h.current)).toEqual(["b3.a chosen"]);
  });

  it.each(NAMES)("does not choose the old side when the end is back: %s", (name) => {
    const h = new History(chosen());
    apply(h, edit(name).out(h.current));
    apply(h, [
      ...edit(name).back(h.current),
      { cmd: "setConnection", args: { id: "c1", set: { ends: ["b2.a", "b3.a"] } } },
    ]);
    // At the rail's end only one side has room, so the rule itself gives it: it isn't a choice.
    expect(how(h.current)).toEqual(["b2.a fit", "b3.a chosen"]);
    expect(errors(h.current)).toEqual([]);
  });

  it.each(NAMES)(
    "takes the butt with its last end, and leaves the rest as without sides: %s",
    (name) => {
      const after = [{ connector_sides: { "b2.a": X, "b3.b": M } }, {}].map((sides) => {
        const h = new History(stateOf(doc({ ends: ["b2.a"], ...sides, connector: "test-bc:B38" })));
        apply(h, edit(name).out(h.current));
        expect(conns(h.current)).not.toHaveProperty("c1");
        return projectText(h.current.doc);
      });
      expect(after[0]).toBe(after[1]);
    },
  );

  it.each(NAMES)(
    "is one step, which undo and redo take back and give again exactly: %s",
    (name) => {
      for (const [, ends, was] of SIDES) {
        const sides = was === undefined ? {} : { connector_sides: was };
        const start = stateOf(doc({ ends, ...sides, connector: "test-bc:B38" }));
        const text = JSON.stringify(start);
        const h = new History(start);
        apply(h, edit(name).out(h.current));
        const after = h.current;
        const changed = JSON.stringify(after);
        expect(h.undo().ok).toBe(true);
        expect(h.current).toBe(start);
        expect(JSON.stringify(h.current)).toBe(text);
        expect(h.redo().ok).toBe(true);
        expect(h.current).toBe(after);
        expect(JSON.stringify(h.current)).toBe(changed);
      }
    },
  );

  it("still leaves a plain setConnection's entry, which derive reports: it changes only its fields", () => {
    const sides = { "b2.a": X, "b3.a": M };
    const start = stateOf(
      doc({ ends: ["b2.a", "b3.a"], connector_sides: sides, connector: "test-bc:B38" }),
    );
    const h = new History(start);
    apply(h, [{ cmd: "setConnection", args: { id: "c1", set: { ends: ["b3.a"] } } }]);
    expect(conns(h.current).c1?.connector_sides).toEqual(sides);
    expect(errors(h.current)).toEqual([
      "c1 connector_sides/b2.a: connector_sides: b2.a is not one of c1's ends, so its sides are not used",
    ]);
  });
});

describe("without the field, each edit is what it was (bc 7)", () => {
  // Recorded on the code before this: the commands, what the log says, and c1 as written.
  const C1 =
    '    "c1": { "type": "butt", "through": "b1", "ends": ["b3.a", "b4.a"], "through_end": { "end": "a", "mode": "cover" }, "hole_faces": { "b2.a": "+x" }, "connector": "test-bc:B38", "qty": 1, "label": "kept" }';
  it.each([
    [
      "transform, detaching",
      '[{"cmd":"transform","args":{"ids":["b2"],"by":[0,300,0],"joined":"detach"}}]',
      '[{"rev":1,"source":"cli","what":"transform","text":"move b2 by [0, 300, 0], freed from c1","commands":[{"cmd":"transform","args":{"ids":["b2"],"by":[0,300,0],"joined":"detach"}}]}]',
      C1,
    ],
    [
      "moveEnd, detaching",
      '[{"cmd":"moveEnd","args":{"end":"b2.a","by_mm":-100,"detach":true}}]',
      '[{"rev":1,"source":"cli","what":"moveEnd","text":"shorten b2 at end a to 500 mm, freed from c1","commands":[{"cmd":"moveEnd","args":{"end":"b2.a","by_mm":-100,"detach":true}}]}]',
      C1,
    ],
    [
      "the corner tool",
      '[{"cmd":"setConnection","args":{"id":"c1","set":{"ends":["b3.a","b4.a"]}}},{"cmd":"autoConnect","args":{"at":[0,0,0],"prefer":"x","connector":"test-bc:B38","qty":1}}]',
      '[{"rev":1,"source":"cli","what":"setConnection, autoConnect","text":"change c1\'s ends, joined at 1 end","commands":[{"cmd":"setConnection","args":{"id":"c1","set":{"ends":["b3.a","b4.a"]}}},{"cmd":"autoConnect","args":{"at":[0,0,0],"connector":"test-bc:B38","qty":1,"prefer":"x"}}]}]',
      `${C1},\n    "c2": { "type": "butt", "through": "b1", "ends": ["b2.a"], "through_end": "none", "connector": "test-bc:B38", "qty": 1 }`,
    ],
  ])("%s", (name, commands, log, written) => {
    const h = new History(
      stateOf(
        doc({
          ends: THREE,
          through_end: { end: "a", mode: "cover" },
          connector: "test-bc:B38",
          label: "kept",
          hole_faces: { "b2.a": "+x" },
          qty: 1,
        }),
      ),
    );
    const batch = edit(name).out(h.current);
    expect(JSON.stringify(batch)).toBe(commands);
    apply(h, batch);
    expect(JSON.stringify(h.log())).toBe(log);
    const lines = projectText(h.current.doc)
      .split("\n")
      .filter((l) => /"c\d+":/.test(l));
    expect(lines.join("\n")).toBe(written);
  });
});

describe("clearSides", () => {
  const butt = (sides?: unknown, ends = THREE): Json => ({
    type: "butt",
    through: "b1",
    ends,
    ...(sides === undefined ? {} : { connector_sides: sides }),
  });
  it.each<[string, unknown, string[], Json]>([
    ["no field", butt(), ["b2.a"], {}],
    ["one end", butt({ "b2.a": X, "b3.a": M }), ["b2.a"], { connector_sides: { "b2.a": null } }],
    [
      "several ends at once, as one result",
      butt({ "b4.a": X, "b2.a": X, "b3.a": M }),
      ["b2.a", "b4.a"],
      { connector_sides: { "b4.a": null, "b2.a": null } },
    ],
    ["the last entry", butt({ "b2.a": X }), ["b2.a"], { connector_sides: null }],
    ["all of several", butt({ "b2.a": X, "b3.a": M }), THREE, { connector_sides: null }],
    ["entries for other ends alone", butt({ "b3.a": M }), ["b2.a"], {}],
    [
      "an entry already wrong, beside one that goes",
      butt({ "b9.a": X, "b2.a": X }),
      ["b2.a"],
      { connector_sides: { "b2.a": null } },
    ],
    ["an entry already wrong, for an end not in the butt", butt({ "b1.a": X }), ["b1.a"], {}],
    ["an entry that is not a list", butt({ "b2.a": 3 }), ["b2.a"], { connector_sides: null }],
    ["a field already empty", butt({}), ["b2.a"], {}],
    ["a field that is no object", butt(["b2.a"]), ["b2.a"], {}],
    ["no ends", butt({ "b2.a": X }), [], {}],
    ["a joint that is no butt", { ...butt({ "b2.a": X }), type: "pivot" }, ["b2.a"], {}],
    ["no connection", undefined, ["b2.a"], {}],
  ])("%s", (_name, conn, gone, want) => {
    const before = JSON.stringify(conn);
    const got = clearSides(conn, gone);
    expect(JSON.stringify(got)).toBe(JSON.stringify(want));
    expect(JSON.stringify(conn)).toBe(before);
  });

  it("is what takeOut adds, once for all of a butt's ends at several corners", () => {
    const d = doc({ ends: THREE, connector_sides: { "b2.a": X, "b3.a": M, "b4.a": X } });
    const at = [0, 0, 0] as const;
    expect(
      takeOut(d, [
        { at, ends: ["b1.a", "b2.a"] },
        { at, ends: ["b4.a"] },
      ]),
    ).toEqual([
      {
        cmd: "setConnection",
        args: {
          id: "c1",
          set: { ends: ["b3.a"], connector_sides: { "b2.a": null, "b4.a": null } },
        },
      },
    ]);
  });
});
