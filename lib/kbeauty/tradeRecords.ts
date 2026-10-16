import { SMALL_BASE_USD, compare, windowSum, type CellSeries, type DestinationInfo } from "./trade";
import { CALENDAR_YEARS, calendarDeclared, calendarShift, splitsFestivalPair } from "./tradeCalendar";
import { LONG_RUN_FROM } from "./tradeCodes";
import { formatPct, formatUsd } from "./tradeFormat";
import { noteLands, yearSpan, type LongRunBasis } from "./tradeLongRun";
import { addMonths, monthLabel, monthsBetween, periodYear, shortMonth, type Period } from "./tradePeriods";
import { REGIONS, theName, type RegionKey, type SeriesKey } from "./tradeRegions";
import { RESIDUAL_ENTRIES, entriesOn, markText, windowLetters, type EntryMark, type TradeNote } from "./tradeNotes";

/**
 * The record line — where the newest export reading sits in the whole stored
 * history ("Since 2002, to Aug 2026: …"): a fold over the long run's cube
 * (tradeLongRun.ts), on the All cosmetics basis, for World and each of the
 * twelve destinations (Rest of world among them). Pure, and run in two places on the same read: on the
 * server for /api/kbeauty/trade-records (the Monthly lede and the Overview's
 * Exports tile, ~3KB), and in the browser by the long-run view on the payload
 * it already holds. No new data, so it recomputes with every month Korea
 * Customs prints.
 *
 * WHAT IT READS, per series, at the newest month:
 *  · the 12-month total against every 12-month window since the first (Jan–Dec
 *    2002): a record, or "last this high in <month>", or how far below its
 *    highest window ("59% below its Nov 2021 peak");
 *  · the 3-month YoY — the Monthly lede's — against every 3-month YoY since the
 *    first (Jan–Mar 2003): "last this high (low) in <month>", or above (below)
 *    every earlier one;
 *  · how many months in a row the 3-month YoY has been above zero;
 *  · and, across the eleven named destinations, which is the largest on 12-month
 *    totals, from which window, whom it passed, and when it last was before
 *    that — on windows from LEVEL_BASIS_FROM only.
 * Counts and clauses only — never a badge, a colour or a score. A window is
 * named by its last month.
 *
 * THE RANKING RULE, stated once in the Reference (RECORDS_RULE). A window is
 * SKIPPED — neither the reading nor a benchmark — when it holds one of the two
 * lettered single-month entries (tradeNotes.ts; World and China only; for a
 * YoY, in its year-earlier window too), when it starts before a definition
 * change the series holds (CODE_SPLITS, or a bloc's membership), when it is
 * calendar-shifted (Seollal or Chuseok moved month against a year earlier:
 * tradeCalendar.ts, declared from 2002 — a 12-month window can be only when it
 * ends in January or September, the only twelve months that split a
 * festival's two months; the Monthly view marks no 12-month total), and, for
 * a YoY, when its year-earlier base is under the small-base bar. "Last this
 * high in" names the latest window at least as high (or as low), and only
 * when it is SINCE_MIN_MONTHS or more back. A record on a series whose
 * ranking starts later than the history (a small base early on) says how far
 * back it reaches. Levels before LEVEL_BASIS_FROM are compared only one way
 * (see there). Nothing is adjusted: a skipped window is simply not used.
 */

/**
 * The level: a 12-month total. Every one holds a year of working days, but not
 * always one of each festival: twelve months ending in January or September
 * split Seollal's or Chuseok's two months, so against a year earlier they can
 * hold it twice, once or not at all (calendarShift), and a window that is
 * shifted is skipped like any calendar-shifted one.
 */
export const LEVEL_MONTHS = 12;

/** The growth: a 3-month total against the same three months a year earlier — the Monthly lede's 3-month YoY. */
export const GROWTH_MONTHS = 3;

/**
 * "Last this high in <month>" is said only when that month is at least this
 * far back. A nearer one is not a superlative: "last this high last March" is
 * a month-to-month wobble, not a place in the record.
 */
export const SINCE_MIN_MONTHS = 24;

