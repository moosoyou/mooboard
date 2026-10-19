import "server-only";

import { getSupabaseAdmin } from "@/lib/biopharma/supabaseClient";
import { missingSchema, pageAllConcurrent, type PageRun } from "./storePaging";
import type { ImportObs, ImportQtrObs } from "./importShare";
import { monthChunks, type BankedObs, type ImportObsRow, type ImportQtrRow, type ImportRunRow, type ImportRunStatus, type ImportStore } from "./importRefresh";
import type { ImportReporter, ImportSourceId, Quarter } from "./importSource";
import type { Period } from "./tradePeriods";

/**
 * Supabase store for the import-share view. Tables are created out-of-band by
 * scripts/kbeauty-imports.sql, and opened to the US (source 'census',
 * reporter 'US', currency 'USD') by scripts/kbeauty-imports-us.sql (the repo
 * convention: lib/kbeauty/tradeStore.supabase.ts); kb_import_obs gains its
 * kg column (weight, nullable), the tables' checks open to Australia (source
 * 'nfdh', reporter 'AU', currency 'AUD') and kb_import_qtr is created, all
 * by scripts/kbeauty-imports-koreas-share.sql.
 *
 *  kb_import_obs   the LATEST value per (source, reporter, partner, hs,
 *                  period) — upserted, so a re-statement replaces the value.
 *                  About 30,000 rows: Japan's origins since 2015 and the
 *                  EU-27's extra-EU partners since 2021 (under 20,000), and
 *                  the US's countries of origin and total since 2010 (about
 *                  14,300), and Australia's origins since Jul 2020
 *                  (about 3,800), HS 3304 only (Australia's: SITC 553.20,
 *                  which the UN's HS–SITC correspondence maps to HS 3304 —
 *                  importSource.NFDH_COMMODITY).
 *  kb_import_qtr   Australia's quarterly history, Jul 2005 – Jun 2020, per
 *                  origin and calendar quarter (about 3,600 rows) — a table
 *                  of its own, so no monthly reader can take a quarter for a
 *                  month. Upserted, never deleted.
 *  kb_import_runs  one row per source per run — the run log, append-only.
 *
 * Every read THROWS on failure, so the route can answer an uncached 500, and a
 * missing table throws a message `missingSchema` recognises, so the cron and
 * the route can say "not configured" instead.
 *
 * THE kg COLUMN IS OPTIONAL, IN EITHER ORDER. Code that reads weight can be
 * deployed before the owner runs scripts/kbeauty-imports-koreas-share.sql.
 * A read that asks for kg and meets Postgres's "column kb_import_obs.kg does
 * not exist" (42703) reads again without it — never a 500, and never the
 * "not provisioned" that `missingSchema` would make of that message, which
 * would empty the view — and its rows carry no kg, so the view leaves the
 * Value and weight row out. The refresh asks `kgStored` once per run, and
 * until the column exists writes rows with no kg field at all.
 */

const SQL_HINT = "run scripts/kbeauty-imports.sql";

function db() {
  const client = getSupabaseAdmin();
  if (!client) throw new Error("Supabase is not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)");
  return client;
}

function storeError(what: string, message: string): Error {
  return new Error(missingSchema(message) ? `${what}: import tables not provisioned — ${SQL_HINT} (${message})` : `${what} failed: ${message}`);
}

/** A store that is not set up: no Supabase config, or the SQL not run. */
export function importStoreNotProvisioned(message: string): boolean {
  return /not configured|not provisioned/i.test(message) || missingSchema(message);
}

/**
 * Whether both tables exist. True or false; a store that answers anything else
 * (down, a grant missing) throws — that must be loud, not "not configured".
 *
 * THE PROBE IS A GET, NEVER A HEAD. PostgREST answers a missing table with a
 * 404 and a PGRST205 body, but a HEAD answer has no body, and supabase-js
 * turns a 404 with an empty body into a 204 with NO error — so a HEAD probe
 * reported the tables present before the SQL had run, and the cron went on to
 * a 500 instead of its 200 'not_configured'. A GET carries the body, and a
 * table that exists always answers an array; a bare 404 (that 204, or a 404
 * whose body is not PostgREST's) is still "not there".
 */
