import { beforeAll, describe, expect, it } from "vitest";
import type { ItemSource } from "../items.ts";
import {
  type Catalogs,
  crossed,
  grooved,
  MODELS,
  type ModelName,
  openCatalogs,
  PAIR,
  pair,
  RHS,
  SMALL_RHS,
  sizeOf,
  smallRings,
} from "./connector-models.ts";
import { type Counting, countingDerive, timingDerive } from "./connector-probes.ts";
import { choosePlaces } from "./connector-rounds.ts";
import { goesInto } from "./convex.ts";
import { derive } from "./derive.ts";
import { outlineFaces } from "./outline.ts";
import { derivedJson } from "./output.ts";

/**
 * What the models that placing connectors is timed on are made of, and how often they make the
 * overlap test do what (the butt connectors plan, §6). Nothing here is timed: each count is the
 * same on any machine. `connectors-cost.test.ts` times the same models.
 */

let catalogs: Catalogs;
let counting: Counting;
beforeAll(async () => {
  catalogs = await openCatalogs();
  counting = await countingDerive();
});

function count(doc: unknown, items: ItemSource) {
  return counting.count(() => counting.derive(doc, items));
}

function ring(items: ItemSource, ref: string): number {
  const found = items.item(ref);
  if (!found.ok || !found.bar) throw new Error(`${ref} is no bar`);
  return outlineFaces(found.bar.section).ring.length;
}

describe("the models that placing connectors is timed on (bc, §6)", () => {
  it.each(Object.keys(MODELS) as ModelName[])(
    "have the size, the records and the overlaps that were worked out by hand: %s",
    (name) => {
      const [model, items] = MODELS[name](catalogs);
      const { value, overlaps } = count(model.doc, items);
      expect(sizeOf(value)).toEqual(model.size);
      expect(overlaps).toEqual(model.overlaps);
    },
  );

  it("differ only in their rings' points: 12, or 724", () => {
    expect(ring(catalogs.test, "test-bc:Q40")).toBe(12);
    expect(ring(catalogs.test, "test-bc:RHS40")).toBe(724);
    expect(ring(catalogs.builtin, RHS)).toBe(724);
    expect(ring(smallRings(catalogs.builtin), SMALL_RHS)).toBe(12);
  });

  it("add at most 400 KB of compact JSON to the bracket lattice", () => {
    const [model, items] = MODELS["bracket lattice"](catalogs);
    const { connectors } = derivedJson(derive(model.doc, items));
    expect(connectors).toHaveLength(1344);
    expect(Buffer.byteLength(JSON.stringify(connectors))).toBeLessThanOrEqual(400_000);
  });

  it.each([
    [64, 4, false, 88],
    [64, 4, true, 85],
  ])(
    "have the most brackets on %i grooves of %i sides, in a ring or not: %s",
    (lines, sides, round, most) => {
      const g = grooved(lines, sides, round);
      expect(g.most).toBe(most);
      const { state, missing } = choosePlaces(g.groups, g.meets, g.reaches);
      const picked = state.flatMap((s, p) => (s === "sides" ? [p] : []));
      expect(picked).toHaveLength(most);
      expect(missing).toEqual([undefined]);
      // No two of them meet, and the first that fit wouldn't have been as many.
      expect(picked.some((p) => g.meets[p]?.some((q) => picked.includes(q)))).toBe(false);
      const order = [...g.reaches.keys()].sort(
        (p, q) => Number(g.reaches[p]) - Number(g.reaches[q]),
      );
      const first: number[] = [];
      for (const p of order) {
        if (!first.some((q) => g.meets[p]?.includes(q))) first.push(p);
      }
      expect(first.length).toBeLessThan(most);
    },
  );
});

describe.each(Object.keys(PAIR) as (keyof typeof PAIR)[])("one overlap with %s", (across) => {
  const one = () => crossed({ rails: 1, posts: 1, gap: 100, after: 100 }, across);

  it("is counted in a derive, and only there", () => {
    const { doc } = one();
    expect(count(doc, catalogs.test).overlaps).toEqual({ calls: 3, past: 1, ...PAIR[across] });
    const { b3: _across, ...bars } = doc.bars as Record<string, object>;
    const none = { calls: 0, past: 0, axes: 0, points: 0 };
    expect(count({ ...doc, bars }, catalogs.test).overlaps).toEqual(none);
  });

  it("is the same for the pair on its own, which is new each time", () => {
    const make = pair(catalogs.test, across);
    const [first, second] = [make(), make()];
    for (const [body, member] of [first, second]) {
      const { value, overlaps } = counting.count(() => counting.goesInto(body, member));
      expect(value).toBe(true);
      expect(overlaps).toEqual({ calls: 1, past: 1, ...PAIR[across] });
    }
    expect(first[0]).not.toBe(second[0]);
    expect(first[1]).not.toBe(second[1]);
    expect(first).toEqual(second);
  });
});

describe("the probes", () => {
  it("leave the derive and the overlap test that a file imports as they are", () => {
    const { doc, overlaps } = MODELS["duct, 12-point rings"](catalogs)[0];
    expect(overlaps.past).toBeGreaterThan(0);
    expect(counting.derive).not.toBe(derive);
    expect(counting.real).not.toBe(goesInto);
    const other = counting.count(() => derive(doc, catalogs.test));
    expect(other.overlaps).toEqual({ calls: 0, past: 0, axes: 0, points: 0 });
  });

  // The clock here only counts how often it is read: from a derive's start to its end, and twice
  // in each call of the part. A part's own time is then 1 for each of its calls.
  it.each([
    ["duct, 12-point rings", 24],
    ["plain lattice", 0],
  ] as const)(
    "time the placing once in a derive, and each overlap past the box check: %s",
    async (name, past) => {
      let reads = 0;
      const clock = () => reads++;
      const [model, items] = MODELS[name](catalogs);
      const placing = await timingDerive("placing", clock);
      const overlaps = await timingDerive("overlaps", clock);
      // Twice, so that nothing is left over from one derive to the next.
      for (let i = 0; i < 2; i++) {
        expect(placing(model.doc, items)).toEqual({ derive: 3, part: 1, calls: 1 });
        const each = { derive: 2 * past + 1, part: past, calls: past };
        expect(overlaps(model.doc, items)).toEqual(each);
      }
    },
  );
});
