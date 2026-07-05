"use client";

import { useQuery } from "@tanstack/react-query";
import type { MacroChange } from "@/lib/macro/macroDiff";

/**
 * Banked macro-regime changes (bucket flips) for the home tile. Remote-only
 * (the daily cron is the source). `error` is surfaced so the tile can say
 * "couldn't load" instead of a false "no changes"; a manual refetch backs the
 * retry affordance.
 */
export function useMacroChanges(): {
  changes: MacroChange[];
  loading: boolean;
  error: boolean;
  refetch: () => void;
} {
  const q = useQuery({
    queryKey: ["macroChanges"],
    queryFn: async (): Promise<MacroChange[]> => {
      const res = await fetch("/api/macro/changes");
      if (!res.ok) throw new Error(`macro-changes ${res.status}`);
      const d = await res.json();
      return (d?.changes as MacroChange[]) ?? [];
    },
    // Banked once daily by the cron — no polling.
    staleTime: 5 * 60_000,
    refetchInterval: false,
    refetchOnWindowFocus: false,
  });
  return { changes: q.data ?? [], loading: q.isLoading, error: q.isError, refetch: () => void q.refetch() };
}
