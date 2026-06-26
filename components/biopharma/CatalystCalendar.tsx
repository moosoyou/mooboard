"use client";

import { useMemo, useState } from "react";
import { useWatchlists } from "@/lib/useWatchlists";
import {
  HORIZON_LABELS,
  groupByHorizon,
  type CatalystHorizon,
} from "@/lib/biopharma/catalystGrouping";
import { rowsToIcs } from "@/lib/biopharma/catalystIcs";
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
      <span className="ml-1.5 text-[9px] uppercase tracking-wider text-text-faint">{label}</span>
    </div>
  );
}

function PriorityBadge({ priority }: { priority: CatalystCalendarPriority }) {
  return (
    <span className={`rounded border px-1.5 py-0.5 text-[9px] uppercase tracking-wider ${priorityClass(priority)}`}>
      {priority}
    </span>
  );
}

function AgendaRow({ row }: { row: CatalystCalendarRow }) {
  const due = countdown(row.timingStartMs);
  return (
    <div className="flex flex-col gap-2 border-b border-border/60 px-3 py-2.5 last:border-b-0 sm:flex-row sm:items-start sm:gap-3">
      {/* Timing + ticker */}
      <div className="flex items-center justify-between gap-3 sm:w-40 sm:shrink-0 sm:flex-col sm:items-start sm:gap-1">
        <div>
          <div className="num text-[12px] font-semibold text-text">{row.timingLabel}</div>
          {due && <div className="mt-0.5 text-[9px] uppercase tracking-wider text-accent-2/80">{due}</div>}
        </div>
        <div className="text-right sm:text-left">
          <div className="num text-[12px] font-bold text-text">{row.symbol}</div>
          <div className="mt-0.5 truncate text-[9px] text-text-faint">{row.company}</div>
        </div>
      </div>

      {/* Type + priority */}
      <div className="flex flex-wrap items-center gap-1 sm:w-24 sm:shrink-0 sm:flex-col sm:items-start">
        <span className="rounded border border-border-strong bg-panel-2 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-text-dim">
          {eventTypeLabel(row.eventType)}
        </span>
        <PriorityBadge priority={row.priority} />
      </div>

      {/* Substance */}
      <div className="min-w-0 flex-1">
        <div className="text-[12px] font-semibold leading-snug text-text">{row.asset ?? row.eventLabel}</div>
        <div className="mt-0.5 text-[10px] text-text-faint">
          {row.phase ? `${row.phase} · ` : ""}
          {row.indication ?? "Indication not stated"}
        </div>
        <div className="mt-1 line-clamp-2 text-[10px] italic leading-snug text-text-faint">{row.evidence}</div>
        {row.watchNext && (
          <div className="mt-1 text-[11px] leading-snug text-text-dim">
            <span className="text-accent-2" aria-hidden>
              ▸{" "}
            </span>
            {row.watchNext}
          </div>
        )}
      </div>

      {/* Source */}
      <div className="sm:w-36 sm:shrink-0 sm:text-right">
        <div className={`text-[10px] font-semibold uppercase tracking-wider ${statusClass(row.sourceStatus)}`}>
          {statusLabel(row.sourceStatus)}
        </div>
        <div className="mt-0.5 text-[9px] uppercase tracking-wider text-text-faint">{laneLabel(row.sourceLane)}</div>
        <a
          href={row.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-0.5 inline-block text-[9px] uppercase tracking-wider text-accent-2 hover:underline"
        >
          {row.sourceName} ↗
        </a>
        <div className="mt-0.5 text-[9px] uppercase tracking-wider text-text-faint">
          {row.timingStartMs ? `verified ${age(row.lastVerified)}` : "timing TBA"}
        </div>
      </div>
    </div>
  );
}

function HorizonSection({ horizon, rows }: { horizon: CatalystHorizon; rows: CatalystCalendarRow[] }) {
  return (
    <section className="overflow-hidden rounded-lg border border-border bg-panel">
      <div className="flex items-center justify-between border-b border-border bg-panel-2/50 px-3 py-2">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-text-dim">{HORIZON_LABELS[horizon]}</span>
        <span className="num text-[10px] uppercase tracking-wider text-text-faint">{rows.length}</span>
      </div>
      <div>
        {rows.map((row) => (
          <AgendaRow key={row.id} row={row} />
        ))}
      </div>
    </section>
  );
}

export function CatalystCalendar({
  calendar,
  isLoading,
  isError,
}: {
  calendar: CatalystCalendarResponse | undefined;
  isLoading: boolean;
  isError: boolean;
}) {
  const { lists } = useWatchlists("equity");
  const [watchOnly, setWatchOnly] = useState(false);
  const [ticker, setTicker] = useState<string | null>(null);

  const allRows = useMemo(() => calendar?.rows ?? [], [calendar]);
  const watchSet = useMemo(
    () => new Set(lists.flatMap((l) => l.symbols).map((s) => s.toUpperCase())),
    [lists],
  );
  const hasWatch = watchSet.size > 0;
  const tickers = useMemo(() => [...new Set(allRows.map((r) => r.symbol))].sort(), [allRows]);

  const filtered = useMemo(
    () =>
      allRows.filter(
        (r) =>
          (!watchOnly || watchSet.has(r.symbol.toUpperCase())) &&
          (!ticker || r.symbol === ticker),
      ),
    [allRows, watchOnly, watchSet, ticker],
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
    <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-3">
      <div className="rounded-lg border border-border bg-panel-2/40 p-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-text-dim">Catalyst calendar</div>
            <p className="mt-1 max-w-3xl text-[12px] leading-snug text-text-faint">
              Forward catalyst tracker built from public/official data lanes, not the live news tape. Verified AdCom,
              PDUFA, and conference dates enter via source-linked rows; ClinicalTrials.gov supplies registry{" "}
              <span className="text-text-dim">primary-completion windows</span>, which can precede the investable
              readout. Each row links to its source.
            </p>
          </div>
          <div className="text-right text-[10px] uppercase tracking-wider text-text-faint">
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
                    <span className="text-[10px] font-semibold text-text-dim">{lane.label}</span>
                    <span className="num rounded bg-panel-2 px-1.5 py-0.5 text-[9px] text-text-faint">{lane.rows}</span>
                  </div>
                  <div className="mt-1 text-[9px] uppercase tracking-wider text-accent-2/80">
                    {lane.status} · {lane.cadence}
                  </div>
                  <div className="mt-1 line-clamp-2 text-[10px] leading-snug text-text-faint">{lane.note}</div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Controls — personalization + export */}
      {calendar && allRows.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => hasWatch && setWatchOnly((v) => !v)}
            disabled={!hasWatch}
            aria-pressed={watchOnly}
            title={hasWatch ? "Show only catalysts for tickers in your equity watchlist" : "Add equity tickers to your watchlist to enable"}
            className={`rounded border px-2 py-1 text-[11px] font-medium ${
              watchOnly
                ? "border-accent-2 bg-accent-2/10 text-accent-2"
                : "border-border text-text-faint hover:text-text-dim"
            } ${!hasWatch ? "cursor-not-allowed opacity-40" : ""}`}
          >
            ★ My watchlist
          </button>

          <div className="flex flex-wrap items-center gap-1">
            <button
              onClick={() => setTicker(null)}
              aria-pressed={ticker === null}
              className={`rounded px-2 py-0.5 text-[11px] font-medium ${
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
                className={`num rounded px-2 py-0.5 text-[11px] font-medium ${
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
            className={`ml-auto rounded border border-border px-2 py-1 text-[11px] font-medium text-text-dim hover:border-border-strong hover:text-text ${
              datedCount === 0 ? "cursor-not-allowed opacity-40" : ""
            }`}
          >
            ↓ Add to calendar (.ics)
          </button>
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
          <p className="text-sm text-text-dim">No public-data catalyst rows available right now.</p>
          <p className="mt-1 text-xs text-text-faint">
            This tab no longer pads from news headlines; rows appear only when official/public lanes produce auditable timing.
          </p>
        </div>
      ) : groups.length === 0 ? (
        <div className="rounded-lg border border-border bg-panel px-4 py-8 text-center">
          <p className="text-sm text-text-dim">No catalysts match this filter.</p>
          <p className="mt-1 text-xs text-text-faint">
            {watchOnly ? "None of your watchlist tickers have an upcoming catalyst." : "Clear the ticker filter to see all rows."}
          </p>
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
