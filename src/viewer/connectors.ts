import {
  Box3,
  type BufferAttribute,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  InstancedBufferAttribute,
  InstancedInterleavedBuffer,
  InstancedMesh,
  InterleavedBufferAttribute,
  LineBasicMaterial,
  LineDashedMaterial,
  LineSegments,
  Matrix4,
  type MeshLambertMaterial,
  type Object3D,
  type Plane,
  Uint32BufferAttribute,
  Vector3,
} from "three";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import type { ConnectorDrawing } from "#core/connector-shape.ts";
import { connectorEdges, connectorMesh } from "../mesh/connectors.ts";
import { applyMatrix, frameMatrix, type Mat4 } from "../mesh/data.ts";
import type { MeshInput, V3 } from "../mesh/model.ts";
import {
  ASSUMED_FILL,
  bodyMaterial,
  CASING_PX,
  CONNECTOR_EDGE_ALPHA,
  casingInk,
  connectorInk,
  GHOST_EDGES,
  TRANSLUCENT,
} from "./look.ts";
import { connectorCorners, drawnConnectors, type PosedConnector } from "./pick.ts";
import type { Hex, ViewTheme } from "./theme.ts";

/**
 * A butt's connectors in the 3D view (docs/notes/butt-connectors-3d-plan.md §5, §6, "bc"), apart
 * from the scene so that a test needs no WebGL. Each is drawn from its record's pose and its
 * item's shape, both as given: nothing here turns, centres, fits or places one, or makes a shape.
 * A record with no pose, or whose item has no drawing, isn't drawn.
 *
 * Shape and line say how much is known, and colour only helps:
 *
 * - **how sure its place is:** solid edges when placed, dashed edges and a faint body when its side
 *   is assumed (`ASSUMED_FILL` of a translucent body's opacity, so a placed box and an assumed one
 *   differ by their whole body too, bc 15);
 * - **how much of its shape is sourced:** translucent when it is only a box (a body is also
 *   translucent when it is context, faint when it is assumed, and opaque otherwise), hatched when
 *   a value of it is estimated. A pin's known neck stops at an open ring, dashed; a pin with none
 *   is hatched, so it can't pass for a whole one.
 *
 * Every edge lies on a casing: a line in the opposite ink, `CASING_PX` wider on each side, so it
 * shows over bars of any finish (bc 14). Context (X11) is translucent in its own tone. The words say
 * all of it too (`src/ui/viewport/words.ts`).
 */

/** What the scene says of the states a connector is painted in. */
export interface ConnectorPaint {
  /** A body's own colour: its tone, or its item's when coloured by item (none for context). */
  own(tone: Hex, item: string): Hex;
  /** That colour as its connection's state paints it now. */
  shade(connection: string, own: Hex): Hex;
  /** Whether its connection is selected, and whether it is ghosted behind what is shown. */
  selected(connection: string): boolean;
  ghosted(connection: string): boolean;
}

/** How a body is filled: whole, translucent, or faint (an assumed one, `ASSUMED_FILL` of that). */
export type Fill = "opaque" | "translucent" | "faint";

/** One connector as it is drawn, for tests and scripts. */
export interface DrawnConnector {
  id: string;
  connection: string;
  item: string;
  status: "placed" | "assumed";
  origin: readonly [number, number, number];
  fill: Fill;
  line: "solid" | "dashed";
  hatched: boolean;
  /** Where a pin's known neck stops is drawn open, dashed. */
  open: boolean;
  shown: boolean;
}

/** What the layer draws from. */
export interface ConnectorInput {
  connectors: MeshInput["connectors"];
  display: Pick<MeshInput["display"], "connectors">;
}

interface Disposable {
  dispose(): void;
}

/** A record's run in an edge buffer: first vertex and count. */
interface Range {
  start: number;
  count: number;
}

/** One drawn record: what it is, where its body and edges are, and how it was painted last. */
interface Drawn extends Omit<DrawnConnector, "shown"> {
  tone: Hex;
  /** Its item, for colouring by item; context has none. */
  paintItem: string;
  /** The corners of its box, in the world. */
  corners: readonly V3[];
  body: Body;
  instance: number;
  solid: Range;
  dashed: Range;
  painted?: string;
}

/** Instances alike in item, neck, fill and context. */
interface Body {
  mesh: InstancedMesh;
  ink: InstancedBufferAttribute;
  /** Each instance's matrix as placed, 16 floats each: hiding zeroes it, this puts it back. */
  placed: Float32Array;
  records: Drawn[];
}

