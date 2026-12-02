# AluKit UX: the integration pass's decisions

*2026-11-27. The engineering items of the integration pass ([plan](plan.md) §6, step 5) after
streams S1 to S5 merged: the bundle, one call for a corner's arrangements, the built-in catalogs
in Project settings, and the docs. Labels as in the stream notes: **measured** (a test or a run
says so), **read** (from the code that runs), **inferred**. The interfaces it changed are in
[contracts.md](contracts.md) ("Integration changes"); [design.md](../design.md) §8 states the
result, under "UX redesign, integration" in its changelog.*

The machine ran other agents throughout (load averages 20 to 200 on 10 cores), so every time
below is a median of runs interleaved with its comparison, and the absolute values are high.

## Done

| Item | What | Where |
|---|---|---|
| Bundle | three.js in two chunks of its own; the flows only some sessions open load on first use; no raised warning limit | `vite.config.ts`, `src/viewer/scene.ts`, `src/ui/lazy.tsx`, `src/ui/tables/{index.ts,badges.tsx}`, `src/ui/shell/{open.ts,example.ts}`, `App.tsx`, `inspector/Inspector.tsx` |
| Arrangements | `GET /api/arrangements` and `alukit arrangements`: every corner rule for one corner or many, sharing the derive; the corner inspector asks it once | `src/core/corners/{arrange,batch}.ts`, `src/server/{host,server}.ts`, `src/cli/arrangements.ts`, `src/ui/client/arrangements.ts`, `src/ui/inspector/` |
| Joint preview | no dry run while neither end of the stroke touches a bar | `src/ui/tools/{joint,wiring}.ts` |
| Built-in catalogs | `/api/catalog` lists them; Project settings offers each with **Add** | `src/server/{catalog,server}.ts`, `src/ui/shell/Settings.tsx` |
| Docs | S2.17's README Quickstart and guide, with S5's keys and tools text; the stream notes folded into design.md §8; every command they show run | `README.md`, `docs/guide.md`, `docs/design.md` |
| `addFrame` | refuses a frame with no item, saying so (found running the docs) | `src/core/commands/frame.ts` |
| Tools' wiring | subscribes to the model after the handlers it refreshes (found by the gate) | `src/ui/tools/wiring.ts` |

## The bundle

1. **Before (measured):** one 1,185.5 kB entry chunk (gzip 326.1 kB), over Vite's 500 kB advice,
   with the warning limit raised to 1,000 kB in `vite.config.ts` (and still exceeded). The schema
   chunk for did-you-mean (112.9 kB) was already lazy.
2. **What was in it (measured, from the chunks of a build split as now, with the old install of
   item 3):** three.js and camera-controls 793 kB, the app 312 kB, and 90 kB of the sheets,
   settings, the corner inspector and the skill's text for the example.
3. **three kept all of itself because camera-controls was installed with its namespace**
   (`import * as THREE` passed to `CameraControls.install`): a bundler cannot see which exports a
   reader of the namespace takes, so none is shaken out. The install now hands it the subset its
   README lists (`Vector2`, `Vector3`, `Vector4`, `Quaternion`, `Matrix4`, `Spherical`, `Box3`,
   `Sphere`, `Raycaster`), and scene.ts imports three by name. **Measured** with a probe build that
   put the namespace back: three's chunks are 793.3 kB with it and 617.5 kB without (gzip 200.7
   and 153.9 kB).
4. **three is two chunks, `three-core` (220.2 kB) and `three` (397.4 kB, with camera-controls)**,
   following three's own build, which is two files: `three.core.js` (shared with its WebGPU
   renderer) and `three.module.js` (the WebGL renderer and its shader library). One chunk was
   615.9 kB, over the advice (measured). Rolldown's `codeSplitting.groups` make them.
5. **A manual group changes how rolldown splits everything else**: with one set, the modules the
   entry shares with a lazy chunk were no longer merged into the entry, and the page loaded seven
   small chunks of them on the critical path (measured). A last group, `index`, tagged
   `$initial`, puts everything the page imports statically back into the entry's chunk.
6. **`chunkSizeWarningLimit` is gone**, not raised: the largest chunk is 397 kB, under the
   default 500 kB, and a warning now means a chunk to split.
7. **What loads on first use** (`lazy()` in `src/ui/lazy.tsx`, measured sizes): the BOM (2.0 kB),
   Machining (4.2 kB), Order & costs (11.4 kB), Problems (2.5 kB) and Records (3.6 kB) sheets,
   with the open items they share (2.8 kB); Project settings (9.0 kB); the corner inspector
   (10.3 kB); and the skill's text that holds the example (44.8 kB), read when **Load the example**
   is pressed. 90.5 kB in all.
