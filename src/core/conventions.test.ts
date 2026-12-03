import {
  copyFileSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { build, parseSync } from "vite";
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

const SRC = fileURLToPath(new URL("..", import.meta.url));

/** The file an import in `file` names; a package's name as it is. */
function resolveImport(file: string, spec: string): string {
  if (spec.startsWith("#core/")) return join(SRC, "core", spec.slice(6));
  if (spec.startsWith("#catalog/")) return join(SRC, "catalog", spec.slice(9));
  if (spec.startsWith(".")) return resolve(dirname(file), spec);
  return spec;
}

describe("the layout's import rules (design §10)", () => {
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
      out.push(resolveImport(file, m[1] as string));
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

describe("what the page loads at startup (design §8, Code loading)", () => {
  const ROOT = join(SRC, "..");

  /** What a module's text loads with it (`now`), and what it only may load later (`import()`). */
  function loadsOf(file: string, text: string): { now: string[]; later: string[] } {
    const { program, module, errors } = parseSync(file, text);
    if (errors.length > 0) throw new Error(`${file} does not parse: ${errors[0]?.message}`);
    const now: string[] = [];
    for (const s of program.body) {
      if (s.type === "ImportDeclaration") {
        // `import { type A } from` loads the module: under tsconfig's verbatimModuleSyntax the
        // build drops the name and keeps the import. Only `import type` goes altogether.
        if (s.importKind !== "type") now.push(s.source.value);
      } else if (s.type === "ExportAllDeclaration") {
        if (s.exportKind !== "type") now.push(s.source.value);
      } else if (s.type === "ExportNamedDeclaration" && s.source && s.exportKind !== "type") {
        // The build drops a re-export whose every name is a type, unlike such an import.
        const types = s.specifiers.length > 0 && s.specifiers.every((x) => x.exportKind === "type");
        if (!types) now.push(s.source.value);
      }
    }
    const later = module.dynamicImports.map(({ moduleRequest: r }) => {
      const spec = /^(["'`])([^"'`$]+)\1$/.exec(text.slice(r.start, r.end))?.[2];
      if (spec === undefined) throw new Error(`${file}: an import() that names no module`);
      return spec;
    });
    return { now, later };
  }

  /** The page's entry: the module script of index.html. */
  function entryOf(): string {
    const html = readFileSync(join(ROOT, "index.html"), "utf8");
    const src = /<script type="module" src="\/([^"]+)"/.exec(html)?.[1];
    if (!src) throw new Error("index.html has no module script");
    return join(ROOT, src);
  }

  /**
   * Every module the page's entry loads at startup, breadth first, so `chain` is a shortest path
   * to one; the modules that import Zod among them; and what they only load later. A module the
   * walk cannot read, parse or name stops it.
   *
   * It follows what loads with a module (its imports, bare ones too, and re-exports, but for those
   * of types alone) through the app's own `.ts` and `.tsx`, and names the packages it reaches
   * without walking them. So it sees Zod only where one of those modules imports it, and not where
   * another package brings it in. It collects the `import()`s of the modules it walks, and walks
   * none of what they load, so an `import()` in a module that loads later is not seen. Nor does it
   * see what `new URL(…, import.meta.url)` or `import.meta.glob` would bring in.
   */
  function walk() {
    const entry = entryOf();
    const from = new Map<string, string | undefined>([[entry, undefined]]);
    const packages = new Set<string>();
    const zod = new Set<string>();
    const later = new Set<string>();
    for (const file of from.keys()) {
      const loads = loadsOf(file, readFileSync(file, "utf8"));
      for (const spec of loads.now) {
        const dep = resolveImport(file, spec);
        if (/\.tsx?$/.test(dep)) {
          if (!from.has(dep)) from.set(dep, file);
        } else if (/^[@a-z]/.test(dep)) {
          packages.add(dep);
          if (dep === "zod" || dep.startsWith("zod/")) zod.add(file);
        } else if (!dep.endsWith(".css")) throw new Error(`${file}: what is ${spec}?`);
      }
      for (const spec of loads.later) later.add(resolveImport(file, spec));
    }
    const name = (file: string) => relative(ROOT, file).replaceAll("\\", "/");
    const chain = (file: string): string => {
      const before = from.get(file);
      return before === undefined ? name(file) : `${chain(before)} → ${name(file)}`;
    };
    return { files: [...from.keys()].map(name), packages, zod, later, from, chain };
  }

  it("never reaches Zod, whose schemas only some flows need", () => {
    const { files, packages, zod, chain } = walk();
    // The walk went where it should: through .tsx and .ts, a bare import (App.tsx's of the
    // sheets), both the relative paths and the alias, to the viewer, the core and the packages.
    expect(files).toEqual(
      expect.arrayContaining([
        "src/ui/main.tsx",
        "src/ui/App.tsx",
        "src/ui/tables/index.ts",
        "src/ui/tools/wire/mirror.ts",
        "src/ui/inspector/Inspector.tsx",
        "src/viewer/scene.ts",
        "src/core/ids.ts",
        "src/core/expr.ts",
      ]),
    );
    expect([...packages]).toEqual(expect.arrayContaining(["preact", "@preact/signals", "three"]));
    expect([...zod].map((file) => `${chain(file)} → zod`)).toEqual([]);
  });

  it("loads nothing that a flow is to load later", () => {
    const { later, from, chain } = walk();
    // The walk saw the app's import()s: the schema's (through the alias) and a sheet's.
    expect([...later]).toEqual(
      expect.arrayContaining([
        join(SRC, "core", "project", "schema.ts"),
        join(SRC, "ui", "tables", "Bom.tsx"),
      ]),
    );
    // One loaded at startup too is no chunk of its own: Vite's INEFFECTIVE_DYNAMIC_IMPORT.
    expect([...later].filter((file) => from.has(file)).map(chain)).toEqual([]);
  });

  it("loads the inspector's shell, and none of its fields", () => {
    const { from, later, chain } = walk();
    const inspector = join(SRC, "ui", "inspector");
    expect([...later]).toContain(join(inspector, "SelectedFields.tsx"));
    const shell = [join(inspector, "Delete.tsx"), join(inspector, "Inspector.tsx")];
    // The inspector's .tsx, in its folder or a folder in it; its .ts modules are not checked.
    const components = [...from.keys()].filter(
      (f) => f.startsWith(`${inspector}${sep}`) && /x$/.test(f),
    );
    expect(components).toEqual(expect.arrayContaining(shell));
    // A field component loaded at startup stays there, and out of the fields' own chunk.
    expect(components.filter((f) => !shell.includes(f)).map(chain)).toEqual([]);
  });

  /** Each form an import takes, and whether the module it names is loaded with it. */
  const FORMS: readonly (readonly [form: string, loaded: boolean, code: string])[] = [
    ["import { v }", true, 'import { v } from "DEP";\nexport const x = v;'],
    ["import d", true, 'import d from "DEP";\nexport const x = d;'],
    ["import * as ns", true, 'import * as ns from "DEP";\nexport const x = ns.v;'],
    ["import over lines", true, 'import {\n  v,\n} from "DEP";\nexport const x = v;'],
    ["a bare import", true, 'import "DEP";\nexport const x = 1;'],
    ["export { v } from", true, 'export { v as x } from "DEP";'],
    ["export * from", true, 'export * from "DEP";\nexport const x = 1;'],
    ["export * as ns from", true, 'export * as x from "DEP";'],
    ["import { type A } from", true, 'import { type A } from "DEP";\nexport const x: A = 1;'],
    ["import { type A, v }", true, 'import { type A, v } from "DEP";\nexport const x: A = v;'],
    ["export { type A, v }", true, 'export { type A, v as x } from "DEP";'],
    ["import {} from", true, 'import {} from "DEP";\nexport const x = 1;'],
    ["export {} from", true, 'export {} from "DEP";\nexport const x = 1;'],
    ["import type { A } from", false, 'import type { A } from "DEP";\nexport const x: A = 1;'],
    ["import type * as T", false, 'import type * as T from "DEP";\nexport const x: T.A = 1;'],
    ["export type { A } from", false, 'export type { A } from "DEP";\nexport const x = 1;'],
    ["export type * from", false, 'export type * from "DEP";\nexport const x = 1;'],
    ["export { type A } from", false, 'export { type A } from "DEP";\nexport const x = 1;'],
    ["import()", false, 'export const x = () => import("DEP");'],
    ["an import in a line comment", false, '// import { v } from "DEP";\nexport const x = 1;'],
    ["one in a block comment", false, '/*\nimport { v } from "DEP";\n*/\nexport const x = 1;'],
    ["one in a string", false, 'export const x = `\nimport { v } from "DEP";\n`;'],
  ];

  it.each(FORMS)("reads %s: loaded %s", (_form, loaded, code) => {
    expect(loadsOf("form.ts", code).now).toEqual(loaded ? ["DEP"] : []);
  });

  it("tells import() from what loads at once, and refuses what it cannot read", () => {
    expect(loadsOf("a.ts", 'export const x = () => import("./b.ts");')).toEqual({
      now: [],
      later: ["./b.ts"],
    });
    expect(() => loadsOf("a.ts", "export const x = (p: string) => import(p);")).toThrow(
      /names no module/,
    );
    expect(() => loadsOf("a.ts", "import { from")).toThrow(/does not parse/);
  });

  it("agrees with what the build loads, form by form, under this tsconfig", async () => {
    const dir = mkdtempSync(join(tmpdir(), "alukit-forms-"));
    try {
      copyFileSync(join(ROOT, "tsconfig.json"), join(dir, "tsconfig.json"));
      for (const [i, [, , code]] of FORMS.entries()) {
        writeFileSync(join(dir, `form${i}.ts`), code.replaceAll("DEP", `./dep${i}.ts`));
        writeFileSync(
          join(dir, `dep${i}.ts`),
          `export type A = number;\nexport const v = 1;\nexport default v;\n(globalThis as Record<string, unknown>)["loaded-${i}-"] = true;\n`,
        );
      }
      const main = join(dir, "main.ts");
      writeFileSync(
        main,
        `${FORMS.map((_, i) => `import { x as x${i} } from "./form${i}.ts";`).join("\n")}\nconsole.log(${FORMS.map((_, i) => `x${i}`).join(", ")});\n`,
      );
      const built = await build({
        root: dir,
        configFile: false,
        logLevel: "silent",
        build: { write: false, minify: false, rolldownOptions: { input: main } },
      });
      if (!("output" in built)) throw new Error("the build gave no output");
      const entry = built.output.find((o) => o.type === "chunk" && o.isEntry);
      if (entry?.type !== "chunk") throw new Error("the build gave no entry");
      expect(entry.imports).toEqual([]);
      const marker = (i: number) => `"loaded-${i}-"] = true`;
      expect(FORMS.map(([form], i) => [form, entry.code.includes(marker(i))])).toEqual(
        FORMS.map(([form, loaded]) => [form, loaded]),
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
