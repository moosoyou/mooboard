import { NextRequest, NextResponse } from "next/server";
import { COMPANY_HISTORY_FAILED_CACHE_CONTROL, companyHistoryCacheControl } from "@/lib/kbeauty/cachePolicy";
import { historyRecord } from "@/lib/kbeauty/companyHistory";
import { marketContext } from "@/lib/kbeauty/companyFold";
import {
  HISTORY_COMPANIES,
  foldCompanyHistory,
  historyFirstMonth,
  historyFxKeys,
  historyPartners,
  type CompanyHistoryFold,
} from "@/lib/kbeauty/companyHistoryFold";
import { syntheticRuns, syntheticTradeCells, tradeFixtureEnabled } from "@/lib/kbeauty/fixtures/tradeSynthetic";
import { FX_HISTORY_FROM, FX_SYMBOL, fxQuarterAverages, type FxAverage } from "@/lib/kbeauty/fx";
import { CUSTOMS_BANK_FROM, SAMPLE_BANNER, indexCells, residualEntries, tradeStatus } from "@/lib/kbeauty/trade";
import { ENTRY_PRIOR_MONTHS, RESIDUAL_ENTRIES, type EntryMark } from "@/lib/kbeauty/tradeNotes";
import { addMonths, expectedLatest, monthsBetween, type Period } from "@/lib/kbeauty/tradePeriods";
import { NAMED_PARTNERS, WORLD } from "@/lib/kbeauty/tradeRegions";
import { serviceKey } from "@/lib/kbeauty/tradeSource";
import { readTradeCellsPooled, readTradeRuns } from "@/lib/kbeauty/tradeStore.supabase";
import type { TradeCell, TradeRunRow } from "@/lib/kbeauty/tradeTypes";
import { fetchDailyHistory } from "@/lib/kbeauty/yahooDaily";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/**
 * One company per request: the packed customs rows for its mapped partners
 * and World from the earliest month a comparison needs (about 60 partners ×
 * 120 months for Amorepacific), the other named partners for the board month
 * and each declared entry's year only, read in partner groups side by side
 * (readTradeCellsPooled), one USD/KRW history back to
 * 2014-12-20 (skipped once every quarter it needs is memoised), and a fold
 * that runs in tens of milliseconds. Every provider read shares one budget
 * inside the limit, as in the companies route.
 */
export const maxDuration = 60;
const READ_BUDGET_MS = 45_000;

const NOT_PROVISIONED = /not configured|not provisioned|does not exist|could not find|schema cache|42P01|42703/i;

/**
 * Months read for the board month (trade.ts `boardMonth`): the newest month
 * with World and every named partner read. A company's own read covers only
 * its mapped partners, so the rest are read for these recent months alone —
 * about sixty partners × six months, one page — and the running point stops
 * at the same month as the Exports tab and the Companies quarter not yet filed.
 */
const BOARD_LOOKBACK_MONTHS = 6;

/**
 * Months the declared entries inside Rest of world are read over
 * (trade.residualEntries): each entry's month and the ENTRY_PRIOR_MONTHS
 * before it, for World and every named partner — Rest of world is World less
 * all of them. The other partners are read for those months too, but only
 * where the board read does not already reach (it starts at `boardSince`) and
 * never past the expected month; null when nothing more is needed.
 */
function entryReadSpan(boardSince: Period, expected: Period): { since: Period; until: Period } | null {
  const due = RESIDUAL_ENTRIES.filter((e) => e.period <= expected);
  if (!due.length) return null;
  const since = due.map((e) => addMonths(e.period, -ENTRY_PRIOR_MONTHS)).sort()[0];
  const until = [...due.map((e) => e.period).sort().slice(-1), addMonths(boardSince, -1)].sort()[0];
  return since <= until ? { since, until } : null;
}

/**
 * USD/KRW averages of FINISHED quarters, kept for the life of the server
 * instance: a quarter over is an average that can never change. Only a
 * withheld average (a short month, a quarter not over, a failed read) is
 * read again on the next request.
 */
const FX_MEMO = new Map<string, FxAverage>();

