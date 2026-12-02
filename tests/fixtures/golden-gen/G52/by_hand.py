"""G52, the sides a corner bracket can stand on and what is in its way, worked by hand.

This script is the hand calculation of G52's connector records, written independently of AluKit: it
imports nothing from it and works each from the case's geometry with plain arithmetic. Every bar,
bracket and member here lies along the world axes, so a body is three intervals, and two bodies go
into each other when they share more than 0.01 along each of X, Y and Z. It prints the records and
checks them against expected.json beside it.

Run: python3 -I tests/fixtures/golden-gen/G52/by_hand.py (exit 1 on any mismatch).

The rules (docs/notes/butt-connectors-3d-plan.md, section 2):

- The bracket's base bears on the rail's top, and its standing leg on a side of the post whose
  normal runs along the rail: z is the top's normal, x the side's, y = z x x (never a reflection).
- Its origin is where its two mount planes meet those two faces. B100's planes pass through its
  origin, so the origin is on the post's side (in X) and on the rail's top (in Z).
- Across, each base hole is on a groove line of the rail's top and each standing hole on one of the
  post's side, within 0.01.
- Each hole, Ø9, is wholly on its bar: between the rail's two ends, and between the post's.
- Another member that goes into a pad (a leg's first 0.1 over its face) takes the place. One that
  goes only into the bracket's box leaves it, marked `reaches`.
- Sides are tried in the order +y, -y, +x, -x. With no more sides than brackets, each is placed
  ("fit"), or assumed ("clearance") when its box reaches a member; with more, the first is assumed
  ("sides"). A side the connection names is placed ("chosen").
- Each listed choice names the members its own box reaches there (the designer review's finding 2).
- Its level, `fidelity`, says what it can be drawn from: each bracket here gives a box and no shape,
  so `box`.
"""

import json
import os

TOL, PAD = 0.01, 0.1
# B100: its box, its base holes' x (y = 0) and its standing holes' z (y = 0), and their radius.
LEG, HALF, HOLES, R = 100.0, 19.0, (35.0, 90.0), 4.5
TOP = 20.0  # the rail's top: 40 high, on z = 0
RAIL = (0.0, 600.0)
POST_Z = (TOP, 520.0)  # the post, cut on the rail's top

# The world direction of each of the post's side faces: unrolled, its x is X and its y is Y. Rolled
# 90 degrees about +Z, its x turns to Y and its y to -X.
FACES = ("+y", "-y", "+x", "-x")
UNROLLED = {"+x": (1, 0, 0), "-x": (-1, 0, 0), "+y": (0, 1, 0), "-y": (0, -1, 0)}
ROLLED = {"+x": (0, 1, 0), "-x": (0, -1, 0), "+y": (-1, 0, 0), "-y": (1, 0, 0)}


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def dot(a, b):
    return sum(p * q for p, q in zip(a, b))


def between(a, b):
    return (min(a, b), max(a, b))


def into(a, b):
    return all(min(p[1], q[1]) - max(p[0], q[0]) > TOL for p, q in zip(a, b))


def member(x, y, z):
    """A 40 x 40 member's body, or a box's, as its X, Y and Z intervals."""
    return (x, y, z)


B3_NEAR = member((80, 120), (-20, 20), (20, 520))  # an upright at x = 100
B3_FAR = member((140, 180), (-20, 20), (20, 520))  # an upright at x = 160
B4 = member((70, 110), (-100, 100), (50, 90))  # a 40 x 40 from (90, -100, 70) to (90, 100, 70)


def side(face, normals, post_x, post_y, members):
    """One side: its pose and what its box reaches, or the step that fails; None off the rail's line."""
    x = normals[face]
    if x[0] == 0:
        return None
    s = x[0]
    z = (0, 0, 1)
    y = cross(z, x)
    heel = post_x + 20 * s
    # Across: the bracket's one row of holes is on the rail's groove, at Y = 0, and must be on the
    # post's too, at the post's own Y.
    if abs(post_y - 0) > TOL:
        return {"fails": "no groove lines up", "refs": []}
    origin = (heel, 0.0, TOP)
    for h in HOLES:
        if heel + s * h - R < RAIL[0] - TOL or heel + s * h + R > RAIL[1] + TOL:
            return {"fails": "a hole is past b1's end", "refs": ["b1"]}
    for h in HOLES:
        if TOP + h - R < POST_Z[0] - TOL or TOP + h + R > POST_Z[1] + TOL:
            return {"fails": "a hole is past b2's end", "refs": ["b2"]}
    base = (between(heel, heel + LEG * s), (-HALF, HALF), (TOP, TOP + PAD))
    stand = (between(heel, heel + PAD * s), (-HALF, HALF), (TOP, TOP + LEG))
    box = (base[0], base[1], stand[2])
    under = sorted(k for k, m in members.items() if into(base, m) or into(stand, m))
    if under:
        return {"fails": "under " + " and ".join(under), "refs": under}
    # The pose is a rotation, and both mount planes are on their faces.
    assert dot(x, cross(y, z)) == 1
    assert dot(x, origin) == dot(x, (heel, 0, 0)) and dot(z, origin) == TOP
    # The station's u on this side: the post's +x on its y faces, its +y on its x faces.
    u = normals["+x"] if face[1] == "y" else normals["+y"]
    across = dot(u, (origin[0] - post_x, origin[1] - post_y, 0))
    return {
        "pose": {"origin": list(origin), "x": list(x), "y": list(y), "z": list(z)},
        "side": {"face": face, "across_mm": across},
        "reaches": sorted(k for k, m in members.items() if into(box, m)),
    }


