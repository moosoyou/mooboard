<p align="center">
  <img src="public/brand/mooboard-banner-1500x500.png" alt="Mooboard — Private by default. Personal by design." width="100%" />
</p>

<h1 align="center">🐮 Mooboard</h1>

<p align="center"><strong>Private by default. Personal by design.</strong><br/>
A local-first market cockpit for macro, equities, crypto &amp; biopharma.</p>

<p align="center"><a href="https://mooboard.xyz"><strong>Live → mooboard.xyz</strong></a></p>

---

## What is Mooboard?

Mooboard is a **personal markets dashboard** — one clean screen for stocks, crypto,
global markets, and biotech. It reads like a professional trading terminal, but
it's built for one person: you.

Everything personal — your watchlists, layout, and preferences — lives **in your
own browser**. There's no account to create, no login, and no server quietly
storing your data. Open the site and it's yours.

Under that calm surface, Mooboard pulls **live, source-backed** market data from
free public feeds — real quotes, charts, sector heatmaps, a multi-currency
portfolio, and a deep biopharma research lens — and presents it in a considered
interface that works from phone to desktop.

> ℹ️ Mooboard surfaces facts and their sources; it does **not** tell you what to
> buy. Market data may be delayed and is for informational purposes only — not
> investment advice.

## Why it's different

- **🔒 Private & local-first.** No login, no cloud profile. Your lists and layout
  stay in your browser — nothing to sign up for.
- **🌍 Serious coverage, no subscription.** US + Asia equities, the full crypto
  perpetuals universe, FX, commodities, and biotech — all from free public data,
  no paid market-data plan required.
- **✅ Honest by design.** When a value is missing or a check fails, Mooboard says
  so ("—", "couldn't check", "last checked 4m ago") instead of faking a number or
  a false all-clear.
- **🎨 Designed, not just functional.** A warm light/dark visual system and a
  charting engine built in-house for full control.

## What's inside

Seven workspaces — **Equity · Crypto · Commodities · Heatmap · Biopharma ·
Calendar · Portfolio** — tied together by a **PM Lens home** that summarizes your
whole world at a glance (market vitals, your book, biopharma tape, catalysts).

**Highlights**

- **📈 Macro regime strip** — a slim, quiet band framing the Equity & Biopharma
  views with the market backdrop at a glance: US 10Y rates, the dollar (DXY),
  volatility (VIX), the S&P 500, and a same-day **biotech-vs-market** read. It
  states the regime; it never editorializes.
- **🧬 Biopharma specialist lens** — a full sector workspace combining:
  - an **event feed** (catalyst / clinical / deal / regulatory / commercial) with
    a structured "So What" read-through plus source-quality and confidence labels;
  - a **watchlist-driven, globally-scoped catalyst calendar** that resolves any
    biopharma ticker you follow (US, ADR, or foreign-listed) to its
    ClinicalTrials.gov Phase 2/3 readout windows, alongside a source-linked
    AdCom / PDUFA / conference lane — grouped by time horizon with one-click
    `.ics` export;
  - a **clinical pipeline matrix** — each company's active registered programs by
    asset × indication × phase, with a fact-driven **molecular target** under
    every asset and an auto-categorised therapeutic-area colour key;
  - **price-reaction history** — how binary a name trades (typical daily move,
    ±10%-day frequency, biggest single-day moves over the past year), for sizing
    around a catalyst;
  - and a **capital-flow** view of deal and financing activity.
- **🔔 Trial-change tracking.** Pin the clinical trials you care about and Mooboard
  flags **material** registry changes — a trial halted, a readout date slipping,
  enrollment moving, results posted — right on the page **and** on your home
  screen. It's deliberately honest: it shows "checked 4m ago", "couldn't check",
  or "no material changes" — never a false all-clear. A background job also
  **banks trial history every ~6 hours**, so changes are caught even when no one
  has the page open.
- **🗺️ Finviz-style heatmaps** — market-cap-weighted treemaps grouped by GICS
  sector across the S&P 500, Nasdaq 100, Russell 2000, HKEX, Shanghai, KOSPI,
  KOSDAQ and Japan, plus live crypto and tradfi-perp maps.
- **🪙 Crypto via Hyperliquid** — the full perpetuals universe (USDC-quoted) with
  funding, open interest and 24h volume, plus round-the-clock tradfi perps
  (single stocks, indices, commodities, FX).
- **🛢️ Commodities** — a curated universe of liquid futures (energy, metals,
  agriculture, softs) with a scoped watchlist and category-grouped heatmap.
- **💼 Multi-currency portfolio**, an **earnings / IPO calendar**, and an
  **asset-aware news feed** spanning macro, regional, company and crypto.
- **🖥️ In-house charting** (lightweight-charts) — a collapsible EMA ribbon, RSI /
  Stochastic RSI / MACD / Bollinger Bands and volume, a crosshair OHLC legend, and
  timeframes from **1-minute to monthly**.
- **🌗 Adaptive theming** — a light/dark system ("Rose Copper" / "Gunmetal Chrome")
  that persists per user and respects system preference.

## Under the hood

All market data is fetched **server-side** (`app/api/*`), so provider credentials
never reach the browser. Display timezone is **KST**.

