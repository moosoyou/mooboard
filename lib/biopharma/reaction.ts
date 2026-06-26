import "server-only";
import { getCandles, getNews } from "../providers";
import { classifyType } from "./classify";
import { computeMoveStats, toDateUTC, type ReactionProfile, type ReactionMove } from "./reactionStats";

// Headline types that plausibly move a biopharma stock — used to annotate the
// biggest historical moves with a likely driver.
const CATALYST_TYPES = new Set(["catalyst", "clinical", "regulatory", "deal"]);

/**
 * Price-reaction profile for a biopharma ticker: real biggest single-day moves
 * + volatility stats from ~1Y of daily candles, with each big move annotated
 * by a catalyst news headline from that day when one is available (a *possible*
 * driver — the move is fact, the attribution is a best-effort match). Returns
 * null when there isn't enough price history.
 */
export async function getReactionProfile(symbol: string): Promise<ReactionProfile | null> {
  const candles = await getCandles(symbol, "1day");
  if (!candles || candles.length < 30) return null;

  const stats = computeMoveStats(candles.map((c) => ({ time: c.time, close: c.close })));
  if (stats.sampleDays === 0) return null;

  // Map catalyst-type headlines to their day so we can annotate big moves.
  const byDate = new Map<string, { headline: string; source: string }>();
  try {
    const news = await getNews(symbol);
    for (const n of news) {
      const cls = classifyType(`${n.headline} ${n.summary ?? ""}`);
      if (!cls.certain || !CATALYST_TYPES.has(cls.type)) continue;
      const date = toDateUTC(n.datetime);
      if (!byDate.has(date)) byDate.set(date, { headline: n.headline, source: n.source });
    }
  } catch {
    // News is optional enrichment — never block the profile on it.
  }

  const topMoves: ReactionMove[] = stats.topMoves.map((m) => {
    const hit = byDate.get(m.date);
    return hit ? { ...m, headline: hit.headline, source: hit.source } : m;
  });

  return { symbol, window: "1Y", ...stats, topMoves, updatedAt: Date.now() };
}
