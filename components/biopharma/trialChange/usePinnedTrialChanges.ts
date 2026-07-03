"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { MaterialChange } from "@/lib/biopharma/trialDiff";
import { mergeChanges } from "@/lib/biopharma/mergeChanges";
import { useTrialChanges } from "./useTrialChanges";

/**
 * Remote backfill: the change history the Supabase cron already banked for the
 * pinned NCT ids, fetched via the read-only server route (service_role stays
 * server-side). Keyed on the deduped/sorted pin set, so it re-fetches whenever
 * pins change — including on first load — giving "backfill on pin". Uses
 * TanStack Query so the panel + feed share one request. `error` is surfaced so
 * consumers can show "couldn't check" instead of a false all-clear.
 */
export function usePinnedTrialChanges(nctIds: string[]): {
  changes: MaterialChange[];
  loading: boolean;
  error: boolean;
} {
  const key = [...new Set(nctIds)].sort().join(",");
  const q = useQuery({
    queryKey: ["pinnedTrialChanges", key],
    queryFn: async (): Promise<MaterialChange[]> => {
      const res = await fetch(`/api/biopharma/trial-changes?nct=${encodeURIComponent(key)}`);
      if (!res.ok) throw new Error(`trial-changes ${res.status}`);
      const d = await res.json();
      return (d?.changes as MaterialChange[]) ?? [];
    },
    enabled: key.length > 0,
    staleTime: 5 * 60_000,
    // Banked history is not a live feed — refetch on pin-set change, not on a timer.
    refetchInterval: false,
  });
  return { changes: q.data ?? [], loading: q.isLoading, error: q.isError };
}

/**
 * Unified pinned-trial change history: the local per-browser IndexedDB feed
 * merged with the remote Supabase backfill (dedup on (nctId,field,kind,prev,
 * next), earliest detectedAt wins — see mergeChanges). Exposes each source's
 * loading/error separately so a caller can keep honest states (a remote failure
 * must not read as an all-clear). `refreshKey` re-reads the local store after a
 * detection pass.
 */
export function useMergedPinnedChanges(
  nctIds: string[],
  refreshKey?: number,
): {
  changes: MaterialChange[];
  localLoading: boolean;
  remoteLoading: boolean;
  remoteError: boolean;
} {
  const { changes: local, loading: localLoading } = useTrialChanges({ nctIds }, refreshKey);
  const { changes: remote, loading: remoteLoading, error: remoteError } = usePinnedTrialChanges(nctIds);
  const changes = useMemo(() => mergeChanges(local, remote), [local, remote]);
  return { changes, localLoading, remoteLoading, remoteError };
}
