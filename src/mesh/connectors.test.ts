import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ConnectorItem } from "#catalog/schema/items.ts";
import { type ConnectorShape, connectorDrawing } from "#core/connector-shape.ts";
import { type Derived, derive } from "#core/derive/derive.ts";
import type { ConnectorInstance } from "#core/derive/types.ts";
import type { ItemSource } from "#core/items.ts";
import { LockFile } from "#core/lock/schema.ts";
import { lockItems } from "#core/lock/source.ts";
import { FIXTURES, readJson } from "#core/testing.ts";
import { projectGlb } from "../export/project.ts";
import { connectorEdges, connectorMesh } from "./connectors.ts";
import { meshDisplay } from "./display.ts";

/**
 * The connectors' drawings in the display model, and their triangles and edges
 * (docs/notes/butt-connectors-3d-plan.md §4, "bc"). The triangles and edges are not built yet:
 * both functions throw, so an empty mesh can't be taken for a connector's, and nothing calls them.
 */

// Spies that still run the real functions, in every module that imports them.
vi.mock("./connectors.ts", { spy: true });

beforeEach(() => {
  vi.clearAllMocks();
});

const SHAPES: ConnectorShape[] = [
  {
    kind: "angle",
    ring: [
      [0, 0],
      [100, 0],
      [0, 100],
    ],
    holes: [
      [
        [10, 10],
        [10, 30],
        [30, 10],
      ],
    ],
    y0: -19,
    y1: 19,
  },
  { kind: "pin", head_d: 18, head_h: 4.48, dome_r: 17.5, neck_d: 7.8 },
  {
    kind: "box",
    box: [
      [0, -19, 0],
      [100, 19, 100],
    ],
  },
];

/** An unplaced record: the display model reads a record's item and nothing else. */
const record = (n: number, item: string): ConnectorInstance => ({
  id: `c${n}.k1`,
  connection: `c${n}`,
  item,
  end: "b2.a",
  fidelity: "none",
  status: "unplaced",
  reason: "no-rule",
  text: "a sample record",
});

describe("the items' drawings in the display model (bc)", () => {
  function open(name: string): { derived: Derived; items: ItemSource } {
    const raw = readJson(join(FIXTURES, name, "alukit.json"));
    const lock = LockFile.parse(readJson(join(FIXTURES, name, "alukit.lock.json")));
    const items = lockItems(lock);
    return { derived: derive(raw, items), items };
  }

  it("is empty with no records", () => {
    const { derived, items } = open("golden-gen/G47");
    expect(meshDisplay({ ...derived, connectors: [] }, items).connectors).toEqual({});
  });

  it("has each recorded item that has a drawing, read once, in id order", () => {
    const { derived, items } = open("golden-gen/G47");
    const read: string[] = [];
    const counted: ItemSource = {
      ...items,
      item: (ref) => {
        read.push(ref);
        return items.item(ref);
      },
    };
    const before = meshDisplay({ ...derived, connectors: [] }, counted);
    const others = read.length;
    read.length = 0;
    const pin = "test-qc:QC40";
    // A pin on two joints, then items with no drawing: a recipe, a bar, and one that isn't there.
    const records = ["test-qc:QC-2", pin, "test-qc:Q40", pin, "test-qc:NO-SUCH"];
    const display = meshDisplay(
      { ...derived, connectors: records.map((item, i) => record(i + 1, item)) },
      counted,
    );
    const found = items.item(pin);
    if (!found.ok) throw new Error("no pin in the lock");
    expect(display.connectors).toEqual({ [pin]: connectorDrawing(found.item as ConnectorItem) });
    expect(display.connectors[pin]?.fidelity).toBe("partial");
    // One read for each different item, and nothing else in the display model moves.
    expect(read.length - others).toBe(4);
    expect(read.filter((r) => r === pin)).toHaveLength(1);
    expect({ ...display, connectors: {} }).toEqual(before);
  });

  it("does not depend on the records' order", () => {
    const { derived, items } = open("golden-ends/G27");
    const bracket = (leg: number) => ({
      kind: "connector",
      subtype: "bracket",
      name: "a synthetic bracket",
      fits: ["s"],
      prov: { src: "src" },
      bbox_mm: [
        [0, -19, 0],
        [leg, 19, leg],
      ],
    });
    const own: Record<string, unknown> = { "x:B2": bracket(40), "x:B10": bracket(100) };
    const source: ItemSource = {
      ...items,
      item: (ref) =>
        own[ref]
          ? ({ ok: true, id: ref, item: own[ref] } as ReturnType<ItemSource["item"]>)
          : items.item(ref),
    };
    const drawings = (ids: string[]) =>
      meshDisplay({ ...derived, connectors: ids.map((id, i) => record(i + 1, id)) }, source)
        .connectors;
    const a = drawings(["x:B10", "x:B2"]);
    expect(Object.keys(a)).toHaveLength(2);
    expect(JSON.stringify(a)).toBe(JSON.stringify(drawings(["x:B2", "x:B10"])));
  });
});

describe("the connector generator, not built yet (bc)", () => {
  it.each(SHAPES.map((s) => [s.kind, s] as const))("throws for a shape: %s", (kind, shape) => {
    for (const neck of [undefined, 0, 3.79]) {
      expect(() => connectorMesh(shape, neck)).toThrow(`connectorMesh is not built yet (${kind})`);
      expect(() => connectorEdges(shape, neck)).toThrow(
        `connectorEdges is not built yet (${kind})`,
      );
    }
    // The spies see a call, so the next test would too.
    expect(connectorMesh).toHaveBeenCalledTimes(3);
    expect(connectorEdges).toHaveBeenCalledTimes(3);
  });

  // The projects whose butts bill a connector with a body (the plan, §1.1). Derive's records
  // differ as placement is built, so these hold whether there are any or not.
  it.each([
    "cart",
    "golden-gen/G30",
    "golden-gen/G31",
    "golden-gen/G47",
    "golden-gen/G49",
    "golden-gen/G50",
  ])("is not called to show or export a project: %s", (name) => {
    const raw = readJson(join(FIXTURES, name, "alukit.json"));
    const lock = LockFile.parse(readJson(join(FIXTURES, name, "alukit.lock.json")));
    const items = lockItems(lock);
    const { derived, bytes } = projectGlb({
      raw,
      lock,
      items,
      version: "0.0.0",
      git: null,
      asOf: "2026-11-26",
    });
    expect(bytes.length).toBeGreaterThan(1000);
    const display = meshDisplay(derived, items);
    const recorded = new Set(derived.connectors.map((c) => c.item));
    for (const id of Object.keys(display.connectors)) expect(recorded).toContain(id);
    expect(Object.keys(display)).toEqual(["bars", "sections", "parts", "fasteners", "connectors"]);
    expect(connectorMesh).not.toHaveBeenCalled();
    expect(connectorEdges).not.toHaveBeenCalled();
  });
});
