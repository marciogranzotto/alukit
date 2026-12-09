import { readFileSync } from "node:fs";
import { cp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ProblemsAnswer } from "#core/problems/types.ts";
import { mergePatch, readJson, scratchFixtures } from "#core/testing.ts";
import type { ConnectorChoiceJson, ConnectorJson, ConnectorSideJson } from "../../mesh/model.ts";
import { cornersOf } from "../corners.ts";
import type { Model } from "../model.ts";
import { fromCheck } from "../problems/source.ts";
import { viewOf } from "../testing.ts";
import {
  badgesOf,
  barWords,
  choiceWords,
  connectorShapeWords,
  connectorStatus,
  estimateWords,
  hoverNames,
  hoverWords,
  legendItems,
  ownSideWords,
  placesAt,
  placeWords,
  reachWords,
  sideWords,
  statusWhy,
  togetherWords,
} from "./words.ts";

/** What the viewport says and badges, on the cart, with S0's hand-made problems of the cart. */

let root: string;
let cart: Model;
beforeAll(async () => {
  root = await scratchFixtures();
  cart = await viewOf(join(root, "cart"));
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

const PROBLEMS = JSON.parse(
  readFileSync(new URL("../../../tests/fixtures/ux/problems-cart.json", import.meta.url), "utf8"),
) as ProblemsAnswer;

describe("the viewport's words", () => {
  it("names a hovered bar by id, label, item and cut; a part; a connection; a corner", () => {
    const b2 = cart.derived.bars.b2;
    expect(hoverWords(cart, "b2", [])).toEqual([`b2  TS40  ${b2?.cut_mm.toFixed(2)} mm`]);
    expect(hoverWords(cart, "p6", [])[0]).toMatch(/^p6 /);
    expect(hoverWords(cart, "c23", [])).toEqual(["c23  ⊕ face"]);
    const corners = cornersOf(cart);
    expect(hoverWords(cart, "corner:0,0,900", corners)).toEqual([
      "Corner (0, 0, 900)",
      "⊥ c1 butt",
      "b5 runs through",
      "joined",
    ]);
  });

  it("labels a selected bar with its cut, said as the cut, and its ends, square or angled", () => {
    expect(barWords(cart, "b9")).toBe(
      `cut ${cart.derived.bars.b9?.cut_mm.toFixed(2)} mm  square · square`,
    );
    // The corner diagonals b27 to b30 are cut at 45° at both ends; b32 at one.
    expect(barWords(cart, "b27")).toBe("cut 153.14 mm  45.00° · 45.00°");
    expect(barWords(cart, "b32")).toBe("cut 291.53 mm  square · 45.00°");
    expect(barWords(cart, "c1")).toBeUndefined();
  });

  it("lists the BOM's items once each, in its order, for the legend", () => {
    const items = legendItems(cart).map((x) => x.item);
    expect(items).toEqual([...new Set(cart.bom.groups.flatMap((g) => g.lines.map((l) => l.item)))]);
    expect(items).toContain("test:TS40");
  });
});

describe("a connector's words (bc)", () => {
  type Placed = Extract<ConnectorJson, { status: "placed" }>;
  type Assumed = Extract<ConnectorJson, { status: "assumed" }>;
  type Unplaced = Extract<ConnectorJson, { status: "unplaced" }>;
  const at = (face: ConnectorSideJson["face"], across_mm = 0): ConnectorSideJson => ({
    face,
    across_mm,
  });
  const base = { id: "c1.k1", connection: "c1", item: "t:B38", end: "b2.a" } as const;
  const pose: Placed["pose"] = {
    origin: [0, 0, 0],
    x: [1, 0, 0],
    y: [0, 1, 0],
    z: [0, 0, 1],
  };
  const placed = (more: Partial<Placed> = {}): Placed => ({
    ...base,
    fidelity: "box",
    status: "placed",
    by: "fit",
    pose,
    side: at("+x"),
    ...more,
  });
  const assumed = (why: Assumed["why"], choices: ConnectorChoiceJson[]): Assumed => ({
    ...base,
    fidelity: "box",
    status: "assumed",
    why,
    pose,
    side: choices[0] as ConnectorSideJson,
    choices,
  });
  const unplaced = (reason: Unplaced["reason"], text: string): Unplaced => ({
    ...base,
    fidelity: "box",
    status: "unplaced",
    reason,
    text,
  });
  const estimate = { field: "shape/stand_mm", value: 7.8, low: 7.5, high: 8.1, note: "measured" };
  /** The cart with these records: b2's +x faces world +Y, b3's axes none of the world's. */
  const withRecords = (connectors: ConnectorJson[], estimated = [estimate]): Model => {
    const { b2, b3 } = cart.derived.bars;
    if (!b2 || !b3) throw new Error("the cart has no b2 or b3");
    const s = Math.SQRT1_2;
    return {
      ...cart,
      derived: {
        ...cart.derived,
        connectors,
        bars: {
          ...cart.derived.bars,
          b2: { ...b2, frame: { x: [0, 1, 0], y: [-1, 0, 0], z: [0, 0, 1] } },
          b3: { ...b3, frame: { x: [s, s, 0], y: [-s, s, 0], z: [0, 0, 1] } },
        },
      },
      display: {
        ...cart.display,
        connectors: {
          "t:B38": {
            fidelity: "estimated",
            shape: { kind: "box", box: [pose.x, pose.x] },
            estimated,
            surface: { is: "steel", src: "default" },
          },
        },
      },
    };
  };
  /** A record's status and what its box reaches, said on the cart with no records. */
  const status = (r: ConnectorJson, ask?: string, shared = false) =>
    connectorStatus(withRecords([]), r, ask, shared);
  const reach = (r: ConnectorJson, places = false) => reachWords(withRecords([]), r, places);

  // The designer review's finding 8: the world direction first, the bar's own face after it, and
  // an offset by the world direction it goes. b2's +x looks along world +Y, and its +y along -X.
  it("says a place by its world direction first, and how far across where it must", () => {
    const m = withRecords([]);
    expect(placeWords(m, "b2.a", at("+x"), [at("+x"), at("-x")])).toBe("world +Y face of b2 (+x)");
    expect(placeWords(m, "b2.a", at("-x"), [])).toBe("world −Y face of b2 (−x)");
    expect(placeWords(m, "b2.b", at("+y"), [])).toBe("world −X face of b2 (+y)");
    // Across a ±x face is along the bar's y (design §4.3's u): -20 goes toward its -y, world +X.
    const two = [at("+x", -20), at("+x", 20), at("-x")];
    expect(two.map((p) => placeWords(m, "b2.a", p, two))).toEqual([
      "world +Y face of b2 (+x), 20 mm toward +X",
      "world +Y face of b2 (+x), 20 mm toward −X",
      "world −Y face of b2 (−x)",
    ]);
    // A face that looks along no world axis is named on its bar, as every face is.
    expect(placeWords(m, "b3.a", at("+x"), [])).toBe("+x face of b3");
    expect(placeWords(m, "b99.a", at("+x"), [])).toBe("+x face of b99");
  });

  it("says a side by its world direction, then its face, and its offset's world direction", () => {
    const m = withRecords([]);
    expect(sideWords(m, "b2.a", "+x")).toBe("world +Y face of b2 (+x)");
    // Across a ±y face is along the bar's x: +20 goes toward its +x, world +Y.
    expect(sideWords(m, "b2.b", "-y", 20)).toBe("world +X face of b2 (−y), 20 mm toward +Y");
    expect(sideWords(m, "b2.a", "-x", 0)).toBe("world −Y face of b2 (−x), at its middle");
    expect(sideWords(m, "b3.a", "+x")).toBe("+x face of b3");
    // b3's y looks along no world axis either, so its offset goes toward its own -y.
    expect(sideWords(m, "b3.a", "+x", -20)).toBe("+x face of b3, 20 mm toward its −y");
    expect(sideWords(m, "b99.a", "-y")).toBe("−y face of b99");
    // A side written by hand that is no face is said as written.
    expect(sideWords(m, "b2.a", "up")).toBe("up");
    expect(sideWords(m, "b2.a", "up", -20)).toBe("up, -20 mm across");
  });

  // A closed list takes the option that starts with what is typed, and an option never wraps: so
  // the side's list starts each option with its world direction's sign, as a keyboard types it.
  // Where places share a face, the face doesn't tell them apart, and a closed list too narrow for
  // the rest showed the same words for each: how far across comes first there (the designer's
  // re-check, 4c).
  it("says a side in the side's list by its world direction's sign first, as typed", () => {
    const m = withRecords([]);
    expect(sideWords(m, "b2.a", "+x", undefined, true)).toBe("+Y face of b2 (+x)");
    expect(sideWords(m, "b2.a", "-x", -20, true)).toBe("20 mm toward +X on the -Y face of b2 (-x)");
    expect(sideWords(m, "b2.a", "-x", 0, true)).toBe("the middle of the -Y face of b2 (-x)");
    expect(sideWords(m, "b3.a", "-x", -20, true)).toBe("20 mm toward its -y on the -x face of b3");
    const places = [at("+x"), at("-x", 20), at("-x", -20)];
    expect(places.map((p) => choiceWords(m, "b2.a", p, places, true))).toEqual([
      "+Y face of b2 (+x)",
      "20 mm toward -X on the -Y face of b2 (-x)",
      "20 mm toward +X on the -Y face of b2 (-x)",
    ]);
    expect(ownSideWords(m, assumed("sides", [at("-x"), at("+x")]), true)).toBe(
      "-Y face of b2 (-x)",
    );
  });

  it("writes a face's minus as the minus sign, which no line breaks after", () => {
    const m = withRecords([]);
    for (const [end, face, across] of [
      ["b2.a", "-x", -20],
      ["b2.b", "-y", 20],
      ["b3.a", "-x", -20],
      ["b99.a", "-y", undefined],
    ] as const) {
      expect(sideWords(m, end, face, across)).not.toMatch(/-[a-zA-Z]/);
    }
    expect(status(assumed("sides", [at("+x"), at("-x")]))).toBe("side assumed: +Y or −Y fits");
  });

  // The designer's re-check, 4c: "+x (-20 mm across) or +x (20 mm across) fits" was in the bar's
  // words, and with a hyphen, beside "world +Y face of b2 (+x), 20 mm toward −X".
  it("lists places in a sentence by their world directions, and with the minus sign", () => {
    const two = [at("+x", -20), at("+x", 20), at("-x")];
    const words = status(assumed("sides", two), "here");
    expect(words).toBe(
      "side assumed: +Y (20 mm toward +X), +Y (20 mm toward −X) or −Y fits; choose it here",
    );
    expect(words).not.toMatch(/-/);
    expect(status(assumed("sides", [at("+x", -40), at("+x"), at("+x", 40), at("-x")]))).toBe(
      "side assumed: 4 places on +Y or −Y fit",
    );
    // A face along no world axis is the bar's own, as its side is named.
    const b3 = { ...assumed("sides", [at("+x", -20), at("+x", 20)]), end: "b3.a" };
    expect(status(b3)).toBe(
      "side assumed: +x (20 mm toward its −y) or +x (20 mm toward its +y) fits",
    );
    // Its own side is its first place, -x, whose box reaches nothing.
    const apart = { ...assumed("sides", [at("-x"), reaching(at("+x", -20), "b4")]), reaches: [] };
    expect(reach(apart, true)).toBe(
      "its box reaches b4 at +Y, nothing at −Y; its real shape may clear it",
    );
  });

  it("says how far across a choice is when its face has places that aren't listed", () => {
    const m = withRecords([]);
    const several = (across_mm: number) => ({
      face: "+x" as const,
      across_mm,
      several: true as const,
    });
    expect(placeWords(m, "b2.a", several(20), [])).toBe(
      "world +Y face of b2 (+x), 20 mm toward −X",
    );
    expect(placeWords(m, "b2.a", several(0), [])).toBe("world +Y face of b2 (+x), at its middle");
    expect(status(assumed("conflict", [several(20)]))).toBe(
      "side assumed: +Y (20 mm toward −X) is the only side left, but the connectors near it don't all fit",
    );
    expect(status(assumed("sides", [several(0), at("-x")]))).toBe(
      "side assumed: +Y (at its middle) or −Y fits",
    );
  });

  it("gathers an end's places from its own brackets' records, each once, in one order", () => {
    const records = [
      { ...assumed("sides", [at("-x"), at("+x", 20)]), id: "c1.k1" },
      { ...placed({ by: "chosen", choices: [at("+x", 20), at("+x", -20)] }), id: "c1.k2" },
      { ...placed({ side: at("+y") }), id: "c1.k3" },
      // Another end, another connection, and one a fastener set holds.
      { ...placed({ side: at("-y") }), id: "c1.k4", end: "b2.b" },
      { ...placed({ side: at("-y") }), id: "c2.k1", connection: "c2" },
      { ...placed({ side: at("-y") }), id: "c1.k5", at_mm: [0, 0] as [number, number] },
      { ...unplaced("no-side", "none"), id: "c1.k6" },
    ];
    for (const list of [records, [...records].reverse()]) {
      expect(placesAt(withRecords(list), "c1", "b2.a")).toEqual([
        at("+x", -20),
        at("+x", 0),
        at("+x", 20),
        at("-x"),
        at("+y"),
      ]);
    }
    expect(placesAt(withRecords([]), "c1", "b2.a")).toEqual([]);
  });

  const cases: [string, ConnectorJson, string][] = [
    ["placed, the only place", placed(), "placed"],
    ["chosen", placed({ by: "chosen", choices: [at("+x")] }), "placed, side chosen"],
    ["a pin at its seat", placed({ by: "seat", side: undefined }), "placed at its seat"],
    [
      "two sides fit",
      assumed("sides", [at("+x"), at("-x")]),
      "side assumed: +Y or −Y fits; choose it here",
    ],
    [
      "three places fit, two on a face",
      assumed("sides", [at("+x", -20), at("+x", 20), at("-x")]),
      "side assumed: +Y (20 mm toward +X), +Y (20 mm toward −X) or −Y fits; choose it here",
    ],
    [
      "more places than a sentence can list",
      assumed("sides", [at("+x", -40), at("+x"), at("+x", 40), at("-x")]),
      "side assumed: 4 places on +Y or −Y fit; choose it here",
    ],
    ["one side listed", assumed("sides", [at("+x")]), "side assumed: +Y; confirm it here"],
    [
      "one side that may not clear",
      assumed("clearance", [at("+x")]),
      "side assumed: +Y is the only side left, but it may not clear what's near it; confirm it here",
    ],
    [
      "sides that may not clear",
      assumed("clearance", [at("+x"), at("-x")]),
      "side assumed: it may not clear what's near it; its choices are +Y and −Y; choose it here",
    ],
    [
      "one side in a conflict",
      assumed("conflict", [at("+x")]),
      "side assumed: +Y is the only side left, but the connectors near it don't all fit; confirm it here",
    ],
    [
      "sides in a conflict",
      assumed("conflict", [at("+x"), at("-x")]),
      "side assumed: the connectors near it don't all fit; its choices are +Y and −Y; choose it here",
    ],
    [
      "many places in a conflict",
      assumed("conflict", [at("+x", -40), at("+x"), at("+x", 40), at("-x")]),
      "side assumed: the connectors near it don't all fit; its choices are 4 places on +Y and −Y; choose it here",
    ],
    [
      "not placed, in derive's own words",
      unplaced("clash", "it meets c7.k1 <b>and</b> c9.k1"),
      "not placed: it meets c7.k1 <b>and</b> c9.k1",
    ],
  ];
  it.each(cases)("says its status: %s", (_, r, words) => {
    expect(status(r, "here")).toBe(words);
    // With nothing to change it by (a copy), it asks for nothing.
    expect(status(r)).toBe(words.replace(/; (choose|confirm) it here$/, ""));
  });

  it("never says other sides fit, or asks to choose among one, where there is only one", () => {
    for (const why of ["sides", "clearance", "conflict"] as const) {
      const words = status(assumed(why, [at("+x")]), "here");
      expect(words).toMatch(/^side assumed: \+Y/);
      expect(words).not.toMatch(/\bor\b|fits|choose/);
    }
    for (const why of ["clearance", "conflict"] as const) {
      const r = assumed(why, [at("+x"), at("-x")]);
      expect(status(r, "here")).not.toMatch(/ fits/);
    }
  });

  it("says what it can of one with no place listed, and neither makes one up nor asks", () => {
    // Made up: derive always lists an assumed record's own side.
    const none = (why: Assumed["why"]) => ({ ...assumed(why, [at("+x")]), choices: [] });
    const missing = "no places are listed for it";
    const words: Record<Assumed["why"], string> = {
      sides: `side assumed: ${missing}`,
      clearance: `side assumed: it may not clear what's near it; ${missing}`,
      conflict: `side assumed: the connectors near it don't all fit; ${missing}`,
    };
    for (const [why, want] of Object.entries(words)) {
      expect(status(none(why as Assumed["why"]), "here"), why).toBe(want);
      expect(status(none(why as Assumed["why"]), "here", true), why).toBe(want);
    }
  });

  it("doesn't say that places fit beside the end's other brackets", () => {
    const shared = (places: ConnectorSideJson[]) => status(assumed("sides", places), "here", true);
    expect(shared([at("+x"), at("-x")])).toBe(
      "side assumed: its choices are +Y and −Y; choose it here",
    );
    expect(shared([at("+x")])).toBe("side assumed: +Y; confirm it here");
  });

  // One place, as many as a sentence lists, and more than that, for every reason.
  const ONE = [at("+x")];
  const THREE = [at("+x", -20), at("+x", 20), at("-x")];
  const FOUR = [at("+x", -40), at("+x"), at("+x", 40), at("-x")];
  const three = "+Y (20 mm toward +X), +Y (20 mm toward −X)";
  const clear = "it may not clear what's near it";
  const near = "the connectors near it don't all fit";
  const whys: Record<Assumed["why"], [places: ConnectorSideJson[], words: string][]> = {
    sides: [
      [ONE, "+Y; confirm it here"],
      [THREE, `${three} or −Y fits; choose it here`],
      [FOUR, "4 places on +Y or −Y fit; choose it here"],
    ],
    clearance: [
      [ONE, `+Y is the only side left, but ${clear}; confirm it here`],
      [THREE, `${clear}; its choices are ${three} and −Y; choose it here`],
      [FOUR, `${clear}; its choices are 4 places on +Y and −Y; choose it here`],
    ],
    conflict: [
      [ONE, `+Y is the only side left, but ${near}; confirm it here`],
      [THREE, `${near}; its choices are ${three} and −Y; choose it here`],
      [FOUR, `${near}; its choices are 4 places on +Y and −Y; choose it here`],
    ],
  };
  it.each(
    Object.entries(whys).flatMap(([why, all]) =>
      all.map(([places, words]) => [why as Assumed["why"], places.length, places, words] as const),
    ),
  )(
    "never makes an assumed place look certain, however short its list: %s, %i",
    (why, _, places, words) => {
      const said = status(assumed(why, places), "here");
      expect(said).toBe(`side assumed: ${words}`);
      expect(status(assumed(why, places))).toMatch(/^side assumed: /);
      expect(said).not.toMatch(/placed|chosen/);
      // Only `sides` says that its places fit; a conflict says only that not all can.
      if (why !== "sides") expect(said.replace(near, "")).not.toMatch(/\bfits?\b/);
    },
  );

  it("says every reason a connector has no place in derive's words, as written", () => {
    const reasons: Record<Unplaced["reason"], true> = {
      "no-rule": true,
      unresolved: true,
      body: true,
      "end-face": true,
      fit: true,
      lifted: true,
      angled: true,
      turned: true,
      "no-side": true,
      clash: true,
      counted: true,
      "no-seat": true,
    };
    for (const reason of Object.keys(reasons) as Unplaced["reason"][]) {
      const r = unplaced(reason, `because of ${reason}`);
      expect(status(r, "here")).toBe(`not placed: because of ${reason}`);
    }
  });

  it("says how much of its shape is sourced, and that the rest isn't known", () => {
    const m = withRecords([], []);
    const words = (fidelity: ConnectorJson["fidelity"], neck_mm?: number) =>
      connectorShapeWords(m, placed({ fidelity, ...(neck_mm === undefined ? {} : { neck_mm }) }));
    expect(words("parametric")).toBe("its shape is sourced");
    expect(words("estimated")).toBe("some of its sizes are estimated");
    expect(words("partial", 3.79)).toBe("head and 3.79 mm of its neck; the rest isn't sourced");
    expect(words("partial", 12)).toBe("head and 12 mm of its neck; the rest isn't sourced");
    expect(words("partial")).toBe("its head alone; the rest isn't sourced");
    expect(words("partial", 0)).toBe("its head alone; the rest isn't sourced");
    expect(words("box")).toBe("box only, its shape isn't sourced");
    expect(words("none")).toBe("not drawn, its shape isn't sourced");
    const est = withRecords([]);
    const r = placed({ fidelity: "estimated" });
    expect(connectorShapeWords(est, r, "details in the inspector")).toBe(
      "some of its sizes are estimated; details in the inspector",
    );
    // A pin's head can be estimated too, beside its neck.
    expect(connectorShapeWords(est, placed({ fidelity: "partial", neck_mm: 3.79 }))).toBe(
      "head and 3.79 mm of its neck; the rest isn't sourced; some of its sizes are estimated",
    );
    // A sourced shape with sizes measured on the vendor's drawing still says where they came from.
    const drawing = est.display.connectors["t:B38"];
    if (!drawing) throw new Error("no drawing");
    const measured: Model = {
      ...est,
      display: {
        ...est.display,
        connectors: {
          "t:B38": { ...drawing, fidelity: "parametric", estimated: [], measured: [estimate] },
        },
      },
    };
    const sourced = placed({ fidelity: "parametric" });
    expect(connectorShapeWords(measured, sourced)).toBe(
      "its shape is sourced, some of its sizes measured on the vendor's drawing",
    );
    expect(connectorShapeWords(measured, sourced, "details in the inspector")).toBe(
      "its shape is sourced, some of its sizes measured on the vendor's drawing; details in the inspector",
    );
  });

  it("says what its box reaches, and that the shape itself may clear it", () => {
    expect(reach(placed())).toBeUndefined();
    expect(reach(placed({ reaches: [] }))).toBeUndefined();
    expect(reach(placed({ reaches: ["b7"] }))).toBe(
      "its box reaches b7; its real shape may clear it",
    );
    expect(reach(placed({ reaches: ["b7", "c5.k1"] }))).toBe(
      "its box reaches b7 and c5.k1; its real shape may clear them",
    );
    expect(reach(unplaced("clash", "it meets c7.k1"))).toBeUndefined();
  });

  // The designer's re-check: "check the drawing" could mean the catalog's drawing. The view draws
  // a sourced shape (a corner's, the only kind) where it stands, legs and all.
  it("says to check a sourced shape's legs in the view, where it is drawn as it is", () => {
    expect(reach(placed({ fidelity: "parametric", reaches: ["b4"] }))).toBe(
      "its box reaches b4; its drawn shape is exact, so check its legs against b4 in the view",
    );
    expect(reach(placed({ fidelity: "parametric", reaches: ["b4", "c2.k1"] }))).toBe(
      "its box reaches b4 and c2.k1; its drawn shape is exact, so check its legs against b4 and c2.k1 in the view",
    );
    for (const fidelity of ["estimated", "partial", "box"] as const) {
      expect(reach(placed({ fidelity, reaches: ["b4"] })), fidelity).toBe(
        "its box reaches b4; its real shape may clear it",
      );
    }
  });

  // The designer's re-check: the inspector's line said "its box reaches b4" under Places, at its
  // own place, and again beside its shape.
  it("says what its box reaches once, where its own place has said it", () => {
    const m = withRecords([]);
    const sourced = placed({ fidelity: "parametric", reaches: ["b4"] });
    expect(reachWords(m, sourced, false, ["b4"])).toBe(
      "its drawn shape is exact, so check its legs against b4 in the view",
    );
    expect(reachWords(m, placed({ reaches: ["b4"] }), false, ["b4"])).toBe(
      "its real shape may clear b4",
    );
    // What its place didn't say, as another bracket isn't a member, is said as before.
    expect(reachWords(m, placed({ reaches: ["b4", "c2.k1"] }), false, ["b4"])).toBe(
      "its box also reaches c2.k1; its real shape may clear b4 and c2.k1",
    );
    expect(reachWords(m, placed({ reaches: ["c2.k1"] }), false, ["b4"])).toBe(
      "its box reaches c2.k1; its real shape may clear it",
    );
  });

  /** A listed place, and the members its box would reach there. */
  const reaching = (place: ConnectorSideJson, ...reaches: string[]): ConnectorChoiceJson => ({
    ...place,
    ...(reaches.length > 0 ? { reaches } : {}),
  });

  // The designer review's finding 2: "+x or -x fits" beside "its box reaches b4", and nothing of
  // what -x's box reaches.
  it("never says that places fit where a box reaches something, and says what each one reaches", () => {
    const choose = "side assumed: its choices are +Y and −Y; choose it here";
    const both = {
      ...assumed("sides", [reaching(at("+x"), "b4"), reaching(at("-x"), "b5")]),
      reaches: ["b4"],
    };
    expect(status(both, "here")).toBe(choose);
    expect(reach(both, true)).toBe(
      "its box reaches b4 at +Y and b5 at −Y; its real shape may clear them",
    );
    // Said for itself alone, as the inspector's line says it beside each place.
    expect(reach(both)).toBe("its box reaches b4; its real shape may clear it");
    // Only another place's box reaches something, and still no place fits.
    const other = assumed("sides", [reaching(at("+x")), reaching(at("-x"), "b5")]);
    expect(status(other, "here")).toBe(choose);
    expect(reach(other, true)).toBe(
      "its box reaches b5 at −Y, nothing at +Y; its real shape may clear it",
    );
    expect(reach(other)).toBeUndefined();
    // At its own place, what its box reaches now, another bracket too; elsewhere, the members.
    const bracket = {
      ...assumed("sides", [reaching(at("+x")), reaching(at("-x"))]),
      reaches: ["c2.k1"],
    };
    expect(status(bracket, "here")).toBe(choose);
    expect(reach(bracket, true)).toBe(
      "its box reaches c2.k1 at +Y, nothing at −Y; its real shape may clear it",
    );
    // More places than a sentence lists: those whose boxes reach something, then how many don't.
    const many = assumed("sides", [
      reaching(at("+x", -40), "b4", "b6"),
      reaching(at("+x")),
      reaching(at("+x", 40)),
      reaching(at("-x"), "b5"),
    ]);
    expect(status(many, "here")).toBe(
      "side assumed: its choices are 4 places on +Y and −Y; choose it here",
    );
    expect(reach({ ...many, reaches: ["b4", "b6"] }, true)).toBe(
      "its box reaches b4 and b6 at +Y (40 mm toward +X) and b5 at −Y, nothing at the other 2; its real shape may clear them",
    );
    // Where no box reaches anything, places fit, and nothing is said of them.
    const clear = assumed("sides", [reaching(at("+x")), reaching(at("-x"))]);
    expect(status(clear, "here")).toBe("side assumed: +Y or −Y fits; choose it here");
    expect(reach(clear, true)).toBeUndefined();
    // A sourced shape is drawn at its own place alone, so its legs are checked there; at another,
    // its shape may clear what its box would reach, as any other shape's.
    expect(reach({ ...both, fidelity: "parametric" }, true)).toBe(
      "its box reaches b4 at +Y and b5 at −Y; its drawn shape is exact, so check its legs against b4 in the view",
    );
    expect(reach({ ...other, fidelity: "parametric" }, true)).toBe(
      "its box reaches b5 at −Y, nothing at +Y; its real shape may clear it",
    );
  });

  // The designer's re-check: the hover label keeps clear of what its words name, near the joint.
  it("names its end's bar and what its box reaches, at its place or another, once each", () => {
    const r = {
      ...assumed("sides", [reaching(at("+x"), "b4"), reaching(at("-x"), "b5", "b4")]),
      reaches: ["b4", "c2.k1"],
    };
    expect(hoverNames(r)).toEqual(["b2", "b4", "c2.k1", "b5"]);
    expect(hoverNames(placed())).toEqual(["b2"]);
    expect(hoverNames(unplaced("clash", "it meets c7.k1"))).toEqual(["b2"]);
  });

  // The designer review's findings 10 and 11.
  it("says that one with no place isn't drawn, not how it would be drawn", () => {
    const m = withRecords([]);
    for (const fidelity of ["parametric", "estimated", "partial", "box", "none"] as const) {
      const r = { ...unplaced("no-rule", "x"), fidelity };
      expect(connectorShapeWords(m, r), fidelity).toBe("not drawn, as it isn't placed");
      expect(connectorShapeWords(m, r, "details in the inspector"), fidelity).toBe(
        "not drawn, as it isn't placed",
      );
    }
  });

  it("says that places may not all work together only while a bracket at its end isn't placed", () => {
    const both = [at("+x"), at("-x")];
    const chosen = placed({ by: "chosen", choices: both });
    const other = { ...placed({ by: "chosen", side: at("-x"), choices: both }), id: "c1.k2" };
    const together = "each listed place is a possible side, but they may not all work together";
    // Both placed: derive placed them together, so the sides they have work together.
    const m = withRecords([chosen, other]);
    expect(togetherWords(m, chosen)).toBeUndefined();
    expect(togetherWords(m, other)).toBeUndefined();
    // One still a guess, or with no place: what is chosen next may meet the other.
    const guess = { ...assumed("sides", both), id: "c1.k2" };
    expect(togetherWords(withRecords([chosen, guess]), chosen)).toBe(together);
    expect(togetherWords(withRecords([chosen, guess]), guess)).toBe(together);
    const none = { ...unplaced("no-side", "none"), id: "c1.k2" };
    expect(togetherWords(withRecords([chosen, none]), chosen)).toBe(together);
  });

  it("lists no places where the inspector lists them beside it", () => {
    const why = (r: ConnectorJson, shared = false) =>
      statusWhy(withRecords([]), r, undefined, shared, true);
    const reaching = { face: "+x" as const, across_mm: 0, reaches: ["b4"] };
    expect(why(assumed("sides", [at("+x"), at("-x")]))).toBe("each listed place fits");
    expect(why(assumed("sides", [at("+x", -40), at("+x"), at("+x", 40), at("-x")]))).toBe(
      "each listed place fits",
    );
    // Where the list itself was the reason, nothing is left to say.
    expect(why(assumed("sides", [at("+x"), at("-x")]), true)).toBeUndefined();
    expect(why(assumed("sides", [reaching, at("-x")]))).toBeUndefined();
    expect(why(assumed("sides", [at("+x")]))).toBeUndefined();
    expect(why(assumed("clearance", [at("+x"), at("-x")]))).toBe("it may not clear what's near it");
    expect(why(assumed("conflict", [at("+x"), at("-x")]))).toBe(
      "the connectors near it don't all fit",
    );
    // A reason that names the one place says that it's the only one.
    expect(why(assumed("clearance", [at("+x")]))).toBe(
      "+Y is the only side left, but it may not clear what's near it",
    );
    expect(why({ ...assumed("sides", [at("+x")]), choices: [] })).toBe(
      "no places are listed for it",
    );
  });

  it("asks for no choice in the hover while the project can't be changed", () => {
    const r = assumed("sides", [at("+x"), at("-x")]);
    const m = withRecords([r]);
    expect(hoverWords(m, "c1", [], "c1.k1")[2]).toBe(
      "+Y or −Y fits; choose it in the inspector · box only, its shape isn't sourced",
    );
    expect(hoverWords(m, "c1", [], "c1.k1", false)[2]).toBe(
      "+Y or −Y fits · box only, its shape isn't sourced",
    );
  });

  it("says in the hover what each place's box reaches, and in a place's words what its own does", () => {
    const r = {
      ...assumed("sides", [reaching(at("+x"), "b4"), reaching(at("-x"), "b5")]),
      reaches: ["b4"],
    };
    expect(hoverWords(withRecords([r]), "c1", [], "c1.k1")[2]).toBe(
      "its choices are +Y and −Y; choose it in the inspector · box only, its shape isn't sourced · its box reaches b4 at +Y and b5 at −Y; its real shape may clear them",
    );
    const m = withRecords([r]);
    expect(r.choices.map((p) => choiceWords(m, "b2.a", p, r.choices))).toEqual([
      "world +Y face of b2 (+x), its box reaches b4",
      "world −Y face of b2 (−x), its box reaches b5",
    ]);
    expect(choiceWords(m, "b2.a", at("+x"), [])).toBe("world +Y face of b2 (+x)");
  });

  it("says an estimated value, its range, and its note as written and in full", () => {
    expect(estimateWords(estimate)).toEqual({
      name: "standing leg's thickness",
      value: "7.8 mm (7.5 to 8.1 mm)",
      note: "measured",
    });
    const field = "dims/k_mm";
    expect(estimateWords({ field, value: 4.48 })).toEqual({
      name: "head height",
      value: "4.48 mm",
    });
    expect(estimateWords({ field: "shape/chamfer/r_mm", value: 4, low: 3.9, high: 4.1 })).toEqual({
      name: "radius blending the chamfer into the legs",
      value: "4 mm (3.9 to 4.1 mm)",
    });
    expect(estimateWords({ field, value: 4, low: 3 }).value).toBe("4 mm (3 mm or more)");
    expect(estimateWords({ field, value: 4, high: 5 }).value).toBe("4 mm (5 mm or less)");
    // A value no words are written for is named as its item names it, never left out.
    expect(estimateWords({ field: "shape/new_part/w_mm", value: 1 }).name).toBe("shape new part w");
    const long = `Simplified: ${"the fillets aren't drawn. ".repeat(40)}<img src=x>`;
    expect(estimateWords({ field, value: 1, note: long }).note).toBe(long);
  });

  it("hovers a connector in three lines: its item and status, its connection and place, the rest", () => {
    const hover = (r: ConnectorJson, more: ConnectorJson[] = []) =>
      hoverWords(withRecords([r, ...more]), "c1", [], r.id);
    expect(hover(placed())).toEqual([
      "B38 · placed",
      "c1  ⊥ butt · world +Y face of b2 (+x)",
      "box only, its shape isn't sourced",
    ]);
    expect(hover(assumed("sides", [at("+x"), at("-x")]))).toEqual([
      "B38 · side assumed",
      "c1  ⊥ butt · world +Y face of b2 (+x)",
      "+Y or −Y fits; choose it in the inspector · box only, its shape isn't sourced",
    ]);
    const chosen = placed({ by: "chosen", choices: [at("+x")], reaches: ["b7"] });
    expect(hover(chosen)).toEqual([
      "B38 · placed, side chosen",
      "c1  ⊥ butt · world +Y face of b2 (+x)",
      "box only, its shape isn't sourced · its box reaches b7; its real shape may clear it",
    ]);
    const pin = placed({ by: "seat", side: undefined, fidelity: "partial", neck_mm: 3.79 });
    expect(hoverWords(withRecords([pin], []), "c1", [], "c1.k1")).toEqual([
      "B38 · placed at its seat",
      "c1  ⊥ butt · b2",
      "head and 3.79 mm of its neck; the rest isn't sourced",
    ]);
    // Estimates are said in short: their notes are the inspector's.
    expect(hover(placed({ fidelity: "estimated" }))[2]).toBe(
      "some of its sizes are estimated; details in the inspector",
    );
    expect(hover(placed({ context: true }))[2]).toMatch(/ · context, not part of the build$/);
  });

  it("says across when the end has several places on the face", () => {
    const r = assumed("sides", [at("+x", -20), at("+x", 20)]);
    expect(hoverWords(withRecords([r]), "c1", [], "c1.k1")[1]).toBe(
      "c1  ⊥ butt · world +Y face of b2 (+x), 20 mm toward +X",
    );
  });

  it("says nothing of a record that isn't this connection's, or is gone", () => {
    const m = withRecords([placed()]);
    for (const gone of ["c1.k9", "c2.k1", undefined]) {
      expect(hoverWords(m, "c1", [], gone)).toEqual(["c1  ⊥ butt"]);
    }
    // Never another body's words: the record is read only with its own connection.
    expect(hoverWords(m, "b2", [], "c1.k1")).toEqual(hoverWords(m, "b2", []));
    expect(hoverWords(m, "c2", [], "c1.k1")).toEqual(hoverWords(m, "c2", []));
  });
});

describe("a connector's words, from what derive places (bc)", () => {
  let copies = 0;
  /**
   * A golden's project as the app is given it, changed by one of its own cases (by name) or a
   * patch: the same joints that its by-hand values are worked for.
   */
  async function golden(name: string, change: string | object = {}): Promise<Model> {
    const from = join(root, "golden-gen", name);
    const dir = `${from}-words-${++copies}`;
    await cp(from, dir, { recursive: true });
    const cases = (readJson(join(from, "expected.json")) as { cases?: { name: string }[] }).cases;
    const found = cases?.find((c) => c.name === change) as { patch?: unknown } | undefined;
    if (typeof change === "string" && !found) throw new Error(`${name} has no case "${change}"`);
    const patch = typeof change === "string" ? found?.patch : change;
    const path = join(dir, "alukit.json");
    await writeFile(path, JSON.stringify(mergePatch(readJson(path), patch)));
    return viewOf(dir);
  }
  /** The hover's lines for a record, with the pointer on it. */
  const line = (m: Model, id: string) => hoverWords(m, id.slice(0, id.lastIndexOf(".")), [], id);
  /** A butt's hover's second line: its connection, then its side, which names its bar. */
  const joint = (c: string, place: string) => `${c}  ⊥ butt · ${place}`;
  /** A minus sign, which the words write for a face's or a direction's minus. */
  const M = "−";
  /** A face or a world direction as the words write it, with the minus sign. */
  const minus = (s: string) => s.replace(/^-/, M);
  /** A side on a post whose faces look along the world's axes, as `+x` along +X. */
  const onPost = (bar: string, face: string) =>
    `world ${minus(face.toUpperCase())} face of ${bar} (${minus(face)})`;
  const BOX = "box only, its shape isn't sourced";
  const ROOM = "a longer rail, with room on both sides";
  const TOGETHER = "each listed place is a possible side, but they may not all work together";
  /**
   * Two 50 wide brackets at one end, with four places on grooves 40 apart: two of them on one
   * side meet. `saved` are the sides chosen for them.
   */
  const sharing = (...saved: object[]) => ({
    bars: {
      b1: { item: "test-bc:Q80", b: [900, 0, 0] },
      b2: { item: "test-bc:Q80", a: [450, 0, 0], b: [450, 0, 640] },
      b3: null,
    },
    connections: {
      c1: {
        connector: "test-bc:B50",
        qty: 2,
        ...(saved.length > 0 ? { connector_sides: { "b2.a": saved } } : {}),
      },
      c2: null,
    },
  });

  /**
   * G52's post mid-span, with a bar along Y through each place's box, 50 above the rail and clear
   * of its pads: b4 through +x's (x 320 to 420), b5 through -x's (180 to 280). The designer
   * review's case for its finding 2.
   */
  const through = (x: number) => ({ item: "test-bc:Q40", a: [x, -100, 70], b: [x, 100, 70] });
  const reached = {
    bars: { b2: { a: [300, 0, 0], b: [300, 0, 520] }, b4: through(370), b5: through(230) },
  };

  /** c2's saved bracket is in the way of c1's +x at -20, so c1 lists one place on +x. */
  const blocked = {
    bars: {
      b1: { item: "test-bc:Q80", b: [900, 0, 0] },
      b2: { item: "test-bc:Q80", a: [300, 0, 0], b: [300, 0, 640] },
      b3: { item: "test-bc:Q80", a: [440, 0, 0], b: [440, 0, 640] },
    },
    connections: {
      c1: { connector: "test-bc:B38" },
      c2: {
        connector: "test-bc:B38",
        connector_sides: { "b3.a": [{ face: "-x", across_mm: -20 }] },
      },
    },
  };

  /**
   * c2's second bracket is a guess in a set that can't all fit, with its saved side's places
   * listed too. c1's only place (y -34 to -6) settles and takes c2's -x at -20 (y -45 to 5), not
   * its -x at 20 (-5 to 45). c3's and c4's saved sides meet, and c3's places on -x meet c2's on
   * +x, so all four are one set, where only the first round counts. Worked out by hand from the
   * rule, then checked with derive.
   */
  const post = (item: string, x: number, y = 0) => ({ item, a: [x, y, 0], b: [x, y, 640] });
  const facing = (end: string, face: string) => ({
    through: "b1",
    type: "butt",
    ends: [end],
    connector: "test-bc:B38",
    connector_sides: { [end]: [{ face, across_mm: -20 }] },
  });
  const guessed = {
    bars: {
      b1: { item: "test-bc:Q80", b: [600, 0, 0] },
      b2: post("test-bc:Q40", 20, -20),
      b3: post("test-bc:Q80", 140),
      b4: post("test-bc:Q80", 280),
      b5: post("test-bc:Q80", 420),
    },
    connections: {
      c1: { connector: "test-bc:B38" },
      c2: { ...facing("b3.a", "+x"), connector: "test-bc:B50", qty: 2 },
      c3: facing("b4.a", "+x"),
      c4: facing("b5.a", "-x"),
    },
  };

  const real: [string, string, string | object, string, string[]][] = [
    [
      "a conflict that lists three, beside a side saved for its end",
      "G56",
      guessed,
      "c2.k2",
      [
        "B50 · side assumed",
        joint("c2", `world ${M}X face of b3 (${M}x), 20 mm toward +Y`),
        `the connectors near it don't all fit; its choices are +X (20 mm toward ${M}Y), +X (20 mm toward +Y) and ${M}X (20 mm toward +Y); choose it in the inspector · ${TOGETHER} · ${BOX}`,
      ],
    ],
    [
      "a place whose face has another that is blocked",
      "G56",
      blocked,
      "c1.k1",
      [
        "B38 · side assumed",
        joint("c1", "world +X face of b2 (+x), 20 mm toward +Y"),
        `+X (20 mm toward +Y), ${M}X (20 mm toward ${M}Y) or ${M}X (20 mm toward +Y) fits; choose it in the inspector · ${BOX}`,
      ],
    ],
    [
      "the only place, away from the centre",
      "G54",
      "a handed bracket",
      "c1.k1",
      ["B38-HAND · placed", joint("c1", `world +X face of b2 (+x), 20 mm toward ${M}Y`), BOX],
    ],
    [
      "one of two brackets at an end",
      "G56",
      sharing(),
      "c1.k1",
      [
        "B50 · side assumed",
        joint("c1", `world +X face of b2 (+x), 20 mm toward ${M}Y`),
        `its choices are 4 places on +X and ${M}X; choose it in the inspector · ${TOGETHER} · ${BOX}`,
      ],
    ],
    [
      "one beside a side saved for the same end, which two of its places would meet",
      "G56",
      sharing({ face: "+x", across_mm: -20 }),
      "c1.k2",
      [
        "B50 · side assumed",
        joint("c1", `world ${M}X face of b2 (${M}x), 20 mm toward ${M}Y`),
        `its choices are 4 places on +X and ${M}X; choose it in the inspector · ${TOGETHER} · ${BOX}`,
      ],
    ],
    // Its chosen neighbour lists places too, but a chosen side's words list none of them.
    [
      "the chosen one of two brackets at an end, which lists places too",
      "G56",
      sharing({ face: "+x", across_mm: -20 }),
      "c1.k1",
      [
        "B50 · placed, side chosen",
        joint("c1", `world +X face of b2 (+x), 20 mm toward ${M}Y`),
        BOX,
      ],
    ],
    [
      "the only place",
      "G56",
      {},
      "c1.k1",
      ["B100 · placed", joint("c1", "world +X face of b2 (+x)"), BOX],
    ],
    [
      "two sides that fit",
      "G56",
      ROOM,
      "c1.k1",
      [
        "B100 · side assumed",
        joint("c1", "world +X face of b2 (+x)"),
        `+X or ${M}X fits; choose it in the inspector · ${BOX}`,
      ],
    ],
    [
      "two places on one side",
      "G56",
      "two wide brackets on one side",
      "c1.k1",
      [
        "B50 · side assumed",
        joint("c1", `world +X face of b2 (+x), 20 mm toward ${M}Y`),
        `its choices are +X (20 mm toward ${M}Y) and +X (20 mm toward +Y); choose it in the inspector · ${TOGETHER} · ${BOX}`,
      ],
    ],
    [
      "six places",
      "G56",
      "a guess takes the room",
      "c1.k1",
      [
        "B50 · side assumed",
        joint("c1", `world +X face of b2 (+x), 40 mm toward ${M}Y`),
        `6 places on +X or ${M}X fit; choose it in the inspector · ${BOX}`,
      ],
    ],
    [
      "a place whose box goes into a part",
      "G56",
      "a held bracket takes nothing",
      "c1.k1",
      [
        "B100 · side assumed",
        joint("c1", "world +X face of b2 (+x)"),
        `+X is the only side left, but it may not clear what's near it; confirm it in the inspector · ${BOX} · its box reaches p1; its real shape may clear it`,
      ],
    ],
    [
      "a conflict with one place",
      "G56",
      "a place beside a clash, after round 1",
      "c3.k1",
      [
        "B100 · side assumed",
        joint("c3", "world +X face of b2 (+x)"),
        `+X is the only side left, but the connectors near it don't all fit; confirm it in the inspector · ${BOX}`,
      ],
    ],
    [
      "a saved side that meets another joint's, as derive says it",
      "G56",
      "a conflicting choice beside its own place",
      "c1.k1",
      [
        "B50 · not placed",
        joint("c1", "b2"),
        // Not drawn, so nothing is said of how it would be (the designer review's finding 10).
        "+x at -20.00 meets c2's at b3.a, which is chosen too · not drawn, as it isn't placed",
      ],
    ],
    [
      "two places whose boxes each reach a bar",
      "G52",
      reached,
      "c1.k1",
      [
        "B100 · side assumed",
        joint("c1", "world +X face of b2 (+x)"),
        `its choices are +X and ${M}X; choose it in the inspector · ${BOX} · its box reaches b4 at +X and b5 at ${M}X; its real shape may clear them`,
      ],
    ],
    [
      "a pin in its seat",
      "G55",
      {},
      "c1.k1",
      [
        "QC40 · placed at its seat",
        joint("c1", "b2"),
        "head and 3.79 mm of its neck; the rest isn't sourced",
      ],
    ],
  ];
  it.each(real)("say it of %s", async (_, name, change, id, want) => {
    expect(line(await golden(name, change), id)).toEqual(want);
  });

  /**
   * A pattern copy's connectors are read-only in the inspector, so its hover never says to choose
   * or confirm a side there. Its template's and any other joint's do. B100 reaches 100 from its
   * post's side, its far hole at 90, so on a post flush with the rail's end only the inner side
   * fits. A bar through its empty corner, 50 from its heel both ways, goes into its box alone.
   */
  describe("a pattern's copies", () => {
    const copies = { pt1: { template: ["b2", "c1"], along: "b1", pitch_mm: 300, count: 3 } };
    const stand = (x: number, y = 0) => ({ a: [x, y, 0], b: [x, y, 520] });
    const across = (x: number, y = 0) => ({
      item: "test-bc:Q40",
      a: [x, y - 100, 70],
      b: [x, y + 100, 70],
    });
    const butt = (through: string, end: string) => ({
      type: "butt",
      through,
      ends: [end],
      connector: "test-bc:B100",
    });
    const either = {
      bars: {
        b1: { b: [1500, 0, 0] },
        b2: stand(300),
        b3: { item: "test-bc:Q40", ...stand(1300) },
      },
      connections: { c2: butt("b1", "b3.a") },
      patterns: copies,
    };
    const CHOOSE = "; choose it in the inspector";
    const CONFIRM = "; confirm it in the inspector";
    const side = (c: string, bar: string, face: string) => joint(c, onPost(bar, face));
    const fits = (c: string, bar: string, ask: string, item = "B100", shape = BOX) => [
      `${item} · side assumed`,
      side(c, bar, "+x"),
      `+X or ${M}X fits${ask} · ${shape}`,
    ];
    const only = (c: string, bar: string, face: string, ask: string, reaches: string) => [
      "B100 · side assumed",
      side(c, bar, face),
      `${minus(face.toUpperCase())} is the only side left, but it may not clear what's near it${ask} · ${BOX} · its box reaches ${reaches}; its real shape may clear it`,
    ];

    it.each<[what: string, patch: object, choices: number[], words: Record<string, string[]>]>([
      [
        "where either side fits, as at the template and at another joint",
        either,
        [2, 2, 2, 2],
        {
          "c1.k1": fits("c1", "b2", CHOOSE),
          "c1@1.k1": fits("c1@1", "b2@1", ""),
          "c1@2.k1": fits("c1@2", "b2@2", ""),
          "c2.k1": fits("c2", "b3", CHOOSE),
        },
      ],
      [
        "where one side is left, at the last copy, the template and another joint",
        {
          bars: {
            b1: { b: [640, 0, 0] },
            b3: across(90),
            b4: across(550),
            b5: { item: "test-bc:Q40", a: [0, 1000, 0], b: [640, 1000, 0] },
            b6: { item: "test-bc:Q40", ...stand(20, 1000) },
            b7: across(90, 1000),
          },
          connections: { c2: butt("b5", "b6.a") },
          patterns: copies,
        },
        [1, 2, 1, 1],
        {
          "c1.k1": only("c1", "b2", "+x", CONFIRM, "b3"),
          "c1@1.k1": fits("c1@1", "b2@1", ""),
          "c1@2.k1": only("c1@2", "b2@2", "-x", "", "b4"),
          "c2.k1": only("c2", "b6", "+x", CONFIRM, "b7"),
        },
      ],
      [
        "where the template's own side is certain",
        { bars: { b1: { b: [1000, 0, 0] } }, patterns: copies },
        [0, 2, 2],
        {
          "c1.k1": ["B100 · placed", side("c1", "b2", "+x"), BOX],
          "c1@1.k1": fits("c1@1", "b2@1", ""),
          "c1@2.k1": fits("c1@2", "b2@2", ""),
        },
      ],
      [
        "whose sizes are estimated, which its inspector does show",
        mergePatch(either, {
          connections: { c1: { connector: "test-bc:B38-EST" }, c2: null },
        }) as object,
        [2, 2, 2],
        Object.fromEntries(
          [
            ["c1", "b2", CHOOSE],
            ["c1@1", "b2@1", ""],
            ["c1@2", "b2@2", ""],
          ].map(([id, bar, ask]) => [
            `${id}.k1`,
            fits(
              id as string,
              bar as string,
              ask as string,
              "B38-EST",
              "some of its sizes are estimated; details in the inspector · no screws drawn: the catalog gives B38-EST no fastener sets",
            ),
          ]),
        ),
      ],
    ])("say what to do only where it can be done: %s", async (_, patch, choices, words) => {
      const m = await golden("G52", patch);
      const records = m.derived.connectors ?? [];
      expect(
        records.map((r) => (r.status === "unplaced" ? undefined : (r.choices?.length ?? 0))),
      ).toEqual(choices);
      expect(Object.fromEntries(records.map((r) => [r.id, line(m, r.id)]))).toEqual(words);
    });
  });

  it("say that a place was chosen, from a side its own record offers", async () => {
    const before = await golden("G56", ROOM);
    const side = placesAt(before, "c1", "b2.a")[1];
    expect(side?.face).toBe("-x");
    const cases = readJson(join(root, "golden-gen/G56/expected.json")) as {
      cases: { name: string; patch: object }[];
    };
    const patch = mergePatch(cases.cases.find((c) => c.name === ROOM)?.patch, {
      connections: { c1: { connector_sides: { "b2.a": [side?.face] } } },
    });
    expect(line(await golden("G56", patch as object), "c1.k1")).toEqual([
      "B100 · placed, side chosen",
      joint("c1", onPost("b2", "-x")),
      BOX,
    ]);
  });

  // So a hover can't keep a record's id from one revision to the next: the view picks again
  // (tests/e2e/connectors.spec.ts, with a pointer that rests on the +x one).
  it("are another bracket's, by the same id, once a side is saved", async () => {
    const two = (set: object) =>
      golden("G52", {
        bars: { b2: { a: [300, 0, 0], b: [300, 0, 520] } },
        connections: { c1: { qty: 2, ...set } },
      });
    const said = (m: Model) => (m.derived.connectors ?? []).map((r) => [r.id, line(m, r.id)]);
    const on = (side: string, status: string) => [
      `B100 · ${status}`,
      joint("c1", onPost("b2", side)),
      BOX,
    ];
    expect(said(await two({}))).toEqual([
      ["c1.k1", on("+x", "placed")],
      ["c1.k2", on("-x", "placed")],
    ]);
    expect(said(await two({ connector_sides: { "b2.a": ["-x"] } }))).toEqual([
      ["c1.k1", on("-x", "placed, side chosen")],
      ["c1.k2", on("+x", "placed")],
    ]);
  });

  it("give every reason in derive's own words, however long, and as written", async () => {
    const models = [
      await golden("G56", "a guess takes the room"),
      await golden("G56", "the inner sides chosen on two butts"),
      cart,
    ];
    const unplaced = models
      .flatMap((m) => m.derived.connectors ?? [])
      .filter((r) => r.status === "unplaced");
    expect(unplaced.map((r) => r.reason)).toEqual(["clash", "clash", "clash", "no-rule"]);
    for (const m of models) {
      for (const r of m.derived.connectors ?? []) {
        if (r.status === "unplaced") expect(connectorStatus(m, r)).toBe(`not placed: ${r.text}`);
      }
    }
    expect(Math.max(...unplaced.map((r) => r.text.length))).toBeGreaterThan(200);
  });

  it("offer the second bracket of an end the places its first one lists", async () => {
    const m = await golden("G56", "two wide brackets on one side");
    expect((m.derived.connectors ?? []).map((r) => [r.id, r.status])).toEqual([
      ["c1.k1", "assumed"],
      ["c1.k2", "unplaced"],
    ]);
    const places = placesAt(m, "c1", "b2.a");
    expect(places.map((p) => placeWords(m, "b2.a", p, places))).toEqual([
      `world +X face of b2 (+x), 20 mm toward ${M}Y`,
      "world +X face of b2 (+x), 20 mm toward +Y",
    ]);
  });
});

describe("badgesOf", () => {
  it("badges each problem but notes on the bodies its targets stand for", () => {
    const b = badgesOf(PROBLEMS, cart);
    // 6 problems block the order, 4 warn, 2 are notes. The splice stud and the power supply's
    // estimate name items nothing drawn uses alone: they badge what uses them, or nothing.
    expect(b.filter((x) => x.severity === "warn")).toEqual([
      { ids: ["b18", "b9"], severity: "warn" },
      { ids: ["b18", "b10"], severity: "warn" },
      { ids: ["b32", "b31"], severity: "warn" },
      ...b.filter((x) => x.severity === "warn").slice(3),
    ]);
    // O2 and the bracket's missing price both land on p7, the bracket.
    const p7 = b.filter((x) => x.ids.includes("p7"));
    expect(p7.map((x) => x.severity)).toEqual(["block", "block"]);
    // No badge names what has no body (a connection, an item, an open item).
    for (const x of b) {
      for (const id of x.ids) {
        expect(id in cart.derived.bars || id in cart.derived.parts, id).toBe(true);
      }
    }
    expect(badgesOf(undefined, cart)).toEqual([]);
  });

  // docs/ux/polish-decisions.md: butts that name no connector are one buying problem over the
  // cart's 18 butts; a triangle on each of their bars would bury the problems that have a place.
  it("badges no body for the butts that name no connector: Show and the lists carry it", () => {
    const one = {
      ...PROBLEMS,
      problems: PROBLEMS.problems.filter((p) => p.code === "butt-no-connector"),
    };
    expect(one.problems).toHaveLength(1);
    expect(one.problems[0]?.targets).toHaveLength(18);
    expect(badgesOf(one, cart)).toEqual([]);
  });

  it("badges the check's warnings while they stand in for the problems (S4's fromCheck)", () => {
    // The cart's check warns on three connections, the overhanging butts c21 and c22 and the
    // handle's end plate c33; its notes badge nothing.
    expect(badgesOf(fromCheck(cart), cart)).toEqual([
      { ids: ["b18", "b9"], severity: "warn" },
      { ids: ["b18", "b10"], severity: "warn" },
      { ids: ["b32", "b31"], severity: "warn" },
    ]);
  });
});
