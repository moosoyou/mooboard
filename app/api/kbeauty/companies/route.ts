import { NextRequest, NextResponse } from "next/server";
import { COMPANIES_ASOF_PAST_CACHE_CONTROL, TRADE_EMPTY_CACHE_CONTROL, companiesCacheControl } from "@/lib/kbeauty/cachePolicy";
import { COMPANY_DRIVERS } from "@/lib/kbeauty/companyDrivers";
import { recordOnBoard } from "@/lib/kbeauty/companyDriversArchive";
import { QUARTER_METHOD_FROM } from "@/lib/kbeauty/companyRules";
import { COMPANY_HISTORIES } from "@/lib/kbeauty/companyHistory";
import {
  buildCompaniesPayload,
  marketContext,
  nowcastAsOf,
  quarterAfter,
  quarterWindow,
  trackRecordMonths,
  spanKey,
  type CompaniesParts,
  type CompaniesPayload,
  type NowcastFold,
} from "@/lib/kbeauty/companyFold";
import { resolvedMembers } from "@/lib/kbeauty/equityBasket";
import { computeEquityIndex, krxClosedThrough, type BenchmarkIn, type EquityIndexResult, type MemberIn } from "@/lib/kbeauty/equityIndex";
import { syntheticRuns, syntheticTradeCells, tradeFixtureEnabled } from "@/lib/kbeauty/fixtures/tradeSynthetic";
import { FX_SYMBOL, fxPeriodAverage, type FxAverage } from "@/lib/kbeauty/fx";
import { publishedKrxHolidays } from "@/lib/kbeauty/krxHolidays";
import { SAMPLE_BANNER, tradeStatus } from "@/lib/kbeauty/trade";
import { ALL_TRADE_CODES } from "@/lib/kbeauty/tradeCodes";
import { entryReadSpan } from "@/lib/kbeauty/tradeNotes";
import { addMonths, expectedLatest, kstDate, monthsBetween } from "@/lib/kbeauty/tradePeriods";
import { NAMED_PARTNERS, WORLD } from "@/lib/kbeauty/tradeRegions";
import { serviceKey } from "@/lib/kbeauty/tradeSource";
import { readTradeCellsPooled, readTradeRuns, readTradeVintages } from "@/lib/kbeauty/tradeStore.supabase";
import type { TradeCell, TradeRunRow } from "@/lib/kbeauty/tradeTypes";
import { fetchDailyHistory, type DailyHistory } from "@/lib/kbeauty/yahooDaily";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/**
 * 17 daily histories (14 tickers, two indices, USD/KRW) four at a time, plus
 * ~2 pages of packed trade rows and a fold that runs in milliseconds. Every
 * provider read shares one budget well inside the limit (as in the
 * equity-index route), so a slow provider ends in a read that fails by name
 * and a partial answer, never a platform kill with no body.
 */
export const maxDuration = 60;
const READ_BUDGET_MS = 45_000;
const CONCURRENCY = 4;

export type { CompaniesPayload };

/** Price history fetched back this far, so 1Y and YTD have a start inside it. */
const PRICE_MONTHS = 13;
/** Lead before the price base, so a member with no bar on the base session still has a close to carry. */
const PRICE_LEAD_DAYS = 21;

const NOT_PROVISIONED = /not configured|not provisioned|does not exist|could not find|schema cache|42P01|42703/i;

/**
 * Completed USD/KRW period averages, kept for the life of the server
 * instance. A finished half's average can never change, so once read it is
 * not read again; only a withheld average (a short month, a period not over,
 * a failed read) is retried on the next request.
 */
const FX_MEMO = new Map<string, FxAverage>();

/**
 * The 10-year register's events by company. Applied to each record before it
 * is folded (companyFold.applyRegister): a compared line whose window a
 * declared acquisition, disposal or exit touches is not compared — the same
 * like-for-like rule the 10-year view applies.
 */
const REGISTERS = new Map(COMPANY_HISTORIES.map((r) => [r.companyId, r.events] as const));

async function pooled<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

