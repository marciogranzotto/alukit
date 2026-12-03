import type { Valued } from "./common.ts";

/**
 * Reading a valued field (design §2), apart from its schema in common.ts: this module loads
 * nothing, so code the page loads at startup can read a catalog's values without loading Zod
 * (docs/ux/integration-decisions.md, 28 and 29).
 */

/** The number of a valued field. */
export function num(x: Valued): number {
  return typeof x === "number" ? x : x.v;
}

/** True for the object form of a valued field: a plain object with a numeric `v`. */
export function isValuedObject(x: unknown): x is Exclude<Valued, number> {
  return (
    typeof x === "object" &&
    x !== null &&
    !Array.isArray(x) &&
    typeof (x as { v?: unknown }).v === "number"
  );
}