/** One kind of edge, every record's merged, with its vertex colours. */
interface Edges {
  lines: LineSegments;
  colours: BufferAttribute;
}

/**
 * The casing under both kinds of edge (bc 14): one segment for each edge, the solid ones first, then
 * the dashed. `colours` holds each segment's colour and alpha, four floats.
 */
interface Casing {
  lines: LineSegments2;
  colours: InstancedInterleavedBuffer;
  /** Where the dashed edges' segments start. */
  dashedFrom: number;
}

/** A shape's triangles and edges in its own frame (`ConnectorShape`), made once a build. */
interface Made {
  mesh: ReturnType<typeof connectorMesh>;
  edges: Float32Array;
  open: Float32Array;
  /** How far along its dash each vertex is, mm: the edges' own, and the open ring's. */
  along: Float32Array;
  openAlong: Float32Array;
}

/** A dash and its gap, CSS pixels at their smallest; and the longest the two may be, mm. */
export const DASH = { on_px: 5, off_px: 3, longest_mm: 8 } as const;

/**
 * The dashes' scale at so many pixels a millimetre: a dash and its gap are `DASH.on_px` and
 * `DASH.off_px` over it, in millimetres. It keeps a dash between its size and twice it on the
 * screen, and never over 8 mm, so a small connector's edges still show theirs. It steps by
 * doubling, so dashes don't creep along the edges while the view zooms.
 */
export function dashScale(pxPerMm: number): number {
  const least = (DASH.on_px + DASH.off_px) / DASH.longest_mm;
  return Math.max(least, 2 ** Math.floor(Math.log2(Math.max(pxPerMm, least))));
}

/** The hatch: how far apart its lines are across the screen, and how wide each is, CSS pixels. */
const HATCH = { every_px: 9, wide_px: 2 } as const;

/** The casing after every translucent body, and before every edge, which lies on it. */
const CASING_ORDER = 1;

/** Edges after every translucent body, so a body never dims the edges that say what it is. */
const EDGE_ORDER = 2;

/** The dashed x-ray's place among the overlays: with the selection's own. */
const XRAY_ORDER = 800;

/**
 * A connector's surface: a body's, hatched where its instance says so (`hatchInk`: a colour, and
 * how strongly). The lines are the screen's, not the shape's, so they read the same on any face
 * and fall together on a translucent body's two layers. Every connector surface has the hatch's
 * code, so a hatched one takes the same program as a plain one. It has the faint fill's too
 * (`bodyFill`, each instance's share of the material's opacity), so a faint body takes the translucent
 * one's material and program, with one float more an instance (bc 15).
 */
function surface(px: { value: number }, opts: Parameters<typeof bodyMaterial>[0] = {}) {
  const m = bodyMaterial(opts);
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uHatchPx = px;
    shader.vertexShader = patch(
      `attribute vec4 hatchInk;\nattribute float bodyFill;\nvarying vec4 vHatchInk;\nvarying float vBodyFill;\n${shader.vertexShader}`,
      "#include <fog_vertex>",
      "#include <fog_vertex>\n\tvHatchInk = hatchInk;\n\tvBodyFill = bodyFill;",
    );
    shader.fragmentShader = patch(
      `uniform float uHatchPx;\nvarying vec4 vHatchInk;\nvarying float vBodyFill;\n${shader.fragmentShader}`,
      "#include <opaque_fragment>",
      [
        "diffuseColor.a *= vBodyFill;",
        `\tfloat hatchAt = mod( gl_FragCoord.x + gl_FragCoord.y, ${HATCH.every_px.toFixed(1)} * uHatchPx );`,
        `\tfloat hatch = vHatchInk.a * step( hatchAt, ${HATCH.wide_px.toFixed(1)} * uHatchPx );`,
        "\toutgoingLight = mix( outgoingLight, vHatchInk.rgb, hatch );",
        "\tdiffuseColor.a = mix( diffuseColor.a, 1.0, hatch );",
        "\t#include <opaque_fragment>",
      ].join("\n"),
    );
  };
  m.customProgramCacheKey = () => "connector";
  return m;
}

/** `source` with `find`, which it must have once, replaced: a three.js update can't drop it unseen. */
function patch(source: string, find: string, replace: string): string {
  const at = source.indexOf(find);
  if (at < 0 || source.indexOf(find, at + 1) >= 0) {
    throw new Error(`a connector shader expects "${find}" once in three's code`);
  }
  return source.slice(0, at) + replace + source.slice(at + find.length);
}