/**
 * The first month the board's totals and the most-cited ones count the same
 * lines (aboutData's "cited totals" line): before it the board's run above them
 * — they hold soap lines the cited totals leave out — and from it they agree to
 * within $1mn a year. So a 12-month total is compared with a window that starts
 * earlier only where it is ABOVE it — above the board's figure is above the
 * cited one too, so a record holds on either count — and no "last this high
 * in", "below its peak" or "last the largest in" ever names such a window. The
 * largest destination is read on these windows only: before it, the order of
 * two destinations can sit inside the gap — on the board's totals, soap lines
 * included, the United States was larger than China by only 0.1-5.4% in the
 * windows to Jul 2003-Apr 2004. Growth compares a basket with itself at both
 * ends, so 3-month YoYs are ranked on every window.
 */
export const LEVEL_BASIS_FROM: Period = "2020-01";

/**
 * A run of 3-month YoYs above zero is named from a full year. Shorter, it is
 * the lede's own month-to-month reading, not a place in the record.
 */
export const RUN_MIN_MONTHS = 12;

/** "Jan–Dec 2002": a window of `len` months from `from`. */
const windowLabel = (from: Period, len: number) => `${shortMonth(from)}–${monthLabel(addMonths(from, len - 1))}`;

/** "Since 2002" — the record line's opening words, and its name in the Reference. */
const SINCE_HEAD = `Since ${periodYear(LONG_RUN_FROM)}`;

/** The rule, once, for the Reference (aboutData.ts) — every number read from the constants. */
export const RECORDS_RULE =
  `The record line ("${SINCE_HEAD}, to <month>: …", under the Monthly lede): on the All cosmetics basis, for World and each destination, the ${LEVEL_MONTHS}-month total to the newest month is set against every ${LEVEL_MONTHS}-month window from ${windowLabel(LONG_RUN_FROM, LEVEL_MONTHS)}, and the ${GROWTH_MONTHS}-month YoY against every one from ${windowLabel(addMonths(LONG_RUN_FROM, 12), GROWTH_MONTHS)}; a window is named by its last month. ` +
  `A window is skipped — neither the reading nor a benchmark — when it, or for a YoY its year-earlier window, holds one of the two lettered single-month entries to China (for World and China), when it starts before a definition change, when it is calendar-shifted (Seollal or Chuseok moved month against a year earlier, as the Monthly view marks a month, a ${GROWTH_MONTHS}-month YoY, a quarter to date or a year to date; it does not mark a ${LEVEL_MONTHS}-month total, which can be calendar-shifted only when it ends in January or September, the only twelve months that split a festival's two months; working days are counted Monday to Friday throughout, so a festival Saturday before the five-day week, phased in 2004–2011, is not counted; where the festival dates, ${CALENDAR_YEARS.from}–${CALENDAR_YEARS.to}, do not reach the window or the year-earlier window, a window that could be shifted is skipped too), and, for a YoY, when the year-earlier base averages under $${SMALL_BASE_USD / 1e6}mn a month. An entry inside Rest of world (lettered ${RESIDUAL_ENTRIES.map((e) => e.letter).join(", ")}; see Korea Customs exports) skips no window: a reading whose window holds it — for a YoY, either window — carries its letter, and so does a month the line names whose window holds it ("last this high in", "below its peak", "back to"). ` +
  `A record — "a record" for a ${LEVEL_MONTHS}-month total, "above (below) every earlier one" for a YoY — is above (below) every earlier window that counts; where a series' first window that counts comes later than the history's first, the line says how far back it reaches ("back to <month>"). ` +
  `"Last this high (low) in <month>" names the latest window at least as high (low), only when it is ${SINCE_MIN_MONTHS} months or more back; otherwise a ${LEVEL_MONTHS}-month total gives how far it is below its highest window ("N% below its <month> peak"). ` +
  `Before ${periodYear(LEVEL_BASIS_FROM)} the board's totals run above the most-cited ones, so a ${LEVEL_MONTHS}-month window starting before ${monthLabel(LEVEL_BASIS_FROM)} can keep a reading from being a record but is never named: a record holds on either count, and no "last this high in", "below its peak" or "before that" names such a window. ` +
  `A run — the months in a row whose ${GROWTH_MONTHS}-month YoY, as printed, is above zero; a month with no YoY, or touching one of the two entries to China, ends it — is named from ${RUN_MIN_MONTHS} months. ` +
  `The largest destination (the long run's United States vs China) is the largest of the named destinations on ${LEVEL_MONTHS}-month totals, in windows from ${windowLabel(LEVEL_BASIS_FROM, LEVEL_MONTHS)} on; it sets destinations against each other within one window, so a calendar-shifted window counts there. It is named only for an unbroken run of windows, reaching the newest month, that began when it passed another among them; Rest of world is never one.`;

