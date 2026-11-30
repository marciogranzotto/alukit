"""G54, both ends of a bar, mirrored joints and wide faces, worked by hand.

This script is the hand calculation of G54's connector records, written independently of AluKit: it
imports nothing from it and works each from the case's geometry with plain arithmetic. Every bar
and bracket lies along the world axes. It prints the records and checks them against expected.json
beside it.

Run: python3 -I tests/fixtures/golden-gen/G54/by_hand.py (exit 1 on any mismatch).

The rules (docs/notes/butt-connectors-3d-plan.md, section 2.3):

- z is the through face's outward normal (down, below the rail), x the post's side's, and
  y = z x x, so the frame is always a rotation and a bracket is never turned inside out.
- With the mount planes at x0 and z0 in the bracket's frame, its origin is x0 short of the post's
  side along x and z0 short of the rail's face along z.
- Across, every base hole is on a groove line of the rail's face and every standing hole on one of
  the post's side. An 80 face has two grooves, 20 either side of its centre.
- Each hole, Ø9, is wholly on its bar.
- `across_mm` is the origin's offset from the side's centre line along the station's u, which is
  the post's +y (world +Y) on its x sides, whichever way the bracket's y runs. Places are ordered
  by side (+x before -x), then by across_mm.
- A choice whose side has another place says `several`: a saved side needs its across_mm there. On an
  80 face that is each side with both of its grooves, and on a 40 face none.
- Its level, `fidelity`, says what it can be drawn from: each bracket here gives a box and no shape,
  so `box`.
"""

import json
import os

TOL, PAD, R = 0.01, 0.1, 4.5

# Per bracket: its mount planes' x0 and z0, its box, its base holes (x, y) and standing holes (y, z).
BRACKETS = {
    "B100": (0, 0, ((0, 100), (-19, 19), (0, 100)), [(35, 0), (90, 0)], [(0, 35), (0, 90)]),
    "B38": (0, 0, ((0, 38), (-14, 14), (0, 38)), [(25, 0)], [(0, 25)]),
    "B38-PLANES": (3, 5, ((3, 41), (-14, 14), (5, 43)), [(28, 0)], [(0, 30)]),
    "B38-OFFSET": (0, 0, ((0, 38), (-14, 24), (0, 38)), [(25, 0)], [(10, 25)]),
    "B38-HAND": (0, 0, ((0, 38), (-14, 54), (0, 38)), [(25, 0)], [(40, 25)]),
    "B78": (
        0, 0, ((0, 100), (-39, 39), (0, 100)),
        [(35, -20), (90, -20), (35, 20), (90, 20)], [(-20, 35), (-20, 90), (20, 35), (20, 90)],
    ),
}
GROOVES = {40: [0], 80: [-20, 20]}  # along Y, on the rail's top and underside and the post's x sides
RAIL = (0, 600)


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def dot(a, b):
    return sum(p * q for p, q in zip(a, b))


def between(a, b):
    return (min(a, b), max(a, b))


def into(a, b):
    return all(min(p[1], q[1]) - max(p[0], q[0]) > TOL for p, q in zip(a, b))


def on_line(v, lines):
    return any(abs(v - g) <= TOL for g in lines)


