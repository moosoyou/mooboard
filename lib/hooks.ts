"use client";

import { useQueries, useQuery } from "@tanstack/react-query";
import type {
  Candle,
  EarningsEvent,
  HeatmapCell,
  IpoEvent,
  Mover,
  NewsItem,
  Quote,
  Resolution,
  SearchResult,
} from "./types";
import type { BiopharmaEvent, BiopharmaEventsResponse } from "./biopharma/types";
import type { CapitalFlowResponse, CapitalFlowWindow } from "./biopharma/capitalFlowTypes";
import type { CatalystCalendarResponse } from "./biopharma/catalystCalendarTypes";
import type { ReactionProfile } from "./biopharma/reactionStats";
import type { PositioningSignals, CompactPositioning } from "./biopharma/positioningStats";
import type { PipelineData } from "./biopharma/pipelineStats";
import type { RegulatoryMetaResponse, RegulatoryResponse } from "./biopharma/regulatoryTypes";

type EnrichmentResponse = {
  event: BiopharmaEvent;
  enriched: boolean;
  reason?: string;
  http_status?: number;
};

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return res.json();
}

export function useQuotes(symbols: string[]) {
  const key = symbols.join(",");
  return useQuery({
    queryKey: ["quotes", key],
    queryFn: () =>
      fetchJson<{ quotes: Quote[] }>(
        `/api/quote?symbols=${encodeURIComponent(key)}`,
      ).then((d) => d.quotes),
    enabled: symbols.length > 0,
    staleTime: 60_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });
}

/**
 * The quote endpoint takes at most 30 symbols per request — an upstream
 * rate-limit ceiling, not an arbitrary one — and `useQuotes` callers that
 * exceed it used to `.slice(0, 30)` and lose the rest in silence. The K-beauty
 * universe passed 30 tickers the day it grew to 34 listed issuers, and the
 * names that fell off the end were the ODM and distributor tickers the whole
 * read-through story points at.
 *
 * So: chunk instead of truncate, one query per chunk. Chunks are cached
 * independently and a failure is reported per chunk, which is why `isError` is
 * true if ANY chunk failed — a partial price map must not render as a complete
 * one.
 */
export const QUOTE_BATCH = 30;

export function useQuotesAll(symbols: string[]) {
  const chunks: string[][] = [];
  for (let i = 0; i < symbols.length; i += QUOTE_BATCH)
    chunks.push(symbols.slice(i, i + QUOTE_BATCH));

  return useQueries({
    queries: chunks.map((chunk) => {
      const key = chunk.join(",");
      return {
        queryKey: ["quotes", key],
        queryFn: () =>
          fetchJson<{ quotes: Quote[] }>(`/api/quote?symbols=${encodeURIComponent(key)}`).then(
            (d) => d.quotes,
          ),
        staleTime: 60_000,
        refetchInterval: 60_000,
        refetchIntervalInBackground: false,
      };
    }),
    combine: (results) => ({
      data: results.flatMap((r) => r.data ?? []),
      isLoading: results.some((r) => r.isLoading),
      isError: results.length > 0 && results.every((r) => r.isError),
      // A chunk failing loses SOME prices, not all of them — and the caller has
      // to be able to say which. Reporting a partial loss as a total one put
      // "prices unavailable" above a screen still full of live percentages;
      // reporting it as success would have been worse. `missing` names the
      // symbols that have no price so a row can say so on its own line.
      isPartial: results.some((r) => r.isError) && results.some((r) => !r.isError),
      missing: results.flatMap((r, i) => (r.isError ? chunks[i] : [])),
    }),
  });
}

