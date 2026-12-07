import { randomUUID } from "node:crypto";
import { jsonText } from "#core/derive/output.ts";
import { diffLocks, isEmptyDiff, type LockDiff } from "#core/lock/diff.ts";
import { type LockEffect, type LockUpdateInfo, lockEffect } from "#core/lock/effect.ts";
import { effectLines } from "#core/lock/effect-text.ts";
import { pinLock } from "#core/lock/pin.ts";
import { documentRefs } from "#core/lock/refs.ts";
import { emptyLock, LOCK_FILE } from "#core/lock/schema.ts";
import { openLiveCatalogs } from "#core/project/open.ts";
import { readDocument, readLock, withEditLock, writeProject } from "#core/project/store.ts";
import { call, findServer, type ServerLink } from "../server/client.ts";
import { parseOptions, usageError } from "./args.ts";
import type { Io } from "./cli.ts";
import { diagnosticLine } from "./project.ts";
import { usageOf } from "./project-usage.ts";

/**
 * `alukit lock update <dir> [--item <id>]... [--dry-run] [--json]` (design §4.13): refreshes the
 * lock from the live catalogs and shows exactly what changes, entry by entry and field by field,
 * and its effect: how cut lengths move, which machining on which bar is added, removed or moved,
 * which hardware counts change (a fastener set is bought at every hole), and which of derive's
 * diagnostics come or go (`lock/effect.ts`). It reports them and writes all
 * the same, as a dry run shows them first (§14). A catalog correction reaches a project only this
 * way (call 11). When a server owns the project, the refresh is its `lockUpdate` command, a step
 * in its log (§6), so every tab sees it, and the command's answer carries the same effect; a dry
 * run reads the files and changes nothing either way.
 */

const LOCK_USAGE = usageOf("lock");

export const LOCKDIFF_SCHEMA = "alukit.lockdiff/1";

const NO_EFFECT: LockEffect = { cut: [], machining: [], hardware: [], diagnostics: [] };

function shown(v: unknown): string {
  if (v === undefined) return "(none)";
  const s = JSON.stringify(v);
  return s.length > 80 ? `${s.slice(0, 77)}...` : s;
}

const KIND_NAME = {
  items: "item",
  offers: "offer",
  sections: "section",
  materials: "material",
  grooves: "groove type",
  systems: "system",
} as const;

export function diffText(diff: LockDiff): string[] {
  const lines: string[] = [];
  for (const e of diff.entries) {
    lines.push(`  ${e.change} ${KIND_NAME[e.kind]} ${e.id}`);
    for (const f of e.fields ?? []) {
      lines.push(`      ${f.path || "(value)"}: ${shown(f.was)} -> ${shown(f.now)}`);
    }
  }
  for (const c of diff.catalogs) lines.push(`  catalog ${c.id}: ${c.change}`);
  return lines;
}

interface Outcome {
  dry: boolean;
  write: boolean;
  blocked: boolean;
  diff: LockDiff;
  effect: LockEffect;
  kept: string[];
  missing: string[];
}

/** What `lock update` found and did: printed the same way headless and through a server. */
function print(io: Io, json: boolean, o: Outcome): void {
  if (json) {
    io.out(
      jsonText({
        schema: LOCKDIFF_SCHEMA,
        dry_run: o.dry,
        written: o.write,
        entries: o.diff.entries,
        catalogs: o.diff.catalogs,
        cut: o.effect.cut,
        machining: o.effect.machining,
        hardware: o.effect.hardware,
        diagnostics: o.effect.diagnostics,
        kept: o.kept,
        missing: o.missing,
      }).trimEnd(),
    );
    return;
  }
  const n = o.diff.entries.length;
  io.out(`${LOCK_FILE}: ${n === 0 ? "no change" : `${n} change${n === 1 ? "" : "s"}`}`);
  for (const l of diffText(o.diff)) io.out(l);
  for (const l of effectLines(o.effect)) io.out(l);
  for (const k of o.kept) io.out(`kept ${k}: no longer in the live catalogs, pinned as it was`);
  for (const m of o.missing) io.err(`warn lock ${m}: in no catalog`);
  if (o.dry) io.out("dry run: nothing written");
  else if (o.blocked) io.err("not written: the catalogs have errors");
}

