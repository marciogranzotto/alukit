import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * A pictures folder as `import_forseti.py pictures` leaves one, for the tests, with images made
 * for them (tests/fixtures/pictures: flat discs, nobody's photos): `square` on white, `tall` on a
 * transparent ground, `wide` lossy.
 */

const FIXTURES = fileURLToPath(new URL("../../tests/fixtures/pictures", import.meta.url));

export type FixtureImage = "square" | "tall" | "wide";

export const fixtureImage = (name: FixtureImage) => readFile(join(FIXTURES, `${name}.webp`));

export interface FixturePhoto {
  image: FixtureImage;
  shows: "item" | "product";
  options?: Record<string, string>;
}

const SIZES: Record<FixtureImage, [number, number]> = {
  square: [40, 40],
  tall: [24, 48],
  wide: [64, 32],
};

/** Writes a folder giving each local id its photo; returns the manifest written. */
export async function writePhotos(dir: string, photos: Readonly<Record<string, FixturePhoto>>) {
  const url = (name: string) => `https://shop.invalid/${name}.webp`;
  const images: Record<string, Record<string, unknown>> = {};
  await mkdir(join(dir, "files"), { recursive: true });
  for (const name of new Set(Object.values(photos).map((p) => p.image))) {
    const bytes = await fixtureImage(name);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    await writeFile(join(dir, "files", `${sha256}.webp`), bytes);
    const [width, height] = SIZES[name];
    images[url(name)] = {
      file: `${sha256}.webp`,
      sha256,
      bytes: bytes.length,
      type: "image/webp",
      width,
      height,
      fetched: "2026-11-30",
    };
  }
  const manifest = {
    schema: "alukit.pictures/1",
    catalog: "forseti",
    snapshot: "2026-11-26",
    items: Object.fromEntries(
      Object.entries(photos).map(([id, p]) => [
        id,
        {
          image: url(p.image),
          sku: id,
          match: p.shows === "item" ? "sku" : "product",
          shows: p.shows,
          ...(p.options ? { options: p.options } : {}),
        },
      ]),
    ),
    images,
    errors: {},
  };
  await writeFile(join(dir, "manifest.json"), `${JSON.stringify(manifest, null, 1)}\n`);
  return manifest;
}
