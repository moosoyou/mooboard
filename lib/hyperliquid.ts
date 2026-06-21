import "server-only";
import type { Candle, Quote, Resolution } from "./types";

/**
 * Hyperliquid data source for crypto. Hyperliquid is a high-volume on-chain
 * perpetuals exchange with a free, keyless public API — deeper and fresher for
 * majors than Yahoo's crypto feed, and it carries perp-native extras (funding,
 * open interest) Yahoo doesn't. We use it for crypto quotes + candles and fall
 * back to Yahoo when a coin isn't listed here.
 *
 * Docs: https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api
 */
const HL_API = "https://api.hyperliquid.xyz/info";

const cache = new Map<string, { exp: number; data: unknown }>();
async function hlPost<T>(body: unknown, key: string, ttlMs: number): Promise<T> {
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) return hit.data as T;
  const res = await fetch(HL_API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    next: { revalidate: 0 },
  });
  if (!res.ok) throw new Error(`Hyperliquid ${res.status}`);
  const json = (await res.json()) as T;
  cache.set(key, { exp: Date.now() + ttlMs, data: json });
  return json;
}

/**
 * Hyperliquid serves two kinds of perps: native crypto (the default dex) and
 * "tradfi" perps (stocks, indices, commodities, FX) on the builder dex "xyz".
 * App symbols encode the venue: "BTC-USD" → crypto coin BTC; "AAPL-XYZ" →
 * tradfi coin "xyz:AAPL" on dex "xyz".
 */
const TRADFI_DEX = "xyz";

export function isHlTradfi(symbol: string): boolean {
  return /-XYZ$/i.test(symbol);
}

/** App symbol → Hyperliquid coin string + dex. */
export function hlAsset(symbol: string): { coin: string; dex?: string } {
  const up = symbol.toUpperCase();
  if (isHlTradfi(up)) return { coin: `${TRADFI_DEX}:${up.replace(/-XYZ$/, "")}`, dex: TRADFI_DEX };
  return { coin: up.replace(/-USD$/, "") };
}

const NAMES: Record<string, string> = {
  BTC: "Bitcoin", ETH: "Ethereum", SOL: "Solana", BNB: "BNB", XRP: "XRP",
  ADA: "Cardano", DOGE: "Dogecoin", AVAX: "Avalanche", LINK: "Chainlink",
  TRX: "TRON", DOT: "Polkadot", MATIC: "Polygon", LTC: "Litecoin",
  BCH: "Bitcoin Cash", SHIB: "Shiba Inu", UNI: "Uniswap", ATOM: "Cosmos",
  XLM: "Stellar", ETC: "Ethereum Classic", NEAR: "NEAR Protocol",
  APT: "Aptos", ARB: "Arbitrum", OP: "Optimism", HYPE: "Hyperliquid",
  SUI: "Sui", INJ: "Injective", AAVE: "Aave", CRV: "Curve", LDO: "Lido",
  TIA: "Celestia", SEI: "Sei", WLD: "Worldcoin", PEPE: "Pepe", WIF: "dogwifhat",
  BONK: "Bonk", JUP: "Jupiter", PYTH: "Pyth", JTO: "Jito", RNDR: "Render",
  FTM: "Fantom", GMX: "GMX", SNX: "Synthetix", COMP: "Compound", MKR: "Maker",
  APE: "ApeCoin", DYDX: "dYdX", STX: "Stacks", CFX: "Conflux", FIL: "Filecoin",
  TON: "Toncoin", KAS: "Kaspa", TAO: "Bittensor", ENA: "Ethena", ONDO: "Ondo",
};

/** Friendly names for the non-obvious tradfi perps (tickers fall back to
 * themselves). */
