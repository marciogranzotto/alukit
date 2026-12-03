import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { scratchFixtures } from "#core/testing.ts";
import { type RunningServer, startServer } from "../server/server.ts";
import { capture } from "./testing.ts";

/**
 * A butt's chosen sides (`connector_sides`, bc 7) through the CLI, with no server and through a
 * running one. What each edit does to a side is tested in src/core/derive/connector-sides.test.ts,
 * and what it does to a wrong one in src/core/commands/wrong-sides.test.ts. Here, that the CLI
 * reaches it: the same files either way, a dry run that writes nothing, and a refusal that names
 * its entry.
 */

let running: RunningServer[] = [];
const scratch: string[] = [];
afterEach(async () => {
  for (const r of running) await r.close();
  running = [];
  for (const d of scratch.splice(0)) await rm(d, { recursive: true, force: true });
});

type Json = Record<string, unknown>;
const post = (x: number, more: Json = {}) => ({
  item: "test-bc:Q40",
  a: [x, 0, 0],
  b: [x, 0, 600],
  ...more,
});

/** A rail with posts at 400, 800 and 1200, joined by one butt. */
const doc = (ends: string[], c1: Json = {}, b2: Json = {}) => ({
  schema: "alukit.project/1",
  name: "sides",
  catalogs: ["../../catalogs/test-bc"],
  bars: {
    b1: { item: "test-bc:Q40", a: [0, 0, 0], b: [1800, 0, 0] },
    b2: post(400, b2),
    b3: post(800),
    ...(ends.includes("b4.a") ? { b4: post(1200) } : {}),
  },
  connections: { c1: { type: "butt", through: "b1", ends, connector: "test-bc:B38", ...c1 } },
});

/** A project folder with its lock, and its file as `fmt` writes it. */
async function project(document: object): Promise<string> {
  const root = await scratchFixtures();
  scratch.push(root);
  const dir = join(root, "golden-gen", "sides");
  await mkdir(dir);
  await writeFile(join(dir, "alukit.json"), `${JSON.stringify(document)}\n`);
  for (const args of [
    ["lock", "update", dir],
    ["fmt", dir],
    ["check", dir],
  ]) {
    const r = await capture(args);
    expect(r.code, `${args[0]}: ${r.out}${r.err}`).toBe(0);
  }
  return dir;
}

async function serve(dir: string): Promise<RunningServer> {
  const dist = await mkdtemp(join(tmpdir(), "alukit dist-"));
  scratch.push(dist);
  await writeFile(join(dist, "index.html"), "<p>hi</p>");
  const r = await startServer({ dir, distDir: dist, host: { watch: false } });
  running.push(r);
  return r;
}

const read = (dir: string) => readFile(join(dir, "alukit.json"), "utf8");
const c1 = async (dir: string) => JSON.parse(await read(dir)).connections.c1 as Json;
const set = (connector_sides: unknown) =>
  JSON.stringify({ cmd: "setConnection", args: { id: "c1", set: { connector_sides } } });

async function ok(...args: string[]): Promise<string> {
  const r = await capture(args);
  expect(r.code, `${args[0]}: ${r.out}${r.err}`).toBe(0);
  return r.out;
}

/**
 * How each of c1's brackets stands, from `derive --select`, and nothing else is wrong: its errors
 * are exactly these. It prints the model either way, and then exits 1 when that has an error
 * (0 is fine, 2 a usage error). But 1 also says that there was no model to print, so the errors
 * are read too.
 */
async function how(dir: string, more: string[] = [], errors: Json[] = []): Promise<string[]> {
  const r = await capture(["derive", dir, "--json", "--select", "connectors,diagnostics", ...more]);
  expect(r.code, r.err).toBe(errors.length > 0 ? 1 : 0);
  const { connectors, diagnostics } = JSON.parse(r.out) as {
    connectors: Json[];
    diagnostics: Json[];
  };
  expect(diagnostics.filter((d) => d.severity === "error")).toEqual(errors);
  return connectors.map((c) => {
    const side = c.side as { face: string; across_mm: number };
    return `${c.end} ${c.status} ${c.by ?? c.why} ${side.face} ${side.across_mm}`;
  });
}

