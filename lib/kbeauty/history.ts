import { marketWideGroups, SALE_QUORUM_MARKETS, TAXONOMY_BREAK_CHURN, validateCapture, type PairTurnover, type ShelfCapture } from "./shelf";
import type { Expression } from "./types";
import { DEPTH, rankPoints } from "./persistence";

export { DEPTH };

/**
 * Shelf history — longevity and trend, computed from every banked ladder.
 *
 * `diffShelf` reads the latest PAIR; this module reads the WINDOW. Everything
 * here is arithmetic on raw ranks: which listing held which rank on which day,
 * rolled up to brand and to the owner that was true on that day. Nothing is
 * forecast, nothing is interpolated, and the derivation runs at read time so a
 * brand mapped tomorrow retro-fits the whole history.
 *
 * FOUR HONESTY RULES this module encodes, each learned against the live store:
 *
 *  1. OBSERVED MEANS A LADDER THAT PASSES VALIDATION. The observed-day set is
 *     derived from kb_slot itself, not from kb_run: two ladders are banked with
 *     no ok run row, and five run rows are duplicates. kb_run only supplies the
 *     REASON a day is missing (short ladder, empty body), so a hole in the strip
 *     can say why it is a hole. Days with neither are "unread", never zero.
 *
 *  2. RUNS COUNT CONSECUTIVE OBSERVED DAYS, AND ARE CUT WHERE CONTINUITY IS
 *     UNOBSERVABLE. An unread day between two observed days is not credited as
 *     a day (presence is counted on observed days only), and it does not by
 *     itself cut a run — a listing at #5 on Monday and #5 on Wednesday is a
 *     two-day run of observations. What cuts a run is turnover the ladder
 *     cannot vouch for: a pair of observed days whose churn exceeds
 *     TAXONOMY_BREAK_CHURN (a reshuffle if adjacent, "continuity unobservable"
 *     if a gap lies between). Presence stays exact on both days.
 *
 *     EXCEPT ON A MARKET-WIDE TURNOVER. When at least SALE_QUORUM of the Western markets
 *     (SALE_QUORUM_MARKETS, shelf.ts) turn over past the threshold between the
 *     SAME two reads of the same ladder, the day is a market-wide event, not a
 *     reshuffle: on the read of 8 Oct 2026 28–47% of every Western Beauty top
 *     100 turned over from 7 Oct (the normal day is 5–12%, and no Western
 *     Beauty ladder had crossed 25% on any day banked since 26 Jul). That read,
 *     at 07:00 KST (22:00 UTC on 7 Oct), was taken while Amazon's Prime Big
 *     Deal Days (6–7 Oct 2026, local time) still ran in the US and the UK, and
 *     as they ended in Germany, France and Spain. The board names no cause for
 *     a turnover.
 *     Such a day cuts no run and by itself withholds no comparison (the other
 *     gates still apply); it is recorded once in `marketEvents` instead, and
 *     every reading that spans its date, or includes days within 5 weeks
 *     after it, says so (`spansTurnover`) — labelled, never adjusted.
 *     This is the fold's only cross-market step
 *     (`separateMarketEvents`), and it reads "the same day" exactly as the
 *     Shelf does (`marketWideGroups`): each market's calendar and turnover
 *     are still computed on its own.
 *
 *  3. CENSORING IS PRINTED. A listing present on the market's first observed
 *     day may have been there for months; its tenure is "≥ N", never "N".
 *
 *  4. HERO SHARE IS A BOUND ONLY WHEN THE BOUND IS ESTABLISHED. Bare slots
 *     (rank + ASIN, no title) are missing from every denominator. "≤ x%" is
 *     only true when, on EVERY observed day, the window hero itself outranked
 *     every bare slot (or there was none): then no hidden listing can out-weigh
 *     the hero and the printed share bounds every listing's true share. On any
 *     other window the figure is simply the share among ATTRIBUTED listings —
 *     a persistent bare slot in the blind 31–50 band can out-weigh a rotating
 *     hero. Both readings are returned; the UI must say which it is showing.
 */

export const DURABLE_RESIDENCY = 0.75;
export const TRANSIENT_RESIDENCY = 0.25;
export const TOP_BAND = 10;
/** A seven-observed-day window needs at least this many days present to state a median. */
export const WINDOW_OK_DAYS = 4;
/** Two windows are comparable only if their bare-slot means differ by less than this. */
export const BARE_TOLERANCE = 2.5;

export type DayState = "observed" | "failed" | "unread";

export interface CalendarDay {
  date: string;
  state: DayState;
  /** For `failed`: the collector's reason, when a run row recorded one. */
  reason?: string;
}

