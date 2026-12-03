"""G56, brackets of different joints that meet, worked by hand.

This script is the hand calculation of G56's connector records, written independently of AluKit: it
imports nothing from it. Every bar, bracket and box here lies along the world axes, so a body is
three intervals, and two go into each other when they share more than 0.01 along each of X, Y, Z.

It works out every place a bracket could take, which places meet and what each box reaches. It does
NOT run the rule. What becomes of each place is written out for each case below, with the reason in
words; the script checks that against the places, and makes the whole records from it.

Run: python3 -I tests/fixtures/golden-gen/G56/by_hand.py (exit 1 on any mismatch).

The rules (docs/notes/butt-connectors-3d-plan.md, section 2.4, as its build changed it):

- Two places meet when a pad of one (the first 0.1 of a leg over its face) goes into a pad of the
  other. A joint with no more places than brackets, none of which meet, is forced: they are settled
  ("fit"), or held ("clearance") where a box reaches a member. Only settled places remove others.
- Forced places of different joints that meet clash, and neither is drawn. So do chosen places that
  meet, in one joint or two, each with an error; each uses up one of its joint's brackets. It still
  keeps its place: no guess is drawn over it, whichever joint it is in.
- A set of linked joints is contradictory when something clashes, or when settling and holding all
  that is forced leaves a joint room for fewer brackets than it has alone. It keeps round 1 only.
- What is left is picked joint by joint, in id order: the first places in order, clear ones first,
  that leave room for the most brackets the joint can stand. A pick is assumed: "conflict" in a
  contradictory set where the joint had no other place to choose, "sides" otherwise.
- A joint's choices are the places that meet no other joint's chosen or settled place, drawn or
  conflicting: each can be saved as its joint's only choice. One whose side has another place says
  `several`, even when that other is not a choice: a saved side needs its across_mm wherever the
  bracket could stand in two places on the side. It names the members its own box reaches there.
- A bracket left over is `clash` when one of its joint's places clashed, or when it could have
  stood but for another joint's guess (a held or picked place) or conflicting choice. Otherwise it
  is `no-side`: there is no room for it while its own joint's choices stay as they are.
"""

import json
import os

TOL, PAD, R = 0.01, 0.1, 4.5
# Each bracket's leg, half its width, and its holes along a leg. Every hole is on its middle line.
BRACKETS = {"B100": (100, 19, (35, 90)), "B38": (38, 14, (25,)), "B50": (38, 25, (25,))}
# Each section's half width, and where its grooves are across a face.
SECTIONS = {"Q40": (20, (0,)), "Q80": (40, (-20, 20)), "Q120": (60, (-40, 0, 40))}


def into(a, b):
    return all(min(p[1], q[1]) - max(p[0], q[0]) > TOL for p, q in zip(a, b))


def span(a, b):
    return (min(a, b), max(a, b))


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


class Joint:
    """A post on the top of a rail (n = 1), or under one (n = -1). Its x and y are X and Y."""

    def __init__(self, conn, end, item, x, rail, post, rail_id="b1", section="Q40", n=1,
                 face=None, qty=1):
        self.conn, self.end, self.item, self.qty = conn, end, item, qty
        self.post_id, self.rail_id, self.x, self.n = end[:-2], rail_id, x, n
        half, self.grooves = SECTIONS[section]
        self.half, self.rail, self.post = half, rail, post
        self.face = half * n if face is None else face

    def body(self):
        return (span(self.x - self.half, self.x + self.half), (-self.half, self.half), span(*self.post))

    def places(self, members):
        """Every place, by name, and the step that fails on a side with none."""
        leg, wide, holes = BRACKETS[self.item]
        out, fails = {}, {}
        for side, s in (("+x", 1), ("-x", -1)):
            heel = self.x + s * self.half
            past = None
            for h in holes:
                if not self.rail[0] - TOL <= heel + s * h - R <= heel + s * h + R <= self.rail[1] + TOL:
                    past = past or self.rail_id
            for h in holes:
                lo, hi = span(*self.post)
                z = self.face + self.n * h
                if not lo - TOL <= z - R <= z + R <= hi + TOL:
                    past = past or self.post_id
            if past:
                fails[side] = (f"a hole is past {past}'s end", [past])
                continue
            for y in self.grooves:
                ys = (y - wide, y + wide)
                base = (span(heel, heel + s * leg), ys, span(self.face, self.face + self.n * PAD))
                stand = (span(heel, heel + s * PAD), ys, span(self.face, self.face + self.n * leg))
                box = (base[0], ys, stand[2])
                near = {k: m for k, m in members.items() if k not in (self.post_id, self.rail_id)}
                assert not [k for k, m in near.items() if into(base, m) or into(stand, m)], "blocked"
                x, z = (s, 0, 0), (0, 0, self.n)
                yy = cross(z, x)
                assert sum(p * q for p, q in zip(x, cross(yy, z))) == 1  # a rotation
                name = side if len(self.grooves) == 1 else f"{side} {y}"
                out[name] = {
                    "pads": [base, stand], "box": box,
                    "pose": {"origin": [heel, y, self.face], "x": list(x), "y": list(yy), "z": list(z)},
                    "side": {"face": side, "across_mm": y},
                    "reaches": sorted(k for k, m in near.items() if into(box, m)),
                }
        return out, fails


