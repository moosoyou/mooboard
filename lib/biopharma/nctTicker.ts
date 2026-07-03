/**
 * Pure helpers for the nct->ticker association layer. Kept free of server-only
 * imports so the flatten/normalize logic can be unit-tested and shared between
 * the cron (which produces the associations) and the Supabase store (which
 * persists them). No I/O here.
 *
 * The association is many-to-many by design: the covered universe is a union of
 * per-ticker resolvers over overlapping sponsors (aliases, subsidiaries,
 * co-sponsored trials), so the same NCT can legitimately be surfaced under more
 * than one covered ticker. A pair means "this NCT is surfaced under this covered
 * ticker," NOT "this ticker owns the trial" — the true lead sponsor may be an
 * uncovered entity. We therefore preserve every (nct, symbol) pair and merge on
 * a composite key rather than collapsing to a single symbol per NCT.
 */

export type NctTickerPair = { nctId: string; symbol: string };
export type NctTickerRow = { nct_id: string; symbol: string };

/** Flatten a `Map<nctId, Set<symbol>>` into (nctId, symbol) pairs, one per
 * association — the many-to-many form the cron accumulates while resolving the
 * universe. */
export function flattenAssociations(map: Map<string, Set<string>>): NctTickerPair[] {
  const pairs: NctTickerPair[] = [];
  for (const [nctId, symbols] of map) {
    for (const symbol of symbols) pairs.push({ nctId, symbol });
  }
  return pairs;
}

/**
 * Normalize + dedupe pairs before an idempotent upsert: trim, uppercase the NCT
 * id, drop any pair missing either leg, and dedupe on the composite (nct_id,
 * symbol) key so a re-run (or an NCT reached via two tickers) writes each
 * association exactly once. Symbols are trimmed but NOT case-folded — they are
 * the app's canonical tickers (e.g. "RO.SW", "4519.T") and must round-trip
 * verbatim.
 */
export function normalizeNctTickerPairs(pairs: NctTickerPair[]): NctTickerRow[] {
  const seen = new Set<string>();
  const rows: NctTickerRow[] = [];
  for (const p of pairs) {
    const nct_id = (p.nctId ?? "").trim().toUpperCase();
    const symbol = (p.symbol ?? "").trim();
    if (!nct_id || !symbol) continue;
    // JSON-encode the pair for the dedup key so it is unambiguous for any input
    // (no delimiter can straddle the field boundary).
    const key = JSON.stringify([nct_id, symbol]);
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ nct_id, symbol });
  }
  return rows;
}
