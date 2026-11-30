"""The shop's photos of the catalog's items: which photo each item has, and fetching them.

**Which photo** (`plan`) is a pure function of a snapshot, the catalog's items and offers, and the
reviewed tables: no network, and the same inputs give the same plan. An item is followed through
its offers: each offer's price names the shop record it was read from by id, and that record's SKU
must be the one the offer orders. Nothing is matched by name. What is recorded for each item:

- ``match``, how its photo was found: ``sku`` (its code is the SKU of the record the photo is on),
  ``offer`` (through its offer, whose SKU is another: a pack's, say), ``product`` (the record has
  only its product's photo, and the product sells other items too, or lists versions it does not
  sell) or ``reviewed`` (a correction in ``tables.py``);
- ``shows``, what it may be said to show: ``item`` (this item alone has the photo), or ``product``
  (others have it too, or it is the product's, so it may show another size).

**Fetching** (`download`) keeps the files as the shop sends them, with the other raw downloads, in
a folder that ignores itself (``.cache/forseti/pictures``): ``files/<sha256>.webp`` and
``manifest.json``, the plan with each file's URL, hash, size, type and the day it was fetched. It asks for one thing at a time, over a
second apart, follows robots.txt, takes only https URLs on the shop's own host (each redirect
checked before it is followed), and stops at the first sign the shop does not want it: a 403, a
429, a challenge or an error page. What arrives is untrusted: it must be a whole still WebP (what
the shop publishes: every photo of the 2026-11-26 snapshot) within the limits below, that a
decoder reads to the size its header gives. Run again, it asks only for what is missing.

**Building** (`build`) makes the catalog's own copy, ``catalogs/forseti/pictures``, in the same
form, from the plan and those downloads. It asks for nothing, and the same inputs give the same
bytes. A file is copied as it was downloaded, unless it carries something besides its picture:
then that is left out, the picture's own data is copied byte for byte, and the manifest records
what was removed and the download's hash (`without_metadata`). It writes nothing unless every photo
is there, is the one recorded, is within the limits, and is said to show one item only when no
other item has the same file.
"""

from __future__ import annotations

import datetime
import functools
import hashlib
import html
import http.client
import json
import os
import re
import shutil
import struct
import subprocess
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable

from . import tables
from .emit import compare_ids
from .store import Snapshot

#: Sorts ids in the catalog's order.
id_key = functools.cmp_to_key(compare_ids)

SCHEMA = "alukit.pictures/1"
CATALOG = "forseti"
HOST = "loja.forsetisolucoes.com.br"
#: Says what kind of client this is, and nothing about who runs it or why.
USER_AGENT = "image-fetcher/1.0"
#: At least this long between two requests, redirects included (seconds).
PAUSE_S = 1.1
MAX_HOPS = 3
#: The card shows a photo in a 160 px square, its largest use: 320 device px on a 2x display.
CARD_PX = 320
MAX_BYTES = 2_000_000
#: The catalog's copy: the most one file, and all of them together, may be.
MAX_FILE = 300_000
MAX_TOTAL = 40_000_000
#: Larger than any rendition asked for; a header that claims more is refused before decoding.
MAX_SIDE = 4096
DECODE_S = 30
TYPE = "image/webp"
#: The shop refusing, or too busy to ask again.
STOP_STATUS = (401, 403, 407, 429)


class Refused(Exception):
    """One URL or file that is not taken. The rest go on."""


class Stopped(Exception):
    """The shop does not want to be asked: nothing more is."""


# --- Which photo -----------------------------------------------------------------------------


def _first_image(x: dict) -> dict | None:
    return x["images"][0] if x.get("images") else None