// ─── Windows ────────────────────────────────────────────────────────────────

interface Ranked {
  /** Index into `periods` of the window's last month. */
  end: number;
  period: Period;
  value: number;
}

interface SeriesWindows {
  /** 12-month totals that count, oldest first. */
  levels: Ranked[];
  /** 3-month YoYs that count, oldest first (value = the fractional change). */
  growth: Ranked[];
  /**
   * 12-month totals for the largest destination, oldest first: `levels` with
   * the calendar-shifted windows kept — destinations in one window share its
   * working days, so a shift moves no destination past another.
   */
  sizes: Ranked[];
}

/** The first index a window may start at to be on the definition the series has at `end`: after the latest change at or before it. */
function definitionStart(s: CellSeries, periods: Period[], end: number): number {
  let from = 0;
  for (const b of s.breaks ?? []) {
    const i = periods.indexOf(b);
    if (i > from && i <= end) from = i;
  }
  return from;
}

/** calendarSkipped's answers: the festival table is fixed, and every series asks about the same windows. */
const SKIPPED = new Map<string, boolean>();

/**
 * Whether a window of `len` months ending at `p` is skipped for the calendar:
 * calendar-shifted, or — where the declared festival dates do not reach its
 * year-earlier window, so calendarShift's null means "not known" — one that
 * could be (it holds one month of a festival's pair). A window holding whole
 * pairs never can be, declared or not: the first 12-month windows of 2002-03
 * still count.
 */
export function calendarSkipped(p: Period, len: number): boolean {
  const k = `${p}/${len}`;
  let v = SKIPPED.get(k);
  if (v === undefined) {
    v = calendarDeclared(p, len) ? calendarShift(p, len) != null : splitsFestivalPair(null, p, len);
    SKIPPED.set(k, v);
  }
  return v;
}

/**
 * Every window of `s` that counts, up to `end`, under the ranking rule.
 * `entries`: the indices of the lettered entries that land on this series.
 */
export function rankedWindows(s: CellSeries, periods: Period[], end: number, entries: number[]): SeriesWindows {
  const from = definitionStart(s, periods, end);
  const touches = (lo: number, hi: number) => entries.some((i) => i >= lo && i <= hi);
  const levels: Ranked[] = [];
  const growth: Ranked[] = [];
  const sizes: Ranked[] = [];
  for (let e = 0; e <= end; e++) {
    const lo = e - LEVEL_MONTHS + 1;
    if (lo >= from) {
      const v = windowSum(s, e, LEVEL_MONTHS).value;
      if (v != null && !touches(lo, e)) {
        const w = { end: e, period: periods[e], value: v };
        sizes.push(w);
        if (!calendarSkipped(periods[e], LEVEL_MONTHS)) levels.push(w);
      }
    }
    const base = e - 12 - GROWTH_MONTHS + 1;
    if (base >= from && !touches(e - GROWTH_MONTHS + 1, e) && !touches(base, e - 12) && !calendarSkipped(periods[e], GROWTH_MONTHS)) {
      const c = compare(s, periods, e, GROWTH_MONTHS, 12);
      if (c.pct != null) growth.push({ end: e, period: periods[e], value: c.pct });
    }
  }
  return { levels, growth, sizes };
}

