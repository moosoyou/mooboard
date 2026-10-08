import type { BucketKey } from "../tradeCodes";
import type { SeriesKey } from "../tradeRegions";

/**
 * Types for the ten-year company histories (Release 3). Types only — no data,
 * no I/O — so the fold and the client can import them without pulling the
 * declared records (companyHistory/*.ts, server-only) into a bundle.
 *
 * THE SHAPE OF A HISTORY. A company discloses revenue by region on one or
 * more BASES (its parent-only note, the consolidated DART note, its IR deck).
 * Each basis is a VIEW on the card — a toggle, never overlaid or spliced with
 * another. A view holds LINES (Asia, North America …), and a line is one or
 * more SERIES on that basis: more than one only where an accounting change
 * split the run in two (LG H&H before and after IFRS 15), and then the runs
 * share the axis with a divider and a year-on-year comparison never crosses
 * from one to the other. Each series carries its points exactly as filed,
 * each tagged with how it was obtained and where.
 *
 * BREAKS. A declared EVENT (an acquisition, a disposal, a licence that
 * ended, a restatement) withholds every comparison that spans its date, by
 * one mechanical rule the fold applies (companyHistoryFold.ts). A declared
 * QUALITY WINDOW withholds every comparison that uses a quarter inside it. A
 * FLAGGED point (a conflict between two prints, a quarter the filings do not
 * let us separate) withholds every comparison that uses it. Nothing is ever
 * adjusted, netted out or estimated: a withheld quarter is a gap, and the
 * size of the event, where disclosed, is printed beside it as a fact.
 */

/** "2026-Q2" — the codebase's quarter key (tradePeriods.quarterKey). */
export type QuarterKey = `${number}-Q${1 | 2 | 3 | 4}`;
/** "2023-H1" — a half-year row, used where the quarters inside it are not separable or not disclosed. */
export type HalfKey = `${number}-H1`;
export type PointKey = QuarterKey | HalfKey;

/**
 * The disclosure basis of a series.
 *  · parent_separate   the Korean parent's separate (별도) statements;
 *  · dart_consolidated the consolidated geographic note in the DART filings;
 *  · ir                the company's IR deck regions (management, unaudited);
 *  · pre_ifrs15        LG H&H's consolidated note before the IFRS 15
 *                      restatement (2015 to the original 2017): its own run.
 */
export type HistoryBasis = "parent_separate" | "dart_consolidated" | "ir" | "pre_ifrs15";

/**
 * What a line's revenue IS, relative to Korea Customs exports:
 *  · shipment  a Korean entity's own revenue from customers outside Korea —
 *              goods leaving Korea, like the customs figure (it can include
 *              sales to the company's own overseas subsidiaries);
 *  · market    the whole group's revenue in a region, set against Korea's
 *              exports INTO that region (it includes output made abroad);
 *  · proxy     where the sales finally go abroad is not disclosed (an ODM
 *              sells to Korean brand owners who do the exporting), so the
 *              line is set against a stand-in: total cosmetics exports;
 *  · none      no export comparison.
 */
export type LinkClass = "shipment" | "market" | "proxy" | "none";

/** The mapping vocabulary of companyDrivers.ts, less `none` (which is a link class here). */
export type ComparedMapping = "direct" | "approximate" | "partial" | "composite" | "proxy";

/** A line compared with Korea Customs exports to `regions`, summed. */
export interface LinkedComparator {
  link: Exclude<LinkClass, "none">;
  mapping: ComparedMapping;
  /** At least one export series. */
  regions: readonly [SeriesKey, ...SeriesKey[]];
  /** What the line holds that no compared region covers, in words. */
  outside?: string;
}

/**
 * No comparison. TYPED so that it cannot carry regions: a `none` link with a
 * region list is a compile error (and the fold asserts it again at runtime),
 * so no line can be drawn against a market it was declared not to have.
 */
export interface NoComparator {
  link: "none";
  regions?: never;
  mapping?: never;
  outside?: never;
}

export type Comparator = LinkedComparator | NoComparator;

/**
 * A comparator against Korea's total cosmetics exports to the World and
 * nothing else — the only one an ODM's lines may carry (an ODM's customers'
 * destinations are not disclosed), so a single-region overlay for Cosmax or
 * Kolmar does not type-check.
 */
export type WorldOnlyComparator = NoComparator | (LinkedComparator & { regions: readonly ["WORLD"] });

/**
 *  · printed      the figure as printed for that period in its own report
 *                 (a current column, or a printed three-month column);
 *  · restated     as printed in a LATER report's comparative column;
 *  · derived      the difference of two cumulative figures on one basis
 *                 (9M − H1, FY − 9M) or the sum of printed lines — arithmetic
 *                 on disclosed figures, never an estimate;
 *  · not_disclosed the filings give no figure for the period (a grey gap,
 *                 never a zero).
 */
export type PointHow = "printed" | "derived" | "restated" | "not_disclosed";

/**
 *  · conflict      two prints of the period disagree; the one that ties to the
 *                  year is used and the comparison is withheld;
 *  · suspect       the figure is as filed but cannot be read as the period's
 *                  sales (a negative derived quarter, a re-allocation inside
 *                  the year); withheld;
 *  · not_separable the quarter mixes two allocation bases; withheld (a half
 *                  row compares the half instead);
 *  · half          a half-year row;
 *  · derived_restated_fy derived from a restated full year; a neutral marker,
 *                  not withheld.
 */
export type PointFlag = "conflict" | "suspect" | "not_separable" | "half" | "derived_restated_fy";