ORDER = ("chosen", "fit", "held", "pick")


def records(joints, members, outcome, meets=(), conflict=(), refused=()):
    """
    The records of a case. `outcome` gives, for each joint, its drawn places and what each became,
    and the words of each bracket with none: (reason, text, refs). `meets` lists every pair of
    places that meet, which the script works out too. `conflict` lists the joints whose picks
    are the only ones left in a contradictory set. `refused` lists the chosen places that meet
    another: they aren't drawn, but each keeps its place.
    """
    members = {**{j.post_id: j.body() for j in joints}, **members}
    worked = [j.places(members) for j in joints]
    flat = {(j.conn, j.end, name): p for j, (ps, _) in zip(joints, worked) for name, p in ps.items()}
    found = {
        frozenset((a, b))
        for a in flat for b in flat
        if a < b and any(into(p, q) for p in flat[a]["pads"] for q in flat[b]["pads"])
    }
    given = {frozenset(pair) for pair in meets}
    assert found == given, f"meet: worked {sorted(map(sorted, found))}, given {sorted(map(sorted, given))}"
    state = {(c, e, name): st for (c, e), (drawn, _) in outcome.items() for name, st in drawn.items()}
    for pair in found:
        a, b = pair
        assert not (a in state and b in state), f"two drawn places meet: {a}, {b}"
    saved = [k for k, st in state.items() if st == "chosen"] + list(refused)

    def meeting(k, others):
        return [q for q in others if frozenset((k, q)) in found]

    for k in refused:
        assert k in flat and k not in state and meeting(k, saved), f"{k} is not a conflicting choice"
    for k, st in state.items():
        if st in ("held", "pick"):
            assert not meeting(k, saved), f"a guess is drawn over a saved side: {k}"
    ids, out = {}, []
    count = {}
    for j, (places, _) in zip(joints, worked):
        drawn, left = outcome[(j.conn, j.end)]
        keys = [(j.conn, j.end, name) for name in places]

        taken = saved + [k for k, st in state.items() if st == "fit"]
        listed = [k for k in keys if not meeting(k, [q for q in taken if q[:2] != k[:2]])]
        for k in keys:
            if state.get(k) in ("chosen", "held", "pick"):
                assert k in listed, f"{k} is drawn, and isn't one of its joint's choices"
        # Counted over all of the joint's places, the ones that are no choice included.
        faces = [p["side"]["face"] for p in places.values()]
        # Each names the members its own box reaches there, not the brackets: which of those stand
        # near it depends on what is chosen.
        choices = [
            {
                **flat[k]["side"],
                **({"several": True} if faces.count(flat[k]["side"]["face"]) > 1 else {}),
                **({"reaches": flat[k]["reaches"]} if flat[k]["reaches"] else {}),
            }
            for k in listed
        ]
        here = sorted((k for k in keys if k in state), key=lambda k: ORDER.index(state[k]))
        for k in here:
            p, st = flat[k], state[k]
            count[j.conn] = count.get(j.conn, 0) + 1
            ids[k] = f"{j.conn}.k{count[j.conn]}"
            body = {"pose": p["pose"], "side": p["side"]}
            if st == "fit":
                assert not p["reaches"], f"{k} reaches {p['reaches']}, so it can't be a certain fit"
                last = {"status": "placed", "by": "fit"}
            elif st == "chosen":
                last = {"status": "placed", "by": "chosen", "choices": choices}
            else:
                if st == "held":
                    assert p["reaches"], f"{k} reaches nothing, so it isn't held"
                why = "clearance" if st == "held" else "conflict" if j.conn in conflict else "sides"
                last = {"status": "assumed", "why": why, "choices": choices}
            out.append((k, {
                "id": ids[k], "connection": j.conn, "item": f"test-bc:{j.item}", "end": j.end,
                "fidelity": "box", **body, **last,
            }))
        assert len(here) + len(left) == j.qty, f"{j.conn} at {j.end}: not one outcome per bracket"
        for reason, text, refs in left:
            count[j.conn] = count.get(j.conn, 0) + 1
            out.append((None, {
                "id": f"{j.conn}.k{count[j.conn]}", "connection": j.conn,
                "item": f"test-bc:{j.item}", "end": j.end, "fidelity": "box",
                "status": "unplaced", "reason": reason, "text": text,
                **({"refs": refs} if refs else {}),
            }))
    done = []
    for k, r in out:
        if k is not None:
            others = [ids[q] for q in ids if q != k and into(flat[k]["box"], flat[q]["box"])]
            reaches = sorted(flat[k]["reaches"] + others)
            if reaches:
                keys = list(r)
                cut = keys.index("side") + 1
                r = {**{n: r[n] for n in keys[:cut]}, "reaches": reaches, **{n: r[n] for n in keys[cut:]}}
        done.append(r)
    return done


