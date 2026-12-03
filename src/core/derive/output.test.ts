import { existsSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import type { ConnectorJson } from "../../mesh/model.ts";
import { openProject } from "../project/open.ts";
import { FIXTURES, fixtureProjects, readJson } from "../testing.ts";
import { derive } from "./derive.ts";
import { connectorJson, derivedJson } from "./output.ts";
import type { ConnectorInstance } from "./types.ts";

/**
 * A butt's connectors in `alukit.derived/1` (design §7.3; the butt connectors plan, §2.7, bc 10):
 * the key every derived model has, and each record's names, order and numbers.
 */

/** Every fixture project, those the app's tests use included. */
const PROJECTS = [
  ...fixtureProjects(),
  ...["ends", "lattice", "move"].map((name) => join(FIXTURES, "ux", name)),
];

/**
 * The records of every project but the goldens that work theirs by hand, as id, item, end, status
 * and why. Worked out from the documents and catalogs alone: these are the only butts whose
 * connector, or one that its sets hold, has a body. Four are pins with a head derive seats; the
 * others have no head, and no mounts or one.
 */
const RECORDED: Record<string, string[]> = {
  cart: ["c33.k1 test-geo:PLT-8 b32.b unplaced no-rule"],
  "golden-gen/G30": ["c1.k1 test-joint:BUSH-END b2.a unplaced no-rule"],
  "golden-gen/G31": ["c1.k1 test-joint:END-AX b2.b unplaced no-rule"],
  "golden-gen/G47": ["c1.k1 test-qc:QC40 b2.a placed seat"],
  "golden-gen/G49": ["c1.k1 test-cover:HC40 b2.a placed seat"],
  "golden-gen/G50": [
    "c1.k1 test-cover:HC40 b2.a placed seat",
    "c1.k2 test-cover:HC40 b2.a placed seat",
  ],
};

/** A golden's own records for its document as written, when it works them by hand. */
function byHand(dir: string): unknown[] | undefined {
  const path = join(dir, "expected.json");
  if (!existsSync(path)) return undefined;
  return (readJson(path) as { expect?: { connectors?: unknown[] } }).expect?.connectors;
}

describe("connectors in alukit.derived/1 (bc 10)", () => {
  it.each(PROJECTS.map((dir) => [relative(FIXTURES, dir), dir]))(
    "are always written, after the hardware and recipes and before the diagnostics: %s",
    async (name, dir) => {
      const project = await openProject(dir);
      const derived = derive(project.raw, project.items);
      const json = derivedJson(derived);
      const keys = Object.keys(json);
      expect(keys.slice(-2)).toEqual(["connectors", "diagnostics"]);
      expect(keys.at(-3)).toBe(derived.recipes.length > 0 ? "recipes" : "hardware");
      const worked = byHand(dir);
      if (worked) expect(json.connectors).toEqual(worked);
      else {
        expect(
          derived.connectors.map((c) => {
            const why = c.status === "placed" ? c.by : c.status === "assumed" ? c.why : c.reason;
            return `${c.id} ${c.item} ${c.end} ${c.status} ${why}`;
          }),
        ).toEqual(RECORDED[name] ?? []);
      }
      expect(json.connectors).toEqual(derived.connectors.map(connectorJson));
      // The view model and a lock's stamp change neither where the key is nor what it holds.
      const stamped = derivedJson(derived, { lock: "sha256:0" });
      expect(Object.keys(stamped).slice(-2)).toEqual(["connectors", "diagnostics"]);
    },
  );
});

const pose = {
  origin: [40.000000000001, -0, 19.996],
  x: [1, 0, 0],
  y: [0, 0.99999999999, -1e-12],
  z: [-0, 0, 1],
} as const;
const record = { id: "c1.k1", connection: "c1", item: "test-bc:B100", end: "b2.a" };

/** A record of each kind, with every optional field, and with none. */
const RECORDS: Record<string, { in: ConnectorInstance; out: string }> = {
  "placed, the plan's example": {
    in: {
      ...record,
      fidelity: "box",
      pose,
      side: { face: "+x", across: 0 },
      status: "placed",
      by: "fit",
    },
    out: '{"id":"c1.k1","connection":"c1","item":"test-bc:B100","end":"b2.a","fidelity":"box","pose":{"origin":[40,0,20],"x":[1,0,0],"y":[0,1,0],"z":[0,0,1]},"side":{"face":"+x","across_mm":0},"status":"placed","by":"fit"}',
  },
  "placed, every field": {
    in: {
      by: "chosen",
      choices: [
        { reaches: ["b7"], several: true, across: -20.004, face: "+x" },
        { across: 20, face: "-x" },
      ],
      status: "placed",
      reaches: ["b7", "c2.k1"],
      neck: 3.786,
      side: { across: -20.004, face: "+x" },
      pose,
      context: true,
      fidelity: "partial",
      at: [-19.996, 20.004],
      ...record,
    },
    out: '{"id":"c1.k1","connection":"c1","item":"test-bc:B100","end":"b2.a","at_mm":[-20,20],"fidelity":"partial","context":true,"pose":{"origin":[40,0,20],"x":[1,0,0],"y":[0,1,0],"z":[0,0,1]},"side":{"face":"+x","across_mm":-20},"neck_mm":3.79,"reaches":["b7","c2.k1"],"status":"placed","by":"chosen","choices":[{"face":"+x","across_mm":-20,"several":true,"reaches":["b7"]},{"face":"-x","across_mm":20}]}',
  },
  assumed: {
    in: {
      ...record,
      fidelity: "estimated",
      pose,
      status: "assumed",
      why: "sides",
      choices: [{ face: "-y", across: 0.004 }],
    },
    out: '{"id":"c1.k1","connection":"c1","item":"test-bc:B100","end":"b2.a","fidelity":"estimated","pose":{"origin":[40,0,20],"x":[1,0,0],"y":[0,1,0],"z":[0,0,1]},"status":"assumed","why":"sides","choices":[{"face":"-y","across_mm":0}]}',
  },
  "assumed, the only place left in a conflict": {
    in: {
      ...record,
      fidelity: "box",
      pose,
      side: { face: "+x", across: 20 },
      status: "assumed",
      why: "conflict",
      choices: [{ face: "+x", across: 20, several: true }],
    },
    out: '{"id":"c1.k1","connection":"c1","item":"test-bc:B100","end":"b2.a","fidelity":"box","pose":{"origin":[40,0,20],"x":[1,0,0],"y":[0,1,0],"z":[0,0,1]},"side":{"face":"+x","across_mm":20},"status":"assumed","why":"conflict","choices":[{"face":"+x","across_mm":20,"several":true}]}',
  },
  unplaced: {
    in: {
      refs: ["b1", "b3"],
      text: "+x: under b3; -x: a hole is past b1's end",
      reason: "no-side",
      status: "unplaced",
      context: true,
      fidelity: "none",
      at: [0, -0],
      ...record,
    },
    out: '{"id":"c1.k1","connection":"c1","item":"test-bc:B100","end":"b2.a","at_mm":[0,0],"fidelity":"none","context":true,"status":"unplaced","reason":"no-side","text":"+x: under b3; -x: a hole is past b1\'s end","refs":["b1","b3"]}',
  },
  "unplaced, with nothing optional": {
    in: { ...record, fidelity: "box", status: "unplaced", reason: "no-rule", text: "no mounts" },
    out: '{"id":"c1.k1","connection":"c1","item":"test-bc:B100","end":"b2.a","fidelity":"box","status":"unplaced","reason":"no-rule","text":"no mounts"}',
  },
};

describe("connectorJson (bc, §2.7)", () => {
  it.each(Object.entries(RECORDS))("writes its names, order and quanta: %s", (_name, r) => {
    // Assigned with no cast: what it writes is a `ConnectorJson`.
    const json: ConnectorJson = connectorJson(r.in);
    expect(JSON.stringify(json)).toBe(r.out);
  });

  it("writes no -0, though these records hold it (their JSON text can't show one)", () => {
    const minusZeros = (v: unknown, path: string): string[] => {
      if (typeof v === "number") return Object.is(v, -0) ? [path] : [];
      if (typeof v !== "object" || v === null) return [];
      return Object.entries(v).flatMap(([k, x]) => minusZeros(x, `${path}/${k}`));
    };
    const samples = Object.entries(RECORDS);
    const held = samples.flatMap(([name, r]) => minusZeros(r.in, name));
    expect(held).toContain("placed, every field/pose/origin/1");
    expect(held).toContain("placed, every field/pose/z/0");
    expect(held).toContain("unplaced/at/1");
    expect(samples.flatMap(([name, r]) => minusZeros(connectorJson(r.in), name))).toEqual([]);
  });

  // The other way round, and field by field, is the type checker's to say (`pnpm typecheck`).
  // Assigning both ways is not enough for that: an optional field one type lacks still assigns.

  /** `true` only when A and B are the same type. */
  type Same<A, B> =
    (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
  type Keys<U> = U extends unknown ? keyof U : never;
  /**
   * A union of objects as one object: each key any of them has, with every type it takes, and
   * `undefined` where one of them lacks it. A spread such as `...(x ? { k: x } : {})` gives two
   * types, with the key and without, where an interface writes `k?`: joined, they are the same.
   * So are the objects of a list (`choices`).
   */
  type Joined<U> = {
    [K in Keys<U>]: U extends unknown ? (K extends keyof U ? Each<U[K]> : undefined) : never;
  };
  type Each<V> = V extends readonly (infer E extends object)[] ? readonly Joined<E>[] : V;
  type Written = ReturnType<typeof connectorJson>;
  type Status = ConnectorJson["status"];
  type Of<U, S extends Status> = Joined<Extract<U, { status: S }>>;
  /**
   * One comparison per status, each in full. In a generic `Matches<S>`, the compiler compares
   * while S is still open, and a difference in any one status makes it `false` for all of them.
   */
  interface Matches {
    placed: Same<Of<Written, "placed">, Of<ConnectorJson, "placed">>;
    assumed: Same<Of<Written, "assumed">, Of<ConnectorJson, "assumed">>;
    unplaced: Same<Of<Written, "unplaced">, Of<ConnectorJson, "unplaced">>;
  }

  it("returns exactly ConnectorJson's fields, for every status (checked by the compiler)", () => {
    const placed: Matches["placed"] = true;
    const assumed: Matches["assumed"] = true;
    const unplaced: Matches["unplaced"] = true;
    // Both have these statuses and no other, so a new one has to be compared here too.
    const written: Same<Written["status"], Status> = true;
    const compared: Same<keyof Matches, Status> = true;
    expect([placed, assumed, unplaced, written, compared]).toEqual(Array(5).fill(true));
  });

  it("has a check that tells types apart where assigning would not (its own control)", () => {
    const same: Same<
      Joined<{ a: 1; b: 2 } | { a: 1; b?: undefined }>,
      Joined<{ a: 1; b?: 2 }>
    > = true;
    const extra: Same<Joined<{ a: 1 }>, Joined<{ a: 1; b?: 2 }>> = false;
    const renamed: Same<Joined<{ a_mm?: 1 }>, Joined<{ a?: 1 }>> = false;
    const widened: Same<Joined<{ a: "x" }>, Joined<{ a: string }>> = false;
    const nested: Same<Joined<{ a: { b_mm: 1 } }>, Joined<{ a: { b: 1 } }>> = false;
    expect([same, extra, renamed, widened, nested]).toEqual([true, false, false, false, false]);
    // Written out in full: through an alias of its own, the compiler compares the alias's argument.
    const listed: Same<
      Joined<{ a: readonly ({ b: 1; c: 2 } | { b: 1; c?: undefined })[] }>,
      Joined<{ a: readonly { b: 1; c?: 2 }[] }>
    > = true;
    const lacking: Same<
      Joined<{ a: readonly { b: 1; c?: 2 }[] }>,
      Joined<{ a: readonly { b: 1 }[] }>
    > = false;
    const other: Same<
      Joined<{ a: readonly { b: 1; c?: 2 }[] }>,
      Joined<{ a: readonly { b: 1; c?: 3 }[] }>
    > = false;
    expect([listed, lacking, other]).toEqual([true, false, false]);
  });
});
