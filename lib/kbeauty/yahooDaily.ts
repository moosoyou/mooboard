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

/** One retry's wait after a network error or a 5xx. */
const RETRY_WAIT_MS = 800;
/**
 * A 429 is the provider saying "not now", not "never" — unlike any other 4xx,
 * asking again later can succeed. Treated as final, one burst of rate limiting
 * dropped a member from its sub-basket's WHOLE history for as long as that
 * copy was cached. So it gets one retry: after the provider's own Retry-After
 * when it sends one, else after two seconds. A Retry-After longer than the cap
 * is not waited out — the read fails by name instead, and the route's short
 * cache for a partial read (lib/kbeauty/cachePolicy.ts) retries it minutes
 * later rather than holding the request open.
 */
const RATE_LIMIT_WAIT_MS = 2_000;
const RATE_LIMIT_WAIT_CAP_MS = 5_000;

/**
 * `status`: the provider's HTTP status when it answered with one. The route
 * reads a 404 as "the provider has no data for this symbol" — Yahoo's answer
 * for a delisted KRX ticker — which is permanent, unlike a 429 or a timeout.
 */
type ReadError = Error & { final?: boolean; waitMs?: number; status?: number };

/** Retry-After in ms (delta-seconds or an HTTP date); `null` when absent or unreadable. */
function retryAfterMs(h: string | null, nowMs: number): number | null {
  if (h == null || h.trim() === "") return null;
  const s = Number(h);
  if (Number.isFinite(s)) return Math.max(0, s * 1000);
  const t = Date.parse(h);
  return Number.isFinite(t) ? Math.max(0, t - nowMs) : null;
}

/**
 * Daily history from `fromYmd` to now. Throws on any failure — never returns
 * an empty series in place of an error.
 *
 * One retry, for a network error, a 5xx or a 429; any other 4xx will not get
 * better by asking again.
 *
 * `deadlineMs` (epoch ms) is the CALLER's budget, shared by every read in a
 * batch. No attempt starts, and no retry waits, past it, and an attempt's
 * timeout is cut to what is left — so a slow provider ends in a read that
 * fails by name inside the route's own time limit, instead of the platform
 * killing the whole route with no body.
 */
export async function fetchDailyHistory(symbol: string, fromYmd: string, nowMs: number, deadlineMs = Infinity): Promise<DailyHistory> {
  const period1 = Math.floor(Date.parse(`${fromYmd}T00:00:00Z`) / 1000);
  const period2 = Math.floor(nowMs / 1000);
  const url =
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}` +
    `?interval=1d&period1=${period1}&period2=${period2}&events=splits`;
  const outOfTime = () => new Error("not finished inside the route's read budget");
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const left = deadlineMs - Date.now();
    if (left <= 0) {
      lastErr = outOfTime();
      break;
    }
    // When less than a full timeout is left, the abort below is the budget's.
    const budgetCut = left < TIMEOUT_MS;
    try {
      const res = await fetch(url, { cache: "no-store", headers: { "User-Agent": UA }, signal: AbortSignal.timeout(budgetCut ? left : TIMEOUT_MS) });
      if (!res.ok) {
        const err: ReadError = new Error(`HTTP ${res.status}`);
        err.status = res.status;
        if (res.status === 429) {
          const asked = retryAfterMs(res.headers.get("retry-after"), Date.now());
          if (asked != null && asked > RATE_LIMIT_WAIT_CAP_MS) {
            err.final = true;
            err.message += ` (asked to wait ${Math.round(asked / 1000)} s)`;
          } else {
            err.waitMs = asked ?? RATE_LIMIT_WAIT_MS;
          }
        } else if (res.status < 500) {
          err.final = true;
        }
        throw err;
      }
      return parseYahooChart(await res.json());
    } catch (e) {
      // An abort because the budget ran out is named as that, not as the
      // provider's timeout, and is not retried.
      const budgetSpent = budgetCut && (e as Error)?.name === "TimeoutError";
      lastErr = budgetSpent ? outOfTime() : e;
      if ((e as ReadError).final || budgetSpent) break;
      if (attempt === 0) {
        const wait = (e as ReadError).waitMs ?? RETRY_WAIT_MS;
        if (Date.now() + wait >= deadlineMs) break;
        await new Promise((r) => setTimeout(r, wait));
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}
