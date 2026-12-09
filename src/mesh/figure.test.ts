import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { CatalogSet } from "#catalog/link.ts";
import { BUILTIN_DIR, openCatalog } from "#catalog/open.ts";
import { ConnectorItem, type Item } from "#catalog/schema/items.ts";
import { type ConnectorShape, connectorDrawing } from "#core/connector-shape.ts";
import { area2, type P2 } from "#core/derive/polygon.ts";
import { catalogItems } from "#core/items.ts";
import { FIXTURES } from "#core/testing.ts";
import { connectorMesh } from "./connectors.ts";
import type { MeshData } from "./data.ts";
import { viewSection } from "./display.ts";
import { type Face3, figureDrawing, figureFaces, viewOf } from "./drawing.ts";
import { barFigure, type Figure, figureSolids, type Solid } from "./figure.ts";
import { itemFigure } from "./item-figure.ts";
import type { V3 } from "./model.ts";

/**
 * What an item without a photo is drawn from, and how (design §8, "cp"): only the dimensions its
 * data gives, hidden faces hidden, and the same drawing every time.
 */

const [std, hiwin, forseti] = (await Promise.all(
  ["std", "ref-hiwin", "forseti"].map(
    async (id) => (await openCatalog(join(BUILTIN_DIR, id), { cwd: BUILTIN_DIR })).set,
  ),
)) as [CatalogSet, CatalogSet, CatalogSet];

/** The test catalog of connectors, made up for placing and drawing them. */
const bc = (
  await openCatalog(join(FIXTURES, "catalogs/test-bc"), { cwd: join(FIXTURES, "catalogs") })
).set;

/** Every bar of the built-in catalogs, each once (a set may hold a catalog another needs too). */
const BARS = [
  ...new Map(
    [std, hiwin, forseti].flatMap((set) => {
      const source = catalogItems(set);
      return [...set.catalogs.values()].flatMap((cat) =>
        [...cat.items.values()].flatMap(({ id }) => {
          const found = source.item(id);
          return found.ok && found.bar ? [[id, { id, bar: found.bar }] as const] : [];
        }),
      );
    }),
  ).values(),
];
const SLOTTED = BARS.filter(({ bar }) => bar.shape === "tslot");

function item(set: CatalogSet, id: string): Item {
  const found = set.get("item", id, id.split(":")[0] as string);
  if (!found) throw new Error(`no ${id}`);
  return found.value.item;
}

/** A synthetic connector, as a catalog writes it. */
const made = (fields: Record<string, unknown>): ConnectorItem =>
  ConnectorItem.parse({
    kind: "connector",
    subtype: "bracket",
    name: "a synthetic connector",
    fits: ["s40-c8"],
    prov: { src: "src", ref: "synthetic" },
    ...fields,
  });

