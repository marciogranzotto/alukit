"""G53, turned and angled joints, and holes past a slanted cut, worked by hand.

This script is the hand calculation of G53's connector records, written independently of AluKit: it
imports nothing from it and works each from the case's points, axes, hole centres and cut planes
with plain vectors. It prints the records and checks them against expected.json beside it.

Run: python3 -I tests/fixtures/golden-gen/G53/by_hand.py (exit 1 on any mismatch).

The rules (docs/notes/butt-connectors-3d-plan.md, section 2):

- A joint is square when the butting bar's axis is within 0.001 degrees of the through face's
  normal. Otherwise no connector on it has a pose (`angled`), whatever its end cut.
- A corner bracket needs a side of the butting bar whose normal is within 0.001 degrees of the
  through bar's axis. With none, it is `turned`, by the smallest angle any side makes with it.
- z is the through face's normal, x the side's, y = z x x. The origin has the side's x and the
  face's z (both brackets' mount planes pass through their origin), and the y of the groove lines.
- A hole, a disc of radius r about X on a face with outward normal f, is on its bar when, at each
  end plane of that bar (a point E and an outward normal m), m.(X - E) + r |m - (m.f) f| <= 0.01.
  The distance where the cut crosses the design line is not that: the cut is slanted on the face.
- Its level, `fidelity`, says what it can be drawn from: each bracket here gives a box and no shape,
  so `box`.
"""

import json
import math
import os

TOL, ANG = 0.01, 0.001
HOLES = {"test-bc:B100": (35.0, 90.0), "test-bc:B38": (25.0,)}
R = 4.5
FACES = ("+y", "-y", "+x", "-x")


def dot(a, b):
    return sum(p * q for p, q in zip(a, b))


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def plus(a, b, k=1.0):
    return tuple(p + k * q for p, q in zip(a, b))


def unit(a):
    n = math.sqrt(dot(a, a))
    return tuple(p / n for p in a)


def angle(a, b):
    c = cross(a, b)
    return math.degrees(math.atan2(math.sqrt(dot(c, c)), dot(a, b)))


def vec(v):
    """
    A unit vector as files write it (design section 2, the output quantum): in steps of 1e-9, first
    moved to the nearest half step within 1e-9 of it, relative to the count of steps, then rounded,
    half away from zero. The turned post's 0.79999999629 is 799999996.29 steps: 0.21 from
    799999996.5, inside its 0.8, so it is written 0.799999997, as the post's own frame is.
    """
    out = []
    for p in v:
        steps = p * 1e9
        half = math.floor(steps * 2 + 0.5) / 2
        if abs(steps - half) <= 1e-9 * max(1.0, abs(steps)):
            steps = half
        whole = math.copysign(math.floor(abs(steps) + 0.5), steps)
        out.append(whole / 1e9 + 0.0)
    return out


def point(p):
    return [round(c, 2) + 0.0 for c in p]


def past(X, f, ends):
    """How far a hole's disc goes past each end plane, the most first; negative: inside it."""
    worst = []
    for E, m in ends:
        across = plus(m, f, -dot(m, f))
        worst.append(dot(m, plus(X, E, -1)) + R * math.sqrt(dot(across, across)))
    return max(worst)