export interface ContinuityBreak {
  /** The later of the two observed days. */
  date: string;
  /** `reshuffle` = calendar-adjacent pair over the churn threshold (the node
   *  was reordered). `continuity_unobservable` = a gap-spanning pair over the
   *  threshold — the turnover may be real or may be days we did not see. */
  kind: "reshuffle" | "continuity_unobservable";
  churn: number;
}

export interface MarketCalendar {
  marketplace: string;
  days: CalendarDay[];
  /** Observed dates, ascending. */
  observed: string[];
  /** True breaks only: a market's turnover on a market-event day is not one. */
  breaks: ContinuityBreak[];
}

/**
 * A market-wide turnover on one ladder: the day at least SALE_QUORUM of the
 * SALE_QUORUM_MARKETS (shelf.ts — the Western markets; Japan is outside the
 * rule and never one) all turned over past TAXONOMY_BREAK_CHURN between
 * the same two reads. Neutral — not a break, so it cuts no run and by itself
 * withholds no comparison. The Shelf reads the day's movement as recorded
 * (diffShelf's `marketEvent`, from `marketWideTurnover`, the same rule). Each
 * is dated on its own History card (historyText.turnoverCards) and labelled on
 * every reading that spans it, or includes days within 5 weeks after it
 * (`spansTurnover`); the rule is stated once, in the Reference.
 */
export interface MarketEvent {
  kind: "market_event";
  /** The later read: the turnover's day. */
  date: string;
  /** The read before, shared by every one of `markets`: the calendar day
   *  before `date`, unless all of them went unread in between. */
  from: string;
  /** The Western markets whose turnover from `from` exceeded TAXONOMY_BREAK_CHURN, in collector order. */
  markets: string[];
  /** marketplace → that turnover (0–1), for each of `markets`. */
  churn: Record<string, number>;
}

/** Calendar days `from` to `to`, both counted (ISO dates). */
export interface DateSpan {
  from: string;
  to: string;
}

/**
 * How long after a market-wide turnover a reading whose days all fall after
 * it is still labelled: while it includes a day within this many calendar
 * days (5 weeks) of it. A date, not how long a turnover's effect lasts.
 */
export const TURNOVER_HORIZON_DAYS = 35;

/** What a reading's label says (`spansTurnover`): the turnover dates it spans, or, spanning none, the turnover it includes days within TURNOVER_HORIZON_DAYS after. */
export interface TurnoverLabel {
  /** The turnover dates from the first day of its earliest window to the last day of its latest. */
  dates: string[];
  /** Spanning none: the latest turnover before its first day, when that day is within TURNOVER_HORIZON_DAYS of it; else null. */
  after: string | null;
  /**
   * Set when the one turnover it spans falls on the first day of its earliest
   * window: no day of the reading is before it, so it has no "before" half
   * (Who holds' 8–14 Oct against 15–21 Oct). "earlier" for a comparison of
   * windows, whose EARLIER window opens on the turnover — the label says so,
   * or a change "vs 8–14 Oct" reads as measured against an ordinary week;
   * "window" for a level read over one window. A day-over-day pair never sets
   * it (`brandsTurnovers`: its first day is the prior read, before its span).
   */
  starts?: "earlier" | "window";
}

/** A reading no turnover labels. */
export const NO_TURNOVER: TurnoverLabel = { dates: [], after: null };

const isoPlus = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/**
 * The market-wide turnovers (rule 2) a reading's label names, for one market —
 * the one test behind every label on the board that says so. Nothing is
 * adjusted and nothing withheld for it: the label is all it adds.
 *
 * SPANS. A reading spans a turnover when its date falls anywhere from the
 * first day of its earliest window to the last day of its latest — inside a
 * window, or in the gap between two (the 30-day change compares 7 days before
 * a turnover with 7 days after it, with the turnover between them). The gap counts
 * here, though `shelfWindows`' break gate counts a break only after the
 * earlier window's first day: the label errs toward saying so.
 *
 * AFTER. A reading whose days all fall after the latest turnover before it is
 * still labelled while it includes a calendar day within
 * TURNOVER_HORIZON_DAYS of that date (`after`), because ladders can, after one,
 * stay raised for weeks and drift back by no turnover the rule can detect: on
 * 11 Oct 2026, three reads after 8 Oct, US, UK and Spain still held about
 * twice their K-brand slots of the week before. Every reading takes the same
 * horizon, a day-over-day pair (`brandsTurnovers`) too: its moves may be that
 * drift back.
 *
 * BY DATE ONLY. A turnover is dated by the read it lands on, and a reading
 * near that date is labelled for any Western market of the ladder
 * (SALE_QUORUM_MARKETS) — whether or not that market turned over with the
 * others, or was read that day at all. How long a turnover's effect lasts is never
 * inferred, and a turnover when the ladders change back, if detected, is
 * simply another date. Japan, outside the quorum, is never labelled. `events`
 * may be missing (a payload cached before it existed): then nothing is
 * labelled.
 */
