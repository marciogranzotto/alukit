import { cp, rm } from "node:fs/promises";
import { join } from "node:path";
import {
  Box3,
  type BufferAttribute,
  Color,
  InstancedMesh,
  Matrix4,
  Raycaster,
  Vector3,
} from "three";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { editJson, mergePatch, readJson, scratchFixtures } from "#core/testing.ts";
import { capture } from "../../cli/testing.ts";
import type { V3 } from "../../mesh/model.ts";
import { ConnectorLayer, type Fill } from "../../viewer/connectors.ts";
import { type Pickable, reach } from "../../viewer/pick.ts";
import { drawnBodies, hidden, hiddenCount, hide, isolate, showAll } from "../focus.ts";
import { connectorModel } from "../inspector/ConnectorRows.tsx";
import type { Model } from "../model.ts";
import { boxOf } from "../targets.ts";
import { viewOf } from "../testing.ts";
import { viewTheme } from "../theme/tokens.ts";
import { connectorShown, sizeOf, sizeText } from "./size.ts";
import { showConnectors } from "./viewer.ts";
import { hoverWords } from "./words.ts";

/**
 * Derive's own connector records through the app (bc): how the view draws each, what a ray at it
 * picks, what the hover then says, and what hiding its connection leaves. Every expected place is
 * worked out from the layout and the items' own sizes, as each group says.
 *
 * There is no WebGL and no scene: a ray meets the connectors alone, without the bars around them,
 * which `pick.test.ts` covers. Hiding is the app's own, given to the layer as the scene gives it.
 */

const DARK = viewTheme("dark");
type Box = [V3, V3];

/** How one record must look, where its body is, and what is said of it under the pointer. */
interface Want {
  id: string;
  status: "placed" | "assumed";
  fill: Fill;
  line: "solid" | "dashed";
  hatched?: boolean;
  open?: boolean;
  context?: boolean;
  box: Box;
  /** Where a ray straight down first meets it. */
  at: V3;
  /**
   * Its hover's lines but its connection: its item and status; its bar and side, after its
   * connection; the rest.
   */
  says: readonly [first: string, place: string, rest: string];
}

let root: string;
let made = 0;
beforeAll(async () => {
  root = await scratchFixtures();
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});
afterEach(() => {
  showAll();
  showConnectors.value = true;
});

/** A golden's project as the app is given it, changed by its own cases (by name) and patches. */
async function golden(name: string, ...changes: (string | object)[]): Promise<Model> {
  const from = join(root, "golden-gen", name);
  const dir = `${from}-records-${++made}`;
  await cp(from, dir, { recursive: true });
  const { cases } = readJson(join(from, "expected.json")) as {
    cases: { name: string; patch: object }[];
  };
  for (const change of changes) {
    const patch = typeof change === "string" ? cases.find((c) => c.name === change)?.patch : change;
    if (!patch) throw new Error(`${name} has no case "${change}"`);
    await editJson(join(dir, "alukit.json"), (doc) => Object.assign(doc, mergePatch(doc, patch)));
  }
  return viewOf(dir);
}

function layerOf(m: Model): ConnectorLayer {
  const l = new ConnectorLayer(DARK, () => 1);
  l.set({ connectors: m.derived.connectors, display: m.display });
  l.paint({
    own: (tone) => tone,
    shade: (_, own) => own,
    selected: () => false,
    ghosted: () => false,
  });
  l.group.updateMatrixWorld(true);
  return l;
}

/** To 0.01 mm, as derive writes a pose, and with no −0. */
const rounded = ({ x, y, z }: Vector3): V3 => {
  const to = (v: number) => Math.round(v * 100) / 100 + 0;
  return [to(x), to(y), to(z)];
};

/** A record's body: its triangles' bounds, where its instance puts them, and its colour. */
function bodyOf(l: ConnectorLayer, id: string): { box: Box; colour: number } {
  for (const mesh of l.pickable()) {
    if (!(mesh instanceof InstancedMesh)) continue;
    for (let i = 0; i < mesh.count; i++) {
      if (l.at(mesh, i)?.connector !== id) continue;
      const matrix = new Matrix4();
      const colour = new Color();
      mesh.getMatrixAt(i, matrix);
      mesh.getColorAt(i, colour);
      // Exact, as every turn here is a right angle.
      const { min, max } = new Box3()
        .setFromBufferAttribute(mesh.geometry.getAttribute("position") as BufferAttribute)
        .applyMatrix4(matrix);
      return { box: [rounded(min), rounded(max)], colour: colour.getHex() };
    }
  }
  throw new Error(`${id} has no body`);
}

const NO_BODIES: Pickable = { pickable: () => [], at: () => undefined };

