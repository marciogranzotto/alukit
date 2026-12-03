"""G57, why a connector has no pose, what it is drawn from and what is billed, worked by hand.

This script is the hand calculation of G57's connector records, written independently of AluKit: it
imports nothing from it. Each case says how its joint stands. From that and from the items' data
below, the script works out every reason that applies to each connector, and takes the first in the
plan's order. A case about the order has to have two. It also counts what each butt brings, and
checks that every connector with a body has as many records as are billed.

Run: python3 -I tests/fixtures/golden-gen/G57/by_hand.py (exit 1 on any mismatch).

The rules (docs/notes/butt-connectors-3d-plan.md, section 2, as its build changed it):

- The first reason that applies is the record's: `no-rule`, `unresolved`, `body`, `end-face`,
  `fit`, `lifted` (a corner only), `angled`, and then the kind's own: a corner's `turned`, `clash`
  or `no-side`, and a pin's `counted`, then `no-seat`.
- A corner bracket has exactly two mounts, one facing -z and one facing -x, every hole of each on
  its own plane, and a box with room in it. A pin has a head: a head's diameter, whatever else it
  lacks. An item that is both is neither. A corner bracket in a fastener set is given no side.
- Both of a corner bracket's legs are fixed in grooves, so it must fit the systems of both its bars,
  even where something else holds the through bar and the joint has no error. Any other connector
  goes by the joint's own `fit` error.
- What it is drawn from: `partial` for a pin whose head's diameter and height and whose neck's
  diameter are known; `parametric` for an angle's shape that can be made, or `estimated` when one
  of its lengths is an estimate; otherwise its `box`; `none` when it has none. This says nothing
  about its pose, so a connector may have either without the other.
- A joint recipe has no body, so it has no record. What its fastener sets hold has one each: one per
  hole, times the entry's quantity. A connector's fasteners come once per hole.
- With no more places than brackets, none of them meeting, each place is settled ("fit"). With more,
  the first are assumed ("sides"), and every place is a choice. A choice says `several` when its
  side has another place. Two joints whose only places meet clash, and neither is drawn.
"""

import json
import math
import os

TOL, LIP, R = 0.01, 3.79, 4.5
LEG, HOLE = 38, 25  # B38's legs, and its one hole along each

BOX = ((0, -14, 0), (38, 14, 38))
# A mount: the way it faces, and its holes. Every mount's plane passes through the origin.
CORNER = {"box": BOX, "mounts": [((0, 0, -1), [(25, 0, 0)]), ((-1, 0, 0), [(0, 0, 25)])]}
# An angle's lengths: each thickness, or an estimate's value, low and high.
ITEMS = {
    "B38": CORNER,
    "B38-BARE": {},
    "B38-SET": {**CORNER, "set": {"SCR-M8x16": 1, "TNUT-M8": 1}},  # one of each at every hole
    "B38-SHAPE": {**CORNER, "angle": [(6,), (6,)]},
    "B38-EST": {**CORNER, "angle": [(6,), (5.8, 5.5, 6.1)]},
    "B38-BAD": {**CORNER, "angle": [(50,), (6,)]},
    "B38-HEAD": {**CORNER, "dims": ["dw_mm"]},
    "B38-STRAY": {
        "box": BOX,
        "mounts": [((0, 0, -1), [(25, 0, 0), (10, 0, 2)]), ((-1, 0, 0), [(0, 0, 25)])],
    },
    "B38-SCREW": CORNER,  # its set is one SCR-M16x60, at its first mount's hole only
    "PLATE": {"box": ((-20, -20, 0), (60, 20, 4)), "mounts": [((0, 0, -1), [(0, 0, 0), (40, 0, 0)])]},
    "QC40": {"dims": ["dk_mm", "k_mm", "d_mm"]},
    "QC40-FAR-NOK": {"dims": ["dk_mm", "d_mm"]},
}
SYSTEMS = {"Q40": "s40q", "O40": "s40o", "Q80": "s40q"}
FITS = "s40q"  # what every one of these items fits
ORDER = [
    "no-rule", "unresolved", "body", "end-face", "fit", "lifted", "angled",
    "turned", "clash", "no-side", "counted", "no-seat",
]


def ref(item):
    return f"test-bc:{item}"


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def dot(a, b):
    return sum(p * q for p, q in zip(a, b))


# ---------------------------------------------------------------------------------------------
# Items


