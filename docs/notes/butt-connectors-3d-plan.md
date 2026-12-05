# A butt's connectors in 3D: the plan (bc)

*2026-11-30, corrected 2026-12-01. A plan, not a record: its tests, budgets and steps say what was
wanted, not what has been run. Where building it showed a statement here to be wrong, the text now
says what the code does. It is about a v1 limit in design §4.5, "A butt's connector": a bracket,
plate or quick connector was counted, had no position, and was not drawn. The [editing
audit](../ux/editing-audit.md) (row 43, §11 call 2) left it for v1.1; the owner has since asked for
it. Decisions here are cited as **bc 1**, **bc 2** …; the design calls they need are 159–168, and
169 came up in the build (§8). They are in design §14.*

Labels: **measured** (run, with how), **read from code** (file and line at `105bcb9`), **read from
source** (with a link), **inferred**. Measurements came from throwaway scripts kept out of the
repository. They called AluKit's own `derive`, in memory, on the fixtures or on a small project
made with `alukit new` and `alukit lock update` from the built-in catalogs (13 joints, below called
the **worked project**). Other work was running on the machine (load average 15 to 32), so absolute
times are upper bounds and the tests use ratios. Section numbers on their own (§1 to §11) are this
plan's; a section of [`design.md`](../design.md) is always written "design §…", except in code
comments, where § means the design, and in the table of design changes in §8.

## Summary

- A **corner bracket** stands where its item's two mounting faces, the through face and one side of
  the butting bar put it, with every screw hole over a groove and on its bar. A **quick connector**
  stands where derive already seats its head. Every other connector gets a reason, not a pose.
- A bracket is **placed** where the rule can settle its side, or where the user chose one. It is
  **assumed** if its side is a pick, where the rule proves no more, if the only one left may hit a
  member, or if the only one left is beside connectors that don't all fit (§2.4). An assumed
  bracket is drawn with dashed edges, named as assumed, left out of the GLB, and never used to
  settle another bracket. The user fixes a side with `connector_sides`.
- It is **display only**. Counts, cut lists, orders, costs, machining, checks and `bbox()` keep
  their bytes. `derive --json` gains a `connectors` list, and the GLB gains placed connectors.
- **5 of Forseti's 100 connectors** can be placed and drawn from today's data: four brackets as
  their boxes, and one quick connector in part. Five CT38 brackets are candidates, from p. 33's
  printed sizes, and none was added. (*2026-12-04:* they were, with CT38-09-PP: 11 of the 100,
  §1.2.)

## 1. What exists today

### 1.1 The connectors and their geometry

**Measured** (the raw catalog files, merged by id): Forseti has 100 connectors: 36 plates, 23
brackets, 31 end connectors, 3 cubes, 4 splices and 3 hinges. `std` and `ref-hiwin` have none.

| What the catalog gives | Forseti | Which |
|---|---|---|
| A box, datums, two mounts and a `frame` | 4 | CT100-286, -388, -788, -888 |
| A box, datums and one mount | 1 | PLU40-01 |
| Head `dims` and a cross hole in `requires` | 1 | CN40-01 |
| `fits` only | 94 | 35 plates, 19 brackets, 30 end connectors, 3 cubes, 4 splices, 3 hinges |

