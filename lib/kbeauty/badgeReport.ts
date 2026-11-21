import { badgeFloorText, badgeVerdict, bucketSeen, continuesRun, rereadBadgeText, type BadgeMarket, type BadgeState, type PageState, type RegionEnd, type VerdictInput, type VerdictReason } from "./badge";
import { haltEvents, seoulDate, slotsInProgress, unrequestedAttempts, type AttemptRow, type GateReading, type HaltEvent, type MorningRun } from "./badgeGate";
import type { SelectionBasis } from "./badgeSelect";
import { refusalOf } from "./collector";
import { spansTurnover, type MarketEvent } from "./history";
import { turnoverText, type TurnoverSubject } from "./historyText";

/**
 * "Bought in past month" badge pilot — the PRIVATE maintainer report (the
 * build spec's §8, display policy, and §10, the five answers; the spec is kept
 * with the owner, not in the repo). Pure: the rows go in, an HTML page and its
 * facts come out.
 * scripts/kbeauty-badge-report.mjs reads the rows (read-only) and writes the
 * page to a path outside the repo; nothing here is ever served by the board.
 *
 * It uses the Track record's words — track record #n, stayer, presence,
 * top-10 days — and keeps the badge's scope in every table: Amazon's own
 * rounded figure shown on the page of one variation (the one the page
 * displays), on ONE store, over a month it does not define. Third parties report it per
 * variation (child ASIN) and across all sellers; Amazon does not say whether
 * it covers the variation or its family, and the report says so rather than
 * settling it. "A broad estimate" is Amazon's word for the US figure only (a
 * forum reply, read as a search snippet); Japan's is Amazon Japan's own
 * rounded figure, worded in 点 (items) bought, the lowest value of its bucket,
 * never a count of units sold. A figure prints as a floor — the lowest value
 * of Amazon's bucket, not a count of purchases — with the badge text the
 * parser matched quoted beside it. No ceiling, no sum,
 * no price, no revenue, and never a US and a Japanese figure in one column or
 * one count: every table of badge figures, and every count of them, is per
 * market. US runs are read in parts at each market-wide turnover; Japan is
 * never labelled.
 *
 * NO PAGE IS KEPT, so none is linked or read here: each answer is its
 * observation row (status, final host and path, the body's length and
 * sha256, the verdict, its reason code and the parse's counts; of the page's
 * text only the product title and a shown badge's strict match). The parser
 * check works from that row alone.
 */

/* ── Rows ────────────────────────────────────────────────────────────── */

export interface RunRecord {
  marketplace: string;
  run_date: string;
  phase: "start" | "end";
  iso_week: string;
  slot: string;
  status: string | null;
  stop_state: string | null;
  reason: string | null;
  selected: number;
  requested: number;
  pages_ok: number;
  badges_shown: number;
  /** A count the database keeps (always 0 since owner SQL v3.8: no page is kept, so none can be lost); the gates still read it. */
  evidence_missing?: number;
  pilot_week: number | null;
  week_cap: number | null;
  gate: GateReading | null;
  selection: Partial<SelectionBasis> | null;
  region: string | null;
  written_at: string;
}

export interface ObsRecord {
  marketplace: string;
  asin: string;
  run_date: string;
  seq: number;
  requested_at: string;
  http_status: number | null;
  page_state: string;
  reason_code: string | null;
  final_host: string | null;
  final_path: string | null;
  body_length: number | null;
  body_sha256: string | null;
  served_asin: string | null;
  served_from: string | null;
  canonical_asin: string | null;
  redirect_to: string | null;
  bot_marker: string | null;
  page_title: string | null;
  badge_state: string | null;
  badge_text: string | null;
  badge_floor: number | null;
  region_hits: number | null;
  page_hits: number | null;
  unread_hits: number | null;
  other_locale: boolean | null;
  ratings_anchor: boolean | null;
  region_end: string | null;
  record_rank: number;
  latest_rank: number | null;
  presence: number | string;
  reads: number;
  top10_days: number;
  window_to: string;
}

export interface ReportInput {
  generatedAt: Date;
  control: { enabled: boolean; updated_at: string } | null;
  runs: readonly RunRecord[];
  attempts: readonly AttemptRow[];
  obs: readonly ObsRecord[];
  /** kb_run rows of the US and Japan (any list) from 7 days before each pilot day to the morning after. */
  kbRuns: readonly MorningRun[];
  /** The Beauty list's market-wide turnovers. */
  events: readonly MarketEvent[];
  /** `${market}|${asin}` → the board's title, for the K mark. */
  titles: Readonly<Record<string, string | null>>;
  attribute: (title: string, market: string) => string | null;
}

/* ── Words ───────────────────────────────────────────────────────────── */

/**
 * The scope note under "Track record and latest rank beside the badge" — the
 * build spec's §8 note, hedged (review rounds 3 and 4): Amazon publishes no
 * definition; "per variation" and "all sellers" are what third parties
 * (Keepa, sedori.co.jp, Analyzer.tools) report, not Amazon. Whether it covers
 * the variation or its family is an owner question. Market-neutral: the
 * US-only wording is in MARKET_SCOPE.
 */
export const BESIDE_SCOPE =
  "The badge is Amazon's own rounded figure, shown on the page of one variation (the one the page displays), on one Amazon store, over a month Amazon does not define; third parties report it as per variation (child ASIN) and across all sellers, and Amazon does not say whether it covers the variation or its family. Track record #n is the board's order of 30 days of daily reads of Amazon's Best Sellers rank, not a sales order; Amazon does not publish whether the rank covers one variation or the family. The two are set side by side, never combined.";
/** What each market's badge text says. "A broad estimate" is Amazon's word for the US figure only (spec §1: a Seller Central reply, read as a search snippet); Japan's figure is worded in 点 (items), never a count of units. */
export const MARKET_SCOPE: Record<"US" | "JP", string> = {
  US: 'US: the text says "bought in past month", a figure Amazon calls a broad estimate (an Amazon reply on Seller Central, read only as a search snippet).',
  JP: "Japan: Amazon Japan's own rounded figure, worded in 点 (items) bought or sold in the past month, the lowest value of its bucket, never a count of units sold; no Amazon word on how it is estimated was found.",
};
/** What the ≥ in front of every figure means (review round 4). */
export const FLOOR_NOTE = "≥ is the lowest value of Amazon's bucket (its \"+\" or 以上), a floor of Amazon's figure, not of purchases.";
/** Japan's rows rest on fewer reads than the board shows a lane with. */
export const BOARD_MIN_READS = 14;
export const jpThin = (reads: number) => `from ${reads} reads (the board shows ${BOARD_MIN_READS} or more)`;
export const NO_REVENUE =
  "No revenue floor: the badge is Amazon's own rounded figure shown on one variation's page (Amazon does not say whether it covers that variation or its family; in the US, a figure Amazon calls a broad estimate), over an undefined month, and prices are not read.";
/** What the quoted text is: the parser's match, not a copy of the page. */
export const MATCHED_TEXT_NOTE =
  "The quoted text is the badge text as the parser matched it, normalised (full-width digits read as plain ones): the whole US badge, and Japan's up to its verb (購入, お買い上げ or 売れ; what follows it, such as されました, is not part of the match).";
/** What is kept of each answer: no page, only its record (owner SQL v3.8). */
export const RECORD_NOTE =
  "No page is kept: each answer is its observation row alone — the status, the final host and path, the body's length and sha256, the verdict, its reason code and the parse's counts; of the page's text, only the product title (the seller's) and, on a shown badge, the badge text as the parser matched it. Nothing is stored in Storage.";