export async function importTablesReady(): Promise<boolean> {
  let client;
  try {
    client = db();
  } catch {
    return false;
  }
  for (const table of ["kb_import_obs", "kb_import_runs"]) {
    const { data, error, status } = await client.from(table).select("*").limit(1);
    if (error) {
      if (missingSchema(error.message) || status === 404) return false;
      throw storeError(`${table} probe`, error.message);
    }
    if (!Array.isArray(data)) {
      if (status === 204 || status === 404) return false;
      throw storeError(`${table} probe`, `unexpected answer (HTTP ${status})`);
    }
  }
  return true;
}

/**
 * Pages one reporter's read may take: the largest, the US, is ~15 pages of 1,000 rows today; this is the backstop.
 *
 * Every paged read here is pageAllConcurrent (lib/kbeauty/storePaging.ts): page 0 for the count, then the
 * other pages side by side, put back in page order — the same rows in the same order as one page after
 * another, which cost a cold /api/kbeauty/imports 5–8 s from Vercel's iad1 (the US's 15 pages in a row).
 */
const MAX_OBS_PAGES = 60;

type ObsRecord = { reporter: string; partner: string; period: string; value: unknown; kg?: unknown };

/**
 * Postgres's answer to a select naming kg before scripts/kbeauty-imports-koreas-share.sql
 * ("column kb_import_obs.kg does not exist", code 42703 — PostgREST passes it
 * through on a read), or PostgREST's own to a write carrying it (PGRST204,
 * "Could not find the 'kg' column of 'kb_import_obs' in the schema cache").
 * Only the kg column: any other missing column or table is not this.
 */
export function kgColumnMissing(message: string): boolean {
  return /\bcolumn\s+"?(?:[\w]+\.)?"?kg"?\s+does not exist|could not find the 'kg' column/i.test(message);
}

const OBS_COLUMNS = "reporter,partner,period,value";

function toObs(r: ObsRecord): ImportObs {
  const value = Number(r.value);
  if (!Number.isFinite(value) || value < 0) throw new Error(`kb_import_obs: unexpected value for ${r.reporter} ${r.partner} ${r.period}: ${JSON.stringify(r.value)}`);
  const obs: ImportObs = { reporter: r.reporter as ImportReporter, partner: r.partner, period: r.period, value };
  // No kg key at all on a read without the column: the fold reads that as no weight, as it does a null.
  if (r.kg === undefined) return obs;
  if (r.kg === null) return { ...obs, kg: null };
  const kg = Number(r.kg);
  if (!Number.isFinite(kg) || kg < 0) throw new Error(`kb_import_obs: unexpected kg for ${r.reporter} ${r.partner} ${r.period}: ${JSON.stringify(r.kg)}`);
  return { ...obs, kg };
}

/**
 * A paged select, with kg when asked for — and, when the column is not there
 * yet, the same select without it: rows with no kg, not a failure.
 */
async function pageObs(label: string, kg: boolean, run: (columns: string) => PageRun<ObsRecord>): Promise<ObsRecord[]> {
  if (kg) {
    try {
      return await pageAllConcurrent<ObsRecord>(label, run(`${OBS_COLUMNS},kg`), MAX_OBS_PAGES);
    } catch (e) {
      if (!kgColumnMissing(e instanceof Error ? e.message : String(e))) throw e;
    }
  }
  return pageAllConcurrent<ObsRecord>(label, run(OBS_COLUMNS), MAX_OBS_PAGES);
}

/** Every banked row of one reporter, paged on the primary key's order so offset paging can neither repeat nor drop a row — with its weight once the kg column exists. */
export async function readImportObs(reporter: ImportReporter): Promise<ImportObs[]> {
  const rows = await pageObs("kb_import_obs read", true, (columns) => (from, to) =>
    db()
      .from("kb_import_obs")
      .select(columns, { count: "exact" })
      .eq("reporter", reporter)
      .eq("hs", "3304")
      .order("source", { ascending: true })
      .order("partner", { ascending: true })
      .order("period", { ascending: true })
      .range(from, to)
      .overrideTypes<ObsRecord[], { merge: false }>(),
  ).catch((e: unknown) => {
    const message = e instanceof Error ? e.message : String(e);
    throw missingSchema(message) ? new Error(`${message} — import tables not provisioned: ${SQL_HINT}`) : e;
  });
  return rows.map(toObs);
}