def error(conn, field, refs):
    return {"code": "connection", "entity": conn, "refs": refs, "field": f"connector_sides/{field}"}


POST = (20, 520)
PAST = "a hole is past b1's end"


def two(x1, x2, rail, **more):
    """Two B100 posts on one 40 x 40 rail."""
    return [
        Joint("c1", "b2.a", "B100", x1, rail, POST, **more),
        Joint("c2", "b3.a", "B100", x2, rail, POST, **more),
    ]


def base():
    """
    b2's -x side is off the rail (its second hole is at -10), so +x is its only one: certain. Its
    base pad, 120 to 220, goes into b3's -x one, 130 to 230, so b3's +x is certain too.
    """
    return records(
        two(100, 250, (0, 600)), {},
        {("c1", "b2.a"): ({"+x": "fit"}, []), ("c2", "b3.a"): ({"+x": "fit"}, [])},
        meets=[(("c1", "b2.a", "+x"), ("c2", "b3.a", "-x"))],
    )


def swapped():
    """The same joints with their ids exchanged: the same places are settled."""
    joints = [
        Joint("c1", "b3.a", "B100", 250, (0, 600), POST),
        Joint("c2", "b2.a", "B100", 100, (0, 600), POST),
    ]
    return records(
        joints, {},
        {("c1", "b3.a"): ({"+x": "fit"}, []), ("c2", "b2.a"): ({"+x": "fit"}, [])},
        meets=[(("c1", "b3.a", "-x"), ("c2", "b2.a", "+x"))],
    )


def short_rail():
    """On a 320 rail b3's +x side is off it too (a hole at 360), so the two only places clash."""
    return records(
        two(100, 250, (0, 320)), {},
        {
            ("c1", "b2.a"): ({}, [("clash", f"+x: one would meet c2's at b3.a; -x: {PAST}", ["b1", "b3", "c2"])]),
            ("c2", "b3.a"): ({}, [("clash", f"+x: {PAST}; -x: one would meet c1's at b2.a", ["b1", "b2", "c1"])]),
        },
        meets=[(("c1", "b2.a", "+x"), ("c2", "b3.a", "-x"))],
    )


INNER = [(("c1", "b2.a", "+x"), ("c2", "b3.a", "-x"))]


def long_rail():
    """Both sides of both posts fit, and only the inner pads meet: nothing is certain. Both pick +x."""
    return records(
        two(250, 400, (0, 700)), {},
        {("c1", "b2.a"): ({"+x": "pick"}, []), ("c2", "b3.a"): ({"+x": "pick"}, [])},
        meets=INNER,
    )


def chosen_meet():
    """
    The inner sides are chosen, and they meet. Neither is drawn, and neither outer side is used in
    its place: each choice has used up its joint's one bracket.
    """
    return {
        "connectors": records(
            two(250, 400, (0, 700)), {},
            {
                ("c1", "b2.a"): ({}, [("clash", "+x meets c2's at b3.a, which is chosen too", ["b3", "c2"])]),
                ("c2", "b3.a"): ({}, [("clash", "-x meets c1's at b2.a, which is chosen too", ["b2", "c1"])]),
            },
            meets=INNER,
            refused=[("c1", "b2.a", "+x"), ("c2", "b3.a", "-x")],
        ),
        "errors": [error("c1", "b2.a/0", ["b2", "b3", "c2"]), error("c2", "b3.a/0", ["b3", "b2", "c1"])],
    }


