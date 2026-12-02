import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  build,
  type ConfigEnv,
  loadConfigFromFile,
  mergeConfig,
  type Plugin,
  resolveConfig,
  type UserConfig,
} from "vite";
import { afterEach, describe, expect, it } from "vitest";
import { CHUNK_LIMIT, chunkLimit } from "./chunk-limit.ts";

const CONFIG = fileURLToPath(new URL("../../vite.config.ts", import.meta.url));

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** Builds a small app in a folder of its own, as `pnpm build` does, and measures its entry. */
const buildApp = (source: string, ...plugins: Plugin[]) =>
  buildWith(chunkLimit(), source, ...plugins);

/** `buildApp`, with the limit's plugin given. */
async function buildWith(limit: Plugin, source: string, ...plugins: Plugin[]) {
  const root = mkdtempSync(join(tmpdir(), "alukit-chunk-limit-"));
  made.push(root);
  writeFileSync(join(root, "main.js"), source);
  writeFileSync(join(root, "index.html"), '<script type="module" src="/main.js"></script>');
  await build({
    root,
    configFile: false,
    logLevel: "silent",
    // First, so that the order it runs in is its own doing, not its place in this list.
    plugins: [limit, ...plugins],
    build: { rolldownOptions: { output: { entryFileNames: "assets/[name].js" } } },
  });
  const file = readFileSync(join(root, "dist/assets/index.js"));
  return { bytes: file.byteLength, characters: file.toString().length };
}

/** A comment that brings a file of `size` bytes to `to` bytes, made of `unit` and spaces. */
function filler(size: number, to: number, unit: string): string {
  const room = to - size - "/**/".length;
  const n = Math.floor(room / Buffer.byteLength(unit));
  return `/*${unit.repeat(n)}${" ".repeat(room - n * Buffer.byteLength(unit))}*/`;
}

/** Brings the finished chunk to `to` bytes, after it is minified. */
const fill = (to: number, unit: string): Plugin => ({
  name: "fill",
  enforce: "post",
  generateBundle: {
    order: "post",
    handler(_options, bundle) {
      for (const out of Object.values(bundle)) {
        if (out.type === "chunk") out.code += filler(Buffer.byteLength(out.code), to, unit);
      }
    },
  },
});

let loaded: Promise<UserConfig> | undefined;
/** The app's own config, loaded once for every case, by the loader `vite build` uses. */
function appConfig(): Promise<UserConfig> {
  loaded ??= (async () => {
    // Vite gives the command and the mode only to a config that is a function. If this one comes
    // to ask for them, one load no longer stands for every case, and this says so.
    const asked = () => {
      throw new Error("vite.config.ts asks for the command or the mode: load it for each case");
    };
    const env = new Proxy({} as ConfigEnv, { get: asked, has: asked, ownKeys: asked });
    const file = await loadConfigFromFile(env, CONFIG, undefined, "silent");
    if (!file) throw new Error("vite.config.ts was not found");
    return file.config;
  })();
  return loaded;
}

const APP = "console.log('app');";
const tooLarge = (size: string) =>
  new RegExp(`at most 500,000 bytes[^]*assets/index\\.js: ${size} bytes`);

