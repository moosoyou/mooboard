import type { SubBasket } from "./equityBasket";

/**
 * K-beauty equity index — THE FOLD.
 *
 * Pure: daily closes in, levels / returns / contributions out. No I/O and no
 * clock (the caller passes `closedThrough`), so every rule below is pinned by
 * a test with hand-built bars.
 *
 * THE METHOD, which the panel's Method section paraphrases:
 *
 *  · PRICE, NOT TOTAL RETURN. Closes as the provider reports them: adjusted
 *    for splits, not for dividends. KOSPI and KOSDAQ are price indices too, so
 *    the comparison is like with like; a dividend-adjusted basket against a
 *    price benchmark would flatter the basket by its yield every year.
 *
 *  · EQUAL WEIGHT, REBALANCED MONTHLY. Every constituent gets 1/N at the base
 *    close and again at each month's last KRX close; between rebalances the
 *    holdings drift with price. Level on day t inside an interval that began
 *    at rebalance R:  L_t = L_R × mean_i( P_i,t / P_i,R ).
 *
 *  · WHEN A MEMBER JOINS IS DECIDED AT THE REBALANCE, from what was knowable
 *    then (WHO is a member is a 2026 classification — see HINDSIGHT in
 *    equityBasket.ts). A member is eligible from its declared first trading day and joins at the
 *    first rebalance on or after it at which the provider has a close; a
 *    delisted member is carried at its last close and dropped at the next
 *    rebalance. Past levels are never recomputed without a member that left —
 *    BUT ONLY WHILE THE PROVIDER STILL SERVES ITS HISTORY. Yahoo drops a
 *    delisted KRX ticker (checked 2026-09-29: 091990.KQ, Celltrion Healthcare,
 *    delisted Jan 2024, answers HTTP 404 "No data found, symbol may be
 *    delisted"), and a member with no data can only be excluded, so it then
 *    falls out of EVERY past level. That is survivorship bias. The fold names
 *    it as that (`delistedWithoutHistory`) rather than as an ordinary failed
 *    read; only a banked copy of the member's closes would undo it.
 *
 *  · THE CALENDAR is KRX sessions: from 2026 the exchange's published holiday
 *    list (lib/marketHolidays.generated.ts) decides; before its horizon, a
 *    session is a weekday on which KOSPI or KOSDAQ printed. (Checked
 *    2026-09-30: the provider has no index bar for two real KRX sessions,
 *    2022-01-03 and 2022-05-09, so those two are missing from the calendar;
 *    neither is a month-end.) A bar dated on a weekend or a published holiday
 *    is dropped.
 *
 *  · A MISSING BAR carries the member's last close (a zero return that day,
 *    which is what a holder of a halted stock sees). A member with no data at
 *    all is EXCLUDED AND NAMED — the others are not silently rescaled over it.
 *
 *  · THE ±30% RULE. KRX caps a stock's daily move at ±30% of the prior close
 *    (since 2015-06-15), so over k sessions a real price can move at most
 *    1.3^k − 1 up or 0.7^k − 1 down. A larger move between two real closes k
 *    sessions apart is treated as not a price — a split, bonus issue or
 *    consolidation the provider did not adjust. (The rare real exception is
 *    KRX's re-listing auction after a split or merger halt, which is not bound
 *    by ±30% of the prior close; it would be dropped as a break, and named.)
 *    k counts EVERY session in the calendar between the two bars (before 2026
 *    that calendar lacks the two sessions noted above), including ones the
 *    provider has no member bar for: a
 *    missing bar is a provider gap, not a session the stock did not trade.
 *    (Checked: across Samsung Electronics' 2018 split halt the provider serves
 *    the halted sessions as flat, zero-volume bars, so a halt never widens the
 *    limit — the resumption close is still compared with one session before.)
 *    A move beyond one session's limit but inside the compounded one is kept
 *    as a price and noted in neutral text (`gap_move`).
 *    The limit is NOT applied in the liquidation-trading window (정리매매) —
 *    the last LIQUIDATION_SESSIONS sessions up to a declared delisting — where
 *    KRX lifts it. That collapse is the loss a holder took; read as a break it
 *    would sit the member out of that month and erase the loss.
 *    A break takes the member out of the ONE rebalance interval containing
 *    it and puts it back at the next rebalance, and the panel names it.
 *    The interval's real return is unknown, so it is not guessed: no repair,
 *    no interpolation. Because the member leaves the whole interval, a break
 *    inside the month still running restates that month's levels from before
 *    it — the one place a published level can change, and the panel says so. Measured on live data: iFamily SC's close fell 51.2% on
 *    2024-02-19, the ex-date of a 1:1 bonus issue the provider books as a 2:1
 *    split on 2024-02-28 and never applies across 02-19 — without this rule
 *    the New-wave line would have booked a fake half-loss for one member.
 */

export interface DailyBar {
  /** KRX-local date, YYYY-MM-DD. */
  date: string;
  close: number;
}

export interface SplitEvent {
  date: string;
  ratio: string;
}

export interface SeriesIn {
  symbol: string;
  /** `null` = the read failed (`error` says why); `[]` = the provider answered with nothing. */
  bars: DailyBar[] | null;
  error?: string;
  /**
   * The provider answered that it has NO data for this symbol (HTTP 404, "No
   * data found, symbol may be delisted") — a permanent answer, unlike a
   * timeout or a 429. Only a declared delisting treats it differently.
   */
  gone?: boolean;
  /** The provider's own split records — used to EXPLAIN a break, never to repair one. */
  splits?: SplitEvent[];
}

