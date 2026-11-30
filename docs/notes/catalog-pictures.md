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
| `forseti` accessory | 151 | 19 | 132 | 0 | 0 |
| `forseti` bar | 31 | 26 | 4 | 1 (section, exact) | 0 |
| `forseti` carriage | 8 | 0 | 8 | 0 | 0 |
| `forseti` connector | 100 | 29 | 71 | 0 | 0 |
| `forseti` fastener | 235 | 6 | 229 | 0 | 0 |
| `forseti` generic | 497 | 158 | 339 | 0 | 0 |
| `forseti` panel | 12 | 3 | 9 | 0 | 0 |
| `std` bar | 9 | 0 | 0 | 9 (section, parametric) | 0 |
| `std` fastener | 10 | 0 | 0 | 9 (standard's sizes) | 1 |
| `ref-hiwin` bar | 4 | 0 | 0 | 4 (section, parametric) | 0 |
| `ref-hiwin` carriage | 8 | 0 | 0 | 8 (bounding box) | 0 |
| **All** | **1,065** | **241** | **792** | **31** | **1** |

- **No picture**, one item: `std:anchor-M10-wedge`, whose data gives its thread alone.
- **A drawing for want of a photo**, in Forseti: PF30-04 (decision 6).
- **Without the photos** (**measured**, the same test), 138 Forseti items are drawn (31 bars, 99
  fasteners and 8 carriages) and 896 show their kind's symbol.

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
5. **Copies.** Image ids do not say that one picture was uploaded twice. Photos were compared as
   files, by a 32 × 32 grey grid, and again cropped to their subjects, which finds one picture at
   two scales, and each close pair was judged by eye. That missed copies whose colour or contrast
   had been changed, so a last search compared what such a change keeps: the subject's outline,
   its grey levels after removing their mean and spread, and its edges. It finds the four
   pairs of known copies that are two files (edges 0.95 to 0.99, **measured**); the other four
   groups are one file each, or are not shown. It listed 18 pairs, each looked at beside the other,
   the closest also fitted to each other. They showed that the 1 cv and the 2 cv inverters, judged
   different before, are one photo, sharpened (correlation 0.98 once fitted), and that a black
   screw's photo is the one 41 others have, in black. `PICTURE_COPIES` lists 9 groups, 21
   images, whose pictures may not be said to show one item alone: hinges and couplings in several
   sizes, inverters, a NEMA 17 and a NEMA 23 motor. Two guards keep this true for later snapshots,
   for identical files: `build-pictures` refuses a file said to show one item when another has it
   too, and the server lowers such a claim to the product.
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
   **Doubts left:** most photos give no size to check, so "photo of this item" means the shop's
   photo of it and no other item, not a measured size. A shared photo may show another colour or
   finish (a black sheet's shows the white one), which its label says. The copy searches use
   thresholds, so a heavily edited copy could be missed.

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
    however many items have it, when its row comes within 120 px of the list's window, at most four
    at once, since a browser gives a host six connections and the event stream keeps one. A row
    that leaves before its turn is not fetched. A picture's box has its full size from the start,
    so nothing moves when it arrives.

## Drawings

15. **Only sourced lengths are drawn** (`src/mesh/item-figure.ts`). A screw, nut or washer is
    layers about its axis, from its standard and sizes. A carriage or any other item with a
    bounding box is that box, and says so. A project's plate or bent angle is its shape as the 3D
    view draws it, and a placeholder is its box. A bar is a short piece of its own section. If a
    size is missing, there is no figure. **Connectors are never drawn from here**, with a box or
    without: their shapes are designed on their own. A shape is a member of `Figure`
    (`src/mesh/figure.ts`), which says how to add one.
16. **Each label says how exact a drawing is:** from the standard's sizes (with no threads,
    chamfers or socket depth), from an exact, traced or parametric section, as the 3D view shows
    it, or its bounding box only.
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
    picture". The card's picture has a text alternative and a visible caption: "Photo of this
    item.", or "The shop's photo for this product. It may show another size, colour or version."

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
