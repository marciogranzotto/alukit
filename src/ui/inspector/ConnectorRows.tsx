import type { ConnectorJson } from "../../mesh/model.ts";
import type { Status } from "../common/StatusGlyph.tsx";
import type { Diagnostic, Model } from "../model.ts";
import {
  connectorEstimates,
  connectorShapeWords,
  estimateWords,
  itemCode,
  placesAt,
  placeWords,
  reachWords,
  statusWhy,
  statusWord,
} from "../viewport/words.ts";
import { pointsAt } from "./Fields.tsx";

/**
 * A butt's connectors in the inspector (bc; docs/notes/butt-connectors-3d-plan.md §5). Everything
 * said here is in their records, their items' drawings and derive's diagnostics: nothing works out
 * where a connector can stand, and derive's texts and the items' notes are shown as written.
 */

/** The field that holds the sides a butt names for its brackets (bc 7). */
const FIELD = "connector_sides";

/** One connector, as its line says it. */
export interface ConnectorLine {
  id: string;
  /** Its item, and where it stands at its end when a fastener set holds it there. */
  item: string;
  status: Status;
  word: string;
  why?: string;
  side?: string;
  /** Every place it could take, each in full, whatever a sentence shortens. */
  choices: string[];
  shape: string;
  reaches?: string;
  context: boolean;
}

const MARK: Readonly<Record<ConnectorJson["status"], Status>> = {
  placed: "ready",
  assumed: "warn",
  // Not a problem in itself: what it counts and costs is the same, and derive reports its errors.
  unplaced: "info",
};

const recordsOf = (m: Model, connection: string): readonly ConnectorJson[] =>
  (m.derived.connectors ?? []).filter((r) => r.connection === connection);

/** The connectors at one of a connection's ends, in their records' order. */
export function connectorLines(
  m: Model,
  connection: string,
  end: string,
  ask?: string,
): ConnectorLine[] {
  const among = placesAt(m, connection, end);
  const place = (p: (typeof among)[number]) => placeWords(m, end, p, among);
  return recordsOf(m, connection)
    .filter((r) => r.end === end)
    .map((r) => {
      const why = statusWhy(r, ask);
      const reaches = reachWords(r);
      const side = r.status === "unplaced" ? undefined : r.side;
      const own = r.status === "unplaced" ? [] : (r.choices ?? []);
      return {
        id: r.id,
        item: `${itemCode(m, r.item)}${r.at_mm ? ` at (${r.at_mm.join(", ")})` : ""}`,
        status: MARK[r.status],
        word: statusWord(r),
        ...(why === undefined ? {} : { why }),
        ...(side ? { side: place(side) } : {}),
        choices: own.map(place),
        shape: connectorShapeWords(m, r),
        ...(reaches === undefined ? {} : { reaches }),
        context: r.context === true,
      };
    });
}

/** The estimated values of one item's shape, and the records they apply to. */
export interface ItemEstimates {
  item: string;
  records: string[];
  list: ReturnType<typeof estimateWords>[];
}

/** The estimates of a connection's connectors, placed or not, each item's once. */
export function estimatesOf(m: Model, connection: string): ItemEstimates[] {
  const by = new Map<string, ItemEstimates>();
  for (const r of recordsOf(m, connection)) {
    const list = connectorEstimates(m, r);
    if (list.length === 0) continue;
    const of = by.get(r.item) ?? {
      item: itemCode(m, r.item),
      records: [],
      list: list.map(estimateWords),
    };
    of.records.push(r.id);
    by.set(r.item, of);
  }
  return [...by.values()];
}

/** What derive says of the sides a connection names for its brackets. */
export function sideProblems(m: Model, connection: string): Diagnostic[] {
  return m.derived.diagnostics.filter((d) => d.entity === connection && pointsAt(d.field, [FIELD]));
}

/**
 * Each problem at the most specific of these fields that it is in, so it shows once; one that is
 * in none of them is at `connector_sides`, the whole field, so none is ever dropped.
 */
export function problemsAt(
  list: readonly Diagnostic[],
  fields: readonly string[],
): Map<string, Diagnostic[]> {
  const longest = [...fields].sort((a, b) => b.length - a.length);
  const out = new Map<string, Diagnostic[]>();
  for (const d of list) {
    const at = longest.find((f) => pointsAt(d.field, [f])) ?? FIELD;
    out.set(at, [...(out.get(at) ?? []), d]);
  }
  return out;
}