/**
 * The casing's material (bc 14): three's wide line (`LineMaterial`), as a WebGL line is one pixel
 * wide whatever its `linewidth`. Its width is in CSS pixels, as `LineSegments2` sets `resolution`
 * from the renderer's viewport, and the layer sets it. Dashed, so one program serves both kinds of
 * edge: under a solid edge each segment's distance is 0 at both ends, which stays in the first dash
 * all along (`mod(0, on + off) = 0`). Its dashes are the dashed edges', in step with them. Tested
 * against depth, so a bar in front hides it, but it writes none, so it never hides what lies at its
 * edge's own depth. Each segment has an alpha of its own (`instanceAlpha`): three's line has none,
 * and hiding and ghosting fade a casing with its edge.
 */
function casingMaterial(): LineMaterial {
  const m = new LineMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    fog: true,
    dashed: true,
    dashSize: DASH.on_px,
    gapSize: DASH.off_px,
    linewidth: 1 + 2 * CASING_PX,
  });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = patch(
      shader.vertexShader,
      "attribute vec3 instanceColorEnd;",
      "attribute vec3 instanceColorEnd;\nattribute float instanceAlpha;\nvarying float vCasingAlpha;",
    );
    shader.vertexShader = patch(
      shader.vertexShader,
      "void main() {",
      "void main() {\n\tvCasingAlpha = instanceAlpha;",
    );
    shader.fragmentShader = patch(
      `varying float vCasingAlpha;\n${shader.fragmentShader}`,
      "gl_FragColor = vec4( diffuseColor.rgb, alpha );",
      "gl_FragColor = vec4( diffuseColor.rgb, alpha * vCasingAlpha );",
    );
  };
  m.customProgramCacheKey = () => "connector casing";
  return m;
}

/**
 * The casing's segments: the solid edges' points and then the dashed ones', each segment's
 * distances along its dash (0 under a solid edge), and its colour and alpha, four floats, which
 * `paint` writes.
 */
function casingGeometry(
  solid: { points: readonly number[] },
  dashed: { points: readonly number[]; along: readonly number[] },
): { geometry: LineSegmentsGeometry; colours: InstancedInterleavedBuffer } {
  const g = new LineSegmentsGeometry();
  g.setPositions(new Float32Array([...solid.points, ...dashed.points]));
  const segments = g.instanceCount;
  const along = new Float32Array(segments * 2);
  along.set(dashed.along, solid.points.length / 3);
  const distances = new InstancedInterleavedBuffer(along, 2, 1);
  g.setAttribute("instanceDistanceStart", new InterleavedBufferAttribute(distances, 1, 0));
  g.setAttribute("instanceDistanceEnd", new InterleavedBufferAttribute(distances, 1, 1));
  // One colour a segment: both its ends take it.
  const colours = new InstancedInterleavedBuffer(new Float32Array(segments * 4), 4, 1);
  g.setAttribute("instanceColorStart", new InterleavedBufferAttribute(colours, 3, 0));
  g.setAttribute("instanceColorEnd", new InterleavedBufferAttribute(colours, 3, 0));
  g.setAttribute("instanceAlpha", new InterleavedBufferAttribute(colours, 1, 3));
  return { geometry: g, colours };
}

/** A point's or a vertex's triples, as a buffer attribute. */
const floats = (a: Float32Array | readonly number[], size: number) =>
  new Float32BufferAttribute(a as Float32Array, size);

/**
 * How far along its dash each end of each edge is, in the order the edges come: on from the last
 * one that ended where this one starts, and from 0 where none did. A rounded tip is made of
 * chords shorter than a dash, and its two sides' come in turn, so beginning each again, or only
 * looking at the edge before, would draw an assumed place's curves solid. Never on from one
 * record to the next, so it never grows past what a float holds well.
 */
function alongEdges(pairs: Float32Array): Float32Array {
  const out = new Float32Array(pairs.length / 3);
  const reached = new Map<string, number>();
  for (let v = 0; v < out.length; v += 2) {
    const a = pairs.subarray(v * 3, v * 3 + 3);
    const b = pairs.subarray(v * 3 + 3, v * 3 + 6);
    out[v] = reached.get(a.join()) ?? 0;
    const length = Math.hypot(...b.map((x, k) => x - (a[k] as number)));
    out[v + 1] = (out[v] as number) + length;
    reached.set(b.join(), out[v + 1] as number);
  }
  return out;
}

