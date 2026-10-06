import type { CollectionBatch } from "./nodes";

/**
 * The 07:20 run's rule about markets Amazon bot-checked at 07:00 — pure, so
 * the cron route and the tests share one definition.
 *
 * Either the set of marketplaces with a "bot_check p1"/"bot_check p2" run row
 * from today's 07:00 run, or, when those rows could not be read, the read's
 * error: a question the run cannot answer is answered by not asking Amazon.
 */
export type BotCheckedAt0700 = Set<string> | { unreadable: string };

/**
 * Why `marketplace` is not read in this run, or null when it is.
 *
 * Batch "a" (07:00) never skips on this rule, and that is deliberate rather
 * than an omission: inside one run, a bot check on one lane has not predicted
 * the next — of the 22 lanes read later the same run in a market that had
 * just served one (2026-09-20 to 10-06), 8 banked fine. The
 * 07:20 run is different in kind. It adds requests to a day that already has
 * its 07:00 reads, so a market that was blocked at 07:00 is left alone for the
 * rest of the day: stop when blocked, never try again around it.
 */
export function crossBatchSkip(batch: CollectionBatch, marketplace: string, botChecked: BotCheckedAt0700): string | null {
  if (batch !== "b") return null;
  if (!(botChecked instanceof Set)) return "the 07:00 KST run's rows could not be read";
  return botChecked.has(marketplace) ? "bot check in the 07:00 KST run" : null;
}
