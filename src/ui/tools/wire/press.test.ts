import { rm } from "node:fs/promises";
import { join } from "node:path";
import {
  BoxGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  Raycaster,
  Vector3,
} from "three";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { scratchFixtures } from "#core/testing.ts";
import type { ConnectorJson, V3 } from "../../../mesh/model.ts";
import { ConnectorLayer } from "../../../viewer/connectors.ts";
import type { GizmoPart, GizmoSpec } from "../../../viewer/gizmo.ts";
import type { OverlayState } from "../../../viewer/overlay.ts";
import { hitOn, type Pickable, reach } from "../../../viewer/pick.ts";
import type { Grab, Hit, ToolHandler, ToolPointer, Viewer } from "../../../viewer/scene.ts";
import type { P2, Ray } from "../../../viewer/snap.ts";
import { GROUND } from "../../../viewer/workplane.ts";
import { runAction } from "../../actions/registry.ts";
import { hidden, hover, select, selection } from "../../focus.ts";
import { hookFields } from "../../hook.ts";
import type { EndPick } from "../../inspector/endEdits.ts";
import { routeKey } from "../../keys.ts";
import type { Model } from "../../model.ts";
import { modifierWord } from "../../platform.ts";
import { model } from "../../store.ts";
import { viewOf } from "../../testing.ts";
import { viewTheme } from "../../theme/tokens.ts";
import { sectionPlane, showConnectors, viewHover, viewPointer } from "../../viewport/viewer.ts";
import {
  activeTool,
  connectPicks,
  connectType,
  gesture,
  hint,
  lastResult,
  patternState,
  pickingPlane,
  workPlane,
} from "../state.ts";
import { createTools, type Tools } from "../wiring.ts";
import { endPick } from "./ends.ts";

/**
 * What a press or a click does in every tool that picks a body (`Viewer.pickAt`), in Node. The
 * viewer is a stand-in, since there is no WebGL; what it picks is real: the rays, the bars' boxes
 * as derived, the connectors' own layer, and the rule that tools go through it (`reach`). It looks
 * at the cart from the front, square on, a pixel a millimetre.
 */

/** A point in front of the cart: its world x and z. */
type Place = readonly [number, number];

const PLACES = {
  /** b13's front face, away from anything that snaps. */
  bar: [912, 700],
  /** The middle of that face, which snaps. */
  snap: [900, 700],
  /** b13's end b. */
  end: [900, 560],
  /** b1, a post. */
  post: [12, 400],
  /** b31, the bar the end pick is for. */
  itself: [1270, 790],
  part: [400, 700],
  /** c23's fastener, in front of b13. */
  fastener: [912, 600],
  empty: [600, 500],
  /** b9 in front of b26's first copy, whose end is behind it. */
  rail: [312, 90],
} as const satisfies Record<string, Place>;

const at = ([x, z]: Place, more: Partial<ToolPointer> = {}): ToolPointer => ({
  clientX: x,
  clientY: 1000 - z,
  shiftKey: false,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  ...more,
});

type Connectors = "on" | "off" | "absent";

/** One connector whose box stands in front of the whole cart, so every ray meets it first. */
const WALL: ConnectorJson = {
  id: "c1.k1",
  connection: "c1",
  item: "t:wall",
  end: "b1.b",
  fidelity: "box",
  status: "placed",
  by: "fit",
  pose: { origin: [0, -200, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] },
  side: { face: "+x", across_mm: 0 },
};

