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

- **Seven workspaces** — Equity · Crypto · Commodities · Heatmap · Biopharma · Calendar · Portfolio.
- **Asset-class-aware navigation** — scoped search and independent watchlists per
  class; selecting any instrument anywhere opens its chart in context.
- **In-house charting engine** (lightweight-charts) — a collapsible EMA ribbon
  (one-tap show/hide plus per-period toggles) alongside Stochastic RSI, RSI,
  MACD, Bollinger Bands and volume; a crosshair OHLC legend; oscillator panes
  that shrink on mobile so the price pane keeps the majority of the view;
  timeframes from **1-minute to monthly** (including 4H / 6H / 12H); one-tap
  view reset.
- **Biopharma specialist lens** — a sector workspace combining:
  - an **event feed** (catalyst / clinical / deal / regulatory / commercial) with
    a structured "So What" read-through plus source-quality and confidence labels;
  - a **watchlist-driven, globally-scoped catalyst calendar** that resolves any
    biopharma ticker you follow (US, ADR or foreign-listed) to its
    ClinicalTrials.gov Phase 2/3 readout windows, alongside a source-linked
    AdCom / PDUFA / conference lane — grouped by time horizon with one-click
    `.ics` export;
  - a **clinical pipeline matrix** — each company's active registered programs by
    asset × indication × phase, with a fact-driven **molecular target** under
    every asset and an auto-categorised therapeutic-area colour key; the legend
    and Asset/Phase headers stay pinned while scrolling (desktop and mobile);
  - **price-reaction history** — how binary a name trades (typical daily move,
    ±10%-day frequency, biggest single-day moves over the past year), for sizing
    around a catalyst;
  - and a **capital-flow** view.

  Optional, **off-by-default** source-grounded LLM enrichment (OpenAI *or*
  Anthropic) layers on top of the deterministic engine.
- **Finviz-style heatmaps** — market-cap-weighted treemaps grouped by GICS
  sector, covering the top ~100 constituents of the S&P 500, Nasdaq 100, Russell
  2000, HKEX, Shanghai, KOSPI, KOSDAQ and Japan, alongside a live crypto and
  tradfi-perp map.
- **Crypto via Hyperliquid** — the full perpetuals universe (USDC-quoted) with
  funding, open interest and 24h volume, plus Hyperliquid's tradfi perps (single
  stocks, indices, commodities, FX) that trade around the clock.
