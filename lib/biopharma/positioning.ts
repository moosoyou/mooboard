import "server-only";
import { getQuotes, getYahooQuoteSummary } from "../providers";
import {
  computeSectorRelative,
  isPlainUsTicker,
  parseRevisions,
  parseShortInterest,
  type PositioningSignals,
} from "./positioningStats";

/** Nasdaq Biotech index — the sector benchmark the macro strip already uses for
 * its biotech-vs-market spread (RegimeStrip). A US index, so it's only a valid
 * comparison for US biopharma names. */
const BIOTECH_BENCHMARK = "^NBI";

/**
 * Market-positioning snapshot for a trial sponsor's ticker — factual, to sit
 * side-by-side with the trial's clinical detail. Three US-market signals:
 * same-day sector-relative move, short interest, and analyst estimate-revision
 * direction. All via existing providers (the Yahoo cookie+crumb path); no new
 * credential. Non-US tickers get honest blanks (usListed=false → every signal
 * null → "—" in the UI); a signal a source can't supply also stays null, never
 * a fabricated zero. States facts only — no interpretation lives here.
 */
export async function getPositioning(symbol: string): Promise<PositioningSignals> {
  const sym = symbol.toUpperCase();
  const base: PositioningSignals = {
    symbol: sym,
    usListed: isPlainUsTicker(sym),
    sectorRelative: null,
    shortInterest: null,
    revisions: null,
    updatedAt: Date.now(),
  };
  // US-market signals only — a non-US sponsor surfaces "—", not zeros.
  if (!base.usListed) return base;

  const [sector, qs] = await Promise.all([
    getQuotes([sym, BIOTECH_BENCHMARK])
      .then(([stock, bench]) => {
        // Never present a simulated quote as a factual positioning fact. In
        // keyless/demo mode the ^NBI leg is still a real Yahoo index quote, but
        // the sponsor leg falls back to a mock ("Demo" venue) — pairing them
        // would fabricate a same-day move. Blank the row instead, matching how
        // short interest / revisions blank when their source is unavailable.
        if (stock?.venue === "Demo" || bench?.venue === "Demo") return null;
        return computeSectorRelative(stock, bench, BIOTECH_BENCHMARK);
      })
      .catch(() => null),
    getYahooQuoteSummary(sym, ["defaultKeyStatistics", "earningsTrend"]).catch(() => null),
  ]);

  base.sectorRelative = sector;
  base.shortInterest = parseShortInterest(qs?.defaultKeyStatistics);
  base.revisions = parseRevisions(qs?.earningsTrend);
  return base;
}
