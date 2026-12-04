/**
 * Which places a butt's corner brackets take, where several could (bc 5;
 * docs/notes/butt-connectors-3d-plan.md §2.4, as changed in its build).
 *
 * This is the rule alone. It knows places by number, which pairs of them meet, and which reach
 * into a member; `connectors.ts` finds all of that from the joints. A place is certain only if
 * nothing here had to be guessed to make it so:
 *
 * 1. **Choices.** Chosen places that meet each other are conflicting: none is drawn, and each
 *    uses up one of its group's brackets. It still keeps its place from any guess. The others are
 *    facts.
 * 2. **Linked sets.** Groups whose places meet, directly or through other groups, are one set.
 * 3. **Rounds.** A group is forced when it has free places, no more than the brackets it still
 *    needs, and no two places among those and its own conflicting choices meet. Those choices
 *    count too, or saving choices that meet could make another place certain. A forced group's
 *    free places are new. A new place that meets another group's new, held, clashed or conflicting
 *    place clashes. Otherwise it is held if it reaches into a member, and settled if not.
 * 4. **The full pass** lets settled and held places remove the places they meet, only to find the
 *    sets that can't all fit: a conflicting choice, a clash, or a group left with room for fewer
 *    brackets than it has on its own. Such a set is contradictory.
 * 5. **The results** let only settled places remove others. A contradictory set keeps round 1
 *    alone, which uses each group's own places and the facts, so it can't depend on which round
 *    got somewhere first.
 * 6. **Picks** fill what is left, as guesses: they settle nothing. None is at a place that meets a
 *    choice, so every guess can be chosen.
 *
 * Conflicting choices matter in the rounds too: they can stop their own group from being forced,
 * or make another group's new place clash. They must never make a place certain.
 *
 * It doesn't search every arrangement of a set, so a set that can't all fit may not be found to
 * be contradictory. The aim is that, in a set that can all fit, every `fit` place is in every full
 * arrangement. The tests check this on generated layouts, in sets with no conflicting choice, and
 * don't prove it.
 */

/** One connection's own brackets at one butting end: how many, and where they could stand. */
export interface PlaceGroup {
  qty: number;
  /** Its places, by number, in place order. No place is in two groups. */
  places: readonly number[];
  /** Its valid chosen places, no more than `qty`. */
  chosen: readonly number[];
}

/**
 * What becomes of a place. Drawn: `chosen`, `fit` (settled: the only one left), `held` (the only
 * one left, but it reaches into a member), and the guesses `sides` and `conflict`. Not drawn:
 * `conflicting` (a choice that meets another), `clashed`, `gone` (a settled place is in the way)
 * and `free`.
 */
export type PlaceState =
  | "free"
  | "gone"
  | "chosen"
  | "conflicting"
  | "fit"
  | "held"
  | "clashed"
  | "sides"
  | "conflict";

/** A group's brackets with no place, besides its conflicting choices. */
export interface Missing {
  n: number;
  reason: "clash" | "no-side";
  /**
   * For `clash`: each of its own places another group's took, and the places that took it. Those
   * may be conflicting choices, which keep a place without being drawn.
   */
  because: ReadonlyMap<number, readonly number[]>;
}

export interface Choice {
  /** By place number. */
  state: readonly PlaceState[];
  /** By group, when it has any. */
  missing: readonly (Missing | undefined)[];
  /** By group: whether its linked set is contradictory. */
  contradictory: readonly boolean[];
  /**
   * By group, in place order: the places that meet no other group's choice or settled place. Each
   * can be saved as the group's only choice, and every chosen, held or picked place is one.
   */
  choices: readonly (readonly number[])[];
  /**
   * Places that clashed after the first round of the results. There are none if the rule is right
   * (a test holds it), and one would be left undrawn: derive never throws.
   */
  late: readonly number[];
}

/** The most of some places that can stand together: no two of them meet. Exact. */
export class Together {
  readonly #meets: readonly (readonly number[])[];
  /** Each place's `meets` as a set, made when first asked for. */
  readonly #near: (ReadonlySet<number> | undefined)[] = [];

