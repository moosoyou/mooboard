"use client";

import type { BiopharmaEvent } from "@/lib/biopharma/types";
import type { CatalystCalendarRow } from "@/lib/biopharma/catalystCalendarTypes";
import { buildPMLensSnapshot, type PMLensFocusCard, type PMLensTone } from "@/lib/biopharma/pmLens";

function toneClass(tone: PMLensTone): string {
  if (tone === "constructive") return "border-up/30 bg-up/5 text-up";
  if (tone === "caution") return "border-down/30 bg-down/5 text-down";
  return "border-accent-2/30 bg-accent-2/5 text-accent-2";
}

function Stat({ label, value, hint }: { label: string; value: number | string; hint: string }) {
  return (
    <div className="rounded-lg border border-border bg-panel/70 px-3 py-2">
      <div className="num text-lg font-semibold text-text">{value}</div>
      <div className="mt-0.5 text-[9px] font-semibold uppercase tracking-wider text-text-faint">{label}</div>
      <div className="mt-1 line-clamp-2 text-[10px] leading-snug text-text-faint">{hint}</div>
    </div>
  );
}

function FocusCard({ card, onOpen }: { card: PMLensFocusCard; onOpen: (event: BiopharmaEvent) => void }) {
  const clickable = !!card.event;
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-text-faint">{card.title}</div>
          <div className="mt-1 text-[12px] font-semibold leading-snug text-text">{card.kicker}</div>
        </div>
        <span className={`rounded-full border px-2 py-0.5 text-[9px] uppercase tracking-wider ${toneClass(card.tone)}`}>
          {card.tone}
        </span>
      </div>
      <p className="mt-2 line-clamp-3 text-[11px] leading-snug text-text-dim">{card.takeaway}</p>
      <div className="mt-2 rounded border border-border/70 bg-bg/40 px-2 py-1.5">
        <div className="text-[9px] font-semibold uppercase tracking-wider text-text-faint">PM question</div>
        <div className="mt-0.5 text-[10px] leading-snug text-text-dim">{card.question}</div>
      </div>
      <div className="mt-2 truncate text-[9px] uppercase tracking-wider text-text-faint">{card.sourceLabel}</div>
    </>
  );

  if (!clickable) {
    return <div className="flex h-full flex-col justify-start rounded-xl border border-border bg-panel p-3">{body}</div>;
  }

  return (
    <button
      onClick={() => onOpen(card.event!)}
      className="flex h-full w-full appearance-none flex-col justify-start rounded-xl border border-border bg-panel p-3 text-left transition hover:border-border-strong hover:bg-panel-2/60"
      aria-label={`Open ${card.title} event details`}
    >
      {body}
    </button>
  );
}

function SourceBar({ label, count, share }: { label: string; count: number; share: number }) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2 text-[9px] uppercase tracking-wider text-text-faint">
        <span>{label}</span>
        <span className="num">{count}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-border/70">
        <div className="h-full rounded-full bg-accent-2/70" style={{ width: `${Math.max(5, Math.round(share * 100))}%` }} />
      </div>
    </div>
  );
}