def chosen_one_butt():
    """The same two sides, chosen on the two ends of one butt."""
    joints = [
        Joint("c1", "b2.a", "B100", 250, (0, 700), POST),
        Joint("c1", "b3.a", "B100", 400, (0, 700), POST),
    ]
    return {
        "connectors": records(
            joints, {},
            {
                ("c1", "b2.a"): ({}, [("clash", "+x meets c1's at b3.a, which is chosen too", ["b3", "c1"])]),
                ("c1", "b3.a"): ({}, [("clash", "-x meets c1's at b2.a, which is chosen too", ["b2", "c1"])]),
            },
            meets=[(("c1", "b2.a", "+x"), ("c1", "b3.a", "-x"))],
            refused=[("c1", "b2.a", "+x"), ("c1", "b3.a", "-x")],
        ),
        "errors": [error("c1", "b2.a/0", ["b2", "b3", "c1"]), error("c1", "b3.a/0", ["b3", "b2", "c1"])],
    }


def wide(item, qty, outcome, conn="c1", x=40, **more):
    joint = Joint(conn, "b2.a", item, x, (0, 600), (40, 640), section="Q80", qty=qty)
    return records([joint], {}, {(conn, "b2.a"): outcome}, **more)


PAIR = [(("c1", "b2.a", "+x -20"), ("c1", "b2.a", "+x 20"))]


def same_group():
    """
    Two 50 wide brackets on grooves 40 apart overlap by 10, so only one fits on +x, and -x is off
    the rail. Which of the two is a choice, so it is assumed, and the second has no side for certain.
    """
    return wide(
        "B50", 2,
        ({"+x -20": "pick"}, [("no-side", f"+x: its own bracket is there, and two of its own places meet; -x: {PAST}", ["b1"])]),
        meets=PAIR,
    )


def same_group_chosen():
    """Both of them chosen: they meet, so neither is drawn, and each entry has its error."""
    return {
        "connectors": wide(
            "B50", 2,
            ({}, [
                ("clash", "+x at -20.00 meets its own on +x at 20.00, which is chosen too", []),
                ("clash", "+x at 20.00 meets its own on +x at -20.00, which is chosen too", []),
            ]),
            meets=PAIR,
            refused=[("c1", "b2.a", "+x -20"), ("c1", "b2.a", "+x 20")],
        ),
        "errors": [error("c1", "b2.a/0", ["b2"]), error("c1", "b2.a/1", ["b2"])],
    }


def held(with_box):
    """
    Posts at 20, 190 and 360 on a 380 rail. b2's only side is +x (pad 40 to 140), b4's only side is
    -x (240 to 340), and b3 has both (210 to 310, and 70 to 170). With the box in b2's empty
    corner, b2's is held, not certain: it removes nothing. b4's is certain and takes b3's +x. b3's
    -x would fit but for b2's guess, so b3 is `clash` and names c1. The full pass, where b2's held
    place takes b3's -x too, leaves b3 no room, so the set is contradictory; round 1 has already
    settled all of this. Without the box, b2's is certain, so b3 has no side for certain.
    """
    rail = (0, 380)
    joints = [
        Joint("c1", "b2.a", "B100", 20, rail, POST),
        Joint("c2", "b3.a", "B100", 190, rail, POST),
        Joint("c3", "b4.a", "B100", 360, rail, POST),
    ]
    why = "+x: one would meet c3's at b4.a; -x: one would meet c1's at b2.a"
    refs = ["b2", "b4", "c1", "c3"]
    return records(
        joints, {"p1": ((45, 65), (-10, 10), (50, 90))} if with_box else {},
        {
            ("c1", "b2.a"): ({"+x": "held" if with_box else "fit"}, []),
            ("c2", "b3.a"): ({}, [("clash" if with_box else "no-side", why, refs)]),
            ("c3", "b4.a"): ({"-x": "fit"}, []),
        },
        meets=[
            (("c1", "b2.a", "+x"), ("c2", "b3.a", "-x")),
            (("c2", "b3.a", "+x"), ("c3", "b4.a", "-x")),
        ],
    )