describe("the build's chunk limit (docs/ux/integration-decisions.md 30)", () => {
  it.each([
    ["ASCII", "x"],
    // Two bytes a character: a count of characters is half the size, and would let it through.
    ["text that is not ASCII", "é"],
  ])("lets 500,000 bytes through and stops 500,001, of %s", async (_, unit) => {
    const app = await buildApp(APP, fill(CHUNK_LIMIT, unit));
    expect(app.bytes).toBe(500_000);
    if (unit === "é") expect(app.characters).toBeLessThan(260_000);
    await expect(buildApp(APP, fill(CHUNK_LIMIT + 1, unit))).rejects.toThrow(tooLarge("500,001"));
  });

  it("counts the minified file, not its source", async () => {
    const app = await buildApp(`${APP}\n/* ${"a long comment ".repeat(50_000)} */`);
    expect(app.bytes).toBeLessThan(1_000);
  });

  it("counts what a plugin adds once the files are written", async () => {
    const late = (more: number): Plugin => ({
      name: "late",
      enforce: "post",
      writeBundle({ dir }) {
        appendFileSync(join(dir as string, "assets/index.js"), " ".repeat(more));
      },
    });
    const app = await buildApp(APP, fill(CHUNK_LIMIT - 1, "x"), late(1));
    expect(app.bytes).toBe(500_000);
    const over = buildApp(APP, fill(CHUNK_LIMIT - 1, "x"), late(2));
    await expect(over).rejects.toThrow(tooLarge("500,001"));
  });

  it("counts what a plugin writes after an await: Rolldown runs one writeBundle at a time", async () => {
    const steps: string[] = [];
    const late: Plugin = {
      name: "late, after an await",
      enforce: "post",
      async writeBundle({ dir }) {
        steps.push("the other plugin starts");
        await new Promise((done) => setTimeout(done, 20));
        appendFileSync(join(dir as string, "assets/index.js"), " ");
        steps.push("the other plugin has written");
      },
    };
    // The limit, saying when it starts to read the sizes.
    const limit = chunkLimit();
    const hook = limit.writeBundle as Extract<Plugin["writeBundle"], { handler: unknown }>;
    const said: Plugin = {
      ...limit,
      writeBundle: {
        ...hook,
        async handler(options, bundle) {
          steps.push("the limit starts");
          await hook.handler.call(this, options, bundle);
        },
      },
    };
    const over = buildWith(said, APP, fill(CHUNK_LIMIT, "x"), late);
    await expect(over).rejects.toThrow(tooLarge("500,001"));
    expect(steps).toEqual([
      "the other plugin starts",
      "the other plugin has written",
      "the limit starts",
    ]);
  });

  it("names each file that is too large, and none that is not", async () => {
    const emit: Plugin = {
      name: "emit",
      generateBundle() {
        // A file a plugin emits as it is, as Vite does a worker, is JavaScript all the same.
        for (const [fileName, size] of [
          ["worker-a.js", 500_002],
          ["worker-b.mjs", 1_234_567],
          ["worker-c.js", 500_000],
          ["picture.bin", 600_000],
        ] as const) {
          this.emitFile({ type: "asset", fileName, source: " ".repeat(size) });
        }
      },
    };
    const error = await buildApp(APP, emit).then(
      () => "",
      (e: Error) => e.message,
    );
    expect(error.match(/^ {2}\S+: [\d,]+ bytes$/gm)).toEqual([
      "  worker-a.js: 500,002 bytes",
      "  worker-b.mjs: 1,234,567 bytes",
    ]);
  });

  it.each([
    ["build", "production", true],
    ["build", "development", true],
    ["serve", "development", false],
    ["serve", "test", false],
  ] as const)("is in the app's own config for `%s` in %s mode: %s", async (command, mode, on) => {
    // What `resolveConfig` does with the file it loads: the command and the mode choose the plugins
    // after this merge. The parts it writes to are made anew for each case.
    const fresh = { build: {}, worker: {}, optimizeDeps: {} };
    const inline = mergeConfig(await appConfig(), { ...fresh, configFile: false });
    const config = await resolveConfig({ ...inline, logLevel: "silent" }, command, mode);
    const names = config.plugins.map((p) => p.name);
    expect(names.filter((n) => n === chunkLimit().name)).toHaveLength(on ? 1 : 0);
    // The other way round for the dev server's own plugin: the config read is the app's.
    expect(names.includes("alukit:project-server")).toBe(!on);
    // Vite's own warning stays as it comes.
    expect(config.build.chunkSizeWarningLimit).toBe(500);
  });
});