export class ConnectorLayer {
  /** The bodies and their edges. Not in the model's group, whose box the view is fitted to. */
  readonly group = new Group();
  /** A hidden object for each program the layer may draw with, for the startup compile. */
  readonly primers = new Group();
  /** The dashed edges of a selected connection's connectors, over every body. */
  readonly xray: LineSegments;

  private theme: ViewTheme;
  private readonly pixelRatio: () => number;
  private readonly hatchPx = { value: 1 };

  // For the layer's life: nothing a revision, a theme or a state does makes or drops one.
  private readonly opaque: MeshLambertMaterial;
  private readonly translucent: MeshLambertMaterial;
  private readonly solidEdge: LineBasicMaterial;
  private readonly dashedEdge: LineDashedMaterial;
  private readonly dashedXray: LineDashedMaterial;
  private readonly casingLine: LineMaterial;

  private records: Drawn[] = [];
  private bodies: Body[] = [];
  private readonly bodyOf = new Map<Object3D, Body>();
  private solid: Edges | undefined;
  private dashed: Edges | undefined;
  private casing: Casing | undefined;
  private hidden: ReadonlySet<string> = new Set();
  private triangles = 0;

  /** What is drawn now and what it replaced, let go once the replacement has been drawn. */
  private owned: Disposable[] = [];
  private ownedDrawn = false;
  private xrayDrawn = false;
  private retired: Disposable[] = [];

  constructor(theme: ViewTheme, pixelRatio: () => number) {
    this.theme = theme;
    this.pixelRatio = pixelRatio;
    this.group.name = "connectors";
    this.primers.name = "connector primers";
    this.opaque = surface(this.hatchPx);
    this.translucent = surface(this.hatchPx, TRANSLUCENT);
    this.solidEdge = new LineBasicMaterial({ vertexColors: true, transparent: true });
    const dash = { dashSize: DASH.on_px, gapSize: DASH.off_px };
    this.dashedEdge = new LineDashedMaterial({ ...dash, vertexColors: true, transparent: true });
    this.dashedXray = new LineDashedMaterial({
      ...dash,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      fog: false,
    });
    this.casingLine = casingMaterial();
    this.setCasingWidth();
    this.xray = this.unpicked(new LineSegments(xrayGeometry([], []), this.dashedXray));
    this.xray.name = "selection x-ray (dashed)";
    this.xray.renderOrder = XRAY_ORDER;
    this.xray.visible = false;
    this.prime();
    this.setTheme(theme);
  }

  /** Takes a theme's colours. What is drawn takes them at the next `set` and `paint`. */
  setTheme(t: ViewTheme): void {
    this.theme = t;
    this.translucent.opacity = t.translucent;
    this.dashedXray.color.setHex(t.selection);
    this.dashedXray.opacity = t.edge.xray;
    for (const r of this.records) r.painted = undefined;
  }

