"""Reviewed tables: every judgement the importer makes, in one place, so a review reads them here
instead of in the code (design §11: "from a reviewed table in the importer").

Each table says what it maps and where the mapping comes from. A product the tables do not name
is classified, counted and reported, and not emitted: the families below are the ones whose
parsing is written and checked.
"""

from __future__ import annotations

import re

#: The PDF catalogue these tables were reviewed against ("CATÁLOGO TÉCNICO 2020", 96 pages,
#: created 2022-12-12). The page tables below hold for this file only, so the build refuses any
#: other: a new edition is re-reviewed, then its hash and read date go here.
PDF = "catalogo_forsetiA4.pdf"
PDF_SHA256 = "b40759b99c8ef31aa806d655adcaaa677244844d51c8657b0ca24fa76b32831d"
PDF_READ = "2026-11-26"

# --- Products --------------------------------------------------------------------------------

#: A profile product: PF<series>-<type>[letter][-pp]-c<n>[p<n>], simple. The `-c7` (or `-C9P1`)
#: tail is not a finish (survey §1); `-pp` is the black finish.
PROFILE_SKU = re.compile(r"^(PF\d\d-\d\d[A-Z]?)(-pp)?-c\d+(?:p\d+)?$", re.I)

#: Product families by the parent's (or simple product's) SKU, exactly as the shop lists it.
#: Value: (family, kind, subtype). Families not listed here are left for M2b.
FAMILY_BY_SKU: dict[str, tuple[str, str, str | None]] = {
    "HGXX-01R-c12p2": ("rail", "bar", None),
    "HGHXX-01CA": ("carriage", "carriage", None),
    "HGWXX-01CC": ("carriage", "carriage", None),
    "PCI3-XX-XX": ("socket-screw", "fastener", "screw"),
    "PCI4-XX-XX": ("socket-screw", "fastener", "screw"),
    "PCI5-XX-XX": ("socket-screw", "fastener", "screw"),
    "PCI6-XX-XX": ("socket-screw", "fastener", "screw"),
    "PCI6-XX-ZP-XX": ("socket-screw", "fastener", "screw"),
    "PCI8-XX-XX": ("socket-screw", "fastener", "screw"),
    "PSM-X-XX": ("hex-nut", "fastener", "nut"),
    "ALM-XX-XX": ("plain-washer", "fastener", "washer"),
    "APM-X-XXX": ("spring-washer", "fastener", "washer"),
    "PAM30X-XX-XX": ("hammer-screw", "fastener", "hammer-screw"),
    "PAM408-XX-XX": ("hammer-screw", "fastener", "hammer-screw"),
    "PAM408-XXI-XX": ("hammer-screw", "fastener", "hammer-screw"),
    "PAM458-XX-XXX": ("hammer-screw", "fastener", "hammer-screw"),
    "PRT20-XX-XXX": ("t-nut", "fastener", "t-nut"),
    "PRT30-XX-XXX": ("t-nut", "fastener", "t-nut"),
    "PRT45-XX-XXX": ("t-nut", "fastener", "t-nut"),
    "PRT50-0X-XX": ("t-nut", "fastener", "t-nut"),
    "BRX16-XX-XX": ("reducing-bush", "fastener", "insert"),
    "CT100-XXX": ("bracket", "connector", "bracket"),
    "CT100-XXXX": ("bracket", "connector", "bracket"),
    "PLUXX-01": ("union-plate", "connector", "plate"),
    "PLU40-01-PP": ("union-plate", "connector", "plate"),
    "CT100-286-K30": ("bracket-kit", "kit", None),
    "CT100-388-K4050": ("bracket-kit", "kit", None),
    "CT100-388-K45B": ("bracket-kit", "kit", None),
    "CT100-788-K4080": ("bracket-kit", "kit", None),
    "CT100-888-K4590": ("bracket-kit", "kit", None),
}

#: Variation attributes (design §11): a size makes separate items, an option an item option, a
#: pack (`Unidades`) a pack, a length a stock offer. `fixings` selects the bare part ("Sem
#: Fixadores"); the "Com Fixadores" variant is a kit whose contents the shop does not state.
ATTRIBUTE_CLASS = {
    "Unidades": "pack",
    "Comprimento": "length",
    "Tamanho Guia Linear": "size",
    "Comprimento do Parafuso": "size",
    "Rosca": "size",
    "Para Parafuso": "size",
    "Rosca Interna": "size",
    "Largura da Cantoneira": "size",
    "Para Perfil": "size",
    "Opção de Fixação": "fixings",
    "Variação": "label",
}

#: Variants the shop lists that name nothing the build can model, with the reason. Each still gets
#: an offer on the item it varies (every orderable SKU maps to an offer), with no contents, and the
#: build reports it.
NOTE_SKU = {
    "PLU40-01-K": "the 'with fixings' variant; the shop does not state what the fixings are",
    "PLU40-01-PP-K": "the 'with fixings' variant, listed at a price of 0; the shop does not state what the fixings are",
}

#: Products that sell one item in different finishes, by SKU: (item, finish, describes the item).
#: The item's fields come from the product marked True; the others add their finish and offer.
FINISH_BY_SKU = {
    "PLU40-01": ("PLU40-01", "galvanised", True),
    "PLU40-01-K": ("PLU40-01", "galvanised", False),
    "PLU40-01-PP": ("PLU40-01", "black", False),
    "PLU40-01-PP-K": ("PLU40-01", "black", False),
}

#: Kit lines that name no code: the item they mean, and why. (A line's code is a pack SKU,
#: <item>-<units>, resolved by the rule that gives item ids.)
KIT_LINE_FIXES = {
    ("CT100-788-K4080", "Arruela de Pressão M8"): (
        "APM-8",
        "the line names no code; its sibling kits list APM-8-10 for the same line",
    ),
}

# --- Profiles ----------------------------------------------------------------------------------

#: Profile pages that give the length range and tolerance but not the price step ("Cada 10mm de
#: corte consome 1 unidade"): the step, and why.
CUT_STEP_FIX = {
    "PF45-11-C6": (10, "the page states no price step; every other cut-to-length profile page says 10 mm"),
}

#: Series and slot class (from the name's "Canal <n>") → the system and groove type ids, and the
#: system's name.
SYSTEMS = {
    (20, 6): ("s20-c6", "c6-20", "Base 20, canal 6"),
    (30, 8): ("s30-c8", "c8-30", "Base 30, canal 8"),
    (40, 8): ("s40-c8", "c8-40", "Base 40, canal 8"),
    (45, 10): ("s45-c10", "c10-45", "Base 45, canal 10"),
    (45, 8): ("s45-c8", "c8-45", "Base 45, canal sextavado M8"),
    # The 50x50 (p. 20) is drawn as a raster image with its own groove printed in it (TRACES): the
    # traced section's groove_dims hold it (its depth is 14.5 where base 40's is 10). The shop says
    # it uses canal 8 fixings and mixes with bases 40 and 45, so its groove type, the interface its
    # T-nuts fit by, is base 40's measured canal-8 groove: an assumption, said in the system's name.
    (50, 8): ("s50-c8", "c8-40", "Base 50, canal 8 (groove of base 40 assumed)"),
}

