import { SMALL_BASE_USD, compare, windowSum, type CellSeries, type DestinationInfo } from "./trade";
import { calendarDeclared, calendarShift } from "./tradeCalendar";
import { LONG_RUN_FROM } from "./tradeCodes";
import { formatPct, formatUsd } from "./tradeFormat";
import { noteLands, type LongRunBasis, type LongRunPayload } from "./tradeLongRun";
import { addMonths, monthLabel, monthsBetween, periodYear, shortMonth, type Period } from "./tradePeriods";
import { REGIONS, type RegionKey, type SeriesKey } from "./tradeRegions";
import type { TradeNote } from "./tradeNotes";

/**
 * "In the record since 2002" — where the newest export reading sits in the
 * whole stored history: a fold over the long run's cube
 * (/api/kbeauty/trade-history, tradeLongRun.ts), on the All cosmetics basis,
 * for World and each of the eleven destinations. Pure and client-safe; no new
 * data and no call of its own, so it recomputes with every month Korea Customs
 * prints.
 *
 * WHAT IT READS, per series, at the newest month:
 *  · the 12-month total against every 12-month window since the first (Jan–Dec
 *    2002): a record, or "the highest since <month>", or how far below its
 *    highest window ("59% below its Nov 2021 peak");
 *  · the 3-month YoY — the Monthly lede's — against every 3-month YoY since the
 *    first (Jan–Mar 2003): "the highest (lowest) since <month>", or a record;
 *  · how many months in a row the 3-month YoY has been above zero;
 *  · and, across the ten named destinations, which is the largest on 12-month
 *    totals, since when, and when it last was before that.
 * Counts and clauses only — never a badge, a colour or a score.
 *
 * THE RANKING RULE, stated once in the Reference (RECORDS_RULE). A window is
 * SKIPPED — neither the reading nor a benchmark — when it holds one of the two
 * lettered single-month entries (tradeNotes.ts; World and China only), when it
 * starts before a definition change the series holds (CODE_SPLITS, or a bloc's
 * membership), and, for a YoY, when its year-earlier base is under the small-
 * base bar or the window is calendar-shifted (Seollal or Chuseok moved month
 * against a year earlier; tradeCalendar.ts, declared from 2002). "Since"
 * names the latest window at least as high (or as low), and only when it is
 * SINCE_MIN_MONTHS or more back. Levels before LEVEL_BASIS_FROM are compared
 * only one way (see there). Nothing is adjusted: a skipped window is simply not
 * used.
 */

/** The level: a 12-month total, a whole year of festivals in every window. */
export const LEVEL_MONTHS = 12;

/** The growth: a 3-month total against the same three months a year earlier — the Monthly lede's 3-month YoY. */
export const GROWTH_MONTHS = 3;

/**
 * "The highest since <month>" is said only when that month is at least this
 * far back. A nearer one is not a superlative: "the highest since last March"
 * is a month-to-month wobble, not a place in the record.
 */
export const SINCE_MIN_MONTHS = 24;

/**
 * The first month the board's totals and the most-cited ones count the same
 * lines (aboutData's "cited totals" line): before it the board's run above them
 * — they hold soap lines the cited totals leave out — and from it they agree to
 * within $1mn a year. So a 12-month total is compared with a window that starts
 * earlier only where it is ABOVE it — above the board's figure is above the
 * cited one too, so a record holds on either count — and no "highest since"
 * or "below its peak" ever names such a window. Growth compares a basket with
 * itself at both ends, so 3-month YoYs are ranked on every window.
 */
export const LEVEL_BASIS_FROM: Period = "2020-01";

/**
 * A run of 3-month YoYs above zero is named from a full year. Shorter, it is
 * the lede's own month-to-month reading, not a place in the record.
 */
export const RUN_MIN_MONTHS = 12;

/** "Jan–Dec 2002": a window of `len` months from `from`. */
const windowLabel = (from: Period, len: number) => `${shortMonth(from)}–${monthLabel(addMonths(from, len - 1))}`;

