import { readFileSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Box3, Matrix4, type Mesh, type Object3D, Vector3 } from "three";
import { type GLTF, GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { beforeAll, describe, expect, it } from "vitest";
import { type ConnectorItem, Item } from "#catalog/schema/items.ts";
import { type ConnectorShape, connectorDrawing } from "#core/connector-shape.ts";
import { type Derived, derive } from "#core/derive/derive.ts";
import { connectorJson, derivedJson } from "#core/derive/output.ts";
import type { ConnectorInstance } from "#core/derive/types.ts";
import type { ItemSource } from "#core/items.ts";
import { LockFile } from "#core/lock/schema.ts";
import { lockItems } from "#core/lock/source.ts";
import { openProject } from "#core/project/open.ts";
import { deriveOutputs, type Outputs } from "#core/revision/outputs.ts";
import { FIXTURES, readJson } from "#core/testing.ts";
import { capture } from "../cli/testing.ts";
import { barCorners } from "../mesh/bars.ts";
import { connectorMesh } from "../mesh/connectors.ts";
import { applyMatrix, type Mat4 } from "../mesh/data.ts";
import { meshDisplay } from "../mesh/display.ts";
import { type Extent, extentOf, modelBodies, modelExtent } from "../mesh/extent.ts";
import type { BarJson, MeshInput, PartJson, ViewSection } from "../mesh/model.ts";
import { partShape } from "../mesh/place.ts";
import { boxMesh, rodMesh } from "../mesh/solids.ts";
import { METAL, TRANSLUCENT_OPACITY } from "../mesh/style.ts";
import { type GltfMesh, type GltfNode, type GltfScene, writeGlb } from "./glb.ts";
import { glbScene } from "./model.ts";
import { projectGlb } from "./project.ts";

/**
 * The GLB writer (design §9): two exports of the cart are the same bytes, and three's own
 * `GLTFLoader` reads the file in Node with the expected node names, extras, stamp and placement:
 * Y up, in metres, at the root.
 */

const CART = join(FIXTURES, "cart");

function load(bytes: Uint8Array): Promise<GLTF> {
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return new Promise((resolve, reject) => {
    new GLTFLoader().parse(buffer as ArrayBuffer, "", resolve, reject);
  });
}

let first: Uint8Array;
let second: Uint8Array;
let gltf: GLTF;
let input: MeshInput;

beforeAll(async () => {
  const dir = await mkdtemp(join(tmpdir(), "alukit-glb-"));
  for (const name of ["a.glb", "b.glb"]) {
    const r = await capture(["export", "glb", CART, "-o", join(dir, name), "--frozen"]);
    expect(r.err).toBe("");
    expect(r.code).toBe(0);
  }
  first = new Uint8Array(readFileSync(join(dir, "a.glb")));
  second = new Uint8Array(readFileSync(join(dir, "b.glb")));
  gltf = await load(first);
  const project = await openProject(CART);
  const derived = derive(project.raw, project.items);
  const json = derivedJson(derived) as unknown as Pick<MeshInput, "bars" | "parts" | "connectors">;
  input = {
    bars: json.bars,
    parts: json.parts,
    connectors: json.connectors,
    display: meshDisplay(derived, project.items),
  };
});

/** Every node under the root, by its name as written. */
function byName(): Map<string, Object3D> {
  const root = gltf.scene.children[0] as Object3D;
  return new Map(root.children.map((c) => [c.userData.name as string, c]));
}

describe("the GLB writer (§9)", () => {
  it("writes the same bytes twice", () => {
    expect(first.length).toBeGreaterThan(1000);
    expect(Buffer.from(first).equals(Buffer.from(second))).toBe(true);
  });

  it("loads in GLTFLoader with the stamp, one root at Y up in metres, and named nodes", () => {
    const stamp = gltf.asset.extras as Record<string, unknown>;
    expect(gltf.asset.generator).toBe("AluKit 0.0.0");
    expect(stamp).toMatchObject({ alukit: "0.0.0", variant: null, revision: null });
    expect(stamp.hash).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(stamp).toHaveProperty("git");

    expect(gltf.scene.children).toHaveLength(1);
    const root = gltf.scene.children[0] as Object3D;
    expect(root.userData.name).toBe("Cart (synthetic)");
    expect(root.scale.toArray()).toEqual([0.001, 0.001, 0.001]);
    expect(root.quaternion.x).toBeCloseTo(-Math.SQRT1_2, 12);
    expect(root.quaternion.w).toBeCloseTo(Math.SQRT1_2, 12);

    const nodes = byName();
    // Every bar (pattern copies too), placed part and fastener, named <id> <label|item>: the six
    // parts are the three carriages (p1 and its pattern copies) and M6's plate, bent angle and
    // placeholder (p6, p7, p8).
    expect(Object.keys(input.display.parts)).toEqual(["p1", "p1@1", "p1@2", "p6", "p7", "p8"]);
    expect(nodes.size).toBe(Object.keys(input.bars).length + 6 + input.display.fasteners.length);
    expect(nodes.get("b1 test:TS40")?.userData).toMatchObject({
      kind: "bar",
      id: "b1",
      item: "test:TS40",
      sku: "TS40-c7",
      opt: { finish: "anodised" },
      cut_mm: 860,
    });
    expect(nodes.get("b18 steel beam")?.userData).toMatchObject({
      kind: "bar",
      id: "b18",
      item: "test-geo:RHS-100x50x4",
    });
    expect(nodes.has("b26@2 slat")).toBe(true);
    expect(nodes.get("p1 carriage")?.userData).toMatchObject({
      kind: "part",
      id: "p1",
      item: "test:CAR20",
      sku: "CAR20-1",
      opt: {},
    });
    expect(nodes.get("c23.f1 test:M10-ROD")?.userData).toMatchObject({
      kind: "fastener",
      id: "c23.f1",
      connection: "c23",
      item: "test:M10-ROD",
      cut_mm: 140,
    });
    // three keeps the written name in userData and sanitises the object's own.
    expect(nodes.get("b1 test:TS40")?.name).toBe("b1_testTS40");
  });

  it("places every bar where derive put it, converted to Y up and metres", () => {
    gltf.scene.updateMatrixWorld(true);
    const nodes = byName();
    let checked = 0;
    for (const [id, bar] of Object.entries(input.bars) as [string, BarJson][]) {
      const view = input.display.bars[id];
      if (!view) continue;
      const node = [...nodes.entries()].find(([name]) => name.split(" ")[0] === id)?.[1];
      expect(node, id).toBeDefined();
      const got = new Box3().setFromObject(node as Mesh, true);
      // The body's corners, Z up in mm, as glTF sees them: (x, z, −y) in metres.
      const corners = barCorners(bar, input.display.sections[view.section] as ViewSection, view);
      const want = new Box3();
      for (const [x, y, z] of corners)
        want.expandByPoint({ x: x / 1000, y: z / 1000, z: -y / 1000 } as never);
      for (const k of ["x", "y", "z"] as const) {
        expect(got.min[k], `${id} min ${k}`).toBeCloseTo(want.min[k], 4);
        expect(got.max[k], `${id} max ${k}`).toBeCloseTo(want.max[k], 4);
      }
      checked++;
    }
    expect(checked).toBe(Object.keys(input.bars).length);
  });

  it("exports the project's plate, bent angle and placeholder, with their holes under them", () => {
    const nodes = byName();
    const p6 = nodes.get("p6 motor plate on the back base rail") as Mesh;
    const p7 = nodes.get("p7 sensor bracket on the left top rail") as Mesh;
    const p8 = nodes.get("p8 the gear motor, on the motor plate") as Mesh;
    expect(p6.userData).toMatchObject({
      kind: "part",
      id: "p6",
      item: "project:plate-a",
      opt: {},
      shape: "plate",
    });
    expect(p7.userData).toMatchObject({
      kind: "part",
      id: "p7",
      item: "project:angle-a",
      shape: "bent-angle",
    });
    expect(p8.userData).toMatchObject({
      kind: "part",
      id: "p8",
      item: "project:motor",
      placeholder: true,
    });
    // A project item has no offer, so no SKU.
    for (const n of [p6, p7, p8]) expect(n.userData).not.toHaveProperty("sku");

    // Each mesh is the shape in the part's own frame, placed by the part's matrix (which three
    // decomposes and composes again, to a few parts in 10¹⁶).
    p6.geometry.computeBoundingBox();
    expect(p6.geometry.boundingBox?.min.toArray()).toEqual([0, 0, 0]);
    expect(p6.geometry.boundingBox?.max.toArray()).toEqual([160, 100, 8]);
    p8.geometry.computeBoundingBox();
    expect(p8.geometry.boundingBox?.min.toArray()).toEqual([-60, -45, 0]);
    expect(p8.geometry.boundingBox?.max.toArray()).toEqual([60, 45, 110]);
    for (const [id, node] of [
      ["p6", p6],
      ["p7", p7],
      ["p8", p8],
    ] as const) {
      const placed = partShape(input.parts[id] as PartJson, input.display.parts[id]);
      const got = node.matrix.toArray();
      for (const [k, x] of (placed?.matrix ?? []).entries()) {
        expect(got[k], `${id} [${k}]`).toBeCloseTo(x, 9);
      }
    }
    expect((p8.material as { transparent: boolean }).transparent).toBe(true);
    expect((p6.material as { transparent: boolean }).transparent).toBe(false);

    // Holes: one rod per drill and one per countersink or counterbore, named <part>.<hole> <rod>.
    const holes = (n: Object3D) => n.children.map((c) => c.userData.name as string);
    expect(holes(p6)).toEqual([
      "p6.h1 drill",
      "p6.h2 drill",
      "p6.h2 countersink",
      "p6.h3 drill",
      "p6.h3 counterbore",
      "p6.h4 drill",
    ]);
    expect(holes(p7)).toEqual(["p7.a1 drill", "p7.b1 drill"]);
    expect(holes(p8)).toEqual([]);
    expect(p6.children[0]?.userData).toMatchObject({
      kind: "hole",
      id: "p6.h1",
      part: "p6",
      hole: "h1",
      type: "threaded",
      rod: "drill",
      d_mm: 5,
    });
    // h1's rod stands on (20, 20) of the plate, through it: its middle is at z = 4 in the part.
    const mid = new Vector3().applyMatrix4(
      new Matrix4().multiplyMatrices(p6.matrix, (p6.children[0] as Object3D).matrix),
    );
    const want = new Vector3(20, 20, 4).applyMatrix4(p6.matrix);
    expect(mid.distanceTo(want)).toBeLessThan(1e-9);
  });

  it("holds every body bbox() measures, each with the same extent: the three agree (§4.9)", async () => {
    const raw = readJson(join(CART, "alukit.json"));
    const lock = LockFile.parse(readJson(join(CART, "alukit.lock.json")));
    const items = lockItems(lock);
    const derived = derive(raw, items);
    const { scene } = projectGlb({
      raw,
      lock,
      items,
      version: "0.0.0",
      git: null,
      asOf: "2026-11-26",
    });
    // Each top-level node's mesh under its matrix, in the model's millimetres (Z up); a part's
    // hole markers are its children and stand proud of it, so they are not bodies.
    const apply = (m: readonly number[] | undefined, p: readonly number[]) =>
      [0, 1, 2].map((r) =>
        m
          ? (m[r] as number) * (p[0] as number) +
            (m[4 + r] as number) * (p[1] as number) +
            (m[8 + r] as number) * (p[2] as number) +
            (m[12 + r] as number)
          : (p[r] as number),
      );
    const inGlb = new Map<string, { min: number[]; max: number[] }>();
    for (const i of scene.nodes[0]?.children ?? []) {
      const n = scene.nodes[i];
      // A placed connector is drawn and exported, but bbox() leaves it out (bc).
      if (n?.mesh === undefined || n.extras?.kind === "connector") continue;
      const pos = scene.meshes[n.mesh]?.data.positions as Float32Array;
      const box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
      for (let k = 0; k < pos.length; k += 3) {
        const w = apply(n.matrix, [pos[k], pos[k + 1], pos[k + 2]] as number[]);
        box.min = box.min.map((x, j) => Math.min(x, w[j] as number));
        box.max = box.max.map((x, j) => Math.max(x, w[j] as number));
      }
      inGlb.set(n.extras?.id as string, box);
    }
    const { bodies, noBox } = modelBodies(derived, items);
    expect(noBox).toEqual([]);
    // But for connectors, every node is a body and every body a node: bars, parts and fasteners.
    expect(bodies.map((b) => b.id).sort()).toEqual([...inGlb.keys()].sort());
    const kinds = new Set(bodies.map((b) => b.kind));
    expect([...kinds].sort()).toEqual(["bar", "fastener", "part"]);
    // The same extent. A part's and a fastener's to the GLB's float32 positions: both place them
    // from `derive --json`, through the same functions. A bar's to the output quantum, 0.01 mm:
    // the GLB places it from `derive --json`'s rounded points, bbox() from derive's own; its mesh
    // is its outline, whose extent is its section's box on the cart's sections.
    for (const b of bodies) {
      const want = extentOf(b.points) as Extent;
      const got = inGlb.get(b.id) as { min: number[]; max: number[] };
      const tol = b.kind === "bar" ? 0.01 : 1e-3;
      const off = (g: readonly number[], w: readonly number[]) =>
        Math.max(...[0, 1, 2].map((k) => Math.abs((g[k] as number) - (w[k] as number))));
      expect(off(got.min, want.min), `${b.id} min`).toBeLessThan(tol);
      expect(off(got.max, want.max), `${b.id} max`).toBeLessThan(tol);
    }
  });

  it("shares one mesh per section and colour among square bars", () => {
    const nodes = byName();
    const a = nodes.get("b1 test:TS40") as Mesh;
    const b = nodes.get("b2 test:TS40") as Mesh;
    expect(a.geometry).toBe(b.geometry);
  });
});

describe("solids (§8)", () => {
  /** Every triangle faces away from the solid's centre (both are convex and centred). */
  function outward(m: ReturnType<typeof boxMesh>) {
    const p = m.positions;
    const idx = m.indices as Uint32Array;
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]].map((i) => [
        p[(i as number) * 3] as number,
        p[(i as number) * 3 + 1] as number,
        p[(i as number) * 3 + 2] as number,
      ]) as [number[], number[], number[]];
      const u = [0, 1, 2].map((k) => (b[k] as number) - (a[k] as number));
      const v = [0, 1, 2].map((k) => (c[k] as number) - (a[k] as number));
      const n = [
        (u[1] as number) * (v[2] as number) - (u[2] as number) * (v[1] as number),
        (u[2] as number) * (v[0] as number) - (u[0] as number) * (v[2] as number),
        (u[0] as number) * (v[1] as number) - (u[1] as number) * (v[0] as number),
      ];
      const centroid = [0, 1, 2].map(
        (k) => ((a[k] as number) + (b[k] as number) + (c[k] as number)) / 3,
      );
      const d = n.reduce((s, x, k) => s + x * (centroid[k] as number), 0);
      expect(d).toBeGreaterThan(0);
    }
  }

  it("wind a box's and a rod's triangles outward", () => {
    outward(boxMesh([-1, -2, -3], [1, 2, 3]));
    outward(rodMesh(12));
  });

  it("write a scene with no geometry as a valid file with no buffer", async () => {
    const bytes = writeGlb({
      generator: "test",
      stamp: {},
      name: "empty",
      roots: [0],
      nodes: [{ name: "root" }],
      meshes: [],
      materials: [],
    });
    const g = await load(bytes);
    expect(g.scene.children[0]?.userData.name).toBe("root");
  });
});