/** What Select picks straight down at x and y, as the scene asks, and where the ray meets it. */
function pick(l: ConnectorLayer, [x, y]: readonly number[]) {
  const ray = new Raycaster(new Vector3(x, y, 5000), new Vector3(0, 0, -1));
  const found = reach(ray, { bodies: NO_BODIES, connectors: l }, "select", {
    clipped: () => false,
    hidden: (id) => hidden.value.has(id),
  });
  return found && { id: found.id, connector: found.connector, at: rounded(found.hit.point) };
}

const connectionOf = (id: string) => id.slice(0, id.lastIndexOf("."));

/** The model draws these records and no others, and each is drawn, picked and named as it must. */
function expectDrawn(m: Model, l: ConnectorLayer, want: readonly Want[]) {
  expect(l.list()).toMatchObject(
    want.map(({ id, status, fill, line, hatched = false, open = false }) => {
      return { id, connection: connectionOf(id), status, fill, line, hatched, open, shown: true };
    }),
  );
  for (const { id, context = false, box, at, says } of want) {
    // In the colour of what its item says it is made of (2026-12-07): the test catalog says
    // nothing, so plain steel, its default; Forseti's items say theirs.
    const record = m.derived.connectors?.find((r) => r.id === id);
    const surface = record ? m.display.connectors[record.item]?.surface : undefined;
    if (!record?.item.startsWith("forseti:"))
      expect(surface, id).toEqual({ is: "steel", src: "default" });
    const colour = context ? DARK.body.context : DARK.body.metal[surface?.is ?? "steel"];
    expect(bodyOf(l, id), id).toEqual({ box, colour });
    const picked = pick(l, at);
    expect(picked, id).toEqual({ id: connectionOf(id), connector: id, at });
    expect(hoverWords(m, connectionOf(id), [], picked?.connector), id).toEqual([
      says[0],
      `${connectionOf(id)}  ⊥ butt · ${says[1]}`,
      says[2],
    ]);
  }
}

/** The records that the view shows, once it hides what the app does. */
function shownBy(l: ConnectorLayer): string[] {
  l.setHidden(hidden.value);
  return l
    .list()
    .filter((r) => r.shown)
    .map((r) => r.id);
}

const BOX = "box only, its shape isn't sourced";
/** What a CT100 says of its L shape, read off the vendor's drawings. */
const ESTIMATED = "some of its sizes are estimated; details in the inspector";
/** The minus sign that the words write for a face's or a world direction's minus. */
const M = "−";
/**
 * A side of a post whose faces look along the world's axes, as the words say it: its world
 * direction first, then the face its document saves (the designer review's finding 8).
 */
const onPost = (bar: string, face: string) =>
  `world ${face.toUpperCase().replace("-", M)} face of ${bar} (${face.replace("-", M)})`;

/**
 * Three posts 40 wide, at x = 300, 600 and 900 on a 1015 rail whose top is at z = 20: a template
 * and two copies. B100 is 100 x 38 x 100 from its heel, which stands 20 from its post's middle.
 * Its far hole, 4.5 in radius, is 90 from its heel. So on the last post it ends at 1014.5, on the
 * rail, and the bracket itself at 1020, past it. Two brackets fit in the 260 between two posts.
 */
