import "server-only";
import { getYahooQuotesV7, getYahooQuoteSummary } from "../providers";
import {
  computeSectorRelative,
  isPlainUsTicker,
  parseShortInterest,
  type CompactPositioning,
} from "./positioningStats";

/** Same biotech benchmark the drawer card uses for its sector-relative move. */
const BENCHMARK = "^NBI";

/**
 * Batch positioning for the universe feed: short interest + same-day sector-
 * relative move for many tickers at once, reusing the drawer's pure compute.
 *
 * Cost shape: the shared quote leg collapses to ONE Yahoo v7 multi-symbol call
 * for all US tickers + the ^NBI benchmark; short interest is per-symbol Yahoo v10
 * quoteSummary (irreducibly N — no batch form), but with the SAME modules the
 * drawer requests so it shares the 6h server cache. Non-plain-US tickers
 * fast-exit with ZERO network (never fetched, never shown). Estimate revisions
 * are deliberately dropped (the compact chip shows two facts).
 */
export async function getPositionings(symbols: string[]): Promise<Record<string, CompactPositioning>> {
  const us = [...new Set(symbols.map((s) => s.trim().toUpperCase()).filter(isPlainUsTicker))];
  if (!us.length) return {};

  // One v7 call: every US sponsor day-move + the shared benchmark.
  const quotes = await getYahooQuotesV7([...us, BENCHMARK]).catch(
    () => ({}) as Record<string, { price: number; changePct: number }>,
  );
  const bench = quotes[BENCHMARK] ?? null;

  const out: Record<string, CompactPositioning> = {};
  await Promise.all(
    us.map(async (sym) => {
      // Same modules as the drawer card → shared 6h quoteSummary cache.
      const qs = await getYahooQuoteSummary(sym, ["defaultKeyStatistics", "earningsTrend"]).catch(() => null);
      out[sym] = {
        symbol: sym,
        shortInterest: parseShortInterest(qs?.defaultKeyStatistics),
        sectorRelative: computeSectorRelative(quotes[sym], bench, BENCHMARK),
      };
    }),
  );
  return out;
}