/** The rule, once, for the Reference (aboutData.ts) — every number read from the constants. */
export const RECORDS_RULE =
  `In the record since ${periodYear(LONG_RUN_FROM)}: on the All cosmetics basis, for World and each destination, the ${LEVEL_MONTHS}-month total to the newest month is set against every ${LEVEL_MONTHS}-month window from ${windowLabel(LONG_RUN_FROM, LEVEL_MONTHS)}, and the ${GROWTH_MONTHS}-month YoY against every one from ${windowLabel(addMonths(LONG_RUN_FROM, 12), GROWTH_MONTHS)}. ` +
  `A window is skipped — neither the reading nor a benchmark — when it holds one of the two lettered single-month entries to China (for World and China), when it starts before a definition change, and, for a YoY, when the year-earlier base averages under $${SMALL_BASE_USD / 1e6}mn a month or the window is calendar-shifted (Seollal or Chuseok moved month against a year earlier). ` +
  `"Highest (lowest) since <month>" names the latest window at least as high (low), only when it is ${SINCE_MIN_MONTHS} months or more back. ` +
  `Before ${periodYear(LEVEL_BASIS_FROM)} the board's totals run above the most-cited ones, so a ${LEVEL_MONTHS}-month window starting before ${monthLabel(LEVEL_BASIS_FROM)} can keep a reading from being a record but is never named: a record holds on either count, and no "highest since" or "below its peak" names such a window. ` +
  `A run — the months in a row whose ${GROWTH_MONTHS}-month YoY, as printed, is above zero — is named from ${RUN_MIN_MONTHS} months. The largest destination is the largest of the ten named on ${LEVEL_MONTHS}-month totals; Rest of world is never one.`;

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

/**
 * Every window of `s` that counts, up to `end`, under the ranking rule.
 * `entries`: the indices of the lettered entries that land on this series.
 */
export function rankedWindows(s: CellSeries, periods: Period[], end: number, entries: number[]): SeriesWindows {
  const from = definitionStart(s, periods, end);
  const touches = (lo: number, hi: number) => entries.some((i) => i >= lo && i <= hi);
  const levels: Ranked[] = [];
  const growth: Ranked[] = [];
  for (let e = 0; e <= end; e++) {
    const lo = e - LEVEL_MONTHS + 1;
    if (lo >= from) {
      const v = windowSum(s, e, LEVEL_MONTHS).value;
      if (v != null && !touches(lo, e)) levels.push({ end: e, period: periods[e], value: v });
    }
    const base = e - 12 - GROWTH_MONTHS + 1;
    if (base >= from && !touches(e - GROWTH_MONTHS + 1, e) && !touches(base, e - 12) && calendarDeclared(periods[e], GROWTH_MONTHS) && !calendarShift(periods[e], GROWTH_MONTHS)) {
      const c = compare(s, periods, e, GROWTH_MONTHS, 12);
      if (c.pct != null) growth.push({ end: e, period: periods[e], value: c.pct });
    }
  }
  return { levels, growth };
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

// ─── Readings ───────────────────────────────────────────────────────────────

export interface LevelReading {
  /** The 12-month total to the newest month. */
  value: number;
  /** Above every earlier 12-month window that counts. */
  record: boolean;
  /** Not a record: the latest earlier window at least as high — "the highest since <month>" — when far enough back and on the cited basis. */
  since: Period | null;
  /** Not a record: the highest window that counts (the earlier on a tie) and how far below it the reading is (0.59 = 59% below) — only when it is on the cited basis. */
  peak: { period: Period; value: number; below: number } | null;
}

/** The newest 12-month total's place among the windows that count; null when it does not count itself, or nothing comes before it. */
export function levelReading(w: SeriesWindows, periods: Period[], end: number): LevelReading | null {
  const cur = w.levels.find((x) => x.end === end);
  const earlier = w.levels.filter((x) => x.end < end);
  if (!cur || !earlier.length) return null;
  if (earlier.every((x) => cur.value > x.value)) return { value: cur.value, record: true, since: null, peak: null };
  const higher = earlier.filter((x) => x.value >= cur.value);
  const last = higher[higher.length - 1];
  const since = onCitedBasis(last, periods) && monthsBetween(last.period, periods[end]) >= SINCE_MIN_MONTHS ? last.period : null;
  const top = earlier.reduce((m, x) => (x.value > m.value ? x : m));
  const peak = onCitedBasis(top, periods) ? { period: top.period, value: top.value, below: 1 - cur.value / top.value } : null;
  return { value: cur.value, record: false, since, peak };
}

export interface GrowthReading {
  pct: number;
  /**
   * "high"/"low" with `since` null: above (below) every earlier YoY that counts
   * — a record. With `since`: the highest (lowest) since that month. Null when
   * the reading does not count (calendar-shifted, say) or is no superlative.
   */
  rank: { kind: "high" | "low"; since: Period | null } | null;
}

/** The newest 3-month YoY and its place; null when there is no YoY to the newest month. */
export function growthReading(s: CellSeries, w: SeriesWindows, periods: Period[], end: number): GrowthReading | null {
  const pct = compare(s, periods, end, GROWTH_MONTHS, 12).pct;
  if (pct == null) return null;
  const cur = w.growth.find((x) => x.end === end);
  const earlier = w.growth.filter((x) => x.end < end);
  if (!cur || !earlier.length) return { pct, rank: null };
  if (earlier.every((x) => cur.value > x.value)) return { pct, rank: { kind: "high", since: null } };
  if (earlier.every((x) => cur.value < x.value)) return { pct, rank: { kind: "low", since: null } };
  const far = (xs: Ranked[]) => {
    const last = xs[xs.length - 1];
    return last && monthsBetween(last.period, periods[end]) >= SINCE_MIN_MONTHS ? last.period : null;
  };
  const high = far(earlier.filter((x) => x.value >= cur.value));
  if (high) return { pct, rank: { kind: "high", since: high } };
  const low = far(earlier.filter((x) => x.value <= cur.value));
  return { pct, rank: low ? { kind: "low", since: low } : null };
}

/**
 * Months in a row, to the newest, whose 3-month YoY is above zero AS PRINTED —
 * a calendar-shifted month counts as the board prints it, so the run never
 * disagrees with the YoY strip. A month with no YoY, or one touching a
 * lettered entry, ends it. Null when the newest is not above zero.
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
  /** The first 12-month window of the run that reaches the newest month. */
  since: Period;
  /** Who led in the window that counts just before it. */
  passed: { key: RegionKey; label: string } | null;
  /** The last window that counts, before the run, in which it led — null when it never had. */
  before: Period | null;
}