function stage(m: Model, connectors: Connectors) {
  const ids = new Map<Object3D, string>();
  const material = new MeshBasicMaterial();
  const add = (id: string, size: V3, matrix: Matrix4) => {
    const mesh = new Mesh(new BoxGeometry(...size), material);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(matrix);
    mesh.updateMatrixWorld(true);
    ids.set(mesh, id);
  };
  for (const [id, b] of Object.entries(m.derived.bars)) {
    const { x, y, z } = b.frame;
    const [[x0, y0], [x1, y1]] = b.box_mm;
    const along = (p: V3) =>
      (p[0] - b.a[0]) * z[0] + (p[1] - b.a[1]) * z[1] + (p[2] - b.a[2]) * z[2];
    const s = [along(b.ends.a.point), along(b.ends.b.point)] as const;
    const mid = [(x0 + x1) / 2, (y0 + y1) / 2, (s[0] + s[1]) / 2] as const;
    const centre = [0, 1, 2].map(
      (k) =>
        (b.a[k] as number) +
        (x[k] as number) * mid[0] +
        (y[k] as number) * mid[1] +
        (z[k] as number) * mid[2],
    ) as unknown as V3;
    const matrix = new Matrix4()
      .makeBasis(new Vector3(...x), new Vector3(...y), new Vector3(...z))
      .setPosition(...centre);
    add(id, [x1 - x0, y1 - y0, Math.abs(s[1] - s[0])], matrix);
  }
  add("p6", [30, 30, 30], new Matrix4().makeTranslation(400, 100, 700));
  add("c23", [30, 30, 30], new Matrix4().makeTranslation(912, 100, 600));
  const bodies: Pickable = {
    pickable: () => [...ids.keys()],
    at(object) {
      const id = ids.get(object);
      return id ? { id } : undefined;
    },
  };
  const layer = new ConnectorLayer(viewTheme("dark"), () => 1);
  const there = connectors !== "absent";
  layer.set({
    connectors: there ? [WALL] : [],
    display: {
      connectors: {
        "t:wall": {
          fidelity: "box",
          shape: {
            kind: "box",
            box: [
              [-100, 0, -100],
              [2000, 10, 1100],
            ],
          },
          estimated: [],
          surface: { is: "steel", src: "default" },
        },
      },
      connectorFasteners: [],
    },
  });
  layer.setShown(connectors !== "off");
  layer.group.updateMatrixWorld(true);

  const now = {
    /** The camera moved along X, in millimetres. */
    pan: 0,
    clipped: (_p: V3) => false as boolean,
    overlay: {} as OverlayState,
    tool: undefined as ToolHandler | undefined,
    grab: undefined as Grab | undefined,
    gizmo: undefined as GizmoSpec | undefined,
    /** The gizmo's part under the pointer. */
    part: undefined as GizmoPart | undefined,
    /** Each body the tools picked, in order. */
    picks: [] as (Hit | undefined)[],
    /** How often the view was told to forget its hover. */
    cleared: 0,
    renders: new Set<() => void>(),
  };
  const ray = (x: number, y: number): Ray => ({ o: [x + now.pan, -5000, 1000 - y], d: [0, 1, 0] });
  const project = (p: V3): P2 => [p[0] - now.pan, 1000 - p[2]];
  const pick = (by: "select" | "tool", e: ToolPointer, skip?: ReadonlySet<string>) => {
    const r = ray(e.clientX, e.clientY);
    const cast = new Raycaster(new Vector3(...r.o), new Vector3(...r.d));
    const found = reach(cast, { bodies, connectors: layer }, by, {
      clipped: (p) => now.clipped([p.x, p.y, p.z]),
      hidden: (id) => skip?.has(id) === true,
    });
    if (!found) return undefined;
    const { x, y, z } = found.hit.point;
    return {
      ...hitOn(m.derived.bars, found.id, r, [x, y, z], [0, -1, 0]),
      ...(found.connector ? { connector: found.connector } : {}),
    };
  };
  const own: Partial<Viewer> = {
    canvas: { style: {} } as HTMLCanvasElement,
    ray,
    project,
    pickAt(clientX, clientY, skip) {
      const hit = pick("tool", { ...at([0, 0]), clientX, clientY }, skip);
      now.picks.push(hit);
      return hit;
    },
    clipped: (p) => now.clipped(p),
    setOverlay(o) {
      now.overlay = o;
    },
    setTool(t) {
      now.tool = t;
    },
    setGrab(g) {
      now.grab = g;
    },
    setGizmo(g) {
      now.gizmo = g;
    },
    gizmo: () => now.gizmo,
    gizmoPartAt: () => now.part,
    clearHover() {
      now.cleared++;
    },
    onRender(cb) {
      now.renders.add(cb);
      return () => now.renders.delete(cb);
    },
  };
  // Everything else does nothing; its `on…` subscriptions return their undo, as the viewer's do.
  const viewer = new Proxy(own, {
    get: (t, k) =>
      k in t
        ? t[k as keyof Viewer]
        : typeof k === "string" && /^on[A-Z]/.test(k)
          ? () => () => undefined
          : () => undefined,
  }) as Viewer;
  return { viewer, now, pick };
}
type Stage = ReturnType<typeof stage>;

let cart: Model;
let root: string;
/** What was sent to the server: each step's commands. */
let sent: unknown[];
let tools: Tools | undefined;

beforeAll(async () => {
  root = await scratchFixtures();
  cart = await viewOf(join(root, "cart"));
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});
/** The frames asked for, stood in for: Node has none, and a test must say when one comes. */
const asked = new Map<number, () => void>();
function frame(): void {
  const now = [...asked.values()];
  asked.clear();
  for (const cb of now) cb();
}

