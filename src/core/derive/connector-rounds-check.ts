/**
 * Checks of the rule that chooses brackets' places (`connector-rounds.ts`, bc 5), for its tests.
 * It shares nothing with that file: `byTheRule` is the rule as it is written, with no index, no
 * worklist and no care for speed, and `check` holds any version of it to what it promises by
 * trying every arrangement of the places. A layout is abstract: which places each group has, which
 * pairs of them meet, and which reach a member.
 */

export interface LayoutGroup {
  id: string;
  qty: number;
  /** In place order. */
  places: readonly string[];
  /** Its valid chosen places, no more than `qty`. */
  chosen: readonly string[];
}

export interface Layout {
  /** In the order they pick in: by connection id, then the end's place in `ends`. */
  groups: readonly LayoutGroup[];
  /** Both ways round, as `p q` and `q p`. */
  meets: ReadonlySet<string>;
  reaches: ReadonlySet<string>;
}

export interface GroupOutcome {
  /** Its chosen places that meet no other chosen one, and those that do. */
  facts: string[];
  conflicting: string[];
  /** Its places settled as the only ones left, and those held for their clearance. */
  fit: string[];
  held: string[];
  clashed: string[];
  picks: { place: string; why: "sides" | "conflict" }[];
  /** Its brackets with no place, besides its conflicting choices, and why. */
  missing: number;
  reason?: "clash" | "no-side";
  /** For `clash`: the other groups' places that cause it, sorted. */
  because?: string[];
  /** Its linked set can't all fit. */
  contradictory: boolean;
  /** Its places that can be saved as its only choice, in place order. */
  choices: string[];
}

export interface Outcome {
  groups: Map<string, GroupOutcome>;
  /** Places that clashed after the first round of the results: never any. */
  late: string[];
}

const pair = (p: string, q: string) => `${p} ${q}`;

/** Whether no two of some places meet. */
function apart(l: Layout, places: readonly string[]): boolean {
  return places.every((p, i) => places.slice(i + 1).every((q) => !l.meets.has(pair(p, q))));
}

/** Every subset of a list. */
function* subsets(xs: readonly string[]): Generator<string[]> {
  for (let bits = 0; bits < 2 ** xs.length; bits++) {
    yield xs.filter((_, i) => Math.floor(bits / 2 ** i) % 2 === 1);
  }
}

/** The most of some places that can stand together, by trying every subset. */
export function mostByTrying(l: Layout, places: readonly string[]): number {
  let best = 0;
  for (const s of subsets(places)) if (s.length > best && apart(l, s)) best = s.length;
  return best;
}

/** The sets of groups linked by places that meet, as each group's set number. */
function linkedSets(l: Layout): Map<string, number> {
  const set = new Map(l.groups.map((g, i) => [g.id, i]));
  for (let changed = true; changed; ) {
    changed = false;
    for (const g of l.groups) {
      for (const h of l.groups) {
        if (set.get(g.id) === set.get(h.id)) continue;
        if (!g.places.some((p) => h.places.some((q) => l.meets.has(pair(p, q))))) continue;
        const least = Math.min(set.get(g.id) as number, set.get(h.id) as number);
        set.set(g.id, least);
        set.set(h.id, least);
        changed = true;
      }
    }
  }
  return set;
}

