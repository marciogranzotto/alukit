import type { ConnectorItem, FastenerItem } from "#catalog/schema/items.ts";
import { surfaceOf } from "#catalog/schema/surface.ts";
import { isValuedObject, num } from "#catalog/schema/valued.ts";
import type { ConnectorDrawing, ConnectorDrill } from "#core/connector-shape.ts";
import type { Derived } from "#core/derive/derive.ts";
import { refIn as fullRef, mountSets } from "#core/derive/mount-sets.ts";
import type { ConnectorInstance } from "#core/derive/types.ts";
import type { ItemSource } from "#core/items.ts";
import { QUANTUM, quantize } from "#core/quantum.ts";
import { threadDiameter } from "#core/threads.ts";
import { cross, dot, neg, unit, type V3 } from "#core/vec.ts";
import type { FastenerShape, ViewConnectorFasteners, ViewFastenerPart } from "./model.ts";

/**
 * The fastener sets at a butt's connectors' mount holes, as the view and the GLB draw them
 * (design §8, "How they look"; 2026-12-07). For each posed connector whose item has mount holes:
 * at each hole, the set its mount keys by the joint's system, the one hardware counts
 * (`mountSets`), stacked from the bar's groove out through the leg, or the words that say why none
 * is drawn. Every size is its item's own, a standard's row filled in where its item cites one
 * (§3.3), and none is made up: a part with a size missing draws no set at that connector.
 *
 * How a set is stacked, as the vendor's kits assemble them (docs/notes/real-connectors.md):
 *
 * - **A hammer screw** sits under the groove's lips, its head's bearing face against their
 *   underside, so `lip` below the bar's face; its neck and shank rise through the slot and the
 *   leg. Its washers lie on the leg in the set's order, and its nut on them.
 * - **A screw** comes from above: its washers on the leg in the set's order, its head on them. Its
 *   T-nut bears on the lips' underside from below, or its hex nut, in a groove that holds one, has
 *   its top there.
 *
 * Any other set (a sleeve, two screws, a screw and a hammer screw) is not stacked, and says so.
 * Nothing here works out where a connector stands: each hole is placed from its record's pose and
 * its item's mount, and the bar under it is the one its leg bears on (the base on the through bar,
 * the standing leg on the butting end's: `src/core/derive/connectors.ts`). Pure, no three.js.
 */

type Posed = Exclude<ConnectorInstance, { status: "unplaced" }>;
type Entry = NonNullable<NonNullable<ConnectorItem["mounts"]>[number]["fasteners"]>[string][number];

/** The fastener sets of each posed connector with mount holes, in the records' order. */
export function connectorFasteners(
  derived: Pick<Derived, "connectors" | "bars" | "butts">,
  source: ItemSource,
  drawings: Readonly<Record<string, ConnectorDrawing>>,
): ViewConnectorFasteners[] {
  const out: ViewConnectorFasteners[] = [];
  for (const r of derived.connectors) {
    if (r.status === "unplaced") continue;
    const drawing = drawings[r.item];
    const found = source.item(r.item);
    if (!drawing || !found.ok || found.item.kind !== "connector") continue;
    const item = found.item as ConnectorItem;
    if (!(item.mounts ?? []).some((m) => (m.holes ?? []).length > 0)) continue;
    // A pin's mounts hold its neck in its bars; it has no screws of its own to stack.
    if (drawing.shape.kind === "pin") continue;
    out.push(setsAt(r, item, drawing, derived, source));
  }
  return out;
}

const none = (record: string, why: string): ViewConnectorFasteners => ({ record, none: why });

