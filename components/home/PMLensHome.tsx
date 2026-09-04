"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  useBiopharmaCatalysts,
  useBiopharmaEvents,
  useMarketCaps,
  useProfiles,
  useQuotes,
} from "@/lib/hooks";
import { useWatchlists } from "@/lib/useWatchlists";
import { usePortfolio } from "@/lib/usePortfolio";
import { buildPortfolioExposureSummary } from "@/lib/portfolioExposure";
import { buildBiopharmaTapeSummary, buildCatalystDeckSummary, buildPMLensSnapshot } from "@/lib/biopharma/pmLens";
import { filterForwardCalendarRows, isForwardDatedCalendarRow } from "@/lib/biopharma/catalystCalendarStats";
import { buildMarketVitalsSummary } from "@/lib/home/marketVitals";
import { homeBiopharmaTapeRoute, homeMarketRoute } from "@/lib/home/navigation";
import { summarizeWatchlistPreview } from "@/lib/home/watchlistPreview";
import { fmtPrice, fmtWeightPct } from "@/lib/format";
import { CATEGORICAL_COLORS, RESIDUAL_COLOR } from "@/lib/palette";
import type { Quote } from "@/lib/types";
import { MonitorBadge, MonitorCard, MonitorEmpty, type MonitorAccent } from "./MonitorCard";
import { HomeTrialChangeTile } from "./HomeTrialChangeTile";
import { SinceLastLookTile } from "./SinceLastLookTile";
import { HoldingsChangeTile } from "./HoldingsChangeTile";
import { RegimeChangeTile } from "./RegimeChangeTile";
import { WatchlistSignalsTile } from "./WatchlistSignalsTile";
import { MooboardBootLayer } from "./MooboardBootLayer";
import {
  HelixCore,
  MoleculeMotif,
  TimelineMotif,
  WaveformDivider,
} from "./CockpitMotifs";
import type { HomeHelixVital } from "./HomeHelixScene";

function HomeHelixFallback() {
  return (
    <div className="pointer-events-none relative mx-auto aspect-square w-full max-w-[390px] flex-1">
      <span
        aria-hidden
        className="absolute left-1/2 top-1/2 h-[84%] w-[84%] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{ background: "radial-gradient(circle, color-mix(in srgb, var(--accent) 16%, transparent), transparent 68%)" }}
      />
      <span aria-hidden className="absolute left-1/2 top-1/2 h-[64%] w-[64%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-accent/15" />
      <span aria-hidden className="absolute left-1/2 top-1/2 h-[42%] w-[42%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-accent-3/15 bg-bg/30 shadow-[inset_0_0_24px_rgba(255,255,255,0.05)] backdrop-blur-[1px]" />
      <HelixCore className="absolute left-1/2 top-1/2 h-[48%] w-[48%] -translate-x-1/2 -translate-y-1/2" />
    </div>
  );
}

const HomeHelixScene = dynamic(() => import("./HomeHelixScene"), {
  ssr: false,
  loading: () => <HomeHelixFallback />,
});

// The 8 market-vitals instruments — equities, biotech, vol, rates, USD, crypto,
// gold. All real symbols quoted live (no placeholders); a tile reads "—" if its
// source has no value rather than fabricating one.
type VitalKind = "index" | "yield" | "fx" | "crypto" | "commodity";
const VITALS: { symbol: string; label: string; kind: VitalKind }[] = [
  { symbol: "^GSPC", label: "S&P 500", kind: "index" },
  { symbol: "^IXIC", label: "NASDAQ", kind: "index" },
  { symbol: "^NBI", label: "NBI", kind: "index" },
  { symbol: "^VIX", label: "VIX", kind: "index" },
  { symbol: "^TNX", label: "US 10Y", kind: "yield" },
  { symbol: "DX-Y.NYB", label: "DXY", kind: "fx" },
  { symbol: "BTC-USD", label: "BTC", kind: "crypto" },
  { symbol: "GC=F", label: "GOLD", kind: "commodity" },
];
const VITAL_SYMBOLS = VITALS.map((v) => v.symbol);
const HOME_EQUITY_PREVIEW_SYMBOLS = ["AAPL", "MSFT", "NVDA", "LLY", "NVO", "AMZN"];
const HOME_CRYPTO_PREVIEW_SYMBOLS = ["BTC-USD", "ETH-USD", "SOL-USD", "HYPE-USD"];

function pctClass(n: number | undefined): string {
  if (n == null || n === 0) return "text-text-dim";
  return n > 0 ? "text-up" : "text-down";
}
function pctLabel(n: number | undefined): string {
  if (n == null || Number.isNaN(n)) return "—";
  return `${n > 0 ? "+" : ""}${n.toFixed(2)}%`;
}
function dirColor(n: number | undefined): string {
  if (n == null || n === 0) return "var(--text-faint)";
  return n > 0 ? "var(--up)" : "var(--down)";
}
function vitalValue(kind: string, price: number): string {
  if (kind === "yield") return `${price.toFixed(2)}%`;
  return fmtPrice(price);
}
function agoLabel(ms: number | undefined): string {
  if (!ms) return "—";
  const mins = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  return `${hrs}h ago`;
}

