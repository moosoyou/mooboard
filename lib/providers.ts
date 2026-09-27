import "server-only";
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
import {
  mockCandles,
  mockEarnings,
  mockIpos,
  mockNews,
  mockQuote,
} from "./mock";
import { UNIVERSE } from "./universe";
import { REGIONS, DEFAULT_REGION } from "./regions";
import { SECTORS } from "./sectors";
import { COMMODITIES, COMMODITY_SYMBOLS } from "./commodities";
import {
  getHyperliquidQuote,
  getHyperliquidCandles,
  getHyperliquidMarket,
  isHlTradfi,
} from "./hyperliquid";
import { getNaverHeatmap } from "./naver";
import { annotateCompanyNews, isLowQualityNewsItem, isTrustedNewsSource } from "./news/companyRelevance";
import { getOfficialCompanyNews } from "./news/officialCompanyNews";
import { searchCompanyDisclosures, searchCompanyNews } from "./news/searchFallback";
import { getSecFilingNews } from "./news/secFilings";
import { isSearchableSymbol, isTickerLikeQuery, mapYahooSearchQuotes } from "./symbolSearch";

const FINNHUB_KEY = process.env.FINNHUB_API_KEY?.trim();
const TWELVE_KEY = process.env.TWELVEDATA_API_KEY?.trim();
const UA = "Mozilla/5.0 (compatible; Mooboard/1.0)";

export const hasFinnhub = !!FINNHUB_KEY;
export const hasTwelve = !!TWELVE_KEY;

/** Simple in-memory TTL cache to respect free-tier rate limits. */
const MAX_CACHE_ENTRIES = 500;
const cache = new Map<string, { exp: number; data: unknown }>();
function getCache<T>(key: string): T | null {
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) return hit.data as T;
  if (hit) cache.delete(key);
  return null;
}
function setCache(key: string, data: unknown, ttlMs: number) {
  const now = Date.now();
  if (cache.size >= MAX_CACHE_ENTRIES) {
    for (const [k, v] of cache) {
      if (v.exp <= now || cache.size >= MAX_CACHE_ENTRIES) cache.delete(k);
      if (cache.size < MAX_CACHE_ENTRIES) break;
    }
  }
  cache.set(key, { exp: Date.now() + ttlMs, data });
}

