"use client";

import { useMemo } from "react";
import { useWatchlists } from "@/lib/useWatchlists";
import { usePortfolio } from "@/lib/usePortfolio";
import { useEarningsCalendar, useQuotes } from "@/lib/hooks";
import { classifyWatchlistSignals, EARNINGS_AHEAD_DAYS, EARNINGS_RESULT_DAYS } from "@/lib/watchlistSignals";
import type { WatchlistSignal } from "@/lib/watchlistSignals";

/** US-Eastern calendar date (±day offsets) as YYYY-MM-DD. Earnings-calendar
 * dates are ET trading dates, so the whole window is computed in that frame —
 * a user-local date runs a day ahead of ET for much of every day east of New
 * York (e.g. KST) and would drop AMC-day reports. Offsets are applied as
 * calendar days in UTC math, immune to DST seams. */
function etYmd(offsetDays = 0): string {
  const et = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
  if (!offsetDays) return et;
  const [y, m, d] = et.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + offsetDays)).toISOString().slice(0, 10);
}

/** /api/quote serves at most 30 symbols per request (silently sliced server-
 * side) — cap the move-scan to that contract and DISCLOSE what wasn't
 * scanned rather than pretend 80 names were covered. */
export const MOVE_SCAN_CAP = 30;

/** Equity-only scope for v1: crypto pairs, HL tradfi perps, futures, and
 * ^-indices have their own tabs and their own volatility norms — a 5% day
 * there is routine (or, for ^VIX, the entire point), not a signal. */
function isEquityish(symbol: string): boolean {
  return (
    !symbol.endsWith("-USD") &&
    !symbol.endsWith("-XYZ") &&
    !symbol.includes("=") &&
    !symbol.startsWith("^")
  );
}

export interface WatchlistSignalsState {
  signals: WatchlistSignal[];
  /** Names watched (holdings ∪ active equity list, deduped). */
  scopeSize: number;
  /** Names actually quote-scanned for sharp moves (≤ MOVE_SCAN_CAP). */
  moveScanned: number;
  /** Watched names NOT move-scanned (0 = full coverage). Earnings coverage
   * is never truncated — that filter is local. */
  moveTruncatedBy: number;
  /** localStorage read completed — render a skeleton until true. */
  hydrated: boolean;
  loading: boolean;
  earningsError: boolean;
  quotesError: boolean;
}

/**
 * Signals for the names the user actually tracks: portfolio holdings ∪ the
 * ACTIVE equity watchlist, both read from localStorage.
 *
 * PRIVACY: this hook adds no exposure beyond what existing panes already
 * create. The earnings request is a symbol-agnostic whole-market window
 * (filtered to the scope locally). The quotes request sends holdings + the
 * active list to the same first-party batch endpoint the portfolio and
 * watchlist panes already send those exact names to; inactive watchlists are
 * deliberately NOT included — their symbols never go on the wire here.
 *
 * HONESTY: a source that errors contributes nothing (no stale-cache rows
 * masquerading as live), so the tile's "not checked" warnings are literally
 * true, and `loading` derives from isPending so an offline/paused query
 * reads as loading — never as a false "quiet".
 */
export function useWatchlistSignals(): WatchlistSignalsState {
  const { symbols: activeSymbols, loaded: listsLoaded } = useWatchlists("equity");
  const { holdings, loaded: holdingsLoaded } = usePortfolio();
  const hydrated = listsLoaded && holdingsLoaded;

  const { scope, moveScope } = useMemo(() => {
    // Holdings first so they always survive the move-scan cap.
    const seen = new Set<string>();
    for (const raw of [...holdings.map((h) => h.symbol), ...activeSymbols]) {
      const s = raw.trim().toUpperCase();
      if (s && isEquityish(s)) seen.add(s);
    }
    const all = [...seen];
    return { scope: all, moveScope: all.slice(0, MOVE_SCAN_CAP) };
  }, [holdings, activeSymbols]);

  // Window: recent results + upcoming reports, in the ET calendar frame.
  const today = etYmd();
  const from = etYmd(-EARNINGS_RESULT_DAYS);
  const to = etYmd(EARNINGS_AHEAD_DAYS);

  const earningsQ = useEarningsCalendar(from, to, hydrated && scope.length > 0);
  const quotesQ = useQuotes(moveScope);

  const signals = useMemo(
    () =>
      hydrated && scope.length > 0
        ? classifyWatchlistSignals({
            symbols: scope,
            // An errored source contributes nothing — stale cache must not
            // render as live rows above a "…not checked" warning.
            earnings: earningsQ.isError ? [] : (earningsQ.data ?? []),
            quotes: quotesQ.isError ? [] : (quotesQ.data ?? []),
            today,
          })
        : [],
    [hydrated, scope, earningsQ.isError, earningsQ.data, quotesQ.isError, quotesQ.data, today],
  );

  return {
    signals,
    scopeSize: scope.length,
    moveScanned: moveScope.length,
    moveTruncatedBy: scope.length - moveScope.length,
    hydrated,
    // isPending (not isLoading): a paused/offline query is pending with
    // isFetching false — isLoading would read false and fall through to a
    // false "quiet". Errored queries have isPending false, so error states
    // still take precedence.
    loading: scope.length > 0 && (earningsQ.isPending || quotesQ.isPending),
    earningsError: earningsQ.isError,
    quotesError: quotesQ.isError,
  };
}