#: Slot classes the name does not give as "Canal <n>": the 45x90 econômico is "Canal Sextavado
#: M8", a slot for M8 hex heads and nuts, printed 8.3 mm wide (p. 19).
SLOT_BY_STEM = {"PF45-12": 8, "PF30-01C": 8, "PF30-01F": 8}

#: Where each groove type is measured: on the exact outline of one profile, at one groove.
#: (face, centre along the face). The opening is cross-checked against the printed value.
GROOVE_SOURCE = {
    "c6-20": {"profile": "PF20-14", "face": "+y", "at_mm": 0, "printed_opening_mm": 6, "page": 11},
    "c8-30": {"profile": "PF30-02", "face": "+x", "at_mm": 15, "printed_opening_mm": 8.2, "page": 15},
    "c8-40": {"profile": "PF40-01", "face": "+y", "at_mm": 0, "printed_opening_mm": 8.19, "page": 16},
    "c10-45": {"profile": "PF45-02", "face": "+x", "at_mm": 22.5, "printed_opening_mm": 10.2, "page": 18},
    "c8-45": {"profile": "PF45-12", "face": "+x", "at_mm": 22.5, "printed_opening_mm": 8.3, "page": 19},
}

#: Each profile's own groove (after the round-4 acceptance, F9), where the build cannot measure it
#: on a vector outline: a groove type is an interface measured on one profile, and profiles of one
#: type differ (the 40x80's lip is 4, the 40x40 básico's 3.79), so a section states its own. The
#: build measures an exact outline's own groove itself; a section a groove type is measured on
#: needs none. Here:
#:
#: - `printed`: the dimensions the profile's drawing prints, on `page`.
#: - `read`: (value, low, high) read off the profile's raster image (page `page`, image `xref`),
#:   an estimate: `read-groove` (forseti_importer/raster.py) prints the raw readings of each
#:   groove, and the image's line weight is taken out by calibrating against the printed values
#:   on the same image. The range covers the grooves' spread and the calibration's residuals
#:   (at most 0.3 mm on these images: a printed value the calibration does not fit is off by
#:   that much at worst).
#: - `unread`: the dimensions the drawing does not give: no judgement that rests on the profile's
#:   own groove takes another profile's value for them (check says so, as an info).
#: - `note`: how they were read, for the section's `groove_dims.note`.
OWN_GROOVES: dict[str, dict] = {
    # p. 17 prints "8,1" (the opening, over the top right groove), "4" (the lip, at the top left
    # groove), "10" (the depth of the short face's groove) and "22" (its undercut). Its "4,5" is
    # the corner holes' inset (CORNER_HOLES), not a lip. Raw readings of its six grooves (image
    # 189, 3.6 px/mm): opening 7.67, lip 4.22, depth 9.95, undercut 21.57 to 21.61, taper from
    # 6.62 to 6.93, bottom 12.63 to 13.73, hook 14.55 to 14.83, wall 2.00 and 2.28. Against the
    # printed values an empty width reads 0.43 narrow and an edge where material ends going in
    # reads 0.22 deep: bottom +0.43, hook -0.43, wall -0.22; the taper's start is a corner and is
    # taken as read. Its traced outline (TRACES) is the section while it is accepted, and its own
    # groove is then measured on the trace (taper from 7.15, bottom 13.34, hook 14.33, wall 1.85,
    # each within these ranges or overlapping them); these readings are the envelope's, should the
    # trace be left out.
    "PF40-02": {
        "page": 17, "xref": 189,
        "printed": {"opening_mm": 8.1, "lip_mm": 4, "depth_mm": 10, "undercut_mm": 22},
        "read": {"taper_from_mm": (6.8, 6.5, 7.1), "bottom_mm": (13.6, 13.0, 14.2),
                 "hook_mm": (14.3, 14.0, 14.6), "wall_mm": (1.9, 1.6, 2.2)},
        "note": ("opening, lip, depth and undercut as p. 17 prints them; the taper, the bottom and "
                 "the lips' hooks read off its raster image, the line weight taken out against the "
                 "printed values"),
    },
    # p. 20's image prints "4" (the lip of the left face's grooves), "10" (the depth of the right
    # face's grooves) and "22" (their undercut); no opening. Raw readings of its eight grooves
    # (image 238, 3.138 px/mm, cropped to x 85..350, y 108..372 to leave the dimensions out):
    # opening 7.55 to 7.66, lip 4.47 to 4.57, depth 9.79 to 10.11, undercut 21.31 to 21.48, taper
    # from 6.88 to 7.03, bottom 11.58 to 13.80, hook 14.46 to 14.65, wall 2.97 to 3.21. An empty
    # width reads 0.61 narrow and an edge where material ends going in 0.52 deep: opening and
    # bottom +0.61, hook -0.61, wall -0.52.
    "PF40-03B": {
        "page": 20, "xref": 238, "crop": (85, 108, 350, 372),
        "printed": {"lip_mm": 4, "depth_mm": 10, "undercut_mm": 22},
        "read": {"opening_mm": (8.2, 7.9, 8.5), "taper_from_mm": (7.0, 6.7, 7.3),
                 "bottom_mm": (13.3, 12.2, 14.4), "hook_mm": (13.9, 13.6, 14.2),
                 "wall_mm": (2.6, 2.3, 2.9)},
        "note": ("lip, depth and undercut as p. 20's drawing prints them; the opening, the taper, "
                 "the bottom and the lips' hooks read off its raster image, the line weight taken "
                 "out against the printed values"),
    },
    # Closed profiles: each face is drawn with its cover in the slot. p. 17 prints the groove
    # behind the 40x40 fechado's cover ("8,2", "22", "10", "4"); the cover hides the chamber's
    # taper and the lips' undersides. p. 14 prints the 30x30 fechado's depth ("7,10") and
    # undercut ("18"), and no opening or lip; its vector outline is the closed face.
    "PF40-04": {
        "page": 17,
        "printed": {"opening_mm": 8.2, "lip_mm": 4, "depth_mm": 10, "undercut_mm": 22},
        "unread": ["taper_from_mm", "bottom_mm", "hook_mm", "wall_mm"],
        "note": ("opening, lip, depth and undercut as p. 17 prints them; the drawing shows each "
                 "face closed by its cover, which hides the chamber's taper and the lips' undersides"),
    },
    "PF30-04": {
        "page": 14,
        "printed": {"depth_mm": 7.1, "undercut_mm": 18},
        "unread": ["opening_mm", "lip_mm", "taper_from_mm", "bottom_mm", "hook_mm", "wall_mm"],
        "note": ("depth and undercut as p. 14 prints them; the drawing shows each face closed by "
                 "its cover, so the opening, the lips and the chamber's taper are not drawn"),
    },
}

