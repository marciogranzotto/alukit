import { describe, expect, it } from "vitest";
import { unitOf } from "#core/units.ts";
import { SCHEMA_NAMES_FOR_USAGE } from "../cli/catalog-usage.ts";
import { parseJson } from "./json.ts";
import { jsonSchema, SCHEMA_NAMES } from "./json-schema.ts";
import { RATINGS, ratingKeys, ratingsSchema } from "./ratings.ts";
import { KINDS, LocalId, Ref, Valued } from "./schema/common.ts";
import { Item } from "./schema/items.ts";
import { Offer } from "./schema/offers.ts";
import { SectionFile } from "./schema/section.ts";

type Json = Record<string, unknown>;

/** Every object property in a JSON Schema, with the schema of its value. */
function properties(node: unknown, out: [string, Json][] = []): [string, Json][] {
  if (Array.isArray(node)) {
    for (const n of node) properties(n, out);
  } else if (node && typeof node === "object") {
    const o = node as Json;
    if (o.properties && typeof o.properties === "object") {
      for (const [k, v] of Object.entries(o.properties as Json)) out.push([k, v as Json]);
    }
    for (const v of Object.values(o)) properties(v, out);
  }
  return out;
}

/** True for the JSON Schema of a valued field: a number, or an object with a numeric `v`. */
function isValuedSchema(s: Json): boolean {
  const any = s.anyOf as Json[] | undefined;
  return (
    Array.isArray(any) &&
    any.some((x) => x.type === "number") &&
    any.some((x) => (x.properties as Json | undefined)?.v !== undefined)
  );
}

/** Valued fields that are dimensionless by nature (design §3.3, §3.4). */
const DIMENSIONLESS = new Set(["nu", "mu", "K", "safety_factor"]);

describe("JSON Schema export (design §7.4)", () => {
  it("exports every file's schema with io: input", () => {
    for (const name of SCHEMA_NAMES) {
      const s = jsonSchema(name);
      expect(s.$schema, name).toBe("https://json-schema.org/draft/2020-12/schema");
      expect(s.title).toBe(`alukit ${name}`);
    }
  });

  it("makes fields with defaults optional for a writer", () => {
    const offer = JSON.stringify(jsonSchema("offers"));
    expect(offer).toContain('"sale_minor":{"default":null');
    const price = (properties(jsonSchema("offers")).find(([k]) => k === "price")?.[1] ??
      {}) as Json;
    expect(price.required).toEqual(["regular_minor", "per", "read", "src"]);
  });

  it("lists the same schema names as the CLI usage", () => {
    expect([...SCHEMA_NAMES]).toEqual([...SCHEMA_NAMES_FOR_USAGE]);
  });
});

describe("units by suffix (design §2)", () => {
  it("every valued field of an item, material or groove names its unit, or is dimensionless", () => {
    const names = new Set<string>();
    for (const name of ["item", "catalog"] as const) {
      for (const [key, schema] of properties(jsonSchema(name))) {
        if (isValuedSchema(schema)) names.add(key);
      }
    }
    expect(names.size).toBeGreaterThan(20);
    const bad = [...names].filter((k) => !DIMENSIONLESS.has(k) && unitOf(k) === undefined);
    expect(bad).toEqual([]);
  });

  it("rejects a quantity key with an unknown suffix", () => {
    const carriage = {
      kind: "carriage",
      name: "x",
      rail_system: "r",
      prov: { src: "est" },
      dims: { H_in: 2 },
      datums: { run: [0, 0, 0] },
    };
    expect(Item.safeParse(carriage).success).toBe(false);
    expect(Item.safeParse({ ...carriage, dims: { H_mm: 2 } }).success).toBe(true);
  });
});

describe("the ratings vocabulary (design §3.4)", () => {
  it("names each key's unit in its suffix", () => {
    for (const [key, def] of Object.entries(RATINGS)) {
      const u = unitOf(key);
      if (def.unit === "1" || def.unit === "-") expect(u, key).toBeUndefined();
      else expect(u?.suffix, key).toBe(def.unit);
    }
  });

  it("applies each key to known kinds, and every kind has a bag", () => {
    for (const def of Object.values(RATINGS)) {
      for (const k of def.kinds) expect(KINDS).toContain(k);
    }
    expect(ratingKeys("carriage")).toContain("C_N");
    expect(ratingKeys("connector")).toContain("F_N.x");
  });

  it("refuses unknown keys and keys of another kind", () => {
    expect(ratingsSchema("connector").safeParse({ "F_N.x": 100 }).success).toBe(true);
    expect(ratingsSchema("connector").safeParse({ C_N: 100 }).success).toBe(false);
    expect(ratingsSchema("connector").safeParse({ strength: 100 }).success).toBe(false);
    expect(ratingsSchema("accessory").safeParse({ load_N: "not published" }).success).toBe(true);
    expect(ratingsSchema("accessory").safeParse({ load_N: "unknown" }).success).toBe(false);
  });
});

