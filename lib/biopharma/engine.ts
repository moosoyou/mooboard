import "server-only";
import type { NewsItem } from "../types";
import { getNews, hasFinnhub } from "../providers";
import type { BiopharmaEvent, BiopharmaEventsResponse } from "./types";
import { BIOPHARMA_UNIVERSE, BIO_BY_SYMBOL } from "./universe";
import { buildEvent } from "./build";
import { demoEvents } from "./demo";
import {
  ageHours,
  feedMeta,
  isWithinWindow,
  rankScore,
  scoreRelevance,
  shouldDrop,
} from "./sourceRelevance";

/** Tickers to fetch live news for (top slice of the universe — bounded to stay
 * within the Finnhub free tier; one company-news call per ticker). */
const LIVE_LIMIT = 16;
/** Recent candidates considered per ticker before relevance filtering. */
const PER_TICKER = 5;
const MAX_EVENTS = 45;
/** Assembled-feed cache TTL — aligned with the ~5 min client poll so repeated
 * requests don't re-hit Finnhub, keeping us within the free tier. */
const LIVE_TTL = 5 * 60_000;

let liveCache: { exp: number; data: BiopharmaEventsResponse } | null = null;

/**
 * Build the biopharma event feed. Live (Finnhub company-news over the curated
 * universe) → rule-based events ranked by relevance + recency; no key → curated
 * demo set. Items older than the 7-day window are hidden. An empty live feed
 * returns [] (honest empty state), never demo. The assembled live feed is
 * cached for LIVE_TTL so `updatedAt` reflects real data age.
 */
export async function getBiopharmaEvents(): Promise<BiopharmaEventsResponse> {
  const now = Date.now();
  if (!hasFinnhub) {
    return { events: demoEvents(), mode: "demo", ...feedMeta(now) };
  }
  if (liveCache && liveCache.exp > now) return liveCache.data;

  const targets = BIOPHARMA_UNIVERSE.slice(0, LIVE_LIMIT);
  const lists = await Promise.all(
    targets.map(async (entry) => {
      try {
        const items = await getNews(entry.symbol);
        return { entry, items };
      } catch {
        return { entry, items: [] as NewsItem[] };
      }
    }),
  );

  // Score each candidate for source quality + biopharma relevance, drop pure
  // stock-opinion noise and out-of-window items, then rank by relevance MINUS a
  // recency penalty so the feed leads with fresh, meaningful events.
  const nowSec = Math.floor(now / 1000);
  const scored: { event: BiopharmaEvent; score: number }[] = [];
  const seen = new Set<string>();
  for (const { entry, items } of lists) {
    const recent = [...items].sort((a, b) => b.datetime - a.datetime).slice(0, PER_TICKER);
    for (const item of recent) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      const age = ageHours(item.datetime, nowSec);
      if (!isWithinWindow(age)) continue; // hide items older than the 7-day window
      const rel = scoreRelevance(item);
      if (shouldDrop(rel)) continue;
      const company = BIO_BY_SYMBOL.get(entry.symbol)?.company ?? entry.company;
      scored.push({
        event: buildEvent(item, entry, entry.symbol, company),
        score: rankScore(rel.score, age),
      });
    }
  }

  scored.sort((a, b) => b.score - a.score || b.event.source.datetime - a.event.source.datetime);
  const data: BiopharmaEventsResponse = {
    events: scored.slice(0, MAX_EVENTS).map((s) => s.event),
    mode: "live",
    ...feedMeta(now),
  };
  liveCache = { exp: now + LIVE_TTL, data };
  return data;
}
