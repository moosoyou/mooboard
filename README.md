# 🐮 Mooboard

> Global market intelligence, consolidated into one board.

**Live: [mooboard.xyz](https://mooboard.xyz)**

Mooboard is a unified market dashboard that brings worldwide coverage — US,
Asia (Hong Kong, China, Korea, Japan), crypto, and FX — into a single, fast,
elegantly themed interface. It pairs live quotes, a full-featured charting
engine, Finviz-style sector heatmaps, an asset-aware news feed, and a
multi-currency portfolio, delivering a research-desk experience entirely on
free data infrastructure.

## Why Mooboard

- **One surface, every market.** Equities, crypto, and FX share a consistent,
  asset-class-aware workflow — no context-switching between tabs, terminals, or
  exchanges.
- **Breadth without the price tag.** Full-depth, sector-grouped heatmaps across
  eight regional indices and the entire Hyperliquid universe, sourced from public
  endpoints — no paid market-data subscription required.
- **Designed, not just functional.** A considered light/dark visual system,
  responsive from phone to desktop, with a charting engine built in-house for
  full control.

## Capabilities

- **Five workspaces** — Equity · Crypto · Heatmap · Calendar · Portfolio.
- **Asset-class-aware navigation** — scoped search and independent watchlists per
  class; selecting any instrument anywhere opens its chart in context.
- **In-house charting engine** (lightweight-charts) — EMA ribbon plus Stochastic
  RSI, RSI, MACD, Bollinger Bands and volume; a crosshair OHLC legend; timeframes
  from **1-minute to monthly** (including 4H / 6H / 12H); one-tap view reset.
- **Finviz-style heatmaps** — market-cap-weighted treemaps grouped by GICS
  sector, covering the top ~100 constituents of the S&P 500, Nasdaq 100, Russell
  2000, HKEX, Shanghai, KOSPI, KOSDAQ and Japan, alongside a live crypto and
  tradfi-perp map.
- **Crypto via Hyperliquid** — the full perpetuals universe (USDC-quoted) with
  funding, open interest and 24h volume, plus Hyperliquid's tradfi perps (single
  stocks, indices, commodities, FX) that trade around the clock.
- **Curated watchlist library** — one-tap preset groups (US MAG7, GICS sector
  baskets, China Healthcare, China Internet, FX, crypto majors/DeFi) that can be
  forked into personal, editable lists.
- **Multi-currency portfolio**, an **earnings/IPO calendar**, and an
  **asset-aware news feed** spanning macro, regional, company and crypto coverage.
- **Adaptive theming** — a light/dark visual system ("Rose Copper" / "Gunmetal
  Chrome") that persists per user and respects system preference.

## Data architecture

All market data is retrieved **server-side** (`app/api/*`), so credentials never
reach the client. Timezone is **KST**.

| Source | Role | Access |
| --- | --- | --- |
| [Finnhub](https://finnhub.io/register) | US quotes, news (incl. crypto), symbol search, earnings/IPO calendar | free, 60 req/min |
| [Hyperliquid](https://hyperliquid.xyz) | crypto + tradfi-perp quotes/candles, funding & open interest, crypto heatmap | free, keyless |
| Yahoo Finance | charts (ex-crypto), international/FX quotes, market caps, and the per-sector **screener** powering the US + APAC equity heatmaps | free, keyless |
| Naver Finance | full-depth **KOSPI / KOSDAQ** heatmap with sector classification | free, keyless |
| [Twelve Data](https://twelvedata.com) | reserved fallback | free, 800 req/day |

- **Instrument routing:** crypto (`BTC-USD`) and tradfi perps (`AAPL-XYZ`) →
  Hyperliquid (Yahoo backstops unlisted coins); US tickers → Finnhub; suffixed
  international (`2269.HK`) and FX (`EURUSD=X`) → Yahoo.
- A single free **Finnhub** key activates live US quotes/news; all other coverage
  (charts, international, crypto, FX, heatmaps) operates with **no key**.
- Heatmap providers degrade gracefully to a curated basket when unreachable.
- Quotes are polled (≈15-minute delay for non-US instruments); live WebSocket
  streaming is US-equity only and falls back to polling on serverless hosts.

## Technology

- **Next.js 16** (App Router) · **React 19** · **TypeScript**
- **Tailwind CSS v4** — CSS-variable theming (light/dark) in `app/globals.css`
- **TanStack Query** — polling, caching, background revalidation
- **lightweight-charts** — in-house charting with custom indicators
- **react-resizable-panels** — persistent, drag-resizable layout

## Getting started

```bash
npm install
cp .env.local.example .env.local   # add FINNHUB_API_KEY (optional)
npm run dev                        # http://localhost:3000
```

## Deployment

Deployed on [Vercel](https://vercel.com) at **[mooboard.xyz](https://mooboard.xyz)**.
API keys are configured as environment variables (`.env.local` is gitignored and
never committed). Every push to `main` triggers an automatic redeploy.

## Project structure

```
app/
  api/{quote,candles,news,search,status,movers,marketcap,heatmap,calendar,stream}/route.ts
  page.tsx               workspaces, navigation, theme toggle, layout, footer
  layout.tsx             metadata + social cards, no-flash theme bootstrap
  opengraph-image.tsx    branded share card · apple-icon.tsx · icon.svg
  globals.css            light/dark design tokens
components/   Watchlist, WatchlistSelector, PresetMenu, PriceChart, LightweightChart,
              NewsFeed, SymbolSearch, MoversPanel, PortfolioPanel, CalendarPanel,
              TickerTape, Clock, StatusBanner, ThemeToggle
lib/
  providers.ts     server data layer (Finnhub, Yahoo crumb/FX, Yahoo screener)
  hyperliquid.ts   crypto + tradfi perps (quotes / candles / market)
  naver.ts         full-depth KOSPI/KOSDAQ heatmap + sectors
  hooks.ts · useWatchlists.ts · usePortfolio.ts · useChartPrefs.ts · useTheme.ts
  useTradeStream.ts · regions.ts · presets.ts · sectors.ts · format.ts
```

## Roadmap

The near-term focus is to evolve Mooboard from a broad-market dashboard into a
**biopharma / biotech research cockpit** — surfacing the catalysts that actually
move the sector.

**Catalyst intelligence**

- **R&D catalyst calendar** — PDUFA action dates, FDA advisory-committee
  meetings, and clinical readout windows, mapped to watchlist names.
- **Clinical data readouts** — pipeline tracking by phase and indication, with
  primary-endpoint readout timing and historical outcome context.
- **Regulatory tracker** — FDA/EMA decisions and designations (Breakthrough,
  Fast Track, Orphan Drug, Priority Review).

**Flow & positioning**

- **Deal flow & volume** — M&A, in/out-licensing and financings (follow-ons,
  PIPEs), plus unusual-volume detection around catalyst dates.
- **Catalyst-weighted watchlists** — group holdings by therapeutic area,
  modality, and clinical stage.

**Coverage & alerts**

- **Sector-specific news** — curated biotech/pharma newsflow (approvals, CRLs,
  trial results) with entity tagging and catalyst linkage.
- **Biotech heatmaps** — XBI-style sector breadth across US, HK/China A-H, and
  global biopharma.
- **Price / catalyst alerts** and **saved workspaces** (layout, symbol,
  indicator presets).

Longer term: fundamentals and options analytics, an economic calendar, and true
real-time streaming on a persistent host (each contingent on a paid data tier).

## Credits

Built by **무소유** · Telegram [@llllIIIllIIl](https://t.me/llllIIIllIIl).
© Mooboard. Market data may be delayed and is provided for informational
purposes only — not investment advice.