/** The errors a dry run says a command would add. */
async function wouldAdd(dir: string, command: string): Promise<unknown[]> {
  const out = await ok("do", dir, command, "--dry-run", "--json");
  const said = JSON.parse(out).diagnostics.new as { severity: string }[];
  return said.filter((d) => d.severity === "error");
}

describe("choosing a bracket's side with the CLI (bc 7)", () => {
  const ENDS = ["b2.a", "b3.a"];

  it("sets a side, clears one and clears the field, the same with a server and without one", async () => {
    const steps: [string, Json | undefined, string[]][] = [
      [
        set({ "b2.a": ["-x"], "b3.a": [{ face: "+x", across_mm: 0 }] }),
        { "b2.a": ["-x"], "b3.a": [{ face: "+x", across_mm: 0 }] },
        ["b2.a placed chosen -x 0", "b3.a placed chosen +x 0"],
      ],
      [
        set({ "b3.a": null }),
        { "b2.a": ["-x"] },
        ["b2.a placed chosen -x 0", "b3.a assumed sides +x 0"],
      ],
      [set(null), undefined, ["b2.a assumed sides +x 0", "b3.a assumed sides +x 0"]],
    ];
    const dir = await project(doc(ENDS));
    const texts = [await read(dir)];
    expect(await how(dir)).toEqual(steps[2]?.[2]);
    for (const [command, sides, stand] of steps) {
      expect(await wouldAdd(dir, command)).toEqual([]);
      expect(await read(dir)).toBe(texts.at(-1));
      await ok("do", dir, command);
      const now = await c1(dir);
      expect(now.connector_sides).toEqual(sides);
      expect("connector_sides" in now).toBe(sides !== undefined);
      expect(await how(dir)).toEqual(stand);
      await ok("fmt", "--check", dir);
      texts.push(await read(dir));
    }
    // Clearing the field leaves what there was before it.
    expect(texts[3]).toBe(texts[0]);

    const other = await project(doc(ENDS));
    const server = await serve(other);
    for (const [i, [command]] of steps.entries()) {
      await ok("do", other, command);
      expect(await read(other)).toBe(texts[i + 1]);
    }
    expect(server.host.rev).toBe(3);
    for (const i of [2, 1, 0]) {
      await ok("undo", other);
      expect(await read(other)).toBe(texts[i]);
    }
    for (const i of [1, 2, 3]) {
      await ok("redo", other);
      expect(await read(other)).toBe(texts[i]);
    }
  });

  it("refuses a side that is no face, or has another field, and names its entry", async () => {
    const dir = await project(doc(ENDS));
    const before = await read(dir);
    // Each names the entry itself, by its index, and not only the end it is listed under.
    const entry = "connector_sides/b3.a/0";
    // As written: the dot in the end's id matches only a dot.
    const at = entry.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    for (const [side, message] of [
      ["+z", new RegExp(`^${at}: `)],
      // A listed choice's flag is no part of a saved side.
      [{ face: "+x", across_mm: 0, several: true }, new RegExp(`^${at}: unknown field "several"$`)],
    ] as const) {
      const r = await capture(["do", dir, set({ "b3.a": [side] }), "--json"]);
      expect(r.code).not.toBe(0);
      const { failed } = JSON.parse(r.out) as {
        failed: { errors: { entity?: string; field?: string; message: string }[] };
      };
      expect(failed.errors.map((e) => e.field)).toEqual([entry]);
      expect(failed.errors.map((e) => e.message)).toEqual([expect.stringMatching(message)]);
      expect(await read(dir)).toBe(before);
    }
  });

  it("says where a side isn't used, at its own entry, and still draws what the rule gives", async () => {
    const dir = await project(doc(ENDS));
    const command = set({ "b3.a": ["+x", "-x"] });
    const error = {
      severity: "error",
      code: "connection",
      entity: "c1",
      field: "connector_sides/b3.a/1",
      message: "connector_sides: b3.a has 1 bracket, so -x is not used",
      refs: ["b3"],
    };
    expect(await wouldAdd(dir, command)).toEqual([error]);
    await ok("do", dir, command);
    expect(await how(dir, [], [error])).toEqual([
      "b2.a assumed sides +x 0",
      "b3.a placed chosen +x 0",
    ]);
  });
});

