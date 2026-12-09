import { cp, rm } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { editJson, mergePatch, readJson, scratchFixtures } from "#core/testing.ts";
import type { V3 } from "../mesh/model.ts";
import type { Model } from "./model.ts";
import { boxOf, resolveTargets } from "./targets.ts";
import { SMALL, viewOf } from "./testing.ts";

/** What refs stand for in the scene (targets.ts): on S0's small model, and on the cart. */

let root: string;
let cart: Model;
beforeAll(async () => {
  root = await scratchFixtures();
  cart = await viewOf(join(root, "cart"));
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

const inside = (p: V3, box: [V3, V3] | undefined) =>
  box !== undefined &&
  p.every((c, i) => c >= (box[0][i] as number) - 1e-9 && c <= (box[1][i] as number) + 1e-9);

describe("resolveTargets", () => {
  it("resolves an entity, a part of one and a copy to the entities, once each", () => {
    expect(resolveTargets(SMALL, ["b1.a", "b1.b", "c1", "c1.f1", "b26@1", "p1", "n1"]).ids).toEqual(
      ["b1", "c1", "b26@1", "p1", "n1"],
    );
  });

  it("resolves to nothing what the model does not hold", () => {
    const t = resolveTargets(SMALL, ["forseti:PF40-01", "project:plate-a", "O1", "supplier:x"]);
    expect(t).toEqual({ ids: [], bodies: [], points: [] });
    expect(resolveTargets(SMALL, ["corner:0,0,0", "b9"]).ids).toEqual([]);
  });

  it("an end: its bar, at the end's point; a bar: at its middle", () => {
    const t = resolveTargets(cart, ["b9.b", "b1"]);
    expect(t.ids).toEqual(["b9", "b1"]);
    expect(t.points).toEqual([cart.derived.bars.b9?.ends.b.point, [0, 0, 450]]);
    // The box holds both bodies: b1 is a 40 mm post anchored −x−y, from the floor to the top
    // rail it butts under (cut 860).
    expect(t.box?.[0]).toEqual([0, 0, 0]);
    expect(t.box?.[1][2]).toBeCloseTo(860, 6);
  });

  it("a connection: itself, drawn by its fasteners and bars, at its first fastener (c35)", () => {
    const t = resolveTargets(cart, ["c35"]);
    // c35, a face joint, joins the runs r2 (b33, b34) and r1 (b11, b12): Show selects c35, and
    // the scene draws it with its fasteners (under its id) and the bars, not the runs.
    expect(t.ids).toEqual(["c35"]);
    expect(t.bodies).toEqual(["c35", "b33", "b34", "b11", "b12"]);
    const f = cart.display.fasteners.find((x) => x.connection === "c35");
    expect(t.points[0]).toEqual(f?.head);
    for (const id of ["b11", "b12", "b33", "b34"]) {
      const e = cart.derived.bars[id]?.ends;
      expect(inside(e?.a.point as V3, t.box) && inside(e?.b.point as V3, t.box), id).toBe(true);
    }
    // A butt: its butting end and the bar it bears on; a copy's butt, from the derived butts.
    expect(resolveTargets(cart, ["c5"]).bodies).toEqual(["c5", "b9", "b1"]);
    expect(resolveTargets(cart, ["c26@1"])).toMatchObject({
      ids: ["c26@1"],
      bodies: ["c26@1", "b26@1", "b9"],
    });
  });

  it("an item: what uses it; an open item: its scope; a supplier: its lines' items", () => {
    // The sensor bracket, a bent angle the project makes, is p7; O2 is scoped to the item.
    const angle = resolveTargets(cart, ["project:angle-a"]);
    expect(angle).toMatchObject({ ids: ["p7"], bodies: ["p7"] });
    expect(resolveTargets(cart, ["O2"]).ids).toEqual(["p7"]);
    // O1 is scoped to c35.
    expect(resolveTargets(cart, ["O1"])).toEqual(resolveTargets(cart, ["c35"]));
    // The RHS beam is one bar; the 40 mm profile is most of the frame.
    expect(resolveTargets(cart, ["test-geo:RHS-100x50x4"]).ids).toEqual(["b18"]);
    expect(resolveTargets(cart, ["test:TS40"]).ids.length).toBeGreaterThan(20);
    const order = { suppliers: [{ supplier: "local", lines: [{ item: "project:angle-a" }] }] };
    expect(resolveTargets(cart, ["supplier:local"], { order }).ids).toEqual(["p7"]);
    expect(resolveTargets(cart, ["supplier:local"]).ids).toEqual([]);
  });

  it("a corner: drawn by its bars, at its point; a run: its bars; a pattern: template and copies", () => {
    const c = resolveTargets(cart, ["corner:0,0,900"]);
    expect(c.ids).toEqual(["corner:0,0,900"]);
    expect(c.bodies).toEqual(["b1", "b5", "b7"]);
    expect(c.points).toEqual([[0, 0, 900]]);
    expect(resolveTargets(cart, ["r1"])).toMatchObject({ ids: ["r1"], bodies: ["b11", "b12"] });
    const pt = resolveTargets(cart, ["pt1"]);
    expect(pt.ids).toEqual(["pt1"]);
    expect(pt.bodies.slice(0, 3)).toEqual(["b26", "c26", "c27"]);
    expect(pt.bodies).toContain("b26@6");
  });

  describe("a connection's connectors (bc)", () => {
    /**
     * The cart, with samples: a bracket of c1's far outside it, a pin with no drawing farther out,
     * and a bracket that isn't placed. No real joint's connector stands so far from its bars.
     */
    const far = (): Model => {
      const base = { connection: "c1", end: "b1.b", fidelity: "box" } as const;
      const pose: { origin: V3; x: V3; y: V3; z: V3 } = {
        origin: [-5000, 0, 0],
        x: [0, 1, 0],
        y: [-1, 0, 0],
        z: [0, 0, 1],
      };
      const side = { face: "+x", across_mm: 0 } as const;
      const shape = {
        kind: "box",
        box: [
          [0, 0, 0],
          [30, 20, 10],
        ],
      } as const;
      return {
        ...cart,
        derived: {
          ...cart.derived,
          connectors: [
            { ...base, id: "c1.k1", item: "t:box", status: "placed", by: "fit", pose, side },
            {
              ...base,
              id: "c1.k2",
              item: "t:none",
              at_mm: [0, 0],
              fidelity: "none",
              status: "placed",
              by: "seat",
              pose: { ...pose, origin: [-9000, 0, 0] },
              neck_mm: 40,
            },
            {
              ...base,
              id: "c1.k3",
              end: "b2.b",
              item: "t:box",
              status: "unplaced",
              reason: "unresolved",
              text: "b2.b has no face to bear on, and Problems says why",
              refs: ["b2"],
            },
          ],
        },
        display: {
          ...cart.display,
          connectors: {
            "t:box": {
              fidelity: "box",
              shape: shape as never,
              estimated: [],
              surface: { is: "steel", src: "default" },
            },
          },
        },
      };
    };
    const shown = (connection: string) => connection === "c1";

    it("are in the connection's box while they are shown, turned by their poses", () => {
      const m = far();
      const without = boxOf(m, ["c1"], [[0, 0, 0]]);
      expect(without).toEqual([
        [0, 0, 0],
        [0, 0, 0],
      ]);
      expect(boxOf(m, ["c1"], [], shown)).toEqual([
        [-5020, 0, 0],
        [-5000, 30, 10],
      ]);
      expect(boxOf(m, ["c1"], [], () => false)).toBeUndefined();
      expect(resolveTargets(m, ["c1"], { connectors: shown }).box?.[0][0]).toBe(-5020);
      expect(resolveTargets(m, ["c1"]).box?.[0][0]).toBeGreaterThan(-1000);
    });

    it("are in no other selection's box, nor the whole model's", () => {
      const m = far();
      expect(boxOf(m, ["b1"], [], () => true)).toEqual(boxOf(m, ["b1"]));
      expect(boxOf(m, ["c2", "b1"], [], () => true)).toEqual(boxOf(m, ["c2", "b1"]));
      expect(boxOf(m, undefined, [], () => true)).toEqual(boxOf(cart, undefined));
      const whole = resolveTargets(m, [], { connectors: () => true });
      expect(whole.box).toEqual(resolveTargets(cart, []).box);
    });

    it.each<[what: string, golden: string, change: string | undefined, [V3, V3] | undefined]>([
      [
        "a bracket",
        "G52",
        undefined,
        [
          [40, -19, 20],
          [140, 19, 120],
        ],
      ],
      [
        "one turned round to the side chosen",
        "G52",
        "the post mid-span, -x chosen",
        [
          [180, -19, 20],
          [280, 19, 120],
        ],
      ],
      ["one that isn't placed", "G52", "the post 5 off the rail's groove", undefined],
      [
        "a seated pin that has no drawing",
        "G55",
        "a head on the far face, its height not given",
        undefined,
      ],
    ])("read derive's own records: %s", async (what, golden, change, box) => {
      const from = join(root, "golden-gen", golden);
      const dir = `${from}-${what.replaceAll(/\W/g, "-")}`;
      await cp(from, dir, { recursive: true });
      const { cases } = readJson(join(from, "expected.json")) as {
        cases: { name: string; patch: object }[];
      };
      const patch = change ? cases.find((c) => c.name === change)?.patch : {};
      if (!patch) throw new Error(`${golden} has no case "${change}"`);
      await editJson(join(dir, "alukit.json"), (doc) => Object.assign(doc, mergePatch(doc, patch)));
      const m = await viewOf(dir);
      expect(m.derived.connectors).toHaveLength(1);
      expect(boxOf(m, ["c1"], [], shown)).toEqual(box);
    });
  });

  it("no refs: the whole model's box, nothing to select", () => {
    const t = resolveTargets(cart, []);
    expect(t.ids).toEqual([]);
    expect(t.bodies).toEqual([]);
    expect(inside([0, 0, 0], t.box) && inside([1200, 600, 900], t.box)).toBe(true);
  });
});
