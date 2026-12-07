import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { bom } from "#core/bom/bom.ts";
import { cutList } from "#core/cutlist/cutlist.ts";
import { derive } from "#core/derive/derive.ts";
import { catalogItems } from "#core/items.ts";
import { order } from "#core/order/order.ts";
import { basisPrice } from "#core/order/price.ts";
import { run } from "../cli/cli.ts";
import { checkCatalog } from "./check.ts";
import { BUILTIN_DIR, builtinIds, openCatalog } from "./open.ts";
import { isValuedObject } from "./schema/valued.ts";

const snapshot = process.env.FORSETI_SNAPSHOT;
const pdf = process.env.FORSETI_PDF;
const python = process.env.FORSETI_PYTHON ?? "python3";
const inputs = Boolean(snapshot && pdf && existsSync(snapshot) && existsSync(pdf));

/** The built-in catalogs (design §12, M2a): each checks clean, and Forseti's meets its done-when. */

async function check(id: string) {
  const opened = await openCatalog(join(BUILTIN_DIR, id), { cwd: BUILTIN_DIR });
  return { ...opened, report: checkCatalog(opened.set, id, opened.diagnostics) };
}

describe("the built-in catalogs", () => {
  for (const id of ["forseti", "std", "ref-hiwin"]) {
    it(`alukit catalog check ${id} exits 0`, async () => {
      const err: string[] = [];
      const code = await run(["catalog", "check", id], { out: () => {}, err: (t) => err.push(t) });
      expect(err).toEqual([]);
      expect(code).toBe(0);
      const { report } = await check(id);
      expect(report.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    });
  }
});

describe("a price no source gives (docs/notes/zero-price.md)", () => {
  /** An offer as its file writes it, read here without AluKit's reader. */
  interface RawOffer {
    item: string;
    options?: Record<string, string>;
    price: {
      regular_minor: null | number | { v: number };
      sale_minor?: null | number | { v: number };
    };
  }
  const written = (x: RawOffer["price"]["sale_minor"]) =>
    typeof x === "object" && x !== null ? x.v : (x ?? null);

  it("is never read as free, in any offer of any built-in catalog", async () => {
    const unpriced: string[] = [];
    let seen = 0;
    for (const id of await builtinIds()) {
      const path = join(BUILTIN_DIR, id, "offers.json");
      if (!existsSync(path)) continue;
      const offers: Record<string, RawOffer> = JSON.parse(readFileSync(path, "utf8")).offers;
      const items = catalogItems((await check(id)).set);
      for (const [key, raw] of Object.entries(offers)) {
        seen++;
        const item = raw.item.includes(":") ? raw.item : `${id}:${raw.item}`;
        const sku = `${id}:${key}`;
        const read = items.offers(item).find((o) => o.sku === sku);
        if (!read) throw new Error(`${sku} is not among ${item}'s offers`);
        for (const basis of ["regular", "sale", "lowest"] as const) {
          const price = basisPrice(read.price, basis);
          expect(price === undefined || price.v > 0, `${sku} on ${basis}`).toBe(true);
        }
        const regular = written(raw.price.regular_minor);
        // The data says it has none; it never says 0, which would be a number.
        expect([regular, written(raw.price.sale_minor)], sku).not.toContain(0);
        if (regular !== null) continue;
        unpriced.push(sku);

        // Chosen, the offer holds the order; left to choose, the order never takes it while
        // another offer of the item, in the same options, has a price.
        const buy = (choose: boolean) => {
          const doc = {
            schema: "alukit.project/1",
            name: "one unit",
            catalogs: [id],
            currency: "BRL",
            parts: {
              p1: { item, opt: raw.options ?? {}, qty: 1, unplaced: true, why: "a test" },
            },
            ...(choose ? { order: { [item]: { offer: sku } } } : {}),
          };
          const derived = derive(doc, items);
          const cl = cutList({ derived, items });
          const b = bom({ derived, items });
          const diagnostics = [...derived.diagnostics, ...cl.diagnostics, ...b.diagnostics];
          return order({ derived, items, bom: b, cutList: cl, diagnostics, asOf: "2026-11-26" });
        };
        const chosen = buy(true);
        expect(chosen.status, sku).toBe("BLOCKED");
        expect(
          chosen.suppliers.flatMap((s) => s.reasons.map((r) => [r.rule, r.entities])),
          sku,
        ).toEqual([["missing-price", [item]]]);
        expect([chosen.totals.unpriced, chosen.totals.total.likely_minor], sku).toEqual([1, 0]);

        const left = buy(false);
        const lines = left.suppliers.flatMap((s) => s.lines);
        expect(lines, sku).toHaveLength(1);
        if (left.status === "READY") {
          expect(lines[0]?.offer, sku).not.toBe(sku);
          expect(lines[0]?.likely_minor, sku).toBeGreaterThan(0);
        } else expect(left.totals.unpriced, sku).toBe(1);
      }
    }
    // Forseti's 1,208 offers at least, and the six variations its shop lists at 0.
    expect(seen).toBeGreaterThanOrEqual(1208);
    expect(unpriced).toHaveLength(6);
  });
});

describe("Forseti (design §12, M2a done-when)", () => {
  it("passes the nine vector outlines within 1 %, or names the mismatch accepted", async () => {
    const { report, set } = await check("forseti");
    const exact = [...(set.catalogs.get("forseti")?.sections.values() ?? [])]
      .filter((s) => s.section.fidelity === "exact")
      .map((s) => `forseti:${s.id}`)
      .sort();
    // PF20-11's page draws it as a vector path too (p. 10), where M2b read a raster image.
    expect(exact).toEqual(
      [
        "PF20-11",
        "PF20-14",
        "PF30-02",
        "PF30-04",
        "PF40-00",
        "PF40-01",
        "PF40-03",
        "PF45-02",
        "PF45-12",
      ].map((s) => `forseti:${s}`),
    );
    const rows = report.rows.filter((r) => exact.includes(r.section) && r.status !== "computed");
    expect(rows.length).toBeGreaterThanOrEqual(9 * 4);
    for (const r of rows) expect(["ok", "accepted"], `${r.item} ${r.field}`).toContain(r.status);
    // The accepted ones are those the catalogue's drawings and tables disagree on: PF20-11's
    // printed mass is not its printed area's, and its inertias are 1.4 % over the printed.
    expect([...new Set(rows.filter((r) => r.status === "accepted").map((r) => r.item))]).toEqual([
      "forseti:PF20-11",
      "forseti:PF20-14",
      "forseti:PF40-00",
    ]);
  });

  it("holds the eight traced outlines within 2 % of the published area and 4 % of the inertias (§3.5)", async () => {
    const { report, set } = await check("forseti");
    const traced = [...(set.catalogs.get("forseti")?.sections.values() ?? [])].filter(
      (s) => s.section.fidelity === "traced",
    );
    expect(traced.map((s) => s.id).sort()).toEqual([
      "PF20-21",
      "PF30-01",
      "PF30-01F",
      "PF30-11",
      "PF40-02",
      "PF45-01",
      "PF45-11",
      "PF50-01",
    ]);
    for (const ls of traced) {
      const s = ls.section;
      if (s.fidelity !== "traced") continue;
      expect(s.props_ok, ls.id).toBe(true);
      expect(s.from?.method, ls.id).toBe("raster");
      // Each states its uncertainty and its errors against the published values.
      expect(s.from?.note, ls.id).toMatch(/Edges ±\d\.\d{3} mm overall .* ±\d\.\d{2} mm locally/);
      // And as data, which mirror and reverse read (re-check N1): the note's numbers, the local
      // one 1.5 of the image's pixels (the importer's TRACE_LOCAL_PX).
      const [, overall, local] = /±(\d\.\d{3}) mm overall .* ±(\d\.\d{2}) mm locally/.exec(
        s.from?.note ?? "",
      ) ?? [undefined, "", ""];
      expect(s.from?.uncertainty, ls.id).toEqual({
        overall_mm: Number(overall),
        local_mm: Number(local),
      });
      // The cores its page prints, snapped to the printed bores, and its own groove.
      expect(s.cores?.length, ls.id).toBeGreaterThan(0);
      expect(s.groove_dims, ls.id).toBeDefined();
    }
    const rows = report.rows.filter(
      (r) => r.fidelity === "traced" && r.status !== "computed" && !r.field.startsWith("W"),
    );
    // Seven have a printed table (area, Ix, Iy, mass); the 50x50 the shop's mass.
    expect(rows).toHaveLength(7 * 4 + 1);
    for (const r of rows) {
      expect(r.status, `${r.item} ${r.field}`).toBe("ok");
      const tol = r.field === "area_mm2" || r.field === "mass_kg_per_m" ? 0.02 : 0.04;
      expect(Math.abs(r.diff ?? 1), `${r.item} ${r.field}`).toBeLessThanOrEqual(tol);
    }
  });

  it("gives every item an offer with regular and sale prices and a read date, and every bar a section", async () => {
    const { set } = await check("forseti");
    const cat = set.catalogs.get("forseti");
    if (!cat) throw new Error("forseti did not load");
    const offered = new Set<string>();
    for (const [sku, offer] of cat.offers) {
      offered.add(offer.item);
      expect(offer.price.read, sku).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(offer.price.regular_minor, sku).toBeDefined();
      // null when there is no sale: the field is always present after the import.
      expect(offer.price.sale_minor === null || offer.price.sale_minor !== undefined, sku).toBe(
        true,
      );
      if (offer.kit) for (const line of offer.kit) offered.add(line.item);
    }
    for (const [local, li] of cat.items) {
      expect(offered.has(local), `${local} has no offer`).toBe(true);
      if (li.item.kind === "bar") {
        const s = set.get("section", li.item.section, "forseti")?.value.section;
        expect(s?.fidelity, local).toMatch(/^(exact|traced|parametric|box)$/);
      }
    }
  });

  it("keeps the printed values and corrects them only by override", async () => {
    const { set } = await check("forseti");
    const item = (id: string) => set.get("item", id, "forseti")?.value.item;
    const v = (x: unknown) => (isValuedObject(x) ? x.v : x);
    const pf4080 = item("PF40-02");
    if (pf4080?.kind !== "bar") throw new Error("PF40-02 is not a bar");
    // p. 17: IY 6,55 cm⁴ printed for the strong axis, read as 65,5; IX 17,76 about the weak one.
    expect(v(pf4080.Ix_mm4)).toBe(655000);
    expect(v(pf4080.Iy_mm4)).toBe(177600);
    // p. 13 prints the face-plate 30x30's IX 2,58 and IY 2,82: the catalogue's IX is the weak
    // axis, and its traced outline is weaker about y (the plate stiffens it about x).
    const face = item("PF30-01F");
    if (face?.kind !== "bar") throw new Error("PF30-01F is not a bar");
    expect([v(face.Ix_mm4), v(face.Iy_mm4)]).toEqual([28200, 25800]);
  });
});

/**
 * The 1,196 orderable SKUs of the shop snapshot the catalog was built from (the variations, and the
 * products without any): `importers/forseti/import_forseti.py skus`. The shop types eight products
 * `simple` that also have variations; it prices them, so they have offers, but they are not on the
 * list.
 */
const ORDERABLE: string[] = JSON.parse(
  readFileSync(fileURLToPath(new URL("./forseti-orderable-skus.json", import.meta.url)), "utf8"),
);
const PRICED_PARENTS = [
  "CA40-01",
  "CA40-03",
  "CMU02-01",
  "CPT01-01",
  "PF45-02-c8",
  "PFT30-01-C4",
  "PLU40-01-PP",
  "PRP40-01",
];

describe("Forseti (design §12, M2b done-when)", () => {
  it("maps every one of the 1,196 orderable SKUs to an offer, and no offer to an unlisted SKU", async () => {
    expect(ORDERABLE).toHaveLength(1196);
    expect(new Set(ORDERABLE).size).toBe(1196);
    const { set } = await check("forseti");
    const cat = set.catalogs.get("forseti");
    if (!cat) throw new Error("forseti did not load");
    const bySku = new Map<string, string[]>();
    for (const [key, offer] of cat.offers) {
      const sku = offer.sku ?? key;
      bySku.set(sku, [...(bySku.get(sku) ?? []), key]);
    }
    for (const sku of ORDERABLE) {
      const keys = bySku.get(sku) ?? [];
      expect(keys.length, `${sku} has no offer`).toBeGreaterThanOrEqual(1);
      // One offer per SKU, except a SKU sold in several stock lengths (one offer each, §3.2).
      if (keys.length > 1) {
        for (const k of keys) expect(cat.offers.get(k)?.sale?.mode, k).toBe("stock");
      }
    }
    const listed = new Set([...ORDERABLE, ...PRICED_PARENTS]);
    expect([...bySku.keys()].filter((sku) => !listed.has(sku))).toEqual([]);
    expect([...bySku.keys()].filter((sku) => !ORDERABLE.includes(sku)).sort()).toEqual(
      [...PRICED_PARENTS].sort(),
    );
  });

  it("gives every profile stem a section with a declared fidelity", async () => {
    const { set } = await check("forseti");
    const cat = set.catalogs.get("forseti");
    if (!cat) throw new Error("forseti did not load");
    const stems = [
      ...new Set(
        ORDERABLE.map((s) => /^(PF\d\d-\d\d[A-Z]?)(?:-pp)?-c\d+(?:p\d+)?$/i.exec(s)?.[1]).filter(
          (s): s is string => s !== undefined,
        ),
      ),
    ].sort();
    expect(stems).toHaveLength(27);
    const fidelity: Record<string, number> = {};
    for (const stem of stems) {
      const li = cat.items.get(stem);
      expect(li?.item.kind, `${stem} is not a bar item`).toBe("bar");
      if (li?.item.kind !== "bar") continue;
      const f = set.get("section", li.item.section, "forseti")?.value.section.fidelity;
      expect(f, stem).toMatch(/^(exact|traced|parametric|box)$/);
      fidelity[f ?? "none"] = (fidelity[f ?? "none"] ?? 0) + 1;
    }
    // 9 exact (vector), 8 traced (raster), 10 parametric: five traces outside their tolerance, the
    // 40x80C drawn as an outline-only line drawing, four stems the catalogue does not draw.
    expect(fidelity).toEqual({ exact: 9, traced: 8, parametric: 10 });
  });

  it("covers the shop's kinds: real kinds where the data supports them, generic for the rest", async () => {
    const { set } = await check("forseti");
    const cat = set.catalogs.get("forseti");
    if (!cat) throw new Error("forseti did not load");
    const kinds: Record<string, number> = {};
    for (const li of cat.items.values()) kinds[li.item.kind] = (kinds[li.item.kind] ?? 0) + 1;
    expect(Object.keys(kinds).sort()).toEqual(
      ["accessory", "bar", "carriage", "connector", "fastener", "generic", "panel"].sort(),
    );
    // A connector the build modelled says it has no mounting model yet; one layer 2 models with
    // its machining or its own head (the quick connectors, after the round-3 acceptance) does not.
    for (const [id, li] of cat.items) {
      const c = li.item;
      if (c.kind !== "connector" || c.mounts || c.requires || c.dims?.dk_mm) continue;
      expect(li.item.prov.note, `${id} does not say it has no mounting model`).toMatch(
        /no mounting model yet/,
      );
    }
    const qc = cat.items.get("CN40-01")?.item;
    expect(qc?.kind).toBe("connector");
    if (qc?.kind !== "connector") return;
    expect(qc.prov.note).not.toMatch(/no mounting model/);
    expect(qc.docs).toEqual([{ ref: "pdf:catalogo_forsetiA4.pdf#p24" }, DRAWING("CN40-01")]);
    // Its other bases' pins have their heads, read off each code's own drawing, and no hole yet.
    const src = (v: number | { src?: string } | undefined) => (typeof v === "object" ? v.src : v);
    for (const [id, drawing] of [
      ["CN30-01", "CN30-01"],
      ["CN30-01R", "CN30-01R"],
      ["CN45-01", "CN45-01"],
      ["CN50-01", "CN50-01-1"],
    ] as const) {
      const pin = cat.items.get(id)?.item;
      if (pin?.kind !== "connector") throw new Error(`${id} is not a connector`);
      expect(pin.prov.note, id).not.toMatch(/no mounting model/);
      expect(pin.docs, id).toEqual([{ ref: "pdf:catalogo_forsetiA4.pdf#p24" }, DRAWING(drawing)]);
      expect([src(pin.dims?.dk_mm), src(pin.dims?.k_mm), pin.requires], id).toEqual([
        "src",
        "est",
        undefined,
      ]);
    }
    // CN50-01 is CN40-01's part, sold for base 50: the same head and neck.
    const cn50 = cat.items.get("CN50-01")?.item;
    if (cn50?.kind !== "connector") throw new Error("CN50-01 is not a connector");
    const values = (dims: typeof qc.dims) =>
      Object.fromEntries(
        Object.entries(dims ?? {}).map(([k, v]) => [
          k,
          typeof v === "object" ? [v.v, v.low, v.high] : [v],
        ]),
      );
    expect(values(cn50.dims)).toEqual(values(qc.dims));
  });

  it("never says a connector has no mounting model when a family gives it one (bc)", async () => {
    const { set } = await check("forseti");
    const connectors = [...(set.catalogs.get("forseti")?.items ?? [])].flatMap(([id, li]) =>
      li.item.kind === "connector" ? [[id, li.item] as const] : [],
    );
    const says = (note: string | undefined) => /no mounting model yet/.test(note ?? "");
    const both = connectors.filter(([, c]) => (c.mounts || c.requires) && says(c.prov.note));
    expect(both.map(([id]) => id)).toEqual([]);
    // The two ways of it are both there to compare.
    const modelled = connectors.filter(([, c]) => c.mounts);
    expect(modelled.map(([id]) => id).sort()).toEqual([
      "CT100-286",
      "CT100-388",
      "CT100-788",
      "CT100-888",
      "CT38-03",
      "CT38-06",
      "CT38-07",
      "CT38-08",
      "CT38-09",
      "CT38-09-PP",
      "CT38-11-24",
      "CT38-11-4",
      "CT75-05",
      "CT75-06",
      "CT75-07",
      "CTP01-01",
      "PLU40-01",
    ]);
    // CT38-10's two sources give its legs the other way round: it is not modelled.
    for (const id of ["CT38-10"]) {
      const c = connectors.find(([k]) => k === id)?.[1];
      expect(c?.prov.note, id).toMatch(/no mounting model yet/);
      expect([c?.bbox_mm, c?.mounts, c?.frame, c?.docs], id).toEqual([
        undefined,
        undefined,
        undefined,
        undefined,
      ]);
    }
  });

  // p. 33's one table and lettered section, for legs of 38 x 38: A and C are the standing leg's
  // hole, B and D the base leg's, each distance from the heel, and E the width. The bases are what
  // the shop, or for CT38-09 the page too, says each is for. CT38-09-PP's own shop page prints
  // CT38-09's A, B, C and D and its 38x38x28. CT38-11-4 and -24 are row CT38-11 in packs of 4 and
  // 24, which the shop's text gives for 45x45 and 45x90 "Básico Parafuso": both base 45 systems;
  // CT38-08's kits are for base 45 básico and parafuso (the importer's FITS_BY_ITEM). p. 34's table, for legs of 75,00, gives each leg's
  // hole A from the heel, the width B and the diameter C, one hole per leg as it draws. CTP01-01's
  // legs of 25,40, width 28 and Ø7 at 15 on both legs are p. 31's and its own shop drawing's.
  const P33 = { ref: "pdf:catalogo_forsetiA4.pdf#p33" };
  const P34 = { ref: "pdf:catalogo_forsetiA4.pdf#p34" };
  const DRAWING = (f: string) => ({
    ref: `url:https://loja.forsetisolucoes.com.br/wp-content/uploads/2026/03/${f}.webp`,
  });
  const BASE_30_TO_50 = ["s30-c8", "s40-c8", "s45-c10", "s50-c8"];
  // CT38-08's sets, one per hole and the same on both legs: each kit's screw and nut with a plain
  // and a spring washer. The shop sells three kits for the bases they name; no kit or page gives
  // base 30's, so that one is inferred from the T-nut and the screws sold for it (call 198).
  type Sets = {
    fasteners: Record<string, { item: string; qty: number }[]>;
    prov: Record<string, { src: string; ref?: string }>;
  };
  const KIT = (slug: string) => ({
    src: "src",
    ref: `url:https://loja.forsetisolucoes.com.br/produto/kit-cantoneiras-90-m8-${slug}/`,
  });
  const kit = (screw: string, nut: string) =>
    [screw, "ALM-8", "APM-8", nut].map((item) => ({ item, qty: 1 }));
  const CT38_08_SETS: Sets = {
    fasteners: {
      "s30-c8": kit("PCI8-16", "PRT30-08"),
      "s40-c8": kit("PAM408-20", "PSM-8"),
      "s45-c10": kit("PAM458-20", "PSM-8"),
      "s45-c8": kit("PCI8-20", "PSM-8"),
      "s50-c8": kit("PAM408-20", "PSM-8"),
    },
    prov: {
      "s30-c8": { src: "est" },
      "s40-c8": KIT("base-40-50"),
      "s45-c10": KIT("base-45-basico"),
      "s45-c8": KIT("base-45-parafuso"),
      "s50-c8": KIT("base-40-50"),
    },
  };
  type Sizes = { L: number; A: number; B: number; C: number; D: number; E: number };
  it.each<[string, Sizes, string[], { ref: string }[], Sets?]>([
    ["CT38-03", { L: 38, A: 25, B: 25, C: 6, D: 6, E: 15 }, ["s20-c6"], [P33]],
    [
      "CT38-06",
      { L: 38, A: 25, B: 25, C: 6, D: 6, E: 28 },
      BASE_30_TO_50,
      [P33, DRAWING("CT38-06")],
    ],
    ["CT38-07", { L: 38, A: 25, B: 25, C: 7, D: 7, E: 28 }, BASE_30_TO_50, [P33]],
    [
      "CT38-08",
      { L: 38, A: 25, B: 25, C: 9, D: 9, E: 28 },
      ["s30-c8", "s40-c8", "s45-c10", "s45-c8", "s50-c8"],
      [P33],
      CT38_08_SETS,
    ],
    ["CT38-09", { L: 38, A: 20, B: 20, C: 7, D: 7, E: 28 }, ["s40-c8"], [P33]],
    ["CT38-09-PP", { L: 38, A: 20, B: 20, C: 7, D: 7, E: 28 }, ["s40-c8"], [P33]],
    ["CT38-11-4", { L: 38, A: 22.5, B: 22.5, C: 9, D: 9, E: 28 }, ["s45-c10", "s45-c8"], [P33]],
    ["CT38-11-24", { L: 38, A: 22.5, B: 22.5, C: 9, D: 9, E: 28 }, ["s45-c10", "s45-c8"], [P33]],
    ["CT75-05", { L: 75, A: 60, B: 60, C: 7, D: 7, E: 28 }, ["s30-c8", "s40-c8"], [P34]],
    ["CT75-06", { L: 75, A: 60, B: 60, C: 9, D: 9, E: 28 }, ["s30-c8", "s40-c8"], [P34]],
    [
      "CT75-07",
      { L: 75, A: 60, B: 60, C: 9, D: 9, E: 43 },
      ["s45-c10", "s50-c8"],
      [P34, DRAWING("CT75-07-1")],
    ],
    [
      "CTP01-01",
      { L: 25.4, A: 15, B: 15, C: 7, D: 7, E: 28 },
      ["s30-c8"],
      [{ ref: "pdf:catalogo_forsetiA4.pdf#p31" }, DRAWING("CTP01-01")],
    ],
  ])(
    "gives %s its printed box and holes, an L shape, and the fastener sets its kits give (bc)",
    async (id, t, fits, docs, sets) => {
      const { set } = await check("forseti");
      const c = set.catalogs.get("forseti")?.items.get(id)?.item;
      if (c?.kind !== "connector") throw new Error(`${id} is not a connector`);
      expect(c.fits).toEqual(fits);
      expect(c.bbox_mm).toEqual([
        [0, -t.E / 2, 0],
        [t.L, t.E / 2, t.L],
      ]);
      expect(c.mounts?.map(({ fasteners, fasteners_prov, ...m }) => m)).toEqual([
        {
          plane: { point_mm: [0, 0, 0], normal: [0, 0, -1] },
          holes: [{ at_mm: [t.B, 0, 0], d_mm: t.D }],
        },
        {
          plane: { point_mm: [0, 0, 0], normal: [-1, 0, 0] },
          holes: [{ at_mm: [0, 0, t.A], d_mm: t.C }],
        },
      ]);
      // A bracket whose kits aren't read gives no set. CT38-08 gives one per system on each leg,
      // each saying where it comes from: its kit's shop page, or an estimate that says why.
      const legs = <T>(x: T) => [x, x];
      expect(c.mounts?.map((m) => m.fasteners)).toEqual(legs(sets?.fasteners));
      if (!sets) expect(c.mounts?.map((m) => m.fasteners_prov)).toEqual(legs(undefined));
      else {
        expect(c.mounts?.map((m) => m.fasteners_prov)).toMatchObject(legs(sets.prov));
        for (const m of c.mounts ?? []) {
          expect(Object.keys(m.fasteners_prov ?? {}).sort()).toEqual(fits);
          expect(m.fasteners_prov?.["s30-c8"]?.note).toMatch(/inferred/);
        }
      }
      expect(c.shape?.kind).toBe("angle");
      expect(c.requires).toBeUndefined();
      expect(c.docs).toEqual(docs);
      expect(c.prov.note).not.toMatch(/no mounting model/);
    },
  );

  // Each page draws one section for its two CT100s, and the shop's drawing of one of them gives
  // the shape's sizes that the page doesn't print.
  it.each([
    ["CT100-286", 34, "CT100-388"],
    ["CT100-388", 34, "CT100-388"],
    ["CT100-788", 35, "CT100-788"],
    ["CT100-888", 35, "CT100-788"],
  ])("cites the page and the drawing %s's shape is read from", async (id, page, drawing) => {
    const { set } = await check("forseti");
    const c = set.catalogs.get("forseti")?.items.get(id)?.item;
    if (c?.kind !== "connector") throw new Error(`${id} is not a connector`);
    expect(c.docs).toEqual([{ ref: `pdf:catalogo_forsetiA4.pdf#p${page}` }, DRAWING(drawing)]);
    expect(c.shape?.strut?.t_mm).toMatchObject({ v: 8, src: "src" });
  });
  it("models the base-40 quick connector's cross hole and head from Forseti's published data", async () => {
    const { set } = await check("forseti");
    const li = set.catalogs.get("forseti")?.items.get("CN40-01");
    const qc = li?.item;
    if (qc?.kind !== "connector") throw new Error("CN40-01 is not a connector");
    const v = (x: unknown) => (typeof x === "number" ? x : (x as { v: number }).v);
    const [hole] = qc.requires ?? [];
    expect(qc.requires).toHaveLength(1);
    expect({
      op: hole?.op,
      on: hole?.on,
      d: v(hole?.d_mm),
      depth: v(hole?.depth_mm),
      from_end: v(hole?.from_end_mm),
    }).toEqual({ op: "access-hole", on: "butting", d: 18, depth: 28, from_end: 25 });
    const dims = Object.fromEntries(Object.entries(qc.dims ?? {}).map(([k, x]) => [k, v(x)]));
    expect(dims).toEqual({ dk_mm: 18, d_mm: 7.8, k_mm: 4.48, rf_mm: 17.5 });
    // What is printed is read; what is measured off the drawing is an estimate.
    const src = (k: string) => (qc.dims?.[k] as { src?: string } | undefined)?.src;
    expect([src("dk_mm"), src("d_mm"), src("k_mm"), src("rf_mm")]).toEqual([
      "src",
      "src",
      "est",
      "est",
    ]);
  });

  it.skipIf(!snapshot || !existsSync(snapshot ?? ""))(
    "lists the orderable SKUs of the raw dump",
    async () => {
      const store = join(snapshot as string, "store");
      const read = async (prefix: string) => {
        const byId = new Map<number, { id: number; sku: string; parent?: number }>();
        for (const f of (await readdir(store)).filter((n) => n.startsWith(prefix))) {
          for (const x of JSON.parse(await readFile(join(store, f), "utf8")))
            if (!byId.has(x.id)) byId.set(x.id, x);
        }
        return [...byId.values()];
      };
      const products = await read("products_p");
      const variations = await read("variations_");
      const withChildren = new Set(variations.map((v) => v.parent));
      const orderable = [
        ...variations.map((v) => v.sku),
        ...products.filter((p) => !withChildren.has(p.id)).map((p) => p.sku),
      ].sort();
      expect(orderable).toEqual([...ORDERABLE].sort());
    },
  );
});

const importer = fileURLToPath(
  new URL("../../importers/forseti/import_forseti.py", import.meta.url),
);

async function files(dir: string, sub = ""): Promise<Map<string, Buffer>> {
  const out = new Map<string, Buffer>();
  for (const e of await readdir(join(dir, sub), { withFileTypes: true })) {
    const rel = sub ? `${sub}/${e.name}` : e.name;
    if (e.isDirectory()) for (const [k, b] of await files(dir, rel)) out.set(k, b);
    else out.set(rel, await readFile(join(dir, rel)));
  }
  return out;
}

/**
 * The importer is deterministic (design §11): two runs on one snapshot give byte-identical files,
 * the same as the committed ones. It needs the snapshot and the PDF, which the repository does not
 * hold: set FORSETI_SNAPSHOT, FORSETI_PDF and, for PyMuPDF, FORSETI_PYTHON (importers/forseti).
 */
describe.skipIf(!inputs)("the Forseti importer", () => {
  it("gives byte-identical output twice, equal to the committed catalog", async () => {
    const runs: Map<string, Buffer>[] = [];
    for (let i = 0; i < 2; i++) {
      const out = await mkdtemp(join(tmpdir(), "alukit-forseti-"));
      execFileSync(python, ["-I", importer, "build", snapshot as string, pdf as string, out], {
        stdio: ["ignore", "ignore", "pipe"],
      });
      runs.push(await files(out));
    }
    const [a, b] = runs as [Map<string, Buffer>, Map<string, Buffer>];
    expect([...a.keys()].sort()).toEqual([...b.keys()].sort());
    for (const [k, buf] of a) expect(buf.equals(b.get(k) as Buffer), k).toBe(true);
    const committed = await files(join(BUILTIN_DIR, "forseti"));
    for (const [k, buf] of a) expect(buf.equals(committed.get(k) as Buffer), k).toBe(true);
  }, 120_000);
});
