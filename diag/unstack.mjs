// Diagnosis only (branch diag/ci-e2e): puts the viewport's stacking rules back as they were before
// 5cbe395 and leaves its layout alone. Each replacement must match exactly once.
import { readFileSync, writeFileSync } from "node:fs";

const path = "src/ui/styles/viewport.css";
let css = readFileSync(path, "utf8");
const swap = (from, to) => {
  if (css.split(from).length !== 2) throw new Error(`expected one match of: ${from}`);
  css = css.replace(from, to);
};
swap(
  ".viewport-top {\n  position: absolute;\n",
  ".viewport-top {\n  position: absolute;\n  z-index: 3;\n",
);
swap(".tool-rail {\n  position: relative;\n  z-index: 3;\n", ".tool-rail {\n");
swap(".toolbar {\n  position: relative;\n  z-index: 3;\n", ".toolbar {\n");
swap(".message-lane {\n  position: relative;\n  z-index: 13;\n", ".message-lane {\n");
writeFileSync(path, css);
console.log("stacking rules put back");