describe("itemFigure: an item's shape from its own data", () => {
  it("draws a socket head cap screw from ISO 4762's sizes", () => {
    // M8x25: dk 13, k 8, s 6; the shank is the thread's nominal diameter.
    expect(itemFigure(item(std, "std:ISO4762-M8x25-12.9"))).toEqual({
      kind: "turned",
      slabs: [
        { form: "round", across: 8, z: [-25, 0] },
        { form: "round", across: 13, z: [0, 8], socket: 6 },
      ],
    });
  });

  it("draws a hexagon head bolt, nuts and washers from their standards' sizes", () => {
    expect(itemFigure(item(std, "std:ISO4017-M12x140-8.8"))).toEqual({
      kind: "turned",
      slabs: [
        { form: "round", across: 12, z: [-140, 0] },
        { form: "hex", across: 18, z: [0, 7.5] },
      ],
    });
    const nut = (across: number, h: number) => ({
      kind: "turned",
      slabs: [{ form: "hex", across, z: [0, h], bore: 8 }],
    });
    expect(itemFigure(item(std, "std:ISO4032-M8"))).toEqual(nut(13, 6.8));
    expect(itemFigure(item(std, "std:DIN985-M8"))).toEqual(nut(13, 8));
    const ring = (d1: number, d2: number, h: number) => ({
      kind: "turned",
      slabs: [{ form: "round", across: d2, z: [0, h], bore: d1 }],
    });
    expect(itemFigure(item(std, "std:ISO7089-8"))).toEqual(ring(8.4, 16, 1.6));
    expect(itemFigure(item(std, "std:DIN7349-8"))).toEqual(ring(8.4, 21, 4));
    expect(itemFigure(item(std, "std:DIN127B-8"))).toEqual(ring(8.1, 14.8, 2));
  });

  it("domes a button head through its rim and its socket, inside its printed height", () => {
    const id = [...(forseti.catalogs.get("forseti")?.items.values() ?? [])].find(
      (li) => (li.item as { standard?: { id?: string } }).standard?.id === "std:ISO7380-1",
    )?.item;
    if (!id) throw new Error("no ISO 7380-1 screw");
    const dims = (id as { dims: Record<string, number | { v: number }> }).dims;
    const v = (k: string) => {
      const x = dims[k];
      return typeof x === "number" ? x : (x?.v as number);
    };
    const f = itemFigure(id);
    if (f?.kind !== "turned") throw new Error("not turned");
    const head = f.slabs.slice(1);
    expect(head[0]?.across).toBe(v("dk_mm"));
    expect(head[0]?.z[0]).toBe(0);
    expect(head[head.length - 1]?.z[1]).toBeCloseTo(v("k_mm"), 9);
    expect(head[head.length - 1]?.socket).toBe(v("s_mm"));
    for (let i = 1; i < head.length; i++) {
      expect(head[i]?.z[0]).toBe(head[i - 1]?.z[1]);
      expect(head[i]?.across).toBe(head[i - 1]?.top);
      expect(head[i]?.top as number).toBeLessThan(head[i]?.across as number);
    }
  });

  it("gives a carriage, or any other part with a box, its box and nothing more", () => {
    expect(itemFigure(item(hiwin, "ref-hiwin:HGH20CA"))).toEqual({
      kind: "box",
      box: [
        [-38.75, -22, -12.9],
        [38.75, 22, 12.5],
      ],
    });
  });

  // By hand, from what test-bc's items hold (all synthetic). What isn't drawn is undefined.
  const CONNECTORS: [string, string | undefined][] = [
    ["B38-SHAPE", "parametric angle"],
    ["B38-EST", "estimated angle"],
    ["QC40", "partial pin"],
    ["QC40-FAR", "partial pin"],
    ["B100", "box box"],
    // Its base leg is thicker than its box is tall, so its shape is no profile.
    ["B38-BAD", "box box"],
    // A pin's head size and a corner's mounts contradict each other, so it's drawn as neither.
    ["B38-HEAD", "box box"],
    // A pin with no head height, with nothing else to draw.
    ["QC40-FAR-NOK", undefined],
    ["B38-BARE", undefined],
    ["CUBE", undefined],
    ["R-QC2", undefined],
  ];
  it.each(CONNECTORS)("draws a connector as connectorDrawing does, or not at all: %s", (id, as) => {
    const connector = item(bc, `test-bc:${id}`);
    if (connector.kind !== "connector") throw new Error(`${id} is no connector`);
    const drawing = connectorDrawing(connector);
    expect(drawing && `${drawing.fidelity} ${drawing.shape.kind}`).toBe(as);
    expect(itemFigure(connector)).toEqual(drawing && { kind: "connector", drawing });
  });

  it("never falls back to a connector's bare box, which connectorDrawing may refuse", () => {
    // Synthetic: thinner than the least length there is, so there's no room in it for a body.
    const thin = made({
      bbox_mm: [
        [0, 0, 0],
        [20, 30, 0.004],
      ],
    });
    expect(connectorDrawing(thin)).toBeUndefined();
    expect(itemFigure(thin)).toBeUndefined();
    // A part that isn't a connector is still its box.
    expect(itemFigure({ ...thin, kind: "generic" } as unknown as Item)?.kind).toBe("box");
  });

  it("draws nothing it would have to guess", () => {
    // The wedge anchor states its thread alone.
    expect(itemFigure(item(std, "std:anchor-M10-wedge"))).toBeUndefined();
    // A panel's thickness is no shape; a fastener with sizes but no standard has no known head.
    const panel = [...(forseti.catalogs.get("forseti")?.items.values() ?? [])].find(
      (li) => li.item.kind === "panel",
    );
    expect(panel && itemFigure(panel.item)).toBeUndefined();
    const screw = item(std, "std:ISO4762-M8x25-12.9");
    expect(itemFigure({ ...screw, head: "a vendor's own" } as Item)).toBeUndefined();
    expect(itemFigure({ ...screw, head: undefined } as Item)).toBeUndefined();
    // A thread it cannot read has no diameter.
    expect(itemFigure({ ...screw, thread: "3/8-16" } as Item)).toBeUndefined();
  });

  const SIZED: [string, readonly string[]][] = [
    ["std:ISO4762-M8x25-12.9", ["dk_mm", "k_mm", "s_mm"]],
    ["std:ISO4017-M12x140-8.8", ["s_mm", "k_mm"]],
    ["std:ISO4032-M8", ["s_mm", "m_mm"]],
    ["std:DIN985-M8", ["s_mm", "h_mm"]],
    ["std:ISO7089-8", ["d1_mm", "d2_mm", "h_mm"]],
    ["std:DIN127B-8", ["d1_mm", "d2_mm", "s_mm"]],
  ];
  it.each(SIZED)("%s: without any one of its sizes there is no drawing", (id, keys) => {
    const it0 = item(std, id) as Item & { dims: Record<string, unknown> };
    expect(itemFigure(it0)).toBeDefined();
    for (const k of keys) {
      const dims = Object.fromEntries(Object.entries(it0.dims).filter(([n]) => n !== k));
      expect(itemFigure({ ...it0, dims } as Item), `without ${k}`).toBeUndefined();
    }
    if ("length_mm" in it0) {
      expect(itemFigure({ ...it0, length_mm: undefined } as Item), "no length").toBeUndefined();
    }
  });
});

