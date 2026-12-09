import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { contentHash } from "#core/lock/pin.ts";
import { editJson, fixtureProjects, scratchFixtures } from "#core/testing.ts";
import { type RunningServer, startServer } from "../server/server.ts";
import { capture } from "./testing.ts";

async function cutOf(dir: string, bar: string): Promise<number> {
  const r = await capture(["derive", dir, "--json"]);
  expect(r.code).toBe(0);
  return JSON.parse(r.out).bars[bar].cut_mm;
}

describe("the lock pins catalog data (§4.13, call 11)", () => {
  it("a catalog change reaches derive only through lock update, which shows it first", async () => {
    const root = await scratchFixtures();
    const dir = join(root, "golden-ends", "G01");
    const lockPath = join(dir, "alukit.lock.json");
    const before = readFileSync(lockPath, "utf8");
    expect(await cutOf(dir, "b2")).toBe(580);

    await editJson(join(root, "catalogs", "test", "sections", "TS40.json"), (s) => {
      s.params.w_mm = 45;
    });
    await editJson(join(root, "catalogs", "test", "offers.json"), (o) => {
      o.offers["TS40-c7"].price.regular_minor = 13000;
    });
    // Derive reads the lock, never the live catalogs.
    expect(await cutOf(dir, "b2")).toBe(580);

    const dry = await capture(["lock", "update", dir, "--dry-run"]);
    expect(dry.code).toBe(0);
    expect(dry.out).toContain("changed offer test:TS40-c7");
    expect(dry.out).toContain("price/regular_minor: 12650 -> 13000");
    expect(dry.out).toContain("changed section test:TS40");
    expect(dry.out).toContain("params/w_mm: 40 -> 45");
    expect(dry.out).toMatch(/b2 +cut 580\.00 -> 577\.50/);
    expect(dry.out).toContain("dry run: nothing written");
    expect(readFileSync(lockPath, "utf8")).toBe(before);
    expect(await cutOf(dir, "b2")).toBe(580);

    const json = await capture(["lock", "update", dir, "--dry-run", "--json"]);
    const report = JSON.parse(json.out);
    expect(report.schema).toBe("alukit.lockdiff/1");
    expect(report.written).toBe(false);
    expect(report.cut).toContainEqual({ bar: "b2", cut_mm: [580, 577.5], centre_mm: [580, 577.5] });
    // Cut lengths move and nothing else: no machining or diagnostic is said to.
    expect([report.machining, report.diagnostics]).toEqual([[], []]);
    expect(dry.out).not.toMatch(/^(machining|diagnostics):/m);

    const real = await capture(["lock", "update", dir]);
    expect(real.code).toBe(0);
    expect(readFileSync(lockPath, "utf8")).not.toBe(before);
    expect(await cutOf(dir, "b2")).toBe(577.5);
    // Up to date now: nothing more to change, and the lock is canonical.
    expect((await capture(["lock", "update", dir, "--dry-run"])).out).toMatch(
      /^alukit\.lock\.json: no change/,
    );
    expect((await capture(["fmt", "--check", dir])).code).toBe(0);
  });

  it("refreshes one item with --item", async () => {
    const root = await scratchFixtures();
    const dir = join(root, "cart");
    await editJson(join(root, "catalogs", "test", "offers.json"), (o) => {
      o.offers["TS40-c7"].price.regular_minor = 13000;
      o.offers["TS4080-c7"].price.regular_minor = 1;
    });
    const r = await capture(["lock", "update", dir, "--item", "test:TS40", "--json"]);
    const ids = JSON.parse(r.out).entries.map((e: { id: string }) => e.id);
    expect(ids).toEqual(["test:TS40-c7"]);
  });

  it("creates a missing lock on first derive, with a notice; --frozen refuses instead", async () => {
    const root = await scratchFixtures();
    const dir = join(root, "golden-ends", "G03");
    const lockPath = join(dir, "alukit.lock.json");
    const committed = readFileSync(lockPath, "utf8");
    await rm(lockPath);

    const frozen = await capture(["derive", dir, "--frozen"]);
    expect(frozen.code).toBe(1);
    expect(frozen.err).toMatch(/alukit\.lock\.json is missing; --frozen/);
    expect(existsSync(lockPath)).toBe(false);

    const first = await capture(["derive", dir]);
    expect(first.code).toBe(0);
    expect(first.err).toMatch(/^notice: alukit\.lock\.json created: 1 item pinned from test/m);
    expect(readFileSync(lockPath, "utf8")).toBe(committed);
    expect(existsSync(join(dir, ".alukit", "edit.lock"))).toBe(false);

    // A new reference is pinned on the next derive, and nothing else changes.
    await editJson(join(dir, "alukit.json"), (d) => {
      d.bars.b3 = { item: "test:TS4080", a: [0, -500, 0], b: [500, -500, 0] };
    });
    const frozen2 = await capture(["derive", dir, "--frozen"]);
    expect(frozen2.code).toBe(1);
    expect(frozen2.err).toMatch(/has no entry for test:TS4080/);
    const next = await capture(["derive", dir]);
    expect(next.err).toMatch(/notice: alukit\.lock\.json: pinned 1 new item: test:TS4080/);
    expect(JSON.parse(readFileSync(lockPath, "utf8")).items["test:TS40"]).toEqual(
      JSON.parse(committed).items["test:TS40"],
    );
  });

  it("refuses a broken lock until lock update rebuilds it", async () => {
    const root = await scratchFixtures();
    const dir = join(root, "golden-ends", "G01");
    await writeFile(join(dir, "alukit.lock.json"), '{ "schema": "alukit.lock/1" }\n');
    const r = await capture(["derive", dir]);
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/^error lock: alukit\.lock\.json: catalogs: /m);
    const u = await capture(["lock", "update", dir]);
    expect(u.code).toBe(0);
    expect(u.err).toMatch(/rebuilt from the live catalogs/);
    expect(await cutOf(dir, "b2")).toBe(580);
  });

  it("refuses bad usage with exit 2", async () => {
    expect((await capture(["lock"])).code).toBe(2);
    expect((await capture(["lock", "refresh", "x"])).code).toBe(2);
    expect((await capture(["lock", "update"])).code).toBe(2);
    expect((await capture(["lock", "update", "x", "--frob"])).code).toBe(2);
  });
});

