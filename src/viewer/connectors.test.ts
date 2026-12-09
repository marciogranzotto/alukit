import { cp, rm } from "node:fs/promises";
import { join } from "node:path";
import {
  BackSide,
  Box3,
  BoxGeometry,
  type BufferAttribute,
  type BufferGeometry,
  Color,
  DoubleSide,
  Fog,
  FrontSide,
  Group,
  InstancedMesh,
  type InterleavedBufferAttribute,
  type LineDashedMaterial,
  LineSegments,
  type Material,
  Matrix4,
  Mesh,
  NoToneMapping,
  type Object3D,
  PCFShadowMap,
  Plane,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector3,
} from "three";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { WebGLPrograms } from "three/src/renderers/webgl/WebGLPrograms.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ConnectorItem } from "#catalog/schema/items.ts";
import {
  type ConnectorDrawing,
  type ConnectorShape,
  connectorDrawing,
} from "#core/connector-shape.ts";
import { editJson, mergePatch, readJson, scratchFixtures } from "#core/testing.ts";
import { applyMatrix, frameMatrix } from "../mesh/data.ts";
import type { ConnectorJson, V3 } from "../mesh/model.ts";
import { viewOf } from "../ui/testing.ts";
import { viewTheme } from "../ui/theme/tokens.ts";
import { ConnectorLayer, type ConnectorPaint, DASH } from "./connectors.ts";
import { ASSUMED_FILL, CASING_PX, casingInk, connectorInk, GHOST_EDGES, mix } from "./look.ts";
import { staleMatrices } from "./stale-matrices.ts";
import type { Hex } from "./theme.ts";

/**
 * How the view draws, picks and lets go of a butt's connectors (bc), without WebGL. The items are
 * synthetic. Their drawings, triangles and edges are the app's own. Most records are samples, at
 * places these tests can aim at: they say how each looks, not where derive would put it. Nor do
 * the records of one connection make up a real joint, since the layer draws each on its own. The
 * last tests draw derive's own records.
 */

const made = vi.hoisted(() => ({ meshes: [] as string[], edges: [] as string[] }));

// The real functions, each call counted: the layer must mesh a shape once a build, and nothing
// at all while there is no connector.
vi.mock("../mesh/connectors.ts", async (original) => {
  const own = await original<typeof import("../mesh/connectors.ts")>();
  const name = (s: ConnectorShape, neck?: number) => `${s.kind}/${neck ?? "-"}`;
  const connectorMesh: typeof own.connectorMesh = (s, neck, drilled) => {
    made.meshes.push(`${name(s, neck)}${drilled ? "/drilled" : ""}`);
    return own.connectorMesh(s, neck, drilled);
  };
  const connectorEdges: typeof own.connectorEdges = (s, neck) => {
    made.edges.push(name(s, neck));
    return own.connectorEdges(s, neck);
  };
  return { connectorMesh, connectorEdges };
});
/** The real functions, uncounted: what the layer must draw. */
const real = await vi.importActual<typeof import("../mesh/connectors.ts")>("../mesh/connectors.ts");

beforeEach(() => {
  made.meshes.length = 0;
  made.edges.length = 0;
});

function drawingOf(fields: Record<string, unknown>): ConnectorDrawing {
  const item = ConnectorItem.parse({
    kind: "connector",
    subtype: "bracket",
    name: "a synthetic connector",
    fits: ["s"],
    prov: { src: "src", ref: "synthetic" },
    ...fields,
  });
  const d = connectorDrawing(item);
  if (!d) throw new Error("the item has no drawing");
  return d;
}

const src = (v: number) => ({ v, src: "src" });
/** Legs `leg` long and `wide` across, its mounts' holes halfway along them. */
const corner = (leg: number, wide: number) => ({
  bbox_mm: [
    [0, -wide / 2, 0],
    [leg, wide / 2, leg],
  ],
  mounts: [
    {
      plane: { point_mm: [0, 0, 0], normal: [0, 0, -1] },
      holes: [{ at_mm: [leg / 2, 0, 0], d_mm: 5 }],
    },
    {
      plane: { point_mm: [0, 0, 0], normal: [-1, 0, 0] },
      holes: [{ at_mm: [0, 0, leg / 2], d_mm: 5 }],
    },
  ],
});
const strut = { base_at_mm: src(70), stand_at_mm: src(66), t_mm: src(8) };
const strutted = { kind: "angle", base_mm: src(8), stand_mm: src(7.8), tip_r_mm: src(3), strut };
const pinDims = { dw_mm: 18, k_mm: 4.48, d_mm: 7.8 };

const DRAWINGS: Record<string, ConnectorDrawing> = {
  // Rounded at its tips, with no opening.
  "t:known": drawingOf({
    ...corner(38, 28),
    shape: { kind: "angle", base_mm: src(6), stand_mm: src(5), tip_r_mm: src(4) },
  }),
  // Its strut closes off an opening.
  "t:strut": drawingOf({ ...corner(100, 38), shape: strutted }),
  "t:guess": drawingOf({
    ...corner(100, 38),
    shape: {
      ...strutted,
      stand_mm: { v: 7.8, src: "est", low: 7.5, high: 8.1, note: "synthetic" },
    },
  }),
  "t:pin": drawingOf({ dims: pinDims }),
  "t:dome": drawingOf({ dims: { ...pinDims, rf_mm: 17.5 } }),
  "t:box": drawingOf({ bbox_mm: corner(38, 28).bbox_mm }),
};
// What the tests below say of each: a value B's checks refuse would draw its item as a box.
for (const [item, kind, fidelity] of [
  ["t:known", "angle", "parametric"],
  ["t:strut", "angle", "parametric"],
  ["t:guess", "angle", "estimated"],
  ["t:pin", "pin", "partial"],
  ["t:dome", "pin", "partial"],
  ["t:box", "box", "box"],
] as const) {
  const d = DRAWINGS[item];
  if (d?.shape.kind !== kind || d.fidelity !== fidelity) throw new Error(`${item} isn't ${kind}`);
}
const shapeOf = (item: string) => (DRAWINGS[item] as ConnectorDrawing).shape;
/** How many edges an item has, and how many its open ring has. */
const edgeCount = (item: string, neck?: number) => {
  const { edges, open } = real.connectorEdges(shapeOf(item), neck);
  return { edges: edges.length / 6, open: (open?.length ?? 0) / 6 };
};

const X: V3 = [1, 0, 0];
const Y: V3 = [0, 1, 0];
const Z: V3 = [0, 0, 1];
const SIDE = { face: "+x", across_mm: 0 } as const;

type Common = Pick<ConnectorJson, "id" | "connection" | "item" | "end" | "fidelity">;
function common(id: string, item: string): Common {
  return {
    id,
    connection: id.split(".")[0] as string,
    item,
    end: "b2.a",
    fidelity: DRAWINGS[item]?.fidelity ?? "none",
  };
}
const placed = (id: string, item: string, origin: V3, more: object = {}): ConnectorJson => ({
  ...common(id, item),
  status: "placed",
  by: "fit",
  pose: { origin, x: X, y: Y, z: Z },
  side: SIDE,
  ...more,
});
const assumed = (id: string, item: string, origin: V3, more: object = {}): ConnectorJson => ({
  ...common(id, item),
  status: "assumed",
  why: "sides",
  choices: [SIDE, { face: "-x", across_mm: 0 }],
  pose: { origin, x: X, y: Y, z: Z },
  side: SIDE,
  ...more,
});
/**
 * A pin as derive's code places every one: by `seat`, with a neck and no side. So were the 13
 * posed pins measured, in all the cases of G52 to G56, the cart and the brace.
 *
 * The record's type (src/mesh/model.ts) also allows an assumed pin, and one with no neck. Neither
 * was among those 13, and that code makes neither, but the layer draws what the type allows. The
 * tests that use one are synthetic, and say nothing of what derive does.
 */
const seated = (id: string, item: string, origin: V3, neck_mm?: number): ConnectorJson => ({
  ...common(id, item),
  status: "placed",
  by: "seat",
  pose: { origin, x: X, y: Y, z: Z },
  neck_mm,
});
const unplaced = (id: string, item: string): ConnectorJson => ({
  ...common(id, item),
  status: "unplaced",
  reason: "unresolved",
  text: "b2.a has no face to bear on, and Problems says why",
  refs: ["b2"],
});

