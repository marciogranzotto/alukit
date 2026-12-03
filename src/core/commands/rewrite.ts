import { EndRef, type Expr, Face } from "../project/schema.ts";
import { isBarEnd, scopeName } from "../project/scope.ts";
import { isObject, type Kind } from "./doc.ts";
import type { CommandError } from "./types.ts";

/**
 * Rewriting what an entity names (design §6): the edits that move or copy geometry (reverse,
 * split, mirror, array, explode) change points, stations, bar ends and ids wherever an entity
 * holds them. `rewriteEntity` walks those places in one entity; a `Rewriter` says what each
 * becomes, and keeps everything else. A rewriter that cannot express a result throws a
 * `Refusal`, which the command turns into its answer.
 */

export class Refusal extends Error {
  readonly errors: CommandError[];
  constructor(errors: CommandError[]) {
    super(errors.map((e) => e.message).join("; "));
    this.name = "Refusal";
    this.errors = errors;
  }
}

export function refusal(code: string, message: string, extra: Partial<CommandError> = {}): Refusal {
  return new Refusal([{ code, message, ...extra }]);
}

type O = Record<string, unknown>;
type Vec = readonly [Expr, Expr, Expr];

/** An entry of a butt's `connector_sides`, whichever form it is written in. */
export interface Side {
  face: Face;
  across_mm?: number;
}

/** What each kind of reference becomes. Every method defaults to keeping what it gets. */
export interface Rewriter {
  /** An entity id (a node, bar, run, connection, part or pattern), where one is named. */
  id?(id: string): string;
  /** A bar end, `b7.a`. */
  end?(ref: string): string;
  /** An inline point, [x, y, z]. */
  coords?(v: Vec): Vec;
  /** A direction or normal written as a vector, or a world axis such as `+x`. */
  direction?(v: Vec | string): Vec | string;
  /**
   * A bar named for its axis only: an end plane's `normal: "<bar>"`, square to that bar (G27).
   * Defaults to `id`, since a copy keeps its template's axis; a rewriter that turns directions
   * (mirror) says when the named bar's axis survives.
   */
  axisBar?(bar: string, where: string): string;
  /** A station (§4.3), with the entity and field it sits in for messages. */
  station?(st: O, where: string): O;
  /** A world pose (§4.7). */
  pose?(p: O, where: string): O;
  /** A face of a named bar, in an end plane `{ face: { bar, face } }`. */
  face?(bar: string, face: Face, where: string): Face;
  /**
   * A side of a butting bar that a butt's brackets stand on (bc 7), named before the rewrite: its
   * face, and how far across it when that is written.
   */
  side?(bar: string, side: Side, where: string): Side;
  /** Whole entities, after their references: a bar's own fields, a part's roll, a pattern's step. */
  /** A list-form run or node arrives as its array, typed loosely: read it with care. */
  entity?(kind: Kind, id: string, value: O): unknown;
}

function vec(x: unknown): x is Vec {
  return Array.isArray(x) && x.length === 3;
}

function point(p: unknown, rw: Rewriter, where: string): unknown {
  if (typeof p === "string") return rw.id ? rw.id(p) : p;
  if (vec(p)) return rw.coords ? rw.coords(p) : p;
  if (isObject(p)) {
    if (isObject(p.on)) return { ...p, on: rw.station ? rw.station(p.on, where) : p.on };
    if (typeof p.pivot === "string") return { ...p, pivot: rw.id ? rw.id(p.pivot) : p.pivot };
  }
  return p;
}

function endSpec(e: unknown, rw: Rewriter, where: string): unknown {
  if (!isObject(e) || !isObject(e.plane)) return e;
  const pl = e.plane;
  if ("point" in pl) {
    let normal = pl.normal;
    if (vec(normal) && rw.direction) normal = rw.direction(normal);
    else if (typeof normal === "string") {
      // A bar, not a world axis: `direction` must not see it.
      if (rw.axisBar) normal = rw.axisBar(normal, `${where}/normal`);
      else if (rw.id) normal = rw.id(normal);
    }
    return { ...e, plane: { ...pl, point: point(pl.point, rw, `${where}/point`), normal } };
  }
  if (isObject(pl.face) && typeof pl.face.bar === "string") {
    const bar = pl.face.bar;
    const face = rw.face ? rw.face(bar, pl.face.face as Face, where) : pl.face.face;
    return { ...e, plane: { face: { ...pl.face, bar: rw.id ? rw.id(bar) : bar, face } } };
  }
  if (typeof pl.of === "string") return { ...e, plane: { of: rw.end ? rw.end(pl.of) : pl.of } };
  return e;
}

function ids(list: unknown, rw: Rewriter): unknown {
  return Array.isArray(list) && rw.id
    ? list.map((x) => (typeof x === "string" ? (rw.id as (s: string) => string)(x) : x))
    : list;
}

