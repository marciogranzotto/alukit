import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Model } from "./model.ts";
import { model, sendCommands } from "./store.ts";

/** Exactly what a batch's request says (design §7.1), as text. */

type Options = Parameters<typeof sendCommands>[2];

describe("a batch's request", () => {
  let bodies: string[];
  beforeEach(() => {
    bodies = [];
    vi.stubGlobal("sessionStorage", { getItem: () => null });
    vi.stubGlobal("fetch", async (_path: string, o: { body: string }) => {
      bodies.push(o.body);
      return { status: 200, json: async () => ({ ok: true, rev: 8 }) };
    });
  });
  afterEach(() => {
    model.value = undefined;
    vi.unstubAllGlobals();
  });

  const COMMANDS = [{ cmd: "removeEntity", args: { id: "b1" } }];
  const START = '{"commands":[{"cmd":"removeEntity","args":{"id":"b1"}}],"source":"ui"';

  async function body(drawn: number | undefined, opts?: Options): Promise<string | undefined> {
    model.value = drawn === undefined ? undefined : ({ rev: drawn } as Model);
    expect((await sendCommands(COMMANDS, "delete b1", opts)).ok).toBe(true);
    expect(bodies).toHaveLength(1);
    return bodies[0];
  }

  it.each<[string, number | undefined, Options, string]>([
    ["nothing is drawn", undefined, undefined, "}"],
    ["nothing is drawn, and it is strict", undefined, { strict: true }, ',"strict":true}'],
    ["revision 7 is drawn", 7, undefined, ',"baseRev":7}'],
    ["revision 0 is drawn", 0, {}, ',"baseRev":0}'],
    ["its refusal is shown where it was made", 7, { inline: true }, ',"baseRev":7}'],
    ["it is strict", 7, { strict: true }, ',"baseRev":7,"strict":true}'],
  ])("says the revision drawn when %s", async (_, drawn, opts, rest) => {
    expect(await body(drawn, opts)).toBe(`${START}${rest}`);
  });

  it.each<[string, number | undefined, Options, string]>([
    ["a later one is drawn", 7, { baseRev: 5 }, ',"baseRev":5}'],
    ["it is the first", 7, { baseRev: 0 }, ',"baseRev":0}'],
    ["nothing is drawn", undefined, { baseRev: 5 }, ',"baseRev":5}'],
    ["it is strict", 7, { baseRev: 5, strict: true }, ',"baseRev":5,"strict":true}'],
  ])("says the revision its commands were made from when %s", async (_, drawn, opts, rest) => {
    expect(await body(drawn, opts)).toBe(`${START}${rest}`);
  });
});
