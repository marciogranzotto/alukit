import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { CatalogSet } from "#catalog/link.ts";
import type { ConnectorJson } from "../../mesh/model.ts";
import { applyBatch } from "../commands/apply.ts";
import type { CommandEnv, RawDoc, State } from "../commands/types.ts";
import { pinLock } from "../lock/pin.ts";
import { documentRefs } from "../lock/refs.ts";
import { lockItems } from "../lock/source.ts";
import { openLiveCatalogs } from "../project/open.ts";
import type { ConnectorSide } from "../project/schema.ts";
import { FIXTURES, mergePatch, readJson } from "../testing.ts";
import { type Derived, derive } from "./derive.ts";
import { connectorJson } from "./output.ts";

/**
 * A record's `choices`, as whoever reads the JSON can save them in `connector_sides` (bc 7): a face
 * alone, or with its across where `several` says that the face has other places. Those count even
 * when another joint's bracket blocks them, and so they are no choices. Every choice here is saved
 * as it is written, with the real command, and must give that bracket there.
 */

let set: CatalogSet;
let ENV: CommandEnv;
beforeAll(async () => {
  const live = await openLiveCatalogs(join(FIXTURES, "golden-gen", "G56"), {
    catalogs: ["../../catalogs/test-bc"],
  });
  expect(live.diagnostics).toEqual([]);
  set = live.set;
  ENV = { today: "2026-11-30", live: set };
});

type Json = Record<string, unknown>;
type Listed = Extract<ConnectorJson, { status: "assumed" }>["choices"][number];

function stateOf(doc: RawDoc): State {
  const r = pinLock(set, documentRefs(doc), undefined, { kind: "refresh" });
  expect(r.missing).toEqual([]);
  return { doc, lock: r.lock };
}

const derived = (s: State) => derive(s.doc, lockItems(s.lock));
/** The records as written: parsed from their text, so nothing unrounded is read. */
const written = (d: Derived) =>
  JSON.parse(JSON.stringify(d.connectors.map(connectorJson))) as ConnectorJson[];

/** A choice as `connector_sides` takes it, by its flag alone. */
const saved = (c: Listed): ConnectorSide =>
  c.several ? { face: c.face, across_mm: c.across_mm } : c.face;

/** Saves one side as an end's only one, with the real command; every other end keeps its own. */
function save(s: State, connection: string, end: string, side: ConnectorSide): State {
  const set = { connector_sides: { [end]: [side] } };
  const r = applyBatch(s, [{ cmd: "setConnection", args: { id: connection, set } }], ENV);
  if (!r.ok) throw new Error(`refused: ${JSON.stringify(r.failed)}`);
  return r.state;
}

/** The errors of an end's sides. */
const errorsAt = (d: Derived, connection: string, end: string) =>
  d.diagnostics
    .filter(
      (x) =>
        x.severity === "error" &&
        x.entity === connection &&
        (x.field === `connector_sides/${end}` ||
          x.field?.startsWith(`connector_sides/${end}/`) ||
          x.field === "connector_sides"),
    )
    .map((x) => `${x.field}: ${x.message}`);

/** What saving each listed choice of a template's records does wrong; and how many were saved. */
function trySaving(s: State): { saved: number; wrong: string[] } {
  const wrong: string[] = [];
  let count = 0;
  const seen = new Set<string>();
  for (const r of written(derived(s))) {
    if (r.status === "unplaced" || !r.choices || r.connection.includes("@")) continue;
    for (const c of r.choices) {
      const key = JSON.stringify([r.connection, r.end, c]);
      if (seen.has(key)) continue; // another of the end's brackets lists the same
      seen.add(key);
      count++;
      const where = `${r.connection} ${r.end} ${JSON.stringify(c)}`;
      const d = derived(save(s, r.connection, r.end, saved(c)));
      const now = written(d).filter((x) => x.connection === r.connection && x.end === r.end);
      const there = now.filter(
        (x) =>
          x.status === "placed" &&
          x.by === "chosen" &&
          x.side?.face === c.face &&
          x.side.across_mm === c.across_mm,
      );
      const errors = errorsAt(d, r.connection, r.end);
      if (there.length !== 1 || errors.length > 0) {
        const got = now.map((x) =>
          x.status === "unplaced" ? x.reason : `${x.status} ${JSON.stringify(x.side)}`,
        );
        wrong.push(`${where}: ${got.join(", ")}; ${errors.join(", ") || "no error"}`);
      }
      // A face that has several places can't be named alone.
      if (!c.several) continue;
      const bare = errorsAt(derived(save(s, r.connection, r.end, c.face)), r.connection, r.end);
      const said = `connector_sides/${r.end}/0: connector_sides: ${r.end}'s side ${c.face} has `;
      if (
        bare.length !== 1 ||
        !bare[0]?.startsWith(said) ||
        !bare[0].includes("so it needs an across_mm")
      ) {
        wrong.push(`${where}, its face alone: ${bare.join(", ") || "no error"}`);
      }
    }
  }
  return { saved: count, wrong };
}

