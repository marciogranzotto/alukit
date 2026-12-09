import { describe, expect, it } from "vitest";
import type { ConnectorDrawing } from "#core/connector-shape.ts";
import type { Figure } from "../../mesh/figure.ts";
import { PhotoLoader } from "./photos.ts";
import { altText, caption, cardPicture, listPicture, listWord, type Pictured } from "./picture.ts";

/**
 * What an item is shown by, and what its label says (design §8; notes/catalog-pictures.md, "cp"):
 * a photo, else a drawing from its own data, else a drawing of its kind that says there is no
 * picture. A label never says more than is known.
 */

const box: Figure = {
  kind: "box",
  box: [
    [0, 0, 0],
    [10, 20, 30],
  ],
};
const turned: Figure = { kind: "turned", slabs: [{ form: "hex", across: 10, z: [0, 5] }] };
const section = {
  outline: [
    [0, 0],
    [20, 0],
    [20, 20],
  ] as [number, number][],
  holes: [],
  bbox: [
    [0, 0],
    [20, 20],
  ] as [[number, number], [number, number]],
};
const own = { v: "aaaa", shows: "item" } as const;
const shared = { v: "bbbb", shows: "product" } as const;
const item = (over: Partial<Pictured> = {}): Pictured => ({
  kind: "generic",
  name: "Thing",
  ...over,
});

describe("what an item is shown by", () => {
  it("is its photo, else its drawing, else a drawing of its kind", () => {
    const all = item({ photo: own, figure: box });
    expect(listPicture(all, false)).toEqual({ how: "photo", photo: own });
    // The photo did not load: the next thing known, not an empty box.
    expect(listPicture(all, true)).toEqual({ how: "drawing", figure: box });
    expect(listPicture(item({ photo: own }), true)).toEqual({ how: "none" });
    expect(listPicture(item({ figure: turned }), false)).toEqual({
      how: "drawing",
      figure: turned,
    });
    expect(listPicture(item(), false)).toEqual({ how: "none" });
  });

  it("is a bar's section in the list, where sections are compared, whatever its photo", () => {
    const bar = item({ kind: "bar", photo: own, section });
    expect(listPicture(bar, false)).toEqual({ how: "section" });
    // The card shows the photo, and the section beside it; without one, a piece of the bar.
    expect(cardPicture(bar, false)).toEqual({ how: "photo", photo: own });
    const drawn = cardPicture(bar, true);
    expect(drawn.how === "drawing" && drawn.figure.kind).toBe("bar");
    expect(listPicture(item({ kind: "bar" }), false)).toEqual({ how: "none" });
  });
});