/**
 * A catalog box that moves a drilled hole (design §4.13, principle 2): a 600 PF40-01 post on a
 * 1,000 rail, butted with CN40-01, whose access hole is drilled 25 from the post's end, from its
 * +y face unless something covers that face's mouth; and a CT38-09 placed as a part on the post's
 * +y face at 20. Its box, from p. 33, covers the mouth, so the hole goes in from -y. A lock made
 * before the catalog gave CT38-09 a box drills +y, and `lock update` says the hole moves.
 */
describe("lock update says when machining moves", () => {
  const scratch: string[] = [];
  let running: RunningServer[] = [];
  afterEach(async () => {
    for (const r of running) await r.close();
    running = [];
    for (const d of scratch.splice(0)) await rm(d, { recursive: true, force: true });
  });

  const LAYOUT = {
    defaults: { bar: { item: "forseti:PF40-01", opt: { finish: "anodised" } } },
    bars: {
      b1: { a: [0, 0, 0], b: [1000, 0, 0] },
      b2: { a: [500, 0, 20], b: [500, 0, 620] },
    },
    connections: {
      c1: { type: "butt", through: "b1", ends: ["b2.a"], connector: "forseti:CN40-01" },
    },
    parts: { p1: { item: "forseti:CT38-09", on: { bar: "b2", at_mm: 20, face: "+y" } } },
  };

  /**
   * The project with its lock as the catalog gave it before: CT38-09 with no box, frame, datums,
   * mounts or pages, and saying it has no mounting model, each entry with its own hash.
   */
  async function oldProject(): Promise<string> {
    const root = await mkdtemp(join(tmpdir(), "alukit-ct38-lock-"));
    scratch.push(root);
    const dir = join(root, "post");
    expect((await capture(["new", dir, "--catalog", "forseti", "--currency", "BRL"])).code).toBe(0);
    await editJson(join(dir, "alukit.json"), (d) => Object.assign(d, LAYOUT));
    const pinned = await capture(["lock", "update", dir]);
    expect(pinned.code, pinned.err).toBe(0);
    await editJson(join(dir, "alukit.lock.json"), (lock) => {
      const entry = lock.items["forseti:CT38-09"];
      expect(entry.hash).toBe(contentHash(entry.item));
      for (const k of ["bbox_mm", "datums", "frame", "mounts", "docs"]) delete entry.item[k];
      entry.item.prov.note = `no mounting model yet: no frame, mounts or fastener sets; ${entry.item.prov.note}`;
      entry.hash = contentHash(entry.item);
      lock.catalogs.forseti.hash = `sha256:${"0".repeat(64)}`;
    });
    return dir;
  }

  const holes = async (dir: string) => {
    const r = await capture(["derive", dir, "--json"]);
    expect(r.code, r.err).toBe(0);
    return JSON.parse(r.out).bars.b2.ops.map((m: { face: string }) => m.face);
  };

  const HOLE = (face: string) => ({
    op: "hole",
    face,
    from: "a",
    at_mm: 25,
    d_mm: 18,
    depth_mm: 28,
  });
  const LINE =
    "  b2 (c1): Ø18.00 hole 25.00 mm from end a on face +y, 28.00 deep -> Ø18.00 hole 25.00 mm from end a on face -y, 28.00 deep";
  const MOVED = [{ bar: "b2", change: "changed", by: "c1", was: HOLE("+y"), now: HOLE("-y") }];

  it("names the hole it moves, in the dry run, the update and their JSON", async () => {
    const dir = await oldProject();
    const lockPath = join(dir, "alukit.lock.json");
    const before = readFileSync(lockPath, "utf8");
    expect(await holes(dir)).toEqual(["+y"]);

    const dry = await capture(["lock", "update", dir, "--dry-run"]);
    expect(dry.code, dry.err).toBe(0);
    expect(dry.out).toContain("changed item forseti:CT38-09");
    expect(dry.out).toContain(`machining:\n${LINE}`);
    expect(dry.out).not.toContain("diagnostics:");
    expect(dry.out).toContain("dry run: nothing written");
    expect(readFileSync(lockPath, "utf8")).toBe(before);

    const json = JSON.parse((await capture(["lock", "update", dir, "--dry-run", "--json"])).out);
    expect(json.machining).toEqual(MOVED);
    expect([json.cut, json.diagnostics]).toEqual([[], []]);

    // It reports, and writes: the dry run showed it first (§14).
    const real = await capture(["lock", "update", dir, "--json"]);
    expect(real.code, real.err).toBe(0);
    expect(JSON.parse(real.out)).toMatchObject({ written: true, machining: MOVED });
    expect(await holes(dir)).toEqual(["-y"]);
    const again = await capture(["lock", "update", dir, "--dry-run"]);
    expect(again.out).toMatch(/^alukit\.lock\.json: no change\ndry run: nothing written$/);
  });

  it("names it through a running server too, whose lockUpdate step carries it", async () => {
    const dir = await oldProject();
    const dist = await mkdtemp(join(tmpdir(), "alukit dist-"));
    scratch.push(dist);
    await writeFile(join(dist, "index.html"), "<p>hi</p>");
    const server = await startServer({ dir, distDir: dist, host: { watch: false } });
    running.push(server);
    const r = await capture(["lock", "update", dir]);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain(`machining:\n${LINE}`);
    expect(server.host.rev).toBe(1);
    expect(await holes(dir)).toEqual(["-y"]);
    // And as the command's own answer, which `alukit do` and the app read.
    expect((await capture(["undo", dir])).code).toBe(0);
    const done = await capture(["do", dir, '[{"cmd":"lockUpdate"}]', "--json"]);
    expect(done.code, done.err).toBe(0);
    expect(JSON.parse(done.out).results[0].info).toMatchObject({
      machining: MOVED,
      diagnostics: [],
    });
  });
});