const DARK = viewTheme("dark");
const layerOf = (connectors: readonly ConnectorJson[], drawings = DRAWINGS) => {
  const l = new ConnectorLayer(DARK, () => 1);
  l.set({ connectors, display: { connectors: drawings, connectorFasteners: [] } });
  return l;
};
const REST: ConnectorPaint = {
  own: (tone) => tone,
  shade: (_, own) => own,
  selected: () => false,
  ghosted: () => false,
};

/**
 * The bodies drawn now. From afar, as these tests view them, a bracket with mount holes is drawn
 * uncut, with no fastener sets: the drilled bodies and the sets are there, hidden, for close up.
 */
const bodies = (l: ConnectorLayer) =>
  l.group.children.filter((o): o is InstancedMesh => o instanceof InstancedMesh && o.visible);
const lines = (l: ConnectorLayer, name: string) => {
  const o = l.group.children.find((c) => c.name === name);
  if (!(o instanceof LineSegments)) throw new Error(`no ${name}`);
  return o as LineSegments<BufferGeometry, Material>;
};
/** The casing under every edge, solid and dashed. */
const casingOf = (l: ConnectorLayer) => {
  const o = l.group.children.find((c) => c.name === "connector casing");
  if (!(o instanceof LineSegments2)) throw new Error("no casing");
  return o as LineSegments2;
};
const values = (o: LineSegments | Mesh, name: string) =>
  Array.from((o.geometry.getAttribute(name) as BufferAttribute | undefined)?.array ?? []);
/** The alphas of an edge buffer, one a vertex. */
const alphas = (o: LineSegments) => values(o, "color").filter((_, i) => i % 4 === 3);
/** Which body and instance draws a record. */
function bodyOf(l: ConnectorLayer, record: string): { mesh: InstancedMesh; i: number } {
  for (const mesh of bodies(l))
    for (let i = 0; i < mesh.count; i++)
      if (l.at(mesh, i)?.connector === record) return { mesh, i };
  throw new Error(`${record} has no body`);
}
const colourOf = (l: ConnectorLayer, record: string): Hex => {
  const { mesh, i } = bodyOf(l, record);
  const c = new Color();
  mesh.getColorAt(i, c);
  return c.getHex();
};

