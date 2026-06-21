# 🐮 Mooboard

> One playful board for every market.

**Live: [mooboard.xyz](https://mooboard.xyz)**

Mooboard is a fast, good-looking dashboard for following global markets in one
place — US, Asia (HK / China / Korea / Japan), crypto, and FX — with live quotes,
charts, Finviz-style heatmaps, news, and a multi-currency portfolio. Built for
curious investors, not just terminal pros: clean, light/dark, and free to run.

## Highlights

- **Five views** — Equity · Crypto · Heatmap · Calendar · Portfolio.
- **Asset-class aware** — separate, scoped search + watchlists for equities and
  crypto; click any ticker anywhere to open its chart.
- **Own chart engine** (lightweight-charts) — EMA ribbon + Stoch RSI / RSI / MACD
  / Bollinger / volume, a crosshair OHLC legend, timeframes **1m → monthly**
  (incl. 4H / 6H / 12H), and a one-tap **Fit** reset.
- **Full-depth heatmaps** — Finviz-style treemaps (sized by market cap, grouped
  by sector) covering the top ~100 names of S&P / Nasdaq / Russell / HKEX /
  Shanghai / Japan / KOSPI / KOSDAQ, plus a live crypto + tradfi-perp heatmap.
- **Crypto via Hyperliquid** — the full perp universe (USDC pairs) with funding,
  open interest and 24h volume, plus Hyperliquid's tradfi perps (stock / index /
  commodity / FX, traded 24/7).
- **Light / dark themes** — "Rose Copper" light, "Gunmetal Chrome" dark, with a
  toggle (remembers your choice, respects system preference).
- **Multi-currency portfolio**, **earnings/IPO calendar**, and an
  asset-aware **news feed** — all on free data tiers.

## Views

### Equity & Crypto
A resizable 3-pane layout (watchlist · chart · news) with **independent,
namespaced watchlists** per asset class.

- **Watchlists** — multiple named lists (create / inline-rename / delete /
  switch), drag-to-reorder, sortable columns, price-flash. Start empty; load a
  **preset group** (US MAG7, sector groups, China Healthcare/Internet, FX,
  Crypto majors/DeFi) in one tap, then **Copy** it into your own editable list.
  Equity shows a USD market-cap column; crypto shows 24h volume and labels pairs
  as `BTC/USDC`.
- **Chart** — works for every market; crosshair OHLC legend, indicator menu,
  persisted timeframe/indicator choices. Crypto charts add a funding / OI / 24h
  volume row.
- **News follows the symbol** — equities auto-sort into Macro / Regional /
  Company; crypto shows a crypto feed (general + per-coin); tradfi perps map to
  the underlying company.

### Heatmap
An **Equity / Crypto** toggle over Finviz-style treemaps.

- **Equity** — region tabs (S&P 500, Nasdaq 100, Russell 2000, HKEX, Shanghai,
  KOSPI, KOSDAQ, Japan, FX); modes Heatmap · Movers (top 10 gainers/losers) ·
  Market Cap. Each region loads its full top ~100 by market cap, grouped into
  GICS sectors.
- **Crypto** — a Crypto / TradFi sub-toggle over Hyperliquid's universe, ranked
  by 24h Vol / Open Interest / % Change.

### Calendar
Month grid of upcoming **earnings & IPOs** (Finnhub) with month navigation,
per-day ticker chips, and a click-through day detail.

### Portfolio
Add holdings (symbol, shares, avg cost) via search — US or international.
**Multi-currency:** each holding shows its native currency; totals (market value,
total & day P&L) convert to a selectable base (USD / KRW / HKD / JPY) via live FX.

## Data sources

Everything is fetched **server-side** (`app/api/*`) so keys never reach the
browser. Timezone is **KST**.

