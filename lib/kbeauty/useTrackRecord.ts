"use client";

import { useQueries } from "@tanstack/react-query";
import { BUILD_VERSION } from "./buildVersion";
import type { TrackRecordPayload } from "./trackRecord";
import { readTrackPayload } from "./trackRecordText";
import { HistoryError } from "./useShelfHistory";

/**
 * Shelf · Track record for one list: the History route's `view=track`
 * answer, folded on the server and edge-cached until the next morning's reads
 * (cachePolicy.trackCacheControl). `v` keys each deploy's cache entries
 * apart; a payload this build cannot render (another view, another schema, an
 * error body) resolves to null and the view says it could not be loaded —
 * never a throw. Retried as the History read is, never when the store is not
 * provisioned.
 */
export function trackRecordQuery(node: string) {
  return {
    queryKey: ["kbeauty", "track", node, BUILD_VERSION],
    queryFn: async (): Promise<TrackRecordPayload | null> => {
      const res = await fetch(`/api/kbeauty/history?node=${encodeURIComponent(node)}&view=track&v=${encodeURIComponent(BUILD_VERSION)}`);
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string; kind?: string } | null;
        throw new HistoryError(body?.error ?? `track record request failed: ${res.status}`, body?.kind === "not_provisioned" ? "not_provisioned" : "failed");
      }
      return readTrackPayload(await res.json().catch(() => null));
    },
    staleTime: 15 * 60_000,
    retry: (count: number, err: Error) => !(err instanceof HistoryError && err.kind === "not_provisioned") && count < 2,
  };
}

/**
 * Every board list's track record at once: the list picker offers a list only
 * once its own answer shows a lane (a list held whole is never offered), as
 * History reads every list to decide which to offer. Each answer is
 * edge-cached for hours.
 */
export function useTrackRecords(nodes: readonly string[]) {
  return useQueries({ queries: nodes.map(trackRecordQuery) });
}
