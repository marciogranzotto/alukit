import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { BUILTIN_DIR, openCatalog } from "#catalog/open.ts";
import { derive } from "#core/derive/derive.ts";
import type { ConnectorInstance } from "#core/derive/types.ts";
import { catalogItems, type ItemSource } from "#core/items.ts";
import { dot, type V3 } from "#core/vec.ts";
import { applyMatrix, frameMatrix, mulMatrix } from "./data.ts";
import { meshDisplay } from "./display.ts";
import { fastenerMesh, fastenerPartMatrix } from "./fasteners.ts";
import type { ViewConnectorFasteners } from "./model.ts";

/**
 * The fastener sets drawn at a butt's brackets' mount holes (2026-12-07): which set, from the
 * vendor's kits, how it stacks from the groove out, and where it stands against the bar's groove.
 * Built with the real Forseti catalog; the lengths beside each expectation are its items' and its
 * grooves', read from catalogs/forseti.
 */

let items: ItemSource;
beforeAll(async () => {
  items = catalogItems((await openCatalog(join(BUILTIN_DIR, "forseti"), { cwd: BUILTIN_DIR })).set);
});

/** Two bars of `bar`, the second's end a butting into the first, joined by one `connector`. */
function joint(bar: string, connector: string, b1: [V3, V3], b2: [V3, V3]) {
  const doc = {
    schema: "alukit.project/1",
    name: "a butt",
    catalogs: ["forseti"],
    currency: "BRL",
    defaults: { bar: { item: `forseti:${bar}`, opt: { finish: "anodised" } } },
    bars: { b1: { a: b1[0], b: b1[1] }, b2: { a: b2[0], b: b2[1] } },
    connections: {
      c1: { type: "butt", through: "b1", ends: ["b2.a"], connector: `forseti:${connector}` },
    },
  };
  const derived = derive(doc, items);
  const display = meshDisplay(derived, items);
  return { derived, display };
}

/** A post standing on a rail, both of `bar`: the rail runs through. */
const post = (bar: string, connector: string, half: number) =>
  joint(
    bar,
    connector,
    [
      [0, 0, 0],
      [1000, 0, 0],
    ],
    [
      [500, 0, half],
      [500, 0, 600],
    ],
  );

/** A rail butting into the side of a post, both of `bar`: the post runs through. */
const rail = (bar: string, connector: string, half: number) =>
  joint(
    bar,
    connector,
    [
      [0, 0, 0],
      [0, 0, 600],
    ],
    [
      [half, 0, 300],
      [800, 0, 300],
    ],
  );

type Derived = ReturnType<typeof post>["derived"];
type Bar = NonNullable<ReturnType<Derived["bars"]["get"]>>;

/**
 * Which of the joint's bars a point of a leg's mounting face lies on, its outward normal `out`:
 * the one with a face through it, facing that way, and the point within the face. Worked here
 * from the bars' own boxes, apart from the code under test.
 */
function bearsOn(derived: Derived, p: V3, out: V3): Bar {
  const on = [...derived.bars.values()].filter((b) => {
    const { A, B, frame, box } = b.placed;
    const len = B ? Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]) : undefined;
    const { t, x, y } = frame;
    const d: V3 = [p[0] - A[0], p[1] - A[1], p[2] - A[2]];
    const [s, lx, ly] = [dot(d, t), dot(d, x), dot(d, y)];
    const along = s > -1e-6 && (len === undefined || s < len + 1e-6);
    const faces: [V3, boolean][] = [
      [x, Math.abs(lx - box.x1) < 1e-6 && ly > box.y0 && ly < box.y1],
      [[-x[0], -x[1], -x[2]], Math.abs(lx - box.x0) < 1e-6 && ly > box.y0 && ly < box.y1],
      [y, Math.abs(ly - box.y1) < 1e-6 && lx > box.x0 && lx < box.x1],
      [[-y[0], -y[1], -y[2]], Math.abs(ly - box.y0) < 1e-6 && lx > box.x0 && lx < box.x1],
    ];
    return along && faces.some(([n, at]) => at && dot(n, out) > 1 - 1e-9);
  });
  if (on.length !== 1) throw new Error(`the point lies on ${on.length} bars' faces`);
  return on[0] as Bar;
}

/**
 * Each hole's hammer screw against the groove of the bar its leg bears on: across the groove,
 * its bearing face under the lips, its head within the chamber, its shank through leg and nut.
 */