beforeEach(() => {
  sent = [];
  asked.clear();
  let n = 0;
  vi.stubGlobal("requestAnimationFrame", (cb: () => void) => {
    asked.set(++n, cb);
    return n;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    asked.delete(id);
  });
  vi.stubGlobal("sessionStorage", { getItem: () => null });
  vi.stubGlobal("fetch", async (_path: string, o: { body: string }) => {
    const body = JSON.parse(o.body) as { commands: unknown; dryRun?: boolean };
    if (!body.dryRun) sent.push(body.commands);
    return { status: 200, json: async () => ({ ok: true, rev: 1, results: [] }) };
  });
});
afterEach(() => {
  clean();
  vi.unstubAllGlobals();
});

/** Ends what is on, and puts back every signal the tools and these tests set. */
function clean(): void {
  tools?.dispose();
  tools = undefined;
  activeTool.value = "select";
  selection.value = new Set();
  hidden.value = new Set();
  endPick.value = undefined;
  pickingPlane.value = false;
  workPlane.value = GROUND;
  connectPicks.value = [];
  connectType.value = "butt";
  patternState.value = { template: [], pitch: "150", count: "3" };
  lastResult.value = undefined;
  hint.value = undefined;
  hover.value = undefined;
  viewPointer.value = undefined;
  sectionPlane.value = undefined;
  showConnectors.value = true;
  model.value = undefined;
}

/** A stage with the tools wired to it, as the app wires them. */
function open(connectors: Connectors, set: (s: Stage) => void = () => {}): Stage {
  clean();
  model.value = cart;
  const s = stage(cart, connectors);
  set(s);
  tools = createTools(s.viewer);
  return s;
}

const round = (p: V3 | undefined) => p?.map((x) => Math.round(x * 100) / 100 || 0);
/** What a gesture started with, and what else a press may change. */
const gestureNow = (s: Stage) => ({
  selection: [...selection.value],
  title: gesture.value?.title,
  at: round(s.now.overlay.marker?.p),
  error: lastResult.value?.error,
});

/** A press or a click in a tool that picks a body: what it starts from, and all that came of it. */
interface Click {
  arm(): void;
  // biome-ignore lint/suspicious/noExplicitAny: each click's result has its own shape
  act(s: Stage, e: ToolPointer): any;
  /** What the label must have said before the click, read from what the click then did. */
  // biome-ignore lint/suspicious/noExplicitAny: as `act` gives it
  says?(did: any): string;
}

const moving = (sel: readonly string[], arm = () => select(sel, "replace")): Click => ({
  arm() {
    activeTool.value = "move";
    arm();
  },
  act: (s, e) => ({ took: s.now.grab?.press(e), ...gestureNow(s) }),
  says(did) {
    const takes = did.selection.join() === sel.join() ? undefined : did.selection[0];
    if (did.error) return `${takes ? `selects ${takes}, but ` : ""}can't move it: ${did.error}`;
    if (!did.title) return "nothing here to move";
    if (takes) return `moves ${takes}${sel.length > 0 ? ", not the selection" : ""} · `;
    // One thing is named as the gesture names it: a bar held in part by its end, `b13.b`.
    return sel.length === 1
      ? `moves ${did.title.slice("Move ".length)} · `
      : `moves the selection (${sel.length}) · `;
  },
});

const turning = (sel: readonly string[], on = false): Click => ({
  arm() {
    activeTool.value = "rotate";
    select(sel, "replace");
    if (on) tools?.fieldKey({ key: "Enter" } as KeyboardEvent);
  },
  act: (s, e) => ({
    took: s.now.grab?.press(e),
    ...gestureNow(s),
    snap: gesture.value?.snap,
  }),
  says(did) {
    if (did.error) return `can't turn it: ${did.error}`;
    if (sel.length === 0) {
      return did.took ? `selects ${did.selection[0]}` : "nothing here to turn";
    }
    if (!did.title) return "nothing here for a centre";
    if (did.snap === "the selection's centre") return "nothing here: the centre stays";
    return `${on ? "moves the centre" : "centre"}: ${SAID[did.snap] ?? did.snap}`;
  },
});

/** The snaps said with more than their label: a face's, with the world direction it faces. */
const SAID: Record<string, string> = {
  "b13 -y face at 200": "b13 -y face (world -Y) at 200",
};

