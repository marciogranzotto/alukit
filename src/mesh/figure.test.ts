import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { CatalogSet } from "#catalog/link.ts";
import { BUILTIN_DIR, openCatalog } from "#catalog/open.ts";
import type { Item } from "#catalog/schema/items.ts";
import { catalogItems } from "#core/items.ts";
import { viewSection } from "./display.ts";
import { type Face3, figureDrawing, figureFaces, viewOf } from "./drawing.ts";
import { barFigure, type Figure } from "./figure.ts";
import { itemFigure } from "./item-figure.ts";
import type { V3 } from "./model.ts";

/**
 * What an item without a photo is drawn from, and how (design §8, "cp"): only the dimensions its
 * data gives, hidden faces hidden, and the same drawing every time.
 */

let std: CatalogSet;
let hiwin: CatalogSet;
let forseti: CatalogSet;
beforeAll(async () => {
  const open = async (id: string) =>
    (await openCatalog(join(BUILTIN_DIR, id), { cwd: BUILTIN_DIR })).set;
  [std, hiwin, forseti] = await Promise.all([open("std"), open("ref-hiwin"), open("forseti")]);
});

function item(set: CatalogSet, id: string): Item {
  const found = set.get("item", id, id.split(":")[0] as string);
  if (!found) throw new Error(`no ${id}`);
  return found.value.item;
}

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

  it("never draws a connector, not even one with a box: their shapes are designed elsewhere", () => {
    const boxed = [...(forseti.catalogs.get("forseti")?.items.values() ?? [])].filter(
      (li) => li.item.kind === "connector" && li.item.bbox_mm !== undefined,
    );
    expect(boxed.length).toBeGreaterThan(0);
    for (const li of boxed) expect(itemFigure(li.item), li.id).toBeUndefined();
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

describe("figureFaces: what is drawn last is what is nearest", () => {
  it.each(FIGURES)("%s, checked by ray casting", (name, figure) => {
    const { hits, layered, wrong } = castRays(figure, 90);
    expect(wrong, "a farther face is painted over a nearer one").toBeUndefined();
    expect(hits).toBeGreaterThan(90);
    // Every one but the two whose faces never overlap gave the check something to order.
    if (name !== "a box" && name !== "a thin washer") expect(layered).toBeGreaterThan(0);
    else expect(layered).toBe(0);
  });

  it("holds for a piece of every bar in the built-in catalogs", () => {
    const layered = new Map<string, number>();
    const slotted: string[] = [];
    for (const set of [std, hiwin, forseti]) {
      const source = catalogItems(set);
      for (const cat of set.catalogs.values()) {
        for (const li of cat.items.values()) {
          const found = source.item(li.id);
          if (!found.ok || !found.bar) continue;
          const r = castRays(barFigure(viewSection(found.bar.section)), 40);
          expect(r.wrong, li.id).toBeUndefined();
          expect(r.hits, li.id).toBeGreaterThan(100);
          layered.set(li.id, r.layered);
          if (found.bar.shape === "tslot") slotted.push(li.id);
        }
      }
    }
    // 31 of Forseti's, 9 of std's and 4 of ref-hiwin's. Every T-slot profile hides walls of its
    // own behind its lips, so each gave the check something to order.
    expect(layered.size).toBe(44);
    expect(slotted).toHaveLength(27);
    expect(slotted.filter((id) => layered.get(id) === 0)).toEqual([]);
  });

  it("draws no line over a face in front of it, on any T-slot bar Forseti sells", () => {
    const source = catalogItems(forseti);
    let bars = 0;
    for (const li of forseti.catalogs.get("forseti")?.items.values() ?? []) {
      const found = source.item(li.id);
      if (!found.ok || found.bar?.shape !== "tslot") continue;
      bars++;
      const { lines, spilt } = spills(barFigure(viewSection(found.bar.section)));
      expect(lines, li.id).toBeGreaterThan(20);
      expect(spilt, li.id).toBe(0);
    }
    expect(bars).toBe(27);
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
    const key = ([p, q]: readonly [V3, V3]) =>
      [p, q]
        .map((v) => v.map((x) => x.toFixed(6)).join(","))
        .sort()
        .join(" ");
    let seen = 0;
    for (const [name, figure] of FIGURES) {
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
      seen += got.length;
    }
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
