import { rm } from "node:fs/promises";
import { join } from "node:path";
import { BoxGeometry, Mesh, MeshBasicMaterial, type Object3D, Raycaster, Vector3 } from "three";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ConnectorDrawing } from "#core/connector-shape.ts";
import { scratchFixtures } from "#core/testing.ts";
import type { BarJson, ConnectorJson, V3 } from "../mesh/model.ts";
import type { Model } from "../ui/model.ts";
import { viewOf } from "../ui/testing.ts";
import { viewTheme } from "../ui/theme/tokens.ts";
import { ConnectorLayer } from "./connectors.ts";
import {
  barHit,
  boxTakes,
  connectorCorners,
  convexHull,
  drawnConnectors,
  hitOn,
  type Pickable,
  type PosedConnector,
  reach,
} from "./pick.ts";
import { faceLocal, findSnap, type P2, type Ray, snapTargets } from "./snap.ts";

/**
 * Picking with a face (editing audit E0.3) and what the view hides (E0.5), on the cart: a ray at
 * a known point of b1 gives b1, the face it enters and its station, found from the derived model;
 * a snap passes over a hidden bar's targets.
 */

let cart: Model;
let root: string;
beforeAll(async () => {
  root = await scratchFixtures();
  cart = await viewOf(join(root, "cart"));
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

const add = (a: V3, b: V3, s = 1): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const neg = (a: V3): V3 => [-a[0], -a[1], -a[2]];

/** The middle of a bar's side face, `s` along it from its design point a. */
function onFace(bar: BarJson, face: "+x" | "-x" | "+y" | "-y", s: number): V3 {
  const [lx, ly] = faceLocal(bar.box_mm, face);
  return add(add(add(bar.a, bar.frame.x, lx), bar.frame.y, ly), bar.frame.z, s);
}

describe("a pick's face and station", () => {
  it("a ray at b1's +x face, 300 along it, enters there", () => {
    const b1 = cart.derived.bars.b1 as BarJson;
    const at = onFace(b1, "+x", 300);
    const ray: Ray = { o: add(at, b1.frame.x, 500), d: neg(b1.frame.x) };
    const h = barHit(ray, b1);
    expect(h).toMatchObject({ face: "+x", at_mm: 300, normal: b1.frame.x });
    for (let i = 0; i < 3; i++) expect(h?.p[i]).toBeCloseTo(at[i] as number, 6);
    // As the viewer reports it: the raycast's point, with the face and station from the model.
    expect(hitOn(cart.derived.bars, "b1", ray, at, [0, 0, 1])).toEqual({
      id: "b1",
      p: at,
      normal: b1.frame.x,
      face: "+x",
      station: { bar: "b1", at_mm: 300 },
    });
  });

  it("a ray down b1's axis enters by its end b; a part's hit keeps the raycast's normal", () => {
    const b1 = cart.derived.bars.b1 as BarJson;
    const mid = onFace(b1, "+x", 0);
    const inside = add(mid, b1.frame.x, -5);
    const ray: Ray = { o: add(inside, b1.frame.z, 5000), d: neg(b1.frame.z) };
    // End b is cut where its butt puts it, at its end plane, not at the design point.
    const cut = (b1.ends.b.point[2] - b1.a[2]) * b1.frame.z[2];
    expect(cut).toBeLessThan(b1.len_mm);
    expect(barHit(ray, b1)).toMatchObject({ face: "b", at_mm: cut, normal: b1.ends.b.normal });
    // A ray beside the bar misses it.
    expect(barHit({ o: add(ray.o, b1.frame.x, 100), d: ray.d }, b1)).toBeUndefined();
    const part = Object.keys(cart.derived.parts)[0] as string;
    expect(hitOn(cart.derived.bars, part, ray, [1, 2, 3], [0, 1, 0])).toEqual({
      id: part,
      p: [1, 2, 3],
      normal: [0, 1, 0],
    });
  });
});

/**
 * Connectors and picking (bc), by real raycasts straight down: at x = 0 a connector covers a bar,
 * at 100 a part, at 200 a fastener that covers a bar, and at 300 nothing; at 400 a fastener
 * covers a connector, and at 500 there is a bar alone. Each place also has a bar far below, which
 * shows what a ray goes on to, but 300 has none.
 */
describe("what a ray reaches (bc)", () => {
  const block = (z: number) => new BoxGeometry(20, 20, 10).translate(0, 0, z);
  const material = new MeshBasicMaterial();
  const bodies = new Map<Object3D, string>();
  const body = (id: string, x: number, z: number) => {
    const m = new Mesh(block(z), material);
    m.position.x = x;
    m.updateMatrixWorld();
    bodies.set(m, id);
  };
  body("b1", 0, 0);
  body("p1", 100, 0);
  body("c9", 200, 20);
  body("b2", 200, 0);
  body("c8", 400, 80);
  body("b4", 500, 0);
  for (const x of [0, 100, 200, 400, 500]) body(`far${x}`, x, -100);
  const model: Pickable = {
    pickable: () => [...bodies.keys()],
    at: (o) => {
      const id = bodies.get(o);
      return id ? { id } : undefined;
    },
  };

  const records = [0, 100, 200, 300, 400].map(
    (x, i): ConnectorJson => ({
      id: `c${i + 1}.k1`,
      connection: `c${i + 1}`,
      item: "t:box",
      end: "b2.a",
      fidelity: "box",
      status: "placed",
      by: "fit",
      pose: { origin: [x, 0, 50], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] },
      side: { face: "+x", across_mm: 0 },
    }),
  );
  const drawing: ConnectorDrawing = {
    fidelity: "box",
    shape: {
      kind: "box",
      box: [
        [-10, -10, 0],
        [10, 10, 10],
      ],
    },
    estimated: [],
    surface: { is: "steel", src: "default" },
  };
  const layer = (connectors: readonly ConnectorJson[]) => {
    const l = new ConnectorLayer(viewTheme("dark"), () => 1);
    l.set({ connectors, display: { connectors: { "t:box": drawing }, connectorFasteners: [] } });
    l.group.updateMatrixWorld(true);
    return l;
  };
  const on = layer(records);
  const off = layer(records);
  off.setShown(false);
  const absent = layer([]);

  const all = { clipped: () => false, hidden: () => false };
  const at = (
    x: number,
    connectors: ConnectorLayer,
    by: "select" | "tool",
    gone: Parameters<typeof reach>[3] = all,
  ) => {
    const ray = new Raycaster(new Vector3(x, 1, 500), new Vector3(0, 0, -1));
    const r = reach(ray, { bodies: model, connectors }, by, gone);
    return r && { id: r.id, ...(r.connector ? { connector: r.connector } : {}), z: r.hit.point.z };
  };
  const PLACES = [0, 100, 200, 300, 400, 500];

  it("gives Select a connector's connection, with its record, where one is in front", () => {
    expect(at(0, on, "select")).toEqual({ id: "c1", connector: "c1.k1", z: 60 });
    expect(at(300, on, "select")).toEqual({ id: "c4", connector: "c4.k1", z: 60 });
    // What is in front of a connector is still what is picked, and has no record.
    expect(at(400, on, "select")).toEqual({ id: "c8", z: 85 });
    expect(at(500, on, "select")).toEqual({ id: "b4", z: 5 });
  });

  it("gives Select what is behind a connector that is off, or that isn't there", () => {
    for (const none of [off, absent]) {
      expect(PLACES.map((x) => at(x, none, "select")?.id)).toEqual([
        "b1",
        "p1",
        "c9",
        undefined,
        "c8",
        "b4",
      ]);
    }
  });

  const cases: [string, Parameters<typeof reach>[3], (string | undefined)[]][] = [
    ["everything shown", all, ["b1", "p1", "c9", undefined, "c8", "b4"]],
    [
      "some bodies hidden",
      { ...all, hidden: (id) => ["b1", "c9", "c8"].includes(id) },
      ["far0", "p1", "b2", undefined, "far400", "b4"],
    ],
    [
      "the section plane at 2 mm",
      { ...all, clipped: (p) => p.z > 2 },
      ["far0", "far100", "far200", undefined, "far400", "far500"],
    ],
    [
      "the section plane between the connectors and the bodies",
      { ...all, clipped: (p) => p.z > 40 },
      ["b1", "p1", "c9", undefined, "far400", "b4"],
    ],
  ];
  it.each(cases)("gives a tool the same with connectors on, off or absent: %s", (_, gone, ids) => {
    const want = PLACES.map((x) => at(x, absent, "tool", gone));
    expect(want.map((r) => r?.id)).toEqual(ids);
    expect(PLACES.map((x) => at(x, on, "tool", gone))).toEqual(want);
    expect(PLACES.map((x) => at(x, off, "tool", gone))).toEqual(want);
  });

  it("goes through a connector the section plane or its connection hides, for Select too", () => {
    expect(at(0, on, "select", { ...all, clipped: (p) => p.z > 45 })?.id).toBe("b1");
    // Cut through, what is left of it is still drawn, and picked: here its far side.
    const cut = { ...all, clipped: (p: Vector3) => p.z > 55 };
    expect(at(0, on, "select", cut)).toEqual({ id: "c1", connector: "c1.k1", z: 50 });
    expect(at(0, on, "select", { ...all, hidden: (id) => id === "c1" })?.id).toBe("b1");
    // Hiding the bars a connector joins leaves the connector.
    const bars = { ...all, hidden: (id: string) => id.startsWith("b") };
    expect(at(0, on, "select", bars)).toMatchObject({ connector: "c1.k1" });
  });
});

describe("which connectors are drawn, and their boxes (bc)", () => {
  const base = { connection: "c1", end: "b2.a", fidelity: "box" } as const;
  // Turned a quarter about Z, and stood at (100, 5, 20).
  const pose = { origin: [100, 5, 20], x: [0, 1, 0], y: [-1, 0, 0], z: [0, 0, 1] } as {
    origin: V3;
    x: V3;
    y: V3;
    z: V3;
  };
  const posed = (item: string): PosedConnector => ({
    ...base,
    id: "c1.k1",
    item,
    status: "placed",
    by: "fit",
    pose,
    side: { face: "+y", across_mm: 0 },
  });
  /**
   * A pin as derive's code places every one: by `seat`, with a neck and no side. So were the 13
   * posed pins measured, in all the cases of G52 to G56, the cart and the brace. One of them has
   * no drawing, and only a pin can be posed without one.
   *
   * The record's type (src/mesh/model.ts) also allows a pin with no neck, which
   * `connectorBounds` takes as 0. None of those 13 was one, and that code makes none. The check
   * that uses one is synthetic, and says nothing of what derive does.
   */
  const seated = (
    item: string,
    fidelity: "partial" | "none",
    neck_mm?: number,
  ): PosedConnector => ({
    ...base,
    id: "c1.k1",
    item,
    fidelity,
    status: "placed",
    by: "seat",
    pose,
    neck_mm,
  });
  const box: ConnectorDrawing = {
    fidelity: "box",
    shape: {
      kind: "box",
      box: [
        [0, -14, 0],
        [38, 14, 30],
      ],
    },
    estimated: [],
    surface: { is: "steel", src: "default" },
  };
  const pin: ConnectorDrawing = {
    fidelity: "partial",
    shape: { kind: "pin", head_d: 18, head_h: 4, neck_d: 8 },
    estimated: [],
    surface: { is: "steel", src: "default" },
  };
  const extent = (pts: readonly V3[]) =>
    [Math.min, Math.max].map((f) => [0, 1, 2].map((k) => f(...pts.map((p) => p[k] as number))));

  it("are the records with a pose whose item has a drawing, in their order", () => {
    const unplaced: ConnectorJson = {
      ...base,
      id: "c1.k2",
      item: "t:box",
      status: "unplaced",
      reason: "clash",
      text: "it meets another",
    };
    const all = [
      seated("t:pin", "partial", 3.79),
      seated("t:none", "none", 40),
      unplaced,
      posed("t:box"),
    ];
    const drawn = drawnConnectors(all, { "t:box": box, "t:pin": pin });
    expect(drawn).toEqual([
      { record: all[0], drawing: pin },
      { record: all[3], drawing: box },
    ]);
    // An item named as something every object has is no drawing.
    expect(drawnConnectors([seated("constructor", "none", 40)], { "t:box": box })).toEqual([]);
    expect(drawnConnectors(undefined, undefined)).toEqual([]);
  });

  it("turn all eight corners of the shape's bounds by the pose", () => {
    const c = connectorCorners(posed("t:box"), box);
    expect(new Set(c.map(String)).size).toBe(8);
    expect(extent(c)).toEqual([
      [86, 5, 20],
      [114, 43, 50],
    ]);
  });

  it("count a pin's neck as its record gives it", () => {
    const far = (neck?: number) =>
      extent(connectorCorners(seated("t:pin", "partial", neck), pin))[1]?.[2];
    // Synthetic: no neck (see `seated`).
    expect(far()).toBe(20);
    expect(far(3.79)).toBeCloseTo(23.79, 9);
    expect(far(12)).toBe(32);
  });
});

describe("what the view hides", () => {
  it("a snap passes over a hidden bar's targets", () => {
    const b1 = cart.derived.bars.b1 as BarJson;
    // Looking along +y at b1's -y face, 1 px a millimetre (the cart's other posts stand behind
    // it, farther from the eye): screen x along the bar, screen y down its x.
    const dotA = (p: V3, u: V3) =>
      (p[0] - b1.a[0]) * u[0] + (p[1] - b1.a[1]) * u[1] + (p[2] - b1.a[2]) * u[2];
    const project = (p: V3): P2 => [dotA(p, b1.frame.z), -dotA(p, b1.frame.x)];
    const centre = onFace(b1, "-y", b1.len_mm / 2);
    const o = {
      at: project(centre),
      ray: { o: add(centre, b1.frame.y, -5000), d: b1.frame.y },
      project,
    };
    const targets = snapTargets({
      nodes: cart.derived.nodes,
      bars: cart.derived.bars,
      parts: cart.derived.parts,
      display: cart.display,
    });
    expect(findSnap(targets, o)?.label).toBe("b1 -y face centre");
    const hidden = findSnap(targets, { ...o, skip: new Set(["b1"]) });
    expect(hidden?.label ?? "").not.toMatch(/\bb1\b/);
  });
});

describe("a box's window and crossing tests (E-UX-10, E2.3)", () => {
  const rect = { x0: 100, y0: 100, x1: 200, y1: 200 };
  // A diagonal bar's outline on the screen, as its corners project: a thin slanted strip.
  const strip: P2[] = [
    [40, 260],
    [50, 270],
    [260, 60],
    [250, 50],
  ];

  it("a window takes what lies wholly inside it", () => {
    expect(
      boxTakes(
        [
          [120, 120],
          [180, 120],
          [150, 180],
        ],
        rect,
        "window",
      ),
    ).toBe(true);
    expect(
      boxTakes(
        [
          [120, 120],
          [250, 120],
          [150, 180],
        ],
        rect,
        "window",
      ),
    ).toBe(false);
    expect(boxTakes(strip, rect, "window")).toBe(false);
  });

  it("a crossing takes what it touches: a corner inside, an edge across, or the box inside it", () => {
    // An outline crossing the box with no corner inside it, either way: its edges cross.
    expect(boxTakes(strip, rect, "crossing")).toBe(true);
    expect(
      boxTakes(
        [
          [120, 120],
          [250, 120],
          [150, 180],
        ],
        rect,
        "crossing",
      ),
    ).toBe(true);
    // A big outline round the whole box.
    expect(
      boxTakes(
        [
          [0, 0],
          [400, 0],
          [400, 400],
          [0, 400],
        ],
        rect,
        "crossing",
      ),
    ).toBe(true);
    // Beside it, and a slanted strip that passes its corner by.
    expect(
      boxTakes(
        [
          [210, 100],
          [300, 100],
          [300, 200],
        ],
        rect,
        "crossing",
      ),
    ).toBe(false);
    expect(
      boxTakes(
        [
          [190, 20],
          [200, 30],
          [300, 130],
          [290, 120],
        ],
        rect,
        "crossing",
      ),
    ).toBe(false);
  });

  it("the outline is the hull of the projected corners, whatever their order", () => {
    expect(
      convexHull([
        [0, 0],
        [10, 10],
        [10, 0],
        [0, 10],
        [5, 5],
      ]),
    ).toHaveLength(4);
    expect(convexHull([[3, 3]])).toEqual([[3, 3]]);
  });
});