export interface MemberIn extends SeriesIn {
  companyId: string;
  name: string;
  basket: SubBasket;
  listedOn: string;
  delistedAfter?: string;
}

export interface BenchmarkIn extends SeriesIn {
  label: string;
}

export type LineId = SubBasket | "all";

export interface LineDef {
  id: LineId;
  label: string;
  /** `null` = every member (the All-members line). */
  basket: SubBasket | null;
  /** A line starts at the first rebalance with at least this many members. */
  minMembersAtBase: number;
  benchmark: string;
}

export interface KrxHolidays {
  dates: ReadonlySet<string>;
  /** Inclusive years the published list covers. Outside it, weekdays only. */
  horizon: { start: number; end: number };
}

export interface IndexInput {
  baseDate: string;
  /** The last KRX-local date whose session has CLOSED — see `krxClosedThrough`. */
  closedThrough: string;
  holidays: KrxHolidays;
  benchmarks: BenchmarkIn[];
  members: MemberIn[];
  lines: LineDef[];
  /**
   * Also return each member's daily closes (`MemberRow.series`). Off by
   * default: the equity-index route serves five years of sessions and does
   * not draw members one by one, so it would ship ~20k numbers nobody reads.
   * The Companies route turns it on to draw each stock against its own index.
   */
  memberSeries?: boolean;
}

export type PeriodId = "mom" | "qoq" | "ytd" | "yoy" | "1m" | "3m" | "6m" | "1y";
export const PERIOD_IDS: PeriodId[] = ["mom", "qoq", "ytd", "yoy", "1m", "3m", "6m", "1y"];

export interface PeriodOut {
  id: PeriodId;
  label: string;
  /** The exact span, in words ("Aug 2026", "since 29 Aug 2026"). */
  detail: string;
  from: string | null;
  to: string | null;
}

export type Returns = Record<PeriodId, number | null>;

export interface MemberFlag {
  kind: "join_delayed" | "late_provider" | "break" | "gap_move" | "stale" | "pre_listing_bars" | "delisted";
  /** Situational — amber on screen. A flag with no effect on the index stays neutral. */
  caution: boolean;
  text: string;
}

export interface MemberRow {
  symbol: string;
  companyId: string;
  name: string;
  basket: SubBasket;
  listedOn: string;
  /** First KRX date the provider has a close for, on or after `listedOn`. */
  providerFrom: string;
  /** The first rebalance at which it entered its sub-basket. */
  joined: string | null;
  /** In the current interval's constituents? */
  inIndexNow: boolean;
  /** 1/N set at the last rebalance, and that weight after drifting to `asOf`. */
  weightSet: number | null;
  weightNow: number | null;
  returns: Returns;
  /** Percentage-point contribution to its SUB-BASKET's return over each period;
   *  summed over a sub-basket's members it equals that line's return exactly. */
  contribution: Returns;
  /** Sessions carried at the last close for this member alone (common gaps excluded). */
  carried: number;
  lastBar: string;
  /** `sessions`: how many KRX sessions the move spans (1 = consecutive closes). */
  breaks: { date: string; sessions: number; move: number; outFrom: string; outTo: string }[];
  flags: MemberFlag[];
  /** Only with `IndexInput.memberSeries`. */
  series?: MemberSeries;
}

/**
 * A member's closes on the index's own basis, for drawing it against a
 * benchmark: the carried close on every session of `dates` (null before its
 * first close on or after listing), and EVERY ±30% break the fold found —
 * including ones before the member was first held, which `breaks` leaves out
 * because they cost the index nothing. A chart that rebases across a break
 * would draw an unadjusted split as a price move, so a caller starts after
 * the last break inside its window.
 */
export interface MemberSeries {
  closes: (number | null)[];
  breakDates: string[];
}

export interface LineOut {
  id: LineId;
  label: string;
  basket: SubBasket | null;
  benchmark: string;
  /** The line's own base date (level 100), or null if it never started. */
  base: string | null;
  /** Aligned to `dates`; null before `base`. */
  levels: (number | null)[];
  returns: Returns;
  sinceBase: number | null;
  /** Constituent count, as a step series — one entry per change. */
  counts: { from: string; n: number }[];
  membersNow: number;
  membersAtBase: number;
  /** Intervals with no eligible member — held flat, and said so. */
  flat: { from: string; to: string }[];
}

export interface BenchmarkOut {
  symbol: string;
  label: string;
  /** Aligned to `dates`, rebased to 100 at the global base; null if the read failed. */
  levels: (number | null)[] | null;
  returns: Returns;
  error?: string;
}

export interface EquityIndexResult {
  asOf: string;
  baseDate: string;
  closedThrough: string;
  dates: string[];
  rebalances: string[];
  lastRebalance: string;
  /** Has the month containing `asOf` had its last session? */
  monthComplete: boolean;
  periods: PeriodOut[];
  lines: LineOut[];
  benchmarks: BenchmarkOut[];
  members: MemberRow[];
  /** Members with no usable data — excluded AND named. `gone`: a declared
   *  delisting the provider no longer serves — permanent, so re-reading will
   *  not heal it (it does not make the read partial; see cachePolicy.ts). */
  excluded: { symbol: string; companyId: string; name: string; basket: SubBasket; reason: string; gone?: true }[];
  calendar: {
    sessions: number;
    /** Benchmark bars dated on a weekend or published KRX holiday — dropped. */
    offSessionBars: string[];
    /** Published KRX sessions no benchmark printed — reported, not invented. */
    unprintedSessions: string[];
    /** Sessions most members lack a bar for while the indices printed — a
     *  provider gap, carried for everyone and reported once here rather than
     *  as a flag on every row. */
    commonGaps: { date: string; missing: number; of: number }[];
  };
}

