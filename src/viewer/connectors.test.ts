import {
  BackSide,
  type BufferAttribute,
  type BufferGeometry,
  Color,
  DoubleSide,
  Fog,
  FrontSide,
  InstancedMesh,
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
import { WebGLPrograms } from "three/src/renderers/webgl/WebGLPrograms.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ConnectorDrawing, ConnectorShape } from "#core/connector-shape.ts";
import { frameMatrix } from "../mesh/data.ts";
import type { ConnectorJson, V3 } from "../mesh/model.ts";
import { viewTheme } from "../ui/theme/tokens.ts";
import { ConnectorLayer, type ConnectorPaint } from "./connectors.ts";
import { connectorInk, GHOST_EDGES, mix } from "./look.ts";
import type { Hex } from "./theme.ts";

/**
 * How the view draws, picks and lets go of a butt's connectors (bc), without WebGL. **The meshes
 * are stand-ins**: a plain block for any shape, so these tests prove the layer and say nothing
 * about a connector's real shape, which `src/mesh/connectors.test.ts` does.
 */

const made = vi.hoisted(() => ({ meshes: [] as string[], edges: [] as string[] }));

vi.mock("../mesh/connectors.ts", () => {
  const name = (s: ConnectorShape, neck?: number) => `${s.kind}/${neck ?? "-"}`;
  return {
    /** STAND-IN: a block 20 × 20 × 20 from its origin. */
    connectorMesh: (s: ConnectorShape, neck?: number) => {
      made.meshes.push(name(s, neck));
      const p: number[] = [];
      const n: number[] = [];
      const quad = (a: V3, b: V3, c: V3, d: V3, normal: V3) => {
        for (const v of [a, b, c, a, c, d]) {
          p.push(...v);
          n.push(...normal);
        }
      };
      const L = 20;
      quad([0, 0, 0], [0, L, 0], [L, L, 0], [L, 0, 0], [0, 0, -1]);
      quad([0, 0, L], [L, 0, L], [L, L, L], [0, L, L], [0, 0, 1]);
      quad([0, 0, 0], [L, 0, 0], [L, 0, L], [0, 0, L], [0, -1, 0]);
      quad([0, L, 0], [0, L, L], [L, L, L], [L, L, 0], [0, 1, 0]);
      quad([0, 0, 0], [0, 0, L], [0, L, L], [0, L, 0], [-1, 0, 0]);
      quad([L, 0, 0], [L, L, 0], [L, L, L], [L, 0, L], [1, 0, 0]);
      return { positions: Float32Array.from(p), normals: Float32Array.from(n) };
    },
    /** STAND-IN: two edges that meet and one apart; a pin with a neck has an open triangle. */
    connectorEdges: (s: ConnectorShape, neck?: number) => {
      made.edges.push(name(s, neck));
      return {
        edges: Float32Array.from([0, 0, 0, 20, 0, 0, 20, 0, 0, 20, 20, 0, 0, 0, 20, 20, 0, 20]),
        ...(s.kind === "pin" && neck !== undefined
          ? { open: Float32Array.from([3, 0, 4, 0, 3, 4, 0, 3, 4, 0, 0, 4, 0, 0, 4, 3, 0, 4]) }
          : {}),
      };
    },
  };
});

beforeEach(() => {
  made.meshes.length = 0;
  made.edges.length = 0;
});

const ANGLE: ConnectorShape = { kind: "angle", ring: [], holes: [], y0: -10, y1: 10 };
const PIN: ConnectorShape = { kind: "pin", head_d: 14, head_h: 4, neck_d: 8 };
const BOX: ConnectorShape = {
  kind: "box",
  box: [
    [0, 0, 0],
    [20, 20, 20],
  ],
};
const DRAWINGS: Record<string, ConnectorDrawing> = {
  "t:known": { fidelity: "parametric", shape: ANGLE, estimated: [] },
  "t:guess": {
    fidelity: "estimated",
    shape: ANGLE,
    estimated: [{ field: "shape/stand_mm", value: 4, low: 3, high: 5 }],
  },
  "t:pin": { fidelity: "partial", shape: PIN, estimated: [] },
  "t:box": { fidelity: "box", shape: BOX, estimated: [] },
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
const unplaced = (id: string, item: string): ConnectorJson => ({
  ...common(id, item),
  status: "unplaced",
  reason: "no-rule",
  text: "nothing says where it stands",
});

const DARK = viewTheme("dark");
const layerOf = (connectors: readonly ConnectorJson[], drawings = DRAWINGS) => {
  const l = new ConnectorLayer(DARK, () => 1);
  l.set({ connectors, display: { connectors: drawings } });
  return l;
};
const REST: ConnectorPaint = {
  own: (tone) => tone,
  shade: (_, own) => own,
  selected: () => false,
  ghosted: () => false,
};

const bodies = (l: ConnectorLayer) =>
  l.group.children.filter((o): o is InstancedMesh => o instanceof InstancedMesh);
const lines = (l: ConnectorLayer, name: string) => {
  const o = l.group.children.find((c) => c.name === name);
  if (!(o instanceof LineSegments)) throw new Error(`no ${name}`);
  return o as LineSegments<BufferGeometry, Material>;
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
      placed("c2.k1", "t:nothing", [100, 0, 0]),
      unplaced("c3.k1", "t:known"),
      assumed("c4.k1", "t:box", [200, 0, 0]),
    ]);
    expect(l.list().map((d) => d.id)).toEqual(["c1.k1", "c4.k1"]);
    expect(bodies(l).reduce((n, m) => n + m.count, 0)).toBe(2);
    expect(l.counts()).toMatchObject({ placed: 1, assumed: 1, context: 0, triangles: 24 });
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
    // Its edges by the same pose: the stand-in's first, (0, 0, 0) to (20, 0, 0), turned.
    expect(values(lines(l, "connector edges"), "position").slice(0, 6)).toEqual([
      40, 5, 20, 40, 25, 20,
    ]);
    expect(l.list()[0]?.origin).toEqual([40, 5, 20]);
  });

  it("draws one instanced mesh per item, neck, fill and context, and meshes each shape once", () => {
    const l = layerOf([
      placed("c1.k1", "t:known", [0, 0, 0]),
      placed("c2.k1", "t:known", [50, 0, 0]),
      assumed("c3.k1", "t:known", [100, 0, 0]),
      placed("c4.k1", "t:known", [150, 0, 0], { context: true }),
      placed("c5.k1", "t:pin", [200, 0, 0], { side: undefined, by: "seat", neck_mm: 3.79 }),
      placed("c6.k1", "t:pin", [250, 0, 0], { side: undefined, by: "seat", neck_mm: 5 }),
    ]);
    expect(
      bodies(l)
        .map((m) => m.count)
        .sort(),
    ).toEqual([1, 1, 1, 1, 2]);
    expect([...made.meshes].sort()).toEqual(["angle/-", "pin/3.79", "pin/5"]);
    expect([...made.edges].sort()).toEqual(["angle/-", "pin/3.79", "pin/5"]);
  });

  it.each([
    // fidelity, status, fill, line, hatched, open
    ["t:known", "placed", "opaque", "solid", false, false],
    ["t:known", "assumed", "translucent", "dashed", false, false],
    ["t:guess", "placed", "opaque", "solid", true, false],
    ["t:guess", "assumed", "translucent", "dashed", true, false],
    ["t:pin", "placed", "opaque", "solid", false, true],
    ["t:box", "placed", "translucent", "solid", false, false],
    ["t:box", "assumed", "translucent", "dashed", false, false],
  ] as const)("%s, %s: %s, %s, hatch %s, open %s", (item, status, fill, line, hatched, open) => {
    const make = status === "placed" ? placed : assumed;
    const neck = item === "t:pin" ? { neck_mm: 3.79 } : {};
    const l = layerOf([make("c1.k1", item, [0, 0, 0], neck)]);
    l.paint(REST);
    expect(l.list()).toMatchObject([{ id: "c1.k1", status, fill, line, hatched, open }]);

    // What is said of it is what is drawn.
    const { mesh, i } = bodyOf(l, "c1.k1");
    const m = mesh.material as Material;
    expect([m.transparent, m.side, m.depthWrite]).toEqual(
      fill === "opaque" ? [false, FrontSide, true] : [true, DoubleSide, false],
    );
    expect(m.opacity).toBe(fill === "opaque" ? 1 : DARK.translucent);
    expect(values(mesh, "hatchInk")[i * 4 + 3]).toBe(hatched ? 1 : 0);
    const count = (name: string) => values(lines(l, name), "position").length / 6;
    expect(count("connector edges")).toBe(line === "solid" ? 3 : 0);
    expect(count("connector edges (dashed)")).toBe((line === "dashed" ? 3 : 0) + (open ? 3 : 0));
  });

  it("never draws what isn't fully known and certain as what is", () => {
    const look = (item: string, make: typeof placed, more = {}) => {
      const [d] = layerOf([make("c1.k1", item, [0, 0, 0], more)]).list();
      return JSON.stringify([d?.fill, d?.line, d?.hatched, d?.open]);
    };
    const certain = look("t:known", placed);
    for (const other of [
      look("t:guess", placed),
      look("t:box", placed),
      look("t:pin", placed, { neck_mm: 3.79 }),
      // A pin with no known neck has no open ring to say so: it is marked all the same.
      look("t:pin", placed),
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
    for (const name of ["connector edges", "connector edges (dashed)"]) {
      expect(lines(l, name).renderOrder).toBeGreaterThan(body);
    }
  });

  it("runs a dash on along edges that meet, from 0 at each that doesn't and at each record", () => {
    const one = [0, 20, 20, 40, 0, 20];
    const l = layerOf([
      assumed("c1.k1", "t:known", [0, 0, 0]),
      assumed("c2.k1", "t:known", [5000, 0, 0]),
      placed("c3.k1", "t:pin", [0, 0, 0], { neck_mm: 3.79 }),
    ]);
    const d = values(lines(l, "connector edges (dashed)"), "lineDistance");
    expect(d.slice(0, 12)).toEqual([...one, ...one]);
    // The open ring, once round: its three edges meet end to end.
    const ring = d.slice(12);
    expect(ring[0]).toBe(0);
    expect(ring[2]).toBe(ring[1]);
    expect(ring[4]).toBe(ring[3]);
    expect(ring[5]).toBeCloseTo(Math.hypot(3, 3) + 3 + 3, 4);
  });

  it("keeps its dashes about the same size on the screen, and never longer than 8 mm", () => {
    const l = layerOf([assumed("c1.k1", "t:known", [0, 0, 0])]);
    const m = lines(l, "connector edges (dashed)").material as Material & {
      scale: number;
      dashSize: number;
      gapSize: number;
    };
    for (const pxPerMm of [0.05, 0.5, 1, 1.5, 3, 12]) {
      l.setDashScale(pxPerMm);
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

  it("gives nothing for a hidden connection, and its own again once shown", () => {
    const l = two();
    l.setHidden(new Set(["c1"]));
    expect(hit(l, 10, 5)).toBeUndefined();
    expect(hit(l, 110, 5)).toBeUndefined();
    expect(hit(l, 210, 5)).toEqual({ id: "c2", connector: "c2.k1" });
    l.setHidden(new Set());
    expect(hit(l, 10, 5)).toEqual({ id: "c1", connector: "c1.k1" });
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

describe("hiding", () => {
  const zero = new Array(16).fill(0);
  const matrix = ({ mesh, i }: { mesh: InstancedMesh; i: number }) =>
    Array.from(mesh.instanceMatrix.array.slice(i * 16, i * 16 + 16));

  it("hides a connection's bodies and both kinds of its edges, and puts them back", () => {
    const l = layerOf([
      placed("c1.k1", "t:pin", [0, 0, 0], { neck_mm: 3.79 }),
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
    expect(alphas(lines(l, "connector edges"))).toEqual([0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1]);
    expect(new Set(alphas(lines(l, "connector edges (dashed)")))).toEqual(new Set([0]));
    expect(l.list().map((d) => d.shown)).toEqual([false, false, true]);
    l.setHidden(new Set());
    l.paint(REST);
    expect(matrix(pin)).toEqual(was);
    expect(new Set(alphas(lines(l, "connector edges (dashed)")))).toEqual(new Set([1]));
  });

  it("follows its own connection alone: hiding its bars leaves it", () => {
    const l = layerOf([placed("c1.k1", "t:pin", [0, 0, 0], { neck_mm: 3.79 })]);
    l.setHidden(new Set(["b1", "b2"]));
    expect(l.list()[0]?.shown).toBe(true);
  });

  it("stays hidden through a revision, and through Show connectors off and on", () => {
    const list = [placed("c1.k1", "t:known", [0, 0, 0]), placed("c2.k1", "t:known", [50, 0, 0])];
    const l = layerOf(list);
    l.setHidden(new Set(["c1"]));
    l.set({ connectors: list, display: { connectors: DRAWINGS } });
    l.paint(REST);
    const shown = () => l.list().map((d) => d.shown);
    expect(shown()).toEqual([false, true]);
    l.setShown(false);
    expect([l.group.visible, ...shown()]).toEqual([false, false, false]);
    l.setShown(true);
    expect([l.group.visible, ...shown()]).toEqual([true, false, true]);
    expect(alphas(lines(l, "connector edges")).slice(0, 6)).toEqual([0, 0, 0, 0, 0, 0]);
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
      const painted = shade(DARK.body.connector);
      expect(colourOf(l, "c1.k1"), state).toBe(painted);
      const ink = (own: Hex, clear: boolean) =>
        connectorInk(DARK, selected ? [DARK.edge.selected, own] : [own], painted, clear);
      const first = (a: number[]) =>
        new Color(a[0] as number, a[1] as number, a[2] as number).getHex();
      const solid = ink(DARK.edge.connector, false);
      expect(first(values(lines(l, "connector edges"), "color")), state).toBe(solid);
      expect(first(values(lines(l, "connector edges (dashed)"), "color")), state).toBe(
        ink(DARK.edge.assumed, true),
      );
      const { mesh, i } = bodyOf(l, "c1.k1");
      expect(first(values(mesh, "hatchInk").slice(i * 4)), state).toBe(solid);
    }
  });

  it("draws a placed pin's open ring in its own edges' colour, not an assumed one's", () => {
    const l = layerOf([placed("c1.k1", "t:pin", [0, 0, 0], { neck_mm: 3.79 })]);
    l.paint(REST);
    const c = values(lines(l, "connector edges (dashed)"), "color");
    expect(new Color(c[0] as number, c[1] as number, c[2] as number).getHex()).toBe(
      DARK.edge.connector,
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
    expect(a[0]).toBe(1);
    expect(a[6]).toBeCloseTo(GHOST_EDGES.outline, 6);
    const { mesh, i } = bodyOf(l, "c2.k1");
    expect(values(mesh, "hatchInk")[i * 4 + 3]).toBeCloseTo(GHOST_EDGES.outline, 6);
  });
});

describe("the x-ray and the section plane", () => {
  const list = [
    placed("c1.k1", "t:pin", [0, 0, 0], { neck_mm: 3.79 }),
    assumed("c1.k2", "t:known", [50, 0, 0]),
    placed("c2.k1", "t:known", [100, 0, 0]),
  ];

  it("x-rays a selected connection's solid edges solid and its dashed ones dashed", () => {
    const l = layerOf(list);
    const sel = new Set(["c1"]);
    l.setXray(sel);
    expect(l.solidXray(sel)).toHaveLength(3 * 6);
    expect(l.xray.visible).toBe(true);
    expect(values(l.xray, "position")).toHaveLength((3 + 3) * 6);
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
    l.set({ connectors: list, display: { connectors: DRAWINGS } });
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
 * `tests/e2e/connectors.spec.ts`'s to say.
 */
function keysOf(objects: readonly Object3D[], planes: number): Set<string> {
  const renderer = {
    getRenderTarget: () => null,
    state: { buffers: { depth: { getReversed: () => false } } },
    outputColorSpace: SRGBColorSpace,
    toneMapping: NoToneMapping,
    shadowMap: { enabled: false, type: PCFShadowMap },
  };
  const programs = new WebGLPrograms(
    renderer as never,
    { get: () => undefined } as never,
    { has: () => false } as never,
    { precision: "highp", logarithmicDepthBuffer: false } as never,
    {} as never,
    { numPlanes: planes, numIntersection: 0 } as never,
  );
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
    placed("c3.k1", "t:pin", [100, 0, 0], { neck_mm: 3.79 }),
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
    // The opaque surface, the translucent one's two passes, both edges, the dashed x-ray.
    expect(ready.size).toBe(6);
    expect(made.meshes).toEqual([]);
    l.set({ connectors: every, display: { connectors: DRAWINGS } });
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
    expect(all).toHaveLength(5);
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
    expect(first.size).toBe(5);
    let gone = 0;
    for (const m of first) (m as Material).addEventListener("dispose", () => gone++);
    for (let i = 0; i < 3; i++) {
      l.set({ connectors: every.slice(i), display: { connectors: DRAWINGS } });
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
    placed("c3.k1", "t:pin", [100, 0, 0], { neck_mm: 3.79 }),
  ];
  const input = { connectors: list, display: { connectors: DRAWINGS } };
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