/** Who asks, and what a refusal does (owner decision, 27 Oct): the pilot names itself; a refusal halts it as before. */
export const REQUEST_NOTE =
  "Every request names the pilot: User-Agent MooboardBot/1.0 (+https://mooboard.xyz), with Accept and Accept-Language and nothing else, never a browser's User-Agent (owner decision, 27 Oct). Amazon may refuse a bot so named: every refusal (a bot check, a WAF answer, HTTP 403, 429 or 503) stops the run and halts the pilot, as any answer but a product page does. There is no retry and no fallback.";
/** What the parser check can and cannot do without a page. */
export const PARSER_NOTE =
  "With no page kept, the check re-reads what the row holds: a shown badge's matched text by today's strict pattern (it must read the whole text as one hit, to the same minimum), and the verdict and its reason by today's rules over the counts recorded at the run (the block's hits, badge-like texts the pattern did not read, another locale's text, the ratings anchor, how the block ended, which input named the variation); the block's hits are also held to be no more than the page's. It cannot catch a change of Amazon's markup the parse did not count: that shows as unparsed verdicts at the run.";
/** The two markets, each in its own table and its own count. */
const MARKETS = ["US", "JP"] as const;

const RUN_SUBJECT: TurnoverSubject = ["the run", "the runs"];
const plus = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/* ── Parts at market-wide turnovers (US) ─────────────────────────────── */

/** A run's label, as the board labels a reading of its 30 days (US only); null when none applies. */
export function runLabel(date: string, events: readonly MarketEvent[], market: string): string | null {
  if (market !== "US") return null;
  const l = spansTurnover([{ from: plus(date, -29), to: date }], events, "US");
  return turnoverText([{ who: `the run of ${date}`, ...l }], 1, RUN_SUBJECT);
}

/** Two runs are compared only when no market-wide turnover falls from the earlier run's first day (R₁ − 29) to the later run (R₂). Japan: always (never labelled). */
export function comparable(r1: string, r2: string, events: readonly MarketEvent[], market: string): boolean {
  if (market !== "US") return true;
  const from = plus(r1, -29);
  return !events.some((e) => e.date >= from && e.date <= r2);
}

/** The label a change across a turnover is shown under (both windows). */
export function pairLabel(r1: string, r2: string, events: readonly MarketEvent[]): string | null {
  const l = spansTurnover([{ from: plus(r1, -29), to: r1 }, { from: plus(r2, -29), to: r2 }], events, "US");
  return turnoverText([{ who: `the change from ${r1} to ${r2}`, ...l }], 1, ["the change", "the changes"]);
}

/* ── Facts ───────────────────────────────────────────────────────────── */

/**
 * A change of bucket for one listing between two runs, both its own page
 * (product → product: the same variation both times). A run that served
 * another variation for the listing is never compared (`otherVariation`).
 */
export interface BucketChange {
  market: string;
  asin: string;
  from: string;
  to: string;
  before: number;
  after: number;
  /** The matched badge texts of the two runs. */
  beforeText: string | null;
  afterText: string | null;
  /** Within a part: counted. Across a turnover: shown under its label, never counted. */
  withinPart: boolean;
  label: string | null;
}

/** A switch stamp on record: the control row as a slot's end row recorded it, or as read for the report. */
export interface SwitchStamp {
  at: string;
  enabled: boolean;
}

/** A halt event with its resume (see `ReportFacts.halts`). */
export type ReportHalt = HaltEvent & { resumed: boolean; resumedAt: string | null; offSince: string | null };

/** Halt events grouped one line per cause: one slot's stop, one morning's refusals, one missing morning. */
export interface HaltGroup {
  cause: "stop" | "refusal the morning after" | "missing morning";
  /** Where: "US 2026-11-18, bot_check" / "the morning after 2026-11-04" / "2026-11-19, the morning after 2026-11-18". */
  where: string;
  events: ReportHalt[];
  /** As its newest event: a halt holds while its newest event is newer than the switch. */
  resumed: boolean;
  resumedAt: string | null;
  offSince: string | null;
}

export interface ReportFacts {
  /**
   * Every halt event, with its resume: the earliest switch stamp on record
   * after it with the switch on (`resumedAt`), or, when every later stamp on
   * record is a switch-off, the latest of those (`offSince`: that change lifts
   * the halt, but the pilot asks nothing while off).
   */
  halts: ReportHalt[];
  /** The same events, one line per cause (a stop is often two or three events: its answer, its end row, a lost page). */
  haltGroups: HaltGroup[];
  /**
   * The halt events newer than the switch's last change as read for this
   * report (all of them when its time cannot be read): the next switch-on, or
   * any change of the switch, lifts every one of them, reviewed or not.
   */
  pendingHalts: ReportHalt[];
  /**
   * With the switch off: every halt event no switch-on on record has come
   * after (final review round 1). A switch-off lifts a halt as any change does,
   * so these are what the next switch-on resumes the pilot past — more than
   * `pendingHalts` when a switch-off came after a stop. Empty while the switch
   * is on or unreadable.
   */
  offHeld: ReportHalt[];
  switchStamps: SwitchStamp[];
  stops: RunRecord[];
  /** Started and never ended, older than 360 s: each halted the pilot until the switch was next changed after it. */
  unfinished: RunRecord[];
  /** Slots still running when the report was made (start row under 360 s old, no end row): not a halt yet. */
  inProgress: { marketplace: string; run_date: string; written_at: string; attempts: number; answered: number }[];
  /** Attempts with no observation, outside a slot still in progress, that may have been requested: each halted the pilot until the switch was next changed after it. */
  attemptsWithoutObs: AttemptRow[];
  /**
   * Attempt rows written but never requested (`unrequestedAttempts`): the app
   * could not confirm the insert and made no request; its run ended stopped /
   * attempt_refused, which halts the pilot. Not counted as requests — but the
   * row still counts toward the pilot's 4 weeks and the ramp (the app and the
   * database count ISO weeks holding any attempt row).
   */
  attemptsNotRequested: AttemptRow[];
  /**
   * Runs that ended "partial": the 180 s time budget, counted from the slot's
   * start (the gates' and the selection's reads included), ran out. Not a stop
   * and not a halt, and it does not hold the ramp; listed with when the slot
   * started (its start row) and its first and last requests.
   */
  partial: { marketplace: string; run_date: string; selected: number; requested: number; started: string | null; first: string | null; last: string | null }[];
  /**
   * `requested`: attempt rows, less those never requested (a slot with no end
   * row counts every attempt: it may have been); `weeks`: ISO weeks with a
   * request, on the same count.
   */
  reach: Record<string, { runDays: number; weeks: number; requested: number; stops: Record<string, number> }>;
  /**
   * `pages`: product pages, another variation's included (`otherAsin` of
   * them); `own`: the listing's own variation's, over which shown, absent and
   * unparsed are counted (Fill, spec §10).
   */
  fill: Record<string, { pages: number; own: number; shown: number; absent: number; unparsed: number; otherAsin: number; canonicalDiffers: number; notReached: number }>;
  changes: BucketChange[];
  /** Runs that served another variation for a listing: never compared (the badge is that variation's). */
  otherVariation: { market: string; asin: string; date: string; served: string | null; cell: string }[];
  /** Each product page's (or another variation's) row re-read (`recheck`): what the run recorded, what today's rules make of it, and why not when they differ. */
  parser: { asin: string; market: string; date: string; atRun: string; now: string; agrees: boolean; why: string[] }[];
  unseenBuckets: { market: string; asin: string; date: string; floor: number; text: string | null }[];
  /** Per run (one market each): track record #1–5 against #16–20, each cell a floor with its matched text. */
  separation: { market: string; date: string; label: string | null; reads: number | null; top: (string | null)[]; bottom: (string | null)[] }[];
  /**
   * Per pilot day and market, the kb_run rows of the next morning against the
   * 7 days before: `read` counts the lists the collector asked Amazon for (a
   * "skipped:" row, written without asking — the 07:20 run's pause guard or
   * refusal rule, or either run's time budget — is counted apart as
   * `skipped`; the h3 halt counts it as the list's row); `late` names the lists of the next morning
   * whose first row was captured after 09:00 KST (a rerun of the collector):
   * an h3 halt is fixed at 09:00 KST, so such a row does not lift it.
   */
  mornings: { day: string; market: string; read: number; skipped: number; banked: number; refused: number; late: string[]; before: { days: number; read: number; banked: number; refusedDays: number } }[];
}