describe("a live pattern's copies", () => {
  const PATTERN = {
    bars: { b1: { b: [1015, 0, 0] }, b2: { a: [300, 0, 0], b: [300, 0, 520] } },
    patterns: { pt1: { template: ["b2", "c1"], along: "b1", pitch_mm: 300, count: 3 } },
  };
  const TWO = { connections: { c1: { qty: 2 } } };
  const POSTS = [
    ["", 300],
    ["@1", 600],
    ["@2", 900],
  ] as const;

  /** A bracket on one side of the post at x: from 20 to 120 out from its middle. */
  function bracket(
    copy: string,
    k: number,
    x: number,
    side: "+x" | "-x",
    look: Pick<Want, "status" | "line">,
    status: string,
    why?: string,
  ): Want {
    const [from, to] = side === "+x" ? [x + 20, x + 120] : [x - 120, x - 20];
    return {
      id: `c1${copy}.k${k}`,
      fill: look.status === "assumed" ? "faint" : "translucent",
      ...look,
      box: [
        [from, -19, 20],
        [to, 19, 120],
      ],
      at: [(from + to) / 2, 1, 120],
      says: [
        `B100 · ${status}`,
        onPost(`b2${copy}`, side),
        why === undefined ? BOX : `${why} · ${BOX}`,
      ],
    };
  }
  const placed = { status: "placed", line: "solid" } as const;

  it("draws, picks and names each copy's own bracket, its side assumed", async () => {
    const m = await golden("G52", PATTERN);
    expectDrawn(
      m,
      layerOf(m),
      POSTS.map(([copy, x]) => {
        // Only the template's can be chosen in the inspector.
        const ask = copy === "" ? "; choose it in the inspector" : "";
        const why = `+X or ${M}X fits${ask}`;
        const look = { status: "assumed", line: "dashed" } as const;
        return bracket(copy, 1, x, "+x", look, "side assumed", why);
      }),
    );
  });

  it("draws, picks and names each of a copy's two brackets", async () => {
    const m = await golden("G52", PATTERN, TWO);
    expectDrawn(
      m,
      layerOf(m),
      POSTS.flatMap(([copy, x]) => [
        bracket(copy, 1, x, "+x", placed, "placed"),
        bracket(copy, 2, x, "-x", placed, "placed"),
      ]),
    );
  });

  it("draws, picks and names each copy's on the side saved for its template", async () => {
    const m = await golden("G52", PATTERN, {
      connections: { c1: { connector_sides: { "b2.a": ["-x"] } } },
    });
    expectDrawn(
      m,
      layerOf(m),
      POSTS.map(([copy, x]) => bracket(copy, 1, x, "-x", placed, "placed, side chosen")),
    );
  });

  it("hides and isolates one copy's brackets, and leaves its template's and the other's", async () => {
    const m = await golden("G52", PATTERN, TWO);
    const l = layerOf(m);
    const all = POSTS.flatMap(([copy]) => [`c1${copy}.k1`, `c1${copy}.k2`]);
    const copy1 = ["c1@1.k1", "c1@1.k2"];
    const rest = all.filter((id) => !copy1.includes(id));
    /** What is picked over each post's two brackets, from the first post's +x on. */
    const picked = () =>
      POSTS.flatMap(([, x]) => [x + 70, x - 70]).map((x) => pick(l, [x, 1])?.connector);
    expect(shownBy(l)).toEqual(all);
    expect(picked()).toEqual(all);
    expect([...drawnBodies(m)].sort()).toEqual(
      ["b1", "b2", "b2@1", "b2@2", "c1", "c1@1", "c1@2"].sort(),
    );

    // A connection stands for its bars too.
    hide(m, ["c1@1"]);
    expect([...hidden.value].sort()).toEqual(["b1", "b2@1", "c1@1"]);
    expect(hiddenCount(m, hidden.value)).toBe(3);
    expect(shownBy(l)).toEqual(rest);
    expect(picked()).toEqual(all.map((id) => (copy1.includes(id) ? undefined : id)));

    showAll();
    expect(shownBy(l)).toEqual(all);
    isolate(m, ["c1@1"]);
    expect([...hidden.value].sort()).toEqual(["b2", "b2@2", "c1", "c1@2"]);
    expect(shownBy(l)).toEqual(copy1);
    expect(picked()).toEqual(all.map((id) => (copy1.includes(id) ? id : undefined)));
  });

  it("counts a copy's bracket in its own size alone, and only while it is shown", async () => {
    const m = await golden("G52", PATTERN);
    const size = (...refs: string[]) => sizeText(sizeOf(m, refs) as Box);
    const PLAIN = "1015 × 40 × 540 mm";
    expect(size("c1@2")).toBe("1020 × 40 × 540 mm");
    expect(size("c1@1")).toBe(PLAIN);
    expect(size("c1")).toBe(PLAIN);
    // Its own box is its bracket alone: 920 to 1020.
    expect(boxOf(m, ["c1@2"], [], connectorShown)).toEqual([
      [920, -19, 20],
      [1020, 19, 120],
    ]);
    hidden.value = new Set(["c1"]);
    expect(size("c1@2")).toBe("1020 × 40 × 540 mm");
    hidden.value = new Set(["c1@2"]);
    expect(size("c1@2")).toBe(PLAIN);
    hidden.value = new Set();
    showConnectors.value = false;
    expect(size("c1@2")).toBe(PLAIN);
  });
});

/**
 * G52's post, 40 wide at x = 20, flush with the end of its 600 rail, whose top is at z = 20. A
 * bracket's heel is at x = 40, on its +x side: the rail doesn't go under its other one. A joint is
 * context only when every bar it joins is (X11), so with one of the two marked it is the build's.
 */
