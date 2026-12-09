import { createHash } from "node:crypto";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { type BufferAttribute, Vector3 } from "three";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { scratchFixtures } from "#core/testing.ts";
import { ProjectHost } from "../server/host.ts";
import { viewModel } from "../server/view.ts";
import {
  angledGeometry,
  barCorners,
  barMapper,
  barSectionAt,
  jointCorners,
  sectionEdgeSets,
  sectionEdges,
  sectionGeometry,
  squareEnds,
  squareMatrix,
} from "./bars.ts";
import type { Mat4, MeshData } from "./data.ts";
import { extentOf, fastenerPoints, shapePoints } from "./extent.ts";
import { angleMesh, holeMarks, MARK_PROUD_MM, partMesh, plateMesh } from "./items.ts";
import type {
  BarJson,
  MeshInput,
  PartJson,
  ViewFastener,
  ViewSection,
  ViewShape,
} from "./model.ts";
import { simplifyRing } from "./outline.ts";
import { fastenerMatrix, holeMatrix, partShape } from "./place.ts";
import { boxMesh, rodMesh } from "./solids.ts";

/**
 * Meshes from the view model (design §8): unit extrusions per section, square bars under one
 * matrix, angled ends exact on their planes, sharp edges only, and display outlines by RDP; the
 * project's plates and bent angles from their shapes, with their holes marked (§4.8).
 */

let root: string;
const models: Record<string, MeshInput> = {};
beforeAll(async () => {
  root = await scratchFixtures();
  for (const p of ["cart", "golden-ends/G27", "golden-gen/G55"]) {
    const h = await ProjectHost.open({ dir: join(root, p), watch: false });
    const m = viewModel(h.snapshot());
    const d = m.derived as unknown as Pick<MeshInput, "bars" | "parts" | "connectors">;
    models[p] = { bars: d.bars, parts: d.parts, connectors: d.connectors, display: m.display };
    await h.close();
  }
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

const rect = (w: number, h: number): ViewSection => ({
  fidelity: "box",
  outline: [
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [w / 2, h / 2],
    [-w / 2, h / 2],
  ],
  holes: [],
  bbox: [
    [-w / 2, -h / 2],
    [w / 2, h / 2],
  ],
});

function positions(a: BufferAttribute | { array: ArrayLike<number> }): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let i = 0; i < a.array.length; i += 3) {
    out.push([a.array[i] as number, a.array[i + 1] as number, a.array[i + 2] as number]);
  }
  return out;
}

describe("display outlines (§3.5)", () => {
  it("drop points within 0.05 mm of the line and keep the corners", () => {
    const ring: [number, number][] = [];
    for (let x = 0; x < 40; x += 0.5) ring.push([x, 0.01 * Math.sin(x)]);
    ring.push([40, 0], [40, 20], [0, 20]);
    expect(simplifyRing(ring)).toEqual([
      [0, 0],
      [40, 0],
      [40, 20],
      [0, 20],
    ]);
    // A flattened circle keeps enough points to stay within the tolerance.
    const circle: [number, number][] = [];
    for (let i = 0; i < 720; i++) {
      const a = (i * Math.PI) / 360;
      circle.push([10 * Math.cos(a), 10 * Math.sin(a)]);
    }
    const s = simplifyRing(circle);
    expect(s.length).toBeLessThan(80);
    expect(s.length).toBeGreaterThan(16);
    // The sagitta of each kept chord is within 0.05 mm: 10 (1 − cos(θ/2)) ≤ 0.05.
    for (let i = 0; i < s.length; i++) {
      const p = s[i] as [number, number];
      const q = s[(i + 1) % s.length] as [number, number];
      const half = Math.hypot(p[0] - q[0], p[1] - q[1]) / 2;
      expect(10 - Math.sqrt(100 - half * half)).toBeLessThanOrEqual(0.05 + 1e-9);
    }
  });
});