def _links(snap: Snapshot, offers: dict) -> tuple[dict[str, list[tuple[str, dict, dict]]], dict[str, str]]:
    """Each item's offers with the shop record each was read from, and why an offer has none."""
    records = {x["id"]: x for x in (*snap.products, *snap.variations)}
    links: dict[str, list[tuple[str, dict, dict]]] = {}
    why: dict[str, str] = {}
    for key in sorted(offers, key=id_key):
        offer = offers[key]
        m = re.search(r"/products/(\d+)$", offer["price"].get("ref", ""))
        rec = records.get(int(m.group(1))) if m else None
        sku = offer.get("sku", key)
        if rec is None:
            why.setdefault(offer["item"], "its shop record is not in this snapshot")
        elif rec["sku"] != sku:
            why.setdefault(offer["item"], f"its shop record no longer has the SKU {sku}")
        else:
            links.setdefault(offer["item"], []).append((key, offer, rec))
    return links, why


def _choose(item: dict, links: list[tuple[str, dict, dict]]) -> tuple[str, dict, dict]:
    """The offer whose record's photo stands for the item: its first options (the finish it lists
    first), then the one that orders its own code, then the smallest pack."""
    first = {name: values[0] for name, values in item.get("options", {}).items()}

    def rank(link: tuple[str, dict, dict]):
        key, offer, rec = link
        other = sum(first.get(n, v) != v for n, v in offer.get("options", {}).items())
        return other, rec["sku"] != item.get("code"), offer.get("pack", 1), id_key(key)

    return min(links, key=rank)


def _fold(value: str | None) -> str:
    return html.unescape(value or "").strip().casefold()


def _lists_others(product: dict, records: list[dict]) -> bool:
    """Whether a product lists a version of itself that is none of an item's records: another
    value of an attribute its variations differ in. The shop goes on listing sizes it no longer
    sells, and the product's main photo may be of one. A pack is not another version, and an
    attribute the item's own records differ in is an option of the item."""
    ids = {r["id"] for r in records}
    own: dict[str, set[str]] = {}
    for entry in product.get("variations") or []:
        if entry["id"] in ids:
            for a in entry["attributes"]:
                own.setdefault(a["name"], set()).add(_fold(a["value"]))
    for a in product.get("attributes") or []:
        if not a.get("has_variations") or tables.ATTRIBUTE_CLASS.get(a["name"]) == "pack":
            continue
        # A record gives an attribute's value as its name or as its slug.
        values = [{_fold(t["name"]), _fold(t["slug"])} for t in a.get("terms") or []]
        mine = own.get(a["name"], set())
        if len(values) > 1 and len(mine) < 2 and any(not v & mine for v in values):
            return True
    return False


def rendition(image: dict, px: int = CARD_PX) -> str:
    """The smallest rendition whose longer side is at least `px`, or the largest there is.

    Only a photo's `srcset` is read, never its `thumbnail`: WordPress lists there the renditions
    with the photo's own proportions, while a thumbnail may be cropped to a square."""
    sizes: list[tuple[int, str]] = []
    for part in (image.get("srcset") or "").split(","):
        url, _, width = part.strip().rpartition(" ")
        if url and re.fullmatch(r"\d+w", width):
            sizes.append((int(width[:-1]), url))
    if not sizes:
        return image["src"]
    # A rendition's name ends in its size; the largest gives the proportions best.
    ratio = 1.0
    for _, url in sorted(sizes):
        m = re.search(r"-(\d+)x(\d+)\.\w+$", url)
        if m:
            ratio = int(m.group(2)) / int(m.group(1))
    sharp = [s for s in sizes if max(s[0], round(s[0] * ratio)) >= px]
    return min(sharp)[1] if sharp else max(sizes)[1]