describe("a context joint's", () => {
  const CONTEXT = { bars: { b1: { context: true }, b2: { context: true } } };
  const SHAPED = { connections: { c1: { connector: "test-bc:B38-SHAPE" } } };
  const SIDE = onPost("b2", "+x");
  const NOT_BUILT = "context, not part of the build";
  // Its legs are 6 thick: 20 out from the heel, a ray meets the base leg's top, not the box's.
  const shaped: Omit<Want, "fill" | "says"> = {
    id: "c1.k1",
    status: "placed",
    line: "solid",
    box: [
      [40, -14, 20],
      [78, 14, 58],
    ],
    at: [60, 1, 26],
  };
  const SAYS: Want["says"] = [
    "B38-SHAPE · placed",
    SIDE,
    "its shape is sourced · no screws drawn: the catalog gives B38-SHAPE no fastener sets",
  ];

  it("box is drawn in context's colour, picked, and said not to be part of the build", async () => {
    const m = await golden("G52", CONTEXT);
    const l = layerOf(m);
    expectDrawn(m, l, [
      {
        id: "c1.k1",
        status: "placed",
        fill: "translucent",
        line: "solid",
        context: true,
        box: [
          [40, -19, 20],
          [140, 19, 120],
        ],
        at: [90, 1, 120],
        says: ["B100 · placed", SIDE, `${BOX} · ${NOT_BUILT}`],
      },
    ]);
    expect(l.counts()).toMatchObject({ placed: 1, assumed: 0, context: 1 });
  });

  it("known shape is translucent only because it is context", async () => {
    const m = await golden("G52", CONTEXT, SHAPED);
    expectDrawn(m, layerOf(m), [
      {
        ...shaped,
        fill: "translucent",
        context: true,
        says: [SAYS[0], SAYS[1], `${SAYS[2]} · ${NOT_BUILT}`],
      },
    ]);
  });

  it.each(["b1", "b2"])("look isn't taken where only %s is context", async (bar) => {
    const m = await golden("G52", { bars: { [bar]: { context: true } } }, SHAPED);
    expectDrawn(m, layerOf(m), [{ ...shaped, fill: "opaque", says: SAYS }]);
  });

  // Mid-span, at x = 300, both sides are on the rail.
  it("assumed side is dashed, and the inspector has the choice its hover asks for", async () => {
    const m = await golden("G52", "the post mid-span", CONTEXT);
    expectDrawn(m, layerOf(m), [
      {
        id: "c1.k1",
        status: "assumed",
        fill: "faint",
        line: "dashed",
        context: true,
        box: [
          [320, -19, 20],
          [420, 19, 120],
        ],
        at: [370, 1, 120],
        says: [
          "B100 · side assumed",
          SIDE,
          `+X or ${M}X fits; choose it in the inspector · ${BOX} · ${NOT_BUILT}`,
        ],
      },
    ]);
    const { c1 } = m.doc.connections as { c1: Record<string, unknown> };
    const offered = connectorModel(m, "c1", c1).ends.flatMap((e) =>
      e.rows.map((r) => r.choice?.places.map((p) => p.words)),
    );
    // As the side's list says them: the world direction's sign first, as a keyboard types it.
    expect(offered).toEqual([["+X face of b2 (+x)", "-X face of b2 (-x)"]]);
  });

  it("connector hides, isolates and counts in its size as any other's does", async () => {
    const m = await golden("G52", CONTEXT);
    const l = layerOf(m);
    const alone = () => boxOf(m, ["c1"], [], connectorShown);
    expect([...drawnBodies(m)].sort()).toEqual(["b1", "b2", "c1"]);
    expect(alone()).toEqual([
      [40, -19, 20],
      [140, 19, 120],
    ]);
    hide(m, ["c1"]);
    expect(shownBy(l)).toEqual([]);
    expect(pick(l, [90, 1])).toBeUndefined();
    expect(hiddenCount(m, hidden.value)).toBe(3);
    expect(alone()).toBeUndefined();
    showAll();
    isolate(m, ["b1"]);
    expect([...hidden.value].sort()).toEqual(["b2", "c1"]);
    expect(shownBy(l)).toEqual([]);
    isolate(m, ["c1"]);
    expect([...hidden.value]).toEqual([]);
    expect(shownBy(l)).toEqual(["c1.k1"]);
  });
});

/**
 * G55's recipe: a pin in each of two cores of an 80 x 80 post, at (-20, -20) and (20, 20) in its
 * section, on an 80 x 80 rail whose top is at z = 40. A pin's head, 18 across and 4.48 high, bears
 * on the underside of the rail's 3.79 lips, at z = 36.21. Its neck, 7.8 across, is known from
 * there up to the rail's top.
 */
