import type { ConnectorDrawing, ConnectorEstimate } from "#core/connector-shape.ts";
import type { ProblemsAnswer } from "#core/problems/types.ts";
import type { ConnectorChoiceJson, ConnectorJson, ConnectorSideJson } from "../../mesh/model.ts";
import type { ProblemBadge } from "../../viewer/scene.ts";
import { type Corner, cornerKey } from "../corners.ts";
import { deg, mm } from "../format.ts";
import { copyOf, faceDirection, listWords } from "../inspector/words.ts";
import type { Model } from "../model.ts";
import { resolveTargets } from "../targets.ts";

/**
 * What the viewport says in words and draws as badges, from the model: the hover label, the
 * selected bar's label, a corner's label, the problem badges. Pure, so the unit tests read them.
 * Owner: S3.
 */

/** A connection type's glyph (B's, D-UX-23): it goes in labels, not on the markers. */
export const CONNECTION_GLYPH: Readonly<Record<string, string>> = {
  butt: "⊥",
  miter: "⟋",
  splice: "‖",
  pivot: "⟳",
  face: "⊕",
};

/** An item's code as a label shows it: the catalog's code, else the id without its catalog. */
export function itemCode(m: Model, item: string): string {
  const code = (m.items?.[item] as { code?: unknown } | undefined)?.code;
  return typeof code === "string" ? code : (item.split(":").pop() ?? item);
}

/** An entity's own label in the document, when it has one. */
function labelOf(m: Model, kind: "bars" | "parts", id: string): string | undefined {
  const w = (m.doc?.[kind] as Record<string, { label?: unknown }> | undefined)?.[id]?.label;
  return typeof w === "string" ? w : undefined;
}

/** A connection's type, written or (for a copy) its template's. */
function connectionType(m: Model, id: string): string | undefined {
  const conns = (m.doc?.connections ?? {}) as Record<string, { type?: unknown }>;
  const t = conns[id]?.type ?? conns[id.split("@")[0] as string]?.type;
  return typeof t === "string" ? t : undefined;
}

/** A bar end as the selected bar's label writes it: square, or its angle. */
function endWord(angle: number): string {
  return Math.abs(angle) <= 0.005 ? "square" : `${deg(angle)}°`;
}

/** A corner in words: its connections with their glyphs, what runs through, its state. */
export function cornerWords(m: Model, c: Corner): string[] {
  const joints = c.connections.map((id) => {
    const t = connectionType(m, id);
    return t ? `${CONNECTION_GLYPH[t] ?? ""} ${id} ${t}`.trim() : id;
  });
  const state = { joined: "joined", open: "open: an end has no connection", failed: "failed" };
  return [
    `Corner (${c.key.split(",").join(", ")})`,
    ...(joints.length > 0 ? [joints.join(" · ")] : []),
    ...(c.through ? [`${c.through} runs through`] : []),
    state[c.state],
  ];
}

// A butt's connectors (bc): what the hover and the inspector both say of one. Everything comes
// from its record and its item's drawing. Nothing here works out where a connector can stand.

/** A number as the connectors' words write it: two decimals at most. */
const num = (x: number) => String(Math.round(x * 100) / 100 || 0);

const FACE_ORDER = ["+x", "-x", "+y", "-y"] as const;

/** Whether two places are the same one. */
export const samePlace = (a: ConnectorSideJson, b: ConnectorSideJson) =>
  a.face === b.face && num(a.across_mm) === num(b.across_mm);

/**
 * A face's or a direction's minus written as the minus sign (U+2212), after which no line breaks,
 * where a hyphen lets `-x` split into `-` and `x` (the designer review's findings 7 and 8).
 */
const signed = (s: string) => s.replace(/^-/, "−");

/** The four long faces of a bar's section, the only ones a side names. */
const FACE = /^[+-][xy]$/;

