"use client";

import { useMemo } from "react";
import { daysUntil, formatRange, isLive, upcomingConferences } from "@/lib/biopharma/conferences";

/**
 * Major-conference strip — lives INSIDE the Catalyst tab (conferences are
 * catalyst anchors), so it adds no new tab. Mobile-first: one horizontally
 * scrollable row of compact chips instead of a table that would crush small
 * screens.
 *
 * Honesty rules: dates are organizer-published (curated list, each entry
 * verified against the official page — see lib/biopharma/conferences.ts);
 * conferences whose dates we could not verify are excluded, not estimated.
 * Data readouts at these meetings surface in the catalyst feed below as
 * company-reported events — the strip never implies it tracks abstracts.
 */
export function ConferenceStrip() {
  // Computed client-side; the list is static so no query is needed.
  const rows = useMemo(() => upcomingConferences(new Date()), []);

  if (rows.length === 0) return null;

  return (
    <section className="border-b border-border bg-panel/40 px-4 py-2">
      <div className="mx-auto max-w-5xl">
        <div className="flex items-baseline gap-2 px-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-text-dim">Major conferences</span>
          <span className="text-[9px] uppercase tracking-wider text-text-faint">
            {rows.length} tracked · dates per organizers
          </span>
        </div>
        <div className="mt-1.5 flex snap-x snap-mandatory gap-1.5 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {rows.map((c) => {
            const now = new Date();
            const live = isLive(c, now);
            const d = daysUntil(c, now);
            return (
              <a
                key={c.id}
                href={c.sourceUrl}
                target="_blank"
                rel="noreferrer"
                title={`${c.name}${c.location ? ` · ${c.location}` : ""} · official page ↗`}
                className="flex shrink-0 snap-start items-center gap-2 rounded-md border border-border bg-panel px-2.5 py-1.5 transition hover:border-text-faint"
              >
                <span className="text-[12px] font-semibold text-text">{c.shortName}</span>
                <span className="num text-[10px] text-text-faint">{formatRange(c.start, c.end)}</span>
                {c.location && <span className="hidden text-[10px] text-text-faint sm:inline">{c.location}</span>}
                {live ? (
                  <span className="rounded bg-accent px-1 py-px text-[9px] font-bold uppercase tracking-wider text-bg">
                    Live
                  </span>
                ) : d > 0 ? (
                  <span className="rounded border border-border px-1 py-px text-[9px] uppercase tracking-wider text-text-dim">
                    {d}d
                  </span>
                ) : (
                  <span className="rounded border border-border px-1 py-px text-[9px] uppercase tracking-wider text-text-faint">
                    ended
                  </span>
                )}
              </a>
            );
          })}
        </div>
        <p className="px-1 text-[9px] leading-snug text-text-faint">
          Abstract titles aren’t tracked here — company-reported readouts appear as catalysts below.
        </p>
      </div>
    </section>
  );
}
