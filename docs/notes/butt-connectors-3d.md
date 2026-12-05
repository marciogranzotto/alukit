# Butt connectors in 3D: what was built, and how it was checked

*2026-12-01. Derive now works out where a butt's corner brackets and pins stand, and they're drawn
there, **for display only**. This note says what was built from [the
plan](butt-connectors-3d-plan.md), what changed from it, how it was checked and what hasn't been.
The plan's decisions keep their numbers (**bc 1** to **bc 13**; **bc 14** and **bc 15** are this
note's, after the designer review), and "plan §2.4" is a section of the plan. Any other section,
such as §4.5, is the design's. Its new text is marked *2.3* and listed in its changelog under "Butt
connectors in 3D", and its calls are 159–181 (170–173 after the designer review, 174–179 after its
re-checks, 180–181 for bc 14 and bc 15), all open.*

*Labels: **measured** (run, with the commit or the code it ran on), **read from code** (not run),
**worked out** (by hand, not run) and **inferred**. "A separate script" isn't in the repository.
Every commit named here is on `main` or on this work's branch.*

## Where this stands

**This work isn't finished.** The full gate, CI, the timings, the final comparison with `c662f04`
and most of the browser and accessibility checks are still to do. The designer review has been
done, on the built app at `9c02e38`; its important findings are fixed, and the designer is to
check those cases again (see "Browser, accessibility and designer review" and "The designer
review: what was fixed"). Nothing here says that the gate, CI or the timings have passed.

- **Why the documents came first.** They were written before those checks so that each statement
  could be checked against the code and reviewed with it. The old limit ("counted, not placed") is
  rewritten on this work's branch, but **that doesn't lift it on `main`**: nothing from the branch
  goes there until the gate and CI have passed. Step 5 of plan §8 still applies.
- **Older versions.** An AluKit without this work can't open a document that has `connector_sides`
  for editing, because its strict schema refuses the field (plan §7.3; not run). The release note
  must say so.
- **Plan §8 step 5's documents.** Each design section it names (§3.2, §3.4, §4.5, §4.6, §4.13,
  §5.1, §5.5, §6, §7.3, §8, §9, §12, §13, §14) has this work's text in paragraphs marked *2.3*
  (**measured** with a separate script that finds the lines naming connectors, sides, G52 to G57
  or calls 159 to 173 in each section; it shows that the text is there, not that it is complete).
  The guide has "Where connectors stand", the notes' index lists the plan and this note, and the
  contracts have "Butt connectors: the shared contract". **Not done:** §8's performance numbers
  for connectors, which wait for the timings (step 3); and the feature isn't marked done, nor the
  limit lifted on `main`, before the final gate.

## What was built

**Why.** A butt's brackets, plates and quick connectors were counted, but had no position and
weren't drawn. The owner asked for them to be drawn (the plan's opening).

| Part | Where | What it does |
|---|---|---|
| Placement | `src/core/derive/`: `connectors.ts`, `connector-rounds.ts`, `connector-index.ts`, `convex.ts` | Gives each connector with a body that a butt counts one record: `placed` or `assumed`, with a pose, or `unplaced`, with one of 12 reasons. `connector-rounds.ts` is the rule that chooses between places, and nothing else (bc 1–6, 8, 9) |
| A saved side | `connector_sides`, in `src/core/project/schema.ts`; the edits in `src/core/commands/` | Says which side each bracket at an end stands on (bc 7). `setConnection` writes it, so there's no new command |
| Shapes | `src/core/connector-shape.ts`; an item's optional `shape` | `connectorDrawing` is the only source of a connector's shape, for derive, the view, the GLB and the catalog's pictures. `catalog check` reports a `shape` that can't be made (`connector-shape`, bc 13) |
| Triangles, edges and boxes | `src/mesh/connectors.ts`, `connector-bounds.ts` | The view uses all three, and the GLB uses the triangles |
| The app | `src/viewer/connectors.ts` and `pick.ts`; `src/ui/viewport/words.ts` and `pointer-label.ts`; `src/ui/inspector/ConnectorRows.tsx` and `connection.ts` | Draws, picks, names and hides them, and lets people choose and clear a side. The **Connectors** button in the Show group shows or hides them |
| Outputs | `derive --json`, the GLB, the pictures and `revision verify` | `connectors` is always written, even when it's empty (bc 10). The GLB has only placed connectors that can be drawn |
| Golden cases | G52–G57, with the catalog `test-bc` | Below |

No count, cut, order, cost, mass, machining or head seat uses where they stand (bc 9).

### What was ruled out

Plan §2.9 gives each decision, what it ruled out and why. In short:

- **Where a connector can stand** (bc 1–4, bc 8). Not by its `subtype`, by fitting its box, by
  centring it or by reflecting it. Its pads say what is in its way, not its whole box, its holes'
  mouths or an exact solid. A pin's seat isn't worked out again. Plates have no rule, since no item
  says which holes go on which bar.
- **Which place a bracket takes** (bc 5, bc 6). Not by the document's order, another group's guess or
  a maximum matching. A guess is drawn before anyone chooses a side, but not like a placed bracket.
- **How a side is saved** (bc 7). Not as the through bar's end, a world direction, a record's id, a
  free pose or a `hole_faces` entry.
- **The rest** (bc 9–13). No placing in the browser, no leaving out an empty `connectors`, no
  drawing of the screws, nuts, washers, T-nuts and sleeves, no single merged mesh, and no level that
  mixes how certain a place is with how much of a shape is known.

### Choices without a number

Plan §8 leaves these to this note. They are **read from code**, and nothing here has been checked in
a browser:

- **Bodies are instanced, and edges are merged** into a solid buffer and a dashed one. Plan §6
  compares them with one merged mesh and `BatchedMesh`.
- **Five materials and their primers.** `ConnectorLayer` keeps `opaque`, `translucent`, `solidEdge`,
  `dashedEdge` and `dashedXray` for as long as it lasts. Four hidden objects, and the x-ray's own,
  are in the scene from the start, so that the startup compile links their programs. *Since
  2026-12-03, six: the casing's (`casingLine`, bc 14) and its hidden object too.*
- **One program for plain and hatched bodies.** Every body has the hatch's code. Context shares
  `translucent` with boxes and assumed places. *Since 2026-12-03 an assumed place draws only part
  of its opacity, by an instance's `bodyFill` (bc 15), on the same material.*
- **Edges that stand out.** An edge takes the first theme colour that stands out from its body by
  3:1, with `edge.otherInk` last, or if none does, the one that stands out most. Edges are opaque,
  except on a ghosted connector, where they fade.
- **Strict edits.** Edits of saved sides, every edit of an end's plane (the end pick's too) and Free
  are refused if the project has changed since the revision they were built from. So is clearing an
  end's cut or extension where that removes the whole end, or all of the bar's `ends`. Each could
  undo a step made in between, or remove what it added. A cut or extension that only changes its
  own field isn't strict. Below, "An end's edits on an older page" gives the tests.
- **A refused clear.** If clearing an end's extension is refused, the field goes back to the saved
  value, or it would look cleared. Anything typed since stays, and so does any other refused value.
- **Labels by the pointer** say what a click would do with some tools. They stay inside the view,
  and are worked out at most once a frame.

## What changed from the plan

The plan's text now says what the code does. Besides its opening, which now says this, these
changed:

- **Summary and plan §2.1.**
  - `placed` and `assumed` now depend on what the rule can settle, not on how many sides fit.
  - `no-rule` also covers an item that's both a corner and a pin, and a corner bracket held in a
    fastener set. `body` and `end-face` are about what the butt is **through**, even with a stack
    between. `fit` also compares the butt's own corner bracket with both bars' systems, whatever
    else holds them.
  - Chosen places that meet each other are **conflicting**. They're the exception to "as if the
    entry weren't there", and no guess takes a place that meets a valid saved side.
- **Corner brackets (plan §2.3).** Every hole must be on its own mount's plane, and the box must have
  room in it. Groove lines are read beside the joint. `across_mm` is measured from the centre line of
  the side's box face. A bracket can also be `no-side` when its end has places.
- **The rule (plan §2.4) is rewritten.**
  - It now has linked sets, and a full pass that only looks for sets that can't all fit. The results
    are worked out separately. Only facts and fit places remove others, and a contradictory set keeps
    only its first round.
  - A forced group's check includes its own conflicting choices (below).
  - A pick takes a **usable** place. It is `conflict`, not `sides`, when the set is contradictory,
    the group has no more **open** places than it needs, and none of those meet.
  - The section now says what a saved side does, what a group's **room** is, when the brackets left
    over are `clash` or `no-side`, what `no-side` doesn't promise, and what the rule aims for. Only
    brackets list each other in `reaches`.
- **Pins (plan §2.5).** An item that's also a corner isn't a pin. A pin without a valid pin shape is
  `none`, **even with a box** (below). `counted` is for pins of one item or several in one place,
  and positions at most `tol.len` apart, or linked by others between them, are one place.
- **Saved sides (plan §2.6).** Each error is on an entry, its end or the whole field, and the
  template reports it unless an error on the butt already explains it. An end with no face to bear
  on can have an error too, and the plan lists what already explains one. The section also covers
  the copy limit, what each edit keeps, turns or drops, and entries for missing bars. Only the app
  is said to write the canonical form.
- **Records (plan §2.7).** A pin's pose isn't its item frame. A choice can be `several`, and
  `assumed` can be because of `conflict`. `sides` is a pick, where the rule proves no more.
  `reaches` names members and brackets. The plan now gives the records' order, what `choices`
  promises, the words of a clash (a side with no place gives the step it failed), and `SystemMisfit`
  with a unit's `fits` and `systems`. `--select connectors` also keeps `schema`, `variant` and
  `lock`, when the model has them.
- **Decisions (plan §2.9).** bc 2's frame-to-frame mate is for brackets only. bc 5 says what is
  counted exactly and that not every arrangement is searched.
- **What it changes (plan §3).** One existing message's words change (below). Fit leaves connectors
  out unless something is hidden and no bar or part is shown, and a selection's box includes its
  shown connectors. No CT38 was added.
- **Shapes (plan §4).** The core makes the shapes (`src/core/connector-shape.ts`), and
  `src/mesh/connectors.ts` makes their triangles and edges. An angle has `holes`, its openings. An
  angle and a box are in their item's frame, and a pin is in its pose's. The catalog's pictures never
  use `connectorMesh`. The `estimated`, `box` and `none` rows changed. The GLB's connectors are in
  order of connection and then number, and each one's pose is its matrix.
- **The app (plan §5).**
  - **Look:** context, a pin's open ring, what's translucent, dashed or hatched, the fourth token
    `edge.otherInk`, how an edge's colour is chosen (`connectorInk`), and that edges are opaque,
    except on a ghosted connector.
  - **Picking:** `Hit.connector` only says what was hit. Select picks connectors and the other tools
    pass through them (call 169). A right-click's hit can include one with any tool, but the app's
    menu opens only in Select.
  - **Words:** hovers say `-x`, list at most three places and say when a pin uses estimates.
  - **Inspector:** which ends have a control, and what its first option does. A later side waits for
    the ones before it. Edits are strict, a pattern copy's rows are read-only, saved entries that
    aren't used can still be seen and cleared, and one button clears every side saved for a missing
    bar.
  - **Showing and hiding:** the **Connectors** button stays as it's set until the page reloads, not
    "for this tab". Hiding a connection hides its connectors and, as before, its bars.
  - **Previews:** the list of tools is gone. Connectors stay where the last drawn revision put them.
- **Performance (plan §6).** The layer has five materials, and context shares one of them.
- **Calls and wording (plan §7, §8 and §10).** The calls are 159–169, not 150–159, and the build
  added 169. The other text follows from the changes above.
- **Vendor data (plan §1.2, §4, §8, §10 and §11).** No CT38 is in this version, and five of p. 33's
  six CT38s are only candidates. That makes the groups 5, 5, 7, 2 and 81 of the 100 connectors, and
  the total 19, not 20. §1.2 has new text on CT38-10. Its CT100 row gives the page for the base leg
  and no longer gives a strut size, and §4's CT100 text changed too.

## The rule's limits

The rule doesn't try every arrangement, so a set that can't all fit may not be found to be
contradictory. **Its aim** is that, in a set that can all fit, every `fit` place is in every full
arrangement. Generated layouts test that, in sets with no conflicting choice. They don't prove it.

In the layouts below, `c1 x3: a! b! f` is a group that needs three brackets and has the places a, b
and f. `!` marks a saved side.

- **A forced group's check includes its own conflicting choices.** A group is forced when it has
  free places, no more than the brackets it still needs, and no two places among those and its own
  conflicting choices meet. Each of those choices still uses up a bracket and keeps its place from
  any guess. Without this check, saving two sides that meet could make a third place certain.
  - **Layout A:** `c1 x3: a! b! f`, where a and b meet. f is a `conflict` pick. With neither saved,
    a and f are `sides` picks, one bracket is missing, and f isn't certain. In a draft without the
    check, f was `fit`, but still not with neither saved (**measured** separately, on the rule
    alone).
  - **Layout B:** `c1 x3: a! b! f`, `c2: c!` and `c3: d!`, where a meets c and b meets d. f is
    `fit`, with those sides saved or not.
- **What that compares.** The result is compared with the same layout with **none of the layout's
  conflicting choices saved**. Leaving only one group's unsaved isn't enough. In
  `c1 x3: a! b! f` and `c2: c!`, where a meets both b and c, leaving only c1's unsaved makes c a
  fact (**worked out**). The comparison covers one group's forced test in the first round. It
  doesn't prove promise 3.
- **Two tests** cover this, in "the rule's own cases (bc 5)" in
  `src/core/derive/connector-rounds.test.ts`: "makes no place certain because its group's own saved
  sides meet" (layout A) and "keeps a place certain whose group's saved sides meet only other
  groups' choices" (layout B).
  - They use layouts made up for the rule alone. **Nobody has checked whether a real joint can have
    layout A.** The rule didn't change when they were added.
  - For the layouts with nothing saved, their own checks cover only whether f is `fit`. The checks
    that every layout gets still run.
  - **Measured** on `cdac702`'s code: with the check removed, layout A's test failed and layout B's
    passed. Six of 33 tests failed, five of them older, so the generated layouts already caught
    this. Layout A's test failed on promise 3, before its own checks, so this doesn't test those.
- **The promises' own limits** (**read from code**, `connector-rounds-check.ts`):
  - Promise 3, that conflicting choices never add a `fit` place, compares with **all** of them
    removed. It covers only `fit` places, and no promise says the same of held ones.
  - Promise 7, that each `fit` place is in every full arrangement, and promise 8, that a set which
    fits isn't called contradictory, skip any linked set that has a conflicting choice.
  - Promise 9 covers `no-side` while its end's saved sides stay as they are. It says nothing of
    what another choice at that end would leave.