describe("ids and values (design §2)", () => {
  it("accepts codes and SKUs, never integer-like keys, colons, slashes or spaces", () => {
    for (const ok of ["PF40-01", "PF40-01-pp-c7", "HGH25-01CA-1", "6063-T5", "s40-c8", "007"]) {
      expect(LocalId.safeParse(ok).success, ok).toBe(true);
    }
    for (const bad of ["12", "0", "a:b", "a/b", "a b", "", "-x"]) {
      expect(LocalId.safeParse(bad).success, bad).toBe(false);
    }
    expect(Ref.safeParse("forseti:PF40-01").success).toBe(true);
    expect(Ref.safeParse("PF40-01").success).toBe(true);
    expect(Ref.safeParse("project:plate-a").success).toBe(false);
    expect(Ref.safeParse("a:b:c").success).toBe(false);
  });

  it("accepts a bare number or a valued object with a consistent range", () => {
    expect(Valued.safeParse(5).success).toBe(true);
    expect(Valued.safeParse({ v: 5, src: "est", low: 4, high: 6 }).success).toBe(true);
    expect(Valued.safeParse({ v: 5, low: 6 }).success).toBe(false);
    expect(Valued.safeParse({ v: 5, src: "guess" }).success).toBe(false);
    expect(Valued.safeParse({ v: 5, read: "26/11/2026" }).success).toBe(false);
  });

  it("an offer is a pack or a kit, not both", () => {
    const price = { regular_minor: 100, per: "unit", read: "2026-11-26", src: "src" };
    expect(Offer.safeParse({ item: "x", pack: 10, price }).success).toBe(true);
    expect(
      Offer.safeParse({ item: "x", pack: 10, kit: [{ item: "x", qty: 1 }], price }).success,
    ).toBe(false);
    expect(Offer.safeParse({ item: "x", price: { ...price, regular_minor: 1.5 } }).success).toBe(
      false,
    );
  });

  it("takes null for a regular price the source does not give, and a note saying why", () => {
    const price = { per: "unit", read: "2026-11-26", src: "src" };
    const none = { ...price, regular_minor: null, note: "listed at 0" };
    expect(Offer.safeParse({ item: "x", price: none }).success).toBe(true);
    // It is said, never left out.
    expect(Offer.safeParse({ item: "x", price }).success).toBe(false);
  });

  it("takes a quoted price range on either price, in whole minor units (draft 2.1)", () => {
    const price = { per: "unit", read: "2026-11-26", src: "src" };
    const range = { v: 1000, low: 900, high: 1200, src: "src", ref: "a quote" };
    expect(Offer.safeParse({ item: "x", price: { ...price, regular_minor: range } }).success).toBe(
      true,
    );
    expect(
      Offer.safeParse({ item: "x", price: { ...price, regular_minor: 1100, sale_minor: range } })
        .success,
    ).toBe(true);
    for (const bad of [
      { ...range, low: 1100 },
      { ...range, high: 1200.5 },
      { v: 1000.5, src: "calc" },
    ]) {
      expect(
        Offer.safeParse({ item: "x", price: { ...price, regular_minor: bad } }).success,
        JSON.stringify(bad),
      ).toBe(false);
    }
    // Price bands are a project-level list, never on an offer.
    expect(
      Offer.safeParse({ item: "x", price: { ...price, regular_minor: 1000 }, price_band: "b" })
        .success,
    ).toBe(false);
  });

  it("gives a stock sale its factory end distance, and an offer the SKU it orders", () => {
    const price = { regular_minor: 100, per: "bar", read: "2026-11-26", src: "src" };
    const sale = { mode: "stock", length_mm: 1000 };
    expect(
      Offer.safeParse({ item: "r", price, sale: { ...sale, factory_E_mm: { v: 20, src: "src" } } })
        .success,
    ).toBe(true);
    expect(Offer.safeParse({ item: "r", sku: "R-c7", price, sale }).success).toBe(true);
    expect(
      Offer.safeParse({
        item: "r",
        price,
        sale: { mode: "cut", min_mm: 40, max_mm: 3000, factory_E_mm: 20 },
      }).success,
    ).toBe(false);
  });
});