export function spansTurnover(windows: readonly DateSpan[], events: readonly MarketEvent[] | null | undefined, market: string): TurnoverLabel {
  if (!events?.length || !(SALE_QUORUM_MARKETS as readonly string[]).includes(market)) return NO_TURNOVER;
  const ws = windows.filter((w) => !!w.from && !!w.to);
  if (!ws.length) return NO_TURNOVER;
  const from = ws.map((w) => w.from).sort()[0];
  const to = ws.map((w) => w.to).sort().at(-1)!;
  const dates = [...new Set(events.map((e) => e.date))].sort();
  const spanned = dates.filter((d) => from <= d && d <= to);
  if (spanned.length) return spanned.length === 1 && spanned[0] === from ? { dates: spanned, after: null, starts: ws.length > 1 ? "earlier" : "window" } : { dates: spanned, after: null };
  const before = dates.filter((d) => d < from).at(-1);
  return { dates: [], after: before && from <= isoPlus(before, TURNOVER_HORIZON_DAYS) ? before : null };
}

/** The two windows a 7-vs-7 reading compares (`compareWindows`, the History strips): the 7 observed days before the last 7, and the last 7. None under 14. */
export function sevenSevenWindows(observed: readonly string[]): DateSpan[] {
  if (observed.length < 14) return [];
  return [
    { from: observed[observed.length - 14], to: observed[observed.length - 8] },
    { from: observed[observed.length - 7], to: observed[observed.length - 1] },
  ];
}

/**
 * The days that count toward a market's coverage: the node's window from the
 * market's declared collection start (see `ShelfNode.since`), or the whole
 * window when it has none.
 *
 * The calendar spans the whole node's window, so a market that joined later
 * (Japan on the root node, collected from 2026-09-20 while the others go back
 * to July) otherwise carries weeks of "unread" days that are really days nobody
 * was collecting it — drawn in the caution colour and counted against its
 * coverage, a market eight days old looked like it had failed for two months.
 */
export function coverageSpan(dates: string[], since: string | undefined): string[] {
  return since ? dates.filter((d) => d >= since) : dates;
}

export interface BackdropDay {
  date: string;
  /** Attributed K-brand slots — a FLOOR while `bare` > 0. */
  k: number;
  /**
   * The part of `k` whose owner can be bought today — direct or diluted.
   *
   * The strip used to draw `k` itself in the colour that means "you can buy
   * it", but `k` counts private, IPO-pending and unverified owners too: on the
   * live data half or more of it was not buyable in Germany, the US and Japan.
   * This is the series that colour actually describes.
   */
  kt: number;
  /** Slots with no title yet; their brand is unknowable. */
  bare: number;
  /**
   * The best (lowest) rank held by a bare slot that day; null when no slot was
   * bare. Exported from the fold's own per-day minimum (the one rule 4 reads),
   * so a window read elsewhere — a company's 30 days — can test the same
   * bound: a listing that outranked `bareBest` on every day it is weighed over
   * cannot be out-weighed by a listing the ladder did not title.
   */
  bareBest: number | null;
  /** Attributed slots among ranks 1–30. Exact only when `top30Complete`. */
  k30: number;
  /** Bare slots among ranks 1–30 — the reason `top30Complete` is false. */
  bare30: number;
  top30Complete: boolean;
  /** owner id → attributed slots that day. */
  owners: Record<string, number>;
}

export interface ListingTenure {
  asin: string;
  brand: string;
  title?: string;
  /** Observed days credited to THIS owner. */
  days: number;
  residency: number;
  /** Longest run of consecutive observed days, cut at continuity breaks. */
  longest: number;
  /** Trailing run ending on the latest observed day; 0 if absent then. */
  current: number;
  peak: number;
  /** First and last observed day the listing held a rank — on the ladder at
   *  all, whichever owner was credited. */
  first: string;
  last: string;
  /** On the ladder on the market's first observed day — tenure is "≥ days". */
  censored: boolean;
  /** Credited to this owner on the latest observed day. */
  onLatest: boolean;
  latestRank: number | null;
  /** Days read on which this listing held a top-10 rank. */
  top10Days: number;
  /** Rank per observed day (aligned with MarketCalendar.observed); null = not
   *  credited to this owner that day. */
  ranks: (number | null)[];
  /** Observed-day indices on which the listing held a rank but was credited to
   *  a DIFFERENT owner (an ownership era boundary inside the window). Never
   *  render these as "absent". */
  elsewhere: number[];
  /** Rank-weighted slot-days, weight = DEPTH − rank + 1. */
  weight: number;
}

