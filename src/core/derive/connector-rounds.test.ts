import { describe, expect, it } from "vitest";
import { choosePlaces, type PlaceGroup, Together } from "./connector-rounds.ts";
import {
  byTheRule,
  certain,
  check,
  type GroupOutcome,
  type Layout,
  mostByTrying,
  type Outcome,
  random,
  randomLayout,
  shuffled,
} from "./connector-rounds-check.ts";

/**
 * The rule that chooses brackets' places (bc 5; docs/notes/butt-connectors-3d-plan.md §2.4, as
 * changed in its build), on abstract layouts. `connector-rounds-check.ts` holds a naive version
 * of the rule and the checks that try every arrangement; both were written from the rule's words,
 * apart from this code. G56 works real brackets by hand.
 */

/** A layout as the rule's own code takes it. */
function numbered(l: Layout) {
  const names = l.groups.flatMap((g) => g.places);
  const number = new Map(names.map((p, i) => [p, i]));
  const n = (p: string) => number.get(p) as number;
  const groups: PlaceGroup[] = l.groups.map((g) => ({
    qty: g.qty,
    places: g.places.map(n),
    chosen: g.chosen.map(n),
  }));
  const meets = names.map((p) => names.filter((q) => l.meets.has(`${p} ${q}`)).map(n));
  return { names, n, groups, meets, reaches: names.map((p) => l.reaches.has(p)) };
}

/** What the rule's own code makes of a layout, as the checks read it. */
function real(l: Layout): Outcome {
  const { names, n, groups, meets, reaches } = numbered(l);
  const c = choosePlaces(groups, meets, reaches);
  const out: Outcome = { groups: new Map(), late: c.late.map((i) => names[i] as string) };
  l.groups.forEach((g, i) => {
    const is = (...states: string[]) =>
      g.places.filter((p) => states.includes(c.state[n(p)] as string));
    const m = c.missing[i];
    const r: GroupOutcome = {
      facts: is("chosen"),
      conflicting: is("conflicting"),
      fit: is("fit"),
      held: is("held"),
      clashed: is("clashed"),
      picks: is("sides", "conflict").map((place) => ({
        place,
        why: c.state[n(place)] as "sides" | "conflict",
      })),
      missing: m?.n ?? 0,
      ...(m ? { reason: m.reason } : {}),
      ...(m?.reason === "clash"
        ? {
            because: [...new Set([...m.because.values()].flat())]
              .map((q) => names[q] as string)
              .sort(),
          }
        : {}),
      contradictory: c.contradictory[i] as boolean,
      choices: (c.choices[i] as readonly number[]).map((p) => names[p] as string),
    };
    out.groups.set(g.id, r);
  });
  return out;
}

/** An outcome with each list in one order, to compare two. */
function tidy(o: Outcome): unknown {
  return {
    late: o.late,
    groups: [...o.groups].map(([id, g]) => [
      id,
      {
        ...g,
        facts: [...g.facts].sort(),
        conflicting: [...g.conflicting].sort(),
        fit: [...g.fit].sort(),
        held: [...g.held].sort(),
        clashed: [...g.clashed].sort(),
        picks: [...g.picks].sort((a, b) => (a.place < b.place ? -1 : 1)),
      },
    ]),
  };
}

/** A layout from short lines: `c1 x2: a b! c` is group c1 with two brackets and b chosen. */
function layout(groups: string[], meets: string[], reaches = ""): Layout {
  return {
    groups: groups.map((line) => {
      const m = /^(\w+)(?: x(\d))?:(.*)$/.exec(line) as RegExpExecArray;
      const places = (m[3] as string).split(" ").filter((p) => p !== "");
      return {
        id: m[1] as string,
        qty: Number(m[2] ?? 1),
        places: places.map((p) => p.replace("!", "")),
        chosen: places.filter((p) => p.endsWith("!")).map((p) => p.replace("!", "")),
      };
    }),
    meets: new Set(
      meets.flatMap((m) => {
        const [p, q] = m.split("-");
        return [`${p} ${q}`, `${q} ${p}`];
      }),
    ),
    reaches: new Set(reaches.split(" ").filter((p) => p !== "")),
  };
}

