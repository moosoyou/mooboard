import type { Holding } from "@/lib/usePortfolio";
import type { UniverseChange } from "@/components/biopharma/trialChange/changeFormat";

/**
 * Cross the user's LOCAL holdings with the universe change feed — "trials with
 * material changes among names you hold." Pure: no I/O, no fetch. The caller
 * reads holdings from localStorage (usePortfolio) and the changes from the
 * already-universe-wide feed; the intersection happens entirely in the browser,
 * so holdings never leave the device. Sponsor-only rows (symbols=[]) can't match
 * a ticker and are dropped.
 */

export interface HoldingCrossRow {
  change: UniverseChange;
  /** The held ticker(s) that matched this change's covered symbols (uppercase). */
  matchedSymbols: string[];
}

/** Uppercased, de-duplicated set of held tickers. */
export function heldSymbolSet(holdings: Holding[]): Set<string> {
  return new Set(holdings.map((h) => h.symbol.trim().toUpperCase()).filter(Boolean));
}

/** The change's covered symbols that the user holds (case-insensitive match).
 * Empty for a sponsor-only row (no tickers) or a name the user doesn't hold. */
export function matchedHeldSymbols(change: UniverseChange, held: Set<string>): string[] {
  if (change.symbols.length === 0) return [];
  return change.symbols.filter((s) => held.has(s.trim().toUpperCase()));
}

/**
 * Changes that touch a held ticker, tagged with the match(es), preserving the
 * input order (the feed is already newest-first / severity-sorted upstream).
 * Empty holdings → [] (nothing to cross).
 */
export function crossHoldingsWithChanges(holdings: Holding[], changes: UniverseChange[]): HoldingCrossRow[] {
  const held = heldSymbolSet(holdings);
  if (held.size === 0) return [];
  const out: HoldingCrossRow[] = [];
  for (const change of changes) {
    const matchedSymbols = matchedHeldSymbols(change, held);
    if (matchedSymbols.length > 0) out.push({ change, matchedSymbols });
  }
  return out;
}
