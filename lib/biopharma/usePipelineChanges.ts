"use client";

import { useQuery } from "@tanstack/react-query";
import type { PipelineChange } from "./pipelineDiff";

export interface BankedPipelineChange extends PipelineChange {
  captureDate: string;
  detectedAt: string;
}

export interface PipelineChangesPayload {
  changes: BankedPipelineChange[];
  /** Per symbol: latest successful capture and how many captures exist (0/1/2+),
   *  so "no changes" can be told apart from "nothing to compare yet". */
  captures: Record<string, { latest: string; captures: number }>;
  since: string | null;
  /** False until scripts/pipeline-tables.sql has been run — "not set up yet",
   *  which is neither an error nor an empty result. */
  provisioned: boolean;
  /** Legacy single-page-read noise the feed filters out: these symbols'
   *  changes captured on or before `through`. Null when nothing is filtered. */
  suppressed: { symbols: string[]; through: string } | null;
}

/**
 * Banked pipeline changes for a set of symbols (the user's universe), or for the
 * whole covered universe when the list is empty.
 *
 * Same three-state contract as every other banked lane: isPending / isError /
 * loaded. The error state matters here — a failed load rendering as an empty
 * list would read as "nothing moved in the pipeline", which is an all-clear.
 */
export function usePipelineChanges(symbols: string[], since?: string) {
  const key = [...symbols].map((s) => s.trim().toUpperCase()).sort();
  return useQuery({
    queryKey: ["biopharma", "pipeline-changes", key, since ?? null],
    queryFn: async (): Promise<PipelineChangesPayload> => {
      const params = new URLSearchParams();
      if (key.length) params.set("symbols", key.join(","));
      if (since) params.set("since", since);
      const res = await fetch(`/api/biopharma/pipeline-changes?${params.toString()}`);
      if (!res.ok) throw new Error(`pipeline-changes ${res.status}`);
      return res.json();
    },
    // Banked once a day by the cron — no polling.
    staleTime: 10 * 60_000,
    refetchInterval: false,
    refetchOnWindowFocus: false,
  });
}
