import {
  BASES,
  BASIS_KEYS,
  CODE_SPLITS,
  COSMETICS_CODES,
  DEVICE_LINE,
  DEVICE_PANEL,
  LONG_RUN_FROM,
  basisCodes,
  lineExists,
  lineName,
  lineOf,
  type BasisKey,
  type BucketKey,
} from "./tradeCodes";
import {
  CUSTOMS_BANK_FROM,
  EARLIEST_RELEASE_HELD,
  SAMPLE_BANNER,
  SMALL_BASE_USD,
  compare,
  destinationSeries,
  indexCells,
  releaseLabel,
  residualEntries,
  restOfWorldSeries,
  tradeStatus,
  windowSum,
  type BucketOrTotal,
  type CellSeries,
  type DestinationInfo,
  type Index,
  type TradeStatus,
} from "./trade";
import { calendarShift, type CalendarShift } from "./tradeCalendar";
import { CYCLE_REREAD_MONTHS } from "./tradeCycle";
import { formatPct, formatPerKg, formatUsd } from "./tradeFormat";
import { addMonths, monthLabel, periodMonth, periodRange, periodYear, shortMonth, type Period } from "./tradePeriods";
import { REGIONS, REST_OF_WORLD, WORLD, WORLD_SERIES, compositionChanges, membersAt, namedPartnersAt, partnerName, regionByKey, type Region, type RegionKey, type SeriesKey } from "./tradeRegions";
import { TRADE_NOTES, markText, type EntryMark, type TradeNote } from "./tradeNotes";
import { crossover } from "./tradeView";
import type { TradeCell, TradeRunRow } from "./tradeTypes";

/**
 * The Exports tab's long run — "Since {year}": complete calendar years of Korea
 * Customs exports from LONG_RUN_FROM, by basis, category and destination.
 * Pure and client-safe.
 *
 * TWO LAYERS, as in trade.ts.
 *  1. `buildLongRunPayload` (the route runs it): banked cells → a LEAN cube —
 *     per basis, World by bucket and the basis total, and each destination's
 *     total only; the World device line; and the declared single-month entries
 *     (tradeNotes.ts) with their words computed from the cells. Dollars only:
 *     kilograms are dropped, because this view shows no unit value, which
 *     halves a payload of 296 months. `buildLongRunAll` is the same fold on
 *     the All cosmetics basis alone, for the record line's route.
 *  2. Everything else — years, shares, period growth, the lede — is computed
 *     here at read time from those monthly series, with trade.ts's own
 *     windowSum and compare, so a year is always the sum of its months and
 *     the guards are the monthly tab's.
 *
 * FACT ONLY. A year is drawn only when all twelve of its months are, the
 * series' lines all existed for the whole of it, and no definition change
 * falls inside it. A growth rate needs both of its years drawn, its start
 * year on the settled definition of every change inside the axis
 * (settledYearOf: 2022 for a series holding one side of the Oct 2019
 * sheet-mask split, which exporters took two years to move to — so Other
 * cosmetics has no rate before 2022, even for 2002–07) and a start year of
 * at least 12 × SMALL_BASE_USD; a share card starts on the settled
 * definition too. The view draws one unbroken run of
 * complete years (yearSpan), from the year every basis holds it
 * (longRunFirstYear) — the year the Exports switch names. Anything else is
 * simply not drawn — no hatch, no amber, no "withheld" label — and
 * `omissions` lists each such gap once, in words, for the view's Method.
 * Nothing is adjusted, interpolated or estimated; a single month that carries
 * a year is lettered and described from the cells, never smoothed.
 */

// ─── Payload ────────────────────────────────────────────────────────────────

export interface LongRunBasis {
  key: BasisKey;
  label: string;
  note: string;
  inferred: boolean;
  buckets: { key: BucketKey; label: string; tooltip: string }[];
  /** World by bucket, and the basis total ("total"). */
  world: Partial<Record<BucketOrTotal, CellSeries>>;
  /** Each named destination and Rest of world: the basis total only. */
  destinations: Partial<Record<Exclude<SeriesKey, "WORLD">, CellSeries>>;
}

export interface LongRunNote extends TradeNote {
  /** The entry in words, from the banked cells; null when the cell is not banked. */
  text: string | null;
}

export interface LongRunPayload {
  source: "banked" | "fixture";
  /** Non-null ONLY for the synthetic fixture — the UI must show it as a banner. */
  banner: string | null;
  status: TradeStatus;
  /** LONG_RUN_FROM: where the axis starts. */
  from: Period;
  /** LONG_RUN_FROM to the newest month read in full. */
  periods: Period[];
  bases: Record<BasisKey, LongRunBasis>;
  devices: { hs10: string; label: string; tooltip: string; excluded: string; notAProxy: string; world: CellSeries };
  destinations: DestinationInfo[];
  notes: LongRunNote[];
  /**
   * The declared entries inside Rest of world the stored month still carries
   * (trade.ts residualEntries) — lettered where the view shows a figure that
   * holds one: the year in progress, in the lede; once its year is complete,
   * as a and b are (entryNotes).
   */
  entries: EntryMark[];
  /** Method facts computed from the cells (never typed into the repo). */
  facts: {
    /** Sheet masks' share of 3307904000 + 3307909000 (World), in the months the split settled. */
    maskShare: { period: Period; share: number }[];
    /** First month with World exports under 3401300000, the 2002 skin-wash line — null unless the bank holds Jan 2002. */
    skinWashFirst: Period | null;
  };
  /** Set (false) only when the trade tables do not exist yet and no key is configured. */
  storeProvisioned?: false;
}

/**
 * What the history fill read — LONG_RUN_FROM to the month before
 * CUSTOMS_BANK_FROM, Jan 2002 to Aug 2016 — and the KST days it read them:
 * every such figure in the store was first stored on 6–9 Oct 2026 (its
 * first_seen), except Australia's, read with the rest of its history on
 * 15 Oct 2026, before it became a destination (its Region `firstRead`).
 * Korea Customs released nothing between its mid-Sep 2026 release and the
 * 15 Oct one, so what it served on those days was that release —
 * EARLIEST_RELEASE_HELD, the one the initial load of 1–5 Oct read: one
 * release is the earliest figure held for every month before Aug 2026. The
 * monthly cycle re-reads only the latest CYCLE_REREAD_MONTHS (tradeCycle.ts),
 * so those months stay as Korea Customs served them then — what the view's
 * Method and the Reference say, in HISTORY_READ_TEXT.
 */
export const HISTORY_READ = { from: LONG_RUN_FROM, to: addMonths(CUSTOMS_BANK_FROM, -1), on: "6–9 Oct 2026", release: EARLIEST_RELEASE_HELD } as const;

/** Destinations named after the history fill (tradeRegions `firstRead`): each had its whole history read on its own day. */
const LATE_READ = REGIONS.filter((r): r is Region & { firstRead: NonNullable<Region["firstRead"]> } => r.firstRead != null);

