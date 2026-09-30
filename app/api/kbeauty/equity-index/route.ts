import { NextResponse } from "next/server";
import {
  ALL_MIN_MEMBERS,
  BENCHMARKS,
  benchmarkFor,
  INDEX_BASE_DATE,
  resolvedMembers,
  SUB_BASKETS,
} from "@/lib/kbeauty/equityBasket";
import {
  computeEquityIndex,
  krxClosedThrough,
  type BenchmarkIn,
  type EquityIndexResult,
  type KrxHolidays,
  type LineDef,
  type MemberIn,
} from "@/lib/kbeauty/equityIndex";
import { fetchDailyHistory, type DailyHistory } from "@/lib/kbeauty/yahooDaily";
import { EQUITY_PARTIAL_CACHE_CONTROL, equityIndexCacheControl, equityIndexIsPartial } from "@/lib/kbeauty/cachePolicy";
import { APPROXIMATE_YEARS, EXCHANGE_HOLIDAYS, HOLIDAY_HORIZON } from "@/lib/marketHolidays.generated";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/**
 * 16 histories, four at a time, each ~0.3–1 s on a normal day. On a bad day a
 * read can take two 15 s attempts, and four such reads per worker would run
 * past this limit — the platform would then kill the route with no body. So
 * every read shares one budget (`READ_BUDGET_MS`), well inside it: a read
 * still pending when it runs out fails by name, and the route still answers.
 */
export const maxDuration = 60;
const READ_BUDGET_MS = 45_000;

export interface EquityIndexPayload extends EquityIndexResult {
  generatedAt: string;
  /** Histories requested — the whole cost of one cache miss. */
  requests: number;
  /** Missing something a complete read would have (`equityIndexIsPartial`):
   *  cached for minutes, not until the next close, at the edge and in the client. */
  partial: boolean;
}

/** Fetched from three weeks before the base, so a member with no bar on the
 *  base session itself still has a last close to carry into it. */
const FETCH_LEAD_DAYS = 21;
const CONCURRENCY = 4;

/**
 * The KRX holidays the exchange has PUBLISHED. The generated file also carries
 * rule-derived later years (APPROXIMATE_YEARS); those are left out of the
 * horizon, so a guessed holiday can never delete a real session.
 */
function publishedKrxHolidays(): KrxHolidays {
  const approx = new Set(APPROXIMATE_YEARS.kr ?? []);
  let end = HOLIDAY_HORIZON.start - 1;
  for (let y = HOLIDAY_HORIZON.start; y <= HOLIDAY_HORIZON.end && !approx.has(y); y++) end = y;
  return { dates: new Set(EXCHANGE_HOLIDAYS.kr ?? []), horizon: { start: HOLIDAY_HORIZON.start, end } };
}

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

/**
 * The K-beauty equity index: four equal-weight sub-baskets plus an All-members
 * line, against KOSPI and KOSDAQ, from daily closes.
 *
 * Membership is declared in lib/kbeauty/equityBasket.ts and the arithmetic
 * lives in the pure fold lib/kbeauty/equityIndex.ts; this route only fetches.
 * One cache miss costs 16 requests (14 members + 2 benchmarks), four at a
 * time, and the edge cache turns every other view into a hit.
 *
 * FAILURE IS LOUD AND PARTIAL FAILURE IS NAMED — AND NOT KEPT:
 *  · a member whose history fails is excluded and listed with the reason, and
 *    its sub-basket is computed from the members that remain;
 *  · a member DECLARED delisted whose history the provider no longer serves
 *    (HTTP 404) is excluded from every past level and named as survivorship
 *    bias — permanent, so it does not make the read partial;
 *  · a failed benchmark leaves its panels without a comparison line, named;
 *  · either one (or a latest session not yet posted) makes the read partial,
 *    cached for five minutes rather than until the next close, so a transient
 *    provider failure heals in minutes;
 *  · no calendar (both benchmarks failed) or no member at all is a 500,
 *    uncached — an index built on nothing is not an empty index.
 */
export async function GET() {
  const now = Date.now();
  const closedThrough = krxClosedThrough(now);
  const members = resolvedMembers();
  const from = new Date(Date.parse(`${INDEX_BASE_DATE}T00:00:00Z`) - FETCH_LEAD_DAYS * 86_400_000).toISOString().slice(0, 10);

  const symbols = [...BENCHMARKS.map((b) => b.symbol), ...members.map((m) => m.ticker)];
  const deadline = now + READ_BUDGET_MS;
  const reads = await pooled(symbols, CONCURRENCY, async (symbol) => {
    try {
      return { symbol, ok: true as const, history: await fetchDailyHistory(symbol, from, now, deadline) };
    } catch (e) {
      // A 404 is the provider saying it has no data for the symbol — how Yahoo
      // answers for a delisted KRX ticker. The fold treats that as permanent
      // only for a member DECLARED delisted; for a listed member it stays an
      // ordinary failure, partial and retried in minutes.
      return { symbol, ok: false as const, error: e instanceof Error ? e.message : String(e), gone: (e as { status?: number })?.status === 404 };
    }
  });
  const read = new Map(reads.map((r) => [r.symbol, r]));
  const series = (symbol: string): { bars: DailyHistory["bars"] | null; splits?: DailyHistory["splits"]; error?: string; gone?: boolean } => {
    const r = read.get(symbol)!;
    return r.ok ? { bars: r.history.bars, splits: r.history.splits } : { bars: null, error: r.error, gone: r.gone };
  };

  const benchmarks: BenchmarkIn[] = BENCHMARKS.map((b) => ({ symbol: b.symbol, label: b.label, ...series(b.symbol) }));
  const memberIn: MemberIn[] = members.map((m) => ({
    symbol: m.ticker,
    companyId: m.companyId,
    name: m.name,
    basket: m.basket,
    listedOn: m.listedOn,
    delistedAfter: m.delistedAfter,
    ...series(m.ticker),
  }));
  const lines: LineDef[] = [
    ...SUB_BASKETS.map((b) => ({
      id: b.id,
      label: b.label,
      basket: b.id,
      minMembersAtBase: 1,
      benchmark: benchmarkFor(members.filter((m) => m.basket === b.id).map((m) => m.ticker)),
    })),
    { id: "all" as const, label: "All members", basket: null, minMembersAtBase: ALL_MIN_MEMBERS, benchmark: benchmarkFor(members.map((m) => m.ticker)) },
  ];

  try {
    const result = computeEquityIndex({
      baseDate: INDEX_BASE_DATE,
      closedThrough,
      holidays: publishedKrxHolidays(),
      benchmarks,
      members: memberIn,
      lines,
    });
    // A partial read is still a 200 — its gaps are named on screen — but it is
    // cached for minutes, not until the next close: see EQUITY_PARTIAL_CACHE_CONTROL.
    const partial = equityIndexIsPartial(result);
    const payload: EquityIndexPayload = { ...result, generatedAt: new Date(now).toISOString(), requests: symbols.length, partial };
    return NextResponse.json(payload, {
      headers: { "Cache-Control": partial ? EQUITY_PARTIAL_CACHE_CONTROL : equityIndexCacheControl(now) },
    });
  } catch (e) {
    const failed = reads.filter((r) => !r.ok).map((r) => `${r.symbol}: ${r.error}`);
    return NextResponse.json(
      { error: `equity index failed: ${e instanceof Error ? e.message : String(e)}`, failedReads: failed },
      { status: 500 },
    );
  }
}
