import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { CatalogSet } from "#catalog/link.ts";
import { type Derived, derive } from "../derive/derive.ts";
import { derivedJson } from "../derive/output.ts";
import { compareIds } from "../ids.ts";
import { pinLock } from "../lock/pin.ts";
import { documentRefs } from "../lock/refs.ts";
import { lockItems } from "../lock/source.ts";
import { openLiveCatalogs } from "../project/open.ts";
import { FIXTURES, mergePatch } from "../testing.ts";
import { applyBatch } from "./apply.ts";
import { History } from "./history.ts";
import { mapSide } from "./maps.ts";
import { rewriteEntity, type Side } from "./rewrite.ts";
import type { CommandEnv, RawDoc, State } from "./types.ts";

/**
 * A wrong entry of `connector_sides` (bc 7) is an error that changes nothing else. That goes for
 * edits too: one that rewrites the joint must do exactly what it would do without the entry. An
 * entry for an end of a bar the butt joins follows that bar, as its ends do. Any other is kept as
 * it was, but never as the key of one of the joint's new ends, where it would choose a side that
 * nobody chose. So each edit is made twice, with a wrong entry and without it, and compared.
 *
 * The one exception is an entry for a bar that doesn't exist. Its key is a reference, as those of
 * `hole_faces` are, and a command doesn't write an entity that refers to what doesn't exist.
 *
 * The sections here have no bores: finding the symmetries of one that does takes much longer.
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
type End = "a" | "b";

const post = (x: number, y = 0, more: Json = {}): Json => ({
  item: "test-bc:Q120",
  a: [x, y, 0],
  b: [x, y, 600],
  ...more,
});

/** b2's chosen place: on a post rolled 90, an edit that turns its section over turns its across. */
const CHOSEN = [{ face: "+y", across_mm: 40 }];

/**
 * A rail along X, centred at x = 700, with b2 on its top at x = 400. b3 stands apart and joins
 * nothing. Across x = 700, b2's image would be at 1000 and b3's at 1200.
 */
function doc(end: End, patch: Json = {}): RawDoc {
  const foot = [400, 0, 0];
  const top = [400, 0, 600];
  return mergePatch(
    {
      schema: "alukit.project/1",
      name: "wrong",
      catalogs: ["../../catalogs/test-bc"],
      bars: {
        b1: { item: "test-bc:Q120", a: [0, 0, 0], b: [1400, 0, 0] },
        b2: post(400, 0, { roll_deg: 90, ...(end === "a" ? {} : { a: top, b: foot }) }),
        b3: post(200, 500),
      },
      connections: {
        c1: {
          type: "butt",
          through: "b1",
          ends: [`b2.${end}`],
          connector: "test-bc:B38",
          connector_sides: { [`b2.${end}`]: CHOSEN },
        },
      },
    },
    patch,
  ) as RawDoc;
}

function stateOf(document: RawDoc): State {
  const r = pinLock(set, documentRefs(document), undefined, { kind: "refresh" });
  expect(r.missing).toEqual([]);
  return { doc: document, lock: r.lock };
}

const derived = (s: State): Derived => derive(s.doc, lockItems(s.lock));
const conns = (d: RawDoc) => d.connections as Record<string, Json>;

/** How each joint's bracket stands: where one was chosen, or why AluKit's choice is a guess. */
const how = (s: State) =>
  (derivedJson(derived(s)).connectors as Json[]).map(
    (c) => `${c.connection} ${c.status} ${c.by ?? c.why}`,
  );

/** The document with one more entry in c1's field, written first or last. */
function plus(document: RawDoc, key: string, list: unknown, at: "first" | "last"): RawDoc {
  const c1 = conns(document).c1 as Json;
  const rest = (c1.connector_sides ?? {}) as Json;
  const connector_sides = at === "first" ? { [key]: list, ...rest } : { ...rest, [key]: list };
  return { ...document, connections: { ...conns(document), c1: { ...c1, connector_sides } } };
}

