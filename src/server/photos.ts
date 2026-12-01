import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { open, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { BUILTIN_DIR } from "#catalog/open.ts";

/**
 * The photos of a built-in catalog's items (design §3, §7.1, §7.2, §8;
 * notes/catalog-pictures.md, "cp"): the catalog's `pictures` folder, which its importer builds,
 * with a manifest (`alukit.pictures/1`) of each item's photo, what it may be said to show, and
 * each file's source and hash. A catalog without the folder has no photos, and the app draws what
 * it can. The browser never asks the shop: it asks this server, for an item's photo by its id.
 *
 * A file several items have is never said to show one of them alone. The importer works that out
 * from the shop's image ids, which do not say that one picture was uploaded twice; the hashes do.
 *
 * The files came from outside, so none of them is trusted. A file's place comes from its
 * hash alone, never from a path the manifest or a request gives. A photo is served only when the
 * file, opened without following a link, is of the size and hash recorded and starts as a WebP
 * does; else there is none, and the app shows what it shows without one. The catalog's loader
 * does not read the folder, so no photo is part of its content, pinned in a lock, or in an output.
 */

export const PICTURES_SCHEMA = "alukit.pictures/1";

/** What a card and a list row say of an item's photo; the server keeps the rest. */
export interface Photo {
  /** Changes with the photo: the start of its file's hash. */
  v: string;
  /** This item alone, or its product, perhaps in another size. */
  shows: "item" | "product";
  /** The options it shows the item in, when the others' photos differ. */
  options?: Record<string, string>;
}

/** Where a built-in catalog's photos are, by its id. */
export type PhotoDir = (catalog: string) => string | undefined;

/**
 * Each catalog's `pictures` folder. `FORSETI_PICTURES` names another in the same form for
 * Forseti's: one `build-pictures` made, to look at before it replaces the catalog's.
 */
export function photoDir(
  builtinDir: string = BUILTIN_DIR,
  env: Readonly<Record<string, string | undefined>> = process.env,
): PhotoDir {
  return (id) => (id === "forseti" && env.FORSETI_PICTURES) || join(builtinDir, id, "pictures");
}

/** The importer's own limit on a file, and one no manifest comes near. */
const MAX_FILE = 300_000;
const MAX_MANIFEST = 8_000_000;
const TYPE = "image/webp";

const Manifest = z.object({
  schema: z.literal(PICTURES_SCHEMA),
  items: z.record(
    z.string(),
    z.union([
      z.object({
        image: z.string(),
        shows: z.enum(["item", "product"]),
        options: z.record(z.string(), z.string()).optional(),
      }),
      z.object({ none: z.string() }),
    ]),
  ),
  images: z.record(z.string(), z.unknown()),
});

/** A file as the manifest records it; one that does not fit is as good as not there. */
const ImageFile = z.object({
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  bytes: z.int().positive().max(MAX_FILE),
  type: z.literal(TYPE),
});

interface Index {
  /** The manifest's identity when it was read; undefined: there was none. */
  stamp: string | undefined;
  photos: ReadonlyMap<string, Photo>;
  files: ReadonlyMap<string, { sha256: string; bytes: number }>;
}

const NONE: Omit<Index, "stamp"> = { photos: new Map(), files: new Map() };

/** Reads a manifest into an index; one that cannot be read gives no photos. */
function indexOf(text: string): Omit<Index, "stamp"> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return NONE;
  }
  const m = Manifest.safeParse(raw);
  if (!m.success) return NONE;
  // Maps, not objects: an id is looked up as it is written, never on a prototype.
  const images = new Map(Object.entries(m.data.images));
  const photos = new Map<string, Photo>();
  const files = new Map<string, { sha256: string; bytes: number }>();
  for (const [id, entry] of Object.entries(m.data.items)) {
    if (!("image" in entry)) continue;
    const file = ImageFile.safeParse(images.get(entry.image));
    if (!file.success) continue;
    const { sha256, bytes } = file.data;
    files.set(id, { sha256, bytes });
    photos.set(id, {
      v: sha256.slice(0, 16),
      shows: entry.shows,
      ...(entry.options ? { options: entry.options } : {}),
    });
  }
  const items = new Map<string, number>();
  for (const { sha256 } of files.values()) items.set(sha256, (items.get(sha256) ?? 0) + 1);
  for (const [id, { sha256 }] of files) {
    const p = photos.get(id);
    if (p && (items.get(sha256) ?? 0) > 1) photos.set(id, { ...p, shows: "product" });
  }
  return { photos, files };
}

/** A whole WebP starts so, and gives its own length. */
function isWebp(b: Buffer): boolean {
  return (
    b.length > 12 &&
    b.toString("latin1", 0, 4) === "RIFF" &&
    b.toString("latin1", 8, 12) === "WEBP" &&
    b.readUInt32LE(4) + 8 === b.length
  );
}

/** Reads a plain file of exactly `size` bytes, following no link at its end. */
async function readPlain(path: string, size: number): Promise<Buffer | undefined> {
  try {
    const f = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const s = await f.stat();
      return s.isFile() && s.size === size ? await f.readFile() : undefined;
    } finally {
      await f.close();
    }
  } catch {
    return undefined;
  }
}

/** The photos of each built-in catalog, by its items' local ids. */
export class Photos {
  readonly #dirOf: PhotoDir;
  readonly #index = new Map<string, Index>();

  constructor(dirOf: PhotoDir) {
    this.#dirOf = dirOf;
  }

  /** The catalog's manifest, read again only when it has changed, so new photos show at once. */
  async #read(catalog: string): Promise<Omit<Index, "stamp">> {
    const dir = this.#dirOf(catalog);
    if (dir === undefined) return NONE;
    const path = join(dir, "manifest.json");
    let stamp: string | undefined;
    try {
      const s = await stat(path);
      if (s.isFile() && s.size <= MAX_MANIFEST) stamp = `${s.ino}:${s.size}:${s.mtimeMs}`;
    } catch {
      // No photos on this computer.
    }
    const had = this.#index.get(catalog);
    if (had && had.stamp === stamp) return had;
    const text = stamp === undefined ? "" : await readFile(path, "utf8").catch(() => "");
    const index: Index = { stamp, ...indexOf(text) };
    this.#index.set(catalog, index);
    return index;
  }

  /** What each item's photo is, for the items that have one. */
  async index(catalog: string): Promise<ReadonlyMap<string, Photo>> {
    return (await this.#read(catalog)).photos;
  }

  /** An item's photo, checked; undefined when there is none that can be served. */
  async read(
    catalog: string,
    item: string,
  ): Promise<{ bytes: Buffer; type: string; v: string } | undefined> {
    const { files } = await this.#read(catalog);
    const file = files.get(item);
    const dir = this.#dirOf(catalog);
    if (!file || dir === undefined) return undefined;
    const bytes = await readPlain(join(dir, "files", `${file.sha256}.webp`), file.bytes);
    if (!bytes || !isWebp(bytes)) return undefined;
    if (createHash("sha256").update(bytes).digest("hex") !== file.sha256) return undefined;
    return { bytes, type: TYPE, v: file.sha256.slice(0, 16) };
  }
}
