import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { scratchFixtures } from "#core/testing.ts";
import { capture } from "./testing.ts";

/**
 * The start card's default frame, a 600 × 400 × 800 box of PF40-01 joined with CT38-06, built
 * with the real Forseti catalog. p. 33 gives a CT38's box and its two mounts, so its 16 brackets
 * are placed and drawn as boxes. Placing them is for display only (§5.1): everything else derive
 * gives is byte for byte what it gives with the item's geometry taken out of the lock, as the
 * catalog had it before.
 */

const GEOMETRY = ["bbox_mm", "datums", "frame", "mounts"] as const;

const scratch: string[] = [];
afterAll(async () => {
  for (const d of scratch.splice(0)) await rm(d, { recursive: true, force: true });
});

async function frame(shelf?: string): Promise<string> {
  const root = await scratchFixtures();
  scratch.push(root);
  const dir = join(root, "ct38-frame");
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
    "forseti:PF40-01",
    "--opt",
    "finish=anodised",
    "--connector",
    "forseti:CT38-06",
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

/** The lock with CT38-06's geometry taken out, as the catalog gave it before. */
async function withoutGeometry(dir: string): Promise<void> {
  const path = join(dir, "alukit.lock.json");
  const lock = JSON.parse(await readFile(path, "utf8"));
  const entry = lock.items["forseti:CT38-06"];
  expect(Object.keys(entry.item)).toEqual(expect.arrayContaining([...GEOMETRY]));
  for (const k of GEOMETRY) delete entry.item[k];
  await writeFile(path, `${JSON.stringify(lock, null, 2)}\n`);
}

const tally = (cs: { status: string; fidelity: string }[]) => {
  const out: Record<string, number> = {};
  for (const c of cs)
    out[`${c.status} ${c.fidelity}`] = (out[`${c.status} ${c.fidelity}`] ?? 0) + 1;
  return out;
};

describe("the start card's frame with CT38-06 (Forseti p. 33)", () => {
  it("places and draws its 16 brackets as boxes, and changes nothing else derive gives", async () => {
    const dir = await frame();
    const now = await derived(dir);
    expect(now.connectors.every((c) => c.item === "forseti:CT38-06")).toBe(true);
    expect(tally(now.connectors)).toEqual({ "placed box": 16 });
    expect(now.diagnostics).toEqual([]);

    await withoutGeometry(dir);
    const before = await derived(dir);
    expect(tally(before.connectors)).toEqual({ "unplaced none": 16 });
    for (const key of [
      "bars",
      "butts",
      "diagnostics",
      "fastenings",
      "hardware",
      "parts",
      "pieces",
    ]) {
      expect(JSON.stringify(now[key]), key).toBe(JSON.stringify(before[key]));
    }
  });

  it("assumes the shelf's eight, which have two sides to choose from", async () => {
    const now = await derived(await frame("400"));
    expect(tally(now.connectors)).toEqual({ "placed box": 16, "assumed box": 8 });
  });
});