function daysBefore(ymd: string, days: number): string {
  return new Date(Date.parse(`${ymd}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
}

function monthsBefore(ymd: string, months: number): string {
  const p = addMonths(ymd.slice(0, 7), -months);
  return `${p}-${ymd.slice(8, 10) > "28" ? "28" : ymd.slice(8, 10)}`;
}

type Read = { symbol: string; ok: true; history: DailyHistory } | { symbol: string; ok: false; error: string; gone: boolean };

/**
 * Per-company driver data for the Companies view: each company's declared
 * revenue by region (lib/kbeauty/companyDrivers.ts) against Korea Customs
 * exports to those regions in its categories, the quarter not yet filed, and
 * its share price against its own exchange's index. The arithmetic is the
 * pure fold in lib/kbeauty/companyFold.ts; this route only reads.
 *
 * States:
 *  · 200 complete — every read in and every line compared; cached until the
 *    next KRX close (≤ 6 h).
 *  · 200 partial, gaps named — the export feed behind or a line's markets not
 *    fully read (15 min), or a price / FX / store read failed (5 min, no SWR).
 *    The declared records are always there, so a failed feed is a named gap,
 *    never an empty board.
 *  · 500, uncached — the fold itself threw.
 *
 * `?asOf=YYYY-MM-DD[&quarter=YYYY-Qn]` is the track-record mode: the quarter
 * not yet filed at the end of that KST day — the market side rebuilt exactly
 * from the banked vintages, the lines and weights from the record that was on
 * the board that day (companyDriversArchive.recordOnBoard) and the register as
 * it stood then (companyFold.registerAsOf) — no prices, no FX. Always under the
 * current method: for a day before QUARTER_METHOD_FROM the answer says, in
 * `method.note`, that the board then weighed by the latest disclosed mix. A
 * past day is immutable and cached for a day.
 */
export async function GET(req: NextRequest) {
  const now = new Date();
  const quarter = req.nextUrl.searchParams.get("quarter") ?? undefined;
  if (quarter !== undefined && !/^\d{4}-Q[1-4]$/.test(quarter)) {
    return NextResponse.json({ error: "quarter must look like 2026-Q3" }, { status: 400 });
  }
  const asOf = req.nextUrl.searchParams.get("asOf");
  if (asOf !== null) return trackRecord(asOf, quarter, now);

  try {
    const payload = await livePayload(now, quarter);
    return NextResponse.json(payload, { headers: { "Cache-Control": companiesCacheControl(now.getTime(), payload.cacheKind) } });
  } catch (e) {
    return NextResponse.json({ error: `companies failed: ${e instanceof Error ? e.message : String(e)}` }, { status: 500 });
  }
}

async function livePayload(now: Date, quarter: string | undefined): Promise<CompaniesPayload> {
  const drivers = COMPANY_DRIVERS;
  const keyConfigured = serviceKey() != null;
  const nowMs = now.getTime();
  const deadline = nowMs + READ_BUDGET_MS;

  // ── what to read ──
  const expected = expectedLatest(now);
  // Every company's prior window, and a year behind the running quarter for
  // the quarter not yet filed.
  const since = [...drivers.map((d) => d.prior.from), ...drivers.map((d) => quarterWindow(quarterAfter(d.current.to)).from), addMonths(expected, -14)].sort()[0];
  // A declared entry's year (its month and the ENTRY_PRIOR_MONTHS before), for World and every named partner,
  // where `since` no longer reaches it: the quarter not yet filed can still compare against the entry's quarter.
  const entrySpan = entryReadSpan(since, expected);
  const entryPartners = [WORLD, ...NAMED_PARTNERS];
  const closedThrough = krxClosedThrough(nowMs);
  const priceBase = monthsBefore(closedThrough, PRICE_MONTHS);
  const priceFrom = daysBefore(priceBase, PRICE_LEAD_DAYS);
  const spans = [...new Map(drivers.flatMap((d) => [d.current, d.prior]).map((s) => [spanKey(s), s])).values()];
  const fxNeeded = spans.some((s) => !FX_MEMO.has(spanKey(s)));
  const fxFrom = daysBefore(`${spans.map((s) => s.from).sort()[0]}-01`, 7);

  const members = resolvedMembers().filter((m) => drivers.some((d) => d.companyId === m.companyId));
  const priceSymbols = ["^KS11", "^KQ11", ...members.map((m) => m.ticker)];
  const reads: { symbol: string; from: string }[] = [
    ...priceSymbols.map((symbol) => ({ symbol, from: priceFrom })),
    ...(fxNeeded ? [{ symbol: FX_SYMBOL, from: fxFrom }] : []),
  ];

  // ── read: trade store and the provider, side by side ──
  const fixture = tradeFixtureEnabled();
  const tradeRead: Promise<{ cells: TradeCell[]; entryCells: TradeCell[]; runs: TradeRunRow[] } | { error: string }> = fixture
    ? Promise.resolve({
        cells: syntheticTradeCells({ through: expected, months: monthsBetween(since, expected) + 1 }),
        entryCells: entrySpan
          ? syntheticTradeCells({ through: entrySpan.until, months: monthsBetween(entrySpan.since, entrySpan.until) + 1 }).filter((c) => entryPartners.includes(c.partner))
          : [],
        runs: syntheticRuns(expected),
      })
    : Promise.all([
        readTradeCellsPooled({ since }),
        // The entry's year only letters figures: if it cannot be read, the letter goes (residualEntries
        // words nothing on a year not read in full), never the market context the main read gives.
        entrySpan ? readTradeCellsPooled({ since: entrySpan.since, until: entrySpan.until, partners: entryPartners }).catch((): TradeCell[] => []) : Promise.resolve([]),
        readTradeRuns(),
      ]).then(
        ([cells, entryCells, runs]) => ({ cells, entryCells, runs }),
        (e: unknown) => ({ error: e instanceof Error ? e.message : String(e) }),
      );
  const [trade, yahoo] = await Promise.all([
    tradeRead,
    pooled(reads, CONCURRENCY, async ({ symbol, from }): Promise<Read> => {
      try {
        return { symbol, ok: true, history: await fetchDailyHistory(symbol, from, nowMs, deadline) };
      } catch (e) {
        return { symbol, ok: false, error: e instanceof Error ? e.message : String(e), gone: (e as { status?: number })?.status === 404 };
      }
    }),
  ]);
  const read = new Map(yahoo.map((r) => [r.symbol, r]));

  // ── exports ──
  let ex: CompaniesParts["exports"];
  if ("error" in trade) {
    const notProvisioned = NOT_PROVISIONED.test(trade.error);
    if (notProvisioned && !keyConfigured) {
      const st = tradeStatus({ latestBanked: null, runs: [], now, keyConfigured, source: "banked" });
      ex = { ctx: null, source: "unavailable", banner: null, state: st.state, message: st.message, behind: true, readFailed: false, unavailable: st.message };
    } else {
      const message = notProvisioned ? `Export store not provisioned: ${trade.error}` : `Export store could not be read: ${trade.error}`;
      ex = { ctx: null, source: "unavailable", banner: null, state: "failed", message, behind: true, readFailed: true, unavailable: message };
    }
  } else {
    const ctx = trade.cells.length ? marketContext(trade.cells) : null;
    const source = fixture ? "fixture" : "banked";
    const st = tradeStatus({ latestBanked: ctx?.boardMonth ?? null, runs: trade.runs, now, keyConfigured, source });
    ex = {
      ctx,
      source,
      banner: fixture ? SAMPLE_BANNER : null,
      state: st.state,
      message: st.message,
      behind: st.state !== "current",
      readFailed: false,
      ...(ctx ? {} : { unavailable: st.message }),
    };
  }

  // ── USD/KRW ──
  const fx = new Map<string, FxAverage>();
  const fxRead = read.get(FX_SYMBOL);
  for (const s of spans) {
    const k = spanKey(s);
    const memo = FX_MEMO.get(k);
    if (memo) {
      fx.set(k, memo);
      continue;
    }
    if (!fxRead) continue;
    const avg = fxRead.ok
      ? fxPeriodAverage(fxRead.history.bars, s)
      : { ...fxPeriodAverage([], s), withheld: `the USD/KRW read failed (${fxRead.error})` };
    fx.set(k, avg);
    if (avg.rate != null) FX_MEMO.set(k, avg);
  }

  // ── prices: the equity-index fold on a short window ──
  const series = (symbol: string) => {
    const r = read.get(symbol)!;
    return r.ok ? { bars: r.history.bars, splits: r.history.splits } : { bars: null, error: r.error, gone: r.gone };
  };
  const failed = priceSymbols.flatMap((s) => {
    const r = read.get(s)!;
    return r.ok ? [] : [`${s}: ${r.error}`];
  });
  let result: EquityIndexResult | null = null;
  let priceError: string | undefined;
  try {
    const benchmarks: BenchmarkIn[] = [
      { symbol: "^KS11", label: "KOSPI", ...series("^KS11") },
      { symbol: "^KQ11", label: "KOSDAQ", ...series("^KQ11") },
    ];
    const memberIn: MemberIn[] = members.map((m) => ({
      symbol: m.ticker,
      companyId: m.companyId,
      name: m.name,
      basket: m.basket,
      listedOn: m.listedOn,
      delistedAfter: m.delistedAfter,
      ...series(m.ticker),
    }));
    result = computeEquityIndex({
      baseDate: priceBase,
      closedThrough,
      holidays: publishedKrxHolidays(),
      benchmarks,
      members: memberIn,
      lines: [{ id: "all", label: "All members", basket: null, minMembersAtBase: 1, benchmark: "^KS11" }],
      // Each member's closes, for the 1Y stock-vs-its-index sparkline.
      memberSeries: true,
    });
  } catch (e) {
    priceError = e instanceof Error ? e.message : String(e);
  }

  const entryCells = "error" in trade ? undefined : trade.entryCells;
  return buildCompaniesPayload({ now, drivers, exports: ex, entryCells, fx, prices: { result, error: priceError, failed }, quarter, registers: REGISTERS });
}

async function trackRecord(date: string, quarter: string | undefined, now: Date): Promise<NextResponse> {
  const today = kstDate(now).iso;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
    return NextResponse.json({ error: "asOf must be a date, YYYY-MM-DD (KST)" }, { status: 400 });
  }
  if (date > today) return NextResponse.json({ error: `asOf ${date} is after today (${today} KST)` }, { status: 400 });
  // The records on the board that day: their weights, and which quarter each had not yet filed.
  const records = COMPANY_DRIVERS.map((d) => recordOnBoard(d.companyId, date) ?? d);
  let vintages;
  try {
    // Every line, the device line included: the board month as of `date` is
    // decided on World and every named partner × every line (trade.ts
    // `boardMonth`), exactly as the board decided it that day. A cosmetics-only
    // read has no device cells, so no month would ever be complete.
    vintages = await readTradeVintages({ periods: trackRecordMonths(date, quarter, [...new Set(records.map((r) => quarterAfter(r.current.to)))]), codes: ALL_TRADE_CODES });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    const status = NOT_PROVISIONED.test(message) ? 503 : 500;
    return NextResponse.json({ error: `trade vintages could not be read: ${message}` }, { status });
  }
  const companies: { companyId: string; name: string; nowcast: (NowcastFold & { asOf: string }) | null }[] = records.map((r) => ({
    companyId: r.companyId,
    name: r.name,
    nowcast: nowcastAsOf(r, vintages, date, { quarter, events: REGISTERS.get(r.companyId) }),
  }));
  const method = {
    from: QUARTER_METHOD_FROM,
    note:
      date < QUARTER_METHOD_FROM
        ? `Rebuilt under the method in force from ${QUARTER_METHOD_FROM} (each line weighed by the filed comparison's base period); on ${date} the board weighed by the latest disclosed mix, so these are not the figures it showed that day.`
        : null,
  };
  return NextResponse.json(
    { asOf: date, quarter: quarter ?? null, generatedAt: now.toISOString(), vintagesRead: vintages.length, method, companies },
    { headers: { "Cache-Control": date < today ? COMPANIES_ASOF_PAST_CACHE_CONTROL : TRADE_EMPTY_CACHE_CONTROL } },
  );
}