/** The rule, as it is written. */
export function byTheRule(l: Layout): Outcome {
  const meet = (p: string, q: string) => l.meets.has(pair(p, q));
  const owner = new Map(l.groups.flatMap((g) => g.places.map((p) => [p, g.id] as const)));
  const other = (p: string, q: string) => owner.get(p) !== owner.get(q);

  // 1. Choices.
  const chosen = l.groups.flatMap((g) => g.chosen);
  const conflicting = chosen.filter((p) => chosen.some((q) => meet(p, q)));
  const facts = chosen.filter((p) => !conflicting.includes(p));
  const base = (g: LayoutGroup) =>
    g.places.filter((p) => !chosen.includes(p) && !facts.some((f) => meet(p, f)));
  const own = (g: LayoutGroup, places: Iterable<string>) =>
    [...places].filter((p) => owner.get(p) === g.id);

  // 2. Linked sets.
  const sets = linkedSets(l);
  const setOf = (g: LayoutGroup) => sets.get(g.id) as number;

  // 3. Rounds.
  const run = (heldRemoves: boolean, rounds: (g: LayoutGroup) => number) => {
    const settled = new Set(facts);
    const held = new Set<string>();
    const clashed = new Set<string>();
    const late: string[] = [];
    const free = (g: LayoutGroup) => {
      const removers = [...settled, ...(heldRemoves ? held : [])];
      return base(g).filter(
        (p) =>
          !settled.has(p) && !held.has(p) && !clashed.has(p) && !removers.some((r) => meet(p, r)),
      );
    };
    const need = (g: LayoutGroup) =>
      g.qty - own(g, conflicting).length - own(g, settled).length - own(g, held).length;
    for (let round = 1; ; round++) {
      const fresh = l.groups.flatMap((g) => {
        const f = free(g);
        const forced =
          round <= rounds(g) &&
          need(g) > 0 &&
          f.length <= need(g) &&
          apart(l, [...f, ...own(g, conflicting)]);
        return forced ? f : [];
      });
      if (fresh.length === 0) break;
      const against = [...fresh, ...held, ...clashed, ...conflicting];
      const bad = fresh.filter((p) => against.some((q) => other(p, q) && meet(p, q)));
      for (const p of fresh) {
        if (bad.includes(p)) {
          clashed.add(p);
          if (round > 1) late.push(p);
        } else if (l.reaches.has(p)) held.add(p);
        else settled.add(p);
      }
    }
    return { settled, held, clashed, late, free, need };
  };

  // 4. The full pass, only to find contradictions.
  const full = run(true, () => Number.POSITIVE_INFINITY);
  const contradictory = new Set<number>();
  for (const g of l.groups) {
    if (own(g, conflicting).length > 0 || own(g, full.clashed).length > 0) {
      contradictory.add(setOf(g));
      continue;
    }
    const standing = own(g, full.settled).length + own(g, full.held).length;
    const left = Math.min(g.qty, standing + mostByTrying(l, full.free(g)));
    const alone = Math.min(g.qty, own(g, facts).length + mostByTrying(l, base(g)));
    if (left < alone) contradictory.add(setOf(g));
  }

  // 5. Results.
  const final = run(false, (g) => (contradictory.has(setOf(g)) ? 1 : Number.POSITIVE_INFINITY));

  // 6. Picks, group by group: the first places in order, clear ones first, that still leave room
  // for the most brackets the group can stand.
  // A conflicting choice isn't drawn, but it keeps its place: no place that meets one is open.
  const picked = new Map<string, string[]>();
  const drawn = [...final.settled, ...final.held];
  const open = (g: LayoutGroup) =>
    final.free(g).filter((p) => !conflicting.some((q) => meet(p, q)));
  for (const g of l.groups) {
    const free = open(g);
    const order = [
      ...free.filter((p) => !l.reaches.has(p)),
      ...free.filter((p) => l.reaches.has(p)),
    ];
    const usable = order.filter((p) => !drawn.some((q) => meet(p, q)));
    const most = Math.min(Math.max(0, final.need(g)), mostByTrying(l, usable));
    const picks: string[] = [];
    for (const p of usable) {
      if (picks.length === most || picks.some((q) => meet(p, q))) continue;
      const taken = [...picks, p];
      const rest = usable.filter((q) => !taken.some((r) => r === q || meet(q, r)));
      if (taken.length + mostByTrying(l, rest) >= most) picks.push(p);
    }
    picked.set(g.id, picks);
    drawn.push(...picks);
  }

  // The reason for each bracket left, after every pick. Its own group's conflicting choices keep
  // their places. Another group's are what it could have stood but for, as guesses are.
  const guesses = [...final.held, ...[...picked.values()].flat(), ...conflicting];
  const out: Outcome = { groups: new Map(), late: final.late };
  for (const g of l.groups) {
    const free = final.free(g);
    const need = final.need(g);
    const picks = picked.get(g.id) as string[];
    const wrong = contradictory.has(setOf(g));
    const only = open(g);
    const why = wrong && only.length <= need && apart(l, only) ? "conflict" : "sides";
    const missing = need - picks.length;
    const clashed = own(g, final.clashed);
    const standing = [...own(g, final.settled), ...own(g, final.held), ...own(g, conflicting)];
    const room = free.filter((p) => !standing.some((q) => meet(p, q)));
    const larger = Math.min(need, mostByTrying(l, room)) > picks.length;
    const because = new Set<string>();
    for (const p of clashed) {
      for (const q of [...final.clashed, ...conflicting]) {
        if (other(p, q) && meet(p, q)) because.add(q);
      }
    }
    if (larger) {
      for (const s of subsets(room)) {
        if (s.length !== picks.length + 1 || !apart(l, s)) continue;
        for (const q of guesses) if (s.some((p) => other(p, q) && meet(p, q))) because.add(q);
      }
    }
    out.groups.set(g.id, {
      facts: own(g, facts),
      conflicting: own(g, conflicting),
      fit: own(g, final.settled).filter((p) => !facts.includes(p)),
      held: own(g, final.held),
      clashed,
      picks: picks.map((place) => ({ place, why })),
      missing,
      ...(missing > 0
        ? clashed.length > 0 || larger
          ? { reason: "clash" as const, because: [...because].sort() }
          : { reason: "no-side" as const }
        : {}),
      contradictory: wrong,
      choices: g.places.filter(
        (p) => ![...chosen, ...final.settled].some((q) => other(p, q) && meet(p, q)),
      ),
    });
  }
  return out;
}

