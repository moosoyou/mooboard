"use client";

import { useQuery } from "@tanstack/react-query";
import type { CandidateReport } from "./candidates";

export interface CandidatesPayload extends CandidateReport {
  /** Window actually scanned, after the route clamped the request. */
  days: number;
}

/**
 * Unmapped SKUs over a rolling window of banked captures.
 *
 * Same three-state contract as `useLadders`: isPending / isError / loaded. It
 * matters more here than anywhere else on the board — an empty queue is a
 * genuine, welcome answer ("nothing unrecognised is charting"), so a failed
 * fetch rendering as an empty list would read as an all-clear.
 */
export function useCandidates(days = 7) {
  return useQuery({
    queryKey: ["kbeauty", "candidates", days],
    queryFn: async (): Promise<CandidatesPayload> => {
      const res = await fetch(`/api/kbeauty/candidates?days=${days}`);
      if (!res.ok) throw new Error(`candidates request failed: ${res.status}`);
      return res.json();
    },
    staleTime: 10 * 60_000,
  });
}
