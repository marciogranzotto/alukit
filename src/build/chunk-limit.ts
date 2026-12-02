import { stat } from "node:fs/promises";
import { join } from "node:path";
import type { Plugin } from "vite";

/** The most one JavaScript file of a build may weigh, in bytes. One of exactly this passes. */
export const CHUNK_LIMIT = 500_000;

const bytes = (n: number) => `${n.toLocaleString("en-US")} bytes`;

/**
 * Fails a build that writes a JavaScript file over `CHUNK_LIMIT`, and names each one with its size
 * (docs/ux/integration-decisions.md 30). Vite's own advice, which stays, starts at the same size
 * and counts bytes too, but it is a warning, given only for a minified build, and a warning stops
 * nothing: an entry chunk of 612,305 bytes reached main with it showing.
 *
 * It reads the files' sizes from the disk once Rolldown has written them, and after the other
 * plugins' `writeBundle` hooks that run before its own (below), so what it counts is what is
 * served: bytes, not characters, after minifying and after every step that changes a chunk late
 * (Vite writes the lists of what an `import()` preloads into the finished code).
 *
 * It is on for every build and off for the rest, with nothing to set. `apply: "build"` goes by the
 * command, not the mode, so no `--mode` turns it off; the dev server and Vitest, which never write
 * a bundle, do not have it. Nor does it ask whether a build is minified, or where its source maps
 * go, as either would be a way round it: with `--minify false` or `--sourcemap inline`, the files
 * are larger, and are held to the same limit.
 */
export function chunkLimit(): Plugin {
  return {
    name: "alukit:chunk-limit",
    apply: "build",
    enforce: "post",
    writeBundle: {
      // `post`: after every plugin's hook that has no order, and after the `post` hooks of the
      // plugins listed before this one. A `post` hook of a plugin listed after it, as Vite's own
      // build plugins are, would run after it; none of today's writes a file there
      // (docs/ux/integration-decisions.md 30). Rolldown (1.3.3) runs the hooks one at a time and
      // waits for each: its types say hooks "always work as `sequential: true`", which it keeps
      // only for Rollup's sake. So what a hook that runs before this one writes after an `await`
      // is on the disk before this reads it, as chunk-limit.test.ts measures.
      order: "post",
      async handler({ dir }, bundle) {
        if (dir === undefined) this.error("the chunk limit needs the build's output folder");
        const over: string[] = [];
        for (const file of Object.keys(bundle).sort()) {
          // A chunk by any name, and what a plugin writes as a file, as Vite does a worker.
          if (bundle[file]?.type !== "chunk" && !/\.[cm]?js$/.test(file)) continue;
          const { size } = await stat(join(dir, file));
          if (size > CHUNK_LIMIT) over.push(`  ${file}: ${bytes(size)}`);
        }
        if (over.length > 0) {
          this.error(
            `a JavaScript file may be at most ${bytes(CHUNK_LIMIT)}, and these are larger:\n` +
              `${over.join("\n")}\n` +
              "Load what they do not need at once with import(), or split them.",
          );
        }
      },
    },
  };
}
