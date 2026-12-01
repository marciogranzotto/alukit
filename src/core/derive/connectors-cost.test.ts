import { performance } from "node:perf_hooks";
import { beforeAll, describe, expect, it } from "vitest";
import type { ItemSource } from "../items.ts";
import {
  grooved,
  MODELS,
  type Model,
  type ModelName,
  openCatalogs,
  PAIR,
  pair,
  sizeOf,
} from "./connector-models.ts";
import { countingDerive, type Took, timingDerive } from "./connector-probes.ts";
import { choosePlaces } from "./connector-rounds.ts";
import { goesInto, type Prism } from "./convex.ts";
import { derive } from "./derive.ts";
import { connectorJson } from "./output.ts";

/**
 * What placing connectors costs (the butt connectors plan, §6). As in `batch-cost.test.ts`, each
 * time is the median of five runs, after one to warm up. Before anything is timed, every model
 * here is checked, and what it makes the overlap test do is counted in a derive of its own. If
 * one isn't what was worked out by hand, nothing is timed.
 *
 * Every limit is one that the plan already had, chosen before any of these was timed, and none is
 * ever raised. **Always tested,** since each compares two times from one process, and a busy
 * machine slows both:
 * - placing the bracket lattice's 1,344 brackets: at most 0.5 of the plain lattice's derive;
 * - placing as many that are close to other members, or in one long chain: at most 2 times what
 *   placing the bracket lattice's takes.
 *
 * **Only with `ALUKIT_TIMES=1`,** on an idle machine, one case at a time:
 * - the bracket lattice's whole derive: under 50 ms;
 * - everything else is only reported, because no limit in the plan fits it: the time to write the
 *   records' JSON (its size has a limit, 400 KB, in `connector-models.test.ts`); clashing places;
 *   the far bars, the frame, the duct and the stress case, each with rings of 12 and 724 points;
 *   one overlap on its own; and the rule's choice of the most places on faces of many grooves.
 *
 * A Move of the bracket lattice, the frame and the duct has a limit of 500 ms an answer, in
 * `src/server/connector-move-cost.test.ts`. The stress case alone is no reason for a change.
 *
 * Absolute times mean little without others to compare them with. `main`'s `c662f04` can't place
 * connectors, so only a whole derive can be compared with it, of the same documents and locks, on
 * the same idle machine. What 724-point rings cost is the difference between two models here that
 * differ only in their rings.
 */

const IDLE = process.env.ALUKIT_TIMES === "1";
/** Stops a test that hangs. It's no limit on what anything costs. */
const HANG = 120_000;
const LIMITED = ["plain lattice", "bracket lattice", "dense", "chain"] as const;
const RINGS = ["far bars", "frame", "duct", "stress"] as const;
const GROOVED = [
  { lines: 64, sides: 4, ring: false },
  { lines: 64, sides: 4, ring: true },
];

const clock = () => performance.now();
const models = new Map<ModelName, [Model, ItemSource]>();
const pairs = new Map<keyof typeof PAIR, () => [Prism, Prism]>();
let placing: (doc: unknown, items: ItemSource) => Took;
let overlaps: (doc: unknown, items: ItemSource) => Took;

beforeAll(async () => {
  const catalogs = await openCatalogs();
  const counting = await countingDerive();
  for (const name of IDLE ? (Object.keys(MODELS) as ModelName[]) : LIMITED) {
    const [model, items] = MODELS[name](catalogs);
    const found = counting.count(() => counting.derive(model.doc, items));
    expect({ name, size: sizeOf(found.value), overlaps: found.overlaps }).toEqual({
      name,
      size: model.size,
      overlaps: model.overlaps,
    });
    models.set(name, [model, items]);
  }
  for (const across of Object.keys(PAIR) as (keyof typeof PAIR)[]) {
    const make = pair(catalogs.test, across);
    const [body, member] = make();
    const found = counting.count(() => counting.goesInto(body, member));
    expect(found).toEqual({ value: true, overlaps: { calls: 1, past: 1, ...PAIR[across] } });
    pairs.set(across, make);
  }
  for (const { lines, sides, ring } of GROOVED) {
    const g = grooved(lines, sides, ring);
    const { state } = choosePlaces(g.groups, g.meets, g.reaches);
    expect(state.filter((s) => s === "sides")).toHaveLength(g.most);
  }
  placing = await timingDerive("placing", clock);
  overlaps = await timingDerive("overlaps", clock);
}, HANG);

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] as number;

/** The median of five runs' times, after one to warm up. */
function five(run: () => number): number {
  run();
  return median(Array.from({ length: 5 }, run));
}

function took(run: () => void): number {
  const from = clock();
  run();
  return clock() - from;
}

/** A model's whole derive and a part of it, each the median of the same five runs. */
function timed(name: ModelName, probe: typeof placing, calls: number): Took {
  const [model, items] = models.get(name) as [Model, ItemSource];
  probe(model.doc, items);
  const runs = Array.from({ length: 5 }, () => probe(model.doc, items));
  expect(runs.map((r) => r.calls)).toEqual(runs.map(() => calls));
  return {
    derive: median(runs.map((r) => r.derive)),
    part: median(runs.map((r) => r.part)),
    calls,
  };
}