export interface TradeRecords {
  /** The first month the windows reach back to (LONG_RUN_FROM once the history is stored). */
  from: Period;
  /** The newest month: every reading is to it. */
  end: Period;
  world: SeriesRecords;
  /** The ten named destinations and Rest of world, in the board's order. */
  destinations: SeriesRecords[];
  /** Destinations at a 12-month record — only when every one has a 12-month reading. */
  atRecord: { count: number; of: number } | null;
  largest: LargestRun | null;
}

/**
 * The largest of the ten named destinations on 12-month totals, as a run
 * reaching the newest month. A month counts only when every named
 * destination's window does (rankedWindows); the run steps over a month that
 * does not, as "since" does. A tie goes to the destination declared first.
 */
function largestRun(byKey: Map<SeriesKey, SeriesWindows>, periods: Period[], end: number, label: (k: SeriesKey) => string): LargestRun | null {
  const named = REGIONS.map((r) => r.key);
  const maps = named.map((k) => new Map((byKey.get(k)?.levels ?? []).map((x) => [x.end, x.value])));
  const leaders: { end: number; key: RegionKey }[] = [];
  for (let e = 0; e <= end; e++) {
    const vals = maps.map((m) => m.get(e));
    if (vals.some((v) => v == null)) continue;
    let best = 0;
    for (let i = 1; i < vals.length; i++) if (vals[i]! > vals[best]!) best = i;
    leaders.push({ end: e, key: named[best] });
  }
  const last = leaders[leaders.length - 1];
  if (!last || last.end !== end) return null;
  let a = leaders.length - 1;
  while (a > 0 && leaders[a - 1].key === last.key) a--;
  const prev = a > 0 ? leaders[a - 1] : null;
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
    passed: prev ? { key: prev.key, label: label(prev.key) } : null,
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
    end: periods[end],
    world: worldRecords,
    destinations: dests,
    atRecord: all ? { count: dests.filter((d) => d.level!.record).length, of: dests.length } : null,
    largest: largestRun(byKey, periods, end, label),
  };
}

/** The long-run payload's readings, on the All cosmetics basis (the select of useTradeRecords). */
export function recordsOf(p: Pick<LongRunPayload, "bases" | "periods" | "notes" | "destinations">): TradeRecords | null {
  return p.bases.all ? tradeRecords(p.bases.all, p.periods, p.notes, p.destinations) : null;
}

// ─── Words ──────────────────────────────────────────────────────────────────

