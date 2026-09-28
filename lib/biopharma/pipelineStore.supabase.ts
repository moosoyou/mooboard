import "server-only";

import { getSupabaseAdmin } from "./supabaseClient";
import type { PipelineChange, PipelineSeverity, ProgramRow } from "./pipelineDiff";
import type { PipelinePhase } from "./pipelineStats";
import { PAGED_ONLY_STATUSES, pagedEra, type EraRun, type PagedEra } from "./pipelineCapture";

/**
 * Server-only store for banked pipelines and their diffs. Schema in
 * scripts/pipeline-tables.sql (created out-of-band, repo convention).
 *
 * Same shape as the K-beauty shelf store: only the raw matrix is stored per
 * capture, every roll-up is computed on read, and writes FAIL LOUD — a
 * misconfigured cron must surface as a 500, never as a quiet no-op that leaves
 * the board looking merely uneventful.
 *
 * Paged reads. PostgREST caps an unbounded select at 1000 rows and says nothing
 * about it. A company's matrix is a few hundred rows, so a single day fits, but
 * the reads that span symbols or days page on a UNIQUE ordering regardless —
 * offset paging over a non-unique order duplicates and drops rows silently.
 */

const PROGRAMS = "pipeline_program";
const CHANGES = "pipeline_change";
const RUNS = "pipeline_run";
const PAGE_SIZE = 1000;
const MAX_PAGES = 20;

function db() {
  const client = getSupabaseAdmin();
  if (!client)
    throw new Error("Supabase is not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY) — refusing to no-op");
  return client;
}

async function pageAll<T>(
  label: string,
  run: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null; count: number | null }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const from = page * PAGE_SIZE;
    const { data, error, count } = await run(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`${label} failed: ${error.message}`);
    const batch = data ?? [];
    out.push(...batch);
    if (batch.length === 0) return out;
    if (count == null || out.length >= count) return out;
  }
  throw new Error(`${label} exceeded ${MAX_PAGES * PAGE_SIZE} rows — refusing to page further`);
}

interface ProgramDbRow {
  symbol: string;
  capture_date: string;
  asset_key: string;
  asset: string;
  indication: string;
  phase: string;
  nct_ids: string[] | null;
}

interface ChangeDbRow {
  symbol: string;
  capture_date: string;
  detected_at: string;
  kind: string;
  asset_key: string;
  asset: string;
  indication: string | null;
  prev_phase: string | null;
  next_phase: string | null;
  severity: string;
  nct_ids: string[] | null;
}

export interface BankedPipelineChange extends PipelineChange {
  captureDate: string;
  detectedAt: string;
}

export interface PipelineRun {
  symbol: string;
  captureDate: string;
  /** `rebaseline`, `reparse` and `truncated` are written only by the paged
   *  reader — see pipelineCapture.ts for what they mean and why they date the
   *  switch. */
  status: "ok" | "error" | "collapsed" | "empty" | "baseline" | "rebaseline" | "reparse" | "truncated";
  programs: number;
  changes: number;
  error?: string;
}

/** Bank one company's matrix for one capture day. Deduped on the primary key
 *  first: the same (asset, indication) can legitimately appear twice in a raw
 *  flatten when two trials share a program, and a batch containing it twice
 *  makes Postgres reject the whole upsert. */
export async function putPrograms(symbol: string, captureDate: string, rows: ProgramRow[]): Promise<number> {
  const byKey = new Map<string, ProgramDbRow>();
  for (const r of rows) {
    const k = `${r.assetKey}|${r.indication.toLowerCase().trim()}`;
    const prior = byKey.get(k);
    byKey.set(k, {
      symbol,
      capture_date: captureDate,
      asset_key: r.assetKey,
      asset: r.asset,
      indication: r.indication,
      phase: r.phase,
      nct_ids: [...new Set([...(prior?.nct_ids ?? []), ...r.nctIds])].sort(),
    });
  }
  const dbRows = [...byKey.values()];
  if (dbRows.length === 0) return 0;
  const { error } = await db()
    .from(PROGRAMS)
    .upsert(dbRows, { onConflict: "symbol,capture_date,asset_key,indication" });
  if (error) throw new Error(`${PROGRAMS} upsert failed: ${error.message}`);
  return dbRows.length;
}

