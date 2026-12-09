import { describe, expect, it } from "vitest";
import { COLOURS as EXPORT, METAL } from "../mesh/style.ts";
import type { Model } from "../ui/model.ts";
import { itemSwatches, viewTheme } from "../ui/theme/tokens.ts";
import {
  ASSUMED_FILL,
  CONNECTOR_EDGE_ALPHA,
  casingInk,
  connectorInk,
  contrast,
  edgeColour,
  luminance,
  MIX,
  mix,
} from "./look.ts";
import type { ViewTheme } from "./theme.ts";

/**
 * The 3D view's colours (C §5.1, §5.2), as numbers: what the rendering spec asks of them, in
 * both themes. The export keeps its own palette (D-UX-24): glb.test.ts holds its bytes.
 */

/** Every colour an item can have when the view is coloured by item: eight hues and the neutral. */
const SWATCHES = Object.fromEntries(
  (["dark", "light"] as const).map((t) => {
    const lines = Array.from({ length: 9 }, (_, i) => ({ item: `x:${i}`, qty: 9 - i }));
    const bom = { groups: [{ kind: "bar", lines }] };
    return [t, [...itemSwatches({ bom } as unknown as Model, t).values()]];
  }),
) as Record<"dark" | "light", number[]>;

describe("the view's theme", () => {
  for (const t of ["dark", "light"] as const) {
    const v = viewTheme(t);

    it(`${t}: a black profile's silhouette stands 3:1 or more off the background`, () => {
      // Its edges, or the body itself: on the dark background the edges carry it (C §2.1, 3).
      const edge = edgeColour(v, v.body.black);
      expect(edge).toBe(v.edge.onDark);
      for (const bg of v.background) {
        const best = Math.max(contrast(edge, bg), contrast(v.body.black, bg));
        expect(best).toBeGreaterThanOrEqual(3);
      }
      if (t === "dark") {
        for (const bg of v.background) expect(contrast(edge, bg)).toBeGreaterThanOrEqual(3);
        // And off the black body itself, so the outline shows on both sides of it.
        expect(contrast(edge, v.body.black)).toBeGreaterThanOrEqual(2);
      }
    });

    it(`${t}: a light body's edges are mid-tone, off the body`, () => {
      expect(edgeColour(v, v.body.anodised)).toBe(v.edge.colour);
      expect(contrast(v.edge.colour, v.body.anodised)).toBeGreaterThanOrEqual(2);
    });

    it(`${t}: the fog lies between the background's stops`, () => {
      const [top, bottom] = v.background;
      const f = v.fog?.colour as number;
      const [lo, hi] = [luminance(top), luminance(bottom ?? top)].sort((a, b) => a - b) as [
        number,
        number,
      ];
      expect(luminance(f)).toBeGreaterThanOrEqual(lo);
      expect(luminance(f)).toBeLessThanOrEqual(hi);
    });
  }

  /**
   * A butt's connectors (bc, the plan's §5): what WCAG 1.4.11 asks of the lines that say how sure
   * a place is. Blended here as the canvas blends them, with nothing rounded: source over
   * destination in sRGB, and a translucent body twice, since three draws its back faces and then
   * its front ones.
   */
  describe("a butt's connectors", () => {
    type RGB = readonly [number, number, number];
    const rgb = (c: number): RGB => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
    const over = (under: RGB, c: RGB, a: number): RGB => [
      under[0] + (c[0] - under[0]) * a,
      under[1] + (c[1] - under[1]) * a,
      under[2] + (c[2] - under[2]) * a,
    ];
    const lum = (c: RGB) => {
      const ch = (v: number) => {
        const x = v / 255;
        return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * ch(c[0]) + 0.7152 * ch(c[1]) + 0.0722 * ch(c[2]);
    };
    const ratio = (a: RGB, b: RGB) =>
      (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
    /** The least contrast a line of this ink has with what it is drawn over. */
    const least = (ink: number, under: readonly RGB[]) =>
      Math.min(...under.map((u) => ratio(over(u, rgb(ink), CONNECTOR_EDGE_ALPHA), u)));
    /**
     * The least, over what a line is drawn over, of the better of an edge and its casing there: at
     * each spot the line lies over one colour, and the edge or the casing round it must stand out
     * from that one (2026-12-07, call 200).
     */
    const leastPair = (ink: number, casing: number, under: readonly RGB[]) =>
      Math.min(...under.map((u) => Math.max(least(ink, [u]), least(casing, [u]))));

    for (const t of ["dark", "light"] as const) {
      const v = viewTheme(t);
      /** A painted body as it shows: opaque, or one and two translucent layers over each stop. */
      const bodies = (painted: number, translucent: boolean): RGB[] =>
        translucent
          ? v.background.flatMap((bg) => {
              const one = over(rgb(bg), rgb(painted), v.translucent);
              return [one, over(one, rgb(painted), v.translucent)];
            })
          : [rgb(painted)];

      /** Its bodies: one for each thing a connector or fastener is made of (2026-12-07). */
      const metals = Object.entries(v.body.metal);

      it(`${t}: has a colour for each metal, the solid edge, the dashed one and its other ink`, () => {
        expect(metals.map(([m]) => m).sort()).toEqual([
          "aluminium",
          "aluminium-black",
          "stainless",
          "steel",
          "zinc-plated",
        ]);
        for (const c of [
          ...metals.map(([, c]) => c),
          v.edge.connector,
          v.edge.assumed,
          v.edge.otherInk,
        ]) {
          expect(c).toBeTypeOf("number");
        }
        // One neutral ink for both (the owner's call, 2026-12-07): an assumed edge differs by its
        // dashes and its faint body, not by a tint.
        expect(v.edge.assumed).toBe(v.edge.connector);
      });

      it.each([
        ["solid", "connector"],
        ["dashed", "assumed"],
      ] as const)(
        `${t}: a %s edge, or the casing it lies on, stands 3:1 off both backgrounds and its body, whatever its metal`,
        (_, edge) => {
          // A metal is drawn in its bar finish's tone (the owner's call, 2026-12-07), light or dark,
          // so no one ink stands off them all: the view takes the ink the body asks for, and the
          // casing under it is the other one, as on the bars. The two stand 3:1 apart, and one of
          // them 3:1 off whatever lies under, body or background.
          const own = v.edge[edge];
          for (const [metal, body] of metals) {
            for (const translucent of [false, true]) {
              const ink = connectorInk(v, [own], body, translucent);
              const casing = casingInk(v, ink, own);
              expect(contrast(ink, casing), metal).toBeGreaterThanOrEqual(3);
              for (const under of [bodies(body, translucent), v.background.map(rgb)]) {
                const best = leastPair(ink, casing, under);
                expect(
                  best,
                  `${metal}, ${translucent ? "translucent" : "opaque"}`,
                ).toBeGreaterThanOrEqual(3);
              }
            }
          }
        },
      );

      // Not every state: hover over an item's colour is in the dark theme's own test below.
      it(`${t}: its edges, or their casings, stand 3:1 off its body selected or hovered in its own colour, picked by a tool, as context, with no swatch, and at rest in each item's colour`, () => {
        const swatches = [...SWATCHES[t]];
        expect(swatches.length).toBe(9);
        const painted: Record<string, number> = {
          ...Object.fromEntries(
            metals.flatMap(([m, c]) => [
              [`${m} selected`, mix(c, v.selection, MIX.selected)],
              [`${m} hovered`, mix(c, v.hover, MIX.hover)],
            ]),
          ),
          picked: v.tool,
          context: v.body.context,
          "no swatch": v.body.neutral,
          ...Object.fromEntries(swatches.map((c, i) => [`by item ${i}`, c])),
        };
        for (const [state, colour] of Object.entries(painted)) {
          for (const translucent of [false, true]) {
            for (const own of [v.edge.connector, v.edge.assumed]) {
              const inks = state === "selected" ? [v.edge.selected, own] : [own];
              const ink = connectorInk(v, inks, colour, translucent);
              const under = bodies(colour, translucent);
              const best = leastPair(ink, casingInk(v, ink, own), under);
              expect(
                best,
                `${state}, ${translucent ? "translucent" : "opaque"}`,
              ).toBeGreaterThanOrEqual(3);
            }
          }
        }
      });
    }

    /**
     * The least contrast an ink has with a painted body as the app counts it (`connectorInk`):
     * with its own `mix` and `contrast`, which round each blend to a colour.
     */
    const appLeast = (
      v: ViewTheme,
      ink: number,
      painted: number,
      translucent: boolean,
      alpha = CONNECTOR_EDGE_ALPHA,
    ): number => {
      const under = translucent
        ? v.background.flatMap((bg) => {
            const one = mix(bg, painted, v.translucent);
            return [one, mix(one, painted, v.translucent)];
          })
        : [painted];
      return Math.min(...under.map((u) => contrast(mix(u, ink, alpha), u)));
    };

    it("dark: hovered in any colour, its edges take the first ink that reaches 3:1, or else the best", () => {
      // The inks the app offers a hovered edge are its own, then the other ink. Hover over an
      // item's colour can leave both short of 3:1 (the note's known limits).
      const v = viewTheme("dark");
      const tones = [
        ...Object.values(v.body.metal),
        v.body.context,
        v.body.neutral,
        ...SWATCHES.dark,
      ];
      let first = 0;
      let best = 0;
      for (const tone of tones) {
        const painted = mix(tone, v.hover, MIX.hover);
        for (const translucent of [false, true]) {
          for (const [edge, own] of [
            ["solid", v.edge.connector],
            ["dashed", v.edge.assumed],
          ] as const) {
            const inks = [own, v.edge.otherInk];
            const counts = inks.map((ink) => appLeast(v, ink, painted, translucent));
            const reaches = counts.findIndex((c) => c >= 3);
            const expected =
              reaches >= 0 ? inks[reaches] : inks[counts.indexOf(Math.max(...counts))];
            if (reaches >= 0) first++;
            else best++;
            const what = `${tone.toString(16)}, ${translucent ? "translucent" : "opaque"}, ${edge}`;
            expect(connectorInk(v, [own], painted, translucent), what).toBe(expected);
          }
        }
      }
      // Both paths are taken, so each is tested: 16 colours, opaque and translucent, two edges.
      expect(first + best).toBe(64);
      expect(first).toBeGreaterThan(0);
      expect(best).toBeGreaterThan(0);
    });

    it("dark: draws its edges whole, which an item's colour on a translucent body needs", () => {
      // connectorInk's own count, at rest in an item's colour: at a bar's outline opacity, 0.85,
      // the best ink falls short of 3:1; whole, it reaches it.
      const v = viewTheme("dark");
      const painted = 0xd8cf72;
      expect(SWATCHES.dark).toContain(painted);
      // Measured with the neutral inks of 2026-12-07 (the designer review had 2.697 and 3.1126).
      for (const [own, at85, whole] of [
        [v.edge.connector, 2.6844, 3.0937],
        [v.edge.assumed, 2.6844, 3.0937],
      ] as const) {
        const best = (alpha: number) =>
          Math.max(...[own, v.edge.otherInk].map((ink) => appLeast(v, ink, painted, true, alpha)));
        expect(best(0.85)).toBeCloseTo(at85, 4);
        expect(best(1)).toBeCloseTo(whole, 4);
        const ink = connectorInk(v, [own], painted, true);
        expect(appLeast(v, ink, painted, true)).toBeGreaterThanOrEqual(3);
      }
    });

    it("tries its own ink first, so on a body that both inks stand 3:1 off, it takes its own", () => {
      // A synthetic body colour, a mid grey: no theme paints one. The theme's bodies in the tests
      // above never let both inks reach 3:1, so they can't show which is tried first. The own ink
      // is the theme's edge ink, so it comes first. Opaque only: on a translucent
      // body no colour tried, in steps of 3 per channel, lets both reach 3:1.
      const body = 0x757575;
      const v = viewTheme("dark");
      for (const own of [v.edge.connector, v.edge.assumed]) {
        // The case pins the order only while both inks reach 3:1.
        expect(appLeast(v, own, body, false)).toBeGreaterThanOrEqual(3);
        expect(appLeast(v, v.edge.otherInk, body, false)).toBeGreaterThanOrEqual(3);
        expect(connectorInk(v, [own], body, false)).toBe(own);
      }
    });

    it("counts a translucent body as one layer and as two, where only two change the ink", () => {
      // A synthetic body colour, nearly white: no theme paints one. Today's colours give the same
      // ink with one layer as with both, so none of them can show that both are counted.
      const body = 0xf0f0f0;
      const v = viewTheme("dark");
      const { connector: pale, otherInk: dark } = v.edge;
      const one = v.background.map((bg) => over(rgb(bg), rgb(body), v.translucent));
      const two = one.map((under) => over(under, rgb(body), v.translucent));
      // Its own pale edges show on every one-layer body, but not on every two-layer one.
      expect(least(pale, one)).toBeGreaterThanOrEqual(3);
      expect(least(pale, two)).toBeLessThan(3);
      // The other ink shows on them all, so it is the one to draw with.
      expect(least(dark, one)).toBeGreaterThanOrEqual(3);
      expect(least(dark, two)).toBeGreaterThanOrEqual(3);
      expect(connectorInk(v, [pale], body, true)).toBe(dark);
    });

    /**
     * The casing (WCAG 2.2, 1.4.11): an edge's ink is chosen against its body, not the bars it runs
     * along, and over a bar of its own lightness it fades (the designer review: 1.14:1 to 1.47:1).
     * So each edge has a line of the opposite ink under it, wider on both sides. No one colour
     * stands 3:1 off both a light finish and a dark one, so over each finish it is the edge or its
     * casing that does; and the edge always stands 3:1 off its casing, which it lies on. From the
     * tokens: lighting changes the shades drawn.
     */
    for (const t of ["dark", "light"] as const) {
      const v = viewTheme(t);
      const finishes = { anodised: v.body.anodised, black: v.body.black, steel: v.body.steel };
      it.each([
        ["solid", v.edge.connector, v.edge.connector],
        ["dashed", v.edge.assumed, v.edge.assumed],
        ["solid, in the other ink", v.edge.otherInk, v.edge.connector],
        ["dashed, in the other ink", v.edge.otherInk, v.edge.assumed],
      ] as const)(
        `${t}: a %s edge or its casing stands 3:1 off every bar finish, and the edge 3:1 off its casing`,
        (_, ink, own) => {
          const casing = casingInk(v, ink, own);
          expect(casing).not.toBe(ink);
          expect(contrast(ink, casing)).toBeGreaterThanOrEqual(3);
          for (const [finish, bar] of Object.entries(finishes)) {
            const best = Math.max(contrast(ink, bar), contrast(casing, bar));
            expect(best, finish).toBeGreaterThanOrEqual(3);
          }
        },
      );
    }

    it.each([
      // The review's four (theme, edge, finish), where the edge alone stood 1.14:1 to 1.47:1; with
      // the neutral inks of 2026-12-07 (the owner's call), 1.37:1 to 1.46:1, measured.
      ["dark", "assumed", "anodised", 1.46],
      ["dark", "connector", "anodised", 1.46],
      ["light", "assumed", "black", 1.37],
      ["light", "connector", "black", 1.37],
    ] as const)(
      "%s: a %s edge over %s bars, %f:1 alone, has a casing that stands 3:1 off them",
      (t, edge, finish, alone) => {
        const v = viewTheme(t);
        const ink = v.edge[edge];
        expect(contrast(ink, v.body[finish])).toBeCloseTo(alone, 2);
        const casing = casingInk(v, ink, ink);
        expect(contrast(casing, v.body[finish])).toBeGreaterThanOrEqual(3);
        expect(contrast(ink, casing)).toBeGreaterThanOrEqual(3);
      },
    );

    /**
     * An assumed body's fill (the review's second cue for "assumed" that isn't colour): fainter than
     * a placed box's, so the two differ by their whole body and not only by a 1 px dash. The owner's
     * call of 2026-12-07 draws a bracket in its bar finish's tone, and a light finish over the light
     * background can't step 1.15:1 at any opacity worth the name, so the cue is the opacity alone:
     * a share of a translucent body's, the same for every metal, with the dashed edge and its
     * casing carrying the outline. Where the body is dark enough, each step still shows 1.15:1.
     */
    it.each(["dark", "light"] as const)(
      "%s: an assumed body is fainter than a placed box by its opacity, whatever its metal",
      (t) => {
        const v = viewTheme(t);
        const faint = ASSUMED_FILL * v.translucent;
        expect(ASSUMED_FILL).toBeGreaterThan(0);
        expect(faint).toBeLessThan(v.translucent);
        // The black finish, which the old rule was made for, still steps on the dark background.
        if (t === "dark") {
          const body = rgb(v.body.metal["aluminium-black"]);
          const filled = (bg: number, opacity: number) =>
            over(over(rgb(bg), body, opacity), body, opacity);
          for (const bg of v.background) {
            expect(ratio(filled(bg, faint), rgb(bg))).toBeGreaterThan(1);
            expect(ratio(filled(bg, v.translucent), filled(bg, faint))).toBeGreaterThan(1);
          }
        }
      },
    );
  });

  it("leaves the export's palette as it was (D-UX-24)", () => {
    expect(EXPORT).toMatchObject({
      background: 0x1b1f24,
      anodised: 0xb9c3cd,
      black: 0x3a3f46,
      steel: 0x8d949c,
      edge: 0x15181c,
    });
  });

  /**
   * The owner's call of 2026-12-07: a connector "should not have purple color and it should look
   * like the real thing". No body colour of either theme, nor any of the export's, is a purple: a
   * hue from 240° to 330° with any saturation to speak of: the retired bodies were 0x625a86 (251°)
   * and 0x9a94c8 (247°). A metal is a grey, or nearly one.
   */
  it.each(["dark", "light"] as const)(
    "%s: paints no body purple, and every metal nearly grey",
    (t) => {
      const hsl = (c: number) => {
        const [r, g, b] = [(c >> 16) & 255, (c >> 8) & 255, c & 255].map((x) => x / 255) as [
          number,
          number,
          number,
        ];
        const hi = Math.max(r, g, b);
        const lo = Math.min(r, g, b);
        const l = (hi + lo) / 2;
        const d = hi - lo;
        const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
        const h =
          d === 0
            ? 0
            : hi === r
              ? (60 * ((g - b) / d) + 360) % 360
              : hi === g
                ? 60 * ((b - r) / d) + 120
                : 60 * ((r - g) / d) + 240;
        return { h, s };
      };
      const purple = (c: number) => {
        const { h, s } = hsl(c);
        return s > 0.15 && h >= 240 && h <= 330;
      };
      const v = viewTheme(t);
      const { metal, ...rest } = v.body;
      const all = {
        ...rest,
        ...metal,
        ...EXPORT,
        ...Object.fromEntries(Object.entries(METAL).map(([k, c]) => [`export ${k}`, c])),
      };
      for (const [name, c] of Object.entries(all))
        expect(purple(c), `${name} #${c.toString(16)}`).toBe(false);
      for (const [name, c] of Object.entries({ ...metal, ...METAL })) {
        expect(hsl(c).s, name).toBeLessThan(0.25);
      }
    },
  );

  /**
   * The owner's call, second round (2026-12-07): an aluminium bracket is the same metal as the
   * profile it holds, so it is drawn in the very tone a bar of that finish gets (`finishTone`):
   * aluminium as anodised, black aluminium as black, plain steel as steel. Zinc plate and
   * stainless are neutral greys, with no blue cast; the export follows the same rule with its own
   * palette. And the edge inks are neutral too: no lavender, pink, indigo or plum.
   */
  describe("the real metals (second round)", () => {
    const sat = (c: number) => {
      const [r, g, b] = [(c >> 16) & 255, (c >> 8) & 255, c & 255];
      return (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
    };
    it.each(["dark", "light"] as const)("%s: a bracket's metal is its bar finish's tone", (t) => {
      const v = viewTheme(t);
      expect(v.body.metal.aluminium).toBe(v.body.anodised);
      expect(v.body.metal["aluminium-black"]).toBe(v.body.black);
      expect(v.body.metal.steel).toBe(v.body.steel);
      for (const m of ["zinc-plated", "stainless"] as const) {
        expect(sat(v.body.metal[m]), m).toBeLessThanOrEqual(2 / 255);
      }
    });

    it("the export's metals are its finishes' tones, and its zinc and stainless neutral", () => {
      expect(METAL.aluminium).toBe(EXPORT.anodised);
      expect(METAL["aluminium-black"]).toBe(EXPORT.black);
      expect(METAL.steel).toBe(EXPORT.steel);
      for (const m of ["zinc-plated", "stainless"] as const) {
        expect(sat(METAL[m]), m).toBeLessThanOrEqual(2 / 255);
      }
    });

    it.each(["dark", "light"] as const)("%s: every connector edge ink is a neutral", (t) => {
      const { connector, assumed, otherInk } = viewTheme(t).edge;
      for (const [name, c] of Object.entries({ connector, assumed, otherInk })) {
        expect(sat(c), `${name} #${c.toString(16)}`).toBeLessThanOrEqual(2 / 255);
      }
    });
  });

  it("mixes in sRGB", () => {
    expect(mix(0x000000, 0xffffff, 0.5)).toBe(0x808080);
    expect(mix(0xc4cbd2, 0xffa133, 0)).toBe(0xc4cbd2);
    expect(mix(0xc4cbd2, 0xffa133, 1)).toBe(0xffa133);
  });
});