export function useCandles(symbol: string, resolution: Resolution) {
  return useQuery({
    queryKey: ["candles", symbol, resolution],
    queryFn: () =>
      fetchJson<{ candles: Candle[] }>(
        `/api/candles?symbol=${encodeURIComponent(symbol)}&resolution=${resolution}`,
      ).then((d) => d.candles),
    enabled: !!symbol,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
}

export function useNews(symbol?: string, assetClass?: "equity" | "crypto") {
  const crypto = assetClass === "crypto";
  return useQuery({
    queryKey: ["news", symbol ?? "general", crypto ? "crypto" : "eq"],
    queryFn: () => {
      const params = new URLSearchParams();
      if (symbol) params.set("symbol", symbol);
      if (crypto) params.set("class", "crypto");
      const qs = params.toString();
      return fetchJson<{ news: NewsItem[] }>(
        `/api/news${qs ? `?${qs}` : ""}`,
      ).then((d) => d.news);
    },
    refetchInterval: 120_000,
  });
}

export interface CompanyProfile {
  sector?: string;
  industry?: string;
  name?: string;
}

/** Sector/industry classification per symbol (portfolio composition). Static
 * data — cache long; symbols only, no weights. */
export function useProfiles(symbols: string[]) {
  const key = [...new Set(symbols.map((s) => s.toUpperCase()))].sort().join(",");
  return useQuery({
    queryKey: ["profiles", key],
    queryFn: () =>
      fetchJson<{ profiles: Record<string, CompanyProfile> }>(
        `/api/profile?symbols=${encodeURIComponent(key)}`,
      ).then((d) => d.profiles),
    enabled: symbols.length > 0,
    staleTime: 24 * 60 * 60_000,
    refetchOnWindowFocus: false,
  });
}

export function useMarketCaps(symbols: string[]) {
  const key = symbols.join(",");
  return useQuery({
    queryKey: ["marketcap", key],
    queryFn: () =>
      fetchJson<{ caps: Record<string, number> }>(
        `/api/marketcap?symbols=${encodeURIComponent(key)}`,
      ).then((d) => d.caps),
    enabled: symbols.length > 0,
    staleTime: 15_000,
    refetchInterval: 20_000,
  });
}

export function useMovers(region: string, enabled = true) {
  return useQuery({
    queryKey: ["movers", region],
    queryFn: () =>
      fetchJson<{ movers: Mover[] }>(
        `/api/movers?region=${encodeURIComponent(region)}`,
      ).then((d) => d.movers),
    enabled: enabled && !!region,
    refetchInterval: 30_000,
  });
}

export function useHeatmap(region: string, enabled = true) {
  return useQuery({
    queryKey: ["heatmap", region],
    queryFn: () =>
      fetchJson<{ cells: HeatmapCell[] }>(
        `/api/heatmap?region=${encodeURIComponent(region)}`,
      ).then((d) => d.cells),
    enabled: enabled && !!region,
    refetchInterval: 30_000,
  });
}

export function useEarningsCalendar(from: string, to: string, enabled = true) {
  return useQuery({
    queryKey: ["calendar", "earnings", from, to],
    queryFn: () =>
      fetchJson<{ earnings: EarningsEvent[] }>(
        `/api/calendar?type=earnings&from=${from}&to=${to}`,
      ).then((d) => d.earnings),
    staleTime: 600_000,
    enabled,
  });
}

export function useIpoCalendar(from: string, to: string) {
  return useQuery({
    queryKey: ["calendar", "ipo", from, to],
    queryFn: () =>
      fetchJson<{ ipos: IpoEvent[] }>(
        `/api/calendar?type=ipo&from=${from}&to=${to}`,
      ).then((d) => d.ipos),
    staleTime: 600_000,
  });
}

export function useBiopharmaEvents() {
  return useQuery({
    queryKey: ["biopharma", "events"],
    queryFn: () =>
      fetchJson<BiopharmaEventsResponse>("/api/biopharma/events"),
    // Refresh every ~5 min (server cache TTL matches), not on a tight interval.
    staleTime: 300_000,
    refetchInterval: 300_000,
    refetchOnWindowFocus: false,
  });
}

export function useBiopharmaCatalysts(symbols: string[] = []) {
  // Stable key regardless of watchlist ordering/casing.
  const key = [...new Set(symbols.map((s) => s.toUpperCase()))].sort().join(",");
  return useQuery({
    queryKey: ["biopharma", "catalysts", key],
    queryFn: () =>
      fetchJson<CatalystCalendarResponse>(
        `/api/biopharma/catalysts${key ? `?symbols=${encodeURIComponent(key)}` : ""}`,
      ),
    // Public registry/official calendar data changes slower than news tape.
    staleTime: 6 * 60 * 60_000,
    refetchInterval: 6 * 60 * 60_000,
    refetchOnWindowFocus: false,
  });
}

export function useReactionProfile(symbol: string | null) {
  return useQuery({
    queryKey: ["biopharma", "reaction", symbol],
    queryFn: () =>
      fetchJson<{ profile: ReactionProfile | null }>(
        `/api/biopharma/reaction?symbol=${encodeURIComponent(symbol!)}`,
      ).then((d) => d.profile),
    enabled: !!symbol,
    // Daily-candle derived — changes slowly; cache for the session.
    staleTime: 6 * 60 * 60_000,
    refetchOnWindowFocus: false,
  });
}

export function usePositioning(symbol: string | null) {
  return useQuery({
    queryKey: ["biopharma", "positioning", symbol],
    queryFn: () =>
      fetchJson<{ positioning: PositioningSignals }>(
        `/api/biopharma/positioning?symbol=${encodeURIComponent(symbol!)}`,
      ).then((d) => d.positioning),
    enabled: !!symbol,
    // Short interest is semi-monthly and the rest is context (not a trading
    // signal) — cache for the session.
    staleTime: 6 * 60 * 60_000,
    refetchOnWindowFocus: false,
  });
}

export function useUniversePositioning(symbols: string[]) {
  const key = [...new Set(symbols)].sort().join(",");
  return useQuery({
    queryKey: ["biopharma", "universePositioning", key],
    queryFn: () =>
      fetchJson<{ positioning: Record<string, CompactPositioning> }>(
        `/api/biopharma/positioning/batch?symbols=${encodeURIComponent(key)}`,
      ).then((d) => d.positioning),
    enabled: key.length > 0,
    // Short interest is semi-monthly, sector move is context — cache for the
    // session (same as the drawer card's positioning).
    staleTime: 6 * 60 * 60_000,
    refetchOnWindowFocus: false,
  });
}

export function usePipeline(symbol: string | null) {
  return useQuery({
    queryKey: ["biopharma", "pipeline", symbol],
    queryFn: () =>
      fetchJson<{ pipeline: PipelineData | null; failed?: boolean }>(
        `/api/biopharma/pipeline?symbol=${encodeURIComponent(symbol!)}`,
      ),
    enabled: !!symbol,
    // Genuine data / genuine empty is cache-worthy for the session; a transient
    // fetch-failure (failed:true) goes stale in 30s so it retries soon instead of
    // being pinned as a false "no programs" for 6h.
    staleTime: (query) => (query.state.data?.failed ? 30_000 : 6 * 60 * 60_000),
    refetchOnWindowFocus: false,
  });
}

export function useTrialDetail(nct: string | null) {
  return useQuery({
    queryKey: ["biopharma", "trial", nct],
    queryFn: () =>
      fetchJson<{ trial: import("@/lib/biopharma/trialDetail").TrialDetail | null }>(
        `/api/biopharma/trial?nct=${encodeURIComponent(nct!)}`,
      ).then((d) => d.trial),
    enabled: !!nct,
    staleTime: 6 * 60 * 60_000,
    refetchOnWindowFocus: false,
  });
}

export function useBiopharmaCapitalFlow(window: CapitalFlowWindow) {
  return useQuery({
    queryKey: ["biopharma", "capital-flow", window],
    queryFn: () => fetchJson<CapitalFlowResponse>(`/api/biopharma/capital-flow?window=${encodeURIComponent(window)}`),
    // Capital-flow tape is derived from the current feed for v1; keep cadence aligned with news.
    staleTime: 300_000,
    refetchInterval: 300_000,
    refetchOnWindowFocus: false,
  });
}

/** On-demand source-grounded LLM enrichment for one event (fired on drawer
 * open). Returns the deterministic event unchanged when enrichment is disabled
 * or fails — never errors to the user. */
export function useEventEnrichment(event: BiopharmaEvent | null) {
  return useQuery({
    queryKey: ["biopharma", "enrich", event?.id, event?.source.url],
    queryFn: async () => {
      const res = await fetch("/api/biopharma/enrich", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event }),
      });
      const data = (await res.json()) as EnrichmentResponse;
      // Do not cache negative fallback as a successful enrichment result. A
      // missing provider, timeout, or guard rejection should be retried on the
      // next drawer open after env/config is fixed rather than persisting for
      // the whole browser session.
      if (!res.ok || !data.enriched) {
        throw new Error(`Biopharma enrichment unavailable: ${data.reason ?? res.status}`);
      }
      return data;
    },
    enabled: !!event,
    staleTime: 30 * 60_000,
    retry: false,
  });
}