/** The indices of the lettered entries that land on a series of `basis` to `dest`. */
function entriesFor(notes: readonly TradeNote[], basis: LongRunBasis["key"], dest: SeriesKey, periods: Period[]): number[] {
  return notes.filter((n) => noteLands(n, basis, "total", dest)).flatMap((n) => {
    const i = periods.indexOf(n.period);
    return i >= 0 ? [i] : [];
  });
}

/** Whether a 12-month window lies wholly on the cited basis (LEVEL_BASIS_FROM on). */
function onCitedBasis(w: Ranked, periods: Period[]): boolean {
  return periods[w.end - LEVEL_MONTHS + 1] >= LEVEL_BASIS_FROM;
}

/**
 * The month the ranking of `xs` starts, when that is later than the first
 * window the history holds (`first`, an index): a record over windows from
 * 2013 is not a record since 2002, and says so. Null otherwise.
 */
function rankedFrom(xs: Ranked[], first: number): Period | null {
  return xs.length && xs[0].end > first ? xs[0].period : null;
}

// ─── Readings ───────────────────────────────────────────────────────────────

export interface LevelReading {
  /** The 12-month total to the newest month. */
  value: number;
  /** Above every earlier 12-month window that counts. */
  record: boolean;
  /** A record only: the first window that counts, when later than the history's first (rankedFrom). */
  rankedFrom: Period | null;
  /** Not a record: the latest earlier window at least as high — "last this high in <month>" — when far enough back and on the cited basis. */
  since: Period | null;
  /** Not a record: the highest window that counts (the earlier on a tie) and how far below it the reading is (0.59 = 59% below) — only when it is on the cited basis. */
  peak: { period: Period; value: number; below: number } | null;
}

/** The newest 12-month total's place among the windows that count; null when it does not count itself (calendar-shifted, say), or nothing comes before it. */
export function levelReading(w: SeriesWindows, periods: Period[], end: number): LevelReading | null {
  const cur = w.levels.find((x) => x.end === end);
  const earlier = w.levels.filter((x) => x.end < end);
  if (!cur || !earlier.length) return null;
  if (earlier.every((x) => cur.value > x.value)) return { value: cur.value, record: true, rankedFrom: rankedFrom(w.levels, LEVEL_MONTHS - 1), since: null, peak: null };
  const higher = earlier.filter((x) => x.value >= cur.value);
  const last = higher[higher.length - 1];
  const since = onCitedBasis(last, periods) && monthsBetween(last.period, periods[end]) >= SINCE_MIN_MONTHS ? last.period : null;
  const top = earlier.reduce((m, x) => (x.value > m.value ? x : m));
  const peak = onCitedBasis(top, periods) ? { period: top.period, value: top.value, below: 1 - cur.value / top.value } : null;
  return { value: cur.value, record: false, rankedFrom: null, since, peak };
}

export interface GrowthReading {
  pct: number;
  /**
   * "high"/"low" with `since` null: above (below) every earlier YoY that counts
   * — a record, with `rankedFrom` when the ranking starts later than the
   * history's first YoY. With `since`: last this high (low) in that month.
   * Null when the reading does not count (calendar-shifted, say) or is no
   * superlative.
   */
  rank: { kind: "high" | "low"; since: Period | null; rankedFrom: Period | null } | null;
}

/** The newest 3-month YoY and its place; null when there is no YoY to the newest month. */
export function growthReading(s: CellSeries, w: SeriesWindows, periods: Period[], end: number): GrowthReading | null {
  const pct = compare(s, periods, end, GROWTH_MONTHS, 12).pct;
  if (pct == null) return null;
  const cur = w.growth.find((x) => x.end === end);
  const earlier = w.growth.filter((x) => x.end < end);
  if (!cur || !earlier.length) return { pct, rank: null };
  const from = rankedFrom(w.growth, 12 + GROWTH_MONTHS - 1);
  if (earlier.every((x) => cur.value > x.value)) return { pct, rank: { kind: "high", since: null, rankedFrom: from } };
  if (earlier.every((x) => cur.value < x.value)) return { pct, rank: { kind: "low", since: null, rankedFrom: from } };
  const far = (xs: Ranked[]) => {
    const last = xs[xs.length - 1];
    return last && monthsBetween(last.period, periods[end]) >= SINCE_MIN_MONTHS ? last.period : null;
  };
  const high = far(earlier.filter((x) => x.value >= cur.value));
  if (high) return { pct, rank: { kind: "high", since: high, rankedFrom: null } };
  const low = far(earlier.filter((x) => x.value <= cur.value));
  return { pct, rank: low ? { kind: "low", since: low, rankedFrom: null } : null };
}