- **Commodities** — a curated universe of liquid futures (energy, metals,
  agriculture, softs) quoted via Yahoo, with a scoped watchlist/search and a
  category-grouped heatmap in the same visual language as the equity/crypto maps.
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
| Yahoo Finance | charts (ex-crypto), international/FX quotes, **commodity futures** (`GC=F`…), market caps, and the per-sector **screener** powering the US + APAC equity heatmaps | free, keyless |
| Naver Finance | full-depth **KOSPI / KOSDAQ** heatmap with sector classification | free, keyless |
| [ClinicalTrials.gov](https://clinicaltrials.gov) | global trial data for the catalyst calendar + clinical pipeline matrix (phases, indications, sponsors) | free, keyless |
| [ChEMBL](https://www.ebi.ac.uk/chembl/) (EMBL-EBI) | molecular targets / mechanism of action for the pipeline matrix | free, keyless |
| [Twelve Data](https://twelvedata.com) | reserved fallback | free, 800 req/day |

- **Instrument routing:** crypto (`BTC-USD`) and tradfi perps (`AAPL-XYZ`) →
  Hyperliquid (Yahoo backstops unlisted coins); US tickers → Finnhub; suffixed
  international (`2269.HK`), FX (`EURUSD=X`) and commodity futures (`GC=F`) → Yahoo.
- A single free **Finnhub** key activates live US quotes/news; all other coverage
  (charts, international, crypto, FX, heatmaps) operates with **no key**.
- The **biopharma catalyst calendar** resolves each watchlist ticker to its
  ClinicalTrials.gov lead sponsor via the quote provider's company profile, with
  an attribution guard before any trial is shown; an empty or non-biopharma
  watchlist falls back to a featured large-cap set.
- The **clinical-pipeline molecular targets** are fact-driven, with provenance
  and a zero-guess rule. A **ChEMBL** tier resolves on demand for any company
  (with version-controlled snapshots refreshed by a daily *commit-on-change*
  sync), and a citation-gated **public-disclosure** tier (LLM web-extraction that
  must return a source URL + verbatim quote) fills gaps for brand-new assets not
  yet in ChEMBL. Assets that resolve to no verified target simply show none.
- Optional biopharma **LLM enrichment** uses OpenAI *or* Anthropic when
  `BIOPHARMA_LLM_PROVIDER` and the matching key are configured; it is **off by
  default**, source-grounded, and degrades silently to the deterministic layer.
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
  api/biopharma/{events,catalysts,pipeline,reaction,capital-flow,enrich}/route.ts
  catalysts/{page,[ticker]/page}.tsx   SSR biopharma catalyst landing pages (SEO)
  sitemap.ts · robots.ts               dynamic sitemap + robots (SEO)
  page.tsx               workspaces, navigation, theme toggle, layout, footer
  layout.tsx             metadata + social cards, no-flash theme bootstrap
  opengraph-image.tsx    branded share card · apple-icon.tsx · icon.svg
  globals.css            light/dark design tokens
components/   Watchlist, WatchlistSelector, PresetMenu, PriceChart, LightweightChart,
              NewsFeed, SymbolSearch, MoversPanel, PortfolioPanel, CalendarPanel,
              TickerTape, Clock, StatusBanner, ThemeToggle, EquitySignalPanel
  biopharma/  BiopharmaBoard, CatalystCalendar, BiopharmaPipeline, PipelineMatrix,
              ReactionProfile, CapitalFlow, EventCard, EventDrawer, BiopharmaPMLens,
              SoWhatBlock, badges
lib/
  providers.ts     server data layer (Finnhub, Yahoo crumb/FX, Yahoo screener)
  hyperliquid.ts   crypto + tradfi perps (quotes / candles / market)
  naver.ts         full-depth KOSPI/KOSDAQ heatmap + sectors
  biopharma/       specialist lens — event engine, catalyst calendar + clinical
                   pipeline (ClinicalTrials.gov), therapeutic-area classifier,
                   molecular-target overlay (moaTargets/moaResolve/moaFormat +
                   ChEMBL, data/ generated snapshots), price-reaction stats,
                   optional provider-agnostic LLM enrichment (llm/)
  hooks.ts · useWatchlists.ts · usePortfolio.ts · useChartPrefs.ts · useTheme.ts
  useTradeStream.ts · regions.ts · commodities.ts · presets.ts · sectors.ts · format.ts
scripts/        sync-moa-targets.mjs · sync-moa-disclosures.mjs   ChEMBL + disclosure overlays
.github/workflows/  sync-moa-targets.yml   daily commit-on-change target refresh
```

## Roadmap

Mooboard is evolving from a broad-market dashboard into a **biopharma / biotech
research cockpit** — surfacing the catalysts that actually move the sector.

**Delivered**

- **Watchlist-driven catalyst calendar** — global ClinicalTrials.gov Phase 2/3
  readout windows for any biopharma ticker you follow, plus a source-linked
  AdCom / PDUFA / conference lane, grouped by time horizon with `.ics` export.
- **Clinical readout tracking** — by phase and indication, sourced from the
  trial registry rather than the news tape.
- **Clinical pipeline matrix** — every company's active registered programs by
  asset × indication × phase, for any ticker (not a fixed universe). Each asset
  is annotated with its **molecular target** (ChEMBL, plus a citation-gated
  disclosure tier for brand-new assets) and an auto-categorised therapeutic area
  (incl. an Immunology/Autoimmune split); the area is the lead/most-advanced
  indication, weighted so a drug's identity isn't diluted by secondary trials.
- **Price-reaction history** — typical daily move, ±10%-day frequency and the
  biggest single-day moves over the past year, annotated with a same-day
  catalyst headline as a *possible* driver where one is found.
- **Sector-specific newsflow** — a biopharma event feed (catalyst / clinical /
  deal / regulatory / commercial) with entity tagging, a structured "So What"
  read-through, source-quality / confidence labels, and optional source-grounded
  LLM enrichment.
- **Capital-flow view** — deal and financing activity across the lens.
- **Indexable catalyst pages** — server-rendered `/catalysts` and
  `/catalysts/[ticker]` (ISR, 6h) with structured data + dynamic `sitemap.xml` /
  `robots.txt`, turning the catalyst engine into crawlable landing pages
  ("PDUFA calendar", "[company] FDA & clinical readouts").

**Planned**

- **Regulatory tracker** — FDA/EMA decisions and designations (Breakthrough,
  Fast Track, Orphan Drug, Priority Review), promoting verified rows into the
  official-source calendar lanes.
- **Unusual-volume detection** around catalyst dates; **catalyst-weighted
  watchlists** grouped by therapeutic area, modality, and clinical stage.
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
