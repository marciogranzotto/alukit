"""The rule that names what makes the catalog's list slower to scroll, from the traced runs
(catalog-pictures.md, "The traced tests" and "The rule that names a cause"). Fixed, and checked on
made-up data, before either traced test ran. It needs numpy.

usage: catalog-pictures-trace.py <SwiftShader results.jsonl> <GPU results.jsonl>
       catalog-pictures-trace.py --check      the rule on made-up data
       catalog-pictures-trace.py --simulate   how often it names a cause where nothing differs

A run keeps `work` (each trace event's ms during the scroll, summed by name), `gaps` (each of 120
frames' length, ms), `types` (each frame's ms in each type of work, as a union over threads, in
the order of the file's `types`) and `counts` (image decodes during the scroll, and more).
"""
import json
import sys

import numpy as np

SEED, DRAWS = 20261202, 20_000
SLOW, NORMAL = 25.0, 18.0
#: A version with fewer slow frames than this has no breakdown to support a cause.
MIN_SLOW = 5
#: A run gives a slow frame a baseline only if it has this many normal frames.
MIN_NORMAL = 20
#: The share of the extra work that turning a cause off must remove, at least.
HALF = 0.5
#: Main against itself, on the work per frame: a lower p means the runs cannot be compared.
CONTROL = 0.05
#: The preloaded version counts as preloaded if at least this share of its runs decoded nothing.
HELD = 0.95

#: Phase C's planned kinds of work, by the trace's event names.
KINDS = {
    "raster": ("RasterTask",),
    "gpu": ("GPUTask",),
    "page": ("UpdateLayoutTree", "Layout", "PrePaint", "Paint", "Layerize", "Commit"),
    "decode": ("ImageDecodeTask", "ImageUploadTask"),
}

DRAW = {"raster", "gpu"}
#: For each slow version: each candidate, the version with it turned off, and the types of work
#: that may be the largest part of a slow frame for the breakdown to support it.
CANDIDATES = {
    "none": {
        "H1, the rounded clip": ("none-clip", DRAW),
        "H2, the dashed border": ("none-dash", DRAW | {"paint"}),
        "H3, the symbol": ("none-symbol", DRAW | {"paint"}),
        "H4, the 56 px rows": ("none-box", DRAW | {"paint", "layout"}),
    },
    "photos": {
        "H1, the rounded clip": ("photos-clip", DRAW),
        "H4, the 56 px rows": ("photos-box", DRAW | {"paint", "layout"}),
        "H5, decoding or uploading the photos": ("photos-image", {"decode"}),
    },
}
#: H6: everything of the version off at once. Photos have no "no picture" box, so no H2 or H3.
ALL_OFF = {
    "none": ("none-all", DRAW | {"paint", "layout"}),
    "photos": ("photos-clip-box", DRAW | {"paint", "layout"}),
}
#: The types that the preloaded version can tell apart from what both versions with photos do. It
#: fetches, adds and decodes every photo first, but it draws them during the scroll all the same,
#: and its rows keep their observers. `script` holds the observers' callbacks, the fetched blobs
#: and the state changes together.
NAMEABLE = {
    "decode": "decoding or uploading the photos",
    "gc": "garbage collection",
}


say = print


def load(path, test):
    meta, blocks, failed, end = None, [], [], None
    for line in open(path, encoding="utf-8"):
        o = json.loads(line)
        if "meta" in o:
            meta = o["meta"]
        elif "end" in o:
            end = o["end"]
        elif "block" in o:
            (failed if "failed" in o else blocks).append(o)
    if meta is None or meta["test"] != test or meta["trial"]:
        raise SystemExit(f"{path}: not the results of test {test}")
    if end is None or len(blocks) != meta["blocks"] or end["complete"] != meta["blocks"] or end["failed"] != len(failed):
        raise SystemExit(f"{path}: it did not finish as planned")
    return meta, blocks, failed


def work(run):
    """An amount of work, not a time: some of it ran side by side."""
    return sum(run["work"].get(n, 0.0) for names in KINDS.values() for n in names) / run["frames"]


def column(blocks, version, what=work):
    return np.array([what(b["runs"][version]) for b in blocks])


def interval(d):
    """The mean of the blocks' differences, and its 95% bootstrap interval over blocks."""
    r = np.random.default_rng(SEED)
    m = d[r.integers(0, len(d), (DRAWS, len(d)))].mean(1)
    return float(d.mean()), float(np.quantile(m, 0.025)), float(np.quantile(m, 0.975))


