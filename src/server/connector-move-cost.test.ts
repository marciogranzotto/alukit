import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { beforeAll, describe, expect, it } from "vitest";
import {
  type Catalogs,
  MODELS,
  type Model,
  type ModelName,
  openCatalogs,
  sizeOf,
} from "#core/derive/connector-models.ts";
import { type Counting, countingDerive } from "#core/derive/connector-probes.ts";
import { DOCUMENT } from "#core/project/open.ts";
import { scratchFixtures } from "#core/testing.ts";
import { type RunningServer, startServer } from "./server.ts";

/**
 * A Move of models with brackets, at the server (the butt connectors plan, §6): its preview (a dry
 * run) and its step. The limit is the plan's, and `move.spec`'s for the lattice without brackets:
 * **500 ms for each answer**, from the request to the end of its answer. It's never raised.
 *
 * Each is timed only with `ALUKIT_TIMES=1`, on an idle machine, after the same model has been
 * checked: what it is made of, and what it makes the overlap test do, before a Move, after it, and
 * after one back. The requests here come from this process, not from a browser: `move.spec` does
 * that. The frame with 12-point rings isn't here, because no catalog has such a bar.
 */

const IDLE = process.env.ALUKIT_TIMES === "1";
/** Stops a test that hangs. It's no limit on what anything costs. */
const HANG = 120_000;
const LIMIT_MS = 500;

const all = (model: Model) => Object.keys(model.doc.bars as object);
/** What each Move moves: in the lattice its second frame, as `move.spec` does, or everything. */
const CASES: [ModelName, (model: Model) => string[]][] = [
  ["bracket lattice", () => Array.from({ length: 12 }, (_, i) => `b${i + 13}`)],
  ["frame, 724-point rings", all],
  ["duct, 12-point rings", all],
  ["duct, 724-point rings", all],
];

let catalogs: Catalogs;
let counting: Counting;
beforeAll(async () => {
  catalogs = await openCatalogs();
  counting = await countingDerive();
}, HANG);

/** The model in a project of its own, served while `run` runs. */
async function served<T>(
  name: ModelName,
  run: (r: RunningServer, model: Model) => Promise<T>,
): Promise<T> {
  const [model] = MODELS[name](catalogs);
  const root = await scratchFixtures();
  const dist = await mkdtemp(join(tmpdir(), "alukit dist-"));
  try {
    const dir = join(root, "golden-gen", "moved");
    await mkdir(dir);
    await writeFile(join(dir, DOCUMENT), `${JSON.stringify(model.doc)}\n`);
    await writeFile(join(dist, "index.html"), "<p>hi</p>");
    const r = await startServer({ dir, distDir: dist, host: { watch: false } });
    try {
      return await run(r, model);
    } finally {
      await r.close();
    }
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(dist, { recursive: true, force: true });
  }
}

/** Moves the bars by `dz`, or previews that, and reads the whole answer. */
async function move(r: RunningServer, ids: string[], dz: number, dryRun: boolean) {
  const res = await fetch(new URL("api/commands", r.url), {
    method: "POST",
    headers: { authorization: `Bearer ${r.token}`, "content-type": "application/json" },
    body: JSON.stringify({
      commands: [{ cmd: "transform", args: { ids, by: [0, 0, dz] } }],
      source: "ui",
      dryRun,
    }),
  });
  return { status: res.status, text: await res.text() };
}

/** Moves the model and back, and checks it each time. It times nothing. */
async function checked(name: ModelName, idsOf: (model: Model) => string[]): Promise<void> {
  await served(name, async (r, model) => {
    const ids = idsOf(model);
    const check = (rev: number) => {
      const { state, items, derived } = r.host.snapshot();
      expect(r.host.rev).toBe(rev);
      expect(sizeOf(derived)).toEqual(model.size);
      const { overlaps } = counting.count(() => counting.derive(state.doc, items));
      expect(overlaps).toEqual(model.overlaps);
    };
    const heights = () => {
      const bars = r.host.snapshot().derived.bars;
      return ids.map((id) => bars.get(id)?.placed.A[2]);
    };
    const start = heights();
    check(0);
    for (const [i, dz] of [300, -300].entries()) {
      const preview = await move(r, ids, dz, true);
      expect(preview.status, preview.text).toBe(200);
      check(i);
      const step = await move(r, ids, dz, false);
      expect(step.status, step.text).toBe(200);
      check(i + 1);
      const up = i === 0 ? 300 : 0;
      expect(heights()).toEqual(start.map((z) => (z as number) + up));
    }
  });
}

describe("a Move of a model with brackets (bc, §6)", () => {
  it.each(CASES)(
    "leaves the model as it was worked out by hand: %s",
    async (name, idsOf) => {
      await checked(name, idsOf);
    },
    HANG,
  );
});

describe.runIf(IDLE)("a Move of a model with brackets, on an idle machine (bc, §6)", () => {
  it.each(CASES)(
    "has its preview and its step answered within 500 ms each: %s",
    async (name, idsOf) => {
      await checked(name, idsOf);
      const answers = await served(name, async (r, model) => {
        const ids = idsOf(model);
        const out: { what: string; ms: number; status: number }[] = [];
        for (const dz of [300, -300, 300, -300, 300]) {
          for (const dryRun of [true, false]) {
            const from = performance.now();
            const { status } = await move(r, ids, dz, dryRun);
            const ms = performance.now() - from;
            out.push({ what: dryRun ? "preview" : "step", ms, status });
          }
        }
        return out;
      });
      const said = answers.map((a) => `${a.what} ${a.ms.toFixed(1)} ms`).join(", ");
      console.info(`${name}: ${said}`);
      for (const a of answers) {
        expect(a.status).toBe(200);
        expect(a.ms, `${a.what} ${a.ms.toFixed(1)} ms; all: ${said}`).toBeLessThan(LIMIT_MS);
      }
    },
    HANG,
  );
});
