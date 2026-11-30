import type { Diagnostic } from "../diagnostics.ts";
import { compareIds } from "../ids.ts";
import type { ItemSource } from "../items.ts";
import { type Doc, parseProject } from "../project/parse.ts";
import type { Expr, Face, From } from "../project/schema.ts";
import { projectItems } from "../project-items/source.ts";
import type { V3 } from "../vec.ts";
import { attach } from "./attach.ts";
import { Ctx } from "./context.ts";
import { contextIds } from "./context-ids.ts";
import { resolveEnds } from "./ends.ts";
import { expandPatterns } from "./patterns.ts";
import { nodePoint, placeBar, placePivot, placeRun } from "./place.ts";
import { type ButtSeats, buttSeats } from "./seats.ts";
import type {
  BarLengths,
  ConnectorInstance,
  DerivedPart,
  EndFace,
  EndReport,
  FaceResult,
  HardwareUse,
  PlacedBar,
  PlacedPivot,
  PlacedRun,
  RailLayout,
  StockPiece,
} from "./types.ts";
import { applyVariant } from "./variant.ts";

/**
 * `derive(doc, items, { variant }) → Derived` (design §5): a pure function. Stage 1 applies the
 * variant (§4.10: the one named, else the document's default) and values params; then place
 * (points, frames, runs, pivots, pattern copies), ends (two sweeps, modifiers, lengths) and
 * attach (stage 4). It never throws on document content: problems are diagnostics, and an
 * entity that cannot resolve is left out while the rest derives (§5.1).
 */

/**
 * A hole on a bar (§4.4): one a person adds in `ops`, or one stage 4 generates (§5.1), valued:
 * along the axis from the named design point. A hole written from a cut end (`a.cut`, `b.cut`)
 * is resolved here to its place from that end's design point (review M3).
 */
export interface HoleOp {
  op: "hole";
  face: Face;
  from: "a" | "b";
  at: number;
  /** Across the face from its centre line, in §4.3's u (generated holes only). */
  across?: number;
  d?: number;
  thread?: string;
  depth?: number;
  csk?: { d: number; angle: number };
  cbore?: { d: number; depth: number };
  /** The connection that generated it. */
  by?: string;
  /**
   * A hole a person wrote: the reference it counts from and its distance from there, as written
   * (§4.4), so every message names it as the person does (re-check N3). A generated hole counts
   * from design point a, as `from` and `at` say.
   */
  written?: { from: From; at: number };
}

/**
 * A tapped hole in a bar's end, along its axis: a splice stud's, an end connector's (§5.1). At the
 * end's centre, or `off` it where the connector or splice gives a position (acceptance gap A8).
 */
export interface EndTapOp {
  op: "end-tap";
  from: "a" | "b";
  /** In the section's x and y, from its box centre; absent at the centre. */
  off?: readonly [number, number];
  thread: string;
  depth?: number;
  by: string;
}

/**
 * A hole into a bar's end face (acceptance gap A4): one a connector `requires` in the through bar
 * of a butt that bears on that end (§4.5, G17). It follows its fastener's axis (after acceptance
 * run 4): for a screw into a tap the connector makes in the butting end at the same position, the
 * butting bar's axis through that position, which enters the end face where it meets it; for
 * any other, the through bar's own axis, where the butting bar's centre line (or the line at a
 * position), moved by the spacer, meets the end face. `off` is the entry, from the section's box
 * centre in the section's x and y. Drilled `d` or tapped `thread`; `depth` along its axis, else
 * through to the other end face.
 */
export interface EndHoleOp {
  op: "end-hole";
  from: "a" | "b";
  /** The entry, in the section's x and y, from its box centre; absent at the centre. */
  off?: readonly [number, number];
  /**
   * A hole not along the bar's axis: where its axis leaves the other end face (through) or where
   * it ends (`depth`), in the same frame; and its angle to the entry face's normal, in degrees.
   * Both absent for a hole along the axis.
   */
  exit?: readonly [number, number];
  angle?: number;
  d?: number;
  thread?: string;
  depth?: number;
  by: string;
}

export type ResolvedOp = HoleOp | EndTapOp | EndHoleOp;

export interface DerivedBar {
  placed: PlacedBar;
  lengths: BarLengths;
  ends: { a: EndReport; b: EndReport };
  /** The holes a person wrote, then the machining stage 4 generates (§5.1). */
  ops: ResolvedOp[];
  /** A rail's hole layout (§4.7). */
  rail?: RailLayout;
  /** Context, not part of the build (gap X11): drawn and checked against, not cut or counted. */
  context?: true;
}