describe("what is drawn", () => {
  it("draws a record only when it has both a pose and a drawing", () => {
    const l = layerOf([
      placed("c1.k1", "t:known", [0, 0, 0]),
      seated("c2.k1", "t:nothing", [100, 0, 0], 40),
      unplaced("c3.k1", "t:known"),
      assumed("c4.k1", "t:box", [200, 0, 0]),
    ]);
    expect(l.list().map((d) => d.id)).toEqual(["c1.k1", "c4.k1"]);
    expect(bodies(l).reduce((n, m) => n + m.count, 0)).toBe(2);
    const triangles = (item: string) =>
      (real.connectorMesh(shapeOf(item)).indices as Uint32Array).length / 3;
    const drilled = (item: string) =>
      (real.connectorMesh(shapeOf(item), undefined, true).indices as Uint32Array).length / 3;
    expect(l.counts()).toEqual({
      placed: 1,
      assumed: 1,
      context: 0,
      triangles: triangles("t:known") + triangles("t:box"),
      // Close up, t:known is drilled; it has no fastener set, and a box has no holes.
      detail: drilled("t:known") + triangles("t:box"),
      near: 0,
    });
  });

  it("makes nothing, and asks for no mesh, while there are no connectors", () => {
    const l = layerOf([], {});
    expect(made).toEqual({ meshes: [], edges: [] });
    expect(l.group.children.filter((o) => o instanceof Mesh)).toEqual([]);
    expect(l.pickable()).toEqual([]);
    expect(l.primers.children.length).toBeGreaterThan(0);
  });

  it("places each by its record's pose, exactly as given", () => {
    const pose = { origin: [40, 5, 20] as V3, x: Y, y: [-1, 0, 0] as V3, z: Z };
    const l = layerOf([placed("c1.k1", "t:known", [0, 0, 0], { pose })]);
    const { mesh, i } = bodyOf(l, "c1.k1");
    const m = new Matrix4();
    mesh.getMatrixAt(i, m);
    expect(m.elements).toEqual([...frameMatrix(pose.x, pose.y, pose.z, pose.origin)]);
    // Its edges by the same pose, in the order they come.
    const own = real.connectorEdges(shapeOf("t:known")).edges;
    const turned: number[] = [];
    for (let k = 0; k < own.length; k += 3) {
      const p: V3 = [own[k] as number, own[k + 1] as number, own[k + 2] as number];
      turned.push(...applyMatrix([...m.elements], p));
    }
    const want = [...Float32Array.from(turned)];
    expect(values(lines(l, "connector edges"), "position")).toEqual(want);
    expect(l.list()[0]?.origin).toEqual([40, 5, 20]);
  });

  it.each([
    ["t:known", undefined],
    ["t:strut", undefined],
    ["t:guess", undefined],
    ["t:box", undefined],
    ["t:pin", undefined],
    ["t:pin", 3.79],
    ["t:dome", 3.79],
  ] as const)("gives the GPU %s's triangles and edges as made (neck %s)", (item, neck_mm) => {
    // Nothing is reordered, welded, filled or made again: an opening stays open. The assumed pins,
    // and the one with no neck, are synthetic (see `seated`). They check that an assumed shape is
    // dashed all over, with its open ring.
    const pin = shapeOf(item).kind === "pin";
    for (const make of [placed, assumed]) {
      const l = layerOf([
        pin && make === placed
          ? seated("c1.k1", item, [0, 0, 0], neck_mm)
          : make("c1.k1", item, [0, 0, 0], { neck_mm }),
      ]);
      const { mesh } = bodyOf(l, "c1.k1");
      const want = real.connectorMesh(shapeOf(item), neck_mm);
      expect(values(mesh, "position")).toEqual([...want.positions]);
      expect(values(mesh, "normal")).toEqual([...want.normals]);
      expect([...(mesh.geometry.index as BufferAttribute).array]).toEqual([
        ...(want.indices as Uint32Array),
      ]);
      const { edges, open = [] } = real.connectorEdges(shapeOf(item), neck_mm);
      const solid = values(lines(l, "connector edges"), "position");
      const dashed = values(lines(l, "connector edges (dashed)"), "position");
      if (make === placed) expect([solid, dashed]).toEqual([[...edges], [...open]]);
      else expect([solid, dashed]).toEqual([[], [...edges, ...open]]);
    }
  });

  it("gives necks of different lengths their own meshes", () => {
    const l = layerOf([
      seated("c1.k1", "t:pin", [0, 0, 0], 3.79),
      seated("c2.k1", "t:pin", [50, 0, 0], 5),
    ]);
    const far = (id: string) =>
      Math.max(...values(bodyOf(l, id).mesh, "position").filter((_, i) => i % 3 === 2));
    expect([far("c1.k1"), far("c2.k1")]).toEqual([Math.fround(3.79), 5]);
  });

  it("draws one instanced mesh per item, neck, fill and context, and meshes each shape once", () => {
    const l = layerOf([
      placed("c1.k1", "t:known", [0, 0, 0]),
      placed("c2.k1", "t:known", [50, 0, 0]),
      assumed("c3.k1", "t:known", [100, 0, 0]),
      placed("c4.k1", "t:known", [150, 0, 0], { context: true }),
      seated("c5.k1", "t:pin", [200, 0, 0], 3.79),
      seated("c6.k1", "t:pin", [250, 0, 0], 5),
    ]);
    expect(
      bodies(l)
        .map((m) => m.count)
        .sort(),
    ).toEqual([1, 1, 1, 1, 2]);
    // An angle with mount holes is meshed twice, once: uncut from afar, drilled close up.
    expect([...made.meshes].sort()).toEqual(["angle/-", "angle/-/drilled", "pin/3.79", "pin/5"]);
    expect([...made.edges].sort()).toEqual(["angle/-", "pin/3.79", "pin/5"]);
  });

  it.each([
    // fidelity, status, fill, line, hatched, open
    ["t:known", "placed", "opaque", "solid", false, false],
    ["t:known", "assumed", "faint", "dashed", false, false],
    ["t:strut", "placed", "opaque", "solid", false, false],
    ["t:dome", "placed", "opaque", "solid", false, true],
    ["t:guess", "placed", "opaque", "solid", true, false],
    ["t:guess", "assumed", "faint", "dashed", true, false],
    ["t:pin", "placed", "opaque", "solid", false, true],
    ["t:box", "placed", "translucent", "solid", false, false],
    ["t:box", "assumed", "faint", "dashed", false, false],
  ] as const)("%s, %s: %s, %s, hatch %s, open %s", (item, status, fill, line, hatched, open) => {
    const make = status === "placed" ? placed : assumed;
    const neck = open ? { neck_mm: 3.79 } : {};
    const l = layerOf([
      open ? seated("c1.k1", item, [0, 0, 0], neck.neck_mm) : make("c1.k1", item, [0, 0, 0]),
    ]);
    l.paint(REST);
    expect(l.list()).toMatchObject([{ id: "c1.k1", status, fill, line, hatched, open }]);

    // What is said of it is what is drawn.
    const { mesh, i } = bodyOf(l, "c1.k1");
    const m = mesh.material as Material;
    expect([m.transparent, m.side, m.depthWrite]).toEqual(
      fill === "opaque" ? [false, FrontSide, true] : [true, DoubleSide, false],
    );
    expect(m.opacity).toBe(fill === "opaque" ? 1 : DARK.translucent);
    // A faint body draws that share of the translucent opacity: the same program, one float more.
    expect(values(mesh, "bodyFill")[i]).toBe(fill === "faint" ? Math.fround(ASSUMED_FILL) : 1);
    expect(values(mesh, "hatchInk")[i * 4 + 3]).toBe(hatched ? 1 : 0);
    const count = (name: string) => values(lines(l, name), "position").length / 6;
    const own = edgeCount(item, neck.neck_mm);
    expect(own.open).toBe(open ? 32 : 0);
    expect(count("connector edges")).toBe(line === "solid" ? own.edges : 0);
    const dashes = (line === "dashed" ? own.edges : 0) + own.open;
    expect(count("connector edges (dashed)")).toBe(dashes);
    // Every edge has its casing under it.
    expect(casingOf(l).geometry.instanceCount).toBe(own.edges + own.open);
  });

  it("tells a placed box from an assumed one by its fill, not only by its edges' dashes", () => {
    const l = layerOf([placed("c1.k1", "t:box", [0, 0, 0]), assumed("c2.k1", "t:box", [50, 0, 0])]);
    const [box, guess] = l.list();
    expect([box?.fill, guess?.fill]).toEqual(["translucent", "faint"]);
    const drawnFill = (id: string) => {
      const { mesh, i } = bodyOf(l, id);
      return (mesh.material as Material).opacity * (values(mesh, "bodyFill")[i] as number);
    };
    expect(drawnFill("c1.k1")).toBe(DARK.translucent);
    expect(drawnFill("c2.k1")).toBeCloseTo(ASSUMED_FILL * DARK.translucent, 6);
    // Whatever it is, an assumed body is faint: context too, and a shape that is known.
    const others = layerOf([
      assumed("c3.k1", "t:known", [0, 0, 0]),
      assumed("c4.k1", "t:known", [50, 0, 0], { context: true }),
    ]).list();
    expect(others.map((d) => d.fill)).toEqual(["faint", "faint"]);
  });

  it("never draws what isn't fully known and certain as what is", () => {
    const look = (item: string, make: (id: string, item: string, at: V3) => ConnectorJson) => {
      const [d] = layerOf([make("c1.k1", item, [0, 0, 0])]).list();
      return JSON.stringify([d?.fill, d?.line, d?.hatched, d?.open]);
    };
    const certain = look("t:known", placed);
    for (const other of [
      look("t:guess", placed),
      look("t:box", placed),
      look("t:pin", (id, item, at) => seated(id, item, at, 3.79)),
      // A pin with no known neck has no open ring to say so: it is marked all the same. It is
      // synthetic (see `seated`).
      look("t:pin", seated),
      look("t:known", assumed),
      look("t:guess", assumed),
      look("t:box", assumed),
    ]) {
      expect(other).not.toBe(certain);
    }
  });

  it("draws edges after the translucent bodies, so none is dimmed by its own", () => {
    const l = layerOf([
      assumed("c1.k1", "t:known", [0, 0, 0]),
      placed("c2.k1", "t:box", [50, 0, 0]),
    ]);
    const body = Math.max(...bodies(l).map((m) => m.renderOrder));
    // The casing between the two: over every body, and under every edge.
    expect(casingOf(l).renderOrder).toBeGreaterThan(body);
    for (const name of ["connector edges", "connector edges (dashed)"]) {
      expect(lines(l, name).renderOrder).toBeGreaterThan(casingOf(l).renderOrder);
    }
  });

  /** Each dashed edge drawn: its ends, its length, and how far along its dash each end is. */
  const dashesOf = (l: ConnectorLayer) => {
    const o = lines(l, "connector edges (dashed)");
    const [p, d] = [values(o, "position"), values(o, "lineDistance")];
    return Array.from({ length: p.length / 6 }, (_, i) => {
      const [a, b] = [p.slice(i * 6, i * 6 + 3), p.slice(i * 6 + 3, i * 6 + 6)];
      const length = Math.hypot(...a.map((v, k) => v - (b[k] as number)));
      return { a, b, length, from: d[i * 2] as number, to: d[i * 2 + 1] as number };
    });
  };

  it.each(["t:known", "t:strut"])("runs a dash on round %s's rounded tips", (item) => {
    // A tip is made of chords shorter than a dash: each begun again from 0 would look solid.
    const all = dashesOf(layerOf([assumed("c1.k1", item, [0, 0, 0])]));
    for (const e of all) expect(e.to - e.from).toBeCloseTo(e.length, 3);
    const y0 = Math.min(...all.map((e) => e.a[1] as number));
    for (const side of [y0, -y0]) {
      const rim = all.filter((e) => e.a[1] === side && e.b[1] === side);
      const chords = rim.filter((e) => e.length < 2);
      expect(chords.length).toBeGreaterThanOrEqual(16);
      for (const e of chords) {
        const before = rim.find((o) => `${o.b}` === `${e.a}`);
        expect(e.from).toBe(before?.to);
        expect(e.from).toBeGreaterThan(0);
      }
    }
  });

  it("starts each record's dashes again, so a float holds them however many there are", () => {
    const one = dashesOf(layerOf([assumed("c1.k1", "t:known", [0, 0, 0])]));
    const many = Array.from({ length: 50 }, (_, i) =>
      assumed(`c${i}.k1`, "t:known", [i * 100, 0, 0]),
    );
    const all = dashesOf(layerOf(many));
    expect(all).toHaveLength(50 * one.length);
    const last = all.slice(-one.length);
    expect(last.map((e) => [e.from, e.to])).toEqual(one.map((e) => [e.from, e.to]));
  });

  it("runs a pin's open ring once round, dashed, at the end of its known neck", () => {
    const ring = dashesOf(layerOf([seated("c1.k1", "t:pin", [0, 0, 0], 3.79)]));
    expect(ring).toHaveLength(32);
    expect(ring.every((e) => e.a[2] === Math.fround(3.79))).toBe(true);
    expect(ring[0]?.from).toBe(0);
    for (const [i, e] of ring.entries()) if (i > 0) expect(e.from).toBe(ring[i - 1]?.to);
    expect(ring[31]?.to).toBeCloseTo(32 * 7.8 * Math.sin(Math.PI / 32), 3);
  });

  it("keeps its dashes, and the x-ray's, about the same size on the screen, and never longer than 8 mm", () => {
    const l = layerOf([assumed("c1.k1", "t:known", [0, 0, 0])]);
    type Dashed = Material & { scale: number; dashSize: number; gapSize: number };
    const m = lines(l, "connector edges (dashed)").material as Dashed;
    // The x-ray's dashes are the same: its dash, its gap and their scale.
    const xray = l.xray.material as Dashed;
    for (const pxPerMm of [0.05, 0.5, 1, 1.5, 3, 12]) {
      l.setDashScale(pxPerMm);
      expect([xray.scale, xray.dashSize, xray.gapSize]).toEqual([m.scale, m.dashSize, m.gapSize]);
      const mm = (m.dashSize + m.gapSize) / m.scale;
      expect(mm).toBeLessThanOrEqual(8);
      if (pxPerMm >= 1) {
        expect(mm * pxPerMm).toBeGreaterThanOrEqual(8);
        expect(mm * pxPerMm).toBeLessThan(16);
      }
    }
  });
});