/** The document without the entries named, and every other key where it was. */
function minus(document: RawDoc, gone: Record<string, string>): RawDoc {
  const left = Object.entries(conns(document)).map(([id, c]): [string, Json] => {
    const key = gone[id];
    if (key === undefined) return [id, c];
    const { connector_sides, ...rest } = c;
    const sides = Object.entries(connector_sides as Json).filter(([k]) => k !== key);
    // The field goes with its last entry, as it does in the edits.
    return [id, sides.length === 0 ? rest : { ...c, connector_sides: Object.fromEntries(sides) }];
  });
  return { ...document, connections: Object.fromEntries(left) };
}

/** Takes c1's field out of the document it is merged into. */
const NONE = { connections: { c1: { connector_sides: null } } };

/** A real place, so that it would be drawn as a chosen one if an edit made its entry right. */
const WRONG = [{ face: "-y", across_mm: -40 }];

/**
 * Makes an edit with and without an entry, and checks that nothing else differs: what the edit
 * answers, the whole document, with its keys in order, the lock, and all that derive makes of it.
 * `after` is the entry's key afterwards in each connection that has it, and its list there. An
 * entry that is dropped is in none.
 *
 * An edit's answer lists what it changed. So it lists a joint where only the wrong entry's key
 * changed, as it followed its bar, and that is the one difference its answer may have.
 */
function unchanged(
  base: RawDoc,
  key: string,
  edit: readonly object[],
  after: Record<string, [string, unknown]>,
): void {
  const plain = applyBatch(stateOf(base), edit, ENV);
  if (!plain.ok) throw new Error(`refused without it: ${JSON.stringify(plain.failed)}`);
  // Were a valid list the same as the wrong one, this couldn't tell which of the two was kept.
  const wrong = [WRONG, ...Object.values(after).map(([, list]) => list)];
  for (const c of [...Object.values(conns(base)), ...Object.values(conns(plain.state.doc))]) {
    for (const list of Object.values((c.connector_sides ?? {}) as Json)) {
      expect(wrong).not.toContainEqual(list);
    }
  }
  for (const at of ["first", "last"] as const) {
    const start = stateOf(plus(base, key, WRONG, at));
    const r = applyBatch(start, edit, ENV);
    if (!r.ok) throw new Error(`refused, written ${at}: ${JSON.stringify(r.failed)}`);

    const has = Object.entries(conns(r.state.doc)).flatMap(([id, c]) => {
      const sides = (c.connector_sides ?? {}) as Json;
      const own = (conns(plain.state.doc)[id]?.connector_sides ?? {}) as Json;
      return Object.entries(sides).flatMap(([k, list]) =>
        Object.hasOwn(own, k) ? [] : [[id, [k, list]] as const],
      );
    });
    expect(Object.fromEntries(has), at).toEqual(after);
    const text = (d: RawDoc, id: string) => JSON.stringify(conns(d)[id]);
    const moved = has.flatMap(([id]) => {
      const same = text(base, id) === text(plain.state.doc, id);
      return same && text(start.doc, id) !== text(r.state.doc, id) ? [id] : [];
    });
    if (moved.length > 0) expect(edit).toHaveLength(1);
    expect(r.results, at).toEqual(
      plain.results.map((x) => ({
        ...x,
        changed: [...new Set([...x.changed, ...moved])].sort(compareIds),
      })),
    );
    const keys = Object.fromEntries(has.map(([id, [k]]) => [id, k]));
    expect(JSON.stringify(minus(r.state.doc, keys)), at).toBe(JSON.stringify(plain.state.doc));
    expect(r.state.lock, at).toEqual(plain.state.lock);

    // Derive says each is not one of its joint's ends, and makes all the rest the same.
    const { diagnostics: said, ...made } = derivedJson(derived(r.state)) as unknown as {
      diagnostics: Json[];
    };
    const { diagnostics: before, ...model } = derivedJson(derived(plain.state)) as unknown as {
      diagnostics: Json[];
    };
    expect(made, at).toEqual(model);
    const own = has.map(([id, [k]]) => `${id} connector_sides/${k}`);
    const isOwn = (d: Json) => own.includes(`${d.entity} ${d.field}`);
    expect(
      said.filter((d) => !isOwn(d)),
      at,
    ).toEqual(before);
    expect(said.filter(isOwn).map((d) => d.message)).toEqual(
      has
        .map(
          ([id, [k]]) =>
            `connector_sides: ${k} is not one of ${id}'s ends, so its sides are not used`,
        )
        .sort(),
    );

    // And back: undo gives the document as it was, and redo what the edit made.
    const h = new History(start);
    expect(h.apply(edit, ENV).ok).toBe(true);
    const now = h.current;
    expect(JSON.stringify(now.doc)).toBe(JSON.stringify(r.state.doc));
    expect(h.undo().ok).toBe(true);
    expect(h.current).toBe(start);
    expect(h.redo().ok).toBe(true);
    expect(h.current).toBe(now);
  }
}