describe("a side that can't be used, with the CLI (bc 7)", () => {
  const error = (path: string, text: string, ...refs: string[]) => ({
    severity: "error",
    code: "connection",
    entity: "c1",
    field: `connector_sides${path}`,
    message: `connector_sides: ${text}`,
    ...(refs.length > 0 ? { refs } : {}),
  });
  type Found = { severity: string; message: string };
  const errorsOf = (list: Found[]) => list.filter((d) => d.severity === "error");
  /** The lines of a command's text that start so, without that start. */
  const lines = (text: string, start: string) =>
    text.split("\n").flatMap((l) => (l.startsWith(start) ? [l.slice(start.length)] : []));

  /** What check and derive say, from the files: these errors and no others. How each stands. */
  async function saidOf(dir: string, want: readonly Json[]): Promise<string[]> {
    const code = want.length > 0 ? 1 : 0;
    const check = await capture(["check", dir, "--json"]);
    expect(check.code, check.err).toBe(code);
    expect(errorsOf(JSON.parse(check.out).diagnostics)).toEqual(want);
    const plain = await capture(["check", dir]);
    expect(plain.code).toBe(code);
    expect(lines(plain.out, "error ")).toEqual(want.map((e) => `connection c1: ${e.message}`));
    const select = "connectors,diagnostics";
    const r = await capture(["derive", dir, "--json", "--select", select]);
    expect(r.code, r.err).toBe(code);
    const { connectors, diagnostics } = JSON.parse(r.out);
    expect(errorsOf(diagnostics)).toEqual(want);
    return (connectors as Json[]).map((c) => `${c.end} ${c.status} ${c.by ?? c.why ?? c.reason}`);
  }

  /** A dry run's answer, in JSON and as text. It writes nothing. */
  async function dry(dir: string, command: string) {
    const was = await read(dir);
    const { diagnostics } = JSON.parse(await ok("do", dir, command, "--dry-run", "--json"));
    const shown = await ok("do", dir, command, "--dry-run");
    expect(await read(dir)).toBe(was);
    return { ...(diagnostics as { new: Found[]; resolved: Found[] }), shown };
  }

  // One of each: the whole field, an end of the joint's, one that isn't, and entries of two ends.
  it.each<[string, object, Json, Json[], string[]]>([
    [
      "the whole field",
      doc(["b2.a"], { connector: "test-bc:QC40" }),
      { "b2.a": ["+x"], "b2.b": ["+x"] },
      [
        error(
          "",
          "test-bc:QC40 is a pin, which stands where its head is seated and takes no side, so the sides named for it are not used",
        ),
      ],
      ["b2.a placed seat"],
    ],
    [
      "an end whose brackets take no side",
      doc(["b2.a"], { spacer_mm: 5 }),
      { "b2.a": ["+x", "-x"] },
      [
        error(
          "/b2.a",
          "a spacer lies between b1 and b2.a, and nothing says which of them the bracket bears on, so b2.a's sides are not used",
          "b2",
          "b1",
        ),
      ],
      ["b2.a unplaced lifted"],
    ],
    [
      "entries of two ends, and an end that isn't the joint's",
      doc(["b2.a", "b3.a"]),
      { "b2.a": ["+y", "-x"], "b2.b": ["+x"], "b3.a": ["+x", "-x"] },
      [
        error("/b2.a/0", "b2's side +y does not face along b1, so it is not used", "b2", "b1"),
        error("/b2.a/1", "b2.a has 1 bracket, so -x is not used", "b2"),
        error("/b2.b", "b2.b is not one of c1's ends, so its sides are not used", "b2"),
        error("/b3.a/1", "b3.a has 1 bracket, so -x is not used", "b3"),
      ],
      ["b2.a assumed sides", "b3.a placed chosen"],
    ],
  ])(
    "is said alike by a dry run, do, check and derive, and goes with its side: %s",
    async (...row) => {
      const [, document, sides, errors, stands] = row;
      const text = errors.map((e) => `connection c1: ${e.message}`);
      const texts: string[] = [];
      for (const server of [false, true]) {
        const dir = await project(document);
        const before = await read(dir);
        const none = await saidOf(dir, []);
        const host = server ? (await serve(dir)).host : undefined;

        const adds = await dry(dir, set(sides));
        expect(errorsOf(adds.new)).toEqual(errors);
        expect(lines(adds.shown, "would add error ")).toEqual(text);
        if (host) expect(host.rev).toBe(0);
        expect(lines(await ok("do", dir, set(sides)), "new error ")).toEqual(text);
        expect(await saidOf(dir, errors)).toEqual(stands);
        texts.push(await read(dir));

        const clears = await dry(dir, set(null));
        expect(errorsOf(clears.new)).toEqual([]);
        expect(errorsOf(clears.resolved)).toEqual(errors);
        expect(lines(clears.shown, "would resolve error ")).toEqual(text);
        if (host) expect(host.rev).toBe(1);
        expect(lines(await ok("do", dir, set(null)), "resolved error ")).toEqual(text);
        expect(await read(dir)).toBe(before);
        expect(await saidOf(dir, [])).toEqual(none);

        if (!host) continue;
        // Undone, the clear brings each error back, and the sides take it away. Redone, they add it.
        for (const [step, want] of [
          ["undo", errors],
          ["undo", []],
          ["redo", errors],
        ] as const) {
          await ok(step, dir);
          expect(await read(dir)).toBe(want.length > 0 ? texts[0] : before);
          expect(await saidOf(dir, want)).toEqual(want.length > 0 ? stands : none);
        }
      }
      expect(texts[1]).toBe(texts[0]);
    },
  );
});