/**
 * Every reporter, side by side — each reading its own pages side by side, so at most 4 × PAGE_CONCURRENCY (24)
 * requests are in flight, and a cold read costs about four round trips (the US's page 0, then its 14 other pages
 * six at a time), not fifteen. Joined JP, EU-27, US, Australia, each in its table order, as before. Before
 * scripts/kbeauty-imports-us.sql (or, for Australia, -koreas-share.sql) a reporter's read is simply empty: a read
 * is never refused by the checks.
 */
export async function readAllImportObs(): Promise<ImportObs[]> {
  const [jp, eu, us, au] = await Promise.all([readImportObs("JP"), readImportObs("EU27"), readImportObs("US"), readImportObs("AU")]);
  return [...jp, ...eu, ...us, ...au];
}

type QtrRecord = { reporter: string; partner: string; quarter: string; value: unknown };

function toQtr(r: QtrRecord): ImportQtrObs {
  const value = Number(r.value);
  if (!Number.isFinite(value) || value < 0) throw new Error(`kb_import_qtr: unexpected value for ${r.reporter} ${r.partner} ${r.quarter}: ${JSON.stringify(r.value)}`);
  return { reporter: r.reporter as ImportReporter, partner: r.partner, quarter: r.quarter, value };
}

/**
 * Every stored quarter (Australia's history), paged on the primary key's
 * order. Any failure throws — a missing table (before
 * scripts/kbeauty-imports-koreas-share.sql) and a transient schema-cache
 * answer alike — and is never read as "no quarters": the route then leaves
 * out Australia's block alone, as it does when the read comes back with no
 * quarter beside stored Australian months (app/api/kbeauty/imports/route.ts).
 */
export async function readImportQtrs(): Promise<ImportQtrObs[]> {
  const rows = await pageAllConcurrent<QtrRecord>(
    "kb_import_qtr read",
    (from, to) =>
      db()
        .from("kb_import_qtr")
        .select("reporter,partner,quarter,value", { count: "exact" })
        .eq("source", "nfdh")
        .eq("reporter", "AU")
        .eq("hs", "3304")
        .order("partner", { ascending: true })
        .order("quarter", { ascending: true })
        .range(from, to)
        .overrideTypes<QtrRecord[], { merge: false }>(),
    MAX_OBS_PAGES,
  );
  return rows.map(toQtr);
}

/** The banked value of every key in these quarters, for the writer's comparison. */
async function readQuarters(q: { source: "nfdh"; reporter: "AU"; quarters: Quarter[] }): Promise<{ partner: string; quarter: Quarter; value: number }[]> {
  if (!q.quarters.length) return [];
  const rows = await pageAllConcurrent<QtrRecord>(
    "kb_import_qtr quarter read",
    (from, to) =>
      db()
        .from("kb_import_qtr")
        .select("reporter,partner,quarter,value", { count: "exact" })
        .eq("source", q.source)
        .eq("reporter", q.reporter)
        .eq("hs", "3304")
        .in("quarter", q.quarters)
        .order("partner", { ascending: true })
        .order("quarter", { ascending: true })
        .range(from, to)
        .overrideTypes<QtrRecord[], { merge: false }>(),
    MAX_OBS_PAGES,
  ).catch((e: unknown) => {
    throw storeError("kb_import_qtr quarter read", e instanceof Error ? e.message : String(e));
  });
  return rows.map((r) => {
    const o = toQtr(r);
    return { partner: o.partner, quarter: o.quarter, value: o.value };
  });
}

/** Upsert whole quarters per request, as whole months are (monthChunks, a quarter in a month's place). */
async function upsertQtr(rows: ImportQtrRow[]): Promise<void> {
  const now = new Date().toISOString();
  for (const chunk of monthChunks(rows.map((r) => ({ ...r, period: r.quarter })))) {
    const records = chunk.map(({ period: _period, ...r }) => ({ ...r, updated_at: now }));
    const { error } = await db().from("kb_import_qtr").upsert(records, { onConflict: "source,reporter,partner,hs,quarter" });
    if (error) throw storeError("kb_import_qtr upsert", error.message);
  }
}

