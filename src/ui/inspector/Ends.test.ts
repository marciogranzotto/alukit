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
import { busy, model, notice, summary } from "../store.ts";
import { endPick } from "../tools/wire/ends.ts";
import { createTools, type Tools } from "../tools/wiring.ts";
import { EndRows } from "./Ends.tsx";
import { type FakeElement, FakePage } from "./fake-page.ts";

/**
 * A bar's end edited on a page older than another writer's step, with the real rows and the real
 * end pick, sent to a real host: every way the app frees an end from its joint, then the end's
 * cut, extension and plane, and what its extension shows once a clear is refused. What the pick
 * hits is given, since there is no WebGL here; press.test.ts picks it with real rays. The page
 * only stands in for a browser's: it shows where the rows put the focus, and not what a browser
 * does with it.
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

describe("an end edited on a page older than another writer's step", () => {
  let page: FakePage;
  let host: ProjectHost;
  let tools: Tools | undefined;
  let grab: Grab | undefined;
  /** What the pick in the view hits. */
  let hit: Hit | undefined;
  /** Each request the page sent. */
  let sent: O[];
  /** Answers a request instead of the host, when there is one. */
  let reply: (() => { status: number; body: unknown }) | undefined;
  /** What happens after the host has its answer, and before the page does. */
  let answering: (() => Promise<void>) | undefined;
  let copies = 0;

  beforeEach(() => {
    page = new FakePage();
    sent = [];
    reply = undefined;
    answering = undefined;
    vi.stubGlobal("document", page);
    vi.stubGlobal("sessionStorage", { getItem: () => null });
    vi.stubGlobal("requestAnimationFrame", () => 0);
    vi.stubGlobal("cancelAnimationFrame", () => {});
    vi.stubGlobal("fetch", async (_path: string, o: { body: string }) => {
      const request = JSON.parse(o.body) as O;
      sent.push(request);
      if (reply) {
        const { status, body } = reply();
        return { status, json: async () => body };
      }
      const r = await host.commands(request as never);
      await answering?.();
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
    summary.value = undefined;
    await host.close();
    vi.unstubAllGlobals();
  });

  type Project = Pick<Case, "bars"> & { joint?: O; params?: O };
  async function open({ bars, joint, params }: Project): Promise<void> {
    const dir = join(root, "golden-gen", `G56-ends-${++copies}`);
    await cp(join(root, "golden-gen", "G56"), dir, { recursive: true });
    await editJson(join(dir, "alukit.json"), (d: O) => {
      d.bars = bars;
      d.connections = joint ? { c1: joint } : {};
      if (params) d.params = params;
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
  /**
   * The same, with the rows drawn meanwhile, as on a page, and their controls off until the
   * answer: `act` would hold that back until the end.
   */
  async function use(press: () => void): Promise<void> {
    press();
    await vi.waitFor(() => expect(busy.value).toBe(false));
    await act(() => {});
  }
  /** The bar's rows, drawn from a model, as the inspector draws them. */
  const rows = (m: Model, id: string) =>
    act(() => render(h(EndRows, { m, id }), page.body as never));

  /** A press in the view while a pick is armed (by `arm`, where given), on what `hit` gives. */
  async function pick(
    { bar }: Pick<Case, "bar">,
    kind: "face" | "end",
    on: Partial<Hit>,
    arm?: () => Promise<void>,
  ): Promise<void> {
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
    if (arm) await arm();
    else endPick.value = { bar, end: "a", kind };
    expect(endPick.value).toEqual({ bar, end: "a", kind });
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

  /** A rail and two posts that stand above its face +y. Nothing joins them. */
  const loose = (ends?: O): O => ({
    b1: { item: "test-bc:Q40", a: [0, 0, 0], b: [900, 0, 0] },
    b2: { item: "test-bc:Q40", a: [450, 0, 100], b: [450, 0, 520], ...(ends ? { ends } : {}) },
    b3: { item: "test-bc:Q40", a: [700, 0, 100], b: [700, 0, 520] },
  });
  const endsOf = (m: Model) => (m.doc.bars as Record<string, { ends?: O }>).b2?.ends;
  const errors = (m: Model) => m.derived.diagnostics.filter((d) => d.severity === "error");
  /** Another writer's change to b2's ends, and the model with it. */
  async function theyChange(ends: O): Promise<Model> {
    const r = await host.commands({
      commands: [{ cmd: "setBar", args: { id: "b2", set: { ends } } }] as never,
      source: "cli",
    });
    expect(r.ok, JSON.stringify(r)).toBe(true);
    return view();
  }
  /** What is said below an end's row, before the next row. */
  function said(e: "a" | "b"): string {
    const all = page.body.all((x) => x.localName === "tr");
    const below = all.slice(all.indexOf(get(`row-end-${e}`)) + 1);
    const next = below.findIndex((x) => x.attrs.get("class") !== "row-errors");
    return (next < 0 ? below : below.slice(0, next)).map((x) => x.text).join("\n");
  }

  const EXTEND = "end-extend-a";
  const type = (text: string) => act(() => get(EXTEND).type(text));
  const enter = async (text: string) => {
    await type(text);
    await use(() => get(EXTEND).press("Enter"));
  };
  const choice = (id: string, value: string) => () => use(() => get(id).choose(value));

  describe("its cut, extension and plane", () => {
    interface Field {
      name: string;
      own: O;
      /** Another field of the same end, which nothing here clears. */
      other: O;
      control: string;
      /** What the control shows with the field, and without it. */
      shows: [string, string];
      clear(): Promise<void>;
    }
    const extension = (name: string, text: string): Field => ({
      name: `the extension ${name}`,
      own: { extend_mm: 10 },
      other: { cut: "square" },
      control: EXTEND,
      shows: ["10", "0"],
      clear: () => enter(text),
    });
    const plane: Field = {
      name: "the plane",
      own: { plane: { face: { bar: "b1", face: "+y" } } },
      other: { extend_mm: -5 },
      control: "end-plane-a",
      shows: ["face", "joint"],
      clear: choice("end-plane-a", "joint"),
    };
    const fields: Field[] = [
      {
        name: "the cut",
        own: { cut: "square" },
        other: { extend_mm: -5 },
        control: "end-cut-a",
        shows: ["square", ""],
        clear: choice("end-cut-a", ""),
      },
      extension("left empty", ""),
      extension("typed as 0", "0"),
      extension("typed as a sum that comes to 0", "5 - 5"),
      plane,
    ];
    const beside: O = { extend_mm: 5 };

    /** What the page has, what its edit would send, what another writer adds, and what's left. */
    type Removal = { of: string; was: O; set: O; adds: O; left: O };
    const removals = ({ own, other }: Field): Removal[] => [
      {
        of: "its end",
        was: { a: own, b: beside },
        set: { ends: { a: null } },
        adds: { a: other },
        left: { a: other, b: beside },
      },
      {
        of: "all the ends",
        was: { a: own },
        set: { ends: null },
        adds: { b: beside },
        left: { b: beside },
      },
    ];
    // Every edit of a plane is strict, even one that would undo nothing here.
    const alone: Removal = {
      of: "the plane alone",
      was: { a: { ...plane.own, ...plane.other } },
      set: { ends: { a: { plane: null } } },
      adds: { b: beside },
      left: { a: plane.other, b: beside },
    };
    const refused = fields
      .flatMap((f) => [...removals(f), ...(f === plane ? [alone] : [])].map((r) => ({ f, r })))
      .flatMap((x) => [false, true].map((ahead) => ({ ...x, ahead })))
      .map((x) => ({
        ...x,
        title: `${x.f.name}, which removes ${x.r.of}${x.ahead ? ", with the store ahead" : ""}`,
      }));

    it.each(refused)("refuses to clear $title", async ({ f, r, ahead }) => {
      await open({ bars: loose(r.was) });
      const old = await view();
      const theirs = await theyChange(r.adds);
      expect([...errors(old), ...errors(theirs)]).toEqual([]);

      model.value = ahead ? theirs : old;
      await rows(old, "b2");
      const control = get(f.control);
      expect(control.value).toBe(f.shows[0]);
      await f.clear();
      const now = await view();
      expect(endsOf(now)).toEqual(endsOf(theirs));
      expect([now.rev, now.doc]).toEqual([theirs.rev, theirs.doc]);
      expect(sent).toEqual([
        {
          commands: [{ cmd: "setBar", args: { id: "b2", set: r.set } }],
          source: "ui",
          baseRev: old.rev,
          strict: true,
        },
      ]);
      // Its reason is below that end, and the control shows what is saved, before the new
      // revision is drawn and after it.
      expect([said("a"), said("b")]).toEqual([expect.stringContaining(STALE), ""]);
      expect(notice.value).toBeUndefined();
      expect(control.value).toBe(f.shows[0]);
      model.value = theirs;
      await rows(theirs, "b2");
      expect(get(f.control) === control).toBe(true);
      expect(control.value).toBe(f.shows[0]);

      // The same edit works on the new revision, and keeps what they added.
      await f.clear();
      const done = await view();
      expect(done.rev).toBe(theirs.rev + 1);
      expect(endsOf(done)).toEqual(r.left);
      expect(errors(done)).toEqual([]);
      await rows(done, "b2");
      expect([said("a"), control.value]).toEqual(["", f.shows[1]]);
      await host.undo("test");
      expect((await view()).doc).toEqual(theirs.doc);
    });

    it.each([false, true])("refuses a 0 typed where there is none (ahead: %s)", async (ahead) => {
      await open({ bars: loose() });
      const old = await view();
      const theirs = await theyChange({ b: beside });
      model.value = ahead ? theirs : old;
      await rows(old, "b2");
      await enter("0.0");
      expect((await view()).doc).toEqual(theirs.doc);
      expect(sent).toEqual([
        {
          commands: [{ cmd: "setBar", args: { id: "b2", set: { ends: null } } }],
          source: "ui",
          baseRev: old.rev,
          strict: true,
        },
      ]);
      expect(said("a")).toContain(STALE);
      expect(get(EXTEND).value).toBe("0");
    });

    const both = { cut: "square", extend_mm: 10 };
    const accepted = (
      [
        ["a cut", {}, choice("end-cut-a", "square"), { extend_mm: -5 }, { cut: "square" }],
        ["no cut beside an extension", both, choice("end-cut-a", ""), { extend_mm: -5 }, {}],
        ["an extension", {}, () => enter("12"), { cut: "square" }, { extend_mm: 12 }],
        ["no extension beside a cut", both, () => enter("0"), undefined, { cut: "square" }],
      ] as [string, O, () => Promise<void>, O | undefined, O][]
    ).flatMap(([name, was, edit, adds, left]) =>
      [false, true].map((ahead) => ({ name, was, edit, adds, left, ahead })),
    );
    it.each(accepted)("saves $name, and keeps both changes (ahead: $ahead)", async (c) => {
      const { was, edit, adds, left, ahead } = c;
      await open({ bars: loose(Object.keys(was).length > 0 ? { a: was } : undefined) });
      const old = await view();
      const theirs = await theyChange({ ...(adds ? { a: adds } : {}), b: beside });
      model.value = ahead ? theirs : old;
      await rows(old, "b2");
      await edit();
      expect(sent).toHaveLength(1);
      const { commands: _, ...how } = sent[0] as O;
      expect(how).toEqual({ source: "ui", baseRev: (ahead ? theirs : old).rev });
      const done = await view();
      expect(done.rev).toBe(theirs.rev + 1);
      expect(endsOf(done)).toEqual({ a: { ...left, ...adds }, b: beside });
      expect(errors(done)).toEqual([]);
      expect(said("a")).toBe("");
    });

    it("says why an edit is refused below an extension that it can't read", async () => {
      await open({ bars: loose({ a: { cut: "square" } }) });
      const old = await view();
      await theyChange({ a: { extend_mm: -5 } });
      model.value = old;
      await rows(old, "b2");
      const unread = '"abc" is no param of this project';
      await enter("abc");
      expect(sent).toEqual([]);
      expect(said("a")).toContain(unread);
      await choice("end-cut-a", "")();
      expect(sent).toHaveLength(1);
      expect(endsOf(await view())).toEqual({ a: { cut: "square", extend_mm: -5 } });
      expect(said("a")).toContain(unread);
      expect(said("a")).toContain(STALE);
      expect(get(EXTEND).value).toBe("abc");
      // Another text that it can't read says only that.
      await enter("abd");
      expect(said("a")).toContain('"abd" is no param of this project');
      expect(said("a")).not.toContain(STALE);
      expect(sent).toHaveLength(1);
    });
  });

  describe("its plane, changed for another", () => {
    const FACE: O = { face: { bar: "b1", face: "+y" } };
    const FAR: O = { face: { bar: "b1", face: "-y" } };
    const END: O = { of: "b3.a" };
    const OTHER: O = { of: "b4.a" };
    const OWN: O = { point: [450, 0, 40], normal: [0, 0, 1] };
    /** A change of the saved plane, if there is one, and the plane that its edit sends. */
    interface Change {
      name: string;
      from?: O;
      to: O;
      set: O;
    }
    /** To another kind: only what the saved plane has and the new one doesn't is taken out. */
    const KINDS: (Change & { from: O })[] = [
      { name: "a face to an end", from: FACE, to: END, set: { ...END, face: null } },
      { name: "an end to a face", from: END, to: FACE, set: { ...FACE, of: null } },
      {
        name: "one of its own to an end",
        from: OWN,
        to: END,
        set: { ...END, point: null, normal: null },
      },
      {
        name: "one of its own to a face",
        from: OWN,
        to: FACE,
        set: { ...FACE, point: null, normal: null },
      },
    ];
    /** To the same kind, or from none: nothing is taken out. */
    const SAME: Change[] = [
      { name: "a face to another face", from: FACE, to: FAR, set: FAR },
      { name: "an end to another end", from: END, to: OTHER, set: OTHER },
      { name: "none to a face", to: FACE, set: FACE },
      { name: "none to an end", to: END, set: END },
    ];
    type Route = "its row" | "a pick";
    const routed = <C extends Change>(cases: readonly C[]) =>
      cases.flatMap((c) => (["its row", "a pick"] as Route[]).map((route) => ({ ...c, route })));

    /** The other fields that b2's ends have, which no change of plane touches. */
    const REST = { a: { extend_mm: -5 }, b: { cut: "square" } };
    const withPlane = (plane?: O) => ({ ...REST, a: { ...REST.a, ...(plane ? { plane } : {}) } });
    const bars = (plane?: O): O => ({
      ...loose(withPlane(plane)),
      b4: { item: "test-bc:Q40", a: [800, 0, 60], b: [800, 0, 520] },
    });
    /** Two posts on the rail, which c1 joins to it, and the plane that b2's end also has. */
    const JOINT: O = { type: "butt", through: "b1", ends: ["b2.a", "b3.a"] };
    const joined = (plane: O, b: O = REST.b): O => ({
      b1: { item: "test-bc:Q40", a: [0, 0, 0], b: [900, 0, 0] },
      b2: { ...post(450), ends: { a: withPlane(plane).a, b } },
      b3: post(700),
    });

    /** Gives b2's end a a plane, in its row, or with the pick that its row arms. */
    async function change(m: Model, to: O, route: Route): Promise<void> {
      const at = to.face as { bar: string; face: string } | undefined;
      const kind = at ? "face" : "end";
      await rows(m, "b2");
      const list = get("end-plane-a");
      if (list.value !== kind) await act(() => list.choose(kind));
      if (route === "its row") {
        await (at
          ? choice("end-face-a", `${at.bar} ${at.face}`)
          : choice("end-flush-a", to.of as string))();
        return;
      }
      const [id, face] = at ? [at.bar, at.face] : (to.of as string).split(".");
      const on = { id, face } as Partial<Hit>;
      await pick({ bar: "b2" }, kind, on, () => act(() => get("end-pick-a").click()));
    }
    /** Why a change was refused: below the end, or for a pick, in its usual message. */
    const refusal = (route: Route) =>
      route === "its row" ? said("a") : (notice.value?.text ?? "");

    it.each(routed([...KINDS, ...SAME]))("is saved: $name, in $route", async (c) => {
      const { route, from, to, set } = c;
      await open({ bars: bars(from) });
      const was = await view();
      expect(errors(was)).toEqual([]);
      model.value = was;
      await change(was, to, route);
      const done = await view();
      const got = { why: refusal(route), ends: endsOf(done), steps: done.rev - was.rev };
      expect(got).toEqual({ why: "", ends: withPlane(to), steps: 1 });
      expect(errors(done)).toEqual([]);
      expect(sent).toEqual([
        {
          commands: [{ cmd: "setBar", args: { id: "b2", set: { ends: { a: { plane: set } } } } }],
          source: "ui",
          baseRev: was.rev,
          strict: true,
        },
      ]);
      await host.undo("test");
      expect((await view()).doc).toEqual(was.doc);
    });

    it.each(routed(KINDS))("frees its end in the same step: $name, in $route", async (c) => {
      const { route, from, to, set } = c;
      await open({ bars: joined(from), joint: JOINT });
      const was = await view();
      model.value = was;
      await change(was, to, route);
      const done = await view();
      expect({
        why: refusal(route),
        joined: c1(done)?.ends,
        ends: endsOf(done),
        steps: done.rev - was.rev,
      }).toEqual({ why: "", joined: ["b3.a"], ends: withPlane(to), steps: 1 });
      expect(c1(done)).toEqual({ ...JOINT, ends: ["b3.a"] });
      expect(errors(done)).toEqual([]);
      expect(sent.map((s) => s.commands)).toEqual([
        [
          { cmd: "setConnection", args: { id: "c1", set: { ends: ["b3.a"] } } },
          { cmd: "setBar", args: { id: "b2", set: { ends: { a: { plane: set } } } } },
        ],
      ]);
      await host.undo("test");
      expect((await view()).doc).toEqual(was.doc);
    });

    it.each(routed(KINDS))("leaves its end joined if refused: $name, in $route", async (c) => {
      const { route, from, to } = c;
      // Nothing can change b2 while its other end's plane names a bar that isn't there, so the
      // second command is refused after the first has freed the end.
      await open({ bars: joined(from, { plane: { of: "b9.a" } }), joint: JOINT });
      const was = await view();
      model.value = was;
      await change(was, to, route);
      expect(sent).toHaveLength(1);
      expect(sent[0]?.commands).toHaveLength(2);
      expect(refusal(route)).toContain("there is no bar b9");
      const now = await view();
      expect([c1(now), endsOf(now)]).toEqual([c1(was), endsOf(was)]);
      expect([now.rev, now.doc]).toEqual([was.rev, was.doc]);
    });

    // A pick is made from the store's own model, so the store can't be ahead of it.
    const older = routed(KINDS).flatMap((c) =>
      (c.route === "its row" ? [false, true] : [false]).map((ahead) => ({ ...c, ahead })),
    );
    it.each(older)(
      "is refused on an older page: $name, in $route (store ahead: $ahead)",
      async ({ from, to, route, ahead }) => {
        await open({ bars: joined(from), joint: JOINT });
        const old = await view();
        const theirs = await theyChange({ b: { extend_mm: 5 } });
        model.value = ahead ? theirs : old;
        await change(old, to, route);
        expect(refusal(route)).toContain(STALE);
        const now = await view();
        expect([now.rev, now.doc]).toEqual([theirs.rev, theirs.doc]);
        const { commands: _, ...how } = sent[0] as O;
        expect([sent.length, how]).toEqual([1, { source: "ui", baseRev: old.rev, strict: true }]);
      },
    );

    it.each(KINDS)("can be taken off first, then set: $name", async ({ from, to }) => {
      await open({ bars: bars(from) });
      const was = await view();
      model.value = was;
      await rows(was, "b2");
      await choice("end-plane-a", "joint")();
      const none = await view();
      expect(endsOf(none)).toEqual(REST);
      model.value = none;
      await change(none, to, "its row");
      const done = await view();
      expect(endsOf(done)).toEqual(withPlane(to));
      expect(done.rev).toBe(was.rev + 2);
      expect(errors(done)).toEqual([]);
    });
  });

  describe("its extension, once a clear is refused", () => {
    /** An extension of 10, which another writer's step leaves or changes. */
    const TEN: O = { a: { extend_mm: 10 } };
    const theirs: [what: string, ends: O, shows: string][] = [
      ["left as it was", { b: { extend_mm: 5 } }, "10"],
      ["changed", { a: { extend_mm: 40 } }, "40"],
    ];
    /** Opens TEN, draws it, and makes another writer's step, which the page has not drawn. */
    async function older(ends: O = { b: { extend_mm: 5 } }): Promise<Model> {
      await open({ bars: loose(TEN) });
      const old = await view();
      model.value = old;
      await rows(old, "b2");
      return theyChange(ends);
    }
    const draw = async (m: Model) => {
      model.value = m;
      await rows(m, "b2");
    };
    /** Holds the next answer back until the function that this gives is called. */
    function hold(): () => void {
      let release = () => {};
      const held = new Promise<void>((done) => {
        release = done;
      });
      answering = () => {
        answering = undefined;
        return held;
      };
      return () => release();
    }
    /** Clears it, with the answer held back. */
    async function ask(text = "0"): Promise<() => void> {
      const release = hold();
      await type(text);
      get(EXTEND).press("Enter");
      await vi.waitFor(() => expect(answering).toBeUndefined());
      return release;
    }
    /** Gives the answer, and waits until its reason is there. */
    async function answer(release: () => void): Promise<void> {
      release();
      await vi.waitFor(() => expect(said("a")).toContain(STALE));
      await act(() => {});
    }
    const other = () => {
      const el = page.createElementNS("", "input");
      page.body.insertBefore(el, null);
      return el;
    };
    /** What has the focus: comparing the elements themselves prints them whole. */
    const focused = () => {
      const el = page.activeElement;
      return el === page.body ? "the page" : (el.attrs.get("data-testid") ?? "another field");
    };

    const REFUSED: [string, () => { status: number; body: unknown }, string][] = [
      [
        "the command is refused",
        () => ({
          status: 422,
          body: {
            ok: false,
            failed: { index: 0, cmd: "setBar", errors: [{ message: "for a reason" }] },
          },
        }),
        "for a reason",
      ],
      [
        "the project is read-only",
        () => ({ status: 409, body: { ok: false, status: { message: "it is read-only" } } }),
        "it is read-only",
      ],
      ["the server fails", () => ({ status: 500, body: {} }), "the server answered 500"],
      [
        "no answer comes",
        () => {
          throw new Error("no answer came");
        },
        "no answer came",
      ],
    ];
    const clears = ["", "0", "5 - 5"];
    it.each(REFUSED.flatMap(([why, r, text]) => clears.map((c) => ({ why, r, text, c }))))(
      'shows what is saved, and the reason, when $why (typed "$c")',
      async ({ r, text, c }) => {
        // Its patch only clears its own field, so nothing but the answer says it was refused.
        await open({ bars: loose({ a: { extend_mm: 10, cut: "square" } }) });
        await draw(await view());
        const field = get(EXTEND);
        reply = r;
        await enter(c);
        expect(sent).toHaveLength(1);
        expect(sent[0]).not.toHaveProperty("strict");
        expect(field.value).toBe("10");
        expect(said("a")).toContain(text);
        expect(get(EXTEND) === field).toBe(true);
      },
    );

    const values = ["12", "P", "P + 3"];
    it.each(REFUSED.flatMap(([why, r, text]) => values.map((c) => ({ why, r, text, c }))))(
      'keeps what was typed when $why, and it is no clear (typed "$c")',
      async ({ r, text, c }) => {
        // P comes to 0, but an extension written with a param is kept as typed, so clears nothing.
        await open({ bars: loose(TEN), params: { P: 0 } });
        await draw(await view());
        reply = r;
        await enter(c);
        const set = { ends: { a: { extend_mm: c === "12" ? 12 : c } } };
        expect(sent.map((s) => s.commands)).toEqual([[{ cmd: "setBar", args: { id: "b2", set } }]]);
        expect(get(EXTEND).value).toBe(c);
        expect(said("a")).toContain(text);
      },
    );

    it.each(theirs)("shows what is saved now, before or after the answer: %s", async (...c) => {
      const [, ends, shows] = c;
      for (const first of ["the answer", "the revision"]) {
        const now = await older(ends);
        const release = await ask();
        if (first === "the revision") await draw(now);
        await answer(release);
        expect(get(EXTEND).value, first).toBe(first === "the answer" ? "10" : shows);
        await draw(now);
        expect(get(EXTEND).value, first).toBe(shows);
        expect(said("a"), first).toContain(STALE);
        expect((await view()).doc, first).toEqual(now.doc);
        await act(() => render(null, page.body as never));
        await host.close();
      }
    });

    const later = theirs.flatMap(([what, ends]) =>
      ["before the answer", "after the answer", "never"].map((when) => ({ what, ends, when })),
    );
    it.each(later)("keeps what is typed since: $what, drawn $when", async ({ ends, when }) => {
      const now = await older(ends);
      const release = await ask();
      // Another request's answer lets the field be used again first.
      await act(() => {
        busy.value = false;
      });
      await type("25");
      if (when === "before the answer") await draw(now);
      await answer(release);
      expect(get(EXTEND).value).toBe("25");
      if (when === "after the answer") await draw(now);
      expect(get(EXTEND).value).toBe("25");
      expect(focused()).toBe(EXTEND);
      // It can still be sent.
      expect(sent).toHaveLength(1);
      await use(() => get(EXTEND).press("Enter"));
      expect(sent).toHaveLength(2);
      expect((endsOf(await view()) as { a: O }).a).toEqual({ extend_mm: 25 });
    });

    it("keeps what is typed and sent since", async () => {
      await older();
      const release = await ask();
      await act(() => {
        busy.value = false;
      });
      await enter("25");
      expect(sent).toHaveLength(2);
      await answer(release);
      expect(get(EXTEND).value).toBe("25");
      expect((endsOf(await view()) as { a: O }).a).toEqual({ extend_mm: 25 });
    });

    it.each(["Enter", "leaving it"])("sends a clear once: by %s, then leaving it", async (how) => {
      for (const keeps of [false, true]) {
        page.keepsDisabled = keeps;
        await older();
        const release = hold();
        await type("0");
        const field = get(EXTEND);
        if (how === "Enter") field.press("Enter");
        else field.blur();
        await vi.waitFor(() => expect(answering).toBeUndefined());
        field.blur();
        await answer(release);
        expect(sent, "leaving what was sent").toHaveLength(1);
        // With what is saved there instead, there is nothing to send.
        expect(field.value).toBe("10");
        await act(() => field.focus());
        await use(() => field.blur());
        expect(sent, "leaving what is saved").toHaveLength(1);
        await act(() => field.focus());
        await use(() => field.press("Enter"));
        expect(sent, "Enter on what is saved").toHaveLength(1);
        await act(() => render(null, page.body as never));
        await host.close();
        sent = [];
      }
    });

    it("sends the same clear again when it is typed again, and it works once drawn", async () => {
      const now = await older();
      for (const n of [1, 2]) {
        await enter("0");
        expect(sent).toHaveLength(n);
        expect(get(EXTEND).value).toBe("10");
        expect(said("a")).toContain(STALE);
      }
      await draw(now);
      await type("0");
      await use(() => get(EXTEND).blur());
      expect(sent).toHaveLength(3);
      const done = await view();
      expect(endsOf(done)).toEqual({ b: { extend_mm: 5 } });
      await draw(done);
      expect([get(EXTEND).value, said("a")]).toEqual(["0", ""]);
    });

    // A browser may keep the focus on a field that is off until the answer, or take it. This page
    // does one or the other. What a browser does is for the browser's own tests.
    describe.each([false, true])("and the focus (kept on a field that's off: %s)", (keeps) => {
      beforeEach(() => {
        page.keepsDisabled = keeps;
      });

      it("stays on the field", async () => {
        await older();
        const release = await ask();
        expect(get(EXTEND).disabled).toBe(true);
        expect(focused()).toBe(keeps ? EXTEND : "the page");
        await answer(release);
        expect(get(EXTEND).disabled).toBe(false);
        expect(focused()).toBe(EXTEND);
      });

      it("isn't taken from where it went before the answer", async () => {
        await older();
        const release = await ask();
        const el = other();
        el.focus();
        await answer(release);
        expect(get(EXTEND).value).toBe("10");
        expect(focused()).toBe("another field");
        el.remove();
      });

      it.each(["another field", "the page"])("isn't taken from %s, left for it", async (to) => {
        await older();
        const release = hold();
        await type("0");
        const el = other();
        if (to === "the page") get(EXTEND).blur();
        else el.focus();
        await vi.waitFor(() => expect(answering).toBeUndefined());
        expect(focused()).toBe(to);
        await answer(release);
        expect(get(EXTEND).value).toBe("10");
        expect(focused()).toBe(to);
        el.remove();
      });

      it("isn't given back after a press elsewhere, made before the answer", async () => {
        await older();
        const release = await ask();
        // A press on an empty part of the page, where nothing can have the focus.
        page.body.click();
        expect(focused()).toBe("the page");
        await answer(release);
        expect(get(EXTEND).value).toBe("10");
        expect(focused()).toBe("the page");
      });
    });

    // Only on a page that takes the focus from a field that is off. One that keeps it there never
    // loses it, so there is nothing to give back, and "stays on the field" covers that page.
    it("comes back once the field is on, if it is still off when refused", async () => {
      await older();
      const release = await ask();
      // The project turns read-only meanwhile, so the field is still off after the answer.
      await act(() => {
        summary.value = { status: { readOnly: true } } as never;
      });
      await answer(release);
      expect(get(EXTEND).disabled).toBe(true);
      expect(get(EXTEND).value).toBe("10");
      expect(focused()).toBe("the page");
      await act(() => {
        summary.value = undefined;
      });
      expect(get(EXTEND).disabled).toBe(false);
      expect(focused()).toBe(EXTEND);
    });

    /** Refused while the project is read-only, so the field stays off, with the focus on the page. */
    async function refusedWhileReadOnly(): Promise<void> {
      await older();
      const release = await ask();
      await act(() => {
        summary.value = { status: { readOnly: true } } as never;
      });
      await answer(release);
      expect(get(EXTEND).disabled).toBe(true);
      expect(focused()).toBe("the page");
    }
    const writable = () =>
      act(() => {
        summary.value = undefined;
      });

    it("isn't given back once the field is on, after a key pressed on the page", async () => {
      await refusedWhileReadOnly();
      // A shortcut typed on the page meanwhile: the person has moved on, and the next letter
      // mustn't go into the field once it is on.
      page.body.press("h");
      await writable();
      expect(get(EXTEND).disabled).toBe(false);
      expect(focused()).toBe("the page");
    });

    it("is still given back after a held key's repeat on the page", async () => {
      await refusedWhileReadOnly();
      // The Ctrl of a Ctrl+Z, say, still held: some systems repeat it, and it is no new key.
      page.body.press("Control", { repeat: true });
      await writable();
      expect(get(EXTEND).disabled).toBe(false);
      expect(focused()).toBe(EXTEND);
    });

    it("changes no other field: a refused label stays as typed, and its focus as it was", async () => {
      const { LabelRows } = await import("./BarFields.tsx");
      const bars = loose();
      await open({ bars: { ...bars, b2: { ...(bars.b2 as O), label: "a post" } } });
      const m = await view();
      model.value = m;
      await act(() => render(h(LabelRows, { m, id: "b2" }), page.body as never));
      reply = REFUSED[0]?.[1];
      const field = get("field-label");
      await act(() => field.type(""));
      await use(() => field.press("Enter"));
      expect(sent).toHaveLength(1);
      expect(page.body.text).toContain("for a reason");
      expect(field.value).toBe("");
      expect(focused()).toBe("the page");
    });
  });
});
