import type { ConnectorItem } from "#catalog/schema/items.ts";

/**
 * Which fastener set each of a connector's mounts takes (design §3.4): the one keyed by the first
 * of the joint's systems that the mount keys one by. Hardware counts it (`hardware.ts`) and the view
 * draws it (`src/mesh/fastener-sets.ts`), so both take the same set. It imports types alone, so
 * code the page may load reaches no Zod through it.
 */

type Entries = NonNullable<NonNullable<ConnectorItem["mounts"]>[number]["fasteners"]>[string];

/** A reference written in catalog `home`, as a full id: `fullRef`'s rule (`src/core/items.ts`). */
export function refIn(ref: string, home: string): string {
  return ref.includes(":") ? ref : `${home}:${ref}`;
}

/**
 * Each mount's fastener set, by the first of `systems` (full ids, in order) that the mount keys one
 * by, with that key in full and as written; undefined for a mount with none of them.
 */
export function mountSets(
  item: ConnectorItem,
  home: string,
  systems: readonly string[],
): ({ system: string; key: string; entries: Entries } | undefined)[] {
  return (item.mounts ?? []).map((m) => {
    const keyed = Object.entries(m.fasteners ?? {}).map(
      ([k, v]) => [refIn(k, home), k, v] as const,
    );
    const set = systems.map((s) => keyed.find(([k]) => k === s)).find((x) => x !== undefined);
    return set ? { system: set[0], key: set[1], entries: set[2] } : undefined;
  });
}