/**
 * The last month of a late-read destination that no monthly cycle re-reads:
 * the month before the re-read window of the release it was first read from
 * (that release's newest month and the CYCLE_REREAD_MONTHS − 1 before it).
 * Its later months are re-read at each release while in the window, so the
 * day of its first read stays true only up to this month — Aug 2025 for
 * Australia (read 15 Oct 2026 from the mid-Oct release, whose window is
 * Sep 2025 to Sep 2026).
 */
export const lastNeverReread = (release: Period): Period => addMonths(release, -1 - CYCLE_REREAD_MONTHS);

/** "A", "A and B", "A, B and C". */
const andList = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/**
 * "Jan 2002 to Aug 2016, other than Australia's: read 6–9 Oct 2026, as served
 * since Korea Customs' mid-Sep 2026 release; Australia's, Jan 2002 to Aug
 * 2025: read 15 Oct 2026, as served since Korea Customs' mid-Oct 2026
 * release" — the Method's and the Reference's one wording, in a sentence
 * about the months older than the CYCLE_REREAD_MONTHS re-read at each
 * release. A late-read destination's span ends at `lastNeverReread`: its
 * newer months were in its first release's window and are re-read, so from
 * the next release on they were last read on a later day than its first.
 */
export const HISTORY_READ_TEXT =
  `${monthLabel(HISTORY_READ.from)} to ${monthLabel(HISTORY_READ.to)}${LATE_READ.length ? `, other than ${andList(LATE_READ.map((r) => `${r.label}'s`))}` : ""}: read ${HISTORY_READ.on}, as served since Korea Customs' ${releaseLabel(HISTORY_READ.release)} release` +
  LATE_READ.map(
    (r) =>
      `; ${r.label}'s, ${monthLabel(HISTORY_READ.from)} to ${monthLabel(lastNeverReread(r.firstRead.release))}: read ${r.firstRead.on}, as served since Korea Customs' ${releaseLabel(r.firstRead.release)} release`,
  ).join("");

/** The months the sheet-mask migration is described at (the line's first month, the year's end, and late 2021). */
export const MASK_SHARE_MONTHS: Period[] = ["2019-10", "2019-12", "2021-10", "2021-11", "2021-12"];

/**
 * The newest month in which World AND every named partner is read for every
 * line that exists then — the long run's last month. A month whose partners
 * are still loading is not on the axis, so its year-to-date and its
 * destinations are always read in full.
 */
export function longRunEnd(idx: Index): Period | null {
  const months = [...(idx.get(WORLD)?.keys() ?? [])].sort().reverse();
  const codes = [...COSMETICS_CODES, DEVICE_LINE.hs10];
  for (const p of months) {
    if (p < LONG_RUN_FROM) return null;
    const live = codes.filter((c) => lineExists(c, p));
    const read = [WORLD, ...namedPartnersAt(p)].every((m) => {
      const cells = idx.get(m)?.get(p);
      return !!cells && live.every((c) => cells.has(c));
    });
    if (read) return p;
  }
  return null;
}

/** Dollars only: the long run shows no unit value, so kilograms (and the unit-value guard's input) are not sent. */
function lean(s: CellSeries): CellSeries {
  const { kg: _kg, unweighed: _unweighed, ...rest } = s;
  void _kg;
  void _unweighed;
  return { ...rest, kg: [] };
}

/** The destinations, in the order every Exports view lists them. */
export function destinationInfo(): DestinationInfo[] {
  return [
    { key: "WORLD", label: WORLD_SERIES.label, members: [] },
    ...REGIONS.map((r) => ({ key: r.key, label: r.label, note: r.note, members: r.members.map((m) => ({ iso2: m.iso2, name: m.name })) })),
    { key: "ROW", label: REST_OF_WORLD.label, note: REST_OF_WORLD.note, members: [] },
  ];
}

export { lineName };

/**
 * "Dec 2004: Shampoo (3305100000) to China $45.5mn at $1839.8/kg; the rest of
 * 2004 to China under that line: $0.52mn–$1.1mn a month." Every figure from
 * the cells; the second clause only when all eleven other months are banked.
 */
export function noteText(idx: Index, n: TradeNote): string | null {
  const byPeriod = idx.get(n.partner);
  const c = byPeriod?.get(n.period)?.get(n.hs10);
  if (!c) return null;
  const who = partnerName(n.partner);
  const head = `${monthLabel(n.period)}: ${lineName(n.hs10)} (${n.hs10}) to ${who} ${formatUsd(c.value)}${c.qty > 0 ? ` at ${formatPerKg(c.value / c.qty)}` : ""}`;
  const year = periodYear(n.period);
  const rest = periodRange(`${year}-01`, `${year}-12`)
    .filter((p) => p !== n.period)
    .map((p) => byPeriod?.get(p)?.get(n.hs10)?.value);
  if (rest.some((v) => v == null)) return `${head}.`;
  const lo = Math.min(...(rest as number[]));
  const hi = Math.max(...(rest as number[]));
  const range = formatUsd(lo) === formatUsd(hi) ? formatUsd(lo) : `${formatUsd(lo)}–${formatUsd(hi)}`;
  return `${head}; the rest of ${year} to ${who} under that line: ${range} a month.`;
}

export interface LongRunInput {
  cells: TradeCell[];
  runs: TradeRunRow[];
  now: Date;
  keyConfigured: boolean;
  source: "banked" | "fixture";
}

/** One basis of the lean cube: World by bucket and the basis total, each destination's total. */
function foldBasis(idx: Index, periods: Period[], b: BasisKey): LongRunBasis {
  const def = BASES[b];
  const all = basisCodes(b);
  const world: LongRunBasis["world"] = {};
  for (const k of def.buckets) world[k.key] = lean(destinationSeries(idx, periods, k.codes, () => [WORLD]));
  world.total = lean(destinationSeries(idx, periods, all, () => [WORLD]));
  const destinations: LongRunBasis["destinations"] = {};
  for (const r of REGIONS) destinations[r.key] = lean(destinationSeries(idx, periods, all, (p) => membersAt(r, p), compositionChanges(r)));
  destinations.ROW = lean(restOfWorldSeries(idx, periods, all));
  return {
    key: b,
    label: def.label,
    note: def.note,
    inferred: def.inferred,
    buckets: def.buckets.map((k) => ({ key: k.key, label: k.label, tooltip: k.tooltip })),
    world,
    destinations,
  };
}

/** The axis and the feed's state, as every fold of the long run reads them. */
function longRunAxis(input: LongRunInput): { idx: Index; periods: Period[]; status: TradeStatus } {
  const idx = indexCells(input.cells);
  const end = longRunEnd(idx);
  return {
    idx,
    periods: end ? periodRange(LONG_RUN_FROM, end) : [],
    status: tradeStatus({ latestBanked: end, runs: input.runs, now: input.now, keyConfigured: input.keyConfigured, source: input.source }),
  };
}

/**
 * Only what the record line reads (tradeRecords.ts recordsOf): the All
 * cosmetics basis, the axis, the lettered entries and the destinations — the
 * fold /api/kbeauty/trade-records runs, about a third of the whole payload's.
 */
