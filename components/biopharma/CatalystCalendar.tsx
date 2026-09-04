"use client";

import { memo, useEffect, useMemo, useState } from "react";
import {
  HORIZON_LABELS,
  groupByHorizon,
  type CatalystHorizon,
} from "@/lib/biopharma/catalystGrouping";
import { rowsToIcs } from "@/lib/biopharma/catalystIcs";
import { SymbolSearch } from "@/components/SymbolSearch";
import { PresetMenu } from "@/components/PresetMenu";
import { ClearUniverseButton } from "./ClearUniverseButton";
import { ReactionProfile } from "./ReactionProfile";
import { usePinnedTrials } from "./trialChange/usePinnedTrials";
import { useReactionProfile } from "@/lib/hooks";
import { PRESETS } from "@/lib/presets";
import type {
  CatalystCalendarResponse,
  CatalystCalendarRow,
  CatalystCalendarPriority,
  CatalystCalendarSourceLane,
  CatalystCalendarStatus,
} from "@/lib/biopharma/catalystCalendarTypes";

function eventTypeLabel(type: CatalystCalendarRow["eventType"]): string {
  switch (type) {
    case "pdufa":
      return "PDUFA";
    case "adcom":
      return "AdCom";
    case "regulatory-decision":
      return "Reg decision";
    case "clinical-readout":
      return "Readout";
    case "conference":
      return "Conference";
    case "deal-close":
      return "Deal close";
  }
}

function laneLabel(lane: CatalystCalendarSourceLane): string {
  switch (lane) {
    case "clinicaltrials":
      return "ClinicalTrials.gov";
    case "company-ir":
      return "IR / PR";
    case "fda-ema-sec":
      return "FDA / EMA / SEC";
    case "congress":
      return "Congress";
    case "news-discovery":
      return "Discovery";
  }
}

function priorityClass(priority: CatalystCalendarPriority): string {
  if (priority === "high") return "border-accent text-accent";
  if (priority === "medium") return "border-accent-2 text-accent-2";
  return "border-border-strong text-text-faint";
}

function statusLabel(status: CatalystCalendarStatus): string {
  if (status === "calendar-grade") return "Calendar-grade";
  if (status === "timing-to-verify") return "Timing verify";
  return "Official verify";
}

function statusClass(status: CatalystCalendarStatus): string {
  if (status === "calendar-grade") return "text-up";
  if (status === "timing-to-verify") return "text-accent-2";
  return "text-accent";
}

