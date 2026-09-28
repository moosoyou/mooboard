/**
 * Today as the READER's calendar date, "YYYY-MM-DD" — the as-of for every
 * "who owns this brand now" question the board answers client-side.
 *
 * Local, not UTC. `toISOString()` is still yesterday in Seoul until 09:00 KST,
 * so an ownership era that begins today would stay shut, and one that ended
 * today would still be credited, for the whole of a Korean morning.
 *
 * One helper, shared, because the pinned alternative already happened: the
 * Silicon2 billboard resolved ownership at a hard-coded 2026-07-25 while the
 * Universe panel beside it used the live date, so the two tabs could disagree
 * about who owns a brand — and a blue ticker is a claim that it can be bought
 * TODAY.
 */
export function todayIso(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}
