import { describe, expect, it } from "vitest";
import {
  chooseSideEdit,
  clearMissingEdit,
  clearSideEdit,
  clearSidesFromEdit,
  holeFaceCode,
  holeFacesEdit,
  isMissing,
  lengthEdit,
  listedAs,
  missingEnds,
  offsetEdit,
  placeKey,
  quantityEdit,
  savedSides,
  sideOf,
  stationAtEdit,
  stationFacePatch,
  throughEndCode,
  throughEndEdit,
} from "./connection.ts";

/**
 * What the connection and part fields send (docs/ux/editing-audit.md E5.2, E5.4): one merge
 * patch per field, as `alukit do setConnection` (or `setPart`) takes it, or why the value typed
 * makes none. Lengths are typed as every length is (D-UX-17).
 */

const set = (id: string, patch: Record<string, unknown>, cmd = "setConnection") => ({
  commands: [{ cmd, args: { id, set: patch } }],
});

describe("a connection's fields (E5.2)", () => {
  it("a quantity is a whole number, 1 or more; empty takes the default", () => {
    expect(quantityEdit("c9", "2")).toEqual(set("c9", { qty: 2 }));
    expect(quantityEdit("c9", " ")).toEqual(set("c9", { qty: null }));
    expect(quantityEdit("c9", "0")).toEqual({ why: "the quantity is a whole number, 1 or more" });
    expect(quantityEdit("c9", "1.5")).toHaveProperty("why");
  });

  it("a gap or a spacer is a length: an expression over params stays one, empty removes it", () => {
    const params = { W: 1200 };
    expect(lengthEdit("c9", "gap_mm", "W / 600", params, "gap")).toEqual(
      set("c9", { gap_mm: "W / 600" }),
    );
    expect(lengthEdit("c1", "spacer_mm", "8mm", params, "spacer")).toEqual(
      set("c1", { spacer_mm: 8 }),
    );
    expect(lengthEdit("c1", "spacer_mm", "", params, "spacer")).toEqual(
      set("c1", { spacer_mm: null }),
    );
    expect(lengthEdit("c9", "gap_mm", "V", params, "gap")).toEqual({
      why: 'the gap: "V" is no param of this project',
    });
  });

  it("the through end: automatic, a mode at the corner, or a named end", () => {
    expect(throughEndCode(undefined)).toBe("");
    expect(throughEndCode("node")).toBe("node");
    expect(throughEndCode({ end: "b", mode: "cover" })).toBe("b:cover");
    expect(throughEndEdit("c1", "")).toEqual(set("c1", { through_end: null }));
    expect(throughEndEdit("c1", "none")).toEqual(set("c1", { through_end: "none" }));
    expect(throughEndEdit("c1", "a:node")).toEqual(
      set("c1", { through_end: { end: "a", mode: "node" } }),
    );
    expect(throughEndEdit("c1", "x")).toHaveProperty("why");
  });

  it("a cross hole's face per end: added beside the others; the last one taken leaves no map", () => {
    expect(holeFacesEdit("c1", undefined, "b2.a", "+x")).toEqual(
      set("c1", { hole_faces: { "b2.a": "+x" } }),
    );
    expect(holeFacesEdit("c1", { "b2.a": "+x", "b3.a": "-y" }, "b2.a", "")).toEqual(
      set("c1", { hole_faces: { "b2.a": null } }),
    );
    expect(holeFacesEdit("c1", { "b2.a": "+x" }, "b2.a", "")).toEqual(
      set("c1", { hole_faces: null }),
    );
    expect(holeFaceCode({ "b2.a": "+x" }, "b2.a")).toBe("+x");
    expect(holeFaceCode({ "b2.a": [{ at_mm: [20, 20], face: "+x" }] }, "b2.a")).toBe("-list");
    expect(holeFaceCode(undefined, "b2.a")).toBe("");
  });
});

