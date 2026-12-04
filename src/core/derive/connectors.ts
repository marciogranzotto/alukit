import type { ConnectorItem } from "#catalog/schema/items.ts";
import { num } from "#catalog/schema/valued.ts";
import { type ConnectorFidelity, connectorDrawing, cornerPlanes } from "../connector-shape.ts";
import { compareIds } from "../ids.ts";
import type { ButtConn, ConnectorSide, Face } from "../project/schema.ts";
import { TOL } from "../tolerances.ts";
import { addScaled, angleDeg, cross, dot, neg, scale, sub, type V3 } from "../vec.ts";
import { BoxIndex } from "./connector-index.ts";
import { type Choice, choosePlaces, type PlaceState } from "./connector-rounds.ts";
import type { Ctx } from "./context.ts";
import { boxOf, boxPrism, goesInto, type Prism } from "./convex.ts";
import type { Covers, MemberBox } from "./cover.ts";
import type { DerivedBar } from "./derive.ts";
import { samePlace } from "./hardware.ts";
import { centreLine, faceLocal, facePlane, onBar } from "./place.ts";
import type { ButtSeats } from "./seats.ts";
import type {
  ButtFace,
  ConnectorChoice,
  ConnectorInstance,
  ConnectorPose,
  ConnectorReason,
  ConnectorSidePlace,
  ConnectorUnit,
} from "./types.ts";

/**
 * Where the connectors with a body that the butts count stand, or why one has no pose (bc;
 * docs/notes/butt-connectors-3d-plan.md §2). For display only, at the end of stage 4: it reads the
 * trimmed bars, the members, the butts' seats and what `hardware.ts` counts, and changes none of
 * them. It works only from an item's own mounts, holes, box and head, never from its subtype, and
 * reads nothing from `src/mesh` or `src/ui`.
 *
 * - **A corner** has two mounts, facing −z and −x, every hole on its own mount's plane, and a box.
 *   Each leg is fixed in its own bar's grooves, so it must fit both bars' systems. Its base bears
 *   on the face the butt's end bears on, and its standing leg on a side of the butting bar that
 *   faces along the through bar. Grooves set where it stands across that side; each hole must be
 *   on its bar, and no member may go into its pads (`corner`). `connector-rounds.ts` chooses
 *   between the places it could take.
 * - **A pin** has a head of its own, and stands where derive seated it (`pin`).
 * - Anything else has a reason and no pose.
 *
 * A person's choice of side (`connector_sides`, bc 7) is checked here too. An entry that can't be
 * used isn't, and the rule chooses as if it weren't there. The exception is chosen places that meet
 * each other: none of those is drawn. On the template, an error says so, on the entry, its end or
 * the whole field, unless an error on the butt already explains it. A pattern's copies report none.
 */

/** How far past a face a bracket's legs are read, to find what stands in their way (bc 4). */
const PAD = 0.1;
/** Planes that must agree exactly, but for rounding (as `cornerPlanes` reads them). */
const EXACT = 1e-9;
/** A bracket's sides are tried in this order (§2.3). */
const SIDES = ["+y", "-y", "+x", "-x"] as const;

export interface PlacementInput {
  ctx: Ctx;
  bars: ReadonlyMap<string, DerivedBar>;
  /** What the butts count, by connection id, then in each one's own order. */
  units: readonly ConnectorUnit[];
  /** Each butt's end seats, and the face each butting end bears on. */
  butts: ReadonlyMap<string, ButtSeats>;
  faces: ReadonlyMap<string, ReadonlyMap<string, ButtFace>>;
  context: ReadonlySet<string>;
  covers: Covers;
}

/** Words for a record or an error, and the entities they name. */
interface Words {
  text: string;
  refs: readonly string[];
}

/** Why a connector has no pose. */
interface Refused extends Words {
  reason: ConnectorReason;
}

/** A hole's centre on its mount's plane (y, and x on the base or z on the standing leg), and radius. */
interface MountHole {
  y: number;
  at: number;
  r: number;
}

interface Corner {
  x0: number;
  z0: number;
  box: readonly [V3, V3];
  base: readonly MountHole[];
  stand: readonly MountHole[];
}

type Kind = { kind: "corner"; corner: Corner } | { kind: "pin" } | { kind: "none"; text: string };

interface Item {
  kind: Kind;
  fidelity: ConnectorFidelity;
}

/** A face of a bar's box: its plane, §4.3's u, and its centre and groove lines beside point A. */
interface BarFace {
  p: V3;
  n: V3;
  u: V3;
  centre: V3;
  grooves: readonly V3[];
}

/** A square joint: the butting bar K on face F of T, and where K's centre line meets it. */
interface Joint {
  K: DerivedBar;
  T: DerivedBar;
  F: BarFace;
  /** Along each bar's axis from its design point A, beside the joint. */
  sK: number;
  sT: number;
}

/** A bracket's body at a pose: its pads, its box, and the world box round them all. */
interface Shape {
  pads: readonly Prism[];
  body: Prism;
  lo: V3;
  hi: V3;
}

/** A place a bracket could take: its side, its pose, its body, and the members its box reaches. */
interface Place extends Shape {
  group: number;
  side: ConnectorSidePlace;
  pose: ConnectorPose;
  reaches: readonly string[];
}

/** A side that faces along the through bar: its places' numbers, or why it has none. */
interface Side {
  face: Face;
  places: number[];
  fails?: Words;
}

/** One butt's own brackets at one butting end. */
interface Group {
  unit: ConnectorUnit;
  places: number[];
  sides: Side[];
  /** With no side that faces along the through bar, why (`turned`). */
  turned?: Words;
  /** Its valid choices: each one's place, and its index in the saved list. */
  chosen: Map<number, number>;
}

/** A record before its number, with the place it stands at when it is a bracket. */
type Body<T = ConnectorInstance> = T extends unknown ? Omit<T, "id"> : never;
interface Draft {
  body: Body;
  place?: number;
}