  /**
   * Draws these connectors in place of the last ones, what was hidden still hidden. Their world
   * matrices are worked out as for any new object: by a frame, or by whoever casts a ray at them
   * before one (the scene, through `staleMatrices`).
   */
  set(m: ConnectorInput): void {
    this.clear();
    const made = new Map<string, Made>();
    const all = drawnConnectors(m.connectors, m.display.connectors);
    type Member = (typeof all)[number] & { made: Made };
    const groups = new Map<string, Member[]>();
    for (const { record, drawing } of all) {
      const shape = JSON.stringify([record.item, record.neck_mm ?? null]);
      let mesh = made.get(shape);
      if (!mesh) {
        mesh = make(drawing, record.neck_mm);
        made.set(shape, mesh);
      }
      const key = `${shape} ${fillOf(record, drawing)} ${record.context ? "context" : ""}`;
      const group = groups.get(key) ?? [];
      group.push({ record, drawing, made: mesh });
      groups.set(key, group);
    }

    const edges = { solid: new EdgeRun(), dashed: new EdgeRun() };
    const drawn = new Map<PosedConnector, Drawn>();
    for (const members of groups.values()) {
      const first = members[0] as Member;
      const fill = fillOf(first.record, first.drawing);
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", floats(first.made.mesh.positions, 3));
      geometry.setAttribute("normal", floats(first.made.mesh.normals, 3));
      if (first.made.mesh.indices) {
        geometry.setIndex(new Uint32BufferAttribute(first.made.mesh.indices, 1));
      }
      const ink = new InstancedBufferAttribute(new Float32Array(members.length * 4), 4);
      geometry.setAttribute("hatchInk", ink);
      // A faint body is a translucent one that draws less of its opacity: each instance's share.
      const share = new Float32Array(members.length).fill(fill === "faint" ? ASSUMED_FILL : 1);
      geometry.setAttribute("bodyFill", new InstancedBufferAttribute(share, 1));
      const material = fill === "opaque" ? this.opaque : this.translucent;
      const mesh = new InstancedMesh(geometry, material, members.length);
      mesh.name = `connectors ${first.record.item}`;
      const body: Body = { mesh, ink, placed: new Float32Array(0), records: [] };
      members.forEach(({ record, drawing, made: shape }, i) => {
        const matrix = poseMatrix(record);
        mesh.setMatrixAt(i, new Matrix4().fromArray(matrix));
        const line = record.status === "assumed" ? "dashed" : "solid";
        const tone = record.context ? this.theme.body.context : this.theme.body.connector;
        mesh.setColorAt(i, new Color(tone));
        const own = edges[line].add(shape.edges, shape.along, matrix);
        const ring = edges.dashed.add(shape.open, shape.openAlong, matrix);
        const open = ring.count > 0;
        const entry: Drawn = {
          id: record.id,
          connection: record.connection,
          item: record.item,
          status: record.status,
          origin: record.pose.origin,
          fill,
          line,
          hatched:
            drawing.estimated.length > 0 ||
            drawing.fidelity === "estimated" ||
            (drawing.fidelity === "partial" && !open),
          open,
          tone,
          paintItem: record.context ? "" : record.item,
          corners: connectorCorners(record, drawing),
          body,
          instance: i,
          solid: line === "solid" ? own : { start: 0, count: 0 },
          // An assumed record's edges and its ring were added one after the other.
          dashed: line === "dashed" ? { ...own, count: own.count + ring.count } : ring,
        };
        body.records.push(entry);
        drawn.set(record, entry);
      });
      body.placed = (mesh.instanceMatrix.array as Float32Array).slice();
      mesh.computeBoundingSphere();
      this.group.add(mesh);
      this.owned.push(geometry, mesh);
      this.bodies.push(body);
      this.bodyOf.set(mesh, body);
      const g = first.made.mesh;
      this.triangles += ((g.indices?.length ?? g.positions.length / 3) / 3) * members.length;
    }
    // In the records' own order, whatever the grouping.
    for (const { record } of all) this.records.push(drawn.get(record) as Drawn);
    if (this.records.length > 0) {
      this.casing = this.casingOf(edges.solid, edges.dashed);
      this.solid = this.edges("connector edges", this.solidEdge, edges.solid, false);
      this.dashed = this.edges("connector edges (dashed)", this.dashedEdge, edges.dashed, true);
    }
    this.hatchPx.value = this.pixelRatio();
    this.setCasingWidth();
    this.applyHidden();
  }

  /** A frame has drawn what is set now: what it replaced can go. */
  drawn(): void {
    this.ownedDrawn = true;
    this.xrayDrawn = true;
    for (const o of this.retired) o.dispose();
    this.retired = [];
  }

  /** Shows or hides every connector, keeping what each connection says of its own. */
  setShown(on: boolean): void {
    this.group.visible = on;
    if (!on) this.xray.visible = false;
  }

  /** Hides the connectors of these connections, and shows the rest. */
  setHidden(ids: ReadonlySet<string>): void {
    this.hidden = ids;
    this.applyHidden();
  }

  /** Paints every connector whose colours or edges its state has changed. */
  paint(p: ConnectorPaint): void {
    const inks = new Map<string, Hex>();
    const touched = new Set<Body>();
    let solid = false;
    let dashed = false;
    for (const r of this.records) {
      const { connection: c } = r;
      const painted = p.shade(c, p.own(r.tone, r.paintItem));
      const selected = p.selected(c);
      const ghosted = p.ghosted(c) && !selected;
      const key = `${painted}/${selected}/${ghosted}/${this.hidden.has(c)}`;
      if (r.painted === key) continue;
      r.painted = key;
      const own = r.line === "dashed" ? this.theme.edge.assumed : this.theme.edge.connector;
      const clear = this.opacityOf(r.fill);
      const inkKey = `${painted}/${selected}/${own}/${clear}`;
      let ink = inks.get(inkKey);
      if (ink === undefined) {
        const order = selected ? [this.theme.edge.selected, own] : [own];
        ink = connectorInk(this.theme, order, painted, clear);
        inks.set(inkKey, ink);
      }
      const strength = ghosted ? GHOST_EDGES.outline : 1;
      const rgb = new Color(ink);
      r.body.mesh.setColorAt(r.instance, new Color(painted));
      r.body.ink.setXYZW(r.instance, rgb.r, rgb.g, rgb.b, r.hatched ? strength : 0);
      touched.add(r.body);
      const alpha = this.hidden.has(c) ? 0 : strength * CONNECTOR_EDGE_ALPHA;
      solid = write(this.solid, r.solid, rgb, alpha) || solid;
      dashed = write(this.dashed, r.dashed, rgb, alpha) || dashed;
      // A placed pin's open ring is dashed in its own edges' ink, so its casing is theirs too.
      const casing = new Color(casingInk(this.theme, ink, own));
      writeCasing(this.casing, r.solid, 0, casing, alpha);
      writeCasing(this.casing, r.dashed, this.casing?.dashedFrom ?? 0, casing, alpha);
    }
    for (const b of touched) {
      b.ink.needsUpdate = true;
      if (b.mesh.instanceColor) b.mesh.instanceColor.needsUpdate = true;
    }
    if (solid && this.solid) this.solid.colours.needsUpdate = true;
    if (dashed && this.dashed) this.dashed.colours.needsUpdate = true;
    if ((solid || dashed) && this.casing) this.casing.colours.needsUpdate = true;
  }

