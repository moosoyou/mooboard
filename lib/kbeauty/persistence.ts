/**
 * How steadily a listing holds a slot over a window of reads — the Track
 * record's measures (Shelf · Track record), defined once.
 *
 * Presence is the share of a window's reads on which a listing held a slot in
 * the top 100, every listing alike (a day not read is a gap, never an
 * absence). Its classes are the Track record's own: stayer, regular,
 * occasional. They are NOT History's or Companies' durable / transient, which
 * count a company's credited listings over another window, with days credited
 * to another owner counted as absent in History and left out in Companies
 * (history.ts DURABLE_RESIDENCY, TRANSIENT_RESIDENCY): the two vocabularies are
 * kept apart by name, and the Reference sets them side by side.
 *
 * Pure, and imports nothing: history.ts takes DEPTH and `rankPoints` from here
 * (its rank weight is the same per-read weight), and the Track record's fold
 * (trackRecord.ts) and the badge pilot read the classes from here.
 */

/** The depth of a broad list: ranks 1–100. */
export const DEPTH = 100;

/** Stayer: present on this share of the window's reads or more. */
export const STAYER_MIN = 0.8;
/** Regular: present on this share or more, and under STAYER_MIN. Under it, occasional. */
export const REGULAR_MIN = 0.4;

export type PersistenceClass = "STAYER" | "REGULAR" | "OCCASIONAL";

/** A presence (0–1) by class: 0.8 → STAYER, 0.4 → REGULAR, under 0.4 → OCCASIONAL. */
export function classOf(presence: number): PersistenceClass {
  return presence >= STAYER_MIN ? "STAYER" : presence >= REGULAR_MIN ? "REGULAR" : "OCCASIONAL";
}

/**
 * The median of a listing's ranks over the reads it held a slot: for an even
 * count, the mean of the two middle values (so it can print ".5"); null with
 * no rank.
 */
export function medianRank(ranks: readonly number[]): number | null {
  if (!ranks.length) return null;
  const s = [...ranks].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** A read's rank points: DEPTH − rank + 1 — 100 at #1, 1 at #100. A listing absent from a read gets 0 for it. */
export function rankPoints(rank: number): number {
  return DEPTH - rank + 1;
}
