"""The photo command's rules (forseti_importer/pictures.py), on a small made-up shop and images
generated for the tests (tests/fixtures/pictures: flat discs, nobody's photos). Nothing here
reaches the network: the shop is `FakeShop`, a function in this file.

    python3 -I importers/forseti/tests/test_pictures.py

`src/catalog/pictures-importer.test.ts` runs it with the rest of the suite.
"""

from __future__ import annotations

import hashlib
import json
import os
import struct
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))

from forseti_importer import pictures  # noqa: E402
from forseti_importer.store import Snapshot  # noqa: E402

FIXTURES = os.path.join(HERE, "..", "..", "..", "tests", "fixtures", "pictures")
SHOP = "https://" + pictures.HOST
UP = SHOP + "/wp-content/uploads/2026/01/"


def webp(name: str) -> bytes:
    with open(os.path.join(FIXTURES, f"{name}.webp"), "rb") as f:
        return f.read()


def image(i: int, widths=(60, 320, 1000), ratio=1.0) -> dict:
    """A photo as the Store API lists it: `-<w>x<h>` renditions and the original."""
    full = max(widths)

    def url(w: int) -> str:
        return f"{UP}p{i}.webp" if w == full else f"{UP}p{i}-{w}x{round(w * ratio)}.webp"

    return {"id": i, "src": url(full), "thumbnail": f"{UP}p{i}-300x300.webp",
            "srcset": ", ".join(f"{url(w)} {w}w" for w in widths)}


def product(i: int, sku: str, *images: int) -> dict:
    return {"id": i, "sku": sku, "parent": 0, "images": [image(x) for x in images]}


def variation(i: int, parent: int, sku: str, img: int) -> dict:
    return {"id": i, "sku": sku, "parent": parent, "images": [image(img)]}


def snapshot(products: list[dict], variations: list[dict]) -> Snapshot:
    snap = Snapshot(raw="", read="2026-11-26", products=products, variations=variations)
    for v in variations:
        snap.children.setdefault(v["parent"], []).append(v)
    return snap


def offer(item: str, record: int, **extra) -> dict:
    return {"item": item, "price": {"ref": f"url:{SHOP}/wp-json/wc/store/v1/products/{record}"},
            **extra}


def plan(products, variations, items, offers, by_item=None, by_image=None):
    return pictures.plan(snapshot(products, variations), items, offers, by_item or {},
                         by_image or {})