/**
 * A side of a butting bar in words (the designer review's finding 8): the world direction it
 * faces first, when that is along an axis, then the bar and its own face, which is what the
 * document saves; then how far across it when that is given, toward the world direction that
 * goes (`offsetWords`): `world +X face of b2 (+x), 20 mm toward −Y`. A face along no world axis
 * is named on its bar, `+x face of b3`; one written by hand that is no face, as written.
 *
 * `list` says it as an option of the side's list (call 172): an option is one line, and a closed
 * list takes the option that starts with what is typed, so each starts with its world direction
 * and keeps the hyphen a keyboard types: `-X face of b2 (-x)`, which "-" takes, as it took `-x`.
 * Where how far across is given, the face alone doesn't say which place it is, and places that
 * share it differed only at their ends, which a closed list cuts off: there it comes first,
 * `20 mm toward -Y on the +X face of b2 (+x)`, `the middle of the +X face of b2 (+x)` (the
 * designer's re-check, 4c; call 175).
 */
export function sideWords(
  m: Model,
  end: string,
  face: string,
  across?: number,
  list = false,
): string {
  if (!FACE.test(face)) return across === undefined ? face : `${face}, ${num(across)} mm across`;
  const sign = list ? (s: string) => s : signed;
  const bar = barOfEnd(end);
  const w = faceDirection(m, bar, face);
  const named = w
    ? `${list ? "" : "world "}${sign(w)} face of ${bar} (${sign(face)})`
    : `${sign(face)} face of ${bar}`;
  if (across === undefined) return named;
  if (!list) return `${named}, ${offsetWords(m, bar, face, across, sign)}`;
  return num(across) === "0"
    ? `the middle of the ${named}`
    : `${offsetWords(m, bar, face, across, sign)} on the ${named}`;
}

/**
 * How far across its face a place is, toward the world direction that goes, or the bar's own
 * where that is along no world axis: `20 mm toward −Y`, `20 mm toward its −y`. Across runs along
 * the bar's y on its ±x faces and along its x on its ±y faces (design §4.3's u).
 */
function offsetWords(
  m: Model,
  bar: string,
  face: string,
  across: number,
  sign: (s: string) => string,
): string {
  if (num(across) === "0") return "at its middle";
  const toward = `${across > 0 ? "+" : "-"}${face.endsWith("x") ? "y" : "x"}`;
  const w = faceDirection(m, bar, toward);
  return `${num(Math.abs(across))} mm toward ${w ? sign(w) : `its ${sign(toward)}`}`;
}

/**
 * Whether its face alone doesn't say which place this is: another on that face is among `among`,
 * or derive says there are more (`several`), whether or not a connector is in their way.
 */
function needsAcross(place: ConnectorChoiceJson, among: readonly ConnectorSideJson[]): boolean {
  return place.several === true || among.some((x) => x.face === place.face && !samePlace(x, place));
}

/**
 * A place a bracket can stand, in words (`sideWords`): how far across where its face alone
 * doesn't say which place it is. `world +X face of b2 (+x)`, `world +X face of b2 (+x), 20 mm
 * toward −Y`; with `list`, as the side's list says it.
 */
export function placeWords(
  m: Model,
  end: string,
  place: ConnectorChoiceJson,
  among: readonly ConnectorSideJson[],
  list = false,
): string {
  const across = needsAcross(place, among) ? place.across_mm : undefined;
  return sideWords(m, end, place.face, across, list);
}

/**
 * A listed place in words (`placeWords`), with the members its box would reach there (the
 * designer review's finding 2), which may not be clear of it: `world +X face of b2 (+x), its box
 * reaches b4`.
 */
export function choiceWords(
  m: Model,
  end: string,
  place: ConnectorChoiceJson,
  among: readonly ConnectorSideJson[],
  list = false,
): string {
  const words = placeWords(m, end, place, among, list);
  const reaches = place.reaches ?? [];
  return reaches.length > 0 ? `${words}, its box reaches ${listWords(reaches)}` : words;
}

