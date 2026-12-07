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

/** A post standing on a rail, both of `bar`, joined by one `connector`. */
function post(bar: string, connector: string, half: number) {
  const doc = {
    schema: "alukit.project/1",
    name: "a post on a rail",
    catalogs: ["forseti"],
    currency: "BRL",
    defaults: { bar: { item: `forseti:${bar}`, opt: { finish: "anodised" } } },
    bars: {
      b1: { a: [0, 0, 0], b: [1000, 0, 0] },
      b2: { a: [500, 0, half], b: [500, 0, 600] },
    },
    connections: {
      c1: { type: "butt", through: "b1", ends: ["b2.a"], connector: `forseti:${connector}` },
    },
  };
  const derived = derive(doc, items);
  const display = meshDisplay(derived, items);
  return { derived, display };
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
    const [r] = posed(derived.connectors);
    if (!r) throw new Error("CT38-08 has no pose");
    const pose = frameMatrix(r.pose.x, r.pose.y, r.pose.z, r.pose.origin);
    const sets = setsOf(display, r.id);
    for (const h of sets.holes) {
      const bar = derived.bars.get(h.mount === 0 ? "b1" : "b2");
      if (!bar) throw new Error("no bar");
      const t = bar.placed.frame.t;
      const head = h.parts[0];
      if (head?.shape.kind !== "hammer-screw") throw new Error("no hammer screw first");
      const world = mulMatrix(pose, fastenerPartMatrix(h, head));
      const axis = (k: 0 | 1 | 2): V3 => [
        world[4 * k] as number,
        world[4 * k + 1] as number,
        world[4 * k + 2] as number,
      ];
      // Its long side square to the bar's axis, so it locks across the groove; its width along it.
      expect(Math.abs(dot(axis(0), t))).toBeLessThan(1e-9);
      expect(Math.abs(dot(axis(1), t))).toBeCloseTo(1, 9);
      // Its bearing face 3.79 under the bar's face, where the hole's centre lies.
      const centre = applyMatrix(pose, h.origin);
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
    }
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
