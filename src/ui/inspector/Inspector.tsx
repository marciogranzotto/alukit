import { useEffect } from "preact/hooks";
import { compareIds } from "#core/ids.ts";
import type { Problem } from "#core/problems/types.ts";
import { ActionButtons } from "../actions/ActionButtons.tsx";
import { EntityChips } from "../common/EntityChip.tsx";
import { cornerKey } from "../corners.ts";
import { select, selection } from "../focus.ts";
import { plural } from "../format.ts";
import { lazy } from "../lazy.tsx";
import type { Model } from "../model.ts";
import { ProblemList, ProblemRow } from "../problems/ProblemRow.tsx";
import { problemList } from "../problems/source.ts";
import { ProjectPanel } from "../shell/ProjectPanel.tsx";
import { model } from "../store.ts";
import { resolveTargets } from "../targets.ts";
import { drawnCorners, modelDrawn } from "../viewport/viewer.ts";
import { inspectorActions, replaceAsked, replaceKey } from "./actions.ts";
import { barActions } from "./barActions.ts";
import { DeleteFlow } from "./Delete.tsx";
import { asked, editActions } from "./edit-actions.ts";
import { copyMembers } from "./remove.ts";
import { copyOf, entityName, labelOf, NOUN, patternOf, type RefKind, refKind } from "./words.ts";

/**
 * The inspector (design §8, right; docs/ux/plan.md S5.3–S5.5): what is selected, edited in place.
 * Problems on the selection come first, the field a problem's Show points at is lit; then the
 * entity's fields, each edit one step; then what derive says, read-only, every number with its
 * provenance; then its catalog item. A corner gets the corner inspector, a pattern copy says what
 * makes it, an item ref is an item (never "a pattern copy", U12). With nothing selected it shows
 * the project panel (D-UX-4). Delete is here too, with its key and its dialog. Owner: S5.
 *
 * This module is the shell, which the page loads at startup: what is selected, its actions (and
 * so their keys, menu entries and help), its problems, Delete's dialog and the project panel. The
 * fields, the derived values and the item are SelectedFields.tsx's, a chunk loaded later.
 */

/** The problems about the selection: those whose targets are, or stand for, what is selected. */
function problemsOn(m: Model, ids: readonly string[]): Problem[] {
  const answer = problemList.value?.answer;
  if (!answer) return [];
  const sel = new Set(ids);
  const corner = ids.map(cornerKey).find((k) => k !== undefined);
  const at = corner ? drawnCorners.value.find((c) => c.key === corner) : undefined;
  if (at) for (const x of [...at.ends, ...at.connections]) sel.add(x);
  return answer.problems.filter((p) => {
    if (p.targets.some((t) => sel.has(t) || sel.has(t.split(".")[0] as string))) return true;
    return resolveTargets(m, p.targets).ids.some((id) => sel.has(id));
  });
}

function SelectionProblems({ m, ids }: { m: Model; ids: readonly string[] }) {
  const list = problemsOn(m, ids);
  if (list.length === 0) return null;
  return (
    <section class="insp-problems" data-testid="selection-problems">
      <h3>{plural(list.length, "problem")}</h3>
      <ProblemList label="Problems on the selection">
        {list.map((p) => (
          <ProblemRow key={p.id} p={p} compact />
        ))}
      </ProblemList>
    </section>
  );
}

/** The heading: the id, its label, and the actions on it. */
function Head({ m, id, kind }: { m: Model; id: string; kind: RefKind }) {
  const label = labelOf(m, id);
  const deletable = ["bar", "part", "connection", "node", "run", "pattern", "copy"].includes(kind);
  return (
    <div class="insp-head">
      <h2>
        {id}
        {label && <span class="sub"> {label}</span>}
      </h2>
      <span class="insp-kind">{kind === "connection" ? "connection" : NOUN[kind]}</span>
      {deletable && <ActionButtons m={m} />}
    </div>
  );
}

/** A pattern copy: what makes it, and where to change it. */
function CopyBody({ m, id }: { m: Model; id: string }) {
  const c = copyOf(id);
  const pattern = patternOf(m, id);
  if (!c) return null;
  return (
    <section>
      <p data-testid="copy-of">
        Copy {c.k} of pattern {pattern ?? "?"}, made from {c.template}: change{" "}
        <button type="button" class="link" onClick={() => select([c.template], "replace")}>
          {c.template}
        </button>{" "}
        and every copy follows.
      </p>
      {pattern && (
        <p class="sub">
          Leaving it out takes {copyMembers(m, { id, pattern, k: c.k }).join(", ")} with it.
        </p>
      )}
    </section>
  );
}

/** An item named in the selection (a problem's chip, a BOM row): what it is and what uses it. */
function ItemUses({ m, id }: { m: Model; id: string }) {
  const users = [
    ...Object.entries(m.derived.bars)
      .filter(([, b]) => b.item === id)
      .map(([b]) => b),
    ...Object.entries(m.derived.parts)
      .filter(([, p]) => p.item === id)
      .map(([p]) => p),
  ].sort(compareIds);
  return (
    <section>
      <p data-testid="item-of">
        {users.length > 0 ? (
          <>
            An item, used by {plural(users.length, "entity", "entities")}:{" "}
            <EntityChips ids={users} max={8} />
          </>
        ) : (
          "An item the project does not use."
        )}
      </p>
    </section>
  );
}