/**
 * The side a connector stands on, in words. A record's own side doesn't say whether its face has
 * other places, so its entry in its own choices does. One with no choices (`fit`) says how far
 * across it is unless it is at the centre.
 */
export function ownSideWords(m: Model, r: ConnectorJson, list = false): string | undefined {
  if (r.status === "unplaced" || r.side === undefined) return undefined;
  const { side } = r;
  const listed = r.choices?.find((c) => samePlace(c, side));
  if (!listed && num(side.across_mm) !== "0") {
    return sideWords(m, r.end, side.face, side.across_mm, list);
  }
  return placeWords(m, r.end, listed ?? side, placesAt(m, r.connection, r.end), list);
}

/** The bar of an end: what stands before its last dot, a pattern copy's number included. */
const barOfEnd = (end: string) => end.slice(0, end.lastIndexOf("."));

/**
 * The places of a butting end's own brackets, as their records give them, each once, by face
 * and then across. A connector that a fastener set holds (`at_mm`) has none to choose.
 */
export function placesAt(m: Model, connection: string, end: string): ConnectorSideJson[] {
  const out: ConnectorSideJson[] = [];
  for (const r of m.derived.connectors ?? []) {
    if (r.connection !== connection || r.end !== end || r.at_mm || r.status === "unplaced") {
      continue;
    }
    for (const p of [...(r.choices ?? []), ...(r.side ? [r.side] : [])]) {
      if (!out.some((x) => samePlace(x, p))) out.push(p);
    }
  }
  return out.sort(
    (a, b) => FACE_ORDER.indexOf(a.face) - FACE_ORDER.indexOf(b.face) || a.across_mm - b.across_mm,
  );
}

/** The most places a sentence lists. The inspector lists them all, however many there are. */
const LISTED = 3;

/** `+x, -x or +y`. */
function joined(all: readonly string[], word: "or" | "and"): string {
  const last = all[all.length - 1] ?? "";
  return all.length > 1 ? `${all.slice(0, -1).join(", ")} ${word} ${last}` : last;
}

/**
 * A face in a sentence: the world direction it looks along, as its side is named first
 * (`sideWords`), or the bar's own face where that is along no world axis; with the minus sign.
 */
const shortFace = (m: Model, bar: string, face: string) =>
  signed(faceDirection(m, bar, face) ?? face);

/**
 * A place in a sentence (`shortFace`), and how far across where its face alone doesn't say, as
 * its side's offset is said: `+Y`, `+Y (20 mm toward −X)`, `+x (20 mm toward its −y)` (the
 * designer's re-check, 4c).
 */
function shortPlace(
  m: Model,
  end: string,
  p: ConnectorChoiceJson,
  among: readonly ConnectorChoiceJson[],
): string {
  const bar = barOfEnd(end);
  const face = shortFace(m, bar, p.face);
  if (!needsAcross(p, among)) return face;
  return `${face} (${offsetWords(m, bar, p.face, p.across_mm, signed)})`;
}

/**
 * Places in a sentence: `+Y or −Y`, `+Y (20 mm toward +X) or +Y (20 mm toward −X)`, and how many
 * there are on which faces when they are more than a sentence can list: `6 places on +Y or −Y`.
 */
function listPlaces(
  m: Model,
  end: string,
  places: readonly ConnectorChoiceJson[],
  word: "or" | "and",
): string {
  if (places.length > LISTED) {
    const faces = FACE_ORDER.filter((f) => places.some((p) => p.face === f));
    const named = faces.map((f) => shortFace(m, barOfEnd(end), f));
    return `${places.length} places on ${joined(named, word)}`;
  }
  return joined(
    places.map((p) => shortPlace(m, end, p, places)),
    word,
  );
}

type Assumed = Extract<ConnectorJson, { status: "assumed" }>;

/**
 * Whether a bracket with a side is one of several that its butt counts at its end, those with no
 * place included. A connector that a fastener set holds (`at_mm`) is never one of them, nor is a
 * pin, which has no side; and a pattern copy's connection and end are its own.
 */