/**
 * Whether a group has several places on a face, blocked ones included, so that the face alone
 * doesn't say which. Reading a saved side, listing the choices and naming a place all ask this.
 */
function several(g: Group, face: Face): boolean {
  return (g.sides.find((s) => s.face === face)?.places.length ?? 0) > 1;
}

const mm = (x: number) => (Math.abs(x) < 0.005 ? 0 : x).toFixed(2);

/** Clauses as one sentence: `a`, `a, and b`, `a, b, and c`. */
function clauses(xs: readonly string[]): string {
  return xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")}, and ${xs.at(-1)}`;
}

/** `b3`, `b3 and b7`, `b3, b7 and b9`. */
function listed(xs: readonly string[]): string {
  return xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;
}

/**
 * Codes of the errors on a butting end that leave it on its default plane, whatever the joint's
 * other ends do. An end face that can't be read (`chain`, `ref`) fails at every end of its joint.
 */
const END_ERRORS: ReadonlySet<string> = new Set(["two-providers", "angled-end", "plane"]);

const sorted = (ids: Iterable<string>) => [...new Set(ids)].sort(compareIds);
const barOf = (end: string) => end.slice(0, end.lastIndexOf("."));

/** Where a unit stands at its end, in words: ` (20.00, 20.00)`, or nothing at its centre. */
function atText(u: ConnectorUnit): string {
  const [x, y] = u.at ?? [0, 0];
  return mm(x) === "0.00" && mm(y) === "0.00" ? "" : ` (${mm(x)}, ${mm(y)})`;
}

export function placeConnectors(input: PlacementInput): ConnectorInstance[] {
  // A butt with no connector has no unit, but a side named on it is still an error. An empty field
  // names none, so it is the same as no field.
  const named = [...input.ctx.conns].flatMap(([id, { spec, copy }]) =>
    spec.type === "butt" && Object.keys(spec.connector_sides ?? {}).length > 0 && !copy
      ? [{ id, spec }]
      : [],
  );
  if (input.units.length === 0 && named.length === 0) return [];
  return new Placement(input).run(named);
}

class Placement {
  private readonly in: PlacementInput;
  private readonly items = new Map<string, Item>();
  private readonly faces = new Map<DerivedBar, Map<Face, BarFace>>();
  private readonly joints = new Map<string, Joint | Refused>();
  private readonly groups: Group[] = [];
  private readonly places: Place[] = [];
  /** The members, and where they are: made when a first bracket has a place to check. */
  private members: { list: readonly MemberBox[]; index: BoxIndex } | undefined;

  constructor(input: PlacementInput) {
    this.in = input;
  }

  run(named: readonly { id: string; spec: ButtConn }[]): ConnectorInstance[] {
    for (const { id, spec } of named) this.checkField(id, spec);
    const pins = this.pinsByPlace();
    // What becomes of each unit, in order: a group's brackets wait for the rule.
    const seen = new Set<string>();
    const outcomes = this.in.units.map((u): Group | Draft[] => {
      const first = !u.at && !seen.has(`${u.connection} ${u.end}`);
      if (first) seen.add(`${u.connection} ${u.end}`);
      const sides = first ? this.sidesOf(u) : undefined;
      const refused = this.refusal(u);
      if (refused) {
        if (sides) this.sidesUnused(u, refused);
        return this.repeat(u, refused);
      }
      const joint = this.joint(u) as Joint;
      const kind = this.item(u.item).kind;
      if (kind.kind !== "corner") return this.pin(u, joint, pins);
      const group = this.corner(u, joint, kind.corner);
      this.groups.push(group);
      for (const [i, entry] of (sides ?? []).entries()) this.choose(group, joint, entry, i);
      return group;
    });
    const near = this.nearPlaces();
    const choice = choosePlaces(
      this.groups.map((g) => ({ qty: g.unit.qty, places: g.places, chosen: [...g.chosen.keys()] })),
      near.meets,
      this.places.map((p) => p.reaches.length > 0),
    );
    const number = new Map(this.groups.map((g, i) => [g, i]));
    const drafts = outcomes.flatMap((o) =>
      Array.isArray(o) ? o : this.brackets(o, number.get(o) as number, choice, near.meets),
    );
    return this.numbered(drafts, near.pairs);
  }

  // -------------------------------------------------------------------------------------------
  // Items

  private item(id: string): Item {
    let it = this.items.get(id);
    if (!it) {
      const found = this.in.ctx.items.item(id);
      const item = found.ok && found.item.kind === "connector" ? found.item : undefined;
      it = item
        ? { kind: kindOf(id, item), fidelity: connectorDrawing(item)?.fidelity ?? "none" }
        : { kind: { kind: "none", text: `${id} is no connector` }, fidelity: "none" };
      this.items.set(id, it);
    }
    return it;
  }

  // -------------------------------------------------------------------------------------------
  // Joints