export interface SeriesDay {
  date: string;
  slots: number;
  best: number | null;
  /** Bare slots on the whole ladder that day — the coverage caveat, on the same row. */
  bare: number;
}

export interface MarketPresence {
  marketplace: string;
  observed: number;
  presenceDays: number;
  slotDays: number;
  listingCount: number;
  /** Listings with residency ≥ DURABLE_RESIDENCY that are ALSO credited on the
   *  latest observed day. A listing that held the chart for most of the window
   *  and then left is not durable today; label it that way. */
  durable: number;
  transient: number;
  best: number;
  latestSlots: number;
  latestBest: number | null;
  bareLatest: number;
  /** Share of the owner's rank-weighted slot-days held by its top listing
   *  (the window hero), among attributed listings only. */
  heroShare: number | null;
  heroAsin?: string;
  heroTitle?: string;
  /** Observed days on which the window hero outranked every bare slot on the
   *  ladder (or there was none). When this equals `observed` the share is an
   *  upper bound ("≤"); otherwise it is a share among attributed listings. */
  boundDays: number;
  /** Top-10 LISTING-days: the sum of its listings' days in the top 10, so it can exceed the days read (printed "top-10 listing-days"). */
  top10Days: number;
  /** Continuity breaks in this market — the reasons a run was cut and a
   *  7-vs-7 comparison may be withheld. */
  breaks: ContinuityBreak[];
  series: SeriesDay[];
  listings: ListingTenure[];
}

export interface OwnerHistory {
  id: string;
  name: string;
  ticker?: string;
  /** See `OwnerRef.viaName` — the ticker above belongs to an ancestor. */
  viaName?: string;
  /** See `OwnerRef.pendingViaName` — the filing belongs to an ancestor. */
  pendingViaName?: string;
  listed: boolean;
  expression: Expression;
  ipoStatus?: string;
  brands: string[];
  markets: Record<string, MarketPresence>;
}

export interface ShelfHistory {
  node: string;
  window: { first: string; last: string; dates: string[] };
  markets: string[];
  calendar: Record<string, MarketCalendar>;
  /** Market-wide turnovers on this ladder, ascending by date — see rule 2.
   *  Readings that span one, or include days within 5 weeks after one, are labelled (`spansTurnover`). */
  marketEvents: MarketEvent[];
  backdrop: Record<string, BackdropDay[]>;
  owners: OwnerHistory[];
  /** Share of banked slot-rows with no title, by rank band — where blindness lives. */
  blindByBand: Record<"1-30" | "31-50" | "51-80" | "81-100", number>;
  attributedSlotDays: number;
  totalSlotDays: number;
}

export interface OwnerRef {
  id: string;
  name: string;
  /** The ticker carrying this owner's brands — its own if listed, otherwise a
   *  listed ancestor's. */
  ticker?: string;
  /** Set when `ticker` belongs to a listed ANCESTOR rather than to this owner,
   *  so the board never implies the owner itself is the listed entity. */
  viaName?: string;
  /** Set when `expression` is `ipo_pending` because an ANCESTOR filed, not this
   *  owner — the board must be able to name the filer. */
  pendingViaName?: string;
  listed: boolean;
  expression: Expression;
  ipoStatus?: string;
}

export interface HistoryInput {
  node: string;
  /** market → date → banked ladder (slots hydrated with titles where known). */
  captures: Record<string, Record<string, ShelfCapture>>;
  /** Run rows, used ONLY to explain missing days. */
  runs: { marketplace: string; captureDate: string; status: string; error?: string | null }[];
  /** brand for a title read on a marketplace, or null when unattributed. The
   *  market matters: a brand whose rights are split by territory is a K-brand
   *  listing only inside its owner's (Physiogel is LG H&H's on US and JP). */
  attribute: (title: string, market: string) => string | null;
  /** owner of a brand as of a date on a marketplace, or null when the map
   *  cannot say. */
  resolve: (brand: string, date: string, market: string) => OwnerRef | null;
}