/** A rail along X from 0 to `rail`, and posts on its top, each joined by its own butt. */
function joints(
  item: string,
  rail: number,
  posts: { id: string; conn: string; x: number; end?: "a" | "b"; roll?: number; c?: Json }[],
  patch: Json = {},
): RawDoc {
  const bars: Json = { b1: { item: `test-bc:${item}`, a: [0, 0, 0], b: [rail, 0, 0] } };
  const connections: Json = {};
  for (const p of posts) {
    const end = p.end ?? "a";
    const [foot, top] = [
      [p.x, 0, 0],
      [p.x, 0, 640],
    ];
    bars[p.id] = {
      item: `test-bc:${item}`,
      ...(end === "a" ? { a: foot, b: top } : { a: top, b: foot }),
      ...(p.roll ? { roll_deg: p.roll } : {}),
    };
    connections[p.conn] = {
      type: "butt",
      through: "b1",
      ends: [`${p.id}.${end}`],
      connector: "test-bc:B38",
      ...p.c,
    };
  }
  return mergePatch(
    {
      schema: "alukit.project/1",
      name: "choices",
      catalogs: ["../../catalogs/test-bc"],
      bars,
      connections,
    },
    patch,
  ) as RawDoc;
}

describe("a choice whose face has another place, even one that is no choice (bc 7)", () => {
  const blocked = () =>
    joints("Q80", 900, [
      { id: "b2", conn: "c1", x: 300 },
      {
        id: "b3",
        conn: "c2",
        x: 440,
        c: { connector_sides: { "b3.a": [{ face: "-x", across_mm: -20 }] } },
      },
    ]);

  it("says several, so +x can be saved with its across", () => {
    // c2's chosen bracket (362 to 400) blocks c1's +x at -20 (340 to 378), so +x lists one place.
    const s = stateOf(blocked());
    const d = derived(s);
    expect(d.diagnostics.filter((x) => x.severity === "error")).toEqual([]);
    const [c1] = written(d);
    expect(c1).toMatchObject({ id: "c1.k1", status: "assumed" });
    expect(JSON.stringify((c1 as { choices: unknown }).choices)).toBe(
      '[{"face":"+x","across_mm":20,"several":true},{"face":"-x","across_mm":-20,"several":true},{"face":"-x","across_mm":20,"several":true}]',
    );
    expect(errorsAt(derived(save(s, "c1", "b2.a", "+x")), "c1", "b2.a")).toEqual([
      "connector_sides/b2.a/0: connector_sides: b2.a's side +x has 2 places, so it needs an across_mm (-20.00 and 20.00) and is not used",
    ]);
    const now = written(derived(save(s, "c1", "b2.a", { face: "+x", across_mm: 20 })));
    expect(now[0]).toMatchObject({
      status: "placed",
      by: "chosen",
      side: { face: "+x", across_mm: 20 },
    });
    expect(now[0]?.status !== "unplaced" && now[0]?.side).not.toHaveProperty("several");
  });

  it("leaves it out where each face has one place", () => {
    const d = derived(stateOf(joints("Q40", 900, [{ id: "b2", conn: "c1", x: 300 }])));
    expect(JSON.stringify((written(d)[0] as { choices: unknown }).choices)).toBe(
      '[{"face":"+x","across_mm":0},{"face":"-x","across_mm":0}]',
    );
  });

  it("can be saved as it is listed, beside the blocked place", () => {
    // c1's three, and c2's own four: its chosen place, and the others its side or the other has.
    expect(trySaving(stateOf(blocked()))).toEqual({ saved: 7, wrong: [] });
  });
});

