import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";
import base from "../playwright.config.ts";

// Diagnosis only (branch diag/ci-e2e): the suite's own config, with more browser flags from
// DIAG_ARGS (separated by spaces).
const extra = (process.env.DIAG_ARGS ?? "").split(" ").filter((a) => a !== "");
const launch = base.use?.launchOptions ?? {};

export default defineConfig({
  ...base,
  testDir: fileURLToPath(new URL("../tests/e2e", import.meta.url)),
  outputDir: fileURLToPath(new URL("../test-results", import.meta.url)),
  use: { ...base.use, launchOptions: { ...launch, args: [...(launch.args ?? []), ...extra] } },
});
