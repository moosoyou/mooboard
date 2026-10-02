"use client";

import { useQuery } from "@tanstack/react-query";
import type { CompaniesPayload } from "@/app/api/kbeauty/companies/route";

export type { CompaniesPayload };

/**
 * Per-company driver data for the Companies tab (see /api/kbeauty/companies):
 * declared revenue by region, export growth at each company's mix, the
 * quarter-so-far nowcast and each stock against its own index.
 *
 * Client staleness follows the route's own cache kind, so a reader is never
 * held on an answer longer than the edge would hold it: a complete answer
 * for thirty minutes (it changes at the next KRX close at the earliest); an
 * answer with export gaps for fifteen, as the trade feed's in-between states;
 * one where a price, FX or store read failed for five, so a transient 429
 * heals in minutes.
 */
const STALE_MS = { complete: 30 * 60_000, exports: 15 * 60_000, provider: 5 * 60_000 } as const;

export function useCompanies() {
  return useQuery({
    queryKey: ["kbeauty", "companies"],
    queryFn: async (): Promise<CompaniesPayload> => {
      const res = await fetch("/api/kbeauty/companies");
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? `companies request failed: ${res.status}`);
      }
      return res.json();
    },
    staleTime: (query) => STALE_MS[query.state.data?.cacheKind ?? "provider"],
    retry: 1,
  });
}
