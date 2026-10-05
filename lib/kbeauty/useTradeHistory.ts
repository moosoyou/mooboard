"use client";

import { useQuery } from "@tanstack/react-query";
import type { LongRunPayload } from "./tradeLongRun";
import { TradeError } from "./useTrade";

export type { LongRunPayload };

/**
 * The Exports tab's long run (see /api/kbeauty/trade-history): monthly series
 * from 2002 per basis — World by bucket and the total, each destination's
 * total — and the World device line. Every year, share and growth rate is
 * computed client-side from them (lib/kbeauty/tradeLongRun.ts), so the basis
 * toggle never refetches.
 *
 * Its own key, and called only by the long-run view: the Monthly view's
 * request is unchanged, and this one is made only when the view is opened.
 * A failed read keeps the route's kind, so the view can tell "the store is
 * not set up" from "the store is down".
 */
export function useTradeHistory() {
  return useQuery({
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
}
