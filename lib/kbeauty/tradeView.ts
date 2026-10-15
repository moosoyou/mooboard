import {
  BOLD_YOY,
  compare,
  gridAt,
  lastShown,
  momBand,
  movementOf,
  perKg,
  qtdAt,
  pairYoY,
  REVISION_FLAG,
  REVISION_PCT_DIGITS,
  overRevisionBar,
  releaseLabel,
  viewPoints,
  windowSum,
  type BasisCube,
  type BucketOrTotal,
  type CellSeries,
  type Comparison,
  type DestinationInfo,
  type GridWindow,
  type MomBandRead,
  type Movement,
  type Revision,
  type View,
} from "./trade";
import { calendarShift, type CalendarShift } from "./tradeCalendar";
import { formatMnFixed, formatPct, formatPerKg, formatUsd } from "./tradeFormat";
import { windowLetters } from "./tradeNotes";
import { addMonths, monthLabel, periodMonth, periodYear, quarterKey, type Period } from "./tradePeriods";
import type { SeriesKey } from "./tradeRegions";

/**
 * What the Exports tab draws, derived from the fold. Pure and client-safe.
 *
 * WHY A SEPARATE MODULE. trade.ts is the fold: every number the board shows is
 * computed there, in US dollars, at read time from monthly rows. The tab adds
 * one thing the fold does not have — a MEASURE toggle (value in USD, or unit
 * value in $ per kg) — and a handful of shapes a chart needs (a point with its
 * reason for being empty, a headline in either measure, a de-collided label).
 * Keeping those here, pinned by tests, means the components only lay things
 * out; no percentage is computed inside a .tsx file, and the $/kg reading can
 * never quietly skip a guard the USD reading applies.
 *
 * THE ONE RULE FOR $/kg. Unit value is value ÷ weight over the same window, and
 * its change is shown only where the VALUE change would be (comparePerKg): a
 * $/kg YoY on a base too small for a value YoY, or across a definition break,
 * would be the same meaningless number with a different unit on it.
 */

export type Measure = "usd" | "perKg";

/** Why a change is not shown. Null when it is. */
export type Why = "small_base" | "break" | "no_prior" | "unread" | "no_weight" | "incomplete";

/**
 * Words for each `Why`. Never printed on the face of the board — a change that
 * is not shown is simply blank there — but the Reference's "What the board
 * leaves out, and why" is generated from these, so the rule and its words
 * live in one place.
 */
export const WHY_TEXT: Record<Why, string> = {
  small_base: "small base — the prior period averages under $1mn a month, so no % is shown",
  break: "not comparable — the series' definition changes between the two periods, or had not settled by the earlier one",
  no_prior: "no prior-year figure on the axis",
  unread: "not every member was read for one of the two periods",
  no_weight: "no weight reported, so no unit value",
  incomplete: "the period is not complete yet",
};

/** A change, or the reason there is none. */
export interface Delta {
  pct: number | null;
  why: Why | null;
}

const NONE: Delta = { pct: null, why: null };

/**
 * The change of the `len`-month window ending at `end` against the one `lag`
 * months earlier, in `measure`, with the reason when it is withheld. The USD
 * guards (compare) decide for both measures; $/kg adds only "no weight".
 */
export function deltaOf(s: CellSeries, periods: Period[], end: number, len: number, lag: number, measure: Measure): Delta {
  const c = compare(s, periods, end, len, lag);
  const why = whyOf(s, c, end, len, lag);
  if (why) return { pct: null, why };
  if (measure === "usd") return { pct: c.pct, why: null };
  const a = perKg(windowSum(s, end, len));
  const b = perKg(windowSum(s, end - lag, len));
  if (a == null || b == null || b <= 0) return { pct: null, why: "no_weight" };
  return { pct: a / b - 1, why: null };
}

function whyOf(s: CellSeries, c: Comparison, end: number, len: number, lag: number): Why | null {
  if (c.broken) return "break";
  if (c.value == null || c.prior == null) {
    if (windowSum(s, end, len).missing || windowSum(s, end - lag, len).missing) return "unread";
    return "no_prior";
  }
  if (c.smallBase) return "small_base";
  return c.pct == null ? "no_prior" : null;
}

