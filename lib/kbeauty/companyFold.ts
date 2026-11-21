import {
  MAPPING_NOTE,
  type CategoryBasis,
  type CompanyDriver,
  type Exchange,
  type LineMapping,
  type MonthSpan,
  type RevenueLine,
} from "./companyDrivers";
import { niceDate, type EquityIndexResult, type PeriodId } from "./equityIndex";
import type { FxAverage } from "./fx";
import {
  MIX_NOTE_PP,
  NOT_FULLY_READ_RULE,
  QUARTER_LIMIT,
  QUARTER_METHOD_FROM,
  QUARTER_METHOD_NOTE,
  REGISTER_RULE,
  SMALL_LINE_KRW_MN_PER_MONTH,
  SMALL_LINE_LABEL,
  WEAK_LINK_RULE,
} from "./companyRules";
import { SMALL_BASE_USD, boardMonth, destinationSeries, indexCells, residualEntries, restOfWorldSeries, type CellSeries, type Index } from "./trade";
import { BASES, type BucketKey } from "./tradeCodes";
import { addMonths, makePeriod, monthLabel, monthsSoFarLabel, periodRange, quarterKey, quarterShort, type Period } from "./tradePeriods";
import { REGIONS, WORLD, compositionChanges, membersAt, regionsOn, seriesLabel, type Region, type SeriesKey } from "./tradeRegions";
import type { TradeCell, TradeVintage } from "./tradeTypes";
import { markText, readLetters, type EntryMark } from "./tradeNotes";
import type { HistoryEvent } from "./companyHistory/types";

/**
 * The Companies fold: each company's growth against the growth of the export
 * markets its revenue comes from. Pure and client-safe — declared records
 * (companyDrivers.ts), banked customs cells, USD/KRW averages and daily closes
 * in; numbers and templated sentences out. No clock, no I/O.
 *
 * THE IDENTITY IT EXISTS TO SHOW (the driver framing agreed 2026-10-01):
 *
 *     company growth  =  market growth at its mix  +  outgrowth
 *
 * over the company's export-linked revenue lines, in USD, region by region.
 *  · company growth: a line's revenue this period against the same months a
 *    year earlier, converted at each period's average USD/KRW (KRW growth is
 *    carried alongside, so a reader can see how much is currency);
 *  · market growth: Korea Customs exports (FOB USD) over the SAME months to the
 *    export regions the line maps to, summed, in the company's own customs
 *    categories — weighted by the company's disclosed category split where it
 *    has one, else the categories summed;
 *  · market growth at mix: Σ over compared lines of the line's share of the
 *    compared PRIOR-period revenue × the line's market growth. Base-period
 *    weights, stated on screen: the mix the company started from, so that
 *    winning share in a fast market is outgrowth, not a reweighting. With
 *    those weights the identity is exact line by line — a line contributes
 *    w·g to company growth and w·m to the mix, and w·(g − m) to outgrowth —
 *    which the tests pin. The current-period-weight mix is computed too and
 *    surfaces only as a note, when it differs by more than MIX_NOTE_PP;
 *  · outgrowth: company USD growth − market growth, in percentage points.
 *
 * WHAT IS NEVER DONE. A line whose market was not fully read — any member of
 * any mapped region unread for any month of either window — has no market
 * growth, never an estimate; the mix then has none either, rather than one
 * recomputed over the lines that remain (that would be a different mix
 * wearing the same name). The face shows neither; the Reference states the
 * rule. A line whose window a declared acquisition, disposal or exit touches
 * (the 10-year register, `applyRegister`) is not compared at all — the same
 * like-for-like rule the 10-year view applies. No composite score, no
 * regression on a handful of quarters, no verdict: "outgrowth" is a
 * difference, and the sentences say "difference".
 *
 * THE QUARTER NOT YET FILED (`nowcast`) is the same market arithmetic on the
 * oldest quarter not yet on the company's card, for its months published
 * through the board month — weighed like the filed column beside it, by the
 * filed comparison's own BASE period (since QUARTER_METHOD_FROM; before, by
 * the latest disclosed mix, which put a weighting difference between two
 * cells on one row). At all three months, on the same lines and the same base
 * revenue, it equals the filed column's market term (a test identity); the
 * filing of that quarter brings its own base period (3Q25 for 3Q26), so the
 * filed figure can differ (QUARTER_LIMIT says so on screen). The MARKET side
 * of a past day's reading is rebuilt exactly from the append-only, vintaged
 * store, on the destinations then named (`nowcastAsOf`, tradeRegions
 * `regionsOn`); the lines and WEIGHTS come from the record and the
 * register, so every record that leaves the board is kept unchanged in
 * companyDriversArchive.ts (`recordOnBoard` returns the one a past day read)
 * and every register event added after QUARTER_METHOD_FROM carries the day it
 * was added (`declared`; `registerAsOf`). A day before QUARTER_METHOD_FROM is
 * rebuilt under this method, not the one then on the board. A market
 * reading, not a revenue estimate.
 */

// ─── Guards ─────────────────────────────────────────────────────────────────

// The small-base guard (SMALL_LINE_KRW_MN_PER_MONTH) and the current-weight
// note threshold (MIX_NOTE_PP) live in companyRules.ts, with their reasons,
// so the client can print them without importing this fold.
export { MIX_NOTE_PP, QUARTER_METHOD_FROM, SMALL_LINE_KRW_MN_PER_MONTH, SMALL_LINE_LABEL };

// ─── Formatting for the templated sentences ─────────────────────────────────

const signed = (x: number, digits = 1) => {
  const r = Number(x.toFixed(digits));
  return `${r > 0 ? "+" : r < 0 ? "−" : ""}${Math.abs(r).toFixed(digits)}`;
};
export const fmtPct = (x: number) => `${signed(x * 100)}%`;
export const fmtPp = (x: number) => `${signed(x)}pp`;
const verb = (x: number) => (Number((x * 100).toFixed(1)) > 0 ? "rose" : Number((x * 100).toFixed(1)) < 0 ? "fell" : "was unchanged");
const moved = (x: number) => (verb(x) === "was unchanged" ? "was unchanged" : `${verb(x)} ${fmtPct(x).replace(/^[+−]/, "")}`);

// ─── Market context ─────────────────────────────────────────────────────────

/** Banked cells indexed once, with series built on demand and kept. */
export interface MarketContext {
  idx: Index;
  periods: Period[];
  at: Map<Period, number>;
  /**
   * The board month (trade.ts `boardMonth`): the newest month with World and
   * every named partner read — the one "latest month" the Exports tab, the
   * Overview, the Companies quarter not yet filed and the 10-year running point share.
   */
  boardMonth: Period | null;
  /**
   * The destinations read: every region, or for a past day the regions then
   * on the board (tradeRegions `regionsOn`) — the ones the board month waits
   * for and Rest of world leaves out.
   */
  regions: Region[];
  cache: Map<string, CellSeries>;
}

/**
 * `cells` indexed, with the board month decided from them — or, for a reader
 * that reads only some partners (the 10-year route reads a company's mapped
 * partners), from `opts.boardFrom`: recent cells of World and every named
 * partner, read for that purpose alone. The board month is never decided on a
 * partial partner set: World and every named partner, every line. `opts.regions`
 * (default: all) are the destinations then named, for a past day's read.
 */
export function marketContext(cells: TradeCell[], opts: { boardFrom?: TradeCell[]; regions?: Region[] } = {}): MarketContext {
  const idx = indexCells(cells);
  let first: Period | null = null;
  let last: Period | null = null;
  for (const c of cells) {
    if (first == null || c.period < first) first = c.period;
    if (last == null || c.period > last) last = c.period;
  }
  const periods = first && last ? periodRange(first, last) : [];
  const regions = opts.regions ?? REGIONS;
  return { idx, periods, at: new Map(periods.map((p, i) => [p, i])), boardMonth: boardMonth(opts.boardFrom ? indexCells(opts.boardFrom) : idx, regions), regions, cache: new Map() };
}

const ALL_BUCKET_DEFS = BASES.all.buckets;

/** The HS lines of `buckets` on the all-cosmetics basis, sorted. */
export function codesFor(buckets: BucketKey[]): string[] {
  const set = new Set(buckets);
  return ALL_BUCKET_DEFS.filter((b) => set.has(b.key))
    .flatMap((b) => b.codes)
    .sort();
}

