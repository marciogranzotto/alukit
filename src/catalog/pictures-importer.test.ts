import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Runs the photo importer's own tests (importers/forseti/tests/test_pictures.py: matching,
 * robots.txt, the checks on what is downloaded, resuming) with the rest of the suite. They need
 * only Python 3.11's standard library and reach no network. Without one, the test is skipped on a
 * computer and fails in CI, where it would otherwise pass by not running.
 */

const SUITE = fileURLToPath(
  new URL("../../importers/forseti/tests/test_pictures.py", import.meta.url),
);
const python = process.env.FORSETI_PYTHON ?? "python3";
const has = spawnSync(python, ["-I", "-c", "import sys; sys.exit(sys.version_info < (3, 11))"]);
const able = has.error === undefined && has.status === 0;

describe("the photo importer (importers/forseti)", () => {
  it.skipIf(!able && !process.env.CI)("passes its own tests, and runs them", () => {
    expect(able, `${python} is missing, or older than 3.11`).toBe(true);
    const r = spawnSync(python, ["-I", SUITE], { encoding: "utf8", timeout: 60_000 });
    const text = `${r.stdout}${r.stderr}`;
    expect(r.status, text).toBe(0);
    // Not a run that found no tests.
    expect(Number(/^Ran (\d+) tests? in /m.exec(text)?.[1]), text).toBeGreaterThanOrEqual(45);
  });
});
