import type { BuiltSection } from "#catalog/link.ts";
import { DEFAULT_SURFACE, surfaceOf } from "#catalog/schema/surface.ts";
import { type ConnectorDrawing, connectorDrawing } from "#core/connector-shape.ts";
import type { Derived } from "#core/derive/derive.ts";
import { compareIds } from "#core/ids.ts";
import type { ItemSource } from "#core/items.ts";
import type { ResolvedHole, ResolvedProjectItem } from "#core/project-items/resolve.ts";
import { projectItems } from "#core/project-items/source.ts";
import { QUANTUM, quantize } from "#core/quantum.ts";
import { threadDiameter } from "#core/threads.ts";
import { TOL } from "#core/tolerances.ts";
import { addScaled, type V3 } from "#core/vec.ts";
import { connectorFasteners } from "./fastener-sets.ts";
import type {
  MeshInput,
  ViewBar,
  ViewFastener,
  ViewHole,
  ViewPart,
  ViewSection,
  ViewShape,
} from "./model.ts";
import { type P2, simplifyRing } from "./outline.ts";

/**
 * What drawing needs beyond the derived model (design §8, §9): each bar's section and where the
 * section sits on the design line, the sections' display outlines (§3.5: simplified at
 * 0.05 mm) with their grooves and datums, parts' boxes and datums, the shapes and holes of the
 * project's plates and bent angles (§4.8), fasteners' positions, and the butts' connectors'
 * shapes (bc). The grooves and datums are what the draw tool snaps to (§8).
 * Built from a derived model and the items it was derived
 * with, on the server for the viewer and in the CLI for the GLB writer, so both draw the same
 * shapes. Items are read as derive reads them: the catalogs' and the document's own
 * (`projectItems`). No three.js.
 */

const len = (x: number) => quantize(x, QUANTUM.len_mm);
const mass = (x: number) => quantize(x, QUANTUM.mass_kg);

function ring(r: readonly (readonly [number, number])[]): P2[] {
  return simplifyRing(r).map(([x, y]) => [len(x), len(y)] as P2);
}

const p2 = (p: readonly [number, number]): P2 => [len(p[0]), len(p[1])];

/**
 * A section as the app draws and snaps to it: the display outline (§3.5), the nominal box, and
 * the grooves and datums in section coordinates, which the draw tool snaps to (§8) and anchors
 * on (§4.4). The catalog browser's card shows the same.
 */
export function viewSection(s: BuiltSection): ViewSection {
  const datums: Record<string, P2> = {};
  for (const k of Object.keys(s.datums).sort()) datums[k] = p2(s.datums[k] as P2);
  return {
    fidelity: s.fidelity,
    outline: ring(s.draw.outline),
    holes: s.draw.holes.map(ring),
    bbox: [
      [s.bbox_mm[0][0], s.bbox_mm[0][1]],
      [s.bbox_mm[1][0], s.bbox_mm[1][1]],
    ],
    grooves: s.grooves
      .map((g) => ({ face: g.face, at_mm: len(g.at_mm) }))
      .sort((a, b) => (a.face < b.face ? -1 : a.face > b.face ? 1 : a.at_mm - b.at_mm)),
    datums,
  };
}

function holeView(h: ResolvedHole): ViewHole {
  const mouth = h.csk ?? h.cbore;
  return {
    id: h.id,
    type: h.type,
    at: p2(h.at),
    ...(h.leg ? { leg: h.leg } : {}),
    d: len(h.d),
    ...(h.depth !== undefined ? { depth: len(h.depth) } : {}),
    ...(mouth ? { mouth: { d: len(mouth.d), depth: len(mouth.depth) } } : {}),
    face: h.face,
  };
}

/**
 * A project plate's or bent angle's shape (§4.8), when it can be drawn: an outline of three
 * corners or more, or legs longer than the bend's outside setback. Otherwise it is drawn as its
 * box, and the checks say why.
 */
export function projectShape(r: ResolvedProjectItem): ViewShape | undefined {
  const T = r.thickness;
  if (T === undefined) return undefined;
  if (r.plate && r.plate.outline.length >= 3 && r.plate.area > TOL.len * TOL.len) {
    return {
      kind: "plate",
      thickness: len(T),
      outline: r.plate.outline.map(p2),
      holes: r.holes.map(holeView),
    };
  }
  const a = r.angle;
  if (a && a.legs[0] > a.radius + T + TOL.len && a.legs[1] > a.radius + T + TOL.len) {
    return {
      kind: "bent-angle",
      thickness: len(T),
      legs: p2(a.legs),
      length: len(a.length),
      radius: len(a.radius),
      holes: r.holes.map(holeView),
    };
  }
  return undefined;
}

/** Items as derive reads them: the catalogs' and the project's own (§4.8). */
type OwnItems = ReturnType<typeof projectItems>;