const ms = (x: number) => `${x.toFixed(2)} ms`;
const us = (x: number) => `${(1000 * x).toFixed(2)} us`;
const share = (part: number, whole: number) => `${((100 * part) / whole).toFixed(1)}%`;

/** Times a model's derive, its placing and its overlaps, and reports them. */
function report(name: ModelName): Took {
  const { past } = (models.get(name) as [Model, ItemSource])[0].overlaps;
  const placed = timed(name, placing, 1);
  const tested = timed(name, overlaps, past);
  const each = past > 0 ? `, ${us(tested.part / past)} each` : "";
  console.info(
    `${name}: derive ${ms(placed.derive)}; placing ${ms(placed.part)}, ` +
      `${share(placed.part, placed.derive)} of it; ${past} overlaps ${ms(tested.part)}${each}, ` +
      `${share(tested.part, tested.derive)} of a derive of ${ms(tested.derive)} that times them`,
  );
  return placed;
}

describe("placing connectors (bc, §6)", () => {
  it("is timed only on models that were checked first", () => {
    expect([...models.keys()]).toEqual(IDLE ? Object.keys(MODELS) : LIMITED);
    expect([...pairs.keys()]).toEqual(Object.keys(PAIR));
  });

  it(
    "takes the bracket lattice at most half of the plain lattice's derive",
    () => {
      const plain = timed("plain lattice", placing, 1);
      const bracket = timed("bracket lattice", placing, 1);
      const said = `placing ${ms(bracket.part)}, the plain derive ${ms(plain.derive)}`;
      expect(bracket.part / plain.derive, said).toBeLessThanOrEqual(0.5);
    },
    HANG,
  );

  it.each(["dense", "chain"] as const)(
    "takes as many brackets at most twice the bracket lattice's time: %s",
    (name) => {
      const bracket = timed("bracket lattice", placing, 1);
      const other = timed(name, placing, 1);
      const said = `${name} ${ms(other.part)}, the bracket lattice ${ms(bracket.part)}`;
      expect(other.part / bracket.part, said).toBeLessThanOrEqual(2);
    },
    HANG,
  );
});

describe.runIf(IDLE)("on an idle machine (bc, §6)", () => {
  it(
    "the bracket lattice's whole derive takes under 50 ms",
    () => {
      report("plain lattice");
      const { derive: whole } = report("bracket lattice");
      expect(whole, ms(whole)).toBeLessThan(50);
    },
    HANG,
  );

  it(
    "the bracket lattice's records are written as JSON (reported)",
    () => {
      const [model, items] = models.get("bracket lattice") as [Model, ItemSource];
      const { connectors } = derive(model.doc, items);
      let bytes = 0;
      const time = five(() =>
        took(() => {
          bytes = Buffer.byteLength(JSON.stringify(connectors.map(connectorJson)));
        }),
      );
      console.info(`${connectors.length} records as JSON: ${bytes} bytes, ${ms(time)}`);
    },
    HANG,
  );

  it.each(["dense", "chain", "clashing"] as const)(
    "%s (reported)",
    (name) => {
      report(name);
    },
    HANG,
  );

  it.each(RINGS)(
    "%s, with rings of 12 points and of 724 (reported)",
    (name) => {
      const small = report(`${name}, 12-point rings`);
      const large = report(`${name}, 724-point rings`);
      console.info(
        `${name}: 724-point rings add ${ms(large.derive - small.derive)} to the derive, ` +
          `${(large.derive / small.derive).toFixed(2)} times as long, ` +
          `and ${ms(large.part - small.part)} to the placing`,
      );
    },
    HANG,
  );

  // A first overlap works out both bodies' directions, and leaves out those that are parallel.
  // Later ones use what it kept. The small pair's many calls make each time long enough to read.
  it.each([
    ["test-bc:Q40", 1000],
    ["test-bc:RHS40", 5],
  ] as const)(
    "one overlap with %s, first and later, over %i pairs (reported)",
    (across, many) => {
      const make = pairs.get(across) as () => [Prism, Prism];
      const run = () => {
        const fresh = Array.from({ length: many }, make);
        const pass = () =>
          took(() => {
            for (const [a, b] of fresh) if (!goesInto(a, b)) throw new Error("they overlap");
          });
        return { first: pass(), later: pass() };
      };
      run();
      const runs = Array.from({ length: 5 }, run);
      const first = median(runs.map((r) => r.first)) / many;
      const later = median(runs.map((r) => r.later)) / many;
      console.info(`one overlap with ${across}: first ${us(first)}, later ${us(later)}`);
    },
    HANG,
  );

  it.each(GROOVED)(
    "the most places on $lines grooves of $sides sides, in a ring or not: $ring (reported)",
    ({ lines, sides, ring }) => {
      const g = grooved(lines, sides, ring);
      const time = five(() => took(() => void choosePlaces(g.groups, g.meets, g.reaches)));
      console.info(`${g.most} of ${lines * sides} places${ring ? " in a ring" : ""}: ${ms(time)}`);
    },
    HANG,
  );
});