class Matching(unittest.TestCase):
    """How an item's photo is found, and what it may be said to show."""

    def test_the_exact_variations_own_photo_shows_the_item(self):
        got = plan(
            [product(1, "P-XX", 100)],
            [variation(11, 1, "P-A", 201), variation(12, 1, "P-B", 202)],
            {"P-A": {"code": "P-A"}, "P-B": {"code": "P-B"}},
            {"P-A": offer("P-A", 11), "P-B": offer("P-B", 12)},
        )
        self.assertEqual((got["P-A"]["match"], got["P-A"]["shows"]), ("sku", "item"))
        self.assertEqual(got["P-A"]["sku"], "P-A")
        self.assertIn("/p201-320x320.webp", got["P-A"]["image"])
        self.assertIn("/p202-", got["P-B"]["image"])

    def test_an_item_is_followed_through_its_offer_never_through_its_name(self):
        # The item's code is no SKU; a product of the very same name is a decoy.
        got = plan(
            [product(1, "P-XX", 100), {**product(2, "DECOY", 300), "name": "Screw M8"}],
            [variation(11, 1, "SCR8-50", 201), variation(12, 1, "SCR6-50", 202)],
            {"SCR8": {"code": "SCR8", "name": "Screw M8"}, "SCR6": {"code": "SCR6"}},
            {"SCR8-50": offer("SCR8", 11, pack=50), "SCR6-50": offer("SCR6", 12, pack=50)},
        )
        self.assertEqual((got["SCR8"]["match"], got["SCR8"]["shows"]), ("offer", "item"))
        self.assertEqual(got["SCR8"]["sku"], "SCR8-50")
        self.assertIn("/p201-", got["SCR8"]["image"])

    def test_a_products_photo_on_several_sizes_may_show_another_size(self):
        # Both variations carry the parent's photo: WooCommerce gives a variation with no photo
        # of its own its parent's, and the two cannot be told apart.
        got = plan(
            [product(1, "P-XX", 100)],
            [variation(11, 1, "P-A", 100), variation(12, 1, "P-B", 202)],
            {"P-A": {"code": "P-A"}, "P-B": {"code": "P-B"}},
            {"P-A": offer("P-A", 11), "P-B": offer("P-B", 12)},
        )
        # Only P-A uses photo 100, and it is still the product's, not that size's.
        self.assertEqual((got["P-A"]["match"], got["P-A"]["shows"]), ("product", "product"))
        self.assertEqual((got["P-B"]["match"], got["P-B"]["shows"]), ("sku", "item"))

    def test_a_products_photo_may_show_a_size_it_lists_but_no_longer_sells(self):
        def listed(img: int, values: dict[str, list[str]], *each: dict[str, str]):
            """P-A's plan, from a product that lists `values` and sells P-A as each of `each`."""
            ids = range(11, 11 + len(each))
            parent = {
                **product(1, "P-XX", 100),
                "attributes": [
                    {"name": n, "has_variations": True,
                     "terms": [{"name": v, "slug": v.replace(" ", "-").lower()} for v in vs]}
                    for n, vs in values.items()],
                "variations": [
                    {"id": i, "attributes": [{"name": n, "value": v} for n, v in e.items()]}
                    for i, e in zip(ids, each)],
            }
            got = plan([parent], [variation(i, 1, f"P-A-{i}", img) for i in ids],
                       {"P-A": {"code": "P-A"}}, {f"P-A-{i}": offer("P-A", i) for i in ids})
            return got["P-A"]["match"], got["P-A"]["shows"]

        # 12 and 20 mm are listed and not sold: the main photo may be of either.
        sizes = {"Diâmetro": ["12 MM", "20 MM", "25 MM"]}
        self.assertEqual(listed(100, sizes, {"Diâmetro": "25 MM"}), ("product", "product"))
        # The value may be the term's slug; a variation of its own photo is no one else's.
        self.assertEqual(listed(100, {"Diâmetro": ["25 MM"]}, {"Diâmetro": "25-mm"}),
                         ("offer", "item"))
        self.assertEqual(listed(201, sizes, {"Diâmetro": "25 MM"}), ("offer", "item"))
        # Packs are the same thing, and an attribute its own records differ in is its option.
        self.assertEqual(listed(100, {"Unidades": ["1un", "10un"]}, {"Unidades": "10un"}),
                         ("offer", "item"))
        self.assertEqual(
            listed(100, {"Tamanho": ["A", "B", "C"]}, {"Tamanho": "A"}, {"Tamanho": "B"}),
            ("offer", "item"))
        # Which value a record is may not be known: then it may be another.
        self.assertEqual(listed(100, sizes, {}), ("product", "product"))

    def test_a_variations_own_photo_stays_its_own_when_the_products_gallery_lists_it_too(self):
        # Only the product's main photo is ever handed down (WC_Product_Variation::get_image_id).
        products = [product(1, "P-XX", 100, 201)]
        variations = [variation(11, 1, "P-A", 201), variation(12, 1, "P-B", 202)]
        items = {"P-A": {"code": "P-A"}, "P-B": {"code": "P-B"}}
        offers = {"P-A": offer("P-A", 11), "P-B": offer("P-B", 12)}
        got = plan(products, variations, items, offers)
        self.assertEqual((got["P-A"]["match"], got["P-A"]["shows"]), ("sku", "item"))
        # A gallery photo a correction picks is the product's, whoever else uses it or not.
        got = plan(products, variations, items, offers,
                   by_item={"P-B": {"use": 201, "why": "202 is blank"}})
        self.assertEqual((got["P-B"]["match"], got["P-B"]["shows"]), ("reviewed", "product"))

    def test_a_variations_photo_another_item_uses_too_is_shared(self):
        got = plan(
            [product(1, "P-XX", 100)],
            [variation(11, 1, "P-A", 201), variation(12, 1, "P-B", 201)],
            {"P-A": {"code": "P-A"}, "P-B": {"code": "P-B"}},
            {"P-A": offer("P-A", 11), "P-B": offer("P-B", 12)},
        )
        for i in ("P-A", "P-B"):
            self.assertEqual((got[i]["match"], got[i]["shows"]), ("sku", "product"))

    def test_one_items_packs_share_its_photo_and_the_smallest_is_taken(self):
        got = plan(
            [product(1, "N-XX", 100)],
            [variation(11, 1, "N-50", 100), variation(12, 1, "N-10", 100)],
            {"N": {"code": "N"}},
            {"N-50": offer("N", 11, pack=50), "N-10": offer("N", 12, pack=10)},
        )
        # The product sells this one item, so its photo is the item's.
        self.assertEqual((got["N"]["match"], got["N"]["shows"]), ("offer", "item"))
        self.assertEqual(got["N"]["sku"], "N-10")

    def test_a_kits_photo_is_never_its_parts(self):
        items = {"BR": {"code": "BR"}}
        kit = offer("BR", 2, kit=[{"item": "BR", "qty": 4}])
        got = plan([product(1, "BR", 100), product(2, "BR-KIT", 300)], [], items,
                   {"BR": offer("BR", 1), "BR-KIT": kit})
        self.assertIn("/p100-", got["BR"]["image"])
        alone = plan([product(2, "BR-KIT", 300)], [], items, {"BR-KIT": kit})
        self.assertIn("kit", alone["BR"]["none"])
        self.assertNotIn("image", alone["BR"])

    def test_the_items_first_option_is_shown_and_named_when_the_photos_differ(self):
        items = {"PF": {"code": "PF", "options": {"finish": ["anodised", "black"]}}}
        offers = {"PF-PP": offer("PF", 2, options={"finish": "black"}),
                  "PF-C": offer("PF", 1, options={"finish": "anodised"})}
        differ = plan([product(1, "PF-C", 100), product(2, "PF-PP", 300)], [], items, offers)
        self.assertIn("/p100-", differ["PF"]["image"])
        self.assertEqual(differ["PF"]["options"], {"finish": "anodised"})
        same = plan([product(1, "PF-C", 100), product(2, "PF-PP", 100)], [], items, offers)
        self.assertNotIn("options", same["PF"])

    def test_a_reviewed_correction_wins_and_says_why(self):
        products = [product(1, "A", 100, 101), product(2, "B", 100)]
        items = {"A": {"code": "A"}, "B": {"code": "B"}}
        offers = {"A": offer("A", 1), "B": offer("B", 2)}
        # One item's: another photo of the same product's gallery.
        got = plan(products, [], items, offers, by_item={"A": {"use": 101, "why": "100 is a box"}})
        self.assertEqual((got["A"]["match"], got["A"]["shows"], got["A"]["why"]),
                         ("reviewed", "item", "100 is a box"))
        self.assertIn("/p101-", got["A"]["image"])
        # Every item's that an image would show: none of them has a photo.
        got = plan(products, [], items, offers, by_image={100: {"none": "a logo, not the part"}})
        self.assertEqual(got["A"], {"none": "a logo, not the part"})
        self.assertEqual(got["B"], {"none": "a logo, not the part"})
        # What it may be said to show.
        got = plan(products[:1], [], {"A": items["A"]}, {"A": offers["A"]},
                   by_image={100: {"shows": "product", "why": "a photo of the whole family"}})
        self.assertEqual((got["A"]["match"], got["A"]["shows"]), ("reviewed", "product"))

    def test_a_drawing_listed_first_gives_way_to_the_products_main_photo(self):
        drawing = {"use": "main", "why": "a drawing"}
        products = [product(1, "P-XX", 100), product(2, "Q-XX", 100), product(3, "R-XX", 300)]
        variations = [variation(11, 1, "P-A", 201), variation(12, 1, "P-B", 202),
                      variation(21, 2, "Q-A", 203), variation(31, 3, "R-A", 204)]
        ids = ("P-A", "P-B", "Q-A", "R-A")
        offers = {i: offer(i, v["id"]) for i, v in zip(ids, variations)}
        got = plan(products, variations, {i: {"code": i} for i in ids}, offers,
                   by_image={201: drawing, 203: drawing, 204: drawing})
        self.assertIn("/p100-", got["P-A"]["image"])
        self.assertEqual((got["P-A"]["match"], got["P-A"]["shows"], got["P-A"]["why"]),
                         ("reviewed", "product", "a drawing"))
        # Its sibling's own photo is still its own.
        self.assertEqual((got["P-B"]["match"], got["P-B"]["shows"]), ("sku", "item"))
        # Alone in its product, but another product has the same main photo.
        self.assertEqual((got["Q-A"]["match"], got["Q-A"]["shows"]), ("reviewed", "product"))
        # Alone in its product, whose main photo nothing else has.
        self.assertEqual((got["R-A"]["match"], got["R-A"]["shows"]), ("reviewed", "item"))

    def test_a_drawing_is_no_ones_photo_even_when_it_is_the_products_main_one(self):
        items, offers = {"A": {"code": "A"}}, {"A": offer("A", 11)}
        for main in (100, 201):
            got = plan([product(1, "A-XX", main)], [variation(11, 1, "A", 201)], items, offers,
                       by_image={i: {"use": "main", "why": "a drawing"} for i in {main, 201}})
            self.assertEqual(set(got["A"]), {"none"})
            self.assertIn("a drawing", got["A"]["none"])
        got = plan([product(1, "A-XX")], [variation(11, 1, "A", 201)], items, offers,
                   by_image={201: {"use": "main", "why": "a drawing"}})
        self.assertIn("a drawing", got["A"]["none"])

    def test_a_main_photos_own_correction_still_says_what_it_shows(self):
        got = plan([product(1, "A-XX", 100)], [variation(11, 1, "A", 201)], {"A": {"code": "A"}},
                   {"A": offer("A", 11)},
                   by_image={201: {"use": "main", "why": "a drawing"},
                             100: {"shows": "product", "why": "the whole family"}})
        self.assertEqual((got["A"]["shows"], got["A"]["match"]), ("product", "reviewed"))

    def test_the_reviewed_tables_are_well_formed(self):
        tables = pictures.tables
        self.assertGreater(len(tables.PICTURE_DRAWINGS), 0)
        self.assertEqual(len(set(tables.PICTURE_DRAWINGS)), len(tables.PICTURE_DRAWINGS))
        for key, fix in (*tables.PICTURE_BY_ITEM.items(), *tables.PICTURE_BY_IMAGE.items()):
            self.assertEqual(len({"use", "none", "shows"} & set(fix)), 1, key)
            self.assertLessEqual(set(fix), {"use", "none", "shows", "why"}, key)
            self.assertTrue(fix.get("none") or fix.get("why"), key)
            self.assertIn(fix.get("shows", "product"), ("product",), key)
        for i in tables.PICTURE_DRAWINGS:
            self.assertEqual(tables.PICTURE_BY_IMAGE[i]["use"], "main")

    def test_a_correction_never_takes_a_photo_from_another_product(self):
        got = plan([product(1, "A", 100), product(2, "B", 200)], [],
                   {"A": {"code": "A"}, "B": {"code": "B"}},
                   {"A": offer("A", 1), "B": offer("B", 2)},
                   by_item={"A": {"use": 200, "why": "wrong"}})
        self.assertIn("gallery", got["A"]["none"])

    def test_no_photo_says_why(self):
        items = {"GONE": {"code": "GONE"}, "MOVED": {"code": "MOVED"}, "BARE": {"code": "BARE"},
                 "UNSOLD": {"code": "UNSOLD"}}
        got = plan([product(2, "OTHER", 100), product(3, "BARE")], [], items,
                   {"GONE": offer("GONE", 1), "MOVED": offer("MOVED", 2), "BARE": offer("BARE", 3)})
        self.assertIn("not in this snapshot", got["GONE"]["none"])
        self.assertIn("no longer has the SKU MOVED", got["MOVED"]["none"])
        self.assertIn("no photo", got["BARE"]["none"])
        self.assertIn("no offer", got["UNSOLD"]["none"])
        self.assertEqual(set(got), set(items))  # every item is answered for

    def test_the_same_snapshot_gives_the_same_plan_whatever_its_order(self):
        products = [product(1, "P-XX", 100), product(2, "Q", 200)]
        variations = [variation(11, 1, "P-A", 100), variation(12, 1, "P-B", 202)]
        items = {"P-A": {"code": "P-A"}, "P-B": {"code": "P-B"}, "Q": {"code": "Q"}}
        offers = {"P-A": offer("P-A", 11), "P-B": offer("P-B", 12), "Q": offer("Q", 2)}
        a = plan(products, variations, items, offers)
        b = plan(products[::-1], variations[::-1], dict(reversed(items.items())),
                 dict(reversed(offers.items())))
        self.assertEqual(json.dumps(a), json.dumps(b))