  /** The first reason a connector has no pose, whatever its kind (§2.1); undefined for none. */
  private refusal(u: ConnectorUnit): Refused | undefined {
    const { kind } = this.item(u.item);
    if (kind.kind === "none") return { reason: "no-rule", text: kind.text, refs: [] };
    if (kind.kind === "corner" && u.at) {
      return {
        reason: "no-rule",
        text: `${u.item} is a corner bracket in a fastener set, and only a butt's own connector is given a side`,
        refs: [],
      };
    }
    const spec = this.spec(u);
    const bar = barOf(u.end);
    const face = this.in.faces.get(u.connection)?.get(u.end);
    const seated = this.in.butts.get(u.connection)?.ends.some((e) => e.end === u.end);
    if (!face || !seated) {
      return {
        reason: "unresolved",
        text: `${u.end} has no face to bear on, and Problems says why`,
        refs: [bar],
      };
    }
    // What the joint is through, whether or not a stack lies on it.
    if (typeof spec.through !== "string") {
      return {
        reason: "body",
        text: `the joint is through ${spec.through.body}, a body, which has no grooves`,
        refs: [],
      };
    }
    if (spec.through.includes(".")) {
      return {
        reason: "end-face",
        text: `the joint is through ${spec.through}, a bar's end, which has no grooves`,
        refs: [barOf(spec.through)],
      };
    }
    // Derive judges whether each bar is held, and a through bar can be held without its grooves. A
    // corner's legs use both bars' grooves, so it must fit both systems, whatever holds them.
    if (kind.kind === "corner" && u.systems && u.systems.misfits.length > 0) {
      const { fits, misfits } = u.systems;
      const bars = misfits.map(
        (m) => `${m.bar} is ${m.system ? `a ${m.system}` : `${m.item}, of no system`}`,
      );
      return {
        reason: "fit",
        text: `${u.item} fits ${fits.join(", ")}, and each leg is fixed in its own bar's grooves: ${listed(bars)}`,
        refs: sorted(misfits.map((m) => m.bar)),
      };
    }
    if (!u.fits) {
      const what = u.at ? `${u.connection}'s connector` : u.item;
      return {
        reason: "fit",
        text: `${what} does not fit the bars it joins, and Problems says why`,
        refs: u.at ? [u.connection] : [],
      };
    }
    if (kind.kind === "corner" && u.lifted) {
      const stack = spec.stack ?? [];
      const what = stack.length > 0 ? listed(stack) : "a spacer";
      const lie = stack.length > 1 ? "lie" : "lies";
      return {
        reason: "lifted",
        text: `${what} ${lie} between ${spec.through} and ${u.end}, and nothing says which of them the bracket bears on`,
        refs: sorted([bar, spec.through, ...stack]),
      };
    }
    const joint = this.joint(u);
    return "reason" in joint ? joint : undefined;
  }

  private spec(u: ConnectorUnit): ButtConn {
    return this.in.ctx.conns.get(u.connection)?.spec as ButtConn;
  }

  /** The joint at a unit's end (§2.2), or `angled`. Its end bears on a bar's side. */
  private joint(u: ConnectorUnit): Joint | Refused {
    const key = `${u.connection} ${u.end}`;
    let j = this.joints.get(key);
    if (!j) {
      j = this.square(u);
      this.joints.set(key, j);
    }
    return j;
  }

  private square(u: ConnectorUnit): Joint | Refused {
    const on = this.in.faces.get(u.connection)?.get(u.end) as ButtFace & { kind: "side" };
    const K = this.in.bars.get(barOf(u.end)) as DerivedBar;
    const T = this.in.bars.get(on.bar) as DerivedBar;
    const F = this.face(T, on.face);
    // By the bar's own axis: a cut square to the face says nothing about a slanted bar.
    const t = K.placed.frame.t;
    const off = angleDeg(u.end.endsWith(".a") ? t : neg(t), F.n);
    if (off > TOL.ang) {
      return {
        reason: "angled",
        text: `${K.placed.id} is ${mm(off)}° off square to ${T.placed.id}'s face ${on.face}`,
        refs: sorted([K.placed.id, T.placed.id]),
      };
    }
    const { C } = centreLine(K.placed);
    const sK = dot(sub(F.p, C), F.n) / dot(t, F.n);
    const sT = dot(sub(addScaled(C, t, sK), T.placed.A), T.placed.frame.t);
    return { K, T, F, sK, sT };
  }

  private face(bar: DerivedBar, face: Face): BarFace {
    let of = this.faces.get(bar);
    if (!of) {
      of = new Map();
      this.faces.set(bar, of);
    }
    let f = of.get(face);
    if (!f) {
      const P = bar.placed;
      const { at, dir } = faceLocal(P.box, face);
      const acrossX = dir === "y";
      const shift = acrossX ? P.off[0] - P.anchor[0] : P.off[1] - P.anchor[1];
      const line = (c: number) => (acrossX ? onBar(P, 0, c, at[1]) : onBar(P, 0, at[0], c));
      f = {
        ...facePlane(P, face),
        u: acrossX ? P.frame.x : P.frame.y,
        centre: onBar(P, 0, at[0], at[1]),
        grooves: P.item.grooves.filter((g) => g.face === face).map((g) => line(g.at_mm + shift)),
      };
      of.set(face, f);
    }
    return f;
  }

  // -------------------------------------------------------------------------------------------
  // Pins (§2.5)

  /**
   * The pins at each pin's place, itself included: two in one core stand in each other, the same
   * item or not. Two positions are one place as derive has it (`samePlace`), and so are all those
   * that others between them link. So no two places are within tol.len, in any order.
   */
  private pinsByPlace(): ReadonlyMap<ConnectorUnit, readonly ConnectorUnit[]> {
    const ends = new Map<string, Set<ConnectorUnit>>();
    for (const u of this.in.units) {
      if (this.item(u.item).kind.kind !== "pin") continue;
      const key = `${u.connection} ${u.end}`;
      const here = ends.get(key);
      if (here) here.add(u);
      else ends.set(key, new Set([u]));
    }
    const out = new Map<ConnectorUnit, readonly ConnectorUnit[]>();
    for (const left of ends.values()) {
      for (const first of left) {
        left.delete(first);
        const here = [first];
        for (const u of here) {
          for (const v of left) {
            if (!samePlace(u.at ?? [0, 0], v.at)) continue;
            left.delete(v);
            here.push(v);
          }
        }
        for (const u of here) out.set(u, here);
      }
    }
    return out;
  }