const mirror = (...ids: string[]) => ({
  cmd: "mirror",
  args: { ids, plane: { axis: "x", at_mm: 700 } },
});
const along = { along: "b1", pitch_mm: 300, count: 2 };
const reverse = (id: string) => ({ cmd: "reverseBar", args: { id } });
const split = (id: string) => ({ cmd: "splitBar", args: { id, at_mm: 250, run: true } });
const array = { cmd: "array", args: { ids: ["b2"], ...along } };
const live = { cmd: "addPattern", args: { template: ["b2", "c1"], ...along } };
const explode = { cmd: "explodePattern", args: { id: "pt1" } };
const IMAGE = { bars: { b4: post(1200, 500) } };

describe("an entry for a bar that the butt doesn't join (bc 7)", () => {
  const kept = (key: string, ...ids: string[]): Record<string, [string, unknown]> =>
    Object.fromEntries(ids.map((id) => [id, [key, WRONG]]));

  it.each<[string, string, Json, object[], string[]]>([
    // In Mirror, looking up b3 was a reason to leave the joint out, or to refuse and say to
    // include it. Where it has an image, its key was changed to the image's.
    ["mirroring the post, with no image of it", "b3.a", {}, [mirror("b2")], ["c1", "c2"]],
    ["and the joint, with no image of it", "b3.a", {}, [mirror("b2", "c1")], ["c1", "c2"]],
    ["mirroring the post, with an image of it", "b3.a", IMAGE, [mirror("b2")], ["c1", "c2"]],
    ["and the joint, with an image of it", "b3.b", IMAGE, [mirror("b2", "c1")], ["c1", "c2"]],
    ["reversing the post", "b3.a", {}, [reverse("b2")], ["c1"]],
    ["reversing that bar", "b3.a", {}, [reverse("b3")], ["c1"]],
    ["splitting the post", "b3.b", {}, [split("b2")], ["c1"]],
    ["splitting that bar", "b3.b", {}, [split("b3")], ["c1"]],
    ["an array", "b3.a", {}, [array], ["c1", "c2"]],
    ["a live pattern", "b3.a", {}, [live], ["c1"]],
    ["exploding one", "b3.a", {}, [live, explode], ["c1", "c2"]],
    [
      "an array of them both",
      "b3.a",
      {},
      [{ cmd: "array", args: { ids: ["b2", "b3"], ...along } }],
      ["c1", "c2"],
    ],
  ])("is kept as it was: %s", (_name, key, patch, edit, ids) => {
    for (const end of ["a", "b"] as const) {
      unchanged(doc(end, patch), key, edit, kept(key, ...ids));
    }
  });

  it.each<[string, object[], string[]]>([
    ["mirroring the post", [mirror("b2")], ["c1", "c2"]],
    ["and the joint", [mirror("b2", "c1")], ["c1", "c2"]],
    ["reversing the rail", [reverse("b1")], ["c1"]],
    ["reversing the post", [reverse("b2")], ["c1"]],
    ["splitting the post", [split("b2")], ["c1"]],
    ["an array", [array], ["c1", "c2"]],
    ["exploding a pattern", [live, explode], ["c1", "c2"]],
  ])("is kept as it was for the through bar's end: %s", (_name, edit, ids) => {
    for (const end of ["a", "b"] as const) {
      unchanged(doc(end), "b1.a", edit, kept("b1.a", ...ids));
    }
  });
});

