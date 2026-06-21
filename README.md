# Mooboard

> Financial dashboard for all normies — including myself.

A real-time, Bloomberg-style investment terminal in the browser. Live quotes, an
interactive candlestick chart, and a market/company news feed — all in a dense,
dark, keyboard-friendly dashboard.

## Stack

- **Next.js 16** (App Router) + **React 19** + **TypeScript**
- **Tailwind CSS v4** — custom terminal theme in `app/globals.css`
- **TanStack Query** — polling, caching, background refresh
- **TradingView Advanced Chart** widget — full charting (indicators, drawing
  tools, timeframes), no data key required

## Features

Four views, switchable from the top nav (**Markets · Portfolio · Movers ·
Calendar**). Selecting a ticker anywhere jumps to its chart.

- **Ticker tape** — scrolling index/megacap quotes across the top.
- **Watchlist** — live quotes, **drag-to-reorder**, sortable columns,
  price-flash on update, add via search, remove inline. Persisted to
  `localStorage`.
- **Interactive chart** — TradingView Advanced Chart (candlesticks, all
  timeframes, dozens of indicators, drawing tools). Click any watchlist row to
  load it; a Finnhub-driven quote header sits above for watchlist consistency.
- **News feed** — toggle between general market news and headlines for the
  selected symbol.
- **Portfolio / P&L** — add holdings (symbol, shares, avg cost), with live
  market value, total & day P&L, and an allocation bar. Persisted to
  `localStorage`.
- **Movers & heatmap** — top gainers/losers and a color-coded heatmap with
  **regional tabs**: S&P 500, Nasdaq 100, Russell 2000, HKEX, Shanghai, KOSPI,
  KOSDAQ, Japan (curated baskets in `lib/regions.ts`).
- **Calendar** — upcoming earnings and IPOs (next 14 days) from Finnhub.
- **Streaming quotes** — a server-sent-events route proxies Finnhub's trade
  WebSocket so prices tick live (during market hours) without exposing the key.
  Falls back to polling; a **Live / Polling** dot in the header shows which.
- **Market session clock** — ET time with PRE / OPEN / AFTER / CLOSED indicator.

## Data sources

Quotes, news, and search are fetched **server-side** through API routes
(`app/api/*`) so your keys never reach the browser. The chart is powered by the
TradingView widget, which supplies its own data — no key needed.

| Source                                 | Powers                          | Free tier    |
| -------------------------------------- | ------------------------------- | ------------ |
| [Finnhub](https://finnhub.io/register) | US quotes, news, search         | 60 req/min   |
| TradingView widget                     | US charts                       | free, no key |
| Yahoo Finance                          | international quotes + charts (e.g. `.HK`) | free, no key |
| [Twelve Data](https://twelvedata.com)  | _optional_ US `/api/candles`    | 800 req/day  |

**International coverage:** any symbol with an exchange suffix (e.g. `2269.HK`,
`7203.T`) is routed to Yahoo Finance for quotes and charts, since Finnhub's free
tier and the free TradingView widget don't cover non-US listings. These quotes
show their native currency and are ~15-min delayed (and don't use the streaming
WebSocket, which is US-only). A one-click **HK Healthcare** preset (the "+ Group"
button in the watchlist header) adds a curated set of HK pharma/biotech names.

So a single free **Finnhub** key takes the whole dashboard live. Without it,
quotes/news fall back to **realistic simulated data** (a "DEMO DATA" banner shows
when this is the case); the chart is live regardless.

## Getting started

```bash
npm install
cp .env.local.example .env.local   # then paste your keys (optional)
npm run dev                        # http://localhost:3000
```

To go live locally, add `FINNHUB_API_KEY` to `.env.local` (Twelve Data is
optional) and restart the dev server.

## Deploy (Vercel)

Host it for free on [Vercel](https://vercel.com). **Never commit API keys** —
set them as Vercel environment variables instead (`.env.local` is gitignored).

1. Push this repo to GitHub (already done).
2. On vercel.com → **Add New… → Project** → import `moosoyou/mooboard`.
3. Under **Environment Variables**, add:
   - `FINNHUB_API_KEY` = your Finnhub key (required)
   - `TWELVEDATA_API_KEY` = your Twelve Data key (optional)
4. **Deploy.** You'll get a public `https://<name>.vercel.app` URL to share.
   Every `git push` to `main` auto-redeploys.

Notes for a shared deployment:
- The Finnhub free tier is **60 requests/min per key**, shared across all
  visitors — fine for a few friends, not a public launch.
- Live WebSocket **streaming** doesn't run on serverless hosts (Vercel); the
  app automatically falls back to polling. For true streaming, use a
  persistent host (Railway / Render / Fly.io).

## Project layout

```
app/
  api/{quote,candles,news,search,status,movers,calendar,stream}/route.ts
                                                     server-side data proxies
  page.tsx                                           views + nav + live stream
  providers.tsx                                      TanStack Query provider
components/   TickerTape, Watchlist, PriceChart, NewsFeed, SymbolSearch, Clock,
              PortfolioPanel, MoversPanel, CalendarPanel, StatusBanner
lib/
  providers.ts      real APIs + mock fallback (server-only)
  hooks.ts          client query hooks
  useTradeStream.ts SSE consumer for live trade ticks
  useWatchlist.ts   localStorage watchlist (+ reorder)
  usePortfolio.ts   localStorage holdings
  universe.ts       curated large-cap universe for movers/heatmap
  mock.ts           deterministic demo-data generator
  format.ts         number / price / money / time formatting
```

## Roadmap ideas

- Multiple named watchlists & saved workspaces
- Drag-resizable multi-pane layouts
- Fundamentals, options chains, economic calendar (needs paid data tier)
- Alerts on price / % moves
- Crypto & FX coverage
```