def swap(a, b):
    """Two-sided p for a against b, swapping the two within each block at random."""
    r = np.random.default_rng(SEED)
    d = a - b
    t = abs(d.mean())
    hits = sum(int(np.sum(np.abs((r.choice([-1.0, 1.0], (9_999, len(d))) * d).mean(1)) >= t - 1e-12)) for _ in range(10))
    return (1 + hits) / (1 + 99_990)


def dominant(blocks, version, types):
    """For each frame over 25 ms: the type of work that grew most over the same run's normal frames
    (18 ms or less, and at least three frames from any slow one), or None if none grew, or the
    run has too few normal frames. Its growth is the largest part of the time beyond 16.7 ms."""
    out = []
    for b in blocks:
        run = b["runs"][version]
        gaps, spent = np.array(run["gaps"]), np.array(run["types"])
        slow = np.flatnonzero(gaps > SLOW)
        if len(slow) == 0:
            continue
        far = np.array([np.all(np.abs(i - slow) > 2) for i in range(len(gaps))])
        normal = np.flatnonzero((gaps <= NORMAL) & far)
        for i in slow:
            if len(normal) < MIN_NORMAL:
                out.append(None)
                continue
            grew = spent[i] - spent[normal].mean(0)
            out.append(types[int(np.argmax(grew))] if grew.max() > 0 else None)
    return out


def tally(found):
    return ", ".join(f"{k or 'none'} {found.count(k)}" for k in sorted(set(found), key=lambda k: (-found.count(k), str(k))))


def swiftshader(meta, blocks):
    """The verdict on each slow version, decided apart: one's cause says nothing about the other's."""
    p = swap(column(blocks, "main1"), column(blocks, "main2"))
    say(f"  main against itself, work per frame: p = {p:.4f} (flagged below {CONTROL})")
    main = (column(blocks, "main1") + column(blocks, "main2")) / 2
    verdicts = {}
    for version, candidates in CANDIDATES.items():
        on = column(blocks, version)
        extra, lo, hi = interval(on - main)
        found = dominant(blocks, version, meta["types"])
        say(f"\n  {version}: extra work {extra:+.4f} ms a frame (95% {lo:+.4f} to {hi:+.4f}); "
              f"{len(found)} frames over 25 ms, whose largest growth was: {tally(found) or 'none'}")

        def test(name, off, allowed):
            cut, a, b = interval(on - column(blocks, off))
            enough = extra > 0 and cut >= HALF * extra and a > 0
            backed = len(found) >= MIN_SLOW and 2 * sum(t in allowed for t in found) >= len(found)
            say(f"    {name} ({off}): removes {cut:+.4f} (95% {a:+.4f} to {b:+.4f}), {cut / extra if extra else 0:.0%} of the extra; "
                  f"work {'passes' if enough else 'fails'}, breakdown {'supports it' if backed else 'does not'} ({', '.join(sorted(allowed))})")
            return enough and backed

        passed = [name for name, (off, allowed) in candidates.items() if test(name, off, allowed)]
        together = test("H6, all at once", *ALL_OFF[version])
        if p < CONTROL:
            verdicts[version] = ("unsettled", "main differs from itself")
        elif lo <= 0:
            verdicts[version] = ("unsettled", "its extra work is not clearly above 0")
        elif len(found) < MIN_SLOW:
            verdicts[version] = ("unsettled", f"under {MIN_SLOW} slow frames")
        elif len(passed) > 1:
            verdicts[version] = ("unsettled", f"more than one passes: {'; '.join(passed)}")
        elif passed:
            verdicts[version] = ("named", passed[0])
        elif together:
            verdicts[version] = ("combination", "H6: no candidate passes alone, and all at once does")
        else:
            verdicts[version] = ("unsettled", "nothing passes")
    return verdicts


