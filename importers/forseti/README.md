# Forseti importer

Builds `catalogs/forseti/catalog.json`, `offers.json` and `sections/` (layer 1, design §3.1, §11)
from two inputs: a snapshot of the Forseti shop and the Forseti technical catalogue (PDF), and
`pictures/` from the snapshot and the shop's photos ([below](#photos)).
`families/` and `overrides.json` are hand-written and the importer never touches them.

## Running it

Python 3.11 or later, with [PyMuPDF](https://pypi.org/project/PyMuPDF/) for the PDF; everything
else is the standard library. Run it with the isolated interpreter (`-I`) of a virtual environment:

```sh
python3 -m venv .cache/forseti/venv
.cache/forseti/venv/bin/pip install pymupdf
.cache/forseti/venv/bin/python -I importers/forseti/import_forseti.py fetch .cache/forseti/snapshots/<date>
.cache/forseti/venv/bin/python -I importers/forseti/import_forseti.py build .cache/forseti/snapshots/<date> <catalogo_forsetiA4.pdf>
```

`python3 -I importers/forseti/import_forseti.py skus <snapshot>` prints the snapshot's orderable SKUs
(the variations, and the products without any: 1,196 of them); `src/catalog/forseti-orderable-skus.json`
is that list, and `build` refuses to write unless every one of them has an offer.

`read-groove <catalogo_forsetiA4.pdf> <page> <xref> <w> <h> <face> <at> [<x0,y0,x1,y1>]` prints the
raw readings of one groove of a profile drawn as a raster image (the image `xref` on `page`, the
profile `w` by `h`, the groove on `face` at `at`, optionally cropped to leave dimensions out). The
build does not run it: its readings, calibrated against the dimensions the page prints, are the
reviewed values of `OWN_GROOVES` in `tables.py`, each with its range (`docs/notes/x9-f8-f9.md`).

`check-traces <catalogo_forsetiA4.pdf>` measures a trace's local uncertainty against ground truth:
on the four pages that draw a raster under a vector outline of the same profile, it traces each
raster as the build does and prints the farthest the trace lies from the vector outline, either
way, in pixels and millimetres. It exits 1 if any exceeds `TRACE_LOCAL_PX` in `tables.py` (1.5),
the local uncertainty every traced section states in `from.uncertainty`
(`docs/notes/forseti-traced-sections.md`).

`fetch` refuses a folder that exists, so each snapshot is new and whole. `build` writes into
`catalogs/forseti` (or a third argument), prints what it emitted and what it left out, and fails
rather than guess when the data is not where the tables say. `.cache/` is not committed.

`alukit catalog import forseti` runs the same `build` and finds its inputs for you: each from its
flag, else its environment variable, else `.cache/forseti/`. It says which is missing, and how to
get it, rather than run; it reads the network only with `--fetch`, which first takes a new snapshot
(into `--snapshot`, else `.cache/forseti/snapshots/<today>`).

| Input | Flag | Variable | In `.cache/forseti/` |
|---|---|---|---|
| Python with PyMuPDF | `--python` | `FORSETI_PYTHON` | `venv/bin/python` |
| the shop's snapshot | `--snapshot` | `FORSETI_SNAPSHOT` | the newest `snapshots/<date>` with a `manifest.json` |
| the catalogue | `--pdf` | `FORSETI_PDF` | `catalogo_forsetiA4.pdf` |

`--out <dir>` writes somewhere other than `catalogs/forseti`.

The same snapshot and PDF give byte-identical files. `src/catalog/builtin.test.ts` runs the build
twice and compares both runs with the committed files when `FORSETI_SNAPSHOT`, `FORSETI_PDF` and
`FORSETI_PYTHON` (an interpreter with PyMuPDF) are set; otherwise it skips.

## Photos

**The photos come with the catalog**, in `catalogs/forseti/pictures/`, so a fresh clone shows
them with nothing to download. These two commands are only for updating them, after a new
snapshot and `build`:

```sh
.cache/forseti/venv/bin/python -I importers/forseti/import_forseti.py pictures .cache/forseti/snapshots/<date>
.cache/forseti/venv/bin/python -I importers/forseti/import_forseti.py build-pictures .cache/forseti/snapshots/<date>
```

1. **See what changed.** `pictures --plan <snapshot>` prints each item's photo, how it was matched
   (`sku`, `offer`, `product` or `reviewed`) and what it may be said to show. It asks for nothing,
   and one snapshot always gives one plan.
2. **Download.** `pictures` gets the photos not there yet into `.cache/forseti/pictures` (or a
   second argument), which git ignores, and records each one's URL, hash, size, type and date in
   `manifest.json`. It makes one request at a time, over a second apart, follows robots.txt, takes
   only https URLs on the shop's own host (redirects included), and stops if the shop refuses or
   answers with a page. If it stops, find out why before running it again; never work around it. A
   later run keeps the files that are whole, and removes its own that no item uses. It needs a
   WebP decoder to check each file: libwebp's `dwebp` (its package is `webp`), or macOS's own
   `sips`.
3. **Look at every new photo** beside its product's name and the items it is used for. Where it is
   said to show one item (`item` in the plan), check what can be checked: its proportions or parts
   against the item's sizes, and whether another photo is the same picture resized, recropped,
   mirrored, sharpened, recoloured or edited. Comparing files or small grey grids missed some of
   those before. Two items that share a picture are both labelled as the product's, unless
   something shows that it is of that very item; a recolour does not. How many the photo shows,
   and any part beside the item, need no correction: no label says what you get. Put corrections
   in `tables.py`, never in the generated files: `PICTURE_DRAWINGS` for a drawing in place of a
   photo, `PICTURE_COPIES` for one picture uploaded more than once, and `PICTURE_BY_ITEM` for one
   item. Then run `pictures` again.
4. **Build.** `build-pictures` makes `catalogs/forseti/pictures` (or a third argument) from the
   snapshot, the catalog and the downloads, with no requests, and the same inputs give the same
   bytes. It leaves out metadata and records what it removed, and the picture's own data is copied
   byte for byte. It writes nothing if a photo is missing, damaged or over the limits (300 kB a
   file, 40 MB in all), or is said to show one item when another has the same file. To look at a
   build before it replaces the catalog's, build it somewhere else and run `alukit serve` with
   `FORSETI_PICTURES` set to that folder.
5. **Test.** `src/catalog/pictures.test.ts` checks every committed file against the manifest, and
   runs `build-pictures` twice and compares both with the committed folder when `FORSETI_SNAPSHOT`
   and `FORSETI_DOWNLOADS` (the downloads' folder) are set. `src/server/picture-coverage.test.ts`
   holds how each item of the built-in catalogs is shown, so its counts change with the photos.

The tests of the commands themselves need only Python's standard library and reach no network
(`python3 -I importers/forseti/tests/test_pictures.py`); `pnpm test` runs them. Why each choice was
made is in [`docs/notes/catalog-pictures.md`](../../docs/notes/catalog-pictures.md).

## Shop drawings

Some variations' pictures on the shop are dimensioned drawings of the part, named by its SKU
(`/wp-content/uploads/2026/03/CT100-388.webp`, `CN30-01.webp`, …). Ten of them were read for the
brackets' and quick connectors' sizes that the catalogue doesn't print: CN30-01, CN30-01R,
CN40-01, CN45-01, CN50-01-1, CT100-388, CT100-788, CT38-06, CT75-07-1 and CTP01-01, fetched on
2026-12-04, one request every 2 s, https on the shop's own host only. They are kept in
`.cache/forseti/raw/drawings/` with a `manifest.json` that gives each file's URL, fetch date,
SHA-256 and size; like every raw download, they are not committed.

The build reads none of them. A size read off one is a reviewed value in `families/` (by hand,
layer 2), an estimate with its range, and its note names the drawing and the printed size that
scales it; the item's `docs` cite the drawing's URL through `MODELLED_CONNECTORS` in `tables.py`
(an entry there is a catalogue page or a `url:` ref). How each was read is in
[`docs/notes/forseti-l-shapes.md`](../../docs/notes/forseti-l-shapes.md). To read one again,
fetch it into a new folder the same way and compare its hash with the manifest's.

## What it reads

**The shop**, through the WooCommerce Store API (`/wp-json/wc/store/v1/`): categories, every
product, every variation (from `products?type=variation`, read again when a pass misses ids), and
the product page of each profile, which alone states the cut rule (minimum and maximum length,
resolution, tolerance, price step). GET only, at most one request per second, under the user agent
in `forseti_importer/fetch.py`. `manifest.json` in the snapshot records every request and the read
date, which becomes the `read` of every shop fact the build emits.

From it come items (name, code, finish options, thread, length, insertion, the dimensions a
description tabulates, and the standard a screw is made to where its type fixes it, from
`STANDARDS` in `tables.py`, as an estimate: the shop names none), offers (regular and sale price in minor units, pack, kit contents, stock
length, cut rule, stock and shipping mass) and the material's identity. A price the shop lists at 0
is no price: the offer's `regular_minor` is null, with a note saying so beside its source
([`docs/notes/zero-price.md`](../../docs/notes/zero-price.md)).

**The catalogue**, `catalogo_forsetiA4.pdf` ("Catálogo técnico 2020", 96 pages). The build checks
its SHA-256 against `forseti_importer/tables.py`: page numbers in the tables hold for that file
only. From it come the profiles' printed area, IX, IY and mass (pp. 11–21), the alloy (p. 6), and,
where a page draws the section as vector paths, the exact outline: line segments chained into
rings, scaled by the printed width, centred, and turned into the section frame. Groove types are
measured on those outlines and checked against the printed opening. A section's cores, where an
end tap is cut, are the bores its page prints: on an exact outline, the holes whose inscribed
circle is a printed diameter, each count checked; on a parametric envelope, `bores` at the printed
positions, with the base-40 corner holes measured on the exact outlines that have them. Where a
page draws the section as a raster image, the build traces it (`TRACES` in `tables.py`, `trace.py`):
the image's 50 % coverage contour, its scale and its outline stroke's margin fitted to the
dimensions the page prints, the margin taken off by an exact inner offset. A trace becomes the
section (fidelity `traced`) only within 2 % of the published area and 4 % of the published
inertias; otherwise the section stays the envelope and its note gives the trace's errors
([`docs/notes/forseti-traced-sections.md`](../../docs/notes/forseti-traced-sections.md)). Each core
carries the threads the vendor labels it with, from `CORE_THREADS` in `tables.py`: the drawing's
label where it prints one, else the shop description's, checked to be in it
([`docs/notes/section-cores.md`](../../docs/notes/section-cores.md)).

## Where the judgement lives

`forseti_importer/tables.py` holds every mapping the build does not derive: which product families
are emitted, how attributes classify, which pages hold which profile, which kit lines name no
code, the catalogue's IX/IY convention (IX is about the axis along the long side). A review reads
that file, not the code. A product no rule names becomes a `generic` item, so every orderable SKU has an offer; every profile
stem has a section (exact where the page draws a vector outline, traced where its raster drawing
passes the check, otherwise a parametric T-slot envelope).
Choices of M2b are in `docs/notes/m2b-decisions.md`.

| Module | Does |
|---|---|
| `fetch.py` | the snapshot |
| `store.py` | reads a snapshot: products, variations, prices, cut rules |
| `pdfcat.py` | the catalogue's tables, vector outlines and groove measurements |
| `trace.py` | raster drawings traced into outlines: coverage contours, the stroke's margin calibrated and taken off, bores snapped |
| `raster.py` | `read-groove`'s raw readings of one groove off a raster image |
| `geometry.py` | rings, nesting and section properties (standard library) |
| `build.py` | profiles, the M2a hardware families, kits, and the coverage check |
| `rest.py` | the rest of the shop (M2b): every other product, classified by the rules in `tables.py` into fastener, connector, accessory, panel or `generic` |
| `emit.py` | canonical JSON: key order kept, ids in the catalog's order, 100 columns |
| `pictures.py` | each item's photo: which one, the downloads, and the catalog's copy of them |
