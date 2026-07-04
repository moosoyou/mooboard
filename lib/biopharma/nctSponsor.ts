/**
 * Pure helpers for the nct→sponsor side table — a trial's ClinicalTrials.gov
 * lead-sponsor name, captured while banking and used as the universe feed's
 * fallback label when an NCT has no covered ticker. Mirrors the nct_ticker layer
 * (a SIDE TABLE, not the snapshot core): the cron captures pairs, the store
 * upserts them idempotently, the route joins them at read time. No I/O here.
 *
 * Unlike tickers (many-to-many, composite key), a trial has ONE lead sponsor at
 * a time, so nct_sponsor is keyed by nct_id alone — an upsert refreshes the
 * sponsor if it's ever renamed.
 */

export type NctSponsorPair = { nctId: string; sponsor: string };
export type NctSponsorRow = { nct_id: string; sponsor: string };

/**
 * Normalize + dedupe pairs before the upsert: trim, uppercase the NCT id, drop
 * any pair missing either leg, and collapse to ONE row per nct_id (first wins) —
 * nct_id is the table's PK, so a batch must never carry two rows for the same
 * NCT. The sponsor NAME is trimmed but NOT case-folded — it is a display label
 * (e.g. "Eli Lilly and Company") and must round-trip verbatim.
 */
export function normalizeNctSponsorPairs(pairs: NctSponsorPair[]): NctSponsorRow[] {
  const seen = new Set<string>();
  const rows: NctSponsorRow[] = [];
  for (const p of pairs) {
    const nct_id = (p.nctId ?? "").trim().toUpperCase();
    const sponsor = (p.sponsor ?? "").trim();
    if (!nct_id || !sponsor) continue;
    if (seen.has(nct_id)) continue;
    seen.add(nct_id);
    rows.push({ nct_id, sponsor });
  }
  return rows;
}