describe("picking", () => {
  const down = (x: number, y: number) =>
    new Raycaster(new Vector3(x, y, 500), new Vector3(0, 0, -1));
  const hit = (l: ConnectorLayer, x: number, y: number) => {
    l.group.updateMatrixWorld(true);
    for (const h of down(x, y).intersectObjects(l.pickable(), false)) {
      const at = l.at(h.object, h.instanceId);
      if (at) return at;
    }
    return undefined;
  };
  const two = () =>
    layerOf([
      placed("c1.k1", "t:known", [0, 0, 0]),
      assumed("c1.k2", "t:known", [100, 0, 0]),
      placed("c2.k1", "t:box", [200, 0, 0]),
    ]);

  it("gives the connection, and the record for the words alone", () => {
    const l = two();
    expect(hit(l, 10, 5)).toEqual({ id: "c1", connector: "c1.k1" });
    expect(hit(l, 110, 5)).toEqual({ id: "c1", connector: "c1.k2" });
    expect(hit(l, 210, 5)).toEqual({ id: "c2", connector: "c2.k1" });
    expect(hit(l, 60, 5)).toBeUndefined();
  });

  describe("before the first frame after a build, as the scene's picks see it (staleMatrices)", () => {
    /**
     * The scene's tree: its world turned Z up to three's Y up, and in it the model's group and the
     * connectors' beside it, each with its world matrix worked out at the start, as the scene's.
     */
    function sceneLike() {
      const world = new Group();
      world.rotation.x = -Math.PI / 2;
      const content = new Group();
      const layer = new ConnectorLayer(DARK, () => 1);
      world.add(content, layer.group);
      world.updateMatrixWorld(true);
      return { content, layer, matrices: staleMatrices([content, layer.group]) };
    }
    type SceneLike = ReturnType<typeof sceneLike>;
    /** A part's body at x 300, its frame set by hand and flagged, as the scene's build sets one. */
    function handSetPart(): Mesh {
      const part = new Mesh(new BoxGeometry(20, 20, 20));
      part.name = "p1";
      part.matrixAutoUpdate = false;
      part.matrix.makeTranslation(300, 0, 0);
      part.matrixWorldNeedsUpdate = true;
      return part;
    }
    /** What a ray straight down at x and y (Z up) meets first: the part, or a connector's record. */
    const under = (s: SceneLike, x: number, y: number) => {
      const ray = new Raycaster(new Vector3(x, 500, -y), new Vector3(0, -1, 0));
      const [first] = ray.intersectObjects([...s.content.children, ...s.layer.pickable()], false);
      if (!first) return undefined;
      return first.object.name === "p1"
        ? "p1"
        : s.layer.at(first.object, first.instanceId)?.connector;
    };
    /** A pick, as the scene's `pickFor` makes one: the marked matrices first, then the ray. */
    const pick = (s: SceneLike, x: number, y: number) => {
      s.matrices.fresh();
      return under(s, x, y);
    };
    const set = (s: SceneLike, ...connectors: ConnectorJson[]) =>
      s.layer.set({ connectors, display: { connectors: DRAWINGS, connectorFasteners: [] } });

    it("finds a part set by hand and a connector right after a build, and after the next", () => {
      const s = sceneLike();
      s.content.add(handSetPart());
      // The connectors are away from the origin, where the part's body is until its world matrix
      // is worked out.
      set(s, placed("c1.k1", "t:known", [-200, 0, 0]));
      s.matrices.built();
      // A ray alone finds neither: three hasn't worked out where they are.
      expect([under(s, 300, 0), under(s, -190, 5)]).toEqual([undefined, undefined]);
      expect([pick(s, 300, 0), pick(s, -190, 5), pick(s, -90, 5)]).toEqual([
        "p1",
        "c1.k1",
        undefined,
      ]);
      // The next build moves the connector, and makes another where it was.
      set(s, placed("c1.k1", "t:known", [-100, 0, 0]), placed("c1.k2", "t:known", [-200, 0, 0]));
      s.matrices.built();
      expect([pick(s, -190, 5), pick(s, -90, 5)]).toEqual(["c1.k2", "c1.k1"]);
    });

    it("works them out once a build: not again at the next pick, nor after a frame", () => {
      const s = sceneLike();
      const update = vi.spyOn(s.content, "updateMatrixWorld");
      s.matrices.built();
      s.matrices.fresh();
      s.matrices.fresh();
      expect(update).toHaveBeenCalledTimes(1);
      s.matrices.built();
      s.matrices.drawn();
      s.matrices.fresh();
      expect(update).toHaveBeenCalledTimes(1);
    });
  });

  it("goes through an angle's opening, as it looks", () => {
    const l = layerOf([placed("c1.k1", "t:strut", [0, 0, 0])]);
    l.group.updateMatrixWorld(true);
    const along = (x: number, z: number) =>
      new Raycaster(new Vector3(x, -500, z), new Vector3(0, 1, 0))
        .intersectObjects(l.pickable(), false)
        .map((h) => l.at(h.object, h.instanceId)?.connector);
    expect(along(20, 20)).toEqual([]);
    expect(along(20, 4)).toContain("c1.k1");
    // The middle of its strut, between the opening and its outer face.
    expect(along(36, 34)).toContain("c1.k1");
  });

  it("gives nothing for a hidden connection, and its own again once shown", () => {
    const l = two();
    l.setHidden(new Set(["c1"]));
    expect(hit(l, 10, 5)).toBeUndefined();
    expect(hit(l, 110, 5)).toBeUndefined();
    expect(hit(l, 210, 5)).toEqual({ id: "c2", connector: "c2.k1" });
    l.setHidden(new Set());
    expect(hit(l, 10, 5)).toEqual({ id: "c1", connector: "c1.k1" });
  });

  it("gives nothing for a hidden connection's instance, even when no ray finds it", () => {
    // Two connections' connectors in one mesh, so only the instance says whose each is.
    const l = layerOf([
      placed("c1.k1", "t:known", [0, 0, 0]),
      placed("c2.k1", "t:known", [100, 0, 0]),
    ]);
    const c1 = bodyOf(l, "c1.k1");
    const c2 = bodyOf(l, "c2.k1");
    expect(c2.mesh).toBe(c1.mesh);
    expect(c2.i).not.toBe(c1.i);
    const own = () => [l.at(c1.mesh, c1.i), l.at(c2.mesh, c2.i)];
    const both = [
      { id: "c1", connector: "c1.k1" },
      { id: "c2", connector: "c2.k1" },
    ];
    expect(own()).toEqual(both);
    l.setHidden(new Set(["c1"]));
    expect(own()).toEqual([undefined, both[1]]);
    l.setHidden(new Set());
    expect(own()).toEqual(both);
  });

  it("gives nothing while connectors are off, whatever object it is asked of", () => {
    const l = two();
    const { mesh, i } = bodyOf(l, "c1.k1");
    l.setShown(false);
    expect(l.pickable()).toEqual([]);
    expect(l.at(mesh, i)).toBeUndefined();
    l.setShown(true);
    expect(hit(l, 10, 5)).toEqual({ id: "c1", connector: "c1.k1" });
  });

  it("never offers a primer or an edge", () => {
    const l = two();
    for (const o of [...l.primers.children, l.xray]) {
      const hits: never[] = [];
      o.raycast(down(0, 0), hits);
      expect(hits).toEqual([]);
      expect(l.pickable()).not.toContain(o);
    }
    expect(l.pickable().every((o) => o instanceof InstancedMesh)).toBe(true);
  });
});

describe("close up (2026-12-07)", () => {
  /** The bodies drawing one record now, by kind: each instance whose matrix isn't zeroed. */
  const drawing = (l: ConnectorLayer, id: string) =>
    l.group.children
      .filter((o): o is InstancedMesh => o instanceof InstancedMesh && o.visible)
      .filter((m) =>
        Array.from({ length: m.count }, (_, i) => i).some((i) => {
          const a = m.instanceMatrix.array as Float32Array;
          return (
            l.at(m, i)?.connector === id && a.subarray(i * 16, i * 16 + 16).some((x) => x !== 0)
          );
        }),
      )
      .map((m) => (m.name.endsWith("(drilled)") ? "drilled" : "body"));

  it("cuts the holes of each bracket shown at 0.4 px/mm or more, where it stands, and of no other", () => {
    const l = layerOf([
      placed("c1.k1", "t:known", [0, 0, 0]),
      placed("c2.k1", "t:known", [5000, 0, 0]),
    ]);
    l.paint(REST);
    expect([drawing(l, "c1.k1"), drawing(l, "c2.k1")]).toEqual([["body"], ["body"]]);
    // The first one near the eye, the second far behind it: each steps on its own.
    l.setDetail((p) => (p[0] < 1000 ? 1 : 0.1));
    expect([drawing(l, "c1.k1"), drawing(l, "c2.k1")]).toEqual([["drilled"], ["body"]]);
    expect(l.counts().near).toBe(1);
    expect(l.list().map((d) => d.near)).toEqual([true, false]);
    // Its rims show with its cut body, the other's don't.
    const rims = lines(l, "connector rims");
    expect(rims.visible).toBe(true);
    const half = alphas(rims).length / 2;
    expect(
      alphas(rims)
        .slice(0, half)
        .every((a) => a === 1),
    ).toBe(true);
    expect(
      alphas(rims)
        .slice(half)
        .every((a) => a === 0),
    ).toBe(true);
    // Back out, both uncut again.
    l.setDetail(() => 0.39);
    expect([drawing(l, "c1.k1"), drawing(l, "c2.k1")]).toEqual([["body"], ["body"]]);
    expect(lines(l, "connector rims").visible).toBe(false);
  });
});