/** Every calendar day from `first` to `last`, inclusive. */
export function calendarDates(first: string, last: string): string[] {
  const out: string[] = [];
  const end = Date.parse(`${last}T00:00:00Z`);
  for (let t = Date.parse(`${first}T00:00:00Z`); t <= end; t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** Rank-weighted slot-days: a read's rank points (persistence.ts), never below zero. */
const weightOf = (rank: number) => Math.max(0, rankPoints(rank));

export function bandOf(rank: number): "1-30" | "31-50" | "51-80" | "81-100" {
  return rank <= 30 ? "1-30" : rank <= 50 ? "31-50" : rank <= 80 ? "51-80" : "81-100";
}

/** Dedupe a ladder to one rank per ASIN (Amazon repeats some products across
 *  its two pages); the best rank wins. Exported for the Track record's fold
 *  (trackRecord.ts), which counts a repeated ASIN once, at its best rank. */
export function dedupe(cap: ShelfCapture): Map<string, { rank: number; title?: string }> {
  const m = new Map<string, { rank: number; title?: string }>();
  for (const s of cap.slots) {
    const cur = m.get(s.asin);
    if (!cur || s.rank < cur.rank) m.set(s.asin, { rank: s.rank, title: s.title ?? cur?.title });
    else if (!cur.title && s.title) cur.title = s.title;
  }
  return m;
}

function buildCalendar(
  marketplace: string,
  dates: string[],
  caps: Record<string, ShelfCapture>,
  runs: HistoryInput["runs"],
): MarketCalendar {
  const failReason = new Map<string, string>();
  for (const r of runs) {
    if (r.marketplace !== marketplace || r.status === "ok") continue;
    // The first recorded reason wins; a retry's reason is not more informative.
    if (!failReason.has(r.captureDate)) failReason.set(r.captureDate, r.error ?? "capture failed");
  }
  const days: CalendarDay[] = [];
  const observed: string[] = [];
  for (const d of dates) {
    const cap = caps[d];
    if (cap && !validateCapture(cap)) {
      days.push({ date: d, state: "observed" });
      observed.push(d);
    } else if (cap) {
      const why = validateCapture(cap)!;
      days.push({ date: d, state: "failed", reason: `${why.reason}: ${why.detail}` });
    } else if (failReason.has(d)) {
      days.push({ date: d, state: "failed", reason: failReason.get(d) });
    } else {
      days.push({ date: d, state: "unread" });
    }
  }
  // Continuity between consecutive observed days.
  const breaks: ContinuityBreak[] = [];
  for (let i = 1; i < observed.length; i++) {
    const prev = dedupe(caps[observed[i - 1]]);
    const cur = dedupe(caps[observed[i]]);
    let gone = 0;
    for (const a of prev.keys()) if (!cur.has(a)) gone++;
    const churn = prev.size ? gone / prev.size : 0;
    if (churn > TAXONOMY_BREAK_CHURN) {
      breaks.push({
        date: observed[i],
        kind: dayDiff(observed[i - 1], observed[i]) === 1 ? "reshuffle" : "continuity_unobservable",
        churn,
      });
    }
  }
  return { marketplace, days, observed, breaks };
}

/**
 * Tell a market-wide turnover from a reshuffle — the fold's one cross-market
 * step, run over every market's own calendar (built per market, unchanged).
 *
 * Each Western market's breaks are its turnovers past TAXONOMY_BREAK_CHURN
 * between two consecutive reads; `marketWideGroups` (shelf.ts, the rule the
 * Shelf reads movement by) finds the pairs of reads that at least SALE_QUORUM
 * of them share. Those markets' breaks on that pair are lifted into one event.
 * Nothing else moves:
 *  · one or two markets past the threshold between the same reads stay breaks;
 *  · a market whose read before was on another day (it missed a day the others
 *    read, or the reverse) is on another pair: it neither counts nor is lifted
 *    — its turnover is spread over days the others' is not;
 *  · Japan is never counted and never lifted.
 * Pure: the calendars passed in are not touched.
 */
export function separateMarketEvents(calendar: Record<string, MarketCalendar>): { calendar: Record<string, MarketCalendar>; events: MarketEvent[] } {
  const turnovers: PairTurnover[] = [];
  for (const m of SALE_QUORUM_MARKETS) {
    const cal = calendar[m];
    if (!cal) continue;
    for (const b of cal.breaks) {
      const i = cal.observed.indexOf(b.date);
      if (i > 0) turnovers.push({ market: m, from: cal.observed[i - 1], to: b.date, churn: b.churn });
    }
  }
  const groups = marketWideGroups(turnovers);
  if (!groups.length) return { calendar, events: [] };
  const events: MarketEvent[] = groups.map((g) => ({
    kind: "market_event",
    date: g[0].to,
    from: g[0].from,
    markets: g.map((t) => t.market),
    churn: Object.fromEntries(g.map((t) => [t.market, t.churn])),
  }));
  const lifted = new Set(groups.flat().map((t) => `${t.market}|${t.to}`));
  const out: Record<string, MarketCalendar> = { ...calendar };
  for (const m of SALE_QUORUM_MARKETS) {
    const cal = calendar[m];
    if (cal) out[m] = { ...cal, breaks: cal.breaks.filter((b) => !lifted.has(`${m}|${b.date}`)) };
  }
  return { calendar: out, events };
}

/** Longest and trailing runs over the observed-day axis, cut at breaks. */
function runsOf(ranks: (number | null)[], breakAt: Set<number>): { longest: number; current: number } {
  let longest = 0;
  let cur = 0;
  for (let i = 0; i < ranks.length; i++) {
    if (ranks[i] == null || breakAt.has(i)) cur = ranks[i] == null ? 0 : 1;
    else cur += 1;
    longest = Math.max(longest, cur);
  }
  let current = 0;
  for (let i = ranks.length - 1; i >= 0; i--) {
    if (ranks[i] == null) break;
    current += 1;
    if (breakAt.has(i)) break;
  }
  return { longest, current };
}

const EMPTY: ShelfHistory = {
  node: "",
  window: { first: "", last: "", dates: [] },
  markets: [],
  calendar: {},
  marketEvents: [],
  backdrop: {},
  owners: [],
  blindByBand: { "1-30": 0, "31-50": 0, "51-80": 0, "81-100": 0 },
  attributedSlotDays: 0,
  totalSlotDays: 0,
};

/**
 * Compute the whole ledger. Pure; every market is independent except for the
 * sale-day check (`separateMarketEvents`), and an owner's slot-days are
 * credited per DAY to whoever owned the brand on that day.
 */
export function buildHistory(input: HistoryInput): ShelfHistory {
  const markets = Object.keys(input.captures).filter((m) => Object.keys(input.captures[m]).length > 0).sort();
  // The window spans every banked ladder AND every run row: a day on which
  // every lane failed has no ladder, but it is a failed day, not a day that
  // never happened.
  const allDates = [...markets.flatMap((m) => Object.keys(input.captures[m])), ...input.runs.map((r) => r.captureDate)].sort();
  if (markets.length === 0 || allDates.length === 0) return { ...EMPTY, node: input.node };
  const dates = calendarDates(allDates[0], allDates[allDates.length - 1]);

  // Each market's calendar on its own, then the one cross-market step: a
  // turnover the Western markets share on a day is a market-wide turnover, not a break.
  const own: Record<string, MarketCalendar> = {};
  for (const m of markets) own[m] = buildCalendar(m, dates, input.captures[m], input.runs);
  const { calendar, events: marketEvents } = separateMarketEvents(own);
  const backdrop: Record<string, BackdropDay[]> = {};
  const bandBare: Record<string, [number, number]> = { "1-30": [0, 0], "31-50": [0, 0], "51-80": [0, 0], "81-100": [0, 0] };
  let attributedSlotDays = 0;
  let totalSlotDays = 0;

  interface ListingAcc { brand: string; title?: string; ranks: (number | null)[]; weight: number }
  interface MarketAcc { series: Map<string, { slots: number; best: number }>; listings: Map<string, ListingAcc> }
  const owners = new Map<string, { ref: OwnerRef; brands: Set<string>; markets: Map<string, MarketAcc> }>();
  const ownerOf = new Map<string, OwnerRef | null>(); // `${brand}|${date}|${market}` memo
  const resolveMemo = (brand: string, date: string, market: string) => {
    const k = `${brand}|${date}|${market}`;
    if (!ownerOf.has(k)) ownerOf.set(k, input.resolve(brand, date, market));
    return ownerOf.get(k)!;
  };
  /** market → best bare rank per observed day (Infinity when no bare slot). */
  const minBareByDay = new Map<string, Map<string, number>>();
  /** market → asin → rank per observed day, for every ATTRIBUTED listing
   *  regardless of which owner was credited — the ladder's own view. */
  const ladderRanks = new Map<string, Map<string, (number | null)[]>>();

  for (const m of markets) {
    const caps = input.captures[m];
    const cal = calendar[m];
    backdrop[m] = [];
    const nObs = cal.observed.length;
    const bareDay = new Map<string, number>();
    minBareByDay.set(m, bareDay);
    const lr = new Map<string, (number | null)[]>();
    ladderRanks.set(m, lr);

    cal.observed.forEach((d, di) => {
      const ladder = dedupe(caps[d]);
      let k = 0;
      let kt = 0;
      let bare = 0;
      let k30 = 0;
      let bare30 = 0;
      let minBare = Infinity;
      const ownersToday: Record<string, number> = {};

      for (const [asin, { rank, title }] of ladder) {
        totalSlotDays += 1;
        const band = bandOf(rank);
        bandBare[band][1] += 1;
        if (!title) {
          bare += 1;
          bandBare[band][0] += 1;
          if (rank <= 30) bare30 += 1;
          minBare = Math.min(minBare, rank);
          continue;
        }
        const brand = input.attribute(title, m);
        if (!brand) continue;
        attributedSlotDays += 1;
        k += 1;
        if (rank <= 30) k30 += 1;
        const lrRow = lr.get(asin) ?? Array<number | null>(nObs).fill(null);
        lr.set(asin, lrRow);
        lrRow[di] = rank;
        const ref = resolveMemo(brand, d, m) ?? {
          id: "unresolved",
          name: "Parent not established",
          listed: false,
          expression: "unresolved" as const,
        };
        ownersToday[ref.id] = (ownersToday[ref.id] ?? 0) + 1;
        if (ref.expression === "direct" || ref.expression === "diluted") kt += 1;
        const o = owners.get(ref.id) ?? { ref, brands: new Set<string>(), markets: new Map<string, MarketAcc>() };
        owners.set(ref.id, o);
        o.brands.add(brand);
        const ma = o.markets.get(m) ?? { series: new Map(), listings: new Map() };
        o.markets.set(m, ma);
        const day = ma.series.get(d) ?? { slots: 0, best: rank };
        day.slots += 1;
        day.best = Math.min(day.best, rank);
        ma.series.set(d, day);
        const li = ma.listings.get(asin) ?? { brand, title, ranks: Array<number | null>(nObs).fill(null), weight: 0 };
        ma.listings.set(asin, li);
        li.ranks[di] = rank;
        li.weight += weightOf(rank);
        li.title ??= title;
      }
      bareDay.set(d, minBare);
      backdrop[m].push({ date: d, k, kt, bare, bareBest: minBare === Infinity ? null : minBare, k30, bare30, top30Complete: bare30 === 0, owners: ownersToday });
    });
  }

  const ownersOut: OwnerHistory[] = [];
  for (const [, o] of owners) {
    const marketsOut: Record<string, MarketPresence> = {};
    for (const [m, ma] of o.markets) {
      const cal = calendar[m];
      const obs = cal.observed;
      const breakAt = new Set(cal.breaks.map((b) => obs.indexOf(b.date)));
      const latest = obs[obs.length - 1];
      const bareByDay = new Map(backdrop[m].map((b) => [b.date, b.bare]));
      const bareDay = minBareByDay.get(m)!;
      const lr = ladderRanks.get(m)!;
      const listings: ListingTenure[] = [...ma.listings.entries()]
        .map(([asin, li]) => {
          const onLadder = lr.get(asin) ?? li.ranks;
          const present = li.ranks.map((r, i) => (r == null ? null : i)).filter((i): i is number => i != null);
          const anywhere = onLadder.map((r, i) => (r == null ? null : i)).filter((i): i is number => i != null);
          const days = present.length;
          const { longest, current } = runsOf(li.ranks, breakAt);
          const ranksOnly = li.ranks.filter((r): r is number => r != null);
          return {
            asin,
            brand: li.brand,
            title: li.title,
            days,
            residency: obs.length ? days / obs.length : 0,
            longest,
            current,
            peak: Math.min(...ranksOnly),
            first: obs[anywhere[0]],
            last: obs[anywhere[anywhere.length - 1]],
            censored: onLadder[0] != null,
            onLatest: li.ranks[obs.length - 1] != null,
            latestRank: li.ranks[obs.length - 1],
            top10Days: ranksOnly.filter((r) => r <= TOP_BAND).length,
            ranks: li.ranks,
            elsewhere: anywhere.filter((i) => li.ranks[i] == null),
            weight: li.weight,
          };
        })
        .sort((a, b) => b.weight - a.weight || a.asin.localeCompare(b.asin));
      const totalW = listings.reduce((a, l) => a + l.weight, 0);
      const hero = listings[0];
      // The bound (rule 4): on every observed day, either no bare slot exists
      // or the WINDOW hero is present and outranks the best bare slot.
      const boundDays = obs.filter((d, i) => {
        const mb = bareDay.get(d) ?? Infinity;
        return mb === Infinity || (hero?.ranks[i] != null && hero.ranks[i]! < mb);
      }).length;
      const series: SeriesDay[] = obs.map((d) => {
        const s = ma.series.get(d);
        return { date: d, slots: s?.slots ?? 0, best: s?.best ?? null, bare: bareByDay.get(d) ?? 0 };
      });
      const presenceDays = series.filter((s) => s.slots > 0).length;
      const latestDay = ma.series.get(latest);
      marketsOut[m] = {
        marketplace: m,
        observed: obs.length,
        presenceDays,
        slotDays: series.reduce((a, s) => a + s.slots, 0),
        listingCount: listings.length,
        durable: listings.filter((l) => l.residency >= DURABLE_RESIDENCY && l.onLatest).length,
        transient: listings.filter((l) => l.residency <= TRANSIENT_RESIDENCY).length,
        best: Math.min(...listings.map((l) => l.peak)),
        latestSlots: latestDay?.slots ?? 0,
        latestBest: latestDay?.best ?? null,
        bareLatest: bareByDay.get(latest) ?? 0,
        heroShare: totalW > 0 && listings.length >= 2 ? hero.weight / totalW : null,
        heroAsin: hero?.asin,
        heroTitle: hero?.title,
        boundDays,
        top10Days: listings.reduce((a, l) => a + l.top10Days, 0),
        breaks: cal.breaks,
        series,
        listings,
      };
    }
    ownersOut.push({
      id: o.ref.id,
      name: o.ref.name,
      ticker: o.ref.ticker,
      viaName: o.ref.viaName,
      pendingViaName: o.ref.pendingViaName,
      listed: o.ref.listed,
      expression: o.ref.expression,
      ipoStatus: o.ref.ipoStatus,
      brands: [...o.brands].sort(),
      markets: marketsOut,
    });
  }
  ownersOut.sort(
    (a, b) =>
      Object.values(b.markets).reduce((x, m) => x + m.slotDays, 0) - Object.values(a.markets).reduce((x, m) => x + m.slotDays, 0) ||
      a.name.localeCompare(b.name),
  );

  const blindByBand = Object.fromEntries(
    Object.entries(bandBare).map(([band, [b, t]]) => [band, t ? Math.round((1000 * b) / t) / 10 : 0]),
  ) as ShelfHistory["blindByBand"];

  return {
    node: input.node,
    window: { first: dates[0], last: dates[dates.length - 1], dates },
    markets,
    calendar,
    marketEvents,
    backdrop,
    owners: ownersOut,
    blindByBand,
    attributedSlotDays,
    totalSlotDays,
  };
}

export interface WindowComparison {
  slotsPrior: number | null;
  slotsLast: number | null;
  bestPrior: number | null;
  bestLast: number | null;
  barePrior: number;
  bareLast: number;
  /** Both windows exist, no continuity break falls inside them, and their
   *  bare-slot means are within BARE_TOLERANCE. */
  comparable: boolean;
  /** Why a comparison is withheld or a median is missing, when it is. */
  reason?: string;
}

const median = (xs: (number | null)[]): number | null => {
  const s = xs.filter((x): x is number => x != null).sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : null;
};
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/**
 * Last seven observed days vs the seven before — medians, not a trend line.
 * Withheld when a continuity break falls inside the fourteen days (the ladder
 * was reshuffled, or a gap hides the turnover), and flagged not comparable
 * when coverage (bare slots) differs enough to move the count on its own:
 * recent days are systematically less hydrated than older ones, and a naive
 * "last 14 vs first 14" reads that artefact as a company losing shelf. Best-
 * rank medians additionally need WINDOW_OK_DAYS days present in each window.
 */
export function compareWindows(series: SeriesDay[], breaks: ContinuityBreak[] = []): WindowComparison | null {
  if (series.length < 14) return null;
  const last = series.slice(-7);
  const prior = series.slice(-14, -7);
  const barePrior = mean(prior.map((s) => s.bare));
  const bareLast = mean(last.map((s) => s.bare));
  const okPrior = prior.filter((s) => s.slots > 0).length >= WINDOW_OK_DAYS;
  const okLast = last.filter((s) => s.slots > 0).length >= WINDOW_OK_DAYS;
  const inWindow = new Set([...prior, ...last].map((s) => s.date));
  const brk = breaks.find((b) => inWindow.has(b.date));
  const out: WindowComparison = {
    slotsPrior: median(prior.map((s) => s.slots)),
    slotsLast: median(last.map((s) => s.slots)),
    bestPrior: okPrior ? median(prior.map((s) => s.best)) : null,
    bestLast: okLast ? median(last.map((s) => s.best)) : null,
    barePrior,
    bareLast,
    comparable: !brk && Math.abs(bareLast - barePrior) < BARE_TOLERANCE,
  };
  if (brk) out.reason = brk.kind === "reshuffle" ? `list reshuffled on ${brk.date}` : `continuity unobservable across a gap before ${brk.date}`;
  else if (!out.comparable) out.reason = `untitled slots ${barePrior.toFixed(1)} → ${bareLast.toFixed(1)} per day`;
  else if (!okPrior || !okLast) out.reason = `present fewer than ${WINDOW_OK_DAYS} of 7 days in a window`;
  return out;
}
