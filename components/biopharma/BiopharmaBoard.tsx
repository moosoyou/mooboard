"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useBiopharmaCapitalFlow, useBiopharmaCatalysts, useBiopharmaEvents } from "@/lib/hooks";
import { useWatchlists } from "@/lib/useWatchlists";
import { useBiopharmaScope } from "@/lib/biopharma/useBiopharmaScope";
import type { CapitalFlowWindow } from "@/lib/biopharma/capitalFlowTypes";
import type { BiopharmaEvent } from "@/lib/biopharma/types";
import { BIOPHARMA_FILTERS as FILTERS, parseBiopharmaRoute, pathForBiopharmaTab, type BiopharmaFilter as Filter } from "@/lib/biopharma/routeState";
import { FRESH_HOURS } from "@/lib/biopharma/sourceRelevance";
import { BiopharmaPMLens } from "./BiopharmaPMLens";
import { CapitalFlow } from "./CapitalFlow";
import { CatalystCalendar } from "./CatalystCalendar";
import { GuidelineMaps } from "./GuidelineMaps";
import { BiopharmaPipeline } from "./BiopharmaPipeline";
import { RegulatoryDecisions } from "./RegulatoryDecisions";
import { ConferenceStrip } from "./ConferenceStrip";
import { EventCard } from "./EventCard";
import { EventDrawer } from "./EventDrawer";
import { RegimeStrip } from "@/components/RegimeStrip";
import { TrialChangePanel } from "./trialChange/TrialChangePanel";
import { UniverseEditor } from "@/components/biopharma/UniverseEditor";
import { UniverseChangeFeed } from "./trialChange/UniverseChangeFeed";

function ago(ms: number): string {
  const s = Math.floor((Date.now() - ms) / 1000);
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  return `${Math.floor(m / 60)}h ago`;
}