/** The banked value of every key in these months — and its weight, with `kg` — for the writer's comparison. */
async function readMonths(q: { source: ImportSourceId; reporter: ImportReporter; periods: Period[]; kg?: boolean }): Promise<BankedObs[]> {
  if (!q.periods.length) return [];
  const rows = await pageObs("kb_import_obs month read", q.kg === true, (columns) => (from, to) =>
    db()
      .from("kb_import_obs")
      .select(columns, { count: "exact" })
      .eq("source", q.source)
      .eq("reporter", q.reporter)
      .eq("hs", "3304")
      .in("period", q.periods)
      .order("partner", { ascending: true })
      .order("period", { ascending: true })
      .range(from, to)
      .overrideTypes<ObsRecord[], { merge: false }>(),
  ).catch((e: unknown) => {
    throw storeError("kb_import_obs month read", e instanceof Error ? e.message : String(e));
  });
  return rows.map((r) => {
    const o = toObs(r);
    return o.kg === undefined ? { partner: o.partner, period: o.period, value: o.value } : { partner: o.partner, period: o.period, value: o.value, kg: o.kg };
  });
}

/**
 * Whether kb_import_obs has its kg column — one GET of that column alone
 * (never a HEAD: see importTablesReady). False on Postgres's "column … kg
 * does not exist"; anything else that is not an answer throws, as a store
 * failure.
 */
async function kgStored(): Promise<boolean> {
  const { data, error, status } = await db().from("kb_import_obs").select("kg").limit(1);
  if (error) {
    if (kgColumnMissing(error.message)) return false;
    throw storeError("kb_import_obs kg probe", error.message);
  }
  if (!Array.isArray(data)) throw storeError("kb_import_obs kg probe", `unexpected answer (HTTP ${status})`);
  return true;
}

/**
 * Upsert on the primary key: a changed value replaces the banked one, with its
 * updated_at. Whole months per request (monthChunks), each request one
 * statement — so a failure part-way never leaves a month half written, which
 * would move its share without a sign.
 */
async function upsertObs(rows: ImportObsRow[]): Promise<void> {
  const now = new Date().toISOString();
  for (const chunk of monthChunks(rows)) {
    const { error } = await db().from("kb_import_obs").upsert(chunk.map((r) => ({ ...r, updated_at: now })), { onConflict: "source,reporter,partner,hs,period" });
    if (error) throw storeError("kb_import_obs upsert", error.message);
  }
}

async function putRun(run: ImportRunRow): Promise<void> {
  const { error } = await db().from("kb_import_runs").insert({
    source: run.source,
    status: run.status,
    newest_period: run.newestPeriod,
    calls: run.calls,
    files: run.files,
    upserted: run.upserted,
    note: run.note,
  });
  if (error) throw storeError("kb_import_runs insert", error.message);
}

async function readRuns(limit = 50): Promise<ImportRunRow[]> {
  const { data, error } = await db()
    .from("kb_import_runs")
    .select("ran_at,source,status,newest_period,calls,files,upserted,note")
    .order("ran_at", { ascending: false })
    .limit(limit);
  if (error) throw storeError("kb_import_runs read", error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    ranAt: String(r.ran_at),
    source: r.source as ImportSourceId,
    status: r.status as ImportRunStatus,
    newestPeriod: (r.newest_period as string | null) ?? null,
    calls: Number(r.calls ?? 0),
    files: (r.files as string[] | null) ?? [],
    upserted: Number(r.upserted ?? 0),
    note: (r.note as string | null) ?? null,
  }));
}

/**
 * Whether any run of `source` (a layout_changed one aside) named `tag` among its files — one row looked up by the tag
 * itself, so no window of recent runs can miss it. The tag is quoted as an array element ("nfdh:imports.csv@…/crc").
 */
async function fileBanked(source: ImportSourceId, tag: string): Promise<boolean> {
  const { data, error } = await db()
    .from("kb_import_runs")
    .select("ran_at")
    .eq("source", source)
    .neq("status", "layout_changed")
    .contains("files", `{"${tag.replace(/["\\]/g, "\\$&")}"}`)
    .limit(1);
  if (error) throw storeError("kb_import_runs read", error.message);
  return (data ?? []).length > 0;
}

/** The store as the refresh uses it — an interface, so the cron's tests and the backfill run the same code against a fake. */
export const supabaseImportStore: ImportStore = { readMonths, upsertObs, putRun, readRuns, fileBanked, kgStored, readQuarters, upsertQtr };