/**
 * The fields of what is selected (SelectedFields.tsx): a chunk of its own, fetched once a frame
 * has drawn the model, or sooner if something is selected first (lazy.tsx).
 */
const SelectedFields = lazy(() => import("./SelectedFields.tsx").then((m) => m.SelectedFields));

/**
 * Where the fields go: one region, the last, that stays as they arrive, so nothing above it moves
 * or is made again; it is marked as busy until then.
 */
function FieldsArea({ m, ids }: { m: Model; ids: readonly string[] }) {
  const key = replaceKey(ids);
  // What an action asked the fields of this selection to open goes with the selection. They take
  // it as soon as they are there; still on their way, they would take it whenever these were
  // selected again.
  useEffect(
    () => () => {
      if (replaceAsked.peek() === key) replaceAsked.value = undefined;
      if (ids.length === 1 && asked.peek()?.id === ids[0]) asked.value = undefined;
    },
    [key],
  );
  return (
    <div class="insp-fields" data-testid="insp-fields" aria-busy={SelectedFields.loading.value}>
      <SelectedFields m={m} ids={ids} />
    </div>
  );
}

/**
 * The corner inspector (S5.5), with its arrangements: a chunk of its own, fetched the first time
 * a corner is selected (lazy.tsx).
 */
const CornerInspector = lazy(() => import("./CornerInspector.tsx").then((m) => m.CornerInspector));

const OTHER_WORDS: Partial<Record<RefKind, string>> = {
  "open-item": "An open item: resolve it in Problems.",
  supplier: "A supplier of the order: its card is on the Order & costs sheet.",
  record: "A record of the project: see Records.",
  unknown: "Nothing in the project is called this now: it may have been removed.",
};

function One({ m, id }: { m: Model; id: string }) {
  const key = cornerKey(id);
  if (key !== undefined) {
    const corner = drawnCorners.value.find((c) => c.key === key);
    return corner ? (
      <CornerInspector m={m} corner={corner} />
    ) : (
      <div class="props" data-testid="properties">
        <h2>Corner ({key.replaceAll(",", ", ")})</h2>
        <p class="sub">Nothing meets here now.</p>
      </div>
    );
  }
  const kind = refKind(m, id);
  const end = kind === "end" ? (id.split(".")[0] as string) : undefined;
  return (
    <div class="props" data-testid="properties" data-kind={kind}>
      <Head m={m} id={id} kind={kind} />
      <SelectionProblems m={m} ids={[id]} />
      {kind === "copy" && <CopyBody m={m} id={id} />}
      {kind === "item" && <ItemUses m={m} id={id} />}
      {end && (
        <p>
          An end of{" "}
          <button type="button" class="link" onClick={() => select([end], "replace")}>
            {entityName(m, end)}
          </button>
          .
        </p>
      )}
      {OTHER_WORDS[kind] && <p class="sub">{OTHER_WORDS[kind]}</p>}
      <FieldsArea m={m} ids={[id]} />
    </div>
  );
}

/** Several selected: how many of what, their actions and problems, then the fields they share. */
function Many({ m, ids }: { m: Model; ids: string[] }) {
  const kinds = new Map<RefKind, number>();
  for (const id of ids) {
    const k = refKind(m, id);
    kinds.set(k, (kinds.get(k) ?? 0) + 1);
  }
  return (
    <div class="props" data-testid="properties">
      <div class="insp-head">
        <h2>{ids.length} selected</h2>
        <ActionButtons m={m} />
      </div>
      <p class="sub">
        {[...kinds.entries()]
          .map(([k, n]) => plural(n, NOUN[k], k === "copy" ? "pattern copies" : undefined))
          .join(", ")}
      </p>
      <p class="ids">
        <EntityChips ids={ids} max={12} />
      </p>
      <SelectionProblems m={m} ids={ids} />
      <FieldsArea m={m} ids={ids} />
    </div>
  );
}

export function Inspector() {
  const m = model.value;
  const sel = [...selection.value];
  // Delete, Join and Replace, for the keys and the menus, while the inspector is shown.
  useEffect(() => inspectorActions(), []);
  // A bar's own actions (E4): split, reverse, holes.
  useEffect(() => barActions(), []);
  // E5's: Edit and Change connector on a connection, Explode a pattern, Replace a part.
  useEffect(() => editActions(), []);
  // The fields' chunk, once the model is drawn: the first draw does not wait for it, and the first
  // selection mostly finds it there.
  useEffect(
    () =>
      modelDrawn.subscribe((drawn) => {
        if (drawn) void SelectedFields.preload();
      }),
    [],
  );
  return (
    <>
      <DeleteFlow />
      {!m ? (
        <div class="panel-empty">No model yet.</div>
      ) : sel.length === 0 ? (
        // Nothing selected: the project panel (D-UX-4), S2's, in the inspector's place.
        <ProjectPanel />
      ) : sel.length > 1 ? (
        <Many m={m} ids={sel} />
      ) : (
        <One key={sel[0]} m={m} id={sel[0] as string} />
      )}
    </>
  );
}