export function useSearch(q: string, assetClass?: "equity" | "crypto" | "commodity") {
  return useQuery({
    queryKey: ["search", q, assetClass ?? "all"],
    queryFn: () =>
      fetchJson<{ results: SearchResult[] }>(
        `/api/search?q=${encodeURIComponent(q)}${assetClass ? `&class=${assetClass}` : ""}`,
      ).then((d) => d.results),
    enabled: q.trim().length >= 1,
    staleTime: 300_000,
  });
}

/** Cron-banked official regulatory decisions (FDA + EMA) for the Regulatory
 * tab. Banked server-side every 6h; a missing/error bank reads as an empty
 * list here — the companion meta hook carries the honesty ("couldn't check"). */
export function useBiopharmaRegulatory(window: "30d" | "90d") {
  return useQuery({
    queryKey: ["biopharma", "regulatory", window],
    queryFn: () => fetchJson<RegulatoryResponse>(`/api/biopharma/regulatory?window=${window}`),
    staleTime: 300_000,
    refetchInterval: 900_000,
    refetchOnWindowFocus: false,
  });
}

/** Per-source ingestion freshness (fda_drugsfda / fda_press / ema_news) — the
 * "checked Xh ago / couldn't check" states. */
export function useBiopharmaRegulatoryMeta() {
  return useQuery({
    queryKey: ["biopharma", "regulatory", "meta"],
    queryFn: () => fetchJson<RegulatoryMetaResponse>(`/api/biopharma/regulatory/meta`),
    staleTime: 300_000,
    refetchInterval: 900_000,
    refetchOnWindowFocus: false,
  });
}