/**
 * Months in a row, to the newest, whose 3-month YoY is above zero AS PRINTED —
 * a calendar-shifted month counts as the Monthly lede prints its 3-month YoY
 * (with its marker), so the run never disagrees with the lede's figure for any
 * month of it. A month with no YoY, or one touching a lettered entry, ends it.
 * Null when the newest is not above zero.
 */
export function positiveRun(s: CellSeries, periods: Period[], end: number, entries: number[]): { months: number; from: Period } | null {
  const touches = (lo: number, hi: number) => entries.some((i) => i >= lo && i <= hi);
  let e = end;
  while (e >= 0) {
    const pct = compare(s, periods, e, GROWTH_MONTHS, 12).pct;
    if (pct == null || pct <= 0 || touches(e - GROWTH_MONTHS + 1, e) || touches(e - 12 - GROWTH_MONTHS + 1, e - 12)) break;
    e--;
  }
  const months = end - e;
  return months ? { months, from: periods[e + 1] } : null;
}

export interface SeriesRecords {
  key: SeriesKey;
  label: string;
  level: LevelReading | null;
  growth: GrowthReading | null;
  run: { months: number; from: Period } | null;
}

export interface LargestRun {
  key: RegionKey;
  label: string;
  /** The first 12-month window of the unbroken run that reaches the newest month. */
  since: Period;
  /** The largest in the window just before it. */
  passed: { key: RegionKey; label: string };
  /** The last window read, before the run, in which it was the largest — null when it never was. */
  before: Period | null;
}

export interface TradeRecords {
  /** The first month the windows reach back to (LONG_RUN_FROM once the history is stored). */
  from: Period;
  /**
   * The first year of World's unbroken run of complete years on this basis
   * (tradeLongRun.yearSpan) — the long run's first year, since every other
   * basis holds a subset of All cosmetics' lines (longRunFirstYear takes the
   * latest of the bases'): the Exports switch names it ("Since 2002") before
   * the long run itself is read. Null with no complete year.
   */
  firstYear: number | null;
  /** The newest month: every reading is to it. */
  end: Period;
  world: SeriesRecords;
  /** The eleven named destinations and Rest of world, in the board's order. */
  destinations: SeriesRecords[];
  /** Destinations at a record 12-month total — only when every destination's 12-month total to the newest month counts. */
  atRecord: { count: number; of: number } | null;
  largest: LargestRun | null;
}

/**
 * The largest of the eleven named destinations on 12-month totals, as a run
 * reaching the newest month — read on windows from LEVEL_BASIS_FROM only, so
 * "from", "passed" and "before that" never rest on a pre-2020 window. A
 * window is read only when every named destination's is (rankedWindows'
 * `sizes`: a calendar-shifted window is read, a lettered or pre-change one is
 * not). The run is UNBROKEN — "every 12-month total from … to …" — and the
 * window just before it must be read too, or there is no month it began:
 * null then, as when the run reaches back to the first window read. A tie goes
 * to the destination declared first.
 */