describe("hiding", () => {
  const zero = new Array(16).fill(0);
  const matrix = ({ mesh, i }: { mesh: InstancedMesh; i: number }) =>
    Array.from(mesh.instanceMatrix.array.slice(i * 16, i * 16 + 16));

  it("hides a connection's bodies and both kinds of its edges, and puts them back", () => {
    const l = layerOf([
      seated("c1.k1", "t:pin", [0, 0, 0], 3.79),
      assumed("c1.k2", "t:known", [50, 0, 0]),
      placed("c2.k1", "t:known", [100, 0, 0]),
    ]);
    l.paint(REST);
    const pin = bodyOf(l, "c1.k1");
    const other = bodyOf(l, "c2.k1");
    const was = matrix(pin);
    l.setHidden(new Set(["c1"]));
    l.paint(REST);
    expect(matrix(pin)).toEqual(zero);
    expect(matrix(other)).not.toEqual(zero);
    const solid = (item: string, neck?: number, alpha = 1) =>
      new Array(edgeCount(item, neck).edges * 2).fill(alpha);
    expect(alphas(lines(l, "connector edges"))).toEqual([
      ...solid("t:pin", 3.79, 0),
      ...solid("t:known"),
    ]);
    expect(new Set(alphas(lines(l, "connector edges (dashed)")))).toEqual(new Set([0]));
    expect(l.list().map((d) => d.shown)).toEqual([false, false, true]);
    l.setHidden(new Set());
    l.paint(REST);
    expect(matrix(pin)).toEqual(was);
    expect(new Set(alphas(lines(l, "connector edges (dashed)")))).toEqual(new Set([1]));
  });

  it("follows its own connection alone: hiding its bars leaves it", () => {
    const l = layerOf([seated("c1.k1", "t:pin", [0, 0, 0], 3.79)]);
    l.setHidden(new Set(["b1", "b2"]));
    expect(l.list()[0]?.shown).toBe(true);
  });

  it("stays hidden through a revision, and through Show connectors off and on", () => {
    const list = [placed("c1.k1", "t:known", [0, 0, 0]), placed("c2.k1", "t:known", [50, 0, 0])];
    const l = layerOf(list);
    l.setHidden(new Set(["c1"]));
    l.set({ connectors: list, display: { connectors: DRAWINGS, connectorFasteners: [] } });
    l.paint(REST);
    const shown = () => l.list().map((d) => d.shown);
    expect(shown()).toEqual([false, true]);
    // Its body is not drawn either: the revision's own buffers start hidden. Both are instances of
    // one body, and a hidden one can't be picked, so it is the instance that isn't c2.k1's.
    const kept = bodyOf(l, "c2.k1");
    expect(kept.mesh.count).toBe(2);
    const gone = { mesh: kept.mesh, i: 1 - kept.i };
    expect(matrix(gone)).toEqual(zero);
    expect(matrix(kept)).not.toEqual(zero);
    l.setShown(false);
    expect([l.group.visible, ...shown()]).toEqual([false, false, false]);
    l.setShown(true);
    expect([l.group.visible, ...shown()]).toEqual([true, false, true]);
    expect(matrix(gone)).toEqual(zero);
    const first = alphas(lines(l, "connector edges")).slice(0, edgeCount("t:known").edges * 2);
    expect(new Set(first)).toEqual(new Set([0]));
  });
});

describe("the casing", () => {
  /** Per segment of the casing, an attribute's values: itemSize of them each. */
  const perSegment = (l: ConnectorLayer, name: string): number[][] => {
    const g = casingOf(l).geometry;
    const a = g.getAttribute(name) as InterleavedBufferAttribute;
    return Array.from({ length: g.instanceCount }, (_, i) =>
      [a.getX(i), a.getY(i), a.getZ(i), a.getW(i)].slice(0, a.itemSize),
    );
  };
  const list = [
    seated("c1.k1", "t:pin", [0, 0, 0], 3.79),
    assumed("c2.k1", "t:known", [50, 0, 0]),
    placed("c3.k1", "t:box", [100, 0, 0]),
  ];

  it("lies under every edge, solid ones first, each where its edge is", () => {
    const l = layerOf(list);
    const solid = values(lines(l, "connector edges"), "position");
    const dashed = values(lines(l, "connector edges (dashed)"), "position");
    const to = perSegment(l, "instanceEnd");
    const ends = perSegment(l, "instanceStart").flatMap((a, i) => [...a, ...(to[i] as number[])]);
    expect(ends).toEqual([...solid, ...dashed]);
  });

  it("is dashed where its edge is, in step with it, and never broken under a solid edge", () => {
    const l = layerOf(list);
    const m = casingOf(l).material;
    expect(m.dashed).toBe(true);
    expect([m.dashSize, m.gapSize]).toEqual([DASH.on_px, DASH.off_px]);
    const edges = lines(l, "connector edges (dashed)").material as LineDashedMaterial;
    expect([edges.dashSize, edges.gapSize]).toEqual([DASH.on_px, DASH.off_px]);
    for (const ppm of [0.3, 1, 7.5]) {
      l.setDashScale(ppm);
      expect(m.dashScale).toBe(edges.scale);
    }
    // How far along its dash each end is: the dashed edges' own, and 0 under a solid edge, which
    // stays in the first dash all along.
    const solid = values(lines(l, "connector edges"), "position").length / 6;
    const along = values(lines(l, "connector edges (dashed)"), "lineDistance");
    const d = perSegment(l, "instanceDistanceStart").map((x, i) => [
      x[0],
      perSegment(l, "instanceDistanceEnd")[i]?.[0],
    ]);
    expect(solid).toBeGreaterThan(0);
    expect(d.slice(0, solid).flat()).toEqual(new Array(solid * 2).fill(0));
    expect(d.slice(solid).flat()).toEqual(along);
  });

  it("takes the ink opposite its edge's, and fades and hides with its edge", () => {
    const l = layerOf(list);
    const first = (a: readonly number[]) =>
      new Color(a[0] as number, a[1] as number, a[2] as number).getHex();
    const check = (alpha: number) => {
      const colours = perSegment(l, "instanceColorStart");
      expect(perSegment(l, "instanceColorEnd")).toEqual(colours);
      const alphas = perSegment(l, "instanceAlpha").map((a) => a[0]);
      const solid = values(lines(l, "connector edges"), "color");
      const dashed = values(lines(l, "connector edges (dashed)"), "color");
      const edges = [solid, dashed].flatMap((c) =>
        Array.from({ length: c.length / 8 }, (_, i) => c.slice(i * 8, i * 8 + 4)),
      );
      expect(edges).toHaveLength(colours.length);
      edges.forEach((edge, i) => {
        const ink = first(edge);
        const own = [DARK.edge.connector, DARK.edge.assumed];
        const casing = first(colours[i] as number[]);
        expect(own.map((o) => casingInk(DARK, ink, o))).toContain(casing);
        expect(alphas[i]).toBeCloseTo(edge[3] as number, 6);
        expect(alphas[i]).toBeCloseTo(alpha, 6);
      });
    };
    l.paint(REST);
    check(1);
    l.paint({ ...REST, ghosted: () => true });
    check(GHOST_EDGES.outline);
    l.setHidden(new Set(["c1", "c2", "c3"]));
    l.paint(REST);
    check(0);
  });

  it("paints a placed edge's casing as its own ink's, and an assumed one's as its", () => {
    const l = layerOf([
      placed("c1.k1", "t:known", [0, 0, 0]),
      assumed("c2.k1", "t:known", [50, 0, 0]),
    ]);
    l.paint(REST);
    const [solid, dashed] = [0, perSegment(l, "instanceColorStart").length - 1].map((i) => {
      const c = perSegment(l, "instanceColorStart")[i] as number[];
      return new Color(c[0] as number, c[1] as number, c[2] as number).getHex();
    });
    // Each edge takes the ink its body asks for, and its casing is the other one (call 200).
    const inkOf = (name: string) => {
      const c = values(lines(l, name), "color");
      return new Color(c[0] as number, c[1] as number, c[2] as number).getHex();
    };
    const [solidInk, dashedInk] = [inkOf("connector edges"), inkOf("connector edges (dashed)")];
    expect(solid).toBe(casingInk(DARK, solidInk, DARK.edge.connector));
    expect(dashed).toBe(casingInk(DARK, dashedInk, DARK.edge.assumed));
    // On the light steel body the placed edge takes the dark ink, so its casing is the light one.
    expect([solidInk, solid]).toEqual([DARK.edge.otherInk, DARK.edge.connector]);
  });

  it.each([1, 2, 3])(
    "stands 1 CSS px out on each side of its edge at a pixel ratio of %i",
    (dpr) => {
      // An edge is a WebGL line, 1 device pixel wide; the casing's width is in CSS pixels, as
      // three's `LineSegments2` sets its resolution from the renderer's viewport.
      const l = new ConnectorLayer(DARK, () => dpr);
      l.set({ connectors: list, display: { connectors: DRAWINGS, connectorFasteners: [] } });
      expect(casingOf(l).material.linewidth).toBeCloseTo(1 / dpr + 2 * CASING_PX, 9);
      expect(CASING_PX).toBe(1);
    },
  );

  it("is never picked", () => {
    const l = layerOf(list);
    const hits: never[] = [];
    casingOf(l).raycast(new Raycaster(), hits);
    expect(hits).toEqual([]);
    expect(l.pickable()).not.toContain(casingOf(l));
  });
});