describe("an entry for the other end of a bar that the butt joins (bc 7)", () => {
  // It follows its bar, as the valid one does: -y stays -y and -40 across turns to 40, wherever
  // b2's own +y at 40 turns to +y at -40.
  const TURNED = [{ face: "-y", across_mm: 40 }];

  it.each<[string, object[], (other: End, end: End) => Record<string, [string, unknown]>]>([
    ["reversing it", [reverse("b2")], (_o, end) => ({ c1: [`b2.${end}`, TURNED] })],
    ["reversing it twice", [reverse("b2"), reverse("b2")], (o) => ({ c1: [`b2.${o}`, WRONG] })],
    [
      "splitting it",
      [split("b2")],
      // Its end b is on the new piece, b4; its end a is still b2's.
      (o) => ({ c1: [o === "b" ? "b4.b" : "b2.a", WRONG] }),
    ],
    ["mirroring it", [mirror("b2")], (o) => ({ c1: [`b2.${o}`, WRONG], c2: [`b4.${o}`, TURNED] })],
    [
      "mirroring it and the joint",
      [mirror("b2", "c1")],
      (o) => ({ c1: [`b2.${o}`, WRONG], c2: [`b4.${o}`, TURNED] }),
    ],
    ["an array", [array], (o) => ({ c1: [`b2.${o}`, WRONG], c2: [`b4.${o}`, WRONG] })],
    ["a live pattern", [live], (o) => ({ c1: [`b2.${o}`, WRONG] })],
    ["exploding one", [live, explode], (o) => ({ c1: [`b2.${o}`, WRONG], c2: [`b4.${o}`, WRONG] })],
  ])("follows the bar: %s", (_name, edit, after) => {
    for (const end of ["a", "b"] as const) {
      const other: End = end === "a" ? "b" : "a";
      unchanged(doc(end), `b2.${other}`, edit, after(other, end));
    }
  });
});