def record(item, rail, rail_ends, foot, post_axis, roll=0.0, post_len=520.0):
    """The record of one bracket on one joint: `foot` is where the post's axis meets z = 0."""
    base = {"id": "c1.k1", "connection": "c1", "item": item, "end": "b2.a", "fidelity": "box"}
    tau, n = unit(rail), (0.0, 0.0, 1.0)  # the rail's axis, and its top's normal (its +y)
    k = unit(post_axis)
    off = angle(k, n)
    if off > ANG:
        text = f"b2 is {off:.2f}° off square to b1's face +y"
        return {**base, "status": "unplaced", "reason": "angled", "text": text, "refs": ["b1", "b2"]}, []
    c, s = math.cos(math.radians(roll)), math.sin(math.radians(roll))
    px, py = (c, s, 0.0), (-s, c, 0.0)  # the post's section axes: X and Y, turned by the roll
    normals = {"+y": py, "-y": plus((0, 0, 0), py, -1), "+x": px, "-x": plus((0, 0, 0), px, -1)}
    offs = {f: min(angle(v, tau), 180 - angle(v, tau)) for f, v in normals.items()}
    along = [f for f in FACES if offs[f] <= ANG]
    if not along:
        text = f"no side of b2 faces along b1: the nearest is {min(offs.values()):.2f}° off"
        return {**base, "status": "unplaced", "reason": "turned", "text": text, "refs": ["b1", "b2"]}, []
    places, notes = [], []
    post_ends = [(plus(foot, n, 20.0), (0, 0, -1)), (plus(foot, n, post_len), n)]
    for f in along:
        x, z = normals[f], n
        y = cross(z, x)
        side_point = plus(foot, x, 20.0)
        # Across: the rail's groove line is its centre line, read beside the joint; the post's is
        # its own, and the two agree.
        groove = plus((0.0, 0.0, 0.0), tau, dot(foot, tau))
        a, b = dot(x, side_point), dot(y, groove)
        assert abs(b - dot(y, side_point)) <= TOL
        O = plus(plus(plus((0, 0, 0), x, a), y, b), z, 20.0)
        assert abs(dot(x, cross(y, z)) - 1) < 1e-12
        assert abs(dot(x, O) - a) < 1e-9 and abs(O[2] - 20.0) < 1e-9
        worst = max(past(plus(O, x, h), z, rail_ends) for h in HOLES[item])
        up = max(past(plus(O, z, h), x, post_ends) for h in HOLES[item])
        notes.append(f"{f}: its holes end {-worst:.4f} inside the rail's ends and {-up:.2f} inside the post's")
        if worst <= TOL and up <= TOL:
            u = px if f[1] == "y" else py
            places.append({
                "pose": {"origin": point(O), "x": vec(x), "y": vec(y), "z": vec(z)},
                "side": {"face": f, "across_mm": round(dot(u, plus(O, foot, -1)), 2) + 0.0},
            })
    first = {**base, **places[0]}
    if len(places) == 1:
        return {**first, "status": "placed", "by": "fit"}, notes
    # Each side has one groove, so one place, and naming a side by its face alone is enough.
    assert len({p["side"]["face"] for p in places}) == len(places)
    return {**first, "status": "assumed", "why": "sides", "choices": [p["side"] for p in places]}, notes


TURNED = (360.0, 480.0, 0.0)
TURNED_ENDS = [((0, 0, 0), unit((-360.0, -480.0, 0.0))), (TURNED, unit(TURNED))]
STRAIGHT = (600.0, 0.0, 0.0)
SQUARE_ENDS = [((0, 0, 0), (-1, 0, 0)), (STRAIGHT, (1, 0, 0))]
SLANTED_ENDS = [((0, 0, 0), unit((-1.0, 0.0, 1.0))), (STRAIGHT, (1, 0, 0))]


def slanted(x):
    return record("test-bc:B38", STRAIGHT, SLANTED_ENDS, (x, 0.0, 0.0), (0, 0, 1))


WORKED = {
    "base": record("test-bc:B100", TURNED, TURNED_ENDS, (12.0, 16.0, 0.0), (0, 0, 1), 53.130102),
    "the post not rolled": record("test-bc:B100", TURNED, TURNED_ENDS, (12.0, 16.0, 0.0), (0, 0, 1)),
    "a 45 degree brace": record("test-bc:B100", STRAIGHT, SQUARE_ENDS, (300.0, 0.0, 0.0), (300, 0, 300)),
    "a slanted cut, the post at 67": slanted(67.0),
    "a slanted cut, the post at 70": slanted(70.0),
    "a hole's rim on the cut plane": slanted(69.5),
    "a hole's rim 0.005 past the cut plane": slanted(69.49292893),
    "a hole's rim 0.02 past the cut plane": slanted(69.47171573),
}
CASES = {name: [rec] for name, (rec, _) in WORKED.items()}


def main():
    # The design line crosses the slanted cut at 0, so a test along it would pass the hole at 22.
    print(f"the post at 67: its -x hole is at x = 22, {22 - R} inside where the cut crosses the design line")
    print(f"  in the face it is {(-22 + 20 + R) / math.sqrt(2):.4f} past the cut")
    here = os.path.dirname(os.path.abspath(__file__))
    with open(os.path.join(here, "expected.json"), encoding="utf-8") as f:
        expected = json.load(f)
    by_name = {"base": expected["expect"], **{c["name"]: c["expect"] for c in expected["cases"]}}
    mismatches = [f"{n}: not worked by hand" for n in by_name if n not in CASES]
    for name, (rec, notes) in WORKED.items():
        what = rec.get("by") or rec.get("why") or f"{rec['reason']}: {rec['text']}"
        print(f"{name}: {rec['status']} ({what}) {rec.get('side', '')} {rec.get('pose', '')}")
        for n in notes:
            print(f"  {n}")
        want = by_name.get(name, {}).get("connectors")
        if want != [rec]:
            mismatches.append(f"{name}: hand {[rec]}, expected.json {want}")
    if mismatches:
        print("\nMISMATCH")
        for m in mismatches:
            print("  " + m)
        raise SystemExit(1)
    print("\nexpected.json agrees with the hand calculation")


if __name__ == "__main__":
    main()