describe("removing a post with the CLI (bc 7)", () => {
  const X0 = [{ face: "+x", across_mm: 0 }];
  const TWO = ["b2.a", "b3.a"];
  const THREE = ["b2.a", "b3.a", "b4.a"];
  const REMOVED: [string, string[], Json, Json | undefined][] = [
    ["two ends, each with a side", TWO, { "b2.a": ["-x"], "b3.a": X0 }, { "b3.a": X0 }],
    ["two ends, and only its own has one", TWO, { "b2.a": ["-x"] }, undefined],
    [
      "three ends, each with a side",
      THREE,
      { "b2.a": ["-x"], "b3.a": X0, "b4.a": ["+x"] },
      { "b3.a": X0, "b4.a": ["+x"] },
    ],
    ["three ends, and only its own has one", THREE, { "b2.a": ["-x"] }, undefined],
  ];

  it.each(REMOVED)(
    "drops its side, or the field with the last: %s",
    async (_n, ends, was, want) => {
      const dir = await project(doc(ends, { connector_sides: was }));
      const before = await read(dir);
      const remove = JSON.stringify({ cmd: "removeEntity", args: { id: "b2", cascade: true } });
      expect(await wouldAdd(dir, remove)).toEqual([]);
      expect(await read(dir)).toBe(before);
      await ok("do", dir, remove);
      const after = await read(dir);
      const now = await c1(dir);
      expect(now.ends).toEqual(ends.slice(1));
      expect(now.connector_sides).toEqual(want);
      expect("connector_sides" in now).toBe(want !== undefined);
      await ok("fmt", "--check", dir);
      await ok("check", dir);

      const other = await project(doc(ends, { connector_sides: was }));
      expect(await read(other)).toBe(before);
      await serve(other);
      await ok("do", other, remove);
      expect(await read(other)).toBe(after);
      await ok("undo", other);
      expect(await read(other)).toBe(before);
      await ok("redo", other);
      expect(await read(other)).toBe(after);
    },
  );

  it.each(REMOVED)("leaves it out of a variant without it: %s", async (_n, ends, was) => {
    const document = {
      ...doc(ends, { connector_sides: was }, { only_in: ["full"] }),
      variants: { list: { full: {}, short: {} }, default: "full" },
    };
    const dir = await project(document);
    const stand = (end: string) => {
      const side = (was[end] as (string | { face: string })[] | undefined)?.[0];
      if (side === undefined) return `${end} assumed sides +x 0`;
      return `${end} placed chosen ${typeof side === "string" ? side : side.face} 0`;
    };
    expect(await how(dir, ["--variant", "full"])).toEqual(ends.map(stand));
    expect(await how(dir, ["--variant", "short"])).toEqual(ends.slice(1).map(stand));
    await ok("check", dir, "--variant", "short");
  });
});