function seriesOf(ctx: MarketContext, key: SeriesKey, codes: string[]): CellSeries {
  const k = `${key}|${codes.join(",")}`;
  let s = ctx.cache.get(k);
  if (!s) {
    if (key === "ROW") s = restOfWorldSeries(ctx.idx, ctx.periods, codes, ctx.regions);
    else if (key === "WORLD") s = destinationSeries(ctx.idx, ctx.periods, codes, () => [WORLD]);
    else {
      const region = ctx.regions.find((r) => r.key === key);
      if (!region) throw new Error(`unknown export region: ${key}`);
      s = destinationSeries(ctx.idx, ctx.periods, codes, (p) => membersAt(region, p), compositionChanges(region));
    }
    ctx.cache.set(k, s);
  }
  return s;
}

/**
 * "Apr–Jun 2025, Apr–Jun 2026" — consecutive months collapsed into runs, so a
 * gap list names a half-year of unread months in one phrase, not six.
 */
export function monthRuns(months: Period[]): string {
  const xs = [...new Set(months)].sort();
  const runs: [Period, Period][] = [];
  for (const p of xs) {
    const last = runs[runs.length - 1];
    if (last && addMonths(last[1], 1) === p) last[1] = p;
    else runs.push([p, p]);
  }
  return runs
    .map(([a, b]) => {
      if (a === b) return monthLabel(a);
      const [ma, ya] = monthLabel(a).split(" ");
      return ya === monthLabel(b).split(" ")[1] ? `${ma}\u2013${monthLabel(b)}` : `${monthLabel(a)}\u2013${monthLabel(b)}`;
    })
    .join(", ");
}

/**
 * Sum of `codes` over `keys` for `months`, or — when any month of any key is
 * not shown — the holes, by key and by why ("11 of 27 read", "not banked").
 * Exported for the ten-year history fold (companyHistoryFold.ts), which sums
 * the same banked months the same way.
 */
export function readMonths(ctx: MarketContext, keys: SeriesKey[], codes: string[], months: Period[]): { value: number | null; holes: Map<SeriesKey, Map<string, Period[]>> } {
  let v = 0;
  const holes = new Map<SeriesKey, Map<string, Period[]>>();
  for (const key of keys) {
    const s = seriesOf(ctx, key, codes);
    for (const p of months) {
      const i = ctx.at.get(p);
      const x = i == null ? null : s.value[i];
      if (x != null) {
        v += x;
        continue;
      }
      const miss = i == null ? undefined : s.missing?.[i];
      const note = i == null ? undefined : s.notes?.[i];
      const why = miss
        ? `${miss[0]} of ${miss[1]} read`
        : (note ?? (s.undefinedBefore && p < s.undefinedBefore ? `lines not defined before ${monthLabel(s.undefinedBefore)}` : "not banked"));
      let byWhy = holes.get(key);
      if (!byWhy) holes.set(key, (byWhy = new Map()));
      byWhy.set(why, [...(byWhy.get(why) ?? []), p]);
    }
  }
  return { value: holes.size ? null : v, holes };
}

/** One line per destination: "EU-27: 11 of 27 read in Apr–Jun 2025, Apr–Jun 2026". */
function holeLines(...reads: { holes: Map<SeriesKey, Map<string, Period[]>> }[]): string[] {
  const merged = new Map<SeriesKey, Map<string, Period[]>>();
  for (const r of reads) {
    for (const [key, byWhy] of r.holes) {
      let m = merged.get(key);
      if (!m) merged.set(key, (m = new Map()));
      for (const [why, ps] of byWhy) m.set(why, [...(m.get(why) ?? []), ...ps]);
    }
  }
  return [...merged].map(([key, byWhy]) => `${seriesLabel(key)}: ${[...byWhy].map(([why, ps]) => `${why} in ${monthRuns(ps)}`).join("; ")}`);
}

function spansBreak(ctx: MarketContext, keys: SeriesKey[], codes: string[], from: Period, to: Period): boolean {
  return keys.some((key) => (seriesOf(ctx, key, codes).breaks ?? []).some((b) => from < b && b <= to));
}

// ─── Market growth ──────────────────────────────────────────────────────────

export type WithheldKind = "unavailable" | "unread" | "definition_break" | "small_base";

export interface Withheld {
  kind: WithheldKind;
  /** One sentence, neutral. */
  text: string;
  /** Each unread destination with its months, "EU-27: Apr 2026 (26 of 27 read)". */
  gaps?: string[];
}

export interface GroupRead {
  id: string;
  label: string;
  /** Share of the compared weights, when weighted. */
  weight: number | null;
  growth: number | null;
  /** USD over the window. */
  current: number | null;
  prior: number | null;
  withheld?: Withheld;
}

export interface MarketRead {
  /** Fractional (0.12 = +12%), or null when withheld. */
  growth: number | null;
  weighted: boolean;
  groups: GroupRead[];
  withheld?: Withheld;
}

const regionWords = (keys: SeriesKey[]) => keys.map(seriesLabel).join(" + ");

/**
 * THE MARKET WINDOW: export growth for one set of regions and buckets, `cur`
 * months against `prior` months — withheld, and named, on a definition
 * break, on any unread member-month, or under the small-base bar. The
 * Companies fold reads its halves and quarters through it, and the ten-year
 * history fold (companyHistoryFold.ts) its quarters, trailing years and
 * halves: one helper, so the two views can never disagree on what a market
 * window is.
 */
export function marketWindow(ctx: MarketContext, keys: SeriesKey[], buckets: BucketKey[], cur: Period[], prior: Period[]): Omit<GroupRead, "id" | "label" | "weight"> {
  const codes = codesFor(buckets);
  const p = readMonths(ctx, keys, codes, prior);
  const c = readMonths(ctx, keys, codes, cur);
  // A definition change first: a line that did not exist yet in the earlier
  // window is a different basket, not an unread one, and must not be
  // reported as a gap the next cron run could fill.
  if (spansBreak(ctx, keys, codes, prior[0], cur[cur.length - 1])) {
    return {
      growth: null,
      current: c.value,
      prior: p.value,
      withheld: { kind: "definition_break", text: `A customs code or region definition changes between the two windows for ${regionWords(keys)}.` },
    };
  }
  const gaps = holeLines(p, c);
  if (gaps.length) {
    return {
      growth: null,
      current: c.value,
      prior: p.value,
      withheld: { kind: "unread", text: `Not every destination in ${regionWords(keys)} was read for every month compared.`, gaps },
    };
  }
  if (p.value! / prior.length < SMALL_BASE_USD) {
    return {
      growth: null,
      current: c.value,
      prior: p.value,
      withheld: { kind: "small_base", text: `Exports to ${regionWords(keys)} in these categories averaged under $1mn a month in the earlier window.` },
    };
  }
  return { growth: c.value! / p.value! - 1, current: c.value, prior: p.value };
}

/**
 * A line's market growth in the company's categories. Groups with disclosed
 * weights are weighted (by `which` period's weights); otherwise the compared
 * groups' buckets are pooled and summed.
 */
export function marketGrowth(
  ctx: MarketContext,
  keys: SeriesKey[],
  cats: CategoryBasis,
  cur: Period[],
  prior: Period[],
  which: "prior" | "current",
): MarketRead {
  const groups = cats.groups.filter((g) => g.compared && g.buckets.length);
  const weighted = groups.length > 1 && groups.every((g) => g.weight);
  if (!weighted) {
    const buckets = [...new Set(groups.flatMap((g) => g.buckets))];
    const r = marketWindow(ctx, keys, buckets, cur, prior);
    return {
      growth: r.growth,
      weighted: false,
      groups: [{ id: groups.map((g) => g.id).join("+"), label: groups.map((g) => g.label).join(" + "), weight: null, ...r }],
      withheld: r.withheld,
    };
  }
  const total = groups.reduce((s, g) => s + g.weight![which], 0);
  const reads: GroupRead[] = groups.map((g) => ({ id: g.id, label: g.label, weight: g.weight![which] / total, ...marketWindow(ctx, keys, g.buckets, cur, prior) }));
  const bad = reads.filter((r) => r.withheld);
  if (bad.length) {
    const first = bad.find((r) => r.withheld!.kind === "unread")?.withheld ?? bad[0].withheld!;
    // Groups read different lines, so one destination can be "11 of 27 read"
    // for one group and "10 of 27" for another. Name each destination once,
    // at its coverage across ALL the compared categories — the worst of them.
    const codes = codesFor([...new Set(groups.flatMap((g) => g.buckets))]);
    const gaps = first.kind === "unread" ? holeLines(readMonths(ctx, keys, codes, prior), readMonths(ctx, keys, codes, cur)) : [];
    return {
      growth: null,
      weighted: true,
      groups: reads,
      withheld: { kind: first.kind, text: first.text, gaps: gaps.length ? gaps : [...new Set(bad.flatMap((r) => r.withheld!.gaps ?? []))] },
    };
  }
  return { growth: reads.reduce((s, r) => s + r.weight! * r.growth!, 0), weighted: true, groups: reads };
}

// ─── Company fold ───────────────────────────────────────────────────────────