  constructor(meets: readonly (readonly number[])[]) {
    this.#meets = meets;
  }

  /** Whether two places meet. */
  meet(p: number, q: number): boolean {
    let near = this.#near[p];
    if (!near) {
      near = new Set(this.#meets[p]);
      this.#near[p] = near;
    }
    return near.has(q);
  }

  /** Whether no two of some places meet. */
  apart(places: readonly number[]): boolean {
    return places.every((p, i) => places.slice(0, i).every((q) => !this.meet(p, q)));
  }

  /** The most of some places that can stand together, counting no further than `cap`. */
  most(places: Iterable<number>, cap: number): number {
    const all = [...places];
    // Often the first ones that fit are enough. If not, they say nothing about the most.
    return this.inOrder(all, cap).length >= cap ? Math.max(0, cap) : this.#most(new Set(all), cap);
  }

  /** The first places, in order, that meet none before them, up to `cap`. */
  inOrder(places: readonly number[], cap: number): number[] {
    const taken: number[] = [];
    for (const p of places) {
      if (taken.length >= cap) break;
      if (taken.every((q) => !this.meet(p, q))) taken.push(p);
    }
    return taken;
  }

  /**
   * Takes every place whose neighbours all meet each other: at most one of them all can stand, and
   * this one leaves the most room, so some largest arrangement has it. One bracket's places along
   * one side of a bar are equal intervals, which always have such a place, so this finds them all.
   * Only what is left, such as a ring around a bar's four sides, needs both answers tried.
   */
  #most(left: Set<number>, cap: number): number {
    let n = 0;
    const look = [...left];
    for (let p = look.pop(); p !== undefined && n < cap; p = look.pop()) {
      if (!left.has(p)) continue;
      const near = this.#left(p, left);
      if (!near.every((q, i) => near.slice(0, i).every((r) => this.meet(q, r)))) continue;
      n++;
      left.delete(p);
      for (const q of near) left.delete(q);
      for (const q of near) look.push(...this.#left(q, left));
    }
    for (const part of this.#parts(left)) {
      if (n >= cap) break;
      n += this.#branch(part, cap - n);
    }
    return Math.min(n, Math.max(0, cap));
  }

  /** A linked part where no place is safe to take: tries it with and without its busiest one. */
  #branch(part: ReadonlySet<number>, cap: number): number {
    let busiest = -1;
    let most = -1;
    for (const p of part) {
      const n = this.#left(p, part).length;
      if (n > most) [busiest, most] = [p, n];
    }
    const without = new Set(part);
    without.delete(busiest);
    const beside = new Set(without);
    for (const q of this.#meets[busiest] ?? []) beside.delete(q);
    const taken = 1 + this.#most(beside, cap - 1);
    return taken >= cap ? cap : Math.max(taken, this.#most(without, cap));
  }

  #left(p: number, left: ReadonlySet<number>): number[] {
    return (this.#meets[p] ?? []).filter((q) => left.has(q));
  }

  /** The parts of what is left that no meeting links. */
  #parts(left: ReadonlySet<number>): Set<number>[] {
    const seen = new Set<number>();
    const parts: Set<number>[] = [];
    for (const start of left) {
      if (seen.has(start)) continue;
      seen.add(start);
      const part = new Set([start]);
      // A set's loop also visits what is added to it.
      for (const p of part) {
        for (const q of this.#left(p, left)) {
          if (seen.has(q)) continue;
          seen.add(q);
          part.add(q);
        }
      }
      parts.push(part);
    }
    return parts;
  }
}

/**
 * Chooses each group's places. `meets` gives, for each place, every other place it meets, in its
 * own group or another, both ways round. The groups are in the order they pick in.
 */
export function choosePlaces(
  groups: readonly PlaceGroup[],
  meets: readonly (readonly number[])[],
  reaches: readonly boolean[],
): Choice {
  const together = new Together(meets);
  const owner: number[] = [];
  groups.forEach((g, i) => {
    for (const p of g.places) owner[p] = i;
  });
  const near = (p: number) => meets[p] ?? [];

  // 1. Choices.
  const start: PlaceState[] = meets.map(() => "free");
  for (const g of groups) for (const p of g.chosen) start[p] = "chosen";
  const chosen = groups.flatMap((g) => g.chosen);
  for (const p of chosen.filter((p) => near(p).some((q) => start[q] !== "free"))) {
    start[p] = "conflicting";
  }
  for (const p of chosen) {
    if (start[p] !== "chosen") continue;
    for (const q of near(p)) if (start[q] === "free") start[q] = "gone";
  }

  const sets = linkedSets(groups.length, owner, meets);
  const setOf = (g: number) => sets[g] as number;

  /** A group's places in any of some states. */
  const own = (state: readonly PlaceState[], g: number, ...are: PlaceState[]) => {
    const out: number[] = [];
    for (const p of (groups[g] as PlaceGroup).places) {
      if (are.includes(state[p] as PlaceState)) out.push(p);
    }
    return out;
  };
  /** How many of a group's brackets have no place yet: a conflicting choice has used one up. */
  const need = (state: readonly PlaceState[], g: number) => {
    let n = (groups[g] as PlaceGroup).qty;
    for (const p of (groups[g] as PlaceGroup).places) if (keeps(state[p])) n--;
    return n;
  };

  // 3. Rounds. A group can only become forced when its own free places change, so each round
  // looks only at the groups whose places the last one removed.
  const rounds = (heldRemoves: boolean, onlyFirst: (g: number) => boolean) => {
    const state = [...start];
    const late: number[] = [];
    let look: Iterable<number> = groups.keys();
    for (let first = true; ; first = false) {
      const fresh = new Set<number>();
      for (const g of look) {
        if (!first && onlyFirst(g)) continue;
        const free = own(state, g, "free");
        if (free.length === 0 || free.length > need(state, g)) continue;
        if (!together.apart([...free, ...own(state, g, "conflicting")])) continue;
        for (const p of free) fresh.add(p);
      }
      if (fresh.size === 0) return { state, late };
      const clashes = [...fresh].filter((p) =>
        near(p).some(
          (q) =>
            owner[q] !== owner[p] &&
            (fresh.has(q) ||
              state[q] === "held" ||
              state[q] === "clashed" ||
              state[q] === "conflicting"),
        ),
      );
      for (const p of fresh) state[p] = reaches[p] ? "held" : "fit";
      for (const p of clashes) state[p] = "clashed";
      if (!first) late.push(...clashes);
      const touched = new Set<number>();
      for (const p of fresh) {
        if (state[p] !== "fit" && !(heldRemoves && state[p] === "held")) continue;
        for (const q of near(p)) {
          if (state[q] !== "free") continue;
          state[q] = "gone";
          touched.add(owner[q] as number);
        }
      }
      look = touched;
    }
  };

  // 4. The full pass. Only a group that lost a place can have room for fewer brackets.
  const full = rounds(true, () => false).state;
  const wrong = new Set<number>();
  groups.forEach((g, i) => {
    if (wrong.has(setOf(i))) return;
    if (own(full, i, "conflicting", "clashed").length > 0) {
      wrong.add(setOf(i));
      return;
    }
    const base = own(start, i, "free");
    if (base.every((p) => full[p] !== "gone")) return;
    const facts = own(start, i, "chosen").length;
    const standing = own(full, i, "chosen", "fit", "held").length;
    const alone = facts + together.most(base, g.qty - facts);
    const left = standing + together.most(own(full, i, "free"), g.qty - standing);
    if (left < alone) wrong.add(setOf(i));
  });
  const contradictory = groups.map((_, i) => wrong.has(setOf(i)));

  // 5. The results.
  const { state, late } = rounds(false, (g) => contradictory[g] as boolean);

  // 6. Picks. A place is free here until it is picked, so what each group had is kept. A place
  // that meets a conflicting choice isn't open to a guess.
  const drawn = (p: number) =>
    ["chosen", "fit", "held", "sides", "conflict"].includes(state[p] as string);
  const had = groups.map((_, g) => ({ free: own(state, g, "free"), need: need(state, g) }));
  const picked = groups.map((_, g) => {
    const { free, need: n } = had[g] as { free: number[]; need: number };
    if (n <= 0) return [];
    const open = free.filter((p) => !near(p).some((q) => state[q] === "conflicting"));
    const only = contradictory[g] && open.length <= n && together.apart(open);
    const usable = open.filter((p) => !near(p).some(drawn));
    const order = [...usable.filter((p) => !reaches[p]), ...usable.filter((p) => reaches[p])];
    const picks = pick(together, order, n);
    for (const p of picks) state[p] = only ? "conflict" : "sides";
    return picks;
  });

  // Why each bracket left over has no place, once every guess is made.
  const missing = groups.map((_, g): Missing | undefined => {
    const { free, need: n } = had[g] as { free: number[]; need: number };
    const picks = (picked[g] as number[]).length;
    if (n <= picks) return undefined;
    const because = new Map<number, readonly number[]>();
    const others = (p: number, ...are: PlaceState[]) =>
      near(p).filter((q) => owner[q] !== g && are.includes(state[q] as PlaceState));
    const clashed = own(state, g, "clashed");
    for (const p of clashed) because.set(p, others(p, "clashed", "conflicting", "held"));
    // Its room without the other groups' guesses and conflicting choices, beside its own choices
    // and certain places; and which of those are in the way of using more of it. A place is in a
    // larger arrangement when enough others stand beside it, so no arrangement has to be chosen,
    // and the places' order can't change which are named.
    const room = free.filter((p) => !near(p).some((q) => owner[q] === g && keeps(state[q])));
    const larger = together.most(room, n) > picks;
    if (larger) {
      for (const p of room) {
        const inWay = others(p, "held", "sides", "conflict", "conflicting");
        if (inWay.length === 0) continue;
        const beside = room.filter((q) => q !== p && !together.meet(p, q));
        if (together.most(beside, picks) >= picks) because.set(p, inWay);
      }
    }
    return { n: n - picks, reason: clashed.length > 0 || larger ? "clash" : "no-side", because };
  });

  const blocks = (q: number) =>
    state[q] === "chosen" || state[q] === "conflicting" || state[q] === "fit";
  const choices = groups.map((g, i) =>
    g.places.filter((p) => !near(p).some((q) => owner[q] !== i && blocks(q))),
  );
  return { state, missing, contradictory, choices, late };
}

/** A group's own places that are taken whatever it picks: a conflicting choice keeps its own. */
const keeps = (s: PlaceState | undefined) =>
  s === "chosen" || s === "conflicting" || s === "fit" || s === "held";

/**
 * The first places in order that still leave room for the most that can stand, up to `n`. Taking
 * each that fits is the same thing whenever it reaches that number, so only if it doesn't is
 * each place checked.
 */
function pick(together: Together, order: readonly number[], n: number): number[] {
  const simple = together.inOrder(order, n);
  const most = simple.length >= n ? n : together.most(order, n);
  if (simple.length >= most) return simple;
  const picks: number[] = [];
  let rest: readonly number[] = order;
  for (const p of order) {
    if (picks.length >= most) break;
    if (!rest.includes(p)) continue;
    const beside = rest.filter((q) => q !== p && !together.meet(p, q));
    const wanted = most - picks.length - 1;
    if (together.most(beside, wanted) < wanted) continue;
    picks.push(p);
    rest = beside;
  }
  return picks;
}

/** Each group's linked set, as one number per set: groups joined by any two places that meet. */
function linkedSets(
  count: number,
  owner: readonly number[],
  meets: readonly (readonly number[])[],
): number[] {
  const parent = Array.from({ length: count }, (_, g) => g);
  const root = (g: number): number => {
    let r = g;
    while (parent[r] !== r) r = parent[r] as number;
    // Points every group on the way straight at the root, so long chains stay quick.
    for (let x = g; x !== r; ) {
      const next = parent[x] as number;
      parent[x] = r;
      x = next;
    }
    return r;
  };
  meets.forEach((near, p) => {
    for (const q of near) {
      const a = root(owner[p] as number);
      const b = root(owner[q] as number);
      if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
    }
  });
  return parent.map((_, g) => root(g));
}
