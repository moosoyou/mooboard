import "server-only";
import type {
  Candle,
  EarningsEvent,
  IpoEvent,
  Mover,
  NewsItem,
  Quote,
  Resolution,
  SearchResult,
} from "./types";
import {
  mockCandles,
  mockEarnings,
  mockIpos,
  mockNews,
  mockQuote,
} from "./mock";
import { UNIVERSE } from "./universe";

const FINNHUB_KEY = process.env.FINNHUB_API_KEY?.trim();
const TWELVE_KEY = process.env.TWELVEDATA_API_KEY?.trim();

export const hasFinnhub = !!FINNHUB_KEY;
export const hasTwelve = !!TWELVE_KEY;

/** Simple in-memory TTL cache to respect free-tier rate limits. */
const cache = new Map<string, { exp: number; data: unknown }>();
function getCache<T>(key: string): T | null {
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) return hit.data as T;
  return null;
}
function setCache(key: string, data: unknown, ttlMs: number) {
  cache.set(key, { exp: Date.now() + ttlMs, data });
}

async function fetchJson(url: string, ttlMs: number): Promise<any> {
  const cached = getCache<any>(url);
  if (cached) return cached;
  const res = await fetch(url, { next: { revalidate: 0 } });
  if (!res.ok) throw new Error(`Upstream ${res.status}`);
  const json = await res.json();
  setCache(url, json, ttlMs);
  return json;
}

/**
 * Quote cache TTL. Finnhub's free tier allows 60 req/min and each symbol is a
 * separate call (no batch), so we cache generously and let the streaming
 * WebSocket provide intraday freshness. This keeps us comfortably under the
 * limit even with the tape + watchlist + movers all polling.
 */
const QUOTE_TTL = 60_000;

/** Last successful real quote per symbol — served on transient errors so we
 * never show a fabricated price when a real key is configured. */
const lastGoodQuote = new Map<string, Quote>();

function emptyQuote(symbol: string): Quote {
  return {
    symbol,
    price: 0,
    change: 0,
    changePct: 0,
    high: 0,
    low: 0,
    open: 0,
    prevClose: 0,
    t: 0,
  };
}

export async function getQuote(symbol: string): Promise<Quote> {
  // No key → demo mode (a banner tells the user it's simulated).
  if (!hasFinnhub) return mockQuote(symbol);
  try {
    const j = await fetchJson(
      `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${FINNHUB_KEY}`,
      QUOTE_TTL,
    );
    if (j.c == null || j.c === 0) {
      // Unknown symbol or no data — never fabricate; serve last good or empty.
      return lastGoodQuote.get(symbol) ?? emptyQuote(symbol);
    }
    const q: Quote = {
      symbol,
      price: j.c,
      change: j.d ?? 0,
      changePct: j.dp ?? 0,
      high: j.h ?? 0,
      low: j.l ?? 0,
      open: j.o ?? 0,
      prevClose: j.pc ?? 0,
      t: j.t ?? Math.floor(Date.now() / 1000),
    };
    lastGoodQuote.set(symbol, q);
    return q;
  } catch {
    // Rate-limited / network error: serve last known good, otherwise empty.
    return lastGoodQuote.get(symbol) ?? emptyQuote(symbol);
  }
}

export async function getQuotes(symbols: string[]): Promise<Quote[]> {
  return Promise.all(symbols.map((s) => getQuote(s)));
}

const RES_OUTSIZE: Record<Resolution, number> = {
  "1day": 180,
  "1week": 156,
  "1h": 168,
  "15min": 130,
  "5min": 120,
};

export async function getCandles(
  symbol: string,
  resolution: Resolution,
): Promise<Candle[]> {
  const outputsize = RES_OUTSIZE[resolution] ?? 180;
  if (!hasTwelve) return mockCandles(symbol, outputsize);
  try {
    const j = await fetchJson(
      `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(symbol)}&interval=${resolution}&outputsize=${outputsize}&apikey=${TWELVE_KEY}`,
      60000,
    );
    if (j.status === "error" || !Array.isArray(j.values)) {
      return mockCandles(symbol, outputsize);
    }
    return j.values
      .map((v: any) => ({
        time: Math.floor(new Date(v.datetime).getTime() / 1000),
        open: parseFloat(v.open),
        high: parseFloat(v.high),
        low: parseFloat(v.low),
        close: parseFloat(v.close),
        volume: parseFloat(v.volume ?? "0"),
      }))
      .reverse();
  } catch {
    return mockCandles(symbol, outputsize);
  }
}