/** What is certain in an outcome, in an order that depends on no id: places, and contradictions. */
export function certain(o: Outcome): string {
  const all = [...o.groups.values()];
  const list = (f: (g: GroupOutcome) => string[]) => all.flatMap(f).sort().join(" ");
  return [
    `facts ${list((g) => g.facts)}`,
    `conflicting ${list((g) => g.conflicting)}`,
    `fit ${list((g) => g.fit)}`,
    `held ${list((g) => g.held)}`,
    `clashed ${list((g) => g.clashed)}`,
    `contradictory ${list((g) => (g.contradictory ? [...g.facts, ...g.fit, ...g.held] : []))}`,
  ].join("; ");
}

/**
 * Every full arrangement of one linked set: each group's `qty` places, its facts among them, and
 * no two that meet. Stops when `visit` returns false.
 */
function arrangements(
  l: Layout,
  groups: readonly LayoutGroup[],
  facts: (g: LayoutGroup) => readonly string[],
  visit: (places: ReadonlySet<string>) => boolean,
): void {
  const go = (i: number, taken: string[]): boolean => {
    const g = groups[i];
    if (!g) return visit(new Set(taken));
    for (const s of subsets(g.places)) {
      if (s.length !== g.qty || facts(g).some((f) => !s.includes(f))) continue;
      const next = [...taken, ...s];
      if (apart(l, next) && !go(i + 1, next)) return false;
    }
    return true;
  };
  go(0, []);
}

/** The layout without some of its chosen places, or with no place that reaches a member. */
const without = (l: Layout, drop: readonly string[]): Layout => ({
  ...l,
  groups: l.groups.map((g) => ({ ...g, chosen: g.chosen.filter((p) => !drop.includes(p)) })),
});

/**
 * Everything wrong with what `solve` makes of a layout, by the rule's promises:
 *
 * 1. no two drawn places meet;
 * 2. no `fit` place meets another group's clashed place, or its conflicting choice;
 * 3. conflicting choices never add a `fit` place;
 * 4. `reaches` never adds a `fit` place;
 * 5. the order the groups pick in changes nothing certain;
 * 6. nothing clashes after the first round of the results;
 * 7. when a set's groups can all be full, every `fit` place is in each arrangement that fills them;
 * 8. and the set is not called contradictory;
 * 9. a `no-side` is certain while its end's saved sides stay as they are: no group with one could
 *    stand more of its brackets beside its own choices, conflicting ones included, and what is
 *    certain of the others. It says nothing of what another choice at that end would leave;
 * 10. and a `clash` is not: a group with one, none of whose places clashed, could stand more but
 *     for the others' held and picked places and conflicting choices, beside its own choices. Its
 *     conflicting choices are apart from this: they are `clash` themselves, and don't make its
 *     other brackets so. A `clash` names what causes it;
 * 11. no guess (a held or picked place) meets a saved side, of its own group or another;
 * 12. each place drawn as chosen, held or picked is one of its group's choices;
 * 13. each of a group's choices can be saved as its only one, and is then drawn as chosen;
 * 14. and a place is one unless it meets another group's saved side or settled place.
 */