export function buildLongRunAll(input: LongRunInput): { status: TradeStatus; periods: Period[]; bases: { all: LongRunBasis }; notes: TradeNote[]; destinations: DestinationInfo[] } {
  const { idx, periods, status } = longRunAxis(input);
  return { status, periods, bases: { all: foldBasis(idx, periods, "all") }, notes: [...TRADE_NOTES], destinations: destinationInfo() };
}

export function buildLongRunPayload(input: LongRunInput): LongRunPayload {
  const { idx, periods, status } = longRunAxis(input);
  const bases = {} as Record<BasisKey, LongRunBasis>;
  for (const b of BASIS_KEYS) bases[b] = foldBasis(idx, periods, b);
  const worldCells = idx.get(WORLD);
  const maskShare = MASK_SHARE_MONTHS.flatMap((p) => {
    const a = worldCells?.get(p)?.get("3307904000")?.value;
    const b = worldCells?.get(p)?.get("3307909000")?.value;
    return a != null && b != null && a + b > 0 ? [{ period: p, share: a / (a + b) }] : [];
  });
  // Only from a bank that holds the line's own first month: on a bank that
  // starts later, the first month with exports is the bank's start, not the
  // line's first export record.
  const skinWashFirst = worldCells?.get(LONG_RUN_FROM)?.has("3401300000")
    ? ([...worldCells.keys()].filter((p) => p >= LONG_RUN_FROM && (worldCells.get(p)!.get("3401300000")?.value ?? 0) > 0).sort()[0] ?? null)
    : null;
  return {
    source: input.source,
    banner: input.source === "fixture" ? SAMPLE_BANNER : null,
    status,
    from: LONG_RUN_FROM,
    periods,
    bases,
    devices: { hs10: DEVICE_LINE.hs10, ...DEVICE_PANEL, world: lean(destinationSeries(idx, periods, [DEVICE_LINE.hs10], () => [WORLD])) },
    destinations: destinationInfo(),
    notes: TRADE_NOTES.map((n) => ({ ...n, text: noteText(idx, n) })),
    entries: residualEntries(idx),
    facts: { maskShare, skinWashFirst },
  };
}

// ─── Years ──────────────────────────────────────────────────────────────────

/** Why a year is not drawn. */
export type YearWhy = "undefined" | "break" | "unread" | "not_banked";

export interface YearValue {
  year: number;
  value: number | null;
  why: YearWhy | null;
  /** The month of the definition change (why "break") or the line's start (why "undefined"). */
  at?: Period;
}

/** Calendar years wholly on the axis, oldest first. */
export function axisYears(periods: Period[]): number[] {
  if (!periods.length) return [];
  const first = periodMonth(periods[0]) === 1 ? periodYear(periods[0]) : periodYear(periods[0]) + 1;
  const lastP = periods[periods.length - 1];
  const last = periodMonth(lastP) === 12 ? periodYear(lastP) : periodYear(lastP) - 1;
  const out: number[] = [];
  for (let y = first; y <= last; y++) out.push(y);
  return out;
}

/**
 * One calendar year of a series: the sum of its twelve months, or null and
 * why — the line did not exist for all of it, its definition changed inside
 * it, a member was not read, or the year is not on the axis.
 */
export function yearValue(s: CellSeries, periods: Period[], year: number): YearValue {
  const jan = `${year}-01`;
  const dec = `${year}-12`;
  const z = periods.indexOf(dec);
  if (z < 11 || periods[z - 11] !== jan) return { year, value: null, why: "not_banked" };
  if (s.undefinedBefore && jan < s.undefinedBefore) return { year, value: null, why: "undefined", at: s.undefinedBefore };
  const brk = s.breaks?.find((b) => jan < b && b <= dec);
  if (brk) return { year, value: null, why: "break", at: brk };
  const w = windowSum(s, z, 12);
  if (w.value == null) return { year, value: null, why: w.missing || Object.keys(s.notes ?? {}).some((i) => +i >= z - 11 && +i <= z) ? "unread" : "not_banked" };
  return { year, value: w.value, why: null };
}

export function annualOf(s: CellSeries, periods: Period[]): YearValue[] {
  return axisYears(periods).map((y) => yearValue(s, periods, y));
}

/**
 * The unbroken run of drawn years that ends at the latest drawn one: its first
 * and last year. Not the first drawn year ever — a bank loaded in phases can
 * hold 2002–2012 and 2017 on with 2013–2016 still to come, and a span read
 * off the first drawn year would claim "2002–2025" over four years it does
 * not hold.
 */
export function yearSpan(s: CellSeries, periods: Period[]): { first: number; last: number } | null {
  const years = annualOf(s, periods);
  let z = years.length - 1;
  while (z >= 0 && years[z].value == null) z--;
  if (z < 0) return null;
  let a = z;
  while (a > 0 && years[a - 1].value != null) a--;
  return { first: years[a].year, last: years[z].year };
}

/**
 * The long run's first year: the first year of the unbroken run of complete
 * World years on EVERY basis — the latest of their starts, so a basis never
 * opens on a year it does not hold. The view starts here, and the Exports
 * switch says "Since {year}" from it (boardTabs.exportsViews): "Since 2017"
 * on a bank from Sep 2016, "Since 2002" once the history is loaded. Null when
 * a basis has no complete year.
 */
export function longRunFirstYear(p: Pick<LongRunPayload, "bases" | "periods">): number | null {
  let first: number | null = null;
  for (const k of BASIS_KEYS) {
    const total = p.bases[k]?.world.total;
    const span = total ? yearSpan(total, p.periods) : null;
    if (!span) return null;
    first = first == null ? span.first : Math.max(first, span.first);
  }
  return first;
}

/**
 * What the view draws for a basis: every series and the axis from the long
 * run's first year (longRunFirstYear), so no block draws a year before it and
 * the header's span is the switch's. Null when there is no complete year.
 */
export function longRunView(p: Pick<LongRunPayload, "bases" | "periods">, key: BasisKey): { basis: LongRunBasis; periods: Period[]; from: number } | null {
  const from = longRunFirstYear(p);
  if (from == null) return null;
  return { ...startAt(p.bases[key], p.periods, `${from}-01`), from };
}

/**
 * The years before the view's start, once, for the Method — "2002–2016 not
 * drawn — not complete among the months the board stores." — or, when
 * complete years sit before a gap, which years break the run. Null when the
 * view starts at LONG_RUN_FROM.
 */
export function beforeStartText(total: CellSeries, periods: Period[], from: number): string | null {
  const start = periodYear(LONG_RUN_FROM);
  if (from <= start) return null;
  const before: number[] = [];
  for (let y = start; y < from; y++) before.push(y);
  const gaps = before.filter((y) => yearValue(total, periods, y).value == null);
  const head = `${yearRunsText(before)} not drawn`;
  if (gaps.length === before.length) return `${head} — not complete among the months the board stores.`;
  const run = `the view draws one unbroken run of complete years, from ${from}`;
  if (!gaps.length) return `${head} — ${run}, the first year every basis holds in one.`;
  return `${head} — ${run}, and ${yearRunsText(gaps)} ${gaps.length === 1 ? "is" : "are"} not complete among the months the board stores.`;
}