function largestRun(byKey: Map<SeriesKey, SeriesWindows>, periods: Period[], end: number, label: (k: SeriesKey) => string): LargestRun | null {
  const named = REGIONS.map((r) => r.key);
  const maps = named.map((k) => new Map((byKey.get(k)?.sizes ?? []).map((x) => [x.end, x.value])));
  const leaders: { end: number; key: RegionKey }[] = [];
  for (let e = LEVEL_MONTHS - 1; e <= end; e++) {
    if (periods[e - LEVEL_MONTHS + 1] < LEVEL_BASIS_FROM) continue;
    const vals = maps.map((m) => m.get(e));
    if (vals.some((v) => v == null)) continue;
    let best = 0;
    for (let i = 1; i < vals.length; i++) if (vals[i]! > vals[best]!) best = i;
    leaders.push({ end: e, key: named[best] });
  }
  const last = leaders[leaders.length - 1];
  if (!last || last.end !== end) return null;
  let a = leaders.length - 1;
  while (a > 0 && leaders[a - 1].key === last.key && leaders[a - 1].end === leaders[a].end - 1) a--;
  if (a === 0) return null;
  const prev = leaders[a - 1];
  if (prev.end !== leaders[a].end - 1) return null;
  let before: Period | null = null;
  for (let i = a - 1; i >= 0; i--) {
    if (leaders[i].key === last.key) {
      before = periods[leaders[i].end];
      break;
    }
  }
  return {
    key: last.key,
    label: label(last.key),
    since: periods[leaders[a].end],
    passed: { key: prev.key, label: label(prev.key) },
    before,
  };
}

/**
 * Every reading, to the newest month of `periods`. `basis` is the long run's
 * All cosmetics basis (recordsOf passes it); `destinations` gives the order
 * and the labels.
 */
export function tradeRecords(basis: LongRunBasis, periods: Period[], notes: readonly TradeNote[], destinations: DestinationInfo[]): TradeRecords | null {
  const end = periods.length - 1;
  const world = basis.world.total;
  if (end < 0 || !world) return null;
  const label = (k: SeriesKey) => destinations.find((d) => d.key === k)?.label ?? k;
  const byKey = new Map<SeriesKey, SeriesWindows>();
  const read = (key: SeriesKey, s: CellSeries): SeriesRecords => {
    const entries = entriesFor(notes, basis.key, key, periods);
    const w = rankedWindows(s, periods, end, entries);
    byKey.set(key, w);
    return { key, label: label(key), level: levelReading(w, periods, end), growth: growthReading(s, w, periods, end), run: positiveRun(s, periods, end, entries) };
  };
  const worldRecords = read("WORLD", world);
  const dests = destinations.flatMap((d) => {
    if (d.key === "WORLD") return [];
    const s = basis.destinations[d.key as Exclude<SeriesKey, "WORLD">];
    return s ? [read(d.key, s)] : [];
  });
  const all = dests.length === destinations.length - 1 && dests.every((d) => d.level);
  return {
    from: periods[0],
    firstYear: yearSpan(world, periods)?.first ?? null,
    end: periods[end],
    world: worldRecords,
    destinations: dests,
    atRecord: all ? { count: dests.filter((d) => d.level!.record).length, of: dests.length } : null,
    largest: largestRun(byKey, periods, end, label),
  };
}

/** The readings on the All cosmetics basis, from the long-run payload (its view) or the All-only fold (the trade-records route). */
export function recordsOf(p: { bases: { all?: LongRunBasis }; periods: Period[]; notes: readonly TradeNote[]; destinations: DestinationInfo[] }): TradeRecords | null {
  return p.bases.all ? tradeRecords(p.bases.all, p.periods, p.notes, p.destinations) : null;
}

/**
 * A destination's line under a grid window — its Total tooltip and the panel a
 * picked Total opens — only when the window ends at the readings' month: the
 * Monthly grid, or a quarter or a year that closes that month. Never under Q2
 * or 2025 when the readings are to Aug 2026.
 */
export function windowLine(r: TradeRecords | null, windowEnd: Period | null | undefined, key: SeriesKey, entries?: readonly EntryMark[] | null): string | null {
  return r && windowEnd === r.end ? seriesLine(r, key, recordMarks(r, entries, key)) : null;
}

/**
 * The letters a series' readings carry — the Monthly view's entries inside
 * Rest of world (tradeNotes.RESIDUAL_ENTRIES), on the All cosmetics basis:
 * the 12-month total's window, and the 3-month YoY's two windows. The record
 * line letters such an entry and skips no window for it; only the two China
 * entries (TRADE_NOTES) are skipped. So a window the line names as a
 * benchmark can hold one too: `on`, the entries on the series, letters it
 * (levelClause, growthClause) — "last this high in Aug 2026[c]".
 */
export interface RecordMarks {
  level: string[];
  growth: string[];
  on: { letter: string; period: Period }[];
}

