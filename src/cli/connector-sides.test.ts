import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { scratchFixtures } from "#core/testing.ts";
import { type RunningServer, startServer } from "../server/server.ts";
import { capture } from "./testing.ts";

/**
 * A butt's chosen sides (`connector_sides`, bc 7) through the CLI, with no server and through a
 * running one. What each edit does to a side is tested in src/core/derive/connector-sides.test.ts;
 * here, that the CLI reaches it: the same files either way, a dry run that writes nothing, and a
 * refusal that names its entry.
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
    for (const [side, message] of [
      ["+z", /connector_sides\/b3\.a/],
      // A listed choice's flag is no part of a saved side.
      [{ face: "+x", across_mm: 0, several: true }, /connector_sides\/b3\.a.*several/],
    ] as const) {
      const r = await capture(["do", dir, set({ "b3.a": [side] }), "--json"]);
      expect(r.code).not.toBe(0);
      const { failed } = JSON.parse(r.out) as {
        failed: { errors: { entity?: string; field?: string; message: string }[] };
      };
      expect(failed.errors.map((e) => `${e.field} ${e.message}`).join("\n")).toMatch(message);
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
