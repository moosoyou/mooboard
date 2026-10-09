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
 * The same holds for a refusal met inside the 07:20 run (`refusedThisRun`,
 * filled from each lane's verdict by `refusalOf` — a bot check, or a plain
 * 403/429/503): that market's later lists are not asked, so a refusal costs
 * at most the one request that met it.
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
  refusedThisRun: ReadonlyMap<string, string> = new Map(),
): string | null {
  if (!crossBatchApplies(batch, node)) return null;
  if ("unreadable" in refused) return "the 07:00 KST run's rows could not be read";
  const kind = refused.get(marketplace);
  if (kind) return `${kind} in the 07:00 KST run`;
  const now = refusedThisRun.get(marketplace);
  return now ? `${now} earlier in the 07:20 KST run` : null;
}

/** The markets whose 07:00 lanes the pause guard counts. Japan is not one: it
 *  is bot-checked on most days, and any list the 07:20 run adds there is
 *  skipped by the rule above whenever it is. */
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
 * The 07:20 run's pause guard. The lists that run adds put requests on a day
 * that already holds the 07:00 reads, so when those reads are struggling the
 * lists stand down rather than add to the load: a lane-day counts as banked
 * when the 07:00 run filed an ok row for it; lanes are the 07:00 run's nodes ×
 * the Western markets, each from its own `since`. It governs the added lists
 * only (`crossBatchApplies`): Japan's Makeup ladder is read whatever it says,
 * as a Western slump says nothing about Japan.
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
