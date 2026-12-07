import { type Machining, machiningOf } from "../cutlist/cutlist.ts";
import { type Derived, derive } from "../derive/derive.ts";
import type { Diagnostic } from "../diagnostics.ts";
import { compareIds } from "../ids.ts";
import { QUANTUM, quantize } from "../quantum.ts";
import type { LockDiff } from "./diff.ts";
import type { Lock } from "./schema.ts";
import { lockItems } from "./source.ts";

/**
 * What a lock refresh does to the project (design §4.13: `lock update` shows "its effect", and a
 * correction "shows what it changes", principle 2): the document derived with each lock, and
 * what moves between them. Cut lengths, the machining on each bar, and derive's diagnostics. A
 * catalog item's box is also its body as a part, so a new box can move an access hole to another
 * face of a bar, and a new `fits` can clear a `fit` warning: each is listed here, never hidden.
 * The CLI prints it, headless and through a server, and the app tells it after its update fix.
 * Pure.
 */

export interface CutChange {
  bar: string;
  cut_mm: [number | null, number | null];
  centre_mm: [number | null, number | null];
}

/**
 * One operation on a bar that a refresh adds, removes or changes, in the cut list's terms (§5.3:
 * measured from a named end's long point). A changed one is the same kind and size, made by the
 * same entity, that is now on another face, at another place or to another depth. `by` names
 * that entity, when derive does.
 */
export interface MachiningChange {
  bar: string;
  change: "added" | "removed" | "changed";
  by?: string;
  /** Absent when it is added. */
  was?: Machining;
  /** Absent when it is removed. */
  now?: Machining;
}

/** A diagnostic of derive's that a refresh adds or removes, as derive gives it. */
export type DiagnosticChange = Diagnostic & { change: "added" | "removed" };

/**
 * A counted item that is not a bar or a part, whose count a refresh changes (§5.4: connectors,
 * fastener sets, stacks): a fastener set a catalog adds to a connector is bought at every hole,
 * so it goes on the BOM and the order. `opt` is the item's options, as the BOM keys a line.
 */
export interface HardwareChange {
  item: string;
  opt: Readonly<Record<string, string>>;
  qty: [number, number];
}

export interface LockEffect {
  cut: CutChange[];
  machining: MachiningChange[];
  hardware: HardwareChange[];
  diagnostics: DiagnosticChange[];
}

/**
 * The `lockUpdate` command's info (§6): the diff, its effect, and the entries kept and missing.
 * `lock update` prints it through a server, and the app tells its effect.
 */
export type LockUpdateInfo = LockDiff & LockEffect & { kept: string[]; missing: string[] };

const len = (x: number) => quantize(x, QUANTUM.len_mm);

/** Cut lengths, for the bars whose length moves (§4.13: "its effect"). */
export function cutEffect(a: Derived, b: Derived): CutChange[] {
  const ids = [...new Set([...a.bars.keys(), ...b.bars.keys()])].sort(compareIds);
  const out: CutChange[] = [];
  for (const id of ids) {
    const x = a.bars.get(id)?.lengths;
    const y = b.bars.get(id)?.lengths;
    const cut: [number | null, number | null] = [x ? len(x.cut) : null, y ? len(y.cut) : null];
    const centre: [number | null, number | null] = [
      x ? len(x.centre) : null,
      y ? len(y.centre) : null,
    ];
    if (cut[0] !== cut[1] || centre[0] !== centre[1]) {
      out.push({ bar: id, cut_mm: cut, centre_mm: centre });
    }
  }
  return out;
}

interface Op {
  m: Machining;
  by?: string;
  /** The whole operation, to find those that stay as they were. */
  key: string;
  /** What it is, wherever it is: kind, size and maker, to pair one that moved. */
  what: string;
}

function opsOf(d: Derived, bar: string): Op[] {
  const b = d.bars.get(bar);
  if (!b) return [];
  const ms = machiningOf(b);
  return b.ops.map((op, i) => {
    const m = ms[i] as Machining;
    const by = op.by;
    const size = m.op === "end-tap" ? m.thread : `${m.d_mm ?? ""}|${m.thread ?? ""}`;
    return {
      m,
      ...(by !== undefined ? { by } : {}),
      key: JSON.stringify([m, by ?? null]),
      what: JSON.stringify([m.op, size, by ?? null]),
    };
  });
}