/* ── constants ─────────────────────────────────────────────────────────── */

/** KRX's daily price limit since 2015-06-15, as a fraction of the prior close. */
export const KRX_DAILY_LIMIT = 0.3;
/** Float and tick rounding: a limit-up close computes to 0.3000x, never 0.301. */
const LIMIT_TOLERANCE = 0.001;
/**
 * KRX's liquidation-trading window (정리매매): the last seven sessions before a
 * delisting, traded with NO daily price limit. Counted back from a member's
 * declared `delistedAfter`, its last trading day. A delisting without such a
 * window (a merger's share swap) also skips the ±30% test for its last seven
 * sessions; an unadjusted split in a company's final week is unlikely enough
 * that one rule for every delisting is the better trade than a second field.
 */
export const LIQUIDATION_SESSIONS = 7;

/**
 * Is a close-to-close move over `k` sessions impossible as a real KRX price?
 *
 * Each session can move at most ±30%, so k sessions compound to at most
 * 1.3^k − 1 up and 0.7^k − 1 down — asymmetric, because a fall compounds
 * toward zero. For k = 1 this is the plain ±30% test. The tolerance is added
 * once: KRX rounds each limit price DOWN to the tick, so a real path never
 * exceeds the exact product, and the tolerance only absorbs float error.
 */
export function beyondKrxLimit(move: number, k: number): boolean {
  return move > (1 + KRX_DAILY_LIMIT) ** k - 1 + LIMIT_TOLERANCE || move < (1 - KRX_DAILY_LIMIT) ** k - 1 - LIMIT_TOLERANCE;
}
/** Beyond this many sessions without a bar, a carried member is flagged. */
export const STALE_SESSIONS = 5;
/**
 * When today's bar counts as a close: 17:00 KST. Before it, today's bar may be
 * an intraday price and must not be a close.
 *
 * The regular session closes at 15:30, but NOT every day: on the college
 * entrance exam (CSAT) day in November KRX opens an hour late and closes at
 * 16:30. A 16:00 cutoff read that day's 16:00 price as the close, and the edge
 * cache (which flips at this same minute) held it for up to twelve hours.
 * 17:00 clears the latest close KRX keeps with half an hour of margin, without
 * a list of exam dates to maintain; the cost is that a normal day's close
 * appears an hour later than it could.
 */
export const KRX_CLOSED_BY_KST_MINUTES = 17 * 60;