describe("a pin at its mount's hole", () => {
  const PINS = "a recipe's two pins, in two cores";
  /** The pin whose axis is at x and y. The ray passes its neck, and meets the head 6 out. */
  const pin = (id: string, bar: string, x: number, y: number): Want => ({
    id,
    status: "placed",
    fill: "opaque",
    line: "solid",
    open: true,
    box: [
      [x - 9, y - 9, 31.73],
      [x + 9, y + 9, 40],
    ],
    at: [x + 6, y + 0.5, 36.21],
    says: [
      "QC40 · placed at its seat",
      bar,
      "head and 3.79 mm of its neck; the rest isn't sourced",
    ],
  });

  it("is drawn, picked and named as itself, and not as the joint's other pin", async () => {
    const m = await golden("G55", PINS);
    expect(m.derived.connectors?.map((r) => r.at_mm)).toEqual([
      [-20, -20],
      [20, 20],
    ]);
    expectDrawn(m, layerOf(m), [pin("c1.k1", "b2", 280, -20), pin("c1.k2", "b2", 320, 20)]);
  });

  it("is drawn, picked and named at each of its pattern's copies", async () => {
    const m = await golden("G55", PINS, {
      bars: { b1: { b: [1500, 0, 0] } },
      patterns: { pt1: { template: ["b2", "c1"], along: "b1", pitch_mm: 300, count: 3 } },
    });
    expectDrawn(
      m,
      layerOf(m),
      ["", "@1", "@2"].flatMap((copy, i) => [
        pin(`c1${copy}.k1`, `b2${copy}`, 280 + 300 * i, -20),
        pin(`c1${copy}.k2`, `b2${copy}`, 320 + 300 * i, 20),
      ]),
    );
  });

  it("hides, isolates and counts in its size with the joint's other pin", async () => {
    const m = await golden("G55", PINS);
    const l = layerOf(m);
    const alone = () =>
      boxOf(m, ["c1"], [], connectorShown)?.map((p) => rounded(new Vector3(...p)));
    const picked = () => [pick(l, [286, -19.5])?.connector, pick(l, [326, 20.5])?.connector];
    expect([...drawnBodies(m)].sort()).toEqual(["b1", "b2", "c1"]);
    expect(picked()).toEqual(["c1.k1", "c1.k2"]);
    expect(alone()).toEqual([
      [271, -29, 31.73],
      [329, 29, 40],
    ]);
    showConnectors.value = false;
    expect(alone()).toBeUndefined();
    showConnectors.value = true;
    // Its bars alone hide neither.
    hidden.value = new Set(["b1", "b2"]);
    expect(shownBy(l)).toEqual(["c1.k1", "c1.k2"]);
    hidden.value = new Set(["c1"]);
    expect(shownBy(l)).toEqual([]);
    expect(picked()).toEqual([undefined, undefined]);
    expect(alone()).toBeUndefined();
    isolate(m, ["b2"]);
    expect([...hidden.value].sort()).toEqual(["b1", "c1"]);
    expect(shownBy(l)).toEqual([]);
  });
});

/**
 * Forseti's own items, in a project that the CLI makes and locks: four posts on a 2400 rail, and a
 * context post on a 1000 context rail, all with a post's middle at its x and a rail's top at
 * z = 20. CT100-388 is 100 x 38 x 100 from its heel, which stands 20 from its post's middle, and
 * the far hole on its base is 90 from its heel. So 100 from a rail's end, it can't stand on the
 * side nearer that end, and c1's and c5's have one side left. c2's has both. c3's post is of
 * another system. c4's pin bears on PF40-01's 3.79 lips, at z = 16.21. Its head is 18 across and
 * 4.48 high, and its height and its dome's radius are estimates.
 */
