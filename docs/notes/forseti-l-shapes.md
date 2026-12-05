# Forseti's brackets as L shapes, the base 45 fits, and four more pins (2026-12-04)

Follows [`ct38-boxes.md`](ct38-boxes.md). The two packs of CT38-11 and the three CT75s get their
printed boxes, and CTP01-01 its box from the vendor's own drawing; CT38-08 and CT38-11 fit base 45
parafuso as well as básico; sixteen brackets are drawn as L shapes from the vendor's drawings,
which needs a solid chamfer in a shape; and the quick connectors for bases 30, 45 and 50 get their
heads. Design draft 2.3, "Forseti's L shapes"; calls 185 to 190. Labels: **printed** (the
catalogue, `catalogo_forsetiA4.pdf`, page given, or a size printed on a shop drawing), **read** (the
shop snapshot of 2026-11-26, or the code), **measured** (read off a drawing or run, method given).

## The sources

- **The catalogue's vector figures.** p. 33's CT38 section, p. 34's CT75 section, p. 31's CTP01-01
  and p. 24's pin are drawn as vector paths, so their end points are exact: each is scaled by a
  size printed beside it and checked on the others it prints. Read with PyMuPDF's `get_drawings`.
- **The shop's drawings.** Some variations' pictures are dimensioned drawings named by their SKU,
  639 × 632 px. Ten were read: CN30-01, CN30-01R, CN40-01, CN45-01, CN50-01-1, CT100-388,
  CT100-788, CT38-06, CT75-07-1 and CTP01-01 (fetched 2026-12-04; kept in the gitignored cache
  with their URLs and hashes, as the importer's README says). Each is raster: a line's place is its
  darkness-weighted centre, ±0.5 px, and the scale comes from a printed size's extension lines.
- No CAD file of any connector is published (read: the shop's media library).

**The rule** (call 191, decision 9, which reverses call 188): a size measured to scale on the
vendor's own vector drawing, scaled by a size printed on it and agreeing with every size it prints
to about 0.05 mm, is **measured** (`meas`): a sourced value, with its range and a note naming the
page and the scaling size. A size read off a raster picture with a wide range is an **estimate**
(`est`). A shape whose every size is printed or measured is `parametric`, drawn as plain metal like
the bars; one with any estimate is `estimated`, drawn hatched. Hatching is for genuine guesses only.
So the CT38s, the CT75s and CTP01-01 are `parametric`, and the CT100s and the pins' read head
heights are estimates.

## Decisions

1. **CT38-11-4 and CT38-11-24** (call 185). p. 33's row CT38-11 prints A 22.5, B 22.5, C 9, D 9,
   E 28, and the shop's base 45 text the same A to D for perpendicular assembly (read). The two ids
   are one part: the shop's variations differ by the pack, 4 or 24, and by the use their attribute
   names. Both stay, as each is sold, with the row's box `[[0, -14, 0], [38, 14, 38]]`, a base mount
   with Ø9 at 22.5 and a standing mount with Ø9 at 22.5, and a note that they are packs of one part.
2. **Base 45 fits** (call 186). Base 45 comes in two systems, básico (canal 10) and parafuso (canal
   8), and a variation's "Base 45" names neither, so the importer read básico alone. A new reviewed
   table, `FITS_BY_ITEM` in `tables.py`, gives CT38-11 both, as the shop's text names "45x45 Básico
   Parafuso" and "45x90 Básico Parafuso", and CT38-08 base 45 parafuso too, as one of its kits is
   for it (CT38-08-K45P). It is fixed in the importer, never in placement; a connector whose `fits`
   come from a reviewed table now says so in its note (CBF40-01's said its came from its name).
3. **CT75-05, -06 and -07** (call 187). p. 34 prints legs 75, A 60 on both legs, B 28, 28, 43 and
   C 7, 9, 9; its front view draws one hole in each leg, and the photo, shared by the three, shows
   one in each. Its text says "Disponível com 2 ou 4 furos", but the shop sells no choice of holes
   (read: the variations differ by the screw alone). So each has one hole per leg, Ø C at 60, in a
   box 75 × B × 75, and its note says what the text says.
4. **CTP01-01.** p. 31 prints 25,40 × 25,40, the width 28, 3,18 thick and Ø7 through at 15 on the
   standing leg; its own shop drawing prints the base leg's hole at 15,00 too (printed), and p. 31's
   vector puts it at 15.01 (measured). So it is a box with one Ø7 hole at 15 on each leg.
5. **A solid chamfer in a shape** (call 189). CT38's inside corner is solid metal up to a 45° face
   with rounded ends; drawn without it, an angle would leave out about 18 mm² of a 432 mm² section.
   So a shape may have `chamfer`: `base_at_mm` and `stand_at_mm` where its face leaves the two legs'
   inner faces (as a strut's outer face does), and optional `r_mm`, the radius that blends each end
   into its leg. It and a strut can't both be given (the check names `shape/chamfer`). It is part of
   the outline and makes no opening, so the mesh, the GLB, the edges and the pictures draw it with
   no change of their own. Its rules: each end past the other leg's face and not past its own flat
   face, like a strut's; the blends, r·tan(φ/2) along each face for an end that turns φ, together no
   longer than the chamfer and neither past its leg's flat face. Each blend is drawn in 2 chords, so
   both together turn the 90° a tip turns in 4, which keeps the most an angle takes under the bracket
   lattice's budget (bc §6: 1,344 × 104 triangles); a chord of a 45° chamfer's blend turns 22.5°,
   under the 30° that draws an edge.
6. **Sixteen L shapes** (call 188, then 191). The values, and how each was read; a "measured" one
   off a vector drawing is `meas`, one off a raster drawing `est`:

   | Brackets | Value | Source | Range |
   |---|---|---|---|
   | CT38 × 8 | base 6, tip radius 4 | printed p. 33 | |
   | | stand 6.0 | measured, p. 33's vector (inner face at x 6.01), 2.4947 pt/mm from the printed 38 | 5.95–6.05 |
   | | chamfer at 12.0 and 12.0 | measured: its face is x + z = 18.0 from (7.17, 10.83) to (10.82, 7.16) | 11.95–12.05 |
   | | blend radius 4.0 | measured: arcs 4.00 and 4.01 about their centres | 3.9–4.1 |
   | CT75 × 3 | stand 5.00, strut 3.50 | printed p. 34 | |
   | | base 5.0 | measured, p. 34's vector (inner face at z 5.01), 1.4268 pt/mm from the printed 75,00 | 4.95–5.05 |
   | | tip radius 1.5 | measured: both tips 1.49–1.51 | 1.45–1.55 |
   | | strut at 50.0 and 50.0 | measured: its outer face is x + z = 55.0; its inner face 3.49 nearer | 49.95–50.05 |
   | CT100-286, -388 | base 8, strut 8 | printed p. 34 and the CT100-388 drawing | |
   | CT100-788, -888 | base 8.1 | measured on the CT100-788 drawing, 2.111 px/mm from its printed 100,00 | 7.5–8.7 |
   | CT100 × 4 | stand 8.0 | measured: 8.09 on CT100-388's drawing, 7.91 on CT100-788's | 7.4–8.6 |
   | | strut's outer face x + z = 87.9 | measured: 87.65 on CT100-388's (75 rows), 88.17 on CT100-788's (61 rows) | ±0.9 |
   | CTP01-01 | stand 3.18 | printed p. 31 | |
   | | base 3.18 | measured, p. 31's vector (3.175), 3.2507 pt/mm from the printed 25,40 | 3.16–3.20 |

   The CT38s share p. 33's one section for the table; the one drawn has CT38-10's holes, which
   doesn't change its section. CT75-07's shop drawing prints the same 5,00, 3,50, 60 and 75 as
   p. 34. CT100-286's and -888's own drawings weren't read: each shares its page's section, as the
   page draws one for both codes. The printed base of CT100-388, 8,00, reads 7.7 between its outline
   lines and 7.9 between its extension lines on the same drawing, which is why the CT100 ranges are
   wide. Left out, and each item's note says so: the mounting faces' 0.3 reliefs and the grooves
   beside the holes (CT38, CT75, CT100), the small blends where a strut meets the legs (CT75), the
   CT100s' tips, the round channel near their heel and their opening's large blends.
7. **Four more pins** (call 190). p. 24 prints each head's diameter and neck (A and B); the head's
   height and dome come from each code's shop drawing:

   | Pin | Head | Neck | Height | Dome radius | From |
   |---|---|---|---|---|---|
   | CN30-01 | 13.5 | 8 | 3.5 (3.35–3.65) | 10.4 (10.1–10.7) | its drawing, 6.147 px/mm from its printed 42,00: 3.50 |
   | CN30-01R | 13.5 | 8 | 3.5 (3.35–3.65) | 10.4 (10.1–10.7) | its drawing, 6.086 px/mm: 3.48 |
   | CN45-01 | 18 | 10 | 4.0 (3.7–4.3) | 17.9 (17–19) | its drawing, 3.405 px/mm from its printed 26: 4.01 |
   | CN50-01 | 18 | 7.8 | 4.48 (3.7–4.7) | 17.5 | CN40-01's, as the same part |

   CN50-01 is CN40-01: p. 24 gives the two the same row, and the shop sells both from one page with
   one drawing. CN40-01 keeps its 4.48 from p. 24's vector pin, and its range widens to 3.7–4.7 to
   hold what the shop's drawings give, 4.07 (CN40-01's) and 3.93 (CN50-01's). The CN30 drawings
   show a dome that stops at a flat top; a pin's head here is a full cap, so it is the cap through
   the rim's edge and the top (the drawn arc fits 9.5). No access hole is added for these: its depth
   for bases 30, 45 and 50 isn't read, so no machining changes.
8. **The printed 25.** The shop's drawing of CN40-01 and CN50-01 prints 25 from the cross bush's
   axis to the head, and CN45-01's 26: its extension line comes down from the head's flat underside,
   not its top (measured: at 200.35 px against the underside at 200.2 and the top at 214.0 on
   CN40-01's; 174.90 against 174.97 on CN50-01's; 158.65 against 158.5 on CN45-01's). In a joint,
   AluKit has the bush 25 from the butting bar's end face (the shop's and the machining article's
   "25 mm from the profile's face", CN40-01's `from_end_mm`) and the head's underside on the lips,
   their thickness further in (3.79 for base 40's groove), so 28.79 from the bush's axis. The two
   don't contradict each other, as the set screw draws the pin in, but the drawing's 25 isn't a
   joint's length: it is shorter than the joint's by the lip, and AluKit uses no axis-to-head length.
9. **Measured is not estimated** (call 191, the owner's, after seeing the CT38s hatched; it reverses
   call 188). A size measured to scale on a page's vector drawing, which agrees with every size
   the drawing prints to about 0.05 mm, is `meas`: sourced, with its range and a note that starts
   "measured on p. NN's vector drawing, ±U mm" and gives the scaling size. The CT38s' standing leg,
   chamfer and its blends, the CT75s' base leg, tips and strut, and CTP01-01's base leg are such
   sizes (45 values), so those twelve shapes are `parametric` and drawn as plain metal. The CT100s'
   sizes, read off raster drawings with ranges of 0.5 to 0.9, and the pins' head heights read off the
   shop's pictures stay `est`, so the CT100s are `estimated` and hatched. A measured value in a shape
   needs its range and its note, as an estimate does (`catalog check` refuses one without); the
   drawing lists such values in `measured`, beside `estimated`. The words still say where each came
   from: the hover says "its shape is sourced, some of its sizes measured on the vendor's drawing",
   the inspector has a "Measured" row with each value, its range and its note, and the catalog
   picture's caption names the measured sizes. The dashed outline of an assumed side is unchanged.
10. **The suggested bracket** (call 192, a coordinator's call). The box frame offers, as one click,
    the bracket that fits the most systems. CT38-08 fits five since decision 2 (`s45-c8` from its
    K45P kits; CT38-06 and CT38-07 have no base 45 kit at all in the snapshot), and CT38-06 four,
    so the start card now suggests CT38-08 where it suggested CT38-06. The rule is kept, with no
    case for one connector: the three are the same 38 × 38 × 28 bracket for M5, M6 and M8, and M8
    suits an 8 mm groove at least as well. The editing scenarios' frame (A1 to A15) is joined with
    CT38-08 now (measured: A1 failed on the suggestion until then).

## What moved

- **Goldens and fixtures: nothing** (measured). `check --json --frozen` on all 65 fixture projects
  (the golden cases among them; none has variants) gives byte-identical output with the sources
  and Forseti catalog files before these changes and after them: 59 exit 0 and 6 exit 1, as
  before. They use the test catalogs, and a frozen check reads its lock.
- **The Forseti catalog** (rebuilt offline from the 2026-11-26 snapshot and the catalogue; every
  generated file compared): only `catalog.json` changes, in 18 items. The `docs` of CT38-06,
  CT75-07, the CT100s, CTP01-01 and the five pins cite their page and the shop drawing read, and
  CT38-11's and CT75-05's and -06's their page; the CT75s', CTP01-01's, CT38-11's and
  the four new pins' notes drop "no mounting model yet"; CT38-08's and CT38-11's `fits` gain
  `s45-c8`, with their reason in the note; CBF40-01's note now says its `fits` come from the
  reviewed parent table. `offers.json` and the sections don't change.
- **Real frames** (measured, `src/cli/ct38-frame.test.ts`, `forseti-brackets.test.ts`,
  `forseti-pins.test.ts`): 600 × 400 × 800 box frames place 16 brackets, `placed parametric` (CT100-388
  `placed estimated`), with no diagnostics: PF40-01 with CT38-06, CT75-06 or CT100-388; PF30-01 with CTP01-01 or CT75-05;
  PF45-11 (base 45 parafuso) with CT38-08, CT38-11-4 or -24, which it couldn't place before; PF45-01
  with CT38-11-4. A shape is for drawing alone: with it taken out of the lock, derive's bars,
  butts, diagnostics, fastenings, hardware, parts and pieces are the same. Pin frames seat 16 heads
  each; PF30-01 with CN30-01 or CN30-01R, and PF45-01 with CN45-01, give 16 warnings, a head bearing
  on 40.7 to 43.7 % of its seat, under F2b's 50 %; PF50-01 with CN50-01 gives none. `lock update`
  reports those warnings as added for a project whose lock still has the old CN30-01, and the
  diagnostics CT38-08's old fits gave on base 45 parafuso as removed.
- **Tests that drew CT100 as a box** now expect its estimated L: hatched, and a ray from above meets
  its strut's face, 37.9 above the rail, instead of the box's top.

## Left for later

- CTA20-01 and CTA20-01P: no source places either hole, and their side walls make a gusset.
- CT75-07 has a base 45 parafuso kit too (CT75-07-K45P), as CT38-08 has; its `fits` still say básico
  alone, waiting for the same decision.
- Plates, end connectors other than the four pins, cubes, splices and hinges: no placement rule.