/** A window's figure in `measure`: the dollar sum, or dollars ÷ kilograms. */
export function measureOfWindow(s: CellSeries, end: number, len: number, measure: Measure): number | null {
  const w = windowSum(s, end, len);
  return measure === "usd" ? w.value : perKg(w);
}

export function formatMeasure(v: number | null | undefined, measure: Measure): string {
  return measure === "usd" ? formatUsd(v) : formatPerKg(v);
}

// ─── Chart points ───────────────────────────────────────────────────────────

export interface ChartPoint {
  key: string;
  label: string;
  end: number;
  len: number;
  /** Months of the period with a value; `complete` when all `len` are in. */
  months: number;
  complete: boolean;
  /** The bar, in the measure. Null = not drawn; the fields below say why. */
  value: number | null;
  usd: number | null;
  kg: number | null;
  perKg: number | null;
  /** Monthly view only: the 3-month average in the measure (the smoothing line). */
  avg: number | null;
  yoy: Delta;
  /** Against the previous period: MoM or QoQ. Null in the annual view. */
  pop: Delta | null;
  /** Monthly view only: YoY of the 3-month window. */
  yoy3mma: Delta | null;
  shift: CalendarShift | null;
  /** Shifted, in US dollars: the festival's two months combined, YoY — the figure the shift's note says to read (pairDelta). */
  pair: Delta | null;
  /** The R mark: monthly view, US dollars only — never in $ per kg, whose
   *  revision is not what the mark measures. */
  revised: Revision | null;
  /** Worst member coverage in the period, when a member was unread. */
  missing?: [number, number];
  /** A month in the period the fold withheld with a note (e.g. the two KCS
   *  datasets disagree) — which also withholds the quarter or year holding it. */
  note?: string;
  /** The series' lines did not exist yet for (part of) this period. */
  notDefined: boolean;
}

/** How many monthly bars the tab draws: three years reads month by month;
 *  the quarterly and annual views carry the long run. */
export const MONTHLY_BARS = 36;

/**
 * The series at a view, in a measure, ready to draw. A point that is not read
 * in full carries a null value — a plain gap, never a short bar. A series
 * whose lines start inside the axis (Sheet masks from Oct 2019) starts at its
 * first month: the periods before it are not points at all. `last` keeps only
 * the newest points (the monthly view draws MONTHLY_BARS).
 */
export function chartPoints(s: CellSeries, periods: Period[], view: View, measure: Measure, last?: number): ChartPoint[] {
  const vps = viewPoints(s, periods, view);
  const all = vps.map((vp): ChartPoint => {
    const start = vp.end - vp.len + 1;
    const notDefined = !!s.undefinedBefore && (start < 0 || periods[Math.max(0, start)] < s.undefinedBefore);
    const value = vp.complete ? (measure === "usd" ? vp.value : vp.perKg) : null;
    const monthly = view === "monthly";
    // The smoothing line: the 3-month AVERAGE in dollars, or the 3-month
    // unit value (dollars ÷ kilograms over the window — not a mean of three
    // ratios, which would weight a light month like a heavy one).
    const w3 = monthly ? measureOfWindow(s, vp.end, 3, measure) : null;
    const avg = w3 == null ? null : measure === "usd" ? w3 / 3 : w3;
    return {
      key: vp.key,
      label: vp.label,
      end: vp.end,
      len: vp.len,
      months: vp.months,
      complete: vp.complete,
      value,
      usd: vp.value,
      kg: vp.kg,
      perKg: vp.perKg,
      avg,
      yoy: vp.complete ? deltaOf(s, periods, vp.end, vp.len, 12, measure) : { pct: null, why: "incomplete" },
      pop: view === "annual" ? null : vp.complete ? deltaOf(s, periods, vp.end, vp.len, vp.len, measure) : { pct: null, why: "incomplete" },
      yoy3mma: monthly && vp.complete ? deltaOf(s, periods, vp.end, 3, 12, measure) : null,
      shift: vp.shift,
      pair: vp.shift && measure === "usd" ? pairDelta(s, periods, vp.shift) : null,
      revised: measure === "usd" ? vp.revised : null,
      missing: vp.missing,
      note: firstNote(s, start, vp.end),
      notDefined,
    };
  });
  const pts = all.filter((p) => !p.notDefined);
  return last != null && pts.length > last ? pts.slice(-last) : pts;
}

