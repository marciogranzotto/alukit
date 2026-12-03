import { rm } from "node:fs/promises";
import { join } from "node:path";
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { editJson, scratchFixtures } from "#core/testing.ts";
import type { V3 } from "../../mesh/model.ts";
import type { Viewer } from "../../viewer/scene.ts";
import { clearShow, hidden, show } from "../focus.ts";
import { type FakeElement, FakePage } from "../inspector/fake-page.ts";
import type { Model } from "../model.ts";
import { model } from "../store.ts";
import { viewOf } from "../testing.ts";
import { Callout } from "./Overlays.tsx";
import { showConnectors, viewer } from "./viewer.ts";

/**
 * What the callout's buttons do (Show in 3D, B §5.3), with its real component drawn on a stand-in
 * page. The viewer is a stand-in too: it keeps what it is asked to frame, pulse and place.
 */

type Box = [V3, V3];

/** To 0.01, and never -0. */
const tidy = (p: V3) => p.map((x) => Math.round(x * 100) / 100 + 0) as unknown as V3;

describe("the callout's buttons, with a connector that reaches past its bars (bc)", () => {
  // G52, its rail cut to 135 mm. Its post stands from x = 0 to 40, up to z = 520, and c1's
  // bracket, 38 wide, reaches 100 along the rail from the post's side: to x = 140.
  const BARS: Box = [
    [0, -20, -20],
    [135, 20, 520],
  ];
  const WITH: Box = [
    [0, -20, -20],
    [140, 20, 520],
  ];
  const POST: Box = [
    [0, -20, 20],
    [40, 20, 520],
  ];

  let root: string;
  let m: Model;
  beforeAll(async () => {
    root = await scratchFixtures();
    const dir = join(root, "golden-gen", "G52");
    await editJson(join(dir, "alukit.json"), (doc) => {
      doc.bars.b1.b = [135, 0, 0];
    });
    m = await viewOf(dir);
    expect(m.derived.connectors).toMatchObject([{ id: "c1.k1", status: "placed", by: "fit" }]);
  });
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  let page: FakePage;
  let framed: Box[];
  let pulsed: string[][];
  /** Where the callout was asked to stand. */
  let placed: V3[];
  beforeEach(async () => {
    page = new FakePage();
    vi.stubGlobal("document", page);
    framed = [];
    pulsed = [];
    placed = [];
    viewer.value = {
      project: (p: V3) => {
        placed.push(tidy(p));
        return undefined;
      },
      onRender: () => () => {},
      fitBox: ([lo, hi]: Box) => framed.push([tidy(lo), tidy(hi)]),
      pulse: (ids: ReadonlySet<string>) => pulsed.push([...ids]),
    } as unknown as Viewer;
    model.value = m;
    show({ refs: ["b2", "c1"] });
    await act(() => render(h(Callout, {}), page.body as never));
    expect(words()).toBe("target 1 of 2");
  });
  afterEach(async () => {
    await act(() => render(null, page.body as never));
    clearShow();
    viewer.value = undefined;
    model.value = undefined;
    showConnectors.value = true;
    hidden.value = new Set();
    vi.unstubAllGlobals();
  });

  const one = (attr: string, value: string): FakeElement => {
    const found = page.body.all((el) => el.attrs.get(attr) === value);
    expect(found, value).toHaveLength(1);
    return found[0] as FakeElement;
  };
  const words = () => one("data-testid", "callout-step").text;
  const press = (label: "Next target" | "Previous target") =>
    act(() => one("aria-label", label).click());

  it.each(["Next target", "Previous target"] as const)(
    "frame a connection with its connector while connectors are on: %s",
    async (button) => {
      await press(button);
      expect(words()).toBe("target 2 of 2");
      expect(framed).toEqual([WITH]);
    },
  );

  it("frame it without its connector while connectors are off", async () => {
    showConnectors.value = false;
    await press("Next target");
    expect(framed).toEqual([BARS]);
  });

  it("frame it without its connector while it is hidden, but with it while its bars are", async () => {
    hidden.value = new Set(["c1"]);
    await press("Next target");
    hidden.value = new Set(["b1", "b2"]);
    await press("Next target");
    await press("Next target");
    expect(framed).toEqual([BARS, POST, WITH]);
  });

  it.each([true, false])(
    "step, pulse and place the callout the same with connectors on or off: %s",
    async (on) => {
      showConnectors.value = on;
      placed.length = 0;
      await press("Next target");
      expect(words()).toBe("target 2 of 2");
      await press("Next target");
      expect(words()).toBe("target 1 of 2");
      expect(pulsed).toEqual([["c1", "b2", "b1"], ["b2"]]);
      // At the post's end, on the rail's top face, then at the middle of the post's design line.
      expect(placed).toEqual([
        [20, 0, 20],
        [20, 0, 260],
      ]);
      expect(framed[1]).toEqual(POST);
    },
  );
});