describe("Forseti's own connectors", () => {
  const bar = (item: string, a: V3, b: V3, more: object = {}) => ({
    item: `forseti:${item}`,
    a,
    b,
    ...more,
  });
  const post = (x: number, item = "PF40-01") => bar(item, [x, 0, 0], [x, 0, 600]);
  const butt = (through: string, end: string, item = "CT100-388") => ({
    type: "butt",
    through,
    ends: [end],
    connector: `forseti:${item}`,
  });
  const LAYOUT = {
    bars: {
      b1: bar("PF40-01", [0, 0, 0], [2400, 0, 0]),
      b2: post(2300),
      b3: post(1200),
      b4: post(600, "PF30-01"),
      b5: post(1800),
      b6: bar("PF40-01", [0, 3000, 0], [1000, 3000, 0], { context: true }),
      b7: bar("PF40-01", [900, 3000, 0], [900, 3000, 600], { context: true }),
    },
    connections: {
      c1: butt("b1", "b2.a"),
      c2: butt("b1", "b3.a"),
      c3: butt("b1", "b4.a"),
      c4: butt("b1", "b5.a", "CN40-01"),
      c5: butt("b6", "b7.a"),
    },
  };
  let m: Model;
  beforeAll(async () => {
    const dir = join(root, "forseti");
    const cli = async (...args: string[]) => {
      const { code, out, err } = await capture(args);
      expect(code, `${args[0]}: ${out}${err}`).toBe(0);
    };
    await cli("new", dir, "--catalog", "forseti", "--currency", "BRL");
    await editJson(join(dir, "alukit.json"), (doc) => Object.assign(doc, mergePatch(doc, LAYOUT)));
    await cli("lock", "update", dir);
    m = await viewOf(dir);
  });

  /**
   * A CT100-388's box, from its least x and its post's y. A ray straight down 50 along its base leg
   * meets its strut's outer face, x + z = 87.9 from the heel, at 37.9 above the rail's top, z 20.
   */
  const box = (x: number, y: number): Box => [
    [x, y - 19, 20],
    [x + 100, y + 19, 120],
  ];
  const minus = (post: string, more = ""): Want["says"] => [
    "CT100-388 · placed",
    onPost(post, "-x"),
    `${ESTIMATED}${more}`,
  ];

  it("are drawn, picked and named where they are placed", () => {
    expectDrawn(m, layerOf(m), [
      {
        id: "c1.k1",
        status: "placed",
        fill: "opaque",
        line: "solid",
        hatched: true,
        box: box(2180, 0),
        at: [2230, 1, 57.9],
        says: minus("b2"),
      },
      {
        id: "c2.k1",
        status: "assumed",
        fill: "faint",
        line: "dashed",
        hatched: true,
        box: box(1220, 0),
        at: [1270, 1, 57.9],
        says: [
          "CT100-388 · side assumed",
          onPost("b3", "+x"),
          `+X or ${M}X fits; choose it in the inspector · ${ESTIMATED}`,
        ],
      },
      {
        id: "c4.k1",
        status: "placed",
        fill: "opaque",
        line: "solid",
        hatched: true,
        open: true,
        box: [
          [1791, -9, 11.73],
          [1809, 9, 20],
        ],
        at: [1806, 0.5, 16.21],
        says: [
          "CN40-01 · placed at its seat",
          "b5",
          "head and 3.79 mm of its neck; the rest isn't sourced; some of its sizes are estimated; details in the inspector",
        ],
      },
      {
        id: "c5.k1",
        status: "placed",
        fill: "translucent",
        line: "solid",
        hatched: true,
        context: true,
        box: box(780, 3000),
        at: [830, 3001, 57.9],
        says: minus("b7", " · context, not part of the build"),
      },
    ]);
    // c3's bracket is counted all the same, and has a drawing, but no place.
    expect(m.derived.connectors?.find((r) => r.id === "c3.k1")).toMatchObject({
      item: "forseti:CT100-388",
      fidelity: "estimated",
      status: "unplaced",
      reason: "fit",
    });
  });

  it("hide, isolate and count in their sizes one joint at a time", () => {
    const l = layerOf(m);
    const alone = (id: string) =>
      boxOf(m, [id], [], connectorShown)?.map((p) => rounded(new Vector3(...p)));
    const AT = [
      [2230, 1],
      [1270, 1],
      [1806, 0.5],
      [830, 3001],
    ];
    const picked = () => AT.map((p) => pick(l, p)?.connector);
    expect(drawnBodies(m).filter((id) => id.startsWith("c"))).toEqual(["c1", "c2", "c4", "c5"]);
    expect(picked()).toEqual(["c1.k1", "c2.k1", "c4.k1", "c5.k1"]);
    expect(alone("c1")).toEqual(box(2180, 0));
    expect(alone("c3")).toBeUndefined();
    expect(alone("c4")).toEqual([
      [1791, -9, 11.73],
      [1809, 9, 20],
    ]);
    hide(m, ["c1"]);
    expect([...hidden.value].sort()).toEqual(["b1", "b2", "c1"]);
    expect(shownBy(l)).toEqual(["c2.k1", "c4.k1", "c5.k1"]);
    expect(picked()).toEqual([undefined, "c2.k1", "c4.k1", "c5.k1"]);
    expect(alone("c1")).toBeUndefined();
    showAll();
    isolate(m, ["c4"]);
    expect(shownBy(l)).toEqual(["c4.k1"]);
    expect(picked()).toEqual([undefined, undefined, "c4.k1", undefined]);
  });
});

/**
 * Other kinds that a real joint can have, on 40 x 40 bars. G56's poses are its own by-hand values.
 * On G52 and G57, a B38 is 38 x 28 x 38 from its heel, which stands 20 from its post's middle, on
 * the rail's top at z = 20. Each of these joints has one connector drawn, or none.
 */
