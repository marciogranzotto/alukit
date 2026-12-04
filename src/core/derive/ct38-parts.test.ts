import { beforeAll, describe, expect, it } from "vitest";
import type { CatalogSet } from "#catalog/link.ts";
import { checkModel } from "../check/check.ts";
import { applyBatch } from "../commands/apply.ts";
import { contentHash, pinLock } from "../lock/pin.ts";
import { documentRefs } from "../lock/refs.ts";
import type { Lock } from "../lock/schema.ts";
import { lockItems } from "../lock/source.ts";
import { openLiveCatalogs } from "../project/open.ts";
import { FIXTURES, mergePatch } from "../testing.ts";
import { type Derived, derive } from "./derive.ts";
import { derivedJson } from "./output.ts";

/**
 * A CT38 placed as a part, now that p. 33 gives it a box (Forseti's catalog, real data). A part's
 * box is its body (§4.7, §5.1): it covers an access hole's mouth, is a layer of a face connection
 * or a butt's through member, is in `bbox()`. Each case derives the same document with the
 * catalog's CT38s and with their geometry taken out of the lock, as the catalog gave them before,
 * and pins what the box changes; a lock made before changes only at `lock update`, which says so
 * (`src/cli/lock.test.ts`).
 *
 * The layout: a 600 PF40-01 post b2 standing on a 1,000 rail b1, butted with CN40-01, whose 18
 * access hole is drilled 25 from the post's end, from its +y face unless something covers that
 * face's mouth (z 36 to 54, within 30 of the face).
 */

const BASE = {
  schema: "alukit.project/1",
  name: "ct38-parts",
  currency: "BRL",
  catalogs: ["forseti"],
  defaults: { bar: { item: "forseti:PF40-01", opt: { finish: "anodised" } } },
  bars: {
    b1: { a: [0, 0, 0], b: [1000, 0, 0] },
    b2: { a: [500, 0, 20], b: [500, 0, 620] },
  },
  connections: {
    c1: { type: "butt", through: "b1", ends: ["b2.a"], connector: "forseti:CN40-01" },
  },
};

const on = (face: string, at = 20) => ({
  item: "forseti:CT38-09",
  on: { bar: "b2", at_mm: at, face },
});

const FIT =
  "the head of forseti:CN40-01 at b2.a, Ø18.00, bears on 36.7 % of its seat on the lips of b1's face +y, less than 50 %";

let live: CatalogSet;
beforeAll(async () => {
  const opened = await openLiveCatalogs(FIXTURES, { catalogs: ["forseti"] });
  expect(opened.diagnostics).toEqual([]);
  live = opened.set;
});

/** The document's lock from the live catalogs, and the same with no CT38 geometry. */
function locks(doc: unknown): { now: Lock; before: Lock } {
  const now = pinLock(live, documentRefs(doc), undefined, { kind: "refresh" }).lock;
  const before = structuredClone(now);
  for (const [id, e] of Object.entries(before.items)) {
    if (!id.startsWith("forseti:CT38-")) continue;
    const item = e.item as Record<string, unknown>;
    for (const k of ["bbox_mm", "datums", "frame", "mounts", "docs"]) delete item[k];
    e.hash = contentHash(item);
  }
  return { now, before };
}

function both(patch: unknown) {
  const doc = mergePatch(BASE, patch);
  const { now, before } = locks(doc);
  return {
    doc,
    now,
    before,
    box: derive(doc, lockItems(now)),
    none: derive(doc, lockItems(before)),
  };
}

/** Each of b2's holes: its face and its distance from end a. */
const holes = (d: Derived) =>
  (d.bars.get("b2")?.ops ?? []).map((o) => (o.op === "hole" ? [o.face, o.at] : [o.op]));

const said = (d: Derived) =>
  d.diagnostics.map((x) => [x.severity, x.code, x.entity, x.message, x.refs ?? []]);

const fit = ["warn", "fit", "c1", FIT, ["b1"]];

/** `bbox()`'s three sizes, or why it can't give them, as `alukit check` reports them. */
function bbox(doc: unknown, lock: Lock) {
  const raw = {
    ...(doc as object),
    checks: ["x", "y", "z"].map((k, i) => ({
      id: `C${i + 1}`,
      value: `bbox().${k}`,
      op: ">=",
      limit: "0",
    })),
  };
  const items = lockItems(lock);
  const r = checkModel({ raw, derived: derive(raw, items), items });
  return r.checks.map((c) => c.value ?? c.problem);
}