const group = (o: Outcome, id: string) => o.groups.get(id) as GroupOutcome;

/** How the larger cases are shared out: few and fixed, so the file stays quick. */
const LAYOUTS = 600;
const SEEDS = [11, 12];

describe("the rule that chooses brackets' places (bc 5), on every arrangement", () => {
  it.each(SEEDS)("agrees with the rule as it is written, seed %i", (seed) => {
    const next = random(seed);
    for (let i = 0; i < LAYOUTS; i++) {
      const l = randomLayout(next);
      const label = `layout ${i}: ${JSON.stringify({ ...l, meets: [...l.meets], reaches: [...l.reaches] })}`;
      expect(tidy(real(l)), label).toEqual(tidy(byTheRule(l)));
    }
  });

  it.each(SEEDS)("keeps its 14 promises, whatever the arrangement, seed %i", (seed) => {
    const next = random(seed + 100);
    for (let i = 0; i < LAYOUTS; i++) {
      const l = randomLayout(next);
      const label = `layout ${i}: ${JSON.stringify({ ...l, meets: [...l.meets], reaches: [...l.reaches] })}`;
      expect(check(l, real), label).toEqual([]);
    }
  });

  it("gives the same certain places whatever the ids, the document's order and the places' order", () => {
    const next = random(7);
    for (let i = 0; i < LAYOUTS; i++) {
      const l = randomLayout(next);
      const was = certain(real(l));
      for (let k = 0; k < 3; k++) {
        const s = shuffled(l, next);
        expect(certain(real(s)), `layout ${i}`).toBe(was);
        expect(check(s, real), `layout ${i}, shuffled`).toEqual([]);
      }
    }
  });

  it("names what causes a clash in an order its own places' order doesn't change", () => {
    // Only the last group's places are turned over, so nothing before it changes.
    const next = random(8);
    let named = 0;
    for (let i = 0; i < 4 * LAYOUTS; i++) {
      const l = randomLayout(next);
      const last = l.groups.at(-1);
      if (!last) continue;
      const turned = { ...last, places: [...last.places].reverse() };
      const a = group(real(l), last.id);
      const b = group(real({ ...l, groups: [...l.groups.slice(0, -1), turned] }), last.id);
      expect([b.missing, b.reason, b.because], `layout ${i}`).toEqual([
        a.missing,
        a.reason,
        a.because,
      ]);
      if (a.because && a.clashed.length === 0) named++;
    }
    expect(named).toBeGreaterThan(10);
  });

  it("gives each place a group could not use a cause that is certain, or is said to be a guess", () => {
    // What a record's words rest on: such a place meets another group's settled place or one of its
    // own group's drawn ones or conflicting choices, or it is in `because`.
    const next = random(9);
    let seen = 0;
    for (let i = 0; i < LAYOUTS; i++) {
      const l = randomLayout(next);
      const { groups, meets, reaches } = numbered(l);
      const c = choosePlaces(groups, meets, reaches);
      const owner = new Map(groups.flatMap((g, k) => g.places.map((p) => [p, k] as const)));
      groups.forEach((g, k) => {
        const m = c.missing[k];
        if (!m) return;
        for (const p of g.places) {
          const s = c.state[p] as string;
          if (!["free", "gone"].includes(s)) continue;
          const by = (are: string[], mine: boolean) =>
            (meets[p] as number[]).some(
              (q) => (owner.get(q) === k) === mine && are.includes(c.state[q] as string),
            );
          const certainly =
            by(["chosen", "fit"], false) ||
            by(["chosen", "conflicting", "fit", "held", "sides", "conflict"], true);
          expect(certainly || m.because.has(p), `layout ${i}, group ${k}, place ${p}`).toBe(true);
          seen++;
        }
        for (const [p, qs] of m.because) {
          expect(g.places).toContain(p);
          expect(qs.length, `layout ${i}: why place ${p} is taken`).toBeGreaterThan(0);
        }
        if (m.reason === "no-side") expect(m.because.size).toBe(0);
      });
    }
    expect(seen).toBeGreaterThan(100);
  });

  it("makes every outcome, so the checks have something to check", () => {
    const next = random(SEEDS[0] as number);
    const seen = new Set<string>();
    for (let i = 0; i < LAYOUTS; i++) {
      for (const g of byTheRule(randomLayout(next)).groups.values()) {
        for (const k of ["facts", "conflicting", "fit", "held", "clashed"] as const) {
          if (g[k].length > 0) seen.add(k);
        }
        for (const p of g.picks) seen.add(`picked: ${p.why}`);
        if (g.reason)
          seen.add(
            `${g.reason}${g.reason === "clash" && g.clashed.length === 0 ? ", a guess" : ""}`,
          );
        if (g.contradictory) seen.add("contradictory");
      }
    }
    expect([...seen].sort()).toEqual([
      "clash",
      "clash, a guess",
      "clashed",
      "conflicting",
      "contradictory",
      "facts",
      "fit",
      "held",
      "no-side",
      "picked: conflict",
      "picked: sides",
    ]);
  });
});

