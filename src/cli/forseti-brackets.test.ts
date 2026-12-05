import { rm } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { contentHash } from "#core/lock/pin.ts";
import { editJson, scratchFixtures } from "#core/testing.ts";
import { capture } from "./testing.ts";

/**
 * Box frames of real Forseti profiles joined with Forseti's brackets, built with the real catalog
 * (docs/notes/forseti-l-shapes.md). Each bracket's box, planes and holes come from the vendor's
 * catalogue and shop pages, its L shape from the vendor's drawings, and its `fits` from the
 * importer's tables: a base 45 parafuso frame places CT38-08 and CT38-11, which a base 45 básico
 * one did alone before.
 */

const scratch: string[] = [];
afterAll(async () => {
  for (const d of scratch.splice(0)) await rm(d, { recursive: true, force: true });
});

/** A 600 × 400 × 800 box frame of `bar`, joined with `connector`. */
async function frame(bar: string, connector: string, finish = "anodised"): Promise<string> {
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
    `finish=${finish}`,
    "--connector",
    `forseti:${connector}`,
  );
  return dir;
}

interface Derived {
  connectors: { item: string; status: string; fidelity: string }[];
  diagnostics: { severity: string; code: string; message: string }[];
}

/** Derive's output; its exit code is 1 when the project has errors (design §7.3). */
async function derived(dir: string, code = 0): Promise<Derived> {
  const r = await capture(["derive", dir, "--json"]);
  expect(r.code, r.err).toBe(code);
  return JSON.parse(r.out);
}

const tally = (cs: { status: string; fidelity: string }[]) => {
  const out: Record<string, number> = {};
  for (const c of cs)
    out[`${c.status} ${c.fidelity}`] = (out[`${c.status} ${c.fidelity}`] ?? 0) + 1;
  return out;
};

/** The lock with an item's `fits` as the catalog had it before, each hash made again. */
async function oldFits(dir: string, id: string, fits: string[]): Promise<void> {
  await editJson(join(dir, "alukit.lock.json"), (lock) => {
    const entry = lock.items[`forseti:${id}`];
    expect(entry.hash).toBe(contentHash(entry.item));
    entry.item.fits = fits;
    entry.hash = contentHash(entry.item);
    lock.catalogs.forseti.hash = `sha256:${"0".repeat(64)}`;
  });
}

describe("base 45 frames with CT38-08 and CT38-11 (Forseti p. 33, the importer's fits)", () => {
  it.each([
    ["PF45-11", "CT38-08"],
    ["PF45-11", "CT38-11-4"],
    ["PF45-11", "CT38-11-24"],
    ["PF45-01", "CT38-11-4"],
  ])(
    "a 600 × 400 × 800 frame of %s places and draws 16 %s as sourced L shapes",
    async (bar, item) => {
      const now = await derived(await frame(bar, item));
      expect(now.connectors.every((c) => c.item === `forseti:${item}`)).toBe(true);
      expect(tally(now.connectors)).toEqual({ "placed parametric": 16 });
      expect(now.diagnostics).toEqual([]);
    },
  );

  it("lets lock update say what a base 45 parafuso frame's new fit clears", async () => {
    const dir = await frame("PF45-11", "CT38-08");
    await oldFits(dir, "CT38-08", ["s30-c8", "s40-c8", "s45-c10", "s50-c8"]);
    const before = await derived(dir, 1);
    expect(tally(before.connectors)).toEqual({ "unplaced parametric": 16 });
    expect(before.diagnostics.length).toBeGreaterThan(0);
    for (const d of before.diagnostics) expect(d.message).toContain("CT38-08");

    // Every diagnostic the old fits gave is one the update removes, and it adds none.
    const dry = await capture(["lock", "update", dir, "--dry-run", "--json"]);
    expect(dry.code, dry.err).toBe(0);
    const report = JSON.parse(dry.out);
    expect(report.machining).toEqual([]);
    expect(report.diagnostics).toEqual(
      before.diagnostics.map((d) => ({ ...d, change: "removed" })),
    );
    const text = await capture(["lock", "update", dir, "--dry-run"]);
    expect(text.out).toContain("diagnostics:");
  });
});