/** "In the record since 2002, to Aug 2026" — every line opens with it, so it is tied to the data month. */
export function recordsHead(r: TradeRecords): string {
  return `In the record since ${periodYear(r.from)}, to ${monthLabel(r.end)}`;
}

/** "59%", but "1.7%" under ten: a whole percent would print a window a fraction below its peak as "0% below". */
function belowText(x: number): string {
  return x >= 0.095 ? `${Math.round(x * 100)}%` : `${(x * 100).toFixed(1)}%`;
}

/**
 * "12-month total $13.71bn, a record" · "…, the highest since Mar 2023" ·
 * "…, 59% below its Nov 2021 peak". Null when the total has no place to state
 * (its highest window starts before LEVEL_BASIS_FROM): a bare total is not a
 * reading of the record.
 */
export function levelClause(l: LevelReading): string | null {
  const head = `${LEVEL_MONTHS}-month total ${formatUsd(l.value)}`;
  if (l.record) return `${head}, a record`;
  if (l.since) return `${head}, the highest since ${monthLabel(l.since)}`;
  if (l.peak) return `${head}, ${belowText(l.peak.below)} below its ${monthLabel(l.peak.period)} peak`;
  return null;
}

/**
 * "3-month YoY +43.3%, the highest since Jul 2018, above zero for 38 months in
 * a row". The figure only with its rank: a shifted YoY's figure is in the
 * lede, with its marker, and a bare repeat here would travel without it. The
 * run alone otherwise ("3-month YoY above zero for 39 months in a row"); null
 * when there is neither.
 */
export function growthClause(g: GrowthReading | null, run: SeriesRecords["run"]): string | null {
  const parts: string[] = [];
  if (g?.rank) {
    const kind = g.rank.kind === "high" ? "highest" : "lowest";
    parts.push(g.rank.since ? `the ${kind} since ${monthLabel(g.rank.since)}` : `a record ${g.rank.kind}`);
  }
  if (run && run.months >= RUN_MIN_MONTHS) parts.push(`above zero for ${run.months} months in a row`);
  if (!parts.length) return null;
  return g?.rank ? `${GROWTH_MONTHS}-month YoY ${formatPct(g.pct)}, ${parts.join(", ")}` : `${GROWTH_MONTHS}-month YoY ${parts.join(", ")}`;
}

/**
 * The one line under the Monthly lede and in the Overview's Exports tile:
 * "In the record since 2002, to Aug 2026: World 12-month total $13.71bn, a
 * record; 3-month YoY +43.3%, the highest since Jul 2018, above zero for 38
 * months in a row; 8 of 11 destinations at a 12-month record." Records are
 * one count, never badges. Null when World has nothing to say.
 */
export function recordsLine(r: TradeRecords): string | null {
  const parts: string[] = [];
  const level = r.world.level ? levelClause(r.world.level) : null;
  if (level) parts.push(`World ${level}`);
  const g = growthClause(r.world.growth, r.world.run);
  if (g) parts.push(g);
  if (r.atRecord) parts.push(`${r.atRecord.count} of ${r.atRecord.of} destinations at a ${LEVEL_MONTHS}-month record`);
  return parts.length ? `${recordsHead(r)}: ${parts.join("; ")}.` : null;
}

/** A destination's clauses for its grid tooltip: "12-month total $1.99bn, 59% below its Nov 2021 peak; 3-month YoY …". Empty when there are none. */
export function seriesClauses(s: SeriesRecords): string[] {
  return [s.level ? levelClause(s.level) : null, growthClause(s.growth, s.run)].filter((x): x is string => x != null);
}

/**
 * "On 12-month totals the United States has been the largest destination since
 * Oct 2025, passing China — the first time since Apr 2004." Null without a
 * run; the closing clause only when it led before.
 */
export function largestText(l: LargestRun): string {
  const passed = l.passed ? `, passing ${theName(l.passed.label)}` : "";
  const before = l.before ? ` — the first time since ${monthLabel(l.before)}` : "";
  return `On ${LEVEL_MONTHS}-month totals ${theName(l.label)} has been the largest destination since ${monthLabel(l.since)}${passed}${before}.`;
}

/** "the United States", "the EU-27", but "China", "ASEAN-10" — a destination's name inside a sentence. */
function theName(label: string): string {
  return /^(United |EU-|Middle )/.test(label) ? `the ${label}` : label;
}