const TRADFI_NAMES: Record<string, string> = {
  SP500: "S&P 500", XYZ100: "XYZ 100", JP225: "Nikkei 225", KR200: "KOSPI 200",
  NIFTY: "Nifty 50", IBOV: "Bovespa", DXY: "Dollar Index", VIX: "VIX",
  GOLD: "Gold", SILVER: "Silver", PLATINUM: "Platinum", PALLADIUM: "Palladium",
  COPPER: "Copper", ALUMINIUM: "Aluminium", CL: "WTI Crude", BRENTOIL: "Brent Crude",
  NATGAS: "Natural Gas", URANIUM: "Uranium", CORN: "Corn", WHEAT: "Wheat",
  TTF: "Dutch TTF Gas", EUR: "EUR / USD", JPY: "USD / JPY", GBP: "GBP / USD",
  KRW: "USD / KRW", MSTR: "MicroStrategy", COIN: "Coinbase", CRCL: "Circle",
  CRWV: "CoreWeave", HOOD: "Robinhood", PLTR: "Palantir", NBIS: "Nebius",
  SOFTBANK: "SoftBank", HYUNDAI: "Hyundai", SMSN: "Samsung", SKHX: "SK hynix",
  KIOXIA: "Kioxia", TSM: "TSMC", BABA: "Alibaba", ZHIPU: "Zhipu AI",
};

/** Hyperliquid quotes "k"-prefixed coins in thousands (e.g. kPEPE). Strip for
 * display/name lookup. */
function displayCoin(coin: string): string {
  return coin.startsWith("k") && coin.length > 1 ? coin.slice(1) : coin;
}

/** Resolve a display name for any HL coin (crypto or "xyz:TICKER" tradfi). */
function coinName(coin: string): string {
  if (coin.includes(":")) {
    const t = coin.split(":").pop()!.toUpperCase();
    return TRADFI_NAMES[t] ?? t;
  }
  const d = displayCoin(coin);
  return NAMES[d.toUpperCase()] ?? d;
}

/** HL coin string → app symbol ("BTC" → "BTC-USD", "xyz:AAPL" → "AAPL-XYZ"). */
function appSymbol(coin: string): string {
  if (coin.includes(":")) return `${coin.split(":").pop()!.toUpperCase()}-XYZ`;
  return `${coin.toUpperCase()}-USD`;
}

type AssetCtx = {
  funding: string;
  openInterest: string;
  prevDayPx: string;
  dayNtlVlm: string;
  markPx: string;
  midPx: string;
  oraclePx: string;
};
type Meta = { universe: { name: string }[] };

/** coin -> ctx, cached briefly (one request covers every coin on the dex).
 * Keyed by the exact universe name. `dex` selects the builder dex (tradfi). */
async function perpCtxs(dex?: string): Promise<Map<string, AssetCtx>> {
  const body = dex ? { type: "metaAndAssetCtxs", dex } : { type: "metaAndAssetCtxs" };
  const [meta, ctxs] = await hlPost<[Meta, AssetCtx[]]>(
    body,
    `hl:ctxs:${dex ?? "main"}`,
    10_000,
  );
  const map = new Map<string, AssetCtx>();
  meta.universe.forEach((u, i) => {
    if (ctxs[i]) map.set(u.name, ctxs[i]);
  });
  return map;
}

/** Resolve a ctx case-insensitively (app symbols are uppercased, but a few
 * Hyperliquid coins are mixed-case, e.g. "kPEPE"). */
function ctxFor(map: Map<string, AssetCtx>, coin: string): AssetCtx | undefined {
  const direct = map.get(coin);
  if (direct) return direct;
  const up = coin.toUpperCase();
  for (const [k, v] of map) if (k.toUpperCase() === up) return v;
  return undefined;
}

export interface HlMarketRow {
  symbol: string;
  coin: string;
  name: string;
  price: number;
  prevClose: number;
  change: number;
  changePct: number;
  volumeUsd: number;
  openInterestUsd: number;
}

/** Snapshot of every Hyperliquid perp on a dex (one request) for the heatmap.
 * No `dex` → native crypto; "xyz" → tradfi (stocks/indices/commodities/FX). */
export async function getHyperliquidMarket(dex?: string): Promise<HlMarketRow[]> {
  let ctxs: Map<string, AssetCtx>;
  try {
    ctxs = await perpCtxs(dex);
  } catch {
    return [];
  }
  const out: HlMarketRow[] = [];
  for (const [coin, ctx] of ctxs) {
    const price = Number(ctx.markPx);
    const prevClose = Number(ctx.prevDayPx);
    const volumeUsd = Number(ctx.dayNtlVlm);
    // Skip untraded/illiquid markets (e.g. weekend-dormant tradfi perps).
    if (!price || !prevClose || !(volumeUsd > 0)) continue;
    const change = price - prevClose;
    out.push({
      symbol: appSymbol(coin),
      coin,
      name: coinName(coin),
      price,
      prevClose,
      change,
      changePct: (change / prevClose) * 100,
      volumeUsd,
      openInterestUsd: Number(ctx.openInterest) * price,
    });
  }
  return out;
}

