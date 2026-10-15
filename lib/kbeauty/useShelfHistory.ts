"use client";

import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import type { HistoryEventsPayload, HistoryPayload } from "@/app/api/kbeauty/history/route";
import type { MarketEvent } from "./history";

export type { HistoryPayload };

/** A failed history read, carrying the route's own reason and kind so the
 *  panel can tell "the store is not set up" from "the store is down". */
export class HistoryError extends Error {
  kind: "not_provisioned" | "failed";
  constructor(message: string, kind: "not_provisioned" | "failed") {
    super(message);
    this.kind = kind;
  }
}

/** The query for one node — shared, so the History view's day counts and its
 *  rendered node read the SAME cache entry and selecting a node is instant. */
function shelfHistoryQuery(node: string) {
  return {
    queryKey: ["kbeauty", "history", node],
    queryFn: async (): Promise<HistoryPayload> => {
      const res = await fetch(`/api/kbeauty/history?node=${encodeURIComponent(node)}`);
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string; kind?: string } | null;
        throw new HistoryError(body?.error ?? `history request failed: ${res.status}`, body?.kind === "not_provisioned" ? "not_provisioned" : "failed");
      }
      return res.json();
    },
    staleTime: 15 * 60_000,
    retry: (count: number, err: Error) => !(err instanceof HistoryError && err.kind === "not_provisioned") && count < 2,
  };
}

/**
 * The folded shelf history for one browse node.
 *
 * Served pre-computed by the route (the fold over ~25k slot rows runs on the
 * server, once per read, and is edge-cached for 15 minutes). Consumers get
 * TanStack's isPending / isError so the tab can keep "still loading", "failed
 * to load", "not provisioned" and "loaded and empty" as distinct renderings.
 */
export function useShelfHistory(node: string) {
  return useQuery(shelfHistoryQuery(node));
}

/**
 * Every node's history at once — the History view needs each node's banked
 * day count to decide which nodes to offer (see historyNodes.ts). The thin
 * nodes are cheap reads by definition, and every read is edge-cached.
 */
export function useShelfHistories(nodes: readonly string[]) {
  return useQueries({ queries: nodes.map(shelfHistoryQuery) });
}

/**
 * One node's market-wide turnovers alone (the route's `view=events`) — all the
 * Shelf's Today and Movement need from the history: whose pair is a recorded
 * turnover, and which pairs to label. Read from the whole ledger when it is
 * already cached (the Overview and History load it), so the two never
 * disagree; otherwise ~200 bytes instead of the ledger. Pending or failed, the
 * views read each market's pair as before (`marketWideTurnover` without them).
 */
export function useMarketEvents(node: string) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: ["kbeauty", "history-events", node],
    queryFn: async (): Promise<MarketEvent[]> => {
      const cached = qc.getQueryData<HistoryPayload>(shelfHistoryQuery(node).queryKey);
      if (cached) return cached.marketEvents ?? [];
      const res = await fetch(`/api/kbeauty/history?node=${encodeURIComponent(node)}&view=events`);
      if (!res.ok) throw new Error(`history events request failed: ${res.status}`);
      return ((await res.json()) as HistoryEventsPayload).marketEvents ?? [];
    },
    staleTime: 15 * 60_000,
  });
}