#: Profile stems this import emits, with what the shop's name does not say.
#:
#: - `w`, `h`: the section's width (x) and height (y). A name "AxB" is A wide and B tall, so
#:   sections stand tall.
#: - `drawn`: the catalogue drawing's width and height. When they are swapped against (w, h), the
#:   vector outline is turned 90° into the section frame.
#: - `outline`: the half of the page holding the vector outline, when the page has one
#:   (survey §4); otherwise `bores` makes a parametric T-slot envelope.
#: - `bore`: the core bore's diameter as printed on the drawing; `bores`: their centres in the
#:   section frame, for the parametric envelope.
#: - `cores` (exact outlines): every bore diameter the drawing prints, with how many holes have it.
#:   The build finds them among the outline's holes by their inscribed circle (CORE_MATCH_MM) and
#:   fails unless each count is met: geometry alone cannot tell a core from a pocket, so the
#:   printed diameter says which holes are cores (docs/notes/section-cores.md).
#: - `corners` (parametric): the profile has the base-40 corner holes (CORNER_HOLES), as its page
#:   draws them.
#:
#: The printed IX and IY do not follow the drawing: for every rectangular profile the catalogue
#: gives IX about the axis along the long side (the weak axis) and IY about the other. Checked
#: against the five rectangular vector outlines: the 20x60 is drawn standing and the 30x60, 45x90
#: and 45x90 econômico lying, and in each IX is the weak axis (p. 11, 15, 18, 19). Sections here
#: stand tall, so IX goes to Iy_mm4 and IY to Ix_mm4. Square profiles print one value for both.
PROFILES: dict[str, dict] = {
    # Each `cores` is what the page prints: "Ø4,6 (M5)" on p. 11, "Ø12,1 (M14)" on p. 15,
    # "Ø12,10" on p. 14 (its four 3.5 mm corner cells are square, with no diameter), "Ø13,70" on
    # p. 16 (the 40x40 leve's four corner cells are square too), "Ø13,70" and "Ø5" on p. 16,
    # "Ø13,7" and "Ø5" on p. 21, "Ø13,7 (M16)" on p. 18. The 45x90 econômico's drawing prints no
    # diameter: Ø6,50 is the 45x45 econômico's above it on p. 19, the same series' core.
    "PF20-14": {
        "page": 11, "w": 20, "h": 60, "drawn": (20, 60), "outline": "bottom", "bore": 4.6,
        "cores": {4.6: 3},
    },
    "PF30-02": {
        "page": 15, "w": 30, "h": 60, "drawn": (60, 30), "outline": "bottom", "bore": 12.1,
        "cores": {12.1: 2},
    },
    "PF30-04": {
        "page": 14, "w": 30, "h": 30, "drawn": (30, 30), "outline": "bottom", "bore": 12.1,
        "cores": {12.1: 1},
    },
    "PF40-00": {
        "page": 16, "w": 40, "h": 40, "drawn": (40, 40), "outline": "top", "bore": 13.7,
        "cores": {13.7: 1},
    },
    "PF40-01": {
        "page": 16, "w": 40, "h": 40, "drawn": (40, 40), "outline": "bottom", "bore": 13.7,
        "cores": {13.7: 1, 5: 4},
    },
    "PF40-02": {
        "page": 17, "w": 40, "h": 80, "drawn": (80, 40), "bore": 13.7,
        "bores": [(0, -20), (0, 20)], "corners": True,
    },
    "PF40-03": {
        "page": 21, "w": 80, "h": 80, "drawn": (80, 80), "outline": "top", "bore": 13.7,
        "cores": {13.7: 4, 5: 4},
    },
    "PF40-03B": {
        "page": 20, "w": 80, "h": 80, "drawn": (80, 80), "bore": 13.7,
        "bores": [(-20, -20), (20, -20), (-20, 20), (20, 20)], "corners": True,
    },
    "PF40-04": {
        "page": 17, "w": 40, "h": 40, "drawn": (40, 40), "bore": 13.7, "bores": [(0, 0)],
        "corners": True,
    },
    "PF45-02": {
        "page": 18, "w": 45, "h": 90, "drawn": (90, 45), "outline": "bottom", "bore": 13.7,
        "cores": {13.7: 2},
    },
    "PF45-12": {
        "page": 19, "w": 45, "h": 90, "drawn": (90, 45), "outline": "bottom", "bore": 6.5,
        "cores": {6.5: 2},
    },
    # M2b: the other stems. Their pages draw raster images (or none), so the sections are T-slot
    # envelopes from the printed size and core bore. Extra keys:
    # - `printed`: the catalogue code whose table gives A, IX, IY and mass (default the stem);
    #   None when no table is usable.
    # - `page`: the catalogue page that draws the profile, or None.
    # - `bore`: None when the core is not known. `bores` defaults to one bore at the centre.
    # - `approx`: what the envelope leaves out; it goes into the section's note.
    # p. 10 draws the 20x20 V-slot as a vector path (104 segments, the page's bottom half), where
    # M2b read a raster image: its outline is exact. "Ø5 (M6)" is printed under it.
    "PF20-11": {
        "page": 10, "w": 20, "h": 20, "drawn": (20, 20), "outline": "bottom", "bore": 5,
        "cores": {5: 1},
    },
    "PF20-11C": {
        "page": None, "w": 20, "h": 20, "bore": 4.6, "printed": None,
        "approx": "the catalogue has no drawing or table of the corner (de canto) variant; modelled as the plain 20x20 V-slot",
    },
    "PF20-11F": {
        "page": None, "w": 20, "h": 20, "bore": 4.6, "printed": None,
        "approx": "the catalogue has no drawing or table of the face (de face) variant; modelled as the plain 20x20 V-slot",
    },
    "PF20-12": {
        "page": 11, "w": 20, "h": 40, "bore": 5, "bores": [(0, -10), (0, 10)],
        "approx": "p. 11 prints the cores Ø5 (M6), as p. 10 does the 20x20 V-slot's; the shop's description says M5",
    },
    "PF20-13": {
        "page": 12, "w": 40, "h": 80, "bore": 4.6,
        # Drawn lying 80 x 40, with four bores along the bottom and one in each ear; turned 90°
        # counter-clockwise into the section frame, as the 20x60's outline is.
        "bores": [(10, -30), (10, -10), (10, 10), (10, 30), (-10, -30), (-10, 30)],
        "approx": "one V-slot groove per 20 mm cell on every face; the open channel between the ears is not modelled",
    },
    "PF20-15": {
        "page": None, "w": 40, "h": 40, "bore": 4.6, "printed": None,
        "approx": "the catalogue does not list this 40x40 V-slot; the shop gives the 4.6 mm centre bore, and the hollow centre is not modelled",
    },
    "PF20-21": {"page": 10, "w": 20, "h": 20, "bore": 6, "printed": "PF20-01"},
    "PF30-01": {"page": 13, "w": 30, "h": 30, "bore": 12.1},
    "PF30-01C": {
        "page": 14, "w": 30, "h": 30, "bore": 12.1,
        "approx": "the closed faces of the corner (de canto) variant are not modelled",
    },
    "PF30-01F": {
        "page": 13, "w": 30, "h": 30, "bore": 12.1,
        "approx": "the closed face of the face (de face) variant is not modelled",
    },
    "PF30-01R": {
        "page": 15, "w": 30, "h": 30, "bore": 12.1,
        "approx": "the rounded (abaulado) corners are not modelled",
    },
    "PF30-11": {"page": 12, "w": 30, "h": 30, "bore": 6.8},
    "PF40-11": {
        "page": None, "w": 40, "h": 40, "bore": 6.8, "printed": None,
        "approx": "the catalogue does not list this profile; the 6.8 mm bore is the M8 centre of the 30x30 economy profile (p. 12)",
    },
    "PF45-01": {"page": 18, "w": 45, "h": 45, "bore": 13.7},
    "PF45-11": {"page": 19, "w": 45, "h": 45, "bore": 6.5},
    "PF50-01": {
        "page": 20, "w": 50, "h": 50, "bore": 13.7, "printed": None,
        "approx": "p. 20 prints this profile's table with the 45x90 economy's values, so none is taken; it draws the centre core Ø13,70 (M16)",
    },
}