export interface HistoryPoint {
  q: PointKey;
  /** KRW mn as filed; null only when not disclosed. */
  krwMn: number | null;
  how: PointHow;
  flag?: PointFlag;
  /** Where the figure is: the filing (URL) and the table. */
  source: string;
  /** The arithmetic, for a derived figure. */
  derivation?: string;
  note?: string;
}

/** A printed total the series' quarters must add up to (a test pins it). */
export interface HistoryAnchor {
  /** "FY2023", "9M 2024", "H1 2023". */
  label: string;
  krwMn: number;
  /** The points that add up to it. */
  sumOf: PointKey[];
  source: string;
}

export interface HistorySeries {
  /** "amorepacific.dart.asia". */
  id: string;
  companyId: string;
  basis: HistoryBasis;
  /** The line it belongs to within its view ("asia"). */
  lineId: string;
  /** English first, the filed Korean term in brackets. */
  label: string;
  comparator: Comparator;
  /** Customs buckets of the comparator (all cosmetics: none of these companies discloses a category split by region). */
  buckets: BucketKey[];
  /** In the export comparison (counts, differences). False for a line with no comparator or a total. */
  compared: boolean;
  /** Why the line is not compared, or compared but not drawn — one sentence. */
  notCompared?: string;
  /** Compared and counted, but listed rather than drawn (too few like-for-like quarters). */
  listedOnly?: string;
  /**
   * The line's own fixed limit sentence, where the company-wide one does not
   * fit it (an ODM's direct-export line is not "sold to Korean brand owners").
   * Wins over the record's `limit`.
   */
  limit?: string;
  note: string;
  /** The last quarter with a disclosed figure. */
  throughQuarter: QuarterKey;
  points: HistoryPoint[];
  anchors?: HistoryAnchor[];
}

export type EventKind = "perimeter_in" | "perimeter_out" | "taxonomy" | "restatement" | "allocation" | "future" | "note";

export interface HistoryEvent {
  id: string;
  /**
   * The letter this event would like under the axis (T = Tata Harper, C = COSRX …). The fold gives each event on a
   * drawn line a letter of its own within the company — this one unless an earlier event holds it
   * (companyHistoryFold.eventLetters) — so a declared letter may repeat here.
   */
  marker: string;
  /**
   * The event date as an inclusive range of ISO days: one day when the filing
   * gives the day, the whole month when it gives the month, the whole year
   * when only the year is disclosed. The rule withholds every comparison that
   * ANY day of the range could touch.
   */
  date: { from: string; to: string };
  precision: "day" | "month" | "quarter" | "half" | "year";
  /** The quarter the marker sits under (default: the quarter of `date.from`). */
  markerQuarter?: QuarterKey;
  /** Series ids. */
  lines: string[];
  kind: EventKind;
  /** withhold: the rule applies; note: printed beside the chart only. */
  effect: "withhold" | "note";
  /**
   * The KST day this event joined the register on the board — the day the
   * commit adding it shipped, "2026-11-11". Absent only on the events declared
   * before QUARTER_METHOD_FROM (a test freezes that list), so every event added
   * later carries it: the Companies quarter not yet filed, read as of a past
   * day (companyFold.nowcastAsOf), applies only the events on the register
   * that day. A declared event is never edited or removed afterwards; a
   * correction is a new event with its own `declared`.
   */
  declared?: string;
  /**
   * The declared single-quarter window (from the verified research). A test
   * asserts it is never looser than the rule; the fold withholds the union of
   * the two.
   */
  withholds?: { from: QuarterKey; to: QuarterKey };
  /** Short, for a stat box: "Goutal business terminated; quarter not disclosed". */
  label: string;
  text: string;
  /** The disclosed size, as printed — never netted out of anything. */
  size?: string;
  source: string;
}

/** Quarters whose figures cannot be compared at all (an allocation never restated). */
export interface QualityWindow {
  id: string;
  lines: string[];
  from: QuarterKey;
  to: QuarterKey;
  why: string;
  source: string;
}

export interface HistoryLine {
  id: string;
  label: string;
  /** Series ids, oldest run first; a comparison never crosses from one to the next. */
  series: string[];
}

export interface HistoryView {
  basis: Exclude<HistoryBasis, "pre_ifrs15">;
  /** The neutral basis chip: "DART consolidated note · basis not stated in the filing". */
  chip: string;
  note: string;
  /** Display order: compared lines first, the default line first of all. */
  lines: HistoryLine[];
  /** Series holding the total revenue on this basis (share strip, coverage sentence). */
  total: string;
}

export interface CompanyHistoryRecord {
  /** `Company.id` in universe.ts and companyDrivers.ts. */
  companyId: string;
  name: string;
  ticker: string;
  /** The latest quarter filed. */
  throughQuarter: QuarterKey;
  defaultBasis: HistoryView["basis"];
  views: HistoryView[];
  series: HistorySeries[];
  events: HistoryEvent[];
  windows: QualityWindow[];
  /** Printed before any number (whole-company, the ODM rule …). */
  header: string;
  /** A fixed limit sentence for every line without its own (`HistorySeries.limit`), where one applies to the whole company. */
  limit?: string;
  /** Neutral standing notes about the method, printed on the card (seasonality, derived quarters, sizes never netted out). */
  notes: string[];
  /** What the card does not show, and why — printed in the Reference's Long-run disclosure only, never on the card. */
  notShown?: string[];
  /** When the figures were last re-derived from the filings. */
  reviewed: string;
  sources: { what: string; url: string; where?: string }[];
}