def head_of(item):
    return next((d for d in ("dk_mm", "dw_mm") if d in ITEMS[item].get("dims", [])), None)


def two_mounts(item):
    """Whether it has a corner's two mounts, each with a hole on its plane."""
    mounts = ITEMS[item].get("mounts", [])
    if sorted(n for n, _ in mounts) != [(-1, 0, 0), (0, 0, -1)]:
        return False
    return all(any(dot(n, h) == 0 for h in holes) for n, holes in mounts)


def kind(item):
    """corner, pin, or why it is neither."""
    it, head = ITEMS[item], head_of(item)
    # In words, with no field's name: a head is dk_mm or dw_mm, a box is bbox_mm.
    if head and two_mounts(item):
        return f"{ref(item)} has a pin's head diameter and a corner's two mounts, and it can't be both"
    if head:
        return "pin"
    mounts = it.get("mounts", [])
    if len(mounts) != 2:
        s = "" if len(mounts) == 1 else "s"
        lacks = f"it has {len(mounts) or 'no'} mount{s}"
    else:
        assert two_mounts(item)
        if "box" not in it:
            lacks = "it has no box"
        else:
            off = [i for i, (n, holes) in enumerate(mounts) if any(dot(n, h) != 0 for h in holes)]
            if not off:
                return "corner"
            lacks = f"a hole of its {('first', 'second')[off[0]]} mount is off its plane"
    return (f"{ref(item)} has no rule to place it: a corner bracket has two mounts, facing (0, 0, -1) "
            f"and (-1, 0, 0), each with its holes on its own plane, and a box, but {lacks}; "
            "a pin has a head diameter")


def level(item):
    it = ITEMS[item]
    if head_of(item) and {"k_mm", "d_mm"} <= set(it["dims"]):
        return "partial"
    if "angle" in it:
        # Each leg is LEG long, and runs along the outside of the other: that leg's thickness has to
        # be less than LEG, whichever value in its range is the true one.
        if all(t < LEG for lengths in it["angle"] for t in lengths):
            return "estimated" if any(len(lengths) > 1 for lengths in it["angle"]) else "parametric"
    return "box" if "box" in it else "none"


# ---------------------------------------------------------------------------------------------
# Reasons: each gives its name, its words and what it names, or None when it doesn't apply.


def no_rule(item, in_set=False):
    k = kind(item)
    if k not in ("corner", "pin"):
        return ("no-rule", k, [])
    if k == "corner" and in_set:
        return ("no-rule", f"{ref(item)} is a corner bracket in a fastener set, and only a butt's own connector is given a side", [])
    return None


def unresolved(post_x, post_y, body):
    """A vertical post's centre line, and what it has to cross: ((x0, x1), (y0, y1))."""
    (x0, x1), (y0, y1) = body
    if x0 + TOL < post_x < x1 - TOL and y0 + TOL < post_y < y1 - TOL:
        return None
    return ("unresolved", "b2.a has no face to bear on, and Problems says why", ["b2"])


def through_body(item):
    return ("body", f"the joint is through {ref(item)}, a body, which has no grooves", [])


def through_end(end):
    return ("end-face", f"the joint is through {end}, a bar's end, which has no grooves", [end[:-2]])


def corner_fit(item, bars):
    """`bars`: the through bar's and the butting bar's section, by id, in that order."""
    wrong = {b: s for b, s in bars.items() if SYSTEMS[s] != FITS}
    if not wrong:
        return None
    words = " and ".join(f"{b} is a {ref(SYSTEMS[s])}" for b, s in wrong.items())
    return ("fit", f"{ref(item)} fits {ref(FITS)}, and each leg is fixed in its own bar's grooves: {words}", sorted(wrong))


def other_fit(item, bars, in_set=None):
    if all(SYSTEMS[s] == FITS for s in bars.values()):
        return None
    what = f"{in_set}'s connector" if in_set else ref(item)
    return ("fit", f"{what} does not fit the bars it joins, and Problems says why", [in_set] if in_set else [])


def lifted(stack=None):
    what = stack or "a spacer"
    return ("lifted", f"{what} lies between b1 and b2.a, and nothing says which of them the bracket bears on",
            sorted(["b1", "b2", *([stack] if stack else [])]))


