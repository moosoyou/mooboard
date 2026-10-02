import type { DailyBar } from "./equityIndex";
import { makePeriod, monthLabel, periodRange, type Period } from "./tradePeriods";

/**
 * USD/KRW period averages for the Companies view. Pure: daily closes in, one
 * average per period out. Client-safe.
 *
 * WHY A PERIOD AVERAGE. Customs exports are recorded in USD month by month,
 * while revenue is reported in KRW for a half or a quarter. Converting the
 * revenue at the average rate over the SAME months puts both sides on one
 * currency without letting a single day's rate (a period-end spot) move the
 * comparison. The average is the plain mean of every daily close in the
 * period's months — what the reported revenue accrued at, near enough — not
 * a mean of monthly means, which would over-weight short months.
 *
 * THE SOURCE is Yahoo's KRW=X daily closes (KRW per USD), read through the
 * same fetch as the equity index (yahooDaily.ts). It is a market close, not
 * the Bank of Korea's fixing; the difference over a half-year average is a
 * rounding error next to the growth rates it converts.
 *
 * HONEST FAILURE, NEVER A GUESS:
 *  · a month with fewer than MIN_CLOSES_PER_MONTH closes withholds the whole
 *    period's average — an average over a hole is a different average;
 *  · a period that has not finished (its last month still running on the
 *    latest close) is withheld, since its average would still move;
 *  · a close more than SPIKE_GUARD away from its month's median is dropped
 *    and NAMED. FX feeds occasionally print a bad tick (a misplaced decimal,
 *    an inverted quote). Measured on KRW=X from Jan 2020 to Sep 2026 (read
 *    2026-10-01): the largest real gap between a close and its month's median
 *    was 5.8% (1 Nov 2022, before the won rallied 6% in a week), the next
 *    largest 4.5% (July 2026). 8% clears every real one, so the guard catches
 *    bad data, not volatility.
 */

export const FX_SYMBOL = "KRW=X";
export const FX_PAIR = "USD/KRW";
/** Fewer closes than this in any month withholds the period's average. A
 *  normal month has 20-23 weekday closes. */
export const MIN_CLOSES_PER_MONTH = 15;
/** A close this far from its month's median is a bad tick, dropped and named. */
export const SPIKE_GUARD = 0.08;

export interface FxMonth {
  period: Period;
  closes: number;
  mean: number | null;
}

export interface FxAverage {
  pair: typeof FX_PAIR;
  symbol: typeof FX_SYMBOL;
  label: string;
  from: Period;
  to: Period;
  /** KRW per USD — null when withheld. */
  rate: number | null;
  /** Closes averaged. */
  closes: number;
  months: FxMonth[];
  /** Bad ticks left out, named. */
  dropped: { date: string; close: number; median: number }[];
  /** Why `rate` is null. */
  withheld?: string;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function lastDayOf(p: Period): string {
  const [y, m] = p.split("-").map(Number);
  const d = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${p}-${String(d).padStart(2, "0")}`;
}

/**
 * The average USD/KRW close over the months `from`..`to`.
 *
 * `asOf` is the latest date the caller's feed covers (normally the newest
 * bar): the period must have ended by then. Without it the newest bar's date
 * is used.
 */
export function fxPeriodAverage(bars: DailyBar[], span: { label: string; from: Period; to: Period }, asOf?: string): FxAverage {
  const out: FxAverage = { pair: FX_PAIR, symbol: FX_SYMBOL, label: span.label, from: span.from, to: span.to, rate: null, closes: 0, months: [], dropped: [] };
  const newest = asOf ?? bars.reduce<string | null>((m, b) => (m == null || b.date > m ? b.date : m), null);
  if (newest == null) {
    out.withheld = "no USD/KRW closes were read";
    return out;
  }
  if (newest < lastDayOf(span.to)) {
    out.withheld = `${span.label} has not ended (USD/KRW read through ${newest})`;
    return out;
  }
  const kept: number[] = [];
  const short: string[] = [];
  for (const p of periodRange(span.from, span.to)) {
    const raw = bars.filter((b) => b.date.slice(0, 7) === p && Number.isFinite(b.close) && b.close > 0);
    const med = raw.length ? median(raw.map((b) => b.close)) : 0;
    const good = raw.filter((b) => {
      const ok = Math.abs(b.close / med - 1) <= SPIKE_GUARD;
      if (!ok) out.dropped.push({ date: b.date, close: b.close, median: med });
      return ok;
    });
    out.months.push({ period: p, closes: good.length, mean: good.length ? good.reduce((s, b) => s + b.close, 0) / good.length : null });
    if (good.length < MIN_CLOSES_PER_MONTH) short.push(`${monthLabel(p)} has ${good.length}`);
    kept.push(...good.map((b) => b.close));
  }
  out.closes = kept.length;
  if (short.length) {
    out.withheld = `too few USD/KRW daily closes (${short.join(", ")}; at least ${MIN_CLOSES_PER_MONTH} a month needed)`;
    return out;
  }
  out.rate = kept.reduce((s, x) => s + x, 0) / kept.length;
  return out;
}

/**
 * The first day the ten-year histories read KRW=X from: a few sessions
 * before 2015, so every month from January 2015 is whole. Measured 2015–2019
 * (scratch krwx_2015_2019.json, read 2026-10-02): at least 20 closes in every
 * month, the worst gap between a close and its month's median 4.69% (Mar
 * 2016) — every quarter passes the guards above, which apply unchanged.
 */
export const FX_HISTORY_FROM = "2014-12-20";

const QUARTER_RE = /^(\d{4})-Q([1-4])$/;
const HALF_RE = /^(\d{4})-H1$/;

/** The months and label of a quarter key ("2026-Q2" → Apr–Jun, "2Q26") or a first-half key ("2023-H1" → Jan–Jun, "H1 2023"). */
export function fxSpanOf(key: string): { label: string; from: Period; to: Period } {
  const q = QUARTER_RE.exec(key);
  if (q) {
    const y = Number(q[1]);
    const n = Number(q[2]);
    return { label: `${n}Q${String(y).slice(2)}`, from: makePeriod(y, n * 3 - 2), to: makePeriod(y, n * 3) };
  }
  const h = HALF_RE.exec(key);
  if (h) return { label: `H1 ${h[1]}`, from: makePeriod(Number(h[1]), 1), to: makePeriod(Number(h[1]), 6) };
  throw new Error(`not a quarter or first-half key: ${key}`);
}

/**
 * One USD/KRW average per quarter (and per first half, for the half-year
 * rows), each over its own months under exactly `fxPeriodAverage`'s rules —
 * the plain mean of every daily close, at least MIN_CLOSES_PER_MONTH a month,
 * the SPIKE_GUARD dropping bad ticks, a period not yet over withheld. Each
 * quarter's revenue is converted at its own quarter's average, so a trailing
 * year in USD is the sum of four quarters each at its own rate.
 */
export function fxQuarterAverages(bars: DailyBar[], keys: string[], asOf?: string): Map<string, FxAverage> {
  const out = new Map<string, FxAverage>();
  for (const k of keys) if (!out.has(k)) out.set(k, fxPeriodAverage(bars, fxSpanOf(k), asOf));
  return out;
}
