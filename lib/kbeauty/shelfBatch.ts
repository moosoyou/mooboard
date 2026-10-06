import { isBoardLadder, type CollectionBatch } from "./nodes";

/**
 * The 07:20 run's rule about markets Amazon refused at 07:00 — pure, so the
 * cron route and the tests share one definition.
 *
 * Either marketplace → what Amazon refused it with in today's 07:00 run ("bot
 * check", "HTTP 503", …; `refusedMarkets` in the store, `refusalOf` in the
 * collector), or, when those rows could not be read, the read's error: a
 * question the run cannot answer is answered by not asking Amazon.
 */
export type RefusedAt0700 = ReadonlyMap<string, string> | { unreadable: string };

/**
 * True when the rule below can skip `node` in this run: a list the 07:20 run
 * adds to the day, never a board ladder and never anything in the 07:00 run.
 * The route reads the 07:00 rows only when some lane of the run is one.
 */
export function crossBatchApplies(batch: CollectionBatch, node: { key: string }): boolean {
  return batch === "b" && !isBoardLadder(node.key);
}

/**
 * Why the lane — `node` in `marketplace` — is not read in this run, or null
 * when it is.
 *
 * Batch "a" (07:00) never skips on this rule, and that is deliberate rather
 * than an omission: inside one run, a bot check on one lane has not predicted
 * the next — of the 22 lanes read later the same run in a market that had
 * just served one (2026-09-20 to 10-06), 8 banked fine. A list the 07:20 run
 * ADDS is different in kind. It puts requests on a day that already has its
 * 07:00 reads, so in a market Amazon refused at 07:00 — its bot check, or an
 * HTTP 403, 429 or 503, which the collector reads as "stop asking" too — it
 * is left unasked for the rest of the day: stop when refused, never try again
 * around it. A failure that is not a refusal (an empty page, a timeout) does
 * not count: it says nothing about whether Amazon wants the collector gone.
 *
 * A BOARD LADDER IS NEVER SKIPPED ON IT. Japan's Makeup ladder moved from the
 * end of the 07:00 run to the head of the 07:20 run for timing alone (see
 * nodes.ts); until then it was read right after the same Japanese lanes, bot
 * check or not, so reading it asks Amazon nothing the 07:00 run did not. And
 * the rule would have cost it most of its reads: over 2026-09-20 to 10-06
 * (17 days) Japan's 07:00 lanes served a bot check on 12 days, and Makeup
 * banked on 4 of those 12 and on 1 of the other 5 — the rule would have left
 * it 1 banked day where it has 5, against the 14 History needs to offer it.
 */
export function crossBatchSkip(
  batch: CollectionBatch,
  node: { key: string },
  marketplace: string,
  refused: RefusedAt0700,
): string | null {
  if (!crossBatchApplies(batch, node)) return null;
  if ("unreadable" in refused) return "the 07:00 KST run's rows could not be read";
  const kind = refused.get(marketplace);
  return kind ? `${kind} in the 07:00 KST run` : null;
}