def angled(a, b):
    """The rail's top faces +Z, along its own +y."""
    along = [q - p for p, q in zip(a, b)]
    off = math.degrees(math.acos(along[2] / math.hypot(*along)))
    return ("angled", f"b2 is {off:.2f}° off square to b1's face +y", ["b1", "b2"]) if off > 0.001 else None


def turned(a, b, roll=0):
    """
    A bar in the X-Z plane has two sides facing +Y and -Y, and two across them, all turned about its
    axis by its roll. The nearest of them to the rail's own line, X, either way along it.
    """
    along = [q - p for p, q in zip(a, b)]
    t = tuple(v / math.hypot(*along) for v in along)
    y, across = (0, 1, 0), cross((0, 1, 0), t)
    c, n = math.cos(math.radians(roll)), math.sin(math.radians(roll))
    facing = [[c * p + n * q for p, q in zip(y, across)], [c * q - n * p for p, q in zip(y, across)]]
    near = min(math.degrees(math.acos(min(1, abs(f[0])))) for f in facing)
    return ("turned", f"no side of b2 faces along b1: the nearest is {near:.2f}° off", ["b1", "b2"]) if near > 0.001 else None


def counted(n, item, end="b2.a"):
    """Pins at one place."""
    return ("counted", f"{n} x {ref(item)} stand in one place at {end}, where one fits", ["b2"]) if n > 1 else None


def no_seat(item, at=None):
    where = f" ({at[0]:.2f}, {at[1]:.2f})" if at and at != (0, 0) else ""
    return ("no-seat", f"derive seats no head for {ref(item)} at b2.a{where}, and Problems says why", ["b2"])


def first(*reasons, order=False):
    """The first reason that applies. `order` says the case is about two that do."""
    apply = [r for r in reasons if r]
    assert len(apply) >= (2 if order else 1), apply
    return min(apply, key=lambda r: ORDER.index(r[0]))


# ---------------------------------------------------------------------------------------------
# Records


def record(item, conn="c1", end="b2.a", at=None):
    return {
        "connection": conn, "item": ref(item), "end": end,
        **({"at_mm": list(at)} if at else {}), "fidelity": level(item),
    }


def unplaced(item, reason, n=1, **more):
    name, text, refs = reason
    return [{**record(item, **more), "status": "unplaced", "reason": name, "text": text,
             **({"refs": refs} if refs else {})} for _ in range(n)]


def pose(origin, x, z):
    y = cross(z, x)
    assert dot(x, cross(y, z)) == 1  # a rotation
    return {"origin": list(origin), "x": list(x), "y": list(y), "z": list(z)}


def sides(x, up=1, half=20, grooves=(0,), rail=600):
    """
    Beside a post at x on the rail's top (up = 1) or underside (-1): every place, with its pose, by
    side and distance across, and what is wrong on a side with none. Each bar is `half` from its
    centre to its faces. A hole R in radius has to be wholly on the rail. The posts are long enough.
    """
    places, fails = {}, {}
    for side, s in (("+x", 1), ("-x", -1)):
        heel = x + s * half
        if not (R <= heel + s * HOLE <= rail - R):
            fails[side] = "a hole is past b1's end"
            continue
        for across in grooves:
            places[side, across] = pose((heel, across, up * half), (s, 0, 0), (0, 0, up))
    return places, fails


def stands(item, key, where, status, by, **more):
    side, across = key
    return {**record(item, **more), "pose": where, "side": {"face": side, "across_mm": across},
            "status": status, "by" if status == "placed" else "why": by}


def settled(item, x=20, up=1, **more):
    """The one place beside a post that is flush with the rail's end."""
    places, _ = sides(x, up)
    assert len(places) == 1
    ((key, where),) = places.items()
    return stands(item, key, where, "placed", "fit", **more)


def seated(item, over, x, neck, half=20, **more):
    """A pin on the rail's top: under its lips, or with a neck through the whole rail."""
    assert math.isclose(neck, LIP) or neck == 2 * half
    where = pose((*over, round(half - neck, 2)), x, (0, 0, 1))
    return {**record(item, **more), "pose": where, "neck_mm": neck, "status": "placed", "by": "seat"}