export function BiopharmaPMLens({
  events,
  calendarRows = [],
  onOpen,
}: {
  events: BiopharmaEvent[];
  calendarRows?: CatalystCalendarRow[];
  onOpen: (event: BiopharmaEvent) => void;
}) {
  const snapshot = buildPMLensSnapshot(events, Date.now(), calendarRows);
  const officialDenominator = snapshot.totalEvents + calendarRows.length;
  const officialShare = officialDenominator === 0 ? 0 : Math.round((snapshot.officialAnchors / officialDenominator) * 100);
  const visibleVerificationQueue = snapshot.verificationQueue.slice(0, 4);
  const hiddenVerificationCount = Math.max(0, snapshot.verificationQueue.length - visibleVerificationQueue.length);

  return (
    <div className="mx-auto max-w-5xl px-4 pt-3">
      <section className="overflow-hidden rounded-2xl border border-border bg-gradient-to-br from-panel-2/80 via-panel to-bg shadow-sm">
        <div className="border-b border-border/80 px-4 py-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-[0.24em] text-accent-2">
                Biopharma signal monitor
              </div>
              <h2 className="mt-1 text-sm font-semibold text-text">Source-anchored event cockpit</h2>
              <p className="mt-1 max-w-2xl text-[11px] leading-snug text-text-faint">
                Tracks official-source anchors, binary risk windows, clinical/regulatory signal,
                and capital-allocation read-through in a compact dashboard view.
              </p>
            </div>
            <div className="rounded-lg border border-accent-2/25 bg-accent-2/5 px-3 py-2 text-right">
              <div className="num text-lg font-semibold text-accent-2">{officialShare}%</div>
              <div className="text-[9px] uppercase tracking-wider text-text-faint">official anchored</div>
            </div>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
            <Stat label="events" value={snapshot.totalEvents} hint="Current source-filtered news feed window." />
            <Stat label="official anchors" value={snapshot.officialAnchors} hint="Company, filing, regulator, or conference-quality primary sources." />
            <Stat label="high confidence" value={snapshot.highConfidence} hint="Factual confidence strong enough for first-pass PM triage." />
            <Stat label="high-impact tape" value={snapshot.highImpactEvents} hint="Clinical, regulatory, or deal items with directional impact." />
            <Stat label="calendar-grade" value={snapshot.calendarGradeStats.calendarGradeReady} hint="Catalysts with official anchor plus source-stated timing." />
            <Stat label="verify queue" value={snapshot.verificationQueue.length} hint="Media-led or unpinned catalyst rows needing official/public checks." />
          </div>
        </div>

        <div className="grid gap-3 p-3 lg:grid-cols-[minmax(0,1fr)_260px]">
          <div className="grid gap-2 md:grid-cols-2">
            {snapshot.focusCards.map((card) => (
              <FocusCard key={card.id} card={card} onOpen={onOpen} />
            ))}
          </div>

          <aside className="rounded-xl border border-border bg-bg/35 p-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-text-dim">Official source operating system</div>
            <p className="mt-1 text-[10px] leading-snug text-text-faint">
              Calendar-grade events should graduate from media discovery to official verification before they drive positioning.
            </p>
            <div className="mt-3 space-y-2">
              {snapshot.officialSourceLanes.map((lane) => (
                <div key={lane.id} className="rounded-lg border border-border/70 bg-panel/50 px-2 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold text-text-dim">{lane.label}</span>
                    <span className="num rounded bg-panel-2 px-1.5 py-0.5 text-[9px] text-text-faint">{lane.currentAnchors}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1 text-[9px] uppercase tracking-wider">
                    <span className="text-accent-2/80">{lane.cadence}</span>
                    <span className="text-text-faint">· cal {lane.calendarAnchors}</span>
                    {lane.verificationQueue > 0 && <span className="text-accent">· verify {lane.verificationQueue}</span>}
                  </div>
                  <div className="mt-1 line-clamp-2 text-[10px] leading-snug text-text-faint">{lane.rationale}</div>
                </div>
              ))}
            </div>

            {snapshot.verificationQueue.length > 0 && (
              <div className="mt-3 border-t border-border/70 pt-3">
                <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-text-dim">Official verification queue</div>
                <div className="space-y-1.5">
                  {visibleVerificationQueue.map((item) => (
                    <div key={item.id} className="rounded border border-accent/20 bg-accent/5 px-2 py-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-semibold text-text-dim">{item.symbol} · {item.label}</span>
                        <span className="text-[9px] uppercase tracking-wider text-text-faint">{item.timing}</span>
                      </div>
                      <div className="mt-0.5 text-[9px] uppercase tracking-wider text-accent-2/80">{item.lane}</div>
                      <div className="mt-0.5 text-[10px] leading-snug text-text-faint">{item.reason}</div>
                    </div>
                  ))}
                  {hiddenVerificationCount > 0 && (
                    <div className="rounded border border-border/70 bg-panel/40 px-2 py-1.5 text-[10px] text-text-faint">
                      +{hiddenVerificationCount} more verification row{hiddenVerificationCount === 1 ? "" : "s"} in the queue
                    </div>
                  )}
                </div>
              </div>
            )}

            {snapshot.sourceMix.length > 0 && (
              <div className="mt-3 border-t border-border/70 pt-3">
                <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-text-dim">Source mix</div>
                <div className="space-y-2">
                  {snapshot.sourceMix.map((item) => (
                    <SourceBar key={item.label} label={item.label} count={item.count} share={item.share} />
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      </section>
    </div>
  );
}