function firstNote(s: CellSeries, from: number, to: number): string | undefined {
  for (let i = Math.max(0, from); i <= to; i++) if (s.notes?.[i]) return s.notes[i];
  return undefined;
}

// ─── The R mark ─────────────────────────────────────────────────────────────

/**
 * The revision readout, one templated sentence with the actor named:
 * "Korea Customs revised this −1.2% since its mid-Sep 2026 release: first
 * $1,311.4mn (−$15.7mn) · YoY at that release +52.0%".
 *  · Fixed millions (formatMnFixed), so the first figure, the change and the
 *    percentage agree with each other.
 *  · "At that release", never "first released": for a month before Aug 2026
 *    the release named is the one the initial load read (EARLIEST_RELEASE_HELD),
 *    not the month's first, and the board never saw its first YoY.
 *  · The percentage takes more decimals where one would print a zero, or
 *    would print a change just over the bar as "1.0%" beside a legend that
 *    says "more than 1%".
 *  · A YoY that crossed the flat band by less than its one-decimal print
 *    (+1.04%, up, now +0.97%, flat) is printed both ways, with the decimals
 *    that tell them apart, so the clause never repeats the YoY beside it.
 *  · A change under $0.005mn (only a turn in the YoY marks one) is "a change
 *    under $0.01mn".
 * The YoY clause appears only where the month had a YoY to print.
 */
export function revisionText(r: Revision): string {
  const pct = r.pct == null ? "" : `${revisionPct(r.pct)} `;
  const change = Math.abs(r.delta) < 5_000 ? "a change under $0.01mn" : formatMnFixed(r.delta, true);
  return `Korea Customs revised this ${pct}since its ${releaseLabel(r.release)} release: first ${formatMnFixed(r.first)} (${change})${yoyClause(r)}`;
}

/**
 * "−1.2%" · "+1.04%" (just over the bar) · "−0.04%" · "by less than 0.01%".
 * A change over the bar (trade.ts `overRevisionBar`, read to
 * REVISION_PCT_DIGITS decimals) takes the decimals that show it over — never
 * more than REVISION_PCT_DIGITS, at which it is over by definition; one at or
 * under it (marked only for a turn in the YoY) prints as it rounds.
 */
function revisionPct(p: number): string {
  const a = Math.abs(p);
  if (a < 0.00005) return "by less than 0.01%";
  let digits = a < 0.0005 ? 2 : 1;
  if (overRevisionBar(p)) while (digits < REVISION_PCT_DIGITS && Number((a * 100).toFixed(digits)) <= REVISION_FLAG * 100) digits += 1;
  return formatPct(p, digits);
}

/** " · YoY at that release +52.0%", or both YoYs where one decimal cannot tell them apart. */
function yoyClause(r: Revision): string {
  if (r.firstYoY == null) return "";
  if (r.latestYoY == null || formatPct(r.firstYoY) !== formatPct(r.latestYoY)) return ` · YoY at that release ${formatPct(r.firstYoY)}`;
  let digits = 2;
  while (digits < 4 && formatPct(r.firstYoY, digits) === formatPct(r.latestYoY, digits)) digits += 1;
  return ` · YoY at that release ${formatPct(r.firstYoY, digits)}, now ${formatPct(r.latestYoY, digits)}`;
}

// ─── Headline ───────────────────────────────────────────────────────────────

export interface WindowFigure {
  value: number | null;
  prior: number | null;
  delta: Delta;
}

export interface Headline {
  period: Period;
  index: number;
  /** The newest month, in the measure. */
  value: number | null;
  usd: number | null;
  kg: number | null;
  perKg: number | null;
  mom: Delta;
  /** The same calendar month's MoM range over up to five prior years (USD only). */
  momBand: MomBandRead | null;
  yoy: WindowFigure;
  yoy3mma: Delta;
  /** The three months behind `yoy3mma` split a festival's pair (Sep, Jan). */
  shift3: CalendarShift | null;
  qtd: WindowFigure & { quarter: string; months: number; of: 3; shift: CalendarShift | null };
  ytd: WindowFigure & { months: number; shift: CalendarShift | null };
  t12m: WindowFigure;
  shift: CalendarShift | null;
  /** When shifted: the festival's two months combined, YoY (null until both are out). */
  pair: Delta | null;
}