export interface Money {
  current: number;
  prior: number;
  growth: number | null;
}

export interface UsdMoney {
  current: number | null;
  prior: number | null;
  growth: number | null;
}

export interface Contribution {
  /** Line increment over the compared prior base, USD, pp. Σ = company growth of the compared lines. */
  companyPp: number | null;
  /** Prior-share × market growth, pp. Σ = market growth at mix. */
  marketPp: number | null;
  outgrowthPp: number | null;
}

export interface LineFold {
  id: string;
  label: string;
  mapping: LineMapping;
  mappingNote: string;
  regions: { key: SeriesKey; label: string }[];
  outside?: string;
  derived?: string;
  note: string;
  exportLinked: boolean;
  /** In the market comparison. */
  compared: boolean;
  /** Export-linked but not compared: why. */
  notCompared?: string;
  krw: Money;
  usd: UsdMoney;
  /** Of the company's total revenue. */
  share: { prior: number; current: number };
  smallBase: boolean;
  market: MarketRead | null;
  outgrowthPp: number | null;
  contribution: Contribution | null;
}

export interface MixFold {
  /** Always base-period weights; the current-weight variant is a note. */
  weights: "prior";
  weightsLabel: string;
  comparedLines: number;
  marketGrowth: number | null;
  /** The compared lines together. */
  company: { krw: Money; usd: UsdMoney };
  outgrowthPp: number | null;
  /** Compared lines' share of total revenue. */
  coverage: { prior: number; current: number };
  /** Share of the compared prior revenue on composite mappings. */
  compositeShare: number;
  /** Compared categories' share of the declared category weights (when weighted). */
  categoryCoverage: { prior: number; current: number } | null;
  withheld: { lineId: string; label: string; reason: string }[];
  currentWeights: { marketGrowth: number | null; differencePp: number | null; note: string | null };
}

export type CompanyState = "complete" | "partial";

export interface CompanyFold {
  companyId: string;
  name: string;
  ticker: string;
  exchange: Exchange;
  current: MonthSpan;
  prior: MonthSpan;
  disclosure: "regional" | "not_disclosed";
  state: CompanyState;
  gaps: string[];
  fx: { current: FxAverage | null; prior: FxAverage | null };
  total: { krw: Money; usd: UsdMoney };
  lines: LineFold[];
  mix: MixFold | null;
  secondary: { label: string; note: string; markets: { lineId: string; market: MarketRead }[]; mix: MixFold | null } | null;
  /** Deterministic sentence and its limit, or null when the numbers are not all there. */
  readsAs: { text: string; limit: string } | null;
  /**
   * The lettered customs entries the filed comparison's market reads hold
   * (companyEntries.ts), null when none does. Optional: a payload cached
   * before the field existed letters nothing.
   */
  marks?: FiledMarks | null;
}

/**
 * The filed comparison's letters: the entries (tradeNotes.EntryMark) in its
 * current or base period's months, on a compared line's regions, under one of
 * the record's compared categories. A line's letters go on its market,
 * outgrowth and contribution; `value`, every compared line's, on the market
 * at its mix and the outgrowth; `secondary` on the context comparison, by its
 * own categories. Sorted, each once.
 */
export interface FiledMarks {
  value: string[];
  lines: Record<string, string[]>;
  secondary: string[];
}

/** The compared categories' buckets, each once. */
const comparedBuckets = (cats: CategoryBasis): BucketKey[] => [...new Set(cats.groups.filter((g) => g.compared && g.buckets.length).flatMap((g) => g.buckets))];

function filedMarksOf(driver: CompanyDriver, compared: RevenueLine[], months: Period[], entries: readonly EntryMark[] | null | undefined): FiledMarks | null {
  if (!entries?.length || !compared.length) return null;
  const lines = Object.fromEntries(compared.map((l) => [l.id, readLetters(entries, l.regions, comparedBuckets(driver.categories), months)]));
  const value = [...new Set(Object.values(lines).flat())].sort();
  const sec = driver.secondary;
  const secondary = sec ? [...new Set(compared.flatMap((l) => readLetters(entries, l.regions, comparedBuckets(sec.categories), months)))].sort() : [];
  return value.length || secondary.length ? { value, lines, secondary } : null;
}

export interface FoldInput {
  driver: CompanyDriver;
  /** Null when the export store could not be read or is not connected. */
  market: MarketContext | null;
  /** Why `market` is null. */
  marketUnavailable?: string;
  fx: { current: FxAverage | null; prior: FxAverage | null };
  /** The payload's lettered entries (trade.residualEntries on the market read), for the filed comparison's marks. */
  entries?: readonly EntryMark[] | null;
}

const growthOf = (cur: number, prior: number) => (prior > 0 ? cur / prior - 1 : null);
const rateOf = (fx: FxAverage | null) => (fx?.rate != null && fx.rate > 0 ? fx.rate : null);

function months(span: MonthSpan): Period[] {
  return periodRange(span.from, span.to);
}

export function isCompared(line: RevenueLine): boolean {
  return line.exportLinked && line.mapping !== "none" && line.regions.length > 0;
}

// ─── The register rule (one like-for-like rule with the 10-year view) ───────

/** The last ISO day of a month. */
function lastDayOf(p: Period): string {
  const [y, m] = p.split("-").map(Number);
  return `${p}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
}

/**
 * Does a declared event touch a comparison that runs from the first day of
 * `window.from` to the last day of `window.to`? The 10-year view's rule
 * (companyHistoryFold.ruleWithholds) on a month span: an event dated anywhere
 * in its range that falls after the window's first day and on or before its
 * last. An event on the very first day sits inside both perimeters, so it
 * does not touch. Only `withhold` events count; a `note` never does.
 */
export function registerTouches(e: Pick<HistoryEvent, "date" | "effect">, window: { from: Period; to: Period }): boolean {
  return e.effect === "withhold" && e.date.from <= lastDayOf(window.to) && e.date.to > `${window.from}-01`;
}

/** The register events that hold a compared line out of a comparison spanning `window`, oldest first. */
export function registerHoldsIn(line: RevenueLine, events: readonly HistoryEvent[] | null | undefined, window: { from: Period; to: Period }): HistoryEvent[] {
  if (!events?.length || !line.historySeries || !isCompared(line)) return [];
  return events.filter((e) => e.lines.includes(line.historySeries!) && registerTouches(e, window)).sort((a, b) => (a.date.from < b.date.from ? -1 : 1));
}

/** The register events that hold a line out of its company's comparison (prior.from to current.to), oldest first. */
export function registerHolds(driver: CompanyDriver, line: RevenueLine, events: readonly HistoryEvent[] | null | undefined): HistoryEvent[] {
  return registerHoldsIn(line, events, { from: driver.prior.from, to: driver.current.to });
}

/**
 * The company's record with the register applied: a compared line whose
 * window (prior.from to current.to) a declared `withhold` event on its
 * history series touches is not compared — mapping `none`, no regions — and
 * says why in `notComparedWhy`. Computed from the dates each time, so the rule
 * lifts by itself once the window no longer contains the event. The 10-year
 * chart already applies it; both views sit on one tab, so they never disagree.
 */
export function applyRegister(driver: CompanyDriver, events: readonly HistoryEvent[] | null | undefined): CompanyDriver {
  if (!events?.length) return driver;
  let changed = false;
  const lines = driver.lines.map((line): RevenueLine => {
    const hits = registerHolds(driver, line, events);
    if (!hits.length) return line;
    changed = true;
    const what = hits.map((e) => `${e.label} (${e.size ?? "size not disclosed"})`).join("; ");
    const rest = { ...line };
    delete rest.outside;
    return {
      ...rest,
      mapping: "none",
      regions: [],
      notComparedWhy: `Not compared for ${driver.current.label} against ${driver.prior.label}: ${what} — a declared perimeter change inside the window (the 10-year register), so the two periods are not like for like.`,
    };
  });
  return changed ? { ...driver, lines } : driver;
}

function money(cur: number, prior: number): Money {
  return { current: cur, prior, growth: growthOf(cur, prior) };
}

function usdOf(cur: number, prior: number, fx: FoldInput["fx"]): UsdMoney {
  const rc = rateOf(fx.current);
  const rp = rateOf(fx.prior);
  const c = rc ? cur / rc : null;
  const p = rp ? prior / rp : null;
  return { current: c, prior: p, growth: c != null && p != null && p > 0 ? c / p - 1 : null };
}

/**
 * The mix over `lines` (compared lines only), given each line's market read at
 * base and at current category weights.
 */
function foldMix(
  driver: CompanyDriver,
  lines: { line: RevenueLine; base: MarketRead; now: MarketRead }[],
  fx: FoldInput["fx"],
  cats: CategoryBasis,
): { mix: MixFold; contributions: Map<string, Contribution> } {
  const priorSum = lines.reduce((s, x) => s + x.line.prior, 0);
  const curSum = lines.reduce((s, x) => s + x.line.current, 0);
  const krw = money(curSum, priorSum);
  const usd = usdOf(curSum, priorSum, fx);
  const withheld = lines
    .filter((x) => x.base.withheld)
    .map((x) => ({ lineId: x.line.id, label: x.line.label, reason: x.base.withheld!.text }));
  const contributions = new Map<string, Contribution>();
  let market: number | null = withheld.length || priorSum <= 0 ? null : 0;
  for (const x of lines) {
    const w = priorSum > 0 ? x.line.prior / priorSum : 0;
    const lu = usdOf(x.line.current, x.line.prior, fx);
    const companyPp = lu.current != null && lu.prior != null && usd.prior != null && usd.prior > 0 ? ((lu.current - lu.prior) / usd.prior) * 100 : null;
    const marketPp = x.base.growth != null ? w * x.base.growth * 100 : null;
    contributions.set(x.line.id, { companyPp, marketPp, outgrowthPp: companyPp != null && marketPp != null ? companyPp - marketPp : null });
    if (market != null) market += w * x.base.growth!;
  }
  let nowMix: number | null = withheld.length || curSum <= 0 || lines.some((x) => x.now.growth == null) ? null : 0;
  if (nowMix != null) for (const x of lines) nowMix += (x.line.current / curSum) * x.now.growth!;
  const diffPp = market != null && nowMix != null ? (nowMix - market) * 100 : null;
  const groups = cats.groups;
  const weightedCats = groups.some((g) => g.weight);
  const catShare = (which: "prior" | "current") => {
    const all = groups.reduce((s, g) => s + (g.weight?.[which] ?? 0), 0);
    const cmp = groups.filter((g) => g.compared && g.buckets.length).reduce((s, g) => s + (g.weight?.[which] ?? 0), 0);
    return all > 0 ? cmp / all : 0;
  };
  const composite = lines.filter((x) => x.line.mapping === "composite").reduce((s, x) => s + x.line.prior, 0);
  return {
    contributions,
    mix: {
      weights: "prior",
      weightsLabel: `${driver.prior.label} revenue shares`,
      comparedLines: lines.length,
      marketGrowth: market,
      company: { krw, usd },
      outgrowthPp: market != null && usd.growth != null ? (usd.growth - market) * 100 : null,
      coverage: { prior: priorSum / driver.total.prior, current: curSum / driver.total.current },
      compositeShare: priorSum > 0 ? composite / priorSum : 0,
      categoryCoverage: weightedCats ? { prior: catShare("prior"), current: catShare("current") } : null,
      withheld,
      currentWeights: {
        marketGrowth: nowMix,
        differencePp: diffPp,
        note:
          diffPp != null && Math.abs(diffPp) > MIX_NOTE_PP
            ? `At ${driver.current.label} revenue shares the market growth would be ${fmtPct(nowMix!)} (${fmtPp(diffPp)} against the ${driver.prior.label} mix): the company's regional mix moved between the two periods.`
            : null,
      },
    },
  };
}