export interface CompanyHistoryPayload {
  generatedAt: string;
  companyId: string;
  state: "complete" | "partial";
  /** Which policy cached this answer (see `companyHistoryCacheControl`). */
  cacheKind: "complete" | "partial";
  /** Everything missing, named — feed-level and line-level. */
  gaps: string[];
  /**
   * The declared entries inside Rest of world the stored month still carries
   * (trade.residualEntries, on World and every named partner over each
   * entry's year): the words for the running quarter's letters
   * (HistoryRunning `letters`), listed once under the chart. Empty when the
   * store was not read or no entry is carried.
   */
  entries: EntryMark[];
  exports: {
    source: "banked" | "fixture" | "unavailable";
    /** Non-null only for the synthetic fixture — the UI must show it as a banner. */
    banner: string | null;
    state: string;
    message: string;
    latestBanked: Period | null;
    /** The partners read (the company's mapped regions' members, plus World). */
    partners: number;
  };
  fx: { symbol: typeof FX_SYMBOL; from: string; periods: number; withheld: number };
  history: CompanyHistoryFold;
}

/**
 * The ten-year view of one company (Release 3): its declared revenue by
 * region on each disclosed basis (lib/kbeauty/companyHistory, server-only)
 * against Korea Customs exports to the regions each line maps to, quarter by
 * quarter, with every declared break withheld. The arithmetic is the pure
 * fold in lib/kbeauty/companyHistoryFold.ts; this route only reads.
 *
 * `?company=amorepacific | lg-hnh | cosmax | kolmar-korea`.
 *
 * States:
 *  · 200 complete — every compared quarter's market read: cached six hours;
 *  · 200 partial, gaps named — an export month unread, a USD/KRW read failed,
 *    or the export store not read (fifteen minutes). The declared record is
 *    always there, so a failed feed is a named gap, never an empty card;
 *  · 400 / 404 — no company, or one without a ten-year view (uncached);
 *  · 500 — the fold threw: `no-store`.
 */
export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("company");
  const known = HISTORY_COMPANIES.map((c) => c.companyId);
  if (!id) return NextResponse.json({ error: `company is required: one of ${known.join(", ")}` }, { status: 400, headers: { "Cache-Control": COMPANY_HISTORY_FAILED_CACHE_CONTROL } });
  const record = historyRecord(id);
  if (!record) return NextResponse.json({ error: `no ten-year view for ${id}: one of ${known.join(", ")}` }, { status: 404, headers: { "Cache-Control": COMPANY_HISTORY_FAILED_CACHE_CONTROL } });
  try {
    const payload = await historyPayload(record, new Date());
    return NextResponse.json(payload, { headers: { "Cache-Control": companyHistoryCacheControl(payload.cacheKind) } });
  } catch (e) {
    return NextResponse.json(
      { error: `company history failed: ${e instanceof Error ? e.message : String(e)}` },
      { status: 500, headers: { "Cache-Control": COMPANY_HISTORY_FAILED_CACHE_CONTROL } },
    );
  }
}