/**
 * The festival's two months combined, this year against last — the change a
 * calendar shift cannot move — as a Delta: the % once both months are out,
 * otherwise why not. USD, because the shift is a count of working days that
 * moves dollars; the headline, the lede and the grid all read it from here.
 */
export function pairDelta(s: CellSeries, periods: Period[], shift: CalendarShift): Delta {
  const c = pairYoY(s, periods, shift);
  if (c && c.pct != null) return { pct: c.pct, why: null };
  return { pct: null, why: c?.broken ? "break" : c?.smallBase ? "small_base" : "incomplete" };
}

function figure(s: CellSeries, periods: Period[], end: number, len: number, measure: Measure): WindowFigure {
  return {
    value: measureOfWindow(s, end, len, measure),
    prior: measureOfWindow(s, end - 12, len, measure),
    delta: deltaOf(s, periods, end, len, 12, measure),
  };
}

/**
 * The tiles: the newest month the series shows (the axis ends at the board
 * month, so for World it is that month), its MoM against
 * its own seasonal range, YoY, 3-month YoY, quarter-to-date "n of 3", YTD and
 * the trailing twelve months.
 */
export function headline(s: CellSeries, periods: Period[], measure: Measure): Headline | null {
  const i = lastShown(s);
  if (i < 0) return null;
  const qtd = qtdAt(s, periods, i);
  const ytdMonths = periodMonth(periods[i]);
  const shift = calendarShift(periods[i], 1);
  const pair: Delta | null = shift ? pairDelta(s, periods, shift) : null;
  return {
    period: periods[i],
    index: i,
    value: measureOfWindow(s, i, 1, measure),
    usd: s.value[i],
    kg: s.kg[i],
    perKg: perKg({ value: s.value[i], kg: s.kg[i] }),
    mom: deltaOf(s, periods, i, 1, 1, measure),
    momBand: measure === "usd" ? momBand(s, periods, i) : null,
    yoy: figure(s, periods, i, 1, measure),
    yoy3mma: deltaOf(s, periods, i, 3, 12, measure),
    shift3: calendarShift(periods[i], 3),
    qtd: { ...figure(s, periods, i, qtd.months, measure), quarter: qtd.quarter, months: qtd.months, of: 3, shift: qtd.shift },
    ytd: { ...figure(s, periods, i, ytdMonths, measure), months: ytdMonths, shift: calendarShift(periods[i], ytdMonths) },
    t12m: figure(s, periods, i, 12, measure),
    shift,
    pair: measure === "usd" ? pair : null,
  };
}

// ─── Entry letters ──────────────────────────────────────────────────────────

/** A lettered entry as a figure reads it: its letter and its month. */
type Lettered = { letter: string; period: Period };

/**
 * The letters on the headline's figures (tradeNotes.windowLetters): each
 * carries the entries in its window and, for a change, in its earlier window.
 * `entries` are those on the series (tradeNotes.entriesOn). Every figure
 * carries its own, a change beside its value too: a YoY moved by the entry
 * never reads as clean beside a lettered 3-month YoY.
 */
export interface HeadlineMarks {
  /** The month's value (and its tonnes). */
  value: string[];
  mom: string[];
  yoy: string[];
  /** The YoY tile's "against $X in <month a year earlier>": that month's value. */
  yoyPrior: string[];
  yoy3: string[];
  qtd: string[];
  /** The quarter to date tile's "$X vs $Y in <the same months a year earlier>": each value by its own months. */
  qtdValue: string[];
  qtdPrior: string[];
  /** The year to date's and the trailing 12 months' values, and their YoYs. */
  ytdValue: string[];
  ytd: string[];
  t12mValue: string[];
  t12m: string[];
  /** The MoM band's ends, each by the month it is the MoM of and the month before. */
  bandMin: string[];
  bandMax: string[];
}

export function headlineMarks(h: Headline, entries: readonly Lettered[]): HeadlineMarks {
  const w = (len: number, lag = 0) => windowLetters(entries, h.period, len, lag);
  const end = (at: Period | undefined) => (at ? windowLetters(entries, at, 1, 1) : []);
  return {
    bandMin: end(h.momBand?.minAt),
    bandMax: end(h.momBand?.maxAt),
    value: w(1),
    mom: w(1, 1),
    yoy: w(1, 12),
    yoyPrior: windowLetters(entries, addMonths(h.period, -12), 1),
    yoy3: w(3, 12),
    qtd: w(h.qtd.months, 12),
    qtdValue: w(h.qtd.months),
    qtdPrior: windowLetters(entries, addMonths(h.period, -12), h.qtd.months),
    ytdValue: w(h.ytd.months),
    ytd: w(h.ytd.months, 12),
    t12mValue: w(12),
    t12m: w(12, 12),
  };
}