describe("the box the camera fits", () => {
  const list = [
    placed("c1.k1", "t:known", [0, 0, 0]),
    assumed("c1.k2", "t:box", [200, 0, 0]),
    seated("c2.k1", "t:pin", [500, 0, 0], 12),
    seated("c3.k1", "t:nothing", [9000, 0, 0], 40),
    unplaced("c4.k1", "t:known"),
  ];
  const span = (b: Box3) => (b.isEmpty() ? undefined : [b.min.toArray(), b.max.toArray()]);

  it("holds the connectors of the connections asked for, or every one's, as they are drawn", () => {
    const l = layerOf(list);
    expect(span(l.box(new Set(["c1"])))).toEqual([
      [0, -14, 0],
      [238, 14, 38],
    ]);
    expect(span(l.box(new Set(["c2"])))).toEqual([
      [491, -9, -4.48],
      [509, 9, 12],
    ]);
    expect(span(l.box())).toEqual([
      [0, -14, -4.48],
      [509, 14, 38],
    ]);
    // The bodies drawn reach no farther.
    const drawn = new Box3();
    for (const m of bodies(l)) drawn.expandByObject(m);
    expect(l.box().clone().expandByScalar(1e-4).containsBox(drawn)).toBe(true);
  });

  it("holds nothing with no pose, no drawing, or nothing asked for", () => {
    const l = layerOf(list);
    expect(span(l.box())).toBeDefined();
    for (const id of ["c3", "c4", "b1"]) expect(span(l.box(new Set([id])))).toBe(undefined);
    expect(span(l.box(new Set()))).toBe(undefined);
    expect(span(layerOf([]).box())).toBe(undefined);
  });

  it("leaves out a hidden connection, and everything while connectors are off", () => {
    const l = layerOf(list);
    l.setHidden(new Set(["c1", "b1", "b2"]));
    expect(span(l.box(new Set(["c1"])))).toBe(undefined);
    expect(span(l.box(new Set(["c2"])))).toBeDefined();
    expect(span(l.box())).toEqual(span(l.box(new Set(["c2"]))));
    l.setShown(false);
    expect([span(l.box()), span(l.box(new Set(["c2"])))]).toEqual([undefined, undefined]);
    l.setShown(true);
    expect(span(l.box())).toEqual(span(l.box(new Set(["c2"]))));
  });

  it("is the same with the section plane on", () => {
    const l = layerOf(list);
    const before = span(l.box());
    l.setClipping([new Plane(new Vector3(0, 0, 1), -20)]);
    expect(before).toBeDefined();
    expect(span(l.box())).toEqual(before);
  });
});

describe("painting", () => {
  it("paints a body as its state does, and its edges and hatch in an ink that shows on it", () => {
    const l = layerOf([
      placed("c1.k1", "t:guess", [0, 0, 0]),
      assumed("c2.k1", "t:known", [50, 0, 0]),
    ]);
    const states: [string, (own: Hex) => Hex, boolean][] = [
      ["at rest", (own) => own, false],
      ["selected", (own) => mix(own, DARK.selection, 0.78), true],
      ["hovered", (own) => mix(own, DARK.hover, 0.45), false],
      ["picked", () => DARK.tool, false],
    ];
    for (const [state, shade, selected] of states) {
      l.paint({ ...REST, shade: (_, own) => shade(own), selected: () => selected });
      // Its item gives no surface: plain steel, the default.
      const painted = shade(DARK.body.metal.steel);
      expect(colourOf(l, "c1.k1"), state).toBe(painted);
      const ink = (own: Hex, clear: boolean | number) =>
        connectorInk(DARK, selected ? [DARK.edge.selected, own] : [own], painted, clear);
      const first = (a: number[]) =>
        new Color(a[0] as number, a[1] as number, a[2] as number).getHex();
      const solid = ink(DARK.edge.connector, false);
      expect(first(values(lines(l, "connector edges"), "color")), state).toBe(solid);
      // The assumed one's body is faint: its ink is chosen against that.
      expect(first(values(lines(l, "connector edges (dashed)"), "color")), state).toBe(
        ink(DARK.edge.assumed, ASSUMED_FILL * DARK.translucent),
      );
      const { mesh, i } = bodyOf(l, "c1.k1");
      expect(first(values(mesh, "hatchInk").slice(i * 4)), state).toBe(solid);
    }
  });

  it("takes a new theme's edge inks, x-ray and translucency on the records it has, either way", () => {
    // The app's two themes share their translucency and their x-ray's opacity (tokens.ts), so a
    // theme with others of its own shows that each is taken. The bodies keep an item's colour, so
    // only the theme moves their edges' ink.
    const LIGHT = viewTheme("light");
    const OTHER = { ...LIGHT, translucent: 0.6, edge: { ...LIGHT.edge, xray: 0.7 } };
    const ITEM = 0x86aee0;
    const l = layerOf([
      placed("c1.k1", "t:known", [0, 0, 0]),
      assumed("c2.k1", "t:box", [50, 0, 0]),
    ]);
    const paint = { ...REST, own: () => ITEM };
    l.paint(paint);
    const first = (a: number[]) =>
      new Color(a[0] as number, a[1] as number, a[2] as number).getHex();
    const xray = l.xray.material as Material & { color: Color };
    for (const t of [OTHER, DARK]) {
      l.setTheme(t);
      l.paint(paint);
      expect(first(values(lines(l, "connector edges"), "color"))).toBe(
        connectorInk(t, [t.edge.connector], ITEM, false),
      );
      expect(first(values(lines(l, "connector edges (dashed)"), "color"))).toBe(
        connectorInk(t, [t.edge.assumed], ITEM, ASSUMED_FILL * t.translucent),
      );
      expect([xray.color.getHex(), xray.opacity]).toEqual([t.selection, t.edge.xray]);
      expect((bodyOf(l, "c2.k1").mesh.material as Material).opacity).toBe(t.translucent);
    }
    // Each value differs between the two, so each is seen to move.
    expect(connectorInk(OTHER, [OTHER.edge.connector], ITEM, false)).not.toBe(
      connectorInk(DARK, [DARK.edge.connector], ITEM, false),
    );
    expect(
      connectorInk(OTHER, [OTHER.edge.assumed], ITEM, ASSUMED_FILL * OTHER.translucent),
    ).not.toBe(connectorInk(DARK, [DARK.edge.assumed], ITEM, ASSUMED_FILL * DARK.translucent));
    expect(OTHER.selection).not.toBe(DARK.selection);
    expect(OTHER.edge.xray).not.toBe(DARK.edge.xray);
    expect(OTHER.translucent).not.toBe(DARK.translucent);
  });

  it("draws a placed pin's open ring in its own edges' colour, not an assumed one's", () => {
    const l = layerOf([seated("c1.k1", "t:pin", [0, 0, 0], 3.79)]);
    l.paint(REST);
    const hex = (name: string) => {
      const c = values(lines(l, name), "color");
      return new Color(c[0] as number, c[1] as number, c[2] as number).getHex();
    };
    // The ink its solid edges take on its body (call 200), not an assumed one's.
    expect(hex("connector edges (dashed)")).toBe(hex("connector edges"));
    expect(hex("connector edges")).toBe(
      connectorInk(DARK, [DARK.edge.connector], DARK.body.metal.steel, false),
    );
  });

  it("takes its item's colour when the view is coloured by item; context keeps its own", () => {
    const l = layerOf([
      placed("c1.k1", "t:known", [0, 0, 0]),
      assumed("c2.k1", "t:box", [50, 0, 0]),
      placed("c3.k1", "t:known", [100, 0, 0], { context: true }),
    ]);
    const swatch: Record<string, Hex> = { "t:known": 0x86aee0, "t:box": 0x93c47d };
    l.paint({ ...REST, own: (tone, item) => swatch[item] ?? tone });
    expect(colourOf(l, "c1.k1")).toBe(0x86aee0);
    expect(colourOf(l, "c2.k1")).toBe(0x93c47d);
    expect(colourOf(l, "c3.k1")).toBe(DARK.body.context);
    expect(l.list()[2]).toMatchObject({ fill: "translucent" });
    expect(l.counts().context).toBe(1);
  });

  it("fades the edges and the hatch of what is ghosted", () => {
    const l = layerOf([
      placed("c1.k1", "t:guess", [0, 0, 0]),
      placed("c2.k1", "t:guess", [50, 0, 0]),
    ]);
    l.paint({ ...REST, ghosted: (c) => c === "c2" });
    const a = alphas(lines(l, "connector edges"));
    const n = edgeCount("t:guess").edges * 2;
    expect(a).toHaveLength(2 * n);
    expect(new Set(a.slice(0, n))).toEqual(new Set([1]));
    expect(new Set(a.slice(n))).toEqual(new Set([Math.fround(GHOST_EDGES.outline)]));
    const { mesh, i } = bodyOf(l, "c2.k1");
    expect(values(mesh, "hatchInk")[i * 4 + 3]).toBeCloseTo(GHOST_EDGES.outline, 6);
  });
});