// ---------------------------------------------------------------------------------------------

/** Figures that hide parts of themselves in every way the drawings must get right. */
const TSLOT: Figure = {
  kind: "bar",
  length: 60,
  section: {
    outline: [
      [-20, -20],
      [-4, -20],
      [-4, -16],
      [-10, -16],
      [-4, -8],
      [4, -8],
      [10, -16],
      [4, -16],
      [4, -20],
      [20, -20],
      [20, -4],
      [16, -4],
      [16, -10],
      [8, -4],
      [8, 4],
      [16, 10],
      [16, 4],
      [20, 4],
      [20, 20],
      [4, 20],
      [4, 16],
      [10, 16],
      [4, 8],
      [-4, 8],
      [-10, 16],
      [-4, 16],
      [-4, 20],
      [-20, 20],
      [-20, 4],
      [-16, 4],
      [-16, 10],
      [-8, 4],
      [-8, -4],
      [-16, -10],
      [-16, -4],
      [-20, -4],
    ],
    holes: [
      [
        [-3, -3],
        [3, -3],
        [3, 3],
        [-3, 3],
      ],
      [
        [13, 13],
        [17, 13],
        [17, 17],
        [13, 17],
      ],
    ],
  },
};
const FIGURES: [string, Figure][] = [
  ["a T-slot bar with a core and a corner hole", TSLOT],
  ["a nut", { kind: "turned", slabs: [{ form: "hex", across: 13, z: [0, 6.8], bore: 8 }] }],
  [
    "a thin washer",
    { kind: "turned", slabs: [{ form: "round", across: 24, z: [0, 2], bore: 13 }] },
  ],
  [
    "a domed screw",
    {
      kind: "turned",
      slabs: [
        { form: "round", across: 8, z: [-20, 0] },
        { form: "round", across: 14, top: 10, z: [0, 2] },
        { form: "round", across: 10, top: 6, z: [2, 4], socket: 5 },
      ],
    },
  ],
  [
    "a bent angle",
    {
      kind: "shape",
      shape: {
        kind: "bent-angle",
        thickness: 4,
        legs: [50, 40],
        length: 60,
        radius: 4,
        holes: [
          { id: "a1", type: "through", leg: "a", at: [30, 30], d: 9, face: "front" },
          { id: "b1", type: "through", leg: "b", at: [30, 25], d: 9, face: "front" },
        ],
      },
    },
  ],
  [
    "a notched plate",
    {
      kind: "shape",
      shape: {
        kind: "plate",
        thickness: 25,
        outline: [
          [0, 0],
          [100, 0],
          [100, 60],
          [70, 60],
          [70, 20],
          [30, 20],
          [30, 60],
          [0, 60],
        ],
        holes: [],
      },
    },
  ],
  [
    // Its long front wall comes nearer along its length, and the slot's inner wall stands behind
    // its near end: the farther wall's middle is the nearer one, so a sort by middles is wrong.
    "a plate with a slot behind its slanted front",
    {
      kind: "shape",
      shape: {
        kind: "plate",
        thickness: 40,
        outline: [
          [0, 0],
          [-56.2, -102.2],
          [-61.2, -93.6],
          [-44.4, -62.9],
          [-47.9, -56.9],
          [-63.7, -89.3],
          [-96.5, -33.1],
          [-10.1, 17.3],
        ],
        holes: [],
      },
    },
  ],
  [
    "a box",
    {
      kind: "box",
      box: [
        [-30, -20, 0],
        [30, 20, 25],
      ],
    },
  ],
];
const BOX = FIGURES[FIGURES.length - 1]?.[1] as Figure;

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Whether a screen point is inside a face's rings, by the even-odd rule. */
function inside(f: Face3, flat: (p: V3) => readonly [number, number], x: number, y: number) {
  let on = false;
  for (const ring of f.rings) {
    const r = ring.map(flat);
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i] as readonly [number, number];
      const [xj, yj] = r[j] as readonly [number, number];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) on = !on;
    }
  }
  return on;
}