describe("part frames (draft 2.1)", () => {
  const prov = { src: "est" };

  it("a carriage declares its run datum; other parts may name datums", () => {
    const carriage = { kind: "carriage", name: "c", rail_system: "r", prov };
    expect(Item.safeParse(carriage).success).toBe(false);
    expect(Item.safeParse({ ...carriage, datums: { top: [0, 0, 1] } }).success).toBe(false);
    expect(Item.safeParse({ ...carriage, datums: { run: [0, 0, 0] } }).success).toBe(true);
    const bracket = { kind: "connector", subtype: "bracket", name: "b", fits: ["s40-c8"], prov };
    expect(Item.safeParse({ ...bracket, datums: { heel: [0, 0, 0] } }).success).toBe(true);
    // "c" names a section's centroid, so a part may not use it.
    expect(Item.safeParse({ ...bracket, datums: { c: [0, 0, 0] } }).success).toBe(false);
  });

  it("a mount's fastener set may list a sleeve through the bore", () => {
    const mount = (set: unknown[]) => ({
      kind: "connector",
      subtype: "bracket",
      name: "b",
      fits: ["s40-c8"],
      prov,
      mounts: [
        {
          plane: { point_mm: [0, 0, 0], normal: [0, 0, 1] },
          holes: [{ at_mm: [0, 0, 0], d_mm: 8.5 }],
          fasteners: { "s40-c8": set },
        },
      ],
    });
    const screw = { item: "SCR", qty: 1 };
    for (const len_mm of ["bore", 12]) {
      expect(
        Item.safeParse(mount([screw, { item: "TUBE", inside: "through", len_mm }])).success,
        String(len_mm),
      ).toBe(true);
    }
    for (const bad of [
      { item: "TUBE", inside: "around", len_mm: "bore" },
      { item: "TUBE", inside: "through", len_mm: "auto" },
      { item: "TUBE", inside: "through", len_mm: 0 },
      { item: "TUBE", inside: "through", len_mm: "bore", qty: 1 },
    ]) {
      expect(Item.safeParse(mount([screw, bad])).success, JSON.stringify(bad)).toBe(false);
    }
  });

  it("a joint recipe has none of the fields that describe a body (acceptance gap A2)", () => {
    const recipe = {
      kind: "connector",
      subtype: "splice",
      name: "stud in tapped cores",
      fits: ["s40-c8"],
      recipe: true,
      splice: { parts: [{ item: "STUD-M8", qty: 1 }], tap: "M8" },
      prov,
    };
    expect(Item.safeParse(recipe).success).toBe(true);
    for (const [field, value] of [
      ["mass_kg", 0],
      [
        "bbox_mm",
        [
          [0, 0, 0],
          [1, 1, 1],
        ],
      ],
      ["datums", { mount: [0, 0, 0] }],
      ["body", { size_mm: [40, 40, 40] }],
      ["mesh", "stud.glb"],
      ["shape", { kind: "angle", base_mm: 6, stand_mm: 6 }],
    ] as const) {
      const r = Item.safeParse({ ...recipe, [field]: value });
      expect(r.success, field).toBe(false);
      expect(
        r.error?.issues.map((i) => [i.path.join("/"), i.message]),
        field,
      ).toEqual([[field, `a joint recipe has no body of its own, so no ${field}`]]);
    }
    // Only `true` says so; a connector with a body leaves the field out.
    expect(Item.safeParse({ ...recipe, recipe: false }).success).toBe(false);
  });

  it("takes a connector's optional shape, each length a valued field (butt connectors, §4)", () => {
    const bracket = {
      kind: "connector",
      subtype: "bracket",
      name: "a synthetic angle",
      fits: ["s40-c8"],
      prov,
    };
    const est = {
      v: 5.8,
      src: "est",
      low: 5.5,
      high: 6.1,
      note: "read off a drawing; a second reading gave 5.9",
    };
    const strut = { base_at_mm: est, stand_at_mm: est, t_mm: { v: 8, src: "src" } };
    expect(Item.safeParse(bracket).success).toBe(true);
    for (const shape of [
      { kind: "angle", base_mm: 6, stand_mm: 6 },
      { kind: "angle", base_mm: { v: 6, src: "src" }, stand_mm: est },
      { kind: "angle", base_mm: { v: 6, src: "src" }, stand_mm: est, tip_r_mm: 4 },
      { kind: "angle", base_mm: { v: 8, src: "src" }, stand_mm: est, strut },
    ]) {
      const r = Item.safeParse({ ...bracket, shape });
      expect(r.success, JSON.stringify(shape)).toBe(true);
      // Nothing is filled in or dropped: a range and its note reach whoever draws it.
      expect((r.data as { shape?: unknown }).shape).toEqual(shape);
    }
    for (const shape of [
      {},
      { kind: "plate", base_mm: 6, stand_mm: 6 },
      { kind: "angle", base_mm: 6 },
      { kind: "angle", stand_mm: 6 },
      { kind: "angle", base_mm: "6", stand_mm: 6 },
      { kind: "angle", base_mm: 6, stand_mm: 6, fillet_mm: 2 },
      { kind: "angle", base_mm: 6, stand_mm: { ...est, low: 5.9 } },
      { kind: "angle", base_mm: 6, stand_mm: 6, strut: { base_at_mm: 60, stand_at_mm: 60 } },
      { kind: "angle", base_mm: 6, stand_mm: 6, strut: { ...strut, at_mm: 1 } },
    ]) {
      expect(Item.safeParse({ ...bracket, shape }).success, JSON.stringify(shape)).toBe(false);
    }
    // A connector's alone.
    const screw = { kind: "fastener", subtype: "screw", name: "a screw", thread: "M8", prov };
    expect(Item.safeParse(screw).success).toBe(true);
    expect(
      Item.safeParse({ ...screw, shape: { kind: "angle", base_mm: 6, stand_mm: 6 } }).success,
    ).toBe(false);
  });
});