describe("the x-ray and the section plane", () => {
  const list = [
    seated("c1.k1", "t:pin", [0, 0, 0], 3.79),
    assumed("c1.k2", "t:known", [50, 0, 0]),
    placed("c2.k1", "t:known", [100, 0, 0]),
  ];

  it("x-rays a selected connection's solid edges solid and its dashed ones dashed", () => {
    const l = layerOf(list);
    const sel = new Set(["c1"]);
    l.setXray(sel);
    expect(l.solidXray(sel)).toHaveLength(edgeCount("t:pin", 3.79).edges * 6);
    expect(l.xray.visible).toBe(true);
    expect(values(l.xray, "position")).toEqual(
      values(lines(l, "connector edges (dashed)"), "position"),
    );
    expect(values(l.xray, "lineDistance")).toEqual(
      values(lines(l, "connector edges (dashed)"), "lineDistance"),
    );
    l.setXray(new Set());
    expect(l.xray.visible).toBe(false);
    expect(l.solidXray(new Set())).toEqual([]);
  });

  it("x-rays nothing hidden, and nothing while connectors are off", () => {
    const l = layerOf(list);
    const sel = new Set(["c1"]);
    l.setHidden(sel);
    l.setXray(sel);
    expect([l.solidXray(sel).length, l.xray.visible]).toEqual([0, false]);
    l.setHidden(new Set());
    l.setShown(false);
    l.setXray(sel);
    expect([l.solidXray(sel).length, l.xray.visible]).toEqual([0, false]);
  });

  it("clips every material it draws with, and its primers', on and off", () => {
    const l = layerOf(list);
    const planes = [new Plane(new Vector3(0, 0, 1), 0)];
    const all = () =>
      [...l.group.children, ...l.primers.children, l.xray].map(
        (o) => (o as Mesh).material as Material,
      );
    l.setClipping(planes);
    l.set({ connectors: list, display: { connectors: DRAWINGS, connectorFasteners: [] } });
    expect(all().length).toBeGreaterThan(6);
    expect(all().every((m) => m.clippingPlanes === planes)).toBe(true);
    l.setClipping(null);
    expect(all().every((m) => m.clippingPlanes === null)).toBe(true);
  });
});

/**
 * The programs three would link, by three's own key (`WebGLPrograms`, the module the renderer
 * uses), so what decides a program here is what decides it in the browser. Its renderer, lights
 * and clipping are stand-ins with the viewer's values. Whether the browser links nothing is
 * `tests/e2e/connectors.spec.ts`'s to say. One for every call, as a renderer has one: a shader
 * material's key holds the ids its cache gives its code, in the order it first meets each code.
 */
const CLIPPING = { numPlanes: 0, numIntersection: 0 };
const PROGRAMS = new WebGLPrograms(
  {
    getRenderTarget: () => null,
    state: { buffers: { depth: { getReversed: () => false } } },
    outputColorSpace: SRGBColorSpace,
    toneMapping: NoToneMapping,
    shadowMap: { enabled: false, type: PCFShadowMap },
  } as never,
  { get: () => undefined } as never,
  { has: () => false } as never,
  { precision: "highp", logarithmicDepthBuffer: false } as never,
  {} as never,
  CLIPPING as never,
);
function keysOf(objects: readonly Object3D[], planes: number): Set<string> {
  CLIPPING.numPlanes = planes;
  const programs = PROGRAMS;
  const none: never[] = [];
  const lights = {
    sun: none,
    directional: [0],
    point: none,
    spot: none,
    spotLightMap: none,
    rectArea: none,
    hemi: [0],
    sunShadowMap: none,
    directionalShadowMap: none,
    pointShadowMap: none,
    spotShadowMap: none,
    numSpotLightShadowsWithMaps: 0,
    numLightProbes: 0,
  };
  const scene = new Scene();
  scene.fog = new Fog(0x000000);
  const out = new Set<string>();
  for (const o of objects) {
    const m = (o as Mesh).material as Material;
    const key = () =>
      out.add(
        programs.getProgramCacheKey(
          programs.getParameters(m, lights as never, [], scene, o, []) as never,
        ),
      );
    // As three's `compile` and its draw do: a two-sided translucent one is drawn in two passes.
    if (m.transparent && m.side === DoubleSide && !m.forceSinglePass) {
      m.side = BackSide;
      key();
      m.side = FrontSide;
      key();
      m.side = DoubleSide;
    } else key();
  }
  return out;
}

describe("shader programs", () => {
  const every = [
    placed("c1.k1", "t:known", [0, 0, 0]),
    placed("c2.k1", "t:guess", [50, 0, 0]),
    seated("c3.k1", "t:pin", [100, 0, 0], 3.79),
    placed("c4.k1", "t:box", [150, 0, 0]),
    assumed("c5.k1", "t:known", [200, 0, 0]),
    assumed("c6.k1", "t:box", [250, 0, 0]),
    placed("c7.k1", "t:known", [300, 0, 0], { context: true }),
  ];
  const states: Partial<ConnectorPaint>[] = [
    {},
    { shade: () => DARK.tool, selected: () => true },
    { ghosted: () => true },
  ];
  /** What the viewer compiles before its first frame, with no connector in the model. */
  const primed = (l: ConnectorLayer) => [...l.primers.children, l.xray];

  it.each([0, 1])("are primed before the first connector, with %i clipping planes", (planes) => {
    const l = layerOf([], {});
    l.setClipping(planes ? [new Plane()] : null);
    const ready = keysOf(primed(l), planes);
    // The opaque surface, the translucent one's two passes, both edges, their one casing (both kinds share it), the dashed x-ray.
    expect(ready.size).toBe(7);
    expect(made.meshes).toEqual([]);
    l.set({ connectors: every, display: { connectors: DRAWINGS, connectorFasteners: [] } });
    for (const s of states) {
      l.paint({ ...REST, ...s });
      l.setXray(new Set(every.map((c) => c.connection)));
      const drawn = keysOf([...l.group.children, l.xray], planes);
      expect([...drawn].filter((k) => !ready.has(k))).toEqual([]);
      expect(drawn.size).toBe(ready.size);
    }
  });

  it("need each primer: without any one, something drawn later has no program", () => {
    const l = layerOf(every);
    l.setXray(new Set(["c5"]));
    const drawn = keysOf([...l.group.children, l.xray], 0);
    const all = primed(l);
    expect(all).toHaveLength(6);
    for (const gone of all) {
      const left = keysOf(
        all.filter((o) => o !== gone),
        0,
      );
      const missed = [...drawn].some((k) => !left.has(k));
      expect(missed, gone.name).toBe(true);
    }
  });

  it("primes with the attributes its bodies and edges really have", () => {
    const l = layerOf(every);
    l.setXray(new Set(["c5"]));
    const shape = (o: Object3D) => {
      const g = (o as Mesh).geometry;
      return Object.keys(g.attributes)
        .sort()
        .map((k) => `${k}:${(g.getAttribute(k) as BufferAttribute).itemSize}`)
        .join();
    };
    const byMaterial = new Map(primed(l).map((o) => [(o as Mesh).material, shape(o)]));
    expect(l.group.children.length).toBeGreaterThan(6);
    for (const o of l.group.children) expect(shape(o)).toBe(byMaterial.get((o as Mesh).material));
    expect(shape(l.xray)).toBe("lineDistance:1,position:3");
    const before = new ConnectorLayer(DARK, () => 1);
    expect(shape(before.xray)).toBe(shape(l.xray));
  });

  it("are kept: no revision, theme or state makes or lets go of a material", () => {
    const l = layerOf(every);
    const objects = () => [...l.group.children, ...l.primers.children, l.xray];
    const used = () => new Set(objects().map((o) => (o as Mesh).material));
    const first = used();
    expect(first.size).toBe(6);
    let gone = 0;
    for (const m of first) (m as Material).addEventListener("dispose", () => gone++);
    for (let i = 0; i < 3; i++) {
      l.set({
        connectors: every.slice(i),
        display: { connectors: DRAWINGS, connectorFasteners: [] },
      });
      l.paint({ ...REST, selected: () => true });
      l.setXray(new Set(["c5"]));
      l.drawn();
      l.setTheme(viewTheme(i % 2 ? "dark" : "light"));
      l.setShown(i % 2 === 0);
    }
    l.setShown(true);
    for (const m of used()) expect(first.has(m)).toBe(true);
    expect(gone).toBe(0);
  });
});