describe("clearing the sides a butt names for its brackets (bc 7)", () => {
  const across = { face: "+x", across_mm: 20 };
  const sides = { "b2.a": ["+x", across, "-x"], "b10.b": ["+y"] };

  it("reads an end's sides as written, and none where there are none", () => {
    expect(savedSides(sides, "b2.a")).toEqual(["+x", across, "-x"]);
    expect(savedSides(sides, "b3.a")).toEqual([]);
    expect(savedSides(undefined, "b2.a")).toEqual([]);
    // Only the document's own keys are ends.
    expect(savedSides(sides, "constructor")).toEqual([]);
  });

  it("clears one side: the others stay as written, in their order, and no other end changes", () => {
    const send = (index: number) => clearSideEdit("c1", sides, "b2.a", index);
    const left = (...list: unknown[]) => set("c1", { connector_sides: { "b2.a": list } });
    expect(send(0)).toEqual(left(across, "-x"));
    expect(send(1)).toEqual(left("+x", "-x"));
    expect(send(2)).toEqual(left("+x", across));
  });

  it("clears a side and any after it, and keeps the ones before it", () => {
    const send = (index: number) => clearSidesFromEdit("c1", sides, "b2.a", index);
    expect(send(2)).toEqual(set("c1", { connector_sides: { "b2.a": ["+x", across] } }));
    expect(send(1)).toEqual(set("c1", { connector_sides: { "b2.a": ["+x"] } }));
    expect(send(0)).toEqual(set("c1", { connector_sides: { "b2.a": null } }));
  });

  it("never leaves an empty list: the end goes with its last side, the field with its last end", () => {
    for (const clear of [clearSideEdit, clearSidesFromEdit]) {
      expect(clear("c1", sides, "b10.b", 0)).toEqual(
        set("c1", { connector_sides: { "b10.b": null } }),
      );
      expect(clear("c1", { "b2.a": ["+x"] }, "b2.a", 0)).toEqual(
        set("c1", { connector_sides: null }),
      );
    }
    // An end that isn't the butt's is cleared the same way, and it isn't the last one.
    expect(clearSideEdit("c1", { "b2.a": ["+x"], "b9.a": ["-y"] }, "b9.a", 0)).toEqual(
      set("c1", { connector_sides: { "b9.a": null } }),
    );
  });

  it("sends nothing for a side that is no longer there, and changes nothing it is given", () => {
    const why = "b2.a has no such side now: it may have changed meanwhile";
    const before = structuredClone(sides);
    for (const clear of [clearSideEdit, clearSidesFromEdit]) {
      for (const index of [3, -1]) expect(clear("c1", sides, "b2.a", index)).toEqual({ why });
      expect(clear("c1", undefined, "b2.a", 0)).toEqual({ why });
    }
    expect(sides).toEqual(before);
  });
});

