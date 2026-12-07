import type { Surface } from "#catalog/schema/surface.ts";
import type { ConnectorDrawing, ConnectorFidelity } from "#core/connector-shape.ts";
import type { ConnectorReason } from "#core/derive/types.ts";
import type { HoleType } from "#core/project-items/resolve.ts";
import type { P2 } from "./outline.ts";

/**
 * What meshes are built from: the parts of the view model (`alukit.view/1`) that drawing reads,
 * as JSON, so the browser draws from what the server sends and the GLB writer (§9) from the same
 * shapes. `display.ts` builds them from a derived model. Of three.js, `bars.ts` uses the
 * geometry classes (a section's extrusion and its triangulation) and `items.ts` the triangulator
 * alone (a plate's outline); nothing here uses a renderer. World coordinates are the design's:
 * millimetres, right-handed, Z up (§2).
 */

export type V3 = readonly [number, number, number];

/** A bar end as `alukit.derived/1` reports it: where its plane crosses the design line. */
export interface EndJson {
  by: string;
  point: V3;
  /** The end face's outward normal. */
  normal: V3;
  move_mm: number;
  angle_deg: number;
  cut?: string;
  mitre_deg?: number;
  bevel_deg?: number;
}

/** A bar as `alukit.derived/1` reports it (the fields drawing and the panels read). */
export interface BarJson {
  item: string;
  opt: Record<string, string>;
  pattern?: string;
  a: V3;
  b: V3;
  len_mm: number;
  cut_mm: number;
  centre_mm: number;
  short_mm: number;
  /** With an angled end: the length of stock it takes (§5.3); a square-cut bar spans `cut_mm`. */
  span_mm?: number;
  frame: { x: V3; y: V3; z: V3 };
  box_mm: [P2, P2];
  ends: { a: EndJson; b: EndJson };
  /** Context, not part of the build (gap X11): drawn translucent, not in `bbox()`. */
  context?: boolean;
}

export interface PartJson {
  item: string;
  kind: string;
  opt: Record<string, string>;
  unplaced?: boolean;
  qty?: number;
  why?: string;
  pattern?: string;
  bar?: string;
  s_mm?: number;
  datum?: string;
  point?: V3;
  frame?: { x: V3; y: V3; z: V3 };
  origin?: V3;
  /** Context, not part of the build (gap X11). */
  context?: boolean;
}

/** A side of a butting bar as a connector's record names it: its face, and how far across it. */
export interface ConnectorSideJson {
  face: "+x" | "-x" | "+y" | "-y";
  /** The connector's origin from the face's centre line, along the station's u (§4.3). */
  across_mm: number;
}

/** A side a connector could take, as `choices` lists it. */
export interface ConnectorChoiceJson extends ConnectorSideJson {
  /**
   * Its face has other places, so a saved side (`connector_sides`) needs its `across_mm`. They
   * count even when another connector is in their way, so that `choices` leaves them out. The flag
   * itself is never saved.
   */
  several?: true;
  /** The members its box goes into there: the box, not proof of a collision. Never brackets. */
  reaches?: readonly string[];
}

interface ConnectorRecordJson {
  /** `<connection>.k<n>`: a view id, which can change when a side is chosen. Nothing stores it. */
  id: string;
  connection: string;
  item: string;
  /** The butting end, `b2.a`. */
  end: string;
  /** The mount hole it stands at, when a fastener set holds it. */
  at_mm?: P2;
  fidelity: ConnectorFidelity;
  /** Its joint is context (X11). */
  context?: true;
}

interface PosedConnectorJson extends ConnectorRecordJson {
  /**
   * Where its shape stands in the world: a bracket's item frame (§3.2), or from the middle of a
   * pin's head's bearing face (`ConnectorPose`).
   */
  pose: { origin: V3; x: V3; y: V3; z: V3 };
  /** A bracket's side; a pin has none. */
  side?: ConnectorSideJson;
  /** A pin: how much of its neck is known. */
  neck_mm?: number;
  /** Members and brackets its box goes into: the box, not proof of a collision. */
  reaches?: readonly string[];
}

