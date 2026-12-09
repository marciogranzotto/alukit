import { machiningText } from "../cutlist/format.ts";
import type { DiagnosticChange, HardwareChange, LockEffect, MachiningChange } from "./effect.ts";

/**
 * A lock refresh's effect in words (`effect.ts`): the lines `lock update` prints, headless and
 * through a server, and the app's notice after its update fix. The app loads this module only
 * when it has an effect to tell.
 */

const f = (x: number | null) => (x === null ? "(none)" : x.toFixed(2));

/** "b2 (c1): Ø18.00 hole … on face +y, 28.00 deep -> Ø18.00 hole … on face -y, 28.00 deep". */
export function machiningChangeText(c: MachiningChange): string {
  const what = (m: MachiningChange["was"]) => (m ? machiningText(m) : "(none)");
  return `${c.bar}${c.by ? ` (${c.by})` : ""}: ${what(c.was)} -> ${what(c.now)}`;
}

/** "added warn fit c1: …". */
export function diagnosticChangeText(d: DiagnosticChange): string {
  return `${d.change} ${d.severity} ${d.code} ${d.entity ? `${d.entity}: ` : ""}${d.message}`;
}

/** "forseti:PSM-8 0 -> 48", with its options when it has any: "forseti:X (finish black) 2 -> 4". */
export function hardwareChangeText(c: HardwareChange): string {
  const opt = Object.entries(c.opt).map(([k, v]) => `${k} ${v}`);
  return `${c.item}${opt.length > 0 ? ` (${opt.join(", ")})` : ""} ${c.qty[0]} -> ${c.qty[1]}`;
}

export function isEmptyEffect(e: LockEffect): boolean {
  return (
    e.cut.length === 0 &&
    e.machining.length === 0 &&
    e.hardware.length === 0 &&
    e.diagnostics.length === 0
  );
}

/** Each part that has something: its heading, and a line for each change. */
function sections(e: LockEffect): { heading: string; lines: string[] }[] {
  const out: { heading: string; lines: string[] }[] = [];
  if (e.cut.length > 0) {
    out.push({
      heading: "cut lengths:",
      lines: e.cut.map(
        (c) =>
          `${c.bar.padEnd(8)} cut ${f(c.cut_mm[0])} -> ${f(c.cut_mm[1])}  centre ${f(c.centre_mm[0])} -> ${f(c.centre_mm[1])}`,
      ),
    });
  }
  if (e.machining.length > 0) {
    out.push({ heading: "machining:", lines: e.machining.map(machiningChangeText) });
  }
  if (e.hardware.length > 0) {
    out.push({ heading: "hardware bought:", lines: e.hardware.map(hardwareChangeText) });
  }
  if (e.diagnostics.length > 0) {
    out.push({ heading: "diagnostics:", lines: e.diagnostics.map(diagnosticChangeText) });
  }
  return out;
}

/** As `lock update` prints it: each heading, then its lines indented by two spaces. */
export function effectLines(e: LockEffect): string[] {
  return sections(e).flatMap((s) => [s.heading, ...s.lines.map((l) => `  ${l}`)]);
}

/**
 * The same in one paragraph, for a notice: each heading and its lines, joined by semicolons,
 * the parts by full stops. Empty for an empty effect.
 */
export function effectText(e: LockEffect): string {
  const parts = sections(e).map(
    (s) => `${s.heading} ${s.lines.map((l) => l.replace(/\s+/g, " ")).join("; ")}`,
  );
  return parts.length > 0 ? `${parts.join(". ")}.` : "";
}

/** The entities an effect names: its bars, and its diagnostics' entities, each once. */
export function effectRefs(e: LockEffect): string[] {
  const ids = [
    ...e.cut.map((c) => c.bar),
    ...e.machining.map((c) => c.bar),
    ...e.diagnostics.flatMap((d) => (d.entity ? [d.entity] : [])),
  ];
  return [...new Set(ids)];
}