class Renditions(unittest.TestCase):
    def test_the_smallest_one_sharp_at_the_cards_size_on_a_2x_display(self):
        self.assertIn("-320x320.", pictures.rendition(image(1, (60, 300, 320, 600, 1000))))
        self.assertIn("-600x600.", pictures.rendition(image(1, (60, 300, 600, 1000))))

    def test_a_tall_photo_is_measured_by_its_longer_side(self):
        # 225 x 338 is already 320 px on its longer side.
        self.assertIn("-225x338.", pictures.rendition(image(1, (60, 225, 320, 1000), ratio=1.5)))

    def test_a_small_photo_comes_whole_and_the_cropped_thumbnail_is_never_taken(self):
        got = pictures.rendition(image(1, (60, 250)))
        self.assertEqual(got, f"{UP}p1.webp")
        for widths in ((60, 250), (60, 320, 1000)):
            self.assertNotIn("-300x300", pictures.rendition(image(1, widths)))
        self.assertEqual(pictures.rendition({"id": 1, "src": f"{UP}x.webp", "srcset": ""}),
                         f"{UP}x.webp")


class Urls(unittest.TestCase):
    def test_only_https_on_the_shops_own_host(self):
        pictures.check_url(f"{UP}a.webp")
        for bad in (
            f"http://{pictures.HOST}/a.webp",
            "https://example.com/a.webp",
            f"https://{pictures.HOST}.example.com/a.webp",
            f"https://{pictures.HOST}@example.com/a.webp",
            f"https://user@{pictures.HOST}/a.webp",
            f"https://{pictures.HOST}:8443/a.webp",
            f"//{pictures.HOST}/a.webp",
            "file:///etc/passwd",
            "data:image/webp;base64,AAAA",
            "",
        ):
            with self.assertRaises(pictures.Refused, msg=bad):
                pictures.check_url(bad)

    def test_the_user_agent_names_no_one_and_no_project(self):
        self.assertRegex(pictures.USER_AGENT, r"^[a-z-]+/[0-9.]+$")
        for word in ("alukit", "forseti", "@", "http"):
            self.assertNotIn(word, pictures.USER_AGENT.lower())


