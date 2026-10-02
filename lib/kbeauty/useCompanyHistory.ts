"use client";

import { useQuery } from "@tanstack/react-query";
import type { CompanyHistoryPayload } from "@/app/api/kbeauty/company-history/route";

export type { CompanyHistoryPayload };

/**
 * One company's ten-year view (see /api/kbeauty/company-history), fetched
 * lazily: only when a card asks for a company (`companyId` null = idle).
 *
 * Client staleness follows the route's own cache kind, so a reader is never
 * held on an answer longer than the edge would hold it: a complete answer
 * for thirty minutes (the declared history changes by commit, the bank at
 * most once a day), a partial one — an export month unread, a USD/KRW read
 * failed — for fifteen, so a backfill run that fills the gap shows soon.
 */
const STALE_MS = { complete: 30 * 60_000, partial: 15 * 60_000 } as const;

export function useCompanyHistory(companyId: string | null) {
  return useQuery({
    queryKey: ["kbeauty", "company-history", companyId],
    enabled: companyId != null,
    queryFn: async (): Promise<CompanyHistoryPayload> => {
      const res = await fetch(`/api/kbeauty/company-history?company=${encodeURIComponent(companyId!)}`);
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? `company history request failed: ${res.status}`);
      }
      return res.json();
    },
    staleTime: (query) => STALE_MS[query.state.data?.cacheKind ?? "partial"],
    retry: 1,
  });
}
