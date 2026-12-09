import CameraControls from "camera-controls";
import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  EdgesGeometry,
  Float32BufferAttribute,
  FrontSide,
  Group,
  InstancedMesh,
  type Intersection,
  LineBasicMaterial,
  LineLoop,
  LineSegments,
  type Material,
  Matrix4,
  Mesh,
  type MeshLambertMaterial,
  OrthographicCamera,
  PerspectiveCamera,
  Plane,
  Quaternion,
  Raycaster,
  Scene,
  Sphere,
  Spherical,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
} from "three";
import { TOL } from "#core/tolerances.ts";
import {
  angledGeometry,
  appendEdges,
  barCorners,
  jointCorners,
  sectionEdgeSets,
  sectionGeometry,
  squareEnds,
  squareMatrix,
} from "../mesh/bars.ts";
import { applyMatrix, type Mat4, type MeshData, mulMatrix } from "../mesh/data.ts";
import { HOLE_SEGMENTS, holeMarks, partMesh } from "../mesh/items.ts";
import type { BarJson, MeshInput, V3, ViewSection } from "../mesh/model.ts";
import { fastenerMatrix, holeMatrix, partShape } from "../mesh/place.ts";
import { rodMesh } from "../mesh/solids.ts";
import { finishTone, partTone } from "../mesh/style.ts";
import { ConnectorLayer, type DrawnConnector } from "./connectors.ts";
import { Ground } from "./ground.ts";
import { Labels, type PageBox, type ViewBox } from "./labels.ts";
import {
  bodyMaterial,
  edgeColour,
  fogColour,
  GHOST_EDGES,
  type Glyph,
  Glyphs,
  Look,
  MIX,
  mix,
  THREE_UP,
  TRANSLUCENT,
} from "./look.ts";
import { CORNER_PREFIX, MarkerLayer, type MarkerPoint } from "./markers.ts";

export { CORNER_PREFIX };

import {
  Gizmo,
  type GizmoDrag,
  type GizmoPart,
  type GizmoSpec,
  gizmoDrag,
  gizmoFootprint,
  gizmoPartAt,
  mmPerPx,
} from "./gizmo.ts";
import { Overlay, type OverlayState } from "./overlay.ts";
import { boxTakes, hitOn, type Pickable, reach, type ScreenRect } from "./pick.ts";
import type { P2, Ray } from "./snap.ts";
import { staleMatrices } from "./stale-matrices.ts";
import type { Hex, ViewTheme } from "./theme.ts";
import { type DocView, fromThree, isStandard, viewFrom } from "./views.ts";

// camera-controls needs three's classes installed once. Only the ones it uses, as its README's
// subset: handing it three's whole namespace keeps every export of three in the bundle, since a
// bundler cannot tell which ones the namespace's reader takes (measured: 176 kB more of three,
// 793 kB against 618 kB; docs/ux/integration-decisions.md).
CameraControls.install({
  THREE: { Vector2, Vector3, Vector4, Quaternion, Matrix4, Spherical, Box3, Sphere, Raycaster },
});

/** What the scene holds, for the test hook and the status line. */
export interface ViewerStats {
  /** Bar bodies drawn: instanced (square ends) plus their own meshes (an angled end). */
  bars: number;
  instancedBars: number;
  angledBars: number;
  /** Part bodies drawn, and among them the project's plates, bent angles and placeholders. */
  parts: number;
  plates: number;
  bentAngles: number;
  placeholders: number;
  /** Bodies drawn as context (X11), translucent in its tone: bars, parts and fasteners. */
  context: number;
  /** Holes marked on the plates and bent angles drawn. */
  holes: number;
  fasteners: number;
  /** Butt connectors drawn (bc), by how sure their places are, and their triangles. */
  connectors: { placed: number; assumed: number; context: number; triangles: number };
  /** Edge segments drawn on bars: outline and detail together. */
  edgeSegments: number;
  /** Of them, the outline's (ends and silhouettes) and the detail's (slot lips, chambers). */
  outlineSegments: number;
  detailSegments: number;
  /** Joint markers drawn, by state. */
  joints: { joined: number; open: number; failed: number };
  /** Problem badges drawn. */
  badges: number;
}

/** What the viewer has spent drawing: frames, and CPU time in render calls and hover picks. */
export interface RenderStats {
  frames: number;
  renderMs: number;
  hovers: number;
  hoverMs: number;
  /**
   * The frame that first drew the model given last, 0 until one has: the model's programs are
   * linked by then. (A revision is the app's as soon as `setModel` takes it, before it is drawn.)
   */
  modelFrame: number;
  /**
   * The frame that first drew the problem badges given last, 0 until one has (as `modelFrame` is
   * for the model): badges follow the problems by their own request, apart from the model.
   */
  badgeFrame: number;
}

export type SelectMode = "replace" | "toggle" | "add";

/** For each bar a crossing box took without holding it whole, its ends inside the box. */
export type CrossedEnds = ReadonlyMap<string, readonly ("a" | "b")[]>;

export type Projection = "perspective" | "orthographic";

/**
 * The section clipping plane (design §8): square to a world axis at `at_mm`. It hides the side
 * beyond it (coordinates above `at_mm`), or the side below with `flip`. It changes what is drawn
 * and what a pick or a snap can reach, nothing else: the document and its outputs are as they were.
 */
export interface SectionPlane {
  axis: "x" | "y" | "z";
  at_mm: number;
  flip: boolean;
}

const AXIS_INDEX = { x: 0, y: 1, z: 2 } as const;

/** The pointer as a tool reads it: where, and which modifier keys are held. */
export interface ToolPointer {
  clientX: number;
  clientY: number;
  shiftKey: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}

/**
 * A tool (design §8: draw, connect, place, pattern, measure) takes the viewport's pointer while
 * it is active: `move` on hover, `click` on a click that did not drag the camera. Dragging still
 * orbits, pans and zooms; box select belongs to the select tool, which is no tool.
 */
export interface ToolHandler {
  move?(e: ToolPointer): void;
  click?(e: ToolPointer): void;
  leave?(): void;
}

/**
 * A press the app takes as a drag (an end handle, the Move tool; docs/ux/drag-ends-decisions.md),
 * asked before the camera, the tools and Select see it. A taken press turns the camera off and
 * captures the pointer until the button comes up, and makes no click.
 */
export interface Grab {
  /** Whether a press here is the grab's: a handle under the pointer, or a gesture already on. */
  press(e: ToolPointer): boolean;
  /** The pointer moved: with the button held after a taken press (`held`), or with none. */
  move(e: ToolPointer, held: boolean): void;
  /** The button came up after a taken press. */
  release(e: ToolPointer): void;
  /**
   * The view lost a taken press without its release (a `pointercancel`): what the press began
   * ends with no step, as Esc ends a drag (`Gestures.cancel`).
   */
  cancel(): void;
  /**
   * While true (a gesture on, or a plane being picked for an end), nothing hovers in Select: what
   * a press would take is the grab's to say. Asked as the pointer moves with no button down, and
   * before a revision picks the hover again.
   */
  busy(): boolean;
}

/**
 * What is under the pointer (docs/ux/editing-audit.md §7.3): the entity, where its body was hit,
 * in world coordinates, the outward normal there, and on a bar the face (a side of its placed
 * box, or an end, `a` or `b`) and the station along it, both found from the derived model, as
 * snapping finds them.
 */
export interface Hit {
  id: string;
  /**
   * The connector's record, when a right-click hits one (its `id` is the connection). A
   * right-click picks as Select does, whatever the tool; only the app's menu is limited to
   * Select, with no drag on. Only for saying what was hit: nothing selects, hides or stores it.
   * A tool's pick never has one, because it goes through connectors (`reach`).
   */
  connector?: string;
  p: V3;
  normal: V3;
  face?: "+x" | "-x" | "+y" | "-y" | "a" | "b";
  station?: { bar: string; at_mm: number };
}

/** A corner as the view draws it (D-UX-10; src/ui/corners.ts derives the rest of it). */
export interface CornerMarker {
  key: string;
  at: V3;
  state: "joined" | "open" | "failed";
  /** The bar that runs through, when one does. */
  through?: string;
  /** The bars that meet here: while every one is hidden, the marker is not drawn (E-UX-9). */
  bars?: readonly string[];
}

/** A problem drawn on the entities it is about (S3.7). */
export interface ProblemBadge {
  ids: string[];
  severity: "block" | "error" | "warn";
}

/** The camera, in world coordinates (Z up, mm): where it is, what it looks at, its screen axes. */
export interface CameraState {
  position: V3;
  target: V3;
  /** Screen right and screen up, as world directions. */
  right: V3;
  up: V3;
  /**
   * Whether the camera is on its way somewhere: from the moment a move starts (a standard view,
   * a fit, a Show; set when the call is made, before any frame) until it comes to rest. A script
   * waits for false, not for the camera to look still between two frames.
   */
  moving: boolean;
}

/**
 * The viewer's API. The methods after `stats` are the UX redesign's (docs/ux/plan.md §5.3).
 */