/** Region names that read with "the" in a sentence ("exports to the United States"). */
const WITH_THE = new Set<SeriesKey>(["US", "UK", "ME", "WORLD"]);
/** "China + Hong Kong + the United States" — region keys as they read inside a sentence. */
export const regionsInSentence = (keys: SeriesKey[]) => keys.map((k) => (k === "ROW" ? "the rest of the world" : WITH_THE.has(k) ? `the ${seriesLabel(k)}` : seriesLabel(k))).join(" + ");

/**
 * What an ODM's compared lines are set against, in words, BUILT FROM THE
 * LINES (as companiesView.odmNote and overviewText.odmClause are): the rule is
 * the Korea entity against total cosmetics exports to the World, with no
 * destination match — an ODM's own destinations are mostly undisclosed by
 * design — and a line that departs from it is named (Cosmecca's Englewood Lab
 * Korea, against exports to the United States). Every ODM's categories are
 * all cosmetics (companyDrivers tests pin it), hence "total cosmetics".
 */
export function odmComparator(driver: CompanyDriver): string {
  const cmp = driver.lines.filter(isCompared);
  const isWorld = (l: RevenueLine) => l.regions.length === 1 && l.regions[0] === WORLD;
  const off = cmp.filter((l) => !isWorld(l));
  const short = (label: string) => label.split(" (")[0].split(",")[0].trim();
  const offText = off.map((l) => `for ${short(l.label)}, to ${regionsInSentence(l.regions)}`).join("; ");
  if (!off.length) return "Korea's total cosmetics exports to the World";
  if (off.length === cmp.length) return `Korea's total cosmetics exports (${offText})`;
  return `Korea's total cosmetics exports to the World (and, ${offText})`;
}

function readsAs(driver: CompanyDriver, mix: MixFold | null, marks: FiledMarks | null): CompanyFold["readsAs"] {
  if (!mix || mix.marketGrowth == null || mix.company.usd.growth == null || mix.outgrowthPp == null) return null;
  const odm = driver.kind === "odm";
  // "Compared revenue", not "revenue in its export-linked regions": an
  // export-linked line with no comparator (Silicon2's Canada and Other
  // countries, d'Alba's Canada) is outside these numbers, so the label must
  // name the set the number is about. The limit says how much it covers.
  const who = odm ? `${driver.name}'s Korea-entity revenue` : `${driver.name}'s compared revenue (the lines with an export comparator)`;
  // ONE compared line has no mix to name, whatever its comparator (companiesView.oneLineMarket): the comparator
  // alone says what it is — "Korea's total cosmetics exports to the World", "Korea's exports to China in its categories".
  const cmp = driver.lines.filter(isCompared);
  const one = cmp.length === 1;
  const where = odm ? odmComparator(driver) : one ? `Korea's exports to ${regionsInSentence(cmp[0].regions)} in its categories` : "Korea's exports to those lines' regions in its categories";
  const text =
    `${who} ${moved(mix.company.usd.growth)} in USD (${driver.current.label} against ${driver.prior.label}); ` +
    `${where}${one ? "" : `, at its ${driver.prior.label} mix,`} ${moved(mix.marketGrowth)}${markText(marks?.value)} — a difference of ${fmtPp(mix.outgrowthPp)}${markText(marks?.value)}.`;
  const composite = mix.compositeShare > 0 ? ` ${Math.round(mix.compositeShare * 100)}% of it maps to several export regions summed in undisclosed proportions.` : "";
  // APR's devices sit inside every regional line but have no export
  // comparator: say how much of the business the categories cover.
  const cc = mix.categoryCoverage;
  const cats = cc && cc.prior < 0.95 ? ` The compared categories are ${Math.round(cc.prior * 100)}% of ${driver.prior.label} revenue by business; the rest has no export comparator.` : "";
  const limit =
    `Covers ${Math.round(mix.coverage.prior * 100)}% of ${driver.prior.label} revenue.${composite}${cats} ` +
    "Exports are Korea-reported shipments, not the company's sales: they include other companies' goods and miss output made abroad.";
  return { text, limit };
}

/** Why an export-linked line is not compared: its declared reason, or the generic one. */
export function notComparedReason(line: RevenueLine, disclosed: boolean): string {
  if (line.notComparedWhy) return line.notComparedWhy;
  return disclosed ? "Exported, but no export region represents it." : "No destination is disclosed for this revenue.";
}