/** `lock update` as the server's `lockUpdate` command: one step of its log. */
async function updateThroughServer(
  link: ServerLink,
  only: string[] | undefined,
  io: Io,
  json: boolean,
): Promise<number> {
  try {
    const r = await call(link, "POST", "/api/commands", {
      commands: [{ cmd: "lockUpdate", args: only ? { items: only } : {} }],
      source: "cli",
      id: randomUUID(),
    });
    const body = r.body as {
      ok: boolean;
      kind?: string;
      message?: string;
      status?: { message?: string };
      failed?: { errors: { code: string; message: string }[] };
      results?: { info?: LockUpdateInfo }[];
    };
    if (!body.ok) {
      const why =
        body.kind === "read-only"
          ? `the project is read-only: ${body.status?.message ?? ""}`
          : body.kind === "refused"
            ? (body.failed?.errors ?? []).map((e) => `${e.code}: ${e.message}`).join("; ")
            : (body.message ?? `the server answered ${r.status}`);
      io.err(`alukit lock: not written: ${why}`);
      return 1;
    }
    const info = body.results?.[0]?.info;
    const diff: LockDiff = { entries: info?.entries ?? [], catalogs: info?.catalogs ?? [] };
    print(io, json, {
      dry: false,
      write: !isEmptyDiff(diff),
      blocked: false,
      diff,
      effect: info
        ? {
            cut: info.cut,
            machining: info.machining,
            hardware: info.hardware,
            diagnostics: info.diagnostics,
          }
        : NO_EFFECT,
      kept: info?.kept ?? [],
      missing: info?.missing ?? [],
    });
    return 0;
  } catch (e) {
    io.err(`alukit lock: the server at ${link.url} did not answer: ${(e as Error).message}`);
    return 1;
  }
}

export async function lockCommand(argv: readonly string[], io: Io): Promise<number> {
  const args = parseOptions(
    "lock",
    argv,
    {
      item: { type: "string", multiple: true },
      "dry-run": { type: "boolean" },
      json: { type: "boolean" },
    },
    LOCK_USAGE,
    io,
  );
  if (args === 2) return 2;
  const [sub, dir, ...extra] = args.positionals;
  if (sub !== "update") return usageError("lock", "the only subcommand is update", LOCK_USAGE, io);
  if (dir === undefined) return usageError("lock", "a project folder is needed", LOCK_USAGE, io);
  if (extra.length > 0)
    return usageError("lock", `unexpected argument ${extra[0]}`, LOCK_USAGE, io);
  const dry = args.values["dry-run"] === true;
  const only = args.values.item;
  if (!dry) {
    const link = await findServer(dir);
    if (link) return updateThroughServer(link, only, io, args.values.json === true);
  }

  const doc = await readDocument(dir);
  if (doc.value === undefined) {
    for (const d of doc.diagnostics) io.err(diagnosticLine(d));
    return 1;
  }
  const current = await readLock(dir);
  if (current.diagnostics.length > 0) {
    for (const d of current.diagnostics) io.err(diagnosticLine(d));
    // A partial refresh builds on the lock; a full one replaces it, so it repairs a broken lock.
    if (only) return 1;
    io.err(`${LOCK_FILE} is rebuilt from the live catalogs`);
  }
  const live = await openLiveCatalogs(dir, doc.value);
  for (const d of live.diagnostics) io.err(diagnosticLine(d));
  const before = current.value;
  const pinned = pinLock(
    live.set,
    documentRefs(doc.value),
    before,
    only ? { kind: "refresh", only } : { kind: "refresh" },
  );
  const diff = diffLocks(before ?? emptyLock(), pinned.lock);
  const effect = before ? lockEffect(doc.value, before, pinned.lock) : NO_EFFECT;
  const blocked = live.diagnostics.some((d) => d.severity === "error");
  const write = !dry && !blocked && (before === undefined || !isEmptyDiff(diff));
  if (write) await withEditLock(dir, () => writeProject(dir, undefined, pinned.lock));

  print(io, args.values.json === true, {
    dry,
    write,
    blocked,
    diff,
    effect,
    kept: pinned.kept,
    missing: pinned.missing,
  });
  return blocked ? 1 : 0;
}