export interface Viewer {
  canvas: HTMLCanvasElement;
  setModel(m: MeshInput): void;
  setSelection(ids: ReadonlySet<string>): void;
  /** Entities a tool has picked (a connection's bars), drawn in the tool's colour. */
  setHighlight(ids: ReadonlySet<string>): void;
  /**
   * Called with the entities a click or a box picked, and how they combine with the selection.
   * A crossing box also gives, for each bar it took without holding it whole, the ends of it that
   * lie inside the box (`crossed`, the bars Move stretches: docs/ux/polish-editing-decisions.md).
   * A click on a connector selects its connection and gives its record, `connector` (bc).
   */
  onSelect(
    cb: (ids: string[], mode: SelectMode, crossed?: CrossedEnds, connector?: string) => void,
  ): void;
  setTool(tool: ToolHandler | undefined): void;
  /** What the active tool draws over the model. */
  setOverlay(state: OverlayState): void;
  /** The press the app takes as a drag, before the camera; undefined: none. */
  setGrab(g: Grab | undefined): void;
  /**
   * The gizmo (src/viewer/gizmo.ts): axes at a point, or grips (a selected bar's end handles),
   * drawn over every body, built once; undefined takes it away. One at a time. Axes taken away
   * during a drag of them (undefined, or grips) abort the drag: its users hear `cancel`.
   */
  setGizmo(spec: GizmoSpec | undefined): void;
  /** The gizmo shown now. */
  gizmo(): GizmoSpec | undefined;
  /**
   * Where on the page a press is the shown gizmo's (`gizmoFootprint`), CSS pixels; empty with
   * none. The labels over the view keep clear of it, so a press on a part reaches it (E2).
   */
  gizmoFootprint(): readonly PageBox[];
  /**
   * Where something the pointer can be over is on the view, as the camera shows it now: the box
   * round a bar's corners, a part's box or a connection's connectors, or with `connector` that
   * drawn connector alone. Fractions of the view (`ViewBox`), so that saying it lays nothing of
   * the page out. Undefined for anything else, or when none of it is in front of the camera.
   */
  onView(id: string, connector?: string): ViewBox | undefined;
  /**
   * Where on the view, as `onView` says it, each of some members (bars, parts, or connectors by
   * their records' ids) is near a drawn connector's joint: the part of its box within reach of
   * any place the connector could take there. That is the joint, the butting end's face and the
   * through bar's section (`jointCorners`), with the connector's own box, widened all round by
   * that box's diagonal. The hover label keeps clear of those that its words name (the designer's
   * re-check). One not near it, not drawn, or not in front of the camera is left out.
   */
  onViewNear(ids: readonly string[], connector: string): ViewBox[];
  /**
   * Calls back while an axes gizmo's part is dragged: at the press (`start`), as the pointer
   * moves, and as it comes up (`end`), with how far along the part and, on a ring, how far
   * round. A press on a part is the gizmo's, before a grab, a tool or the camera. Returns the
   * undo. (Handles are dragged through `setGrab`.)
   */
  onGizmoDrag(cb: (e: GizmoDrag) => void): () => void;
  /** The pointer's ray in world coordinates (Z up, mm), for analytic snapping (§8). */
  ray(clientX: number, clientY: number): Ray;
  /** A world point's position on the page, in CSS pixels; undefined behind the camera. */
  project(p: V3): P2 | undefined;
  /**
   * The entity under the pointer, where its body was hit, in world coordinates, and on a bar the
   * face and station there (`Hit`). What `skip` holds (hidden entities, by id) is passed over:
   * the ray goes on to what is behind it. This is the tools' pick: it goes through connectors,
   * shown or not (bc).
   */
  pickAt(clientX: number, clientY: number, skip?: ReadonlySet<string>): Hit | undefined;
  /**
   * Calls back on a right-click that did not move (4 px or less, as a click), with what is under
   * the pointer (a joint marker as `corner:<key>`, else a body or a connector) and where; a
   * right-drag still pans. A connector's `Hit` has its connection as `id` and its record as
   * `connector` (bc). Returns the undo.
   */
  onContextMenu(cb: (hit: Hit | undefined, client: readonly [number, number]) => void): () => void;
  /**
   * The bodies hidden from the view (E-UX-9), by id (a bar, a part, a pattern copy, a connection's
   * fasteners): not drawn, not picked, left out of a box select, the x-ray, the badges, and the
   * joint markers whose bars are all hidden. A connection's connectors are hidden with it (bc): not
   * drawn, not picked and left out of the x-ray. The camera fits `shownBox`. No material changes.
   */
  setHidden(ids: ReadonlySet<string>): void;
  /**
   * Looks from a standard view (iso, top, front, right or side, left, back, bottom), fitted to
   * `shownBox`, or from one of the document's named views (§4.2). False for an unknown name.
   */
  setView(name: string, views?: Readonly<Record<string, DocView>>, animate?: boolean): boolean;
  setProjection(p: Projection): void;
  projection(): Projection;
  /** How the camera takes a wheel: Mouse (it zooms) or Trackpad (it pans); a pinch zooms in both. */
  setNavigation(n: Navigation): void;
  fitView(): void;
  /**
   * Fits the camera to the given entities. With none, or when their box is empty, it fits the same
   * box as a standard view (`shownBox`).
   */
  fitSelection(ids: ReadonlySet<string>): void;
  /** Renders now, whatever changed: a snapshot reads the canvas right after. */
  renderNow(): void;
  /** Sets the section clipping plane, or takes it away. */
  setSection(s: SectionPlane | undefined): void;
  section(): SectionPlane | undefined;
  /** Whether the section plane hides a world point. */
  clipped(p: V3): boolean;
  /** The model's extent along a world axis (mm): the section plane's range. */
  extent(axis: SectionPlane["axis"]): [number, number];
  stats(): ViewerStats;
  /** Tints the bodies the pointer, a row or a chip is over (C's pale amber; D-UX-23). */
  setHover(ids: ReadonlySet<string>): void;
  /**
   * Called with what is under the pointer in Select (an entity, or `corner:<key>` on a joint
   * marker), or undefined off everything; on a connector, its connection and, for the words
   * alone, its record (bc). At most once a frame, and only when either changes. A revision picks
   * once more where the pointer rests, when no button is down, the grab isn't busy and the camera
   * is still; until then, nothing hovers.
   */
  onHover(cb: (id?: string, connector?: string) => void): void;
  /** Forgets what Select's pointer is on, and says so: the next move of it hovers afresh. */
  clearHover(): void;
  /** The axes gizmo's part under the pointer, which a press takes before anything else. */
  gizmoPartAt(clientX: number, clientY: number): GizmoPart | undefined;
  /**
   * Shows or hides the butts' connectors (bc): what is drawn, picked in Select and counted in a
   * selection's box. What is hidden of them stays hidden.
   */
  setConnectorsShown(on: boolean): void;
  /** Each butt connector the view has, as it draws it, for tests and scripts. */
  connectors(): DrawnConnector[];
  /** Ghosts every body but `keep`, sinking it toward the fog; undefined ends it. */
  setGhost(keep: ReadonlySet<string> | undefined): void;
  /** Pulses the bodies three times over a second, to draw the eye to them. */
  pulse(ids: ReadonlySet<string>): void;
  /** Fits the camera to a box in world coordinates (Z up, mm), keeping its direction. */
  fitBox(box: [V3, V3]): void;
  /** Draws a marker at each corner, by its state. */
  setCorners(c: readonly CornerMarker[]): void;
  /**
   * Whether a joined corner's marker is drawn always, or only while it is hovered or selected
   * (the default: open and failed corners always are; review m8).
   */
  setJoinedShown(all: boolean): void;
  /** Draws each problem on its entities, by group: a tinted outline and a glyph. */
  setProblemBadges(b: readonly ProblemBadge[]): void;
  /** Colours bodies by their finish (today's look) or by their item, from the swatches. */
  setColourBy(mode: "finish" | "item", swatches?: ReadonlyMap<string, number>): void;
  /** Draws with another theme's colours. */
  setTheme(t: ViewTheme): void;
  /** Calls back after each frame drawn, for DOM overlays that follow the scene; returns the undo. */
  onRender(cb: () => void): () => void;
  /** A tool's label at a world point (S5's joint preview); undefined `at` takes it away. */
  setLabel(key: string, at: V3 | undefined, text?: string): void;
  /**
   * The size box (E2.5): a box's edges in world coordinates (Z up, mm), over every body, with
   * the words for its width, depth and height by its edges along X, Y and Z (labels `size-w`,
   * `size-d`, `size-h`); undefined takes it away.
   */
  setDimensions(
    d: { box: readonly [V3, V3]; words: readonly [string, string, string] } | undefined,
  ): void;
  /** The camera in world coordinates: for the orientation gizmo, and for tests. */
  camera(): CameraState;
  /** What drawing has cost so far (frames, CPU ms): S3.13's measure. */
  renderStats(): RenderStats;
  dispose(): void;
}

/**
 * How the camera takes a wheel (E-UX-17): `mouse`, the wheel zooms; `trackpad`, a two-finger
 * scroll pans. A pinch zooms in both.
 */
export type Navigation = "mouse" | "trackpad";

/** A Mac, whose wheel steps camera-controls scales as it does here (its own test, read). */
const MAC = /Mac/.test(globalThis.navigator?.platform ?? "");

/** What a standard view fits when the model is empty: a metre cube on the ground (three's frame). */
const EMPTY_BOX = new Box3(new Vector3(0, 0, -1000), new Vector3(1000, 1000, 0));

/** Below this angle between faces a part's edge is smooth and not drawn (degrees), as a bar's. */
const PART_EDGE_DEG = 30;

/** The detail edges fade in as a 40 mm face grows from 24 to 64 px on screen (C §5.2). */
const RAMP = { face_mm: 40, from_px: 24, to_px: 64 } as const;

/** A pulse: three beats over a second (B §5.3). */
const PULSE = { ms: 1000, beats: 3 } as const;

/** More changed bars than this, and a paint uploads a whole edge buffer, not their ranges. */
const MAX_RANGES = 64;

/** Joint markers and problem badges, CSS pixels. */
const JOINT_PX = 13;
const BADGE_PX = 16;
/** The joint glyphs drawn only while emphasised, by default (review m8). */
const JOINED_QUIET: ReadonlySet<Glyph> = new Set<Glyph>(["joined"]);

/** A mesh from src/mesh as a geometry three can draw. */
function geometryOf(d: MeshData): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(d.positions, 3));
  g.setAttribute("normal", new Float32BufferAttribute(d.normals, 3));
  if (d.indices) g.setIndex(new BufferAttribute(d.indices, 1));
  return g;
}

/**
 * A geometry with no points yet, for a lasting object filled later. It has its position
 * attribute from the start: three keys a program by whether there is one, so the program the
 * viewer links before its first frame is the one the object draws with.
 */
function emptyGeometry(): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute([], 3));
  return g;
}

/** An instanced mesh's matrices as placed, kept to put a hidden instance back, none hidden. */
function placedOf(mesh: InstancedMesh): { placed: Float32Array; off: boolean[] } {
  return {
    placed: (mesh.instanceMatrix.array as Float32Array).slice(),
    off: Array.from({ length: mesh.count }, () => false),
  };
}

/** Where an entity's edges sit in a merged edge buffer: first vertex and count. */
interface Range {
  start: number;
  count: number;
}

/** A merged edge buffer: positions, colours with alpha, and each bar's range. */
interface EdgeBuffer {
  lines: LineSegments;
  colours: Float32Array;
  ranges: Map<string, Range>;
}

/**
 * The 3D viewport (design §8). The world is right-handed with Z up (§2); three.js is Y up, so the
 * conversion happens here and nowhere else: everything of ours lives under `world`, rotated −90°
 * about X. It renders on demand: after a camera move, a model, a state or a resize; every frame
 * while a pulse runs. It draws with the colours of `theme` (src/viewer/theme.ts) and the look of
 * C's rendering spec (src/viewer/look.ts).
 */