describe("a wrong entry whose key is one of the joint's new ends (bc 7)", () => {
  // b4 stands at b2's image, so a mirror of the joint alone names it. And the document has no `ids`
  // counter, so its next bar is b4, whatever its wrong keys say: an entry for a missing b4 is one
  // for the new bar. A counter that only commands have written is never behind an id that they
  // gave out, so a removed bar's id is never given to another.
  const there = { bars: { b4: post(1000, 0, { roll_deg: 90 }) } };

  it("has the new id in these documents only because nothing has counted it", () => {
    const made = (document: RawDoc) => {
      const r = applyBatch(stateOf(document), [array], ENV);
      return r.ok && r.results[0]?.created;
    };
    expect(made(plus(doc("a"), "b4.a", WRONG, "last"))).toEqual(["b4", "c2"]);
    // With a counter as any command writes it, the id of a bar that is gone isn't used again.
    const counted = { ...doc("a"), ids: { b: 4, c: 1 } } as RawDoc;
    expect(made(plus(counted, "b4.a", WRONG, "last"))).toBe(false);
    expect(made(counted)).toEqual(["b5", "c2"]);
  });

  /** The document with no sides chosen. `null` takes a key out of what it's merged into. */
  function unchosen(document: RawDoc): RawDoc {
    const out = mergePatch(document, NONE) as RawDoc;
    expect(conns(out).c1).not.toHaveProperty("connector_sides");
    return out;
  }

  const COPIES: [string, boolean, object[]][] = [
    ["a mirror of the joint, onto the bar it names", true, [mirror("c1")]],
    ["a mirror whose new bar has its id", false, [mirror("b2")]],
    ["one that names the joint too", false, [mirror("b2", "c1")]],
    ["an array whose new bar has its id", false, [array]],
    ["an exploded pattern whose new bar has its id", false, [live, explode]],
  ];
  it.each(
    COPIES.flatMap(([name, onto, edit]) =>
      [true, false].flatMap((valid) =>
        (["a", "b"] as const).map(
          (end) => [name, valid ? "a" : "no", end, { onto, edit, valid }] as const,
        ),
      ),
    ),
  )(
    "is left out of the copy, and kept in the joint itself: %s, with %s valid entry, at end %s",
    (_name, _with, end, { onto, edit, valid }) => {
      const turned = end === "a" ? {} : { a: [1000, 0, 600], b: [1000, 0, 0] };
      const image = onto ? { bars: { b4: post(1000, 0, { roll_deg: 90, ...turned }) } } : {};
      const base = valid ? doc(end, image) : unchosen(doc(end, image));
      const key = `b4.${end}`;
      unchanged(base, key, edit, { c1: [key, WRONG] });
      // And what that means: a side that was chosen stays so in the copy, and where none was, the
      // copy's bracket is AluKit's guess. Kept, the wrong entry would choose it.
      const r = applyBatch(stateOf(plus(base, key, WRONG, "first")), edit, ENV);
      if (!r.ok) throw new Error(JSON.stringify(r.failed));
      const stands = valid ? "placed chosen" : "assumed sides";
      expect(how(r.state)).toEqual([`c1 ${stands}`, `c2 ${stands}`]);
    },
  );

  it.each([true, false])(
    "is left out of the joint itself when a split gives it that end (a valid entry: %s)",
    (valid) => {
      // b2.b, the joint's end, is on the new piece, b4. The joint is the one rewritten, so its
      // wrong entry goes, and the field with its last entry.
      const base = valid ? doc("b") : unchosen(doc("b"));
      unchanged(base, "b4.b", [split("b2")], {});
      const r = applyBatch(stateOf(plus(base, "b4.b", WRONG, "first")), [split("b2")], ENV);
      if (!r.ok) throw new Error(JSON.stringify(r.failed));
      expect(how(r.state)).toEqual([valid ? "c1 placed chosen" : "c1 assumed sides"]);
      // The new piece's other end is no end of the joint, so its entry is kept.
      unchanged(base, "b4.a", [split("b2")], { c1: ["b4.a", WRONG] });
    },
  );

  it("leaves the other keys where they were, valid and wrong", () => {
    // b2 and b5 are joined, and their images are b4 and b6. b3 is apart, and has no image.
    const two = doc("a", {
      bars: { ...there.bars, b5: post(600), b6: post(800) },
      connections: { c1: { ends: ["b2.a", "b5.a"] } },
    });
    const c1 = conns(two).c1 as Json;
    const sides: Json = {
      "b2.a": CHOSEN,
      "b3.a": WRONG,
      "b4.a": WRONG,
      "b5.a": [{ face: "+x", across_mm: 40 }],
    };
    for (const order of [
      ["b3.a", "b5.a", "b4.a", "b2.a"],
      ["b4.a", "b2.a", "b3.a", "b5.a"],
      ["b2.a", "b5.a", "b3.a", "b4.a"],
    ]) {
      const connector_sides = Object.fromEntries(order.map((k) => [k, sides[k]]));
      const start = { ...two, connections: { c1: { ...c1, connector_sides } } } as RawDoc;
      const r = applyBatch(stateOf(start), [mirror("c1")], ENV);
      if (!r.ok) throw new Error(JSON.stringify(r.failed));
      const name: Record<string, string> = { "b2.a": "b4.a", "b5.a": "b6.a", "b3.a": "b3.a" };
      const copy = (conns(r.state.doc).c2 as Json).connector_sides as Json;
      expect(Object.keys(copy)).toEqual(order.flatMap((k) => name[k] ?? []));
      // By hand (§4.3, §4.4): an upright post's y starts along world +Y, so b2 and b4, rolled 90,
      // have x along +Y and y along -X, and b5 and b6 have x along +X and y along +Y. The mirror
      // turns a face along X round, and keeps both u's, along Y.
      expect(copy).toEqual({
        "b3.a": WRONG,
        "b4.a": [{ face: "-y", across_mm: 40 }],
        "b6.a": [{ face: "-x", across_mm: 40 }],
      });
      expect(JSON.stringify((conns(r.state.doc).c1 as Json).connector_sides)).toBe(
        JSON.stringify(connector_sides),
      );
    }
  });

  /** A butt of b2.a with these sides, rewritten so that b2 becomes b9 and nothing else moves. */
  const renamed = (connector_sides: Json) =>
    (
      rewriteEntity(
        "connections",
        "c1",
        { type: "butt", through: "b1", ends: ["b2.a"], connector_sides },
        { end: (e) => (e === "b2.a" ? "b9.a" : e === "b2.b" ? "b9.b" : e) },
      ) as Json
    ).connector_sides;

  it("is dropped wherever it is written, and the first of two wrong ones with one key is kept", () => {
    const [valid, wrong, other] = [["+x"], ["-x"], ["+y"]];
    for (const sides of [
      { "b2.a": valid, "b9.a": wrong },
      { "b9.a": wrong, "b2.a": valid },
    ]) {
      expect(JSON.stringify(renamed(sides))).toBe(JSON.stringify({ "b9.a": valid }));
    }
    // Alone, it would be b9.a's own side. The field goes with it, and an empty field stays.
    expect(renamed({ "b9.a": wrong })).toBeUndefined();
    expect(renamed({})).toEqual({});
    expect(JSON.stringify(renamed({ "b2.b": wrong, "b9.b": other, "b2.a": valid }))).toBe(
      JSON.stringify({ "b9.b": wrong, "b9.a": valid }),
    );
    expect(JSON.stringify(renamed({ "b9.b": other, "b2.b": wrong, "b2.a": valid }))).toBe(
      JSON.stringify({ "b9.b": other, "b9.a": valid }),
    );
  });
});