/** One company's driver fold. */
export function foldCompany(input: FoldInput): CompanyFold {
  const { driver, market, fx } = input;
  const cur = months(driver.current);
  const prior = months(driver.prior);
  const nMonths = prior.length;
  const disclosed = driver.regionalSplit === "disclosed";
  const gaps: string[] = [];
  for (const [label, f] of [
    [driver.current.label, fx.current],
    [driver.prior.label, fx.prior],
  ] as const) {
    if (rateOf(f) == null) gaps.push(`USD/KRW average for ${label}: ${f?.withheld ?? "not read"}.`);
  }

  const reads = new Map<string, { base: MarketRead; now: MarketRead }>();
  if (disclosed) {
    for (const line of driver.lines.filter(isCompared)) {
      if (!market) {
        const w: Withheld = { kind: "unavailable", text: input.marketUnavailable ?? "Korea Customs exports are not available." };
        const r: MarketRead = { growth: null, weighted: false, groups: [], withheld: w };
        reads.set(line.id, { base: r, now: r });
        continue;
      }
      const base = marketGrowth(market, line.regions, driver.categories, cur, prior, "prior");
      const weighted = driver.categories.groups.some((g) => g.weight);
      const now = weighted ? marketGrowth(market, line.regions, driver.categories, cur, prior, "current") : base;
      reads.set(line.id, { base, now });
    }
  }
  if (disclosed && !market) gaps.push(`Korea Customs exports: ${input.marketUnavailable ?? "not available"}.`);

  const compared = driver.lines.filter((l) => disclosed && isCompared(l));
  const { mix, contributions } = disclosed
    ? foldMix(
        driver,
        compared.map((line) => ({ line, ...reads.get(line.id)! })),
        fx,
        driver.categories,
      )
    : { mix: null, contributions: new Map<string, Contribution>() };
  if (mix && market) for (const w of mix.withheld) gaps.push(`${w.label}: market growth withheld — ${w.reason}${(reads.get(w.lineId)!.base.withheld!.gaps ?? []).map((g) => ` ${g}.`).join("")}`);

  const lines: LineFold[] = driver.lines.map((line) => {
    const usd = usdOf(line.current, line.prior, fx);
    // A negative or zero base (an elimination, a reconciliation) has no
    // growth rate anyway; "small base" is for a real line that is tiny.
    const smallBase = line.prior > 0 && line.prior / nMonths < SMALL_LINE_KRW_MN_PER_MONTH;
    const isCmp = compared.includes(line);
    const m = reads.get(line.id)?.base ?? null;
    const krw = money(line.current, line.prior);
    if (smallBase) {
      krw.growth = null;
      usd.growth = null;
    }
    return {
      id: line.id,
      label: line.label,
      mapping: line.mapping,
      mappingNote: MAPPING_NOTE[line.mapping],
      regions: line.regions.map((k) => ({ key: k, label: seriesLabel(k) })),
      ...(line.outside ? { outside: line.outside } : {}),
      ...(line.derived ? { derived: line.derived } : {}),
      note: line.note,
      exportLinked: line.exportLinked,
      compared: isCmp,
      ...(line.exportLinked && !isCmp ? { notCompared: notComparedReason(line, disclosed) } : {}),
      krw,
      usd,
      share: { prior: line.prior / driver.total.prior, current: line.current / driver.total.current },
      smallBase,
      market: isCmp ? m : null,
      outgrowthPp: isCmp && usd.growth != null && m?.growth != null ? (usd.growth - m.growth) * 100 : null,
      contribution: isCmp ? contributions.get(line.id) ?? null : null,
    };
  });

  let secondary: CompanyFold["secondary"] = null;
  if (driver.secondary && disclosed) {
    const sec = driver.secondary;
    const markets = compared.map((line) => {
      const base: MarketRead = market
        ? marketGrowth(market, line.regions, sec.categories, cur, prior, "prior")
        : { growth: null, weighted: false, groups: [], withheld: { kind: "unavailable", text: input.marketUnavailable ?? "Korea Customs exports are not available." } };
      return { line, base, now: base };
    });
    secondary = {
      label: sec.label,
      note: sec.note,
      markets: markets.map((x) => ({ lineId: x.line.id, market: x.base })),
      mix: foldMix(driver, markets, fx, sec.categories).mix,
    };
  }

  const totalUsd = usdOf(driver.total.current, driver.total.prior, fx);
  const marks = market ? filedMarksOf(driver, compared, [...cur, ...prior], input.entries) : null;
  return {
    companyId: driver.companyId,
    name: driver.name,
    ticker: driver.ticker,
    exchange: driver.exchange,
    current: driver.current,
    prior: driver.prior,
    disclosure: disclosed ? "regional" : "not_disclosed",
    state: gaps.length ? "partial" : "complete",
    gaps,
    fx,
    total: { krw: money(driver.total.current, driver.total.prior), usd: totalUsd },
    lines,
    mix,
    secondary,
    readsAs: readsAs(driver, mix, marks),
    marks,
  };
}

// ─── The quarter not yet filed ──────────────────────────────────────────────

export interface QuarterLine {
  id: string;
  label: string;
  regions: { key: SeriesKey; label: string }[];
  /** The line's share of the quarter's compared lines' base-period revenue. */
  weight: number;
  market: MarketRead;
}

export interface NowcastFold {
  companyId: string;
  /** "2026-Q3": the oldest quarter not yet on the company's card. */
  quarter: string;
  /** "3Q26" — the board's one quarter notation. */
  label: string;
  months: number;
  of: 3;
  monthsIn: Period[];
  /** Always the filed comparison's base period, as the filed column beside it. */
  weights: "prior";
  /** "2Q25", "H1 2025": the period whose revenue shares weigh each line. */
  base: string;
  weightsLabel: string;
  marketGrowth: number | null;
  lines: QuarterLine[];
  /**
   * The quarter compares other lines than the filed comparison does: the
   * register is applied on each comparison's own window, so a declared event
   * inside one window and not the other moves a line (LG H&H's LG Pra.L,
   * June 2025, sits in H1 2025–H1 2026 but not in 3Q25–3Q26). The cell's
   * tooltip names the lines.
   */
  linesDiffer: boolean;
  /**
   *  · ok           every compared line's market was read for the months published;
   *  · partial      a line's market was not fully read — no reading;
   *  · no_lines     no line is compared for the quarter — no reading;
   *  · no_data      no month of the quarter is read in full yet;
   *  · not_disclosed no regional split.
   * Only `ok` carries a value; the face shows nothing for the others.
   */
  state: "ok" | "partial" | "no_lines" | "no_data" | "not_disclosed";
  gaps: string[];
  note: string;
}

/** "2026-Q3" → its three months. */
export function quarterMonths(q: string): Period[] {
  const m = /^(\d{4})-Q([1-4])$/.exec(q);
  if (!m) throw new Error(`not a quarter: ${q}`);
  const start = makePeriod(Number(m[1]), (Number(m[2]) - 1) * 3 + 1);
  return [start, addMonths(start, 1), addMonths(start, 2)];
}

/**
 * The first calendar quarter that starts after `to` — the oldest quarter a
 * record whose filed period ends at `to` does not cover. A record filed for
 * 2Q26 or H1 2026 (to 2026-06) gives 3Q26; once it moves to 3Q26, 4Q26.
 */
export function quarterAfter(to: Period): string {
  const q = quarterKey(addMonths(to, 1));
  return quarterMonths(q)[0] > to ? q : quarterKey(addMonths(quarterMonths(q)[2], 1));
}

/** The months a quarter's comparison spans, for the register: the same quarter a year earlier through the quarter. */
export function quarterWindow(q: string): { from: Period; to: Period } {
  const m = quarterMonths(q);
  return { from: addMonths(m[0], -12), to: m[2] };
}

/**
 * The lines a quarter is read on: the record's compared lines, less any a
 * declared event touches inside the QUARTER'S OWN window (the 10-year rule,
 * applied to the quarter against the same quarter a year earlier) — each
 * weighted by its share of those lines' revenue in the filed comparison's
 * BASE period (`line.prior`), exactly as the filed column's mix is weighted.
 * Pass the record as declared, before the filed comparison's register.
 */
export function quarterLines(driver: CompanyDriver, events: readonly HistoryEvent[] | null | undefined, quarter: string): { line: RevenueLine; weight: number }[] {
  const window = quarterWindow(quarter);
  const lines = driver.lines.filter((l) => isCompared(l) && !registerHoldsIn(l, events, window).length);
  const base = lines.reduce((s, l) => s + l.prior, 0);
  if (base <= 0) return [];
  return lines.map((line) => ({ line, weight: line.prior / base }));
}

export interface NowcastOptions {
  /** Pin the quarter ("2026-Q3"); default: the oldest quarter after the record's filed period. */
  quarter?: string;
  /** The company's 10-year register, applied on the quarter's own window. */
  events?: readonly HistoryEvent[] | null;
}

/**
 * THE QUARTER NOT YET FILED: Korea Customs exports to the compared lines'
 * regions, in the company's categories, for the months of the oldest quarter
 * not yet on its card that are published through the board month, against
 * the same months a year earlier — weighed by the filed comparison's own base
 * period, line by line and category by category, so the cell is the filed
 * column's market term on the next quarter's months: at all three months, on
 * the same lines and base revenue, the two are equal (the tests pin the
 * identity). The filing of that quarter is weighed by its own base period, so
 * its market figure can differ. A complete fact for the months published,
 * never a projection of the quarter, and never a revenue estimate.
 *
 * Null when `opts.quarter` is a quarter the filed comparison already covers:
 * one row never shows a quarter twice. Without a pin the quarter follows the
 * record, not the calendar: when APR's card moves to 3Q26 the cell moves to
 * 4Q26 (blank until a month of it is read), while a name still on H1 2026
 * keeps 3Q26 — so a filed quarter never drops off the board.
 *
 * `driver` is the record as declared (before the filed comparison's
 * register); `opts.events` is the company's register, applied on the
 * quarter's own window.
 */
