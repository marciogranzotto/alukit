import { existsSync } from "node:fs";
import { join, relative } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { ConnectorItem } from "#catalog/schema/items.ts";
import { bom } from "../bom/bom.ts";
import { cutList } from "../cutlist/cutlist.ts";
import type { ItemSource } from "../items.ts";
import { machiningSheet } from "../machining/machining.ts";
import { order } from "../order/order.ts";
import { type OpenedProject, openProject } from "../project/open.ts";
import { projectItems } from "../project-items/source.ts";
import { FIXTURES, fixtureProjects, mergePatch, readJson } from "../testing.ts";
import { cross, dot, type V3 } from "../vec.ts";
import { type Derived, derive } from "./derive.ts";
import { connectorJson, derivedJson, jsonText } from "./output.ts";

/**
 * What every butt's connector records have in common, on every fixture project and golden case
 * (the butt connectors plan, §2):
 *
 * - there are as many of each item as the butt brings, since they say where what is bought stands,
 *   and what an item needs to be placed changes nothing that is bought or made;
 * - each pose is a rotation, so no connector is ever drawn as its mirror image;
 * - the order of the document's keys changes none of them, and its ids none of the certain ones.
 */

/** Every fixture project, and every case of a golden: a merge patch of its document. */
const ROWS = [
  ...fixtureProjects(),
  ...["ends", "lattice", "move"].map((name) => join(FIXTURES, "ux", name)),
].flatMap((dir): [string, string, unknown][] => {
  const name = relative(FIXTURES, dir);
  const path = join(dir, "expected.json");
  const golden = existsSync(path) ? readJson(path) : {};
  const { cases = [] } = golden as { cases?: { name: string; patch: unknown }[] };
  return [
    [name, dir, {}],
    ...cases.map((c): [string, string, unknown] => [`${name}, ${c.name}`, dir, c.patch]),
  ];
});

const projects = new Map<string, Promise<OpenedProject>>();

function opened(dir: string): Promise<OpenedProject> {
  const project = projects.get(dir) ?? openProject(dir);
  projects.set(dir, project);
  return project;
}

interface Model {
  raw: unknown;
  items: ItemSource;
  d: Derived;
}

const models = new Map<string, Model>();

/** A row's model, which each test of it reads. */
async function model([name, dir, patch]: (typeof ROWS)[number]): Promise<Model> {
  const known = models.get(name);
  if (known) return known;
  const { raw: document, items } = await opened(dir);
  const raw = mergePatch(document, patch);
  const made = { raw, items, d: derive(raw, items) };
  models.set(name, made);
  return made;
}

/** How many of each connector each butt brings, as "<butt> <item>", and whether it is context. */
function billed(d: Derived, catalogs: ItemSource): Map<string, number> {
  const items = projectItems(catalogs, d.doc).source;
  const out = new Map<string, number>();
  for (const h of d.hardware) {
    // A live copy is named after its template's connection, as c1@2 is after c1.
    const template = h.source.split("@")[0] as string;
    if (h.body || d.doc.connections[template]?.type !== "butt") continue;
    const found = items.item(h.item);
    if (!found.ok || found.item.kind !== "connector") continue;
    const key = `${h.source} ${h.item}${h.context ? ", context" : ""}`;
    out.set(key, (out.get(key) ?? 0) + h.qty);
  }
  return out;
}

/** How many records each butt has of each connector, the same way. */
function recorded(d: Derived): Map<string, number> {
  const out = new Map<string, number>();
  for (const c of d.connectors) {
    const key = `${c.connection} ${c.item}${c.context ? ", context" : ""}`;
    out.set(key, (out.get(key) ?? 0) + 1);
  }
  return out;
}