export function meshDisplay(derived: Derived, items: ItemSource): MeshInput["display"] {
  const own = projectItems(items, derived.doc);
  const sections: Record<string, ViewSection> = {};
  const bars: Record<string, ViewBar> = {};
  for (const [id, b] of derived.bars) {
    const item = b.placed.item;
    if (!sections[item.sectionId]) sections[item.sectionId] = viewSection(item.section);
    const pm = item.mass_kg_per_m;
    bars[id] = {
      section: item.sectionId,
      shift: [len(b.placed.off[0] - b.placed.anchor[0]), len(b.placed.off[1] - b.placed.anchor[1])],
      long_mm: [len(b.lengths.la), len(b.lengths.lb)],
      ...(pm ? { mass_kg: mass((b.lengths.centre * pm.v) / 1000), mass_src: pm.src } : {}),
    };
  }
  const connectors = displayConnectors(derived, own);
  return {
    bars,
    sections,
    parts: displayParts(derived, own),
    fasteners: displayFasteners(derived, own),
    connectors,
    connectorFasteners: connectorFasteners(derived, own.source, connectors),
  };
}

/**
 * What each item among the butts' connector records is drawn from (bc, §8), by full item id, for
 * the items that have a drawing. Each is read once, however many records name it, and in id order,
 * so the records' order does not show here. A record with no pose counts too: the app says what
 * its item would be drawn as.
 */
export function displayConnectors(
  derived: Pick<Derived, "connectors">,
  own: OwnItems,
): Record<string, ConnectorDrawing> {
  const out: Record<string, ConnectorDrawing> = {};
  for (const id of [...new Set(derived.connectors.map((c) => c.item))].sort(compareIds)) {
    const found = own.source.item(id);
    if (!found.ok || found.item.kind !== "connector") continue;
    const drawing = connectorDrawing(found.item);
    if (drawing) out[id] = drawing;
  }
  return out;
}

/**
 * Each placed part as drawn (§8): its item's box, or a project item's shape, its datums, and
 * whether it is a placeholder, context (X11) or a marker for an item with no box.
 */
export function displayParts(derived: Derived, own: OwnItems): Record<string, ViewPart> {
  const parts: Record<string, ViewPart> = {};
  for (const [id, p] of derived.parts) {
    if (!p.placed) continue;
    const found = own.source.item(p.item);
    const raw = found.ok ? (found.item as { bbox_mm?: unknown }).bbox_mm : undefined;
    const box = Array.isArray(raw) && raw.length === 2 ? (raw as [V3, V3]) : undefined;
    const r = own.resolved.get(p.item);
    const shape = r ? projectShape(r) : undefined;
    const m = r?.view.mass_kg;
    const named =
      (found.ok ? (found.item as { datums?: Readonly<Record<string, V3>> }).datums : undefined) ??
      {};
    const datums: Record<string, V3> = {};
    for (const k of Object.keys(named).sort()) {
      datums[k] = (named[k] as V3).map(len) as unknown as V3;
    }
    parts[id] = {
      ...(box ? { box } : {}),
      translucent: !box || p.kind === "placeholder" || p.context === true,
      ...(p.kind === "placeholder" ? { placeholder: true } : {}),
      ...(p.context ? { context: true } : {}),
      ...(shape ? { shape } : {}),
      ...(m ? { mass_kg: mass(m.v), mass_src: m.src } : {}),
      ...(Object.keys(datums).length > 0 ? { datums } : {}),
    };
  }
  return parts;
}

/**
 * Each face connection's fasteners as drawn (§8): a rod from its head along its axis through the
 * layers, as thick as its thread (6 mm for a fastener that names none).
 */
export function displayFasteners(derived: Derived, own: OwnItems): ViewFastener[] {
  const fasteners: ViewFastener[] = [];
  for (const [id, f] of derived.fastenings) {
    if (!f.fastener) continue;
    const found = own.source.item(f.fastener.item);
    const it = found.ok ? (found.item as { thread?: unknown; kind?: string }) : {};
    const bar = found.ok ? found.bar : undefined;
    const thread = typeof it.thread === "string" ? it.thread : bar?.thread;
    const d = (thread ? threadDiameter(thread) : undefined) ?? 6;
    // A fastener item's surface; bar stock (a threaded rod) gives none, so it is plain steel.
    const surface =
      found.ok && found.item.kind === "fastener" ? surfaceOf(found.item).is : DEFAULT_SURFACE;
    for (const st of f.stations) {
      const first = st.layers[0];
      const last = st.layers[st.layers.length - 1];
      if (!first || !last) continue;
      // Layers are measured along the axis from the head side of the first one, whose far face
      // holds the station point (§4.5): the head is that far back.
      const head = addScaled(st.point, st.axis, -first.to);
      fasteners.push({
        connection: id,
        k: st.k,
        item: f.fastener.item,
        head: head.map(len) as unknown as V3,
        axis: st.axis,
        len: len(last.to),
        d,
        surface,
        ...(f.context ? { context: true } : {}),
      });
    }
  }
  return fasteners;
}