/** Writes c1's field over a project's file, as a person would by hand, and gives the new text. */
async function byHand(dir: string, connector_sides: Json, bars: Json = {}): Promise<string> {
  const now = JSON.parse(await read(dir));
  now.connections.c1.connector_sides = connector_sides;
  for (const [id, patch] of Object.entries(bars)) Object.assign(now.bars[id], patch);
  const text = `${JSON.stringify(now, null, 2)}\n`;
  await writeFile(join(dir, "alukit.json"), text);
  return text;
}

const cmd = (name: string, args: Json) => JSON.stringify({ cmd: name, args });
const mirrored = (...ids: string[]) => cmd("mirror", { ids, plane: { axis: "x", at_mm: 900 } });

/** A command that is refused, and the errors it gives. */
async function refusal(dir: string, command: string): Promise<Json[]> {
  const r = await capture(["do", dir, command, "--json"]);
  expect(r.code, r.out).toBe(1);
  const said = JSON.parse(r.out) as { ok: boolean; failed: { errors: Json[] } };
  expect(said.ok).toBe(false);
  return said.failed.errors;
}

describe("a side chosen for a bar that doesn't exist, with the CLI (bc 7)", () => {
  const missing = (entity: string) => ({
    code: "ref",
    entity,
    field: "connector_sides/b9.a",
    refs: ["b9"],
    message: "connector_sides/b9.a: there is no bar b9",
  });
  const SIDES = { "b2.a": ["-x"], "b9.a": ["+x"] };
  // b2 and b3 are at 400 and 800, on a rail from 0 to 1800.
  const WRITES: [string, string[], string, string][] = [
    ["reversing a post", ["b2.a"], cmd("reverseBar", { id: "b2" }), "c1"],
    [
      "an array",
      ["b2.a"],
      cmd("array", { ids: ["b2"], along: "b1", pitch_mm: 100, count: 2 }),
      "c2",
    ],
    ["a mirror of the post, whose joint comes along", ["b2.a"], mirrored("b2"), "c2"],
    ["a mirror that names the joint", ["b2.a"], mirrored("b2", "c1"), "c2"],
    [
      "setting another field of the joint",
      ["b2.a"],
      cmd("setConnection", { id: "c1", set: { qty: 2 } }),
      "c1",
    ],
    [
      "removing one of its posts",
      ["b2.a", "b3.a"],
      cmd("removeEntity", { id: "b3", cascade: true }),
      "c1",
    ],
  ];

  it.each(WRITES)(
    "refuses an edit that writes the joint, and changes nothing: %s",
    async (_name, ends, command, entity) => {
      // It is the entry that is refused: the edit goes through without it.
      const plain = await project(doc(ends, { connector_sides: { "b2.a": ["-x"] } }));
      await ok("do", plain, command);

      const dir = await project(doc(ends));
      const text = await byHand(dir, SIDES);
      const lock = await readFile(join(dir, "alukit.lock.json"), "utf8");
      expect(await refusal(dir, command)).toEqual([missing(entity)]);
      expect(await read(dir)).toBe(text);
      expect(await readFile(join(dir, "alukit.lock.json"), "utf8")).toBe(lock);

      const r = await serve(dir);
      const { rev } = r.host;
      expect(await refusal(dir, command)).toEqual([missing(entity)]);
      expect(r.host.rev).toBe(rev);
      expect(r.host.status).toEqual({ readOnly: false });
      expect(await read(dir)).toBe(text);
      expect(await readFile(join(dir, "alukit.lock.json"), "utf8")).toBe(lock);
    },
  );

  it.each([false, true])("goes through once it is cleared (with a server: %s)", async (server) => {
    const reverse = cmd("reverseBar", { id: "b2" });
    for (const clear of [{ "b9.a": null }, null]) {
      const dir = await project(doc(["b2.a"]));
      await byHand(dir, SIDES);
      if (server) await serve(dir);
      expect(await refusal(dir, reverse)).toEqual([missing("c1")]);
      await ok("do", dir, set(clear));
      await ok("do", dir, reverse);
      expect((await c1(dir)).connector_sides).toEqual(
        clear === null ? undefined : { "b2.b": ["+x"] },
      );
    }
  });
});