/* ── date helpers (all on KRX-local YYYY-MM-DD strings) ────────────────── */

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayOfWeek = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
const isWeekend = (d: string) => {
  const w = dayOfWeek(d);
  return w === 0 || w === 6;
};
function addDays(d: string, n: number): string {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
/** Same day `n` months earlier/later, clamped to the month's last day. */
function addMonths(d: string, n: number): string {
  const y = Number(d.slice(0, 4));
  const m = Number(d.slice(5, 7)) - 1 + n;
  const yy = y + Math.floor(m / 12);
  const mm = ((m % 12) + 12) % 12;
  const last = new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate();
  const dd = Math.min(Number(d.slice(8, 10)), last);
  return `${yy}-${String(mm + 1).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
}
/** "2026-08" shifted by `n` months. */
function shiftMonth(ym: string, n: number): string {
  return addMonths(`${ym}-01`, n).slice(0, 7);
}
const monthName = (ym: string) => `${MON[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
/** A signed percentage with a true minus sign, as the panel prints returns. */
const signedPct = (x: number) => `${x > 0 ? "+" : x < 0 ? "\u2212" : ""}${Math.abs(x * 100).toFixed(1)}%`;
export const niceDate = (d: string) => `${Number(d.slice(8, 10))} ${MON[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;

/**
 * The last KRX-local date whose session has closed at `nowMs`.
 *
 * Korea has no daylight saving, so KST is UTC+9 all year. Before the cutoff
 * (`KRX_CLOSED_BY_KST_MINUTES`) the provider's bar for today may be an intraday
 * price; using it as a close would put a part-session into a daily-close index
 * and restate it at the real close.
 */
export function krxClosedThrough(nowMs: number): string {
  const kst = new Date(nowMs + 9 * 3_600_000);
  const today = kst.toISOString().slice(0, 10);
  const minutes = kst.getUTCHours() * 60 + kst.getUTCMinutes();
  return minutes >= KRX_CLOSED_BY_KST_MINUTES ? today : addDays(today, -1);
}

function inHorizon(d: string, h: KrxHolidays): boolean {
  const y = Number(d.slice(0, 4));
  return y >= h.horizon.start && y <= h.horizon.end;
}

/** Known NOT to be a session: a weekend, or a holiday on the published list. */
function knownClosed(d: string, h: KrxHolidays): boolean {
  return isWeekend(d) || (inHorizon(d, h) && h.dates.has(d));
}

/**
 * Has the month containing `asOf` had its last session? True when no weekday
 * that is not a published holiday remains in it. Outside the holiday horizon
 * only weekends are known, so a month ending in holidays reads as incomplete —
 * the cautious answer, since it withholds a month-end rather than inventing one.
 */
export function monthComplete(asOf: string, h: KrxHolidays): boolean {
  const ym = asOf.slice(0, 7);
  for (let d = addDays(asOf, 1); d.slice(0, 7) === ym; d = addDays(d, 1)) {
    if (!knownClosed(d, h)) return false;
  }
  return true;
}

/* ── calendar ──────────────────────────────────────────────────────────── */

export interface KrxCalendar {
  sessions: string[];
  offSessionBars: string[];
  unprintedSessions: string[];
}

/**
 * KRX sessions up to `closedThrough`.
 *
 * Built from what the benchmarks PRINTED, filtered by what the exchange
 * PUBLISHED: a benchmark bar on a published holiday is dropped (and named),
 * and a published session no benchmark printed is named but not added — an
 * invented session would add a flat day to every line.
 */
export function krxCalendar(benchmarks: BenchmarkIn[], h: KrxHolidays, closedThrough: string): KrxCalendar {
  const printed = new Set<string>();
  for (const b of benchmarks) for (const bar of b.bars ?? []) if (bar.date <= closedThrough && Number.isFinite(bar.close)) printed.add(bar.date);
  const offSessionBars: string[] = [];
  const sessions: string[] = [];
  for (const d of [...printed].sort()) {
    if (knownClosed(d, h)) offSessionBars.push(d);
    else sessions.push(d);
  }
  const unprintedSessions: string[] = [];
  if (sessions.length) {
    const start = sessions[0] > `${h.horizon.start}-01-01` ? sessions[0] : `${h.horizon.start}-01-01`;
    for (let d = start; d <= closedThrough; d = addDays(d, 1)) {
      if (inHorizon(d, h) && !knownClosed(d, h) && !printed.has(d)) unprintedSessions.push(d);
    }
  }
  return { sessions, offSessionBars, unprintedSessions };
}

/* ── per-series preparation ────────────────────────────────────────────── */

interface Prepared {
  m: MemberIn;
  /** Last real close at or before each session; null before the first. */
  carried: (number | null)[];
  real: boolean[];
  firstReal: number;
  lastReal: number;
  listIdx: number;
  /** Index of the last session it traded; Infinity while listed. */
  delistIdx: number;
  /** Session index of the close AFTER each limit-breaking move, and of the
   *  real close before it (`index − from` sessions apart). */
  breaks: { index: number; from: number; move: number }[];
  /** Moves across a provider gap beyond ONE session's limit but inside the
   *  compounded one — kept as prices, noted. */
  gapMoves: { index: number; from: number; move: number }[];
  preListingBars: number;
}

function lowerBound(xs: string[], d: string): number {
  let lo = 0, hi = xs.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] < d) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
/** Index of the last session on or before `d`, or -1. */
function onOrBefore(sessions: string[], d: string): number {
  const i = lowerBound(sessions, d);
  return i < sessions.length && sessions[i] === d ? i : i - 1;
}

function carry(sessions: string[], bars: DailyBar[], from = ""): { carried: (number | null)[]; real: boolean[]; firstReal: number; lastReal: number } {
  const at = new Map<string, number>();
  for (const b of bars) if (b.date >= from && Number.isFinite(b.close) && b.close > 0) at.set(b.date, b.close);
  const carried: (number | null)[] = new Array(sessions.length).fill(null);
  const real: boolean[] = new Array(sessions.length).fill(false);
  let last: number | null = null, firstReal = -1, lastReal = -1;
  sessions.forEach((d, i) => {
    const c = at.get(d);
    if (c != null) {
      last = c;
      real[i] = true;
      if (firstReal < 0) firstReal = i;
      lastReal = i;
    }
    carried[i] = last;
  });
  return { carried, real, firstReal, lastReal };
}

type Excluded = { excluded: string; gone?: true };

/**
 * The exclusion for a DECLARED delisting with no usable history.
 *
 * The Method promises that a delisted member stays in every past level. With
 * this provider that holds only while Yahoo still serves the ticker, and it
 * drops delisted KRX tickers. So this is worded as what it is — survivorship
 * bias — never as an ordinary failed read that the next one will fix.
 *
 * `gone` marks the provider's permanent answer: "no data" (HTTP 404) or an
 * empty history. Re-reading every five minutes will not bring that back, so
 * it does not make the read partial (cachePolicy.ts) — it is named on every
 * read instead. Any other failure (a 429, a timeout) is worded as a failed
 * read and stays partial, since the provider may still serve the ticker.
 */
function delistedWithoutHistory(m: MemberIn, answeredEmpty: boolean): Excluded {
  const gone = answeredEmpty || !!m.gone;
  return {
    excluded:
      `delisted after ${niceDate(m.delistedAfter!)}, and the provider ${gone ? "no longer serves its history" : "read failed"}` +
      `${m.error ? ` (${m.error})` : ""} — so it is missing from every past level: the survivorship bias the delisting rule ` +
      "exists to prevent. Only a banked copy of its daily closes would put it back",
    ...(gone ? { gone: true as const } : {}),
  };
}

function prepare(sessions: string[], m: MemberIn): Prepared | Excluded {
  if (m.bars === null) {
    if (m.delistedAfter) return delistedWithoutHistory(m, false);
    return { excluded: `the provider read failed${m.error ? ` — ${m.error}` : ""}` };
  }
  const preListingBars = m.bars.filter((b) => b.date < m.listedOn).length;
  const { carried, real, firstReal, lastReal } = carry(sessions, m.bars, m.listedOn);
  if (firstReal < 0) {
    if (m.delistedAfter) return delistedWithoutHistory(m, true);
    return { excluded: "the provider returned no daily close on or after its listing date" };
  }
  const listIdx = lowerBound(sessions, m.listedOn);
  const delistIdx = m.delistedAfter ? onOrBefore(sessions, m.delistedAfter) : Infinity;
  // First session of the liquidation window; Infinity while listed. The move
  // INTO its first session is exempt too — liquidation opens with no limit.
  const liquidationFrom = delistIdx - (LIQUIDATION_SESSIONS - 1);
  const breaks: Prepared["breaks"] = [];
  const gapMoves: Prepared["gapMoves"] = [];
  let prev = -1;
  for (let i = firstReal; i <= lastReal; i++) {
    if (!real[i]) continue;
    if (prev >= 0 && !(i >= liquidationFrom && i <= delistIdx)) {
      const move = carried[i]! / carried[prev]! - 1;
      // Sessions spanned, missing provider bars included: see the Method's
      // ±30% rule. Compared bar to bar with a flat ±30%, a real two-day +40%
      // across one missing bar read as a corporate action and was dropped.
      const k = i - prev;
      if (beyondKrxLimit(move, k)) breaks.push({ index: i, from: prev, move });
      else if (k > 1 && beyondKrxLimit(move, 1)) gapMoves.push({ index: i, from: prev, move });
    }
    prev = i;
  }
  return { m, carried, real, firstReal, lastReal, listIdx, delistIdx, breaks, gapMoves, preListingBars };
}

/**
 * May this member be held over the interval (s, e]?
 *
 * Decided at the rebalance close `s`, from what was knowable then about
 * listing and prices (membership itself is a 2026 classification) — except
 * for a limit break inside the interval, which is a DATA repair rather than a
 * selection: the alternative is booking a price move that never happened.
 */
function eligible(p: Prepared, s: number, e: number): boolean {
  if (s < p.listIdx || s < p.firstReal) return false;
  if (p.carried[s] == null) return false;
  if (s >= p.delistIdx) return false;
  return !p.breaks.some((b) => b.index > s && b.index <= e);
}

/* ── rebalancing and levels ────────────────────────────────────────────── */

/** The base session, then each month's last session after it. The session
 *  that ends the data is a month-end only if its month is complete. */
export function rebalanceIndices(sessions: string[], baseIdx: number, lastMonthComplete: boolean): number[] {
  const out = [baseIdx];
  for (let i = baseIdx; i < sessions.length; i++) {
    const isEnd = i < sessions.length - 1 ? sessions[i].slice(0, 7) !== sessions[i + 1].slice(0, 7) : lastMonthComplete;
    if (isEnd && i !== baseIdx) out.push(i);
  }
  return out;
}

interface Interval {
  start: number;
  end: number;
  members: number[];
}

interface LineCalc {
  levels: (number | null)[];
  baseIdx: number | null;
  intervals: Interval[];
  flat: { from: number; to: number }[];
}

function computeLine(prepared: Prepared[], pick: (p: Prepared) => boolean, rebals: number[], n: number, minAtBase: number): LineCalc {
  const levels: (number | null)[] = new Array(n).fill(null);
  const intervals: Interval[] = [];
  const flat: LineCalc["flat"] = [];
  let baseIdx: number | null = null;
  rebals.forEach((s, k) => {
    const e = k + 1 < rebals.length ? rebals[k + 1] : n - 1;
    const members = prepared.flatMap((p, j) => (pick(p) && eligible(p, s, e) ? [j] : []));
    if (baseIdx === null) {
      if (members.length < minAtBase) return;
      baseIdx = s;
      levels[s] = 100;
    }
    intervals.push({ start: s, end: e, members });
    const L = levels[s]!;
    if (!members.length) {
      // Started, then emptied (a lone member suspended or delisted). Held flat
      // and reported: a gap would hide the line, a guess would invent it.
      for (let t = s + 1; t <= e; t++) levels[t] = L;
      if (e > s) flat.push({ from: s, to: e });
      return;
    }
    for (let t = s + 1; t <= e; t++) {
      let sum = 0;
      for (const j of members) sum += prepared[j].carried[t]! / prepared[j].carried[s]!;
      levels[t] = (L * sum) / members.length;
    }
  });
  return { levels, baseIdx, intervals, flat };
}

/**
 * A member's percentage-point contribution to its line over (from, to].
 *
 * Exact and additive: within an interval that began at rebalance R with N
 * members, a member's slice of the line's move from a to b is
 *     L_R / (N · L_from) × (P_b − P_a) / P_R
 * and summing that over the line's members gives (L_b − L_a) / L_from, which
 * telescopes across intervals to the line's return. So the column sums to the
 * headline, which the tests pin — a contribution table that does not add up
 * is one a reader cannot use.
 */
function contributionOf(line: LineCalc, j: number, prepared: Prepared[], from: number, to: number): number | null {
  const Lf = line.levels[from];
  if (Lf == null) return null;
  let sum = 0;
  let held = false;
  for (const iv of line.intervals) {
    const a = Math.max(iv.start, from);
    const b = Math.min(iv.end, to);
    if (a >= b || !iv.members.includes(j)) continue;
    held = true;
    const P = prepared[j].carried;
    sum += (line.levels[iv.start]! / (iv.members.length * Lf)) * ((P[b]! - P[a]!) / P[iv.start]!);
  }
  return held ? sum : null;
}

/* ── periods ───────────────────────────────────────────────────────────── */

interface PeriodIdx {
  id: PeriodId;
  label: string;
  detail: string;
  from: number | null;
  to: number | null;
}

/**
 * MoM / QoQ / YoY are CALENDAR periods ending at the last COMPLETE month —
 * month-end close to month-end close — so they do not overlap the trailing
 * windows and a half-finished month is never reported as a month. YTD and
 * 1M/3M/6M/1Y are trailing to the latest close.
 */
function periodIndices(sessions: string[], asOf: number, complete: boolean): PeriodIdx[] {
  const monthEnd = new Map<string, number>();
  sessions.forEach((d, i) => monthEnd.set(d.slice(0, 7), i));
  const curYm = sessions[asOf].slice(0, 7);
  if (!complete) monthEnd.delete(curYm);
  const M = complete ? curYm : shiftMonth(curYm, -1);
  const me = (ym: string) => monthEnd.get(ym) ?? null;
  const qEnd = (() => {
    let ym = M;
    while (Number(ym.slice(5, 7)) % 3 !== 0) ym = shiftMonth(ym, -1);
    return ym;
  })();
  const q = `${Math.ceil(Number(qEnd.slice(5, 7)) / 3)}Q${qEnd.slice(2, 4)}`;
  const y = sessions[asOf].slice(0, 4);
  const prevYearEnd = me(`${Number(y) - 1}-12`);
  const back = (months: number) => {
    const i = onOrBefore(sessions, addMonths(sessions[asOf], -months));
    return i >= 0 ? i : null;
  };
  const since = (i: number | null) => (i == null ? "before the data" : `since ${niceDate(sessions[i])}`);
  const trailing = (id: PeriodId, label: string, months: number): PeriodIdx => {
    const from = back(months);
    return { id, label, detail: since(from), from, to: asOf };
  };
  return [
    { id: "mom", label: "MoM", detail: monthName(M), from: me(shiftMonth(M, -1)), to: me(M) },
    { id: "qoq", label: "QoQ", detail: q, from: me(shiftMonth(qEnd, -3)), to: me(qEnd) },
    { id: "ytd", label: "YTD", detail: prevYearEnd == null ? "before the data" : `${y}, ${since(prevYearEnd)}`, from: prevYearEnd, to: asOf },
    { id: "yoy", label: "YoY", detail: `${monthName(M)} vs ${monthName(shiftMonth(M, -12))}`, from: me(shiftMonth(M, -12)), to: me(M) },
    trailing("1m", "1M", 1),
    trailing("3m", "3M", 3),
    trailing("6m", "6M", 6),
    trailing("1y", "1Y", 12),
  ];
}

function returnsOf(series: (number | null)[], periods: PeriodIdx[], ok: (from: number, to: number) => boolean = () => true): Returns {
  const out = {} as Returns;
  for (const p of periods) {
    const a = p.from == null ? null : series[p.from];
    const b = p.to == null ? null : series[p.to];
    out[p.id] = a != null && b != null && p.from! < p.to! && ok(p.from!, p.to!) ? b / a - 1 : null;
  }
  return out;
}

const emptyReturns = (): Returns => Object.fromEntries(PERIOD_IDS.map((id) => [id, null])) as Returns;

const round2 = (x: number | null) => (x == null ? null : Math.round(x * 100) / 100);

/**
 * A benchmark's levels re-based to 100 at index `baseI` — for a panel whose
 * line starts later than the index (Distributors, from Silicon2's first
 * month-end), so the line and its benchmark both read 100 on the line's own
 * base. Null before `baseI`, since the comparison starts with the line, and
 * wherever the input is null. `null` outright when the benchmark has no level
 * at that base: there is nothing honest to re-base on, so no line is drawn.
 */
export function rebaseAt(levels: (number | null)[], baseI: number): (number | null)[] | null {
  const at = levels[baseI];
  if (at == null || !(at > 0)) return null;
  return levels.map((v, i) => (i < baseI || v == null ? null : (v / at) * 100));
}

/* ── the fold ──────────────────────────────────────────────────────────── */

export function computeEquityIndex(input: IndexInput): EquityIndexResult {
  const { holidays, closedThrough } = input;
  const cal = krxCalendar(input.benchmarks, holidays, closedThrough);
  const sessions = cal.sessions;
  if (!sessions.length) throw new Error("no KRX session calendar: neither KOSPI nor KOSDAQ returned a daily history");
  const baseIdx = lowerBound(sessions, input.baseDate);
  if (baseIdx >= sessions.length) throw new Error(`no KRX session on or after the base date ${input.baseDate}`);
  const n = sessions.length;
  const asOf = n - 1;
  const complete = monthComplete(sessions[asOf], holidays);
  const rebals = rebalanceIndices(sessions, baseIdx, complete);

  const prepared: Prepared[] = [];
  const excluded: EquityIndexResult["excluded"] = [];
  for (const m of input.members) {
    const p = prepare(sessions, m);
    if ("excluded" in p) excluded.push({ symbol: m.symbol, companyId: m.companyId, name: m.name, basket: m.basket, reason: p.excluded, ...(p.gone ? { gone: p.gone } : {}) });
    else prepared.push(p);
  }
  if (!prepared.length) throw new Error("no member has usable daily closes");

  const periods = periodIndices(sessions, asOf, complete);
  const slice = <T>(xs: T[]) => xs.slice(baseIdx);

  // Lines
  const calcs = new Map<LineId, LineCalc>();
  const lines: LineOut[] = input.lines.map((def) => {
    const calc = computeLine(prepared, (p) => def.basket === null || p.m.basket === def.basket, rebals, n, def.minMembersAtBase);
    calcs.set(def.id, calc);
    const counts: LineOut["counts"] = [];
    for (const iv of calc.intervals) {
      if (counts[counts.length - 1]?.n !== iv.members.length) counts.push({ from: sessions[iv.start], n: iv.members.length });
    }
    const lastIv = calc.intervals[calc.intervals.length - 1];
    return {
      id: def.id,
      label: def.label,
      basket: def.basket,
      benchmark: def.benchmark,
      base: calc.baseIdx == null ? null : sessions[calc.baseIdx],
      levels: slice(calc.levels).map(round2),
      returns: returnsOf(calc.levels, periods),
      sinceBase: calc.baseIdx == null ? null : calc.levels[asOf]! / 100 - 1,
      counts,
      membersNow: lastIv?.members.length ?? 0,
      membersAtBase: calc.intervals[0]?.members.length ?? 0,
      flat: calc.flat.map((f) => ({ from: sessions[f.from], to: sessions[f.to] })),
    };
  });

  // Benchmarks
  const benchmarks: BenchmarkOut[] = input.benchmarks.map((b) => {
    if (b.bars === null) return { symbol: b.symbol, label: b.label, levels: null, returns: emptyReturns(), error: b.error ?? "read failed" };
    const { carried } = carry(sessions, b.bars);
    const base = carried[baseIdx];
    if (base == null) return { symbol: b.symbol, label: b.label, levels: null, returns: emptyReturns(), error: "no close at the base date" };
    return {
      symbol: b.symbol,
      label: b.label,
      levels: slice(carried).map((c) => round2(c == null ? null : (c / base) * 100)),
      returns: returnsOf(carried, periods),
    };
  });

  // Common gaps: most live members without a bar while the indices printed.
  const commonGaps: EquityIndexResult["calendar"]["commonGaps"] = [];
  const commonSet = new Set<number>();
  for (let i = baseIdx; i < n; i++) {
    const live = prepared.filter((p) => i >= p.firstReal && i <= p.delistIdx);
    const missing = live.filter((p) => !p.real[i]).length;
    if (live.length >= 2 && missing >= Math.max(2, Math.ceil(live.length / 2))) {
      commonGaps.push({ date: sessions[i], missing, of: live.length });
      commonSet.add(i);
    }
  }

  // Members
  /** The global rebalance interval (s, e] containing session i; null at or before the base. */
  const intervalOf = (i: number) => {
    if (i <= rebals[0]) return null;
    let k = 0;
    while (k + 1 < rebals.length && rebals[k + 1] < i) k++;
    return { s: rebals[k], e: k + 1 < rebals.length ? rebals[k + 1] : n - 1 };
  };
  /** "on 13 Feb 2024" / "for the 3 sessions 13 Feb 2024 to 15 Feb 2024" —
   *  the sessions strictly between two real bars. */
  const noBarBetween = (from: number, to: number) =>
    to - from === 2
      ? `no provider bar on ${niceDate(sessions[from + 1])}`
      : `no provider bar for the ${to - from - 1} sessions ${niceDate(sessions[from + 1])} to ${niceDate(sessions[to - 1])}`;
  /** A move between two real closes, in words, with how many sessions it spans. */
  const moveWords = (x: { index: number; from: number; move: number }) => {
    const k = x.index - x.from;
    return k === 1
      ? `The close moved ${signedPct(x.move)} on ${niceDate(sessions[x.index])}`
      : `The close moved ${signedPct(x.move)} over ${k} sessions to ${niceDate(sessions[x.index])} (${noBarBetween(x.from, x.index)})`;
  };
  const members: MemberRow[] = prepared.map((p, j) => {
    const m = p.m;
    const line = calcs.get(m.basket);
    const inLine = (line?.intervals ?? []).filter((iv) => iv.members.includes(j));
    const joined = inLine[0] ? sessions[inLine[0].start] : null;
    const lastIv = line?.intervals[line.intervals.length - 1];
    const inIndexNow = !!lastIv?.members.includes(j);
    let weightSet: number | null = null;
    let weightNow: number | null = null;
    if (line && lastIv && inIndexNow) {
      weightSet = 1 / lastIv.members.length;
      weightNow = (p.carried[asOf]! / p.carried[lastIv.start]!) * (line.levels[lastIv.start]! / (lastIv.members.length * line.levels[asOf]!));
    }
    const noBreakIn = (from: number, to: number) => !p.breaks.some((b) => b.index > from && b.index <= to);
    const priceReturns = returnsOf(p.carried, periods, (from, to) => from >= p.listIdx && from >= p.firstReal && noBreakIn(from, to));
    const contribution = {} as Returns;
    for (const per of periods) {
      contribution[per.id] = line && per.from != null && per.to != null && per.from < per.to ? contributionOf(line, j, prepared, per.from, per.to) : null;
    }

    const flags: MemberFlag[] = [];
    const listFirst = p.listIdx < n ? p.listIdx : -1;
    // A listing before the fetched window (VT, 2000) has `listIdx` 0, the
    // window's first session — so "k sessions after the listing" would be a
    // false count, and a provider start before the base changes nothing. For
    // such a member only a real delay (no close at the base) is worth a word.
    const listedInWindow = m.listedOn >= sessions[0];
    if (listFirst >= 0 && p.firstReal > listFirst) {
      const firstRebal = rebals.find((r) => r >= listFirst);
      const delayed = firstRebal != null && firstRebal < p.firstReal;
      const k = p.firstReal - listFirst;
      if (delayed || listedInWindow) {
        flags.push({
          kind: delayed ? "join_delayed" : "late_provider",
          caution: delayed,
          text: delayed
            ? `Listed ${niceDate(m.listedOn)}, but the provider has no close until ${niceDate(sessions[p.firstReal])} — so it missed the ${niceDate(sessions[firstRebal!])} rebalance and joined at the next one.`
            : `The provider's history starts ${niceDate(sessions[p.firstReal])}, ${k} session${k === 1 ? "" : "s"} after the ${niceDate(m.listedOn)} listing. No effect: it joins at the first month-end either way.`,
        });
      }
    }
    if (p.preListingBars > 0) {
      flags.push({ kind: "pre_listing_bars", caution: false, text: `${p.preListingBars} provider bars dated before the ${niceDate(m.listedOn)} listing were ignored.` });
    }
    // A break only costs the member an interval it would otherwise have been
    // held for. One at or before the base, or before the member first became
    // eligible, changes nothing: its reference price is already post-break.
    const breaks: MemberRow["breaks"] = [];
    for (const b of p.breaks) {
      const iv = intervalOf(b.index);
      const k = b.index - b.from;
      const split = (m.splits ?? []).find((s) => Math.abs(Date.parse(s.date) - Date.parse(sessions[b.index])) <= 15 * 86_400_000);
      const what =
        `${moveWords(b)}, beyond KRX's ±30% daily limit${k === 1 ? "" : ` compounded over ${k} sessions`} — an unadjusted corporate action` +
        (split ? ` (the provider books a ${split.ratio} split on ${niceDate(split.date)} but does not adjust across this date)` : "");
      if (!iv || iv.s < p.listIdx || iv.s < p.firstReal || iv.s >= p.delistIdx) {
        flags.push({ kind: "break", caution: false, text: `${what}. It falls before the member was first held, so the index never uses a price from before it.` });
        continue;
      }
      breaks.push({ date: sessions[b.index], sessions: k, move: b.move, outFrom: sessions[iv.s], outTo: sessions[iv.e] });
      // In the month still running, the interval ends at the latest close, not
      // at a rebalance — "to the <date> one" would name a rebalance that has
      // not happened. The member is out of the WHOLE interval, so this month's
      // levels from before the break are restated too; the Method says so.
      const open = iv.e === asOf && !complete;
      flags.push({
        kind: "break",
        caution: true,
        text:
          `${what}. Out of the basket from the ${niceDate(sessions[iv.s])} rebalance ` +
          (open ? "to date (the month is still open)" : `to the ${niceDate(sessions[iv.e])} one`) +
          "; that interval's return is not guessed.",
      });
    }
    // Neutral: the index holds this move as a price, exactly as declared. It
    // is said because it is the one kind of move the ±30% rule lets through
    // on the strength of the sessions in between. Before the base it is not
    // in the index at all, so nothing is said.
    for (const g of p.gapMoves) {
      if (g.index <= baseIdx) continue;
      const k = g.index - g.from;
      flags.push({
        kind: "gap_move",
        caution: false,
        text: `${moveWords(g)} — beyond one session's ±30% limit but inside the limit compounded over ${k} sessions, so it is kept as a price.`,
      });
    }
    const idle = asOf - p.lastReal;
    if (idle > STALE_SESSIONS && !(m.delistedAfter && p.lastReal >= p.delistIdx)) {
      flags.push({ kind: "stale", caution: true, text: `No bar since ${niceDate(sessions[p.lastReal])} (${idle} sessions) — carried at that close. A halt or a delisting the map has not recorded.` });
    }
    if (m.delistedAfter) {
      // True only because this row exists — the provider still served the
      // history. When it stops, the member is excluded instead, and named
      // as survivorship bias (`delistedWithoutHistory`).
      flags.push({
        kind: "delisted",
        caution: false,
        text: `Delisted after ${niceDate(m.delistedAfter)}; carried at its last close to the next rebalance, then dropped. Its history stays in every past level while the provider still serves it.`,
      });
    }
    let carried = 0;
    for (let i = Math.max(baseIdx, p.firstReal); i <= Math.min(asOf, p.delistIdx); i++) if (!p.real[i] && !commonSet.has(i)) carried++;

    return {
      symbol: m.symbol,
      companyId: m.companyId,
      name: m.name,
      basket: m.basket,
      listedOn: m.listedOn,
      providerFrom: sessions[p.firstReal],
      joined,
      inIndexNow,
      weightSet,
      weightNow,
      returns: priceReturns,
      contribution,
      carried,
      lastBar: sessions[p.lastReal],
      breaks,
      flags,
      ...(input.memberSeries ? { series: { closes: slice(p.carried), breakDates: p.breaks.map((b) => sessions[b.index]) } } : {}),
    };
  });

  return {
    asOf: sessions[asOf],
    baseDate: sessions[baseIdx],
    closedThrough,
    dates: slice(sessions),
    rebalances: rebals.map((i) => sessions[i]),
    lastRebalance: sessions[rebals[rebals.length - 1]],
    monthComplete: complete,
    periods: periods.map((p) => ({ id: p.id, label: p.label, detail: p.detail, from: p.from == null ? null : sessions[p.from], to: p.to == null ? null : sessions[p.to] })),
    lines,
    benchmarks,
    members,
    excluded,
    calendar: {
      sessions: n - baseIdx,
      offSessionBars: cal.offSessionBars,
      unprintedSessions: cal.unprintedSessions,
      commonGaps,
    },
  };
}