/**
 * The letters on a chart point's figures, in its readout: the value by its
 * own window; its period-on-period change, its YoY and its 3-month YoY by
 * their windows and earlier windows — so the year after an entry's carries it
 * on its YoY alone, whose base holds it.
 */
export interface PointMarks {
  value: string[];
  pop: string[];
  yoy: string[];
  yoy3: string[];
}

export function pointMarks(p: Pick<ChartPoint, "end" | "len">, periods: Period[], entries: readonly Lettered[]): PointMarks {
  const end = periods[p.end];
  return {
    value: windowLetters(entries, end, p.len),
    pop: windowLetters(entries, end, p.len, p.len),
    yoy: windowLetters(entries, end, p.len, 12),
    yoy3: windowLetters(entries, end, 3, 12),
  };
}

// ─── Grid ───────────────────────────────────────────────────────────────────

export interface GridViewCell {
  destination: SeriesKey;
  bucket: BucketOrTotal;
  /** In the measure. */
  value: number | null;
  delta: Delta;
  movement: Movement | null;
  bold: boolean;
  missing?: [number, number];
  note?: string;
  notDefined: boolean;
}

/**
 * Destination × bucket at one window, in a measure. The fold's grid decides
 * what is shown (completeness, notes, definition); this re-reads the value and
 * the change in the measure, and derives tint and weight from THAT change, so
 * a $/kg cell is never tinted by its dollar growth.
 */
export function gridView(cube: BasisCube, periods: Period[], w: GridWindow, measure: Measure): GridViewCell[] {
  return gridAt(cube, periods, w).map((c) => {
    const s = cube.series[c.destination][c.bucket]!;
    const value = c.value == null ? null : measureOfWindow(s, w.end, w.len, measure);
    const delta = c.notDefined ? NONE : deltaOf(s, periods, w.end, w.len, 12, measure);
    return {
      destination: c.destination,
      bucket: c.bucket,
      value,
      delta,
      movement: movementOf(delta.pct),
      bold: delta.pct != null && Math.abs(delta.pct) >= BOLD_YOY,
      missing: c.missing,
      note: c.note,
      notDefined: c.notDefined,
    };
  });
}

export interface WindowShift {
  shift: CalendarShift;
  /** World's two festival months combined, YoY, in USD; null in $/kg. */
  pair: Delta | null;
}

/**
 * The grid window's calendar flag — ONE per window, because every cell shares
 * the window and so the same working days.
 *
 * WHY THE GRID NEEDS ITS OWN. The flag used to reach only the headline tiles
 * and the chart lanes. The grid printed a raw YoY for the same month, and the
 * next two releases are exactly the case: Chuseok took two working days of
 * Sep 2026 against none of Sep 2025, and none of Oct 2026 against three of
 * Oct 2025. So on its first live months the grid would tint every row red
 * (Sep) and then green (Oct), bold the big moves, and say nothing about why.
 * Cells keep their raw YoY — no adjustment is invented — and the window says
 * it is shifted, with the World pair YoY the shift cannot move once both
 * months are out. A quarter holding one month of the pair (Q3, Q4 around a
 * Chuseok move) is flagged the same way; a year holds both and never is.
 */
export function gridShift(world: CellSeries, periods: Period[], w: GridWindow, measure: Measure): WindowShift | null {
  const shift = calendarShift(periods[w.end], w.len);
  if (!shift) return null;
  return { shift, pair: measure === "usd" ? pairDelta(world, periods, shift) : null };
}

// ─── Seasonal overlay ───────────────────────────────────────────────────────

export interface SeasonLine {
  year: number;
  values: (number | null)[];
  current: boolean;
}

/**
 * One Jan-Dec line per calendar year in the measure, newest last, up to
 * `years`. A month that is not shown is a gap in its line, never a zero.
 */