describe("bar meshes (§8)", () => {
  it("extrude a section's display outline once, z from 0 to 1, with its sharp edges", () => {
    const g = sectionGeometry(rect(40, 20));
    g.computeBoundingBox();
    expect(g.boundingBox?.min.toArray()).toEqual([-20, -10, 0]);
    expect(g.boundingBox?.max.toArray()).toEqual([20, 10, 1]);
    // A box has 12 edges: four round each end, four along it.
    expect(sectionEdges(g).length / 6).toBe(12);
    const tslot = models.cart?.display.sections["test:TS40"] as ViewSection;
    expect(tslot.holes).toHaveLength(1);
    expect(sectionGeometry(tslot).getAttribute("position").count).toBeGreaterThan(100);
  });

  it("split a section's edges into an outline and a detail set (C §5.2)", () => {
    const segments = (a: Float32Array) => {
      const out = new Set<string>();
      for (let i = 0; i < a.length; i += 6) {
        const p = [a[i], a[i + 1], a[i + 2]].map((x) => (x as number).toFixed(3)).join(",");
        const q = [a[i + 3], a[i + 4], a[i + 5]].map((x) => (x as number).toFixed(3)).join(",");
        out.add([p, q].sort().join(" "));
      }
      return out;
    };
    // A box: its ends and four corners, all outline.
    const box = sectionEdgeSets(rect(40, 20));
    expect(segments(box.outline).size).toBe(12);
    expect(box.detail).toHaveLength(0);

    // A rounded box: no corner is a crease, so its silhouette comes from where each flat face
    // ends: two lines a side, eight in all.
    const r = 4;
    const ring: [number, number][] = [];
    for (const [cx, cy, a0] of [
      [16, -6, -90],
      [16, 6, 0],
      [-16, 6, 90],
      [-16, -6, 180],
    ] as const) {
      for (let k = 0; k <= 8; k++) {
        const a = ((a0 + (90 * k) / 8) * Math.PI) / 180;
        ring.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
      }
    }
    const rounded = sectionEdgeSets({ ...rect(40, 20), outline: ring });
    expect(sectionEdges(sectionGeometry({ ...rect(40, 20), outline: ring })).length / 6).toBe(
      2 * ring.length,
    );
    expect(segments(rounded.outline).size - 2 * ring.length).toBe(8);
    expect(rounded.detail).toHaveLength(0);

    // The T-slot: the outline holds the hull's four corners along the bar; the slots' lips and
    // the core's chamber are detail; together they hold every sharp edge `sectionEdges` finds.
    const tslot = models.cart?.display.sections["test:TS40"] as ViewSection;
    const t = sectionEdgeSets(tslot);
    const outerRing =
      tslot.outline.length - (tslot.outline[0]?.join() === tslot.outline.at(-1)?.join() ? 1 : 0);
    expect(segments(t.outline).size - 2 * outerRing).toBe(4);
    expect(t.detail.length).toBeGreaterThan(0);
    const all = new Set([...segments(t.outline), ...segments(t.detail)]);
    for (const s of segments(sectionEdges(sectionGeometry(tslot))))
      expect(all.has(s), s).toBe(true);
  });

  it("place a square bar with one matrix that agrees with the exact map", () => {
    const m = models.cart as MeshInput;
    for (const [id, bar] of Object.entries(m.bars)) {
      if (!squareEnds(bar)) continue;
      const view = m.display.bars[id];
      if (!view) throw new Error(id);
      const M = squareMatrix(bar, view);
      const map = barMapper(bar, view);
      for (const [x, y, z] of [
        [-20, -20, 0],
        [20, 5, 1],
        [3, -7, 1],
      ] as const) {
        const a = new Vector3(x, y, z).applyMatrix4(M).toArray();
        const b = map(x, y, z);
        for (let k = 0; k < 3; k++) expect(a[k], `${id}`).toBeCloseTo(b[k] as number, 6);
      }
      // The body's length along the axis is the cut length.
      const corners = barCorners(bar, m.display.sections[view.section] as ViewSection, view);
      const t = bar.frame.z;
      const s = corners.map((c) => c[0] * t[0] + c[1] * t[1] + c[2] * t[2]);
      expect(Math.max(...s) - Math.min(...s), id).toBeCloseTo(bar.cut_mm, 1);
    }
  });

  it("put every vertex of an angled end on its plane (G27's shoe, cut square to the strut)", () => {
    const m = models["golden-ends/G27"] as MeshInput;
    const bar = m.bars.b2 as BarJson;
    expect(squareEnds(bar)).toBe(false);
    const view = m.display.bars.b2;
    if (!view) throw new Error("b2");
    const g = angledGeometry(
      sectionGeometry(m.display.sections[view.section] as ViewSection),
      bar,
      view,
    );
    const { point, normal } = bar.ends.b;
    let onPlane = 0;
    let lowest = Number.POSITIVE_INFINITY;
    for (const p of positions(g.getAttribute("position") as BufferAttribute)) {
      const d =
        (p[0] - point[0]) * normal[0] +
        (p[1] - point[1]) * normal[1] +
        (p[2] - point[2]) * normal[2];
      if (Math.abs(d) < 1e-3) onPlane++;
      expect(d).toBeLessThan(1e-3);
      lowest = Math.min(lowest, p[2]);
    }
    expect(onPlane).toBeGreaterThan(0);
    // End a stands on the beam's top face, z = 20 (G27).
    expect(lowest).toBeCloseTo(20, 2);
    // The long and short points, 75 and 45 above the beam (G27), are the prism's extremes.
    const zs = barCorners(bar, m.display.sections[view.section] as ViewSection, view).map(
      (c) => c[2],
    );
    expect(Math.max(...zs)).toBeCloseTo(20 + 75, 1);
  });

  /** The box round some points, each bound to 0.01: [lowest, highest] along X, Y and Z. */
  const boxOf = (ps: readonly (readonly number[])[]) =>
    [0, 1, 2].map((k) => {
      const v = ps.map((p) => p[k] as number);
      return [Math.min(...v), Math.max(...v)].map((x) => Math.round(x * 100) / 100 + 0);
    });

  it("give a bar's section where a plane square to its axis cuts it, past its ends too", () => {
    const m = models["golden-gen/G55"] as MeshInput;
    const bar = m.bars.b1 as BarJson;
    const view = m.display.bars.b1;
    if (!view) throw new Error("b1");
    const section = m.display.sections[view.section] as ViewSection;
    // G55's rail runs along X from 0 to 600, 40 x 40 on its line.
    expect(boxOf(barSectionAt(bar, section, view, [300, 7, -3]))).toEqual([
      [300, 300],
      [-20, 20],
      [-20, 20],
    ]);
    expect(barSectionAt(bar, section, view, [700, 0, 0])).toHaveLength(4);
    expect(boxOf(barSectionAt(bar, section, view, [700, 0, 0]))[0]).toEqual([700, 700]);
  });

  // The designer review's finding 4: a pin inside its post, which Fit framed from inside the bars.
  it("box a joint by its butting end's face and the through bar's section there", () => {
    const m = models["golden-gen/G55"] as MeshInput;
    // The post above the rail, cut on its top, and the one below, cut on its underside.
    expect(boxOf(jointCorners(m, "b2.a", "b1"))).toEqual([
      [280, 320],
      [-20, 20],
      [-20, 20],
    ]);
    expect(boxOf(jointCorners(m, "b3.b", "b1"))).toEqual([
      [280, 320],
      [-20, 20],
      [-20, 20],
    ]);
    // With no through bar known, the end's face alone; nothing for a bar that isn't drawn.
    expect(boxOf(jointCorners(m, "b2.a"))).toEqual([
      [280, 320],
      [-20, 20],
      [20, 20],
    ]);
    expect(jointCorners(m, "b9.a", "b1")).toEqual([]);
    expect(boxOf(jointCorners(m, "b2.a", "b9"))).toEqual(boxOf(jointCorners(m, "b2.a")));
  });
});