def conflict_beside():
    """
    80 x 80 bars. b2 stands at the rail's end with two 50 wide brackets, and its +x/-20 is chosen; so
    is b3's -x/-20, and the two meet (102 to 118 along the rail). Both are conflicting: neither is
    drawn, but each keeps its place. b2's other place, +20 (-5 to 45 across), overlaps its own
    conflicting one (-45 to 5), so nothing can stand there while -20 is saved, and its -x side is
    off the rail. Its second bracket has no side. b3's choice has used up its one bracket, so none
    of its other places is used.
    """
    joints = [
        Joint("c1", "b2.a", "B50", 40, (0, 600), (40, 640), section="Q80", qty=2),
        Joint("c2", "b3.a", "B38", 180, (0, 600), (40, 640), section="Q80"),
    ]
    return {
        "connectors": records(
            joints, {},
            {
                ("c1", "b2.a"): ({}, [
                    ("clash", "+x at -20.00 meets c2's at b3.a, which is chosen too", ["b3", "c2"]),
                    ("no-side", "+x: a place chosen there meets another, and two of its own places meet; "
                                f"-x: {PAST}", ["b1"]),
                ]),
                ("c2", "b3.a"): ({}, [
                    ("clash", "-x at -20.00 meets c1's at b2.a, which is chosen too", ["b2", "c1"]),
                ]),
            },
            meets=[
                *PAIR,
                (("c1", "b2.a", "+x -20"), ("c2", "b3.a", "-x -20")),
                (("c1", "b2.a", "+x 20"), ("c2", "b3.a", "-x 20")),
            ],
            refused=[("c1", "b2.a", "+x -20"), ("c2", "b3.a", "-x -20")],
        ),
        "errors": [error("c1", "b2.a/0", ["b2", "b3", "c2"]), error("c2", "b3.a/0", ["b3", "b2", "c1"])],
    }


def after_a_clash():
    """
    Two rails, one above the other. On the lower one (200 to 420), b2's +x and b3's -x are the only
    sides, and their pads meet (280 to 340): both clash, so the set is contradictory. Under the upper
    one (0 to 420), b5's +x is its only side: certain in round 1. It takes b2's -x there (100 to
    140). b2's +x there is the last place c3 has, but its standing pad (80 to 180 up) meets c1's
    clashed one (20 to 120). Nothing else is settled after round 1, so it is picked: "conflict".
    """
    low, high = (200, 420), (0, 420)
    joints = [
        Joint("c1", "b2.a", "B100", 220, low, (20, 180)),
        Joint("c2", "b3.a", "B100", 400, low, (20, 150)),
        Joint("c3", "b2.b", "B100", 220, high, (20, 180), rail_id="b4", n=-1, face=180),
        Joint("c4", "b5.b", "B100", 20, high, (-20, 180), rail_id="b4", n=-1, face=180),
    ]
    return records(
        joints, {},
        {
            ("c1", "b2.a"): ({}, [("clash", f"+x: one would meet c2's at b3.a; -x: {PAST}", ["b1", "b3", "c2"])]),
            ("c2", "b3.a"): ({}, [("clash", f"+x: {PAST}; -x: one would meet c1's at b2.a", ["b1", "b2", "c1"])]),
            ("c3", "b2.b"): ({"+x": "pick"}, []),
            ("c4", "b5.b"): ({"+x": "fit"}, []),
        },
        meets=[
            (("c1", "b2.a", "+x"), ("c2", "b3.a", "-x")),
            (("c1", "b2.a", "+x"), ("c3", "b2.b", "+x")),
            (("c3", "b2.b", "-x"), ("c4", "b5.b", "+x")),
        ],
        conflict=("c3",),
    )


def three_grooves(qty):
    """
    120 x 120 bars, with grooves at -40, 0 and 40: a 50 wide bracket at 0 overlaps both others, which
    are 30 apart. A box is in the empty corner of each outer place, so only 0 is clear. For one
    bracket, 0 is picked. For two, 0 would leave no room for the second, so the outer two are picked.
    """
    joint = Joint("c1", "b2.a", "B50", 60, (0, 600), (60, 640), section="Q120", qty=qty)
    boxes = {"p1": ((130, 150), (-60, -40), (70, 90)), "p2": ((130, 150), (40, 60), (70, 90))}
    drawn = {"+x 0": "pick"} if qty == 1 else {"+x -40": "pick", "+x 40": "pick"}
    return records(
        [joint], boxes, {("c1", "b2.a"): (drawn, [])},
        meets=[
            (("c1", "b2.a", "+x -40"), ("c1", "b2.a", "+x 0")),
            (("c1", "b2.a", "+x 0"), ("c1", "b2.a", "+x 40")),
        ],
    )