/**
 * A butt's connector as `alukit.derived/1` reports it (`connectorJson`, whose type a test holds to
 * this one): `ConnectorInstance` (`src/core/derive/types.ts`) with its lengths in mm by name.
 */
export type ConnectorJson =
  | (PosedConnectorJson & {
      status: "placed";
      by: "fit" | "chosen" | "seat";
      choices?: readonly ConnectorChoiceJson[];
    })
  | (PosedConnectorJson & {
      status: "assumed";
      why: "sides" | "clearance" | "conflict";
      choices: readonly ConnectorChoiceJson[];
    })
  | (ConnectorRecordJson & {
      status: "unplaced";
      reason: ConnectorReason;
      text: string;
      refs?: readonly string[];
    });

export interface ViewSection {
  fidelity: string;
  /** The display outline (§3.5), one ring. */
  outline: P2[];
  holes: P2[][];
  bbox: [P2, P2];
  /** Grooves by face, their centres in section coordinates, as numbered (§4.3): by increasing coordinate. */
  grooves?: { face: "+x" | "-x" | "+y" | "-y"; at_mm: number }[];
  /** Named points in section coordinates (`mount`, `heel`): anchors (§4.4). */
  datums?: Record<string, P2>;
}

export interface ViewBar {
  section: string;
  /** Section point s lands at s + shift in the bar's local x, y (anchor and offset, §4.4). */
  shift: P2;
  /**
   * Along the axis from design point a, where each end's cut reaches farthest (its long point,
   * §5.3): where the cut list, and a hole counted from a cut end, measure from (review M3).
   */
  long_mm?: P2;
  /** Mass by the BOM's rule (centre-line length × mass per metre, §5.4), and its source. */
  mass_kg?: number;
  mass_src?: string;
}

export interface ViewPart {
  /** The item's bounding box in its own frame (§3.2), when its catalog or the project gives one. */
  box?: [V3, V3];
  /**
   * Drawn translucent: a placeholder (§4.8), a part marked context (X11), or an item with no box,
   * drawn as a marker.
   */
  translucent: boolean;
  /** A placeholder (§4.8): its box drawn translucent and outlined. */
  placeholder?: boolean;
  /** Context, not part of the build (gap X11): drawn translucent in the context tone, outlined. */
  context?: boolean;
  /** A plate or a bent angle of the project's own (§4.8): drawn from its shape, not its box. */
  shape?: ViewShape;
  /** A project item's mass, computed from its material or entered, and its source (§3.3). */
  mass_kg?: number;
  mass_src?: string;
  /** The item's named points in its own frame (`mount`, §4.7), which the draw tool snaps to (§8). */
  datums?: Record<string, V3>;
}

/**
 * A hole of a project plate or bent angle, in the terms of the machining sheet (M6): `at` from
 * the part's datum (a plate's outline origin; on a leg, [x, distance from the heel]).
 */
export interface ViewHole {
  /** `h1` … on a plate; `a1` …, `b1` … on a bent angle's legs, as the machining sheet names it. */
  id: string;
  type: HoleType;
  at: P2;
  leg?: "a" | "b";
  /** The drill: a threaded hole's tap drill. */
  d: number;
  /** A blind hole's depth from its face; absent: through. */
  depth?: number;
  /** A countersink's or a counterbore's diameter at the face, and how deep it reaches. */
  mouth?: { d: number; depth: number };
  /** The face it is drilled from: a plate's face away from its mounting face, or a leg's inside. */
  face: "front" | "back";
}

/**
 * A project item's shape in its own frame (§3.2, +z away from the mounting face, +x along the
 * bar). A plate: its outline in x and y, from z = 0 to its thickness. A bent angle: its heel on
 * the x axis, leg a lying on the mounting face along +y, leg b rising along +z, each leg measured
 * to the outside of the other, with one 90° bend of inside radius `radius`.
 */
export type ViewShape =
  | { kind: "plate"; thickness: number; outline: P2[]; holes: ViewHole[] }
  | {
      kind: "bent-angle";
      thickness: number;
      /** Legs a and b. */
      legs: P2;
      length: number;
      radius: number;
      holes: ViewHole[];
    };