type P3 = [number, number, number];

/** A mesh's triangles, each as its three corners and the three vertices' normals. */
function triangles(m: MeshData): { p: [P3, P3, P3]; n: [P3, P3, P3] }[] {
  const at = (a: Float32Array, i: number): P3 => [
    a[i * 3] as number,
    a[i * 3 + 1] as number,
    a[i * 3 + 2] as number,
  ];
  const idx = m.indices ?? Uint32Array.from({ length: m.positions.length / 3 }, (_, i) => i);
  const out: { p: [P3, P3, P3]; n: [P3, P3, P3] }[] = [];
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]] as [number, number, number];
    out.push({
      p: [at(m.positions, a), at(m.positions, b), at(m.positions, c)],
      n: [at(m.normals, a), at(m.normals, b), at(m.normals, c)],
    });
  }
  return out;
}

/** A closed mesh's volume: the sum of its triangles' signed tetrahedra about the origin. */
function volume(m: MeshData): number {
  let v = 0;
  for (const {
    p: [[x0, y0, z0], [x1, y1, z1], [x2, y2, z2]],
  } of triangles(m)) {
    v += x0 * (y1 * z2 - z1 * y2) - y0 * (x1 * z2 - z1 * x2) + z0 * (x1 * y2 - y1 * x2);
  }
  return v / 6;
}

