"use client";

import { useQuery } from "@tanstack/react-query";
import type { UniverseChange } from "./changeFormat";

/**
 * Universe-wide banked changes — material (high+medium) registry changes across
 * the WHOLE covered universe, from the open, capped, severity-floored server
 * route. Remote-only: unlike the pinned feed there is NO local IndexedDB half
 * (this is the cron's server-banked universe, not the per-browser pinned set).
 * `error` is surfaced so the feed shows "couldn't load" instead of a false
 * "no changes"; a manual refetch is exposed for the retry affordance.
 */
export function useUniverseChanges(): {
  changes: UniverseChange[];
  loading: boolean;
  error: boolean;
  refetch: () => void;
} {
  const q = useQuery({
    queryKey: ["universeChanges"],
    queryFn: async (): Promise<UniverseChange[]> => {
      const res = await fetch("/api/biopharma/universe-changes");
      if (!res.ok) throw new Error(`universe-changes ${res.status}`);
      const d = await res.json();
      return (d?.changes as UniverseChange[]) ?? [];
    },
    // Banked history changes on the 6h cron cadence, not live — don't poll.
    staleTime: 5 * 60_000,
    refetchInterval: false,
    refetchOnWindowFocus: false,
  });
  return { changes: q.data ?? [], loading: q.isLoading, error: q.isError, refetch: () => void q.refetch() };
}
