import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { compareIds, isIntegerLike } from "./ids.ts";
import { QUANTUM, quantize, roundHalfAway, snapCeil, snapFloor } from "./quantum.ts";
import { cosDeg, reduceDeg, sinDeg } from "./trig.ts";
import { mFromMm, mmFromM, SUFFIXED_KEY, toBase, UNITS, unitOf } from "./units.ts";

describe("units by suffix (design §2)", () => {
  it("converts between mm and m", () => {
    expect(mmFromM(1.5)).toBe(1500);
    expect(mFromMm(2500)).toBe(2.5);
  });

  it("picks the longest suffix", () => {
    expect(unitOf("Ix_mm4")?.suffix).toBe("mm4");
    expect(unitOf("mass_kg_per_m")?.suffix).toBe("kg_per_m");
    expect(unitOf("density_kg_per_m3")?.suffix).toBe("kg_per_m3");
    expect(unitOf("torque_Nm")?.suffix).toBe("Nm");
    expect(unitOf("M_Nmm.x")?.suffix).toBe("Nmm");
    expect(unitOf("C_basis_km")?.suffix).toBe("km");
    expect(unitOf("straightness_mm_per_m")?.suffix).toBe("mm_per_m");
    expect(unitOf("regular_minor")?.suffix).toBe("minor");
  });

  it("finds no unit in dimensionless or unsuffixed names", () => {
    for (const name of ["nu", "mu", "K", "safety_factor", "preload_class", "qty", "mm", "_mm"]) {
      expect(unitOf(name), name).toBeUndefined();
    }
  });

  it("converts to base units", () => {
    expect(toBase("torque_Nm", 25)).toBe(25000);
    expect(toBase("load_kN", 2)).toBe(2000);
    expect(toBase("energy_J", 3)).toBe(3000);
    expect(toBase("len_m", 1.2)).toBe(1200);
    expect(() => toBase("length_in", 1)).toThrow(/no unit suffix/);
  });

  it("accepts only known suffixes as quantity keys", () => {
    expect(SUFFIXED_KEY.test("H_mm")).toBe(true);
    expect(SUFFIXED_KEY.test("N_Rk_kN")).toBe(true);
    expect(SUFFIXED_KEY.test("x_N_per_mm")).toBe(true);
    expect(SUFFIXED_KEY.test("H_in")).toBe(false);
    expect(SUFFIXED_KEY.test("height")).toBe(false);
  });

  it("has unique suffixes", () => {
    expect(new Set(UNITS.map((u) => u.suffix)).size).toBe(UNITS.length);
  });
});

describe("quantum (design §2, §5.2)", () => {
  it("rounds to the quantum, half away from zero", () => {
    expect(quantize(1.23456, QUANTUM.len_mm)).toBe(1.23);
    expect(quantize(0.125, QUANTUM.len_mm)).toBe(0.13);
    expect(quantize(-0.125, QUANTUM.len_mm)).toBe(-0.13);
    expect(quantize(0.1 + 0.2, QUANTUM.len_mm)).toBe(0.3);
  });

  it("treats a last-bit neighbour of a tie as the tie", () => {
    // 250.125 is not exact in binary; the tie must not depend on which neighbour we hold.
    const tie = 250.125;
    const below = tie - 2 ** -44;
    expect(quantize(tie, QUANTUM.len_mm)).toBe(250.13);
    expect(quantize(below, QUANTUM.len_mm)).toBe(250.13);
  });

  it("never returns -0", () => {
    expect(Object.is(quantize(-0.001, QUANTUM.len_mm), 0)).toBe(true);
    expect(Object.is(roundHalfAway(-0.4), 0)).toBe(true);
  });

  it("snaps before floor and ceil", () => {
    expect(snapFloor(2.9999999999999996)).toBe(3);
    expect(snapCeil(3.0000000000000004)).toBe(3);
    expect(snapFloor(2.5)).toBe(2);
  });

  it("refuses non-finite values and bad quanta", () => {
    expect(() => quantize(Number.NaN, 100)).toThrow();
    expect(() => quantize(1, 0.01)).toThrow();
  });
});

describe("trig in degrees (design §5.2)", () => {
  it("is exact at multiples of 30°", () => {
    expect(sinDeg(30)).toBe(0.5);
    expect(cosDeg(60)).toBe(0.5);
    expect(sinDeg(90)).toBe(1);
    expect(cosDeg(90)).toBe(0);
    expect(sinDeg(180)).toBe(0);
    expect(cosDeg(180)).toBe(-1);
    expect(sinDeg(-90)).toBe(-1);
    expect(cosDeg(270)).toBe(0);
    expect(sinDeg(720 + 210)).toBe(-0.5);
    expect(cosDeg(90 + 1e-12)).toBe(0);
  });

  it("reduces angles exactly", () => {
    expect(reduceDeg(-90)).toBe(270);
    expect(reduceDeg(360)).toBe(0);
    expect(reduceDeg(-360)).toBe(0);
  });

  it("uses Math elsewhere", () => {
    expect(sinDeg(45)).toBeCloseTo(Math.SQRT1_2, 15);
  });
});

