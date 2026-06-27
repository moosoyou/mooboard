export interface Quote {
  symbol: string;
  price: number;
  change: number;
  changePct: number;
  high: number;
  low: number;
  open: number;
  prevClose: number;
  /** epoch seconds of last update */
  t: number;
  /** ISO currency code, e.g. "USD" or "HKD". */
  currency?: string;
  /** Company display name, e.g. "WuXi Biologics". */
  name?: string;
  /** Data source/venue, e.g. "Yahoo", "Finnhub", "Hyperliquid", or "Demo". */
  venue?: string;
  /** Crypto perp extras (Hyperliquid): hourly funding rate (decimal). */
  funding?: number;
  /** Open interest, in USD notional. */
  openInterestUsd?: number;
  /** 24h traded volume, in USD notional. */
  volumeUsd?: number;
}

export interface Candle {
  /** epoch seconds */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type NewsRelevanceScope = "company" | "adjacent" | "market" | "rejected";
export type NewsConfidence = "high" | "medium" | "low";
export type NewsSourceTier =
  | "official"
  | "wire"
  | "mainstream"
  | "specialist"
  | "market-data"
  | "excluded-opinion"
  | "unknown";

export interface NewsItem {
  id: string;
  headline: string;
  summary: string;
  source: string;
  url: string;
  datetime: number;
  related?: string;
  image?: string;
  /** Company-news relevance metadata, present on ticker-scoped equity news. */
  relevanceScope?: NewsRelevanceScope;
  relevanceScore?: number;
  relevanceReasons?: string[];
  sourceTier?: NewsSourceTier;
  confidence?: NewsConfidence;
}

export interface SearchResult {
  symbol: string;
  description: string;
  type: string;
}

export type Resolution =
  | "1month"
  | "1week"
  | "1day"
  | "12h"
  | "6h"
  | "4h"
  | "1h"
  | "15min"
  | "5min"
  | "1min";

export interface Mover {
  symbol: string;
  name: string;
  sector: string;
  price: number;
  change: number;
  changePct: number;
  /** Crypto (Hyperliquid) extras — 24h notional volume / open interest in USD. */
  volumeUsd?: number;
  openInterestUsd?: number;
}

/** A constituent in the equity treemap (Finviz-style): sized by market cap,
 * grouped by sector, colored by % change. */
export interface HeatmapCell {
  symbol: string;
  name: string;
  sector: string;
  price: number;
  changePct: number;
  /** Market cap in USD — drives tile area. */
  marketCap: number;
}

export interface EarningsEvent {
  symbol: string;
  date: string; // YYYY-MM-DD
  hour: string; // "bmo" | "amc" | "dmh" | ""
  epsEstimate: number | null;
  epsActual: number | null;
  revenueEstimate: number | null;
  revenueActual: number | null;
}

export interface IpoEvent {
  symbol: string;
  name: string;
  date: string;
  exchange: string;
  priceRange: string;
  shares: number | null;
}

/** A single streamed trade tick. */
export interface Trade {
  symbol: string;
  price: number;
  t: number;
}