describe("the rule's own cases (bc 5)", () => {
  /** Every case here keeps the promises and agrees with the rule as it is written. */
  function outcome(l: Layout): Outcome {
    expect(check(l, real)).toEqual([]);
    expect(tidy(real(l))).toEqual(tidy(byTheRule(l)));
    return real(l);
  }

  it("settles a place that a certain neighbour leaves as the only one", () => {
    const o = outcome(layout(["c1: a", "c2: b c"], ["a-b"]));
    expect(group(o, "c1").fit).toEqual(["a"]);
    expect(group(o, "c2").fit).toEqual(["c"]);
  });

  it("lets a held place settle nothing, and blames it for what its neighbour can't have", () => {
    // Post c1's only place may hit a member; c3's only place takes c2's other side.
    const o = outcome(layout(["c1: h", "c2: p q", "c3: r"], ["h-q", "p-r"], "h"));
    expect(group(o, "c1").held).toEqual(["h"]);
    expect(group(o, "c3").fit).toEqual(["r"]);
    expect(group(o, "c2")).toMatchObject({ fit: [], picks: [], missing: 1, reason: "clash" });
    expect(group(o, "c2").because).toEqual(["h"]);
    // Without the member, c1's place is certain, and so is it that c2 has none.
    const clear = outcome(layout(["c1: h", "c2: p q", "c3: r"], ["h-q", "p-r"]));
    expect(group(clear, "c1").fit).toEqual(["h"]);
    expect(group(clear, "c2")).toMatchObject({ missing: 1, reason: "no-side" });
  });

  it("uses no other place for choices that meet, nor makes one certain", () => {
    const o = outcome(layout(["c1: a b!", "c2: c! d"], ["b-c"]));
    for (const id of ["c1", "c2"]) {
      expect(group(o, id)).toMatchObject({ fit: [], picks: [], missing: 0, contradictory: true });
    }
    expect(group(o, "c1").conflicting).toEqual(["b"]);
    expect(group(o, "c2").conflicting).toEqual(["c"]);
  });

  it("neither forces nor picks a place beside its group's own conflicting choice", () => {
    // b meets the choice a, which keeps its place, so nothing can stand at b while a is saved.
    const o = outcome(layout(["c1 x2: a! b", "c2: c!"], ["a-c", "a-b"]));
    expect(group(o, "c1")).toMatchObject({
      conflicting: ["a"],
      fit: [],
      picks: [],
      missing: 1,
      reason: "no-side",
    });
    // With d, which meets neither, one bracket can stand: d, and it is the only place it can.
    const more = outcome(layout(["c1 x2: a! b d", "c2: c!"], ["a-c", "a-b"]));
    expect(group(more, "c1")).toMatchObject({
      conflicting: ["a"],
      fit: [],
      picks: [{ place: "d", why: "conflict" }],
      missing: 0,
    });
  });

  it("says no-side for room that only its own saved sides take", () => {
    // a and b are chosen and meet. c meets only b, so nothing can stand there while b is saved.
    const o = outcome(layout(["c1 x3: a! b! c"], ["a-b", "b-c"]));
    expect(group(o, "c1")).toMatchObject({
      conflicting: ["a", "b"],
      picks: [],
      missing: 1,
      reason: "no-side",
      choices: ["a", "b", "c"],
    });
  });

  it("makes no place certain because its group's own saved sides meet", () => {
    // a and b meet, so each conflicts and uses up a bracket. f, which meets neither, is the only
    // free place for the last one. With nothing saved, a and b still meet, so f isn't certain.
    const saved = outcome(layout(["c1 x3: a! b! f"], ["a-b"]));
    expect(group(saved, "c1")).toMatchObject({
      conflicting: ["a", "b"],
      fit: [],
      picks: [{ place: "f", why: "conflict" }],
      missing: 0,
    });
    const unsaved = outcome(layout(["c1 x3: a b f"], ["a-b"]));
    expect(group(unsaved, "c1").fit).not.toContain("f");
  });

  it("keeps a place certain whose group's saved sides meet only other groups' choices", () => {
    // a and b don't meet, but each meets another group's only choice. f meets nothing. With
    // nothing saved, c1 needs all three of its places and none of them meet, so f is certain too.
    const saved = outcome(layout(["c1 x3: a! b! f", "c2: c!", "c3: d!"], ["a-c", "b-d"]));
    expect(group(saved, "c1")).toMatchObject({ conflicting: ["a", "b"], fit: ["f"], missing: 0 });
    const unsaved = outcome(layout(["c1 x3: a b f", "c2: c", "c3: d"], ["a-c", "b-d"]));
    expect(group(unsaved, "c1").fit).toContain("f");
  });

  it("picks no place that meets another group's conflicting choice, in any order", () => {
    // a and b are chosen and meet. x meets b, so c3 has only y.
    const groups = ["c1: p a!", "c2: b! q", "c3: x y"];
    const orders = [
      [0, 1, 2],
      [0, 2, 1],
      [1, 0, 2],
      [1, 2, 0],
      [2, 0, 1],
      [2, 1, 0],
    ];
    for (const order of orders) {
      for (const c3 of ["c3: x y", "c3: y x"]) {
        const all = [...groups.slice(0, 2), c3];
        const l = layout(
          order.map((i) => all[i] as string),
          ["a-b", "b-x", "q-y"],
        );
        expect(group(outcome(l), "c3"), `${order} ${c3}`).toMatchObject({
          fit: [],
          picks: [{ place: "y", why: "conflict" }],
          missing: 0,
        });
      }
    }
  });

  it("blames the conflicting choices that leave a group no place", () => {
    const o = outcome(layout(["c1: a!", "c2: b!", "c3: x y"], ["a-b", "a-x", "b-y"]));
    expect(group(o, "c3")).toMatchObject({
      picks: [],
      missing: 1,
      reason: "clash",
      because: ["a", "b"],
    });
  });

  it("blames another group's conflicting choice only for room it takes", () => {
    // y and z meet, so c3 picks y. x meets b, and nothing else: it could have stood beside y.
    const room = outcome(layout(["c1: a!", "c2: b!", "c3 x2: x y z"], ["a-b", "b-x", "y-z"]));
    expect(group(room, "c3")).toMatchObject({
      picks: [{ place: "y", why: "sides" }],
      missing: 1,
      reason: "clash",
      because: ["b"],
    });
    // Where x meets y and z as well, c3 has room for one bracket whatever is chosen elsewhere.
    const none = outcome(
      layout(["c1: a!", "c2: b!", "c3 x2: x y z"], ["a-b", "b-x", "x-y", "x-z", "y-z"]),
    );
    expect(group(none, "c3")).toMatchObject({
      picks: [{ place: "y", why: "sides" }],
      missing: 1,
      reason: "no-side",
    });
  });

  it("names a conflicting choice beside the guesses and held places that take room", () => {
    // c1's h is held, and c2 picks g before c5 does. Each of c5's places meets one of h, g and b.
    const o = outcome(
      layout(
        ["c1: h", "c2: g k", "c3: a!", "c4: b!", "c5: x y z"],
        ["a-b", "h-x", "g-y", "b-z"],
        "h",
      ),
    );
    expect(group(o, "c1").held).toEqual(["h"]);
    expect(group(o, "c2").picks).toEqual([{ place: "g", why: "sides" }]);
    expect(group(o, "c5")).toMatchObject({
      picks: [],
      missing: 1,
      reason: "clash",
      because: ["b", "g", "h"],
    });
  });

  it("picks a clear place that meets no conflicting choice, and then one that reaches", () => {
    const meets = ["a-b", "b-x"];
    const clear = outcome(layout(["c1: a!", "c2: b!", "c3: x y z"], meets, "y"));
    expect(group(clear, "c3").picks).toEqual([{ place: "z", why: "sides" }]);
    const reaching = outcome(layout(["c1: a!", "c2: b!", "c3: x y"], meets, "y"));
    expect(group(reaching, "c3")).toMatchObject({
      held: [],
      picks: [{ place: "y", why: "conflict" }],
    });
  });

  it("still picks the most that can stand among the places left", () => {
    // Six places in a ring, after w, which meets the choice b. Taking r1 and then r4 leaves no
    // room for a third, so the three are r1, r3 and r5.
    const ring = ["r1-r2", "r2-r3", "r3-r4", "r4-r5", "r5-r6", "r6-r1"];
    const o = outcome(
      layout(["c1: a!", "c2: b!", "c3 x3: w r1 r4 r2 r3 r5 r6"], ["a-b", "b-w", ...ring]),
    );
    expect(group(o, "c3")).toMatchObject({
      picks: ["r1", "r3", "r5"].map((place) => ({ place, why: "sides" })),
      missing: 0,
    });
  });

  it("keeps only the first round of a set that can't all fit", () => {
    // c1 and c2 clash. c4 takes c3's other place, but c3's own meets the clashed one.
    const o = outcome(layout(["c1: a", "c2: b", "c3: p q", "c4: r"], ["a-b", "a-p", "q-r"]));
    expect(group(o, "c1")).toMatchObject({ clashed: ["a"], reason: "clash", because: ["b"] });
    expect(group(o, "c4").fit).toEqual(["r"]);
    expect(group(o, "c3")).toMatchObject({ fit: [], picks: [{ place: "p", why: "conflict" }] });
  });

  it("calls a set contradictory for a group that could stand more on its own", () => {
    // Each of c1 and c3 takes one of c2's only two places, and c2 needs one. No new place ever
    // meets another, so only the maximum finds it.
    const o = outcome(layout(["c1: a", "c2: p q", "c3: b"], ["a-p", "b-q"]));
    expect(group(o, "c2")).toMatchObject({ missing: 1, reason: "no-side", contradictory: true });
    expect(group(o, "c1")).toMatchObject({ fit: ["a"], contradictory: true });
  });

  it("finds that maximum exactly: the first places in order are not always the most", () => {
    // d is taken. c1 could stand b and c, but a, which meets both, comes first.
    const l = layout(["c1 x2: a b c d", "c2: e"], ["a-b", "a-c", "d-e"]);
    const o = outcome(l);
    expect(group(o, "c1")).toMatchObject({ contradictory: false, missing: 0 });
    expect(group(o, "c1").picks.map((p) => p.place)).toEqual(["b", "c"]);
  });

  it("picks the first places in order that leave room for the most, clear ones first", () => {
    // Three places across a wide face. The middle one is clear, and takes the room of both others.
    const o = outcome(layout(["c1 x2: a b c"], ["a-b", "b-c"], "a c"));
    expect(group(o, "c1")).toMatchObject({
      picks: [
        { place: "a", why: "sides" },
        { place: "c", why: "sides" },
      ],
      missing: 0,
    });
    // With one bracket, the clear place is picked.
    const one = outcome(layout(["c1: a b c"], ["a-b", "b-c"], "a c"));
    expect(group(one, "c1").picks.map((p) => p.place)).toEqual(["b"]);
  });

  it("picks a clear place before one that reaches, where either leaves the same room", () => {
    const o = outcome(layout(["c1: a b"], [], "a"));
    expect(group(o, "c1").picks).toEqual([{ place: "b", why: "sides" }]);
  });

  it("says no-side, not clash, when the group has no room beside a guess's neighbour", () => {
    // c1's guess b takes c2's place d, but d meets e, and c2 has no room for both.
    const o = outcome(layout(["c1: b x", "c2 x2: d e"], ["b-d", "d-e"]));
    expect(group(o, "c1").picks.map((p) => p.place)).toEqual(["b"]);
    expect(group(o, "c2")).toMatchObject({ missing: 1, reason: "no-side" });
    expect(group(o, "c2").picks.map((p) => p.place)).toEqual(["e"]);
    expect(group(o, "c2").because).toBeUndefined();
  });

  it("says clash, and names the guess, when the guess takes the room", () => {
    const o = outcome(layout(["c1: b x", "c2 x2: d e f"], ["b-d", "d-e", "e-f"]));
    // d and f would both fit, but c1's guess takes d.
    expect(group(o, "c2")).toMatchObject({ missing: 1, reason: "clash", because: ["b"] });
  });

  it("names only guesses in the way of an arrangement with more", () => {
    // c3 could stand d and f, not e, which meets both. c1's guess meets d; c2's meets only e.
    const l = layout(["c1: a w", "c2: b v", "c3 x2: d e f"], ["a-d", "b-e", "d-e", "e-f"]);
    const o = outcome(l);
    expect(group(o, "c3")).toMatchObject({ missing: 1, reason: "clash", because: ["a"] });
    expect(group(o, "c3").picks.map((p) => p.place)).toEqual(["f"]);
  });

  it("gives a group's other bracket its own reason, beside a conflicting choice", () => {
    // a is c1's only place, and it is the one that conflicts: the second bracket has none.
    const o = outcome(layout(["c1 x2: a!", "c2: b!"], ["a-b"]));
    expect(group(o, "c1")).toMatchObject({ conflicting: ["a"], missing: 1, reason: "no-side" });
  });

  it("takes a group with no places, and one with fewer than its brackets", () => {
    const o = outcome(layout(["c1 x2:", "c2 x3: a b"], []));
    expect(group(o, "c1")).toMatchObject({ missing: 2, reason: "no-side" });
    expect(group(o, "c2")).toMatchObject({ fit: ["a", "b"], missing: 1, reason: "no-side" });
  });
});