export function recordMarks(r: Pick<TradeRecords, "end">, entries: readonly EntryMark[] | null | undefined, key: SeriesKey): RecordMarks {
  const on = entriesOn(entries, "all", "total", key).map((e) => ({ letter: e.letter, period: e.period }));
  return { level: windowLetters(on, r.end, LEVEL_MONTHS), growth: windowLetters(on, r.end, GROWTH_MONTHS, 12), on };
}

/** A month the line names, with the letters of the entries its window holds (`on`): "Aug 2026[c]". */
const namedMonth = (p: Period, on: RecordMarks["on"] | undefined, len: number, lag = 0) => `${monthLabel(p)}${markText(windowLetters(on ?? [], p, len, lag))}`;

// ─── Words ──────────────────────────────────────────────────────────────────

/** "Since 2002, to Aug 2026" — every line opens with it, so it is tied to the data month. */
export function recordsHead(r: TradeRecords): string {
  return `Since ${periodYear(r.from)}, to ${monthLabel(r.end)}`;
}

/** "59%", but "1.7%" under ten: a whole percent would print a window a fraction below its peak as "0% below". */
function belowText(x: number): string {
  return x >= 0.095 ? `${Math.round(x * 100)}%` : `${(x * 100).toFixed(1)}%`;
}

/** " back to Jun 2013": how far a record reaches, when its ranking starts later than the history's — the window lettered as any it names. */
const backTo = (p: Period | null, named: (p: Period) => string = monthLabel) => (p ? ` back to ${named(p)}` : "");

/**
 * "12-month total $13.71bn, a record" · "…, last this high in Mar 2023" ·
 * "…, 59% below its Nov 2021 peak". One place per total: a "last this high"
 * does not also give the distance below the highest window. Null when the
 * total has no place to state (its highest window starts before
 * LEVEL_BASIS_FROM): a bare total is not a reading of the record. `on`: a
 * named window holding an entry carries its letter ("below its Jul 2027
 * peak[c]"), as the reading's own does (`marks`).
 */
export function levelClause(l: LevelReading, marks?: readonly string[], on?: RecordMarks["on"]): string | null {
  const head = `${LEVEL_MONTHS}-month total ${formatUsd(l.value)}${markText(marks)}`;
  const named = (p: Period) => namedMonth(p, on, LEVEL_MONTHS);
  if (l.record) return `${head}, a record${backTo(l.rankedFrom, named)}`;
  if (l.since) return `${head}, last this high in ${named(l.since)}`;
  if (l.peak) return `${head}, ${belowText(l.peak.below)} below its ${monthLabel(l.peak.period)} peak${markText(windowLetters(on ?? [], l.peak.period, LEVEL_MONTHS))}`;
  return null;
}

/**
 * "3-month YoY +43.3%, last this high in Jul 2018, above zero for 38 months
 * in a row" · "…+215.9%, above every earlier one back to Jun 2013, …". Never
 * "record" (a line holding a record 12-month total would say it twice) and
 * never "highest" (the Overview tile's "Highest 3-month YoY" is the fastest
 * destination, another sense). The figure only with its rank: a shifted
 * YoY's figure is in the lede, with its marker, and a bare repeat here would
 * travel without it. The run alone otherwise ("3-month YoY above zero for 39
 * months in a row"); null when there is neither. `on`: a named YoY whose
 * windows hold an entry carries its letter, as levelClause's.
 */
export function growthClause(g: GrowthReading | null, run: SeriesRecords["run"], marks?: readonly string[], on?: RecordMarks["on"]): string | null {
  const parts: string[] = [];
  if (g?.rank) {
    const { kind, since, rankedFrom } = g.rank;
    const named = (p: Period) => namedMonth(p, on, GROWTH_MONTHS, 12);
    parts.push(since ? `last this ${kind} in ${named(since)}` : `${kind === "high" ? "above" : "below"} every earlier one${backTo(rankedFrom, named)}`);
  }
  if (run && run.months >= RUN_MIN_MONTHS) parts.push(`above zero for ${run.months} months in a row`);
  if (!parts.length) return null;
  // The letter after the figure, or — a run alone — after the words for the YoY whose newest month holds the entry.
  return g?.rank ? `${GROWTH_MONTHS}-month YoY ${formatPct(g.pct)}${markText(marks)}, ${parts.join(", ")}` : `${GROWTH_MONTHS}-month YoY${markText(marks)} ${parts.join(", ")}`;
}

