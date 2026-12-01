import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { cp, lstat, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { catalogHash } from "#core/lock/pin.ts";
import { BUILTIN_DIR, openCatalog } from "./open.ts";

/**
 * The photos that come with the Forseti catalog (catalogs/forseti/pictures; design §3, §11;
 * notes/catalog-pictures.md, "cp"), as `import_forseti.py build-pictures` makes them: every file
 * is what the manifest records, every record has its file, and every item is answered for.
 */

const FORSETI = join(BUILTIN_DIR, "forseti");
const DIR = join(FORSETI, "pictures");
/** The same limits as the importer's. */
const MAX_FILE = 300_000;
const MAX_TOTAL = 40_000_000;

const Sha = z.string().regex(/^[0-9a-f]{64}$/);
const Manifest = z.strictObject({
  schema: z.literal("alukit.pictures/1"),
  catalog: z.literal("forseti"),
  snapshot: z.iso.date(),
  items: z.record(
    z.string(),
    z.union([
      z.strictObject({ none: z.string().min(1) }),
      z.strictObject({
        image: z.string(),
        sku: z.string().min(1),
        match: z.enum(["sku", "offer", "product", "reviewed"]),
        shows: z.enum(["item", "product"]),
        options: z.record(z.string(), z.string()).optional(),
        why: z.string().min(1).optional(),
      }),
    ]),
  ),
  images: z.record(
    z
      .string()
      .regex(/^https:\/\/loja\.forsetisolucoes\.com\.br\/wp-content\/uploads\/[\w./-]+\.webp$/),
    z.strictObject({
      file: z.string(),
      sha256: Sha,
      bytes: z.int().positive().max(MAX_FILE),
      type: z.literal("image/webp"),
      width: z.int().min(1).max(4096),
      height: z.int().min(1).max(4096),
      fetched: z.iso.date(),
      removed: z.array(z.string().min(1)).nonempty().optional(),
      downloaded: z.strictObject({ sha256: Sha, bytes: z.int().positive() }).optional(),
    }),
  ),
});
type Manifest = z.infer<typeof Manifest>;

/** A WebP's chunks, in order, and its size, from its own header alone. */
function readWebp(b: Buffer): { chunks: string[]; width: number; height: number } {
  expect([b.toString("latin1", 0, 4), b.toString("latin1", 8, 12)]).toEqual(["RIFF", "WEBP"]);
  expect(b.readUInt32LE(4) + 8).toBe(b.length);
  const chunks: string[] = [];
  let size: [number, number] | undefined;
  let at = 12;
  while (at < b.length) {
    const tag = b.toString("latin1", at, at + 4);
    const n = b.readUInt32LE(at + 4);
    const d = at + 8;
    chunks.push(tag);
    if (tag === "VP8X") size = [b.readUIntLE(d + 4, 3) + 1, b.readUIntLE(d + 7, 3) + 1];
    else if (tag === "VP8 ") {
      size ??= [b.readUInt16LE(d + 6) & 0x3fff, b.readUInt16LE(d + 8) & 0x3fff];
    } else if (tag === "VP8L") {
      const bits = b.readUInt32LE(d + 1);
      size ??= [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1];
    }
    at = d + n + (n & 1);
  }
  expect(at).toBe(b.length);
  const [width, height] = size ?? [0, 0];
  return { chunks, width, height };
}

describe("the Forseti catalog's photos", () => {
  let m: Manifest;
  let names: string[];
  beforeAll(async () => {
    m = Manifest.parse(JSON.parse(await readFile(join(DIR, "manifest.json"), "utf8")));
    names = (await readdir(join(DIR, "files"))).sort();
  });

  it("holds a manifest and the files it names, each once, and nothing else", async () => {
    expect((await readdir(DIR)).sort()).toEqual(["files", "manifest.json"]);
    const images = Object.values(m.images);
    expect(images.length).toBeGreaterThan(400);
    // A file is named by its hash, so one listed twice, or stored twice, would show here.
    expect(names).toEqual([...new Set(images.map((i) => i.file))].sort());
    for (const i of images) expect(i.file).toBe(`${i.sha256}.webp`);
    for (const name of names) {
      const s = await lstat(join(DIR, "files", name));
      expect([s.isFile(), s.mode & 0o111], name).toEqual([true, 0]);
    }
  });

  it("records each file's hash, size, type and dimensions as they are", async () => {
    expect(names.length).toBeGreaterThan(400);
    let total = 0;
    for (const i of new Map(Object.values(m.images).map((x) => [x.file, x])).values()) {
      const b = await readFile(join(DIR, "files", i.file));
      total += b.length;
      expect(createHash("sha256").update(b).digest("hex"), i.file).toBe(i.sha256);
      expect(b.length, i.file).toBe(i.bytes);
      const { chunks, width, height } = readWebp(b);
      expect([width, height], i.file).toEqual([i.width, i.height]);
      // Its picture and its colours, and no metadata: no author, device or place.
      expect(
        chunks.filter((c) => !["VP8X", "ICCP", "ALPH", "VP8 ", "VP8L"].includes(c)),
        i.file,
      ).toEqual([]);
      expect(
        chunks.filter((c) => c === "VP8 " || c === "VP8L"),
        i.file,
      ).toHaveLength(1);
    }
    expect(total).toBeGreaterThan(0);
    expect(total).toBeLessThanOrEqual(MAX_TOTAL);
  });

  it("says what was left out of a file, and what it was downloaded as, or neither", () => {
    let cleaned = 0;
    for (const [url, i] of Object.entries(m.images)) {
      expect(i.removed === undefined, url).toBe(i.downloaded === undefined);
      if (!i.downloaded) continue;
      cleaned++;
      expect(i.downloaded.sha256, url).not.toBe(i.sha256);
      expect(i.downloaded.bytes, url).toBeGreaterThan(i.bytes);
    }
    expect(cleaned).toBeGreaterThan(0);
  });

  it("answers for every item of the catalog, with a photo it has or the reason it has none", async () => {
    const file = JSON.parse(await readFile(join(FORSETI, "catalog.json"), "utf8")) as {
      items: Record<string, unknown>;
    };
    expect(Object.keys(m.items)).toHaveLength(1034);
    expect(Object.keys(m.items).sort()).toEqual(Object.keys(file.items).sort());
    const used = new Set<string>();
    const users = new Map<string, string[]>();
    for (const [id, e] of Object.entries(m.items)) {
      if (!("image" in e)) continue;
      const image = m.images[e.image];
      expect(image, id).toBeDefined();
      used.add(e.image);
      const f = image?.file as string;
      users.set(f, [...(users.get(f) ?? []), id]);
    }
    expect([...used].sort()).toEqual(Object.keys(m.images).sort());
    // A photo several items have is said to show none of them alone.
    for (const ids of users.values()) {
      if (ids.length === 1) continue;
      for (const id of ids) expect(m.items[id], id).toMatchObject({ shows: "product" });
    }
    expect(Object.entries(m.items).filter(([, e]) => "none" in e)).toEqual([
      ["PF30-04", { none: "its pictures are PF40-04's, a factory floor and a drawing" }],
    ]);
  });

  it("is no part of the catalog's content: without it, the catalog's hash is the same", async () => {
    const scratch = await mkdtemp(join(tmpdir(), "alukit-pictures-"));
    try {
      const bare = join(scratch, "forseti");
      await cp(FORSETI, bare, { recursive: true, filter: (from) => from !== DIR });
      expect(existsSync(join(bare, "pictures"))).toBe(false);
      const hash = async (dir: string) => {
        const { set } = await openCatalog(dir, { cwd: BUILTIN_DIR });
        const cat = set.catalogs.get("forseti");
        if (!cat) throw new Error(`no catalog in ${dir}`);
        return catalogHash(cat);
      };
      expect(await hash(bare)).toBe(await hash(FORSETI));
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  });
});

/**
 * The importer gives these bytes again from its inputs, which the repository does not hold: set
 * FORSETI_SNAPSHOT and FORSETI_DOWNLOADS (where `import_forseti.py pictures` put the files).
 */
const snapshot = process.env.FORSETI_SNAPSHOT;
const downloads = process.env.FORSETI_DOWNLOADS;
const inputs = Boolean(
  snapshot && downloads && existsSync(snapshot) && existsSync(join(downloads, "manifest.json")),
);

describe.skipIf(!inputs)("build-pictures", () => {
  it("gives byte-identical output twice, equal to the committed photos", async () => {
    const importer = fileURLToPath(
      new URL("../../importers/forseti/import_forseti.py", import.meta.url),
    );
    const python = process.env.FORSETI_PYTHON ?? "python3";
    const scratch = await mkdtemp(join(tmpdir(), "alukit-pictures-"));
    try {
      const committed = (await readdir(join(DIR, "files"))).sort();
      expect(committed.length).toBeGreaterThan(400);
      for (const run of ["a", "b"]) {
        const out = join(scratch, run);
        const args = [
          "-I",
          importer,
          "build-pictures",
          snapshot as string,
          downloads as string,
          out,
        ];
        const r = spawnSync(python, args, { encoding: "utf8" });
        expect(r.status, r.stdout + r.stderr).toBe(0);
        expect((await readdir(join(out, "files"))).sort()).toEqual(committed);
        for (const f of ["manifest.json", ...committed.map((n) => join("files", n))]) {
          const same = (await readFile(join(out, f))).equals(await readFile(join(DIR, f)));
          expect(same, f).toBe(true);
        }
      }
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  }, 60_000);
});