describe("what its label says", () => {
  const words = (p: Pictured, failed = false) => {
    const pic = cardPicture(p, failed);
    return { caption: caption(p, pic), alt: altText(p, pic), list: listWord(p, pic) };
  };

  it("claims a photo for this item only when it is this item's alone", () => {
    const one = words(item({ photo: own }));
    expect(one.caption).toBe("Photo of this item. It may show more or less than you get.");
    expect(one.alt).toBe("Photo of Thing");
    expect(one.list).toBeUndefined();
    const many = words(item({ photo: shared }));
    expect(many.caption).toBe(
      "The shop's photo for this product. It may show another size, colour or version, and more or less than you get.",
    );
    expect(many.caption).not.toMatch(/this item/);
    expect(many.alt).toMatch(/product.*may show another size, colour or version/);
    expect(many.list).toBe("product photo");
  });

  it("names the options a photo shows when the others look different", () => {
    const photo = { ...own, options: { finish: "anodised" } };
    const w = words(item({ photo }));
    expect(w.caption).toBe(
      "Photo of this item, with finish anodised. It may show more or less than you get.",
    );
    expect(w.alt).toBe("Photo of Thing, with finish anodised");
  });

  it("never takes a photo for how many you get, or for what comes with it", () => {
    // Some show several of an item, or one of a pack; some show parts that neither its offers nor
    // the shop's page say are included (cp 20). Every photo says so, whoever's it is.
    const options = { finish: "anodised" };
    for (const photo of [own, shared, { ...own, options }, { ...shared, options }]) {
      const { caption: c } = words(item({ photo }));
      expect(c).toMatch(/more or less than you get\.$/);
      expect(c).not.toMatch(/includ|comes with|\bkit|pack/i);
    }
    // Only a photo can be taken for what you get.
    for (const p of [item({ figure: turned }), item({ figure: box }), item()])
      expect(words(p).caption).not.toMatch(/you get/);
  });

  it("says how exact each drawing is", () => {
    const of = (over: Partial<Pictured>) => words(item(over)).caption;
    expect(of({ figure: turned })).toMatch(
      /standard's sizes.*no threads, chamfers or socket depth/,
    );
    expect(of({ figure: box })).toMatch(/bounding box only.*real shape is not known/);
    const shape = { kind: "shape", shape: {} } as unknown as Figure;
    expect(of({ figure: shape })).toMatch(/as the 3D view/);
    const bar = (fidelity: string) => of({ kind: "bar", section, fidelity });
    expect(bar("exact")).toMatch(/exact section/);
    expect(bar("traced")).toMatch(/traced/);
    expect(bar("parametric")).toMatch(/from its sizes.*may differ/);
    expect(bar("box")).toMatch(/bounding box only/);
    // Every label of a drawing says that it is one, and never calls it a photo.
    for (const c of [of({ figure: turned }), of({ figure: box }), bar("exact"), bar("box")]) {
      expect(c).toMatch(/^Drawing/);
      expect(c).not.toMatch(/photo/i);
    }
    expect(words(item({ figure: box })).list).toBe("drawn as its box");
    expect(words(item({ figure: turned })).list).toBe("drawing");
  });

  /** A synthetic connector's drawing. Its words come from its level and estimates alone. */
  const drawn = (
    fidelity: ConnectorDrawing["fidelity"],
    shape: ConnectorDrawing["shape"],
    ...fields: string[]
  ): Figure => ({
    kind: "connector",
    drawing: {
      fidelity,
      shape,
      estimated: fields.map((field) => ({ field, value: 5 })),
      surface: { is: "steel", src: "default" },
    },
  });
  const pin = { kind: "pin", head_d: 21, head_h: 6.3, neck_d: 9 } as const;
  const corner = {
    kind: "angle",
    ring: [
      [0, 0],
      [40, 0],
      [40, 5],
      [6, 5],
      [6, 30],
      [0, 30],
    ],
    holes: [],
    y0: 0,
    y1: 20,
    drills: [],
  } satisfies ConnectorDrawing["shape"];

  const LEVELS: [string, Figure, ReturnType<typeof words>][] = [
    [
      "parametric",
      drawn("parametric", corner),
      {
        caption: "Drawing from the sizes its data gives: its real shape may have more detail.",
        alt: "Drawing of Thing from the sizes its data gives: its real shape may have more detail",
        list: "drawn from its sizes",
      },
    ],
    [
      "parametric, with sizes measured on a drawing",
      {
        kind: "connector",
        drawing: {
          fidelity: "parametric",
          shape: corner,
          estimated: [],
          surface: { is: "steel", src: "default" },
          measured: [
            { field: "shape/stand_mm", value: 6 },
            { field: "shape/chamfer/r_mm", value: 4 },
          ],
        },
      },
      {
        caption:
          "Drawing from the sizes its data gives, some of them measured on the vendor's drawing (standing leg thickness and chamfer blend radius): its real shape may have more detail.",
        alt: "Drawing of Thing from the sizes its data gives, some of them measured on the vendor's drawing (standing leg thickness and chamfer blend radius): its real shape may have more detail",
        list: "drawn from its sizes, some measured on a drawing",
      },
    ],
    [
      "estimated",
      drawn("estimated", corner, "shape/stand_mm"),
      {
        caption:
          "Drawing from its sizes, some of them estimated (standing leg thickness): its real shape may differ.",
        alt: "Drawing of Thing from its sizes, some of them estimated (standing leg thickness): its real shape may differ",
        list: "drawn with some sizes estimated",
      },
    ],
    [
      "partial",
      drawn("partial", pin),
      {
        caption: "Drawing of its head only: the rest of it is not drawn.",
        alt: "Drawing of the head only of Thing: the rest of it is not drawn",
        list: "only its head is drawn",
      },
    ],
    [
      "partial, with estimates",
      drawn("partial", { ...pin, dome_r: 14 }, "dims/k_mm", "dims/rf_mm"),
      {
        caption:
          "Drawing of its head only, some of its sizes estimated (head height and dome radius): the rest of it is not drawn.",
        alt: "Drawing of the head only of Thing, some of its sizes estimated (head height and dome radius): the rest of it is not drawn",
        list: "only its head is drawn, some sizes estimated",
      },
    ],
    [
      "box",
      drawn("box", {
        kind: "box",
        box: [
          [0, 0, 0],
          [10, 20, 30],
        ],
      }),
      // Main's own words for a box, whatever the item's kind.
      {
        caption: "Drawing of its bounding box only: its real shape is not known.",
        alt: "Drawing of the bounding box of Thing",
        list: "drawn as its box",
      },
    ],
  ];
  it.each(LEVELS)("says how much of a connector's drawing is known: %s", (_, figure, want) => {
    const connector = item({ kind: "connector", figure });
    expect(words(connector)).toEqual(want);
    // Each is a drawing, and none is called exact, or a photo.
    expect(want.caption).toMatch(/^Drawing/);
    expect(want.alt).toMatch(/^Drawing of .*Thing/);
    for (const text of Object.values(want)) expect(text).not.toMatch(/exact|photo/i);
    // A photo comes first, in the list and on the card, with its own words.
    const photographed = { ...connector, photo: own };
    for (const show of [listPicture, cardPicture]) {
      expect(show(photographed, false)).toEqual({ how: "photo", photo: own });
      expect(show(photographed, true)).toEqual({ how: "drawing", figure });
    }
    expect(words(photographed)).toEqual(words(item({ photo: own })));
  });

  it("gives each level of a connector's drawing words of its own", () => {
    for (const say of ["caption", "alt", "list"] as const) {
      const said = LEVELS.map(([, figure]) => words(item({ figure }))[say]);
      expect(new Set(said).size, say).toBe(LEVELS.length);
    }
  });

  it("names every estimated size a connector is drawn from, and none that isn't drawn", () => {
    const said = (figure: Figure) => words(item({ figure })).caption;
    const strut = ["shape/strut/base_at_mm", "shape/strut/stand_at_mm", "shape/strut/t_mm"];
    const all = ["shape/base_mm", "shape/stand_mm", "shape/tip_r_mm", ...strut];
    expect(said(drawn("estimated", corner, ...all))).toContain(
      "(base leg thickness, standing leg thickness, tip radius, strut position on the base leg, strut position on the standing leg and strut thickness)",
    );
    const chamfer = ["shape/chamfer/base_at_mm", "shape/chamfer/stand_at_mm", "shape/chamfer/r_mm"];
    expect(said(drawn("estimated", corner, "shape/stand_mm", ...chamfer))).toContain(
      "(standing leg thickness, chamfer position on the base leg, chamfer position on the standing leg and chamfer blend radius)",
    );
    for (const size of ["dims/dw_mm", "dims/dk_mm"]) {
      expect(said(drawn("partial", pin, size))).toContain("(head diameter)");
    }
    // A pin's neck isn't drawn, so nothing in the picture is estimated.
    expect(said(drawn("partial", pin, "dims/d_mm"))).toBe(said(drawn("partial", pin)));
    // A size without a name is called by its field, so that no estimate is left out.
    expect(said(drawn("estimated", corner, "shape/new_mm"))).toContain("(shape/new_mm)");
  });

  it("says there is no picture when there is none", () => {
    expect(words(item())).toEqual({
      caption: "No picture.",
      alt: "No picture of Thing",
      list: "no picture",
    });
  });

  it("says nothing more of a bar's section in the list, which names its exactness already", () => {
    const bar = item({ kind: "bar", section, fidelity: "exact" });
    expect(listWord(bar, listPicture(bar, false))).toBeUndefined();
  });
});