/** The corners of a mesh's box, after a column-major matrix. */
function extent(m: MeshData, M?: Mat4): { min: P3; max: P3 } {
  const min: P3 = [Infinity, Infinity, Infinity];
  const max: P3 = [-Infinity, -Infinity, -Infinity];
  for (const [x, y, z] of positions({ array: m.positions })) {
    const q = M
      ? [0, 1, 2].map(
          (k) =>
            (M[k] as number) * x +
            (M[4 + k] as number) * y +
            (M[8 + k] as number) * z +
            (M[12 + k] as number),
        )
      : [x, y, z];
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k] as number, q[k] as number);
      max[k] = Math.max(max[k] as number, q[k] as number);
    }
  }
  return { min, max };
}

/** Every triangle is wound so that its face points the way its vertices' normals do. */
function woundWithNormals(m: MeshData): void {
  for (const { p, n } of triangles(m)) {
    const [a, b, c] = p;
    const u = [0, 1, 2].map((k) => (b[k] as number) - (a[k] as number));
    const v = [0, 1, 2].map((k) => (c[k] as number) - (a[k] as number));
    const f: P3 = [
      (u[1] as number) * (v[2] as number) - (u[2] as number) * (v[1] as number),
      (u[2] as number) * (v[0] as number) - (u[0] as number) * (v[2] as number),
      (u[0] as number) * (v[1] as number) - (u[1] as number) * (v[0] as number),
    ];
    for (const nv of n) expect(f[0] * nv[0] + f[1] * nv[1] + f[2] * nv[2]).toBeGreaterThan(0);
  }
}