#: The base-40 corner holes: a Ø5 (M6) bore near each outer corner, centred `inset` mm in from
#: both faces. Printed: "Ø5" on pp. 16, 17, 20 and 21, "(M6)" on p. 20, the 4,5 inset on pp. 17
#: and 20, and 31 between the 40x40 básico's on p. 16 (40 − 2 × 4.5). The build measures them on
#: the exact outlines `measured_on` and fails unless they are there; the profiles marked `corners`
#: take them.
CORNER_HOLES = {"d": 5, "inset": 4.5, "measured_on": ["PF40-01", "PF40-03"], "threads": ["M6"]}

#: The threads the vendor labels each profile's module cores with (design §5.5: a labelled thread
#: fits its core), and where it says so: a page whose drawing prints the label ("Ø13,7 (M16)"),
#: else "shop", the product description ("Centro permite rosca: M16"; the build checks each such
#: label is in it). A drawing's label wins over the shop's: PF20-11's and PF20-12's drawings print
#: Ø5 (M6) where the shop says M5, and the 20x20's description gives a 4,6 mm centre, not the
#: drawing's core. PF20-21's description names two, "M5 / M6"; its drawing (PF20-01's, p. 10)
#: prints Ø6 and no thread. The base-40 corner holes take CORNER_HOLES' "(M6)", printed on p. 20.
#: Every profile with a bore has an entry.
CORE_THREADS: dict[str, tuple[list[str], str]] = {
    "PF20-11": (["M6"], "p. 10"),
    "PF20-11C": (["M5"], "shop"),
    "PF20-11F": (["M5"], "shop"),
    "PF20-12": (["M6"], "p. 11"),
    "PF20-13": (["M5"], "shop"),
    "PF20-14": (["M5"], "p. 11"),
    "PF20-15": (["M5"], "shop"),
    "PF20-21": (["M5", "M6"], "shop"),
    "PF30-01": (["M14"], "p. 13"),
    "PF30-01C": (["M14"], "shop"),
    "PF30-01F": (["M14"], "shop"),
    "PF30-01R": (["M14"], "p. 15"),
    "PF30-02": (["M14"], "p. 15"),
    "PF30-04": (["M16"], "shop"),
    "PF30-11": (["M8"], "p. 12"),
    "PF40-00": (["M16"], "shop"),
    "PF40-01": (["M16"], "shop"),
    "PF40-02": (["M16"], "shop"),
    "PF40-03": (["M16"], "shop"),
    "PF40-03B": (["M16"], "p. 20"),
    "PF40-04": (["M16"], "shop"),
    "PF40-11": (["M8"], "shop"),
    "PF45-01": (["M16"], "shop"),
    "PF45-02": (["M16"], "p. 18"),
    "PF45-11": (["M8"], "shop"),
    "PF45-12": (["M8"], "shop"),
    "PF50-01": (["M16"], "p. 20"),
}

#: A hole of an exact outline is a printed core when its inscribed circle (about its centroid) is
#: within this of the printed diameter, in mm. The outlines are their strokes' centre lines and
#: draw round bores as polygons: PF45-12's 19-sided Ø6.5 cores measure 6.378, the farthest.
CORE_MATCH_MM = 0.15

#: A core's centre is written to this grid (mm), the drawings' own: they dimension positions to
#: 0.1 mm at best (4,5; 22,10). The build fails if a measured centre is farther than
#: CORE_GRID_SLACK_MM from it; the farthest is 0.015 (PF40-03's corner holes).
CORE_GRID_MM = 0.1
CORE_GRID_SLACK_MM = 0.03

# --- Traced sections ------------------------------------------------------------------------------