8. **The sheets' badges and the cut list stay in the entry.** A badge shows on the rail before its
   sheet is opened, so the badges moved out of the sheets' modules into `tables/badges.tsx`, and
   `tables/index.ts` registers every sheet in one place with a lazy body. The cut list is the
   sheet an opened project shows first.
9. **What stays eager, and why.** The viewer: the first draw needs it, and S3's `corners.ts` and
   `targets.ts`, which the outline and the inspector read, import modules that import three, so a
   lazy viewer would also need those split (inferred: little to gain, since the first frame waits
   on its shader programs, item 11). The catalog overlay (about 5 kB): its `/` key, its key
   descriptions and the focus return live in its mounted effects, and its card is shared with the
   inspector and the start card. Help (2.8 kB). Export needs nothing in the browser: the server
   writes the GLB.
10. **`lazy()` is a dozen lines on signals, not preact/compat's `lazy` and `Suspense`.** Compat
    patches Preact's global `options` hooks (`vnode`, `event`, `unmount`, `diffed`, `__e`) for the
    whole app (read). While a chunk loads the part renders nothing (inferred: a few milliseconds
    from the local server); a failed load says "This part of the app did not load
    (…). Reload the page." and tries again when the part is shown again. `settingsOpen` moved to
    `shell/open.ts` so the top bar, the project panel and the start card open settings without
    loading its module.
11. **Time to first draw** (measured, `first-draw.mjs`: the cart served locally, headless
    Chromium on SwiftShader at 1280 × 800, six rounds, before and after in turn, load 99 to
    100), medians from the navigation's start:

| | First paint | Model request starts | Scene built | First frame drawn | Chunks |
|---|---|---|---|---|---|
| Before | 256 ms | 378 ms | 429 ms | 1,593 ms | 1 |
| After | 208 ms | 313 ms | 357 ms | 1,351 ms | 3 |

   The frame after the scene is built is a long task of about 1 s on SwiftShader (measured
   earlier with a long-task observer): linking the first shader programs, which no bundle change
   touches. The gain is in parsing less code before the model request: 65 ms earlier.
12. **Under the CSP (measured):** `tests/e2e/chunks.spec.ts` opens the cart, checks that the first
    draw fetched only `index`, `three` and `three-core`, then opens each lazy sheet, settings and a
    corner, and checks every script came from the server's own origin with status 200 under its
    `default-src 'self'` policy, with no page error, console error or CSP message.

## One call for every corner rule

