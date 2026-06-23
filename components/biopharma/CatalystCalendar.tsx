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

function categoryLabel(category: CatalystCategory): string {
  switch (category) {
    case "regulatory":
      return "PDUFA / regulatory";
    case "clinical-readout":
      return "Clinical readout";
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
      return "Check status";
    case "next-30d":
      return "Next 30D";
    case "next-90d":
      return "Next 90D";
    case "later":
      return "Later";
    case "timing-tba":
      return "Timing TBA";
  }
}

function priorityClass(priority: CatalystPriority): string {
  if (priority === "high") return "border-accent text-accent";
  if (priority === "medium") return "border-accent-2 text-accent-2";
  return "border-border-strong text-text-faint";
}

function urgencyClass(urgency: CatalystUrgency): string {
  if (urgency === "overdue") return "text-down";
  if (urgency === "next-30d") return "text-accent";
  if (urgency === "next-90d") return "text-accent-2";
  return "text-text-faint";
}

function InsightChip({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border border-border bg-panel px-2.5 py-2">
      <div className="num text-sm font-semibold text-text">{value}</div>
      <div className="text-[9px] uppercase tracking-wider text-text-faint">{label}</div>
    </div>
  );
}

function CatalystRow({ item, onOpen }: { item: CatalystItem; onOpen: (e: BiopharmaEvent) => void }) {
  const e = item.event;
  return (
    <button
      onClick={() => onOpen(e)}
      className="group grid grid-cols-[88px_1fr] gap-3 rounded-lg border border-border bg-panel p-3 text-left transition-colors hover:border-border-strong"
      aria-label={`Open catalyst details for ${e.company} — ${e.headline}`}
    >
      <div className="flex flex-col items-start gap-1.5 border-r border-border pr-3">
        <span className={`num text-sm font-bold ${urgencyClass(item.urgency)}`}>{item.timing.label}</span>
        <span className="text-[9px] uppercase tracking-wider text-text-faint">
          {urgencyLabel(item.urgency)}
        </span>
        <span className={`rounded border px-1.5 py-0.5 text-[9px] uppercase tracking-wider ${priorityClass(item.priority)}`}>
          {item.priority} priority
        </span>
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="num text-sm font-bold text-text">{e.symbol}</span>
          <span className="truncate text-xs text-text-dim">{e.company}</span>
          <span className="rounded border border-border-strong bg-panel-2 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-text-faint">
            {categoryLabel(item.category)}
          </span>
        </div>
        <p className="mt-1 text-[13px] leading-snug text-text group-hover:text-text">
          {e.headline}
        </p>
        <p className="mt-1.5 text-[12px] leading-snug text-text-dim">{item.insight}</p>
        <p className="mt-1.5 line-clamp-2 text-[10px] italic leading-snug text-text-faint">
          Evidence: {item.evidence}
        </p>
      </div>
    </button>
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
  const dated = items.filter((i) => i.timing.kind !== "tba");
  const tba = items.filter((i) => i.timing.kind === "tba");

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 px-4 py-3">
      <div className="rounded-lg border border-border bg-panel-2/40 p-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-text-dim">
              Catalyst calendar
            </div>
            <p className="mt-1 max-w-xl text-[12px] leading-snug text-text-faint">
              Source-backed upcoming PDUFA, regulatory, readout, conference, and deal-close catalysts derived from the refreshed biopharma news feed. No scraped proprietary calendar; timing is shown only when stated by the source.
            </p>
          </div>
          <div className="text-right text-[10px] uppercase tracking-wider text-text-faint">
            Auto-refreshes with feed
          </div>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-2">
          <InsightChip label="Total" value={stats.total} />
          <InsightChip label="Next 30D" value={stats.next30} />
          <InsightChip label="Next 90D" value={stats.next90} />
          <InsightChip label="High priority" value={stats.highPriority} />
        </div>
        {stats.timingTba > 0 && (
          <p className="mt-2 text-[10px] italic text-text-faint">
            {stats.timingTba} catalyst{stats.timingTba === 1 ? "" : "s"} need follow-up because the source did not pin timing.
          </p>
        )}
      </div>

      {items.length === 0 ? (
        <div className="rounded-lg border border-border bg-panel px-4 py-8 text-center">
          <p className="text-sm text-text-dim">No upcoming catalysts detected in the current 7-day feed.</p>
          <p className="mt-1 text-xs text-text-faint">
            The tab will populate automatically when source headlines mention PDUFA dates, expected readouts, conference presentations, or scheduled decisions.
          </p>
        </div>
      ) : (
        <>
          {dated.length > 0 && (
            <section className="flex flex-col gap-2">
              <div className="flex items-center gap-2 px-1">
                <span className="text-[10px] uppercase tracking-wider text-text-faint">Dated / windowed</span>
                <span className="h-px flex-1 bg-border" />
              </div>
              {dated.map((item) => (
                <CatalystRow key={item.id} item={item} onOpen={onOpen} />
              ))}
            </section>
          )}

          {tba.length > 0 && (
            <section className="flex flex-col gap-2">
              <div className="mt-1 flex items-center gap-2 px-1">
                <span className="text-[10px] uppercase tracking-wider text-text-faint">Timing to verify</span>
                <span className="h-px flex-1 bg-border" />
              </div>
              {tba.map((item) => (
                <CatalystRow key={item.id} item={item} onOpen={onOpen} />
              ))}
            </section>
          )}
        </>
      )}
    </div>
  );
}