def gpu(meta, blocks):
    """The verdict on the version with photos on the GPU."""
    found = dominant(blocks, "photos", meta["types"])
    say(f"  photos: {len(found)} frames over 25 ms, whose largest growth was: {tally(found) or 'none'}")
    decodes = ("ImageDecodeTask", "Decode Image", "Decode LazyPixelRef")
    clean = [sum(b["runs"]["photos-warm"]["counts"][n] for n in decodes) == 0 for b in blocks]
    held = np.mean(clean) >= HELD
    say(f"  preloaded: {sum(clean)} of {len(clean)} runs decoded nothing during the scroll "
          f"(at least {HELD:.0%} must, to count as preloaded)")
    if len(found) < MIN_SLOW:
        return ("unsettled", f"under {MIN_SLOW} slow frames")
    top = max(set(found), key=lambda t: (found.count(t), str(t)))
    if 2 * found.count(top) < len(found) or sum(found.count(t) == found.count(top) for t in set(found)) > 1:
        return ("unsettled", "no one type is the largest in at least half of the slow frames")
    if top is None:
        return ("unsettled", "no type grew in the slow frames, or their runs have too few normal frames")
    if top not in NAMEABLE:
        return ("unsettled", f"the largest type is {top}, which preloading cannot tell apart from what both versions do")
    if not held:
        return ("unsettled", "the preloaded version still decoded during the scroll, so it does not separate the causes")
    k = meta["types"].index(top)
    # Only frames of 25 ms or less: the rare slow ones must not decide what differs between versions.
    spent = lambda run: float(np.mean([f[k] for f, g in zip(run["types"], run["gaps"]) if g <= SLOW]))  # noqa: E731
    on, off, main = (column(blocks, n, spent) for n in ("photos", "photos-warm", "main1"))
    extra, lo, hi = interval(on - main)
    cut, a, b = interval(on - off)
    say(f"  {top}, over the frames of {SLOW:.0f} ms or less: {extra:+.4f} ms a frame over main (95% {lo:+.4f} to {hi:+.4f}); "
          f"preloading removes {cut:+.4f} (95% {a:+.4f} to {b:+.4f}), {cut / extra if extra else 0:.0%} of it")
    if lo <= 0:
        return ("unsettled", f"its extra {top} work is not clearly above 0")
    if cut < HALF * extra or a <= 0:
        return ("unsettled", f"preloading does not remove half of the extra {top} work")
    return ("named", NAMEABLE[top])


def verdict(verdicts):
    """Only a named cause for every slow case allows a fix; a combination or an unsettled one stops."""
    return all(v[0] == "named" for v in verdicts.values())


def main(c_path, g_path):
    results = {}
    # Both files must be whole before anything of either is shown.
    files = [(test, decide, load(path, test)) for path, test, decide in ((c_path, "C", swiftshader), (g_path, "G", gpu))]
    for test, decide, (meta, blocks, failed) in files:
        l0 = np.array([b["load0"] for b in blocks])
        say(f"\n=== {'SwiftShader' if test == 'C' else 'the GPU'}: {len(blocks)} complete blocks, {len(failed)} failed "
              f"{[f['failed'] for f in failed]}; Chromium {meta['chromium']}; {meta['webgl']}")
        say(f"  load at a block's start: min {l0.min():.1f}, median {np.median(l0):.1f}, max {l0.max():.1f}")
        places = [sum(b["order"][i] == n for b in blocks) for n in meta["names"] for i in range(len(meta["names"]))]
        say(f"  each version took each place in the order {min(places)} to {max(places)} times")
        for name in meta["names"]:
            runs = [b["runs"][name] for b in blocks]
            kinds = "; ".join(f"{k} {np.mean([sum(r['work'].get(n, 0.0) for n in ns) / r['frames'] for r in runs]):.4f}" for k, ns in KINDS.items())
            say(f"  {name:16} work per frame: {kinds} (ms)")
        got = decide(meta, blocks)
        if test == "C":
            results.update({f"SwiftShader, {v}": r for v, r in got.items()})
        else:
            results["the GPU, photos"] = got
    say("\n=== Verdicts")
    for case, (state, why) in results.items():
        say(f"  {case}: {state.upper()}: {why}")
    say("  Every slow case has a named cause: a fix may start." if verdict(results)
          else "  STOP: report everything, and change no code.")
    return results


# --- The rule on made-up data -----------------------------------------------------------------

TYPES = ["script", "observer", "layout", "paint", "raster", "gpu", "decode", "gc", "fetch", "compositing", "other", "idle"]


def fake_run(r, ms_a_frame, slow_type="raster", n_slow=0, kind="RasterTask", decodes=0, normal=True, spent=None):
    """A made-up run: `ms_a_frame` of work, and `n_slow` frames of 40 ms whose time grew in one type."""
    gaps = np.round(r.normal(16.7, 0.2, 120), 2)
    if not normal:
        gaps += 4
    spent_by_frame = np.abs(r.normal(0.3, 0.05, (120, len(TYPES))))
    spent_by_frame[:, TYPES.index("idle")] = 12.0
    for t, ms in (spent or {}).items():
        spent_by_frame[:, TYPES.index(t)] += ms
    for i in r.choice(np.arange(10, 110), n_slow, replace=False):
        gaps[i] = 40.0
        spent_by_frame[i, TYPES.index(slow_type)] += 23.0
    return {
        "frames": 120, "gaps": gaps.tolist(), "types": spent_by_frame.tolist(),
        "work": {kind: 120 * ms_a_frame},
        "counts": {"ImageDecodeTask": decodes, "Decode Image": 0, "Decode LazyPixelRef": 0},
    }


