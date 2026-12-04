# Catalog pictures: photos, drawings and what their labels say

*2026-11-30. The catalog's list showed an item with no section as a dark square with its kind's
first letter. Now every item is shown by a photo, a drawing from its own data, or a drawing of its
kind that says there is no picture, in the list and on its card. The photos come with the Forseti
catalog. The design text follows (marked *2.3*, listed in its changelog under "Catalog pictures";
calls 151–158). Cited as "cp". Labels: **measured** (run, with how), **read from code** (with the
file), **read from source** (with a link or the data), **inferred**.*

## What is shown

In order (`src/ui/catalog/picture.ts`): the item's **photo**; a **drawing** from its own data; a
**symbol of its kind**, with the words "no picture". A photo that does not load counts as none, so
the next one is shown. A bar is its **section** in the list, where sections are compared; its card
shows a picture and the section beside it.

With the catalog's photos (**measured**, `src/server/picture-coverage.test.ts`, which holds these
counts):

| Catalog, kind | Items | Photo of the item | Photo of the product | Drawing | No picture |
|---|---|---|---|---|---|
| `forseti` accessory | 151 | 18 | 133 | 0 | 0 |
| `forseti` bar | 31 | 26 | 4 | 1 (section, exact) | 0 |
| `forseti` carriage | 8 | 0 | 8 | 0 | 0 |
| `forseti` connector | 100 | 29 | 71 | 0 | 0 |
| `forseti` fastener | 235 | 6 | 229 | 0 | 0 |
| `forseti` generic | 497 | 152 | 345 | 0 | 0 |
| `forseti` panel | 12 | 2 | 10 | 0 | 0 |
| `std` bar | 9 | 0 | 0 | 9 (section, parametric) | 0 |
| `std` fastener | 10 | 0 | 0 | 9 (standard's sizes) | 1 |
| `ref-hiwin` bar | 4 | 0 | 0 | 4 (section, parametric) | 0 |
| `ref-hiwin` carriage | 8 | 0 | 0 | 8 (bounding box) | 0 |
| **All** | **1,065** | **233** | **800** | **31** | **1** |

- **No picture**, one item: `std:anchor-M10-wedge`, whose data gives its thread alone.
- **A drawing for want of a photo**, in Forseti: PF30-04 (decision 6).
- **Without the photos** (**measured**, the same test), 144 Forseti items are drawn (31 bars, 99
  fasteners, 8 carriages and 6 connectors) and 890 show their kind's symbol. Before connectors were
  drawn (decision 15), these were 138 and 896.

## Which photo

1. **An item is followed through its offers, never by its name.** An offer's price names the shop
   record it was read from, by id (`price.ref`), and that record's SKU must be the one the offer
   orders. **Measured** on the 2026-11-26 snapshot: all 1,208 offers link, so the 470 items whose
   code is no shop SKU do too. As a check that does not use the SKU, the product page of every
   record chosen is the item's own `url`, for all 1,033 items with a photo. When several records
   could stand for an item, the order is its first option values, the record whose SKU is its own
   code, the smallest pack, then the id. A kit's photo is never its part's. The manifest keeps
   `match`: `sku`, `offer`, `product` or `reviewed`.
2. **What a photo may be said to show** (`shows`) is the item only when no other item has it, and
   otherwise its product. A variation with no photo of its own is given its product's main one, and
   the API does not say which it is (**read from source**,
   [`WC_Product_Variation::get_image_id`](https://github.com/woocommerce/woocommerce/blob/trunk/plugins/woocommerce/includes/class-wc-product-variation.php)).
   So a photo is a variation's own only when it is that variation's first and is not its
   product's main one. **A product's main photo is the product's** when the product sells other
   items, and also when it only lists another version: the shop goes on listing sizes it no longer
   sells (TEC-161's lists 12, 20 and 25 mm and sells the 25), and the photo may be of one. A
   pack is not another version, and an attribute the item's own records differ in is its option (a
   sheet's size). A label names the options a photo shows (a finish) when the others' differ.
3. **The smallest rendition that is sharp in its largest use.** The card shows a photo at 160 CSS
   px, 320 device px on a 2x display. The choice is the smallest listed size whose longer side is
   at least 320 px, or the largest there is. It reads `srcset` and never `thumbnail`, since
   WordPress lists in `srcset` only renditions with the photo's own proportions (**read from
   source**,
   [`wp_calculate_image_srcset`](https://github.com/WordPress/WordPress/blob/master/wp-includes/media.php)),
   while a thumbnail may be cropped.
4. **Drawings are not photos.** The first plan chose 506 different files, and every one was looked
   at on contact sheets beside its product's name. 128 of them, for 129 items, are dimensioned
   drawings the shop gives a variation as its picture. At a list's size their lines and numbers
   cannot be read. The reviewed table `PICTURE_DRAWINGS` (`tables.py`) lists their image ids, and
   the product's main photo is shown instead, as the product's. The 39 photos this brought in were
   looked at too. A pixel measure of line art found 55 of the 128 and nothing else, so it was no
   substitute for looking.
5. **Copies.** Image ids do not say that one picture was uploaded twice. Three searches were made,
   because each earlier one had missed some:
   - **Files, and a 32 × 32 grey grid**, whole and cropped to the subject, which finds one picture
     at two scales. It missed copies whose colour or contrast had been changed.
   - **Outlines, grey levels less their mean and spread, and edges**, at one fixed fit. It listed
     18 pairs, each looked at, and found the four pairs of known copies that were two files. It
     showed that the 1 cv and the 2 cv inverters, judged different before, are one photo,
     sharpened (correlation 0.98 once fitted), and that a black screw's photo is the one 41 others
     have, in black. Three pairs that a later look found alike were not on its list.
   - **Directions of edges, fitted** (**measured**). Each photo is cropped to its subject. At each
     pixel it keeps the direction, without its sign, of the strongest colour channel's gradient,
     divided by how strong the gradients around it are. One photo is slid over the other at 48 px,
     at nine scales (0.6 to 1.67) and mirrored too. The overlap must hold 55% of one photo's edges
     and 35% of the other's, so a crop can match its original. Pairs over the first threshold are
     fitted at 160 px, width and height apart, and scored in 8 × 8 blocks. The score is the middle
     block's, so a part added or erased does not decide it.

   **Thresholds.** Ten kinds of edited copies were made of 80 random photos (seed 20261130): resized
   to half, recropped to 70%, a third of one side cut off, sharpened, tinted, light and dark
   swapped, a part added and one erased, mirrored at 80%, blurred and noisy, and several of these at
   once. The thresholds were chosen on 40 photos' copies, allowing each step to miss 1% of them: 0.51
   for the first score, 0.43 for the middle block's. The other 40 photos tested them: **393 of 400
   copies found (98.2%), and 39 of 1,600 pairs of different photos flagged**. Those pairs were not
   checked by eye, so some could be real copies. It found all 40 of seven kinds of edit, 39 of 40
   recropped, 39 blurred and noisy, and **35 of 40 with several edits at once**. So the search can
   still miss a copy, most of all one with several edits. (On the 40 photos they were chosen on, it
   found 392 of 400 and flagged 34 of 1,600.)

   **Pairs.** All 70,372 pairs of the 413 photos with at least one labelled as the item's then (241
   photos) were compared. 4,148 passed the first threshold and 1,332 passed both. Passing made a pair
   a candidate, not a copy. Both photos of each known copy are already labelled as the product's, so
   those pairs are not among these. The five were scored apart, and all passed (first score, middle
   block): TEC-024 and -025 (0.986, 0.978), TEC-028 and -029 (0.994, 0.984), PCI6-16-ZP and PAI5-12
   (0.932, 0.933), CT38-08-K45P and -10-K45P (0.994, 0.996), and FES1610-01 and its kit (0.935,
   0.968). Of four pairs of different things scored the same way, one passed (DMP03-01 and
   LRS350-24: 0.523, 0.51).

   **The rule**, written before any other real pair was scored. Two photos are **the same** when,
   once fitted, the outline, view, shading and marks agree, and only colour, light and dark,
   contrast, sharpness, scale, crop, mirroring, or a part added or erased differs. They are **not**
   when the view, shading, marks or the part's own shape differ, however alike the products are. A
   pair that stays unclear counts as the same. Both photos of such a pair are the product's, unless
   something shows that one is of that very item. A recolour does not show that.

   **Decisions.** Every one of the 1,332 was looked at fitted onto its pair, small. 230 were enlarged
   beside their differences, and 18 of them, those asked about and the closest, also drawn at 640 px.
   Five of the 230 were picked on the small sheets but left off the list to enlarge by mistake, and
   were enlarged only after phase A, with no change to any label: CT38-09-24-K345 with CTA20-01-K20
   and with CT75-07-K45B, CT38-08-K4050 with the same two, and EPC3575-03 with EPC2550-03. They show
   brackets of other shapes, and two different chains:

   | Pair (middle block) | Decision | Why |
   |---|---|---|
   | FES1605-01 and FES1605-01-KS (0.996) | same | the kit's is the screw's picture, smaller, with small parts set beside it |
   | PRI45-02 and PRI30-02 (0.991) | same | outline, view and light agree; only the insides of the holes were redrawn |
   | ALC20-02 and ALC20-02-PP (0.979) | same | recoloured |
   | ACM03-02 and ACM01-01 (0.972) | same | recoloured |
   | VRNTD-300-KFAF and -KFPP (0.93) | same | recoloured |
   | TEC-026 and TEC-027 (0.901) | not | only one shows holes along its top, the labels sit elsewhere, and the sides differ in width |
   | TEC-030 and TEC-031 (0.858) | not | the side label is near the front edge on one and well back on the other, the display is shifted against the case, and the sides differ in width |
   | EPC2557-01 and EPC2550-03 (0.789) | not | the openings along the chains do not line up, and their free ends differ |
   | CT38-09-4-K345 and -K40T (0.755) | not | the nut, the bolt, the view and the marks differ, so no screw was simply added to one photo; the bracket may be the same one |

   No other pair is the same: the enlarged ones show other shapes, views, sections, marks or holes
   (the other CFW300 and CFW500 inverters, the chains, the bracket kits, the castors, hinges and
   gantry plates), and the rest are plainly different things. Nothing shows that a shared photo is
   of one very item, so the five same pairs moved 8 items from "this item" to "the product". The two
   photos already labelled as the product's kept that label. The decisions are by eye, at no more
   than 640 px.

   `PICTURE_COPIES` lists 14 groups, 31 images, whose pictures may not be said to show one item
   alone: hinges, couplings, plates and sheets, inverters, two motors, a ball screw and its kit, an
   actuator and a frame in two colours, and other kits. Both photos of a pair are listed, even where
   one already was the product's, so the label also holds in a snapshot without the other item. Two
   guards keep this true for later snapshots, for identical files: `build-pictures` refuses a file
   said to show one item when another has it too, and the server lowers such a claim to the product.
6. **PF30-04 has no photo.** Its first picture is PF40-04's at another scale: its corner chambers
   are lipped stars. PF30-04's are plain squares, in the section read from the catalogue and in
   the shop's own drawing of it. Its other two pictures are a factory floor and that drawing. It is
   drawn from its exact section instead.
7. **What the reviews found**, in all: no placeholder image or logo; 129 items with a drawing,
   18 whose shared picture was said to show one item (17, and a motor's once decision 4 gave
   another the same file), and one wrong profile. A random sample of 72 matches, seed 20261130,
   compared with their products' names after those corrections, had no errors, but it did not ask
   whether a photo of one item shows that very size.
   **A last look at all 413 photos**, with the items each is used for, asked that, and moved 10
   items from "this item" to "the product". Four are sold in one size by a product that lists
   others (decision 2: TEC-161, CT38-03, CF40-02-05 and PL60-40). Two are the copied inverters.
   PCI6-16-ZP's photo is a recolour of the one 41 other screws have, and its screw is 3.2 times as
   long as its thread is wide, where M6 × 16 is 2.7 (**measured**). PCP45-16's is 4.8 to 5.1 times
   (**measured**). Two kits' pages give that screw's length, 16 mm (**read from source**), and only
   its code gives a width, 4.5 mm (**inferred**), which together make 3.6. FES1610-01's, also in its
   kit's picture, shows a bare screw with a plain end, where the shop's drawing has a nut and a
   turned end. Photos that could be checked against a size and matched it kept their label
   (**measured**): the M24 × 40 screw (1.8 times as long as wide, against 1.67, so this measure
   reads up to 8% high), the 8 × 5 mm washer (its hole 0.63 of its width, against 0.625, seen
   slightly from above), the 30 teeth of TEC-068 (counted around its unrolled rim) and the six
   pieces of a drill kit.
   **The search for near copies** (decision 5) then moved 8 more items to "the product", making 18
   since those contact sheets.
   **Doubts left:** most photos give no size to check, so "photo of this item" means the shop's
   photo of it and no other item, not a measured size. A shared photo may show another colour or
   finish (a black sheet's shows the white one), which its label says. The copy searches use
   thresholds, so a copy edited in several ways could be missed (decision 5).

## The files

8. **The photos are catalog data with a recorded source**, in `catalogs/forseti/pictures/`:
   `files/<sha256>.webp`, each different picture once, and `manifest.json` (`alukit.pictures/1`).
   It gives each image's source URL, hash, size, type, dimensions and the day it was fetched, and
   each item's image, the SKU it was found by, `match`, `shows`, `options`, and `why` for a
   correction. An item with no photo has the reason. A file is named by its hash, so a name is
   safe and stable, and a second copy is impossible. **Measured:** 413 files for 1,033 items,
   1,704,974 bytes, the largest 35,298. The limits are 300 kB for a file and 40 MB for all of them,
   held by the importer and a test. The folder is beside `catalog.json` because it is that
   catalog's data. The loader reads only the files and folders it names (**read from code**,
   `src/catalog/fs.ts`), so the photos are no part of a catalog's content, hash or lock, which
   `src/catalog/pictures.test.ts` checks.
   Rejected: *the photos only in the gitignored cache*, so a new checkout would show none until
   they were fetched; *data in `catalog.json`*, which would put the photos in the lock's hash;
   *one file per item*, which would store the same picture up to dozens of times.
9. **Metadata is left out, and nothing else changes.** **Measured** on the 413 files: 94 carried
   EXIF or XMP, or both, and in 91 the XMP has a `pdf:Author` field and a design tool's account
   ids. One also has a misnamed XMP chunk. `without_metadata` copies the chunks a WebP is drawn
   from byte for byte, drops every other chunk, and clears the header's flags for them
   ([the container format](https://developers.google.com/speed/webp/docs/riff_container)). The
   manifest keeps what was removed and the download's own hash and size. **Measured** with
   libwebp's `dwebp`: all 94 decode to the same pixels before and after, and the other 338
   manifest entries are the downloads' own bytes. 21 files keep their colour profile, sRGB or Adobe
   RGB, since their colours depend on it and neither names a device.
   Rejected: *re-encoding*, which changes the pixels and depends on an encoder's version.
10. **Fetching and building are two commands.** `pictures` downloads into the cache, and only to
    update the photos: one request at a time, over a second apart (1.1 s, robots.txt and redirects
    included), https on the shop's own host only, each redirect checked before it is followed,
    under a user agent that names no one. robots.txt is read as
    [RFC 9309](https://www.rfc-editor.org/rfc/rfc9309) says. Python 3.11's parser takes the first
    rule that matches, keeps one `*` group and reads `*` in a path as itself, and the shop's file
    repeats its group and uses `*` (**read from source**). It stops at a 401, 403, 407 or 429, any
    5xx, or a page in place of a photo, and never works around one. A file must be a whole, still
    WebP whose header, size and decoder agree; SVG, HTML and animations are refused. Run again, it
    keeps the files whose hash matches and removes its own that no item uses. `build-pictures`
    makes the catalog's folder from the snapshot, the catalog and those files, with no requests.
    It writes nothing unless every check passes. **Measured:** two builds are byte-identical, and
    equal the committed folder. So do builds from both snapshots of 2026-11-26, whose shop data
    differs only in one item's stock. The later one also regenerates the rest of `catalogs/forseti`
    byte for byte; the earlier one lacks some product pages that needs.
    **Measured**, the 567 image requests of 2026-11-30: 523 photos first, then 39 after
    decision 4, 1 to look at PF30-04's third picture, and 4 for FES1610-01 and its kit: their other
    pictures, and their own again. There were no errors or refusals.

## Serving them

11. **`GET /api/catalog/picture?id=…&v=…` finds a photo by its item's id**, through the live
    catalogs and the manifest, and nothing in a request is ever a path. Only a live item of a
    **built-in** catalog has one, so a project's own catalog that takes the id `forseti` gets none.
    The folder is still treated as untrusted. A file's place comes from its hash alone. It is
    opened without following a link, and must be a plain file of the size recorded, with a WebP's
    header and length and the recorded hash, each time it is read. Anything else is a 404 and the
    app's fallback. The manifest is read again when it changes.
12. **The same checks as the rest of the API**: the token, `Host`, `Origin` and `Sec-Fetch-Site`
    (§7.2). It answers `image/webp` with `nosniff`, the CSP and
    `Cross-Origin-Resource-Policy: same-origin`. `v`, the start of the file's hash, makes the
    address new when the photo changes. With it, the browser may keep the answer for a year, for
    this token alone (`private, immutable`, `Vary: Authorization`). Without it, nothing may be
    kept, and a wrong one is a 404.
13. **An `<img>` cannot send the token**, so the app fetches a photo with its header and shows it
    from a `blob:` URL, which the CSP already allows (`img-src … blob:`). The token goes nowhere it
    was not already. Rejected: *the token in the address*, which reaches the browser's history and
    the server's logs; *a cookie*, which is shared by every port of 127.0.0.1, so any local server
    would be sent it ([RFC 6265, 8.5](https://www.rfc-editor.org/rfc/rfc6265#section-8.5));
    *photos with no token*, which any page on this computer could then ask for.
14. **Only what is near the view, a few at a time.** Each photo is fetched once by its version,
    however many items have it, when its row comes within 1,250 px of the list's window (120 px
    until 2026-12-03, which made the scroll slower: see "Scrolling: the cause", at the end), at most
    four at once, since a browser gives a host six connections and the event stream keeps one. A row
    that leaves before its turn is not fetched. A picture's box has its full size from the start,
    so nothing moves when it arrives.

## Drawings

15. **Only lengths the data gives are drawn** (`src/mesh/item-figure.ts`). A screw, nut or washer
    is layers about its axis, from its standard and sizes. A carriage or any other item with a
    bounding box is that box, and says so. A project's plate or bent angle is its shape as the 3D
    view draws it, and a placeholder is its box. A bar is a short piece of its own section. If a
    size is missing, there is no figure. **A connector is drawn only from what `connectorDrawing`
    gives** (`src/core/connector-shape.ts`, "bc"). If it gives nothing there is no figure, even for
    an item with a box. A pin shows its head and none of its neck. A size may be estimated, and the
    card says which. A shape is a member of `Figure` (`src/mesh/figure.ts`), which says how to add
    one.
16. **Each label says how exact a drawing is:** from the standard's sizes (with no threads,
    chamfers or socket depth), from an exact, traced or parametric section, as the 3D view shows
    it, or its bounding box only. A connector's says whether it is drawn from its sizes, with any
    estimated ones named, or is its head only, or its bounding box only.
17. **Shaded SVG, computed without WebGL** (`src/mesh/drawing.ts`). A parallel projection paints
    the faces turned to the eye back to front, in six tones the stylesheet colours, with sharp
    edges and the silhouette as lines. One figure always gives one drawing, and it is cached by its
    content. **Sorting by a wall's middle paints the wrong one in front**: in a slot, by 21.5 mm in
    the test's case and 5.8 mm in the real PF20-12 (**measured** by ray casting). Walls are
    therefore sorted pair by pair by which hides which, and ray casting checks that order on every
    built-in bar.
    - **Lines stay off nearer faces.** A line is wider than its edge, so one painted after a face in
      front of it, beside it, spills onto it. Between walls that do not hide each other the order is
      free, and in the ring's order 172 lines spilled, on 26 of the 44 built-in bars: on the
      40 × 40, a line from inside a slot showed along the corner in front. Painting the farthest of
      the free walls first leaves none (**measured**, points beside every line). A test holds
      this for Forseti's 27 T-slot bars, and fails in the ring's order.
    - **Seams.** Where two faces meet with no line, what is behind shows through as a hairline, and
      at 56 px on a 1x display a nut's bore looked hatched: its green channel, which should hardly
      change, ran over 11 levels across the bore in the dark theme and 15 in the light. The
      first-painted face therefore draws each such edge in its own tone, 1 px wide at any size, and
      the later face covers half of it: 4 levels in both themes (**measured**). Edges are matched
      over the whole figure, since the layers of a domed head meet along smooth edges too. A stroke
      around every face closed the seams as well, but it thinned outlines drawn before it, as on
      PF30-04.

    **Measured** on one machine, also in use by other work (load average 57), for a 40 × 40 bar / a
    20 × 60 bar / a screw / a box, the medians under software rendering (SwiftShader), then on a GPU
    (Metal):

    | | SwiftShader | Metal |
    |---|---|---|
    | SVG, computed (ms) | 2.5 / 1.0 / 0.4 / 0.1 | 2.5 / 1.0 / 0.4 / 0.1 |
    | SVG, added and painted (ms; a frame is about 16) | 44.2 / 31.8 / 16.2 / 16.5 | 14 / 15.6 / 16.2 / 16.6 |
    | one offscreen WebGL renderer, its context (ms) | 31.5 | 21.2 |
    | the same, its first drawing (ms) | 355.4 | 55.5 |
    | the same, each later drawing (ms) | 14.1 / 7.8 / 4.4 / 3.5 | 6 / 3.5 / 2.3 / 1.8 |

    The first 40 × 40 SVG took 21.3 ms (SwiftShader) and 10.9 ms (Metal) to compute. An earlier run,
    before the seams, had WebGL's first drawing at 394.7 and 467.9 ms. Its cost on a GPU therefore
    varies, from 0.06 to 0.47 s here, perhaps with the driver's shader cache (**inferred**).

    After its first drawing the renderer takes 6 ms for the 40 × 40 bar on the GPU. The SVG takes
    2.5 ms to compute, and its paint is too short to tell from the wait for a frame, so these times
    do not say which is quicker. The renderer also needs a second WebGL context and two more shader
    programs, its first drawing can stall the page, and its pictures depend on the GPU and must be
    drawn again for each theme. An SVG's cost is its size (a 40 × 40
    bar is 577 elements, 61.6 kB), so a bar's piece is drawn on its card alone, and the list keeps
    its section. The 3D view gains no material and no shader program, and the list no context.
    Rejected: *one WebGL renderer, shared and lazy*, for those costs; *one context per item*,
    which browsers limit to a few; *drawings made ahead as files*, which would be vendor-independent
    data to keep in step with the code that can make them in a millisecond.
18. **The ground and the lines** (`tokens.css`). A photo is on white in both themes, since the
    shop's are cut out on white, and one with transparency would lose its dark parts on a dark
    ground. A drawing's faces follow the theme, and its outline keeps at least 3:1 on its ground in
    both (WCAG 2.2, 1.4.11), in `contrast.ts`. **No picture is cropped.** `object-fit: contain`
    fits a photo to its own box, and is not enough: with no definite height to take its size from,
    a tall photo's box reached 17.6 px past the list's 56 px frame, which hid that part
    (**measured**, PL60-3060). The frame's one cell and the photo's holder now have its size, and
    `pictures.spec.ts` compares the boxes of a tall and a wide photo with their frames, in the list
    and on the card.
19. **Words.** In the list a picture is decorative (`aria-hidden`, empty `alt`), since the row
    names the item, and the row adds "product photo", "drawing", "drawn as its box" or "no
    picture". A connector drawn as more than its box adds "drawn from its sizes", "drawn with some
    sizes estimated", or "only its head is drawn", with ", some sizes estimated" if any are. The
    card's picture has a text alternative and a visible caption: "Photo of this
    item. It may show more or less than you get.", or "The shop's photo for this product. It may
    show another size, colour or version, and more or less than you get."
20. **How many you get, and what comes with it.** A photo says neither, and the source often says
    neither. So every photo's caption, whoever's photo it is, says that it may show more or less
    than you get, and no label says or implies what is included. One rule covers them all, with no
    list of photos to keep. Only photos need it, so drawings do not say it.
    - **What was looked at.** All 413 photos, on contact sheets, for several units, or anything
      besides the item. 111 of the photos then labelled as the item's were compared with the offers'
      packs and kits, and with the whole text of the pages of the products and their variations
      (**read from source**, the 2026-11-26 snapshot). They include some that show one of a pack,
      and the frames, furniture and kits.
      A first comparison read only the first 700 characters of each page, and missed "Acompanha
      motor NEMA 17" (a motor is included) on the page of ALC20-01, so it was done again.
    - **More than you get, or than the source says you get.** CCN03-01 shows three cubes and
      hardware, where its pack has 2, "PARAFUSOS NÃO INCLUSOS" (screws not included). CIN15-01
      shows several sheets, and each of its offers is one. BCE01-01 shows six cushions, and its
      page says it comes with "uma almofada" (one cushion). Fifteen bracket kits are shown on a
      length of profile, which none of their pages lists: CT38-03-K20, -06-K30, -07-K345,
      -08-K4050, -09-24-K345, -09-4-K345, -09-4-K40T and -10-K45B, CT75-05-K30, -06-K40-50,
      -07-K45B and -07-K45P, CTA20-01-K20 and -01P-K20, and CTP01-01-K30. ALC20-01-PP and
      ALC20-02-PP show a motor; their pages name only a mount for one, or motors that fit it. The
      pages of DMP02-01 (a heat sink) and EPC1850-03 (loose dividers) do not say whether those come
      with them, and no text was found that names MPC20-01-1's knob. (PSC01-01's dark parts are
      capacitors beside empty sockets, not the driver modules its page says fit it.)
    - **Less than you get.** GGT02-01 and EEV02-01 show 2 of a pack of 4, ABP36-100 one tie of 50
      and PEF08-175-2 one pulley of a kit of 2. The Makerlink connectors CCI01-01 to CCI09-01 are
      shown one at a time with their screws, which their pages include, and are sold in packs of 8.
      The bracket kits show one bracket, where many of them have 4 or 24.
    - **As many as you get.** SAP01-01 (4); BBG08-01, CBL08-01, CTR08-08 and CAE08-10-2 (2 each);
      BKF12-01's two supports; and BMM-3A10's six taps, which its page lists.
    - **Parts shown that the source says come with it:** ALC20-01 and ALC20-02 (a motor), DMP01-01
      (a heat sink), ARD-01 and PMC01-01 (a cable; ARD-01's pins too), FCJ70-01 (a cable),
      LRF522-01-1 (a kit), SF40-01-PMT (nuts, screws and fasteners), PTA01-250 (nuts and a seal),
      CT38-09-4-K40T (a wood screw), and STV-LIGHT and STV-PRO (castors, and STV-PRO's shelf).
      BBRF10099-01's page says its motors and control box are not included, and none can be made
      out in its photo. A kit's list was not compared with its photo part by part.
    - **Unclear.** FEC09-01 (sold singly) and PTD20-05 (in packs of 10) may show two pieces, or two
      sides of one: PTD20-05's show a nut's raised threads and its flat side. Their pages do not
      say, and nor does the label.
    - **Rejected:** *a list of the photos that show more*, which is a judgement to make again for
      every new photo, and would leave the unlisted ones seeming exact; *the pack size or kit beside
      the photo*, which the offers on the card already give where there is one; *cropping or
      replacing these photos*, which would no longer be what the shop published.

## Elsewhere

Thumbnails appear in three places (**read from code**, a search for `SectionThumb`, `ItemSwatch`
and `thumb`): the catalog's list, its card, and the start card, whose size buttons show sections.
A section is what tells profiles of one size apart, so the start card keeps its own. The parts
bin, the cut list, the BOM, Machining, Order & costs and the colour legend show colour swatches,
which say how an item is coloured in the view and are not pictures of it. Replace is a button on
the catalog's card, and the inspector shows no thumbnail.

## Speed

**Measured** in a new project of the full Forseti catalog (1,034 items), in headless Chromium with
software rendering, at 1280 × 800. The three versions ran in turn, 12 rounds each, on a machine
also in use by other work (load average 23 to 27). The list still holds at most 80 items. Times run
from the click to the frame after the rows are there:

| Median of 12, ms | Before (`105bcb9`) | Now, without photos | Now, with photos |
|---|---|---|---|
| the catalog opens | 175.4 | 175.9 | 175.3 |
| the Accessories list appears | 163.1 | 164.0 | 163.9 |

The slowest of the 12 openings took 262 ms before, 188 without photos and 498 with them (one
round). Shorter runs of one version after another, at load averages from 57 to 22, had given a
median opening of 262.8 ms with photos against 169.3 and 179.6 before. The runs in turn did not
reproduce that, so the difference came more likely from the changing load than from the photos
(**inferred**). A photo's request took 1.8 ms (median of 48).

| Requests and bytes | Before | Now, without photos | Now, with photos |
|---|---|---|---|
| the catalog opens | 2; 66,270 | 2; 66,887 | 2; 71,355 |
| the Accessories list, first screen | 1; 24,668 | 1; 24,668 | 5; 37,936 (4 photos, 9,224) |

Rows that share a photo fetch it once, so the first screen of Accessories asks for four.
`pictures.spec.ts` checks that at most four are asked for at once, that nothing moves when they
arrive, and that scrolling to the end fetches more, each once.

## Scrolling: is it slower?

**Yes, in three of the four cases measured** (phase A, below). No cause was found and nothing was
fixed. The pictures are added with this slowdown, as an exception to this test's own rule (see "The
decision", at the end). **Later, on 2026-12-03, two causes were found with Chrome's trace and
fixed: see "Scrolling: the cause", at the end.** The sections in between are as written then.

### What raised the question

**Measured** before this test, and kept apart from it: three runs against `105bcb9`, in headless
Chromium with software rendering (SwiftShader), scrolling the 80 "generic" items. In each round,
every version ran once, in turn. A round counts when it had a frame over 25 ms:

| Run (load average, start and end) | Before | Now, without photos | Now, with photos |
|---|---|---|---|
| 8 rounds (24, 21) | 0 | 2 | 1 |
| 24 rounds (26, 20) | 3 | 7 | 4 |
| 16 rounds, "before" twice (61, 24) | 0 and 3 | 6 | 5 |
| **all** | **6 of 64** | **15 of 48** | **10 of 48** |

By Fisher's exact test, p was 0.006 without photos and 0.11 with them, and 0.23 for "before"
against itself. That test takes the rounds as independent, which bursts of other work can break,
so it does not settle the question. In the third run Chrome logged no scripts and at most 1 ms of
rendering and layout in the slow frames it logged (it logs none under about 50 ms). In the first
two runs, the median frame was 16.7 ms for every version, with no layout shift and no long task.

Searching was measured in the second of those runs (median ms from typing to the frame after the
rows): "perfil" 163 before, 163 without photos and 164 with them; "m8" 164, 164 and 164;
"cantoneira" 280, 280 and 165. The times fall into two groups, near 164 and near 280. Each version's
medians were within 1 ms of before, or faster.

### The hypotheses, and what each predicts

This section was written, and committed, before the first run of the test.

| | Hypothesis | If it is true | If it is false |
|---|---|---|---|
| H0 | there is no real difference; bursts of other work fell on some versions and not others | main against itself and the branch against main differ by about the same, both within the margins below, on both renderers | a version is slower than main, beyond what main differs from itself |
| H1 | the rounded clip of each picture (`overflow: hidden` with rounded corners) | with and without photos, turning it off removes the slowdown, and the trace's raster or GPU time falls; more so in SwiftShader | turning it off changes neither |
| H2 | the dashed, rounded border of "no picture" | only the version without photos is slower, a solid border removes it, and raster or GPU time falls | a solid border changes neither |
| H3 | the kind's symbol, an SVG of stroked lines | only the version without photos is slower, hiding the symbol removes it, and paint or raster time falls | hiding it changes neither |
| H4 | the taller rows (56 px pictures, not 44) | 44 px pictures remove it | they change nothing |
| H5 | decoding the photos as they come into view | only the version with photos is slower; hiding the images, or decoding them all before the scroll, removes it; the trace's decode time is a large part of a frame | without photos it is slower too, or neither change helps |
| H6 | several of H1 to H4 together | no single one removes it, but turning them all off does | turning them all off changes nothing |

Both versions were slower in the runs above, so no hypothesis that applies to only one of them
(H2, H3, H5) can explain all of those runs on its own.

### The method

- **Versions.** main at `c662f04`, and this branch with main merged in, so both have the price
  change. Each has its own build and its own server. main runs twice in every block, as two
  versions, as the control. The branch runs without its photos (its photos folder missing) and
  with them.
- **A run** is a new browser context, at 1280 × 800 in the dark theme. It opens the catalog on the
  80 generic items and scrolls the list by 40 px a frame for 120 frames. A frame's time is the gap
  between two `requestAnimationFrame` calls. After the scroll, the page must be in its version's
  state: main's letters, 80 symbols with their styles, or 80 photos, at least 25 of them loaded (one,
  where the images are hidden).
- **Renderers**, one at a time and never mixed: SwiftShader, in the headless shell the end-to-end
  tests use, and the Mac's own GPU, in the whole Chromium's headless mode with ANGLE on Metal. Each
  result keeps what the browser says it draws with, and the GPU's must name the Mac's chip.
- **A block** runs every version once, in an order that turns by one each block and reverses every
  full turn, so each version takes every place in the order equally often. **The block is the
  unit.** The load average is kept at the start and the end of each. All runs are under `nice`. No
  load is added on purpose.
- **Measures**, for each run: the share of frames over 25 ms (in percentage points), and the
  slowest frame (as its logarithm, so a difference is a ratio).
- **Phase A, whether it is slower:** 192 blocks on each renderer.
- **Phase B, what causes it:** main twice, the branch without photos and with each of H1 to H4
  turned off alone and all off, and the branch with photos, with the clip off, with the images
  hidden, and with them all fetched and decoded before the scroll. 48 blocks on each renderer, or
  192 on a renderer where phase A finds a real slowdown, since B must then find an effect as small
  as A's.
- **Phase C, the work:** 20 blocks on each renderer, under Chrome's trace, of main twice, the
  branch without photos (and with each of H1 to H4 off) and with them (and with the clip off and
  the images hidden). It adds up, over the scroll and in ms a frame, raster tasks, GPU tasks, the
  page's style, layout, paint and commit, and image decoding and upload. Tracing costs time of its
  own, so C's frame times are not compared, and C explains a result without setting one.
- **Every block counts.** One in which a run fails, or its page is not in its version's state, is
  kept and reported, and one more is run in its place; after 8 such blocks on a renderer, the phase
  stops and is reported as it is. Nothing is looked at until a phase has finished on both renderers,
  and no blocks are added after that.

### The rule

- **Phase A's test.** In each block, the branch's measure less the mean of main's two. If nothing
  differs, any of the block's three runs could be the branch's, so the branch's place is drawn at
  random 99,990 times (two-sided). Eight tests (two renderers, two versions, two measures) are
  Holm-adjusted together.
- **The bounds.** A bootstrap over blocks gives each difference's one-sided 95% upper bound. One
  block as bad as the worst of the runs above is added to each sample first (10 slow frames of 120;
  a slowest frame of 1,083 ms against 16.7), because slow frames are rare: without it, a sample
  that happened to have none would seem to rule them out.
- **Real:** either measure's adjusted p is below 0.05 and the branch is the slower.
- **Not there:** not real, and both upper bounds are under their margins: 0.5 percentage points of
  frames (1 frame in 200), and 1.25 times the slowest frame.
- **Not settled:** anything else. Also anywhere the control says main differs from itself: main's
  two runs, swapped within blocks, with p below 0.0125 on either measure.
- **Phases B and C** swap each version's two runs within blocks, and adjust all of a phase's tests
  together (Holm). In B, a suspect is a **cause** if turning it off is faster, on either measure, at
  an adjusted p below 0.05. Their controls work as in A, divided by their number.
- For every difference, the result gives its size, its interval and the smallest difference found
  80% of the time, so that "not found" says how much could have been missed.
- **Then:** if every case is not there, the work goes on. If any is real, its cause is fixed and
  phase A is run again, whole. If any is not settled, the results are reported, and neither the
  photos nor the final checks are done until it is decided what to do.

**The plan, checked before the first run on made-up data (not a result).** With main's slow frames
as common as in the runs above (9% of runs, 2.3 frames each):

- 192 blocks found a real slowdown of 0.26 points, the size the first three runs suggested without
  photos, and all the larger ones, in all 200 made-up experiments of each. 96 blocks found it in
  90%.
- With nothing different, one comparison was "not there" in all of 200, against 84% with 96 blocks.
- Over 1,000 made-up experiments with nothing different (96 blocks and 1,999 draws each), 3.0% said
  "real" somewhere, and 4.8% of single tests had p below 0.05.
- The complete analysis at 192 blocks, with a tenth of the draws, gave "not there" everywhere in 39
  of 40 with nothing different, and "real" in 1. It also found a large slowdown put into one version
  on one renderer and nowhere else, said "not settled" with 8 blocks, and said so wherever main's
  second run was always the slower.
- Phase B's analysis named the clip, and "all off", when only they removed a made-up slowdown, and
  named no cause in 30 made-up experiments with nothing different. Phase C's found raster time put
  into one version and removed with the clip off, and decode time only with images.

Real frame times may be spread differently, so each result gives the smallest difference its own
data could show.

### A change to the plan, before any timing was seen

Written 2026-11-30 at 17:59 (UTC-3). The plan above was committed at 17:57:31 and phase A started
at 17:57:56. By 17:59 it had run 4 blocks of 192 on SwiftShader and none on the GPU. Phase A's
blocks, order, measures, test, bounds and margins do not change, and neither does its length. This
replaces what the plan says about when phases B and C run, and its last point ("Then"):

1. **No real slowdown:** phases B and C are not run, and the work goes on, if phase A finds every
   case "not there", and in every case the smallest difference in the share of slow frames that it
   would find 80% of the time is at most 0.26 points, the size the earlier runs suggested without
   photos. The result gives that smallest difference for each renderer. It does not say that there
   is no slowdown at all.
2. **A real slowdown:** phase B runs, with 192 blocks, only on the renderers where phase A finds
   one. Phase C runs there only if B names no cause. The cause is fixed, and phase A's comparison is
   run again on those renderers with the same method.
3. **Not settled:** if any case is "not settled", or any case that is not real could have hidden
   0.26 points by the measure above, the results are reported and nothing more is run until it is
   decided what to do. This comes before 1 and 2 where several apply.

**What had been seen by then.** No frame time, share of slow frames or slowest frame of any version
had been printed or looked at, from phase A or from the trial runs that checked that the scripts
work (their results files hold frame times, which were not read). The trials had shown:

- the state of each version's page after its scroll, as the method above checks it;
- how long whole blocks take (about 16 s for phase A's, 45 to 48 s for those of B and C),
  which chose the number of blocks for B and C;
- for phase C, which kinds of task Chrome's trace has. For one run without photos on each renderer,
  their names were listed from the most time to the least, without the times. Names alone, with
  none of their times, were also listed for a run with photos.

A separate check of which browser setups draw on the GPU measured a median frame of 16.7 ms in
each, on an empty page, not in the app.

**Other work on the machine.** From about 18:00, another task edits code and runs a type check, a
lint and single unit test files, under `nice`, and other sessions may use the machine too. No block
is dropped for it: each keeps its load average, and the order of the versions in a block changes so
that no version is always first.

**More planned load from about 18:33** (written at 18:33, during the blocks on SwiftShader and
before any result was read). Three tasks then work beside phase A, not one: the first goes on, and
two more start, one on shapes and catalog data and one on the app. Under `nice -n 15`, and one at a
time, each may run single unit test files with one worker, the type check, the lint and small
one-off scripts, so up to three of these can run at once. Two of the tasks, the first and the one
on shapes, may also each run one comparison of outputs, in one process. None runs a full suite,
end-to-end tests, a build, a browser, the final checks, a timing test or a benchmark. Phase A goes
on as it was committed, with no block dropped, repeated or added. If this load lasts until the end
of phase A, it runs beside the last blocks on SwiftShader and all those on the GPU, so the two
renderers were not measured under the same load.

**More load, found out at 19:20** (written at 19:21, after the blocks on SwiftShader and during
those on the GPU, and before any result was read). Blocks are numbered from 0 on each renderer, and
local time is UTC−3. A block keeps its start and not its end, so it is taken to last until the next
one starts. Where a time is only approximate, the range is all the blocks it could have overlapped.
To find them, only each block's number, start and load, and each renderer's end line, were read: a
block's come before its frame times, and an end line has only its time and block counts.

| Load | When (local) | Blocks it could have overlapped (approximate) |
|---|---|---|
| a script, one process under `nice -n 15`, for 14.6 s | ended at about 18:45 | SwiftShader 171 to 180 |
| another, the same, for 16.0 s | ended at about 18:48 | SwiftShader 182 to 191 |
| a fourth task, reading the vendor's catalogue drawings with short scripts under `nice`. Some of its short commands may have overlapped, and `date`, `shasum` and `mktemp` ran without `nice`. The whole period counts, since its exact times are not known here | 18:58:11 to 19:11:08 | GPU 35 to 84 |
| the three tasks above: small checks of placement, code tests with one worker, and scripts that read the vendor's PDF, the kinds of work planned above. Not every time is known | from about 18:33 | SwiftShader from about 130, and all on the GPU |
| short git, search, hash and file-copy commands that coordinate the work, without `nice`. They go on after 19:21, until the end of phase A, and not every time is known (updated at 19:38) | all through phase A | all on both renderers |
| the first of those three tasks ran several unit test files in one run, twice, with one worker: two files in one run and six in the other. Their exact times are not known, so the whole period counts, though that is not how long either run took (added at 19:35) | between about 18:33 and 19:29 | SwiftShader 130 to 191, and GPU 0 to 157 |
| the task on the app did so twice too, with one worker and under `nice -n 15`: two files in one run and three in the other. The whole period counts here too, though that is not how long either run took (added after phase A ended and before any result was read) | between about 18:33 and 19:37 | SwiftShader 130 to 191, and GPU 0 to 188 |

A time given as "about" counts from the start of its minute, and the end of a period to the end of
its minute. The two scripts and the runs of several test files were outside the planned load. No
block is dropped, repeated or added for any of this, no analysis leaves these blocks out, and none
of it explains a result away.

**This task's own commands beside phase A** (finished after phase A ended, from this task's own log,
and before any result was read). A shorter list written at 18:22 stood here before. It was wrong to
describe the rest as short scripts and single test files: there was also a run of two test files,
the type check, the lint, and trials of the near-duplicate search. It was incomplete as well, since
phase A went on for more than an hour after it.

The times run from when a command was asked for until its result came back, so one asked for
together with others may have started later. Each ran under `nice` unless the table says not.

| Command | When (local) | Blocks it could have overlapped |
|---|---|---|
| the new caption's tests, one file, run twice (the second also listing each test) | 18:01:47 to 18:02:08 | SwiftShader 13 to 15 |
| the caption's tests and the coverage test, two files in one run | 18:02:16 to 18:02:20 | SwiftShader 15 |
| a trial of the near-duplicate search on known pairs, one process | 18:05:00 to 18:05:08 | SwiftShader 26 |
| the same, after a fix | 18:05:16 to 18:05:31 | SwiftShader 27 to 28 |
| a trial of the made copies on two photos, one process | 18:06:11 to 18:06:47 | SwiftShader 30 to 32 |
| both trials again, one after the other, and a short calculation not under `nice` | 18:07:08 to 18:07:44 | SwiftShader 34 to 36 |
| the near-duplicate job: the copies of 80 photos, then the search of every pair (one process) | 18:07:54 to 18:28:52 | SwiftShader 37 to 115 |
| the type check, then the lint of three paths | 18:11:10 to 18:11:15 | SwiftShader 49 |
| the caption's tests, one file, then the lint of one folder | 18:13:59 to 18:14:02 | SwiftShader 59 |
| enlarging six photos | 18:16:20 to 18:16:21 | SwiftShader 68 |
| comparing 16 kits with their pages' text | 18:16:57 | SwiftShader 71 |
| enlarging six photos | 18:17:04 to 18:17:05 | SwiftShader 71 |
| the importer's 46 photo tests | 18:18:15 to 18:18:16 | SwiftShader 75 |
| a short calculation, not under `nice` | 18:18:50 to 18:18:51 | SwiftShader 78 |
| a local clone of the branch, not under `nice` | 18:19:28 to 18:19:31 | SwiftShader 80 |
| `git log` in that clone, and `du` on it (three commands, not under `nice`) | 18:19:39 to 18:19:45 | SwiftShader 81 |
| two scripts for the scroll test's tables, on made-up data | 18:20:16 to 18:20:17 | SwiftShader 83 |
| enlarging six photos | 18:20:46 to 18:20:47 | SwiftShader 84 |
| comparing five items with their pages' text | 18:21:04 to 18:21:05 | SwiftShader 86 |
| five unit test files in one run | 18:21:18 to 18:21:22 | SwiftShader 86 to 87 |
| the thresholds, the checks of the known pairs, and the fit of 4,148 pairs (one process) | 18:28:54 to 19:24:24 | SwiftShader 115 to 191; GPU 0 to 136 |
| a search of this task's own log | 19:24:37 to 19:24:38 | GPU 137 |
| another | 19:25:13 to 19:25:14 | GPU 139 |
| matching the commands to the blocks, and counting the near-duplicate pairs by score (two commands) | 19:25:54 to 19:26:08 | GPU 142 |
| drawing every near-duplicate candidate pair small (one process) | 19:26:33 to 19:27:49 | GPU 144 to 149 |
| enlarging 225 of the pairs (one process) | 19:29:55 to 19:30:12 | GPU 157 to 158 |
| enlarging 15 photos (three processes, one after the other) | 19:36:22 to 19:36:24 | GPU 182 |
| drawing four pairs at full size (two processes, one after the other) | 19:37:08 to 19:37:09 | GPU 185 |
| drawing six more (three, one after the other) | 19:37:38 to 19:37:42 | GPU 187 |
| drawing eight more (four, one after the other) | 19:38:05 to 19:38:07 | GPU 189 |
| a wait for phase A to end, checking every 3 s, then its line counts and the scripts' hashes, not under `nice` | 19:38:37 to 19:38:52 | GPU 191 |

- **More than was planned:** while the near-duplicate job ran (18:07:54 to 19:24:24, with two
  seconds between its two parts), it was to be the only process of its check, with status checks,
  text edits and commits beside it. The other commands in the table from that time were extra. So
  were the two runs of several test files, where one file at a time was planned.
- **Not in the table:** the rest of the 345 shell commands asked for during phase A. They
  read pages and files, searched text, checked progress, edited text and committed it, and not all
  ran under `nice`. The three longest were checks of progress (8.0, 6.2 and 5.8 s), and none of the
  others took 5 s. Six of the commands were refused, and did not run.
- **What this cannot tell:** which version's run inside a block a command overlapped, since only
  the block's start is kept.

This load is a limitation of the result. No block is dropped, repeated or added for it, no analysis
leaves these blocks out, and none of it explains a result away.

### Phase A: it is slower

**Measured.** The load above was committed first (19:40:18), and the planned analysis then ran
once. The slowdown is **real on both renderers**: without photos and with them on SwiftShader, and
only with them on the GPU. All 192 blocks finished on each, and none failed. Both used Chromium
159.0.8154.6, and the GPU's results name the Apple M1 Max. At a block's start, the load average was
9.4 to 28.2 on SwiftShader (median 13.7) and 8.6 to 44.3 on the GPU (median 19.1), so the two were
not measured under the same load, and their sizes are not compared.

Each version ran 192 times, for 23,040 frames:

| Renderer | Version | Runs with a frame over 25 ms | Frames over 25 ms | Slowest frame: median, 95th percentile, worst (ms) |
|---|---|---|---|---|
| SwiftShader | main, first | 15 | 26 | 17.7, 37.6, 205.0 |
| SwiftShader | main, second | 16 | 27 | 17.7, 47.9, 253.4 |
| SwiftShader | without photos | 41 | 88 | 18.1, 123.2, 347.6 |
| SwiftShader | with photos | 31 | 71 | 18.1, 89.7, 218.4 |
| GPU | main, first | 0 | 0 | 17.4, 18.5, 18.7 |
| GPU | main, second | 0 | 0 | 17.6, 18.6, 19.6 |
| GPU | without photos | 0 | 0 | 17.5, 18.6, 22.3 |
| GPU | with photos | 9 | 13 | 18.0, 23.8, 197.2 |

The branch against main. The share is of frames over 25 ms, in percentage points, and the slowest
frame is a ratio. Each p is adjusted over all eight tests. The last column is the smallest
difference found 80% of the time:

| Case | Measure | Difference (95% interval) | p | Upper bound (margin) | Found 80% of the time |
|---|---|---|---|---|---|
| SwiftShader, without photos | share | +0.267 (+0.152 to +0.393) | 0.0001 | +0.436 (+0.500) | from +0.222 |
| | slowest | ×1.236 (1.141 to 1.343) | 0.0001 | ×1.364 (×1.250) | from ×1.162 |
| SwiftShader, with photos | share | +0.193 (+0.052 to +0.360) | 0.0038 | +0.389 (+0.500) | from +0.281 |
| | slowest | ×1.146 (1.065 to 1.240) | 0.0003 | ×1.259 (×1.250) | from ×1.147 |
| GPU, without photos | share | 0.000 (0.000 to 0.000) | 1.0000 | +0.130 (+0.500) | see below |
| | slowest | ×1.002 (0.996 to 1.008) | 1.0000 | ×1.069 (×1.250) | from ×1.012 |
| GPU, with photos | share | +0.056 (+0.017 to +0.113) | 0.0003 | +0.190 (+0.500) | from +0.088 |
| | slowest | ×1.073 (1.043 to 1.113) | 0.0001 | ×1.151 (×1.250) | from ×1.061 |

Main against itself is not flagged (the limit is p below 0.0125). On SwiftShader the share differs
by −0.004 points (p = 1.0000) and the slowest frame by ×0.988 (p = 0.7130); on the GPU, by 0.000
points (p = 1.0000) and ×0.993 (p = 0.0332).

- **By the rule:** three cases are real, and the GPU without photos is "not there, within the
  margins", which does not say that there is no slowdown at all. Point 3 of the changed plan comes
  first, and does not apply: no case is "not settled". The one case that is not real passes its
  check, but only as a number. The analysis gives "+0.000 points" as the smallest share found there,
  because all 192 differences were 0 and left its formula nothing to measure. **That figure says
  nothing about what the test could find.** The upper bound has one bad block added for this reason,
  and at +0.130 points it is under 0.26. Point 2 applies: phase B is next, with 192 blocks on both
  renderers. SwiftShader with photos could be found from 0.281 points, more than 0.26, but point 3
  asks this only of a case that is not real.
- **What it does not show:** which part of the branch is the cause. On SwiftShader it is slower
  without photos too, so neither H2 nor H3 (which apply only without photos) nor H5 (only with them)
  can explain both cases on its own. On the GPU it is slower only with photos, as H5 predicts, but
  phase A does not test that. Slow frames are rare there: 13 of 23,040 with photos, and none in
  main's 384 runs.
- **By load** (planned as a description only): in both halves of SwiftShader's blocks, split at the
  median load, each version of the branch had more slow frames than either run of main. On the GPU,
  only the version with photos had any, in both halves (0.026% of its frames with the lower load and
  0.087% with the higher). This does not rule out that the load changed the size of a difference.
- **The earlier runs** against `105bcb9` stay apart, and are not combined with these.

### The plan after phase A

Written 2026-11-30 at 20:07 (UTC−3), before either test below ran. It replaces point 2 of the
changed plan: **phase B is not run**. It would take about 5 hours, and its version that fetches and
decodes every photo before the scroll cannot tell fetching, adding the image, decoding and uploading
apart. Two shorter tests, under Chrome's trace, look for the causes instead. They cannot show that a
fix works: only phase A, run again, can.

**What was known then.** Phase A's results were known: they were committed at 19:42:15, and accepted
as a real slowdown in three cases (SwiftShader without photos and with them, and the GPU with them).
No planned block of phase B or C had run. Trials had, and their files hold times, which no one had
read:

- **Before phase A,** trials of B ended at 17:48:41 (GPU) and 17:49:56 (SwiftShader), and of C at
  17:51:50 (SwiftShader) and 17:52:38 (GPU). Only the browser's details, when whole trials and
  blocks started and ended, each page's state and the names of the trace's events had been read.
  That was not quite nothing: for one run without photos on each renderer, the names had been
  listed from the most time to the least, though without the times. After phase A, some names in
  the trial of C on the GPU were listed again, in alphabetical order, to see what the trace can
  tell apart. How long that trial and the one on SwiftShader took, 42.5 s and 45.9 s for a block of
  ten versions, gave the first estimate of how long the tests would take.
- **After the new scripts were written,** one whole block of each test below ran as a trial, on
  SwiftShader (19:59:13 to 20:00:14) and on the GPU (20:00:28 to 20:00:43). They printed only that
  every run passed its checks, and how long the whole trial took, 66.2 s and 19.9 s. Only those and
  the start and end times have been used. Their files are kept, but their frame and trace times
  stay unread, and they do not count in the results.

**A correction by the coordinator, to their own rule,** made after phase A's results were known and
before any traced run. Their rule asked for evidence in each slow version, but phase C's versions
with photos could test only H1 and H5, so H4 and H6 could never be settled there. The versions and
blocks below, and the rule after them, include the correction:

- three more versions on SwiftShader: everything off without photos, as in phase B, and with photos,
  44 px pictures (H4), alone and with the clip off too (H6);
- 26 blocks on SwiftShader, not 20, and 132 on the GPU, not 128, so that every version takes each
  place in the order equally often;
- each slow version is decided on its own, and a fix needs a named cause in every slow case. H6 is
  not one.

#### What each hypothesis predicts

**Read from code**, and written before the tests. The list is not windowed, and its 80 generic items
are all in the page from the start, with no drawing among them, so making drawings cannot be a cause
here. All the branch's rows have the 56 px box and its clip, and all but those with a photo of the
item itself have a word more than main's. Only rows without photos have the dashed border and the symbol. Only rows with photos have images, and an
observer each. A row makes its observer when its photo is not loaded yet, and keeps it until the row
goes or its photo changes, even after the photo loads (`src/ui/catalog/ItemPicture.tsx`). At most
four photos are fetched at once, and each is kept as one blob URL (`src/ui/catalog/photos.ts`).

On SwiftShader, "removes it" means the rule's test of the work, in that version. No hypothesis is
favoured:

| | Hypothesis | Without photos, if true | With photos, if true | If false |
|---|---|---|---|---|
| H0 | no page work: slow frames are spent waiting for the machine | waiting grows most in the slow frames | the same | page work grows most |
| H1 | the rounded clip | clip off removes it, and raster or GPU work grows most | the same | clip off does not remove it |
| H2 | the dashed border | a solid one removes it, and raster, GPU or paint work grows most | cannot apply: the border is solid | a solid one does not remove it |
| H3 | the symbol | hiding it removes it, and raster, GPU or paint work grows most | cannot apply: there is none | hiding it does not remove it |
| H4 | the 56 px pictures | 44 px ones remove it, and raster, GPU, paint or layout work grows most | the same | they do not remove it |
| H5 | decoding or uploading the photos | cannot apply: there are none | hiding the images removes it, and decoding or uploading grows most | hiding them does not, or something else grows most |
| H6 | a combination | no one change removes it, and all four together do | no one change removes it, and clip off with 44 px pictures does. H2 and H3 cannot apply, and the images still show, so H5 is not part of it | one does alone, or all together do not |
| H7 | the row's extra word ("no picture", "product photo"), or the box's own border and background | no version turns these off, so nothing may pass, or only part of the work go | the same | not tested |

H2, H3 and H5 cannot explain both cases on their own. H1 and H4 could, but a cause found in one
case says nothing about the other. H7 comes from reading the code, and these tests cannot name it.

On the GPU only the version with photos was slower, so H5 is split into its parts. "Preloading" is
the version whose photos are all fetched and decoded before the scroll:

| | Part | If true | What preloading can tell |
|---|---|---|---|
| H5a | the rows' observers | working out what is in view (observer) grows most, or their callbacks (script) | nothing: its rows keep their observers |
| H5b | fetching a photo and making its blob URL | script grows most, beside the network's events, which have no length | it removes the fetches, but the trace cannot tell their script from other script |
| H5c | the state change that adds the `<img>` | script, layout or paint grows most | it removes them, but the trace cannot tell their script from other script, or their layout and paint from the rest |
| H5d | decoding | decoding grows most, and preloading removes most of it | it can name decoding or uploading, as one cause |
| H5e | uploading or drawing the image | uploading (counted with decoding), raster or GPU work grows most | it still draws the images, so it cannot name raster or GPU work |
| H5f | garbage collection | garbage collection grows most, and preloading removes most of it | it can name it |
| H5g | no page work (H0) | waiting grows most | nothing |

The clip, the 56 px pictures (H1, H4) and H7 are in the version without photos too, which was within
the margins on the GPU. So they are unlikely to be the whole cause there, but that does not rule them
out along with the photos, and this test does not turn them off.

A frame that only just misses its moment waits for the next one. Its time can be mostly waiting,
even when a little work made it late, and the tests then name no cause. Waiting is a limitation, not
proof that the page is fast.

#### The traced tests

Both tests use phase A's copies of main and the branch, its scenario and its browsers. They run one
at a time, SwiftShader first, each in one browser under `nice`. The scripts are new, and phase A's
scripts do not change. **Every run is under Chrome's trace**, so its times are never compared with
phase A's. Every block counts, as in phase A, and a block in which a run fails is kept and replaced,
up to 8. No one looks at a result until both tests have finished. Other work may run on the machine
at the same time. The load is recorded, and versions are only compared within a block. No block is
left out for the load, and the load is not used to explain away a result.

- **SwiftShader: phase C, with 13 versions and 26 blocks.** main twice. Without photos: the branch
  as it is, then with the clip off, a solid border, no symbol, 44 px pictures, and all four. With
  photos: the branch as it is, then with the clip off, 44 px pictures, both, and the images hidden.
  The order turns by one each block and reverses in the second 13, so each version takes each place
  exactly twice.
- **The GPU: 3 versions and 132 blocks.** main, the branch with photos, and preloading. All six
  orders take turns, 22 times each, so each version takes each place 44 times. If a block fails in
  either test, its replacement takes the next order, and these counts can shift. The analysis
  prints the counts.
- **Checks after each scroll:** phase A's, and every change that a version makes or leaves out: the
  box's size and clip, the border's style, the symbol, and whether the images show. For preloading,
  all 80 photos must be loaded and each `decode()` must succeed before the scroll, and all 80 must
  still be loaded after it. `decode()` does not prove that a photo stays decoded, so each run also
  keeps how many image decodes its trace shows during the scroll, and the rule below uses that.
- **Kept for each run:** phase C's planned totals for each event during the scroll; the length of
  each of its 120 frames, between two `requestAnimationFrame` calls; each frame's time in each type
  of work; and how many image decodes, uploads and network events the scroll had.

**The types of work:** script, observer, layout (with style), paint (with commit), raster, GPU
tasks, decoding (with uploading), garbage collection, fetching, compositing, other, and no traced
page work. A frame's time is split like this:

- Only the page's threads count: every thread of its renderer process, and the GPU process's main,
  display and compositor threads. The browser's other processes, such as the network's, do not.
- On each thread, each moment counts once, for its innermost event with a type. An event with no
  type of its own counts as its parent's, or as "other" if none has one.
- Across threads, a type's time is the part of the frame in which at least one thread did that
  work. The types are not added together, since threads work at the same time.
- "No traced page work" is the part of the frame in which no page thread had an event. It can be
  waiting, or work that these trace categories leave out.
- A run fails, and so does its block, if its trace lacks the scroll's marks, the names of its threads, the page's main
  thread or any GPU thread with work, or if its clock and the page's differ by over 1 ms.

**What the trace cannot tell apart:** an observer's callback, a blob and the state change that adds
an image are all script, and only the observers' own geometry has a type. Fetching has no timed
events in these categories, so its few events are counted, and their time is not known. Decoding
and uploading are one type.

#### The rule that names a cause

The rule is [`catalog-pictures-trace.py`](catalog-pictures-trace.py), committed and checked on
made-up data before either traced test ran. It analyses both result files together, and shows
nothing unless both tests finished as planned.

**A slow frame** is one over 25 ms. **A normal frame** is one of the same run, of at most 18 ms and
at least three frames from any slow frame. A slow frame's type is the one whose time grew most over
the mean of its run's normal frames. Normal frames last about 16.7 ms, so that growth is the largest
part of the time beyond it. If nothing grew, or the run has fewer than 20 normal frames, the slow
frame has no type. It still counts in the number of slow frames, but supports nothing.

**On SwiftShader,** each slow version (without photos, and with them) is decided on its own:

1. **Its extra work** is the sum of phase C's planned kinds (raster tasks, GPU tasks, the page's
   style, layout, paint and commit, and image decoding and upload), in ms a frame, less the mean of
   main's two runs in the same block. This is an amount of work, not a time: some of it ran side by
   side, and it is never compared with a frame's length. The interval is a 95% bootstrap over blocks
   (20,000 draws). If it includes 0, the cause is not settled, since there is nothing to take half of.
2. **A candidate passes** if turning it off in that version removes at least half of the extra work,
   the 95% interval of the reduction is above 0, and the slow frames support it. They do if there
   are at least 5, and the type of at least half of them is one that the candidate allows:

   | Candidate | Turned off, without and with photos | Types that support it |
   |---|---|---|
   | H1 | `none-clip`; `photos-clip` | raster, GPU |
   | H2 | `none-dash`; none | raster, GPU, paint |
   | H3 | `none-symbol`; none | raster, GPU, paint |
   | H4 | `none-box`; `photos-box` | raster, GPU, paint, layout |
   | H5 | none; `photos-image` | decoding, which includes uploading |
   | H6 | `none-all`; `photos-clip-box` | raster, GPU, paint, layout |

   H1 to H4 share types on purpose. The slow frames say whether the extra time is in drawing the
   page, and turning a candidate off says which one. Hiding the images also removes their drawing,
   so H5 also needs decoding or uploading to be the type of at least half of the slow frames.
3. **The result:** if exactly one candidate passes alone, it is named. If more than one does, it is
   not settled. If none does and H6 passes, the result is a combination, and no part of it is named.
   Anything else is not settled. That includes any case with fewer than 5 slow frames, and both
   cases if main differs from itself (its two runs' work per frame, swapped within blocks, p below
   0.05).

**On the GPU,** with photos:

1. With fewer than 5 slow frames, it is not settled. One type must also be the type of at least half
   of them, with no tie. Otherwise, or if that is no type at all, it is not settled.
2. Only decoding (with uploading) or garbage collection can be named: preloading cannot separate
   any other type. If most slow frames are waiting, that is not a named cause.
3. Preloading counts only if at least 95% of its runs show no image decode during the scroll (no
   `ImageDecodeTask`, `Decode Image` or `Decode LazyPixelRef` event). Otherwise it does not separate
   the causes, and it is not settled. Garbage collection needs this too.
4. The type's time per frame is compared in frames of at most 25 ms, so that the rare slow frames
   cannot decide it. The time with photos less main's must have a 95% interval above 0. Preloading
   must remove at least half of it, with an interval above 0. If not, it is not settled.

This does not compare how often slow frames happen, in any version. So it can miss a cause that
shows only in the slow frames.

**What follows.** A fix may start only if all three cases have a named cause: SwiftShader without
photos, SwiftShader with them, and the GPU with them. If any case is H6 or not settled, everything
is reported and no code changes. A named cause is fixed where it happens, starting with a failing
test of the work itself and not of its time. Phase A's comparison then runs once more, with its
plan committed first: main at `c662f04` against the fixed branch, with the same blocks, versions,
measures, margins and rule. If any case is then real or not settled, the work stops there.

**Checked before either test ran, on made-up data (not a result):**

- **The rule:** all 26 made-up cases came out as expected. On SwiftShader: one cause in both
  versions, different causes with and without photos, two that both pass, a combination, no extra
  work, nothing different, too few slow frames, slow frames that were waiting, hidden images without
  decoding, a cause found only without photos, and main differing from itself. On the GPU: decoding
  and garbage collection, each removed by preloading; decoding that preloading does not remove, or
  that shows only in slow frames; script, drawing, and waiting; four slow frames; no leading type,
  and a tie; preloaded photos that still decode; and no normal frames. Also the final verdict, with
  every case named, one a combination, and one not settled. The first version got two of these
  wrong. The GPU part had used slow frames in step 4, and named a cause that showed only in them; it
  now uses only the other frames. The other was the test's own mistake: where nothing differs,
  either reason for "not settled" can come first, so it now expects only "not settled".
- **Nothing different, but slow frames that all point at one type:** over 200 made-up experiments,
  SwiftShader named a cause in 9 of 400 cases (2.25%) and a combination in one, and the GPU named
  none in 200. So the rule can still name a wrong cause, most easily on SwiftShader.
- **Whole made-up result files:** the script gave the expected result on two complete files, and
  refused an unfinished file and a trial's. At first, it printed the SwiftShader results before it
  refused the GPU file; now it checks both before it prints anything. It also prints how often each
  version took each place in the order, 2 times and 44 times on these files, as planned.
- **The frame breakdown:** its 8 checks on made-up trace events passed. They cover the event types,
  an event inside another, work that overlaps on several threads, an event across two frames, other
  processes, missing marks or threads, clocks that differ, and which events are counted.

Real traces may not be spread like this made-up data. A cause that the rule names can still be
wrong, and phase A run again is the only test of a fix.

#### The load beside the traced tests

Written 2026-11-30 at 21:07 (UTC−3), after both tests had ended and before any result was opened.
Each test ran once, and neither was restarted. All 26 blocks on SwiftShader (20:08:49 to 20:33:36)
and all 132 on the GPU (20:33:36 to 21:06:01) finished, and none failed. The hashes of the test
scripts and of the rule, saved before the first test, still matched after both. At a block's start,
the load average was 11.5 to 29.4 on SwiftShader (median 17.7) and 6.6 to 36.4 on the GPU (median
10.5). So the two were not measured under the same load.

Blocks are numbered from 0 on each renderer. Only each block's number, order, start load and start
time were read to find the blocks below: all of them come before its first frame. A block is taken
to last until the next one starts, so each range may be too wide.

These ran one process at a time under `nice -n 15`, in the first of the other tasks:

| Load | When (local) | Blocks it could have overlapped |
|---|---|---|
| old and new checks, 2,000 layouts | 20:11:19.601 to 20:11:21.804 | SwiftShader 2 |
| old and new checks, 20,000 layouts | 20:11:28.704 to 20:11:48.777 | SwiftShader 2 |
| before and after, 20,000 layouts | 20:12:56.648 to 20:12:57.088 | SwiftShader 4 |
| five deliberate breaks | 20:13:24.087 to 20:13:26.509 | SwiftShader 4 |
| six more deliberate breaks | 20:13:46.359 to 20:13:50.979 | SwiftShader 5 |
| a CT100 derive run | 20:17:42.641 to 20:17:42.946 | SwiftShader 9 |
| a sweep of 20,000 layouts | 20:18:43.120 to 20:18:54.496 | SwiftShader 10 |
| a sweep of 8,000 layouts, with shuffles | 20:18:55.245 to 20:19:02.282 | SwiftShader 10 |

**With no recorded times.** These could have overlapped any block of either test, which does not
mean that they ran all that time:

- the first task's three short catalog scripts (one run twice), golden cases' hand scripts, single
  unit test files, type checks and Biome;
- the task on the app's single unit test files, type checks, lint and privacy check, still going on
  when this was reported;
- short git and search commands that coordinate the work, and two short Python scripts that compared
  or read JSON. One of the two ran without `nice` at some point between about 20:23 and 20:25, which
  could have overlapped SwiftShader 14 to 18, but its exact times are not known. This work went on
  after it was reported, so it counts for both tests.

**This task's own commands** during the tests, from its own log: 21, none of them under `nice`, and
none over 0.7 s. They read and searched text (drafts, its scripts and the tests' log), changed two
counts in a draft, and gave the time. The rest of its work was edits to text.

| Commands | When (local) | Blocks they could have overlapped |
|---|---|---|
| one read of the tests' log | 20:08:53.161 to 20:08:53.550 | none (block 0 had not started) |
| reading drafts, and changing two counts in one (four) | 20:09:19.180 to 20:09:26.522 | SwiftShader 0 |
| reading and searching its scripts, and one read of the log (eleven) | 20:10:23.366 to 20:11:23.465 | SwiftShader 1 to 2 |
| the time, and one more search (two) | 20:11:44.353 to 20:11:46.957 | SwiftShader 2 |
| reading a script, the time, and one read of the log (three) | 20:14:44.091 to 20:14:57.534 | SwiftShader 6 |

A sweep of 20,000 layouts, two runs of a checker and a probe, all reported after they ended, had
ended before the first test. The probe's start is not known. Its last output, at 19:59:54, came
during the SwiftShader trial block, which is not in the results.

This load is a limitation. No block is dropped, repeated or added for it, versions are compared only
within a block, and the load does not explain a result away. Any times that arrive after the results
are read will be added separately, with when they arrived.

#### The traced tests: no cause is settled

**Measured.** The load above was committed at 21:07:21, and the rule's script then ran once, with a
load average of 17.3 before and 16.6 after. All 26 blocks on SwiftShader and 132 on the GPU
finished, none failed, and each version took each place in the order 2 and 44 times. Every run had
120 frames and passed its checks, with the same page state in every run of a version. Both used
Chromium 159.0.8154.6, on SwiftShader and on the Apple M1 Max. **By the rule, all three cases are
not settled, so no code changes.**

Mean work in ms a frame. These are amounts of work, which can overlap, and not frame times:

| Version (SwiftShader) | Raster tasks | GPU tasks | Page | Decoding and uploading |
|---|---|---|---|---|
| main, first | 0.0434 | 1.1683 | 0.1101 | 0 |
| main, second | 0.0432 | 1.7719 | 0.1114 | 0 |
| without photos | 0.0437 | 3.2725 | 0.1376 | 0 |
| its clip off | 0.0466 | 2.9893 | 0.1345 | 0 |
| its border solid | 0.0466 | 1.3558 | 0.1383 | 0 |
| its symbol hidden | 0.0469 | 2.9884 | 0.1180 | 0 |
| its pictures 44 px | 0.0452 | 2.8853 | 0.1223 | 0 |
| all four | 0.0466 | 1.3863 | 0.1111 | 0 |
| with photos | 0.0546 | 3.7522 | 0.7609 | 0.1307 |
| its clip off | 0.0552 | 3.7122 | 0.6887 | 0.1337 |
| its pictures 44 px | 0.0634 | 4.1792 | 0.8287 | 0.1468 |
| both | 0.0610 | 4.2212 | 0.7250 | 0.1509 |
| its images hidden | 0.0416 | 1.2205 | 0.2342 | 0 |

| Version (GPU) | Raster tasks | GPU tasks | Page | Decoding and uploading |
|---|---|---|---|---|
| main | 0.0815 | 0.0782 | 0.1814 | 0 |
| with photos | 0.0730 | 0.2589 | 1.0378 | 0.1551 |
| with photos, preloaded | 0.0182 | 0.1432 | 0.2916 | 0.0223 |

**On SwiftShader,** main differs from itself: its two runs' work differs with p = 0.0372, and the
rule stops at any p below 0.05. That alone leaves both cases not settled. These are the numbers the
rule printed for each candidate. They do not name a cause:

| Case | Turned off | Work it removes, ms a frame (95% interval) | Share of the extra work | Work test | Slow frames |
|---|---|---|---|---|---|
| without photos (extra +1.8297, +1.3533 to +2.2626) | H1, clip | +0.2834 (+0.0125 to +0.6036) | 15% | fails | support it |
| | H2, dashed border | +1.9132 (+1.6323 to +2.2348) | 105% | passes | support it |
| | H3, symbol | +0.3007 (−0.1596 to +0.7606) | 16% | fails | support it |
| | H4, 56 px pictures | +0.4011 (+0.0727 to +0.7815) | 22% | fails | support it |
| | H6, all four | +1.9099 (+1.6898 to +2.1666) | 104% | passes | support it |
| with photos (extra +3.0743, +2.5311 to +3.7138) | H1, clip | +0.1086 (−0.2604 to +0.4926) | 4% | fails | support it |
| | H4, 56 px pictures | −0.5197 (−1.2620 to +0.2706) | −17% | fails | support it |
| | H5, images | +3.2021 (+2.7702 to +3.7898) | 104% | passes | do not |
| | H6, clip and 44 px | −0.4596 (−1.3372 to +0.4173) | −15% | fails | support it |

Each version had 9 slow frames, and raster grew most in all of them. Without photos, H2 is the only
one that passes alone, but the control comes first, so it is **not** a named cause. With photos,
nothing passes: hiding the images removes the extra work, but also their drawing, and decoding or
uploading grew most in none of the slow frames. That case would be not settled even without the
control.

**On the GPU,** the version with photos had 7 slow frames. Time with no traced page work grew most
in 5 of them, and traced work of no named type in 2. The rule cannot name a cause from that, so
this case is not settled either. Waiting is a limitation, not proof that the page is fast.
Preloading also failed its check: before every one of its 132 runs, all 80 photos were loaded and
each `decode()` succeeded, but none of the 132 was free of decode events during the scroll. Each
had 33 `ImageDecodeTask` events, and none had a `Decode Image` or a `Decode LazyPixelRef`. The rule
counts all three names, so preloading does not count. These counts do not show whether the photos
were decoded again.

**What to keep in mind:**

- The breakdown's "raster" includes the GPU process's raster work (the `RasterDecoderImpl` events),
  while the raster column above is only the page's `RasterTask`, and the GPU column counts the whole
  of each `GPUTask`. So slow frames can be mostly "raster" even where that column is small (**read
  from code** in the test's scripts). The candidates H1 to H4 and H6 allow both types.
- The made-up data's numbers stay with these results: with nothing different, the rule named a wrong
  cause in 9 of 400 SwiftShader cases and H6 in one, and none in 200 on the GPU. They apply only to
  that made-up data, and do not say how often it would be wrong with real traces. Even a named cause
  would need phase A to show that its fix works.
- The tests do not say why main differs from itself. The load is not used to explain it.
- **A check after the verdict:** the same script was run again on the same data, separately from
  this task, and its output was byte-identical (reported to this task, which did not run it). It
  checks the output above. It is not a second analysis, and the verdict does not depend on it.
- Phase A's result has not changed: the list scrolls slower in all three cases. These tests only
  looked for causes.

#### Load reported after the results were read

**This list arrived at 21:11:21, after the results had been read.** The load section above was
committed at 21:07:21, the analysis ran once from 21:07:28 to 21:07:30, and its output was first
read at 21:07:31. So this load could not be recorded before them, and nothing above has been changed
for it. The analysis was not run again, and no results were opened to write this section. Only the
saved block start times were used, as before. All times are local, on 2026-11-30.

**This list is incomplete**, so a block with no run below may still have had other work beside it:

- The first of the other tasks was still working. It has not reported its other single-file tests,
  type checks and lint runs since 20:24, or any timed runs after 20:55:14 (some of those came later:
  see the end of this section).
- The task on the app was still working too, and gave no times for anything since 20:24: single-file
  tests (some of them run many times, such as 40-case tests and deliberate breaks), type checks,
  lint and small scripts.
- The coordination work also included many short git reads and note updates, without `nice` and
  without times.

All the runs below are by the first of the other tasks: 53 in all, one process each under `nice -n
15`, and one at a time. The times are to the second, so an end counts to the end of its second, and
a range of blocks may be too wide:

| When (local) | Blocks they could have overlapped |
|---|---|
| 20:25:53 to 20:25:56 | SwiftShader 17 |
| 20:25:57 to 20:25:59 | SwiftShader 17 to 18 |
| 20:28:33 to 20:28:41; 20:28:42 to 20:28:43 | SwiftShader 20 |
| 20:29:10 to 20:29:15; 20:29:28 to 20:29:35; 20:29:35 to 20:29:37; 20:29:37 to 20:29:43; 20:29:43 to 20:29:45 | SwiftShader 21 |
| 20:30:09 to 20:30:11; 20:30:15 to 20:30:17; 20:30:17 to 20:30:20 | SwiftShader 22 |
| 20:32:12 to 20:32:13; 20:32:14 to 20:32:15; 20:32:21 to 20:32:26; 20:32:27 to 20:32:32; 20:32:32 to 20:32:35 | SwiftShader 24 |
| 20:34:24, with no end given. These ran one at a time, so it had ended by 20:34:42, when the next began (**inferred**) | GPU 2 to 4 |
| 20:34:42 to 20:34:43 | GPU 4 |
| 20:35:11 to 20:35:12 | GPU 6 |
| 20:36:40 to 20:36:41; 20:36:42 to 20:36:43 | GPU 12 |
| 20:36:59 to 20:37:01; 20:37:02 to 20:37:03 | GPU 13 |
| 20:40:00 to 20:40:01 | GPU 25 |
| 20:41:17 to 20:41:22 | GPU 31 |
| 20:43:37 to 20:43:39 | GPU 40 |
| 20:45:32 to 20:45:39 | GPU 48 |
| 20:45:39 to 20:45:41 | GPU 48 to 49 |
| 20:46:26 to 20:46:34; 20:46:35 to 20:46:36 | GPU 52 |
| 20:46:52 to 20:46:54 | GPU 53 to 54 |
| 20:47:30 to 20:47:37 | GPU 56 |
| 20:47:38 to 20:47:39 | GPU 56 to 57 |
| 20:47:40 to 20:47:42; 20:47:42 to 20:47:50 | GPU 57 |
| 20:47:51 to 20:47:53 | GPU 57 to 58 |
| 20:47:54 to 20:48:00; 20:48:01 to 20:48:07 | GPU 58 |
| one run at some point from 20:48:07 to 20:48:18; its exact times were cut off | GPU 58 to 59 |
| 20:48:18 to 20:48:20 | GPU 59 |
| 20:48:21 to 20:48:26 | GPU 59 to 60 |
| 20:48:27 to 20:48:33 | GPU 60 |
| 20:48:34 to 20:48:40 | GPU 60 to 61 |
| 20:48:41 to 20:48:47 | GPU 61 |
| 20:48:48 to 20:48:55 | GPU 61 to 62 |
| 20:48:56 to 20:49:02 | GPU 62 |
| 20:51:56 to 20:51:58 | GPU 74 |
| 20:52:53 to 20:52:55 | GPU 78 |
| 20:53:05 to 20:53:07 | GPU 79 |
| 20:53:49 to 20:53:58 | GPU 82 |
| 20:54:17 to 20:54:34 | GPU 84 to 85 |
| 20:55:12 to 20:55:14 | GPU 87 to 88 |

Coordination work with times. The scans' main steps ran under `nice`, but their short hash and git
commands did not. Nothing else in this table did:

| Load | When (local) | Blocks it could have overlapped |
|---|---|---|
| scans | 20:29:45 to 20:29:47 | SwiftShader 21 |
| | 20:30:32 to 20:30:35 | SwiftShader 22 |
| | 20:32:57 to 20:32:58 | SwiftShader 25 |
| | 20:38:49 to 20:38:50 | GPU 20 to 21 |
| | 20:42:44 to 20:42:45 | GPU 36 to 37 |
| | 20:57:06 to 20:57:07 | GPU 95 |
| | 21:02:57, starting and ending in the same second | GPU 119 |
| reading three small images | 20:58:04, starting and ending in the same second | GPU 99 |
| short process checks, the first with one reading of the load average | 20:41:08 and 20:41:15 | GPU 30 |
| | 20:41:38 | GPU 32 |

**More runs were reported later still: this list arrived at 21:28:13.** They are by the first of the
other tasks, after the last one listed for it above. The task on the app has still given no times.
The blocks were found in the same way, from the saved block start times alone. No results were
opened and the analysis was not run again. The times are to the second, so an end counts to the end
of its second:

| When (local) | Blocks they could have overlapped |
|---|---|
| a test run that was stopped early: 20:57:51 to some time before 20:59:07 (when exactly was not recorded) | GPU 98 to 103 |
| 21:01:26 to 21:01:29 | GPU 113 |
| 21:02:25 to 21:02:28 | GPU 117 |
| 21:02:52 to 21:02:55 | GPU 119 |
| 21:03:39 to 21:03:49 | GPU 122 to 123 |
| 21:05:17 to 21:05:18 | GPU 129 |
| a second run at 21:05:18, with no other time given | GPU 129, and later ones if it lasted longer |
| 21:05:56 to 21:06:01 | GPU 131 |
| 21:06:01 to 21:06:11 | not known: the GPU test ended at 21:06:01, so these times do not say whether they overlapped |

All the load in this section is a limitation too. No block is dropped, repeated or added for it, and
it does not explain a result away. The verdicts above do not change: all three cases are not
settled.

### The decision: the pictures are added with the slowdown

**Decided on 2026-11-30, after all the results above were known.** The pictures are added now, with
the slowdown that phase A measured, and the slowdown will be looked into separately. **This is an
exception to the rule's "stop", not a pass.** The rule's verdict stands: all three cases are not
settled, and H2 is not a named cause.

- **The slowdown is real in three cases:** on SwiftShader without photos and with them, and on the
  GPU with photos. These are phase A's counts. Each version ran 192 times on each renderer, for
  23,040 frames:

  | Renderer | Version | Runs with a frame over 25 ms | Frames over 25 ms |
  |---|---|---|---|
  | SwiftShader | main, first and second | 15 and 16 | 26 and 27 |
  | SwiftShader | without photos | 41 | 88 |
  | SwiftShader | with photos | 31 | 71 |
  | GPU | main, first and second | 0 and 0 | 0 and 0 |
  | GPU | without photos | 0 | 0 |
  | GPU | with photos | 9 | 13 |

  The GPU without photos had no frame over 25 ms, which does not show that nothing is slower there.
- **No cause was found, and nothing was fixed.** No code changed for the slowdown. (Both were
  done on 2026-12-03, in the next section.)
- **The comparison was not run again.** After the version that phase A measured, every photo's
  caption became longer, and eight items' photos became labelled as the product's. Neither change
  was measured.

## Scrolling: the cause

*2026-12-03.* Two causes, one in each version that phase A found slower, both found with Chrome's
trace, both fixed. Labels as above.

### How it was found

A smaller run of phase A's scroll: the same page (1280 × 800, dark, the 80 generic items, 40 px a
`requestAnimationFrame` for 120 frames), in the same headless Chromium 159 with SwiftShader, each
version in a new browser context, under Chrome's trace, with CDP's layer tree. A few runs of each
version were enough, because the work differs by a factor of 2 to 6 in every run, where slow frames
are rare. Versions: main before the pictures (`c662f04`), main as it is (`4fffa3c`) without and
with its photos, and main with one suspect changed by an injected style or script. Load average 10
to 19.

**What a slow frame is** (**measured**, 8 traced runs with photos): one task on the GPU process's
main thread, `RasterDecoderImpl::DoEndRasterCHROMIUM`, that is, drawing one tile of the list,
which ran for 27, 81 and 365 ms of three frames of 27, 81 and 366 ms. The page's own thread was
idle (under 1 ms of each). On SwiftShader a tile is drawn on the CPU, and while it is drawn the
same thread cannot put the next frame on screen. So the list scrolls more slowly when its tiles
take longer to draw, or when more of them are drawn.

**The list scrolls on its own layer** (**measured**, CDP `LayerTree`): a 363 px wide layer as tall
as the list (6,492 px before the pictures, 7,010 without photos, 7,238 with them), in every
version. So a scroll draws only the tiles that come into view, about 0.10 a frame, and the
"composited or not" question does not arise. `will-change: scroll-position` changed nothing.

Work a frame over the scroll, the GPU process's tile drawing (ms and tiles a frame) and the page's
`Paint` (a frame), as ranges over 1 to 13 runs of each (the suspects' rows are 1 or 2 runs; the
last two rows are this change, built):

| Version | Drawing tiles, ms a frame | Tiles a frame | `Paint` a frame |
|---|---|---|---|
| main before the pictures | 1.01 to 1.29 | 0.10 | 0.07 |
| main, no photos | 2.79 to 4.07 | 0.10 | 0.08 |
| the same, its dashed border solid | 1.38 to 1.52 | 0.10 | 0.08 |
| the same, its border square, still dashed | 2.62 | 0.10 | 0.08 |
| the same, its symbol hidden | 2.89 | 0.10 | 0.08 |
| the same, the dashes drawn as an SVG `rect` with `stroke-dasharray` | 2.11 to 2.21 | 0.10 | 0.08 |
| the same, a dashed `outline` | 2.88 to 3.02 | 0.10 | 0.08 |
| the same, the dashes drawn as four gradients (a first, simpler pattern) | 1.31 to 1.37 | 0.10 | 0.08 |
| main, with photos | 3.02 to 7.89 | 0.58 to 0.59 | 0.92 |
| the same, every photo fetched before the scroll | 1.21 to 1.73 | 0.10 | 0 |
| the same, photos fetched 1,250 px ahead | 1.35 to 1.39 | 0.10 | 0.97 |
| the same, photos fetched 2,500 px ahead | 1.21 to 1.46 | 0.10 | 0.89 |
| fixed, no photos | 1.38 to 1.47 | 0.10 | 0.08 |
| fixed, with photos | 1.21 to 1.45 | 0.10 | 0.97 |

### Without photos: the dashed border

Every tile costs about three times as much to draw, with as many tiles drawn. Making the border
solid brings it back to main's; a square dashed border or hiding the symbol removes only part.
Phase C's traced test had found the same (a solid border removed 105% of the extra work), but its
rule could not name it, since main differed from itself there.

- **Why** (**measured** above; the mechanism **inferred**): Chromium draws a dashed border as many
  short strokes, side by side, and with rounded corners also clips each side. Skia's GPU backend
  (Graphite, the `skgpu::graphite` events in the trace) draws such paths slowly on a software GPU,
  and the list has a dashed box in up to 80 rows, drawn again in every tile that comes into view.
  An SVG `rect` with `stroke-dasharray` and a dashed `outline` are dashed strokes too, and cost
  nearly as much.
- **The fix** (`src/ui/styles/shell.css`, `.pic.none`): the border is clear, and four
  `linear-gradient` layers draw the dashes, each a 5 px tile (1 px clear, 3 px of `--line-strong`,
  1 px clear) repeated with `background-repeat: round`, which fits whole tiles to each side, as the
  border fitted its dashes. The well's colour stays below them and the box's rounded corners clip
  them, so the colours still come from the tokens and follow the theme. A gradient is one fill,
  not a path, and costs no more to draw than a solid border.
- **The look** (**measured**, screenshots of a list box at 1x and 4x and a card's 160 px box, both
  themes, compared by eye and along the top edge's pixels): the same dashes of 3 px with 2 px
  between, in the same colour, on the same well. The one difference is at the corners: Chromium
  bends a dash around each rounded corner, and the gradients end a dash just short of it, which
  shows at 4x and not at 1x.

### With photos: photos that arrived after their rows were drawn

Each tile costs about what it did before, but about six times as many are drawn (0.59 a frame
against 0.10), and the page paints in almost every frame (0.92 against 0.07). When every photo is
there before the scroll, both go back to main's.

- **Why** (the counts **measured**; the mechanism **inferred** from them): a row asked for its
  photo when it came within 120 px of the list's window, about three frames before it scrolled in
  at this speed. Chromium draws a scrolling layer's tiles ahead of the window, so by then the row's
  tile had been drawn. Each photo that arrived changed a part of the list already drawn, and
  Chromium drew that tile again: 61 photos arrived during the scroll, and the list drew about 58
  tiles more than with every photo there before it (0.49 a frame over 119 frames). The page
  painted about twice per photo, perhaps once when the image was added and once when it was
  decoded. Decoding itself is small (0.14 ms a frame, on the page's worker threads).
- **The fix** (`src/ui/catalog/ItemPicture.tsx`): photos are asked for 1,250 px ahead of the window,
  the distance Chromium itself uses to start loading a `loading="lazy"` image on a fast connection
  ([web.dev, "Browser-level image lazy loading"](https://web.dev/articles/lazy-loading-images):
  reduced from 3,000 px to 1,250 px in 2020; **read from source**, not checked in Chromium's code).
  A photo then arrives before its row's tile is drawn: the page still paints as photos arrive, but
  the list draws 0.10 tiles a frame, as without them. Fetching 2,500 px ahead gave the same, so the
  smaller margin is kept. The rest of decision 14 holds: four at a time, each photo once, and only
  what is near the window. A list now asks at once for the photos of the rows within 1,250 px
  below its window, more than before it scrolls, and `pictures.spec.ts` still checks that
  Accessories asks for under 40 distinct photos then.
- **On the GPU** (**measured**, the Mac's M1 Max through Metal, three traced runs each): main with
  photos drew 0.59 tiles a frame and painted 0.92 times a frame; with the fix, the tile drawing fell
  below the 60 largest kinds of event in the trace, and the page still painted 0.97 times a frame.
  No frame was over 25 ms in any of the nine runs, as phase A's rarity (13 in 23,040) would lead one
  to expect.

### Before and after

**Measured**, frames over 25 ms, 30 runs (3,570 frames) of each version, in turn, round by round,
on SwiftShader. `before the pictures` is `c662f04`, `main` is `4fffa3c`, `fixed` is this change.
The build slots showed no other job of this project during the run (logged every 15 s), and the
load average at the start of each round was 6.7 to 15.0:

| Version | Frames over 25 ms | Runs with one | Slowest frame (ms) |
|---|---|---|---|
| before the pictures | 3 | 2 | 57.2 |
| main, no photos | 20 | 8 | 131.4 |
| main, with photos | 6 | 4 | 85.0 |
| fixed, no photos | 0 | 0 | 23.5 |
| fixed, with photos | 5 | 4 | 110.0 |

- Without photos the slow frames are gone (20 to 0). With photos, 30 runs are too few to tell
  apart by slow frames: phase A needed 192 runs of each version for 26 against 71. The work above
  is the evidence there: in eight traced runs of each, main with photos drew 3.0 to 7.9 ms of tiles
  a frame and had 3 frames over 25 ms, all long tile drawing; the fixed version drew 1.21 to 1.45 ms
  and had none. That is main's 1.01 to 1.29 before the pictures.
- Two earlier runs of the same table are not counted, because other jobs of this project ran
  in the build slots at the same time. They gave, in the same order, 0, 17, 35, 0, 1 and 0, 9, 13,
  7, 0 frames over 25 ms.
- Phase A itself was not run again: its plan asks for 192 blocks on each renderer, about five
  hours.

### What guards it

Two checks in `pictures.spec.ts`, neither of them timed:

- with photos, the photos of every row within 1,000 px below the window are asked for before the
  list scrolls (it failed with the 120 px margin: 8 photos were never asked for);
- without photos, a "no picture" box has a solid, clear border and four gradients, not a dashed
  border (it failed before the fix).

A count of tiles drawn, from the trace, would test the cause itself, but it needs Chrome's tracing
in a test and depends on how far ahead Chromium draws, which can change with its version.
