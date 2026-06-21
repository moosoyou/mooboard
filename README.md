# Mooboard

> Financial dashboard for all normies — including myself.

A real-time, Bloomberg-style investment terminal in the browser: live quotes,
fully-indicatored charts, a categorized news feed, a multi-currency portfolio,
market movers, and an earnings calendar — in a dense, dark, keyboard-friendly UI.

Covers **US, international (HK / China / Korea / Japan / …), crypto, and FX** —
all on free data tiers.

## Stack

- **Next.js 16** (App Router) + **React 19** + **TypeScript**
- **Tailwind CSS v4** — custom terminal theme in `app/globals.css`
- **TanStack Query** — polling, caching, background refresh
- **lightweight-charts** (TradingView's open-source library) — our own chart
  engine with custom indicators
- **react-resizable-panels** — drag-resizable layout

## Features

Four views via the top nav (**Markets · Portfolio · Movers · Calendar**).
Selecting a ticker anywhere jumps to its chart. Timezone is **KST**.

### Markets
- **Resizable 3-pane layout** (watchlist · chart · news) — drag the dividers;
  sizes persist.
- **Multiple named watchlists** — create / rename (inline) / delete / switch;
  each list has its own symbols. Drag-to-reorder, sortable columns,
  price-flash, **USD market-cap column**, one-click **preset groups**
  (China Biopharma, US Megacap, Crypto, FX). Persisted to `localStorage`.
- **Chart** — candlesticks on our own engine (so it works for every market),
  with an **Indicators menu**: EMA ribbon (5/10/20/50/100/150/200),
  Stochastic RSI, RSI, MACD, Bollinger Bands, volume. Timeframes 5m → **monthly**.
  Indicator + timeframe choices persist.
- **Categorized news** — market headlines auto-sorted into **Macro / Regional /
  Company** (plus All and per-symbol), each tagged.

### Portfolio
- Add holdings (symbol, shares, avg cost) via search — **US or international**.
- **Multi-currency**: each holding shows its native currency; totals (market
  value, total & day P&L) convert to a selectable **base currency**
  (USD/KRW/HKD/JPY) via live FX. Allocation bar. Persisted.

### Movers
- **Region tabs**: S&P 500, Nasdaq 100, Russell 2000, HKEX, Shanghai, KOSPI,
  KOSDAQ, Japan, **Crypto**, **FX** (curated baskets in `lib/regions.ts`).
- **Top Movers** (gainers/losers) or **Market Cap** mode (ranked by USD market
  cap with the cap shown — great for crypto).

### Calendar
- **Month grid** of upcoming **earnings & IPOs** (Finnhub) with prev/next-month
  navigation and per-day ticker chips.

### Other
- **Streaming quotes** — an SSE route proxies Finnhub's trade WebSocket (US
  stocks) so prices tick live; falls back to polling (header shows Live/Polling).
- **Market clock** — KST with a KRX session indicator (PRE / OPEN / AFTER /
  CLOSED).

## Data sources

Quotes, news, search, and market cap are fetched **server-side** (`app/api/*`)
so keys never reach the browser.

| Source                                 | Powers                                              | Free tier      |
| -------------------------------------- | --------------------------------------------------- | -------------- |
| [Finnhub](https://finnhub.io/register) | US quotes, news, symbol search, earnings/IPO        | 60 req/min     |
| [Hyperliquid](https://hyperliquid.xyz) | crypto quotes & candles + funding / open interest   | free, no key   |
| Yahoo Finance                          | non-US charts (candles), international/FX quotes, market cap, unlisted-coin fallback | free, no key |
| [Twelve Data](https://twelvedata.com)  | _unused fallback_                                   | 800 req/day    |

- **Routing:** crypto (`BTC-USD`) → Hyperliquid (Yahoo backstops coins it
  doesn't list); plain US tickers → Finnhub; exchange suffixes (`2269.HK`) and
  FX (`EURUSD=X`) → Yahoo. Charts use Hyperliquid candles for crypto, Yahoo
  candles for everything else.
- A single free **Finnhub** key takes US quotes/news live; international, crypto,
  FX, and **all charts** work with no key at all (Yahoo). Without a Finnhub key,
  US quotes/news fall back to simulated data with a "DEMO DATA" banner.
- Non-US/crypto data is ~15-min delayed and polled (the live WebSocket is
  US-only).

## Getting started

```bash
npm install
cp .env.local.example .env.local   # add FINNHUB_API_KEY (optional)
npm run dev                        # http://localhost:3000
```

## Deploy (Vercel)

Host free on [Vercel](https://vercel.com). **Never commit API keys** — set them
as Vercel environment variables (`.env.local` is gitignored).

1. vercel.com → **Add New… → Project** → import `moosoyou/mooboard`.
2. **Environment Variables** → add `FINNHUB_API_KEY` (and optionally
   `TWELVEDATA_API_KEY`).
3. **Deploy** → public `https://<name>.vercel.app`; every push to `main`
   auto-redeploys.

Notes: the Finnhub free tier (60 req/min) is shared across all visitors; and
live WebSocket streaming doesn't run on serverless (auto-falls back to polling) —
use a persistent host (Railway/Render/Fly) for true streaming.

## Project layout

```
app/
  api/{quote,candles,news,search,status,movers,calendar,marketcap,stream}/route.ts
  page.tsx                       views, nav, resizable layout, live stream
  providers.tsx                  TanStack Query provider
components/   TickerTape, Watchlist, WatchlistSelector, PresetMenu, PriceChart,
              LightweightChart, NewsFeed, SymbolSearch, Clock, StatusBanner,
              PortfolioPanel, MoversPanel, CalendarPanel
lib/
  providers.ts        server-side data (Finnhub + Yahoo, crumb flow, FX, mock)
  hyperliquid.ts      crypto quotes/candles + funding & open interest
  hooks.ts            client query hooks
  useWatchlists.ts    named watchlists (localStorage)
  usePortfolio.ts     holdings (localStorage)
  useChartPrefs.ts    persisted indicator/timeframe prefs
  useTradeStream.ts   SSE consumer for live ticks
  regions.ts          Movers baskets per market
  presets.ts          one-click watchlist groups
  sectors.ts          symbol → sector map
  mock.ts             demo-data generator
  format.ts           number / price / money / market-cap / time formatting
```

## Roadmap

Done: named watchlists · resizable layout · crypto & FX · custom indicators ·
multi-currency portfolio · market-cap views · categorized news · calendar grid.

Next ideas:
- Price / %-move alerts
- Saved workspaces (layout + active symbol + indicator presets)
- Fundamentals, options chains, economic calendar (need a paid data tier)
- True real-time streaming (persistent host) and intraday crypto/FX streaming
```