export interface Ytd {
  year: number;
  /** Months of the year on the axis: 8 for Jan–Aug. */
  months: number;
  /** "Jan–Aug 2026" (or "Jan 2026"). */
  label: string;
  value: number;
  /** The same months a year earlier — never the full prior year. */
  prior: number | null;
  pct: number | null;
  shift: CalendarShift | null;
}

/** The year in progress at the axis end against the same months a year earlier; null when the axis ends in December. */
export function ytdOf(s: CellSeries, periods: Period[]): Ytd | null {
  const end = periods.length - 1;
  if (end < 0) return null;
  const p = periods[end];
  const months = periodMonth(p);
  if (months === 12) return null;
  const cur = windowSum(s, end, months);
  if (cur.value == null) return null;
  const c = compare(s, periods, end, months, 12);
  const year = periodYear(p);
  return {
    year,
    months,
    label: months === 1 ? `Jan ${year}` : `Jan–${shortMonth(p)} ${year}`,
    value: cur.value,
    prior: c.prior,
    pct: c.pct,
    shift: calendarShift(p, months),
  };
}

// ─── Growth by period ───────────────────────────────────────────────────────

/** Years per period in the growth table. */
export const PERIOD_YEARS = 5;

/**
 * The growth table's periods: every PERIOD_YEARS from the first complete
 * year, and the last runs to the latest complete year (2002–07 … 2017–22,
 * 22–25). When the latest year is itself an anchor (2027), the last period
 * is a full one.
 */
export function periodSpans(first: number, latest: number): [number, number][] {
  const out: [number, number][] = [];
  let a = first;
  while (a + PERIOD_YEARS <= latest) {
    out.push([a, a + PERIOD_YEARS]);
    a += PERIOD_YEARS;
  }
  if (latest > a) out.push([a, latest]);
  return out;
}

/** Average growth a year between two values `years` apart: (b / a)^(1/years) − 1. */
export function cagr(a: number, b: number, years: number): number {
  return (b / a) ** (1 / years) - 1;
}

/**
 * "settling": both years are complete and no change falls between them, but
 * the start year is before the change it follows had settled (a split's
 * settledYear) — Other cosmetics or Sheet masks from 2020 or 2021, while
 * exporters were still moving to the sheet-mask line.
 * "before": both years are complete and BOTH fall before a change inside the
 * axis — Other cosmetics 2002–07, 07–12 and 12–17, while fabric sheet masks
 * were still filed in it. A rate on the old definition in the row of the new
 * one would read as the same series, and the share card leaves those years
 * out for the same reason, so the row's rates start where its card does.
 */
export type GrowthWhy = "undefined" | "incomplete" | "break" | "settling" | "before" | "small_base";

export interface PeriodGrowth {
  from: number;
  to: number;
  pct: number | null;
  why: GrowthWhy | null;
  /** The definition change (why "break", "settling" or "before"), or the line's start (why "undefined"). */
  at?: Period;
}

/**
 * Average growth a year from `from` to `to`, or why there is none. A change
 * counts until it has settled (settledYearOf): a rate needs its start year on
 * the settled definition of EVERY change inside the axis — not merely after
 * the change, and not before it either: a period that ends before the change
 * is on the old definition. A change after the axis' last month is skipped,
 * as oneDefinitionFrom skips it; one at the axis start settled there.
 */
export function periodGrowth(s: CellSeries, periods: Period[], from: number, to: number): PeriodGrowth {
  const a = yearValue(s, periods, from);
  const z = yearValue(s, periods, to);
  // A year before the line existed (Sheet masks before Oct 2019) says so, not merely "incomplete".
  const unborn = [a, z].find((v) => v.why === "undefined");
  if (unborn) return { from, to, pct: null, why: "undefined", at: unborn.at };
  if (a.value == null || z.value == null) return { from, to, pct: null, why: "incomplete" };
  const end = periods[periods.length - 1];
  const brk = s.breaks?.find((b) => b <= end && from < settledYearOf(b));
  if (brk) return { from, to, pct: null, why: `${to}-12` < brk ? "before" : from < firstYearOn(brk) ? "break" : "settling", at: brk };
  if (a.value < 12 * SMALL_BASE_USD) return { from, to, pct: null, why: "small_base" };
  return { from, to, pct: cagr(a.value, z.value, to - from), why: null };
}

export const GROWTH_WHY_TEXT: Record<GrowthWhy, string> = {
  undefined: "the line starts after the start year",
  incomplete: "not a complete year at one end",
  break: "the series' definition changes between the two years",
  settling: "the start year is before exporters had finished moving to a new customs line",
  before: "both years are before the series' definition changes",
  small_base: `the start year is under $${(12 * SMALL_BASE_USD) / 1e6}mn, too small a base for a rate`,
};

/** An empty growth cell's reason in words, with the change it follows — for the Method only, never the face. */
export function growthWhyText(c: Pick<PeriodGrowth, "why" | "at">): string {
  if (c.why == null) return "";
  if (c.why === "undefined" && c.at) return YEAR_WHY.undefined(c.at);
  if (c.why === "settling" && c.at) return `the start year is before ${settledYearOf(c.at)}, while exporters were still moving to the line created in ${monthLabel(c.at)}`;
  if (c.why === "break" && c.at) return `${GROWTH_WHY_TEXT.break} (${monthLabel(c.at)})`;
  if (c.why === "before" && c.at) {
    const split = CODE_SPLITS.find((x) => x.period === c.at);
    if (!split) return `${GROWTH_WHY_TEXT.before} (${changeText(c.at)})`;
    // A split inside the basket: only a series holding its old line has years
    // before it (one holding just the new line starts with it — the tradeCodes
    // test pins that). One from outside: the series held the new line only.
    return lineOf(split.from) ? `until ${monthLabel(c.at)} the series also held ${split.goods}` : `until ${monthLabel(c.at)} the series did not hold ${split.goods}`;
  }
  return GROWTH_WHY_TEXT[c.why];
}

/**
 * The growth table's rule, stated once under it — what a rate needs, not why
 * a given cell is empty (the Method lists those). "Current" is the series'
 * definition at the axis' end, as periodGrowth reads it: both years on it,
 * after it settled — so a period wholly before a change (Other cosmetics
 * 2002–07) fails the rule as plainly as one spanning it.
 */
export const GROWTH_RULE = `A rate is shown where both years are complete, both on the series' current definition after it settled, and the start year is $${(12 * SMALL_BASE_USD) / 1e6}mn or more.`;

export interface GrowthRow {
  key: string;
  label: string;
  group: "world" | "destinations";
  /** A bucket under World (indented), or a total. */
  bucket: BucketOrTotal;
  dest: SeriesKey;
  /** The latest complete year's value and its share of World. */
  latest: number | null;
  share: number | null;
  cells: PeriodGrowth[];
}

export interface GrowthTable {
  first: number;
  latest: number;
  spans: [number, number][];
  rows: GrowthRow[];
}

