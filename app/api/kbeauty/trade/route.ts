import { NextRequest, NextResponse } from "next/server";
import { TRADE_CACHE_CONTROL, TRADE_EMPTY_CACHE_CONTROL } from "@/lib/kbeauty/cachePolicy";
import { syntheticRuns, syntheticTradeCells, tradeFixtureEnabled } from "@/lib/kbeauty/fixtures/tradeSynthetic";
import { DEFAULT_WINDOW_MONTHS, MAX_WINDOW_MONTHS, buildTradePayload, type TradePayload } from "@/lib/kbeauty/trade";
import { addMonths, expectedLatest } from "@/lib/kbeauty/tradePeriods";
import { tradeServerTiming } from "@/lib/kbeauty/serverTiming";
import { serviceKey } from "@/lib/kbeauty/tradeSource";
import { READ_PARTNERS, WORLD } from "@/lib/kbeauty/tradeRegions";
import { readTradeCellsPooled, readTradeRuns, readTradeVintages, type PooledReadStats } from "@/lib/kbeauty/tradeStore.supabase";
import { cellsAsOf } from "@/lib/kbeauty/companyFold";
import { cycleWindow, releaseCycleState, runDay } from "@/lib/kbeauty/tradeCycle";
import type { TradeCell, TradeRunRow, TradeVintage } from "@/lib/kbeauty/tradeTypes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** The packed view read in partner groups side by side (readTradeCellsPooled)
 *  plus a fold over ~150k cells (≈ 0.1-0.3 s locally). Sixty seconds is
 *  margin, not a target; Server-Timing says what a read took. */
export const maxDuration = 60;

export type { TradePayload };

/** A store that is not set up (no Supabase config, the SQL not run) — a
 *  distinct state from a store that is down. */
const NOT_PROVISIONED = /not configured|not provisioned|does not exist|could not find|schema cache|42P01|42703/i;

/**
 * Korea Customs export data for the Exports tab, folded server-side
 * (lib/kbeauty/trade.ts) — monthly series per basis × destination × bucket,
 * each month shown only when every member was read — plus the feed's status.
 *
 * States, in the order they are decided:
 *  - fixture (dev only): the synthetic series, marked `source: "fixture"` with
 *    the "Sample data — not real figures" banner.
 *  - store failure: an UNCACHED 500 ("failed") — never an empty board.
 *  - store not provisioned: with no key yet, that is simply the feed not being
 *    connected, answered as a 200 "not connected" state; WITH a key it is a
 *    misconfiguration, an uncached 503 naming the SQL to run.
 *  - otherwise a 200 whose `status` says current / not yet published /
 *    fetch failed / partial / not connected / nothing banked.
 *
 * Cached at the edge for six hours when the feed is current
 * (TRADE_CACHE_CONTROL); any other answer — empty, not connected, due,
 * awaiting release, partial, stale — for fifteen minutes, so the tab notices
 * the day the feed goes live and the run that banks a new month.
 */
export async function GET(req: NextRequest) {
  const now = new Date();
  const monthsParam = Number(req.nextUrl.searchParams.get("months"));
  const months =
    Number.isFinite(monthsParam) && monthsParam > 0 ? Math.min(MAX_WINDOW_MONTHS, Math.max(13, Math.trunc(monthsParam))) : DEFAULT_WINDOW_MONTHS;
  const keyConfigured = serviceKey() != null;

  if (tradeFixtureEnabled()) {
    const through = expectedLatest(now);
    const payload = buildTradePayload({
      cells: syntheticTradeCells({ through, months }),
      runs: syntheticRuns(through),
      now,
      keyConfigured,
      source: "fixture",
      windowMonths: months,
    });
    return NextResponse.json(payload, { headers: { "Cache-Control": "no-store" } });
  }

  // A year of slack behind the release calendar, so a store that is a few
  // months behind still fills its whole axis; the fold clamps the axis to
  // `since` either way.
  const since = addMonths(expectedLatest(now), -(months - 1) - 12);
  const stats: PooledReadStats = { rows: 0, groups: 0 };
  const t0 = performance.now();
  let cells;
  let log: RunLog;
  try {
    [cells, log] = await Promise.all([readTradeCellsPooled({ since, partners: [WORLD, ...READ_PARTNERS] }, stats), readRunLog()]);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (NOT_PROVISIONED.test(message)) {
      if (!keyConfigured) {
        const payload = buildTradePayload({ cells: [], runs: [], now, keyConfigured, source: "banked", windowMonths: months });
        return NextResponse.json({ ...payload, storeProvisioned: false }, { headers: { "Cache-Control": TRADE_EMPTY_CACHE_CONTROL } });
      }
      return NextResponse.json({ error: `trade store not provisioned: ${message}`, kind: "not_provisioned" }, { status: 503 });
    }
    return NextResponse.json({ error: `trade read failed: ${message}`, kind: "failed" }, { status: 500 });
  }

  const t1 = performance.now();
  const payload = buildTradePayload({
    cells,
    runs: log.runs,
    now,
    keyConfigured,
    source: "banked",
    windowMonths: months,
    since,
    settledCells: log.settledCells,
    storedRows: log.storedRows,
  });
  const t2 = performance.now();
  return NextResponse.json(payload, {
    headers: {
      "Cache-Control": payload.status.state === "current" ? TRADE_CACHE_CONTROL : TRADE_EMPTY_CACHE_CONTROL,
      "Server-Timing": tradeServerTiming(t1 - t0, t2 - t1, stats),
    },
  });
}

/** Run rows read: two months of daily cycle runs (14 a month) with room for
 *  history fills and manual runs, so the last complete cycle is in reach. */
const RUNS_READ = 60;

interface RunLog {
  runs: TradeRunRow[];
  settledCells: TradeCell[] | null;
  storedRows: TradeVintage[] | null;
}

/**
 * The run log, and the two reads it calls for, side by side with the cell
 * read:
 *  · while a release cycle is part-read (tradeCycle.ts), every figure of its
 *    re-read months, rebuilt as they stood at the end of the last complete
 *    cycle's `asOf` day — which months of Rest of world and the blocs the
 *    part-read has moved, and so carry no R until it completes (trade.ts
 *    `settled`). With no such day (a later run stored figures on the day the
 *    cycle completed, after its own), nothing is read: no R on the sums there;
 *  · after a monthly run that stored figures, those figures (first seen that
 *    day, in its cycle's months), for the feed line's breakdown.
 * Either read failing costs only what it feeds — no R on the sums in those
 * months, no breakdown — never the tab: the run log itself throws.
 */
async function readRunLog(): Promise<RunLog> {
  const runs = await readTradeRuns(RUNS_READ);
  const cycle = releaseCycleState(runs);
  const last = runs.find((r) => r.expectedPeriod != null) ?? null;
  const asOf = cycle.complete?.asOf ?? null;
  const pending = asOf && cycle.pending ? await readTradeVintages({ periods: cycle.pending.window }).catch(() => null) : null;
  const settledCells = pending && asOf ? cellsAsOf(pending, asOf) : null;
  let storedRows: TradeVintage[] | null = null;
  if (last?.newestPeriod && last.inserted > 0) {
    const day = runDay(last);
    const window = cycleWindow(last.newestPeriod);
    storedRows =
      pending && cycle.pending && window.every((p) => cycle.pending!.window.includes(p))
        ? pending.filter((v) => v.firstSeen === day)
        : await readTradeVintages({ periods: window, firstSeen: day }).catch(() => null);
  }
  return { runs, settledCells, storedRows };
}