/** The most recent banked matrix for a symbol captured strictly BEFORE `before`
 *  (ISO date). "Before" so a same-day re-run diffs against yesterday, not
 *  against itself. Null when nothing prior is banked. */
export async function getLatestPrograms(
  symbol: string,
  before: string,
): Promise<{ captureDate: string; rows: ProgramRow[] } | null> {
  const { data, error } = await db()
    .from(PROGRAMS)
    .select("capture_date")
    .eq("symbol", symbol)
    .lt("capture_date", before)
    .order("capture_date", { ascending: false })
    .limit(1);
  if (error) throw new Error(`${PROGRAMS} date read failed: ${error.message}`);
  const date = (data as { capture_date: string }[] | null)?.[0]?.capture_date;
  if (!date) return null;

  const rows = await pageAll<ProgramDbRow>(`${PROGRAMS} read`, (from, to) =>
    db()
      .from(PROGRAMS)
      .select("symbol,capture_date,asset_key,asset,indication,phase,nct_ids", { count: "exact" })
      .eq("symbol", symbol)
      .eq("capture_date", date)
      .order("asset_key", { ascending: true })
      .order("indication", { ascending: true })
      .range(from, to),
  );
  return {
    captureDate: date,
    rows: rows.map((r) => ({
      symbol: r.symbol,
      assetKey: r.asset_key,
      asset: r.asset,
      indication: r.indication,
      phase: r.phase as PipelinePhase,
      nctIds: r.nct_ids ?? [],
    })),
  };
}

export async function appendChanges(changes: PipelineChange[], captureDate: string, detectedAt: string): Promise<void> {
  if (changes.length === 0) return;
  const rows: ChangeDbRow[] = changes.map((c) => ({
    symbol: c.symbol,
    capture_date: captureDate,
    detected_at: detectedAt,
    kind: c.kind,
    asset_key: c.assetKey,
    asset: c.asset,
    indication: c.indication,
    prev_phase: c.prevPhase,
    next_phase: c.nextPhase,
    severity: c.severity,
    nct_ids: c.nctIds,
  }));
  const { error } = await db().from(CHANGES).insert(rows);
  if (error) throw new Error(`${CHANGES} insert failed: ${error.message}`);
}

export async function putRun(run: PipelineRun): Promise<void> {
  const { error } = await db().from(RUNS).insert({
    symbol: run.symbol,
    capture_date: run.captureDate,
    status: run.status,
    programs: run.programs,
    changes: run.changes,
    error: run.error ?? null,
  });
  if (error) throw new Error(`${RUNS} insert failed: ${error.message}`);
}

/**
 * The run-log evidence of when the paged reader took over (see
 * pipelineCapture.ts). Only the paged-only statuses are read — a handful of rows
 * at the switch, then only the rare truncated read. Throws on failure: guessing
 * "no switch yet" would re-baseline sponsors that are already on the new base.
 */
export async function getPagedEra(): Promise<PagedEra> {
  const rows = await pageAll<{ symbol: string; capture_date: string; status: string }>(`${RUNS} era`, (from, to) =>
    db()
      .from(RUNS)
      .select("symbol,capture_date,status", { count: "exact" })
      .in("status", [...PAGED_ONLY_STATUSES])
      .order("capture_date", { ascending: true })
      .order("symbol", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to),
  );
  const runs: EraRun[] = rows.map((r) => ({ symbol: r.symbol, captureDate: r.capture_date, status: r.status }));
  return pagedEra(runs);
}

/**
 * The PostgREST `or` filter that keeps everything EXCEPT `symbols`' changes
 * captured on or before `through`. Symbols carry dots ("RO.SW", "600276.SS"),
 * which are reserved in filter syntax, so every list value is double-quoted.
 * Verified read-only against the live table 2026-09-28 with the nine symbols
 * the first paged run is expected to re-baseline (the eight over 200 active
 * trials, plus GSK) through 09-27: 72 of 5,854 rows remain.
 */
export function legacyNoiseFilter(exclude: { symbols: string[]; through: string }): string {
  const list = exclude.symbols.map((v) => `"${v.replace(/"/g, "")}"`).join(",");
  return `symbol.not.in.(${list}),capture_date.gt.${exclude.through}`;
}