- **Clashed places.** In the rule, a new place also clashes with another group's clashed place.
  **With `"clashed"` removed from that check, all 33 of the rule's current tests pass** (**measured**
  at `4637940`, with plan edits in the worktree). That covers `connector-rounds.test.ts` only.
  Separately, at `5795f34`, removing it changed no output for 20,000 saved layouts, and the 31 rule
  tests that existed then passed (**measured**, with a separate script).
- **Order.** Removing only the sort in `parse.ts` isn't caught either. `hardware.ts` sorts again,
  and no record changes (**measured** on `5795f34`'s code, in `connector-sweep.test.ts`).

## How it was checked

All of these are **measured**. The full unit suite hasn't been run on the combined code.

| What ran | On | Result |
|---|---|---|
| 74 unit test files | a clean `6c09fd1`, which combines the core, shapes and app work | 3,743 passed, 3 skipped, none failed |
| 7 of the files, after tests for more real records | a clean `ee73eab` | 278 passed |
| 17 files, after the pin fix | the code of `d662f23` and `f88a7d9` together, uncommitted, with plan edits in the worktree. `d662f23` wasn't tested on its own | 1,197 passed, none failed |
| `connector-rounds.test.ts`, after its two new tests, then the conventions test | the code of `cdac702`, uncommitted, with plan edits in the worktree | 33 and 22 passed |

The message's tests are with it, below. Each of the next comment-only commits (`24e0a2f`, `4637940`
and `7a7d02c`) had the conventions test, the type check and the lint of the files it changed. The
document commits before this note's (`7f28d11`, `d1c97c2` and `90904e1`) had the conventions test.

### G52–G57, and what isn't independent

- **G52–G56.** Their `by_hand.py` scripts use no AluKit code, but the same author wrote them and the
  code, from the same plan. G53's rounding was corrected after it didn't match.
- **G57.** All 37 cases and 57 records, worked out by hand, matched AluKit on the first comparison
  (**measured**). Some of it isn't independent:
  - The exact wording, error codes and `refs` were written after reading the code, and some layouts
    came from earlier tests.
  - `refs` are checked only where the golden gives them. `hardware` covers only the items it names,
    and `bom_lines` covers the whole bill.
