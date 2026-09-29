import "server-only";
import type { DailyBar, SplitEvent } from "./equityIndex";

/**
 * Daily closes for the K-beauty equity index, from the same keyless Yahoo v8
 * chart endpoint (and the same User-Agent) that `getCandles` in
 * lib/providers.ts uses for every chart on the board.
 *
 * NOT `getCandles` itself, for three reasons that each matter to an index:
 *  · its daily range is one year, and the index runs from 2021;
 *  · it turns any failure into an empty array, which the index would read as
 *    "no data" — a failed read must be named as a failure, and fail loudly;
 *  · with no Finnhub key it substitutes SYNTHETIC candles, and a fabricated
 *    price series inside a basket is the one thing this board never shows.
 *
 * `period2` must be NOW. A far-future sentinel is not harmless: during the
 * build a round sentinel (1790000000) turned out to be 2026-09-21, and the
 * history quietly stopped six sessions short.
 */

const UA = "Mozilla/5.0 (compatible; Mooboard/1.0)";
const TIMEOUT_MS = 15_000;

export interface DailyHistory {
  bars: DailyBar[];
  splits: SplitEvent[];
}

/**
 * Parse a v8 chart response. Dates are EXCHANGE-LOCAL: each timestamp is
 * shifted by the response's own `gmtoffset` (KST, +9h, for KRX) before taking
 * the date, so a bar never lands on the previous UTC day. A bar with a null
 * close is a gap, not a zero, and is left out for the fold to carry.
 */
export function parseYahooChart(json: unknown): DailyHistory {
  const chart = (json as { chart?: { result?: unknown[]; error?: { description?: string } | null } })?.chart;
  if (chart?.error) throw new Error(chart.error.description ?? "provider error");
  const r = chart?.result?.[0] as
    | {
        meta?: { gmtoffset?: number };
        timestamp?: number[];
        indicators?: { quote?: { close?: (number | null)[] }[] };
        events?: { splits?: Record<string, { date: number; splitRatio?: string; numerator?: number; denominator?: number }> };
      }
    | undefined;
  if (!r) throw new Error("provider returned no chart result");
  const offset = r.meta?.gmtoffset ?? 0;
  const local = (t: number) => new Date((t + offset) * 1000).toISOString().slice(0, 10);
  const ts = r.timestamp ?? [];
  const close = r.indicators?.quote?.[0]?.close ?? [];
  const bars: DailyBar[] = [];
  for (let i = 0; i < ts.length; i++) {
    const c = close[i];
    if (c != null && Number.isFinite(c) && c > 0) bars.push({ date: local(ts[i]), close: c });
  }
  const splits: SplitEvent[] = Object.values(r.events?.splits ?? {}).map((s) => ({
    date: local(s.date),
    ratio: s.splitRatio ?? `${s.numerator}:${s.denominator}`,
  }));
  return { bars, splits };
}

/** Daily history from `fromYmd` to now. Throws on any failure — never returns
 *  an empty series in place of an error. One retry, for a network error or a
 *  5xx only: a 4xx will not get better by asking again. */
export async function fetchDailyHistory(symbol: string, fromYmd: string, nowMs: number): Promise<DailyHistory> {
  const period1 = Math.floor(Date.parse(`${fromYmd}T00:00:00Z`) / 1000);
  const period2 = Math.floor(nowMs / 1000);
  const url =
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}` +
    `?interval=1d&period1=${period1}&period2=${period2}&events=splits`;
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, { cache: "no-store", headers: { "User-Agent": UA }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status}`);
        if (res.status < 500) throw Object.assign(err, { final: true });
        throw err;
      }
      return parseYahooChart(await res.json());
    } catch (e) {
      lastErr = e;
      if ((e as { final?: boolean }).final) break;
      if (attempt === 0) await new Promise((r) => setTimeout(r, 800));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}