def fake_c(extra, slow=None, main_gap=0.0, blocks=26, n_slow=1, seed=7):
    """Made-up SwiftShader blocks. `extra` maps a version to its work over main's, in ms a frame;
    a version without one has its base version's. `slow` maps a version to its slow frames' type."""
    r = np.random.default_rng(seed)
    slow = slow or {"none": "raster", "photos": "raster"}
    out = []
    for b in range(blocks):
        shared = r.normal(0, 0.1)  # a busier block is busier for every version
        runs = {}
        for v in ["main1", "main2", "none", "photos", *(o for c in CANDIDATES.values() for o, _ in c.values()), *(o for o, _ in ALL_OFF.values())]:
            base = "none" if v.startswith("none") else "photos"
            more = 0.0 if v.startswith("main") else extra.get(v, extra.get(base, 0.0))
            if v == "main2":
                more = main_gap
            n = n_slow if v in slow else 0
            runs[v] = fake_run(r, 2.0 + shared + more + r.normal(0, 0.03), slow.get(v, "raster"), n)
        out.append({"block": b, "runs": runs, "load0": 10.0})
    return {"types": TYPES}, out


def fake_g(slow_type="decode", n_slow=8, warm_ms=0.0, on_ms=0.4, decodes=0, normal=True, blocks=132, seed=8):
    """Made-up GPU blocks, whose photos add `on_ms` of `slow_type` to every frame."""
    r = np.random.default_rng(seed)
    at = set(r.choice(blocks, min(n_slow, blocks), replace=False).tolist())
    types = [slow_type] if isinstance(slow_type, str) else list(slow_type)
    out = []
    for b in range(blocks):
        kind = types[b % len(types)]
        out.append({"block": b, "load0": 10.0, "runs": {
            "main1": fake_run(r, 2.0),
            "photos": fake_run(r, 2.0, kind, 1 if b in at else 0, normal=normal, spent={types[0]: on_ms}),
            "photos-warm": fake_run(r, 2.0, decodes=decodes if b % 10 == 0 else 0, spent={types[0]: warm_ms}),
        }})
    return {"types": TYPES}, out