/**
 * Rows in declared order, never sorted: World and the basis's buckets, then
 * the eleven destinations and Rest of world. The periods are anchored on the
 * World total's first complete year, so every row shares the columns.
 */
export function growthTable(basis: LongRunBasis, periods: Period[], destinations: DestinationInfo[]): GrowthTable | null {
  const total = basis.world.total;
  if (!total) return null;
  const span = yearSpan(total, periods);
  if (!span) return null;
  const spans = periodSpans(span.first, span.last);
  const worldLatest = yearValue(total, periods, span.last).value;
  const row = (key: string, label: string, group: GrowthRow["group"], bucket: BucketOrTotal, dest: SeriesKey, s: CellSeries): GrowthRow => {
    const latest = yearValue(s, periods, span.last).value;
    return {
      key,
      label,
      group,
      bucket,
      dest,
      latest,
      share: latest != null && worldLatest ? latest / worldLatest : null,
      cells: spans.map(([a, b]) => periodGrowth(s, periods, a, b)),
    };
  };
  const rows: GrowthRow[] = [row("WORLD:total", "World", "world", "total", "WORLD", total)];
  for (const b of basis.buckets) {
    const s = basis.world[b.key];
    if (s) rows.push(row(`WORLD:${b.key}`, b.label, "world", b.key, "WORLD", s));
  }
  for (const d of destinations) {
    if (d.key === "WORLD") continue;
    const s = basis.destinations[d.key as Exclude<SeriesKey, "WORLD">];
    if (s) rows.push(row(`${d.key}:total`, d.label, "destinations", "total", d.key, s));
  }
  return { first: span.first, latest: span.last, spans, rows };
}

/** "2002–07", "22–25": the first period with its full start year. */
export function spanLabel([a, b]: [number, number], i: number): string {
  const yy = (y: number) => String(y).slice(2);
  return i === 0 ? `${a}–${yy(b)}` : `${yy(a)}–${yy(b)}`;
}

// ─── Shares ─────────────────────────────────────────────────────────────────

export interface YearShare {
  year: number;
  share: number | null;
}

/** `part`'s share of `whole`, year by year; null where either year is not drawn. */
export function annualShares(part: CellSeries, whole: CellSeries, periods: Period[]): YearShare[] {
  return axisYears(periods).map((year) => {
    const a = yearValue(part, periods, year).value;
    const b = yearValue(whole, periods, year).value;
    return { year, share: a != null && b != null && b > 0 ? a / b : null };
  });
}

/** First, highest and latest drawn share — the small multiples' labels. Ties for the high go to the earlier year. */
export function shareMarks(xs: YearShare[]): { first: YearShare; high: YearShare; latest: YearShare } | null {
  const drawn = xs.filter((x) => x.share != null);
  if (!drawn.length) return null;
  const high = drawn.reduce((m, x) => (x.share! > m.share! ? x : m));
  return { first: drawn[0], high, latest: drawn[drawn.length - 1] };
}

/** The first calendar year wholly on the definition that starts in `at`: `at`'s own year when it is a January. */
export function firstYearOn(at: Period): number {
  return periodMonth(at) === 1 ? periodYear(at) : periodYear(at) + 1;
}

/**
 * The first calendar year on the SETTLED definition after the change at `at`:
 * the split's declared settledYear (tradeCodes.CODE_SPLITS) where exporters
 * took years to move — 2022 for the Oct 2019 sheet-mask line — otherwise the
 * first year wholly after the change.
 */
export function settledYearOf(at: Period): number {
  const declared = CODE_SPLITS.find((x) => x.period === at)?.settledYear;
  return Math.max(firstYearOn(at), declared ?? 0);
}

/**
 * Where a series and World are on one settled definition across the axis:
 * the definition change of any of `xs` whose settled year is the latest and
 * still falls after the axis' first complete year — or null when none does.
 * A change AT the axis start (2002-01, the skin-washing line, on the full
 * axis) is where the axis starts; a change that settled before the axis'
 * first year is behind it.
 */
export function oneDefinitionFrom(periods: Period[], ...xs: CellSeries[]): { at: Period; year: number } | null {
  const first = axisYears(periods)[0];
  if (first == null) return null;
  const z = periods[periods.length - 1];
  let out: { at: Period; year: number } | null = null;
  for (const at of xs.flatMap((s) => s.breaks ?? [])) {
    const year = settledYearOf(at);
    if (at > z || year <= first) continue;
    if (!out || year > out.year) out = { at, year };
  }
  return out;
}

/**
 * A definition change in words, from the declared code splits — "sheet masks
 * have had their own line since Oct 2019" — or, for a destination, its
 * membership changing.
 */
export function changeText(at: Period): string {
  const split = CODE_SPLITS.find((x) => x.period === at);
  if (!split) return `the destination's membership changes in ${monthLabel(at)}`;
  const name = lineName(split.to);
  return `${name.charAt(0).toLowerCase()}${name.slice(1)} have had their own line since ${monthLabel(at)}`;
}

export interface CardShares {
  shares: YearShare[];
  /**
   * Set when the card starts after the axis does: the first year drawn, the
   * change it follows, and the change in words — read by the Method's list,
   * never printed on the card.
   */
  from: { year: number; at: Period; text: string } | null;
}

/**
 * One small multiple's shares of World, on ONE SETTLED definition. When the
 * series (or World) changes definition, every year before the change has
 * settled (oneDefinitionFrom) is left undrawn, so a card never shows a
 * reclassification as a change in the market. Sheet masks got their own line
 * in Oct 2019, and exporters moved to it over two years: Other cosmetics (All
 * cosmetics) drawn from 2020 would fall, and Sheet masks rise, by what was
 * merely re-filed. Both cards start in 2022, the first complete year after the
 * move settled. The axis stays whole — every card keeps the same years — and
 * shareMarks' first, high and latest are read within the one definition. The
 * card says nothing about it; the Method says it once.
 */
export function cardShares(part: CellSeries, whole: CellSeries, periods: Period[]): CardShares {
  const shares = annualShares(part, whole, periods);
  const from = oneDefinitionFrom(periods, part, whole);
  if (!from) return { shares, from: null };
  return { shares: shares.map((x) => (x.year < from.year ? { year: x.year, share: null } : x)), from: { ...from, text: changeText(from.at) } };
}

export interface LargestRun {
  key: RegionKey;
  label: string;
  from: number;
  to: number;
}

/**
 * The largest of the eleven named destinations, year by year, as runs. A year
 * counts only when World and every named destination are drawn for it; Rest of world is a
 * residual of many countries and is never a candidate. A tie goes to the
 * destination declared first.
 */