describe("lock update says what a refresh adds to what is bought", () => {
  const scratch: string[] = [];
  afterEach(async () => {
    for (const d of scratch.splice(0)) await rm(d, { recursive: true, force: true });
  });

  /**
   * A post on a rail joined by one CT38-08, its lock as the catalog gave it before the bracket's
   * fastener sets (2026-12-07): no `fasteners` or `fasteners_prov` on its mounts.
   */
  async function oldProject(): Promise<string> {
    const root = await mkdtemp(join(tmpdir(), "alukit-sets-lock-"));
    scratch.push(root);
    const dir = join(root, "post");
    expect((await capture(["new", dir, "--catalog", "forseti", "--currency", "BRL"])).code).toBe(0);
    await editJson(join(dir, "alukit.json"), (d) =>
      Object.assign(d, {
        defaults: { bar: { item: "forseti:PF40-01", opt: { finish: "anodised" } } },
        bars: {
          b1: { a: [0, 0, 0], b: [1000, 0, 0] },
          b2: { a: [500, 0, 20], b: [500, 0, 620] },
        },
        connections: {
          c1: { type: "butt", through: "b1", ends: ["b2.a"], connector: "forseti:CT38-08" },
        },
      }),
    );
    const pinned = await capture(["lock", "update", dir]);
    expect(pinned.code, pinned.err).toBe(0);
    await editJson(join(dir, "alukit.lock.json"), (lock) => {
      const entry = lock.items["forseti:CT38-08"];
      expect(entry.hash).toBe(contentHash(entry.item));
      for (const m of entry.item.mounts) {
        expect(m.fasteners["s40-c8"]).toBeDefined();
        delete m.fasteners;
        delete m.fasteners_prov;
      }
      entry.hash = contentHash(entry.item);
      lock.catalogs.forseti.hash = `sha256:${"0".repeat(64)}`;
    });
    return dir;
  }

  // Two holes, so two of each line of the base 40 set (the kit CT38-08-K4050).
  const BOUGHT = [
    { item: "forseti:ALM-8", opt: {}, qty: [0, 2] },
    { item: "forseti:APM-8", opt: {}, qty: [0, 2] },
    { item: "forseti:PAM408-20", opt: {}, qty: [0, 2] },
    { item: "forseti:PSM-8", opt: {}, qty: [0, 2] },
  ];

  it("lists each hardware count it changes, in the dry run, the update and their JSON", async () => {
    const dir = await oldProject();
    const dry = await capture(["lock", "update", dir, "--dry-run"]);
    expect(dry.code, dry.err).toBe(0);
    expect(dry.out).toContain(
      [
        "hardware bought:",
        "  forseti:ALM-8 0 -> 2",
        "  forseti:APM-8 0 -> 2",
        "  forseti:PAM408-20 0 -> 2",
        "  forseti:PSM-8 0 -> 2",
      ].join("\n"),
    );
    const json = JSON.parse((await capture(["lock", "update", dir, "--dry-run", "--json"])).out);
    expect(json.hardware).toEqual(BOUGHT);
    const real = await capture(["lock", "update", dir, "--json"]);
    expect(real.code, real.err).toBe(0);
    expect(JSON.parse(real.out)).toMatchObject({ written: true, hardware: BOUGHT });
    const bom = await capture(["bom", dir, "--json"]);
    expect(bom.code, bom.err).toBe(0);
    expect(bom.out).toContain("forseti:PAM408-20");
  });
});