def check():
    both = {"none": 0.5, "photos": 0.5}
    h1 = {**both, "none-clip": 0.05, "none-all": 0.05, "photos-clip": 0.05, "photos-clip-box": 0.05}
    cases = [
        ("one cause, the clip, with and without photos", fake_c(h1),
         {"none": ("named", "H1"), "photos": ("named", "H1")}),
        ("different causes without photos and with them",
         fake_c({**both, "none-dash": 0.05, "none-all": 0.05, "photos-image": 0.05}, {"none": "paint", "photos": "decode"}),
         {"none": ("named", "H2"), "photos": ("named", "H5")}),
        ("two candidates both pass", fake_c({**both, "none-clip": 0.05, "none-box": 0.05, "none-all": 0.0, "photos-clip": 0.05, "photos-box": 0.05, "photos-clip-box": 0.0}),
         {"none": ("unsettled", "more than one"), "photos": ("unsettled", "more than one")}),
        ("H6, only all at once", fake_c({**both, "none-clip": 0.35, "none-box": 0.35, "none-dash": 0.4, "none-symbol": 0.4, "none-all": 0.05, "photos-clip": 0.35, "photos-box": 0.35, "photos-clip-box": 0.05}),
         {"none": ("combination", "H6"), "photos": ("combination", "H6")}),
        ("no extra work, with slow frames all the same", fake_c({}),
         {"none": ("unsettled", "not clearly above 0"), "photos": ("unsettled", "not clearly above 0")}),
        ("nothing different, and no slow frames", fake_c({}, n_slow=0),
         {"none": ("unsettled", ""), "photos": ("unsettled", "")}),
        ("too few slow frames", fake_c(h1, n_slow=0), {"none": ("unsettled", "under 5"), "photos": ("unsettled", "under 5")}),
        ("the clip removes the work, but the slow frames waited", fake_c(h1, {"none": "idle", "photos": "idle"}),
         {"none": ("unsettled", "nothing passes"), "photos": ("unsettled", "nothing passes")}),
        ("hiding the images helps, but drawing grew, not decoding", fake_c({**both, "photos-image": 0.05}, {"none": "raster", "photos": "raster"}),
         {"none": ("unsettled", "nothing passes"), "photos": ("unsettled", "nothing passes")}),
        ("a cause without photos says nothing about one with them", fake_c({**both, "none-clip": 0.05, "none-all": 0.05}),
         {"none": ("named", "H1"), "photos": ("unsettled", "nothing passes")}),
        ("main differs from itself", fake_c(h1, main_gap=0.3),
         {"none": ("unsettled", "differs from itself"), "photos": ("unsettled", "differs from itself")}),
    ]
    gpu_cases = [
        ("decoding, which preloading removes", fake_g(), ("named", "decoding")),
        ("garbage collection, which preloading removes", fake_g("gc"), ("named", "garbage")),
        ("decoding, which preloading does not remove", fake_g(warm_ms=0.35), ("unsettled", "does not remove half")),
        ("decoding in the slow frames alone, not over all of them", fake_g(on_ms=0.0, warm_ms=0.0, n_slow=5), ("unsettled", "")),
        ("script, whose parts the trace cannot tell apart", fake_g("script"), ("unsettled", "script")),
        ("drawing, which both versions do", fake_g("raster"), ("unsettled", "raster")),
        ("no page work: waiting for the Mac", fake_g("idle"), ("unsettled", "idle")),
        ("four slow frames", fake_g(n_slow=4), ("unsettled", "under 5")),
        ("no one type in half of the slow frames", fake_g(("decode", "raster", "script"), n_slow=132), ("unsettled", "no one type")),
        ("two types in half of them each", fake_g(("decode", "raster"), n_slow=132), ("unsettled", "no one type")),
        ("preloaded photos still decoded", fake_g(decodes=3), ("unsettled", "still decoded")),
        ("no normal frames to compare with", fake_g(normal=False), ("unsettled", "too few normal frames")),
    ]
    bad = []
    for name, (meta, blocks), want in cases:
        print(f"\n--- SwiftShader: {name}")
        got = swiftshader(meta, blocks)
        ok = all(got[v][0] == want[v][0] and want[v][1] in got[v][1] for v in want)
        print(f"  {'ok' if ok else 'WRONG'}: {got}")
        bad += [] if ok else [name]
    for name, (meta, blocks), want in gpu_cases:
        print(f"\n--- GPU: {name}")
        got = gpu(meta, blocks)
        ok = got[0] == want[0] and want[1] in got[1]
        print(f"  {'ok' if ok else 'WRONG'}: {got}")
        bad += [] if ok else [name]
    named = {"a": ("named", "x"), "b": ("named", "y"), "c": ("named", "z")}
    for name, v, want in (
        ("every case named", named, True),
        ("one a combination", {**named, "b": ("combination", "H6")}, False),
        ("one unsettled", {**named, "c": ("unsettled", "")}, False),
    ):
        print(f"\n--- The whole verdict: {name}")
        print(f"  {'ok' if verdict(v) == want else 'WRONG'}")
        bad += [] if verdict(v) == want else [name]
    print(f"\n{len(cases) + len(gpu_cases) + 3 - len(bad)} of {len(cases) + len(gpu_cases) + 3} made-up cases as expected"
          + (f"; wrong: {bad}" if bad else ""))
    return not bad


def simulate(n=200):
    """With nothing different but every version's own slow frames, how often is a cause named?"""
    global say
    say = lambda *_: None  # noqa: E731
    named = combined = gpu_named = 0
    for i in range(n):
        got = swiftshader(*fake_c({}, seed=1000 + i))
        named += sum(v[0] == "named" for v in got.values())
        combined += sum(v[0] == "combination" for v in got.values())
        gpu_named += gpu(*fake_g("decode", on_ms=0.0, seed=1000 + i))[0] == "named"
    print(f"{n} made-up experiments with nothing different, whose slow frames all point at one type: "
          f"SwiftShader named a cause in {named} of {2 * n} cases and H6 in {combined}; the GPU in {gpu_named} of {n}")


if __name__ == "__main__":
    if sys.argv[1:] == ["--check"]:
        sys.exit(0 if check() else 1)
    if sys.argv[1:] == ["--simulate"]:
        sys.exit(simulate())
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
