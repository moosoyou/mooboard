import "server-only";

import { getSupabaseAdmin } from "@/lib/biopharma/supabaseClient";
import { missingSchema, pageAll } from "./storePaging";
import { FLOW, SOURCE, type ObsRow } from "./tradePlan";
import type { Period } from "./tradePeriods";
import type { TradeCell, TradeRunRow, TradeVintage } from "./tradeTypes";

/**
 * Supabase-backed store for the Exports tab. Tables and views are created
 * out-of-band by scripts/kbeauty-trade.sql.
 *
 *  kb_trade_obs    append-only by grant: one row per (source, flow, line,
 *                  partner, month) per VINTAGE. The writer (tradePlan.ts)
 *                  inserts only a new cell or a changed value, so KCS's
 *                  monthly re-statements become dated vintages.
 *  kb_trade_packed a read view: the latest vintage of every cell, with its
 *                  first banked vintage, packed one row per (partner, month) with the
 *                  lines as a JSON object. That is ~60 rows a month instead of
 *                  ~2,000 — the difference between a five-page read and a
 *                  150-page one — and it bakes in NO definition: no bucket, no
 *                  region, no sum. Every definition stays in TypeScript and
 *                  applies at read time.
 *  kb_trade_run    one row per cron or backfill run.
 *
 * Every read THROWS on failure, so the route can answer an uncached 500. An
 * empty result means the store is empty, never that it could not be read.
 */

function db() {
  const client = getSupabaseAdmin();
  if (!client) throw new Error("Supabase is not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY) — refusing to no-op");
  return client;
}

function storeError(what: string, message: string): Error {
  return new Error(
    missingSchema(message)
      ? `${what}: trade tables not provisioned — run scripts/kbeauty-trade.sql (${message})`
      : `${what} failed: ${message}`,
  );
}

/** Packed rows per page request, so a whole-history backfill read of ~60
 *  partners × 130 months pages ~8 times, far inside this backstop. */
const MAX_PACKED_PAGES = 200;

type PackedCell = [number, number, number, number];

function isPackedCell(v: unknown): v is PackedCell {
  return Array.isArray(v) && v.length === 4 && v.every((x) => typeof x === "number" && Number.isFinite(x));
}

/**
 * Every cell's latest vintage (with its first banked vintage) for months in
 * [since..until], optionally for some partners only.
 *
 * Paged on (partner, period), which is unique within one source and flow —
 * the view's grouping key — so offset paging can neither repeat nor drop a
 * row. An unexpected cell shape throws: a view edited out from under this
 * reader must fail loud, not fold garbage.
 */
export async function readTradeCells(q: { since: Period; until?: Period; partners?: string[] }): Promise<TradeCell[]> {
  const rows = await pageAll<{ partner: string; period: string; cells: Record<string, unknown> }>(
    "kb_trade_packed read",
    (from, to) => {
      let b = db()
        .from("kb_trade_packed")
        .select("partner,period,cells", { count: "exact" })
        .eq("source", SOURCE)
        .eq("flow", FLOW)
        .gte("period", q.since);
      if (q.until) b = b.lte("period", q.until);
      if (q.partners?.length) b = b.in("partner", q.partners);
      return b.order("partner", { ascending: true }).order("period", { ascending: true }).range(from, to);
    },
    MAX_PACKED_PAGES,
  ).catch((e: unknown) => {
    const message = e instanceof Error ? e.message : String(e);
    // pageAll already names the read; add the fix when the view is missing.
    throw missingSchema(message) ? new Error(`${message} — trade tables not provisioned: run scripts/kbeauty-trade.sql`) : e;
  });

  const out: TradeCell[] = [];
  for (const r of rows) {
    for (const [hs10, v] of Object.entries(r.cells ?? {})) {
      if (!isPackedCell(v)) throw new Error(`kb_trade_packed: unexpected cell shape for ${r.partner} ${hs10} ${r.period}: ${JSON.stringify(v)}`);
      out.push({ partner: r.partner, hs10, period: r.period, value: v[0], qty: v[1], first: v[2], vintages: v[3] });
    }
  }
  return out;
}

/** Vintage rows per read: ~11 months × ~60 partners × 33 lines is ~22k rows,
 *  ~22 pages; this is the backstop, not a target. */
const MAX_VINTAGE_PAGES = 80;

/**
 * Every banked VINTAGE (not just the latest) of the cells in `periods`,
 * optionally for some lines and partners only, or only those first seen on
 * one KST day — what `nowcastAsOf` needs to rebuild what the board knew on a
 * past date, and what the Exports route needs to hold Rest of world and the
 * blocs at the last complete release cycle (tradeCycle.ts). Read from
 * kb_trade_obs itself, because the packed view keeps only the first and
 * latest vintage.
 *
 * Paged on (partner, period, hs10, first_seen), which is the table's primary
 * key within one source and flow, so offset paging can neither repeat nor
 * drop a row. A row that is not a finite non-negative number throws.
 */
