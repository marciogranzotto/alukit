import { rm } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { contentHash } from "#core/lock/pin.ts";
import { editJson, scratchFixtures } from "#core/testing.ts";
import { capture } from "./testing.ts";

/**
 * Box frames of real Forseti profiles joined with Forseti's quick connectors for bases 30, 45 and
 * 50, built with the real catalog (docs/notes/forseti-l-shapes.md). Each pin's head and neck are
 * p. 24's, its height and dome read off its own shop drawing, so derive seats each head under the
 * through bar's lips and checks the seat; none has an access hole yet. The diagnostics those
 * checks give are pinned here, and `lock update` shows them before they reach a project.
 */

const scratch: string[] = [];
afterAll(async () => {
  for (const d of scratch.splice(0)) await rm(d, { recursive: true, force: true });
});

/** A 600 × 400 × 800 box frame of `bar`, joined with `connector`. */
async function frame(bar: string, connector: string): Promise<string> {
  const root = await scratchFixtures();
  scratch.push(root);
  const dir = join(root, "forseti-pins");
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
    `forseti:${connector}`,
  );
  return dir;
}

interface Diagnostic {
  severity: string;
  code: string;
  message: string;
}

interface Derived {
  connectors: { item: string; status: string; fidelity: string; by?: string }[];
  diagnostics: Diagnostic[];
  hardware: { item: string; qty: number }[];
  bars: Record<string, { ops?: { op: string }[] }>;
}

async function derived(dir: string): Promise<Derived> {
  const r = await capture(["derive", dir, "--json"]);
  expect(r.code, r.err).toBe(0);
  return JSON.parse(r.out);
}

const count = (keys: string[]) => {
  const out: Record<string, number> = {};
  for (const k of keys) out[k] = (out[k] ?? 0) + 1;
  return out;
};

/** Each diagnostic as its severity, code and the share of its seat a head bears on. */
const seats = (ds: Diagnostic[]) =>
  count(ds.map((d) => `${d.severity} ${d.code} ${d.message.match(/([\d.]+) % of its seat/)?.[1]}`));

// The bearing shares are derive's, from each through bar's groove as its catalog section gives it:
// a base 30 or 45 head bears on less than half its seat (F2b's 50 %), a base 50 one on more.
const FRAMES: [string, string, Record<string, number>][] = [
  [
    "PF30-01",
    "CN30-01",
    { "warn fit 43.3": 4, "warn fit 40.7": 4, "warn fit 42.9": 4, "warn fit 43.7": 4 },
  ],
  [
    "PF30-01",
    "CN30-01R",
    { "warn fit 43.3": 4, "warn fit 40.7": 4, "warn fit 42.9": 4, "warn fit 43.7": 4 },
  ],
  ["PF45-01", "CN45-01", { "warn fit 42.4": 4, "warn fit 41.6": 8, "warn fit 41.5": 4 }],
  ["PF50-01", "CN50-01", {}],
];

describe("Forseti's quick connectors for bases 30, 45 and 50 (p. 24, the shop's drawings)", () => {
  it.each(FRAMES)("a frame of %s seats 16 %s heads under the lips", async (bar, item, said) => {
    const now = await derived(await frame(bar, item));
    expect(count(now.connectors.map((c) => `${c.item} ${c.status} ${c.fidelity} ${c.by}`))).toEqual(
      { [`forseti:${item} placed partial seat`]: 16 },
    );
    expect(now.hardware.reduce((n, h) => n + (h.item === `forseti:${item}` ? h.qty : 0), 0)).toBe(
      16,
    );
    expect(seats(now.diagnostics)).toEqual(said);
    for (const d of now.diagnostics) expect(d.message).toContain(`forseti:${item}`);
    // No access hole: its depth for these bases isn't read.
    const holes = Object.values(now.bars).flatMap((b) =>
      (b.ops ?? []).filter((o) => o.op === "hole"),
    );
    expect(holes).toEqual([]);
  });

  it("lets lock update say which seat checks a base 30 pin's head brings", async () => {
    const dir = await frame("PF30-01", "CN30-01");
    const now = await derived(dir);
    // The lock with CN30-01 as the catalog had it before: no head, so nothing to seat.
    await editJson(join(dir, "alukit.lock.json"), (lock) => {
      const entry = lock.items["forseti:CN30-01"];
      expect(entry.hash).toBe(contentHash(entry.item));
      expect(entry.item.dims).toBeDefined();
      delete entry.item.dims;
      delete entry.item.docs;
      entry.hash = contentHash(entry.item);
      lock.catalogs.forseti.hash = `sha256:${"0".repeat(64)}`;
    });
    const before = await derived(dir);
    expect(before.diagnostics).toEqual([]);

    const dry = await capture(["lock", "update", dir, "--dry-run", "--json"]);
    expect(dry.code, dry.err).toBe(0);
    const report = JSON.parse(dry.out);
    expect(report.machining).toEqual([]);
    expect(report.diagnostics).toEqual(now.diagnostics.map((d) => ({ ...d, change: "added" })));
    const text = await capture(["lock", "update", dir, "--dry-run"]);
    expect(text.out).toContain("diagnostics:");
  });
});