/**
 * Casts a grid of rays at a figure and compares, along each, the face painted last with the
 * nearest one, from the faces' planes alone. Returns the rays that met it, those that met several
 * faces, and the first that found a farther face painted over a nearer one.
 */
function castRays(figure: Figure, N: number) {
  const view = viewOf(figure);
  const faces = figureFaces(figure);
  const flat = (p: V3) => [dot(p, view.right), dot(p, view.up)] as const;
  const pts = faces.flatMap((f) => f.rings.flat()).map(flat);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  let hits = 0;
  let layered = 0;
  let wrong: string | undefined;
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      // Off any round number, so no ray meets an edge.
      const x = x0 + ((x1 - x0) * (i + 0.4837)) / N;
      const y = y0 + ((y1 - y0) * (j + 0.5279)) / N;
      // How near the eye each face's plane is along the ray through (x, y).
      const depths = faces.flatMap((f) => {
        if (!inside(f, flat, x, y)) return [];
        const p0 = f.rings[0]?.[0] as V3;
        const rel = dot(f.normal, p0) - x * dot(f.normal, view.right) - y * dot(f.normal, view.up);
        return [rel / dot(f.normal, view.toward)];
      });
      if (depths.length === 0) continue;
      hits++;
      if (depths.length > 1) layered++;
      const short = Math.max(...depths) - (depths[depths.length - 1] as number);
      if (short > 1e-6) wrong ??= `at ${x.toFixed(2)}, ${y.toFixed(2)} by ${short.toFixed(3)} mm`;
    }
  }
  return { hits, layered, wrong };
}

/**
 * The lines that spill onto a nearer face: a line is wider than its edge, so beside it, by almost
 * half the card's 1 px line, what was painted before it must not be in front of it.
 */
function spills(figure: Figure) {
  const view = viewOf(figure);
  const faces = figureFaces(figure);
  const flat = (p: V3) => [dot(p, view.right), dot(p, view.up)] as const;
  const at = (f: Face3, x: number, y: number) => {
    const rel = dot(f.normal, f.rings[0]?.[0] as V3);
    const off = x * dot(f.normal, view.right) + y * dot(f.normal, view.up);
    return (rel - off) / dot(f.normal, view.toward);
  };
  const pts = faces.flatMap((f) => f.rings.flat()).map(flat);
  const span = (k: 0 | 1) => Math.max(...pts.map((p) => p[k])) - Math.min(...pts.map((p) => p[k]));
  // The drawing's 90 of 100 units are about 142 px of the card's 158.
  const half = (0.4 * Math.max(span(0), span(1))) / 142;
  let lines = 0;
  let spilt = 0;
  faces.forEach((f, j) => {
    for (const [a, b] of f.lines) {
      const [[ax, ay], [bx, by]] = [flat(a), flat(b)];
      const l = Math.hypot(bx - ax, by - ay);
      if (l < 1e-9) continue;
      lines++;
      const beside = [0.15, 0.35, 0.5, 0.65, 0.85].flatMap((t) => [-half, half].map((w) => [t, w]));
      const bad = beside.some(([t, w]) => {
        const x = ax + (t as number) * (bx - ax) - ((by - ay) / l) * (w as number);
        const y = ay + (t as number) * (by - ay) + ((bx - ax) / l) * (w as number);
        const shown = faces.findLastIndex((g, i) => i < j && inside(g, flat, x, y));
        const later = faces.some((g, i) => i >= j && inside(g, flat, x, y));
        const here =
          dot(a, view.toward) * (1 - (t as number)) + dot(b, view.toward) * (t as number);
        return !later && shown >= 0 && at(faces[shown] as Face3, x, y) > here + 1;
      });
      if (bad) spilt++;
    }
  });
  return { lines, spilt };
}

/** Checks that each seam is closed under the later face, and no other; says how many there are. */
function expectSeams(name: string, figure: Figure): number {
  const key = ([p, q]: readonly [V3, V3]) =>
    [p, q]
      .map((v) => v.map((x) => x.toFixed(6)).join(","))
      .sort()
      .join(" ");
  const faces = figureFaces(figure).filter((f) => !f.mark);
  const lined = new Set(faces.flatMap((f) => f.lines.map(key)));
  const first = new Map<string, number>();
  const want: string[] = [];
  faces.forEach((f, i) => {
    for (const r of f.rings) {
      r.forEach((p, k) => {
        const e = key([p, r[(k + 1) % r.length] as V3]);
        const before = first.get(e);
        if (before === undefined) first.set(e, i);
        else if (!lined.has(e)) want.push(`${before} ${e}`);
      });
    }
  });
  const got = faces.flatMap((f, i) => f.seams.map((s) => `${i} ${key(s)}`));
  expect(got.sort(), name).toEqual(want.sort());
  return got.length;
}