export function createViewer(container: HTMLElement, initialTheme: ViewTheme): Viewer {
  let theme = initialTheme;
  const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  // The section plane clips the model's materials only, not the grid or the tools' overlay.
  renderer.localClippingEnabled = true;
  container.appendChild(renderer.domElement);
  const dpr = () => renderer.getPixelRatio();

  const scene = new Scene();
  const look = new Look(scene, theme);
  const world = new Group();
  world.name = "world (Z up)";
  world.rotation.x = -Math.PI / 2;
  scene.add(world);

  const ground = new Ground(theme);
  world.add(ground.group);

  const content = new Group();
  content.name = "model";
  world.add(content);
  // Beside the model's group, not in it: the model's box, which the ground, the camera and the
  // section plane's range follow, never counts a connector (bc).
  const connectors = new ConnectorLayer(theme, dpr);
  world.add(connectors.group, connectors.primers, connectors.xray);
  const glyphs = new Glyphs(theme.overlay.ring);
  const overlay = new Overlay(theme, glyphs, dpr);
  world.add(overlay.group);
  const gizmo = new Gizmo(theme, glyphs, dpr);
  world.add(gizmo.group);
  const joints = new MarkerLayer("joints", glyphs, JOINT_PX, dpr, 900);
  // Joined corners are drawn while hovered or selected, until the view asks for every one (m8).
  joints.setQuiet(JOINED_QUIET);
  const badges = new MarkerLayer("badges", glyphs, BADGE_PX, dpr, 910);
  world.add(joints.group, badges.group);
  world.updateMatrixWorld(true);

  const persp = new PerspectiveCamera(45, 1, 5, 200_000);
  persp.position.set(2000, 1500, 2000);
  // Frustum in CSS pixels at zoom 1, set on resize; a negative near keeps the whole model in
  // front of an orthographic camera wherever it orbits.
  const ortho = new OrthographicCamera(-1, 1, 1, -1, -200_000, 200_000);
  let camera: PerspectiveCamera | OrthographicCamera = persp;
  const controls = new CameraControls(camera, renderer.domElement);
  controls.setTarget(0, 0, 0, false);
  /**
   * Whether the camera has stopped changing. camera-controls' `active` turns false only when an
   * eased move comes to rest: after a move made at once (a fit when the first model comes, a
   * change of projection) it stays true, though nothing moves (**read**: its `update` checks for
   * rest only between two frames that both changed). Its `sleep` event, the first frame that
   * changes nothing, says so; `transitionstart`, sent when an eased move is asked for, and
   * `wake`, the first frame that changes, end it.
   */
  let asleep = true;
  controls.addEventListener("transitionstart", () => {
    asleep = false;
  });
  controls.addEventListener("wake", () => {
    asleep = false;
  });
  controls.addEventListener("sleep", () => {
    asleep = true;
  });

  let dirty = true;
  const invalidate = () => {
    dirty = true;
  };

  // ---------------------------------------------------------------------------------------------
  // The model

  /** Unit extrusions and their edges, kept across revisions while a section stays the same. */
  const unitCache = new Map<
    string,
    {
      key: string;
      section: ViewSection;
      geometry: BufferGeometry;
      outline: Float32Array;
      detail: Float32Array;
    }
  >();
  const unitOf = (id: string, s: ViewSection) => {
    const key = JSON.stringify(s);
    const hit = unitCache.get(id);
    if (hit?.key === key) return hit;
    hit?.geometry.dispose();
    const geometry = sectionGeometry(s);
    const { outline, detail } = sectionEdgeSets(s);
    const entry = { key, section: s, geometry, outline, detail };
    unitCache.set(id, entry);
    return entry;
  };

  let model: MeshInput | undefined;
  /**
   * Per drawable: which entity it is, its item, its own colour and how it recolours. A `fixed`
   * group keeps its colours when selected (holes stay dark on a selected plate) but still picks
   * its entity.
   */
  interface Instanced {
    mesh: InstancedMesh;
    ids: string[];
    items: string[];
    tones: Hex[];
    fixed?: boolean;
    shown: Hex[];
    /**
     * Each instance's matrix as placed, 16 floats each: a hidden instance's matrix is zeroed (it
     * draws nothing), and this puts it back (E-UX-9: hiding changes no material).
     */
    placed: Float32Array;
    /** Which instances are hidden now. */
    off: boolean[];
  }
  interface Single {
    mesh: Mesh;
    id: string;
    item: string;
    tone: Hex;
    /** The cut faces' material, on a bar with an angled end. */
    cap?: MeshLambertMaterial;
    edges?: LineSegments;
    shown?: Hex;
    shownEdge?: string;
  }
  let instanced: Instanced[] = [];
  let single: Single[] = [];
  /**
   * What the model in the scene owns on the GPU, and whether a frame has drawn it yet. A
   * revision's build does not dispose the generation it replaces: that generation's materials
   * hold their shader programs, and three.js deletes a program when the last material using it
   * goes. The new generation's materials, alike, find their programs in the cache on its first
   * frame; only then is the old one disposed (`retired`). Disposing first made every revision
   * compile its programs again (six on the cart): on SwiftShader that blocks the revision's frame
   * for up to a second, waiting on the links.
   */
  let owned: { dispose(): void }[] = [];
  let ownedDrawn = false;
  let retired: { dispose(): void }[] = [];
  const release = (list: readonly { dispose(): void }[]) => {
    for (const o of list) o.dispose();
  };
  let outline: EdgeBuffer | undefined;
  let detail: EdgeBuffer | undefined;
  /** Each bar's own colour, as painted last (its edges follow its lightness). */
  const barTone = new Map<string, Hex>();
  const edgeState = new Map<string, string>();
  const capMaterial = bodyMaterial();
  const sideMaterial = bodyMaterial();
  // Context (X11): the square bars' and the fasteners' translucent pair, made once and kept, as
  // the opaque pair is, so a revision links no program for them.
  const contextCapMaterial = bodyMaterial(TRANSLUCENT);
  const contextSideMaterial = bodyMaterial(TRANSLUCENT);
  const detailMaterial = new LineBasicMaterial({ vertexColors: true, transparent: true });
  const outlineMaterial = new LineBasicMaterial({ vertexColors: true, transparent: true });
  const xrayMaterial = new LineBasicMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });
  const xray = new LineSegments(emptyGeometry(), xrayMaterial);
  xray.name = "selection x-ray";
  xray.renderOrder = 800;
  xray.raycast = () => {};
  xray.frustumCulled = false;
  world.add(xray);
  /**
   * The size box (E2.5): the edges of a box in world coordinates, over every body, with its three
   * sizes as labels. Built here with its material, so the viewer links its program before the
   * first frame and showing it links nothing (E-UX-19).
   */
  const dimensionMaterial = new LineBasicMaterial({
    transparent: true,
    opacity: 0.9,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });
  const dimensions = new LineSegments(emptyGeometry(), dimensionMaterial);
  dimensions.name = "size box";
  dimensions.renderOrder = 805;
  dimensions.raycast = () => {};
  dimensions.frustumCulled = false;
  dimensions.visible = false;
  world.add(dimensions);

  let counts: ViewerStats = {
    bars: 0,
    instancedBars: 0,
    angledBars: 0,
    parts: 0,
    plates: 0,
    bentAngles: 0,
    placeholders: 0,
    context: 0,
    holes: 0,
    fasteners: 0,
    connectors: connectors.counts(),
    edgeSegments: 0,
    outlineSegments: 0,
    detailSegments: 0,
    joints: { joined: 0, open: 0, failed: 0 },
    badges: 0,
  };
  let selection: ReadonlySet<string> = new Set();
  /** The bodies hidden (E-UX-9), by id: not drawn, not picked, their markers not drawn. */
  let hiddenIds: ReadonlySet<string> = new Set();
  let highlight: ReadonlySet<string> = new Set();
  let hovered: ReadonlySet<string> = new Set();
  let ghost: ReadonlySet<string> | undefined;
  let pulsing: { ids: ReadonlySet<string>; start: number } | undefined;
  let colourBy: { mode: "finish" | "item"; swatches: ReadonlyMap<string, number> } = {
    mode: "finish",
    swatches: new Map(),
  };
  let badgeOf = new Map<string, ProblemBadge["severity"]>();
  let corners: readonly CornerMarker[] = [];
  let badgeList: readonly ProblemBadge[] = [];
  let fitted = false;
  /** The model's bounding sphere's radius (mm), cached per revision for the fog. */
  let radius = 1000;
  const stats: RenderStats = {
    frames: 0,
    renderMs: 0,
    hovers: 0,
    hoverMs: 0,
    modelFrame: 0,
    badgeFrame: 0,
  };
  /** Whether a frame has drawn the badges given last. */
  let badgesDrawn = true;

  const applyThemeMaterials = () => {
    capMaterial.color.setRGB(...theme.cut);
    contextCapMaterial.color.setRGB(...theme.cut);
    for (const m of [contextCapMaterial, contextSideMaterial]) m.opacity = theme.translucent;
    xrayMaterial.color.setHex(theme.selection);
    xrayMaterial.opacity = theme.edge.xray;
    dimensionMaterial.color.setHex(theme.tool);
  };
  applyThemeMaterials();

  // ---------------------------------------------------------------------------------------------
  // The section plane (§8): local clipping on the model's materials, and an outline where it
  // crosses the model's box. The plane is one object every clipped material shares, moved in
  // place, so moving it recompiles nothing.

  let section: SectionPlane | undefined;
  const clipPlane = new Plane();
  const clipPlanes = [clipPlane];
  const sectionMaterial = new LineBasicMaterial({
    color: theme.tool,
    transparent: true,
    opacity: 0.8,
    fog: false,
  });
  const sectionLine = new LineLoop(emptyGeometry(), sectionMaterial);
  sectionLine.name = "section outline";
  sectionLine.raycast = () => {};
  sectionLine.visible = false;
  world.add(sectionLine);

  /** The model's box in the world frame (Z up, mm); the empty project's metre cube. */
  function worldBox(): Box3 {
    const toWorld = world.matrixWorld.clone().invert();
    const box = new Box3();
    const b = modelBox();
    for (const x of [b.min.x, b.max.x])
      for (const y of [b.min.y, b.max.y])
        for (const z of [b.min.z, b.max.z])
          box.expandByPoint(new Vector3(x, y, z).applyMatrix4(toWorld));
    return box;
  }

  /** Every material of the model clips, and the markers and the x-ray with it, or none does. */
  function clipMaterials(): void {
    const planes = section ? clipPlanes : null;
    content.traverse((o) => {
      const m = (o as { material?: Material | Material[] }).material;
      for (const x of Array.isArray(m) ? m : m ? [m] : []) x.clippingPlanes = planes;
    });
    for (const m of [
      capMaterial,
      sideMaterial,
      contextCapMaterial,
      contextSideMaterial,
      outlineMaterial,
      detailMaterial,
      xrayMaterial,
    ]) {
      m.clippingPlanes = planes;
    }
    connectors.setClipping(planes);
    joints.setClipping(planes);
    badges.setClipping(planes);
  }

  /** Moves the plane and its outline to the section, in three's frame. */
  function placeSection(): void {
    if (!section) {
      sectionLine.visible = false;
      return;
    }
    const i = AXIS_INDEX[section.axis];
    const n = new Vector3(0, 0, 0).setComponent(i, section.flip ? 1 : -1);
    // Kept where n·p + c ≥ 0: below at_mm, or above it when flipped.
    const c = section.flip ? -section.at_mm : section.at_mm;
    clipPlane.set(n, c).applyMatrix4(world.matrixWorld);
    // The outline: the plane's rectangle across the model's box, a little larger.
    const b = worldBox();
    const pad = Math.max(b.getSize(new Vector3()).length() * 0.02, 10);
    const [u, v] = [0, 1, 2].filter((k) => k !== i) as [number, number];
    const pts: number[] = [];
    for (const [su, sv] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ] as const) {
      const p = new Vector3();
      p.setComponent(i, section.at_mm);
      p.setComponent(u, su === 0 ? b.min.getComponent(u) - pad : b.max.getComponent(u) + pad);
      p.setComponent(v, sv === 0 ? b.min.getComponent(v) - pad : b.max.getComponent(v) + pad);
      pts.push(p.x, p.y, p.z);
    }
    sectionLine.geometry.setAttribute("position", new Float32BufferAttribute(pts, 3));
    sectionLine.geometry.computeBoundingSphere();
    sectionLine.visible = true;
  }

  /** Whether the section hides a point given in three's frame. */
  const hiddenThree = (p: Vector3) => section !== undefined && clipPlane.distanceToPoint(p) < 0;
  const hiddenWorld = (p: V3) => hiddenThree(new Vector3(...p).applyMatrix4(world.matrixWorld));

  function clear(): void {
    for (const c of [...content.children]) content.remove(c);
    // A drawn generation waits for the next frame (it holds the programs); one never drawn holds
    // none, so it goes now, and at most one generation waits.
    if (ownedDrawn) {
      release(retired);
      retired = owned;
    } else release(owned);
    owned = [];
    ownedDrawn = false;
    stats.modelFrame = 0;
    instanced = [];
    single = [];
    outline = undefined;
    detail = undefined;
    barTone.clear();
    edgeState.clear();
  }

  /** One merged edge buffer of every bar's edges of one kind, with each bar's range. */
  function edgeBuffer(
    m: MeshInput,
    drawable: readonly [string, BarJson, string][],
    which: "outline" | "detail",
    material: LineBasicMaterial,
  ): EdgeBuffer {
    let floats = 0;
    for (const [, , sid] of drawable) {
      floats += unitOf(sid, m.display.sections[sid] as ViewSection)[which].length;
    }
    const positions = new Float32Array(floats);
    const ranges = new Map<string, Range>();
    let at = 0;
    for (const [id, bar, sid] of drawable) {
      const view = m.display.bars[id] as NonNullable<MeshInput["display"]["bars"][string]>;
      const start = at / 3;
      at = appendEdges(
        unitOf(sid, m.display.sections[sid] as ViewSection)[which],
        bar,
        view,
        positions,
        at,
      );
      ranges.set(id, { start, count: at / 3 - start });
    }
    const colours = new Float32Array((positions.length / 3) * 4);
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(positions, 3));
    g.setAttribute("color", new Float32BufferAttribute(colours, 4));
    const lines = new LineSegments(g, material);
    lines.name = which;
    lines.raycast = () => {};
    content.add(lines);
    owned.push(g);
    return {
      lines,
      colours: (g.getAttribute("color") as BufferAttribute).array as Float32Array,
      ranges,
    };
  }

  /**
   * The world matrices of the model's bodies and of the connectors, which a build leaves out of
   * date until a pick or a frame (src/viewer/stale-matrices.ts): `build` marks them, `pickFor`
   * brings them up to date before its ray, and a frame clears the mark.
   */
  const matrices = staleMatrices([content, connectors.group]);

  function build(m: MeshInput): void {
    clear();
    const groups = new Map<string, { sid: string; context: boolean; bars: [string, BarJson][] }>();
    let angled = 0;
    let instancedCount = 0;
    let context = 0;
    const drawable: [string, BarJson, string][] = [];
    for (const [id, bar] of Object.entries(m.bars)) {
      const view = m.display.bars[id];
      const section = view ? m.display.sections[view.section] : undefined;
      if (!view || !section) continue;
      drawable.push([id, bar, view.section]);
      unitOf(view.section, section);
      if (bar.context) context++;
      if (!squareEnds(bar)) continue;
      // Context bars (X11) group apart: they draw with the translucent pair.
      const key = `${view.section}${bar.context ? " context" : ""}`;
      const g = groups.get(key) ?? { sid: view.section, context: !!bar.context, bars: [] };
      g.bars.push([id, bar]);
      groups.set(key, g);
    }
    /** A bar's own colour: its finish's tone, or context's, which colouring by item keeps. */
    const toneOfBar = (bar: BarJson): Hex =>
      bar.context ? theme.body.context : theme.body[finishTone(bar)];

    // Square bars: one InstancedMesh per section (§8), each instance in its own colour; the
    // ends (the extrusion's first group) a shade brighter than the sides. Context bars, one
    // per section too, translucent.
    for (const g of groups.values()) {
      const unit = unitOf(g.sid, m.display.sections[g.sid] as ViewSection);
      const materials = g.context
        ? [contextCapMaterial, contextSideMaterial]
        : [capMaterial, sideMaterial];
      const mesh = new InstancedMesh(unit.geometry, materials, g.bars.length);
      mesh.name = `bars ${g.sid}${g.context ? " (context)" : ""}`;
      const ids: string[] = [];
      const items: string[] = [];
      const tones: Hex[] = [];
      g.bars.forEach(([id, bar], i) => {
        mesh.setMatrixAt(
          i,
          squareMatrix(
            bar,
            m.display.bars[id] as NonNullable<MeshInput["display"]["bars"][string]>,
          ),
        );
        mesh.setColorAt(i, new Color(toneOfBar(bar)));
        ids.push(id);
        items.push(bar.context ? "" : bar.item);
        tones.push(toneOfBar(bar));
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      content.add(mesh);
      owned.push({ dispose: () => mesh.dispose() });
      instanced.push({ mesh, ids, items, tones, shown: tones.map(() => -1), ...placedOf(mesh) });
      instancedCount += g.bars.length;
    }

    // Angled bars: their own geometry, exact on their end planes, with the same two groups.
    for (const [id, bar, sid] of drawable) {
      if (squareEnds(bar)) continue;
      const view = m.display.bars[id] as NonNullable<MeshInput["display"]["bars"][string]>;
      const unit = unitOf(sid, m.display.sections[sid] as ViewSection);
      const geometry = angledGeometry(unit.geometry, bar, view);
      const tone = toneOfBar(bar);
      const look = bar.context ? { ...TRANSLUCENT, opacity: theme.translucent } : {};
      const cap = bodyMaterial(look);
      const side = bodyMaterial(look);
      const mesh = new Mesh(geometry, [cap, side]);
      mesh.name = id;
      content.add(mesh);
      owned.push(geometry, cap, side);
      single.push({ mesh, id, item: bar.context ? "" : bar.item, tone, cap });
      angled++;
    }

    // Edges: two merged buffers for every bar, the outline and the detail (C §5.2).
    outline = edgeBuffer(m, drawable, "outline", outlineMaterial);
    detail = edgeBuffer(m, drawable, "detail", detailMaterial);

    // Parts, each in its own frame (§3.2): the project's plates and bent angles from their shapes,
    // with their holes marked (§4.8); any other part as a box from its item's bounding box,
    // translucent and outlined when a placeholder; with no box, a translucent marker; context
    // (X11) translucent and outlined in its own tone, whatever it is. Shapes and places from
    // src/mesh, as the GLB writer's (§9).
    let parts = 0;
    let plates = 0;
    let bentAngles = 0;
    let placeholders = 0;
    let holes = 0;
    /** Each hole's rod, placed in the world: the part's frame times the rod's in it. */
    const marks: { id: string; matrix: Mat4 }[] = [];
    for (const [id, p] of Object.entries(m.parts)) {
      const placed = partShape(p, m.display.parts[id]);
      if (!placed) continue;
      const { shape, translucent } = placed;
      const geometry = geometryOf(partMesh(placed));
      const tone = theme.body[partTone(placed)];
      const material = bodyMaterial({
        color: tone,
        ...(translucent ? { ...TRANSLUCENT, opacity: theme.translucent } : { side: FrontSide }),
      });
      const frame = placed.matrix;
      const mesh = new Mesh(geometry, material);
      mesh.name = id;
      // Its frame, set by hand. For an object that doesn't update its own matrix, three.js works
      // out the world matrix again only when `matrixWorldNeedsUpdate` says so, or when an update
      // above it is forced (`Object3D.updateWorldMatrix`). The flag says so: whatever asks this
      // body alone for its world matrix before a frame, as a box does, finds it where it is, not
      // at the scene's origin.
      mesh.matrixAutoUpdate = false;
      mesh.matrix.fromArray(frame);
      mesh.matrixWorldNeedsUpdate = true;
      content.add(mesh);
      owned.push(geometry, material);
      // Colouring by item keeps context's tone: it is no item of the build.
      const entry: Single = { mesh, id, item: placed.context ? "" : p.item, tone };
      single.push(entry);
      parts++;

      // A shape's sharp edges, and a placeholder's or a context part's box outlined (§4.8, X11);
      // a context part's outline is the bodies' edge colour, not the placeholder's.
      if (shape || placed.placeholder || placed.context) {
        const edges = new EdgesGeometry(geometry, PART_EDGE_DEG);
        const lineMaterial = new LineBasicMaterial({ transparent: true });
        const lines = new LineSegments(edges, lineMaterial);
        lines.name = `${id} edges`;
        lines.matrixAutoUpdate = false;
        lines.matrix.fromArray(frame);
        lines.matrixWorldNeedsUpdate = true;
        lines.raycast = () => {};
        lines.userData.placeholder = !shape && !placed.context;
        content.add(lines);
        owned.push(edges, lineMaterial);
        entry.edges = lines;
      }
      if (placed.placeholder) placeholders++;
      if (placed.context) context++;
      if (shape) {
        if (shape.kind === "plate") plates++;
        else bentAngles++;
        holes += shape.holes.length;
        for (const mark of holeMarks(shape)) {
          marks.push({ id, matrix: mulMatrix(frame, holeMatrix(mark)) });
        }
      }
    }

    // Hole markers: one InstancedMesh, dark whatever the selection; a pick selects the part.
    if (marks.length > 0) {
      const geometry = geometryOf(rodMesh(HOLE_SEGMENTS));
      const material = bodyMaterial();
      const mesh = new InstancedMesh(geometry, material, marks.length);
      mesh.name = "holes";
      const ids: string[] = [];
      marks.forEach(({ id, matrix }, i) => {
        mesh.setMatrixAt(i, new Matrix4().fromArray(matrix));
        mesh.setColorAt(i, new Color(theme.body.hole));
        ids.push(id);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      content.add(mesh);
      owned.push(geometry, material, { dispose: () => mesh.dispose() });
      instanced.push({
        mesh,
        ids,
        items: ids.map(() => ""),
        tones: ids.map(() => theme.body.hole),
        fixed: true,
        shown: ids.map(() => -1),
        ...placedOf(mesh),
      });
    }

    // Fasteners of face connections: rods from the head along the axis; a pick selects the
    // connection. A context connection's (X11) apart, translucent in context's tone.
    const fs = m.display.fasteners;
    for (const ctx of [false, true]) {
      const rods = fs.filter((f) => !!f.context === ctx);
      if (rods.length === 0) continue;
      const geometry = geometryOf(rodMesh());
      const material = ctx ? contextSideMaterial : bodyMaterial();
      // Each in the colour of what it is made of (its item's surface), or context's tone.
      const tones = rods.map((f) => (ctx ? theme.body.context : theme.body.metal[f.surface]));
      const mesh = new InstancedMesh(geometry, material, rods.length);
      mesh.name = ctx ? "fasteners (context)" : "fasteners";
      const ids: string[] = [];
      rods.forEach((f, i) => {
        mesh.setMatrixAt(i, new Matrix4().fromArray(fastenerMatrix(f)));
        mesh.setColorAt(i, new Color(tones[i]));
        ids.push(f.connection);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      content.add(mesh);
      // The context pair is the scene's, kept across revisions: only the rest goes with it.
      owned.push(geometry, ...(ctx ? [] : [material]), { dispose: () => mesh.dispose() });
      instanced.push({
        mesh,
        ids,
        items: rods.map((f) => (ctx ? "" : f.item)),
        tones,
        shown: ids.map(() => -1),
        ...placedOf(mesh),
      });
      if (ctx) context += rods.length;
    }

    // The butts' connectors (bc), in their own group; they keep their own buffers and materials.
    connectors.set(m);
    // Every body and connector is new: their world matrices wait for the first pick or frame.
    matrices.built();

    clipMaterials();
    const segs = (b: EdgeBuffer | undefined) =>
      b ? (b.lines.geometry.getAttribute("position") as BufferAttribute).count / 2 : 0;
    counts = {
      ...counts,
      bars: instancedCount + angled,
      instancedBars: instancedCount,
      angledBars: angled,
      parts,
      plates,
      bentAngles,
      placeholders,
      context,
      holes,
      fasteners: fs.length,
      connectors: connectors.counts(),
      outlineSegments: segs(outline),
      detailSegments: segs(detail),
      edgeSegments: segs(outline) + segs(detail),
    };

    // What depends on the model's size: the fog's depth, the ground, the markers' lift.
    const sphere = modelBox().getBoundingSphere(new Sphere());
    radius = Math.max(sphere.radius, 200);
    const wb = worldBox();
    ground.fit({ x0: wb.min.x, y0: wb.min.y, x1: wb.max.x, y1: wb.max.y });
    let lift = 40;
    for (const s of Object.values(m.display.sections)) {
      const [[x0, y0], [x1, y1]] = s.bbox;
      lift = Math.max(lift, Math.hypot(x1 - x0, y1 - y0) + 10);
    }
    joints.setLift(lift);
    badges.setLift(lift);
  }

  // ---------------------------------------------------------------------------------------------
  // Painting: every body's colour and every bar's edges, from the states (C §5.3)

  /** A body's own colour: its finish's or part's tone, or its item's swatch. */
  const toneOf = (tone: Hex, item: string): Hex =>
    colourBy.mode === "item" && item !== ""
      ? (colourBy.swatches.get(item) ?? theme.body.neutral)
      : tone;

  /** How far into a pulse the time is, 0 (rest) to 1 (peak). */
  const pulseAt = (now: number): number => {
    if (!pulsing) return 0;
    const t = (now - pulsing.start) / PULSE.ms;
    if (t >= 1) return 0;
    return 0.5 - 0.5 * Math.cos(2 * Math.PI * PULSE.beats * t);
  };

  /** A body's colour now, from its own and the states. */
  function shade(id: string, own: Hex, fixed: boolean, beat: number): Hex {
    if (fixed) return ghost && !ghost.has(id) ? mix(own, fogColour(theme), MIX.ghost) : own;
    if (highlight.has(id)) return theme.tool;
    let c = own;
    if (selection.has(id)) c = mix(own, theme.selection, MIX.selected);
    else if (hovered.has(id)) c = mix(own, theme.hover, MIX.hover);
    else if (ghost && !ghost.has(id)) c = mix(own, fogColour(theme), MIX.ghost);
    if (beat > 0 && pulsing?.ids.has(id)) c = mix(c, theme.hover, 0.65 * beat);
    return c;
  }

  /** An entity's edges now: colour and alpha for its outline, alpha for its detail. */
  function edgeLook(id: string, body: Hex): { colour: Hex; outline: number; detail: number } {
    // A hidden bar's edges stay in the merged buffers, drawn with no alpha: nothing is rebuilt.
    if (hiddenIds.has(id)) return { colour: body, outline: 0, detail: 0 };
    const ghosted = ghost !== undefined && !ghost.has(id) && !selection.has(id);
    // Only what blocks or errs outlines its bar, in red; a warning keeps its triangle badge and
    // leaves the amber band to the selection, which its outline was read as (review m1).
    const badge = badgeOf.get(id);
    const red = badge !== undefined && badge !== "warn";
    const colour = selection.has(id)
      ? theme.edge.selected
      : red
        ? theme.status.blocked
        : edgeColour(theme, body);
    return {
      colour,
      outline: ghosted ? GHOST_EDGES.outline : red ? 1 : theme.edge.outline,
      detail: ghosted ? GHOST_EDGES.detail / theme.edge.detail : 1,
    };
  }

  function writeRange(b: EdgeBuffer, id: string, colour: Hex, alpha: number): Range | undefined {
    const r = b.ranges.get(id);
    if (!r || r.count === 0) return undefined;
    const c = new Color(colour);
    for (let v = r.start; v < r.start + r.count; v++) {
      b.colours[v * 4] = c.r;
      b.colours[v * 4 + 1] = c.g;
      b.colours[v * 4 + 2] = c.b;
      b.colours[v * 4 + 3] = alpha;
    }
    return r;
  }

  /** Uploads what changed: a few bars' ranges alone, or the whole buffer when many changed. */
  function upload(b: EdgeBuffer, ranges: readonly Range[]): void {
    if (ranges.length === 0) return;
    const attr = b.lines.geometry.getAttribute("color") as BufferAttribute;
    attr.clearUpdateRanges();
    if (ranges.length <= MAX_RANGES)
      for (const r of ranges) attr.addUpdateRange(r.start * 4, r.count * 4);
    attr.needsUpdate = true;
  }

  function paint(now = performance.now()): void {
    const beat = pulseAt(now);
    for (const g of instanced) {
      let changed = false;
      g.ids.forEach((id, i) => {
        const own = g.fixed ? (g.tones[i] as Hex) : toneOf(g.tones[i] as Hex, g.items[i] as string);
        const c = shade(id, own, g.fixed === true, beat);
        if (g.shown[i] === c) return;
        g.shown[i] = c;
        g.mesh.setColorAt(i, new Color(c));
        changed = true;
        if (!g.fixed && model?.bars[id]) barTone.set(id, own);
      });
      if (changed && g.mesh.instanceColor) g.mesh.instanceColor.needsUpdate = true;
    }
    for (const s of single) {
      const own = toneOf(s.tone, s.item);
      const c = shade(s.id, own, false, beat);
      if (model?.bars[s.id]) barTone.set(s.id, own);
      if (s.shown !== c) {
        s.shown = c;
        const mats = Array.isArray(s.mesh.material) ? s.mesh.material : [s.mesh.material];
        const side = mats[mats.length - 1] as MeshLambertMaterial;
        side.color.setHex(c);
        if (s.cap) s.cap.color.setHex(c).multiply(new Color().setRGB(...theme.cut));
      }
      if (s.edges) {
        const e = edgeLook(s.id, own);
        const key = `${e.colour}/${e.outline}`;
        if (s.shownEdge !== key) {
          s.shownEdge = key;
          const mat = s.edges.material as LineBasicMaterial;
          mat.color.setHex(s.edges.userData.placeholder ? theme.edge.placeholder : e.colour);
          mat.opacity = s.edges.userData.placeholder && !selection.has(s.id) ? 1 : e.outline;
        }
      }
    }
    if (outline && detail) {
      const changed: { outline: Range[]; detail: Range[] } = { outline: [], detail: [] };
      for (const [id, own] of barTone) {
        const e = edgeLook(id, own);
        const key = `${e.colour}/${e.outline}/${e.detail}`;
        if (edgeState.get(id) === key) continue;
        edgeState.set(id, key);
        const o = writeRange(outline, id, e.colour, e.outline);
        const d = writeRange(detail, id, e.colour, e.detail);
        if (o) changed.outline.push(o);
        if (d) changed.detail.push(d);
      }
      upload(outline, changed.outline);
      upload(detail, changed.detail);
    }
    connectors.paint({
      own: toneOf,
      shade: (id, own) => shade(id, own, false, beat),
      selected: (id) => selection.has(id),
      ghosted: (id) => ghost !== undefined && !ghost.has(id),
    });
    invalidate();
  }

  /**
   * Hides and shows bodies by what draws them, never by their materials (E-UX-9, E-UX-19): an
   * instance's matrix is zeroed, so it draws nothing, and put back from where it was placed; a
   * body of its own and its edges are made invisible; a bar's edges in the merged buffers take no
   * alpha (`edgeLook`). The x-ray, the joint markers and the badges leave out what is hidden.
   */
  function applyHidden(): void {
    for (const g of instanced) {
      const a = g.mesh.instanceMatrix.array as Float32Array;
      let changed = false;
      g.ids.forEach((id, i) => {
        const off = hiddenIds.has(id);
        if (g.off[i] === off) return;
        g.off[i] = off;
        if (off) a.fill(0, i * 16, i * 16 + 16);
        else a.set(g.placed.subarray(i * 16, i * 16 + 16), i * 16);
        changed = true;
      });
      if (changed) g.mesh.instanceMatrix.needsUpdate = true;
    }
    for (const s of single) {
      const on = !hiddenIds.has(s.id);
      s.mesh.visible = on;
      if (s.edges) s.edges.visible = on;
    }
    connectors.setHidden(hiddenIds);
    paint();
    buildXray();
    drawCorners();
    drawBadges();
  }

  /** The selection's outline again, on top of everything, faint: where it continues, hidden. */
  function buildXray(): void {
    const pts: number[] = [];
    if (outline) {
      const pos = (outline.lines.geometry.getAttribute("position") as BufferAttribute)
        .array as Float32Array;
      for (const id of selection) {
        if (hiddenIds.has(id)) continue;
        const r = outline.ranges.get(id);
        if (r)
          for (let k = r.start * 3; k < (r.start + r.count) * 3; k++) pts.push(pos[k] as number);
      }
    }
    for (const s of single) {
      if (!selection.has(s.id) || !s.edges || hiddenIds.has(s.id)) continue;
      const pos = (s.edges.geometry.getAttribute("position") as BufferAttribute)
        .array as ArrayLike<number>;
      const frame = s.mesh.matrix.elements;
      for (let k = 0; k < pos.length; k += 3) {
        pts.push(
          ...applyMatrix(frame, [pos[k] as number, pos[k + 1] as number, pos[k + 2] as number]),
        );
      }
    }
    // A selected connection's connectors: solid edges here, dashed ones in their own x-ray.
    for (const x of connectors.solidXray(selection)) pts.push(x);
    connectors.setXray(selection);
    xray.geometry.dispose();
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(pts, 3));
    xray.geometry = g;
    xray.visible = pts.length > 0;
  }

  /** The model's box in three's frame, or the empty project's metre cube. */
  function modelBox(): Box3 {
    const box = new Box3();
    for (const c of content.children) if (!(c instanceof LineSegments)) box.expandByObject(c);
    return box.isEmpty() ? EMPTY_BOX.clone() : box;
  }

  /**
   * The box of what is drawn now, in three's frame, which the camera fits: the model's, less what
   * is hidden (an isolated corner is framed alone). With no bar or part shown, the connectors
   * that are (an isolated connection); the model's when nothing is shown.
   */
  function shownBox(): Box3 {
    if (hiddenIds.size === 0 || !model) return modelBox();
    const ids = new Set(
      [...Object.keys(model.bars), ...Object.keys(model.parts)].filter((id) => !hiddenIds.has(id)),
    );
    const box = boxOf(ids);
    if (!box.isEmpty()) return box;
    const shown = connectors.box().applyMatrix4(world.matrixWorld);
    return shown.isEmpty() ? modelBox() : shown;
  }

  /**
   * The joint of each of a connection's pins that is shown (the designer review's finding 4): the
   * butting end's face and the through bar's section there (`jointCorners`). A pin is a posed
   * connector with no side, and stands inside those bars. The through bar is the one the joint
   * marker at that end names.
   */
  function pinJoints(id: string): V3[] {
    if (!model) return [];
    const out: V3[] = [];
    for (const r of model.connectors) {
      if (r.connection !== id || r.status === "unplaced" || r.side !== undefined) continue;
      if (!connectors.cornersOf(r.id)) continue;
      out.push(...jointOf(r.end));
    }
    return out;
  }

  /**
   * A butting end's joint (`jointCorners`): its face, and the section there of the through bar
   * that the joint marker at that end names.
   */
  function jointOf(end: string): V3[] {
    if (!model) return [];
    const bar = end.slice(0, end.lastIndexOf("."));
    const ends = model.bars[bar];
    const point = ends && (end.endsWith(".a") ? ends.a : ends.b);
    const marker =
      point &&
      corners.find(
        (c) =>
          c.through !== undefined &&
          c.bars?.includes(bar) &&
          Math.hypot(c.at[0] - point[0], c.at[1] - point[1], c.at[2] - point[2]) <= TOL.len,
      );
    return jointCorners(model, end, marker ? marker.through : undefined);
  }

  /**
   * The box of some entities in three's frame: bars by their corners, parts by their meshes, and
   * a connection by its connectors, where they are shown, with a shown pin's joint (`pinJoints`).
   */
  function boxOf(ids: ReadonlySet<string>): Box3 {
    const box = new Box3();
    if (!model) return box;
    const toThree = world.matrixWorld;
    for (const id of ids) {
      const bar = model.bars[id];
      const view = model.display.bars[id];
      const section = view ? model.display.sections[view.section] : undefined;
      if (bar && view && section) {
        for (const c of barCorners(bar, section, view))
          box.expandByPoint(new Vector3(...c).applyMatrix4(toThree));
      }
      for (const s of single) if (s.id === id && model.parts[id]) box.expandByObject(s.mesh);
      for (const p of pinJoints(id)) box.expandByPoint(new Vector3(...p).applyMatrix4(toThree));
    }
    return box.union(connectors.box(ids).applyMatrix4(toThree));
  }

  /**
   * Fits a box (three's frame) looking from `from` (toward the camera; the current direction when
   * not given): every corner inside the view with a margin. camera-controls' own fitToBox turns
   * the view to the nearest axis, so an iso view would not stay iso.
   */
  function fitThreeBox(box: Box3, animate: boolean, from?: Vector3): void {
    const target = controls.getTarget(new Vector3());
    const dir = (from ?? controls.getPosition(new Vector3()).sub(target)).clone().normalize();
    const f = dir.clone().negate();
    const up = new Vector3(0, 1, 0);
    // Straight down (or up), screen up is world +Y (three's −Z): right is +X.
    let right = f.clone().cross(up);
    right = right.lengthSq() < 1e-12 ? new Vector3(1, 0, 0) : right.normalize();
    const u = right.clone().cross(f).normalize();
    const c = box.getCenter(new Vector3());
    const pts: Vector3[] = [];
    for (const x of [box.min.x, box.max.x])
      for (const y of [box.min.y, box.max.y])
        for (const z of [box.min.z, box.max.z]) pts.push(new Vector3(x, y, z).sub(c));
    const w = Math.max(container.clientWidth, 1);
    const h = Math.max(container.clientHeight, 1);
    const margin = 1.12;
    const r = Math.max(box.getSize(new Vector3()).length() / 2, 50);
    if (camera === ortho) {
      let ex = 1;
      let ey = 1;
      for (const q of pts) {
        ex = Math.max(ex, Math.abs(q.dot(right)));
        ey = Math.max(ey, Math.abs(q.dot(u)));
      }
      const zoom = Math.min(w / (2 * ex * margin), h / (2 * ey * margin));
      const pos = c.clone().addScaledVector(dir, r * 4 + 1000);
      void controls.setLookAt(pos.x, pos.y, pos.z, c.x, c.y, c.z, animate);
      void controls.zoomTo(zoom, animate);
    } else {
      const tanV = Math.tan(((persp.fov / 2) * Math.PI) / 180);
      const tanH = tanV * (w / h);
      // A corner at depth z beyond the centre is in view when |x| ≤ (d + z)·tan: d is the most
      // any corner asks for.
      let d = 0;
      for (const q of pts) {
        const z = q.dot(f);
        d = Math.max(
          d,
          (Math.abs(q.dot(right)) * margin) / tanH - z,
          (Math.abs(q.dot(u)) * margin) / tanV - z,
        );
      }
      d = Math.max(d, r * 0.5);
      const pos = c.clone().addScaledVector(dir, d);
      void controls.setLookAt(pos.x, pos.y, pos.z, c.x, c.y, c.z, animate);
    }
    invalidate();
  }

  /** The iso view, fitted to the model (§8: the first model a tab draws is shown whole). */
  function fitView(): void {
    setView("iso", undefined, false);
  }

  function setView(
    name: string,
    views: Readonly<Record<string, DocView>> = {},
    animate = false,
  ): boolean {
    const named = Object.hasOwn(views, name) ? views[name] : undefined;
    if (named) {
      const p = new Vector3(...named.pos).applyMatrix4(world.matrixWorld);
      const t = new Vector3(...named.target).applyMatrix4(world.matrixWorld);
      void controls.setLookAt(p.x, p.y, p.z, t.x, t.y, t.z, animate);
      invalidate();
      return true;
    }
    if (!isStandard(name)) return false;
    const from = viewFrom(name);
    // World Z up to three's Y up, as the world root turns it.
    const dir = new Vector3(from[0], from[2], -from[1]).normalize();
    // Exactly down or up: lean a hair toward world −Y, so the screen's up is world +Y.
    if (Math.abs(dir.y) > 1 - 1e-9) dir.set(0, Math.sign(dir.y), 1e-6).normalize();
    fitThreeBox(shownBox(), animate, dir);
    return true;
  }

  function setProjection(p: Projection): void {
    if ((p === "orthographic") === (camera === ortho)) return;
    const target = controls.getTarget(new Vector3());
    const pos = controls.getPosition(new Vector3());
    const dist = pos.distanceTo(target);
    const h = Math.max(container.clientHeight, 1);
    const tanHalf = Math.tan(((persp.fov / 2) * Math.PI) / 180);
    if (p === "orthographic") {
      // The same apparent size at the target: zoom is pixels per millimetre there.
      ortho.zoom = h / (2 * dist * tanHalf);
      ortho.updateProjectionMatrix();
      camera = ortho;
      controls.camera = ortho;
      applyNavigation();
      void controls.setLookAt(pos.x, pos.y, pos.z, target.x, target.y, target.z, false);
    } else {
      const d = h / (2 * ortho.zoom * tanHalf);
      const at = pos.clone().sub(target).normalize().multiplyScalar(d).add(target);
      camera = persp;
      controls.camera = persp;
      applyNavigation();
      void controls.setLookAt(at.x, at.y, at.z, target.x, target.y, target.z, false);
    }
    invalidate();
  }

  // ---------------------------------------------------------------------------------------------
  // Navigation (E-UX-17): Mouse or Trackpad

  let navigation: Navigation = "mouse";

  /**
   * What the wheel does: with a mouse, what the view calls zoom, a dolly in perspective (the field
   * of view stays as fits and the gizmo's size read it) and the zoom in orthographic; with a
   * trackpad, a two-finger scroll, which the browser sends as a wheel, pans.
   */
  function applyNavigation(): void {
    controls.mouseButtons.wheel =
      navigation === "trackpad"
        ? CameraControls.ACTION.TRUCK
        : camera === ortho
          ? CameraControls.ACTION.ZOOM
          : CameraControls.ACTION.DOLLY;
  }

  /**
   * A pinch, which the browser sends as a wheel with Ctrl (and a mouse's Ctrl + wheel), zooms in
   * either mode. camera-controls zooms the lens on one, in perspective too (**read**: its wheel
   * handler takes ZOOM whenever `ctrlKey` is set), which would leave the field of view that fits,
   * the gizmo's size and the projection switch read behind. In perspective the pinch is taken here
   * first and dollies, by camera-controls' own wheel step and scale (`_dollyInternal`), so a
   * pinch and a wheel move alike; in orthographic its zoom is the view's zoom, and stays its own.
   */
  const onPinch = (e: WheelEvent) => {
    if (!e.ctrlKey || camera === ortho || !controls.enabled) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const step = e.deltaY / ((MAC ? -1 : -3) * 10);
    const r = controls.getSpherical(new Spherical(), true).radius;
    void controls.dollyTo(r * 0.95 ** (step * controls.dollySpeed), true);
  };
  renderer.domElement.addEventListener("wheel", onPinch, { capture: true, passive: false });

  // ---------------------------------------------------------------------------------------------
  // Picking: click, hover, and box select with Shift held

  let selectCb: (
    ids: string[],
    mode: SelectMode,
    crossed?: CrossedEnds,
    connector?: string,
  ) => void = () => {};
  let hoverCb: (id?: string, connector?: string) => void = () => {};
  const raycaster = new Raycaster();
  const ndc = new Vector2();
  const rectEl = document.createElement("div");
  rectEl.className = "select-box";
  rectEl.hidden = true;
  container.appendChild(rectEl);
  const labels = new Labels(
    container,
    (p) => project(p),
    () => [...gizmoBoxes(), ...keptClear()],
  );

  /**
   * The app's own labels over the view that a tool's label keeps clear of (`data-keep-clear`: the
   * selection's length label), so a readout never lands on it (review m6). Read from the page, as
   * the app places them; the viewer imports nothing from the app.
   */
  function keptClear(): PageBox[] {
    const scope = container.closest(".viewport") ?? container.parentElement ?? container;
    return [...scope.querySelectorAll<HTMLElement>("[data-keep-clear]")]
      .filter((el) => el.style.visibility !== "hidden" && el.offsetParent !== null)
      .map((el) => el.getBoundingClientRect());
  }

  /**
   * The points to box something the pointer can be over, in three's frame: a bar's corners, a
   * part's mesh's box, a connection's connectors' box, or one drawn connector's corners.
   */
  function cornersOf(id: string, connector?: string): Vector3[] {
    const toThree = world.matrixWorld;
    if (connector !== undefined) {
      return (connectors.cornersOf(connector) ?? []).map((c) =>
        new Vector3(...c).applyMatrix4(toThree),
      );
    }
    const bar = model?.bars[id];
    const view = model?.display.bars[id];
    const section = view ? model?.display.sections[view.section] : undefined;
    if (bar && view && section) {
      return barCorners(bar, section, view).map((c) => new Vector3(...c).applyMatrix4(toThree));
    }
    const box = new Box3();
    for (const s of single) {
      if (s.id !== id || !model?.parts[id]) continue;
      s.mesh.geometry.computeBoundingBox();
      box.copy(s.mesh.geometry.boundingBox as Box3).applyMatrix4(s.mesh.matrix);
    }
    if (box.isEmpty()) box.copy(connectors.box(new Set([id])));
    if (box.isEmpty()) return [];
    const out: Vector3[] = [];
    for (const x of [box.min.x, box.max.x])
      for (const y of [box.min.y, box.max.y])
        for (const z of [box.min.z, box.max.z])
          out.push(new Vector3(x, y, z).applyMatrix4(toThree));
    return out;
  }

  function onView(id: string, connector?: string): ViewBox | undefined {
    return viewBoxOf(cornersOf(id, connector));
  }

  function onViewNear(ids: readonly string[], connector: string): ViewBox[] {
    const r = model?.connectors.find((x) => x.id === connector);
    const own = cornersOf(r?.connection ?? "", connector);
    if (!r || own.length === 0) return [];
    // Every place it could take stands against the butting end, within its own size of the joint.
    const toThree = world.matrixWorld;
    const near = new Box3().setFromPoints(own);
    const reach = near.getSize(new Vector3()).length();
    for (const p of jointOf(r.end)) near.expandByPoint(new Vector3(...p).applyMatrix4(toThree));
    near.expandByScalar(reach);
    const out: ViewBox[] = [];
    for (const id of ids) {
      const drawn = model?.connectors.find((x) => x.id === id);
      const points = drawn ? cornersOf(drawn.connection, id) : cornersOf(id);
      if (points.length === 0) continue;
      const part = new Box3().setFromPoints(points).intersect(near);
      if (part.isEmpty()) continue;
      const box = viewBoxOf(boxCorners(part));
      if (box) out.push(box);
    }
    return out;
  }

  /** The eight corners of a box. */
  function boxCorners(b: Box3): Vector3[] {
    const out: Vector3[] = [];
    for (const x of [b.min.x, b.max.x])
      for (const y of [b.min.y, b.max.y])
        for (const z of [b.min.z, b.max.z]) out.push(new Vector3(x, y, z));
    return out;
  }

  /** Where `viewBoxOf` projects each point, so a frame's labels make no vectors for it. */
  const projected = new Vector3();

  /** The box round some points in three's frame, as the camera shows them now (`onView`). */
  function viewBoxOf(points: readonly Vector3[]): ViewBox | undefined {
    let box: ViewBox | undefined;
    for (const point of points) {
      const v = projected.copy(point).project(camera);
      if (!(v.z >= -1 && v.z <= 1)) continue;
      const x = (v.x + 1) / 2;
      const y = (1 - v.y) / 2;
      box = box
        ? {
            left: Math.min(box.left, x),
            top: Math.min(box.top, y),
            right: Math.max(box.right, x),
            bottom: Math.max(box.bottom, y),
          }
        : { left: x, top: y, right: x, bottom: y };
    }
    return box;
  }

  /** The shown gizmo's footprint on the page, which the labels keep clear of. */
  function gizmoBoxes(): PageBox[] {
    const g = gizmo.shown();
    return g ? gizmoFootprint(g, project, "parts" in g ? mmPerPxAt(g.at) : 1) : [];
  }

  function castFrom(clientX: number, clientY: number): void {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
  }

  const instanceMatrix = new Matrix4();
  /** A raycast's face normal in the world (Z up): through the instance's and the object's matrix. */
  function worldNormal(h: Intersection): V3 {
    const n = h.face?.normal.clone() ?? new Vector3(0, 1, 0);
    const m = h.object.matrixWorld.clone();
    if (h.object instanceof InstancedMesh && h.instanceId !== undefined) {
      h.object.getMatrixAt(h.instanceId, instanceMatrix);
      m.multiply(instanceMatrix);
    }
    n.transformDirection(m);
    return fromThree([n.x, n.y, n.z]);
  }

  /** The model's bodies, and the entity each stands for. */
  const bodies: Pickable = {
    pickable: () => content.children,
    at(object, instance) {
      const g = instanced.find((x) => x.mesh === object);
      const s = single.find((x) => x.mesh === object);
      const id = g && instance !== undefined ? g.ids[instance] : s?.id;
      return id ? { id } : undefined;
    },
  };

  /**
   * What the pointer is on, for Select (connectors too) or for a tool (through them). What the
   * section plane or the view hides is not there to pick: the ray goes on to what is behind it.
   */
  function pickFor(
    by: "select" | "tool",
    clientX: number,
    clientY: number,
    skip?: ReadonlySet<string>,
  ): Hit | undefined {
    matrices.fresh();
    castFrom(clientX, clientY);
    const found = reach(raycaster, { bodies, connectors }, by, {
      clipped: hiddenThree,
      hidden: (id) => skip?.has(id) === true || hiddenIds.has(id),
    });
    if (!found) return undefined;
    const { id, connector, hit: h } = found;
    const r = raycaster.ray;
    const ray: Ray = {
      o: fromThree([r.origin.x, r.origin.y, r.origin.z]),
      d: fromThree([r.direction.x, r.direction.y, r.direction.z]),
    };
    const p = fromThree([h.point.x, h.point.y, h.point.z]);
    const hit = hitOn(model?.bars ?? {}, id, ray, p, worldNormal(h));
    return connector === undefined ? hit : { ...hit, connector };
  }

  /** The tools' pick: never a connector. */
  const pickAt = (clientX: number, clientY: number, skip?: ReadonlySet<string>) =>
    pickFor("tool", clientX, clientY, skip);

  /** What a click or a hover in Select takes: a joint marker first, else a body or a connector. */
  function pick(clientX: number, clientY: number): { id: string; connector?: string } | undefined {
    const corner = joints.pickAt(clientX, clientY, project, hiddenWorld);
    if (corner !== undefined) return { id: `${CORNER_PREFIX}${corner}` };
    return pickFor("select", clientX, clientY);
  }

  /** What a right-click is on: a joint marker, facing the camera, else a body or a connector. */
  function hitUnder(clientX: number, clientY: number): Hit | undefined {
    const corner = joints.pickAt(clientX, clientY, project, hiddenWorld);
    const at = corner !== undefined ? corners.find((c) => c.key === corner)?.at : undefined;
    if (corner === undefined || !at) return pickFor("select", clientX, clientY);
    const d = ray(clientX, clientY).d;
    return { id: `${CORNER_PREFIX}${corner}`, p: at, normal: [-d[0], -d[1], -d[2]] };
  }

  const menuCbs = new Set<(hit: Hit | undefined, client: readonly [number, number]) => void>();

  function ray(clientX: number, clientY: number): Ray {
    castFrom(clientX, clientY);
    const o = raycaster.ray.origin;
    const d = raycaster.ray.direction;
    return { o: fromThree([o.x, o.y, o.z]), d: fromThree([d.x, d.y, d.z]) };
  }

  function project(p: V3): P2 | undefined {
    const v = new Vector3(...p).applyMatrix4(world.matrixWorld).project(camera);
    if (!(v.z >= -1 && v.z <= 1)) return undefined;
    const r = renderer.domElement.getBoundingClientRect();
    return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
  }

  /**
   * What a box drawn on the screen takes (E-UX-10): as a window, the entities whose body lies
   * wholly inside it; as a crossing, those whose body's outline touches it (`boxTakes`). A body
   * with a corner behind the camera is never wholly inside; a crossing reads the corners in front.
   * A crossing also says, of each bar it takes without holding it whole, which ends lie inside it
   * (each end's point, where its face crosses the design line, as its handle stands): what Move
   * stretches, as AutoCAD's STRETCH moves the endpoints inside a crossing window.
   */
  function boxed(
    rect: ScreenRect,
    mode: "window" | "crossing",
  ): { ids: string[]; crossed: Map<string, ("a" | "b")[]> } {
    const crossed = new Map<string, ("a" | "b")[]>();
    if (!model) return { ids: [], crossed };
    const r = renderer.domElement.getBoundingClientRect();
    const toWorld = world.matrixWorld;
    const v = new Vector3();
    /** Points on the page, and whether any lies behind the camera. */
    const onPage = (pts: readonly (readonly [number, number, number])[]) => {
      const seen: P2[] = [];
      let behind = false;
      for (const [a, b, c] of pts) {
        v.set(a, b, c).applyMatrix4(toWorld).project(camera);
        if (v.z < -1 || v.z > 1) behind = true;
        else seen.push([r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height]);
      }
      return { seen, behind };
    };
    const within = (pts: readonly (readonly [number, number, number])[], as = mode) => {
      const { seen, behind } = onPage(pts);
      return as === "window" && behind ? false : boxTakes(seen, rect, as);
    };
    const out: string[] = [];
    for (const [id, bar] of Object.entries(model.bars)) {
      if (hiddenIds.has(id)) continue;
      const view = model.display.bars[id];
      const section = view ? model.display.sections[view.section] : undefined;
      if (!view || !section) continue;
      const corners = barCorners(bar, section, view);
      if (!within(corners)) continue;
      out.push(id);
      if (mode === "crossing" && !within(corners, "window")) {
        const inside = (["a", "b"] as const).filter((e) => {
          const { seen, behind } = onPage([bar.ends[e].point]);
          const p = seen[0];
          return (
            !behind &&
            !!p &&
            p[0] >= rect.x0 &&
            p[0] <= rect.x1 &&
            p[1] >= rect.y0 &&
            p[1] <= rect.y1
          );
        });
        crossed.set(id, inside);
      }
    }
    for (const s of single) {
      if (!model.parts[s.id] || hiddenIds.has(s.id)) continue;
      const g = s.mesh.geometry;
      g.computeBoundingBox();
      const b = g.boundingBox as Box3;
      const pts: [number, number, number][] = [];
      for (const x of [b.min.x, b.max.x])
        for (const y of [b.min.y, b.max.y])
          for (const z of [b.min.z, b.max.z]) {
            const p = new Vector3(x, y, z).applyMatrix4(s.mesh.matrix);
            pts.push([p.x, p.y, p.z]);
          }
      if (within(pts)) out.push(s.id);
    }
    return { ids: out, crossed };
  }

  let tool: ToolHandler | undefined;
  let grab: Grab | undefined;
  /** A press the grab took: until the button comes up, the pointer is the grab's alone. */
  let grabbing = false;
  let down: { x: number; y: number; box: boolean } | undefined;
  /**
   * Where a hover is picked: where Select's pointer last moved over the canvas with no button
   * down, or where a left press came up that was neither the grab's nor the gizmo's. It is kept
   * after the pick, so that a revision can pick there again while the pointer rests.
   */
  let hoverAt: { x: number; y: number } | undefined;
  /** What a pick there is due for, if one is: the pointer, at the next frame, or a revision. */
  let hoverDue: "pointer" | "revision" | undefined;
  const hoverFrom = (e: PointerEvent) => {
    hoverAt = { x: e.clientX, y: e.clientY };
    hoverDue = "pointer";
  };
  /** Whether any button was down at the canvas's last pointer event. */
  let pressed = false;
  let hoverNow: { id: string; connector?: string } | undefined;
  /** Tells of a hover when it changes: between two connectors of one connection too. */
  const reportHover = (at: { id: string; connector?: string } | undefined) => {
    if (at?.id === hoverNow?.id && at?.connector === hoverNow?.connector) return;
    hoverNow = at;
    hoverCb(at?.id, at?.connector);
  };
  /** A right press, until it comes up: a click there opens the context menu, a drag pans. */
  let rightDown: { x: number; y: number } | undefined;
  /** Where a pointer is on the page, and whether Shift was held there. */
  type PointerAt = { clientX: number; clientY: number; shiftKey?: boolean };
  /**
   * An axes gizmo's part being dragged: which, through which point, and the press's ray; the
   * pointer the view holds for it, and where that pointer was last, for an ending that comes with
   * no event of its own (the gizmo taken away under it, `setGizmo`).
   */
  let gizmoDragging:
    | { part: GizmoPart; at: V3; from: Ray; pointerId: number; last: PointerAt }
    | undefined;
  const gizmoCbs = new Set<(e: GizmoDrag) => void>();
  /** Millimetres per CSS pixel at a world point (Z up), as the camera sees it now. */
  function mmPerPxAt(at: V3): number {
    if (camera === ortho) return mmPerPx({ perspective: false, zoom: ortho.zoom }, at, 1);
    const p = new Vector3(...at).applyMatrix4(world.matrixWorld);
    const f = persp.getWorldDirection(new Vector3());
    return mmPerPx(
      {
        perspective: true,
        eye: [persp.position.x, persp.position.y, persp.position.z],
        forward: [f.x, f.y, f.z],
        fovDeg: persp.fov,
      },
      [p.x, p.y, p.z],
      container.clientHeight,
    );
  }
  /** The axes gizmo's part under the pointer, if one is shown there. */
  function gizmoPartUnder(clientX: number, clientY: number): GizmoPart | undefined {
    const g = gizmo.shown();
    if (!g || !("parts" in g)) return undefined;
    return gizmoPartAt(g, {
      at: [clientX, clientY],
      ray: ray(clientX, clientY),
      project,
      mmPerPx: mmPerPxAt(g.at),
    });
  }
  /** Tells the gizmo's users of drag `d`, at the pointer `e`. */
  function emitGizmo(
    d: NonNullable<typeof gizmoDragging>,
    phase: GizmoDrag["phase"],
    e: PointerAt,
  ): void {
    const r = gizmoDrag(d.part, d.at, d.from, ray(e.clientX, e.clientY));
    for (const cb of gizmoCbs) cb({ part: d.part, phase, ...r, shift: e.shiftKey === true });
  }
  const el = renderer.domElement;
  const onDown = (e: PointerEvent) => {
    pressed = true;
    if (e.button === 2) {
      rightDown = { x: e.clientX, y: e.clientY };
      return;
    }
    if (e.button !== 0) return;
    // A gizmo's part under the pointer is what the press is on, before anything else.
    const part = gizmoPartUnder(e.clientX, e.clientY);
    const shown = gizmo.shown();
    if (part && shown && "parts" in shown) {
      const d = {
        part,
        at: shown.at,
        from: ray(e.clientX, e.clientY),
        pointerId: e.pointerId,
        last: e,
      };
      gizmoDragging = d;
      down = undefined;
      // The drag's moves are the gizmo's alone, so this is no longer where the pointer is.
      hoverAt = undefined;
      controls.enabled = false;
      el.setPointerCapture(e.pointerId);
      emitGizmo(d, "start", e);
      invalidate();
      return;
    }
    // A drag the app takes (a handle, Move) goes first: the camera lets go of this press.
    if (grab?.press(e)) {
      grabbing = true;
      down = undefined;
      controls.enabled = false;
      el.setPointerCapture(e.pointerId);
      hoverAt = undefined;
      reportHover(undefined);
      invalidate();
      return;
    }
    // A tool owns the click; Shift is its modifier (a free line), not a box.
    const box = e.shiftKey && !tool;
    down = { x: e.clientX, y: e.clientY, box };
    // The canvas holds the pointer until the press ends, so its release comes here wherever it
    // is let go (W3C Pointer Events, `setPointerCapture`). A camera drag let go off the view, whose
    // controls listen on the document, left the press recorded: nothing hovered after it, and a
    // tool's move never came. The controls still get the events, as they bubble to the document.
    el.setPointerCapture(e.pointerId);
    if (box) controls.enabled = false;
  };
  const onMove = (e: PointerEvent) => {
    pressed = e.buttons !== 0;
    if (gizmoDragging) {
      gizmoDragging.last = e;
      emitGizmo(gizmoDragging, "move", e);
      invalidate();
      return;
    }
    // The part a press would take is drawn lit.
    if (e.buttons === 0 && gizmo.setHover(gizmoPartUnder(e.clientX, e.clientY))) invalidate();
    if (grabbing) {
      grab?.move(e, true);
      invalidate();
      return;
    }
    if (grab && e.buttons === 0) {
      grab.move(e, false);
      invalidate();
      if (grab.busy()) {
        hoverAt = undefined;
        reportHover(undefined);
        return;
      }
    }
    if (tool && !down && e.buttons === 0) {
      tool.move?.(e);
      return;
    }
    if (!tool && e.buttons === 0) hoverFrom(e);
    // Dragging the camera or a box: nothing is under the pointer for long, so nothing hovers.
    if (!tool && e.buttons !== 0) {
      hoverAt = undefined;
      reportHover(undefined);
    }
    if (!down?.box) return;
    const cr = container.getBoundingClientRect();
    rectEl.hidden = false;
    // Right to left is a crossing, drawn dashed; left to right a window, drawn solid (E-UX-10).
    rectEl.classList.toggle("crossing", e.clientX < down.x);
    rectEl.style.left = `${Math.min(down.x, e.clientX) - cr.left}px`;
    rectEl.style.top = `${Math.min(down.y, e.clientY) - cr.top}px`;
    rectEl.style.width = `${Math.abs(e.clientX - down.x)}px`;
    rectEl.style.height = `${Math.abs(e.clientY - down.y)}px`;
  };
  /**
   * How a drag ends: released, by the release's event, or aborted, with the pointer the view held
   * for it.
   */
  type DragEnd = { how: "release"; e: PointerEvent } | { how: "abort"; pointerId: number };
  /**
   * Ends a drag of the gizmo or of the grab, if one is on, as `end` says. A release (`onUp`)
   * commits it where its event is: the gizmo's drag ends there, or the grab is let go there. An
   * abort ends it with no step, as Esc does during a drag: the gizmo's users hear `cancel`, where
   * the pointer was last, and the grab `cancel()`. The view aborts when it lost the pointer without
   * a release (`onLost`: a cancelled pointer), and when the gizmo is taken away under its drag
   * (`setGizmo`). Either way the camera is on again and the canvas lets go of the pointer. The drag
   * is over before its users hear of it, so nothing they do then can end it again. Whether one was
   * on.
   */
  const endDrag = (end: DragEnd): boolean => {
    const d = gizmoDragging;
    if (!d && !grabbing) return false;
    if (d) gizmoDragging = undefined;
    else grabbing = false;
    controls.enabled = true;
    const id = end.how === "release" ? end.e.pointerId : end.pointerId;
    if (el.hasPointerCapture(id)) el.releasePointerCapture(id);
    if (end.how === "release") {
      if (d) emitGizmo(d, "end", end.e);
      else grab?.release(end.e);
    } else if (d) emitGizmo(d, "cancel", d.last);
    else grab?.cancel();
    invalidate();
    return true;
  };
  const onUp = (e: PointerEvent) => {
    pressed = e.buttons !== 0;
    if (e.button === 2) {
      const r = rightDown;
      rightDown = undefined;
      // The same click threshold as a left click (E-UX-2): a right-drag panned the camera.
      if (r && Math.hypot(e.clientX - r.x, e.clientY - r.y) <= 4 && menuCbs.size > 0) {
        const hit = hitUnder(e.clientX, e.clientY);
        for (const cb of menuCbs) cb(hit, [e.clientX, e.clientY]);
      }
      return;
    }
    if (endDrag({ how: "release", e })) return;
    if (!down) return;
    const d = down;
    down = undefined;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    // The canvas holds the pointer from the press, so a release let go off it comes here too, at a
    // point that isn't on the view: a pick there would take a part drawn past the view's edge, or
    // under a control. A box still takes its rectangle, wherever it is let go.
    const onView = document.elementFromPoint(e.clientX, e.clientY) === el;
    // Pick again where the drag ended, without waiting for the pointer to move.
    if (!tool && onView) hoverFrom(e);
    const additive = e.ctrlKey || e.metaKey;
    if (d.box) {
      rectEl.hidden = true;
      controls.enabled = true;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) {
        const { ids, crossed } = boxed(
          {
            x0: Math.min(d.x, e.clientX),
            y0: Math.min(d.y, e.clientY),
            x1: Math.max(d.x, e.clientX),
            y1: Math.max(d.y, e.clientY),
          },
          e.clientX < d.x ? "crossing" : "window",
        );
        selectCb(ids, additive ? "add" : "replace", crossed);
        return;
      }
    }
    // A click, not a drag of the camera, let go on the view.
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4 || !onView) return;
    if (tool) {
      tool.click?.(e);
      return;
    }
    // What is selected is a connector's connection; its record goes with it, for the inspector to
    // bring that connector into view, and is no ref.
    const hit = pick(e.clientX, e.clientY);
    selectCb(hit ? [hit.id] : [], additive ? "toggle" : "replace", undefined, hit?.connector);
  };
  const onLeave = () => {
    tool?.leave?.();
    hoverAt = undefined;
    reportHover(undefined);
  };
  /**
   * The canvas lost a press it held without its release reaching `onUp` (a cancelled pointer,
   * say): the browser took the pointer, so a drag of the gizmo or the grab is aborted with no step
   * (`endDrag`), the press is no longer recorded, and a box's drag gives the camera back. After a
   * release, `onUp` has already done this, and there is nothing left to do.
   */
  const onLost = (e: PointerEvent) => {
    if (endDrag({ how: "abort", pointerId: e.pointerId })) return;
    const d = down;
    if (!d) return;
    down = undefined;
    if (d.box) {
      rectEl.hidden = true;
      controls.enabled = true;
    }
  };
  el.addEventListener("pointerdown", onDown);
  el.addEventListener("pointermove", onMove);
  el.addEventListener("pointerup", onUp);
  el.addEventListener("pointerleave", onLeave);
  el.addEventListener("lostpointercapture", onLost);
  el.addEventListener("pointercancel", onLost);

  // ---------------------------------------------------------------------------------------------
  // Markers: the joints and the problem badges

  const JOINT_GLYPH = { joined: "joined", open: "open", failed: "failed" } as const;
  /** A corner is drawn while one of its bars is (a corner given no bars always is). */
  const cornerShown = (c: CornerMarker) =>
    !c.bars || c.bars.length === 0 || c.bars.some((b) => !hiddenIds.has(b));
  function drawCorners(): void {
    const colour = {
      joined: theme.status.ready,
      open: theme.status.warn,
      failed: theme.status.blocked,
    };
    const shown = corners.filter(cornerShown);
    joints.set(
      shown.map(
        (c): MarkerPoint => ({
          key: c.key,
          at: c.at,
          glyph: JOINT_GLYPH[c.state],
          colour: colour[c.state],
        }),
      ),
    );
    counts.joints = { joined: 0, open: 0, failed: 0 };
    for (const c of shown) counts.joints[c.state]++;
    emphasiseCorners();
  }

  /** The hovered corner and the selected ones, drawn larger. */
  function emphasiseCorners(): void {
    const keys = new Set<string>();
    for (const r of [...selection, ...hovered]) {
      if (r.startsWith(CORNER_PREFIX)) keys.add(r.slice(CORNER_PREFIX.length));
    }
    joints.emphasise(keys);
  }

  /** Where a badge sits on an entity: a bar's middle, a part's origin. */
  function anchorOf(id: string): V3 | undefined {
    const b = model?.bars[id];
    if (b) return [(b.a[0] + b.b[0]) / 2, (b.a[1] + b.b[1]) / 2, (b.a[2] + b.b[2]) / 2];
    const p = model?.parts[id];
    return p?.origin ?? p?.point;
  }

  const RANK = { block: 0, error: 1, warn: 2 } as const;
  function drawBadges(): void {
    badgeOf = new Map();
    for (const b of badgeList) {
      for (const id of b.ids) {
        const was = badgeOf.get(id);
        if (!was || RANK[b.severity] < RANK[was]) badgeOf.set(id, b.severity);
      }
    }
    const pts: MarkerPoint[] = [];
    for (const [id, sev] of badgeOf) {
      const at = anchorOf(id);
      if (!at || hiddenIds.has(id)) continue;
      pts.push({
        key: id,
        at,
        glyph: sev === "warn" ? "warn" : "block",
        colour: sev === "warn" ? theme.status.warn : theme.status.blocked,
      });
    }
    badges.set(pts);
    counts.badges = pts.length;
    badgesDrawn = false;
    stats.badgeFrame = 0;
    paint();
  }

  // ---------------------------------------------------------------------------------------------
  // Size and frames

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = container;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = `${w}px`;
    renderer.domElement.style.height = `${h}px`;
    persp.aspect = w / Math.max(h, 1);
    persp.updateProjectionMatrix();
    ortho.left = -w / 2;
    ortho.right = w / 2;
    ortho.top = h / 2;
    ortho.bottom = -h / 2;
    ortho.updateProjectionMatrix();
    invalidate();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  /** Before a frame: the key light and the fog follow the camera; the detail edges, the zoom. */
  function beforeRender(): void {
    const eye = controls.getPosition(new Vector3());
    const target = controls.getTarget(new Vector3());
    look.follow(eye, target, THREE_UP, radius);
    // Pixels per millimetre at the target, as a 40 mm face sees them.
    const h = Math.max(container.clientHeight, 1);
    let opacity: number;
    let ppm = ortho.zoom;
    if (camera === ortho) opacity = theme.edge.opacity;
    else {
      const d = eye.distanceTo(target);
      ppm = h / (2 * d * Math.tan(((persp.fov / 2) * Math.PI) / 180));
      const face = RAMP.face_mm * ppm;
      const k = Math.min(1, Math.max(0, (face - RAMP.from_px) / (RAMP.to_px - RAMP.from_px)));
      opacity = k * theme.edge.detail;
    }
    connectors.setDashScale(ppm);
    // A bracket's mount holes and screws, once it is large enough on the screen to show them:
    // each at its own distance from the eye in perspective, and all at the zoom in orthographic.
    const tanHalf = Math.tan(((persp.fov / 2) * Math.PI) / 180);
    const at = new Vector3();
    connectors.setDetail((p) =>
      camera === ortho
        ? ortho.zoom
        : h / (2 * Math.max(eye.distanceTo(at.set(...p)), 1e-6) * tanHalf),
    );
    detailMaterial.opacity = opacity;
    if (detail) detail.lines.visible = opacity > 0.004;
    // The axes keep their size on the screen wherever the camera goes.
    const g = gizmo.shown();
    if (g && "parts" in g) gizmo.fit(mmPerPxAt(g.at));
  }

  const renderCbs = new Set<() => void>();
  function draw(): void {
    beforeRender();
    const t0 = performance.now();
    renderer.render(scene, camera);
    // The render brought every world matrix up to date (three's `scene.updateMatrixWorld`).
    matrices.drawn();
    stats.renderMs += performance.now() - t0;
    stats.frames++;
    // The model drawn has taken its programs; the generation it replaced can go.
    if (!ownedDrawn && model) stats.modelFrame = stats.frames;
    ownedDrawn = true;
    if (!badgesDrawn) stats.badgeFrame = stats.frames;
    badgesDrawn = true;
    if (retired.length > 0) {
      release(retired);
      retired = [];
    }
    connectors.drawn();
    labels.update();
    for (const cb of renderCbs) cb();
  }

  let frame = 0;
  let last = performance.now();
  const tick = (now: number) => {
    const moved = controls.update((now - last) / 1000);
    last = now;
    // At most one hover pick a frame. The pointer's is made at once. A revision makes one, once no
    // button is down, the grab isn't busy and the camera is still, so what it finds stays there.
    // Until then, or with nowhere to pick, nothing hovers: what did may be gone, and its
    // connector's record id may be another's now.
    if (hoverDue === "revision" && (!hoverAt || down || pressed || moved || grab?.busy())) {
      reportHover(undefined);
    } else if (hoverDue && hoverAt && !tool && !down && model) {
      // A box's drag can end off the canvas, whose pointer it holds. Only a revision asks, as only
      // it picks where the pointer was some time ago.
      const revision = hoverDue === "revision";
      const off = revision && document.elementFromPoint(hoverAt.x, hoverAt.y) !== el;
      hoverDue = undefined;
      if (off) {
        hoverAt = undefined;
        reportHover(undefined);
      } else {
        const t0 = performance.now();
        // Before the frame that draws a revision's new bodies: the pick brings their world
        // matrices up to date first (`matrices.fresh`).
        const on = pick(hoverAt.x, hoverAt.y);
        stats.hoverMs += performance.now() - t0;
        stats.hovers++;
        reportHover(on);
      }
    }
    if (pulsing) {
      paint(now);
      if (now - pulsing.start >= PULSE.ms) {
        pulsing = undefined;
        paint(now);
      }
    }
    if (moved || dirty) {
      dirty = false;
      draw();
    }
    frame = requestAnimationFrame(tick);
  };
  // Every lasting object is in the scene now, shown or not: link their programs before the first
  // frame. three's compile prepares the material of every object, hidden ones too (it gathers
  // only the lights from the visible ones), so what is first shown later (the gizmo's handles or
  // axes, the selection's x-ray, the section's outline) draws with a program it has: selecting a
  // bar links nothing (E-UX-19). The model's materials link on the frame that first draws it.
  renderer.compile(scene, camera);
  frame = requestAnimationFrame(tick);

  return {
    canvas: renderer.domElement,
    setModel(m) {
      model = m;
      build(m);
      // Paints, and draws the x-ray, the markers and the badges, with what stays hidden left out.
      applyHidden();
      // The first model is shown whole, even an empty one; later revisions keep the view.
      if (!fitted) {
        fitView();
        fitted = true;
      }
      // The outline spans the model's box, which a revision may change.
      placeSection();
      // What is under a resting pointer may have changed too (`tick`).
      hoverDue = "revision";
    },
    setSelection(ids) {
      selection = ids;
      paint();
      buildXray();
      emphasiseCorners();
    },
    setHighlight(ids) {
      highlight = ids;
      paint();
    },
    onSelect(cb) {
      selectCb = cb;
    },
    setTool(t) {
      tool?.leave?.();
      tool = t;
      el.style.cursor = t ? "crosshair" : "";
      if (t) {
        hoverAt = undefined;
        reportHover(undefined);
      }
    },
    setOverlay(state) {
      overlay.set(state);
      invalidate();
    },
    setGrab(g) {
      grab = g;
    },
    setGizmo(spec) {
      gizmo.set(spec);
      // A drag of the axes taken away under it is aborted, as a lost pointer's is (`endDrag`): the
      // camera comes back and the canvas lets go. The gizmo is set first, so one its users set
      // again as they hear `cancel` is the one that stays.
      const d = gizmoDragging;
      if (d && (!spec || !("parts" in spec))) endDrag({ how: "abort", pointerId: d.pointerId });
      invalidate();
    },
    gizmo: () => gizmo.shown(),
    gizmoFootprint: gizmoBoxes,
    onView,
    onViewNear,
    onGizmoDrag(cb) {
      gizmoCbs.add(cb);
      return () => gizmoCbs.delete(cb);
    },
    ray,
    project,
    pickAt,
    onContextMenu(cb) {
      menuCbs.add(cb);
      return () => menuCbs.delete(cb);
    },
    setHidden(ids) {
      hiddenIds = ids;
      applyHidden();
    },
    setView,
    setProjection,
    projection: () => (camera === ortho ? "orthographic" : "perspective"),
    setNavigation(n) {
      navigation = n;
      applyNavigation();
    },
    fitView,
    fitSelection(ids) {
      const box = ids.size > 0 ? boxOf(ids) : shownBox();
      fitThreeBox(box.isEmpty() ? shownBox() : box, true);
    },
    renderNow() {
      controls.update(0);
      draw();
      dirty = false;
    },
    setSection(s) {
      const was = section !== undefined;
      section = s ? { ...s } : undefined;
      // Turning it on or off changes which materials clip; moving it only moves the plane.
      if (was !== (section !== undefined)) {
        clipMaterials();
        // Link every lasting object's clipped program now, those not shown yet included, as the
        // startup's compile did the unclipped ones: a revision that brings the first connector
        // or selection while the plane is on then links nothing (bc).
        if (section) renderer.compile(scene, camera);
      }
      placeSection();
      invalidate();
    },
    section: () => (section ? { ...section } : undefined),
    clipped: (p) => hiddenWorld(p),
    extent(axis) {
      const b = worldBox();
      const i = AXIS_INDEX[axis];
      return [b.min.getComponent(i), b.max.getComponent(i)];
    },
    stats: () => ({
      ...counts,
      joints: { ...counts.joints },
      connectors: { ...counts.connectors },
    }),
    setConnectorsShown(on) {
      connectors.setShown(on);
      buildXray();
      // What was under the pointer may have gone, or come: the next move says so, and until then
      // no words are left about a connector that isn't drawn.
      if (!on && hoverNow?.connector !== undefined) reportHover(undefined);
      invalidate();
    },
    connectors: () => connectors.list(),
    setHover(ids) {
      hovered = ids;
      paint();
      emphasiseCorners();
    },
    onHover(cb) {
      hoverCb = cb;
    },
    clearHover() {
      hoverAt = undefined;
      reportHover(undefined);
    },
    gizmoPartAt: gizmoPartUnder,
    setGhost(keep) {
      ghost = keep;
      const fade = keep ? GHOST_EDGES.outline / theme.edge.outline : 1;
      joints.setFade(fade);
      badges.setFade(fade);
      paint();
    },
    pulse(ids) {
      pulsing = ids.size > 0 ? { ids, start: performance.now() } : undefined;
      paint();
    },
    fitBox(box) {
      const b = new Box3();
      for (const x of [box[0][0], box[1][0]])
        for (const y of [box[0][1], box[1][1]])
          for (const z of [box[0][2], box[1][2]])
            b.expandByPoint(new Vector3(x, y, z).applyMatrix4(world.matrixWorld));
      fitThreeBox(b, true);
    },
    setCorners(c) {
      corners = c;
      drawCorners();
      invalidate();
    },
    setJoinedShown(all) {
      joints.setQuiet(all ? new Set() : JOINED_QUIET);
      invalidate();
    },
    setProblemBadges(b) {
      badgeList = b;
      drawBadges();
    },
    setColourBy(mode, swatches = new Map()) {
      colourBy = { mode, swatches };
      paint();
    },
    setTheme(t) {
      theme = t;
      look.setTheme(t);
      ground.setTheme(t);
      overlay.setTheme(t);
      gizmo.setTheme(t);
      glyphs.setRing(t.overlay.ring);
      sectionMaterial.color.setHex(t.tool);
      applyThemeMaterials();
      connectors.setTheme(t);
      if (model) {
        build(model);
        applyHidden();
      } else {
        drawCorners();
        drawBadges();
      }
      invalidate();
    },
    onRender(cb) {
      renderCbs.add(cb);
      return () => renderCbs.delete(cb);
    },
    setLabel(key, at, text) {
      labels.set(key, at, text);
    },
    setDimensions(d) {
      if (!d) {
        dimensions.visible = false;
        for (const k of ["size-w", "size-d", "size-h"]) labels.set(k, undefined);
        invalidate();
        return;
      }
      const [lo, hi] = d.box;
      const pts: number[] = [];
      const corner = (i: number): V3 => [
        i & 1 ? hi[0] : lo[0],
        i & 2 ? hi[1] : lo[1],
        i & 4 ? hi[2] : lo[2],
      ];
      // The twelve edges: each pair of corners that differ along one axis.
      for (let i = 0; i < 8; i++)
        for (const bit of [1, 2, 4]) if (!(i & bit)) pts.push(...corner(i), ...corner(i | bit));
      dimensions.geometry.dispose();
      const g = new BufferGeometry();
      g.setAttribute("position", new Float32BufferAttribute(pts, 3));
      dimensions.geometry = g;
      dimensions.visible = true;
      const mid = (a: number, b: number) => (a + b) / 2;
      labels.set("size-w", [mid(lo[0], hi[0]), lo[1], lo[2]], d.words[0]);
      labels.set("size-d", [hi[0], mid(lo[1], hi[1]), lo[2]], d.words[1]);
      labels.set("size-h", [hi[0], lo[1], mid(lo[2], hi[2])], d.words[2]);
      invalidate();
    },
    camera() {
      const pos = controls.getPosition(new Vector3());
      const target = controls.getTarget(new Vector3());
      camera.updateMatrixWorld();
      const e = camera.matrixWorld.elements;
      const right: V3 = fromThree([e[0] as number, e[1] as number, e[2] as number]);
      const up: V3 = fromThree([e[4] as number, e[5] as number, e[6] as number]);
      return {
        position: fromThree([pos.x, pos.y, pos.z]),
        target: fromThree([target.x, target.y, target.z]),
        right,
        up,
        // camera-controls marks a transition active when it is asked for, and rested when the
        // camera's change per frame falls below its rest threshold (0.01 mm here); a move made
        // at once is over at the first frame that changes nothing (`asleep`).
        moving: controls.active && !asleep,
      };
    },
    renderStats: () => ({ ...stats }),
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("lostpointercapture", onLost);
      el.removeEventListener("pointercancel", onLost);
      el.removeEventListener("wheel", onPinch, { capture: true });
      clear();
      release(owned);
      release(retired);
      connectors.dispose();
      overlay.dispose();
      gizmo.dispose();
      joints.dispose();
      badges.dispose();
      ground.dispose();
      look.dispose();
      glyphs.dispose();
      labels.dispose();
      xray.geometry.dispose();
      dimensions.geometry.dispose();
      dimensionMaterial.dispose();
      for (const m of [
        capMaterial,
        sideMaterial,
        contextCapMaterial,
        contextSideMaterial,
        outlineMaterial,
        detailMaterial,
        xrayMaterial,
      ]) {
        m.dispose();
      }
      sectionLine.geometry.dispose();
      sectionMaterial.dispose();
      for (const u of unitCache.values()) u.geometry.dispose();
      controls.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      rectEl.remove();
    },
  };
}