describe("the sides a butt names for bars that don't exist (bc 7)", () => {
  const bars = { b1: {}, b2: {} };

  it("are those of whole ends of bars that the document hasn't, in id order", () => {
    expect(["b9.a", "b9.b", "b10.a"].map((end) => isMissing(bars, end))).toEqual([
      true,
      true,
      true,
    ]);
    expect(["b1.a", "b2.b"].map((end) => isMissing(bars, end))).toEqual([false, false]);
    // None of these is an end, so none is a bar's.
    const other = ["b9", "b9.c", "b9.a/0", "xb9.a", "b9@1.a", "", "toString"];
    expect(other.filter((end) => isMissing(bars, end))).toEqual([]);
    expect(isMissing(undefined, "b1.a")).toBe(true);

    const written = { "b10.a": ["+x"], "b2.a": ["-x"], "b9.b": ["+x"], "b9.a": ["+y"] };
    expect(missingEnds(written, bars)).toEqual(["b9.a", "b9.b", "b10.a"]);
    expect(missingEnds({ "b2.a": ["-x"] }, bars)).toEqual([]);
    expect(missingEnds(undefined, bars)).toEqual([]);
  });

  it("are cleared together, and the field goes when nothing else is in it", () => {
    const text = (written: unknown) => JSON.stringify(clearMissingEdit("c1", written, bars));
    const sent = (of: string) =>
      `{"commands":[{"cmd":"setConnection","args":{"id":"c1","set":{"connector_sides":${of}}}}]}`;
    const mixed = { "b10.a": ["+x"], "b2.a": ["-x"], "b1.b": ["+y"], "b9.a": ["+y", "-x"] };
    const before = structuredClone(mixed);
    expect(text(mixed)).toBe(sent('{"b9.a":null,"b10.a":null}'));
    expect(mixed).toEqual(before);
    expect(text({ "b9.a": ["+x"] })).toBe(sent("null"));
    expect(text({ "b9.a": ["+x"], "b8.b": ["-x"] })).toBe(sent("null"));
  });

  it("send nothing when there are none", () => {
    const why = "c1 has no sides for missing bars now: they may have changed meanwhile";
    for (const written of [undefined, {}, { "b2.a": ["-x"] }]) {
      expect(clearMissingEdit("c1", written, bars)).toEqual({ why });
    }
  });
});

describe("choosing a side for one of a butt's brackets (bc 7)", () => {
  type Place = { face: "+x" | "-x" | "+y"; across_mm: number; several?: true };
  // +x has two places, and -x one. +y has others too, but only one is listed: one is blocked.
  const LEFT: Place = { face: "+x", across_mm: -20, several: true };
  const RIGHT: Place = { face: "+x", across_mm: 20, several: true };
  const BACK: Place = { face: "-x", across_mm: 0 };
  const LONE: Place = { face: "+y", across_mm: 20, several: true };
  const choices = [LEFT, RIGHT, BACK, LONE];

  const edit = (written: unknown, index: number, place: Place, among = choices) =>
    chooseSideEdit("c1", written, "b2.a", index, placeKey(place), among);
  /** Exactly what is sent, as text: no field more, and in this order. */
  const text = (written: unknown, index: number, place: Place) => {
    const e = edit(written, index, place);
    return e && "commands" in e ? JSON.stringify(e.commands) : e;
  };
  const sent = (list: string) =>
    `[{"cmd":"setConnection","args":{"id":"c1","set":{"connector_sides":{"b2.a":[${list}]}}}}]`;

  it("saves a face alone where it has one place, and how far across where it has more", () => {
    expect(text(undefined, 0, BACK)).toBe(sent('"-x"'));
    expect(text(undefined, 0, RIGHT)).toBe(sent('{"face":"+x","across_mm":20}'));
    expect(text(undefined, 0, LONE)).toBe(sent('{"face":"+y","across_mm":20}'));
    // Nothing else that a record might hold is saved.
    expect(JSON.stringify(sideOf({ ...RIGHT, more: 1 } as Place))).toBe(
      '{"face":"+x","across_mm":20}',
    );
    expect(sideOf({ ...BACK, more: 1 } as Place)).toBe("-x");
  });

  it("keeps the end's other sides as they are, in their order, and names no other end", () => {
    const wide = { face: "-x", across_mm: 0 };
    const written = { "b2.a": [wide, "+q", LEFT], "b3.a": ["-y"] };
    const before = structuredClone(written);
    expect(text(written, 1, RIGHT)).toBe(
      sent(
        '{"face":"-x","across_mm":0},{"face":"+x","across_mm":20},{"face":"+x","across_mm":-20,"several":true}',
      ),
    );
    expect(text({ "b2.a": [wide] }, 1, RIGHT)).toBe(
      sent('{"face":"-x","across_mm":0},{"face":"+x","across_mm":20}'),
    );
    expect(written).toEqual(before);
  });

  it("sends nothing for the place it has already, however that is saved", () => {
    for (const side of ["-x", { face: "-x", across_mm: 0 }, { face: "-x", across_mm: 0.009 }]) {
      const written = { "b2.a": [side] };
      // Another place is sent, so it isn't that nothing ever is.
      expect(text(written, 0, RIGHT)).toBe(sent('{"face":"+x","across_mm":20}'));
      expect(edit(written, 0, BACK), JSON.stringify(side)).toBeUndefined();
    }
  });

  it("takes only a place that is listed now, as it is listed now, and says why", () => {
    const why = "that place is not listed for b2.a now: its places may have changed";
    expect(edit(undefined, 0, RIGHT, [LEFT, BACK])).toEqual({ why });
    // The same place, but its face has others now: what would be saved isn't what was shown.
    expect(edit(undefined, 0, BACK, [{ ...BACK, several: true }])).toEqual({ why });
    expect(chooseSideEdit("c1", undefined, "b2.a", 0, "", choices)).toEqual({ why });
    // A copy of the place is the same place.
    expect(text(undefined, 0, { ...BACK })).toBe(sent('"-x"'));
  });

  it("never saves one place twice, or leaves a gap, and says why", () => {
    const twice = { why: "that place is chosen for side 1 already" };
    expect(text({ "b2.a": [{ face: "-x", across_mm: 0 }] }, 1, BACK)).toEqual(twice);
    expect(text({ "b2.a": ["-x", "+q"] }, 1, BACK)).toEqual(twice);
    expect(text(undefined, 1, BACK)).toEqual({ why: "choose side 1 first" });
    expect(text({ "b2.a": ["-x"] }, 2, RIGHT)).toEqual({ why: "choose side 2 first" });
  });

  it("knows a saved side by its place, as derive does, and none that derive would refuse", () => {
    expect(listedAs("-x", choices)).toBe(BACK);
    expect(listedAs({ face: "-x", across_mm: 0 }, choices)).toBe(BACK);
    expect(listedAs({ face: "+x", across_mm: 20.009 }, choices)).toBe(RIGHT);
    expect(listedAs({ face: "+x", across_mm: 20.011 }, choices)).toBeUndefined();
    // A face alone is no one place of several, even where only one of them is listed.
    for (const side of ["+x", "+y", "-y", { face: "-x" }, { across_mm: 0 }, null, 5, ["-x"]]) {
      expect(listedAs(side, choices), JSON.stringify(side)).toBeUndefined();
    }
  });
});

