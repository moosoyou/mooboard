"use client";

import { useQuery } from "@tanstack/react-query";
import type { ConcentrationReport } from "./shortPositioning";

export interface ShortPositioningPayload extends ConcentrationReport {
  /** US names the batch deadline was hit before reaching. */
  unread: string[];
  /** Reading date used for staleness, in the operator's timezone. */
  today: string;
}

/**
 * Short positioning for a set of symbols.
 *
 * One query serves both the single-symbol card and the watchlist lens, so the
 * two can never disagree about a name. Short interest updates twice a month, so
 * the cache is deliberately long — refetching it on every focus would be pure
 * cost against data that cannot have changed.
 */
export function useShortPositioning(symbols: string[]) {
  const key = [...symbols].sort();
  return useQuery({
    queryKey: ["equity", "short", key],
    enabled: key.length > 0,
    queryFn: async (): Promise<ShortPositioningPayload> => {
      const res = await fetch(`/api/equity/short?symbols=${encodeURIComponent(key.join(","))}`);
      if (!res.ok) throw new Error(`short positioning request failed: ${res.status}`);
      return res.json();
    },
    staleTime: 60 * 60_000,
  });
}
