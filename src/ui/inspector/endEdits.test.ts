import { cp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { editJson, scratchFixtures } from "#core/testing.ts";
import type { Model } from "../model.ts";
import { viewOf } from "../testing.ts";
import type { Cmd } from "../tools/preview.ts";
import {
  detachBatch,
  endFields,
  endPatch,
  endStopsNear,
  faceStops,
  pickedPlane,
  planeBatch,
} from "./endEdits.ts";
import { endWords, faceWords } from "./words.ts";

/**
 * A bar end's edits in the inspector (docs/ux/editing-audit.md E4.1) on fixtures: tests/fixtures/
 * ux/ends (b3 a free brace down −Y at x = 500, 280 short of b1's near face; b2.a butted on b1 by
 * c1, its only end), base-frame/cli (c1 a butt through b5 with four ends, whose through ends it
 * claims at both corners) and the audit's brace. Each batch is applied, and what it gives read
 * back from the view model, by hand.
 */

let root: string;
let ends: Model;
let frame: Model;
beforeAll(async () => {
  root = await scratchFixtures();
  ends = await viewOf(join(root, "ux", "ends"));
  frame = await viewOf(join(root, "base-frame", "cli"));
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

let copies = 0;
/** A fresh copy of a fixture beside it (its catalogs' relative path holds), for a test to write to. */
async function fresh(...at: string[]): Promise<string> {
  const dir = join(root, ...at.slice(0, -1), `${at[at.length - 1]}-${++copies}`);
  await cp(join(root, ...at), dir, { recursive: true });
  return dir;
}

describe("an end's fields", () => {
  it("writes a cut or an extension on the end, and leaves no empty end behind", () => {
    const set = (of: unknown) => [{ cmd: "setBar", args: { id: "b3", set: of } }];
    const strict = { strict: true, baseRev: ends.rev };
    expect(endPatch(ends, "b3", "b", { cut: "angle" })).toEqual({
      commands: set({ ends: { b: { cut: "angle" } } }),
      how: {},
    });
    // Removing an end's only field removes `ends` itself. A step since could have added a field
    // to what it removes, so either removal is strict.
    const withCut = {
      ...ends,
      doc: {
        ...ends.doc,
        bars: {
          ...(ends.doc.bars as object),
          b3: {
            a: [500, 600, 0],
            b: [500, 300, 0],
            ends: { b: { cut: "square" }, a: { extend_mm: 5 } },
          },
        },
      },
    } as Model;
    expect(endFields(withCut, "b3", "b")).toEqual({ cut: "square" });
    expect(endPatch(withCut, "b3", "b", { cut: null })).toEqual({
      commands: set({ ends: { b: null } }),
      how: strict,
    });
    expect(endPatch(withCut, "b3", "a", { extend_mm: null })).toEqual({
      commands: set({ ends: { a: null } }),
      how: strict,
    });
    expect(endPatch(ends, "b3", "b", { cut: null })).toEqual({
      commands: set({ ends: null }),
      how: strict,
    });
  });

  it("extends an end by a number or a param, and the cut follows", async () => {
    const m = await viewOf(
      await fresh("ux", "ends"),
      endPatch(ends, "b3", "b", { extend_mm: 10 }).commands,
    );
    expect(m.derived.bars.b3?.cut_mm).toBe(310);
    const l = await viewOf(
      await fresh("ux", "ends"),
      endPatch(ends, "b3", "b", { extend_mm: "L / 40" }).commands,
    );
    // L = 400 (the fixture's param): 10 longer, kept over L.
    expect(endFields(l, "b3", "b")).toEqual({ extend: "L / 40" });
    expect(l.derived.bars.b3?.cut_mm).toBe(310);
  });
});

describe("an end's plane", () => {
  it("lists the faces the end's line meets, the nearest first, and how far the end goes", () => {
    const faces = faceStops(ends, "b3", "b");
    // b1 runs along +X centred on y = 0: its +x face (local x is world +Y) at y = 20 is 580 from
    // b3's end a at y = 600, its −x face at y = −20 is 620; b3's end b is at 300 now.
    expect(faces.map((f) => [f.bar, f.face, f.by, f.angled])).toEqual([
      ["b1", "+x", 280, false],
      ["b1", "-x", 320, false],
    ]);
    expect(faces[0]?.label).toBe("b1's face +x (world +Y) · 280 mm longer");
    // Nothing lies beyond b2's free end b; b1's +x face, where its end a butts, is no stop for
    // end b, which would leave nothing to cut.
    expect(faceStops(ends, "b2", "b")).toEqual([]);
  });

  it("stops an end at a face, as one step, and the cut is the face's", async () => {
    const { commands, how } = planeBatch(
      ends,
      "b3",
      "b",
      { face: { bar: "b1", face: "+x" } },
      false,
    );
    // It frees no joint, and it is strict all the same.
    expect(how).toEqual({ strict: true, baseRev: ends.rev });
    const m = await viewOf(await fresh("ux", "ends"), commands);
    expect(m.derived.bars.b3?.cut_mm).toBe(580);
    expect(endWords(m, "b3", "b").text).toBe("stops at b1's face +x, square, longer by 280.00 mm");
  });

  it("lists the nearest other ends for flush, and takes a picked end's", () => {
    // From b2.b at (1000, 600, 0): b3.a at (500, 600, 0) is 500 away, b3.b at (500, 300, 0) 583.
    expect(endStopsNear(ends, "b2", "b", 2).map((s) => [s.end, s.d])).toEqual([
      ["b3.a", 500],
      ["b3.b", 583.1],
    ]);
    // A press on b1's body nearer its end a gives b1.a; on its end face, that end.
    const hit = {
      id: "b1",
      p: [100, 20, 0] as [number, number, number],
      station: { bar: "b1", at_mm: 100 },
    };
    expect(pickedPlane(ends, { bar: "b3", end: "b", kind: "end" }, hit)).toMatchObject({
      plane: { of: "b1.a" },
    });
    expect(
      pickedPlane(ends, { bar: "b3", end: "b", kind: "end" }, { ...hit, face: "b" }),
    ).toMatchObject({ plane: { of: "b1.b" } });
  });

  it("takes a picked bar's face the end's line meets, else the first one, else says why", () => {
    const pick = { bar: "b3", end: "b" as const, kind: "face" as const };
    const p: [number, number, number] = [300, 0, 20];
    expect(pickedPlane(ends, pick, { id: "b1", p, face: "-x" })).toMatchObject({
      plane: { face: { bar: "b1", face: "-x" } },
    });
    // The top of b1, which the line never meets: the near face.
    expect(pickedPlane(ends, pick, { id: "b1", p, face: "+y" })).toMatchObject({
      plane: { face: { bar: "b1", face: "+x" } },
      words: "stops at b1's face +x",
    });
    expect(pickedPlane(ends, pick, { id: "b4", p, face: "+x" })).toEqual({
      why: "b3.b's line misses b4",
    });
    expect(pickedPlane(ends, pick, { id: "b3", p })).toEqual({
      why: "that is b3 itself: click another bar",
    });
    expect(pickedPlane(ends, pick, undefined)).toEqual({ why: "click a bar" });
  });

  it("declares an angled plane's cut in the same step, and frees a claimed end first", async () => {
    // b2.a butts on b1 (c1): a plane of its own replaces the butt, so the end keeps one provider.
    const batch = planeBatch(ends, "b2", "a", { face: { bar: "b1", face: "+x" } }, true);
    expect(batch).toEqual({
      commands: [
        { cmd: "removeEntity", args: { id: "c1" } },
        {
          cmd: "setBar",
          args: {
            id: "b2",
            set: { ends: { a: { plane: { face: { bar: "b1", face: "+x" } }, cut: "angle" } } },
          },
        },
      ],
      how: { strict: true, baseRev: ends.rev },
    });
  });
});

describe("freeing an end from what claims it", () => {
  it("removes a butt with its last end, and drops an end from a butt with others", () => {
    expect(detachBatch(ends, "b2", "a")).toEqual({
      commands: [{ cmd: "removeEntity", args: { id: "c1" } }],
      from: ["c1"],
      how: { strict: true, baseRev: ends.rev },
    });
    expect(detachBatch(frame, "b7", "a")).toEqual({
      commands: [
        { cmd: "setConnection", args: { id: "c1", set: { ends: ["b1.b", "b2.b", "b8.a"] } } },
      ],
      from: ["c1"],
      how: { strict: true, baseRev: frame.rev },
    });
    // A free end: nothing to free it from.
    expect(detachBatch(ends, "b3", "b")).toBeUndefined();
  });

  it("frees a corner's through end, the butt keeping its other end", async () => {
    // c1 runs through b5 and claims both its ends, at the two front corners.
    expect(frame.claims["b5.a"]).toEqual(["c1"]);
    expect(frame.claims["b5.b"]).toEqual(["c1"]);
    const d = detachBatch(frame, "b5", "a");
    expect(d?.commands).toEqual([
      {
        cmd: "setConnection",
        args: { id: "c1", set: { through_end: { end: "b", mode: "cover" } } },
      },
    ]);
    const m = await viewOf(await fresh("base-frame", "cli"), d?.commands ?? []);
    expect(m.claims["b5.a"]).toBeUndefined();
    expect(m.claims["b5.b"]).toEqual(["c1"]);
    // Unclaimed now, but the post still butts on b5 at that corner: the check counts the through
    // bar's end there joined (§5.5), so it is not open and no Join is offered (review M7).
    const w = endWords(m, "b5", "a");
    expect(w.open).toBe(false);
    expect(w.text).toBe("b1.b and b7.a butt on it here (c1), square");
  });

  it("frees the audit's brace from its corner butt", async () => {
    const dir = join(root, "brace");
    const brace = JSON.parse(await readFile(join(dir, "brace.json"), "utf8")) as {
      commands: unknown[];
    };
    const m = await viewOf(dir, brace.commands);
    expect(detachBatch(m, "b13", "a")?.commands).toEqual([
      { cmd: "removeEntity", args: { id: "c9" } },
    ]);
  });
});

describe("a side chosen at an end that leaves its butt (bc 7)", () => {
  type O = Record<string, unknown>;

  /**
   * Golden case G56's rail and brackets, with one butt of posts at 200, 450 and 700, each with
   * room on both sides, and the sides given for them.
   */
  async function joint(posts: number, sides?: O): Promise<string> {
    const dir = await fresh("golden-gen", "G56");
    await editJson(join(dir, "alukit.json"), (d: O) => {
      const ids = ["b2", "b3", "b4"].slice(0, posts);
      const item = "test-bc:Q40";
      d.bars = {
        b1: { item, a: [0, 0, 0], b: [900, 0, 0] },
        ...Object.fromEntries(
          ids.map((id, i) => [id, { item, a: [200 + 250 * i, 0, 0], b: [200 + 250 * i, 0, 520] }]),
        ),
      };
      d.connections = {
        c1: {
          type: "butt",
          through: "b1",
          ends: ids.map((id) => `${id}.a`),
          connector: "test-bc:B100",
          ...(sides ? { connector_sides: sides } : {}),
        },
      };
    });
    return dir;
  }

  const c1 = (m: Model) => (m.doc.connections as { c1?: O }).c1;
  const errors = (m: Model) =>
    m.derived.diagnostics
      .filter((d) => d.severity === "error")
      .map((d) => `${d.entity} ${d.field}`);

  /** Each way the app frees b2.a: the commands it sends, as it builds them. */
  const uses: [name: string, build: (m: Model) => Cmd[], plane?: O][] = [
    ["Detach in the inspector", (m) => detachBatch(m, "b2", "a")?.commands ?? []],
    [
      "a face chosen in the inspector",
      (m) => {
        const s = faceStops(m, "b2", "a")[0];
        if (!s) throw new Error("no face meets b2.a's line");
        return planeBatch(m, "b2", "a", { face: { bar: s.bar, face: s.face } }, s.angled).commands;
      },
      { face: { bar: "b1", face: "+y" } },
    ],
    [
      "an end chosen in the inspector",
      (m) => {
        const s = endStopsNear(m, "b2", "a").find((x) => x.end === "b3.a");
        if (!s) throw new Error("b3.a is not offered");
        return planeBatch(m, "b2", "a", { of: s.end }, s.angled).commands;
      },
      { of: "b3.a" },
    ],
    [
      "a face picked in the view",
      (m) => {
        const got = pickedPlane(
          m,
          { bar: "b2", end: "a", kind: "face" },
          { id: "b1", face: "+y", p: [200, 0, 20] },
        );
        if ("why" in got) throw new Error(got.why);
        return planeBatch(m, "b2", "a", got.plane, got.angled).commands;
      },
      { face: { bar: "b1", face: "+y" } },
    ],
    [
      "an end picked in the view",
      (m) => {
        const got = pickedPlane(
          m,
          { bar: "b2", end: "a", kind: "end" },
          { id: "b3", face: "a", p: [450, 0, 20] },
        );
        if ("why" in got) throw new Error(got.why);
        return planeBatch(m, "b2", "a", got.plane, got.angled).commands;
      },
      { of: "b3.a" },
    ],
  ];

  /** The butt's posts, the sides it has before and after, and what the edit adds for them. */
  type Case = [name: string, posts: number, before: O | undefined, after: O | undefined, adds: O];
  const cases: Case[] = [
    [
      "of two, each with one",
      2,
      { "b2.a": ["-x"], "b3.a": ["-x"] },
      { "b3.a": ["-x"] },
      { connector_sides: { "b2.a": null } },
    ],
    [
      "of three, each with one",
      3,
      { "b2.a": ["-x"], "b3.a": ["+x"], "b4.a": ["-x"] },
      { "b3.a": ["+x"], "b4.a": ["-x"] },
      { connector_sides: { "b2.a": null } },
    ],
    ["the only one", 2, { "b2.a": ["-x"] }, undefined, { connector_sides: null }],
    ["the only one of three", 3, { "b2.a": ["-x"] }, undefined, { connector_sides: null }],
    [
      "with how far across",
      2,
      { "b2.a": [{ face: "-x", across_mm: 0 }], "b3.a": [{ face: "+x", across_mm: 0 }] },
      { "b3.a": [{ face: "+x", across_mm: 0 }] },
      { connector_sides: { "b2.a": null } },
    ],
    [
      "beside one that was wrong already",
      3,
      { "b2.a": ["-x"], "b3.a": ["+y"], "b4.a": ["-x", "-x"] },
      { "b3.a": ["+y"], "b4.a": ["-x", "-x"] },
      { connector_sides: { "b2.a": null } },
    ],
    ["of another end alone", 2, { "b3.a": ["-x"] }, { "b3.a": ["-x"] }, {}],
    ["of no end", 3, undefined, undefined, {}],
  ];

  describe.each(uses)("%s", (_, build, plane) => {
    it.each(cases)("takes its side and no other: %s", async (_, posts, before, after, adds) => {
      const { ProjectHost } = await import("../../server/host.ts");
      const { viewModel } = await import("../../server/view.ts");
      const host = await ProjectHost.open({ dir: await joint(posts, before), watch: false });
      const view = () => JSON.parse(JSON.stringify(viewModel(host.snapshot()))) as Model;
      const run = async (commands: Cmd[]) => {
        const r = await host.commands({ commands: commands as never, source: "test" });
        if (!r.ok) throw new Error(`refused: ${JSON.stringify(r)}`);
      };
      try {
        const was = view();
        const commands = build(was);
        const rest = ["b3.a", "b4.a"].slice(0, posts - 1);
        await run(commands);
        const now = view();
        expect(now.rev).toBe(was.rev + 1);
        expect(c1(now)?.ends).toEqual(rest);
        expect(c1(now)?.connector_sides).toEqual(after);
        // What was wrong before is all that is wrong now, and still where it was.
        expect(errors(now)).toEqual(errors(was));
        // The joint's edit first, its fields in this order, then the end's own plane.
        expect(JSON.stringify(commands)).toBe(
          JSON.stringify([
            { cmd: "setConnection", args: { id: "c1", set: { ends: rest, ...adds } } },
            ...(plane
              ? [{ cmd: "setBar", args: { id: "b2", set: { ends: { a: { plane } } } } }]
              : []),
          ]),
        );

        // One undo takes the whole step back; then it is made again, and the end rejoined.
        await host.undo("test");
        expect(view().doc).toEqual(was.doc);
        await run(commands);
        await run([
          ...(plane ? endPatch(view(), "b2", "a", { plane: null }).commands : []),
          { cmd: "setConnection", args: { id: "c1", set: { ends: ["b2.a", ...rest] } } },
        ]);
        const back = view();
        expect(c1(back)?.connector_sides).toEqual(after);
        const own = (back.derived.connectors ?? []).filter((r) => r.end === "b2.a");
        expect(own.map((r) => r.status)).toEqual(["assumed"]);
        expect(errors(back)).toEqual(errors(was));
      } finally {
        await host.close();
      }
    });
  });

  it("goes with its butt, when that is its last end", async () => {
    const m = await viewOf(await joint(1, { "b2.a": ["-x"] }));
    expect(detachBatch(m, "b2", "a")).toEqual({
      commands: [{ cmd: "removeEntity", args: { id: "c1" } }],
      from: ["c1"],
      how: { strict: true, baseRev: m.rev },
    });
  });

  it("changes no other kind of joint's edit", () => {
    const joined = (c: O): Model => ({ ...ends, doc: { ...ends.doc, connections: { c9: c } } });
    const removed = [{ cmd: "removeEntity", args: { id: "c9" } }];
    for (const type of ["miter", "splice"]) {
      const m = joined({ type, ends: ["b2.a", "b3.a"] });
      expect(detachBatch(m, "b2", "a")?.commands, type).toEqual(removed);
    }
    const pivot = { type: "pivot", base: { bar: "b1", at_mm: 5 }, ends: ["b2.a", "b3.a"] };
    expect(detachBatch(joined(pivot), "b2", "a")?.commands).toEqual([
      { cmd: "setConnection", args: { id: "c9", set: { ends: ["b3.a"] } } },
    ]);
  });
});

describe("a face in words (review m9)", () => {
  it("names a bar's face with the world direction it looks along", () => {
    // b1 runs along +X centred on y = 0, its section's x along world +Y (above): its +x face
    // looks +Y, its −x face −Y, and its ±y faces up and down.
    expect(faceWords(ends, "b1", "+x")).toBe("face +x (world +Y)");
    expect(faceWords(ends, "b1", "-x")).toBe("face -x (world -Y)");
    expect(faceWords(ends, "b1", "+y")).toMatch(/^face \+y \(world [+-]Z\)$/);
    expect(faceWords(ends, "b1", "-y")).not.toBe(faceWords(ends, "b1", "+y"));
  });
});
