# A price not given ("zp")

*2026-11-30. An item whose shop lists one of its offers at a price of 0 was counted as free: the
order was READY with it at 0.00, and the catalog said "from 0.00". This note has the cause, how
each reader of a price treats one that is not given, the options, what moved, and the limits. It
corrects [m2b](m2b-decisions.md) 4 and 25. The design's text is in §3.2, §3.6, §4.8, §4.11, §5.3,
§5.4, §5.5, §7.3, §8 and §11, its calls 170 to 173 (§14).*

*Labels: **measured** (run, with the command and the result), **read from code** or **read from
source** (where), **inferred**. "Before" is commit 9a60eb9. Prices are in reais (BRL).*

## The case

A new Forseti project in BRL with two unplaced lines, 2 × `forseti:CA40-01` and
2 × `forseti:CA40-02` (24.41 each), then `alukit order`.

| | Before | After |
|---|---|---|
| CA40-01 is bought as | CA40-01-00, at 0.00 | CA40-01, at 27.53 each |
| Order, exit code | READY, 0 | READY, 0 |
| Total, in `order` and `costs` | 48.82 | 103.88 |
| With CA40-01-00 chosen (`chooseOffer`) | READY, 0, 48.82 | BLOCKED, 1, 48.82 and "1 order line has no price and is left out" |

(**measured**, through the CLI, in `src/cli/zero-price.test.ts`.) The report expected this order to
be BLOCKED, as for an item with no price. But CA40-01 has a price: the shop sells it at 27.53 as a
product of its own, beside the variation it lists at 0. So the order uses that price (decision 3),
and is BLOCKED when the unpriced offer is the one chosen, or the only one there is. The last is
tested with a catalog written for the test, since no item in the built-in catalogs has only
unpriced offers.

## The cause