export interface Derived {
  /** The document the variant builds, parsed. */
  doc: Doc;
  /** The variant derived (§4.10); undefined for the document as written. */
  variant?: string;
  params: ReadonlyMap<string, number>;
  nodes: ReadonlyMap<string, V3>;
  /** Placed bars whose ends resolved, in id order. */
  bars: ReadonlyMap<string, DerivedBar>;
  runs: ReadonlyMap<string, PlacedRun>;
  pivots: ReadonlyMap<string, PlacedPivot>;
  faces: ReadonlyMap<string, EndFace>;
  /**
   * Per bar end (`b2.a`), the names of every provider that claims it (`c1`, `b2.ends.a.plane`),
   * whether or not its plane resolved: an end whose claim fails falls back to its default plane
   * (its `by` is the default) and is still claimed. What an end is joined by, for `autoConnect`,
   * the unconnected ends and their fix (E-UX-12).
   */
  claims: ReadonlyMap<string, readonly string[]>;
  /**
   * Per butt connection, each butting end's seat on the face it bears on (§4.5, after acceptance
   * run 4), in the order of its `ends`.
   */
  butts: ReadonlyMap<string, ButtSeats>;
  /** Parts, placed or counted only (§4.7), in id order. */
  parts: ReadonlyMap<string, DerivedPart>;
  /** Face connections' contacts and fastenings (§4.5), in id order. */
  fastenings: ReadonlyMap<string, FaceResult>;
  /** Fasteners and sleeves cut from bar stock (§4.5): the cut list nests them with the bars. */
  pieces: readonly StockPiece[];
  /** Every counted item that is not a bar or a part: connectors, fastener sets, stacks (§5.4). */
  hardware: readonly HardwareUse[];
  /**
   * The joint recipes the connections use (§3.4, acceptance gap A2): connectors with no body,
   * whose fasteners and machining are in `hardware`, `pieces` and the bars' ops. Not bought.
   */
  recipes: readonly HardwareUse[];
  /**
   * The connectors with a body that the butts count, each with its pose or why it has none, by
   * connection id and then in each one's own order (bc; `connectors.ts`). For display only:
   * nothing here reads them.
   */
  connectors: readonly ConnectorInstance[];
  /**
   * What is context, not part of the build (gap X11): the bars and placed parts marked so, and
   * the connections whose every member is (`context-ids.ts`). Each is flagged where it is
   * derived too (a bar, a part, a face connection's result, the hardware, pieces and recipes
   * a context connection brings), so the outputs about what is built and bought leave it out.
   */
  context: ReadonlySet<string>;
  diagnostics: Diagnostic[];
}

function sortedKeys<T>(m: ReadonlyMap<string, T>): string[] {
  return [...m.keys()].sort(compareIds);
}

export interface DeriveOptions {
  /** The variant to derive; absent: the document's default variant, if it names one. */
  variant?: string;
}

export function derive(raw: unknown, items: ItemSource, opts: DeriveOptions = {}): Derived {
  // Stage 1: the variant (§4.10) and the document it builds; the items it reads, the catalogs'
  // and the document's own (§4.8); then params in dependency order.
  const v = applyVariant(raw, items, opts.variant);
  const parsed = parseProject(v.raw);
  const own = projectItems(items, parsed.doc);
  const ctx = new Ctx(parsed.doc, own.source);
  for (const d of parsed.diagnostics) ctx.d.add(d);
  for (const d of own.diagnostics) ctx.d.add(d);
  for (const d of v.diagnostics) ctx.d.add(d);

  const params = ctx.allParams();

  // Stage 2: pattern copies, then everything placed in id order (each resolves its own
  // dependencies first). What is context follows from the expanded entities (X11).
  expandPatterns(ctx);
  const context = contextIds(ctx);
  const flag = (id: string) => (context.has(id) ? { context: true as const } : {});
  const nodes = new Map<string, V3>();
  for (const id of sortedKeys(ctx.nodes)) {
    const v = nodePoint(ctx, id);
    if (v) nodes.set(id, v);
  }
  const placed = new Map<string, PlacedBar>();
  for (const id of sortedKeys(ctx.bars)) {
    const b = placeBar(ctx, id);
    if (b) placed.set(id, b);
  }
  const runs = new Map<string, PlacedRun>();
  for (const id of Object.keys(ctx.doc.runs).sort(compareIds)) {
    const r = placeRun(ctx, id);
    if (r) runs.set(id, r);
  }
  const pivots = new Map<string, PlacedPivot>();
  for (const id of sortedKeys(ctx.conns)) {
    if (ctx.conns.get(id)?.spec.type !== "pivot") continue;
    const p = placePivot(ctx, id);
    if (p) pivots.set(id, p);
  }
  checkFaceRefs(ctx);

  // Stage 3: end planes in two sweeps, then lengths.
  const s3 = resolveEnds(ctx, placed);
  const bars = new Map<string, DerivedBar>();
  for (const [id, pb] of placed) {
    const l = s3.lengths.get(id);
    if (l) bars.set(id, { placed: pb, ...l, ops: resolveOps(ctx, id, l.lengths), ...flag(id) });
  }
  // Last, each butt's end faces on the faces they bear on, on the trimmed bars.
  const butts = buttSeats(ctx, bars, s3.seats);

  // Stage 4: rail holes, parts, face contacts and fastenings, generated machining, hardware.
  const gen = attach(ctx, bars, runs, { stacks: s3.stacks, butts, faces: s3.seats, context });
  // Each butt's connector screw heads, seated in stage 4, join its end seats (F2b).
  for (const [id, heads] of gen.heads) {
    const seats = butts.get(id);
    if (seats) butts.set(id, { ...seats, heads });
  }

  // What context brings is flagged where it is derived (X11): its parts and face connections,
  // and the hardware, pieces and recipes of its connections (a piece `c1.f1` is c1's).
  const marked = <T extends object>(x: T, id: string): T =>
    context.has(id) ? { ...x, context: true as const } : x;
  const parts = new Map([...gen.parts].map(([id, p]) => [id, p.placed ? marked(p, id) : p]));
  const fastenings = new Map([...gen.fastenings].map(([id, f]) => [id, marked(f, id)]));
  const pieces = gen.pieces.map((p) => marked(p, p.source.replace(/\.[fs]\d+$/, "")));
  const uses = (hw: readonly HardwareUse[]) => hw.map((h) => marked(h, h.source));

  return {
    doc: ctx.doc,
    ...(v.variant !== undefined ? { variant: v.variant } : {}),
    params,
    nodes,
    bars,
    runs,
    pivots,
    faces: s3.faces,
    claims: s3.claims,
    butts,
    parts,
    fastenings,
    pieces,
    hardware: uses(gen.hardware),
    recipes: uses(gen.recipes),
    connectors: gen.connectors,
    context,
    diagnostics: ctx.d.sorted(),
  };
}