export function largestByYear(basis: LongRunBasis, periods: Period[], destinations: DestinationInfo[]): LargestRun[] {
  const named = REGIONS.map((r) => r.key);
  const label = (k: RegionKey) => destinations.find((d) => d.key === k)?.label ?? k;
  const runs: LargestRun[] = [];
  let prevYear: number | null = null;
  for (const year of axisYears(periods)) {
    if (!basis.world.total || yearValue(basis.world.total, periods, year).value == null) continue;
    const vals = named.map((k) => {
      const s = basis.destinations[k];
      return s ? yearValue(s, periods, year).value : null;
    });
    if (vals.some((v) => v == null)) continue;
    let best = 0;
    for (let i = 1; i < vals.length; i++) if (vals[i]! > vals[best]!) best = i;
    const key = named[best];
    const last = runs[runs.length - 1];
    if (last && last.key === key && prevYear === year - 1) last.to = year;
    else runs.push({ key, label: label(key), from: year, to: year });
    prevYear = year;
  }
  return runs;
}

/** The newest year in which the order of two annual share series flipped, and who leads after it. */
export function lastFlipYear(a: YearShare[], b: YearShare[]): { year: number; aAhead: boolean } | null {
  const f = crossover(
    a.map((x) => x.share),
    b.map((x) => x.share),
  );
  return f ? { year: a[f.index].year, aAhead: f.aAhead } : null;
}

// ─── Lede and header ────────────────────────────────────────────────────────

export interface LongRunLede {
  basisLabel: string;
  first: { year: number; value: number };
  latest: { year: number; value: number };
  /** Average growth a year between them; null where the table's guards withhold it. */
  cagr: number | null;
  ytd: Ytd | null;
  largest: LargestRun[];
}

export function longRunLede(basis: LongRunBasis, periods: Period[], destinations: DestinationInfo[]): LongRunLede | null {
  const total = basis.world.total;
  if (!total) return null;
  const span = yearSpan(total, periods);
  if (!span) return null;
  const first = yearValue(total, periods, span.first).value!;
  const latest = yearValue(total, periods, span.last).value!;
  return {
    basisLabel: basis.label,
    first: { year: span.first, value: first },
    latest: { year: span.last, value: latest },
    cagr: span.last > span.first ? periodGrowth(total, periods, span.first, span.last).pct : null,
    ytd: ytdOf(total, periods),
    largest: largestByYear(basis, periods, destinations),
  };
}

const years = (r: { from: number; to: number }) => (r.from === r.to ? String(r.from) : `${r.from}–${r.to}`);

/**
 * The lede's two sentences, deterministic:
 *  "All cosmetics: $155mn in 2002 and $11.42bn in 2025, +20.6% a year on
 *   average. Jan–Aug 2026: $9.63bn, +31.2% on the same months of 2025."
 *  "Largest destination: China 2002–2004; Japan 2005; …"
 * `ytdMarks`: the entries the year in progress holds (EntryMark letters),
 * in markText's form after its value (`value`) and after its change on the
 * same months a year earlier (`change`, which also holds those of the earlier
 * window) — the complete years hold none.
 */
export function ledeLines(l: LongRunLede, ytdMarks?: { value?: readonly string[]; change?: readonly string[] }): string[] {
  let one =
    l.first.year === l.latest.year
      ? `${l.basisLabel}: ${formatUsd(l.latest.value)} in ${l.latest.year}.`
      : `${l.basisLabel}: ${formatUsd(l.first.value)} in ${l.first.year} and ${formatUsd(l.latest.value)} in ${l.latest.year}${l.cagr != null ? `, ${formatPct(l.cagr)} a year on average` : ""}.`;
  if (l.ytd) {
    one += ` ${l.ytd.label}: ${formatUsd(l.ytd.value)}${markText(ytdMarks?.value)}`;
    if (l.ytd.pct != null) one += `, ${formatPct(l.ytd.pct)}${markText(ytdMarks?.change)} on the same months of ${l.ytd.year - 1}`;
    if (l.ytd.shift) one += ` (calendar-shifted: ${l.ytd.shift.festival})`;
    one += ".";
  }
  const out = [one];
  if (l.largest.length) out.push(`Largest destination: ${l.largest.map((r) => `${r.label} ${years(r)}`).join("; ")}.`);
  return out;
}

/**
 * "Korea Customs · FOB USD · complete years 2002–2025 · Jan–Aug 2026" — the
 * span the World total actually holds, never the declared start: a label must
 * not claim a year the data does not have.
 */
export function longRunHeader(basis: LongRunBasis, periods: Period[]): string {
  const total = basis.world.total;
  const span = total ? yearSpan(total, periods) : null;
  const parts = ["Korea Customs", "FOB USD"];
  if (span) parts.push(span.first === span.last ? `complete year ${span.first}` : `complete years ${span.first}–${span.last}`);
  const ytd = total ? ytdOf(total, periods) : null;
  if (ytd) parts.push(ytd.label);
  return parts.join(" · ");
}

// ─── Notes ──────────────────────────────────────────────────────────────────

/**
 * Does a series hold the entry's (partner, line)? Its codes must include the
 * line, and its destination the partner in that month — World holds every
 * partner, Rest of world every partner no named destination counts.
 */
export function noteLands(n: Pick<TradeNote, "partner" | "hs10" | "period">, basis: BasisKey, bucket: BucketOrTotal, dest: SeriesKey): boolean {
  const codes = bucket === "total" ? basisCodes(basis) : (BASES[basis].buckets.find((b) => b.key === bucket)?.codes ?? []);
  if (!codes.includes(n.hs10)) return false;
  if (dest === "WORLD") return true;
  if (dest === "ROW") return !namedPartnersAt(n.period).includes(n.partner);
  return membersAt(regionByKey(dest), n.period).includes(n.partner);
}

/**
 * The entries that land on a series, with their words — each letter once: an
 * entry filed under two lines (entryNotes) lands on a total through both.
 */
export function notesFor(notes: LongRunNote[], basis: BasisKey, bucket: BucketOrTotal, dest: SeriesKey): LongRunNote[] {
  const seen = new Set<string>();
  return notes.filter((n) => n.text != null && noteLands(n, basis, bucket, dest) && !seen.has(n.letter) && !!seen.add(n.letter));
}

/**
 * The entries inside Rest of world (payload `entries`, c) as the long run's
 * notes: one per customs line, each with the entry's letter, words and
 * source. Once its year is complete and drawn (notesOnAxis), the entry is
 * lettered where a and b are — over its year in the World chart and on the
 * next year's YoY, on the cards holding its lines, on Rest of world's card
 * (the series holding its partner), in the growth table and in each mix
 * line — and listed once, under World exports by year. While its year is in
 * progress the axis does not reach it, and the lede letters it (ledeEntries).
 */
export function entryNotes(entries: readonly EntryMark[] | null | undefined): LongRunNote[] {
  return (entries ?? []).flatMap((e) =>
    e.lines.map((hs10) => ({ id: `${e.id}:${hs10}`, letter: e.letter, period: e.period, partner: e.partner, hs10, source: e.source, text: e.text })),
  );
}

/** The view's lettered entries on its axis: the declared a and b, and every entry inside Rest of world whose year it draws. */
export function longRunNotes(data: Pick<LongRunPayload, "notes" | "entries">, periods: Period[]): LongRunNote[] {
  return notesOnAxis([...data.notes, ...entryNotes(data.entries)], periods);
}