/**
 * Banked changes, newest first. Throws on a store failure rather than returning
 * [] — the read route turns that into a 500 so the UI can say "couldn't load"
 * instead of a FALSE "no changes". Only a genuinely empty table yields [].
 *
 * `exclude` drops `symbols`' changes captured on or before `through` IN the
 * query, not after it: the legacy noise is ~400 rows a weekday, so filtering a
 * fetched page of `limit` would leave it nearly empty while real changes sat
 * just past the cap.
 */
export async function listChanges(filter: {
  symbols?: string[];
  since?: string;
  severities?: PipelineSeverity[];
  exclude?: { symbols: string[]; through: string } | null;
  limit: number;
}): Promise<BankedPipelineChange[]> {
  let q = db().from(CHANGES).select("*");
  if (filter.symbols?.length) q = q.in("symbol", filter.symbols);
  if (filter.since) q = q.gte("detected_at", filter.since);
  if (filter.severities?.length) q = q.in("severity", filter.severities);
  if (filter.exclude?.symbols.length) {
    q = q.or(legacyNoiseFilter(filter.exclude));
  }
  q = q.order("detected_at", { ascending: false }).order("id", { ascending: false }).limit(filter.limit);
  const { data, error } = await q;
  if (error) throw new Error(`${CHANGES} read failed: ${error.message}`);
  return ((data as ChangeDbRow[]) ?? []).map((r) => ({
    symbol: r.symbol,
    kind: r.kind as PipelineChange["kind"],
    assetKey: r.asset_key,
    asset: r.asset,
    indication: r.indication,
    prevPhase: (r.prev_phase as PipelinePhase | null) ?? null,
    nextPhase: (r.next_phase as PipelinePhase | null) ?? null,
    severity: r.severity as PipelineSeverity,
    nctIds: r.nct_ids ?? [],
    captureDate: r.capture_date,
    detectedAt: r.detected_at,
  }));
}

/**
 * Per-symbol capture history from the run log: latest successful capture date
 * and how many distinct successful captures exist (capped at 2 — the UI only
 * needs to know "none", "one, so no diff yet" or "two or more").
 *
 * A `rebaseline` or `reparse` restarts the count. Each is banked like a
 * baseline and diffed against nothing, so a symbol whose only capture since is
 * one of them has NOT been compared yet — counting the captures before it would
 * let the UI call that "quiet". `truncated` reads were never banked and never
 * count.
 */
export async function captureSummary(
  symbols: string[],
): Promise<Record<string, { latest: string; captures: number }>> {
  // An empty list means the WHOLE covered universe, not "nothing". On a
  // baseline day there are no changes to derive symbols from, and summarising
  // only the symbols that had changes reported 45 fresh baselines as "nothing
  // banked". The run log is the source of truth for what was captured.
  const rows = await pageAll<{ symbol: string; capture_date: string; status: string }>(`${RUNS} summary`, (from, to) => {
    let q = db()
      .from(RUNS)
      .select("symbol,capture_date,status", { count: "exact" })
      .in("status", ["ok", "baseline", "rebaseline", "reparse"]);
    if (symbols.length > 0) q = q.in("symbol", symbols);
    return q
      .order("symbol", { ascending: true })
      .order("capture_date", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to);
  });
  return summarizeCaptures(rows);
}

/** Pure half of captureSummary — exported for tests. */
export function summarizeCaptures(
  rows: { symbol: string; capture_date: string; status: string }[],
): Record<string, { latest: string; captures: number }> {
  const out: Record<string, { latest: string; captures: number }> = {};
  const seen = new Map<string, Set<string>>();
  const restart = new Map<string, string>();
  for (const r of rows) {
    const s = seen.get(r.symbol) ?? new Set<string>();
    s.add(r.capture_date);
    seen.set(r.symbol, s);
    if (!out[r.symbol]) out[r.symbol] = { latest: r.capture_date, captures: 0 };
    if (r.capture_date > out[r.symbol].latest) out[r.symbol].latest = r.capture_date;
    const restarts = r.status === "rebaseline" || r.status === "reparse";
    if (restarts && r.capture_date > (restart.get(r.symbol) ?? "")) restart.set(r.symbol, r.capture_date);
  }
  for (const [sym, dates] of seen) {
    const from = restart.get(sym) ?? "";
    out[sym].captures = Math.min(2, [...dates].filter((d) => d >= from).length);
  }
  return out;
}
