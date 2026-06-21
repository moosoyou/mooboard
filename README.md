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

Five views via the top nav (**Equity · Crypto · Heatmap · Calendar ·
Portfolio**). Selecting a ticker anywhere jumps to its chart in the right tab.
Timezone is **KST**. Search and watchlists are **scoped per asset class** —
Equity search returns stocks + FX; Crypto search returns Hyperliquid coins +
tradfi perps.

### Equity & Crypto
Both share a **resizable 3-pane layout** (watchlist · chart · news) — drag the
dividers; sizes persist — with **independent watchlists**.
- **Multiple named watchlists** — create / rename (inline) / delete / switch.
  Drag-to-reorder, sortable columns, price-flash, one-click **preset groups**.
  Persisted to `localStorage`, namespaced per asset class.
  - Equity shows a **USD market-cap** column; crypto shows **24h volume**.
  - Crypto pairs are labelled **USDC** (e.g. `BTC/USDC`).
- **Chart** — candlesticks on our own engine (works for every market), with a
  **crosshair OHLC legend** (O/H/L/C, change %, volume, live EMA values) and an
  **Indicators menu**: EMA ribbon (5/10/20/50/100/150/200), Stochastic RSI, RSI,
  MACD, Bollinger Bands, volume. Timeframes 5m → **monthly**; choices persist.
  Crypto charts add a **funding / open-interest / 24h-volume** row.
- **News follows the symbol** — Equity shows market headlines auto-sorted into
  **Macro / Regional / Company**; Crypto shows a **crypto news feed** (general +
  per-coin). Tradfi-perp news maps to the underlying company.

### Heatmap
- **Asset-class toggle** (Equity / Crypto) → relevant subcategories.
  - **Equity**: region tabs (S&P 500, Nasdaq 100, Russell 2000, HKEX, Shanghai,
    KOSPI, KOSDAQ, Japan, FX); modes **Heatmap**, **Movers** (gainers/losers),
    **Market Cap**. The **Heatmap** is a Finviz-style **treemap** — tiles sized
    by market cap, grouped into labelled sectors, colored by % change (one
    batched Yahoo request powers a comprehensive basket). **KOSPI / KOSDAQ**
    pull the full top ~100 by market cap from **Naver Finance**, sector-grouped
    via Naver's WICS industry classification mapped to GICS. **Shanghai / HKEX**
    pull the full top ~100 from **East Money** (industry mapped to GICS; HK
    majors shown with English names). **Japan** pulls the top ~100 via the
    **Yahoo screener** (queried per GICS sector for grouping). All Asian sources
    fall back to a curated Yahoo basket if unreachable.
  - **Crypto**: a **Crypto / TradFi** sub-toggle. _Crypto_ = Hyperliquid's full
    perp universe; _TradFi_ = Hyperliquid's stock/index/commodity/FX perps (which
    trade 24/7, so weekend moves preview Monday's open). Both rank by **24h Vol /
    Open Interest / % Change**; the crypto treemap is sized by the chosen metric.
    Untraded/illiquid perps are hidden.
- Tiles are colored green/red by % move; **Movers** shows top 10 gainers and
  bottom 10 losers. Click any tile/row to open its chart.

### Calendar
- **Month grid** of upcoming **earnings & IPOs** (Finnhub) with prev/next-month
  navigation, per-day ticker chips, and a click-through day-detail view.

### Portfolio
- Add holdings (symbol, shares, avg cost) via search — **US or international**.
- **Multi-currency**: each holding shows its native currency; totals (market
  value, total & day P&L) convert to a selectable **base currency**
  (USD/KRW/HKD/JPY) via live FX. Allocation bar. Persisted.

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
| [Hyperliquid](https://hyperliquid.xyz) | crypto + tradfi-perp quotes/candles, funding / OI    | free, no key   |
| Naver Finance                          | full-depth KOSPI / KOSDAQ heatmap (top ~100 by cap) | free, no key   |
| East Money (东方财富)                   | full-depth Shanghai / HKEX heatmap (top ~100 + sector) | free, no key |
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

Done: per-asset-class nav (Equity/Crypto) · full Hyperliquid crypto universe
(USDC pairs, funding/OI) · color-tile heatmaps · crosshair OHLC legend · named
watchlists · resizable layout · custom indicators · multi-currency portfolio ·
market-cap views · categorized news · calendar grid.

Next ideas:
- Price / %-move alerts
- Saved workspaces (layout + active symbol + indicator presets)
- Fundamentals, options chains, economic calendar (need a paid data tier)
- True real-time streaming (persistent host) and intraday crypto/FX streaming
```
