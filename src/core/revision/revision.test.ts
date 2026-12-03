import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { Lock } from "../lock/schema.ts";
import { FIXTURES, readJson } from "../testing.ts";
import type { Outputs } from "./outputs.ts";
import { makeRevision, verifyRevision } from "./revision.ts";

/**
 * A stored derived model and its `connectors` (design §4.13; the butt connectors plan, bc 10). A
 * save made before the key is not compared on it; a save that has the key is, also when it holds
 * an empty list. Only a replay that gives records can tell those two apart, so what is derived now
 * is replaced here: `now` holds the connectors the replay gives.
 */

const replay = vi.hoisted(() => ({ connectors: undefined as unknown[] | undefined }));

vi.mock("./outputs.ts", async (original) => {
  const real = await original<typeof import("./outputs.ts")>();
  return {
    ...real,
    projectOutputs: (input: Parameters<typeof real.projectOutputs>[0]): Outputs => {
      const o = real.projectOutputs(input);
      if (replay.connectors === undefined) return o;
      return { ...o, derived: { ...o.derived, connectors: replay.connectors } };
    },
  };
});

const VERSION = "0.0.0";

/** The cart as saved when its derived model held `connectors`, or no such key. */
function saved(connectors: unknown[] | undefined) {
  replay.connectors = undefined;
  const r = makeRevision({
    name: "r1",
    document: readJson(join(FIXTURES, "cart", "alukit.json")),
    lock: readJson(join(FIXTURES, "cart", "alukit.lock.json")) as Lock,
    asOf: "2026-11-26",
    version: VERSION,
    node: process.version,
    git: null,
  });
  for (const o of r.outputs) {
    if (connectors === undefined) delete o.derived.connectors;
    else o.derived.connectors = connectors;
  }
  return r;
}

/** What `verify` finds when the replay gives `now`: each output's changed paths. */
function drift(r: ReturnType<typeof saved>, now: unknown[]) {
  replay.connectors = now;
  return verifyRevision(r, VERSION).drift.map((d) => [d.output, d.changes.map((c) => c.path)]);
}

const record = { id: "c1.k1", connection: "c1", status: "unplaced" };

describe("revision verify and the connectors key (bc 10)", () => {
  it("does not compare the key with a save that has none, whatever is derived now", () => {
    expect(drift(saved(undefined), [])).toEqual([]);
    expect(drift(saved(undefined), [record])).toEqual([]);
  });

  it("compares a saved empty list: records derived now are drift", () => {
    expect(drift(saved([]), [])).toEqual([]);
    expect(drift(saved([]), [record])).toEqual([["derived", ["connectors"]]]);
  });

  it("compares saved records", () => {
    expect(drift(saved([record]), [record])).toEqual([]);
    expect(drift(saved([record]), [])).toEqual([["derived", ["connectors"]]]);
  });

  it("still finds drift in every other key of a save that has no connectors", () => {
    const keys = Object.keys(saved(undefined).outputs[0]?.derived ?? {}).filter(
      (k) => !["schema", "lock"].includes(k),
    );
    expect(keys.length).toBeGreaterThan(8);
    for (const k of keys) {
      const r = saved(undefined);
      delete (r.outputs[0] as Outputs).derived[k];
      expect(drift(r, [record]), k).toEqual([["derived", [k]]]);
    }
  });
});