def plan(
    snap: Snapshot,
    items: dict[str, dict],
    offers: dict[str, dict],
    by_item: dict[str, dict] | None = None,
    by_image: dict[int, dict] | None = None,
) -> dict[str, dict]:
    """Every item's photo (``image``, ``sku``, ``match``, ``shows``, and ``options`` or ``why``
    where they apply), or ``{"none": why}``. `by_item` and `by_image` are the reviewed
    corrections, `tables.PICTURE_BY_ITEM` and `PICTURE_BY_IMAGE` unless given."""
    by_item = tables.PICTURE_BY_ITEM if by_item is None else by_item
    by_image = tables.PICTURE_BY_IMAGE if by_image is None else by_image
    products = {p["id"]: p for p in snap.products}
    links, unlinked = _links(snap, offers)

    def product_of(rec: dict) -> dict:
        return products.get(rec.get("parent") or rec["id"], rec)

    def photo(rec: dict, item_fix: dict | None = None) -> tuple[dict | None, dict]:
        """The photo a record gives and the correction behind it, which says why when there is
        none. A correction picks among the record's and its product's photos, never another's."""
        image = _first_image(rec)
        fix = item_fix or (by_image.get(image["id"]) if image else None) or {}
        if "use" not in fix:
            return (None if "none" in fix else image), fix
        gallery = {x["id"]: x for x in (*product_of(rec)["images"], *rec["images"])}
        if fix["use"] != "main":
            image = gallery.get(fix["use"])
            return image, fix if image else {
                "none": f"its reviewed photo, {fix['use']}, is no longer in its gallery"}
        main = _first_image(product_of(rec))
        also = by_image.get(main["id"], {}) if main else {}
        if main is None or "use" in also or "none" in also:
            return None, {"none": f"{fix['why']}, and its product has no photo to show instead"}
        return main, {**fix, **({"shows": also["shows"], "why": f"{fix['why']}; {also['why']}"}
                                if also else {})}

    # Which items each product sells, and which show each photo, kits and every finish included:
    # a photo another item has anywhere is not said to show this one alone.
    sold: dict[int, set[str]] = {}
    users: dict[int, set[str]] = {}
    for item_id, ls in links.items():
        for _, _, rec in ls:
            sold.setdefault(product_of(rec)["id"], set()).add(item_id)
            image, _ = photo(rec)
            if image:
                users.setdefault(image["id"], set()).add(item_id)

    chosen: dict[str, tuple[dict, dict, dict]] = {}
    others_listed: dict[str, bool] = {}
    out: dict[str, dict] = {}
    for item_id in sorted(items, key=id_key):
        ls = links.get(item_id, [])
        alone = [x for x in ls if "kit" not in x[1]]
        if not alone:
            out[item_id] = {"none": "it is sold only in a kit, whose photo shows the whole kit" if ls
                            else unlinked.get(item_id, "no offer sells it")}
            continue
        _, offer, rec = _choose(items[item_id], alone)
        image, fix = photo(rec, by_item.get(item_id))
        if image is None:
            out[item_id] = {"none": fix.get("none", "its shop record has no photo")}
            continue
        users.setdefault(image["id"], set()).add(item_id)
        chosen[item_id] = (image, rec, fix)
        others_listed[item_id] = _lists_others(product_of(rec), [r for _, _, r in alone])
        entry: dict = {"sku": rec["sku"]}
        # Say which options the photo shows when the others' records have another photo.
        options = offer.get("options", {})
        others = {i["id"] for _, o, r in alone if o.get("options", {}) != options
                  and (i := photo(r)[0])}
        if options and others - {image["id"]}:
            entry["options"] = dict(options)
        out[item_id] = entry

    for item_id, (image, rec, fix) in chosen.items():
        product = product_of(rec)
        # A variation with no photo of its own gets its product's main one, and the API does not
        # say which (WooCommerce, WC_Product_Variation::get_image_id). So a photo is the record's
        # own only when it is the one listed on a variation and is not its product's main photo.
        own = rec is not product and image is _first_image(rec) and (
            not product["images"] or image["id"] != product["images"][0]["id"])
        of_product = not own and (len(sold[product["id"]]) > 1 or others_listed[item_id])
        shared = of_product or len(users[image["id"]] - {item_id}) > 0
        match = ("reviewed" if fix else "product" if of_product
                 else "sku" if rec["sku"] == items[item_id].get("code") else "offer")
        entry = out[item_id]
        out[item_id] = {
            "image": rendition(image),
            "sku": entry["sku"],
            "match": match,
            "shows": "product" if shared else fix.get("shows", "item"),
            **({"options": entry["options"]} if "options" in entry else {}),
            **({"why": fix["why"]} if fix else {}),
        }
    return out