  /** What a ray may hit: the bodies, while connectors are shown. */
  pickable(): Object3D[] {
    return this.group.visible ? this.bodies.map((b) => b.mesh) : [];
  }

  /**
   * What a raycast's hit is: the connection, which is what is picked, and the record, which only
   * the hover's words read. Nothing for what isn't a connector, or isn't shown.
   */
  at(
    object: Object3D,
    instance: number | undefined,
  ): { id: string; connector: string } | undefined {
    if (instance === undefined || !this.group.visible) return undefined;
    const r = this.bodyOf.get(object)?.records[instance];
    if (!r || this.hidden.has(r.connection)) return undefined;
    return { id: r.connection, connector: r.id };
  }

  /** The solid edges of these connections' connectors, for the selection's x-ray. */
  solidXray(connections: ReadonlySet<string>): number[] {
    const out: number[] = [];
    for (const r of this.xrayed(connections)) copy(this.solid, r.solid, "position", 3, out);
    return out;
  }

  /** Draws the dashed edges of these connections' connectors over every body. */
  setXray(connections: ReadonlySet<string>): void {
    const points: number[] = [];
    const along: number[] = [];
    for (const r of this.xrayed(connections)) {
      copy(this.dashed, r.dashed, "position", 3, points);
      copy(this.dashed, r.dashed, "lineDistance", 1, along);
    }
    const was = this.xray.geometry;
    if (this.xrayDrawn) this.retired.push(was);
    else was.dispose();
    this.xrayDrawn = false;
    this.xray.geometry = xrayGeometry(points, along);
    this.xray.visible = points.length > 0;
  }

  /** The section plane clips connectors as it clips the model, or no longer does. */
  setClipping(planes: Plane[] | null): void {
    for (const m of this.materials()) m.clippingPlanes = planes;
  }

  /**
   * The dashes' scale (`dashScale`) at the view's pixels a millimetre. A uniform: nothing is
   * compiled.
   */
  setDashScale(pxPerMm: number): void {
    const scale = dashScale(pxPerMm);
    this.dashedEdge.scale = scale;
    this.dashedXray.scale = scale;
    this.casingLine.dashScale = scale;
  }

  /** The box of what is shown of these connections' connectors, or of every one's. */
  box(connections?: ReadonlySet<string>): Box3 {
    const box = new Box3();
    if (!this.group.visible) return box;
    for (const r of this.records) {
      if (this.hidden.has(r.connection) || connections?.has(r.connection) === false) continue;
      for (const c of r.corners) box.expandByPoint(new Vector3(...c));
    }
    return box;
  }

  /** A drawn connector's corners in the world, by its record's id; none when it isn't shown. */
  cornersOf(id: string): readonly V3[] | undefined {
    if (!this.group.visible) return undefined;
    const r = this.records.find((x) => x.id === id);
    return r && !this.hidden.has(r.connection) ? r.corners : undefined;
  }

  /** Each connector drawn, in its records' order. */
  list(): DrawnConnector[] {
    return this.records.map((r) => ({
      id: r.id,
      connection: r.connection,
      item: r.item,
      status: r.status,
      origin: r.origin,
      fill: r.fill,
      line: r.line,
      hatched: r.hatched,
      open: r.open,
      shown: this.group.visible && !this.hidden.has(r.connection),
    }));
  }

