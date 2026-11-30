import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { endsAt } from "#core/corners/arrange.ts";
import { arrangeBatch } from "#core/corners/batch.ts";
import { derive } from "#core/derive/derive.ts";
import { openProject } from "#core/project/open.ts";
import { scratchFixtures } from "#core/testing.ts";
import { type RunningServer, startServer } from "../server/server.ts";
import { capture } from "./testing.ts";

/**
 * The edits that take an end out of a butt, with the side chosen for it (bc 7), through the CLI:
 * with no server, where a dry run writes nothing, and through a running one, whose undo and redo
 * give back the files' exact bytes. Both write the same document. The rule itself is tested in
 * src/core/commands/leave-sides.test.ts.
 */

let running: RunningServer[] = [];
const scratch: string[] = [];
afterEach(async () => {
  for (const r of running) await r.close();
  running = [];
  for (const d of scratch.splice(0)) await rm(d, { recursive: true, force: true });
});

const post = (x: number) => ({ item: "test-bc:Q40", a: [x, 0, 0], b: [x, 0, 600] });
const DOC = {
  schema: "alukit.project/1",
  name: "leave",
  catalogs: ["../../catalogs/test-bc"],
  bars: {
    b1: { item: "test-bc:Q40", a: [0, 0, 0], b: [1800, 0, 0] },
    b2: post(0),
    b3: post(600),
    b4: post(1200),
  },
  connections: {
    c1: {
      type: "butt",
      through: "b1",
      ends: ["b2.a", "b3.a", "b4.a"],
      connector_sides: { "b2.a": ["+x"], "b3.a": ["-x"] },
      connector: "test-bc:B38",
    },
  },
};

/** A project folder with the joint, its lock, and its file as `fmt` writes it. */
async function project(): Promise<string> {
  const root = await scratchFixtures();
  scratch.push(root);
  const dir = join(root, "golden-gen", "leave");
  await mkdir(dir);
  await writeFile(join(dir, "alukit.json"), `${JSON.stringify(DOC)}\n`);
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

const read = (dir: string) => readFile(join(dir, "alukit.json"), "utf8");

/** The corner tool's own batch, for the corner at the rail's end a. */
async function cornerBatch(dir: string): Promise<unknown> {
  const p = await openProject(dir);
  const at = [0, 0, 0] as const;
  return arrangeBatch(p.raw as never, [{ at, ends: endsAt(derive(p.raw, p.items), at) }], "x");
}

const EDITS: [string, (dir: string) => unknown][] = [
  [
    "transform, detaching",
    () => ({ cmd: "transform", args: { ids: ["b2"], by: [0, 300, 0], joined: "detach" } }),
  ],
  [
    "moveEnd, detaching",
    () => ({ cmd: "moveEnd", args: { end: "b2.a", by_mm: -100, detach: true } }),
  ],
  ["the corner tool's batch", cornerBatch],
];

describe("taking an end out of a butt with the CLI (bc 7)", () => {
  it.each(EDITS)("drops its side, the same with a server and without one: %s", async (_n, make) => {
    const dir = await project();
    const before = await read(dir);
    const batch = JSON.stringify(await make(dir));

    // A dry run says that nothing new is wrong, and writes nothing.
    const dry = await capture(["do", dir, batch, "--dry-run", "--json"]);
    expect(dry.code, dry.err).toBe(0);
    const said = JSON.parse(dry.out).diagnostics.new as { severity: string }[];
    expect(said.filter((d) => d.severity === "error")).toEqual([]);
    expect(await read(dir)).toBe(before);

    const done = await capture(["do", dir, batch]);
    expect(done.code, done.err).toBe(0);
    const after = await read(dir);
    expect(JSON.parse(after).connections.c1).toEqual({
      ...DOC.connections.c1,
      ends: ["b3.a", "b4.a"],
      connector_sides: { "b3.a": ["-x"] },
    });
    expect((await capture(["fmt", "--check", dir])).code).toBe(0);

    // Through a server, on another copy: one step, which undo and redo take back and give again.
    const other = await project();
    expect(await read(other)).toBe(before);
    const dist = await mkdtemp(join(tmpdir(), "alukit dist-"));
    scratch.push(dist);
    await writeFile(join(dist, "index.html"), "<p>hi</p>");
    const server = await startServer({ dir: other, distDir: dist, host: { watch: false } });
    running.push(server);
    const served = await capture(["do", other, batch, "--json"]);
    expect(served.code, served.err).toBe(0);
    expect(JSON.parse(served.out)).toMatchObject({ ok: true, rev: 1 });
    expect(await read(other)).toBe(after);
    expect((await capture(["undo", other])).code).toBe(0);
    expect(await read(other)).toBe(before);
    expect((await capture(["redo", other])).code).toBe(0);
    expect(await read(other)).toBe(after);
    expect(server.host.rev).toBe(3);
  });
});
