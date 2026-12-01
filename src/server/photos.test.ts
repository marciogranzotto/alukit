import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, rm, symlink, utimes, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { BUILTIN_DIR } from "#catalog/open.ts";
import { capture } from "../cli/testing.ts";
import type { ItemCard, ListedEntry } from "./catalog.ts";
import { type PhotoDir, Photos, photoDir } from "./photos.ts";
import { type RunningServer, startServer } from "./server.ts";
import { fixtureImage, writePhotos } from "./testing.ts";

/**
 * A built-in catalog's photos (design §7.1, §7.2; notes/catalog-pictures.md, "cp"): found by
 * an item's id through the folder's manifest, checked each time they are served, behind the same
 * checks as the rest of the API. The images are the tests' own.
 */

let scratch: string;
let n = 0;
beforeAll(async () => {
  scratch = await mkdtemp(join(tmpdir(), "alukit-photos-"));
});
afterAll(() => rm(scratch, { recursive: true, force: true }));

const fresh = () => join(scratch, `f${n++}`);

/** Photos for Forseti alone, in the folder given. */
const only =
  (dir: string): PhotoDir =>
  (id) =>
    id === "forseti" ? dir : undefined;

describe("photoDir: where each catalog's photos are", () => {
  it("is the catalog's own pictures folder, or FORSETI_PICTURES for Forseti's", () => {
    const plain = photoDir("/catalogs", {});
    expect(plain("forseti")).toBe(join("/catalogs", "forseti", "pictures"));
    expect(plain("std")).toBe(join("/catalogs", "std", "pictures"));
    const other = photoDir("/catalogs", { FORSETI_PICTURES: "/somewhere/else" });
    expect(other("forseti")).toBe("/somewhere/else");
    expect(other("std")).toBe(join("/catalogs", "std", "pictures"));
    expect(photoDir("/catalogs", { FORSETI_PICTURES: "" })("forseti")).toBe(plain("forseti"));
    // By default they come with the checkout: nothing has to be fetched first.
    expect(photoDir(undefined, {})("forseti")).toBe(join(BUILTIN_DIR, "forseti", "pictures"));
  });
});