/**
 * The machining on each bar, derived with each lock: per bar, in id order, the operations that
 * change (paired by kind, size and maker, in their order on the bar) and those that are removed,
 * then those added. Bars marked context count too, as their machining is made in place.
 */
export function machiningEffect(a: Derived, b: Derived): MachiningChange[] {
  const ids = [...new Set([...a.bars.keys(), ...b.bars.keys()])].sort(compareIds);
  const out: MachiningChange[] = [];
  for (const bar of ids) {
    const was = opsOf(a, bar);
    const now = opsOf(b, bar);
    const left = [...now];
    const gone: Op[] = [];
    for (const op of was) {
      const i = left.findIndex((o) => o.key === op.key);
      if (i >= 0) left.splice(i, 1);
      else gone.push(op);
    }
    for (const op of gone) {
      const i = left.findIndex((o) => o.what === op.what);
      const by = op.by !== undefined ? { by: op.by } : {};
      if (i < 0) {
        out.push({ bar, change: "removed", ...by, was: op.m });
        continue;
      }
      const [moved] = left.splice(i, 1) as [Op];
      out.push({ bar, change: "changed", ...by, was: op.m, now: moved.m });
    }
    for (const op of left) {
      out.push({ bar, change: "added", ...(op.by !== undefined ? { by: op.by } : {}), now: op.m });
    }
  }
  return out;
}

const diagnosticKey = (d: Diagnostic) =>
  JSON.stringify([d.severity, d.code, d.entity, d.field, d.refs, d.reason, d.message]);

/** Derive's diagnostics that one lock gives and the other does not: removed, then added. */
export function diagnosticsEffect(a: Derived, b: Derived): DiagnosticChange[] {
  const was = new Set(a.diagnostics.map(diagnosticKey));
  const now = new Set(b.diagnostics.map(diagnosticKey));
  return [
    ...a.diagnostics
      .filter((d) => !now.has(diagnosticKey(d)))
      .map((d) => ({ ...d, change: "removed" as const })),
    ...b.diagnostics
      .filter((d) => !was.has(diagnosticKey(d)))
      .map((d) => ({ ...d, change: "added" as const })),
  ];
}

/** What the built model counts of each hardware item, by item and options; context left out. */
function hardwareCounts(d: Derived): Map<string, HardwareChange> {
  const out = new Map<string, HardwareChange>();
  for (const h of d.hardware) {
    if (h.context) continue;
    const opt = Object.fromEntries(Object.entries(h.opt).sort(([x], [y]) => compareIds(x, y)));
    const key = JSON.stringify([h.item, opt]);
    const c = out.get(key) ?? { item: h.item, opt, qty: [0, 0] };
    c.qty[0] += h.qty;
    out.set(key, c);
  }
  return out;
}

/**
 * The hardware counts a refresh changes (connectors, fastener sets, stacks: §5.4), in item order
 * and then by options, with each count before and after; context left out, as the BOM leaves it.
 */
export function hardwareEffect(a: Derived, b: Derived): HardwareChange[] {
  const was = hardwareCounts(a);
  const now = hardwareCounts(b);
  const out: HardwareChange[] = [];
  for (const key of new Set([...was.keys(), ...now.keys()])) {
    const x = was.get(key);
    const y = now.get(key);
    const qty: [number, number] = [x?.qty[0] ?? 0, y?.qty[0] ?? 0];
    if (qty[0] === qty[1]) continue;
    const { item, opt } = (x ?? y) as HardwareChange;
    out.push({ item, opt, qty });
  }
  const optKey = (c: HardwareChange) => JSON.stringify(c.opt);
  return out.sort((p, q) => compareIds(p.item, q.item) || compareIds(optKey(p), optKey(q)));
}

/** All four, from the two models. */
export function effectOf(a: Derived, b: Derived): LockEffect {
  return {
    cut: cutEffect(a, b),
    machining: machiningEffect(a, b),
    hardware: hardwareEffect(a, b),
    diagnostics: diagnosticsEffect(a, b),
  };
}

/** The document derived with each lock, and what moves between them. */
export function lockEffect(raw: unknown, before: Lock, after: Lock): LockEffect {
  return effectOf(derive(raw, lockItems(before)), derive(raw, lockItems(after)));
}