#: The profiles whose page draws them as raster images, traced (fidelity `traced`, design §3.5;
#: forseti_importer/trace.py, docs/notes/forseti-traced-sections.md). Each entry:
#:
#: - `page`, `xref`: the image; `use`: its soft mask ("auto", where it has one) or its grey levels
#:   ("image"); `crop` (x0, y0, x1, y1 in the layer's pixels) and `open_px` (a morphological
#:   opening) take out the dimensions some images draw into themselves.
#: - `drawn`: the drawing's width and height, as `PROFILES` gives a vector outline's.
#: - `printed`: the groove dimensions the page prints, which calibrate the image (its scale and its
#:   outline stroke's margin) at `calibrate` (default: every groove of the section) and become the
#:   section's own groove dimensions as printed; `scans`: other printed dimensions, each read along
#:   a line through a point in the section frame (`trace.scan`).
#: - `printed_only`: groove dimensions the page prints to a feature `measure_groove` does not take
#:   the same way, each (value, why): the section's own as printed, but not calibrated on, since
#:   fitting the stroke's margin to them would bias it.
#: - `faces`: the faces with a groove, where not all four have one.
#:
#: A trace becomes the section only within TRACE_TOLERANCE of the published area and inertias;
#: otherwise the section stays a parametric envelope and its note gives the trace's errors.
#: Printed dimensions not used (their meaning is not certain from the drawing) are said in each
#: comment. Bores are not used: on the four vector-checked rasters the drawn bores read 0.1 to
#: 0.2 mm under their printed diameter; a traced section's cores are snapped to the printed bore.
TRACES: dict[str, dict] = {
    # p. 11 prints "6" (the short face's opening and, bottom right, the lip's span), "1,8" (the lip),
    # "12", "20" (the cores' pitch) and "40"; the opening and the lip calibrate.
    "PF20-12": {"page": 11, "xref": 109, "drawn": (40, 20),
                "printed": {"opening_mm": 6, "lip_mm": 1.8}},
    # p. 10 draws PF20-01, the 20x20 the shop sells as PF20-21 (the table is PF20-01's): "8" over the
    # top groove's opening; "6" from the bottom face to the left groove's lower edge ((20 - 8) / 2),
    # "8" the core block. "14,1" is the bottom chamber where its diagonal webs meet the lips' inner
    # face: its vector extension lines end on the lip there, at image x 19.90 and 75.00 px. The
    # "20"'s lines land within 0.1 px of the image's true edges (its silhouette's less the stroke's
    # margin), but the image's chamber walls at the lip are at about 19.2 and 76.2 px, 0.5 mm wider
    # in all (the trace's widest is 14.66). The image and the dimension laid over it disagree there,
    # so 14,1 is the section's undercut as printed and does not calibrate.
    "PF20-21": {"page": 10, "xref": 88, "use": "image", "drawn": (20, 20),
                "printed": {"opening_mm": 8},
                "printed_only": {"undercut_mm": (14.1, "the image draws the chamber about 0.5 mm wider "
                                                 "at the lips than the dimension laid over it, whose "
                                                 "extension lines land inside the image's chamber "
                                                 "walls there")}},
    # p. 13: "8,1" (the left groove's opening), "18" (the top groove's undercut), "2" (the bottom
    # lip); "5,1" runs from the top face to the corner cell's floor.
    "PF30-01": {"page": 13, "xref": 137, "drawn": (30, 30),
                "printed": {"opening_mm": 8.1, "lip_mm": 2, "undercut_mm": 18}},
    # p. 13, below it: the face-plate variant. Its top face is a plate over a sheet channel, so it
    # has three grooves; "8,10" is the left groove's opening. "5", "7,50", "4,10", "6,70", "2" and
    # "15" place the plate and the bottom lips' ends.
    "PF30-01F": {"page": 13, "xref": 135, "use": "image", "drawn": (30, 30), "faces": ["-y", "+x", "-x"],
                 "printed": {"opening_mm": 8.1}},
    # p. 14: the corner variant, plates on the top and right faces; "8,10" is the left groove's
    # opening.
    "PF30-01C": {"page": 14, "xref": 151, "use": "image", "drawn": (30, 30), "faces": ["-y", "-x"],
                 "printed": {"opening_mm": 8.1}},
    # p. 15: the rounded variant, drawn with its dimensions in the image (a JPEG): "8,10" is the left
    # groove's opening; "7,10", "6,50", "2,00", "2,30", "4,00" and "4,10" place the sheet slot by the
    # arc's end.
    "PF30-01R": {"page": 15, "xref": 163, "use": "image", "open_px": 1, "drawn": (30, 30),
                 "faces": ["-y", "-x"], "printed": {"opening_mm": 8.1},
                 "calibrate": [{"face": "-x", "at_mm": 0}]},
    # p. 12, as p. 13's 30x30.
    "PF30-11": {"page": 12, "xref": 117, "drawn": (30, 30),
                "printed": {"opening_mm": 8.1, "lip_mm": 2, "undercut_mm": 18}},
    # p. 17 (OWN_GROOVES has where each is printed).
    "PF40-02": {"page": 17, "xref": 189, "use": "image", "drawn": (80, 40),
                "printed": {"opening_mm": 8.1, "lip_mm": 4, "depth_mm": 10, "undercut_mm": 22}},
    # p. 17: drawn with each face closed by its cover, so its grooves are read behind them: the lip
    # ("4") beside each opening, 1.6 mm out from it, and the undercut ("22") 5.5 mm deep, half way
    # between the lip and where the 40x40 básico's chamber starts to taper (7.03).
    "PF40-04": {"page": 17, "xref": 191, "drawn": (40, 40), "printed": {}, "calibrate": [],
                "scans": [{"what": f"lip beside the opening on {f}", "along": a, "at": p, "printed": 4}
                          for f, a, p in [("+y", "y", (5.6, 18.2)), ("-y", "y", (-5.6, -18.2)),
                                          ("+x", "x", (18.2, 5.6)), ("-x", "x", (-18.2, -5.6))]]
                + [{"what": f"undercut behind the cover on {f}", "along": a, "at": p, "printed": 22}
                   for f, a, p in [("+y", "x", (0, 14.5)), ("-y", "x", (0, -14.5)),
                                   ("+x", "y", (14.5, 0)), ("-x", "y", (-14.5, 0))]]},
    # p. 18: "10" (the top groove's opening), "5,8" (the lip), "13,3" (the depth), "22" (the bottom
    # undercut); "12" on the left spans the hooks' ends.
    "PF45-01": {"page": 18, "xref": 211, "drawn": (45, 45),
                "printed": {"opening_mm": 10, "lip_mm": 5.8, "depth_mm": 13.3, "undercut_mm": 22}},
    # p. 19: "8,30" (the opening), "4,50" (the lip), "16,50" (the depth), "13,50" (the undercut);
    # "1,50" is the face wall and "12,75" places the corner cells.
    "PF45-11": {"page": 19, "xref": 225, "use": "image", "drawn": (45, 45),
                "printed": {"opening_mm": 8.3, "lip_mm": 4.5, "depth_mm": 16.5, "undercut_mm": 13.5}},
    # p. 20, its dimensions drawn in the image: "4" (the lip), "10" (the depth), "22" (the
    # undercut), as OWN_GROOVES has them; cropped as `read-groove` crops it, and opened.
    "PF40-03B": {"page": 20, "xref": 238, "use": "image", "crop": (85, 108, 350, 372), "open_px": 1,
                 "drawn": (80, 80), "printed": {"lip_mm": 4, "depth_mm": 10, "undercut_mm": 22}},
    # p. 20, its dimensions drawn in the image: "8,30" (the left groove's opening), "22,00" (its
    # undercut), "4,00" (the bottom lip) and "14,50" (the bottom groove's depth from the face).
    "PF50-01": {"page": 20, "xref": 240, "use": "image", "crop": (100, 94, 276, 271), "open_px": 1,
                "drawn": (50, 50),
                "printed": {"opening_mm": 8.3, "lip_mm": 4, "depth_mm": 14.5, "undercut_mm": 22}},
}

#: A trace becomes the section only this close to the published area (design §3.5: 2 %) and
#: inertias (4 %: on the vector-checked rasters a trace's inertia error was up to 2.1 times its
#: area error, an edge's error weighing by its distance from the axis squared).
TRACE_TOLERANCE = {"area": 0.02, "inertia": 0.04}
#: The largest error of the fitted margin on the four rasters drawn under vector outlines (PF40-00,
#: PF40-01, PF40-03, PF45-12: 0.011 mm); a trace's stated uncertainty includes it.
TRACE_METHOD_MM = 0.011
#: A traced edge's local uncertainty, in the image's pixels: the farthest a trace lies from the
#: vector outline drawn over its raster, either way, on the same four pages (1.11, 0.67, 1.45 and
#: 1.23 px for PF40-00, PF40-01, PF45-12 and PF40-03; `import_forseti.py check-traces`), rounded up
#: to the half pixel. Half a pixel, stated before, was the 50 % contour's own error alone: the
#: rasters place an edge, a sharp corner most, by a pixel or more, and a trace follows its image.
TRACE_LOCAL_PX = 1.5
#: The rasters drawn under the vector outlines the build reads, which `check-traces` traces as the
#: build traces a profile and compares with their outlines: (stem, page, the image's xref).
TRACE_GROUND_TRUTH = [("PF40-00", 16, 176), ("PF40-01", 16, 173), ("PF45-12", 19, 222),
                      ("PF40-03", 21, 254)]
#: A traced core's bore is snapped to the printed diameter when it reads within this of it (mm),
#: and the trace is refused otherwise.
TRACE_CORE_MM = 0.5