describe("a key that fails its schema, edited with no server (bc 7)", () => {
  // Reversing b2 would make b2.c its end a, which is the joint's when that is at its end b.
  const top = { a: [400, 0, 600], b: [400, 0, 0] };
  it.each([
    ["b2.a", {}],
    ["b2.b", top],
  ])("is refused as it was written, and nothing changes: for %s", async (end, b2) => {
    const dir = await project(doc([end], {}, b2));
    for (const key of ["b2.c", "b2x"]) {
      const text = await byHand(dir, { [key]: ["+x"] });
      expect((await capture(["check", dir])).code).toBe(1);
      for (const [command, entity] of [
        [cmd("reverseBar", { id: "b2" }), "c1"],
        [mirrored("b2"), "c2"],
        [mirrored("b2", "c1"), "c2"],
      ] as const) {
        const field = `connector_sides/${key}`;
        expect(await refusal(dir, command), `${key} ${command}`).toEqual([
          { code: "schema", entity, field, message: `${field}: Invalid key in record` },
        ]);
        expect(await read(dir)).toBe(text);
      }
    }
  });
});

describe("a side that fails its schema, edited with no server (bc 7)", () => {
  // Reversing or mirroring this post turns its section over, so a side's across turns round on its
  // y faces and not on its x faces. A value that isn't a number must never be made into one.
  const FACES: [string, number][] = [
    ["+x", 0],
    ["-x", 0],
    ["+y", 90],
    ["-y", 90],
  ];
  const EDITS: [string, string, string][] = [
    ["reversing it", cmd("reverseBar", { id: "b2" }), "c1 connector_sides/b2.b/0"],
    ["mirroring it, with its joint", mirrored("b2"), "c2 connector_sides/b4.a/0"],
    ["mirroring it and the joint", mirrored("b2", "c1"), "c2 connector_sides/b4.a/0"],
  ];

  it.each(
    FACES.flatMap(([face, roll]) =>
      EDITS.map(([name, command, where]) => [face, roll, name, command, where] as const),
    ),
  )("is refused as it was written, and nothing changes: %s rolled %i, %s", async (...row) => {
    const [face, roll, , command, where] = row;
    const bars = { b1: { item: "test-bc:Q120" }, b2: { item: "test-bc:Q120", roll_deg: roll } };
    const dir = await project(doc(["b2.a"], {}, bars.b2));
    await byHand(dir, { "b2.a": [{ face, across_mm: 40 }] }, bars);
    await ok("lock", "update", dir);
    // As a control, the number itself is turned round on the y faces, and the edit goes through.
    const good = await read(dir);
    await ok("do", dir, command);
    const moved = JSON.parse(await read(dir)).connections[where.slice(0, 2)].connector_sides;
    const [[side]] = Object.values(moved) as [[{ face: string; across_mm: number }]];
    expect(side.across_mm).toBe(roll === 0 ? 40 : -40);
    await writeFile(join(dir, "alukit.json"), good);

    for (const bad of [
      { face, across_mm: "40" },
      { face, across_mm: true },
      { face: "up", across_mm: 40 },
      "up",
    ]) {
      const text = await byHand(dir, { "b2.a": [bad] });
      expect((await capture(["check", dir])).code).toBe(1);
      const errors = await refusal(dir, command);
      expect(errors.map((e) => `${e.code} ${e.entity} ${e.field}`)).toEqual([`schema ${where}`]);
      expect(await read(dir), JSON.stringify(bad)).toBe(text);
    }
  });
});