describe("a butt's connector records (bc, §2.1)", () => {
  it.each(ROWS)("are as many as it brings: %s", async (...row) => {
    const { d, items } = await model(row);
    expect(recorded(d)).toEqual(billed(d, items));
    expect(new Set(d.connectors.map((c) => c.id)).size).toBe(d.connectors.length);
  });

  it("are as many as each live copy brings, and as its context connections do", async () => {
    const project = await opened(join(FIXTURES, "golden-gen", "G57"));
    const doc = (more: object) =>
      mergePatch(project.raw, {
        bars: { b1: { b: [1200, 0, 0] } },
        connections: { c1: { connector: "test-bc:R-MIXED", qty: 2 } },
        patterns: { pt1: { template: ["b2", "c1"], along: "b1", pitch_mm: 200, count: 3 } },
        ...more,
      });
    // R-MIXED's sets hold 2 pins at one hole, and 2 plates and a bracket at each of two. Each
    // butt has 2 of it.
    const each = (c: string, context = "") => [
      [`${c} test-bc:QC40${context}`, 4],
      [`${c} test-bc:PLATE${context}`, 8],
      [`${c} test-bc:B38${context}`, 4],
    ];
    const copies = ["c1", "c1@1", "c1@2"];
    const live = derive(doc({}), project.items);
    expect(recorded(live)).toEqual(new Map(copies.flatMap((c) => each(c) as [string, number][])));
    expect(recorded(live)).toEqual(billed(live, project.items));

    const context = { b1: { b: [1200, 0, 0], context: true }, b2: { context: true } };
    const there = derive(doc({ bars: context }), project.items);
    expect(recorded(there)).toEqual(
      new Map(copies.flatMap((c) => each(c, ", context") as [string, number][])),
    );
    expect(recorded(there)).toEqual(billed(there, project.items));
  });
});

describe("a connector's pose (bc, §2)", () => {
  it.each(ROWS)("is a rotation, where it has one: %s", async (...row) => {
    const { d } = await model(row);
    for (const c of d.connectors) {
      expect("pose" in c, c.id).toBe(c.status !== "unplaced");
      if (!("pose" in c)) continue;
      const { origin, x, y, z } = c.pose;
      expect(origin.every(Number.isFinite), c.id).toBe(true);
      // Before any rounding: each axis is a unit, each two are square, and they are right-handed.
      const near = (value: number, want: number, what: string) =>
        expect(Math.abs(value - want), `${c.id}: ${what}`).toBeLessThan(1e-12);
      const axes: [string, V3][] = Object.entries({ x, y, z });
      for (const [name, a] of axes) near(dot(a, a), 1, `${name} is a unit`);
      near(dot(x, y), 0, "x and y are square");
      near(dot(y, z), 0, "y and z are square");
      near(dot(z, x), 0, "z and x are square");
      near(dot(x, cross(y, z)), 1, "its determinant");
    }
  });
});

describe("what order the connectors are written in (bc, §2.7)", () => {
  /** A value with the keys of every object in it the other way round. */
  function reversed(v: unknown): unknown {
    if (Array.isArray(v)) return v.map(reversed);
    if (typeof v !== "object" || v === null) return v;
    const entries = Object.entries(v).map(([k, x]) => [k, reversed(x)] as const);
    return Object.fromEntries(entries.reverse());
  }

  it.each(ROWS)("is not the document's keys': %s", async (...row) => {
    const { raw, items, d } = await model(row);
    const turned = derive(reversed(raw), items);
    const text = (of: Derived) =>
      jsonText({
        connectors: of.connectors.map(connectorJson),
        errors: of.diagnostics.filter((x) => x.field?.startsWith("connector_sides")),
      });
    expect(text(turned)).toBe(text(d));
  });

  it("is each connection's, then its live copies', and then the next one's", async () => {
    const project = await opened(join(FIXTURES, "golden-gen", "G57"));
    const below = { type: "butt", through: "b1", ends: ["b3.b"], connector: "test-bc:B38" };
    const raw = mergePatch(project.raw, {
      bars: {
        b1: { b: [1200, 0, 0] },
        b3: { item: "test-bc:Q40", a: [20, 0, -520], b: [20, 0, 0] },
      },
      connections: { c1: { qty: 2 }, c2: below },
      patterns: {
        pt1: { template: ["b2", "b3", "c1", "c2"], along: "b1", pitch_mm: 200, count: 3 },
      },
    });
    for (const document of [raw, reversed(raw)]) {
      expect(derive(document, project.items).connectors.map((c) => c.id)).toEqual([
        ...["c1.k1", "c1.k2", "c1@1.k1", "c1@1.k2", "c1@2.k1", "c1@2.k2"],
        ...["c2.k1", "c2@1.k1", "c2@2.k1"],
      ]);
    }
  });

  // Each of these documents names a connection only in another's `held_by`.
  const OWN = ROWS.filter(([name]) => /^golden-gen\/G5[2-7]\b/.test(name));

  it.each(OWN)("changes no certain place when the connections' ids do: %s", async (...row) => {
    const { raw, items, d } = await model(row);
    type Conns = Record<string, { held_by?: string }>;
    const { connections = {}, ...rest } = raw as { connections?: Conns };
    expect(JSON.stringify(rest)).not.toMatch(/"c\d+["@.]/);
    const ids = Object.keys(connections).sort();
    const to = new Map(ids.map((id, i) => [id, ids.at(-1 - i) as string]));
    const other = derive(
      {
        ...rest,
        connections: Object.fromEntries(
          Object.entries(connections).map(([id, c]) => [
            to.get(id),
            c.held_by === undefined ? c : { ...c, held_by: to.get(c.held_by) },
          ]),
        ),
      },
      items,
    );
    /** Every place that isn't a guess, by its own end, in an order that no id gives. */
    const certain = (of: Derived) =>
      of.connectors
        .flatMap((c) => {
          if (c.status !== "placed") return [];
          const { item, end, at_mm, pose, side, by } = connectorJson(c) as Record<string, unknown>;
          return [jsonText({ end, item, at_mm, pose, side, by })];
        })
        .sort();
    expect(certain(other)).toEqual(certain(d));
    expect(other.connectors.length).toBe(d.connectors.length);
  });

  it("has joints to exchange, with certain places to keep", async () => {
    const several = await Promise.all(
      OWN.map(async (row) => {
        const { raw, d } = await model(row);
        const { connections } = raw as { connections: object };
        const kept = d.connectors.filter((c) => c.status === "placed").length;
        return Object.keys(connections).length > 1 && kept > 0;
      }),
    );
    expect(several.filter(Boolean).length).toBeGreaterThan(5);
  });
});

