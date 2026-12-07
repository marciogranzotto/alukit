# Real connectors: what they are made of, their holes and their screws (2026-12-07)

Follows [`forseti-l-shapes.md`](forseti-l-shapes.md). The owner, of the CT38-08 brackets: "it
should not have purple color and it should look like the real thing, with the screws and
everything". So connectors and fasteners are drawn in the colour of what they are made of, an
angle's mount holes are cut through its legs, and the fastener sets its catalog gives are drawn at
them. Design draft 2.3, "Real connectors"; calls 193 to 199. Labels: **printed** (the catalogue,
`catalogo_forsetiA4.pdf`, page given), **read** (the shop snapshot of 2026-11-26, or the code),
**measured** (run, method given), **inferred** (reasoning, not checked).

## 1. Colour by what it is made of (call 193)

The purple body (`body.connector`) and the gold fastener (`body.fastener`) are gone, from the
view's themes and from the export's palette (`COLOURS.connector`, `COLOURS.fastener`). In their
place is `body.metal`, one tone for each surface, and `METAL` in the export.

The connector rules stay as they were (bc 14, call 180, call 181): each edge ink stands 3:1 off its
body at rest, opaque and translucent over each background stop, and an assumed body's faint fill
steps 1.15:1 off the background and off a placed box. Those two rules leave each theme one band of
lightness for a body (measured with the tests' own blend):

| Theme | Edge rule (3:1) | Faint step (1.15:1) | Band (relative luminance) |
|---|---|---|---|
| dark | L ≤ about 0.24 | L ≥ about 0.09 | 0.09 to 0.24 |
| light | L ≥ about 0.17 | L ≤ about 0.36 | 0.17 to 0.36 |

The bars' finishes don't fit it (the dark theme's anodised is 0.58), so the metals are their own
near-greys in the finishes' order: black aluminium darkest, then steel, stainless, aluminium, and
zinc plate the bluest (every one under 0.25 saturation; the test also refuses any body from 240° to
330° of hue, where both retired bodies lay). In the light theme black aluminium is a dark grey (0x6e747b): a darker one would put
the dark edge ink under 3:1 on it. The edge inks keep their tints (pale lavender and pink in the
dark theme, near-black indigo and plum in the light one); they are edges, not bodies, and moving
them would move the designer review's measured contrasts. That is left for the owner to look at.

Selection, hover and colour by item still tint a body as before.

## 2. `surface`, apart from `material` (call 194)

`material` names an alloy, whose density gives a computed mass (§3.3). What a part looks like is
its finish, which the same alloy may or may not have: a zinc-plated and a plain steel screw are one
material. So `surface` is its own field, `{ is, src, note? }`, `src` being `src` where the shop's
name says it ("em Alumínio", "aço galvanizado", "Zincada Branco", "INOX", "pintura eletrostática
preta") and `est` where it is read from the item's kind. An item without one is drawn as steel,
the most common case, and the inspector and the hover say "drawn as steel: its catalog doesn't say
what it is made of". The test catalogs give none, so every fixture's connector is drawn as steel.

Only the drawn connectors (the CT38s, CT75s, CT100s, CTP01-01 and the pins) and the fasteners
CT38-08's sets use have a surface so far. The rest of Forseti's 235 fasteners and 100 connectors
are drawn as steel until the importer reads theirs (follow-up 1).

## 3. Mount holes cut through the legs (call 195)

Each recorded mount hole of an angle is cut square through its leg, from the mounting face to the
inner one (`ConnectorDrill`). The cut is in the mesh, not a marker: the leg's two faces are
re-triangulated around a 16-gon (earcut), and the hole's wall joins them. A hole must lie on its
leg's flat inner face, which runs from the other leg, a chamfer's blended end or a strut's foot to
the round of the tip, and inside a strut's opening too. One that doesn't is neither cut nor given a
fastener set; the shape is still drawn, since its outline holds. `catalog check` warns of each
(`connector-hole`). Measured: none of Forseti's brackets has one.

## 4. Close up only (call 196)

Holes and sets are drawn from 0.4 px a millimetre where each bracket stands, where a 9 mm hole is
3.6 px across: at its own distance from the eye, not at the camera's target, since a zoom toward
the pointer leaves the target behind what it shows (measured: zoomed in on a corner of the frame
below, its brackets about 1 px/mm on the screen, the target's measure stayed under 0.4). Each
bracket steps on its own: those far off stay uncut. Measured triangles:

| | From afar | Close up |
|---|---:|---:|
| one CT38-08 | 104 | 240 drilled + 856 for its two base 40 sets = 1,096 |
| a frame of 24 CT38-08 | 2,496 | 26,304 |

From afar every body is what it was, so the bracket lattice's 1,344 at its fitted view stay within
bc §6's 150,000. `counts()` reports `triangles` (what is drawn at any zoom) and `detail` (what is
drawn were every one close up) apart, and `near`, how many are close now. The drilled bodies and
the sets' parts are instanced meshes on the layer's two body materials, made with the revision;
an instance that draws nothing has its matrix zeroed, as hiding does, and a body none of whose
instances draws is invisible. The step changes only matrices, alphas and visibility, so no program
links (view.spec's rule). A hole's rim is drawn only where no set is, since a washer or a head
covers it (seen on the first close-up: rims drawn over washers in the same plane). Rims are edges in
buffers of their own, in the same edge materials, with no casing: a rim lies on its bracket's face,
never along a bar.

## 5. How a set stacks (call 197)

From the groove out, as the vendor's kits go together (inferred from the kits' contents and p. 58's
and p. 56's drawings):

- **A hammer screw** (`hammer-screw`): its head bears under the groove's lips, `lip_mm` below the
  bar's face, its long side across the groove so it locks; its neck in the slot; its washers on the
  leg in the set's order, then its nut.
- **A screw from above**: its washers on the leg, then its head; under the lips a T-nut, bearing on
  them with its neck in the slot, or, in a groove that holds one (base 45 parafuso), a hex nut with
  its top at the lips.

The hole's frame is the item's: origin the hole's centre on the mount plane, z out of the bar, y
along the groove. The base bears on the through bar, the standing leg on the butting end's bar.
Each part is a simple solid of its item's sizes: a box head and neck and a 16-sided shank, a washer's
ring, a hexagon nut with its flats along the groove, a box T-nut. Threads, a socket, a spring
washer's split, a hammer head's bevels are not drawn. No size is made up: a part with one missing
draws no set at that connector, and the words say which. A set marked `est`, or a part with an
estimated size, is hatched.

## 6. CT38-08's sets (call 198)

From the shop's kits (read), each 4 brackets and 10 each of the rest:

| Systems | Kit | Set per hole |
|---|---|---|
| s40-c8, s50-c8 | [CT38-08-K4050](https://loja.forsetisolucoes.com.br/produto/kit-cantoneiras-90-m8-base-40-50/) | PAM408-20, ALM-8, APM-8, PSM-8 |
| s45-c10 (básico) | [CT38-08-K45B](https://loja.forsetisolucoes.com.br/produto/kit-cantoneiras-90-m8-base-45-basico/) | PAM458-20, ALM-8, APM-8, PSM-8 |
| s45-c8 (parafuso) | [CT38-08-K45P](https://loja.forsetisolucoes.com.br/produto/kit-cantoneiras-90-m8-base-45-parafuso/) | PCI8-20, ALM-8, APM-8, PSM-8 |
| s30-c8 | none: **inferred** (`est`) | PCI8-16, ALM-8, APM-8, PRT30-08 |

Base 30's set: the shop says the bracket takes M8 through its 9 hole on bases 30 to 50, and sells
PRT30-08, an M8 T-nut for bases 30 and 40 (p. 56: A 16, B 6, C 8, D 2), and PCI8 cap screws. The
washers are those of every other kit. The screw is the longest sold that stays above the groove's
floor: under its head 1.5 + 1.6 + the leg's 6, then the T-nut's 6 with its neck in PF30-01's lip of
2 (p. 13), needs 15.1; the floor is 16.21 below the head (c8-30's depth 7.11), so PCI8-16, whose
tip ends 0.9 past the nut. Without a base 30 set, a base 30 frame with CT38-08 would report a
missing set (derive's `missing`).

The hammer screws' heads are printed on p. 58 (canal 8: 16 long, 7.7 wide, 6 with the 1.5 neck;
canal 10: 19, 8.2, 5.8 + 3 = 8.8 by calculation, the neck 9.7 wide). Their length is measured from
the head's bearing face (measured on p. 58's renders). ALM, APM, PSM and PCI8 are new fragments,
their sizes from p. 53's tables and the standards.

## 7. What it buys, and `lock update` (call 199)

The sets count, so a project with CT38-08 now buys them. Measured on a frame of 16 PF40-01 bars
joined with 24 CT38-08 (base 40), `lock update` from a lock made before this change:

```
hardware bought:
  forseti:ALM-8 0 -> 48
  forseti:APM-8 0 -> 48
  forseti:PAM408-20 0 -> 48
  forseti:PSM-8 0 -> 48
```

and the costs go from 1597.88 to 1821.78 BRL (+223.90: ALM-8 28.55, APM-8 28.55, PAM408-20 126.95,
PSM-8 39.85). The order buys packs: the brackets' pack of 24 and the fasteners' packs of 10 and 50,
not the kits. `lock update` lists the hardware bought, item by item with options and its count before
and after, beside the cut and the machining, in its text, its JSON (`hardware`) and the app's
notice. A failing test came first (with the effect stubbed out, it failed; then all 11 lock tests
passed).

## Tests that failed first (measured)

- `src/mesh/connectors.test.ts`, the cut holes (volume, wall triangles facing the axis, rims): 22
  failed with the cutting turned off; all 78 passed with it.
- `src/mesh/fastener-sets.test.ts`, the sets and their place against the groove: all 5 failed with
  the sets stubbed out.
- `src/cli/lock.test.ts`, "hardware bought": failed with the effect stubbed out.
- `src/viewer/theme.test.ts`, no purple: with the retired dark body, 0x625a86 (251°, 0.20
  saturation), put back as the dark theme's aluminium, it failed ("aluminium #625a86"); with the
  new tones all 36 passed.

## Follow-ups

1. Surfaces for the rest of the catalog, by the importer from the shop's names.
2. Fastener sets for the other drawn brackets (the CT38s, CT75s, CT100s): their kits, where the shop
   sells one.
3. The edge inks' tints (section 1), if the owner wants them grey too.
4. A connector drawn as its box has no legs, so no holes or sets.