const ok = (s: string) => continuesRun(s as PageState);
const cellOf = (o: ObsRecord): string => {
  if (!ok(o.page_state)) return o.page_state + (o.http_status != null ? ` (HTTP ${o.http_status})` : "");
  const prefix = o.page_state === "other_asin" ? `another variation (${o.served_asin}): ` : "";
  if (o.badge_state === "shown" && o.badge_floor != null) return prefix + badgeFloorText(o.badge_floor, o.badge_text);
  return prefix + (o.badge_state === "absent" ? "absent (no badge)" : "unparsed");
};
/** The floors' reading a stored reason code implies (the counts do not hold the minimums themselves). */
const floorsOf = (reason: string | null): VerdictInput["floors"] =>
  reason === "one_floor" ? "one" : reason === "floors_differ" ? "differ" : reason === "not_whole" ? "not_whole" : null;

/**
 * The parser check over one stored row, with no page (owner SQL v3.8): today's
 * verdict over the counts recorded at the run (`badgeVerdict`), and a shown
 * badge's matched text re-read by today's strict pattern (`rereadBadgeText`).
 * It agrees when both give what the run recorded — the verdict, its reason
 * and the minimum — and the block's hits are no more than the page's.
 */
export function recheck(o: ObsRecord): { verdict: { badge_state: BadgeState; reason: VerdictReason } | null; reread: number | null; agrees: boolean; why: string[] } {
  const why: string[] = [];
  const counts =
    o.region_hits != null && o.page_hits != null && o.unread_hits != null && o.other_locale != null && o.ratings_anchor != null && o.region_end != null
      ? { region_hits: Number(o.region_hits), page_hits: Number(o.page_hits), unread_hits: Number(o.unread_hits), other_locale: o.other_locale === true, ratings_anchor: o.ratings_anchor === true, region_end: o.region_end as RegionEnd }
      : null;
  if (!counts) return { verdict: null, reread: null, agrees: false, why: ["the row holds no parse counts"] };
  const verdict = badgeVerdict({
    served_from: o.served_from === "buy_box" || o.served_from === "canonical" ? o.served_from : null,
    served_asin: o.served_asin,
    canonical_asin: o.canonical_asin,
    ...counts,
    // A row with hits names how their minimums read in its reason; any other reason with hits cannot be read back (a disagreement).
    floors: floorsOf(o.reason_code) ?? (counts.region_hits > 0 ? "not_whole" : null),
  });
  if (verdict.badge_state !== o.badge_state) why.push(`the counts now give ${verdict.badge_state}`);
  if (verdict.reason !== o.reason_code) why.push(`the counts now give the reason ${verdict.reason}`);
  if (counts.region_hits > counts.page_hits) why.push("more hits in the block than on the page");
  let reread: number | null = null;
  if (o.badge_state === "shown") {
    reread = o.badge_text ? rereadBadgeText(o.badge_text, o.marketplace as BadgeMarket) : null;
    if (reread == null) why.push("today's pattern does not read the kept text whole");
    else if (reread !== Number(o.badge_floor)) why.push(`the kept text now reads ≥${reread.toLocaleString("en-US")}`);
  } else if (o.badge_text != null || o.badge_floor != null) why.push("a badge text or minimum kept with no shown badge");
  return { verdict, reread, agrees: why.length === 0, why };
}

/** One row as the parser check prints it: the verdict (a minimum as a floor with its matched text, never a bare count), its reason, its hits. */
const recordedRead = (o: ObsRecord): string => {
  const prefix = o.page_state === "other_asin" ? `another variation (${o.served_asin}): ` : "";
  const verdict = o.badge_state === "shown" && o.badge_floor != null ? `shown ${badgeFloorText(o.badge_floor, o.badge_text)}` : (o.badge_state ?? "no verdict");
  return `${prefix}${verdict} (${o.reason_code ?? "no reason"}) · ${o.region_hits ?? "–"} in the block / ${o.page_hits ?? "–"} on the page · ${o.unread_hits ?? "–"} unread`;
};
const recheckedRead = (o: ObsRecord, r: ReturnType<typeof recheck>): string => {
  if (!r.verdict) return "–";
  const text = o.badge_state !== "shown" ? "" : r.reread != null ? ` · the kept text re-reads ${badgeFloorText(r.reread, o.badge_text)}` : " · the kept text is not read whole";
  return `${r.verdict.badge_state} (${r.verdict.reason})${text}`;
};

/** What a row records of an answer, in one line: status, final address, the body's length and hash (its first 12 hex digits), reason code. */
export function recordLine(o: Pick<ObsRecord, "page_state" | "http_status" | "final_host" | "final_path" | "body_length" | "body_sha256" | "reason_code">): string {
  const where = o.final_host ? ` from ${o.final_host}${o.final_path ?? ""}` : "";
  const body = o.body_length != null && o.body_sha256 ? `, ${Number(o.body_length).toLocaleString("en-US")} bytes, sha256 ${o.body_sha256.slice(0, 12)}…` : ", no body read";
  return `${o.page_state} (${o.reason_code ?? "no reason"}), ${o.http_status != null ? `HTTP ${o.http_status}` : "no status"}${where}${body}`;
}