def case(records, bought, errors=(), recipes=None, lines=None):
    """A whole case. Ids run through each connection's records. Every record is billed."""
    n = {}
    out = []
    for r in records:
        n[r["connection"]] = n.get(r["connection"], 0) + 1
        out.append({"id": f"{r['connection']}.k{n[r['connection']]}", **r})
    bodies = {i: sum(r["item"] == ref(i) for r in out) for i in ITEMS}
    assert {i: k for i, k in bodies.items() if k} == {i: bought[i] for i in bought if i in ITEMS}, (bodies, bought)
    return {
        "connectors": out,
        "hardware": {ref(i): k for i, k in bought.items()},
        **({"recipes": {ref(i): k for i, k in recipes.items()}} if recipes else {}),
        **({"bom_lines": [{"item": ref(i), "qty": q} for i, q in lines]} if lines else {}),
        "errors": list(errors),
    }


# ---------------------------------------------------------------------------------------------
# Cases. A post's a end is at z = 0 and its b end at z = 520, at x = 20, unless the case says so.

RAIL = ((0, 600), (-20, 20))
POST = ((20, 0, 0), (20, 0, 520))
BRACE = ((20, 0, 0), (520, 0, 500))
MISS = {"code": "butt-miss", "entity": "c1", "refs": ["b2.a"]}
QQ = {"b1": "Q40", "b2": "Q40"}


def cube(x):
    """CUBE, 40 each way about (x, 0, 0), across X and Y."""
    return ((x - 20, x + 20), (-20, 20))


def misfit(*bars):
    return {"code": "fit", "entity": "c1", "refs": list(bars)}


def own(item, *reasons, n=1, errors=(), order=False, more=None, lines=None):
    """A case where the butt's own connector has no pose."""
    records = unplaced(item, first(*reasons, order=order), n)
    return case(records, {item: n, **(more or {})}, errors, lines=lines)


def simple(item):
    """B38's own place, for a bracket that is B38 but for its data, with none of its fasteners."""
    return case([settled(item)], {item: 1, "SCR-M8x16": 0, "TNUT-M8": 0},
                lines=[("Q40", 2), (item, 1)])


def with_set():
    holes = sum(len(h) for _, h in ITEMS["B38-SET"]["mounts"])
    each = {i: holes * k for i, k in ITEMS["B38-SET"]["set"].items()}
    assert each == {"SCR-M8x16": 2, "TNUT-M8": 2}
    return case([settled("B38-SET")], {"B38-SET": 1, **each},
                lines=[("Q40", 2), ("B38-SET", 1), *each.items()])


def mixed(rail):
    """
    R-MIXED: at (0, 0), 2 QC40 and 3 screws; at (-10, 0) and at (10, 0), 2 PLATE and 1 B38. Records
    go by mount, entry and hole.
    """
    bars = {"b1": rail, "b2": "Q40"}
    wrong = [b for b, s in bars.items() if SYSTEMS[s] != FITS]
    pins = first(other_fit("QC40", bars, "c1"), counted(2, "QC40"), order=bool(wrong))
    holes = [(-10, 0), (10, 0)]

    def bare(item, n):
        why = first(no_rule(item, True), other_fit(item, bars, "c1"), order=bool(wrong))
        return [r for at in holes for r in unplaced(item, why, n, at=at)]

    return case(
        [*unplaced("QC40", pins, 2, at=(0, 0)), *bare("PLATE", 2), *bare("B38", 1)],
        {"QC40": 2, "PLATE": 2 * len(holes), "B38": len(holes), "SCR-M8x16": 3},
        [misfit(*wrong)] if wrong else [],
        {"R-MIXED": 1},
        [*([("O40", 1), ("Q40", 1)] if rail == "O40" else [("Q40", 2)]),
         ("B38", 2), ("PLATE", 4), ("QC40", 2), ("SCR-M8x16", 3)],
    )


def recipe_pins():
    """
    R-QC2's holes are at (-20, -20) and (20, 20) in a post of 80 at x = 40, over two cores, and so on
    the grooves of the rail's top, 20 either side of its middle. A cross hole goes in through the
    nearest face, the first of +y, -y, +x and -x when some are as near.
    """
    out = []
    for cx, cy in ((-20, -20), (20, 20)):
        near = [(40 - cy, (0, 1, 0)), (40 + cy, (0, -1, 0)), (40 - cx, (1, 0, 0)), (40 + cx, (-1, 0, 0))]
        x = min(near, key=lambda f: f[0])[1]  # min takes the first of equals
        out.append(seated("QC40", (40 + cx, cy), x, LIP, half=40, at=(cx, cy)))
    return case(out, {"QC40": 2}, recipes={"R-QC2": 1})