describe("project items (§4.8): the cart's plate, bent angle and placeholder", () => {
  const shapeOf = (id: string) => models.cart?.display.parts[id]?.shape as ViewShape;

  it("reach the view model: shapes with their holes, a placeholder's box, computed masses", () => {
    const parts = (models.cart as MeshInput).display.parts;
    expect(parts.p6).toMatchObject({ translucent: false, mass_src: "calc" });
    expect(parts.p6?.shape).toMatchObject({ kind: "plate", thickness: 8 });
    expect(parts.p6?.shape?.holes).toHaveLength(4);
    expect(parts.p7?.shape).toMatchObject({
      kind: "bent-angle",
      thickness: 3,
      legs: [40, 30],
      length: 50,
      radius: 3,
    });
    expect(parts.p7?.shape?.holes.map((h) => h.leg)).toEqual(["a", "b"]);
    expect(parts.p8).toEqual({
      box: [
        [-60, -45, 0],
        [60, 45, 110],
      ],
      translucent: true,
      placeholder: true,
      mass_kg: 2.8,
      mass_src: "est",
    });
  });

  it("extrude a plate's outline through its thickness", () => {
    const g = plateMesh(shapeOf("p6") as Extract<ViewShape, { kind: "plate" }>);
    expect(extent(g)).toEqual({ min: [0, 0, 0], max: [160, 100, 8] });
    // The outline is 160 × 100 less a 30 × 30 corner cut: 15 550 mm², 8 mm thick.
    expect(volume(g)).toBeCloseTo(15_550 * 8, 6);
    woundWithNormals(g);
    // The outline written clockwise draws the same solid, still wound outward.
    const s = shapeOf("p6") as Extract<ViewShape, { kind: "plate" }>;
    const cw = plateMesh({ ...s, outline: [...s.outline].reverse() });
    expect(volume(cw)).toBeCloseTo(15_550 * 8, 6);
    woundWithNormals(cw);
  });

  it("keep their bytes, now that their prism can have openings (bc)", () => {
    // Recorded from the prism that had none. A plate's corners, its winding, and a bent angle's
    // arcs all show in them.
    const bytes = (m: MeshData) => {
      const h = createHash("sha256");
      for (const a of [m.positions, m.normals, m.indices as Uint32Array]) {
        h.update(`${a.constructor.name}:${a.length};`);
        h.update(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
      }
      return h.digest("hex");
    };
    const plate = (thickness: number, outline: [number, number][]) =>
      plateMesh({ kind: "plate", thickness, outline, holes: [] });
    const bent = (radius: number) =>
      angleMesh({
        kind: "bent-angle",
        thickness: 3,
        legs: [40, 60],
        length: 80,
        radius,
        holes: [],
      });
    const L: [number, number][] = [
      [0, 0],
      [60, 0],
      [60, 20],
      [20, 20],
      [20, 50],
      [0, 50],
    ];
    const [first] = L as [[number, number]];
    const lPlate = "d30d84bef7f5ebc894340a8f838ef781e062855d50f953ed3f61371c1cf4e8bd";
    expect(
      bytes(
        plate(8, [
          [0, 0],
          [160, 0],
          [160, 100],
          [0, 100],
        ]),
      ),
    ).toBe("b3f912148558b1822517182e13651689d29151bcbbe2be022ba55160b929004e");
    expect(bytes(plate(3.5, [...L].reverse()))).toBe(lPlate);
    expect(bytes(plate(3.5, [first, ...L, first]))).toBe(lPlate);
    expect(bytes(bent(0))).toBe("a6a68c5116772044eb2cd75cd05b055d958826d633a1f4755971bcf100df615e");
    expect(bytes(bent(2.5))).toBe(
      "7d0d31b47203709293bae119f8daab824e405b6e0b1b8f0eefca7f9334df674f",
    );
  });

  it("draw a bent angle as two legs and a bend, in its own frame", () => {
    const s = shapeOf("p7") as Extract<ViewShape, { kind: "bent-angle" }>;
    const g = angleMesh(s);
    const box = extent(g);
    // Leg a along +y on the mounting face, leg b up +z, each to the outside of the other.
    for (let k = 0; k < 3; k++) {
      expect(box.min[k]).toBeCloseTo(0, 9);
      expect(box.max[k]).toBeCloseTo([50, 40, 30][k] as number, 9);
    }
    // Every vertex is on a leg's flat or in the bend: between the inside and outside arcs. (The
    // positions are float32: a few parts in 10⁸.)
    const T = s.thickness;
    const c = s.radius + T;
    const eps = 1e-5;
    for (const [, y, z] of positions({ array: g.positions })) {
      const r = Math.hypot(y - c, z - c);
      const inBend = y <= c + eps && z <= c + eps;
      if (inBend) {
        expect(r).toBeGreaterThan(s.radius - eps);
        expect(r).toBeLessThan(c + eps);
      } else expect(Math.min(y, z)).toBeLessThan(T + eps);
    }
    // Its volume is the section's area times the length: two flats and a quarter annulus, the
    // annulus drawn in 8 chords (within 0.1 % of the true area).
    const area = (40 - c) * T + (30 - c) * T + (Math.PI / 4) * (c * c - s.radius ** 2);
    const v = volume(g);
    expect(Math.abs(v / (area * 50) - 1)).toBeLessThan(1e-3);
    woundWithNormals(g);
    // With no bend radius the inside corner is sharp: two flats overlapping in a T × T square.
    const sharp = angleMesh({ ...s, radius: 0 });
    const sharpArea = 40 * T + 30 * T - T * T - (T * T - (Math.PI / 4) * T * T);
    expect(Math.abs(volume(sharp) / (sharpArea * 50) - 1)).toBeLessThan(1e-3);
    woundWithNormals(sharp);
  });

  it("draw a placeholder, and a part with no shape, as its box", () => {
    const m = models.cart as MeshInput;
    const placed = partShape(m.parts.p8 as PartJson, m.display.parts.p8);
    expect(placed).toMatchObject({ translucent: true, placeholder: true });
    expect(placed?.shape).toBeUndefined();
    expect(partMesh(placed as NonNullable<typeof placed>)).toEqual(
      boxMesh([-60, -45, 0], [60, 45, 110]),
    );
    const plate = partShape(m.parts.p6 as PartJson, m.display.parts.p6);
    expect(plate).toMatchObject({ translucent: false, placeholder: false });
    expect(plate?.shape?.kind).toBe("plate");
  });

  it("mark each hole through the material from its face, and each mouth on that face", () => {
    const P = MARK_PROUD_MM;
    // The plate: h1 M6 (tap drill 5.00) through, h3 Ø6.6 counterbored Ø11 × 4 from the front.
    const plate = holeMarks(shapeOf("p6"));
    expect(plate).toHaveLength(4 + 2);
    expect(plate[0]).toEqual({
      hole: "h1",
      type: "threaded",
      rod: "drill",
      centre: [20, 20, 4],
      axis: [0, 0, 1],
      len: 8 + 2 * P,
      d: 5,
    });
    const cbore = plate.filter((m) => m.centre[0] === 140 && m.centre[1] === 80);
    expect(cbore).toEqual([
      {
        hole: "h3",
        type: "counterbored",
        rod: "drill",
        centre: [140, 80, 4],
        axis: [0, 0, 1],
        len: 8 + 2 * P,
        d: 6.6,
      },
      {
        hole: "h3",
        type: "counterbored",
        rod: "counterbore",
        centre: [140, 80, (8 - 4 + 8 + P) / 2],
        axis: [0, 0, 1],
        len: 4 + P,
        d: 11,
      },
    ]);
    // The bent angle: a1 through leg a (across z), b1 M4 (tap drill 3.30) through leg b (across y).
    expect(holeMarks(shapeOf("p7"))).toEqual([
      {
        hole: "a1",
        type: "through",
        rod: "drill",
        centre: [25, 22, 1.5],
        axis: [0, 0, 1],
        len: 3 + 2 * P,
        d: 5.5,
      },
      {
        hole: "b1",
        type: "threaded",
        rod: "drill",
        centre: [25, 1.5, 18],
        axis: [0, 1, 0],
        len: 3 + 2 * P,
        d: 3.3,
      },
    ]);
  });

  it("place each mark's rod (a unit rod along y) on its hole, in the part's frame", () => {
    const P = MARK_PROUD_MM;
    const near = (got: P3, want: P3) => {
      for (let k = 0; k < 3; k++) expect(got[k]).toBeCloseTo(want[k] as number, 9);
    };
    const rod = rodMesh(16);
    // h1: Ø5.00 about (20, 20), through the 8 mm plate and P proud of each face.
    const [h1] = holeMarks(shapeOf("p6"));
    const a = extent(rod, holeMatrix(h1 as NonNullable<typeof h1>));
    near(a.min, [17.5, 17.5, -P]);
    near(a.max, [22.5, 22.5, 8 + P]);
    // b1 on leg b runs across y, through its 3 mm.
    const b1 = holeMarks(shapeOf("p7"))[1];
    const b = extent(rod, holeMatrix(b1 as NonNullable<typeof b1>));
    near(b.min, [25 - 1.65, -P, 18 - 1.65]);
    near(b.max, [25 + 1.65, 3 + P, 18 + 1.65]);
  });
});

describe("bodies (§4.9's bbox()): what the viewer draws and the GLB holds, as points", () => {
  const shapeOf = (id: string) => models.cart?.display.parts[id]?.shape as ViewShape;
  const near = (got: readonly number[], want: readonly number[]) => {
    for (let k = 0; k < 3; k++) expect(got[k]).toBeCloseTo(want[k] as number, 12);
  };

  it("give a project shape's vertices, the very ones its mesh has", () => {
    const plate = shapeOf("p6") as Extract<ViewShape, { kind: "plate" }>;
    const angle = shapeOf("p7") as Extract<ViewShape, { kind: "bent-angle" }>;
    // By hand: the plate's outline through its 8 mm; the angle 50 long, legs 40 and 30.
    expect(extentOf(shapePoints(plate))).toEqual({ min: [0, 0, 0], max: [160, 100, 8] });
    expect(extentOf(shapePoints(angle))).toEqual({ min: [0, 0, 0], max: [50, 40, 30] });
    // Every vertex is one of its mesh's, and every one of its mesh's is among them.
    for (const [s, mesh] of [
      [plate, plateMesh(plate)],
      [angle, angleMesh(angle)],
    ] as const) {
      const key = (p: readonly number[]) => p.map((x) => Math.fround(x)).join(",");
      const points = new Set(shapePoints(s).map(key));
      const drawn = new Set([...positions({ array: mesh.positions })].map(key));
      expect(points).toEqual(drawn);
    }
  });

  it("give a fastener's rod: from its head along its axis, its diameter across", () => {
    // By hand: an M10 rod 110 long from (545, 250, 85) along +X (the cart's c23.f1). Its 12 sides
    // have vertices at 0°, 90°, 180° and 270°, so it reaches 5 either side in y and z.
    const f: ViewFastener = {
      connection: "c23",
      k: 1,
      item: "test:M10-ROD",
      head: [545, 250, 85],
      axis: [1, 0, 0],
      len: 110,
      d: 10,
      surface: "steel",
    };
    const e = extentOf(fastenerPoints(f)) as { min: P3; max: P3 };
    near(e.min, [545, 245, 80]);
    near(e.max, [655, 255, 90]);
    // The rod the viewer and the GLB draw reaches the same.
    const drawn = extent(rodMesh(), fastenerMatrix(f));
    near(e.min, drawn.min);
    near(e.max, drawn.max);
  });
});
