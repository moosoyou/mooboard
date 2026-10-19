import { CENSUS_KOREA, CENSUS_SUM_TOLERANCE, CENSUS_TOTAL, COMEXT_EXTRA, COMEXT_KOREA, COMEXT_SUM_TOLERANCE, MOF_KOREA, MOF_SPECIAL, NFDH_KOREA, censusKind, censusName, comextKind, comextName, mofName, nfdhKind, nfdhName } from "./importCodes";
import { CENSUS_NOTICE, FELL_MAX, FELL_MIN_PP, IMPORT_BREAKS, IMPORT_FIRST_MONTH, IMPORT_SHOWN_THROUGH, IMPORT_WITHHELD_MONTHS, NFDH_ATTRIBUTION, fellReadsAs } from "./importRules";
import type { ImportReporter, ImportSourceId, Quarter } from "./importSource";
import { formatPct } from "./tradeFormat";
import { addMonths, makePeriod, monthLabel, periodMonth, periodYear, type Period } from "./tradePeriods";

/**
 * Korea's share of each importer's OWN HS 3304 imports — the Exports tab's
 * "Korea's share" view. Pure: banked rows in, the view's payload out. Every
 * figure, rank and sentence on the view's import rows is decided here (its
 * Amazon row, from the board's own shelf read, is importShelf.ts).
 *
 * WHY IT IS ITS OWN MEASURE. Korean export figures say how much left Korea;
 * they cannot say whether Korea is gaining share or only growing with the
 * market. A share computed inside ONE importer's statistics — one currency,
 * one classification, one valuation — can. So nothing from Korea's side ever
 * enters this fold: no Korean export figure, no exchange rate, no
 * reconciliation. Japan's share is Japan's yen against Japan's yen; the EU's is
 * euros against euros; the US's is dollars against dollars; Australia's is
 * Australian dollars against Australian dollars.
 *
 * THE RULES, each applied here and stated once in the view's Method:
 *  · a share is over a FULL 12 published months (or a calendar year), never a
 *    partial one;
 *  · a change in share is shown only across two windows that are like for
 *    like — both on or after the market's first like-for-like month (Japan
 *    Jan 2015, the EU-27 Jan 2021, the US Jan 2010, Australia Nov 2005 — its
 *    windows from Jul 2020, where its months start) and with no declared
 *    break between them (HS 2028, declared from Jan 2028 until its lines are
 *    checked);
 *  · ranks are across every ORIGIN — never a special code (Japan's 701-703,
 *    Comext's Q codes) or an aggregate — at the printed precision, so a
 *    printed tie reads "joint", not a rank the figures cannot show; the
 *    origins printed above Korea are named with its rank (`Rank.ahead`), since
 *    the chart draws only two other origins and they need not be those;
 *  · shares, points and growth rates only: no value or value-per-kg level is
 *    printed, so no currency is converted;
 *  · a month counts only when it is whole: for the EU-27, its stored origins
 *    and special codes must add up to its stored EXT_EU27_2020, and for the
 *    US its stored countries to its stored total — the parser's check at
 *    ingest, applied again to what is stored — so a month written in part
 *    can never move a share (the writer also sends each month in one
 *    statement: importRefresh.monthChunks).
 *
 * AUSTRALIA'S HISTORY IS QUARTERLY (`ImportQtrObs`, kb_import_qtr): before
 * Jul 2020 the ABS's file is by calendar quarter, so it gives calendar years
 * and nothing else. A year is drawn when each of its four quarters is whole —
 * its three months all stored, or, where none of them is, the quarter
 * stored — so 2020 is its first half from the quarterly file and its second
 * from the monthly one. A quarter never stands in for a month: no 12-month
 * window, and so no 12-month change in share, reaches before the months
 * start; calendar years, and each one's change on the year before, run from
 * 2006. A quarter holding a month published with part of HS 3304 withheld
 * (importRules.IMPORT_WITHHELD_MONTHS: May 2017) is never read, so its year,
 * 2017, is not drawn, and neither 2018's change nor any other reaches it.
 * The read route passes the fold no quarter while that history is not shown
 * (importRules.AU_QUARTERS_SHIPPED): Australia's years then start in 2021.
 *
 * AND NO AUSTRALIAN MONTH PAST THE TABLE 92 CHECK (importRules.IMPORT_SHOWN_THROUGH,
 * AU_TABLE92_CHECKED_THROUGH): a new month the cron stored is shown only once
 * the ABS's confidentiality list has been checked for it, so an HS 3304 item
 * withheld there is never silently missing from a share. A month on or before
 * it that a newer file restates is shown with its new values once stored.
 *
 * FACT ONLY. A market without a full 12-month window has no block; a change
 * that is not like for like is left out (not caveated); a year that is not
 * complete is not drawn. The Reference lists each omission once.
 *
 * TWO READINGS ON THE SAME WINDOWS, AND NO NEW KIND OF NUMBER:
 *  · the long run (`text.longRun`): Korea's share and rank in the first and
 *    the newest calendar year drawn in the latest like-for-like segment;
 *  · shares that fell (`fell`): the OTHER origins whose printed share fell
 *    most over those same two years, and over the latest 12 months against
 *    the year-earlier window when Korea's change is shown (the same
 *    like-for-like gate) — computed from every origin in the denominator,
 *    never assumed: who lost share is whatever the importer's figures say.
 *    Up to FELL_MAX, more only where a printed tie falls at the cut, and only
 *    falls of FELL_MIN_PP or more. Points are the difference of the printed
 *    shares, as Korea's change is.
 *
 * VALUE AND WEIGHT (`weight`, row C), ON ROW A'S TWO WINDOWS: imports from
 * Korea in the latest 12 months against the same months a year earlier — the
 * growth of their value, of their weight (kg), and of their value per kg; the
 * same value-per-kg growth for all other origins combined (the denominator
 * less Korea, never one named origin); and Korea's share by weight beside its
 * share by value. One importer's own value and kilograms, so still nothing
 * from Korea's side and no currency converted — each value growth rate names
 * the importer's currency it is of (`MarketDecl.currency`) — and NO LEVEL: no yen, euros
 * or dollars per kg is printed, which would invite comparisons across origins
 * or markets that are comparisons of different products. Value per kg is a
 * unit value, never called a price. LEFT OUT unless row A's change is shown
 * (the same like-for-like gate) and every one of the 24 months has a weight
 * for Korea and for the denominator — so a US window reaches back no further
 * than Jan 2020 (importRules.US_KG_FROM), and a bank stored before the kg
 * column, or before its weights were read, simply has no row C.
 */