describe("letting go", () => {
  const list = [
    placed("c1.k1", "t:known", [0, 0, 0]),
    assumed("c2.k1", "t:box", [50, 0, 0]),
    seated("c3.k1", "t:pin", [100, 0, 0], 3.79),
  ];
  const input = { connectors: list, display: { connectors: DRAWINGS, connectorFasteners: [] } };
  /** Counts what a generation lets go of: its geometries, and its instances' buffers. */
  function watch(l: ConnectorLayer) {
    const seen = { gone: 0, of: 0 };
    for (const o of l.group.children) {
      const tell = () => seen.gone++;
      (o as Mesh).geometry.addEventListener("dispose", tell);
      seen.of++;
      if (o instanceof InstancedMesh) {
        o.addEventListener("dispose", tell);
        seen.of++;
      }
    }
    return seen;
  }

  it("keeps the generation it replaces until the replacement has been drawn", () => {
    const l = layerOf(list);
    const first = watch(l);
    expect(first.of).toBeGreaterThan(6);
    l.drawn();
    l.set(input);
    expect(first.gone).toBe(0);
    l.drawn();
    expect(first.gone).toBe(first.of);
  });

  it("lets go at once of one that was never drawn, so at most one waits", () => {
    const l = layerOf(list);
    const first = watch(l);
    expect(first.of).toBeGreaterThan(6);
    l.drawn();
    l.set(input);
    const second = watch(l);
    l.set(input);
    expect([first.gone, second.gone]).toEqual([0, second.of]);
    const third = watch(l);
    l.set(input);
    expect([first.gone, third.gone]).toEqual([0, third.of]);
    l.drawn();
    expect(first.gone).toBe(first.of);
  });

  it("does the same with the x-ray's buffer", () => {
    const l = layerOf(list);
    const gone: string[] = [];
    const watchXray = (name: string) =>
      l.xray.geometry.addEventListener("dispose", () => gone.push(name));
    l.setXray(new Set(["c2"]));
    watchXray("drawn");
    l.drawn();
    l.setXray(new Set(["c2", "c3"]));
    watchXray("never drawn");
    expect(gone).toEqual([]);
    l.setXray(new Set(["c3"]));
    expect(gone).toEqual(["never drawn"]);
    l.drawn();
    expect(gone).toEqual(["never drawn", "drawn"]);
  });

  it("lets go of everything when the viewer goes", () => {
    const l = layerOf(list);
    l.drawn();
    const first = watch(l);
    l.set(input);
    const second = watch(l);
    const materials = new Set<Material>();
    const geometries = new Set<BufferGeometry>();
    for (const o of [...l.group.children, ...l.primers.children, l.xray]) {
      materials.add((o as Mesh).material as Material);
    }
    for (const o of [...l.primers.children, l.xray]) geometries.add((o as Mesh).geometry);
    let gone = 0;
    for (const x of [...materials, ...geometries]) {
      (x as Material).addEventListener("dispose", () => gone++);
    }
    l.dispose();
    expect([first.gone, second.gone]).toEqual([first.of, second.of]);
    expect(gone).toBe(materials.size + geometries.size);
  });
});

describe("derive's own records", () => {
  let root: string;
  beforeAll(async () => {
    root = await scratchFixtures();
  });
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  type Look = [id: string, at: V3, status: string, fill: string, line: string, open: boolean];
  const SHAPED = { connections: { c1: { connector: "test-bc:B38-SHAPE" } } };
  it.each<[what: string, golden: string, change: string | object, Look[], [V3, V3] | undefined]>([
    [
      "a box at the only place left",
      "G52",
      {},
      [["c1.k1", [40, 0, 20], "placed", "translucent", "solid", false]],
      [
        [40, -19, 20],
        [140, 19, 120],
      ],
    ],
    [
      "a box whose side is assumed",
      "G52",
      "the post mid-span",
      [["c1.k1", [320, 0, 20], "assumed", "faint", "dashed", false]],
      [
        [320, -19, 20],
        [420, 19, 120],
      ],
    ],
    [
      "the same one, turned round to the side chosen",
      "G52",
      "the post mid-span, -x chosen",
      [["c1.k1", [280, 0, 20], "placed", "translucent", "solid", false]],
      [
        [180, -19, 20],
        [280, 19, 120],
      ],
    ],
    [
      "a known shape",
      "G52",
      SHAPED,
      [["c1.k1", [40, 0, 20], "placed", "opaque", "solid", false]],
      [
        [40, -14, 20],
        [78, 14, 58],
      ],
    ],
    [
      "two pins, their necks' ends open",
      "G55",
      {},
      [
        ["c1.k1", [300, 0, 16.21], "placed", "opaque", "solid", true],
        ["c2.k1", [300, 0, -16.21], "placed", "opaque", "solid", true],
      ],
      [
        [291, -9, -20],
        [309, 9, 20],
      ],
    ],
    ["one that isn't placed", "G52", "the post 5 off the rail's groove", [], undefined],
    [
      "a seated pin that has no drawing",
      "G55",
      "a head on the far face, its height not given",
      [],
      undefined,
    ],
  ])("draws %s", async (what, golden, change, looks, span) => {
    const from = join(root, "golden-gen", golden);
    const dir = `${from}-${what.replaceAll(/\W/g, "-")}`;
    await cp(from, dir, { recursive: true });
    const { cases } = readJson(join(from, "expected.json")) as {
      cases: { name: string; patch: object }[];
    };
    const patch = typeof change === "string" ? cases.find((c) => c.name === change)?.patch : change;
    if (!patch) throw new Error(`${golden} has no case "${change}"`);
    await editJson(join(dir, "alukit.json"), (doc) => Object.assign(doc, mergePatch(doc, patch)));
    const m = await viewOf(dir);
    // Derive has records to draw or to leave out: an empty list would prove nothing.
    expect(m.derived.connectors).toHaveLength(Math.max(looks.length, 1));

    const l = new ConnectorLayer(DARK, () => 1);
    l.set({ connectors: m.derived.connectors, display: m.display });
    l.paint(REST);
    expect(l.list()).toMatchObject(
      looks.map(([id, origin, status, fill, line, open]) => {
        return { id, connection: id.split(".")[0], origin, status, fill, line, open };
      }),
    );
    // Where its bodies are: each mesh's own bounds, turned and moved by its instances, which is
    // exact at these right angles. It isn't the box the camera fits.
    const drawn = new Box3();
    for (const mesh of bodies(l)) drawn.expandByObject(mesh);
    const corners = drawn.isEmpty() ? undefined : [drawn.min.toArray(), drawn.max.toArray()];
    const rounded = corners?.map((p) => p.map((v) => Math.round(v * 100) / 100 + 0));
    expect(rounded).toEqual(span);
  });
});