let coinSet: { exp: number; set: Set<string> } | null = null;
/** The set of coins Hyperliquid lists (so the router knows when to fall back
 * to Yahoo). Cached ~1h. */
export async function hlCoins(): Promise<Set<string>> {
  if (coinSet && coinSet.exp > Date.now()) return coinSet.set;
  try {
    const ctxs = await perpCtxs();
    coinSet = { exp: Date.now() + 3_600_000, set: new Set(ctxs.keys()) };
    return coinSet.set;
  } catch {
    return coinSet?.set ?? new Set();
  }
}

// 6h has no native Hyperliquid interval — the provider aggregates it from 1h.
const HL_INTERVAL: Partial<Record<Resolution, string>> = {
  "1month": "1M",
  "1week": "1w",
  "1day": "1d",
  "12h": "12h",
  "4h": "4h",
  "1h": "1h",
  "15min": "15m",
  "5min": "5m",
  "1min": "1m",
};
const HL_LOOKBACK_MS: Partial<Record<Resolution, number>> = {
  "1month": 5 * 365 * 86_400_000,
  "1week": 3 * 365 * 86_400_000,
  "1day": 365 * 86_400_000,
  "12h": 3 * 365 * 86_400_000,
  "4h": 365 * 86_400_000,
  "1h": 30 * 86_400_000,
  "15min": 5 * 86_400_000,
  "5min": 3 * 86_400_000,
  "1min": 2 * 86_400_000,
};

export async function getHyperliquidCandles(
  symbol: string,
  resolution: Resolution,
): Promise<Candle[]> {
  const { coin } = hlAsset(symbol);
  const interval = HL_INTERVAL[resolution] ?? "1d";
  const end = Date.now();
  const start = end - (HL_LOOKBACK_MS[resolution] ?? 365 * 86_400_000);
  try {
    const rows = await hlPost<
      { t: number; o: string; h: string; l: string; c: string; v: string }[]
    >(
      { type: "candleSnapshot", req: { coin, interval, startTime: start, endTime: end } },
      `hl:candles:${coin}:${interval}`,
      30_000,
    );
    if (!Array.isArray(rows) || !rows.length) return [];
    return rows.map((r) => ({
      time: Math.floor(r.t / 1000),
      open: Number(r.o),
      high: Number(r.h),
      low: Number(r.l),
      close: Number(r.c),
      volume: Number(r.v),
    }));
  } catch {
    return [];
  }
}

/** Quote a crypto symbol via Hyperliquid. Returns null when the coin isn't
 * listed (caller then falls back to Yahoo). */
export async function getHyperliquidQuote(symbol: string): Promise<Quote | null> {
  const { coin, dex } = hlAsset(symbol);
  let ctx: AssetCtx | undefined;
  try {
    ctx = ctxFor(await perpCtxs(dex), coin);
  } catch {
    return null;
  }
  if (!ctx) return null;
  const price = Number(ctx.markPx);
  const prevClose = Number(ctx.prevDayPx);
  if (!price || !prevClose) return null;
  const change = price - prevClose;

  // Day high/low/open come from today's candle (shares the chart's cache).
  let high = 0,
    low = 0,
    open = prevClose;
  try {
    const day = await getHyperliquidCandles(symbol, "1day");
    const last = day[day.length - 1];
    if (last) {
      high = last.high;
      low = last.low;
      open = last.open;
    }
  } catch {
    /* extras only */
  }

  return {
    symbol,
    price,
    change,
    changePct: prevClose ? (change / prevClose) * 100 : 0,
    high,
    low,
    open,
    prevClose,
    t: Math.floor(Date.now() / 1000),
    currency: "USD",
    name: coinName(coin),
    venue: "Hyperliquid",
    funding: Number(ctx.funding),
    openInterestUsd: Number(ctx.openInterest) * price,
    volumeUsd: Number(ctx.dayNtlVlm),
  };
}