export function seasonLines(s: CellSeries, periods: Period[], measure: Measure, years = 6): SeasonLine[] {
  if (!periods.length) return [];
  const lastYear = periodYear(periods[periods.length - 1]);
  const at = new Map(periods.map((p, i) => [p, i]));
  const out: SeasonLine[] = [];
  for (let y = lastYear - years + 1; y <= lastYear; y++) {
    const values = Array.from({ length: 12 }, (_, m) => {
      const i = at.get(`${y}-${String(m + 1).padStart(2, "0")}`);
      return i == null ? null : measureOfWindow(s, i, 1, measure);
    });
    if (values.some((v) => v != null)) out.push({ year: y, values, current: y === lastYear });
  }
  return out;
}

// ─── Mix shift ──────────────────────────────────────────────────────────────

/**
 * The newest point where the order of two series flipped: the index at which
 * the new leader first led, and who leads. Null when either never has a value
 * or the order never changed inside the axis. Gaps are stepped over — a flip
 * across a gap is dated to the first month the new order was observed.
 */
export function crossover(a: (number | null)[], b: (number | null)[]): { index: number; aAhead: boolean } | null {
  let prev: boolean | null = null;
  let found: { index: number; aAhead: boolean } | null = null;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const x = a[i];
    const y = b[i];
    if (x == null || y == null || x === y) continue;
    const ahead = x > y;
    if (prev != null && ahead !== prev) found = { index: i, aAhead: ahead };
    prev = ahead;
  }
  return found;
}

/**
 * A share change below this many percentage points is flat — grey, not green
 * or red. It is the printed precision (one decimal): a change that prints as
 * "0.0pp" must not be coloured as though it moved. (The ±1% flat band of a
 * growth rate does not transfer: one point of share is a large move for a
 * destination holding 2% of World.)
 */
export const FLAT_PP = 0.05;

export function ppMovement(pp: number | null): Movement | null {
  if (pp == null) return null;
  if (pp >= FLAT_PP) return "up";
  if (pp <= -FLAT_PP) return "down";
  return "flat";
}

/** Newest index with a value in `xs`, or -1. */
export function lastIndex(xs: (number | null)[]): number {
  for (let i = xs.length - 1; i >= 0; i--) if (xs[i] != null) return i;
  return -1;
}

// ─── Lede ───────────────────────────────────────────────────────────────────

export interface LedeDestination {
  key: SeriesKey;
  label: string;
  pct: number;
}

export interface Lede {
  period: Period;
  world: Headline;
  /**
   * The destinations with the highest and lowest 3-month YoY that month —
   * named only when EVERY destination has one: a ranking over an incomplete
   * set is not a complete fact.
   */
  fastest: LedeDestination | null;
  weakest: LedeDestination | null;
  /** How many destinations the ranking covers (all of them, when named). */
  of: number;
}

/**
 * The one arithmetic sentence the tab leads with: the World total at its
 * newest month, its YoY and 3-month YoY, and which destination grew fastest
 * and slowest on the 3-month YoY (the steadier of the two headline measures,
 * and the one a single lumpy month cannot top) — when every destination has
 * one. USD only: the lede is about how much left Korea. No adjectives, no
 * ranking beyond the two ends.
 */
export function exportsLede(cube: BasisCube, periods: Period[], destinations: DestinationInfo[]): Lede | null {
  const world = cube.series.WORLD.total;
  if (!world) return null;
  const h = headline(world, periods, "usd");
  if (!h) return null;
  const i = h.index;
  const ranked: LedeDestination[] = [];
  let of = 0;
  for (const d of destinations) {
    if (d.key === "WORLD") continue;
    const s = cube.series[d.key]?.total;
    if (!s) continue;
    of += 1;
    const pct = deltaOf(s, periods, i, 3, 12, "usd").pct;
    if (pct != null) ranked.push({ key: d.key, label: d.label, pct });
  }
  ranked.sort((x, y) => y.pct - x.pct);
  const complete = ranked.length >= 2 && ranked.length === of;
  return {
    period: h.period,
    world: h,
    fastest: complete ? ranked[0] : null,
    weakest: complete ? ranked[ranked.length - 1] : null,
    of,
  };
}

// ─── Axes and labels ────────────────────────────────────────────────────────