describe("a CT38 part's box over an access hole's mouth (X9, F11)", () => {
  it("moves the hole to -y where the box's base leg lies on the mouth, metal under the box", () => {
    const { box, none } = both({ parts: { p1: on("+y") } });
    expect(holes(none)).toEqual([["+y", 25]]);
    expect(holes(box)).toEqual([["-y", 25]]);
    expect(said(box)).toEqual([fit]);
    expect(said(none)).toEqual([fit]);
  });

  // The box stands for the part: in front of the mouth here is only the empty corner between
  // its legs, which a shape would leave clear (bc), but nothing reads a shape for this, so the
  // hole moves as it would for metal.
  it("moves it where only the empty corner between the legs is in front of the mouth", () => {
    const corner = { item: "forseti:CT38-09", at: { pos: [478, 40, 20], rot_deg: [0, 0, 0] } };
    const { box, none } = both({ parts: { p1: corner } });
    expect(holes(none)).toEqual([["+y", 25]]);
    expect(holes(box)).toEqual([["-y", 25]]);
    expect(said(box)).toEqual([fit]);
  });

  it("is an error where a box covers each face, and a warning where the one left is covered later", () => {
    const all = both({ parts: { p1: on("+y"), p2: on("-y"), p3: on("+x"), p4: on("-x") } });
    expect(holes(all.none)).toEqual([["+y", 25]]);
    expect(said(all.none)).toEqual([fit]);
    expect(holes(all.box)).toEqual([["+y", 25]]);
    const share = (p: string, f: string) =>
      `${f}, where ${p} stands in front of 83.5 % of its mouth, within 30.00 of the face`;
    expect(said(all.box)).toEqual([
      [
        "error",
        "connection",
        "c1",
        `connector requires[0]: no face of b2 that the Ø18.00 hole 25.00 from b2.a could go in from on its centre line is clear (${share("p1", "+y")}; ${share("p2", "-y")}; ${share("p3", "+x")}; ${share("p4", "-x")}): it is drilled from +y, where a hole with no position goes, and its mouth cannot be reached`,
        ["b2", "p1", "p2", "p3", "p4"],
      ],
      fit,
    ]);

    const late = both({
      parts: {
        p1: { ...on("+y"), after_assembly: true },
        p2: on("-y"),
        p3: on("+x"),
        p4: on("-x"),
      },
    });
    expect(holes(late.box)).toEqual([["+y", 25]]);
    expect(said(late.box)).toEqual([
      [
        "warn",
        "connection",
        "c1",
        "connector requires[0]: the Ø18.00 hole 25.00 from b2.a is drilled from b2's face +y on its centre line, the nearest whose mouth is clear when the joint is made, where p1, placed after assembly, stands in front of 83.5 % of its mouth, within 30.00 of the face: it cannot be re-tightened once p1 is in place",
        ["b2", "p1"],
      ],
      fit,
    ]);
    expect(said(late.none)).toEqual([fit]);
  });

  it("counts a pattern's copy as well as its template", () => {
    // The post turned end for end, so its hole is 25 from end b (575 from a); the template at
    // 480 is clear of it, its copy 80 on, at 560, covers it.
    const { box, none } = both({
      bars: { b2: { a: [500, 0, 620], b: [500, 0, 20] } },
      connections: { c1: { ends: ["b2.b"] } },
      parts: { p1: on("+y", 480) },
      patterns: { pt1: { template: ["p1"], along: "b2", pitch_mm: 80, count: 2 } },
    });
    expect(holes(none)).toEqual([["+y", 575]]);
    expect(holes(box)).toEqual([["-y", 575]]);
    expect([...box.parts.keys()]).toEqual(["p1", "p1@1"]);
  });
});

