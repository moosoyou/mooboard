import "server-only";
import type { NewsItem } from "../types";
import { getNews, hasFinnhub } from "../providers";
import type { BiopharmaEvent, BiopharmaEventsResponse } from "./types";
import { BIO_BY_SYMBOL, BIO_SYMBOLS } from "./universe";
import { buildEvent } from "./build";
import { demoEvents } from "./demo";
import { clusterEvents, dealFingerprint } from "./cluster";
import { selectNewsCandidates } from "./sourceSelection";
import { mentionsCompanyOrTicker } from "./sourceTrust";
import { orderEventsNewestFirst } from "./feedOrdering";
import {
  ageHours,
  feedMeta,
  isWithinWindow,
  scoreRelevance,
  shouldDrop,
} from "./sourceRelevance";

/** Fetch the full curated biopharma symbol set. One company-news call per unique
 * ticker; with the 5-minute assembled-feed cache this stays comfortably below
 * Finnhub's per-minute free-tier ceiling while avoiding blind spots in mid-cap
 * clinical/regulatory/deal names. */
const LIVE_SYMBOLS = BIO_SYMBOLS;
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

  const targets = LIVE_SYMBOLS.map((symbol) => BIO_BY_SYMBOL.get(symbol)).filter(
    (entry): entry is NonNullable<typeof entry> => !!entry,
  );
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
  // stock-opinion noise and out-of-window items.
  const nowSec = Math.floor(now / 1000);
  const candidates: BiopharmaEvent[] = [];
  const seen = new Set<string>();
  for (const { entry, items } of lists) {
    const selected = selectNewsCandidates(items);
    for (const item of selected) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      const age = ageHours(item.datetime, nowSec);
      if (!isWithinWindow(age)) continue; // hide items older than the 7-day window
      if (shouldDrop(scoreRelevance(item))) continue;
      const company = BIO_BY_SYMBOL.get(entry.symbol)?.company ?? entry.company;
      const text = `${item.headline} ${item.summary ?? ""}`;
      if (!mentionsCompanyOrTicker(item.headline, entry.symbol, company) && !dealFingerprint(text)) continue;
      candidates.push(buildEvent(item, entry, entry.symbol, company));
    }
  }

  // Cluster same-event articles into one card, then render qualified cards in
  // reverse-chronological order. Source quality/relevance remains a tie-breaker
  // inside identical timestamps, but the board should read like a live tape.
  const clustered = clusterEvents(candidates);
  const ordered = orderEventsNewestFirst(clustered, nowSec);
  const data: BiopharmaEventsResponse = {
    events: ordered.slice(0, MAX_EVENTS),
    mode: "live",
    ...feedMeta(now),
  };
  liveCache = { exp: now + LIVE_TTL, data };
  return data;
}