describe("PhotoLoader: fetching the photos in view", () => {
  /** A fetch that answers when told to, and keeps what was asked. */
  function slow() {
    const asked: string[] = [];
    const answers = new Map<string, { ok: (b: Blob) => void; fail: (e: Error) => void }>();
    const get = (path: string) => {
      asked.push(path);
      return new Promise<Blob>((ok, fail) => answers.set(path, { ok, fail }));
    };
    const answer = async (path: string) => {
      answers.get(path)?.ok(new Blob([path], { type: "image/webp" }));
      await new Promise((r) => setTimeout(r, 0));
    };
    const fail = async (path: string) => {
      answers.get(path)?.fail(new Error("404"));
      await new Promise((r) => setTimeout(r, 0));
    };
    let n = 0;
    return { asked, answer, fail, loader: new PhotoLoader(get, () => `blob:${n++}`, 2) };
  }
  const path = (id: string, v: string) =>
    `/api/catalog/picture?id=${encodeURIComponent(id)}&v=${v}`;

  it("asks for each photo once, by its version, however many items have it", async () => {
    const s = slow();
    const a = s.loader.load("f:A", "v1");
    const b = s.loader.load("f:B", "v1");
    expect(s.asked).toEqual([path("f:A", "v1")]);
    await s.answer(path("f:A", "v1"));
    expect([await a.url, await b.url]).toEqual(["blob:0", "blob:0"]);
    // Shown again, at once and without asking: no empty box on the way.
    expect(s.loader.ready("v1")).toBe("blob:0");
    expect(await s.loader.load("f:C", "v1").url).toBe("blob:0");
    expect(s.asked).toHaveLength(1);
  });

  it("keeps the token out of the address: it names the item and the version alone", () => {
    const s = slow();
    s.loader.load("forseti:PF 40/01&x", "v1");
    expect(s.asked).toEqual(["/api/catalog/picture?id=forseti%3APF%2040%2F01%26x&v=v1"]);
  });

  it("fetches a few at a time, in the order asked, and none that is no longer wanted", async () => {
    const s = slow();
    const [, , c, , e] = ["v1", "v2", "v3", "v4", "v5"].map((v) => s.loader.load("f:X", v));
    const kept = s.loader.load("f:Y", "v5");
    expect(s.asked).toHaveLength(2);
    c?.drop(); // scrolled away before its turn
    e?.drop(); // wanted by another row still
    await s.answer(path("f:X", "v1"));
    await s.answer(path("f:X", "v2"));
    expect(s.asked.map((p) => p.slice(-2))).toEqual(["v1", "v2", "v4", "v5"]);
    await s.answer(path("f:X", "v4"));
    await s.answer(path("f:X", "v5"));
    expect(await kept.url).toMatch(/^blob:/);
    // One already being fetched is kept for when it is shown again.
    const last = s.loader.load("f:X", "v6");
    last.drop();
    await s.answer(path("f:X", "v6"));
    expect(s.loader.ready("v6")).toMatch(/^blob:/);
  });

  it("says that a photo failed, goes on with the rest, and asks again when it is next shown", async () => {
    const s = slow();
    const bad = s.loader.load("f:A", "v1");
    const after = [s.loader.load("f:B", "v2"), s.loader.load("f:C", "v3")];
    const failed = expect(bad.url).rejects.toThrow("404");
    await s.fail(path("f:A", "v1"));
    await failed;
    await s.answer(path("f:B", "v2"));
    await s.answer(path("f:C", "v3"));
    expect(await Promise.all(after.map((x) => x.url))).toHaveLength(2);
    expect(s.loader.ready("v1")).toBeUndefined();
    s.loader.load("f:A", "v1");
    expect(s.asked.filter((p) => p.endsWith("v1"))).toHaveLength(2);
  });
});