#: Grooves: one centred on each series cell along each face (a 40x80 has two on each long face
#: and one on each short face), as every profile drawn on pp. 11–21 shows.

# --- Hardware text --------------------------------------------------------------------------------

#: Description phrases that say how a T-nut or hammer screw goes into the groove.
INSERTION = {
    "Montagem pela ponta do perfil": "slide-in",
    "Montagem pela face do perfil": "drop-in",
}

#: Dimension letters in the descriptions' per-code tables ("cod: ALM-8 Parafuso: M8 A: 8,4 B: 17
#: Espessura: 1,6"), by family: the description's label → the dims key (ISO letters).
DIMS = {
    "plain-washer": {"A": "d1_mm", "B": "d2_mm", "Espessura": "h_mm"},
    "spring-washer": {"A": "d1_mm", "B": "d2_mm", "Espessura": "h_mm"},
    "hex-nut": {"B": "s_mm", "C": "m_mm", "PASSO (mm)": "pitch_mm"},
}

#: The standard a screw or bolt family is made to, so that linking fills its head's dimensions
#: from the `std` catalog's table (after the alternative frame's acceptance, F2a): (pattern on the
#: product's name, matched from the start, case-insensitively; the standard; what the type names).
#: The shop names no standard for any of them: each is read from the product's type, so the item
#: cites it as `est`. Left out: countersunk heads ("cabeça cônica", whose seat is a cone, not a
#: face), the Phillips pan head (ISO 7045's and DIN 7985's heads differ), and nuts and washers (the
#: shop's own tables show its hex nuts are DIN 934's, s 17 at M10, not ISO 4032's 16, and its plain
#: washers not all ISO 7089's, Ø17 at M8, not 16).
STANDARDS: list[tuple[str, str, str]] = [
    (r"parafuso (allen (inox )?cabe[cç]a cil[ií]ndrica|cab\.? cil[ií]ndrica allen)", "std:ISO4762",
     "a hexagon socket cylindrical head (\"Allen cabeça cilíndrica\"), ISO 4762's (DIN 912's)"),
    (r"parafuso allen cabe[cç]a abaulada", "std:ISO7380-1",
     "a hexagon socket button head (\"Allen cabeça abaulada\"), ISO 7380-1's"),
    (r"parafuso allen de perfil baixo", "std:DIN7984",
     "a hexagon socket low head (\"Allen de perfil baixo\"), DIN 7984's"),
    (r"parafuso (em inox )?cabe[cç]a sextavada", "std:ISO4017",
     "a hexagon head (\"cabeça sextavada\"), ISO 4017's (DIN 933's is as wide across flats at M8)"),
]

#: Where the shop keeps its per-code drawings, read for sizes the catalogue doesn't print (the
#: README's "Shop drawings"; the files are kept in .cache/forseti/raw/drawings/ with a manifest).
SHOP_DRAWINGS = "https://loja.forsetisolucoes.com.br/wp-content/uploads/2026/03"

#: Catalogue pages of the hardware families, for `docs`: the page whose "COD:" heading names the
#: family (CT100-XXX "base simples" on p. 34 and "base dupla" on p. 35; PRTXX-XX "bloco corrediço
#: - porca T" on p. 56; PAMXXX-XX "parafuso martelo - canal 8" on p. 58; PCIX-XX on p. 62).
FAMILY_PAGES = {
    "union-plate": [29],
    "plain-washer": [53],
    "spring-washer": [53],
    "hex-nut": [53],
    "t-nut": [56],
    "hammer-screw": [58],
    "socket-screw": [62],
    "reducing-bush": [41],
}
#: An item's own sources, which win over its family's: a catalogue page (a number) or a `url:` ref.
#: Each CT100's shape is read off the shop's drawing of the code its page draws with it.
ITEM_PAGES: dict[str, list[int | str]] = {
    "CT100-286": [34, f"url:{SHOP_DRAWINGS}/CT100-388.webp"],
    "CT100-388": [34, f"url:{SHOP_DRAWINGS}/CT100-388.webp"],
    "CT100-788": [35, f"url:{SHOP_DRAWINGS}/CT100-788.webp"],
    "CT100-888": [35, f"url:{SHOP_DRAWINGS}/CT100-788.webp"],
}

#: Connectors of the rest of the shop (M2b) that layer 2 models by hand in families/, each with the
#: catalogue pages that draw it: the build lists them in the item's `docs`, and does not write the
#: "no mounting model yet" note, which the family file would contradict. The quick connector for
#: base 40 (the shop's "Conector Rápido 90°", the catalogue's "Conector Universal", CNX0-01 on
#: p. 24): its cross hole and its pin's head are in families/quick-connectors.json (after the
#: round-3 acceptance, X7 and X8). Its pins for bases 30 (CN30-01, and CN30-01R with a domed
#: head), 45 básico (CN45-01) and 50 (CN50-01, the same part as CN40-01) have their heads there
#: too, read off p. 24 and each code's own shop drawing; their access holes' depths are not read
#: yet, so they have none. The CT38 brackets whose printed box, planes and holes are in
#: families/connectors.json: p. 33's one section and table draw them all, and CT38-09-PP's own
#: shop page prints that table's CT38-09 row. CT38-10 is left out: the shop sells it only to fix
#: tabletops, and gives its legs the other way round. CT38-11-4 and CT38-11-24 are one part,
#: p. 33's row CT38-11, sold in packs of 4 and 24 (their fits are in FITS_BY_ITEM). The CT75s,
#: whose printed box and holes are p. 34's, one hole per leg as it draws (CT75-07's own drawing prints the same), and CTP01-01, p. 31's, whose base hole
#: its own drawing prints. An entry is a catalogue page (a number) or a shop drawing (a `url:` ref).
MODELLED_CONNECTORS: dict[str, list[int | str]] = {
    "CN30-01": [24, f"url:{SHOP_DRAWINGS}/CN30-01.webp"],
    "CN30-01R": [24, f"url:{SHOP_DRAWINGS}/CN30-01R.webp"],
    "CN40-01": [24, f"url:{SHOP_DRAWINGS}/CN40-01.webp"],
    "CN45-01": [24, f"url:{SHOP_DRAWINGS}/CN45-01.webp"],
    "CN50-01": [24, f"url:{SHOP_DRAWINGS}/CN50-01-1.webp"],
    "CT38-03": [33],
    "CT38-06": [33, f"url:{SHOP_DRAWINGS}/CT38-06.webp"],
    "CT38-07": [33],
    "CT38-08": [33],
    "CT38-09": [33],
    "CT38-09-PP": [33],
    "CT38-11-4": [33],
    "CT38-11-24": [33],
    "CT75-05": [34],
    "CT75-06": [34],
    "CT75-07": [34, f"url:{SHOP_DRAWINGS}/CT75-07-1.webp"],
    "CTP01-01": [31, f"url:{SHOP_DRAWINGS}/CTP01-01.webp"],
}

# --- Material ----------------------------------------------------------------------------------

#: Catalogue p. 6: "LIGA: 6063 (DIN AlMgSi 0,5)", "TRATAMENTO TÉRMICO: T5", density, modulus.
MATERIAL_PAGE = 6