  private pin(
    u: ConnectorUnit,
    { K, F }: Joint,
    pins: ReadonlyMap<ConnectorUnit, readonly ConnectorUnit[]>,
  ): Draft[] {
    const where = `${u.end}${atText(u)}`;
    const refs = [K.placed.id];
    const here = pins.get(u) as readonly ConnectorUnit[];
    if (here.reduce((n, x) => n + x.qty, 0) > 1) {
      const count = new Map<string, number>();
      for (const x of here) count.set(x.item, (count.get(x.item) ?? 0) + x.qty);
      const what = listed(sorted(count.keys()).map((item) => `${count.get(item)} x ${item}`));
      const text = `${what} stand in one place at ${where}, where one fits`;
      return this.repeat(u, { reason: "counted", text, refs });
    }
    if (!u.seat) {
      const text = `derive seats no head for ${u.item} at ${where}, and Problems says why`;
      return this.repeat(u, { reason: "no-seat", text, refs });
    }
    const z = F.n;
    const x = u.seat.cross ? this.face(K, u.seat.cross).n : K.placed.frame.x;
    const pose = { origin: u.seat.point, x, y: cross(z, x), z };
    const neck = u.seat.neck;
    return [{ body: { ...this.record(u), pose, neck, status: "placed", by: "seat" } }];
  }

  // -------------------------------------------------------------------------------------------
  // Corner brackets (§2.3)

  /** A butt's own brackets at one end, and every place they could take. */
  private corner(unit: ConnectorUnit, joint: Joint, corner: Corner): Group {
    const { K, T } = joint;
    const group: Group = { unit, places: [], sides: [], chosen: new Map() };
    const number = this.groups.length;
    const along = T.placed.frame.t;
    let nearest = 90;
    for (const face of SIDES) {
      const x = this.face(K, face).n;
      const off = Math.min(angleDeg(x, along), angleDeg(x, neg(along)));
      nearest = Math.min(nearest, off);
      if (off > TOL.ang) continue;
      const side = this.side(number, joint, corner, face);
      group.sides.push(side);
      group.places.push(...side.places);
    }
    if (group.sides.length === 0) {
      group.turned = {
        text: `no side of ${K.placed.id} faces along ${T.placed.id}: the nearest is ${mm(nearest)}° off`,
        refs: sorted([K.placed.id, T.placed.id]),
      };
    }
    return group;
  }

  /** The places on one side of the butting bar, or the first step at which it has none. */
  private side(group: number, joint: Joint, corner: Corner, face: Face): Side {
    const { K, T, F, sK, sT } = joint;
    const S = this.face(K, face);
    const z = F.n;
    const x = S.n;
    const y = cross(z, x);
    // Both mount planes on their faces, and every hole on a groove of its own face. A groove's line
    // is read beside the joint: over a long bar, an axis within tol.ang of square drifts too far.
    const onT = F.grooves.map((g) => dot(addScaled(g, T.placed.frame.t, sT), y));
    const onK = S.grooves.map((g) => dot(addScaled(g, K.placed.frame.t, sK), y));
    const over = (lines: readonly number[], at: number) =>
      lines.some((c) => Math.abs(c - at) <= TOL.len);
    const first = (corner.base[0] as MountHole).y;
    const across: number[] = [];
    for (const at of onT.map((c) => c - first).sort((a, b) => a - b)) {
      if (!corner.base.every((h) => over(onT, at + h.y))) continue;
      if (!corner.stand.every((h) => over(onK, at + h.y))) continue;
      const last = across.at(-1);
      if (last === undefined || at - last > TOL.len) across.push(at);
    }
    if (across.length === 0) {
      return { face, places: [], fails: { text: "no groove lines up", refs: [] } };
    }
    const past: string[] = [];
    const under = new Set<string>();
    const found: Place[] = [];
    for (const at of across) {
      const origin = meeting([x, dot(x, S.p) - corner.x0], [y, at], [z, dot(z, F.p) - corner.z0]);
      const pose = { origin, x, y, z };
      // `addScaled` three times over, in its order, as one vector.
      const point = (px: number, py: number, pz: number): V3 => [
        origin[0] + x[0] * px + y[0] * py + z[0] * pz,
        origin[1] + x[1] * px + y[1] * py + z[1] * pz,
        origin[2] + x[2] * px + y[2] * py + z[2] * pz,
      ];
      const off = corner.base.some((h) => !onPiece(T, point(h.at, h.y, corner.z0), z, h.r))
        ? T
        : corner.stand.some((h) => !onPiece(K, point(corner.x0, h.y, h.at), x, h.r))
          ? K
          : undefined;
      if (off) {
        past.push(off.placed.id);
        continue;
      }
      const shape = this.bodyAt(pose, corner);
      const inWay = this.inWay(shape, joint);
      if (inWay.under.length > 0) for (const id of inWay.under) under.add(id);
      else {
        const side = { face, across: dot(sub(origin, S.centre), S.u) };
        const { pads, body, lo, hi } = shape;
        found.push({ group, side, pose, pads, body, lo, hi, reaches: inWay.reaches });
      }
    }
    if (found.length === 0) {
      const bar = past[0];
      const ids = sorted(under);
      const fails =
        bar !== undefined
          ? { text: `a hole is past ${bar}'s end`, refs: [bar] }
          : { text: `under ${listed(ids)}`, refs: ids };
      return { face, places: [], fails };
    }
    found.sort((a, b) => a.side.across - b.side.across);
    return { face, places: found.map((p) => this.places.push(p) - 1) };
  }

  /** A bracket's body at a pose: its box, and its pads, the first of each leg over its face. */
  private bodyAt(pose: ConnectorPose, { x0, z0, box }: Corner): Shape {
    const [lo, hi] = box;
    const base = boxPrism(pose, [
      [lo[0], lo[1], z0],
      [hi[0], hi[1], z0 + PAD],
    ]);
    const stand = boxPrism(pose, [
      [x0, lo[1], lo[2]],
      [x0 + PAD, hi[1], hi[2]],
    ]);
    const body = boxPrism(pose, box);
    const { lo: from, hi: to } = boxOf([base.lo, base.hi, stand.lo, stand.hi, body.lo, body.hi]);
    return { pads: [base, stand], body, lo: from, hi: to };
  }