export function sharesEnd(m: Model, r: ConnectorJson): boolean {
  if (r.status === "unplaced" || r.side === undefined || r.at_mm) return false;
  return besideAt(m, r).length > 1;
}

/** The brackets its butt counts at its end with it, itself and those with no place included. */
const besideAt = (m: Model, r: ConnectorJson): ConnectorJson[] =>
  (m.derived.connectors ?? []).filter(
    (x) => x.connection === r.connection && x.end === r.end && x.item === r.item && !x.at_mm,
  );

/**
 * What is true of the places listed for a bracket that shares its end: each can be saved as the
 * end's only side, so it may still meet a side saved for another bracket there. Which ones do
 * isn't in the records, and isn't worked out here. It is said only while a bracket there is a
 * guess or has no place (the designer review's finding 10): once derive has placed them all, the
 * sides they have work together, and a side chosen after that gets derive's own error if it meets
 * another.
 */
export function togetherWords(m: Model, r: ConnectorJson): string | undefined {
  if (r.status === "unplaced" || (r.choices?.length ?? 0) < 2 || !sharesEnd(m, r)) {
    return undefined;
  }
  if (besideAt(m, r).every((x) => x.status === "placed")) return undefined;
  return "each listed place is a possible side, but they may not all work together";
}

/**
 * Whether a box of a connector reaches something: its own, or one at a place listed for it. Such a
 * place may not be clear, so it doesn't fit for certain (the designer review's finding 2).
 */
function reachesAny(r: Assumed): boolean {
  return (r.reaches?.length ?? 0) > 0 || r.choices.some((c) => (c.reaches?.length ?? 0) > 0);
}

/**
 * Why a connector's side is assumed. `sides` is a pick, where the rule proves no more. Only its
 * words say that places fit: never for a bracket that shares its end (`sharesEnd`), nor where a
 * box reaches something (`reachesAny`). With `listed`, its places are listed beside these words,
 * so they don't list them again (the designer review's finding 10), and may say nothing. Every
 * reason has its own: one added later fails the type check here.
 */
function assumedWords(m: Model, r: Assumed, shared: boolean, listed: boolean): string | undefined {
  const { why, choices } = r;
  const only = choices.length === 1 ? listPlaces(m, r.end, choices, "or") : undefined;
  const list =
    choices.length === 0
      ? "no places are listed for it"
      : listed
        ? undefined
        : `its choices are ${listPlaces(m, r.end, choices, "and")}`;
  const because = (near: string) =>
    only === undefined
      ? [near, list].filter((x) => x !== undefined).join("; ")
      : `${only} is the only side left, but ${near}`;
  switch (why) {
    case "sides":
      if (only !== undefined) return listed ? undefined : only;
      if (shared || choices.length === 0 || reachesAny(r)) return list;
      if (listed) return "each listed place fits";
      return `${listPlaces(m, r.end, choices, "or")} ${choices.length > LISTED ? "fit" : "fits"}`;
    case "clearance":
      return because("it may not clear what's near it");
    case "conflict":
      return because("the connectors near it don't all fit");
    default:
      return why satisfies never;
  }
}

/** How sure a connector's place is, in a few words: what a mark beside it says. */
export function statusWord(r: ConnectorJson): string {
  if (r.status === "unplaced") return "not placed";
  if (r.status === "assumed") return "side assumed";
  if (r.by === "chosen") return "placed, side chosen";
  return r.by === "seat" ? "placed at its seat" : "placed";
}

/**
 * Why a connector's side is assumed, or why it isn't placed, in derive's own sentence as written;
 * nothing for one that is placed. `ask` says where an assumed side can be changed, `shared` that
 * it is one of several brackets at its end (`sharesEnd`), and `listed` that its places are listed
 * beside these words, as the inspector lists them under Places, so they aren't listed again.
 */