/**
 * An open item's scope member (§4.12): a bar end as an end, an entity named by its piece or copy
 * through its own id; suppliers and items are not the document's to rewrite.
 */
function scopeMember(x: string, rw: Rewriter): string {
  const s = scopeName(x);
  if (!("entity" in s)) return x;
  if (isBarEnd(s)) return rw.end ? rw.end(x) : x;
  const id = rw.id ? rw.id(s.entity) : s.entity;
  return `${id}${s.copy ?? ""}${s.part ?? ""}`;
}

function ends(list: unknown, rw: Rewriter): unknown {
  return Array.isArray(list) && rw.end
    ? list.map((x) => (typeof x === "string" ? (rw.end as (s: string) => string)(x) : x))
    : list;
}

/**
 * A connection's faces for its side holes, keyed by its ends (F12): the keys follow the ends, and
 * the faces and positions stay as written. They are read in the butting bar's section, as the
 * connector's own positions are (§3.4), which no edit turns with the bar, so a face kept with its
 * position still names the connector's hole, and derive judges it again.
 */
function holeFaces(c: O, rw: Rewriter): O {
  if (!isObject(c.hole_faces) || !rw.end) return {};
  const end = rw.end;
  return {
    hole_faces: Object.fromEntries(Object.entries(c.hole_faces).map(([e, v]) => [end(e), v])),
  };
}

/** The bar of a whole end: b7, of "b7.a". */
const barOf = (end: string) => end.slice(0, end.lastIndexOf("."));

/**
 * An entry of `connector_sides` as a side, or undefined when it isn't one: no valid face, or an
 * across_mm that isn't a finite number. A command can be given a document that fails its schema
 * (`alukit do` with no server), and rewriting such a value could make it a valid one that means
 * something else: turned round, "20" would become -20. Left alone, the schema's check of what the
 * command writes still finds it. `connectorSides` leaves a key alone for the same reason when it
 * isn't a whole end: reversed, "b2.c" would become b2's end a.
 */
function sideOf(e: unknown): Side | undefined {
  if (typeof e === "string") return Face.safeParse(e).success ? { face: e as Face } : undefined;
  if (!isObject(e) || !Face.safeParse(e.face).success) return undefined;
  return e.across_mm === undefined || Number.isFinite(e.across_mm)
    ? (e as unknown as Side)
    : undefined;
}

/**
 * The sides a butt's brackets stand on (bc 7), for its ends as they become (`joined`). A key that
 * is either end of a bar with an end in the butt follows that bar, as the ends do, and so do its
 * sides: a side is the physical one, so it turns with its bar's section. Each entry keeps its form.
 *
 * Any other key is wrong, and derive says so. It must not change what an edit does, so it is kept
 * as it is and its bar is never looked up: in a mirror, a bar with no image is a reason to refuse,
 * or to leave the joint out. A wrong key must not become right either. When it is one of the ends
 * in `joined`, its entry is dropped: it would choose a side that nobody chose for that end, or
 * take the place of the one that somebody did. A copy leaves it out and the original keeps it, but
 * an edit in place, such as a split, takes it out of the joint itself. The field goes with its
 * last entry. Of two wrong entries that come to have one key, the first is kept.
 */
function connectorSides(id: string, c: O, joined: unknown, rw: Rewriter): O {
  if (!isObject(c.connector_sides)) return {};
  const whole = (list: unknown) =>
    new Set(
      Array.isArray(list) ? list.filter((x): x is string => EndRef.safeParse(x).success) : [],
    );
  const was = whole(c.ends);
  const now = whole(joined);
  const follow = new Set([...was].map(barOf).flatMap((b) => [`${b}.a`, `${b}.b`]));
  const given = Object.entries(c.connector_sides);
  const out = new Map<string, unknown>();
  for (const [end, list] of given) {
    const follows = follow.has(end);
    const key = follows && rw.end ? rw.end(end) : end;
    if (out.has(key) || (!was.has(end) && now.has(key))) continue;
    const entry = (e: unknown, i: number): unknown => {
      const side = follows && rw.side ? sideOf(e) : undefined;
      if (!side || !rw.side) return e;
      const turned = rw.side(barOf(end), side, `${id}/connector_sides/${end}/${i}`);
      return typeof e === "string" ? turned.face : turned;
    };
    out.set(key, Array.isArray(list) ? list.map(entry) : list);
  }
  const gone = out.size === 0 && given.length > 0;
  return { connector_sides: gone ? undefined : Object.fromEntries(out) };
}

