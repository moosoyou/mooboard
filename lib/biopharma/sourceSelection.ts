import type { NewsItem } from "../types";
import { scoreRelevance, shouldDrop } from "./sourceRelevance";
import { canOriginateBiopharmaEvent } from "./sourceTrust";

/** Always scan more upstream headlines than we render per ticker: timely, high-
 * signal events are sometimes buried below generic stock/opinion posts in
 * Finnhub/Yahoo company-news feeds. */
export const RECENT_PER_TICKER = 8;
export const SCAN_PER_TICKER = 24;
export const MAX_SELECTED_PER_TICKER = 12;

function isHighSignal(item: NewsItem): boolean {
  const rel = scoreRelevance({
    headline: item.headline,
    summary: item.summary,
    source: item.source,
    url: item.url,
  });
  if (shouldDrop(rel)) return false;
  return rel.materialEventSubstance || rel.tier === "specialist" || rel.tier === "official_or_wire";
}

/**
 * Select per-ticker candidates for the event builder.
 *
 * Quantity: keep the freshest trusted-originating items so the feed remains timely.
 * Quality: additionally scan deeper and pull in high-signal clinical /
 * regulatory / deal / specialist / official items that would otherwise be
 * missed behind lower-signal market chatter.
 */
export function selectNewsCandidates(
  items: NewsItem[],
  opts: {
    recentLimit?: number;
    scanLimit?: number;
    maxSelected?: number;
  } = {},
): NewsItem[] {
  const recentLimit = opts.recentLimit ?? RECENT_PER_TICKER;
  const scanLimit = opts.scanLimit ?? SCAN_PER_TICKER;
  const maxSelected = opts.maxSelected ?? MAX_SELECTED_PER_TICKER;

  const sorted = [...items].sort((a, b) => b.datetime - a.datetime);
  const selected: NewsItem[] = [];
  const seen = new Set<string>();

  const scanWindow = sorted.slice(0, scanLimit);

  for (const item of scanWindow) {
    if (selected.length >= recentLimit) break;
    if (!canOriginateBiopharmaEvent(item)) continue;
    selected.push(item);
    seen.add(item.id);
  }

  for (const item of scanWindow) {
    if (selected.length >= maxSelected) break;
    if (seen.has(item.id)) continue;
    if (!isHighSignal(item)) continue;
    selected.push(item);
    seen.add(item.id);
  }

  return selected;
}