describe("an entry for a bar that doesn't exist (bc 7)", () => {
  const missing = (bar: string, entity = "c1") => ({
    code: "ref",
    entity,
    field: `connector_sides/${bar}.a`,
    refs: [bar],
    message: `connector_sides/${bar}.a: there is no bar ${bar}`,
  });
  const set = (connector_sides: unknown) => ({
    cmd: "setConnection",
    args: { id: "c1", set: { connector_sides } },
  });
  /** Two posts, so that taking one out of the joint leaves it. */
  const two = {
    bars: { b5: post(600) },
    connections: { c1: { ends: ["b2.a", "b5.a"] } },
  };

  /** The edit is refused with exactly these errors, and nothing has changed. */
  function refused(h: History, edit: readonly object[], index: number, errors: object[]): void {
    const { current, rev } = h;
    const text = JSON.stringify(current);
    const r = h.apply(edit, ENV);
    if (r.ok) throw new Error(`written: ${JSON.stringify(conns(h.current.doc))}`);
    expect(r.failed.index).toBe(index);
    expect(r.failed.errors).toEqual(errors);
    expect(h.current).toBe(current);
    expect(h.rev).toBe(rev);
    expect(JSON.stringify(h.current)).toBe(text);
  }

  it.each<[string, End, Json, object[], string, number]>([
    ["reversing the post", "a", {}, [reverse("b2")], "c1", 0],
    ["splitting it, at the joint's end", "b", {}, [split("b2")], "c1", 0],
    ["an array", "a", {}, [array], "c2", 0],
    ["exploding a pattern", "a", {}, [live, explode], "c2", 1],
    ["a mirror of the post, whose joint comes along", "a", {}, [mirror("b2")], "c2", 0],
    ["a mirror that names the joint", "a", {}, [mirror("b2", "c1")], "c2", 0],
    [
      "setting another field of the joint",
      "a",
      {},
      [{ cmd: "setConnection", args: { id: "c1", set: { qty: 2 } } }],
      "c1",
      0,
    ],
    [
      "moving a post out of the joint",
      "a",
      two,
      [{ cmd: "transform", args: { ids: ["b2"], by: [0, 300, 0], joined: "detach" } }],
      "c1",
      0,
    ],
    [
      "moving its end out of the joint",
      "a",
      two,
      [{ cmd: "moveEnd", args: { end: "b2.a", by_mm: -100, detach: true } }],
      "c1",
      0,
    ],
    [
      "removing one of its posts",
      "a",
      two,
      [{ cmd: "removeEntity", args: { id: "b2", cascade: true } }],
      "c1",
      0,
    ],
  ])("refuses an edit that writes the joint or a copy of it: %s", (_n, end, patch, edit, at, i) => {
    // The same edit goes through without it, so the entry is the only reason.
    const plain = applyBatch(stateOf(doc(end, patch)), edit, ENV);
    if (!plain.ok) throw new Error(`refused without it: ${JSON.stringify(plain.failed)}`);
    const h = new History(stateOf(plus(doc(end, patch), "b9.a", WRONG, "first")));
    refused(h, edit, i, [missing("b9", at)]);
  });

  it.each<[string, End, object[], boolean]>([
    ["reversing the rail", "a", [reverse("b1")], true],
    ["reversing another bar", "a", [reverse("b3")], true],
    ["splitting the post away from the joint's end", "a", [split("b2")], true],
    ["a live pattern", "a", [live], true],
    [
      "moving the rail and the post",
      "a",
      [{ cmd: "transform", args: { ids: ["b1", "b2"], by: [7, 8, 9] } }],
      true,
    ],
    [
      "removing the post, and the joint with it",
      "a",
      [{ cmd: "removeEntity", args: { id: "b2", cascade: true } }],
      false,
    ],
  ])("doesn't change one that doesn't write the joint: %s", (_name, end, edit, left) => {
    unchanged(doc(end), "b9.a", edit, left ? { c1: ["b9.a", WRONG] } : {});
  });

  it("can be cleared, by its key or with the field, and the edit then goes through", () => {
    for (const clear of [{ "b9.a": null }, null]) {
      const h = new History(stateOf(plus(doc("a"), "b9.a", WRONG, "first")));
      refused(h, [reverse("b2")], 0, [missing("b9")]);
      expect(h.apply([set(clear)], ENV).ok).toBe(true);
      expect(conns(h.current.doc).c1?.connector_sides).toEqual(
        clear === null ? undefined : { "b2.a": CHOSEN },
      );
      expect(h.apply([reverse("b2")], ENV).ok).toBe(true);
    }
  });

  it("stops an edit while any is left, so two have to be cleared in one", () => {
    const start = plus(plus(doc("a"), "b9.a", WRONG, "first"), "b8.a", WRONG, "last");
    const h = new History(stateOf(start));
    refused(h, [reverse("b2")], 0, [missing("b9"), missing("b8")]);
    refused(h, [set({ "b9.a": null })], 0, [missing("b8")]);
    refused(h, [set({ "b8.a": null })], 0, [missing("b9")]);
    // One batch of two edits is refused at its first, which leaves the other.
    refused(h, [set({ "b9.a": null }), set({ "b8.a": null })], 0, [missing("b8")]);
    expect(h.apply([set({ "b9.a": null, "b8.a": null })], ENV).ok).toBe(true);
    expect(h.apply([reverse("b2")], ENV).ok).toBe(true);
  });

  it("is still refused when one of its sides is taken out, and not its key", () => {
    const sides = [...WRONG, { face: "+y", across_mm: 40 }, { face: "+y", across_mm: 0 }];
    const h = new History(stateOf(plus(doc("a"), "b9.a", sides, "last")));
    for (const left of [sides.slice(1), sides.slice(0, 1)]) {
      refused(h, [set({ "b9.a": left })], 0, [missing("b9")]);
    }
    expect(h.apply([set({ "b9.a": null })], ENV).ok).toBe(true);
  });

  it("can't be written by a command", () => {
    refused(new History(stateOf(doc("a"))), [set({ "b9.a": WRONG })], 0, [missing("b9")]);
  });
});