class RobotsTxt(unittest.TestCase):
    TEXT = """
User-agent: *
Disallow: /private/
Disallow: /*?add-to-cart=
Disallow: /*.pdf$
Allow: /private/open

User-agent: other-bot
Disallow: /

# a second group for everyone is joined to the first (RFC 9309 2.2.1)
User-agent: *
Disallow: /later/
Crawl-delay: 4
"""

    def test_the_longest_rule_decides_with_wildcards_and_joined_groups(self):
        r = pictures.Robots(self.TEXT, "image-fetcher")
        allowed = {
            "/wp-content/uploads/a.webp": True,
            "/private/a.webp": False,
            "/private/open/a.webp": True,
            "/shop?add-to-cart=3": False,
            "/a.pdf": False,
            "/a.pdf?x=1": True,
            "/later/a.webp": False,
        }
        for path, want in allowed.items():
            self.assertEqual(r.allowed(SHOP + path), want, path)
        self.assertEqual(r.delay, 4)

    def test_a_group_naming_this_agent_replaces_everyones(self):
        text = "User-agent: *\nDisallow: /\n\nUser-agent: Image-Fetcher\nDisallow: /no/\n"
        r = pictures.Robots(text, "image-fetcher")
        self.assertTrue(r.allowed(f"{SHOP}/yes"))
        self.assertFalse(r.allowed(f"{SHOP}/no/x"))

    def test_an_empty_disallow_and_an_empty_file_allow_everything(self):
        for text in ("User-agent: *\nDisallow:\n", ""):
            self.assertTrue(pictures.Robots(text, "image-fetcher").allowed(f"{SHOP}/x"))


