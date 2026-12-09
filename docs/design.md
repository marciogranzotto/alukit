# AluKit: design (v1)

*Draft 2.3, 2026-11-26. Built from the decisions D1–D16 in [`BRAINSTORM.md`](../BRAINSTORM.md),
the Forseti survey [`research/forseti-inventory.md`](research/forseti-inventory.md), review 1
[`reviews/design-review-1.md`](reviews/design-review-1.md), the lessons and wishlist from the
reference project (an internal lab rack), and the M1.5 paper model of that project's frame
([`reviews/m1.5-paper-model-findings.md`](reviews/m1.5-paper-model-findings.md)). v1 is built
(§12), and this draft describes it as built, from the decision notes in
[`notes/`](notes/README.md). Everything here is open to veto: section 14 lists the calls made
without asking, section 15 maps every review finding to where it is resolved, and section 16 does
the same for the paper model's gaps.*

*Provenance labels: **verified** (run or checked against a source, with how), **read** (from the
named document), **inferred** (reasoning, not checked).*

## Draft 2.3 — what changed (2026-11-26)

v1 is built: M0–M6, then M4c and the gaps the acceptance found (§12). Draft 2.3 folds in the
decision notes and the 21 entries of [`notes/design-vs-built.md`](notes/design-vs-built.md) (cited
below as dvb), so that the design again describes the system as built. A recorded deviation that
proved the better choice is now the rule; a feature v1 does not have is stated as a **v1 limit**,
with the version that takes it up. Calls left for the owner's review are marked *open* (§14, call 6
and calls 31–34; after the second acceptance run, 36–38; after the third, 39; after the fourth,
40–44; call 6 has since been decided, under "UX redesign, S1" below; the later groups add theirs,
up to 63–64 after the decided frame's ninth run, 65–67 for the traced sections, 68–71 for the end
handles and the Move tool, 72–77 in "3D editing, E1", 78–79 in "3D editing, E0", 80–84 in "Gap X11", 85–89 in "3D editing, E2", 90–94 in "3D editing, E3", 95–99 in "3D editing, E4", 100–104 in "3D editing, E5", 105–107 in "3D editing, integration", 108 in "An end a failing joint claims", 109–114 in "Editing polish, core", 115–119 in "Editing polish, app", 120–124 in "Review fixes, joins", 125–129 in "Review fixes, machining and speed", 130–134 in "Review fixes, app", 135–137 in "Re-check fixes, core", 138–140 in "Re-check fixes, app", 141–143 in "The review's last items", 144–146 in "CI on Linux", 147–150 in "A price not given", 151–158 in "Catalog pictures", 159–169 in "Butt connectors in 3D", 170–173 in "Butt connectors in 3D: the designer review", 174–179 in "Butt connectors in 3D: the designer's re-check", 180–181 in "Butt connectors in 3D: the designer review's two look follow-ups", 182–184 in "The CT38 boxes", 185–192 in "Forseti's L shapes" and 193–202 in "Real connectors"). Changed text is marked *2.3*. The build was not changed for this draft, except as the
groups below record, from "After acceptance run 2" to "Real connectors". Notes are cited by
name and decision number ("m4a 13" is decision 13 of
[`notes/m4a-decisions.md`](notes/m4a-decisions.md)).

**§2 Conventions**

- Four unit suffixes for the stiffness, straightness and twist fields §3.4 names; canonical
  numbers snap to their grid only within `tol.snap`; every file is strict JSON with a `schema`; a
  direct edit is taken in as written (m1 3, 6, 7; m3b-doc 3; m4a 9; dvb 9).

**§3 Catalogs**

- §3.1: a stale override is an error and is not applied; a project's item reference always names
  its catalog. `services.json` is a v1 limit (m1 16, 19; m3a 6; m3b-order 13; dvb 14).
- §3.2: `clone_of` on any kind; one SKU in several stock lengths is one offer per length, keyed
  `<SKU>.<length>`, naming its `sku` (m1 22; m2a 8).
- §3.3: a groove chamber that narrows toward its floor, `taper_from_mm` and `bottom_mm` (m2a 10).
- §3.4: **fit by role** (gap A1) and **joint recipes**, `recipe: true` (A2); where `requires`
  machines, with the **end hole** into a through bar's end (A4); a fastener set counts per mount
  hole; fasteners gain `subtype`, `fits` and `dims`; a panel's mass follows from its thickness
  (acceptance-gaps A1, A2, A4; m1 26, 27; m2a 6a, 9; m3b-gen 28, 29; dvb 18, 19).
- §3.5: the `tslot` generator as built; no `channel` or `beam` generator yet, a v1 limit; arcs
  flattened at 0.5° (m1 34–36; a3-face-contact).

**§4 Projects**

- §4.3: a station with no face takes `off_mm` in local x and y (m3a 13).
- §4.5: **the faces of a layer**, bounding and inner, with stations, the fastener's walk through
  the material, the grip and the holes on them (gap A3; G29); a hole a sleeve passes **clears**
  it, by ISO 273 medium for its outside diameter or by `clearance_mm` (A7; G32); a butt's
  connector, counted per end and not placed, a v1 limit; a placeholder as a through body (gap
  G-B; G28); a miter declares its own angled cut; "end far from its face" is measured along the
  face's normal; the holes of `screw`, `tnut` and rail layers; the draw tool's auto-connect
  (a3-face-contact; acceptance-gaps A1, A4, A7; m3a 19, 23; m3b-gen 21–27; m4a 35; m4b 5, 6; m6,
  gap G-B; dvb 20).
- §4.6: golden cases G28 (M6) and G29–G32 (the acceptance gaps), their values copied from each
  fixture's `expected.json` (m6; a3-face-contact; acceptance-gaps).
- §4.8: a bent angle's legs, inside radius and required K-factor (open, call 33), one 90° bend in
  v1; project items hold numbers, default to supplier `local`, and take the hole and price rules
  as built (m6 1–15; dvb 17).
- §4.9: `cost(high)`, not `cost("high")`, since the language has no strings; accessors are for
  checks only; `bbox()` holds bars only, a v1 limit, *closed after acceptance run 3*; margins per
  operator (m3a 7, 8; m3b-doc 34, 37, 39; dvb 13).
- §4.10: cost lines take `only_in` and `not_in` (A5); `only_in` leaves an entity out of the
  document derived with no variant; what a swap replaces and what it leaves (acceptance-gaps A5;
  m5 3–6; dvb 15, 21).
- §4.11: a cost line's fields as built, its provenance `est` by default; `services_on` takes a
  list (A6); machining in v1 is priced only by a covering cost line (acceptance-gaps A5, A6;
  m3b-order 13–15, 17, 25, 32; dvb 14, 21).
- §4.13: when the lock is created and what `lock update` keeps; a revision holds every variant and
  its `as_of`, and is saved through the server when one runs; diff sides (m3b-doc 9–11; m4c 5, 6;
  m5 9–17).

**§5 The derived model**

- §5.1: stage 4 adds inner-face contact, end holes and sleeve clearances; stage 5 the machining
  sheet (acceptance-gaps; a3-face-contact; m6 18).
- §5.2: CI runs on Linux; the macOS run is the merge gate's (the repository's CI configuration).
- §5.3: kerf and trim defaults; end holes listed from their end; identity by where machining
  physically is; a rail's holes as one record (m3a 33; m3b-gen 5, 6, 32; acceptance-gaps A4).
- §5.4: a bar's mass from its centre-line length; joint recipes listed apart; the **machining
  sheet**; a v1 limit: only the order and the costs state the lock's hash, *closed after
  acceptance run 3* (m3b-gen 35, 36; acceptance-gaps A2; m6 18–22; m3b-doc 40; m3b-order).
- §5.5: fit by role; the order's date, `as_of`; a placeholder holds its own group; the cover does
  not avoid an out-of-stock offer (m3b-doc 41; m3b-order 5, 10; m6 16; dvb 16).

**§6 Commands**

- Merge patches for `set*`; what a cascade removes and what it refuses; `autoConnect`'s `optional`;
  the shape of a refusal (m3b-doc 12–14, 17; m4a 1; m4b 5).

**§7 Agent interface**

- §7.1: what "valid" means; `serve` refuses invalid files and holds the edit lock while it runs;
  the order of a step; the source tags; `undo`, `redo` and `log` need a server; `?variant=` and
  `?as_of=` on the API (m4a 5–17, 25, 41; m4c 1–6; dvb 8–10).
- §7.2: `Host` and `Origin` on static files too; `Sec-Fetch-Site`, the security headers and the
  one token-free path, `/api/health` (m4a 18–22; dvb 11).
- §7.3: `machining`, `redo`, `revision list` and `show`, `catalog schema`; the syntax of
  `derive --select`; `catalog search` and `import` (m4c 20–25; m6 18; dvb 12). `snapshot` in a
  fresh page stays the rule (open, call 34; m4b 29).
- §7.5: the skill's worked example runs as a test (m5 30–32).

**§8 Viewer and UI**

- The work plane defaults to the ground (open, call 32); snap targets add each bar's design line
  and the parts' datums and face centres; picking raycasts the bodies, snapping stays analytic; a
  Machining tab; the read-only banner is its own bar; the variant switch, the revision, export,
  the section plane, the catalog browser and the tabs as built; Connect builds pivots and fastened
  joints. v1 limits: editing an existing connection, dragging a node or an end, placeholder
  hatching, `W` on a part's face (m4a 34–38, 42; m4b 7–19, 25–28, 38–40; m4c 7–19; m6 28, 32;
  dvb 2–7).

**§9 Exports, §10 Stack, §11 Forseti**

- §9: the GLB's root node, its hole children and extras; the machining sheet; which outputs carry
  the lock's hash, every one *after acceptance run 3* (m5 22–27, 40; m6 18).
- §10: `serve` does not rebuild `dist/`, a v1 limit; the API in Vite's dev server; the pins as M0
  kept them, with vite's release-age exclusion still open (m4a 43, 44; the
  [build session log](sessions/2026-11-26-alukit-v1-build-session-log.md)).
- §11: 27 profile stems, not 25; connectors beyond the first families have no mounting model yet;
  two HIWIN editions disagree on MP and MY, open until loads (m2b 7, 14; std-hiwin-verification;
  the build session log).

**§12–§14**

- §12: every milestone is done; M4c and the gaps' work are rows of their own; M5's recorded manual
  run is not in the repository, its worked example runs as a test instead; the fixture list
  (every note).
- §13: the acceptance run of 2026-11-26 (tests 1–4 passed; failed overall on A1 and A3, with A2
  and A4–A7; all fixed); the re-run is under "After acceptance run 2" below (the build session
  log; acceptance-gaps; a3-face-contact).
- §14: calls 31–35, four of them open, and call 6 marked open.

### After acceptance run 2

The second run passed tests 1–4 with no exception and failed on gap A9; it found gap A8 too. Both
are fixed at their root, and the design follows the build
([`notes/acceptance-gaps-2.md`](notes/acceptance-gaps-2.md), cited as "acceptance-gaps-2"). No
value of G1–G32 moved.

- §3.4: fit by role gains a third way, a butt `held_by` another (A9); a requirement takes
  positions, `at_mm` or `at_holes`, read in the butting bar's section (A8); a splice taps one core
  per stud, at its `at_mm` (A8); `catalog check`'s `splice-taps` (acceptance-gaps-2 1, 3,
  9–14).
- §4.5: the butt's `held_by`, and **a through-fastener for two ends**: the holder, coaxial ends
  from the far side, one stud, one sleeve and one hole; the v1 limit on a connector's frame now
  says where positions are read (acceptance-gaps-2 1–8, 10).
- §4.6: golden cases G33 and G34, and the `test-stud` catalog (acceptance-gaps-2).
- §5.1: stage 4 adds machining at positions, splice taps per stud, `held_by`, and the check for
  one op made twice (acceptance-gaps-2 1–5, 9–16).
- §5.3: an end tap at a position, worded from the centre and turned with the piece
  (acceptance-gaps-2 9, 10).
- §5.5: a **Machining** check, two ops at one place (error); `held_by` and positions under ends
  and connections (acceptance-gaps-2 13, 15, 16).
- §12–§14: the second run's gaps row and fixtures; §13's second run (tests 1–4 passed with no
  exception; failed on A9; both gaps fixed); calls 36–38, all open.

### After acceptance run 3

The third run passed. Three v1 limits the design named are closed in the build, each with tests
written first, and the design no longer calls them limits
([`notes/v1-limits-closed.md`](notes/v1-limits-closed.md), cited as "v1-limits"). No golden value
moved; two of G34's fault cases and G31's tapped case gain an error (below).

- §4.11, §5.4, §9, §4.13: **every output states the stamp**. The cut list, the BOM, the machining
  sheet and `derive --json` state the lock's hash as the order and the costs did; the cut list
  and the costs state the oldest price read date beside the basis, and the order's and the costs'
  CSV the basis and the date as `stamp` rows; the server answers as the CLI, byte for byte;
  `revision verify` does not count a stamp a stored output lacks as drift (v1-limits 1–9).
- §4.9: **`bbox()` covers every body** the viewer draws and the GLB holds: bars, placed parts
  (project shapes, placeholders and catalog boxes) and face fasteners, from the same shapes and
  placement in `src/mesh/`; a placed part whose item gives no box makes the check that reads it an
  error (v1-limits 10–15).
- §3.4, §3.5, §5.1, §5.5, §13: **a tap into a bar's end is checked against its section's
  cores**: an end tap, a connector's in a butting or a through bar's end or a splice's, and a
  tapped end hole. On none of them, a `machining` error naming the bar, the end and the nearest
  cores; a section that gives no core positions (only a `tslot`'s `bores` do) an info. Two of
  G34's fault cases, their taps at the centre, gain that error beside the coincidence error, and
  G31's tapped case gains it, its M8 10.00 off the block's core; no value moves (v1-limits 16–21).
- §3.5, §5.5, §14: **every core a section's drawing shows, and the tap's fit to it**
  ([`notes/section-cores.md`](notes/section-cores.md)). Forseti's sections list all their cores:
  the base-40 profiles' Ø5 (M6) corner holes 4.5 mm in from both faces (on the 40x80, both
  80x80s, the 40x40 básico and enclausurado), the eight drawn sections' cores as a new `cores`
  list, each checked to be one of the outline's holes, the 20x40 V-slot's Ø5 and the 50x50's Ø13.7
  centre core as their pages print them. Each core carries `threads`, the vendor's labels for it
  (the drawing's "(M16)", else the shop's "Centro permite rosca"). A tap on a core must fit it: a
  labelled thread does (an M5 in the 20-series' Ø4.6, a forming tap's pre-hole); any other is
  judged as a cut thread, the core no wider than its largest 6H minor diameter and its tap drill
  at most one pitch over the core, so an M6 in an 80x80's corner hole passes and an M16 there is
  an error; an unlabelled thread AluKit has no tap drill or 6H tolerance for is an info. Call 39
  (open) is the one-pitch limit. No golden value moves; the envelopes' computed areas shrink by
  their new bores, and every bar keeps its published mass.

### After acceptance run 4

The fourth run passed, and found (F2) that `check` saw 2 of the 13 faults the reference frame's
own joint check lists at its screwed end joints, and that one derived result was wrong: an end hole
ran along the block's axis while its screw runs along the butting bar's. The three gaps are fixed
at their root, each with failing tests written first and a golden case worked by an independent
hand script ([`notes/f2-joint-geometry.md`](notes/f2-joint-geometry.md), cited as "f2"). No golden
value moved; the new checks flag earlier fixtures where their geometry really does what they
catch (below).

- §3.4, §4.5, §5.3, §5.5: **an end hole follows its fastener's axis**. A hole a connector requires
  in the through bar where it also taps the butting end is the clearance for a screw into that
  tap: it runs along the butting bar's axis through the position, from where that line meets the
  end face to the other end face (or its depth), and reports its exit and its angle to the face.
  A screw that would leave the block by a side first has no hole, a `connection` error; a hole
  whose wall breaks out of a side, at an angle or along the axis, is one too; a screw into the
  butting end that meets a side face at an angle is refused, a side hole being drilled square to
  its face; a tapped end hole at an angle is a `machining` error. The cut list and the order word
  the angle ("7.59° off square, exiting end b at …") (f2 1–8; G35). G31's spacer case gains the
  breakout error: its Ø9 hole, 16.00 off centre, stands 0.50 past the 40 block's side.
- §3.4, §4.5, §5.1, §5.5: **a butt's end face must sit on its face**. On the trimmed bars,
  each butting end face (its outline, grooves closed) is seen along the normal of the face it bears
  on (a side of the through bar's box whole across, its end face's outline, or a body's box face):
  past it by more than the connector's `overhang_mm`, else `defaults.butt.overhang_mm`, else 0,
  a `connection` warning that says how far and how much; a butting bar that goes into the body it
  bears on beyond the face, a `connection` error. `derive --json` gives each seat under `butts`
  (f2 9–17; G36). The warning appears on G2 (its through end stops at the node, half the post's end
  past it), G17 (the brace's 50 mm end on the 40 mm end, 5.00 past each side), G27 with n1 at
  z = 100, G31 and G35, and on the cart's beam (100 tall on 40 rails) and grip (45° on an end
  plate the arm's size), whose hand script now works the three.
- §4.5, §5.5: **a head seats on material**. At each station of a face connection the fastener's
  head, the stack's nut for a bolt, or a washer under either bears on the annulus from the hole
  out to its bearing diameter (`dw_mm`, `dk_mm`, `s_mm`; a washer's `d2_mm`), on the face's
  material: a bar's side less its grooves' openings. Below half of it on material, a `fit`
  warning with the fraction; on none, a `fit` error; a part that gives no diameter is not
  checked, an info naming its connections. `derive --json` gives each station's `seats`
  (f2 18–26; G37).
- §4.6, §12–§14: golden cases G35–G37 and the `test-seat` catalog; the fourth run's gaps row;
  calls 40–44, all open.

### After the alternative frame's acceptance

The first acceptance run on the reference project's second frame found gap X4, fixed at its root
with the failing tests written first ([`notes/x4-stock-length.md`](notes/x4-stock-length.md),
cited as "x4").

- §4.5, §4.6, §5.1, §5.3, §5.4, §12: **a piece is ordered at its span**, the length of straight
  stock it takes: its extent along the axis from one end cut's long point to the other's, over the
  box's corners. Two cuts that lean the same way, as parallel cuts do, put the long points on
  opposite edges, so the span is longer than the long-point length `cut_mm` (by w · tan θ for
  parallel cuts at θ); a trapezoid's span is its long point. Draft 2.3 ordered `cut_mm`, so a
  brace cut on two parallel faces was ordered 20 mm short (1118.03 for 1138.03 of bar). Derive,
  the cut list and its stock bars state `span_mm` with an angled end; ordering, billing, the
  choice of cut offer, `min_mm`/`max_mm`, nesting and the BOM's length use it. Golden case G38
  and its catalog `test-span`. A cut line two parallel pieces share in nesting is a **v1 limit**
  (x4). No golden value moved: no fixture had two cuts leaning the same way; the cart's angled
  lines state their span, equal to their long point (x4 1–10).

### After the alternative frame's acceptance, part 2

The alternative frame's acceptance also found joints AluKit could not write, and two of F2's v1
limits stood in its way. Each gap is fixed at its root with failing tests written first and a
golden case worked by an independent hand script
([`notes/x1-x3-f2ab.md`](notes/x1-x3-f2ab.md), cited as "x1").

- §3.4, §4.5, §5.5: **a blind fastener** (X1; G39). `fastening: "blind"` drills the hole the
  fastener's maker states (`hole_mm`) in every layer and only the near wall of a hollow last
  layer, where it grips; behind a solid last layer it goes through. Its grip, the material it
  passes, must lie in the item's `grip_min_mm` to `grip_max_mm`, else a `fit` error. Draft 2.3
  had only `bolt`, which drilled ISO 273 holes through both walls, and `screw`, which tapped the
  near wall (x1 1–6). Call 45.
- §3.4: **a plain bar held by a screw in a drilled hole** (X3; G40). Fit by role holds a solid
  through bar a fourth way: a `through-hole` through it, at a place where the connector taps the
  butting end, passed by a screw or bolt of its fastener set. A blind hole, a hole with no tap
  at its place, one too small for the screw, a set with no headed fastener, or an RHS or tube
  still fails, the error saying which (x1 7–12). The `fit` errors that drilled through bars
  already had gain that clause (no value moves). Call 46.
- §4.5: **a butt's stack** (X2; G41). `stack` lists the bars between the face a butt bears on and
  the butting end (an end plate, a packer). Stage 3 checks each lies flat on the one before and
  lifts the end plane by their depth; the end's seat is on the last. Stage 4 drills each where the
  through bar's holes' axes cross it, and fit holds each by the screw that clamps it (x1 13–19).
  Draft 2.3 could say an end plate only as `spacer_mm`, which drilled it nowhere. Call 47.
- §3.3, §3.4: **a fastener made to a standard** (F2a; G42). Catalogs define `standards`, tables of
  dimensions by thread; a fastener's `standard` cites one, and linking fills the dimensions it
  does not state from its row, so the head-seat check reads them. `std` holds four such tables,
  and the Forseti importer cites them for its socket, button, low-head and hex-head screws as
  estimates (89 items), so their seats are checked where they were infos (x1 20–25). Call 44
  revised; call 48.
- §4.5: **a butt connector's screw heads** (F2b; G43). Its screw seats its head on the through
  bar's far face where the connector drills a through-hole at the tap's place, checked as a face
  fastener's; else under the near face's groove lips, on them or on a T-nut seat from its sets,
  where the shank must pass the opening and the lip, seat and head the groove's depth and
  chamber; with neither, it has no way through, a `fit` error. Draft 2.3 checked no butt
  connector's screws (its v1 limit), so a head over a groove opening or past a groove's floor
  went unsaid (x1 26–31). G41's far-face head now warns (45.87 %). Call 49.
- §4.5, §5.5: **a tap over a groove's opening** (X5; G44). A tapped hole in a bar's face whose tap
  drill's circle lies more than half in a groove's opening is a `machining` error naming the face,
  the groove and the offset. Draft 2.3 checked that a T-nut lands on a groove, not that a tap
  lands off one, so a screw tapped on a profile's groove centre line passed (x1 32–35). The room
  for a head and its T-nut seat in a groove's depth is F2b's. Call 50.
- §4.5: **a sleeve through both walls** (X6; G45). A stack sleeve may say `walls: "both"`: it then
  runs from the nut-side wall's outer face, so `bore + 2t` passes both walls flush, and both
  walls' holes clear it by A7's rule. Draft 2.3's sleeve stood on the nut-side wall's inner face
  only, so that length overran the head-side wall into the next layer, counterbored it, and left
  the nut-side wall at the bolt's clearance (x1 36–38). The in-bore sleeve (A1, G32) is unchanged.
  Call 51.

### UX redesign, S1

Stream S1 of the [UX plan](ux/plan.md) (§4, §5.5) adds what the redesigned app needs from the
core, the server and the CLI, each with its CLI form, and fixes the plain bugs the plan found
(§2.2). No golden value moved; its decisions, and every output that changed with its old and new
text, are in [`ux/s1-decisions.md`](ux/s1-decisions.md) (cited as "s1").

- §5.5: **option wording**. With no option chosen, `option-not-sold` says what is sold, "sold only
  with finish anodised or black; choose one", where it said "not sold with" and nothing; the cut
  list's `no-offer` names the options in words, and what is sold when none matches (U10, BE-7;
  s1 1).
- §5.5: **the problem list**, `alukit.problems/1`: the check's diagnostics, the order's reasons
  and the open items as one list grouped by consequence, each in words with its targets and its
  fixes, never judged again (BE-3; s1 8–13).
- §6: **`setProject`**, a merge patch over the project's settings, catalogs confined to built-in
  ids and folders inside the project (BE-1; s1 4–6); **every command describes itself**, and a
  step reads in words (BE-4; s1 7); **a dry run** (BE-2; s1 14–16).
- §7.1: `GET /api/problems`; `dryRun` on `POST /api/commands`; the log's and the events' `text`;
  `--as agent:<name>` reaches the log as that agent (U57, BE-10; s1 2).
- §7.3: `alukit problems`; `alukit do --dry-run`; `alukit catalog search --prefer`, and a bar of
  the size a query writes ranks above an item that only mentions it (U14, BE-8; s1 3).
- §4.5, §14 call 6: **the corner rule** is `autoConnect`'s `prefer`, `vertical` (the rule as it
  was, the default), `x`, `y` or `first`, else the project's `defaults.corner`; call 6 is
  decided by D-UX-9 (BE-5; s1 19).
- §6, §7.3: **`addFrame`** and `alukit add frame`, a box frame in one step, outside faces flush
  with its size (BE-6, D-UX-8; s1 20–23).
- §7.1: **restore keeps what it writes over**, in `.alukit/rejected/` (BE-9, D-UX-15; s1 24).
- §7.3: `alukit snapshot --theme`, dark by default (BE-11, D-UX-21; s1 25); the catalog list's
  **`from` price** (BE-12; s1 26); `alukit new` says when no catalog it names sells T-slot
  profile (D-UX-7; s1 27).

### After the round-3 acceptance

The round-3 acceptance (§13) found that a quick connector's cross hole could not be placed (X7), and
two gaps beside it in F2b's head seats (X8, F7). Each is fixed at its root with failing tests
written first and a golden case worked by an independent hand script
([`notes/x7-x8-f7.md`](notes/x7-x8-f7.md), cited as "x7").

- §3.4, §5.5: **an access hole at its connector's core** (X7; G46). A hole in the butting bar's
  side takes positions: over each, `from_end_mm` from the end, square to the face nearest the
  position and offset across it; a blind one that does not reach its position is a `connection`
  error. Draft 2.3 refused positions on it and drilled `+y` on the centre line, so a two-core end
  put both holes in one place (x7 1–5). Call 52.
- §3.4: **a connector in a fastener set** (X7; G46, G47). A recipe holds bought connectors in a
  mount's set, each at every hole of the mount, bringing its own machining and head there, so a
  connector's data lives once, in its item; one with fastener sets of its own, or under a mount off
  the joint's plane, is a `connection` error (x7 6–9). Call 53.
- §3.4, §4.5: **a connector's own head** (X8; G47). A connector whose `dims` give a head diameter
  has a head, seated under the lips by F2b's rules at its place; a headed connector counted by
  `qty` above one is a `connection` error that points to a recipe. Draft 2.3 found heads only
  through a screw into a tap (x7 10–13). Call 54.
- §4.5: **a domed head** (X8; G47). A head that gives `rf_mm` is a spherical cap over a rim, checked
  against the chamber at every depth exactly; derive reports the room left to the floor and the
  wall. Draft 2.3 took every head as a cylinder, so the quick connector's pin, written as Ø18 x 4.6,
  was refused against a 17.52 chamber at its top edge, where its dome clears the chamber by 2.01 a
  side (x7 14–17). Call 55.
- §4.5: **a far-face head on the hole F2 makes** (F7; G48). Seated only where F2 made the hole, on
  its axis; draft 2.3 seated one, along the end's normal, where F2 had refused the hole (x7 18–20).
  Call 56.
- §11: **the quick connector's data** in the Forseti catalog, a layer-2 family file with each
  field's source, and the importer's table that names it (x7 21–24).
- §12, §13: the round's gaps row and its result. No golden value or fixture diagnostic moved; G43's
  head under the lips reports its room besides (x7 25).

### After the round-4 acceptance

The round-4 acceptance found a cross hole drilled into a face another member covers (X9), a head
under the lips credited with the face beside the opening rather than the lips' underside (F8), and
two Forseti profiles that took another profile's groove (F9). Each is fixed at its root with failing
tests written first and a golden case worked by an independent hand script
([`notes/x9-f8-f9.md`](notes/x9-f8-f9.md), cited as "x9").

- §3.4: **a side hole's mouth clear of the other members** (X9; G49). Derive drills a cross hole
  from the nearest face that reaches its position and whose mouth no other member stands in front
  of, within the tool's room (`access_mm`, default 30); with no position, `+y` while clear. A
  requirement (`face`) or a mount's hole may name the face; a covered named face, or no clear face,
  is a `connection` error naming who covers it and how much of the mouth (x9 1–6). Calls 57, 58.
- §5.3: **the machining sheet names the face** (X9). Each bar line carries its machining in the
  cut list's words (x9 7). Call 59.
- §4.5: **a head on the lips' underside** (F8; G49). The bearing is read just above the lip's depth,
  where a hooked lip ends at its hook; a groove type or a section may give the hook (`hook_mm`,
  `wall_mm`), and the `tslot` envelope draws it (x9 8–10). Call 60.
- §3.3, §3.5: **a section's own groove** (F9; G49). `groove_dims` on a section replaces its groove
  type's dimensions, each with its source; `unread` ones are not judged on, and check says so, an
  info (x9 11–14). Call 61.
- §11: **Forseti's own grooves**. Every exact outline measured for its own; the 40x80 and the 80x80
  básico printed values and raster readings with a range; the closed profiles what they print; the
  groove type c8-40 gains the 40x40 básico's hooks (x9 15–20). Call 62.
- §12: the round's gaps row. No golden value or fixture diagnostic moved; the Forseti end-to-end
  test's heads now warn (38.75 %), and the cart's machining sheet lists each line's machining
  (x9, golden values).

### UX redesign, integration

Streams S2 to S5 of the [UX plan](ux/plan.md) rebuilt the app (the shell, the 3D view, the visual
system and the sheets, the tools and the inspector), and an integration pass joined them. §8 now
states the result; the stream notes keep the detail: [`ux/s2-decisions.md`](ux/s2-decisions.md)
to [`ux/s5-decisions.md`](ux/s5-decisions.md) (cited as "s2" to "s5") and
[`ux/integration-decisions.md`](ux/integration-decisions.md) ("int"). No golden value or derived
output moved, nor the GLB's bytes (s3 10).

- §8 Layout: **the parts bin over the outline**, the catalog wide over the left column and the
  view, the tool rail and the command bar on the view, the status bar under it, the inspector
  with the project panel, and **the sheets** (Cut list, BOM, Machining, Order & costs, Problems,
  Records) in place of the drawer's ten tabs (D-UX-1 to D-UX-5; s2 1–6, 18).
- §8: **a step in words** ("Undo · claude: add bar b35"), the question before undoing another
  source's step, "Step n", toasts for another source's step, refusals where they happened, the
  readiness pill from the problem list (D-UX-3, D-UX-14, D-UX-20; s2 12–16).
- §8: **the start card** (a box frame, the first bar by size, profile and finish, the example) and
  **Project settings** as one `setProject`, offering the built-in catalogs by name (D-UX-6,
  D-UX-25; s2 7–11; int 20–22). §7.1: `GET /api/catalog` lists the built-in catalogs.
- §8 Tools: **the command bar and typed values** (expressions with units; a param keeps driving
  what reads it), `Esc` one level at a time, the arrow-key locks, `Space` to chain, a start typed
  or taken from the selection, the box frame tool `G`, Pattern on `X`, place on the click, and
  Connect's pick checks and full diagnostics (D-UX-5, D-UX-8, D-UX-16 to D-UX-18; s5 1–24).
- §8 Tools: **the joint preview** from a dry run of the gesture, flipped with `Tab`, asked only
  when an end touches a bar (D-UX-11; s5 10–12; int 18). **Delete** lists a cascade before it
  happens (D-UX-13; s5 29–32).
- §8: **the inspector edits in place**, never overwriting what a param drives; **a corner** is
  where ends meet, with its arrangements per corner rule, applied as one step, to one corner or
  every matching one (D-UX-9, D-UX-10; s3 1–5; s5 25–28, 34–39).
- §7.1, §7.3: **`GET /api/arrangements` and `alukit arrangements`**, every rule for a set of
  corners in one call, sharing the derive: 244 ms against 670 ms for the four dry runs it replaces
  on 1,018 bars (int 13–17).
- §8 Rendering: the visual spec's lights, fog and background, outline and detail edges from the
  section, light edges on a dark body, a selection that cannot hide, hover, joint markers and
  problem badges, colour by item, the ground and the gizmo (D-UX-23; s3 6–23). A revision's old
  model is disposed after the frame that draws the new one, so the live update links no shader
  program again (s3 27–29).
- §8: **the visual system** (s4): tokens for a dark and a light theme, IBM Plex bundled, number
  formats, one table system with "Selection only", and each sheet's contents (D-UX-21, D-UX-22).
- §8: **code loading**: three.js in two chunks of its own, 176 kB smaller once camera-controls
  is installed with only the classes it uses; the flows only some sessions open load on first use;
  no chunk passes 500 kB, so the build raises no limit (int 1–12).
- §8 Targets: the bars' frame rate is measured on an M1 Max (s3 24, 25); the rest stays *not
  verified*.
- §6: **`addFrame` refuses a frame with no item** (none given, no default bar), saying so; it
  refused at its first corner as if no bar end met there (int 26).

### After the decided frame's ninth run

The decided frame's ninth acceptance run passed its four tests and found two gaps in X9's cross-hole
check: a cover that arrives after assembly could not be written (F11), and a cross hole's face could
be named only in the catalog (F12). Both are fixed at their root with failing tests written first and
a golden case worked by an independent hand script ([`notes/f11-f12.md`](notes/f11-f12.md), cited as
"f11").

- §3.4, §4.4, §4.7: **a member placed after assembly** (F11; G50). A bar or a placed part takes
  `after_assembly: true` (a wall the frame is set against, a panel fitted last), and a part on such a
  bar arrives with it. The tool turns through a cross hole's mouth when the joint is made, so such a
  member does not cover it then, unless the joint itself joins a member placed after assembly: of the
  faces that reach the core, the nearest no member covers wins, else the nearest only such members
  cover, a `connection` warning naming them (the joint cannot be re-tightened once they are in
  place). A named face only they cover is that warning, not X9's error. Draft 2.3 counted every member
  as standing when the joint is made, so the run's five wall-side holes were errors (f11 1–9). Call 63.
- §4.5: **a cross hole's face named on the connection** (F12; G50). A butt, miter, splice or pivot
  takes `hole_faces`, per butting end: one face for all its side holes, or one per hole by its
  position, over the recipe's or the requirement's, judged as a named face is. An entry for no end,
  for an end with no side hole, at a position no hole stands at, or with no connector is a
  `connection` error, and not used. Its keys follow the ends through every edit, and go with them.
  Draft 2.3 named faces only in the catalog, so the run's faces took 8 recipes and 5 split butts
  (f11 10–16). Call 64.
- §12, §13: the run's gaps row and its result. No golden value or fixture diagnostic moved; the
  acceptance frame's check is unchanged, and with its walls marked its five wall-side errors become
  warnings (f11, what moved).

### Forseti traced sections

19 of Forseti's 27 profile sections were T-slot envelopes. The catalogue draws 13 of them as filled
raster images, one as a raster line drawing and one as a vector path the build had missed; each
now has its real outline where it passes a check against the published values
([`notes/forseti-traced-sections.md`](notes/forseti-traced-sections.md), cited as "ts").

- §3.5: **a traced section** states its method and uncertainty and is accepted within 2 % of the
  published area and 4 % of the published inertias; a trace outside them is not shipped (ts, the
  check). Call 65.
- §3.6: **`catalog check` holds a traced section to its tolerance**, not 1 %, and reports a
  `traced-area` or `traced-inertia` error beyond it that no override accepts (ts). Call 65.
- §11: **9 exact, 8 traced, 10 parametric.** The 20x20 V-slot's vector outline; eight traces
  accepted, the worst −1.34 % of area and +1.48 % of inertia; five refused, each with its errors
  in its note. Each traced section measures its own groove on its trace and takes as printed what
  its page prints; the face-plate 30x30's printed inertias go to its outline's axes (ts, per
  profile; grooves). Calls 66, 67.
- No mass moved, nor any golden value or fixture diagnostic. The two acceptance frames' checks
  keep their errors; the heads under and on the 40x80 bear up to 1.8 points of their seat less or
  0.6 more, and its end faces lose 2 mm² to the trace's rounded corners, all warnings before and
  after (ts, what moved).

### End handles and the length label (after the UX redesign)

The owner asked, using the app, to grab a bar's end and extend it, attaching to the bars it meets,
and to type a new length on the selected bar's label. The note is
[`ux/drag-ends-decisions.md`](ux/drag-ends-decisions.md) ("ends"). No golden value or derived
output moved.

- §6: **`moveEnd`** moves one end of a bar along its own axis, to a design length, a cut length, by
  a distance, or onto another bar's line or end; `detach` frees an end a node, a station, another
  bar's end or a butt holds; it refuses an end a pivot, miter, splice or its own plane sets, and a
  coordinate a param drives (ends 9, 10, 15; calls 68, 69).
- §8: the v1 limit on dragging bar ends is lifted: **end handles** on a selected bar drag an end
  along its axis, snapping onto other bars' lines and ends and to whole millimetres of cut, with
  the joint preview before the release and one step after it (ends 1–8). **The length label**
  says "cut" and takes a typed cut length, moving the end the inspector's rule picks (ends 12–14).

### The Move tool and `transform` (after the UX redesign)

The owner asked how to move an item; the app had no way. The [editing
audit](ux/editing-audit.md) specified one core command for it (E-UX-3 to E-UX-5, task E1.1). The
note is the same [`ux/drag-ends-decisions.md`](ux/drag-ends-decisions.md), "The Move tool"
(cited "move"). No golden value or derived output moved.

- §6: **`transform`** moves or turns nodes, bars, runs, parts and pattern templates as one step,
  keeping what is written in its form (`W` moved by 100 is `W + 100`); what joins the moved set to
  the rest follows (joined ends slide along their own bars to stay on it) or, with `joined:
  "detach"`, is freed (move 1–9; calls 70, 71).
- §7.3: **`alukit move`** and **`alukit rotate`**, sugar over `do` for one `transform` (move 10).
- §8 Tools: **Move, `D`**: drag the selection or what is pressed, or click a base point and then
  where it goes; snaps, `→ ← ↑` locks, typed offsets, the moved bars drawn where they would be,
  the dry run's words before the release, Alt to detach; one step (move 11–18).

### 3D editing, E2

Stream E2 of the [editing audit](ux/editing-audit.md) builds selection, visibility, the menus and
navigation ([`ux/e2-decisions.md`](ux/e2-decisions.md), cited as "e2"; the interfaces in
[`ux/contracts.md`](ux/contracts.md)). Each is built test first. Nothing in the document, the
commands or the outputs changes; `alukit query` gains one form.

- §8: **the context menu everywhere**: on an outline row or a group's head (about its members), and
  from Shift+F10 or the Menu key, about the selection; a right-drag still pans. The selection
  header's buttons are the registry's edits, greyed with why (e2 1–4).
- §8, §7.3: **select all (Ctrl/Cmd+A), similar, the same tags, connected and the whole assembly**,
  from the menu; a click on an outline group's head selects its members, its twisty still opens
  and closes it. The app asks the server's `GET /api/query`, which selects as `alukit query` does;
  **`alukit query` takes `like:<id> by tag`** (e2 5–9). Calls 86, 89.
- §8: **a box drawn right to left is a crossing**, dashed, and takes what it touches; left to right
  a window, solid, takes what lies inside (e2 10). Call 87.
- §8: **hide (H), isolate (Shift+H), show all (Alt+H)**, by visibility, so no shader program links;
  a hidden body is not picked, snapped to, boxed or framed; the status bar says how many are hidden
  with Show all, and the outline marks them (e2 11–15). Call 85.
- §8: **the size readout**: the selection's W × D × H, or the model's, in the status bar, and as a
  box in the view while Alt is held (e2 16, 17).
- §8: **Mouse or Trackpad navigation**, a preference in the help: with Trackpad a two-finger scroll
  pans; a pinch zooms in both, and in perspective it dollies (e2 18, 19). Call 88.
- §8: **the palette arms the document's default bar whenever it has no bar and the default
  changes**, so after the start card's frame B draws a bar of its profile (the audit's D1; e2 20).
- §8: **labels over the view stay inside it, and clear of the gizmo**; the selected bar's label
  was cut off at the view's right edge, and could cover Rotate's ring and take its press (e2 21,
  23).

### 3D editing, E1

The [editing audit](ux/editing-audit.md) (2026-11-27) found the model far ahead of the app, and
four defects on the way; stream E1 builds the core and CLI half of its plan
([`ux/e1-decisions.md`](ux/e1-decisions.md), cited as "e1"). Drop 1 is E1.5, E1.2 and E1.3; drop 2
is E1.4 and E1.6; E1.1 is `transform`, under "The Move tool and `transform`" above. Each is built test first; the audit's brace is a fixture, `tests/fixtures/brace`,
worked by hand in its test.

- §4.5 Default connection: **an end at a joined corner joins it** (E-UX-12, D4). A brace drawn into
  a box frame's corner, whose other ends are all claimed, butts on the corner's through bar, with a
  butt of its own that leaves the post's end to the corner's butt (`through_end: "none"`). The
  audit's brace was refused, "only b13 meets at that point: nothing butts on it" (e1 1, 3, 4).
  Calls 72, 73.
- §4.5: **an angled end `autoConnect` makes declares its cut** (E-UX-11, D3), `cut: "angle"`, in the
  same step, by derive's own angle; a square end declares nothing, so the box frame's documents and
  draw.spec's cut list are unchanged (e1 5). Call 74.
- §4.5, §5.5: **an end a provider claims is joined, even where its claim fails**: `autoConnect`
  leaves it, and the unconnected ends do not list it, since the failure is its own error. G10 and
  G11 each lose a false `unconnected` warning (e1 2, what moved). Call 73.
- §5.5 The problem list: **words for every diagnostic code**, held by the type of a diagnostic's
  code; "Cut it on the face" and "Cut it square" for an angled end not declared; an open corner's
  join offered only where the default butt would join it, by `autoConnect`'s own rule (D3, D4; e1
  1, 7–9). The titles of G07, G10, G11 and G20's problems change; no other diagnostic moved.
- §7.3: **`alukit query` selects `like:b1`** (b1's kind, item and options) **and `connected:b1`**
  (the bars connections join to it; `connected*:` the whole assembly), the core of the app's
  "select similar" and "select connected" (E1.5; e1 10, 11). Call 75.
- The audit's other defect, a claimed end whose words read "open: nothing joins it" (D2), is the
  inspector's words, not the core's: left to its stream (e1 12).
- §7.1, §7.3: **a corner's arrangements include a miter and a splice** (E1.4): for a corner of two
  ends, the batch that takes the corner's joint out and adds a miter (or splice) of its ends, run
  as a dry run and judged by derive, or refused with derive's words; `rule=miter`, `rule=splice`.
  Taking a corner's joint out now removes a miter or splice of its ends too, so a corner rule's
  arrangement can follow a joint's. On G01's corner the miter takes b2 from 580 to 620 (e1 13–15).
  Call 76.
- §6: **a dry run lists the parts it adds** (E1.6), each with its item and where it lands (the bar
  and the distance along it, and its origin), so a preview of `mirror`, `array` or
  `explodePattern` reads the parts as it reads the bars and their cuts; `explodePattern`'s answer
  names which drawn copy each new entity is (e1 16, 17). Call 77.
- §3.5: **a mass computed from a traced section's area is `est`**, as the fidelity table says; it
  was tagged `calc`. A computed value's provenance follows its section's fidelity. No mass moved:
  each of the eight traced Forseti profiles publishes its mass (e1 18).

### 3D editing, E0

Stream E0 of the [editing audit](ux/editing-audit.md) builds the app's shared contracts for the
editing streams ([`ux/e0-decisions.md`](ux/e0-decisions.md), cited as "e0"; the interfaces in
[`ux/contracts.md`](ux/contracts.md)): the tools' wiring split one module per tool, an action
registry, a pick that names the face and station, a context menu, hidden and isolated view state,
gizmo primitives and the batch builders' module. Nothing in the document, the commands or the
outputs changes. §8 states these since the round's integration ("3D editing, integration", below).

- §8: **every edit is an action in one registry**, which binds its keys and which the help and the
  context menu read; the help lists each action's keys, then the keys of a gesture or a tool's
  letter (e0 4–9). Call 78.
- §8: **a right-click that does not move opens a context menu** in the view, in Select, on what is
  under the pointer or the selection; a right-drag still pans (e0 10, 11). Call 79.

### Gap X11

An acceptance run modelled the room its frame stands in (the walls and the floor) as placeholder
parts, so that X9's cover test and F11's `after_assembly` could read them, and measured what that
cost: the room entered the BOM, the order (placeholder lines that block it, "a placeholder, not a
part to order") and `bbox()`, and a floor slab 30 thick under z = 0 moved a size check from 2230 to
2260. Nothing could say a member is context, not part of the build. Fixed at its root, with failing
tests written first and a golden case worked by an independent hand script
([`notes/x11.md`](notes/x11.md), cited as "x11").

- §4.4, §4.5, §4.7: **context** (G51). A bar, a placed part or a butt's through body takes
  `"context": true` (a wall, the floor, a bench the frame is fixed to, a clearance envelope): it is
  drawn and checked against, as before, but not cut, counted, bought or weighed, and not in
  `bbox()`. A connection whose every member is context is the context's own and brings nothing; one
  with a built member is the build's. A part on a context bar is bought unless it says so too.
  CAD and BIM tools mark such geometry per occurrence and leave it out of the BOM, the quantities and
  the mass (x11, sources and 1–7). Calls 80, 82, 83.
- §4.9, §5.3, §5.4, §5.5: **what each output does with it**. The cut list cuts no context bar; the
  BOM counts and weighs none and lists it apart, as joint recipes are; the order, the costs and
  `mass()` follow; the machining sheet lists what the build machines on a context bar as made in
  place; `bbox()` is the build's extent; a butt between context members asks for no connector
  (x11 8–14). Calls 81, 82, 84.
- §8, §9: **the view and the GLB** draw context translucent in its own tone, with materials made
  once, and the GLB keeps it, flagged, in a material of its own and with no SKU or cut length
  (x11 15, 16). Call 84.
- §4.6, §12, §13: G51, the gap's row and the run's frame measured with its room marked. No golden
  value or fixture output moved (x11, what moved).
- §4.5, a correction: a butt's through body is counted and **not drawn**, a v1 limit; the text said
  "drawn and counted" (x11, not done here).

### 3D editing, E3

Stream E3 of the [editing audit](ux/editing-audit.md) builds the transform and copy tools
([`ux/e3-decisions.md`](ux/e3-decisions.md), cited as "e3"; the interfaces in
[`ux/contracts.md`](ux/contracts.md), "Editing round: E3 changes"). Every edit is a command the
core had: `transform`, `mirror`, `array`, `removeEntity` and `autoConnect`, so nothing in the
document, the commands or the CLI changes. §8 states these since the round's integration
("3D editing, integration", below).

- §8: **Rotate is a tool, `Q`**: the gizmo's rings at the selection's centre; a click on a snap
  is the centre, Enter the selection's; X, Y or Z (Z at first); a typed angle, or a ring dragged
  in 15° steps whose release commits; one `transform` turn, then a join at each turned bar's
  ends, as Move (e3 1–5). Call 90.
- §8: **Duplicate (Ctrl/Cmd+D) and Paste (Ctrl/Cmd+V) are Move's session on a copy**, one `array`
  along the offset with a join at each new bar's ends; `4x` and `/4` typed after the offset make
  more; the first click on a snap is a Duplicate's base point; a paste hangs from the pointer by
  the copied entities' lowest corner; Copy (Ctrl/Cmd+C) remembers the selection in the tab; the
  copies are selected after the step (e3 8–10). Call 91.
- §8: **Mirror, in the menu**: a plane square to X, Y or Z through the selection's centre, a snap
  or a typed coordinate; "Remove the originals" removes what was mirrored, with its cascade, in
  the same step; the images are selected after it (e3 6, 7). Call 92.
- §8: **Align, in the menu**: a click on a bar's face moves the selection along its normal until
  its own face that looks the same way is flush, one `transform` (e3 16). Call 93.
- §8: **a part selected alone shows the gizmo's arrow along its bar**, which a drag slides it by,
  as a `transform` (e3 17); **a live gesture's keys are its own wherever the focus is**, but in a
  text field, a dialog or a menu (e3 13); every preview is local, and a dry run comes after a
  snap, a typed value or a rest (e3 5, 11; **measured**: at most 4 dry runs in 60 pointer moves).
  Call 94.

### 3D editing, E5

Stream E5 of the [editing audit](ux/editing-audit.md) makes what was made editable in the
inspector ([`ux/e5-decisions.md`](ux/e5-decisions.md), cited as "e5"): connections, live patterns,
parts and a corner's joint. No command is new; each edit is a merge patch through `setConnection`,
`setPattern` or `setPart`, or `explodePattern`, sent as `alukit do` sends it, one step each.
The document and the outputs do not change; one command check is fixed (the last bullet). §8's
text states these since the round's integration ("3D editing, integration", below).

- §8 Inspector: **a face joint's fields edit**, in the Connect tool's own form filled from the
  joint, as one `setConnection` of what changed; a field written in a form the form cannot show
  (a sleeve in the stack) is kept as written. Its layers are re-picked in Connect, which offers to
  replace the joint's (E-UX-14; e5 19–22). Lifts §8's v1 limit that only a butt edits. Call 100.
- §8 Inspector: **a pivot's base, axis and hinge, a mitre's and a splice's connector, quantity
  and gap, a butt's spacer and through end** edit, each row its own step and its own refusal; a
  connector is chosen among those that join that way (e5 1–3, 14–16). Call 104.
- §8 Inspector: **the face each butting end's cross holes go in from** (§4.5 `hole_faces`), one
  face per end or AluKit's choice; a face per hole shows in words (e5 17, 18). Call 102.
- §8 Inspector: **a live pattern's along, pitch, count, offsets and skips edit**, and **Explode**
  is one step that selects what it made; the Pattern tool's pitch takes expressions and params as
  typed, as every length does (the audit's D5; E-UX-13; e5 4–8). Call 103.
- §8 Inspector: **a part's Replace, its groove and its offset** (e5 23–25).
- §8 Corner inspector: **a corner of two ends lists the mitre and the splice derive accepts**
  beside the butts, from the same answer; Apply to matching corners asks derive to judge them all
  first; Flip stays which bar runs through (E1.4; e5 9–13). Call 101.
- §8: **Edit, Change connector, Explode and Replace part are actions**, in the menu; a joint
  marker's menu offers its one joint's Edit and Change connector (e5 26–28).
- §6: **a command accepts `bore` in a sleeve's `len_mm`**, as §4.5 and derive read it; every
  command that wrote a face joint with a sleeve cut to `bore` was refused, the cart's c23's edits
  among them. The schema names the names a field's expression binds besides the params
  (`exprNames`), and the check reads them there; `bore` elsewhere is still not a param (e5 29).

### 3D editing, E4

Stream E4 of the [editing audit](ux/editing-audit.md) edits a bar's ends, offset, anchor, holes
and length, splits and reverses it, edits several selected at once and a node's place
([`ux/e4-decisions.md`](ux/e4-decisions.md), cited as "e4"; the interfaces in
[`ux/contracts.md`](ux/contracts.md), "Editing round: E4 changes"). Every edit is a command the
core had (`setBar`, `setConnection`, `removeEntity`, `splitBar`, `reverseBar`, `moveNode`,
`label`, `tag`), so nothing in the document, the commands or the CLI changes; the server's view
model gains derive's claims, which `alukit.derived/1` does not carry. §8 states these since the
round's integration ("3D editing, integration", below).

- §8: **an end's words name the joint that claims it, even when the joint fails** ("butts on b3
  (c9); the joint fails, so it is square"), read from derive's claims, so a failed claim no
  longer reads as an open end with a Join that `autoConnect` refuses (D2; e4 1). Call 95.
- §8: **an end's row edits its cut, its extension and its plane** (by its joint, stopped at a
  face the end's line meets, flush with a near end, or picked in the view with the next click in
  Select), and **frees it from its joint**; a plane replaces the joint in the same step and
  declares an angled cut (E-UX-11; e4 2–6). Call 96.
- §8: **the bar's actions** (Split here, Split at…, Reverse, Add a hole here…) are on the menu and
  in the inspector's action row; each hole is a row that edits and removes it, one `setBar` of the
  whole list; the Offset row names each section axis by its world direction (e4 7–12). Call 97.
- §8: **several selected share fields**: options (one profile), anchor, roll, label and tags, each
  its shared value or "varies", one step (E-UX-15; e4 13–15). Call 98.
- §8: **a length is typed as a value or an expression** and a param is written as typed; end b,
  end a or both from the middle move (E-UX-16); **a node's fields move it through `moveNode`**, so
  every bar end at it follows (e4 16–18). Call 99.
- §5.4: the BOM's Markdown marks an estimated mass `(est)`, as a computed one is marked `(calc)`
  (e4 22).

### An end a failing joint claims (after 3D editing, E4)

E4 found that an end whose joint fails (an angled end that declares no cut, a miter it cannot
make) was held by nothing: `moveEnd` and the end handles read the derived plane's provider, which
for a failed claim is the default. Fixed in the core ([e4](ux/e4-decisions.md) 23, 24). No golden
value, fixture diagnostic or derived output moved; no command was added.

- §6: **`moveEnd` holds an end by the providers that claim it**, whether or not the joint
  derives: a failing butt's end needs `detach`, and the refusal says the joint fails; a failing
  miter's is refused. An end two butts claim is dropped from both, and the answer's `detached` is
  a list. `transform` already read the document's connections, so its follow and detach keep or
  free such an end as a working one's (e4 23, 24). Call 108.
- §8: the end handles and the length label read the same hold, so the handle of a failing joint's
  end is detachable and says "b13.a butts on b3 (c9), and the joint fails: dragging frees it"
  (e4 23).

### 3D editing, integration

The editing round's streams each wrote a decision note, a changelog group and calls here, and
left §6 and §8 to this pass. It folds them in, so the design again describes the app as built,
and scripts the audit's acceptance scenarios (its §12, A1–A15) as `tests/e2e/editing.spec.ts`,
each driven as a person would and each ending in a comparison with the CLI. What they found, with
each scenario's clicks, keys, steps and times, is
[`ux/integration-editing.md`](ux/integration-editing.md) ("ie"). No product code, golden value or
derived output changed.

- §6: **`transform` as built**: exactly one of `by` and `rotate`, `deg` and `about` numbers, a
  connection named moves a butt's through body; it moves whole entities, so it stretches the bars
  joined to the set and not a bar in it. `autoConnect`'s angled-cut declaration and the join at a
  joined corner, one rule shared with the problem list. A list in a merge patch is replaced whole;
  `context` through `setBar`, `setPart` and `setConnection`; an expression's names besides the
  params (`exprNames`, `bore`); `explodePattern`'s copies (e1 1–6, 17; e4 12; e5 29; x11 17).
- §7.1: **`GET /api/query`**, the selection verbs' one grammar with `alukit query`; §7.3: `like:<id>
  by tag` (e2 5, 6).
- §8: the round's notes cited; **Keys** read the action registry; a new part, **Selecting, the
  menu and the view's state** (the context menu, the header's buttons, the selection verbs and
  boxes, hide and isolate, the size readout, navigation, labels); **Tools**: Select, point to
  point, the part's arrow, **Rotate**, **Duplicate, Copy and Paste**, **Mirror**, **Align**, the
  gestures and their previews; **The inspector** as a part of its own (lengths, ends, actions,
  holes, several selected, nodes, connections, face joints, patterns, parts); a corner's mitre and
  splice; **What each edit sends**, a table from each edit in the app to its commands; the pick's
  face and station; the editing gizmo, ghosts and hiding under Rendering; and **What the editing
  round left for later**, the v1 limits that remain.
- §8, **stale statements replaced**: Select works "or by tag" (true now, by a group's head and
  Select tagged); "the inspector does not edit a face or pivot connection" and "dragging an
  existing node is not built" (lifted); "a bar's new length moves end b along the bar, written as
  numbers" (end b, end a or both, a param kept); "the gizmo is HTML over the canvas" (the view's
  gizmo; the editing gizmo is in the scene); and the stream groups' "§8 takes these in when the
  round is folded in".
- §8, **where a stream built otherwise than an E-UX decision**, the text says what was built and
  why: isolate hides the rest (E-UX-9), Select all acts anywhere but a text field (the audit's
  §9), a pinch dollies (E-UX-17), the inspector's length writes coordinates rather than `moveEnd`
  (E-UX-16), Split here rounds rather than snaps (E-UX-21), a part's slide is a `transform` (the
  audit's E3.7), the view's menu opens in Select only and the outline's in any tool (E-UX-2).
- The scenarios, as 18 tests (A2 and A14 one per part): 15 pass; 3 are `fixme`, each saying why:
  A2 (ii) as written (a crossing box, then Move), A6 (a bracket mirrored onto the opposite leg)
  and A14's part on A6. 12 of the 15 scenarios pass whole, A2 and A14 in part, A6 not; §8's last
  list holds the limits they found (ie). Calls 105–107.

### Editing polish, core

Two of the gaps and two of the defects the editing round's scenarios found
([`ux/integration-editing.md`](ux/integration-editing.md), "What the scenarios found"), each
closed at its cause, with the decisions, sources and measurements in
[`ux/polish-editing-decisions.md`](ux/polish-editing-decisions.md) ("pe"). The three scenarios
that were `fixme` pass, each ending in its CLI comparison. No golden value or fixture's
diagnostics moved (measured on all 58 fixture projects).

- §6, §8: **a stretch** (gap 1, A2 (ii)). `transform` takes bar ends in `ids` (`b5.b`): an end
  moves alone by the offset, its bar's other end staying, kept in its form, off the axis too; a
  joint between it and what moves is kept, one with the rest followed or freed; a stretched bar
  carries what bears on it only when its line moves; the answer lists `stretched`. A crossing
  box records the ends inside it of the bars it takes without holding whole, and Move after it
  sends one `transform` of the bars held whole and those ends, as AutoCAD's STRETCH does; a
  window keeps moving whole entities. `alukit move --ids b2,b5.b` (pe 1–7).
- §6, §8: **`mirror` lands on the bar at the image** (gap 2, A6): a reference to a bar outside
  the set goes to the bar standing at its image, itself or another of the same section whose
  line, frame and box are the image's, so a bracket on one leg mirrors onto the opposite leg; the
  refusal where none stands there says so; the answer names `onto`, the words "on b2". A part
  mirrored with its bar, refused before ("b13 does not derive"), lands on the bar's copy (pe 8–11).
- §6, §7.1: **the log keeps each step's commands** in canonical form (defect 6, A15), so
  `alukit log --json` gives what `alukit do` replays; in memory only, not in the event stream nor
  in a command's `between` (pe 12, 13).
- §8: **Move's arrow locks start a move** while a selection waits (defect 4, A3), and a tool's
  starting keys are its own wherever the focus is but a text field, a dialog or a menu, so D, ↑,
  150, Enter moves the shelf from the outline (pe 14, 15).
- §8's "What the editing round left for later" loses the stretch, the mirror onto another bar
  and the log; calls 106 and 107 note what superseded them. Calls 109–114.

### Editing polish, app

The integration's scenarios found three over their targets (A1, A4, A8) and anchor dots a press
could not reach on a 40 × 80 (ie's defect 3). This pass fixes them in the app
([`ux/polish-editing-ui-decisions.md`](ux/polish-editing-ui-decisions.md), cited as "pu"): no
command, schema, CLI path, golden value or derived output changes; every edit is a command the
CLI sends the same way. `editing.spec`'s A1, A4 and A8 now assert §12's targets.

- §8 Inspector, Draw: **a roll by whole quarter turns keeps the bar on its anchor's side**: the
  app turns the anchor and the offset back with it, so a 40 × 80 anchored on a corner trades its
  long side for its short one in that corner. A roll by another angle rolls about the anchor; a
  datum stays. The inspector's Roll (one bar or several, each bar's anchor turned from its own)
  and the draw tool's R share the rule; `setBar { roll_deg }` itself is unchanged. A4: 6 steps
  to 2 (pu 1). Call 115.
- §8 Inspector, Draw: **every anchor dot is a 24 × 24 px target, none overlapping** (WCAG 2.2,
  2.5.8): the box's short side is drawn 48 px, its long side to scale up to 2 : 1; a datum is a
  named button. The dots show for several bars that share a section too (pu 2). Call 116.
- §8 Draw: **the command bar's Anchor opens above the bar** on the full pad, as its Options do,
  its summary naming and drawing the anchor; a pick closes it. One click more than the inline pad,
  which could not hold pressable dots in one row (pu 2). Call 117.
- §8 Box frame: **the shelf and "W, D and H as params" are up front**, and **Joined with offers
  the bracket that fits the most systems as one click** beside its list, never chosen for the
  person (review B1). A1: 10 clicks to 8 (pu 3). Call 118.
- §8 Pattern: **Draw the bar to repeat**: with along, pitch and count filled, the next bar drawn
  commits with its pattern as one step, named by the id the document gives next and sent strict,
  then Select with the pattern selected. A8: 2 steps to 1, five in 1 click (pu 4). Call 119.

### Review fixes, joins

The [editing review](ux/review-editing.md)'s three blockers, each a cut list or a BOM that went
wrong while Problems stayed green, fixed at their cause in the core, with the decisions, sources
and measurements in [`ux/review-fixes-joins-decisions.md`](ux/review-fixes-joins-decisions.md)
("rj"). Compared on all 58 fixture projects: no check diagnostic, cut list, BOM or golden value
moved; every order's rules table lists the new rule, and G14's and G24's open corners now warn at
the order (rj, "What moved").

- §4.7, §6: **a pattern's copies carry the joints that cut its template** (B1): its template
  bars' own joints, every connection that claims only their ends, listed or not, each copy's
  through bar kept, so four slats butted between the shelf rails are four slats of 520, each
  joined, where three were 600 and ran through both rails. `explodePattern` and `array` copy the
  same joints; `array` answers `joined` (rj 1–3). Call 120.
- §6: **`mirror` carries the set's own joints** (B2), landed on the bars at their images, so the
  A5 brace mirrored across the frame's middle is cut as the brace (1049.97 on the test frame, not
  1141.27) and butted on the opposite posts; a joint whose member has no image is left out and the
  end reported open (`open`); `joined` names what each new joint joins (rj 4). Call 121.
- §8: **the app's Mirror step joins each image's end**, `autoConnect` after `mirror` as Duplicate
  sends after `array`, and its preview says what joins and what stays open (rj 5, 6). Call 122.
- §4.5, §5.5, §6: **an end that lies on a bar's face, or inside it, butts on that bar** (B3), by
  `autoConnect`'s rule where the butt would bear on it, after a bar passing the point and before
  the corner rule, and the draw tool's preview names the butt before the click; the check calls
  such an end open while nothing joins it ("b13.a lies on b3's +x face with no connection"), with
  a Join that works (rj 7, 8, 10). Call 123.
- §5.5: **the order rule `unconnected`** warns of every open end, quoting the check's warning, so
  the order is never a plain Ready while a rail floats (rj 9). Call 124.
- §13's scenarios as `editing.spec` checks them: A8 asserts every slat's cut is the template's and
  no slat end is unjoined; A5 and A6 that nothing is left open; "A5 by pointer" and "A6 on a bar"
  drive B3's and B2's paths (rj 11).

### Review fixes, machining and speed

Three majors of the designer review of the editing round
([`ux/review-editing.md`](ux/review-editing.md): M1, M3, M6), each fixed at its cause, with the
decisions, sources and measurements in
[`ux/review-fixes-machining-decisions.md`](ux/review-fixes-machining-decisions.md) ("rm"). No
golden value, cut list, BOM, machining sheet, order or diagnostic moved (measured on all 192
fixture and golden outputs); problems moved where M1 says.

- §5.5, §8: **a supplier's unpriced machining reads as itself** (M1): "2 machining services on
  Profile 40x40 have no price", on the bars that carry it, its detail giving the cost line that
  prices it (`addCost` covering the supplier's services), and no fix button, since costs have no
  app path. "Set a price…" is offered only for a project's own item; no fix is shown disabled for
  a reason it does not give (rm 1, 2). Call 125.
- §4.4, §5.3, §8: **a hole counts from an end's cut** (M3): `ops` take `"from": "a.cut"` or
  `"b.cut"`, the long point the cut list measures from, as the shop does (MISUMI, Systeal); an
  absent `from` stays design point a, so no document's hole moves. The app's form and menu write
  the cut and say it ("300 mm from end a's cut"); reverse and split keep such a hole where it is
  (rm 3–5, 7, 8). Call 126.
- §5.5: **a hole off its piece is a `machining` error** (M3): one of its circles (the drill along
  its depth, a counterbore's or countersink's mouth, a thread's major diameter) reaching past a
  cut face, exactly for an angled end too (rm 6). Call 127.
- §6: **a batch derives each state once** (M6), the server reusing the derives it has, and
  a state's pins are looked at once: a Move on the 1,008-bar lattice answers in about 130 ms at
  the server, against about 840 on main under the same load (rm 9–11). Call 128.
- §8: **Move asks for a join only at a moved end that can take one**: free, freed with Alt, or
  brought onto a free end; a frame moved whole is one `transform`. `autoConnect`'s rule is
  unchanged (rm 12, 13); `move.spec` holds the preview and the step under 500 ms at the server.
  Call 129.

### Review fixes, app

The [editing review](ux/review-editing.md)'s app-side majors (M2, M4, M5, M7) and its minors and
nits, but m2, n2 and n3's sum, which are the core's
([`ux/review-fixes-app-decisions.md`](ux/review-fixes-app-decisions.md), cited as "rfa"): no
command, schema, CLI path, golden value or derived output changes; one Forseti item class changes
(its 180° extender is a splice, rfa 15). Each fix has a test that failed
first, but three nits.

- §8 Inspector: **a bar's ends say what the core says of them**, "open" by the check and Join by
  the problem list; a face joint's plate reads "held by c36 (face joint)"; **a bar lists its
  joints**, face joints included, each with Edit, and the menu has Edit c36… (rfa 4; M7, m12).
  Call 130.
- §8 Gestures, Move: **Esc ends a held drag** whatever is typed; **a refused step is not sent** on
  Enter; **a part's slide snaps** to the 10 mm grid or another station, Shift free; a gesture's
  field is named for it; the hover tip hides during one (rfa 2, 6, 7, 17, 18; M4, m3, m4, m15,
  n5). Call 131.
- §8 The context menu: **each entry its own access key**, underlined; Shift+F10 then a letter
  keeps the letter; **Show** draws a hidden selection again and is offered only then; Delete's
  dialog focuses Cancel and names one thing (rfa 13, 14; m10, m11, n1). Call 132.
- §8 Box frame: **Joined with lists the corner joints that fit first**; still none chosen (rfa 15;
  m13). Call 133.
- §8 Labels: **every label and tip draws the tip's ink** in both themes, AA held by
  `labels.spec`; labels keep clear of the length label; the gizmo clear of the tool rail; **faces
  named with their world direction**; ⌘ ⌥ ⇧ on a Mac (rfa 3, 8, 9, 10, 12; M5, m5, m6, m7, m9).
  Call 134.
- §8 Pattern: its copies drawn and its dry run read before Create, the prompt moving on (rfa 11;
  m8). The inspector: the hole form keeps the focus where it is typed; a param's Edit focuses its
  field (rfa 1, 5; M2, m1). Outline: Shift + arrow extends the selection (rfa 16; m14). Words:
  Move "writes"; the verbs of Select or Move say "press Esc first" (rfa 18; n3, n4).

### Re-check fixes, app

The editing review's re-check (§9.4 of [`ux/review-editing.md`](ux/review-editing.md)), its
app-side findings N2, N4, N6 and the nits N7–N10
([`ux/recheck-fixes-app-decisions.md`](ux/recheck-fixes-app-decisions.md), cited as "xa"): no
command, schema, CLI path or golden value changes; two of the core's words change, the order's
open-end reason and the machining problems' titles. Each fix has a test that failed first.

- §8 Gestures: **one gate for every previewed commit**: a step whose preview shows the core
  refusing exactly those commands, at the revision the app holds, is not sent, whichever tool
  (Move, Duplicate, Paste, Rotate, Mirror, Align, an end drag, Draw, the length label); **the bar
  says it once**, as Enter's answer; Pattern's **Create is disabled** while its preview shows a
  refusal (xa 1, 2; N4, N9). Call 138.
- §8 Mirror: **an image's end is said to stay open only when nothing in the step claims it**, by
  the dry run's `effects.claimed`, never "joins" and "stays open" for one end (xa 3; N2). §8 Draw:
  the second point's face says its world direction (xa 5; N7). §5.5: the order quotes an
  open end's check line once; a machining problem's title says what is wrong (xa 6, 7; N8, N10).
  Call 139.
- §8 The inspector: **switching a hole's reference keeps the hole where it is** and converts its
  distance, an expression staying one (xa 4; N6). Call 140.

### Re-check fixes, core

The editing review's re-check (§9.4 of [`ux/review-editing.md`](ux/review-editing.md)), its
core findings N1, N3 and N5, and two follow-ups from the app round, N10's titles and N2's step
words, in the core ([`ux/recheck-fixes-core-decisions.md`](ux/recheck-fixes-core-decisions.md),
cited as "xc"). One section field, one diagnostic code, one order rule and three answer fields are
added. No golden value moves; over the 59 fixture projects, only the order's rules table and its
unpriced-machining reason do (xc, what moved). Each fix has a test that failed first.

- §3.5, §4.7: **a traced section is symmetric within its stated uncertainty**, twice its local
  uncertainty, which the Forseti importer now measures (1.5 px, `check-traces`) and states as
  `from.uncertainty`; `catalog check` requires it of a traced section. Forseti's 40 × 80 mirrors
  and reverses, and A6 mirrors after A4 (xc 1–3; N1). Call 135.
- §6: **`mirror`'s advice is tried before it is given**, naming the whole chain, or the refusal
  says why including it is refused too (xc 4–6; N1). **`mirror` makes no twin**: a bar whose image
  already stands is not copied, references land on it, the answer says `there`, and a mirror that
  would make nothing is refused (xc 9–11; N5). §5.5: **two bars in one place** are a check warning
  and an order warning, `coincident` (xc 12–14; N5). Call 136.
- §5.1: **every message about a hole names it from its own reference** (xc 7, 8; N3). A
  diagnostic says which finding it is in `reason`, and §5.5's problem list titles machining by it,
  and words unpriced machining from the order reason's `services`, matching no text (xc 15). §6:
  **a step gives each end one outcome**, never "left open" for an end the step joins (xc 16). Call
  137.

### The review's last items

The [editing review](ux/review-editing.md)'s three items left for the core, m2, n2 and n3
(re-listed at its §9.3), closed in the core so the CLI and the app agree
([`ux/review-last-items-decisions.md`](ux/review-last-items-decisions.md), cited as "rl"). No
schema field, command or diagnostic is added; `array` and `mirror` answer `tagged`. No golden
value moves, and no output of the 59 fixture projects does (rl, what moved). Each fix has a test
that failed first.

- §6, §4.7, §8: **a copy of its own numbers its label and says its tags**: `array` (the app's
  Duplicate and Paste), `mirror` and `explodePattern` give a copy its original's label with the
  name's first free number, "top rail, front (2)", and keep its tags, which have no kind; `array`
  and `mirror` answer the tags each copy carries (`tagged`), and their words, the app's previews
  and `alukit do` say "tagged top", so a positional tag is one untag away. A live pattern's
  copies are instances, named by their ids, unchanged (rl 1–3; m2). Call 141.
- §6: **a step says one change of many entities once**: consecutive `set…` changes of the same
  fields read "change the roll and anchor of b1, b2, b3 and b4", bounded as every id list, "… and
  3 more" (rl 4; n2). Call 142.
- §4.9, §6: **an expression a command composes has its constants folded**, exactly: `H - 300`
  moved 100 down is `H - 400`, `W - 100` mirrored at 600 is `1300 - W`. Only a sum of one symbol
  term and numbers, never inside a function, in exact decimal arithmetic; the real value is
  unchanged, and the double within its rounding, which §5.2's quantum absorbs (rl 5–7; n3). Call
  143.

### CI on Linux

Three faults of the app that the end-to-end tests met on Linux, 2026-11-30, each fixed at its
cause with a test that failed first ([`notes/ci-e2e.md`](notes/ci-e2e.md), cited as "ce" with
its item). No schema field, command, diagnostic or output changes. The tests' own changes and
CI's jobs are in the note.

- §8 Draw: **arming a bar or a part shows the active tool again** while the pointer is over the
  view, so a default bar that arms after the pointer has come to rest gives Draw its snap with
  no further move; armed once the pointer has left the view, it brings no tip back (ce 1). Call
  144.
- §8 The context menu: **the pointer takes the focus to an entry when it moves over it**, not
  when the menu opens under it, so a letter typed at once keeps its entry (ce 4). Call 145.
- §8 The command bar: **its row ends inside its padding** at 1440 px, its items 6 px apart, so
  text a few pixels wider, as on Linux, still fits (ce 2). Call 146.

### A price not given

An item one of whose offers the shop lists at 0 was counted as free, 2026-11-30: the 0 won every
choice of offers, and the order was READY ([`notes/zero-price.md`](notes/zero-price.md), cited as
"zp"). No golden value moves, and no output of the 59 fixture projects does. In Forseti's catalog,
six offers change, rebuilt by the importer.

- §3.2, §11: **an offer's `regular_minor` may be null**, for a price its source does not give, with
  `price.note` saying why. The importer writes it for the six variations Forseti lists at 0, whose
  products it sells at their own price. **A 0 is read as null** in either price, from a catalog or
  a lock, so an existing lock needs no `lock update` (zp 1, 2). Calls 147, 148.
- §5.3, §5.4: **an offer that gives a price is chosen before one that does not**, for units, packs,
  kits, supplier cuts and stock bars. Where currencies are compared, for units, packs and kits, an
  offer with a price but no exchange rate comes between the two. An explicit choice is kept. A
  stock bar with no price is counted in the cut list's `unpriced` (zp 3). Call 149.
- §5.4, §5.5: **a line with no price has no amount**. It is a `missing-price` that names its offer
  (as data too, the reason's `offer`), is left out of the totals and counted there, and is a
  problem that says what to do. `out-of-stock` is reported with or without a price, and a price
  band that names such a line is not reported as a misspelling.
- §4.8, §4.11, §3.6: **a deliberate 0 is a price on a project's own item or on a cost line**, which
  at 0 and covering an item says the part is already here. `catalog check` warns where an offer's
  price is 0 (`offer-price-zero`; zp 4). Call 150.
- §7.3, §8: **the catalog never says "from 0"**: `from` is the lowest price an offer gives, and
  `no_price` (in `search --json` too) says that none does. The rows, the card and the start card
  say "no price".

### Catalog pictures

Every catalog item is shown by a photo, a drawing or its kind's symbol, in the list and on its
card, and says which ([`notes/catalog-pictures.md`](notes/catalog-pictures.md), cited as "cp"). No
command, schema field, CLI path, golden value or fixture output changes. Each rule has a test that
failed first.

- §3.1, §11: **a catalog may have photos** (`pictures/`), each file once, named by its hash, with
  its source, and a manifest of each item's photo, how it was matched and what it may be said to
  show. They are no part of the catalog's content, hash or lock. The Forseti importer follows each
  item through its offers, never by name, and its reviewed tables correct what looking at every
  photo found. `build-pictures` makes the folder with no requests and leaves out metadata without
  re-encoding (cp 1–10). Calls 151–154.
- §7.1, §7.2: **`GET /api/catalog/picture`** finds a photo by its item's id, behind the same checks
  as the rest of the API, and checks the file each time. The app fetches it with the token and
  shows it from a `blob:` URL (cp 11–14). Call 155.
- §8: **an item with no photo is drawn from its own data** as a shaded SVG, with no WebGL: a piece
  of its section, its shape, a standard's sizes or its box, each labelled with how exact it is. A
  connector that can be drawn is too, since "Butt connectors in 3D" (below). The list keeps a bar's
  section, and its card shows a picture too. A photo's caption never says how many you get or what
  comes with it (cp 15–20). Calls 156–158.

### Butt connectors in 3D (2026-12-01)

A butt's corner brackets and pins are drawn where they stand
([`notes/butt-connectors-3d-plan.md`](notes/butt-connectors-3d-plan.md), cited as "bc" with its
decision; [`notes/butt-connectors-3d.md`](notes/butt-connectors-3d.md) says what was built and how
it was checked). This is **for display only**: no count, cut, order, machining, head seat or check
uses where they stand. It adds one optional project field, `connector_sides`, one optional catalog
field, `shape`, and one catalog check, and no command. **Still to do:** the full gate, the timings,
the final comparison with the version before, and the rest of the browser and accessibility
checks. The designer review is done, and its fixes follow below.

- §3.2, §3.4: **a connector's `shape`** is how it's drawn and nothing else. Each item has a level,
  from `parametric` down to `none`, and a pin is drawn from its own sizes or not at all. `catalog
  check` refuses a shape that can't be made (`connector-shape`). A recipe can have neither `shape`
  nor `dims`, and the list of what a recipe can't have had left out `dims`. Where positions are read
  is unchanged, and drawing a connector turns none of them. Call 166.
- §4.5, §5.1: **where a butt's connectors stand**: one record for each connector with a body,
  `placed`, `assumed` or `unplaced` with a reason. Corner brackets go by their mounts, grooves,
  holes and what's in their way, and pins by their head's seat. Certain places are worked out in
  rounds, so no guess makes another place look certain. The old limit, "counted, not placed", is
  rewritten, and the position and sleeve limits stay. Calls 159–161, 163, 164.
- §4.5, §5.5, §6, §8: **a bracket's side can be saved** (`connector_sides`). The template reports a
  saved side's errors unless an error on the butt already explains them, and its copies never
  report any (a known limit, §4.5). Edits keep a saved side on the same physical side of its bar.
  Call 162.
- §4.5: **one existing message's words were changed on purpose.** The refusal of a stack with a
  connector that has its own spacer now ends "nothing says whether its spacer or the stack lies
  nearer the face". It no longer says that v1 places no connector.
- §4.6, §12: golden cases G52–G57 and the test catalog `test-bc/`. §12's list of generation cases
  had also left out G51.
- §4.9, §4.13, §7.3: `bbox()` leaves connectors out; `derive --json` always has `connectors`, and
  `revision verify` compares them only when the stored model has them. Calls 164, 165.
- §8: **the view** draws them (dashed edges where the place is assumed, translucent bodies for
  boxes), picks them in Select, names them on hover, and shows or hides them with the **Connectors**
  button. Hide, Fit, the size readout, the section plane, the x-ray and previews each have a rule.
  The catalog's pictures draw connectors too. Call 156 said that no connector is drawn, and that
  sentence is corrected. Calls 164, 169.
- §8: **more of an end's edits are strict**: every edit of its plane, Free, and clearing its cut or
  extension where that removes the whole end, or all of the bar's `ends`. Clearing a cut, an
  extension or a plane could remove another field that someone else had just added, and that is
  older than connectors. A refused clear of an extension goes back to the saved value.
- §8: **an end's plane can change to another kind in one step**: a face to an end, an end to a face,
  or one of its own to either, in its row or with a pick. Each was refused, and that is older than
  connectors: `setBar` merges the new plane into the saved one, so it had the keys of both kinds.
  The edit now takes out each key that only the saved plane has.
- §8: **a revision picks the hover again** where the pointer rests. Until the pointer moved, the
  hover stayed as it was. That is older than connectors for bars and parts, but a connector's
  record id can be another connector's after a revision, so its label could describe the wrong one.
- §9: **the GLB** has each placed connector that can be drawn, and no assumed one. Call 167.
- On a butt, its through body, its connector plates, and the screws, nuts, washers, T-nuts and
  sleeves of its connectors' fastener sets still aren't drawn (§4.5). A face connection's fasteners
  and the project's own plates are drawn, as before. Call 168.

### Butt connectors in 3D: the designer review (2026-12-02)

The designer review drove each task and state in the app built at `9c02e38`, through Playwright
in headless Chromium ([`notes/butt-connectors-3d.md`](notes/butt-connectors-3d.md), "The designer
review's results" and "The designer review: what was fixed"). Nothing was a blocker. Each fix
below has a test that failed first.

- §8 Hover: **a connector's hover is three lines that keep off what they name**: the item and its
  status, then the connection and its side, then the rest, each wrapped at about 45 characters.
  The label keeps clear of the connector's box on the view, as the selection's label keeps clear
  of the gizmo.
- §4.5, §4.6: **each of a bracket's `choices` lists the members its box would reach there**
  (`reaches`), never a bracket. Six golden cases of G52 and G56 gain it, and nothing else in them
  moves. Call 170.
- §8: **no place is said to fit while a box reaches something**, and the hover says what each
  listed place's box reaches. The inspector says it of each place, in its line and in the side's
  list. For a sourced shape, the words say that its drawing is exact and to check it there, not
  that its real shape may clear what its box reaches. Nothing checks the shape itself against a
  member. Call 170.
- §8 Fit: **a selected joint's shown pin brings its joint**, the butting end's face and the
  through bar's section there, so Fit no longer frames the pin from inside its bars. A bracket is
  framed as before. Call 171.
- §8 The inspector: **a click on a connector brings its line and its end's sides into view**, and
  the side list's first option says first whether AluKit's side is a guess: "Guessed by AluKit: …"
  or "Settled by AluKit: …", where it said "AluKit's choice: …, a guess" or "not a guess".
- §8 The words: **one with no pose says only that it isn't drawn**; an inspector line lists its
  places once, under Places; the note that places may not all work together shows only while a
  bracket at the end is a guess or has no place; a side's problem under its row drops the field's
  name; and a read-only project's hover asks for no choice.
- §8 The side words: **a side leads with its world direction**, "world +X face of b2 (+x), 20 mm
  toward −Y", with the minus sign; the side's list says "-X face of b2 (-x)", which typing "-"
  still takes. Call 172.
- §8 Large text: **every list in the inspector is in its text**, so it grows with the text
  tokens. Call 173.

### Butt connectors in 3D: the designer's re-check (2026-12-02)

The designer checked the fixes above again on their build, at `30df97a`, and found five good, one
regression and some smaller things ([`notes/butt-connectors-3d.md`](notes/butt-connectors-3d.md),
"The designer's re-check"). Each fix below has a test that failed first.

- §8 The inspector: **a click on a connector scrolls the inspector's column alone**, its line
  first and its end's last list last. It scrolled every scrolling ancestor, so at a phone's width
  and at 200 % the whole app slid sideways under its header. Call 174.
- §8 The side's list: **where places share a face, an option says how far across first**, "20 mm
  toward -Y on the +X face of b2 (+x)", so a closed list shows what tells them apart. Call 175.
- §8 The words: **the sentences that list places use world directions**, "+Y (20 mm toward +X)
  or +Y (20 mm toward −X) fits", with the minus sign; **a sourced shape says "check its legs
  against b4 in the view"**; and **the inspector's line says what its box reaches once**. Call 176.
- §2.3 A connector's reasons: **`no-rule` names no item field**, "a pin's head diameter and a
  corner's two mounts", not "(dims.dw_mm)". G57's expected words move with it. Call 177.
- Call 171 corrected: **a pin shows through its bars as an x-ray outline while its joint is
  selected**, as the designer saw; the call said it didn't.
- §8 The hover: **its label keeps clear of the bars its words name, near the joint**, where one
  move can, and of the connector alone where not. Call 178.
- §8 A label by the pointer **keeps the same 4 px from the view's edges as the places it is moved
  to**, so one by an edge can still be moved off what it keeps clear of (the designer's second
  re-check). Call 179.

### Butt connectors in 3D: the designer review's two look follow-ups (2026-12-03)

Two entries the designer review left as follow-ups were rendering changes
([`notes/butt-connectors-3d.md`](notes/butt-connectors-3d.md), "Edges over any finish, and a second
cue for 'assumed'"; bc 14 and bc 15). Each has unit tests that failed first.

- §8 How they look: **every connector edge lies on a casing**, a line in the opposite ink, 1 CSS px
  wider on each side, so it shows over bars of any finish. Over each finish the edge or its casing
  stands 3:1 off the bar, and the edge 3:1 off its casing (calculated from the tokens). It is dashed
  under a dashed edge, in step with it. It adds one shader program, linked at startup, and none per
  revision. Call 180.
- §8 How they look: **an assumed connector's body is faint**, 0.4 of a translucent body's opacity,
  so a placed box and an assumed one differ by their whole body and not only by a dash, which
  shrinks to dots at fit zoom. No program is added. Call 181.

### Startup size

The app's entry chunk had passed the 500 kB that no chunk was to pass, and the build only warned,
2026-12-01: on `main` it was 612,305 bytes, as two of the tools had loaded Zod with it since
2026-11-28 ([`ux/integration-decisions.md`](ux/integration-decisions.md) 28–32, cited as "int").
Sizes are measured. No schema field, command or CLI path changes, and no call is added. In the
core, one function moved to another module, unchanged, and every golden case passes. Each rule has
a test that failed first, or that was shown to fail.

- §8 Code loading: **the page loads no Zod at startup**. A function that only joins words is now in
  a module that imports nothing, and the schema behind did-you-mean is its own chunk again. A test
  follows every import from the page's entry and fails, with the import path, if it reaches Zod, a
  module that is to load later, or a field of the inspector (int 28, 29).
- §8 Code loading: **the inspector's fields load after the first draw**, in one chunk of 67,920
  bytes. The shell stays at startup: what is selected, its actions and its problems. The entry
  chunk is 433,651 bytes, and the page loads 1,055,173 bytes of JavaScript at startup, not
  1,233,827 (int 31).
- §8 Code loading: **a part that does not load offers Try again**, by keyboard too. It was tested
  in Chromium, and in no other browser (int 32).
- §10: **a build fails if a JavaScript file is over 500,000 bytes**, naming it and its size, with
  nothing to turn that off. Vite's warning stays (int 30).
- §8 Code loading, after the butt connectors' merge, 2026-12-02: **the merge keeps its size and
  splits nothing.** The entry chunk is 463,805 bytes, 36,195 under the limit, and the fields'
  chunk 80,616 (int 33, with every chunk's size). Two moves, of code unchanged, keep startup to
  what it needs: `num` and `isValuedObject` are in a module that imports types alone, so the
  catalog overlay's pictures bring no Zod, and `clearSides` is in a module that imports nothing,
  so the end edits no longer bring the corner batches to startup, which load with the corner
  inspector again, as on `main` (int 33; [`ux/contracts.md`](ux/contracts.md), "Moved").

### The CT38 boxes (2026-12-04)

Six of Forseti's CT38 brackets get their printed box, planes and holes, and `lock update` says
what a refresh does to machining ([`notes/ct38-boxes.md`](notes/ct38-boxes.md)). No schema field
or command is added. Each change has a test that failed first. The golden cases and fixtures use
the test catalogs, and none of their diagnostics moves.

- §11, the Forseti catalog: **CT38-03, -06, -07, -08 and -09** from p. 33's table, and
  **CT38-09-PP** from the same table's CT38-09 row, which its own shop page prints (call 183). Each
  is a box with two mounts and one hole each, no shape and no fastener set; the importer lists p. 33
  in its `docs` and no longer says it has no mounting model. CT38-10 and CT38-11 are left out.
  The start card's default frame, 600 × 400 × 800 of PF40-01 with CT38-06, places and draws its 16
  brackets; with a shelf, 8 more are assumed. Nothing else derive gives changes for it.
- §4.7, §5.1: **a CT38 placed as a part is a body**, as any part with a box: it can cover an access
  hole's mouth (the hole is drilled from another face, or it is an error where every face is
  covered), be a face connection's layer or a butt's through member, and it counts in `bbox()`.
  Its box stands for the part, so the empty corner between its legs covers a mouth too.
- §4.13, §7, §8: **`lock update` reports the refresh's effect**: cut lengths as before, and now
  each operation on a bar that is added, removed or moved, and derive's diagnostics that come or
  go, in the CLI, its dry run and JSON, the server's `lockUpdate` step and the app's update fix,
  which tells it in a notice that waits to be read. It writes all the same (calls 182, 184).

### Forseti's L shapes (2026-12-04)

Sixteen Forseti brackets are drawn as L shapes from the vendor's drawings, six more get their
printed boxes, two fit base 45 parafuso, and four more quick connectors get their heads
([`notes/forseti-l-shapes.md`](notes/forseti-l-shapes.md)). Each change has a test that failed
first. The golden cases and fixtures use the test catalogs, and none of their diagnostics moves.

- §3.4: **a solid `chamfer` in an angle's shape**, across the inside corner: where its face leaves
  each leg, and the radius blending its ends. It is part of the outline, leaves no opening, and
  can't be given with a strut; `catalog check` and the drawing share its rules (call 189).
- §11, the Forseti catalog: **CT38-11-4 and CT38-11-24**, p. 33's row CT38-11 in packs of 4 and 24
  (call 185); **CT75-05, -06 and -07**, one hole per leg as p. 34 draws (call 187); **CTP01-01**,
  whose base hole its own shop drawing prints. **CT38-08 and CT38-11 fit base 45 parafuso** too,
  from a new reviewed table in the importer (call 186).
- §11: **sixteen L shapes**, the eight boxed CT38s (with their chamfer), the CT75s and CT100s
  (with their struts) and CTP01-01. A size measured to scale on a page's vector drawing is
  measured (`meas`), a sourced value with its range and how it was measured, so the CT38s, the
  CT75s and CTP01-01 are `parametric`, drawn as plain metal; the CT100s' sizes, read off raster
  drawings with wide ranges, are estimates, so they are `estimated` and hatched (call 191, which
  reverses call 188). Shapes reach no cover, body or through member: only drawing, the GLB and the
  pictures read them.
- §3.4, §8: **a measured value in a shape** needs its range and its note, as an estimate does; it
  leaves the shape `parametric`, and the drawing lists it in `measured`, so the hover words, the
  inspector's "Measured" row and the catalog picture's caption still say where each such size
  came from (call 191).
- §8: **the box frame's suggested bracket is now CT38-08**, which fits five systems since its base
  45 parafuso fit, where CT38-06 fits four; the rule that picks it is unchanged (call 192).
- §11: **CN30-01, CN30-01R, CN45-01 and CN50-01** are pins, with heads from their own shop
  drawings; CN50-01 is CN40-01's part and has its values; CN40-01's head height keeps 4.48 with its
  range widened to 3.7–4.7 (call 190). Derive now seats and checks these heads on base 30, 45 and 50
  frames; no access hole is added.

### Real connectors (2026-12-07)

The owner, of the CT38-08 brackets: "it should not have purple color and it should look like the
real thing, with the screws and everything". Connectors and fasteners now take the colour of what
they are made of, an angle's mount holes are cut, and its fastener sets are drawn at them close up
([`notes/real-connectors.md`](notes/real-connectors.md)). Each change has a test that failed first.
The golden cases and fixtures use the test catalogs, whose items give no surface and no CT38-08,
and none of their diagnostics moves; their connectors are drawn as steel.

- §3.4: **`surface`** on a connector or a fastener, what its visible face is (aluminium, black
  aluminium, zinc-plated, stainless, steel), apart from its alloy (`material`); without one it is
  drawn as steel and the words say so (calls 193, 194). A mount's **`fasteners_prov`** says where
  each set came from, `est` for an inferred one (call 198).
- §8: **the purple and the gold are retired** (the owner's decision): bodies take `body.metal` by
  surface (call 193), and, in the second round, a bracket of a bar's metal is drawn in that bar
  finish's very tone, zinc plate and stainless in neutral greys (call 200). The edge inks are
  neutral, one for solid and dashed edges (call 201); an edge meets 3:1 with its casing, and an
  assumed body is faint by its opacity alone (calls 200, 202). **Close up** (0.4 px/mm where it stands), an angle's **mount holes are cut** and its
  **fastener sets drawn**, hammer screws under the lips or screws into T-nuts, washers and nuts in
  the set's order; from afar nothing changes, so the bracket lattice's budget holds and no shader
  links (calls 195–197). The hover and the inspector say what it is made of, whether its screws are
  drawn and from which system's set, inferred or not, or why none is.
- §9: the GLB names a connector's material for its surface, cuts its holes, and gives each part of
  its sets a node (calls 193, 196).
- §11: **CT38-08's fastener sets**, from its three kits and an inferred base 30 set; the hammer
  screws' heads (p. 58), PRT30-08 (p. 56) and the washers, nut and cap screws they use; surfaces
  for the drawn connectors and those fasteners (calls 194, 198).
- §5.4, §6: the sets count, so a project with CT38-08 buys them: on a frame of 16 bars and 24 brackets on base 40, 48 each of PAM408-20, ALM-8, APM-8 and PSM-8,
  223.90 BRL more (1597.88 to 1821.78, measured). **`lock update` reports it** under "hardware bought" (call 199).

## Draft 2.2 — what changed (2026-11-26)

- **A shoe mitred square to a strut (gap G-A; §4.5, §16).** A plane's `normal` may name a bar:
  square to its axis, still a placement provider. The strut's end butts through the shoe's
  end, so both derive. Draft 2.1's construction, the shoe through the strut's end, left the
  strut's length typed. Golden case G27.
- Implementation decisions taken while building M0–M3b are recorded per milestone in
  `docs/notes/` (m1, m2a, m2b, m3a, m3b-gen, m3b-doc, std-hiwin verification); where a note and
  this design disagree on a detail, the note records what was built and why.

## Draft 2.1 — what changed (2026-11-26)

M1.5 wrote the reference frame as a project document against draft 2: 254 bodies, 88 expressed
cleanly, 166 only awkwardly, none missing. Its 20 gaps (P1–P20) and its notes on draft 2 are
closed here; §16 maps each one to its section or to a v1 exclusion.

- **End planes from another bar (P1, P12; §4.5).** A `butt` may bear on another bar's **end**
  (`"through": "b7.b"`). `ends.<x>.plane` gains `{ "of": "<bar>.<end>" }` (a flush end) and
  `{ "face": { "bar", "face" } }` (a face the centre line misses). A free end may count its length
  from the cut. Stage 3 now runs in **two sweeps**, placement providers then end providers, still
  with no iteration; a chain is an error. `spacer_mm` is defined along the through face's normal.
  Golden cases G17–G21 (§4.6).
- **Bolted joints (P2, P3, P4, P6, P17; §4.5).** A `face` connection takes any number of layers,
  head to nut, with `gaps_mm`. A fastener may be cut from bar stock (`{ "bar", "len_mm" }`), a
  stack may hold a sleeve cut to a hollow layer's bore (`inside`, `bore`), and
  `stations.across_mm` makes pairs and grids. A `bolt` generates a clearance hole in each layer,
  a `screw` its tapped hole. The grip is now the layers and gaps (call 25). Golden case G25.
- **Rails (P5, P7, P8; §4.7).** Holes follow how the rail is sold: from a factory end for a stock
  rail, centred only when drilled to order. **Draft 2's centred default was wrong** for a stock
  rail cut at one end. `runs` name collinear spliced bars, so stations, patterns and face layers
  span a joint; `rail_holes` selects every n-th hole plus the first, the last and those beside a
  joint. Nesting keeps a factory end on every piece. Golden cases G22–G24.
- **Parts (P10, P11, P14; §4.5, §4.7).** A part's frame on a station is defined. A butt passes
  through any item with a bounding box, at a pose. `parts` may hold unplaced lines: counted and
  priced, not drawn.
- **Expressions (P9; §4.9, §4.10).** `sec(<bar>)` reads the bar's section after swaps, so a
  variant that swaps a section moves the lengths written from it.
- **Costs (P13, P15; §4.11, §5.4).** `price_bands` give catalog-priced lines their low and high;
  `covers` takes items and the machining on another supplier's bars. Golden case G26.
- **Small rules (P16, P19; §4.3, §4.4).** The sign of a station's offset across a face; `ops`
  holes go through or to a depth.
- **v1 exclusions (P18, P20).** Project items stay plate, bent angle, generic and placeholder: a
  project-local catalog holds a project's own bars and connectors. A part's own mounting hardware
  enters as unplaced lines.
- **Corrections.** §13's cut-list test names the record's **drawn** length as the oracle and
  compares `centre_mm` for an angled end; its cost test uses price bands. The paper model and its
  converter live in this repo's gitignored `internal/` folder, not in the reference project's
  repo (decision A1 of the [build session log](sessions/2026-11-26-alukit-v1-build-session-log.md)):
  §12, §15. Equivalent rolls of a symmetric section are not normalised (§4.4).
- **Catalog schema changes (§3), a follow-up to M1**, which is being built from draft 2's §3. All
  are additions; nothing in draft 2's §3 changes meaning:
  1. **Offers:** `regular_minor` and `sale_minor` may be valued fields with `low` and `high` (a
     quoted range); such a range beats a price band (§3.2, §4.11).
  2. **Rail stock offers:** `factory_E_mm`, the end distance at both ends of the stock length
     (§3.2, §4.7).
  3. **Part items:** `datums` in the item's own frame, whose axes are now defined (§3.2); a
     carriage declares `run` (§3.4).
  4. **Connector `mounts`:** a fastener set may list a sleeve,
     `{ "item", "inside": "through", "len_mm": "bore" | <number> }` (§3.4).

## Draft 2 — what changed (2026-11-26)

- **Bars, not members (D14, B2).** Anything sold by length is a *bar*: T-slot profile, steel tube
  or RHS, plain or threaded rod, flat bar or angle, linear rail. Every bar has a section, a sale
  rule and a cut length, and appears on the cut list (§3.4, §4.4).
- **End planes (B1).** Every bar end resolves to exactly one cut plane from one provider; planes
  come from placed bounding boxes; a golden table of 16 worked cases is M3a's oracle (§4.5, §4.6).
- **Connections replace joints (D14, n5).** `butt` (which absorbs `tee` and `cube`), `miter`,
  `splice`, a static `pivot`, and `face` for lap, bolted face-to-face and resting contact (§4.5).
- **Stations, free ends and patterns (D14).** Points and parts at "x mm from end A, on face or
  groove G"; bar ends with no node; linear patterns that stay live (§4.3, §4.7).
- **Bar frames defined exactly (M3).** Tolerances, an optional `up`, exact roll at multiples of
  90°, section-local anchor names and a two-axis offset (§2, §4.4).
- **Catalog: items and offers (B3, M10, M6).** Packs, kits, options, regular and sale prices; a
  `generic` kind; hardware keyed by system; one merge order with overrides that state what they
  replace; section fidelity and parametric generators (§3).
- **Cost model (M7).** Price steps, per-bar prices, ranges, cost lines that are not parts, a
  project currency, and the share of the total by provenance (§4.11, §5.3, §5.4).
- **The order list blocks on rules, per supplier (M8)** (§5.5).
- **The server owns the document (M1)**, behind a per-start token and a Host and Origin check
  (M2) (§7).
- **Determinism rules (M4)**, a lock file and revisions with stored outputs (M5) (§4.13, §5.2).
- **Exports and stack.** An own GLB writer, since three's exporter fails in Node; headless
  snapshots only (m5); Node 26 (D15); exact pins with a lockfile (§9, §10).
- **Milestones reordered (M9).** A paper model of the reference frame before the core,
  synthetic fixtures, and "done when" lines that can fail. Acceptance is the reference project's
  frame structure, without the drive and dampers, stated in writing (§12, §13).

## 1. Principles

1. **One model.** The project document is the only place a design lives. Everything else is
   derived from it: cut list, BOM, order list, costs, checks, 3D view, GLB, and data for reports.
   The reference project wrote its geometry 4–5 times.
2. **One catalog source of truth, referenced by id.** A correction is made once, in one file. It
   reaches a project at the project's next lock update, which shows what the correction changes
   (§4.13).
3. **Every number carries its provenance**: the source, the date it was read, a tag, and a
   low/design/high range for estimates.
4. **Agents are first-class.** The format is documented, every edit is a command, and there is a
   headless CLI and a way for an agent to see the result.
5. **Deterministic.** The same document, lock file, AluKit version and Node major give
   byte-identical output files on any machine. Snapshots (PNG) are excluded (§5.2).
6. **Explicit units.** A field's unit is the suffix of its name (`Ix_mm4`, `torque_Nm`,
   `price_minor`).
7. **The server owns the document.** Tabs and the CLI are clients of one command queue (§7.1).
8. **`derive` never throws on document content.** A half-edited document still draws; problems
   are diagnostics tied to entities.

## 2. Conventions

- **Units.** The suffix names the unit, from a fixed list: `_mm`, `_m`, `_mm2`, `_mm3`, `_mm4`,
  `_N`, `_kN`, `_Nmm`, `_Nm`, `_MPa`, `_kg`, `_kg_per_m`, `_kg_per_m3`, `_deg`, `_per_K`, `_J`,
  `_km`, `_minor`, and (*2.3*) `_N_per_mm`, `_Nmm_per_rad`, `_mm_per_m`, `_deg_per_m` for the
  stiffness, straightness and twist fields §3.4 names. The loader converts to base units (mm, N,
  N·mm, MPa, kg, degrees), so a value is stored as its source prints it (a torque in N·m stays
  `torque_Nm`). An unknown suffix is a schema error (review m7).
- **Money** is an integer in minor units (`_minor`, review n6) plus a currency code: on the
  catalog for offers, on the project for totals (§4.11).
- **World frame.** Right-handed and Z up, like the Fusion design frame. Conversion to three.js
  (Y up) happens only in the scene's root transform; GLB export converts to glTF's Y-up metres
  ([glTF 2.0 §3.4](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#coordinate-system-and-units)).
- **Ids.**
  - Catalog items are `<catalog>:<code>`, e.g. `forseti:PF40-01`. Offers are keyed by SKU.
  - Project entities have a letter prefix and a number (`n12` node, `b7` bar, `r1` run,
    `c3` connection, `p4` part, `pt1` pattern, `K2` cost, `C1` check, `O1` open item,
    `D1` decision). The
    document's `ids` map holds the last number used per prefix, so **ids are never reused**, even
    after a delete (review m1). Pattern copies are
    `<template id>@<k>`. An id never looks like an integer, so a JS engine never reorders it as
    an object key (review M4).
  - **Id order**: split into a letter prefix, a number and a rest; compare the prefix by code
    point, the number by value, the rest by id order. `b2 < b10 < b10@1 < b10@2 < c1` (M4).
- **Canonical form** (review m13, M4). UTF-8, LF, two-space indent, final newline. Keys in schema
  order; entity maps sorted by id order, one entity per line; numbers as ECMAScript's shortest
  round-trip form ([Number::toString](https://tc39.es/ecma262/#sec-numeric-types-number-tostring)),
  never `-0`, never non-finite. Numbers on `_mm` and `_deg` fields and point coordinates snap to
  0.01, and `_kg` to 0.001, only when they lie within `tol.snap` of that grid (*2.3*):
  `1199.9999999999998` is written `1200`, `12.345` stays. The server and the CLI always write
  canonical form; `alukit fmt` rewrites a file into it. A hand edit in any form is accepted, taken
  in as written (*2.3*: rewriting a file just saved would make the editor reload it), and
  canonicalised by the next step that writes the file (§7.1).
- **Strict JSON** (*2.3*). Every file AluKit reads is parsed strictly: a duplicate key is an error
  naming its line, since `JSON.parse` keeps the last of two keys silently. Every file carries a
  `schema` (`alukit.project/1`, `alukit.catalog/1`, …), which migrations read.
- **Valued fields.** A bare number inherits its item's default provenance. An object adds
  per-field provenance:

  ```json
  "Ix_mm4": 91200
  "Ix_mm4": { "v": 91200, "src": "src", "ref": "pdf:catalogo_forsetiA4.pdf#p16", "read": "2026-11-26" }
  "J_mm4":  { "v": 120000, "low": 90000, "high": 150000, "src": "est", "note": "…" }
  ```

  `src` is one of `src` (read from a source), `meas` (measured), `est` (estimated) or `calc`
  (computed). Corrections are never written in place: they live in `overrides.json`, and the
  loaded item shows the resulting `corrected` history (§3.1, review M10).
- **Tolerances** (review M3, M4). Fixed in code, the same everywhere:

  | Name | Value | Used for |
  |---|---|---|
  | `tol.len` | 0.01 mm | coincident points, a point on a line, coplanar faces, a line crossing an edge |
  | `tol.ang` | 0.001° | parallel, perpendicular (a square cut), collinear |
  | `tol.vert` | 1e-6 of the bar's length | a bar is vertical when its horizontal run is below this |
  | `tol.near_vert` | 1e-2 of the length | warn: near-vertical bar without an explicit `up` |
  | `tol.snap` | 1e-9, relative | snap before `floor`, `ceil`, `round`, output quantising, and check comparisons |

- **Output quantum.** Lengths 0.01 mm, angles 0.01°, mass 0.001 kg, money one minor unit; ties
  round half away from zero after snapping (§5.2).

## 3. Catalogs

### 3.1 Layout, merge order and ids

```
catalogs/<id>/catalog.json      id, vendor, currency, materials, groove types, systems, standards, items (importer output)
catalogs/<id>/offers.json       offers: SKU, packs, kits, options, prices with read dates (importer output)
catalogs/<id>/sections/*.json   section definitions, one file per section (3.5)
catalogs/<id>/families/*.json   per-family modelling written by agents (mounting, fastener sets, ratings)
catalogs/<id>/services.json     machining services and prices, by hand with page refs (not in v1)
catalogs/<id>/overrides.json    corrections and accepted mismatches, each with provenance
catalogs/<id>/pictures/         2.3: the items' photos: manifest.json and files/<sha256>.webp (importer output)
importers/<id>/                 the importer that regenerates catalog.json, offers.json, sections/ and pictures/
```

**Photos** (*2.3*; cp 8, 9). `pictures/manifest.json` (`alukit.pictures/1`) gives each image's
source URL, SHA-256, size, type, dimensions and the day it was fetched, and each item's image, how
it was matched (`match`: `sku`, `offer`, `product`, or `reviewed` for a correction, with `why`),
and what it may be said to show (`shows`: `item` when the photo may be of that item alone, else
`product`). An item with no photo has the reason. A file is named by its own hash, so each picture
is there once, and it holds no metadata: where some was left out, the manifest says what, and gives
the download's hash and size. A file is at most 300 kB, and all of them 40 MB. The loader does not
read the folder, so photos are no part of the catalog's content: they are in no hash, lock (§4.13)
or output. A catalog may have none. Call 153.

Items and offers are separate files because prices change at every read and items rarely do;
diffs then stay readable.

**v1 limit** (*2.3*): `services.json` is not built. It needs a schema and a place in the lock
(§4.13), which v1 does not define, so in v1 machining is priced only by a cost line that covers it
(§4.11). v1.1 or later.

**Merge order** (review M10). An item is assembled field by field, by item id, from three layers:

| Layer | Written by | May |
|---|---|---|
| 1. `catalog.json`, `offers.json`, `sections/` | the importer, regenerated; never edited by hand | set any fact it can read from a source |
| 2. `families/*.json` | agents, then an independent review | add fields and items; **not** change a field layer 1 set (a collision is an error naming both files) |
| 3. `overrides.json` | a person or an agent, with provenance | replace a field: `{ "item", "field", "expect", "value", "why", provenance }`, or accept a mismatch: `{ "item", "field", "accept": true, "why" }` |

`expect` is the value the override replaces. `alukit catalog check` reports an override whose
`expect` no longer matches layer 1 or 2 (the vendor fixed it, or the importer changed). Such a
stale override is an error and is not applied (*2.3*), so a stale correction never overrides
silently: a person decides. The loaded item carries a `corrected` history computed from the
overrides; nobody writes it by hand.

**Catalog ids** (review m13). A catalog declares its id in `catalog.json`. A project names its
catalogs by built-in id or by path; two catalogs claiming one id is an error naming both paths.
An offer may offer an item from another catalog by its full id, so a local steel supplier's
quotes can point at shared items. Inside a catalog a bare id resolves in that catalog; a project's
item reference always names its catalog, `forseti:PF40-01`, since a project reads several (*2.3*).

**Built-in catalogs in this repo:**

| Catalog | Holds |
|---|---|
| `forseti/` | the first vendor, all of it (D4, §11) |
| `std/` | standard shapes and parts with no vendor: steel RHS, tube, flat bar, rolled angle, round bar, threaded rod, ISO screws, nuts and washers, and common materials. Items only, with published section values from standard tables; offers come from supplier catalogs or quotes |
| `ref-<maker>/` | **reference catalogs** for original makers whose parts others rebadge (e.g. `ref-hiwin/` for the HG family). Items with ratings and no offers. A clone points at them with `clone_of` (review m8), so a correction lands in one place |

The hand-written generic T-slot catalog of draft 1 is dropped (review m16): a variant's `swap`
retargets a design to another vendor.

### 3.2 Items and offers (review B3)

The **item** is the physical part: geometry, mass and technical data. The **offer** is how it is
sold. The BOM counts items; the order list chooses offers (§5.4).

**Every item** carries this envelope, whatever its kind:

| Field | Notes |
|---|---|
| `kind` | §3.4 |
| `name`, `code`, `brand` | the vendor's name and catalogue code as published (Portuguese stays Portuguese) |
| `url`, `docs` | source pages: `[{ "ref": "pdf:…#p16" }]` |
| `material` | a material id (§3.3) |
| `mass_kg` or `mass_kg_per_m` | per unit, or per metre for bars |
| `bbox_mm` | for parts: the bounding box in the item's own frame |
| `datums` | for parts (*2.1*): named points in the item's own frame. `mount` is the point that lands on a station (§4.7); a carriage adds `run` (§3.4) |
| `mesh` | optional GLB for drawing; otherwise a parametric mesh from the kind |
| `options` | named by meaning: `{ "finish": ["anodised", "black"], "hand": ["left", "right"] }` |
| `ratings` | the typed ratings bag (§3.4) |
| `clone_of` | an item in a reference catalog that this one rebadges (review m8), on any kind (*2.3*: rails are rebadged too, not only carriages); one level only |
| `prov` | the item's default provenance |

**A part item's own frame** (*2.1*): +z points away from the face the part mounts on, and +x runs
along the bar it mounts on. Its `bbox_mm`, `datums` and mesh are given in that frame, which §4.7
lands on a station. *2.3* (bc): a connector's mounts and `shape` are given in this frame too, and a
corner bracket on a butt is placed by it, so its pose **is** its item frame (§4.5). A pin's pose
isn't built from it. It starts at the middle of its head's bearing face, with z toward the butting
bar. Placing a connector doesn't use its `frame` (§3.4), which only says what its ratings'
directions mean.

**Every offer:**

| Field | Notes |
|---|---|
| `item`, `sku`, `supplier` | `supplier` defaults to the catalog's vendor. An offer is keyed by its SKU; when one SKU is sold in several stock lengths, each length is an offer keyed `<SKU>.<length>` that names the SKU it orders in `sku` (*2.3*) |
| `options` | the option values this SKU sells: `{ "finish": "black" }` |
| `pack` | units of the item per offer (default 1), or |
| `kit` | contents: `[{ "item", "qty", "options" }]`; the first entry is the kit's main item |
| `sale` | bars only: `cut` or `stock` (below) |
| `price` | `{ "regular_minor", "sale_minor", "per": "unit" \| "m" \| "bar", "read", "src" }`; `sale_minor` is null when there is no sale. Either price may be a valued field (§2) with `low` and `high`, a quoted range (*2.1*): it gives the order line its low and high, and no price band applies (§4.11). *2.3* (zp; calls 147, 148): `regular_minor` is null when the source gives no price, which is unknown and never 0, and `price.note` may say why. A 0, in either price, is read as null: a shop lists 0 where it has no price, and locks and catalogs written before hold that 0. The offer still sells the item (§5.3, §5.4) |
| `in_stock` | as read |
| `url`, `ship_mass_kg` | the shop's weight is a shipping fact, never the BOM's mass (§3.5) |

**Sale rules for bars:**

| Mode | Fields | Example |
|---|---|---|
| `cut` (the supplier cuts) | `min_mm`, `max_mm`, `tol_mm`, `res_mm` (order resolution), `step_mm` (price step), optional `min_bill_mm` with `bill: "piece" \| "line"` | Forseti profiles: 40–3000 mm, ±1 mm, 10 mm price steps (*read: survey §2*) |
| `stock` (whole bars) | `length_mm`, one offer per stock length, each with its own price per bar. A rail's stock offer adds `factory_E_mm` (*2.1*): the end distance at both ends of the stock length as the maker drills it (§4.7). Omitted, it is the centred layout's, ((`length_mm` − 2 `E_min_mm`) mod `pitch_mm`) / 2 + `E_min_mm`, tagged `est` | steel in 6 m bars; a rail sold in 500–3000 mm lengths, each its own SKU (*read: review B3*) |

Example, from the survey's data (read; prices illustrative):

```json
{ "item": "forseti:PF40-01", "sku": "PF40-01-c7", "options": { "finish": "anodised" },
  "sale": { "mode": "cut", "min_mm": 40, "max_mm": 3000, "tol_mm": 1, "res_mm": 1, "step_mm": 10 },
  "price": { "regular_minor": …, "sale_minor": …, "per": "m", "read": "2026-11-26", "src": "src" } }
{ "item": "forseti:PF40-01", "sku": "PF40-01-pp-c7", "options": { "finish": "black" }, … }
{ "item": "forseti:PAM408-25", "sku": "PAM408-25-10", "pack": 10, "price": { … } }
{ "item": "forseti:PAM408-25", "sku": "PAM408-25-50", "pack": 50, "price": { … } }
{ "item": "forseti:CT75-06", "sku": "CT75-06-K40-50",
  "kit": [ { "item": "forseti:CT75-06", "qty": 1 }, { "item": "forseti:PSM-8", "qty": 10 },
           { "item": "forseti:PAM408-20", "qty": 10 }, … ], "price": { … } }
```

The `-c7` tail of a Forseti SKU is not a finish; `-pp` is (*read: survey §1*).

### 3.3 Shared definitions

- **Material**: `E_MPa`, `G_MPa`, `nu`, `density_kg_per_m3`, `Rp02_MPa`, `Rm_MPa`, `alpha_per_K`
  (thermal expansion, for aluminium bolted to steel; review m7), alloy and temper.
- **Groove type**: `opening_mm`, `lip_mm`, `depth_mm`, `undercut_mm`, and `class` (`standard` or
  `light`). item rates its T-nuts in standard grooves only. A chamber that narrows toward its
  floor gives `taper_from_mm` and `bottom_mm`, both or neither (*2.3*): it keeps the undercut's
  width to `taper_from_mm`, then narrows to `bottom_mm` at `depth_mm` (a 40-series chamber run
  square to its full depth would cross its neighbours' at a 40x40's corners). A lip whose
  underside is a hook narrower than the chamber gives `hook_mm` and `wall_mm`, both or neither
  (*2.3*, after the round-4 acceptance; F8): the lip's underside runs from the opening out to
  `hook_mm` across (the width over both hooks), and beyond it the chamber rises to `wall_mm` under
  the face. A groove type is an interface (what fits it) and the geometry of the one profile it is
  measured on; *2.3* (F9) a section states its own groove where it differs, §3.5.
- **System**: an interface family that decides what fits. A T-slot system is a series plus a
  groove type (`forseti:s40-c8`); a rail system is a rail size family (`forseti:rail-hg20`).
- **Standard** (*2.3*, after the alternative frame's acceptance; gap F2a): a table of the
  dimensions a fastener standard gives by size, `sizes` keyed by thread (`"M8": { "dk_mm": 13,
  "k_mm": 8, "s_mm": 6 }`), under the standard's letters, with `name`, `title` and `prov`. `std`
  holds ISO 4762, ISO 7380-1, DIN 7984 and ISO 4017, each checked against two tables that reproduce
  it. A fastener that cites one (§3.4) takes, when catalogs are linked, each dimension it does not
  state from the row of its thread, as a clone takes its ratings: what the item states wins; a
  filled value keeps the table's `ref` and `read`, is an estimate when the item is only taken to
  be made to the standard, and names the standard in its note and its source. A cited standard
  with no row for the thread, or a fastener with no thread, is a `standard-size` error. The lock
  holds the filled item, not the table, so derive still reads only the lock.

### 3.4 Kinds

Fields marked † are needed only by later phases (D5), but the schema has them from day one.

| Kind | Fields beyond the envelope |
|---|---|
| **bar** | `shape`: `tslot`, `tube`, `rhs`, `rod`, `threaded-rod`, `flat`, `angle`, `channel`, `beam` or `rail`. `section` (a section id, §3.5); `system` (T-slot and rail bars); published `area_mm2`, `Ix_mm4`, `Iy_mm4`, `J_mm4`†, `Wx_mm3`†, `Wy_mm3`†; `core` (bore, tap size); tolerances† (straightness, twist; DIN EN 12020-2 / ABNT NBR 8116); `thread` (threaded rod); `rail` { `pitch_mm`, `E_min_mm`, `E_max_mm`, hole spec } (rails) |
| **connector** | `subtype` (bracket, plate, end-connector, cube, gusset, hinge, splice); `fits` [systems]; `frame` (the connector's own axes, which give the rating directions their meaning; review m7); `mounts` [{ plane, holes, `fasteners` keyed by system: `{ "forseti:s40-c8": [{ item, qty }], "forseti:s45-c10": [ … ] }` }] (review B3); a fastener set may list a sleeve cut from bar stock, `{ "item", "inside": "through", "len_mm": "bore" \| <number> }`, set in the through bar's bore on the mount hole's axis (*2.1*, §4.5); a fastener set is used once per hole of its mount, so its `qty` counts per hole (*2.3*), and may hold a bought connector, which then sits at each of those holes (*2.3*, after the round-3 acceptance, below); `dims` (published dimensions under the standard's letters; one that gives a head diameter, `dk_mm` or `dw_mm`, gives the connector a head of its own, with `d_mm` the shank under it, `k_mm` its height and `rf_mm` a domed top's radius: *2.3*, after the round-3 acceptance, §4.5); `requires` [machining on the joined bars, e.g. an end tap M8 plus an access hole: `{ op, on, thread?, d_mm?, depth_mm?, from_end_mm?, at_mm?, at_holes?, face?, access_mm? }`, `on` naming the butting bar, the through bar or each; `at_mm` or `at_holes` its positions (*2.3*, below); a hole in the butting bar's side may name its `face` and the tool's room in front of its mouth, `access_mm`, and a mount's hole may name the `face` such a hole goes in from at it (*2.3*, after the round-4 acceptance, below; a connection's `hole_faces` names it over both: *2.3*, after the decided frame's ninth run, §4.5)]; `spacer_mm`; `overhang_mm`, how far a butting end face may reach past the face it bears on before a warning (*2.3*, §4.5); `body` (a cube's box); `pivot` { `height_mm`, `end_mm`, `range_deg` } (hinges); `splice` { the stud or plates, the tap it needs, `at_mm`: each stud's core (*2.3*) }; `shape`, how it is drawn and nothing else (*2.3*, below); `recipe: true` for a joint recipe (*2.3*, below); `surface` `{ is, src, note? }`, what its visible face is (`aluminium`, `aluminium-black`, `zinc-plated`, `stainless` or `steel`; `src` or `est`), which colours it in the view and the GLB and is not its alloy (`material`); an item without one is drawn as `steel`, and the words say its catalog does not say (*2.3*, Real connectors, calls 193, 194); a mount's `fasteners_prov`, keyed as its `fasteners`, says where each set came from, `est` for one inferred, which is drawn hatched (*2.3*, Real connectors, call 198) |
| **fastener** | `subtype` (screw, bolt, nut, washer, t-nut, hammer-screw, insert, stud, …; *2.3*), `thread`, `length_mm`, `head` (DIN/ISO), `class`, `material`, `torque_Nm`, `dims` (published dimensions under the standard's letters; *2.3*); T-nuts and hammer screws add `fits` (the systems whose grooves they fit; *2.3*), `groove` and `insertion` (`drop-in` or `slide-in`); `standard` `{ id, src, ref, note }`, the standard it is made to and how that is known (`src`: its maker names it; `est`: read from its type), whose row fills the dimensions it does not state (*2.3*, §3.3, F2a); a blind fastener adds `hole_mm`, the hole its maker states, and `grip_min_mm` and `grip_max_mm`, the thickness it grips (*2.3*, §4.5); `surface`, as a connector's (*2.3*, Real connectors, call 194); a hammer screw's `dims` may give its head's `head_l_mm`, `head_w_mm` and `neck_h_mm`, `neck_w_mm`, with `k_mm` the head and neck together, and a T-nut's `l_mm`, `h_mm`, `neck_w_mm` and `neck_h_mm`, from which its set is drawn (*2.3*, Real connectors, call 197) |
| **carriage** | `rail_system`; `dims`; the datum `run` (*2.1*): the point that sits on the rail's running-face centre line (§4.7); usually `clone_of` an item in a reference catalog (§3.2) |
| **accessory** | feet, casters, handles: a free-text `subtype`, `thread`, `fits`, `dims` |
| **panel** | sheet stock: `thickness_mm`, `material`; sheet sizes are offers. No mass field: its mass follows from its thickness and its material (*2.3*) |
| **generic** | name, a `category`, mass, bounding box, `dims`, offers, an optional mesh. Orderable. Everything that fits no other kind: electronics, tools, finished goods, cable chain, ball screws, bearings, pulleys, belts, couplings (about 200 of Forseti's 495 products; *read: review B3*) |

**Fit is judged by role** (*2.3*; acceptance gap A1). A butting bar is held at its end by its
system, which the connector's `fits` must name. The through bar is held by its system, or **by its
bore**: the fastener set chosen for a mount sets a sleeve in it (`inside: "through"`), and the
sleeve then needs the through bar hollow (`tube` or `rhs`). Each mount's set is the one keyed by a
system of a joined bar that `fits` names, the through bar's first. A butt `held_by` another holds
its through bar a third way, by that butt's through-fastener (*2.3*; gap A9; §4.5). A solid
through bar is held a fourth way, **by a screw through it** into the butting end (*2.3*, after
the alternative frame's acceptance; gap X3, G40): the connector requires a `through-hole` in it
with a `d_mm` and no depth, so the head bears on its far side; at a position where it also taps
the butting end, so the hole is that screw's clearance (call 40's pairing); a chosen fastener set
holds a `screw` or `bolt` whose thread's nominal diameter is less than the hole's; and the bar is
not an RHS or a tube, whose walls a screw would crush without a sleeve in its bore. A bar held no
way is a `fit` error naming it, and for a through bar saying which of these fails. `fits` stays the one authority on systems: a set keyed by a system
outside it is not a way to fit (`catalog check` warns on it), and a `requires` hole in the through
bar does not hold it by itself (a T-slot bracket that drills its through bar still holds it by its
groove): only a screw through it into the butting end does.
Draft 2.1's rule, that every joined bar carry a system `fits` names, let no connector with a mount
sleeve derive cleanly, since a tube or an RHS has no system (G30).

**Joint recipes** (*2.3*; gap A2). A connector with `"recipe": true` is a joint with no body of
its own: studs in tapped cores, a screw into a core, a bush and a sleeve. It has no `mass_kg`,
`bbox_mm`, `datums`, `shape`, `body`, `mesh` or `dims` (the schema refuses them; *2.3*, bc:
`shape`, and `dims`, which was already refused), and no offer or kit sells it
(`catalog check` refuses one). It keeps `fits`, `mounts`, `requires` and `splice`: its fastener
sets, sleeves, splice parts and machining are generated and billed as any connector's; the recipe
itself is not bought (§5.4). It cannot be a part or a butt's through body, having no box.

**How a connector is drawn** (*2.3*, bc; call 166). `shape` is only for drawing. Derive also reads
it, for a record's level (below), and `catalog check` validates it. Its one kind so far, `angle`,
gives the thickness of each leg (`base_mm` and `stand_mm`) and, optionally, the radius of the legs'
tips (`tip_r_mm`) and a strut between them, or instead a solid `chamfer` across the inside corner:
where its face leaves each leg's inner face (`base_at_mm`, `stand_at_mm`) and, optionally, the
radius that blends each of its ends into its leg (`r_mm`); a chamfer is part of the outline and
leaves no opening, and a shape with both is refused (*2.3*; call 189). The
legs' lengths and the width come from `bbox_mm`, so an angle also needs that and a corner's two
mounts (§4.5). Every length is a valued field (§2): a printed one is `src`, and an estimate is
`est`, with its range and a note of how it was found. One measured to scale on the vendor's own
vector drawing, scaled by a size printed on it and agreeing with every size it prints, is `meas`
(*2.3*, call 191): sourced, not an estimate, so it leaves the shape `parametric`, but like an
estimate it needs its range and a note that names the drawing and its scale, and the drawing lists
it in `measured`, so the words still say where it came from. A size read off a raster picture is
an estimate. A length with no source isn't given. If one
that the shape needs is missing, the item has no `shape`. `catalog check` reports a shape that can't
be drawn as an error (`connector-shape`), but derive doesn't report it. That connector is drawn as
if it had no `shape`: as its box if it has one with room in it, and otherwise not at all. A pin is
always drawn from its own sizes (below).

An item has one level, its **fidelity**, the first of these that applies:

| Level | When | Drawn as |
|---|---|---|
| `partial` | a pin whose sizes make a valid head and neck | its head and as much of its neck as the joint gives, left open where the rest isn't known |
| `parametric` | a valid `shape` with no estimate | that shape |
| `estimated` | a valid `shape` with an estimate | the same, marked as estimated |
| `box` | a `bbox_mm` with room in it, unless the item is a pin | its box, which never stands for its real shape |
| `none` | anything else | not drawn |

**A pin** is an item whose `dims` give a head (`dk_mm` or `dw_mm`), unless it also has a corner's
mounts. One whose sizes don't make a valid head and neck is `none`, **even with a `bbox_mm`**,
because nothing found in the parts read for this says where its pose's point is in its box. An item
that is both a pin and a corner can be drawn as its box in a catalog picture, but it is `no-rule`
on a butt (§4.5), so it never has a pose. The level describes the item and not where it stands.
`src/core/connector-shape.ts` makes each item's shape, and the viewer, the GLB and the catalog's
drawings all use it. In the Forseti catalog (*2.3*, "Forseti's L shapes"), sixteen brackets have a
`shape`: the eight boxed CT38s, the three CT75s and CTP01-01 are `parametric`, their unprinted sizes
measured on the catalogue's vector drawings, and the four CT100s `estimated`, read off raster
drawings (call 191); PLU40-01 is drawn as its box, and five quick connectors as pins.

**Where `requires` machines** (*2.3*). Once per butting end. An end tap goes in the butting end, an
access hole on the butting bar's `+y` face `from_end_mm` in from that end (*2.3*: with positions,
over each, below; *2.3* after the round-4 acceptance, on a face whose mouth is clear, below). A hole on the through
bar goes where the butting bar's centre line, moved by the spacer, meets the face it butts into;
for a butt through the through bar's **end** (§4.5), into that end face at that point: an **end
hole**, listed with its offset from the section's centre (gap A4; G31). A hole with no
`depth_mm` goes through. A hole that falls off the end face is a `connection` error. An end tap a
connector asks of the through bar's end stays at its centre.

**An end hole follows its fastener's axis** (*2.3*, after acceptance run 4; G35). Where the
connector also taps the butting end at the hole's place (an `end-tap` `on` the butting bar or
each, at the same position), the hole is the clearance for a screw into that tap, and the screw
runs along the butting bar's axis through the position. The hole enters the end face where that
line meets it and runs to the other end face, or to its `depth_mm`; it reports where it comes out
(its exit, from the section's centre at that end) and its angle to the end face's normal. Any
other end hole runs along the through bar's axis, as A4 made it. Either must stay in the block:
a screw whose axis leaves the section's box by a side before it gets there has no hole, and a hole
whose wall (r·√(1 + tan²) across the tilt) breaks out of a side is made and reported, each a
`connection` error that says where. A hole in the through bar's **side** is drilled square to its
face, so a screw into the butting end that meets the side at an angle is a `connection` error and
makes no hole (v1 drills no angled side holes). A tapped end hole at an angle runs across the
cores, a `machining` error.

**Positions** (*2.3*; gap A8, G34). A requirement may give `at_mm`, a list of `[x, y]`, or
`at_holes`, the index of a mount whose holes' x and y are its positions (the mount's plane square to
the connector's z). It makes one op at each; with none, one op where the paragraph above puts it.
Positions are read in the **butting bar's section**, from its box centre, at either end: the frame
the cut list states an end tap's or an end hole's place in (§5.3); a connector is not turned to suit
the end, and drawing one in 3D turns none of its positions (*2.3*, bc; §4.5). Positions lie in the joint's plane: an end tap
stands at its position, in the butting end or in the through bar's end; a hole in the through bar
stands where the line along the butting bar's axis at that position, carried by the spacer, meets
the face it butts into, or the end face. *2.3* A hole in the butting bar's side (an access hole
over the core a connector sits in) stands `from_end_mm` in from the end, over its position: drilled
square to the face of the butting bar's box nearest the position, ties going to the first of `+y`,
`-y`, `+x`, `-x`, and offset across that face by the position's coordinate along it. A blind one
that does not reach its position is no use to it, so it is not made, a `connection` error (after
the round-3 acceptance; gap X7, G46; call 52). Draft 2.3 took no positions for it, so a two-core end
put both holes in one place on `+y`. A pivot's base takes none.

**A side hole's mouth is clear** (*2.3*, after the round-4 acceptance; gap X9, G49; calls 57–59).
A hole in the butting bar's side takes a tool through its mouth when its joint is made (a quick
connector's bush is turned in through it), so no other member may stand in front of the mouth: a
bar's body (its outline between its end planes) or a placed part's box, within the tool's room
(`access_mm` on the requirement, default 30) along the hole's axis, over the mouth's disc. The
face is the one named, by the connection's `hole_faces` (*2.3*, after the decided frame's ninth
run, §4.5), by the requirement's `face` or by the mount's hole the connector sits at (a hole's
`face`), the first of these that names one; else, over a position, of the faces from which the hole reaches it, the nearest
whose mouth is clear, ties going to the first of `+y`, `-y`, `+x`, `-x`; with no position, `+y`
while its mouth is clear, else the nearest clear face as near the centre (or whose depth reaches
it), ties likewise. A hole in a covered face is a `connection` error naming what covers it and how
much of the mouth, whoever chose the face: a named face (the error lists the faces that reach the
position clear), or the default when no face is clear. The cut list and the machining sheet name
the face drilled (§5.3). A hole the project writes on a bar (`ops`) is not judged: one under a part
may be a fastening's. Draft 2.3 drilled the nearest face, or `+y`, whatever stood in front of it.

**A member placed after assembly** (*2.3*, after the decided frame's ninth run; gap F11, G50;
call 63). A bar or a placed part with `after_assembly: true` is put in place after the frame's
joints are made (a wall the frame is set against, a panel or a guard fitted last; §4.4, §4.7), and
a part on a station of such a bar arrives with it. It is not there when a joint made before it is
tightened, so it does not cover that joint's holes then; it stops the tool only afterwards. A joint
is made after assembly when a bar it joins (its through bar, a butting bar, a bar of its stack) is
placed after assembly, and every member stands then, those placed after assembly too: v1 does not
order them among themselves. So derive drills from the nearest face no member covers at all; with
none, from the nearest that only members placed after assembly cover, a `connection` **warning**
naming them (the joint cannot be re-tightened, inspected or undone in place once they are there);
with none, as above, the error. A named face that only such members cover is that warning, not the
error. Draft 2.3 counted every member as standing when the joint is made, so a hole the frame could
reach only from a wall's side was an error whatever the order of work.

A position off the butting end's section,
or whose hole misses the face, makes no op and is a `connection` error. A **splice** taps one core
per stud in both spliced ends: at the positions of its `at_mm`, else each at the centre, where
several coincide (§5.5). `catalog check` warns about a splice whose studs have no positions and
refuses one whose positions do not number them. Every tap into a bar's end, a requirement's end
tap or tapped end hole or a splice's tap, is then checked against the cores of its bar's section
(§3.5): one on none of them is a `machining` error naming the nearest, and so is one on a core its
thread does not fit (*2.3*, §5.5).

**A connector in a fastener set** (*2.3*, after the round-3 acceptance; gap X7, G46, G47; call 53).
A recipe places bought connectors by holding them in a mount's fastener set, as a two-core end
holds a quick connector in each core: each sits at every hole of that mount, so its own `requires`
are made there, their positions moved by the hole's x and y (one with none at the hole itself), and
its own head is seated there (§4.5). It is billed with the set. The mount's plane must be square to
the connector's z, as for `at_holes`, else its holes are no place in the joint's plane: a
`connection` error, and neither its machining nor its head is placed. v1 does not bring a nested
connector's own fastener sets, so one that has some is a `connection` error rather than parts left
off the order. What the connector requires comes once, with it: a recipe that restates it makes the
hole twice, a `machining` error (§5.5).

**The ratings bag** (review m7, m16). Instead of fixed schemas for drive, damper and anchor, which
nothing reads in v1, every item has `ratings`: a map whose keys come from one vocabulary file in
`src/catalog/ratings.ts`, each key with its unit, meaning and the kinds it applies to. Unknown
keys are schema errors, so the data stays typed. The vocabulary covers everything BRAINSTORM's
list names:

| Keys | Unit | For |
|---|---|---|
| `F_N.x/y/z`, `M_Nmm.x/y/z`, `safety_factor` | in the connector's `frame` | connectors, T-nuts† |
| `preload_N` or `K`, `slip_N` | | connectors, fasteners† |
| `stiffness`: [{ `pair`: [system, system], `k`: per degree of freedom }] | N/mm, N·mm/rad | connectors† (it depends on the pair of profiles joined) |
| `C_N`, `C0_N`, `C_basis_km` (50 or 100; makers differ), `MR_Nm`, `MP_Nm`, `MY_Nm`, `seal_N` (a maximum), `mu`, `preload_class` | | carriages† |
| `load_N`, or `"not published"` explicitly | | feet, casters, accessories |
| `damper.energy_J`, `damper.force_max_N`, `damper.stroke_mm`, `damper.curve` | | dampers† |
| `drive.pulley_F_N`, `drive.skip_F_N`, `gearbox.radial_N` | | drives† |
| `anchor.eta` | | anchors† |

A clone's ratings resolve from its `clone_of` item and are tagged `est` with a note naming the
original, because a clone is not guaranteed to match (inferred).

### 3.5 Sections (review M6)

A section file holds one section, in mm, about its nominal centre (local x = width, y = height):

```json
{ "id": "PF40-01", "fidelity": "exact", "props_ok": true,
  "from": { "ref": "pdf:catalogo_forsetiA4.pdf#p16", "method": "vector", "scale": "width 40 mm" },
  "outline": [[…]], "holes": [[[…]]], "bbox_mm": [[-20, -20], [20, 20]],
  "grooves": [ { "face": "+y", "at_mm": 0, "type": "c8" }, … ], "datums": {} }

{ "id": "RHS-100x50x3", "fidelity": "parametric", "props_ok": true,
  "generator": "rhs", "params": { "h_mm": 100, "b_mm": 50, "t_mm": 3, "ro_mm": 6 } }
```

| `fidelity` | What it is | Drawn | Computed properties stand in for missing published ones |
|---|---|---|---|
| `exact` | vector outline from the vendor's drawing or CAD | yes | yes, tagged `calc` |
| `traced` | traced from a raster image, accepted only within 2 % of the published area and, *2.3*, 4 % of the published inertias where there are any (call 65); *2.3* it states its uncertainty as data, `from.uncertainty: { overall_mm, local_mm }`, which `catalog check` requires of it (re-check N1, [xc](ux/recheck-fixes-core-decisions.md) 2, 3; call 135) | yes | yes, tagged `est` |
| `parametric` | built by a generator from published dimensions | yes | steel shapes: yes (`props_ok: true`); a T-slot envelope: **no** (`props_ok: false`) |
| `box` | the bounding box only | as a box | no |

**Generators**: `tslot` (overall size, the groove from its groove type, one groove centred per
face by default, a list of core `bores`, each with its diameter, which are the section's cores
where an end tap is cut, §5.5, *2.3*; a hooked lip as its groove gives it, *2.3*, after the round-4
acceptance), `rhs` (with corner radii), `tube` (round), `rod`,
`threaded-rod` (nominal for drawing, stress area for properties), `flat`, `angle` (rolled, with
root and toe radii), `rail` (envelope from published dimensions). A local steel catalog then needs
no outline files. Arcs are flattened at a fixed 0.5° step, which keeps the error relative: 0.0025 %
of a circle's I at any radius, where a fixed chord tolerance grows as the radius shrinks (*2.3*;
*measured by M1*).

**v1 limit** (*2.3*): the `tslot` envelope is its box less its slots, with no `wall` parameter,
and there is no `channel` or `beam` generator yet: such a section is `exact`, `traced` or `box`
until one is added (v1.1 or later).

**A traced section** (*2.3*; call 65) is an outline read off a raster image by a stated method, its
`from` saying so (`method: "raster"`, the image, and in `note` the method, the scale and the
outline stroke's margin fitted to the printed dimensions, its uncertainty overall and locally,
and its errors against the published values). It enters only within its tolerance: an inertia's
error weighs an edge by its distance from the axis squared, so it was up to 2.1 times the area's on
traces checked against vector outlines, hence 4 % where the area has 2 %. A trace outside its
tolerance is not shipped: the section stays what it was, and its note says why
([notes](notes/forseti-traced-sections.md)).

**A section's own groove** (*2.3*, after the round-4 acceptance; gap F9, G49; call 61). Profiles of
one groove type differ: a series' 40x80 has a deeper lip than its 40x40. A section states the
dimensions of its own grooves in `groove_dims` (a `tslot` generator's parameter, or an exact,
traced or box section's field): any of the groove type's dimensions, each a valued field with its
source (printed on its drawing, `src`; measured on its outline, `calc`; read off a raster image,
`est` with `low` and `high`), which replace the type's for every groove of the section, and
`unread`, the dimensions its drawing does not give. A section that gives its lip and no hook says
its lips have none, so the type's hook does not carry over. The fit of a T-nut and of a system
stays the type's: the type is the interface. Nothing that rests on the profile's own groove (a
head's room and bearing under the lips, §4.5) takes another profile's value for an `unread`
dimension: that check is not made, and check says so, one info per item naming its connections;
the drawn envelope still takes the type's. Draft 2.3 gave every section its type's numbers.

**Cut lengths use only the bounding box** (§4.5), which a T-slot's published overall size gives
exactly. So every profile can join the cut list as soon as it has a `parametric` section; fidelity
affects only drawing and computed properties.

**Datums** are named points a section may declare: a rail's mounting face centre, an angle's
heel. An anchor may name a datum (§4.4).

**Cores** (*2.3*) are the bores an end tap is cut in (§5.5), each a centre, the diameter the
vendor prints and, optionally, `threads`, the threads the vendor labels it with: a `tslot`'s
`bores`, or a drawn section's `cores`,
`[{ "at_mm": [x, y], "d_mm": 13.7, "threads": ["M16"] }, …]`, which must each be a hole of its
outline, the hole's inscribed circle about that centre its diameter within 0.1 mm on the radius.
A label is the drawing's ("Ø13,7 (M16)") where it prints one, else the vendor's product text
("Centro permite rosca: M5 / M6"), so a core may have several. A section lists every
core its drawing shows: the module cores and, on Forseti's base-40 profiles, the Ø5 (M6) corner
holes 4.5 mm in from both faces (the 80x80 básico's four Ø13.7 at (±20, ±20) and four Ø5 at
(±35.5, ±35.5), and no core at its open centre). A drawn section's holes alone do not say which
is a core, a keyed bore and a square pocket look alike to geometry, so the Forseti importer takes
the holes whose inscribed circle is a printed diameter and checks their count against the page
([notes](notes/section-cores.md)). A box section, or one that lists none, has no known cores.

**Authority rule** (review M6, M10). For mass and section properties the published value wins,
after overrides. A computed value is used only when nothing is published and the section's
`props_ok` is true. *2.3*: a computed value carries its section's provenance, `est` from a traced
outline and `calc` from an exact outline or a generator; a mass from a published area is `calc`. The shop's weight is never the BOM's mass. For the 40x40 básico that means
1.493 kg/m (catalogue), not 1.482 (shop) or 1.4945 (computed) (*read: survey §4, §7*).

For display, an outline is simplified with
[Ramer–Douglas–Peucker](https://en.wikipedia.org/wiki/Ramer%E2%80%93Douglas%E2%80%93Peucker_algorithm)
at 0.05 mm; properties always use the exact outline (review m11).

### 3.6 Computed against published

`alukit catalog check <id>` computes area, centroid, Ix, Iy and Ixy from each outline
([polygon formulas](https://en.wikipedia.org/wiki/Second_moment_of_area#Any_polygon)) and mass
from the density. It flags any mismatch beyond 1 % unless an override accepts it, reports stale
overrides and family collisions, and checks that every option of an item has an offer. *2.3* (call
150): an offer's price of 0, which is read as no price (§3.2), is an `offer-price-zero` warning. *2.3*
(call 65): a traced section's computed values carry its uncertainty, so they are held to the
tolerance it was accepted within, 2 % for area and mass and 4 % for inertias and moduli; beyond it
the check reports a mismatch and a `traced-area` or `traced-inertia` error, which no override
accepts. The
survey found 16 inconsistencies in Forseti's data (*read*); this makes such errors visible. J is
computed in v2 by a Saint-Venant [torsion](https://en.wikipedia.org/wiki/Torsion_constant) solve
on the polygon, which is FEM work.

## 4. Projects

**Terms.** A *bar* runs along its *design line* from end `a` to end `b`. Its *placed section* is
the section after anchor, offset and roll. A *station* is a position along a bar. A *connection*
relates bars and decides end planes or contact. An *end plane* is where a bar is cut. A *run* is a
line of bars joined end to end by splices (§4.3). A *layer* is a body a fastener passes (§4.5).

### 4.1 Layout

A project is a folder, wherever its owner keeps it (D2, D9):

```
<project>/alukit.json            the document
<project>/alukit.lock.json       the resolved catalog data the document uses (4.13)
<project>/revisions/<name>.json  named revisions: document, lock and stored outputs (4.13)
<project>/exports/               derived outputs (the project's own repo decides whether to ignore it)
<project>/.alukit/               per-machine state: server discovery, edit lock (gitignored by `alukit new`)
```

### 4.2 The document

```json
{
  "schema": "alukit.project/1",
  "name": "Cart 1200",
  "catalogs": ["std", "forseti", "../my-parts"],
  "currency": "BRL",
  "price_basis": "regular",
  "ids": { "n": 4, "b": 5, "c": 2, "p": 1, "pt": 1, "K": 1, "C": 1, "O": 1, "D": 1 },
  "defaults": { "bar": { "item": "forseti:PF40-01", "opt": { "finish": "anodised" } },
                "butt": { "connector": "forseti:CT75-06", "qty": 2 } },
  "params": { "W": "1200", "D": "600", "H": { "v": 900, "src": "meas", "note": "under the shelf" } },
  "nodes": {
    "n1": [0, 0, 0],
    "n2": [0, 0, "H"],
    "n3": ["W", 0, "H"],
    "n4": { "on": { "bar": "b2", "at_mm": "W / 2" } }
  },
  "bars": {
    "b1": { "item": "forseti:PF40-01", "a": "n1", "b": "n2", "anchor": "-x-y", "tags": ["leg"] },
    "b2": { "item": "forseti:PF40-01", "a": "n2", "b": "n3", "anchor": "-x+y", "tags": ["rail"] },
    "b3": { "item": "std:DIN975-M8", "a": "n4", "b": { "len_mm": 300, "dir": "-z" } },
    "b4": { "item": "forseti:HGR20", "a": [0, 300, "H"], "b": ["W", 300, "H"], "anchor": "mount" },
    "b5": { "item": "std:FB-50x6", "a": { "on": { "bar": "b2", "at_mm": 0, "face": "+y" } },
            "b": { "on": { "bar": "b2", "at_mm": "W", "face": "+y" } }, "anchor": "-y" }
  },
  "connections": {
    "c1": { "type": "butt", "through": "b1", "ends": ["b2.a"] },
    "c2": { "type": "face", "bars": ["b2", "b5"], "fastening": "tnut", "fastener": "forseti:PAM408-20",
            "stack": ["forseti:ALM-8"], "stations": { "at_mm": [100, 1100] } }
  },
  "parts":    { "p1": { "item": "forseti:HGH20CA", "on": { "bar": "b4", "at_mm": 200, "face": "+y" } } },
  "patterns": { "pt1": { "template": ["p1"], "along": "b4", "pitch_mm": 600, "count": 2 } },
  "items":    { "plate-a": { "kind": "plate", "material": "std:S235", "thickness_mm": 4,
                             "outline": [[0,0],[120,0],[120,80],[0,80]],
                             "holes": [ { "at": [20,20], "d_mm": 8.5 }, { "at": [100,20], "thread": "M8" } ] } },
  "costs":    [ { "id": "K1", "label": "assembly", "kind": "labour",
                  "low_minor": 50000, "likely_minor": 80000, "high_minor": 120000, "src": "est" } ],
  "order":    { "forseti:PAM408-25": { "offer": "PAM408-25-50" } },
  "variants": { "default": "base", "list": { "base": {}, "tall": { "params": { "H": "1100" } } } },
  "checks":   [ { "id": "C1", "value": "bbox().z", "op": "<=", "limit": "950", "text": "fits under the shelf" } ],
  "open":     [ { "id": "O1", "text": "carriage rating not published; ask the vendor", "blocks": "order", "scope": ["p1"] } ],
  "decisions": [ { "id": "D1", "date": "2026-11-26", "text": "40-series, not 30", "why": "…" } ],
  "views":    { "iso": { "pos": [2500, -2000, 1800], "target": [600, 300, 450] } }
}
```

Item ids in examples are illustrative, and examples are wrapped for reading; canonical form puts
one entity per line (§2). `b5` is a flat bar resting on `b2`'s top face, held by T-nuts. Entities
in `nodes`, `bars`, `runs`, `connections`, `parts` and `patterns` take `label`, `tags` and
`only_in` (§4.10). A label is free text and a tag a bare word, with no kind (*2.3*, the review's
last items: a copy keeps its tags and numbers its label, "top rail, front (2)", §6; call 141). Draft 2.1 adds two top-level keys, in schema order: `runs` after `bars` (§4.3)
and `price_bands` after `costs` (§4.11).

### 4.3 Points and stations

A **point** appears wherever a position is needed (a node, a bar end, a plane):

| Form | Meaning |
|---|---|
| `"n4"` | a node: a named point that several entities share |
| `[x, y, z]` | an inline point; numbers or expressions. A bar end with no node |
| `{ "on": <station> }` | a point on a bar (below); it follows the bar |
| `{ "pivot": "c4" }` | the pivot point of a `pivot` connection (§4.5) |
| `{ "len_mm": 300, "dir": "+x" }` | end `b` only: a free end at a length along a world axis or a vector, from end `a`'s design point. With `"from": "a.cut"` (*2.1*), from the point where end `a`'s plane crosses the design line, so a square-ended bar's cut is `len_mm` (G21). Nothing may depend on such an end's design point (no node, no station measured from `b`); it is an end provider (§4.5) |

A **station** is `{ "bar", "at_mm", "from", "face" | "groove", "off_mm" }`:

- `bar` may name a run (below).
- `at_mm` from the bar's design point `a` (default) or `b`. Points that other bars depend on may
  only use design points, so geometry never depends on a cut (no cycles). Parts, which nothing
  depends on, may also measure from a cut end: `"from": "a.cut"` (§4.7). The only other places a
  cut feeds geometry are a free end counted from the cut (above) and the end providers of §4.5,
  which are bounded so that stage 3 never iterates.
- `face` (`+x`, `-x`, `+y`, `-y`, section-local) moves the point to the centre line of that face
  of the placed section; `groove` (`+y.1`, `+y.2`, numbered by increasing section coordinate) to
  the groove's centre line; `off_mm` [u, v] then moves it across the face and along its normal.
- **The signs of `off_mm`** (*2.1*): u runs along local +x on the `±y` faces and along local +y
  on the `±x` faces; v runs along the face's outward normal. A groove takes its face's u and v.
  `stations.across_mm` (§4.5) uses the same u. A station with no face or groove is on the design
  line, and its `off_mm` is [local x, local y] (*2.3*).

**Runs** (*2.1*). `"runs": { "r1": ["b6", "b7", "b8"] }` names collinear bars joined end to end by
`splice` connections, listed in order and all pointing the same way (each `a → b` along the run),
so a face name means the same on every piece. A station on a run measures `at_mm` from the first
bar's design point `a` (or, with `"from": "b"`, from the last bar's design point `b`) and resolves
onto the piece whose design segment holds it; its face, groove and offset are that piece's. A
station on a joint, within `tol.len`, is an error: name the piece instead. A pattern's `along`, a
`rail_holes` selection and a `face` connection's layer may also name a run (§4.5, §4.7). A run
whose bars are not spliced in order, or point different ways, is an error.

Points resolve in dependency order. A cycle is an error on every entity in it.

### 4.4 Bars and their frames (review M3)

A bar is `{ "item", "opt", "a", "b", "anchor", "off_mm", "roll_deg", "up", "ends", "ops" }`.
`item` is any `bar` item (§3.4); `opt` picks its options.

**Frame.** With design points A and B (`B − A` shorter than `tol.len` is an error):

1. `t = (B − A) / |B − A|` is local z.
2. `u` = the bar's `up` if given (an error if parallel to `t` within `tol.ang`); otherwise world
   +Z, or world +Y when the bar is vertical (horizontal run below `tol.vert` of its length).
3. Local y = `u` with its `t` component removed, normalised. Local x = y × t.
4. `roll_deg` turns x and y about t, right-handed: counter-clockwise seen from B looking toward A.
   Roll is reduced modulo 360; at multiples of 90° (within `tol.snap`) its sine and cosine come
   from a table, so a rolled 40x80 has corners at exactly ±20 and ±40.

| Bar | Local x | Local y | Note |
|---|---|---|---|
| along +X | +Y | +Z | |
| along −X | −Y | +Z | reversing a bar mirrors local x |
| along +Y | −X | +Z | |
| vertical, upward | +X | +Y | |
| vertical, downward | −X | +Y | |
| top node at x = `0.1 + 0.2 − 0.3` (5.6e-17 mm) | +X | +Y | vertical within `tol.vert`: no flip (review M3's case) |
| 900 mm, leaning 0.01 mm toward +Y | −X | −Y | not vertical; warns "near-vertical bar without `up`" (`tol.near_vert`) |

**Anchor and offset.** `anchor` names a point of the section in section terms: `c` (bounding-box
centre), a face midpoint (`+x`, `-x`, `+y`, `-y`), a corner (`+x+y`, `-x-y`, …), or a section
datum (`mount`, `heel`). That point sits on the design line; then `off_mm` [dx, dy] moves the
section along its own x and y. Section point `s` lands at `P(w) + (s − anchor + off)` in the
local x, y frame. Anchors, faces and roll follow `a → b`: they are section-local, so "top" never
depends on how a bar was drawn. `reverseBar` swaps the ends and rewrites anchor, offset and roll
so the body stays where it was.

**Equivalent rolls** (*2.1*). On a section symmetric about both axes, rolls 180° apart (and 90°
apart on a square one) place the same body but name its faces differently, and anchors, stations
and `ops` use those names. So canonical form never normalises a roll: changing it is an edit that
rewrites those references, as `reverseBar` does. Writers (the draw tool, importers, converters)
use the smallest roll in [0°, 360°) that places the body with the faces they mean. Two documents
that differ only this way derive the same outputs.

**Machining** a person adds goes in `ops`
(`{ "op": "hole", "face": "+y", "at_mm": 20, "from": "a.cut", "d_mm": 7 }`); connections, rails
and connectors generate more (§5.1). A hole goes through the whole section along the face's normal
unless it gives `depth_mm`, and takes §4.8's hole fields: `d_mm` or `thread`, `csk`, `cbore`
(*2.1*). *2.3* (review M3; [rm](ux/review-fixes-machining-decisions.md) 3–7; calls 126, 127):
**`at_mm` counts from an end's cut** with `"from": "a.cut"` or `"b.cut"`: from that end's long
point, where the cut list measures (§5.3) and the shop does, so "20 from end a's cut" is printed
20. Without `from`, or with `"a"` or `"b"`, it counts from a design point, as a station does
(§4.3), so documents written before keep their holes where they were; the app, the guide and the
skill write the cut. Derive places a cut-counted hole once, from the end's long point, and every
output reads it there. `reverseBar` turns `a.cut` into `b.cut`; `splitBar` counts a hole on the
piece it lands on, from the same kind of reference. A hole whose circle reaches past a cut is a
`machining` error (§5.5).

**Placed after assembly** (*2.3*, after the decided frame's ninth run; gap F11). A bar fitted once
the frame's joints are made (a brace or a guard rail added last, a wall modelled as a bar) takes
`"after_assembly": true`. Its body does not stand in front of a cross hole's mouth when a joint
made before it is tightened, only afterwards, and its own joints are made after assembly, with
every member there (§3.4). Nothing else reads it.

**Context** (*2.3*, gap X11; G51; calls 80–84). What the build stands in or against but is not
part of it (a wall, the floor, a bench the frame is fixed to, a clearance envelope) is modelled
as any member and marked `"context": true`, on a bar, a placed part (§4.7) or a butt's through
body (§4.5); `true` only, and an unplaced line takes none. Derive treats it as any member: it is
placed, its ends resolve, butts bear on it, it covers a cross hole's mouth (§3.4) and may arrive
after assembly, face connections touch it, and the accessors read it. What it changes is what the
build is: a context member is **not cut, counted, bought or weighed**, and not in `bbox()`
(§4.9, §5.3–§5.5). The BOM lists it apart; the view draws it translucent in its own tone (§8);
the GLB keeps it, flagged (§9). A context bar's own machining, and what a built connection makes
in it, is made in place (§5.4). It is a fact about the occurrence, as CAD tools mark reference
geometry, because one item is built in one place and context in another (an existing frame
extended with new bars of its profile); a placeholder (§4.8) is a part still to choose and buy,
which context is not.

### 4.5 Ends and connections (review B1, D14)

**The rule.** Every bar end resolves to **exactly one end plane** (a point and an outward normal)
from **exactly one provider**:

| Provider | Plane |
|---|---|
| a connection that claims the end (`butt`, `miter`, `splice`, `pivot`) | per type, below |
| `ends.<a\|b>.plane`: `{ "point": <point>, "normal": [x, y, z] }`, or `"normal": "<bar>"` (*2.2*) | as given; with a bar, square to that bar's axis: a shoe mitred square to a strut (G27) |
| `ends.<a\|b>.plane`: `{ "face": { "bar": "b2", "face": "+x" } }` (*2.1*) | the unbounded plane of that face of `b2`'s placed bounding box: an end stopped by, or aligned with, a face its centre line misses (G19) |
| `ends.<a\|b>.plane`: `{ "of": "b2.a" }` (*2.1*) | the plane of `b2.a`'s end face (below): a flush end (G18) |
| neither (the default) | through the design point, square to the axis |

For `face` and `of`, the end's outward normal is the plane's normal signed to point away from the
bar; a plane parallel to the axis within `tol.ang` is an error. Two providers on one end are an
error naming both. The end then falls back to the default, so the bar still draws.

Two **modifiers** apply after the provider, with any of them:

- `cut`: `angle` (cut on the plane) or `square` (cut square at the plane's nearest point, so no
  part of the bar crosses it). Required when the plane is not square to the axis within
  `tol.ang`; an undeclared angled end is an error, and the end falls back to the default.
- `extend_mm`: moves the end along the axis; positive is outward (longer).

An end's **end face** is the plane the bar is finally cut on: the provider's plane after both
modifiers (a `square` cut makes it square to the axis), with the end's outward normal.

**What planes are built from.** A bar's **infinite prism** is its placed section's bounding box
swept along the bar's axis line, **unbounded in both directions**. It has side faces only, with no
end caps, so a point at the very end of a design line is still inside it. A bar's **centre line**
is the axis through its placed bounding box's centre, not its design line: an eccentrically
anchored bar's centre line is offset from the design line (G3). It is the **bounding box**, not
the outline: an RHS's corner radius or a T-slot's groove never moves a cut. (Contact between a
`face` connection's layers reads the outline's inner faces as well: *2.3*, below.)

**Placement and end providers** (*2.1*). Most planes depend only on placements, never on another
bar's cut. A bar bearing on another bar's end, or flush with it, needs one bounded exception:

- **Placement providers** depend only on placed sections and points: the default,
  `ends.<x>.plane` as `point` and `normal` or as `face`, a `butt` through a bar's side faces or
  through a body, `miter`, `splice`, `pivot`, and a through bar's own end (`cover`, `node`). A
  `normal` that names a bar reads only that bar's axis, which its design points fix (§4.3), so
  it stays a placement provider (*2.2*).
- **End providers** read an end face: a `butt` whose `through` names an end, `ends.<x>.plane` as
  `of`, and a free end counted from the cut (§4.3), which reads its own end `a`.

Stage 3 resolves every placement provider, with its modifiers, first; then every end provider,
from those results. That is two sweeps and still no iteration. An end provider that reads an end
resolved by another end provider (a chain) is an error naming both, and its end falls back to the
default (G20).

| Type | Takes | End planes | Valid when (otherwise an error) |
|---|---|---|---|
| `butt` | `through`: a bar; a bar's end, `"b7.b"` (*2.1*); or `{ "body": <item>, "at": <point or pose> }`; `ends`: the butting ends; `connector`, `qty`, `spacer_mm`; `held_by` (*2.3*, below); `stack` (*2.3*, below); `hole_faces` (*2.3*, below; also on a `miter`, `splice` and `pivot`); `connector_sides` (*2.3*, below) | each butting end: the first face of the through prism that the butting bar's centre line crosses, travelling from the bar's other end toward this one. Through an end: that end's end face, its normal reversed (G17). Then moved by `spacer_mm` (from the connector, or given) along the through face's outward normal, toward the butting bar: a spacer is a layer of that thickness between the faces (*2.1*). With a `stack`, by its bars' depth instead, and the end bears on the last of them (*2.3*). A butt needs no node: the plane follows the through bar | the centre line crosses a face, not within `tol.len` of an edge. Through an end: it crosses the end face inside that bar's infinite prism, not within `tol.len` of a side face, and that end's provider is a placement provider |
| ↳ the through bar's own end | `through_end`: `cover` (default), `node`, `none`; claimed automatically when a through end's design point coincides with a butting end's (a corner), or named: `{ "end": "b", "mode": "cover" }`. Not with an end as `through` | `cover`: the farthest face, along the through bar's axis, of the butting bars' prisms that its centre line crosses (flush outer corner). `node`: square at its design point | `cover` that crosses no prism falls back to `node` with a warning |
| `miter` | two ends | both on the bisector plane through the crossing point of the two centre lines; a miter is itself the declaration of `cut: "angle"` on both (*2.3*) | the centre lines cross within `tol.len`; same section, and the two placed sections mirror each other across the plane within `tol.len` |
| `splice` | two ends, end to end; `connector` (a stud in tapped cores, or union plates), `gap_mm` (default 0) | square planes at the shared design point, `gap_mm` apart | collinear within `tol.ang` and `tol.len`; same item and placement |
| `pivot` | `base`: a station on a face; `axis`: `along` or `across` the base bar; `connector` (with `pivot`); `ends`: the bars it carries | pivot point P = base point + `pivot.height_mm` along the face normal. Each carried end is cut square at `pivot.end_mm` from P. **Static**: the angle follows from the geometry; nothing moves (motion is v3) | each carried end's design point is `{ "pivot": <this connection> }`; the angle is inside `pivot.range_deg` (a check) |
| `face` | `bars`: two or more layers, ordered head to nut: bars, runs, or parts holding a plate (*2.1*); `gaps_mm` (one per adjacent pair, default 0); `faces` (optional: the facing pairs are found); `fastening`: `none` (resting), `bolt` (through every layer), `tnut`, `screw` (tapped into the last layer), `blind` (set from one side, gripping in the last layer's bore or behind it; *2.3*); `fastener`; `stack`; `stations`; `tap_depth_mm` | **none**: a face connection never changes a cut | each adjacent pair has faces (bounding or inner, below; *2.3*) that are antiparallel within `tol.ang` and coplanar within `tol.len`, or apart by that pair's `gaps_mm`, and that overlap |

`tee` and `cube` from draft 1 are both `butt` (review n5): a tee is a butt onto a span, a cube a
butt into a body. A **lap** is a `face` connection. A bar **resting on** another is a `face` with
`fastening: none`, placed by a station on the lower bar's face (§4.3) with the upper bar anchored
on its `-y` face. Face connections check contact; they do not move bars, since v1 has no
constraint solver.

**A butt's connector** (*2.3*). A butt counts its `connector` once per butting end, times `qty`;
`defaults.butt` supplies it when the connection names none, and may give `overhang_mm`, the
overhang a butt whose connector gives none allows (below). Its fastener sets, sleeves and
`requires` machining are generated with it, and it must fit the joined bars by role (§3.4).
*2.3* (bc): derive also works out where its corner brackets and pins stand, but only to draw them
(below). **v1 limits**: its machining still reads its mount's frame in the butting bar's section,
not turned to suit the end or the side the connector is drawn on (§3.4, positions; *2.3*), and a
mount sleeve has no position along the joint's axis: it is cut to its length, drills no wall and is
not drawn (v1.1 or later, with a rule that places it). *2.3*: a connector a recipe holds in a
mount's fastener set is placed in the joint's plane, at each of the mount's holes, for its machining
and its head (§3.4, after the round-3 acceptance).

**Where a butt's connectors stand** (*2.3*, bc; calls 159–161, 163, 164 and 168; G52–G57). This is
**for drawing only**: no count, cut, order, machining, head seat or check uses it. Each connector
with a body that a butt counts has one record: its own, `qty` at each butting end, and each one its
fastener sets hold, per hole and unit. A joint recipe has none, though connectors in its sets do.
The sets' screws, nuts, washers, T-nuts and sleeves have none either and aren't drawn, and neither
is a through body (below). Plates and other connectors that are neither a corner bracket nor a pin
have a record but no pose. **v1 limit:** only butts have records. Connectors on miters, splices,
pivots and face connections have none and aren't placed. A face connection's fasteners are still
drawn (§8). [The plan](notes/butt-connectors-3d-plan.md), §2, has the whole rule, and
[the note](notes/butt-connectors-3d.md) says how it was checked.

A record is `placed` or `assumed`, with a pose, or `unplaced`, with none. A pose doesn't mean that
the connector can be drawn (§3.4). An unplaced record gives the first reason that applies, in this
order, with `turned`, `no-side` and `clash` for corner brackets and `counted` and `no-seat` for
pins:

| Reason | When |
|---|---|
| `no-rule` | the item is neither a corner bracket nor a pin, or is both; or it is a corner bracket in a fastener set |
| `unresolved` | the end has no face to bear on |
| `body`, `end-face` | the butt is through a body, or through a bar's end: neither has grooves |
| `fit` | the butt's own corner bracket doesn't fit the system of the through bar or of this butting bar, whatever else holds them; or derive says that a joined bar isn't held |
| `lifted` | a corner bracket with a spacer or a stack between the faces: nothing says which of them it bears on |
| `angled` | the butting bar's axis isn't along the through face's normal, within `tol.ang`, whatever its end cut |
| `turned` | no side of the butting bar faces along the through bar |
| `no-side`, `clash` | no place is left for the bracket, or its saved side conflicts with another (below) |
| `counted` | more than one pin in one place, of one item or several |
| `no-seat` | derive seated no head for the pin, for the reason Problems gives |

*2.3* A record's words, which the app shows as its reason, name no item field: `no-rule` says "a
head diameter" for `dims.dk_mm` or `dims.dw_mm`, "a box" for `bbox_mm`, and "its first mount" for
`mounts[0]` (call 177).

**A corner bracket** has exactly two mounts, one facing (0, 0, −1) and one facing (−1, 0, 0), each
with at least one hole and every hole on its plane, and a `bbox_mm` with room in it. Its places are
worked out for each side of the butting bar whose normal runs along the through bar, in the order
`+y`, `-y`, `+x`, `-x`:

- **The pose.** z is the through face's outward normal, x is the side's and y = z × x, so a bracket
  is turned to suit its joint but never reflected. Both mount planes lie on their faces.
- **Across.** Every base hole must be on a groove line of the through face, and every standing hole
  on a groove line of the side, within `tol.len`. Both are read beside the joint. A bracket is never
  centred by guess. `across_mm` is how far its origin is from the middle of the side's box face,
  along the station's u (§4.3). A side's places are in order of `across_mm`.
- **On the bars.** Every hole's whole disc must be on its bar, measured on the face it lies in up to
  the bar's end planes, and not where the cuts cross the design line.
- **Clear of members.** Members are the other bars, and the placed parts with a box. Context and
  `after_assembly` ones count. A member that goes more than `tol.len` into either of the two
  **pads** (the 0.1 mm of the bracket's box next to each mount plane) takes the place. One that
  goes only into the rest of the box doesn't. Its id is listed in `reaches`, but that isn't proof of
  a collision, because the box includes the bracket's empty corner. To find the bars nearby, each
  one's world box is made from its closed outline, which can go past the box its section declares.
  That world box may be bigger than the bar's body. It's smaller only by rounding, far less than
  `tol.len`. Whether the body really goes into a pad or the box is then checked on the body itself.
  If the outline has fewer than three points, or a value that isn't finite, the world box is made
  from the declared box.

A side with no place gives the first step that fails, such as `+x: no groove lines up`.

**A pin** (§3.4) stands where derive already seated its head: under the lips, or on the far face.
Its pose starts at the middle of the head's bearing face, with z toward the butting bar. x is the
outward normal of the butting bar's face that its cross hole goes in from, or that bar's section +x
when it has none. `neck_mm` is the length of neck from that point to the through bar's near face.
The rest of the neck isn't known.

**Which places are certain** (call 161). A **group** is one connection's own brackets at one butting
end. Two places **meet** when a pad of one goes more than `tol.len` into a pad of the other.

- **Choices.** Saved sides (below) that meet each other are **conflicting**: none of their brackets
  is drawn, each uses up one of its group's brackets, and no guess stands at a place that meets one.
  Each other valid saved side is a fact, and removes the free places it meets.
- **Forced places.** A group is forced when it has free places, no more than the brackets it still
  needs, and no two places among those and its own conflicting choices meet. Each round makes all
  forced groups' free places new together. A new place **clashes** if it meets another group's new,
  held, clashed or conflicting place. If it doesn't, it's **held** when its box reaches a member,
  and **fit** otherwise. Only facts and fit places remove others, so a guess can't make another
  place look certain, whatever the ids or the order of the document.
- **Contradictory sets.** Groups whose places meet, directly or through other groups, are one
  linked set. A full pass first lets held places remove others too, but only to find contradictory
  sets. A set is contradictory when it has a conflicting choice or a clash, or when a group that
  lost a place in this pass has room for fewer brackets than it had with only the facts' places
  removed. The results then start again, and a contradictory set keeps only its first round. The
  rule doesn't try every arrangement, so it can miss a set that can't all fit. The aim is that, in a
  set that can all fit, every `fit` place is in every full arrangement. Generated layouts with no
  conflicting choice test this, but don't prove it.
- **Guesses.** Each group then picks from its free places that don't meet a drawn place or a
  conflicting choice. Groups go by connection id, then in the order of the butt's `ends`. A pick
  prefers places whose boxes reach no member, as long as that doesn't mean fewer brackets.

| Status | When |
|---|---|
| `placed` | by `chosen` (a saved side), `fit`, or `seat` (a pin) |
| `assumed` | why: `clearance` (held); `conflict` (a pick in a contradictory set whose group had no more free places clear of conflicting choices than brackets it still needed, none of which meet); or `sides` (any other pick, where the rule proves no more) |
| `unplaced` | a bracket is `clash` when its saved side conflicts; when its place clashed, or one of its group's did; or when it could have stood but for another group's guess or conflicting choice. Any other missing bracket is `no-side` |

`no-side` therefore means that none of the missing brackets can stand while this end's saved sides
stay as they are. It takes into account this end's certain brackets, the other groups' `fit` places,
and the valid saved sides of every group, except other groups' conflicting ones. **It doesn't say
what another choice at this end would allow.** A bracket's `choices`, given when it is assumed or
chosen, are its group's places that meet no other group's valid saved side or `fit` place. Each can
be saved as that end's **only** side, and its bracket is then `placed` by `chosen`. With `qty` above
1, two of them can meet, so they can't always be saved together, and a choice can still reach a
member or meet another group's guess. A choice
says `several` when its side has other places, even ones another connector blocks, so a saved side
needs its `across_mm`; `several` is never saved. *2.3* A choice lists in `reaches` the members its
box goes into there, as a record standing there lists them, but never another bracket: which
brackets stand near it depends on what is chosen (call 170). Any two drawn **brackets** whose boxes
go into each other, when their pads don't, list each other in `reaches`, which changes no status.

**A bracket's side, chosen** (*2.3*, bc; call 162). A butt, and no other connection, may say which
sides its own brackets stand on, per end: `"connector_sides": { "b2.a": ["-x"] }`, or
`[{ "face": "+x", "across_mm": 20 }]`. The canonical form is the face alone when it has one place,
and the object when it has more. The app saves a side it sets that way, but `fmt` changes neither
form, since only derive knows how many places a face has. Each entry is for one bracket, and the
rule above places any others, so with no entries it places them all. A valid one's bracket is
`placed` by `chosen`, unless it conflicts (above). It can still list `reaches`, because the person
chose its pose and not its clearance. If a butt lists an end twice, only the first group uses the
sides saved for it. Edits keep a saved side on the same physical side of its bar (§6), which they
don't do for `hole_faces`.

An entry that can't be used isn't, and the rule chooses as if it weren't there. **Conflicting sides
are the exception:** none of their brackets is drawn, but each still uses up one of its end's
brackets and keeps its place from any guess (above). On the template, either is a `connection`
error, **unless an error on the butt already explains it**. A pattern's copies report none (a known
limit, below). Each error is at what it's about:

- **`connector_sides`**, the whole field: the butt has no connector, or one that takes no side.
  Derive then doesn't also report ends that aren't the butt's. If the item can't be found, derive's
  own error is enough. This error has no `refs`. An empty field (`{}`) names no side, so it's the
  same as no field, and gives no error.
- **`connector_sides/<end>`**: the end isn't one of the butt's, its brackets take no side there, or
  the end has no face to bear on. A wrong end's error lists that end's own bar.
- **`connector_sides/<end>/<index>`**: the face's normal isn't along the through bar; the face has
  no place, with the step that failed; `across_mm` matches no place within `tol.len`; a face saved
  alone has several places, which are listed; the entry repeats another; there are more entries
  than `qty`, of which only the first `qty` are read; or its place meets another chosen place. The
  index counts from 0 in the saved list, unused entries included. Errors about one of the butt's
  ends, or an entry there, list that end's bar first.

Where derive says on the butt that a joined bar isn't held, that explains an end whose reason is
`fit`. When an end has no face to bear on, these errors on the butt already explain it:

- any error under `through/`, except `through/at/rot_deg`;
- an `expr` error on `spacer_mm`;
- a `butt-miss` whose `refs` include that end;
- a `ref` error whose `refs` include the end's bar, the through bar or a stack bar;
- a `connection` error on `stack`, if it has no `refs`. If it has some, it counts only when the end
  has no separate cause: its bar derived, and the end has no `two-providers`, `angled-end` or
  `plane` error.

**A known limit** (**read** from the code, not run): nothing reports an error in a saved side that
only a copy has. A copy's surroundings can differ from its template's, so a side that works on the
template can fail on a copy alone. If the entry is wrong there, it isn't used. The rule chooses as
if it weren't there, so the bracket may stand on another side, even `placed` by `fit`, or be left
out. If it's `placed` and has a drawing, it's in the GLB (§9). If the entry conflicts there, its
bracket isn't drawn and its record is `clash`. The copy doesn't report it, though another saved side
that it meets can still report its own error, unless that one is on a copy too. Because connectors
are for display only, none of this changes a count, cut, order or any machining.

**A cross hole's face, named on the connection** (*2.3*, after the decided frame's ninth run; gap
F12, G50; call 64). A connection with butting ends (`butt`, `miter`, `splice`, `pivot`) may name
the face each hole in a butting bar's side goes in from, per end: `"hole_faces": { "b2.a": "+x" }`
for every such hole at that end, or `{ "b2.a": [{ "at_mm": [20, 20], "face": "+x" }] }` for the
hole at each position, read in the butting bar's section from its box centre as the connector's
positions are (a hole with no position stands at [0, 0]). It comes before the mount's hole's and
the requirement's `face` (§3.4), so faces that differ end to end need neither a recipe per pair of
faces nor a butt per group of ends. It is judged as a named face is: from a face the hole does not
reach its position from, no hole and a `connection` error; covered, X9's error, or F11's warning.
An entry for an end that is not the connection's, for an end where its connector drills no hole in
the bar's side, at a position no such hole stands at, or on a connection with no connector, is a
`connection` error, and is not used; derive reports it rather than the schema refusing the
connection, which would drop the joint and move cut lengths. Its keys are bar ends: an edit that
renames an end (`reverseBar`, `splitBar`, `mirror`, `array`, `explodePattern`) renames its entry,
and a cascade or a variant that drops the end drops it. Its faces and positions stay as written:
they are read in the butting bar's section, as the connector's are, which no edit turns (the v1
limit above), and derive judges them again. `setConnection` sets it (§6).

**A through-fastener for two ends** (*2.3*; gap A9, G33). One stud through a bar, in one sleeve,
into a bush in a butting bar on each side is two butts, a connector each: the holder, whose
connector passes a **through-fastener** (a sleeve in the bore, or a `through-hole` it requires
through the bar with no depth), and a butt that names it in `held_by`. The holder butts through the
side of the same bar and is held by nothing itself. Each held end is **coaxial** with one of the
holder's ends (centre lines parallel within `tol.ang`, within `tol.len` of each other) and bears on
the bar from the far side; each holder end holds one end; the held butt's own connector passes
nothing through the bar. The held butt's through bar is then held (§3.4), and each butt still counts
its own connector per end, so the stud, the sleeve (`bore` long) and the hole through both walls
come once, with the holder, and each end brings its bush and tap. Anything else (not a butt, a
chain, another bar, ends not coaxial or on one side, a holder end holding twice, the held butt's own
through-fastener) is a `connection` error on the held butt, which then holds its through bar in no
way of its own. `held_by` is a whole reference (§6). Derive does not size the shared stud: it counts
the catalog's, and the stud's length check is v1.1 with the others (call 25); the span it crosses is
the distance between the two butting end faces. One butt with two coaxial ends and a stud end on
each is what it says: two studs and two sleeves, and the hole through the bar made twice, a
`machining` error (§5.5).

**A butt's stack** (*2.3*, after the alternative frame's acceptance; gap X2, G41). An end plate
or a packer between the face a butt bears on and the butting end is a bar of the butt's `stack`,
listed from that face out: `"stack": ["b3"]`. Stage 3 lays each out where the butting bar's centre
line crosses it: its two faces square to the face's normal (within `tol.ang`), the first lying on
the face and each on the one before (within `tol.len`). The end then bears on the last one's far
face, so the stack's depth lifts the end plane as a spacer would, and the end's seat is measured on
that face. A stack is the spacer: one with `spacer_mm`, or with a connector that has its own, is a
`connection` error, since nothing says which lies nearer the face (*2.3*, bc). Stage
4 drills each stack bar, through, where the axis of each hole the connector makes in the through
bar crosses it (a `through-hole`'s diameter, or its thread's ISO 273 medium clearance, as for an
end tap's screw), square to its face: an axis off square, or one that meets the bar off its face
or past its cut ends, is a `connection` error naming it. An access hole or a counterbore in the
through bar under a stack is a `connection` error in v1. A stack bar is held only by the screw
that clamps it (§3.4, the fourth way, read of the through bar's hole), and a hollow one not at
all: else a `fit` error naming it. A stack holds bars only; a part as a layer (it is placed in
stage 4, after the cuts it would set) is call 45. `stack` entries are whole references (§6).

**A butt through a body** (*2.1*): the body is any item with a bounding box (a connector, a
placeholder, a generic or a plate), at a point or at a pose `{ "pos", "rot_deg" }` as parts take
(§4.7). Its box's faces act as the through prism's (G5). The body is counted with the
connection; it is not also a part. **v1 limit** (*2.3*, a correction found with gap X11: this said
"drawn and counted"): the body is **not drawn**, nor in the GLB or `bbox()`, since `src/mesh/`
places bars, parts and fasteners and a through body is none of them (**verified** on G28: its
`derive --json` holds no part for the motor's body). A project placeholder serves (*2.3*; gap G-B): its `bbox_mm`
is read as a catalog cube's, from its `mount` datum when it has one, so bars bearing on a motor
not yet chosen follow its box (G28). An item with no box is an `item` error, and the ends stay at
their design points. *2.3* (gap X11): `{ "body", "at", "context": true }` marks the body context
(§4.4): it is still the through prism, and not counted (the BOM lists it apart).

**A context connection** (*2.3*, gap X11; G51; call 82). A connection whose every member is context
(§4.4) is the context's own joint, already made: a butt's through bar, the bar whose end it names
or its body, its butting ends' bars and its stack; a miter's or splice's two ends; a pivot's base
and ends; a face connection's layers, a run standing for all its bars. What it brings (connectors,
fastener sets, stacks, pieces cut from stock, recipes) is not counted and its machining is not
listed, and a butt of it naming no connector asks for none (§5.5). A connection with a built member
is the build's, whatever else it joins: the frame fixed to a wall buys its fixings, and what it
machines in a context bar is made in place (§5.4).

**Bearing on an end** (*2.1*). A strut that bears at an angle on a block's end face names that end
as `through` (G17). A connector's hole in the through bar is then an end hole, into that end face
along its fastener's axis (*2.3*; §3.4, G31, G35). A **shoe mitred square to a strut** (*2.2*) is cut on
`ends.<x>.plane: { "point": <point>, "normal": "<strut>" }` with `cut: "angle"`, and the strut's
end butts through the shoe's end, with an end plate as `spacer_mm`: the shoe's cut follows the
strut's angle and the strut's length follows the shoe (G27). The reverse, the shoe's end
butting through the strut's end, suits a strut whose length is the input. A flat bar whose ends
are flush with a beam's cut ends takes `ends.<x>.plane: { "of": … }` (G18), so it follows when
the beam's cut changes.

**An end face on its face** (*2.3*, after acceptance run 4; G36). A butt places each butting end
on the first face its centre line meets, and checks that line; the end face must then sit on that
face. On the trimmed bars, the butting **end face** is its section's outline with its grooves
closed (A3), on its end's plane; the **face** it bears on is a side of the through bar's box,
whole across (a grooved side is its bounding plane, A3) and trimmed by its end faces, or the
through bar's end face, its outline with its grooves closed, or a side of a through body's box.
Both are seen along the face's normal.

- The **overhang** is how far the end face reaches past the face: the greatest distance of one of
  its vertices from the face's outline, with the area of it past the face. Past the connector's
  `overhang_mm`, else the project's `defaults.butt.overhang_mm`, else 0, by more than `tol.len`, a
  `connection` warning naming how far, how much and the limit. A spacer is taken to be no larger
  than the face; an end plate that is says so with its `overhang_mm`.
- The **overlap** is how far the butting bar's body (its outline, grooves closed, between its end
  faces) goes into the receiving body (the through bar's box between its end faces, or the body's
  box) beyond the face's plane: a linear programme over the convex pieces of both. More than
  `tol.len`, a `connection` error. Only the joined pair is checked: two members that cross
  elsewhere are a clash check v1 does not make.

`derive --json` gives every seat under `butts`, per connection and butting end: the face, the end
face's area, the overhang and its area, and the overlap.

**The faces of a layer** (*2.3*; gap A3). A bar's faces are its four **bounding faces**, the sides
of its placed bounding box, which §4.3 names, and its **inner faces**: the straight runs of its
section's outline (the outer ring) that lie off the outline's own sides, such as an angle's
inside leg faces or a channel's inner flange and web faces. On a side where the section declares a
groove, the outline's excursions from that side and back (the grooves, any marks rolled into it)
are part of that face, so a T-slot's grooved face is its bounding plane; an excursion from an
ungrooved side (a channel's open side) stays open. "On a side" uses the outline's own extremes,
within `tol.len`, since an outline drawn on a stroke's centre line sits a little inside its
nominal box. Holes are not faces: a tube's bore and a T-slot's core are nothing a layer bears on.
A part's faces are its box's six. Contact is tried on the bounding faces first, in a fixed order,
then on pairs with an inner face, so every pair that met before 2.3 meets on the same faces. Draft
2.2 never said which faces; the build had read only the box's sides, so a block on an angle's
inner leg could not be a layer, and a bolt through the leg's outer face ran through the angle's
whole box (G29). `faces` names bounding faces only; derive reports an inner face by the side it
faces and its plane's section coordinate (`+x@-31.75`), or an oblique one by its normal.

**A multi-layer joint** (*2.1*) is one `face` connection. A bolt through strap, packer, beam,
packer, strap lists all five in `bars`, so a packer cut to length is both a bar on the cut list and
a layer. One fastener per station passes every layer, and each adjacent pair is checked for
contact, or for its declared gap (G25).

**Stations of a face connection** are on the first layer: `at_mm`; a `rail_holes` selection
(§4.7), each selected hole's position projected onto the first layer's design line, which must be
parallel to the rail within `tol.ang`; or a pattern (§4.7). `across_mm: [u…]` (*2.1*) adds
offsets across the first layer's face, in §4.3's u, and puts one fastener at every pair of an
`at_mm` and an `across_mm`: `{ "at_mm": [100, 300], "across_mm": [-15, 15] }` is four fasteners.
When a layer is a run, each station's layer is the piece that holds it. A station sits on the
first layer's face toward the second (*2.3*). On an inner face it lies on the face's plane level
with the box's centre (the foot of the perpendicular from the box's centre line), and
`across_mm` moves it along §4.3's u as on the bounding faces parallel to it; it must lie on the
face, within `tol.len`. Level with the box, not the face's own middle, because the middle depends
on root and toe radii that are often estimated, and a leg's two faces then share one hole line.
A station that misses a layer is an error.

**Fasteners and stacks.** At each station sits one `fastener`: a catalog fastener, or a piece cut
from bar stock (*2.1*), `{ "bar": "std:DIN975-M10", "len_mm": <expr> }`. A cut piece goes on the
cut list and is nested in its item's stock like any bar (§5.3); it is drawn on the station's axis,
centred on the layers, and needs no bar of its own. `stack` lists the loose hardware from head to
nut (washers, nuts); for a rod, the head side is the first layer's. A stack entry may also be a
**sleeve** cut from bar stock and set in a hollow layer's bore (*2.1*):

```json
{ "item": "std:TUBE-18x2", "inside": "b4", "len_mm": "bore + sec(b4).t_mm + 2.5" }
```

It sits on the fastener's axis, from the inner face of the hollow layer's wall on the nut side.
In `len_mm`, `bore` is that layer's inside depth along the fastener's axis, after swaps, so this
sleeve crosses the bore and the head-side wall and stands 2.5 mm proud of it. A crush sleeve
**through both walls** says so (*2.3*, after the alternative frame's acceptance; gap X6, G45):
`"walls": "both"` puts its nut-side end at that wall's outer face instead, so
`"len_mm": "bore + 2 * sec(b4).t_mm"` passes both walls flush with their outer faces, and both
walls' holes clear it, by the rule below. The sleeve goes on
the cut list. `inside` must name one of the connection's hollow layers (`tube` or `rhs`). A
stack sleeve may add `clearance_mm` (*2.3*), an expression, for the holes it passes (below). A
connector's `mounts` may list sleeves the same way (§3.4). The stack's items count once per
station; a fastener and each sleeve cut from stock are pieces `<connection>.f<k>` and
`<connection>.s<n>`, numbered in station order (*2.3*).

**The fastener's walk** (*2.3*; gap A3). The fastener enters each layer by its contact face with
the layer before and leaves by its contact face with the layer after. The first layer's head side
and the last layer's nut side are the nearest face **across the layer's material** that faces out
along the axis and holds it: the far side of an angle's leg or a channel's flange, and, for a
box-like section, its opposite side. Every face the axis passes must hold it. So a bolt
through an angle's leg passes the leg, not the angle's box.

**Generated holes** (*2.1*, §5.1). A `bolt` gets a clearance hole (ISO 273, medium series) in
every layer it passes, both walls of a hollow one. A `screw` gets the same clearance in every
layer but the last (*2.3*), and a tapped hole of its thread in the last layer at each station:
through that layer (its near wall, if hollow), or to `tap_depth_mm`. A tap cuts its thread in the
face's wall (*2.3*, after the alternative frame's acceptance; gap X5, G44): any tapped hole in a
bounding face, this one, a connector's or one a person wrote, whose tap drill's circle (d − P)
lies more than half in a groove's opening is a `machining` error on the bar, naming the face, the
groove, the hole's offset from its centre line and how much of the circle lies in the opening.
A `tnut` drills nothing in
the last layer; its station must land on a groove of the facing face, and its T-nut must fit that
groove by `fits` or by groove type (*2.3*). Grooves lie on bounding faces only, so a `tnut` whose
last layer meets the stack at an inner face is a `fit` error. A rail layer is not drilled where
the station is one of its own holes (*2.3*). A solid layer's hole is listed from a bounding face
(§4.4 names four): the face the fastener enters by, else the face it leaves by, else a bounding
face parallel to either across open air (an I-beam's web); it takes `depth_mm` when more of the
section stands on its axis than the layer the fastener passes, as a channel's other flange does
(*2.3*, G29). A counterbore needs its own end's face; when none fits, a `face` error.

**A blind fastener** (*2.3*, after the alternative frame's acceptance; G39): an expansion bolt
or a blind rivet, set from one side, `fastening: "blind"`. Its hole is the one its maker states,
the item's `hole_mm` (a Hollo-Bolt's sleeve needs far more than ISO 273 gives its thread), drilled
in every layer it passes: both walls of a hollow layer before the last, and of a **hollow last
layer** (an RHS, a tube) its near wall alone, since it grips inside the bore; a solid last layer is
drilled through, the fastener gripping behind it. A fastener that states no hole, or one cut from
bar stock, is a `face` error, as is a sleeve in the last layer's bore. Its grip is the material it
passes (every layer whole, a hollow last layer's near wall only, plus the gaps); outside the
item's `grip_min_mm` to `grip_max_mm` (either may be given alone) by more than `tol.len`, a `fit` error naming the stations. Its head seats on the
first layer as any head does; it has no nut.

**A hole a sleeve passes** clears the sleeve (*2.3*; gap A7): ISO 273 medium for a shank of the
sleeve's outside diameter, the series the bolts of the joint take; between two of the table's
diameters, the next one up (17.2 → 20; *inferred*: the next row never clears less than the
standard does for the smaller shank); past its 150 mm, no default, and an error asks for
`clearance_mm`. With `clearance_mm` the hole is the outside diameter plus that; 0 restores the
line-to-line hole, and a negative one is an error. A layer the sleeve enters part way is
counterbored to the same diameter, as deep as it enters. Draft 2.1 drilled the outside diameter
exactly, a line-to-line fit no shop drills (G32). The default is call 31; a shop that drills its
own allowance (2 mm on 16, Ø18, where ISO 273 medium gives 17.5) writes `clearance_mm: 2`.

Derive reports the **grip** at each station: the depth of every layer along the fastener's axis,
between the faces of its walk (a hollow layer counts its whole outside depth), plus the declared
gaps. For a `tnut` the last layer counts only to the lip of the groove its T-nut enters; for a
`screw` the tapped last layer does not count; for a `blind` fastener a hollow last layer counts
its near wall (*2.3*). It also reports the fastener's **length through the
layers** (*2.3*), from the face its head bears on to the last layer's far face, which for a bolt
equals the grip and is where a length check would start. The stack is listed beside the grip.
Adding the washers and checking the fastener's length are v1.1 (review m15, call 25).

**Seats** (*2.3*, after acceptance run 4; G37). The head bears on the first layer's face of the
walk, and a bolt's nut on the last layer's. At the head bears the fastener's head, or, for a
fastener with none of its own there (a rod cut from stock, a hammer screw, whose head is in the
groove), the stack's first nut; at the nut, the stack's next nut. The stack's first washer goes
under the head and the next under the nut, its outside diameter replacing what it is under. Each
bears on the **annulus** from the hole (ISO 273 medium for the thread, or the washer's bore if
wider) out to its bearing diameter: the item's `dw_mm`, else a round head's `dk_mm` (ISO 4762),
else a hex head's or a nut's `s_mm` across flats (ISO 4017, ISO 4032); a washer's `d2_mm`. The
face's **material** is a bar's side less every opening in it: where the section's outline, read
0.1 mm below the face, is not there (a T-slot's groove between its lips), and each groove's
opening from its groove type; an inner face or a part's face is whole, and a face ends at the
bar's end faces. The fraction of the annulus on material is reported per station; below half,
a `fit` warning with the fraction; on none, a `fit` error (a head wholly over an opening or off the
face). The threshold is geometric (loads are v2). A part that gives no bearing diameter, of its
own or from the standard it cites (§3.3, *2.3*, F2a), is not checked: one info per item, naming its
connections. A **butt connector's screws** are seated too (*2.3*, after the alternative frame's
acceptance; gap F2b, G43): the chosen sets' first screw or bolt, one into each tap the connector
makes in a butting end. Where the connector drills a `through-hole` in the through bar at the tap's
place (call 40's pairing), the screw comes through the bar and its head, or the sets' first washer
under it, bears on the far face round that hole, checked as above: *2.3* round the hole F2 made,
where that hole's axis leaves the bar, and only where F2 made it; where F2 refuses the hole (a
screw off square to a side), no screw passes and no head is seated, F2's error standing alone
(after the round-3 acceptance; gap F7, G48; call 56). Where it drills none there,
the head sits under the lips of the near face's groove that lies under the joint, on the lips or
on a T-nut from the sets (drilled out, the head's seat): the shank must pass the opening, and the
lip, the T-nut's body (`k_mm`) and the head (`k_mm`) the groove's depth, with the head no wider
than the chamber where it reaches (its undercut, narrowed where it tapers), each else a `fit`
error; *2.3* a head whose `dims` give `rf_mm` is domed (ISO 7045's letter): its bearing diameter
up to a rim, and above it a spherical cap of that radius rising rf − √(rf² − R²) to `k_mm` at the
centre. Its room is the least, over its height, of the chamber's half-width less its own, found
exactly at the rim's top edge, the taper's start, the cap's tangent point to the taper and the apex;
a head with no `rf_mm` is a cylinder (after the round-3 acceptance; gap X8, G47; call 55). With no
T-nut, the head's seat on the lips is *2.3* the lips' underside: the section's material just above
the lip's depth (0.1 above), less its holes and the groove's opening, so a lip whose underside is a
hook bears out to the hook and the rest of the head is under the chamber (after the round-4
acceptance; gap F8, G49; call 60). Draft 2.3 read the face's material at the joint, as the opening
leaves it, which credits the head with the whole width of the face beside the opening: 54.41 % for
a 40x40 básico's quick connector head where its lips' underside gives 36.7 %. The judgement rests on
the bar's own groove (§3.5): where its section does not give a dimension it needs, the head is not
seated, one info per item naming its connections (F9). With neither a hole nor a groove, the screw has no way through the bar, a `fit`
error. The seats are reported with the butt's (`heads`), *2.3* with the room a head under the lips
leaves, to the groove's floor (`depth_room_mm`) and per side to the chamber's wall
(`side_room_mm`). A **connector's own head** is seated the same way (*2.3*, after the round-3
acceptance; gap X8, G47; call 54): a connector whose `dims` give a head diameter (`dk_mm` or
`dw_mm`), as a quick connector's pin, which sits in the butting bar's core with its head under the
through bar's lips, is seated at its place, the butt's own connector at the end's centre and one in
a recipe's fastener set at each hole of its mount (§3.4). Its shank is `d_mm`, its bearing annulus
runs from the shank out, and where it requires a `through-hole` at its place it comes through the
bar and bears on the far face instead. A headed connector counted by `qty` above one is a
`connection` error and its head is not seated: a butt's own ones would all stand at the end's
centre, and so in one place (*2.3*, bc); a recipe places them. **v1 limit**: a butt through a bar's end
is not seat-checked, since an end face's material is its section, which no seat reads yet (call
49).

**Reported per bar:** `cut_mm` (the long-point length: the longest of the box's four edges between
the end faces), `centre_mm` (along the bounding-box centre line), `short_mm` (the shortest edge),
with an angled end `span_mm` (*2.3*: the span, from one end's long point to the other's along the
axis, what is ordered and nested, §5.3), and per end the move from its design point, the angle
between the plane's normal and the axis, and for a compound cut its mitre and bevel components.
An end that moved further than the through prism's depth plus the spacer warns "end far from its
face", which catches a node left behind by an edit. The distance is the design point's from the
plane along the face's normal (*2.3*), since an angled brace moves a long way along its own axis
without being far from its face.

**Default connection.** When the draw tool closes on a point, `autoConnect` adds a `butt` with the
project's default connector. The through bar is the one that passes through the point; else the
one **the corner rule** prefers (*2.3*): `vertical`, a vertical, else the lowest id, the default;
`x` or `y`, the bar along that world axis, so a rectangle's long or short sides run through;
`first`, the lowest id. Where no bar runs along the axis asked, the default rule decides. The rule
is `autoConnect`'s `prefer`, else the project's `defaults.corner`, else `vertical`, so no document
or script changed meaning when it came (D-UX-9). A 1000 × 600 ground rectangle of 40 × 40,
drawn b1 to b4 around, is cut 1040 / 600 / 1000 / 560 by `vertical` or `first` (nothing is
vertical, so the lowest id runs through both its corners), 1040 / 560 / 1040 / 560 by `x`, and
960 / 640 / 960 / 640 by `y` ([s1](ux/s1-decisions.md) 19). Its end, if any, covers. Ends some
provider already claims are left alone, even where the claim fails (two providers, an angled end
not declared): joining one again would make another provider (*2.3*, E1.2). All of it can be
changed. In the draw tool it is a check box, on by default, and it does nothing where nothing
butts (*2.3*). A rail drawn onto a post's top butts into the post by `vertical`; with `x` or `y`
the rail runs over the post.

*2.3* (3D editing, E1.2; [e1](ux/e1-decisions.md) 1–6). **An end at a joined corner** (every other
end there claimed, so nothing is left to butt on it, as a brace drawn into a box frame's corner)
butts on **the corner's through bar**, the bar a butt claiming an end there runs through: a butt of
its own, with `through_end: "none"`, since the through bar's end there belongs to the corner's butt.
Put into the corner's butt instead, the brace's prism would set the post's covering end
(**measured**: "b3.a is cut at 36.87° by c3"). **An end the through bar cuts at an angle** declares
`cut: "angle"` in the same step, where it declares no cut of its own, so the joint `autoConnect`
makes is never an `angled-end` error; a square end declares nothing, so no box frame's document
changes. The `unconnected` problem offers "Join with the default butt" only where this same rule
accepts the join (§5.5).

*2.3* (review fixes, joins; [rj](ux/review-fixes-joins-decisions.md) 7; call 123). **An end that
lies on a bar**, its design point on the bar's bounding box or inside it (within `tol.len`) and
strictly between the bar's end faces, butts on that bar where a butt through it would bear on the
end: the end's centre line crosses one of the bar's faces clear of its edges, the crossing the
butt's own plane is built from. That bar runs through, after a bar passing the point and before
the corner rule; an end at a bar's end is a corner, decided as above. So a rail clicked from one
post's face to another's butts on both, and a bar lying along a face does not. The check calls
such an end open while nothing joins it (§5.5).

### 4.6 Golden cases (review B1)

Each row is a small document in `tests/fixtures/golden-ends/` with its expected outputs. M3a is
done when all pass to 0.01 mm (§12). 40x40 sections, centre anchors, square cuts and lengths in mm
unless stated. Values were worked by hand and re-computed with a script (verified 2026-11-26;
G17–G26 for draft 2.1 the same way, with G6 recomputed by the same script as a control; G27 for
draft 2.2 by `golden-ends/G27/by_hand.py`). G28–G34 (*2.3*) came with the build (M6 and the
gaps the acceptance's two runs found); each fixture's `by_hand.py` works every number with plain
arithmetic and imports nothing from AluKit, and the values below are copied from each fixture's
`expected.json`. No value of G1–G27 changed in the build, nor of G28–G32 after the second run
(*verified*: the golden tests). G35–G37 (*2.3*) came with the fourth run's gaps
([f2](notes/f2-joint-geometry.md)), with hand scripts as above, and no earlier value moved
(*verified*): G31's spacer case gains a `connection` error (its hole breaks out of the block's
side), and the overhang warning appears where the end faces really reach past their faces: G2,
G17 and its two cases, G27 with n1 at z = 100, G31's three cases and G35's. A row's expected
diagnostics are its errors; warnings are listed where they are the case. G38 (*2.3*) came with
gap X4 the same way, and no value of G1–G37 moved with it (*verified*: the golden tests, and a
scan of every fixture's spans, x4). G52–G57 (*2.3*) came with butt connectors in 3D (bc), and their
hand scripts use no AluKit code. Not everything in them is independent of the build:
[the note](notes/butt-connectors-3d.md) says what isn't. Their connectors are the test catalog's
(`test-bc`).

| # | Setup | Rule exercised | Expected |
|---|---|---|---|
| G1 | b1 (0,0,0)→(1000,0,0); b2 (1000,0,0)→(1000,600,0); `butt` through b1, ends [b2.a] | near face; through end covers | b1 1020.00, b2 580.00 |
| G2 | G1 with `through_end: "node"` | through end stops at the node | b1 1000.00, b2 580.00 |
| G3 | post (0,0,0)→(0,0,900) anchor `-x-y`; rail (0,0,900)→(1000,0,900) anchor `-x+y`; butt through the post | eccentric anchors: the face is 40 from the line, not 20 | post 900.00, rail 960.00 |
| G4 | 40x80 b1 (0,0,0)→(1200,0,0); b2 a = `{on: {bar: b1, at_mm: 500}}`, b = (500,600,0); roll of b1 0, then 90 | the placed section, not the item | b2 580.00, then 560.00 |
| G5 | three bars from (0,0,0) to (500,0,0), (0,500,0), (0,0,500); butt through `{body: 40 mm cube, at: (0,0,0)}` | a body as the through member | each 480.00 |
| G6 | brace a = `{on: {bar: b1, at_mm: 500}}` on b1 (0,0,0)→(1000,0,0), b = (1000,0,500); butt through b1, brace `cut: "angle"` | angled cut | long point 698.82, centre line 678.82, short point 658.82; 45.00° |
| G7 | G6 with no `cut` | an angled end must declare its cut | error on brace.a; drawn square at its design point |
| G8 | G6 with `cut: "square"` | square end touching at the nearest point | 658.82 |
| G9 | G1's bars with a `miter` | bisector plane; long points | b1 1020.00, b2 620.00; 45.00° each |
| G10 | `miter` of a 40x40 and a 40x80 | compatible sections | error |
| G11 | G1 plus a second butt claiming b2.a | one provider per end | error naming both; b2.a at its design point |
| G12 | a line (0,0,0)→(5000,0,0) split at 2500 by a `splice` | splice planes | 2500.00 + 2500.00; with `gap_mm: 2`, 2499.00 + 2499.00 |
| G13 | rail (0,0,H)→(1200,0,H), H = 900; post (640,0,0)→`{on: {bar: rail, at_mm: 640}}`; butt through the rail; then H = 1000 | a point on a span follows its bar | post 880.00, then 980.00 |
| G14 | post (0,0,0)→(0,0,2000); horizontal (0,0,0)→(2000,0,0); a brace between two `pivot`s: base 1 on the post's `+x` face at 1500, base 2 on the horizontal's `+y` face at 1000; pivot height 15, end distance 25 | cut square between pivots | 1704.27; with `extend_mm: -2` at both ends, 1700.27 |
| G15 | a butting bar whose centre line misses the through bar | validation | error |
| G16 | RHS 100x50 (outer radius 6), along +X, 100 tall; one 40x40 butting from +Y and one from below, both with their design point on the RHS's centre line | the bounding box, not the radius | trims 25.00 and 50.00 |
| G17 | block b1 (0,0,0)→(1000,0,0), default ends; brace b2 (2600,1200,0)→(1000,0,0); `butt` through `b1.b`, brace `cut: "angle"` | an end bearing on another bar's end face, at an angle | b1 1000.00; b2 long point 2015.00, centre line 2000.00, short point 1985.00; 36.87°. With b1.b `extend_mm: 20`: b2 centre line 1975.00 (the end face after its modifiers). With `spacer_mm: 8`: 1990.00, along the face's normal (along the brace's axis it would be 1992.00) |
| G18 | b1 (0,0,0)→(1000,0,0), `extend_mm: -30` at both ends; b2 from `{on: {bar: b1, at_mm: 0, face: "+y"}}` to `{on: {bar: b1, at_mm: 1000, face: "+y"}}`, anchor `-y`, ends `plane: {of: "b1.a"}` and `{of: "b1.b"}` | a flush end follows the other bar's cut | b1 940.00, b2 940.00; with b1's `extend_mm: -50`, 900.00 and 900.00 |
| G19 | c (0,−500,0)→(0,500,0); beam (0,0,100)→(1000,0,100), end a `plane: {face: {bar: c, face: "-x"}}` | a face the centre line misses (along +Y, local x is −X, so c's `-x` face is world X = +20) | beam 980.00. The same end as a `butt` through c: error (G15) |
| G20 | G18 plus b3 (1500,0,40)→(1000,0,40), `butt` through `b2.b` | a chain of end providers | error naming the butt and b2.b's `of`; b3 500.00, at its design point (it would be 530.00) |
| G21 | b2 a = `{on: {bar: b1, at_mm: 500}}` on b1 (0,0,0)→(1000,0,0), b = `{len_mm: 80, dir: "+z", from: "a.cut"}`; `butt` through b1 | a free end counted from the cut | b2 80.00; without `from`, 60.00 |
| G27 | beam b1 (0,0,0)→(1000,0,0); shoe b2 from `{on: {bar: b1, at_mm: 540, face: "+y"}}` to n1 = (540,0,80), `butt` through b1, end b `plane: {point: n1, normal: "b3"}`, `cut: "angle"`; strut b3 (0,0,800)→(600,0,0), `butt` through `b2.b` | a strut bearing on a shoe mitred square to it (*2.2*) | shoe long point 75.00, centre line 60.00, short point 45.00; 36.87°. Strut 900.00, square. With `spacer_mm: 8`: 892.00. With n1 at z = 100: shoe 95.00, 80.00, 65.00; strut 884.00. Strut redrawn (140,0,380)→(620,0,20): shoe 86.67, 60.00, 33.33; 53.13°; strut 500.00. With the normal typed as (3, 0, −4), that redraw is an `angled-end` error on b3.b (16.26°) and the strut is 600.00 |
| G28 | placeholder `motor`, box (−100,0,0)–(100,120,80); `butt` through `{body: "project:motor", at: {pos: (600,0,0), rot_deg: (0,0,90)}}`, ends b1.b, b2.b, b3.b; b1 (0,30,40)→(600,30,40), b2 (540,400,40)→(540,0,40), b3 (560,30,300)→(560,30,0) | bars bearing on a placeholder's box, at a pose (gap G-B, *2.3*) | b1 480.00, b2 300.00, b3 220.00. At the point (600,0,0), unturned: 500.00, 280.00, 220.00. With a `mount` datum at (0,40,0): 520.00, 300.00, 220.00. Moved to (600,0,−20): b3 240.00. A project item with no box: an `item` error on c1, each end at its design point (600.00, 400.00, 300.00) |

The frame table in §4.4 is the golden set for orientation.

**Generation and cost cases** (*2.1*). M3b's oracle (§12), in `tests/fixtures/golden-gen/`. The
synthetic rail has pitch 60, E 20–50 and one stock length, 1500, whose `factory_E_mm` is 30 (its
centred layout); kerf 3, no end trim. G29–G34 (*2.3*) use their own synthetic catalogs
(`test-open`: the `std` angle's generator parameters, a sharp-cornered channel and an M12 bolt;
`test-joint`: bush ends, a joint recipe, end connectors; `test-stud`: an RHS 200x100x4.75, 40x40
and 80x80 bars with M16 cores, a stud end, a bush end, four-core joints and splices), so they do
not move with the built-in catalogs; so does G38 (*2.3*, `test-span`: a 40 x 40 square bar cut to
length at R$ 126.50/m in 10 mm steps, 40–3000 mm, and in stock bars of 3000 and 6000), and
G39–G45 (*2.3*, after the alternative frame's acceptance: `test-x`: flat bars, a plain block, a
thin tube, blind fasteners, J1's screw-and-bush butt connectors and their variants, screws and
seats for a groove's lips, and two standards' rows; G44 taps the test catalog's 40x40, and G45 is G32's joint),
and G46–G48 (*2.3*, after the round-3 acceptance: `test-qc`: 40x40, 40x80 and 80x80 sections with a
base-40 canal-8 groove's numbers, a flat block, a quick connector with a domed head and its
cylinder twin, recipes holding it at one, two or four cores, positioned access holes, and screws
with domed, flat and socket heads), and G49 (*2.3*, after the round-4 acceptance: `test-cover`:
40x40 and 80x80 sections whose groove has the base-40 canal-8 numbers and hooked lips, one with its
own groove and one whose drawing leaves its lips' undersides out, a quick connector whose cross hole
is named, given a tool's room or left to derive, recipes naming a mount hole's face, and a plate),
and G50 (*2.3*, after the decided frame's ninth run: `test-cover` again, with a project placeholder
for a wall), and G51 (*2.3*, gap X11: the `test` catalog, a frame beside a bench, a floor and a wall
marked context).

| # | Setup | Rule exercised | Expected |
|---|---|---|---|
| G22 | the rail cut to 1210 from the 1500 stock | holes from a factory end (§4.7) | `factory: "a"`: 20 holes, E_a 30.00, E_b 40.00. `factory: "b"`: 20 holes, E_a 40.00, E_b 30.00. `drilled: true`: 20 holes, E 35.00 at both ends |
| G23 | three pieces of the rail, 470 each, `factory: "a"` | nesting keeps a factory end (§5.3) | two stock bars, two pieces in one and one in the other; each piece 8 holes, E 30.00 at its factory end and 20.00 at its cut end. A plain bar of the same lengths nests into one (3 × 470 + 2 × 3 = 1416) |
| G24 | run r1 = [rail1 (0,0,0)→(470,0,0) `factory: "b"`, rail2 (470,0,0)→(940,0,0) `factory: "a"`], spliced; `rail_holes: {along: r1, every: 2, plus: ["first", "last", "joint"]}`; a part at `{bar: r1, at_mm: 480}` | stations from a selection of holes across a joint; a station on a run (§4.3, §4.7) | 10 stations, at x = 20, 140, 260, 380, 440, 500, 620, 740, 860, 920; the part on rail2, 10 from its a. At `at_mm: 470`: error (on the joint) |
| G25 | a `bolt` through five layers, head to nut: flat 50x10, flat 50x20, RHS 100x50x4 across its 50, flat 50x20, flat 50x10, `gaps_mm: [0, 0, 0, 0.5]`; fastener `{bar: <M10 threaded rod>, len_mm: 140}`; stack: washer, nut, washer, nut; sleeve `{item: <tube 18x2>, inside: <the RHS>, len_mm: "bore"}`; stations `{at_mm: [100, 300], across_mm: [-15, 15]}` | a multi-layer joint; a fastener and a sleeve cut from bar stock; stations across a face (§4.5) | 4 fasteners; grip 110.50; cut list 4 × 140.00 rod and 4 × 42.00 sleeve; 8 washers and 8 nuts; 24 holes of Ø11 (4 in each of the four solid layers, 8 in the RHS's two walls) |
| G26 | `price_bands: [{supplier: S, low_pct: -10, high_pct: 25}]`; two lines of S at likely R$ 156.86 and R$ 10.05; a third line of S, 2 units of an offer priced `regular_minor: {v: 5000, low: 4500, high: 6000}` (R$ 50.00, 45.00 to 60.00) | a band on minor units, rounded once, half away from zero; an offer's own range wins (§4.11) | 156.86: low 141.17, high 196.08 (19,607.5 minor units rounds up). 10.05: low 9.05 (904.5 rounds up; round-half-even would give 9.04), high 12.56. Third line: low 90.00, likely 100.00, high 120.00 |
| G29 | angle L76.2x6.35 (root 9.525, toe 4.76) b1 (0,0,0)→(300,0,0), anchor `heel`; a 40x40 b2 (0,26.35,50)→(300,26.35,50) on the upright leg's inner face; `face` [b1, b2], `bolt` M12, `at_mm: [100]` | a layer on an inner face; the walk through the material (gap A3, *2.3*) | in contact on the leg's inner face (`+x@-31.75`); station (100, 6.35, 38.10); grip 46.35, and 46.35 through the layers; one Ø13.5 hole in each, the leg's from its outer face. On the outer face (b2 at y = −20): grip 46.35, where the angle's box gave 116.20. 0.1 mm off the inner face: a `face` error; with `gaps_mm: [0.1]`, 46.45. `across_mm: [11.9]`: station (100, 6.35, 50.00). On a channel 100x50x6x8's bottom flange, the block at (3, −22), `across_mm: [3]`: station (100, 3, −42), grip 48.00, the flange's hole 8 deep |
| G30 | RHS 100x50x4 (no system) b1 (0,0,0)→(1000,0,0); 40x40 b2 (500,0,0)→(500,600,0); `butt` through b1 with a bush end whose mount's set, for the 40x40's system, is a bush and a sleeve `{item: tube 18x2, inside: "through", len_mm: "bore"}` | fit by role; a joint recipe (gaps A1, A2, *2.3*) | no error; b2 575.00; one sleeve 42.00; one bush and one bush end. Two butting ends, one from −Y: two of each. Through a T-slot bar: a `fit` error on the through bar, b2 580.00. A T-slot bracket with no sleeve, or an end connector with no mounts, on the RHS: a `fit` error on b1. The bush end on a flat bar of no system: a `fit` error on the flat bar only, and no bush and no sleeve. A sleeve of a fixed length: cut as given (40.00); through a T-slot bar, a `fit` error on it. A recipe with the same mount: the same bush and sleeve, no connector counted, the recipe listed once |
| G31 | block b1 (0,0,0)→(120,0,0); brace b2 (1720,1210,0)→(120,10,0), `cut: "angle"` at b, 10 off the block's centre line; `butt` through `b1.b` with a connector that `requires` a Ø9 hole `on: "through"` | a hole into the end a butt bears on (gap A4, *2.3*) | b1 120.00 with an `end-hole` Ø9 at end b, 10.00 off its centre in x, through, listed "Ø9.00 hole in end a along the axis, at x -10.00, y 0.00 from the centre, through"; b2 long point 2015.00. With `spacer_mm: 8`: the hole 16.00 off centre; b2 2005.00 (centre line 1990.00); its Ø9 wall stands 0.50 past b1's side +x, a `connection` error (*2.3*, after acceptance run 4). A tapped M8 20 deep: the same place, "tap M8 in end a along the axis, … 20.00 deep", and a `machining` error on b1: 10.00 off the 40x40's one core, at its centre, the tap has no core to be cut in (*2.3*, §5.5) |
| G32 | G25's joint with the sleeve's `len_mm: "bore + sec(b3).t_mm"`, so it passes the RHS's head-side wall | a hole a sleeve passes clears it (gap A7, *2.3*) | 4 × 46.00 sleeve; the head-side wall's 4 holes Ø20 (ISO 273 medium for 18), the other 20 Ø11. With `clearance_mm: 1`: Ø19; with 0: Ø18. A 50 mm sleeve also enters the flat below the RHS 4 mm: its 4 holes there Ø11 with a counterbore Ø20 × 4 |
| G33 | RHS 200x100x4.75 (no system) b1 (0,0,0)→(1000,0,0); 40x40 b2 (500,0,0)→(500,600,0) and b3 (500,−600,0)→(500,0,0); c1 `butt` through b1, ends [b2.a], a stud end (a stud, a bush, a sleeve `{inside: "through", len_mm: "bore"}`, an M16 end tap, a Ø9 hole through the through bar); c2 `butt` through b1, ends [b3.b], a bush end (a bush, the tap), `held_by: "c1"` | one through-fastener for two coaxial ends (gap A9, *2.3*) | no error; b2 and b3 550.00; one stud, two bushes; one sleeve 90.50; one Ø9 hole in b1 at 500.00 on face +x; an M16 tap in each butting end; the stud crosses 100.00 between the butting end faces. One butt with both ends and the stud end on each: two studs, two sleeves, the hole made twice (a `machining` error on b1). No `held_by`: a `fit` error on c2. b3 at x = 520: a `connection` error on c2 (20.00 off). A holder whose connector passes nothing through b1: a `connection` error on c2, and c1's `fit` error. The held butt's connector passing its own stud: a `connection` error on c2 (and the hole made twice) |
| G34 | 80x80 bars, four cores at (±20, ±20): b1 (0,0,0)→(600,0,0); post b2 (300,0,0)→(300,0,500), `butt` through b1 with J4 (an M16 end tap and a Ø9 `through-hole` `at_holes: 0`, a mount of four holes at (±20, ±20) with a bush each); post b3 (300,0,500)→(300,0,1000) spliced to b2 with four M16 studs at `at_mm` (±20, ±20) | machining at positions; one splice tap per stud; coincident machining (gap A8, *2.3*) | b1 600.00, four Ø9 holes on face +y at 280.00 and 320.00 from end a, −20.00 and 20.00 across; b2 460.00, four M16 taps in each end at x, y ±20.00 from the centre; b3 500.00, four in end a; four bushes and four studs; no error. Positions as `at_mm`: the same. Each requirement written four times with no position: a `machining` error on b1 and on b2, and a second on b2, its taps at the centre, which is no core (*2.3*). Four studs and no positions: four taps at each end's centre, a `machining` error on b2 and on b3, and a second on each for the same reason (*2.3*). On 40x40 posts: a `connection` error on c1 (the taps fall off the end); b1's four holes stand |
| G35 | 80x80 block b1 (0,0,0)→(160,0,0); 40x80 b2 (1660,−190,0)→(160,10,0), rolled 90°, `cut: "angle"` at b, at tan θ = 2/15 (7.59°) to the block's axis; `butt` through `b1.b` with J2: an M8 `end-tap` on the butting bar and a Ø9 `through-hole` on the through bar, both `at_mm` (0, ±20) | an end hole follows its fastener's axis (*2.3*, after acceptance run 4) | the screw at (0, −20) enters b1's end b at x −10.18 and exits end a at 11.16, 7.59° off square: "Ø9.00 hole in end a at x 10.18, y 0.00 from the centre, 7.59° off square, exiting end b at x -11.16, y 0.00, through"; the one at (0, 20) enters at 30.18 and leaves b1 by its face +x 73.67 mm in (its wall from 39.62): a `connection` error, no hole; b2 1518.61. 20 lower: both holes, at −30.18 → −8.84 and 10.18 → 31.51, no error. With no tap in the 40x80 (J2-H): A4's holes along the axis, at −10.18 and 30.18. `spacer_mm: 8`: the same holes and error, b2 1510.54 |
| G36 | 40x40 b1 (0,0,0)→(600,0,0); post b2 (300,0,0)→(300,0,500); `butt` through b1 | an end face on its face (*2.3*, after acceptance run 4) | flush: 1600.00 mm², no overhang, no overlap. b2 10 across: 10.00 past the face, 400.00 mm² (25.0 %), a `connection` warning; at b1's end with `through_end: "node"`: 20.00, 800.00. With `defaults.butt.overhang_mm: 10` the 10 passes; a connector's `overhang_mm: 5` warns again. A 45° brace to (800,0,500), `cut: "angle"`: 2262.74 mm² on the face; with `extend_mm: 2` it goes 1.41 into b1, a `connection` error |
| G37 | 40x40 b1 (0,0,0)→(400,0,0), its top on the c8 groove (opening 8.2); flat 50x10 b2 under it; `face` [b1, b2], `screw` M8 (head dk 13), `at_mm: [200]` | a head seats on material (*2.3*, after acceptance run 4) | the head on the lips over its Ø9 hole: 45.87 %, a `fit` warning. A washer (d2 16) under it: 53.74 %. An M4 head (dk 7): on nothing, a `fit` error. On the flat bar's face: 100 %. Bolted through two 40x40s with a hex head and a nut (s 13): each 45.87 %, two warnings; with two washers, one under each, 53.74 % |
| G38 | 40 x 40 square bars: beams b1 (0,0,0)→(2000,0,0) and b2 (0,0,1040)→(2000,0,1040), their faces 1000 apart; brace b3 from `{on: {bar: b1, at_mm: 500}}` to `{on: {bar: b2, at_mm: 1020}}`, `cut: "angle"` at both ends; post b4 from b1 at 1600 to b2 at 1600; knee brace b5 from b1 at 1200 to `{on: {bar: b4, at_mm: 400}}`, both ends angled; `butt`s through b1, b2 and b4; cut to length, kerf 3 | a piece is ordered, billed and nested at its span (gap X4, *2.3*) | b3 long point, centre line and short point 1118.03 (parallel cuts at 26.57°), span 1138.03 = 1118.03 + 40 · tan 26.57°, ordered 1138, billed 1140, R$ 144.21; b5 549.12, 509.12, 469.12, span 549.12 (a trapezoid), billed 550; b1, b2 2000.00 and b4 1000.00, square; total R$ 846.29, BOM 6687.15. b3's end b on the plane through (1010,0,1020) with normal (1,0,3), leaning as end a does but not parallel: long point 1125.18, span 1130.89. b2 at z = 2720 (b3 to 1860 along it): long point 2996.33, inside the offer's 3000, span 3016.33, a `length` error. From stock bars: 2000 + 2000 + 1138.03 + 549.12 + 3 × 3 = 5696.15 in a 6000, the post in a 3000, R$ 930.00 |
| G39 | RHS 200x100x4.75 b1 (0,0,0)→(1000,0,0); flat 120x12 b2 (100,0,106)→(350,0,106) on its top wall; `face` [b2, b1], `blind`, a blind M8 (`hole_mm` 14, grip 3 to 22), `at_mm: [50, 200]` | a blind fastener (*2.3*, gap X1) | Ø14 through b2 at 50 and 200; Ø14 4.75 deep in b1's top wall at 150 and 300, none in its bottom wall; grip 16.75; the head (Ø20) 100 % on b2. A 25 mm plate: grip 29.75, a `fit` error. On a solid 8 mm flat: Ø14 through it, grip 20.00. A fastener with no `hole_mm`: a `face` error, no hole |
| G40 | plain 80 x 80 block b1 (0,0,0)→(200,0,0), no system; 40x40 post b2 (100,0,40)→(100,0,540), its core for M16; `butt` through b1 with J1: an M16 `end-tap` in the post, a Ø9 `through-hole` in b1, a bush and an M8 screw | a plain bar held by a screw in a drilled hole (*2.3*, gap X3) | no error: Ø9 through b1 at 100, M16 in b2's end. Through b1's end b: an end hole along its axis, no error. A 20 deep hole, a hole with no tap at its place, a Ø6 hole, a stud for the screw, or an RHS for the block: a `fit` error on c1 naming b1 |
| G41 | 40x40 rail b1 (0,0,0)→(600,0,0); plate 80 x 8 b3 (260,0,24)→(340,0,24) on its top face; 40x40 post b2 (300,0,28)→(300,0,600), its core for M16; `butt` through b1 with J1, `stack: ["b3"]` | a butt's stack (*2.3*, gap X2) | b2's end at the plate's top, cut 572, seated on b3 +y (1600 mm², no overhang); Ø9 through b1 at 300 and through b3 at 40. Two plates (b4 on b3): cut 564, Ø9 in b4 at 30, seated on b4. Through b1's end b with the plate standing on it: the end hole along the axis, b3's at 40, cut 592. A spacer as well, a plate 2 mm off, a plate the post misses: a `connection` error. A tube for the plate, a hole at no tap: a `fit` error naming b3 |
| G42 | G37's 40x40 b1 (0,0,0)→(400,0,0) on a 50 x 10 flat b2; `face` [b1, b2], `screw`, an M8x50 socket screw giving no dimensions, citing a standard whose M8 row has dk 13, `at_mm: [200]` | a fastener made to a standard (*2.3*, gap F2a) | the head (Ø13 from the table) over the c8 groove bears 45.87 %, a `fit` warning; the same with the standard read from its type. Its own dk 10: 33.54 %. No standard: no seat, an info. Its own dk 10 on a flat face: 100 % |
| G43 | 40x40 rail b1 (0,0,0)→(600,0,0); 40x40 post b2 (300,0,20)→(300,0,520), its core for M16; `butt` through b1 with J1-SLOT: an M16 `end-tap` in the post, no hole at the tap in b1, a bush and an M8x20 screw (dk 13, k 8) | a butt connector's screw heads (*2.3*, gap F2b) | the head under the lips of b1's top groove (c8: opening 8.2, lip 2.2, depth 12.25, chamber 14.5) bears 45.87 %, a `fit` warning, and reaches 10.20. On a T-nut seat 5.5 high: 15.70, 3.45 past the depth, a `fit` error; on one 2 high: 12.20, no error. A Ø16 head: wider than the chamber, a `fit` error. The post 3 off the groove's centre: the shank misses the opening; 10 off: no groove, no way through; each a `fit` error. J1 through b1: the head on its bottom face, 45.87 %, a warning; on a washer d2 16: 53.74 % |
| G44 | G42's 40x40 b1 (0,0,0)→(400,0,0) under a 50 x 10 flat b2 (100,0,25)→(300,0,25); `face` [b2, b1], `screw` M8x20, `tap_depth_mm` 10, `at_mm: [100]`, `across_mm: [12]` | a tap over a groove's opening (*2.3*, gap X5) | the M8 tap at 200, 12 across: its Ø6.75 tap drill wholly on the wall, no error. On the centre line: 100 % in the c8's 8.2 opening, a `machining` error; 3 across: 70.38 %, an error; 6 across: 16.16 %, none; -12: none. A T-nut 10 across: no groove, a `fit` error (X5b, as before) |
| G45 | G32's joint with the sleeve `{inside: b3, walls: "both", len_mm: "bore + 2 * sec(b3).t_mm"}` | a sleeve through both walls (*2.3*, gap X6) | 4 × 50.00 sleeve, from the RHS's nut-side outer face to its head-side one; both walls' 8 holes Ø20 (ISO 273 medium for 18), the other 16 Ø11, no counterbore. With `clearance_mm: 0.5`: Ø18.5. 4 longer: 54, the flat below counterbored Ø20 × 4. In the bore at the same length (draft 2.3's mode): the nut-side wall Ø11 and the flat below counterbored Ø20 × 4 |
| G46 | 80x80 sill b1 (0,0,0)→(600,0,0); 80x80 post b2 (300,0,40)→(300,0,1000), cores (±20, ±20); `butt` through b1, a recipe requiring a Ø18 x 28 access hole 25 from the end at `at_mm` (-20, -20) and (20, 20) | an access hole at its connector's core (*2.3*, gap X7) | on face -y, -20.00 across, and on face +y, 20.00 across, each 20 in from its face and 8 past its core. The same from a recipe holding a quick connector (whose own hole has no position) at each of its two holes, 2 billed. One as sold in a 40x40's core: +y on the centre line. A 40x80's cores (0, ±20): faces -y and +y. A hole 15 deep: 5 short of its core, a `connection` error, no hole; a position (50, 0) off the end, a mount off the joint's plane: an error each |
| G47 | 40x40 rail b1 (0,0,0)→(600,0,0); 40x40 post b2 (300,0,20)→(300,0,520); `butt` through b1 with a quick connector: dk 18, d 7.8, k 4.48, rf 17.5, no tap and no hole in b1 | a connector's own head under the lips, domed (*2.3*, gap X8) | under the top groove (opening 8.18, lip 3.79, depth 9.99, undercut 22.01 tapering from 7.03 to 12.24): bears 54.41 %, no warning; its top at 8.27 leaves 1.72 to the floor; the rim's edge 5.78 deep, 2.01 from the wall, the least. As a cylinder Ø18 x 4.48: its top edge meets the taper where the chamber is 17.92, a `fit` error. 3 off the centre: the shank misses the opening; 10 off: no groove; each a `fit` error. Two in an 80x80's diagonal cores: the same at each. A screw into a tap with the same domed head: 57.84 %, 1.72 and 2.01; as a cylinder, the error |
| G48 | a flat 80 x 80 block b1 (0,0,0)→(200,0,0); 40x40 post b2 (100,0,40)→(100,0,540); `butt` with J1: an M16 bush tap in the post, a Ø9 through-hole in b1 at it, an M8 x 110 (dk 13) | a far-face head on the hole F2 makes (*2.3*, gap F7) | the hole through the block at 100, the head on its bottom face, 100 %. A brace square to the side: the hole through the side, the head on the opposite side, 100 %. A brace rising 30° onto the side: F2 refuses the hole, a `connection` error, and no head (draft 2.3 seated one at 100 % on the far side). Through a 40x40 rail: 46.05 % on its bottom face's lips, a `fit` warning |
| G49 | 40x40 rail b1 (0,0,0)→(600,0,0), hooked lips (opening 8.18, lip 3.79, hooks 13.6); 40x40 post b2 (300,0,20)→(300,0,520), `butt` through b1 with a quick connector (dk 18, d 7.8, k 4.48, rf 17.5, a Ø18 cross hole 28 deep 25 up); a 40x40 b3 (200,40,45)→(400,40,45) against the post's +y face | a cross hole's mouth clear of the other members; a head on the lips' underside; a profile's own groove (*2.3*, gaps X9, F8, F9) | +y is covered (100 %): the hole on −y, the next in tie order, "Ø18.00 hole 25.00 mm from end a on face -y, 28.00 deep"; the head on the lips' underside from 4.09 to 6.80 off the centre line: 37.22 % (54.41 % on the face), a `fit` warning; room 1.72 and 2.01. +y named by the requirement: kept, a `connection` error naming b3. b3 2 mm off: −y; with `access_mm: 1`, +y. All four faces covered: +y, an error naming b3–b6. A mount's hole naming −x: −x. A rail whose own groove gives opening 8.1, lip 4, hooks 14.3: 41.69 %, 1.51 deep. One whose drawing leaves the hooks out: no seat, an info |
| G50 | 80x80 sill b1 (0,0,0)→(340,0,0); 80x80 post b2 (300,0,40)→(300,0,640), `butt` through b1 with a recipe holding a quick connector at (−20, −20) and (20, 20) (each a Ø18 cross hole 28 deep 25 up); a 40x40 b3 (320,62,40)→(320,62,300) 2 off the post's +y face; a wall placeholder p1 24.5 off its +x face, `after_assembly: true` | a member placed after assembly; a cross hole's face named on the connection (*2.3*, gaps F11, F12) | at (−20, −20): −y, clear, "Ø18.00 hole 25.00 mm from end a on face -y, -20.00 across, 28.00 deep"; at (20, 20): +y under b3 (100 %), +x under the wall alone: +x, a `connection` warning naming p1. The wall placed with the frame: no face clear, +y, an error naming b3 and p1. `hole_faces` +x at (20, 20): the warning; with the wall placed with the frame, an error naming p1. +y named: an error naming b3. −x named for the end: −x at (−20, −20); at (20, 20) 60 from the core, deeper than the hole: an error, no hole. The wall turned to stand 24.5 off +y, b3 gone: +x, clear for good, over +y. A 40x40 fitted last 2 off +x for the wall: the warning names it. The post fitted after assembly: its joint is made then, an error naming b3 and p1. Each head 37.22 % under the sill's lips, a `fit` warning |
| G51 | 40x40 posts b1 (0,0,0)→(0,0,1000) and b2 (400,0,0)→(400,0,1000), a bracket p1 on b1 +x at 500; context: a bench post b3 (−300,0,0)→(−300,0,1200) with a Ø8.5 hole on +x 500 from end a, its rail b4 (−1000,500,900)→(−500,500,900) and b5 on to (0,500,900) spliced by c1 (SPL-40), a floor placeholder p2 3000 × 3000 × 30 at (−1000,−1000,−30) and a wall placeholder p3 at (−1000,600,0) | context: drawn and checked against, not cut, counted, bought or weighed, nor in `bbox()`; a context connection; machining made in place (*2.3*, gap X11) | cut list 2 × 1000; BOM TS40 2 × 1000, 2.986 kg, and BRK-40, 0.15 kg: 3.136 kg; b3, b4, b5, p2, p3 listed apart; order TS40-c7 253.00 + BRK-40 8.90 = 261.90, READY; `bbox()` 440 × 40 × 1000; in place: b3 "Ø8.50 hole 500.00 mm from end a on face +x". Nothing marked: 6 BOM lines, 6.486 kg, `bbox()` 3000 × 3000 × 2530, blocked. Only the floor unmarked: `bbox()` 3000 × 3000 × 1030, blocked by its line. b4 built: c1 the build's, SPL-40 and its stud bought, TS40 3 pieces, 2500 mm, 3.948 kg, `bbox()` 1420 × 540 × 1000, b5's tap in place. b1 marked: TS40 1 × 1000, the bracket still bought, 1.643 kg, `bbox()` 400 × 40 × 1000, 135.40, READY |
| G52 | 40x40 rail b1 (0,0,0)→(600,0,0); 40x40 post b2 (20,0,0)→(20,0,520); `butt` through b1, ends [b2.a], with B100 (a 38 wide corner bracket, its legs 100, with Ø9 holes 35 and 90 from its heel along each) | a corner bracket's places, pads and box (*2.3*, bc) | (40, 0, 20) on +x, `fit`; −x's hole is past b1's end. The post rolled 90°: the same pose, on −y. The rail rolled 90°: the same pose, on +x. The post at 300: `sides` at (320, 0, 20), listing +x and −x; with `qty` 2, that and (280, 0, 20), both `fit`; with −x chosen, (280, 0, 20), `chosen`. The post 5 off the rail's groove: `no-side`, "no groove lines up" on both sides. An upright at 100 on the bracket's leg: `no-side`, "+x: under b3"; one at 160 that only touches the leg's tip: `fit`. A 40x40 bar b4 through the bracket's empty corner: `clearance`, reaching b4, and its one choice lists b4 too (*2.3*), also when b4 is context or placed after assembly |
| G53 | 40x40 rail b1 (0,0,0)→(360,480,0); 40x40 post b2 (12,16,0)→(12,16,520), rolled 53.130102°; `butt` as G52's | which joints are square, which sides face along the rail, and holes at a slanted cut (*2.3*, bc) | (24, 32, 20) on +x, `fit`, its y (−0.8, 0.6, 0). Not rolled: `turned`, 36.87°. A 45° brace with `cut: "angle"`: `angled`, 45.00°. With b1 (0,0,0)→(600,0,0) cut at 45° through (0,0,0), its top from x = 20, and B38 (28 wide, its legs 38, one Ø9 hole 25 from its heel along each): the post at 67 gives (87, 0, 20), `fit`, as −x's hole is 1.77 past the cut; at 70, (90, 0, 20), `sides`. That hole's rim on the cut plane: (89.5, 0, 20), `sides`; 0.005 past it: (89.49, 0, 20), `sides`; 0.02 past: (89.47, 0, 20), `fit` |
| G54 | 40x40 rail b1 (0,0,0)→(600,0,0); 40x40 post b2 (20,0,−520)→(20,0,0) under it; `butt` through b1, ends [b2.b], with B100 | the pose is a rotation at any end; places across a wide face; a handed bracket; mount planes off the origin (*2.3*, bc) | (40, 0, −20) on +x, `fit`, its z −Z and y −Y. Mirrored across x = 300, above the rail: (560, 0, 20) on −x. On 80x80 bars (grooves 20 either side of the centre), B38 has two places on +x: (80, −20, 40), `sides`; (80, 20, 40) when 20 is chosen; with `qty` 2, both `fit`; from below, (80, −20, −40), `sides`. A 78 wide bracket with two rows 40 apart: (80, 0, 40), `fit`. A bracket like B38 whose standing hole is 10 off its base hole's row: `no-side`. A handed bracket: (80, −20, 40); at the mirrored joint, (520, 20, 40); from below, (80, 20, −40). On the 40x40 bars, a bracket whose mount planes are at x = 3 and z = 5: (37, 0, 15), `fit` |
| G55 | 40x40 rail b1 (0,0,0)→(600,0,0); 40x40 post b2 (300,0,0)→(300,0,520) above it and b3 (300,0,−520)→(300,0,0) below; a `butt` through b1 for each (c1 at b2.a, c2 at b3.b), with the quick connector QC40 (dk 18, d 7.8, k 4.48, rf 17.5, a Ø18 cross hole 28 deep 25 from the end) | a pin stands at its head's seat (*2.3*, bc) | (300, 0, 16.21) and (300, 0, −16.21), under the lips and 3.79 below each rail face, z up and down, x +Y, `neck_mm` 3.79; cross holes on +y at 45 and 475. A recipe's two pins in an 80x80 post: (280, −20, 36.21), x −Y, and (320, 20, 36.21), x +Y; from below, both at z = −36.21; with the second's cross hole named on +x, only its x and y turn. A head on the far face: (300, 0, −20), neck 40; a pin there with no head height and no cross hole: the same point, x +X, `none`. With no cross hole: (300, 0, 16.21), x the post's +x, which turns with its roll. A 4 mm spacer moves no head. A 45° brace: `angled`, 45.00°, although its head is seated. The post 12 off the groove: `no-seat`. Two in one place: both `counted` |
| G56 | 40x40 rail b1 (0,0,0)→(600,0,0); 40x40 posts b2 (100,0,0)→(100,0,520) and b3 (250,0,0)→(250,0,520), each with a `butt` through b1 and B100 (c1 at b2.a, c2 at b3.a) | brackets of different joints that meet (*2.3*, bc) | (120, 0, 20) and (270, 0, 20), both `fit`, also with the ids exchanged. On a rail of 320: both `clash`. Posts at 250 and 400 on a rail of 700: `sides` at (270, 0, 20) and (420, 0, 20); both inner sides chosen, on two butts or on one butt's two ends: both `clash`, with an error at each entry. On 80x80 bars, two 50 wide brackets on the one side that fits: (80, −20, 40), `sides`, and `no-side`; both places chosen: both `clash`. **A conflicting choice beside its own place: its bracket is `clash` and the joint's second bracket is `no-side`**, since the choice keeps its place; the other joint's is `clash`. Posts at 20, 190 and 360 on a rail of 380, with a box in the first bracket's corner: (40, 0, 20), `clearance`; `clash`; and (340, 0, 20), `fit`. Without the box: `fit`, `no-side`, `fit`. Beside a clash of two joints on one rail, two joints under another: (240, 0, 180), `conflict`, and (40, 0, 180), `fit`. A 120x120 face with three grooves and a box in each outer place's corner: one 50 wide bracket at (120, 0, 60); two at (120, −40, 60) and (120, 40, 60); all `sides`, and each outer choice lists the box it reaches (*2.3*). Two brackets where only one fits whatever the other joint does: (140, −20, 40) and (210, 20, 40), `sides`, then `no-side`. A guess that takes the room: (220, −40, 60) and (290, 40, 60), `sides`, then `clash` |
| G57 | G52's bars; `butt` through b1 with B38 (c1 at b2.a) | one record for each connector with a body, the order of the reasons, each level, and what is billed (*2.3*, bc) | (40, 0, 20), `fit`. Every reason, though `angled` only together with another, and pairs of reasons, which give the first in their order. `no-rule`: no mounts, one mount, a hole off its mount's plane, both a pin and a corner, and a bracket in a set. A rail of another system that another butt's fastener holds: no error, and the bracket below has the reason `fit` and no pose; on a rail of its system, it's at (40, 0, −20), `placed` by `fit`. Two brackets where one fits: one `fit`, one `no-side`. A recipe's two pins on 80x80 bars: (20, −20, 36.21) and (60, 20, 36.21), under the lips. A recipe's set of two pins in one place, four plates and two brackets: eight records, none with a pose. A `held_by` pair: (40, 0, 20) and (40, 0, −20). Only the bracket with fasteners brings screws and T-nuts. Shapes: `parametric`, `estimated`, and `box` for one that can't be made; pins: `partial`, and `none` at (20, 0, −20) for one with no head height, which still has a pose. On 80x80 bars, the post at 300: (340, −20, 40), `sides`, with four places listed, each with `several` |

### 4.7 Parts, rails and patterns (D14)

**Parts** are catalog or project items placed `on` a station (`{ "bar", "at_mm", "from", "face" |
"groove", "off_mm" }`, with `roll_deg` about the face normal), or at a world pose
`{ "at": { "pos": [x, y, z], "rot_deg": [rx, ry, rz] } }` (about world X, then Y, then Z; exact at
multiples of 90°). An item's `mount` datum lands on the station. A part on a bar follows it. A
T-nut is a part in a groove; a carriage is a part on a rail's running face.

**A part's frame on a station** (*2.1*). The item's own frame (§3.2) is laid on the station: its
+z along the face's outward normal (a groove's face, for a groove), its +x along the bar's axis t,
and +y = z × x. `roll_deg` then turns the item about z, and its `mount` datum lands on the station;
a carriage lands its `run` datum instead. At a world pose, the frame is turned by `rot_deg` and the
same datum lands at `pos`. An item with no such datum lands its frame's origin.

| Station on a bar along +X | Item x | Item y | Item z |
|---|---|---|---|
| face `+y` | +X | +Y | +Z |
| face `+x` | +X | −Z | +Y |

**Unplaced lines** (*2.1*). A `parts` entry may be `{ "item", "qty", "unplaced": true, "why" }`:
consumables, sets and kits the model does not place (a set of shims, a threadlocker, spare T-nuts
for light fixings). It is counted and priced, never drawn. `qty` may be an expression; `only_in`
applies. A part's own mounting hardware, such as a carriage's screws into a payload plate, enters
this way in v1.

**Placed after assembly** (*2.3*, after the decided frame's ninth run; gap F11, G50; call 63). A
placed part (on a station or at a pose) may give `"after_assembly": true`: it is put in place after
the frame's joints are made. A wall the frame is set against, modelled as a placeholder with a box,
is the case that asked for it; a panel, a guard or a cover fitted last is the same. Its box does not
stand in front of a cross hole's mouth when a joint made before it is tightened, only afterwards, a
warning (§3.4). A part on a station of a bar placed after assembly (§4.4) arrives with that bar,
whether or not it says so. An unplaced line has no box, so takes none. It changes nothing else: the
part is drawn, counted and priced as before.

**Context** (*2.3*, gap X11; G51; calls 80, 83). A placed part may give `"context": true` (§4.4):
the floor the frame stands on, a wall, a machine it is fixed to, modelled as a placeholder, a
generic or any catalog item. It is drawn and checked against, and not counted, bought or weighed,
nor in `bbox()`. A part on a station of a context bar is **not** context unless it says so: a
bracket screwed to an existing beam is bought (unlike `after_assembly`, since nothing stops a new
part standing on an old bar). A pattern's copy takes its template's field, as every field. An
unplaced line is counted and never drawn, so it takes none (the schema refuses it).

**Rails** are bars, and their holes come from the cut. The layout follows how the rail is sold
(*2.1*):

| `holes` | Layout |
|---|---|
| `{ "factory": "a" \| "b" }` | a rail sold in stock lengths and cut at the other end. The named end keeps the stock offer's `factory_E_mm` (§3.2); holes follow at the pitch toward the cut end while E there stays ≥ `E_min_mm`. When the item's stock offers differ in `factory_E_mm`, `"stock_mm": 1500` names the length the piece comes from, and nesting keeps it to that length (§5.3), so nesting never moves a hole. A factory end must be square |
| `{ "drilled": true }` | a rail drilled to order: the largest hole count that keeps both E ≥ `E_min_mm`, centred |
| `{ "E_a_mm": 20 }` or `{ "E_b_mm": 20 }` | an override, for a rail already in hand: that end's E, and the layout phased from it |
| absent | `factory: "a"` when the rail's offer sells `stock`, with a warning to name the factory end; `drilled` when it sells `cut` |

Draft 2 centred the holes by default. That is right only for a rail drilled to order: a stock rail
cut at one end keeps its factory layout. A check reports E outside the rail's range at either end.
G22–G24 (§4.6) are the worked cases.

**Patterns** repeat entities and stay live: change the pitch and every copy moves.

```json
"pt2": { "template": ["n20", "b30", "c12", "p40"], "along": "b1", "pitch_mm": 150, "count": 8, "skip": [3] }
```

- The template is real entities at the first station. Copies k = 1 … count − 1 are translated by
  k × `pitch_mm` along the `along` bar's or run's axis (or `{ "dir": [x, y, z] }`), or by the list
  `offsets_mm`. Copies get ids `b30@1`, `b30@2`, …. A part copy on a run lands on the piece that
  holds it (§4.3), so carriages at fixed stops may cross a rail joint.
- References inside the template are remapped in each copy; references outside it are kept.
- *2.3* (review fixes, joins; [rj](ux/review-fixes-joins-decisions.md) 1–3; call 120). **The
  template carries its bars' own joints**, listed or not: every connection that claims bar ends,
  each an end of a template bar (a butt's butting ends and a through end it names, a miter's or a
  splice's ends, a pivot's carried ends; never a face connection, nor a joint that also claims an
  end outside the template). They are the template's end conditions, which CAD patterns solve
  per instance (Fusion's Adjust, Onshape's Reapply features), so a slat butted between two rails
  repeats as slats butted between them, each copy's butt (`c17@2`) bearing on the rail where its
  line crosses it. A joint another pattern lists is that pattern's. `explodePattern` and `array`
  copy the same joints.
- `skip` drops stations. `explodePattern` turns copies into ordinary entities when one needs an
  edit of its own.
- *2.3* (the review's last items; [rl](ux/review-last-items-decisions.md) 3; call 141). **A
  copy is the template's instance**: it takes the template's label and tags with every other field,
  and its id numbers it (`b30@2`), as SolidWorks numbers a component's instances `<2>`. Exploded,
  each copy is an entity of its own, so its label takes the name's first free number, "slat (2)",
  as `array`'s copies do (§6).
- `rail_holes` (part templates, and a `face` connection's `stations`, §4.5) puts stations at the
  holes of a rail or a run. `true` takes every hole of the pattern's `along`.
  `{ "along": "r1", "every": 2, "plus": ["first", "last", "joint"] }` (*2.1*) numbers the holes
  along the rail or run from its start and takes every n-th from the first, plus the first and
  last holes and, at each joint of a run, the last hole before it and the first after it (G24).
  The stations follow the rail's layout when it changes. Rail bolts and other hardware at a pitch
  are written once.
- Patterns are translations only in v1. `mirror` and `array` are commands that create ordinary
  entities (§6); a mirrored asymmetric section takes the item's other `hand`, or is an error.
  *2.3* (re-check N1; [xc](ux/recheck-fixes-core-decisions.md) 1; call 135): a section is
  symmetric across a line when each vertex of its outline, reflected, lies on the outline within
  0.1 mm (M1's outline tolerance), or, for an outline that states its local uncertainty (a traced one, §3.5),
  within twice that, since each of two mirrored edges may be off by it. So Forseti's traced
  40 × 80 mirrors and reverses as itself, as its catalogue draws it.

### 4.8 Project items

`items` defines items that exist only in this project, referenced as `project:<id>`:

| Kind | Fields |
|---|---|
| `plate` | `material` (a catalog material), `thickness_mm`, `outline`, `holes` |
| `bent-angle` | two legs, `legs_mm`, each measured to the outside of the other; thickness; the inside `bend_radius_mm`; `k_factor`, required, 0 < K ≤ 0.5 (*2.3*); holes per leg. One 90° bend in v1 |
| `generic` | as the catalog kind, with a price and a supplier (*2.3*: packs and offers belong in a project-local catalog) |
| `placeholder` | name, mass, bounding box, an estimated price. Drawn translucent (hatching is a v1 limit, §8); holds its own order group (§5.5). A part still to choose and buy; what is not to be bought at all (a wall, the floor) is a part marked context (§4.4, *2.3*, gap X11), which holds nothing |

A project item holds **numbers, not expressions** (*2.3*): it is item data, resolved before derive
like a catalog item's, so a parametric plate is a catalog item. Plates and bent angles default to
supplier `local` (made in house), a group of its own in the order; placeholders and generic items
with no supplier go to the unsourced group (*2.3*). A material is a catalog material
(`<catalog>:<id>`), which the lock pins. Each item is validated alone, and a bad one hides no other.

A bent angle's developed length is (a − (R + T)) + (b − (R + T)) + BA, with legs a and b, thickness
T, inside radius R and the bend allowance of its 90° bend, BA = (π / 2) · (R + K · T)
([bending](https://en.wikipedia.org/wiki/Bending_(metalworking)), "Calculations").
The K-factor has no default because published values run 0.3–0.5 by material, radius and tooling,
and the shop that bends the part knows its own; whether to add a per-material default is open
(call 33).

Holes have `d_mm` (through, or blind with `depth_mm`), or `thread` (tapped at its tap drill,
major diameter less the pitch, ISO 261 coarse unless the thread writes it, or at `d_mm` when given;
a thread with no known pitch must give `d_mm`), plus optional `csk` { `d_mm`, `angle_deg` } or
`cbore` { `d_mm`, `depth_mm` } (review B2), never both and neither on a threaded hole (*2.3*).
`face` is `front` (default: a plate's face away from its mounting face, a leg's inside face) or
`back`. A hole a shop could not make is an error: its widest radius outside the outline, two holes
overlapping, a countersink or counterbore no wider than its drill, a counterbore or blind hole too
deep, a hole on a leg off its flat or in the bend zone. A project item's price, `price_minor`, is
a valued field in the project's currency, one order line of units under its supplier with no
price band; a bare number is an estimate (`est-price` applies), no price is a `missing-price`,
and an open item may hold it until it is priced (*2.3*). A 0 is the person's price here, unlike an
offer's (§3.2; *2.3*, call 150). A rolled steel angle is not a bent
angle: it is a `bar` from `std`.

Bars and connectors that exist in one project only (a pad strip, a fastening recipe) go in a
**project-local catalog** named by path (§3.1), not in `items`: they need sections, systems and
mounts, which a catalog already holds. Project items of kind bar or connector are a v1 exclusion
(*2.1*), and the skill says where such items go (§7.5).

### 4.9 Expressions and checks (review m6)

A small, safe language; no JS `eval`.

- Numbers, params, `+ - * / ^`, unary minus, parentheses; `< <= > >= == !=`, `and`, `or`,
  `not`, `if(c, a, b)`; `pi`.
- Functions: `min max abs round floor ceil sqrt hypot`; `sin cos tan asin acos atan atan2` **in
  degrees**, the file convention.
- Accessors read the derived model: `len(b3)` (design length), `cut(b3)`, `pos(n3).z`,
  `dist(n1, n2)`, `bbox().z`, `mass()`, `cost()`, `count(tag:leg)`. `.x`, `.y`, `.z` read a
  vector's component. They are for checks only (*2.3*): a param, a coordinate or a length that
  used one would need derive to iterate, so it is an `expr` error.
- `mass()` is the BOM's total in kg. `cost()` is the order's likely total in the project
  currency's major unit (minor units / 100, as the outputs print it), and `cost(low)`,
  `cost(likely)`, `cost(high)` its bounds (*2.3*: the language has no strings, so a bound is a bare
  name, not draft 2's `cost("high")`). A total that leaves something out (an item with no mass, a
  line with no price, a cost line with no rate) makes the check one that cannot be evaluated, an
  error naming what is missing, never a pass on a partial sum.
- `bbox()` is the extent of every body the viewer draws and the GLB holds (*2.3*), **except a butt's
  connectors**, which are for display only (*2.3*, bc; §4.5; call 164): the bars, each
  its section's box swept between its end planes; the placed parts, a project plate or bent
  angle by its shape, a placeholder and any other part by its item's box, each in its frame on its
  station; and the face connections' fasteners, as the rods drawn through their layers. It reads
  the same shapes and the same placement as the viewer and the GLB (`src/mesh/`), so the three
  agree: to the output quantum for a bar, which they place from `derive --json`, and exactly for
  the rest. A part's hole markers stand proud of it to show and are not bodies. A placed part
  whose item gives no box is drawn as a marker, which is not its extent, so a check that reads
  `bbox()` then cannot be evaluated, an error naming the part, never a pass on a partial box.
  *2.3* (gap X11; call 84): `bbox()` is the **build's** extent. Context (§4.4) is drawn and left out:
  a context bar or part, and a context connection's fasteners; a context part with no box no longer
  makes it unmeasurable. A floor slab under z = 0 does not move a check on the frame's height.
  `mass()` is the build's too, since the BOM weighs no context; `count(tag:…)` counts what is
  tagged, context or not.
- `^` is right-associative and binds tighter than unary minus (`-2^2` is −4); comparisons do not
  chain; `if` evaluates one branch (*2.3*).
- `sec(b3)` reads the bar's section, after swaps (*2.1*): `sec(b3).t_mm` and the other parameters
  of its generator by name (`h_mm`, `b_mm`, `d_mm`, …), and `width_mm` and `height_mm` of its
  bounding box for any section. An unknown name is an error naming the section. It reads item data,
  not geometry, so params may use it.
- Params may be valued fields: a measured wall width keeps its `meas` tag and its date.
- The determinism rules of §5.2 apply (exact trig at special angles, snapping before `floor`,
  `ceil` and `round`, comparison within `tol.snap`).
- *2.3* (the review's last items, n3; [rl](ux/review-last-items-decisions.md) 5–7; call 143).
  **An expression a command composes has its constants folded** (`foldConstants`): a sum of one
  symbol term (a param, a product, a call, an accessor) and two or more numbers is written with
  one number, `H - 300 - 100` as `H - 400` and `1200 - (H - 300)` as `1500 - H`. The numbers are
  added in exact decimal arithmetic, each read as the shortest decimal that names its double, so
  the real value never changes; the double may differ in its last bits, as IEEE sums reassociated
  do, which the output quantum and `tol.snap` absorb. Nothing inside the symbol term is folded (a
  function's argument, a factor, a power), nor a sum of two symbol terms or of numbers alone, nor
  numbers adding up past 2^53 in magnitude; the language has no units (the app converts them
  before writing). Text a person writes is kept as written.

A **check** is `{ "value", "op", "limit", "text", "severity" }`. It reports its **margin**
(`limit − value` for `<` and `<=`, `value − limit` for `>` and `>=`, −|value − limit| for `==`;
none for `!=`), as the reference project's asserts with floors do. A plain boolean `expr` is
allowed too, without a margin. `severity` is `error` (the default), `warn` or `info`. A check that
cannot be evaluated is an error; a failing one reports at its own severity.

### 4.10 Variants (review m9)

A variant overrides params, swaps items (`"swap": { "forseti:PF45-02": "std:RHS-100x50x3" }`) and
includes entities **and cost lines** (*2.3*; gap A5) by `only_in: ["steel"]` or `not_in`.
`variants.default` names the variant opened by default, so the base document never has to be a
frame nobody builds: entities that exist only in one option are scoped to it. `only_in` puts an
entity in the variants it lists and in no other, so not in the document derived with no variant
(*2.3*); a name not in `variants.list` is an error. A variant is applied first, in stage 1 (§5.1),
so every output and check reads the same variant. `alukit diff --variant a --variant b` compares
any two.

- A connection naming a bar its variant omits drops that end, with an info diagnostic; with no
  ends left, or with its through bar or pivot base out, it is dropped.
- A point, a part or a pattern on an omitted bar is an error in that variant: scope it too.
- A cost line left out of a variant leaves that variant's order, costs, totals and contingency;
  an open item's scope that named it loses it, with an info (*2.3*). Open items, checks and price
  bands take no scope.
- A swap replaces an item wherever the frame names one, in the entities and in `defaults`
  (*2.3*). `order`, `costs` (and their `covers.items`) and `price_bands` keep naming what they
  name: a buying choice is about a specific item, and one made for the old item would be wrong
  for the new. A swapped bar or part keeps only the options its new item has, with an info for
  each option dropped; a swap whose source item nothing names warns.
- A swap that changes a section's size moves nothing: placements re-derive from anchors (flush
  faces stay flush), and cut lengths follow.
- A swap also changes what `sec()` reads (§4.9), so lengths written from a section (a sleeve cut
  to a wall, a rod through a beam) follow it. A variant then needs no param edited in step with its
  swap (*2.1*).

### 4.11 Costs, currency and price basis (review M7)

- **`currency`**: the project's. Offers keep their catalog's currency. `fx` holds dated rates as
  valued fields (`"fx": { "EUR": { "v": 6.2, "src": "src", "ref": "…", "read": "…" } }`). Lines are
  converted per line; a line with no rate is a missing price (§5.5).
- **`price_basis`**: `regular` (default), `sale` or `lowest`. Every output that carries prices
  (the cut list, the order list, the costs) states the basis and the oldest read date of a price
  it uses (§5.4; *2.3*).
- **`costs`**: lines that are not parts: `{ "id", "label", "kind", "supplier"?, "low_minor",
  "likely_minor", "high_minor", "currency"?, provenance, "blocks"?, "covers"?, "only_in"?,
  "not_in"? }`, with `kind` one of `machining`, `fabrication`, `labour`, `freight`, `lifting`,
  `contingency`, `other`. Provenance defaults to `est`: an amount nobody sourced is an estimate
  (*2.3*). `only_in` and `not_in` scope a line to variants as they scope an entity (§4.10;
  *2.3*). A contingency may be `{ "pct": 10, "of": "subtotal" }`; its `pct` applies to each of the
  low, likely and high subtotals. A line with `blocks: "order"` holds its supplier's order, or
  all of it, as an open item does (§5.5).
- **`covers`**: a cost line may price generated work or BOM lines as a whole. Covered lines keep
  their quantities, move to the cost line's supplier, show the cost line instead of a price, and
  leave the `missing-price` rule (§5.5). *2.3* (call 150): so a cost line of 0 that covers an item
  says the part is already here. A line or a service covered by two cost lines is an error
  naming both.
  - `{ "supplier": "forseti", "services": true }`: the machining that supplier sells, generated
    on its bars.
  - `{ "services_on": { "supplier": "<id>" } }` (*2.1*), or a list of such, each supplier once
    (*2.3*; gap A6): the machining generated on bars bought from those suppliers, whoever does it
    (a fabricator drilling a stockist's steel, or one job on two suppliers' bars). The order words
    it "machining on a's and b's bars"; the single form stays valid.
  - `{ "items": ["<item id>", …] }` (*2.1*): those items' BOM lines (pad strips cut from a bar and
    priced as one job).
- **Machining in v1** (*2.3*): with no `services.json` (§3.1), a service a supplier does on its own
  cut pieces (taps, holes, angled cuts) that no cost line covers is a `missing-price` on that
  supplier. Machining on whole stock bars is listed as the buyer's (you or a shop do it) and blocks
  nothing; a `services_on` cover names who does it.
- **`price_bands`** (*2.1*) give catalog-priced lines their low and high:

  ```json
  "price_bands": [
    { "supplier": "forseti", "kind": "bar", "low_pct": -10, "high_pct": 25, "src": "est", "why": "cut lengths quoted at order time; freight" },
    { "supplier": "forseti", "low_pct": -8, "high_pct": 12, "src": "est", "why": "list prices move" }
  ]
  ```

  - A line's low and high are its likely price times (1 + `low_pct` / 100) and
    (1 + `high_pct` / 100), computed on its minor units and rounded once, half away from zero
    (§5.2; G26). `low_pct` ≤ 0 ≤ `high_pct`.
  - A band selects by `item`, `supplier` and `kind` (the item's kind, §3.4). A line takes the most
    specific band that matches: `item`; then `supplier` with `kind`; then `supplier` or `kind`
    alone. Two equally specific matches are an error naming both.
  - An offer whose price is a valued field with `low` and `high` (a quote, §3.2) uses that range,
    and no band applies. A line with neither has low = likely = high.
- **Totals** carry low, likely and high (the lines', then the cost lines'), per currency and
  converted, plus the **share of the likely total by provenance tag** (how much rests on prices
  actually read).

### 4.12 Open items and decisions (wishlist 8, 11)

`open` entries are `{ "id", "text", "blocks": "order" | null, "scope": [entity ids or
"supplier:<id>"] }`. A block with no scope holds the whole order; with a scope, only the suppliers
of those entities (review M8). `decisions` records each choice with its date and reason. Both
appear in the UI and the CLI.

### 4.13 Lock file and revisions (review M5)

**The lock file.** `alukit.lock.json` sits beside the document and holds, in canonical form,
every catalog item any variant resolves: the merged item, its offers and its section, each with
a content hash, plus each catalog's id and hash.

- **Derive reads the lock, never the live catalogs.** The same commit then derives the same
  numbers on any machine with the same AluKit version.
- A save adds items the document newly references, taken from the live catalogs; it never
  changes an entry already there. A missing lock is created by the first command that derives,
  and a missing entry added, each with a notice (*2.3*). A new project's lock holds only what its
  document uses, never whole catalogs.
- `alukit lock update [--item <id>]` refreshes entries from the live catalogs and prints a
  semantic diff: which fields and prices changed, and how the totals move. A catalog correction
  reaches a project this way, visibly (principle 2). With the diff it prints the refresh's effect:
  how cut lengths move, each operation on a bar that is added, removed or moved (on another face,
  at another place, to another depth), and derive's diagnostics that come or go. A catalog box can
  move an access hole (§3.4, §4.7), and this is where that shows; it reports and writes, and the
  dry run shows it first. Its JSON has `cut`, `machining` and `diagnostics`; the server's
  `lockUpdate` step carries the same in its info, and the app's update fix tells it in a notice
  that waits to be read (*2.3*; call 182, 184). It keeps, and reports, an entry the live
  catalogs no longer have, so a catalog deletion never silently changes what derives, and refuses
  to write while the catalogs have errors (*2.3*). `alukit check` reports, as info, how many
  items differ from the live catalogs. `--frozen` makes a missing entry an error (for CI), and
  opens no catalog.

**Revisions.** `alukit revision save "Rev 1.2"` writes `revisions/rev-1.2.json` holding the
document, its lock, the **stored outputs** (cut list, BOM, machining sheet, order list, totals,
check results) and a stamp: AluKit version, Node version, schema version, the content hash of
document + lock + tool version, and the project's git commit and dirty flag as a hint. The dirty
flag looks at `alukit.json` and `alukit.lock.json` only, so a revision or an export written into
the folder never changes the next stamp (*2.3*).

- One file holds the outputs of **every** variant in the list (*2.3*): a revision is what was
  published, and a variant is part of it.
- The order's date, `as_of` (§5.5), is stored, and every replay uses it, so a replay months later
  does not drift because prices went stale (*2.3*).
- A revision is never overwritten. With a server running, the save goes through its queue (§7.1),
  after any direct edit it has not yet taken in (*2.3*).
- Opening a revision shows the stored outputs: what was published, whatever the tool does now.
- `alukit revision verify <name>` re-derives with the current tool, from the stored document and
  lock and no catalog, and reports any drift, a broken hash, and a tool-version difference as a
  note. Each stored output carries its stamp (§5.4); a stamp field the stored output does not
  have, saved before that output was stamped, is not drift (*2.3*). A stored derived model with no
  `connectors` was saved before that key was added, so it isn't compared on it. A stored list is
  compared, even an empty one (*2.3*, bc; call 165).
- Old schema versions are read through migrations kept forever; stored outputs are never
  migrated.

**Diffs** between git refs (`alukit diff git:<ref>:<path> git:<ref>:<path>`) derive each side
with the lock from its own commit. A price that changed between them shows up as a lock change
and as its effect on the outputs. A side may also be a folder, a revision file or `rev:<name>`,
which gives its stored outputs (*2.3*).

## 5. The derived model

`derive(doc, lock, variant) → Derived` is a pure function in `src/core/`.

### 5.1 Pipeline

1. **Resolve.** Apply the variant (`only_in`, `swap`, params). Resolve item references from the
   lock. Evaluate params in dependency order; they may read sections (`sec()`, §4.9).
2. **Place.** Resolve points, bar frames and placed sections, runs, pivot points and pattern
   copies of structural entities, in dependency order (§4.3, §4.4).
3. **Ends.** One plane per end in two sweeps, placement providers then end providers (§4.5); the
   modifiers, cut lengths and angles; each end's long point and the bar's span between them
   (*2.3*, §5.3); last, each butting end's seat on its face, its overhang and its overlap, on the
   trimmed bars (*2.3*).
4. **Attach.** Parts and part patterns (which may use cut ends and rail holes); face contacts on
   the trimmed bars, on bounding and inner faces (*2.3*); stations from rail-hole selections and
   across offsets; fastener and sleeve pieces cut from bar stock; generated machining (connector
   `requires`, access holes, end holes into a through bar's end along their fastener's axis
   (*2.3*), rail holes, splice taps,
   and, new in 2.1, clearance holes for `bolt` layers and tapped holes for `screw` fastenings,
   with a sleeve's holes clearing it (*2.3*), §4.5) and hardware sets keyed by system, with fit
   judged by role (§3.4); a connector's machining at its positions, a splice's taps one per stud,
   and a butt held by another's through-fastener (*2.3*, §3.4, §4.5); fastening stacks, their walk,
   their grip and their heads' seats (*2.3*). Last, ops of one bar of the same kind and size at one place, one op made twice,
   are a `machining` error (*2.3*, §5.5), and so is a tap into a bar's end on none of its
   section's cores, or on one its thread does not fit (*2.3*, §5.5). After all of that, derive works
   out where the butts' corner brackets and pins stand (*2.3*, bc; §4.5). This is for display only,
   so nothing later in the pipeline uses it.
5. **Collect.** Cut list (each piece ordered and nested at its span, *2.3*), BOM (joint recipes
   apart), machining sheet, order list (offers, packs, kits), costs and totals (§5.3, §5.4).
6. **Check.** Built-in and project checks, then the order rules (§5.5).

**Nothing throws on content** (review m10). An unknown reference, a cycle, an invalid connection
or a zero-length bar becomes a diagnostic `{ severity, code, entity, message }`; the entity is
skipped or drawn at its default, and the rest derives. *2.3* (re-check fixes, core;
[xc](ux/recheck-fixes-core-decisions.md) 15; call 137): a code that covers several findings says
which in `reason`: each `machining` diagnostic gives one of `off-piece` (a hole past a cut face),
`tap-in-groove`, `repeated`, `no-cores`, `off-core`, `core-fit` and `fit-unchecked`. The problem
list titles it by that (§5.5), and it is in every output that lists diagnostics. *2.3* (N3, xc 7):
**every message about a hole names it from the hole's own reference**, as written ("the tap M6
20.00 from end a's cut on face -x"); a generated hole from design point a.

### 5.2 Numbers and determinism (review M4)

The claim: **the same document, lock, AluKit version and Node major give byte-identical output
files** (JSON, CSV, Markdown, GLB) on any machine. Snapshots are excluded.

| Source of difference | Rule |
|---|---|
| Two engines (Node, the browser) | Files are written only by Node (the server or the CLI). The tab derives for display only |
| `sin`, `cos`, `atan2` precision ([MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Math)) | Degrees are reduced exactly (`%` is exact in IEEE). `sin` and `cos` return exactly 0, ±½ or ±1 at the angles where that is the true value, and roll is exact at multiples of 90°. Other angles use `Math`, stable within one Node major |
| A last-bit difference at a threshold | Snap to the nearest integer within `tol.snap` before `floor`, `ceil`, `round`; compare within `tol.snap` in checks |
| A tie at the output quantum (`(250.125).toFixed(2)` against its neighbour one bit down) | Divide by the quantum, snap to the nearest half within `tol.snap`, round half away from zero |
| Sort order | Id order (§2), never `localeCompare` |
| JSON key order | Canonical form (§2); ids are never integer-like |
| Sums | Plain summation in a fixed order. Neumaier summation is dropped (review m16): the past 0.2 % move came from a threshold or a step downstream of a sum (*inferred by review 1*), and the snapping rules address that |
| Money | Integer minor units: each line rounded once, then integers added |
| Searches | No time limits anywhere. Nesting is a heuristic with fixed tie-breaks; the pack cover is exact and bounded by the quantity (§5.4) |

CI runs the fixtures on Linux and compares bytes against the golden files; the merge gate runs the
same suite on macOS (*2.3*: one CI platform in v1, where draft 2 named two).

### 5.3 Cut list (review M7, m14)

Pieces come from bars and, since 2.1, from fasteners and sleeves cut from bar stock (§4.5). They
are listed per bar item and option, in one of two modes from the chosen offer's `sale`
(overridable per project):

- **`cut`** (the supplier cuts). Each piece is ordered at its span (below; *2.3*: earlier text said
  its cut length) rounded to `res_mm`; the rounding is shown. It is billed in `step_mm` steps,
  rounded up, with `min_bill_mm` where set. Worked example (review M7): a 1,234 mm piece at R$ 126.50/m costs R$ 156.10 by the millimetre,
  and R$ 156.86 in 10 mm steps (124 steps). Pieces whose span is outside `min_mm`–`max_mm` fail a
  check that suggests a `splice`.
- **`stock`** (whole bars, cut by you or a shop). Pieces are nested, each at its span (*2.3*),
  into the item's stock lengths, allowing `kerf_mm` per cut and `trim_mm` at each bar end (from
  `order.<item>`, else
  `defaults.cutting`, else a kerf of 3 and no trim; lengths in whole hundredths of a millimetre,
  so a fit never drifts; *2.3*):
  [first-fit decreasing](https://en.wikipedia.org/wiki/First-fit-decreasing_bin_packing) for each
  stock length, then each bar is moved down to the cheapest stock length that still holds its
  pieces, and the cheapest result wins (ties: fewer bars, then the longer offcut). The result
  minimises cost, not waste, which matters when lengths have different prices. Waste is reported
  per bar. The exact [cutting-stock](https://en.wikipedia.org/wiki/Cutting_stock_problem) search
  is out of v1 (review m16). *2.3* (zp): in both modes, offers that give no price (§3.2) still
  sell. A cut offer with a price is chosen before one without. In nesting, the fewest stock bars
  with no price come before the lowest cost, so they are used only for what no priced length holds.
  Such a bar has no `price_minor` ("no price"), and `cost_minor` leaves it out and is beside the
  count, `unpriced`. The pieces' lengths do not depend on a price.
  A **factory-drilled rail** (§4.7) keeps a factory end on every piece (*2.1*): each stock bar
  holds at most two of its pieces, one at each end, with no `trim_mm` at a factory end, and a piece
  that names `stock_mm` goes only into that length (G23).
  **v1 limit** (*2.3*, x4): each piece takes its whole span. Two parallel-cut pieces sawn one after
  the other could share an angled cut, the second taking only its long-point length; that makes a
  piece's length depend on its neighbour and on how each is turned, and an angled kerf
  kerf / cos θ, which first-fit decreasing over independent lengths cannot express. Common-line
  cutting is v1.1 or later.

**A piece's span** (*2.3*; gap X4, G38) is the length of straight stock it is cut from: its extent
along the axis, from end a's long point to end b's, each the farthest its end face reaches outward
over the box's corners (§4.5's box, as for `cut_mm`). It is what a piece is **ordered, billed and
nested at**, in both modes above, what chooses the cheapest cut offer, and what `min_mm`–`max_mm`
bound; the BOM's length adds it (§5.4). When the two cuts lean opposite ways (a trapezoid) or one
is square, both long points lie on one edge, and the span is the long-point length `cut_mm`. When
they lean the same way, the long points lie on opposite edges and the span is longer: for parallel
cuts at θ across a section w deep, by w · tan θ, so G38's brace, 1118.03 at its long point, takes
1138.03 of bar. A weldment cut list measures a member the same way, as the blank between two
planes square to its axis that holds both cuts (x4, its sources). A line with an angled end states
`span_mm` beside `centre_mm` and `short_mm`; a square-cut piece spans its `cut_mm`.

Identical pieces group into one line with a count: same item and option, same cut length and span
(*2.3*) to the quantum, same end cuts and the same machining. A piece and its end-for-end flip are
the same piece; the canonical orientation is the one whose sorted machining list compares first.

Every piece lists its machining **from a named end**, measured along the axis from that end's long
point, so a hole's distances from the two ends add up to the span, not to `cut_mm` where they
differ (*2.3*), the number a hole written from that end's cut gives (§4.4; *2.3*, review M3): "tap M8
at end a; Ø7 access hole 20 mm from end a on face +y; Ø9 hole in end b
along the axis, 10 off its centre" (an end hole, *2.3*, whose x turns over when the piece is turned end for
end); "Ø9.00 hole in end a at x 10.18, y 0.00 from the centre, 7.59° off square, exiting end b at
x -11.16, y 0.00, through" (one following a screw at an angle, *2.3*, its exit turning over with
it; the order names the service "hole Ø9.00 into an end, 7.59° off square, through"); "tap M16 in end a, at x −20.00, y −20.00 from the centre" (an end tap at a position, *2.3*,
whose x turns over the same way; an end's taps are listed by place). Identity compares machining by
where it physically is, whichever end or side it is named from (*2.3*). Rails also list E at each
end: a rail's holes are one record on the piece, its hole count, pitch and E at each end, E measured
along the box's centre line from each end face (*2.3*).

**Context is not cut** (*2.3*, gap X11; §4.4). A context bar gives no piece, so no line, no nesting,
no offer and no length check; nor does a context connection's piece cut from stock (a stud, a
sleeve). What the build machines on a context bar is on the machining sheet, made in place (§5.4).

### 5.4 BOM and order list (review B3, M7)

- **BOM**: every item and option with its quantity (bars: count and total length, each piece's
  span, the bar it takes, §5.3; *2.3*), grouped by
  kind, with mass (§3.5's authority rule; a bar's is its centre-line length times its mass per
  metre, each line rounded once; *2.3*) and price. Unplaced lines (§4.7) show their `why`; a line
  covered by a cost line (§4.11) names it instead of a price. An item with no mass is a `mass`
  warning, listed and left out of the totals.
- **Joint recipes** (§3.4; *2.3*) are listed apart, with their uses and connections, in no group
  and no total, with no mass; the order buys only what they bring.
- **Context** (§4.4; *2.3*, gap X11; call 81) is listed apart too, `context: [{ id, kind, item,
  name, opt }]` in id order (a bar, a part, or a butt's through body under its connection's id),
  and in Markdown and CSV, so a reader sees what was left out: in no group and no total, with no
  mass and so no `mass` warning. A context connection's hardware and recipes are not listed at
  all, since they are no member. The order list and the costs follow the BOM and the cut list, so
  context has no line, no price and no `placeholder` reason, and `cost()` and `mass()` leave it out.
- **Machining sheet** (*2.3*; M6): `alukit machining` lists every plate and bent angle the BOM
  counts, with its supplier, material, thickness, datum, outline or legs, blank and bend, and each
  hole from the datum and on the blank; bars are cross-referenced by their cut-list lines, *2.3*
  each with its machining in the cut list's words, where a hole in a bar's side names the face it
  is drilled from: the shop reads the sheet (after the round-4 acceptance; gap X9, call 59).
  Markdown or JSON; a flat CSV would repeat the part on every row. *2.3* (gap X11; call 82): what
  the build machines on a context bar (§4.4) is listed **in place**, `in_place: [{ bar, item, opt,
  ops, machining }]`, in the cut list's words from the bar's own ends (it is not cut, so not turned
  end for end): the ops written on it and those a built connection makes in it, a hole drilled in
  an existing beam to fix the frame to it. A context connection's own machining is there already,
  and not listed. In-place machining is no supplier's service, so it asks for no price.
- **Order list**, per supplier. Offers are chosen in this order:
  1. an explicit choice in the project's `order` map;
  2. otherwise the **cheapest cover**: for packs, the combination of pack sizes with the lowest
     cost that covers the quantity (an exact search bounded by the quantity; ties: less surplus,
     then fewer lines, then SKU order). 37 hammer screws sold in packs of 10 and 50 become the
     cheaper of 4 × 10 or 1 × 50. *2.3* (call 149): offers with a price in the project's currency
     come first, then those with no exchange rate, then those that give no price (§3.2), each only
     when none before it sells the item. An unknown price is never a cheap one;
  3. **kits only when chosen**, or when the item has no other offer. A chosen kit's contents are
     credited against the other needs, and any surplus is reported.
- Each line: SKU, name, options, quantity and unit (packs, bars, pieces), unit price on the
  project's basis, low/likely/high total (low and high from the offer's own range, else from a
  price band, §4.11), cut pieces and machining services. *2.3*: a line whose offer gives no price
  has no amount. No total, share or read date uses it, it counts in `unpriced`, and it is a
  `missing-price` (§5.5), so it is never counted as free. Services are priced
  from the supplier's `services.json`, or by a cost line that covers them; in v1 only by a cost
  line (§3.1, §4.11).
- Every output states the lock hash, the price basis and the oldest price read date: **the
  stamp** (*2.3*). Each output derived from a lock (the cut list, the BOM, the machining sheet,
  the order list, the costs and `derive --json`) states the lock's sha256, taken of its canonical
  text, so `shasum -a 256 alukit.lock.json` gives it: `lock` in JSON, a line "Derived from the
  lock …" in Markdown, a first `stamp` row in CSV. An output that carries prices also states the
  basis and the oldest read date of the prices it uses: the cut list, those of the offers it chose
  (each cut-to-length group's, each stock bar's); the order list, those of its priced lines; the
  costs, the order's. In JSON these are `price_basis`, `oldest_read` and `lock`, in that order; in
  CSV, `stamp` rows after the lock's, where the CSV has prices (the order list and the costs; the
  cut list's CSV gives none). The BOM, the machining sheet and the derived model carry no prices,
  so they state the lock alone, and `derive --select` keeps it as it keeps `schema`. The server's
  `/api/*` answers are the CLI's, byte for byte; the GLB carries the full stamp (§9). Called from
  code without a lock, an output states no lock, which keeps the hand goldens statements about the
  values: a test compares an output with its golden plus the stamp's lines. A revision stores each
  output with its stamp; `revision verify` compares a stored stamp field, and one the store does
  not have (an output saved before it was stamped) is not drift, since the revision's own stamp
  already covers the lock (§4.13).
- Output as Markdown, CSV or JSON.

### 5.5 Checks and what blocks the order (review M8)

| Check | What it catches | Default severity |
|---|---|---|
| Schema and references | invalid documents, missing items, cycles; two equally specific price bands; a line covered twice (§4.11) | error |
| Ends and connections | the validation column of §4.5, two providers, an undeclared angled cut, a chain of end providers, a station on a run's joint, a run not spliced in order; a `held_by` that does not hold, a connector position that falls off its end or face (*2.3*); an end hole whose screw leaves the block by a side, or whose wall breaks out of one; a screw into a butting end that meets a side face at an angle; a butting bar that goes into the body it bears on beyond the face (*2.3*, after acceptance run 4); a blind hole in the butting bar's side that does not reach its position; a connector in a fastener set whose mount's plane is not the joint's, or that has fastener sets of its own; a headed connector counted by `qty` above one (*2.3*, after the round-3 acceptance, X7, X8); a wrong or conflicting `connector_sides` entry, on the template alone and unless an error on the butt already explains it (§4.5). The reasons in the `connectors` records add no diagnostic (*2.3*, bc) | error |
| Ends and connections (*2.3*) | a butting end face that reaches past the face it bears on by more than the connector's `overhang_mm`, else `defaults.butt.overhang_mm`, else 0 (§4.5) | warn |
| Unconnected ends | a point shared by two or more bar ends with no connection; an end a provider claims is connected even when the claim fails, which is its own error (*2.3*, E1.2); *2.3* a free end that lies on another bar, on its face or inside it, where a butt through that bar would bear on it (§4.5, the default connection's rule; not an end a butt bears on, nor between two context bars): "b13.a lies on b3's +x face with no connection", or "runs 40 mm into b5, past its +x face" (review fixes, joins; call 123) | warn |
| Two bars in one place (*2.3*, re-check N5) | a bar standing where another of its section stands: on the same line, its design points the other's either way within `tol.len`, and the same body, its placed outline on the other's within the section's tolerance (§3.5); on the later id, naming the first: "b13 stands where b9 does: the same section on the same line, one body in one place, so the BOM counts it twice; remove one of them" ([xc](ux/recheck-fixes-core-decisions.md) 12; call 136) | warn |
| Fit | a connector that holds a joined bar in no way it may (§3.4, by role; *2.3*); a T-nut that does not fit its groove; a carriage on another rail system; a `face` with no contact; a head, nut or washer that bears on none of its face's material (*2.3*); a blind fastener whose grip lies outside its maker's range (*2.3*, §4.5) | error |
| Fit (*2.3*) | a head, nut or washer that bears on less than half of its annulus (§4.5, its seat) | warn |
| Fit (*2.3*) | a head, nut or washer whose item gives no bearing diameter, so its seats are not checked | info |
| Fit (*2.3*, F2b) | a butt connector's screw with no clearance hole and no groove to pass the through bar; under a groove's lips, a shank the opening does not pass, a head (and its T-nut seat) past the groove's depth, or a head wider than the chamber where it reaches (§4.5); *2.3* the same for a connector's own head, and a domed head (`rf_mm`) checked as its dome, not as a cylinder (after the round-3 acceptance, X8) | error |
| Fit (*2.3*, F2b) | a butt connector's screw whose item gives no bearing diameter, or no head height where it sits under a groove's lips (nor its T-nut seat a body height), so it is not checked | info |
| Machining (*2.3*, X5) | a tapped hole in a bar's face whose tap drill's circle lies more than half in a groove's opening: its thread has less than half its circle of wall (§4.5) | error |
| Machining (*2.3*) | two ops of one bar of the same kind and size at one place, one op made twice (§5.1): a requirement written once per screw, a splice whose studs have no positions, two ends that each pass a hole through one axis. Places compare as the cut list's identity does, a through hole by its axis. A tap into a bar's end on none of its section's cores (its centre more than `tol.len` from every core's): an end tap, a connector's in a butting or a through bar's end or a splice's, or a tapped end hole (a drilled one is not checked); the error names the bar, the end, the place and the nearest cores (*2.3*). A tap on a core its thread does not fit (the tap rule below): an M16 in an 80x80's Ø5 corner hole (*2.3*); a tapped end hole at an angle to the bar's axis, which runs across its cores (*2.3*). A hole on a bar's face off its piece: one of its circles (the drill along its depth, a counterbore's or countersink's mouth, a thread's major diameter) reaching more than `tol.len` past an end's cut face, exactly where the end is cut at an angle; written and generated holes alike, the error giving its distance from the cut (*2.3*, review M3; rm 6) | error |
| Machining (*2.3*) | a tap into the end of a bar whose section gives no core positions, so it is not checked: a `tslot`'s `bores` and a drawn section's `cores` give them (§3.5), a box section or one that lists none does not; a tap on a core whose thread is none of its labels and has no tap drill or 6H tolerance in AluKit (not metric, or a pitch over 2.5 mm), its place checked and its fit not | info |
| Lengths | cut length ≤ 0, outside the offer's range, a cut angle outside the supplier's service range | error |
| Rails | end distance E outside the rail's range; a factory end that is not square | error |
| Rails | a stock rail with no factory end named (§4.7) | warn |
| Frames | near-vertical bar without `up`; an end far from its face | warn |
| Project checks | `checks` | per check |
| Open items, placeholders | §4.12, §4.8 | handled by the order rules below |

**The tap rule** (*2.3*). Whether a tap fits the core it stands on is decided in this order
([notes](notes/section-cores.md) 7, 9):

1. **A thread among the core's `threads` fits it**: the vendor labels the core with it (§3.5), so
   it is sanctioned, formed or cut. A label matches a tap of the same metric diameter and pitch
   (`M5` is `M5x0.8`). So an M5 fits Forseti's 20-series Ø4.6 cores, which the vendor labels M5:
   4.6 is a forming tap's pre-hole, wider than a cut M5 allows.
2. **Any other thread is judged as a cut thread**, and fits when both hold:
   - **the core is no wider than the thread's largest minor diameter** in tolerance class 6H,
     the medium class for general-purpose tapped holes: ISO 724's basic minor diameter,
     D − 1.082532 P, plus ISO 965-3's T_D1 for the pitch. A wider core leaves a shallow thread.
     This is "the tap drill no smaller than the core" read with the thread's own tolerance: the
     tap drill AluKit uses (`tapDrill`, major minus pitch, the rule behind every tapped hole,
     §4.8) lies inside that tolerance, and shops round it to the drills they stock, so an M8's
     6.75 is drilled 6.8, the core of every 40x40 with an M8 centre, inside M8's 6.647 to 6.912;
   - **its tap drill is at most one pitch over the core**: a core may be drilled up to the tap
     drill, taking off half a pitch of wall on each side at most, a little under the thread's own
     depth. No section states the wall around its cores, so a tap that needs more was not made
     for that core (*inferred*; call 39).
3. **A thread that is no label and has no tap drill or 6H tolerance here** is not judged: an
   info, its place checked.

So an M16 fits a Ø13.7 core labelled M16 and also as a cut thread (drilled up 0.30 to 14.00); not
a Ø5 corner hole labelled M6 (as a cut thread, 14.00 is 9.00 over the core, its pitch 2); an M6
fits the Ø5; an M8 fits a Ø6.8 core with no label (the cart's), and does not fit a Ø13.7 (wider
than 6.912). An M5 in the 20x40 V-slot's Ø5, labelled M6 by its drawing, is a cut thread and an
error.

**Order rules.** Each has a name, can be set to `block`, `warn` or `off` in the project's
`order_rules`, and blocks only the suppliers it concerns:

| Rule | Default | Scope |
|---|---|---|
| `check-error` | block | the suppliers of the entities the check names; all suppliers for a check that names none |
| `open-item` | block | its `scope`, or all |
| `placeholder` | block | the group that holds its line: "unsourced", or the supplier it names (*2.3*) |
| `missing-price` (incl. no exchange rate; *2.3*: and an offer that gives no price, §3.2, "forseti:CA40-01, offer forseti:CA40-01-00: no price") | block | that supplier |
| `est-price` | block | that supplier |
| `out-of-stock` (as read) | block | that supplier |
| `option-not-sold` ("not sold with finish red"; with none chosen, "sold only with finish anodised or black; choose one", *2.3*) | block | that supplier |
| `stale-price` (older than 30 days before the order's date) | warn | that supplier |
| `no-connector` (butts that name no connector, while the project names no default butt connector: nothing is bought to join them; [polish](ux/polish-decisions.md) 1) | warn | the suppliers of the butted bars |
| `unconnected` (*2.3*: an unconnected end of the check, a corner's or one on a bar, quoted: nothing holds it and nothing is bought to; [rj](ux/review-fixes-joins-decisions.md) 9; call 124; its line alone, [xa](ux/recheck-fixes-app-decisions.md) 6) | warn | the suppliers of its bars |
| `coincident` (*2.3*: two bars in one place, the check's line alone: one bar bought too many; [xc](ux/recheck-fixes-core-decisions.md) 13; call 136) | warn | the suppliers of both bars |

The order list reports **READY** or **BLOCKED** per supplier, with every reason. `alukit order`
exits non-zero when any supplier is blocked, so an agent cannot hand over a blocked list by
skipping `alukit check`; `order` and `costs` run `alukit check`'s model checks before the rules,
so a failing check holds the order through `check-error`.

- **The order's date** (*2.3*): `as_of` (`--as-of`, default today) is what `stale-price` measures
  from, so the same project gives the same order on any day it is replayed with that date.
- **A placeholder** (*2.3*) holds only its own group, not every supplier, and an unpriced one adds
  no `missing-price` besides: draft 2's "its own line, under unsourced" missed a placeholder
  bought from a named supplier. A placeholder marked context (§4.4; *2.3*, gap X11) is not a part
  to buy, so it has no line and holds nothing.
- **Context** (*2.3*, gap X11; call 82) brings no order rule: it is in no line. A butt between
  context members (a context connection, §4.5) naming no connector is not a `butt-no-connector`
  note nor part of the `no-connector` warning, since nothing is to be bought to join an existing
  bench; a butt with a built member still is. The checks that read geometry read context as any
  member (covers, contacts, seats, a butt's face).
- **The cover does not avoid an out-of-stock offer**: the cheapest wins, and `out-of-stock` blocks
  until the project chooses another offer or switches the rule, since silently buying a dearer
  one would hide the cost (*2.3*).

**The problem list** (*2.3*; [s1](ux/s1-decisions.md) 8–13). `alukit problems` and
`GET /api/problems` give one list, `alukit.problems/1`, of what stands between the project and a
sound build and a sendable order, grouped by consequence: what blocks the order, then errors,
warnings and notes. It is made from the check's diagnostics and the order after the checks, at the
order's date, and judges nothing again: a diagnostic is one problem in its severity's group, an
order reason one problem over every supplier it holds, a `check-error` the error it repeats
(which then blocks), an open item the `open-item` reason it causes or a note. Each problem has a
title and a detail in plain words, keyed by its code or rule, the CLI's message as `raw`, its
targets, and its fixes, the likeliest first: a batch of commands applied as one step ("Set
anodised" on every bar that asks; "Join with the default butt"; "Release K1") or a form the app
opens (resolve an open item, set a price, update the lock, edit a param). The answer carries the
order's summary: `READY`, `BLOCKED` or `EMPTY`, and how many problems block it.

*2.3* (3D editing, E1.3; [e1](ux/e1-decisions.md) 7–9). **Every diagnostic code has its words**:
the codes are one list in the core (`DIAGNOSTIC_CODES`), a diagnostic carries no other, and the
titles are a map over that list, so a new code cannot be emitted without its title; no title reads
"A <code> problem". **An angled end not declared** reads "b13.a is cut at an angle it does not
declare", with the joint and its angle, and two fixes, "Cut it on the face" and "Cut it square",
each one `setBar` on the end's `cut`. **An open corner's fix is offered only when the default butt
would join it**, by the rule `autoConnect` applies (§4.5); otherwise the detail says why, so a fix
the list offers is never refused. *2.3* (review fixes, joins): an end on a bar reads "Open end:
b13.a lies on b3 with no connection" (or "runs into b5"), with the same fix; a pattern copy's open
end is joined at its template's end, whose copies follow (§4.7). With the order rule
`unconnected`, the problem is the check's and the order's at once ([rj](ux/review-fixes-joins-decisions.md) 8–10).
*2.3* (the re-check fixes; [xa](ux/recheck-fixes-app-decisions.md) 6, 7; call 139): the order's
reason quotes the check's line alone ("unconnected: b17.b lies on b4's -x face with no
connection"), since the rule already says what it is; **a `machining` problem is titled by what
is wrong**: "A hole off its piece at b5", "A tap with too little wall at b5", "A tap on no core",
"The same machining made twice at one place"; else "Machining to check". *2.3* (re-check fixes,
core; [xc](ux/recheck-fixes-core-decisions.md) 15; call 137): the title is keyed by the
diagnostic's `reason` (§5.1), never read from its words, so a check's wording can change and its
title stays; "Two bars in one place at b13" is one problem, the check's and the order's
(`coincident`, xc 14).

*2.3* (review M1; [rm](ux/review-fixes-machining-decisions.md) 1, 2; call 125). **A supplier's
unpriced machining reads as itself**: the order's "no price for N machining services" is "N
machining services on <item> have no price" (*2.3*, xc 15: from the reason's `services`,
`{ of, count }`, not its message), targeting the bars that carry them, its detail naming
the services and giving the cost line that prices them (`addCost` with `covers: { supplier,
services: true }`), with no fix, since costs have no app path (§8). **"Set a price" is offered
only for a project's own item**, the only price the app sets; a catalog item is priced in its
catalog. The app shows no fix disabled for a reason it does not give. *2.3* (zp): an offer that
gives no price reads "No price for <item>" from the reason's `offer`, its detail naming the offer
and what can be done: choose another offer, price it in its catalog and update the lock, or cover
it with a cost line.

## 6. Commands (the one edit path)

Every edit is a JSON command, `{ "cmd": "addBar", "args": {…} }`: a pure function from document
to document. Batches apply atomically. The UI, the CLI and agents use the same commands.

**Undo keeps the previous document** (review m1): documents are immutable and share structure, so
each step costs little and undo cannot be wrong. No command needs an inverse.

**A batch derives each state once** (*2.3*, review M6; [rm](ux/review-fixes-machining-decisions.md)
9–11; call 128). Since a state is immutable and derive pure, the commands of a batch share one
derive per state: a command that leaves the state as it found it (an `autoConnect` with nothing
to join) and the next one read the same derive, and `transform` hands on the derive of the state
its guard checked. The server gives a batch its snapshot's derive and keeps the batch's last for
the answer and the next snapshot (§7.1). A state whose lock pins what it names is looked at once.

| Group | Commands |
|---|---|
| Structure | `addNode` `moveNode` `addBar` `setBar` `moveEnd` (*2.3*) `transform` (*2.3*) `reverseBar` `splitBar` (optionally adding a `splice`, and the run) `addFrame` (*2.3*) `addRun` `setRun` `removeEntity` |
| Connections | `addConnection` `setConnection` `autoConnect` |
| Parts and patterns | `addPart` `setPart` `addPattern` `setPattern` `explodePattern` `mirror` `array` |
| Items | `addItem` `setItem` (project items) |
| Params and costs | `setParam` `addCost` `setCost` `setPriceBands` `chooseOffer` |
| Organising | `tag` `label` |
| Records | `addVariant` `setVariant` `addCheck` `addOpen` `resolveOpen` `addDecision` |
| Views | `saveView` |
| Lock | `lockUpdate` (a step in the log like any other) |
| Project (*2.3*) | `setProject` |

- `removeEntity` **refuses** when anything refers to the entity and lists the referrers;
  `cascade: true` removes them too and returns what it removed (review m10). A cascade removes a
  referrer, or drops the entity from a list that can lose a member down to its minimum (a run
  keeps two bars, a butt one end, a face two layers); it never rewrites a param, a default or an
  `order` choice, and refuses a pattern copy (skip or explode it instead) (*2.3*). Every
  reference counts, a plane's `normal` naming a bar included (*2.2*).
- The `set*` commands take an [RFC 7396](https://www.rfc-editor.org/rfc/rfc7396) merge patch:
  `null` removes a field (*2.3*); a list is replaced whole, so the app's hole rows send a bar's
  whole `ops` (*2.3*, [e4](ux/e4-decisions.md) 12). `{ "context": true }` on a bar or a placed
  part marks it context (§4.4) and `null` unmarks it; `setConnection` marks a butt's through body
  (*2.3*, gap X11). A command validates what it creates or changes, not the rest of the document,
  so an error elsewhere never blocks the edit that fixes it; `alukit check` judges the whole. An
  expression is checked against the params and, in a field whose schema names them
  (`exprNames`), the names that field binds besides: `bore` in a sleeve's `len_mm` (§4.5), and
  nowhere else (*2.3*, [e5](ux/e5-decisions.md) 29; every edit of a face joint with such a
  sleeve was refused before).
- **A butt's saved sides** (`connector_sides`, §4.5; *2.3*, bc; call 162) are set by
  `setConnection`, like any other field. Setting an end to `null` removes it, and setting the field
  to `null` removes it all. Only a plain `setConnection` that sets the last entry to `null` leaves
  `{}`: any other edit that removes the last entry, a cascade or a variant included, removes the
  field too.
  - **They follow their bar.** An entry moves with a bar only when its key is exactly end a or b of
    a bar that has an end in the butt's valid `ends`, and the key then follows that bar as `ends`
    does. Each valid side turns with the bar's section, its `across_mm` changes sign if that
    direction is reversed, and it keeps the form it was saved in. Only a valid face, with no
    `across_mm` or a finite one, can be changed. Any other key or side stays as written, and its
    bar is never looked up, so the schema can still refuse what is broken. An edit can list a joint
    whose only change is that a wrong entry's key followed its bar.
  - **A wrong entry is dropped** when its new key would be one of the butt's rewritten ends. A copy
    leaves it out and the original keeps it, but an edit in place, such as `splitBar`, removes it
    from the joint itself. If two wrong entries end up with the same key, the first one stays. The
    field goes with its last entry, but one that was already empty stays. Dropping an invalid entry
    drops its schema error too.
  - **Other edits:** a live pattern's copies, `array` and `explodePattern` keep the template's
    sides, under the copies' own ends. Turning the joint in the world leaves them as they are. So
    does changing only a bar's `roll_deg`, because a bar's faces turn with it. If a chosen side no
    longer fits, derive says so.
  - **A key for a bar that doesn't exist is a reference**, so any edit that writes the joint, or a
    copy of it, is refused with code `ref` at that key:
    `connector_sides/b9.a: there is no bar b9`. Setting that end or the whole field to `null`
    works, and so does setting every missing end to `null` in one `set`. Clearing several missing
    ends one at a time is refused, even in one batch, because the first command leaves another. So
    is removing only some of a missing end's sides. The errors' order isn't fixed.
- `autoConnect` takes `optional: true`, doing nothing where nothing butts, so the draw tool sends
  one per end without repeating §4.5's rule (*2.3*). *2.3* (the editing round, E1.2): it declares
  `cut: "angle"` on an angled end it makes, never over a cut the end declares, and lists those
  ends in its answer (`angled`); an end at a corner whose ends are all joined butts on the
  corner's through bar with a butt of its own (§4.5). Its rule is one function (`planJoin`), which
  the `unconnected` problem also asks before it offers its join ([e1](ux/e1-decisions.md) 1–6).
  *2.3* (review fixes, joins): an end that lies on a bar's face, or inside it, butts on that bar
  (§4.5; [rj](ux/review-fixes-joins-decisions.md) 7; call 123).
- **`setProject`** (*2.3*) takes a merge patch over `name`, `catalogs`, `currency`,
  `price_basis`, `fx`, `defaults` and `order_rules`, and answers the fields it changed. A catalog
  it adds must be a built-in id or a folder that resolves, symbolic links followed, inside the
  project (§7.2): a folder elsewhere stays a hand edit. One command may add a catalog and name its
  items, the default bar say: the new catalogs open before it runs ([s1](ux/s1-decisions.md) 4–6).
- **Every command describes what it did** (*2.3*), so a step reads in words: "add bar b12, joined
  at 1 end", "add bars b1, b2 and b3", "undo add point n2". The log keeps the command names as
  `what` beside the words, `text` ([s1](ux/s1-decisions.md) 7), and (*2.3*, the editing polish)
  each step's commands, `commands`, in canonical form: each `{ cmd, args }` with its arguments as
  its schema reads them, in the schema's key order, so the log replays with `alukit do` (§7.1;
  [pe](ux/polish-editing-decisions.md) 12, 13; call 113). *2.3* (the review's last items, n2;
  [rl](ux/review-last-items-decisions.md) 4; call 142): consecutive `set…` changes of the same
  fields are said once, "change the roll and anchor of b1, b2, b3 and b4" (one entity: "change
  b1's roll and anchor"), the ids bounded as every list of ids in words, "… b1, b2, b3 and 3
  more"; different changes are said apart, in the step's order.
- **`addFrame`** (*2.3*, D-UX-8) adds a box frame in one step: four posts, a base and a top ring
  (either may be left out), an optional shelf ring (its top face `shelf_mm` above the base), and a
  butt at every corner by the corner rule (§4.5), with the connector and count given or the
  project's. The size is the frame's outside: the footprint W × D from `at` and the height H, each
  bar's anchor putting its section inside, as the skill's worked example draws its table. With
  `params: true` it writes W, D and H as params and the frame's points from them, refusing when
  one of those names is taken. It is made of `setParam`, `addBar` and `autoConnect`, run in
  order inside it, so the corner rule stays in one place; it refuses a size that leaves a rail
  no length, and a shelf that is not between the rings ([s1](ux/s1-decisions.md) 20–23), and
  (*2.3*, after the integration) a frame with no item, neither given nor the project's default
  bar, whose bars would have no section and so no end to butt
  ([int](ux/integration-decisions.md) 26).
- **`moveEnd`** (*2.3*, after the UX redesign) moves one end of a bar along the bar's own axis,
  the other end staying put: to a design length (`len_mm`; an expression over params is kept on a
  bar along a world axis), a cut length (`cut_mm`, the end's own default plane taken after the
  move; over params, the design length is written as the cut plus what the ends add or take, so
  the param keeps driving the cut), by a distance (`by_mm`), or onto another bar (`to`: where the axis meets that bar's
  design line, or that bar's end). An end a node, a station or another bar's end holds, or that a
  butt lists among its butting ends, moves with `detach: true`, which writes it as coordinates and
  drops it from its butt (the butt goes with its last end); the through bar's own end at a corner
  moves without it. An end a pivot, miter, splice, a named `through_end` or its own plane sets is
  refused, and so is a move that would overwrite a coordinate a param drives, naming the param,
  or write a length over params where no coordinate can hold it.
  (*2.3*, after 3D editing E4) What holds an end is the providers that claim it (§4.5, as
  derive's claims list them), whether or not the joint derives: an end whose joint fails is held
  by it as by one that derives, and the refusal says the joint fails. An end two butts claim is
  dropped from both; one a fixing provider also claims is refused ([e4](ux/e4-decisions.md) 23,
  24; call 108).
  The app's end handles and length label send it followed by an `autoConnect` with `end`, so an
  end that lands on a bar joins it by the corner rule ([ends](ux/drag-ends-decisions.md) 9, 15).
- **`transform`** (*2.3*, after the UX redesign; the editing audit's E-UX-3 to E-UX-5) moves
  (`by: [dx, dy, dz]`, expressions kept) or turns (`rotate: { axis, deg, about }`, about a world
  axis through a point; `deg` and `about` are numbers, since a turn other than a quarter writes
  numbers and an expression angle would have nothing to keep), exactly one of the two, nodes,
  bars, runs, parts and patterns' templates as one step (a connection named moves a butt's through
  body), keeping each in the form it is written: an inline point moves, an expression keeping its params (`W` moved by 100 is
  `W + 100`, and the step's words say so; *2.3*, its constants folded, `H - 300` moved by −100
  being `H - 400`, §4.9); a node moves as `moveNode` moves it; a part on a
  station rides its bar, or, moved alone along it, changes `at_mm` (off it, it is refused); a part
  at a world pose moves its pose; a template moves and its copies follow. A quarter turn is exact
  and keeps expressions; another angle refuses a coordinate a param drives rather than write a
  number. What joins the moved set to the rest is `joined`'s: `follow` (the default) keeps every
  joint, a joined end of the rest sliding along its own bar to stay on a moved bar it bears on and
  a node shared with the rest moving with its users, and refuses a move that would still break a
  joint, naming it; `detach` takes the moved ends out of the connections that join them to the
  rest (a connection goes with its last end or layer) and writes the rest's ends that were written
  on the moved set as coordinates where they are. Its answer lists what moved, what followed (the
  rest's ends, and the parts on moved bars), what was freed and what was kept as an expression;
  a dry run adds the cut lengths that move and what is removed ([move](ux/drag-ends-decisions.md)
  1–9). It moves whole entities: a bar in the set moves both its ends, so it does not stretch; a
  bar joined to the set stretches by following (*2.3*, the editing round's integration).
  *2.3* (the editing polish): **a bar end in `ids` (`b5.b`) moves alone**, by `by`, its bar's
  other end staying, so the bar stretches, as AutoCAD's STRETCH moves the endpoints inside a
  crossing window: kept in its form as any point (a node moves as `moveNode` moves it, a free
  length takes up a move along its direction and refuses one across it), off the bar's axis too.
  An end named with its bar is the bar, and both ends are the bar; a turn refuses an end. The end
  belongs to the moved set, so a joint between it and what moves is kept and one with the rest is
  followed or freed by `joined`; a stretched bar carries the ends that bear on it only when its
  line moves. The answer lists the ends (`stretched`) and the words say "stretching b5"
  ([pe](ux/polish-editing-decisions.md) 4–7; calls 110, 111). The app's Move, Rotate, Align and
  a part's slide send it, followed by an `autoConnect` at each moved end (the first 24: both ends
  of each bar moved whole, then the ends stretched) (§8); *2.3* (review M6), Move leaves out the
  ends no join can take.
- **`mirror`** (§4.7; *2.3*, the editing polish) copies entities as their image in a plane square
  to a world axis. **A reference to a bar outside the set lands on the bar at its image**: the
  bar itself when the plane maps it onto itself, else an existing bar of the same section whose
  design points, frame and box are the image's within `tol.len`, so a bracket on one leg mirrored
  alone lands on the opposite leg, at the mirrored station and face; a station part, a bar end
  on a station, a butt's through bar, an end named as a point and an end plane's face alike. A
  station measured from a cut lands only on a bar cut there as the image is. Where no bar stands
  at the image it is refused, saying so ("p1/on: b1 is not mirrored, and no bar stands at its
  image across x = 400; include b1"), as it is where a bar on the image's line is not its image,
  or two bars stand there. The answer names the bars landed on (`onto`), and the words end
  "on b2" ([pe](ux/polish-editing-decisions.md) 8–11; call 112).
  *2.3* (review fixes, joins; [rj](ux/review-fixes-joins-decisions.md) 4; call 121): **the set's
  own joints come with it** (§4.7's own joints: those that claim only the mirrored bars' ends),
  their members outside the set landed on the bars at their images, so a brace butted on two
  posts mirrors as a brace butted on the opposite two, cut as the brace. A joint whose member has
  no image is left out, and the image's ends it claimed are named in the answer (`open`) and the
  words ("b14.a and b14.b left open"); `joined` gives each connection made and the bar it joins
  to. `array` and `explodePattern` copy the own joints of the bars they copy, as derive's
  patterns do, and `array` answers `joined` too (rj 3).
  *2.3* (re-check fixes, core; [xc](ux/recheck-fixes-core-decisions.md) 4–6, 9–11, 16; call
  136): **a refusal's advice is tried before it is given**: "include b1" is said only when the
  mirror with b1 goes through; it names every bar that inclusion needs in turn ("include b13 and
  b1"), and where including one is refused for another reason the refusal says so instead
  ("mirroring b1 with it is refused too: …"). **No twin**: a bar of the set whose image already
  stands, itself (a plane through its axis) or another bar of the same section and placement, is
  not copied; references land on it, the answer names it (`there`: `{ "b9": "b9" }`) and the
  words say "b9 is its own image" or "b11's image is b12". A mirror that would make nothing is
  refused, as is one whose bar at its image lacks its holes' images (a mirror adds no hole to a
  bar). **The ends left open are the step's to say**: an end any command of the step joins (an
  `autoConnect` after the mirror) is not said to be open, so the words read "mirror b13, making
  b14, joined at 2 ends", and "b14.b left open" only for an end nothing in the step joins.
  `autoConnect` answers the through bar's own end at a corner, which its butt covers (`covers`).
- **A copy of its own** (*2.3*, the review's last items, m2;
  [rl](ux/review-last-items-decisions.md) 1–3; call 141): what `array`, `mirror` and
  `explodePattern` make keeps every field of its original but its label, which takes the name's
  first free number from 2, written " (n)": b13's copy is "top rail, front (2)", the next
  "top rail, front (3)", a copy of "(2)" the name's next free number; a number that is part of the
  name ("rail 4040") stays the name's. Numbers are counted over every labelled entity. It keeps its
  tags, which have no kind, so a tag that places the original (`top`) follows it as one that says
  what it is (`leg`) does; `array` and `mirror` answer each copy's tags (`tagged`), their words say
  "tagged top" after what they made, and the app's previews and `alukit do`'s line say it, so the person drops a tag in
  one step. A live pattern's copies are instances, named by their ids (§4.7); `splitBar`'s pieces
  are one member, both keeping its label and tags.
- **A dry run** (*2.3*) applies a batch and derives it, and writes, logs and broadcasts nothing.
  It answers as the step would, with what it would do to what is derived: the bars whose cut
  moves (`cuts`, before and after), the bars it adds with their cuts, the parts it adds (`parts`,
  *2.3*, E1.6: each one's item, the bar and the distance from its design point A for a part on a
  station, and its origin; or the quantity of a part counted, not placed), what it removes, and
  the ends it claims. An `explodePattern` answers which drawn copy each new entity is
  (`info.copies`, `b26@2` → its entity), so a preview does not draw the copies twice (*2.3*,
  [e1](ux/e1-decisions.md) 17). The server runs it in its queue, against the revision after every step before it
  ([s1](ux/s1-decisions.md) 14–16).
- Every answer returns the new revision, the ids each command created, and diagnostics that name
  entities (review m2). A refusal is `{ code, message, entity?, field?, refs? }`; a command never
  throws.

Agents work at this level of meaning, so they never compute cut lengths by hand.

## 7. Agent interface

### 7.1 The server owns the document (review M1)

`alukit serve <dir>` runs one server per project (`node:http`, bound to `127.0.0.1`).

- It holds the document and its lock in memory with **one command queue**. Each step writes the
  lock, then the document, each atomically (temporary file, fsync, rename), and increments a
  revision counter.
- **Tabs and the CLI are both clients**: `POST /api/commands { baseRev, commands, source, id }`.
  `id` makes a retry harmless (the server remembers recent ids and their answers). `baseRev` is
  advisory: commands are semantic and apply to the current revision, and the answer lists the
  revisions in between and their sources; `--strict` turns a stale `baseRev` into an error.
- The server broadcasts each revision over an event stream; a client that misses one refetches.
- **A tab holds no unsaved state.** A drag is a local preview, committed as one command on
  release.
- **The undo log is the server's**: one line for all sources, each step tagged (`ui`,
  `cli:<name>`, `agent:<name>`, `file`). A client may send `ui`, `cli`, `cli:<name>` or
  `agent:<name>`; `file` is the watcher's alone (*2.3*). The CLI's `--as <name>` is
  `cli:<name>`, and `--as agent:<name>` that agent (*2.3*). Each step in the log and in its event
  carries its words, `text`, beside its commands' names, `what` (*2.3*, §6). Undo pops the latest step, whoever made
  it, and names it; redo applies again the last one taken back; `alukit log` shows what happened
  and what was undone. The log lives as long as the server process; git keeps the rest, so
  `undo`, `redo` and `log` need a running server and say so without one (*2.3*). *2.3* (the
  editing polish): a step's entry in the log (`alukit log --json`, `GET /api/log`) also keeps its
  commands in canonical form (§6), which `alukit do` replays: a session is replayed from the log
  by `alukit do` for each step, `alukit undo` and `alukit redo` for theirs, which keep none (`of`
  names the step), or by the steps still in effect alone; a file edit keeps none, since no
  command made it. They live in memory only, behind the same token as the document (§7.2), and
  neither the event stream nor a command's answer (`between`) carries them
  ([pe](ux/polish-editing-decisions.md) 12, 13; call 113).
- **A step** is applied, its files written (lock, then document, only those whose canonical text
  changed), then committed to the history and broadcast (*2.3*). A failed write leaves no step
  and makes the project read-only with the error. Every change in the queue first reads the files
  itself, so a direct edit the watcher has not reported yet becomes a step before it and is never
  written over.
- **A direct file edit** is read by the watcher (`fs.watch` plus a 1 s stat poll; the server's own
  writes are recognised by hash). If valid, it enters the log as one `file` step, taken in as
  written (§2); an edit equal to the current state's canonical text is no step (*2.3*). If not, the
  project goes **read-only**: every client shows why, commands are refused, until the file is
  valid again or someone chooses "restore last good". Restore keeps what it writes over first,
  each file that differs from the state it restores, as `.alukit/rejected/<UTC time>.json` (the
  lock as `….lock.json`), and its answer names them (*2.3*, D-UX-15). **Valid** means strict JSON (§2) that
  validates against the document's schema, and a lock, if present, against the lock's (*2.3*); a
  dangling reference or a bar that does not derive is a diagnostic, not invalidity (principle 8).
- **`alukit serve` refuses to start on invalid files** and lists the problems, since there is no
  last good state to restore (*2.3*). While it runs, the server holds `.alukit/edit.lock`, so no
  headless process can write between its read and its write.
- **With no server running**, the CLI runs the same core in-process under `.alukit/edit.lock`,
  created exclusively and holding a pid and a start time, so a crashed holder is detected. A held
  lock refuses at once, naming its holder (*2.3*).
- The CLI finds a server through `.alukit/owner.json` (port, pid, start time, token), and trusts
  it only when its process is alive and the server answers for this folder with that token
  (*2.3*).
- **Every derived answer takes `?variant=<name>`** as the CLI takes `--variant` (*2.3*): the
  model, the outputs, the checks and the GLB export, so the same variant gives the same bytes from
  either. `GET /api/order` and `/api/costs` take `?as_of=` as the CLI takes `--as-of`, and answer
  what `alukit order` and `alukit costs --format json` print, byte for byte. Revisions are listed,
  saved and verified through the server (§4.13). `GET /api/problems` takes both and answers what
  `alukit problems --json` prints (*2.3*, §5.5).
- **A dry run** (*2.3*, §6) is `dryRun: true` on `POST /api/commands`: it is queued like a step
  and answers `alukit.do/1` with `dry: true`, but nothing is written, logged or broadcast, and no
  `id` is remembered.
- **A corner's arrangements** (*2.3*, §4.5, §8) are `GET /api/arrangements?at=x,y,z`, any number
  of `at` and optionally `rule`: for each corner rule, the batch that takes the corners' butts out
  and joins each corner by that rule, run as one dry run, with each corner's through bar and
  butting ends and the dry run's effects. The rules share the catalogs, the butts taken out and
  the derive of what that leaves, so four rules cost about one dry run and a third (measured: 244
  against 670 ms for four dry runs on 1,018 bars; [integration](ux/integration-decisions.md)
  13–17). Then, *2.3* (E1.4), for each of a miter and a splice (`joints`; `rule=miter`,
  `rule=splice`): at a corner of two ends, the batch that takes the corner's joint out and adds that
  joint of its two ends, from the same state, with its effects; or why not: a corner that is not two
  ends, or the error derive gives the joint there, in its words. A corner names its miter or
  splice (`joints`) beside its butts. It answers what `alukit arrangements --json` prints.
- **`GET /api/query?select=<selector>`** (*2.3*, the editing round, E2.2) answers the ids
  `alukit query` selects, in id order and unbounded, over the document and the derived model of
  the variant asked (`{ ok, rev, selector, ids }`, or a 400 with the selector's error). The app's
  selection verbs (similar, the same tags, connected, the whole assembly) ask it, so one grammar
  serves the CLI, the server and the app ([e2](ux/e2-decisions.md) 5).
- **`GET /api/catalog`** lists the built-in catalogs besides the project's (*2.3*): each one's id,
  name, item and bar counts, and whether it sells T-slot profile, so the app adds one by name.
- **Pictures** (*2.3*; cp 11, 15). A catalog list's entries and an item's card say what its photo
  shows (`photo`: its version, `shows`, and the options it shows when the others' photos differ)
  and what it is drawn from without one (`figure`). **`GET /api/catalog/picture?id=…&v=…`** answers
  the photo of a live item of a built-in catalog, found by the id through the manifest (§3.1),
  never by a path. Call 155.

Two paths keep a tab and the file in step, the event stream and the watcher; draft 1 had four
(review m16).

### 7.2 Protecting the local server (review M2, n4)

A page in the same browser can send requests to `127.0.0.1`, or reach it by DNS rebinding; Vite
had this class of bug ([GHSA-vg6x-rcgg-rjx6](https://github.com/vitejs/vite/security/advisories/GHSA-vg6x-rcgg-rjx6)).

- **A random 256-bit token per server start**, written to `.alukit/owner.json` (mode 0600).
  `serve` opens `http://127.0.0.1:<port>/#t=<token>`: a fragment never reaches a server or a
  `Referer`. The app moves it to `sessionStorage`, clears it from the address bar, and sends it as
  an `Authorization` header on every `/api` request.
- **The event stream is read with `fetch`** ([streams](https://developer.mozilla.org/en-US/docs/Web/API/Streams_API/Using_readable_streams)),
  not `EventSource`, so it carries the header too. It keeps the
  [SSE](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events)
  wire format. Browsers allow 6 HTTP/1.1 connections per host; one server and port per project
  keeps that harmless.
- **`Host`** must be `127.0.0.1:<port>` or `localhost:<port>`. **`Origin`**, when present, must
  be the server's own. Both are checked on every request, static files included, so a rebinding
  page gets nothing, not even the app (*2.3*). Bodies must be `application/json`. No CORS headers
  are sent.
- **Defence in depth** (*2.3*). The token is compared in constant time. `Sec-Fetch-Site`, when
  present on `/api`, must be `same-origin` or `none` (a `no-cors` request carries no `Origin`).
  Every answer carries a CSP (own scripts and connections only, `frame-ancestors 'none'`),
  `X-Frame-Options: DENY`, `nosniff` and `Referrer-Policy: no-referrer`; API answers are
  `no-store`, except a photo asked for by its version, below (*2.3*). `GET /api/health` is the one `/api` path without the token: a liveness probe, it
  answers `{ "ok": true }` and nothing about the project.
- **Photos** (*2.3*; cp 11–13). An `<img>` cannot send the token, so the app fetches a photo with
  the header and shows it from a `blob:` URL, which the CSP allows: the token is in no address or
  cookie. A photo's file is untrusted. Its place comes from its hash alone, and it is opened without
  following a link and checked each time against the manifest's size and hash and a WebP's header;
  anything else is a 404. With its version the answer is `private, immutable` with
  `Vary: Authorization`, so the browser keeps it for this token alone; without one it is `no-store`.
- **Paths**: every path in a request resolves (with symlinks) inside the project folder, or is
  refused. The server writes only inside the project; for an output elsewhere, the CLI receives
  the bytes and writes them itself.

### 7.3 CLI (review m2, m5)

`alukit`, Node, the same core library. `--json` gives machine output; `--as <name>` tags the
source in the log.

| Command | Does |
|---|---|
| `alukit new <dir>` | creates a project, its lock, and a `.gitignore` line for `.alukit/`; when no catalog it names sells T-slot profile, a notice names the built-in ones that do (*2.3*, D-UX-7) |
| `alukit serve <dir>` | runs the project's server and opens the tab |
| `alukit check <dir> [--frozen]` | validates, derives and runs the checks; non-zero exit on an error |
| `alukit problems <dir> [--variant v] [--as-of d] [--json]` (*2.3*) | the problem list (§5.5); non-zero exit when one blocks the order or is an error |
| `alukit arrangements <dir> --at x,y,z [--at …] [--rule r]… [--json]` (*2.3*) | a corner's arrangements (§7.1, §8): per corner rule, the bar that runs through, the cut lengths that move and the batch that applies it, or why the rule is refused; then a miter's and a splice's, or why derive refuses each (`--rule miter`, `--rule splice`; E1.4); writes nothing; exit 1 when the project cannot be read |
| `alukit cutlist` / `bom` / `machining` / `order` / `costs <dir> [--variant v] [--format md\|csv\|json]` | the outputs; `machining` (*2.3*) has no CSV; `order` and `costs` take `--as-of YYYY-MM-DD` (*2.3*); `order` exits non-zero when blocked |
| `alukit derive <dir> --json [--select <paths>]` | the derived model, for report builders (`alukit.derived/1`, with its own JSON Schema). `--select` (*2.3*) takes dotted paths, `*` for every member, commas to merge (`bars.*.cut_mm,params`), and keeps the model's shape; a path the model lacks is an error. *2.3* (bc; call 165): `connectors` is always there, even when it's empty, after `recipes` (when there are any) and before `diagnostics`. It says where each butt's connectors stand, or why they don't (§4.5). `alukit derive <dir> --json --select connectors` prints that list. As with any `--select`, it also keeps `schema`, `variant` and `lock`, when the model has them. A record's id, `<connection>.k<n>`, can change when a side is chosen, so nothing should store it |
| `alukit query <dir> <selector> [--fields a,b] [--limit n] [--summary]` | e.g. `tag:leg`, `b7`, `connections of b2`; bounded output for an agent's context. *2.3* (E1.5): `like:b1`, the entities of b1's kind with its item and options (a bar's or part's as derived, a connection's of its type too), and `like:b1 by tag`, those carrying every tag b1 carries (E2.2); `connected:b1,c3`, the bars a connection joins to them (through bar, ends, base, layers, a run's bars), and `connected*:b1`, the whole assembly they belong to; the app's "select similar" and "select connected" read the same functions (`similarTo`, `connectedTo` in `src/core/query.ts`) |
| `alukit do <dir> -f batch.json` (or `-f -` for stdin) | edits from a file or stdin, one process per batch; inline JSON also works. `--dry-run` (*2.3*) says what the batch would do and writes nothing (§6) |
| `alukit add bar --item … --a n1 --b 0,0,900`, … | sugar over `do`; `alukit add frame <dir> --size W,D,H` (*2.3*) is `addFrame` (§6) |
| `alukit move <dir> --ids b3,b4 --by dx,dy,dz [--detach]` / `alukit rotate <dir> --ids … --axis z --deg 90 --about x,y,z [--detach]` (*2.3*) | sugar over `do` for one `transform` (§6); `--by` takes expressions; `--dry-run` writes nothing; *2.3* (the editing polish): a bar end in `--ids` (`b5.b`) moves alone, its bar stretching |
| `alukit log` / `alukit undo` / `alukit redo` | the server's log; undo the latest step; redo the last one undone (*2.3*: all three need a running server; *2.3*, the editing polish: `log --json` gives each step's commands, which `alukit do` replays) |
| `alukit lock update <dir> [--item id] [--dry-run]` | §4.13 |
| `alukit fmt <dir> [--check]` | canonical form |
| `alukit diff <a> <b>` | files, `git:<ref>:<path>`, revisions (`rev:<name>`) or variants; each side with its own lock |
| `alukit revision save "<name>"` / `list` / `show <name>` / `verify <name>` | §4.13 |
| `alukit snapshot <dir> --view iso [--size 1600x1000] [--theme dark\|light] -o shot.png` | lets an agent see what it built; dark unless `--theme light` (*2.3*, D-UX-21) |
| `alukit export glb <dir> -o x.glb` | §9 |
| `alukit catalog search\|show\|check\|schema\|import <…>` | catalog work. `search` (*2.3*) ranks as the app's browser does and prints 20 items unless `--limit` (200 at most): an exact id or code, a code prefix, then a bar whose own section is the size the query writes (`40x40`, either way round), then whole words; `--prefer <kind>` ranks that kind first within each; each item gives its `from` price, the lowest regular one, per metre when sold by length, else per unit (*2.3*), or `no_price` when it is sold but no offer gives a price (*2.3*, zp); `schema` prints a catalog file's JSON Schema; `import forseti` runs the Python importer on a shop snapshot and the catalogue PDF, says what is missing instead of half-running, and reads the network only with `--fetch` |
| `alukit skill install` | links the skill into `~/.claude/skills/` |

**Snapshots** always render in headless Chromium through Playwright, from a fresh page on the
project's server (an ephemeral one if none runs), at a named view. One code path, and it never
depends on the user's camera, selection or a hidden tab. (The build follows this; rendering in an
open tab instead was considered and is an open call, call 34.)

### 7.4 Schemas (review m3)

`alukit.json` validates against a JSON Schema generated from the Zod schemas with
`z.toJSONSchema(schema, { io: "input" })` ([Zod](https://zod.dev/json-schema)), so fields with
defaults are optional for a writer. Zod drops refinements from the export and throws on
transforms (*verified by review 1, Zod 4.6.7*), so cross-reference rules live in `alukit check`,
and the skill says so. `derive --json` has its own schema field and JSON Schema; it is a contract
for report builders.

### 7.5 Skill

`skills/alukit/SKILL.md` documents the format, the commands and the conventions. Its command
reference is **generated from the command schemas**, so it cannot go stale, and its worked example
(a work table from the `forseti` catalog, ending with a snapshot) runs as a test, every command as
written (*2.3*). It says that a
project's own bars and connectors (a pad strip, a fastening recipe) go in a project-local catalog
by path (§3.1, §4.8). `alukit skill install`
links it into `~/.claude/skills/`, so it works from any repo, including the ones where projects
live. An MCP server comes only if the CLI proves insufficient (review m2).

## 8. Viewer and UI

*2.3*: the UX redesign ([`ux/plan.md`](ux/plan.md)) rebuilt the app in five streams and an
integration pass. This section states the result; the stream notes keep the detail and the
measurements, cited by decision number: [s2](ux/s2-decisions.md) (the shell),
[s3](ux/s3-decisions.md) (the 3D view), [s4](ux/s4-decisions.md) (the visual system and the
sheets), [s5](ux/s5-decisions.md) (the tools and the inspector) and
[int](ux/integration-decisions.md). D-UX-n are the plan's decisions.

*2.3*, the 3D editing round: the [editing audit](ux/editing-audit.md) found that once something
existed the view could not change it, and planned six streams to close the gap (its decisions are
E-UX-n). Their notes: [ends and move](ux/drag-ends-decisions.md) (the end handles, the length
label, the Move tool), [e0](ux/e0-decisions.md) (the shared contracts), [e1](ux/e1-decisions.md)
(the core and the CLI), [e2](ux/e2-decisions.md) (selection, visibility, the menu, navigation),
[e3](ux/e3-decisions.md) (transform and copy), [e4](ux/e4-decisions.md) (bars and ends),
[e5](ux/e5-decisions.md) (connections, patterns, parts), and [x11](notes/x11.md) for context.
The interfaces and their owners are in [`ux/contracts.md`](ux/contracts.md); the round's
acceptance scenarios, scripted, are `tests/e2e/editing.spec.ts`, with what they found in
[`ux/integration-editing.md`](ux/integration-editing.md).

### Layout

| Area | Holds |
|---|---|
| Top bar | the Project menu (settings, revisions, Export GLB, help, the start card), the variant shown, undo and redo naming whose step they take back, the order's readiness, the revision ("Saved as …" or "Not saved"), the theme and help (*2.3*). The read-only banner is a bar of its own under it (*2.3*) |
| Left | the parts bin over the outline (*2.3*). The bin holds what is armed, the items the project uses, and those pinned or armed lately; the outline is one tree of bars, joints by corner, parts, patterns, runs and points, by kind or by tag, each row in words with its problem mark. The catalog browser (vendor › kind › family, search, item cards with a picture (*2.3*), fidelity and key data; options and offers) opens wide over the left column and the viewport (`/`; *2.3*). *2.3* (zp): a price that is not given reads "no price" in a row, the card and the start card, never 0.00 |
| Centre | the 3D viewport: perspective or orthographic, standard views (iso, top, front, side; *2.3*: and the gizmo's six ends), a section clipping plane, the ground. *2.3*: the tool rail on its left edge, the view controls on top, the command bar at its foot while a tool is active, and the status bar under it |
| Right | the active tool's form (Connect, Pattern, the box frame), then the inspector (*2.3*): the selection's header with its edit buttons, its properties, edited in place (below, The inspector); a corner's arrangements; with nothing selected, the project panel (First steps, the project's summary, its params). Every number has a provenance popover; derived values (cut length, end angles, mass, price) are computed, never typed |
| Bottom | the sheets (*2.3*): Cut list · BOM · Machining · Order & costs · Problems · Records, each tab with its badge. The checks and open items are in Problems, the decisions and the log in Records, the params in the project panel. `T` collapses them, `Shift+T` maximizes them over the viewport, which keeps its size under them |

As built (*2.3*):

- **A step reads as "who: what"** (s2 12–15). Undo names the step it takes back ("Undo · claude:
  add bar b35") and asks once before taking back another source's step (D-UX-14); the app says
  "Step n" where the CLI and JSON keep `rev` (D-UX-20). Another source's step shows a toast with
  Show and Undo it, a pulse in the scene and a "new" mark in the outline; the person's own step
  gets a toast only when it changed more than it made (a cut moved, something removed). A refusal
  shows where it happened: under the form that sent it, else in a toast with its whole text.
- **Readiness** is one signal, the problem list's (§5.5): the top bar's pill (Ready to order,
  Blocked · n things to resolve, Nothing to order) opens Order & costs (D-UX-3; s2 16).
- **The variant switch** shows only when the document has variants, its first entry the default
  (or "as written"). Every view derives the variant shown: the model, the sheets, the export.
  Edits still go to the document as written, since a variant is a derivation of it (§4.10), and a
  strip says so while a variant other than the default is shown (D-UX-19; s2 17); a point drawn
  on a variant's geometry is stored as the numbers it snapped to.
- **The revision** reads "Saved as <name>" when a saved revision's content hash equals the current
  state's, else "Not saved"; its panel saves one and verifies any (§4.13). **Export** writes the
  GLB of the variant shown, the CLI's bytes.
- **The section plane** is square to X, Y or Z, moved by a slider across the model's extent, and
  hides one side. It is a view setting, like the camera: no step, and picks and snaps ignore what
  it hides.
- **The catalog browser** shows the catalogs the document names (and items the lock pins that no
  named catalog holds), and the project's own items under the vendor `project`, read only. A
  family is a bar's system or shape, a part's subtype, a carriage's rail system, a generic item's
  category. A bar of the size a query writes ranks first, the kinds follow the active tool, and a
  card arms its item, adds it to the bin, replaces the selection's item, or makes it the default
  bar (s1 3; s2 6).
- **Every item has a picture** (*2.3*; cp 12–20): its photo, else a drawing from its own data, else
  its kind's symbol with "no picture"; a photo that does not load counts as none. The list
  shows it at 56 px, whole, in a box of its full size from the start, and fetches only the photos
  near its window, four at a time. Beside the name the picture is decorative, and the row says
  "product photo", "drawing", "drawn as its box" or "no picture"; only this item's own photo needs
  no word. A connector's drawing says "drawn from its sizes", "drawn with some sizes estimated",
  "only its head is drawn" (then ", some sizes estimated" when they are) or "drawn as its box"
  (*2.3*, bc). A bar keeps its section there, and its card shows its photo, or a piece of it, beside
  the section. The card shows the picture at 160 px, with a caption and a text alternative: "Photo
  of this item.", or "The shop's photo for this product. It may show another size, colour or
  version". A photo says neither how many you get nor what comes with it, and the source often
  does not say either, so each photo's caption adds that it may show more or less than you get. A
  drawing's caption says how exact it is. It is a shaded SVG computed from only the
  lengths the data gives, with no WebGL, context or shader program. A connector that can be drawn
  (§3.4) has one too, made from the same shape as in the 3D view; a pin's shows its head alone
  (*2.3*, bc). A photo is on white in both themes, and a drawing's outline is at least 3:1 on its ground. The
  start card keeps its sections; the bin and the sheets keep their colour swatches, which are not
  pictures. Calls 156–158.
- **The sheets** settle on the revision the scene shows; Order & costs and Machining fetch when
  shown, keeping an older answer dimmed until the new one arrives, and say what the CLI says. One
  table system: a row hovers and selects what it names, and "Selection only" filters every sheet
  by the selection (s4). Open items, params and decisions edit through one command batch each, so
  undo takes an edit back as one step. An empty project's sheets start collapsed and open once,
  on the cut list, when there is something to cut (s2 3).
- **Show** selects what a problem or a row names, frames it keeping the camera's direction,
  pulses it and opens its outline rows; for a problem it dims the rest until `Esc` (s2 4, 22; s3
  14, 16, 30).
- **The start card**, on an empty project: the catalogs and the currency, and three ways in, a
  box frame, the first bar (a size, a profile of that size, its finish, written as `defaults.bar`
  in one step) and the skill's example as one step (D-UX-6, D-UX-25; s2 7–10). **Project
  settings** save as one `setProject` and list the built-in catalogs the project does not name,
  to add by name (s2 11; int 20–22).
- **Keys** (*2.3*, the editing round): **every edit is an action in one registry** (E-UX-1): an
  id, a title, a group, its keys, a `when` that answers true or why it cannot run now, and what it
  does. The context menu, the keys, the help, the selection header's buttons and the inspector's
  action row all read it, so no edit exists only as a key or only as a button. A key holds
  exactly the modifiers it names (Ctrl or Cmd, Shift, Alt; a symbol carries its own Shift), so H
  and Shift+H are two keys; a key whose action cannot run now is left to the next handler; two
  actions never share a key in one scope. An Alt key is matched by the key's position where Alt
  composes a character (Option+H on a Mac types ˙). The help lists each action's keys under its
  group, then the keys a gesture or a tool describes; single-key shortcuts can be turned off
  (WCAG 2.1.4; s2 20, 21; s5 24; e0 4–9; e2 15). Calls 78, 79.
- **The look** (s4): design tokens for a dark and a light theme, the light one when the system
  asks unless chosen (snapshots dark; D-UX-21); IBM Plex bundled as files under the CSP
  (D-UX-22); numbers in the CLI's digits, thousands grouped with a narrow space, units in the
  column head. *2.3* The inspector's lists are in its text, as its inputs and buttons are, so they
  grow with the text tokens (call 173).
- **Read-only** lists every error with its entity and field, and a did-you-mean for a field the
  format does not know; restore asks first and names the copy it keeps (D-UX-15; s2 23, 24).
- **Code loading** (int 1–12, 28–32; *2.3*): until a frame has drawn the model, the page loads the
  app and three.js, in three chunks, with no Zod in them. It then loads the inspector's fields, in
  one more, which something selected before that draw asks for sooner. The app's own chunk has
  the inspector's shell: what is selected, its actions and its problems show at once, and the
  fields then fill their place below, marked as busy until they do. Each sheet but the cut list,
  project settings, the corner inspector, the example and the schema behind did-you-mean load
  when they are first needed. Every chunk comes from the server's origin under its
  `default-src 'self'`. A part that does not load says so, with **Try again** beside the advice
  to reload the page. A build fails if one of its JavaScript files is over 500,000 bytes.
- **v1 limits**: what the editing round left for later is listed at the end of this section
  (*2.3*). Draft 2.3's earlier limits, that the inspector edits no face or pivot connection and
  that no bar end or node can be moved, are lifted: every connection's fields edit (below, The
  inspector), a bar end drags by its handle, and a node moves by its fields or with Move. §7.1's
  rule for a drag holds throughout: a local preview, committed as one step on release.

### Selecting, the menu and the view's state

*2.3*, the editing round ([e0](ux/e0-decisions.md), [e2](ux/e2-decisions.md)). None of this is a
step: the revision does not move.

- **The context menu** (E-UX-2): a right-click that does not move (within 4 px, the click's
  threshold) opens it in the view, in Select, on what is under the pointer, selected first when it
  is not, else on the selection; a right-drag still pans. *2.3* (bc): whatever the tool, what the
  view finds under a right-click can be a butt's connector, and it stands for its joint. But the
  menu opens only in Select, with no drag in progress. A right-click on an outline row opens it
  about that row, and on a group's head about its members, in any tool (the outline has no
  gesture to interrupt, and a greyed entry says why it cannot run now). Shift+F10 and the Menu key
  open it about the selection: by the focused row, else at the selection's middle in the view. It
  is WAI-ARIA's menu: the first entry that can run has the focus, ↑ ↓ Home End move, a letter
  jumps, Enter or Space runs, Esc or Tab closes it and gives the focus back; a greyed entry stays
  focusable and says why under its title. A press outside it, a new revision, a resize or a chord
  closes it. It lists the registry's actions that apply, by group (select, view, edit, transform,
  bar, connection, pattern, part); a joint marker's menu offers its one joint's Edit and Change
  connector (e0 10–13; e2 1, 2; e5 28). Call 79. *2.3* (the review fixes, app): **each entry has
  its own access key**, underlined (an action may name it, as Delete's L; else its own key's
  letter, as Duplicate's D; else a word's first letter), and a typed letter goes to that entry
  without running it, else jumps as before; the `contextmenu` event Shift+F10 sends after itself
  no longer opens the menu again over a letter typed at once (rfa 14). Call 132. *2.3* (CI on
  Linux; [ce](notes/ci-e2e.md) 4): the pointer takes the focus to an entry **when it moves** over
  it; the menu opening under a pointer at rest moves no focus. Call 145.
- **The selection header's buttons** are the registry's edit and transform actions (Delete,
  Duplicate, Copy, Paste, Mirror…, Align to a face…), each its title and first key, greyed with
  its `when` while it cannot run, read-only included (e2 3, 4).
- **Selecting.** A click selects, Ctrl or Cmd + click toggles. Shift + drag draws a box: **left to
  right a window**, solid, taking what lies wholly inside; **right to left a crossing**, dashed,
  taking what it touches (E-UX-10; a body is the hull of its eight projected corners), and
  noting, of each bar it touches without holding whole, its ends inside it, which Move stretches
  (*2.3*, the editing polish; below). **Select
  all** (Ctrl/Cmd+A) takes the document's bars and placed parts that the view draws and does not
  hide; it acts anywhere but in a text field, where the audit (§9) said only while the focus is
  on the view or the outline, since selecting the page's text is never useful here and a field
  keeps its own Ctrl+A. The menu adds **Select similar** (the same kind, item and
  options), **Select tagged …** (every tag it carries; greyed when it has none), **Select
  connected** and **Select the whole assembly**, which ask `GET /api/query` (§7.1) for `like:`,
  `like:… by tag`, `connected:` and `connected*:`; an answer that comes back after the selection
  changed is dropped. A click on an outline group's head (a tag, a kind) selects its members,
  Ctrl or Cmd adding them; its twisty still opens and closes it (e2 5–10). *2.3*: §8 said Select
  works "or by tag" before this was true (the audit's D6). Calls 75, 86, 87, 89.
- **Hide, isolate, show all** (E-UX-9): H hides what draws the selection (a corner its bars, a
  joint its fasteners, its connectors (*2.3*, bc) and its bars, a pattern its template and copies)
  and takes it out of the selection; Shift+H isolates it, hiding every other drawn body; Alt+H
  shows all. A joint's connectors are hidden with the joint, and not with its bars, so hiding only
  a bar leaves them drawn (*2.3*, bc). They are in the
  menu too. It is view state, per tab, like the section plane: a hidden body is not drawn,
  picked, hovered, boxed, snapped to or framed, and hiding changes visibility only, never a
  material, so it links no shader program. While anything is hidden the status bar says
  "n hidden · Show all" ("isolated · " first), and the outline strikes a hidden row's id. **What
  was built differs from E-UX-9**: isolate hides the rest, rather than ghosting it, so nothing put
  out of the way is picked or snapped to, and Show's ghost stays Show's (e2 11–14). Call 85.
  *2.3* (the review fixes, app): the menu's **Show**, beside Hide, draws a hidden selection again
  and is offered only then (an outline row's menu); on a drawn entity it framed and pulsed it,
  which Fit already does, and read as un-hide (rfa 13). A problem's, a toast's or a chip's Show
  still frames what it is about. In the outline, Shift + ↑ or ↓ extends the selection (rfa 16).
- **The size readout**: the bounding box, in world axes, of what draws the selection, or of every
  body when nothing is selected, as W × D × H in millimetres in the status bar; while Alt is held
  the same box is drawn in the view with W, D and H by its edges (e2 16, 17). *2.3* (bc; call 164):
  a selected joint's box includes its shown connectors, but the box of every body includes none.
- **Navigation** is a preference in the help, per browser: **Mouse** (the default: drag orbits,
  right-drag pans, the wheel zooms) or **Trackpad** (two fingers pan). A pinch, or Ctrl + wheel,
  dollies in perspective and zooms in orthographic, in both: **built otherwise than E-UX-17**,
  which said a pinch zooms, because the lens zoom left the field of view that the fits and the
  projection switch read behind (e2 18, 19). Call 88.
- **Labels over the view** stay inside it and clear of the gizmo's footprint, so a label cannot
  take a press meant for a ring (e2 21, 23). *2.3* (the review fixes, app): and clear of the
  selection's length label, which marks itself `data-keep-clear`; every label and tip draws the
  tip's ink, `--tip-ink`, on its dark ground in both themes (WCAG 2.2 AA, held by `labels.spec`),
  and the gizmo's letters the ink their disc needs; the orientation gizmo stands right of the
  tool rail when the rail reaches down to it ([rfa](ux/review-fixes-app-decisions.md) 3, 9, 10).
  A bar's face is named with the world direction it looks along wherever a person reads it,
  "face -y (world +X)": the snap tips, the menu, the hole, part and end-stop selects; a snap's
  machine label stays the section's (rfa 12). On a Mac the caps are ⌘ ⌥ ⇧, in Apple's order
  (rfa 8). Call 134. *2.3* (the re-check fixes, app): Draw's end point says it too, as its
  start does, met, snapped or level with a face ([xa](ux/recheck-fixes-app-decisions.md) 5;
  call 139).

### Tools

*2.3*: the tools are a rail with their keys on caps; a tool that cannot be used is disabled and
says why (s5 21). **The command bar** (D-UX-5) shows the tool, what it asks next, the value typed
and what it comes to, and the tool's options. A value is the document's expression grammar
(§4.9) with `mm`, `cm` or `m` after a number; one that reads a param is written as typed, so the
param keeps driving it, any other as the number it comes to (D-UX-17; s5 1–4). A value-starting
key over the view moves the keyboard into the bar; `=` starts a value with a param. `Esc` steps
back one level: what is typed, the last pick, the gesture, the tool, then the selection (D-UX-18;
s5 9). *2.3* (CI on Linux; [ce](notes/ci-e2e.md) 2): at 1440 px the row's items, 6 px apart, end
inside its padding, so text a few pixels wider still fits. Call 146.

- **Select** (`V`): click, Ctrl/Cmd + click, a window or crossing box, the outline's group heads
  and the menu's verbs (above, Selecting). *2.3*: **Delete** goes at once when its dry
  run removes only the selection; otherwise a dialog lists what else goes and what changes first,
  and the step is sent strict (D-UX-13; s5 29–32). In Select, one bar selected shows its **end
  handles**, and a part alone (or parts on one bar along a world axis) the gizmo's **arrow along
  its bar** (below).
- **Move** (`D`) and **Rotate** (`Q`) (*2.3*): below.
- **Draw bar** (`B`; any bar item: profile, tube, rod, rail):
  1. Click a snap point (*2.3*: or type `[x, y, z]`, or press Enter at a selected corner, node or
     bar end; s5 8).
  2. The line follows the axis, inferred X, Y or Z: the world axis through the start whose screen
     image passes nearest the pointer. Shift frees it within the **work plane** (review m11).
     *2.3*: the work plane is the ground (world XY) by default, moved to the start point; `W`
     then a click on a bar sets it to that face's plane, and `W` again returns to the ground.
     Draft 2's default, the plane through the start point facing the view's dominant axis,
     changes as the camera turns, which made the drawn point unpredictable. Which default to keep
     is open (call 32). `W` takes a bar's face only in v1, not a part's (v1.1). *2.3*: `→ ← ↑`
     lock the line to X, Y or Z until pressed again (s5 6).
  3. Type a length and press Enter. Once digits are typed nothing pulls the line toward a snap
     (*2.3*); a click while a value is typed commits the value, toward the pointer (s5 5).
     `Space` draws the next bar from the last one's end (s5 7).
  4. R rolls the section a quarter turn; A cycles the anchor. *2.3*: R turns the anchor with the
     roll, so the bar keeps its side of the line it is drawn on (pu 1); the command bar's Anchor
     opens above the bar on the section's dots, and a pick closes it (pu 2). The item comes from
     the palette (*2.3*: the bin's armed bar, the project's `defaults.bar` to start with). *2.3*
     (CI on Linux; [ce](notes/ci-e2e.md) 1): arming shows the active tool again while the pointer
     is over the view, so the snap under a pointer at rest does not wait for it to move. Call
     144.
  5. The gesture commits as one batch (*2.3*): `addBar`, then, with auto-connect on, an
     `autoConnect` with `optional: true` at each end (§4.5, §6). Points are written as the document would: a node by id, another bar's end as it
     is written (params kept), a point on a line as a station, anything else as coordinates.
  6. *2.3*: **the joint preview** (D-UX-11; s5 10–12). When an end touches a bar, 60 ms after it
     snaps there or 250 ms after the gesture last changed, the gesture is dry-run as it would
     commit, and the words say who runs through and which cuts move ("will butt on b1 · cut 580 ·
     b1 800 → 820"); `Tab` flips to the next corner rule that gives another arrangement. While
     neither end touches a bar nothing is asked (int 18).
- **Box frame** (`G`; *2.3*, D-UX-8): the corner, then W and D, then H, each clicked or typed, as
  one `addFrame` (§6). Its form, also the start card's, sets the rings, a shelf, the corner rule,
  the connector and whether W, D and H become params, and shows the cut lengths from a dry run
  (s5 14, 15). *2.3*: W, D, H, the shelf, the params switch and Joined with are up front, the
  corner, the rings and the corner rule under More options; while the project names no default
  butt connector, Joined with offers the bracket that fits the most systems as one click beside
  its list, never chosen for the person (pu 3). *2.3* (the review fixes, app): the list puts the
  corner joints that fit first (the catalog's brackets and end connectors), the other fitting
  connectors after; still nothing is chosen (rfa 15). Call 133.
- **Connect** (`C`): pick a through bar and butting ends (`butt`), two ends (`miter`,
  `splice`), a face and the ends it carries (`pivot`), or two or more layers, head to nut (`face`,
  resting or fastened, with every field §4.5 gives it; *2.3*). A pivot is one batch with the
  `setBar` of each carried end. The panel shows a missing field before anything is sent, the
  command's refusal, and every diagnostic the step added, the new connection's first (*2.3*,
  s5 18). *2.3*: a pick the type cannot take is left out, with the reason by the pointer (s5 19).
- **Place part** (`P`): on a face or groove, committed on the click (*2.3*, D-UX-16); a distance
  typed first counts from the nearer end; a roll in quarter turns. A part at a world pose is
  placed by command in v1. A pattern copy takes no parts (s5 16, 17).
- **Pattern** (`X`, *2.3*): select the template, pick the bar (or type a bar or run), type pitch
  and count. A pattern by a direction or by offsets is written by command in v1. *2.3*: **Draw
  the bar to repeat** makes a new bar the template: the next bar drawn commits with its pattern as
  one step (`addBar`, its `autoConnect`s, `addPattern` of the id the document gives next, sent
  strict), and the app returns to Select with the pattern selected (pu 4). *2.3* (the review
  fixes, app): while the form holds a pattern it can make, its copies are drawn as ghosts and its
  dry run is read by Create ("makes 2 copies: 2 bars more", the cuts that move, the problems it
  would raise, or why it would be refused); the prompt moves on as the form fills (rfa 11).
- **Measure** (`M`): two snapped points, the distance and its components.

**End handles** (*2.3*, after the UX redesign; [ends](ux/drag-ends-decisions.md) 1–11). One bar
selected in Select shows a handle at each end's face, drawn over every body. Dragging one (press,
drag, release; or click, move, click, as SketchUp's Move allows) moves that end along the bar's
axis, the pointer's ray projected onto it. The end falls onto another bar's design line or end
where the axis is inside that bar's box, stops on the face of a bar whose line it misses (no
joint, and the words say so), and otherwise moves the cut in whole millimetres. A value typed
meanwhile is the cut (`600`, `+50`, `=L - 40`, a param kept driving it); a cut that lands inside
a bar it can join joins it. The
selected bar's label, the pointer's tip and the command bar read "on b1 · cut 580 mm · length
600", and the joint preview says what the release does ("will butt on b1 · cut 580", "frees it
from c1"; `Tab` flips). The release is one step, `moveEnd` then `autoConnect`; `Esc` cancels. An
end a node, another bar's end, a station or a butt holds is freed by the drag, which the preview
says first; one a pivot, miter, splice or its own plane sets, or whose length a param drives, is
locked, and pressing it says why ("driven by L: edit L").

**The length label** (*2.3*; ends 12–14) says "cut 569.88 mm", and a click on it types a new cut:
Enter commits, `Esc` leaves it. End b moves when it is free, else end a, the end drawn large while
the field is open; a driven length says "driven by L: edit L"; with both ends held it says why.
It joins and previews as a drag does.

**Move, `D`** (*2.3*, after the UX redesign; [move](ux/drag-ends-decisions.md) 11–18; SketchUp's
Move). The selection, or what is pressed when it is not selected, moves by a drag (press, drag,
release) or by two clicks (a base point, then where it goes), on the end handles' drag machinery.
The base point and where it goes snap to ends, faces, grooves and parts' points, not the moved
set's own; Shift moves freely in a plane parallel to the work plane; `→ ← ↑` lock X, Y or Z, and
parts alone on one bar slide along it (*2.3*, the review fixes, app: by the arrow, onto the
10 mm grid of stations or another part's station within 5 mm, Shift by the millimetre; rfa 17). A value typed meanwhile is the distance along the lock or
the way the pointer went (`200`, `=D`), the offset (`0, 200, 0`) or where the base point goes
(`[0, 0, H]`); a param is kept. The moved bars are drawn where they would be, with the overlay's
one ghost material; after a snap or a pause, the dry run says what follows, frees, joins or is
cut ("b2.a, p1 follow · cut b2 580 → 680"), or why the move is refused. The release is one step:
`transform`, then an `autoConnect` at each moved bar's end. Joined ends follow; Alt frees them.
*2.3* (review M6; [rm](ux/review-fixes-machining-decisions.md) 9–13; calls 128, 129): the
`autoConnect`s go only to the moved ends a join can take, free, freed by Alt, or brought onto a
free end (one landing where it lands, or one of a bar that stays that was where it was), since
`autoConnect` joins the free ends at a point and finds nothing where none is; a frame moved whole
is one `transform`. The step is the same as with every end asked, and a batch derives each state
once, so a Move on the 1,008-bar lattice answers in about 130 ms at the server.
*2.3* (the editing round): the first click on a snap is the base point, so a bar moved from its
end to another bar's end lands on it exactly (point to point, E3.5); with a selection and no
drag, a value typed starts a move from the selection's centre, and Enter, or a click, commits it.
*2.3* (the editing polish): so does an arrow lock, the move starting with that axis locked, as
Rotate's X, Y and Z start a turn, so D, ↑, 150, Enter moves 150 up; a tool's starting keys are its
own wherever the focus is but a text field, a dialog or a menu, so the outline's row, which takes
its arrows for itself, no longer gets them in Move, and `↓`, which starts nothing, stays its
([pe](ux/polish-editing-decisions.md) 14, 15; call 114).
Move moves whole entities (§6), and stretches the bars joined to the selection by following.
*2.3* (the editing polish): **after a crossing box it stretches**, as AutoCAD's STRETCH does: the
box records, of each bar it takes without holding it whole, the ends whose point lies inside it,
and the step's `transform` moves the bars the box holds whole and those ends, the bars crossed
stretching while their ends outside stay; a crossed bar with no end inside stays. The record
belongs to the selection the boxes made (an added box merges), and any other change of the
selection leaves it; a window box, Rotate, Align and Duplicate move whole entities. The stretched
bars are drawn where they would be, and the preview says "stretches b5 …"
([pe](ux/polish-editing-decisions.md) 1–7; call 109). A part selected alone in Select (or parts all
on one bar along a world axis) shows **the gizmo's arrow along its bar**: a drag on it slides them
along the bar in whole millimetres and its release commits; a click on it leaves the slide on, to
type the distance. That step is a `transform`, which changes `at_mm`, where the audit's E3.7
named `setPart`: the same document, and one edit path for every move ([e3](ux/e3-decisions.md)
17). Call 94.

**Rotate, `Q`** (*2.3*, the editing round, E-UX-5 and E-UX-24; [e3](ux/e3-decisions.md) 1–5).
With a selection, the gizmo's three rings stand at its centre. A click on a snap (or a body) is
the centre instead and starts the turn there, Enter takes the selection's centre, and a digit
starts a turn about it with the angle typed. The axis is Z until X, Y or Z (or `→ ← ↑`) chooses
another; those letters are Rotate's while a turn is on or a selection waits, so Q, X, 90, Enter
turns 90° about X. A typed angle is any number, counter-clockwise looking down the axis, and
Enter commits; a ring's drag turns about its own axis in 15° steps, and its release commits. The
turned bars are drawn as ghosts; a dry run comes after a typed angle or a rest. The step is one
`transform { rotate }`, then an `autoConnect` at each turned bar's end; Alt frees what joins the
selection to the rest. Calls 90.

**Duplicate, Copy and Paste** (*2.3*, E-UX-6, E-UX-7; e3 8–10). **Duplicate** (Ctrl/Cmd+D, the
menu or the header's button) is Move's session on a copy, from the original's place: the copy
follows the pointer, the first click on a snap is the base point and the next where it goes, or
an offset is typed. After the offset, `4x` (or `x4`) makes four copies at that spacing and `/4`
four copies dividing it; the count is the typed text's last token, with nothing inside it, so
`W / 2` stays a division; at most 100 copies. **Copy** (Ctrl/Cmd+C) remembers the selection, in
the tab, for its project only; **Paste** (Ctrl/Cmd+V, and the menu once something is copied)
starts the same session with the copies hanging from the pointer by their lowest corner, and the
first click places them. The step is one `array` along the offset's direction at its length, then
an `autoConnect` at each new bar's end (the first 48), so a rail duplicated between two legs butts
on both; the copies' coordinates are numbers, as `array` writes them, and they are selected after
the step. Call 91. *2.3* (the review's last items, m2; [rl](ux/review-last-items-decisions.md)
2; call 141): a copy's label takes the next free number, "top rail, front (2)" (§6), and the
preview says the tags the copies carry, from `array`'s `tagged`, right after what it makes
("makes b17 · tagged top · joins b1 (c15) · …"); Mirror's preview does the same for its images.

**Mirror…** (*2.3*, E-UX-8; e3 6, 7), in the menu and the header, for bars, parts and points: a
plane square to X at first (X, Y or Z, or `→ ← ↑`, turn it), through the selection's centre; it
follows the snap under the pointer, and a typed value is where it crosses its axis (`500`,
`=W / 2`, valued, since `mirror` takes a number). A click or Enter commits one `mirror` step; the
images are drawn mirrored over the plane's grid, the dry run names what it makes or gives the
core's refusal, and the images are selected after it. **Remove the originals**, a box in the
command bar, removes what was mirrored in the same step, with Delete's cascade. *2.3* (the editing
polish): a part on a bar's station lands on the bar at that bar's image (§6, `mirror`), so a
bracket on one leg mirrored across the frame's middle lands on the opposite leg's inner face at
the same height; where no bar stands there, the preview gives the core's refusal, which says so.
Call 92. *2.3* (review fixes, joins; [rj](ux/review-fixes-joins-decisions.md) 5, 6; call 122):
the step is `mirror`, which carries the bars' own joints, then an `autoConnect` at each image's
end, as Duplicate's; the preview says what joins the images and what stays open ("makes b14 ·
joins b4 (c11) · joins b3 (c12) · cut 1049.97"). *2.3* (the re-check fixes, app; xa 3; call 139):
an image's end stays open, in the preview's words, only when no connection of the whole step
claims it (the dry run's `effects.claimed`), so whether `mirror` lands a joint or a join after it
does, an end is never said both joined and open.

**Align to a face…** (*2.3*, E-UX-23; e3 16), in the menu and the header: a click on a bar's face
moves the selection along that face's outward normal until its own face that looks the same way
is flush ("flush with b1's top · by [0, 0, 7]", said before the click), as Move's step; a face of
the selection itself, or a selection already flush, is refused. The offset is read from the
derived bodies in the app, and an agent reads the same numbers from `alukit derive`. Call 93.

**Gestures share one machinery** (`drag.ts`): a press during a gesture is asked of the gesture
first (a Duplicate's base point, Rotate's centre), and while a gesture is on its keys are its own
wherever the focus is, except a text field, a dialog or a menu, so a Duplicate started from an
outline row keeps its arrows and Enter (e3 12, 13). **Every preview is local** (E-UX-20): the
moved, turned, mirrored or copied bars drawn on the overlay's one ghost material, a mirror's with
a left-handed frame; a dry run only after a snap, a typed value or a 250 ms rest, so a ring's
60-move drag asks at most 4 (measured; the audit's bound is 8) (e3 5, 11; move 17). The gizmo is
one at a time, and each user takes it away only while the view still shows the one it set
(e3 14). *2.3* (the review fixes, app): **Esc ends a held drag**, whatever is typed, and the
release sends nothing; a click-move gesture keeps its levels (rfa 2). **A step the preview
refused is not sent**: Enter keeps the gesture open and the bar says why, in the app's words
(rfa 6). A gesture's value field is named for the gesture ("Drag end b3.b: cut length"), and the
hover tip hides while one runs (rfa 7, 18). Call 131. *2.3* (the re-check fixes, app): **every
previewed commit passes one gate** (`refusalOf`): a refusal the preview shows for exactly the
commands about to be sent, at the revision the app still holds, is not sent, for every gesture
(the rule moved from Move's and Duplicate's own commits into the gestures' one commit path), Draw
and the length label; the command bar then says the refusal once, as Enter's answer, in the
preview's place, until the gesture moves on. Pattern's **Create** is disabled, its title the
refusal, while its preview shows the core refusing it. A preview of other commands or of an older
revision holds nothing: the server judges (xa 1, 2). Call 138.

### The inspector

*2.3* (s5 25–28; the editing round, [e4](ux/e4-decisions.md), [e5](ux/e5-decisions.md),
[x11](notes/x11.md) 17). The inspector edits the selection in place, one step per edit, each sent
as `alukit do` sends it. A field takes values as the command bar does (D-UX-17): units and
expressions, a param written as typed, any other value as the number it comes to; a value that
cannot be read says why under its row and sends nothing, and a refusal shows under the row that
sent it (e4 19, 20; e5 1–3). A coordinate a param drives says "driven by H: edit H" and is never
overwritten.

- **A bar.** Its **length** is typed as a value or an expression (`=D` binds the param), and a
  select beside it moves end b (the default), end a, or both ends from the middle, which keeps the
  centre (E-UX-16). The field sends a `setBar` of the end's coordinates, not `moveEnd`, so a
  butted side rail's length can be bound to a param: **built otherwise than E-UX-16's path**,
  since `moveEnd` refuses an end a joint holds; off the world axes it asks for a number (e4 16, 17).
  **Replace** (this bar, the selected ones, all like it), the finish and options, the roll, and
  the **anchor**, as a list or picked on the section's dots, the command bar's picker made one
  component (e4 8). *2.3*: each dot is a 24 × 24 px target and no two overlap, on any section
  (pu 2); **a roll by whole quarter turns turns the anchor and the offset with it**, so the bar
  keeps its side of its line, and the row says so; another angle rolls about the anchor (pu 1).
  **Offset** (`off_mm`) along the section's x and y, each labelled with the
  world direction it runs in (e4 7). **Context**, a checkbox (§4.4; x11 17). Calls 97, 99.
- **Its ends** (E4.1). Each end's row names the joint that claims it, from derive's claims (the
  server's view model carries them beside `alukit.derived/1`), even when the claim fails: "butts
  on b3 (c9)", "butts on b3 (c9); the joint fails, so it is square", "two joints claim it"; a
  corner's through end names what bears on it. It edits the **cut** (not declared, angle,
  square) and the **extension**, a `setBar` merge patch on `ends.<e>`; the **plane**: by its
  joint, **stopped at a face** (the side faces the end's line meets beyond the bar's other end,
  the nearest first, with how far the end goes), **flush with an end** (the eight nearest), or
  **picked in the view**, where the next press in Select names the face or end; a plane frees the
  end from its joint in the same step and declares `cut: "angle"` when it is angled. **Free from
  c9** drops the end from the joint that claims it, one step (the joint goes when it was its last
  end). *2.3*: before this, a failed claim read as an open end, with a Join that `autoConnect`
  refused (the audit's D2) (e4 1–6). Calls 95, 96. *2.3* (bc): these are **strict**, from the
  revision shown, so a step since then refuses them: every edit of the plane, Free, and clearing
  the cut or the extension where that removes the whole end, or all of the bar's `ends`. A cut or
  an extension that only changes its own field isn't. A refusal's reason is below its end (a
  pick's is in a toast). A refused clear of the extension goes back to the value saved by then,
  unless something has been typed since, and any other refused extension stays as typed. A new
  plane replaces a saved one of any kind, in one step. *2.3* (the review fixes, app): an end reads
  "open" only where the check's `unconnected` finds an unjoined corner; one a face joint holds by
  its bar reads "held by c36 (face joint)", one a through bar carries "b1.b and b7.a butt on it
  here (c1)", one that meets nothing "nothing joins it". **Join** is offered where the problem
  list's "Join with the default butt" would join, else the problem's own reason stands in its
  place. **Its joints**: a row lists every joint the bar takes part in, face joints included, each
  with **Edit**, and the menu has **Edit c36…** (rfa 4). Call 130.
- **Its actions**, in the menu and in the inspector's action row: **Split here** at the menu's
  station, rounded to the millimetre (the menu has no snap: built otherwise than E-UX-21's
  snapped station); **Split at…** a typed distance, with a splice when asked, a bar in a run
  always spliced; **Reverse**, which says first why not (a bar in a run, a free end b); and **Add a
  hole on b1's face +x (world +Y), 20 mm from end a's cut…**, offered over a bar's side face only, which opens
  the hole form there. **Each hole is a row** (face, distance, end, size as a drill or a thread such
  as `M6`, depth, empty for through) that edits and removes it; *2.3* (review M3, rm 8; call 126):
  the distance counts from end a's cut, end b's cut, design point a or design point b, the row
  saying which ("194 mm from end a's cut"), and a new hole counts from end a's cut, the menu
  offering that distance as the cut list will print it; each change is one `setBar` of the
  whole `ops` list, keeping a countersink or counterbore the row does not show (E-UX-21, E-UX-22;
  e4 9–12). Call 97. *2.3* (the re-check fixes, app; xa 4; call 140): **switching what a hole
  counts from keeps the hole where it is**, as a CAD dimension re-attached to another reference
  keeps the geometry: its distance is converted through the bar's long points and design length,
  with the core's `plus` and `minus`, so the row shows the new number and an expression stays one.
- **Several selected** (E-UX-15): with several bars, their options (when they share one profile),
  anchor and roll; with any entities, their label and tags; each shows the value they share or
  "varies", and a change is one step, one patch per entity. *2.3*: the anchor's dots show when the
  bars share one section; a quarter roll turns each bar's anchor from its own, so four legs keep
  four corners (pu 1, 2). The tags field edits only the tags all
  carry, so a tag some carry survives; length is not shared, each bar's having its own end and
  driver (e4 13–15). Call 98.
- **A node** says what uses it (the bar ends at it, the planes through it) and edits where it is:
  a point's x, y, z, or a station's bar, distance, end and face, each one `moveNode`, so every bar
  end at it follows; a pivot's point is said, not edited (e4 18).
- **A connection.** A butt's through bar, connector, quantity, **spacer** and **through end** (the
  schema's choices, only where it runs through a bar); a **pivot's** base (a station, on a face
  only), axis, hinge and quantity; a **mitre's** and a **splice's** connector, quantity and gap;
  each its own `setConnection` merge patch and its own refusal. A connector is chosen among those
  that join that way: a splice's among splices, a pivot's among hinges, a mitre's among all
  (e5 1–3, 14–16). **The face each butting end's cross holes go in from** (§4.5 `hole_faces`): one
  face per end, or AluKit's choice; a face per hole, written by hand or the CLI, shows in words,
  and derive judges a face as it judges the catalog's (e5 17, 18). Calls 102, 104.
- **A butt's connectors** (*2.3*, bc; §4.5; call 162) have a line each under their end: the id,
  item, status, how it's drawn, and its side or why it has no pose. *2.3* A side is said by the
  world direction it faces first, then its bar and the face the document saves, and an offset by
  how far and which way it goes in the world: "world +X face of b2 (+x), 20 mm toward −Y" (across
  runs along §4.3's u); a face along no world axis is "+x face of b3", and its offset goes
  "toward its −y". A face's or a direction's minus is the minus sign (U+2212), after which no line
  breaks. One with no pose isn't drawn, so its line says just that ("not drawn, as it isn't
  placed"), whatever its item's shape. Its listed places are given once, under Places, so the
  reason for a guess doesn't list them again: "each listed place fits" where the hover says "+x
  or −x fits", and nothing where the list was the reason. Where brackets share an end, a note
  says that its places may not all work together, but only while one of them is a guess or has no
  place. A side's problem under its row is in derive's words without the field's name, which the
  row already says. An end whose brackets list any places has a control for each bracket (just
  one when `qty` is 1). Its first option leaves the side to AluKit. On a saved side it says
  "AluKit will choose", then ", and clear …" when there are later sides, and choosing it clears
  that side and any after it. On a side that isn't saved, it says *2.3* whether AluKit's side is
  a guess first, so a closed list too narrow for the rest still shows it, "Guessed by AluKit: …"
  or "Settled by AluKit: …", or that there's none because it can't be placed now, or just
  "AluKit will choose". Each place follows, *2.3* its world direction's sign first and with a
  hyphen, "-X face of b2 (-x)": an option is one line, and a closed list takes the option that
  starts with what is typed, so typing "-" takes it (call 172). Where places share a face, how
  far across comes first, "20 mm toward -Y on the +X face of b2 (+x)", "the middle of the +X face
  of b2 (+x)", as a closed list shows only an option's start (call 175). The first option says
  its side the same way. *2.3* A click on a connector in the view brings its line and its end's
  sides into the inspector's view, once for the selection it made: the inspector's column
  scrolls, and nothing else on the page does, the line first and the end's last list last, so
  the list is in view where both don't fit (call 174). Only a listed place can be chosen, and
  each only once. Side N can be chosen only after the sides before it. **Clear** removes one
  side. The app saves the face alone, or the face and its `across_mm` when the choice says
  `several`. Every saved side has a row, including sides that aren't used, aren't listed, or are
  for an end that isn't the butt's. Each error shows at its own row, or for the whole field. At a
  missing bar's end there is no choice and no Clear for each side, only one button that clears
  every missing bar's sides at once (§6). Each change is one strict `setConnection`, built from
  the revision shown and refused if the project has changed since. A pin has no choice, and a
  pattern copy's lines are read-only.
- **A face joint** is edited in the Connect tool's own form, filled from the joint (E-UX-14): its
  fastening, fastener, stack and stations; **Apply** sends the difference between what the form
  wrote when filled and what it writes now, as one `setConnection`, so a field the form cannot
  hold (a sleeve in the stack, a rail-hole selection) is kept as written. **Change layers…**
  re-picks the layers in Connect, whose Apply reads "Replace c23" (e5 19–22). Call 100.
- **A live pattern**: along (a bar or a run), pitch, count (down to 1, the schema's minimum),
  offsets and skips (copy numbers, `3, 5`), each one `setPattern`; **Explode** is one
  `explodePattern` that selects everything it made (E-UX-13; e5 4–8). Call 103.
- **A part**: **Replace** among the catalog's items of its kind, its own family first, for this
  part or every part like it; its station's bar, face or **groove**, distance and end; its
  **offset** (`u, v`, across the face then out from it); roll; Context (e5 23–25).
- **The menu's Edit, Change connector, Explode and Replace part** take the inspector to the field
  or open its form, so the menu and the inspector stay one place to edit (e5 26, 27).

**A corner** (*2.3*, D-UX-10) is where bar ends meet within the core's length tolerance, or an end
meets another bar's line; it is not an entity, and its key is its point (s3 1–4). Its marker in
the view and its row in the outline select it, and the inspector shows its **arrangements**
(D-UX-9): per corner rule, the bar that runs through and the cut lengths it gives, from one
`GET /api/arrangements` (§7.1; int 13–17). **Apply** is one strict step that takes the corner's
butts out and joins it by that rule, keeping the connector; **Apply to n matching corners** does
the same at every corner built the same way (s5 34–39). *2.3* (the editing round, E1.4, E5.5): a
corner of two ends also lists the **mitre** and the **splice** derive accepts there, from the same
answer, or why not; applying one to the matching corners needs the same profiles at their ends
too, and derive's dry run of them all first. Only a pivot that sets an end there, or a pattern
copy, keeps a corner from being arranged. Flip stays which bar runs through: it cycles the butts
and passes a joint by (e1 13–15; e5 9–13). Calls 76, 101.

**What each edit sends** (*2.3*, the editing round). Every edit in the app is one of §6's
commands, or a batch of them, sent as `alukit do` sends it and logged under its names; the round
added two commands, `moveEnd` and `transform`. An agent makes the same edit with the same batch.

| Edit in the app | Step |
|---|---|
| Move, a part's arrow, Align | `transform { by }`, then `autoConnect` at each moved end (the first 24: both ends of each bar moved whole, then the ends a crossing box stretches, *2.3*, the editing polish); Move only at those a join can take (*2.3*, review M6) |
| Rotate | `transform { rotate }`, then the same joins |
| An end handle, the length label | `moveEnd`, then `autoConnect { end }` |
| Duplicate, Paste | `array` along the offset, then `autoConnect` at each new bar's end (the first 48) |
| Mirror… | `mirror`; with Remove the originals, `removeEntity { cascade }` of each, referrers first; *2.3* then `autoConnect` at each image's end (the first 48; review fixes, joins) |
| Delete | `removeEntity` (with `cascade`, strict, when the dialog listed more) |
| Split here, Split at… | `splitBar` |
| Reverse | `reverseBar` |
| A hole row, Add a hole | `setBar { ops }`, the whole list; a new hole `"from": "a.cut"` (*2.3*, review M3) |
| An end's cut, extension | `setBar { ends }`; *2.3* (bc): strict, from the revision shown, when it removes the whole end or all of `ends` |
| An end's plane, Free | `setBar { ends }` with `setConnection` or `removeEntity` of the joint it leaves; *2.3* (bc): strict, from the revision shown. A new plane sets to `null` each key that only the saved one has |
| Length, offset, anchor, roll, options, Replace, Context | `setBar` (several selected: one per bar); a quarter roll writes `roll_deg` with the turned `anchor` and `off_mm` |
| Pattern's Draw the bar to repeat | the draw step's batch, then `addPattern` of the bar it makes, strict |
| Label, tags (several) | `label`, `tag` |
| A node's fields | `moveNode` |
| A connection's fields, a face joint's Apply | `setConnection` |
| A bracket's side: choosing, clearing, or clearing every missing bar's (*2.3*, bc) | `setConnection { connector_sides }`, strict, from the revision shown |
| A pattern's fields; Explode | `setPattern`; `explodePattern` |
| A part's fields, Replace part | `setPart` |
| A corner's Apply | `removeEntity` of its joint, then `autoConnect` by the rule, or `addConnection` of the mitre or splice |
| Hide, isolate, show all, the selection verbs, the size readout | none: view state, and `GET /api/query` |

Snap targets are nodes, bar ends, stations on face and groove centre lines and on each bar's
**design line** (*2.3*: a station with no face lies on it, §4.3), face centres, every placed
part's datums and face centres (*2.3*), and the grid (10 mm by default). A point wins over a line
within a few pixels; targets drawn over each other go to the one nearer the eye. Snapping is
analytic, from the derived model, not a raycast against meshes. **Picking** an entity (select,
Connect's ends, a pattern's `along`, `W`'s face) does raycast the drawn bodies (*2.3*): it names
an entity, it does not place a point. *2.3* (the editing round): on a bar, the pick also names the
face (a side `±x`, `±y`, or an end `a`, `b`) and the station along it from its design point a,
computed from the derived model (the ray against the bar's box between its two end planes, so an
angled end is cut as derive cuts it), which the menu's Split here and Add a hole read; what is
hidden is passed over (e0 12, 14). The camera is
[camera-controls](https://github.com/yomotsu/camera-controls), with orthographic views and fit to
selection; fitting keeps the view's direction, since `fitToBox` turns it to the nearest axis.

### Rendering

- One unit-length extruded geometry per section and finish, from the simplified display outline
  (§3.5), as an `InstancedMesh` scaled along the axis, for bars with square ends.
- A bar with an angled end gets its own geometry: each outline vertex of the prism moves along
  the axis to the end plane, which is exact and cheap.
- Edges are merged line buffers (*2.3*: one per section), rebuilt per derive; `EdgesGeometry`
  cannot be instanced (review m11). *2.3* (s3 7–9): the section gives them once, as outline edges (the end
  rings and the silhouette's creases) and detail edges (slot lips, chambers, holes), the detail
  fading in as a face grows on the screen; a dark body takes light edges; selection, hover,
  ghosting and colour by item rewrite only the changed bars' vertex colours, never a buffer.
- *2.3*: the look is the visual spec's (s3 6, 11): sky and key lights, low ambient, linear fog
  into a gradient background, in both themes; bodies drawn behind their edges by a polygon
  offset. A selection cannot hide: its bodies take the selection's tint keeping their shading,
  and its outline is drawn again with no depth test. Hover picks once a frame, joint markers
  first (s3 12, 13). *2.3* (bc): after a revision, Select picks once more where the pointer rests
  on the view, when no button is down, no gesture is on and the camera is still. Until then, and
  when the pointer has left or a tool is armed, nothing in the view hovers. A revision after any
  drag but the camera's or a box's hovers nothing either, until the pointer moves.
- *2.3*: joint markers (a disc joined, a ring open, a cross failed) and problem badges (an octagon
  for what blocks or errs, a triangle for a warning) are screen-sized points lifted toward the
  eye, so a corner inside its bars still shows; snap glyphs have a shape per meaning, in the
  tool's colour (s3 17, 18; s5 22). Colour by item takes the BOM's swatches, with a legend
  (s3 22). The ground fits the model; the view gizmo (the axes in the corner) is HTML over the
  canvas (s3 20, 21).
- *2.3* (the editing round; E-UX-19): **the editing gizmo** is in the scene: arrows along the
  world axes, a ring square to each and a square in each plane at a point, sized to 96 px on the
  screen each frame, or the end handles' grips; one at a time. Every geometry and material is made
  with the viewer, and the viewer links every lasting object's program, hidden ones too, before
  its first frame (`renderer.compile`), so showing a gizmo, a selection's x-ray, the size box or
  a marker links nothing. **Previews** (ghosts) are a pool of meshes on the overlay's one ghost
  material. **Hiding** zeroes a hidden instance's matrix and makes a body of its own invisible,
  never a material. So `view.spec`'s zero shader links per revision holds across a gizmo, a
  drag, hide and show (e0 16; e2 11; e3 11).
- Holes are markers, not booleans, in v1: a rod of the drill's diameter through the material,
  with a wider one for a countersink or counterbore. Hardware uses simple parametric meshes, or a
  GLB per item where one exists. A face connection's fasteners are drawn on their axes.
- *2.3* (bc; calls 164, 166, 168 and 169): **a butt's corner brackets and pins** are drawn at their
  records' poses, when their item can be drawn (§3.4, §4.5). *2.3* (Real connectors; calls
  195–197): close up, from 0.4 px a millimetre where it stands, an angle's mount holes are
  cut through its legs and its fastener sets are drawn at them, each part a simple solid of its
  item's sizes stacked from the groove out: a hammer screw's head under the groove's lips, its
  washers and nut on the leg; or a screw's washers and head on the leg, its T-nut under the lips.
  From afar each is drawn uncut, with no set, so the bracket lattice costs what it did. A set
  that is inferred, or a part with a size estimated, is hatched. A hole off its leg's flat face is
  not cut, a joint whose catalog gives no set for its systems has none drawn, and the hover and
  the inspector say why. Sleeves, threads and a spring washer's split aren't drawn.
  - **How they look.** A body is translucent when it's a box or context, and opaque
    otherwise. *2.3* An assumed one's is faint, 0.4 of a translucent body's opacity, whatever else
    it is, so it differs from a placed box by its whole body too (call 181). Edges are solid for a
    placed connector and dashed for an
    assumed one, and the ring where a pin's known neck stops is dashed too. *2.3* Every edge lies on
    a casing, a line in the opposite ink 1 CSS px wider on each side, so it shows over bars of any
    finish, dashed in step under a dashed edge (call 180). A body is hatched when a
    value it's drawn from is estimated, or when it's a partial pin with no open ring. Edges are
    drawn opaque, except on a ghosted connector, where they fade. An edge takes the first of the
    theme's colours that stands out from its body by 3:1, or, if none does, the one that stands out
    most; *2.3* the casing under it is the other ink, so the edge or its casing stands 3:1 off
    whatever lies under it, and the two 3:1 apart (call 200). The colours are theme tokens
    (`edge.connector`, `edge.assumed` and `edge.otherInk`, *2.3* neutral, the first two one ink:
    call 201; the bodies' `body.metal`, one for each surface the item gives, or steel: calls 193,
    194, 200). *2.3* A connector or a fastener is drawn in the colour of what it is made of, as a
    bar is by its finish, and a part of a bar's metal in that finish's very tone: the purple and
    the gold are gone (the owner's decisions, 2026-12-07). The hover and the inspector say in words how certain the place is and how
    exact the drawing is.
  - **Picking.** A click on one in Select selects its joint. The other tools pass through
    connectors, so a click gives a tool the same target whether they're shown or not. Joint markers
    still come first. No connector is a snap target, and none changes how its joint is marked.
  - **Hover.** Select's hover names the connector, its side, how certain its place is and how exact
    its drawing is. *2.3* It is three lines: the item and its status, short; the connection and
    its side; then the rest, each line wrapped at about 45 characters (`45ch`). The label keeps
    clear of the connector's box on the view (`Viewer.onView`), as the selection's label keeps
    clear of the gizmo, and is placed again after each frame. *2.3* Where one move can, it keeps
    clear as well of the bars and parts its words name, near the joint (`Viewer.onViewNear`): its
    end's bar and what its box reaches, at any place it lists (call 178). Its side is said as the
    inspector's line says it, "world +X face of b2 (+x)"; *2.3* the places in its sentences are
    their world directions, or the bar's own faces where they look along no world axis, with how
    far across as the side says it, "+X (20 mm toward −Y)", and with the minus sign (call 176).
    For an assumed place, it says why. With `sides`, it gives just the place when one is listed,
    and says "no places are listed for it" when none is. Otherwise, it says "its choices are …"
    when brackets share the end, *2.3* or when its box or a listed place's reaches something, and
    which places fit ("+X or −X fits") only when neither is so (call 170). Either gives a count
    when there are more than three. With `clearance` and `conflict`, it says instead
    what's in doubt. It adds "choose it in the inspector", or "confirm it" when one place
    is listed, only if a place is listed and the joint isn't a pattern's copy, *2.3* and not while
    the project is read-only, when the inspector's list is off. One with no pose says it isn't
    drawn, and nothing of how it would be.
    *2.3* Where it lists places, it says what each one's box reaches: "its box reaches b4 at +X and
    b5 at −X". At its own place that is what its box reaches now, brackets too; at another, the
    members its box would reach there. Places that reach nothing are named after the others, or
    counted when there are more than three. A sourced shape is drawn as it is where it stands, so
    its words say to check its legs against what its box reaches there in the view, "check its
    legs against b4 in the view"; any other's, or one whose box reaches something only at a place
    where it isn't drawn, that its real shape may clear what its box reaches. The inspector gives
    each listed place, in its line and in the side's list, with what its box would reach there:
    "world +X face of b2 (+x), its box reaches b4", and in the list "+X face of b2 (+x), its box
    reaches b4" (call 170). *2.3* Its line then doesn't say again what its own place has said its
    box reaches: "its real shape may clear b4" (call 176).
  - **The Connectors button,** in the Show group between Joints and Problems, draws them or not. It
    changes nothing in the document, the selection or any status. It's on when the page loads and
    stays as it's set until the page reloads, when it's on again. Connectors it hides aren't drawn
    or picked, and don't count in a selection's box.
  - **Hiding, the x-ray and the section plane.** A connector is hidden only with its joint, as a
    fastener is. The x-ray draws a placed one's edges solid and an assumed one's dashed, and the
    section plane clips faces and edges of both kinds. Colour by item gives each connector its
    item's colour and lists it in the legend; context keeps its own tone.
  - **Fit** (call 164). With nothing selected or hidden, it frames the model's box, which leaves
    connectors out. If something is hidden, it frames the bars and parts that still show; if none
    do, the connectors that show; and if none of those do, the model's box. A selection's box
    includes its joints' shown connectors. *2.3* A joint's shown pin brings its joint too: the
    butting end's face and the through bar's section where that end's design point is, since the
    pin stands inside them (call 171). If that box is empty, Fit does what it does with nothing
    selected. The standard views frame the same as Fit with nothing selected, and the document's
    named views keep their saved camera. `Show` frames what it's asked to show, and a joint's box
    includes its connectors that are shown. The ground and the section plane's range leave connectors
    out.
  - **Previews.** A live preview shows no new connector, and those already drawn stay where the last
    drawn revision put them. The browser never works out a place itself.
  - **Programs.** The layer's materials last as long as it does: `opaque`, `translucent` (boxes,
    assumed places and context), `solidEdge`, `dashedEdge` and `dashedXray`. Hidden objects that use
    them are there from the start, so that the programs link before the first frame and neither
    showing connectors nor a new revision links any. No browser check of this has been run.
- Placeholders render translucent and hatched; `parametric` and `box` sections show their
  fidelity on hover. **v1 limit** (*2.3*): placeholders are translucent and outlined, without
  hatching, which waits for a texture (v1.1).
- *2.3* (gap X11; call 84): **context** (§4.4) is translucent in its own neutral tone
  (`ViewTheme.body.context`), outlined, whatever its item: a context placeholder draws as context,
  and colouring by item keeps context's tone, since it is no item of the build. Square context bars
  and a context connection's fasteners share one translucent pair of materials, made with the
  scene and kept as the opaque pair is; an angled context bar and a context part take materials
  whose parameters the translucent parts already use. So marking or unmarking context links no
  shader program (`view.spec.ts`). The camera fits everything drawn, context included, so a frame
  shows in its room. A butt's connectors are the exception, with rules of their own (Fit, above;
  *2.3*, bc).
- The scene renders on demand (a camera move, a model, a selection, a resize), and fits the
  camera to the first model only (*2.3*). *2.3*: a revision's old model is disposed after the
  frame that draws the new one, so no shader program is released and linked again; on
  SwiftShader that took the live update from about 1.1 s to under 20 ms (s3 27–29).
- Meshes are built by `src/mesh/`, which the viewer and the GLB writer share (§9). The GLB keeps
  its own palette: the redesign did not move its bytes (s3 10).

### Targets

1,000 bars and 5,000 hardware items at 60 fps on an M-series Mac. A full derive under 50 ms for
1,000 bars; incremental derive comes later if needed. *2.3*: the bars are measured (s3 24, 25): on
an M1 Max a 1,000-bar lattice holds 60 Hz orbiting and hovering, with 0.25 to 1.9 ms of CPU a
frame in `renderer.render` and 0.2 to 0.6 ms a hover pick. The hardware items and the derive time
are *not verified* (review 1 §9).

### What the editing round left for later

*2.3* (v1 limits after the 3D editing round; the [audit](ux/editing-audit.md)'s §10, and what its
scenarios found, [`ux/integration-editing.md`](ux/integration-editing.md)). Each is a CLI or
hand edit today unless it says otherwise.

- **Picking and arranging**: cycling what lies under the pointer, distribute, nudging with the
  arrow keys, a plane lock, a bar's up vector, joining collinear bars, a circular pattern, a
  pattern by a direction or by offsets, a rail's hole layout (`holes`), a butt's stack and
  `held_by`, a part at a world pose, unplaced lines, runs named by hand.
- **Values and views**: "Make parameter…", persistent dimensions and guides, readouts to the
  neighbours while moving, command search, saved views (`saveView`), pasting into another project.
- **Records**: costs, price bands, offers, variants and checks have no path in the app (a
  records-and-order audit's), nor project items (a plate or bent-angle editor).
- **Owner calls** (the audit's §11, defaults taken): an entity's variant scope (`only_in`,
  `not_in`) is not edited in the app. *2.3* (bc): the audit's other default was that a butt's
  connectors aren't drawn in 3D. Corner brackets and pins now are (above, Rendering), and joint
  markers are still the joint's sign. Their sets' screws, nuts, washers, T-nuts and sleeves still
  aren't (call 168), and neither is a through body (§4.5).
- *2.3* (the editing polish): the stretch, the mirror onto another bar and the log's arguments,
  which this list held, are built (§6, §7.1, §8 Move; [pe](ux/polish-editing-decisions.md)).

## 9. Exports

- **GLB, by AluKit's own writer** (review m5). three's `GLTFExporter` fails in Node with
  "FileReader is not defined" (*verified by review 1, three 0.187.0*), and `ExtrudeGeometry`
  runs in Node. So `src/mesh/` builds the meshes with three's geometry classes (no renderer), and
  `src/export/glb.ts` writes the
  [binary glTF](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#binary-gltf-layout)
  directly: positions, normals, indices and flat materials, no textures. It is small, runs in the
  CLI, and its bytes are deterministic, so GLB joins the determinism claim.
  - Z-up mm converts to Y-up m at the root: one root node, named after the project, turns −90°
    about X and scales by 0.001, so every node under it reads in the model's millimetres (*2.3*).
    The export scene has one node per bar, part or fastener, named `<id> <label|item>`, sharing
    one mesh per distinct geometry; a project plate's or bent angle's holes are its node's
    children, `<part>.<hole> <rod>` (*2.3*). Then comes one node per placed connector that can be
    drawn (*2.3*, bc, below). It is not the render scene. What does not derive is not in the file.
  - `extras`: kind, id, item, SKU, options, cut length; a fastener's connection (*2.3*).
  - **A butt's connectors** (§4.5; *2.3*, bc; call 167) are in the file only when they're `placed`
    and have a drawing (§3.4), so chosen sides are included. An assumed one never is, since a GLB
    can't show that its place is a guess. Their nodes are in order of connection and then number,
    named `<id> <item>`, with the pose as the node's matrix. One mesh per item, neck and material is
    shared, and only a pin's mesh uses the neck. The material is `context, translucent` for
    context; *2.3* otherwise it is named for the item's surface (`steel` when it gives none), in
    the export's colour for it, and translucent for a box (`steel, translucent`): call 193. *2.3*
    An angle's mount holes are cut through its mesh, and after each connector's node come its
    fastener sets' parts, one node each, `<connector>.<mount>.<hole>.<n> <item>`, in its pose,
    with `extras` `kind: "fastener"`, `connector`, `item`, the `sku` and `estimated: true` where
    the set is inferred or a size estimated (call 196). The `extras` are `kind: "connector"`, `id`, `connection`, `item`,
    `fidelity`, `placed_by`, and the `sku` when there is one or, for context, `context: true` and no
    SKU. The ring where a pin's known neck stops is an edge, so it isn't in the file, and
    `fidelity: "partial"` says that the rest isn't known. `bbox()` leaves connectors out (§4.9).
  - Context (§4.4; *2.3*, gap X11; call 84) is kept where it stands, so the frame exports in its
    room: its nodes carry `extras.context: true` and no SKU or cut length (it is not bought or
    cut), in one material of their own, `context, translucent`. A reader that wants the build
    alone drops the flagged nodes. `derive --json` flags context on its bars, parts, face
    connections, pieces, hardware, recipes and connector records (the last: *2.3*, bc).
  - `asset.extras` stamp: AluKit version, the content hash of document + lock + tool version,
    revision, variant, and the git commit and dirty flag as a second field (review M5). This
    answers the "published page traced to no commit" lesson.
- **Cut list, BOM, machining sheet (*2.3*), order list and costs** as Markdown, CSV or JSON (the
  machining sheet without CSV), each stating the lock's hash, and where it prices the basis and
  the oldest read date (§5.4; *2.3*).
- **`derive --json`**, the full derived model for external report builders, stating the lock's
  hash (*2.3*).

STEP, DXF flats and a self-contained report come in v2 (D6).

## 10. Repository layout and stack

```
src/core/      schema (Zod), expressions, commands, derive, frames, ends, connections, patterns,
               cut list, nesting, BOM, offers, costs, checks, diff, canonical form, section properties
               (2.3: also the lock, revisions, project items and the machining sheet)
src/catalog/   loading, the merge, the ratings vocabulary, section generators, computed-vs-published, search
src/mesh/      meshes from the derived model (three geometry classes only; Node-safe)
src/export/    the GLB writer, Markdown and CSV
src/viewer/    three.js scene sync, tools, snapping, picking
src/ui/        Preact panels
src/server/    node:http, the event stream, the watcher, security checks (also mounted in the Vite dev server)
src/cli/       the alukit CLI
src/build/     the app's build: the limit on each JavaScript file, a Vite plugin (2.3)
catalogs/      forseti/ (2.3: with its photos), std/, ref-hiwin/
importers/     forseti/ (Python + PyMuPDF; the PDF vector extraction proven in the survey)
skills/alukit/ SKILL.md (command reference generated)
tests/fixtures/ catalogs/test*/, golden-ends/, golden-gen/, cart/ (12), order/, base-frame/
tests/e2e/     Playwright (unit tests sit next to the code)
docs/
```

`src/core/` and `src/catalog/` import no three.js and nothing from `src/ui/`; the CLI imports
nothing that reaches `.tsx`. The checks' `bbox()` reads the bodies from `src/mesh/`'s three-free
modules (`extent.ts` and what it imports), so it measures what is drawn (*2.3*); a test walks
the imports of `src/core/` and `src/catalog/` and fails on any that reaches three.js.

**`alukit serve`** serves the built app (`dist/`, rebuilt by the CLI when its source hash
changes) from `node:http`. **v1 limit** (*2.3*): `serve` does not rebuild `dist/`; it refuses to
start without a build and says to run `pnpm build` (v1.1). The same server module mounts in Vite's
dev server while AluKit itself is developed (`ALUKIT_PROJECT=<dir> pnpm dev`, *2.3*), with the
same session, token and checks in front of every request, Vite's own included, and Vite's CORS
middleware off. Review 1 suggested Vite in middleware mode as the only server; that would put
Vite's HMR socket into every user's runtime, a second surface to secure, so it is not adopted
(call 17).

**Versions** (as of 2026-11-26; each is the registry's `latest`, *verified by review 1* with
`npm view`):

| Package | Version | Note |
|---|---|---|
| [three](https://www.npmjs.com/package/three/v/0.187.0) | 0.187.0 | `GLTFExporter` not used (§9) |
| [vite](https://www.npmjs.com/package/vite/v/8.4.0) | 8.4.0 | published 2026-11-26, the day it was pinned |
| [preact](https://www.npmjs.com/package/preact/v/11.2.0) | 11.2.0 | 11.0.0 is eight weeks old |
| [@preact/signals](https://www.npmjs.com/package/@preact/signals/v/2.11.4) | 2.11.4 | |
| [zod](https://www.npmjs.com/package/zod/v/4.6.7) | 4.6.7 | JSON Schema with `io: "input"` (§7.4) |
| [camera-controls](https://www.npmjs.com/package/camera-controls/v/3.1.2) | 3.1.2 | its v3 API not yet verified |
| [vitest](https://www.npmjs.com/package/vitest/v/5.1.2) | 5.1.2 | |
| [@playwright/test](https://www.npmjs.com/package/@playwright/test/v/1.65.1) | 1.65.1 | also runs `snapshot` |
| [@biomejs/biome](https://www.npmjs.com/package/@biomejs/biome/v/2.6.9) | 2.6.9 | lint and format: one fast binary instead of ESLint + Prettier |
| [typescript](https://www.npmjs.com/package/typescript/v/7.0.2) | 7.0.2 | type-check only; Vite transpiles. Its package exposes no compiler API at `.` (review n3); nothing here imports it |
| [pnpm](https://www.npmjs.com/package/pnpm/v/12.23.0) | 12.23.0 | the registry's `latest` (review n1) |

- **Exact pins and a lockfile** (review n2, §9 of review 1). `save-exact=true`, `pnpm-lock.yaml`
  committed, installs with `--frozen-lockfile`. vite 8.4.0 is one day old at pinning; M0's smoke
  test decides, and a package that fails drops to its previous release. *2.3*: M0 kept every pin
  on Node 26.13.1 and pnpm 12.23.0. pnpm 12's minimum-release-age rule refused vite 8.4.0, so
  `pnpm-workspace.yaml` excludes it from that rule, an exclusion to drop once 8.4.0 is old enough
  (open).
- **Node 26 LTS** (D15), pinned in `.nvmrc` and switched with [nvm](https://github.com/nvm-sh/nvm);
  `engines.node` is set to match at M0. On Node 26.13.1 (`process.release.lts` is set), a `.ts`
  file runs without a flag or a warning (*verified 2026-11-26*). Vite 8.4.0
  (`^20.19.0 || >=22.12.0`), Vitest 5.1.2 (`^22.12.0 || ^24.0.0 || >=26.0.0`) and camera-controls
  (`>=22`) all accept it (*read: review 1 §9*). If M0 finds a problem, the fallback is Node 24 LTS
  (type stripping stable from 24.12.0, per [Node's docs](https://nodejs.org/api/typescript.html)).
- **pnpm without Corepack.** Node 26's distribution ships no `corepack` binary (*verified on
  26.13.1*; 24.18.0 still has one). `npm install -g pnpm@12.23.0` inside the nvm Node works
  (*verified: pnpm 12.23.0 runs on 26.13.1*;
  [pnpm installation](https://pnpm.io/installation)). `package.json` records it in
  `packageManager`. M0 writes the exact steps into the README.
- **Type stripping rules** (review m4, [Node docs](https://nodejs.org/api/typescript.html)):
  erasable syntax only (`erasableSyntaxOnly`: no enums or parameter properties); imports carry the
  `.ts` extension and use `import type` (`allowImportingTsExtensions`, `verbatimModuleSyntax`);
  no `.tsx` in anything the CLI imports; no `.ts` under `node_modules`, so the CLI runs from a
  checkout or a link and a future npm package needs a build. `tsconfig` paths do not work at run
  time; internal aliases use `package.json`
  [subpath imports](https://nodejs.org/api/packages.html#subpath-imports) (`#core/*`), which Node
  resolves natively (*inferred; verify at M0*).

## 11. The Forseti catalog (D4)

1. **Bulk import** (a script, deterministic).
   - Fetch the Store API products and variations; variations come only from
     `products?type=variation`, deduplicated by id (*read: survey §1*).
   - Classify each product by the survey's rules. Anything that fits no kind becomes `generic`,
     so every orderable SKU lands somewhere (review B3).
   - Classify each variation attribute, from a reviewed table in the importer: a **size** makes
     separate items (carriage 15/20/25/30), an **option** becomes an item option (finish, hand,
     material; `-pp` is black), `Unidades` is a **pack**, a **length** is a stock offer (rails).
   - Parse kit contents from descriptions ("Item (code): n unidades"), and kg/m, maximum length,
     groove and tap from profile descriptions.
   - Emit items and offers with regular and sale price, `in_stock`, the shop's weight as
     `ship_mass_kg`, URL and read date. *2.3* (zp): a price the shop lists at 0 is null, with a
     note beside its source.
   - Profiles get `sale: cut` (40–3000 mm, ±1 mm, 10 mm steps). The 80x80 is named "1 metro" in
     the shop, so its rule is confirmed at import (*read: survey §1*).
2. **PDF tables.** Map pages to families and parse A, Ix, Iy and kg/m per profile; material
   6063-T5, E 69,000 MPa (p. 6).
3. **Sections**, for every profile stem (review M6): 27, 8 `exact` and 19 `parametric`, where
   draft 2 counted 25 (*2.3*; M2b); *2.3*, after the traced sections: 9 `exact`, 8 `traced` and
   10 `parametric`. The **reference project's profiles go first** (M2a), the rest in M2b.
   - **`exact`** from the PDF's vector paths: 8 of about 20 catalogue profiles (p. 11, 14, 15, 16
     ×2, 18, 19, 21; *verified by review 1*). Six agree within 1 %; the 40x40 leve and the 20x60
     are 3–4 % off and enter as accepted mismatches until checked by hand (*read: survey §4*).
     *2.3*: a ninth, the 20x20 V-slot, which p. 10 draws as a vector path where M2b read a raster;
     its inertias are 1.4 % over the printed ones, an accepted mismatch.
   - **`parametric`** T-slot for every other stem, from the published overall size, groove and
     core dimensions, with `props_ok: false`. This puts every profile on the cut list at once
     (§3.5). The catalogue's other 10 or more profiles and the shop-only stems (PF20-15, PF20-13,
     PF20-21, PF40-11, PF30-11, PF50-01) start here.
   - **Each profile's own groove** (*2.3*, after the round-4 acceptance; F9). A groove type is
     measured on one exact outline (`GROOVE_SOURCE`), its hooks included; every other exact
     outline gets its own `groove_dims`, measured the same way (the median over its grooves). A
     profile drawn as a raster image gets the dimensions its page prints and, for the rest, readings
     off its image with their range (`OWN_GROOVES`, the reviewed table; `read-groove` prints the
     raw edges, and each image's line weight is taken out against the dimensions it prints): the
     40x80 and the 80x80 básico. A closed profile (*fechado destacável*) is drawn with its covers
     in the slots: the dimensions printed behind them are taken, the rest `unread`. The other
     profiles drawn as raster images still take their series' groove (call 62). *2.3*: a traced
     section measures its own on its trace, as an exact outline does, and takes as printed what
     its page prints (call 67); the 40x80 now takes its trace's.
   - Upgrades, as each becomes available: **`traced`** from the page's raster image (accepted
     within 2 % of the published area), or **`exact`** from vendor CAD (the one IGES on the
     shop's media library, PF30-02; GrabCAD models downloaded by Marcio, because GrabCAD blocks
     automated access).
   - *2.3*, **the traced sections** (call 65; [notes](notes/forseti-traced-sections.md)). The
     importer traces each raster drawing in its reviewed table `TRACES` (`trace.py`): the 50 %
     coverage contour by marching squares, simplified by Douglas–Peucker, the scale and the
     outline stroke's margin fitted by least squares to the printed size and groove dimensions,
     the margin taken off by an exact inner offset, the box and the printed bores snapped. Checked
     against four pages that draw a raster under a vector outline, the margin came out within
     0.011 mm and the area within 1.04 %. Eight are accepted, the worst at −1.34 % of area and
     +1.48 % of inertia: the 20x20 T-slot, the 30x30 básico, de face and centro M8, the 40x80,
     the 45x45 básico and parafuso, and the 50x50 (against the shop's kg/m, its table on p. 20
     repeating another profile's values). Five fall outside and stay envelopes, the trace's
     errors in their note: the 20x40 (its bores), the 30x30 de canto and abaulado, the 80x80
     básico and the 40x40 fechado. The C-beam is a line drawing with no fill, and four stems have
     no drawing. A square profile printing two inertias gives the smaller to its outline's weaker
     axis (call 66).
4. **Family modelling by agents.**
   - For connectors, fasteners, linear parts and accessories, one agent per family reads the
     catalogue and shop pages and writes `families/*.json` (mounting, fastener sets per system,
     `requires`, pivot and splice geometry, fits, ratings) with provenance.
   - A second agent reviews it independently (a lesson from the reference project).
   - The parts the reference project uses go first, then the rest.
   - **v1 state** (*2.3*): the first families are modelled and reviewed once. The other
     connectors carry the systems they fit, read from their names, and say in their provenance
     that they have no mounting model yet: no frame, mounts or fastener sets. The rest is later
     layer-2 work. *2.3*, after the round-3 acceptance: the base-40 quick connector CN40-01 is
     modelled in `families/quick-connectors.json`, its cross hole (Ø18 x 28, 25 from the end, from
     the shop page and the machining article) and its pin's head (A and B from p. 24's table, its
     height and dome measured on the drawing as estimates; call 55), each field with its source. The
     importer's reviewed table `MODELLED_CONNECTORS` names it, so the build lists its catalogue page
     and drops the "no mounting model yet" note there; its other bases are not modelled. *2.3*,
     "Forseti's L shapes": the pins of bases 30, 45 and 50 (CN30-01, CN30-01R, CN45-01, and
     CN50-01, the same part as CN40-01) have their heads too, with no cross hole: its depth for
     those bases isn't read. An entry of `MODELLED_CONNECTORS` may also cite a shop drawing's URL.
     *2.3*, "Real connectors": CT38-08's mounts have fastener sets, from the shop's kits
     CT38-08-K4050 (bases 40 and 50: PAM408-20, ALM-8, APM-8, PSM-8), K45B (base 45 básico,
     PAM458-20) and K45P (base 45 parafuso, PCI8-20 into a hex nut), and on base 30 an inferred
     set (`est`: PCI8-16 into PRT30-08, p. 56); call 198. The hammer screws' heads come from
     p. 58, PRT30-08 from p. 56; ALM, APM, PSM and PCI8 are new fragments. Each drawn connector and
     each fastener its sets use says what it is made of (`surface`), read from its shop name
     ("aço galvanizado", "inox", "pintura eletrostática preta", "alumínio"); call 194.
5. **Services.** The machining services guide (56 pages, outside the API: mitre 1–60°, threads,
   connector holes, access holes, parallel holes) goes into `services.json` by hand, with page
   references. Not in v1 (*2.3*; §3.1): v1 prices machining by covering cost lines.
6. **Overrides** with `expect`: the 40x80's strong-axis inertia (printed 6.55 for 65.5 cm⁴, a
   lost digit; *corrected 2026-11-26 by M2a: the labels are not swapped*) and the 40x40 fechado's mass; other inconsistencies as accepted mismatches with notes
   (*read: survey §7*).
7. **Clone ratings.** HIWIN HG values for the HGR/HGH rails and carriages go once into
   `catalogs/ref-hiwin/`; Forseti's items point at them with `clone_of` (review m8). Two HIWIN
   editions print different moment ratings (MP, MY); the catalog keeps the cited edition's, with a
   note that the other's are lower. Which to use is open until loads are checked (v2).
8. **`alukit catalog check forseti`** produces the computed-vs-published report.
9. **Photos** (*2.3*; cp 1–10). The importer's `pictures` command gives each item the photo of the
   shop record its price was read from, whose SKU must be the one its offer orders, and never
   matches by name. It downloads into the gitignored cache, only to update them, one request at a
   time, over a second apart, following robots.txt, from the shop's own host, and it stops when
   the shop refuses. `build-pictures` then makes `catalogs/forseti/pictures` from those files, with
   no requests and byte for byte the same each time. 1,033 of the 1,034 items have one: 233 their
   own, 800 their product's, in 413 files (1.7 MB). Every photo was looked at beside its product's
   name and the items it is used for. The reviewed tables replace 128 dimensioned drawings with
   the product's main photo, mark 14 groups of pictures uploaded more than once, say that 4 more
   items' photos are only their product's, and give PF30-04, whose picture is another profile's,
   none.

## 12. v1 milestones (review M9)

Every "done when" is a test or a measurement that can fail. Synthetic fixtures in
`tests/fixtures/` keep D2 (no projects in this repo) and still exercise what the reference project
needs:

- `catalogs/test/`: a small synthetic catalog (two T-slot bars with parametric sections, an RHS,
  a threaded rod and a tube sold in stock lengths, a rail sold in stock lengths with
  `factory_E_mm` and its carriage with a `run` datum, a bracket with per-system fastener sets and
  a sleeve, a hinge with pivot geometry, a splice stud, fasteners sold in packs and in a kit,
  regular and sale prices, and an offer priced as a quoted range). *2.3*: beside it, one small
  synthetic catalog per milestone that needed items `test/` does not hold, so no milestone moved
  another's oracle: `ref-test/` (clone ratings), `test-geo/` (M3a), `test-gen/` (M3b),
  `test-order/` and `test-order-eu/` (the order rules), `test-joint/` and `test-open/` (the
  acceptance gaps), `test-stud/` (the second run's), `test-seat/` (the fourth run's), `test-span/`
  (gap X4), `test-x/` (the alternative frame's gaps), `test-qc/` (the round-3 acceptance's gaps),
  `test-cover/` (the round-4 acceptance's gaps; the decided frame's ninth run's reuse it unchanged),
  `test-bc/` (butt connectors in 3D).
- `golden-ends/`: the end cases of §4.6 (G1–G21; G27 and G28 since 2.2 and 2.3).
- `golden-gen/`: the generation and cost cases of §4.6 (G22–G26; G29–G34, G35–G37, G38, G39–G45, G46–G48 and G49 to G57 since 2.3).
- `order/` (*2.3*): two suppliers, both READY as written, for the order rules: each test patches
  one condition in, so each rule has a case that blocks and one that does not.
- `base-frame/` (*2.3*): the cart's base frame built by the CLI from an empty project, the oracle
  M4b's mouse script draws against.
- `cart/`: a small synthetic cart with the reference project's classes of construction, and none
  of its specifics: T-slot bars with eccentric anchors and a rolled 40x80, a steel beam, a strut
  bearing on another bar's end, a flat bar flush with a beam's cut ends, a rail run from stock
  lengths with its factory ends at the joint, a pattern of carriages crossing the joint, threaded
  rods cut from stock as the fasteners of a face joint, in sleeves inside a hollow section, at a
  selection of the rail's holes, braces between pivots, a bolted stack of five layers with
  packers, a plate with threaded and countersunk holes, a placeholder, unplaced lines, a price
  band, and cost lines. Its expected outputs are worked by hand.

**State** (*2.3*): every milestone below is done, all on 2026-11-26. Each milestone's calls are in
its note in [`notes/`](notes/README.md); where the build differs from what a row asked for, the row
says so.

| M | Delivers | Done when |
|---|---|---|
| M0 | Scaffold: Vite + TS + Preact + three, Biome, Vitest, Playwright; the CLI entry; the server skeleton; Node 26 and pnpm verified | from a clean clone on Node 26: `pnpm install --frozen-lockfile`, `pnpm test` and `pnpm build` pass; `node src/cli/main.ts --version` runs without a flag or a warning; Playwright sees a non-blank canvas. A failure on 26 is recorded and the pin moves to 24 LTS. **Done**: every check passed from a fresh clone on Node 26.13.1 and pnpm 12.23.0; the pin stays on 26 |
| M1 | Catalog schema (envelope, items and offers, kinds, ratings vocabulary), merge layers, sections with fidelity, generators, section properties, `catalog check`. Draft 2.1's four catalog additions (offer ranges, `factory_E_mm`, part `datums`, sleeves in `mounts`; see the changelog) follow as a small follow-up | the 40x40 básico's exact outline gives 553.5 ± 0.1 mm² and Ix, Iy 9.13 ± 0.01 cm⁴; each generator matches its closed-form A and I within 0.1 %; a test override with a stale `expect` is reported; a family file that changes an importer field fails. **Done**: 553.53 mm², Ix 9.1287 and Iy 9.1307 cm⁴; the worst generator 0.0025 % from its closed form; the four 2.1 additions followed in M2a ([m1](notes/m1-decisions.md), [m2a](notes/m2a-decisions.md)) |
| **M1.5** | **Paper model**: the reference frame's document written against the draft schema, by a throwaway converter from its existing model. Both are kept in this repo's gitignored `internal/` folder, not in the reference project's repo (decision A1 of the build session log; they may move there later) | every body of the reference frame is in the converted document or on a written gap list, and each gap is closed by a schema change in this design or an explicit v1 exclusion. One or two days. **Done 2026-11-26**: every body is in the document; the 20 gaps are closed by draft 2.1 (§16; [findings](reviews/m1.5-paper-model-findings.md)) |
| M2a | Forseti items the reference project uses, the `std` steel and fastener items it needs, `ref-hiwin/` | each item has a section with a declared fidelity and offers with regular and sale prices and read dates; the 8 exact outlines pass `catalog check` within 1 % or are accepted mismatches. **Done**, with `catalog check` passing on all three catalogs; every `std` and `ref-hiwin` number then compared with a public source ([verification](notes/std-hiwin-verification.md)) |
| M3a | Points, frames, placement, end planes in two sweeps and connections, runs, cut list | the end cases G1–G21 (§4.6) and the frame table (§4.4) pass to 0.01 mm; the cart's cut list equals its hand-worked table. **Done**: no golden value was wrong ([m3a](notes/m3a-decisions.md)) |
| M3b | Generation (machining, hardware by system, rail holes and their selections, fasteners and sleeves cut from stock, patterns), BOM, offers and the order list with its rules, costs, price bands and totals, checks, commands with undo, CLI, lock file, canonical form | G22–G26 (§4.6) pass; the cart's order list and totals equal golden files byte for byte, on Linux and macOS; 37 screws pick the cheapest pack cover; each order rule has a test that blocks and one that does not. **Done**, in three parts ([generation](notes/m3b-gen-decisions.md), [the edit path](notes/m3b-doc-decisions.md), [the order](notes/m3b-order-decisions.md)); Linux in CI, macOS in the merge gate (§5.2) |
| Slice | **Early acceptance**: the reference frame's T-slot cut list (run in its own repo) | every T-slot piece within 0.5 mm of the record's drawn length, compared as §13 test 1 says, or on a written exceptions list with its reason. **Passed**: the largest difference 0.04 mm. Two pieces needed stand-ins, for gaps G-A and G-B, since closed by G27 (draft 2.2) and G28 |
| M4a | Viewer: rendering, selection, properties, the server owning the document, event stream, watcher, security | in Playwright: a CLI command appears in two open tabs within 1 s at the same revision; an invalid direct edit makes both read-only with the error; requests without the token, or with a foreign `Origin` or `Host`, get 403. **Done**: the edit showed 4 to 31 ms after the CLI exited ([m4a](notes/m4a-decisions.md)) |
| M4b | Draw tool with snapping and work plane, connect, place part, pattern, catalog browser | a Playwright script draws the cart's base frame with the mouse, and its derived cut list and BOM equal those of the CLI-built fixture. **Done**: byte for byte; `snapshot` came with it ([m4b](notes/m4b-decisions.md)) |
| M2b | The rest of Forseti's catalog, beside M4 | every one of the 1,196 orderable SKUs maps to an offer (a test against the importer's raw dump); every profile stem has a section with a declared fidelity. **Done**: 1,196 of 1,196, checked against a committed SKU list everywhere and against the raw dump when it is present; 27 stems ([m2b](notes/m2b-decisions.md)) |
| M5 | Variants with `only_in`, diff, revisions with stored outputs, the GLB writer, `snapshot`, the skill | a diff across two commits with a lock price change reports it; `revision verify` shows zero drift on an untouched revision; two GLB exports are byte-identical and load in three's `GLTFLoader` with the expected node names and `extras`; an agent with only the skill rebuilds the cart's frame from a text description and `alukit check` passes (a recorded manual run). **Done**, with one difference: the skill's worked example, a work table from the `forseti` catalog, runs as a test, every command as written; a recorded manual run of an agent rebuilding the cart is not in the repository ([m5](notes/m5-decisions.md)) |
| M6 | Custom plates and bent angles with hole features; generic items and placeholders | the cart plate's threaded, countersunk and counterbored holes appear on its machining sheet; the placeholder blocks only its own line in the golden order file. **Done**; the placeholder holds its own group (§5.5, *2.3*), and G28 closes gap G-B ([m6](notes/m6-decisions.md)) |
| M4c (*2.3*) | The v1 gaps between this design and the build: the variant switch, export and revisions in the top bar, the section plane, the Open items, Params and Decisions tabs, pivots and fastened face joints in Connect, `catalog search` and `catalog import`, `derive --select` | each missing feature of the design-vs-built record ([`notes/design-vs-built.md`](notes/design-vs-built.md), entries 3, 4, 5, 12) is built and tested, and no golden value moves. **Done** ([m4c](notes/m4c-decisions.md)) |
| Gaps (*2.3*) | The model gaps the acceptance found (§13): fit by role (A1), joint recipes (A2), face contact on a section's inner faces (A3), end holes (A4), cost lines in variants (A5), `services_on` lists (A6), a sleeve's hole clearance (A7) | each is closed at its root, with a failing test written first; G29–G32 (§4.6) pass against independent hand scripts; G1–G28 and the cart's outputs do not move. **Done** ([acceptance gaps](notes/acceptance-gaps.md), [A3](notes/a3-face-contact.md)) |
| Gaps, run 2 (*2.3*) | The gaps the acceptance's second run found (§13): a through-fastener for two ends (A9), a connector's machining at positions (A8) | each is closed at its root, with failing tests written first; G33–G34 (§4.6) pass against independent hand scripts; G1–G32, the cart's and the base frame's outputs do not move. **Done** ([acceptance gaps, second run](notes/acceptance-gaps-2.md)) |
| Gaps, run 4 (*2.3*) | The joint geometry the acceptance's fourth run found (§13, F2): an end hole along its fastener's axis, a butt's end face on its face, a head on material | each is closed at its root, with failing tests written first; G35–G37 (§4.6) pass against independent hand scripts; no earlier value moves, and the new checks' diagnostics on earlier fixtures are listed in §4.6 and the cart's hand script. **Done** ([f2](notes/f2-joint-geometry.md)) |
| Gaps, round 4 (*2.3*) | The gaps the round-4 acceptance found: a cross hole drilled into a face another member covers (X9), a head under the lips credited with the face beside the opening (F8), the 40x80 and the 80x80 básico taking the 40x40 básico's groove (F9); the machining sheet naming each hole's face | each is closed at its root, with failing tests written first; G49 (§4.6) passes against an independent hand script; no golden value or fixture diagnostic moves; the Forseti end-to-end test's head on the 80x80 básico bears 38.75 %, a warning, where it bore 54.41 %. **Done** ([x9](notes/x9-f8-f9.md)) |
| Gaps, ninth run (*2.3*) | The gaps the decided frame's ninth run found (§13): a cover that arrives after assembly could not be written (F11), and a cross hole's face could be named only in the catalog (F12) | each is closed at its root, with failing tests written first (12 of the 13 new tests fail on the base, the 13th guarding the unchanged error); G50 (§4.6) passes against an independent hand script; no golden value or fixture diagnostic moves (175 cases); the acceptance frame's check is unchanged. **Done** ([f11](notes/f11-f12.md)) |
| Gap X11 (*2.3*) | The gap an acceptance run measured: the room a frame stands in, modelled as placeholder parts, entered the BOM, the order and `bbox()` (X11) | closed at its root, with failing tests written first (25 fail on the base, the inspector's does not load, and two guards pass); G51 (§4.6) passes against an independent hand script; no golden value or fixture output moves (187 cases); the run's frame with its room marked context: `bbox().z` 2230, not 2260, the room's placeholder lines and reasons gone, its check otherwise unchanged. **Done** ([x11](notes/x11.md)) |
| Gaps, round 3 (*2.3*) | The gaps the round-3 acceptance found (§13): an access hole at its connector's core and connectors placed by a recipe (X7), a connector's own head and a domed head under the lips (X8), a far-face head only on the hole F2 makes (F7); the quick connector's data in the Forseti catalog | each is closed at its root, with failing tests written first; G46–G48 (§4.6) pass against independent hand scripts; no earlier diagnostic moves. **Done** ([x7](notes/x7-x8-f7.md)) |
| **Acceptance** | §13 | §13. **Passed on run 3.** Runs 1 and 2 passed tests 1–4 and failed on model gaps, which were fixed at their root (G29–G34) |

## 13. Acceptance (review B2, M9)

**Scope, in writing.** Acceptance is the reference project's **frame structure** (an internal lab
rack), modelled in its own repo:

| In | Out |
|---|---|
| Every structural body: T-slot bars, steel sections (the main beam, rolled angles, flat bar), threaded rods cut from stock as fasteners with their sleeves inside hollow sections (§4.5), linear rails as bars with their carriages placed on them, plates, connectors and fasteners, packers and pads | **The drive and the dampers** (v3 mechanisms), and all motion |
| Splices and runs, braces cut between pivots, ends bearing on other bars' ends, bolted stacks of several layers, patterns of repeated stations and selections of rail holes, unplaced lines | Loads and utilisation (v2); a part's own mounting hardware beyond unplaced lines (§4.7) |
| The record's cost lines that are not parts (machining, steel work, assembly, freight, contingency), as `costs` | The record's unused alternatives: they live in their own variant |

**Oracle.** The record's files disagree on revision, price basis and lengths (*read: review 1
M9*), so the reference project's repo names the files, the revision and the tolerances before
acceptance starts. The tests then are:

1. **Cut list**: every bar within 0.5 mm of the record's **drawn** length for it, or on a written
   exceptions list with the reason. The drawing is the oracle, not the bill: the paper model found
   the bill ordering spliced members node to node and some members by estimate, while the drawn
   geometry matched the end-plane rules every time (*measured by M1.5*). A bar is compared by
   `cut_mm` when both its ends are square, and by `centre_mm` when either end is angled, because
   the record draws an angled end as a square prism from its centre-line point. A member the
   record draws as one body and AluKit splits at a splice compares the sum of its pieces and
   gaps. A bill line that differs from a drawing AluKit matches is an error in the record, so an
   allowed exception.
2. **Mass**: the frame within 1 % of the record, with the difference split per line.
3. **Cost**: the vendor's lines to the cent on a frozen price snapshot (the lock), on regular
   prices. With the cost lines entered and the record's spread of catalog prices entered as
   `price_bands` (§4.11), the totals match the record's raw low, likely and high.
4. **Counts**: pack and kit quantities equal the record's, unplaced lines included (§4.7), or the
   difference is explained.

Acceptance **fails** if any exception is caused by a gap in AluKit's model. An exception may only
be an error in the record or a deliberate scope exclusion from the table above.

**Run, 2026-11-26** (*2.3*; the details stay with the reference project). Tests 1–4 **passed**:
every bar within 0.05 mm of the record's drawn length; the mass within 1 %; every vendor line to
the cent on a lock frozen at the record's price date; pack and kit counts equal. Every exception
was an error in the record. Acceptance still **failed** by the rule above, on gaps in AluKit's
model: A1 (a connector whose mount holds a sleeve could fit no bar) and A3 (a block on an angle's
inner leg could not be a layer), with smaller gaps A2 and A4–A7. All seven are fixed at their
root (§3.4, §4.5, §4.10, §4.11), with golden cases G29–G32 (§4.6).

**Second run, 2026-11-26** (*2.3*). With A1–A7's constructs in place of the first run's workarounds,
tests 1–4 **passed with no exception at all**: every exception of the first run had been an error in
the record, which its owner fixed. Acceptance still **failed**, on one gap in AluKit's model, A9:
one stud through a tube in one sleeve into a bush on each side could be written only with two of
everything, or with a `fit` error on the second end. A second gap, A8, moved no test but put a
connector's several taps and holes, and a splice's several studs' taps, at one point without a
diagnostic. Both are fixed at their root (§3.4, §4.5, §5.5), with golden cases G33 and G34 (§4.6;
[notes](notes/acceptance-gaps-2.md)).

**Third run, 2026-11-26** (*2.3*): **acceptance passed.** With A8's and A9's constructs in the
document, tests 1–4 passed with no exception, and every compared number equals the second run's.
`held_by` removed the second run's two `fit` errors, and the positioned machining took the coincident
ops from 16 to none and the splice taps to the record's count. AluKit's `check` raised one error, a
fault in the record itself (two screws of a joint leave the block they fix), confirmed by hand.
One minor finding moved no test: an end tap is not checked against the section's cores, so a tap
written with no position on a section with no centre core passes silently (a v1 limit, §5.5).
*Closed after the run* (*2.3*): a tap into a bar's end on none of its section's cores is a
`machining` error, and a section that gives no core positions an info
([notes](notes/v1-limits-closed.md) 16–21). With it, the reference document's single-screw end joints, where the
record says only "the profile's tapped core" on sections with no centre core (an open item in the
third run), are `machining` errors that hold the order until the record names the core. No
compared number moves: the check is right, and the question is the record's.

**Round 3, 2026-11-27** (*2.3*): the decided frame's sixth run passed all four tests; the alternative
frame's third run passed its four tests and failed on gap X7 alone, now closed. A quick connector's
cross hole could not be placed over its core, so a two-core end drilled both holes in one place.
Two smaller gaps moved no test: a connector's own head was not seated, and a domed head was checked
as a cylinder (X8); and a far-face head was seated where F2 had refused its hole, along the end's
normal (F7). All three are fixed at their root (§3.4, §4.5, §5.5), with golden cases G46–G48 (§4.6;
[notes](notes/x7-x8-f7.md)).

**Round 4, 2026-11-27** (*2.3*): the decided frame's seventh and eighth runs passed all four tests,
with the quick connector written natively. The alternative frame's fourth run passed its four tests
and failed on gap X9 alone: the cross hole was drilled from the face nearest its core even where
another member stood in front of it. With X9, the bearing under the lips (F8) and each profile's own
groove (F9) fixed at their root ([notes](notes/x9-f8-f9.md); G49), **the alternative frame's fifth
run passed on both variants**, on the same project head: every cross hole on a clear face, the 36
new head warnings each a bearing below half. Both frames now pass acceptance.

**The decided frame's ninth run, 2026-11-27** (*2.3*): **passed** all four tests, with X9, F8 and F9
in place and every cross hole's face named as the project's record names it. It found two gaps in
X9's check that moved no test. Five holes can be reached only from a wall's side, and the record
makes them before the frame is set against the wall; with the walls as placeholder parts, nothing
could say so, so each was a `connection` error (F11). And a face could be named only on a catalog
recipe, so the faces took 8 recipes and 5 split butts (F12). Both are fixed at their root (§3.4,
§4.4, §4.5, §4.7), with golden case G50 (§4.6; [notes](notes/f11-f12.md)): with the walls marked
`after_assembly`, the five errors become warnings, and nothing else in the frame's check moves.

**Gap X11, 2026-11-27** (*2.3*). An acceptance run's room (three walls and the floor, placeholder
parts so that X9 and F11 could read them) entered the BOM, the order, as placeholder lines that
block it, and `bbox()`: its floor slab, 30 thick under z = 0, put the frame's size check at 2260
where the frame is 2230 tall. With context (§4.4; G51; [notes](notes/x11.md)) and the room marked, measured on a
copy of the run's document in each variant: `bbox()` 4900 × 1420.61 × 2230, the check's margin 100,
not 70; the four placeholder lines and their four `placeholder` reasons gone; derive's diagnostics
identical, every cross hole's cover and warning included. The order stays blocked by its own other
reasons. Marking the room is the run's own change, in its project.

**Butt connectors in 3D, 2026-12-01** (*2.3*, bc; G52–G57). This is not an acceptance run.
[The note](notes/butt-connectors-3d.md) says what has been checked. *2.3* The designer review has
been done on the build at `9c02e38`, and its important findings are fixed (calls 170–173); the
designer is to check those cases again. Still to do are the full gate, the timings, the final
comparison with the version before, and the rest of the browser and accessibility checks.

## 14. Calls made without asking (veto any)

1. Z-up mm world (the Fusion frame); conversion only in the scene and GLB.
2. The UI is in English; vendor names stay as published (Portuguese).
3. Desktop, mouse and keyboard only, for editing in v1. The Quest sees the GLB.
4. A project is `alukit.json`, `alukit.lock.json` and `revisions/`; `.alukit/` holds per-machine
   state and is gitignored.
5. A small safe expression language, not JavaScript; trig in degrees.
6. The default connection is a butt with an angle bracket (no machining). The through bar is the
   one passing through the point, else a vertical, else the lowest id; its end covers. *2.3,
   decided by D-UX-9*: that rule stays the default, and the corner rule (`prefer`,
   `defaults.corner`: `vertical`, `x`, `y`, `first`) chooses another per call or per project
   (§4.5).
7. Importers may be Python (PyMuPDF is the right tool for PDF vectors); the tool itself is
   TypeScript.
8. The SSE wire format read with `fetch`, not websockets; localhost only. The token is
   delivered once in the URL fragment, then sent as an `Authorization` header (§7.2).
9. Biome instead of ESLint + Prettier; TypeScript 7 for type-checking.
10. *New.* "Member" is renamed **bar** (D14) and "joint" **connection**.
11. *New.* **The lock file pins catalog data.** A correction reaches a project only through
    `alukit lock update`, which shows its effect; `check` says when the lock is behind.
12. *New.* Prices default to the **regular** price; a sale price is used only when the project
    says so.
13. *New.* An **estimated price blocks** the order by default (the rule can be switched to warn).
14. *New.* Units come from the field name's suffix, from a fixed list, and the loader converts;
    values stay as their source prints them.
15. *New.* A `std` catalog of standard steel shapes and fasteners; the generic T-slot catalog is
    dropped.
16. *New.* AluKit writes GLB itself instead of using three's exporter.
17. *New.* `alukit serve` serves the built app; Vite runs only while developing AluKit (review 1
    §7's alternative declined, §10).
18. *New.* Undo is linear and server-side, and does not survive a server restart.
19. *New.* `removeEntity` refuses when the entity is referenced, unless `cascade`.
20. *New.* Face connections check contact and never move bars: v1 has no constraint solver.
21. *New.* Patterns are translations only; mirror and array create ordinary entities.
22. *New.* Nesting is a heuristic (first-fit decreasing, then cheapest stock per bar); no exact
    search in v1.
23. *New.* Fastening stacks report their grip; the fastener-length check is v1.1.
24. *New.* Outputs quantise lengths to 0.01 mm, angles to 0.01°, mass to 1 g.
25. *New in 2.1.* The grip is the layers and declared gaps; the stack is listed beside it. Washers
    join the grip with the fastener-length check in v1.1 (§4.5).
26. *New in 2.1.* A rail's hole layout follows how it is sold: from a factory end for a stock
    rail, centred only when drilled to order; with no `holes`, a stock rail warns and lays out
    from end `a` (§4.7).
27. *New in 2.1.* A `bolt` through layers generates an ISO 273 medium-series clearance hole in
    each (§4.5).
28. *New in 2.1.* `spacer_mm` is measured along the through face's normal, not along the butting
    bar's axis (§4.5, G17).
29. *New in 2.1.* Price bands live on the project, selected by supplier, kind or item, not by
    tag: a BOM line is per item, and a tag would split it. An offer's own quoted range wins
    (§4.11).
30. *New in 2.1.* Equivalent rolls are never normalised by canonical form; writers pick the
    smallest (§4.4).
31. *New in 2.3, open.* A hole a sleeve passes takes ISO 273 medium for the sleeve's outside
    diameter, the next row up between rows (an inferred rule); `clearance_mm` overrides it (§4.5).
32. *New in 2.3, open.* The draw tool's work plane defaults to the ground, not to a plane that
    faces the view (§8).
33. *New in 2.3, open.* A bent angle's K-factor is required, with no default (§4.8).
34. *New in 2.3, open.* `alukit snapshot` always renders in a fresh headless page, never in an open
    tab (§7.3).
35. *New in 2.3.* Edits made while a variant is shown go to the document as written (§8).
36. *New in 2.3, after acceptance run 2, open.* A shared through-fastener is written as two butts,
    a connector each, the second `held_by` the first, not as one butt whose fastener set counts
    once per connection (§4.5).
37. *New in 2.3, after acceptance run 2, open.* A connector's positions are read in the butting
    bar's section at either end, not turned to suit the end, so an asymmetric pattern is placed as
    written (§3.4).
38. *New in 2.3, after acceptance run 2, open.* One op made twice at one place is an error, which
    blocks the bar's supplier, not a warning (§5.5).
39. *New in 2.3, after acceptance run 3, open.* A thread the vendor does not label a core with is
    judged as a cut thread, and fits when its tap drill is at most one pitch over the core (and the
    core no wider than its largest 6H minor diameter, §5.5). The one-pitch limit on drilling up is
    inferred, not read: no section states the wall around its cores. The vendor's own labels fit
    regardless (§5.5, step 1), so the limit judges only unlabelled cores and other threads.
40. *New in 2.3, after acceptance run 4, open.* An end hole is a screw's clearance when the
    connector also taps the butting end at its position; the pairing is read from the connector's
    own `requires`, not from a field naming the fastener (§3.4).
41. *New in 2.3, after acceptance run 4, open.* A screw into a butting end that meets a side face
    at an angle is an error with no hole, not an angled side hole (§3.4).
42. *New in 2.3, after acceptance run 4, open.* Any overhang past `tol.len` warns unless the
    connector or `defaults.butt` allows more; the overhang is the farthest end-face vertex from
    the face, so a corner past two sides counts its diagonal (§4.5).
43. *New in 2.3, after acceptance run 4, open.* A seat on less than half its annulus warns; the
    half is fixed, not set by the project (§4.5, §5.5).
44. *New in 2.3, after acceptance run 4, open.* The stack's first washer is under the head and the
    next under the nut; a part with no bearing diameter in its item is not checked (an info).
    *Revised after the alternative frame's acceptance (F2a):* an item that cites a standard takes
    the diameter from that standard's table when catalogs are linked, so the lock holds it and
    derive still reads only the lock; an item that cites none is not guessed at (§3.3, §4.5).
45. *New in 2.3, after the alternative frame's acceptance, open.* A blind fastener's hole is its
    maker's `hole_mm`, never a clearance table's: with none, a `face` error. It grips the near wall
    of a hollow last layer and the whole of a solid one, and its grip range is checked when the
    item states one (§4.5).
46. *New in 2.3, after the alternative frame's acceptance, open.* A solid through bar, and a bar
    of a butt's stack, are held by a screw through them when the connector requires a
    `through-hole` with no depth at a place where it taps the butting end, and a screw or bolt of a
    chosen fastener set is thinner than that hole. Which fastener passes which hole is not read: any
    headed one of the chosen sets counts (§3.4).
47. *New in 2.3, after the alternative frame's acceptance, open.* A butt's stack holds bars only:
    a part is placed in stage 4, after the cuts a stack sets. A stack bar is held only by a screw
    from the through bar's far side, so a screw from the butting side into a tap in the through bar
    leaves it a `fit` error, and an access hole or a counterbore under a stack is a `connection`
    error (§4.5).
48. *New in 2.3, after the alternative frame's acceptance, open.* The Forseti importer cites a
    standard for a screw family only where its type fixes the head (socket cylindrical, button,
    low and hex heads), as an estimate, since the shop names none. It cites none for countersunk
    heads (their seat is a cone), the Phillips pan head (ISO 7045's and DIN 7985's differ), nuts
    (the shop's own tables are DIN 934's, not ISO 4032's) or washers (its plain washers are not all
    ISO 7089's). A table gives `dk` for a round head, not `dw`, so the seat is read to the head's
    outside diameter, as F2's items give it (§3.3).
49. *New in 2.3, after the alternative frame's acceptance, open.* Where a butt connector's screw
    head sits is read from the connector's own `requires`, as call 40's pairing is: a
    `through-hole` at the tap's place means through the bar from its far face; none means under the
    near face's lips. A T-nut in the chosen sets of a screw under the lips is its head's seat, and
    no seat of the head on it is reported (the T-nut's footprint is not an item field); a washer
    goes under a head on the far face only. A butt through a bar's end is not seat-checked (§4.5).
50. *New in 2.3, after the alternative frame's acceptance, open.* A tap is an error when more than
    half its tap drill's circle lies in a groove's opening, the threshold F2's seats use (`SEAT_MIN`);
    a tap that breaks into an opening by less is not flagged. The circle is the tap drill's (d − P,
    as `coreTaps` reads it), not the thread's major diameter, since the drill is what leaves wall
    or not.
51. *New in 2.3, after the alternative frame's acceptance, open.* A sleeve through both walls is a
    stated mode (`walls: "both"`), not inferred from its length: a sleeve of `bore + 2t` written
    without it keeps its draft 2.3 meaning, so no project moves. Its length stays the author's
    expression; a mode that set it would hide a sleeve cut short or long.
52. *New in 2.3, after the round-3 acceptance, open.* A hole in the butting bar's side at a
    position goes in from the face of the box nearest the position, ties to the first of `+y`, `-y`,
    `+x`, `-x`, and must reach it: the vendor states the hole's size and its distance from the end,
    not the face, and a hole that stops short of its core holds no bush. A requirement cannot name
    its face in v1; a 40x40's centre core keeps the draft's `+y`, and an 80x80's diagonal cores go
    in from opposite faces. *2.3*, after the round-4 acceptance: a requirement or a mount's hole may
    name the face, and the nearest face is taken only where its mouth is clear (call 57).
53. *New in 2.3, after the round-3 acceptance, open.* A connector in a recipe's fastener set is
    placed, the recipe being the one place v1 states where connectors sit: at each hole of its
    mount, with its own machining and head. Its own fastener sets are not brought, an error rather
    than parts silently left off. A butt's connector counted by `qty` is still counted, not
    placed: a headed one above one is an error that points to a recipe, rather than a guess that
    spreads the copies over the end's cores.
54. *New in 2.3, after the round-3 acceptance, open.* A connector has a head of its own when its
    `dims` give `dk_mm` or `dw_mm`, read as a screw's are (`d_mm` its shank, `k_mm` its height);
    the head is seated by F2b's rules at the connector's place. What holds the pin in its core (the
    cross bush and its set screw) is not checked.
55. *New in 2.3, after the round-3 acceptance, open.* A domed head is a cylinder up to its rim and a
    spherical cap of radius `rf_mm` above it, ISO 7045's model, for any fastener or connector that
    gives `rf_mm`. Forseti's quick connector's `k_mm` 4.48 and `rf_mm` 17.5 are estimates read off
    the vector drawing on p. 24, scaled by its printed ØA, and checked by a second reading; the
    table prints neither. The drawing's other diameters stand up to 0.22 off their printed values,
    so the height is taken as ±0.2.
56. *New in 2.3, after the round-3 acceptance, open.* A far-face head is seated only where F2 made
    the hole, on that hole's axis, which F2 drills square to the face. It is checked after F2, not
    beside it: a screw off square to a side gets F2's error alone, since it has no hole to pass.
57. *New in 2.3, after the round-4 acceptance, open.* A hole in a butting bar's side needs its mouth
    clear: another member's body, a bar's outline between its end planes or a placed part's box,
    standing within the tool's room along the hole's axis over the mouth's disc covers it, whatever
    share of the mouth it takes, since a bush driven in through the mouth needs all of it. The room
    defaults to 30 mm (an estimate: the reach of a bush driver or a hex key held square to the face;
    no vendor states it), and a requirement's `access_mm` replaces it. Contact alone was not enough:
    in the acceptance frame the shoes and beams stand 2 mm off the posts' faces. Of the faces that
    reach, the nearest clear one wins, ties to the first of `+y`, `-y`, `+x`, `-x`; a named face is
    kept even when covered, an error, since whoever named it may know what derive does not.
    *Refined after the decided frame's ninth run* (call 63): a member placed after assembly does
    not cover a joint made before it, so a face only such members cover is a warning, not the
    error, and derive's own choice prefers it to a face a member there at the joint covers.
58. *New in 2.3, after the round-4 acceptance, open.* A side hole with no position stays on `+y`
    while `+y` is clear (as draft 2.3 put it, so no uncovered hole moves); where `+y` is covered it
    goes to the nearest clear face that takes it at least as far toward the centre. With no clear
    face it stays on `+y`, an error naming every member in front of a face. A hole the project
    writes on a bar is not judged: one under a part may be a fastening's.
59. *New in 2.3, after the round-4 acceptance, open.* The machining sheet lists each bar line's
    machining in the cut list's words, so the face a hole is drilled from is on the sheet the shop
    reads, not only on the cut list.
60. *New in 2.3, after the round-4 acceptance, open.* A head under the lips bears on the section's
    material 0.1 mm above the lip's depth, less its holes and the groove's declared opening: the
    lips' underside as the outline draws it. A `tslot` envelope draws a hook where its groove (the
    type's or the section's own) gives one, and a flat lip where neither does, so a groove with no
    hook gives what draft 2.3 gave (G47's 54.41 %).
61. *New in 2.3, after the round-4 acceptance, open.* A section's own groove dimensions replace its
    type's in every judgement; the type stays the interface for fit. A dimension its drawing does
    not give is `unread`: the head's room and bearing that rest on it are not checked, one info per
    bar item, rather than checked on another profile's number; the envelope is still drawn with the
    type's. Own geometry that gives the lip and no hook means a lip with none.
62. *New in 2.3, after the round-4 acceptance, open.* Forseti's 40x80 and 80x80 básico take the
    groove dimensions their pages print, and the rest read off their raster images: each image's
    line weight is calibrated against its printed values (an empty width reads 0.43 and 0.61 narrow,
    an edge where material ends going in 0.22 and 0.52 deep), and each reading carries a range of
    about ±0.3 mm, the calibration's worst residual. An acceptance run took the 40x80's "4,5" for its
    lip; it is the corner holes' inset, and the lip prints 4. The closed profiles take what their
    pages print behind the covers, the rest `unread`. **v1 limit**: the other profiles drawn as
    raster images (bases 20, 30 and 45, the base-40 shop-only stems, the 50x50) still take their
    series' groove type, measured on another profile, until their images are read (v1.1).
63. *New in 2.3, after the decided frame's ninth run, open.* A cross hole's tool turns when its
    joint is made, so what covers the mouth is judged then. A member states when it arrives, not a
    face why it is covered: a bar or a placed part takes `after_assembly: true`, two times in all, at
    assembly and after it, which is all the runs have needed (a wall the frame is set against, a
    panel fitted last); the cover belongs to the member, so one wall marked once answers every hole
    behind it. A part on a station of such a bar arrives with it. A joint is made after assembly when
    a bar it joins (its through bar, a butting bar, a stack's bar) is placed after assembly, and then
    every member stands, those placed after assembly too, since v1 does not order them among
    themselves. Of the reaching faces, one no member covers wins over one only later members cover,
    which wins over the error; such a hole is a `connection` warning naming the members, since the
    joint cannot be re-tightened, inspected or undone in place once they are there. Alternatives not
    taken: named, ordered stages (more general, but a document-level list, a stage per joint and its
    edits for a need no run has shown; `after_assembly` is their two-stage case and would map onto
    them), a reason written on a named face (per hole, not per member, and no help to derive's own
    choice), and a shorter `access_mm` (a false claim about the tool).
64. *New in 2.3, after the decided frame's ninth run, open.* A connection names a cross hole's face
    per butting end (`hole_faces`): one face for every side hole at the end, or one per hole keyed by
    its position in the butting bar's section, as the connector places it (a hole with none at
    [0, 0]); a position, not an index, because positions are what derive's messages and the
    machining sheet show, and they survive a recipe's holes being reordered. It comes before the
    mount's hole's and the requirement's face. Its mistakes (an end that is not the connection's, an
    end with no side hole, a position with no hole, no connector) are derive's `connection` errors,
    not schema refusals, so a stale entry never drops the joint. Its keys follow the ends through
    every edit and go with them; its faces and positions stay as written, since they are read in the
    butting bar's section, as the connector's are, which no edit turns (§4.5's v1 limit). The app's
    inspector does not edit it in v1: `setConnection` does, from the CLI, the server or an agent.
    *2.3, after the traced sections*: the eight traced profiles and the 20x20 V-slot's vector
    outline now give their own (call 67); the envelopes left (the 20x40, the C-beam, the 30x30 de
    canto and abaulado, and the stems with no drawing) still take their series'.
65. *New in 2.3, Forseti traced sections, open.* A section traced from a raster image is accepted
    within 2 % of the published area and 4 % of the published inertias, where there are any (an
    inertia's error was up to 2.1 times the area's on traces checked against vector outlines), and
    `catalog check` holds its computed values to the same tolerances rather than 1 %; beyond them
    it is an error no override accepts. A trace outside them is not shipped: the section stays an
    envelope, the trace's errors in its note. The 50x50 is checked against the shop's kg/m alone.
66. *New in 2.3, Forseti traced sections, open.* The catalogue's IX is the weak axis's inertia.
    A square profile that prints two (the 30x30 de face: IX 2,58, IY 2,82) gives the smaller to the
    axis its outline is weaker about, so the face plate's stiffening shows on the axis it
    stiffens; with no outline the drawing's order stays.
67. *New in 2.3, Forseti traced sections, open.* A traced section's own groove takes as printed
    what its page prints, and measures the rest on the trace with a range (its uncertainty and the
    grooves' spread). Where the image contradicts a dimension laid over it (the 20x20 T-slot's
    chamber, printed 14,1 and drawn 14.66 wide at the lips), the printed value is the groove's but
    does not calibrate the trace (`printed_only`), and the note gives both.
68. *New in 2.3, after the UX redesign, open.* Dragging a held end frees it: an end a node, a
    station, another bar's end or a butt holds is written as coordinates and dropped from its butt
    (the butt goes with its last end), said by the hint and the joint preview before the release,
    and one undo takes it back. An end a pivot, miter, splice, a named `through_end` or its own
    plane sets is locked instead, and so is one whose moving coordinate a param drives. The other
    way, a held end that cannot be dragged until freed, would block most ends of a joined frame
    ([ends](ux/drag-ends-decisions.md) 9, 10).
69. *New in 2.3, after the UX redesign, open.* The selected bar's label edits the cut length, the
    number it shows and the cut list prints, and says "cut"; a typed cut that puts the end inside a
    bar it can join joins it there, at that bar's face. The inspector's Length field stays the
    design length, "· cut" beside it. A typed cut that reads a param keeps it: the design length is
    written as the cut plus what the ends add or take (`L - 40 + 20`), so the param keeps driving
    the cut (D-UX-17); where no coordinate can hold it, the step is refused (ends 7, 8, 12).
70. *New in 2.3, after the UX redesign, open.* `transform` follows by default: a joined end of the
    rest slides along its own bar to stay on a moved bar it bears on (a post under a rail that
    rises grows with it), and a move that would still break a joint is refused, naming it, with
    `detach` to free it; in the app, Alt. The other default, detaching, would leave a moved
    sub-assembly's neighbours open at every joint without a word ([move](ux/drag-ends-decisions.md)
    3–5, 16).
71. *New in 2.3, after the UX redesign, open.* The Move tool's key is `D` (D-UX-18 has `M` for
    Measure and `G` for the box frame; the editing audit's Duplicate, Ctrl/Cmd+D, starts a Move on
    a copy, so the two share a letter). A part on a station moves only along its bar; off it,
    `transform` refuses it, saying so, rather than turn it into a part at a world pose (move 6, 11).
72. *New in 2.3, 3D editing E1, open.* An end at a joined corner butts on the corner's through bar
    with a butt of its own, `through_end: "none"`, rather than joining the corner's butt, whose cover
    rule would then cut the post's end to the brace's face (measured). The corner's through bar is
    the bar the first butt by id that claims an end there runs through; a corner joined only by a
    miter has none, and the end stays refused (e1 3, 4).
73. *New in 2.3, 3D editing E1, open.* An end is joined when a provider claims it, whether or not the
    claim resolves: `autoConnect`, its problem's fix and the unconnected ends read derive's claims,
    not the plane's provider. The alternative, a failed claim counted as open, warned "has no
    connection" beside the failure's own error and offered a join that would add another provider
    (e1 2).
74. *New in 2.3, 3D editing E1, open.* `autoConnect` declares `cut: "angle"` on an end it makes at
    an angle, never `square`, and never over a cut the end declares; an angle cut sits flush on the
    face the seat checks read. §4.5's rule that an undeclared angled end is an error stands, for the
    joints a person or an agent writes by hand (e1 5; the audit's E-UX-11).
75. *New in 2.3, 3D editing E1, open.* "Like" is the same kind with the same item and options as
    derived (a connection: also its type), or every tag the entity carries; "connected" is the bars
    the document's connections name together, structurally, and not what an expression reads or a
    point placed on a bar's face. Pattern copies are neither (e1 10, 11).
76. *New in 2.3, 3D editing E1, open.* A corner's miter and splice are arrangements beside the
    corner rules, not rules: `corner` and `autoConnect` never make one. Derive judges each, from the
    state the corner's joint leaves, and an error it brings refuses the arrangement in derive's
    words; the arrangement has no rule of its own for which ends can mitre or splice. Taking a
    corner's joint out removes a miter or splice of its ends, so any arrangement follows any other
    (e1 13–15).
77. *New in 2.3, 3D editing E1, open.* A dry run's effects list the parts a step adds, beside the
    bars, as derived; a part a step moves or removes is not listed, as a bar's move is not. An
    explode's copies keep their place, and its answer maps each copy (`b26@2`) to its new entity
    (e1 16, 17).
78. *New in 2.3, 3D editing E0, open.* A key holds exactly the modifiers it names (Ctrl or Cmd,
    Shift, Alt); a printable symbol carries its own Shift. So H and Shift+H are two keys, as hide
    and isolate need; Shift+F and Shift+Delete, which the hand-written handlers took as F and
    Delete, now do nothing. A key whose action cannot run now is left to the next handler, as
    before (e0 5, 6).
79. *New in 2.3, 3D editing E0, open.* The view's right-click opens the context menu from E0, not
    E2.1, because the menu's first test opens it so: on what is under the pointer, selected first
    when it is not, else on the selection, in Select only. A greyed entry says why it cannot run.
    The outline's rows, the menu key and Shift+F10 stay E2.1's (e0 10, 11).
80. *New in 2.3, gap X11, open.* Context is a field of the member, `context: true` on a bar, a placed
    part or a butt's through body, not a kind of item or a field of a placeholder: one item is built
    in one place and context in another (an existing frame extended with new bars of its profile, a
    steel beam from `std`), as Inventor's per-instance BOM structure and Onshape's per-instance
    suppression allow. No default on an item in v1; Inventor's file default is the way to add one.
    The word is Inventor's ("add context to a design"), wide enough for what exists and for what is
    no thing (IFC's `EXISTING` and `CLEARANCE`); `reference` would collide with reference catalogs
    and id references (x11 1–4).
81. *New in 2.3, gap X11, open.* Context is left out of the cut list, the BOM's groups and totals, the
    order, the costs, `mass()` and `bbox()`, and kept everywhere else: derive, the checks, the view,
    the GLB. One flag, not one per output: a wall left in the BOM but out of `bbox()` is no case
    anyone has. The BOM lists it apart, as joint recipes, so a reader sees what was left out
    (x11 8–11).
82. *New in 2.3, gap X11, open.* A connection whose every member is context is the context's own: it
    brings nothing to buy, lists no machining and asks for no connector; one with a built member is
    the build's. What the build machines on a context bar is listed as made in place, from the bar's
    own ends, and priced by no service (x11 6, 12).
83. *New in 2.3, gap X11, open.* A part on a station of a context bar is not context unless it says
    so, unlike `after_assembly`, which a part on such a bar inherits: a part cannot arrive before
    its bar, but a new bracket on an existing beam is bought (x11 5).
84. *New in 2.3, gap X11, open.* `bbox()` is the build's extent, so a check on the frame's size is not
    moved by the room; no `bbox()` of everything drawn, since no check has asked for one. The view
    draws context translucent in one neutral tone, whatever its item, and the GLB keeps it, flagged,
    in its own material, so the frame exports in its room (x11 13, 15, 16).
85. *New in 2.3, 3D editing E2, open.* Isolate hides the rest: it writes every other drawn body into
    the hidden set, rather than ghosting it as E-UX-9 said, so nothing put out of the way is picked
    or snapped to, and Show's ghost stays Show's. What hides is what draws the selection (a corner
    its bars, a joint its fasteners and bars), and hiding takes it out of the selection (e2 12, 13).
86. *New in 2.3, 3D editing E2, open.* Ctrl/Cmd+A selects the document's bars and placed parts that
    the view draws and does not hide, not pattern copies, connections, nodes or runs; it acts
    anywhere but in a text field, where the audit said only on the view or the outline (e2 7).
87. *New in 2.3, 3D editing E2, open.* A box drawn right to left is a crossing and takes a body
    whose outline (the hull of its projected corners) touches it; left to right a window takes a
    body wholly inside. The crossing is drawn dashed and the window, dashed before, solid (e2 10).
88. *New in 2.3, 3D editing E2, open.* Navigation is Mouse (the wheel zooms) or Trackpad (a
    two-finger scroll pans), per browser, Mouse by default. A pinch, or Ctrl + wheel, dollies in
    perspective in both, where camera-controls zoomed the lens; in orthographic it zooms (e2 18,
    19).
89. *New in 2.3, 3D editing E2, open.* "The same tags" is `like:<id> by tag`, the entities of its
    kind carrying every tag it carries, in `alukit query` and the app alike; the app's selection
    verbs ask the server (`GET /api/query`), which holds the derived model, rather than bring the
    schema into the page (e2 5, 6).
90. *New in 2.3, 3D editing E3, open.* Rotate's ring drag turns in 15° steps (SketchUp's angle
    snapping), and its release commits; any other angle is typed. Its axis is Z until X, Y or Z
    (or → ← ↑) is pressed; in Rotate with a selection those letters are Rotate's (X starts a turn
    about X, as Blender's R X), so X there does not pick the Pattern tool. The step joins each
    turned bar's ends as Move's does (e3 1–4).
91. *New in 2.3, 3D editing E3, open.* A Duplicate or a Paste is one `array` step with an
    `autoConnect` at each new bar's end points, so a rail duplicated between two legs is butted
    on both; its log words are `array`'s. `4x` and `/4` are read only as the typed text's last
    token, with nothing inside it, so an expression's `/` and `*` stay arithmetic. A paste's base
    is the copied entities' lowest corner; the copies are selected after the step (e3 8–10).
92. *New in 2.3, 3D editing E3, open.* Mirror's plane follows the snap under the pointer until a
    coordinate is typed, and starts through the selection's centre; "Remove the originals"
    removes them with Delete's cascade in the same step. A mirror's preview draws its bars'
    images; parts are named by the dry run, not drawn (e3 6, 7, 11).
93. *New in 2.3, 3D editing E3, open.* Align makes flush the faces that look the same way (a
    rail's top with a post's top), along the picked face's normal, the offset read from the
    derived bodies in the app and sent as `transform`; an agent reads the same numbers from
    `alukit derive` (e3 16).
94. *New in 2.3, 3D editing E3, open.* A part's slide by its arrow is a `transform`, not the
    audit's `setPart`: the same document, one edit path for every move. The arrow is shown only
    for a bar along a world axis, the gizmo's arrows being world axes. While a gesture is on, its
    keys reach it before an outline row's own handler, never before a text field's, a dialog's or
    a menu's (e3 13, 17).
95. *New in 2.3, 3D editing E4, open.* An end's words read derive's claims (every provider of each
    end, resolved or not), which the server's view model carries beside `alukit.derived/1`
    without changing it; a failed claim is named with why it fails ("the joint fails, so it is
    square"; "two joints claim it"). `moveEnd`'s hold then still read the derived provider, so
    it treated such an end as free; *2.3*, after E4: the hold reads the claims too, so the joint
    holds it (e4 1, 23; call 108).
96. *New in 2.3, 3D editing E4, open.* A plane chosen in an end's row replaces the joint that
    claims the end in the same step (an end has one provider) and declares `cut: "angle"` when it
    is angled and no cut is declared. The faces offered are those the end's line meets beyond the
    bar's other end, the nearest first; a face picked in the view on a side the line never meets
    gives that bar's first face the line meets (e4 3–6).
97. *New in 2.3, 3D editing E4, open.* Split here splits at the menu's station rounded to the
    millimetre, not snapped (the menu has no snap); exact distances are typed in Split at…, an
    expression valued, since `splitBar` takes a number. A hole is offered only on a bar's side
    face; each hole edit is one `setBar` of the whole `ops` list, keeping what its row does not
    show (e4 9, 11, 12).
98. *New in 2.3, 3D editing E4, open.* Several selected share options only when they share one
    profile; the tags field edits only the tags all carry, so a tag some carry survives; a shared
    length is left out, each bar's length having its own end and driver (e4 13–15).
99. *New in 2.3, 3D editing E4, open.* The inspector's length writes the end's coordinates with
    `setBar`, not `moveEnd`, which refuses an end a joint holds; an expression is written only
    along a world axis, and from the middle as the centre ± half the expression. A node's fields
    send `moveNode`; a pivot's point is not edited (e4 16–18).
100. *New in 2.3, 3D editing E5, open.* A face joint is edited in the Connect tool's own form, and
     the edit sends the difference between what that form writes for the joint as filled and as
     edited, as one merge patch, so a field the person did not touch, or one the form cannot hold
     (a sleeve in the stack, a rail-hole selection), stays as written; fastening "none" removes the
     stations, fastener and stack, which a resting contact cannot have. Its layers change only by
     re-picking them in Connect, whose Apply then replaces the joint's. The alternative, a field
     per row, would pass through joints derive refuses (e5 19–22).
101. *New in 2.3, 3D editing E5, open.* A corner's mitre and splice are listed beside its butts only
     where two ends meet; applying one to the matching corners needs the same profiles at their ends
     too, and derive's dry run of all of them, before the step. Flip changes which bar runs through
     and never steps into or out of a joint (e5 9–13).
102. *New in 2.3, 3D editing E5, open.* The inspector names a cross hole's face as one face per
     butting end, or leaves it to AluKit; a face per hole stays a hand or CLI edit, shown in words,
     since the holes' positions are derive's and the app does not hold them (e5 17, 18).
103. *New in 2.3, 3D editing E5, open.* A pattern's count may be edited down to 1, the schema's
     minimum, though the tool makes patterns of 2 or more; Explode selects every entity it made,
     connections included (e5 5, 8).
104. *New in 2.3, 3D editing E5, open.* A connection's connector is chosen among the catalog's
     connectors that join that way: a splice's among splices, a pivot's among hinges, a mitre's
     among all of them, since no subtype names one. A pivot's base is edited on a face only, as
     Connect picks it (e5 14, 15).
105. *New in 2.3, 3D editing integration, open.* The round's acceptance scenarios are scripted one
     test each, each starting from the state the scenarios before it leave, built by the CLI with
     the commands the app sends (the start card's frame), rather than as one session: a test runs
     alone, and one that fails hides none after it. A13 and A15, which are about a session, make
     their own in the app. The times recorded are the script's, a floor, with a keystroke-level
     estimate beside them for the designer review (ie).
106. *New in 2.3, 3D editing integration, open.* A scenario is `fixme` only when the app cannot do
     it as built. Where one path fails and another the app offers works (an arrow lock before a
     move is on, the anchor dots of a 40 × 80 until call 116), the test takes the path that works
     and the defect is listed (ie), so the scenario's check still holds the result. (The arrow
     lock is fixed since: call 114.)
107. *New in 2.3, 3D editing integration, open.* Agent parity (A15) replays the commands the app
     posted, read off its requests, with one `alukit do` per step: `alukit log` keeps each step's
     command names and words, not its arguments (§7.1), and this pass changes no product code to
     add them (ie). *Superseded by call 113*: the log keeps them, and A15 replays the log itself.
108. *New in 2.3, after 3D editing E4, open.* An end two providers claim is held by both: one that
     fixes it (its own plane, a miter, a pivot, a splice, a named `through_end`) wins and the move
     is refused; otherwise `detach` drops it from every butt that lists it, so none is left
     claiming it, and `moveEnd`'s `detached` became a list for it. A claim the hold cannot name
     fixes the end rather than freeing it (e4 24).
109. *New in 2.3, the editing polish, open.* Move after a crossing box stretches, as AutoCAD's
     STRETCH does: the bars the box holds whole move, the bars it crosses move their ends inside
     it. A stretch is Move's, as SketchUp's Move stretches, not a tool of its own; a window, a
     click or any other selection moves whole entities, and so do Rotate, Align and Duplicate. The
     box's record belongs to the selection it made, by identity (pe 1–3).
110. *New in 2.3, the editing polish, open.* The core's stretch is `transform` taking bar ends in
     `ids`, not `moveEnd` in the same batch: `moveEnd` moves along the bar's axis only, and after
     `transform`'s follow it would move a joined end twice. An end moves by the whole offset, off
     its bar's axis too (MicroStation's fence stretch turns an arc with one end inside), kept in
     its written form; a turn refuses an end (pe 4, 5).
111. *New in 2.3, the editing polish, open.* A stretched bar carries the ends that bear on it only
     when its line moves (its end goes off its axis); along its axis its line stays, and the ends
     butted on its side stay, under detach too (pe 6).
112. *New in 2.3, the editing polish, open.* `mirror` refers every reference to a bar outside the
     set, not only a station part's, to the bar at its image: itself, or an existing bar of the
     same section whose design points, frame and box are the image's within `tol.len`. None, two,
     or one on the line that is not the image are refused, each saying which (pe 8–10).
113. *New in 2.3, the editing polish, open.* The log keeps each step's commands as their schemas
     read them, in memory for the server's life and behind its token, as the document is; the
     event stream and a command's answer do not carry them. The A15 session's log grows from 657
     to 2,023 bytes against a 3,368-byte document (pe 12, 13).
114. *New in 2.3, the editing polish, open.* In Move, an arrow lock starts the move while a
     selection waits, and a tool's starting keys (Move's arrows, Rotate's X, Y, Z and arrows) are
     its own wherever the focus is but a text field, a dialog or a menu, asked in the capture
     phase as a live gesture's keys are; `↓` stays the outline's (pe 14, 15).
115. *New in 2.3, editing polish (app), open.* A roll by whole quarter turns sent from the app
     turns the anchor and the offset back by as much, so the bar keeps its side of its line (§4.4:
     a change of roll rewrites the references); another angle rolls about the anchor, and a datum
     stays. The core's `setBar { roll_deg }` is unchanged, so scripts and goldens build as before;
     Replace gained no "which way" choice, which would fix a roll only when made with a Replace
     (pu 1).
116. *New in 2.3, editing polish (app), open.* The anchor pad's dots are 24 × 24 px buttons (WCAG
     2.2's minimum target), the box drawn 48 px on its short side so neighbours touch without
     overlapping, its long side to scale up to 2 : 1 and 2 : 1 beyond; a datum is a named button
     beside it, since it may fall on a box point (pu 2).
117. *New in 2.3, editing polish (app), open.* The draw tool's anchor picker is a disclosure that
     opens above the command bar, as its Options are: the bar is one 44 px row and a pad of
     pressable dots is 72 px tall at least. Picking a dot there takes one click more than before;
     `A` still cycles the anchors (pu 2).
118. *New in 2.3, editing polish (app), open.* The box frame's form shows the shelf and the params
     switch up front, and offers as one click the bracket, among the connectors that fit, made for
     the most systems (review M8's rank for profiles, turned round), while the project names no
     default butt connector; it is never chosen for the person (review B1). This changes polish m5,
     which had both under More options (pu 3).
119. *New in 2.3, editing polish (app), open.* Pattern's "Draw the bar to repeat" makes the bar and
     its pattern one step: the batch names the bar by the id the document gives next and is sent
     strict, as a pivot's is; after it the app is in Select with the pattern selected. Amending
     the draw step after it commits (SketchUp's `x4`) stays out (D-UX-16) (pu 4).
120. *New in 2.3, review fixes (joins), open.* A pattern's template carries its bars' own joints in
     derive, listed or not: each connection that claims bar ends, all of them its bars' (a butt's
     butting ends and a named through end, a miter's or splice's ends, a pivot's carried ends;
     never a face connection, nor a joint sharing an end outside the template), read from the
     document. Live, so a joint made later reaches the copies, and the one-step pattern batch
     needs no ids; `addPattern` writing them into `template` was rejected, since it would miss
     those made later. `explodePattern` and `array` copy the same (rj 1–3).
121. *New in 2.3, review fixes (joins), open.* `mirror` carries the set's own joints, landed on the
     bars at their images; a joint whose member has no image is left out, not refused, and the
     image's ends it claimed are reported open in the answer and the words, as Tekla leaves a
     connected object it finds no new main part for (rj 4).
122. *New in 2.3, review fixes (joins), open.* The app's Mirror joins each image's end with
     `autoConnect` after `mirror`, in the app's batch rather than inside the core's `mirror`: the
     core's commands do one thing and the joins are logged commands `alukit do` replays, as
     Duplicate's are after `array`; `alukit do mirror` alone joins every end the bars' own joints
     held, and only an end whose joint was shared (a rail's corner) needs the joins after it
     (rj 5).
123. *New in 2.3, review fixes (joins), open.* `autoConnect` butts an end that lies on a bar, on its
     face or inside it, strictly between its end faces, where the end's centre line crosses one
     of its faces clear of the edges; that bar runs through after a bar passing the point, before
     the corner rule. The check calls such an end open (§5.5's unconnected ends, a warning), not an
     end a butt bears on nor one between two context bars (rj 7, 8).
124. *New in 2.3, review fixes (joins), open.* The order rule `unconnected`, warn by default, makes
     every open end of the check (a corner's or one on a bar) an order reason for its bars'
     suppliers, so the top bar reads "Ready, n warnings" rather than Ready while an end floats.
     Open corners did not reach the order before; G14's and G24's now warn there (rj 9).
125. *New in 2.3, review fixes (machining), open.* A supplier's unpriced machining is its own
     problem, on the bars that carry it, with the cost line's CLI form in its detail and no fix
     button, since costs have no app path; a form for a cost line covering services is left to
     the costs work (§8). "Set a price" is offered only for a project's own item, and no fix is
     shown disabled (rm 1, 2).
126. *New in 2.3, review fixes (machining), open.* A hole may count from an end's cut (`a.cut`,
     `b.cut`, the long point), and every writer AluKit ships writes it so; an absent `from` stays
     design point a, so documents written before keep their holes. Making the cut the schema's
     default would match the shop with no `from` written, at the price of moving existing holes
     silently with nothing to migrate them (rm 3–5, 7, 8).
127. *New in 2.3, review fixes (machining), open.* A hole off its piece is a `machining` error when
     any of its circles (drill along its depth, counterbore or countersink mouth, thread major
     diameter) reaches past a cut face by more than `tol.len`, an edge touching the cut allowed.
     A minimum distance from the end (MISUMI's range 7~(L−7), say) is not checked: it is the
     shop's rule, not a geometric one (rm 6).
128. *New in 2.3, review fixes (speed), open.* A batch shares one derive per state (states are
     immutable, derive pure), the server handing in its snapshot's and keeping the batch's;
     `autoConnect` keeps its rule and gets no spatial index, its own plan taking 0.3 ms on the
     lattice (rm 9–11).
129. *New in 2.3, review fixes (speed), open.* Move sends `autoConnect` only at the moved ends a
     join can take, judged in the app against the rule `planJoin` applies (free ends at a point);
     a change of which ends `autoConnect` takes must change the app's rule with it, which
     `moves.test` checks against a join at every end. Rotate, Align and Duplicate still ask
     every end (rm 12, 13).
130. *New in 2.3, review fixes (app), open.* A bar end's words and its Join take the core's
     verdicts, not the app's: "open" where the check's `unconnected` names the end, Join where the
     problem list's "Join with the default butt" fix would join it (else that problem's reason
     stands in Join's place, and Join is disabled until the revision's problems arrive); an end a
     face joint holds by its bar is "held by". A bar lists its joints with Edit, and its menu's
     Edit opens its one joint, or the list (rfa 4).
131. *New in 2.3, review fixes (app), open.* Esc ends a held drag whatever is typed (a click-move
     gesture keeps D-UX-18's levels); Enter does not send a step the preview's last answer refused
     for exactly those commands; a part slid by its arrow lands on the 10 mm grid of stations from
     end a, or on another part's station within 5 mm, and Shift slides it by the millimetre
     (rfa 2, 6, 17).
132. *New in 2.3, review fixes (app), open.* Every menu entry has its own access key: an action's
     own choice first (Delete: L), then its key's letter, a word's first letter, any letter; a
     typed letter moves to the entry and Enter runs it. The menu's Show is offered only for a
     hidden selection and draws it again; Delete's dialog focuses Cancel (rfa 13, 14).
133. *New in 2.3, review fixes (app), open.* The box frame's Joined with lists the corner joints
     that fit (the `bracket` and `end-connector` subtypes) before the other fitting connectors and
     preselects none, which declines the review's "one preselected": call 118 and review B1 keep
     the corners' joint the person's choice. The Forseti importer classes its 180° extender
     ("Conector Prolongador") as a splice, not an end connector, so no butt list offers it (rfa 15).
134. *New in 2.3, review fixes (app), open.* Every label and tip over the view draws `--tip-ink`;
     the view's labels keep clear of overlays marked `data-keep-clear`; the gizmo stands right of
     the tool rail when the rail reaches it; a bar's face is named "face -y (world +X)" wherever a
     person reads it, a snap keeping its section-axis label for machines; a Mac's caps are
     ⌥ ⇧ ⌘ by the user agent (rfa 3, 8, 9, 10, 12).
135. *New in 2.3, re-check fixes (core), open.* A section is symmetric within its outline's
     stated uncertainty: each reflected vertex on the outline within 0.1 mm, or twice the stated
     local uncertainty where that is more (approximate symmetry, as Alt et al. 1988 define it for
     measured points). A traced edge's local uncertainty is 1.5 of its image's pixels, the
     farthest a trace lay from the vector outline over its raster on the catalogue's four such
     pages (1.45 px at worst), not the half pixel stated before; the importer states it as
     `from.uncertainty`, which `catalog check` requires of a traced section (xc 1–3).
136. *New in 2.3, re-check fixes (core), open.* `mirror` gives an advice to include something only
     after trying it, naming the whole chain, and otherwise says why including it is refused too;
     it copies no bar whose image already stands (itself or another bar), lands references on that
     bar and says so, and refuses a mirror that would make nothing. Two bars of one section, one
     line and one body are a check warning, `coincident`, on the later id, and an order warning
     under a rule of the same name, warn by default, as Tekla's clash check and Revit's
     identical-instances warning treat them (xc 4–6, 9–14).
137. *New in 2.3, re-check fixes (core), open.* A diagnostic whose code covers several findings
     says which in `reason` (`machining`'s seven), and the unpriced-machining order reason gives
     `services: { of, count }`; the problem list titles and words them from those fields, matching
     no text. A step's words give each bar end one outcome: an end any command of the step joins is
     not said to be left open, and `autoConnect` names the corner end its butt covers (`covers`)
     (xc 15, 16).
138. *New in 2.3, re-check fixes (app), open.* Every previewed commit asks one gate: a refusal the
     preview shows for exactly the commands about to be sent, at the revision the app held when it
     asked, is not sent, in every gesture's one commit path, Draw and the length label; the bar
     says it once, as Enter's answer, while that preview stands. Pattern's Create is disabled
     instead, its title the refusal, since the line above it already says it. A preview of other
     commands, still in flight, or of an older revision holds nothing (xa 1, 2).
139. *New in 2.3, re-check fixes (app), open.* Words follow what the core will do: Mirror's preview
     says an image's end stays open only when the dry run's `effects.claimed` does not hold it
     (the step's own words, the core's `mirror` describe, are left to the core; call 137 makes
     them agree); Draw's second
     point names its face with the world direction; the order's `unconnected` reason quotes the
     check's line alone; a `machining` problem is titled by what is wrong ("A hole
     off its piece", "A tap with too little wall"), else "Machining to check" (xa 3, 5, 6, 7);
     since call 137 the title is keyed by the diagnostic's `reason`, not read from its words.
140. *New in 2.3, re-check fixes (app), open.* Switching a hole's reference keeps the hole where it
     is and converts its distance, `(o₁ − o₂)·w₂ + w₁·w₂·x` over the reference's origin and way
     along the axis (design points, or the long points derive counts a cut from), with the core's
     `plus` and `minus`, so an expression keeps its params; a bar that does not derive says so and
     sends nothing (xa 4).
141. *New in 2.3, the review's last items, open.* A copy that is an entity of its own (`array`,
     `mirror`, `explodePattern`) takes its original's label with the name's lowest free number from
     2, " (n)", counted over every labelled entity, as Fusion's Paste New numbers an independent
     copy and Blender a duplicate; a trailing " (n)" is a copy's number, any other trailing number
     the name's. It keeps its tags: tags have no kind, so one that places the original cannot be
     told from one that says what it is, and dropping or guessing would break checks that count
     tags; `array` and `mirror` answer `tagged` and say "tagged top" in their words, previews and
     `alukit do`'s line instead. A live pattern's copies stay the template's instances, and
     `splitBar`'s pieces one member. A kind for tags (where against what) is left open (rl 1–3).
142. *New in 2.3, the review's last items, open.* Consecutive `set…` changes of the same fields
     are one phrase in a step's words, "change the roll and anchor of b1, b2, b3 and b4", ids
     bounded by `idList` (four, else three "and n more"), as NLG aggregation combines messages
     that share a predicate (Reiter and Dale 2000); only consecutive ones, so the words keep the
     step's order (rl 4).
143. *New in 2.3, the review's last items, open.* Every composer that writes an expression folds
     its constants (`foldConstants`): a sum of one symbol term and two or more numbers, read through
     signs and parentheses, gets one number, added in exact decimal arithmetic over each number's
     shortest round-trip decimal; never inside a function, factor or power, never a sum of two
     symbol terms or of numbers alone, never past 2^53 in total magnitude. The real value is
     unchanged; the double may differ in its last bits, as reassociated IEEE sums do (why GCC
     reassociates only under -fassociative-math), which the 0.01 mm quantum and `tol.snap` absorb:
     4000 random sums hold equal exactly and at the quantum, and no fixture output moves (rl 5–7).
144. *New in 2.3, CI on Linux, open.* Arming a bar or a part, whoever arms it, shows the active
     tool again where the pointer is, as typing a value does, but only while the pointer is over
     the view: the tip and the marker do not come back to where it left (ce 1). Waiting to arm
     the default bar before the first hover would only have moved the race.
145. *New in 2.3, CI on Linux, open.* The menu's entries take the focus on `pointermove`, not
     `pointerenter`, which browsers must also send when a layout change puts an entry under a
     still pointer, and may send late (Pointer Events 3, 4.1.4). A pointer already over an entry
     takes the focus to it once it moves (ce 4).
146. *New in 2.3, CI on Linux, open.* The command row's items are 6 px apart, not 8: at 1440 px
     Draw's row was longer than its box on every platform measured. The end-to-end test holds it
     to its content box, to half a pixel, rather than to where the bar starts to scroll (ce 2).
     Turning font hinting off in the tests would have hidden the fault, so it stays on.
147. *New in 2.3, a price not given, open.* An offer's `regular_minor` may be null, for a price its
     source does not give, as `sale_minor` already could, and `price.note` may say why. A number
     standing for "none" was the fault: each reader took the 0 as a price. Leaving the price or the
     offer out was the other way, but every SKU maps to an offer, and offers lay out rails and cut
     lists whatever they cost (zp 1).
148. *New in 2.3, a price not given, open.* An offer's 0 is read as no price, in the one function
     that reads the offers of catalogs and locks, so an existing lock needs no `lock update`. §2
     makes a bare 0 and a valued 0 the same value, so nothing but a note's text tells an importer's
     0 from a person's, and a new lock version would change every output's lock hash (zp 2).
149. *New in 2.3, a price not given, open.* An offer that gives a price is chosen before one that
     does not, after the rule for an offer with no exchange rate (m3b-order 23): first the offers
     that compare, then those with no rate, then those with no price. An explicit choice is kept,
     and holds the order. So Forseti's CA40-01 is bought at the 27.53 the shop sells it at, rather
     than held for the variation it lists at 0 (zp 3).
150. *New in 2.3, a price not given, open.* A deliberate 0 is a price where a person sets one: on a
     project's own item, with its source, or on a cost line, which at 0 and covering an item says
     the part is already here. In a catalog a person writes, an offer's 0 is no price, and
     `catalog check` warns. If an offer should be able to say it is free, that needs a field of its
     own (zp 4).
151. *New in 2.3, catalog pictures, open.* An item's photo is found through its offers, by the shop
     record its price names, whose SKU must be the one the offer orders; never by name. It may be
     said to show the item only when no other item has it, and otherwise its product: a variation
     given its product's main photo is not shown by it alone, nor is the only one sold by a
     product that still lists other sizes (cp 1–3).
152. *New in 2.3, catalog pictures, open.* A dimensioned drawing is not taken for a photo: the
     product's main photo is shown instead, labelled as the product's. Pictures uploaded more than
     once, also recoloured or edited, are marked as shared by a reviewed table; the build refuses, and the server lowers, any
     claim the file hashes contradict. PF30-04 has no photo, since its only candidate is another
     profile's (cp 4–7).
153. *New in 2.3, catalog pictures, open.* A catalog's photos are its data, in its own folder with
     their source, hash and date, outside its content, hash and lock. Each is the shop's smallest
     version that is sharp at 160 px on a 2x display, at most 300 kB, and all of them at most 40 MB
     (cp 3, 8).
154. *New in 2.3, catalog pictures, open.* Metadata is removed by copying only the chunks a WebP is
     drawn from, with no re-encoding; colour profiles stay. The manifest says what was removed and
     gives the download's hash (cp 9).
155. *New in 2.3, catalog pictures, open.* The app fetches a photo with the token and shows it from
     a `blob:` URL, rather than put the token in an address or a cookie. The photo's version is in
     its address, so the browser may keep it for that token. Only a built-in catalog's live items
     have photos (cp 11–14).
156. *New in 2.3, catalog pictures, open.* A drawing uses only lengths the data gives: a missing one
     means no drawing. A bounding box is drawn as a box and labelled as only that. A connector is
     drawn from the same shape as in the 3D view, when it has one (§3.4; *2.3*, bc, call 166)
     (cp 15, 16).
157. *New in 2.3, catalog pictures, open.* Drawings are shaded SVGs, not WebGL: no second context,
     no more shader programs and no first drawing that can stall the page, and the stylesheet colours
     them. Faces are sorted by which hides which, not by their middles, which paints slots wrong
     (cp 17).
158. *New in 2.3, catalog pictures, open.* A bar keeps its section in the list, where sections are
     compared, and its card shows its photo, or a drawn piece, beside the section. Pictures are 56
     px in the list and 160 px on the card, on white for photos, never cropped, with their words
     beside them. Every photo's caption says that it may show more or less than you get, rather
     than a list of the photos that do. The start card keeps its sections (cp 14, 18–20).
159. *New in 2.3, butt connectors in 3D, open.* A butt's connector is placed by its item's own
     geometry, not its `subtype` or `frame`. A corner bracket stands by its two mounts, always as a
     rotation and never a reflection. Grooves say where it stands across its faces, and it's never
     centred by guess. Each hole must be wholly on its bar, measured on the face it lies in. A pin
     stands at its head's seat. Anything else, such as a plate, has a reason and no pose (bc 1–3).
160. *New in 2.3, butt connectors in 3D, open.* A member in either of a bracket's pads, the 0.1 mm
     of its box next to each mount plane, takes the place. A member only in the rest of the box
     adds a `reaches` note, because the box includes the bracket's empty corner. Members are the
     other bars and the placed parts with a box, context and members placed after assembly included
     (bc 4).
161. *New in 2.3, butt connectors in 3D, open.* Rounds over all the joints' brackets together decide
     which places are certain. Only saved sides that don't conflict, and places already certain,
     remove others, so no guess makes another place look certain. The most brackets that can stand
     together is worked out exactly, but not every arrangement is tried. A bracket whose place
     isn't certain is still drawn, with dashed edges and the reason in words. Saved sides that
     conflict aren't drawn, and each uses up one of its end's brackets (bc 5, 6).
162. *New in 2.3, butt connectors in 3D, open.* A saved side, `connector_sides`, is a face of the
     butting bar, with `across_mm` where that face has several places. It follows its bar through
     edits. An entry that can't be used isn't, and the template reports it unless an error on the
     butt already explains it. A pattern's copies never report one, so an error that only a copy
     has isn't reported (§4.5, a known limit). An edit that would move a wrong entry onto one of
     the butt's ends drops it, and its schema error goes with it. An entry for a bar that doesn't
     exist is a reference, so edits that write the joint are refused until it's cleared (bc 7).
163. *New in 2.3, butt connectors in 3D, open.* A pin stands where derive already seated its head,
     which isn't worked out again. Whether a joint is square is judged by the butting bar's axis,
     not its end cut. So a pin on a 45° brace has no pose (`angled`), even where derive seated its
     head (bc 8).
164. *New in 2.3, butt connectors in 3D, open.* Connectors are for display only. Derive works out
     where they stand, and everything else only reads its records. No count, cut, machining, head
     seat, mass, cost or order uses them, and `bbox()` leaves them out, because a bracket can reach
     past a bar's end and change a size check or whether an order is READY. The ground, the section
     plane's range and the default Fit leave them out too. A selected joint's box includes those
     that are shown. If something is hidden and no bar or part still shows, Fit can frame the
     connectors that do (bc 9; §4.9, §8).
165. *New in 2.3, butt connectors in 3D, open.* `derive --json` always has `connectors`, even when
     it's empty, so a stored derived model without it was saved before the key was added.
     `revision verify` doesn't compare the key then, but it does compare a stored list, even `[]`
     (bc 10; §4.13).
166. *New in 2.3, butt connectors in 3D, open.* A connector's shape comes only from its item's own
     data, in which each length has its source, and an estimate gives its range and a note. A
     length that isn't known isn't filled in. An item whose `shape` can't be made is drawn as if it
     had none: as its box if it has one with room in it, and otherwise not at all. A pin is always
     drawn from its own sizes, so one without valid sizes isn't drawn. Its level (how exact the
     drawing is) is separate from its status (how certain its place is). The 3D view, the GLB and
     the catalog's pictures all use the same shape (bc 13; §3.4).
167. *New in 2.3, butt connectors in 3D, open.* The GLB has only `placed` connectors, chosen sides
     included, and only those with a drawing. It has no assumed ones, because it can't show that
     their place is a guess. Each node's `extras` say how exact its shape is and how it was placed
     (§9).
168. *New in 2.3, butt connectors in 3D, open.* A connector's screws, nuts, washers, T-nuts and
     sleeves aren't drawn. Nothing gives the screws' lengths and engagement, the T-nuts' places
     along their grooves, or the sleeves' places along their axes (bc 11).
169. *New in 2.3, butt connectors in 3D, open.* Select picks connectors, and the other tools pass
     through them, so showing or hiding connectors never changes what those tools pick. A
     right-click can hit a connector with any tool, but the app's menu opens only in Select, with no
     drag in progress (§8).
170. *New in 2.3, butt connectors in 3D, after the designer review, open.* Each of a bracket's
     `choices` lists the members its box would reach there, so the words can say it of every place
     a person may choose, and never call a place one that "fits" while a box reaches something. It
     lists no bracket, since which stand near it depends on what is chosen. Nothing checks a
     sourced shape against what its box reaches, so for one the words say that the drawing is exact
     and to check it there; for any other, that its real shape may clear it (§4.5, §8).
171. *New in 2.3, butt connectors in 3D, after the designer review, open.* Fit on a joint frames a
     shown pin with its joint: the butting end's face and the through bar's section at that end's
     design point, whose through bar is the joint marker's. A pin stands inside those bars, so
     framed alone it filled the view from inside them. A bracket stands outside its bars and is
     still framed alone, as close as it fits. While its joint is selected, the pin shows through
     its bars as an x-ray outline, as the designer's re-check saw (§8).
172. *New in 2.3, butt connectors in 3D, after the designer review, open.* A side is said by its
     world direction first, then its bar and the face the document saves, and an offset by how far
     and which world direction it goes: "world +X face of b2 (+x), 20 mm toward −Y", with the
     minus sign (U+2212), after which no line breaks. The side's list says it without "world" and
     with a hyphen, "-X face of b2 (-x)": an option is one line and never wraps, and a closed list
     takes the option that starts with what is typed, so typing "-" or "+" still takes a side in
     one step, as it did before. The sentences that list places ("+x or −x fits", "its box reaches
     b4 at +x") kept the bar's own faces, with the minus sign, as they had no model to read world
     directions from; since call 176 they say world directions too (§8).
173. *New in 2.3, butt connectors in 3D, after the designer review, open.* Every list in the
     inspector is in the inspector's text, as its inputs and buttons are, so it grows with the
     text tokens. A browser draws a list in its own font otherwise (13.33 px in the tests'
     Chromium), which stayed put when the text doubled. At 1× a list now draws in the body's 13 px
     font, at the same 24 px height: a small change of look, which the rest of the inspector
     already had (§8).
174. *New in 2.3, butt connectors in 3D, after the designer's re-check, open.* What a click on a
     connector brings into view is scrolled into the inspector's column alone, the nearest
     ancestor that scrolls up and down, and not with `scrollIntoView`, which scrolls every
     scrolling ancestor: the app clips the page, and where its columns are wider than the window
     it moved the whole app sideways. The line comes first and the end's last list last, so the
     list is in view where both don't fit. At a phone's width the inspector's column is still past
     the window's edge, as the page's layout is the desktop's (a follow-up, §8).
175. *New in 2.3, butt connectors in 3D, after the designer's re-check, open.* Where places share
     a face, the side's list says how far across first, "20 mm toward -Y on the +X face of b2
     (+x)", and "the middle of the +X face of b2 (+x)" at its middle: the face doesn't tell them
     apart, and a closed list too narrow for the rest showed the same words for each. Typing a
     sign then takes a side whose face has no other place (call 172); one that shares its face
     starts with its distance. The sentences and the inspector's lines keep the face first (§8).
176. *New in 2.3, butt connectors in 3D, after the designer's re-check, open.* The sentences
     that list places say each by the world direction it faces, as a side is named, or by the
     bar's own face where that is along no world axis, and how far across as a side's offset is
     said: "+Y (20 mm toward +X) or +Y (20 mm toward −X) fits", with the minus sign. They were in
     the bar's words with a hyphen, "+x (-20 mm across)", beside a side in world words. A sourced
     shape's words say "check its legs against b4 in the view", naming what its box reaches where
     it is drawn: "check the drawing" could mean the catalog's. At a place where it isn't drawn,
     its words are any shape's, that its real shape may clear what its box would reach. The
     inspector's line doesn't say again what its box reaches where its own place, under Places,
     has said it (§8).
177. *New in 2.3, butt connectors in 3D, after the designer's re-check, open.* A `no-rule`
     record's words name no item field: "a pin's head diameter" for `dims.dk_mm` or `dims.dw_mm`,
     "a box" for `bbox_mm`, "its first mount" or "its second" for `mounts[0]` or `mounts[1]`. The
     app shows them as the connector's reason, where a field's name means nothing. The same words
     are the CLI's, and so are the errors of `connector_sides` that quote them. A side's own error
     still says "needs an across_mm": that names the document's own field, which a side is
     written with (§2.3).
178. *New in 2.3, butt connectors in 3D, after the designer's re-check, open.* A connector's hover
     label keeps clear, where one move can, of the bars and parts its words name: its end's bar
     and what its box reaches, at its own place and at any other listed. It keeps clear of the
     part of each near the joint only, not of whole bars: the part within the connector's own
     size of the joint and of its own box, where any place it could take stands. Where no move
     keeps clear of them all, it keeps clear of the connector alone, as before: more to keep clear
     of must never leave it over what it names first (§8).
179. *New in 2.3, butt connectors in 3D, after the designer's second re-check, open.* A label by
     the pointer (the hover label, a tool's hint) counts a side of the pointer as fitting only
     where it lies 4 px (`EDGE_GAP_PX`) from the view's edges, the gap every place it is moved to
     keeps. With no gap it could start within that 4 px, and then no move off what it keeps clear
     of was taken. Where neither side fits, the one that moves inside the less is taken, so one
     that fits without the gap moves at most 4 px and stays off the pointer (§8).
180. *New in 2.3, butt connectors in 3D, after the designer review, open.* Every connector edge
     lies on a casing: a line under it in the theme's opposite connector ink (`casingInk`: of the
     edge's own ink and `edge.otherInk`, the one further from its ink), 1 CSS px wider on each side,
     dashed in step under a dashed edge, and faded and hidden with it. An edge's ink is chosen
     against its body, and over bars of its own lightness it stood 1.14:1 to 1.47:1; no one ink
     stands 3:1 off both a light finish and a dark one, so over each finish the edge or its casing
     stands 3:1 off the bar, and the edge 3:1 off its casing. One limit stays: a selected connector
     over steel in the dark theme, 2.63:1 and 2.35:1, which no casing can lift. It is three's wide
     line (`LineSegments2`), one object and one program for both kinds of edge, primed at startup
     (§8, bc 14).
181. *New in 2.3, butt connectors in 3D, after the designer review, open.* An assumed connector's
     body is faint: 0.4 (`ASSUMED_FILL`) of a translucent body's opacity, whatever else it is. A
     placed box and an assumed one differed only by a 1 px edge, solid or dashed, and a dash shrinks
     to dots at fit zoom; a fill is the whole body, so it reads at any size, and costs no program
     or geometry. 0.4 is about halfway in contrast between no fill and a box's. A mark at the heel
     was the other choice, ruled out as a glyph of its own by the joint's marker (§8, bc 15).
182. *New in 2.3, the CT38 boxes, decided by the owner.* `lock update` **reports** what a refresh
     does to machining and to derive's diagnostics, and writes all the same: the CLI, its dry run,
     its JSON (`machining` and `diagnostics`, added beside `cut` in `alukit.lockdiff/1`), the
     server's `lockUpdate` step and the app's update fix. Refusing to write without a flag when
     machining moves was the other choice; cut changes are only reported too, and the dry run shows
     them first (§4.13; [`notes/ct38-boxes.md`](notes/ct38-boxes.md) 3).
183. *New in 2.3, the CT38 boxes, decided by the owner.* CT38-09-PP has the data of p. 33's row
     CT38-09, though the catalogue doesn't name it: its own shop page prints that row's A, B, C and
     D for base 40 and names it 38x38x28, and its photo shows the same bracket, black. Its
     provenance note says the link is read from the shop (§11; `ct38-boxes` 2).
184. *New in 2.3, the CT38 boxes, open.* A machining change is paired, bar by bar, by its kind,
     its size and the entity that makes it: one such operation on another face, at another place
     or to another depth is one line that says where it was and where it is, and anything else is
     added or removed. Derive's diagnostics are compared whole, so one whose words change shows
     as one removed and one added. The app tells the effect in a notice that stays until it is
     dismissed, since the problem row that offered the fix can go with the update (§4.13, §8;
     `ct38-boxes` 4, 5).
185. *New in 2.3, Forseti's L shapes, decided by the owner.* CT38-11-4 and CT38-11-24 have p. 33's
     row CT38-11 (A 22.5, B 22.5, C 9, D 9, E 28), which the shop's base 45 text matches; both ids
     stay, each with a note that they are packs of 4 and 24 of one part (§11; `forseti-l-shapes` 1).
186. *New in 2.3, Forseti's L shapes, decided by the owner.* CT38-11 fits base 45 básico and
     parafuso (`s45-c10`, `s45-c8`), and CT38-08 gains `s45-c8` from its kit for base 45 parafuso.
     The importer gives them in a reviewed table, `FITS_BY_ITEM`, and never placement; a connector
     whose `fits` come from a reviewed table says so in its note (§11; `forseti-l-shapes` 2).
187. *New in 2.3, Forseti's L shapes, decided by the owner.* CT75-05, -06 and -07 have one hole per
     leg, as p. 34's front view and the photo show, though its text says "2 ou 4 furos": the shop
     sells no choice of holes. Each note says so (§11; `forseti-l-shapes` 3).
188. *New in 2.3, Forseti's L shapes, decided by the owner.* A size read off a drawing, vector or
     raster, is an estimate with a range, even where the drawing matches its printed sizes to
     0.05 mm, so every L shape is `estimated` and drawn hatched (§3.4, §11; `forseti-l-shapes` 6).
     *Reversed the same day by call 191:* a size measured on a vector drawing is sourced.
189. *New in 2.3, Forseti's L shapes, decided by the owner; its form is a call.* An angle's shape may
     have a solid `chamfer` (`base_at_mm`, `stand_at_mm`, optional `r_mm`), so CT38 draws with its
     corner metal. Its two ends are placed as a strut's outer face is, and each blend runs
     r·tan(φ/2) along both faces for an end that turns φ, in 2 chords, which keeps the most an angle
     takes under the bracket lattice's triangle budget. With a strut it is refused (§3.4;
     `forseti-l-shapes` 5).
190. *New in 2.3, Forseti's L shapes, decided by the owner.* CN40-01's head height stays 4.48, its
     range widened to 3.7–4.7 to hold the shop's drawings; CN50-01, the same part (one p. 24 row,
     one shop page and drawing), has exactly CN40-01's pin values. CN30-01, CN30-01R and CN45-01
     take their heights from their own drawings. Where a drawn dome stops at a flat top, the dome
     radius is the cap through the rim's edge and the top (§11; `forseti-l-shapes` 7).
191. *New in 2.3, Forseti's L shapes, decided by the owner; it reverses call 188.* A size measured
     to scale on the vendor's own vector drawing (pp. 31, 33 and 34's outlines), scaled by a size
     printed on that drawing and agreeing with every size it prints to about 0.05 mm, is a sourced
     value: `meas`, with its range and a note naming the page and the scaling size. A shape whose
     every value is printed or so measured is `parametric` and drawn as plain metal, like the bars:
     the CT38s, the CT75s and CTP01-01. A size read off a raster picture with a wide range (the
     CT100s' 0.5 to 0.9; the pins' head heights read off the shop's pictures) stays `est`, and its
     shape `estimated` and hatched: hatching is for genuine guesses only. The words still say where
     each measured size came from: the hover's "some of its sizes measured on the vendor's
     drawing", the inspector's "Measured" row with each value, range and note, and the catalog
     picture's caption (§3.4, §8; `forseti-l-shapes` 9).
192. *New in 2.3, Forseti's L shapes, a coordinator's call (the owner wasn't asked).* The box frame
     suggests the bracket that fits the most systems (docs/ux/polish-editing-ui-decisions.md 3).
     Since call 186 gave CT38-08 base 45 parafuso, it fits five and CT38-06 four, so the start
     card now suggests CT38-08, the same 38 × 38 × 28 bracket for M8, which suits an 8 mm groove
     at least as well. The rule is kept, with no case for one connector; the editing scenarios'
     frame (A1 to A15) is now joined with CT38-08 (§8; `forseti-l-shapes` 10).
193. *New in 2.3, Real connectors, decided by the owner; the tones are a call.* "It should not
     have purple color and it should look like the real thing, with the screws and everything"
     (2026-12-07). The purple connector body and the gold fastener are retired: a connector or a
     fastener is drawn in the colour of what it is made of (`body.metal`, by `surface`), near-greys
     in the finishes' order, black aluminium darkest and zinc plate the bluest. Each theme's lie in
     the one band of lightness the connector rules leave: dark enough that both edge inks stand 3:1
     off them at rest, light enough that an assumed body's faint step shows (1.15:1). So they are
     darker than the bars' finishes in the dark theme and lighter in the light one, where black
     aluminium is a dark grey. The export has its own (`METAL`), aluminium and black aluminium as
     its anodised and black bars, steel as its steel (§8, §9; `real-connectors` 1). *Its tones
     were superseded the same day by call 200.*
194. *New in 2.3, Real connectors, a call.* What an item's visible face is made of is its own
     field, `surface`, not its `material`, which names an alloy for its mass. An item without one is
     drawn as steel, the most common case, and the inspector and the hover say "drawn as steel: its
     catalog doesn't say what it is made of". Only the drawn connectors and the fasteners their sets
     use have one so far (§3.4, §11; `real-connectors` 2).
195. *New in 2.3, Real connectors, a call.* An angle's mount holes are cut square through their
     legs. A hole its leg has no flat inner face for (under the other leg, a chamfer or a strut, or
     on a round tip) is neither cut nor given a fastener set; the shape is still drawn, since its
     outline holds, and `catalog check` warns (`connector-hole`). No Forseti bracket has one (§3.4,
     §8; `real-connectors` 3).
196. *New in 2.3, Real connectors, a call.* Holes and sets are drawn close up only: from 0.4 px a
     millimetre where each bracket stands (its distance from the eye), where a 9 mm hole is 3.6 px
     across, so one in front of the camera's target shows its screws and those far behind cost
     what they did. From afar a bracket is drawn uncut, with no set, so the bracket lattice's 1,344
     at their fitted view cost what they did (150,000 triangles); the layer counts the close-up
     triangles apart (`detail`) and how many brackets are close (`near`). Each steps on its own,
     and only instance matrices and alphas change, so no shader links. The GLB has them always (§8, §9;
     `real-connectors` 4).
197. *New in 2.3, Real connectors, a call.* A set stacks from the groove out, as the vendor's kits
     go together: a hammer screw's head bears under the groove's lips (`lip_mm` below the face) with
     its washers, in the set's order, and its nut on the leg; a screw from above has its washers and
     head on the leg and its T-nut bearing under the lips, or a hex nut's top at the lips in a groove
     that holds one. Its head lies across the groove, its width along it. Each part is a simple
     solid of its item's sizes (a box head, a cylinder shank, a washer's ring, a hexagon nut); no
     size is made up, so a part with one missing draws no set at that connector, and says so (§8;
     `real-connectors` 5).
198. *New in 2.3, Real connectors, a call.* CT38-08's sets are its kits' (bases 40, 45 básico, 45
     parafuso and 50). On base 30 no kit or page gives one, so its set is inferred and marked `est`:
     the shop's M8 T-nut for bases 30 and 40 (PRT30-08), a cap screw, and the washers every other
     CT38-08 kit has; the screw is the longest sold that stays above the groove's floor (PCI8-16).
     Without it a base 30 frame would report a missing set. Sets now count in the BOM and the price
     (§5.4, §11; `real-connectors` 6).
199. *New in 2.3, Real connectors, a call.* `lock update` reports what a refresh adds to or takes
     from the hardware bought, item by item with its count before and after ("hardware bought"),
     beside the cut and the machining, in its text, its JSON (`hardware`) and the app's notice
     (§6; `real-connectors` 7).
200. *New in 2.3, Real connectors, second round, decided by the owner; it supersedes call 193's
     tones.* The bracket is the same metal as the bar beside it, so it is drawn in the very tone a
     bar of that finish gets (`finishTone`), in both themes: aluminium as anodised, black aluminium
     as black, plain steel as steel; zinc plate and stainless are neutral greys with no blue cast,
     and the export follows the same rule with its palette. Where a light body breaks the old
     rules, the rules change, not the metal: an edge takes the ink its body asks for
     (`connectorInk`), and the casing it lies on is the other ink, as on the bars, so the edge or its
     casing stands 3:1 off its body and the background, and the two stand 3:1 apart. The rule that
     an edge stood 3:1 off its body in its own ink at rest is retired: the owner's decision outranks
     the designer review's contrast figures (§8; `real-connectors` 1).
201. *New in 2.3, Real connectors, second round, decided by the owner.* The connector edge inks are
     neutral, near-white in the dark theme and near-black in the light one, with a neutral other
     ink; the solid and the dashed edge share one ink, and an assumed one differs by its dashes and
     its faint body. The lavender, pink, indigo and plum inks are retired. The review's four
     contrasts of an edge alone over a bar move from 1.14–1.47:1 to 1.37–1.46:1, each still under
     a casing that stands 3:1 off the bar (§8; `real-connectors` 1).
202. *New in 2.3, Real connectors, second round, decided by the owner; its form is a call.* An
     assumed body is faint by its opacity alone, 0.4 of a translucent body's, whatever its metal:
     a light finish over the light background can't step 1.15:1 at any opacity worth the name, so
     that rule of call 181 is retired, and the dashed edge with its casing carries the outline
     (§8; `real-connectors` 1).

## 15. Review 1 resolution

Every finding of [review 1](reviews/design-review-1.md) and where draft 2 resolves it.

| Finding | Resolution |
|---|---|
| B1 Cut lengths not well-defined | Adopted. End planes with one provider per end, bounding-box faces, `cover`/`node`, declared angled cuts, validation, points on a bar: §4.3, §4.5. Golden table: §4.6. M3a's oracle: §12. One change: the proposed check "a span node within 0.01 mm of the through member's line" is replaced, because a butt now needs no node (its plane follows the through bar) and an end that moved far from its face warns |
| B2 The model cannot express the acceptance project | Adopted as **widen** (D14): bars of any linear stock (§3.4, §4.4), `face`, `splice` and `pivot` connections (§4.5), stations and free ends (§4.3), patterns (§4.7), hole features (§4.8). The review's `between` joint became `face`, and explicit ends became `ends.<x>.plane` plus `extend_mm`. Acceptance scope: §13 |
| B3 The catalog cannot hold Forseti as sold | Adopted. Items and offers, packs, kits, options, two prices: §3.2. `generic` kind and hardware keyed by system: §3.4. Common envelope: §3.2. Importer rules: §11. One addition: a kit is also used when the item is sold in no other way (§5.4) |
| M1 The tab owns the document | Adopted. §7.1 |
| M2 Unprotected local server | Adopted, with the stream read by `fetch` so it carries the token in a header instead of the URL. §7.2 |
| M3 Local frame discontinuous; anchors ambiguous | Adopted. Tolerances §2; frame, `up`, exact roll, section-local anchors, two-axis offset, frame table §4.4 |
| M4 Determinism not met | Adopted. §5.2, §2 (id order, canonical form, quantum). "Bound the exact search by node count" became "no exact search in v1" (m16), so no search has a limit that could differ by machine |
| M5 Revisions and diffs between refs | Adopted, and taken one step further: the working copy also derives from the lock, not the live catalogs, so a commit derives the same numbers on any machine (call 11). Lock file, stored outputs, `revision verify`, diffs with each side's lock, schema migrations: §4.13. Stamps: §9 |
| M6 Only 8 extractable outlines | Adopted. Fidelity, generators, authority rule: §3.5. Outline plan with the reference project's profiles first: §11 step 3. Restated M2a and M2b: §12 |
| M7 Cost model | Adopted. Price steps and `min_bill_mm` §3.2, §5.3; per-bar prices and cheapest stock §5.3; ranges, cost lines, currency, provenance share §4.11 |
| M8 The order list blocks on too little | Adopted. Named, switchable rules scoped per supplier; `alukit order` exits non-zero when blocked: §5.5 |
| M9 Milestones find the biggest risk last | Adopted. Paper model M1.5, M2/M3 split, early slice, fixtures, failing "done when" lines: §12. Acceptance with numbers and a written scope: §13. The paper model and its converter live in this repo's gitignored `internal/` folder, not in the reference project's repo (decision A1 of the build session log; corrected in draft 2.1) |
| M10 Three files, no merge rule | Adopted. Merge layers, `expect`, computed `corrected` history: §3.1. Authority rule: §3.5 |
| m1 Inverse commands; id reuse | Adopted. Snapshots for undo and a counter in the document: §6, §2 |
| m2 CLI and skill conditions | Adopted. `-f` and stdin, one process per batch, structured answers, bounded `query`, generated reference: §6, §7.3, §7.5 |
| m3 JSON Schema needs `io: "input"` | Adopted. §7.4 |
| m4 Node limits | Adopted, on Node 26 per D15: §10 |
| m5 GLB not headless | Adopted. Own GLB writer, shared `src/mesh/`, export scene apart from the render scene: §9. Headless snapshots only: §7.3 |
| m6 Expression language underspecified | Adopted. §4.9 |
| m7 Simulation fields only named | Adopted. Connector frame, stiffness per pair and degree of freedom, rating basis, thermal expansion, damper stroke, gearbox radial load: §3.3, §3.4. Units by suffix: §2 |
| m8 Clone ratings copied | Adopted. Reference catalogs and `clone_of`: §3.1, §3.4 |
| m9 Variants by omission | Adopted. `only_in`, `not_in`, a default variant, omitted references, swaps: §4.10 |
| m10 `derive` throws | Adopted. Diagnostics §5.1; `removeEntity` refuses unless `cascade` §6 |
| m11 Rendering and the draw tool | Adopted. Simplified display outlines §3.5; merged edges, work plane §8; M4 split into M4a and M4b §12 |
| m12 `panel` has no document entity | **Deferred to v1.1**: a panel sized from its opening needs openings, which v1 does not model. In v1 a panel is a project `plate` of the panel's material (§3.4, §4.8) |
| m13 File format form | Adopted. Canonical form and `alukit fmt` §2; catalog ids §3.1 |
| m14 Cut-list details | Adopted. Grouping with a canonical orientation, kerf and end trim: §5.3 |
| m15 Fastener length by hand | **Partly; the check is deferred to v1.1.** v1 records the stack and reports the grip (§4.5). The length check needs thread-engagement rules per nut and tapped hole, which belong with v1.1's space checks |
| m16 Over-built for v1 | Adopted item by item: no Neumaier (§5.2), no inverses (§6), no exact cutting-stock search (§5.3), no generic T-slot catalog (§3.1), a ratings vocabulary instead of fixed drive, damper and anchor schemas (§3.4), headless snapshots only (§7.3), two sync paths (§7.1). The `std` catalog is kept because D14 needs standard steel and fasteners |
| n1 pnpm version | Adopted. 12.23.0: §10 |
| n2 Pin exact versions | Adopted. §10 |
| n3 TypeScript 7 API | Noted. Nothing imports the compiler API: §10 |
| n4 SSE connection limit | Noted. One server and port per project: §7.2 |
| n5 Three joint types would do | Adopted. `tee` and `cube` are `butt`: §4.5 |
| n6 `_minor` | Adopted. §2 |

## 16. M1.5 paper-model resolution

Every gap of the [M1.5 paper model](reviews/m1.5-paper-model-findings.md) and where draft 2.1
resolves it. Major gaps are P1–P5, P8, P14 and P15; the rest are minor. Catalog (§3) changes are
listed in the changelog at the top.

| Gap | Resolution |
|---|---|
| P1 An end plane taken from another bar | Adopted. `butt.through` may name an end; `ends.<x>.plane` takes `of` (flush) and `face` (a face the centre line misses); placement and end providers, resolved in two sweeps, with a chain an error: §4.5. Golden cases G17–G20. The findings left a shoe mitred square to a strut as a v1 exclusion. Draft 2.1 wrote it as the shoe's end butting through the strut's end, which leaves the strut's length typed (`extend_mm`); the early acceptance slice had to type it (gap G-A). *2.2*: a plane's `normal` may name a bar, so the shoe is cut square to the strut's axis and the strut's end butts through the shoe's end. Both derive, in the same two sweeps (§4.5, G27; [`notes/g-a-end-bearing.md`](notes/g-a-end-bearing.md)) |
| P2 Bolted joints through more than two bodies | Adopted. `face` takes two or more layers head to nut, with `gaps_mm`; one fastener per station passes every layer; the grip sums the layers and gaps; a packer cut to length is both a bar and a layer: §4.5. G25. Clearance holes per layer: §4.5, §5.1, call 27 |
| P3 Fasteners cut from bar stock | Adopted. `fastener: { "bar", "len_mm" }`: a piece per station, on the cut list and nested like any bar: §4.5, §5.3. G25 |
| P4 Sleeves inside a hollow section | Adopted. A stack sleeve `{ "item", "inside", "len_mm" }` with `bore` in its expression: §4.5. A connector's `mounts` may list one: §3.4. G25 |
| P5 A stock rail's holes are phased from its factory end | Adopted. `holes`: `factory`, `drilled`, or an `E_a_mm` / `E_b_mm` override, with the default following the sale: §4.7. `factory_E_mm` on rail stock offers: §3.2. Nesting keeps a factory end on every piece: §5.3. G22, G23. One addition: `stock_mm` names the stock length when lengths differ in `factory_E_mm`, so nesting can never move a hole |
| P6 Fastener patterns across a face | Adopted. `stations.across_mm`, in §4.3's u: §4.5. G25 |
| P7 Stations and patterns along a run of spliced bars | Adopted. `runs`; a station on a run lands on its piece, and one on a joint is an error: §4.3. Patterns, `rail_holes` and face layers may name a run: §4.5, §4.7. G24 |
| P8 Stations from a selection of rail holes | Adopted. `rail_holes: { "along", "every", "plus" }`, for part patterns and as a face connection's stations: §4.5, §4.7. G24 |
| P9 Expressions cannot read an item's section | Adopted. `sec(<bar>)`, after swaps: §4.9, §4.10 |
| P10 A butt through a body | Adopted. Any item with a bounding box, at a point or a pose: §4.5 |
| P11 A part's orientation on a station | Adopted. The item's frame on a station, with a table: §4.7. Part items' own frame and `datums`: §3.2. A carriage's `run` datum: §3.4 |
| P12 A free end's length counts from the design point | Adopted. `"from": "a.cut"` on a free end: §4.3; it is an end provider: §4.5. G21 |
| P13 A lump price over bars, or over another supplier's bars | Adopted. `covers` by `items` and by `services_on`: §4.11. Covering by tags is not adopted: `items` covers the case, and a tag would split a BOM line |
| P14 Loose BOM lines | Adopted. Unplaced `parts` entries, counted and priced, not drawn: §4.7, §5.4. Acceptance test 4 counts them: §13 |
| P15 Price bands on catalog prices | Adopted, as a list of bands selected by supplier, kind or item, rounded once per line; an offer's quoted range wins: §4.11, §3.2. G26. Acceptance test 3 uses them: §13. Call 29 |
| P16 The direction of a station's offset | Adopted. u along local +x on the `±y` faces and local +y on the `±x` faces; v along the outward normal: §4.3 |
| P17 Taps for `screw` fastenings | Adopted. A tapped hole in the last layer at each station, through it or to `tap_depth_mm`: §4.5, §5.1 |
| P18 Project items of kind bar or connector | **v1 exclusion.** A project-local catalog by path (§3.1) holds a project's own bars and connectors; no schema change. §4.8 and the skill (§7.5) say so |
| P19 A hole operation's depth | Adopted. `ops` holes go through by default or to `depth_mm`, and take §4.8's hole fields: §4.4 |
| P20 A part's own mounting hardware | **v1 exclusion.** The payload is outside the frame's scope; its screws enter as unplaced lines (§4.7). Carriages may carry `mounts`, as connectors do, in a later version |

**The findings' notes on draft 2** (section 4 of the findings):

| Note | Resolution |
|---|---|
| 1. The centred rail-hole default is wrong for a stock rail cut at one end | Fixed: P5, §4.7 |
| 2. Acceptance test 1 does not say which record length | Fixed: the drawn length is the oracle, compared by `centre_mm` for an angled end and summed over a splice: §13 |
| 3. Acceptance test 3 cannot pass without price bands | Fixed: P15, §13 |
| 4. "Planes depend only on placements" fails for P1 | Fixed: placement and end providers, two sweeps: §4.5 |
| 5. Symmetric sections admit several equivalent rolls | Resolved differently from the note: canonical form does not normalise a roll, since that would rename the faces stations refer to; writers pick the smallest: §4.4, call 30 |
| 6. The converter's location | Fixed: this repo's gitignored `internal/` folder (decision A1): §12, §15 |
