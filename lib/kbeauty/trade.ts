import {
  BASES,
  BASIS_KEYS,
  COSMETICS_CODES,
  DEVICE_LINE,
  DEVICE_PANEL,
  definitionBreaks,
  lineExists,
  lineName,
  lineOf,
  settledFrom,
  type BasisKey,
  type BucketKey,
} from "./tradeCodes";
import { calendarShift, type CalendarShift } from "./tradeCalendar";
import {
  CHECK_TIME_KST,
  addMonths,
  dayMonthLabel,
  endsQuarter,
  expectedLatest,
  firstCheckDue,
  kstDate,
  monthLabel,
  nextRelease,
  periodMonth,
  periodRange,
  periodYear,
  quarterKey,
  releaseDateOf,
  shortMonth,
  type Period,
} from "./tradePeriods";
import {
  COUNTRY_CUBE_PARTNERS,
  NAMED_PARTNERS,
  REGIONS,
  REST_OF_WORLD,
  WORLD,
  WORLD_SERIES,
  compositionChanges,
  membersAt,
  namedPartnersAt,
  partnerName,
  type Region,
  type RegionKey,
  type SeriesKey,
} from "./tradeRegions";
import { CYCLE_REREAD_MONTHS, cycleWindow, releaseCycleState, storedByKind, type StoredByKind } from "./tradeCycle";
import { formatPerKg, formatUsd } from "./tradeFormat";
import { ENTRY_PRIOR_MONTHS, ENTRY_SIGNATURE, RESIDUAL_ENTRIES, type EntryMark } from "./tradeNotes";
import type { TradeCell, TradeRunRow, TradeVintage } from "./tradeTypes";

/**
 * The Exports fold. Pure, client-safe, and the only place a trade number is
 * computed.
 *
 * TWO LAYERS.
 *  1. `buildTradePayload` turns banked cells (partner × HS line × month, the
 *     store's grain) into monthly series per basis × destination × bucket,
 *     deciding for each month whether the total is TRUE — every member of the
 *     destination read for every line — or withheld. That runs on the server
 *     and is what the route returns.
 *  2. The transforms below it — views, YoY, 3MMA, QoQ, YTD, T12M, shares, the
 *     quarter-to-date tracker, the grid, the seasonal overlay — are functions
 *     of a monthly series, computed at READ time. Quarterly, annual, YTD and
 *     T12M are never stored or pre-computed, so a definition (a fiscal
 *     quarter, a different guard) changes without refetching anything. The
 *     route uses them for the headline tiles; the tab calls them for its
 *     toggles.
 *
 * WHAT IS NEVER DONE HERE. No seasonal adjustment (a model with its own
 * revisions), no composite score, no interpolation of an unread month, no
 * percentage on a base too small to carry one.
 */

// ─── Guards and thresholds ──────────────────────────────────────────────────

/**
 * Small-base guard: no percentage change when the prior base averages under
 * $1mn a month. A $300k line doubling is a +100% that means nothing next to a
 * $500mn line growing 8%, and it would be the brightest cell on the grid. The
 * guard is on the monthly AVERAGE of the base, so a quarter needs $3mn and a
 * year $12mn — the same bar at every view. The value is still shown.
 */
export const SMALL_BASE_USD = 1_000_000;

/**
 * The small-base bar as a method fact, printed once under each table whose
 * change cells it can blank — what the number is, not a caveat on a cell.
 */
export const SMALL_BASE_RULE = `YoY is shown where the year-earlier base averages $${SMALL_BASE_USD / 1e6}mn a month or more.`;

/**
 * THE R MARK — a month Korea Customs re-released with a MATERIAL change, set
 * on a monthly chart in US dollars (revisionAt). Material is either:
 *  · more than REVISION_FLAG of the month AND at least REVISION_MIN_USD, both
 *    measured against the earliest figure the store holds — a percentage bar
 *    alone marked a $0.3mn cell moving $60k as loudly as World moving $60mn,
 *    and scattered R across every small bucket on the first re-release; or
 *  · a change that moves the month's YoY across the flat band (up / flat /
 *    down), so a colour on the YoY strip never changes without a mark.
 * The earliest figure held is the first read this store took — for a month
 * loaded with the history (everything before Aug 2026), Korea Customs' mid-Sep
 * 2026 release (EARLIEST_RELEASE_HELD), not its first — so no mark on an older
 * month does not mean "never revised".
 */
export const REVISION_FLAG = 0.01;
export const REVISION_MIN_USD = 500_000;

/**
 * Decimals of a percent a revision is read to — the most the readout prints
 * (tradeView `revisionText`). The size bar is tested at this precision, so the
 * mark and the percentage printed beside it never disagree: a change the
 * readout could only print as "+1.0000%" is not "more than 1%", and nor is an
 * exact 1% that division puts a hair over the bar ($50.5mn on $50.0mn is
 * 0.010000000000000009 in floating point).
 */
export const REVISION_PCT_DIGITS = 4;

/** Whether a revision of `pct` (latest ÷ first − 1) is more than REVISION_FLAG, read to REVISION_PCT_DIGITS decimals of a percent. */
export function overRevisionBar(pct: number): boolean {
  return Number((Math.abs(pct) * 100).toFixed(REVISION_PCT_DIGITS)) > REVISION_FLAG * 100;
}

/** The release whose figures the initial load read (it ran 1–5 Oct 2026, before
 *  the 15 Oct release): the earliest figure the store holds for every month up
 *  to Aug 2026. A later month's earliest figure is its own first release. */
export const EARLIEST_RELEASE_HELD: Period = "2026-09";

/** "mid-Sep 2026" — a Korea Customs release, by the month it came out in (around the 15th). */
export function releaseLabel(release: Period): string {
  return `mid-${monthLabel(release)}`;
}

/** How Korea Customs releases and the board keeps its figures — the Method's source paragraph and the Reference's cadence. */
export const RELEASE_CADENCE = `Korea Customs releases each month around the 15th of the next, and each release can update earlier months; the board re-reads the latest ${CYCLE_REREAD_MONTHS} months at every release, shows the latest figure and stores each earlier one.`;

/**
 * Destinations named after the initial load (tradeRegions `firstRead`):
 * every month of each was first read on one day, from one later release —
 * Australia, 15 Oct 2026, the mid-Oct 2026 release.
 */
const LATE_READ = REGIONS.filter((r): r is Region & { firstRead: NonNullable<Region["firstRead"]> } => r.firstRead != null);

/** "A", "A and B", "A, B and C". */
const andList = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/**
 * Which release the earliest figure held for a month is (EARLIEST_RELEASE_HELD,
 * and a late-read destination's own), in one sentence: the exception sits in
 * it, so the rule is never stated wider than it holds. The day a late-read
 * destination was read is HISTORY_READ_TEXT's (tradeLongRun), which the long
 * run's Method sets right before this.
 *
 * "The named destinations", not "the destinations": Rest of world (World
 * minus them) is one of the destinations the face counts, and its earliest
 * figure for those months is no single release's (REVISION_SCOPE). A
 * late-read destination is set apart in the first clause ("other than
 * Australia's"), as its own clause then says.
 *
 * Scoped to World and the destinations, the only series that carry an R: the
 * countries read one by one for By country and the market map alone
 * (tradeRegions EXTRA_PARTNERS — Switzerland, Norway, Türkiye, New Zealand,
 * India, Mongolia) were first read by the 15 Oct 2026 backfills, from the
 * mid-Oct 2026 release, and carry no R (the country cube holds values only).
 */