export function check(l: Layout, solve: (l: Layout) => Outcome): string[] {
  const out: string[] = [];
  const o = solve(l);
  const of = (g: LayoutGroup) => o.groups.get(g.id) as GroupOutcome;
  const meet = (p: string, q: string) => l.meets.has(pair(p, q));
  const all = [...o.groups.values()];

  // 1, 2 and 6, and the count: every bracket has one outcome.
  const drawn = all.flatMap((g) => [
    ...g.facts,
    ...g.fit,
    ...g.held,
    ...g.picks.map((p) => p.place),
  ]);
  if (new Set(drawn).size !== drawn.length) out.push("a place is drawn twice");
  if (!apart(l, drawn)) out.push("1: two drawn places meet");
  for (const g of l.groups) {
    const r = of(g);
    const n =
      r.facts.length +
      r.conflicting.length +
      r.fit.length +
      r.held.length +
      r.picks.length +
      r.missing;
    if (n !== g.qty) out.push(`${g.id}: ${n} outcomes for ${g.qty} brackets`);
    for (const h of l.groups) {
      if (h.id === g.id) continue;
      for (const q of [...of(h).clashed, ...of(h).conflicting]) {
        if (r.fit.some((p) => meet(p, q)))
          out.push(`2: ${g.id}'s fit meets ${h.id}'s clashed ${q}`);
      }
    }
  }
  for (const p of o.late) out.push(`6: ${p} clashed after the first round`);

  // 3 and 4.
  const fits = (x: Outcome) => [...x.groups.values()].flatMap((g) => g.fit);
  const conflicting = all.flatMap((g) => g.conflicting);
  if (conflicting.length > 0) {
    const less = fits(solve(without(l, conflicting)));
    for (const p of fits(o)) if (!less.includes(p)) out.push(`3: conflicting choices add ${p}`);
  }
  if (l.reaches.size > 0) {
    const clear = fits(solve({ ...l, reaches: new Set() }));
    for (const p of fits(o)) if (!clear.includes(p)) out.push(`4: reaches adds ${p}`);
  }

  // 5.
  const turned = { ...l, groups: [...l.groups].reverse() };
  if (certain(solve(turned)) !== certain(o)) out.push("5: the pick order changes what is certain");

  // 7 and 8, per linked set with no conflicting choice.
  const sets = linkedSets(l);
  for (const k of new Set(sets.values())) {
    const groups = l.groups.filter((g) => sets.get(g.id) === k);
    if (groups.some((g) => of(g).conflicting.length > 0)) continue;
    let full = false;
    const absent = new Set<string>();
    arrangements(
      l,
      groups,
      (g) => of(g).facts,
      (places) => {
        full = true;
        for (const g of groups) for (const p of of(g).fit) if (!places.has(p)) absent.add(p);
        return true;
      },
    );
    for (const p of absent) out.push(`7: ${p} is fit, and a full arrangement leaves it out`);
    if (full && groups.some((g) => of(g).contradictory))
      out.push("8: a set that fits is called contradictory");
  }

  // 9.
  for (const g of l.groups) {
    const r = of(g);
    if (r.reason !== "no-side") continue;
    const sure = l.groups.flatMap((h) => (h.id === g.id ? [] : [...of(h).facts, ...of(h).fit]));
    const own = [...r.facts, ...r.fit];
    const rest = g.places.filter(
      (p) =>
        !own.includes(p) &&
        !r.conflicting.includes(p) &&
        ![...sure, ...own, ...r.conflicting].some((q) => meet(p, q)),
    );
    const could = Math.min(g.qty - r.conflicting.length, own.length + mostByTrying(l, rest));
    const stand = own.length + r.held.length + r.picks.length;
    if (stand < could)
      out.push(`9: ${g.id} has no-side with ${stand} standing, and ${could} could`);
  }

  // 10.
  for (const g of l.groups) {
    const r = of(g);
    if (r.reason !== "clash") continue;
    if (!r.because || r.because.length === 0) out.push(`10: ${g.id} has a clash with no cause`);
    if (r.clashed.length > 0) continue;
    const others = l.groups.flatMap((h) => (h.id === g.id ? [] : [...of(h).facts, ...of(h).fit]));
    const own = [...r.facts, ...r.fit, ...r.held];
    const rest = g.places.filter(
      (p) =>
        !own.includes(p) &&
        !g.chosen.includes(p) &&
        ![...others, ...own, ...r.conflicting].some((q) => meet(p, q)),
    );
    const could = Math.min(g.qty - r.conflicting.length, own.length + mostByTrying(l, rest));
    const stand = own.length + r.picks.length;
    if (could <= stand)
      out.push(`10: ${g.id} has a clash with ${stand} standing, and only ${could} could`);
  }

  // 11 to 14.
  const saved = l.groups.flatMap((g) => g.chosen);
  for (const g of l.groups) {
    const r = of(g);
    const guesses = [...r.held, ...r.picks.map((p) => p.place)];
    for (const p of guesses) {
      if (saved.some((q) => meet(p, q))) out.push(`11: ${g.id}'s guess ${p} meets a saved side`);
    }
    for (const p of [...r.facts, ...guesses]) {
      if (!r.choices.includes(p)) out.push(`12: ${g.id} draws ${p}, and doesn't list it`);
    }
    const others = l.groups.flatMap((h) => (h.id === g.id ? [] : [...h.chosen, ...of(h).fit]));
    for (const p of g.places) {
      const listed = r.choices.includes(p);
      if (listed === others.some((q) => meet(p, q)))
        out.push(`14: ${g.id} ${listed ? "lists" : "leaves out"} ${p}`);
      if (!listed) continue;
      const only = l.groups.map((h) => (h.id === g.id ? { ...h, chosen: [p] } : h));
      const now = solve({ ...l, groups: only }).groups.get(g.id) as GroupOutcome;
      if (!now.facts.includes(p)) out.push(`13: ${g.id} lists ${p}, which can't be saved`);
    }
  }
  return out;
}

