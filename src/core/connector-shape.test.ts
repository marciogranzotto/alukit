import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { getAt, type Tree } from "#catalog/merge.ts";
import { BUILTIN_DIR, openCatalog } from "#catalog/open.ts";
import { isValuedObject } from "#catalog/schema/common.ts";
import { ConnectorItem } from "#catalog/schema/items.ts";
import { type ConnectorDrawing, connectorDrawing } from "./connector-shape.ts";
import { area2 } from "./derive/polygon.ts";
import { FIXTURES, subdirs } from "./testing.ts";

/**
 * What a connector is drawn from (docs/notes/butt-connectors-3d-plan.md §4, "bc"): the contract.
 * No connector has a drawing yet.
 */

/** What is wrong with a drawing's estimates: each must be its item's own estimated value. */
function estimateProblems(item: ConnectorItem, d: ConnectorDrawing): string[] {
  return d.estimated.flatMap((e) => {
    const at = getAt(item as unknown as Tree, e.field);
    if (!isValuedObject(at)) return [`${e.field}: no valued field there`];
    if (at.src !== "est") return [`${e.field}: not an estimate`];
    const said = { value: e.value, low: e.low, high: e.high, note: e.note };
    const held = { value: at.v, low: at.low, high: at.high, note: at.note };
    return JSON.stringify(said) === JSON.stringify(held) ? [] : [`${e.field}: another value`];
  });
}

/** An angle with a strut whose unprinted lengths are estimates, as a catalog writes it. */
const ITEM: ConnectorItem = ConnectorItem.parse({
  kind: "connector",
  subtype: "bracket",
  name: "a synthetic strutted angle",
  fits: ["s40-c8"],
  prov: { src: "src", ref: "synthetic" },
  bbox_mm: [
    [0, -19, 0],
    [100, 19, 100],
  ],
  shape: {
    kind: "angle",
    base_mm: { v: 8, src: "src" },
    stand_mm: { v: 7.8, src: "est", low: 7.5, high: 8.1, note: "synthetic; a second reading, 7.9" },
    strut: {
      base_at_mm: { v: 70, src: "est", low: 69, high: 71, note: "synthetic" },
      stand_at_mm: { v: 70, src: "est", low: 69, high: 71, note: "synthetic" },
      t_mm: { v: 8, src: "src" },
    },
  },
  dims: { k_mm: { v: 4.48, src: "est", low: 4.3, high: 4.7, note: "synthetic" }, d_mm: 7.8 },
});

const DRAWING: ConnectorDrawing = {
  fidelity: "estimated",
  // By hand, from the lengths above: the legs are 8 and 7.8 thick, and the strut's outer face
  // runs from (70, 8) to (7.8, 70). The opening between the strut and the legs is a triangle.
  shape: {
    kind: "angle",
    ring: [
      [0, 0],
      [100, 0],
      [100, 8],
      [70, 8],
      [7.8, 70],
      [7.8, 100],
      [0, 100],
    ],
    holes: [
      [
        [7.8, 8],
        [7.8, 58.7],
        [58.67, 8],
      ],
    ],
    y0: -19,
    y1: 19,
  },
  estimated: [
    {
      field: "shape/stand_mm",
      value: 7.8,
      low: 7.5,
      high: 8.1,
      note: "synthetic; a second reading, 7.9",
    },
    { field: "shape/strut/base_at_mm", value: 70, low: 69, high: 71, note: "synthetic" },
    { field: "shape/strut/stand_at_mm", value: 70, low: 69, high: 71, note: "synthetic" },
    { field: "dims/k_mm", value: 4.48, low: 4.3, high: 4.7, note: "synthetic" },
  ],
};

describe("a connector's drawing: the contract (bc)", () => {
  it("names each estimate by its path in the item, which leads to its value and range", () => {
    expect(estimateProblems(ITEM, DRAWING)).toEqual([]);
    // Each wrong one is found: another separator, no prefix, a printed value, a bare number, a
    // group of fields, and a value or a range that is not the item's.
    const [first] = DRAWING.estimated;
    if (!first) throw new Error("no estimate");
    for (const [wrong, problem] of [
      [{ ...first, field: "shape.stand_mm" }, "shape.stand_mm: no valued field there"],
      [{ ...first, field: "stand_mm" }, "stand_mm: no valued field there"],
      [{ ...first, field: "shape/base_mm" }, "shape/base_mm: not an estimate"],
      [{ ...first, field: "dims/d_mm" }, "dims/d_mm: no valued field there"],
      [{ ...first, field: "shape/strut" }, "shape/strut: no valued field there"],
      [{ ...first, value: 7.9 }, "shape/stand_mm: another value"],
      [{ ...first, low: undefined }, "shape/stand_mm: another value"],
    ] as const) {
      expect(estimateProblems(ITEM, { ...DRAWING, estimated: [wrong] })).toEqual([problem]);
    }
  });

  it("holds a strut's opening beside the outline, wound the other way", () => {
    const { shape } = DRAWING;
    if (shape.kind !== "angle") throw new Error("not an angle");
    expect(area2(shape.ring)).toBeGreaterThan(0);
    expect(shape.holes).toHaveLength(1);
    for (const h of shape.holes) expect(area2(h)).toBeLessThan(0);
    const net = [shape.ring, ...shape.holes].reduce((a, r) => a + area2(r), 0);
    expect(net).toBeGreaterThan(0);
    expect(net).toBeLessThan(area2(shape.ring));
    // It travels as JSON, as the view model sends it.
    expect(JSON.parse(JSON.stringify(DRAWING))).toEqual(DRAWING);
  });
});

describe("connectorDrawing, not built yet (bc)", () => {
  const items: [string, ConnectorItem][] = [];
  beforeAll(async () => {
    const dirs = [join(BUILTIN_DIR, "forseti"), ...subdirs(join(FIXTURES, "catalogs"))];
    for (const dir of dirs) {
      const { set } = await openCatalog(dir, { cwd: dir });
      for (const catalog of set.catalogs.values()) {
        for (const li of catalog.items.values()) {
          if (li.item.kind === "connector") items.push([li.id, li.item]);
        }
      }
    }
  });

  it("gives no connector a drawing, whatever its data", () => {
    // Forseti's 100 alone are more than this; some have boxes, mounts and heads.
    expect(new Set(items.map(([id]) => id)).size).toBeGreaterThan(100);
    expect(items.some(([, i]) => i.bbox_mm && (i.mounts?.length ?? 0) === 2)).toBe(true);
    expect(items.some(([, i]) => i.dims?.dk_mm !== undefined)).toBe(true);
    for (const [id, item] of [["the synthetic angle", ITEM] as const, ...items]) {
      expect(connectorDrawing(item), id).toBeUndefined();
    }
  });

  it("says where each drawing's estimates are, for every drawing there is (none yet)", () => {
    for (const [id, item] of items) {
      const d = connectorDrawing(item);
      if (d) expect(estimateProblems(item, d), id).toEqual([]);
    }
  });
});
