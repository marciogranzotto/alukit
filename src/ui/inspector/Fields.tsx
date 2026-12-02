import { type ComponentChildren, createContext } from "preact";
import { useContext, useEffect, useRef, useState } from "preact/hooks";
import { Errors } from "../Feedback.tsx";
import { shown } from "../focus.ts";
import { typingIn } from "../keys.ts";
import { focusOnArrival } from "../lazy.tsx";
import type { Model } from "../model.ts";
import { busy, type CommandOutcome, readOnly, sendCommands } from "../store.ts";
import { resolveTargets } from "../targets.ts";
import type { Command } from "./remove.ts";
import { valueWords } from "./words.ts";

/**
 * The inspector's field rows (docs/ux/plan.md S5.3): a label, the value as words or as a control
 * that edits it in place, and what an edit came to, under it (U30: a refusal shows where it
 * happened). A row names the document fields it shows, so a problem's Show can point at it
 * (`focus.shown.field`, as `opt.finish`). Owner: S5.
 */

/** Whether a field the problem points at is one of a row's: the same, or inside one of them. */
export function pointsAt(field: string | undefined, fields: readonly string[]): boolean {
  if (field === undefined) return false;
  return fields.some((f) => field === f || field.startsWith(`${f}.`) || field.startsWith(`${f}/`));
}

/**
 * The field the last Show points at, when what it showed is the entity in the inspector (a Show
 * of another entity leaves this one's rows unlit), and the Show's count, so showing it again
 * scrolls to it again. The inspector provides it per entity.
 */
export const PointedField = createContext<{ field?: string; n: number } | undefined>(undefined);

/** What `PointedField` holds for an entity: the Show's field when the Show named it. */
export function pointedFor(m: Model, id: string): { field?: string; n: number } | undefined {
  const s = shown.value;
  if (s?.field === undefined) return undefined;
  const named = s.refs.includes(id) || resolveTargets(m, s.refs).ids.includes(id);
  return named ? { field: s.field, n: s.n } : undefined;
}

/**
 * Focuses what an action asked for, a field or a form it opened, and says whether it did. The
 * fields may have loaded after the action (SelectedFields.tsx). If they come where they had
 * failed, after Try again, `focusOnArrival` (lazy.tsx) has the say: the focus goes to the heading
 * or what holds the field, counted back from it, never to the field, or stays where it has gone.
 * Else, if the person is typing outside the fields by then, the focus stays there, so no key goes
 * to another field.
 */
export function focusAsked(el: HTMLElement | null | undefined): boolean {
  if (!el || focusOnArrival(el)) return false;
  const at = document.activeElement;
  if (typingIn(at) && !at?.closest(".insp-fields")) return false;
  el.focus();
  return true;
}

/** One row: its label, its body, and the fields it shows. */
export function Row({
  label,
  fields = [],
  children,
  testid,
}: {
  label: string;
  fields?: readonly string[];
  children: ComponentChildren;
  testid?: string;
}) {
  const s = useContext(PointedField);
  const pointed = pointsAt(s?.field, fields);
  const ref = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    if (pointed) ref.current?.scrollIntoView({ block: "nearest" });
  }, [pointed, s?.n]);
  return (
    <tr
      ref={ref}
      class={pointed ? "pointed" : undefined}
      data-field={fields.join(" ") || undefined}
      {...(testid ? { "data-testid": testid } : {})}
    >
      <th scope="row">{label}</th>
      <td>{children}</td>
    </tr>
  );
}

/**
 * Sending from a field: one step, its refusal kept for the row to show under itself (`inline`,
 * so no toast repeats it). Each new send forgets the last outcome.
 */
export function useSend(): {
  outcome: CommandOutcome | undefined;
  send: (commands: Command[], what: string, opts?: { strict?: boolean }) => Promise<CommandOutcome>;
  clear: () => void;
} {
  const [outcome, setOutcome] = useState<CommandOutcome>();
  return {
    outcome,
    async send(commands, what, opts = {}) {
      setOutcome(undefined);
      const o = await sendCommands(commands, what, { inline: true, ...opts });
      setOutcome(o);
      return o;
    },
    clear: () => setOutcome(undefined),
  };
}

/** A refusal under a row, across its columns. */
export function RowErrors({ outcome }: { outcome: CommandOutcome | undefined }) {
  if (!outcome || outcome.ok) return null;
  return (
    <tr class="row-errors">
      <td colSpan={2}>
        <Errors outcome={outcome} />
      </td>
    </tr>
  );
}

/**
 * A text field that commits on Enter (or on leaving it, when changed) and goes back to the value
 * as written on Esc. The value follows the document while the field is not being typed in.
 */
export function CommitInput({
  value,
  onCommit,
  label,
  testid,
  size,
  disabled,
  placeholder,
}: {
  value: string;
  onCommit: (text: string) => void;
  label: string;
  testid?: string;
  size?: number;
  disabled?: boolean;
  placeholder?: string;
}) {
  const [text, setText] = useState(value);
  const typing = useRef(false);
  useEffect(() => {
    if (!typing.current) setText(value);
  }, [value]);
  const commit = () => {
    typing.current = false;
    if (text.trim() !== value.trim()) onCommit(text);
  };
  return (
    <input
      class="insp-input"
      aria-label={label}
      value={text}
      size={size}
      placeholder={placeholder}
      disabled={disabled === true || readOnly() || busy.value}
      {...(testid ? { "data-testid": testid } : {})}
      onInput={(e) => {
        typing.current = true;
        setText((e.currentTarget as HTMLInputElement).value);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
        } else if (e.key === "Escape") {
          typing.current = false;
          setText(value);
        }
      }}
      onBlur={() => {
        if (typing.current) commit();
      }}
    />
  );
}

/** A written field the inspector does not edit, as words. */
export function WordsRow({ label, v, fields }: { label: string; v: unknown; fields?: string[] }) {
  return (
    <Row label={label} fields={fields ?? []}>
      {valueWords(v)}
    </Row>
  );
}