function bar(id: string, b: O, rw: Rewriter): O {
  const out: O = { ...b, a: point(b.a, rw, `${id}/a`) };
  if (isObject(b.b) && "len_mm" in b.b) {
    const dir = b.b.dir;
    out.b = {
      ...b.b,
      dir: rw.direction && (vec(dir) || typeof dir === "string") ? rw.direction(dir) : dir,
    };
  } else out.b = point(b.b, rw, `${id}/b`);
  if (b.up !== undefined && rw.direction && (vec(b.up) || typeof b.up === "string"))
    out.up = rw.direction(b.up);
  if (isObject(b.ends)) {
    const e: O = {};
    if (b.ends.a !== undefined) e.a = endSpec(b.ends.a, rw, `${id}/ends/a/plane`);
    if (b.ends.b !== undefined) e.b = endSpec(b.ends.b, rw, `${id}/ends/b/plane`);
    out.ends = e;
  }
  return out;
}

function connection(id: string, c: O, rw: Rewriter): O {
  switch (c.type) {
    case "butt": {
      let through = c.through;
      if (typeof through === "string") {
        through = through.includes(".")
          ? rw.end
            ? rw.end(through)
            : through
          : rw.id
            ? rw.id(through)
            : through;
      } else if (isObject(through)) {
        const at = through.at;
        through = {
          ...through,
          at:
            isObject(at) && "pos" in at
              ? rw.pose
                ? rw.pose(at, `${id}/through/at`)
                : at
              : point(at, rw, `${id}/through/at`),
        };
      }
      const held = typeof c.held_by === "string" && rw.id ? { held_by: rw.id(c.held_by) } : {};
      const stack = Array.isArray(c.stack) ? { stack: ids(c.stack, rw) } : {};
      const joined = ends(c.ends, rw);
      const out: O = {
        ...c,
        through,
        ends: joined,
        ...held,
        ...stack,
        ...holeFaces(c, rw),
        ...connectorSides(id, c, joined, rw),
      };
      const { connector_sides, ...rest } = out;
      return connector_sides === undefined ? rest : out;
    }
    case "miter":
    case "splice":
      return { ...c, ends: ends(c.ends, rw), ...holeFaces(c, rw) };
    case "pivot":
      return {
        ...c,
        base: isObject(c.base) && rw.station ? rw.station(c.base, `${id}/base`) : c.base,
        ends: ends(c.ends, rw),
        ...holeFaces(c, rw),
      };
    case "face": {
      const out: O = { ...c, bars: ids(c.bars, rw) };
      if (Array.isArray(c.stack)) {
        out.stack = c.stack.map((s) =>
          isObject(s) && typeof s.inside === "string" && rw.id
            ? { ...s, inside: rw.id(s.inside) }
            : s,
        );
      }
      if (isObject(c.stations)) {
        const st: O = { ...c.stations };
        if (isObject(st.rail_holes) && typeof st.rail_holes.along === "string" && rw.id) {
          st.rail_holes = { ...st.rail_holes, along: rw.id(st.rail_holes.along) };
        }
        if (typeof st.pattern === "string" && rw.id) st.pattern = rw.id(st.pattern);
        out.stations = st;
      }
      return out;
    }
    default:
      return c;
  }
}

/** One entity with its references rewritten. */
export function rewriteEntity(kind: Kind, id: string, value: unknown, rw: Rewriter): unknown {
  let out: unknown = value;
  switch (kind) {
    case "nodes":
      if (vec(value)) out = rw.coords ? rw.coords(value) : value;
      else if (isObject(value)) {
        if (vec(value.at)) out = { ...value, at: rw.coords ? rw.coords(value.at) : value.at };
        else out = { ...value, ...(point(value, rw, id) as O) };
      }
      break;
    case "bars":
      if (isObject(value)) out = bar(id, value, rw);
      break;
    case "runs":
      out = Array.isArray(value)
        ? ids(value, rw)
        : isObject(value)
          ? { ...value, bars: ids(value.bars, rw) }
          : value;
      break;
    case "connections":
      if (isObject(value)) out = connection(id, value, rw);
      break;
    case "parts":
      if (isObject(value)) {
        if (isObject(value.on) && rw.station)
          out = { ...value, on: rw.station(value.on, `${id}/on`) };
        else if (isObject(value.at) && rw.pose)
          out = { ...value, at: rw.pose(value.at, `${id}/at`) };
      }
      break;
    case "patterns":
      if (isObject(value)) {
        const p: O = { ...value, template: ids(value.template, rw) };
        if (typeof value.along === "string" && rw.id) p.along = rw.id(value.along);
        else if (isObject(value.along) && vec(value.along.dir) && rw.direction) {
          p.along = { dir: rw.direction(value.along.dir) };
        }
        if (isObject(value.rail_holes) && typeof value.rail_holes.along === "string" && rw.id) {
          p.rail_holes = { ...value.rail_holes, along: rw.id(value.rail_holes.along) };
        }
        out = p;
      }
      break;
    case "open":
      if (isObject(value) && Array.isArray(value.scope)) {
        out = {
          ...value,
          scope: value.scope.map((x) => (typeof x === "string" ? scopeMember(x, rw) : x)),
        };
      }
      break;
    default:
      break;
  }
  return (isObject(out) || Array.isArray(out)) && rw.entity ? rw.entity(kind, id, out as O) : out;
}