function age(ms: number): string {
  const mins = Math.max(0, Math.floor((Date.now() - ms) / 60_000));
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

/** Days-until label so the agenda reads like a countdown, not just a date. */
function countdown(ms: number | null): string | null {
  if (ms == null) return null;
  const days = Math.round((ms - Date.now()) / 86400_000);
  if (days < 0) return `${Math.abs(days)}d ago`;
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  return `in ${days}d`;
}

function InsightChip({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded border border-border bg-panel px-2 py-1.5">
      <span className="num text-sm font-semibold text-text">{value}</span>
      <span className="ml-1.5 text-meta uppercase tracking-wider text-text-faint">{label}</span>
    </div>
  );
}

function PriorityBadge({ priority }: { priority: CatalystCalendarPriority }) {
  return (
    <span className={`rounded border px-1.5 py-0.5 text-meta uppercase tracking-wider ${priorityClass(priority)}`}>
      {priority}
    </span>
  );
}

/** The pinnable NCT for a catalyst row, or null. Only ClinicalTrials.gov rows
 * carry a real NCT (id = "ctgov:<NCT>"); other lanes (PDUFA / AdCom / conference
 * / deal-close) have no trial to pin. */
function pinnableNct(row: CatalystCalendarRow): string | null {
  if (row.sourceLane !== "clinicaltrials" || !row.id.startsWith("ctgov:")) return null;
  const nct = row.id.slice("ctgov:".length);
  return /^NCT\d{8}$/.test(nct) ? nct : null;
}

/** One catalyst-calendar row. Memoized and fed a `pinned` boolean + the stable
 * `toggle` from its section, so a pin toggle re-renders ONLY the affected row
 * (not all ~120). `nct` is the pinnable NCT — null → non-CT.gov lane → no pin. */
const AgendaRow = memo(function AgendaRow({
  row,
  nct,
  pinned,
  toggle,
}: {
  row: CatalystCalendarRow;
  nct: string | null;
  pinned: boolean;
  toggle: (nct: string) => void;
}) {
  const due = countdown(row.timingStartMs);
  return (
    <div className="flex flex-col gap-2 border-b border-border/60 px-3 py-2.5 last:border-b-0 sm:flex-row sm:items-start sm:gap-3">
      {/* Timing + ticker */}
      <div className="flex items-center justify-between gap-3 sm:w-40 sm:shrink-0 sm:flex-col sm:items-start sm:gap-1">
        <div>
          <div className="num text-xs font-semibold text-text">{row.timingLabel}</div>
          {due && <div className="mt-0.5 text-meta uppercase tracking-wider text-accent-2/80">{due}</div>}
        </div>
        <div className="text-right sm:text-left">
          <div className="num text-xs font-bold text-text">{row.symbol}</div>
          <div className="mt-0.5 truncate text-meta text-text-faint">{row.company}</div>
        </div>
      </div>

      {/* Type + priority */}
      <div className="flex flex-wrap items-center gap-1 sm:w-24 sm:shrink-0 sm:flex-col sm:items-start">
        <span className="rounded border border-border-strong bg-panel-2 px-1.5 py-0.5 text-meta uppercase tracking-wider text-text-dim">
          {eventTypeLabel(row.eventType)}
        </span>
        <PriorityBadge priority={row.priority} />
      </div>

      {/* Substance */}
      <div className="min-w-0 flex-1">
        <div className="text-xs font-semibold leading-snug text-text">{row.asset ?? row.eventLabel}</div>
        <div className="mt-0.5 text-label text-text-faint">
          {row.phase ? `${row.phase} · ` : ""}
          {row.indication ?? "Indication not stated"}
        </div>
        <div className="mt-1 line-clamp-2 text-label italic leading-snug text-text-faint">{row.evidence}</div>
        {row.watchNext && (
          <div className="mt-1 text-data leading-snug text-text-dim">
            <span className="text-accent-2" aria-hidden>
              ▸{" "}
            </span>
            {row.watchNext}
          </div>
        )}
      </div>

      {/* Source */}
      <div className="sm:w-36 sm:shrink-0 sm:text-right">
        <div className={`text-label font-semibold uppercase tracking-wider ${statusClass(row.sourceStatus)}`}>
          {statusLabel(row.sourceStatus)}
        </div>
        <div className="mt-0.5 text-meta uppercase tracking-wider text-text-faint">{laneLabel(row.sourceLane)}</div>
        <a
          href={row.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-0.5 inline-block text-meta uppercase tracking-wider text-accent-2 hover:underline"
        >
          {row.sourceName} ↗
        </a>
        {nct && (
          <div>
            <button
              onClick={() => toggle(nct)}
              aria-pressed={pinned}
              title={pinned ? "Unpin trial" : "Pin trial to track registry changes"}
              className={`mt-1 inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-meta font-semibold uppercase tracking-wider ${
                pinned
                  ? "border-accent bg-accent/10 text-text"
                  : "border-border text-text-faint hover:border-border-strong hover:text-text-dim"
              }`}
            >
              {pinned ? "★ Pinned" : "☆ Pin"}
            </button>
          </div>
        )}
        <div className="mt-0.5 text-meta uppercase tracking-wider text-text-faint">
          {row.timingStartMs ? `verified ${age(row.lastVerified)}` : "timing TBA"}
        </div>
      </div>
    </div>
  );
});

function HorizonSection({ horizon, rows }: { horizon: CatalystHorizon; rows: CatalystCalendarRow[] }) {
  // One pin-hook per section (not per row); each row gets a `pinned` boolean +
  // the stable `toggle`, so a pin toggle re-renders only the toggled row.
  const { pins, toggle } = usePinnedTrials();
  return (
    <section className="overflow-hidden rounded-lg border border-border bg-panel">
      <div className="flex items-center justify-between border-b border-border bg-panel-2/50 px-3 py-2">
        <span className="text-label font-semibold uppercase tracking-wider text-text-dim">{HORIZON_LABELS[horizon]}</span>
        <span className="num text-label uppercase tracking-wider text-text-faint">{rows.length}</span>
      </div>
      <div>
        {rows.map((row) => {
          const nct = pinnableNct(row);
          return (
            <AgendaRow
              key={row.id}
              row={row}
              nct={nct}
              pinned={nct ? pins.includes(nct) : false}
              toggle={toggle}
            />
          );
        })}
      </div>
    </section>
  );
}

interface WatchlistApi {
  symbols: string[];
  add: (s: string) => void;
  remove: (s: string) => void;
  loadPreset: (name: string, symbols: string[]) => void;
  clear: () => void;
}

const BIO_PRESETS = PRESETS.filter((p) => p.class === "biopharma");

export function CatalystCalendar({
  calendar,
  isLoading,
  isError,
  watchlist,
  focusSymbol,
}: {
  calendar: CatalystCalendarResponse | undefined;
  isLoading: boolean;
  isError: boolean;
  /** When provided, renders the inline biopharma-watchlist manager (add/remove)
   * that drives which names the calendar fetches. */
  watchlist?: WatchlistApi;
  /** Exact ticker to focus on arrival (from `?symbol=` drilldown). Normalized
   * upstream; matched exactly — no fuzzy/company-name matching. */
  focusSymbol?: string | null;
}) {
  const [ticker, setTicker] = useState<string | null>(focusSymbol ?? null);
  // Sync the filter when a new drilldown symbol arrives (exact match only).
  useEffect(() => {
    if (focusSymbol) setTicker(focusSymbol);
  }, [focusSymbol]);
  // When a single ticker is focused, fetch its price-reaction profile.
  const reaction = useReactionProfile(ticker);

  const allRows = useMemo(() => calendar?.rows ?? [], [calendar]);
  const tickers = useMemo(() => [...new Set(allRows.map((r) => r.symbol))].sort(), [allRows]);

  const filtered = useMemo(
    () => allRows.filter((r) => !ticker || r.symbol === ticker),
    [allRows, ticker],
  );

  const groups = useMemo(() => {
    const sorted = [...filtered].sort(
      (a, b) => (a.timingStartMs ?? Number.MAX_SAFE_INTEGER) - (b.timingStartMs ?? Number.MAX_SAFE_INTEGER),
    );
    return groupByHorizon(sorted);
  }, [filtered]);

  function exportIcs() {
    if (typeof window === "undefined") return;
    const ics = rowsToIcs(filtered);
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "mooboard-catalysts.ics";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const datedCount = filtered.filter((r) => r.timingStartMs != null).length;

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 pb-16 pt-3">
      <div className="rounded-lg border border-border bg-panel-2/40 p-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-label font-semibold uppercase tracking-wider text-text-dim">Catalyst calendar</div>
            <p className="mt-1 max-w-3xl text-xs leading-snug text-text-faint">
              Forward catalyst tracker driven by <span className="text-text-dim">your watchlist</span>, built from
              public/official data lanes — not the live news tape. ClinicalTrials.gov supplies global Phase 2/3{" "}
              <span className="text-text-dim">primary-completion windows</span> (which can precede the investable
              readout); verified AdCom, PDUFA, and conference dates enter via source-linked rows. Each row links to its
              source.
            </p>
          </div>
          <div className="text-right text-label uppercase tracking-wider text-text-faint">
            {isLoading ? "Loading public data…" : calendar ? `Updated ${age(calendar.updatedAt)}` : "Public-data calendar"}
          </div>
        </div>

        {calendar && (
          <>
            <div className="mt-3 flex flex-wrap gap-2">
              <InsightChip label="total" value={calendar.stats.total} />
              <InsightChip label="next 30d" value={calendar.stats.next30} />
              <InsightChip label="next 90d" value={calendar.stats.next90} />
              <InsightChip label="high priority" value={calendar.stats.highPriority} />
              <InsightChip label="calendar-grade" value={calendar.stats.calendarGrade} />
              {(calendar.stats.timingToVerify > 0 || calendar.stats.officialVerify > 0) && (
                <InsightChip label="verify" value={calendar.stats.timingToVerify + calendar.stats.officialVerify} />
              )}
            </div>

            <div className="mt-3 grid gap-2 md:grid-cols-2 lg:grid-cols-5">
              {calendar.lanes.map((lane) => (
                <div key={lane.id} className="rounded border border-border bg-panel/60 px-2 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-label font-semibold text-text-dim">{lane.label}</span>
                    <span className="num rounded bg-panel-2 px-1.5 py-0.5 text-meta text-text-faint">{lane.rows}</span>
                  </div>
                  <div className="mt-1 text-meta uppercase tracking-wider text-accent-2/80">
                    {lane.status} · {lane.cadence}
                  </div>
                  <div className="mt-1 line-clamp-2 text-label leading-snug text-text-faint">{lane.note}</div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Scope banner — personalized vs. featured fallback */}
      {calendar && (
        <div
          className={`rounded-md border px-3 py-2 text-data leading-snug ${
            calendar.personalized
              ? "border-accent-2/30 bg-accent-2/5 text-text-dim"
              : "border-border bg-panel-2/40 text-text-faint"
          }`}
        >
          {calendar.personalized ? (
            <>
              <span className="font-semibold text-accent-2">★ Your watchlist</span>
              {watchlist ? (
                <>
                  {" "}· <span className="num text-text-dim">{watchlist.symbols.length}</span> tracked
                </>
              ) : null}
              {calendar.coveredSymbols > 0 ? (
                <>
                  {" "}· <span className="num text-text-dim">{calendar.coveredSymbols}</span> with upcoming catalysts
                  {" "}<span className="text-text-faint">(the rest have none in view yet)</span>.
                </>
              ) : (
                <> · no upcoming catalysts for your tracked names yet — they&apos;ll appear as dates enter the public lanes.</>
              )}
            </>
          ) : (
            <>
              <span className="font-semibold text-text-dim">Featured large-caps</span> · add biopharma names below to
              track their catalysts here — the calendar fetches each one&apos;s clinical data automatically.
            </>
          )}
        </div>
      )}

      {/* Watchlist manager — add/remove names that drive the calendar (auto-refetch). */}
      {calendar && watchlist && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
          <span className="text-label uppercase tracking-wider text-text-faint">Tracking</span>
          {watchlist.symbols.length === 0 ? (
            <span className="text-data text-text-faint">— nothing yet; add a name to personalize</span>
          ) : (
            <div className="flex flex-wrap items-center gap-1">
              <button
                onClick={() => setTicker(null)}
                aria-pressed={ticker === null}
                className={`rounded px-2 py-0.5 text-data font-medium ${
                  ticker === null ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"
                }`}
              >
                All
              </button>
              {watchlist.symbols.map((s) => {
                const hasRows = (calendar.covered ?? []).includes(s);
                return (
                  <span
                    key={s}
                    className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-data font-medium ${
                      ticker === s ? "border-accent-2 bg-panel-2 text-text" : "border-border text-text-dim"
                    }`}
                  >
                    <button
                      onClick={() => setTicker((cur) => (cur === s ? null : s))}
                      title={hasRows ? `Filter to ${s}` : `${s} — no upcoming Phase 2/3 catalyst in window`}
                      className={`num ${hasRows ? "" : "text-text-faint"}`}
                    >
                      {s}
                    </button>
                    <button
                      onClick={() => {
                        watchlist.remove(s);
                        if (ticker === s) setTicker(null);
                      }}
                      title={`Remove ${s}`}
                      aria-label={`Remove ${s} from biopharma watchlist`}
                      className="text-text-faint hover:text-down"
                    >
                      ✕
                    </button>
                  </span>
                );
              })}
              <ClearUniverseButton
                count={watchlist.symbols.length}
                onClear={() => {
                  watchlist.clear();
                  setTicker(null);
                }}
                className="ml-1"
              />
            </div>
          )}

          <div className="ml-auto flex items-center gap-2">
            <PresetMenu
              presets={BIO_PRESETS}
              onLoad={(p) => watchlist.loadPreset(p.label, p.symbols)}
              onClear={watchlist.clear}
            />
            <div className="w-52">
              <SymbolSearch assetClass="equity" onSelect={(sym) => watchlist.add(sym)} />
            </div>
            <button
              onClick={exportIcs}
              disabled={datedCount === 0}
              title={datedCount === 0 ? "No dated catalysts to export" : "Download dated catalysts as a calendar file"}
              className={`rounded border border-border px-2 py-1 text-data font-medium text-text-dim hover:border-border-strong hover:text-text ${
                datedCount === 0 ? "cursor-not-allowed opacity-40" : ""
              }`}
            >
              ↓ .ics
            </button>
          </div>
        </div>
      )}

      {/* Controls — ticker filter + export (when not watchlist-managed) */}
      {calendar && !watchlist && allRows.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1">
            <button
              onClick={() => setTicker(null)}
              aria-pressed={ticker === null}
              className={`rounded px-2 py-0.5 text-data font-medium ${
                ticker === null ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"
              }`}
            >
              All tickers
            </button>
            {tickers.map((t) => (
              <button
                key={t}
                onClick={() => setTicker((cur) => (cur === t ? null : t))}
                aria-pressed={ticker === t}
                className={`num rounded px-2 py-0.5 text-data font-medium ${
                  ticker === t ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <button
            onClick={exportIcs}
            disabled={datedCount === 0}
            title={datedCount === 0 ? "No dated catalysts to export" : "Download dated catalysts as a calendar file"}
            className={`ml-auto rounded border border-border px-2 py-1 text-data font-medium text-text-dim hover:border-border-strong hover:text-text ${
              datedCount === 0 ? "cursor-not-allowed opacity-40" : ""
            }`}
          >
            ↓ Add to calendar (.ics)
          </button>
        </div>
      )}

      {/* Drilldown focus banner — the per-ticker filter buttons are hidden in
          watchlist mode, so this gives an explicit "show all" clear affordance. */}
      {ticker && watchlist && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-accent-3/30 bg-accent-3/[0.05] px-3 py-1.5">
          <span className="text-data text-text-dim">
            Focused on <span className="num font-semibold text-text">{ticker}</span> · exact ticker match
          </span>
          <button
            onClick={() => setTicker(null)}
            className="rounded border border-border px-2 py-0.5 text-data font-medium text-text-dim hover:border-border-strong hover:text-text"
          >
            Show all
          </button>
        </div>
      )}

      {/* Price-reaction profile for the focused ticker — how binary it is. */}
      {ticker && (
        <div className="rounded-lg border border-border bg-panel-2/40 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-label font-semibold uppercase tracking-wider text-text-dim">
              {ticker} · price reactions
            </span>
            <span className="text-meta uppercase tracking-wider text-text-faint">last 1Y</span>
          </div>
          {reaction.isLoading ? (
            <div className="text-xs text-text-faint">Loading reaction history…</div>
          ) : reaction.data ? (
            <ReactionProfile data={reaction.data} dense />
          ) : (
            <div className="text-xs text-text-faint">No price-reaction data for {ticker}.</div>
          )}
        </div>
      )}

      {isError ? (
        <div className="rounded-lg border border-border bg-panel px-4 py-8 text-center">
          <p className="text-sm text-down">Failed to load public catalyst calendar.</p>
          <p className="mt-1 text-xs text-text-faint">The news feed remains separate; try again after the upstream public source recovers.</p>
        </div>
      ) : isLoading && allRows.length === 0 ? (
        <div className="rounded-lg border border-border bg-panel px-4 py-8 text-center text-sm text-text-dim">
          Loading public catalyst calendar…
        </div>
      ) : allRows.length === 0 ? (
        <div className="rounded-lg border border-border bg-panel px-4 py-8 text-center">
          <p className="text-sm text-text-dim">
            {watchlist && watchlist.symbols.length > 0
              ? "No upcoming catalysts for your tracked names."
              : "No public-data catalyst rows available right now."}
          </p>
          <p className="mt-1 text-xs text-text-faint">
            Phase 2/3 readout windows and verified AdCom / PDUFA / conference dates appear here as they enter the public
            data lanes — rows are never padded from news headlines.
          </p>
        </div>
      ) : groups.length === 0 ? (
        <div className="rounded-lg border border-border bg-panel px-4 py-8 text-center">
          <p className="text-sm text-text-dim">No catalysts match this filter.</p>
          <p className="mt-1 text-xs text-text-faint">Clear the ticker filter to see all rows.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {groups.map((g) => (
            <HorizonSection key={g.horizon} horizon={g.horizon} rows={g.rows} />
          ))}
        </div>
      )}
    </div>
  );
}