function sourceLabel(quotes: Quote[] | undefined): string {
  const venues = [...new Set((quotes ?? []).map((q) => q.venue).filter(Boolean))] as string[];
  if (venues.length === 0) return quotes ? "Source-backed" : "Loading";
  return `Source · ${venues.slice(0, 3).join(" + ")}${venues.length > 3 ? " + more" : ""}`;
}

function bpsLabel(value: number): string {
  if (!Number.isFinite(value) || value === 0) return "0 bps";
  return `${value > 0 ? "+" : "−"}${Math.abs(value).toFixed(0)} bps`;
}

export function PMLensHome() {
  const router = useRouter();
  const eq = useWatchlists("equity");
  const cx = useWatchlists("crypto");
  const cm = useWatchlists("commodity");
  const bio = useWatchlists("biopharma");
  const portfolio = usePortfolio();

  const vitals = useQuotes(VITAL_SYMBOLS);
  const eqPreviewSymbols = eq.symbols.length ? eq.symbols : HOME_EQUITY_PREVIEW_SYMBOLS;
  const cxPreviewSymbols = cx.symbols.length ? cx.symbols : HOME_CRYPTO_PREVIEW_SYMBOLS;
  const eqQuotes = useQuotes(eqPreviewSymbols);
  const cxQuotes = useQuotes(cxPreviewSymbols);
  const portfolioSymbols = useMemo(
    () => [...new Set(portfolio.holdings.map((h) => h.symbol))],
    [portfolio.holdings],
  );
  const portfolioQuotes = useQuotes(portfolioSymbols);
  const portfolioProfiles = useProfiles(portfolioSymbols);
  const portfolioMarketCaps = useMarketCaps(portfolioSymbols);
  // FX rates so Home weights/sector mix are base-currency (USD) normalized, like
  // the Portfolio page — never native-value mixed. A currency without a live rate
  // leaves that holding unpriced (mktValue 0) rather than fabricating a weight.
  const portfolioFxSymbols = useMemo(() => {
    const ccys = new Set((portfolioQuotes.data ?? []).map((q) => q.currency).filter(Boolean) as string[]);
    return [...ccys].filter((c) => c !== "USD").map((c) => `${c}USD=X`);
  }, [portfolioQuotes.data]);
  const portfolioFx = useQuotes(portfolioFxSymbols);
  const fxRateToUsd = useMemo(() => {
    const m = new Map((portfolioFx.data ?? []).map((q) => [q.symbol, q.price]));
    return (ccy: string | undefined): number => {
      if (!ccy || ccy === "USD") return 1;
      const r = m.get(`${ccy}USD=X`);
      return r && r > 0 ? r : 0; // 0 → holding stays unpriced (no fabricated FX)
    };
  }, [portfolioFx.data]);
  const events = useBiopharmaEvents();
  const catalystSymbols = useMemo(
    () => [...new Set([...bio.symbols, ...portfolioSymbols])],
    [bio.symbols, portfolioSymbols],
  );
  const catalysts = useBiopharmaCatalysts(catalystSymbols);
  const [loadHelixScene, setLoadHelixScene] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setLoadHelixScene(true), 1400);
    return () => window.clearTimeout(timer);
  }, []);

  const go = (path: string) => router.push(path);

  // ---- Derived, source-backed numbers (no fabrication) -------------------
  const vitalsBySymbol = useMemo(() => {
    const m = new Map<string, Quote>();
    for (const q of vitals.data ?? []) m.set(q.symbol, q);
    return m;
  }, [vitals.data]);
  const helixVitals = useMemo<HomeHelixVital[]>(
    () =>
      VITALS.map((v) => {
        const q = vitalsBySymbol.get(v.symbol);
        const pct = q?.changePct;
        return {
          symbol: v.symbol,
          label: v.label,
          value: q && q.price ? vitalValue(v.kind, q.price) : "—",
          change: pctLabel(pct),
          color: dirColor(pct),
        };
      }),
    [vitalsBySymbol],
  );
  const marketVitalsSummary = useMemo(
    () => buildMarketVitalsSummary(vitals.data),
    [vitals.data],
  );
  const cat = catalysts.data;
  const bioSnap = useMemo(
    () => (events.data ? buildPMLensSnapshot(events.data.events, Date.now(), cat?.rows ?? []) : null),
    [events.data, cat],
  );
  const bioTape = useMemo(
    () => (events.data ? buildBiopharmaTapeSummary(events.data.events, Date.now(), cat?.rows ?? []) : null),
    [events.data, cat],
  );
  const catalystDeck = useMemo(
    () => (cat ? buildCatalystDeckSummary(cat.rows, Date.now()) : null),
    [cat],
  );
  const forwardCatalystRows = useMemo(
    () => (cat ? filterForwardCalendarRows(cat.rows, Date.now()) : []),
    [cat],
  );
  const bioToday = bioTape?.newToday ?? 0;
  const latestEvents = useMemo(
    () =>
      [...(events.data?.events ?? [])]
        .sort((a, b) => b.source.datetime - a.source.datetime)
        .slice(0, 2),
    [events.data],
  );
  const officialTapeEvents = useMemo(
    () =>
      (events.data?.events ?? []).filter((e) =>
        ["official-pr", "regulatory-filing", "conference"].includes(e.source.tier),
      ).length,
    [events.data],
  );

  const nextCatalyst = useMemo(() => {
    if (!cat) return null;
    return (
      [...cat.rows]
        .filter((r) => isForwardDatedCalendarRow(r, Date.now()))
        .sort((a, b) => (a.timingStartMs ?? Infinity) - (b.timingStartMs ?? Infinity))[0] ??
      null
    );
  }, [cat]);

  // Count of names the user is tracking across local watchlists — used only for
  // the factual summary strip, never presented as portfolio exposure.
  const trackedTotal =
    eq.symbols.length + cx.symbols.length + cm.symbols.length + bio.symbols.length;
  const portfolioExposure = useMemo(() => {
    const quotes = new Map((portfolioQuotes.data ?? []).map((q) => [q.symbol, q]));
    return buildPortfolioExposureSummary(portfolio.holdings.map((holding) => {
      const quote = quotes.get(holding.symbol);
      const price = quote && quote.price > 0 ? quote.price : 0;
      const prevClose = quote?.prevClose ?? 0;
      const ccy = quote?.currency ?? "Unknown";
      const rate = fxRateToUsd(quote?.currency); // → USD base; 0 if FX unavailable
      const marketValue = price * holding.shares * rate;
      const costValue = holding.costBasis * holding.shares * rate;
      return {
        id: holding.id,
        symbol: holding.symbol,
        ccy,
        mktValue: marketValue,
        costValue,
        dayPL: prevClose ? (price - prevClose) * holding.shares * rate : 0,
        totalPL: marketValue - costValue,
        totalPLPct: costValue ? ((marketValue - costValue) / costValue) * 100 : 0,
      };
    }), {
      events: events.data?.events ?? [],
      calendarRows: cat?.rows ?? [],
      // Home now FX-normalizes to USD, so weights/sector mix are trustworthy.
      fxConverted: true,
      sectorBySymbol: (() => {
        const profileMap = (portfolioProfiles.data ?? {}) as Record<string, { sector?: string }>;
        return Object.fromEntries(Object.entries(profileMap).map(([k, v]) => [k, v.sector]));
      })(),
      marketCapBySymbol: portfolioMarketCaps.data,
    });
  }, [cat, events.data, portfolio.holdings, portfolioQuotes.data, portfolioProfiles.data, portfolioMarketCaps.data, fxRateToUsd]);
  const portfolioCurrencies = portfolioExposure.currencyExposure.map((c) => c.currency).filter((c) => c !== "Unknown");
  const homeSector = portfolioExposure.composition.sector;
  // Home FX-normalizes to USD, so weights are reliable; a holding whose FX rate
  // hasn't loaded simply stays unpriced (handled via priced-count states). The
  // value-derived fallbacks below remain as a defensive guard.
  const homeWeightsReliable = portfolioExposure.weightsReliable;
  const showHomeSector = portfolioExposure.connected && homeWeightsReliable && !!homeSector.topBucket;

  return (
    <>
      <MooboardBootLayer />
      <div className="relative mx-auto w-full max-w-screen-2xl px-4 pb-14 pt-4 sm:px-6 sm:pb-12 lg:pt-7">
      {/* Soft radial stage light — scene depth behind the floating modules. */}
      <span aria-hidden className="cockpit-stage-glow pointer-events-none absolute inset-x-0 top-0 z-0 h-[460px]" />
      {/* Hero */}
      <section className="relative z-[1] mb-4 sm:mb-5">
        <div className="relative">
          <span className="mb-2 flex items-center gap-1.5 text-label uppercase tracking-[0.18em] text-text-faint">
            <span aria-hidden className="cockpit-dot size-1.5 rounded-full bg-accent" />
            Mooboard · PM Lens cockpit
          </span>
          <h1 className="text-[26px] font-bold leading-tight tracking-tight text-text sm:text-[28px]">
            Private by default.
            {/* Break onto its own line on mobile; one line on sm+. */}
            <span className="block sm:inline"> Personal by design.</span>
          </h1>
          <span aria-hidden className="mt-2 block h-px w-24 bg-gradient-to-r from-accent to-transparent" />
          <p className="mt-2.5 max-w-2xl text-pretty text-sm text-text-dim">
            A local-first market cockpit for macro, equities, crypto, and biopharma signals.
          </p>
          <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-border bg-panel/60 px-2.5 py-1 text-data text-text-faint">
            <span aria-hidden className="size-1.5 rounded-full bg-accent" />
            <span className="sm:hidden">Stored locally in this browser.</span>
            <span className="hidden sm:inline">Watchlists, layouts, and preferences are stored locally in this browser.</span>
          </p>
        </div>
      </section>

      {/* Trial changes — passive glance signal, promoted ABOVE the command deck
          so it's visible on home load without scrolling (the whole point of the
          feature). READ-ONLY on home: shows already-banked changes, never
          triggers a detection pass on mount; "Check now" is user-driven. Honest
          states: no-pins / changes / all-clear / stale / couldn't-check (never a
          false all-clear). */}
      {/* One line across every banked lane: what moved between this visit and
          the last. Lanes that couldn't be checked are named, never summed as 0. */}
      <SinceLastLookTile onOpen={(p) => go(p)} className="relative z-[1] mb-3" />

      <HomeTrialChangeTile onOpen={() => go("/biopharma?changes=open")} className="relative z-[1] mb-3" />

      {/* Holdings × universe changes — "trials in your names." The cross happens
          entirely client-side (holdings from localStorage ∩ the universe feed);
          held tickers never leave the browser. Honest states: not-hydrated /
          no-holdings / loading / couldn't-check / no-matches / matches. */}
      <HoldingsChangeTile onOpen={() => go("/biopharma/universe")} className="relative z-[1] mb-3" />

      {/* Macro/regime changes — banked daily bucket flips (risk-on/off, vol band,
          rate direction), never raw prices. Cron-sourced; honest states. */}
      <RegimeChangeTile className="relative z-[1] mb-3" />

      {/* Watchlist signals — earnings approaching / fresh beat-miss / sharp
          session moves on the names the user tracks (holdings ∪ ACTIVE equity
          list; inactive lists never go on the wire). Earnings window is
          fetched symbol-agnostically; quotes reuse the first-party batch
          endpoint the portfolio/watchlist panes already send these names to.
          Rows click through to the equity chart. Honest states. */}
      <WatchlistSignalsTile
        onSelect={(sym) => go(homeMarketRoute("equity", sym))}
        className="relative z-[1] mb-3"
      />

      {/* ── Mooboard Command Deck ────────────────────────────────────────────
          Central Helix Core anchor (col 2, two rows tall), Equity/Crypto on the
          left rail, Biopharma/Catalysts on the right rail, Exposure dock across
          the bottom. DOM order is the mobile stack order (Core → Biopharma →
          Equity → Crypto → Catalysts → Exposure); `order-*` + explicit
          col/row-start re-form the deck at xl. */}
      <div className="relative z-[1] grid grid-cols-1 gap-3 xl:grid-cols-3 xl:items-stretch">
        {/* Central — Helix Core / Market Vitals HUD (the visual anchor). */}
        <MonitorCard
          title="PM Lens"
          accent="accent"
          cta="Market Heatmap"
          onOpen={() => go("/heatmap")}
          badge={<MonitorBadge tone="muted">Local-first · Source-backed</MonitorBadge>}
          className="order-1 min-h-[460px] xl:order-none xl:col-start-2 xl:row-start-1 xl:row-span-2"
        >
          <div className="flex h-full flex-col">
            {/* Progressive-enhancement 3D Helix Core. Data fetching stays in Home;
                the WebGL scene only receives small source-backed visual props. */}
            {loadHelixScene ? <HomeHelixScene vitals={helixVitals} /> : <HomeHelixFallback />}
            <WaveformDivider className="cockpit-glow-pulse mt-1" />
            <div className="mx-auto mt-2 w-full max-w-md rounded-xl border border-accent/15 bg-accent/[0.035] px-3 py-2 text-center">
              <p className="flex items-center justify-center gap-1.5 text-label uppercase tracking-[0.14em] text-accent/90">
                <span aria-hidden className="size-1.5 rounded-full bg-accent" />
                {vitals.data ? marketVitalsSummary.statusLabel : "Market vitals"}
              </p>
              <p className="mt-1 text-xs leading-snug text-text">
                {vitals.data ? marketVitalsSummary.primaryLine : "Loading source-backed market vitals…"}
              </p>
              {vitals.data && (
                <p className="mt-1 text-label leading-snug text-text-faint">
                  {marketVitalsSummary.driverLine} · {marketVitalsSummary.defensiveLine}
                </p>
              )}
              <div className="mt-1.5 flex flex-wrap justify-center gap-1">
                {(vitals.data ? marketVitalsSummary.chips : ["Source pending"]).map((chip) => (
                  <span key={chip} className="rounded-full border border-border/70 bg-bg/40 px-1.5 py-px text-meta text-text-faint">
                    {chip}
                  </span>
                ))}
              </div>
            </div>
            {/* PM Lens summary, integrated into the core. */}
            <div className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-label text-text-faint">
              <span className="text-text-faint">{sourceLabel(vitals.data)}</span>
              <span>Tracked assets <b className="num font-semibold text-text">{trackedTotal || "—"}</b></span>
              <span>Biopharma <b className="num font-semibold text-text">{bioToday}</b> new today</span>
              <span>Catalysts <b className="num font-semibold text-text">{cat ? catalystDeck?.next30 ?? 0 : "—"}</b> next 30d</span>
            </div>
          </div>
        </MonitorCard>

        {/* Equity — left rail (top) */}
        <WatchlistMonitor
          title="Equity"
          accent="up"
          assetClass="equity"
          cta="Equity"
          onOpen={() => go(homeMarketRoute("equity", null))}
          loaded={eq.loaded}
          symbols={eqPreviewSymbols}
          freshnessLabel={eq.symbols.length ? `${eq.symbols.length} tracked` : "Featured preview"}
          quotes={eqQuotes.data}
          demo={eqQuotes.data?.some((q) => q.venue === "Demo")}
          emptyHint="No equity names yet. Search a ticker to build your local setup."
          className="order-3 xl:order-none xl:col-start-1 xl:row-start-1"
        />

        {/* Crypto — left rail (bottom) */}
        <WatchlistMonitor
          title="Crypto"
          accent="accent"
          assetClass="crypto"
          cta="Crypto"
          onOpen={() => go(homeMarketRoute("crypto", null))}
          loaded={cx.loaded}
          symbols={cxPreviewSymbols}
          freshnessLabel={cx.symbols.length ? `${cx.symbols.length} tracked` : "Featured preview"}
          quotes={cxQuotes.data}
          demo={cxQuotes.data?.some((q) => q.venue === "Demo")}
          emptyHint="No crypto names yet. Search a coin to track it."
          className="order-4 xl:order-none xl:col-start-1 xl:row-start-2"
        />

        {/* Biopharma Tape — right rail (top) */}
        <MonitorCard
          title="Biopharma Tape"
          accent="accent-3"
          cta="Biopharma"
          ctaVerb="Enter"
          onOpen={() => go(homeBiopharmaTapeRoute(null))}
          motif={<MoleculeMotif />}
          className="order-2 xl:order-none xl:col-start-3 xl:row-start-1"
          badge={
            events.data?.mode === "demo" ? <MonitorBadge tone="demo">Demo</MonitorBadge> : undefined
          }
          freshness={events.data ? `Latest check · ${agoLabel(events.data.updatedAt)}` : "Loading"}
        >
          {!events.data ? (
            <MonitorEmpty>Loading biopharma tape…</MonitorEmpty>
          ) : events.data.events.length === 0 ? (
            <MonitorEmpty>No biopharma events in the current window.</MonitorEmpty>
          ) : (
            <div className="flex h-full flex-col gap-2">
              <div className="rounded-xl border border-accent-3/15 bg-accent-3/[0.04] px-2.5 py-2">
                <p className="flex items-center gap-1.5 text-label uppercase tracking-[0.14em] text-accent-3/90">
                  <span aria-hidden className="size-1.5 rounded-full bg-accent-3" />
                  {bioTape?.statusLabel ?? "Tape check"}
                </p>
                <p className="mt-1 text-xs leading-snug text-text">
                  {bioTape?.primaryLine ?? "Checking source-backed biopharma updates…"}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {(bioTape?.chips ?? ["Source pending"]).map((chip) => (
                    <span key={chip} className="rounded-full border border-border/70 bg-bg/40 px-1.5 py-px text-meta text-text-faint">
                      {chip}
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-data">
                <Stat n={bioTape?.newToday ?? 0} label="new today" />
                <Stat n={bioTape?.officialPrToday ?? 0} label="official PR" />
                <Stat n={bioTape?.regulatoryToday ?? 0} label="reg/filing" />
                <Stat n={bioTape?.timingToVerify ?? bioSnap?.calendarGradeStats.timingToVerify ?? 0} label="timing verify" />
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-label text-text-faint">
                <div className="rounded-lg border border-border/50 bg-bg/25 px-2 py-1">
                  <span className="block uppercase tracking-wider">Focus</span>
                  <span className="mt-0.5 block truncate text-data text-text">
                    {latestEvents[0]?.type ? `${latestEvents[0].type} · ${latestEvents[0].symbol}` : "No active event"}
                  </span>
                </div>
                <div className="rounded-lg border border-border/50 bg-bg/25 px-2 py-1">
                  <span className="block uppercase tracking-wider">Source mix</span>
                  <span className="mt-0.5 block truncate text-data text-text">
                    {officialTapeEvents ? `${officialTapeEvents} official item${officialTapeEvents === 1 ? "" : "s"}` : "Media-led / pending"}
                  </span>
                </div>
              </div>
              {/* Event/source log — each row leads with its source-tier badge. */}
              <ul className="mt-0.5 space-y-1.5">
                {latestEvents.map((e) => (
                  <li key={e.id} className="flex items-start gap-2 border-l border-border/50 pl-2">
                    <SourceBadge tier={e.source.tier} />
                    <div className="min-w-0">
                      <p className="truncate text-xs leading-snug text-text">{e.headline}</p>
                      <p className="truncate font-mono text-label text-text-faint">
                        {e.symbol} · {e.source.name}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </MonitorCard>

        {/* Calendar / Catalyst */}
        <MonitorCard
          title="Catalysts"
          accent="accent-2"
          cta="Catalysts"
          onOpen={() => go("/biopharma/catalyst")}
          motif={<TimelineMotif />}
          className="order-5 xl:order-none xl:col-start-3 xl:row-start-2"
          badge={
            cat ? (
              cat.mode === "demo" ? (
                <MonitorBadge tone="demo">Demo</MonitorBadge>
              ) : (
                <MonitorBadge tone="muted">{cat.personalized ? "Watchlist" : "Featured"}</MonitorBadge>
              )
            ) : undefined
          }
          freshness={cat ? `Latest check · ${agoLabel(cat.updatedAt)}` : "Loading"}
        >
          {!cat ? (
            <MonitorEmpty>Loading catalyst calendar…</MonitorEmpty>
          ) : forwardCatalystRows.length === 0 ? (
            <MonitorEmpty>No upcoming catalysts resolved yet.</MonitorEmpty>
          ) : (
            <div className="flex h-full flex-col gap-2">
              <div className="rounded-xl border border-accent-2/15 bg-accent-2/[0.04] px-2.5 py-2">
                <p className="flex items-center gap-1.5 text-label uppercase tracking-[0.14em] text-accent-2/90">
                  <span aria-hidden className="size-1.5 rounded-full bg-accent-2" />
                  {catalystDeck?.statusLabel ?? "Calendar check"}
                </p>
                <p className="mt-1 text-xs leading-snug text-text">
                  {catalystDeck?.primaryLine ?? "Checking public-source catalyst rows…"}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {(catalystDeck?.chips ?? ["Source pending"]).map((chip) => (
                    <span key={chip} className="rounded-full border border-border/70 bg-bg/40 px-1.5 py-px text-meta text-text-faint">
                      {chip}
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-data">
                <LabeledStat label="Next 30d" n={catalystDeck?.next30 ?? cat.stats.next30} />
                <LabeledStat label="Calendar-grade" n={catalystDeck?.calendarGrade ?? cat.stats.calendarGrade} />
                <LabeledStat label="Timing verify" n={catalystDeck?.timingToVerify ?? cat.stats.timingToVerify} />
              </div>
              {nextCatalyst && (
                <div className="mt-0.5 min-w-0 border-l-2 border-accent-2/50 pl-2">
                  <p className="flex items-center gap-1.5 text-label uppercase tracking-wider text-text-faint">
                    <span aria-hidden className="size-1.5 rounded-full bg-accent-2" />
                    Next
                  </p>
                  <p className="truncate text-xs leading-snug text-text">
                    {nextCatalyst.company} · {nextCatalyst.eventLabel}
                  </p>
                  <p className="truncate font-mono text-label text-text-faint">
                    {nextCatalyst.timingLabel} · {nextCatalyst.sourceStatus}
                  </p>
                </div>
              )}
            </div>
          )}
        </MonitorCard>

        {/* Exposure Lens — real holdings only; never derive portfolio exposure from watchlists. */}
        <MonitorCard
          title="Exposure Lens"
          accent="accent-3"
          cta="Portfolio"
          onOpen={() => go("/portfolio")}
          badge={<MonitorBadge tone="muted">Portfolio</MonitorBadge>}
          freshness={portfolioExposure.connected ? `${portfolioExposure.holdingCount} holding${portfolioExposure.holdingCount === 1 ? "" : "s"}` : "Not connected"}
          className="order-6 xl:order-none xl:col-start-1 xl:col-span-3 xl:row-start-3"
        >
          <div className="mx-auto flex h-full w-full max-w-6xl flex-col items-stretch gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex h-full flex-1 flex-col gap-2">
              <div>
                <p className="text-sm font-medium text-text">Your book at a glance</p>
                <p className="text-xs text-text-dim">{portfolioExposure.homeBriefLine}</p>
              </div>
              {portfolioExposure.connected ? (
                <>
                <div className="grid gap-1.5 text-label text-text-faint sm:grid-cols-5">
                  <div className="rounded-lg border border-border/50 bg-bg/25 px-2 py-1">
                    <span className="block uppercase tracking-wider">Top sector</span>
                    <span className="mt-0.5 block truncate text-data text-text">
                      {showHomeSector && homeSector.topBucket
                        ? `${homeSector.topBucket.label} · ${fmtWeightPct(homeSector.topBucket.weight * 100)}`
                        : portfolioExposure.weightsReliable ? "Pending" : "FX in Portfolio"}
                    </span>
                  </div>
                  <div className="rounded-lg border border-border/50 bg-bg/25 px-2 py-1">
                    <span className="block uppercase tracking-wider">Top holding</span>
                    <span className="mt-0.5 block text-data text-text">
                      {!portfolioExposure.topPosition
                        ? "Source pending"
                        : homeWeightsReliable
                          ? `${portfolioExposure.topPosition.symbol} · ${fmtWeightPct(portfolioExposure.topPosition.weight * 100)}`
                          : "FX in Portfolio"}
                    </span>
                  </div>
                  <div className="rounded-lg border border-border/50 bg-bg/25 px-2 py-1">
                    <span className="block uppercase tracking-wider">Day driver</span>
                    <span className="mt-0.5 block text-data text-text">
                      {portfolioExposure.largestDayDriver
                        ? homeWeightsReliable ? `${portfolioExposure.largestDayDriver.symbol} · ${bpsLabel(portfolioExposure.largestDayDriver.dayContributionBps)}` : "FX in Portfolio"
                        : "—"}
                    </span>
                  </div>
                  <div className="rounded-lg border border-border/50 bg-bg/25 px-2 py-1">
                    <span className="block uppercase tracking-wider">Currency</span>
                    <span className="mt-0.5 block text-data text-text">
                      {portfolioCurrencies.length ? portfolioCurrencies.slice(0, 2).join(" + ") : "Pending"}
                    </span>
                  </div>
                  <div className="rounded-lg border border-border/50 bg-bg/25 px-2 py-1">
                    <span className="block uppercase tracking-wider">Bio signals</span>
                    <span className="mt-0.5 block text-data text-text">
                      {portfolioExposure.biopharmaLinks.linkedHoldingCount
                        ? homeWeightsReliable
                          ? `${fmtWeightPct(portfolioExposure.biopharmaLinks.linkedWeight * 100)} · ${portfolioExposure.biopharmaLinks.catalystCount} cal`
                          : `${portfolioExposure.biopharmaLinks.linkedHoldingCount} linked · ${portfolioExposure.biopharmaLinks.catalystCount} cal`
                        : "No exact links"}
                    </span>
                  </div>
                  {portfolioExposure.riskFlags.length > 0 && (
                    <div className="sm:col-span-5 rounded-lg border border-accent-2/20 bg-accent-2/[0.035] px-2 py-1.5">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-label">
                        <span className="uppercase tracking-wider text-accent-2/90">Risk snapshot</span>
                        {portfolioExposure.riskFlags.slice(0, 3).map((flag) => (
                          <span key={flag.id} className="font-mono text-text-faint">
                            {flag.label}: <span className="text-text-dim">{flag.metric}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {portfolioExposure.biopharmaLinks.linkedHoldingCount > 0 && (
                    <div className="sm:col-span-5 rounded-lg border border-accent-3/20 bg-accent-3/[0.04] px-2 py-1.5">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-label">
                        <span className="uppercase tracking-wider text-accent-3/90">Portfolio bio overlay</span>
                        {portfolioExposure.biopharmaLinks.holdings.slice(0, 3).map((item) => (
                          <span key={item.symbol} className="font-mono text-text-faint">
                            {item.symbol}{homeWeightsReliable ? ` ${fmtWeightPct(item.weight * 100)}` : ""} · {item.tapeEvents.length} tape/{item.catalystRows.length} cal
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                {portfolioExposure.attentionQueue.length > 0 && (
                  <div className="rounded-lg border border-border/50 bg-bg/25 px-2.5 py-1.5">
                    <p className="flex items-center gap-1.5 text-meta uppercase tracking-wider text-text-faint">
                      <span aria-hidden className="size-1.5 rounded-full bg-accent-3" />
                      Attention
                    </p>
                    <ul className="mt-1 space-y-0.5">
                      {portfolioExposure.attentionQueue.slice(0, 2).map((item) => (
                        <li key={item.id} className="flex items-baseline gap-1.5 text-data">
                          <span
                            aria-hidden
                            className={`mt-1 size-1 shrink-0 rounded-full ${item.severity === "high" ? "bg-accent-3" : item.severity === "watch" ? "bg-accent-2" : "bg-text-faint"}`}
                          />
                          <span className="min-w-0 truncate">
                            <span className="font-medium text-text">{item.title}</span>
                            <span className="text-text-faint"> · {item.detail}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                </>
              ) : (
                <p className="mt-auto text-data leading-relaxed text-text-faint">
                  Designed for portfolio factor, theme, geography, and catalyst exposure. Enter positions for weighted exposure — weights are never estimated from a watchlist.
                </p>
              )}
            </div>
            {/* Slim sector-mix panel — replaces the empty radar with a real,
                source-backed breakdown when weights are trustworthy. */}
            <div className="w-full lg:w-[320px] lg:shrink-0">
              {showHomeSector ? (
                <div className="rounded-xl border border-border/60 bg-bg/30 p-3.5">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-label uppercase tracking-[0.16em] text-text-faint">Sector mix</span>
                    {homeSector.buckets.some((b) => b.key === "Unclassified") && (
                      <span className="text-meta text-text-faint">
                        {portfolioExposure.classificationCoverage.sectorClassifiedCount}/{portfolioExposure.pricedCount} matched · {fmtWeightPct(homeSector.classifiedWeight * 100)} classified
                      </span>
                    )}
                  </div>
                  <div className="flex h-3 w-full overflow-hidden rounded-full">
                    {homeSector.buckets.map((b, i) => (
                      <div
                        key={b.key}
                        title={`${b.label} ${(b.weight * 100).toFixed(1)}%`}
                        style={{ width: `${b.weight * 100}%`, background: b.residual ? RESIDUAL_COLOR : CATEGORICAL_COLORS[i % CATEGORICAL_COLORS.length] }}
                      />
                    ))}
                  </div>
                  <ul className="mt-3 space-y-1.5">
                    {homeSector.buckets.slice(0, 5).map((b, i) => (
                      <li key={b.key} className="flex items-center gap-2 text-data">
                        <span aria-hidden className="inline-block size-2.5 shrink-0 rounded-sm" style={{ background: b.residual ? RESIDUAL_COLOR : CATEGORICAL_COLORS[i % CATEGORICAL_COLORS.length] }} />
                        <span className={`min-w-0 flex-1 truncate ${b.residual ? "text-text-faint" : "text-text-dim"}`}>{b.label}</span>
                        <span className="num text-text-dim">{fmtWeightPct(b.weight * 100)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="flex h-full min-h-[120px] flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border/60 bg-bg/20 px-3 py-4 text-center">
                  <span className="text-micro uppercase tracking-[0.18em] text-text-faint">Sector mix</span>
                  <span className="text-label leading-relaxed text-text-faint">
                    {!portfolioExposure.connected
                      ? "Connect holdings to see sector composition"
                      : portfolioExposure.weightsReliable
                        ? "Sector classification pending"
                        : "Open Portfolio for FX-weighted sectors"}
                  </span>
                </div>
              )}
            </div>
          </div>
        </MonitorCard>
      </div>
      </div>
    </>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <span className="flex items-baseline gap-1">
      <span className="num text-sm font-semibold text-text">{n}</span>
      <span className="text-text-faint">{label}</span>
    </span>
  );
}

/** Source-tier badge for the biopharma event log — short label + tier colour so
 * official/regulatory sources stand out from media. Reads the real source tier. */
function SourceBadge({ tier }: { tier: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    "official-pr": { label: "PR", cls: "border-up/40 text-up" },
    "regulatory-filing": { label: "REG", cls: "border-accent-2/50 text-accent-2" },
    conference: { label: "CONF", cls: "border-accent/40 text-accent" },
    "reputable-media": { label: "MEDIA", cls: "border-border text-text-faint" },
    unverified: { label: "UNV", cls: "border-border text-text-faint" },
  };
  const m = map[tier] ?? { label: "SRC", cls: "border-border text-text-faint" };
  return (
    <span className={`mt-0.5 shrink-0 rounded border px-1 py-px font-mono text-micro font-semibold uppercase tracking-wider ${m.cls}`}>
      {m.label}
    </span>
  );
}

/** Label-first metric (e.g. "Next 30d 21") for cards where the basis of the
 * number needs to read clearly before the value. */
function LabeledStat({ label, n }: { label: string; n: number }) {
  return (
    <span className="flex items-baseline gap-1">
      <span className="text-text-faint">{label}</span>
      <span className="num text-sm font-semibold text-text">{n}</span>
    </span>
  );
}

/** Equity/Crypto monitor: top movers from the user's local watchlist. */
function WatchlistMonitor({
  title,
  accent,
  assetClass,
  cta,
  onOpen,
  loaded,
  symbols,
  freshnessLabel,
  quotes,
  demo,
  emptyHint,
  className,
}: {
  title: string;
  accent: MonitorAccent;
  assetClass: "equity" | "crypto";
  cta: string;
  onOpen: (symbol?: string) => void;
  loaded: boolean;
  symbols: string[];
  freshnessLabel?: string;
  quotes: Quote[] | undefined;
  demo?: boolean;
  emptyHint: string;
  className?: string;
}) {
  const preview = useMemo(
    () => summarizeWatchlistPreview(symbols, quotes, { assetClass }),
    [assetClass, symbols, quotes],
  );

  return (
    <MonitorCard
      title={title}
      accent={accent}
      cta={cta}
      ctaVerb="Open"
      onOpen={() => onOpen()}
      className={className}
      badge={demo ? <MonitorBadge tone="demo">Demo</MonitorBadge> : undefined}
      freshness={loaded && symbols.length ? freshnessLabel ?? `${symbols.length} tracked` : undefined}
    >
      {!loaded ? (
        <MonitorEmpty>Loading…</MonitorEmpty>
      ) : symbols.length === 0 ? (
        <MonitorEmpty>{emptyHint}</MonitorEmpty>
      ) : (
        <div className="flex h-full flex-col gap-2">
          <div className="rounded-xl border border-[color-mix(in_srgb,var(--card-accent)_22%,transparent)] bg-[color-mix(in_srgb,var(--card-accent)_6%,transparent)] px-2.5 py-2">
            <p className="flex items-center gap-1.5 text-label uppercase tracking-[0.14em] text-[var(--card-accent)]">
              <span aria-hidden className="size-1.5 rounded-full bg-[var(--card-accent)]" />
              {preview.statusLabel}
            </p>
            <p className="mt-1 text-xs leading-snug text-text">{preview.primaryLine}</p>
            <p className="mt-0.5 truncate text-label text-text-faint">{preview.focusLine}</p>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {preview.chips.map((chip) => (
                <span key={chip} className="rounded-full border border-border/70 bg-bg/40 px-1.5 py-px text-meta text-text-faint">
                  {chip}
                </span>
              ))}
            </div>
          </div>
          {/* Up/down counters as status chips. */}
          <div className="flex items-center gap-1.5 text-label">
            <span className="rounded border border-up/30 px-1.5 py-px font-semibold text-up">▲ {preview.advancers}</span>
            <span className="rounded border border-down/30 px-1.5 py-px font-semibold text-down">▼ {preview.decliners}</span>
            <span className="text-text-faint">{preview.tracked} names</span>
          </div>
          {/* Compact ticker-terminal rows. */}
          <ul className="space-y-0.5 font-mono">
            {preview.rows.map((r) => (
              <li
                key={r.symbol}
                className="flex items-baseline justify-between gap-2 border-b border-border/30 py-0.5 text-data last:border-b-0"
              >
                <span className="flex min-w-0 items-baseline gap-1 truncate">
                  <span aria-hidden className="text-[var(--card-accent)] opacity-70">▸</span>
                  {r.roleLabel && (
                    <span className="rounded border border-border/60 px-1 py-px text-micro uppercase tracking-wider text-text-faint">
                      {r.roleLabel}
                    </span>
                  )}
                  <span className="truncate text-text">{r.label}</span>
                </span>
                <span className="flex shrink-0 items-baseline gap-2">
                  <span className="num text-text-dim">{r.price != null ? fmtPrice(r.price) : "—"}</span>
                  <span className={`num ${pctClass(r.changePct ?? undefined)}`}>{pctLabel(r.changePct ?? undefined)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </MonitorCard>
  );
}