def no_room_anyway():
    """
    80 x 80 bars. b2 has four places for one 38 bracket, and takes the first, +x/-20: a guess. It meets
    b3's -x/-20. b3 wants two 50 wide brackets, but its only side's two places overlap, so it has room
    for one whatever b2 does: it takes 20, and the other is `no-side`, not c1's fault.
    """
    joints = [
        Joint("c1", "b2.a", "B38", 100, (0, 300), (40, 640), section="Q80"),
        Joint("c2", "b3.a", "B50", 250, (0, 300), (40, 640), section="Q80", qty=2),
    ]
    return records(
        joints, {},
        {
            ("c1", "b2.a"): ({"+x -20": "pick"}, []),
            ("c2", "b3.a"): ({"-x 20": "pick"}, [
                ("no-side", f"+x: {PAST}; -x: its own bracket is there, and two of its own places meet", ["b1"]),
            ]),
        },
        meets=[
            (("c1", "b2.a", "+x -20"), ("c2", "b3.a", "-x -20")),
            (("c1", "b2.a", "+x 20"), ("c2", "b3.a", "-x 20")),
            (("c2", "b3.a", "-x -20"), ("c2", "b3.a", "-x 20")),
        ],
    )


def a_guess_blocks():
    """
    120 x 120 bars. b2 has six places for one 50 wide bracket, and takes the first, +x/-40: a guess. It
    meets b3's -x/-40 and -x/0. b3 wants two, and -40 and 40 would both fit but for that guess. It
    takes 40, and the other is `clash`, which names c1.
    """
    joints = [
        Joint("c1", "b2.a", "B50", 160, (0, 420), (60, 640), section="Q120"),
        Joint("c2", "b3.a", "B50", 350, (0, 420), (60, 640), section="Q120", qty=2),
    ]
    near = [(-40, -40), (-40, 0), (0, -40), (0, 0), (0, 40), (40, 0), (40, 40)]
    return records(
        joints, {},
        {
            ("c1", "b2.a"): ({"+x -40": "pick"}, []),
            ("c2", "b3.a"): ({"-x 40": "pick"}, [
                ("clash", f"+x: {PAST}; -x: its own bracket is there, two of its own places meet, and one would meet c1's at b2.a", ["b1", "b2", "c1"]),
            ]),
        },
        meets=[
            *((("c1", "b2.a", f"+x {a}"), ("c2", "b3.a", f"-x {b}")) for a, b in near),
            *(((c, e, f"{s} {a}"), (c, e, f"{s} {b}"))
              for c, e, s in (("c1", "b2.a", "+x"), ("c1", "b2.a", "-x"), ("c2", "b3.a", "-x"))
              for a, b in ((-40, 0), (0, 40))),
        ],
    )


CASES = {
    "base": base(),
    "the ids exchanged": swapped(),
    "a rail that ends at 320": short_rail(),
    "a longer rail, with room on both sides": long_rail(),
    "the inner sides chosen on two butts": chosen_meet(),
    "the inner sides chosen on one butt's two ends": chosen_one_butt(),
    "two wide brackets on one side": same_group(),
    "two wide brackets on one side, both chosen": same_group_chosen(),
    "a held bracket takes nothing": held(True),
    "without the box, it is certain": held(False),
    "a conflicting choice beside its own place": conflict_beside(),
    "a place beside a clash, after round 1": after_a_clash(),
    "three grooves, one bracket": three_grooves(1),
    "three grooves, two brackets": three_grooves(2),
    "no room anyway, whatever the guess": no_room_anyway(),
    "a guess takes the room": a_guess_blocks(),
}


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    with open(os.path.join(here, "expected.json"), encoding="utf-8") as f:
        expected = json.load(f)
    by_name = {"base": expected["expect"], **{c["name"]: c["expect"] for c in expected["cases"]}}
    mismatches = [f"{n}: not worked by hand" for n in by_name if n not in CASES]
    for name, got in CASES.items():
        got = got if isinstance(got, dict) else {"connectors": got, "errors": []}
        print(f"{name}:")
        for r in got["connectors"]:
            what = r.get("by") or r.get("why") or f"{r['reason']}: {r['text']}"
            side = r.get("side")
            print(f"  {r['id']} {r['status']} ({what})"
                  + (f" {side['face']} {side['across_mm']} at {r['pose']['origin']}" if side else "")
                  + (f" reaches {r['reaches']}" if r.get("reaches") else ""))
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
