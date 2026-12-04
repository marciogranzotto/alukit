import { configDefaults, defineConfig } from "vitest/config";
import { chunkLimit } from "./src/build/chunk-limit.ts";
import { alukitDev } from "./src/server/dev.ts";

/** The tests that time AluKit's work against limits: `connectors-cost`, `batch-cost` and more. */
const COST = "src/**/*-cost.test.ts";

// The app is built to dist/ and served by `alukit serve` (src/server). Vite itself runs only
// while AluKit is developed (design §10): `ALUKIT_PROJECT=<dir> pnpm dev` mounts that project's
// server in it (src/server/dev.ts) and prints the address with its token; a relative <dir> is
// taken from the folder pnpm ran in.
//
// The fonts (src/ui/fonts, IBM Plex) are emitted as files, never inlined as `data:` URIs: the
// server's CSP is `default-src 'self'` with no `font-src`, and `default-src 'self'` refuses data:
// (docs/ux/plan.md D-UX-22). Vite's default would inline any asset under 4 KiB; `false` here means
// "emit a file", and `undefined` leaves the default for every other asset.
//
// The chunks (docs/ux/integration-decisions.md): three.js and camera-controls, the viewer's
// libraries, in two chunks of their own, `three-core` and `three`, which the page preloads beside
// the app's; the inspector's fields, in a chunk that loads once a frame has drawn the model; and
// the parts only some flows need (a sheet other than the cut list, project settings, the corner
// inspector, the start card's example, the schema behind did-you-mean) in chunks that load when
// the flow opens (`src/ui/lazy.tsx`, `import()`). What the page loads at startup must reach neither
// Zod nor a field: src/core/conventions.test.ts follows its imports.
//
// A build fails if one of its JavaScript files is over 500,000 bytes (`chunkLimit`). Vite's own
// advice starts at the same size, but it is only a warning, and only for a minified build: an
// entry chunk of 612,305 bytes was merged with it showing. It stays at its default (there is no
// `chunkSizeWarningLimit`). Either one means a chunk to split.
export default defineConfig({
  plugins: [
    alukitDev({ project: process.env.ALUKIT_PROJECT, cwd: process.env.INIT_CWD }),
    chunkLimit(),
  ],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2023",
    assetsInlineLimit: (file) => (file.endsWith(".woff2") ? false : undefined),
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            // three's own build is two files: three.core.js (shared with its WebGPU renderer) and
            // three.module.js (the WebGL renderer and its shader library); a chunk each.
            {
              name: "three-core",
              test: /[\\/]node_modules[\\/]three[\\/]build[\\/]three\.core\./,
              priority: 3,
            },
            {
              name: "three",
              test: /[\\/]node_modules[\\/](three|camera-controls)[\\/]/,
              priority: 2,
            },
            // Everything else the page imports statically stays in the entry's chunk. Once any
            // group is set, rolldown no longer merges the modules the entry shares with a lazy
            // chunk into the entry, and leaves them in seven small chunks of their own (measured).
            { name: "index", tags: ["$initial"], priority: 1 },
          ],
        },
      },
    },
  },
  // `pnpm test` runs two projects, one after the other. `unit` is every test file but the cost
  // tests, run in parallel. `cost` is the files that time AluKit's own work against limits
  // (`*-cost.test.ts`). It runs after `unit` (`sequence.groupOrder`: Vitest runs groups from the
  // lowest, one group at a time), one file at a time (`fileParallelism: false` sets maxWorkers to
  // 1). Their ratios compare two runs taken seconds apart, and another test file running at the
  // same time slowed one run of a pair and not the other. A merge gate measured pairs 2.5 times
  // apart, and failed. `vitest run --project cost` runs the cost tests alone.
  test: {
    environment: "node",
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["src/**/*.test.ts"],
          exclude: [...configDefaults.exclude, COST],
        },
      },
      {
        extends: true,
        test: {
          name: "cost",
          include: [COST],
          fileParallelism: false,
          sequence: { groupOrder: 1 },
        },
      },
    ],
  },
});
