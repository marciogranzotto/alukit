import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import {
  type ConnectorShapeProblem,
  connectorDrawing,
  connectorShapeProblems,
} from "#core/connector-shape.ts";
import { checkCatalog } from "./check.ts";
import { BUILTIN_DIR, openCatalog } from "./open.ts";
import { at, checkTest, fixtureCopy, patchJson } from "./testing.ts";

/**
 * `alukit catalog check` on a connector's `shape` (docs/notes/butt-connectors-3d-plan.md §4,
 * "bc"): an error for everything that keeps it from being drawn, so a catalog that passes has no
 * shape that falls back to its box.
 */

const src = (v: number) => ({ v, src: "src" });
const est = (v: number, low: number, high: number) => ({
  v,
  src: "est",
  low,
  high,
  note: "synthetic",
});

/** A made-up bracket as a catalog writes it: 61 × 61 and 26 wide, with legs 11 and 9 thick. */
const BRACKET = {
  kind: "connector",
  subtype: "bracket",
  name: "A synthetic bracket with a shape",
  fits: ["s40-c8"],
  bbox_mm: [
    [0, -13, 0],
    [61, 13, 61],
  ],
  mounts: [
    {
      plane: { point_mm: [0, 0, 0], normal: [0, 0, -1] },
      holes: [{ at_mm: [23, 0, 0], d_mm: 8 }],
    },
    {
      plane: { point_mm: [0, 0, 0], normal: [-1, 0, 0] },
      holes: [{ at_mm: [0, 0, 23], d_mm: 8 }],
    },
  ],
  shape: { kind: "angle", base_mm: src(11), stand_mm: src(9) },
};
const strut = { base_at_mm: src(45), stand_at_mm: src(45), t_mm: src(3) };
const chamfer = { base_at_mm: src(25), stand_at_mm: src(25), r_mm: src(4) };

/** The check's shape diagnostics for the test catalog with one more item. */
async function checkWith(item: Record<string, unknown>) {
  const root = await fixtureCopy();
  await patchJson(join(root, "test", "catalog.json"), (data) => {
    at(data, "items")["SHAPED-1"] = item;
  });
  const { report, set } = await checkTest(root);
  const li = set.catalogs.get("test")?.items.get("SHAPED-1");
  if (li?.item.kind !== "connector") throw new Error("the item did not load");
  return {
    report,
    shape: report.diagnostics.filter((d) => d.code === "connector-shape"),
    item: li.item,
  };
}