def places(bracket, w, post_x, up, length):
    """Each side's places, or the first step that fails, for a w x w post on a w x w rail."""
    x0, z0, box, base, stand = BRACKETS[bracket]
    grooves = GROOVES[w]
    z = (0, 0, up)
    out, fails = [], []
    for face, sx in (("+x", 1), ("-x", -1)):
        x = (sx, 0, 0)
        y = cross(z, x)
        assert dot(x, cross(y, z)) == 1
        sy = y[1]
        # The origin: its mount planes on the post's side and on the rail's face.
        ox = post_x + sx * (w / 2 - x0)
        oz = up * (w / 2 - z0)
        assert ox + sx * x0 == post_x + sx * w / 2 and oz + up * z0 == up * w / 2
        # Every place of the first base hole on a groove, kept when all the holes are on grooves.
        tries = sorted({g - sy * base[0][1] for g in grooves})
        lined = [
            oy for oy in tries
            if all(on_line(oy + sy * h[1], grooves) for h in base)
            and all(on_line(oy + sy * h[0], grooves) for h in stand)
        ]
        if not lined:
            fails.append((face, "no groove lines up", []))
            continue
        if not all(RAIL[0] - TOL <= ox + sx * h[0] - R and ox + sx * h[0] + R <= RAIL[1] + TOL for h in base):
            fails.append((face, "a hole is past b1's end", ["b1"]))
            continue
        for h in stand:
            from_end = abs(oz + up * h[1]) - w / 2
            assert R <= from_end <= length - w / 2 - R
        for oy in lined:  # ascending in Y, which is the station's u
            out.append({
                "pose": {"origin": [ox, oy, oz], "x": list(x), "y": list(y), "z": list(z)},
                "side": {"face": face, "across_mm": oy},
                "pads": [
                    (between(ox + sx * box[0][0], ox + sx * box[0][1]),
                     between(oy + sy * box[1][0], oy + sy * box[1][1]),
                     between(oz + up * z0, oz + up * (z0 + PAD))),
                    (between(ox + sx * x0, ox + sx * (x0 + PAD)),
                     between(oy + sy * box[1][0], oy + sy * box[1][1]),
                     between(oz + up * box[2][0], oz + up * box[2][1])),
                ],
            })
        fails.append((face, None, []))
    return out, fails


def listed(places):
    """The choices. One whose face has another place says `several`: naming it needs its across."""
    faces = [p["side"]["face"] for p in places]
    return [{**p["side"], **({"several": True} if faces.count(p["side"]["face"]) > 1 else {})} for p in places]


def records(bracket, w, post_x, up=1, length=520, qty=1, chosen=None):
    end = "b2.a" if up == 1 else "b2.b"
    found, fails = places(bracket, w, post_x, up, length)
    choices = listed(found)
    out = []

    def add(body):
        out.append({"id": f"c1.k{len(out) + 1}", "connection": "c1", "item": f"test-bc:{bracket}",
                    "end": end, "fidelity": "box", **body})

    def posed(p):
        return {"pose": p["pose"], "side": p["side"]}

    if not found:
        refs = sorted({r for _, _, rs in fails for r in rs})
        add({"status": "unplaced", "reason": "no-side", "text": "; ".join(f"{f}: {t}" for f, t, _ in fails),
             **({"refs": refs} if refs else {})})
        return out
    if chosen:
        picked = [p for p in found if p["side"] == chosen]
        assert len(picked) == qty == 1
        add({**posed(picked[0]), "status": "placed", "by": "chosen", "choices": choices})
        return out
    meet = any(into(a, b) for i, p in enumerate(found) for q in found[i + 1:] for a in p["pads"] for b in q["pads"])
    if len(found) <= qty and not meet:
        for p in found:
            add({**posed(p), "status": "placed", "by": "fit"})
        return out
    assert qty == 1
    add({**posed(found[0]), "status": "assumed", "why": "sides", "choices": choices})
    return out


CASES = {
    "base": records("B100", 40, 20, up=-1),
    "the top corner, mirrored across x = 300": records("B100", 40, 580),
    "two 80 faces": records("B38", 80, 40, length=640),
    "two 80 faces, 20 across chosen": records("B38", 80, 40, length=640, chosen={"face": "+x", "across_mm": 20}),
    "two 80 faces, two brackets": records("B38", 80, 40, length=640, qty=2),
    "two 80 faces, from below": records("B38", 80, 40, up=-1, length=640),
    "two 80 faces, a wide two-row bracket": records("B78", 80, 40, length=640),
    "two 80 faces, a standing row off every groove": records("B38-OFFSET", 80, 40, length=640),
    "a handed bracket": records("B38-HAND", 80, 40, length=640),
    "a handed bracket at the mirrored joint": records("B38-HAND", 80, 560, length=640),
    "a handed bracket from below": records("B38-HAND", 80, 40, up=-1, length=640),
    "mount planes off the bracket's origin": records("B38-PLANES", 40, 20),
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
            what = r.get("by") or r.get("why") or f"{r['reason']}: {r['text']}"
            pose = r.get("pose", {})
            print(f"  {r['id']} {r['end']} {r['status']} ({what}) {r.get('side', '')} "
                  f"O {pose.get('origin', '')} x {pose.get('x', '')} y {pose.get('y', '')} z {pose.get('z', '')}")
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
