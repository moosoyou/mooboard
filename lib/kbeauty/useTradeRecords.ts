"use client";

import { queryOptions, useQuery } from "@tanstack/react-query";
import type { TradeRecordsPayload } from "@/app/api/kbeauty/trade-records/route";
import type { TradeRecords } from "./tradeRecords";
import { TradeError } from "./useTrade";

/**
 * The record line, "Since 2002, to <month>: …" (see
 * /api/kbeauty/trade-records): the newest export month placed in the whole
 * stored history, for the line under the Monthly lede, the grid's tooltips,
 * the picked-cell panel and the Overview's Exports tile. Folded
 * on the server from the long run's read, so neither view downloads the long
 * run itself; its own key, made beside the views' own requests, never
 * instead of them. Null data while it loads, when it cannot, or when the
 * store holds nothing: the line is simply not there.
 */
const recordsQuery = queryOptions({
  queryKey: ["kbeauty", "trade-records"],
  queryFn: async (): Promise<TradeRecords | null> => {
    const res = await fetch("/api/kbeauty/trade-records");
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string; kind?: string } | null;
      throw new TradeError(body?.error ?? `trade records request failed: ${res.status}`, body?.kind === "not_provisioned" ? "not_provisioned" : "failed");
    }
    return ((await res.json()) as TradeRecordsPayload).records;
  },
  // As the long run: the feed changes at most once a day; the edge holds it six hours.
  staleTime: 60 * 60_000,
  retry: (count, err) => !(err instanceof TradeError && err.kind === "not_provisioned") && count < 2,
});

export function useTradeRecords() {
  return useQuery(recordsQuery);
}