/** One stored origin-quarter (Australia before Jul 2020, kb_import_qtr), in the importer's currency. */
export interface ImportQtrObs {
  reporter: ImportReporter;
  partner: string;
  /** "2019-Q1". */
  quarter: Quarter;
  value: number;
}

/** One banked origin-month, in the importer's currency. */
export interface ImportObs {
  reporter: ImportReporter;
  partner: string;
  period: Period;
  value: number;
  /** Its weight in kilograms: null where none is published; absent where the store holds none (before its kg column, or before the weights were read). Either way, no weight. */
  kg?: number | null;
}

export { IMPORT_BREAKS };

type CodeKind = "origin" | "special" | "total";

export interface MarketDecl {
  reporter: ImportReporter;
  source: ImportSourceId;
  /** The importer, as a possessive in running text. */
  owner: string;
  korea: string;
  /** The first like-for-like month. */
  from: Period;
  /**
   * Japan: the sum of every row is "all origins". EU: the published extra-EU
   * aggregate; US: the published total for all countries — which the month's
   * other rows must add up to within `tolerance`.
   */
  denominator: "sum" | { aggregate: string; tolerance: number };
  kind: (code: string) => CodeKind;
  name: (code: string) => string;
  title: string;
  subLine: string | null;
  /**
   * A second clause for the sub-line, from the newest month shown: Australia's says where its months come from — a file of
   * the ABS's figures on the National Freight Data Hub — and the newest month shown, so a block months behind the others is
   * read for what it is. It says nothing of when or how often the file is replaced, nor who is late: the dataset is listed as
   * monthly, the ABS does not release these figures itself, and the dataset's author and maintainer are the ABS. Composed
   * here, so the page prints one string.
   */
  lagLine?: (newest: Period) => string;
  /** "of Japan's make-up and skin-care imports" — after the share, so the figure names its product even when read alone. */
  figureOf: string;
  /** "of all origins" — after the rank. */
  rankScope: string;
  /** What Korea's imports are measured against in the implication sentence: every other origin in the denominator, combined. */
  otherImports: string;
  /** Row B's label: "Shares that fell most" — "Non-EU shares that fell most" for the EU-27, whose members are not in its count. */
  fellLabel: string;
  /** Row C: what Korea's share by weight is of ("imports"; the EU-27's "imports from outside the EU"), and the others its value per kg is set beside ("all other origins"). */
  weightOf: string;
  otherOrigins: string;
  /** Row C: the importer's own currency, which its value and value-per-kg growth rates are of — named in the row, never converted ("yen", "euros", "dollars"). */
  currency: string;
  /**
   * The block's source line, where the source's terms ask for one to be shown
   * with its figures (the US: the Census Bureau's required notice) — given
   * whether the block has row C, so it names what Mooboard computed. Absent for
   * Japan and the EU-27, whose blocks carry none.
   */
  notice?: (growthRates: boolean) => string;
}

/**
 * The US block's source line: the Census Bureau's figures, unaltered — CIF
 * value, and where the block has row C its kilograms too (GEN_QY1_MO) — then
 * what Mooboard computed from them — shares, and growth rates with row C —
 * then the notice the API's terms require, word for word.
 */
export function censusSourceLine(growthRates: boolean): string {
  return `Source: US Census Bureau, general imports at CIF value${growthRates ? " and in kilograms" : ""}; ${growthRates ? "shares and growth rates" : "shares"} computed by Mooboard. ${CENSUS_NOTICE}`;
}

/**
 * Australia's block's source line: the attribution the ABS's conditions and
 * the dataset's licence ask for, word for word, then what Mooboard computed —
 * shares (Australia has no row C: its files' weight is incomplete).
 */
export function nfdhSourceLine(growthRates: boolean): string {
  return `${NFDH_ATTRIBUTION} FOB value; ${growthRates ? "shares and growth rates" : "shares"} computed by Mooboard.`;
}

export const IMPORT_MARKETS: readonly MarketDecl[] = [
  {
    reporter: "JP",
    source: "estat",
    owner: "Japan's",
    korea: MOF_KOREA,
    from: IMPORT_FIRST_MONTH.JP,
    denominator: "sum",
    kind: (c) => (MOF_SPECIAL.has(c) ? "special" : "origin"),
    name: mofName,
    title: "Japan · imports by country of origin, all origins",
    subLine: null,
    figureOf: "of Japan's make-up and skin-care imports",
    rankScope: "of all origins",
    otherImports: "imports from all other origins combined",
    fellLabel: "Shares that fell most",
    weightOf: "imports",
    otherOrigins: "all other origins",
    currency: "yen",
  },
  {
    reporter: "EU27",
    source: "comext",
    owner: "the EU's",
    korea: COMEXT_KOREA,
    from: IMPORT_FIRST_MONTH.EU27,
    denominator: { aggregate: COMEXT_EXTRA, tolerance: COMEXT_SUM_TOLERANCE },
    kind: (c) => {
      const k = comextKind(c);
      return k === "origin" ? "origin" : k === "aggregate" ? "total" : "special";
    },
    name: comextName,
    title: "EU-27 · imports from outside the EU, by country of origin",
    subLine: "EU members such as France and Italy are not in this count.",
    figureOf: "of EU make-up and skin-care imports from outside the EU",
    rankScope: "of non-EU origins",
    otherImports: "imports from all other non-EU origins combined",
    fellLabel: "Non-EU shares that fell most",
    weightOf: "imports from outside the EU",
    otherOrigins: "all other non-EU origins",
    currency: "euros",
  },
  {
    reporter: "US",
    source: "census",
    owner: "the US's",
    korea: CENSUS_KOREA,
    from: IMPORT_FIRST_MONTH.US,
    denominator: { aggregate: CENSUS_TOTAL, tolerance: CENSUS_SUM_TOLERANCE },
    kind: (c) => {
      const k = censusKind(c);
      return k === "origin" ? "origin" : k === "total" ? "total" : "special";
    },
    name: censusName,
    title: "US · imports by country of origin, all origins",
    subLine: null,
    figureOf: "of US make-up and skin-care imports",
    rankScope: "of all origins",
    otherImports: "imports from all other origins combined",
    fellLabel: "Shares that fell most",
    weightOf: "imports",
    otherOrigins: "all other origins",
    currency: "dollars",
    notice: censusSourceLine,
  },
  {
    reporter: "AU",
    source: "nfdh",
    owner: "Australia's",
    korea: NFDH_KOREA,
    from: IMPORT_FIRST_MONTH.AU,
    denominator: "sum",
    kind: (c) => {
      const k = nfdhKind(c);
      return k === "origin" ? "origin" : k === "aggregate" ? "total" : "special";
    },
    name: nfdhName,
    title: "Australia · imports by country of origin, all origins",
    subLine: "Coded SITC 553.20, which corresponds to HS 3304; the files the board reads carry no HS code.",
    // Only what is observable: where the months come from and the newest one shown. The dataset is listed as monthly (aboutData's
    // cadence); the file the board read, nfdh:imports.csv@2026-07-07/694dba38, ends with Apr 2026, while the ABS's API carries
    // SITC 553 to Aug 2026 — nothing on record says when the next file comes, so the line says neither that nor who is late.
    // "The block's newest month", not "the file ends with": a month the file holds past the Table 92 check is not shown
    // (importRules.AU_TABLE92_CHECKED_THROUGH).
    lagLine: (newest) => `Read from the National Freight Data Hub's file of ABS figures; the block's newest month is ${monthLabel(newest)}.`,
    figureOf: "of Australia's make-up and skin-care imports",
    rankScope: "of all origins",
    otherImports: "imports from all other origins combined",
    fellLabel: "Shares that fell most",
    weightOf: "imports",
    otherOrigins: "all other origins",
    // Never printed: Australia has no row C (its files' weight is gross and incomplete).
    currency: "Australian dollars",
    notice: nfdhSourceLine,
  },
];