const picking = (kind: EndPick["kind"]): Click => ({
  arm() {
    select(["b31"], "replace");
    endPick.value = { bar: "b31", end: "a", kind };
  },
  act: (s, e) => ({ took: s.now.grab?.press(e), pick: endPick.value, sent: [...sent] }),
  says(did) {
    if (did.sent.length === 0) return did.pick?.why ?? "a click here cancels the pick";
    const { plane, cut } = did.sent[0].at(-1).args.set.ends.a;
    const words = plane.face
      ? `stops at ${plane.face.bar}'s face ${plane.face.face}`
      : `flush with ${plane.of.replace(".", "'s end ")}`;
    return `click: b31.a ${words}${cut === "angle" ? ", cut at an angle" : ""} · `;
  },
});

const planing = (arm = () => {}): Click => ({
  arm() {
    activeTool.value = "draw";
    arm();
    pickingPlane.value = true;
  },
  act(s, e) {
    s.now.tool?.click?.(e);
    return { plane: workPlane.value.label, picking: pickingPlane.value };
  },
  says: (did) =>
    did.plane === GROUND.label
      ? "resets the work plane to the ground"
      : `sets the work plane to ${did.plane}`,
});

const CLICKS: Record<string, Click> = {
  "move, nothing selected": moving([]),
  "move, b13 and b1 selected": moving(["b13", "b1"]),
  "move, b1 selected": moving(["b1"]),
  "move, a copy selected": moving(["b26@1"]),
  // A crossing box that held b13 in part: its end b moves, and b13 stretches.
  "move, b13 crossed": moving(["b13"], () => select(["b13"], "replace", new Map([["b13", ["b"]]]))),
  // One that held none of its ends, so nothing in it moves.
  "move, b13 crossed between its ends": moving(["b13"], () =>
    select(["b13"], "replace", new Map([["b13", []]])),
  ),
  "move, on a work plane": moving(["b1"], () => {
    select(["b1"], "replace");
    workPlane.value = { ...GROUND, origin: [0, 700, 0], n: [0, -1, 0], label: "the back" };
  }),
  "duplicate, its base point": {
    arm() {
      select(["b13"], "replace");
      runAction("duplicate", { m: cart, selection: selection.value, from: "view" });
    },
    act: (s, e) => ({ took: s.now.grab?.press(e), ...gestureNow(s) }),
    says: () => "base point: ",
  },
  "rotate, nothing selected": turning([]),
  "rotate, b1 selected": turning(["b1"]),
  "rotate, a copy selected": turning(["b26@1"]),
  "rotate, a turn on": turning(["b1"], true),
  "draw, its work plane": planing(),
  // A click that gives no plane puts the ground back, whatever the plane was.
  "draw, with a work plane already": planing(() => {
    workPlane.value = { ...GROUND, origin: [0, 0, 50], label: "a shelf" };
  }),
  "end pick, a face": picking("face"),
  "end pick, an end": picking("end"),
  connect: {
    arm() {
      activeTool.value = "connect";
    },
    act(s, e) {
      s.now.tool?.click?.(e);
      return connectPicks.value.map((p) => p.ref);
    },
  },
  pattern: {
    arm() {
      activeTool.value = "pattern";
    },
    act(s, e) {
      s.now.tool?.click?.(e);
      return patternState.value.along;
    },
  },
  align: {
    arm() {
      select(["b4"], "replace");
      runAction("align", { m: cart, selection: selection.value, from: "view" });
    },
    act(s, e) {
      s.now.grab?.move(e, false);
      return { snap: gesture.value?.snap, reading: gesture.value?.reading };
    },
  },
};

/** What can be hidden or cut away before a click. */
const VIEWS: Record<string, (s: Stage) => void> = {
  "all shown": () => {},
  "b9, b13 and the fastener hidden": () => {
    hidden.value = new Set(["b9", "b13", "c23"]);
  },
  "cut at y = 200": (s) => {
    s.now.clipped = (p) => p[1] < 200;
  },
};

const plain = (x: unknown) => JSON.parse(JSON.stringify(x ?? null));

/** Every click at every place, in every view: what it did. */
function every(connectors: Connectors): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [view, set] of Object.entries(VIEWS)) {
    for (const [click, c] of Object.entries(CLICKS)) {
      for (const [place, where] of Object.entries(PLACES)) {
        sent = [];
        const s = open(connectors);
        set(s);
        c.arm();
        out[`${view} | ${click} | ${place}`] = plain(c.act(s, at(where)));
      }
    }
  }
  clean();
  return out;
}