export function nowcast(driver: CompanyDriver, ctx: MarketContext, opts: NowcastOptions = {}): NowcastFold | null {
  const q = opts.quarter ?? quarterAfter(driver.current.to);
  const qm = quarterMonths(q);
  if (qm[0] <= driver.current.to) return null;
  const label = quarterShort(q);
  const base = {
    companyId: driver.companyId,
    quarter: q,
    label,
    of: 3 as const,
    weights: "prior" as const,
    base: driver.prior.label,
    weightsLabel: `${driver.prior.label} revenue shares`,
    linesDiffer: false,
  };
  if (driver.regionalSplit === "not_disclosed") {
    return { ...base, months: 0, monthsIn: [], marketGrowth: null, lines: [], state: "not_disclosed", gaps: [], note: "No regional split is disclosed, so there is no mix to weigh exports by." };
  }
  const monthsIn = ctx.boardMonth ? qm.filter((p) => p <= ctx.boardMonth!) : [];
  if (!monthsIn.length) {
    // The board month needs World and every named partner, every line: a month with cells but a partner still
    // unread is "not read in full", never "not banked".
    return { ...base, months: 0, monthsIn: [], marketGrowth: null, lines: [], state: "no_data", gaps: [], note: `No month of ${label} is read in full yet.` };
  }
  const picked = quarterLines(driver, opts.events, q);
  const filed = new Set(applyRegister(driver, opts.events).lines.filter(isCompared).map((l) => l.id));
  const linesDiffer = picked.length !== filed.size || picked.some((x) => !filed.has(x.line.id));
  if (!picked.length) {
    return { ...base, linesDiffer, months: monthsIn.length, monthsIn, marketGrowth: null, lines: [], state: "no_lines", gaps: [], note: `No revenue line is compared for ${label}, so there is no mix to weigh exports by.` };
  }
  const prior = monthsIn.map((p) => addMonths(p, -12));
  const soFar = monthsSoFarLabel(monthsIn[monthsIn.length - 1], label);
  const lines: QuarterLine[] = picked.map(({ line, weight }) => ({
    id: line.id,
    label: line.label,
    regions: line.regions.map((k) => ({ key: k, label: seriesLabel(k) })),
    weight,
    market: marketGrowth(ctx, line.regions, driver.categories, monthsIn, prior, "prior"),
  }));
  const bad = lines.filter((l) => l.market.withheld);
  const gaps = bad.map((l) => `${l.label}: ${l.market.withheld!.text}${(l.market.withheld!.gaps ?? []).map((g) => ` ${g}.`).join("")}`);
  // ONE line has no weights to name (companiesView.oneLineMarket): "weighted by H1 2025 revenue shares" beside the
  // card's "World cosmetics exports" claimed a mix that does not exist. Against the World (an ODM's Korea entity),
  // the note names the comparator; any other single line, its regions.
  const one = picked.length === 1;
  const world = one && picked[0].line.regions.length === 1 && picked[0].line.regions[0] === WORLD;
  const comparator = world ? "Korea's total cosmetics exports to the World" : `exports to ${one ? regionsInSentence(picked[0].line.regions) : "the compared lines' regions"}`;
  return {
    ...base,
    linesDiffer,
    months: monthsIn.length,
    monthsIn,
    marketGrowth: bad.length ? null : lines.reduce((s, l) => s + l.weight * l.market.growth!, 0),
    lines,
    state: bad.length ? "partial" : "ok",
    gaps,
    note: one
      ? // One line: no weighting to state. On the filed comparison's own line it is that comparison's comparator.
        `${label}, ${soFar.range} (${soFar.of}): ${comparator} against ${soFar.priorRange}${linesDiffer ? "" : ", the filed comparison's own comparator"}. A market reading, not a revenue estimate.`
      : `${label}, ${soFar.range} (${soFar.of}): ${comparator} against ${soFar.priorRange}, ` +
        // On other lines than the filed comparison's (linesDiffer), only the base period is shared, not the weighting itself.
        `weighted by ${driver.prior.label} revenue shares, ${linesDiffer ? "the filed comparison's base period" : "as the filed comparison beside it is"}. A market reading, not a revenue estimate.`,
  };
}

/**
 * The quarter's reading under the rule in force BEFORE QUARTER_METHOD_FROM —
 * the board month's quarter, each compared line of the filed comparison
 * weighed by its LATEST disclosed revenue share (current-period weights,
 * category weights likewise) — for the Overview's one-time "What changed"
 * line, which states the change with the numbers a reader saw before
 * (APR +75.2% → +54.0% on the Jul–Aug 2026 read). Never on the Companies tab.
 * `registered` is the record with the filed comparison's register applied,
 * as the old cell read it. Null unless complete.
 */
export function quarterBeforeMethod(registered: CompanyDriver, ctx: MarketContext): { quarter: string; marketGrowth: number } | null {
  if (registered.regionalSplit !== "disclosed" || !ctx.boardMonth) return null;
  const quarter = quarterKey(ctx.boardMonth);
  const monthsIn = quarterMonths(quarter).filter((p) => p <= ctx.boardMonth!);
  const prior = monthsIn.map((p) => addMonths(p, -12));
  const compared = registered.lines.filter(isCompared);
  const curSum = compared.reduce((s, l) => s + l.current, 0);
  if (!compared.length || curSum <= 0) return null;
  let g = 0;
  for (const line of compared) {
    const m = marketGrowth(ctx, line.regions, registered.categories, monthsIn, prior, "current");
    if (m.growth == null) return null;
    g += (line.current / curSum) * m.growth;
  }
  return { quarter, marketGrowth: g };
}

/**
 * The months the track-record read needs for `date`: the pinned quarter alone;
 * or the six months up to `date` (the board month as of then lies inside
 * them) and every quarter in `quarters` (each record's quarter not yet filed)
 * — each with the same month a year earlier.
 */
export function trackRecordMonths(date: string, pinned?: string, quarters: readonly string[] = []): Period[] {
  const recent = [-5, -4, -3, -2, -1, 0].map((n) => addMonths(date.slice(0, 7), n));
  const months = pinned ? quarterMonths(pinned) : [...recent, ...quarters.flatMap(quarterMonths)];
  return [...new Set([...months, ...months.map((p) => addMonths(p, -12))])].sort();
}

/**
 * The cells as the store held them at the end of KST day `date`: for each
 * cell, its latest vintage first seen on or before `date`; `first` is its
 * earliest vintage and `vintages` how many it had by then. A cell first read
 * after `date` is absent — unread, exactly as the board saw it.
 */
export function cellsAsOf(vintages: TradeVintage[], date: string): TradeCell[] {
  const by = new Map<string, TradeVintage[]>();
  for (const v of vintages) {
    if (v.firstSeen > date) continue;
    const k = `${v.partner}|${v.hs10}|${v.period}`;
    const xs = by.get(k);
    if (xs) xs.push(v);
    else by.set(k, [v]);
  }
  const out: TradeCell[] = [];
  for (const xs of by.values()) {
    xs.sort((a, b) => (a.firstSeen < b.firstSeen ? -1 : a.firstSeen > b.firstSeen ? 1 : 0));
    const last = xs[xs.length - 1];
    out.push({ partner: last.partner, hs10: last.hs10, period: last.period, value: last.value, qty: last.qty, first: xs[0].value, vintages: xs.length });
  }
  return out;
}

/**
 * The register as it stood at the end of KST day `date`: an event added after
 * QUARTER_METHOD_FROM carries the day it was added (`declared`) and is left
 * out of any day before it; an event without one was on the register from the
 * start of the method.
 */
export function registerAsOf(events: readonly HistoryEvent[] | null | undefined, date: string): readonly HistoryEvent[] | null | undefined {
  return events?.filter((e) => !e.declared || e.declared <= date) ?? events;
}

/**
 * `record` compared on `regions` only: a line's destination that was not yet
 * on the board (a region named after the day read, tradeRegions `regionsOn`)
 * is dropped from it, its countries then being inside Rest of world — so a
 * line that sums Rest of world keeps its sum, and one that names the
 * destination is compared as it was that day. Unchanged when every region is
 * on the board.
 */
export function recordOnRegions(record: CompanyDriver, regions: Region[]): CompanyDriver {
  const on = new Set<SeriesKey>([WORLD, "ROW", ...regions.map((r) => r.key)]);
  if (record.lines.every((l) => l.regions.every((k) => on.has(k)))) return record;
  return { ...record, lines: record.lines.map((l) => (l.regions.every((k) => on.has(k)) ? l : { ...l, regions: l.regions.filter((k) => on.has(k)) })) };
}