export function reportFacts(input: ReportInput): ReportFacts {
  const now = input.generatedAt;
  const today = seoulDate(now);
  const ends = input.runs.filter((r) => r.phase === "end");
  const endKey = new Set(ends.map((r) => `${r.marketplace}|${r.run_date}`));
  const slotKey = (r: { marketplace: string; run_date: string }) => `${r.marketplace}|${r.run_date}`;

  // A slot running as the report is made (its start row under 360 s old, no end row) is not a halt yet.
  const running = slotsInProgress(input.runs, now);
  const runningKey = new Set(running.map(slotKey));
  const obsKey = new Set(input.obs.map((o) => `${o.marketplace}|${o.run_date}|${o.seq}`));
  const answered = (a: AttemptRow) => obsKey.has(`${a.marketplace}|${a.run_date}|${a.seq}`);
  const inProgress = running.map((r) => {
    const mine = input.attempts.filter((a) => slotKey(a) === slotKey(r));
    return { marketplace: r.marketplace, run_date: r.run_date, written_at: r.written_at, attempts: mine.length, answered: mine.filter(answered).length };
  });

  // Safety: every halt event (as the gate reads them, from no slot of its own), and when the switch was turned on after it.
  const stamps = switchStamps(input.runs, input.control);
  const halts = haltEvents(
    {
      attempts: input.attempts,
      runs: input.runs,
      obs: input.obs.map((o) => ({ marketplace: o.marketplace, run_date: o.run_date, seq: o.seq, asin: o.asin, page_state: o.page_state, requested_at: o.requested_at })),
      mornings: input.kbRuns.filter((r) => r.marketplace === "US"),
      own: { marketplace: "", run_date: "" },
      inProgress: running.map((r) => ({ marketplace: r.marketplace, run_date: r.run_date })),
      today: plus(today, 1),
    },
    now,
  ).map((e) => {
    const after = stamps.filter((x) => Date.parse(x.at) > Date.parse(e.at));
    const on = after.find((x) => x.enabled);
    return { ...e, resumed: on != null, resumedAt: on?.at ?? null, offSince: !on && after.length ? after.at(-1)!.at : null };
  });
  // Newer than the switch's last change as read now: the next change of the switch lifts each one (an unreadable switch: all).
  const switchedAt = input.control ? Date.parse(input.control.updated_at) : NaN;
  const pendingHalts = halts.filter((h) => !Number.isFinite(switchedAt) || Date.parse(h.at) > switchedAt);
  // Switched off: a switch-off lifts a halt too, so the next switch-on resumes past every event no switch-on on record followed.
  const offHeld = input.control && !input.control.enabled ? halts.filter((h) => !h.resumedAt) : [];
  const stops = ends.filter((r) => r.status === "stopped");
  const unfinished = input.runs.filter((r) => r.phase === "start" && !endKey.has(slotKey(r)) && !runningKey.has(slotKey(r)));
  const unrequested = unrequestedAttempts(input.attempts, input.runs, input.obs);
  const neverRequested = (a: AttemptRow) => unrequested.has(`${a.marketplace}|${a.run_date}|${a.seq}`);
  const attemptsWithoutObs = input.attempts.filter((a) => !answered(a) && !runningKey.has(slotKey(a)) && !neverRequested(a));
  const attemptsNotRequested = input.attempts.filter(neverRequested);
  const partial = ends
    .filter((r) => r.status === "partial")
    .map((r) => {
      const times = input.obs.filter((o) => o.marketplace === r.marketplace && o.run_date === r.run_date).map((o) => o.requested_at).sort();
      const start = input.runs.find((x) => x.phase === "start" && x.marketplace === r.marketplace && x.run_date === r.run_date);
      return { marketplace: r.marketplace, run_date: r.run_date, selected: r.selected, requested: r.requested, started: start?.written_at ?? null, first: times[0] ?? null, last: times.at(-1) ?? null };
    });

  // The mornings after each pilot day, against the 7 days before it (US and Japan).
  const pilotDays = [...new Set(input.attempts.map((a) => a.run_date))].sort();
  /**
   * A "skipped:" row is written without asking Amazon: the 07:20 run's pause guard or its refusal rule (a refusal at
   * 07:00, or earlier in the same run), or either run's time budget. The h3 halt still counts it as that list's row.
   */
  const skippedRow = (r: MorningRun) => /^skipped:/.test(r.error ?? "");
  const dayRead = (market: string, d: string) => {
    const all = input.kbRuns.filter((r) => r.marketplace === market && r.capture_date === d);
    const rows = all.filter((r) => !skippedRow(r));
    const nodes = [...new Set(rows.map((r) => r.node))];
    const nine = Date.parse(`${d}T00:00:00.000Z`);
    return {
      read: nodes.length,
      skipped: new Set(all.filter(skippedRow).map((r) => r.node)).size,
      banked: nodes.filter((n) => rows.some((r) => r.node === n && r.status === "ok")).length,
      refused: rows.filter((r) => refusalOf(r.error)).length,
      // A list whose first row came after 09:00 KST (or whose times cannot be read): a rerun of the collector.
      late: nodes.filter((n) => {
        const first = Math.min(...rows.filter((r) => r.node === n).map((r) => Date.parse(r.captured_at)).map((t) => (Number.isFinite(t) ? t : Infinity)));
        return first > nine;
      }),
    };
  };
  const mornings = pilotDays.flatMap((day) =>
    ["US", "JP"].map((market) => {
      const m = dayRead(market, plus(day, 1));
      const before = Array.from({ length: 7 }, (_, i) => dayRead(market, plus(day, -7 + i))).filter((x) => x.read > 0);
      return {
        day,
        market,
        ...m,
        before: {
          days: before.length,
          read: before.reduce((a, x) => a + x.read, 0),
          banked: before.reduce((a, x) => a + x.banked, 0),
          refusedDays: before.filter((x) => x.refused > 0).length,
        },
      };
    }),
  );

  // Reach and fill, per market.
  const reach: ReportFacts["reach"] = {};
  const fill: ReportFacts["fill"] = {};
  for (const market of ["US", "JP"]) {
    const mine = ends.filter((r) => r.marketplace === market);
    const stopsBy: Record<string, number> = {};
    for (const r of mine.filter((x) => x.status === "stopped")) stopsBy[r.stop_state ?? "?"] = (stopsBy[r.stop_state ?? "?"] ?? 0) + 1;
    // Run days: the days a slot asked — an end row with requests, a kept answer, or a request made — whatever its end row says (final round 2).
    const runDays = new Set([
      ...askedSlots(input.runs, input.obs).filter((x) => x.marketplace === market).map((x) => x.run_date),
      ...input.attempts.filter((a) => a.marketplace === market && !neverRequested(a)).map((a) => a.run_date),
    ]);
    reach[market] = {
      runDays: runDays.size,
      weeks: new Set(input.attempts.filter((a) => a.marketplace === market && !neverRequested(a)).map((a) => a.iso_week)).size,
      requested: input.attempts.filter((a) => a.marketplace === market && !neverRequested(a)).length,
      stops: stopsBy,
    };
    const pages = input.obs.filter((o) => o.marketplace === market && ok(o.page_state));
    // Fill counts the listing's own pages: another variation's badge is that variation's (as Stability).
    const own = pages.filter((o) => o.page_state === "product");
    fill[market] = {
      pages: pages.length,
      own: own.length,
      shown: own.filter((o) => o.badge_state === "shown").length,
      absent: own.filter((o) => o.badge_state === "absent").length,
      unparsed: own.filter((o) => o.badge_state === "unparsed").length,
      otherAsin: pages.filter((o) => o.page_state === "other_asin").length,
      canonicalDiffers: pages.filter((o) => o.served_from === "canonical" || (o.canonical_asin != null && o.canonical_asin !== o.served_asin)).length,
      notReached: mine.reduce((a, r) => a + Math.max(0, r.selected - r.requested), 0),
    };
  }

  // Bucket changes, run to run, per listing — its own page both times (product → product: one variation), counted within a part only.
  const changes: BucketChange[] = [];
  const byAsin = new Map<string, ObsRecord[]>();
  for (const o of input.obs) byAsin.set(`${o.marketplace}|${o.asin}`, [...(byAsin.get(`${o.marketplace}|${o.asin}`) ?? []), o]);
  for (const [, rows] of byAsin) {
    const shown = rows
      .filter((o) => o.page_state === "product" && o.served_asin === o.asin && o.badge_state === "shown" && o.badge_floor != null)
      .sort((a, b) => a.run_date.localeCompare(b.run_date));
    for (let i = 1; i < shown.length; i++) {
      const [a, b] = [shown[i - 1], shown[i]];
      if (a.badge_floor === b.badge_floor) continue;
      const within = comparable(a.run_date, b.run_date, input.events, a.marketplace);
      changes.push({
        market: a.marketplace, asin: a.asin, from: a.run_date, to: b.run_date, before: a.badge_floor!, after: b.badge_floor!,
        beforeText: a.badge_text, afterText: b.badge_text,
        withinPart: within, label: within ? null : pairLabel(a.run_date, b.run_date, input.events),
      });
    }
  }

  // Another variation served for a listing: its badge is that variation's, never compared with the listing's own.
  const otherVariation = input.obs
    .filter((o) => o.page_state === "other_asin")
    .sort((a, b) => a.marketplace.localeCompare(b.marketplace) || a.run_date.localeCompare(b.run_date) || a.seq - b.seq)
    .map((o) => ({ market: o.marketplace, asin: o.asin, date: o.run_date, served: o.served_asin, cell: cellOf(o) }));

  // The parser check: each product page's row (or another variation's) re-read by today's rules — no page is kept.
  const parser: ReportFacts["parser"] = input.obs
    .filter((o) => ok(o.page_state))
    .map((o) => {
      const r = recheck(o);
      return { asin: o.asin, market: o.marketplace, date: o.run_date, atRun: recordedRead(o), now: recheckedRead(o, r), agrees: r.agrees, why: r.why };
    });
  const unseenBuckets = input.obs
    .filter((o) => o.badge_floor != null && !bucketSeen(o.marketplace as BadgeMarket, o.badge_floor))
    .map((o) => ({ market: o.marketplace, asin: o.asin, date: o.run_date, floor: o.badge_floor!, text: o.badge_text }));

  // Separation: within each run (one part, one market), track record #1–5 against #16–20.
  const separation: ReportFacts["separation"] = [];
  for (const r of askedSlots(input.runs, input.obs).sort((a, b) => a.marketplace.localeCompare(b.marketplace) || a.run_date.localeCompare(b.run_date))) {
    const rows = input.obs.filter((o) => o.marketplace === r.marketplace && o.run_date === r.run_date);
    // Each cell as everywhere else: another variation's floor always says so.
    const at = (lo: number, hi: number) => rows.filter((o) => o.record_rank >= lo && o.record_rank <= hi).sort((a, b) => a.record_rank - b.record_rank).map(cellOf);
    separation.push({ market: r.marketplace, date: r.run_date, label: runLabel(r.run_date, input.events, r.marketplace), reads: runReads(rows), top: at(1, 5), bottom: at(16, 20) });
  }

  return {
    halts, haltGroups: groupHalts(halts, input.runs), pendingHalts, offHeld, switchStamps: stamps, stops, unfinished, inProgress, attemptsWithoutObs, attemptsNotRequested, partial,
    reach, fill, changes, otherVariation, parser, unseenBuckets, separation, mornings,
  };
}