  /** The members that go into a place's pads, and those that go only into its box (bc 4). */
  private inWay(place: Shape, { K, T }: Joint): { under: string[]; reaches: string[] } {
    const { list, index } = this.memberIndex();
    const under: string[] = [];
    const reaches: string[] = [];
    for (const i of index.near(place.lo, place.hi)) {
      const { id } = list[i] as MemberBox;
      if (id === K.placed.id || id === T.placed.id) continue;
      const pieces = this.in.covers.pieces(id);
      if (pieces.some((m) => place.pads.some((pad) => goesInto(pad, m)))) under.push(id);
      else if (pieces.some((m) => goesInto(place.body, m))) reaches.push(id);
    }
    return { under, reaches: sorted(reaches) };
  }

  private memberIndex(): { list: readonly MemberBox[]; index: BoxIndex } {
    if (!this.members) {
      const list = this.in.covers.members();
      const index = new BoxIndex();
      list.forEach((m, i) => {
        index.add(i, m.lo, m.hi);
      });
      this.members = { list, index };
    }
    return this.members;
  }

  /**
   * Which places meet (a pad of one goes into a pad of the other), and which pairs are near enough
   * for their boxes to go into each other. Places of one group meet in the same way as others'.
   */
  private nearPlaces(): { meets: number[][]; pairs: [number, number][] } {
    const meets = this.places.map((): number[] => []);
    const pairs: [number, number][] = [];
    if (this.places.length < 2) return { meets, pairs };
    const index = new BoxIndex();
    this.places.forEach((p, i) => {
      index.add(i, p.lo, p.hi);
    });
    this.places.forEach((p, i) => {
      for (const j of index.near(p.lo, p.hi)) {
        if (j <= i) continue;
        pairs.push([i, j]);
        const q = this.places[j] as Place;
        if (!p.pads.some((a) => q.pads.some((b) => goesInto(a, b)))) continue;
        meets[i]?.push(j);
        meets[j]?.push(i);
      }
    });
    return { meets, pairs };
  }

  // -------------------------------------------------------------------------------------------
  // Records (§2.7)

  private record(u: ConnectorUnit) {
    return {
      connection: u.connection,
      item: u.item,
      end: u.end,
      ...(u.at ? { at: u.at } : {}),
      fidelity: this.item(u.item).fidelity,
      ...(this.in.context.has(u.connection) ? { context: true as const } : {}),
    };
  }

  /** One record for each of some connectors that have no pose, all for one reason. */
  private repeat(u: ConnectorUnit, why: Refused, n = u.qty): Draft[] {
    const { reason, text } = why;
    const refs = sorted(why.refs);
    return Array.from({ length: n }, () => ({
      body: {
        ...this.record(u),
        status: "unplaced" as const,
        reason,
        text,
        ...(refs.length > 0 ? { refs } : {}),
      },
    }));
  }

  /** A group's records: its drawn brackets in the order they were settled, then the rest. */
  private brackets(
    g: Group,
    number: number,
    { state, missing, choices: listed }: Choice,
    meets: readonly (readonly number[])[],
  ): Draft[] {
    const u = g.unit;
    if (g.turned) return this.repeat(u, { reason: "turned", ...g.turned });
    const is = (...are: PlaceState[]) =>
      g.places.filter((p) => are.includes(state[p] as PlaceState));
    // Each with the members its box reaches there: a place to choose may not clear one either.
    // Only a chosen or assumed record lists them, so they are made when the first one does.
    let made: ConnectorChoice[] | undefined;
    const choices = () => {
      made ??= (listed[number] as readonly number[]).map((p): ConnectorChoice => {
        const { side, reaches } = this.places[p] as Place;
        return {
          ...side,
          ...(several(g, side.face) ? { several: true as const } : {}),
          ...(reaches.length > 0 ? { reaches } : {}),
        };
      });
      return made;
    };
    const posed = (p: number) => {
      const { pose, side } = this.places[p] as Place;
      return { ...this.record(u), pose, side };
    };
    const assumed = (p: number, why: "sides" | "clearance" | "conflict"): Draft => ({
      body: { ...posed(p), status: "assumed", why, choices: choices() },
      place: p,
    });
    const out: Draft[] = [
      ...is("chosen").map(
        (place): Draft => ({
          body: { ...posed(place), status: "placed", by: "chosen", choices: choices() },
          place,
        }),
      ),
      ...is("fit").map(
        (place): Draft => ({
          body: { ...posed(place), status: "placed", by: "fit" },
          place,
        }),
      ),
      ...is("held").map((p) => assumed(p, "clearance")),
      ...is("sides", "conflict").map((p) => assumed(p, state[p] as "sides" | "conflict")),
    ];
    for (const p of is("conflicting")) {
      const met = (meets[p] as readonly number[]).filter((q) => state[q] === "conflicting");
      const { text, refs } = this.namesOf(met, number);
      const too = met.length > 1 ? "which are chosen too" : "which is chosen too";
      const words = { text: `${this.label(p)} meets ${text}, ${too}`, refs };
      out.push(...this.repeat(u, { reason: "clash", ...words }, 1));
      this.conflictError(g, p, `meets ${text}, ${too}`, refs);
    }
    const left = missing[number];
    if (left) {
      const words = this.whyNone(g, number, state, meets, left.because);
      out.push(...this.repeat(u, { reason: left.reason, ...words }, left.n));
    }
    return out;
  }

  /** A place's side in words: the face, and how far across it when it has others. */
  private label(p: number): string {
    const { group, side } = this.places[p] as Place;
    const others = several(this.groups[group] as Group, side.face);
    return others ? `${side.face} at ${mm(side.across)}` : side.face;
  }