export async function getNews(symbol?: string): Promise<NewsItem[]> {
  if (!hasFinnhub) return mockNews(symbol);
  try {
    let url: string;
    if (symbol) {
      const to = new Date().toISOString().slice(0, 10);
      const from = new Date(Date.now() - 7 * 86400_000)
        .toISOString()
        .slice(0, 10);
      url = `https://finnhub.io/api/v1/company-news?symbol=${encodeURIComponent(symbol)}&from=${from}&to=${to}&token=${FINNHUB_KEY}`;
    } else {
      url = `https://finnhub.io/api/v1/news?category=general&token=${FINNHUB_KEY}`;
    }
    const j = await fetchJson(url, 120000);
    if (!Array.isArray(j) || j.length === 0) return mockNews(symbol);
    return j
      .filter((n: any) => n.headline && n.url)
      .slice(0, 40)
      .map((n: any) => ({
        id: String(n.id ?? n.url),
        headline: n.headline,
        summary: n.summary ?? "",
        source: n.source ?? "",
        url: n.url,
        datetime: n.datetime ?? Math.floor(Date.now() / 1000),
        related: n.related ?? symbol,
        image: n.image || undefined,
      }));
  } catch {
    return mockNews(symbol);
  }
}

export const FINNHUB_KEY_PRESENT = hasFinnhub;
/** Exposed for the SSE streaming route (server-side only). */
export function getFinnhubKey(): string | undefined {
  return FINNHUB_KEY;
}

export async function getMovers(): Promise<Mover[]> {
  const quotes = await getQuotes(UNIVERSE.map((u) => u.symbol));
  const bySymbol = new Map(quotes.map((q) => [q.symbol, q]));
  return UNIVERSE.map((u) => {
    const q = bySymbol.get(u.symbol);
    return {
      symbol: u.symbol,
      name: u.name,
      sector: u.sector,
      price: q?.price ?? 0,
      change: q?.change ?? 0,
      changePct: q?.changePct ?? 0,
    };
  });
}

export async function getEarningsCalendar(
  from: string,
  to: string,
): Promise<EarningsEvent[]> {
  if (!hasFinnhub) return mockEarnings(from, to);
  try {
    const j = await fetchJson(
      `https://finnhub.io/api/v1/calendar/earnings?from=${from}&to=${to}&token=${FINNHUB_KEY}`,
      600000,
    );
    if (!Array.isArray(j.earningsCalendar)) return mockEarnings(from, to);
    return j.earningsCalendar.map((e: any) => ({
      symbol: e.symbol,
      date: e.date,
      hour: e.hour ?? "",
      epsEstimate: e.epsEstimate ?? null,
      epsActual: e.epsActual ?? null,
      revenueEstimate: e.revenueEstimate ?? null,
      revenueActual: e.revenueActual ?? null,
    }));
  } catch {
    return mockEarnings(from, to);
  }
}

export async function getIpoCalendar(
  from: string,
  to: string,
): Promise<IpoEvent[]> {
  if (!hasFinnhub) return mockIpos(from, to);
  try {
    const j = await fetchJson(
      `https://finnhub.io/api/v1/calendar/ipo?from=${from}&to=${to}&token=${FINNHUB_KEY}`,
      600000,
    );
    if (!Array.isArray(j.ipoCalendar)) return mockIpos(from, to);
    return j.ipoCalendar.map((e: any) => ({
      symbol: e.symbol ?? "",
      name: e.name ?? "",
      date: e.date,
      exchange: e.exchange ?? "",
      priceRange: e.price ?? "",
      shares: e.numberOfShares ?? null,
    }));
  } catch {
    return mockIpos(from, to);
  }
}

export async function searchSymbols(q: string): Promise<SearchResult[]> {
  if (!hasFinnhub) {
    const upper = q.toUpperCase();
    return [
      { symbol: upper, description: `${upper} (demo)`, type: "Common Stock" },
    ];
  }
  try {
    const j = await fetchJson(
      `https://finnhub.io/api/v1/search?q=${encodeURIComponent(q)}&token=${FINNHUB_KEY}`,
      300000,
    );
    if (!Array.isArray(j.result)) return [];
    return j.result
      .filter((r: any) => r.symbol && !r.symbol.includes("."))
      .slice(0, 12)
      .map((r: any) => ({
        symbol: r.symbol,
        description: r.description ?? "",
        type: r.type ?? "",
      }));
  } catch {
    return [];
  }
}