/**
 * The slots that asked: an end row with requests, or a slot with a kept
 * answer whatever its end row says — one whose own end row another
 * invocation wrote while it asked (h2 vi), or that never wrote one.
 */
function askedSlots(runs: readonly RunRecord[], obs: readonly { marketplace: string; run_date: string }[]): { marketplace: string; run_date: string }[] {
  const out = new Map<string, { marketplace: string; run_date: string }>();
  for (const r of runs) if (r.phase === "end" && r.requested > 0) out.set(`${r.marketplace}|${r.run_date}`, { marketplace: r.marketplace, run_date: r.run_date });
  for (const o of obs) out.set(`${o.marketplace}|${o.run_date}`, { marketplace: o.marketplace, run_date: o.run_date });
  return [...out.values()];
}

/** Halt events, one group per cause: each slot's events (h2), each pilot day's refusals the morning after (h1), each missing morning (h3). */
export function groupHalts(halts: readonly ReportHalt[], runs: readonly RunRecord[]): HaltGroup[] {
  const groups = new Map<string, HaltGroup>();
  for (const h of halts) {
    let k: string;
    let cause: HaltGroup["cause"];
    let where: string;
    if (h.kind === "h2" && h.slot) {
      k = `h2|${h.slot.marketplace}|${h.slot.run_date}`;
      cause = "stop";
      const end = runs.find((r) => r.phase === "end" && r.marketplace === h.slot!.marketplace && r.run_date === h.slot!.run_date);
      // A slot's end row that did not stop (h2 vi: another invocation's, written while the slot's run was asking) is named, never called missing.
      where = `${h.slot.marketplace} ${h.slot.run_date}${!end ? ", its end row missing" : end.status === "stopped" ? `, ${end.stop_state ?? "no stop state"}` : `, its end row ${end.status ?? "with no status"}`}`;
    } else if (h.kind === "h1") {
      k = `h1|${h.pilotDay ?? h.date}`;
      cause = "refusal the morning after";
      where = `the morning after ${h.pilotDay ?? "a pilot day"}`;
    } else if (h.kind === "h3") {
      k = `h3|${h.pilotDay ?? h.date}`;
      cause = "missing morning";
      where = h.pilotDay ? `${plus(h.pilotDay, 1)}, the morning after ${h.pilotDay}` : h.date;
    } else {
      k = `${h.kind}|${h.at}|${h.text}`;
      cause = "stop";
      where = h.text;
    }
    const g = groups.get(k) ?? { cause, where, events: [], resumed: false, resumedAt: null, offSince: null };
    g.events.push(h);
    groups.set(k, g);
  }
  return [...groups.values()].map((g) => {
    const newest = g.events.reduce((a, b) => (Date.parse(b.at) >= Date.parse(a.at) ? b : a));
    return { ...g, resumed: newest.resumed, resumedAt: newest.resumedAt, offSince: newest.offSince };
  });
}

const CAUSES: Record<HaltGroup["cause"], [string, string]> = {
  stop: ["stop", "stops"],
  "refusal the morning after": ["refusal the morning after", "refusals the morning after"],
  "missing morning": ["missing morning", "missing mornings"],
};

/** "1 stop (JP 2026-11-18, bot_check), 1 missing morning (2026-11-19, the morning after 2026-11-18)". */
export function haltSummary(groups: readonly HaltGroup[]): string {
  const byCause = new Map<HaltGroup["cause"], string[]>();
  for (const g of groups) byCause.set(g.cause, [...(byCause.get(g.cause) ?? []), g.where]);
  return [...byCause].map(([cause, wheres]) => `${wheres.length} ${CAUSES[cause][wheres.length === 1 ? 0 : 1]} (${wheres.join("; ")})`).join(", ");
}

/**
 * The lede's line on halts waiting for the switch (review round 5): any change
 * of the switch lifts every event older than it, reviewed or not, so the
 * owner reads how many are pending before the switch-on, not only per row.
 */
export function pendingLine(pending: readonly ReportHalt[], control: ReportInput["control"], offHeld: readonly ReportHalt[] = []): string {
  if (!control) return "The switch could not be read: every halt event below is taken as pending. Review each under Halts before any change of the switch.";
  // Switched off after a stop (final review round 1): that switch-off lifted it, yet the next switch-on is what resumes the pilot past it.
  if (offHeld.length > pending.length) {
    const newest = offHeld.reduce((a, b) => (Date.parse(b.at) >= Date.parse(a.at) ? b : a));
    return `The switch is off. Halt events with no switch-on on record after them: ${offHeld.length} (newest: ${esc(newest.text)}, ${esc(newest.at)}). A switch-off lifts a halt as any change does, so the next switch-on resumes the pilot past all of them; review each under Halts first.`;
  }
  if (!pending.length) return "No halt event is newer than the switch's last change.";
  const newest = pending.reduce((a, b) => (Date.parse(b.at) >= Date.parse(a.at) ? b : a));
  return `Halt events newer than the switch's last change: ${pending.length} (newest: ${esc(newest.text)}, ${esc(newest.at)}). Switching on lifts all of them; review each under Halts first.`;
}

/** The reads a run's lane rested on (the same for every listing of the run); null with no observation. */
function runReads(rows: readonly ObsRecord[]): number | null {
  const reads = rows.map((o) => Number(o.reads)).filter(Number.isFinite);
  return reads.length ? Math.min(...reads) : null;
}

/**
 * Every switch stamp on record, oldest first: each slot's end row keeps the
 * control row as that slot read it (gate.control: on or off, and its
 * updated_at), and the report reads it once more. A change no slot read is
 * not on record.
 */
export function switchStamps(runs: readonly RunRecord[], control: ReportInput["control"]): SwitchStamp[] {
  const seen = new Map<number, SwitchStamp>();
  const add = (c: { enabled: boolean; updated_at: string } | null | undefined) => {
    if (!c) return;
    const t = Date.parse(c.updated_at);
    if (!Number.isFinite(t) || seen.has(t)) return;
    seen.set(t, { at: new Date(t).toISOString(), enabled: c.enabled === true });
  };
  for (const r of runs) if (r.phase === "end") add(r.gate?.control);
  add(control);
  return [...seen.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v);
}