/** One fastener of a face connection, drawn as a rod from its head along its axis. */
export interface ViewFastener {
  connection: string;
  k: number;
  /** The fastener item: a catalog fastener, or the bar stock it is cut from. */
  item: string;
  head: V3;
  axis: V3;
  len: number;
  d: number;
  /** What it is made of, which its colour is: its item's surface, or plain steel. */
  surface: Surface;
  /** A connection whose every layer is context (gap X11): drawn as context, not in `bbox()`. */
  context?: boolean;
}

/**
 * A fastener's shape as drawn, in its own frame: z along its hole's axis, out of the bar and
 * through the bracket's leg; y along the bar's groove; x across it. Each from its item's sizes.
 *
 * - `hammer-screw`: a head under the groove's lips, `head_l` across the groove (turned to lock),
 *   `head_w` along it and `head_h` deep below z = 0, its bearing face; a square neck `neck_w` a
 *   side and `neck_h` high above it, in the slot; a shank `d` across, to `len` above z = 0.
 * - `socket-screw`: a round head `dk` across and `k` high above z = 0, its bearing face, and a
 *   shank `d` across, `len` below it. Its socket is not drawn.
 * - `washer`: a ring `d2` across with a hole `d1` across, from z = 0 to `h`.
 * - `hex-nut`: `s` across its flats, which run along the groove, from z = 0 to `m`, with a hole `d`
 *   across.
 * - `t-nut`: a body `l` square, `h − neck_h` deep below z = 0, its bearing face, and a neck
 *   `neck_w` across the groove and `l` along it, `neck_h` high above it.
 */
export type FastenerShape =
  | {
      kind: "hammer-screw";
      head_l: number;
      head_w: number;
      head_h: number;
      neck_w: number;
      neck_h: number;
      d: number;
      len: number;
    }
  | { kind: "socket-screw"; dk: number; k: number; d: number; len: number }
  | { kind: "washer"; d1: number; d2: number; h: number }
  | { kind: "hex-nut"; s: number; m: number; d: number }
  | { kind: "t-nut"; l: number; h: number; neck_w: number; neck_h: number };

/** One part of a fastener set at a mount hole, as drawn. */
export interface ViewFastenerPart {
  item: string;
  shape: FastenerShape;
  /** Where its own z = 0 is along the hole's axis, from the mount's plane, out of the bar. */
  at_mm: number;
  surface: Surface;
  /** A size it is drawn from is estimated, or its set is inferred: it is drawn hatched. */
  estimated?: true;
}

/**
 * The fastener set at each mount hole of a posed connector (`connectorFasteners` in display.ts),
 * or why none is drawn. A hole's frame is in its connector's (its pose's) frame: `origin` its
 * centre on the mount's plane, `z` out of the bar through the leg, `y` along the bar's groove.
 */
export type ViewConnectorFasteners =
  | {
      record: string;
      /** The system whose set it is, as the mount keys it. */
      system: string;
      /** The set is inferred (`fasteners_prov`), not read from a kit or an assembly page. */
      inferred?: true;
      holes: {
        mount: number;
        hole: number;
        origin: V3;
        y: V3;
        z: V3;
        parts: ViewFastenerPart[];
      }[];
    }
  | {
      record: string;
      /** Words for the hover and the inspector: why its fasteners aren't drawn. */
      none: string;
    };

export interface MeshInput {
  bars: Record<string, BarJson>;
  parts: Record<string, PartJson>;
  /** The butts' connectors, in the derived model's order. */
  connectors: readonly ConnectorJson[];
  display: {
    bars: Record<string, ViewBar>;
    sections: Record<string, ViewSection>;
    parts: Record<string, ViewPart>;
    fasteners: ViewFastener[];
    /**
     * What each connector item that has a drawing is drawn from, by full item id. A record's
     * `item` finds it, and its `neck_mm` says how much of a pin's neck to draw.
     */
    connectors: Record<string, ConnectorDrawing>;
    /**
     * The fastener sets at the posed connectors' mount holes, or why each has none drawn, in the
     * records' order: one entry for each posed record whose item has mount holes.
     */
    connectorFasteners: ViewConnectorFasteners[];
  };
}