export function marketDecl(reporter: ImportReporter): MarketDecl {
  return IMPORT_MARKETS.find((m) => m.reporter === reporter)!;
}

/* ── Numbers as printed ─────────────────────────────────────────────── */

/** A share as printed, in percent to one decimal: 0.44553 → 44.6. Ranks and ties are decided on this. */
export function printedPct(share: number): number {
  return Math.round(share * 1000) / 10;
}

/** "44.6%". */
export function pctText(share: number): string {
  return `${printedPct(share).toFixed(1)}%`;
}

/** "1st", "2nd", "3rd", "4th", "11th", "21st". */
export function ordinal(n: number): string {
  const t = n % 100;
  if (t >= 11 && t <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

/** "France" · "France and the US" · "the US, the UK and China". */
export const listJoin = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** A name as it reads in running text: "the US", "the Czech Republic", "France". */
export function inText(name: string): string {
  return /^(US|UK|UAE|Netherlands|Philippines|Maldives)$|\b(Republic|Islands|Kingdom|States|Emirates)\b/.test(name) && !/^the\b/i.test(name) ? `the ${name}` : name;
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/* ── Months, windows, shares ────────────────────────────────────────── */

interface MonthCell {
  total: number;
  /** Every row but the aggregate: origins and special codes. */
  parts: number;
  byOrigin: Map<string, number>;
  /** The denominator's weight in kg — null where it has none: a summed row without one, or an aggregate without one or whose parts' weights do not add up to it. */
  kg: number | null;
  /** The parts' weights, a row without one counting none — for the aggregate's check, as `parts` is for its value. */
  kgParts: number;
  /** Korea's weight: 0 with no row (no imports), null where its row has none. */
  koreaKg: number | null;
}

/**
 * The banked months of one market: the denominator and each ORIGIN's value. A
 * month with no denominator is not published; nor is an EU month whose parts
 * do not add up to its aggregate (a month stored in part).
 *
 * And each month's weight, for row C only — it never decides whether a month
 * counts: the denominator's kg (Japan: every row's, so one row without a
 * weight leaves the month without one; the EU-27 and the US: the aggregate's,
 * kept only when the parts' weights add up to it within the same tolerance as
 * their values) and Korea's. A row restated to nothing (value 0) weighs
 * nothing, whatever its kg. But Korea or the denominator weighing 0 kg against
 * a value has NO weight (null): 0 kg is the US API's answer where it has no
 * quantity (before Jan 2020), never a weight, whichever source stored it — so
 * row C is left out rather than read on it. (Japan's few value-with-0-kg rows,
 * below one kilogram after rounding, are other origins', and count as 0.)
 */
function monthsOf(decl: MarketDecl, rows: ImportObs[]): Map<Period, MonthCell> {
  const out = new Map<Period, MonthCell>();
  // A month published with part of HS 3304 withheld (importRules.IMPORT_WITHHELD_MONTHS) is never a month of any window or year;
  // nor is one past the market's last checked month (IMPORT_SHOWN_THROUGH: Australia's, until Table 92 is checked for it).
  const withheld = new Set(IMPORT_WITHHELD_MONTHS[decl.reporter] ?? []);
  const through = IMPORT_SHOWN_THROUGH[decl.reporter];
  const cell = (p: Period) => {
    let c = out.get(p);
    if (!c) out.set(p, (c = { total: 0, parts: 0, byOrigin: new Map(), kg: decl.denominator === "sum" ? 0 : null, kgParts: 0, koreaKg: 0 }));
    return c;
  };
  for (const r of rows) {
    if (r.reporter !== decl.reporter || !(r.value >= 0) || withheld.has(r.period) || (through && r.period > through)) continue;
    const kind = decl.kind(r.partner);
    const c = cell(r.period);
    const kg = r.value > 0 ? (r.kg != null && r.kg >= 0 ? r.kg : null) : 0;
    if (decl.denominator === "sum") {
      if (kind !== "total") {
        c.total += r.value;
        c.kg = c.kg === null || kg === null ? null : c.kg + kg;
      }
    } else if (r.partner === decl.denominator.aggregate) {
      c.total = r.value;
      c.kg = kg;
    } else {
      c.parts += r.value;
      c.kgParts += kg ?? 0;
    }
    if (kind === "origin") c.byOrigin.set(r.partner, (c.byOrigin.get(r.partner) ?? 0) + r.value);
    if (r.partner === decl.korea) c.koreaKg = r.value > 0 && kg === 0 ? null : kg;
  }
  const d = decl.denominator;
  for (const [p, c] of out) {
    if (!(c.total > 0) || (d !== "sum" && Math.abs(c.parts - c.total) > c.total * d.tolerance)) out.delete(p);
    else if (c.kg === 0 || (d !== "sum" && c.kg !== null && Math.abs(c.kgParts - c.kg) > c.kg * d.tolerance)) c.kg = null;
  }
  return out;
}

/** The segment a month falls in: how many declared breaks are on or before it. Two months in one segment are like for like. */
function segmentOf(p: Period): number {
  return IMPORT_BREAKS.filter((b) => b <= p).length;
}

/** The twelve months ending at `end`, oldest first. */
export function windowMonths(end: Period): Period[] {
  return Array.from({ length: 12 }, (_, k) => addMonths(end, k - 11));
}

export interface Rank {
  n: number;
  /** The names Korea is level with at the printed precision. */
  joint: string[];
  /** The names printed above Korea, largest first — `n - 1` of them, decided on the same printed shares as `n`. */
  ahead: string[];
}

interface Shares {
  /** Every origin's share, largest first. */
  ordered: { code: string; share: number }[];
  korea: number;
  rank: Rank;
}

/** What a share is summed from: a month's cell, or a stored quarter's. */
type ValueCell = Pick<MonthCell, "total" | "byOrigin">;

/** Shares over `months`, or null unless every month is banked, on or after `from`, and in one segment. */
function sharesOver(decl: MarketDecl, months: Map<Period, MonthCell>, span: Period[]): Shares | null {
  if (span[0] < decl.from) return null;
  if (segmentOf(span[0]) !== segmentOf(span[span.length - 1])) return null;
  const cells: ValueCell[] = [];
  for (const p of span) {
    const c = months.get(p);
    if (!c) return null;
    cells.push(c);
  }
  return sharesOf(decl, cells);
}

/**
 * The stored quarters of one market (Australia's before Jul 2020): each
 * quarter's denominator — the sum of every row, as for its months — and each
 * ORIGIN's value. Only a market whose denominator is that sum has any.
 */
function quartersOf(decl: MarketDecl, rows: readonly ImportQtrObs[]): Map<Quarter, ValueCell> {
  const out = new Map<Quarter, ValueCell>();
  if (decl.denominator !== "sum") return out;
  // A quarter holding a withheld month (importRules.IMPORT_WITHHELD_MONTHS) is incomplete: never stored here, so its year is not drawn.
  const withheld = new Set((IMPORT_WITHHELD_MONTHS[decl.reporter] ?? []).map((p) => `${periodYear(p)}-Q${Math.ceil(periodMonth(p) / 3)}`));
  for (const r of rows) {
    if (r.reporter !== decl.reporter || !(r.value >= 0) || !/^\d{4}-Q[1-4]$/.test(r.quarter) || withheld.has(r.quarter)) continue;
    const kind = decl.kind(r.partner);
    if (kind === "total") continue;
    let c = out.get(r.quarter);
    if (!c) out.set(r.quarter, (c = { total: 0, byOrigin: new Map() }));
    c.total += r.value;
    if (kind === "origin") c.byOrigin.set(r.partner, (c.byOrigin.get(r.partner) ?? 0) + r.value);
  }
  for (const [q, c] of out) if (!(c.total > 0)) out.delete(q);
  return out;
}

/**
 * A calendar year's shares, or null: on or after `from`, in one segment, and
 * each of its four quarters whole — its three months all stored, or, where
 * none of them is, the quarter stored. A quarter is never split with its
 * months: one with only some months stored is not whole.
 */
function calendarYearShares(decl: MarketDecl, months: Map<Period, MonthCell>, quarters: Map<Quarter, ValueCell>, year: number): Shares | null {
  const span = windowMonths(makePeriod(year, 12));
  if (span[0] < decl.from) return null;
  if (segmentOf(span[0]) !== segmentOf(span[span.length - 1])) return null;
  const cells: ValueCell[] = [];
  for (let q = 1; q <= 4; q++) {
    const held = span.slice(3 * (q - 1), 3 * q).map((p) => months.get(p));
    const stored = quarters.get(`${year}-Q${q}`);
    if (held.every((c) => c)) cells.push(...(held as MonthCell[]));
    else if (held.every((c) => !c) && stored) cells.push(stored);
    else return null;
  }
  return sharesOf(decl, cells);
}

/** Every origin's share of the cells' summed denominator, Korea's, and its rank. */
function sharesOf(decl: MarketDecl, cells: readonly ValueCell[]): Shares | null {
  let total = 0;
  const sum = new Map<string, number>();
  for (const c of cells) {
    total += c.total;
    for (const [code, v] of c.byOrigin) sum.set(code, (sum.get(code) ?? 0) + v);
  }
  if (!(total > 0)) return null;
  const ordered = [...sum.entries()].map(([code, v]) => ({ code, share: v / total })).sort((a, b) => b.share - a.share || a.code.localeCompare(b.code));
  const korea = sum.get(decl.korea) != null ? sum.get(decl.korea)! / total : 0;
  const k = printedPct(korea);
  const others = ordered.filter((o) => o.code !== decl.korea);
  const ahead = others.filter((o) => printedPct(o.share) > k);
  const rank = {
    n: 1 + ahead.length,
    joint: others.filter((o) => printedPct(o.share) === k).map((o) => decl.name(o.code)),
    ahead: ahead.map((o) => decl.name(o.code)),
  };
  return { ordered, korea, rank };
}

/* ── The payload ────────────────────────────────────────────────────── */

export interface ImportPoint {
  /** "2020", or "12 months to Aug 2026". */
  label: string;
  /** The window's last month: Dec of a calendar year. Every point sits at the END of its twelve months on a true time axis. */
  end: Period;
  korea: number;
  /** The fixed others' shares, in `others` order. */
  others: number[];
  rank: Rank;
  /** Like-for-like segment: a line is never drawn between two segments. */
  segment: number;
}

export interface ImportMarketView {
  reporter: ImportReporter;
  title: string;
  subLine: string | null;
  /** The source line the source's terms ask for (the US only); absent otherwise, so Japan's and the EU-27's blocks are as they were. */
  notice?: string;
  /** The latest full 12 published months. */
  latest: ImportPoint;
  /** The same window a year earlier — only when like for like. */
  prior: ImportPoint | null;
  /** Korea's change in share, latest less prior, as a fraction (unrounded); null when not like for like. The printed clause is `text.change`, from the printed shares. */
  change: number | null;
  /** The two largest other origins in the latest window, fixed for the whole chart. */
  others: { code: string; name: string }[];
  /** Calendar years with all twelve months, from the first like-for-like year. */
  years: ImportPoint[];
  /**
   * Row B: the other origins whose printed share fell most — over the long run, then over the latest 12 months. Empty when neither span has a fall: the row is left out.
   * OPTIONAL, as every field added after a release: the edge holds an answer up to a day and a half (IMPORTS_CACHE_CONTROL), so the page can meet one cached
   * before Korea's share — without it, or the three texts below — and must leave the row out, not throw (importRows.blockRows).
   */
  fell?: FellSpan[];
  /**
   * Row C, value and weight; null when it is left out (row A's change not shown, or a month of either window without a weight for Korea or the denominator).
   * OPTIONAL, as `fell`: an answer cached before it has no such field, and the page leaves the row out (importRows.blockRows).
   */
  weight?: WeightRow | null;
  /** The view's sentences, from templates. */
  text: {
    figure: string;
    rank: string;
    /** Null when there is no like-for-like change to state. */
    change: string | null;
    tone: "up" | "down" | "flat" | null;
    readsAs: string[];
    /** Row A's long run: "2015: 7.6% (3rd) → 2025: 42.9% (1st)." Null under two calendar years drawn; absent on an answer cached before it. */
    longRun?: string | null;
    /** Row B's label (`MarketDecl.fellLabel`) and its one Reads-as sentence; the sentence is null when the row is left out. Both absent on an answer cached before them. */
    fellLabel?: string;
    fellReadsAs?: string | null;
  };
  /** The newest month the fold reads — banked, and for Australia not past AU_TABLE92_CHECKED_THROUGH (it can be newer than `latest.end` only if a window is broken). */
  newest: Period;
}

export interface ImportPayload {
  generatedAt: string;
  source: "banked" | "fixture";
  /** The tables exist. False before scripts/kbeauty-imports.sql has been run. */
  provisioned: boolean;
  /** One per market with a full 12-month window, in the declared order (Japan, the EU-27, the US, then Australia). */
  markets: ImportMarketView[];
  /** The fixture's banner — set only on a dev fixture, which the view must show unmissably. */
  banner?: string;
  /** The banner's second line: which figures are captured files, and which (if any) are stored. */
  bannerNote?: string;
}

/**
 * The origins ahead of Korea, for a rank the chart may not show them for:
 * "behind France and the US"; past four, "behind 6 origins, led by the US".
 * Empty when Korea is 1st or joint 1st.
 */
export function behindText(rank: Rank): string {
  const a = rank.ahead;
  if (!a.length) return "";
  return a.length <= 4 ? `behind ${listJoin(a.map(inText))}` : `behind ${a.length} origins, led by ${inText(a[0])}`;
}

/** Korea's rank written for the figure line: "1st of all origins" · "joint 1st with France" · "joint 2nd with the US". */
export function rankText(rank: Rank, scope: string): string {
  return rank.joint.length ? `joint ${ordinal(rank.n)} with ${listJoin(rank.joint.map(inText))}` : `${ordinal(rank.n)} ${scope}`;
}

/**
 * The change clause and its tone: "+1.3pp of share on the 12 months to Aug
 * 2025 (43.3%)" · "Unchanged from a year earlier" — percentage points as "pp",
 * the unit the rest of the board writes a difference of shares in.
 *
 * The points are the difference of the two PRINTED shares, so the clause always
 * agrees with the figures it stands beside: 44.551% and 43.349% print as 44.6%
 * and 43.3%, so +1.3 (not the +1.2 their unrounded difference rounds to), and
 * two shares that both print 44.6% are "Unchanged" (never "+0.1").
 */
export function changeText(latest: { korea: number }, prior: { end: Period; korea: number }): { text: string; tone: "up" | "down" | "flat" } {
  const pts = Math.round((printedPct(latest.korea) - printedPct(prior.korea)) * 10) / 10;
  if (pts === 0) return { text: "Unchanged from a year earlier", tone: "flat" };
  const sign = pts > 0 ? "+" : "−";
  return { text: `${sign}${Math.abs(pts).toFixed(1)}pp of share on the 12 months to ${monthLabel(prior.end)} (${pctText(prior.korea)})`, tone: pts > 0 ? "up" : "down" };
}

/**
 * The streak sentence, from the calendar-year ranks — only when Korea is 1st
 * (alone) in the latest window:
 *  · 1st in every year since the market's first like-for-like year `first`:
 *    "Largest every year since 2015."
 *  · 1st from Y to the latest year, Y > the first: "Largest every year since
 *    2021 (2nd in 2020, behind France)." — "Largest in 2025 and in the latest
 *    12 months (4th in 2024)." when Y is the latest year itself ("Largest in
 *    2025 (4th in 2024)." when the latest 12 months ARE that year,
 *    `latestIsYear`); the leader is named only when Korea was 2nd.
 *  · not 1st in the latest year: "2nd in 2025, behind France."
 *
 * ONLY OVER YEARS THAT ARE DRAWN. A calendar year with a month not banked is
 * not drawn, so its rank is unknown: a run never steps over it (the walk-back
 * goes through consecutive calendar years only, and a run that reaches a
 * missing year has no known start, so there is no sentence). That holds at the
 * left end too: a run back to the oldest drawn year is "every year since" it
 * only when that year is `first` — a bank that starts later (a backfill not yet
 * complete) has missing years before it, so there is no sentence. And when
 * the newest complete year `through` is not drawn there is no sentence at all.
 *
 * `first`: the first calendar year the latest like-for-like segment can hold
 * whole — the market's first like-for-like year, or the first after a break.
 */
export function streakText(years: ImportPoint[], leaderOf: (p: ImportPoint) => string | null, bounds: { first: number; through?: number; latestIsYear?: boolean }): string | null {
  const ys = years.filter((y) => y.segment === years[years.length - 1]?.segment);
  if (!ys.length) return null;
  const last = ys[ys.length - 1];
  if (bounds.through != null && periodYear(last.end) !== bounds.through) return null;
  const isFirst = (p: ImportPoint) => p.rank.n === 1 && !p.rank.joint.length;
  const behind = (p: ImportPoint) => (p.rank.n === 2 && !p.rank.joint.length && leaderOf(p) ? `, behind ${leaderOf(p)}` : "");
  const follows = (a: ImportPoint, b: ImportPoint) => periodYear(b.end) - periodYear(a.end) === 1;
  if (!isFirst(last)) return `${ordinal(last.rank.n)}${last.rank.joint.length ? " (joint)" : ""} in ${last.label}${behind(last)}.`;
  let k = ys.length - 1;
  while (k > 0 && follows(ys[k - 1], ys[k]) && isFirst(ys[k - 1])) k--;
  if (k === 0) return periodYear(ys[0].end) === bounds.first ? `Largest every year since ${ys[0].label}.` : null;
  const before = ys[k - 1];
  if (!follows(before, ys[k])) return null;
  const head = k < ys.length - 1 ? `Largest every year since ${ys[k].label}` : bounds.latestIsYear ? `Largest in ${ys[k].label}` : `Largest in ${ys[k].label} and in the latest 12 months`;
  return `${head} (${ordinal(before.rank.n)}${before.rank.joint.length ? " (joint)" : ""} in ${before.label}${behind(before)}).`;
}

/**
 * The first calendar year a like-for-like segment holds whole: the segment
 * starts at the market's first like-for-like month or at a declared break,
 * whichever is later — that year when it starts in January, else the next.
 */
export function firstWholeYear(decl: MarketDecl, segment: number): number {
  const breaks = [...IMPORT_BREAKS].sort();
  const start = segment > 0 && breaks[segment - 1] > decl.from ? breaks[segment - 1] : decl.from;
  return periodMonth(start) === 1 ? periodYear(start) : periodYear(start) + 1;
}

/** The difference of two PRINTED shares, in points to one decimal: 8.6% → 8.0% is −0.6, whatever their unrounded values. */
export function printedPp(from: number, to: number): number {
  return Math.round((printedPct(to) - printedPct(from)) * 10) / 10;
}

/** "−1.6pp" · "+2.6pp" — a difference of printed shares, with a true minus. */
export function ppText(pp: number): string {
  return `${pp < 0 ? "−" : "+"}${Math.abs(pp).toFixed(1)}pp`;
}

/** A rank as the long run and the readout write it: "1st", "joint 2nd". */
export function rankShort(rank: Rank): string {
  return `${rank.joint.length ? "joint " : ""}${ordinal(rank.n)}`;
}

/** Row A's long run: "2015: 7.6% (3rd) → 2025: 42.9% (1st)." — the first and the newest calendar year drawn, as given. */
export function longRunText(from: ImportPoint, to: ImportPoint): string {
  return `${from.label}: ${pctText(from.korea)} (${rankShort(from.rank)}) → ${to.label}: ${pctText(to.korea)} (${rankShort(to.rank)}).`;
}

/**
 * Row C: imports from Korea over row A's two windows — growth rates and
 * shares only, never a value or a value-per-kg level.
 */
export interface WeightRow {
  /** Row A's latest window, "12 months to Aug 2026", set against the same months a year earlier. */
  span: string;
  /** Korea's growth on a year earlier, as fractions (unrounded): its value, its weight, its value per kg. */
  valueGrowth: number;
  kgGrowth: number;
  perKgGrowth: number;
  /** The same value-per-kg growth for all other origins combined: the denominator less Korea. */
  othersPerKgGrowth: number;
  /** Korea's share by weight in the latest window (by value it is row A's figure). */
  kgShare: number;
  /** "Imports from Korea, 12 months to Aug 2026 against a year earlier: value in yen +9.2%, weight +15.1%, value per kg in yen −5.1% (all other origins −6.7%)." */
  text: string;
  /** "By weight, Korea is 42.8% of imports (44.6% by value)." */
  shares: string;
}

/**
 * Row C's first sentence: growth rates in the board's growth format (one
 * decimal, signed, a true minus), the value and value-per-kg ones naming the
 * importer's currency they are of — so Japan's yen growth is never read as
 * the US-dollar growth of Korea Customs' exports on the same tab.
 */
export function weightText(w: Pick<WeightRow, "span" | "valueGrowth" | "kgGrowth" | "perKgGrowth" | "othersPerKgGrowth">, otherOrigins: string, currency: string): string {
  return `Imports from Korea, ${w.span} against a year earlier: value in ${currency} ${formatPct(w.valueGrowth)}, weight ${formatPct(w.kgGrowth)}, value per kg in ${currency} ${formatPct(w.perKgGrowth)} (${otherOrigins} ${formatPct(w.othersPerKgGrowth)}).`;
}

/** Row C's second sentence: Korea's share by weight, then by value — the same printed precision as every share. */
export function weightSharesText(kgShare: number, valueShare: number, of: string): string {
  return `By weight, Korea is ${pctText(kgShare)} of ${of} (${pctText(valueShare)} by value).`;
}

/**
 * Row C over the twelve months to `end` and the twelve a year earlier, or
 * null: unless every one of the 24 months has a weight for Korea and for the
 * denominator, and every quantity it divides by is positive.
 */
function weightRow(decl: MarketDecl, months: Map<Period, MonthCell>, end: Period, valueShare: number): WeightRow | null {
  const over = (last: Period) => {
    let kv = 0;
    let kk = 0;
    let tv = 0;
    let tk = 0;
    for (const p of windowMonths(last)) {
      const c = months.get(p);
      if (!c || c.kg === null || c.koreaKg === null) return null;
      kv += c.byOrigin.get(decl.korea) ?? 0;
      kk += c.koreaKg;
      tv += c.total;
      tk += c.kg;
    }
    return { kv, kk, ov: tv - kv, ok: tk - kk, tk };
  };
  const now = over(end);
  const then = over(addMonths(end, -12));
  if (!now || !then) return null;
  if (![now.kv, now.kk, now.ov, now.ok, then.kv, then.kk, then.ov, then.ok].every((x) => x > 0)) return null;
  const g = {
    span: `12 months to ${monthLabel(end)}`,
    valueGrowth: now.kv / then.kv - 1,
    kgGrowth: now.kk / then.kk - 1,
    perKgGrowth: now.kv / now.kk / (then.kv / then.kk) - 1,
    othersPerKgGrowth: now.ov / now.ok / (then.ov / then.ok) - 1,
  };
  const kgShare = now.kk / now.tk;
  return { ...g, kgShare, text: weightText(g, decl.otherOrigins, decl.currency), shares: weightSharesText(kgShare, valueShare, decl.weightOf) };
}

/**
 * Korea's kilograms and the denominator's in each calendar year whose twelve
 * months all have a weight — for the backfill's --verify print only, to check
 * a re-read against the sources' own totals. Never in the payload: the view
 * prints no weight, only its growth and shares.
 */
export function koreaKgYears(decl: MarketDecl, rows: ImportObs[]): { year: number; korea: number; total: number }[] {
  const months = monthsOf(decl, rows);
  const out: { year: number; korea: number; total: number }[] = [];
  const years = [...new Set([...months.keys()].map(periodYear))].sort((a, b) => a - b);
  for (const y of years) {
    let korea = 0;
    let total = 0;
    let whole = true;
    for (const p of windowMonths(makePeriod(y, 12))) {
      const c = months.get(p);
      if (!c || c.kg === null || c.koreaKg === null) whole = false;
      else {
        korea += c.koreaKg;
        total += c.kg;
      }
    }
    if (whole) out.push({ year: y, korea, total });
  }
  return out;
}

/** One origin whose printed share fell over a span. */
export interface FellItem {
  code: string;
  name: string;
  /** Its shares at the span's two ends (0 where it has no row at the later end). */
  from: number;
  to: number;
  /** The difference of the printed shares — negative, FELL_MIN_PP or more in size. */
  pp: number;
}

export interface FellSpan {
  /** "long": the long run's two calendar years; "year": the latest 12 months against the year-earlier window. */
  span: "long" | "year";
  from: string;
  to: string;
  items: FellItem[];
  text: string;
}

/**
 * The other origins whose printed share fell most from `a` to `b`: every
 * ORIGIN in the denominator with a share at `a` (never Korea, never a special
 * code or aggregate — `Shares.ordered` holds origins only), its printed points
 * of change, falls of FELL_MIN_PP or more only, most negative first (a larger
 * earlier share first among equal falls). Up to FELL_MAX — and every origin
 * whose fall prints the same as the last one named, so a printed tie at the
 * cut is never broken silently.
 */
function fellBetween(decl: MarketDecl, a: Shares, b: Shares): FellItem[] {
  const after = new Map(b.ordered.map((o) => [o.code, o.share]));
  const falls = a.ordered
    .filter((o) => o.code !== decl.korea && decl.kind(o.code) === "origin")
    .map((o) => {
      const to = after.get(o.code) ?? 0;
      return { code: o.code, name: decl.name(o.code), from: o.share, to, pp: printedPp(o.share, to) };
    })
    .filter((f) => f.pp <= -FELL_MIN_PP)
    .sort((x, y) => x.pp - y.pp || y.from - x.from || x.code.localeCompare(y.code));
  if (falls.length <= FELL_MAX) return falls;
  const cut = falls[FELL_MAX - 1].pp;
  return falls.filter((f, i) => i < FELL_MAX || f.pp === cut);
}

/** A span's head: "2015 to 2025" (the long run) · "12 months to Aug 2026 against a year earlier" (the latest year). */
export function fellHead(f: Pick<FellSpan, "span" | "from" | "to">): string {
  return f.span === "long" ? `${f.from} to ${f.to}` : `${f.to} against a year earlier`;
}

/** One origin's fall: "the US 19.8% → 7.9% (−11.9pp)" — the view sets each on one line, never split. */
export function fellItemText(f: FellItem): string {
  return `${inText(f.name)} ${pctText(f.from)} → ${pctText(f.to)} (${ppText(f.pp)})`;
}

/** "2015 to 2025: the US 19.8% → 7.9% (−11.9pp), France 33.3% → 23.7% (−9.6pp) and the UK 6.7% → 2.2% (−4.5pp)." */
export function fellText(head: string, items: readonly FellItem[]): string {
  return `${head}: ${listJoin(items.map(fellItemText))}.`;
}

function point(decl: MarketDecl, s: Shares, others: string[], label: string, end: Period): ImportPoint {
  const shareOf = (code: string) => s.ordered.find((o) => o.code === code)?.share ?? 0;
  return { label, end, korea: s.korea, others: others.map(shareOf), rank: s.rank, segment: segmentOf(end) };
}

/** One market's view, or null when it has no full 12-month window. `quarters`: its stored quarterly history, for calendar years only. */
export function buildMarketView(decl: MarketDecl, rows: ImportObs[], quarters: readonly ImportQtrObs[] = []): ImportMarketView | null {
  const months = monthsOf(decl, rows);
  const qcells = quartersOf(decl, quarters);
  const banked = [...months.keys()].sort();
  if (!banked.length) return null;
  const newest = banked[banked.length - 1];
  // The latest full window: from the newest month back, the first end whose twelve months are all banked.
  let latestEnd: Period | null = null;
  let latest: Shares | null = null;
  for (let i = banked.length - 1; i >= 0 && !latest; i--) {
    const s = sharesOver(decl, months, windowMonths(banked[i]));
    if (s) {
      latest = s;
      latestEnd = banked[i];
    }
  }
  if (!latest || !latestEnd) return null;
  const otherCodes = latest.ordered.filter((o) => o.code !== decl.korea && decl.kind(o.code) === "origin").slice(0, 2).map((o) => o.code);
  const label = (end: Period) => `12 months to ${monthLabel(end)}`;
  const latestPt = point(decl, latest, otherCodes, label(latestEnd), latestEnd);

  // Like for like: the 24 months of the two windows all banked, on or after
  // the market's first like-for-like month, and inside one segment.
  const priorEnd = addMonths(latestEnd, -12);
  const span24 = Array.from({ length: 24 }, (_, k) => addMonths(latestEnd!, k - 23));
  const priorShares = sharesOver(decl, months, span24) ? sharesOver(decl, months, windowMonths(priorEnd)) : null;
  const priorPt = priorShares ? point(decl, priorShares, otherCodes, label(priorEnd), priorEnd) : null;
  const change = priorPt ? latestPt.korea - priorPt.korea : null;

  const years: ImportPoint[] = [];
  const yearShares = new Map<ImportPoint, Shares>();
  for (let y = periodYear(decl.from); y <= periodYear(newest); y++) {
    const s = calendarYearShares(decl, months, qcells, y);
    if (!s) continue;
    const p = point(decl, s, otherCodes, String(y), makePeriod(y, 12));
    years.push(p);
    yearShares.set(p, s);
  }

  // The long run: the first and the newest calendar year drawn in the latest segment — two complete, like-for-like years.
  const run = years.filter((y) => y.segment === years[years.length - 1]?.segment);
  const ends = run.length >= 2 ? ([run[0], run[run.length - 1]] as const) : null;
  // Row B over the same two years, then over row A's own two windows (only where its change is shown).
  const fell: FellSpan[] = [];
  if (ends) {
    const items = fellBetween(decl, yearShares.get(ends[0])!, yearShares.get(ends[1])!);
    const span = { span: "long", from: ends[0].label, to: ends[1].label } as const;
    if (items.length) fell.push({ ...span, items, text: fellText(fellHead(span), items) });
  }
  if (priorShares && priorPt) {
    const items = fellBetween(decl, priorShares, latest);
    const span = { span: "year", from: priorPt.label, to: latestPt.label } as const;
    if (items.length) fell.push({ ...span, items, text: fellText(fellHead(span), items) });
  }
  // Row C on row A's two windows, only where its change is shown.
  const weight = priorPt ? weightRow(decl, months, latestEnd, latestPt.korea) : null;

  const others = otherCodes.map((code) => ({ code, name: decl.name(code) }));
  const ch = priorPt ? changeText(latestPt, priorPt) : null;
  const readsAs: string[] = [];
  const largest = latest.ordered.find((o) => o.code !== decl.korea && decl.kind(o.code) === "origin");
  if (latest.rank.n === 1 && !latest.rank.joint.length && largest) readsAs.push(`Ahead of ${inText(decl.name(largest.code))} (${pctText(largest.share)}).`);
  else if (latest.rank.n === 2 && !latest.rank.joint.length && largest) readsAs.push(`Behind ${inText(decl.name(largest.code))} (${pctText(largest.share)}).`);
  else if (latest.rank.n > 2 && largest) readsAs.push(`${capitalise(inText(decl.name(largest.code)))} is the largest (${pctText(largest.share)}).`);
  if (latest.rank.n === 1 && !latest.rank.joint.length) {
    // The newest calendar year the latest window can follow: its own year when it ends in December.
    const through = periodMonth(latestEnd) === 12 ? periodYear(latestEnd) : periodYear(latestEnd) - 1;
    const first = years.length ? firstWholeYear(decl, years[years.length - 1].segment) : periodYear(decl.from);
    // The origin ahead of Korea in a year — named only where Korea was 2nd, so it is the one origin printed above it.
    const s = streakText(years, (p) => (p.rank.ahead[0] ? inText(p.rank.ahead[0]) : null), { first, through, latestIsYear: periodMonth(latestEnd) === 12 });
    if (s) readsAs.push(s);
  }
  // A share rises when Korea's imports grow faster than the rest's — or fall less: the sentence holds in a shrinking market too.
  if (ch?.tone === "up") readsAs.push(`A rising share means imports from Korea grew faster, or fell less, than ${decl.otherImports}.`);
  if (ch?.tone === "down") readsAs.push(`A falling share means imports from Korea grew more slowly, or fell more, than ${decl.otherImports}.`);

  return {
    reporter: decl.reporter,
    title: decl.title,
    subLine: [decl.subLine, decl.lagLine?.(newest)].filter((x): x is string => Boolean(x)).join(" ") || null,
    ...(decl.notice ? { notice: decl.notice(weight !== null) } : {}),
    latest: latestPt,
    prior: priorPt,
    change,
    others,
    years,
    fell,
    weight,
    text: {
      figure: `${pctText(latestPt.korea)} ${decl.figureOf} · 12 months to ${monthLabel(latestEnd)}`,
      rank: rankText(latest.rank, decl.rankScope),
      change: ch?.text ?? null,
      tone: ch?.tone ?? null,
      readsAs,
      longRun: ends ? longRunText(ends[0], ends[1]) : null,
      fellLabel: decl.fellLabel,
      fellReadsAs: fell.length ? fellReadsAs(decl.otherImports) : null,
    },
    newest,
  };
}

export const IMPORT_FIXTURE_BANNER = "Fixture — public files captured on 6–7 Oct 2026 (Japan), 7 and 15 Oct 2026 (EU-27), 12 and 16 Oct 2026 (US) and 19 Oct 2026 (Australia, trimmed), not the stored figures";
export const IMPORT_FIXTURE_NOTE = "Local development only: real e-Stat and Comext files, Census API answers and NFDH files under the test fixtures, read through the real parsers.";
/** The US-only preview (importsUsFixtureEnabled): stored Japan and EU-27 blocks, the US block from the captured answers. */
export const IMPORT_US_FIXTURE_BANNER = "Fixture — the US block is Census API answers captured on 12 and 16 Oct 2026, not stored figures";
export const IMPORT_US_FIXTURE_NOTE = "Local preview only, until the US is stored: Japan and the EU-27 are the stored figures; the US block reads the captured answers through the real parser.";

export function buildImportPayload(input: {
  rows: ImportObs[];
  /** Stored quarters (Australia's history before Jul 2020); absent: none. */
  quarters?: readonly ImportQtrObs[];
  now: Date;
  source: "banked" | "fixture";
  provisioned: boolean;
  /** The US block is the captured answers, the rest stored (the US-only preview). */
  usFixture?: boolean;
}): ImportPayload {
  const markets = IMPORT_MARKETS.map((d) => buildMarketView(d, input.rows, input.quarters ?? [])).filter((m): m is ImportMarketView => m != null);
  const banner =
    input.source === "fixture"
      ? { banner: IMPORT_FIXTURE_BANNER, bannerNote: IMPORT_FIXTURE_NOTE }
      : input.usFixture
        ? { banner: IMPORT_US_FIXTURE_BANNER, bannerNote: IMPORT_US_FIXTURE_NOTE }
        : {};
  return {
    generatedAt: input.now.toISOString(),
    source: input.source,
    provisioned: input.provisioned,
    markets,
    ...banner,
  };
}

/* ── Chart helpers (client) ─────────────────────────────────────────── */

/** A month's position on the true time axis: the END of the month, in months since year 0. */
export function monthPos(p: Period): number {
  return periodYear(p) * 12 + periodMonth(p);
}

/** "Aug 26" — the latest window's axis label. */
export function shortMonthYear(p: Period): string {
  return `${monthLabel(p).slice(0, 3)} ${String(periodYear(p)).slice(2)}`;
}
