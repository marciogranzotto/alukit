/**
 * What a `setConnection` that takes ends out of a butt must also set for the sides chosen for them
 * (`clearSides`), and the two readers of a written connection it needs, which the corner batches
 * (`batch.ts`) use too. A module of its own, with no imports: the end edits, which load at
 * startup, need `clearSides`, and `batch.ts` loads only with the corner inspector
 * (docs/ux/integration-decisions.md 33).
 */

type O = Record<string, unknown>;

export const isObject = (x: unknown): x is O =>
  typeof x === "object" && x !== null && !Array.isArray(x);

/** A written connection's ends. */
export function endsOf(c: O): string[] {
  return Array.isArray(c.ends) ? c.ends.filter((x): x is string => typeof x === "string") : [];
}

/**
 * What a `setConnection` that takes ends out of a butt must also set, so that the sides chosen for
 * them (`connector_sides`, bc 7) go too: null for each one's entry, or for the whole field when no
 * entry would be left. Nothing when none of them has an entry. `gone` may name ends the butt does
 * not list, such as a corner's others: those don't leave it, so an entry for one stays. Detaching
 * moves drop the same entries (`withoutSides`, commands/move.ts).
 */
export function clearSides(
  conn: unknown,
  gone: readonly string[],
): { connector_sides?: Record<string, null> | null } {
  if (!isObject(conn) || conn.type !== "butt" || !isObject(conn.connector_sides)) return {};
  const leaving = new Set(endsOf(conn).filter((e) => gone.includes(e)));
  const named = Object.keys(conn.connector_sides);
  const out = named.filter((e) => leaving.has(e));
  if (out.length === 0) return {};
  if (out.length === named.length) return { connector_sides: null };
  return { connector_sides: Object.fromEntries(out.map((e) => [e, null])) };
}
