"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  useBiopharmaCatalysts,
  useBiopharmaEvents,
  useQuotes,
} from "@/lib/hooks";
import { useWatchlists } from "@/lib/useWatchlists";
import { buildPMLensSnapshot } from "@/lib/biopharma/pmLens";
import { fmtPair, fmtPrice } from "@/lib/format";
import type { Quote } from "@/lib/types";
import { MonitorBadge, MonitorCard, MonitorEmpty } from "./MonitorCard";

// Macro vitals — same live Yahoo set as the tape, the index level / yield / DXY.
const VITALS: { symbol: string; label: string; kind: "index" | "yield" | "fx" }[] = [
  { symbol: "^GSPC", label: "S&P 500", kind: "index" },
  { symbol: "^IXIC", label: "NASDAQ", kind: "index" },
  { symbol: "^DJI", label: "DOW", kind: "index" },
  { symbol: "^VIX", label: "VIX", kind: "index" },
  { symbol: "^TNX", label: "US 10Y", kind: "yield" },
  { symbol: "DX-Y.NYB", label: "DXY", kind: "fx" },
];
const VITAL_SYMBOLS = VITALS.map((v) => v.symbol);

function pctClass(n: number | undefined): string {
  if (n == null || n === 0) return "text-text-dim";
  return n > 0 ? "text-up" : "text-down";
}
function pctLabel(n: number | undefined): string {
  if (n == null || Number.isNaN(n)) return "—";
  return `${n > 0 ? "+" : ""}${n.toFixed(2)}%`;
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

function quoteName(q: Quote | undefined, symbol: string): string {
  return q?.name?.trim() || fmtPair(symbol);
}

export function PMLensHome() {
  const router = useRouter();
  const eq = useWatchlists("equity");
  const cx = useWatchlists("crypto");
  const cm = useWatchlists("commodity");
  const bio = useWatchlists("biopharma");

  const vitals = useQuotes(VITAL_SYMBOLS);
  const eqQuotes = useQuotes(eq.symbols);
  const cxQuotes = useQuotes(cx.symbols);
  const events = useBiopharmaEvents();
  const catalysts = useBiopharmaCatalysts(bio.symbols);

  const go = (path: string) => router.push(path);

  // ---- Derived, source-backed numbers (no fabrication) -------------------
  const vitalsBySymbol = useMemo(() => {
    const m = new Map<string, Quote>();
    for (const q of vitals.data ?? []) m.set(q.symbol, q);
    return m;
  }, [vitals.data]);
  const spx = vitalsBySymbol.get("^GSPC");

  const bioSnap = useMemo(
    () => (events.data ? buildPMLensSnapshot(events.data.events, Date.now()) : null),
    [events.data],
  );
  const bioToday = useMemo(() => {
    if (!events.data) return 0;
    const cut = Date.now() / 1000 - 86400;
    return events.data.events.filter((e) => e.source.datetime >= cut).length;
  }, [events.data]);
  const latestEvents = useMemo(
    () =>
      [...(events.data?.events ?? [])]
        .sort((a, b) => b.source.datetime - a.source.datetime)
        .slice(0, 2),
    [events.data],
  );

  const cat = catalysts.data;
  const nextCatalyst = useMemo(() => {
    if (!cat) return null;
    return (
      [...cat.rows]
        .filter((r) => r.timingStartMs != null)
        .sort((a, b) => (a.timingStartMs ?? Infinity) - (b.timingStartMs ?? Infinity))[0] ??
      cat.rows[0] ??
      null
    );
  }, [cat]);

  const composition = [
    { label: "Equity", n: eq.symbols.length, accent: "var(--up)" },
    { label: "Crypto", n: cx.symbols.length, accent: "var(--accent-3)" },
    { label: "Commodities", n: cm.symbols.length, accent: "var(--accent-2)" },
    { label: "Biopharma", n: bio.symbols.length, accent: "var(--accent)" },
  ];
  const trackedTotal = composition.reduce((s, c) => s + c.n, 0);

  return (
    <div className="mx-auto w-full max-w-screen-2xl px-4 py-5 sm:px-6 lg:py-7">
      {/* Hero */}
      <section className="mb-5">
        <h1 className="text-2xl font-bold tracking-tight text-text sm:text-[28px]">
          Private by default. Personal by design.
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm text-text-dim">
          A local-first market cockpit for macro, equities, crypto, and biopharma signals.
        </p>
        <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-border bg-panel/60 px-2.5 py-1 text-[11px] text-text-faint">
          <span aria-hidden className="size-1.5 rounded-full bg-accent" />
          Watchlists, layouts, and preferences are stored locally in this browser.
        </p>
      </section>

      {/* PM Lens Summary — factual status strip, derived only from live data */}
      <section
        aria-label="PM Lens summary"
        className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-border bg-panel/60 px-4 py-3 backdrop-blur"
      >
        <SummaryStat label="S&P 500" value={pctLabel(spx?.changePct)} valueClass={pctClass(spx?.changePct)} />
        <SummaryStat label="Tracked" value={trackedTotal ? `${trackedTotal} names` : "—"} />
        <SummaryStat
          label="Biopharma"
          value={events.data ? `${bioToday} new today · ${events.data.events.length} in ${events.data.window}` : "—"}
        />
        <SummaryStat label="Catalysts" value={cat ? `${cat.stats.next30} in 30d` : "—"} />
        <span className="ml-auto text-[10px] uppercase tracking-wider text-text-faint">
          Source-backed · honest empty states
        </span>
      </section>

      {/* Monitor wall */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {/* Market Vitals — wide hero monitor */}
        <MonitorCard
          title="Market Vitals"
          accent="accent"
          cta="Heatmap"
          onOpen={() => go("/heatmap")}
          freshness={vitals.data ? "Live · Yahoo" : "Loading"}
          className="sm:col-span-2 xl:col-span-2"
        >
          {vitals.data ? (
            <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 sm:grid-cols-3">
              {VITALS.map((v) => {
                const q = vitalsBySymbol.get(v.symbol);
                return (
                  <div key={v.symbol} className="flex items-baseline justify-between gap-2 border-b border-border/40 py-0.5">
                    <span className="text-[11px] text-text-dim">{v.label}</span>
                    <span className="flex items-baseline gap-1.5">
                      <span className="num text-xs text-text">{q ? vitalValue(v.kind, q.price) : "—"}</span>
                      <span className={`num text-[11px] ${pctClass(q?.changePct)}`}>{pctLabel(q?.changePct)}</span>
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <MonitorEmpty>Loading market vitals…</MonitorEmpty>
          )}
        </MonitorCard>

        {/* Equity */}
        <WatchlistMonitor
          title="Equity"
          accent="up"
          cta="Equity"
          onOpen={() => go("/equity")}
          loaded={eq.loaded}
          symbols={eq.symbols}
          quotes={eqQuotes.data}
          emptyHint="No equity names yet. Search a ticker to build your watchlist."
        />

        {/* Crypto */}
        <WatchlistMonitor
          title="Crypto"
          accent="accent-3"
          cta="Crypto"
          onOpen={() => go("/crypto")}
          loaded={cx.loaded}
          symbols={cx.symbols}
          quotes={cxQuotes.data}
          emptyHint="No crypto names yet. Search a coin to track it."
        />

        {/* Timely Biopharma Tape */}
        <MonitorCard
          title="Biopharma Tape"
          accent="accent-2"
          cta="Biopharma"
          onOpen={() => go("/biopharma")}
          badge={
            events.data ? (
              <MonitorBadge tone={events.data.mode === "demo" ? "demo" : "live"}>
                {events.data.mode === "demo" ? "Demo" : "Live"}
              </MonitorBadge>
            ) : undefined
          }
          freshness={events.data ? `Updated ${agoLabel(events.data.updatedAt)}` : "Loading"}
        >
          {!events.data ? (
            <MonitorEmpty>Loading biopharma tape…</MonitorEmpty>
          ) : events.data.events.length === 0 ? (
            <MonitorEmpty>No biopharma events in the current window.</MonitorEmpty>
          ) : (
            <div className="flex h-full flex-col gap-2">
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
                <Stat n={bioToday} label="new today" />
                <Stat n={bioSnap?.officialAnchors ?? 0} label="official" />
                <Stat n={events.data.events.length} label={`in ${events.data.window}`} />
              </div>
              <ul className="mt-0.5 space-y-1.5">
                {latestEvents.map((e) => (
                  <li key={e.id} className="min-w-0">
                    <p className="truncate text-[12px] leading-snug text-text">{e.headline}</p>
                    <p className="truncate text-[10px] text-text-faint">
                      {e.symbol} · {e.source.name}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </MonitorCard>

        {/* Calendar / Catalyst */}
        <MonitorCard
          title="Catalysts"
          accent="accent"
          cta="Catalysts"
          onOpen={() => go("/biopharma/catalyst")}
          badge={
            cat ? (
              cat.mode === "demo" ? (
                <MonitorBadge tone="demo">Demo</MonitorBadge>
              ) : (
                <MonitorBadge tone="muted">{cat.personalized ? "Watchlist" : "Featured"}</MonitorBadge>
              )
            ) : undefined
          }
          freshness={cat ? `Updated ${agoLabel(cat.updatedAt)}` : "Loading"}
        >
          {!cat ? (
            <MonitorEmpty>Loading catalyst calendar…</MonitorEmpty>
          ) : cat.rows.length === 0 ? (
            <MonitorEmpty>No upcoming catalysts resolved yet.</MonitorEmpty>
          ) : (
            <div className="flex h-full flex-col gap-2">
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
                <Stat n={cat.stats.next30} label="in 30d" />
                <Stat n={cat.stats.highPriority} label="high priority" />
                <Stat n={cat.stats.timingToVerify} label="to verify" />
              </div>
              {nextCatalyst && (
                <div className="mt-0.5 min-w-0">
                  <p className="text-[10px] uppercase tracking-wider text-text-faint">Next</p>
                  <p className="truncate text-[12px] leading-snug text-text">
                    {nextCatalyst.company} · {nextCatalyst.eventLabel}
                  </p>
                  <p className="truncate text-[10px] text-text-faint">
                    {nextCatalyst.timingLabel} · {nextCatalyst.sourceStatus}
                  </p>
                </div>
              )}
            </div>
          )}
        </MonitorCard>

        {/* Exposure Lens — honest placeholder (Phase 3 factor engine pending) */}
        <MonitorCard
          title="Exposure Lens"
          accent="accent-3"
          cta="Portfolio"
          onOpen={() => go("/portfolio")}
          badge={<MonitorBadge tone="muted">Watchlist-based</MonitorBadge>}
          freshness="Not position-weighted"
          className="sm:col-span-2 xl:col-span-3"
        >
          {trackedTotal === 0 ? (
            <MonitorEmpty>
              No watchlists yet — add names and your exposure composition will appear here.
            </MonitorEmpty>
          ) : (
            <div className="flex h-full flex-col gap-3">
              <div className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">
                {composition.map((c) => (
                  <div key={c.label} className="min-w-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[11px] text-text-dim">{c.label}</span>
                      <span className="num text-xs text-text">{c.n}</span>
                    </div>
                    <div className="mt-1 h-1 overflow-hidden rounded-full bg-border/60">
                      <span
                        className="block h-full rounded-full"
                        style={{
                          width: `${trackedTotal ? Math.round((c.n / trackedTotal) * 100) : 0}%`,
                          background: c.accent,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-auto text-[10px] leading-relaxed text-text-faint">
                Composition is watchlist-count based. Factor, geography, and modality exposure are a
                later pass — shown only when source-backed, never estimated.
              </p>
            </div>
          )}
        </MonitorCard>
      </div>
    </div>
  );
}

function SummaryStat({ label, value, valueClass }: { label: string; value: string; valueClass?: string }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <span className="text-[10px] uppercase tracking-wider text-text-faint">{label}</span>
      <span className={`num text-xs font-medium ${valueClass ?? "text-text"}`}>{value}</span>
    </div>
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

/** Equity/Crypto monitor: top movers from the user's local watchlist. */
function WatchlistMonitor({
  title,
  accent,
  cta,
  onOpen,
  loaded,
  symbols,
  quotes,
  emptyHint,
}: {
  title: string;
  accent: "up" | "accent-3";
  cta: string;
  onOpen: () => void;
  loaded: boolean;
  symbols: string[];
  quotes: Quote[] | undefined;
  emptyHint: string;
}) {
  const rows = useMemo(() => {
    const m = new Map((quotes ?? []).map((q) => [q.symbol, q]));
    return symbols.map((s) => ({ symbol: s, q: m.get(s) }));
  }, [symbols, quotes]);
  const withPct = rows.filter((r) => r.q && Number.isFinite(r.q.changePct));
  const adv = withPct.filter((r) => (r.q!.changePct ?? 0) > 0).length;
  const dec = withPct.filter((r) => (r.q!.changePct ?? 0) < 0).length;
  const leaders = [...withPct].sort((a, b) => Math.abs(b.q!.changePct) - Math.abs(a.q!.changePct)).slice(0, 3);

  return (
    <MonitorCard
      title={title}
      accent={accent}
      cta={cta}
      onOpen={onOpen}
      freshness={loaded && symbols.length ? `${symbols.length} tracked` : undefined}
    >
      {!loaded ? (
        <MonitorEmpty>Loading…</MonitorEmpty>
      ) : symbols.length === 0 ? (
        <MonitorEmpty>{emptyHint}</MonitorEmpty>
      ) : (
        <div className="flex h-full flex-col gap-2">
          <div className="flex gap-3 text-[11px]">
            <span className="text-up">▲ {adv}</span>
            <span className="text-down">▼ {dec}</span>
            <span className="text-text-faint">{symbols.length} names</span>
          </div>
          <ul className="space-y-1">
            {leaders.map((r) => (
              <li key={r.symbol} className="flex items-baseline justify-between gap-2">
                <span className="truncate text-[12px] text-text">{quoteName(r.q, r.symbol)}</span>
                <span className="flex shrink-0 items-baseline gap-1.5">
                  <span className="num text-[11px] text-text-dim">{r.q ? fmtPrice(r.q.price) : "—"}</span>
                  <span className={`num text-[11px] ${pctClass(r.q?.changePct)}`}>{pctLabel(r.q?.changePct)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </MonitorCard>
  );
}
