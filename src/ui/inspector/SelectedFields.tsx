import { useState } from "preact/hooks";
import type { Model } from "../model.ts";
import { useReplaceAsked } from "./actions.ts";
import { BarFields, ReplaceForm } from "./BarFields.tsx";
import { CopyConnectors } from "./ConnectorRows.tsx";
import { BarDerived, Item, OtherDerived, ProjectItem } from "./Derived.tsx";
import { PointedField, pointedFor } from "./Fields.tsx";
import { ManyFields } from "./ManyFields.tsx";
import { NodeFields } from "./NodeFields.tsx";
import { ButtConnector, ConnectionFields, PartFields, PlainFields } from "./OtherFields.tsx";
import { PatternFields } from "./PatternFields.tsx";
import { refKind } from "./words.ts";

/**
 * The fields of what is selected, in a chunk of their own (docs/ux/integration-decisions.md):
 * `SelectedFields` is its one entry, for one entity of any kind and for several. The inspector
 * (Inspector.tsx), which the page loads at startup, shows what is selected, its actions and its
 * problems, and this below them. Each body here starts with an `h3`, so it arrives without moving
 * its place (`.insp-fields`). The startup tests in src/core/conventions.test.ts fail if the page
 * loads this module at startup, or any `.tsx` component of inspector/ or a folder in it but the
 * shell's (Inspector.tsx, Delete.tsx). They do not check the `.ts` modules the fields use, nor what
 * their walk does not see (its comment says what). Owner: S5.
 */
export function SelectedFields({ m, ids }: { m: Model; ids: readonly string[] }) {
  return ids.length === 1 ? (
    <OneFields m={m} id={ids[0] as string} />
  ) : (
    <ManyBody m={m} ids={[...ids]} />
  );
}

/** One entity's fields, edited in place, then what derive says about it and its catalog item. */
function OneFields({ m, id }: { m: Model; id: string }) {
  const kind = refKind(m, id);
  const barItem = m.derived.bars[id]?.item ?? m.derived.parts[id]?.item;
  return (
    <PointedField.Provider value={pointedFor(m, id)}>
      {kind === "copy" && <CopyConnectors m={m} id={id} />}
      {kind === "bar" && <BarFields m={m} id={id} />}
      {kind === "part" && <PartFields m={m} id={id} />}
      {kind === "connection" && <ConnectionFields m={m} id={id} />}
      {kind === "node" && <NodeFields m={m} id={id} />}
      {kind === "run" && <PlainFields m={m} id={id} title="Run" />}
      {kind === "pattern" && <PatternFields m={m} id={id} />}
      {kind === "item" && <Item m={m} id={id} />}
      {kind === "item" && id.startsWith("project:") && <ProjectItem m={m} id={id} />}
      {m.derived.bars[id] ? (
        <BarDerived m={m} id={id} ends={kind !== "bar"} />
      ) : (
        <OtherDerived m={m} id={id} />
      )}
      {kind !== "item" && barItem && <Item m={m} id={barItem} />}
      {kind !== "item" && barItem?.startsWith("project:") && (
        <ProjectItem m={m} id={barItem} part={id} />
      )}
    </PointedField.Provider>
  );
}

/** Several selected: Replace when all are bars of one profile, and the fields they share. */
function ManyBody({ m, ids }: { m: Model; ids: string[] }) {
  const bars = ids.filter((id) => refKind(m, id) === "bar");
  const item = bars.length === ids.length ? m.derived.bars[bars[0] as string]?.item : undefined;
  // Several butts share one Connector field, one step for all (review B1).
  const conns = (m.doc.connections ?? {}) as Record<string, { type?: unknown }>;
  const butts = ids.every((id) => refKind(m, id) === "connection" && conns[id]?.type === "butt")
    ? ids
    : [];
  return (
    <>
      {item && <ReplaceMany m={m} bars={bars} item={item} />}
      <ManyFields m={m} ids={ids} />
      {butts.length > 0 && (
        <section>
          <h3>Butts</h3>
          <table class="kv fields" data-testid="fields">
            <tbody>
              <ButtConnector m={m} butts={butts} />
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}

/** Replace for several bars of one item: the form opens on demand (it asks the catalog). */
function ReplaceMany({ m, bars, item }: { m: Model; bars: string[]; item: string }) {
  const [open, setOpen] = useState(false);
  useReplaceAsked(bars, () => setOpen(true));
  return (
    <section>
      <h3>Profile</h3>
      <p>
        <code>{item}</code>{" "}
        <button
          type="button"
          class="btn"
          data-testid="replace-open"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          Replace…
        </button>
      </p>
      {open && <ReplaceForm m={m} ids={bars} item={item} onDone={() => setOpen(false)} />}
    </section>
  );
}