describe("another real joint's", () => {
  const B38: Box = [
    [40, -14, 20],
    [78, 14, 58],
  ];
  // The test catalog gives its brackets no fastener sets, so none is drawn, and the hover says so.
  const NO_SET = (id: string) => `no screws drawn: the catalog gives ${id} no fastener sets`;
  const ESTIMATED = `some of its sizes are estimated; details in the inspector · ${NO_SET("B38-EST")}`;
  const b100 = (x: number, z: number): Box => [
    [x, -19, z],
    [x + 100, 19, z + 100],
  ];
  const guess = { status: "assumed", fill: "faint", line: "dashed" } as const;
  const sure = { status: "placed", fill: "translucent", line: "solid" } as const;
  const known = { status: "placed", fill: "opaque", line: "solid", hatched: true } as const;
  const plusX = (bar: string) => onPost(bar, "+x");
  const SOURCED = `its shape is sourced · ${NO_SET("B38-SHAPE")}`;
  const item = (id: string, ...joints: string[]) => ({
    connections: Object.fromEntries(joints.map((c) => [c, { connector: `test-bc:${id}` }])),
  });
  const b38 = (x: number, z: number): Box => [
    [x, -14, z],
    [x + 38, 14, z + 38],
  ];

  type Row = [what: string, golden: string, changes: (string | object)[], want: Want[]];

  /**
   * G56's "a place beside a clash, after round 1", made smaller for brackets that reach 38, with
   * their holes 20.5 to 29.5 out. b4's underside is at z = 80. c1's only place (x 240 to 278, z 20
   * to 58) and c2's (x 252 to 290) clash on b1. c1's also meets c3's +x on b2, where c3's is from
   * z = 42 up. c4's only place (x 140 to 178) settles, and takes c3's -x (162 to 200). So all four
   * are one set, where only the first round counts, and c3's +x is all it has left.
   */
  const NEAR_CLASH = {
    bars: {
      b1: { a: [200, 0, 0], b: [330, 0, 0] },
      b2: { a: [220, 0, 0], b: [220, 0, 100] },
      b3: { a: [310, 0, 0], b: [310, 0, 70] },
      b4: { item: "test-bc:Q40", a: [100, 0, 100], b: [330, 0, 100] },
      b5: { item: "test-bc:Q40", a: [120, 0, -20], b: [120, 0, 100] },
    },
    connections: {
      c3: { type: "butt", through: "b4", ends: ["b2.b"] },
      c4: { type: "butt", through: "b4", ends: ["b5.b"] },
    },
  };

  /**
   * An assumed bracket with a shape is as see-through and dashed as an assumed box, and hatched
   * if any of its sizes is estimated. On G52, b4 is at x 70 to 110 and z 50 to 90, and goes into
   * the bracket's box alone. A sourced shape is drawn as it is, so the view shows whether its legs
   * clear b4 (the designer review's finding 2, and the re-check's wording); an estimated one may
   * clear it.
   */
  const shapes = (
    [
      [
        "B38-SHAPE",
        SOURCED,
        false,
        "its drawn shape is exact, so check its legs against b4 in the view",
      ],
      ["B38-EST", ESTIMATED, true, "its real shape may clear it"],
    ] as const
  ).flatMap(([id, shape, hatched, clears]): Row[] => {
    const assumed = { id: "c1.k1", ...guess, hatched };
    return [
      [
        `${id}, its side assumed,`,
        "G52",
        ["the post mid-span", item(id, "c1")],
        [
          {
            ...assumed,
            box: b38(320, 20),
            at: [340, 1, 26],
            says: [
              `${id} · side assumed`,
              plusX("b2"),
              `+X or ${M}X fits; choose it in the inspector · ${shape}`,
            ],
          },
        ],
      ],
      [
        `${id}, assumed for clearance,`,
        "G52",
        ["a bar through the empty corner", item(id, "c1")],
        [
          {
            ...assumed,
            box: B38,
            at: [60, 1, 26],
            says: [
              `${id} · side assumed`,
              plusX("b2"),
              `+X is the only side left, but it may not clear what's near it; confirm it in the inspector · ${shape} · its box reaches b4; ${clears}`,
            ],
          },
        ],
      ],
      [
        `${id}, in conflict and upside down, beside a placed one,`,
        "G56",
        [NEAR_CLASH, item(id, "c1", "c2", "c3", "c4")],
        [
          {
            ...assumed,
            id: "c3.k1",
            box: b38(240, 42),
            at: [260, 1, 80],
            says: [
              `${id} · side assumed`,
              plusX("b2"),
              `+X is the only side left, but the connectors near it don't all fit; confirm it in the inspector · ${shape}`,
            ],
          },
          {
            id: "c4.k1",
            ...known,
            hatched,
            box: b38(140, 42),
            at: [160, 1, 80],
            says: [`${id} · placed`, plusX("b5"), shape],
          },
        ],
      ],
    ];
  });

  it.each<Row>([
    [
      "bracket assumed for clearance, with what its box reaches, beside a placed one",
      "G56",
      ["a held bracket takes nothing"],
      [
        {
          id: "c1.k1",
          ...guess,
          box: b100(40, 20),
          at: [90, 1, 120],
          says: [
            "B100 · side assumed",
            plusX("b2"),
            `+X is the only side left, but it may not clear what's near it; confirm it in the inspector · ${BOX} · its box reaches p1; its real shape may clear it`,
          ],
        },
        {
          id: "c3.k1",
          ...sure,
          box: b100(240, 20),
          at: [290, 1, 120],
          says: ["B100 · placed", onPost("b4", "-x"), BOX],
        },
      ],
    ],
    // Both stand under b4, so their z is down: their tops are their bases, on its face at z = 180.
    [
      "bracket in conflict, upside down, beside a placed one",
      "G56",
      ["a place beside a clash, after round 1"],
      [
        {
          id: "c3.k1",
          ...guess,
          box: b100(240, 80),
          at: [290, 1, 180],
          says: [
            "B100 · side assumed",
            plusX("b2"),
            `+X is the only side left, but the connectors near it don't all fit; confirm it in the inspector · ${BOX}`,
          ],
        },
        {
          id: "c4.k1",
          ...sure,
          box: b100(40, 80),
          at: [90, 1, 180],
          says: ["B100 · placed", plusX("b5"), BOX],
        },
      ],
    ],
    // Its legs are 6 thick: 20 out from the heel, a ray meets its base leg's top.
    [
      "shape with an estimate",
      "G57",
      ["estimated: a shape with an estimate"],
      [
        {
          id: "c1.k1",
          ...known,
          box: B38,
          at: [60, 1, 26],
          says: ["B38-EST · placed", plusX("b2"), ESTIMATED],
        },
      ],
    ],
    // The post's middle is at x = 300, so on its -x side the heel is at 280.
    [
      "shape with an estimate, on the side chosen",
      "G52",
      ["the post mid-span, -x chosen", { connections: { c1: { connector: "test-bc:B38-EST" } } }],
      [
        {
          id: "c1.k1",
          ...known,
          box: [
            [242, -14, 20],
            [280, 14, 58],
          ],
          at: [260, 1, 26],
          says: ["B38-EST · placed, side chosen", onPost("b2", "-x"), ESTIMATED],
        },
      ],
    ],
    // Nothing of its shape is drawn, so a ray meets its box's top.
    [
      "box, where its item's shape can't be made",
      "G57",
      ["box: a shape that can't be made"],
      [
        {
          id: "c1.k1",
          ...sure,
          box: B38,
          at: [60, 1, 58],
          says: ["B38-BAD · placed", plusX("b2"), BOX],
        },
      ],
    ],
    [
      "box, on the side chosen,",
      "G52",
      ["the post mid-span, -x chosen"],
      [
        {
          id: "c1.k1",
          ...sure,
          box: b100(180, 20),
          at: [230, 1, 120],
          says: ["B100 · placed, side chosen", onPost("b2", "-x"), BOX],
        },
      ],
    ],
    [
      "sourced shape",
      "G57",
      ["parametric: a shape from its source"],
      [
        {
          id: "c1.k1",
          ...known,
          hatched: false,
          box: B38,
          at: [60, 1, 26],
          says: ["B38-SHAPE · placed", plusX("b2"), SOURCED],
        },
      ],
    ],
    [
      "sourced shape, on the side chosen,",
      "G52",
      ["the post mid-span, -x chosen", item("B38-SHAPE", "c1")],
      [
        {
          id: "c1.k1",
          ...known,
          hatched: false,
          box: b38(242, 20),
          at: [260, 1, 26],
          says: ["B38-SHAPE · placed, side chosen", onPost("b2", "-x"), SOURCED],
        },
      ],
    ],
    ...shapes,
  ])("%s is drawn, picked, named, hidden and measured", async (_, name, changes, want) => {
    const m = await golden(name, ...changes);
    const l = layerOf(m);
    expectDrawn(m, l, want);
    const ids = want.map(({ id }) => id);
    for (const { id, box, at } of want) {
      const c = connectionOf(id);
      const alone = () => boxOf(m, [c], [], connectorShown);
      expect(drawnBodies(m)).toContain(c);
      expect(alone()).toEqual(box);
      hidden.value = new Set([c]);
      expect(shownBy(l)).toEqual(ids.filter((x) => x !== id));
      expect(pick(l, at)).toBeUndefined();
      expect(alone()).toBeUndefined();
      showAll();
      isolate(m, [c]);
      expect(shownBy(l)).toEqual([id]);
      showAll();
    }
  });
});