class Files(unittest.TestCase):
    """What is accepted as a photo: a whole WebP, by its bytes, its type and its decoder."""

    def test_reads_each_kind_of_webp_stream(self):
        self.assertEqual(pictures.webp_size(webp("square")), (40, 40))
        self.assertEqual(pictures.webp_size(webp("tall")), (24, 48))
        self.assertEqual(pictures.webp_size(webp("wide")), (64, 32))
        vp8x = b"VP8X" + struct.pack("<I", 10) + b"\x10\0\0\0" + b"\x2f\0\0" + b"\x1f\0\0"
        body = b"WEBP" + vp8x + webp("square")[12:]
        self.assertEqual(pictures.webp_size(b"RIFF" + struct.pack("<I", len(body)) + body), (48, 32))

    def test_refuses_what_is_not_a_whole_still_webp(self):
        good = webp("square")
        moving = b"VP8X" + struct.pack("<I", 10) + b"\x02\0\0\0" + b"\x2f\0\0" + b"\x1f\0\0"
        body = b"WEBP" + moving
        for label, data in {
            "svg": b"<svg xmlns='http://www.w3.org/2000/svg'/>",
            "html": b"<!doctype html><title>Just a moment</title>",
            "png": b"\x89PNG\r\n\x1a\n" + b"\0" * 40,
            "empty": b"",
            "cut short": good[:-9],
            "longer than it says": good + b"<script>",
            "animated": b"RIFF" + struct.pack("<I", len(body)) + body,
            "huge": self.huge(),
        }.items():
            with self.assertRaises(pictures.Refused, msg=label):
                pictures.webp_size(data)

    @staticmethod
    def huge() -> bytes:
        side = struct.pack("<I", 16000)[:3]
        body = b"WEBP" + b"VP8X" + struct.pack("<I", 10) + b"\0\0\0\0" + side + side
        return b"RIFF" + struct.pack("<I", len(body)) + body

    def test_the_decoder_must_agree_with_the_header(self):
        ok = lambda _data: (40, 40)  # noqa: E731
        self.assertEqual(pictures.verify(webp("square"), "image/webp", ok), (40, 40))
        with self.assertRaises(pictures.Refused):
            pictures.verify(webp("square"), "image/svg+xml", ok)
        with self.assertRaises(pictures.Refused):
            pictures.verify(webp("square"), "image/webp", lambda _d: (10, 10))

        def broken(_data):
            raise pictures.Refused("does not decode")

        with self.assertRaises(pictures.Refused):
            pictures.verify(webp("square"), "image/webp", broken)

    @unittest.skipUnless(pictures.find_decoder(), "no dwebp or sips on this machine")
    def test_the_machines_own_decoder_reads_whole_files_and_refuses_damaged_ones(self):
        decode = pictures.find_decoder()
        if decode is None:
            self.skipTest("this computer has no WebP decoder (dwebp or sips)")
        self.assertEqual(decode(webp("square")), (40, 40))
        self.assertEqual(decode(webp("tall")), (24, 48))
        self.assertEqual(decode(webp("wide")), (64, 32))
        with self.assertRaises(pictures.Refused):
            decode(webp("wide")[:40])


class FakeShop:
    """Answers each URL from a table and keeps when each was asked, on a clock of its own."""

    def __init__(self, pages: dict, robots="User-agent: *\nDisallow: /secret/\n"):
        self.pages = {f"{SHOP}/robots.txt": (200, {"content-type": "text/plain"}, robots.encode()),
                      **pages}
        self.asked: list[str] = []
        self.times: list[float] = []
        self.now = 1000.0

    def open(self, url: str, limit: int):
        self.asked.append(url)
        self.times.append(self.now)
        self.now += 0.2
        got = self.pages.get(url, (404, {"content-type": "text/html"}, b"no"))
        if isinstance(got, Exception):
            raise got
        status, headers, body = got
        if len(body) > limit:
            raise pictures.Refused(f"larger than {limit} bytes")
        return status, headers, body

    def sleep(self, seconds: float):
        self.now += seconds

    def photos(self) -> list[str]:
        return [u for u in self.asked if not u.endswith("/robots.txt")]


def photo(name: str, ctype="image/webp"):
    return (200, {"content-type": ctype}, webp(name))


A, B, C = f"{UP}a.webp", f"{UP}b.webp", f"{UP}c.webp"