/**
 * The one line under the Monthly lede and in the Overview's Exports tile:
 * "Since 2002, to Aug 2026: World 12-month total $13.71bn, a record, as for 9
 * of 12 destinations; 3-month YoY +43.3%, last this high in Jul 2018, above
 * zero for 38 months in a row." Records are one count, never badges, and
 * "record" is said once: the count joins World's own record, or stands as its
 * own clause when World's total is not one. (A World record "back to <month>"
 * would say it twice, but cannot occur: World's first window, Jan–Dec 2002,
 * holds whole festival pairs, no lettered entry and no definition change, so
 * its ranking always reaches it — pinned by the tests.) Null when World has
 * nothing to say.
 */
export function recordsLine(r: TradeRecords, marks?: RecordMarks | null): string | null {
  const parts: string[] = [];
  const level = r.world.level ? levelClause(r.world.level, marks?.level, marks?.on) : null;
  const n = r.atRecord;
  const joined = n != null && level != null && r.world.level!.record && !r.world.level!.rankedFrom;
  if (level) parts.push(`World ${level}${joined ? `, as for ${n.count ? n.count : "none"} of ${n.count ? "" : "the "}${n.of} destinations` : ""}`);
  const g = growthClause(r.world.growth, r.world.run, marks?.growth, marks?.on);
  if (g) parts.push(g);
  if (n && !joined) parts.push(`${n.count} of ${n.of} destinations at a record ${LEVEL_MONTHS}-month total`);
  return parts.length ? `${recordsHead(r)}: ${parts.join("; ")}.` : null;
}

/** A destination's clauses: "12-month total $1.99bn, 59% below its Nov 2021 peak; 3-month YoY …". Empty when there are none. */
export function seriesClauses(s: SeriesRecords, marks?: RecordMarks | null): string[] {
  return [s.level ? levelClause(s.level, marks?.level, marks?.on) : null, growthClause(s.growth, s.run, marks?.growth, marks?.on)].filter((x): x is string => x != null);
}

/**
 * One destination's line, for its grid tooltip and the picked-cell panel
 * (through windowLine): "Since 2002, to Aug 2026: 12-month total $1.99bn, 59%
 * below its Nov 2021 peak; 3-month YoY +17.8%, last this high in Nov 2021."
 * Null when it has no clause.
 */
export function seriesLine(r: TradeRecords, key: SeriesKey, marks?: RecordMarks | null): string | null {
  const s = key === "WORLD" ? r.world : r.destinations.find((d) => d.key === key);
  const clauses = s ? seriesClauses(s, marks) : [];
  return clauses.length ? `${recordsHead(r)}: ${clauses.join("; ")}.` : null;
}

/**
 * "The United States has been the largest destination in every 12-month total
 * from the one to Oct 2025 to the one to Aug 2026." — each window named, the
 * newest (`end`) among them, so no month reads as a calendar month or a single
 * window. ", when it passed China," after the first, unless `shown` already
 * draws the one it passed (the long run's United States vs China says so on
 * calendar years in its header); "; before that, it last was in the one to
 * <month>" only when it was the largest in an earlier window read
 * (LEVEL_BASIS_FROM on).
 */
export function largestText(l: LargestRun, end: Period, shown: readonly SeriesKey[] = []): string {
  const passed = shown.includes(l.passed.key) ? "" : `, when it passed ${theName(l.passed.label)},`;
  const before = l.before ? `; before that, it last was in the one to ${monthLabel(l.before)}` : "";
  return `${capital(theName(l.label))} has been the largest destination in every ${LEVEL_MONTHS}-month total from the one to ${monthLabel(l.since)}${passed} to the one to ${monthLabel(end)}${before}.`;
}

const capital = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