| Source | Powers | Free tier |
| --- | --- | --- |
| [Finnhub](https://finnhub.io/register) | US quotes, news (incl. crypto), symbol search, earnings/IPO | 60 req/min |
| [Hyperliquid](https://hyperliquid.xyz) | crypto + tradfi-perp quotes/candles, funding / OI, crypto heatmap | free, no key |
| Yahoo Finance | charts (non-crypto), international/FX quotes, market cap, and the per-sector **screener** powering the S&P / Nasdaq / Russell / HKEX / Shanghai / Japan heatmaps | free, no key |
| Naver Finance | full-depth **KOSPI / KOSDAQ** heatmap + sectors | free, no key |
| [Twelve Data](https://twelvedata.com) | _unused fallback_ | 800 req/day |

- **Routing:** crypto (`BTC-USD`) and tradfi perps (`AAPL-XYZ`) → Hyperliquid
  (Yahoo backstops unlisted coins); plain US tickers → Finnhub; exchange suffixes
  (`2269.HK`) and FX (`EURUSD=X`) → Yahoo.
- A single free **Finnhub** key takes US quotes/news live; everything else
  (charts, international, crypto, FX, heatmaps) works with **no key**. Without a
  Finnhub key, US quotes/news fall back to demo data with a banner.
- Heatmap sources fall back to a curated basket if a provider is unreachable.
- Data is polled (≈15-min delayed for non-US); live WebSocket streaming is
  US-equity only and doesn't run on serverless (auto-falls back to polling).

## Tech

- **Next.js 16** (App Router) + **React 19** + **TypeScript**
- **Tailwind CSS v4** — themed via CSS variables (light/dark) in `app/globals.css`
- **TanStack Query** — polling, caching, background refresh
- **lightweight-charts** — our own chart engine with custom indicators
- **react-resizable-panels** — drag-resizable layout

## Getting started

```bash
npm install
cp .env.local.example .env.local   # add FINNHUB_API_KEY (optional)
npm run dev                        # http://localhost:3000
```

## Deploy (Vercel)

Hosted on [Vercel](https://vercel.com) at **[mooboard.xyz](https://mooboard.xyz)**.
**Never commit API keys** — set them as Vercel environment variables
(`.env.local` is gitignored).

1. Import the repo in Vercel → **Add New… → Project**.
2. **Environment Variables** → add `FINNHUB_API_KEY` (optional).
3. **Deploy** — every push to `main` auto-redeploys.

## Project layout

```
app/
  api/{quote,candles,news,search,status,movers,marketcap,heatmap,calendar,stream}/route.ts
  page.tsx              views, nav, theme toggle, resizable layout, footer
  layout.tsx           metadata + OG, no-flash theme script
  opengraph-image.tsx  social share card
  icon.svg             cow favicon
  globals.css          light/dark theme tokens
components/  Watchlist, WatchlistSelector, PresetMenu, PriceChart, LightweightChart,
             NewsFeed, SymbolSearch, MoversPanel, PortfolioPanel, CalendarPanel,
             TickerTape, Clock, StatusBanner, ThemeToggle
lib/
  providers.ts     server-side data (Finnhub, Yahoo crumb/FX, Yahoo screener)
  hyperliquid.ts   crypto + tradfi perps (quotes/candles/market)
  naver.ts         full-depth KOSPI/KOSDAQ heatmap + sectors
  hooks.ts         client query hooks
  useWatchlists.ts named watchlists, presets, copy (localStorage)
  usePortfolio.ts  holdings (localStorage)
  useChartPrefs.ts persisted indicator/timeframe prefs
  useTheme.ts      light/dark theme
  useTradeStream.ts SSE consumer for live US ticks
  regions.ts       curated fallback baskets · presets.ts · sectors.ts · format.ts
```

## Roadmap

Done: per-asset-class nav · full-depth Finviz heatmaps (US + Asia) · Hyperliquid
crypto + tradfi perps · light/dark themes · preset catalog + copy · multi-currency
portfolio · crosshair OHLC legend · 1m–monthly timeframes · asset-aware news.

Next ideas:

- Price / %-move alerts
- Saved workspaces (layout + symbol + indicator presets)
- Fundamentals, options chains, economic calendar (paid data tier)
- True real-time streaming on a persistent host

## Credits

Built by **Harry Kim** (무소유). © Mooboard. Market data may be delayed; for
informational purposes only, not investment advice.