describe("id order (design §2)", () => {
  it("orders the design's example", () => {
    const ids = ["c1", "b10@2", "b2", "b10@1", "b10"];
    expect([...ids].sort(compareIds)).toEqual(["b2", "b10", "b10@1", "b10@2", "c1"]);
  });

  it("orders catalog codes by number, not by character", () => {
    const ids = ["PF45-01", "PF40-02", "PF40-01", "PF4-99", "PF40-01-c7"];
    expect([...ids].sort(compareIds)).toEqual([
      "PF4-99",
      "PF40-01",
      "PF40-01-c7",
      "PF40-02",
      "PF45-01",
    ]);
  });

  it("is total: ids equal by value fall back to code points", () => {
    expect(compareIds("a01", "a1")).not.toBe(0);
    expect(Math.sign(compareIds("a01", "a1"))).toBe(-Math.sign(compareIds("a1", "a01")));
  });

  it("recognises integer-like keys", () => {
    expect(isIntegerLike("12")).toBe(true);
    expect(isIntegerLike("0")).toBe(true);
    expect(isIntegerLike("012")).toBe(false);
    expect(isIntegerLike("b12")).toBe(false);
  });
});

describe("the layout's import rules (design §10)", () => {
  const SRC = fileURLToPath(new URL("..", import.meta.url));

  /** `import … from` and `export … from`, then `import "…"`, then `import("…")`. */
  const FORMS = [
    /^\s*(?:import|export)\b[^"']*?from\s+["']([^"']+)["']/gm,
    /^\s*import\s+["']([^"']+)["']/gm,
    /\bimport\s*\(\s*["']([^"']+)["']/g,
  ];

  /** The modules a source file loads, resolved to files; bare package names as they are. */
  function imports(file: string): string[] {
    const text = readFileSync(file, "utf8");
    const out: string[] = [];
    for (const m of FORMS.flatMap((re) => [...text.matchAll(re)])) {
      const spec = m[1] as string;
      if (spec.startsWith("#core/")) out.push(join(SRC, "core", spec.slice(6)));
      else if (spec.startsWith("#catalog/")) out.push(join(SRC, "catalog", spec.slice(9)));
      else if (spec.startsWith(".")) out.push(resolve(dirname(file), spec));
      else out.push(spec);
    }
    return out;
  }

  /** Every file the roots reach, as paths under src/, and each way one reaches three.js or .tsx. */
  function walkFrom(files: readonly string[]): { seen: string[]; bad: string[] } {
    const seen = new Set<string>();
    const bad: string[] = [];
    const walk = (file: string, from: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      for (const dep of imports(file)) {
        if (dep === "three" || dep.startsWith("three/") || dep.endsWith(".tsx")) {
          bad.push(`${relative(SRC, from)} reaches ${dep} through ${relative(SRC, file)}`);
        } else if (dep.endsWith(".ts")) walk(dep, from);
      }
    };
    for (const f of files) walk(f, f);
    return { seen: [...seen].map((f) => relative(SRC, f)), bad };
  }

  it("keeps three.js and .tsx out of everything src/core and src/catalog reach", () => {
    const roots = (dir: string): string[] =>
      readdirSync(dir, { recursive: true, encoding: "utf8" })
        .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && f !== "testing.ts")
        .map((f) => join(dir, f));
    const { seen, bad } = walkFrom([...roots(join(SRC, "core")), ...roots(join(SRC, "catalog"))]);
    expect(bad).toEqual([]);
    // bbox() reads the bodies from src/mesh's three-free modules: the walk went there, through
    // extent.ts to the display model, which derive's connectors share their shapes with (bc).
    for (const f of ["mesh/extent.ts", "mesh/display.ts", "core/derive/derive.ts"]) {
      expect(seen, f).toContain(f);
    }
    // A connector's triangles may be made with three.js, so nothing here may reach them, also
    // while that file does not import it (bc).
    expect(seen).not.toContain("mesh/connectors.ts");
  });

  // Type-only imports count too: each of these is whole without src/mesh and src/ui.
  it.each(["core/connector-shape.ts", "core/derive/derive.ts", "core/derive/output.ts"])(
    "keeps a connector's shape, derive and its JSON out of src/mesh and src/ui (bc): %s",
    (root) => {
      const { seen, bad } = walkFrom([join(SRC, root)]);
      expect(bad).toEqual([]);
      expect(seen).toContain("core/connector-shape.ts");
      expect(seen.filter((f) => !/^(core|catalog)\//.test(f))).toEqual([]);
    },
  );
});