function setsAt(
  r: Posed,
  item: ConnectorItem,
  drawing: ConnectorDrawing,
  derived: Pick<Derived, "bars" | "butts">,
  source: ItemSource,
): ViewConnectorFasteners {
  const code = item.code ?? (r.item.split(":")[1] as string);
  if (drawing.shape.kind !== "angle") {
    return none(
      r.id,
      "its fasteners aren't drawn: only its box is known, not its legs, on which their heads and nuts sit",
    );
  }
  const seats = derived.butts.get(r.connection)?.ends ?? [];
  const barOf = (end: string) => derived.bars.get(end.split(".")[0] as string);
  const onBar = (end: string) => {
    const on = seats.find((s) => s.end === end)?.on ?? "";
    return derived.bars.get(on.split(" ")[0] as string);
  };
  const through = onBar(r.end);
  const butting = barOf(r.end);
  if (!through || !butting) {
    return none(r.id, "its fasteners aren't drawn: it doesn't stand on two bars' grooves");
  }
  const home = r.item.split(":")[0] as string;
  const fits = item.fits.map((s) => fullRef(s, home));
  const joined = [through, ...seats.map((s) => barOf(s.end))].filter((b) => b !== undefined);
  const systems = [
    ...new Set(
      joined
        .map((b) => b.placed.item.system)
        .filter((s): s is string => s !== undefined && fits.includes(s)),
    ),
  ];
  const sets = mountSets(item, home, systems);
  const local = (s: string) => s.split(":")[1] ?? s;
  const named = systems.map(local).join(" or ") || "its bars' systems";
  const holes: Extract<ViewConnectorFasteners, { holes: unknown }>["holes"] = [];
  let system: string | undefined;
  let inferred = false;
  // A hole the drawn leg has no flat face for is not cut (`connectorHoleProblems`): no set there,
  // and so none at all, since a bracket held at one hole but not another is not as built.
  const drills = drawing.shape.drills;
  for (const [m, mount] of (item.mounts ?? []).entries()) {
    for (const h of (mount.holes ?? []).keys()) {
      if (drills.some((d) => d.mount === m && d.hole === h)) continue;
      return none(
        r.id,
        `no screws drawn: mounts/${m}/holes/${h} lies off its leg's flat face as drawn, so it isn't cut`,
      );
    }
  }
  for (const d of drills) {
    const mount = item.mounts?.[d.mount];
    const set = sets[d.mount];
    if (!mount || !set) {
      const has = Object.keys(mount?.fasteners ?? {}).length > 0;
      return none(
        r.id,
        has
          ? `no screws drawn: the catalog gives ${code} no fastener set for ${named}`
          : `no screws drawn: the catalog gives ${code} no fastener sets`,
      );
    }
    system = set.system;
    if (mount.fasteners_prov?.[set.key]?.src === "est") inferred = true;
    // The base bears on the through bar, the standing leg on the butting end's (connectors.ts).
    const bar = d.axis === "z" ? through : butting;
    const z = neg(mount.plane.normal as V3);
    const hole = mount.holes?.[d.hole];
    if (!hole) return none(r.id, "its fasteners aren't drawn: a hole of its mount is missing");
    const lip = lipUnder(bar, r.pose, z);
    if (typeof lip === "string") return none(r.id, `no screws drawn: ${lip}`);
    // Along the groove: the bar's axis, in the connector's frame, square to the hole's axis.
    const t = bar.placed.frame.t;
    const along = [dot(t, r.pose.x), dot(t, r.pose.y), dot(t, r.pose.z)] as V3;
    const y = unit(cross(z, cross(along, z)));
    if (!y) return none(r.id, `no screws drawn: ${bar.placed.id}'s groove runs along the hole`);
    const parts = stack(set.entries, home, source, d, lip, inferred);
    if (typeof parts === "string") return none(r.id, `no screws drawn: ${parts}`);
    holes.push({ mount: d.mount, hole: d.hole, origin: hole.at_mm as V3, y, z, parts });
  }
  if (system === undefined) return none(r.id, `no screws drawn: ${code} has no mount holes`);
  return { record: r.id, system: local(system), ...(inferred ? { inferred: true } : {}), holes };
}

/**
 * The lip of the bar's groove under a leg: the face whose outward normal is the hole's axis out of
 * the bar, and the lip its grooves give there. Words when it has no groove, or grooves whose lips
 * differ, or none whose lip is known.
 */
function lipUnder(
  bar: NonNullable<ReturnType<Pick<Derived, "bars">["bars"]["get"]>>,
  pose: Posed["pose"],
  z: V3,
): number | string {
  const out: V3 = [
    pose.x[0] * z[0] + pose.y[0] * z[1] + pose.z[0] * z[2],
    pose.x[1] * z[0] + pose.y[1] * z[1] + pose.z[1] * z[2],
    pose.x[2] * z[0] + pose.y[2] * z[1] + pose.z[2] * z[2],
  ];
  const { x, y } = bar.placed.frame;
  const faces = [
    ["+x", x],
    ["-x", neg(x)],
    ["+y", y],
    ["-y", neg(y)],
  ] as const;
  const face = faces.find(([, n]) => dot(n, out) > 1 - 1e-6)?.[0];
  const id = bar.placed.id;
  if (!face) return `the leg on ${id} lies on none of its sides`;
  const lips = [
    ...new Set(bar.placed.item.grooves.filter((g) => g.face === face).map((g) => g.lip_mm)),
  ];
  if (lips.length === 0) return `${id}'s face ${face} has no groove`;
  if (lips.length > 1) return `the grooves of ${id}'s face ${face} have lips of different depths`;
  const lip = lips[0];
  if (lip === undefined) return `the groove type of ${id}'s face ${face} is unknown, so its lip is`;
  return lip;
}