async function historyPayload(record: NonNullable<ReturnType<typeof historyRecord>>, now: Date): Promise<CompanyHistoryPayload> {
  const nowMs = now.getTime();
  const deadline = nowMs + READ_BUDGET_MS;
  const keyConfigured = serviceKey() != null;
  const expected = expectedLatest(now);
  // Never before CUSTOMS_BANK_FROM, the span the comparison is verified for:
  // the bank reaches further back (the Exports tab's long run), and reading it
  // would extend every card's comparisons ("since 4Q17") to unreviewed quarters.
  const since = [historyFirstMonth(record), CUSTOMS_BANK_FROM].sort().at(-1)!;
  const partners = historyPartners(record);
  const boardSince = addMonths(expected, -BOARD_LOOKBACK_MONTHS);
  const others = [WORLD, ...NAMED_PARTNERS].filter((p) => !partners.includes(p));
  const entrySpan = entryReadSpan(boardSince, expected);

  const fxKeys = historyFxKeys(record);
  const fxNeeded = fxKeys.filter((k) => !FX_MEMO.has(k));

  const fixture = tradeFixtureEnabled();
  // `wide`: World and every named partner from the earliest month either the board or an entry needs.
  const wideFrom = [boardSince, ...(entrySpan ? [entrySpan.since] : [])].sort()[0];
  const tradeRead: Promise<{ cells: TradeCell[]; board: TradeCell[]; wide: TradeCell[]; runs: TradeRunRow[] } | { error: string }> = fixture
    ? Promise.resolve(
        (() => {
          const all = syntheticTradeCells({ through: expected, months: monthsBetween(since, expected) + 1 });
          return { cells: all.filter((c) => partners.includes(c.partner)), board: all.filter((c) => c.period >= boardSince), wide: all.filter((c) => c.period >= wideFrom), runs: syntheticRuns(expected) };
        })(),
      )
    : Promise.all([
        readTradeCellsPooled({ since, partners }),
        others.length ? readTradeCellsPooled({ since: boardSince, partners: others }) : Promise.resolve([]),
        others.length && entrySpan ? readTradeCellsPooled({ since: entrySpan.since, until: entrySpan.until, partners: others }) : Promise.resolve([]),
        readTradeRuns(),
      ]).then(
        ([cells, rest, entryRest, runs]) => ({
          cells,
          board: [...cells.filter((c) => c.period >= boardSince), ...rest],
          wide: [...cells.filter((c) => c.period >= wideFrom), ...entryRest, ...rest],
          runs,
        }),
        (e: unknown) => ({ error: e instanceof Error ? e.message : String(e) }),
      );
  const fxRead: Promise<{ bars: { date: string; close: number }[] } | { error: string } | null> = fxNeeded.length
    ? fetchDailyHistory(FX_SYMBOL, FX_HISTORY_FROM, nowMs, deadline).then(
        (h) => ({ bars: h.bars }),
        (e: unknown) => ({ error: e instanceof Error ? e.message : String(e) }),
      )
    : Promise.resolve(null);
  const [trade, fxHistory] = await Promise.all([tradeRead, fxRead]);

  // ── exports ──
  const gaps: string[] = [];
  let ex: CompanyHistoryPayload["exports"];
  let ctx = null as ReturnType<typeof marketContext> | null;
  let entries: EntryMark[] = [];
  let unavailable: string | undefined;
  if ("error" in trade) {
    const notProvisioned = NOT_PROVISIONED.test(trade.error);
    if (notProvisioned && !keyConfigured) {
      const st = tradeStatus({ latestBanked: null, runs: [], now, keyConfigured, source: "banked" });
      ex = { source: "unavailable", banner: null, state: st.state, message: st.message, latestBanked: null, partners: partners.length };
      unavailable = st.message;
    } else {
      const message = notProvisioned ? `Export store not provisioned: ${trade.error}` : `Export store could not be read: ${trade.error}`;
      ex = { source: "unavailable", banner: null, state: "failed", message, latestBanked: null, partners: partners.length };
      unavailable = message;
    }
  } else {
    ctx = trade.cells.length ? marketContext(trade.cells, { boardFrom: trade.board }) : null;
    entries = ctx ? residualEntries(indexCells(trade.wide)) : [];
    const source = fixture ? "fixture" : "banked";
    const st = tradeStatus({ latestBanked: ctx?.boardMonth ?? null, runs: trade.runs, now, keyConfigured, source });
    ex = { source, banner: fixture ? SAMPLE_BANNER : null, state: st.state, message: st.message, latestBanked: ctx?.boardMonth ?? null, partners: partners.length };
    if (!ctx) unavailable = st.message;
    else if (st.state !== "current") gaps.push(`Exports: ${st.message}`);
  }

  // ── USD/KRW, quarter by quarter ──
  const fx = new Map<string, FxAverage>();
  for (const k of fxKeys) {
    const m = FX_MEMO.get(k);
    if (m) fx.set(k, m);
  }
  if (fxHistory && "bars" in fxHistory) {
    for (const [k, avg] of fxQuarterAverages(fxHistory.bars, fxNeeded)) {
      fx.set(k, avg);
      if (avg.rate != null) FX_MEMO.set(k, avg);
    }
  } else if (fxHistory && "error" in fxHistory) {
    gaps.push(`USD/KRW: the read failed (${fxHistory.error}); USD growth is withheld and KRW growth kept.`);
  }

  const history = foldCompanyHistory({ record, market: ctx, marketUnavailable: unavailable, fx, entries });
  gaps.push(...history.gaps);
  const state = gaps.length ? "partial" : "complete";
  return {
    generatedAt: now.toISOString(),
    companyId: record.companyId,
    state,
    cacheKind: state,
    gaps,
    entries,
    exports: ex,
    fx: { symbol: FX_SYMBOL, from: FX_HISTORY_FROM, periods: fxKeys.length, withheld: fxKeys.filter((k) => fx.get(k)?.rate == null).length },
    history,
  };
}