  counts(): { placed: number; assumed: number; context: number; triangles: number } {
    const count = (f: (r: Drawn) => boolean) => this.records.filter(f).length;
    return {
      placed: count((r) => r.status === "placed"),
      assumed: count((r) => r.status === "assumed"),
      context: count((r) => r.tone === this.theme.body.context),
      triangles: this.triangles,
    };
  }

  dispose(): void {
    this.clear();
    for (const o of this.retired) o.dispose();
    this.retired = [];
    for (const o of this.primers.children) (o as LineSegments).geometry.dispose();
    for (const o of this.primers.children) if (o instanceof InstancedMesh) o.dispose();
    this.xray.geometry.dispose();
    for (const m of this.materials()) m.dispose();
  }

  private materials() {
    return [
      this.opaque,
      this.translucent,
      this.solidEdge,
      this.dashedEdge,
      this.dashedXray,
      this.casingLine,
    ];
  }

  /** The opacity a body of this fill is drawn at, as `connectorInk` takes it. */
  private opacityOf(fill: Fill): boolean | number {
    if (fill === "opaque") return false;
    return fill === "faint" ? ASSUMED_FILL * this.theme.translucent : true;
  }

  /**
   * The casing's width, CSS pixels: the edge's one device pixel and `CASING_PX` on each side. A
   * uniform: nothing is compiled.
   */
  private setCasingWidth(): void {
    this.casingLine.linewidth = 1 / this.pixelRatio() + 2 * CASING_PX;
  }

  /** The casing of these edges: drawn after the bodies and before the edges, never picked. */
  private casingOf(solid: EdgeRun, dashed: EdgeRun): Casing {
    const { geometry, colours } = casingGeometry(solid, dashed);
    const lines = this.unpicked(new LineSegments2(geometry, this.casingLine));
    lines.name = "connector casing";
    lines.renderOrder = CASING_ORDER;
    this.group.add(lines);
    this.owned.push(geometry);
    return { lines, colours, dashedFrom: solid.points.length / 6 };
  }

  /** Takes away what is drawn. What a frame has drawn waits for the next; the rest goes now. */
  private clear(): void {
    for (const o of [...this.group.children]) this.group.remove(o);
    if (this.ownedDrawn) this.retired.push(...this.owned);
    else for (const o of this.owned) o.dispose();
    this.owned = [];
    this.ownedDrawn = false;
    this.records = [];
    this.bodies = [];
    this.bodyOf.clear();
    this.solid = undefined;
    this.dashed = undefined;
    this.casing = undefined;
    this.triangles = 0;
  }

  private edges(
    name: string,
    material: LineBasicMaterial | LineDashedMaterial,
    run: EdgeRun,
    dashes: boolean,
  ): Edges {
    const geometry = edgeGeometry(run.points, dashes ? run.along : undefined);
    const lines = this.unpicked(new LineSegments(geometry, material));
    lines.name = name;
    lines.renderOrder = EDGE_ORDER;
    this.group.add(lines);
    this.owned.push(geometry);
    return { lines, colours: geometry.getAttribute("color") as BufferAttribute };
  }

  /** Never hit by a ray, and drawn whatever its box says: the buffers behind it change. */
  private unpicked<T extends Object3D>(o: T): T {
    o.raycast = () => {};
    o.frustumCulled = false;
    return o;
  }

  /**
   * One hidden object for each of the programs above but the x-ray's, whose own object is there
   * from the start. Each has the flags and the attributes of what it stands for, so the viewer's
   * startup compile links every program before the first connector comes (E-UX-19). Their shapes
   * are a point: they never ask for a connector's mesh.
   */
  private prime(): void {
    for (const material of [this.opaque, this.translucent]) {
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", floats([0, 0, 0], 3));
      geometry.setAttribute("normal", floats([0, 0, 1], 3));
      geometry.setAttribute("hatchInk", new InstancedBufferAttribute(new Float32Array(4), 4));
      geometry.setAttribute("bodyFill", new InstancedBufferAttribute(new Float32Array([1]), 1));
      const mesh = this.unpicked(new InstancedMesh(geometry, material, 1));
      mesh.name = material === this.opaque ? "opaque primer" : "translucent primer";
      mesh.setColorAt(0, new Color());
      this.primers.add(mesh);
    }
    for (const material of [this.solidEdge, this.dashedEdge]) {
      const dashes = material === this.dashedEdge;
      const geometry = edgeGeometry([0, 0, 0], dashes ? [0] : undefined);
      const lines = this.unpicked(new LineSegments(geometry, material));
      lines.name = dashes ? "dashed edge primer" : "solid edge primer";
      this.primers.add(lines);
    }
    // One segment, as a point: the casing of both kinds of edge.
    const casing = casingGeometry({ points: [0, 0, 0, 0, 0, 0] }, { points: [], along: [] });
    const lines = this.unpicked(new LineSegments2(casing.geometry, this.casingLine));
    lines.name = "casing primer";
    this.primers.add(lines);
    for (const o of this.primers.children) o.visible = false;
  }

