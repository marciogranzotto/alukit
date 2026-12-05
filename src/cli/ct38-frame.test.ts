import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { scratchFixtures } from "#core/testing.ts";
import { capture } from "./testing.ts";

/**
 * Box frames of real Forseti profiles joined with Forseti's brackets, built with the real catalog.
 * The start card's default frame is 600 × 400 × 800 of PF40-01 joined with CT38-06. Each bracket's
 * box and two mounts are printed, so its 16 brackets are placed. Its L shape's other sizes are
 * read off the vendor's drawings: measured to scale on a vector one (CT38, CT75, CTP01-01), it is
 * sourced, `parametric`; read off a raster one (CT100), `estimated`. Placing and drawing them is for
 * display only (§5.1): everything else derive gives is byte for byte what it gives with the item's
 * geometry taken out of the lock, as the catalog had it before, and with its shape alone taken out.
 */

const GEOMETRY = ["bbox_mm", "datums", "frame", "mounts", "shape"] as const;

const scratch: string[] = [];
afterAll(async () => {
  for (const d of scratch.splice(0)) await rm(d, { recursive: true, force: true });
});

async function frame(bar: string, item: string, shelf?: string): Promise<string> {
  const root = await scratchFixtures();
  scratch.push(root);
  const dir = join(root, "forseti-frame");
  const run = async (...args: string[]) => {
    const r = await capture(args);
    expect(r.code, `${args[0]}: ${r.out}${r.err}`).toBe(0);
  };
  await run("new", dir, "--catalog", "forseti", "--currency", "BRL");
  await run(
    "add",
    "frame",
    dir,
    "--size",
    "600,400,800",
    "--item",
    `forseti:${bar}`,
    "--opt",
    "finish=anodised",
    "--connector",
    `forseti:${item}`,
    ...(shelf ? ["--shelf", shelf] : []),
  );
  return dir;
}

async function derived(dir: string) {
  const r = await capture(["derive", dir, "--json"]);
  expect(r.code, r.err).toBe(0);
  return JSON.parse(r.out) as Record<string, unknown> & {
    connectors: { item: string; status: string; fidelity: string }[];
  };
}

/** The lock with some of an item's fields taken out. */
async function without(dir: string, item: string, fields: readonly string[]): Promise<void> {
  const path = join(dir, "alukit.lock.json");
  const lock = JSON.parse(await readFile(path, "utf8"));
  const entry = lock.items[`forseti:${item}`];
  expect(Object.keys(entry.item)).toEqual(expect.arrayContaining([...fields]));
  for (const k of fields) delete entry.item[k];
  await writeFile(path, `${JSON.stringify(lock, null, 2)}\n`);
}

const tally = (cs: { status: string; fidelity: string }[]) => {
  const out: Record<string, number> = {};
  for (const c of cs)
    out[`${c.status} ${c.fidelity}`] = (out[`${c.status} ${c.fidelity}`] ?? 0) + 1;
  return out;
};

const SAME = ["bars", "butts", "diagnostics", "fastenings", "hardware", "parts", "pieces"];

describe("box frames with Forseti's brackets as L shapes", () => {
  // CT100-388's mounts carry its fastener sets, so taking its geometry out takes them out too:
  // only its shape is taken out for it.
  it.each([
    ["PF40-01", "CT38-06", "parametric", true],
    ["PF40-01", "CT75-06", "parametric", true],
    ["PF40-01", "CT100-388", "estimated", false],
    ["PF30-01", "CTP01-01", "parametric", true],
    ["PF30-01", "CT75-05", "parametric", true],
  ])(
    "a frame of %s places and draws 16 %s, and changes nothing else derive gives",
    async (bar, item, fidelity, bare) => {
      const dir = await frame(bar, item);
      const now = await derived(dir);
      expect(now.connectors.every((c) => c.item === `forseti:${item}`)).toBe(true);
      expect(tally(now.connectors)).toEqual({ [`placed ${fidelity}`]: 16 });
      expect(now.diagnostics).toEqual([]);

      // A shape is for drawing alone: with it taken out, the brackets are drawn as their boxes.
      await without(dir, item, ["shape"]);
      const boxes = await derived(dir);
      expect(tally(boxes.connectors)).toEqual({ "placed box": 16 });
      for (const key of SAME)
        expect(JSON.stringify(now[key]), key).toBe(JSON.stringify(boxes[key]));

      if (!bare) return;
      await without(dir, item, GEOMETRY.slice(0, 4));
      const before = await derived(dir);
      expect(tally(before.connectors)).toEqual({ "unplaced none": 16 });
      for (const key of SAME)
        expect(JSON.stringify(now[key]), key).toBe(JSON.stringify(before[key]));
    },
  );

  it("assumes the start card's shelf's eight, which have two sides to choose from", async () => {
    const now = await derived(await frame("PF40-01", "CT38-06", "400"));
    expect(tally(now.connectors)).toEqual({ "placed parametric": 16, "assumed parametric": 8 });
  });
});
