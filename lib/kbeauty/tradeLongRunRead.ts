import "server-only";
import { NextResponse } from "next/server";
import { TRADE_EMPTY_CACHE_CONTROL, TRADE_HISTORY_CACHE_CONTROL } from "./cachePolicy";
import { syntheticRuns, syntheticTradeCells, tradeFixtureEnabled } from "./fixtures/tradeSynthetic";
import { tradeServerTiming } from "./serverTiming";
import { LONG_RUN_FROM } from "./tradeCodes";
import type { TradeStatus } from "./trade";
import type { LongRunInput } from "./tradeLongRun";
import { expectedLatest, monthsBetween } from "./tradePeriods";
import { serviceKey } from "./tradeSource";
import { readTradeCellsPooled, readTradeRuns, type PooledReadStats } from "./tradeStore.supabase";

/** A store that is not set up — a distinct state from a store that is down. */
const NOT_PROVISIONED = /not configured|not provisioned|does not exist|could not find|schema cache|42P01|42703/i;

/**
 * The long run's read, shared by its two routes, each with its own fold:
 * /api/kbeauty/trade-history folds the whole payload (buildLongRunPayload,
 * the long-run view); /api/kbeauty/trade-records folds the All cosmetics
 * basis only and the record readings from it (the Monthly lede and the
 * Overview's Exports tile — about 3KB where the payload is about 135KB). One
 * read, one set of states, one cache policy; each route is cached at the edge
 * on its own, so each cache miss reads the store on its own.
 *
 * States, as /api/kbeauty/trade: the dev-only fixture (uncached); an UNCACHED
 * 500 when the store cannot be read; "not connected" (200) for missing tables
 * with no key, a loud 503 with one; otherwise 200 with the feed's status.
 * Cached six hours with a day of stale-while-revalidate when current
 * (TRADE_HISTORY_CACHE_CONTROL), fifteen minutes otherwise.
 *
 * Either the fold's result and the headers to serve it with (Cache-Control;
 * Server-Timing — read: ms, packed rows, partner groups; fold: ms, the whole
 * of `fold`), or the error answer itself.
 */
export async function readLongRun<T extends { status: TradeStatus }>(
  fold: (input: LongRunInput) => T,
): Promise<{ payload: T & { storeProvisioned?: false }; headers: Record<string, string> } | { error: NextResponse }> {
  const now = new Date();
  const keyConfigured = serviceKey() != null;

  if (tradeFixtureEnabled()) {
    const through = expectedLatest(now);
    const payload = fold({
      cells: syntheticTradeCells({ through, months: monthsBetween(LONG_RUN_FROM, through) + 1 }),
      runs: syntheticRuns(through),
      now,
      keyConfigured,
      source: "fixture",
    });
    return { payload, headers: { "Cache-Control": "no-store" } };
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
        const payload = fold({ cells: [], runs: [], now, keyConfigured, source: "banked" });
        return { payload: { ...payload, storeProvisioned: false }, headers: { "Cache-Control": TRADE_EMPTY_CACHE_CONTROL } };
      }
      return { error: NextResponse.json({ error: `trade store not provisioned: ${message}`, kind: "not_provisioned" }, { status: 503 }) };
    }
    return { error: NextResponse.json({ error: `trade history read failed: ${message}`, kind: "failed" }, { status: 500 }) };
  }
  const t1 = performance.now();
  const payload = fold({ cells, runs, now, keyConfigured, source: "banked" });
  const t2 = performance.now();
  return {
    payload,
    headers: {
      "Cache-Control": payload.status.state === "current" ? TRADE_HISTORY_CACHE_CONTROL : TRADE_EMPTY_CACHE_CONTROL,
      "Server-Timing": tradeServerTiming(t1 - t0, t2 - t1, stats),
    },
  };
}