# --- Asking politely -------------------------------------------------------------------------


def check_url(url: str) -> None:
    """Refuses any URL but https on the shop's own host, on its usual port, with no user in it."""
    try:
        u = urllib.parse.urlsplit(url)
        port = u.port
    except ValueError as e:
        raise Refused(f"not a URL: {e}") from None
    if u.scheme != "https" or u.netloc.lower() not in (HOST, f"{HOST}:443") or port not in (None, 443):
        raise Refused(f"not an https URL on {HOST}")


class Robots:
    """A robots.txt as RFC 9309 reads it: the groups naming this agent (else everyone's) joined,
    the longest matching rule deciding, Allow on a tie, `*` and `$` in paths. The standard
    library's parser takes the first rule that matches, keeps one group for everyone and reads `*`
    and `$` as themselves, and the shop's file repeats its group and uses `*`."""

    def __init__(self, text: str, agent: str) -> None:
        groups: list[tuple[set[str], list[tuple[bool, str]], list[float]]] = []
        naming = False
        for line in text.splitlines():
            field, sep, value = line.partition("#")[0].partition(":")
            field, value = field.strip().lower(), value.strip()
            if not sep:
                continue
            if field == "user-agent":
                if not naming:
                    groups.append((set(), [], []))
                groups[-1][0].add(value.lower())
                naming = True
                continue
            if field not in ("allow", "disallow", "crawl-delay"):
                continue  # Sitemap and the like belong to no group
            naming = False
            if not groups:
                continue
            if field == "crawl-delay":
                if re.fullmatch(r"\d+(\.\d+)?", value):
                    groups[-1][2].append(float(value))
            elif value:
                groups[-1][1].append((field == "allow", value))
        mine = [g for g in groups if agent.lower() in g[0]] or [g for g in groups if "*" in g[0]]
        self.rules = [rule for g in mine for rule in g[1]]
        self.delay = max((d for g in mine for d in g[2]), default=0.0)

    @staticmethod
    def _matches(pattern: str, path: str) -> bool:
        end = pattern.endswith("$")
        parts = (pattern[:-1] if end else pattern).split("*")
        return re.match(".*".join(map(re.escape, parts)) + ("$" if end else ""), path) is not None

    def allowed(self, url: str) -> bool:
        u = urllib.parse.urlsplit(url)
        path = (u.path or "/") + (f"?{u.query}" if u.query else "")
        hits = [(len(p), allow) for allow, p in self.rules if self._matches(p, path)]
        return max(hits)[1] if hits else True


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """Redirects are answers here: `Polite` checks where each leads before asking for it."""

    def redirect_request(self, *args, **kwargs):  # noqa: ANN002, ANN003, ANN201
        return None


Answer = tuple[int, dict[str, str], bytes]
Opener = Callable[[str, int], Answer]