function expectAgainstGrooves(derived: Derived, display: ReturnType<typeof post>["display"]) {
  const records = posed(derived.connectors);
  expect(records.length).toBeGreaterThan(0);
  const bars = new Set<string>();
  for (const r of records) {
    const pose = frameMatrix(r.pose.x, r.pose.y, r.pose.z, r.pose.origin);
    for (const h of setsOf(display, r.id).holes) {
      const head = h.parts[0];
      if (head?.shape.kind !== "hammer-screw") throw new Error("no hammer screw first");
      const world = mulMatrix(pose, fastenerPartMatrix(h, head));
      const axis = (k: 0 | 1 | 2): V3 => [
        world[4 * k] as number,
        world[4 * k + 1] as number,
        world[4 * k + 2] as number,
      ];
      const centre = applyMatrix(pose, h.origin);
      const bar = bearsOn(derived, centre, axis(2));
      bars.add(bar.placed.id);
      const t = bar.placed.frame.t;
      // Its long side square to the bar's axis, so it locks across the groove; its width along it.
      expect(Math.abs(dot(axis(0), t))).toBeLessThan(1e-9);
      expect(Math.abs(dot(axis(1), t))).toBeCloseTo(1, 9);
      // Its bearing face 3.79 under the bar's face, where the hole's centre lies.
      const bearing = applyMatrix(world, [0, 0, 0]);
      const z = axis(2);
      expect(
        dot([centre[0] - bearing[0], centre[1] - bearing[1], centre[2] - bearing[2]], z),
      ).toBeCloseTo(3.79, 9);
      // The head fits the chamber: 16 long within its 22.01, and 3.79 + 4.5 deep within its 9.99.
      const groove = bar.placed.item.grooves[0];
      expect(head.shape.head_l).toBeLessThanOrEqual(groove?.undercut_mm ?? 0);
      expect(3.79 + head.shape.head_h).toBeLessThanOrEqual(groove?.depth_mm ?? 0);
      // Its shank reaches through the leg and the nut: 20 from the bearing face, past 9.1 + 6.4.
      expect(head.shape.len - 3.79).toBeGreaterThanOrEqual(9.1 + 6.4);
      // The rest stand on the leg, out of the bar, from the leg's face up.
      for (const p of h.parts.slice(1)) expect(p.at_mm).toBeGreaterThanOrEqual(6);
    }
  }
  // Each bracket's two legs bear on the two bars.
  expect([...bars].sort()).toEqual(["b1", "b2"]);
}

type Sets = Extract<ViewConnectorFasteners, { holes: unknown }>;

function setsOf(display: ReturnType<typeof post>["display"], record: string): Sets {
  const s = display.connectorFasteners.find((f) => f.record === record);
  if (!s || !("holes" in s)) throw new Error(`no sets drawn at ${record}: ${JSON.stringify(s)}`);
  return s;
}

const posed = (cs: readonly ConnectorInstance[]) =>
  cs.filter(
    (c): c is Exclude<ConnectorInstance, { status: "unplaced" }> => c.status !== "unplaced",
  );

describe("a bracket's fastener sets, drawn at its mount holes", () => {
  it("are the base 40 kit's at each hole: a hammer screw under the lips, its washers and nut on the leg", () => {
    const { derived, display } = post("PF40-01", "CT38-08", 20);
    const [r] = posed(derived.connectors);
    if (!r) throw new Error("CT38-08 has no pose");
    const sets = setsOf(display, r.id);
    expect(sets.system).toBe("s40-c8");
    expect(sets.inferred).toBeUndefined();
    expect(sets.holes.map((h) => [h.mount, h.hole])).toEqual([
      [0, 0],
      [1, 0],
    ]);
    for (const h of sets.holes) {
      // c8-40's lip 3.79; the leg 6; ALM-8 1.6 and APM-8 1.5 thick.
      expect(h.parts.map((p) => [p.item, p.at_mm])).toEqual([
        ["forseti:PAM408-20", -3.79],
        ["forseti:ALM-8", 6],
        ["forseti:APM-8", 7.6],
        ["forseti:PSM-8", 9.1],
      ]);
      expect(h.parts.map((p) => p.surface)).toEqual([
        "zinc-plated",
        "zinc-plated",
        "zinc-plated",
        "zinc-plated",
      ]);
      expect(h.parts.every((p) => p.estimated === undefined)).toBe(true);
    }
  });

  it("stand against the bar's groove: the hammer head across it, under its lips and above its floor", () => {
    const { derived, display } = post("PF40-01", "CT38-08", 20);
    expectAgainstGrooves(derived, display);
  });

  // The post runs through, so a bracket's base leg bears on the rail that butts into it, and its
  // standing leg on the post: which leg bears on which bar is the pose's, not the joint's roles.
  it("stand against the groove of the bar each leg bears on, whichever bar runs through", () => {
    const { derived, display } = rail("PF40-01", "CT38-08", 20);
    expectAgainstGrooves(derived, display);
  });

  it("on base 30 are inferred, a cap screw from above into a T-nut, and say so by their hatch", () => {
    const { derived, display } = post("PF30-01", "CT38-08", 15);
    const [r] = posed(derived.connectors);
    if (!r) throw new Error("CT38-08 has no pose");
    const sets = setsOf(display, r.id);
    expect(sets.system).toBe("s30-c8");
    expect(sets.inferred).toBe(true);
    for (const h of sets.holes) {
      // PF30-01's lip, printed 2; the screw's head on the washers, 6 + 1.6 + 1.5.
      expect(h.parts.map((p) => [p.item, p.at_mm])).toEqual([
        ["forseti:ALM-8", 6],
        ["forseti:APM-8", 7.6],
        ["forseti:PCI8-16", 9.1],
        ["forseti:PRT30-08", -2],
      ]);
      expect(h.parts.every((p) => p.estimated === true)).toBe(true);
    }
  });

  it("are none for a bracket whose catalog gives no set, and the words say so", () => {
    const { derived, display } = post("PF40-01", "CT38-06", 20);
    const [r] = posed(derived.connectors);
    if (!r) throw new Error("CT38-06 has no pose");
    expect(display.connectorFasteners).toEqual([
      { record: r.id, none: "no screws drawn: the catalog gives CT38-06 no fastener sets" },
    ]);
  });

  it("make closed parts of the sizes they are given", () => {
    const { derived, display } = post("PF40-01", "CT38-08", 20);
    const [r] = posed(derived.connectors);
    if (!r) throw new Error("no pose");
    for (const p of setsOf(display, r.id).holes[0]?.parts ?? []) {
      const m = fastenerMesh(p.shape);
      expect(m.positions.length).toBeGreaterThan(0);
      expect((m.indices?.length ?? 0) % 3).toBe(0);
    }
  });
});
