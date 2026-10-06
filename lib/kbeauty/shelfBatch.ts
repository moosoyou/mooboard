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

/** The markets whose 07:00 lanes the pause guard counts. Japan is not one: it
 *  is bot-checked on most days, and its own lanes are skipped by the rule
 *  above whenever it is. */
export const WESTERN_MARKETS = ["US", "UK", "DE", "FR", "ES"] as const;
/** Days the pause guard looks back over, today's 07:00 run included. */
export const PAUSE_WINDOW_DAYS = 7;
/** The 07:20 run pauses itself when the 07:00 run's Western lanes banked
 *  less than this share of their lane-days over the window. 96% when the
 *  guard was written (68 of 70 lane-days to 2026-10-06). */
export const PAUSE_BELOW = 0.9;

export interface PauseRead {
  banked: number;
  expected: number;
  /** Why the 07:20 run pauses, or null when it runs. */
  pause: string | null;
}

/** `date` minus `days` days, as a Seoul calendar date. */
export function daysBefore(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * The 07:20 run's pause guard. It adds requests to a day that already holds
 * the 07:00 reads, so when those reads are struggling it stands down rather
 * than add to the load: a lane-day counts as banked when the 07:00 run filed an
 * ok row for it; lanes are the 07:00 run's nodes × the Western markets, each
 * from its own `since`.
 */
export function pauseGuard(
  rows: { captureDate: string; node: string; marketplace: string; status: string }[],
  lanes: { node: string; marketplace: string; since?: string }[],
  date: string,
): PauseRead {
  const first = daysBefore(date, PAUSE_WINDOW_DAYS - 1);
  const days = Array.from({ length: PAUSE_WINDOW_DAYS }, (_, i) => daysBefore(date, PAUSE_WINDOW_DAYS - 1 - i));
  const wanted = new Set<string>();
  for (const l of lanes) for (const d of days) if (!l.since || d >= l.since) wanted.add(`${d}|${l.node}|${l.marketplace}`);
  const ok = new Set<string>();
  for (const r of rows) {
    const k = `${r.captureDate}|${r.node}|${r.marketplace}`;
    if (r.status === "ok" && r.captureDate >= first && wanted.has(k)) ok.add(k);
  }
  const banked = ok.size;
  const expected = wanted.size;
  if (expected === 0 || banked / expected >= PAUSE_BELOW) return { banked, expected, pause: null };
  return {
    banked,
    expected,
    pause: `the 07:00 KST run banked ${banked} of ${expected} Western lane-days over the last ${PAUSE_WINDOW_DAYS} days, under ${Math.round(PAUSE_BELOW * 100)}%`,
  };
}