  /** Whose some places are, seen from a group: `c2's at b3.a and its own on -x`. */
  private namesOf(places: readonly number[], from: number): Words {
    const others = new Map<string, readonly [string, string]>();
    const own: number[] = [];
    for (const q of places) {
      const { group } = this.places[q] as Place;
      if (group === from) {
        own.push(q);
        continue;
      }
      const { connection, end } = (this.groups[group] as Group).unit;
      others.set(`${connection}'s at ${end}`, [connection, end]);
    }
    const list = [...others].sort(
      ([, [c1, e1]], [, [c2, e2]]) => compareIds(c1, c2) || compareIds(e1, e2),
    );
    return {
      text: listed([
        ...list.map(([text]) => text),
        ...own.sort((a, b) => a - b).map((q) => `its own on ${this.label(q)}`),
      ]),
      refs: sorted(list.flatMap(([, [connection, end]]) => [connection, barOf(end)])),
    };
  }

  /**
   * Why a group's other brackets have no place, side by side. A side with no place says the step
   * that failed. On any other, each place not drawn has a certain cause (another group's settled
   * bracket, or a bracket or choice of its own), or one the rule gives: `because` names another
   * group's guess or conflicting choice only where another of its brackets could have stood but for
   * it. A conflicting choice isn't drawn, so it has words of its own, which say what to change.
   */
  private whyNone(
    g: Group,
    number: number,
    state: readonly PlaceState[],
    meets: readonly (readonly number[])[],
    because: ReadonlyMap<number, readonly number[]>,
  ): Words {
    const refs = new Set<string>();
    const isDrawn = (p: number) =>
      ["chosen", "fit", "held", "sides", "conflict"].includes(state[p] as string);
    const texts = g.sides.map((side) => {
      if (side.fails) {
        for (const r of side.fails.refs) refs.add(r);
        return `${side.face}: ${side.fails.text}`;
      }
      const causes = new Set<string>();
      const others = new Set<number>();
      const refused = new Set<number>();
      const taken = side.places.filter(isDrawn).length;
      if (taken > 0)
        causes.add(taken > 1 ? "its own brackets are there" : "its own bracket is there");
      for (const p of side.places) {
        if (isDrawn(p)) continue;
        if (state[p] === "conflicting") causes.add("a place chosen there meets another");
        for (const q of because.get(p) ?? []) {
          (state[q] === "conflicting" ? refused : others).add(q);
        }
        if (state[p] !== "free" && state[p] !== "gone") continue;
        for (const q of meets[p] ?? []) {
          const owner = (this.places[q] as Place).group;
          if (owner !== number && (state[q] === "chosen" || state[q] === "fit")) others.add(q);
          const conflicts = state[q] === "conflicting";
          if (owner !== number || !(isDrawn(q) || conflicts)) continue;
          const there = (this.places[q] as Place).side.face;
          causes.add(
            there === side.face
              ? "two of its own places meet"
              : `one would meet its own on ${there}${conflicts ? ", which is chosen but conflicts" : ""}`,
          );
        }
      }
      for (const inWay of [others, refused]) {
        if (inWay.size === 0) continue;
        const names = this.namesOf([...inWay], number);
        for (const r of names.refs) refs.add(r);
        const joints = new Set([...inWay].map((q) => (this.places[q] as Place).group)).size;
        const are = joints > 1 ? "which are chosen but conflict" : "which is chosen but conflicts";
        causes.add(`one would meet ${names.text}${inWay === refused ? `, ${are}` : ""}`);
      }
      return `${side.face}: ${clauses([...causes])}`;
    });
    return { text: texts.join("; "), refs: sorted(refs) };
  }

  /**
   * Numbers the records of each connection, in order, and adds what their boxes reach: members, and
   * other drawn brackets. Two of those never meet, so their boxes going into each other proves no
   * more than it does of a member's, and changes no status.
   */
  private numbered(
    drafts: readonly Draft[],
    pairs: readonly [number, number][],
  ): ConnectorInstance[] {
    const ids = new Map<number, string>();
    let connection: string | undefined;
    let n = 0;
    const all = drafts.map((d) => {
      n = d.body.connection === connection ? n + 1 : 1;
      connection = d.body.connection;
      const id = `${connection}.k${n}`;
      if (d.place !== undefined) ids.set(d.place, id);
      return { ...d, id };
    });
    const reached = new Map<number, string[]>();
    for (const [p, q] of pairs) {
      const a = ids.get(p);
      const b = ids.get(q);
      if (a === undefined || b === undefined) continue;
      if (!goesInto((this.places[p] as Place).body, (this.places[q] as Place).body)) continue;
      reached.set(p, [...(reached.get(p) ?? []), b]);
      reached.set(q, [...(reached.get(q) ?? []), a]);
    }
    return all.map(({ id, body, place }) => {
      const near = place === undefined ? undefined : reached.get(place);
      // A place's own `reaches` are sorted already (`inWay`), so only brackets need a sort.
      const reaches =
        place === undefined
          ? []
          : near === undefined
            ? (this.places[place] as Place).reaches
            : sorted([...(this.places[place] as Place).reaches, ...near]);
      return { id, ...body, ...(reaches.length > 0 ? { reaches } : {}) } as ConnectorInstance;
    });
  }

  // -------------------------------------------------------------------------------------------
  // Chosen sides (§2.6): each error at the path of what it is about, once, on the template.

  private error(id: string, path: readonly (string | number)[], text: string, refs: string[]) {
    const field = ["connector_sides", ...path].join("/");
    this.in.ctx.d.error("connection", id, `connector_sides: ${text}`, {
      field,
      ...(refs.length > 0 ? { refs } : {}),
    });
  }