| Source | Role | Access |
| --- | --- | --- |
| [Finnhub](https://finnhub.io/register) | US quotes, news (incl. crypto), symbol search, earnings/IPO calendar | free, 60 req/min |
| [Hyperliquid](https://hyperliquid.xyz) | crypto + tradfi-perp quotes/candles, funding & open interest, crypto heatmap | free, keyless |
| Yahoo Finance | charts (ex-crypto), international/FX quotes, commodity futures, market caps, and the per-sector screener behind the US + APAC heatmaps | free, keyless |
| Naver Finance | full-depth **KOSPI / KOSDAQ** heatmap with sector classification | free, keyless |
| [ClinicalTrials.gov](https://clinicaltrials.gov) | global trial data for the catalyst calendar, pipeline matrix, and trial-change tracking | free, keyless |
| [ChEMBL](https://www.ebi.ac.uk/chembl/) (EMBL-EBI) | molecular targets / mechanism of action for the pipeline matrix | free, keyless |
| [Twelve Data](https://twelvedata.com) | reserved fallback | free, 800 req/day |

**Where your data lives**

- **Personal state** (watchlists, layout, theme, pinned trials) is stored **only in
  your browser** — `localStorage`, plus `IndexedDB` for the per-user trial-change
  history. It never leaves the device.
- **Trial history** can optionally be banked **server-side** in Supabase by a
  scheduled job (every ~6h) so material changes are detected across the whole
  covered universe, not just trials you happen to open. This is infrastructure —
  it holds public registry snapshots, not personal data.

**A few design rules**

- A single free **Finnhub** key activates live US quotes/news; everything else
  (charts, international, crypto, FX, heatmaps, biopharma) works with **no key**.
- The biopharma catalyst calendar resolves each watchlist ticker to its
  ClinicalTrials.gov lead sponsor with an **attribution guard** before any trial
  is shown; an empty or non-biopharma list falls back to a featured large-cap set.
- Molecular targets are **fact-driven with a zero-guess rule**: a ChEMBL tier
  resolves on demand (version-controlled snapshots, refreshed by a daily
  commit-on-change sync), and a citation-gated public-disclosure tier fills gaps
  for brand-new assets. Assets with no verified target simply show none.
- Optional biopharma **LLM enrichment** (OpenAI *or* Anthropic) is **off by
  default**, source-grounded, and degrades silently to the deterministic engine.
- Heatmap providers degrade gracefully to a curated basket when unreachable, and
  quotes fall back to polling (≈15-min delay for non-US) when live streaming isn't
  available.

## Technology

- **Next.js 16** (App Router) · **React 19** · **TypeScript**
- **Tailwind CSS v4** — CSS-variable theming (light/dark) in `app/globals.css`
- **TanStack Query** — polling, caching, background revalidation
- **lightweight-charts** — in-house charting with custom indicators
- **react-resizable-panels** — persistent, drag-resizable layout
- **Supabase** — optional server-side trial-history store (scheduled snapshot job)

## Getting started

```bash
npm install
cp .env.local.example .env.local   # add FINNHUB_API_KEY (optional)
npm run dev                        # http://localhost:3000
```

Everything runs with **no keys** out of the box (on simulated/keyless data);
adding a free Finnhub key turns on live US quotes and news.

## Deployment

Deployed on [Vercel](https://vercel.com) at **[mooboard.xyz](https://mooboard.xyz)**.
API keys are configured as environment variables (`.env.local` is gitignored and
never committed). Every push to `main` triggers an automatic redeploy. The
server-side trial-snapshot job runs on a Vercel Cron (every 6h) and is guarded by
a shared secret.

## Roadmap

Mooboard is evolving from a broad-market dashboard into a **biopharma / biotech
research cockpit** — surfacing the catalysts that actually move the sector.

**Delivered**

- **Catalyst calendar** — global ClinicalTrials.gov Phase 2/3 readout windows for
  any biopharma ticker you follow, plus a source-linked AdCom / PDUFA / conference
  lane, grouped by time horizon with `.ics` export.
- **Clinical pipeline matrix** — every company's active programs by
  asset × indication × phase, each annotated with its molecular target and an
  auto-categorised therapeutic area.
- **Price-reaction history** — typical daily move, ±10%-day frequency, and biggest
  single-day moves over the past year, annotated with a same-day catalyst headline
  where one is found.
- **Trial-change tracking** — per-user pinned-trial change detection with honest
  freshness/failure states and an at-a-glance home-screen tile, backed by a
  server-side snapshot job that banks trial history across the covered universe
  every ~6 hours.
- **Macro regime strip** — a quiet macro-context band (rates / USD / volatility /
  broad market / biotech-vs-market) framing the equity and biopharma views.
- **Sector newsflow** — a biopharma event feed with entity tagging, a structured
  "So What" read-through, source-quality / confidence labels, and optional
  source-grounded LLM enrichment.
- **Capital-flow view** — deal and financing activity across the lens.
- **Indexable catalyst pages** — server-rendered `/catalysts` and
  `/catalysts/[ticker]` (ISR, 6h) with structured data + dynamic `sitemap.xml` /
  `robots.txt`.

**Planned**

- **Regulatory tracker** — FDA/EMA decisions and designations (Breakthrough, Fast
  Track, Orphan Drug, Priority Review), promoted into the official-source lanes.
- **Unusual-volume detection** around catalyst dates, and **catalyst-weighted
  watchlists** by therapeutic area, modality, and clinical stage.
- **Biotech heatmaps** — XBI-style sector breadth across US, HK/China A-H, and
  global biopharma.
- **Price / catalyst alerts** and **saved workspaces** (layout, symbol, indicators).

Longer term: fundamentals and options analytics, an economic calendar, and true
real-time streaming on a persistent host.

## Credits

Built by **Moo**. © Mooboard. Market data may be delayed and is provided for
informational purposes only — not investment advice.