export function statusWhy(
  m: Model,
  r: ConnectorJson,
  ask?: string,
  shared = false,
  listed = false,
): string | undefined {
  if (r.status === "placed") return undefined;
  if (r.status === "unplaced") return r.text;
  const why = assumedWords(m, r, shared, listed);
  if (ask === undefined || r.choices.length === 0) return why;
  const please = `${r.choices.length === 1 ? "confirm it" : "choose it"} ${ask}`;
  return why === undefined ? please : `${why}; ${please}`;
}

/** The two together: `placed`, `side assumed: +X or −X fits; …`, `not placed: …`. */
export function connectorStatus(m: Model, r: ConnectorJson, ask?: string, shared = false): string {
  const why = statusWhy(m, r, ask, shared);
  return why === undefined ? statusWord(r) : `${statusWord(r)}: ${why}`;
}

/**
 * How much of a connector's shape is sourced; `where` says where its estimates and measured sizes
 * are shown. A sourced shape with sizes measured on the vendor's drawing says so, as each was taken
 * from a source by hand. One that isn't placed isn't drawn, whatever its shape would be, so that is
 * all these words say of it (the designer review's finding 10).
 */
export function connectorShapeWords(m: Model, r: ConnectorJson, where?: string): string {
  if (r.status === "unplaced") return "not drawn, as it isn't placed";
  const there = where ? `; ${where}` : "";
  const estimated = `some of its sizes are estimated${there}`;
  switch (r.fidelity) {
    case "parametric":
      return connectorMeasured(m, r).length > 0
        ? `its shape is sourced, some of its sizes measured on the vendor's drawing${there}`
        : "its shape is sourced";
    case "estimated":
      return estimated;
    case "partial": {
      const neck = r.neck_mm ?? 0;
      const known = neck > 0 ? `head and ${num(neck)} mm of its neck` : "its head alone";
      const some = connectorEstimates(m, r).length > 0 ? `; ${estimated}` : "";
      return `${known}; the rest isn't sourced${some}`;
    }
    case "box":
      return "box only, its shape isn't sourced";
    case "none":
      return "not drawn, its shape isn't sourced";
    default:
      return r.fidelity satisfies never;
  }
}

/**
 * What a drawn connector is made of, as its colour says, and its fastener sets (2026-12-07): its
 * item's surface, or that it is drawn as plain steel because its catalog doesn't say; then whether
 * its screws are drawn close up, whether their set is inferred, or why none is drawn. A connector
 * drawn as a box has no legs for screws, which its shape's words already say; one that isn't
 * placed isn't drawn at all.
 */
export function connectorMadeWords(m: Model, r: ConnectorJson): string | undefined {
  if (r.status === "unplaced") return undefined;
  const drawing = Object.hasOwn(m.display.connectors ?? {}, r.item)
    ? m.display.connectors[r.item]
    : undefined;
  if (!drawing) return undefined;
  const { is, src } = drawing.surface;
  const made =
    src === "default"
      ? "drawn as steel: its catalog doesn't say what it is made of"
      : `${SURFACE_WORDS[is]}${src === "est" ? " (inferred)" : ""}`;
  return [made, drawing.shape.kind === "angle" ? fastenerSetWords(m, r) : undefined]
    .filter((x) => x !== undefined)
    .join(" · ");
}

/** What each surface is called. */
const SURFACE_WORDS: Readonly<Record<ConnectorDrawing["surface"]["is"], string>> = {
  aluminium: "aluminium",
  "aluminium-black": "black aluminium",
  "zinc-plated": "zinc-plated steel",
  stainless: "stainless steel",
  steel: "steel",
};

/** Whether a drawn angle's screws are drawn, from which set, or why none is. */
function fastenerSetWords(m: Model, r: ConnectorJson, brief = false): string | undefined {
  const sets = (m.display.connectorFasteners ?? []).find((s) => s.record === r.id);
  if (!sets) return undefined;
  if ("none" in sets) return sets.none;
  if (brief && !sets.inferred) return undefined;
  const set = `its ${sets.system} screws drawn close up`;
  return sets.inferred ? `${set}, their set inferred (hatched)` : set;
}