/** A repeatable random number in [0, 1): mulberry32. */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A small layout, at random: up to six groups of up to four places, sparse to dense. */
export function randomLayout(next: () => number): Layout {
  const int = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));
  const density = 0.05 + 0.4 * next();
  const reach = next() < 0.4 ? 0 : 0.5 * next();
  const choose = next() < 0.5 ? 0 : 0.6 * next();
  const groups = Array.from({ length: int(1, 6) }, (_, i) => {
    const places = Array.from({ length: int(0, 4) }, (_, k) => `g${i}.${k}`);
    const qty = int(1, 3);
    const chosen = places.filter(() => next() < choose).slice(0, qty);
    return { id: `g${i}`, qty, places, chosen };
  });
  const places = groups.flatMap((g) => g.places);
  const meets = new Set<string>();
  places.forEach((p, i) => {
    for (const q of places.slice(i + 1)) {
      // Two places of one group meet less often: only those side by side on one face do.
      const same = p.split(".")[0] === q.split(".")[0];
      if (next() >= (same ? density / 2 : density)) continue;
      meets.add(pair(p, q));
      meets.add(pair(q, p));
    }
  });
  return { groups, meets, reaches: new Set(places.filter(() => next() < reach)) };
}

/** The same layout under other ids and orders: groups', their places' and the document's. */
export function shuffled(l: Layout, next: () => number): Layout {
  const mix = <T>(xs: readonly T[]): T[] => {
    const a = [...xs];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [a[i], a[j]] = [a[j] as T, a[i] as T];
    }
    return a;
  };
  return {
    ...l,
    groups: mix(l.groups).map((g) => ({ ...g, places: mix(g.places), chosen: mix(g.chosen) })),
  };
}
