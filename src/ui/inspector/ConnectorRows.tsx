import { Fragment } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { ConnectorChoiceJson, ConnectorJson } from "../../mesh/model.ts";
import { type Status, StatusMark } from "../common/StatusGlyph.tsx";
import { pickedConnector, selection } from "../focus.ts";
import { plural } from "../format.ts";
import type { Diagnostic, Model } from "../model.ts";
import { revealIn, scrollerOf } from "../reveal.ts";
import { type CommandOutcome, sendCommands } from "../store.ts";
import {
  choiceWords,
  connectorEstimates,
  connectorMadeWords,
  connectorMeasured,
  connectorShapeWords,
  estimateWords,
  itemCode,
  ownSideWords,
  placesAt,
  reachWords,
  samePlace,
  sharesEnd,
  sideWords,
  statusWhy,
  statusWord,
  togetherWords,
} from "../viewport/words.ts";
import {
  chooseSideEdit,
  clearMissingEdit,
  clearSideEdit,
  clearSidesFromEdit,
  isMissing,
  listedAs,
  missingEnds,
  placeKey,
  savedSides,
  sideOf,
} from "./connection.ts";
import { pointsAt, Row } from "./Fields.tsx";
import { useFocusBack } from "./focus-back.ts";
import { type Edit, EditErrors, editOff } from "./rows.tsx";
import { isObject, listWords, valueWords } from "./words.ts";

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
  /**
   * Every place it could take, each in full, whatever a sentence shortens, with the members its
   * box would reach there.
   */
  choices: string[];
  shape: string;
  /** What it is made of and its fastener sets, or why none is drawn (2026-12-07). */
  made?: string;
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

/**
 * The connectors at one of a connection's ends, in their records' order. Their words ask for no
 * choice: a butt's row makes it with its own controls, and a pattern copy's row has none, as its
 * template's are the ones to change. Nor do they list its places, which its line gives once,
 * under Places (the designer review's finding 10).
 */
export function connectorLines(m: Model, connection: string, end: string): ConnectorLine[] {
  const among = placesAt(m, connection, end);
  return recordsOf(m, connection)
    .filter((r) => r.end === end)
    .map((r) => {
      const fit = r.status === "placed" && r.by === "fit";
      const why = fit ? ONLY : statusWhy(m, r, undefined, sharesEnd(m, r), true);
      const side = ownSideWords(m, r);
      const own = r.status === "unplaced" ? [] : (r.choices ?? []);
      // What its box reaches, but what Places already says it reaches at its own place (the
      // designer's re-check).
      const at = r.status === "unplaced" ? undefined : r.side;
      const told = (at && own.find((c) => samePlace(c, at))?.reaches) ?? [];
      const reaches = reachWords(m, r, false, told);
      const made = connectorMadeWords(m, r);
      return {
        id: r.id,
        item: `${itemCode(m, r.item)}${r.at_mm ? ` at (${r.at_mm.join(", ")})` : ""}`,
        status: MARK[r.status],
        word: statusWord(r),
        ...(why === undefined ? {} : { why }),
        ...(side === undefined ? {} : { side }),
        choices: own.map((c) => choiceWords(m, end, c, among)),
        shape: connectorShapeWords(m, r),
        ...(made === undefined ? {} : { made }),
        ...(reaches === undefined ? {} : { reaches }),
        context: r.context === true,
      };
    });
}

/**
 * The estimated, or the measured, values of one item's shape, and the records they apply to. A
 * measured value is sourced, taken to scale off the vendor's drawing; an estimate is a guess.
 */
export interface ItemEstimates {
  item: string;
  how: "estimated" | "measured";
  records: string[];
  list: ReturnType<typeof estimateWords>[];
}

/**
 * The estimates of a connection's connectors, placed or not, each item's once, then their measured
 * sizes, each item's once.
 */