/**
 * The quarter not yet filed as the board read it at the end of `date` (KST),
 * rebuilt: the market side exactly, from the banked vintages; the base lines
 * and weights from `record`, which must be the record that was on the board
 * that day — companyDriversArchive.recordOnBoard(companyId, date) — passed
 * as declared, with `opts.events` the company's register (only the events on
 * it that day apply: `registerAsOf`). Under the current method whatever the
 * date: a day before QUARTER_METHOD_FROM is not what the board then showed
 * (it weighed by the latest disclosed mix). Pin `opts.quarter` to read one
 * quarter whatever the record says. Null when that quarter is one the record
 * had already filed.
 */
export function nowcastAsOf(record: CompanyDriver, vintages: TradeVintage[], date: string, opts: NowcastOptions = {}): (NowcastFold & { asOf: string }) | null {
  const cells = cellsAsOf(vintages, date);
  const regions = regionsOn(date);
  const n = nowcast(recordOnRegions(record, regions), marketContext(cells, { regions }), { ...opts, events: registerAsOf(opts.events, date) });
  if (!n) return null;
  // "Nothing banked" only when no cell of the months read was banked by then; otherwise cells were banked but no
  // month had World and every named partner read, every line (the board month) — say exactly that.
  if (n.state === "no_data") {
    n.note = cells.length
      ? `No month of ${n.label} was read in full (World and every named partner, every line) by the end of ${date} (KST).`
      : `Nothing for ${n.label} had been banked by the end of ${date} (KST).`;
  }
  return { asOf: date, ...n };
}

// ─── Stock against its own index ────────────────────────────────────────────

export const EXCESS_PERIODS: PeriodId[] = ["1m", "3m", "ytd", "1y"];

export const EXCHANGE_BENCHMARK: Record<Exchange, { symbol: "^KS11" | "^KQ11"; label: string }> = {
  KOSPI: { symbol: "^KS11", label: "KOSPI" },
  KOSDAQ: { symbol: "^KQ11", label: "KOSDAQ" },
};

export interface StockExcess {
  ticker: string;
  exchange: Exchange;
  benchmark: { symbol: string; label: string };
  asOf: string | null;
  periods: {
    id: PeriodId;
    label: string;
    detail: string;
    from: string | null;
    to: string | null;
    /** Price change, fractional. */
    stock: number | null;
    index: number | null;
    /** stock − index, percentage points. */
    excessPp: number | null;
  }[];
  /** Situational flags from the price fold (an unadjusted corporate action, a stale price) — for the Reference, not the face. */
  cautions: string[];
  /** The latest close is carried (no bar for several sessions): every period's figures are left out. */
  stale?: boolean;
  /** The stock against its index over the 1Y window, both 100 at its start; null when not drawable. */
  spark: StockSpark | null;
  error?: string;
}

/**
 * The 1Y sparkline: the stock and its own exchange index, both rebased to 100
 * on the first session drawn, on the sessions of `CompaniesPayload.prices.spark`.
 * Drawn on the same carried closes the excess returns come from, so the gap
 * between the two lines at the right-hand end is the 1Y excess (to the
 * rounding of the drawn levels, one decimal).
 */
export interface StockSpark {
  /** First session drawn: the 1Y start, or later — see `startNote`. */
  from: string;
  /** Aligned to the window's dates; null before `from`. */
  stock: (number | null)[];
  /** Null when the index was not read: the stock is still drawn, alone. */
  index: (number | null)[] | null;
  /**
   * Why the line starts after the window does. A listing inside the year is
   * neutral (the rule working); a ±30% break is a caution, since the year
   * before it cannot be drawn on the same basis — rebasing across it would
   * show an unadjusted split as a crash.
   */
  startNote?: { text: string; caution: boolean };
}

/** The sessions of the 1Y excess period, start to latest close, or null when the fold does not define one. */
export function sparkWindow(result: EquityIndexResult | null): { from: number; to: number; dates: string[] } | null {
  const p = result?.periods.find((x) => x.id === "1y");
  if (!result?.dates || !p?.from || !p.to) return null;
  const from = result.dates.indexOf(p.from);
  const to = result.dates.indexOf(p.to);
  if (from < 0 || to <= from) return null;
  return { from, to, dates: result.dates.slice(from, to + 1) };
}

/** Fewer sessions than this and there is no line worth drawing. */
const SPARK_MIN_SESSIONS = 5;
const round1 = (x: number) => Math.round(x * 10) / 10;

export function stockSpark(result: EquityIndexResult | null, ticker: string, benchSymbol: string): StockSpark | null {
  const w = sparkWindow(result);
  const m = result?.members.find((x) => x.symbol === ticker);
  const closes = m?.series?.closes;
  if (!w || !result || !m || !closes) return null;
  let s = w.from;
  let startNote: StockSpark["startNote"];
  while (s <= w.to && closes[s] == null) s++;
  if (s > w.to) return null;
  if (s > w.from) startNote = { text: `Drawn from ${niceDate(result.dates[s])}, its first close inside the year.`, caution: false };
  const breaks = m.series!.breakDates.map((d) => result.dates.indexOf(d)).filter((i) => i > s && i <= w.to);
  if (breaks.length) {
    s = Math.max(...breaks);
    startNote = {
      text: `Drawn from ${niceDate(result.dates[s])}: the close moved beyond KRX's ±30% daily limit that day — an unadjusted corporate action — so the months before it are not on the same basis.`,
      caution: true,
    };
  }
  if (w.to - s + 1 < SPARK_MIN_SESSIONS) return null;
  const range = Array.from({ length: w.to - w.from + 1 }, (_, k) => w.from + k);
  const base = closes[s]!;
  const stock = range.map((i) => (i < s || closes[i] == null ? null : round1((closes[i]! / base) * 100)));
  const bl = result.benchmarks.find((b) => b.symbol === benchSymbol)?.levels ?? null;
  const bBase = bl?.[s];
  const index = bl && bBase != null && bBase > 0 ? range.map((i) => (i < s || bl[i] == null ? null : round1((bl[i]! / bBase) * 100))) : null;
  return { from: result.dates[s], stock, index, ...(startNote ? { startNote } : {}) };
}

/**
 * Each ticker against ITS OWN exchange's index: .KS against KOSPI, .KQ against
 * KOSDAQ — the board measures a stock against the market it trades in, not
 * a basket average. Returns come from the equity-index fold run on the same
 * reads, so the price basis is identical: split-adjusted closes, not dividend-
 * adjusted (both indices are price indices), the ±30% break rule, carried
 * gaps. Excess is a plain difference in percentage points.
 */
export function stockExcess(result: EquityIndexResult | null, driver: CompanyDriver, failure?: string): StockExcess {
  const benchmark = EXCHANGE_BENCHMARK[driver.exchange];
  const out: StockExcess = { ticker: driver.ticker, exchange: driver.exchange, benchmark, asOf: result?.asOf ?? null, periods: [], cautions: [], spark: stockSpark(result, driver.ticker, benchmark.symbol) };
  if (!result) return { ...out, error: failure ?? "the price fold did not run" };
  const defs = result.periods.filter((p) => EXCESS_PERIODS.includes(p.id));
  const member = result.members.find((m) => m.symbol === driver.ticker);
  const bench = result.benchmarks.find((b) => b.symbol === benchmark.symbol);
  const excluded = result.excluded.find((x) => x.symbol === driver.ticker);
  const error = excluded ? `Price history not usable: ${excluded.reason}` : !member ? "No price history was read." : bench?.error ? `${benchmark.label} not read: ${bench.error}` : undefined;
  // FACTS ONLY. A carried close (no bar for several sessions) makes every
  // period's change incomplete, and a period spanning a ±30% break compares
  // two price bases: those figures are left out, not flagged.
  const stale = (member?.flags ?? []).some((f) => f.kind === "stale");
  const breakDates = member?.series?.breakDates ?? [];
  out.periods = EXCESS_PERIODS.map((id) => {
    const d = defs.find((p) => p.id === id);
    const spans = d?.from != null && d?.to != null && breakDates.some((x) => d.from! < x && x <= d.to!);
    const s = stale || spans ? null : (member?.returns[id] ?? null);
    const b = bench && !bench.error ? bench.returns[id] : null;
    return {
      id,
      label: d?.label ?? id,
      detail: d?.detail ?? "",
      from: d?.from ?? null,
      to: d?.to ?? null,
      stock: s,
      index: b,
      excessPp: s != null && b != null ? (s - b) * 100 : null,
    };
  });
  if (stale) out.stale = true;
  out.cautions = (member?.flags ?? []).filter((f) => f.caution).map((f) => f.text);
  return error ? { ...out, error } : out;
}

// ─── The route's payload ────────────────────────────────────────────────────