describe("alukit fmt (§2)", () => {
  it("finds every fixture project in canonical form", async () => {
    const r = await capture(["fmt", "--check", ...fixtureProjects()]);
    expect(r).toEqual({ code: 0, out: "", err: "" });
  });

  it("rewrites a hand edit into canonical form; --check reports it first", async () => {
    const root = await scratchFixtures();
    const dir = join(root, "cart");
    const path = join(dir, "alukit.json");
    const canonical = readFileSync(path, "utf8");
    await writeFile(path, JSON.stringify(JSON.parse(canonical)));
    const check = await capture(["fmt", "--check", dir]);
    expect(check.code).toBe(1);
    expect(check.out).toBe(`would reformat ${path}`);
    const fmt = await capture(["fmt", dir]);
    expect(fmt).toEqual({ code: 0, out: `formatted ${path}`, err: "" });
    expect(readFileSync(path, "utf8")).toBe(canonical);
  });

  it("reports a file that is not JSON and exits 1", async () => {
    const root = await scratchFixtures();
    const dir = join(root, "cart");
    await writeFile(join(dir, "alukit.json"), '{ "a": 1, "a": 2 }');
    const r = await capture(["fmt", dir]);
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/duplicate key "a"/);
    expect((await capture(["fmt"])).code).toBe(2);
  });
});