def listed(places):
    """
    The choices. One whose face has another place says `several`: naming it needs its across. Each
    lists the members its box goes into there, as a record standing there would.
    """
    faces = [p["side"]["face"] for p in places]
    return [
        {
            **p["side"],
            **({"several": True} if faces.count(p["side"]["face"]) > 1 else {}),
            **({"reaches": p["reaches"]} if p["reaches"] else {}),
        }
        for p in places
    ]


def records(post_x=20.0, post_y=0.0, normals=UNROLLED, members=None, qty=1, chosen=()):
    sides = [(f, side(f, normals, post_x, post_y, members or {})) for f in FACES]
    sides = [(f, s) for f, s in sides if s is not None]
    places = [s for _, s in sides if "pose" in s]
    choices = listed(places)
    out = []

    def add(body):
        out.append({"id": f"c1.k{len(out) + 1}", "connection": "c1", "item": "test-bc:B100",
                    "end": "b2.a", "fidelity": "box", **body})

    def posed(p):
        return {"pose": p["pose"], "side": p["side"], **({"reaches": p["reaches"]} if p["reaches"] else {})}

    picked = [p for p in places if p["side"]["face"] in chosen]
    for p in picked:
        add({**posed(p), "status": "placed", "by": "chosen", "choices": choices})
    left = [p for p in places if p not in picked]
    need = qty - len(picked)
    if need > 0 and len(left) <= need:
        for p in sorted(left, key=lambda p: bool(p["reaches"])):
            if p["reaches"]:
                add({**posed(p), "status": "assumed", "why": "clearance", "choices": choices})
            else:
                add({**posed(p), "status": "placed", "by": "fit"})
    elif need > 0:
        for p in sorted(left, key=lambda p: bool(p["reaches"]))[:need]:
            add({**posed(p), "status": "assumed", "why": "sides", "choices": choices})
    if len(out) < qty:
        assert not places
        text = "; ".join(f"{f}: {s['fails']}" for f, s in sides)
        refs = sorted({r for _, s in sides for r in s["refs"]})
        add({"status": "unplaced", "reason": "no-side", "text": text, **({"refs": refs} if refs else {})})
    return out


CASES = {
    "base": records(),
    "the post rolled 90 degrees": records(normals=ROLLED),
    # The rail's roll only renames its top; the pose does not read that name.
    "the rail rolled 90 degrees": records(),
    "the post mid-span": records(post_x=300.0),
    "the post mid-span, two brackets": records(post_x=300.0, qty=2),
    "the post mid-span, -x chosen": records(post_x=300.0, chosen=("-x",)),
    "the post 5 off the rail's groove": records(post_y=5.0),
    "an upright on the bracket's leg": records(members={"b3": B3_NEAR}),
    "an upright that only touches the bracket": records(members={"b3": B3_FAR}),
    "a bar through the empty corner": records(members={"b4": B4}),
    "the bar through the corner is context": records(members={"b4": B4}),
    "the bar through the corner is placed after assembly": records(members={"b4": B4}),
}


def main():
    # The upright at 100 misses the hole it stands beside: a check of the holes alone would miss it.
    hole = 40 + HOLES[0] + R
    print(f"the first base hole ends at x = {hole}, the upright at 100 starts at {B3_NEAR[0][0]}")
    assert hole < B3_NEAR[0][0] < 40 + LEG
    here = os.path.dirname(os.path.abspath(__file__))
    with open(os.path.join(here, "expected.json"), encoding="utf-8") as f:
        expected = json.load(f)
    by_name = {"base": expected["expect"], **{c["name"]: c["expect"] for c in expected["cases"]}}
    mismatches = [f"{n}: not worked by hand" for n in by_name if n not in CASES]
    for name, got in CASES.items():
        print(f"{name}:")
        for r in got:
            what = r.get("by") or r.get("why") or f"{r['reason']}: {r['text']}"
            print(f"  {r['id']} {r['status']} ({what}) {r.get('side', {}).get('face', '')} "
                  f"{r.get('pose', {}).get('origin', '')} reaches {r.get('reaches', [])}")
        want = by_name.get(name, {}).get("connectors")
        if want != got:
            mismatches.append(f"{name}: hand {got}, expected.json {want}")
    if mismatches:
        print("\nMISMATCH")
        for m in mismatches:
            print("  " + m)
        raise SystemExit(1)
    print("\nexpected.json agrees with the hand calculation")


if __name__ == "__main__":
    main()