describe("Photos: a folder's manifest and its files", () => {
  let dir: string;
  beforeEach(() => {
    dir = fresh();
  });

  it("says what each item's photo shows, and reads it", async () => {
    const m = await writePhotos(dir, {
      A: { image: "square", shows: "item" },
      B: { image: "tall", shows: "product", options: { finish: "black" } },
    });
    const photos = new Photos(only(dir));
    const index = await photos.index("forseti");
    expect([...index.keys()]).toEqual(["A", "B"]);
    const sha = (k: string) => m.images[`https://shop.invalid/${k}.webp`]?.sha256 as string;
    expect(index.get("A")).toEqual({ v: sha("square").slice(0, 16), shows: "item" });
    expect(index.get("B")).toEqual({
      v: sha("tall").slice(0, 16),
      shows: "product",
      options: { finish: "black" },
    });
    expect(await photos.read("forseti", "B")).toEqual({
      bytes: await fixtureImage("tall"),
      type: "image/webp",
      v: sha("tall").slice(0, 16),
    });
  });

  it("has none without a folder, a manifest, or a manifest it can read", async () => {
    const none = async (d: string) => {
      const photos = new Photos(only(d));
      expect((await photos.index("forseti")).size).toBe(0);
      expect(await photos.read("forseti", "A")).toBeUndefined();
    };
    await none(join(dir, "nowhere"));
    await mkdir(dir, { recursive: true });
    await none(dir);
    for (const text of ["", "{", "[]", '{"schema":"alukit.pictures/2","items":{},"images":{}}']) {
      await writeFile(join(dir, "manifest.json"), text);
      await none(dir);
    }
    expect((await new Photos(() => undefined).index("forseti")).size).toBe(0);
    expect((await new Photos(only(dir)).index("std")).size).toBe(0);
  });

  it("leaves out an item with no photo, or whose photo was not fetched", async () => {
    const m = await writePhotos(dir, { A: { image: "square", shows: "item" } });
    const items: Record<string, unknown> = {
      ...m.items,
      NONE: { none: "a logo" },
      LATER: { image: "https://shop.invalid/later.webp", sku: "X", match: "sku", shows: "item" },
    };
    await writeFile(join(dir, "manifest.json"), JSON.stringify({ ...m, items }));
    const photos = new Photos(only(dir));
    expect([...(await photos.index("forseti")).keys()]).toEqual(["A"]);
    expect(await photos.read("forseti", "NONE")).toBeUndefined();
    expect(await photos.read("forseti", "LATER")).toBeUndefined();
    for (const id of ["__proto__", "constructor", "toString", "../A", "a", ""]) {
      expect(await photos.read("forseti", id), id).toBeUndefined();
    }
  });

  it("never says a file several items have shows one of them alone, whatever the manifest says", async () => {
    // Two uploads of one picture: the manifest's URLs differ and its hashes do not.
    const m = await writePhotos(dir, {
      A: { image: "square", shows: "item" },
      B: { image: "tall", shows: "item" },
      C: { image: "wide", shows: "item" },
    });
    const again = "https://shop.invalid/square-again.webp";
    const items = { ...m.items, C: { ...m.items.C, image: again } };
    const images = { ...m.images, [again]: m.images["https://shop.invalid/square.webp"] };
    await writeFile(join(dir, "manifest.json"), JSON.stringify({ ...m, items, images }));
    const index = await new Photos(only(dir)).index("forseti");
    expect([...index].map(([id, p]) => [id, p.shows])).toEqual([
      ["A", "product"],
      ["B", "item"],
      ["C", "product"],
    ]);
  });

  it("serves no file that is missing, damaged, too large, not a WebP, or a link", async () => {
    const m = await writePhotos(dir, { A: { image: "square", shows: "item" } });
    const url = "https://shop.invalid/square.webp";
    const entry = m.images[url] as { sha256: string; bytes: number };
    const file = join(dir, "files", `${entry.sha256}.webp`);
    const good = await fixtureImage("square");
    const photos = new Photos(only(dir));
    const served = async () => (await photos.read("forseti", "A")) !== undefined;
    expect(await served()).toBe(true);

    await rm(file);
    expect(await served(), "missing").toBe(false);
    await writeFile(file, good.subarray(0, good.length - 1));
    expect(await served(), "cut short").toBe(false);
    const flipped = Buffer.from(good);
    flipped[60] = (flipped[60] as number) ^ 1;
    await writeFile(file, flipped);
    expect(await served(), "one bit changed").toBe(false);
    await writeFile(file, Buffer.alloc(3_000_000));
    expect(await served(), "too large").toBe(false);
    await rm(file);
    await mkdir(file);
    expect(await served(), "a folder").toBe(false);
    await rm(file, { recursive: true });
    // A link to a whole copy elsewhere is not followed, though its bytes are right.
    const outside = join(scratch, "outside.webp");
    await writeFile(outside, good);
    await symlink(outside, file);
    expect(await served(), "a link").toBe(false);
    await rm(file);
    await writeFile(file, good);
    expect(await served(), "whole again").toBe(true);
  });

  it("takes a file's place from its hash alone, and only a WebP, whatever the manifest says", async () => {
    const m = await writePhotos(dir, { A: { image: "square", shows: "item" } });
    const url = "https://shop.invalid/square.webp";
    const entry = m.images[url] as Record<string, unknown>;
    const secret = join(scratch, "secret.txt");
    await writeFile(secret, "secret");
    const write = async (over: Record<string, unknown>) => {
      const images = { [url]: { ...entry, ...over } };
      await writeFile(join(dir, "manifest.json"), JSON.stringify({ ...m, images }));
      return new Photos(only(dir));
    };
    // Its own name for the file is not read.
    const renamed = await write({ file: "../../secret.txt" });
    expect((await renamed.read("forseti", "A"))?.bytes).toEqual(await fixtureImage("square"));
    for (const over of [
      { sha256: "../../secret" },
      { sha256: `${"0".repeat(60)}/../` },
      { sha256: String(entry.sha256).toUpperCase() },
      { type: "image/svg+xml" },
      { type: "text/html" },
      { bytes: 5 },
    ]) {
      const photos = await write(over);
      expect(await photos.read("forseti", "A"), JSON.stringify(over)).toBeUndefined();
    }
    // A file that is what its hash says, and no WebP.
    const svg = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg' onload='alert(1)'/>");
    const sha256 = createHash("sha256").update(svg).digest("hex");
    await writeFile(join(dir, "files", `${sha256}.webp`), svg);
    const photos = await write({ sha256, bytes: svg.length });
    expect(await photos.read("forseti", "A")).toBeUndefined();
  });

  it("sees photos fetched while it runs, and reads the manifest again only when it changes", async () => {
    const photos = new Photos(only(dir));
    expect((await photos.index("forseti")).size).toBe(0);
    await writePhotos(dir, { A: { image: "square", shows: "item" } });
    const first = await photos.index("forseti");
    expect([...first.keys()]).toEqual(["A"]);
    expect(await photos.index("forseti")).toBe(first);
    await writePhotos(dir, {
      A: { image: "wide", shows: "item" },
      B: { image: "tall", shows: "item" },
    });
    const later = new Date(Date.now() + 5000);
    await utimes(join(dir, "manifest.json"), later, later);
    const second = await photos.index("forseti");
    expect([...second.keys()]).toEqual(["A", "B"]);
    expect(second.get("A")?.v).not.toBe(first.get("A")?.v);
  });
});