describe("the butts' connectors in the GLB (bc, §9)", () => {
  const src = (v: number) => ({ v, src: "src" });
  const est = (v: number) => ({ v, src: "est", low: v - 0.1, high: v + 0.1, note: "synthetic" });
  const common = { kind: "connector", fits: ["s"], prov: { src: "src" } };
  const bbox_mm = [
    [0, -11, 0],
    [47, 11, 53],
  ];
  const corner = {
    ...common,
    subtype: "bracket",
    bbox_mm,
    mounts: [
      {
        plane: { point_mm: [0, 0, 0], normal: [0, 0, -1] },
        holes: [{ at_mm: [31, 0, 0], d_mm: 8 }],
      },
      {
        plane: { point_mm: [0, 0, 0], normal: [-1, 0, 0] },
        holes: [{ at_mm: [0, 0, 37], d_mm: 8 }],
      },
    ],
  };
  const dims = { dk_mm: 18, d_mm: 7.8, k_mm: 4.48, rf_mm: 17.5 };
  /** Synthetic items, one for each way a connector is drawn, and one with no drawing. */
  const OWN: Record<string, unknown> = {
    "x:KNOWN": {
      ...corner,
      name: "every length printed",
      shape: { kind: "angle", base_mm: src(11), stand_mm: src(9) },
    },
    "x:GUESS": {
      ...corner,
      name: "an estimated length",
      shape: { kind: "angle", base_mm: src(11), stand_mm: est(9) },
    },
    "x:BOX": { ...corner, name: "a box" },
    "x:PIN": { ...common, subtype: "end-connector", name: "a pin", dims },
    "x:NONE": { ...common, subtype: "end-connector", name: "nothing to draw" },
  };
  for (const [id, item] of Object.entries(OWN)) OWN[id] = Item.parse(item);

  /** A quarter turn about z, so a wrong row or column shows. */
  const POSE = {
    origin: [10, 20, 30],
    x: [0, 1, 0],
    y: [-1, 0, 0],
    z: [0, 0, 1],
  } as const;
  type Placed = Extract<ConnectorInstance, { status: "placed" }>;
  type Posed = Omit<Placed, "status" | "by" | "choices">;
  const posed = (id: string, item: string, more: Partial<Posed> = {}): Posed => ({
    id,
    connection: id.slice(0, id.lastIndexOf(".")),
    item,
    end: "b2.a",
    fidelity: "box",
    pose: POSE,
    ...more,
  });
  const placed = (id: string, item: string, more: Partial<Placed> = {}): Placed => ({
    ...posed(id, item, more),
    status: "placed",
    by: "fit",
    ...more,
  });

  interface Sample {
    records: readonly ConnectorInstance[];
    /** The item's SKUs in the order. */
    skus?: Readonly<Record<string, string>>;
    project?: string;
  }

  /** A fixture's export, with these records in place of derive's, as JSON and all. */
  function exported({ records, skus = {}, project = "golden-gen/G47" }: Sample) {
    const raw = readJson(join(FIXTURES, project, "alukit.json"));
    const lock = LockFile.parse(readJson(join(FIXTURES, project, "alukit.lock.json")));
    const locked = lockItems(lock);
    const items: ItemSource = {
      ...locked,
      item: (ref) =>
        OWN[ref]
          ? ({ ok: true, id: ref, item: OWN[ref] } as ReturnType<ItemSource["item"]>)
          : locked.item(ref),
    };
    const out = deriveOutputs({ raw, items, lock, asOf: "2026-11-26" });
    const derived: Derived = { ...out.derived, connectors: records };
    const lines = Object.entries(skus).map(([item, sku]) => ({ item, opt: {}, sku }));
    const outputs = {
      ...out.outputs,
      derived: {
        ...out.outputs.derived,
        connectors: JSON.parse(JSON.stringify(records.map(connectorJson))),
      },
      order: {
        ...out.outputs.order,
        suppliers: [...(out.outputs.order.suppliers ?? []), { lines }],
      },
    } as unknown as Outputs;
    const scene = glbScene({
      derived,
      items,
      outputs,
      stamp: {},
      generator: "test",
      name: project,
    });
    return { scene, derived, items };
  }

  const connectorNodes = (scene: GltfScene) =>
    scene.nodes.filter((n) => n.extras?.kind === "connector");
  const materialOf = (scene: GltfScene, n: GltfNode | undefined) =>
    scene.materials[scene.meshes[n?.mesh as number]?.material as number];

  it("have one node each, after everything else, by connection and then by number", () => {
    // Written out of order. By text alone, c10 would come before c2 and k10 before k2.
    const ids = ["c10.k1", "c2.k10", "c2.k2", "c1@2.k1", "c2.k1", "c1.k1"];
    const { scene } = exported({
      records: ids.map((id) => placed(id, "x:BOX")),
      project: "cart",
    });
    const top = (scene.nodes[0]?.children ?? []).map((i) => scene.nodes[i]);
    const kinds = top.map((n) => n?.extras?.kind);
    expect(kinds.slice(0, -6)).not.toContain("connector");
    expect(new Set(kinds.slice(0, -6))).toEqual(new Set(["bar", "part", "fastener"]));
    expect(top.slice(-6).map((n) => n?.name)).toEqual([
      "c1.k1 x:BOX",
      "c1@2.k1 x:BOX",
      "c2.k1 x:BOX",
      "c2.k2 x:BOX",
      "c2.k10 x:BOX",
      "c10.k1 x:BOX",
    ]);
    // They are top-level nodes, with none of their own below them.
    expect(connectorNodes(scene)).toHaveLength(6);
    for (const n of connectorNodes(scene)) expect(n.children).toBeUndefined();
  });

  it("are only the placed ones that have a drawing: none assumed, for any reason, or unplaced", () => {
    const why = ["sides", "clearance", "conflict"] as const;
    const { scene } = exported({
      records: [
        placed("c1.k1", "x:BOX", { by: "fit" }),
        placed("c1.k2", "x:BOX", {
          by: "chosen",
          side: { face: "+x", across: 0 },
          choices: [{ face: "+x", across: 0 }],
          reaches: ["b7"],
        }),
        placed("c1.k3", "x:PIN", { by: "seat", neck: 3.79, fidelity: "partial" }),
        placed("c1.k4", "x:NONE", { fidelity: "none" }),
        placed("c1.k5", "x:NO-SUCH", { fidelity: "none" }),
        ...why.map(
          (w, i): ConnectorInstance => ({
            ...posed(`c2.k${i + 1}`, "x:BOX"),
            status: "assumed",
            why: w,
            choices: [{ face: "+x", across: 0 }],
          }),
        ),
        {
          id: "c3.k1",
          connection: "c3",
          item: "x:BOX",
          end: "b2.a",
          fidelity: "box",
          status: "unplaced",
          reason: "angled",
          text: "a sample",
        },
      ],
    });
    expect(connectorNodes(scene).map((n) => n.extras?.id)).toEqual(["c1.k1", "c1.k2", "c1.k3"]);
  });

  it("say in extras what each is, how sure its shape is, how it was placed, and what to order", () => {
    const { scene } = exported({
      records: [
        placed("c1.k1", "x:KNOWN", { by: "fit", fidelity: "parametric" }),
        placed("c1.k2", "x:GUESS", { by: "chosen", fidelity: "estimated" }),
        placed("c1.k3", "x:BOX", { context: true }),
        // A pin whose neck is known only as far as the rail's face.
        placed("c1.k4", "x:PIN", { by: "seat", neck: 3.79, fidelity: "partial" }),
        placed("c1.k5", "x:PIN", { by: "seat", neck: 3.79, fidelity: "partial", context: true }),
      ],
      skus: { "x:GUESS": "GUESS-1", "x:BOX": "BOX-1", "x:PIN": "PIN-1" },
    });
    const of = (id: string) => connectorNodes(scene).find((n) => n.extras?.id === id)?.extras;
    const base = { kind: "connector", connection: "c1" };
    expect(of("c1.k1")).toEqual({
      ...base,
      id: "c1.k1",
      item: "x:KNOWN",
      fidelity: "parametric",
      placed_by: "fit",
    });
    expect(of("c1.k2")).toEqual({
      ...base,
      id: "c1.k2",
      item: "x:GUESS",
      fidelity: "estimated",
      placed_by: "chosen",
      sku: "GUESS-1",
    });
    // Context is not bought, so it has no SKU, though the order has one for its item.
    expect(of("c1.k3")).toEqual({
      ...base,
      id: "c1.k3",
      item: "x:BOX",
      fidelity: "box",
      placed_by: "fit",
      context: true,
    });
    expect(of("c1.k4")).toEqual({
      ...base,
      id: "c1.k4",
      item: "x:PIN",
      fidelity: "partial",
      placed_by: "seat",
      sku: "PIN-1",
    });
    expect(of("c1.k5")).toEqual({
      ...base,
      id: "c1.k5",
      item: "x:PIN",
      fidelity: "partial",
      placed_by: "seat",
      context: true,
    });
  });

  it("stand where their records put them, each in its shape's own frame", () => {
    const { scene } = exported({
      records: [
        placed("c1.k1", "x:KNOWN", { fidelity: "parametric" }),
        placed("c1.k2", "x:PIN", { by: "seat", neck: 3.79, fidelity: "partial" }),
      ],
    });
    // The columns are x, y, z and the origin, and no zero is negative.
    const [bracket, pin] = connectorNodes(scene);
    for (const n of [bracket, pin]) {
      expect(n?.matrix).toEqual([0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 10, 20, 30, 1]);
    }
    const bounds = (n: GltfNode) => {
      const { positions } = (scene.meshes[n.mesh as number] as GltfMesh).data;
      const points = Array.from({ length: positions.length / 3 }, (_, i) =>
        applyMatrix(n.matrix as Mat4, [
          positions[3 * i] as number,
          positions[3 * i + 1] as number,
          positions[3 * i + 2] as number,
        ]),
      );
      return extentOf(points);
    };
    // A point (x, y, z) goes to (10 − y, 20 + x, 30 + z).
    expect(bounds(bracket as GltfNode)).toEqual({ min: [-1, 20, 30], max: [21, 67, 83] });
    const got = bounds(pin as GltfNode) as Extent;
    const want = { min: [1, 11, 30 - 4.48], max: [19, 29, 30 + 3.79] };
    for (const k of [0, 1, 2]) {
      expect(got.min[k]).toBeCloseTo(want.min[k] as number, 5);
      expect(got.max[k]).toBeCloseTo(want.max[k] as number, 5);
    }
  });

  it("share one mesh for each item, neck and material, from the generator the viewer uses", () => {
    const { scene } = exported({
      records: [
        placed("c1.k1", "x:BOX"),
        placed("c2.k1", "x:BOX", { pose: { ...POSE, origin: [0, 0, 0] } }),
        placed("c3.k1", "x:BOX", { context: true }),
        placed("c4.k1", "x:KNOWN", { fidelity: "parametric" }),
        placed("c5.k1", "x:GUESS", { fidelity: "estimated" }),
        placed("c6.k1", "x:PIN", { neck: 3.79, fidelity: "partial" }),
        placed("c7.k1", "x:PIN", { neck: 3.79, fidelity: "partial" }),
        placed("c8.k1", "x:PIN", { neck: 5, fidelity: "partial" }),
        placed("c9.k1", "x:PIN", { fidelity: "partial" }),
      ],
    });
    const meshes = connectorNodes(scene).map((n) => n.mesh as number);
    const [a, b, context, known, guess, p1, p2, longer, none] = meshes as number[];
    expect(b).toBe(a);
    expect(p2).toBe(p1);
    const different = [a, context, known, guess, p1, longer, none];
    expect(new Set(different).size).toBe(different.length);
    // Each one's triangles are connectorMesh's, from its item's drawing.
    const data = (i: number | undefined) => (scene.meshes[i as number] as GltfMesh).data;
    const shape = (id: string) =>
      connectorDrawing(OWN[id] as ConnectorItem)?.shape as ConnectorShape;
    expect(data(a)).toEqual(connectorMesh(shape("x:BOX")));
    // An angle's mount holes are cut through its legs.
    expect(data(guess)).toEqual(connectorMesh(shape("x:GUESS"), 0, true));
    expect(data(p1)).toEqual(connectorMesh(shape("x:PIN"), 3.79));
    expect(data(longer)).toEqual(connectorMesh(shape("x:PIN"), 5));
    expect(data(none)).toEqual(connectorMesh(shape("x:PIN")));
    // No other mesh was made for them.
    const others = exported({ records: [] }).scene.meshes.length;
    expect(scene.meshes).toHaveLength(others + different.length);
  });

  it("use the export's colour of what they are made of: solid, translucent for a box, and context's for context", () => {
    const { scene } = exported({
      records: [
        placed("c1.k1", "x:KNOWN", { fidelity: "parametric" }),
        placed("c1.k2", "x:GUESS", { fidelity: "estimated" }),
        placed("c1.k3", "x:PIN", { neck: 3.79, fidelity: "partial" }),
        placed("c1.k4", "x:BOX"),
        placed("c1.k5", "x:KNOWN", { fidelity: "parametric", context: true }),
        placed("c1.k6", "x:BOX", { context: true }),
      ],
      project: "golden-gen/G51",
    });
    const node = (id: string) => scene.nodes.find((n) => n.extras?.id === id);
    const solid = materialOf(scene, node("c1.k1"));
    // The synthetic items give no surface: plain steel, the default (2026-12-07), #8d949c as
    // linear colour, the export's steel, which does not follow the app's theme.
    expect(METAL.steel).toBe(0x8d949c);
    expect(solid).toMatchObject({
      name: "steel",
      color: [0.266356, 0.296138, 0.332452, 1],
    });
    expect(solid).not.toHaveProperty("translucent");
    expect(materialOf(scene, node("c1.k2"))).toBe(solid);
    expect(materialOf(scene, node("c1.k3"))).toBe(solid);
    expect(materialOf(scene, node("c1.k4"))).toMatchObject({
      name: "steel, translucent",
      color: [0.266356, 0.296138, 0.332452, TRANSLUCENT_OPACITY],
      translucent: true,
    });
    // Context has the material its bars already have.
    const context = materialOf(scene, node("b3"));
    expect(context?.name).toBe("context, translucent");
    expect(materialOf(scene, node("c1.k5"))).toBe(context);
    expect(materialOf(scene, node("c1.k6"))).toBe(context);
    const names = scene.materials.map((m) => m.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it.each(["cart", "golden-gen/G47", "golden-gen/G51"])(
    "leave every other node, mesh and material exactly as it was: %s",
    (project) => {
      const before = exported({ records: [], project });
      const after = exported({
        records: [
          placed("c1.k1", "x:KNOWN", { fidelity: "parametric" }),
          // Far outside the model, so it would move any box that counted it.
          placed("c1.k2", "x:BOX", { pose: { ...POSE, origin: [9e4, 9e4, 9e4] } }),
          placed("c1.k3", "x:PIN", { neck: 3.79, fidelity: "partial", context: true }),
        ],
        project,
      });
      const [root, ...nodes] = before.scene.nodes;
      const [rootAfter, ...nodesAfter] = after.scene.nodes;
      const count = nodes.length;
      expect(nodesAfter).toHaveLength(count + 3);
      expect(nodesAfter.slice(0, count)).toEqual(nodes);
      expect(rootAfter).toEqual({
        ...root,
        children: [...(root?.children ?? []), count + 1, count + 2, count + 3],
      });
      for (const key of ["meshes", "materials"] as const) {
        const was = before.scene[key];
        expect(after.scene[key].slice(0, was.length)).toEqual(was);
      }
    },
  );

  it.each(["cart", "golden-gen/G47", "golden-gen/G51"])(
    "are no bodies, so bbox() and the size checks on it stay as they were: %s",
    (project) => {
      const before = exported({ records: [], project });
      const after = exported({
        records: [
          // Inside the model, and far outside it, where it would move any box that counted it.
          placed("c1.k1", "x:BOX"),
          placed("c1.k2", "x:BOX", { pose: { ...POSE, origin: [9e4, 9e4, 9e4] } }),
          placed("c1.k3", "x:PIN", { neck: 3.79, fidelity: "partial" }),
        ],
        project,
      });
      const bodies = modelBodies(after.derived, after.items);
      expect(bodies.bodies.length).toBeGreaterThan(0);
      expect(bodies).toEqual(modelBodies(before.derived, before.items));
      expect(modelExtent(after.derived, after.items)).toEqual(
        modelExtent(before.derived, before.items),
      );
    },
  );

  it("reach another program with their pose, and what is known of a pin's shape", async () => {
    const { scene } = exported({
      records: [placed("c1.k1", "x:PIN", { by: "seat", neck: 3.79, fidelity: "partial" })],
    });
    const bytes = writeGlb(scene);
    expect(Buffer.from(bytes).equals(Buffer.from(writeGlb(scene)))).toBe(true);
    const g = await load(bytes);
    g.scene.updateMatrixWorld(true);
    const node = g.scene.children[0]?.children.find((c) => c.userData.id === "c1.k1") as Mesh;
    expect(node.userData).toMatchObject({ name: "c1.k1 x:PIN", fidelity: "partial" });
    // Y up and in metres: the pin's axis is now +y, from −4.48 to 3.79 about z = 30.
    const box = new Box3().setFromObject(node, true);
    expect(box.min.y).toBeCloseTo((30 - 4.48) / 1000, 6);
    expect(box.max.y).toBeCloseTo((30 + 3.79) / 1000, 6);
    expect((box.min.x + box.max.x) / 2).toBeCloseTo(10 / 1000, 6);
    expect((box.min.z + box.max.z) / 2).toBeCloseTo(-20 / 1000, 6);
  });
});