export function estimatesOf(m: Model, connection: string): ItemEstimates[] {
  const by = new Map<string, ItemEstimates>();
  const lists = [
    ["estimated", connectorEstimates],
    ["measured", connectorMeasured],
  ] as const;
  for (const [how, values] of lists) {
    for (const r of recordsOf(m, connection)) {
      const list = values(m, r);
      if (list.length === 0) continue;
      const key = `${how} ${r.item}`;
      const of = by.get(key) ?? {
        item: itemCode(m, r.item),
        how,
        records: [],
        list: list.map(estimateWords),
      };
      of.records.push(r.id);
      by.set(key, of);
    }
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

/** What a side can be chosen from. */
export interface SideChoice {
  /** The option it has now: a listed place's, or one of the two below. */
  value: string;
  /** What leaving it to AluKit does, which is its option for `""`. */
  alukit: string;
  /** What that clears too. */
  clears?: string;
  /** Why nothing can be chosen yet. */
  waits?: string;
  /**
   * The option of a saved side that is none of the listed places, said as the others are
   * (`sideWords`' `list`, call 172), with that it isn't one of them; only with `UNLISTED`.
   */
  unlisted?: string;
  places: { key: string; words: string; taken: boolean }[];
}

/** An option for a saved side that is none of the listed places: it can be seen, not chosen. */
const UNLISTED = "saved";

/** One of an end's sides: a saved one, or one that AluKit has until a person chooses it. */
export interface SideRow {
  key: string;
  index: number;
  field: string;
  saved?: SavedSide;
  /** None where no place is listed, or past the brackets that there are. */
  choice?: SideChoice;
}

/** An end that has connectors, or sides saved for it. */
export interface EndRows {
  end: string;
  field: string;
  lines: ConnectorLine[];
  saved: SavedSide[];
  /** Whether its bar isn't in the document, so its sides are cleared with the others like it. */
  missing: boolean;
  /** The places listed for its brackets. */
  places: ConnectorChoiceJson[];
  rows: SideRow[];
  /** Problems with the end as a whole. */
  problems: Diagnostic[];
  /** Whether one of its saved sides may be one that meets another, which draws neither. */
  mayMeet: boolean;
}

/** The sides saved for bars that don't exist, which one button clears. */
export interface MissingSides {
  /** All that the button clears, as written: one that clears anything else is another button. */
  key: string;
  /** The first of their ends. */
  end: string;
  /** What the button says. */
  clear: string;
  why: string;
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

/**
 * The key of a side that AluKit has: which one it is, of how many that are saved before it. When
 * that number changes, it can be another's, or wait for another, so it is a new one.
 */
const emptyKey = (end: string, saved: number, index: number) => JSON.stringify([end, saved, index]);

/** An end's own brackets, in their records' order. A fastener set's are where the set has them. */
const bracketsAt = (m: Model, id: string, end: string) =>
  recordsOf(m, id).filter((r) => r.end === end && !r.at_mm);

/** The places that an end's brackets list, each once. */
function listedPlaces(brackets: readonly ConnectorJson[]): ConnectorChoiceJson[] {
  const by = new Map<string, ConnectorChoiceJson>();
  for (const r of brackets) {
    for (const c of r.status === "unplaced" ? [] : (r.choices ?? [])) {
      if (!by.has(placeKey(c))) by.set(placeKey(c), c);
    }
  }
  return [...by.values()];
}

/**
 * What AluKit does with a bracket that no side is saved for, as its record has it now. Whether its
 * side is a guess comes first, so a closed list too narrow for the rest still shows that (the
 * designer review's finding 6); one that isn't a guess is settled. Its side is said as the list's
 * other options say theirs (`sideWords`' `list`).
 */
function alukitWords(m: Model, r: ConnectorJson | undefined): string {
  if (r?.status === "unplaced") return "AluKit's choice: none, as it can't be placed now";
  const side = r && ownSideWords(m, r, true);
  if (side === undefined) return "AluKit will choose";
  return `${r?.status === "assumed" ? "Guessed" : "Settled"} by AluKit: ${side}`;
}

/**
 * An end's sides: every saved one, then one for each other bracket while any place is listed.
 * Each saved side is found in the list by its place, and shown as it is when it isn't in it.
 */
function sideRows(
  m: Model,
  id: string,
  end: string,
  sides: readonly unknown[],
  saved: readonly SavedSide[],
): { places: ConnectorChoiceJson[]; rows: SideRow[] } {
  const brackets = bracketsAt(m, id, end);
  // A choice for a missing bar would be refused, so there is none, whatever a record lists.
  const places = isMissing(m.doc.bars, end) ? [] : listedPlaces(brackets);
  const among = placesAt(m, id, end);
  const at = sides.map((side) => listedAs(side, places));
  // While each saved side has its bracket, the others are AluKit's, in order. Otherwise nothing
  // says which of them is whose, or what AluKit would choose without a saved side.
  const chosen = brackets.filter((r) => r.status === "placed" && r.by === "chosen");
  const rest = chosen.length === sides.length ? brackets.filter((r) => !chosen.includes(r)) : [];

  const choice = (index: number, own: SavedSide | undefined): SideChoice => {
    const now = at[index];
    const after = sides.slice(index + 1).map((_, i) => String(index + i + 2));
    const others = after.length > 1 ? `sides ${listWords(after)}` : `side ${after[0]}`;
    return {
      value: own ? (now ? placeKey(now) : UNLISTED) : "",
      alukit: own
        ? `AluKit will choose${after.length > 0 ? `, and clear ${others}` : ""}`
        : alukitWords(m, rest[index - sides.length]),
      ...(after.length > 0 ? { clears: `AluKit's choice here also clears ${others}.` } : {}),
      ...(index > sides.length ? { waits: `Choose side ${sides.length + 1} first.` } : {}),
      ...(own && !now
        ? { unlisted: `${savedWords(m, end, sides[index], true)}, not one of these places` }
        : {}),
      places: places.map((place) => {
        const by = at.findIndex((x, i) => x === place && i !== index);
        // With what its box would reach there, as the line's places say it (finding 2), and its
        // world direction's sign first, which typing it takes (call 172); how far across first
        // where places share its face (call 175).
        const words = choiceWords(m, end, place, among, true);
        return {
          key: placeKey(place),
          words: by >= 0 ? `${words}, chosen for side ${by + 1}` : words,
          taken: by >= 0,
        };
      }),
    };
  };

  const open = places.length > 0 ? brackets.length : 0;
  const rows = Array.from({ length: Math.max(sides.length, open) }, (_, index): SideRow => {
    const own = saved[index];
    return {
      key: own?.key ?? emptyKey(end, sides.length, index),
      index,
      field: `${FIELD}/${end}/${index}`,
      ...(own ? { saved: own } : {}),
      ...(index < open ? { choice: choice(index, own) } : {}),
    };
  });
  return { places, rows };
}

/**
 * A saved side in words, or as it is written when it is none; with `list`, as an option of the
 * side's list says it (`sideWords`).
 */
function savedWords(m: Model, end: string, side: unknown, list = false): string {
  if (typeof side === "string") return sideWords(m, end, side, undefined, list);
  if (isObject(side) && typeof side.face === "string" && typeof side.across_mm === "number") {
    return sideWords(m, end, side.face, side.across_mm, list);
  }
  return valueWords(side);
}

/**
 * What one button clears, and why. Other fields can have the butt's edits refused too, so this
 * doesn't say that clearing these is enough.
 */
function missingSides(m: Model, id: string, written: unknown): MissingSides | undefined {
  const ends = missingEnds(written, m.doc.bars);
  const [end] = ends;
  if (end === undefined) return undefined;
  const sides = ends.map((e) => savedSides(written, e));
  const n = sides.flat().length;
  const bars = [...new Set(ends.map((e) => e.split(".")[0] as string))];
  const exist = bars.length > 1 ? "don't exist" : "doesn't exist";
  const saved = n > 1 ? "these sides are saved" : "this side is saved";
  return {
    key: JSON.stringify(ends.map((e, i) => [e, sides[i]])),
    end,
    clear: `Clear ${plural(n, "side")} saved for ${listWords(ends)}`,
    why: `${listWords(bars)} ${exist}. Changes to ${id} are refused while ${saved}.`,
  };
}

/**
 * All that a butt's rows say: each end in the order written, then any other that a side is saved
 * for, with each problem where it belongs, and those with the field as a whole.
 */
export function connectorModel(
  m: Model,
  id: string,
  w: Readonly<Record<string, unknown>>,
): {
  ends: EndRows[];
  missing: MissingSides | undefined;
  estimates: ItemEstimates[];
  problems: Diagnostic[];
} {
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
      const { places, rows } = sideRows(m, id, e.end, savedSides(written, e.end), saved);
      const missing = isMissing(m.doc.bars, e.end);
      return { ...e, saved, missing, places, rows, problems: problems(e.field), mayMeet };
    }),
    missing: missingSides(m, id, written),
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
          <li key={l.id} data-connector={l.id} data-testid={`connector-${l.id}`}>
            <p>
              <code>{l.id}</code> {l.item} <StatusMark status={l.status} word={l.word} />
            </p>
            {l.side !== undefined && <p>Side: {l.side}</p>}
            {l.why !== undefined && <p>{l.why}</p>}
            {l.choices.length > 0 && <p>Places: {l.choices.join("; ")}</p>}
            <p class="sub">
              {[
                l.shape,
                ...(l.made === undefined ? [] : [l.made]),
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

/**
 * The items' estimated sizes, then their measured ones. Each note is in its value's own
 * description, so they are read together.
 */
function Estimates({ list }: { list: readonly ItemEstimates[] }) {
  return (
    <>
      {list.map((e) => (
        <Row
          key={`${e.how} ${e.item}`}
          label={e.how === "estimated" ? "Estimated" : "Measured"}
          testid={`${e.how === "estimated" ? "estimates" : "measured"}-${e.item}`}
        >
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

/**
 * A problem's words under the row it is about. Derive starts a field's problem with the field's
 * name (`connector_sides: …`) for the problem lists and the CLI, where nothing else says which
 * field it is; under its row, the row says that (the designer review's finding 10).
 */
function wordsUnder(d: Diagnostic): string {
  const name = d.field?.split("/")[0];
  const lead = `${name}: `;
  return name !== undefined && d.message.startsWith(lead)
    ? d.message.slice(lead.length)
    : d.message;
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
              <span class="sev">{d.severity}</span> {wordsUnder(d)}
            </li>
          ))}
        </ul>
      </td>
    </tr>
  );
}

/**
 * Edits of a butt's sides, each one step, and the last one's outcome. An end's list is written
 * whole, so one built from an older list would put back what another step has changed since: the
 * server refuses it instead (`strict`, §7.1), given the revision it was built from, which the
 * rows can still show when the store has a later one.
 */
function useSideEdit(baseRev: number) {
  const [outcome, setOutcome] = useState<CommandOutcome>();
  const send = async (e: Edit, what: string) => {
    setOutcome(undefined);
    setOutcome(
      "why" in e
        ? { ok: false, why: e.why, errors: [] }
        : await sendCommands(e.commands, what, { inline: true, strict: true, baseRev }),
    );
  };
  return { outcome, send };
}

/** What an edit was asked of, until the revision it makes is drawn or it is refused. */
interface Asked {
  end: string;
  /** The control used, which a refusal gives the focus back to. */
  from: HTMLElement;
  /** The select that the same side has once the edit is drawn. */
  next?: string;
}

/** What lost the focus: a control, by its key, and its end; an end's connectors; or the line. */
interface Lost {
  key?: string;
  end?: string;
}

/** A side's two controls, by its key. */
const chooser = (key: string) => `choose ${key}`;
const clearer = (key: string) => `clear ${key}`;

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
  const { ends, missing, estimates, problems } = connectorModel(m, id, w);
  const { outcome, send } = useSideEdit(m.rev);
  // The key of the side last edited: a refusal is below it, or after the rows once it isn't there.
  const [last, setLast] = useState<string>();
  // Whether a side has been shown: with nothing left to say, a line still says that, for the
  // focus to be on.
  const had = useRef(false);
  if (ends.some((e) => e.saved.length > 0)) had.current = true;
  const lists = useRef(new Map<string, HTMLElement>());
  const none = useRef<HTMLDivElement>(null);
  const asked = useRef<Asked | undefined>(undefined);
  const written = w[FIELD];
  const off = editOff();

  /** An end's connectors, which say what became of them, or what is left. */
  const endOf = (end?: string) =>
    (end === undefined ? undefined : lists.current.get(end)) ??
    [...lists.current.values()][0] ??
    none.current;
  /** Puts the focus on an end's connectors, or on what is left. */
  const focusEnd = (end: string) => endOf(end)?.focus();

  const controls = useRef(new Map<string, { el: HTMLElement; end: string }>());
  const control = (key: string, end: string) => (el: HTMLElement | null) => {
    if (el) controls.current.set(key, { el, end });
    else controls.current.delete(key);
  };

  // A click on one of these connectors in the view selected this joint: its line and its end's
  // sides come into view (the designer review's finding 6), once for the selection it made. The
  // inspector's own column scrolls, and nothing else (the re-check, 4a); the line comes first and
  // the last side's list last, so the list is in view where both don't fit (4b).
  const sel = selection.value;
  const picked = pickedConnector(sel);
  const pickedEnd = recordsOf(m, id).find((r) => r.id === picked)?.end;
  useEffect(() => {
    if (picked === undefined || pickedEnd === undefined) return;
    const sides = [...controls.current.values()].filter(
      (c) => c.end === pickedEnd && c.el.localName === "select",
    );
    const end = lists.current.get(pickedEnd);
    const line = end?.querySelector(`[data-connector="${CSS.escape(picked)}"]`);
    const shown = line ?? end;
    const s = shown && scrollerOf(shown);
    if (s) revealIn(s, [shown, sides.at(-1)?.el]);
  }, [sel, picked, pickedEnd]);

  // An edit's control can go with its side. Once the revision with the edit is drawn, the focus
  // goes to the same side's select. Otherwise, as after Clear, it goes to the end's connectors,
  // never to another side's control. A refusal gives it back.
  useEffect(() => {
    const a = asked.current;
    if (!a || off || !outcome || (outcome.ok && m.rev < outcome.rev)) return;
    asked.current = undefined;
    const active = document.activeElement;
    if (active && active !== document.body && active !== a.from) return;
    const next = a.next === undefined ? undefined : controls.current.get(a.next)?.el;
    const to = outcome.ok ? next : a.from.isConnected ? a.from : undefined;
    if (to) to.focus();
    else focusEnd(a.end);
  }, [m.rev, off, outcome]);

  // Any revision, another tab's too, can take away or move what has the focus: a control, an end's
  // connectors or the line that says no sides are saved. Another request turns the controls off
  // until it is answered. A browser takes the focus from each, and it goes back to the same
  // control once that is on, or else to its end's connectors, never to another side's control. An
  // edit made here is seen to above.
  useFocusBack<Lost>({
    mark: (el) => {
      for (const [key, c] of controls.current) if (c.el === el) return { key, end: c.end };
      for (const [end, list] of lists.current) if (list === el) return { end };
      return el === none.current ? {} : undefined;
    },
    to: ({ key, end }) => {
      const c = key === undefined ? undefined : controls.current.get(key)?.el;
      if (c?.isConnected && !(c as HTMLButtonElement).disabled) return c;
      // Off with the rest until an answer: it is waited for. One off as it waits for another side
      // gives way to its end.
      if (c?.isConnected && off) return undefined;
      return endOf(end);
    },
    waits: () => asked.current !== undefined,
  });

  const edit = (key: string, e: Edit, what: string, a: Asked) => {
    asked.current = a;
    setLast(key);
    void send(e, what);
  };
  const clear = (end: string, side: SavedSide, from: HTMLElement) =>
    edit(
      side.key,
      clearSideEdit(id, written, end, side.index),
      `clear ${end}'s side ${side.words}`,
      { end, from },
    );
  const clearMissing = ({ key, end }: MissingSides, from: HTMLElement) =>
    edit(key, clearMissingEdit(id, written, m.doc.bars), `clear ${id}'s sides for missing bars`, {
      end,
      from,
    });
  const choose = ({ end, places }: EndRows, { key, index }: SideRow, from: HTMLSelectElement) => {
    const side = `${end}'s side ${index + 1}`;
    if (from.value === "") {
      const next = chooser(emptyKey(end, index, index));
      const e = clearSidesFromEdit(id, written, end, index);
      edit(key, e, `leave ${side} to AluKit`, { end, from, next });
      return;
    }
    const e = chooseSideEdit(id, written, end, index, from.value, places);
    // It is that place already.
    if (!e) return;
    const place = places.find((p) => placeKey(p) === from.value);
    // No other side can be written the same: it would be that place too.
    const [next] = place ? sideKeys(end, [sideOf(place)]).map(chooser) : [];
    edit(key, e, `choose ${side}`, { end, from, ...(next === undefined ? {} : { next }) });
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
          {e.rows.map((r) => {
            const { saved: s, choice: c } = r;
            const n = r.index + 1;
            const many = e.rows.length > 1;
            const which = many ? `side ${n} of ${e.rows.length}` : "the side";
            const at = `${e.end}-${r.index}`;
            const list = s?.problems ?? [];
            const said = list.length > 0 ? [about(r.field)] : [];
            const waits = `connector-waits-${id}-${r.field}`;
            const clears = `connector-clears-${id}-${r.field}`;
            const notes = [
              ...(c?.waits === undefined ? [] : [waits]),
              ...(c?.clears === undefined ? [] : [clears]),
            ];
            return (
              <Fragment key={r.key}>
                <Row label={many ? `Side ${n}` : "Side"} fields={[r.field]} testid={`side-${at}`}>
                  {c ? (
                    <select
                      ref={control(chooser(r.key), e.end)}
                      class="insp-select"
                      data-testid={`choose-${at}`}
                      aria-label={`${many ? `Side ${n} of ${e.rows.length}` : "Side"} at ${e.end}`}
                      aria-describedby={[...said, ...notes].join(" ") || undefined}
                      value={c.value}
                      disabled={off || c.waits !== undefined}
                      onChange={(ev) => choose(e, r, ev.currentTarget as HTMLSelectElement)}
                    >
                      <option value="">{c.alukit}</option>
                      {c.unlisted !== undefined && (
                        <option value={UNLISTED} disabled>
                          {c.unlisted}
                        </option>
                      )}
                      {c.places.map((p) => (
                        <option key={p.key} value={p.key} disabled={p.taken}>
                          {p.words}
                        </option>
                      ))}
                    </select>
                  ) : (
                    s?.words
                  )}{" "}
                  {s && !e.missing && (
                    // Keyed, or it's a new button, without the focus, once there are words there.
                    <button
                      key="clear"
                      ref={control(clearer(r.key), e.end)}
                      type="button"
                      class="btn"
                      data-testid={`clear-${at}`}
                      aria-label={`Clear ${which} at ${e.end}: ${s.words}`}
                      aria-describedby={said[0]}
                      disabled={off}
                      onClick={(ev) => clear(e.end, s, ev.currentTarget as HTMLElement)}
                    >
                      Clear
                    </button>
                  )}
                  {c?.waits !== undefined && (
                    <p class="sub" id={waits} data-testid={`waits-${at}`}>
                      {c.waits}
                    </p>
                  )}
                  {c?.clears !== undefined && (
                    <p class="sub" id={clears} data-testid={`also-clears-${at}`}>
                      {c.clears}
                    </p>
                  )}
                </Row>
                <EditErrors outcome={r.key === last ? outcome : undefined} name={`side-${at}`} />
                <SideProblems id={about(r.field)} field={r.field} list={list} />
              </Fragment>
            );
          })}
        </Fragment>
      ))}
      {missing && (
        <Fragment key={missing.key}>
          <Row label="Missing bars" testid="sides-missing">
            <p id={`connector-missing-${id}`} data-testid="missing-why">
              {missing.why}
            </p>
            <button
              ref={control(clearer(missing.key), missing.end)}
              type="button"
              class="btn"
              data-testid="clear-missing"
              aria-describedby={`connector-missing-${id}`}
              disabled={off}
              onClick={(ev) => clearMissing(missing, ev.currentTarget as HTMLElement)}
            >
              {missing.clear}
            </button>
          </Row>
          <EditErrors outcome={missing.key === last ? outcome : undefined} name="missing" />
        </Fragment>
      )}
      <SideProblems id={about(FIELD)} field={FIELD} list={problems} />
      {missing?.key !== last && !ends.some((e) => e.rows.some((r) => r.key === last)) && (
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