describe("what a press or a click does", () => {
  it("has a connector in front of every place, for Select alone", () => {
    const s = open("on");
    for (const where of Object.values(PLACES)) {
      expect(s.pick("select", at(where))).toMatchObject({ id: "c1", connector: "c1.k1" });
      expect(s.pick("tool", at(where))?.id).not.toBe("c1");
    }
  });

  it("is the same with connectors on, off or absent", () => {
    const want = every("absent");
    expect(every("on")).toEqual(want);
    expect(every("off")).toEqual(want);
  });

  // Recorded before any tool had a label: a click and its label share one function, so they could
  // be wrong together and still agree.
  const DID: [string, keyof typeof PLACES, unknown][] = [
    [
      "move, b13 and b1 selected",
      "post",
      { took: true, selection: ["b13", "b1"], title: "Move b1 and b13", at: [12, 0, 400] },
    ],
    [
      "move, b13 and b1 selected",
      "itself",
      { took: true, selection: ["b31"], title: "Move b31", at: [1270, 0, 790] },
    ],
    [
      "move, nothing selected",
      "fastener",
      {
        took: false,
        selection: ["c23"],
        error: "select the bars, parts or points to move",
      },
    ],
    ["move, nothing selected", "empty", { took: false, selection: [] }],
    [
      "move, b13 crossed",
      "end",
      { took: true, selection: ["b13"], title: "Move b13.b", at: [900, 300, 560] },
    ],
    [
      "move, on a work plane",
      "empty",
      { took: true, selection: ["b1"], title: "Move b1", at: [600, 700, 500] },
    ],
    [
      "duplicate, its base point",
      "snap",
      { took: true, title: "Duplicate b13", at: [900, 280, 700] },
    ],
    ["duplicate, its base point", "fastener", { took: true, at: [912, 85, 600] }],
    ["duplicate, its base point", "empty", { took: true, at: [900, 300, 730] }],
    ["rotate, nothing selected", "part", { took: true, selection: ["p6"] }],
    ["rotate, nothing selected", "empty", { took: false, selection: [] }],
    [
      "rotate, b1 selected",
      "snap",
      { took: true, title: "Rotate b1", at: [900, 280, 700], snap: "b13 -y face at 200" },
    ],
    ["rotate, b1 selected", "part", { took: true, at: [400, 85, 700], snap: "on p6" }],
    ["rotate, b1 selected", "empty", { took: false, selection: ["b1"] }],
    ["rotate, a turn on", "bar", { took: true, at: [912, 280, 700], snap: "on b13" }],
    ["rotate, a turn on", "empty", { took: true, at: [0, 0, 450] }],
    ["draw, its work plane", "post", { plane: "b1 -y face", picking: false }],
    ["draw, its work plane", "fastener", { plane: "ground (XY)", picking: false }],
    ["draw, its work plane", "empty", { plane: "ground (XY)", picking: false }],
    ["draw, with a work plane already", "empty", { plane: "ground (XY)", picking: false }],
    ["draw, with a work plane already", "part", { plane: "ground (XY)", picking: false }],
    [
      "end pick, a face",
      "post",
      {
        took: true,
        sent: [
          [
            { cmd: "removeEntity", args: { id: "c32" } },
            {
              cmd: "setBar",
              args: {
                id: "b31",
                set: { ends: { a: { plane: { face: { bar: "b1", face: "+x" } } } } },
              },
            },
          ],
        ],
      },
    ],
    ["end pick, a face", "bar", { pick: { why: "b31.a's line misses b13" }, sent: [] }],
    ["end pick, an end", "fastener", { pick: { why: "click a bar" }, sent: [] }],
    ["end pick, an end", "empty", { took: true, sent: [] }],
    ["connect", "end", ["b13.b"]],
    ["pattern", "post", "b1"],
    ["align", "post", { snap: "b1 -y", reading: "flush with b1's -Y side · by [0, -560, 0]" }],
  ];
  it.each(DID)("does what it did before the labels: %s, %s", (click, place, want) => {
    const s = open("on");
    CLICKS[click]?.arm();
    const did = plain(CLICKS[click]?.act(s, at(PLACES[place])));
    if (typeof want === "object" && !Array.isArray(want)) expect(did).toMatchObject(want as object);
    else expect(did).toEqual(want);
  });
});

/** Puts the pointer at a place, as the view's canvas tells of it. */
const point = (where: Place, pressed = false) => {
  viewPointer.value = { e: at(where), pressed };
};
/** The label once the frame after it is wanted has come. */
const said = () => {
  frame();
  return hint.value?.text;
};
const LABELLED = Object.entries(CLICKS).filter(([, c]) => c.says);