class Downloading(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.folder = os.path.join(self.tmp.name, "pictures")
        self.said: list[str] = []

    def tearDown(self):
        self.tmp.cleanup()

    def run_it(self, shop: FakeShop, urls=(A, B), read="2026-11-26"):
        items = {f"I{k}": {"sku": f"I{k}", "match": "sku", "shows": "item", "image": u}
                 for k, u in enumerate(urls)}
        return pictures.download(
            self.folder, items, read, opener=shop.open, clock=lambda: shop.now, sleep=shop.sleep,
            decode=pictures.webp_size, today="2026-11-30", say=self.said.append)

    def manifest(self) -> dict:
        with open(os.path.join(self.folder, "manifest.json"), encoding="utf-8") as f:
            return json.load(f)

    def test_keeps_each_photo_by_its_hash_and_records_where_it_came_from(self):
        shop = FakeShop({A: photo("square"), B: photo("tall")})
        self.assertEqual(self.run_it(shop), 0)
        m = self.manifest()
        self.assertEqual((m["schema"], m["catalog"], m["snapshot"]),
                         ("alukit.pictures/1", "forseti", "2026-11-26"))
        self.assertEqual(list(m["images"]), [A, B])
        got = m["images"][A]
        self.assertEqual((got["type"], got["bytes"], got["width"], got["height"], got["fetched"]),
                         ("image/webp", len(webp("square")), 40, 40, "2026-11-30"))
        self.assertEqual(got["file"], got["sha256"] + ".webp")
        with open(os.path.join(self.folder, "files", got["file"]), "rb") as f:
            self.assertEqual(f.read(), webp("square"))
        # The folder ignores itself, wherever it is put, so no photo can be committed from it.
        with open(os.path.join(self.folder, ".gitignore"), encoding="utf-8") as f:
            self.assertEqual(f.read(), "*\n")

    def test_asks_one_at_a_time_a_second_or_more_apart_and_once_per_photo(self):
        shop = FakeShop({A: photo("square"), B: photo("tall"), C: photo("wide")})
        self.assertEqual(self.run_it(shop, (A, B, A, C, B)), 0)
        self.assertEqual(shop.asked, [f"{SHOP}/robots.txt", A, B, C])
        gaps = [b - a for a, b in zip(shop.times, shop.times[1:])]
        self.assertTrue(all(g >= 1.0 for g in gaps), gaps)

    def test_a_robots_delay_longer_than_the_pause_is_kept(self):
        shop = FakeShop({A: photo("square"), B: photo("tall")},
                        robots="User-agent: *\nCrawl-delay: 7\n")
        self.assertEqual(self.run_it(shop), 0)
        self.assertGreaterEqual(shop.times[2] - shop.times[1], 7)

    def test_resumes_without_asking_again_and_replaces_a_damaged_file(self):
        shop = FakeShop({A: photo("square"), B: photo("tall")})
        self.assertEqual(self.run_it(shop), 0)
        first = self.manifest()
        again = FakeShop({A: photo("square"), B: photo("tall")})
        self.assertEqual(self.run_it(again), 0)
        self.assertEqual(again.asked, [])  # nothing to fetch: not even robots.txt
        self.assertEqual(self.manifest(), first)
        path = os.path.join(self.folder, "files", first["images"][B]["file"])
        with open(path, "wb") as f:
            f.write(b"damaged")
        third = FakeShop({A: photo("square"), B: photo("tall")})
        self.assertEqual(self.run_it(third), 0)
        self.assertEqual(third.photos(), [B])
        with open(path, "rb") as f:
            self.assertEqual(f.read(), webp("tall"))

    def test_stops_at_once_when_the_shop_says_no_and_keeps_what_it_has(self):
        refusals = {
            "403": (403, {"content-type": "text/html"}, b"forbidden"),
            "429": (429, {"content-type": "text/plain", "retry-after": "60"}, b"slow down"),
            "503": (503, {"content-type": "text/html"}, b"later"),
            "a challenge header": (200, {"content-type": "image/webp", "cf-mitigated": "challenge"},
                                   webp("tall")),
            "a page where a photo should be": (200, {"content-type": "text/html; charset=UTF-8"},
                                               b"<!DOCTYPE html><title>Just a moment...</title>"),
            "the network": OSError("connection reset"),
        }
        for label, answer in refusals.items():
            with self.subTest(label):
                self.folder = os.path.join(self.tmp.name, label.replace(" ", "-"))
                shop = FakeShop({A: photo("square"), B: answer, C: photo("wide")})
                self.assertEqual(self.run_it(shop, (A, B, C)), 1)
                self.assertEqual(shop.photos(), [A, B])  # C is never asked for
                self.assertEqual(list(self.manifest()["images"]), [A])
                self.assertIn("stopped", self.said[-1])

    def test_stops_when_robots_txt_cannot_be_read(self):
        for answer in ((403, {}, b""), (429, {}, b""), (500, {}, b""), OSError("no route")):
            shop = FakeShop({A: photo("square"), f"{SHOP}/robots.txt": answer})
            self.assertEqual(self.run_it(shop, (A,)), 1)
            self.assertEqual(shop.photos(), [])
        # None at all allows everything (RFC 9309 2.3.1.3).
        shop = FakeShop({A: photo("square"), f"{SHOP}/robots.txt": (404, {}, b"")})
        self.assertEqual(self.run_it(shop, (A,)), 0)

    def test_leaves_out_what_robots_txt_disallows(self):
        secret = f"{SHOP}/secret/a.webp"
        shop = FakeShop({A: photo("square"), secret: photo("tall")})
        self.assertEqual(self.run_it(shop, (secret, A)), 1)
        self.assertEqual(shop.photos(), [A])
        self.assertIn("robots.txt", self.manifest()["errors"][secret]["why"])

    def test_a_missing_or_unfit_file_is_recorded_and_the_rest_go_on(self):
        shop = FakeShop({
            B: photo("square", "image/svg+xml"),
            C: (200, {"content-type": "image/webp"}, webp("wide")[:-3]),
            f"{UP}big.webp": (200, {"content-type": "image/webp"}, b"x" * (pictures.MAX_BYTES + 1)),
            f"{UP}ok.webp": photo("tall"),
        })
        urls = (A, B, C, f"{UP}big.webp", f"{UP}ok.webp")
        self.assertEqual(self.run_it(shop, urls), 1)
        m = self.manifest()
        self.assertEqual(list(m["images"]), [f"{UP}ok.webp"])
        self.assertEqual(set(m["errors"]), {A, B, C, f"{UP}big.webp"})
        self.assertIn("404", m["errors"][A]["why"])
        self.assertEqual(len(os.listdir(os.path.join(self.folder, "files"))), 1)
        # A later run asks for those again, and a file that arrives is no longer an error.
        shop = FakeShop({A: photo("square"), B: photo("square"), C: photo("wide"),
                         f"{UP}big.webp": photo("wide")})
        self.assertEqual(self.run_it(shop, urls), 0)
        self.assertEqual(self.manifest()["errors"], {})

    def test_follows_a_redirect_only_within_the_shop_paced_as_any_request(self):
        moved = lambda to: (301, {"location": to}, b"")  # noqa: E731
        shop = FakeShop({A: moved("/wp-content/uploads/2026/01/b.webp"), B: photo("square")})
        self.assertEqual(self.run_it(shop, (A,)), 0)
        self.assertEqual(shop.photos(), [A, B])
        self.assertGreaterEqual(shop.times[2] - shop.times[1], 1.0)
        for to in ("https://evil.example/a.webp", f"http://{pictures.HOST}/a.webp",
                   "/secret/a.webp"):
            with self.subTest(to):
                self.folder = os.path.join(self.tmp.name, str(abs(hash(to))))
                shop = FakeShop({A: moved(to), f"{SHOP}/secret/a.webp": photo("tall")})
                self.assertEqual(self.run_it(shop, (A,)), 1)
                self.assertEqual(shop.photos(), [A])  # the target is never asked for
        self.folder = os.path.join(self.tmp.name, "loop")
        shop = FakeShop({A: moved(B), B: moved(A)})
        self.assertEqual(self.run_it(shop, (A,)), 1)
        self.assertLessEqual(len(shop.photos()), pictures.MAX_HOPS + 1)

    def test_removes_only_files_it_recorded_that_no_item_uses_any_more(self):
        shop = FakeShop({A: photo("square"), B: photo("tall"), C: photo("square")})
        self.assertEqual(self.run_it(shop), 0)
        files = os.path.join(self.folder, "files")
        square, tall = (self.manifest()["images"][u]["file"] for u in (A, B))
        # Neither of these is its own: someone else's file, and one only named like a photo.
        stray = ["notes.txt", "0" * 64 + ".webp"]
        for name in stray:
            with open(os.path.join(files, name), "wb") as f:
                f.write(b"not recorded")
        # Both are dropped, but C is the same file as A, so fetching it brings that one back.
        self.assertEqual(self.run_it(shop, (C,)), 0)
        self.assertEqual(sorted(os.listdir(files)), sorted([square, *stray]))
        self.assertNotIn(tall, os.listdir(files))
        self.assertEqual(list(self.manifest()["images"]), [C])
        self.assertTrue(any(s.startswith("removed 2 ") for s in self.said), self.said)

    def test_a_manifest_that_names_a_file_elsewhere_is_not_followed(self):
        shop = FakeShop({A: photo("square")})
        self.assertEqual(self.run_it(shop, (A,)), 0)
        m = self.manifest()
        outside = os.path.join(self.tmp.name, "outside.webp")
        with open(outside, "wb") as f:
            f.write(webp("square"))
        m["images"][A]["file"] = "../../outside.webp"
        with open(os.path.join(self.folder, "manifest.json"), "w", encoding="utf-8") as f:
            json.dump(m, f)
        shop = FakeShop({A: photo("square")})
        self.assertEqual(self.run_it(shop, (A,)), 0)
        self.assertEqual(shop.photos(), [A])
        self.assertEqual(self.manifest()["images"][A]["file"], m["images"][A]["sha256"] + ".webp")


def with_chunks(name: str, *extra: tuple[bytes, bytes], icc: bytes = b"") -> bytes:
    """A fixture as an extended WebP: its picture, and the chunks given after it."""
    plain = webp(name)
    w, h = pictures.webp_size(plain)
    tags = [t for t, _ in extra]
    flags = (0x20 if icc else 0) | (0x08 if b"EXIF" in tags else 0) | (0x04 if b"XMP " in tags else 0)
    head = struct.pack("<I", flags) + (w - 1).to_bytes(3, "little") + (h - 1).to_bytes(3, "little")
    body = b"".join(
        tag + struct.pack("<I", len(d)) + d + b"\0" * (len(d) & 1)
        for tag, d in ((b"VP8X", head), *([(b"ICCP", icc)] if icc else [])))
    body += plain[12:] + b"".join(
        tag + struct.pack("<I", len(d)) + d + b"\0" * (len(d) & 1) for tag, d in extra)
    return b"RIFF" + struct.pack("<I", 4 + len(body)) + b"WEBP" + body


class Metadata(unittest.TestCase):
    """What a photo carries besides its picture is left out, and the picture is not touched."""

    def test_leaves_out_everything_but_the_picture_and_its_colours(self):
        data = with_chunks("square", (b"EXIF", b"camera and place"), (b"XMP ", b"<author/>"),
                           (b"XMP\0", b"odd"), icc=b"profile")
        self.assertEqual(pictures.webp_size(data), (40, 40))
        clean, removed = pictures.without_metadata(data)
        self.assertEqual(removed, ["EXIF", "XMP"])
        for secret in (b"camera", b"author", b"odd", b"EXIF", b"XMP"):
            self.assertNotIn(secret, clean)
        self.assertIn(b"ICCP", clean)
        self.assertIn(b"profile", clean)
        # The image chunk is the same bytes, so the picture cannot have changed.
        self.assertIn(webp("square")[12:], clean)
        self.assertEqual(struct.unpack("<I", clean[4:8])[0] + 8, len(clean))
        self.assertEqual(clean[20] & 0x0C, 0)  # no flag says that metadata is there
        self.assertEqual(clean[20] & 0x20, 0x20)
        self.assertEqual(pictures.webp_size(clean), (40, 40))
        decode = pictures.find_decoder()
        if decode is not None:
            self.assertEqual(decode(clean), (40, 40))

    def test_a_photo_without_metadata_is_kept_byte_for_byte(self):
        for data in (webp("square"), webp("tall"), webp("wide"), with_chunks("wide", icc=b"p")):
            self.assertEqual(pictures.without_metadata(data), (data, []))


class Building(unittest.TestCase):
    """The catalog's pictures folder, from the plan and the downloads, with no requests."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.folder = os.path.join(self.tmp.name, "downloads")
        self.out = os.path.join(self.tmp.name, "catalog", "pictures")
        self.said: list[str] = []

    def tearDown(self):
        self.tmp.cleanup()

    def fetch(self, pages: dict, items: dict):
        shop = FakeShop({u: (200, {"content-type": "image/webp"}, b) for u, b in pages.items()})
        self.assertEqual(pictures.download(
            self.folder, items, "2026-11-26", opener=shop.open, clock=lambda: shop.now,
            sleep=shop.sleep, decode=pictures.webp_size, today="2026-11-30", say=self.said.append), 0)

    def build(self, items: dict, out: str | None = None, **limits) -> int:
        return pictures.build(self.folder, out or self.out, items, "2026-11-26",
                              say=self.said.append, **limits)

    @staticmethod
    def item(url: str, shows: str = "item") -> dict:
        return {"image": url, "sku": "S", "match": "sku", "shows": shows}

    def tree(self, out: str | None = None) -> dict[str, bytes]:
        found = {}
        for base, _, names in os.walk(out or self.out):
            for n in names:
                path = os.path.join(base, n)
                with open(path, "rb") as f:
                    found[os.path.relpath(path, out or self.out)] = f.read()
        return found

    def test_records_each_photos_source_and_what_was_left_out_of_it(self):
        raw = with_chunks("square", (b"XMP ", b"<author/>"))
        items = {"A": self.item(A), "B": self.item(B), "NONE": {"none": "a drawing"}}
        self.fetch({A: raw, B: webp("tall")}, items)
        self.assertEqual(self.build(items), 0)
        tree = self.tree()
        m = json.loads(tree.pop("manifest.json"))
        self.assertEqual((m["schema"], m["catalog"], m["snapshot"], m["items"]),
                         ("alukit.pictures/1", "forseti", "2026-11-26", items))
        clean, _ = pictures.without_metadata(raw)
        a, b = m["images"][A], m["images"][B]
        self.assertEqual((a["removed"], a["downloaded"]), (
            ["XMP"], {"sha256": hashlib.sha256(raw).hexdigest(), "bytes": len(raw)}))
        self.assertEqual((a["sha256"], a["bytes"], a["width"], a["height"], a["fetched"]), (
            hashlib.sha256(clean).hexdigest(), len(clean), 40, 40, "2026-11-30"))
        # One saved exactly as it was downloaded says so by having neither.
        self.assertFalse({"removed", "downloaded"} & set(b))
        self.assertEqual(b["sha256"], hashlib.sha256(webp("tall")).hexdigest())
        # Nothing but the files it names: no list of errors, nothing that hides the folder from git.
        self.assertEqual(tree, {f"files/{a['file']}": clean, f"files/{b['file']}": webp("tall")})

    def test_the_same_inputs_give_the_same_bytes_and_replace_what_was_there(self):
        items = {"A": self.item(A), "B": self.item(B)}
        self.fetch({A: webp("square"), B: webp("tall")}, items)
        self.assertEqual(self.build(items), 0)
        again = os.path.join(self.tmp.name, "again")
        self.assertEqual(self.build(items, again), 0)
        self.assertEqual(self.tree(), self.tree(again))
        fewer = {"A": self.item(A)}
        self.assertEqual(self.build(fewer), 0)
        self.assertEqual(sorted(self.tree()), sorted(
            ["manifest.json", f"files/{hashlib.sha256(webp('square')).hexdigest()}.webp"]))

    def test_keeps_one_file_for_a_picture_uploaded_twice_and_claims_it_for_neither_item(self):
        # They differ only in what is left out, so only now are they seen to be one picture.
        pages = {A: with_chunks("square", (b"XMP ", b"one")), B: with_chunks("square", (b"XMP ", b"two"))}
        mine = {"P-A": self.item(A), "P-B": self.item(B)}
        self.fetch(pages, mine)
        self.assertEqual(self.build(mine), 1)
        self.assertFalse(os.path.exists(self.out))
        self.assertTrue(any("P-A" in s and "P-B" in s for s in self.said), self.said)
        shared = {i: {**e, "shows": "product"} for i, e in mine.items()}
        self.assertEqual(self.build(shared), 0)
        m = json.loads(self.tree()["manifest.json"])
        self.assertEqual(m["images"][A]["file"], m["images"][B]["file"])
        self.assertEqual(len(self.tree()), 2)

    def test_writes_nothing_when_a_photo_is_missing_damaged_or_too_large(self):
        items = {"A": self.item(A), "B": self.item(B)}
        self.fetch({A: webp("square"), B: webp("tall")}, items)
        self.assertEqual(self.build({**items, "C": self.item(C)}), 1)
        self.assertEqual(self.build(items, max_file=100), 1)
        self.assertEqual(self.build(items, max_total=150), 1)
        path = os.path.join(self.folder, "files", hashlib.sha256(webp("tall")).hexdigest() + ".webp")
        with open(path, "wb") as f:
            f.write(b"damaged")
        self.assertEqual(self.build(items), 1)
        self.assertFalse(os.path.exists(self.out))
        self.assertEqual(len([s for s in self.said if s.startswith("cannot build")]), 4, self.said)


if __name__ == "__main__":
    unittest.main(verbosity=1)