def open_url(url: str, limit: int) -> Answer:
    """One GET: its status, headers (lower case) and body, at most `limit` bytes of it."""
    opener = urllib.request.build_opener(_NoRedirect)
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": f"{TYPE}, */*;q=0.1"})
    try:
        r = opener.open(req, timeout=60)
    except urllib.error.HTTPError as e:
        r = e
    with r:
        headers = {k.lower(): v for k, v in r.headers.items()}
        length = headers.get("content-length", "")
        if length.isdigit() and int(length) > limit:
            raise Refused(f"larger than {limit} bytes")
        body = r.read(limit + 1)
        if len(body) > limit:
            raise Refused(f"larger than {limit} bytes")
        if length.isdigit() and len(body) != int(length):
            raise Refused("cut short on the way")
        return r.status, headers, body


class Polite:
    """Asks for one URL at a time, PAUSE_S or robots.txt's delay apart, redirects included."""

    def __init__(self, opener: Opener, clock: Callable[[], float], sleep: Callable[[float], None]) -> None:
        self.opener, self.clock, self.sleep = opener, clock, sleep
        self.last: float | None = None
        self.robots: Robots | None = None

    def _ask(self, url: str) -> Answer:
        pause = max(PAUSE_S, self.robots.delay if self.robots else 0.0)
        if self.last is not None:
            wait = self.last + pause - self.clock()
            if wait > 0:
                self.sleep(wait)
        try:
            return self.opener(url, MAX_BYTES)
        except (OSError, http.client.HTTPException) as e:
            raise Stopped(f"the network: {e}") from None
        finally:
            self.last = self.clock()

    def get(self, url: str) -> Answer:
        for _ in range(MAX_HOPS + 1):
            check_url(url)
            if self.robots and not self.robots.allowed(url):
                raise Refused("robots.txt disallows it")
            status, headers, body = self._ask(url)
            if "challenge" in headers.get("cf-mitigated", "").lower():
                raise Stopped(f"a challenge instead of {url}")
            if status in STOP_STATUS or status >= 500:
                raise Stopped(f"the shop answered {status} to {url}")
            if status not in (301, 302, 303, 307, 308):
                return status, headers, body
            url = urllib.parse.urljoin(url, headers.get("location", ""))
        raise Refused(f"more than {MAX_HOPS} redirects")

    def read_robots(self) -> None:
        """Reads the shop's robots.txt; none at all allows everything (RFC 9309 §2.3.1.3)."""
        try:
            status, _, body = self.get(f"https://{HOST}/robots.txt")
        except Refused as e:
            raise Stopped(f"robots.txt: {e}") from None
        if status == 200:
            self.robots = Robots(body.decode("utf-8", "replace"), USER_AGENT.partition("/")[0])
        elif status in (404, 410):
            self.robots = Robots("", "")
        else:
            raise Stopped(f"robots.txt: the shop answered {status}")


# --- What is taken as a photo ----------------------------------------------------------------


def webp_size(data: bytes) -> tuple[int, int]:
    """The size a WebP's header gives, refusing what is not one whole still WebP
    (https://developers.google.com/speed/webp/docs/riff_container)."""
    if len(data) < 30 or data[:4] != b"RIFF" or data[8:12] != b"WEBP":
        raise Refused("not a WebP image")
    if struct.unpack("<I", data[4:8])[0] + 8 != len(data):
        raise Refused("not a whole WebP image: its length is not the one it states")
    kind = data[12:16]
    if kind == b"VP8 " and data[23:26] == b"\x9d\x01\x2a":
        w, h = (v & 0x3FFF for v in struct.unpack("<HH", data[26:30]))
    elif kind == b"VP8L" and data[20] == 0x2F:
        bits = struct.unpack("<I", data[21:25])[0]
        w, h = (bits & 0x3FFF) + 1, (bits >> 14 & 0x3FFF) + 1
    elif kind == b"VP8X":
        if data[20] & 0x02:
            raise Refused("an animated WebP image")
        w, h = (int.from_bytes(data[k : k + 3], "little") + 1 for k in (24, 27))
    else:
        raise Refused("not a WebP image")
    if not (1 <= w <= MAX_SIDE and 1 <= h <= MAX_SIDE):
        raise Refused(f"{w} x {h} px is out of range")
    return w, h


#: What a WebP is drawn from: its header, its colour profile, its transparency and its picture.
DRAWN = (b"VP8X", b"ICCP", b"ALPH", b"VP8 ", b"VP8L")
#: The header's flags that say it has Exif and XMP metadata.
HAS_METADATA = 0x08 | 0x04


def without_metadata(data: bytes) -> tuple[bytes, list[str]]:
    """The same picture with nothing besides it, and the names of what was left out (Exif, XMP,
    and any chunk the format does not define): they can name an author, a device or a place. The
    chunks it is drawn from are copied byte for byte, the colour profile with them, since its
    colours depend on it; only the header's flags for what is gone are cleared. A file with
    nothing to leave out is returned as it is. `data` is a WebP `webp_size` accepts."""
    chunks: list[bytes] = []
    removed: set[str] = set()
    at = 12
    while at < len(data):
        if at + 8 > len(data):
            raise Refused("not a whole WebP image: a part of it is cut short")
        tag, size = data[at : at + 4], struct.unpack("<I", data[at + 4 : at + 8])[0]
        end = at + 8 + size + (size & 1)
        if end > len(data):
            raise Refused("not a whole WebP image: a part of it is cut short")
        if tag in DRAWN:
            chunks.append(data[at:end])
        else:
            removed.add("".join(c for c in tag.decode("latin1") if c.isascii() and c.isalnum()) or "unnamed")
        at = end
    if not removed:
        return data, []
    if chunks[0][:4] == b"VP8X":
        head = bytearray(chunks[0])
        head[8] &= ~HAS_METADATA & 0xFF
        chunks[0] = bytes(head)
    body = b"WEBP" + b"".join(chunks)
    return b"RIFF" + struct.pack("<I", len(body)) + body, sorted(removed)


Decoder = Callable[[bytes], tuple[int, int]]


def find_decoder() -> Decoder | None:
    """A program that decodes a WebP: libwebp's `dwebp`, else macOS's `sips`. (PyMuPDF, the
    importer's one dependency, reads no WebP.) Each refuses a damaged file."""
    dwebp = shutil.which("dwebp")
    sips = "/usr/bin/sips" if os.path.exists("/usr/bin/sips") else None
    if not dwebp and not sips:
        return None

    def decode(data: bytes) -> tuple[int, int]:
        with tempfile.TemporaryDirectory() as tmp:
            src, out = os.path.join(tmp, "in.webp"), os.path.join(tmp, "out.png")
            with open(src, "wb") as f:
                f.write(data)
            argv = [dwebp, "-quiet", src, "-o", out] if dwebp else [sips, "-s", "format", "png", src, "--out", out]
            try:
                done = subprocess.run(argv, capture_output=True, timeout=DECODE_S, check=False)
            except subprocess.TimeoutExpired:
                raise Refused("takes too long to decode") from None
            if done.returncode != 0 or not os.path.exists(out):
                raise Refused("does not decode")
            with open(out, "rb") as f:
                head = f.read(24)
        if head[:8] != b"\x89PNG\r\n\x1a\n" or len(head) < 24:
            raise Refused("does not decode")
        return struct.unpack(">II", head[16:24])

    return decode


def verify(data: bytes, content_type: str, decode: Decoder) -> tuple[int, int]:
    """A photo's size, once its type, its header and a decoder agree."""
    media = content_type.partition(";")[0].strip().lower()
    if media != TYPE:
        raise Refused(f"its type is {media or 'not stated'}, not {TYPE}")
    size = webp_size(data)
    if tuple(decode(data)) != size:
        raise Refused("does not decode to the size its header gives")
    return size


# --- Fetching --------------------------------------------------------------------------------


def _write(path: str, data: bytes) -> None:
    """Writes a file whole or not at all, so an interrupted run leaves nothing half written."""
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path), prefix=".new-")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        os.chmod(tmp, 0o644)  # mkstemp's is the owner's alone
        os.replace(tmp, path)
    except BaseException:
        os.unlink(tmp)
        raise


def _kept(files: str, entry: object) -> bool:
    """Whether a manifest's entry names its own file (by its hash alone) and the file is whole."""
    if not isinstance(entry, dict):
        return False
    sha = entry.get("sha256")
    if not isinstance(sha, str) or not re.fullmatch(r"[0-9a-f]{64}", sha) or entry.get("file") != f"{sha}.webp":
        return False
    try:
        with open(os.path.join(files, f"{sha}.webp"), "rb") as f:
            return hashlib.sha256(f.read(MAX_BYTES + 1)).hexdigest() == sha
    except OSError:
        return False


def _old(path: str) -> dict:
    try:
        with open(path, encoding="utf-8") as f:
            m = json.load(f)
    except (OSError, ValueError):
        return {}
    images = m.get("images") if isinstance(m, dict) and m.get("schema") == SCHEMA else None
    return images if isinstance(images, dict) else {}


def download(
    folder: str,
    items: dict[str, dict],
    read: str,
    *,
    decode: Decoder,
    opener: Opener = open_url,
    clock: Callable[[], float] = time.monotonic,
    sleep: Callable[[float], None] = time.sleep,
    today: str | None = None,
    say: Callable[[str], object] = print,
) -> int:
    """Fetches the photos a plan names into `folder`, keeping those it has; 0 when none is left."""
    files = os.path.join(folder, "files")
    os.makedirs(files, exist_ok=True)
    # Wherever the folder is put, git ignores what is in it.
    _write(os.path.join(folder, ".gitignore"), b"*\n")
    path = os.path.join(folder, "manifest.json")
    urls = list(dict.fromkeys(e["image"] for e in items.values() if "image" in e))
    old = _old(path)
    images = {u: old[u] for u in urls if _kept(files, old.get(u))}
    # A changed plan leaves photos no item uses. Only a whole file this command recorded goes.
    used = {e["file"] for e in images.values()}
    unused = sorted({e["file"] for e in old.values() if _kept(files, e)} - used)
    for name in unused:
        os.remove(os.path.join(files, name))
    if unused:
        say(f"removed {len(unused)} photos no item uses any more")
    errors: dict[str, dict] = {}
    day = today or datetime.datetime.now(datetime.UTC).date().isoformat()

    def save() -> None:
        manifest = {
            "schema": SCHEMA,
            "catalog": CATALOG,
            "snapshot": read,
            "items": items,
            "images": {u: images[u] for u in urls if u in images},
            "errors": errors,
        }
        _write(path, (json.dumps(manifest, indent=1, ensure_ascii=False) + "\n").encode())

    missing = [u for u in urls if u not in images]
    say(f"{len(urls)} photos, {len(images)} already here, {len(missing)} to fetch")
    stopped: str | None = None
    web = Polite(opener, clock, sleep)
    try:
        if missing:
            web.read_robots()
        for n, url in enumerate(missing, 1):
            try:
                status, headers, body = web.get(url)
                if status in (404, 410):
                    raise Refused(f"the shop answered {status}")
                kind = headers.get("content-type", "").lower()
                if kind.startswith("text/html") or body.lstrip()[:1] == b"<" and not kind.startswith("image/"):
                    raise Stopped(f"a page instead of the photo {url}")
                if status != 200:
                    raise Refused(f"the shop answered {status}")
                w, h = verify(body, kind, decode)
            except Refused as e:
                errors[url] = {"why": str(e), "tried": day}
                say(f"[{n}/{len(missing)}] {url}: {e}")
            else:
                sha = hashlib.sha256(body).hexdigest()
                _write(os.path.join(files, f"{sha}.webp"), body)
                images[url] = {"file": f"{sha}.webp", "sha256": sha, "bytes": len(body), "type": TYPE,
                               "width": w, "height": h, "fetched": day}
                say(f"[{n}/{len(missing)}] {url}: {w} x {h} px, {len(body)} B")
            save()
    except Stopped as e:
        stopped = str(e)
    finally:
        save()
    total = sum(x["bytes"] for x in images.values())
    say(f"{len(images)} of {len(urls)} photos, {total} bytes, {len(errors)} errors, in {folder}")
    if stopped is not None:
        say(f"stopped: {stopped}. Nothing more was asked for; run it again later to go on.")
    return 0 if len(images) == len(urls) else 1


def build(
    folder: str,
    out: str,
    items: dict[str, dict],
    read: str,
    *,
    max_file: int = MAX_FILE,
    max_total: int = MAX_TOTAL,
    say: Callable[[str], object] = print,
) -> int:
    """Makes the catalog's copy of a plan's photos in `out` from the downloads in `folder`, with no
    requests; 0 when it is made, and 1, with nothing written, when anything is wrong."""
    old = _old(os.path.join(folder, "manifest.json"))
    files: dict[str, bytes] = {}
    images: dict[str, dict] = {}
    users: dict[str, list[str]] = {}
    wrong: list[str] = []
    for item_id, e in items.items():
        url = e.get("image")
        if url is None:
            continue
        if url not in images:
            got = old.get(url)
            if not _kept(os.path.join(folder, "files"), got):
                wrong.append(f"{item_id}: its photo is not downloaded, or is damaged: {url}")
                continue
            with open(os.path.join(folder, "files", got["file"]), "rb") as f:
                raw = f.read()
            try:
                clean, removed = without_metadata(raw)
                if webp_size(raw) != webp_size(clean):
                    raise Refused("its size changed")
            except Refused as why:
                wrong.append(f"{item_id}: {url}: {why}")
                continue
            if len(clean) > max_file:
                wrong.append(f"{item_id}: {url}: {len(clean)} bytes, over {max_file}")
            sha = hashlib.sha256(clean).hexdigest()
            w, h = webp_size(clean)
            files[f"{sha}.webp"] = clean
            images[url] = {
                "file": f"{sha}.webp", "sha256": sha, "bytes": len(clean), "type": TYPE,
                "width": w, "height": h, "fetched": got["fetched"],
                **({"removed": removed, "downloaded": {"sha256": got["sha256"], "bytes": len(raw)}}
                   if removed else {}),
            }
        users.setdefault(images[url]["file"], []).append(item_id)
    for ids in users.values():
        alone = [i for i in ids if items[i]["shows"] == "item"]
        if len(ids) > 1 and alone:
            wrong.append(f"{', '.join(ids)} have the same photo, so it does not show {alone[0]} alone: "
                         "add its image ids to tables.PICTURE_COPIES")
    total = sum(len(b) for b in files.values())
    if total > max_total:
        wrong.append(f"{total} bytes in all, over {max_total}")
    if wrong:
        say("cannot build the catalog's photos:\n" + "\n".join(f"  {w}" for w in wrong))
        return 1

    to = os.path.join(out, "files")
    os.makedirs(to, exist_ok=True)
    for name in sorted(os.listdir(to)):
        if re.fullmatch(r"[0-9a-f]{64}\.webp", name) and name not in files:
            os.remove(os.path.join(to, name))
    for name, data in files.items():
        _write(os.path.join(to, name), data)
    manifest = {"schema": SCHEMA, "catalog": CATALOG, "snapshot": read, "items": items, "images": images}
    _write(os.path.join(out, "manifest.json"),
           (json.dumps(manifest, indent=1, ensure_ascii=False) + "\n").encode())
    cleaned = sum("removed" in e for e in images.values())
    say(f"{len(files)} photos for {sum(map(len, users.values()))} items, {total} bytes, the largest "
        f"{max(map(len, files.values()), default=0)}; metadata left out of {cleaned}, in {out}")
    return 0


def load_catalog(catalog: str) -> tuple[dict, dict]:
    """The built catalog's items and offers, which the photos are for."""
    out = []
    for name, key in (("catalog.json", "items"), ("offers.json", "offers")):
        with open(os.path.join(catalog, name), encoding="utf-8") as f:
            out.append(json.load(f)[key])
    return out[0], out[1]
