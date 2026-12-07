import { join } from "node:path";
import { type GLTF, GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { beforeAll, describe, expect, it } from "vitest";
import { BUILTIN_DIR, openCatalog } from "#catalog/open.ts";
import { connectorDrawing } from "#core/connector-shape.ts";
import { mountSets, refIn } from "#core/derive/mount-sets.ts";
import { compareIds } from "#core/ids.ts";
import type { ItemSource } from "#core/items.ts";
import { pinLock } from "#core/lock/pin.ts";
import { documentRefs } from "#core/lock/refs.ts";
import type { Lock } from "#core/lock/schema.ts";
import { lockItems } from "#core/lock/source.ts";
import { openProject } from "#core/project/open.ts";
import { deriveOutputs } from "#core/revision/outputs.ts";
import { FIXTURES, mergePatch, readJson } from "#core/testing.ts";
import { meshDisplay } from "../mesh/display.ts";
import { modelBodies, modelExtent } from "../mesh/extent.ts";
import type { ConnectorJson } from "../mesh/model.ts";
import type { GltfNode, GltfScene } from "./glb.ts";
import { glbScene } from "./model.ts";
import { projectGlb } from "./project.ts";

/**
 * The butts' connectors in the display model and the GLB, from the records derive gives (bc, §8
 * and §9). What must be there comes from the records worked out by hand in G52 to G57, and, for
 * Forseti's items and a context joint, from the layout below. G57 has a parametric and an
 * estimated shape, from test items, as no Forseti item has a shape. G55 and G57 have a seated pin
 * with no drawing. `glb.test.ts` covers with sample records what none of these has, such as ids
 * past 9.
 */

const AS_OF = "2026-11-26";

/** A project's model and scene, and the same with no connector records at all. */
function exported(raw: unknown, items: ItemSource, lock?: Lock) {
  const { derived, outputs } = deriveOutputs({
    raw,
    items,
    asOf: AS_OF,
    ...(lock ? { lock } : {}),
  });
  const input = { items, stamp: {}, generator: "test", name: "records" };
  const none = { ...derived, connectors: [] };
  return {
    derived,
    outputs,
    none,
    after: glbScene({ ...input, derived, outputs }),
    before: glbScene({
      ...input,
      derived: none,
      outputs: { ...outputs, derived: { ...outputs.derived, connectors: [] } },
    }),
  };
}
type Exported = ReturnType<typeof exported>;

const connectorNodes = (scene: GltfScene) =>
  scene.nodes.filter((n) => n.extras?.kind === "connector");

/** The parts of placed connectors' fastener sets: fasteners that name their connector. */
const setNodes = (scene: GltfScene) =>
  scene.nodes.filter((n) => n.extras?.kind === "fastener" && n.extras.connector !== undefined);

/** What a node says of its connector. */
const told = (n: GltfNode) => ({
  name: n.name,
  matrix: n.matrix,
  id: n.extras?.id,
  connection: n.extras?.connection,
  item: n.extras?.item,
  fidelity: n.extras?.fidelity,
  placed_by: n.extras?.placed_by,
});

/** The nodes that records worked out by hand call for: the placed ones that have a drawing. */
const calledFor = (records: readonly ConnectorJson[]) =>
  records.flatMap((r) => {
    if (r.status !== "placed" || r.fidelity === "none") return [];
    const { x, y, z, origin } = r.pose;
    return [
      {
        name: `${r.id} ${r.item}`,
        // The columns are x, y, z and the origin.
        matrix: [...x, 0, ...y, 0, ...z, 0, ...origin, 1],
        id: r.id,
        connection: r.connection,
        item: r.item,
        fidelity: r.fidelity,
        placed_by: r.by,
      },
    ];
  });

/**
 * Connectors only add nodes, after the rest: their own and their sets' parts, `parts` of them
 * (none unless the case says). Every body and bbox() stay as they were.
 */
function expectOnlyAdded({ derived, none, before, after }: Exported, items: ItemSource, parts = 0) {
  expect(setNodes(after)).toHaveLength(parts);
  const added = connectorNodes(after).length + parts;
  const [root, ...nodes] = before.nodes;
  const [rootAfter, ...nodesAfter] = after.nodes;
  expect(connectorNodes(before)).toEqual([]);
  expect(setNodes(before)).toEqual([]);
  expect(nodesAfter).toHaveLength(nodes.length + added);
  expect(nodesAfter.slice(0, nodes.length)).toEqual(nodes);
  expect(rootAfter).toEqual({
    ...root,
    children: [
      ...(root?.children ?? []),
      ...Array.from({ length: added }, (_, i) => nodes.length + 1 + i),
    ],
  });
  for (const key of ["meshes", "materials"] as const) {
    expect(after[key].slice(0, before[key].length)).toEqual(before[key]);
  }
  expect(modelBodies(derived, items)).toEqual(modelBodies(none, items));
  expect(modelExtent(derived, items)).toEqual(modelExtent(none, items));
}

interface Golden {
  expect: { connectors: ConnectorJson[] };
  cases?: { name: string; patch: unknown; expect: { connectors: ConnectorJson[] } }[];
}
const GOLDENS = ["G52", "G53", "G54", "G55", "G56", "G57"].map((id) => {
  const dir = join(FIXTURES, "golden-gen", id);
  const golden = readJson(join(dir, "expected.json")) as Golden;
  return { id, dir, golden };
});
const CASES = GOLDENS.flatMap(({ id, dir, golden }) => [
  { name: id, dir, patch: {}, records: golden.expect.connectors },
  ...(golden.cases ?? []).map((c) => ({
    name: `${id}, ${c.name}`,
    dir,
    patch: c.patch,
    records: c.expect.connectors,
  })),
]);

describe("real connector records in the display model and the GLB (bc)", () => {
  it("are of every kind but context, in the cases worked out by hand", () => {
    const kinds = CASES.flatMap(({ records }) =>
      records.map((r) =>
        r.status === "placed"
          ? `placed ${r.by}`
          : r.status === "assumed"
            ? `assumed ${r.why}`
            : "unplaced",
      ),
    );
    expect([...new Set(kinds)].sort()).toEqual([
      "assumed clearance",
      "assumed conflict",
      "assumed sides",
      "placed chosen",
      "placed fit",
      "placed seat",
      "unplaced",
    ]);
    expect(CASES.some(({ records }) => records.some((r) => r.context))).toBe(false);
  });

  it.each(CASES.map((c) => [c.name, c] as const))(
    "are exported only where they are placed, with nothing else changed: %s",
    async (_, { dir, patch, records }) => {
      const project = await openProject(dir);
      expect(project.diagnostics).toEqual([]);
      const { items } = project;
      const ex = exported(mergePatch(project.raw, patch), items);
      expect(connectorNodes(ex.after).map(told)).toEqual(calledFor(records));
      expectOnlyAdded(ex, items);
      // Every item with a drawing is in the display, once, whether or not it has a pose.
      const drawn = new Map(
        records.flatMap((r) => (r.fidelity === "none" ? [] : [[r.item, r.fidelity] as const])),
      );
      const display = meshDisplay(ex.derived, items).connectors;
      expect(Object.entries(display).map(([id, d]) => [id, d.fidelity])).toEqual(
        [...drawn].sort(([a], [b]) => compareIds(a, b)),
      );
    },
  );
});

describe("a pin that has a box, but no shape of its own (bc, §2.5)", () => {
  const id = "test-bc:QC40-FAR-NOK";
  const name = "G55, a head on the far face, its height not given";
  let items: ItemSource;
  let ex: Exported;
  beforeAll(async () => {
    const found = CASES.find((c) => c.name === name);
    if (!found) throw new Error(`there is no case "${name}"`);
    const project = await openProject(found.dir);
    expect(project.diagnostics).toEqual([]);
    // The box is made up, and only here: the case's pin has none.
    const bbox_mm = [
      [-9, -9, -5],
      [9, 9, 60],
    ];
    items = {
      ...project.items,
      item: (ref) => {
        const its = project.items.item(ref);
        if (ref !== id || !its.ok) return its;
        return { ...its, item: { ...its.item, bbox_mm } } as typeof its;
      },
    };
    ex = exported(mergePatch(project.raw, found.patch), items);
    // It is placed, so only its drawing can keep it out of what follows.
    expect(ex.derived.connectors).toMatchObject([{ item: id, status: "placed", by: "seat" }]);
  });

  it("has no drawing in the display model", () => {
    expect(meshDisplay(ex.derived, items).connectors).toEqual({});
  });

  it("has no node in the GLB", () => {
    expect(connectorNodes(ex.after)).toEqual([]);
    expectOnlyAdded(ex, items);
  });
});

/**
 * A 2400 rail with four posts on it, and a context rail with a context post. A CT100-388's far
 * hole is 90 from its heel, so on a post 100 from the rail's end it can only stand on the other
 * side.
 */
const FORSETI = {
  schema: "alukit.project/1",
  name: "Forseti's connectors",
  catalogs: ["forseti"],
  currency: "BRL",
  bars: {
    b1: { item: "forseti:PF40-01", a: [0, 0, 0], b: [2400, 0, 0] },
    b2: { item: "forseti:PF40-01", a: [2300, 0, 0], b: [2300, 0, 600] },
    b3: { item: "forseti:PF40-01", a: [1200, 0, 0], b: [1200, 0, 600] },
    b4: { item: "forseti:PF30-01", a: [600, 0, 0], b: [600, 0, 600] },
    b5: { item: "forseti:PF40-01", a: [1800, 0, 0], b: [1800, 0, 600] },
    b6: { item: "forseti:PF40-01", a: [0, 3000, 0], b: [1000, 3000, 0], context: true },
    b7: { item: "forseti:PF40-01", a: [900, 3000, 0], b: [900, 3000, 600], context: true },
  },
  connections: {
    c1: { type: "butt", through: "b1", ends: ["b2.a"], connector: "forseti:CT100-388" },
    c2: { type: "butt", through: "b1", ends: ["b3.a"], connector: "forseti:CT100-388" },
    c3: { type: "butt", through: "b1", ends: ["b4.a"], connector: "forseti:CT100-388" },
    c4: { type: "butt", through: "b1", ends: ["b5.a"], connector: "forseti:CN40-01" },
    c5: { type: "butt", through: "b6", ends: ["b7.a"], connector: "forseti:CT100-388" },
  },
};

describe("Forseti's own connectors in the display model and the GLB (bc)", () => {
  let lock: Lock;
  let items: ItemSource;
  let ex: Exported;
  beforeAll(async () => {
    const opened = await openCatalog(join(BUILTIN_DIR, "forseti"), { cwd: BUILTIN_DIR });
    const pinned = pinLock(opened.set, documentRefs(FORSETI), undefined, { kind: "refresh" });
    expect(pinned.missing).toEqual([]);
    lock = pinned.lock;
    items = lockItems(lock);
    ex = exported(FORSETI, items, lock);
  });

  it("gives a record of each kind: placed, assumed, unplaced, a pin and context", () => {
    expect(
      ex.derived.connectors.map((c) => [
        c.id,
        c.item,
        c.fidelity,
        c.status,
        c.status === "placed" ? c.by : c.status === "assumed" ? c.why : c.reason,
        c.context,
      ]),
    ).toEqual([
      ["c1.k1", "forseti:CT100-388", "estimated", "placed", "fit", undefined],
      ["c2.k1", "forseti:CT100-388", "estimated", "assumed", "sides", undefined],
      ["c3.k1", "forseti:CT100-388", "estimated", "unplaced", "fit", undefined],
      ["c4.k1", "forseti:CN40-01", "partial", "placed", "seat", undefined],
      ["c5.k1", "forseti:CT100-388", "estimated", "placed", "fit", true],
    ]);
  });

  it("shows each item's drawing once: CT100's estimated L shape, and CN40-01's partial pin", () => {
    const display = meshDisplay(ex.derived, items).connectors;
    expect(Object.keys(display).sort()).toEqual(["forseti:CN40-01", "forseti:CT100-388"]);
    for (const [id, drawing] of Object.entries(display)) {
      const found = items.item(id);
      if (!found.ok || found.item.kind !== "connector") throw new Error(`no connector ${id}`);
      expect(drawing, id).toEqual(connectorDrawing(found.item));
    }
    expect(display["forseti:CT100-388"]).toMatchObject({
      fidelity: "estimated",
      shape: { kind: "angle" },
    });
    expect(display["forseti:CN40-01"]).toMatchObject({
      fidelity: "partial",
      shape: { kind: "pin" },
    });
  });

  it("exports the three placed ones, on the faces that the layout gives by hand", () => {
    const nodes = connectorNodes(ex.after);
    expect(nodes.map((n) => [n.extras?.id, n.extras?.fidelity, n.extras?.placed_by])).toEqual([
      ["c1.k1", "estimated", "fit"],
      ["c4.k1", "partial", "seat"],
      ["c5.k1", "estimated", "fit"],
    ]);
    // On each post's −x side, its heel on the rail's top: x is −X, y is −Y and z is Z.
    const facing = [-1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0];
    expect(nodes[0]?.matrix).toEqual([...facing, 2280, 0, 20, 1]);
    expect(nodes[2]?.matrix).toEqual([...facing, 880, 3000, 20, 1]);
    // The pin is where derive seated it, along the post's centre line.
    const pin = ex.derived.connectors.find((c) => c.id === "c4.k1");
    if (pin?.status !== "placed") throw new Error("the pin is not placed");
    expect(pin.neck).toBeGreaterThan(0);
    expect(nodes[1]?.matrix?.slice(12, 14)).toEqual([1800, 0]);
    // Each placed bracket's fastener sets: at each mount hole, one node per part of the set its
    // item keys by its joint's system, washers as many times as the set has them. Both joints'
    // bars are PF40-01s, base 40 channel 8. The pin has no legs, so no set.
    const want = nodes.flatMap((n) => {
      const id = n.extras?.id as string;
      const connection = n.extras?.connection as keyof typeof FORSETI.connections;
      const found = items.item(FORSETI.connections[connection].connector);
      if (!found.ok || found.item.kind !== "connector") throw new Error(`${id} has no item`);
      if (found.item.shape?.kind !== "angle") return [];
      const { item } = found;
      return mountSets(item, "forseti", ["forseti:s40-c8"]).flatMap((set, m) =>
        (item.mounts?.[m]?.holes ?? []).flatMap(() =>
          (set?.entries ?? []).flatMap((e) => {
            // A set with a sleeve draws none (`fastener-sets.ts`); these sets have no sleeve.
            if ("inside" in e) throw new Error(`${id}'s set has a sleeve, ${e.item}`);
            return Array.from({ length: e.qty }, () => ({
              kind: "fastener",
              connection,
              connector: id,
              item: refIn(e.item, "forseti"),
              ...(n.extras?.context ? { context: true } : {}),
            }));
          }),
        ),
      );
    });
    const key = (x: { connector?: unknown; item?: unknown }) => `${x.connector} ${x.item}`;
    const sets = setNodes(ex.after);
    expect(want).toHaveLength(32);
    expect(
      sets
        .map((s) => {
          const { kind, connection, connector, item, context } = s.extras ?? {};
          return { kind, connection, connector, item, ...(context ? { context } : {}) };
        })
        .sort((a, b) => key(a).localeCompare(key(b))),
    ).toEqual(want.sort((a, b) => key(a).localeCompare(key(b))));
    expectOnlyAdded(ex, items, want.length);
  });

  it("gives the built ones the SKU in the order, and the context one none", () => {
    const lines = (ex.outputs.order.suppliers ?? []).flatMap((s) => s.lines);
    const skuOf = (item: string) => lines.find((l) => l.item === item)?.sku;
    expect(skuOf("forseti:CT100-388")).toBeDefined();
    expect(skuOf("forseti:CN40-01")).toBeDefined();
    const [bracket, pin, context] = connectorNodes(ex.after).map((n) => n.extras);
    expect(bracket).toMatchObject({ sku: skuOf("forseti:CT100-388") });
    expect(pin).toMatchObject({ sku: skuOf("forseti:CN40-01") });
    expect(context).toMatchObject({ context: true });
    expect(context).not.toHaveProperty("sku");
    expect(bracket).not.toHaveProperty("context");
  });

  it("reaches another program through the project's own export", async () => {
    const { bytes, scene } = projectGlb({
      raw: FORSETI,
      lock,
      items,
      version: "0.0.0",
      git: null,
      asOf: AS_OF,
    });
    expect(connectorNodes(scene)).toEqual(connectorNodes(ex.after));
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const gltf = await new Promise<GLTF>((resolve, reject) => {
      new GLTFLoader().parse(buffer as ArrayBuffer, "", resolve, reject);
    });
    const shown = (gltf.scene.children[0]?.children ?? []).filter(
      (o) => o.userData.kind === "connector",
    );
    expect(shown.map((o) => [o.userData.name, o.userData.fidelity, o.userData.context])).toEqual([
      ["c1.k1 forseti:CT100-388", "estimated", undefined],
      ["c4.k1 forseti:CN40-01", "partial", undefined],
      ["c5.k1 forseti:CT100-388", "estimated", true],
    ]);
  });
});
