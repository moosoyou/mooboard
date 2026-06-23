import type { BiopharmaEvent } from "./types";
import { ageHours, rankScore, scoreRelevance } from "./sourceRelevance";

function eventQualityScore(event: BiopharmaEvent, nowSec: number): number {
  const rel = scoreRelevance({
    headline: event.headline,
    summary: event.facts.join(" "),
    source: event.source.name,
    url: event.source.url,
  });
  const coverageBoost = Math.min(event.coverageCount - 1, 5) * 3;
  return rankScore(rel.score, ageHours(event.source.datetime, nowSec)) + coverageBoost;
}

/**
 * Final card ordering: qualified cards are shown newest-first so the tab feels
 * like a timely live news board. Source/relevance/coverage still matter as
 * deterministic tie-breakers for items with the same timestamp.
 */
export function orderEventsNewestFirst(events: BiopharmaEvent[], nowSec: number): BiopharmaEvent[] {
  return [...events].sort((a, b) => {
    const byTime = b.source.datetime - a.source.datetime;
    if (byTime !== 0) return byTime;
    return eventQualityScore(b, nowSec) - eventQualityScore(a, nowSec);
  });
}