describe("the most places that can stand together", () => {
  const meetsOf = (n: number, edge: (i: number, j: number) => boolean) =>
    Array.from({ length: n }, (_, i) =>
      Array.from({ length: n }, (_, j) => j).filter(
        (j) => j !== i && edge(Math.min(i, j), Math.max(i, j)),
      ),
    );

  it("agrees with trying every subset, sparse or dense, up to any number", () => {
    const next = random(21);
    for (let k = 0; k < 400; k++) {
      const n = 1 + Math.floor(next() * 9);
      const density = next();
      const on = new Set<string>();
      for (let i = 0; i < n; i++)
        for (let j = i + 1; j < n; j++) if (next() < density) on.add(`${i} ${j}`);
      const meets = meetsOf(n, (i, j) => on.has(`${i} ${j}`));
      const names = meets.map((_, i) => `p${i}`);
      const l: Layout = {
        groups: [],
        meets: new Set(meets.flatMap((qs, i) => qs.map((j) => `p${i} p${j}`))),
        reaches: new Set(),
      };
      const exact = mostByTrying(l, names);
      const t = new Together(meets);
      const all = names.map((_, i) => i);
      for (let cap = 0; cap <= n + 1; cap++) {
        expect(t.most(all, cap), `graph ${k}, up to ${cap}`).toBe(Math.min(cap, exact));
      }
      // And of some of the places only.
      const some = all.filter((i) => i % 2 === 0);
      expect(t.most(some, n)).toBe(
        mostByTrying(
          l,
          some.map((i) => `p${i}`),
        ),
      );
    }
  });

  it("is exact where no place's neighbours all meet: a ring of 5, of 7, and a cube", () => {
    const ring = (n: number) => meetsOf(n, (i, j) => j - i === 1 || j - i === n - 1);
    expect(new Together(ring(5)).most([0, 1, 2, 3, 4], 9)).toBe(2);
    expect(new Together(ring(7)).most([0, 1, 2, 3, 4, 5, 6], 9)).toBe(3);
    const cube = meetsOf(8, (i, j) => [1, 2, 4].includes(i ^ j));
    expect(new Together(cube).most([0, 1, 2, 3, 4, 5, 6, 7], 9)).toBe(4);
  });
});