/**
 * What the hover says of a drawn angle's fastener set, the inspector having the rest
 * (`connectorMadeWords`): why none is drawn, or that the one drawn is inferred. What it is made of
 * its colour already shows, and screws drawn as their catalog gives them need no words.
 */
export function connectorSetHover(m: Model, r: ConnectorJson): string | undefined {
  if (r.status === "unplaced") return undefined;
  const drawing = Object.hasOwn(m.display.connectors ?? {}, r.item)
    ? m.display.connectors[r.item]
    : undefined;
  return drawing?.shape.kind === "angle" ? fastenerSetWords(m, r, true) : undefined;
}

/** The estimated values a connector's shape uses, placed or not. */
export function connectorEstimates(m: Model, r: ConnectorJson): readonly ConnectorEstimate[] {
  const all = m.display.connectors ?? {};
  return Object.hasOwn(all, r.item) ? (all[r.item]?.estimated ?? []) : [];
}

/** The values a connector's shape uses that were measured on the vendor's drawing, placed or not. */
export function connectorMeasured(m: Model, r: ConnectorJson): readonly ConnectorEstimate[] {
  const all = m.display.connectors ?? {};
  return Object.hasOwn(all, r.item) ? (all[r.item]?.measured ?? []) : [];
}

/**
 * What a box reaching something says of the connector itself (the designer review's finding 2).
 * A sourced shape (`parametric`, a corner's) is drawn as it is where it stands, so the view shows
 * whether its legs clear what its box reaches there, `drawn` (the designer's re-check: "check the
 * drawing" could mean the catalog's). Any other, or one whose box reaches something only at a
 * place where it isn't drawn, may clear what it reaches, `named`: "it" or "them" where they were
 * just named (`pronoun`), else by name.
 */
function clearsWords(
  r: ConnectorJson,
  drawn: readonly string[],
  named: readonly string[],
  pronoun: boolean,
): string {
  if (r.fidelity === "parametric" && drawn.length > 0) {
    return `its drawn shape is exact, so check its legs against ${listWords(drawn)} in the view`;
  }
  const them = pronoun ? (named.length === 1 ? "it" : "them") : listWords(named);
  return `its real shape may clear ${them}`;
}

/**
 * What a connector's box goes into: the box, which is no proof that the connector does. With
 * `places`, an assumed bracket that lists other places says it of each place (the designer
 * review's finding 2): at its own, what its box reaches now, brackets too; at another, the members
 * its box would reach there. Those that reach nothing are named after, or counted where there are
 * more places than a sentence lists. `told` is what has been said its box reaches already, as the
 * inspector's Places say it at its own place: that isn't said again (the designer's re-check).
 */
export function reachWords(
  m: Model,
  r: ConnectorJson,
  places = false,
  told: readonly string[] = [],
): string | undefined {
  if (r.status === "unplaced") return undefined;
  const own = r.reaches ?? [];
  if (places && r.status === "assumed" && r.choices.length > 1) {
    const { side, choices } = r;
    const at = choices.map((c) => ({
      name: shortPlace(m, r.end, c, choices),
      reaches: side !== undefined && samePlace(c, side) ? own : (c.reaches ?? []),
    }));
    const reaching = at.filter((p) => p.reaches.length > 0);
    if (reaching.length === 0) return undefined;
    const clear = at.filter((p) => p.reaches.length === 0).map((p) => p.name);
    const none =
      clear.length === 0
        ? ""
        : `, nothing at ${at.length > LISTED ? `the other ${clear.length}` : joined(clear, "or")}`;
    const said = joined(
      reaching.map((p) => `${listWords(p.reaches)} at ${p.name}`),
      "and",
    );
    const all = [...new Set(reaching.flatMap((p) => p.reaches))];
    return `its box reaches ${said}${none}; ${clearsWords(r, own, all, true)}`;
  }
  if (own.length === 0) return undefined;
  const untold = own.filter((x) => !told.includes(x));
  if (untold.length === own.length) {
    return `its box reaches ${listWords(own)}; ${clearsWords(r, own, own, true)}`;
  }
  const clears = clearsWords(r, own, own, false);
  return untold.length === 0 ? clears : `its box also reaches ${listWords(untold)}; ${clears}`;
}