export function BiopharmaBoard() {
  const router = useRouter();
  const pathname = usePathname();
  const route = parseBiopharmaRoute(pathname);
  const filter = route.filter;
  const capitalFlowWindow: CapitalFlowWindow = route.window ?? "90d";
  // Use Next router for sub-state URL changes instead of raw history.* so
  // usePathname, route cache, scroll restoration, and hydration stay in sync.
  const changeFilter = (f: Filter) => router.push(pathForBiopharmaTab(f), { scroll: false });
  const changeWindow = (w: CapitalFlowWindow) => router.replace(`/biopharma/capital-flow/${w}`, { scroll: false });

  const { data, isLoading, isError, dataUpdatedAt } = useBiopharmaEvents();
  // The catalyst calendar is driven by a dedicated, user-curated Biopharma
  // watchlist (edit it in the Catalyst or Universe tab) — global, not a fixed
  // preset. Empty → featured large-cap fallback handled server-side. Editing
  // the list re-keys the query below, so clinical data auto-refetches.
  const bioWatch = useWatchlists("biopharma");
  const watchlistSymbols = bioWatch.symbols;
  // One scope for the whole board. Catalyst and Pipeline always follow the
  // list; the event feed, Capital Flow, Regulatory and the Universe feed follow
  // it when this says "mine". Persisted, so it is a setting, not a filter that
  // resets on every tab.
  const [scope, setScope] = useBiopharmaScope();
  const mineSet = useMemo(() => new Set(watchlistSymbols.map((x) => x.trim().toUpperCase())), [watchlistSymbols]);
  const scopedMine = scope === "mine" && mineSet.size > 0;
  // `?symbol=` drilldown (e.g. from a portfolio bio-linked holding). Read from
  // the URL post-mount to avoid any static-prerender/Suspense coupling; exact,
  // normalized ticker only — never fuzzy/company-name matched. Re-read when the
  // subtab path changes so leaving the catalyst tab clears the focus.
  const [focusSymbol, setFocusSymbol] = useState<string | null>(null);
  useEffect(() => {
    if (typeof window === "undefined" || route.filter !== "catalyst") {
      setFocusSymbol(null);
      return;
    }
    const raw = new URLSearchParams(window.location.search).get("symbol");
    setFocusSymbol(raw ? raw.trim().toUpperCase() : null);
  }, [pathname, route.filter]);
  // Append the focused symbol to the fetch so its rows resolve even when it is
  // not in the biopharma watchlist (non-destructive — not added to the list).
  const catalystFetchSymbols = useMemo(
    () => (focusSymbol ? [...new Set([...watchlistSymbols, focusSymbol])] : watchlistSymbols),
    [watchlistSymbols, focusSymbol],
  );
  const {
    data: catalystCalendar,
    isLoading: isCatalystLoading,
    isError: isCatalystError,
  } = useBiopharmaCatalysts(catalystFetchSymbols);
  const {
    data: capitalFlow,
    isLoading: isCapitalFlowLoading,
    isError: isCapitalFlowError,
  } = useBiopharmaCapitalFlow(capitalFlowWindow);
  const [selected, setSelected] = useState<BiopharmaEvent | null>(null);

  // Re-render every 30s so the "Updated Xm ago" label stays current.
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  const allEvents = data?.events ?? [];
  // Scoped events feed every count and list below, so a tab badge and its list
  // can never disagree about what "mine" contains.
  const events = useMemo(
    () => (scopedMine ? allEvents.filter((e) => mineSet.has(e.symbol.trim().toUpperCase())) : allEvents),
    [allEvents, scopedMine, mineSet],
  );
  const mode = data?.mode;
  const updatedAt = data?.updatedAt ?? dataUpdatedAt;
  // React Query keeps the last good data on a background refetch error.
  const usingCached = isError && events.length > 0;
  const catalystCount = catalystCalendar?.rows.length ?? 0;
  const capitalFlowCount = capitalFlow?.deals.length ?? 0;

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: events.length, catalyst: catalystCount, "capital-flow": capitalFlowCount };
    for (const e of events) {
      if (e.type === "catalyst") continue;
      c[e.type] = (c[e.type] ?? 0) + 1;
    }
    return c;
  }, [events, catalystCount, capitalFlowCount]);

  const visible = useMemo(
    () => (filter === "all" || filter === "capital-flow" ? events : events.filter((e) => e.type === filter)),
    [events, filter],
  );

  // Split into a fresh zone (≤72h) and an "Earlier this week" zone; each keeps
  // the engine's relevance+recency order.
  const { fresh, earlier } = useMemo(() => {
    const nowSec = Date.now() / 1000;
    const fresh: BiopharmaEvent[] = [];
    const earlier: BiopharmaEvent[] = [];
    for (const e of visible) {
      ((nowSec - e.source.datetime) / 3600 <= FRESH_HOURS ? fresh : earlier).push(e);
    }
    return { fresh, earlier };
  }, [visible]);

  return (
    // SnapshotStoreProvider is now hoisted to Dashboard so the home cockpit can
    // read banked changes too; the panel below consumes it from that ancestor.
    <div className="flex h-full flex-col overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border px-4 py-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="text-label font-semibold uppercase tracking-wider text-text-dim">
            Biopharma
          </span>
          <span className="text-label uppercase tracking-wider text-text-faint">
            · specialist lens
          </span>
          {/* Freshness — compact, dashboard-native */}
          <span className="flex items-center gap-1.5 text-label uppercase tracking-wider text-text-faint">
            {mode === "demo" ? (
              <span>· Demo · sample events</span>
            ) : usingCached ? (
              <span className="normal-case text-down/80">
                · Using cached feed · updated {ago(updatedAt)}
              </span>
            ) : isLoading ? (
              <span>· Updating…</span>
            ) : (
              <>
                <span>· Updated {ago(updatedAt)}</span>
                <span>· Last 7D</span>
                <span>· Source-filtered</span>
              </>
            )}
          </span>
          {/* Scope — a control, not just a label. Catalyst & Pipeline always
              follow the list (nothing to toggle); everywhere else, Global is the
              curated universe and Mine is the user's names. */}
          {(() => {
            const watchlistScoped = filter === "catalyst" || filter === "pipeline";
            const trackedN = bioWatch.symbols.length;
            if (watchlistScoped) {
              return (
                <span
                  title="Catalyst & Pipeline follow your Biopharma universe (edit it in the Catalyst or Universe tab). Empty list → featured large-caps."
                  className="rounded border border-border px-1.5 py-0.5 text-meta font-medium uppercase tracking-wider text-text-faint"
                >
                  Scope · {trackedN > 0 ? `Mine · ${trackedN}` : "Featured"}
                </span>
              );
            }
            return (
              <span
                role="group"
                aria-label="Scope"
                title={
                  trackedN > 0
                    ? "Global covers the curated universe. Mine narrows this tab to your Biopharma universe."
                    : "Add names to your Biopharma universe (Catalyst or Universe tab) to scope this tab to them."
                }
                className="flex items-center gap-0.5 rounded border border-border bg-panel p-0.5 text-meta font-medium uppercase tracking-wider"
              >
                <span className="px-1 text-text-faint">Scope</span>
                {(["global", "mine"] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={scope === v}
                    disabled={v === "mine" && trackedN === 0}
                    onClick={() => setScope(v)}
                    className={`rounded px-1.5 py-0.5 transition ${
                      scope === v ? "bg-panel-2 text-text" : "text-text-faint hover:text-text"
                    } disabled:cursor-not-allowed disabled:opacity-40`}
                  >
                    {v === "global" ? "Global" : `Mine${trackedN > 0 ? ` · ${trackedN}` : ""}`}
                  </button>
                ))}
              </span>
            );
          })()}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-1">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              onClick={() => changeFilter(f.id)}
              aria-pressed={filter === f.id}
              className={`rounded px-2 py-0.5 text-data font-medium ${
                filter === f.id ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"
              }`}
            >
              {f.label}
              {counts[f.id] != null && f.id !== "all" && (
                <span className="num ml-1 text-meta text-text-faint">{counts[f.id]}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Macro regime context — quiet framing band. Intentionally lighter than
          the change panel below it (fainter bg, thinner, no interactive chrome):
          the pinned-trial change feed is the primary signal; this is just context. */}
      <RegimeStrip />

      {/* Pinned-trial change detector (detect-on-view) */}
      <TrialChangePanel />

      {/* Demo banner — honest about non-live data */}
      {mode === "demo" && (
        <div className="border-b border-border bg-panel-2/50 px-4 py-1.5 text-data text-text-dim">
          <span className="font-semibold text-accent-2">Demo data</span> · illustrative sample
          events, not live news. Add a Finnhub API key for live biopharma headlines.
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-y-auto">
        {/* Official agency decisions band (cron-banked, keyless) sits above the
            regulatory NEWS lane — two independent sources: bank failure never
            hides company news, and vice versa. */}
        {filter === "regulatory" && <RegulatoryDecisions scopeMine={scopedMine} />}
        {/* Major-conference strip anchors the Catalyst tab — no new tab, and
            mobile gets a horizontal chip row instead of a squeezed table. */}
        {filter === "catalyst" && <ConferenceStrip />}
        {filter === "catalyst" ? (
          <CatalystCalendar
            calendar={catalystCalendar}
            isLoading={isCatalystLoading}
            isError={isCatalystError}
            watchlist={{
              symbols: bioWatch.symbols,
              add: bioWatch.add,
              remove: bioWatch.remove,
              loadPreset: bioWatch.loadPreset,
              clear: bioWatch.clear,
            }}
            focusSymbol={focusSymbol}
          />
        ) : filter === "pipeline" ? (
          <BiopharmaPipeline
            watchlist={{
              symbols: bioWatch.symbols,
              add: bioWatch.add,
              remove: bioWatch.remove,
              loadPreset: bioWatch.loadPreset,
              clear: bioWatch.clear,
            }}
            symbol={route.pipelineSymbol}
            onSelectSymbol={(s) => router.push(s ? `/biopharma/pipeline/${encodeURIComponent(s)}` : "/biopharma/pipeline", { scroll: false })}
          />
        ) : filter === "capital-flow" ? (
          <CapitalFlow
            universe={scopedMine ? bioWatch.symbols : undefined}
            data={capitalFlow}
            isLoading={isCapitalFlowLoading}
            isError={isCapitalFlowError}
            window={capitalFlowWindow}
            onWindowChange={changeWindow}
            biopharmaEvents={events}
            catalystRows={catalystCalendar?.rows ?? []}
          />
        ) : filter === "guidelines" ? (
          <GuidelineMaps />
        ) : filter === "universe" ? (
          <div className="mx-auto max-w-3xl px-2 pb-16 pt-2">
            {/* Set the universe HERE, not only from the Catalyst tab. Same
                biopharma watchlist, second door. */}
            <UniverseEditor
              watchlist={{
                symbols: bioWatch.symbols,
                add: bioWatch.add,
                remove: bioWatch.remove,
                loadPreset: bioWatch.loadPreset,
                clear: bioWatch.clear,
              }}
            />
            <p className="px-2 pb-1 pt-1 text-data leading-snug text-text-faint">
              Material (high + medium) registry changes across the whole covered universe — not just pinned
              trials. States the delta; each change is tagged with the covered ticker(s) once the cron has
              mapped its NCT.
            </p>
            <UniverseChangeFeed universe={bioWatch.symbols} defaultScope={scopedMine ? "mine" : "global"} />
          </div>
        ) : isLoading && events.length === 0 ? (
          <div className="px-4 py-6 text-xs text-text-faint">Loading biopharma events…</div>
        ) : isError && events.length === 0 ? (
          <div className="px-4 py-6 text-xs text-down">
            Failed to load biopharma events. Please try again.
          </div>
        ) : events.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <p className="text-sm text-text-dim">No biopharma events in the last 7 days.</p>
            <p className="mt-1 text-xs text-text-faint">
              The feed covers a curated large-cap biopharma universe.
            </p>
          </div>

        ) : visible.length === 0 ? (
          <div className="px-4 py-10 text-center text-xs text-text-faint">
            No {filter} events right now.
          </div>
        ) : (
          <>
          {filter === "all" && <BiopharmaPMLens events={events} calendarRows={catalystCalendar?.rows ?? []} onOpen={setSelected} />}
          <div className="mx-auto flex max-w-3xl flex-col gap-2.5 px-4 pb-16 pt-3">
            {fresh.map((e) => (
              <EventCard key={e.id} event={e} onOpen={setSelected} />
            ))}
            {fresh.length === 0 && earlier.length > 0 && (
              <p className="px-1 py-2 text-xs text-text-faint">
                No new {filter === "all" ? "events" : `${filter} events`} in the last 72 hours.
              </p>
            )}
            {earlier.length > 0 && (
              <>
                <div className="mt-2 flex items-center gap-2 px-1">
                  <span className="text-label uppercase tracking-wider text-text-faint">
                    Earlier this week
                  </span>
                  <span className="h-px flex-1 bg-border" />
                </div>
                {earlier.map((e) => (
                  <EventCard key={e.id} event={e} onOpen={setSelected} />
                ))}
              </>
            )}
          </div>
          </>
        )}
      </div>

      <EventDrawer event={selected} onClose={() => setSelected(null)} />
    </div>
  );
}