/**
 * Round gridline values from 0 to at least `max`: steps of 1, 2, 2.5 or 5 ×
 * 10ⁿ, three to six intervals, choosing the step whose top tick overshoots
 * `max` least (so a $2.2bn peak gets a $2.5bn axis, not $3bn). The top tick is
 * the axis maximum, so no bar runs off the plot.
 */
export function niceTicks(max: number): number[] {
  if (!Number.isFinite(max) || max <= 0) return [0, 1];
  const mag = 10 ** Math.floor(Math.log10(max));
  let best: { step: number; n: number } | null = null;
  for (const m of [mag / 10, mag]) {
    for (const f of [1, 2, 2.5, 5]) {
      const step = f * m;
      const n = Math.ceil(max / step - 1e-9);
      if (n < 3 || n > 6) continue;
      if (!best || n * step < best.n * best.step || (n * step === best.n * best.step && n < best.n)) best = { step, n };
    }
  }
  const { step, n } = best ?? { step: mag, n: Math.ceil(max / mag) };
  return Array.from({ length: n + 1 }, (_, k) => Number((k * step).toPrecision(12)));
}

/** An axis tick: "$0" · "$500mn" · "$1.5bn" · "$25/kg" — no trailing zeros. */
export function formatTick(v: number, measure: Measure): string {
  const trim = (x: number) => String(Number(x.toFixed(2)));
  if (measure === "perKg") return `$${trim(v)}/kg`;
  if (v === 0) return "$0";
  if (Math.abs(v) >= 1e9) return `$${trim(v / 1e9)}bn`;
  if (Math.abs(v) >= 1e6) return `$${trim(v / 1e6)}mn`;
  return `$${trim(v / 1e3)}k`;
}

/**
 * Direct end labels that would overlap, spread apart by at least `gap` pixels
 * while keeping their order and staying inside [lo, hi]. Returns the label y
 * for each input y, in input order. The caller draws a leader line wherever a
 * label moved, so a nudged label still points at its own line.
 */
export function spreadLabels(ys: number[], gap: number, lo: number, hi: number): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  const placed = order.map((o) => Math.min(hi, Math.max(lo, o.y)));
  for (let k = 1; k < placed.length; k++) placed[k] = Math.max(placed[k], placed[k - 1] + gap);
  // Pushed past the bottom: shift the whole run back up, then re-space downward.
  const over = placed.length ? placed[placed.length - 1] - hi : 0;
  if (over > 0) {
    placed[placed.length - 1] = hi;
    for (let k = placed.length - 2; k >= 0; k--) placed[k] = Math.min(placed[k], placed[k + 1] - gap);
  }
  const out = Array<number>(ys.length);
  order.forEach((o, k) => (out[o.i] = placed[k]));
  return out;
}

/**
 * Axis labels centred under their points — a year that is one point (the
 * long run) — held inside [lo, hi]: from the plot's left edge, so the first
 * never runs under the y-axis labels, to the chart's right edge, so the newest
 * stays centred on its point, half its width into the right gutter. Kept from
 * the NEWEST back, each at least `gap` px clear of the next: the newest is
 * always labelled, and an older label that would crowd it is the one dropped.
 * `xs` oldest first, each with its point's x and its label's half width;
 * returns the kept ones, oldest first, with the centre each is drawn at.
 */
export function centredLabels<T extends { x: number; half: number }>(xs: T[], lo: number, hi: number, gap: number): (T & { at: number })[] {
  const out: (T & { at: number })[] = [];
  let left = Infinity;
  for (let k = xs.length - 1; k >= 0; k--) {
    const at = Math.min(hi - xs[k].half, Math.max(lo + xs[k].half, xs[k].x));
    if (at + xs[k].half + gap > left) continue;
    out.unshift({ ...xs[k], at });
    left = at - xs[k].half;
  }
  return out;
}

/** "Q3 2026" from "2026-Q3"; a month or year key is labelled as the fold names it. */
export function periodKeyLabel(key: string): string {
  const m = /^(\d{4})-Q([1-4])$/.exec(key);
  if (m) return `Q${m[2]} ${m[1]}`;
  if (/^\d{4}-\d{2}$/.test(key)) return monthLabel(key);
  return key;
}

/** The quarter a month belongs to, as the tiles print it: "Q3 2026". */
export function quarterLabel(p: Period): string {
  return periodKeyLabel(quarterKey(p));
}