/** A fastener item of a set, with its full id, or the words that say what is wrong with it. */
type Part = { id: string; item: FastenerItem; qty: number };

/**
 * A set's parts stacked at one hole (the file's comment), each where its own z = 0 lies along the
 * hole's axis, or the words that say why the set can't be stacked.
 */
function stack(
  entries: readonly Entry[],
  home: string,
  source: ItemSource,
  d: ConnectorDrill,
  lip: number,
  inferred: boolean,
): ViewFastenerPart[] | string {
  const parts: Part[] = [];
  for (const e of entries) {
    if ("inside" in e) return "its set puts a sleeve in the through bar, which isn't drawn";
    const id = fullRef(e.item, home);
    const found = source.item(id);
    if (!found.ok || found.item.kind !== "fastener") return `${e.item} in its set is no fastener`;
    parts.push({ id, item: found.item as FastenerItem, qty: e.qty });
  }
  const of = (...kinds: FastenerItem["subtype"][]) =>
    parts.filter((p) => kinds.includes(p.item.subtype));
  const hammers = of("hammer-screw");
  const screws = of("screw", "bolt");
  const washers = of("washer");
  const nuts = of("nut");
  const tnuts = of("t-nut");
  const known = hammers.length + screws.length + washers.length + nuts.length + tnuts.length;
  if (known !== parts.length) {
    const other = parts.find(
      (p) => !["hammer-screw", "screw", "bolt", "washer", "nut", "t-nut"].includes(p.item.subtype),
    );
    return `its set's ${other?.id ?? "part"} is a ${other?.item.subtype ?? "part"}, which isn't drawn`;
  }
  const leg = d.to - d.from;
  const out: ViewFastenerPart[] = [];
  const add = (p: Part, made: Made, at: number) => {
    const estimated = made.estimated || inferred;
    out.push({
      item: p.id,
      shape: made.shape,
      at_mm: quantize(at, QUANTUM.len_mm),
      surface: surfaceOf(p.item).is,
      ...(estimated ? { estimated: true } : {}),
    });
  };
  /** Washers on the leg in the set's order, each as many times as its set says: where they end. */
  const onLeg = (): number | string => {
    let u = leg;
    for (const w of washers) {
      const made = washerShape(w);
      if (typeof made === "string") return made;
      for (let i = 0; i < w.qty; i++) {
        add(w, made, u);
        u += made.shape.kind === "washer" ? made.shape.h : 0;
      }
    }
    return u;
  };
  const single = (p: Part) =>
    p.qty === 1 ? undefined : `its set has ${p.qty} of ${p.id} at each hole`;
  if (hammers.length === 1 && screws.length === 0 && tnuts.length === 0) {
    const h = hammers[0] as Part;
    const many = single(h);
    if (many) return many;
    const head = hammerShape(h);
    if (typeof head === "string") return head;
    add(h, head, -lip);
    let u = onLeg();
    if (typeof u === "string") return u;
    for (const n of nuts) {
      const made = nutShape(n);
      if (typeof made === "string") return made;
      for (let i = 0; i < n.qty; i++) {
        add(n, made, u);
        u += made.shape.kind === "hex-nut" ? made.shape.m : 0;
      }
    }
    return out;
  }
  if (screws.length === 1 && hammers.length === 0 && nuts.length + tnuts.length === 1) {
    const s = screws[0] as Part;
    const many = single(s);
    if (many) return many;
    const head = screwShape(s);
    if (typeof head === "string") return head;
    const below = (tnuts[0] ?? nuts[0]) as Part;
    const twice = single(below);
    if (twice) return twice;
    const u = onLeg();
    if (typeof u === "string") return u;
    add(s, head, u);
    if (tnuts.length === 1) {
      const made = tnutShape(below);
      if (typeof made === "string") return made;
      add(below, made, -lip);
    } else {
      const made = nutShape(below);
      if (typeof made === "string") return made;
      add(below, made, -lip - (made.shape.kind === "hex-nut" ? made.shape.m : 0));
    }
    return out;
  }
  return "its set isn't a screw with its nut, or a hammer screw with its nut, which are what is drawn";
}

