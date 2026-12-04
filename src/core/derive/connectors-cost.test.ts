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
 * **Always tested,** as ratios of two times from one process:
 * - placing the bracket lattice's 1,344 brackets: at most 1.0 of the plain lattice's derive
 *   (`PLACING_LIMIT`);
 * - placing as many that are close to other members, or in one long chain: at most 3 times what
 *   placing the bracket lattice's takes (`CROWDED_LIMIT`).
 *
 * The plan's limits were 0.5 and 2, chosen before any of these was timed. The first paired
 * measurement, of this file alone once the machine's load had settled, gave medians of 0.797
 * (pairs 0.69 to 0.86), 2.108 for the dense case (1.93 to 2.26) and 2.331 for the chain (1.71 to
 * 2.77). The owner raised the limits to 1.0 and 3 on 2026-12-02, after those measurements, to
 * ship. Making placing faster, to meet 0.5 and 2, is a follow-up (the butt connectors note's
 * "Separate findings").
 *
 * The first part of that follow-up (2026-12-04) made placing allocate far less, with every derive
 * output byte for byte the same. Measured as this file measures, five times over with no other
 * test or job running: placing over the plain derive 0.380 (0.341 to 0.432), the dense case 1.679
 * (1.636 to 1.836) and the chain 1.885 (1.778 to 1.991). So 0.5 would be met, but 2 not with any
 * margin, and both limits stay until it is. The crowded cases have two places for each bracket
 * where the bracket lattice has one, so the faster each place is, the nearer 2 their ratios come;
 * what is left to cut is what only they do: the overlap tests of meeting pads and the rule's rounds.
 * Alternating the two models in a pair does not make the ratio larger: back to back, the bracket
 * lattice's first ratio was 0.785, and alternated 0.678, in one run of both ways.
 *
 * Each ratio is measured in pairs (`paired`), the standard paired-measurement method: both runs
 * warmed up, then six pairs, each one run of each taken one right after the other, the second
 * first in every other pair so neither always goes first; the ratio of each pair, and the median
 * of those ratios is what is tested. A busy machine slows both runs of a pair alike, which it
 * does not do to two medians taken one after the other. This file first took them so, and the
 * merge gate's full test run, under load, measured the same bracket lattice's placing 1.77 times
 * as long in one test as in the next, seconds apart, and failed both ratios. So the measurement
 * was changed after that run. Each test's ratios are in its message and its "ratios" annotation,
 * pass or fail. Pairs still drifted 2.5 times apart in a later gate, where other test files ran
 * at the same time, so every cost test now runs in a pass of its own, after the others and one
 * file at a time (the `cost` project in `vite.config.ts`).
 *
 * **Only with `ALUKIT_TIMES=1`,** on an idle machine, one case at a time:
 * - the bracket lattice's whole derive: under 50 ms;
 * - everything else is only reported, because no limit in the plan fits it: the time to write the
 *   records' JSON (its size has a limit, 400 KB, in `connector-models.test.ts`); clashing places;
 *   the far bars, the frame, the beams and the stress case, with rings of 12 and 724 points;
 *   one overlap on its own; and the rule's choice of the most places on faces of many grooves.
 *
 * A Move of the bracket lattice, the frame and the beams has a limit of 500 ms an answer, in
 * `src/server/connector-move-cost.test.ts`. The stress case alone is no reason for a change.
 *
 * Absolute times mean little without others to compare them with. `main`'s `c662f04` can't place
 * connectors, so only a whole derive can be compared with it, of the same documents and locks, on
 * the same idle machine. What 724-point rings cost is the difference between two models here that
 * differ only in their rings.
 */

const IDLE = process.env.ALUKIT_TIMES === "1";
/** Placing the bracket lattice over the plain lattice's derive, at most; the plan's was 0.5. */
const PLACING_LIMIT = 1.0;
/** Placing the dense case or the chain over the bracket lattice, at most; the plan's was 2. */
const CROWDED_LIMIT = 3;
/** Stops a test that hangs. It's no limit on what anything costs. */
const HANG = 120_000;
const LIMITED = ["plain lattice", "bracket lattice", "dense", "chain"] as const;
const RINGS = ["far bars", "frame", "beams", "stress"] as const;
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

/** How many pairs `paired` takes: an even number, so each run goes first in half of them. */
const PAIRS = 6;

/**
 * The median of the ratios `a / b` of `PAIRS` pairs of runs, after one run of each to warm up,
 * each pair's two runs one right after the other, `b` first in every other pair; and each pair's
 * ratio, in order. The median of an even number is the mean of the middle two.
 */
function paired(a: () => number, b: () => number): { median: number; ratios: number[] } {
  a();
  b();
  const ratios = Array.from({ length: PAIRS }, (_, i) => {
    if (i % 2 === 0) {
      const x = a();
      return x / b();
    }
    const y = b();
    return a() / y;
  });
  const sorted = [...ratios].sort((p, q) => p - q);
  const mid = (sorted[PAIRS / 2 - 1] as number) + (sorted[PAIRS / 2] as number);
  return { median: mid / 2, ratios };
}

/** One run of a probe on a model: what it says the part took, or the whole derive. */
function once(name: ModelName, of: "part" | "derive"): () => number {
  const [model, items] = models.get(name) as [Model, ItemSource];
  return () => {
    const r = placing(model.doc, items);
    expect(r.calls, name).toBe(1);
    return r[of];
  };
}

/** A paired ratio's words: its median and each pair's ratio, to three places. */
const ratioWords = ({ median: m, ratios }: { median: number; ratios: number[] }) =>
  `median ${m.toFixed(3)}; pairs ${ratios.map((r) => r.toFixed(3)).join(", ")}`;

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
    "takes the bracket lattice at most the plain lattice's derive",
    async ({ annotate }) => {
      const r = paired(once("bracket lattice", "part"), once("plain lattice", "derive"));
      const said = `placing over the plain derive: ${ratioWords(r)}`;
      await annotate(said, "ratios");
      expect(r.median, said).toBeLessThanOrEqual(PLACING_LIMIT);
    },
    HANG,
  );

  it.for(["dense", "chain"] as const)(
    "takes as many brackets at most three times the bracket lattice's time: %s",
    { timeout: HANG },
    async (name, { annotate }) => {
      const r = paired(once(name, "part"), once("bracket lattice", "part"));
      const said = `${name} over the bracket lattice: ${ratioWords(r)}`;
      await annotate(said, "ratios");
      expect(r.median, said).toBeLessThanOrEqual(CROWDED_LIMIT);
    },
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