1. **What the shop says.** Of the 1,493 products and variations in each of the two cached
   snapshots, exactly six have a price of 0: CA40-01-00, CA40-03-00, CMU02-01-00, CPT01-01-00,
   PRP40-01-00 and PLU40-01-PP-K. Each is a variation of a product the shop types `simple`, and
   each of those products is in stock, purchasable and has a price (**read from source**: the
   snapshots' `products` and `variations` pages).
2. **What the importer wrote.** `"regular_minor": { "v": 0, … }` with the note "no real price"
   (m2b 4, **read from code**: `build.py`, `price`). The note says there is no price; the number
   says 0, and only the number is read.
3. **What AluKit did.** No reader told a 0 from a price, and `cheapestCover` takes any cost of 0 or
   more. All six items have a priced sibling, and in all six the 0 won (**measured**):

| Item | Before, for 2 | Now, for 2 | `from`, before → now |
|---|---|---|---|
| CA40-01 | CA40-01-00, 0.00 | CA40-01, 55.06 | 0.00 → 27.53 |
| CA40-03 | CA40-03-00, 0.00 | CA40-03, 45.04 | 0.00 → 22.52 |
| CMU02-01 | CMU02-01-00, 0.00 | CMU02-01, 45.16 | 0.00 → 22.58 |
| CPT01-01 | CPT01-01-00, 0.00 | CPT01-01, 39.52 | 0.00 → 19.76 |
| PRP40-01 | PRP40-01-00, 0.00 | PRP40-01, 190.22 | 0.00 → 95.11 |
| PLU40-01, black | PLU40-01-PP-K, 0.00 | PLU40-01-PP, 20.04 | 0.00 → 6.88 (galvanised) |

PLU40-01 in galvanised was and is bought at 6.88 each, since its offers have prices. With no finish
chosen it was and is an `option-not-sold` (**measured**).

## Hypotheses, each written before its test

| | Hypothesis | Test, and the result expected if it is true | Result |
|---|---|---|---|
| H1 | The cheapest cover takes a 0 over a sibling's price | An order of 2 of each item beside 2 × CA40-02. Each 0 offer is bought, the total 48.82, READY; galvanised PLU40-01 is bought at 6.88 | **Confirmed** (measured, the table above) |
| H2 | Only the importer's data is at fault, so a hand-written catalog is fine | A search of the core for any rule about a 0. If the core is at fault too, there is none, and `cover.ts` takes any cost of 0 or more | **Ruled out**: the core is at fault too (read from code: the schema takes 0, and no reader has a rule). Run later, with no prediction written first: with a catalog whose only offer of one item is a bare 0, the code at 9a60eb9 gives READY, exit 0, and that item free (measured) |
| H3 | A lock's offers are read by the same code as a live catalog's | Read `lock/source.ts` and `items.ts`. `lockItems` is `catalogItems` over the lock, so both use `offerInfo` | **Confirmed** (read from code). A rule in `offerInfo` covers existing locks |
| H4 | The catalog can be rebuilt from the cache, so what moves is this change's | Build at 9a60eb9 from the cached snapshot and compare with the committed catalog. They are the same | **Confirmed** (measured: with snapshot `2026-11-26b`, every built file is byte-identical) |

## Where a price is read

| Reader | A price not given, before | Now |
|---|---|---|
| Importer, `store.price` | a 0 is the number 0 | `None`, so the offer is written with null and a note, beside its source, URL and read date. A sale of 0 is no sale |
| Schema, `Price` (`schema/offers.ts`) | `regular_minor` is a number, 0 or more | or null. `note` is new. Left out, it is still an error |
| `offerInfo` (`items.ts`), for live catalogs and locks | 0 is a price | null and 0 both read as null, for either price. A quote is judged by its likely value, `v` |
| `basisPrice` | always a price | none when the basis gives none. `lowest` compares only prices that are given, and `sale` falls back to the regular one |
| Cut list: the cut offer (`cheapestCut`) | a 0 wins | compares only offers with a price; with none, the first in SKU order, its pieces cut and billed alike |
| Cut list: nesting (`nesting.ts`) | a bar at 0 wins | fewest unpriced bars first, then the lowest cost. An unpriced bar has no `price_minor`, and the group counts them in `unpriced` beside `cost_minor`. In Markdown, "no price" |
| Rails (`derive/rails.ts`) | reads stock offers, never prices | the same: an offer with no price is still an offer |
| Order: packs, units and kits (`coverOf`) | a 0 wins | decision 3. A kit sold alone follows the same rule |
| Order lines | 0.00 | no amount, so no total, share, currency or read date uses it. The line still has its SKU and quantity |
| Order: an explicit choice | 0.00 | kept, and the order is held: the choice is never replaced |
| Order rules | nothing | `missing-price`: "forseti:CA40-01, offer forseti:CA40-01-00: no price". `out-of-stock` is still reported, since stock does not depend on a price; before this change, the check for it ran only on priced lines. No `est-price` or `stale-price`, which are about a price |
| Price bands | a band on 0 is 0 | none on a line with no price. A band that names such a line still selects it, so it is not reported as a misspelling |
| Currencies, with no exchange rate | — | an offer with a price but no rate comes before one with no price, since adding the rate prices it |
| Totals, `costs` | added as 0, share "src 100 %" | left out and counted: "1 order line has no price and is left out" |
| BOM, machining | no prices | the same |
| `cost()` in a check | 0 | cannot be evaluated: "1 order line has no price", as for any such line |
| Problems | nothing | "No price for …", with the offer and what to do, worded from the reason's new `offer`, not its message (call 137). No fix button: the app sets prices only for a project's own items |
| Diff | compares the numbers | a price that is not given is null on its side |
| A saved revision | shows what was published | the same. `revision verify` finds the free line as drift (below) |
| `lock update` | — | shows `price/regular_minor: {"v":0,…} -> null` and the new note |
| Catalog index, `from` (`GET /api/catalog`, `alukit catalog search --json`) | "from 0" | the lowest price that is given. When an item is sold but no offer gives a price, `no_price: true`. An unpriced offer's currency is not compared |
| App: row, card, start card | "from 0.00", "0.00 BRL/unit" | "from 27.53 BRL/unit" or "no price". The card lists each offer, "no price" or "no regular price" (`ui/catalog/price.ts`) |
| `alukit catalog show` | the offer as its file writes it | the same, so a rebuilt catalog shows null and the note |
| Order and costs sheets in the app (`OrderCosts.tsx`), and the project panel | a line with no amount reads "no price", with no line total, and the sheet says how many lines are left out. The panel says "+ 1 line unpriced" | the same (read from code) |
| Cut list sheet in the app | shows no price | the same (read from code) |
| Project items, `price_minor` | a 0 is the person's price | unchanged (decision 4) |
| Cost lines | a 0 is the person's amount | unchanged (decision 4) |

## Decisions

1. **The data says null when a source gives no price, and the type says so too.** `regular_minor`
   may be null, as `sale_minor` already could, and `OfferPrice.regular` is a price or null. With
   that type, the type check listed each reader that assumed a price. The other options:
   - **Keep 0 as "no price" in the data.** A number that means "no number" is the cause. Agents
     read the raw offer too (`catalog show`), where a 0 from the source (`src`) says that the
     shop sells it for nothing.
   - **Leave the price out of an offer, or the offer out of the catalog.** Every SKU maps to an
     offer, with its source and read date (M2b's "done when", §12). An offer also says more than its
     price: its stock length lays out a rail's holes, and its sale rule sets the cut list. Dropping
     unpriced offers as they are read would change the derived model.
   - **A rule in each display.** The card, `from`, the order and the cover each had the fault, and
     the next reader would have it too.
   - **A list of codes, or the note's text.** It would miss the next shop, and a changed note.

2. **An offer's 0 reads as null, in `offerInfo` only.** This is what makes an existing lock right
   as it is. It holds `{ "v": 0, "src": "src", "note": … }`, and `lockItems` reads offers through
   `offerInfo`.
   - **Why it is not only the importer's 0.** §2 makes a bare `0` with the price's source `src` and
     `{ "v": 0, "src": "src" }` the same value. So apart from the note's text, nothing in a lock
     tells the importer's 0 from one a person wrote. A rule on the object form would give one value
     two meanings.
   - **Not a new lock version.** A migration cannot tell the two apart either. It would rewrite
     every lock, so every output's lock hash (§5.4) would change, whether or not it has a 0.
   - **The schema still takes a 0**, so that existing locks and catalogs load. `catalog check` warns
     `offer-price-zero` on one, and says to write null or to use a cost line.

3. **When some offers give a price and others do not, the order takes one that does.** Its price is
   unknown, so it cannot be compared, and m3b-order 23 already covers an offer that cannot be
   compared: one with no exchange rate is used "only when nothing else sells the item, and then it
   is a `missing-price`". m2b 4 says a `-00` variation is the same item as its parent. Blocking
   would refuse an order the shop can fill at a price it publishes.
   - The order is: offers comparable in the project's currency, then offers with a price but no
     rate, then unpriced offers. Among those, where no cost is known, the rest of the cover's rules
     apply: least surplus, then fewest SKUs, then SKU order.
   - **An explicit choice is kept**, and so is a kit used because nothing else sells the item, or
     the cut-list mode: price never decided either. An item whose only single-unit offer has no
     price, but which also comes in a priced kit, is a `missing-price` until the kit is chosen
     (§5.4: "kits only when chosen").

4. **A deliberate 0 is still a price where a person sets the price.** In a project these are a
   project item's `price_minor` with a source (a bare number is an estimate, so `est-price` blocks,
   as before) and a cost line. A cost line of 0 that covers an item (`covers.items`, §4.11) is how
   to say that a catalog part is already in the workshop. A part that is not to be bought at all
   can be context (§4.4). Each is tested, context by its own tests. `price_bands` and their
   percentages are unchanged, and so is a quote whose low is 0.
   - **In a catalog a person writes, a 0 is no longer free.** The design gives an offer's 0 no
     other meaning: an offer is how the item is sold (§3.2), and m2b 4 says its 0 is "no real
     price". The design does not mention free offers, and by decision 2 AluKit cannot tell them
     from the importer's 0. Such an offer is now a `missing-price`, `catalog check` warns, and a
     cost line of 0 covers it. If offers should be able to say "free", that needs a field of its
     own, not the number 0 (call 173, for the owner).
   - `overrides.json` cannot reach a price. It replaces item fields only (§3.1).

## What moved

- **Catalog data** (measured): six offers in `catalogs/forseti/offers.json`, each from a 0 to null
  with the note beside its source. The importer rebuilt it from the cached snapshot. Every SKU
  still maps to an offer (1,208 offers, 1,034 items), and no other built file changed.
- **Fixtures and goldens** (measured): nothing. Every fixture project (59, the golden projects
  among them) was run before and after, at `--as-of 2026-11-26`: `check`, `problems`, `derive`,
  `bom`, `machining`, the cut list (JSON, Markdown, CSV), `order` (the same three), `costs`
  (JSON, Markdown), and a GLB. All 826 outputs, their exit codes and all 59 GLBs are byte-identical,
  and so are the locks. None of these projects buys from Forseti (one test catalog uses the
  outline of a Forseti section, and no offer), and none of the 476 price fields in the fixtures is
  0. The built-in catalogs now have none either, in 2,416, and `catalog check` passes on all
  three, with the same three Forseti warnings as before. No golden needed a case of its own, so
  the number held for one is free.
- **Existing Forseti projects** (measured on the lock files the code at 9a60eb9 wrote):
  - **Without `lock update`**, the lock still holds the 0 and the results are the table's "now".
    With `--frozen` too. The lock file does not change.
  - `alukit check` adds a `lock-behind` note, "1 entry and 1 catalog hash differ". A project that
    uses none of the six gets "1 catalog hash differs", since the catalog as a whole changed.
  - **After `lock update`**, the order and its totals are the same. Only the offer, the catalog's
    hash and so the lock's hash change. That changes the lock line in each output.
  - **A revision saved with the free line** still shows what was published (48.82). `revision
    verify` now reports drift (48.82 → 103.88, exit 1), as it must when the result changes. One
    that uses none of the six items verifies with zero drift.
  - **Earlier versions of AluKit** cannot read a lock with a null price: the code at 9a60eb9
    refuses it, with exit 1 and "offers/forseti:CA40-01-00/offer/price/regular_minor: Invalid
    input" (measured).
- **Outputs with new fields**: the order's reason (`offer`), the cut list's group (`unpriced`) and
  the catalog index (`no_price`). Each appears only where a price is not given.
  `alukit catalog schema offers` shows the two schema changes. The CLI help and the generated skill
  (`pnpm skill`) do not change.

## Tests

| Test | What it holds |
|---|---|
| `src/cli/zero-price.test.ts` | Through the CLI: the case; the same with the unpriced offer chosen; a lock that holds the 0, before and after `lock update`, with `--frozen`; an item whose only offer has no price, written three ways (the shop's 0, a bare 0 and null). That order is blocked, names the item and has the exit code of any other blocked order, in JSON, Markdown and CSV, and in `costs`. Also its problem, `cost()` in a check, `catalog search` and `catalog check` |
| `src/core/order/unpriced.test.ts` | Packs, an explicit choice, a missing exchange rate, kits, the three price bases with either price not given, cut and stock bars, stock, bands, read dates, and `from`. Also what must stay a price: one minor unit, a quote from 0, a project item's 0 and a cost line of 0 |
| `src/core/cutlist/cutlist.test.ts` | Nesting: unpriced stock only for what no priced length holds |
| `src/catalog/builtin.test.ts` | Every offer of every built-in catalog: at least 1,208 of them, so it cannot pass on an empty list. No price reads as 0 on any basis, and the files hold no 0. Each offer without a price, found in the files (six today), is ordered both chosen (blocked, naming its item) and not chosen (never at 0) |
| `src/server/catalog.test.ts`, `src/ui/catalog/price.test.ts`, `src/catalog/schema.test.ts` | No "from 0", the card's prices and words, and the schema |

Before the fix, 28 of the new tests failed (measured), and so did the new UI test file, whose module
did not exist yet. They failed because a 0 was free or won a choice, or, where a test writes null,
because the code had no null. The other five, among them those of what must stay a price, passed
before and after. Once the fix was in, two of the bar tests still failed on wording: they expected
the `missing-price` message without the item's options, which it names ("(finish raw)"), as the "no
offer" one does. Their expected messages were corrected, not the code.

## Limits

- **An unpriced offer is compared only in its own cut-list mode.** With unpriced `cut` offers and
  priced `stock` ones, the mode is still `cut`, and the order is held until the project sets
  `sale: stock`.
- **A supplier with no priced line has a subtotal of 0.00**, beside BLOCKED and a "no price" on
  each line. It is the sum of its priced lines, and it read the same for any unpriced line before
  (read from code: `OrderCosts.tsx`, which this change does not touch). The sheet's total says how
  many lines are left out.
- **The six variations stay in the catalog as offers without a price**, not as choices. Whether the
  shop would sell one at 0 is not known. `is_purchasable` is true for all six (read from source),
  but nothing was ordered.
- **PLU40-01-PP-K is the black plate with fixings.** It is an offer of the plate with no contents
  (m2b 4). With no price it is never chosen, so the black plate is bought without fixings.