describe("what a bracket needs to be placed (bc, §2.1)", () => {
  let project: OpenedProject;
  let bracket: ConnectorItem;
  beforeAll(async () => {
    project = await opened(join(FIXTURES, "golden-gen", "G57"));
    const found = project.items.item("test-bc:B38");
    if (!found.ok || found.item.kind !== "connector") throw new Error("B38 is no connector");
    bracket = found.item;
  });

  /** Everything made from G57 with its B38 changed: its records, and all the rest. */
  function made(item: ConnectorItem) {
    const items: ItemSource = {
      ...project.items,
      item: (ref) => {
        const found = project.items.item(ref);
        return ref === "test-bc:B38" && found.ok ? { ...found, item } : found;
      },
    };
    const derived = derive(project.raw, items);
    const cuts = cutList({ derived, items });
    const bill = bom({ derived, items });
    const { connectors, ...rest } = derivedJson(derived);
    const diagnostics = [...derived.diagnostics, ...cuts.diagnostics, ...bill.diagnostics];
    return {
      how: derived.connectors.map((c) => c.status),
      rest: {
        derived: rest,
        cuts,
        bill,
        sheet: machiningSheet({ derived, items, bom: bill, cutList: cuts }),
        order: order({
          derived,
          items,
          bom: bill,
          cutList: cuts,
          diagnostics,
          asOf: "2026-11-30",
        }),
      },
      hardware: derived.hardware.map((h) => `${h.qty} ${h.item}`),
    };
  }

  it("changes nothing that is bought or made, unless it brings fasteners", () => {
    const { mounts = [], bbox_mm: _box, ...bare } = bracket;
    const without = made(bare);
    const placed = made(bracket);
    expect(without.how).toEqual(["unplaced"]);
    expect(placed.how).toEqual(["placed"]);
    expect(placed.rest).toEqual(without.rest);
    expect(placed.hardware).toEqual(["1 test-bc:B38"]);

    // The control: with fasteners, the same comparison finds them.
    const fasteners = { s40q: [{ item: "SCR-M8x16", qty: 1 }] };
    const held = made({ ...bracket, mounts: mounts.map((m) => ({ ...m, fasteners })) });
    expect(held.how).toEqual(["placed"]);
    expect(held.hardware).toEqual(["1 test-bc:B38", "1 test-bc:SCR-M8x16", "1 test-bc:SCR-M8x16"]);
    expect(held.rest.derived).not.toEqual(placed.rest.derived);
    expect(held.rest.bill).not.toEqual(placed.rest.bill);
    expect(held.rest.order).not.toEqual(placed.rest.order);
  });
});
