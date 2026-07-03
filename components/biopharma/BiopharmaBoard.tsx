"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { useBiopharmaCapitalFlow, useBiopharmaCatalysts, useBiopharmaEvents } from "@/lib/hooks";
import { useWatchlists } from "@/lib/useWatchlists";
import type { CapitalFlowWindow } from "@/lib/biopharma/capitalFlowTypes";
import type { BiopharmaEvent, EventType } from "@/lib/biopharma/types";
import { FRESH_HOURS } from "@/lib/biopharma/sourceRelevance";
import { BiopharmaPMLens } from "./BiopharmaPMLens";
import { CapitalFlow } from "./CapitalFlow";
import { CatalystCalendar } from "./CatalystCalendar";
import { GuidelineMaps } from "./GuidelineMaps";
import { BiopharmaPipeline } from "./BiopharmaPipeline";
import { EventCard } from "./EventCard";
import { EventDrawer } from "./EventDrawer";
import { RegimeStrip } from "@/components/RegimeStrip";
import { TrialChangePanel } from "./trialChange/TrialChangePanel";
import { UniverseChangeFeed } from "./trialChange/UniverseChangeFeed";

type Filter = "all" | EventType | "capital-flow" | "pipeline" | "guidelines" | "universe";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "universe", label: "Universe" },
  { id: "catalyst", label: "Catalyst" },
  { id: "pipeline", label: "Pipeline" },
  { id: "clinical", label: "Clinical" },
  { id: "regulatory", label: "Regulatory" },
  { id: "commercial", label: "Commercial" },
  { id: "deal", label: "Deal" },
  { id: "capital-flow", label: "Capital Flow" },
  { id: "guidelines", label: "Guidelines" },
];

function ago(ms: number): string {
  const s = Math.floor((Date.now() - ms) / 1000);
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  return `${Math.floor(m / 60)}h ago`;
}

const FILTER_IDS = new Set<string>(FILTERS.map((f) => f.id));
const WINDOW_IDS = new Set<string>(["30d", "90d", "6m", "ytd", "1y", "all"]);

/** Canonical URL path for a biopharma subtab. */
function pathForTab(tab: Filter): string {
  if (tab === "all") return "/biopharma";
  if (tab === "pipeline") return "/biopharma/pipeline";
  if (tab === "capital-flow") return "/biopharma/capital-flow";
  if (tab === "guidelines") return "/biopharma/guidelines";
  return `/biopharma/${tab}`;
}

/** The biopharma sub-state is driven by the URL, so the subtab and pipeline
 * company are fully shareable AND Back/Forward-navigable without a remount. */
function parseBioRoute(pathname: string): { filter: Filter; pipelineSymbol?: string; window?: CapitalFlowWindow } {
  const seg = pathname.split("/").filter(Boolean); // ["biopharma", a?, b?]
  if (seg[0] !== "biopharma") return { filter: "all" };
  const a = seg[1];
  const b = seg[2];
  if (!a) return { filter: "all" };
  if (a === "pipeline") return { filter: "pipeline", pipelineSymbol: b ? decodeURIComponent(b).toUpperCase() : undefined };
  if (a === "capital-flow") return { filter: "capital-flow", window: b && WINDOW_IDS.has(b) ? (b as CapitalFlowWindow) : undefined };
  if (FILTER_IDS.has(a)) return { filter: a as Filter };
  return { filter: "all" };
}

/** Update the URL in place. push = new history entry (Back-navigable, no remount
 * — Next syncs usePathname); replace = sync URL without a history entry. */
function navUrl(path: string, push = true) {
  if (typeof window === "undefined") return;
  if (push) window.history.pushState(null, "", path);
  else window.history.replaceState(null, "", path);
}

export function BiopharmaBoard() {
  const pathname = usePathname();
  const route = parseBioRoute(pathname);
  const filter = route.filter;
  const capitalFlowWindow: CapitalFlowWindow = route.window ?? "90d";
  // Subtab → pushState (Back-navigable). Window → replaceState (a filter
  // refinement; avoids history spam from toggling).
  const changeFilter = (f: Filter) => navUrl(pathForTab(f), true);
  const changeWindow = (w: CapitalFlowWindow) => navUrl(`/biopharma/capital-flow/${w}`, false);

  const { data, isLoading, isError, dataUpdatedAt } = useBiopharmaEvents();
  // The catalyst calendar is driven by a dedicated, user-curated Biopharma
  // watchlist (add/remove/edit in the Catalyst tab) — global, not a fixed
  // preset. Empty → featured large-cap fallback handled server-side. Editing
  // the list re-keys the query below, so clinical data auto-refetches.
  const bioWatch = useWatchlists("biopharma");
  const watchlistSymbols = bioWatch.symbols;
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

  const events = data?.events ?? [];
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
          <span className="text-[10px] font-semibold uppercase tracking-wider text-text-dim">
            Biopharma
          </span>
          <span className="text-[10px] uppercase tracking-wider text-text-faint">
            · specialist lens
          </span>
          {/* Freshness — compact, dashboard-native */}
          <span className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-text-faint">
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
          {/* Scope — makes clear when a count is watchlist-driven vs the curated
              universe, so changing counts don't feel arbitrary. */}
          {(() => {
            const watchlistScoped = filter === "catalyst" || filter === "pipeline";
            const trackedN = bioWatch.symbols.length;
            const label = watchlistScoped ? (trackedN > 0 ? `Watchlist · ${trackedN}` : "Featured") : "Global";
            return (
              <span
                title={
                  watchlistScoped
                    ? "Catalyst & Pipeline follow your Biopharma watchlist (manage it in the Catalyst tab). Empty list → featured large-caps."
                    : "The event feed and Capital Flow cover the curated large-cap biopharma universe."
                }
                className="rounded border border-border px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wider text-text-faint"
              >
                Scope · {label}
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
              className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                filter === f.id ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"
              }`}
            >
              {f.label}
              {counts[f.id] != null && f.id !== "all" && (
                <span className="num ml-1 text-[9px] text-text-faint">{counts[f.id]}</span>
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
        <div className="border-b border-border bg-panel-2/50 px-4 py-1.5 text-[11px] text-text-dim">
          <span className="font-semibold text-accent-2">Demo data</span> · illustrative sample
          events, not live news. Add a Finnhub API key for live biopharma headlines.
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-y-auto">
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
            onSelectSymbol={(s) => navUrl(s ? `/biopharma/pipeline/${s}` : "/biopharma/pipeline", true)}
          />
        ) : filter === "capital-flow" ? (
          <CapitalFlow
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
            <p className="px-2 pb-1 pt-1 text-[11px] leading-snug text-text-faint">
              Material (high + medium) registry changes across the whole covered universe — not just pinned
              trials. States the delta; each change is tagged with the covered ticker(s) once the cron has
              mapped its NCT.
            </p>
            <UniverseChangeFeed />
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
                  <span className="text-[10px] uppercase tracking-wider text-text-faint">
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
