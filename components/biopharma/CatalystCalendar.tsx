"use client";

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

function CatalystRows({ title, rows }: { title: string; rows: CatalystCalendarRow[] }) {
  if (rows.length === 0) return null;
  return (
    <section className="overflow-hidden rounded-lg border border-border bg-panel">
      <div className="flex items-center justify-between border-b border-border bg-panel-2/50 px-3 py-2">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-text-dim">{title}</span>
        <span className="num text-[10px] uppercase tracking-wider text-text-faint">{rows.length} rows</span>
      </div>
      <div className="overflow-x-auto">
        <div className="min-w-[980px]">
          <div className="grid grid-cols-[104px_76px_128px_minmax(250px,1fr)_150px_124px_112px] border-b border-border px-3 py-1.5 text-[9px] font-semibold uppercase tracking-wider text-text-faint">
            <div>Date</div>
            <div>Ticker</div>
            <div>Type</div>
            <div>Asset / indication / evidence</div>
            <div>Watch next</div>
            <div>Source status</div>
            <div className="text-right">Source</div>
          </div>
          {rows.map((row) => (
            <div
              key={row.id}
              className="grid grid-cols-[104px_76px_128px_minmax(250px,1fr)_150px_124px_112px] items-start border-b border-border/60 px-3 py-2 last:border-b-0"
            >
              <div>
                <div className="num text-[12px] font-semibold text-text">{row.timingLabel}</div>
                <div className="mt-0.5 text-[9px] uppercase tracking-wider text-text-faint">
                  {row.timingStartMs ? age(row.lastVerified) : "TBA"}
                </div>
              </div>
              <div>
                <div className="num text-[12px] font-bold text-text">{row.symbol}</div>
                <div className="mt-0.5 truncate text-[9px] text-text-faint">{row.company}</div>
              </div>
              <div className="flex flex-col items-start gap-1">
                <span className="rounded border border-border-strong bg-panel-2 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-text-dim">
                  {eventTypeLabel(row.eventType)}
                </span>
                <PriorityBadge priority={row.priority} />
              </div>
              <div className="pr-3">
                <div className="line-clamp-1 text-[12px] font-semibold leading-snug text-text">
                  {row.asset ?? row.eventLabel}
                </div>
                <div className="mt-0.5 line-clamp-1 text-[10px] text-text-faint">
                  {row.phase ? `${row.phase} · ` : ""}{row.indication ?? "Indication not stated"}
                </div>
                <div className="mt-1 line-clamp-2 text-[10px] italic leading-snug text-text-faint">
                  {row.evidence}
                </div>
              </div>
              <div className="pr-2 text-[11px] leading-snug text-text-dim">{row.watchNext}</div>
              <div>
                <div className={`text-[10px] font-semibold uppercase tracking-wider ${statusClass(row.sourceStatus)}`}>
                  {statusLabel(row.sourceStatus)}
                </div>
                <div className="mt-1 text-[9px] uppercase tracking-wider text-text-faint">{laneLabel(row.sourceLane)}</div>
              </div>
              <div className="text-right text-[9px] uppercase tracking-wider text-text-faint">
                <a href={row.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-accent-2 hover:underline">
                  {row.sourceName} ↗
                </a>
              </div>
            </div>
          ))}
        </div>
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
  const rows = calendar?.rows ?? [];
  const dated = rows.filter((r) => r.timingStartMs != null);
  const verify = rows.filter((r) => r.sourceStatus !== "calendar-grade" || r.timingStartMs == null);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3">
      <div className="rounded-lg border border-border bg-panel-2/40 p-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-text-dim">
              Catalyst calendar
            </div>
            <p className="mt-1 max-w-3xl text-[12px] leading-snug text-text-faint">
              PDUFA-style forward tracker built from public/official data lanes, not the live news tape. ClinicalTrials.gov is active now for registry-based readout timing; FDA/EMA/SEC, IR/PR, and congress lanes are exposed separately so rows can graduate only when official sources verify them.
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

      {isError ? (
        <div className="rounded-lg border border-border bg-panel px-4 py-8 text-center">
          <p className="text-sm text-down">Failed to load public catalyst calendar.</p>
          <p className="mt-1 text-xs text-text-faint">The news feed remains separate; try again after the upstream public source recovers.</p>
        </div>
      ) : isLoading && rows.length === 0 ? (
        <div className="rounded-lg border border-border bg-panel px-4 py-8 text-center text-sm text-text-dim">
          Loading public catalyst calendar…
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-lg border border-border bg-panel px-4 py-8 text-center">
          <p className="text-sm text-text-dim">No public-data catalyst rows available right now.</p>
          <p className="mt-1 text-xs text-text-faint">
            This tab no longer pads from news headlines; rows appear only when official/public lanes produce auditable timing.
          </p>
        </div>
      ) : (
        <>
          <CatalystRows title="Public-data forward calendar" rows={dated} />
          <CatalystRows title="Verification queue" rows={verify} />
        </>
      )}
    </div>
  );
}