- The sourced geometry is in `catalogs/forseti/families/connectors.json` (pp. 29, 34 and 35 of the
  vendor's catalogue) and `families/quick-connectors.json` (p. 24). Both are hand-written and
  reviewed; the importer never writes them (**read from source**: `importers/forseti/README.md`).
- **Each CT100's frame is already what placing it needs** (**read from source**: that file). The
  base leg's mount has normal −z and the standing leg's has normal −x. Its origin is at the heel.
- **The test catalogs have 55 connectors, 37 of them recipes, which have no body** (**measured**).
  By catalog: test 3, test-cover 5, test-gen 1, test-geo 3, test-joint 6, test-qc 13, test-seat 3,
  test-stud 10 and test-x 11. Only `test:BRK-40` has two perpendicular mounts. It is no use as a
  clean case: one of its sets puts a tube in the through bar, a `fit` error on a T-slot bar, so it
  gave 672 errors when set on all 672 of the lattice's butts (**measured**). Others give part of
  what a pose needs: PLT-8 has a box and `spacer_mm`; BRK-T and QBRACKET have one −z mount and no
  box; CUBE-40 is a body; the HNG items are pivots; QC40, QC40-CYL and the HC40 family give head
  `dims` and a cross hole.

**What the fixtures use** (**measured**: 59 fixture projects and the 134 patched golden cases,
derived in memory, listing each butt's billed connector items that are not recipes or bodies). **No
fixture or golden puts a two-mount bracket on a butt.** Six base documents bill a connector with a
body on one:

| Document | Connector | Under this plan |
|---|---|---|
| cart, c33 | 1 × PLT-8, on the arm's end, the joint angled | not placed (`no-rule`) |
| G30 | 1 × BUSH-END | not placed (`no-rule`) |
| G31 | 1 × END-AX | not placed (`no-rule`) |
| G47 | 1 × QC40, its head seated | placed |
| G49 | 1 × HC40, its head seated | placed |
| G50 | 2 × HC40 from a recipe, both heads seated | placed |

Some patched golden cases name others (BRK-T, BUSH-END-L, END-AX-T, QC40-CYL, HC40-FACE and
HC40-ACCESS, and QC40 through G46's and G47's recipes). None has a two-mount bracket, and the test
in §7.2 sweeps them all. **The cart's butts will not show brackets**: 18 of its 19 name no
connector. The base frame, brace, ends, move and lattice fixtures have no butt connector
(**measured**).

### 1.2 What the vendor's drawings give

**Read from source**: the catalogue pages, rendered and viewed, and the shop's product text. 78 of
the 100 codes appear in the catalogue's text. The other 22 do not: CCA20-01, CT38-09-PP, CT38-11-4,
CT38-11-24, CTA20-01P, CCN03-01, CCI01-01 to CCI09-01, CN45-04, CN45-06, CN45-07, CA40-02-PP,
PL60-4080, PLU-4045 and PLU20-11. All 100 match a shop product. The cache holds no vendor CAD for a
connector (**measured**: its one CAD file is a profile's). A code in the text is not a complete
drawing:

| Codes | What is printed | Status |
|---|---|---|
| CT38-03, -06, -07, -08, -09, -10 (p. 33) | legs 38 × 38, base leg 6, tip radius R4, width E, and each leg's hole distance and diameter | **5 of these 6 are candidates; none was added.** The bracketed part of CT38-10's catalog name gives only table tops |
| CT38-09-PP, -11-4, -11-24 | none by these codes; the table has -09 and one -11 | 3: settle which row each follows |
| CT75-05, -06, -07 (p. 34) | legs 75, one 5.00 thickness, one hole 60 from the heel on each leg, width, strut 3.50 | 3: the page says "2 or 4 holes" but draws one per leg; settle which is sold |
| CTP01-01 (p. 31) | 25.40 × 25.40 × 28, one 3.18 thickness, Ø7 through, 15 to the hole on one leg | 1: settle the other leg's hole, drawn but not dimensioned (about 15, read by eye) |
| CTA20-01 and the black CTA20-01P (p. 33) | 20 × 20 × 17, both legs 3, slot 6 wide with 3 of travel | 2: the slot's place along the leg must be measured; confirm that -01P is the same part |
| CT100 (pp. 34–35) | legs 100, base leg 8 (p. 34 only: p. 35 doesn't print it), holes at 35 and 90 | already in the catalog; the standing leg's thickness and the strut's place are not printed |
| CN30-01, -01R, CN45-01, CN50-01 (p. 24) | diameters only | no axial length, and the one drawing does not say which code it shows, so CN40-01's measured head height must not be scaled to them |
| CN30-06 and -07, CN40-06 and -07 (p. 26) | pins with a milled head, with lengths | a rectangular head, which `dims` cannot say; later |
| The plates (pp. 27–31) | hole pitch and size on some; others lack an outline, a thickness or both | no placement rule in this version (bc 1) |

- **The CT38's standing leg** isn't dimensioned. Read by eye off the zoomed page, it's drawn as
  thick as the base leg (about 30 px each where 38 mm is about 198 px, so about 5.8 mm, against the
  base leg's printed 6). That suggests about 6. **It isn't a measurement:** a pixel scan couldn't
  confirm it, because the hatching breaks up the edges. Before it's entered, it must be measured on
  the page's drawing, with a range, and checked by a second reader, as CN40-01's head was.
- **CT38, CT75 and CT100 are extrusions**: one profile in the item's x–z plane, swept across the
  width. The CT75's and CT100's diagonal is a strut across the full width, not a side web, so one
  generator draws all three (§4).
- **Three sources must not be used until settled:** p. 27's PL90-S table, whose overall size is
  smaller than its hole pitch; p. 29's dual-base plate table, whose letters don't match its
  drawing and which lists PL45-4080 twice with different values; and the dual-base plates'
  thickness, 2.50 printed against 2.65 in the shop.

**How many connectors can be drawn** (as planned; *2026-12-04*: 21 are drawn on a butt now, the 16
L shapes and 5 pins of [`forseti-l-shapes.md`](forseti-l-shapes.md): all 17 of the first three
rows, and CN30-01, CN30-01R, CN45-01 and CN50-01 from "Everything else"; CTA20-01 and -01P are
not drawn):

| Group | Number | Shown as |
|---|---|---|
| **Today's data** | **5** | CT100 × 4: the box. CN40-01: its head, and its neck as far as the rail's face (partial) |
| **Candidates from p. 33** | **+5** | CT38-03, -06, -07, -08 and -09; none was added. When one is: the box; then its shape, once the standing leg is measured |
| **Print, once one question is settled** | **+7** | CT38-09-PP, -11-4 and -11-24; CT75 × 3; CTP01-01 |
| **After one measurement** | **+2** | CTA20-01 and -01P |
| **Everything else** | **81** | never drawn on a butt by this plan: 36 plates (PLU40-01 among them), 30 end connectors, 5 other brackets (CBF40-01, CCA20-01, CTI20-01, CTI50-01 and CT38-10), 3 cubes, 4 splices, 3 hinges. Where a butt uses one, its inspector gives the reason |

*2026-12-04:* the five candidates from p. 33 were added as boxes, and CT38-09-PP with them: its own
shop page prints the CT38-09 row's sizes, which settled its question. That makes the groups 11, 0,
6, 2 and 81: the brackets CT38-11-4 and -11-24, CT75 × 3 and CTP01-01 are still to settle
([`ct38-boxes.md`](ct38-boxes.md)).

Being able to place an item doesn't make every joint suit it. CT38-10 isn't a candidate. The
bracketed part of its catalog name gives only table tops ("Cantoneira Para: Montagem de Tampo").
The rest of its name, which CT38-09 shares, says table tops or perpendicular mounting. CT38-09's
bracketed part gives both. The catalog's two kits whose codes start with CT38-10 say "(PARA
TAMPO)", but it doesn't list what they contain. Before any candidate's data is added, its use on a
butt must still be confirmed.

### 1.3 How other tools do it

None of their drawings, icons or colours is copied. The look in §5 is AluKit's own.

| Source | What it says | Used for |
|---|---|---|
| [Onshape, mate connectors](https://cad.onshape.com/help/Content/mateconnector.htm) (**read from source**, through a page summary) | local coordinate systems aligned with each other, with a primary-axis flip and quadrant reorientation | mate frames, not bounding boxes; make the remaining choice explicit (bc 2, bc 7) |
| [Vention, connecting parts](https://docs.vention.com/docs/inserting-and-connecting-parts) (**read from source**, through a page summary) | "each connector defining all degrees of freedom of a given part"; arrow keys change the orientation; the part stays transparent until confirmed | an unconfirmed pose must look unconfirmed (bc 6). It says nothing about brackets on its frames |
| [Bosch Rexroth FRAMEpro](https://www.boschrexroth.com/en/us/c/framepro-cad-plug-in/) (**read from source**, through a page summary) | connections "are produced automatically", connectors are placed on profiles, and there is a "connection check" | place from the joint, and say when it does not work |
| [MISUMI FRAMES handbook](https://files.misumi-europe.com/download/handbook/Frames_EN_V12_Handbook_0126.pdf), pp. 2–5 (**read from source**: its text; its pictures were not studied) | "Brackets and other fastening parts are also" placed automatically; blue for a correctly fastened part, orange for a place to align to, red for an error; a triangular mark shows each place a **frame cap** can go, and a click places or removes it | show the valid sides and let the person choose. The marks are for caps, so they are not evidence about brackets. Colour alone is not enough (§5) |
| [Tekla Structures' General tab](https://help.trimble.com/doc/tekla-structures/2024/det_getting_started_general_tab) and [its API](https://developer.tekla.com/doc/tekla-structures/2024/auto-direction-type-property-27182) (**read from source**, through page summaries) | "Up direction" rotates a connection around the secondary part; in the API, `AUTODIR_BASIC` is the default, and `AUTODIR_NA` lets `UpVector` set the direction | an automatic choice with one small override stored on the joint (bc 7) |
| [three.js, `BatchedMesh`](https://threejs.org/docs/pages/BatchedMesh.html) (**read from source**, through a page summary) | for many objects with "the same material but with different geometries" | §6 |
| [WCAG 2.2, 1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html) (**read from source**, through a page summary) | 3:1 for parts of graphics "required to understand the content" | §5 |

**Not read:** MISUMI's separate
[usage manual](https://sg.misumi-ec.com/pr/recommend_category/frames/support/eng_frames_usage_manual.pdf),
which returned 403. How FRAMEpro and MISUMI choose between two equally good bracket sides was not
found. Frames, separating axes and a grid are standard techniques; the rule below is AluKit's own
(**inferred**).

## 2. The placement rule

It runs at the end of stage 4, after every other check, in a new module,
`src/core/derive/connectors.ts`. It reads the trimmed bars, the parts, the butt seats and what
`hardware.ts` counts. It changes none of them. A copy made by a live pattern is derived like any
other joint. `mirror`, `array` and `explodePattern` make real joints, which are then derived too.
`held_by` says what holds a butt's through bar, so it does not move that butt's own connector.

### 2.1 What gets a record

There is one record per bought connector **with a body** that a butt counts:

- the butt's own connector, `qty` times at each butting end;
- each connector that one of its fastener sets holds, once per hole and per unit of the set entry's
  `qty` (`nested`, `hardware.ts:702`).

A joint recipe has no record of its own, though connectors in its sets do. A `through` body has
none either: its pose is already written, and that it is not drawn is a separate limit in design
§4.5 (§9).
Miters, splices, pivots and face connections are outside this plan. **The invariant, which a test
holds:** for every butt, the number of records of an item equals the billed quantity of that item.

Each record goes through the checks below. The first that fails gives its reason:

| # | Reason | When |
|---|---|---|
| 1 | `no-rule` | the item is neither a corner (§2.3) nor a pin (§2.5), or is both; or it is a corner bracket that a fastener set holds. The text says which |
| 2 | `unresolved` | the joint did not resolve: an end with no plane from this butt, or no seat |
| 3 | `body` | the joint is **through** a body, which has no grooves, even when a stack lies between |
| 4 | `end-face` | the joint is **through** a bar's end, which has no grooves, even when a stack lies between |
| 5 | `fit` | the butt's own corner bracket doesn't fit the system of the through bar or of this end's bar, whatever else holds them; or derive says a joined bar isn't held |
| 6 | `lifted` | a corner only: a spacer or a stack lies between the faces, and nothing says whether the bracket bears on it or on the through bar |
| 7 | `angled` | the joint is off square (§2.2) |
| 8 | per kind | a corner: `turned`, `no-side`, `clash`. A pin: `counted`, `no-seat` |

A wrong `connector_sides` entry isn't used. It doesn't remove a pose: the rule chooses as if the
entry weren't there. There is one exception. Valid chosen places that meet each other are
**conflicting**. None of them is drawn. Each is recorded as `clash` and still uses up one of its
end's brackets. On the template, wrong and conflicting entries both get an error, unless an error
on the butt already explains it; a pattern's copies report none (§2.6). No guessed bracket, held
or picked (§2.4), stands in a place that meets a valid saved side. A saved side that isn't valid
keeps nothing away.

### 2.2 The joint's frame

`facePlane(P, f)` gives a bar's side face with its outward normal (`place.ts`). With butting end
`e` of bar K on face F of bar T, as the butt's seat says (`ButtSeat.on`):

- **n** is F's outward normal, and **p_F** is a point of F;
- **τ** is T's axis, `T.frame.t`;
- **k** points from the joint into K: `+K.frame.t` at end a, `−K.frame.t` at end b.

The joint is **square** when the angle between k and n is at most `tol.ang` (0.001°). Otherwise
every connector on it is `angled`, and the text gives that angle to 0.01°. This test uses the
**bar's axis**, not its end cut. `nearFace` (`hardware.ts:873`) compares the cut, so on a 45° brace
it finds a face (§3.3, finding 1).

### 2.3 Corner brackets

**An item is a corner** when, to 1e-9, it has exactly two mounts; one has normal (0, 0, −1) (the
**base**) and the other (−1, 0, 0) (the **standing** leg); each has at least one hole, and **every**
hole of both is on its own mount's plane; and it has a `bbox_mm` with room in it. An item with both
a corner's mounts and a pin's head (§2.5) is `no-rule`. The rule uses the item frame of design §3.2
(+z away from the face it mounts on, +x along the bar it mounts on). It ignores `frame`, which
gives the rating directions. Let `z0` be the z of the base's plane and `x0` the x of the standing
leg's.

**The places.** Every plane and groove line is read on the placed section, so anchors, offsets and
rolls need no case of their own. For each butting side face S in the order **+y, −y, +x, −x**:

1. **The frame.** Let x be S's outward normal. Skip S unless x is parallel or antiparallel to τ
   within `tol.ang`. Then **z = n, x = S's outward normal, y = z × x**. At a square joint x ⊥ z, so
   this is always a proper rotation: a bracket is never reflected at the far end, on a rolled bar
   or in a mirrored copy. With no such S, the reason is `turned`, and the text gives the smallest
   angle from any side's normal to ±τ.
2. **The heel.** Choose the origin O so that `x·O = x·p_S − x0` and `z·O = z·p_F − z0`.
   Translating the mount plane points by O puts both mount planes on their bars' faces.
3. **Across.** Let `G_F` and `G_S` be the y coordinates of the groove centre lines of T's F and K's
   S, read beside the joint. Take each `c` in `G_F` in increasing order. With `h₀` the first base
   hole's y, try `y·O = c − h₀`. Keep it when every base hole has a line of `G_F`, and every
   standing hole a line of `G_S`, at its y within `tol.len`. Merge values that differ by no more
   than `tol.len`, keeping the smaller. A hole is read at its centre; v1 uses no slot travel. The
   bracket isn't centred by guesswork: with a groove on one face only, it has no place.
4. **On the bars.** Each hole, a circle of radius r centred at X on a face with outward normal f,
   must be wholly on its bar. At each of that bar's two end planes (point E, outward normal m):
   `m·(X − E) + r·|m − (m·f) f| ≤ tol.len`. This is how `on-piece.ts:57` measures a hole past a
   cut. **Not** `sa` and `sb`: they are where the cuts cross the design line, not where they cross
   the face (§2.8, case 4).
5. **Clear of members.** The **members** are the other bars and the placed parts with a box, as
   the convex pieces `Covers` already uses. Context counts, since it is there; so do
   `after_assembly` members, since this is about space, not when a tool turns. T and K are left
   out. Through bodies, fasteners and parts with no box are not members (a v1 limit, as in X9).
   - **Pads block.** The base pad is the box's x and y extent from `z0` to `z0 + 0.1`; the standing
     pad is its y and z extent from `x0` to `x0 + 0.1` (`SEAT_DEPTH`, derive's reading depth just
     past a face). A member that goes more than `tol.len` into either pad takes the place.
   - **The box only warns.** If a member goes more than `tol.len` into the rest of the box, the
     place stays, marked `reaches` with the member's id. The box includes the bracket's empty
     corner, so this does not prove a collision.

   Two convex bodies go into each other by more than `tol.len` when their overlap is more than
   that along every separating axis: the face normals of both bodies and the cross products of
   their edge directions. Touching is not overlap.

A place is `(S, across)`. **`across_mm`** is O's offset from the centre line of S's box face, along
the station's `u` on S (design §4.3: the bar's local +x on ±y faces, its local +y on ±x faces).
Places sort by S in the order above, then by increasing `across_mm`. Each pair gives one pose: two
places never give the same body.

If no place is left, the reason is `no-side`, and the text goes through the parallel sides in
order: "no groove lines up", "a hole is past b1's end", "under b15". When a side fails for more than
one reason, the first failed step (3, 4, then the pads) is the one named. A bracket can also be
`no-side` when the end has places: §2.4 says what that means.

### 2.4 Which places the brackets take (bc 5)

A **group** is one connection's own connector at one butting end: `qty` brackets and their places.
In this version, a two-mount connector in a set is `no-rule`. Two places
of different groups **meet** when a pad of one goes into a pad of the other by more than
`tol.len`. Two places of the same group on the same side meet the same way: on a wide face, a
second bracket may not fit beside the first.

1. **Choices.** Valid chosen places (§2.6) that meet each other, in one group or two, are
   conflicting. None of them is drawn. Each uses up one bracket, and gets an error on the template
   (§2.6). Every other valid chosen place is a fact, and removes the free places it meets.
2. **Linked sets.** Groups whose places meet, directly or through other groups, are one linked set.
3. **Rounds.** A group is **forced** when it has free places, but no more than the brackets it
   still needs, and no two places among those and its own conflicting choices meet. In each round,
   the free places of all forced groups become new together. A new place **clashes** if it meets
   another group's new, held, clashed or conflicting place. Otherwise it is **held** if its box
   reaches a member, or **fit** if not. The rounds stop when no group is forced.
4. **The full pass.** In these rounds, both fit and held places remove the free places they meet.
   This pass only finds **contradictory** sets. A set is contradictory if it has a conflicting
   choice or a clash, or if one of its groups that lost a place in this pass now has room for fewer
   brackets than it had after step 1, with only the facts' places removed. These maximums are exact.
5. **The results.** The rounds start again, and only fit places remove others. A contradictory set
   gets only the first round.
6. **Picks.** Groups take turns by connection id, then by the end's place in `ends`. A free place is
   **open** if it meets no conflicting choice, and **usable** if it also meets nothing drawn. Each
   group takes the most usable places that can stand together, up to the number it still needs. It
   prefers places whose boxes reach no member, as long as that doesn't reduce the number.

Facts are `placed` as `chosen`, and fit places as `fit`. Held and picked places are `assumed`. A
held place's `why` is `clearance`. A pick's is `conflict` if the set is contradictory, the group has
no more open places than it needs, and none of those meet each other. Otherwise it is `sides`.

In the results, facts and fit places remove other places. **Held and picked places never do, so a
guess can't make another bracket look certain.** Each round looks at all the groups together, so
neither the order of the document nor the order of the ids affects what is settled; ids only decide
the assumed picks. Each round that continues makes at least one free place fit, held or clashed, so
the rounds stop. While any two of the places that step 3 compares meet, it doesn't force that
group. The rule doesn't search every arrangement, so it may not find every set that can't all fit.
The aim is that, in a set that can all fit, every fit place is in every full arrangement. Generated
layouts with no conflicting choice test this, and don't prove it.

**Brackets left over.** A group's **room** is the places that were still free before any picks and
meet none of its own chosen, conflicting, fit or held places. If one of its places clashed, or if
more places in its room could stand together than it picked (counting no further than it needs),
the brackets left over are `clash`. Otherwise they are `no-side`. Each conflicting choice is
recorded as `clash` too. By itself, it doesn't change the reason for the other brackets of **its own
group**. Another group's can: places that meet another group's conflicting choice still count as
room, so that choice can make the brackets left over `clash`.

So `no-side` means that none of the missing brackets can stand while this end's saved sides stay as
they are. It takes into account the end's certain brackets and all its valid saved sides,
conflicting ones included, and the other groups' fit places and their valid saved sides that don't
conflict. **It doesn't say what a different choice at that end would allow.**

A chosen place keeps `reaches` as a note: the person chose its pose, but not its clearance. After
all this, any two drawn brackets whose boxes go into each other without their pads meeting each
list the other in `reaches`. That is a note too: it changes no status.

So:

- at a square frame's flush corner, the only side is usually the inside one: **placed**;
- at a mid-span T with `qty: 1`, two sides fit: the first is **assumed**, and both are listed;
- the same T with `qty: 2`: both are **placed**, whichever id comes first.

### 2.5 Quick connectors (pins)

**An item is a pin** when its `dims` give a head, `dk_mm` or `dw_mm`, and it isn't also a corner
(§2.3). The body also needs `d_mm` and `k_mm`; derive's slot seat requires `k_mm`, but a far-face
seat does not. A pin without a valid pin shape (§4) is recorded with `fidelity: "none"` and isn't
drawn, **even if it has a `bbox_mm`**. Its pose starts at the centre of its head's bearing face,
and nothing found in the parts read for this says where that point is in its box.

Derive has already seated the head. Under the lips, its bearing face stands the groove's lip depth
below F (`slotSeat`, `hardware.ts:970`). On the far face, it stands where `onFarFace`
(`hardware.ts:939`) puts it. `hardware.ts` hands over that point: placement must not work it out
again, or the drawing could disagree with the machining. It is a step of the same calculation:

- **O** is the centre of the head's bearing face. Under the lips that is Q − lip · n, where Q is
  the joint point on F at the pin's position (`jointPoint`, `hardware.ts:1778`). On the far face it
  is X, the hole's axis where it meets that face. **z = n**: from the head through the rail toward
  the post. The head fills z from −k to 0.
- **x** is the outward normal of the butting side face through which derive drilled this pin's
  cross hole at this end and position. With no such hole the pin is symmetric about its axis, so x
  is K's section +x axis, perpendicular to z at a square joint. **y = z × x**.
- **`neck_mm`** is the distance along z from O to the through bar's face F. Only that much of the
  neck is known. The part past F is in the post's core, and its length isn't printed.

Its reasons are `counted` (more than one pin, of the same item or not, in one place) and `no-seat`
(derive did not seat it, for the reason Problems gives). Two positions are one place when they're
at most `tol.len` apart, and so are positions that others between them link. A pin on an `angled`
joint has no pose even if derive seated its head (§3.3, finding 1). A spacer or stack needs no
separate check, since `jointPoint` already carries the point onto F. Pins take no side, and what
is in their way stays the cross hole's check (X9 and F11).

**What is not drawn.** The sets' screws, nuts, washers and T-nuts stay counts in `hardware`, with
no pose and no body: a bracket's screw has no sourced length, and a T-nut's place along its groove
is not worked out (bc 11). A screw into a tapped end has a head seat in derive, but no sourced
engagement length, so it isn't drawn. **A sleeve** stays a cut piece with its length. Its axis is
its mount hole's, but nothing says where it lies along the axis (a `bore` sleeve fills the bore; a
shorter one could be anywhere in it), and it is inside the bar anyway. Its position stays a limit.

### 2.6 Choosing a side: `connector_sides` (bc 7)

A new optional field on a **butt** only (`src/core/project/schema.ts`, after `hole_faces`):

```ts
/** A side a corner bracket stands on: the butting bar's face, and how far across it. */
export const ConnectorSide = z.union([
  Face,
  z.strictObject({
    face: Face,
    across_mm: z
      .number()
      .describe("the bracket's origin from the face's centre line, along the station's u (§4.3)"),
  }),
]);
/** Per butting end, the sides its brackets stand on; any AluKit still has to choose follow its rule. */
export const ConnectorSides = z.record(EndRef, z.array(ConnectorSide).min(1));
```

`"connector_sides": { "b12.a": ["-x"] }`, or `[{ "face": "+x", "across_mm": 20 }]`.

- **The canonical form** is the bare face when that face has one place, and the object when it
  has more. The app saves a side it sets that way. `fmt` changes neither form: a formatter
  can't tell how many places a face has without deriving. Otherwise it's an ordinary field: its keys
  are sorted as the canonical form sorts any map's, and each list stays in the order written. A
  missing or empty field means AluKit chooses. Existing documents are unchanged and stay valid.
- **The command** is `setConnection` (a merge patch), so undo, `--dry-run`, the server and the log
  already work:
  `alukit do <dir> '{"cmd":"setConnection","args":{"id":"c6","set":{"connector_sides":{"b12.a":["-x"]}}}}'`.
  Setting an end to `null` removes it. The app's edit removes the field with its last end, as
  `holeFacesEdit` does (`src/ui/inspector/connection.ts:100`).
- **Its errors** have code `connection` and the connection as entity. The template reports each
  one once, unless an error on the butt already explains it, and its copies report none (below).
  Each is at the path of what it is about:
  - **`connector_sides`**, the whole field: the butt has no connector, or one that takes no side.
    AluKit then doesn't also report ends that aren't the butt's. If the item can't be found,
    derive's own error is enough. An empty field gives no error.
  - **`connector_sides/<end>`**: the end isn't one of this butt's, or its brackets take no side.
  - **`connector_sides/<end>/<index>`**, one entry: its face's normal isn't along the through bar;
    the face has no place there (with the step that failed, as for `no-side`); `across_mm` matches
    no place within `tol.len`; a bare face has several places (they are listed); an entry repeats
    another; there are more entries than `qty` (only the first `qty` are read); or its place meets
    another chosen place. The index counts from 0 in the **saved** list, unused entries included.

  Errors about one of the butt's ends, or an entry there, list that end's bar first in `refs`. A
  wrong end's error lists that end's own bar, and a whole-field error lists none. If a butt lists
  an end twice, only the first group uses the sides saved for it.
- **An end with no face to bear on.** If it has saved sides, AluKit adds one error at
  `connector_sides/<end>`, unless the butt **already** has an error that explains why. These count:
  - any error under `through/`, except `through/at/rot_deg`;
  - an `expr` error on `spacer_mm`;
  - a `butt-miss` whose `refs` include this end;
  - a `ref` error whose `refs` include the end's bar, the through bar or a stack bar;
  - a `connection` error on `stack`, if it has no `refs`. If it has some, it counts only when the
    end has no separate cause: its bar derived, and the end has no `two-providers`, `angled-end` or
    `plane` error.
- **A known limit: an error only a copy has isn't reported** (**read from code**, not run). A
  copy's surroundings can differ from its template's, so a saved side that works on the template
  may fail only on a copy. Nothing then reports an error for that copy's saved side.
  - **If the entry is wrong there,** it isn't used, and the rule chooses as if it weren't there. The
    bracket may stand on another side, and may be `placed` by `fit`, or it may be left out. If it's
    `placed` and has a drawing, it's in the GLB.
  - **If it conflicts there,** that bracket isn't drawn and its record is `clash`. The copy doesn't
    report it. Another saved side it meets can still report its own error, unless that one is on a
    copy too.
  - Connectors are display only, so none of this changes counts, cuts, orders or machining.
- **It follows the bar through edits. `hole_faces` does not** (finding 2): its faces name a
  connector's unturned positions, while this one names a physical side.
  - An entry moves with a bar only when its key is exactly end a or b of a bar that has an end in
    the butt's valid `ends`. The key then follows that bar, as `ends` does. Each valid side turns
    with the bar's section, and `across_mm` changes sign if its direction is reversed. Each side
    stays in the form it was saved in. Only a valid face, with no `across_mm` or a finite one, can
    be changed.
  - Any other key or side stays as written, and its bar is never looked up. That includes the
    through bar, unrelated bars and broken keys. So the schema can still refuse what is broken.
  - A wrong entry is **dropped** if its resulting key is one of the butt's rewritten ends, even if
    no valid entry has that key. A copy leaves it out, and the original keeps it. **An edit in
    place, such as a split, removes it from the joint itself.** If two wrong entries end up with
    the same key, the first one is kept. The field goes with its last entry, but a field that was
    already empty stays. When an invalid entry is dropped, its schema error goes too.
  - A live pattern's copies keep their template's sides, under their own ends. So do `array` and
    `explodePattern`. An edit may list a joint whose only change is a wrong entry that follows its
    bar.
  - Removing an end removes its entry, and the field with its last entry, in cascades and variants
    too. Only a plain `setConnection` that sets the last entry to `null` leaves `{}`.
  - A world rotation keeps it. An edit that only changes a bar's `roll_deg` doesn't turn it, since
    its faces turn with the bar. If the chosen side no longer fits, derive says so.
- **A key for a bar that doesn't exist is still a reference**, so any edit that writes the joint or a
  copy of it is refused, with code `ref`, at that key:
  `connector_sides/b9.a: there is no bar b9`. Setting that end to `null` works, and so does setting
  the whole field to `null`, or every missing end to `null` in one `set`. With several missing
  ends, clearing them one at a time is refused, even in one batch, because the first command
  leaves another. So is removing one of several sides from a missing end's list. Don't rely on the
  order of the errors. On a copy, `entity` is the id the copy would have had.

### 2.7 Records

Types in `src/core/derive/types.ts` (world millimetres and unit vectors):

```ts
export type ConnectorFidelity = "parametric" | "estimated" | "partial" | "box" | "none";

/**
 * Where a connector's shape stands in the world. For a bracket, it is the item frame (§3.2). For a
 * pin, it starts at the middle of its head's bearing face, with z toward the butting bar (the
 * plan's §2.5). y = z × x, so never a reflection.
 */
export interface ConnectorPose {
  origin: V3;
  x: V3;
  y: V3;
  z: V3;
}

/** A side of a butting bar: its face, and the origin's offset across it (§2.3). */
export interface ConnectorSidePlace {
  face: Face;
  across: number;
}

/** A place a bracket could take. */
export interface ConnectorChoice extends ConnectorSidePlace {
  /** Its face has other places, blocked ones included. Never saved. */
  several?: true;
}

export type ConnectorReason =
  | "no-rule" | "unresolved" | "body" | "end-face" | "fit" | "lifted" | "angled"
  | "turned" | "no-side" | "clash" | "counted" | "no-seat";

interface ConnectorRecord {
  /** `<connection>.k<n>`, from 1 (below). It is a view id, never a reference in the document. */
  id: string;
  /** The connection that counts it; on a pattern's copy, the copy's id. */
  connection: string;
  /** Full item id, `<catalog>:<code>`. */
  item: string;
  /** The butting end, `b2.a`. */
  end: string;
  /** The mount hole it stands at, when a fastener set holds it: in the butting bar's section. */
  at?: readonly [number, number];
  /** What its shape would be drawn from (§4), also when it has no pose. */
  fidelity: ConnectorFidelity;
  /** Its joint is context (X11). */
  context?: true;
}

interface PosedConnector extends ConnectorRecord {
  pose: ConnectorPose;
  /** A bracket's side; a pin has none. */
  side?: ConnectorSidePlace;
  /** A pin: how much of its neck, from its bearing face toward the butting bar, is known. */
  neck?: number;
  /** Members and brackets its box goes into (the box, not proof of a collision), in id order. */
  reaches?: readonly string[];
}

export type ConnectorInstance =
  | (PosedConnector & {
      status: "placed";
      /** `fit`: the only place left. `chosen`: connector_sides. `seat`: a pin at derive's seat. */
      by: "fit" | "chosen" | "seat";
      /** When `chosen`: the sides it could take, its own included. */
      choices?: readonly ConnectorChoice[];
    })
  | (PosedConnector & {
      status: "assumed";
      /**
       * `sides`: a pick, where the rule proves no more. `clearance`: the only place left, but its
       * box goes into a member. `conflict`: the only place left, but the connectors near it don't
       * all fit.
       */
      why: "sides" | "clearance" | "conflict";
      choices: readonly ConnectorChoice[];
    })
  | (ConnectorRecord & {
      status: "unplaced";
      reason: ConnectorReason;
      /** One sentence in the same words as diagnostics: ids, faces and numbers to 0.01. */
      text: string;
      /** The entities it names, in id order. */
      refs?: readonly string[];
    });
```

`Derived.connectors: readonly ConnectorInstance[]` is sorted by connection (`compareIds`), then by
n. n counts through: the butt's ends, in the order of its `ends`; then, at each end, the own
connector's units (chosen, fit, held and then picked, whatever the pick's `why`; then one for each
conflicting choice; each of these in place order; then the missing ones); then the units from
fastener sets, in mount, entry and hole order. **n is stable only for the same derive input**: it
can change when a side is chosen, so nothing may store it.

`choices` lists, in place order, a group's places that meet no **other** group's chosen, conflicting
or fit place. It includes the group's own chosen, held and picked places. Only `assumed` and
`chosen` records have it. Each can be saved as that end's **only** side, and is then drawn as
`chosen`. This doesn't mean that two can be saved together: with `qty` above 1, two saved sides at
one end can meet, and both are then conflicting (§2.4). A choice can still reach a member, or meet
another group's held or picked place.

`several: true` means that the group has more than one place on that face, so a saved side needs
its `across_mm`. Places that another connector blocks still count, so `choices` may list only one.
`several` is only in the output: the schema refuses it in a saved side with
`unknown field "several"`.

**The words of a clash.** These examples have made-up ids, faces and positions:

- A conflicting choice's record: `+x meets c1's at b3.a, which is chosen too`. If it meets several
  chosen places, it ends `which are chosen too`. Its error is
  `connector_sides: b2.a's side +x meets c1's at b3.a, which is chosen too, so its bracket is not drawn`.
- The brackets left over, side by side: the face, then why. A side with no place gives the step
  that failed, such as `+x: no groove lines up`. A side with places gives one or more reasons,
  such as `its own bracket is there` or `its own brackets are there`,
  `a place chosen there meets another`, `two of its own places meet`,
  `one would meet its own on -x` (then `, which is chosen but conflicts` when it does) and
  `one would meet c2's at b3.a`. For another group's conflicting choice, the last of these ends
  `, which is chosen but conflicts`, or `, which are chosen but conflict` when the choices belong
  to several groups.

`hardware.ts` passes this through `GenOut` (in `fastenings.ts`), and placement reads nothing else
from it:

```ts
/** A joined bar whose system a connector doesn't fit, or that has none, with its item. */
export interface SystemMisfit {
  bar: string;
  item: string;
  system?: string;
}

/** The connectors a butt counts in one place at one butting end. */
export interface ConnectorUnit {
  connection: string;
  /** False on a pattern's copy, whose template reports the errors. */
  report: boolean;
  end: string;
  item: string;
  /** Absent: the butt's own connector. Otherwise the mount hole it stands at. */
  at?: readonly [number, number];
  /** How many stand at this place. */
  qty: number;
  /** Whether derive says that every joined bar is held. */
  fits: boolean;
  /** The butt's own connector alone: its systems, and each joined bar of none of them. */
  systems?: { fits: readonly string[]; misfits: readonly SystemMisfit[] };
  /** A spacer or a stack lies between the two faces. */
  lifted: boolean;
  /** Where derive seated this pin's head. */
  seat?: { point: V3; neck: number; cross?: Face };
}
```

One unit per counted place; connectors a set holds but `nested` skips still get one. A record's
`context` comes from `Derived.context`, by its connection. `units` is
empty when no butt has a connector, and placement then returns `[]` before it builds anything.

**In `derive --json`** (`output.ts`), `connectors` comes after `recipes` and before `diagnostics`.
It is **always written**, even when empty (bc 10). Keys keep the order above, with `at_mm`,
`across_mm` and `neck_mm` as the JSON names, lengths to 0.01 and vectors as for other frames. For
example:

```json
{
  "id": "c1.k1", "connection": "c1", "item": "forseti:CT100-388", "end": "b2.a",
  "fidelity": "box", "pose": { "origin": [40, 0, 20], "x": [1, 0, 0], "y": [0, 1, 0], "z": [0, 0, 1] },
  "side": { "face": "+x", "across_mm": 0 }, "status": "placed", "by": "fit"
}
```

`alukit derive <dir> --json --select connectors` prints that list. As with any `--select`, it also
keeps `schema`, `variant` and `lock`, when the model has them. The other text outputs do not
change. `snapshot` uses the app's renderer, so it draws what the app draws.

### 2.8 Worked by hand

Every bar is 40 × 40 with a groove down the middle of each face. The bracket **B100** has 100 mm
legs and is 38 wide. Its Ø9 holes are 35 and 90 from the heel in one row, and its mount planes pass
through its origin. The bracket **B38** has 38 mm legs, is 28 wide and has one Ø9 hole per leg, 25
from the heel. Cases 1 to 3 and 5 are **measured** too: a throwaway version of §2.3 gave the same
poses on the worked project (with CT100-388 standing in for B100), and `angled` at 45.00° for case
7. Case 4's test and case 6's derive inputs are **measured**. Worked by hand only: case 6's poses,
case 3's mirrored pose, case 2's 36.87° (the throwaway version found no place, but gave no angle),
case 4's places, its post at x = 70, and case 5's upright at x = 160. Every determinant, pose and
distance below, and G56's pads, were also recomputed by a separate script that uses no AluKit code.

**Case 1: a post rolled 90°.** Rail b1 runs (0, 0, 0)→(600, 0, 0). Its default frame is t = +X,
y = +Z and x = y × t = +Y, so its top is +y: n = +Z and p_F is at z = 20. Post b2 runs
(20, 0, 0)→(20, 0, 520). Unrolled, its x and y are +X and +Y. Rolling 90° gives x′ = y = +Y and
y′ = −x = −X. The side facing +X is therefore **−y**, its plane at x = 20 + 20 = 40.

- z = +Z, x = +X and y = Z × X = +Y. O = **(40, 0, 20)**; both grooves are at y = 0.
- The base holes are at x = 75 and 130, inside 0 to 600. The standing holes are at z = 55 and 110,
  inside the post's 20 to 520.
- The side facing −X is +y. Its heel is at x = 0, so its holes are at −35 and −90: off the rail.

One place, so it is **placed** (`fit`) on **−y**. Unrolled, the same pose is on **+x**: the roll
changes the label and not the pose.

**Case 2: a frame turned 53.13°, its post rolled to match.** Rail (0, 0, 0)→(360, 480, 0), 600
long: τ = (0.6, 0.8, 0). The post stands 20 along it, at (12, 16). Rolled 53.130102°, its x is
(0.6, 0.8, 0), so +x's plane is 20 further along τ, through (24, 32).

- x = (0.6, 0.8, 0), z = (0, 0, 1) and y = z × x = **(−0.8, 0.6, 0)**. O = **(24, 32, 20)**.
- The base holes are at O + 35x = (45, 60, 20) and O + 90x = (78, 104, 20): 75 and 130 along the
  rail. On −x they are at −35 and −90: off it.

**Placed** on +x. **Without the roll**, the post's side normals are ±X and ±Y, and the nearest
is +Y at acos 0.8 = **36.87°** from τ: `turned`.

**Case 3: the far side, and a mirrored joint.** A post from (20, 0, −520) to (20, 0, 0) butts on
the rail's underside with its **end b**. F is −y, so n = −Z, at z = −20. At end b, k = −t = −Z = n:
square. The post's +x side is still at x = 40.

- z = −Z, x = +X and y = (−Z) × X = **−Y**. O = **(40, 0, −20)**.
- The determinant x · (y × z) = (1, 0, 0) · ((0, −1, 0) × (0, 0, −1)) = (1, 0, 0) · (1, 0, 0) =
  **+1**. Flipping only z, from the top's axes, would give −1: a left-handed bracket.
- Mirroring the top corner across x = 300 moves the post to x = 580. Its −x side is at x = 560, so
  x = −X, z = +Z and y = Z × (−X) = −Y. O = **(560, 0, 20)**, and the determinant is +1. The copy is
  a rotated bracket, not a reflected one. For a bracket symmetric about y = 0, such as this one, the
  solid is the same either way.

**Case 4: a slanted cut on the rail.** The rail's end a is cut at 45° through (0, 0, 0), with
outward normal m = (−1, 0, 1)/√2. Points on the bar satisfy z ≤ x, so the rail's top (z = 20)
**starts at x = 20**, though `sa` = 0. A post at x = 67 has its −x side at x = 47. B38's base hole
is then at X = (22, 0, 20), with r = 4.5.

- The design-line test says 22 ≥ 0 + 4.5: on the bar. **That's wrong.**
- The in-face test says m·X + r·|m − (m·f) f|, with f = +Z, is (−22 + 20)/√2 + 4.5/√2 = **1.77**
  past the cut: off the bar. A throwaway script on derive's own end planes gave **1.7678**
  (**measured**).
- On the +x side the hole is at x = 112: on the bar. One place, so the bracket is **placed on +x**,
  O = (87, 0, 20).
- With the post at x = 70, the −x hole is at x = 25: (−25 + 20 + 4.5)/√2 = −0.35, on the bar. Two
  places fit, so +x is **assumed**.

**Case 5: a side that is taken.** As case 1, unrolled, plus an upright b3 at x = 100, from x 80 to
120. B100's base pad runs from x 40 to 140, so b3 stands on it: **blocked**. The outer side is off
the rail. Nothing is left, so it is unplaced, with `no-side`: "+x: under b3; -x: a hole is past
b1's end". **A check of the screw holes alone misses this**: the hole at x = 75 ends at 79.5, 0.5 mm
short of b3, and `Covers.mouth` found nothing there (**measured**). With b3 at x = 160, from 140 to
180, it only touches the pad and takes nothing.

**Case 6: a quick connector at both ends.** The worked project's two, moved to y = 0: a CN40-01 on
the 40x40 básico profile (PF40-01), whose lip is 3.79. On top, with the post's end a at x = 300, Q =
(300, 0, 20), so **O = (300, 0, 16.21)** and z = +Z. Derive drilled the cross hole on the post's +y
face (**measured**), so x = +Y and y = Z × Y = **−X**. From below, with end b: O = **(300, 0,
−16.21)**, z = −Z, x = +Y and y = (−Z) × Y = **+X**. At both ends `neck` is 3.79, the part of the
neck through the lip. The cross holes are 25 mm from the cut ends: the JSON counts them from the
post's end a, 45 and 475 mm along it (**measured**).

**Case 7: a slanted bar.** A 45° brace (k = (1, 0, 1)/√2) meets the rail's top (n = +Z) at
cos⁻¹(1/√2) = **45.00°**: `angled`. Derive counts a 90° bracket and its 16 screw-set items there
with no diagnostic, and seats a quick connector's head as if the joint were square (§3.3).

### 2.9 What was ruled out

| # | Decision | Ruled out, and why |
|---|---|---|
| bc 1 | Placement uses the item's own geometry (two mounts, or a head). Anything else gets a reason. Flat plates are left out of this version: no item says which holes go on which bar, so no plate rule is designed | **The `subtype`**: brackets include a floor bracket and internal corner brackets, so the name doesn't give the geometry. **A plate rule now**: the search could be finite, since holes over a groove in each bar fix both lateral positions, but no Forseti item has the data to check it against |
| bc 2 | For a bracket, a frame-to-frame mate on design §3.2's item frame, always a proper rotation. A pin's pose isn't built from that frame (bc 8) | **Fitting bounding boxes**: can't tell a base from a standing leg. **Reflecting the position at end b**, as reading the same section position at both ends would for a rigid part (**inferred**): turns a handed part inside out (case 3). **A new catalog field naming each face**: CT100's data already says it, and existing locks would need an update |
| bc 3 | Groove lines set the position across the face; holes must be on the piece by the in-face test | **Centring the bracket**: on a wide face it could sit between the grooves. **The `sa` and `sb` test**: wrong on a slanted cut (case 4) |
| bc 4 | Pads block; the box only marks `reaches` | **The holes' mouths**: miss a bar standing on the bracket's leg (case 5). **The whole box as a block**: refuses a place because of the empty corner. **Exact solids**: only a few items have sourced shapes |
| bc 5 | Rounds over all groups together. In the results, only facts and fit places remove another's place; assumed picks come last. Room and picks are counted as exact maximums, but not every arrangement is searched | **Greedy, in document order**: reordering entities could move a bracket. **Counting assumed picks**: makes another group's guess look certain. **A maximum matching**: it can't show that only one physical arrangement is possible, and is harder to explain |
| bc 6 | An assumed bracket is drawn, but looks different and is named | **Drawing nothing until a side is chosen**: nothing shows where the choice is. **Drawing it like a placed one**: shows a guess as fact. The owner can choose the first (§10, decision 1) |
| bc 7 | One field, `connector_sides`, with the butting bar's face and, when needed, `across_mm` | **The through bar's end ("toward b1.b")**: needs remapping when it is reversed or split. **A world direction**: stops matching when the joint is rotated. **An instance id or index**: changes when a side is chosen. **A free pose**: the document would copy what derive already knows. **`hole_faces` itself**: it names the holes' positions, which don't turn with the bar |
| bc 8 | A pin stands at derive's own seat, with its own squareness test | **Working out its position again**: the drawing and machining could disagree. **Trusting the seat on an angled joint**: it is wrong there (finding 1) |
| bc 9 | Derive places; the viewer, GLB and CLI read its records | **Placing in the browser**: the CLI, GLB and app could disagree |
| bc 10 | `connectors` is always written, even when empty | **Leaving it out when empty**: an older save would look the same as one with no connectors, so `revision verify` could miss a change |
| bc 11 | The connector's body is drawn, but its screws, nuts, washers and sleeves are not | **Drawing them now**: needs screw lengths, engagement and T-nut positions nobody has sourced, and would look checked |
| bc 12 | Instanced solids and merged edges, on lasting materials (§6) | **One merged mesh, or `BatchedMesh`**: compared in §6 |
| bc 13 | Pose and fidelity are separate: `status` says how sure the pose is, `fidelity` how much of the shape is sourced | **One combined level**: a box with a certain pose and a known shape with a guessed side would look alike |

## 3. What it changes

### 3.1 Display only

| Output | Effect | Why |
|---|---|---|
| Cut lists, BOM, orders, costs, mass | **none** | connectors are counted as before; a pose doesn't change how many there are |
| Machining, `hole_faces`, the cross hole's checks (X9, F11) | **none** | the cross hole's face and position already depend on these rules; changing them is a separate decision |
| Head seats, rooms, fit | **none** | pins read them |
| Diagnostics | **none**, unless a document uses `connector_sides`. There is one exception: the words of one existing error, which refuses a stack with a connector's own spacer (gap X2) | an existing document must not become blocked. A bracket with no place stays in the inspector (§10, decision 3). That error gave "v1 places no connector" as its reason, which stops being true. Only its words change |
| `bbox()`, and the checks and order gates that read it | **none**: connectors are left out | a bracket leg can reach 10 mm past a rail's end, so including it could flip a size check or an order's READY/BLOCKED (§10, decision 2). `modelBodies` (`extent.ts:115`) keeps them out, and the design's "every drawn body" must say so |
| Collisions | **not a new check**; `reaches` is only a note | the bounding box isn't the body |
| The ground and the section plane's range | **none** | `modelBox` (`scene.ts:1281`) leaves connectors out |
| What the camera fits | the model's box, without connectors, when nothing is selected or hidden. **When something is hidden,** Fit with nothing selected uses the bars and parts still shown; with none shown, the connectors shown; with none of those either, the model's box. A selection's box includes its connections' shown connectors. If it's empty, Fit does the same as with nothing selected. The standard views do too; the document's named views use their saved camera | `shownBox` and `boxOf` in `scene.ts`. With a connection isolated and no bar shown, there is nothing else to fit |
| `derive --json`, the view model, stored revisions | **new data** (below) | this is the contract |
| GLB | **placed connectors only**, chosen sides included; never assumed or unplaced ones | it has no reliable dashed edge, so a guess could look certain in another program |
| `snapshot` | shows what the app shows, assumed poses included, with their dashed edges | they differ in shape, not only in colour |

### 3.2 What is expected to change in the tests and fixtures

- **No golden value moves:** no cut, hole, head, hardware or price, in G1 to G51 or their 134
  patched cases. Golden tests read named fields, not the whole JSON.
- **Every project's `derive --json`** gains `connectors`: 53 of the 59 fixture projects get `[]`.
  The other six get seven records: the four pins of G47 (1), G49 (1) and G50 (2) are placed, and
  those of cart c33, G30 and G31 are `no-rule`. (This predicts the rule; the projects' connector
  counts are **measured**.) Cases that replace the connector or its place (such as a tilted recipe
  or a head moved off its groove) are expected to change only their `connectors` list. Check that
  with the before and after sweep (§7.3).
- **The view model** gains `derived.connectors` and `display.connectors`. Nothing is drawn for the
  cart, since its only record isn't placed. **The GLB's bytes change** only for a project with a
  placed connector: in the base fixtures, G47, G49 and G50. No test exports those three today: the
  export tests use the cart, and X11's uses G51 (**read from code**).
- **One existing browser test opens a fixture with placed connectors.**
  `tests/e2e/connections-edit.spec.ts:370` edits G50's `hole_faces` in the inspector and compares
  the document with the CLI's. G50's two pins will be drawn there, inside its post. It should pass
  unchanged, since neither the pins nor the new rows change that field (**inferred**; run it). If it
  fails, find out why before changing the test.
- **`src/export/glb.test.ts:264–268`** says every node is a body and every body a node. Connectors
  are nodes but not bodies. The test must remove connector nodes and nothing else, and still check
  the rest exactly. A new case must check a placed connector's node, and that `modelBodies` does
  not include it.
- **`revision verify`** (`revision.ts:184`) would call the new key drift in every older revision.
  `storedStamp` gains this rule: when an older stored `derived` has no `connectors`, don't compare
  that key, as it already does for missing stamp fields. Because the key is always written from
  now on, a missing key can only mean an older save. **A saved `[]` is compared**, so drift from
  it is still found. Write both tests first.
- **`golden-gen.test.ts:493`** names G52 to G57 and compares their `connectors`. Adding
  `connector_sides` changes the generated skill reference. Adding `shape` to the item schema
  changes `alukit catalog schema item`. A chunk near 500,000 bytes could pass it (§7.4); since
  `main`'s startup fix, that fails the build (`../ux/integration-decisions.md` 30).
- **Catalog data.** No CT38 was added. Adding one changes its catalog entry and hash. An existing
  lock keeps its copy, so its project shows the bracket only after `alukit lock update`. The new
  `mounts` and holes must have **no `fasteners`**. In a test on the worked project, its 10 CT100
  butts came out the same whether their item had no geometry, or its box, datums, frame, faces and
  holes without the sets (**measured**: same diagnostics, hardware, operations, cuts, pieces and
  seats). Repeat that test for each item added. A set would add screws to the order, so adding one
  is separate work with its own change of orders.

### 3.3 Existing errors this found

None is part of this feature. Each changes diagnostics or machining, so each needs its own failing
test and, where a golden moves, its explanation. Record them in the build's note.

1. **A quick connector's head is seated on an angled joint.** CN40-01 on a brace at 45° to a rail
   (worked project, c5) gets a seat under the rail's lips: 36.73 % bearing, 1.72 of depth room and
   2.01 a side, with a Ø18 cross hole 53.28 mm from end a's design point. The only message is the
   bearing warning (**measured**). A pin along the 45° axis can't seat its head square to the rail.
   **The cause** (**read from code**): `nearFace` (`hardware.ts:873`) checks the end cut's normal,
   not the bar's axis. `screwSeats` also uses it, so a screw's head under the lips probably has the
   same error (**inferred**; not run). **Recommendation:** make an off-square head under the lips a
   `fit` error. Do not infer the effect on the cross hole's position without a case.
2. **`reverseBar` can move machining.** On the G46 case with two pins (QH-2), reversing b2 changes
   the two Ø18 mouths from world (280, −40, 65) and (320, 40, 65) to (320, −40, 65) and
   (280, 40, 65), with no error (**measured**). **The cause** (**read from code**): the positions
   stay in section coordinates when that section turns over (`holeFaces`, `rewrite.ts:123`; the
   design states this limit), while the command says the body stays put. The opposite diagonal of
   cores is used. **Recommendation:** decide whether positions should turn with the end; that
   changes machining, so it needs a separate fix and golden. Until it is fixed, the app should say
   so before reversing.
3. **A connector that can't be fitted is counted with no diagnostic.** The worked project has three
   cases: a 90° bracket on a 45° brace, a bracket whose only side is under an upright (with no
   diagnostic in either case), and a bracket 5 mm off its groove, whose only message is about the
   end face's overhang. Each also counts the bracket's 16 set items (**measured**). Derive checks
   systems and fastener sets, not angles, places or space. After this feature the inspector gives
   the reason. Making it a check is the owner's choice (§10, decision 3).
4. **CT100-286's hole size disagrees between sources:** 6 on p. 34 and in
   `families/connectors.json`, 7 in the shop. Its M6 set would not pass through a Ø6 hole with any
   clearance (**inferred**). Derive's placement reads the hole centre, and its radius only for the
   on-the-bar test, so this can matter near a bar's end. **Recommendation:** check the vendor's
   data or a sample before changing it, and record both values.
5. **`mesh`, an optional GLB on a connector item, is not read** (**read from code**: the schema,
   its recipe check and a schema test name it; no viewer or export code does). Design §8 mentions
   "a GLB per item where one exists". This plan does not build it; §4 has why.

## 4. Shapes

**Catalog data.** `ConnectorItem` gains an optional `shape`, which says how to draw it and nothing
else. A joint recipe cannot have one (add it to `BODY_FIELDS`):

```ts
shape: z.strictObject({
  kind: z.literal("angle"),
  base_mm: Valued,           // the base leg's thickness, along +z from z0
  stand_mm: Valued,          // the standing leg's thickness, along +x from x0
  tip_r_mm: Valued.optional(),
  strut: z
    .strictObject({
      base_at_mm: Valued,    // x where its outer face leaves the base leg's inner face
      stand_at_mm: Valued,   // z where its outer face leaves the standing leg's inner face
      t_mm: Valued,          // its thickness, square to its outer face, toward the heel
    })
    .optional(),
}).optional();
```

- It needs the item's `bbox_mm` (a corner's legs and width) and §2.3's two mounts. `catalog check`
  reports a shape whose box, faces, thicknesses or strut can't produce one closed, positive-area
  profile with no crossings. Derive does not report it; a shape that fails falls back to `box`.
- **Every value has a source.** A printed value is `src`. An unprinted one is `est` with `low`,
  `high` and how it was measured; if it wasn't measured, leave it out. Omit all optional edge detail
  that has no source. If a required value is missing, omit `shape` and use the box.
- No CT38 is in this version. A candidate would start as a box. Its shape needs `base_mm` 6
  (`src`), `tip_r_mm` 4 (`src`) and a measured `stand_mm` (`est`, with its range; §1.2). Its inner
  chamfer is not dimensioned, so it is left out and the data note says so. CT100 stays a box until
  its standing leg, its strut's position and, for the two on p. 35, its base leg have a source or
  are measured with their uncertainty.
- Put hand-checked data in `families/`. **Never edit the generated files.** The catalog review
  confirms the source, every value, its use on a butt and that no fastener set changes (§3.2).

**Fidelity.** One level per item, the first that applies:

| Level | When | Drawn as |
|---|---|---|
| `partial` | a pin: head Ø from `dw_mm` or else `dk_mm`, height `k_mm`, optional dome `rf_mm`, neck `d_mm` × `neck` | an opaque head and known neck; an open, dashed ring where the known neck stops. CN40-01's height and dome are estimates, and the inspector says so |
| `parametric` | a valid `shape` with no `est` value | opaque, solid edges |
| `estimated` | a valid `shape` with at least one `est` value | the same solid, hatched in the 3D view; the inspector's words say which dimensions are estimated and by how much |
| `box` | a `bbox_mm`, but no valid shape, and it isn't a pin (§2.5). An item that's both a pin and a corner can be a box, but it's `no-rule` and never has a pose | a translucent box with solid edges; the words say "box only, its shape isn't sourced" |
| `none` | no drawable geometry, or a pin without a valid pin shape | not drawn; its reason is in the inspector, and the joint's marker stays |

A level describes the item, not its pose: status, reasons and dashes do that (§5). A box never
stands for the true solid, and nobody should scale it to look like a bracket. If `rf_mm` can't
make a valid cap (R ≤ rf and h ≤ k), draw a flat head: that removes the dome's claim without
inventing its radius.

**One source of shapes for the viewer, the GLB and the catalog pictures.**
`src/core/connector-shape.ts` makes each item's shape. It has no three.js and nothing from
`src/mesh/` or `src/ui/`. For the viewer and the GLB, `src/mesh/connectors.ts` makes that shape's
triangles and edges. Neither reads a joint, a derived model or a bar.

In `src/core/connector-shape.ts`:

```ts
/**
 * A connector's shape, as JSON: what every renderer reads. An angle and a box are in their item's
 * frame (§3.2), and a pin is in its pose's, from the middle of its head's bearing face.
 */
export type ConnectorShape =
  // The x–z profile, swept along y. `holes` are its openings, `[]` without one.
  | { kind: "angle"; ring: P2[]; holes: P2[][]; y0: number; y1: number }
  | { kind: "pin"; head_d: number; head_h: number; dome_r?: number; neck_d: number }
  | { kind: "box"; box: readonly [V3, V3] };

export interface ConnectorDrawing {
  fidelity: Exclude<ConnectorFidelity, "none">;
  shape: ConnectorShape;
  /** Names of the estimated values used in this shape, with their uncertainty, for the UI. */
  estimated: readonly { field: string; value: number; low?: number; high?: number; note?: string }[];
}

/** A connector item's drawable shape; undefined when it has none. Pure, so it can be cached. */
export function connectorDrawing(item: ConnectorItem): ConnectorDrawing | undefined;
```

In `src/mesh/connectors.ts`:

```ts
/** Triangles in the shape's own frame. `neck` is in mm, and 0 unless it's given. */
export function connectorMesh(shape: ConnectorShape, neck?: number): MeshData;
/** Edges as endpoint pairs in the shape's own frame; `open` is a pin's unfinished end, a ring. */
export function connectorEdges(
  shape: ConnectorShape,
  neck?: number,
): { edges: Float32Array; open?: Float32Array };
```

- **`MeshInput.display.connectors`** is a `Record<itemId, ConnectorDrawing>` for the items that
  have a drawing. `meshDisplay` builds it once per item. The browser and the GLB combine it with
  `derived.connectors`. Both match on `item`, and on `neck` for pins.
- **The catalog pictures use the same data.** An item without a photo is drawn from its
  `connectorDrawing`, in its own frame, so no joint or pose is needed, and a pin shows its head
  alone. They never use `connectorMesh`: they paint prisms with openings, not triangles, so only
  their tests compare them with it, at `neck` 0. For items whose drawing is undefined, use the
  placeholder picture, not an invented shape. The generators for other item kinds don't change
  `ConnectorShape` or make connector shapes. Whoever merges second puts a small adapter around the
  first's API and doesn't make a second source of shapes.
- **Holes aren't drawn on the model's connectors in this version.** On the bracket lattice, hole
  markers would add 5,376 rods of 16 segments, about 344,000 triangles. Their sourced centres and
  diameters stay in the mount data for a later catalog picture. An added fillet must use a sourced
  radius and at most 8 segments (`ARC_SEGMENTS`).

**The GLB.** One mesh per item, `neck` and material, shared by its instances. There is one
top-level node per drawable placed connector, after the fasteners, by connection and then number,
named `<id> <item>`, with its pose as its matrix. Its `extras` are `kind: "connector"`, `id`,
`connection`, `item`, `fidelity`, `placed_by`, the SKU when there is one, and `context: true` when
it applies (with no SKU). Estimated and partial levels are stated in `fidelity`, even in viewers
that don't show the difference. Its new tone, `COLOURS.connector`, is in the export palette, so it
doesn't change with the app's theme; a context one uses the existing translucent context material,
and a box a translucent connector material. The GLB leaves out the pin's unfinished-end ring: it's
an edge, not a surface, so `fidelity: "partial"` must be read by the importer.

**Not chosen:** a GLB file per item (nothing reads `mesh`, no vendor CAD for connectors, and a
second geometry that could disagree with the first); a generic shape per subtype, which would
invent dimensions; generating shapes inside the viewer, which the catalog pictures and the GLB
could not share.

## 5. The app

**How they look.** Shape and line say how much is known; colour only helps:

| | Known shape | Box |
|---|---|---|
| **Placed** | opaque with solid edges | translucent with solid edges |
| **Assumed** | translucent with **dashed** edges | translucent with **dashed** edges |

- **Also translucent:** context. **Also dashed:** the ring where a pin's known neck stops.
  **Hatched:** a body with any estimated value, or a pin with no known neck.
- The hover and inspector say "placed", "side assumed" or "not placed", and the fidelity in
  words. A chosen place with `reaches` says "its box reaches b7; its real shape may clear it".
  That is neither a clash nor a problem.
- New theme tokens: `body.connector`, `edge.connector`, `edge.assumed` and `edge.otherInk`, for
  both themes (`src/ui/theme/tokens.ts`). Edges are drawn opaque, except on a ghosted connector,
  where they fade. Their colour is the first that stands out from the body as painted by 3:1, with
  the theme's other ink last, or if none does, the one that stands out most (`connectorInk`).
  `theme.test.ts` must check at least 3:1 (WCAG 1.4.11), without rounding, for a solid edge and a
  dashed edge against both background stops and the connector's body colour, composited at the
  opacity used. Text must be 4.5:1 (WCAG 1.4.3). Also look at screenshots in both themes: the 3D
  light and anti-aliasing change the result.
- **X-ray, selection, hover and section** use the same tones, tint, clipping and outline as other
  bodies. The x-ray shows a solid line for a placed connector and a dashed line for an assumed
  one. The dashed program clips too.

**Picking.** Clicking a connector selects its **connection**, so the inspector opens with its
`connector_sides` (the same as a fastener). The instance's `ids` are connection ids. `Hit` also
gets optional `connector?: string` for the **record id**, which only says what was hit: nothing
selects, hides or stores it. Select's hover passes the id separately, for the hover words. Joint
markers keep their existing priority and still win a pick. Connector meshes must be pickable even
though they are in their own group (and not the group the model's box uses). The right-click menu
shows the actions on the connection. **Only Select picks connectors.** The other tools pass
through them, so a click gives a tool the same target whether connectors are shown or not (call
169). A right-click's `Hit` can include a connector with any tool, because the viewer always picks
as Select does there. The app's menu opens only in Select, with no drag on.

**Hover** has two lines: `c1  ⊥ butt`, then
`CT100-388 · b2, side +x (world +X) · placed · box only, its shape isn't sourced`. If assumed:
`… · side assumed: +x or -x fits; choose it in the inspector · …`. A pin's says
`head and 3.79 mm of its neck; the rest isn't sourced`, and then when it uses estimates,
`; some of its sizes are estimated; details in the inspector`. The hover lists up to three places,
then gives a count and their faces. The inspector lists them all.

**Joint markers** stay as they are: a connector is hardware, while a marker shows the joint's
state. A connector with no drawing, or no pose, leaves its marker and its explanation. No marker is
shown as joined or hidden because of a connector.

**The inspector** (`ConnectorRows.tsx`, below the butt's `connector` row) has one line per record:
its id, item, status glyph and word, fidelity, and its side or the reason, under its end. An end
whose brackets list at least one place has a control:

- With `qty` 1, it's one select: what AluKit does with the bracket, then each place in words and by
  its world direction: `+x (world +X)`, or `+x, 20 mm across (world +X)` when the face has more
  than one. While AluKit's choice has a side, its option names it and says whether it's a guess.
- With `qty` above 1, it has one select per bracket. The list can't name the same place twice. The
  first select fills the first entry, and so on, so a later one waits for the ones before it. The
  first option on a saved side leaves it to AluKit, and clears that side and any after it.
- Each change is one `setConnection`, built from the revision shown. It is refused if the project
  has changed since then (`strict`). A refusal or derived error appears below its own control where
  it has one, not only in Problems. A pin's row only explains its seat. A pattern copy's rows are
  read-only.

The controls are labelled and work by keyboard, with a focus outline. "Dashed" also needs its word:
no one should have to see a dash to know that a side is assumed.

`choices` gives places that the control can offer without working out any geometry. Each can be
saved as its end's only side. With `qty` above 1, two can meet, and each error appears beside its
own entry. The app saves the face alone, unless the choice has `several`; then it saves the face
and its `across_mm`, but never `several`. Entries that aren't used, aren't in `choices` or name the
wrong end can still be seen and cleared. With several ends of missing bars, clearing only one is
refused (§2.6), so one button clears every side saved for a missing bar, in one `setConnection`.

**The Connectors button** in the Show group (`ViewControls.tsx`, next to Joints) is an on/off
toggle. It is on when the page loads, and stays as it was set until the page reloads. It has an
icon, a word and `aria-pressed`. It shows and hides the drawing only: no command, document change,
selection change or status change. Hidden connectors aren't drawn or picked, and don't count in a
selection's box. Joints stay as they are. Turning it on links no shader program.

**Hide and isolate** work like fasteners. Hiding a connection hides its connectors and, as before,
its bars; hiding only a bar doesn't hide its connectors. That is useful for a quick connector
inside the profile: hide its post, or use the section plane or x-ray, to see its known part. A
connector follows only its own connection's visibility. Isolate, "n hidden", pick, snap and fit
agree. No connector adds a snap target.

**The section plane** clips connector faces and solid and dashed edges, and leaves them out of a
pick on the hidden side. **Colour by item** gives each connector its item's colour and lists it in
the legend, also when they are translucent; context keeps its own tone.

**Live previews** show no new connector, and those already drawn stay where the last drawn revision
put them. Ghost bars hold no connectors, and a dry run gives the tools no derived model. So while a
bar's move is previewed, its joint's connector stays at the joint as last drawn. It must not move
with the ghost, or look like a preview of its new place. After the step, all its outputs and the
scene come from the same revision. The browser never works out a place itself.

## 6. Performance

**The large test has no connectors today.** The 1,008-bar lattice has 672 butts and 1,344 butting
ends. Each would have exactly one place for a CT100-like bracket with none covered (**measured**,
with AluKit's derived bars). Tests therefore need a **bracket lattice**: the lattice, with a
bracket with no sleeve and no fastener sets from `test-bc` on every butt. Build it in memory with
`latticeBatch()` and one added batch; don't change the lattice fixture.

**Measured in the prototype** (on the lattice; not the final code). The first two times are medians
of five runs, the next two of seven in each process:

| Step | Time |
|---|---|
| Testing only hole mouths against every member (`Covers.mouth`) | **257.4 ms** for 5,376 holes |
| The same, after looking up nearby member boxes in a 250 mm grid, with the grid's build | **5.6 ms** (no nearby member) |
| §2.3 with both pads and the box, uncached, with the grid | **22.9 ms** |
| The same, with cached faces and groove points and numeric grid keys; three processes | **9.7, 10.8 and 11.8 ms** |
| Placement records in compact JSON | 344,481 bytes for 1,344, in addition to the current 545,506-byte model |

The lattice's regular spacing and zero nearby members make it a favourable case for collision
checks. **It does not measure rounds with clashing places or many close members.** The timing tests
need both cases. `derive` on the lattice without connectors took medians of 28.2 to 38.2 ms in
separate runs. With `test:BRK-40` on every butt, it took 31.5 and 44.9 ms, but that had 672 errors
and included its fastener sets, so it isn't a valid budget. Design §8's 50 ms target says it was
*not verified*. **The bracket lattice's derive, its JSON and the browser are not measured**: this
has to be done on an idle machine.

**The method:**

- **Before the per-joint checks:** return if there are no units, and build the place index only
  once a corner has geometry that needs members. Cache each placed bar's face plane, groove points
  and normals, and each item's kind and mount holes. Don't cache across derives.
- **The grid** uses 250 mm cells and covers each bar's and placed part's world box, with one
  numeric key per cell. Work out each member's convex pieces only when its box is near a place.
  Check every candidate's exact world box before the axes test. Clamp stored and queried cell
  coordinates to the key's range in the same way: clamped ranges that overlapped still do, so no
  member is hidden. A long diagonal must not fill cells without limit: put a member that spans more
  than 4,096 cells in an overflow list that every query checks.
- **Between places:** index each group's places by their padded world boxes. Compare only nearby
  ones, and sort candidate ids before using them. Update only groups whose `free` set changed,
  while keeping the round-based result in §2.4. Don't use array scans over all 1,344 groups in
  each round. Test and time long chains.

| Budget | Test |
|---|---|
| Placement for the bracket lattice, with its members, ≤ 0.5 of the plain lattice's derive (median of 5, same process). *Not met at first measurement: the test's limit is 1.0 since 2026-12-02, and meeting 0.5 is a follow-up (`connectors-cost.test.ts`; the note's "Separate findings")* | new unit test, as in `batch-cost.test.ts` |
| A dense case and a 1,344-group chain ≤ 2 × the sparse bracket lattice's placement; record their absolute times on an idle machine. *Not met at first measurement: the test's limit is 3 since 2026-12-02, and meeting 2 is a follow-up (as above)* | new unit test |
| Without units, placement builds no index and makes no records | counter in the unit test, not a small time difference |
| The bracket lattice's full derive **< 50 ms**, measured idle with 5 warm runs and reported with its existing generation cost separated. If it misses, report and fix the cause; don't raise it | release measurement, not a noisy CI timing |
| Added compact JSON ≤ 400 KB, and its serialization measured | unit test for bytes, with the time in its report |
| Existing live update < **1 s** and Move < **500 ms** stay unchanged; the new bracket-lattice Move's preview and step each < **500 ms at the server** | existing `live.spec` and `move.spec`, plus the new e2e test |
| At most 150,000 connector triangles on the bracket lattice, and the same frame target as the current lattice | count and recorded app measurement |
| **Zero shader-program links** on every revision after its first drawn model, in both themes, with each status and fidelity, the section plane and the x-ray | `view.spec`'s rule (below) |

**Instances or merged?**

| Option | Decision |
|---|---|
| **`InstancedMesh`** per `(item, neck, opaque or translucent, context)` | **Use it.** A few shapes make 1,344 instances, and the existing code already handles per-instance colours, picking, hiding and x-ray. Its pick id is the connection; a separate array holds record ids |
| **One merged mesh** | No. It copies vertices and normals on each revision, requires triangle-to-record picking, and updates a large buffer to hide one connector. Use merged **edges**, as bars do, with a range per record and separate solid and dashed buffers |
| **`BatchedMesh`** | Not now. It combines **different** geometries with the same material, and most draws here have the same geometry. Its picking, hiding and x-ray would be new code. Try it only if a measured number of shapes makes draw calls a problem |

**Materials and links.** `ConnectorLayer` (`src/viewer/connectors.ts`) keeps five materials for as
long as it lasts: one opaque surface, one translucent surface (boxes, assumed places and context
share it), a solid edge, a dashed edge and a dashed x-ray. No material is created or disposed per
revision. At startup, one hidden primer has to match **each distinct shader variant that can appear
later**: an instanced opaque surface with instance colours, an instanced translucent one, a solid
edge with vertex colours and alpha, a dashed edge with line distance, and the solid and dashed
x-ray. The material, geometry attributes and flags
must match. `renderer.compile` (`scene.ts:2020`) then links each before the first frame. Turning on
the section plane can link programs at that time, as today; a revision with it already on must not.
If a selected, hovered or ghosted state uses another shader variant, it needs a primer too.

Count links as `view.spec.ts:582` does, after the **model's** frame (`waitDrawn`). The test opens
**with no connector** so the first connector arrives later. It then compares the count after that
revision with the count before it, and after each change between `placed`, `assumed` and
`unplaced` and between a pin and a bracket. Run it first with one primer removed, to see that it
fails. Don't loosen the existing link tests or any time limit. Dispose old instance buffers and
merged edges only after the replacement is drawn, as `clear` does now.

## 7. Proof

### 7.1 Golden cases

All six are in `tests/fixtures/golden-gen/`. Each `by_hand.py` is independent: it imports no AluKit
code and works from the written points, axes, box, grooves, hole centres and cut planes. It checks
the determinant of every pose, and that both mount planes are on their faces. It should enumerate
the places directly; don't copy derive's index or SAT function. `expected.json` contains
`connectors`, named errors, counts and any changed field, so `golden-gen.test.ts` must be extended
to compare them. The existing test catalogs are fixed, so **use a new catalog, `test-bc`**. Copy
the sections, groove, materials and quick connector it needs from `test-qc`, and add B100, B38, a
wide two-row bracket (78 mm wide, legs 100, base and standing holes at 35 and 90 in rows ±20),
B38 with a fully sourced `shape`, the same with one estimated value, one with an invalid shape, a
plate, a spacer plate, an end connector, a through body, and a recipe holding two pins. Add a
bracket with `fasteners` as well as the ones without. Every added item is synthetic and says so.

| Case | What it checks |
|---|---|
| **G52: sides and what is in the way** | Case 1 unrolled: **(40, 0, 20)**. Rolled post: same pose on −y. Rolled rail: same pose on its +x. Mid-span T at x = 300, `qty` 1: +x **assumed** at (320, 0, 20), with both choices. `qty` 2: −x also **placed** at (280, 0, 20), x = −X, y = −Y. Choose −x: **chosen**. 5 mm off: `no-side`. Upright at 100: blocks; at 160: only touches. A bar through the empty corner, from (90, −100, 70) to (90, 100, 70): it's 40 wide and high, so x 70–110 and z 50–90. It misses both pads and enters the box: **assumed**, `clearance`, `reaches` it. The same case with that bar marked context and with `after_assembly`: neither changes the result |
| **G53: turned, angled and slanted** | Cases 2, 4 and 7: **(24, 32, 20)** with y = (−0.8, 0.6, 0); unrolled, `turned` at 36.87°; `angled` at 45.00°. The 45° rail cut with the post at x = 67: 1.77 past, one place at (87, 0, 20); at x = 70: both places, +x assumed. A hole disc exactly on the cut plane passes, 0.02 mm past fails |
| **G54: ends, mirroring and wide faces** | Case 3: below at end b, **(40, 0, −20)** with y = −Y, and its mirror at **(560, 0, 20)**. Every determinant is +1. Two 80 mm faces, with grooves 20 either side of the centre: B38 on the post's +x face has O at `across_mm` −20 and +20, in that order. `qty` 1 is assumed at −20, and `across_mm: 20` selects the other. With `qty` 2 both fit (28 mm wide, 40 apart). A wide two-row bracket has one place at across 0. An offset row with no matching standing groove has no place |
| **G55: pins** | Case 6, both ends, including the x and z axes and 3.79 neck. Pins in a recipe at (−20, −20) and (20, 20), on an 80 × 80 rail and post with the post's end at z = 40: O is **(280, −20, 36.21)** and **(320, 20, 36.21)**. Their cross holes are on −y and +y, so y is +X and −X. A named cross-hole face turns x and changes no seat. A far-face head has the far face's O and the depth to the near face as its neck. Angled: `angled`, even though `heads` exists. Off groove: `no-seat`. `qty` 2: both records are `counted` |
| **G56: brackets that meet** | Two uprights at x = 100 and x = 250, on a rail from 0 to 600, with one B100 each. The first has only its +x side; the base pads are 120–220 and, on the second's −x side, 130–230: they meet, so the second's other side is settled: O = (270, 0, 20). On a rail from 0 to 320, the second's +x side is off the rail, so both remaining places **clash** and neither is drawn. On a rail from 0 to 700 with posts at 250 and 400, both groups have two places and the inner pads meet (270–370 and 280–380): both stay **assumed**. Reverse connection id order and JSON key order and check that a settled place doesn't change. Chosen places that meet give one error on each connection. Two places in one group that meet don't settle by themselves. A conflicting choice leaves no guessed bracket in a place that meets it |
| **G57: reasons and records** | One case for every reason in §2.1. The order of reasons is tested by a joint that has two. A recipe has no record, but its two pins do. A `held_by` pair has two records with their own poses. Boxes, estimated shapes, sourced shapes and an invalid shape each have their expected fidelity. Each butt's record counts equal its `hardware` counts, including a non-seated connector held by a set with `qty` 2. Adding mounts without fasteners changes no order line, while adding sets does (the control that tests the comparison) |

### 7.2 Tests to write first

These must fail on the current base for their stated reason. Record each reason; a syntax or
import failure is not useful evidence.

| Test | Fails today because |
|---|---|
| `src/core/derive/connectors.test.ts`: G52 to G57, frame determinant, exact cut distances, reasons, both axes of `across_mm`, rounds, names and refs | there are no records or poses. Include a check of only the pad in case 5, so the hole-only mistake can't return |
| Same file: for every fixture and golden case, records equal billed connectors for each butt and item | there are no records |
| Same file: move, rotate, array, mirror, reverse, split, explode, pattern copies, variants and cascades. For each edit that keeps the joint's solids, compare the bracket's **world** pose, origin and axes. Compare an actual mirrored or moved joint with its independently calculated result. Undo restores every byte | the schema refuses `connector_sides`, and there are no poses |
| Same file: a mirrored or reversed chosen side with `across_mm` keeps the same physical location | edits don't map sides |
| `src/cli/edit.test.ts`: `setConnection` writes and removes sides, a dry run makes no change, and undo/redo work; `derive --json --select connectors` returns the poses. Run the sequence through the server and in-process, where the test helpers allow it, and compare the documents and derived JSON | the field and key don't exist |
| `src/cli/revision.test.ts`: a pre-feature save has no drift; a new save with `[]` or records does when they change | a missing key is drift; the rest has no key to test |
| `src/mesh/connectors.test.ts`: valid and invalid shapes, outward and closed triangles, bounds, estimates, pin dome and neck, positive volume, edges and the open end. The viewer, GLB and catalog generator use the same triangles | there is no generator |
| `src/export/glb.test.ts`: placed connectors only, their matrices and extras, node order and shared meshes; assumed and unplaced are absent; `bbox()` and non-connector nodes are exact | there are no connector nodes. Mutate each rule once to prove its assertion catches the error |
| `src/viewer/connectors.test.ts`: pick id and record id, instance visibility, section and x-ray edge ranges, status/edge style, old resources released after drawing | no connector meshes or edge ranges |
| `src/ui/inspector/connection.test.ts` and `ConnectorRows.test.tsx`: each choice, a null patch, two units, a duplicate choice, error text and the AluKit choice. Also test a stale entry not in `choices` | there is no control |
| `src/ui/viewport/words.test.ts`, `theme.test.ts`: every status, level, reason and world direction; light and dark contrast | connector records and tokens do not exist |
| A unit timing test and counters for the cases in §6 | there is no placement to time |

### 7.3 What must not change

Before building, save a JSON record from `105bcb9` (or the feature's exact base after the CI
fix) for **every fixture project and all 134 golden cases**: cut list, BOM, order, costs, machining
sheet, checks, problems, `bbox()` and every existing `derive` key, plus the cart's GLB. Use the same
date, lock, variant and case patch before and after, and include each project's variants. Compare
canonical bytes for every output.
Compare existing `derive` keys after removing only `connectors`. Report every other difference.

- Run the sweep a second time on the base, and change one value: the checker must find it.
- For each CT38 item added, derive a small project that uses it on a butt, once with its current
  item in the lock and once with **only the new geometry** added. All outputs but `connectors` must
  match. Adding a fastener set
  must make the check fail. Catalog-price, offer or lock changes are outside this comparison and
  must be listed instead.
- `draw.spec` still compares the app's and CLI's cut lists byte for byte. Keep the two-process
  derive test. `derive --json` from the same document must be byte-identical, including connector
  order and text; also compare reversed document order for everything but text where order is
  specified, and run on macOS and Linux. Keep `bbox()`'s exact cases.
- Old documents need no migration and keep their bytes. A document with `connector_sides` can't be
  opened for editing in an older AluKit, whose strict schema refuses that field; include that in
  the release note.

### 7.4 End to end

A new `tests/e2e/connectors.spec.ts` uses small copies of G52, G54, G55 and G56. Wait for the
drawn model, and for the page's own answers, not for time:

| Do | Expected |
|---|---|
| Open the unrolled case 1. Hover, click and right-click its bracket | The hover says the item, side, `placed` and box level. Picking it selects `c1`; the inspector and menu match. Its solid edge, box and joint marker are visible in both themes |
| Open the T | Dashed edges, plus the words "side assumed: +x or -x". Choose −x by keyboard. The app sends one step, the pose moves from (320, 0, 20) to (280, 0, 20), its edges become solid, and the inspector says "chosen". Undo restores all of that |
| Make the same edit with `alukit do` in another copy | The two documents and their derived JSON are byte-identical. With two tabs open, a CLI edit appears in each, with the correct pose and revision, in under **1 s** |
| Set a wrong side, then put it right | The error appears by its control and in Problems, and the rule's own choice stays drawn. Correcting it removes both the error and the old choice |
| Mirror, reverse, split, duplicate and undo a chosen side with `across_mm` | Each joint keeps the same physical side. Cut lists match the core's results; undo restores the document |
| Hide the connection, isolate its post, use the Connectors button, the section and the x-ray, and colour by item | Nothing hidden can be picked. Hiding the post doesn't hide its pin. The solid and dashed shapes behave as in §5, while joint markers and selection stay put. No view command changes the document or the order's readiness |
| Draw or move a bar of a joint with a connector, stop before Enter, cancel, then commit | The preview draws no new connector. On cancel nothing changes. On commit, scene and JSON use the same new revision, and an incomplete gesture sends no step |
| View a `none`, partial, box and estimated item | Each has its exact words and shape (or none). An unplaced item gives its reason, and its joint marker stays. It never appears as a generic part |
| Revisions on a project opened with no connectors: add a bracket, assume, choose, hide, make unplaced, then change to a pin. Repeat with the section plane on | **Zero shader links** on each measured revision. Turning on the section plane is measured separately. Removing any connector primer makes the test fail, except the solid edge's, and the x-ray's own object while the plane is off. Each of those should have the same program as something that is linked anyway, which the browser run decides |
| Move on the 1,008-bar lattice with a bracket on all butts | Its preview and step each take under **500 ms** at the server. Record the total and the split between derive, JSON and network; the existing lattice test still passes |

Run `view.spec`, `live.spec`, `move.spec` and `draw.spec` unchanged except for any additions the
integration pass lists, then the full suite. No JavaScript file may be over 500,000 bytes, and
since `main`'s startup fix a build fails if one is (`../ux/integration-decisions.md` 28–32). If
one passes it, split its code as the rest of the app does, rather than raising the limit. The
page's startup code may reach no Zod and no field of the inspector; `conventions.test.ts` walks
it.

## 8. The build

**Start only when the CI fix is on `main`.** Its result will be the base of
`feature/butt-connectors`. If the catalog pictures merge first, start from that merge instead, and
check their API before step 0. The plan's line numbers are from `105bcb9`; search by function name
after either merge.

**Step 0: the shared contract** (agent A, one reviewed commit on the feature branch, before B and
C start). It has **no placement and no shape generation**:

- the types of §2.7, with `Derived.connectors` and its JSON empty, and the `units` hand-over
  compiled but unused. The empty key must be in every derived output;
- `ConnectorSide`, `ConnectorSides` and the optional `connector_sides` field, the optional catalog
  `shape` in §4, with its schema tests but no geometry checks yet. Regenerate skill docs;
- the types and no-op functions in `src/mesh/connectors.ts`, and `display.connectors`, so B and C
  can compile. `connectorDrawing` returns undefined;
- the revision rule, with its tests. Add a placeholder to `docs/ux/contracts.md` with each
  interface and its owner.

This temporary state accepts a field that nothing uses yet, so **don't merge step 0 to `main`
alone**. All three agents branch from its exact commit, and no one changes these interfaces without
telling all the others. After step 0, A can build the derive data, B the shapes and GLB against
types and test data, and C the app against a model with fixed sample records, all in parallel.

| Agent | After step 0, owns | Depends on | Done when |
|---|---|---|---|
| **A: core and CLI** | New: `src/core/derive/{connectors,connector-index,convex}.ts`, their tests and `connectors-cost.test.ts`. Existing: `src/core/derive/{hardware,fastenings,attach,derive,types,output,cover,on-piece,patterns}.ts`; `src/core/project/schema.ts`; `src/core/commands/{rewrite,refs,geometry,mirror}.ts`; `src/core/revision/revision.ts`; `src/core/testing.ts`, `src/core/golden-gen.test.ts`, `src/cli/{edit,revision}.test.ts`; `skills/alukit/**`; `tests/fixtures/catalogs/test-bc/**` and G52–G57 | step 0 | §2 and G52–G57 work, including all edits and CLI/undo; before/after and timing checks pass; `hardware.ts` gives data to placement and contains no placement rule |
| **B: geometry, export and catalogs** | `src/mesh/{connectors,model,display,style}.ts` and their tests; `src/export/{model,glb}.ts` and `glb.test.ts`; `src/catalog/schema/items.ts`, `src/catalog/check.ts` and their tests; `catalogs/forseti/families/connectors.json`, the affected tests and the catalog source notes | step 0; A's records for the final GLB test, but not for shape tests | §4 and the GLB work. No CT38 box is in this version. Estimated shapes have an uncertainty and an independent second reading. The viewer and catalog-picture adapter can use the generator. No fastener sets, cuts, orders or `bbox()` change |
| **C: app** | `src/viewer/{scene,look,theme,pick}.ts` and affected tests, new `src/viewer/connectors.test.ts`; `src/ui/theme/tokens.ts` and tests; `src/ui/viewport/{viewer,Viewport,ViewControls,words}.ts(x)` and tests; `src/ui/inspector/{OtherFields,connection}.ts(x)`, new `ConnectorRows.tsx` and tests; `src/ui/icons/Icons.tsx`, `icons.test.ts`, and affected `src/ui/styles/**`; `tests/e2e/connectors.spec.ts`, `helpers.ts` if needed, and app timing | step 0 and sample data; final e2e needs A and B | §5, the keyboard, both themes, the app's edit path, draw/pick/hide/clip and every state, with its program primer, work. The browser has no placement or shape rules |

**Ownership.** Step 0's owner may edit B's and C's files only for the named contract stubs. After
step 0, A, B and C don't edit each other's files. A's needs for `src/mesh` or the catalogs go to B,
and B's and C's needs for the core go to A. No agent changes `docs/design.md`, the notes index, the
guide or the session log, so they don't conflict. If the base has renamed or moved a file, update
the ownership table **before** anyone edits it. Any new dependency is a separate decision and is
not expected. Before building, compare this list with the catalog-pictures branch. If both own
`model.ts`, `display.ts`, `Icons.tsx` or another file, merge that branch first or agree on one
owner; don't have both edit it.

**Order:** step 0 → A, B and C in parallel → integrate A and B → integrate C → full checks.

**Integration** (one new agent, who owns merge conflicts, docs and final verification):

1. Merge A, B and C with `--no-ff`. Confirm that the app uses derive's real records and the shared
   generator, not its sample. Check each interface's owner and code path again.
2. Run the independent hand scripts, all before/after comparisons, mutation checks, existing
   goldens, CLI and app equivalence, and generated files twice. Get a second reading for each added
   dimension. Check the CT100-286 conflict with a second source and, if a CT38 is added, its use
   on a butt.
3. Run the full gate **in the order in `CLAUDE.md`**, then the exact timing tests alone and against
   the previous `main` under the same load. Run the GLB in a standard viewer. Never loosen a gate
   to get a result. Measure the 50 ms target and rendering while idle, with the method and raw
   results in the note. Review shader links in normal use as well as the test.
4. **Designer review**, with someone who did not build the app: both themes at desktop and phone
   size; a keyboard; enlarged text; colour-vision simulation; light/dark/anodised/black bars; a
   small bracket and a 1,008-bar frame; box, estimated, partial and unplaced; placed, assumed,
   chosen and `reaches`; section and x-ray. Include the cases where a connector hides a marker,
   its side is hard to see, or a quick connector is inside its post. Rate every task and state;
   record what was really tested. Fix important findings and repeat those cases. Screenshots do
   not prove a 3D interaction or keyboard use.
5. Write the result in `docs/notes/butt-connectors-3d.md`, with the findings, changes, checks, all
   provenance and what wasn't checked. Update the design, guide, index and contracts together, and
   leave these plan decisions as a plan. Do not mark this feature done or lift the limit before
   the final gate.

**The design changes:** the changelog, then these sections, each marked *2.3*:

| Section | What changes |
|---|---|
| §3.2, §3.4 | the frame a connector's pose uses; corner, pin and shape data; what `frame` is **not** used for; where positions still don't turn |
| §4.5 | rewrite the "counted, not placed" limit: what has a pose, `connector_sides`, its edit behaviour, and the existing positions/sleeve/body limits |
| §4.6, §12, §13 | G52 to G57 and what has really been checked |
| §4.13 | verifying older revisions |
| §5.1, §5.5 | the final placement pass; when `connector_sides` gives errors, and that display reasons don't |
| §6, §7.3 | the field's command, references, mirror/reverse/split/copy rules and `derive --json --select connectors` |
| §8 | all of §5, the updated performance numbers and the items removed from "left for later" |
| §9 | placed connector nodes, levels and that `bbox()` leaves them out |
| §14 | calls 159–169 (below), as open calls |

Use these calls unless `main` has already used a number, in which case stop and get a new range:
**159** the geometry-based rule (bc 1–3); **160** pads, box and members (bc 4); **161** rounds and
assumed places (bc 5–6); **162** `connector_sides` and its edit rules (bc 7); **163** pin seats
and squareness (bc 8); **164** display only, the `bbox()` exception and its effects; **165** the
always-written derived key and old revisions (bc 10); **166** sourced shapes and their levels;
**167** the GLB only including placed connectors; **168** screws, T-nuts and sleeves not drawn;
**169**, added in the build: Select picks connectors, and the other tools pass through them. The
unnumbered ones, such as shader primers and instance choice, go in the build note.

The decisions and what was ruled out are in §2.9.

## 9. Not in this version

- **Plates**, including PLU40-01, whose data is for **side-by-side** bars and not a butt. They need
  which hole goes on which bar, a thickness and an outline. Try a coplanar-plate rule only once one
  real plate has all of these.
- Spacer plates, brackets turned across a wide face, slot travel, and brackets on grooveless bars,
  bodies, ends, stacks and angled joints. The item or the document would need to say more.
- Other quick connectors until the catalog gives each head's shape, size and the dimensions derive
  needs to seat it. A milled head needs its own seat, not the circular-head formula.
- Miters, splices, pivots, hinges and connectors with a butt body. Each needs its own frame and
  proof.
- Bodies of fastener sets and sleeves, screw lengths and engagement, and a new collision check.
  A through body has a known pose and could be a separate drawing feature, with its GLB and
  `bbox()` consequences decided then.
- Full solids for a possible-collision check. Box notes can be false alarms, and a body that passes
  through a drawn solid but misses its pads can still be shown as a warning. Use exact solids only
  when every surface is sourced.

## 10. Decisions for the owner

Work can start with these defaults, which can be changed before the release. Nothing here approves
a new fastener set or changes an existing order.

1. **When several sides fit, draw the assumed one?** *Default: yes, dashed, with words and a
   control.* If no, the view draws nothing until a side is chosen. The inspector still lists the
   sides.
2. **Should placed connectors be in `bbox()`?** *Default: no.* If yes, the box includes a
   bracket's real overhang, or its envelope, but existing size checks and an order's READY/BLOCKED
   can change without a document edit. Goldens would move, and there has to be a rule for assumed
   and partial connectors.
3. **Should a connector that has no place warn in Problems?** *Default: not in this version; the
   inspector explains.* If yes, existing projects get new diagnostics. First decide the severity
   for each reason, which gates they affect, and whether missing data is a project problem. This
   doesn't change the errors a wrong `connector_sides` gives.
4. **Should p. 33's six CT38 brackets be added now?** *Default: yes, after an independent check of
   each source, their intended use and that no order line changes, with a visible box first.*
   Existing projects get them only after a lock update. If no, the same work can ship with 5
   items. The other 9 placement candidates need a reviewed source or measurement, and aren't
   included. *This version has the 5 items and no CT38. Five of p. 33's six are candidates.
   CT38-10 isn't: the bracketed part of its catalog name gives only table tops (§1.2).*
5. **Fix the machining and fit problems in §3.3 next?** *Default: yes, as separate work after the
   drawing feature, starting with the angled quick connector and the reverse case.* They may change
   errors, machining and goldens, so they must not be added to this feature. If they wait, the
   current design limits and a warning before reversing need to say what is still wrong.

## 11. Risks and unknowns

- **Two equally valid physical sides can't be told apart from geometry.** MISUMI's and FRAMEpro's
  choice in that case wasn't found, so AluKit doesn't claim to copy a standard preference. The
  dashed state and field make the choice explicit. The owner may prefer not to draw it.
- **Groove and hole centres don't fully prove a fit.** Slots can adjust some holes, and a bracket
  could be turned across a bar. This version says it has no place rather than inventing a travel
  or direction. CT75's hole count, the other catalog candidates and CT100-286's hole size need
  checking against a source. Those reviews can change the total of 19 (the five placed today, the
  five CT38 candidates, and the 7 and 2 in §1.2), but not the five placed today.
- **The geometry can't prove that a bracket clears everything.** A member touching either pad always
  blocks, and the box marks a possible collision. A false note can happen where the box is empty,
  and parts without boxes, hardware and some bodies aren't included. Check important clearances in
  the physical design.
- **Performance isn't proven end to end.** The prototype excludes real generation, the final
  records, the viewer, GLB, dense place rounds and busy corners. A 50 ms derive may be missed. In
  that case, measure it, find the slow stage and fix it, rather than relaxing existing targets.
- **The catalog-picture work and CI fix aren't final here.** Recheck the base, item render API,
  shader variants and file ownership before step 0. Changes in those branches may move a line
  number without changing the plan's contract.