# --- The rest of the catalogue (M2b) -------------------------------------------------------------

#: Every product the tables above do not name (profiles, the M2a hardware families and kits) is
#: classified by the first rule that matches it: (field, pattern, kind, subtype). `field` is the
#: parent's `name`, `sku` or a shop `category`, matched from the start, case-insensitively. A kind
#: the data cannot support falls back to `generic` (a connector with no system it fits, a panel
#: with no thickness). Everything no rule names is `generic`: electronics, tools, ball screws,
#: bearings, pulleys, belts, cable chains and so on (design §3.4).
KIND_RULES: list[tuple[str, str, str, str | None]] = [
    # Kits of several parts: the contents the shop lists are not all items of this catalog, so a
    # kit not in FAMILY_BY_SKU is one generic item with its price and no contents.
    ("name", r"kit\b", "generic", None),
    ("name", r"tela\b", "generic", None),
    ("sku", r"TDN35", "generic", None),
    # Panels: sheets, their sizes are offers.
    ("category", r"Chapas e Telas", "panel", None),
    # Fasteners.
    ("name", r"parafuso martelo", "fastener", "hammer-screw"),
    ("name", r"parafuso (franc[eê]s|.*sextavada)", "fastener", "bolt"),
    ("name", r"parafuso", "fastener", "screw"),
    ("name", r"porca (martelo|de encaixe|t |corredi[cç]a|retangular|meia cana)", "fastener", "t-nut"),
    ("name", r"porca", "fastener", "nut"),
    ("name", r"arruela", "fastener", "washer"),
    ("name", r"rebite roscado", "fastener", "rivet-nut"),
    ("name", r"chumbador", "fastener", "anchor"),
    ("name", r"bucha de redu[cç][aã]o", "fastener", "insert"),
    # Connectors.
    ("name", r"(cantoneira|conector cantoneira)", "connector", "bracket"),
    ("name", r"conex[aã]o interna", "connector", "end-connector"),
    ("name", r"(conex[aã]o de topo|cubo de conex)", "connector", "cube"),
    # The 180° extender joins two bars end to end, in line: a splice, never a corner (the editing
    # review's m13 found it offered as a box frame's corner joint).
    ("name", r"conector prolongador", "connector", "splice"),
    ("name", r"conector", "connector", "end-connector"),
    ("sku", r"(PL|PLT|PLQ|CA40|SFX|CFF20)[-0-9A-Z]*", "connector", "plate"),
    ("sku", r"PMV0\d-0\d-XX", "connector", "plate"),
    ("sku", r"JAXX-XX-XX", "connector", "hinge"),
    # Accessories.
    ("name", r"rod[ií]zio", "accessory", "caster"),
    ("name", r"p[eé] (nivelador|articulado)", "accessory", "foot"),
    ("name", r"sapata", "accessory", "shoe"),
    ("name", r"dobradi[cç]a", "accessory", "hinge"),
    ("name", r"(man[ií]pulo|perfil man[ií]pulo)", "accessory", "handle"),
    ("name", r"capa de fechamento", "accessory", "cap"),
    ("name", r"tira pl[aá]stica", "accessory", "strip"),
    ("name", r"borracha", "accessory", "gasket"),
    ("name", r"bucha pl[aá]stica", "accessory", "bush"),
    ("name", r"placa (roscada|retangular|para fixa)", "accessory", "threaded-plate"),
    ("name", r"bloco pl[aá]stico", "accessory", "block"),
    ("name", r"fecho", "accessory", "latch"),
    ("name", r"batente de borracha", "accessory", "bumper"),
]

#: A `generic` item's `category`, by the first rule that matches: (field, pattern, category).
#: The Tecmaf line is split by what each part is; promotions and finish tags are not categories of
#: a part.
CATEGORY_RULES: list[tuple[str, str, str]] = [
    ("name", r"(kit|trilho guia linear)\b", "kit"),
    ("name", r".*(inversor|m[oó]dulo|driver|shield|arduino|fonte|cabo wire|cartucho|mesa aquecida|rfid|"
             r"chave fim|motor de passo|damper|placa de desenvolvimento)", "electronics"),
    ("category", r"Eletrônicos", "electronics"),
    ("category", r"Ferramentas", "tools"),
    ("category", r"Esteiras Porta Cabos", "cable-chain"),
    ("category", r"Roldanas", "roller"),
    ("category", r"Polias", "pulley"),
    ("category", r"Atuadores", "actuator"),
    ("category", r"Deslizantes", "slider"),
    ("category", r"Trilhos Flow Rack", "flow-rack"),
    ("category", r"Projetos Especiais", "special-project"),
    ("name", r".*(fuso|castanha)", "screw-drive"),
    ("name", r".*(correia|polia|grampo para correia|fixador emenda)", "belt-drive"),
    ("name", r".*(engrenagem|pinh[aã]o|cremalheira|redutor|acoplamento)", "drivetrain"),
    ("name", r".*(rolamento|mancal|bucha deslizante|bucha de bronze|pillow|suporte s|eixo linear|"
             r"guia linear|trilho guia|patins|bloco deslizante|espa[cç]ador)", "linear-bearing"),
    ("name", r".*(painel solar|vigamento)", "solar-and-fixings"),
    ("name", r"tela\b", "mesh"),
    ("name", r"(perfil t-track|perfil trilho)", "profile-stock"),
    ("name", r"chapa\b", "plate"),
    ("category", r"Movimentação Linear", "linear-motion"),
    ("category", r"Tecmaf", "linear-motion"),
    ("category", r"Cantoneiras|Conectores|Chapas de fixação", "connector"),
]

#: A pack the shop writes in words: "Par" is two units; "<n>un" is n.
PACK_WORDS = {"Par": 2, "1 Kit": 1}

#: Attributes that give a numeric published dimension, in mm, of the item: the attribute → the
#: dims key. Only values that start with a number of mm are taken.
DIM_ATTRIBUTES = {
    "Diâmetro": "d_mm",
    "Comprimento": "length_mm",
    "Comprimento do Fuso": "length_mm",
    "Passo": "pitch_mm",
    "Furo Central": "bore_mm",
    "Para Eixos": "shaft_d_mm",
    "Perímetro Total": "perimeter_mm",
    "Largura da Cantoneira": "width_mm",
    "Tamanho Guia Linear": "rail_width_mm",
}

#: Systems a part fits when its name does not say but a sibling product does, by parent SKU.
FITS_BY_PARENT = {
    "CBF40-01": (["s40-c8"], "the name says 'Fixação 40' and the sibling kit CBF40-XX-K40 says base 40"),
}

