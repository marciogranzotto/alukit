# The CT38 boxes, and what `lock update` says (2026-12-04)

Six of Forseti's CT38 corner brackets get the box, planes and holes their sources print, so they
are placed and drawn on a butt like the CT100s. A connector's box is also its body when it is
placed as a part, where it can move an access hole to another face of a bar, so `lock update` now
says what a refresh does to the machining and to derive's diagnostics. Design draft 2.3, "The CT38
boxes"; calls 182 to 184. Labels: **printed** (the catalogue, `catalogo_forsetiA4.pdf`, page
given), **read** (the shop snapshot of 2026-11-26, or the code), **measured** (a run, named).

## Decisions

1. **The six, and from what.** p. 33 prints one lettered section for its whole table, legs of 38 ×
   38, and per code A and B (each leg's hole from the heel: the standing leg's and the base leg's),
   C and D (their diameters) and E (the width); its front view draws each hole on the width's
   centre line (printed). The rows used: CT38-03 25, 25, 6, 6, 15; CT38-06 25, 25, 6, 6, 28;
   CT38-07 25, 25, 7, 7, 28; CT38-08 25, 25, 9, 9, 28; CT38-09 20, 20, 7, 7, 28 (printed, read
   again from the page's text positions and by eye on a render). Each item is a box
   `[[0, -E/2, 0], [38, E/2, 38]]` with the heel at its origin, a base mount (normal −z, hole at B,
   Ø D) and a standing mount (normal −x, hole at A, Ø C): no shape, no fastener set, no estimate.
   The data is in `families/connectors.json` (layer 2, by hand, with a provenance note per item),
   and the importer's `MODELLED_CONNECTORS` lists p. 33 for each, so its `docs` cite the page and
   its note no longer says it has no mounting model. The `fits` are unchanged.
2. **CT38-09-PP is the CT38-09 row.** The catalogue doesn't name it. Its own shop page prints, for
   base 40, A 20, B 20, C 7, D 7 and names it 38x38x28, and its photo shows the same bracket, black,
   one hole in each leg (read). So it takes that row's data, and its note says the link is read from
   the shop (owner's decision; call 183).
3. **`lock update` reports, and writes** (owner's decision; call 182). With the lock's diff it
   prints the refresh's effect: cut lengths as before, each operation on a bar that is added,
   removed or moved, and derive's diagnostics that come or go. `--json` adds `machining` and
   `diagnostics` beside `cut` (`alukit.lockdiff/1`, additive). Through a server the `lockUpdate`
   step's info carries the same, so the CLI prints what the step did rather than deriving again.
   Refusing to write without a flag was the other choice; cut changes were only ever reported, and
   the dry run shows the effect first. The effect is `src/core/lock/effect.ts`, its words
   `effect-text.ts`.
4. **How a moved operation is told** (call 184). Bar by bar, an operation the refresh leaves as it
   was is not listed. Of the rest, one is paired with one of the same kind, size and maker (the
   connection that generates it) in their order on the bar: that pair is one `changed` line, where
   it was and where it is. What is left is `removed` or `added`. Positions are the cut list's, from
   a named end's long point, so a cut length that moves can move a hole measured from end b too,
   which is what the shop reads. Bars marked context count, as their machining is made in place.
   Diagnostics are compared whole, so one whose words change is one removed and one added.
5. **The app's fix tells it in a notice that waits** (call 184). The problems' "Update the price…"
   fix runs `lockUpdate` for one item; after it, a non-empty effect is told in a toast that stays
   until dismissed, with Copy and the places it names to select (`Notice.keep`). The problem row
   that offered the fix can go with the update, so the row can't hold it. The words load only when
   there is an effect to tell, so the app's startup loads nothing more (design §8, "Code loading").
6. **What a box does to a CT38 part** (§4.7, §5.1; `src/core/derive/ct38-parts.test.ts`, each case
   derived with the box and with the geometry taken out of the lock, **measured**). It covers an
   access hole's mouth: CN40-01's hole on a post moves from +y to −y where a CT38-09 sits on +y at
   20; where every face is covered it is an error, and where the one left is covered by a part
   placed after assembly, the warning that it cannot be re-tightened. A pattern's copy covers as
   its template does. It can be a face connection's layer and a butt's through member, where both
   were errors. It counts in `bbox()`, which had no extent while it had no box. Mirror keeps the
   item, as the box is symmetric about its mount. A part on a face station, at a pose and rolled
   lands where it did, now on its mount datum, which is at the heel, its frame's origin. **The box
   stands for the part**: where only the empty corner between its legs is in front of a mouth, the
   hole moves all the same. A shape would leave that corner clear, but nothing reads a shape for
   covers, and no CT38 has one: its standing leg isn't printed.
7. **What moved, and what didn't.** The rebuilt catalog differs from the one before in those six
   items alone, each by its `docs` and its note (**measured**: the importer run offline on the
   2026-11-26 snapshot, every generated file compared). The golden cases and fixtures use the test
   catalogs, and none of their diagnostics moves (**measured**). The start card's default frame, 600
   × 400 × 800 of PF40-01 with CT38-06, places its 16 brackets as boxes; its bars, butts,
   diagnostics, fastenings, hardware, parts and pieces are byte for byte what they are with the
   item's geometry taken out of the lock, and with a 400 shelf 8 more are assumed (**measured**,
   `src/cli/ct38-frame.test.ts`).
8. **Left for later.** CT38-10: the shop sells it only for tabletops, and its two sources give its
   legs the other way round. CT38-11-4 and CT38-11-24: p. 33's row CT38-11, waiting for the choice
   of their base 45 grooves, with CT38-08's base 45 Parafuso groove. The CT75s, and every true L
   shape, which needs a measured part.