def tilted():
    """Its one mount faces -x, so its holes, at y = -20 and 20, are no places in the joint."""
    at = [(0, -20), (0, 20)]
    return case([r for p in at for r in unplaced("QC40", first(no_seat("QC40", p)), at=p)], {"QC40": 2},
                [{"code": "connection", "entity": "c1"}], {"R-QC2-TILTED": 1})


def held(rail):
    """A post above, whose connector has no body but passes a fastener, and one below that it holds."""
    below = {"b1": rail, "b3": "Q40"}
    wrong = corner_fit("B38", below)
    more = {"conn": "c2", "end": "b3.b"}
    r = unplaced("B38", wrong, **more) if wrong else [settled("B38", up=-1, **more)]
    # Its through bar is held, so the joint has no error, whatever the bar's system is.
    return case(r, {"B38": 1}, recipes={"R-HOLD": 1})


def held_pair():
    """B38-SCREW's own screw comes up through the rail, and holds the rail for the post below."""
    top, bottom = settled("B38-SCREW"), settled("B38", up=-1, conn="c2", end="b3.b")
    assert top["pose"]["z"] != bottom["pose"]["z"]
    return case([top, bottom], {"B38-SCREW": 1, "SCR-M16x60": 1, "B38": 1},
                lines=[("Q40", 3), ("B38", 1), ("B38-SCREW", 1), ("SCR-M16x60", 1)])


def two_for_one():
    places, fails = sides(20)
    assert list(places) == [("+x", 0)] and list(fails) == ["-x"]
    text = f"+x: its own bracket is there; -x: {fails['-x']}"
    return case([settled("B38"), *unplaced("B38", first(("no-side", text, ["b1"])))], {"B38": 2})


def clash():
    """A rail 140 long, and a post flush with each end."""
    rail = 140
    left, right = sides(20, rail=rail), sides(120, rail=rail)
    assert list(left[0]) == [("+x", 0)] and list(right[0]) == [("-x", 0)]
    # The legs on the rail: each starts at its heel and runs LEG toward the other.
    a, b = (40, 40 + LEG), (100 - LEG, 100)
    assert left[0]["+x", 0]["origin"][0] == a[0] and right[0]["-x", 0]["origin"][0] == b[1]
    assert min(a[1], b[1]) - max(a[0], b[0]) > TOL  # they meet
    assert a[1] < 100 and b[0] > 40  # neither is under the other post
    text = (f"+x: one would meet c2's at b3.a; -x: {left[1]['-x']}",
            f"+x: {right[1]['+x']}; -x: one would meet c1's at b2.a")
    return case(
        [*unplaced("B38", first(("clash", text[0], ["b1", "b3", "c2"]))),
         *unplaced("B38", first(("clash", text[1], ["b1", "b2", "c1"])), conn="c2", end="b3.a")],
        {"B38": 2},
    )


def wide_choice():
    """A post of 80 at x = 300, with a groove 20 either side of its middle: two places a side."""
    places, fails = sides(300, half=40, grooves=(-20, 20))
    keys = list(places)
    assert len(keys) == 4 and not fails
    choices = [{"face": s, "across_mm": a, **({"several": True} if sum(k[0] == s for k in keys) > 1 else {})}
               for s, a in keys]
    return case([{**stands("B38", keys[0], places[keys[0]], "assumed", "sides"), "choices": choices}], {"B38": 1})


