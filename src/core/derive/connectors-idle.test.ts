import { join, relative } from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConnectorItem } from "#catalog/schema/items.ts";
import { type OpenedProject, openProject } from "../project/open.ts";
import { FIXTURES, fixtureProjects, mergePatch } from "../testing.ts";
import { type DerivedBar, derive } from "./derive.ts";

/**
 * What placing the butts' connectors builds (the butt connectors plan, §6): nothing for a project
 * where none has a body, and otherwise only what is asked for, once however many butts ask.
 * These are counts, so no load on the machine changes them; what it all costs is timed elsewhere.
 * They are in a file of their own, since a mock is its whole file's.
 */

/** Indexes made, items whose shape was read and how often, and members' boxes worked out. */
const built = vi.hoisted(() => ({ indexes: 0, shapes: new Set<unknown>(), reads: 0, boxes: 0 }));

vi.mock("./connector-index.ts", async (original) => {
  const real = await original<typeof import("./connector-index.ts")>();
  return {
    ...real,
    BoxIndex: new Proxy(real.BoxIndex, {
      construct(of, args: []) {
        built.indexes++;
        return new of(...args);
      },
    }),
  };
});

vi.mock("../connector-shape.ts", async (original) => {
  const real = await original<typeof import("../connector-shape.ts")>();
  const read = <T>(of: (item: ConnectorItem) => T) => {
    return (item: ConnectorItem): T => {
      built.shapes.add(item);
      built.reads++;
      return of(item);
    };
  };
  return {
    ...real,
    connectorDrawing: read(real.connectorDrawing),
    cornerPlanes: read(real.cornerPlanes),
  };
});

vi.mock("./convex.ts", async (original) => {
  const real = await original<typeof import("./convex.ts")>();
  return {
    ...real,
    barWorldBox: (bar: DerivedBar) => {
      built.boxes++;
      return real.barWorldBox(bar);
    },
  };
});

beforeEach(() => {
  built.indexes = 0;
  built.shapes.clear();
  built.reads = 0;
  built.boxes = 0;
});

const counts = () => ({ indexes: built.indexes, shapes: built.shapes.size, boxes: built.boxes });

const PROJECTS = [
  ...fixtureProjects(),
  ...["ends", "lattice", "move"].map((name) => join(FIXTURES, "ux", name)),
];

describe("placing a project's connectors (bc, §6)", () => {
  const idle: string[] = [];
  const busy: string[] = [];

  it.each(PROJECTS.map((dir) => [relative(FIXTURES, dir), dir]))(
    "builds nothing where no butt has one, and reads its shape where one does: %s",
    async (name, dir) => {
      const project = await openProject(dir);
      const { connectors } = derive(project.raw, project.items);
      if (connectors.length === 0) {
        idle.push(name);
        expect(counts()).toEqual({ indexes: 0, shapes: 0, boxes: 0 });
        expect(built.reads).toBe(0);
      } else {
        busy.push(name);
        expect(built.shapes.size).toBe(new Set(connectors.map((c) => c.item)).size);
      }
    },
  );

  it("has projects of both kinds", () => {
    expect(idle.length).toBeGreaterThan(20);
    expect(busy).toEqual([
      ...["cart", "golden-gen/G30", "golden-gen/G31", "golden-gen/G47", "golden-gen/G49"],
      ...["golden-gen/G50", "golden-gen/G52", "golden-gen/G53", "golden-gen/G54"],
      ...["golden-gen/G55", "golden-gen/G56", "golden-gen/G57"],
    ]);
  });
});

describe("placing the connectors of one rail's posts (bc, §6)", () => {
  let project: OpenedProject;
  beforeAll(async () => {
    project = await openProject(join(FIXTURES, "golden-gen", "G57"));
  });

  const c1 = (more: object) => ({ connections: { c1: more } });
  const mid = { bars: { b2: { a: [300, 0, 0], b: [300, 0, 520] } } };
  const post = (x: number) => ({ item: "test-bc:Q40", a: [x, 0, 0], b: [x, 0, 520] });
  const butt = (end: string) => ({
    type: "butt",
    through: "b1",
    ends: [end],
    connector: "test-bc:B38",
  });

  // G57's rail and post have one place. Every bar is a member, whether or not it is a joint's.
  it.each<[string, object, { indexes: number; shapes: number; boxes: number }]>([
    ["no connector", c1({ connector: null }), { indexes: 0, shapes: 0, boxes: 0 }],
    [
      "a side named where there is no connector, which is an error",
      c1({ connector: null, connector_sides: { "b2.a": ["+x"] } }),
      { indexes: 0, shapes: 0, boxes: 0 },
    ],
    [
      "a joint recipe, which has no body",
      c1({ connector: "test-bc:R-HOLD" }),
      { indexes: 0, shapes: 0, boxes: 0 },
    ],
    ["a pin", c1({ connector: "test-bc:QC40" }), { indexes: 0, shapes: 1, boxes: 0 }],
    ["no rule", c1({ connector: "test-bc:PLATE" }), { indexes: 0, shapes: 1, boxes: 0 }],
    [
      "a bracket with no side",
      { bars: { b2: { roll_deg: 30 } } },
      { indexes: 0, shapes: 1, boxes: 0 },
    ],
    [
      "a bracket with no groove for it",
      { bars: { b2: { a: [20, 5, 0], b: [20, 5, 520] } } },
      { indexes: 0, shapes: 1, boxes: 0 },
    ],
    // The members' index, and each member's box.
    ["a bracket with one place", {}, { indexes: 1, shapes: 1, boxes: 2 }],
    // And the index of the places, which two or more need.
    ["a bracket with two places", mid, { indexes: 2, shapes: 1, boxes: 2 }],
    // Both once, however many butts there are.
    [
      "three brackets with places of their own",
      {
        bars: { b1: { b: [1200, 0, 0] }, b3: post(500), b4: post(900) },
        connections: { c2: butt("b3.a"), c3: butt("b4.a") },
      },
      { indexes: 2, shapes: 1, boxes: 4 },
    ],
  ])("builds only what is asked for: %s", (_name, patch, want) => {
    const d = derive(mergePatch(project.raw, patch), project.items);
    expect(counts()).toEqual(want);
    expect(d.connectors.length > 0).toBe(want.shapes > 0);
  });

  it("reads an item as often for three butts as for one", () => {
    derive(project.raw, project.items);
    const once = built.reads;
    expect(once).toBeGreaterThan(0);
    built.reads = 0;
    const three = {
      bars: { b1: { b: [1200, 0, 0] }, b3: post(500), b4: post(900) },
      connections: { c2: butt("b3.a"), c3: butt("b4.a") },
    };
    const d = derive(mergePatch(project.raw, three), project.items);
    expect(d.connectors.length).toBe(3);
    expect(built.reads).toBe(once);
  });
});
