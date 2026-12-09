import { afterEach, describe, expect, it, vi } from "vitest";
import type { LockUpdateInfo } from "#core/lock/effect.ts";
import { model, notice, sendCommands } from "../store.ts";
import { tellLockEffect } from "./Fixes.tsx";

/**
 * After the app's "Update the price…" fix, which runs `lockUpdate` for one item, what the update
 * changed beyond the lock is told in a notice that waits to be read (design §4.13, principle 2):
 * a new catalog box can move an access hole, and the problem row can go with the update.
 */

const HOLE = (face: string) => ({
  op: "hole" as const,
  face: face as "+y",
  from: "a" as const,
  at_mm: 25,
  d_mm: 18,
  depth_mm: 28,
});

const INFO: LockUpdateInfo = {
  entries: [{ kind: "items", id: "forseti:CT38-09", change: "changed" }],
  catalogs: [],
  cut: [],
  machining: [{ bar: "b2", change: "changed", by: "c1", was: HOLE("+y"), now: HOLE("-y") }],
  hardware: [],
  diagnostics: [],
  kept: [],
  missing: [],
};

afterEach(() => {
  notice.value = undefined;
  model.value = undefined;
  vi.unstubAllGlobals();
});

describe("the update fix's notice", () => {
  it("passes each command's info on from the server's answer", async () => {
    vi.stubGlobal("sessionStorage", { getItem: () => null });
    vi.stubGlobal("fetch", async () => ({
      status: 200,
      json: async () => ({ ok: true, rev: 3, results: [{ created: [], info: INFO }] }),
    }));
    const r = await sendCommands(
      [{ cmd: "lockUpdate", args: { items: ["forseti:CT38-09"] } }],
      "x",
    );
    expect(r.ok && r.info).toEqual([INFO]);
  });

  it("tells the hole that moved, and keeps the notice with its bar to select", async () => {
    await tellLockEffect("forseti:CT38-09", INFO);
    expect(notice.value).toMatchObject({
      text: "Updating the lock for forseti:CT38-09 also changed: machining: b2 (c1): Ø18.00 hole 25.00 mm from end a on face +y, 28.00 deep -> Ø18.00 hole 25.00 mm from end a on face -y, 28.00 deep.",
      error: false,
      keep: true,
      refs: ["b2"],
    });
  });

  it("tells nothing when the update moved nothing", async () => {
    await tellLockEffect("forseti:CT38-09", { ...INFO, machining: [] });
    await tellLockEffect("forseti:CT38-09", undefined);
    expect(notice.value).toBeUndefined();
  });
});