  /** What is wrong with the field as a whole, or with an end that isn't the butt's. */
  private checkField(id: string, spec: ButtConn): void {
    const { ctx, units } = this.in;
    const ref = spec.connector ?? ctx.doc.defaults.butt?.connector;
    const unused = "so the sides named for it are not used";
    if (ref === undefined) {
      this.error(id, [], `${id} has no connector, ${unused}`, []);
      return;
    }
    const own = units.find((u) => u.connection === id && !u.at);
    if (!own) {
      const found = ctx.items.item(ref);
      if (!found.ok) return; // the connection's own error says so
      const recipe = found.item.kind === "connector" && found.item.recipe === true;
      const why = recipe ? "is a joint recipe, which has no body" : "is no connector";
      this.error(id, [], `${found.id} ${why}, ${unused}`, []);
      return;
    }
    const { kind } = this.item(own.item);
    if (kind.kind !== "corner") {
      const why =
        kind.kind === "pin"
          ? `${own.item} is a pin, which stands where its head is seated and takes no side`
          : kind.text;
      this.error(id, [], `${why}, ${unused}`, []);
      return;
    }
    for (const end of Object.keys(spec.connector_sides ?? {}).sort(compareIds)) {
      if ((spec.ends as readonly string[]).includes(end)) continue;
      const text = `${end} is not one of ${id}'s ends, so its sides are not used`;
      this.error(id, [end], text, [barOf(end)]);
    }
  }

  /** The sides a butt names for its own brackets at an end. */
  private sidesOf(u: ConnectorUnit): readonly ConnectorSide[] | undefined {
    if (this.item(u.item).kind.kind !== "corner") return undefined;
    return this.spec(u).connector_sides?.[u.end];
  }

  /** An end whose brackets take no side. Derive's own error is enough where it is on the butt. */
  private sidesUnused(u: ConnectorUnit, why: Refused): void {
    if (!u.report) return;
    // Where a joined bar isn't held, derive says so on the butt. Where it is, only this does.
    if (why.reason === "fit" && !u.fits) return;
    if (why.reason === "unresolved" && this.told(u)) return;
    const bar = barOf(u.end);
    const refs = [bar, ...sorted(why.refs).filter((r) => r !== bar)];
    this.error(u.connection, [u.end], `${why.text}, so ${u.end}'s sides are not used`, refs);
  }

  /**
   * Whether the butt has its own error for why an end has no seat: one for the whole joint, or one
   * for this end. Other causes are reported elsewhere: on the bar, when it did not derive, or on
   * the end, when two providers claim it, its cut is not declared, or the end face it would bear
   * on can't be read.
   */
  private told(u: ConnectorUnit): boolean {
    const spec = this.spec(u);
    const through = typeof spec.through === "string" ? spec.through.replace(/\.[ab]$/, "") : "";
    const joined = new Set([barOf(u.end), through, ...(spec.stack ?? [])]);
    const errors = this.in.ctx.d.list.filter((d) => d.severity === "error");
    const elsewhere =
      !this.in.bars.has(barOf(u.end)) ||
      errors.some((d) => d.entity === u.end && END_ERRORS.has(d.code));
    return errors.some(({ entity, code, field = "", refs = [] }) => {
      if (entity !== u.connection) return false;
      // The body it is through, whatever is wrong with it or with where it is. One whose turn
      // can't be read still stands, unturned.
      if (field.startsWith("through/")) return !field.startsWith("through/at/rot_deg");
      switch (code) {
        case "expr":
          return field === "spacer_mm";
        case "butt-miss":
          return refs.includes(u.end);
        case "ref":
          return refs.some((r) => joined.has(r));
        case "connection":
          // The stack is read at each end by itself, so an error that names one of its bars can be
          // another end's. One that names none is the joint's.
          return field === "stack" && (refs.length === 0 || !elsewhere);
        default:
          return false;
      }
    });
  }

  /** Reads one entry of the sides named for an end: a valid one is chosen, any other an error. */
  private choose(g: Group, { K, T }: Joint, entry: ConnectorSide, i: number): void {
    const { unit: u } = g;
    const [face, across] =
      typeof entry === "string" ? [entry, undefined] : [entry.face, entry.across_mm];
    const bar = K.placed.id;
    const fail = (text: string, refs: readonly string[] = []) => {
      if (!u.report) return;
      const all = [bar, ...refs.filter((r) => r !== bar)];
      this.error(u.connection, [u.end, i], text, all);
    };
    const said = across === undefined ? face : `${face} at ${mm(across)}`;
    if (i >= u.qty) {
      const has = u.qty === 1 ? "has 1 bracket" : `has ${u.qty} brackets`;
      fail(`${u.end} ${has}, so ${said} is not used`);
      return;
    }
    const side = g.sides.find((s) => s.face === face);
    if (!side) {
      fail(`${bar}'s side ${face} does not face along ${T.placed.id}, so it is not used`, [
        T.placed.id,
      ]);
      return;
    }
    if (side.fails) {
      const { text, refs } = side.fails;
      fail(`no bracket fits on ${u.end}'s side ${face} (${text}), so it is not used`, refs);
      return;
    }
    const at = (p: number) => (this.places[p] as Place).side.across;
    const its = listed(side.places.map((p) => mm(at(p))));
    let place = side.places[0] as number;
    if (across !== undefined) {
      for (const p of side.places) {
        if (Math.abs(at(p) - across) < Math.abs(at(place) - across)) place = p;
      }
      if (Math.abs(at(place) - across) > TOL.len) {
        fail(
          `no bracket stands at ${mm(across)} on ${u.end}'s side ${face}, so it is not used; one can stand at ${its}`,
        );
        return;
      }
    } else if (several(g, face)) {
      fail(
        `${u.end}'s side ${face} has ${side.places.length} places, so it needs an across_mm (${its}) and is not used`,
      );
      return;
    }
    if (g.chosen.has(place)) {
      fail(`${u.end}'s side ${this.label(place)} is named twice, so the second is not used`);
      return;
    }
    g.chosen.set(place, i);
  }

  /** A chosen place that meets another: neither is drawn, so each says what it meets. */
  private conflictError(g: Group, p: number, meets: string, refs: readonly string[]): void {
    const { unit: u } = g;
    if (!u.report) return;
    const bar = barOf(u.end);
    const text = `${u.end}'s side ${this.label(p)} ${meets}, so its bracket is not drawn`;
    this.error(u.connection, [u.end, g.chosen.get(p) as number], text, [
      bar,
      ...refs.filter((r) => r !== bar),
    ]);
  }
}