export async function readTradeVintages(q: { periods: Period[]; codes?: string[]; partners?: string[]; firstSeen?: string }): Promise<TradeVintage[]> {
  if (!q.periods.length) return [];
  const rows = await pageAll<{ hs10: string; partner: string; period: string; value_usd: unknown; qty_kg: unknown; first_seen: string }>(
    "kb_trade_obs vintage read",
    (from, to) => {
      let b = db()
        .from("kb_trade_obs")
        .select("hs10,partner,period,value_usd,qty_kg,first_seen", { count: "exact" })
        .eq("source", SOURCE)
        .eq("flow", FLOW)
        .in("period", q.periods);
      if (q.codes?.length) b = b.in("hs10", q.codes);
      if (q.partners?.length) b = b.in("partner", q.partners);
      if (q.firstSeen) b = b.eq("first_seen", q.firstSeen);
      return b
        .order("partner", { ascending: true })
        .order("period", { ascending: true })
        .order("hs10", { ascending: true })
        .order("first_seen", { ascending: true })
        .range(from, to);
    },
    MAX_VINTAGE_PAGES,
  ).catch((e: unknown) => {
    const message = e instanceof Error ? e.message : String(e);
    throw missingSchema(message) ? new Error(`${message} — trade tables not provisioned: run scripts/kbeauty-trade.sql`) : e;
  });
  return rows.map((r) => {
    const value = Number(r.value_usd);
    const qty = Number(r.qty_kg);
    if (!Number.isFinite(value) || value < 0 || !Number.isFinite(qty) || qty < 0) {
      throw new Error(`kb_trade_obs: unexpected value for ${r.partner} ${r.hs10} ${r.period} ${r.first_seen}: ${JSON.stringify([r.value_usd, r.qty_kg])}`);
    }
    return { partner: r.partner, hs10: r.hs10, period: r.period, value, qty, firstSeen: String(r.first_seen).slice(0, 10) };
  });
}

/** Rows per insert. Well under PostgREST's request limits, and small enough
 *  that one slow insert cannot eat the cron's closing margin. */
export const OBS_CHUNK = 500;

/**
 * Append observations. ON CONFLICT DO NOTHING on the full key — the table has
 * no update grant, so nothing here can rewrite a banked vintage; a same-day
 * re-run of an identical row is a no-op, not an error. Throws on failure.
 */
export async function putTradeObs(rows: ObsRow[]): Promise<void> {
  for (let i = 0; i < rows.length; i += OBS_CHUNK) {
    const chunk = rows.slice(i, i + OBS_CHUNK);
    const { error } = await db()
      .from("kb_trade_obs")
      .upsert(chunk, { onConflict: "source,flow,hs10,partner,period,first_seen", ignoreDuplicates: true });
    if (error) throw storeError("kb_trade_obs insert", error.message);
  }
}

export async function putTradeRun(run: Omit<TradeRunRow, "ranAt">): Promise<void> {
  const { error } = await db().from("kb_trade_run").insert({
    source: SOURCE,
    status: run.status,
    expected_period: run.expectedPeriod,
    newest_period: run.newestPeriod,
    requested: run.requested,
    ok: run.ok,
    failed: run.failed,
    failed_keys: run.failedKeys,
    inserted: run.inserted,
    note: run.note,
  });
  if (error) throw storeError("kb_trade_run insert", error.message);
}

/** The newest runs, newest first. The status line needs only the last few. */
export async function readTradeRuns(limit = 30): Promise<TradeRunRow[]> {
  const { data, error } = await db()
    .from("kb_trade_run")
    .select("ran_at,status,expected_period,newest_period,requested,ok,failed,failed_keys,inserted,note")
    .eq("source", SOURCE)
    .order("ran_at", { ascending: false })
    .limit(limit);
  if (error) throw storeError("kb_trade_run read", error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    ranAt: String(r.ran_at),
    status: r.status as TradeRunRow["status"],
    expectedPeriod: (r.expected_period as string | null) ?? null,
    newestPeriod: (r.newest_period as string | null) ?? null,
    requested: Number(r.requested ?? 0),
    ok: Number(r.ok ?? 0),
    failed: Number(r.failed ?? 0),
    failedKeys: (r.failed_keys as string[] | null) ?? [],
    inserted: Number(r.inserted ?? 0),
    note: (r.note as string | null) ?? null,
  }));
}

/** The store as the refresh orchestrator uses it — an interface, so the cron's
 *  tests and the backfill can run the same orchestration against a fake. */
export const supabaseTradeStore = {
  readCells: readTradeCells,
  putObs: putTradeObs,
  putRun: putTradeRun,
};