async function fetchJson(url: string, ttlMs: number): Promise<any> {
  const cached = getCache<any>(url);
  if (cached) return cached;
  const res = await fetch(url, {
    next: { revalidate: 0 },
    // Yahoo Finance rejects requests without a browser-like User-Agent.
    headers: { "User-Agent": "Mozilla/5.0 (compatible; Mooboard/1.0)" },
  });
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

/** Symbols Yahoo handles that Finnhub's free tier can't: international
 * listings ("2269.HK"), FX pairs ("HKDUSD=X"), and crypto ("BTC-USD"). */
function isInternational(symbol: string): boolean {
  return symbol.includes(".") || symbol.includes("=") || symbol.includes("-");
}

/** Crypto pairs ("BTC-USD") — quoted/charted via Hyperliquid (Yahoo fallback). */
function isCrypto(symbol: string): boolean {
  return /-USD$/i.test(symbol);
}

/** Yahoo-quoted index symbols ("^GSPC", "^IXIC", "^VIX"). Finnhub's free tier
 * can't quote indices, and the banner must show the index LEVEL itself — not a
 * tracking ETF (SPY ≠ S&P 500). Routed to Yahoo like international symbols. */
function isYahooIndex(symbol: string): boolean {
  return symbol.startsWith("^");
}

/** Any Hyperliquid perp (crypto coin or "AAPL-XYZ" tradfi perp). */
function isHlPerp(symbol: string): boolean {
  return isCrypto(symbol) || isHlTradfi(symbol);
}

/** Company-name cache. Names are static, so we keep them for the process
 * lifetime. Seeded from the curated universe so megacaps/movers need no extra
 * profile calls; other US tickers are looked up once via Finnhub profile2. */
const nameCache = new Map<string, string>(
  UNIVERSE.map((u) => [u.symbol, u.name]),
);

/** Lazily fetch and cache a US company name (fire-and-forget, never blocks). */
async function warmName(symbol: string): Promise<void> {
  if (!hasFinnhub || nameCache.has(symbol)) return;
  nameCache.set(symbol, ""); // mark in-flight to avoid duplicate fetches
  try {
    const j = await fetchJson(
      `https://finnhub.io/api/v1/stock/profile2?symbol=${encodeURIComponent(symbol)}&token=${FINNHUB_KEY}`,
      7 * 86400_000,
    );
    if (j?.name) nameCache.set(symbol, j.name);
  } catch {
    nameCache.delete(symbol); // allow a retry later
  }
}

async function getYahooSearchName(symbol: string): Promise<string | undefined> {
  try {
    const j = await fetchJson(
      `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(symbol)}`,
      7 * 86400_000,
    );
    const match = (j?.quotes ?? []).find((q: any) => String(q?.symbol ?? "").toUpperCase() === symbol.toUpperCase()) ?? j?.quotes?.[0];
    return match?.longname || match?.shortname || undefined;
  } catch {
    return undefined;
  }
}

async function resolveCompanyName(symbol: string): Promise<string | undefined> {
  const cached = nameCache.get(symbol);
  if (cached) return cached;
  if (!hasFinnhub) {
    const yahooSearchName = await getYahooSearchName(symbol);
    if (yahooSearchName) return yahooSearchName;
    const yahooQuote = await getYahooQuote(symbol);
    return yahooQuote.name;
  }
  try {
    const j = await fetchJson(
      `https://finnhub.io/api/v1/stock/profile2?symbol=${encodeURIComponent(symbol)}&token=${FINNHUB_KEY}`,
      7 * 86400_000,
    );
    if (j?.name) {
      nameCache.set(symbol, j.name);
      return j.name;
    }
  } catch {
    // Company name is helpful for search, but absence should not block news.
  }
  const yahooSearchName = await getYahooSearchName(symbol);
  if (yahooSearchName) {
    nameCache.set(symbol, yahooSearchName);
    return yahooSearchName;
  }
  const yahooQuote = await getYahooQuote(symbol);
  if (yahooQuote.name) {
    nameCache.set(symbol, yahooQuote.name);
    return yahooQuote.name;
  }
  return undefined;
}

/** Industry cache, parallel to nameCache. `undefined` is a real value here
 * (resolved but unknown), so membership is tracked via the map key. */
const industryCache = new Map<string, string | undefined>();

/**
 * Resolve a ticker to `{ name, industry }`. Prefers Finnhub profile2 (which
 * carries `finnhubIndustry`); falls back to the global Yahoo name resolver with
 * unknown industry. Cached for the process lifetime. Used by the catalyst
 * engine to map watchlist tickers → CT.gov sponsors and to gate non-biopharma
 * names before spending an API call. */
export async function resolveCompanyProfile(
  symbol: string,
): Promise<{ name?: string; industry?: string }> {
  const cachedName = nameCache.get(symbol);
  if (cachedName && industryCache.has(symbol)) {
    return { name: cachedName, industry: industryCache.get(symbol) };
  }
  if (hasFinnhub) {
    try {
      const j = await fetchJson(
        `https://finnhub.io/api/v1/stock/profile2?symbol=${encodeURIComponent(symbol)}&token=${FINNHUB_KEY}`,
        7 * 86400_000,
      );
      if (j?.name) {
        const industry = j.finnhubIndustry || undefined;
        nameCache.set(symbol, j.name);
        industryCache.set(symbol, industry);
        return { name: j.name, industry };
      }
    } catch {
      // fall through to the Yahoo resolver
    }
  }
  const name = await resolveCompanyName(symbol);
  industryCache.set(symbol, undefined);
  return { name, industry: undefined };
}

export interface CompanyProfile {
  /** GICS-style sector (e.g. "Healthcare", "Technology"). */
  sector?: string;
  /** Finer industry label when available (e.g. "Biotechnology"). */
  industry?: string;
  /** Company display name (e.g. "AeroVironment, Inc."). */
  name?: string;
}

/** Sector/industry classification per symbol. Static within a process run, so
 * cached for its lifetime. Bounded by the held/searched symbol universe. */
const profileCache = new Map<string, CompanyProfile>();

/** Resolve sector/industry from Yahoo's crumb-free v1 search endpoint — the same
 * GICS-style taxonomy as the curated SECTORS map, with international coverage.
 * Returns null when nothing classifies (caller buckets as "Unclassified"). */
async function resolveYahooSectorProfile(symbol: string): Promise<CompanyProfile | null> {
  try {
    const j = await fetchJson(
      `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(symbol)}`,
      7 * 86400_000,
    );
    const quotes: any[] = Array.isArray(j?.quotes) ? j.quotes : [];
    // Symbol-only classification must be an EXACT Yahoo symbol match — never fall
    // back to the first search hit (that would misclassify on a fuzzy result).
    const m = quotes.find((q) => String(q?.symbol ?? "").toUpperCase() === symbol.toUpperCase());
    if (!m) return null;
    const sector = m.sector || m.sectorDisp || undefined;
    const industry = m.industry || m.industryDisp || undefined;
    const name = m.longname || m.shortname || undefined;
    if (!sector && !industry && !name) return null;
    return { sector, industry, name };
  } catch {
    return null;
  }
}

/**
 * Batched sector/industry lookup for portfolio composition. Seeds from the
 * curated GICS map (instant, no network), then resolves the rest via the
 * crumb-free Yahoo search endpoint. Crypto/commodity symbols are skipped (no
 * equity sector — the caller buckets them by asset class). Symbols that don't
 * classify are simply absent from the result; nothing is ever fabricated.
 */
export async function getCompanyProfiles(symbols: string[]): Promise<Record<string, CompanyProfile>> {
  const out: Record<string, CompanyProfile> = {};
  await Promise.all(
    symbols.map(async (raw) => {
      const symbol = raw.trim().toUpperCase();
      if (!symbol) return;
      const cached = profileCache.get(symbol);
      if (cached) {
        out[symbol] = cached;
        return;
      }
      const seeded = SECTORS[symbol];
      if (seeded) {
        const p: CompanyProfile = { sector: seeded, name: nameCache.get(symbol) || undefined };
        profileCache.set(symbol, p);
        out[symbol] = p;
        return;
      }
      // Non-equity holdings have no GICS sector — let the caller bucket them.
      if (isCrypto(symbol) || isHlTradfi(symbol) || COMMODITY_SYMBOLS.includes(symbol)) return;
      const resolved = await resolveYahooSectorProfile(symbol);
      if (resolved) {
        profileCache.set(symbol, resolved);
        out[symbol] = resolved;
      }
    }),
  );
  return out;
}

/** Quote an international symbol via Yahoo Finance (free, no key, global). */
async function getYahooQuote(symbol: string): Promise<Quote> {
  try {
    const j = await fetchJson(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d`,
      QUOTE_TTL,
    );
    const m = j?.chart?.result?.[0]?.meta;
    if (!m || m.regularMarketPrice == null) {
      return lastGoodQuote.get(symbol) ?? emptyQuote(symbol);
    }
    const price = m.regularMarketPrice;
    const prevClose = m.chartPreviousClose ?? m.previousClose ?? price;
    const change = price - prevClose;
    const q: Quote = {
      symbol,
      price,
      change,
      changePct: prevClose ? (change / prevClose) * 100 : 0,
      high: m.regularMarketDayHigh ?? 0,
      low: m.regularMarketDayLow ?? 0,
      open: m.regularMarketOpen ?? 0,
      prevClose,
      t: m.regularMarketTime ?? Math.floor(Date.now() / 1000),
      currency: m.currency ?? undefined,
      name: m.shortName || m.longName || undefined,
      venue: "Yahoo",
    };
    lastGoodQuote.set(symbol, q);
    return q;
  } catch {
    return lastGoodQuote.get(symbol) ?? emptyQuote(symbol);
  }
}

export async function getQuote(symbol: string): Promise<Quote> {
  // Crypto + tradfi perps → Hyperliquid. Crypto falls back to Yahoo if the coin
  // isn't listed; tradfi perps are HL-only.
  if (isHlPerp(symbol)) {
    const hl = await getHyperliquidQuote(symbol);
    if (hl) return hl;
    if (isCrypto(symbol)) return getYahooQuote(symbol);
    return lastGoodQuote.get(symbol) ?? emptyQuote(symbol);
  }
  // Indices + international symbols go to Yahoo (Finnhub's free tier can't quote
  // them; works with or without a key).
  if (isYahooIndex(symbol) || isInternational(symbol)) return getYahooQuote(symbol);
  // No key → demo mode (a banner tells the user it's simulated).
  if (!hasFinnhub) return mockQuote(symbol);
  try {
    const j = await fetchJson(
      `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${FINNHUB_KEY}`,
      QUOTE_TTL,
    );
    if (j.c == null || j.c === 0) {
      // No data from Finnhub (rate-limited, or a ticker the free tier can't
      // quote). Fall back to Yahoo — the same source the chart uses — so a
      // watchlist row never shows "—" while its chart is populated. Truly
      // unknown symbols return empty everywhere (no fabricated prices).
      const yq = await getYahooQuote(symbol);
      if (yq.price > 0) {
        if (!yq.name) yq.name = nameCache.get(symbol) || undefined;
        lastGoodQuote.set(symbol, yq);
        return yq;
      }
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
      currency: "USD",
      name: nameCache.get(symbol) || undefined,
      venue: "Finnhub",
    };
    if (!nameCache.has(symbol)) void warmName(symbol);
    lastGoodQuote.set(symbol, q);
    return q;
  } catch {
    // Rate-limited / network error: serve last known good, else try Yahoo,
    // else empty (never a fabricated price when a real key is configured).
    const cached = lastGoodQuote.get(symbol);
    if (cached) return cached;
    const yq = await getYahooQuote(symbol);
    return yq.price > 0 ? yq : emptyQuote(symbol);
  }
}

export async function getQuotes(symbols: string[]): Promise<Quote[]> {
  return Promise.all(symbols.map((s) => getQuote(s)));
}

const RES_OUTSIZE: Partial<Record<Resolution, number>> = {
  "1month": 120,
  "1week": 156,
  "1day": 180,
  "12h": 160,
  "6h": 160,
  "4h": 160,
  "1h": 168,
  "15min": 130,
  "5min": 120,
  "1min": 150,
};

/** Yahoo interval + range per resolution. 4h/6h/12h are derived (aggregated
 * from 1h), so they aren't listed here. */
const YAHOO_RANGE: Partial<Record<Resolution, { interval: string; range: string }>> = {
  // "max" glitches 1mo to weekly spacing, so 10y is used for monthly.
  "1month": { interval: "1mo", range: "10y" },
  "1week": { interval: "1wk", range: "5y" },
  "1day": { interval: "1d", range: "1y" },
  "1h": { interval: "1h", range: "3mo" },
  "15min": { interval: "15m", range: "5d" },
  "5min": { interval: "5m", range: "5d" },
  "1min": { interval: "1m", range: "5d" },
};

/** Resolutions with no native source interval — aggregated from 1h candles. */
const AGG_HOURS: Partial<Record<Resolution, number>> = { "4h": 4, "6h": 6, "12h": 12 };

/** Bucket finer candles into fixed N-hour OHLCV bars (aligned to UTC). */
function aggregateCandles(c: Candle[], hours: number): Candle[] {
  const span = hours * 3600;
  const out: Candle[] = [];
  const idx = new Map<number, Candle>();
  for (const k of c) {
    const b = Math.floor(k.time / span) * span;
    const cur = idx.get(b);
    if (!cur) {
      const bar = { time: b, open: k.open, high: k.high, low: k.low, close: k.close, volume: k.volume || 0 };
      idx.set(b, bar);
      out.push(bar);
    } else {
      cur.high = Math.max(cur.high, k.high);
      cur.low = Math.min(cur.low, k.low);
      cur.close = k.close;
      cur.volume += k.volume || 0;
    }
  }
  return out.sort((a, b) => a.time - b.time);
}

async function getYahooCandles(
  symbol: string,
  resolution: Resolution,
): Promise<Candle[]> {
  const { interval, range } = YAHOO_RANGE[resolution] ?? { interval: "1d", range: "1y" };
  try {
    const j = await fetchJson(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${interval}&range=${range}`,
      60000,
    );
    const r = j?.chart?.result?.[0];
    const ts: number[] = r?.timestamp ?? [];
    const q = r?.indicators?.quote?.[0];
    if (!ts.length || !q) return [];
    const out: Candle[] = [];
    for (let i = 0; i < ts.length; i++) {
      if (q.open[i] == null || q.close[i] == null) continue;
      out.push({
        time: ts[i],
        open: q.open[i],
        high: q.high[i],
        low: q.low[i],
        close: q.close[i],
        volume: q.volume[i] ?? 0,
      });
    }
    return out;
  } catch {
    return [];
  }
}

export async function getCandles(
  symbol: string,
  resolution: Resolution,
): Promise<Candle[]> {
  const aggH = AGG_HOURS[resolution]; // 4/6/12, or undefined

  // Crypto + tradfi charts come from Hyperliquid. 4h/12h are native; 6h (and
  // any non-native interval) is aggregated from 1h. Tradfi is HL-only; crypto
  // falls through to Yahoo for unlisted coins.
  if (isCrypto(symbol) || isHlTradfi(symbol)) {
    let hl: Candle[];
    if (aggH) {
      const base = await getHyperliquidCandles(symbol, "1h");
      hl = base.length ? aggregateCandles(base, aggH) : [];
    } else {
      hl = await getHyperliquidCandles(symbol, resolution);
    }
    if (hl.length) return hl;
    // Only synthesize candles in demo mode (no key). In live mode an empty
    // result means the symbol genuinely has no data — never fabricate a chart.
    if (isHlTradfi(symbol)) return hasFinnhub ? [] : mockCandles(symbol, RES_OUTSIZE[resolution] ?? 180);
    // crypto: fall through to Yahoo for unlisted coins
  }

  // All other charts use our own engine fed by Yahoo (covers US + international,
  // free, no key). 4h/6h/12h are aggregated from 1h. Fall back to mock only
  // when Yahoo returns nothing.
  let candles: Candle[];
  if (aggH) {
    const base = await getYahooCandles(symbol, "1h");
    candles = base.length ? aggregateCandles(base, aggH) : [];
  } else {
    candles = await getYahooCandles(symbol, resolution);
  }
  if (candles.length) return candles;
  // Live mode: no upstream data → return empty (the chart shows "no data")
  // rather than a fabricated series. Demo mode keeps synthetic candles so the
  // unconfigured app still demonstrates the UI.
  return hasFinnhub ? [] : mockCandles(symbol, RES_OUTSIZE[resolution] ?? 180);
}

// Coin ticker → name keywords, so per-coin crypto news can be filtered out of
// the general crypto feed (Finnhub has no per-coin crypto endpoint).
const CRYPTO_ALIASES: Record<string, string> = {
  BTC: "bitcoin", ETH: "ethereum", SOL: "solana", XRP: "xrp", BNB: "bnb",
  ADA: "cardano", DOGE: "dogecoin", AVAX: "avalanche", LINK: "chainlink",
  DOT: "polkadot", LTC: "litecoin", BCH: "bitcoin cash", TRX: "tron",
  MATIC: "polygon", SHIB: "shiba", UNI: "uniswap", ATOM: "cosmos", XLM: "stellar",
  NEAR: "near", APT: "aptos", ARB: "arbitrum", OP: "optimism", SUI: "sui",
  TON: "toncoin", HYPE: "hyperliquid", PEPE: "pepe", WIF: "dogwifhat",
  TAO: "bittensor", INJ: "injective", FIL: "filecoin", KAS: "kaspa",
  ENA: "ethena", ONDO: "ondo",
};

function mapNewsItems(j: any[], symbol?: string): NewsItem[] {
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
}

export async function getNews(
  symbol?: string,
  opts?: { crypto?: boolean },
): Promise<NewsItem[]> {
  if (!hasFinnhub) return mockNews(symbol);
  try {
    // Per-coin crypto news: filter the crypto category feed to items that
    // actually mention the coin. Match the full name (e.g. "bitcoin") as a
    // substring and the ticker only on a word boundary (so "OP" doesn't match
    // "shop"). Returns only genuinely coin-specific items — possibly empty, so
    // the UI can show an honest empty state instead of mislabeling the feed.
    if (symbol && isCrypto(symbol)) {
      const coin = symbol.replace(/-USD$/i, "").toUpperCase();
      const feed = await fetchJson(
        `https://finnhub.io/api/v1/news?category=crypto&token=${FINNHUB_KEY}`,
        120000,
      );
      if (!Array.isArray(feed)) return [];
      const items = mapNewsItems(feed, symbol);
      const alias = CRYPTO_ALIASES[coin];
      const tickerRe = new RegExp(`\\b${coin.replace(/[^A-Z0-9]/gi, "")}\\b`, "i");
      return items.filter((n) => {
        const t = `${n.headline} ${n.summary}`;
        return (alias && t.toLowerCase().includes(alias)) || tickerRe.test(t);
      });
    }
    // Tradfi perp → news for the underlying ticker (e.g. AAPL-XYZ → AAPL).
    if (symbol && isHlTradfi(symbol)) symbol = symbol.replace(/-XYZ$/i, "");

    let url: string;
    if (symbol) {
      const companyName = await resolveCompanyName(symbol);
      const to = new Date().toISOString().slice(0, 10);
      const from = new Date(Date.now() - 14 * 86400_000).toISOString().slice(0, 10);
      url = `https://finnhub.io/api/v1/company-news?symbol=${encodeURIComponent(symbol)}&from=${from}&to=${to}&token=${FINNHUB_KEY}`;
      let providerItems: NewsItem[] = [];
      try {
        const j = await fetchJson(url, 120000);
        providerItems = Array.isArray(j) ? mapNewsItems(j, symbol) : [];
      } catch {
        providerItems = [];
      }
      let searchItems = (await searchCompanyNews(symbol, companyName)).filter((item) => isTrustedNewsSource(item.source));
      if (!searchItems.length && companyName) {
        searchItems = (await searchCompanyNews(symbol)).filter((item) => isTrustedNewsSource(item.source));
      }
      let disclosureItems = (await searchCompanyDisclosures(symbol, companyName)).filter((item) => isTrustedNewsSource(item.source));
      if (!disclosureItems.length && companyName) {
        disclosureItems = (await searchCompanyDisclosures(symbol)).filter((item) => isTrustedNewsSource(item.source));
      }
      const officialItems = await getOfficialCompanyNews(symbol, companyName);
      const secItems = await getSecFilingNews(symbol, companyName);
      const seen = new Set<string>();
      const combined = [...providerItems, ...officialItems, ...searchItems, ...disclosureItems, ...secItems].filter((item) => {
        const key = `${item.headline.toLowerCase()}|${item.source.toLowerCase()}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      return annotateCompanyNews(combined, { symbol, companyName }).slice(0, 30);
    } else {
      // General market feed — crypto category for the Crypto tab.
      url = `https://finnhub.io/api/v1/news?category=${opts?.crypto ? "crypto" : "general"}&token=${FINNHUB_KEY}`;
    }
    const j = await fetchJson(url, 120000);
    if (!Array.isArray(j) || j.length === 0) return [];
    const items = mapNewsItems(j, symbol);
    return items.filter((item) => !isLowQualityNewsItem(item));
  } catch {
    return [];
  }
}

export const FINNHUB_KEY_PRESENT = hasFinnhub;
/** Exposed for the SSE streaming route (server-side only). */
export function getFinnhubKey(): string | undefined {
  return FINNHUB_KEY;
}

export async function getMovers(regionId?: string): Promise<Mover[]> {
  // Crypto + tradfi are sourced live from Hyperliquid (one request per dex),
  // carrying volume / open interest instead of market cap.
  if (regionId === "crypto" || regionId === "tradfi") {
    const market = await getHyperliquidMarket(regionId === "tradfi" ? "xyz" : undefined);
    const sector = regionId === "tradfi" ? "TradFi" : "Crypto";
    return market.map((m) => ({
      symbol: m.symbol,
      name: m.name,
      sector,
      price: m.price,
      change: m.change,
      changePct: m.changePct,
      volumeUsd: m.volumeUsd,
      openInterestUsd: m.openInterestUsd,
    }));
  }
  // Commodities — curated futures universe quoted via Yahoo, carrying the
  // category as the "sector" for category-grouped heatmap tiles.
  if (regionId === "commodities") {
    const quotes = await getQuotes(COMMODITY_SYMBOLS);
    const bySymbol = new Map(quotes.map((q) => [q.symbol, q]));
    return COMMODITIES.map((c) => {
      const q = bySymbol.get(c.symbol);
      return {
        symbol: c.symbol,
        name: c.name,
        sector: c.category,
        price: q?.price ?? 0,
        change: q?.change ?? 0,
        changePct: q?.changePct ?? 0,
      };
    });
  }
  const region =
    REGIONS.find((r) => r.id === regionId) ??
    REGIONS.find((r) => r.id === DEFAULT_REGION) ??
    REGIONS[0];
  const quotes = await getQuotes(region.stocks.map((s) => s.symbol));
  const bySymbol = new Map(quotes.map((q) => [q.symbol, q]));
  return region.stocks.map((s) => {
    const q = bySymbol.get(s.symbol);
    return {
      symbol: s.symbol,
      name: s.name,
      sector: SECTORS[s.symbol] ?? "Other",
      price: q?.price ?? 0,
      change: q?.change ?? 0,
      changePct: q?.changePct ?? 0,
    };
  });
}

/**
 * Finnhub's /calendar/earnings returns at most this many rows per request.
 * When a window holds more it does NOT error or flag it: it keeps the LATEST
 * dates and silently drops the EARLIEST. Measured 2026-09-27 on the October
 * month grid (2026-09-27 → 2026-10-31): exactly 1,500 rows, earliest date
 * 2026-10-12 — while the five Sun–Sat weeks fetched one at a time held
 * 94 + 56 + 145 + 588 + 784 = 1,667, so Oct 1 (18), Oct 2 (2), Oct 5–9 (56)
 * and 17 of Oct 12's 20 were simply gone, with nothing to say so.
 */
export const FINNHUB_EARNINGS_ROW_CAP = 1500;

/** Widest window getEarningsCalendar will fan out over, in Sun–Sat weeks. A
 * month grid spans at most 6 weeks and the Home tile's 11-day window at most
 * 3; /api/calendar passes from/to straight from the query string, so without
 * a ceiling one request for a multi-year range would burn hundreds of
 * Finnhub calls against the free tier's 60/min. Wider asks fail loud. */
const MAX_EARNINGS_WEEKS = 8;

const DAY_MS = 86_400_000;

/** Strict YYYY-MM-DD → UTC-midnight epoch ms (rejects "2026-02-31" etc.).
 * Calendar dates are handled as pure UTC dates so the week maths can't be
 * shifted by the server's timezone or a DST seam. */
function parseYmdUtc(ymd: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  const ms = m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN;
  if (!Number.isFinite(ms) || utcYmd(ms) !== ymd) {
    throw new Error("earnings calendar: from/to must be valid YYYY-MM-DD dates");
  }
  return ms;
}

function utcYmd(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** One Finnhub earnings request for [from, to] (inclusive). A response at the
 * row cap may be truncated, so it is discarded and the window re-fetched as
 * two halves, recursively; the halves are deterministic, so every caller that
 * needs the same busy week shares the same fetchJson cache entries. A single
 * day still at the cap cannot be split further — throw rather than serve a
 * silently partial day (the route 500s → clients show "unavailable"). */
async function fetchEarningsWindow(from: string, to: string): Promise<any[]> {
  const j = await fetchJson(
    `https://finnhub.io/api/v1/calendar/earnings?from=${from}&to=${to}&token=${FINNHUB_KEY}`,
    600000,
  );
  if (!Array.isArray(j.earningsCalendar)) throw new Error("earnings calendar unavailable");
  const rows: any[] = j.earningsCalendar;
  if (rows.length < FINNHUB_EARNINGS_ROW_CAP) return rows;

  const start = parseYmdUtc(from);
  const days = Math.round((parseYmdUtc(to) - start) / DAY_MS) + 1;
  if (days <= 1) {
    throw new Error(
      `earnings calendar truncated: ${from} alone hits Finnhub's ${FINNHUB_EARNINGS_ROW_CAP}-row cap`,
    );
  }
  const leftEnd = start + (Math.ceil(days / 2) - 1) * DAY_MS;
  const [left, right] = await Promise.all([
    fetchEarningsWindow(from, utcYmd(leftEnd)),
    fetchEarningsWindow(utcYmd(leftEnd + DAY_MS), to),
  ]);
  return [...left, ...right];
}

export async function getEarningsCalendar(
  from: string,
  to: string,
): Promise<EarningsEvent[]> {
  if (!hasFinnhub) return mockEarnings(from, to);
  // Live mode: fail loud, never fabricate. Falling back to mockEarnings here
  // would 200 the route and present seeded fake "AAPL reports tomorrow" rows
  // as real — the same never-fabricate contract quotes (lastGoodQuote) and
  // candles (empty, never mock) already follow. A 500 lets clients render
  // their honest "earnings feed unavailable" state instead.
  const startMs = parseYmdUtc(from);
  const endMs = parseYmdUtc(to);
  if (endMs < startMs) return []; // an empty window (Finnhub answers [] too)

  // Never ask Finnhub for more than one Sun–Sat week at a time (see
  // FINNHUB_EARNINGS_ROW_CAP — a single month-grid call lost the first ~2
  // weeks). Chunks are WHOLE weeks aligned to Sunday, not [from, to] sliced
  // at arbitrary offsets: the Calendar grid always asks for whole Sun–Sat
  // weeks and the Home tile for an arbitrary 11-day ET window, so fetching
  // the full enclosing weeks and clipping afterwards makes both hit the same
  // fetchJson cache entries instead of each paying for its own partial weeks.
  // A week usually fits in one call (October 2026 weeks: 56–784 rows), but
  // the week of 2026-11-01 already held 1,494 — six under the cap — so the
  // halving in fetchEarningsWindow is a live path, not a hypothetical one.
  const firstSunday = startMs - new Date(startMs).getUTCDay() * DAY_MS;
  const weeks: [string, string][] = [];
  for (let w = firstSunday; w <= endMs; w += 7 * DAY_MS) {
    weeks.push([utcYmd(w), utcYmd(w + 6 * DAY_MS)]);
  }
  if (weeks.length > MAX_EARNINGS_WEEKS) {
    throw new Error(
      `earnings calendar: window spans ${weeks.length} weeks (max ${MAX_EARNINGS_WEEKS})`,
    );
  }
  // Parallel: a 6-week grid is ≤ 6 calls (plus a split for any week at the
  // cap), each cached 10 min. Any failed week fails the whole request — a
  // month with a silently missing week is exactly the bug this replaces.
  const chunks = await Promise.all(weeks.map(([f, t]) => fetchEarningsWindow(f, t)));

  const seen = new Set<string>();
  const out: EarningsEvent[] = [];
  for (const rows of chunks) {
    for (const e of rows) {
      // Clip the enclosing weeks back to the requested window (validated
      // YYYY-MM-DD strings compare correctly as strings).
      if (typeof e?.date !== "string" || e.date < from || e.date > to) continue;
      // Finnhub repeats some rows within a window (e.g. NCZ on 2026-10-05,
      // once labelled FY2026 and once FY2027 — identical once mapped).
      const hour = e.hour ?? "";
      const key = `${e.date}|${e.symbol}|${hour}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        symbol: e.symbol,
        date: e.date,
        hour,
        epsEstimate: e.epsEstimate ?? null,
        epsActual: e.epsActual ?? null,
        revenueEstimate: e.revenueEstimate ?? null,
        revenueActual: e.revenueActual ?? null,
      });
    }
  }
  // Finnhub serves each window latest-date-first; keep that order across
  // chunks so consumers see what a single uncapped call would have returned
  // (stable sort — within-day order stays Finnhub's).
  return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

export async function getIpoCalendar(
  from: string,
  to: string,
): Promise<IpoEvent[]> {
  if (!hasFinnhub) return mockIpos(from, to);
  // Live mode: fail loud, never fabricate — the contract getEarningsCalendar
  // adopted in 6bb2114. This used to return mockIpos() on a non-array payload
  // or any fetch error, so a Finnhub 429/timeout rendered invented listings
  // ("Helios Robotics", "Northwind AI") as real IPOs for the whole 10-minute
  // client cache. Throwing lets /api/calendar 500 and the panel say so.
  const j = await fetchJson(
    `https://finnhub.io/api/v1/calendar/ipo?from=${from}&to=${to}&token=${FINNHUB_KEY}`,
    600000,
  );
  if (!Array.isArray(j.ipoCalendar)) throw new Error("IPO calendar unavailable");
  return j.ipoCalendar.map((e: any) => ({
    symbol: e.symbol ?? "",
    name: e.name ?? "",
    date: e.date,
    exchange: e.exchange ?? "",
    priceRange: e.price ?? "",
    shares: e.numberOfShares ?? null,
  }));
}

/** Yahoo cookie+crumb (required for the v7 quote endpoint that carries
 * market cap). Cached ~30 min. */
let crumbState: { cookie: string; crumb: string; exp: number } | null = null;
async function getYahooCrumb(): Promise<{ cookie: string; crumb: string } | null> {
  if (crumbState && crumbState.exp > Date.now()) return crumbState;
  try {
    const r = await fetch("https://fc.yahoo.com", { headers: { "User-Agent": UA } });
    const set = r.headers.getSetCookie?.() ?? [];
    const cookie = set.map((c) => c.split(";")[0]).join("; ");
    if (!cookie) return null;
    const cr = await fetch("https://query1.finance.yahoo.com/v1/test/getcrumb", {
      headers: { "User-Agent": UA, cookie },
    });
    const crumb = (await cr.text()).trim();
    if (!crumb || crumb.includes("<") || crumb.length > 40) return null;
    crumbState = { cookie, crumb, exp: Date.now() + 30 * 60_000 };
    return crumbState;
  } catch {
    return null;
  }
}

/**
 * Yahoo `quoteSummary` for one symbol (modules comma-joined). Reuses the shared
 * cookie+crumb — the same auth the market-cap and screener calls already use.
 * Returns the raw `result[0]` object (module keys inside) or null on ANY failure
 * (no crumb, non-200, empty result), so callers surface honest blanks instead of
 * fabricated values. Cached per symbol+modules; positioning signals move slowly.
 */
export async function getYahooQuoteSummary(
  symbol: string,
  modules: string[],
  ttlMs = 6 * 60 * 60_000,
): Promise<Record<string, any> | null> {
  const key = `qsummary:${symbol}:${modules.slice().sort().join(",")}`;
  const cached = getCache<Record<string, any>>(key);
  if (cached) return cached;
  const c = await getYahooCrumb();
  if (!c) return null;
  try {
    const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(
      symbol,
    )}?modules=${encodeURIComponent(modules.join(","))}&crumb=${encodeURIComponent(c.crumb)}`;
    const res = await fetch(url, { headers: { "User-Agent": UA, cookie: c.cookie } });
    if (!res.ok) return null;
    const j = await res.json();
    const result = j?.quoteSummary?.result?.[0];
    if (!result || typeof result !== "object") return null;
    setCache(key, result, ttlMs);
    return result as Record<string, any>;
  } catch {
    return null;
  }
}

/**
 * Batched day-quote for many symbols in ONE Yahoo v7 call (mirrors the market-cap
 * fetch's crumb+v7 pattern) — returns symbol → { price, changePct } from
 * regularMarketPrice / regularMarketChangePercent. Lets the positioning batch
 * collapse N sponsor quotes + the shared benchmark into a single request. Cached
 * (QUOTE_TTL) and keyless (Yahoo crumb, no Finnhub). Degrades to {} on failure.
 */
export async function getYahooQuotesV7(
  symbols: string[],
): Promise<Record<string, { price: number; changePct: number }>> {
  const uniq = [...new Set(symbols.map((s) => s.trim()).filter(Boolean))];
  if (!uniq.length) return {};
  const key = "v7q:" + uniq.slice().sort().join(",");
  const cached = getCache<Record<string, { price: number; changePct: number }>>(key);
  if (cached) return cached;
  const c = await getYahooCrumb();
  if (!c) return {};
  try {
    const url = `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${encodeURIComponent(uniq.join(","))}&crumb=${encodeURIComponent(c.crumb)}`;
    const res = await fetch(url, { headers: { "User-Agent": UA, cookie: c.cookie } });
    if (!res.ok) return {};
    const j = await res.json();
    const out: Record<string, { price: number; changePct: number }> = {};
    for (const q of j?.quoteResponse?.result ?? []) {
      const price = q.regularMarketPrice;
      const changePct = q.regularMarketChangePercent;
      if (typeof q.symbol === "string" && typeof price === "number" && typeof changePct === "number") {
        out[q.symbol] = { price, changePct };
      }
    }
    setCache(key, out, QUOTE_TTL);
    return out;
  } catch {
    return {};
  }
}

/** Market cap in USD for each symbol (native market cap from Yahoo v7,
 * converted via live FX). Cached briefly to match near-live heatmap refresh. */
export async function getMarketCapsUsd(
  symbols: string[],
): Promise<Record<string, number>> {
  const key = "mcap:" + symbols.slice().sort().join(",");
  const cached = getCache<Record<string, number>>(key);
  if (cached) return cached;

  const c = await getYahooCrumb();
  if (!c) return {};
  let native: { symbol: string; marketCap: number; currency: string }[] = [];
  try {
    const url = `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${encodeURIComponent(symbols.join(","))}&crumb=${encodeURIComponent(c.crumb)}`;
    const res = await fetch(url, { headers: { "User-Agent": UA, cookie: c.cookie } });
    if (!res.ok) return {};
    const j = await res.json();
    native = (j?.quoteResponse?.result ?? [])
      .filter((q: any) => q.marketCap)
      .map((q: any) => ({
        symbol: q.symbol,
        marketCap: q.marketCap,
        currency: q.currency || "USD",
      }));
  } catch {
    return {};
  }

  // Convert each currency to USD via Yahoo FX.
  const currencies = [...new Set(native.map((n) => n.currency))];
  const fx = new Map<string, number>([["USD", 1]]);
  await Promise.all(
    currencies
      .filter((cur) => cur !== "USD")
      .map(async (cur) => {
        const q = await getYahooQuote(`${cur}USD=X`);
        if (q.price > 0) fx.set(cur, q.price);
      }),
  );

  const out: Record<string, number> = {};
  for (const n of native) {
    const rate = fx.get(n.currency);
    if (rate) out[n.symbol] = n.marketCap * rate;
  }
  setCache(key, out, 20_000);
  return out;
}

/**
 * Yahoo screener — top equities for a region by market cap, in one request
 * (uses the same crumb as market caps; not geo-blocked). Returns English GICS
 * sectors directly, so it gives full-depth heatmaps for markets where we have
 * no dedicated source (e.g. Japan).
 */
const GICS_SECTORS = [
  "Technology", "Financial Services", "Healthcare", "Consumer Cyclical",
  "Consumer Defensive", "Communication Services", "Industrials", "Energy",
  "Basic Materials", "Utilities", "Real Estate",
];

/** One Yahoo screener page for a region, optionally filtered to a sector (the
 * screener omits the sector field, so we query per-sector and tag the rows). */
async function yahooScreenerPage(
  region: string,
  sector: string | null,
  size: number,
  crumb: { cookie: string; crumb: string },
  extra: any[] = [],
): Promise<HeatmapCell[]> {
  const operands: any[] = [{ operator: "EQ", operands: ["region", region] }, ...extra];
  if (sector) operands.push({ operator: "EQ", operands: ["sector", sector] });
  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v1/finance/screener?crumb=${encodeURIComponent(crumb.crumb)}&lang=en-US&region=US`,
      {
        method: "POST",
        headers: { "User-Agent": UA, cookie: crumb.cookie, "Content-Type": "application/json" },
        body: JSON.stringify({
          size,
          offset: 0,
          sortField: "intradaymarketcap",
          sortType: "DESC",
          quoteType: "EQUITY",
          query: { operator: "AND", operands },
          userId: "",
          userIdType: "guid",
        }),
        next: { revalidate: 0 },
      },
    );
    if (!res.ok) return [];
    const quotes: any[] = (await res.json())?.finance?.result?.[0]?.quotes ?? [];
    return quotes
      .filter((q) => q.regularMarketPrice > 0)
      .map((q) => ({
        symbol: q.symbol,
        name: q.shortName || q.longName || q.symbol,
        sector: sector || q.sector || SECTORS[q.symbol] || "Other",
        price: q.regularMarketPrice ?? 0,
        changePct: q.regularMarketChangePercent ?? 0,
        marketCap: q.marketCap ?? 0, // native currency; caller converts
      }));
  } catch {
    return [];
  }
}

/** Full-depth, sector-grouped heatmap for a region via the Yahoo screener:
 * query the top names per GICS sector and merge (top `limit` by cap). */
interface ScreenerOpts {
  suffix?: string;
  exchanges?: string[]; // e.g. ["NMS"] for Nasdaq
  capMin?: number; // USD market-cap floor (e.g. Russell small-caps)
  capMax?: number; // USD market-cap ceiling
}
async function getYahooScreener(
  region: string,
  limit = 100,
  opts: ScreenerOpts = {},
): Promise<HeatmapCell[]> {
  const { suffix, exchanges, capMin, capMax } = opts;
  const c = await getYahooCrumb();
  if (!c) return [];
  try {
    const extra: any[] = [];
    if (exchanges?.length) {
      extra.push(
        exchanges.length === 1
          ? { operator: "EQ", operands: ["exchange", exchanges[0]] }
          : { operator: "OR", operands: exchanges.map((e) => ({ operator: "EQ", operands: ["exchange", e] })) },
      );
    }
    if (capMin != null) extra.push({ operator: "GT", operands: ["intradaymarketcap", capMin] });
    if (capMax != null) extra.push({ operator: "LT", operands: ["intradaymarketcap", capMax] });

    // Over-fetch per sector; double it when post-filtering by suffix.
    const base = Math.ceil((limit * 1.6) / GICS_SECTORS.length);
    const perSector = Math.max(12, suffix ? base * 2 : base);
    const seen = new Set<string>();
    const all: HeatmapCell[] = [];
    const CONC = 4;
    for (let i = 0; i < GICS_SECTORS.length; i += CONC) {
      const batch = GICS_SECTORS.slice(i, i + CONC);
      const results = await Promise.all(
        batch.map((s) => yahooScreenerPage(region, s, perSector, c, extra)),
      );
      for (const cells of results) {
        for (const cell of cells) {
          if (suffix && !cell.symbol.endsWith(suffix)) continue;
          if (seen.has(cell.symbol)) continue;
          seen.add(cell.symbol);
          all.push(cell);
        }
      }
    }
    all.sort((a, b) => b.marketCap - a.marketCap);
    return all.slice(0, limit);
  } catch {
    return [];
  }
}

/**
 * Finviz-style equity heatmap: one batched Yahoo v7 request gives price,
 * % change, and market cap for an entire region's basket — so the map can be
 * comprehensive (dozens of names) without per-symbol rate limits. Caps are
 * FX-converted to USD so tile areas are comparable across markets.
 */
export async function getEquityHeatmap(regionId?: string): Promise<HeatmapCell[]> {
  // Korea: Naver Finance gives full-depth KOSPI/KOSDAQ (top ~100 by cap) that
  // Finnhub/Yahoo can't. Caps come back in KRW → convert to USD for the
  // Market-Cap column / cross-region comparability.
  if (regionId === "kospi" || regionId === "kosdaq") {
    const krCached = getCache<HeatmapCell[]>("heatmap:" + regionId);
    if (krCached) return krCached;
    const cells = await getNaverHeatmap(regionId === "kospi" ? "KOSPI" : "KOSDAQ");
    if (cells.length) {
      const fx = await getYahooQuote("KRWUSD=X");
      const rate = fx.price > 0 ? fx.price : 0;
      const out = rate ? cells.map((c) => ({ ...c, marketCap: c.marketCap * rate })) : cells;
      setCache("heatmap:" + regionId, out, 60_000);
      return out;
    }
    // else fall through to the curated Yahoo basket below
  }

  // Full-depth heatmaps via the Yahoo screener (region by market cap, queried
  // per GICS sector). Reliable everywhere; curated basket is the fallback.
  //  - Shanghai: region "cn" filtered to ".SS"
  //  - US: region "us" — S&P ≈ top large caps; Nasdaq = NMS-listed;
  //    Russell ≈ US small/mid-caps ($300M–$10B). fx omitted (already USD).
  const SCREENER: Record<string, { region: string; fx?: string; opts?: ScreenerOpts }> = {
    hkex: { region: "hk", fx: "HKDUSD=X" },
    shanghai: { region: "cn", fx: "CNYUSD=X", opts: { suffix: ".SS" } },
    japan: { region: "jp", fx: "JPYUSD=X" },
    sp: { region: "us" },
    nasdaq: { region: "us", opts: { exchanges: ["NMS"] } },
    russell: { region: "us", opts: { capMin: 3e8, capMax: 1e10 } },
  };
  if (regionId && SCREENER[regionId]) {
    const { region: scrRegion, fx: fxSym, opts } = SCREENER[regionId];
    const cached = getCache<HeatmapCell[]>("heatmap:" + regionId);
    if (cached) return cached;
    const cells = await getYahooScreener(scrRegion, 100, opts);
    if (cells.length) {
      let out = cells;
      if (fxSym) {
        const fx = await getYahooQuote(fxSym);
        const rate = fx.price > 0 ? fx.price : 0;
        if (rate) out = cells.map((c) => ({ ...c, marketCap: c.marketCap * rate }));
      }
      setCache("heatmap:" + regionId, out, 60_000);
      return out;
    }
    // else fall through to the curated Yahoo basket below
  }

  const region =
    REGIONS.find((r) => r.id === regionId && r.id !== "crypto") ??
    REGIONS.find((r) => r.id === DEFAULT_REGION) ??
    REGIONS[0];
  const stocks = region.stocks;
  const cacheKey = "heatmap:" + region.id;
  const cached = getCache<HeatmapCell[]>(cacheKey);
  if (cached) return cached;

  const nameOf = new Map(stocks.map((s) => [s.symbol, s.name]));
  const sectorOf = (sym: string) =>
    SECTORS[sym] ?? stocks.find((s) => s.symbol === sym)?.sector ?? "Other";

  const fallback = async (): Promise<HeatmapCell[]> => {
    const movers = await getMovers(region.id);
    return movers.map((m) => ({
      symbol: m.symbol,
      name: m.name,
      sector: sectorOf(m.symbol),
      price: m.price,
      changePct: m.changePct,
      marketCap: 0,
    }));
  };

  const c = await getYahooCrumb();
  if (!c) return fallback();

  const syms = stocks.map((s) => s.symbol);
  const raw: { symbol: string; price: number; changePct: number; cap: number; currency: string }[] = [];
  const CHUNK = 50;
  for (let i = 0; i < syms.length; i += CHUNK) {
    const chunk = syms.slice(i, i + CHUNK);
    try {
      const url = `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${encodeURIComponent(chunk.join(","))}&crumb=${encodeURIComponent(c.crumb)}`;
      const res = await fetch(url, { headers: { "User-Agent": UA, cookie: c.cookie } });
      if (!res.ok) continue;
      const j = await res.json();
      for (const q of j?.quoteResponse?.result ?? []) {
        raw.push({
          symbol: q.symbol,
          price: q.regularMarketPrice ?? 0,
          changePct: q.regularMarketChangePercent ?? 0,
          cap: q.marketCap ?? 0,
          currency: q.currency || "USD",
        });
      }
    } catch {
      /* skip chunk */
    }
  }
  if (!raw.length) return fallback();

  // Convert caps to USD via live FX so areas compare across markets.
  const currencies = [...new Set(raw.map((r) => r.currency))];
  const fx = new Map<string, number>([["USD", 1]]);
  await Promise.all(
    currencies
      .filter((cur) => cur !== "USD")
      .map(async (cur) => {
        const q = await getYahooQuote(`${cur}USD=X`);
        if (q.price > 0) fx.set(cur, q.price);
      }),
  );

  const cells: HeatmapCell[] = raw
    .filter((r) => r.price > 0)
    .map((r) => ({
      symbol: r.symbol,
      name: nameOf.get(r.symbol) ?? r.symbol,
      sector: sectorOf(r.symbol),
      price: r.price,
      changePct: r.changePct,
      marketCap: r.cap * (fx.get(r.currency) ?? 1),
    }));
  setCache(cacheKey, cells, 30_000);
  return cells;
}

export type AssetClass = "equity" | "crypto" | "commodity";

// FX (xxx=X) pairs Finnhub search doesn't surface well — kept under "equity"
// (tradfi) since FX lives in the equity heatmap subcategories.
const FX_EXTRAS: SearchResult[] = [
  ["EURUSD", "EUR / USD"], ["USDJPY", "USD / JPY"], ["GBPUSD", "GBP / USD"],
  ["USDKRW", "USD / KRW"], ["USDHKD", "USD / HKD"], ["USDCNY", "USD / CNY"],
  ["AUDUSD", "AUD / USD"], ["USDCAD", "USD / CAD"], ["USDTWD", "USD / TWD"],
  ["USDSGD", "USD / SGD"], ["USDCHF", "USD / CHF"],
].map(([t, name]) => ({ symbol: `${t}=X`, description: name, type: "FX" }));

function matchFx(q: string): SearchResult[] {
  const ql = q.toLowerCase();
  return FX_EXTRAS.filter(
    (e) =>
      e.symbol.toLowerCase().includes(ql) ||
      e.description.toLowerCase().includes(ql),
  ).slice(0, 4);
}

/** Crypto search against Hyperliquid's live universe — native crypto coins plus
 * tradfi perps (stocks/indices/commodities/FX on the "xyz" dex). */
/** Commodity search over the curated futures universe (name/symbol/category). */
function searchCommodity(q: string): SearchResult[] {
  const ql = q.trim().toLowerCase();
  if (!ql) return COMMODITIES.map((c) => ({ symbol: c.symbol, description: `${c.name} · ${c.category}`, type: "Commodity" }));
  const base = ql.replace(/=f$/i, "");
  const scored = COMMODITIES
    .map((c) => {
      const name = c.name.toLowerCase();
      const sym = c.symbol.toLowerCase();
      const root = sym.replace(/=f$/i, "");
      let score = -1;
      if (name === ql || root === base) score = 0;
      else if (name.startsWith(ql) || root.startsWith(base)) score = 1;
      else if (name.includes(ql) || sym.includes(ql) || c.category.toLowerCase().includes(ql)) score = 2;
      return { c, score };
    })
    .filter((x) => x.score >= 0)
    .sort((a, b) => a.score - b.score);
  return scored.map(({ c }) => ({ symbol: c.symbol, description: `${c.name} · ${c.category}`, type: "Commodity" }));
}

async function searchCrypto(q: string): Promise<SearchResult[]> {
  const ql = q.toLowerCase();
  const qBase = ql.replace(/[-/](usd|usdc|xyz)$/i, "");
  const ticker = (sym: string) => sym.replace(/-USD$|-XYZ$/i, "").toLowerCase();
  const rank = (a: { symbol: string; volumeUsd: number }, b: { symbol: string; volumeUsd: number }) => {
    const score = (s: string) => (ticker(s) === qBase || s.toLowerCase() === ql ? 0 : ticker(s).startsWith(qBase) ? 1 : 2);
    const d = score(a.symbol) - score(b.symbol);
    return d !== 0 ? d : b.volumeUsd - a.volumeUsd;
  };
  const match = (m: { coin: string; name: string; symbol: string }) =>
    m.symbol.toLowerCase().includes(ql) ||
    m.coin.toLowerCase().includes(qBase) ||
    m.name.toLowerCase().includes(qBase) ||
    ticker(m.symbol).includes(qBase);
  try {
    const [crypto, tradfi] = await Promise.all([
      getHyperliquidMarket(),
      getHyperliquidMarket("xyz"),
    ]);
    const cryptoR = crypto
      .filter(match)
      .sort(rank)
      .slice(0, 12)
      .map((m) => ({ symbol: m.symbol, description: `${m.name} / USDC`, type: "Crypto" }));
    const tradfiR = tradfi
      .filter(match)
      .sort(rank)
      .slice(0, 8)
      .map((m) => ({ symbol: m.symbol, description: `${m.name} · HL TradFi perp`, type: "TradFi" }));
    return [...cryptoR, ...tradfiR].slice(0, 16);
  } catch {
    return [];
  }
}

async function searchYahooSymbols(q: string, seen: Set<string>): Promise<SearchResult[]> {
  try {
    const j = await fetchJson(
      `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}`,
      300000,
    );
    return mapYahooSearchQuotes(Array.isArray(j?.quotes) ? j.quotes : [], seen);
  } catch {
    return [];
  }
}

export async function searchSymbols(
  q: string,
  assetClass?: AssetClass,
): Promise<SearchResult[]> {
  if (assetClass === "crypto") return searchCrypto(q);
  if (assetClass === "commodity") return searchCommodity(q);

  // Equity (default): Yahoo Finance search is the broad coverage backbone for
  // HKEX/Shanghai and other non-US company-name lookups; Finnhub is merged when
  // configured. This avoids inventing demo company matches for names like
  // "Sihuan Pharma" while preserving ticker-like demo fallback for local dev.
  const fx = matchFx(q);
  const seen = new Set<string>(fx.map((e) => e.symbol.toUpperCase()));
  const yahoo = await searchYahooSymbols(q, seen);

  if (!hasFinnhub) {
    const upper = q.toUpperCase();
    return [
      ...fx,
      ...yahoo,
      ...(yahoo.length === 0 && isTickerLikeQuery(q)
        ? [{ symbol: upper, description: `${upper} (demo)`, type: "Common Stock" }]
        : []),
    ].slice(0, 14);
  }

  try {
    const j = await fetchJson(
      `https://finnhub.io/api/v1/search?q=${encodeURIComponent(q)}&token=${FINNHUB_KEY}`,
      300000,
    );
    const stocks = Array.isArray(j.result)
      ? j.result
          .filter((r: any) => {
            // Finnhub can return the same ticker twice — dedupe by symbol.
            const symbol = String(r.symbol ?? "");
            const key = symbol.toUpperCase();
            if (!isSearchableSymbol(symbol) || seen.has(key)) return false;
            seen.add(key);
            return true;
          })
          .map((r: any) => ({
            symbol: r.symbol,
            description: r.description ?? "",
            type: r.type ?? "",
          }))
      : [];
    return [...fx, ...yahoo, ...stocks].slice(0, 14);
  } catch {
    return [...fx, ...yahoo].slice(0, 14);
  }
}
