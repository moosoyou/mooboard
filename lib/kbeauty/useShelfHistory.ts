"use client";

import { useQueries, useQuery } from "@tanstack/react-query";
import type { HistoryPayload } from "@/app/api/kbeauty/history/route";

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
