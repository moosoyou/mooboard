"use client";

import { queryOptions, useQuery } from "@tanstack/react-query";
import { longRunFirstYear, type LongRunPayload } from "./tradeLongRun";
import { recordsOf } from "./tradeRecords";
import { TradeError } from "./useTrade";

export type { LongRunPayload };

/**
 * The Exports tab's long run (see /api/kbeauty/trade-history): monthly series
 * from 2002 per basis — World by bucket and the total, each destination's
 * total — and the World device line. Every year, share and growth rate is
 * computed client-side from them (lib/kbeauty/tradeLongRun.ts), so the basis
 * toggle never refetches.
 *
 * Its own key. The long-run view reads the whole payload; the Monthly view
 * and the Overview read only the record line folded from it
 * (useTradeRecords) — the same request and cache entry, made beside theirs,
 * never instead of it: /api/kbeauty/trade is unchanged. A failed read keeps
 * the route's kind, so the view can tell "the store is not set up" from "the
 * store is down".
 */
const historyQuery = queryOptions({
  queryKey: ["kbeauty", "trade-history"],
  queryFn: async (): Promise<LongRunPayload> => {
    const res = await fetch("/api/kbeauty/trade-history");
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string; kind?: string } | null;
      throw new TradeError(body?.error ?? `trade history request failed: ${res.status}`, body?.kind === "not_provisioned" ? "not_provisioned" : "failed");
    }
    return res.json();
  },
  // The feed changes at most once a day; the edge holds it six hours.
  staleTime: 60 * 60_000,
  retry: (count, err) => !(err instanceof TradeError && err.kind === "not_provisioned") && count < 2,
});

export function useTradeHistory() {
  return useQuery(historyQuery);
}

/**
 * "In the record since 2002" (lib/kbeauty/tradeRecords.ts), folded from the
 * long run on the All cosmetics basis — for the line under the Monthly lede,
 * the grid's tooltips and the Overview's Exports tile. Null data while the
 * history loads or when it cannot: the line is simply not there.
 */
export function useTradeRecords() {
  return useQuery({ ...historyQuery, select: recordsOf });
}

/**
 * The long run's first complete year, for the Exports switch's label — read
 * from the payload once it is in the cache (the long-run view or the record
 * line fetched it), and null until then. It never fetches itself
 * (`enabled: false`): it only watches the cache.
 */
export function useLongRunFirstYear(): number | null {
  const q = useQuery({ ...historyQuery, enabled: false, select: longRunFirstYear });
  return q.data ?? null;
}