CASES = {
    "base": simple("B38"),
    # Every reason.
    "no rule: no mounts": own("B38-BARE", no_rule("B38-BARE"), more={"SCR-M8x16": 0, "TNUT-M8": 0},
                              lines=[("Q40", 2), ("B38-BARE", 1)]),
    "no rule: one mount": own("PLATE", no_rule("PLATE")),
    "no rule: a hole off its mount's plane": own("B38-STRAY", no_rule("B38-STRAY")),
    "no rule: a corner with part of a pin's head": own("B38-HEAD", no_rule("B38-HEAD")),
    "unresolved: the post misses the rail": own("B38", unresolved(20, 50, RAIL), errors=[MISS]),
    "body: a cube": own("B38", unresolved(20, 0, cube(20)), through_body("CUBE")),
    "end-face: on a bar's end": own("B38", through_end("b1.b")),
    "fit: the post is of another system": own(
        "B38", corner_fit("B38", {"b1": "Q40", "b2": "O40"}), errors=[misfit("b2")]),
    "fit: another butt's fastener holds a rail of another system": held("O40"),
    "the same, with a rail of its system": held("Q40"),
    "fit: a pin in a rail of another system": own(
        "QC40", other_fit("QC40", {"b1": "O40", "b2": "Q40"}), errors=[misfit("b1")]),
    "lifted: a spacer": own("B38", corner_fit("B38", QQ), lifted(), angled(*POST)),
    "lifted: a stack": own("B38-SCREW", corner_fit("B38-SCREW", QQ), lifted("b3"), angled(*POST),
                           more={"SCR-M16x60": 1}),
    # None of its sides faces along the rail either.
    "angled, before turned: a 45 degree brace": own(
        "B38", corner_fit("B38", QQ), angled(*BRACE), turned(*BRACE), order=True),
    "turned: the post rolled 30 degrees": own("B38", angled(*POST), turned(*POST, 30)),
    "no-side: two brackets where one fits": two_for_one(),
    "clash: two posts whose only places meet": clash(),
    "no-seat: a recipe whose holes are no place in the joint": tilted(),
    # Two reasons: the first is given.
    "no-rule before unresolved": own("PLATE", no_rule("PLATE"), unresolved(20, 50, RAIL), errors=[MISS], order=True),
    "unresolved before body": own("B38", unresolved(20, 0, cube(300)), through_body("CUBE"), errors=[MISS], order=True),
    "body before fit": own("B38", through_body("CUBE"), corner_fit("B38", {"b2": "O40"}), errors=[misfit("b2")], order=True),
    "end-face before fit": own(
        "B38", through_end("b1.b"), corner_fit("B38", {"b1": "Q40", "b2": "O40"}), errors=[misfit("b2")], order=True),
    "fit before lifted": own(
        "B38", corner_fit("B38", {"b1": "Q40", "b2": "O40"}), lifted(), errors=[misfit("b2")], order=True),
    "lifted before angled": own("B38", lifted(), angled(*BRACE), order=True),
    "no-rule before fit, and fit before counted": mixed("O40"),
    # Heads counted by the butt's own qty are not seated, so there is no seat either.
    "counted before no-seat": own("QC40", counted(2, "QC40"), no_seat("QC40"), n=2,
                                  errors=[{"code": "connection", "entity": "c1"}], order=True),
    # What is listed and billed.
    "a recipe's two pins": recipe_pins(),
    "a recipe's set with two pins, plates and brackets": mixed("Q40"),
    "a held_by pair, each with its own pose": held_pair(),
    "the bracket with its fasteners": with_set(),
    # What each is drawn from.
    "parametric: a shape from its source": simple("B38-SHAPE"),
    "estimated: a shape with an estimate": simple("B38-EST"),
    "box: a shape that can't be made": simple("B38-BAD"),
    "partial: a pin": case([seated("QC40", (20, 0), (0, 1, 0), LIP)], {"QC40": 1}),
    # It has no cross hole, so its x is the post's own, and its neck is as long as the rail is deep.
    "none: a pin whose head's height is not given": case(
        [seated("QC40-FAR-NOK", (20, 0), (1, 0, 0), 40)], {"QC40-FAR-NOK": 1}),
    # What can be saved.
    "four places, two on each side": wide_choice(),
}


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    with open(os.path.join(here, "expected.json"), encoding="utf-8") as f:
        expected = json.load(f)
    by_name = {"base": expected["expect"], **{c["name"]: c["expect"] for c in expected["cases"]}}
    mismatches = [f"{n}: not worked by hand" for n in by_name if n not in CASES]
    for name, got in CASES.items():
        print(f"{name}: {got['hardware']}")
        for r in got["connectors"]:
            what = r.get("by") or r.get("why") or f"{r['reason']}: {r['text']}"
            where = f" at {r['pose']['origin']}" if "pose" in r else ""
            print(f"  {r['id']} {r['item']} {r['fidelity']} {r['status']} ({what}){where}")
        want = by_name.get(name, {})
        for k, v in got.items():
            if want.get(k) != v:
                mismatches.append(f"{name}: {k}: hand {v}, expected.json {want.get(k)}")
    if mismatches:
        print("\nMISMATCH")
        for m in mismatches:
            print("  " + m)
        raise SystemExit(1)
    print("\nexpected.json agrees with the hand calculation")


if __name__ == "__main__":
    main()
