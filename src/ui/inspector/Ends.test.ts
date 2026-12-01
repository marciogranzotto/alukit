import { cp, rm } from "node:fs/promises";
import { join } from "node:path";
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { editJson, scratchFixtures } from "#core/testing.ts";
import type { ProjectHost } from "../../server/host.ts";
import type { Grab, Hit, ToolPointer, Viewer } from "../../viewer/scene.ts";
import { select, selection } from "../focus.ts";
import type { Model } from "../model.ts";
import { busy, model, notice } from "../store.ts";
import { endPick } from "../tools/wire/ends.ts";
import { createTools, type Tools } from "../tools/wiring.ts";
import { EndRows } from "./Ends.tsx";
import { type FakeElement, FakePage } from "./fake-page.ts";

/**
 * Freeing an end from its joint on a page older than another writer's step: every way the app
 * does it, with the real rows and the real end pick, sent to a real host. What the pick hits is
 * given, since there is no WebGL here; press.test.ts picks it with real rays.
 */

type O = Record<string, unknown>;

let root: string;
beforeAll(async () => {
  root = await scratchFixtures();
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

const post = (x: number): O => ({ item: "test-bc:Q40", a: [x, 0, 0], b: [x, 0, 520] });
/** A rail with three posts on it. */
const POSTS: O = {
  b1: { item: "test-bc:Q40", a: [0, 0, 0], b: [900, 0, 0] },
  b2: post(200),
  b3: post(450),
  b4: post(700),
};
/** The rail with a post at each end, a bar beside it, and a post that its end a can stop at. */
const CORNERS: O = {
  b1: { item: "test-bc:Q40", a: [0, 0, 0], b: [900, 0, 0] },
  b2: post(0),
  b3: post(900),
  b5: { item: "test-bc:Q40", a: [0, 100, 0], b: [900, 100, 0] },
  b6: { item: "test-bc:Q40", a: [-100, 0, -200], b: [-100, 0, 300] },
};

interface Case {
  bars: O;
  /** The joint as the page has it. */
  joint: O;
  /** The end that the page frees, and the face and the end that it can be given instead. */
  bar: string;
  face: [bar: string, face: string];
  flush: string;
  /** What another writer does to the joint first. */
  theirs: O;
  /** The joint once the end is freed from what they left. */
  freed: O;
}

const BUTT: O = { type: "butt", through: "b1", connector: "test-bc:B100" };
const CASES: [string, Case][] = [
  [
    "saves another end's side, and the page takes out its own end's, the only one it has",
    {
      bars: POSTS,
      joint: { ...BUTT, ends: ["b2.a", "b3.a"], connector_sides: { "b2.a": ["-x"] } },
      bar: "b2",
      face: ["b1", "+y"],
      flush: "b3.a",
      theirs: { connector_sides: { "b3.a": ["+x"] } },
      freed: { ...BUTT, ends: ["b3.a"], connector_sides: { "b3.a": ["+x"] } },
    },
  ],
  [
    "adds an end",
    {
      bars: POSTS,
      joint: { ...BUTT, ends: ["b2.a", "b3.a"] },
      bar: "b2",
      face: ["b1", "+y"],
      flush: "b3.a",
      theirs: { ends: ["b2.a", "b3.a", "b4.a"] },
      freed: { ...BUTT, ends: ["b3.a", "b4.a"] },
    },
  ],
  [
    "adds an end to a joint that the page has one end of",
    {
      bars: POSTS,
      joint: { ...BUTT, ends: ["b2.a"] },
      bar: "b2",
      face: ["b1", "+y"],
      flush: "b3.a",
      theirs: { ends: ["b2.a", "b3.a"] },
      freed: { ...BUTT, ends: ["b3.a"] },
    },
  ],
  [
    "changes how it goes through, and the page keeps its other end",
    {
      bars: CORNERS,
      joint: { ...BUTT, ends: ["b2.a", "b3.a"] },
      bar: "b1",
      face: ["b6", "+x"],
      flush: "b5.a",
      theirs: { through_end: "node" },
      freed: { ...BUTT, ends: ["b2.a", "b3.a"], through_end: { end: "b", mode: "node" } },
    },
  ],
  [
    "adds an end where it goes through too, and the page takes out its only one",
    {
      bars: CORNERS,
      joint: { ...BUTT, ends: ["b2.a"] },
      bar: "b1",
      face: ["b6", "+x"],
      flush: "b5.a",
      theirs: { ends: ["b2.a", "b3.a"], through_end: "cover" },
      freed: { ...BUTT, ends: ["b2.a", "b3.a"], through_end: { end: "b", mode: "cover" } },
    },
  ],
];

const STALE = "the project changed meanwhile; try again on the new revision";

describe("freeing an end on a page older than another writer's step", () => {
  let page: FakePage;
  let host: ProjectHost;
  let tools: Tools | undefined;
  let grab: Grab | undefined;
  /** What the pick in the view hits. */
  let hit: Hit | undefined;
  /** Each request the page sent. */
  let sent: O[];
  let copies = 0;

  beforeEach(() => {
    page = new FakePage();
    sent = [];
    vi.stubGlobal("document", page);
    vi.stubGlobal("sessionStorage", { getItem: () => null });
    vi.stubGlobal("requestAnimationFrame", () => 0);
    vi.stubGlobal("cancelAnimationFrame", () => {});
    vi.stubGlobal("fetch", async (_path: string, o: { body: string }) => {
      const request = JSON.parse(o.body) as O;
      sent.push(request);
      const r = await host.commands(request as never);
      const refused = !r.ok && r.kind === "refused" ? 422 : 409;
      return { status: r.ok ? 200 : refused, json: async () => r };
    });
  });
  afterEach(async () => {
    await act(() => render(null, page.body as never));
    tools?.dispose();
    tools = undefined;
    endPick.value = undefined;
    selection.value = new Set();
    model.value = undefined;
    notice.value = undefined;
    await host.close();
    vi.unstubAllGlobals();
  });

  async function open({ bars, joint }: Case): Promise<void> {
    const dir = join(root, "golden-gen", `G56-ends-${++copies}`);
    await cp(join(root, "golden-gen", "G56"), dir, { recursive: true });
    await editJson(join(dir, "alukit.json"), (d: O) => {
      d.bars = bars;
      d.connections = { c1: joint };
    });
    const { ProjectHost } = await import("../../server/host.ts");
    host = await ProjectHost.open({ dir, watch: false });
  }
  async function view(): Promise<Model> {
    const { viewModel } = await import("../../server/view.ts");
    return JSON.parse(JSON.stringify(viewModel(host.snapshot()))) as Model;
  }
  const c1 = (m: Model) => (m.doc.connections as { c1?: O }).c1;

  function get(id: string): FakeElement {
    const el = page.body.all((x) => x.attrs.get("data-testid") === id)[0];
    if (!el) throw new Error(`nothing has the test id ${id}: ${page.body.text}`);
    return el;
  }
  /** Does it, and waits for the answer to what it sends. */
  async function settle(press: () => void): Promise<void> {
    await act(async () => {
      press();
      await vi.waitFor(() => expect(busy.value).toBe(false));
    });
  }
  /** The bar's rows, drawn from a model, as the inspector draws them. */
  const rows = (m: Model, id: string) =>
    act(() => render(h(EndRows, { m, id }), page.body as never));

  /** A press in the view while a pick is armed, on what `hit` gives. */
  async function pick({ bar }: Case, kind: "face" | "end", on: Partial<Hit>): Promise<void> {
    hit = on as Hit;
    select([bar], "replace");
    const own: Partial<Viewer> = {
      canvas: { style: {} } as HTMLCanvasElement,
      ray: () => ({ o: [0, 0, 0], d: [0, 1, 0] }),
      project: () => [0, 0],
      pickAt: () => hit,
      setGrab(g) {
        grab = g;
      },
    };
    const viewer = new Proxy(own, {
      get: (t, k) =>
        k in t
          ? t[k as keyof Viewer]
          : typeof k === "string" && /^on[A-Z]/.test(k)
            ? () => () => undefined
            : () => undefined,
    }) as Viewer;
    tools?.dispose();
    tools = createTools(viewer);
    endPick.value = { bar, end: "a", kind };
    const e = { clientX: 0, clientY: 0 } as ToolPointer;
    await settle(() => expect(grab?.press(e)).toBe(true));
  }

  interface Way {
    name: string;
    /** Whether it is made from the model its rows were drawn from, which the store can be ahead of. */
    rows: boolean;
    act(c: Case, m: Model): Promise<void>;
    /** The end's own plane that it leaves, if any. */
    plane?(c: Case): O;
  }
  const choose = async (c: Case, m: Model, kind: "face" | "end", field: string, value: string) => {
    await rows(m, c.bar);
    await act(() => get("end-plane-a").choose(kind));
    await settle(() => get(field).choose(value));
  };
  const face = (c: Case) => ({ face: { bar: c.face[0], face: c.face[1] } });
  const flush = (c: Case) => ({ of: c.flush });
  const ways: Way[] = [
    {
      name: "Free",
      rows: true,
      async act(c, m) {
        await rows(m, c.bar);
        await settle(() => get("end-detach-a").click());
      },
    },
    {
      name: "a face chosen",
      rows: true,
      act: (c, m) => choose(c, m, "face", "end-face-a", c.face.join(" ")),
      plane: face,
    },
    {
      name: "an end chosen",
      rows: true,
      act: (c, m) => choose(c, m, "end", "end-flush-a", c.flush),
      plane: flush,
    },
    {
      name: "a face picked",
      rows: false,
      act: (c) => pick(c, "face", { id: c.face[0], face: c.face[1] } as Partial<Hit>),
      plane: face,
    },
    {
      name: "an end picked",
      rows: false,
      act: (c) => pick(c, "end", { id: c.flush.split(".")[0] as string, face: "a" }),
      plane: flush,
    },
  ];

  const runs = ways.flatMap((way) =>
    (way.rows ? [false, true] : [false]).flatMap((ahead) =>
      CASES.map(([name, c]) => ({
        title: `${way.name}${ahead ? ", with the store ahead" : ""}: another ${name}`,
        way,
        ahead,
        c,
      })),
    ),
  );

  it.each(runs)("$title", async ({ way, ahead, c }) => {
    await open(c);
    const old = await view();
    const r = await host.commands({
      commands: [{ cmd: "setConnection", args: { id: "c1", set: c.theirs } }] as never,
      source: "cli",
    });
    expect(r.ok, JSON.stringify(r)).toBe(true);
    const theirs = await view();

    model.value = ahead ? theirs : old;
    await way.act(c, old);
    expect(sent).toHaveLength(1);
    const now = await view();
    expect(c1(now)).toEqual(c1(theirs));
    expect([now.rev, now.doc]).toEqual([theirs.rev, theirs.doc]);
    const { commands: _, ...how } = sent[0] as O;
    expect(how).toEqual({ source: "ui", baseRev: old.rev, strict: true });
    // The reason is in the inspector or, for a pick, in its usual message.
    if (way.rows) {
      expect(get("form-errors").text).toContain(STALE);
      expect(notice.value).toBeUndefined();
    } else {
      expect(notice.value?.error).toBe(true);
      expect(notice.value?.text).toMatch(new RegExp(`^${c.bar}\\.a .*: ${STALE}$`));
    }

    // Once the new revision is drawn, the same thing works, and one undo takes it back.
    model.value = theirs;
    await way.act(c, theirs);
    const done = await view();
    expect(done.rev).toBe(theirs.rev + 1);
    expect(c1(done)).toEqual(c.freed);
    const own = (done.doc.bars as Record<string, { ends?: { a?: O } }>)[c.bar];
    expect(own?.ends?.a?.plane).toEqual(way.plane?.(c));
    await host.undo("test");
    expect((await view()).doc).toEqual(theirs.doc);
  });
});