/** A part's shape, and whether a size it uses is estimated. */
interface Made {
  shape: FastenerShape;
  estimated: boolean;
}

/** The named sizes of a part, or the words that say which it lacks. */
function sizes<K extends string>(
  p: Part,
  keys: readonly K[],
  what: string,
): { v: Record<K, number>; estimated: boolean } | string {
  const dims = p.item.dims ?? {};
  const missing = keys.filter((k) => dims[k] === undefined);
  if (missing.length > 0) return `${p.id} gives no ${what}`;
  const v = Object.fromEntries(keys.map((k) => [k, num(dims[k] as never)])) as Record<K, number>;
  const estimated = keys.some((k) => {
    const x = dims[k];
    return isValuedObject(x) && x.src === "est";
  });
  return { v, estimated };
}

/** A part's thread's diameter, or the words that say it has none. */
function bore(p: Part): number | string {
  const d = p.item.thread ? threadDiameter(p.item.thread) : undefined;
  return d ?? `${p.id} gives no metric thread`;
}

function hammerShape(p: Part): Made | string {
  const s = sizes(p, ["head_l_mm", "head_w_mm", "k_mm", "neck_h_mm", "neck_w_mm"], "head sizes");
  if (typeof s === "string") return s;
  const d = bore(p);
  if (typeof d === "string") return d;
  if (p.item.length_mm === undefined) return `${p.id} gives no length`;
  const { head_l_mm: L, head_w_mm: W, k_mm: k, neck_h_mm: nh, neck_w_mm: nw } = s.v;
  if (!(k > nh)) return `${p.id}'s head is no taller than its neck`;
  return {
    shape: {
      kind: "hammer-screw",
      head_l: L,
      head_w: W,
      head_h: k - nh,
      neck_w: nw,
      neck_h: nh,
      d,
      len: num(p.item.length_mm),
    },
    estimated: s.estimated,
  };
}

/** A screw drawn with a round head: a socket cap screw's, or a low head's (ISO 4762, DIN 7984). */
function screwShape(p: Part): Made | string {
  const standard = p.item.standard?.id ?? p.item.head ?? "";
  if (/7380/.test(standard)) return `${p.id}'s button head isn't drawn`;
  if (/4017|4014|933|931/.test(standard)) return `${p.id}'s hexagon head isn't drawn`;
  const s = sizes(p, ["dk_mm", "k_mm"], "head diameter and height");
  if (typeof s === "string") return s;
  const d = bore(p);
  if (typeof d === "string") return d;
  if (p.item.length_mm === undefined) return `${p.id} gives no length`;
  const estimated = s.estimated || p.item.standard?.src === "est";
  return {
    shape: { kind: "socket-screw", dk: s.v.dk_mm, k: s.v.k_mm, d, len: num(p.item.length_mm) },
    estimated,
  };
}

function washerShape(p: Part): Made | string {
  const s = sizes(p, ["d1_mm", "d2_mm", "h_mm"], "inside and outside diameters and thickness");
  if (typeof s === "string") return s;
  const { d1_mm: d1, d2_mm: d2, h_mm: h } = s.v;
  if (!(d2 > d1)) return `${p.id}'s outside diameter isn't more than its inside one`;
  return { shape: { kind: "washer", d1, d2, h }, estimated: s.estimated };
}

function nutShape(p: Part): Made | string {
  const s = sizes(p, ["s_mm", "m_mm"], "width across flats and height");
  if (typeof s === "string") return s;
  const d = bore(p);
  if (typeof d === "string") return d;
  return { shape: { kind: "hex-nut", s: s.v.s_mm, m: s.v.m_mm, d }, estimated: s.estimated };
}

function tnutShape(p: Part): Made | string {
  const s = sizes(p, ["l_mm", "h_mm", "neck_w_mm", "neck_h_mm"], "body and neck sizes");
  if (typeof s === "string") return s;
  const { l_mm: l, h_mm: h, neck_w_mm: nw, neck_h_mm: nh } = s.v;
  if (!(h > nh)) return `${p.id}'s body is no taller than its neck`;
  return { shape: { kind: "t-nut", l, h, neck_w: nw, neck_h: nh }, estimated: s.estimated };
}