/** Stated on screen beside the numbers. */
export const COMPANIES_METHOD: string[] = [
  "Compared revenue growth is the growth of the revenue lines with an export comparator — for an ODM, its Korea entity — not of total revenue, which is shown beside it. It is in USD: KRW revenue converted at the average USD/KRW daily close over the same months (Yahoo KRW=X); KRW growth is shown alongside.",
  "Market growth is the change in Korea Customs exports (FOB USD) over the same months a year apart, to the export regions each revenue line maps to, in the company's own customs categories — weighted by its disclosed category split where it has one, otherwise the categories summed.",
  `Market growth at mix weights each compared line by its share of the compared revenue in the PRIOR period (base-period weights). The current-period-weight figure is shown only as a note when it differs by more than ${MIX_NOTE_PP}pp.`,
  "Outgrowth = compared revenue USD growth − market growth, in percentage points; with base-period weights the lines' contributions add up exactly to the compared totals.",
  "A line that spans several export regions is compared to their sum, so the sum's own country mix stands in for the company's — flagged as composite.",
  NOT_FULLY_READ_RULE,
  REGISTER_RULE,
  WEAK_LINK_RULE,
  `A line under ${SMALL_LINE_LABEL} a month in the prior period shows its values but no growth rate; it still counts in the mix.`,
  QUARTER_METHOD_NOTE,
  QUARTER_LIMIT,
  "Excess return is the share price change minus its own exchange index's change (KOSPI for .KS, KOSDAQ for .KQ), in percentage points: split-adjusted closes, not dividend-adjusted, the same price basis as the Overview's K-beauty equal-weight line.",
];

export type CacheKind = "complete" | "exports" | "provider";

export interface CompanyEntry {
  companyId: string;
  record: CompanyDriver;
  fold: CompanyFold;
  /** The quarter not yet filed; null without a customs read, or when a pinned quarter is already filed. */
  nowcast: NowcastFold | null;
  /**
   * The same quarter under the rule before QUARTER_METHOD_FROM (`quarterBeforeMethod`), for the Overview's one-time
   * What changed line only. Null when it had no complete reading.
   */
  quarterBefore: { quarter: string; marketGrowth: number } | null;
  stock: StockExcess;
  state: CompanyState;
  /** Everything missing for this company, named. */
  gaps: string[];
}

export interface FeedGap {
  source: "exports" | "fx" | "prices";
  text: string;
}

export interface CompaniesPayload {
  generatedAt: string;
  state: CompanyState;
  /** Feed-level gaps; each company carries its own line-level ones. */
  gaps: FeedGap[];
  /** Which policy cached this answer (see `companiesCacheControl`). */
  cacheKind: CacheKind;
  method: string[];
  exports: {
    source: "banked" | "fixture" | "unavailable";
    /** Non-null only for the synthetic fixture — the UI must show it as a banner. */
    banner: string | null;
    state: string;
    message: string;
    latestBanked: Period | null;
  };
  fx: FxAverage[];
  prices: {
    asOf: string | null;
    failed: string[];
    error?: string;
    /** The sessions every company's `stock.spark` is aligned to: the 1Y window. Null when no price fold ran. */
    spark: { from: string; to: string; dates: string[] } | null;
  };
  companies: CompanyEntry[];
  /**
   * The declared entries inside Rest of world the stored month still carries
   * (trade.residualEntries, on the market context's own cells): a market
   * reading that holds one is lettered (companyEntries.ts). Empty without a
   * customs read, or when none does.
   */
  entries: EntryMark[];
}

export interface CompaniesParts {
  now: Date;
  drivers: CompanyDriver[];
  exports: {
    ctx: MarketContext | null;
    source: "banked" | "fixture" | "unavailable";
    banner: string | null;
    state: string;
    message: string;
    /** The feed itself is behind (not "current"). */
    behind: boolean;
    /** The store READ failed (a provider-class failure, cached briefly). */
    readFailed: boolean;
    /** Why `ctx` is null, for the per-company gap. */
    unavailable?: string;
  };
  /**
   * World and every named partner over a declared entry's year where the
   * market read (`exports.ctx`) starts after it (tradeNotes.entryReadSpan):
   * the entries are found on both together, so the quarter not yet filed
   * still carries its letter once the comparisons have moved past that year.
   */
  entryCells?: TradeCell[];
  /** By `${from}..${to}`. */
  fx: Map<string, FxAverage>;
  prices: { result: EquityIndexResult | null; error?: string; failed: string[] };
  /** Pin the quarter not yet filed ("2026-Q3"); default: each record's oldest quarter not yet filed. */
  quarter?: string;
  /**
   * The 10-year register's events by company (companyHistory/*.ts): applied to each record on the filed comparison's
   * window before it is folded (`applyRegister`), and on the quarter's own window for the quarter not yet filed.
   */
  registers?: Map<string, readonly HistoryEvent[]>;
}

export const spanKey = (s: { from: Period; to: Period }) => `${s.from}..${s.to}`;

/** `idx` with `cells` added, on copies: the market context's own index is left as it is. */
function withCells(idx: Index, cells: readonly TradeCell[]): Index {
  if (!cells.length) return idx;
  const out: Index = new Map(idx);
  for (const [partner, byPeriod] of indexCells([...cells])) {
    const merged = new Map(out.get(partner) ?? []);
    for (const [p, byCode] of byPeriod) merged.set(p, new Map([...(merged.get(p) ?? []), ...byCode]));
    out.set(partner, merged);
  }
  return out;
}

export function buildCompaniesPayload(parts: CompaniesParts): CompaniesPayload {
  const { drivers, exports: ex, fx, prices } = parts;
  const entries = ex.ctx ? residualEntries(withCells(ex.ctx.idx, parts.entryCells ?? [])) : [];
  const companies: CompanyEntry[] = drivers.map((declared) => {
    const events = parts.registers?.get(declared.companyId);
    const driver = applyRegister(declared, events);
    const fold = foldCompany({
      driver,
      market: ex.ctx,
      marketUnavailable: ex.unavailable,
      fx: { current: fx.get(spanKey(driver.current)) ?? null, prior: fx.get(spanKey(driver.prior)) ?? null },
      entries,
    });
    // The quarter reads the record as declared, with the register on its own window.
    const nc = ex.ctx ? nowcast(declared, ex.ctx, { quarter: parts.quarter, events }) : null;
    const before = ex.ctx ? quarterBeforeMethod(driver, ex.ctx) : null;
    const stock = stockExcess(prices.result, driver, prices.error);
    const gaps = [
      ...fold.gaps,
      ...(nc?.gaps ?? []).map((g) => `Quarter not yet filed — ${g}`),
      ...(stock.error ? [`Share price: ${stock.error}`] : []),
    ];
    return { companyId: driver.companyId, record: driver, fold, nowcast: nc, quarterBefore: before, stock, state: gaps.length ? "partial" : "complete", gaps };
  });

  const gaps: FeedGap[] = [];
  if (ex.behind || !ex.ctx) gaps.push({ source: "exports", text: ex.message });
  const fxSeen = new Set<string>();
  for (const d of drivers) {
    for (const s of [d.current, d.prior]) {
      const k = spanKey(s);
      if (fxSeen.has(k)) continue;
      fxSeen.add(k);
      const f = fx.get(k);
      if (f?.rate == null) gaps.push({ source: "fx", text: `USD/KRW average for ${s.label}: ${f?.withheld ?? "not read"}.` });
    }
  }
  if (prices.error) gaps.push({ source: "prices", text: `Share prices: ${prices.error}` });
  for (const f of prices.failed) gaps.push({ source: "prices", text: `Price read failed — ${f}` });

  const providerFailed = ex.readFailed || gaps.some((g) => g.source === "fx" || g.source === "prices");
  const anyPartial = companies.some((c) => c.state === "partial") || gaps.length > 0;
  const cacheKind: CacheKind = providerFailed ? "provider" : anyPartial ? "exports" : "complete";

  return {
    generatedAt: parts.now.toISOString(),
    state: anyPartial ? "partial" : "complete",
    gaps,
    cacheKind,
    method: COMPANIES_METHOD,
    exports: { source: ex.source, banner: ex.banner, state: ex.state, message: ex.message, latestBanked: ex.ctx?.boardMonth ?? null },
    fx: [...fxSeen].map((k) => fx.get(k)).filter((f): f is FxAverage => !!f),
    prices: {
      asOf: prices.result?.asOf ?? null,
      failed: prices.failed,
      ...(prices.error ? { error: prices.error } : {}),
      spark: (() => {
        const w = sparkWindow(prices.result);
        return w ? { from: w.dates[0], to: w.dates[w.dates.length - 1], dates: w.dates } : null;
      })(),
    },
    companies,
    entries,
  };
}