// ---------------------------------------------------------------------------------------------

interface Raw {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: Buffer;
}

/** A request as written, so a path is not tidied up and any header can be sent. */
function ask(
  s: RunningServer,
  path: string,
  headers: Record<string, string> = { authorization: `Bearer ${s.token}` },
  method = "GET",
): Promise<Raw> {
  return new Promise((ok, fail) => {
    const req = request({ host: "127.0.0.1", port: s.port, path, method, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () =>
        ok({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }),
      );
    });
    req.on("error", fail);
    req.end();
  });
}

describe("GET /api/catalog/picture", () => {
  let s: RunningServer;
  let dir: string;
  let dist: string;
  const project = () => join(scratch, "project");
  beforeAll(async () => {
    dir = fresh();
    dist = fresh();
    await mkdir(dist);
    await writeFile(join(dist, "index.html"), "<!doctype html>");
    await writePhotos(dir, {
      "BF20-01": { image: "square", shows: "product" },
      "PF40-01": { image: "tall", shows: "item", options: { finish: "anodised" } },
    });
    const made = await capture(["new", project(), "--catalog", "forseti", "--currency", "BRL"]);
    expect(made.code, made.err).toBe(0);
    s = await startServer({
      dir: project(),
      distDir: dist,
      photoDir: only(dir),
      host: { watch: false },
    });
  });
  afterAll(() => s.close());

  const json = async <T>(path: string) => JSON.parse((await ask(s, path)).body.toString()) as T;
  const PATH = "/api/catalog/picture?id=";

  it("lists what an item's photo shows, in the list and on its card", async () => {
    const list = await json<{ items: ListedEntry[] }>("/api/catalog/items?q=BF20-01");
    const entry = list.items.find((e) => e.id === "forseti:BF20-01");
    expect(entry?.photo).toEqual({ v: expect.stringMatching(/^[0-9a-f]{16}$/), shows: "product" });
    const card = await json<ItemCard>("/api/catalog/item?id=forseti:PF40-01");
    expect(card.photo).toMatchObject({ shows: "item", options: { finish: "anodised" } });
    // Where they are kept and where they came from stay on the server.
    expect(JSON.stringify([list, card.photo])).not.toMatch(/shop\.invalid|\.webp|sha256/);
    const other = await json<ItemCard>("/api/catalog/item?id=forseti:BF40-01");
    expect(other.photo).toBeUndefined();
  });

  it("serves it as a WebP that nothing sniffs, cached by its version for this token alone", async () => {
    const card = await json<ItemCard>("/api/catalog/item?id=forseti:PF40-01");
    const r = await ask(s, `${PATH}forseti:PF40-01&v=${card.photo?.v}`);
    expect(r.status).toBe(200);
    expect(r.body.equals(await fixtureImage("tall"))).toBe(true);
    expect(r.headers).toMatchObject({
      "content-type": "image/webp",
      "content-length": String(r.body.length),
      "x-content-type-options": "nosniff",
      "cache-control": "private, max-age=31536000, immutable",
      vary: "Authorization",
      "cross-origin-resource-policy": "same-origin",
      "x-frame-options": "DENY",
    });
    expect(r.headers["content-security-policy"]).toMatch(/default-src 'self'/);
    expect(r.headers["access-control-allow-origin"]).toBeUndefined();
    // Asked for with no version, nothing may be kept; another version is not this photo.
    const plain = await ask(s, `${PATH}forseti:PF40-01`);
    expect([plain.status, plain.headers["cache-control"]]).toEqual([200, "no-store"]);
    expect((await ask(s, `${PATH}forseti:PF40-01&v=0000000000000000`)).status).toBe(404);
  });

  it("refuses a missing or wrong token, a foreign Host or Origin, and a cross-site request", async () => {
    const path = `${PATH}forseti:BF20-01`;
    const auth = { authorization: `Bearer ${s.token}` };
    const image = await fixtureImage("square");
    expect((await ask(s, path, auth)).status).toBe(200);
    expect((await ask(s, path, { ...auth, "sec-fetch-site": "same-origin" })).status).toBe(200);
    const refused: Record<string, Record<string, string>> = {
      "no token": {},
      "a wrong token": { authorization: "Bearer wrong" },
      "a token of the right length": { authorization: `Bearer ${"A".repeat(s.token.length)}` },
      "the token in a cookie": { cookie: `token=${s.token}; alukit.token=${s.token}` },
      "a foreign Origin": { ...auth, origin: "http://evil.example" },
      "a null Origin": { ...auth, origin: "null" },
      "another port's Origin": { ...auth, origin: `http://127.0.0.1:${s.port + 1}` },
      "a foreign Host": { ...auth, host: `rebind.test:${s.port}` },
      "a cross-site request": { ...auth, "sec-fetch-site": "cross-site" },
      "another port's page": { ...auth, "sec-fetch-site": "same-site" },
    };
    for (const [why, headers] of Object.entries(refused)) {
      const r = await ask(s, path, headers);
      expect(r.status, why).toBe(403);
      expect(r.body.includes(image), why).toBe(false);
    }
    // The token is read from the header alone, never from the address.
    for (const q of [`&t=${s.token}`, `&token=${s.token}`]) {
      expect((await ask(s, path + q, {})).status, q).toBe(403);
    }
    expect((await ask(s, path, auth, "POST")).status).toBe(415);
  });

  it("finds a photo by an item's id alone: no path, no other id, reaches a file", async () => {
    const ids = [
      "",
      "BF20-01",
      "forseti:",
      "forseti:NOPE",
      "forseti:bf20-01",
      "std:BF20-01",
      "project:BF20-01",
      "forseti:../../../manifest.json",
      "forseti:..%2F..%2Fmanifest.json",
      "../../../../etc/passwd",
      "/etc/passwd",
      "forseti:__proto__",
      "__proto__:constructor",
      "forseti:BF20-01%00.webp",
      "forseti:BF40-01",
    ];
    for (const id of ids) {
      const r = await ask(s, PATH + id);
      expect(r.status, id).toBe(404);
      expect(r.headers["content-type"], id).toMatch(/^application\/json/);
    }
    for (const path of [
      "/api/catalog/picture/../../manifest.json",
      "/api/catalog/picture/files/x.webp",
      "/api/catalog/pictures",
      "/api/catalog/picture%2F..%2F..%2Fmanifest.json",
    ]) {
      expect((await ask(s, path)).status, path).toBe(404);
    }
    expect((await ask(s, "/api/catalog/picture")).status).toBe(404);
  });

  it("answers 404 for a damaged file, and the list still has the item", async () => {
    const broken = fresh();
    const m = await writePhotos(broken, { "BF20-01": { image: "wide", shows: "item" } });
    const sha = m.images["https://shop.invalid/wide.webp"]?.sha256 as string;
    await writeFile(join(broken, "files", `${sha}.webp`), "not an image");
    const other = join(scratch, "project-2");
    expect((await capture(["new", other, "--catalog", "forseti", "--currency", "BRL"])).code).toBe(
      0,
    );
    const t = await startServer({
      dir: other,
      distDir: dist,
      photoDir: only(broken),
      host: { watch: false },
    });
    try {
      expect((await ask(t, `${PATH}forseti:BF20-01`)).status).toBe(404);
      const list = JSON.parse((await ask(t, "/api/catalog/items?q=BF20-01")).body.toString());
      expect(list.items[0].id).toBe("forseti:BF20-01");
    } finally {
      await t.close();
    }
  });

  it("gives the built-in catalog's photos to no other catalog that takes its id", async () => {
    // A project's own copy of the catalog, with its id and its items' ids.
    const own = join(scratch, "project-3");
    expect((await capture(["new", own, "--currency", "BRL"])).code).toBe(0);
    await cp(join(BUILTIN_DIR, "forseti"), join(own, "copy"), { recursive: true });
    const file = join(own, "alukit.json");
    const doc = JSON.parse(await readFile(file, "utf8"));
    await writeFile(file, JSON.stringify({ ...doc, catalogs: ["./copy"] }));
    const t = await startServer({
      dir: own,
      distDir: dist,
      photoDir: only(dir),
      host: { watch: false },
    });
    try {
      const list = JSON.parse((await ask(t, "/api/catalog/items?q=BF20-01")).body.toString());
      expect(list.items[0].id).toBe("forseti:BF20-01");
      expect(list.items[0].photo).toBeUndefined();
      expect((await ask(t, `${PATH}forseti:BF20-01`)).status).toBe(404);
    } finally {
      await t.close();
    }
  });
});
