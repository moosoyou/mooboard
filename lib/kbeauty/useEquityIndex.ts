"use client";

import { useQuery } from "@tanstack/react-query";
import type { EquityIndexPayload } from "@/app/api/kbeauty/equity-index/route";

export type { EquityIndexPayload };

/** A failed index read, carrying the route's own reason and the reads that failed. */
export class EquityIndexError extends Error {
  failedReads: string[];
  constructor(message: string, failedReads: string[] = []) {
    super(message);
    this.failedReads = failedReads;
  }
}

/**
 * The K-beauty equity index, computed server-side from daily closes and
 * edge-cached until the next KRX close. Daily data: thirty minutes of client
 * staleness costs nothing a reader could see.
 *
 * A PARTIAL read (a member or benchmark missing — see `equityIndexIsPartial`)
 * goes stale after five minutes instead, matching its edge cache: holding it
 * for thirty would keep a transient failure on screen long after the route
 * had healed.
 */
const STALE_MS = 30 * 60_000;
const PARTIAL_STALE_MS = 5 * 60_000;
export function useEquityIndex() {
  return useQuery({
    queryKey: ["kbeauty", "equity-index"],
    queryFn: async (): Promise<EquityIndexPayload> => {
      const res = await fetch("/api/kbeauty/equity-index");
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string; failedReads?: string[] } | null;
        throw new EquityIndexError(body?.error ?? `equity index request failed: ${res.status}`, body?.failedReads ?? []);
      }
      return res.json();
    },
    staleTime: (query) => (query.state.data?.partial ? PARTIAL_STALE_MS : STALE_MS),
    retry: 1,
  });
}