/** Checks that a figure's drawing fits its square, fills it, and is the same every time. */
function expectDrawing(figure: Figure): void {
  const a = figureDrawing(figure);
  const b = figureDrawing(JSON.parse(JSON.stringify(figure)) as Figure);
  expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  const n = a.paths.flatMap((p) => p.d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
  expect(n.length).toBeGreaterThan(10);
  expect(Math.min(...n)).toBeGreaterThanOrEqual(0);
  expect(Math.max(...n)).toBeLessThanOrEqual(100);
  // It fills the square: one way or the other it reaches both margins.
  const xs = n.filter((_, i) => i % 2 === 0);
  const ys = n.filter((_, i) => i % 2 === 1);
  const span = (v: number[]) => Math.max(...v) - Math.min(...v);
  expect(Math.max(span(xs), span(ys))).toBeGreaterThan(85);
  for (const p of a.paths) expect(p.d).toMatch(/^[ML0-9. -]+(Z|[ML0-9. Z-])*$/);
}

describe("figureFaces: what is drawn last is what is nearest", () => {
  it.each(FIGURES)("%s, checked by ray casting", (name, figure) => {
    const { hits, layered, wrong } = castRays(figure, 90);
    expect(wrong, "a farther face is painted over a nearer one").toBeUndefined();
    expect(hits).toBeGreaterThan(90);
    // Every one but the two whose faces never overlap gave the check something to order.
    if (name !== "a box" && name !== "a thin washer") expect(layered).toBeGreaterThan(0);
    else expect(layered).toBe(0);
  });

  it("has every bar of the built-in catalogs to check", () => {
    // 31 of Forseti's, 9 of std's and 4 of ref-hiwin's.
    expect(BARS).toHaveLength(44);
    expect(SLOTTED).toHaveLength(27);
  });

  it.each(BARS)("holds for a piece of $id", ({ bar }) => {
    const r = castRays(barFigure(viewSection(bar.section)), 40);
    expect(r.wrong).toBeUndefined();
    expect(r.hits).toBeGreaterThan(100);
    // Every T-slot profile hides walls of its own behind its lips, so each had something to order.
    if (bar.shape === "tslot") expect(r.layered).toBeGreaterThan(0);
  });

  it.each(SLOTTED)("draws no line over a face in front of it, on $id", ({ bar }) => {
    const { lines, spilt } = spills(barFigure(viewSection(bar.section)));
    expect(lines).toBeGreaterThan(20);
    expect(spilt).toBe(0);
  });

  it("draws no face turned away from the eye", () => {
    for (const [name, figure] of FIGURES) {
      const { toward } = viewOf(figure);
      for (const f of figureFaces(figure)) {
        expect(dot(f.normal, toward), name).toBeGreaterThan(0);
        expect(Math.hypot(...f.normal), name).toBeCloseTo(1, 9);
      }
    }
  });

  it("closes each seam between two faces with no line there, under the later one, and no other", () => {
    const seen = FIGURES.reduce((n, [name, figure]) => n + expectSeams(name, figure), 0);
    expect(seen).toBeGreaterThan(20);
  });

  it("closes the seams inside a nut's bore, and none at its hexagon's sharp edges", () => {
    const walls = figureFaces({
      kind: "turned",
      slabs: [{ form: "hex", across: 13, z: [0, 6.8], bore: 8 }],
    }).filter((f) => f.rings.length === 1);
    // A wall's middle is 4 mm or less from the axis in the bore, 6.5 mm on the hexagon.
    const off = (f: Face3) => {
      const r = f.rings[0] as V3[];
      return Math.hypot(...[0, 1].map((k) => r.reduce((s, p) => s + (p[k] as number), 0) / 4));
    };
    const bore = walls.filter((f) => off(f) < 4.1);
    const hex = walls.filter((f) => off(f) > 6);
    expect([bore.length > 4, hex.length]).toEqual([true, 3]);
    // The bore's walls that show are in one run: one seam between each two neighbours.
    expect(bore.reduce((n, f) => n + f.seams.length, 0)).toBe(bore.length - 1);
    expect(hex.reduce((n, f) => n + f.seams.length, 0)).toBe(0);
  });
});

describe("figureDrawing", () => {
  it.each(FIGURES)("%s: fits its square, the same every time", (_name, figure) => {
    expectDrawing(figure);
  });

  it("marks a screw's socket and a part's holes", () => {
    const marks = (f: Figure) => figureDrawing(f).paths.filter((p) => p.tone === "hole").length;
    expect(marks(FIGURES[3]?.[1] as Figure)).toBe(1);
    expect(marks(FIGURES[4]?.[1] as Figure)).toBe(2);
    expect(marks(FIGURES[5]?.[1] as Figure)).toBe(0);
  });

  it("shades a face by how it faces the light, the top lighter than the dark side", () => {
    const tones = figureDrawing(BOX)
      .paths.map((p) => p.tone)
      .filter((t): t is number => typeof t === "number");
    expect(new Set(tones).size).toBe(3);
  });
});

// ---------------------------------------------------------------------------------------------

const printed = (v: number) => ({ v, src: "src" });

/** A synthetic angle, made from its lengths as a catalog's is. Its legs and sides all differ. */
function angle(
  [X, Z]: readonly [number, number],
  [y0, y1]: readonly [number, number],
  shape: Record<string, unknown>,
): ConnectorShape {
  const drawing = connectorDrawing(
    made({
      bbox_mm: [
        [0, y0, 0],
        [X, y1, Z],
      ],
      mounts: [
        {
          plane: { point_mm: [0, 0, 0], normal: [0, 0, -1] },
          holes: [{ at_mm: [X / 2, 0, 0], d_mm: 5 }],
        },
        {
          plane: { point_mm: [0, 0, 0], normal: [-1, 0, 0] },
          holes: [{ at_mm: [0, 0, Z / 2], d_mm: 5 }],
        },
      ],
      shape: { kind: "angle", ...shape },
    }),
  );
  if (drawing?.shape.kind !== "angle") throw new Error("the lengths make no angle");
  return drawing.shape;
}

const PIN = { kind: "pin", head_d: 21, head_h: 6.3, neck_d: 9 } as const;

/**
 * Synthetic connector shapes, and how many openings each has. No box or angle is the same either
 * way along any axis, or with two axes swapped. Nor is a pin along its own, and its head is on
 * one side of its bearing face. So a flipped or swapped axis changes every one.
 */
const SHAPES: [string, ConnectorShape, number][] = [
  [
    "a box",
    {
      kind: "box",
      box: [
        [-15, -40, -3],
        [27, 12, 8],
      ],
    },
    0,
  ],
  ["an angle", angle([90, 61], [-5, 29], { base_mm: printed(11), stand_mm: printed(9) }), 0],
  [
    "an angle with rounded tips",
    angle([90, 61], [-5, 29], {
      base_mm: printed(11),
      stand_mm: printed(9),
      tip_r_mm: printed(7),
    }),
    0,
  ],
  [
    "an angle with a strut",
    angle([113, 97], [-6, 28], {
      base_mm: printed(13),
      stand_mm: printed(12),
      tip_r_mm: printed(5),
      strut: { base_at_mm: printed(82), stand_at_mm: printed(76), t_mm: printed(9) },
    }),
    1,
  ],
  [
    // An outline with two concave corners, and two openings, one of them concave.
    "a concave outline with two openings",
    {
      kind: "angle",
      ring: [
        [0, 0],
        [60, 0],
        [60, 40],
        [40, 40],
        [40, 25],
        [30, 25],
        [30, 40],
        [0, 40],
      ],
      holes: [
        [
          [5, 5],
          [5, 35],
          [25, 35],
          [25, 30],
          [10, 30],
          [10, 5],
        ],
        [
          [45, 5],
          [45, 35],
          [55, 35],
          [55, 5],
        ],
      ],
      y0: 3,
      y1: 10,
      drills: [],
    },
    2,
  ],
  ["a pin with a flat head", PIN, 0],
  ["a pin with a domed head", { ...PIN, dome_r: 14 }, 0],
  ["a pin with a nearly flat dome", { ...PIN, dome_r: 4000 }, 0],
  ["a pin whose head is half a sphere", { ...PIN, head_h: 10.5, dome_r: 10.5 }, 0],
  ["a pin with half a sphere on a straight side", { ...PIN, head_h: 13, dome_r: 10.5 }, 0],
];

type Triangle = readonly [V3, V3, V3];

function triangles({ positions, indices }: MeshData): Triangle[] {
  const order = indices ?? Uint32Array.from({ length: positions.length / 3 }, (_, i) => i);
  const point = (i: number) => {
    const k = 3 * (order[i] as number);
    return [positions[k], positions[k + 1], positions[k + 2]] as unknown as V3;
  };
  return Array.from({ length: order.length / 3 }, (_, t) => [
    point(3 * t),
    point(3 * t + 1),
    point(3 * t + 2),
  ]);
}

const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const times = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** Twice a triangle's area, along its outward normal. */
const spread = ([a, b, c]: Triangle): V3 => times(minus(b, a), minus(c, a));

/** Every corner of a solid, at both its ends, as the painter puts them. */
function corners(s: Solid): V3[] {
  const [U, V, W] = s.axes;
  const point = ([u, v]: P2, w: number): V3 => {
    const p: [number, number, number] = [0, 0, 0];
    p[U] = u;
    p[V] = v;
    p[W] = w;
    return p;
  };
  return [s.ring, ...s.holes]
    .flat()
    .flatMap((p) => [point(p, s.from), point([p[0] * s.taper, p[1] * s.taper], s.to)]);
}

/** A solid's volume: its rings' net area along its length, as it narrows about the axis. */
const solidVolume = ({ ring, holes, from, to, taper: t }: Solid) =>
  [ring, ...holes].reduce((sum, r) => sum + area2(r), 0) *
  Math.abs(to - from) *
  ((1 + t + t * t) / 3);

const bounds = (points: readonly V3[]) =>
  [0, 1, 2].flatMap((k) => {
    const v = points.map((p) => p[k] as number);
    return [Math.min(...v), Math.max(...v)];
  });

/** How many holes go through a closed mesh, from its corners, edges and triangles (Euler). */
function through(tris: readonly Triangle[]): number {
  const name = (p: V3) => p.map((x) => x + 0).join();
  const points = new Set(tris.flat().map(name));
  const edges = new Set(
    tris.flatMap(([a, b, c]) =>
      [
        [a, b],
        [b, c],
        [c, a],
      ].map((e) => (e as V3[]).map(name).sort().join(" ")),
    ),
  );
  return 1 - (points.size - edges.size + tris.length) / 2;
}

/**
 * The picture and the 3D view each turn the same `pinHead` points in the same 32 sides, and sweep
 * the same rings. So a dome loses the same volume to its chords in both, and adds no difference
 * between them. All that is left is that the mesh rounds its coordinates to 32 bits. One moves by
 * at most 2⁻²⁴ of itself, and so a point by at most `delta`. That moves the volume by at most the
 * surface's area times `delta`, and a triangle's area by at most half its perimeter times
 * `delta`. These limits were worked out before the two were compared, and hold for every shape.
 */
const delta = (tris: readonly Triangle[]) =>
  Math.sqrt(3) * 2 ** -24 * Math.max(...tris.flat(2).map(Math.abs));

describe("a connector's figure is the shape the 3D view has (bc)", () => {
  const figureOf = (shape: ConnectorShape): Figure => {
    const fidelity = ({ box: "box", angle: "parametric", pin: "partial" } as const)[shape.kind];
    const surface = { is: "steel", src: "default" } as const;
    return { kind: "connector", drawing: { fidelity, shape, estimated: [], surface } };
  };

  // Without it, nothing below would be about what an item is drawn from.
  beforeEach(() => {
    const figure = itemFigure(item(bc, "test-bc:QC40"));
    expect(figure?.kind, "a connector has a figure of its own").toBe("connector");
  });

  it.each(SHAPES)(
    "%s: its bounds, volume and openings are its triangles'",
    (_, shape, openings) => {
      const solids = figureSolids(figureOf(shape));
      const tris = triangles(connectorMesh(shape, 0));
      const off = delta(tris);
      const got = bounds(solids.flatMap(corners));
      for (const [i, want] of bounds(tris.flat()).entries()) {
        expect(Math.abs((got[i] as number) - want), `bound ${i}`).toBeLessThanOrEqual(off);
      }
      const volume = tris.reduce((sum, [a, b, c]) => sum + dot(a, times(b, c)) / 6, 0);
      const area = tris.reduce((sum, t) => sum + Math.hypot(...spread(t)) / 2, 0);
      expect(volume).toBeGreaterThan(0);
      expect(Math.abs(solids.reduce((sum, s) => sum + solidVolume(s), 0) - volume)).toBeLessThan(
        area * off,
      );
      expect(through(tris)).toBe(openings);
      expect(solids.reduce((n, s) => n + s.holes.length, 0)).toBe(openings);
    },
  );

  it.each(SHAPES)("%s: its faces are its triangles', facing the same way", (_, shape) => {
    const figure = figureOf(shape);
    for (const s of figureSolids(figure)) {
      // Counter-clockwise seen from +w, where u, v and w are x, y and z, turned and not mirrored.
      expect(area2(s.ring)).toBeGreaterThan(0);
      for (const hole of s.holes) expect(area2(hole)).toBeLessThan(0);
      expect(["0,1,2", "1,2,0", "2,0,1"]).toContain(s.axes.join());
    }
    const tris = triangles(connectorMesh(shape, 0));
    const planes = tris.map((t) => {
      const n = spread(t);
      const l = Math.hypot(...n);
      return { at: t[0], n: [n[0] / l, n[1] / l, n[2] / l] as V3 };
    });
    const faces = figureFaces(figure);
    expect(faces.length).toBeGreaterThan(0);
    for (const f of faces) {
      expect(f.mark).toBe(false);
      const on = planes.some(
        ({ at, n }) =>
          n.every((x, k) => Math.abs(x - (f.normal[k] as number)) < 1e-3) &&
          f.rings.flat().every((p) => Math.abs(dot(n, minus(p, at))) < 1e-3),
      );
      expect(on, `a face on no triangle, facing ${f.normal.join()}`).toBe(true);
    }
    // And all of the surface that faces the eye is drawn, once: an opening, or a tip, included.
    const { right, up, toward } = viewOf(figure);
    const flat = (p: V3): P2 => [dot(p, right), dot(p, up)];
    const size = (ring: readonly V3[]) => Math.abs(area2(ring.map(flat)));
    const drawn = faces.reduce((sum, { rings: [outer, ...holes] }) => {
      const cut = holes.reduce((n, h) => n + size(h), 0);
      return sum + size(outer as V3[]) - cut;
    }, 0);
    const seen = tris.reduce((sum, t) => sum + Math.max(0, dot(spread(t), toward) / 2), 0);
    const perimeters = tris.reduce(
      (sum, [a, b, c]) =>
        sum + Math.hypot(...minus(b, a)) + Math.hypot(...minus(c, b)) + Math.hypot(...minus(a, c)),
      0,
    );
    expect(Math.abs(drawn - seen)).toBeLessThan((perimeters / 2) * delta(tris));
  });

  it.each(SHAPES)("%s: what is drawn last is what is nearest", (_, shape, openings) => {
    const { hits, layered, wrong } = castRays(figureOf(shape), 90);
    expect(wrong, "a farther face is painted over a nearer one").toBeUndefined();
    expect(hits).toBeGreaterThan(90);
    // Through an opening, the faces behind it are seen past the ones in front. A box's and a
    // pin's head's faces that show never overlap, so there's no order to get wrong.
    if (openings > 0) expect(layered).toBeGreaterThan(0);
    if (shape.kind !== "angle") expect(layered).toBe(0);
  });

  it.each(SHAPES)("%s: every side, line and seam drawn has a length", (_, shape) => {
    const figure = figureOf(shape);
    const { toward } = viewOf(figure);
    for (const f of figureFaces(figure)) {
      expect(dot(f.normal, toward)).toBeGreaterThan(0);
      expect(Math.hypot(...f.normal)).toBeCloseTo(1, 9);
      const sides = f.rings.flatMap((r) => r.map((p, i) => [p, r[(i + 1) % r.length]] as const));
      for (const [p, q] of [...sides, ...f.lines, ...f.seams]) {
        expect(Math.hypot(...minus(q as V3, p))).toBeGreaterThan(1e-6);
      }
    }
    expectSeams("its seams", figure);
    expectDrawing(figure);
  });

  it.each(SHAPES)("%s: its whole outline is drawn, and over nothing in front of it", (_, shape) => {
    // An edge that only one drawn face has is where the surface turns away from the eye. A gap
    // there would look like a dash, which says that something isn't known.
    const key = (p: V3, q: V3) =>
      [p, q]
        .map((v) => v.map((x) => (x + 0).toFixed(6)).join())
        .sort()
        .join(" ");
    const faces = figureFaces(figureOf(shape));
    const lined = new Set(faces.flatMap((f) => f.lines.map(([p, q]) => key(p, q))));
    const times = new Map<string, number>();
    for (const r of faces.flatMap((f) => f.rings)) {
      for (const [i, p] of r.entries()) {
        const side = key(p, r[(i + 1) % r.length] as V3);
        times.set(side, (times.get(side) ?? 0) + 1);
      }
    }
    const outline = [...times].filter(([, n]) => n === 1).map(([side]) => side);
    expect(outline.length).toBeGreaterThan(3);
    expect(outline.filter((side) => !lined.has(side))).toEqual([]);
    const { lines, spilt } = spills(figureOf(shape));
    expect(lines).toBeGreaterThan(3);
    expect(spilt).toBe(0);
  });

  it.each(SHAPES)("%s: shows its end and openings, or its head's top", (_, shape, openings) => {
    const faces = figureFaces(figureOf(shape));
    if (shape.kind === "pin") {
      // The head points to −z. Its bearing face, at z = 0, would look like the pin's real end.
      expect(faces.some((f) => f.normal[2] < -0.5)).toBe(true);
      expect(faces.some((f) => f.normal[2] > 1e-9)).toBe(false);
    }
    if (shape.kind === "angle") {
      const ends = faces.filter((f) => Math.abs(f.normal[1]) > 0.999);
      expect(ends.map((f) => f.rings.length)).toEqual([1 + openings]);
    }
  });
});