/**
 * The entries the lede letters that no chart lists — listed under the lede.
 * One already listed under World exports by year (its year is drawn; the
 * year in progress holds it only in its change's earlier months) is not
 * listed twice: the view lists each entry once.
 */
export function ledeEntries<T extends { letter: string }>(ytd: readonly T[], landed: readonly { letter: string }[]): T[] {
  return ytd.filter((e) => !landed.some((n) => n.letter === e.letter));
}

/** The letters of the entries in `years` — a figure on calendar years holds an entry when one of its years does. Sorted, each once. */
export function yearLetters(notes: readonly Pick<LongRunNote, "letter" | "period">[], years: readonly number[]): string[] {
  return [...new Set(notes.filter((n) => years.includes(periodYear(n.period))).map((n) => n.letter))].sort();
}

/**
 * The one line under a mix section's header (Category mix, Destination mix):
 * every card is a share of World, so World's lettered entries move every
 * card's share in their years, not only the card holding the entry's line —
 * "Shares in 2004 (a) and 2010 (b) are of a World total that holds a
 * single-month entry, listed under World exports by year." Said once, never a
 * letter on every card. `notes` are those landing on the basis' World total,
 * on the axis (notesFor, notesOnAxis). Null when there are none: then no
 * card's share holds one.
 */
export function mixEntriesLine(notes: readonly Pick<LongRunNote, "letter" | "period">[]): string | null {
  if (!notes.length) return null;
  const and = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
  return `Shares in ${and(notes.map((n) => `${periodYear(n.period)} (${n.letter})`))} are of a World total that holds a single-month entry, listed under World exports by year.`;
}

/**
 * Years of a series drawn by the year whose YoY is left empty for a small
 * base — the year before under 12 × SMALL_BASE_USD (the device line's 2008
 * and 2009) — for the view's Method, so an empty slot never reads as 0%.
 */
export function smallBaseYears(s: CellSeries, periods: Period[]): number[] {
  return axisYears(periods).filter((y) => {
    const end = periods.indexOf(`${y}-12`);
    return end >= 12 && yearValue(s, periods, y).value != null && yearValue(s, periods, y - 1).value != null && compare(s, periods, end, 12, 12).smallBase;
  });
}

/**
 * smallBaseYears in the Method's "Not drawn" list, worded as omissions()
 * words a growth cell: "YoY 2008–2009, Home beauty devices: left empty — the
 * year before is under $12mn, too small a base for a rate." Null when none.
 */
export function smallBaseText(label: string, s: CellSeries, periods: Period[]): string | null {
  const ys = smallBaseYears(s, periods);
  return ys.length ? `YoY ${yearRunsText(ys)}, ${label}: left empty — the year before is under $${(12 * SMALL_BASE_USD) / 1e6}mn, too small a base for a rate.` : null;
}

/**
 * The entries whose year the view draws — on a bank whose run starts in 2017,
 * the Dec 2004 and Dec 2010 entries are not listed under charts that do not
 * reach them.
 */
export function notesOnAxis(notes: LongRunNote[], periods: Period[]): LongRunNote[] {
  const years = new Set(axisYears(periods));
  return notes.filter((n) => years.has(periodYear(n.period)));
}

// ─── Chart flags ────────────────────────────────────────────────────────────

/**
 * The caution letters ExportsSeriesChart draws over a point, in its flag
 * lane, readout and legend: C (calendar-shifted) and R (revised more than 1%
 * since first banked).
 *
 * THE LONG RUN (completeOnly) DROPS R — decided by the fact-only rule, which
 * keeps amber only for a caution the reader needs to read a COMPLETE figure
 * right:
 *  · the bar is the year as the board last read its months from Korea
 *    Customs, a complete figure that reads the same with the mark or without
 *    it;
 *  · R measures it against the board's own first read (trade.REVISION_FLAG),
 *    not a Korea Customs first print — for a year loaded by the history fill,
 *    that read is the load itself, a figure no reader saw;
 *  · only the thirteen months re-read each cycle can ever carry it, so on a
 *    24-year axis an unmarked year says nothing about whether it was restated,
 *    and a mark on the newest year alone would read as if the rest had been
 *    checked.
 * The Monthly view keeps R: there the newest months are set against the first
 * print a reader saw. C stays everywhere — it says a drawn YoY compares unlike
 * calendars (Seollal or Chuseok moved month), a complete figure the reader
 * WOULD misread without it — so only where a YoY is drawn; on a calendar
 * year, which holds both months of each festival pair, it never arises.
 */
export function chartFlags(p: { shift: unknown; revised: unknown; yoy?: { pct: number | null } }, completeOnly: boolean): { shift: boolean; revised: boolean } {
  // C qualifies a YoY: a point that draws none (a year-earlier period not read, say) has nothing for it to qualify.
  return { shift: !!p.shift && (p.yoy == null || p.yoy.pct != null), revised: !completeOnly && !!p.revised };
}

// ─── Method ─────────────────────────────────────────────────────────────────

const YEAR_WHY: Record<YearWhy, (at?: Period) => string> = {
  undefined: (at) => `the line starts in ${at ? monthLabel(at) : "a later month"}`,
  break: (at) => `the definition changes inside the year${at ? ` (${monthLabel(at)})` : ""}`,
  unread: () => "not every member read",
  not_banked: () => "not stored",
};

/**
 * Every gap the view leaves inside the World total's span, once, in words,
 * grouped by series and reason — for the view's Method; nothing on the
 * charts annotates a gap. Each series is listed as the view DRAWS it:
 *  · World, a bar a year: none — the span is its unbroken run of drawn years
 *    (the years before it are beforeStartText's);
 *  · every bucket and destination, drawn year by year only as its share of
 *    World (a card, or a line in United States vs China): the card's gaps —
 *    the years before its settled start (cardShares), whatever else also
 *    keeps them out, then the years the series itself does not draw. No line
 *    speaks of a bucket's or a destination's yearly VALUE, which no chart
 *    draws;
 *  · every growth cell left empty.
 */
export function omissions(basis: LongRunBasis, periods: Period[], destinations: DestinationInfo[]): string[] {
  const total = basis.world.total;
  const span = total ? yearSpan(total, periods) : null;
  if (!span || !total) return [];
  const out: string[] = [];
  const years: number[] = [];
  for (let y = span.first; y <= span.last; y++) years.push(y);
  const parts: { label: string; s: CellSeries }[] = [
    ...basis.buckets.flatMap((b) => (basis.world[b.key] ? [{ label: b.label, s: basis.world[b.key]! }] : [])),
    ...destinations
      .filter((d) => d.key !== "WORLD")
      .flatMap((d) => {
        const s = basis.destinations[d.key as Exclude<SeriesKey, "WORLD">];
        return s ? [{ label: d.label, s }] : [];
      }),
  ];
  for (const { label, s } of parts) {
    const card = cardShares(s, total, periods);
    const gaps = new Map<string, number[]>();
    for (const y of years) {
      const v = yearValue(s, periods, y);
      const why = card.from && y < card.from.year ? cardStartText(card.from) : v.value == null ? YEAR_WHY[v.why ?? "not_banked"](v.at) : null;
      if (why) gaps.set(why, [...(gaps.get(why) ?? []), y]);
    }
    for (const [why, ys] of gaps) out.push(`${label}, share of World: ${yearRunsText(ys)} not drawn — ${why}.`);
  }
  const table = growthTable(basis, periods, destinations);
  if (table) {
    for (const r of table.rows) {
      const byWhy = new Map<string, string[]>();
      r.cells.forEach((c, i) => {
        if (c.why == null) return;
        const why = growthWhyText(c);
        byWhy.set(why, [...(byWhy.get(why) ?? []), spanLabel(table.spans[i], i)]);
      });
      for (const [why, spans] of byWhy) out.push(`Growth ${spans.join(", ")}, ${r.label}: left empty — ${why}.`);
    }
  }
  return out;
}