/**
 * The holes a person wrote, valued. One counted from a cut end (`a.cut`, `b.cut`: from the end's
 * long point, where the cut list and the shop measure from, review M3) is resolved to its place
 * along the axis from the same end's design point, as every op is held: end a's long point lies
 * `la` from design point a, end b's `lb`.
 */
function resolveOps(ctx: Ctx, id: string, l: BarLengths): ResolvedOp[] {
  const ops = ctx.bars.get(id)?.spec.ops ?? [];
  const out: ResolvedOp[] = [];
  ops.forEach((op, i) => {
    const f = `ops[${i}]`;
    const n = (x: Expr | undefined, name: string) =>
      x === undefined ? undefined : ctx.num(id, `${f}/${name}`, x);
    const written = n(op.at_mm, "at_mm");
    if (written === undefined) return;
    const from = op.from ?? "a";
    const end = from === "a" || from === "a.cut" ? "a" : "b";
    const at =
      from === "a.cut" ? l.la + written : from === "b.cut" ? l.len - l.lb + written : written;
    const d = n(op.d_mm, "d_mm");
    const depth = n(op.depth_mm, "depth_mm");
    const csk = op.csk && {
      d: n(op.csk.d_mm, "csk/d_mm"),
      angle: n(op.csk.angle_deg, "csk/angle_deg"),
    };
    const cbore = op.cbore && {
      d: n(op.cbore.d_mm, "cbore/d_mm"),
      depth: n(op.cbore.depth_mm, "cbore/depth_mm"),
    };
    out.push({
      op: "hole",
      face: op.face,
      from: end,
      at,
      ...(d !== undefined ? { d } : {}),
      ...(op.thread ? { thread: op.thread } : {}),
      ...(depth !== undefined ? { depth } : {}),
      ...(csk?.d !== undefined && csk.angle !== undefined
        ? { csk: { d: csk.d, angle: csk.angle } }
        : {}),
      ...(cbore?.d !== undefined && cbore.depth !== undefined
        ? { cbore: { d: cbore.d, depth: cbore.depth } }
        : {}),
      written: { from, at: written },
    });
  });
  return out;
}

/** A face connection never changes a cut (§4.5); its layers must still exist. */
function checkFaceRefs(ctx: Ctx): void {
  for (const id of sortedKeys(ctx.conns)) {
    const spec = ctx.conns.get(id)?.spec;
    if (spec?.type !== "face") continue;
    for (const layer of spec.bars) {
      const known = layer.startsWith("r")
        ? Object.hasOwn(ctx.doc.runs, layer)
        : layer.startsWith("p")
          ? ctx.parts.has(layer)
          : ctx.bars.has(layer);
      if (!known) ctx.d.error("ref", id, `bars: no ${layer}`, { field: "bars", refs: [layer] });
    }
  }
}