/**
 * What an item is placed as (§2.3, §2.5), or what its data lacks, in words: the app shows these
 * as a connector's reason, so they name no field (the designer's re-check). A pin's head is its
 * `dk_mm` or `dw_mm`, its head diameter; a corner's box is its `bbox_mm`.
 */
function kindOf(id: string, item: ConnectorItem): Kind {
  const head = ["dk_mm", "dw_mm"].some((k) => item.dims?.[k] !== undefined);
  const planes = cornerPlanes(item);
  if (head && planes) {
    const text = `${id} has a pin's head diameter and a corner's two mounts, and it can't be both`;
    return { kind: "none", text };
  }
  if (head) return { kind: "pin" };
  const corner = planes && cornerOf(item, planes);
  if (corner) return { kind: "corner", corner };
  const lacks = planes ? cornerLacks(item, planes) : mountsLack(item);
  const text =
    `${id} has no rule to place it: a corner bracket has two mounts, facing (0, 0, -1) and ` +
    `(-1, 0, 0), each with its holes on its own plane, and a box, but ${lacks}; ` +
    "a pin has a head diameter";
  return { kind: "none", text };
}

type Mount = NonNullable<ConnectorItem["mounts"]>[number];

/** A corner's base and its standing leg, in that order, with the axis and the place of each plane. */
function legs(item: ConnectorItem, planes: { x0: number; z0: number }) {
  const [a, b] = item.mounts as [Mount, Mount];
  const [base, stand] = a.plane.normal[2] < -0.5 ? [a, b] : [b, a];
  return [
    { mount: base, axis: 2, at: planes.z0 },
    { mount: stand, axis: 0, at: planes.x0 },
  ] as const;
}

const onPlane = ({ mount, axis, at }: ReturnType<typeof legs>[number]) =>
  (mount.holes ?? []).every((h) => Math.abs(h.at_mm[axis] - at) <= EXACT);

/** A box with no room in it has no pads to check, and is nothing to draw. */
const hasRoom = (item: ConnectorItem) =>
  item.bbox_mm !== undefined && connectorDrawing(item) !== undefined;

function cornerOf(item: ConnectorItem, planes: { x0: number; z0: number }): Corner | undefined {
  const [base, stand] = legs(item, planes);
  if (!item.bbox_mm || !hasRoom(item) || !onPlane(base) || !onPlane(stand)) return undefined;
  const holes = (m: Mount, axis: 0 | 2) =>
    (m.holes ?? []).map((h) => ({ y: h.at_mm[1], at: h.at_mm[axis], r: num(h.d_mm) / 2 }));
  return {
    ...planes,
    box: item.bbox_mm,
    base: holes(base.mount, 0),
    stand: holes(stand.mount, 2),
  };
}

function cornerLacks(item: ConnectorItem, planes: { x0: number; z0: number }): string {
  if (!item.bbox_mm) return "it has no box";
  if (!hasRoom(item)) return "its box has no room in it";
  const off = legs(item, planes).find((l) => !onPlane(l)) as ReturnType<typeof legs>[number];
  // A corner has two mounts (`cornerPlanes`), so the one is its first or its second.
  const which = item.mounts?.indexOf(off.mount) === 0 ? "first" : "second";
  return `a hole of its ${which} mount is off its plane`;
}

function mountsLack(item: ConnectorItem): string {
  const mounts = item.mounts ?? [];
  if (mounts.length !== 2) {
    return mounts.length === 0
      ? "it has no mounts"
      : `it has ${mounts.length} mount${mounts.length === 1 ? "" : "s"}`;
  }
  const faces = (n: V3) =>
    mounts.some((m) => n.every((v, k) => Math.abs((m.plane.normal[k] as number) - v) <= EXACT));
  return faces([0, 0, -1]) && faces([-1, 0, 0])
    ? "one of its mounts has no hole on its plane"
    : "its mounts face other ways";
}

/** Where three planes meet, each `n · X = c`: the heel stands on both its faces, and across. */
function meeting(
  ...planes: readonly [readonly [V3, number], readonly [V3, number], readonly [V3, number]]
): V3 {
  const [[a, ca], [b, cb], [c, cc]] = planes;
  const bc = cross(b, c);
  const det = dot(a, bc);
  const sum = addScaled(addScaled(scale(bc, ca), cross(c, a), cb), cross(a, b), cc);
  return scale(sum, 1 / det);
}

/**
 * Whether a hole's whole circle, on a face with outward normal f, is between its bar's two end
 * planes, within tol.len. It is measured in the face, as `on-piece.ts` measures a hole past a
 * cut: where a slanted cut crosses the design line is not where it crosses the face.
 */
function onPiece(bar: DerivedBar, X: V3, f: V3, r: number): boolean {
  return withinEnd(bar.ends.a, X, f, r) && withinEnd(bar.ends.b, X, f, r);
}

/**
 * Whether a hole's circle is within tol.len of one end plane's inner side: `m · (X − point) + r ·
 * |m − f (m · f)|`, the sums `dot`, `sub`, `addScaled` and `norm` make, in their order, worked out
 * in place, as every place a bracket could take checks each of its holes.
 */
function withinEnd({ point: P, normal: m }: { point: V3; normal: V3 }, X: V3, f: V3, r: number) {
  const d = -(m[0] * f[0] + m[1] * f[1] + m[2] * f[2]);
  const wx = m[0] + f[0] * d;
  const wy = m[1] + f[1] * d;
  const wz = m[2] + f[2] * d;
  const across = Math.sqrt(wx * wx + wy * wy + wz * wz);
  const into = m[0] * (X[0] - P[0]) + m[1] * (X[1] - P[1]) + m[2] * (X[2] - P[2]);
  return into + r * across <= TOL.len;
}