/**
 * Why a card starts where it does, in the Method's words: "the card starts in
 * 2022, once exporters had moved to the line created in Oct 2019" for a split
 * that took years to settle; otherwise the change itself.
 */
export function cardStartText(from: NonNullable<CardShares["from"]>): string {
  if (from.year > firstYearOn(from.at)) return `the card starts in ${from.year}, once exporters had moved to the line created in ${monthLabel(from.at)}`;
  return `the card starts in ${from.year}, on one definition (${from.text})`;
}

/** "2002–2018, 2020". */
export function yearRunsText(ys: number[]): string {
  const out: string[] = [];
  let i = 0;
  while (i < ys.length) {
    let j = i;
    while (j + 1 < ys.length && ys[j + 1] === ys[j] + 1) j++;
    out.push(i === j ? String(ys[i]) : `${ys[i]}–${ys[j]}`);
    i = j + 1;
  }
  return out.join(", ");
}

/**
 * The series from `from` on, with its sparse maps re-indexed — the device
 * line from its first month, so its chart does not open on five empty years.
 */
export function sliceFrom(s: CellSeries, periods: Period[], from: Period): { series: CellSeries; periods: Period[] } {
  const k = periods.indexOf(from);
  if (k <= 0) return { series: s, periods };
  const shift = <T>(m?: Record<number, T>): Record<number, T> | undefined => {
    if (!m) return undefined;
    const out: Record<number, T> = {};
    for (const [i, v] of Object.entries(m)) if (+i >= k) out[+i - k] = v;
    return Object.keys(out).length ? out : undefined;
  };
  const series: CellSeries = { ...s, value: s.value.slice(k), kg: s.kg.slice(k) };
  for (const key of ["missing", "first", "notes", "unweighed"] as const) {
    const m = shift((s as unknown as Record<string, Record<number, unknown> | undefined>)[key]);
    if (m) (series as unknown as Record<string, unknown>)[key] = m;
    else delete (series as unknown as Record<string, unknown>)[key];
  }
  return { series, periods: periods.slice(k) };
}

/**
 * The basis from `from` on — every series sliced, the axis with it. The view
 * starts at the World total's first complete year, so a bank that does not
 * reach LONG_RUN_FROM yet draws no run of empty years before its first one.
 */
export function startAt(basis: LongRunBasis, periods: Period[], from: Period): { basis: LongRunBasis; periods: Period[] } {
  const k = periods.indexOf(from);
  if (k <= 0) return { basis, periods };
  const cut = <K extends string>(m: Partial<Record<K, CellSeries>>): Partial<Record<K, CellSeries>> => {
    const out: Partial<Record<K, CellSeries>> = {};
    for (const [key, s] of Object.entries(m) as [K, CellSeries][]) out[key] = sliceFrom(s, periods, from).series;
    return out;
  };
  return { basis: { ...basis, world: cut(basis.world), destinations: cut(basis.destinations) }, periods: periods.slice(k) };
}

/**
 * The device line as the view draws it: not before the view's first year
 * (`from`), then from the first year of its own unbroken run — 2007, the
 * line's first year, on a bank from 2002; the view's first year on one that
 * starts later. Null when it has no complete year there.
 */
export function devicesView(p: Pick<LongRunPayload, "devices" | "periods">, from: number): { series: CellSeries; periods: Period[]; first: number } | null {
  const v = sliceFrom(p.devices.world, p.periods, `${from}-01`);
  const span = yearSpan(v.series, v.periods);
  if (!span) return null;
  return { ...sliceFrom(v.series, v.periods, `${span.first}-01`), first: span.first };
}

/** Sheet masks' share of the two lines, in words:"21% in Oct 2019, 50% in Dec 2019, 70–82% in Oct–Dec 2021". */
export function maskShareText(xs: { period: Period; share: number }[]): string | null {
  if (!xs.length) return null;
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const parts: string[] = [];
  const singles = xs.filter((x) => x.period < "2021-10");
  for (const x of singles) parts.push(`${pct(x.share)} in ${monthLabel(x.period)}`);
  const late = xs.filter((x) => x.period >= "2021-10");
  if (late.length) {
    const lo = Math.min(...late.map((x) => x.share));
    const hi = Math.max(...late.map((x) => x.share));
    const range = pct(lo) === pct(hi) ? pct(lo) : `${pct(lo).replace("%", "")}–${pct(hi)}`;
    const months = late.length === 1 ? monthLabel(late[0].period) : `${shortMonth(late[0].period)}–${shortMonth(late[late.length - 1].period)} ${periodYear(late[0].period)}`;
    parts.push(`${range} in ${months}`);
  }
  return parts.join(", ");
}

/**
 * The Method's account of the Oct 2019 sheet-mask split on the open basis,
 * naming only buckets that basis draws. All cosmetics: Sheet masks and Other
 * cosmetics each hold one side, so their shares and rates start once the move
 * had settled (settledYearOf), with `masks` (maskShareText) saying how slowly
 * exporters moved. MFDS basis: Skincare (MFDS) holds both lines and Other
 * cosmetics (MFDS) neither. HS 3304 holds neither line.
 */
export function maskSplitText(basis: BasisKey, masks: string | null): string {
  const split = CODE_SPLITS.find((x) => x.to === "3307904000")!;
  const head = `Oct 2019: fabric sheet masks got their own line, ${split.to}, carved out of ${split.from} (Ministry of Economy and Finance notice 2019-17, in force 1 Oct 2019).`;
  if (basis === "hs3304") return `${head} HS 3304 holds neither line, so nothing on this basis is affected.`;
  if (basis === "mfds") return `${head} Skincare (MFDS) holds both lines and Other cosmetics (MFDS) neither, so both are unaffected.`;
  return (
    `${head} Exporters moved to it gradually, not on the day${masks ? `: the new line's share of the two lines (World) was ${masks}` : ""}. ` +
    `So Sheet masks and Other cosmetics, which each hold one side of the split, are drawn only on the settled definition: their shares of World and their growth rates start in ${settledYearOf(split.period)}, ` +
    "the first complete year after the move, so no card or rate shows the reclassification as a change in the market."
  );
}