export const EARLIEST_HELD_NOTE = `For World's and the named destinations' months before ${monthLabel(addMonths(EARLIEST_RELEASE_HELD, -1))}${LATE_READ.length ? `, other than ${andList(LATE_READ.map((r) => `${r.label}'s`))}` : ""}, the earliest figure the board holds is Korea Customs' ${releaseLabel(EARLIEST_RELEASE_HELD)} release, not its first${LATE_READ.map(
  (r) => `; for ${r.label}'s months before ${monthLabel(addMonths(r.firstRead.release, -1))}, it is the ${releaseLabel(r.firstRead.release)} release, the first the board read of ${r.label}`,
).join("")}.`;

const pctText = (x: number) => `${Number((x * 100).toFixed(2))}%`;

/** The R mark's legend, from the constants (the chart prefixes the letter). */
export const REVISION_LEGEND = `revised by Korea Customs by more than ${pctText(REVISION_FLAG)} and at least $${REVISION_MIN_USD / 1e6}mn, or enough to change the YoY direction`;

/**
 * The rule as an omission, for the Reference's "What the board leaves out".
 * "The latest the board has read", not "Korea Customs' latest": mid-cycle a
 * destination not yet re-read shows the previous release, and a month older
 * than the re-read window is never read again.
 */
export const REVISION_RULE = `A revision of ${pctText(REVISION_FLAG)} or less, or under $${REVISION_MIN_USD / 1e6}mn, that does not change the YoY direction is not marked R; every figure shown is the latest the board has read from Korea Customs.`;

/**
 * Where the mark is set, and when a sum of destinations takes one. It claims
 * only what the run log shows (tradeCycle.ts): runs that finished with no
 * failed re-read — not that every window was re-read, which the log cannot
 * prove (tradeCycle.ts, NOT DETECTABLE).
 */
export const REVISION_SCOPE =
  "R is set on monthly charts in US dollars only — not on a quarter or a year, each a sum of its months, and not in $ per kg. Rest of world and the blocs, each a sum of separately read destinations, carry an R only as of the last release cycle whose monthly runs all finished with no failed re-read, and none before such a cycle is on record; while a newer cycle is part-read, a month it has already changed carries none." +
  // Rest of world is World minus the named destinations, each at its earliest
  // figure: a late-read destination's earliest figure is its first release's,
  // later than World's for the months before it, so their difference is no
  // release's figure and Rest of world has none to be revised from
  // (`restOfWorldSeries`, `lateReadApart`): every month before the one that
  // release printed first.
  // World's earliest figure for a month before EARLIEST_RELEASE_HELD's is that
  // release, and for a later month its own first release: over the months
  // named here (to the one before `data`, which the release in month `data`
  // printed first) that is one release or a run of them, named either way.
  LATE_READ.map((r) => {
    const data = addMonths(r.firstRead.release, -1);
    const worlds =
      data > EARLIEST_RELEASE_HELD
        ? `the ${releaseLabel(EARLIEST_RELEASE_HELD)} to ${releaseLabel(data)} releases`
        : `the ${releaseLabel(EARLIEST_RELEASE_HELD)} release`;
    return ` Rest of world carries no R for any month to ${monthLabel(addMonths(data, -1))}: for those months ${r.label}'s earliest figure is from the ${releaseLabel(r.firstRead.release)} release, World's and the other destinations' from ${worlds}, so Rest of world's earliest figure (World's minus the destinations') comes from no single release.`;
  }).join("");

/**
 * Inside ±1% a YoY is "flat" — grey, not green or red: a rate that small is
 * within what one customs re-release can move a line, so it is not read as a
 * movement. Its own literal: the R mark's size bar no longer equals it.
 */
export const FLAT_YOY = 0.01;

/** |YoY| at or above this is set in bold on the grid. */
export const BOLD_YOY = 0.25;

/** Months the route serves by default (seven years: six full seasonal lines
 *  plus the comparison year behind the first), and the most it will serve. */
export const DEFAULT_WINDOW_MONTHS = 84;
export const MAX_WINDOW_MONTHS = 132;

/**
 * Release 2: the Exports tab asks for this many months, so its breadth count
 * covers the whole bank (from 2016-09, first 3-month YoY in Nov 2017). The
 * Overview keeps DEFAULT_WINDOW_MONTHS and reads the identical latest value.
 */
export const EXPORTS_TAB_MONTHS = 120;

/**
 * The first month the Companies 10-year comparison reads from Korea Customs —
 * the span that comparison is VERIFIED for: the first backfill ran from
 * 2016-09, so the first quarter on its year-earlier quarter is 4Q17 (4Q16 is
 * Oct–Dec 2016), and the cards say "since 4Q17". The bank itself reaches
 * further back (to LONG_RUN_FROM, 2002-01, for the Exports tab's long run),
 * so the company-history route clamps its read here: an earlier month in the
 * bank must not quietly extend every card's comparisons to quarters nobody
 * reviewed. The fold also falls back to it when it read no cells (the export
 * store down), so an absent market can never widen the span either.
 */
export const CUSTOMS_BANK_FROM: Period = "2016-09";

export const SAMPLE_BANNER = "Sample data — not real figures";

/**
 * Unit value is withheld when more than this share of either window's value
 * was shipped with no weight reported (value > 0, kg = 0). Such a cell adds
 * dollars and no kilograms, so it lifts $/kg by exactly its share: at 0.5% the
 * distortion is under the 1% flat band of a YoY, above it a $/kg move could be
 * nothing but missing weight. Measured on the bank (2026-10-02), over every
 * readable window from 2016-09 to 2026-08 in the three unit-value buckets: the
 * largest share at bloc × bucket was 0.26% over 3 months (EU-27 Sheet masks,
 * to Nov 2021) and 0.12% over 12 months (EU-27 Sheet masks, to Feb 2023); in
 * the windows to Aug 2026 it is under 0.001%. World's own cells carried a
 * weight in every month. So the guard does not bind on the bank today — it is
 * there for the month it would.
 */
export const UNWEIGHED_MAX = 0.005;

/**
 * The standing caveats — the tab's footer, in NEUTRAL text: they are true of
 * every month, so they are not a caution (amber is for something about THIS
 * read). Declared here so the words live beside the numbers they qualify.
 */
export const EXPORT_GUARDRAILS: string[] = [
  "Korea-reported FOB shipments, not K-brand sales: they include ODM output made in Korea for foreign brands and exclude Korean brands made abroad.",
  "Hong Kong is largely a re-export hub, and the Netherlands, Poland, the UAE and Singapore take goods bound elsewhere: a country's figure is not its demand; read the blocs.",
  "Shipments are not sell-through: they reach shelves after an unmeasured lag, so a month's exports are not that month's demand.",
  "Korea's trade ministry (MOTIE) publishes preliminary export figures on the 1st of each month; the board reads Korea Customs' figures, released around the 15th, which can differ.",
];

// ─── Payload shapes ─────────────────────────────────────────────────────────

/**
 * One monthly series, aligned to the payload's `periods`.
 *
 * `value[i] === null` means the month is NOT SHOWN, and the sparse maps say
 * why: `missing[i]` = [members read, members expected] when some destination
 * member was unread; `notes[i]` for anything else; a month before
 * `undefinedBefore` has no lines to count. A zero is a zero — read, and
 * nothing shipped.
 */
export interface CellSeries {
  value: (number | null)[];
  kg: (number | null)[];
  missing?: Record<number, [number, number]>;
  /** The earliest figure the store holds, only where it differs from the latest. */
  first?: Record<number, number>;
  /**
   * Sparse, Rest of world and the blocs only: the month's value as it stood at
   * the end of the last COMPLETE release cycle, where that differs from
   * `value` — a newer cycle is part-read, and the figure drawn is a half-read
   * sum. `null`: not readable. A month here carries NO R until the cycle
   * completes (revisionAt): a mark measured on the settled figure would sit on
   * a bar it does not add up to, and one measured on the half-read figure
   * would be a revision Korea Customs never made. Months a part-read cycle
   * left unchanged keep the last complete cycle's mark, which their bar
   * matches. Nor is a month here a base for the R mark's YoY test.
   */
  settled?: Record<number, number | null>;
  notes?: Record<number, string>;
  undefinedBefore?: Period;
  /** Months at which the series' definition changes; a comparison across one — or whose earlier window starts before it settled (tradeCodes.settledFrom) — is withheld. */
  breaks?: Period[];
  /**
   * Sparse: dollars inside `value[i]` shipped with NO weight reported — member
   * cells with value > 0 and kg = 0. Absent when every dollar has a weight. It
   * sees only what the member cells show: World is one cell per customs line,
   * so a weightless shipment to one country inside it (or inside Rest of
   * world) is invisible unless the whole line lacks weight. For Rest of world
   * it is the most the World-level and named cells allow (see
   * `restOfWorldSeries`), not a bound on country-level gaps. Read only by the
   * unit-value guard (UNWEIGHED_MAX); value and kg are unchanged by it.
   */
  unweighed?: Record<number, number>;
  /**
   * A late-read destination's first release (tradeRegions `firstRead.release`):
   * the earliest figure held for each of its months is from that release or a
   * later one, so its R mark names no earlier release (`releaseHeld`).
   */
  heldFrom?: Period;
}

export type BucketOrTotal = BucketKey | "total";

export interface BasisCube {
  key: BasisKey;
  label: string;
  note: string;
  inferred: boolean;
  buckets: { key: BucketKey; label: string; tooltip: string; codes: { hs10: string; titleKo: string; titleEn: string }[] }[];
  /** series[destination][bucket | "total"]. */
  series: Record<SeriesKey, Partial<Record<BucketOrTotal, CellSeries>>>;
}

export interface DeviceCube {
  hs10: string;
  label: string;
  tooltip: string;
  excluded: string;
  notAProxy: string;
  series: Record<SeriesKey, CellSeries>;
  /** Per named country, for the top-destinations list. */
  partners: Record<string, CellSeries>;
}

export type TradeState =
  | "fixture"
  | "not_connected"
  | "empty"
  | "current"
  | "awaiting_release"
  | "partial"
  | "fetch_failed"
  | "stale";

export interface TradeStatus {
  state: TradeState;
  /** One sentence about the feed — an operator's log, shown only at ?maint=1. */
  message: string;
  keyConfigured: boolean;
  expectedLatest: Period;
  /** The board month (`boardMonth`): World and every named partner read in full. */
  latestBanked: Period | null;
  next: { period: Period; approxDate: string; overdue: boolean } | null;
  /** 'Korea Customs · FOB USD · monthly · through Aug 2026 · next ≈ 15 Oct'. */
  header: string;
  lastRun: TradeRunRow | null;
}

export interface DestinationInfo {
  key: SeriesKey;
  label: string;
  note?: string;
  members: { iso2: string; name: string }[];
}

/**
 * Every country the board reads (COUNTRY_CUBE_PARTNERS: the By country
 * markets' first), one series per basis total — for the By country tables and
 * the market map. A country's month is shown only when it was read
 * for every line, like any destination's.
 *
 * KEPT SMALL: values only (the tables read no kilograms), and one set of
 * series per distinct code list — All cosmetics and the MFDS basis count the
 * same 33 lines, so they share one. `countrySeries` rebuilds a CellSeries.
 */
export interface CountryCube {
  countries: { iso2: string; name: string }[];
  /** Which code list each basis's total counts. */
  basisSet: Record<BasisKey, string>;
  /** values[set][iso2], aligned to `periods`. */
  values: Record<string, Record<string, (number | null)[]>>;
  /** Definition breaks of each set's code list. */
  breaks: Record<string, Period[]>;
}

/** One country's basis total as a CellSeries (no weights). */
export function countrySeries(e: CountryCube, basis: BasisKey, iso2: string): CellSeries {
  const set = e.basisSet[basis];
  const value = e.values[set]?.[iso2] ?? [];
  const s: CellSeries = { value, kg: value.map(() => null) };
  if (e.breaks[set]?.length) s.breaks = e.breaks[set];
  return s;
}

export interface TradePayload {
  source: "banked" | "fixture";
  /** Non-null ONLY for the synthetic fixture — the UI must show it as a banner. */
  banner: string | null;
  status: TradeStatus;
  periods: Period[];
  bases: Record<BasisKey, BasisCube>;
  devices: DeviceCube;
  countries: CountryCube;
  destinations: DestinationInfo[];
  /** The headline tiles per basis (World total), pre-computed for the first paint. */
  tiles: Record<BasisKey, Tiles | null>;
  /**
   * The declared entries inside Rest of world the stored month still carries
   * (residualEntries), worded from the cells: every figure that holds one is
   * lettered, and the words listed once. Empty when none does.
   */
  entries: EntryMark[];
  /** What the last monthly-cycle run stored, by kind (the feed line, ?maint=1); null when not read or it does not add up. */
  lastRunStored?: StoredByKind | null;
  /** Set (false) only when the trade tables do not exist yet and no key is
   *  configured — the feed is simply not connected. */
  storeProvisioned?: false;
}

// ─── Layer 1: cells → monthly series ────────────────────────────────────────

export type Index = Map<string, Map<Period, Map<string, TradeCell>>>;

export function indexCells(cells: TradeCell[]): Index {
  const idx: Index = new Map();
  for (const c of cells) {
    let byPeriod = idx.get(c.partner);
    if (!byPeriod) idx.set(c.partner, (byPeriod = new Map()));
    let byCode = byPeriod.get(c.period);
    if (!byCode) byPeriod.set(c.period, (byCode = new Map()));
    byCode.set(c.hs10, c);
  }
  return idx;
}

interface MemberSum {
  value: number;
  kg: number;
  first: number;
  /** Value of the read members' cells that carry no weight (value > 0, kg = 0). */
  unweighed: number;
  read: number;
  of: number;
}

/** Sum `codes` (those existing in `period`) over `members`, counting who was read. */
function sumMembers(idx: Index, members: string[], codes: string[], period: Period): MemberSum | null {
  const live = codes.filter((c) => lineExists(c, period));
  if (!live.length) return null;
  const out: MemberSum = { value: 0, kg: 0, first: 0, unweighed: 0, read: 0, of: members.length };
  for (const m of members) {
    const cells = idx.get(m)?.get(period);
    let v = 0;
    let k = 0;
    let f = 0;
    let u = 0;
    let complete = true;
    for (const c of live) {
      const cell = cells?.get(c);
      if (!cell) {
        complete = false;
        break;
      }
      v += cell.value;
      k += cell.qty;
      f += cell.first;
      if (cell.value > 0 && !(cell.qty > 0)) u += cell.value;
    }
    if (!complete) continue;
    out.read += 1;
    out.value += v;
    out.kg += k;
    out.first += f;
    out.unweighed += u;
  }
  return out;
}

/**
 * A series' definition breaks: customs code splits that cut through its lines,
 * and changes in its destination's membership. A comparison spanning either is
 * withheld (`compare`), because it would compare two different baskets.
 */
function seriesMeta(codes: string[], compositionBreaks: Period[] = []): Pick<CellSeries, "undefinedBefore" | "breaks"> {
  const starts = codes.map((c) => lineOf(c)?.since);
  const meta: Pick<CellSeries, "undefinedBefore" | "breaks"> = {};
  if (starts.length && starts.every(Boolean)) meta.undefinedBefore = (starts as string[]).sort()[0];
  const breaks = [...new Set([...definitionBreaks(codes).map((b) => b.period), ...compositionBreaks])].sort();
  if (breaks.length) meta.breaks = breaks;
  return meta;
}

function emptySeries(n: number): CellSeries {
  return { value: Array(n).fill(null), kg: Array(n).fill(null) };
}

function setSparse<T>(s: CellSeries, key: "missing" | "first" | "notes" | "unweighed" | "settled", i: number, v: T) {
  const m = ((s as unknown as Record<string, Record<number, T> | undefined>)[key] ??= {});
  m[i] = v;
}

/** A destination's series: a month is shown only when EVERY member was read. */
export function destinationSeries(
  idx: Index,
  periods: Period[],
  codes: string[],
  membersOf: (p: Period) => string[],
  compositionBreaks: Period[] = [],
): CellSeries {
  const s: CellSeries = { ...emptySeries(periods.length), ...seriesMeta(codes, compositionBreaks) };
  periods.forEach((p, i) => {
    const members = membersOf(p);
    const sum = sumMembers(idx, members, codes, p);
    if (!sum || !members.length) return;
    if (sum.read < sum.of) {
      setSparse(s, "missing", i, [sum.read, sum.of]);
      return;
    }
    // Whole dollars and kilograms: the API's values are integers, and a float
    // tail on a sum is noise in the payload, not precision.
    s.value[i] = Math.round(sum.value);
    s.kg[i] = Math.round(sum.kg);
    if (Math.abs(sum.first - sum.value) > 0.5) setSparse(s, "first", i, Math.round(sum.first));
    if (sum.unweighed > 0.5) setSparse(s, "unweighed", i, Math.round(sum.unweighed));
  });
  return s;
}

/**
 * Rest of world = World − every named member. Shown only when World AND every
 * named member were read; `missing` counts World as one of the members. A
 * negative remainder is withheld with a note: it means the two endpoints
 * disagree that month, and no reading of it is safe.
 *
 * ITS UNWEIGHED VALUE IS THE MOST THE CELLS ALLOW: World's unweighed dollars
 * plus every named member's, capped at the remainder's own value. A residual
 * cannot say which of its dollars lack a weight — World's own weightless value
 * may sit with a named member, and a named member's missing weight was never
 * subtracted from World's kilograms, which overstates the remainder's — so the
 * guard is fed the most the World-level and named cells could put there. It
 * is NOT a bound on country-level gaps: World is one cell per customs line,
 * and a weightless shipment to a single country inside Rest of world leaves
 * that cell's kg above zero, so it never shows. Measured 2026-10-02: across
 * the 53 banked partners, country-level weightless value in the 3- and
 * 12-month windows to Aug 2026 was at most 0.00002% of World's in each of the
 * three unit-value buckets.
 *
 * ITS EARLIEST FIGURE IS LEFT OUT WHERE THE RELEASES DIFFER (`lateReadApart`):
 * a destination read late holds its months from its first release on, World
 * and the others from earlier ones, so World's earliest figure minus theirs is
 * no release's figure, and a revision measured from it would hold the late
 * destination's own. Those months carry no `first`, so no R (REVISION_SCOPE).
 */
export function restOfWorldSeries(idx: Index, periods: Period[], codes: string[], regions: Region[] = REGIONS): CellSeries {
  const s: CellSeries = { ...emptySeries(periods.length), ...seriesMeta(codes, regions.flatMap(compositionChanges)) };
  periods.forEach((p, i) => {
    const world = sumMembers(idx, [WORLD], codes, p);
    const named = sumMembers(idx, namedPartnersAt(p, regions), codes, p);
    if (!world || !named) return;
    const read = world.read + named.read;
    const of = world.of + named.of;
    if (read < of) {
      setSparse(s, "missing", i, [read, of]);
      return;
    }
    const v = world.value - named.value;
    const k = world.kg - named.kg;
    if (v < -0.5 || k < -0.5) {
      setSparse(s, "notes", i, "Named destinations exceed World this month — the two KCS datasets disagree; not shown.");
      return;
    }
    s.value[i] = Math.max(0, Math.round(v));
    s.kg[i] = Math.max(0, Math.round(k));
    const f = world.first - named.first;
    if (Math.abs(f - v) > 0.5 && !lateReadApart(p, regions)) setSparse(s, "first", i, Math.round(f));
    const u = Math.min(s.value[i]!, world.unweighed + named.unweighed);
    if (u > 0.5) setSparse(s, "unweighed", i, Math.round(u));
  });
  return s;
}

/** Rest of world under one line in one month — World's cell less every named destination's — or null unless all were read. */
function residualCell(idx: Index, hs10: string, p: Period): { value: number; kg: number } | null {
  const world = sumMembers(idx, [WORLD], [hs10], p);
  const named = sumMembers(idx, namedPartnersAt(p), [hs10], p);
  if (!world || !named || world.read < world.of || named.read < named.of) return null;
  return { value: world.value - named.value, kg: world.kg - named.kg };
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
};

/**
 * The declared entries inside Rest of world (tradeNotes.RESIDUAL_ENTRIES)
 * that the stored month still carries, worded from the cells — "Aug 2026:
 * Skin-care preparations (3304991000) and Functional & sun care (3304999000)
 * to Canada, inside Rest of world. Rest of world under those lines: $…mn at
 * $…/kg and $…mn at $…/kg, against $…–…/kg and $…–…/kg in the 11 months
 * before." The figures are the stored cells' at each read, so a restatement
 * moves them, as does a destination named out of Rest of world (Australia,
 * from its firstRead.named day); tradeEntries.test pins the words on a fixture.
 *
 * Each line is read as Rest of world reads it (World less every named
 * destination), that month and in each of the ENTRY_PRIOR_MONTHS before; a
 * line with any of those months not read, or with no weight, is not worded.
 * The entry is returned only when a line carries its signature — dollars per
 * kilogram that month at least ENTRY_SIGNATURE times the median of the months
 * before — so a month Korea Customs restates drops it, letter and words.
 * Nothing is adjusted: the figures are the stored ones, and the entry stays in
 * every sum.
 */
export function residualEntries(idx: Index): EntryMark[] {
  const out: EntryMark[] = [];
  for (const e of RESIDUAL_ENTRIES) {
    const before = periodRange(addMonths(e.period, -ENTRY_PRIOR_MONTHS), addMonths(e.period, -1));
    const rows = e.lines.flatMap((hs10) => {
      const now = residualCell(idx, hs10, e.period);
      const prior = before.map((p) => residualCell(idx, hs10, p));
      if (!now || !(now.kg > 0) || prior.some((c) => !c || !(c.kg > 0))) return [];
      const perKgs = prior.map((c) => c!.value / c!.kg);
      const perKg = now.value / now.kg;
      return [{ hs10, value: now.value, perKg, lo: Math.min(...perKgs), hi: Math.max(...perKgs), ratio: perKg / median(perKgs) }];
    });
    if (!rows.some((r) => r.ratio >= ENTRY_SIGNATURE)) continue;
    // "$29.8–33.7/kg": one unit for the range.
    const range = (lo: number, hi: number) => (formatPerKg(lo) === formatPerKg(hi) ? formatPerKg(lo) : `${formatPerKg(lo).replace("/kg", "")}–${formatPerKg(hi).slice(1)}`);
    const and = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
    const one = rows.length === 1;
    const text =
      `${monthLabel(e.period)}: ${and(rows.map((r) => `${lineName(r.hs10)} (${r.hs10})`))} to ${e.partnerName}, inside Rest of world. ` +
      `Rest of world under ${one ? "that line" : "those lines"}: ${and(rows.map((r) => `${formatUsd(r.value)} at ${formatPerKg(r.perKg)}`))}, ` +
      `against ${and(rows.map((r) => range(r.lo, r.hi)))} in the ${ENTRY_PRIOR_MONTHS} months before.`;
    out.push({ id: e.id, letter: e.letter, period: e.period, partner: e.partner, lines: [...e.lines], text, source: e.source });
  }
  return out;
}

function seriesFor(idx: Index, periods: Period[], key: SeriesKey, codes: string[]): CellSeries {
  if (key === "ROW") return restOfWorldSeries(idx, periods, codes);
  if (key === "WORLD") return destinationSeries(idx, periods, codes, () => [WORLD]);
  const region = REGIONS.find((r) => r.key === key)!;
  return withHeldFrom(destinationSeries(idx, periods, codes, (p) => membersAt(region, p), compositionChanges(region)), region.members.map((m) => m.iso2));
}

/** `s` with `heldFrom` set when any of `iso2s` is a late-read destination's (its R mark then names that release, never an earlier one). */
function withHeldFrom(s: CellSeries, iso2s: string[]): CellSeries {
  const floor = lateReadFloor(iso2s);
  if (floor) s.heldFrom = floor;
  return s;
}

const SERIES_ORDER: SeriesKey[] = ["WORLD", ...REGIONS.map((r) => r.key), "ROW"];

/** A sum of separately read destinations: Rest of world and every bloc of more than one country. */
export function isSumOfDestinations(key: SeriesKey): boolean {
  if (key === "ROW") return true;
  if (key === "WORLD") return false;
  return (REGIONS.find((r) => r.key === key)?.members.length ?? 0) > 1;
}

/**
 * How Rest of world and the blocs take their R mark (tradeCycle.ts):
 *  · "none"    — no complete release cycle in the run log: no R on any of them;
 *  · "latest"  — the newest cycle is complete: the latest figures ARE that
 *                cycle's, so `settled` is not needed;
 *  · "settled" — a newer cycle is part-read: in its re-read months each sum
 *                is also read from `idx`, the cells as they stood at the end
 *                of the last complete cycle, and a month whose figure has
 *                moved since carries no R until the cycle completes (null
 *                `idx`, not readable: no month of the window carries one).
 */
type SettleMode = { mode: "none" } | { mode: "latest" } | { mode: "settled"; months: Period[]; idx: Index | null };

/** Sets `s.settled` for a sum of destinations under `settle` (see SettleMode). */
function settle(s: CellSeries, periods: Period[], key: SeriesKey, codes: string[], m: SettleMode): CellSeries {
  if (m.mode === "latest" || !isSumOfDestinations(key)) return s;
  if (m.mode === "none") {
    for (const k of Object.keys(s.first ?? {})) setSparse(s, "settled", Number(k), null);
    return s;
  }
  const at = new Map(periods.map((p, i) => [p, i]));
  const asOf = m.idx ? seriesFor(m.idx, m.months, key, codes) : null;
  m.months.forEach((p, j) => {
    const i = at.get(p);
    if (i == null || s.value[i] == null) return;
    const v = asOf?.value[j] ?? null;
    if (v !== s.value[i]) setSparse(s, "settled", i, v);
  });
  return s;
}

function basisCube(idx: Index, periods: Period[], basis: BasisKey, m: SettleMode = { mode: "latest" }): BasisCube {
  const def = BASES[basis];
  const allCodes = def.buckets.flatMap((b) => b.codes);
  const series = {} as BasisCube["series"];
  for (const key of SERIES_ORDER) {
    const row: Partial<Record<BucketOrTotal, CellSeries>> = {};
    for (const b of def.buckets) row[b.key] = settle(seriesFor(idx, periods, key, b.codes), periods, key, b.codes, m);
    row.total = settle(seriesFor(idx, periods, key, allCodes), periods, key, allCodes, m);
    series[key] = row;
  }
  return {
    key: basis,
    label: def.label,
    note: def.note,
    inferred: def.inferred,
    buckets: def.buckets.map((b) => ({
      key: b.key,
      label: b.label,
      tooltip: b.tooltip,
      codes: b.codes.map((c) => {
        const l = lineOf(c)!;
        return { hs10: c, titleKo: l.titleKo, titleEn: l.titleEn };
      }),
    })),
    series,
  };
}

function deviceCube(idx: Index, periods: Period[], m: SettleMode = { mode: "latest" }): DeviceCube {
  const codes = [DEVICE_LINE.hs10];
  const series = {} as Record<SeriesKey, CellSeries>;
  for (const key of SERIES_ORDER) series[key] = settle(seriesFor(idx, periods, key, codes), periods, key, codes, m);
  const partners: Record<string, CellSeries> = {};
  for (const iso2 of NAMED_PARTNERS) partners[iso2] = withHeldFrom(destinationSeries(idx, periods, codes, () => [iso2]), [iso2]);
  return { hs10: DEVICE_LINE.hs10, ...DEVICE_PANEL, series, partners };
}

function countryCube(idx: Index, periods: Period[]): CountryCube {
  const countries = COUNTRY_CUBE_PARTNERS.map((iso2) => ({ iso2, name: partnerName(iso2) }));
  const basisSet = {} as CountryCube["basisSet"];
  const values: CountryCube["values"] = {};
  const breaks: CountryCube["breaks"] = {};
  const allKey = [...BASES.all.buckets.flatMap((x) => x.codes)].sort().join(",");
  for (const b of BASIS_KEYS) {
    const codes = BASES[b].buckets.flatMap((x) => x.codes);
    const set = [...codes].sort().join(",") === allKey ? "all" : b;
    basisSet[b] = set;
    if (values[set]) continue;
    values[set] = {};
    for (const c of countries) {
      const s = destinationSeries(idx, periods, codes, () => [c.iso2]);
      values[set][c.iso2] = s.value;
      breaks[set] = s.breaks ?? [];
    }
  }
  return { countries, basisSet, values, breaks };
}

/**
 * THE BOARD MONTH: the newest month in which World AND every named partner is
 * read for every cosmetics line and the device line. It is the one "latest
 * month" every surface uses — the Exports axis ends there, the header says
 * "through" it, the Companies quarter not yet filed and the 10-year running point
 * stop at it — so no two surfaces disagree about which month is latest.
 *
 * WHY NOT WORLD ALONE. Every release cycle from the 15th, the World total
 * lands a day to three before the ~60 partners behind it. A World-only latest
 * month put a month on the board whose destinations were not read yet, and
 * every surface filled with figures it could not complete. Ending at the board
 * month means the newest month on the axis is always read in full; a hole in
 * an older month stays a plain gap.
 */
export function boardMonth(idx: Index, regions: Region[] = REGIONS): Period | null {
  const months = [...(idx.get(WORLD)?.keys() ?? [])].sort().reverse();
  const codes = [...COSMETICS_CODES, DEVICE_LINE.hs10];
  for (const p of months) {
    const members = [WORLD, ...namedPartnersAt(p, regions)];
    const sum = sumMembers(idx, members, codes, p);
    if (sum && sum.read === sum.of) return p;
  }
  return null;
}

/** `boardMonth` from raw cells. */
export function boardMonthOf(cells: TradeCell[]): Period | null {
  return boardMonth(indexCells(cells));
}

export interface BuildInput {
  cells: TradeCell[];
  runs: TradeRunRow[];
  now: Date;
  keyConfigured: boolean;
  source: "banked" | "fixture";
  windowMonths?: number;
  /** The oldest month the caller read. The axis never starts before it: a
   *  month that was not read must not render as a month of unread members. */
  since?: Period;
  /**
   * While a release cycle is part-read (releaseCycleState(runs).pending): the
   * cells of its re-read months as they stood at the end of the last complete
   * cycle — companyFold `cellsAsOf` over their vintages, as of the cycle's
   * `asOf` day (null when there is none). A month of Rest of
   * world or a bloc that has moved since carries no R until the cycle
   * completes; one that has not keeps its mark. Absent or null then: no R on
   * them in those months — never one from a half-read sum.
   */
  settledCells?: TradeCell[] | null;
  /** The figures first seen on the last monthly-cycle run's day, in its cycle's
   *  re-read months — for the feed line's breakdown (storedByKind). */
  storedRows?: TradeVintage[] | null;
}

/**
 * The settle mode for the run log and the cells the caller read (see SettleMode).
 *
 * A RUN WITH NO ROW. A run stores its figures as it goes and writes its run
 * row last (tradeRefresh `finish`): one stopped at the function's time limit,
 * or whose row write failed, has stored a newer cycle's figures the log does
 * not show. World is read first, so a World month newer than the complete
 * cycle's, with nothing pending in the log, is such a run: its cycle's months
 * are held as part-read with nothing to compare them with — no R on a sum
 * there — until a run row names the cycle.
 */
function settleMode(runs: TradeRunRow[], settledCells: TradeCell[] | null | undefined, idx: Index): SettleMode {
  const c = releaseCycleState(runs);
  if (!c.complete) return { mode: "none" };
  if (c.pending) return { mode: "settled", months: c.pending.window, idx: settledCells ? indexCells(settledCells) : null };
  const world = [...(idx.get(WORLD)?.keys() ?? [])].sort().at(-1);
  if (world && world > c.complete.month) return { mode: "settled", months: cycleWindow(world), idx: null };
  return { mode: "latest" };
}

export function buildTradePayload(input: BuildInput): TradePayload {
  const idx = indexCells(input.cells);
  const m = settleMode(input.runs, input.settledCells, idx);
  // The axis ends at the board month: a month whose destinations are not all
  // read yet is not on the board at all, so the newest month shown is complete.
  const latestBanked = boardMonth(idx);
  const end = latestBanked;
  const months = Math.min(MAX_WINDOW_MONTHS, Math.max(13, input.windowMonths ?? DEFAULT_WINDOW_MONTHS));
  let first = end ? addMonths(end, -(months - 1)) : null;
  if (first && input.since && first < input.since) first = input.since;
  const periods = end && first && first <= end ? periodRange(first, end) : [];

  const bases = {} as Record<BasisKey, BasisCube>;
  const tiles = {} as Record<BasisKey, Tiles | null>;
  for (const b of BASIS_KEYS) {
    bases[b] = basisCube(idx, periods, b, m);
    tiles[b] = tilesFor(bases[b].series.WORLD.total!, periods);
  }

  const status = tradeStatus({ latestBanked, runs: input.runs, now: input.now, keyConfigured: input.keyConfigured, source: input.source });
  return {
    source: input.source,
    banner: input.source === "fixture" ? SAMPLE_BANNER : null,
    status,
    periods,
    bases,
    devices: deviceCube(idx, periods, m),
    countries: countryCube(idx, periods),
    destinations: [
      { key: "WORLD", label: WORLD_SERIES.label, members: [] },
      ...REGIONS.map((r) => ({ key: r.key, label: r.label, note: r.note, members: r.members.map((m) => ({ iso2: m.iso2, name: m.name })) })),
      { key: "ROW", label: REST_OF_WORLD.label, note: REST_OF_WORLD.note, members: [] },
    ],
    tiles,
    entries: residualEntries(idx),
    lastRunStored: status.lastRun && input.storedRows ? storedByKind(status.lastRun, input.storedRows, input.cells) : null,
  };
}

// ─── Status ─────────────────────────────────────────────────────────────────

/** "29 Sep 10:10 KST" from an ISO timestamp. */
export function kstStamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const k = new Date(d.getTime() + 9 * 3_600_000);
  const hh = String(k.getUTCHours()).padStart(2, "0");
  const mm = String(k.getUTCMinutes()).padStart(2, "0");
  return `${dayMonthLabel(kstDate(d).iso)} ${hh}:${mm} KST`;
}

/**
 * What the header says about freshness. The distinction the board exists to
 * keep: a month KCS has NOT PUBLISHED yet ("Aug not yet published, checked
 * …") is not a month we FAILED to fetch ("Aug check failed …"), and neither
 * is a month nobody has checked since it fell due.
 */
export function tradeStatus(a: {
  latestBanked: Period | null;
  runs: TradeRunRow[];
  now: Date;
  keyConfigured: boolean;
  source: "banked" | "fixture";
}): TradeStatus {
  const expected = expectedLatest(a.now);
  // The newest run of the MONTHLY CYCLE. A history fill (a backfill with an
  // --until before the newest published month, tradeRefresh.ts) writes its
  // run row with no expected month; it says nothing about this month's
  // release, and taken as the last run it would read as "not checked since"
  // on a feed the cron had checked that morning.
  const lastRun = a.runs.find((r) => r.expectedPeriod != null) ?? a.runs[0] ?? null;
  const next = a.latestBanked ? nextRelease(a.latestBanked, a.now) : null;
  const header = a.latestBanked
    ? `Korea Customs · FOB USD · monthly · through ${monthLabel(a.latestBanked)} · ${
        next!.overdue ? `${shortMonth(next!.period)} due ≈ ${dayMonthLabel(next!.approxDate)}` : `next ≈ ${dayMonthLabel(next!.approxDate)}`
      }`
    : "Korea Customs · FOB USD · monthly";
  const base = { keyConfigured: a.keyConfigured, expectedLatest: expected, latestBanked: a.latestBanked, next, header, lastRun };
  const exp = monthLabel(expected);

  if (a.source === "fixture") {
    return { ...base, state: "fixture", message: `${SAMPLE_BANNER}. Synthetic series for local development — the live feed is not connected.` };
  }
  if (!a.latestBanked) {
    if (!a.keyConfigured) return { ...base, state: "not_connected", message: "Export feed not connected yet — waiting for the data.go.kr key." };
    if (lastRun?.status === "error") {
      return { ...base, state: "fetch_failed", message: `No months stored yet — the last attempt failed (${kstStamp(lastRun.ranAt)}): ${lastRun.note ?? "no detail"}.` };
    }
    // The npm command is an operator's hint; the public site states the
    // condition only (a reader cannot run the backfill).
    return {
      ...base,
      state: "empty",
      message:
        process.env.NODE_ENV === "production"
          ? "No months loaded yet."
          : "No months stored yet — run the backfill (npm run backfill:kb-trade) or wait for the next scheduled run.",
    };
  }
  const left = (r: TradeRunRow) => `last run ${kstStamp(r.ranAt)}: ${r.failed} failed, ${r.requested - r.ok - r.failed} left for the next run`;
  if (a.latestBanked >= expected) {
    // `latestBanked` is the board month — World and every named partner read —
    // so reaching the expected month means the cycle is banked in full. A
    // partial run for it can only be the device or a revision pass.
    if (lastRun && lastRun.expectedPeriod === expected && lastRun.status === "partial") {
      return { ...base, state: "partial", message: `${exp} is read for every destination; the last run left calls for the next one (${left(lastRun)}).` };
    }
    return { ...base, state: "current", message: `Through ${monthLabel(a.latestBanked)}.` };
  }

  // Behind the release calendar. Which kind of behind?
  if (!a.keyConfigured) {
    return { ...base, state: "not_connected", message: `Through ${monthLabel(a.latestBanked)}; the export feed is not connected (no data.go.kr key), so ${exp} will not arrive.` };
  }
  const checked = lastRun && lastRun.expectedPeriod === expected ? lastRun : null;
  if (!checked) {
    // RELEASE MORNING IS NOT STALE. From midnight KST on the 15th the month is
    // expected, but the first scheduled run is at 10:10 KST that day; until it
    // has had time to write its row nobody COULD have checked, and an amber
    // "not checked" on every release morning would teach readers to ignore
    // amber. Neutral until then; stale (a caution) only after a scheduled run
    // should have happened and left no row.
    if (a.now.getTime() < firstCheckDue(expected)) {
      return {
        ...base,
        state: "awaiting_release",
        message: `${exp} due ≈ ${dayMonthLabel(releaseDateOf(expected))}; the first scheduled check is at ${CHECK_TIME_KST} KST that day.`,
      };
    }
    return { ...base, state: "stale", message: `${exp} was due ≈ ${dayMonthLabel(releaseDateOf(expected))} and has not been checked since.` };
  }
  if (checked.status === "error" || checked.status === "not_configured") {
    return { ...base, state: "fetch_failed", message: `${exp} check failed (${kstStamp(checked.ranAt)})${checked.note ? `: ${checked.note}` : ""}.` };
  }
  if (checked.newestPeriod != null && checked.newestPeriod < expected) {
    return { ...base, state: "awaiting_release", message: `${exp} not yet published by Korea Customs (checked ${kstStamp(checked.ranAt)}).` };
  }
  return { ...base, state: "partial", message: `${exp} is published but not fully read yet (${left(checked)}).` };
}

// ─── Layer 2: transforms of one monthly series ──────────────────────────────

export interface WindowValue {
  value: number | null;
  kg: number | null;
  first: number | null;
  /** Dollars in `value` with no weight behind them (CellSeries.unweighed summed); null with `value`. */
  unweighed: number | null;
  /** Months in the window that have a value. */
  months: number;
  len: number;
  /** The worst member coverage in the window, when some member was unread. */
  missing?: [number, number];
}

/** Sum of the `len` months ending at `end`. Null unless every month is shown. */
export function windowSum(s: CellSeries, end: number, len: number): WindowValue {
  const out: WindowValue = { value: null, kg: null, first: null, unweighed: null, months: 0, len };
  if (end < 0 || end - len + 1 < 0 || end >= s.value.length) return out;
  let v = 0;
  let k = 0;
  let f = 0;
  let u = 0;
  let complete = true;
  for (let i = end - len + 1; i <= end; i++) {
    const m = s.missing?.[i];
    if (m && (!out.missing || m[0] / m[1] < out.missing[0] / out.missing[1])) out.missing = m;
    const x = s.value[i];
    if (x == null) {
      complete = false;
      continue;
    }
    out.months += 1;
    v += x;
    k += s.kg[i] ?? 0;
    f += s.first?.[i] ?? x;
    u += s.unweighed?.[i] ?? 0;
  }
  if (!complete) return out;
  return { ...out, value: v, kg: k, first: f, unweighed: u };
}

export interface Comparison {
  value: number | null;
  prior: number | null;
  /** Fractional change (0.12 = +12%), or null. */
  pct: number | null;
  /** The prior base averages under SMALL_BASE_USD a month — value shown, % withheld. */
  smallBase: boolean;
  /** The two windows straddle a definition change, or the earlier one starts before it settled — % withheld. */
  broken: boolean;
}

/**
 * Whether a change whose earlier window starts at `from` and whose window ends
 * at `to` crosses one of the series' definition changes before it settled:
 * the earlier window starts before the change's settled month (settledFrom —
 * Jan 2022 for a series holding one side of the Oct 2019 sheet-mask split,
 * the change itself otherwise) and the window reaches the change.
 */
function unsettled(s: CellSeries, from: Period, to: Period): boolean {
  return !!s.breaks?.some((b) => from < settledFrom(b) && b <= to);
}

/** The window of `len` months ending at `end` against the same window `lag` months earlier. */
export function compare(s: CellSeries, periods: Period[], end: number, len: number, lag: number): Comparison {
  const cur = windowSum(s, end, len);
  const prior = windowSum(s, end - lag, len);
  const out: Comparison = { value: cur.value, prior: prior.value, pct: null, smallBase: false, broken: false };
  const priorStart = end - lag - len + 1;
  if (priorStart >= 0 && unsettled(s, periods[priorStart], periods[end])) {
    out.broken = true;
    return out;
  }
  if (cur.value == null || prior.value == null) return out;
  if (prior.value / len < SMALL_BASE_USD) {
    out.smallBase = true;
    return out;
  }
  out.pct = cur.value / prior.value - 1;
  return out;
}

/** Unit value, $ per kg, for a window. Null without weight. */
export function perKg(w: { value: number | null; kg: number | null }): number | null {
  return w.value != null && w.kg != null && w.kg > 0 ? w.value / w.kg : null;
}

/** Change in $/kg between the two windows, under the same guards as value. */
export function comparePerKg(s: CellSeries, periods: Period[], end: number, len: number, lag: number): number | null {
  const c = compare(s, periods, end, len, lag);
  if (c.pct == null) return null;
  const a = perKg(windowSum(s, end, len));
  const b = perKg(windowSum(s, end - lag, len));
  return a != null && b != null && b > 0 ? a / b - 1 : null;
}

export interface Revision {
  /** The earliest figure the store holds for the month, dollars: Korea Customs' figure at `release`. */
  first: number;
  /** The latest figure, the one drawn. */
  latest: number;
  /** latest − first, dollars. */
  delta: number;
  /** latest ÷ first − 1; null when the first figure was zero. */
  pct: number | null;
  /** The month's YoY on its first figure — its YoY at `release` (see revisionAt); null where no YoY is shown. */
  firstYoY: number | null;
  /** The month's YoY on `latest`, the one drawn; null where no YoY is shown. */
  latestYoY: number | null;
  /** The release that printed `first` ("2026-09" = Korea Customs' mid-Sep 2026 release): the month's own first release only from Aug 2026, or from a late-read destination's first release (releaseHeld). */
  release: Period;
}

/**
 * The release whose figure is the earliest the store holds for `period`: its
 * own first release (the month after), or the release the initial load read —
 * or, for a destination read later (`heldFrom`, its `firstRead.release`), that
 * release, whichever is latest.
 */
export function releaseHeld(period: Period, heldFrom?: Period): Period {
  const own = addMonths(period, 1);
  const floor = heldFrom && heldFrom > EARLIEST_RELEASE_HELD ? heldFrom : EARLIEST_RELEASE_HELD;
  return own > floor ? own : floor;
}

/**
 * Whether month `period` of Rest of world subtracts a destination whose
 * earliest figure for it is from a later release than World's (`regions`, the
 * ones subtracted, with a `firstRead.release` after `releaseHeld(period)`).
 */
function lateReadApart(period: Period, regions: Region[]): boolean {
  const held = releaseHeld(period);
  return regions.some((r) => r.firstRead != null && r.firstRead.release > held);
}

/** The latest `firstRead.release` among the regions that count `iso2s` (undefined when none was read late). */
function lateReadFloor(iso2s: string[]): Period | undefined {
  let floor: Period | undefined;
  for (const r of LATE_READ) if (r.members.some((m) => iso2s.includes(m.iso2)) && (!floor || r.firstRead.release > floor)) floor = r.firstRead.release;
  return floor;
}

/** Whether month `i` of a sum is part-read — moved by a cycle not yet complete, or not readable (CellSeries.settled). */
function partRead(s: CellSeries, i: number): boolean {
  return !!s.settled && i in s.settled;
}

/** A one-month YoY of `cur` on `prior`, under compare's guards (definition break, small base). */
function yoyOf(s: CellSeries, periods: Period[], i: number, cur: number | null, prior: number | null): number | null {
  if (cur == null || prior == null || i - 12 < 0) return null;
  if (unsettled(s, periods[i - 12], periods[i])) return null;
  if (prior < SMALL_BASE_USD) return null;
  return cur / prior - 1;
}

/**
 * Month `i`'s R mark: its value now against the earliest figure the store
 * holds, when the change is material (see REVISION_FLAG) — or null.
 *
 * MONTHLY ONLY. A quarter or a year is a sum of months, and no release ever
 * printed that sum, so it has no first figure to be revised from.
 *
 * PART-READ SUMS. A month of Rest of world or a bloc that a cycle not yet
 * complete has moved carries no mark (CellSeries.settled): omitted, not
 * measured on a figure other than the one drawn.
 *
 * THE YoY TEST. The month's YoY on its first figure and on its latest share
 * one base: the year-earlier month as it stands now. That base is never
 * re-read after the release that printed month `i`'s first figure — its own
 * first release re-read the twelve months before it, the last time the base
 * is in a re-read window, and the initial load (EARLIEST_RELEASE_HELD) read
 * every older month once — so the first figure's YoY is the YoY at that
 * release. A base a part-read cycle has moved gives no YoY test.
 */
export function revisionAt(s: CellSeries, periods: Period[], i: number): Revision | null {
  if (partRead(s, i)) return null;
  const latest = s.value[i];
  if (latest == null) return null;
  const first = s.first?.[i] ?? latest;
  const delta = latest - first;
  if (delta === 0) return null;
  const pct = first > 0 ? latest / first - 1 : null;
  const base = i - 12 >= 0 && !partRead(s, i - 12) ? (s.value[i - 12] ?? null) : null;
  const firstYoY = yoyOf(s, periods, i, first, base);
  const latestYoY = yoyOf(s, periods, i, latest, base);
  const material = (pct == null || overRevisionBar(pct)) && Math.abs(delta) >= REVISION_MIN_USD;
  const flipped = firstYoY != null && latestYoY != null && movementOf(firstYoY) !== movementOf(latestYoY);
  if (!material && !flipped) return null;
  return { first, latest, delta, pct, firstYoY, latestYoY, release: releaseHeld(periods[i], s.heldFrom) };
}

/**
 * The festival's two months combined, this year against last — the YoY a
 * calendar shift cannot move. Null until both months are shown.
 */
export function pairYoY(s: CellSeries, periods: Period[], shift: CalendarShift): Comparison | null {
  const i = periods.indexOf(shift.pair[1]);
  if (i < 0 || periods[i - 1] !== shift.pair[0]) return null;
  return compare(s, periods, i, 2, 12);
}

export interface MonthMetrics {
  period: Period;
  index: number;
  value: number | null;
  kg: number | null;
  perKg: number | null;
  missing?: [number, number];
  note?: string;
  mom: Comparison;
  yoy: Comparison;
  /** YoY of the 3-month sum (≡ of the 3-month average). */
  yoy3mma: Comparison;
  perKgYoY: number | null;
  revised: Revision | null;
  shift: CalendarShift | null;
  /** Present when shifted: the two-month combined YoY (null until both months are out). */
  pairYoY: Comparison | null;
}

export function monthMetrics(s: CellSeries, periods: Period[], i: number): MonthMetrics {
  const shift = periods[i] ? calendarShift(periods[i], 1) : null;
  return {
    period: periods[i],
    index: i,
    value: s.value[i] ?? null,
    kg: s.kg[i] ?? null,
    perKg: perKg({ value: s.value[i] ?? null, kg: s.kg[i] ?? null }),
    missing: s.missing?.[i],
    note: s.notes?.[i],
    mom: compare(s, periods, i, 1, 1),
    yoy: compare(s, periods, i, 1, 12),
    yoy3mma: compare(s, periods, i, 3, 12),
    perKgYoY: comparePerKg(s, periods, i, 1, 12),
    revised: revisionAt(s, periods, i),
    shift,
    pairYoY: shift ? pairYoY(s, periods, shift) : null,
  };
}

/**
 * Raw MoM is mostly seasonality, so it is only ever shown against this band:
 * the min-max of the same calendar month's MoM over up to `years` prior years.
 * Null with fewer than three prior years — two points are not a band.
 * `minAt` / `maxAt`: the month each end is the MoM of (the newest, on a tie),
 * so a view can letter an end by the two months it reads.
 */
export interface MomBandRead {
  min: number;
  max: number;
  n: number;
  minAt: Period;
  maxAt: Period;
}

export function momBand(s: CellSeries, periods: Period[], i: number, years = 5): MomBandRead | null {
  const xs: { pct: number; at: Period }[] = [];
  for (let y = 1; y <= years; y++) {
    const pct = compare(s, periods, i - 12 * y, 1, 1).pct;
    if (pct != null) xs.push({ pct, at: periods[i - 12 * y] });
  }
  if (xs.length < 3) return null;
  const lo = xs.reduce((a, b) => (b.pct < a.pct ? b : a));
  const hi = xs.reduce((a, b) => (b.pct > a.pct ? b : a));
  return { min: lo.pct, max: hi.pct, n: xs.length, minAt: lo.at, maxAt: hi.at };
}

/** Index of the newest month with a value, or -1. */
export function lastShown(s: CellSeries): number {
  for (let i = s.value.length - 1; i >= 0; i--) if (s.value[i] != null) return i;
  return -1;
}

export interface Qtd {
  /** "2026-Q3". */
  quarter: string;
  /** Months of the quarter in (1-3): "n of 3 months". */
  months: number;
  of: 3;
  comparison: Comparison;
  shift: CalendarShift | null;
}

/** Quarter-to-date at month `i`: the quarter's months so far against the same months last year. */
export function qtdAt(s: CellSeries, periods: Period[], i: number): Qtd {
  const months = ((periodMonth(periods[i]) - 1) % 3) + 1;
  return {
    quarter: quarterKey(periods[i]),
    months,
    of: 3,
    comparison: compare(s, periods, i, months, 12),
    shift: calendarShift(periods[i], months),
  };
}

export interface Tiles {
  latest: MonthMetrics;
  qtd: Qtd;
  ytd: Comparison & { months: number };
  t12m: Comparison;
}

/** The headline tiles for a series, at its newest shown month. */
export function tilesFor(s: CellSeries, periods: Period[]): Tiles | null {
  const i = lastShown(s);
  if (i < 0) return null;
  const ytdMonths = periodMonth(periods[i]);
  return {
    latest: monthMetrics(s, periods, i),
    qtd: qtdAt(s, periods, i),
    ytd: { ...compare(s, periods, i, ytdMonths, 12), months: ytdMonths },
    t12m: compare(s, periods, i, 12, 12),
  };
}

// ─── Views ──────────────────────────────────────────────────────────────────

export type View = "monthly" | "quarterly" | "annual";

export interface ViewPoint {
  /** "2026-08", "2026-Q3" or "2026". */
  key: string;
  label: string;
  end: number;
  /** Months in a full period: 1, 3 or 12. */
  len: number;
  /** Months of the period with a value — "Q3: 2 of 3 months". */
  months: number;
  complete: boolean;
  value: number | null;
  kg: number | null;
  perKg: number | null;
  yoy: Comparison;
  /** Against the previous period: MoM or QoQ. Null for annual (that is YoY). */
  pop: Comparison | null;
  shift: CalendarShift | null;
  /** The R mark — monthly view only (revisionAt). */
  revised: Revision | null;
  missing?: [number, number];
}

/**
 * The series at a view. Each quarter or year is the sum of its months, and a
 * point exists only for a period that has closed on the axis: the one still in
 * progress is not a point at all (a short bar would read as a collapse, and a
 * "2 of 3" slot is a placeholder, not a figure). A quarter or year that began
 * before the axis is left out. A closed period with a month not shown carries
 * no value — a plain gap.
 */
export function viewPoints(s: CellSeries, periods: Period[], view: View): ViewPoint[] {
  const out: ViewPoint[] = [];
  /** `span` = months of the period inside the axis (fewer than `len` only for
   *  the trailing period). */
  const point = (end: number, len: number, key: string, label: string, span: number): ViewPoint => {
    const w = windowSum(s, end, span);
    const complete = span === len && w.value != null;
    return {
      key,
      label,
      end,
      len,
      months: w.months,
      complete,
      value: complete ? w.value : null,
      kg: complete ? w.kg : null,
      perKg: complete ? perKg(w) : null,
      yoy: complete ? compare(s, periods, end, len, 12) : { value: null, prior: null, pct: null, smallBase: false, broken: false },
      pop: view === "annual" ? null : complete ? compare(s, periods, end, len, len) : null,
      shift: calendarShift(periods[end], span),
      // Monthly only: a quarter or a year is a sum no release printed (revisionAt).
      revised: complete && view === "monthly" ? revisionAt(s, periods, end) : null,
      missing: w.missing,
    };
  };
  if (view === "monthly") {
    periods.forEach((p, i) => out.push(point(i, 1, p, monthLabel(p), 1)));
    return out;
  }
  const len = view === "quarterly" ? 3 : 12;
  const closes = (p: Period) => (view === "quarterly" ? endsQuarter(p) : periodMonth(p) === 12);
  periods.forEach((p, i) => {
    if (!closes(p)) return;
    if (i - len + 1 < 0) return;
    const key = view === "quarterly" ? quarterKey(p) : String(periodYear(p));
    out.push(point(i, len, key, key, len));
  });
  return out;
}

// ─── Grid, shares, overlays ─────────────────────────────────────────────────

export type Movement = "up" | "down" | "flat";

/** The grid's tint: movement only. */
export function movementOf(pct: number | null): Movement | null {
  if (pct == null) return null;
  if (pct > FLAT_YOY) return "up";
  if (pct < -FLAT_YOY) return "down";
  return "flat";
}

export interface GridWindow {
  end: number;
  len: number;
  label: string;
}

/**
 * The window the grid shows at a view: the newest month, complete quarter or
 * complete year of the World total — or year-to-date.
 */
export function gridWindow(world: CellSeries, periods: Period[], view: View | "ytd"): GridWindow | null {
  const last = lastShown(world);
  if (last < 0) return null;
  if (view === "monthly") return { end: last, len: 1, label: monthLabel(periods[last]) };
  if (view === "ytd") {
    const len = periodMonth(periods[last]);
    return { end: last, len, label: `${periodYear(periods[last])} YTD (Jan-${shortMonth(periods[last])})` };
  }
  const len = view === "quarterly" ? 3 : 12;
  for (let i = last; i >= len - 1; i--) {
    const closes = view === "quarterly" ? endsQuarter(periods[i]) : periodMonth(periods[i]) === 12;
    if (closes && windowSum(world, i, len).value != null) {
      return { end: i, len, label: view === "quarterly" ? quarterKey(periods[i]) : String(periodYear(periods[i])) };
    }
  }
  return null;
}

export interface GridCell {
  destination: SeriesKey;
  bucket: BucketOrTotal;
  value: number | null;
  yoy: Comparison;
  movement: Movement | null;
  bold: boolean;
  missing?: [number, number];
  note?: string;
  /** The bucket's lines did not exist yet in (part of) the window. */
  notDefined: boolean;
}

/** Destination × bucket at one window: value and YoY together; tint and weight derived. */
export function gridAt(cube: BasisCube, periods: Period[], w: GridWindow): GridCell[] {
  const out: GridCell[] = [];
  const cols: BucketOrTotal[] = [...cube.buckets.map((b) => b.key), "total"];
  for (const dest of SERIES_ORDER) {
    for (const bucket of cols) {
      const s = cube.series[dest]?.[bucket];
      if (!s) continue;
      const win = windowSum(s, w.end, w.len);
      const yoy = compare(s, periods, w.end, w.len, 12);
      out.push({
        destination: dest,
        bucket,
        value: win.value,
        yoy,
        movement: movementOf(yoy.pct),
        bold: yoy.pct != null && Math.abs(yoy.pct) >= BOLD_YOY,
        missing: win.missing,
        note: s.notes?.[w.end],
        notDefined: !!s.undefinedBefore && periods[w.end - w.len + 1] < s.undefinedBefore,
      });
    }
  }
  return out;
}

export interface Share {
  share: number | null;
  prior: number | null;
  /** Change in percentage points against a year earlier. */
  pp: number | null;
}

/** A destination's share of World over the `len` months ending at `end`, and its change in pp over a year. */
export function shareAt(dest: CellSeries, world: CellSeries, end: number, len = 12): Share {
  const one = (e: number) => {
    const a = windowSum(dest, e, len).value;
    const b = windowSum(world, e, len).value;
    return a != null && b != null && b > 0 ? a / b : null;
  };
  const share = one(end);
  const prior = one(end - 12);
  return { share, prior, pp: share != null && prior != null ? (share - prior) * 100 : null };
}

/**
 * Share of World by destination as small multiples — trailing-12-month shares
 * by default, so one lumpy month does not read as a shift. The US-China
 * crossover is the story this exists to show; stacked areas would need a hue
 * per destination, which this board does not spend.
 *
 * Only the destinations the cube carries: a payload built before a
 * destination was added (a cached response meeting newer page code) has no
 * series for it, and that destination is left out rather than read — as
 * `gridAt` does.
 */
export function mixShift(cube: BasisCube, periods: Period[], bucket: BucketOrTotal = "total", len = 12): { key: SeriesKey; share: (number | null)[] }[] {
  const world = cube.series.WORLD?.[bucket];
  if (!world) return [];
  return SERIES_ORDER.filter((k) => k !== "WORLD").flatMap((key) => {
    const s = cube.series[key]?.[bucket];
    return s ? [{ key, share: periods.map((_, i) => shareAt(s, world, i, len).share) }] : [];
  });
}

/**
 * The seasonal overlay: one Jan-Dec line per calendar year, newest last, for
 * up to `years` years. The UI draws past years on a grey lightness ramp and
 * the current year in the text colour — never a hue per year.
 */
export function seasonal(s: CellSeries, periods: Period[], years = 6): { year: number; values: (number | null)[]; current: boolean }[] {
  if (!periods.length) return [];
  const lastYear = periodYear(periods[periods.length - 1]);
  const out: { year: number; values: (number | null)[]; current: boolean }[] = [];
  for (let y = lastYear - years + 1; y <= lastYear; y++) {
    const values = Array.from({ length: 12 }, (_, m) => {
      const i = periods.indexOf(`${y}-${String(m + 1).padStart(2, "0")}`);
      return i < 0 ? null : s.value[i];
    });
    if (values.some((v) => v != null)) out.push({ year: y, values, current: y === lastYear });
  }
  return out;
}

export interface Destination {
  iso2: string;
  name: string;
  comparison: Comparison;
  share: number | null;
  /** The value is complete but some month of the year-earlier window was not
   *  read, so there is no YoY — the reason, which the UI shows in amber. */
  priorUnread: boolean;
}

/** A named country that was not read for some month of the window. */
export interface UnreadDestination {
  iso2: string;
  name: string;
  /** The months of the window it was not read for, oldest first. */
  months: Period[];
}

export interface TopDestinations {
  /** Countries read for every month of the window, largest first, at most `n`. */
  ranked: Destination[];
  /** Countries NOT read for some month of the window — never ranked. */
  unread: UnreadDestination[];
}

/**
 * Top destinations of the device line over a rolling window, by country.
 * Only the named countries are read, so a large market outside them shows up
 * in Rest of world, not here — the UI says so beside the list.
 *
 * AN UNREAD COUNTRY IS RETURNED, NOT DROPPED. The first version kept only the
 * countries with a complete window, so a country missing ONE month simply
 * vanished and everything below it moved up: with the United States' newest
 * month unread, Japan read as the largest destination and nothing said why.
 * That is the normal state for a day or two after every release — a new
 * month is banked over two or three cron runs, partners in region order — so
 * it was the list most readers would see first. An unread country cannot be
 * ranked (a partial sum would place it too low, a guess would invent its
 * rank), so it is listed apart with the months it is missing, and the UI
 * names it beside the ranking. A month before the line existed is not
 * "unread" — it has no `missing` entry — so such a window stays out of both.
 */
export function topDestinations(dev: DeviceCube, periods: Period[], end: number, n = 10, len = 12): TopDestinations {
  const world = windowSum(dev.series.WORLD, end, len).value;
  const ranked: Destination[] = [];
  const unread: UnreadDestination[] = [];
  for (const [iso2, s] of Object.entries(dev.partners)) {
    const months: Period[] = [];
    for (let i = Math.max(0, end - len + 1); i <= end; i++) if (s.missing?.[i]) months.push(periods[i]);
    if (months.length) {
      unread.push({ iso2, name: partnerName(iso2), months });
      continue;
    }
    const c = compare(s, periods, end, len, 12);
    if (c.value == null || c.value <= 0) continue;
    ranked.push({
      iso2,
      name: partnerName(iso2),
      comparison: c,
      share: world ? c.value / world : null,
      priorUnread: c.prior == null && !c.broken && windowSum(s, end - 12, len).missing != null,
    });
  }
  ranked.sort((a, b) => b.comparison.value! - a.comparison.value!);
  return { ranked: ranked.slice(0, n), unread };
}

export type { RegionKey, SeriesKey };