describe("a station's fields: a part's on, a pivot's base (E5.2, E5.4)", () => {
  it("a face or a groove, never both; the bar's line takes neither", () => {
    expect(stationFacePatch("+y.1")).toEqual({ groove: "+y.1", face: null });
    expect(stationFacePatch("+y")).toEqual({ face: "+y", groove: null });
    expect(stationFacePatch("")).toEqual({ face: null, groove: null });
  });

  it("a distance is a length typed as every length is", () => {
    expect(stationAtEdit("setConnection", "c13", "base", "600", {})).toEqual(
      set("c13", { base: { at_mm: 600 } }),
    );
    expect(stationAtEdit("setPart", "p1", "on", "W / 2", { W: 1200 })).toEqual(
      set("p1", { on: { at_mm: "W / 2" } }, "setPart"),
    );
    expect(stationAtEdit("setPart", "p1", "on", "", {})).toEqual({
      why: "the distance: a value is missing",
    });
  });

  it("an offset is two lengths, across the face and out from it; empty removes it", () => {
    expect(offsetEdit("setPart", "p1", "on", "5, 0", {})).toEqual(
      set("p1", { on: { off_mm: [5, 0] } }, "setPart"),
    );
    expect(offsetEdit("setPart", "p1", "on", "", {})).toEqual(
      set("p1", { on: { off_mm: null } }, "setPart"),
    );
    expect(offsetEdit("setPart", "p1", "on", "5", {})).toEqual({
      why: "the offset is two lengths, u across the face and v out from it: 5, 0",
    });
  });
});
