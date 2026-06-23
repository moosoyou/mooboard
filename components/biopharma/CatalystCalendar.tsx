"use client";

import type { BiopharmaEvent } from "@/lib/biopharma/types";
import {
  catalystStats,
  deriveCatalystItems,
  type CatalystCategory,
  type CatalystItem,
  type CatalystPriority,
  type CatalystUrgency,
} from "@/lib/biopharma/catalysts";
import { officialSourceLanes } from "@/lib/biopharma/pmLens";

function categoryLabel(category: CatalystCategory): string {
  switch (category) {
    case "regulatory":
      return "PDUFA / Reg";
    case "clinical-readout":
      return "Readout";
    case "conference":
      return "Conference";
    case "deal-close":
      return "Deal close";
    case "corporate":
      return "Corporate";
  }
}

function urgencyLabel(urgency: CatalystUrgency): string {
  switch (urgency) {
    case "overdue":
      return "Check";
    case "next-30d":
      return "30D";
    case "next-90d":
      return "90D";
    case "later":
      return "Later";
    case "timing-tba":
      return "TBA";
  }
}

function priorityClass(priority: CatalystPriority): string {
  if (priority === "high") return "border-accent text-accent";
  if (priority === "medium") return "border-accent-2 text-accent-2";
  return "border-border-strong text-text-faint";
}

function sourceStatus(item: CatalystItem): { label: string; className: string } {
  const official = ["official-pr", "regulatory-filing", "conference"].includes(item.event.source.tier);
  if (official && item.timing.kind !== "tba") return { label: "Calendar-grade", className: "text-up" };
  if (official) return { label: "Timing to verify", className: "text-accent-2" };
  return { label: "Official verify", className: "text-accent" };
}

function urgencyClass(urgency: CatalystUrgency): string {
  if (urgency === "overdue") return "text-down";
  if (urgency === "next-30d") return "text-accent";
  if (urgency === "next-90d") return "text-accent-2";
  return "text-text-faint";
}

function InsightChip({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded border border-border bg-panel px-2 py-1.5">
      <span className="num text-sm font-semibold text-text">{value}</span>
      <span className="ml-1.5 text-[9px] uppercase tracking-wider text-text-faint">{label}</span>
    </div>
  );
}

function PriorityBadge({ priority }: { priority: CatalystPriority }) {
  return (
    <span className={`rounded border px-1.5 py-0.5 text-[9px] uppercase tracking-wider ${priorityClass(priority)}`}>
      {priority}
    </span>
  );
}