describe("every listed choice can be saved as its flag says (bc 7)", () => {
  const GOLDENS = ["G52", "G53", "G54", "G55", "G56"].flatMap((name) => {
    const dir = join(FIXTURES, "golden-gen", name);
    const raw = readJson(join(dir, "alukit.json"));
    const { cases } = readJson(join(dir, "expected.json")) as {
      cases: { name: string; patch: unknown }[];
    };
    return [
      [`${name}: as written`, raw as RawDoc] as const,
      ...cases.map((c) => [`${name}: ${c.name}`, mergePatch(raw, c.patch) as RawDoc] as const),
    ];
  });

  it.each(GOLDENS)("%s", (_name, doc) => {
    expect(trySaving(stateOf(doc)).wrong).toEqual([]);
  });

  it("covers goldens with choices, with and without several", () => {
    const all = GOLDENS.flatMap(([, doc]) =>
      written(derived(stateOf(doc))).flatMap((r) =>
        r.status === "unplaced" ? [] : (r.choices ?? []),
      ),
    );
    expect(all.filter((c) => c.several).length).toBe(32);
    expect(all.filter((c) => !c.several).length).toBe(19);
  });

  // The sides of a post rolled a quarter are its ±y, whose across runs along its section's x.
  const ROWS = (["Q40", "Q80", "Q120"] as const).flatMap((item) =>
    [0, 90, 180, 270].flatMap((roll) =>
      (["a", "b"] as const).flatMap((end) =>
        [1, 2].map(
          (qty) =>
            [
              `${item} rolled ${roll}, on its end ${end}, qty ${qty}`,
              item,
              roll,
              end,
              qty,
            ] as const,
        ),
      ),
    ),
  );
  it.each(ROWS)("%s, alone and beside a chosen bracket", (_name, item, roll, end, qty) => {
    const half = { Q40: 20, Q80: 40, Q120: 60 }[item];
    const across = { Q40: 0, Q80: -20, Q120: -40 }[item];
    const post = { id: "b2", conn: "c1", x: 400, end, roll, c: { qty } };
    expect(trySaving(stateOf(joints(item, 1200, [post]))).wrong).toEqual([]);
    // Its neighbour's bracket ends 22 short of the post's side, over one of its +x places.
    const beside = joints(item, 1200, [
      post,
      {
        id: "b3",
        conn: "c2",
        x: 400 + 2 * half + 60,
        c: {
          connector_sides: { "b3.a": [item === "Q40" ? "-x" : { face: "-x", across_mm: across }] },
        },
      },
    ]);
    const s = stateOf(beside);
    const of = (d: Derived) =>
      written(d).flatMap((r) =>
        r.status !== "unplaced" && r.connection === "c1" ? [r.choices ?? []] : [],
      );
    const alone = of(derived(stateOf(joints(item, 1200, [post]))));
    const now = of(derived(s));
    // One place fewer, unless the rule has settled them all, and the same flags on the rest.
    if (now[0]?.length) {
      expect(now[0]).toHaveLength((alone[0]?.length || now[0].length + 1) - 1);
      for (const c of now[0]) expect(c.several === true).toBe(item !== "Q40");
    }
    expect(trySaving(s).wrong).toEqual([]);
  });

  it.each(["Q40", "Q80", "Q120"])(
    "a live pattern's template, whose copies follow it: %s",
    (item) => {
      const doc = joints(item, 1800, [{ id: "b2", conn: "c1", x: 300 }], {
        patterns: { pt1: { template: ["b2", "c1"], along: "b1", pitch_mm: 400, count: 3 } },
      });
      const s = stateOf(doc);
      const records = written(derived(s));
      expect(records.map((r) => r.connection)).toEqual(["c1", "c1@1", "c1@2"]);
      const choices = records.map((r) => (r.status === "unplaced" ? undefined : r.choices));
      expect(choices[1]).toEqual(choices[0]);
      expect(choices[2]).toEqual(choices[0]);
      expect(trySaving(s).wrong).toEqual([]);
      for (const c of choices[0] ?? []) {
        const now = written(derived(save(s, "c1", "b2.a", saved(c))));
        expect(
          now.map((r) => r.status !== "unplaced" && [r.status, r.side]),
          JSON.stringify(c),
        ).toEqual(Array(3).fill(["placed", { face: c.face, across_mm: c.across_mm }]));
      }
    },
  );
});