#: Systems a connector fits where its own name or attribute says less than its product's text or
#: its kits, by item id. Wins over FITS_BY_PARENT and the name. Base 45 comes in two systems:
#: básico (canal 10) and parafuso (canal 8), and a variation's "Base 45" names neither.
FITS_BY_ITEM = {
    "CT38-08": (["s30-c8", "s40-c8", "s45-c10", "s45-c8", "s50-c8"],
                "the product's name says bases 30, 40, 45 and 50, and its kits are for base 45 básico "
                "(CT38-08-K45B) and base 45 parafuso (CT38-08-K45P)"),
    "CT38-11-4": (["s45-c10", "s45-c8"],
                  "the product's text gives this row (base 45, A 22,5, B 22,5, C 9, D 9) for profiles "
                  "45x45 and 45x90 'Básico Parafuso', so both base 45 systems"),
    "CT38-11-24": (["s45-c10", "s45-c8"],
                   "the product's text gives this row (base 45, A 22,5, B 22,5, C 9, D 9) for profiles "
                   "45x45 and 45x90 'Básico Parafuso', so both base 45 systems"),
}

#: Profile bases in a name or attribute → the T-slot systems they fit; a "Canal <n>" alone names
#: every system of that slot class. 45 is the básico (canal 10) unless the text says parafuso or
#: econômico; 80x80 profiles are base 40.
BASE_SYSTEMS = {
    20: ["s20-c6"],
    30: ["s30-c8"],
    40: ["s40-c8"],
    45: ["s45-c10"],
    50: ["s50-c8"],
    80: ["s40-c8"],
}
CHANNEL_SYSTEMS = {
    6: ["s20-c6"],
    8: ["s30-c8", "s40-c8", "s45-c8", "s50-c8"],
    10: ["s45-c10"],
}

# --- Photos ----------------------------------------------------------------------------------

#: Corrections to which shop photo an item shows (pictures.py), each from looking at the photo
#: beside its product's name. A value is one of:
#:   {"use": <image id>, "why": ...}      another photo of the same record's or product's gallery
#:   {"use": "main", "why": ...}          its product's main photo
#:   {"none": <why>}                      no photo of theirs shows the item
#:   {"shows": "product", "why": ...}     the photo is not of this item alone
#: One item's, by its id:
PICTURE_BY_ITEM: dict[str, dict] = {
    # The first picture has PF40-04's lipped, star-shaped corner chambers, at another scale. This
    # profile's are plain squares, in the section read from the catalogue and in the shop's own
    # drawing of it, its third picture (15570).
    "PF30-04": {"none": "its pictures are PF40-04's, a factory floor and a drawing"},
    # A ball screw sold with its nut, its end turned to 12 and 10 mm: its second picture, 10917,
    # is the drawing that says so. The first shows a bare screw with a plain end. The kit's other
    # pictures are that same screw (10955) and its small parts.
    "FES1610-01": {"shows": "product", "why": "it shows the screw without its nut or turned end"},
    "FES1610-01-KS": {"shows": "product", "why": "it shows the screw without its nut"},
    # The picture 41 other screws have (12197; the outlines agree to 0.97, the edges to 0.78), in
    # black. Its screw is 3.2 times as long as wide, measured; M6 x 16 is 2.7.
    "PCI6-16-ZP": {"shows": "product", "why": "other sizes of screw have the same picture, in steel"},
    # Two kits' pages give its length, 16 mm; only its code gives a width, 4.5 mm, which makes it
    # 3.6 times as long as wide. The picture's is 4.8 to 5.1 times, measured.
    "PCP45-16": {"shows": "product", "why": "its screw is too slender to be 4.5 x 16 mm"},
}

#: The images that are dimensioned drawings, not photos. The shop gives them to a variation as its
#: picture. At a list's size their lines and numbers cannot be read, and they are not photos, so
#: the product's main photo is shown instead, as the product's. Found by looking at all 506
#: different files the first plan chose (2026-11-30).
PICTURE_DRAWINGS: tuple[int, ...] = (
    15397, 15398, 15408, 15439, 15445, 15446, 15469, 15472, 15474, 15475, 15476, 15481, 15493,
    15496, 15521, 15522, 15523, 15572, 15573, 15574, 15575, 15581, 15582, 15617, 15618, 15620,
    15723, 15724, 15725, 15760, 15761, 15767, 15769, 15771, 15772, 15773, 15775, 15777, 15778,
    15779, 15781, 15805, 15806, 15807, 15808, 15809, 15810, 15811, 15814, 15815, 15817, 15818,
    15819, 15834, 15836, 15837, 15839, 15840, 15843, 15847, 15848, 15852, 15877, 15878, 15880,
    15881, 15886, 15914, 15915, 15916, 15917, 15918, 15919, 16711, 16712, 16716, 16717, 16718,
    16780, 16783, 16784, 16785, 16857, 16859, 16887, 16888, 16889, 16890, 16895, 16896, 16897,
    17005, 17006, 17008, 17068, 17069, 17070, 17207, 17208, 17209, 17210, 50182, 50184, 50185,
    50389, 50390, 50391, 50395, 50396, 50397, 50398, 50407, 50408, 50409, 50414, 50415, 50416,
    50420, 50421, 50422, 50426, 50438, 50439, 50440, 50443, 50445, 50448, 50449,
)

#: Pictures uploaded more than once, so that the ids alone do not say they are shared. Each is the
#: same file, or the same picture at another scale, sharpened, recoloured or edited, as the others
#: in its group, and none of them may be said to show its item alone: a recolour does not show that
#: the picture is of that very item. Found by comparing every photo with every other, as files,
#: cropped to its subject, by its outline and edges, and by its edges' directions once fitted, then
#: by eye (2026-11-30). A pair that stays unclear is here too.
PICTURE_COPIES: tuple[tuple[tuple[int, ...], str], ...] = (
    ((4283, 4489), "the small and the large kit have the same picture"),
    ((9644, 9678), "two bracket kits have the same picture"),
    ((10510, 10548), "the 220 V and the 380 V inverter have the same picture"),
    # One sharpened: once fitted, every label and mark on them agrees (correlation 0.98).
    ((10473, 10482), "the 1 cv and the 2 cv inverter have the same picture"),
    ((5709, 5717), "the NEMA 17 and the NEMA 23 motors have the same picture"),
    ((10058, 10078), "two sizes of coupling have the same picture"),
    ((10081, 10096, 10122), "three sizes of coupling have the same picture"),
    ((5161, 10932), "two sizes of hinge have the same picture"),
    ((5166, 10935, 10938, 10941), "four sizes of hinge have the same picture"),
    # The kit's has the screw's picture, smaller, with the kit's small parts set beside it.
    ((15799, 15803), "the ball screw and its kit have the same picture"),
    # One picture of the actuator, of the frame and of the sheet, each recoloured.
    ((10900, 10906), "the anodised and the black actuator have the same picture, recoloured"),
    ((9218, 9224), "the matte and the black frame have the same picture, recoloured"),
    ((8705, 8723), "other finishes of the sheet have the same picture, recoloured"),
    # Outline, view and light agree; only the insides of the holes differ, as if redrawn.
    ((12125, 17556), "three sizes of plate have the same picture, one with its holes redrawn"),
)

#: Every item's that would show an image, by the image's id:
PICTURE_BY_IMAGE: dict[int, dict] = {
    **{i: {"shows": "product", "why": why} for ids, why in PICTURE_COPIES for i in ids},
    **{i: {"use": "main", "why": "the variation's picture is a dimensioned drawing"}
       for i in PICTURE_DRAWINGS},
}