/**
 * What a connector's hover names besides itself (`connectorHover`): its end's bar, then what its
 * box reaches, at its own place and at any other listed, each once. The label keeps clear of them
 * near the joint where it can (the designer's re-check).
 */
export function hoverNames(r: ConnectorJson): string[] {
  const reached =
    r.status === "unplaced"
      ? []
      : [r.reaches ?? [], ...(r.choices ?? []).map((c) => c.reaches ?? [])];
  return [...new Set([barOfEnd(r.end), ...reached.flat()])];
}

/** What the shapes' values are called; any other is named as its item names it. */
const ESTIMATE_NAMES: Readonly<Record<string, string>> = {
  "shape/base_mm": "base leg's thickness",
  "shape/stand_mm": "standing leg's thickness",
  "shape/tip_r_mm": "radius of the legs' tips",
  "shape/strut/base_at_mm": "where the strut meets the base leg",
  "shape/strut/stand_at_mm": "where the strut meets the standing leg",
  "shape/strut/t_mm": "strut's thickness",
  "shape/chamfer/base_at_mm": "where the corner's chamfer meets the base leg",
  "shape/chamfer/stand_at_mm": "where the corner's chamfer meets the standing leg",
  "shape/chamfer/r_mm": "radius blending the chamfer into the legs",
  "dims/dk_mm": "head diameter",
  "dims/dw_mm": "head diameter",
  "dims/k_mm": "head height",
  "dims/d_mm": "neck diameter",
  "dims/rf_mm": "radius of the head's dome",
};

/**
 * An estimated or measured value in words: what it is, its value and range, and its note as
 * written, which says where it came from.
 */
export function estimateWords(e: ConnectorEstimate): {
  name: string;
  value: string;
  note?: string;
} {
  const { low, high } = e;
  const range =
    low !== undefined && high !== undefined
      ? ` (${num(low)} to ${num(high)} mm)`
      : low !== undefined
        ? ` (${num(low)} mm or more)`
        : high !== undefined
          ? ` (${num(high)} mm or less)`
          : "";
  return {
    name: ESTIMATE_NAMES[e.field] ?? e.field.replace(/_mm$/, "").replace(/[/_]/g, " "),
    value: `${num(e.value)} mm${range}`,
    ...(e.note !== undefined ? { note: e.note } : {}),
  };
}

/**
 * Which connector the pointer is on, in three lines (the designer review's finding 1): first,
 * short, its item and status; then `joint`, its connection, with its side, which names its bar
 * (`sideWords`), or its bar alone; then the rest, which the label wraps. The inspector shows a
 * pattern copy's connectors, but has no choice for them, so a copy's words ask for none; nor do
 * any while the project can't be changed (the designer review's finding 11), when the side's
 * list is off.
 */
function connectorHover(m: Model, r: ConnectorJson, joint: string, editable: boolean): string[] {
  const side = ownSideWords(m, r);
  const ask = editable && !copyOf(r.connection) ? "in the inspector" : undefined;
  return [
    `${itemCode(m, r.item)} · ${statusWord(r)}`,
    `${joint} · ${side ?? barOfEnd(r.end)}`,
    [
      statusWhy(m, r, ask, sharesEnd(m, r)),
      // A chosen side's words list no other place.
      r.status === "assumed" ? togetherWords(m, r) : undefined,
      connectorShapeWords(m, r, "details in the inspector"),
      connectorSetHover(m, r),
      reachWords(m, r, true),
      r.context ? "context, not part of the build" : undefined,
    ]
      .filter((x) => x !== undefined)
      .join(" · "),
  ];
}