/* ── The page ────────────────────────────────────────────────────────── */

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const table = (head: string[], rows: string[][]) =>
  `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "–");

export function buildBadgeReport(input: ReportInput): { html: string; facts: ReportFacts } {
  const f = reportFacts(input);
  const kOf = (market: string, asin: string) => {
    const t = input.titles[`${market}|${asin}`];
    const b = t ? input.attribute(t, market) : null;
    return b ? `K: ${esc(b)}` : t ? "" : "untitled";
  };
  const ends = input.runs.filter((r) => r.phase === "end").sort((a, b) => a.run_date.localeCompare(b.run_date) || a.marketplace.localeCompare(b.marketplace));
  const s: string[] = [];
  /** Whether an item's own halt event (an h2 of that part, slot and request) has been lifted, as the Halts table's Resumed column says. */
  const heldState = (part: HaltEvent["part"], slot: { marketplace: string; run_date: string }, seq?: number) => {
    const h = f.halts.find((x) => x.kind === "h2" && x.part === part && x.slot?.marketplace === slot.marketplace && x.slot.run_date === slot.run_date && (seq == null || x.seq === seq));
    if (!h) return "";
    return h.resumedAt ? ` — resumed ${esc(h.resumedAt)}` : h.offSince ? ` — <b>not resumed</b> (switched off since ${esc(h.offSince)})` : " — <b>not resumed</b>";
  };
  /**
   * What stopped a run, as recorded (no page is kept): the observation whose
   * state is the run's stop state, as its row records it; a request with no
   * observation (a failed write, the loop's own failure) named as such; a
   * refused attempt made no request at all.
   */
  const stopAnswer = (r: RunRecord): string => {
    if (r.stop_state === "attempt_refused") {
      const written = f.attemptsNotRequested.find((a) => a.marketplace === r.marketplace && a.run_date === r.run_date);
      if (written) return `no request: attempt ${written.seq} (${esc(written.asin)})'s row was written but never confirmed to the app, which made no request (see the reason)`;
      if (/could not be confirmed/.test(r.reason ?? "")) return "no request (the app could not confirm the attempt, and made no request; no attempt row was written; see the reason)";
      return "no request (the database refused the attempt; see the reason)";
    }
    const mine = input.obs.filter((x) => x.marketplace === r.marketplace && x.run_date === r.run_date).sort((a, b) => b.seq - a.seq);
    const match = mine.find((o) => o.page_state === r.stop_state);
    if (match) return `request ${match.seq} (${esc(match.asin)}): ${esc(recordLine(match))}`;
    const unanswered = input.attempts
      .filter((a) => a.marketplace === r.marketplace && a.run_date === r.run_date && !mine.some((o) => o.seq === a.seq))
      .sort((a, b) => b.seq - a.seq)[0];
    if (unanswered) return `request ${unanswered.seq} (${esc(unanswered.asin)}): its observation was never written, so nothing of its answer is on record (see the reason)`;
    return "no answer on record (see the reason)";
  };

  s.push(`<h1>Badge pilot — private report</h1>
<p class="lede">Generated ${esc(input.generatedAt.toISOString())}. Nothing here is public, and nothing in it is shown on the board. The switch is <b>${input.control ? (input.control.enabled ? "on" : "off") : "unreadable"}</b>${input.control ? `, last changed ${esc(input.control.updated_at)}` : ""}.</p>
<p class="${f.pendingHalts.length || f.offHeld.length ? "warn" : "note"}">${pendingLine(f.pendingHalts, input.control, f.offHeld)}</p>
<p class="scope">${esc(BESIDE_SCOPE)} ${esc(MARKET_SCOPE.US)} ${esc(MARKET_SCOPE.JP)} A US figure and a Japanese figure are never compared: every table of badge figures, and every count of them, is per market. ${esc(MATCHED_TEXT_NOTE)} ${esc(NO_REVENUE)}</p>
<p class="note">${esc(REQUEST_NOTE)} ${esc(RECORD_NOTE)}</p>`);

  // Run log.
  s.push(`<h2>Run log</h2>`);
  s.push(
    table(
      ["Date", "Market", "Slot", "Status", "What stopped it", "Reason", "Pilot week · cap", "Selected", "Requested", "Product pages", "Health (as read)", "Refused today", "Region"],
      ends.map((r) => {
        const g = r.gate;
        const health = g
          ? [g.own7 ? `own 7 days ${g.own7.banked}/${g.own7.expected}${g.own7.pass ? "" : " (fails)"}` : "", g.western90 ? `Western 90% ${g.western90.banked}/${g.western90.expected}${g.western90.pass ? "" : " (fails)"}` : "", `mode ${g.mode}`].filter(Boolean).join("; ")
          : "–";
        return [
          esc(r.run_date), esc(r.marketplace), esc(r.slot), esc(r.status), esc(r.stop_state ?? ""), esc(r.reason ?? ""),
          r.pilot_week != null ? `${r.pilot_week} · ${r.week_cap}` : "–", String(r.selected), String(r.requested), String(r.pages_ok),
          esc(health), esc(g?.refusedToday ? Object.entries(g.refusedToday).map(([m, k]) => `${m}: ${k}`).join(", ") || "none" : "–"), esc(r.region ?? ""),
        ];
      }),
    ),
  );
  if (f.unfinished.length)
    s.push(
      `<p class="warn">Started and never ended (each halted the pilot until the switch was next changed after it; the Resumed column under Halts): ${f.unfinished.map((r) => `${esc(r.marketplace)} ${esc(r.run_date)}${heldState("iii", r)}`).join("; ")}.</p>`,
    );
  if (f.inProgress.length)
    s.push(
      `<p class="note">In progress as this report was made (a start row under 360 s old, no end row yet — not a halt; make the report again once it has ended): ${f.inProgress
        .map((r) => `${esc(r.marketplace)} ${esc(r.run_date)}, started ${esc(r.written_at)}, ${r.attempts} request${r.attempts === 1 ? "" : "s"} so far, ${r.answered} recorded`)
        .join("; ")}.</p>`,
    );

  // Safety.
  s.push(`<h2>Safety</h2><h3>The mornings after each pilot day, against the 7 days before</h3>`);
  s.push(
    table(
      ["Pilot day", "Market", "Next morning: lists read", "banked", "refusals", "skipped (not asked)", "first row after 09:00 KST", "7 days before: days", "lists read", "banked", "days with a refusal"],
      f.mornings.map((m) => [
        esc(m.day), esc(m.market), String(m.read), String(m.banked), String(m.refused), String(m.skipped), m.late.length ? `<b>${esc(m.late.join(", "))}</b>` : "–",
        String(m.before.days), String(m.before.read), String(m.before.banked), String(m.before.refusedDays),
      ]),
    ),
  );
  s.push(
    `<p class="note">Lists read: the lists the collector asked Amazon for; a "skipped:" row (the 07:20 run's pause guard, a refusal at 07:00 or earlier in the 07:20 run, or either run's time budget) asked nothing and is counted apart; it still counts as that list's row for the 09:00 KST check (a skipped US Beauty or Facial skin care row by 09:00 KST is not a missing morning). A list whose first row came after 09:00 KST was written by a later run of the collector: a missing US morning (Beauty or Facial skin care) is fixed at 09:00 KST, and a row written after it does not lift the halt.</p>`,
  );
  s.push(`<h3>Halts</h3>`);
  /** A stop (h2) keeps its ISO week stopped, in both markets, even once switched on (gate 9; the database's v3.3 rule). */
  const resumedCell = (h: { resumedAt: string | null; offSince: string | null }, stop: boolean) =>
    h.resumedAt
      ? `yes — the switch was changed (on) at ${esc(h.resumedAt)}${stop ? "; the rest of the stop's ISO week stays stopped" : ""}`
      : h.offSince
        ? `<b>no</b> — the switch was changed after it and is off (${esc(h.offSince)}); the next switch-on resumes the pilot${stop ? ", from the ISO week after the stop's at the earliest" : ""}`
        : "<b>no</b>";
  if (f.haltGroups.length) {
    s.push(`<p>One line per cause: ${esc(haltSummary(f.haltGroups))}.</p>`);
    s.push(table(["Cause", "Where", "Events", "First event", "Resumed"], f.haltGroups.map((g) => [esc(g.cause), esc(g.where), String(g.events.length), esc(g.events[0].at), resumedCell(g, g.cause === "stop")])));
    s.push(`<h3>Halt events (detail)</h3>`);
    s.push(table(["When", "Kind", "What", "Resumed"], f.halts.map((h) => [esc(h.at), esc(h.kind), esc(h.text), resumedCell(h, h.kind === "h2")])));
  } else s.push("<p>No halt event.</p>");
  s.push(
    `<p class="note">A halt holds while its event is newer than the switch's last change, and ANY change lifts it — a switch-off included (the switch's note cannot be edited: owner SQL v3.4); switched off, the pilot asks nothing. After a stop, the rest of its ISO week asks nothing, in either market, even once switched on. A slot that never finished, and a request with no recorded answer, are dated 6 minutes after they began — when they became unfinished — so a switch change made while the slot was still running does not lift them (owner SQL v3.5 dates them the same way). A missing US morning is fixed at 09:00 KST: rows a later run of the collector writes for that morning do not lift it. Resume times come from the switch as each slot's end row recorded it, and as read for this report (${f.switchStamps.length} stamp${f.switchStamps.length === 1 ? "" : "s"} on record): the time shown is the earliest change on record after the event that left the switch on, and a change that no slot read is not on record.</p>`,
  );
  s.push(`<h3>Stops</h3>`);
  s.push(
    f.stops.length
      ? table(
          ["Date", "Market", "What stopped it", "Reason", "The answer"],
          f.stops.map((r) => [esc(r.run_date), esc(r.marketplace), esc(r.stop_state), esc(r.reason), stopAnswer(r)]),
        )
      : "<p>No run stopped.</p>",
  );
  if (f.attemptsWithoutObs.length)
    s.push(
      `<p class="warn">Requests allowed and never recorded (each halted the pilot until the switch was next changed after it; the Resumed column under Halts): ${f.attemptsWithoutObs.map((a) => `${esc(a.marketplace)} ${esc(a.run_date)} #${a.seq} (${esc(a.asin)})${heldState("iv", a, a.seq)}`).join("; ")}.</p>`,
    );
  if (f.attemptsNotRequested.length)
    s.push(
      `<p class="warn">Attempt rows written, no request made (the app could not confirm the row, so it asked nothing; its run stopped, which halted the pilot until the switch was next changed after it; not counted as requests, though the row counts toward the pilot's 4 weeks and the ramp's step; after its halt the cap never rises above that of the last week, up to its own, that made a request): ${f.attemptsNotRequested.map((a) => `${esc(a.marketplace)} ${esc(a.run_date)} #${a.seq} (${esc(a.asin)})${heldState("iv", a, a.seq)}`).join("; ")}.</p>`,
    );
  if (f.partial.length)
    s.push(
      `<p class="warn">Runs that ended partial — the 180 s time budget, counted from the slot's start (the gates' and the selection's reads included), ran out. Not a stop and not a halt (spec §6): a partial run neither halts nor holds the ramp, and the next slot runs on its own at its week's cap (the ramp's next step, unless an earlier halt has frozen it). To review first, switch off outside the slot window. ${f.partial
        .map(
          (r) =>
            `${esc(r.marketplace)} ${esc(r.run_date)}, ${r.requested} of ${r.selected} requested${r.started ? `, the slot started at ${esc(r.started)}` : ""}${r.first && r.last ? `, the first request at ${esc(r.first)} and the last at ${esc(r.last)} (a fixed 6 s pause between two)` : ""}`,
        )
        .join("; ")}.</p>`,
    );

  // Coverage.
  s.push(`<h2>Coverage</h2>`);
  s.push(
    table(
      ["Market", "Run days", "ISO weeks with a request", "Requested", "Product pages", "Another variation", "Own variation", "Shown", "Absent", "Unparsed", "Canonical ≠ buy-box", "Selected, not reached"],
      ["US", "JP"].map((m) => {
        const r = f.reach[m];
        const x = f.fill[m];
        return [m, String(r.runDays), String(r.weeks), String(r.requested), String(x.pages), String(x.otherAsin), String(x.own), String(x.shown), String(x.absent), String(x.unparsed), String(x.canonicalDiffers), String(x.notReached)];
      }),
    ),
  );

  // Per ASIN, one table per market.
  for (const market of MARKETS) {
    const rows = input.obs.filter((o) => o.marketplace === market);
    if (!rows.length) {
      s.push(`<h2>${market}: per listing</h2><p>No request in this market.</p>`);
      continue;
    }
    const dates = [...new Set(rows.map((o) => o.run_date))].sort();
    const asins = [...new Set(rows.map((o) => o.asin))];
    const latest = (asin: string) => rows.filter((o) => o.asin === asin).sort((a, b) => b.run_date.localeCompare(a.run_date))[0];
    asins.sort((a, b) => latest(a).record_rank - latest(b).record_rank || a.localeCompare(b));
    s.push(`<h2>${market}: per listing</h2><p class="note">${esc(MARKET_SCOPE[market])} The badge's minimum, printed as a floor, with the badge text as matched; ${esc(FLOOR_NOTE)} At selection, the board's own figures. A blank cell: not requested that run (beyond its cap, after a stop, not selected that day, or not reached by a partial run); a request with no recorded answer is listed under Safety. ${market === "US" ? "Runs are read in parts at each market-wide turnover." : "Japan is never labelled by a turnover."}</p>`);
    s.push(
      table(
        ["Listing", "K by the board's matcher", "Track record #n", "Latest rank", "Presence", "Top-10 days", ...dates.map((d) => `${d}${runLabel(d, input.events, market) ? " †" : ""}`)],
        asins.map((asin) => {
          const l = latest(asin);
          const reads = Number(l.reads);
          return [
            esc(asin), kOf(market, asin), `#${l.record_rank}`, String(l.latest_rank ?? "–"),
            `${Math.round(Number(l.presence) * 100)}% of ${reads} reads${market === "JP" && reads < BOARD_MIN_READS ? ` — ${esc(jpThin(reads))}` : ""}`,
            String(l.top10_days),
            ...dates.map((d) => {
              const o = rows.find((x) => x.asin === asin && x.run_date === d);
              return o ? esc(cellOf(o)) : "";
            }),
          ];
        }),
      ),
    );
    const labelled = dates.map((d) => [d, runLabel(d, input.events, market)] as const).filter(([, t]) => t);
    if (labelled.length) s.push(`<p class="note">† ${labelled.map(([d, t]) => `${esc(d)}: ${esc(t)}.`).join(" ")}</p>`);
    const ch = f.changes.filter((c) => c.market === market);
    s.push(`<h3>${market}: bucket changes</h3><p class="note">Between two runs of the listing's own page (the same variation both times).</p>`);
    s.push(
      ch.length
        ? table(
            ["Listing", "From", "To", "Change", "Counted"],
            ch.map((c) => [esc(c.asin), esc(c.from), esc(c.to), `${esc(badgeFloorText(c.before, c.beforeText))} → ${esc(badgeFloorText(c.after, c.afterText))}`, c.withinPart ? "yes, within a part" : `no — ${esc(c.label ?? "across a market-wide turnover")}`]),
          )
        : "<p>No change of bucket.</p>",
    );
    const other = f.otherVariation.filter((x) => x.market === market);
    if (other.length)
      s.push(`<p class="note">Another variation served; not compared: ${other.map((x) => `${esc(x.asin)} on ${esc(x.date)} — ${esc(x.cell)}`).join("; ")}.</p>`);
  }

  // Beside the badge.
  s.push(`<h2>Track record and latest rank beside the badge</h2><p class="scope">${esc(BESIDE_SCOPE)} ${esc(MARKET_SCOPE.US)} ${esc(MARKET_SCOPE.JP)}</p>`);
  const marketOrder = (m: string) => MARKETS.indexOf(m as (typeof MARKETS)[number]);
  for (const r of askedSlots(input.runs, input.obs).sort((a, b) => marketOrder(a.marketplace) - marketOrder(b.marketplace) || a.run_date.localeCompare(b.run_date))) {
    const rows = input.obs.filter((o) => o.marketplace === r.marketplace && o.run_date === r.run_date).sort((a, b) => a.record_rank - b.record_rank);
    const label = runLabel(r.run_date, input.events, r.marketplace);
    const reads = runReads(rows);
    const thin = r.marketplace === "JP" && reads != null && reads < BOARD_MIN_READS ? jpThin(reads) : null;
    s.push(`<h3>${esc(r.marketplace)} ${esc(r.run_date)}${label ? ` — ${esc(label)}` : ""}${thin ? ` — ${esc(thin)}` : ""}</h3>`);
    s.push(table(["Track record #n", "Latest rank", "Listing", "Badge"], rows.map((o) => [`#${o.record_rank}`, String(o.latest_rank ?? "–"), esc(o.asin), esc(cellOf(o))])));
  }

  // Parser check: one table per market (a US figure and a Japanese one never share a column).
  s.push(
    `<h2>Parser check</h2><p class="note">Each product page's row (another variation's included) re-read by today's rules, against what was read at the run; a minimum prints as a floor with the badge text as matched. ${esc(FLOOR_NOTE)} ${esc(PARSER_NOTE)}</p>`,
  );
  for (const market of MARKETS) {
    const rows = f.parser.filter((p) => p.market === market);
    s.push(`<h3>${market}: parser check</h3>`);
    s.push(
      rows.length
        ? table(["Date", "Listing", "At the run", "Now", "Agrees"], rows.map((p) => [esc(p.date), esc(p.asin), esc(p.atRun), esc(p.now), p.agrees ? "yes" : `<b>no</b> — ${esc(p.why.join("; "))}`]))
        : `<p>No ${market} product page recorded.</p>`,
    );
    const unseen = f.unseenBuckets.filter((u) => u.market === market);
    if (unseen.length) s.push(`<p class="warn">${market}: minimums in a bucket not seen before (stored as read): ${unseen.map((u) => `${esc(u.asin)} ${esc(u.date)} ${esc(badgeFloorText(u.floor, u.text))}`).join("; ")}.</p>`);
  }

  // The answers (§10).
  s.push(`<h2>What the pilot found</h2><ol class="answers">`);
  s.push(`<li><b>Safety.</b> ${f.haltGroups.length ? `${f.haltGroups.length} halt${f.haltGroups.length === 1 ? "" : "s"}: ${esc(haltSummary(f.haltGroups))} (${f.halts.length} halt event${f.halts.length === 1 ? "" : "s"} in all, each under Halts).` : "No halt fired."} ${f.stops.length ? `${f.stops.length} run${f.stops.length === 1 ? "" : "s"} stopped: ${f.stops.map((r) => `${esc(r.marketplace)} ${esc(r.run_date)} (${esc(r.stop_state)})`).join(", ")}.` : "No run stopped."} The mornings after pilot days are in the Safety table, beside the 7 days before each.</li>`);
  s.push(`<li><b>Reach.</b> ${MARKETS.map((m) => `${m}: ${f.reach[m].weeks} week${f.reach[m].weeks === 1 ? "" : "s"} with requests, ${f.reach[m].requested} requests${Object.keys(f.reach[m].stops).length ? `, stops: ${Object.entries(f.reach[m].stops).map(([k, n]) => `${esc(k)} ${n}`).join(", ")}` : ""}`).join("; ")}.</li>`);
  const fillOf = (m: string) => {
    const x = f.fill[m];
    const pages = (n: number) => `${n} product page${n === 1 ? "" : "s"}`;
    const of = x.otherAsin ? `of ${pages(x.own)} of the listing's own variation (and ${x.otherAsin} of another variation's, not counted)` : `of ${pages(x.own)}`;
    return `${m}: ${of}, shown ${x.shown} (${pct(x.shown, x.own)}), absent ${x.absent} (${pct(x.absent, x.own)}), unparsed ${x.unparsed} (${pct(x.unparsed, x.own)})`;
  };
  s.push(`<li><b>Fill.</b> ${MARKETS.map(fillOf).join("; ")}.</li>`);
  const stability = MARKETS.map((m) => {
    const mine = f.changes.filter((c) => c.market === m);
    const within = mine.filter((c) => c.withinPart).length;
    const n = (k: number) => `${k} change${k === 1 ? "" : "s"} of bucket`;
    const other = f.otherVariation.filter((x) => x.market === m).length;
    const notCompared = other ? `; ${other} run${other === 1 ? "" : "s"} that served another variation, not compared` : "";
    return m === "US"
      ? `US: ${n(within)} within a part; ${mine.length - within} across a turnover, shown under its label and not counted${notCompared}`
      : `JP: ${n(within)} (Japan is never labelled by a turnover)${notCompared}`;
  });
  s.push(`<li><b>Stability</b> (per market; a US change and a Japanese one are never added together). ${stability.join("; ")}.</li>`);
  s.push(`<li><b>Separation</b> (per run, per market, never pooled; a table, not a statistic): below, one table per market.</li></ol>`);
  for (const market of MARKETS) {
    const runs = f.separation.filter((x) => x.market === market);
    s.push(`<h3>${market}: separation</h3>`);
    s.push(
      runs.length
        ? table(
            ["Run", market === "US" ? "Label" : "Reads", "Track record #1–5", "#16–20"],
            runs.map((x) => [
              esc(x.date),
              market === "US" ? esc(x.label ?? "") : esc(x.reads != null && x.reads < BOARD_MIN_READS ? jpThin(x.reads) : x.reads != null ? `${x.reads} reads` : ""),
              esc(x.top.join(", ") || "–"),
              esc(x.bottom.join(", ") || "–"),
            ]),
          )
        : f.reach[market].requested
          ? `<p>No ${market} run has a recorded answer.</p>`
          : `<p>No ${market} run made a request.</p>`,
    );
  }
  s.push(`<p class="scope">${esc(NO_REVENUE)}</p>`);

  const css = `:root{--bg:#fbfaf7;--fg:#1d1d1b;--muted:#6b6a65;--line:#dedbd2;--warn:#8a5a00}
@media (prefers-color-scheme: dark){:root{--bg:#161614;--fg:#ecebe6;--muted:#a3a29b;--line:#3a3934;--warn:#e0b25a}}
body{background:var(--bg);color:var(--fg);font:14px/1.5 system-ui,-apple-system,sans-serif;margin:0 auto;padding:24px 16px;max-width:1200px}
h1{font-size:22px;margin:0 0 8px}h2{font-size:17px;margin:32px 0 8px;border-top:1px solid var(--line);padding-top:16px}h3{font-size:14px;margin:16px 0 6px}
table{border-collapse:collapse;width:100%;margin:6px 0 12px;font-size:12.5px;display:block;overflow-x:auto}
th,td{border-bottom:1px solid var(--line);padding:4px 8px;text-align:left;vertical-align:top;white-space:nowrap}th{color:var(--muted);font-weight:600}
.scope,.note{color:var(--muted)}.warn{color:var(--warn)}.lede{margin-top:0}a{color:inherit}`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Badge pilot report</title><style>${css}</style></head><body>${s.join("\n")}</body></html>`;
  return { html, facts: f };
}
