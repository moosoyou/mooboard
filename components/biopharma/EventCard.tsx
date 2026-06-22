"use client";

import type { BiopharmaEvent } from "@/lib/biopharma/types";
import { timeAgo } from "@/lib/format";
import {
  ConfidenceBadge,
  ImpactTag,
  ProvenanceBadge,
  SourceBadge,
  TagChip,
  TypeBadge,
} from "./badges";
import { SoWhatBlock } from "./SoWhatBlock";

export function EventCard({
  event,
  onOpen,
}: {
  event: BiopharmaEvent;
  onOpen: (e: BiopharmaEvent) => void;
}) {
  const tags = event.eventTags;
  const hasLink = event.source.url && event.source.url !== "#";

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-panel p-3 transition-colors hover:border-border-strong">
      {/* Header: identity + type + impact */}
      <button
        onClick={() => onOpen(event)}
        className="group flex items-start justify-between gap-3 text-left"
        aria-label={`Open details for ${event.company} — ${event.headline}`}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="num text-sm font-bold text-text">{event.symbol}</span>
            <span className="truncate text-xs text-text-dim">{event.company}</span>
            {event.asset && (
              <span className="truncate text-[11px] text-text-faint">· {event.asset}</span>
            )}
          </div>
          <div className="mt-1 text-[13px] leading-snug text-text group-hover:text-text">
            {event.headline}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <TypeBadge type={event.type} />
          <ImpactTag impact={event.impact} />
        </div>
      </button>

      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {tags.map((t) => (
            <TagChip key={t}>{t}</TagChip>
          ))}
        </div>
      )}

      {/* Facts (verbatim) — visually distinct from the So What below */}
      {event.facts.length > 1 && (
        <ul className="flex flex-col gap-0.5">
          {event.facts.slice(1).map((f, i) => (
            <li key={i} className="flex gap-1.5 text-[12px] leading-snug text-text-dim">
              <span className="text-text-faint" aria-hidden>
                ·
              </span>
              <span>{f}</span>
            </li>
          ))}
        </ul>
      )}

      <SoWhatBlock soWhat={event.soWhat} dense />

      {/* Footer: provenance / source quality / confidence + source link */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border/60 pt-2">
        <ProvenanceBadge provenance={event.provenance} />
        <SourceBadge tier={event.source.tier} />
        <ConfidenceBadge level={event.factualConfidence} kind="fact" />
        {event.coverageCount > 1 && (
          <span
            className="num text-[9px] uppercase tracking-wider text-text-faint"
            title={`${event.coverageCount} articles cover this event`}
          >
            {event.coverageCount} sources
          </span>
        )}
        {event.opinionLike && (
          <span
            className="text-[9px] uppercase tracking-wider italic text-text-faint"
            title="Reads like stock opinion (rating / price target / 'buy now') — shown because it also mentions biopharma topics"
          >
            Opinion-like
          </span>
        )}
        <span className="ml-auto flex items-center gap-2 text-[9px] uppercase tracking-wider text-text-faint">
          <span className="num normal-case">{timeAgo(event.source.datetime)}</span>
          {hasLink ? (
            <a
              href={event.source.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="text-accent-2 hover:underline"
            >
              {event.source.name} ↗
            </a>
          ) : (
            <span className="normal-case text-text-faint">{event.source.name}</span>
          )}
        </span>
      </div>
    </div>
  );
}