describe("an entry that fails the schema (bc 7)", () => {
  // `alukit do` without a server edits a document that has one. Turning a value that is not a
  // number round would make it one: "20" would become -20, and true -1, with nothing to say so.
  const bad: unknown[] = [
    { face: "+y", across_mm: "40" },
    { face: "+y", across_mm: "abc" },
    { face: "+y", across_mm: true },
    { face: "+y", across_mm: null },
    { face: "+y", across_mm: [20] },
    { face: "+y", across_mm: Number.NaN },
    { face: "+y", across_mm: Number.POSITIVE_INFINITY },
    { face: "up", across_mm: 20 },
    { face: 1, across_mm: 20 },
    { across_mm: 20 },
    "up",
    7,
    null,
  ];
  const good: [unknown, Side][] = [
    ["+y", { face: "+y" }],
    [
      { face: "+y", across_mm: 20 },
      { face: "+y", across_mm: 20 },
    ],
  ];

  it("is never mapped, and a valid one beside it is", () => {
    const calls: Side[] = [];
    const out = rewriteEntity(
      "connections",
      "c1",
      {
        type: "butt",
        through: "b1",
        ends: ["b2.a"],
        connector_sides: { "b2.a": [...bad, ...good.map(([e]) => e)] },
      },
      {
        // A map that turns both faces and their across round.
        side: (_bar, side) => {
          calls.push(side);
          return mapSide("a", side);
        },
      },
    ) as { connector_sides: Record<string, unknown[]> };
    expect(calls).toEqual(good.map(([, side]) => side));
    expect(out.connector_sides["b2.a"]?.slice(0, bad.length)).toEqual(bad);
    expect(out.connector_sides["b2.a"]?.slice(bad.length)).toEqual([
      mapSide("a", { face: "+y" }).face,
      mapSide("a", { face: "+y", across_mm: 20 }),
    ]);
    expect(mapSide("a", { face: "+y", across_mm: 20 }).across_mm).toBe(-20);
  });

  // A key that isn't a whole bar end names no bar, whatever it starts with, so it follows none.
  // Reversing b2 would make b2.c its end a, which is right for one that joins there.
  const KEYS = ["b2.c", "b2x", "b2", "b2.", "b2.a.b", "b2.a ", "B2.a", "b9x", ".a", "a", ""];

  it.each(KEYS)("keeps a key that isn't a bar's end, and never looks it up: %j", (key) => {
    const calls: string[] = [];
    const out = rewriteEntity(
      "connections",
      "c1",
      {
        type: "butt",
        through: "b1",
        ends: ["b2.a"],
        connector_sides: { [key]: ["+x"], "b2.a": ["+x"] },
      },
      {
        end: (e) => {
          calls.push(e);
          return e === "b2.a" ? "b9.a" : "b9.b";
        },
        side: (bar, side) => {
          calls.push(bar);
          return { ...side, face: "-x" };
        },
      },
    ) as Json;
    // The end, the one key that is an end, and its side: nothing of the other key's.
    expect(calls).toEqual(["b2.a", "b2.a", "b2"]);
    expect(JSON.stringify(out.connector_sides)).toBe(
      JSON.stringify({ [key]: ["+x"], "b9.a": ["-x"] }),
    );
  });

  it.each(KEYS)("refuses an edit that would write such a key, as it was written: %j", (key) => {
    for (const end of ["a", "b"] as const) {
      for (const base of [doc(end), mergePatch(doc(end), NONE) as RawDoc]) {
        const start = stateOf(plus(base, key, WRONG, "last"));
        for (const [edit, entity] of [
          [reverse("b2"), "c1"],
          ...(end === "b" ? [[split("b2"), "c1"] as const] : []),
          [array, "c2"],
          [mirror("b2"), "c2"],
          [mirror("b2", "c1"), "c2"],
        ] as const) {
          const r = applyBatch(start, [edit], ENV);
          if (r.ok) throw new Error(`written: ${JSON.stringify(conns(r.state.doc))}`);
          const field = `connector_sides/${key}`;
          expect(r.failed.errors, `${end} ${edit.cmd}`).toEqual([
            { code: "schema", entity, field, message: `${field}: Invalid key in record` },
          ]);
        }
      }
    }
  });

  it.each(["40", true, "abc"])("refuses an edit that would write one, and says where: %j", (v) => {
    const start = stateOf(
      doc("a", {
        connections: { c1: { connector_sides: { "b2.a": [{ face: "+y", across_mm: v }] } } },
      }),
    );
    for (const [edit, field] of [
      [reverse("b2"), "connector_sides/b2.b/0"],
      [mirror("b2"), "connector_sides/b4.a/0"],
    ] as const) {
      const r = applyBatch(start, [edit], ENV);
      if (r.ok) throw new Error(`written: ${JSON.stringify(conns(r.state.doc))}`);
      expect(r.failed.errors).toEqual([expect.objectContaining({ code: "schema", field })]);
    }
  });
});
