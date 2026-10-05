import { NextResponse } from "next/server";
import { TRADE_EMPTY_CACHE_CONTROL, TRADE_HISTORY_CACHE_CONTROL } from "@/lib/kbeauty/cachePolicy";
import { syntheticRuns, syntheticTradeCells, tradeFixtureEnabled } from "@/lib/kbeauty/fixtures/tradeSynthetic";
import { LONG_RUN_FROM } from "@/lib/kbeauty/tradeCodes";
import { buildLongRunPayload, type LongRunPayload } from "@/lib/kbeauty/tradeLongRun";
import { expectedLatest, monthsBetween } from "@/lib/kbeauty/tradePeriods";
import { tradeServerTiming } from "@/lib/kbeauty/serverTiming";
import { serviceKey } from "@/lib/kbeauty/tradeSource";
import { readTradeCellsPooled, readTradeRuns, type PooledReadStats } from "@/lib/kbeauty/tradeStore.supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/**
 * Every banked month from LONG_RUN_FROM: ~60 partners × ~296 months, about
 * 18,000 packed rows read in groups of three partners six at a time
 * (readTradeCellsPooled), then a fold over ~600,000 cells. With the stored
 * copy behind kb_trade_packed (scripts/kbeauty-trade-serving.sql) a group is
 * one fast page; on the live aggregate view it is several seconds. Sixty
 * seconds is margin, not a target — Server-Timing says what it took.
 */
export const maxDuration = 60;

export type { LongRunPayload };

/** A store that is not set up — a distinct state from a store that is down. */
const NOT_PROVISIONED = /not configured|not provisioned|does not exist|could not find|schema cache|42P01|42703/i;

/**
 * Korea Customs exports from 2002 for the Exports tab's "Since 2002" view,
 * folded server-side into a lean cube (lib/kbeauty/tradeLongRun.ts): per
 * basis, World by bucket and the total, and each destination's total; the
 * World device line; the lettered single-month entries, worded from the cells.
 * Every year, share and growth rate is computed in the browser from these
 * monthly series. Fetched only when the view opens; the Monthly view's route
 * (/api/kbeauty/trade) is untouched by it.
 *
 * States, as /api/kbeauty/trade: the dev-only fixture; an UNCACHED 500 when
 * the store cannot be read; "not connected" (200) for missing tables with no
 * key, a loud 503 with one; otherwise 200 with the feed's status. Cached six
 * hours with a day of stale-while-revalidate when current
 * (TRADE_HISTORY_CACHE_CONTROL), fifteen minutes otherwise.
 *
 * Server-Timing: read (ms, packed rows, partner groups) and fold (ms).
 */
export async function GET() {
  const now = new Date();
  const keyConfigured = serviceKey() != null;

  if (tradeFixtureEnabled()) {
    const through = expectedLatest(now);
    const payload = buildLongRunPayload({
      cells: syntheticTradeCells({ through, months: monthsBetween(LONG_RUN_FROM, through) + 1 }),
      runs: syntheticRuns(through),
      now,
      keyConfigured,
      source: "fixture",
    });
    return NextResponse.json(payload, { headers: { "Cache-Control": "no-store" } });
  }

  const stats: PooledReadStats = { rows: 0, groups: 0 };
  const t0 = performance.now();
  let cells;
  let runs;
  try {
    [cells, runs] = await Promise.all([readTradeCellsPooled({ since: LONG_RUN_FROM }, stats), readTradeRuns()]);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (NOT_PROVISIONED.test(message)) {
      if (!keyConfigured) {
        const payload = buildLongRunPayload({ cells: [], runs: [], now, keyConfigured, source: "banked" });
        return NextResponse.json({ ...payload, storeProvisioned: false }, { headers: { "Cache-Control": TRADE_EMPTY_CACHE_CONTROL } });
      }
      return NextResponse.json({ error: `trade store not provisioned: ${message}`, kind: "not_provisioned" }, { status: 503 });
    }
    return NextResponse.json({ error: `trade history read failed: ${message}`, kind: "failed" }, { status: 500 });
  }
  const t1 = performance.now();
  const payload = buildLongRunPayload({ cells, runs, now, keyConfigured, source: "banked" });
  const t2 = performance.now();
  return NextResponse.json(payload, {
    headers: {
      "Cache-Control": payload.status.state === "current" ? TRADE_HISTORY_CACHE_CONTROL : TRADE_EMPTY_CACHE_CONTROL,
      "Server-Timing": tradeServerTiming(t1 - t0, t2 - t1, stats),
    },
  });
}