13. **`arrange()` in the core** (`src/core/corners/arrange.ts`) answers every rule for a set of
    corners: the catalogs are opened once, the corners' butts are taken out once, the state that
    leaves is derived once and shared by each rule's `autoConnect`, and each rule then costs its
    own `autoConnect` and one derive of what it builds. The batches are the inspector's (S5's
    decision 34: the connector and quantity kept), so what the app applies is what it was shown.
    The server's `GET /api/arrangements?at=x,y,z[&at=…][&rule=…]` and `alukit arrangements <dir>
    --at x,y,z [--rule …] [--json]` are this function, byte for byte (`alukit.arrangements/1`;
    `server.test.ts` compares them); the CLI goes through a running server, else opens the project
    itself at rev 0, as every other read command does.
14. **Sharing the derive is a hook on the command context**: `CommandEnv.derived?(state)`, which
    `makeContext` asks before deriving. States are immutable, so an answer for the same state
    object is safe to share; the arrangement passes the one state it derived, and nothing else
    sets the hook.
15. **An answer is `{ rule, ok, commands, plans, effects }` per rule**, `plans` being each corner's
    through bar and butting ends from `autoConnect`'s `info`, and `effects` the dry run's
    (`cuts`, `added`, `removed`, `claimed`); a refused rule gives the failed command's index in
    its own batch and the errors. **No diagnostics**: the inspector shows none, and checking each
    arrangement would cost a check per rule.
16. **The batch builders are their own module** (`batch.ts`), with `CORNER_RULES` written out
    (a test holds them to the schema's order), so the inspector's chunk imports no schema: with
    them in `arrange.ts` the corner inspector's chunk pulled Zod and weighed 254.6 kB (measured);
    now 10.3 kB.
17. **The inspector asks once per corner and revision**, and drops an answer whose `rev` is not
    the drawn one (S5's decision 39). **Measured** (`corners-bench.mjs`: 84 box frames, 1,018
    bars, three corners, 21 asks each, load 57 to 81): the four dry runs one after another, as
    before, median 670 ms (600 to 841); one `GET /api/arrangements`, median 244 ms (218 to 280).
    The answers were the same at every corner.
18. **The joint preview no longer asks while neither end of the stroke touches a bar** (a bar's
    end, or its design line between the ends, within the core's 0.01 mm; pattern copies left
    out, as `autoConnect` leaves them). Nothing could join there, so the answer was never shown
    (S5's decision 10). The test is on geometry, not on how the end was found: a typed or grid
    end that lands on a bar's end still asks, which keeps S5's worry about an end that lands
    without snapping. It only skips asks whose answer would join nothing. **Measured**
    (`joint-sweep.mjs`, S5's gesture: a rail typed from `[-600, 0, 800]`, 61 pointer moves
    through open space 16 ms apart, then a rest on the post's end, three rounds): dry runs in the
    sweep 7, 13 and 6 before, 0, 0 and 0 after; at rest on `b1.b` one each, with the same preview
    ("will butt on b1 · cut 580 · b1 800 → 820").
19. **No material churn.** Neither change makes or changes a material: the preview draws DOM
    labels, and the arrangements are data. `view.spec`'s count of shader links per revision stays
    zero (measured: it passes).

## The built-in catalogs

20. **`/api/catalog` gains `builtins`**: every folder of `catalogs/` that is a catalog, in id
    order, named by the project or not, each `{ id, name, vendor?, items, bars, tslot }`
    (`tslot`: it sells T-slot profile, `alukit new`'s question, D-UX-7). Each is opened alone, as
    `alukit new`'s notice opens them. S2 asked for `profiles`; `bars` is the catalog index's own
    kind, and the app words it "profiles", as the start card does.
21. **Opened the first time `/api/catalog` is asked, once per server**: built-in catalogs ship with
    AluKit and do not change while it runs (a failed opening is not kept). **Measured** (load
    61): the first `/api/catalog` of a fresh server on `alukit new --catalog forseti` takes 100 to
    158 ms, of which the built-ins are about 40 to 57; later answers 1 to 5 ms.
22. **Project settings list the built-ins the project does not name**, each with its name, id,
    counts, whether it sells T-slot profile, and **Add**, which adds it to the form; saving is
    still one `setProject`. The typed field stays for a folder inside the project. The start
    card's "no catalog sells a profile" line keeps opening settings (S2's decision 11) and now
    says "pick a built-in catalog, or name a folder inside the project".
23. **No CLI command lists catalogs**, so there is no parity to add: `alukit new` names built-in
    ids, and `alukit catalog search` searches every built-in catalog by default.

## The docs

24. **The README and the guide** take S5's keys and tools text, the box frame, the command bar,
    the inspector and the corner inspector, the view's toggles and Project settings; the README's
    CLI table adds `problems`, `arrangements`, `add frame` and `do --dry-run`. **Every command they
    show was run** in a scratch folder (the home folder's paths moved there), with a server for the
    ones that need one: `serve` answered 200, the outputs, revisions, diffs (folder, `rev:`,
    `git:main:`, variants), lock updates, snapshots, the GLB and `skill install --dir` exited 0, and
    `order` on the cart exits 1, blocked, as both say. Two were wrong, and are fixed: the README's
    own-catalog example copied `test` alone, whose carriage clones a block in `ref-test`, so
    `catalog check` and `new` failed with `ref-unknown-catalog`; it now copies `ref-test` beside it
    and names it. And item 26.
25. **design.md §8 states the result**, marked *2.3*, and its changelog gains "UX redesign,
    integration". The stream notes stay where they are, beside the plan, as the detailed record:
    moving them to `docs/notes/` as the plan first named would break the links between them and
    from the plan, and the designer review reads them there.
26. **`addFrame` with no item refused at its first corner, "no bar end meets at that point"**
    (measured: `alukit add frame <dir> --size 1000,600,800` on the README's `alukit new --catalog
    forseti` project, which has no default bar). A bar may be written with no item, so the posts
    and rails were added, sectionless, and `autoConnect` found no ends. `addFrame` now refuses up
    front, code `item`, field `item`: "the frame's bars name no item, and defaults.bar.item is not
    set: give item, or set the project's default bar first" (`commands.test.ts`). The box frame
    form already asked for a profile first (read); this was the CLI's and an agent's path.

## Found by the gate

27. **A second tab on a warm server wired nothing after the tools (measured).** The first full
    gate failed `live.spec` and `presence.spec`: the second tab showed no step toast, every time
    (four of four runs alone). Its page threw "Cannot access … before initialization" in
    `createTools` (S5's `tools/wiring.ts`): the model subscription sat at the top of the function
    and `subscribe` calls at once when the model is already there, so its `refresh()` read the
    tool `handlers` declared 900 lines below. The throw ended `useWiring`'s effect at
    `connectTools()`, so the palette, the presence wiring and the rest never started. It needs the
    model to arrive before the viewport makes its viewer, which the smaller entry chunk made
    common in a second tab (inferred: the model request now starts 65 ms earlier, item 11); the
    order was wrong before. The subscription now comes after the handlers. `tools/wiring.test.ts`
    builds the tools on a stand-in viewer with the model already set, for Select, Draw and the box
    frame: it fails with the old order on exactly that error, and passes.

## Startup size, 2026-12-01

*Decisions 1 to 27 stay as the record of the pass that made them. These replace what 6, 7, 10 and
12 say of the limit, what loads later, `lazy()` and the chunks' test. Sizes are bytes on disk,
**measured** in builds of `main` (`1fd6794`) and of this change.*

28. **`main` had passed the limit of decision 6, and nothing failed.** Its entry chunk was 612,305
    bytes. The build gave two warnings, its advice on the size and an
    `INEFFECTIVE_DYNAMIC_IMPORT` for the project's schema, but a warning stops neither the gate nor
    CI. The cause is of 2026-11-28 (`78d7f97`; **read** in the history, that commit was not built):
    `tools/moves.ts` and `tools/wire/mirror.ts` took `taggedWords`, which only joins words, from
    `core/commands/copies.ts`. That module loads `doc.ts`, and with it the schema and Zod, so the
    page loaded them at startup, and the `import()` behind did-you-mean made no chunk of its own.
29. **Zod stays out of what the page loads at startup.** `taggedWords` is now in
    `core/commands/words.ts`, which imports nothing. The schema is a chunk of its own again
    (114,187 bytes), with no warning. That alone left the entry chunk 3 kB under the limit, so
    decision 31 followed: the build of that step printed 496.81 kB, and its exact size, 496,814
    bytes, is from a separate trial build of the same change. **`conventions.test.ts` walks what
    the page loads at startup**, with Vite's own parser: from `index.html`'s module script, every
    import, bare import and re-export that is not of types alone, through the app's `.ts` and
    `.tsx`. It fails, with the import path, if one of those modules imports Zod itself, if one is
    also what an `import()` of theirs names (a module that is to load later), or if one is a `.tsx`
    component of `src/ui/inspector/` or a folder in it, other than the shell's `Inspector.tsx` and
    `Delete.tsx`. It does not see Zod brought in by another package (it names the packages and
    does not walk them), what `new URL(…, import.meta.url)` or `import.meta.glob` would bring in,
    or an `import()` inside a module that loads later; nor does it check the fields' `.ts`
    modules. Each form an import takes has a control, and a real build agrees with each: under
    `verbatimModuleSyntax`, `import { type A } from` loads its module, and
    `export { type A } from` does not.
30. **A build fails if a JavaScript file is over 500,000 bytes**, naming each one and its size
    (`src/build/chunk-limit.ts`, a Vite plugin in `vite.config.ts`). So `pnpm build` fails locally,
    in the gate and in both of CI's jobs. Exactly 500,000 passes. It reads the size of each file
    on the disk in a `writeBundle` hook ordered `post`, so it counts bytes, after minifying and
    after what the hooks that run before it change, a plugin's that writes after an `await` too.
    Rolldown 1.3.3 runs the plugins' `writeBundle` hooks one at a time and waits for each: its
    types say that hooks "always work as `sequential: true`", an option it keeps only for Rollup's
    sake (**read**), and a test whose plugin, listed after the limit with a hook of no order,
    appends a byte after an `await` shows the limit counting it, and starting after it
    (**measured**). A `post` hook of a plugin listed after the limit would run after it: hooks go
    `pre`, then those of no order, then `post`, each in the plugins' order, as Vite's own sorting
    does (**read**; that Rolldown's native code sorts the same is **inferred**). Vite lists its own
    build plugins after the user's `post` ones (**read**). None of its JavaScript plugins has a
    `writeBundle` hook (**read**); its native ones (the manifest, the size report, import analysis
    and the load fallback) cannot be read here, and that none of them writes a file there is
    **inferred**. Nothing turns it off: it goes by Vite's command, so it is on for a build in any
    mode, and an unminified build, or one with its source maps inline, is held to the same limit.
    The dev server and Vitest do not have it, since neither writes a bundle. **Vite's own advice
    stays**, at its default. It starts at the same size, 500,001 bytes, and counts bytes too, but
    it is a warning, and an unminified file of 600,000 bytes gets none (all measured). With the old
    import put back, `index` was 546,949 bytes and `pnpm build` failed (measured). It fails after
    writing `dist/`, so what is there is the build that failed.
31. **The inspector is in two parts, and its fields load after the first draw.** The shell
    (`Inspector.tsx`) stays in the entry chunk: what is selected, its actions (and so their keys,
    menu entries and help), its problems, Delete's dialog and the project panel. A lazy inspector
    would leave those actions, and Delete's key, missing until it loaded. The fields, the derived
    values and the item are one chunk, whose one entry is `SelectedFields.tsx`. The two helpers
    the startup code took from them moved out (`readOnly`, `anchorWords`). All else they share
    with the app was already in the entry chunk, so theirs imports only that one, and needs no
    shared chunk.
    - **Sizes.** The entry chunk is 433,651 bytes (it was 612,305) and the fields 67,920. The page
      loads 1,055,173 bytes of JavaScript at startup (it was 1,233,827), by the built `index.html`
      and the chunks' static imports. All the JavaScript is 1,338,313 bytes (it was 1,334,761).
      These are of `main`'s final tree (that of `dd66346`), measured on 2026-12-02. The sizes
      first given here came from a build before this change's last two rounds.
    - **When.** The chunk is asked for once a frame has drawn the model (`modelDrawn`, from the
      viewer's `modelFrame`), and not before, unless something is selected first and needs it.
      `chunks.spec.ts` holds every animation frame. It checks that only `index`, `three` and
      `three-core` were asked for with the model there and not drawn, then, with the frames let
      go, that exactly the fields' chunk joined them. Asked for when the inspector mounts, or when
      the model arrives, it fails (measured).
    - **Until it arrives**, the fields' place is empty and has `aria-busy`. It keeps its position
      as they arrive: it has the top margin of the `h3` that each body starts with, and the two
      collapse into one. The right column keeps room for its scrollbar, where one takes any
      (`scrollbar-gutter: stable`). The rule is the column's alone (`.main > .right`): a table's
      right-aligned heads have the class `right` too, and under scrollbars 15 px wide the room
      moved them up to 15 px off their numbers (**measured**; 0 now). Nothing above the fields
      moves or is made again, so neither the focus nor a press on it is lost.
    - **An action asked for meanwhile** opens its field or form when the fields arrive, but takes
      the focus from nobody who is typing elsewhere by then (`focusAsked`); after Try again,
      decision 32 says where the focus goes. A form takes the focus as it opens, and only then.
      Split's took it on every render, as it does on `main` (**read**), so a revision took it from
      another field being typed in (**measured** on this branch before the fix). Edit, Change
      connector, Replace and a bar's joints are dropped if the selection has changed by then, so
      they cannot open later. Split and Add a hole stay open on their bar until they are closed, as
      before.
32. **A part that does not load offers Try again** (`lazy()`), beside the advice to reload the
    page, both off the edge of what holds them, so that the button's focus ring shows whole. A part
    still shows nothing on its first load. A request made ahead (`preload()`) that fails shows
    nothing, and the part asks again when it is shown.
    - **The button** says that it is trying, and keeps the focus through a retry and another
      failure. It is never `disabled`, which would drop the focus. Both its labels are laid out, so
      it keeps its size and nothing beside it moves.
    - **The focus never goes to a control** of a part that does not take it itself, since Enter,
      still held down or pressed again, would act on it. An earlier version, never merged, focused
      the part's first control: Enter held on Try again opened and submitted a bar's Split form
      (the form refused it), and in the corner inspector it selected a bar (**measured**). Once
      the part loads, if the button still has the focus, it goes to the part's first heading that
      shows, if no control that Tab stops at comes before it in the part. Otherwise it goes to the
      nearest element around the part that takes up room. Either can have the focus only while it
      does. If the focus has gone elsewhere meanwhile, it stays there.
    - **What an action asked for while the part did not load** (Split, Add a hole, a bar's joints,
      Edit or Change connector) opens when the part comes, but after Try again its control does not
      take the focus. Before this, Enter held on Try again submitted Split's and a hole's forms
      nine times each, clicked a joint's chip (`c1`), and moved the focus into a connection's field
      (**measured**). If Try again still has the focus, the focus goes by
      the rule above, counted back from that control: to the last heading before it, if no Tab stop
      comes between them; otherwise to the nearest element around it, within what held Try again,
      that takes up room, is no control, and holds no Tab stop before it, with the inner ring and
      only while it has the focus. One Tab then reaches the control. It is one rule, in
      `focusAsked` (`focusOnArrival`, `lazy.tsx`), with no case for any action. Where nothing
      qualifies, the part's own place is used; none of these needs it (**read**). Split's field
      and a hole's distance are each in a `<label>`, which so has the focus: Enter held on it, and
      Enter and Space pressed on it after, neither click it, move the focus into its field, nor
      submit (**measured**, Chromium 159.0.8154.6). A joint's first chip is in its list of chips,
      and a connection's first field in its cell. If the focus had
      gone on from Try again by the time the part came, nothing the part opens takes it, and it
      stays where it is. A late load that no press asked for keeps decision 31's rule. A part that
      came and went before its own effects ran (the fields, as the selection changed at once)
      stayed coming for the rest of the session, so Split, Add a hole, Edit, Change connector and
      a bar's joints took the focus no more until a reload or another such load (**read**;
      **measured** for Split). It now stops coming as it unmounts too, in a layout effect's
      cleanup: Preact runs that as it unmounts, and runs no passive effect of a part that has
      unmounted (**read**).
    - **Which controls Tab stops at** is read from the page (`isTabStop`, `src/ui/tab-stop.ts`),
      and nothing is focused to find out. `tab-stop.spec.ts` compares it with where Chromium's Tab
      really goes, for 25 kinds of element. Radio buttons are each taken alone. A known gap: Tab
      also stops at a scrollable area with nothing focusable in it, whose `tabIndex` is -1
      (**measured**, 159.0.8154.6); no part measured had one (the cart, 1280 × 800). Editable
      content and media with controls were not checked; no part that loads later has either
      (**read**).
    - **Tab then goes to the part's first control** (**measured** for every part but Settings). The
      fields, the corner inspector and Records start with a heading, which has the focus. BOM,
      Machining, Order & costs and Problems have a control, Selection only, before their first
      heading, so their panel has it. Machining and Order & costs have no control or heading
      until their numbers come, and then replace all they show: their panel outlives that. Until
      then, Tab leaves the page; after, if the panel still has the focus, Tab goes to Selection
      only. A part with nothing to show, such as the fields of a pattern's copy of a connection
      with no connector records, has no control and takes up no room, so the inspector's panel
      has the focus. Tab then goes to the shell's Leave out button, which is before the fields'
      place and no part of them. A copy that has connector records shows them under a
      "Connectors" `h3` since the butt connectors' merge (decision 33), so that heading has the
      focus, as a part's first heading does, and Tab goes on from there (**read**, from the rule;
      no test covers it). The test of this case uses the cart, whose copies name no connector
      (**read**).
    - **A modal dialog is the exception.** Settings takes the focus whenever it opens, even from
      where it has gone meanwhile, to its own choice of field, and gives it back when it closes.
      After Try again, which has gone by the time the dialog opens, that is to what had the focus
      when the part was first shown (`ShownFrom`). Before that, closing Settings after a retry
      left the focus nowhere, and the next Tab did not bring it back to the page (measured).
    - **Left as found: Enter held on Settings' own button** opens and closes it in turn. In the
      name, which has the focus as it opens, Enter saves the form, which nothing has changed, so
      it closes; the button then has the focus, and the next Enter opens it again. **Measured** on
      `main` (`1fd6794`, Chromium 159.0.8154.6; a fresh press, then repeats, two frames apart),
      for a first opening and for one opened before: nothing was sent, and the project did not
      change. After Try again, the same goes on from the open dialog. Its test allows those steps
      alone, in that order, with nothing sent and no change to the project.
    - **Left for `main`: Enter and Space reach the active tool from all but a field** (`routeKey`,
      `src/ui/keys.ts`, **read**), so in Draw, with something selected, Enter held after a Try
      again load reaches the tool from the heading, label, cell or holder that has the focus, as it
      does from any focused button on `main` and from Try again itself; it is an older matter, to
      be fixed on `main` apart. The tests of Try again run in Select, the tool the app starts in
      (**read**).
    - **What is announced: each failure a person sees, once.** One that nobody pressed Try again
      for is an alert where the part would be, as before: on the part's first showing, or when the
      part mounts again (the fields, as the selection changes) and asks again on its own. What
      comes of a request that a Try again press asked for, or joined while it was on its way, is
      said only in a live region with no visible space that is on the page from the start
      (`LazyStatus`, beside the status bar's): that the part still did not load, or that it has
      loaded. A failure already shown when the part mounts again is not said again; it shows on,
      with "Trying again…" while the part asks, and a request the part makes on its own that loads
      says nothing. An earlier version of this branch said that failure again as an alert, its own
      new failure in the status as well, and "has loaded" for a load nobody pressed for
      (**measured**). The live region is not the toasts', where a toast on show would keep these
      words out, or be said again after them. A first version had a line before the part take the
      focus and say so; while it had the focus it covered the part's first heading and buttons.
    - **Chromium fetches a module again after its `import()` failed, from the same address**, with
      no query added to it (measured, 159.0.8154.6: a refused request, a 503, a failed
      `modulepreload`, and a chunk that another imports). **No other browser was checked**, nor any
      screen reader; the advice to reload is for a browser that keeps the failure.
      `tests/e2e/lazy.spec.ts` holds, fails and answers the requests for each chunk, and covers
      every lazy part, by keyboard. For the fields, Settings and the corner inspector it also
      checks, at the usual size, with the text doubled and in a narrow window, that nothing is
      moved or covered.
33. **The butt connectors' merge of this change (2026-12-02) keeps its size, and splits
    nothing.** Sizes are bytes on disk, **measured** in builds of `main`'s final tree (that of
    `dd66346`), of the merge, and of the branch after `clearSides` moved (below), on the same
    day.
    - **Sizes, after the move.** The entry chunk is 463,805 bytes (433,651 on `main`), so 36,195
      under decision 30's limit. The page loads 1,085,354 bytes of JavaScript at startup
      (1,055,173), and all the JavaScript is 1,381,584 bytes in 14 files (1,338,313, also 14).
      The fields' chunk is 80,616 bytes (67,920). It now holds a butt's connector rows
      (`ConnectorRows.tsx`) and a pattern copy's (`CopyConnectors`). The latter were in the
      shell on the branch, and moved into `SelectedFields.tsx` for decision 31: first in a
      copy's fields, after the shell's own body as before, and starting with an `h3`. Every
      chunk:

      | Chunk | `main` | The merge | After the move |
      |---|---:|---:|---:|
      | `index` (the entry) | 433,651 | 465,381 | 463,805 |
      | `three` | 397,337 | 397,361 | 397,361 |
      | `three-core` | 224,185 | 224,188 | 224,188 |
      | `schema` | 114,187 | 114,585 | 114,585 |
      | `SelectedFields` (the fields) | 67,920 | 80,607 | 80,616 |
      | `SKILL` | 51,000 | 51,083 | 51,083 |
      | `CornerInspector` | 12,546 | 10,921 | 12,458 |
      | `OrderCosts` | 12,047 | 12,047 | 12,047 |
      | `Settings` | 10,387 | 10,387 | 10,387 |
      | `Machining` | 4,225 | 4,225 | 4,225 |
      | `Records` | 3,611 | 3,611 | 3,611 |
      | `OpenItems` | 2,767 | 2,767 | 2,767 |
      | `ProblemsSheet` | 2,485 | 2,485 | 2,485 |
      | `Bom` | 1,966 | 1,966 | 1,966 |
      | At startup (`index`, `three`, `three-core`) | 1,055,173 | 1,086,930 | 1,085,354 |
      | All | 1,338,313 | 1,381,614 | 1,381,584 |

      `main`'s `three` and `three-core` are the sizes its measuring build recorded, which equal
      the files on disk in the branch's builds. The last seven were the same size on `main` as in
      the merge, but `main`'s total is one byte less than its rows add up to, 1,338,314; which
      file that byte is in was not looked for. Against `main`, all the JavaScript grew by 43,271
      bytes after the move: the entry chunk's 30,154, the fields' 12,696, `schema`'s 398,
      `SKILL`'s 83, `three`'s 24 and `three-core`'s 3, less the corner inspector's 88. Those add
      up to 43,270, the byte above.
    - **`clearSides` moved, so the corner batches left startup again.** In the merge, the end
      edits (`inspector/endEdits.ts`, which the page loads at startup through `tools/wiring.ts →
      wire/ends.ts`) imported `clearSides` from `core/corners/batch.ts`. On `main`, only
      `inspector/arrangements.ts` imports `batch.ts`, and it loads with the corner inspector. So
      the merge brought `batch.ts` into the entry chunk and out of the corner inspector's, which
      was 1,625 bytes smaller (**read** and **measured**). `clearSides`, with the two readers of a
      written connection it needs (`isObject` and `endsOf`), is now `core/corners/sides.ts`'s,
      which imports nothing; `batch.ts` and the end edits import them from there, and none is
      copied ([contracts.md](contracts.md), "Moved"). After the move, `batch.ts` (3,452
      characters, as counted below) is out of the entry chunk and `sides.ts` (698) is in it; the
      entry chunk is 1,576 bytes smaller, and the corner inspector's is back to 12,458 bytes
      (**measured**). That is 88 under `main`'s, as `isObject` and `endsOf` now come to it from
      the entry chunk (**inferred**). The fields' chunk is 9 bytes larger than in the merge; why
      was not looked at.
    - **No Zod.** `num` and `isValuedObject`, which only read a valued field, moved from
      `catalog/schema/common.ts`, which loads Zod, to `catalog/schema/valued.ts`, which imports
      types alone. Every import follows, and none is copied. With the old import put back, the
      walk of decision 29 fails, naming `CatalogOverlay.tsx → catalog/picture.ts → mesh/figure.ts
      → core/connector-shape.ts → catalog/schema/common.ts → zod` (**measured**).
    - **Where the entry chunk's 30,154 bytes come from, after the move.** Measured with
      Rolldown's `renderedLength` for each module of the entry chunk, which a separate build
      config read in a `generateBundle` hook. It counts the characters of a module's code before
      minifying (**read** in Rolldown 1.3.3's types, "`code.length`"; **measured** in the merge's
      build: `scene.ts` alone has 1,754 newlines there, and the whole chunk 14), so it gives
      shares, not bytes. Its sum grew by 45,113 characters. The 22 modules that are new or grew
      by more than 200 add 48,080, and the other 164 lost 2,967. Of those 48,080, by reading
      where each is used:
      - **52.3% is what the first draw needs, at most:** the connector layer, its meshes, the
        scene's, the picker's and the materials' part. The scene makes the layer at startup and
        gives it each model (`scene.ts:503`, `:1081`), and the layer primes its shader programs
        even with no connectors (`viewer/connectors.ts:256`). The share is by whole modules:
        what `scene.ts`, `pick.ts` and `connector-shape.ts` gained is counted whole, so it
        overstates what the first draw needs.
      - **12.8% is the pointer label** (`viewport/pointer-label.ts`, 6,170 characters), a new
        module, and startup code: its listener (`Viewport.tsx:188`) and its hooks
        (`CommandBar.tsx:61`, `Overlays.tsx:89`) run from startup (**read**).
      - **0.7% is the view's Connectors toggle.**
      - **34.2% is reached only later:** the hover words, the tools (Move, Rotate, Draw, an end's
        pick and its edits, with `corners/sides.ts`), the catalog overlay's pictures, and fitting
        to a selection.
      - In the merge, before the move, the shares were 49.5%, 0.6% and 49.9%, the pointer label
        and `batch.ts` counted in the last. An earlier version of this decision said that last
        half was all the connector part of modules that `main` itself loads at startup, and so
        did the merge's commit message: neither `pointer-label.ts` nor `batch.ts` is (**read**).
    - **Why nothing was split.** Of the part reached only later, all but `sides.ts` (698
      characters, which holds only what the end edits need) is the connector part of modules
      that `main` itself loads at startup. Loading them later would change `main`'s own code,
      outside connectors, and would raise the question decision 31 answered for the inspector:
      actions and keys are registered at startup. That is a change of its own, for `main`. The
      pointer label stays at startup because it is the label by the pointer, for hovering and
      for the tools, which has to answer at once. All of it stays under decision 30's limit.
    - **Left for `main`.** The first to look at for loading later are the catalog overlay, which
      renders nothing while it is closed (`CatalogOverlay.tsx:262`, **read**), and the tools.
      What loading either later would save has not been measured as a whole.

## Left as found

- **S4's stopgaps for BE-3** (`problems/source.ts`'s `fromCheck`, `OrderCosts.tsx`'s `fixesFor`):
  S2.6 now fills `store.problems` every revision (read), so they serve only until the answer for a
  revision arrives. Removing them changes what the Problems list shows in that moment, a flow the
  designer review is looking at; not an item of this pass.