/**
 * What the hover label says about what the pointer is over (C §5.3): a bar's id, label, item
 * and cut length; a part's id, label and item; a connection's (its fasteners) id and type, and
 * with `connector`, its record under the pointer, which connector that is, then the connection
 * (`connectorHover`, bc); a corner's connections, through bar and state. A record that is gone,
 * or another connection's, adds nothing. `editable` is false while the project can't be changed
 * (it is read-only).
 */
export function hoverWords(
  m: Model,
  id: string,
  corners: readonly Corner[],
  connector?: string,
  editable = true,
): string[] {
  const key = cornerKey(id);
  if (key !== undefined) {
    const c = corners.find((x) => x.key === key);
    return c ? cornerWords(m, c) : [id];
  }
  const bar = m.derived?.bars?.[id];
  if (bar) {
    const label = labelOf(m, "bars", id);
    return [[id, label, itemCode(m, bar.item), `${mm(bar.cut_mm)} mm`].filter(Boolean).join("  ")];
  }
  const part = m.derived?.parts?.[id];
  if (part) {
    const label = labelOf(m, "parts", id);
    return [[id, label, itemCode(m, part.item)].filter(Boolean).join("  ")];
  }
  const t = connectionType(m, id);
  const r =
    connector === undefined
      ? undefined
      : m.derived.connectors?.find((x) => x.id === connector && x.connection === id);
  const joint = t ? `${id}  ${CONNECTION_GLYPH[t] ?? ""} ${t}` : id;
  return r ? connectorHover(m, r, joint, editable) : [joint];
}

/** A selected bar's ends as its label says them: each square, or at its angle. */
export function endsWords(m: Model, id: string): string | undefined {
  const bar = m.derived?.bars?.[id];
  if (!bar) return undefined;
  return `${endWord(bar.ends.a.angle_deg)} · ${endWord(bar.ends.b.angle_deg)}`;
}

/**
 * The selected bar's label (C §5.3): its cut length, saying it is the cut (the number a click
 * on it edits; docs/ux/drag-ends-decisions.md), then each end, square or angled.
 */
export function barWords(m: Model, id: string): string | undefined {
  const bar = m.derived?.bars?.[id];
  if (!bar) return undefined;
  return `cut ${mm(bar.cut_mm)} mm  ${endsWords(m, id)}`;
}

const SEVERITY = { "blocks-order": "block", error: "error", warning: "warn" } as const;

/**
 * Problems that badge no body: the butts that name no connector are one buying problem over
 * every butt alike, whose fix is the project's (docs/ux/polish-decisions.md 2). A triangle on each
 * butted bar would cover a frame (the cart: 18 butts) and bury the problems that have a place;
 * the readiness pill, the lists and Show (which frames the butts) carry it.
 */
const NO_BADGE: ReadonlySet<string> = new Set(["butt-no-connector"]);

/**
 * The problems as badges on the entities they are about (S3.7): one per problem that blocks the
 * order, is an error or a warning (notes get none), on the bodies its targets stand for.
 */
export function badgesOf(p: ProblemsAnswer | undefined, m: Model): ProblemBadge[] {
  if (!p) return [];
  const out: ProblemBadge[] = [];
  for (const x of p.problems) {
    if (x.group === "note" || NO_BADGE.has(x.code)) continue;
    const ids = resolveTargets(m, x.targets).bodies.filter(
      (id) => id in (m.derived?.bars ?? {}) || id in (m.derived?.parts ?? {}),
    );
    if (ids.length > 0) out.push({ ids, severity: SEVERITY[x.group] });
  }
  return out;
}

/** The legend's entries when the view is coloured by item: the BOM's items, in its order. */
export function legendItems(m: Model): { item: string; name: string }[] {
  const seen = new Set<string>();
  const out: { item: string; name: string }[] = [];
  for (const g of m.bom?.groups ?? []) {
    for (const l of g.lines) {
      if (seen.has(l.item)) continue;
      seen.add(l.item);
      out.push({ item: l.item, name: l.name });
    }
  }
  return out;
}
