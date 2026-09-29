"use client";

import { useQuery } from "@tanstack/react-query";
import type { TradePayload } from "@/app/api/kbeauty/trade/route";

export type { TradePayload };

/** A failed trade read, carrying the route's reason and kind so the tab can
 *  tell "the store is not set up" from "the store is down". */
export class TradeError extends Error {
  kind: "not_provisioned" | "failed";
  constructor(message: string, kind: "not_provisioned" | "failed") {
    super(message);
    this.kind = kind;
  }
}

/**
 * The folded Exports payload (see /api/kbeauty/trade).
 *
 * The route serves monthly series already folded per basis × destination ×
 * bucket; every view the tab toggles (quarterly, annual, YTD, $/kg, the grid,
 * the overlays) is computed client-side from them with the pure functions in
 * lib/kbeauty/trade.ts, so a toggle never refetches.
 *
 * Consumers get TanStack's isPending / isError, so the tab keeps "loading",
 * "failed to load", "not provisioned" and a loaded payload as distinct
 * renderings — and a loaded payload carries its own `status` (not connected,
 * nothing banked, not yet published, fetch failed …) and, for the dev
 * fixture, a `banner` that must be shown.
 */
export function useTrade(months?: number) {
  return useQuery({
    queryKey: ["kbeauty", "trade", months ?? "default"],
    queryFn: async (): Promise<TradePayload> => {
      const res = await fetch(`/api/kbeauty/trade${months ? `?months=${months}` : ""}`);
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string; kind?: string } | null;
        throw new TradeError(body?.error ?? `trade request failed: ${res.status}`, body?.kind === "not_provisioned" ? "not_provisioned" : "failed");
      }
      return res.json();
    },
    // The feed changes at most once a day; the edge holds it six hours.
    staleTime: 60 * 60_000,
    retry: (count, err) => !(err instanceof TradeError && err.kind === "not_provisioned") && count < 2,
  });
}
