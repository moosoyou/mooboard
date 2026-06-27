import type { Candle, EarningsEvent, IpoEvent, NewsItem, Quote } from "./types";

/** Deterministic pseudo-random generator seeded by a string. */
function seeded(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

/** Base price anchors so well-known tickers look plausible. */
const BASE: Record<string, number> = {
  AAPL: 212, MSFT: 438, NVDA: 128, GOOGL: 178, AMZN: 186, META: 505,
  TSLA: 248, SPY: 545, QQQ: 472, DIA: 402, IWM: 215, BTC: 64000,
  "BINANCE:BTCUSDT": 64000, JPM: 205, BRK: 412, V: 268, XOM: 112,
};

function basePrice(symbol: string): number {
  if (BASE[symbol]) return BASE[symbol];
  const rng = seeded(symbol);
  return 20 + rng() * 480;
}

export function mockCandles(symbol: string, count: number): Candle[] {
  const rng = seeded(symbol + ":candles");
  const out: Candle[] = [];
  let price = basePrice(symbol) * 0.85;
  const now = Math.floor(Date.now() / 1000);
  const day = 86400;
  for (let i = count; i > 0; i--) {
    const time = now - i * day;
    const drift = (rng() - 0.48) * price * 0.025;
    const open = price;
    const close = Math.max(1, open + drift);
    const high = Math.max(open, close) * (1 + rng() * 0.012);
    const low = Math.min(open, close) * (1 - rng() * 0.012);
    const volume = Math.floor((0.5 + rng()) * 4_000_000);
    out.push({ time, open, high, low, close, volume });
    price = close;
  }
  return out;
}

export function mockQuote(symbol: string): Quote {
  const candles = mockCandles(symbol, 2);
  const last = candles[candles.length - 1];
  const prevClose = last.open;
  const price = last.close;
  const change = price - prevClose;
  return {
    symbol,
    price,
    change,
    changePct: (change / prevClose) * 100,
    high: last.high,
    low: last.low,
    open: last.open,
    prevClose,
    t: Math.floor(Date.now() / 1000),
    venue: "Demo",
  };
}

const HEADLINES = [
  ["Fed holds rates steady, signals data-dependent path ahead", "Federal Reserve"],
  ["Tech megacaps lead rally as AI optimism returns to markets", "MarketWatch"],
  ["Treasury yields slip as investors weigh inflation outlook", "Reuters"],
  ["Oil edges higher on supply concerns amid geopolitical tension", "Bloomberg"],
  ["Chipmakers surge on upbeat demand forecast for data centers", "CNBC"],
  ["Earnings season kicks off with banks beating expectations", "WSJ"],
  ["Dollar steadies ahead of key jobs report this week", "FT"],
  ["Consumer sentiment ticks up as gas prices ease", "AP"],
  ["Gold hovers near record as safe-haven demand persists", "Reuters"],
  ["Small caps outperform as rate-cut bets gain momentum", "Barron's"],
];

function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const start = new Date(from + "T00:00:00Z");
  const end = new Date(to + "T00:00:00Z");
  for (let d = start; d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

const EARN_SYMS = [
  "AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "META", "TSLA", "JPM", "V", "WMT",
  "HD", "COST", "PEP", "KO", "DIS", "NFLX", "CRM", "ADBE", "AMD", "XOM",
];

export function mockEarnings(from: string, to: string): EarningsEvent[] {
  const days = datesBetween(from, to).filter((d) => {
    const wd = new Date(d + "T00:00:00Z").getUTCDay();
    return wd !== 0 && wd !== 6;
  });
  const out: EarningsEvent[] = [];
  days.forEach((date, di) => {
    const rng = seeded("earn" + date);
    const n = 1 + Math.floor(rng() * 3);
    for (let i = 0; i < n; i++) {
      const sym = EARN_SYMS[(di * 3 + i) % EARN_SYMS.length];
      const eps = +(0.5 + rng() * 3).toFixed(2);
      out.push({
        symbol: sym,
        date,
        hour: rng() > 0.5 ? "amc" : "bmo",
        epsEstimate: eps,
        epsActual: null,
        revenueEstimate: Math.round((10 + rng() * 90) * 1e9),
        revenueActual: null,
      });
    }
  });
  return out;
}

export function mockIpos(from: string, to: string): IpoEvent[] {
  const days = datesBetween(from, to);
  const names = ["Helios Robotics", "Northwind AI", "Cobalt Bio", "Vertex Cloud", "Aster Energy"];
  const out: IpoEvent[] = [];
  days.forEach((date, di) => {
    const rng = seeded("ipo" + date);
    if (rng() > 0.7) {
      const nm = names[di % names.length];
      out.push({
        symbol: nm.split(" ")[0].slice(0, 4).toUpperCase(),
        name: nm,
        date,
        exchange: rng() > 0.5 ? "NASDAQ" : "NYSE",
        priceRange: `${(12 + rng() * 8).toFixed(0)}-${(20 + rng() * 8).toFixed(0)}`,
        shares: Math.round((5 + rng() * 20) * 1e6),
      });
    }
  });
  return out;
}

export function mockNews(symbol?: string): NewsItem[] {
  const rng = seeded((symbol ?? "general") + ":news");
  const now = Math.floor(Date.now() / 1000);
  return HEADLINES.map((h, i) => ({
    id: `mock-${symbol ?? "gen"}-${i}`,
    headline: symbol ? `${symbol}: ${h[0]}` : h[0],
    summary:
      "Markets digested a fresh batch of economic data as traders recalibrated expectations. Analysts remain divided on the near-term direction.",
    source: h[1],
    url: "#",
    datetime: now - Math.floor(rng() * 36000) - i * 1800,
    related: symbol,
  })).sort((a, b) => b.datetime - a.datetime);
}
