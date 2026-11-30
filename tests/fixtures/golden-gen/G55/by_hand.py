"""G55, quick connectors (pins) in 3D, worked by hand.

This script is the hand calculation of G55's connector records, written independently of AluKit: it
imports nothing from it and works each from the case's geometry with plain arithmetic. It prints the
records and checks them against expected.json beside it.

Run: python3 -I tests/fixtures/golden-gen/G55/by_hand.py (exit 1 on any mismatch).

The rules (docs/notes/butt-connectors-3d-plan.md, section 2.5):

- A pin's origin is the centre of its head's bearing face. Under the lips that is the lip's depth
  (3.79) below the rail's face, on the line of the pin's core. A pin that requires a hole through
  the rail has its head on the rail's far face, where that hole leaves it.
- z is the through face's outward normal, from the head toward the post; the head is below it.
- x is the outward normal of the post's face that this pin's cross hole goes in from; a pin with no
  cross hole takes the post's own +x. y = z x x.
- `neck` is the distance along z from the origin to the rail's near face.
- A spacer lifts the post, not the head.
- More than one pin counted in one place is `counted`, a head derive does not seat is `no-seat`,
  and a joint off square is `angled`, whether or not a head was seated there.
- Its level, `fidelity`, is `partial` (a head, and as much of the neck as the joint says), or
  `none` when it doesn't give its head's height: it then has a pose and nothing to draw.

Where the cross hole goes in: one with no position goes in +y; one over a core goes in the nearest
face, ties to the first of +y, -y, +x, -x; a face the connection names comes first. Nothing covers
any of them here.
"""

import json
import math
import os

LIP, OPENING = 3.79, 8.18
# Which of its head's width (dk) and height (k) and its neck's width (d) each pin gives.
DIMS = {
    "QC40": {"dk", "k", "d"}, "QC40-PLAIN": {"dk", "k", "d"}, "QC40-FAR": {"dk", "k", "d"},
    "QC40-FAR-NOK": {"dk", "d"},
}
Z = {1: (0, 0, 1), -1: (0, 0, -1)}
AXES = {"+x": (1, 0, 0), "-x": (-1, 0, 0), "+y": (0, 1, 0), "-y": (0, -1, 0)}


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def dot(a, b):
    return sum(p * q for p, q in zip(a, b))


def nearest(core, half):
    px, py = core
    dist = {"+y": half - py, "-y": half + py, "+x": half - px, "-x": half + px}
    return min(dist, key=lambda f: (dist[f], list(dist).index(f)))


def level(item):
    """A pin is drawn from its head's width and height and its neck's width, and needs all three."""
    return "partial" if {"dk", "k", "d"} <= DIMS[item] else "none"


def pin(item, post_x, up, half, x, far=False, core=None, n=1, conn="c1", end="b2.a"):
    """One pin on the rail's face at z = up * half, its x as given."""
    z = Z[up]
    y = cross(z, x)
    assert dot(x, cross(y, z)) == 1
    cx, cy = core or (0, 0)
    face = up * half
    bearing = -face if far else face - up * LIP
    neck = round(up * (face - bearing), 2)
    assert neck == (2 * half if far else LIP)
    return {
        "id": f"{conn}.k{n}", "connection": conn, "item": f"test-bc:{item}", "end": end,
        **({"at_mm": list(core)} if core else {}),
        "fidelity": level(item),
        "pose": {"origin": [post_x + cx, cy, round(bearing, 2)], "x": list(x), "y": list(y), "z": list(z)},
        "neck_mm": neck, "status": "placed", "by": "seat",
    }


def unplaced(item, reason, text, refs, n=1):
    return {"id": f"c1.k{n}", "connection": "c1", "item": f"test-bc:{item}", "end": "b2.a", "fidelity": level(item),
            "status": "unplaced", "reason": reason, "text": text, **({"refs": refs} if refs else {})}


CORES = [(-20, -20), (20, 20)]


def recipe(up=1, named=None):
    faces = [(named or {}).get(c) or nearest(c, 40) for c in CORES]
    end = "b2.a" if up == 1 else "b2.b"
    return [pin("QC40", 300, up, 40, AXES[f], core=c, n=i + 1, end=end)
            for i, (c, f) in enumerate(zip(CORES, faces))]


# The post rolled 90 degrees about +Z: its +x turns to world +Y.
ROLLED_X = (0, 1, 0)
BRACE = math.degrees(math.acos(1 / math.sqrt(2)))
OFF = 12.0
assert OFF > OPENING / 2  # its axis misses the groove's opening

CASES = {
    "base": [
        pin("QC40", 300, 1, 20, AXES["+y"]),
        pin("QC40", 300, -1, 20, AXES["+y"], conn="c2", end="b3.b"),
    ],
    "a recipe's two pins, in two cores": recipe(),
    "a recipe's two pins, from below": recipe(up=-1),
    "the cross hole at (20, 20) named on +x": recipe(named={(20, 20): "+x"}),
    "a head on the far face": [pin("QC40-FAR", 300, 1, 20, AXES["+y"], far=True)],
    "a head on the far face, its height not given": [
        pin("QC40-FAR-NOK", 300, 1, 20, AXES["+x"], far=True)
    ],
    "a pin with no cross hole": [pin("QC40-PLAIN", 300, 1, 20, AXES["+x"])],
    "a pin with no cross hole, its post rolled 90 degrees": [
        pin("QC40-PLAIN", 300, 1, 20, ROLLED_X)
    ],
    "a spacer under the post": [pin("QC40", 300, 1, 20, AXES["+y"])],
    "a 45 degree brace": [
        unplaced("QC40", "angled", f"b2 is {BRACE:.2f}° off square to b1's face +y", ["b1", "b2"])
    ],
    "the post off the groove": [
        unplaced("QC40", "no-seat", "derive seats no head for test-bc:QC40 at b2.a, and Problems says why",
                 ["b2"])
    ],
    "two counted in one place": [
        unplaced("QC40", "counted", "2 x test-bc:QC40 stand in one place at b2.a, where one fits",
                 ["b2"], n + 1)
        for n in range(2)
    ],
}


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    with open(os.path.join(here, "expected.json"), encoding="utf-8") as f:
        expected = json.load(f)
    by_name = {"base": expected["expect"], **{c["name"]: c["expect"] for c in expected["cases"]}}
    mismatches = [f"{n}: not worked by hand" for n in by_name if n not in CASES]
    for name, got in CASES.items():
        print(f"{name}:")
        for r in got:
            if r["status"] == "unplaced":
                print(f"  {r['id']} {r['reason']}: {r['text']}")
            else:
                p = r["pose"]
                print(f"  {r['id']} {r['item']} {r['end']} {r.get('at_mm', '')} O {p['origin']} x {p['x']} "
                      f"y {p['y']} z {p['z']} neck {r['neck_mm']}")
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
