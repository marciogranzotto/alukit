import { compareIds } from "../ids.ts";
import { placeConnectors } from "./connectors.ts";
import type { Ctx } from "./context.ts";
import { coreTaps } from "./cores.ts";
import { Covers } from "./cover.ts";
import type { DerivedBar } from "./derive.ts";
import { duplicateOps } from "./duplicates.ts";
import { faceTaps } from "./face-taps.ts";
import { type GenOut, generateFaces } from "./fastenings.ts";
import { connectorHardware } from "./hardware.ts";
import { holesOnPiece } from "./on-piece.ts";
import { placeParts } from "./parts.ts";
import { layoutRails } from "./rails.ts";
import type { ButtSeats } from "./seats.ts";
import type {
  ButtFace,
  ButtHead,
  ConnectorInstance,
  DerivedPart,
  FaceResult,
  HardwareUse,
  PlacedRun,
  StackLayer,
  StockPiece,
} from "./types.ts";

/**
 * Stage 4, attach (design §5.1): on the trimmed bars of stage 3,
 *
 * 1. rail holes, from each rail's cut and how it is sold (§4.7);
 * 2. parts and part patterns, which may measure from cut ends and stand at rail holes (§4.7);
 * 3. face contacts, stations, fasteners and sleeves cut from bar stock, grips, and the holes a
 *    `bolt` or `screw` needs (§4.5);
 * 4. connectors' hardware sets by system and their machining (§3.4), a hole in a butting bar's
 *    side from a face no other member covers (X9);
 * 5. coincident machining: one op made twice at one place is an error (acceptance gap A8); so
 *    is a hole whose material is not all on its piece (review M3);
 * 6. last, for display only: where the connectors the butts count stand (bc), from all of the
 *    above. Nothing reads it.
 *
 * Generated machining is appended to each bar's `ops`, after the holes a person wrote, in a fixed
 * order: by connection id, then station. Nothing here moves a bar or changes a cut.
 */

export interface Attached {
  parts: Map<string, DerivedPart>;
  fastenings: Map<string, FaceResult>;
  pieces: StockPiece[];
  hardware: HardwareUse[];
  recipes: HardwareUse[];
  /** Per butt, its connector's screw heads, seated (F2b). */
  heads: ReadonlyMap<string, ButtHead[]>;
  /** The connectors the butts count, each with its pose or why it has none (bc). */
  connectors: ConnectorInstance[];
}

/** What stage 3 found at the butts, and which entities are context (X11). */
export interface AttachInput {
  stacks: ReadonlyMap<string, ReadonlyMap<string, readonly StackLayer[]>>;
  /** Each butting end's seat, and the face it bears on. */
  butts: ReadonlyMap<string, ButtSeats>;
  faces: ReadonlyMap<string, ReadonlyMap<string, ButtFace>>;
  context: ReadonlySet<string>;
}

export function attach(
  ctx: Ctx,
  bars: ReadonlyMap<string, DerivedBar>,
  runs: ReadonlyMap<string, PlacedRun>,
  { stacks, butts, faces, context }: AttachInput,
): Attached {
  layoutRails(ctx, bars);
  const parts = placeParts(ctx, bars, runs);
  const out: GenOut = {
    fastenings: new Map(),
    pieces: [],
    hardware: [],
    recipes: [],
    heads: new Map(),
    units: [],
  };
  generateFaces(ctx, bars, runs, parts, out);
  const covers = new Covers(ctx, bars, parts);
  connectorHardware(ctx, bars, out, stacks, covers);
  duplicateOps(ctx, bars);
  coreTaps(ctx, bars);
  faceTaps(ctx, bars);
  holesOnPiece(ctx, bars);
  const connectors = placeConnectors({
    ctx,
    bars,
    units: out.units,
    butts,
    faces,
    context,
    covers,
  });
  return {
    parts,
    fastenings: out.fastenings,
    pieces: [...out.pieces].sort((a, b) => compareIds(a.source, b.source)),
    hardware: out.hardware,
    recipes: out.recipes,
    heads: out.heads,
    connectors,
  };
}