  /** Zeroes a hidden instance's matrix, so it draws nothing, and puts a shown one's back. */
  private applyHidden(): void {
    for (const b of this.bodies) {
      const a = b.mesh.instanceMatrix.array as Float32Array;
      b.records.forEach((r, i) => {
        if (this.hidden.has(r.connection)) a.fill(0, i * 16, i * 16 + 16);
        else a.set(b.placed.subarray(i * 16, i * 16 + 16), i * 16);
      });
      b.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** The records an x-ray of these connections draws: none that is hidden, or switched off. */
  private xrayed(connections: ReadonlySet<string>): Drawn[] {
    if (!this.group.visible) return [];
    return this.records.filter(
      (r) => connections.has(r.connection) && !this.hidden.has(r.connection),
    );
  }
}

/** Every record's edges of one kind, end to end, as they are added. */
class EdgeRun {
  readonly points: number[] = [];
  readonly along: number[] = [];

  /** Adds a shape's edges where a record's pose puts them; where they went. */
  add(pairs: Float32Array, along: Float32Array, matrix: Mat4): Range {
    const start = this.points.length / 3;
    for (let k = 0; k < pairs.length; k += 3) {
      const p: V3 = [pairs[k] as number, pairs[k + 1] as number, pairs[k + 2] as number];
      this.points.push(...applyMatrix(matrix, p));
    }
    for (const d of along) this.along.push(d);
    return { start, count: pairs.length / 3 };
  }
}

const poseMatrix = ({ pose }: PosedConnector): Mat4 =>
  frameMatrix(pose.x, pose.y, pose.z, pose.origin);

/** Assumed first: whatever else it is, a guess is faint (bc 15). */
function fillOf(record: PosedConnector, drawing: ConnectorDrawing): Fill {
  if (record.status === "assumed") return "faint";
  return drawing.fidelity === "box" || record.context ? "translucent" : "opaque";
}

function make(drawing: ConnectorDrawing, neck: number | undefined): Made {
  const { edges, open = new Float32Array(0) } = connectorEdges(drawing.shape, neck);
  return {
    mesh: connectorMesh(drawing.shape, neck),
    edges,
    open,
    along: alongEdges(edges),
    openAlong: alongEdges(open),
  };
}

/** Edges with a colour and an alpha at each vertex, and how far along its dash when dashed. */
function edgeGeometry(points: readonly number[], along?: readonly number[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute("position", floats(points, 3));
  g.setAttribute("color", floats(new Float32Array((points.length / 3) * 4), 4));
  if (along) g.setAttribute("lineDistance", floats(along, 1));
  return g;
}

function xrayGeometry(points: readonly number[], along: readonly number[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute("position", floats(points, 3));
  g.setAttribute("lineDistance", floats(along, 1));
  return g;
}

/** Writes a record's colour and alpha into an edge buffer; whether it has any edge there. */
function write(b: Edges | undefined, r: Range, c: Color, alpha: number): boolean {
  if (!b || r.count === 0) return false;
  for (let v = r.start; v < r.start + r.count; v++) b.colours.setXYZW(v, c.r, c.g, c.b, alpha);
  return true;
}

/**
 * Writes a record's casing colour and alpha under its run of one kind of edge, whose segments start
 * at `from` in the casing.
 */
function writeCasing(b: Casing | undefined, r: Range, from: number, c: Color, alpha: number): void {
  if (!b || r.count === 0) return;
  const a = b.colours.array as Float32Array;
  const first = from + r.start / 2;
  for (let s = first; s < first + r.count / 2; s++) a.set([c.r, c.g, c.b, alpha], s * 4);
}

/** Adds a record's run of an edge buffer's attribute to `out`. */
function copy(b: Edges | undefined, r: Range, name: string, size: number, out: number[]): void {
  const a = b?.lines.geometry.getAttribute(name).array;
  if (!a) return;
  for (let k = r.start * size; k < (r.start + r.count) * size; k++) out.push(a[k] as number);
}