describe("the label by the pointer", () => {
  it.each(LABELLED)("says what a click does, and changes nothing about it: %s", (_, c) => {
    for (const connectors of ["on", "off", "absent"] as const) {
      for (const [view, set] of Object.entries(VIEWS)) {
        for (const [place, where] of Object.entries(PLACES)) {
          const what = `${connectors} | ${view} | ${place}`;
          sent = [];
          const bare = open(connectors);
          set(bare);
          c.arm();
          const alone = plain(c.act(bare, at(where)));

          sent = [];
          const s = open(connectors);
          set(s);
          c.arm();
          point(where);
          const label = said();
          const checks = s.now.picks.length;
          const did = plain(c.act(s, at(where)));
          expect(did, what).toEqual(alone);
          expect(label, what).toContain(c.says?.(did));
          expect(checks, what).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  const MOVE = `drag it, or click; ${modifierWord("alt")} frees what joins it`;
  const TURN = "click it, Enter for the selection's centre, or drag a ring";
  const texts: [string, string, keyof typeof PLACES, string][] = [
    [
      "a body",
      "move, b13 and b1 selected",
      "post",
      `moves the selection (2) · base point: on b1 · ${MOVE}`,
    ],
    [
      "a snap",
      "move, b13 and b1 selected",
      "snap",
      `moves the selection (2) · base point: b13 -y face (world -Y) at 200 · ${MOVE}`,
    ],
    [
      "an end",
      "move, b1 selected",
      "end",
      `moves b13, not the selection · base point: end b13.b · ${MOVE}`,
    ],
    [
      "the work plane",
      "move, on a work plane",
      "empty",
      `moves b1 · base point: on the work plane · ${MOVE}`,
    ],
    [
      "no point at all",
      "move, b1 selected",
      "empty",
      `moves b1 · base point: its centre · ${MOVE}`,
    ],
    [
      "nothing",
      "move, nothing selected",
      "empty",
      "nothing here to move · drag a bar or a part to move it",
    ],
    [
      "a copy's base",
      "duplicate, its base point",
      "end",
      "base point: end b13.b · click it, or drag",
    ],
    [
      "a copy's base, where it is",
      "duplicate, its base point",
      "empty",
      "base point: where it is now · click, or drag",
    ],
    [
      "a fastener as a base",
      "duplicate, its base point",
      "fastener",
      "base point: on c23 · click it, or drag",
    ],
    ["a body to turn", "rotate, nothing selected", "part", "selects p6, to turn it · click"],
    [
      "nothing to turn",
      "rotate, nothing selected",
      "empty",
      "nothing here to turn · click a bar or a part to turn it",
    ],
    ["a centre", "rotate, b1 selected", "end", `centre: end b13.b · ${TURN}`],
    [
      "no centre",
      "rotate, b1 selected",
      "empty",
      "nothing here for a centre · Enter for the selection's centre, or drag a ring",
    ],
    ["a turn's centre", "rotate, a turn on", "bar", "moves the centre: on b13 · click"],
    ["a work plane", "draw, its work plane", "post", "sets the work plane to b1 -y face · click"],
    [
      "no work plane",
      "draw, its work plane",
      "part",
      "resets the work plane to the ground · click a bar's side face for the work plane",
    ],
    [
      "an end's plane",
      "end pick, a face",
      "post",
      "click: b31.a stops at b1's face +x · Esc cancels",
    ],
    [
      "a refused plane",
      "end pick, a face",
      "bar",
      "b31.a's line misses b13 · click the face b31.a stops at · Esc cancels",
    ],
    [
      "no plane",
      "end pick, an end",
      "empty",
      "a click here cancels the pick · click the end b31.a is flush with · Esc cancels",
    ],
  ];
  it.each(texts)("names the target, and keeps the keys: %s", (_, click, place, want) => {
    open("on");
    CLICKS[click]?.arm();
    point(PLACES[place]);
    expect(said()).toBe(want);
  });

  it("gives the snap's own label to tests and agents", () => {
    open("on");
    CLICKS["rotate, b1 selected"]?.arm();
    point(PLACES.snap);
    said();
    expect(hint.value?.snap).toBe("b13 -y face at 200");
  });

  it.each(LABELLED)("is not what a click takes: it picks at its own place: %s", (_, c) => {
    const there = open("on");
    c.arm();
    const want = plain(c.act(there, at(PLACES.post)));
    sent = [];
    const s = open("on");
    c.arm();
    point(PLACES.part);
    const label = said();
    // The pointer moved on, and the press came before the frame that would have said so.
    point(PLACES.post);
    expect(hint.value?.text).toBe(label);
    s.now.picks.length = 0;
    expect(plain(c.act(s, at(PLACES.post)))).toEqual(want);
  });

  it.each(LABELLED)("checks at most once a frame, and only where the pointer is: %s", (_, c) => {
    const s = open("on");
    c.arm();
    s.now.picks.length = 0;
    for (let x = 0; x < 200; x++) point([900 + x / 100, 700]);
    expect(s.now.picks.length).toBe(0);
    frame();
    expect(s.now.picks.length).toBeLessThanOrEqual(1);
    const once = s.now.picks.length;
    // No move, no change, and a frame drawn for something else: no check.
    for (const cb of s.now.renders) cb();
    frame();
    // Away from the view, or with a button down: none either, whatever changes.
    viewPointer.value = undefined;
    hidden.value = new Set(["b31"]);
    frame();
    point(PLACES.bar, true);
    hidden.value = new Set();
    s.now.pan = 4;
    for (const cb of s.now.renders) cb();
    frame();
    expect(s.now.picks.length).toBe(once);
  });

  const stale: [string, (s: Stage) => void][] = [
    ["hidden", () => (hidden.value = new Set(["b13"]))],
    [
      "cut away",
      (s) => {
        s.now.clipped = (p) => p[1] < 400;
        sectionPlane.value = { axis: "y", at_mm: 400, flip: false };
      },
    ],
  ];
  it.each(stale)("never names what is %s", (_, change) => {
    for (const [name, c] of LABELLED) {
      const s = open("on");
      c.arm();
      point(PLACES.bar);
      said();
      change(s);
      expect(hint.value, name).toBeUndefined();
      expect(hover.value, name).toBeUndefined();
      const now = said() ?? "";
      // The selection may hold it still: only a target under the pointer is meant here.
      expect(now, name).not.toMatch(/on b13|b13 -y face|stops at b13|with b13|selects b13/);
    }
  });

  it("goes with the pointer, the tool, and what it was for", () => {
    for (const [name, c] of LABELLED) {
      open("on");
      c.arm();
      point(PLACES.bar);
      expect(said(), name).toBeTruthy();
      viewPointer.value = undefined;
      expect(hint.value, name).toBeUndefined();
      expect(hover.value, name).toBeUndefined();
      point(PLACES.bar);
      expect(said(), name).toBeTruthy();
      activeTool.value = "measure";
      expect(hint.value, name).toBeUndefined();
      expect(hover.value, name).toBeUndefined();
      expect(said(), name).toBeUndefined();
    }
  });

  it("follows the selection, the camera, the model and Show connectors", () => {
    const s = open("on");
    CLICKS["move, b1 selected"]?.arm();
    point(PLACES.bar);
    expect(said()).toMatch(/^moves b13, not the selection · /);
    selection.value = new Set(["b13", "b1"]);
    expect(said()).toMatch(/^moves the selection \(2\) · /);
    // The camera moved: the post is under the pointer now.
    s.now.pan = PLACES.post[0] - PLACES.bar[0];
    for (const cb of s.now.renders) cb();
    expect(said()).toMatch(/base point: on b1 · /);
    for (const change of [
      () => {
        showConnectors.value = false;
      },
      () => {
        model.value = { ...cart, rev: cart.rev + 1 };
      },
    ]) {
      const n = s.now.picks.length;
      change();
      expect(hint.value).toBeUndefined();
      expect(said()).toMatch(/base point: on b1 · /);
      expect(s.now.picks.length).toBe(n + 1);
    }
  });

  it("comes back when a gesture ends, and leaves a gesture its own words", () => {
    const s = open("on");
    CLICKS["move, b1 selected"]?.arm();
    point(PLACES.post);
    expect(said()).toMatch(/^moves b1 · /);
    s.now.grab?.press(at(PLACES.post));
    expect(said()).toBeUndefined();
    tools?.fieldKey({ key: "Escape" } as KeyboardEvent);
    expect(said()).toMatch(/^moves b1 · /);
  });

  it("says what a ring would do where a press takes the ring, and picks nothing", () => {
    for (const name of ["rotate, b1 selected", "rotate, a turn on"]) {
      const s = open("on");
      CLICKS[name]?.arm();
      s.now.part = "ring-x";
      s.now.picks.length = 0;
      point(PLACES.bar);
      expect(said()).toBe("drag the ring to turn about X, or click it and type the angle");
      expect(s.now.picks.length).toBe(0);
    }
  });
});

describe("picking a plane for an end", () => {
  const arm = () => CLICKS["end pick, a face"]?.arm();
  /** Esc as the app routes it, with the focus on the page; whether anything took it. */
  const esc = () =>
    routeKey({ key: "Escape", target: null, preventDefault() {} } as unknown as KeyboardEvent);
  /** On one of the selected bar's handles. */
  const onHandle = (end: "a" | "b") => {
    const h = hookFields()
      .handles?.()
      .find((x) => x.end === end);
    if (!h) throw new Error(`there is no handle at end ${end}`);
    return at([h.p[0], h.p[2]]);
  };

  it("takes a press on a handle as a pick of the bar there, which drags nothing", () => {
    const s = open("on");
    arm();
    expect(s.now.grab?.press(onHandle("a"))).toBe(true);
    expect(gesture.value).toBeUndefined();
    expect(endPick.value).toBeUndefined();
    expect(sent).toHaveLength(1);
  });

  it("gives a free end its handle back once Esc has ended it, with nothing sent", () => {
    const s = open("on");
    // b13.b can be dragged. Its handle is on b13 itself, which a pick for it refuses.
    select(["b13"], "replace");
    endPick.value = { bar: "b13", end: "b", kind: "face" };
    expect(s.now.grab?.press(onHandle("b"))).toBe(true);
    expect(endPick.value?.why).toBe("that is b13 itself: click another bar");
    expect(gesture.value).toBeUndefined();

    expect(esc()).toBe(true);
    expect(endPick.value).toBeUndefined();
    expect(s.now.grab?.press(onHandle("b"))).toBe(true);
    expect(gesture.value?.kind).toBe("end");
    expect(sent).toEqual([]);
  });

  it("never hovers a connector, or anything else, while its click takes what is behind", () => {
    const s = open("on");
    // Before the pick, Select's hover is on the connector.
    expect(s.pick("select", at(PLACES.post))?.connector).toBe("c1.k1");
    expect(s.now.grab?.busy()).toBe(false);
    arm();
    expect(s.now.grab?.busy()).toBe(true);
    point(PLACES.post);
    expect(said()).toContain("b1's face +x");
    s.now.grab?.press(at(PLACES.post));
    expect(sent).toHaveLength(1);
    expect(s.now.grab?.busy()).toBe(false);
  });

  it("forgets the view's hover as soon as it is armed, with no move of the pointer", () => {
    const s = open("on");
    expect(s.now.cleared).toBe(0);
    arm();
    expect(s.now.cleared).toBe(1);
    // A refused click leaves it armed: there is no hover to forget again.
    s.now.grab?.press(at(PLACES.bar));
    expect(endPick.value?.why).toBeTruthy();
    expect(s.now.cleared).toBe(1);
    endPick.value = undefined;
    arm();
    expect(s.now.cleared).toBe(2);
  });

  it("tints only what its click would take, with no hover label", () => {
    const tints: Partial<Record<keyof typeof PLACES, string>> = { post: "b1" };
    for (const connectors of ["on", "off", "absent"] as const) {
      open(connectors);
      arm();
      for (const [place, where] of Object.entries(PLACES)) {
        point(where);
        said();
        const id = tints[place as keyof typeof PLACES];
        expect(hover.value, place).toEqual(id ? { ids: [id], from: "pick" } : undefined);
      }
    }
  });

  it("takes its tint away when it ends, and never another region's hover", () => {
    for (const end of [
      () => {
        endPick.value = undefined;
      },
      (s: Stage) => s.now.grab?.press(at(PLACES.post)),
      (s: Stage) => s.now.grab?.press(at(PLACES.empty)),
      () => select(["b1"], "replace"),
      () => expect(esc()).toBe(true),
    ]) {
      const s = open("on");
      arm();
      point(PLACES.post);
      said();
      expect(hover.value?.from).toBe("pick");
      end(s);
      expect(endPick.value).toBeUndefined();
      expect([hover.value, hint.value]).toEqual([undefined, undefined]);
      expect(said()).toBeUndefined();
    }
    const s = open("on");
    arm();
    point(PLACES.post);
    said();
    hover.value = { ids: ["b2"], from: "chip" };
    s.now.grab?.press(at(PLACES.empty));
    expect(hover.value).toEqual({ ids: ["b2"], from: "chip" });
    hover.value = viewHover("b3");
    expect(hover.value.from).toBe("view");
  });

  it("keeps its cursor", () => {
    const s = open("on");
    arm();
    s.now.grab?.move(at(PLACES.post), false);
    expect(s.viewer.canvas.style.cursor).toBe("crosshair");
  });
});