describe("a CT38 part's box as a body", () => {
  it("makes it a face connection's layer, where it had no box to be one", () => {
    const { box, none } = both({
      parts: { p1: on("+y", 300) },
      connections: { c2: { type: "face", bars: ["p1", "b2"], fastening: "none" } },
    });
    expect(said(none)).toEqual([
      [
        "error",
        "face",
        "c2",
        "p1's item forseti:CT38-09 has no bounding box to act as a layer",
        ["p1"],
      ],
      fit,
    ]);
    expect(said(box)).toEqual([fit]);
    const c2 = (derivedJson(box).fastenings as Record<string, { contacts: unknown }>).c2;
    expect(c2?.contacts).toEqual([{ faces: ["-z", "+y"], gap_mm: 0 }]);
  });

  it("makes it a butt's through member, where it had no box to be one", () => {
    // A post standing on the box's top face, z = 38; the box is 28 wide, so 6 of the post's 40
    // overhang each side.
    const { box, none } = both({
      bars: { b3: { a: [700, 300, 38], b: [700, 300, 600] } },
      connections: {
        c2: {
          type: "butt",
          through: { body: "forseti:CT38-09", at: { pos: [681, 300, 0], rot_deg: [0, 0, 0] } },
          ends: ["b3.a"],
        },
      },
    });
    expect(said(none)).toEqual([
      ["error", "item", "c2", "forseti:CT38-09 has no bounding box to act as a through member", []],
      fit,
    ]);
    expect(said(box)).toEqual([
      fit,
      [
        "warn",
        "connection",
        "c2",
        "b3.a's end face overhangs forseti:CT38-09's face +z by 6.00 mm: 534.04 of its 1598.04 mm² (33.4 %) bear on nothing",
        ["b3"],
      ],
    ]);
    expect(box.bars.get("b3")?.lengths.cut).toBe(none.bars.get("b3")?.lengths.cut);
  });

  it("gives bbox() its extent, where it had none to give", () => {
    // The box stands 38 off the post's +y face: y from the bars' -20 to 20 + 38.
    const { doc, now, before } = both({ parts: { p1: on("+y") } });
    expect(bbox(doc, now)).toEqual([1000, 78, 640]);
    expect(bbox(doc, before)).toEqual(
      Array(3).fill("bbox(): no box for forseti:CT38-09 (p1): its item gives no bbox_mm"),
    );
  });

  it("is mirrored as the same item, its box being symmetric about its mount", () => {
    for (const lock of ["now", "before"] as const) {
      const t = both({ parts: { p1: on("+x", 300) } });
      const r = applyBatch(
        { doc: t.doc as never, lock: t[lock] },
        [{ cmd: "mirror", args: { ids: ["p1"], plane: { axis: "x", at_mm: 500 } } }],
        { today: "2026-12-04" },
      );
      if (!r.ok) throw new Error(JSON.stringify(r.failed));
      expect((r.state.doc.parts as Record<string, unknown>).p2, lock).toEqual({
        item: "forseti:CT38-09",
        on: { bar: "b2", at_mm: 300, face: "-x" },
      });
    }
  });

  it("lands where it did on a face station, a pose and a roll, now on its mount datum", () => {
    const { doc, now, box, none } = both({
      parts: {
        p1: { ...on("+x", 300), roll_deg: 90 },
        p2: { item: "forseti:CT38-09", at: { pos: [100, 100, 300], rot_deg: [90, 0, 0] } },
        p3: on("-y", 200),
      },
    });
    const parts = (d: Derived) => derivedJson(d).parts as Record<string, { datum?: string }>;
    const a = parts(box);
    const b = parts(none);
    expect(Object.values(a).map((p) => p.datum)).toEqual(["mount", "mount", "mount"]);
    expect(Object.values(b).map((p) => p.datum)).toEqual(["origin", "origin", "origin"]);
    const without = (ps: Record<string, { datum?: string }>) =>
      Object.fromEntries(Object.entries(ps).map(([id, { datum: _, ...p }]) => [id, p]));
    expect(without(a)).toEqual(without(b));
    expect(holes(box)).toEqual(holes(none));
    // Each box, worked from §4.7's frames by hand: p1 on +x, its z along +X, x 520 to 558; p2's
    // z turned to -Y, y 100 - 38 = 62 to 100, its y to +Z, z 286 to 314; p3 on -y, y -20 to -58.
    // The bars span x 0 to 1,000, y -20 to 20 and z -20 to 620.
    expect(bbox(doc, now)).toEqual([1000, 158, 640]);
  });
});