describe("section files (design §3.5)", () => {
  const head = { schema: "alukit.section/1", id: "S" };
  it("takes each fidelity's own fields", () => {
    expect(
      SectionFile.safeParse({
        ...head,
        fidelity: "box",
        props_ok: false,
        bbox_mm: [
          [-1, -1],
          [1, 1],
        ],
      }).success,
    ).toBe(true);
    expect(
      SectionFile.safeParse({
        ...head,
        fidelity: "box",
        props_ok: true,
        bbox_mm: [
          [-1, -1],
          [1, 1],
        ],
      }).success,
    ).toBe(false);
    expect(
      SectionFile.safeParse({
        ...head,
        fidelity: "parametric",
        props_ok: true,
        generator: "rod",
        params: { d_mm: 10 },
      }).success,
    ).toBe(true);
    expect(
      SectionFile.safeParse({
        ...head,
        fidelity: "parametric",
        props_ok: true,
        generator: "rod",
        params: { d_mm: -1 },
      }).success,
    ).toBe(false);
    expect(
      SectionFile.safeParse({
        ...head,
        fidelity: "parametric",
        props_ok: true,
        generator: "channel",
        params: {},
      }).success,
    ).toBe(false);
    const ring = [
      [0, 0],
      [1, 0],
      [0, 1],
    ];
    const exact = {
      ...head,
      fidelity: "exact",
      props_ok: true,
      outline: ring,
      bbox_mm: [
        [0, 0],
        [1, 1],
      ],
    };
    expect(SectionFile.safeParse(exact).success).toBe(true);
    expect(SectionFile.safeParse({ ...exact, datums: { c: [0, 0] } }).success).toBe(false);
    expect(SectionFile.safeParse({ ...exact, datums: { heel: [0, 0] } }).success).toBe(true);
    expect(SectionFile.safeParse({ ...exact, outline: ring.slice(0, 2) }).success).toBe(false);
  });
});

describe("strict JSON", () => {
  it("reports duplicate keys with their path and line", () => {
    const r = parseJson('{\n  "a": 1,\n  "b": { "x": [ { "k": 1, "k": 2 } ] },\n  "a": 3\n}');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problems.map((p) => [p.message, p.line])).toEqual([
      ['duplicate key "k" in /b/x/0', 3],
      ['duplicate key "a" in /', 4],
    ]);
  });

  it("is not fooled by keys inside strings, escapes, or equal keys in sibling objects", () => {
    const r = parseJson(
      '{ "a": "\\"a\\": 1", "b": [ { "a": 1 }, { "a": 2 } ], "c\\"": 1, "c": 2 }',
    );
    expect(r.ok).toBe(true);
  });

  it("passes the parser's message for invalid JSON, and skips a byte-order mark", () => {
    const bad = parseJson("{ nope }");
    expect(bad.ok).toBe(false);
    expect(parseJson('﻿{ "a": 1 }')).toEqual({ ok: true, value: { a: 1 } });
  });
});