- **An end with no face** (47 cases). Whether a saved side needs its own error there (18 do and 29
  don't) was worked out by hand, and that part is independent. Derive's expected errors came from
  `56b6a51`'s output, so they show that nothing changed, not that they're right.
- **The sweep** (`connector-sweep.test.ts`) compares AluKit with itself: counts with billing, and
  results after rotations and changes of ids or key order. It covers 290 rows and 97 exchanges of
  ids, and can't show that a pose or a count is right.
- **The rule's checker** shares no code with the rule, and tries every arrangement of small layouts.
  Both came from the same text, and its layouts are generated, so it isn't a proof.
- **An early before-and-after comparison** (**measured** at `d992977`) covered 193 cases and 1,989
  files, 59 of them GLBs, from 64 projects and 253 output sets.
  - The 38 cases with records matched the first time. Of their 52 records, 33 were `placed` by
    `seat`, 13 `no-rule` and 6 `no-seat`. There were no other differences. All 15 kinds of damage
    put in on purpose were reported.
  - The expected `text` came from the code's own templates, and the new cases used the goldens as
    their predictions. **It covers no later commit, and isn't the final comparison.**

### Corrections to three descriptions

The `rule` and `design` texts of G52–G57 were compared sentence by sentence with their records,
patches and hand scripts, and with the rule (**read**, not run). Some of G55's seats were also
**measured** at `7f28d11`, with a separate script: the 45° brace has a head seated, though its record
is `angled`, and both far-face pins are seated on the rail's `-y` face. Every `rule` was right, but
three `design` texts had five wrong phrases between them. A separate commit, later than this note's,
corrects them:

1. **G55:** the heads' bearing faces are 3.79 in from the rail's faces, at the lips' underside. They
   aren't "3.79 under the lips", because 3.79 is the lips' own depth.
2. **G55:** the far-face pin with neither a head height nor a cross hole has the same origin and neck
   as the other one, but its fidelity is `none`. With no cross hole, its x is the post's own +x, so x
   turns from +Y to +X, and y from −X to +Y. So its pose does change.
3. **G56:** a conflicting choice keeps its place, so the joint's second bracket can't stand beside it
   and is `no-side`. It isn't assumed as a `conflict`.
4. **G57:** every reason is tested by itself except `angled`, which is tested only together with
   another.
5. **G57:** the same as 1, for the recipe's two pins: their bearing faces are 3.79 in from the rail's
   top.

These correct descriptions, not results: **no expected result changes**. `golden-gen.test.ts` uses
`design` as a test's title, so the correction changes three test titles and no group's title.

### Which records derive makes

**Measured** on a clean `282773a`, **before the pin fix below**, with a separate script. The models
were:

- every case of G52–G57 (12, 8, 12, 12, 16 and 37 cases, with 13, 8, 13, 17, 38 and 57 records)
- the cart and the brace
- projects made for what those lack: real Forseti items, live copies with several records, context
  joints, and pins at a mount's hole.

A **kind** has three parts:

- what the record is: a corner bracket or a pin, with its status and its `by` or `why`. If it has no
  pose, the kind says only that it's unplaced, with its reason
- its fidelity
- whether the connector is the butt's own or stands at a mount's hole ("in a set" below).

The results:

- **125 models gave 264 records, 124 of them with a pose. 31 of the 103 expected kinds appeared.**
  None was unexpected, and no record broke a rule that the script checks. Which joints are context
  was worked out by hand from the documents. Derive agreed on all 15, and on the 149 others.
- **The 72 that didn't appear:**
  - **10 can't happen** (**read from code**): a `parametric` or `estimated` record in a set that's
    `angled`, `body`, `end-face`, `fit` or `unresolved`. An item with a valid `shape` is never a pin,
    and `no-rule` comes first.
  - **37 were reached with `test-bc`'s committed items:** 35 by a separate script (540 models) and 2
    by the tests of `ee73eab`.
  - **25 were reached only with made-up items:** 23 by that script and 2 by another. The first
    script tried only six committed items, so **nobody has shown that committed items can't make
    these 25**.
- **The pin fix removes 11 kinds, all among the 25** (**worked out** from the groups and the code):
  - box pins at their seat, the butt's own and in a set (2)
  - box pins that are `counted` or `no-seat`, the butt's own and in a set (4)
  - boxes in a set that are `angled`, `body`, `end-face`, `fit` or `unresolved` (5). The butt's own
    can still be a bracket, so those kinds stay.
- **The expected kinds weren't written blind.** The code and earlier results had been read first, and
  what that list says about its own sources is wrong.

### Tests with real records

Here, a real record is one that derive made.

- `src/ui/viewport/connector-records.test.ts` draws, picks, names, hides and measures real records.
  Its groups are "a live pattern's copies", "a context joint's", "a pin at its mount's hole",
  "Forseti's own connectors" and "another real joint's". `src/export/glb-records.test.ts` checks real
  records in the display model and the GLB.
- **Their limits:**
  - The app tests have no WebGL, no scene and no bars in the ray's way. Their expected words came
    from reading the app's code, so they aren't independent.
  - `none` pins in a set use made-up records. The unplaced tests check the rule that all unplaced
    records share, not every mix of reason and fidelity.
- **One break proves nothing about picking.** In `ee73eab`'s tests, making the layer's `at` skip
  assumed brackets failed 8 tests. But the tests' own helper also uses `at`, to find each body. In
  all 8, it threw an error before that bracket was picked. Making `reach` skip connectors failed all
  14 rows, on the picking check itself. Only the four rows with two joints can catch the break in
  isolating (**measured**).

### An end's edits on an older page

The app decides whether to remove a whole end, or all of a bar's `ends`, from the page's copy. So
clearing a cut, an extension or a plane could also remove a field that another writer had just
added. **This is older than connectors**: before this fix, this branch hadn't changed the code that
builds the edit (**read from code**).

- `src/ui/inspector/Ends.test.ts` sends the real rows' edits to a real host. Before the fix, 22 of
  its tests lost the other writer's field: 20 that clear a cut, an extension or a plane, and 2 that
  type a 0 where there is no extension (**measured** on `65e1e11`, with only the tests and their
  stand-in page changed). Now each is refused, keeps the other writer's field and gives its reason
  below that end. All but the last two are also made again on the new revision, where they work.
- After a refusal, the cut and the plane show what is saved, and so does the extension when a clear
  of it is refused. Before the fix, a text that the extension couldn't read also hid why another edit
  of that end was refused, and now both reasons show (both **measured** with the same stand-in page,
  on this fix before its commit).
- **What this doesn't show.** That page isn't a browser's. It tries both ways in which a browser
  might treat the focus of a disabled field, but it can't show which one a browser uses.
- **The extension's focus after a refused clear.** A browser can take the focus from the field while
  it is off until the answer. After a refused clear, the field takes it back once it is on again, if
  the browser took it and nobody has pressed anywhere, pressed a key or moved the focus since, and if
  nothing has been typed in it (`useFocusBack`, **read from code**). Before, it tried once, as the
  refusal was drawn: after a click on an empty part of the page it took the focus back, so the next
  key went into it, and if the field was still off then, for example as the project was read-only,
  it never got the focus back. Both failed in the browser, and both have unit tests (see "Focus
  after a revision, or a control turned off").

### Changing an end's plane to another kind

A plane stops an end at a face, makes it flush with another end, or is one of its own (a point and a
normal), and each kind has its own keys. `setBar` merges a new plane into the saved one. So a change
to another kind left the keys of both, and the schema refused it. **This is older than connectors**:
the same four changes were refused on `main` (`1fd6794`) and on `1153ea2` (**measured** in the
review, with the CLI on copies of G47, and not run again here).

- **In the app.** The row and the pick share `planeBatch`. Both refused all four changes, with
  `ends/a/plane: Invalid input`: a face to an end, an end to a face, and one of its own to either.
  Nothing was saved, and a joined end stayed joined (**measured** on `97e9aef`, with only
  `Ends.test.ts` changed).
- **The fix.** The edit sets to `null` each key that only the saved plane has, and no other. That is
  safe because every edit of a plane is strict. Both routes now make all four changes and free a
  joined end in the same step. If the batch is refused, the end stays joined. An older page's change
  is still refused, with nothing changed. A change to the same kind, or where no plane was saved,
  sends the patch it did before (**measured** on the fix before its commit).
- **In two steps.** Choosing "by what joins it" first, and then the new plane, works in the row for
  all four changes, as it already did (**measured** on `97e9aef` with the new tests, and on the fix
  before its commit).
- **What this doesn't show.** The tests use the row's real **Pick in the view** button, but what the
  pick hits is given. None of this has been run in a browser.

### The hover after a revision

The view looked for what is under the pointer only when it moved or a left press ended. So
after a revision, a resting pointer kept its old hover, and the label looked up the old record's id
in the new model. Derive numbers chosen brackets before fitted ones, so that id can be another
bracket's. With two brackets on G52's mid-span post, saving `-x` swaps their ids (**measured** with
derive, in `words.test.ts`). On `main` (`1fd6794`), `setModel` doesn't pick again either, so for bars
and parts this is **older than connectors** (**read from code**).

Unless it says otherwise, what follows is **read from code**:

- **The fix.** After a revision, the view picks once more where the pointer rests. Bars, parts and
  connectors are handled alike. A frame makes one hover pick at most, and a revision one at most. If
  the pointer moves first, its own pick takes that one's place.
- **What is kept** is a place on the page, never what was there: where Select's pointer last moved
  over the view with no button down, or where a left press came up that was neither the grab's nor
  the gizmo's.
- **What clears it:**
  - the pointer leaving the view, or moving with a button down or while the grab is `busy`
  - a press that the grab or the gizmo takes
  - arming a tool
  - arming a pick of an end's plane (`clearHover`)
- **Why it can't go stale.** In Select, each move over the view replaces or clears it, except in a
  grab's or a gizmo's drag, whose press clears it. While a tool is armed, it stays clear. A box's
  drag keeps the pointer, so it can end off the view. So before a revision picks, it asks the page
  whether the view is still what is at that place (`elementFromPoint`), and clears the place if it
  isn't. That also covers a panel or dialog that has opened there.
- **What it waits for.** No button may be down, the grab can't be `busy`, and the camera must not
  have changed in that frame. That is stricter than `camera().moving`, which can turn false while
  the view still turns by up to 0.01 of a radian. Until then, or with nowhere to pick, nothing in the
  view hovers, so no label keeps an old record's id.
- **New connectors couldn't be hit before a frame was drawn.** Each revision makes new meshes, and
  three.js works out where they are as it draws. The pick comes before that. At first
  `ConnectorLayer.set` worked them out itself; its test failed first, as a connector that had just
  been set couldn't be hit (1 of 65, **measured** on `574053a`, with only the test added). The
  scene now does it for the model and the connectors alike (below), so the layer's own update and
  that test are gone.
- **New parts had the same gap,** which the browser spec found when it first ran.
  - **Why (read from code).** A part's mesh and its edges take their frame by hand, with
    `matrixAutoUpdate` off. three.js 0.187 works out such an object's world matrix again only
    when its `matrixWorldNeedsUpdate` is set or a frame forces it (`Object3D.updateWorldMatrix`),
    and setting the matrix doesn't set the flag. A bar's matrix updates itself, which sets it.
    `build` measures the model's box before any frame, and that asks each body for the update. So
    a new part was in the box, and in a revision's pick, at the scene's origin.
  - **What it did (measured).** A part moved back under a resting pointer didn't hover: the pick
    ran and found nothing, while a pick after a move of the pointer found the part. The first view
    left out a part 2,000 mm along: it looked at (300, −10, 250), and Fit then at (1010, 0, 250).
  - **The fix.** The part's mesh and edges set the flag with their frame, as the overlay's
    previews already do. Its test, of the first view, failed first.
  - **Older than connectors.** On `main` (`dd66346`), parts take their frame the same way
    (**read from code**).
  - **Every pick before the first frame.** Next, a revision's pick brought the world matrices of
    the model and the connectors up to date itself, once a revision (`66d0276`). That left a
    click, a right-click or a tool's pick made before the frame counting on `build`'s box
    measurement to bring the model's bodies up to date, and on the connector layer's own update
    (both **read from code**, by the review). Now `build` marks those world matrices as out of
    date, and the first pick of any kind, or the frame, brings them up to date once and clears the
    mark. The mark and the update are a small helper, `staleMatrices`
    (`src/viewer/stale-matrices.ts`), which `build`, `pickFor` and the frame call (**read from
    code**). That replaces the revision's own update and the connector layer's, which nothing else
    needs: the layer's meshes are beside the model, not in it, and only the scene casts a ray at
    them (**read from code**). The layer's unit test of its own update failed without it
    (**measured**) and was taken out. Its coverage is back one level up, in `connectors.test.ts`,
    with plain three objects arranged as the scene's are: a world turned Z up, and in it the
    model's group and the connectors' side by side. Right after a build, a pick made as `pickFor`
    makes one (the helper, then the ray) finds a part whose frame is set by hand, and a connector,
    before any frame, and again after the next build; and the helper works them out once a build.
    With the mark never set, both tests failed: the pick found neither, and nothing was worked out
    (**measured**). The first version of the first test failed earlier, at its check that a ray
    alone finds nothing: the part, not yet placed, was at the origin, where the connector was
    looked for. So the connectors were moved away from it. That `pickFor` calls the helper is
    **read from code**; no browser test clicks before the first frame.
- **Shader programs.** Picking and tinting make no material, so neither should link a program. No
  browser has checked that.
- **Limits.** After a tool, an end's pick, or a drag of the grab or the gizmo, nothing hovers until
  the pointer moves, as before. The camera moving, or something being hidden or shown, still doesn't
  pick again by itself. If a focused chip has the hover and a revision's pick finds something else,
  the view's hover replaces the chip's.
- **What this doesn't show.** No unit test can reach the real `setModel`, which needs WebGL. The
  tests in `tests/e2e/connectors.spec.ts` that do cover:
  - a connector, a bar and a part
  - a pointer that has left, an armed tool, a box dragged off the view and a part's arrow
  - waiting for the left button, the middle button, a Duplicate and the camera

  They don't cover an end handle's drag, an armed end pick, a panel or dialog over the pointer, a
  focused chip, or clicks made before the first frame. What a pick for each revision costs hasn't
  been timed.
- **The spec's two runs (measured).** The whole spec, without its `@timing` tests, has run twice.
  The first stopped at its tenth failure: of 97 tests, 53 ended (43 passed, 10 failed), and 44
  didn't run. The second ran those 44: 37 passed and 7 failed. The 17 failures, and what has been
  done about each (each fixed test was run once after its fix, **measured**):
  - **A part's hover after a revision:** the part's frame, above (`987f8c3`, `66d0276`). Passes.
  - **A revision that waits for a Duplicate:** Copy and Paste took no keys while the view's own
    element had the focus (`0de3475`; **measured** with a probe, then **read from code**). Passes.
    They take them there now, and, as before, with the focus on a button of the tool rail or the
    view's toggles, which are inside the viewport: a button isn't typing. The command bar's field,
    in the view's region but not the viewport, still keeps them (**read from code**). The unit
    test's first stand-in page put a toolbar button straight in the view's region and expected it
    refused; it now follows the page's real layout.
  - **Six tests of readable rows:** a status chip didn't wrap in a connector's line (`22b8d12`;
    **measured** with a probe). They pass.
  - **Two camera drags let go off the view** (`5a1d6a9`; see "A camera drag that ends off the
    view"). They pass.
  - **A placed bracket's solid edge, in both themes:** the test's samples missed the line's core
    (**measured** with a probe). The tests now read every quarter pixel square to the line, with a
    control 6 pixels off it that finds nothing, and they pass. A dashed edge's gaps are now also
    checked against what the dash settings give at the camera, a pixel of antialiasing at each end
    allowed, and both pass. The ring's test has only that check now, from a tilted view, on the
    parts of the ring clear of anything else drawn (see "The pin's ring, looked at along its
    axis").
  - **Where the gap check's limits came from.** The two pixels over a gap's length are this note's,
    written before any run; the two under mirror them. The runs so far left about a pixel of
    margin (**measured**), so on another renderer, CI's say, they may need watching. The rule that
    an undrawn run under a pixel long is part of its dash came after a probe saw such runs of 0.4
    to 0.6 pixels inside dashes (**measured**), whose cause wasn't found. It can't let a bad line
    pass: a real gap joined to its dashes makes a dash longer than the check allows, and a solid
    line has too few gaps for the count (**read from code**).
  - **Five tests of where the focus goes:** see "Focus after a revision, or a control turned off"
    below. They pass.

## Saved sides: known limits

- **A dropped entry takes its schema error with it, and nothing tests that.** An edit that would move
  an invalid entry onto one of the butt's ends drops it (**read from code**).
- **An extra error.** `told()` decides whether an error on the butt already explains an end with no
  face. It can let one extra error through (**read from code**, not tested).
- **With `qty` above 1, two saved sides can meet**, and each then gets an error. Each listed choice
  can be saved as its end's only side, but two may not work together.
- **A choice that meets another group's guess** would probably move or remove that guess
  (**inferred**).
- **Speed.** `checkField()` searches the units for each butt with saved sides. `told()` searches every
  diagnostic for each end with saved sides and no face to bear on. Neither has been timed (**read
  from code**).

**An error that only a copy has isn't reported** (a known limit; **read from code**, not run). The
template reports a saved side's errors, unless an error on the butt already explains them, and its
copies never do. A copy's surroundings can differ, so a saved side that works on the template may
fail only on a copy. Nothing then reports an error for that copy's saved side.

- **If the entry is wrong there,** it isn't used, and the rule chooses as if it weren't there. The
  bracket may stand on another side, and may be `placed` by `fit`, or it may be left out. If it's
  `placed` and has a drawing, it's in the GLB.
- **If it conflicts there,** that bracket isn't drawn and its record is `clash`. The copy doesn't
  report it. Another saved side it meets can still report its own error, unless that one is on a copy
  too.
- Connectors are for display only, so none of this changes a count, cut, order or any machining.

## A pin is never drawn as its box

- **The bug.** Derive placed a pin at its head's seat, but when the pin had no valid pin shape,
  `connectorDrawing` fell back to its `bbox_mm`. The display model and the GLB then had the box at
  the seat (**measured**, with new tests that failed first), and the 3D view would have drawn it
  (**read from code**). In the parts read for this, nothing says where the middle of the head's
  bearing face is in that box.
- **The fix** (`d662f23`). An item with a head (`dims.dk_mm` or `dims.dw_mm`) that isn't also a corner
  is now drawn only as a pin, or not at all. Its record keeps its pose, with `none` as its fidelity.
  An item that's both can still have its box, but it's `no-rule` and never has a pose. Items that
  aren't pins keep their boxes.
- **Frames.** A bracket's pose is its item frame (§3.2). A pin's starts at the middle of its head's
  bearing face, with z toward the butting bar, and isn't built from that frame. `f88a7d9` corrects
  the comments about this.
- **No committed item's drawing changed** (**measured**, with a separate script that compared the
  code before and after). There were no differences in the 184 connectors of 18 catalogs (3 built-in
  and 15 from fixtures, with 1,250 items in all). Every catalog loaded, and both controls were
  caught. **This compares each item's `connectorDrawing` result, not records, pixels or real
  projects.**
- **New tests** replace the survey's gap for box pins. They're under "a pin that has a box, but no
  shape of its own (bc, §2.5)": one for derive, in `src/core/derive/connectors.test.ts`, and one each
  for the display model and the GLB, in `src/export/glb-records.test.ts`. They use
  `test-bc:QC40-FAR-NOK`, with a box made up for the tests.
  - **The derive and GLB tests use only that box and a seat on the far face.** No test places a pin
    that has a box but no drawing at any other seat.
  - In `src/core/connector-shape.test.ts`, six rows now expect no drawing instead of the box.
- **Breaks** (**measured**), one at a time in `connectorDrawing`. Giving pins their boxes again failed
  9 tests: 6 shape, 1 derive and 2 GLB record tests. The other two ran only the 85 shape tests.
  Counting an item that's both as a pin failed 9, and taking the box from items that aren't pins
  failed 31.

## One message, changed on purpose

Derive refuses a stack on a butt whose named connector has a spacer of its own (gap X2). The error's
reason was that v1 places no connector, which stops being true. It now ends "nothing says whether its
spacer or the stack lies nearer the face" (`bff7c55`).

**This is the one existing derive message that was changed on purpose.** It's an exception to the
plan's rule that existing diagnostics don't change (plan §3.1). Compared with `c662f04`, only a case
that reaches this refusal can differ because of it.

The test is "refuses a stack with a connector's own spacer, once, and says why (X2)", in
`src/core/derive/connector-errors.test.ts`. It has two posts drawn from z = 0 to 520 and a stack bar
40 deep, and gives `test-bc:B38-SCREW` a made-up 5 mm spacer. It failed first on the words alone (1
of 92). The four cases were worked out by hand first:

| Case | Post starts at z | Cut | Other results (**measured**) | Measured by |
|---|---|---|---|---|
| The stack alone, with no spacer | 60 | 460 | no errors; both ends in `butts`; records `lifted` | the test and a separate script |
| The spacer alone | 25 | 495 | no errors; records `lifted` | the test checks z and the cut only, and the script checks all of it |
| Both, refused | 0 | 520 | one error; no `butts` entry for `c1`; records `unresolved` | the test |
| Both, with the refusal removed | 65 | 455 | no error; `c1` in `butts`; records `lifted` | the script; the test finds only the missing error |

- **The script** ran on uncommitted code based on `ee73eab`. With the refusal removed, the test stops
  at the missing error, so **that's the only check this break tests**.
- **Once.** `Diagnostics` drops exact repeats, so the test wouldn't notice if only the `stackSpacer`
  check were removed (**read from code**, not tested). It shows that there's one error, not which
  code keeps it to one.
- **Words.** As far as we know, only this test checks the new ones. The searches for others looked
  for only a few phrases.
- **Other items with a spacer.** `test-bc`'s `SPACER` and `test-geo`'s `PLT-8` have no mounts, so
  their records are `no-rule` (**read**, not measured).
- **Passed** on that commit's code, before it was committed (**measured**): connector-errors 92,
  x-gaps 22, golden-gen 243, connectors 61 and conventions 22.

## The overlap check: counts only

`goesInto` (`src/core/derive/convex.ts`) checks whether a member's body really goes into a bracket's
pad or box. These are **counts, not times** (**measured** on `eedc7f9`'s code):

- **The frame model's layout** has no calls. That's **this layout only**.
- **The beams model** has 24 overlaps that get past the box check. Each tests 1,452 axes and
  2,114,112 points, so **50,738,688 points** in all. Only the beams' parts are real. That anyone
  would build that layout is **inferred**, and no such project has been found.

## Pictures

[The catalog pictures note](catalog-pictures.md) (cp 15–19) describes how connectors are drawn there.
Two things are still open:

- **590 paths.** CN40-01's drawing, shown only when it has no photo, has 590 paths. On `main`
  (`1fd6794`), the largest drawing in the list has 361 (**measured**). It hasn't been timed.
- **1,801 unlined edges.** On `main`, 92 of the 112 `turned` figures have 1,801 edges with no line
  (**measured**). Nobody has checked whether any of them shows as a gap. This work didn't change
  those figures.

## What still isn't drawn

- **On a butt:** its through body, its connector plates, and the screws, nuts, washers, T-nuts and
  sleeves of its connectors' fastener sets. **Connectors on miters, splices, pivots and face
  connections** have no records. A face connection's fasteners and the project's own plates are
  drawn, as before.
- **Through bodies:** a search of `src/mesh`, `src/export` and `src/viewer/scene.ts`, without their
  tests, found no names such as "through body" (**read from code**). §4.5 says that this was checked
  on G28 earlier. That check wasn't run again.

## CT100 and CT38

All four CT100s are drawn as their boxes. No Forseti connector has a `shape`. CT38 wasn't in this
version.

*2026-12-04:* six CT38s now have their printed box, planes and holes, and are drawn as their
boxes: CT38-03, -06, -07, -08 and -09 from p. 33's table, and CT38-09-PP from the same table's
CT38-09 row, which its own shop page prints. CT38-10 and CT38-11 still have none. The start card's
default frame (600 × 400 × 800 of PF40-01 with CT38-06) now places 16 brackets, and a shelf adds 8
assumed ones (**measured**, `src/cli/ct38-frame.test.ts`). A box is also a part's body, so `lock
update` now says when a refresh moves machining ([`ct38-boxes.md`](ct38-boxes.md)). The counts in
the plan's §1.2 and in "Vendor data" above are as they were before.

*2026-12-04, later:* this supersedes "No Forseti connector has a `shape`" above. Sixteen brackets
are drawn as L shapes read off the vendor's drawings: CT38-03, -06, -07, -08, -09, -09-PP, -11-4
and -11-24 (with a solid chamfer in the inside corner), CT75-05, -06 and -07 and CTP01-01 are
`parametric`, their unprinted sizes measured on the catalogue's vector drawings, and the four
CT100s (with their struts, as the CT75s have) `estimated`, read off raster drawings. CT38-11's two packs, the CT75s and CTP01-01 got
their printed boxes first. CN30-01, CN30-01R, CN45-01 and CN50-01 are pins, like CN40-01. So 22
of Forseti's 100 connectors are drawn: 16 L shapes, PLU40-01's box (it has one mount, so it is
never placed) and 5 pins (**measured**, `src/server/picture-coverage.test.ts`). CT38-10 and
CTA20-01/-01P still have none ([`forseti-l-shapes.md`](forseti-l-shapes.md)).

## Separate findings

None of these is fixed here, unless it says so.

- **The pin's ring, looked at along its axis.** The ring's test first looked at it from the top,
  without perspective.
  - **What its check found (measured, one run).** The ring shows 9 gaps where its dash settings
    give 49 periods, and drawn runs up to 169 pixels long where a dash is 6.
  - **What was ruled out (measured).** Through the connector layer's own lines, in Node: the ring's
    dash distances run on around it with no new start, and no other line of the layer lies along it.
  - **What lies under it (measured).** The pin's solid edge where its neck meets its head is a
    circle of the same size, 3.79 mm lower. In that view, both are drawn on one circle of the
    screen, 77.19 pixels in radius, about one centre. So that edge shows where the ring's gaps are
    (**inferred**).
  - **A person sees it so too.** In that view the ring reads as solid. Whether something should
    change is a question for the designer review (see "Questions for the designer review").
  - **Tilting the view.** A little off the axis isn't enough: two circles of one radius, one above
    the other, cross on the screen at every tilt up to about 64° (**computed**). What parts them is
    the neck's opaque body, which hides the half of the lower circle away from the camera: from
    about 28°, the ring stands 9.5 pixels from what shows of it, and from the head's rims, at the
    test's zoom (**computed**). The test now looks from the least such tilt, dragged to from the
    top.
  - **What the tilted check found (measured, the same in two runs).** The ring's gaps are where the
    dash settings put them, but for one stretch by its side, drawn whole over about two gaps.
  - **Why (measured, with a probe).** There, the neck's side shows between the ring and its
    silhouette, where the side turns away from the camera. On its darker side, [58, 54, 82] in the
    dark theme against [99, 92, 137] for the faces around, it stands out from them about as much as
    a dash does, and the check read the gaps beside it as drawn. The silhouette passes 2 to 6 pixels
    from the ring there. The silhouettes touch the ring at its two sides at any tilt.
  - **The rule.** Where something else is drawn beside the ring, its gaps can't be told from what
    shows there. So the test leaves out the ring's points within 9.5 pixels of anything else drawn,
    the edges and the neck's two silhouettes alike, as projected, and checks each stretch that is
    left as a line of its own. At this tilt that leaves out 20.4 % of the ring, by its two sides.
    That share is **computed** from projected points, not read from pixels, so it follows from the
    tilt, the zoom, the 9.5 pixels and the neck's height alone.
  - **What the share should be.** The test first asked that the share be under a quarter, a bound
    set after the 20.4 % was seen; it has been replaced by the share worked out from the geometry,
    at the camera's own tilt t and pixels a millimetre. Without perspective, the ring is an ellipse
    of semi-axes R and R cos t, R being 3.9 mm in pixels, and each silhouette runs from one of its
    sides along the short axis. At each side, the points left out are those on the half the
    silhouette runs beside with R(1 − cos f) under 9.5, f the angle from that side, and those on
    the other half within 9.5 pixels of the silhouette's end. At the last run's 28.9° and 19.79
    pixels a millimetre that is 28.73° and 8.06° a side, 20.43 % of the ring, or 204.3 of its 1,000
    points (**computed**), against the 204 the projected points left out. The test allows one
    point for each of the two arcs, as an arc holds as many points as its length in points to
    within one, and nothing for perspective, which the view doesn't use (`look` turns it off, and
    the test checks it is still off).

- **Outlines past their declared box.** `catalog check` says nothing when a traced or exact outline
  differs from its declared box by up to 0.1 mm, and gives only a warning above that. Derive still
  puts faces and joints on the declared box (**read from code**). At 85° off square, PF30-02 goes
  0.0126 mm past the box that placement used before `6ed0d92` (**measured**). No joint has been shown
  to miss anything because of that.
- **`hole_faces` and missing bars.** If `hole_faces` names a bar that doesn't exist, Mirror can leave
  the joint out or refuse (**measured**, with the commit not recorded). Other edits that write the
  joint are refused, and no other cases have been tested.
  - If a joint's `hole_faces` or `ends` also names one, neither that field nor `connector_sides` can
    be cleared by itself. Clearing both in one `set` works, and so does deleting the joint
    (**measured** with the real host, without the app). Deleting it in the app hasn't been tested.
  - After each of the three edits that detach an end, its `hole_faces` entry stays. That was
    **measured** for the commands only, with the commit not recorded.
- **`alukit do` without a server** can save an unrelated edit to an invalid document and exit 0
  (**measured** for one Move only, with the commit not recorded). Nobody has checked whether an edit
  can make other invalid fields valid but wrong.
- **Reversing a bar whose section has bores** may be slow (**measured** on test sections, with the
  commit and load not recorded, and never profiled). **No Forseti section has been measured**, and
  nobody knows the cause.
- **Mirror's rolls.** With the other end down, Mirror accepts only the source bar's roll, and refuses
  +90°, +180° and +270°. With the same end down, it accepts all four (**measured**, with the commit
  not recorded).
- **Handed brackets.** A mirrored `across_mm` can name a place that the mirrored joint doesn't have,
  and derive then gives an error (**inferred**). In G54, the handed bracket stands at (80, −20, 40)
  and, at the joint mirrored across x = 300, at (520, 20, 40), not at (520, −20, 40).
- **A stray hole.** Placement needs every hole on its own mount's plane, but a shape needs only one.
  So an item with a stray hole can have a drawing and still be `no-rule` (**read from code**).
  `catalog check` hasn't been run on one.
- **Stale edits** (**read from code**; the list isn't complete).
  - Some strict edits use the store's newest revision instead of the one shown: the delete dialog,
    the corner inspector, the start card, draw and repeat, and the pivot form. Whether draw and
    repeat's own commands can be out of date wasn't checked. The pivot form builds and sends its edit
    at once.
  - Many that aren't strict can overwrite newer values: holes, `hole_faces`, offsets, points, rolls by
    quarter turns, settings, params, pattern fields, face joints, the box frame's default connector,
    and **Make it the default**.
- **`setBar`'s message about a plane.** A patch that leaves a plane with the keys of two kinds is
  refused with only `ends/a/plane: Invalid input`, which doesn't say what is wrong (**measured**,
  above). `setBar` is a merge patch, so anything that uses it directly has to set the old kind's keys
  to `null` itself.
- **A catalog update can change machining without saying so.**
  - **Measured** once during the build, with draft catalog data that isn't in this version, and not
    run again: after a test project's lock was refreshed with a draft box for one placed part, a
    quick connector's access hole moved from the post's `+y` face to `-y`. The cut list and the
    machining sheet showed the new face, and nothing warned that the hole had moved. The refresh used
    `pinLock`, which `lock update` also uses, but the command itself wasn't run.
  - **Read from code:** with no face named, derive picks the hole's face partly by what covers its
    mouth, and a placed part covers it only if it has a box. `alukit lock update` lists the changed
    fields and any cut lengths that move, but not changed machining.
  - **Read from code, not run:** a requirement's `at_holes` positions and a named face can come from
    the catalog too, so changing either could change machining.
- **`lock update` and totals** (**read from code**, not run; this is also on `main`). §4.13 says that
  the command shows how the totals move. It shows changed fields and cut lengths, but no totals.
  This hasn't been settled, and neither the code nor §4.13 was changed here. Deciding which is right
  is separate work.
- **A camera drag that ends off the view.**
  - **What it did (measured).** Both of its browser tests failed. In a probe, the press was on the
    canvas, which didn't hold the pointer, and the release went to the page's header. After that,
    nothing hovered and an armed tool showed no preview, until the next press and release on the
    view.
  - **Why (read from code).** A left press that starts a camera drag sets `down` in `scene.ts`, but
    the canvas held the pointer only for a box, the grab and the gizmo, and camera-controls 3.1.2
    never holds it. The view's own `pointerup` listener is only on its canvas, so a release anywhere
    else left `down` set. While it is set, the view makes no hover pick, for a move or for a
    revision, and doesn't send the armed tool its moves (`tool.move`).
  - **The fix.** The canvas holds the pointer for every left press that sets `down`, so the
    release comes to it wherever it happens (W3C Pointer Events, `setPointerCapture`), and it lets
    go there. If it loses the pointer any other way (`lostpointercapture`, `pointercancel`), it
    forgets the press, hides a box's rectangle and turns the camera back on. The controls still get
    the moves and the release, which come up to the document. The two tests, which had failed
    first, passed after it, with five other tests that drag the camera or a box, in one run
    (**measured**).
  - **Another failure in that run.** The box test in `select.spec.ts` failed: its box starts at
    (825, 63), and a probe found the press on the view's Joints toggle, not on the canvas
    (**measured**). So it doesn't depend on this fix. The view's toggles are a row along its top,
    to its right. On `main`'s build, at the same window size, the row runs from x 834 to 940 and the
    press is on the canvas; this branch's Connectors toggle makes it start at 798, with the Joints
    toggle over the press (**measured**). What a box takes is its rectangle, and whether it was
    drawn to the left (**read from code**), so the test now starts each box at a corner on its side
    that no control covers, and it passes.
  - **A release off the view.** As the canvas holds the pointer, a release let go off it comes to
    the view too, at a point that isn't on it. A press of 4 pixels or less let go just off the view
    was a click there: with Select, a pick at that point emptied the selection (**measured**: its
    browser test failed so). A pick there could also take a part drawn past the view's edge, or
    under a control (**read from code**). The view now clicks, and picks a hover, only when the
    canvas is what is at the release (`document.elementFromPoint`, as a revision's hover already
    asks). A box still takes its rectangle wherever it is let go. The pointer label's
    `trackPointer` forgets the pointer at such a release; its unit test failed first. A camera drag
    let go off the view, over the page, left nothing hovered even before this (**measured**, one
    run). Whether Chrome's `pointerleave` cleared it after the release, or the pick missed, wasn't
    found, so that has no test.
  - **A cancelled pointer during a drag of the gizmo or the grab.** These drags hold the pointer
    and turn the camera off too, from before this branch, but losing the pointer ended only the
    press that `down` records. After a `pointercancel` the drag stayed on, the camera stayed off,
    and each move with no button down still drove the drag (**read from code**, by the review). A
    release and a lost pointer now end them through one function (`endDrag`), and in both the
    camera is on again and the canvas lets go. Two browser tests send a `pointercancel`, as a mouse
    can't make the browser cancel: during a drag of a part's arrow, and of the Move tool. With the
    code before, each failed all four of its checks: the wheel didn't move the camera, no step
    came, and a move with no button down drove the drag on, to `by [390, 0, 0]` and
    `by [486, 0, 0]` (**measured**).
  - **A cancel aborts.** At first a lost pointer ended the drag as a release does, so what the
    bar read became a step. But a `pointercancel` means the browser took the pointer away (W3C
    Pointer Events 3, **read**), and a drag the person never finished shouldn't become an edit.
    So a lost pointer now aborts it, as Esc does during a drag: Esc reaches `Gestures.back`, which
    ends a held drag at once (`end`, **read from code**), and the abort reaches the same `end`
    through `Gestures.cancel`. The scene can't reach the gestures, so the grab has a `cancel()`,
    which each grab passes to `Gestures.cancel`, and a gizmo drag has a `cancel` phase, on which
    Move's arrow and Rotate's rings call it. The two tests now count the steps the page sends
    (requests to `/api/commands` that aren't a preview's dry run), and check that none is sent,
    that the project is as it was and that the camera works. A step's request leaves in the same
    task as the cancel (`sendCommands` calls `fetch` before it first waits, **read from code**), so
    the count is read with no waiting. Against the build that committed, each sent one step at the
    cancel and failed there (**measured**). Their checks of the revision and the project passed
    even then, as the step hadn't landed when they read (**inferred**), so only the count tells the
    two apart. A first count that took dry runs for steps read 2 and 5, and was corrected.
  - **A gizmo taken away during its drag.** `setGizmo` with no parts forgot a gizmo drag without
    turning the camera on or letting go of the pointer, and the release after it found no drag to
    end, so the camera stayed off until another drag ended (**read from code**, older than this
    branch). A browser test chooses Move (D) during a drag of a part's arrow in Select, which takes
    the arrow away, and lets go: against the build before this fix the wheel then didn't move the
    camera, whose distance from its target stayed 1720.98 (**measured**). Now `setGizmo` aborts
    the drag through the same ending (`endDrag`) as a lost pointer. As that comes with no event,
    the drag keeps its pointer's id and where it was last. The axes are set first, so a gizmo its
    users set again as they hear `cancel` stays. The arrow's and the rings' users ignore that
    `cancel` once the tool has changed, and `Gestures.cancel` does nothing with no gesture on, so
    it can't end another tool's gesture (**read from code**).
  - **On `main` (`dd66346`)** the press is recorded the same way, and the pointer is held as this
    branch held it before the fix: for a box, the grab and the gizmo only, not for a camera drag.
    The hover and `tool.move` also wait until `down` is cleared (**read from code**). So `main`
    likely has the same problem (**inferred**).
- **Follow-up: deterministic after-paint flushing in the rows' tests.** In
  `src/ui/inspector/ConnectorRows.test.ts`, three checks of the focus after a refusal wait with
  `vi.waitFor`, which passes at the first look that finds the focus where it should be. An effect
  still on Preact's after-paint timer then could move it on, and neither the wait nor an empty
  `act()` would see it (**read from code**, Preact 11.2.0): `act()` runs only the effects that are
  scheduled while it runs (`preact/test-utils/src/index.js`, lines 56–94), and the hooks put their
  queue on the after-paint timer, 35 ms (`RAF_TIMEOUT`), only when the queue was empty or the
  scheduler has changed (`preact/hooks/src/index.js`, lines 508–511). With a made-up later effect
  that moved the focus away, one of the three tests still passed, and the others failed only at
  other checks (**measured**, once). A fix would collect those callbacks through
  `options.requestAnimationFrame` and run them before looking again. That changes the timing of
  every test in the block, so it is left for now.

### Left from the designer review

Not fixed here: each is a follow-up, or a question for the owner. The measurements are the
review's, on `9c02e38`'s build, with its labels. Two entries that were here, edges over bars of
their own lightness and a second cue for "assumed", are done: see "Edges over any finish, and a
second cue for 'assumed'" below, which keeps what the review found.

- **The inspector at large text (fixed: a container query puts the value under its label; see
  `docs/ux/narrow-layout-decisions.md`).** With the text tokens doubled, the value column is about 70 px
  and words break mid-word ("assu/med", "(worl/d", "sourc/ed"); at 200 % zoom the properties
  panel's right edge is at 737 px in a 640 px window, so the inspector is cut off (**measured**).
  The review would put the value under its label when the column is narrow. That changes the
  whole inspector's layout; the list itself now grows with the text (fixed above). With the list
  in the inspector's text, the designer's re-check measured it at 88 px wide when doubled, where
  431 px of words get 66 px of room: the closed list shows only "Guess" and no side at all, where
  it showed about 10 characters before (**measured** by the designer). The list isn't the fix;
  the value column is. At normal size too, a guessed place's closed list probably shows only
  "Guessed by AluKit: 20 mm t…", so the direction is cut; the Side line above it says it in full
  (the second re-check, **inferred** by the designer from text widths).
- **The item palette under deuteranopia.** Under the browser's simulation, the legend's swatches
  for Q80 and B50 differ by 8 RGB units (dark) and 3 (light), and Q40 and B38 by 22 and 13
  (**measured**). The palette is the existing one, but connectors now take slots in it.
- **The phone (fixed: under 800 px the columns stack and nothing is past the window; see
  `docs/ux/narrow-layout-decisions.md`).** At 390 × 844 the page is 501 px wide, so the view and the inspector need
  sideways scrolling, and touch has no hover (**measured**). A tap on the bracket selected `c1`,
  the side's list chose −x, and a tap on the Connectors toggle turned it off (**measured**). The
  inspector's value column starts at x 631.8, past the window's edge, both at a phone's 390 px
  and at 200 % zoom's 640 px; at 200 % only 8 px of a connector's line and its side's list show,
  so neither can be read there (the second re-check, **measured** by the designer; the browser
  tests' click at 200 % measured the list at x 631.8 too).
- **Placing is slower than the plan's limits.** `connectors-cost.test.ts` first ran in the merge
  gate on 2026-12-02. Measured in pairs, alone on a quiet machine, placing the bracket lattice
  took a median of 0.797 of the plain lattice's derive (pairs 0.855, 0.783, 0.691, 0.828, 0.761,
  0.812; the plan's limit 0.5), the dense case 2.108 times the bracket lattice's placing (2.134,
  2.034, 1.932, 2.194, 2.081, 2.257) and the chain 2.331 times (2.319, 2.344, 1.708, 2.770,
  2.182, 2.414; the plan's limit 2) (**measured**). The owner raised the test's limits to 1.0 and
  3 that day, to ship; making placing faster, to meet 0.5 and 2, is the follow-up, whose cause is
  found first. Not yet known: whether alternating two models in the pairs makes each run colder
  than one after the other (the gate's back-to-back run gave 0.544 for the first, under load), so
  compare the two ways on an idle machine first (**inferred**).
  - *2026-12-04, alternating:* it doesn't inflate the ratio. In one run of both ways, six rounds
    each, the bracket lattice's placing over the plain derive was 0.678 alternated and 0.785 back
    to back; the dense case 2.150 and 2.192; the chain 2.277 and 2.373 (**measured**).
  - *2026-12-04, the cause and a first fix:* a CPU profile of the four models showed no single
    hot spot. The time went on making small arrays and objects, and on collecting them: a box
    prism's corners (three boxes for every place), the overlap test's directions, the index's
    sets of cells, a WeakMap that held each body's directions (adding to it took as long as
    working them out), and copies of each place. These now work in plain numbers, with every
    sum in the order the vector helpers make it. A box's corners are only made once something
    needs them, and a body keeps its own directions. Every derive output is byte for byte what
    it was, for all 13 cost models and the goldens (**measured**). Measured as the test does,
    five times over, with no other test or job running: 0.380 (0.341 to 0.432), dense 1.679
    (1.636 to 1.836), chain 1.885 (1.778 to 1.991) (**measured**). The limits stay 1.0 and 3:
    2 isn't met with margin. Each of the crowded cases has two places for each bracket, and the
    bracket lattice one, so as each place gets faster their ratios come nearer 2. What only they
    do is what's left to cut: the overlap tests of the pads that meet (the chain's largest extra
    cost), and the rule's rounds (**inferred** from the profiles).
- **Handles while a pick is armed** (the note's question). Not tested. The review's opinion: hide
  or turn off the handles while a pick is armed, and bring them back on Esc.
- **Deleting a post and its saved sides** (the note's question). The review says yes, clear them,
  as otherwise the joint is stuck in the Missing bars state, and the step's words should say that
  it clears the side too. The first part is what the code does already: the app's Delete sends
  `removeEntity` with `cascade` (`src/ui/inspector/remove.ts`), which drops a `connector_sides`
  entry with its bar's end (`src/core/commands/structure.ts`; plan §2.6), so the Missing bars row
  is for keys that name a bar the document doesn't have, as a hand or CLI edit leaves them (both
  **read from code**; not run in a browser by this note). Whether the delete dialog's words say
  that a side goes, and not only that the joint changes, wasn't checked. *For the owner:* should
  they?
- **The pin's ring along its axis.** From the Top view the ring reads as an almost solid circle;
  tilted, it reads well (**measured**; see "The pin's ring, looked at along its axis" above). A
  dash already means "side assumed" on brackets, so the review would mark the unsourced neck
  differently, such as a short, fading, translucent continuation of the neck. *For the owner.*
- **The estimated hatch** is louder than a sourced shape (**measured**, by eye). *For the owner:*
  quieten it?

### A default connector's spacer

This is **read from code, not measured**. When a butt names no connector, `ends.ts` uses no spacer,
but `hardware.ts` uses the project's default connector and its spacer. That has three effects. The
first is new here, and the other two are also on `main`:

1. The joint counts as `lifted` because of a spacer that the cut ignores. So a bracket that isn't
   drawn can say that a spacer lies between the bars.
2. `jointPoint()` moves by that spacer, through `lift()`.
3. The check that refuses a stack with a connector's own spacer misses it, and `lift()` adds it.

In the committed catalogs, only test ones have an item with `spacer_mm`, but a project can use its
own catalog. **The likely rule (inferred)** is that a default connector's spacer counts like a named
one's: §4.5 says that `defaults.butt` supplies the connector, and both `hardware.ts` and
`overhangLimit` (`seats.ts`) use it. A fix can change cut lengths, so it's separate work, and it must
settle the rule.

### The plan's five findings

Plan §3.3 describes these in full:

1. **A quick connector's head is seated on an angled joint** (**measured**; G55's 45° brace above
   shows it too). The cause is **read from code**. A screw's head under the lips probably has the same
   problem (**inferred**, not run).
2. **`reverseBar` can move machining** (**measured** on G46's case with two pins; the cause is **read
   from code**). Its effect on other projects hasn't been measured. This is a separate finding from
   the slow reversal above.
3. **A connector that can't fit is counted, with no diagnostic** about that (**measured** on the
   plan's worked project). The inspector now gives the reason. Making it a check is the owner's
   decision (plan §10).
4. **CT100-286's hole** is 6 on p. 34 and 7 in the shop, and it stays 6 for now (**read** in the
   catalog data's own note, `catalogs/forseti/families/connectors.json`).
5. **A connector item's `mesh` isn't read** (**read from code**).

## Timings and the final comparison

**Not done yet.** Plan §6 and §7.4 give the limits, except the frame's and the beams' Move limit,
which is in `connector-move-cost.test.ts`. This still has to be checked, with the timings on an idle
machine:

- **Placement, derive, JSON and Move:**
  - every budget in plan §6
  - the plain and bracket lattices, the dense, chain and clashing cases, the frame and the beams
  - Move on the bracket lattice, at the server, with derive, JSON and network time measured
    separately, and Move on the frame and the beams
  - the two cost tests, `connectors-cost.test.ts` and `connector-move-cost.test.ts`, and the models
    they use (`connector-models.test.ts`)
- **The performance numbers in §8:** the design gives no new ones, because nothing has been timed.
- **The overlap check:** whether it needs to be made faster.
- **The app:** live updates, hovering (also the pick for each revision) and selecting, and the
  pointer labels on the 1,008-bar model, with the section plane off and on. Also the lattice's frame
  target and real triangle count.
- **Other times:** `checkField()` and `told()`, and CN40-01's 590 paths.
- **Reversing bars with bores,** including Forseti's, compared with `c662f04`.
- **The final comparison with `c662f04`** (plan §7.3), on the final code:
  - every fixture project, variant and golden case, with every output and every existing `derive` key
  - the plan's seven records, and every GLB matching exactly what plan §3.2 predicts, G47's, G49's
    and G50's included. In the base fixtures, only those three GLBs may change
  - the message above, as the only change to an existing diagnostic
- **Built files:** their sizes, and that the app's main code gains neither three.js nor derive.
  Since the merge of `main`'s startup fix, a build with a JavaScript file over 500,000 bytes fails,
  and the page's startup code may reach no Zod and no field of the inspector
  ([`../ux/integration-decisions.md`](../ux/integration-decisions.md) 28–33). The builds of the
  merge, and of the branch after `clearSides` moved out of the corner batches so that they load
  with the corner inspector again, are recorded there, in 33: the entry chunk is now 463,805
  bytes, 36,195 under the limit, and at most about half of what connectors add to it is needed
  by the first draw. Nothing was split. This item is about the final code.
- **The gate and CI:** the whole gate, in the order that plan §8, step 3, sets, including the full
  unit suite (with `pictures-importer.test.ts`) and the end-to-end tests. Then CI, with the same
  bytes on macOS and Linux.
- **`press.test.ts`:** one of its tests timed out once on the change for the hover after a revision.
  A comparison in the review ruled out that change's new line in `ConnectorLayer.set`, but didn't
  find the cause. The same test also timed out without the change (all **measured**). The whole file
  must pass on the final commit.
- **The GLB** in a standard viewer.

## Edges over any finish, and a second cue for "assumed" (2026-12-03)

Two entries of "Left from the designer review" were rendering changes, and are done here as two
design calls, **bc 14** and **bc 15** (design calls 180 and 181). Each has unit tests that failed
first: before the code, the two unit files (`src/viewer/theme.test.ts`, `connectors.test.ts`) ran
40 failed and 70 passed (**measured**).

### bc 14: a casing under every connector edge

**What the review found** (on `9c02e38`'s build). An edge's ink is chosen against its body and the
background (`connectorInk`), not the bars it runs along. Against the bars' finishes it stood
(**calculated** from the tokens; lighting changes the shades drawn):

| Edge ink | Bar | Contrast |
|---|---|---|
| dark theme, dashed, `#FFECF9` | anodised `#C4CBD2` | 1.45:1 |
| dark theme, solid, `#F4F1FF` | anodised `#C4CBD2` | 1.47:1 |
| light theme, dashed, `#4A0F45` | black `#2E333A` | 1.14:1 |
| light theme, solid, `#1D1838` | black `#2E333A` | 1.33:1 |

Light edges faded over anodised bars in the dark theme, and dark ones vanished over black bars in
the light theme (**measured**, by eye in screenshots); its pixel samples missed the edges, so there
were no pixel numbers. For "Hovered edges below 3:1" the review proposed the same casing for light
ink.

**Why a casing.** An ink chosen against the bars too can't fix it: one edge runs over several finishes and the
background, and no one colour stands 3:1 off both a light finish and a dark one. In the dark theme,
a colour 3:1 off both anodised (luminance 0.585) and black (0.077) would need a luminance below
−0.001 or above 1.84 (**worked out**).

**What.** Each edge lies on a **casing**, the cartographer's way to keep a line readable over any
ground: a line under it in the opposite ink, 1 CSS px (`CASING_PX`) wider on each side. Its ink is
`casingInk`: of the edge's own theme ink and `edge.otherInk`, the one further from the edge's ink, so
a light edge has a dark casing and a dark edge a light one. It is dashed under a dashed edge, in step
with it, solid under a solid one, and it fades and hides with its edge. It is drawn after the bodies
and before the edges (render order 1, the edges 2), tested against depth so a bar in front hides it,
and writes none, so it never hides what lies at its edge's own depth.

Over each finish, the edge or its casing stands 3:1 off the bar, and the edge always stands 3:1 off
its casing (**calculated** from the tokens; lighting changes the shades drawn; `theme.test.ts`):

| Theme, edge | Casing | Edge on casing | Anodised: edge, casing | Black: edge, casing | Steel: edge, casing |
|---|---|---|---|---|---|
| dark, solid `#F4F1FF` | `#15101F` | 16.76 | 1.47, **11.39** | **7.32**, 2.29 | 2.35, **7.14** |
| dark, dashed `#FFECF9` | `#15101F` | 16.54 | 1.45, **11.39** | **7.22**, 2.29 | 2.32, **7.14** |
| dark, solid in the other ink `#15101F` | `#F4F1FF` | 16.76 | **11.39**, 1.47 | 2.29, **7.32** | **7.14**, 2.35 |
| dark, dashed in the other ink `#15101F` | `#FFECF9` | 16.54 | **11.39**, 1.45 | 2.29, **7.22** | **7.14**, 2.32 |
| light, solid `#1D1838` | `#FFFFFF` | 16.94 | **7.44**, 2.28 | 1.33, **12.72** | **3.73**, **4.54** |
| light, dashed `#4A0F45` | `#FFFFFF` | 14.53 | **6.38**, 2.28 | 1.14, **12.72** | **3.20**, **4.54** |
| light, solid in the other ink `#FFFFFF` | `#1D1838` | 16.94 | 2.28, **7.44** | **12.72**, 1.33 | **4.54**, **3.73** |
| light, dashed in the other ink `#FFFFFF` | `#4A0F45` | 14.53 | 2.28, **6.38** | **12.72**, 1.14 | **4.54**, **3.20** |

The review's four rows now each have a casing that stands 11.39:1 (dark, anodised) or 12.72:1
(light, black) off the bars.

**How, and what was ruled out** (three 0.187, **read from its source**):

- WebGL draws a `LineBasicMaterial` line one pixel wide whatever its `linewidth`, so a wider line
  needs triangles. three's own is `LineSegments2` with `LineMaterial` (`examples/jsm/lines`): one
  screen-space quad per segment, instanced. Its width is in the units of its `resolution`, which
  `LineSegments2.onBeforeRender` sets from `renderer.getViewport`, in CSS pixels (the renderer keeps
  its viewport unscaled and multiplies by the pixel ratio only when it hands it to WebGL). So the
  casing's width is `1 / devicePixelRatio + 2` CSS pixels: the edge's one device pixel and one CSS
  pixel each side.
- **One program for both kinds.** `LineMaterial` dashes by a define (`USE_DASH`), so a solid casing
  and a dashed one would be two programs. Both are one object with the dashed program instead: a
  segment under a solid edge has 0 at both its ends, which stays in the first dash all along
  (`mod(0, on + off) = 0`, never more than `on`). So the casing adds **one program**, linked at
  startup by its own hidden object ("casing primer", the others' rule), one material and one draw
  call; a revision, a state or a theme links nothing (the unit test's program keys, and the
  browser's link counts). The unit tests' counts move with it: 7 programs primed, not 6, 6 primers,
  not 5, and 6 materials, not 5.
- **An alpha per segment.** `LineMaterial` writes `opacity` alone as its alpha, with no vertex alpha
  (its fragment shader's last line), and hiding and ghosting fade an edge by its vertex alpha. So the
  casing's material adds an instanced `instanceAlpha` (`onBeforeCompile`), and `paint` writes it as it
  writes the edges'. Each shader change looks for its line once, and throws if three's code no longer
  has it.
- **Ruled out:** a second pass of the 1 px edges offset by a pixel each way (four or eight draws, each
  with its own uniform, and still a program of its own); and wide lines for the edges themselves,
  which would rewrite every edge buffer, the x-ray's copy of them and the tests that read them, and
  whose solid edges would no longer share the bars' outline program.
- **Cost.** Per segment, 12 floats (both ends, both distances, colour and alpha): on the bracket
  lattice, 1,344 boxes of 12 edges, 16,128 segments and 774,144 bytes, besides the edges' own 14
  floats a segment (**worked out**). It is built in the same pass as the edges. three's wide-line
  modules load with the viewer: the build's entry chunk is 473,341 bytes, 26,659 under the 500,000
  limit (**measured**, `pnpm build`; it was 463,805 at the merge, "Startup size" in the design).

**Limits.**

- **A selected connector over steel, in the dark theme.** Its ink is `edge.selected`, `#8A4A00`, and
  its casing the light ink: over steel `#9AA1A8` they stand 2.63:1 and 2.35:1 (**calculated**). No
  casing can: a light one would have to be lighter than white to stand 3:1 off steel (white stands
  2.61:1), and a dark one would stand under 3:1 off the brown (**worked out**). The selection's amber
  x-ray still draws its edges. The ink is the designer's; left as a limit.
- **Lighting.** The table is from the tokens. Lit faces are lighter and undersides darker; the
  casings are the theme's extremes, so the margins are wide, but no pixel was measured against a
  bar. The browser tests of an edge's contrast against its face and the background still pass with
  the casing under it (below).

### bc 15: an assumed body is faint

**What the review found.** A placed box and an assumed box differed only by a 1 px edge, solid or
dashed. Both bodies were translucent, 1.49:1 (dark) and 1.60:1 (light) against the background, so the
edges carried it all, and the four Forseti brackets that are drawn are all boxes (**measured** by the
review). It asked the owner for a second cue that isn't colour, such as a lower fill or a small mark
at the heel. This change adds one.

**Why.** At fit zoom a dash shrinks: the dash scale keeps a dash under 8 mm, so at 0.4 px a
millimetre a dash is 2 px and its gap 1.2 px, and the dashes run together (**worked out** from
`dashScale`).

**What.** Every assumed body is **faint**: `ASSUMED_FILL`, 0.4, of a translucent body's opacity, so
0.14 where a box is 0.35. Context and a known shape too, where they are assumed: assumed comes first.
The edge's ink is chosen against the faint body as it is drawn (`connectorInk` takes its opacity).
`DrawnConnector.fill` says `faint`.

**Why a fainter fill, and not a mark at the heel.** The fill is the whole body, so it reads at any
size, where a 1 px dash doesn't. It needs no geometry and no program: the faint body takes the
translucent one's material, and the surface's shader multiplies its alpha by an instance's
`bodyFill`, so the lattice costs one float a connector more. A mark at the heel would be a glyph of
its own, with a contrast ring and a depth rule, one more object for every assumed connector, and its
own program and primer; and it would sit by the joint's marker (**inferred**: a bracket's heel is at
its joint).

**How faint.** 0.4 puts it about halfway, in contrast, between no fill and a box's, so it still shows
and shows as less than a box (**calculated**, both faces counted; `theme.test.ts` holds each step at
1.15:1 or more):

| Theme, background stop | Faint body on the background | Box on the faint body |
|---|---|---|
| dark, `#2B3038` | 1.20 | 1.27 |
| dark, `#1C2026` | 1.24 | 1.36 |
| light, `#EEF1F4` | 1.24 | 1.32 |
| light, `#D3D9DF` | 1.18 | 1.24 |

**Limits.** No body here reaches 3:1, as the review found of the translucent ones (1.49:1 and
1.60:1): the fill is a second cue beside the dashes, and the edges still carry where a connector is.
A hovered or selected assumed body's tint is fainter too (**inferred**: the tint is the body's
colour).

### How the two were checked

- **Unit tests, failing first** (above): the casing's ink against each finish and against its edge,
  the review's four rows, the faint fill's two steps, and in the layer: the casing's segments, ends,
  distances, inks, alphas, width at pixel ratios 1 to 3, order and picking, and each fill. The
  program keys' stand-in now keeps one `WebGLPrograms` for every call, as a renderer does: a shader
  material's key holds the ids its cache gives its code in the order it first meets each, so a fresh
  one for each call gave the casing two keys (**measured**: the primed test failed so, and passes
  with one).
- **One browser run** of the spec's 30 tests this touches, none tagged `@timing`: the four edge
  contrast tests (solid and dashed, both themes), the ten tests whose expected assumed bracket is
  now `faint`, and the 16 shader-link tests, with the new "without the casing
  primer" in both plane states. All 30 passed in 2.9 minutes (**measured**).
- **The pin's dashed ring, after the combined gate** (2026-12-04). "a pin's known neck ends closed,
  in a dashed ring" failed in the gate of this branch merged with others, and on this branch alone,
  with the same numbers, where `main` passed it: four gaps of its second stretch read 5.7–6.3 px
  where 3.6–3.7 were due, and one 1.4 (**measured**). The cause, from the sampler's own pixels: the
  core is one device pixel wide, and where it lies across two pixels each holds it at half
  coverage, which the multisampling mixes with the casing under it, not with the surfaces as
  before. On the pin's dark head that mix, `#7f7b8a` (half `#e8e5f3`, half `#161120`, **worked
  out**), stood 41.8 off the neck's face where the whole core stood 218.4, under the sampler's third
  (72.8), so whole dashes read as gaps (**measured**). The rendering is right: a cased line's core
  blends with its casing, and there it stands about 3.7:1 off the casing beside it (**calculated**
  from those pixels). So the sampler (`dashesOf`) now also counts a point as drawn where its strip
  shows the casing: a pixel beyond both surfaces on the casing ink's side, by a third of how far
  beyond them the ink is, the share it already takes of the core. A blend of the two surfaces is
  never beyond both, so a gap can't pass for a dash. Replayed on the pixels of that run and of the
  two dashed edge tests, every gap is within its ±2 px with at least 0.6 px to spare, where the
  core alone left 0.8 in those two and -0.58 in the ring's second stretch (**measured**, offline). Neither the tolerance nor the counts
  changed.
- **By eye**, two screenshots taken by a separate script (G52 with a second post mid-span, so a
  placed and an assumed box side by side, framed on both; each bar's `finish` set by hand, which only
  its tone reads, as the test catalog's profile offers none): dark theme over anodised bars, and light
  theme over black bars. Each edge shows its casing over the bars, and the dashed one's casing is
  dashed in step (**measured**, by eye; not in the repository).

## Hovered edges below 3:1: a known limit

**Not fixed. Both edges are WCAG 1.4.11 gaps to check.** With **Colour by item** on, a connector's
own colour is its item's, and hovering mixes the hover colour into it (**read from code**,
`scene.ts`). In the dark theme, a connector hovered on a translucent body in the item colour
0xd8cf72 (0xead084 once hovered) has edges that stand off it by:

| Edge | `connectorInk`'s count, which rounds each blend to a colour (**read from code and calculated**) | Unrounded blends (**calculated**) |
|---|---|---|
| Dashed | 2.9601:1 | 2.9466:1 |
| Solid | 3.0006:1 | 2.9869:1 |

- **Neither is a measurement of pixels.** Which count the screen shows is for the browser check of
  an edge's contrast along its whole length (under "The look", below), which still waits for real
  pixels. Either way the dashed edge is under 3:1, and the solid one is at the line.
- **Each takes the best ink the app has:** its own. The other ink, `edge.otherInk`, stands 2.8726:1
  off this body (`connectorInk`'s count, **calculated**). So no ink of today's lifts the dashed edge
  to 3:1, and a fix would change a colour or the hover's mix, which is the designer's call.
- **The only case:** by `connectorInk`'s count, this dashed edge is the only one under 3:1 of the 48
  hovered dark-theme states that `theme.test.ts` walks: the connector's own colour, context, no
  swatch and the nine item colours, opaque and translucent, solid and dashed. The same 48 in the
  light theme have none (both **calculated**). The test checks that each takes the first ink that
  reaches 3:1, or else the best, not that it reaches 3:1. Not counted: a pulse, which mixes in more
  of the hover colour for a moment (**read from code**).
- **Since 2026-12-03** ("Edges over any finish, and a second cue for 'assumed'", above). A dashed
  edge is an assumed connector's, whose body is faint now (bc 15). On that faint body in 0xead084,
  `connectorInk` keeps the dashed edge's own ink, which stands 6.2086:1 off it by its count, so the
  dashed case above is of the translucent body it had (**calculated**). The solid case is unchanged,
  at the line. Every edge now also lies on its casing, which stands 16.54:1 (dashed) and 16.76:1
  (solid) off these inks (bc 14).

## Browser, accessibility and designer review

**The designer review is done; most of this list isn't.** The browser spec,
`tests/e2e/connectors.spec.ts`, has run (see "The spec's two runs" under "The hover after a
revision"). On 2026-12-02 the designer review drove the built app at `9c02e38` in headless
Chromium on SwiftShader, through Playwright's mouse, keyboard and touch input: both themes at
1280 × 800, a phone at 390 × 844, the keyboard alone, the text tokens doubled and 200 % zoom,
simulated colour vision, steel, anodised and black bars, the 1,008-bar lattice, and every status
and fidelity. It had no real GPU, no high-density screen, no other browser and no screen reader,
and it ran none of the project's suites. What it found is under "The designer review's results"
below, what was fixed under "The designer review: what was fixed", and what is left under
"Separate findings". Still to check, beyond what the review covered:

- **The spec:** run all of it, with no limit loosened, and check its time on CI. It leaves out
  exploding, editing a saved side through a pattern, variants that leave out a post, other cascades,
  copies, context joints, and how long derive and JSON each take.
  - **Corrected or added after a review:** selecting a joint whose group in the outline is closed;
    the link tests' states, waits and totals; Draw's snap and start; a new page for each pass with
    connectors shown, hidden or absent; the marker's point; and the section plane's pixels. The
    section plane's test must also be seen to fail without `connectors.setClipping(planes)` in
    `scene.ts`.
  - **Two tests measure time,** so they wait for the timings above. They're tagged `@timing`, so that
    a run can leave them out.
- **The 11 other specs that use `selectByIds`:** `connections-edit`, `copy`, `edit`, `editing`,
  `menu`, `move`, `pattern-edit`, `recheck-fixes`, `review-fixes`, `select` and `transform`. It now
  opens closed groups under Joints, and if the row still doesn't come, it soon fails. It doesn't open
  the Nodes group, which starts closed too (**read from code**). The lattice test in `move.spec.ts`
  also measures time, so it waits for the timings too.
- **The look,** in both themes:
  - every status and fidelity, the real contrast of edges and text, fog, thin lines and the
    outlines' thickness
  - an edge's contrast along its whole length. The tests check only the best of 60 points (**read
    from code**), so they can miss a weak stretch. A stricter check is proposed, with WCAG 1.4.11's
    3:1. On a solid edge, which has no gaps, every point must reach it. On a dashed one, no stretch
    below it may be longer than a drawn gap plus a pixel at each end, for antialiasing. That waits
    until someone has seen real pixels, and no limit may be chosen just because the result passes it.
    It also decides where the hovered edges in "Hovered edges below 3:1" stand against 3:1. The
    gaps' half is in the spec now, with gaps found by what is drawn rather than by 3:1: each is
    within a gap as the dash settings give it at the camera, a pixel at each end either way (see "A
    placed bracket's solid edge"). Each point against 3:1 is still to do.
  - a pin's ring beside its closed end, the hatching, **Colour by item**, and the new icon and
    button
  - a connector behind the x-ray, cut by the section plane or inside its post
- **Pixels, clicks and focus:**
  - picking with every tool, with connectors shown, hidden and absent, joint markers first, and
    context connectors
  - right-clicks, the cursor, Esc, and the tint and end handles while a pick is armed
  - the hover after a revision, with the pointer at rest: the spec's cases, and also after an end
    handle's drag, with an end pick armed, with a panel or dialog open over the pointer, and with a
    chip focused. Also clicks and right-clicks made before the revision's first frame
  - hovering and Connect's preview after a camera drag that ends off the view (see "Separate
    findings"). Each has a test
  - where the focus goes after each edit, refusal and clear
- **Focus after a revision, or a control turned off.** All five browser tests of these cases failed
  in the spec's second run (**measured**).
  - **The cases.** An end's group, or the line "No sides are saved now.", that a revision takes away
    with the focus on it (one test presses Ctrl+Z on the line, the other takes away a missing bar's
    group). A Clear that another request turns off until it is answered (Ctrl+Z on it). The
    extension's two limits, under "An end's edits on an older page".
  - **What a probe found (measured).** The group and the line each lost the focus to nothing as the
    revision took them away, and nothing gave it back. Chrome took the focus from the Clear after the
    rows had been drawn, and nothing gave it back once it was on. The extension's field took the
    focus after a click on an empty part of the page, and tried once, while still off, when the
    project was read-only.
  - **Why (read from code).** The rows gave the focus back only from a drop-down list or a button,
    and only when it was gone by the time their drawing was done; Chrome tells a control turned off
    later, and an element taken away while it is still on the page.
  - **The fix.** One hook, `useFocusBack` (`src/ui/inspector/focus-back.ts`), for the rows and
    `CommitInput`. It keeps what lost the focus: a control that is off at a focusout to nothing, or
    what had the focus as the component drew and doesn't once that is done (gone or moved). A press,
    a key or any focus forgets it, and a focusout in a press isn't kept. It gives the focus back only
    from nothing, once that is on again: the same control, or what took its place, or else the end's
    connectors, never another side's control; it tries after each drawing and as soon as the loss is
    kept. An edit made in the rows still has its own rule, which the hook waits for. `CommitInput`
    gives the focus back only after `back`, so a commit that goes through, and a refused value that
    stays as typed, leave the focus where the browser left it, as before.
  - **A key forgets it too.** At first only a press or a focus did. A loss waits with no time limit,
    so with the extension's field off while the project was read-only, shortcuts typed on the page
    meanwhile left it kept, and the field took the focus once it was on: the next letter went into
    it (**read from code**, by the review). A key pressed now forgets it, but for a held key's
    repeat, which is no new key: some systems repeat a modifier held after Ctrl+Z on a Clear
    (**inferred**, not measured). Two unit tests: the key's failed with the hook before, and the
    repeat's failed with a rule that took every key (**measured**). The stand-in page's keys now go
    up to the page, as in a browser.
  - **Unit tests.** Their stand-in page now takes the focus from a control turned off, at the next
    microtask if it is still off then, and from one taken away while it is still on the page, with
    a blur and a focusout to nothing, and a press moves the focus. The first is a model, not
    Chrome's timing: Chrome likely takes it at its next rendering, before Preact's effects that run
    after paint, while in the tests' `act` all of those effects run first (**inferred**). Nothing in
    the code depends on that order now (**read from code**). With only that, all their tests passed
    as before (**measured**). Five new ones, one for each case, failed with the old code and pass
    with the hook (**measured**). A sixth instance, of the extension's field coming back once it is
    on, run on a page that keeps the focus on a field that is off, passed with the old code too:
    there the focus never leaves, so it tested nothing the hook does. It has been taken out; that
    page's case is "stays on the field".
  - **Browser tests (measured, one run).** The five pass, and so do the spec's four other tests of
    the focus: a side chosen with the keyboard, Clear with the keyboard, another writer's edit with
    the focus on a Clear, and the button that clears the sides of missing bars.
- **Layout:** narrow windows and enlarged text, with long reasons, notes, choices and hovers.
- **Labels by the pointer:** at every edge of the view, while zoomed, with enlarged text, and after
  the panels are resized. They don't show on touch, and don't come back after the pointer leaves the
  view (both reported in the build, not rechecked).
- **Keyboard, screen readers and colour vision:**
  - visible focus, labels and pressed states, and reading each note with its value or control
  - a list that's open when a revision arrives, and the arrow keys on a closed list, which may send
    an edit straight away
  - colour-vision simulation
- **Edits:**
  - each edit from an older page: it must be refused, and work when tried again
  - **Free**, the corner tool's **Apply**, and plane choices and picks, also when one detaches an end
  - a refused change of an end's cut, extension or plane: what each control shows, and where the
    extension's focus goes, also when someone leaves the field or types in it before the answer
  - an end's plane changed from each kind to another, in its row and with a pick
  - all of `ends.spec.ts`, which uses the cut, extension and plane controls
  - deleting a post, and a joint whose `hole_faces` or `ends` names a missing bar
  - exploding a pattern, and edits through a pattern and a variant
  - edits that race another writer's
- **Shader links:**
  - None on any revision, with the section plane off and on, in both themes. That includes showing
    connectors, and the first connector when the section plane is already on.
  - Without any one primer, the test must fail, with two exceptions. In those, nothing should link
    without the primer, so this test can't show that it's needed, but the unit test does. Each
    exception has its own browser test, which expects nothing to link. **Those tests haven't been
    run**, and their run decides whether both exceptions are right.
    - **The solid edge.** The bars' outlines should have the same program. Both materials are made
      with the same options, their colours have four parts, and the section plane cuts both (**read
      from code**). The rest of three.js's key for a program wasn't compared.
    - **The dashed x-ray, with the section plane off.** Its own object is its primer. The tools'
      guide line should have the same program: every part of the key that three.js 0.187.0 makes
      for the two is the same (**read from code**). With the plane on, the x-ray is cut and the guide
      isn't, so the test must fail without the x-ray.
- **The server and two tabs:** a CLI edit must appear in both tabs, within the limit in plan §7.4.
- **The lattice test,** its triangle count, and a GLB exported from the app. Plan §6 gives the limit
  for triangles.
- **Smoothness** of hovering, selecting and labels on the 1,008-bar model.
- **Questions for the designer review:**
  - Does "+x or -x fits" claim too much? A listed place isn't always clear. In the survey at
    `282773a`, 2 of the 29 `sides` box brackets have `reaches` (2 of 23 in an earlier one at
    `b306a5b`, whose output wasn't saved; both **measured**). What they reach, and their hovers,
    haven't been checked.
  - When a joint names a missing bar, its hover can still ask for a choice that would be refused,
    and the inspector can still offer it. A second bracket's choice waits for the first, but its
    hover doesn't say so. Hovers don't change when the project is read-only or busy. Are these clear
    enough?
  - Is "its real shape may clear it" right for a connector whose shape is sourced?
  - What should happen when someone presses a handle while a pick is armed, or uses one again after
    Esc?
  - Deleting a post also removes its saved sides. Should it?
  - A connector's lines can be very wide, with no 56ch limit. Is that readable?
  - At twice the text size, the field table's labels, which never wrap, leave a connector line's
    value 73 px of a 281 px table at a 1000 px window (**measured**). A connector's status now
    wraps there, in the connector lines only, and like the rest of the cell
    (`overflow-wrap: anywhere`) it can break a word that doesn't fit. Should the labels wrap, or
    the value go under its label, when the text is that large?
  - Are "a guess", "not a guess" and "AluKit will choose, and clear side 2" clear? Will people notice
    the note that a choice also clears later sides before they choose it?
  - Are the **Missing bars** row's label, note and position clear?
  - Do CN40-01's 590 paths, the outlines' thickness or the 1,801 unlined edges look wrong?
  - In the dark theme, a connector hovered on a translucent body in the item colour 0xd8cf72 has
    a dashed edge under 3:1, which no ink of today's lifts, and a solid one at the line (see
    "Hovered edges below 3:1"). Both are WCAG 1.4.11 gaps to check. Should a colour or the hover's
    mix change, and which?
  - In a view along a pin's axis, its dashed ring, where its known neck ends, lies exactly over the
    solid circle where the neck meets the head: the same radius, so one circle on the screen, and
    the ring reads as solid there (see "The pin's ring, looked at along its axis"). In a tilted
    view, by the ring's sides, the neck's darker side shows right beside it and stands out about as
    much as a dash does: the test can't tell the ring's gaps there (**measured**), and a person may
    not either. Should something change, and what?

### The designer review's results

Plan §8 step 4 asked for every task and state to be rated, with what was really tested. The
review's own labels are kept: what it ran is **measured** by it, and its contrast numbers are
**calculated** from the tokens. Nothing in it was a blocker.

- **Good:** the keyboard alone (every step, with a visible 2 px focus ring, both themes; typing
  "-" in the side's list sent one step and kept the focus; Clear by Enter; Shift+F10; ArrowDown
  twice on a closed list sent no step on macOS); steel bars; a small bracket (B38-SHAPE) up close;
  placed and chosen; a connector over a joint marker, which stays on top and wins the pick.
- **Acceptable:** both themes at 1280 × 800; colour-vision simulation (statuses survive by glyph,
  word and dash, item colours don't); anodised bars in the light theme and black ones in the dark;
  the small bracket at the first view (legs about 11 px); the 1,008-bar lattice (1,344 placed
  brackets, 112,896 connector triangles, its first draw 2.9 s on a shared machine, which the
  review says is no benchmark; at the whole frame its 1,008 problem badges cover everything);
  box, estimated, a pin when it can be seen, unplaced and assumed (subtle at fit zoom); the
  section plane (a clean cut, the cut face left open, a pin cut along its axis loses its body);
  the x-ray (a selected bracket behind its post shows in amber, but tiny at fit zoom).
- **Problems:** the phone; enlarged text; edges over anodised bars in the dark theme and over
  black ones in the light theme; `reaches`; a side hard to see; a pin inside its post; and, a
  minor one, the read-only hover.
- **Answers to the questions above.**
  - *"+x or -x fits"* claimed too much, and *"its real shape may clear it"* was wrong for a
    sourced shape: both fixed (finding 2, below).
  - *Read-only and busy hovers:* the read-only one wasn't clear enough, and is fixed (finding 11).
    The hover of a choice for a missing bar, and of a second bracket that waits, weren't
    reproduced: with two brackets mid-span, both were placed.
  - *A handle while a pick is armed:* not tested; a follow-up (below, "Separate findings").
  - *Deleting a post:* see "Separate findings".
  - *Very wide lines:* in the hover, no (110 to 125 characters on one line, over its target),
    fixed (finding 1); in the inspector they wrap and read well at 1×.
  - *Twice the text size:* put the value under its label (a follow-up); the list now grows with
    the text (finding 7).
  - *The side's words:* "a guess" is clear but the closed list cut it off, and "settled" reads
    better than "not a guess": both fixed (finding 6). "AluKit will choose, and clear side 2" is
    clear, and its note is the list's description, so a screen reader would read it with the list.
  - *The Missing bars row:* clear, but not the raw field path above it, which is fixed.
  - *CN40-01's paths and the outlines:* not judged, as CN40-01's catalog card shows the shop's
    photo, not its drawing. 3D edges are 1 px; at a device scale of 2 they would be half as thick
    (**inferred** by the review).
  - *The hovered item colour 0xd8cf72:* not reproduced; in the review's scene the bracket's item
    colour was green and its hovered dashed edge showed. See "Separate findings" for its proposal.
  - *The pin's ring along its axis:* confirmed; see "Separate findings".
- **What it couldn't test:** a real GPU, a high-density screen, other browsers, other systems'
  arrow keys on a closed list, and a screen reader; a handle pressed while a pick is armed; the
  "Choose side 1 first" hover; smoothness and frame rate on the lattice, the whole lattice with
  Problems off and in the light theme; and the contrast of edges over bars in pixels, as its
  samples missed the edges. Colour vision and large text were simulated, by the browser's vision
  emulation and by doubling the text tokens or zooming to 200 %.

## The designer review: what was fixed

Plan §8 step 4's review was done on the built app at `9c02e38`, by someone who didn't build it.
Each fix below has a test that failed before it, against `9c02e38`'s build or its code.

- **The hover label covered what it named (the review's finding 1).** A connector's hover was one
  line of 110 to 125 characters, too wide to stand beside the pointer, so it was moved into the
  view and landed on the bracket, its joint and the bar it named (the review, **measured**).
  - **What changed.** Its first line is short: the item and its status. The second is the
    connection and its side, which names its bar (the side words, below). The rest follows, and
    each line wraps at about 45 characters (`45ch`).
  - **Clear of what it names.** The label keeps clear of the box of what it names on the view
    (`Viewer.onView`). It uses the selection label's way of keeping clear of the gizmo
    (`clearOf`), not a second one. That box holds the pointer, so the label stays off the pointer
    too. It is placed again after each frame, as the camera can move what it names under a
    pointer at rest. The box is worked out as fractions of the view, so a move of the pointer
    still lays nothing of the page out.
  - **Tests.** A browser test hovers G52's guessed bracket from the front. Against `9c02e38`'s
    build the label lay over the bracket, and was 644 px wide, more than 45 characters' 340 px
    (**measured**). Two unit tests of a label keeping clear of a box failed against the code before
    (**measured**). The hover's words are now checked line by line: the 21 checks of them failed
    against the old code, as they were rewritten for three lines (**measured**).
- **The words claimed too much where a box reached something (finding 2, and the note's designer
  question 1).** On G52's post mid-span with a bar through each place's box, the hover said "+x or
  -x fits … its box reaches b4; its real shape may clear it", and nothing of -x's box reaching b5.
  For B38-SHAPE, whose drawn legs clear b4, it still said "its real shape may clear it" (the
  review, **measured**).
  - **Derive.** Each of a bracket's `choices` lists the members its box would reach there
    (`reaches`), from the same check that holds a place for its clearance (bc 4). It lists no
    bracket: which brackets stand near a place depends on what is chosen. The record's own
    `reaches` is as it was. Design call 170.
  - **Words.** No place is said to fit while its record's box or a listed place's reaches
    something: the words list the places instead. The hover then says what each place's box
    reaches ("its box reaches b4 at +x and b5 at -x"): at its own place what it reaches now,
    brackets too, and elsewhere the members. The inspector says it beside each place, in its line
    and in each option of the side's list ("+x (world +X), its box reaches b4"). For a sourced
    shape, the words said "its drawn shape is exact, so check the drawing" (the re-check changed
    them, below). Nothing checks the shape against the member: that would be a clash check of its
    own.
  - **Goldens.** Six cases move, and only by the new field: G52's three with a bar through the
    corner (b4), and G56's "a held bracket takes nothing" (p1) and both "three grooves" cases (p1
    and p2 on the outer places). Their hand calculations work it out on their own, and agree
    (**measured**). In "three grooves, one bracket" the guess's own place is clear but the two
    others reach a box, so its words had said that places fit. G53, G54, G55 and G57 don't move.
  - **Tests.** Against the code before (**measured**): derive's two tests failed for want of the
    field; four words tests failed, among them the designer's case on G52; the inspector's test of
    the places and the side's list failed; B38-SHAPE's hover still said "its real shape may clear
    it". G52's and G56's hand calculations failed against the old `expected.json` in those six
    cases.
- **Fit framed a pin from inside its post (finding 4).** With a pin's joint selected, Fit framed
  the pin alone, 18 mm long, from inside the bars, and nothing on the screen could be told (the
  review, **measured**).
  - **What changed.** A selected joint's shown pin brings its joint into the box Fit frames: the
    butting end's face and the through bar's section where the end's design point is
    (`jointCorners`). The through bar is the joint marker's at that end. A bracket stands outside
    its bars, and is framed alone as before, so `frameOn` in the browser tests still frames one
    as close as it fits. Design call 171.
  - **Corrected.** This said that the pin isn't shown through its bars while its joint is
    selected. It is: the designer's re-check saw its amber x-ray outline through the post on G55,
    with the joint selected after Fit (**measured** by the designer, in dark). After Esc it is
    hidden again.
  - **Tests.** A browser test on G55 selects c1, presses Fit, and checks that the pin, the post's
    end face and the rail's section under it are in the view. Against `9c02e38`'s build, four of
    those points were out of it (**measured**: the post's corner at (280, -20, 20) at x = 222 with
    the view from 278; (320, -20, 20) below the view). Two unit tests of the joint's box failed
    against the code before, which had no such function (**measured**).
- **The side's list was out of view, and its first option lost "a guess" (finding 6).** At 1280 ×
  800 with the sheets open, a click on c1's bracket left the side's list below the fold, and the
  closed list, 188 px wide, showed "AluKit's choice: +x (world +X," (the review, **measured**).
  - **What changed.** A click on a connector in the view selects its joint and gives its record
    with the selection (`select`'s `picked`, `pickedConnector`), which belongs to that selection
    by identity, as a crossing box's ends do. The inspector then brings that connector's line and
    its end's sides into view, once. The first option now says first whether AluKit's side is a
    guess: "Guessed by AluKit: +x (world +X)" or "Settled by AluKit: …" (so "not a guess" is
    "settled" now, which the review's question 8 asked for too).
  - **Not done.** The phone layout still overflows (see "Separate findings").
  - **Tests.** A browser test clicks G52's guessed bracket at 1280 × 800 with the sheets open, and
    wants the bracket's line and its side's list wholly in view. Against `9c02e38`'s build the list
    was 0.598 in view (**measured**). A unit test of the click's connector failed against the code
    before, as did the three of the first option's words (**measured**).
- **Wording (findings 10 and 11, question 8).** Each was checked in the code first (**read**).
  - *B38-HEAD said "box only" with nothing drawn.* A record with no pose can't be drawn (its type
    has none). Its shape words now say only "not drawn, as it isn't placed", whatever its item's
    fidelity. B38-BARE's "not drawn, its shape isn't sourced" became the same words.
  - *The choices were listed twice.* The inspector's line gave "its choices are …" (or "+x or -x
    fits") and then Places. Its reason no longer lists them: "each listed place fits", or nothing
    where the list was the reason. The hover has no Places line, so it still lists them.
  - *"They may not all work together" with both sides chosen and placed.* The note now shows only
    while a bracket at the end is a guess or has no place. Once derive has placed them all, the
    sides they have work together, and a side chosen after that gets derive's own error if it
    meets another.
  - *The raw field path above Missing bars.* Derive starts a field's problem with the field's name
    for the CLI and the problem lists. Under its row the inspector drops that name, which the row
    says. Derive's message is unchanged. A refusal from the server under a row still quotes the
    path of the field it refused (`connector_sides/b9.a: there is no bar b9`); that is the
    server's command check, shared by every field, and wasn't changed here.
  - *A read-only hover said "choose it in the inspector".* The hover now asks for no choice while
    the project is read-only. A step in flight turns the list off too, but only until its answer,
    so the hover doesn't follow that.
  - *"not a guess"* is "Settled by AluKit: …", in the side-list fix above.
  - **Tests.** Four words tests failed against the code before (**measured**: 68 passed, 4
    failed). The inspector's tests, run on a copy of the committed tree, failed 11 of 134, among
    them B38-HEAD's line, which said "box only, its shape isn't sourced" (**measured**). A browser
    test makes the project read-only and wants the hover to stop asking.
- **Side words (finding 8, and finding 7's split "-x").** A side was named in its bar's own frame
  first ("side −y (world +X)"), and an offset had no world direction ("+x, −20 mm across").
  - **What changed.** A side leads with its world direction, then its bar and the face the
    document saves: "world +X face of b2 (+x)". An offset says how far and which way it goes in
    the world: "20 mm toward −Y", along §4.3's u (**read**: u runs along the bar's y on its ±x
    faces, and along its x on its ±y faces). A face along no world axis is "+x face of b3", and its
    offset goes "toward its −y". Faces and directions are written with the minus sign (U+2212),
    after which no line breaks, in the sentences that list places too ("+x or −x fits").
  - **A call (172).** The side's list says a side without "world" and with a hyphen, "-X face of
    b2 (-x)". The keyboard test chooses a side by typing "-", as a closed list takes the option
    that starts with what is typed. With every option starting "world", or with U+2212, typing "-"
    took nothing, and each "w" would have sent a step (**read**: the test and its comment). The
    review rated that path good. An option is one line and never wraps, so it needs no U+2212.
  - **Not done then.** The sentences that list several places ("+x or −x fits", "its box reaches
    b4 at +x") kept the bar's own faces, and an offset "(-20 mm across)" kept its hyphen, so the
    claim above about the minus sign held for faces only. The re-check found it, and those
    sentences now say world directions (below). Derive's own messages ("+x at -20.00 meets c2's
    …") are its CLI words and keep their hyphens.
  - **Also.** The wording fix above missed one browser test that quoted the inspector's old reason
    ("6 places on +x or -x fit"); it is corrected here.
  - **Tests.** Four new word tests failed against the code before (**measured**: 69 passed, 4
    failed), and the list form's test failed before it existed (73 passed, 1 failed). The other
    tests that quote side words were updated to the new words, each checked against its bars'
    frames.
- **The side's list kept its size at large text (finding 7, the list only).** With the text
  tokens doubled, the list stayed at 13.3 px and 73 px wide, and its words broke mid-word in a
  value column about 70 px wide (the review, **measured**).
  - **What changed.** Every list in the inspector (`.insp-select`) is in the inspector's text,
    `font: inherit`, as its inputs and buttons already were, so it grows with the text tokens.
    Design call 173.
  - **At 1×.** A list drew in the browser's own font, 13.33 px in the tests' Chromium; it now
    draws in the body's, 13 px IBM Plex Sans, at the same 24 px height. That is a small change of
    look, which a browser test holds: each list at 1× in the body's font and 24 px tall.
  - **Not done.** The value column itself still goes under its label at large text, and the
    panel past the window at 200 % zoom (see "Separate findings"): that is the whole inspector's
    layout, not the list's.
  - **Tests.** A browser test doubles the text tokens and wants each of the connection's lists
    twice its size. On the build before, the side's list stayed at 13.33 px, and its width went
    from 188 to 88 px as the label column grew (**measured**).

## The designer's re-check

The designer checked these fixes again on the build at `30df97a`. Five of the seven were good: the
hover label (with one residual), the words about `reaches` (with a nit), Fit on a pin's joint, the
side words and the wording items. The click on a bracket was good at 1280 × 800 but a regression at
200 % and at a phone's width, and the side's list at doubled text is still too narrow (the
re-check, **measured** with the designer's own Playwright scripts). Each fix below has a test that
failed before it, against `30df97a`'s build or its code.

- **The click's scroll moved the whole page sideways (4a), and left the list out of view (4b).**
  At 200 % and at a phone's width, a click on a bracket slid the app 100 and 350 px to the left,
  so the header and the sheets moved off and a blank band showed; at 200 % the side's list ended
  out of the 219 px inspector (the re-check, **measured**).
  - **Why (read from code).** The click's effect called `scrollIntoView` on the list and then on
    the line. That scrolls every scrolling ancestor (CSSOM View), and `.app`, which clips the page
    (`overflow: hidden`), is one: the columns keep their least widths, 752 px together, so at these
    sizes the app is wider than the window. And the line came last, so it pushed the list out.
  - **What changed.** The inspector's column alone scrolls, the nearest ancestor that scrolls up
    and down (`revealIn`, `scrollerOf`, `src/ui/inspector/reveal.ts`), by setting its `scrollTop`
    from where the elements are. The line comes first and the end's last list last, so the list
    is in view where both don't fit. Design call 174.
  - **Not done.** At a phone's width the inspector's column is past the window's edge: with the
    app unscrolled the list would start about 632 px across a 390 px window (**computed** from the
    measurement below). Seeing it there needs the phone layout, a follow-up. At 200 % it starts
    there too, x 631.8 in a 640 px window, so the line and the list can't be read at 200 %
    either (the second re-check, **measured**; "The phone", in "Separate findings").
  - **Tests.** A browser test clicks the bracket at a phone's width and at 200 % (640 × 400 CSS
    pixels), and wants nothing but the inspector scrolled, the header where it was and the list in
    the inspector's view. Against `30df97a`'s build the app scrolled to (350, 0) at the phone's
    width, and at 200 % the list never came into view (**measured**). Unit tests of the scroll's
    arithmetic failed first, as it didn't exist.
- **Two places on one face looked the same in a closed list (4c).** Both read "+X face of b2
  (+x), 20 mm tov…", as the list's options put the face first and how far across last (the
  re-check, **measured**).
  - **What changed.** Where how far across is given, which is where places share a face, the
    list says it first: "20 mm toward -Y on the +X face of b2 (+x)", and "the middle of the +X
    face of b2 (+x)" at its middle. An option whose face has one place still starts with its
    sign, which typing takes. The sentences and the inspector's lines keep the face first. Design
    call 175.
  - **Tests.** A unit test wants the offset first in the list's words, and failed against the
    words before (**measured**); the inspector's tests of "Guessed by AluKit: …" follow it.
- **Wording (4).** Three of the re-check's wording items are in the words the hover and the
  inspector share; the fourth, raw field names, is derive's and has its own entry below.
  - **A sourced shape.** "Its drawn shape is exact, so check the drawing" could mean the
    catalog's drawing. It now says "check its legs against b4 in the view", naming what its box
    reaches where it is drawn. Only a corner's shape is ever sourced (**read**: `parametric` is
    set only for an angle's drawing), so "legs" always fits. Where only another place's box
    reaches something, the shape isn't drawn there, and the words are any shape's: "its real
    shape may clear it".
  - **Said twice.** The inspector's line said "its box reaches b4" under Places, at its own place,
    and again beside its shape. That line now leaves out what its own place has said: "its real
    shape may clear b4". What only the record reaches, another bracket say, is still said: "its
    box also reaches c2.k1; …".
  - **World words in the sentences.** "+x (-20 mm across) or +x (20 mm across) fits" is now "+Y
    (20 mm toward +X) or +Y (20 mm toward −X) fits": each place by the world direction it faces,
    and how far across as a side's offset is said, with the minus sign. A face along no world
    axis keeps the bar's own, "+x (20 mm toward its −y)". The sentences now take the model, as
    `sideWords` does, which changes three functions' arguments in the shared contract, not only
    adds to them; every caller is the app's own.
  - Design call 176.
  - **Tests.** The words' tests failed first, after the model was passed through with no change
    of words (all 74 passed then): 26 failed, each on the words alone (**measured**). The
    inspector's test of a line whose place reaches b4 failed on the code before, run on a copy of
    the committed tree, 133 passed and 1 failed (**measured**). The record tests, the inspector's
    other tests and three browser tests follow the new words.
- **Raw field names in a reason (4).** B38-HEAD's reason said "a pin's head (dims.dw_mm)", and
  every `no-rule` reason named `bbox_mm`, `dims.dk_mm or dims.dw_mm` and `mounts[N]` (the
  re-check, **measured**; **read** from `kindOf` and `cornerLacks`).
  - **What changed.** Derive says them in words: "a pin's head diameter", "a box", "its first
    mount". These are bc's own words, new in this work, so this isn't the plan's rule against
    changing existing messages (see "One message, changed on purpose"). Design call 177.
  - **Kept.** A saved side's error, "needs an across_mm", names the document's own field, which a
    side is written with. No other reason or error of derive's connectors names a field
    (**read**: a search of `connectors.ts` for `_mm`, `dims.` and `mounts[`).
  - **Goldens.** G57 moves, and only by these words: seven of its cases, in thirteen records
    (**read** from its diff and the hand calculation's list). Its hand calculation says them on
    its own, in its own code, and agrees (**measured**). Against the old `expected.json` it
    disagreed on these words alone.
  - **Tests.** The connector-errors tests failed first on the words alone (**measured**: 89
    passed, 11 failed). Three browser tests quote the new words.
- **The hover label over a bar it names (3).** Finding 1's residual: the label kept off the
  bracket, but in the case where both places' boxes reach a bar it covered b5's end, which its
  words name (the re-check, **measured** by the designer).
  - **Why (read from code).** The label kept clear only of the hovered connector's own box
    (`Viewer.onView`). Nothing it names besides was in what it kept clear of.
  - **What changed.** A connector's hover label keeps clear as well of what its words name: its
    end's bar, and what its box reaches at its own place and at any other listed (`hoverNames`).
    Only the part of each near the joint counts, not whole bars, as the re-check asked
    (`Viewer.onViewNear`): its box cut to the connector's own box and the joint (`jointCorners`),
    widened all round by the diagonal of the connector's box, which holds every place it could
    take there. Where no one move keeps clear of them all, it keeps clear of the connector alone,
    as before (`clearOfFirst`). Design call 178.
  - **Tests.** A browser test on G52's post mid-span, with b4 and b5 through the two places'
    boxes, hovers the bracket from the front and wants the label clear of the bracket, of b4's and
    b5's ends, and of the post from the rail to the bracket's top. Against `30df97a`'s build the
    label covered the post: it ended at x 625 and y 353, over the post's x 603 to 629 and y 334
    to 400 (**measured**). It missed b5 by 0.8 px (**computed** from the run's boxes). This said
    that was the test's window size; it was the pointer's place. The test runs at 1280 × 800, as
    the designer's scripts do; the designer's pointer was at (330, −19, 30), the test's at (370,
    −19, 70). So the case showed the residual on b2, the bar its side names, and the fix missed
    the designer's case (the second re-check, below). A unit test of the placement with the
    second list failed first, the label going down onto the bar's end (**measured**: 40 passed, 1
    failed), and one of `hoverNames` failed as it didn't exist.
- **Corrections (5).** Finding 4's entry above said the pin isn't shown through its bars while
  its joint is selected. The designer saw its amber x-ray outline through the post then
  (**measured** by the designer, G55 in dark); the entry and design call 171 now say so.
- **The side's list at doubled text (6): no change.** The designer measured it 88 px wide with
  the text doubled, showing only "Guess". The fix is the value column's, a follow-up, whose entry
  ("The inspector at large text", in "Separate findings") now has the measurement.

## The designer's second re-check

The designer checked these fixes again on the build at `666c89c`. Three of the four were good;
the hover label was only partly fixed (the second re-check, **measured** with the designer's own
scripts, at 1280 × 800 in both themes). The 200 % and guessed-list findings are in "Separate
findings" ("The phone", "The inspector at large text").

- **The hover label by the view's edge.** With the pointer at (330, −19, 30) the label still
  covered b5's end (675 of 676 px²) and about 1,860 px² of the post, though a clear place exists.
  At (370, −19, 70) it cleared them all.
  - **Why (read from code; the designer inferred it).** `beside` counted a side as fitting where
    it touched the view's edge, with no gap, but every place `clearOf` moves a label to keeps
    `EDGE_GAP_PX` (4 px) from the edges. The label lay 3.6 px from the view's left edge, so no
    move was taken, not even the one up that keeps its x, and it fell back to keeping clear of
    the connector alone.
  - **What changed.** One gap for both: a side fits where it lies `EDGE_GAP_PX` from the edges,
    and an axis on which neither does takes the side that moves inside the less (`nudgeAlong`,
    the rule `nudgeInside` already had, now shared). Where one side fits without the gap it is
    moved by at most 4 px, less than the 14 px it stands off the pointer, so it stays off it.
    The selection's label, which also uses `clearOf`, is placed by `nudgeInside` as before.
    Design call 179.
  - **Tests.** The browser test hovers at the designer's two pointer places as well as the
    test's own. Against `666c89c`'s build, (330, −19, 30) failed, the label at (282, 282) over
    b5 and the post (**measured**). (330, −19, 110) passed, the label above the bracket at (282,
    229): the test's post then went only to the bracket's top. It now takes the post near the
    joint as call 178 says, to 266 mm, one bracket's diagonal above the bracket, which that label
    covers by about 1,690 px² (**computed** from that run's boxes). Two unit tests failed first
    (**measured**: 40 passed, 2 failed): a label ending on the view's edges stayed there, and in
    the designer's case it stayed over the bar's end at (302, 314) where (304, 256) is clear.
- **The merge gate's browser failures, on `4a6f0e0`.** Three tests that the narrow runs above
  left out (**measured** by the gate).
  - **A saved side that isn't listed** was the one option of the side's list in the row's words,
    "world +Y face of b2 (+y), not one of these places", where every other option is said as call
    172 says it (read from code). It is now "+Y face of b2 (+y), not one of these places"; its
    unit test failed first (**measured**: 133 passed, 1 failed).
  - **A side's Clear** names its side in the row's world words, "world −X face of b2 (−x)", as
    call 172 meant; the test still quoted "-x", and now quotes those.
  - **Measure's snap on the cart's motor** said "end b31.b" for p8's top face centre. Since
    `987f8c3` the first view frames the parts too, and from it b31.b, about 910 mm nearer the eye
    (**computed**), is drawn 3.11 px from that centre (**measured**), close enough for an end to
    win (`findSnap`).
    The snap is right; the test now looks from the front, without perspective, where they are 274
    px apart (**measured**).