describe("catalog check on a connector's shape (bc)", () => {
  let errorsWithout: number;
  beforeAll(async () => {
    const { report } = await checkTest(await fixtureCopy());
    errorsWithout = report.counts.errors;
    expect(report.diagnostics.filter((d) => d.code === "connector-shape")).toEqual([]);
  });

  it.each([
    ["all printed", {}],
    ["a rounded tip", { tip_r_mm: src(7) }],
    ["a strut", { strut }],
    ["a solid chamfer, blended", { chamfer }],
    ["an estimate with its range and note", { stand_mm: est(9, 8.8, 9.2) }],
  ])("passes a shape that can be drawn: %s", async (_, over) => {
    const { report, shape, item } = await checkWith({
      ...BRACKET,
      shape: { ...BRACKET.shape, ...over },
    });
    expect(shape).toEqual([]);
    expect(report.counts.errors).toBe(errorsWithout);
    expect(connectorDrawing(item)?.shape.kind).toBe("angle");
  });

  it.each([
    ["no source of its own", { shape: { ...BRACKET.shape, base_mm: 11 } }, "shape/base_mm"],
    [
      "two lengths with no source, both reported",
      { shape: { kind: "angle", base_mm: 11, stand_mm: 9 } },
      ["shape/base_mm", "shape/stand_mm"],
    ],
    [
      "an estimate with no range",
      { shape: { ...BRACKET.shape, stand_mm: { v: 9, src: "est", note: "synthetic" } } },
      "shape/stand_mm",
    ],
    [
      "an estimate with no note",
      { shape: { ...BRACKET.shape, stand_mm: { v: 9, src: "est", low: 8.8, high: 9.2 } } },
      "shape/stand_mm",
    ],
    [
      "a leg as thick as the box",
      { shape: { ...BRACKET.shape, base_mm: src(61) } },
      "shape/base_mm",
    ],
    [
      "a tip rounder than a leg",
      { shape: { ...BRACKET.shape, tip_r_mm: src(9.5) } },
      "shape/tip_r_mm",
    ],
    [
      "a strut that leaves no opening",
      { shape: { ...BRACKET.shape, strut: { ...strut, t_mm: src(26) } } },
      "shape/strut/t_mm",
    ],
    [
      "a strut past a leg's end",
      { shape: { ...BRACKET.shape, strut: { ...strut, base_at_mm: src(62) } } },
      "shape/strut/base_at_mm",
    ],
    [
      "a chamfer and a strut in the one corner",
      { shape: { ...BRACKET.shape, strut, chamfer } },
      "shape/chamfer",
    ],
    [
      "a chamfer blended past a leg's flat face",
      // It meets the base leg 0.2 short of its end, and the blend runs 0.53 along it.
      { shape: { ...BRACKET.shape, chamfer: { ...chamfer, base_at_mm: src(60.8) } } },
      "shape/chamfer/r_mm",
    ],
    // Its own value makes a shape, but one in its range does not.
    [
      "a range that allows no shape",
      { shape: { ...BRACKET.shape, stand_mm: est(9, 6.9, 9.2), tip_r_mm: src(7) } },
      "shape/stand_mm",
    ],
    ["no box", { bbox_mm: undefined }, "bbox_mm"],
    [
      "a box that starts off its mounts",
      {
        bbox_mm: [
          [-1, -13, 0],
          [61, 13, 61],
        ],
      },
      "bbox_mm",
    ],
    ["one mount", { mounts: BRACKET.mounts.slice(0, 1) }, "mounts"],
    ["a pin's head too", { dims: { dk_mm: 18 } }, "dims/dk_mm"],
  ] as [string, Record<string, unknown>, string | string[]][])(
    "refuses one that can't: %s",
    async (_, over, field) => {
      const raw: Record<string, unknown> = { ...BRACKET, ...over };
      for (const k of Object.keys(raw)) if (raw[k] === undefined) delete raw[k];
      const { report, shape, item } = await checkWith(raw);
      // Each field named, in the rules' answer and in the check's own errors: a count taken from
      // the rules alone would not see one left out.
      for (const f of [field].flat()) {
        expect(connectorShapeProblems(item).map((p) => p.field)).toContain(f);
        expect(shape.map((d) => d.field)).toContain(f);
      }
      // Exactly what the shape's own rules say, once each, as errors on the item.
      const problems: readonly ConnectorShapeProblem[] = connectorShapeProblems(item);
      expect(shape).toHaveLength(problems.length);
      for (const p of problems) {
        expect(shape).toContainEqual(
          expect.objectContaining({
            severity: "error",
            entity: "test:SHAPED-1",
            field: p.field,
            message: expect.stringContaining(p.message),
            files: [expect.stringMatching(/test\/catalog\.json$/)],
          }),
        );
      }
      expect(report.counts.errors).toBe(errorsWithout + problems.length);
      // And the item is never drawn as that shape.
      expect(connectorDrawing(item)?.shape.kind).not.toBe("angle");
    },
  );

  it.each([
    ["below its low", { v: 9, low: 9.1, high: 9.3 }],
    ["above its high", { v: 9, low: 8.7, high: 8.9 }],
  ])("does not load an item whose value is %s, so the check fails on it", async (_, value) => {
    const stand_mm = { ...value, src: "est", note: "synthetic" };
    const root = await fixtureCopy();
    await patchJson(join(root, "test", "catalog.json"), (data) => {
      at(data, "items")["SHAPED-1"] = { ...BRACKET, shape: { ...BRACKET.shape, stand_mm } };
    });
    const { report, set } = await checkTest(root);
    expect(set.catalogs.get("test")?.items.has("SHAPED-1")).not.toBe(true);
    const errors = report.diagnostics.filter((d) => d.severity === "error");
    const said = errors.filter((d) => JSON.stringify(d).includes("stand_mm"));
    expect(said.length).toBeGreaterThan(0);
    expect(said.map((d) => d.message).join()).toContain("low <= v <= high");
  });

  it("says nothing about a connector with no shape, whatever else it has", async () => {
    const { shape: _, ...plain } = BRACKET;
    for (const item of [plain, { ...plain, dims: { dk_mm: 18 } }, { ...plain, mounts: [] }]) {
      expect((await checkWith(item)).shape).toEqual([]);
    }
  });

  it.each(["forseti", "std", "ref-hiwin"])("finds no bad shape in a built-in: %s", async (id) => {
    const dir = join(BUILTIN_DIR, id);
    const { set, diagnostics } = await openCatalog(dir, { cwd: dir });
    const report = checkCatalog(set, id, diagnostics);
    expect(report.counts.items).toBeGreaterThan(0);
    expect(report.diagnostics.filter((d) => d.code === "connector-shape")).toEqual([]);
  });
});
