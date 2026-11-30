import { Fragment } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { ConnectorJson } from "../../mesh/model.ts";
import { type Status, StatusMark } from "../common/StatusGlyph.tsx";
import type { Diagnostic, Model } from "../model.ts";
import { type CommandOutcome, model, sendCommands } from "../store.ts";
import {
  connectorEstimates,
  connectorShapeWords,
  estimateWords,
  itemCode,
  ownSideWords,
  placesAt,
  placeWords,
  reachWords,
  sharesEnd,
  sideWords,
  statusWhy,
  statusWord,
  togetherWords,
} from "../viewport/words.ts";
import { clearSideEdit, savedSides } from "./connection.ts";
import { pointsAt, Row } from "./Fields.tsx";
import { type Edit, EditErrors, editOff } from "./rows.tsx";
import { isObject, listWords, valueWords, written as writtenOf } from "./words.ts";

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

/**
 * Why a bracket's line gives no place to choose when AluKit placed it for certain: derive settles
 * it only where no other is left (`fit`).
 */
const ONLY = "no other place is left for it, so there is nothing to choose";

/** The connectors at one of a connection's ends, in their records' order. */
export function connectorLines(
  m: Model,
  connection: string,
  end: string,
  ask?: string,
): ConnectorLine[] {
  const among = placesAt(m, connection, end);
  return recordsOf(m, connection)
    .filter((r) => r.end === end)
    .map((r) => {
      const fit = r.status === "placed" && r.by === "fit";
      const why = fit ? ONLY : statusWhy(r, ask, sharesEnd(m, r));
      const reaches = reachWords(r);
      const side = ownSideWords(m, r);
      const own = r.status === "unplaced" ? [] : (r.choices ?? []);
      return {
        id: r.id,
        item: `${itemCode(m, r.item)}${r.at_mm ? ` at (${r.at_mm.join(", ")})` : ""}`,
        status: MARK[r.status],
        word: statusWord(r),
        ...(why === undefined ? {} : { why }),
        ...(side === undefined ? {} : { side }),
        choices: own.map((c) => placeWords(m, end, c, among)),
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

/** One of the sides a butt names for an end, as saved, whether derive uses it or not. */
export interface SavedSide {
  /** What it is, wherever it is in the list (`sideKeys`). */
  key: string;
  index: number;
  /** Where it is in the list, which is where derive reports a problem with it. */
  field: string;
  words: string;
  problems: Diagnostic[];
}

/** An end that has connectors, or sides saved for it. */
export interface EndRows {
  end: string;
  field: string;
  lines: ConnectorLine[];
  saved: SavedSide[];
  /** Problems with the end as a whole. */
  problems: Diagnostic[];
  /** Whether one of its saved sides may be one that meets another, which draws neither. */
  mayMeet: boolean;
}

/**
 * A key for each of an end's saved sides: the end and the side as written, so it stays with the
 * side when the list changes, and no other side takes it over. Sides written the same are numbered
 * out of how many there are: when that changes, nothing tells which of them went, so none of them
 * keeps its key.
 */
export function sideKeys(end: string, sides: readonly unknown[]): string[] {
  const texts = sides.map((side) => JSON.stringify(side));
  return texts.map((text, i) => {
    const nth = texts.slice(0, i).filter((t) => t === text).length;
    return JSON.stringify([end, text, nth, texts.filter((t) => t === text).length]);
  });
}

/** A saved side in words, or as it is written when it is none. */
function savedWords(m: Model, end: string, side: unknown): string {
  if (typeof side === "string") return sideWords(m, end, side);
  if (isObject(side) && typeof side.face === "string" && typeof side.across_mm === "number") {
    return sideWords(m, end, side.face, side.across_mm);
  }
  return valueWords(side);
}

/**
 * All that a butt's rows say: each end in the order written, then any other that a side is saved
 * for, with each problem where it belongs, and those with the field as a whole.
 */
export function connectorModel(
  m: Model,
  id: string,
  w: Readonly<Record<string, unknown>>,
): { ends: EndRows[]; estimates: ItemEstimates[]; problems: Diagnostic[] } {
  const written = w[FIELD];
  const own = Array.isArray(w.ends) ? w.ends.filter((e) => typeof e === "string") : [];
  const named = isObject(written) ? Object.keys(written) : [];
  const records = recordsOf(m, id);
  const ends = [...new Set([...own, ...named])].flatMap((end) => {
    const field = `${FIELD}/${end}`;
    const lines = connectorLines(m, id, end);
    const sides = savedSides(written, end);
    const keys = sideKeys(end, sides);
    const saved = sides.map((side, index) => {
      const key = keys[index] as string;
      return { key, index, field: `${field}/${index}`, words: savedWords(m, end, side) };
    });
    return lines.length + saved.length > 0 ? [{ end, field, lines, saved }] : [];
  });
  const at = problemsAt(
    sideProblems(m, id),
    ends.flatMap((e) => [e.field, ...e.saved.map((s) => s.field)]),
  );
  const problems = (field: string) => at.get(field) ?? [];
  return {
    ends: ends.map((e) => {
      const saved = e.saved.map((s) => ({ ...s, problems: problems(s.field) }));
      // Derive says which sides meet in words alone, so this says only that they may.
      const clash = records.some(
        (r) => r.end === e.end && r.status === "unplaced" && r.reason === "clash",
      );
      const mayMeet = clash && saved.some((s) => s.problems.length > 0);
      return { ...e, saved, problems: problems(e.field), mayMeet };
    }),
    estimates: estimatesOf(m, id),
    problems: problems(FIELD),
  };
}

/**
 * An end's connectors, each with its status's mark and word, and all that is known of it; then,
 * once, what is true of the places listed for brackets that share it.
 */
function Lines({ m, id, end }: { m: Model; id: string; end: string }) {
  const lines = connectorLines(m, id, end);
  if (lines.length === 0) return null;
  const together = recordsOf(m, id)
    .filter((r) => r.end === end)
    .map((r) => togetherWords(m, r))
    .find((words) => words !== undefined);
  return (
    <>
      <ul class="connector-lines">
        {lines.map((l) => (
          <li key={l.id} data-testid={`connector-${l.id}`}>
            <p>
              <code>{l.id}</code> {l.item} <StatusMark status={l.status} word={l.word} />
            </p>
            {l.side !== undefined && <p>Side: {l.side}</p>}
            {l.why !== undefined && <p>{l.why}</p>}
            {l.choices.length > 0 && <p>Places: {l.choices.join("; ")}</p>}
            <p class="sub">
              {[
                l.shape,
                ...(l.reaches === undefined ? [] : [l.reaches]),
                ...(l.context ? ["context, not part of the build"] : []),
              ].join(" · ")}
            </p>
          </li>
        ))}
      </ul>
      {together !== undefined && <p data-testid={`together-${end}`}>{together}</p>}
    </>
  );
}

/** The items' estimated sizes. Each note is in its value's own description, so they are read together. */
function Estimates({ list }: { list: readonly ItemEstimates[] }) {
  return (
    <>
      {list.map((e) => (
        <Row key={e.item} label="Estimated" testid={`estimates-${e.item}`}>
          <p>
            {e.item}'s sizes, for {listWords(e.records)}:
          </p>
          <dl class="connector-estimates">
            {e.list.map((v) => (
              <Fragment key={v.name}>
                <dt>{v.name}</dt>
                <dd>
                  {v.value}
                  {v.note !== undefined && <p class="connector-note">{v.note}</p>}
                </dd>
              </Fragment>
            ))}
          </dl>
        </Row>
      ))}
    </>
  );
}

/** Derive's problems with a field, below what they are about. `id` is for what they describe. */
function SideProblems({
  id,
  field,
  list,
}: {
  id: string;
  field: string;
  list: readonly Diagnostic[];
}) {
  if (list.length === 0) return null;
  return (
    <tr class="row-errors">
      <td colSpan={2}>
        <ul class="diagnostics" id={id} data-testid={`problems-${field}`}>
          {list.map((d) => (
            <li key={`${d.code}${d.message}`} class={d.severity}>
              <span class="sev">{d.severity}</span> {d.message}
            </li>
          ))}
        </ul>
      </td>
    </tr>
  );
}

/**
 * Edits of a butt's sides, each one step, and the last one's outcome. An end's list is written
 * whole, so one made from an older list would put back what another step has changed since: the
 * server refuses it instead (`strict`, §7.1).
 */
function useSideEdit() {
  const [outcome, setOutcome] = useState<CommandOutcome>();
  const send = async (e: Edit, what: string) => {
    setOutcome(undefined);
    setOutcome(
      "why" in e
        ? { ok: false, why: e.why, errors: [] }
        : await sendCommands(e.commands, what, { inline: true, strict: true }),
    );
  };
  return { outcome, send };
}

/** What a clear was asked of, until the revision it makes is drawn or it is refused. */
interface Asked {
  end: string;
  /** The button pressed, which a refusal gives the focus back to. */
  from: HTMLElement;
  /** The sides as they were, to tell when a revision has changed them. */
  was: string;
}

/** A butt's connectors, as rows of its fields. */
export function ConnectorRows({
  m,
  id,
  w,
}: {
  m: Model;
  id: string;
  w: Readonly<Record<string, unknown>>;
}) {
  const { ends, estimates, problems } = connectorModel(m, id, w);
  const { outcome, send } = useSideEdit();
  // The key of the side last cleared: a refusal is below it, or after the rows once it isn't there.
  const [last, setLast] = useState<string>();
  // Whether a side has been shown: with nothing left to say, a line still says that, for the
  // focus to be on.
  const had = useRef(false);
  if (ends.some((e) => e.saved.length > 0)) had.current = true;
  const lists = useRef(new Map<string, HTMLElement>());
  const none = useRef<HTMLDivElement>(null);
  const asked = useRef<Asked | undefined>(undefined);
  const written = w[FIELD];
  const now = JSON.stringify(written ?? null);
  const off = editOff();

  /** Puts the focus on an end's connectors, which say what became of them, or on what is left. */
  const focusEnd = (end: string) =>
    (lists.current.get(end) ?? [...lists.current.values()][0] ?? none.current)?.focus();

  // A cleared side's button goes with it. The focus then goes to its end's connectors, never to
  // another button that clears. A refusal gives it back.
  useEffect(() => {
    const a = asked.current;
    if (!a || off) return;
    const refused = outcome?.ok === false;
    if (!refused && now === a.was) return;
    asked.current = undefined;
    const active = document.activeElement;
    if (active && active !== document.body && active !== a.from) return;
    if (refused && a.from.isConnected) a.from.focus();
    else focusEnd(a.end);
  }, [now, off, outcome]);

  // Any revision, another tab's too, can take away the control that has the focus, or move it,
  // which drops the focus in a browser that has no `moveBefore`. This reads which control that is
  // before the rows are drawn again, so a focus moved elsewhere is never taken.
  const controls = useRef(new Map<string, { el: HTMLElement; end: string }>());
  const held = [...controls.current.values()].find((c) => c.el === document.activeElement);
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (!held || (active && active !== document.body)) return;
    if (held.el.isConnected) held.el.focus();
    else focusEnd(held.end);
  });

  /** Whether the sides are still the ones these rows show: the store can have a later revision. */
  const asShown = () => {
    const live = model.value && writtenOf(model.value, id);
    return JSON.stringify((isObject(live) ? live[FIELD] : undefined) ?? null) === now;
  };
  const clear = (end: string, side: SavedSide, from: HTMLElement) => {
    asked.current = { end, from, was: now };
    setLast(side.key);
    void send(
      asShown()
        ? clearSideEdit(id, written, end, side.index)
        : { why: `${end}'s sides changed meanwhile, so nothing was changed` },
      `clear ${end}'s side ${side.words}`,
    );
  };

  if (ends.length === 0 && problems.length === 0) {
    if (!had.current) return null;
    return (
      <>
        <Row label="Sides" fields={[FIELD]}>
          <div ref={none} tabIndex={-1} role="status">
            No sides are saved now.
          </div>
        </Row>
        <EditErrors outcome={outcome} name="sides" />
      </>
    );
  }
  const about = (field: string) => `connector-problems-${id}-${field}`;
  return (
    <>
      {ends.map((e) => (
        <Fragment key={e.end}>
          <Row label={`At ${e.end}`} fields={[e.field]} testid={`row-connectors-${e.end}`}>
            {/* biome-ignore lint/a11y/useSemanticElements: a fieldset groups fields, and these are not all fields */}
            <div
              ref={(el: HTMLDivElement | null) => {
                if (el) lists.current.set(e.end, el);
                else lists.current.delete(e.end);
              }}
              class="connector-end"
              role="group"
              tabIndex={-1}
              aria-label={`Connectors at ${e.end}`}
              data-testid={`connectors-${e.end}`}
            >
              <Lines m={m} id={id} end={e.end} />
              {e.mayMeet && (
                <p data-testid={`meets-${e.end}`}>
                  If two chosen sides meet, clear either one, then choose another if AluKit lists
                  any.
                </p>
              )}
            </div>
          </Row>
          <SideProblems id={about(e.field)} field={e.field} list={e.problems} />
          {e.saved.map((s) => {
            const name =
              e.saved.length > 1 ? `side ${s.index + 1} of ${e.saved.length}` : "the side";
            const refusal = s.key === last ? outcome : undefined;
            return (
              <Fragment key={s.key}>
                <Row
                  label={e.saved.length > 1 ? `Side ${s.index + 1}` : "Side"}
                  fields={[s.field]}
                  testid={`side-${e.end}-${s.index}`}
                >
                  {s.words}{" "}
                  <button
                    ref={(el: HTMLElement | null) => {
                      if (el) controls.current.set(s.key, { el, end: e.end });
                      else controls.current.delete(s.key);
                    }}
                    type="button"
                    class="btn"
                    data-testid={`clear-${e.end}-${s.index}`}
                    aria-label={`Clear ${name} at ${e.end}: ${s.words}`}
                    aria-describedby={s.problems.length > 0 ? about(s.field) : undefined}
                    disabled={off}
                    onClick={(ev) => clear(e.end, s, ev.currentTarget as HTMLElement)}
                  >
                    Clear
                  </button>
                </Row>
                <EditErrors outcome={refusal} name={`side-${e.end}-${s.index}`} />
                <SideProblems id={about(s.field)} field={s.field} list={s.problems} />
              </Fragment>
            );
          })}
        </Fragment>
      ))}
      <SideProblems id={about(FIELD)} field={FIELD} list={problems} />
      {!ends.some((e) => e.saved.some((s) => s.key === last)) && (
        <EditErrors outcome={outcome} name="sides" />
      )}
      <Estimates list={estimates} />
    </>
  );
}

/** A pattern copy's connectors, read-only: its template's fields are where to change them. */
export function CopyConnectors({ m, id }: { m: Model; id: string }) {
  const ends = [...new Set(recordsOf(m, id).map((r) => r.end))];
  if (ends.length === 0) return null;
  return (
    <section>
      <h3>Connectors</h3>
      <table class="kv fields" data-testid="copy-connectors">
        <tbody>
          {ends.map((end) => (
            <Row key={end} label={`At ${end}`} testid={`row-connectors-${end}`}>
              <Lines m={m} id={id} end={end} />
            </Row>
          ))}
          <Estimates list={estimatesOf(m, id)} />
        </tbody>
      </table>
    </section>
  );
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