function CatalystTable({
  title,
  items,
  onOpen,
}: {
  title: string;
  items: CatalystItem[];
  onOpen: (e: BiopharmaEvent) => void;
}) {
  if (items.length === 0) return null;

  return (
    <section className="overflow-hidden rounded-lg border border-border bg-panel">
      <div className="flex items-center justify-between border-b border-border bg-panel-2/50 px-3 py-2">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-text-dim">{title}</span>
        <span className="num text-[10px] uppercase tracking-wider text-text-faint">{items.length} rows</span>
      </div>
      <div className="overflow-x-auto">
        <div className="min-w-[760px]">
          <div className="grid grid-cols-[96px_70px_120px_minmax(220px,1fr)_120px_92px] border-b border-border px-3 py-1.5 text-[9px] font-semibold uppercase tracking-wider text-text-faint">
            <div>Date</div>
            <div>Ticker</div>
            <div>Type</div>
            <div>Event / evidence</div>
            <div>Signal</div>
            <div className="text-right">Source</div>
          </div>
          {items.map((item) => {
            const e = item.event;
            const status = sourceStatus(item);
            return (
              <button
                key={item.id}
                onClick={() => onOpen(e)}
                className="group grid w-full grid-cols-[96px_70px_120px_minmax(220px,1fr)_120px_92px] items-start border-b border-border/60 px-3 py-2 text-left last:border-b-0 hover:bg-panel-2/40"
                aria-label={`Open catalyst details for ${e.company} — ${e.headline}`}
              >
                <div>
                  <div className={`num text-[12px] font-semibold ${urgencyClass(item.urgency)}`}>
                    {item.timing.label}
                  </div>
                  <div className="mt-0.5 text-[9px] uppercase tracking-wider text-text-faint">
                    {urgencyLabel(item.urgency)}
                  </div>
                </div>
                <div>
                  <div className="num text-[12px] font-bold text-text">{e.symbol}</div>
                  <div className="mt-0.5 truncate text-[9px] text-text-faint">{e.company}</div>
                </div>
                <div className="flex flex-col items-start gap-1">
                  <span className="rounded border border-border-strong bg-panel-2 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-text-dim">
                    {categoryLabel(item.category)}
                  </span>
                  <PriorityBadge priority={item.priority} />
                </div>
                <div className="pr-3">
                  <div className="line-clamp-2 text-[12px] leading-snug text-text group-hover:text-text">
                    {e.headline}
                  </div>
                  <div className="mt-1 line-clamp-2 text-[10px] italic leading-snug text-text-faint">
                    {item.evidence}
                  </div>
                </div>
                <div className="pr-2 text-[11px] leading-snug text-text-dim">
                  {item.insight}
                </div>
                <div className="text-right text-[9px] uppercase tracking-wider text-text-faint">
                  <div className={`mb-1 font-semibold ${status.className}`}>{status.label}</div>
                  {e.source.url && e.source.url !== "#" ? (
                    <a
                      href={e.source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(ev) => ev.stopPropagation()}
                      className="text-accent-2 hover:underline"
                    >
                      {e.source.name} ↗
                    </a>
                  ) : (
                    e.source.name
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function CatalystCalendar({
  events,
  onOpen,
}: {
  events: BiopharmaEvent[];
  onOpen: (e: BiopharmaEvent) => void;
}) {
  const items = deriveCatalystItems(events);
  const stats = catalystStats(items);
  const lanes = officialSourceLanes(events);
  const dated = items.filter((i) => i.timing.kind !== "tba");
  const tba = items.filter((i) => i.timing.kind === "tba");

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-3">
      <div className="rounded-lg border border-border bg-panel-2/40 p-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-text-dim">
              Catalyst calendar
            </div>
            <p className="mt-1 max-w-2xl text-[12px] leading-snug text-text-faint">
              FDA Tracker-style timeline for upcoming PDUFA, regulatory, readout, conference, and deal-close catalysts. Timing is shown only when source-stated. Calendar-grade events should be refreshed from official/public sources — IR/PR, SEC/FDA/EMA, ClinicalTrials.gov, and congress calendars — rather than media recaps alone.
            </p>
          </div>
          <div className="text-right text-[10px] uppercase tracking-wider text-text-faint">
            Auto-refreshes with feed
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <InsightChip label="total" value={stats.total} />
          <InsightChip label="next 30d" value={stats.next30} />
          <InsightChip label="next 90d" value={stats.next90} />
          <InsightChip label="high priority" value={stats.highPriority} />
          {stats.timingTba > 0 && <InsightChip label="timing tba" value={stats.timingTba} />}
        </div>
        <div className="mt-3 grid gap-2 md:grid-cols-2 lg:grid-cols-4">
          {lanes.map((lane) => (
            <div key={lane.id} className="rounded border border-border bg-panel/60 px-2 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold text-text-dim">{lane.label}</span>
                <span className="num rounded bg-panel-2 px-1.5 py-0.5 text-[9px] text-text-faint">
                  {lane.currentAnchors}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap gap-1 text-[9px] uppercase tracking-wider">
                <span className="text-accent-2/80">{lane.cadence}</span>
                <span className="text-text-faint">· cal {lane.calendarAnchors}</span>
                {lane.verificationQueue > 0 && <span className="text-accent">· verify {lane.verificationQueue}</span>}
              </div>
            </div>
          ))}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="rounded-lg border border-border bg-panel px-4 py-8 text-center">
          <p className="text-sm text-text-dim">No upcoming catalysts detected in the current 7-day feed.</p>
          <p className="mt-1 text-xs text-text-faint">
            The table will populate automatically when source headlines mention PDUFA dates, expected readouts, conference presentations, or scheduled decisions.
          </p>
        </div>
      ) : (
        <>
          <CatalystTable title="Dated / windowed catalysts" items={dated} onOpen={onOpen} />
          <CatalystTable title="Timing to verify" items={tba} onOpen={onOpen} />
        </>
      )}
    </div>
  );
}
