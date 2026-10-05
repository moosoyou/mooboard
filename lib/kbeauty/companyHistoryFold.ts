import type {
  CompanyHistoryRecord,
  Comparator,
  HistoryBasis,
  HistoryEvent,
  HistoryPoint,
  HistorySeries,
  HistoryView,
  LinkClass,
  PointFlag,
  PointHow,
  PointKey,
  QualityWindow,
  QuarterKey,
} from "./companyHistory/types";
import { MAPPING_NOTE } from "./companyDrivers";
import { codesFor, fmtPct, fmtPp, marketWindow, quarterMonths, readMonths, regionsInSentence, type MarketContext, type Withheld } from "./companyFold";
import { SMALL_LINE_KRW_MN_PER_MONTH, SMALL_LINE_LABEL } from "./companyRules";
import type { FxAverage } from "./fx";
import { CUSTOMS_BANK_FROM } from "./trade";
import { addMonths, makePeriod, monthLabel, periodRange, quarterKey, type Period } from "./tradePeriods";
import { NAMED_PARTNERS, REGIONS, WORLD, seriesLabel, type SeriesKey } from "./tradeRegions";

/**
 * The ten-year company fold (Release 3). Pure and client-safe: a declared
 * history record (companyHistory/*.ts), banked customs cells and USD/KRW
 * averages in; per-quarter numbers, counts and templated sentences out. No
 * clock, no I/O.
 *
 * It applies Release 1's identity quarter by quarter —
 *
 *     company USD growth  =  market growth  +  difference (pp)
 *
 * for each disclosed line against Korea Customs exports (FOB USD) to the
 * export regions the line maps to, over the same three months a year apart,
 * one disclosure basis per view. The market side is the Companies fold's own
 * market window (companyFold.marketWindow, exported, not copied), so the two
 * views can never disagree on what a market window is.
 *
 * THE LIKE-FOR-LIKE RULE. A quarter-on-year-earlier comparison for a line at
 * quarter q is WITHHELD when
 *  · a declared event d on the line satisfies start(q−4) < d ≤ end(q) — an
 *    event dated only to the month, the quarter or the year is taken as the
 *    whole range, and withholds every comparison ANY day of it could touch;
 *  · or its declared window says so (declared windows come from the verified
 *    research; a test asserts none is looser than the rule, and the fold
 *    withholds the union of the two, so the rule is a floor at runtime too);
 *  · or q or q−4 lies in a declared quality window, or carries a flag that
 *    holds it (conflict, suspect, not separable);
 *  · or the year-earlier quarter is under the small-base bar
 *    (SMALL_LINE_KRW_MN_PER_MONTH, ₩3bn a quarter).
 * The trailing-four-quarter measure applies the same rule to its whole
 * eight-quarter span (start(q−7) < d ≤ end(q); any of the eight quarters in a
 * window or held), and a half-year row to its two halves. Nothing is ever
 * adjusted: a withheld quarter is a gap on the chart, its as-filed rate stays
 * in the table, and an event's disclosed size is printed beside it.
 *
 * Withheld company side and an unread market are different things, kept
 * apart: the first is the company's perimeter (amber tick, standing), the
 * second the export feed (amber "not read", heals when the bank fills in). A
 * quarter whose market window starts before the customs bank is neither — it
 * is simply before the comparison span, and not counted. The span is the
 * bank's whether or not it could be read: with the export store down the
 * quarters before CUSTOMS_BANK_FROM stay outside it, so a failed read never
 * widens "since 4Q17" or calls a quarter the bank can never hold "not read".
 *
 * A year-earlier quarter under the small-base bar is withheld too (no rate on
 * a tiny base), but it is not a perimeter break: the view draws it neutral
 * and the summary counts it apart (`smallBaseOnly`, `HistoryCounts.small`).
 */

// ─── Quarter arithmetic ─────────────────────────────────────────────────────

const Q_RE = /^(\d{4})-Q([1-4])$/;
const H_RE = /^(\d{4})-H1$/;

function qParts(q: string): [number, number] {
  const m = Q_RE.exec(q);
  if (!m) throw new Error(`not a quarter: ${q}`);
  return [Number(m[1]), Number(m[2])];
}

export function isQuarterKey(k: string): k is QuarterKey {
  return Q_RE.test(k);
}

export function addQuarters(q: string, n: number): QuarterKey {
  const [y, k] = qParts(q);
  const i = y * 4 + (k - 1) + n;
  return `${Math.floor(i / 4)}-Q${(i % 4) + 1}` as QuarterKey;
}

/** Quarters from `a` to `b`, inclusive. */
export function quarterRange(a: string, b: string): QuarterKey[] {
  const out: QuarterKey[] = [];
  for (let q = a as QuarterKey; q <= b; q = addQuarters(q, 1)) out.push(q);
  return out;
}

function lastDay(p: Period): string {
  const [y, m] = p.split("-").map(Number);
  return `${p}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
}

/** First ISO day of the quarter. */
export function quarterStart(q: string): string {
  const [y, k] = qParts(q);
  return `${makePeriod(y, k * 3 - 2)}-01`;
}

/** Last ISO day of the quarter. */
export function quarterEnd(q: string): string {
  const [y, k] = qParts(q);
  return lastDay(makePeriod(y, k * 3));
}

export function quarterOfDate(iso: string): QuarterKey {
  return quarterKey(iso.slice(0, 7)) as QuarterKey;
}

/** "2026-Q2" → "2Q26"; "2023-H1" → "H1 2023". */
export function pointLabel(k: string): string {
  const h = H_RE.exec(k);
  if (h) return `H1 ${h[1]}`;
  const [y, n] = qParts(k);
  return `${n}Q${String(y).slice(2)}`;
}

function halfMonths(year: number): Period[] {
  return periodRange(makePeriod(year, 1), makePeriod(year, 6));
}

// ─── The rule ───────────────────────────────────────────────────────────────

/** Quarters back to the base of a comparison: 4 for a quarter on the same quarter a year earlier, 7 for a trailing year on the one before. */
export type Span = 4 | 7;

/**
 * Does an event dated anywhere in [from, to] fall in the comparison of `q`
 * against `q − back`? The rule start(q−back) < d ≤ end(q), for some d in the
 * range: true when from ≤ end(q) and to > start(q−back).
 */
export function ruleWithholds(date: { from: string; to: string }, q: string, back: Span): boolean {
  return date.from <= quarterEnd(q) && date.to > quarterStart(addQuarters(q, -back));
}

/** The quarters an event withholds under the rule alone (single-quarter mode by default). */
export function ruleWindow(date: { from: string; to: string }, back: Span = 4): { from: QuarterKey; to: QuarterKey } {
  const first = quarterOfDate(date.from);
  const qTo = quarterOfDate(date.to);
  const last = addQuarters(qTo, back - (date.to === quarterStart(qTo) ? 1 : 0));
  return { from: first, to: last };
}

/** Is `q` inside the event's declared window, stretched for a trailing year (three more quarters)? */
function declaredHolds(e: HistoryEvent, q: string, back: Span): boolean {
  if (!e.withholds) return false;
  return q >= e.withholds.from && q <= addQuarters(e.withholds.to, back - 4);
}

/** A flag that holds the point (and every comparison that uses it). */
export const HOLDING_FLAGS: PointFlag[] = ["conflict", "suspect", "not_separable"];

/**
 * Withheld for the small-base bar and nothing else: like-for-like on the
 * company's perimeter, but no rate on a year-earlier figure that small. Not a
 * break, so the view draws it neutral (the board's small base is never amber)
 * and the summary counts it apart. companyHistoryView keeps a twin (it may
 * import only types from this module); a test pins the two equal.
 */
export function smallBaseOnly(p: { state: HistoryPointState; reasons: HistoryReason[] }): boolean {
  return p.state === "withheld" && p.reasons.length > 0 && p.reasons.every((r) => r.kind === "small_base");
}

const FLAG_WORDS: Record<PointFlag, string> = {
  conflict: "two prints of the quarter disagree",
  suspect: "the as-filed figure cannot be read as the quarter's sales",
  not_separable: "the quarter mixes two allocation bases",
  half: "half-year row",
  derived_restated_fy: "derived from a restated full year",
};

// ─── Comparator ─────────────────────────────────────────────────────────────

/** Runtime twin of the type guarantee: a `none` link carries no regions, and a linked one at least one. */
export function assertComparator(c: Comparator, where: string): void {
  if (c.link === "none") {
    if ((c as { regions?: unknown }).regions !== undefined) throw new Error(`${where}: a 'none' link cannot carry regions`);
    return;
  }
  if (!c.regions?.length) throw new Error(`${where}: a '${c.link}' link needs at least one region`);
}

export const LINK_NOTE: Record<LinkClass, string> = {
  shipment:
    "A Korean entity's own revenue that its geographic note books outside Korea, set against Korea's exports to the same places: both are mostly goods leaving Korea, but the line includes sales to the company's own overseas subsidiaries (and whatever services or royalties the filing books there), and the customs figure every other exporter.",
  market:
    "The group's revenue in the region, set against Korea's exports into it: the line includes output made abroad, and the customs figure every other Korean exporter.",
  proxy:
    "Where the line's sales finally go abroad is not disclosed — most of it goes to Korean brand owners who do the exporting — so it is set against Korea's total cosmetics exports as a stand-in.",
  none: "No export comparison.",
};

/**
 * The composite note for a line set against the World alone. MAPPING_NOTE's
 * composite sentence says several export regions are summed; a World-only
 * line (an ODM's direct exports, every destination in one figure) reads one
 * series, so it gets its own words.
 */
export const WORLD_COMPOSITE_NOTE =
  "The line spans every export destination in undisclosed proportions; it is set against Korea's exports to the World, so the World's own country mix stands in for the company's.";

/** The mapping chip's note: Release 1's vocabulary, except a World-only composite. */
export function mappingNoteFor(c: Comparator): string | null {
  if (c.link === "none") return null;
  if (c.mapping === "composite" && c.regions.length === 1 && c.regions[0] === WORLD) return WORLD_COMPOSITE_NOTE;
  return MAPPING_NOTE[c.mapping];
}

/** Every partner the record's comparators read, plus World (the bank's completeness check reads it). */
export function historyPartners(record: CompanyHistoryRecord): string[] {
  const set = new Set<string>([WORLD]);
  for (const s of record.series) {
    if (s.comparator.link === "none") continue;
    for (const k of s.comparator.regions) {
      if (k === "WORLD") continue;
      if (k === "ROW") {
        for (const p of NAMED_PARTNERS) set.add(p);
        continue;
      }
      for (const m of REGIONS.find((r) => r.key === k)!.members) set.add(m.iso2);
    }
  }
  return [...set].sort();
}

/**
 * Every period key whose USD/KRW average the record needs: all points of every
 * series from `fromYear` (2015: KRW=X is read from FX_HISTORY_FROM, and the
 * customs bank starts later still, so an earlier period is never compared).
 */
export function historyFxKeys(record: CompanyHistoryRecord, fromYear = 2015): string[] {
  return [...new Set(record.series.flatMap((s) => s.points.map((p) => p.q)))].filter((k) => Number(k.slice(0, 4)) >= fromYear).sort();
}

/** The earliest month a comparison of the record could need: a year before its first point. */
export function historyFirstMonth(record: CompanyHistoryRecord): Period {
  const first = record.series
    .flatMap((s) => s.points.map((p) => p.q))
    .map((k) => (isQuarterKey(k) ? quarterMonths(k)[0] : makePeriod(Number(k.slice(0, 4)), 1)))
    .sort()[0];
  return addMonths(first, -12);
}

// ─── Output types ───────────────────────────────────────────────────────────

/**
 * Why a comparison is not like-for-like — by reference, so a reason repeated
 * over many quarters costs a few bytes: an event or window id (its words are
 * in `events` / `windows`), a held point (its note is on the point), or the
 * small-base bar on the year-earlier period `q`.
 */
export type HistoryReason =
  | { kind: "event"; id: string }
  | { kind: "window"; id: string }
  | { kind: "flag"; q: string; flag: PointFlag }
  | { kind: "small_base"; q: string };

/**
 *  · compared         like-for-like, market read, USD rate read: a difference;
 *  · like_for_like    like-for-like on a line with no comparator;
 *  · withheld         the company side is not like-for-like (amber tick);
 *  · market_withheld  like-for-like, but the export market was not read in
 *                     full, or broke, or is under its small base;
 *  · fx_withheld      like-for-like, but a USD/KRW average is missing (KRW kept);
 *  · before_bank      the comparison's market window starts before the
 *                     customs bank: outside the span, not counted;
 *  · no_prior         the run has no point a year earlier;
 *  · not_disclosed    this quarter or its base is not disclosed (grey).
 */
export type HistoryPointState = "compared" | "like_for_like" | "withheld" | "market_withheld" | "fx_withheld" | "before_bank" | "no_prior" | "not_disclosed";

export interface HistoryMarket {
  /** Fractional, null when withheld. */
  growth: number | null;
  /** USD over the window and the year-earlier one. */
  current: number | null;
  prior: number | null;
  withheld?: Withheld | { kind: "before_bank"; text: string };
}

export interface HistoryPointFold {
  q: string;
  label: string;
  /** The run this point comes from. */
  series: string;
  basis: HistoryBasis;
  /** As filed (a trailing point: the four quarters summed). */
  krwMn: number | null;
  how?: PointHow;
  flag?: PointFlag;
  source?: string;
  derivation?: string;
  note?: string;
  /** KRW per USD for the period (a trailing point: null — each quarter has its own). */
  fx: number | null;
  usdMn: number | null;
  prior: { q: string; krwMn: number | null; usdMn: number | null } | null;
  /** As filed, against the year-earlier period on the same run — shown in the table even when withheld. */
  yoy: { krw: number | null; usd: number | null };
  likeForLike: boolean;
  reasons: HistoryReason[];
  market: HistoryMarket | null;
  /** Company USD growth − market growth, pp; only when compared. */
  diffPp: number | null;
  state: HistoryPointState;
  /** Events dated in this quarter on this line (neutral lettered markers). */
  markers: { id: string; marker: string }[];
}

export interface HistoryCounts {
  /** Comparable span: both periods disclosed, the market window inside the bank. */
  n: number;
  /** Like-for-like on the company side. */
  lfl: number;
  /** Compared: like-for-like, the market read and both USD/KRW averages read. */
  k: number;
  /** The company above its market (difference > 0) in a of k. */
  a: number;
  /** Like-for-like, but the export market not read in full (`market_withheld`). */
  unread: number;
  /** Like-for-like and the market read, but a USD/KRW average missing (`fx_withheld`): KRW kept. */
  fxMissing: number;
  /** Withheld for the small-base bar alone (`smallBaseOnly`): no rate, but not a perimeter break. */
  small: number;
  since: string | null;
  latestFour: { q: string; label: string; diffPp: number | null; state: HistoryPointState; smallBase: boolean }[];
}

export interface HistoryRunning {
  quarter: string;
  label: string;
  months: number;
  of: 3;
  monthsIn: Period[];
  market: HistoryMarket;
  /** The company's own comparison for this quarter will be withheld when filed (a declared event covers it). */
  companyWithheld: string | null;
}

export interface HistoryMix {
  window: "first" | "last";
  from: Period;
  to: Period;
  shares: { key: SeriesKey; label: string; share: number }[];
}

export interface HistoryLineFold {
  id: string;
  label: string;
  compared: boolean;
  listedOnly?: string;
  notCompared?: string;
  comparator: Comparator;
  linkNote: string;
  mappingNote: string | null;
  regions: { key: SeriesKey; label: string }[];
  note: string;
  /** The runs on the axis, oldest first; the UI draws a divider where one starts. */
  runs: { series: string; basis: HistoryBasis; from: string; to: string; label: string }[];
  quarters: HistoryPointFold[];
  trailing: HistoryPointFold[];
  halves: HistoryPointFold[];
  running: HistoryRunning | null;
  /** For a composite comparator: each member's share of it at the first and last 12-month windows read in full. */
  mix: { windows: HistoryMix[]; note: string | null } | null;
  /** The line's share of total revenue by fiscal year (the latest year to date). */
  share: { period: string; share: number | null }[];
  counts: { quarter: HistoryCounts; trailing: HistoryCounts };
  /** The stat boxes: the line's latest disclosed quarter. */
  latest: {
    q: string;
    label: string;
    usd: number | null;
    krw: number | null;
    market: number | null;
    diffPp: number | null;
    state: HistoryPointState;
    withheld: string | null;
  } | null;
  /** `readsAs` reads the newest single quarter compared, `trailingReadsAs` the newest trailing year: the card prints the one its Measure shows. */
  text: { summary: string | null; trailingSummary: string | null; readsAs: string | null; trailingReadsAs: string | null; limit: string };
}

export interface HistoryViewFold {
  basis: HistoryView["basis"];
  isDefault: boolean;
  chip: string;
  note: string;
  /** "filings through 2Q26 · exports through Aug 2026 · since 4Q17". */
  header: string;
  /** "China and Other Asia accounted for 14.5% of H1 2026 revenue on this basis (₩469.2bn of ₩3,234.0bn)." */
  coverage: string | null;
  lines: HistoryLineFold[];
}

export interface HistoryEventFold extends Omit<HistoryEvent, "marker"> {
  /** Its chart letter, unique within the company (eventLetters); null for an event on no drawn line. */
  marker: string | null;
  /** 1-based, in date order: the break list's numbering. */
  number: number;
  /** The quarters it withholds (single-quarter mode), rule ∪ declared; null for a note. */
  window: { from: QuarterKey; to: QuarterKey } | null;
  rule: { from: QuarterKey; to: QuarterKey } | null;
}

export interface CompanyHistoryFold {
  companyId: string;
  name: string;
  ticker: string;
  throughQuarter: QuarterKey;
  throughLabel: string;
  defaultBasis: HistoryView["basis"];
  header: string;
  limit: string | null;
  notes: string[];
  /** The customs bank's span, as read. */
  bank: { from: Period | null; through: Period | null };
  views: HistoryViewFold[];
  events: HistoryEventFold[];
  windows: QualityWindow[];
  state: "complete" | "partial";
  gaps: string[];
  reviewed: string;
  sources: CompanyHistoryRecord["sources"];
}

export interface HistoryFoldInput {
  record: CompanyHistoryRecord;
  /** Null when the export store could not be read or is not connected. */
  market: MarketContext | null;
  marketUnavailable?: string;
  /** USD/KRW averages by period key ("2026-Q2", "2023-H1"). */
  fx: Map<string, FxAverage>;
}

// ─── Templated sentences ────────────────────────────────────────────────────

/**
 * Stems no generated sentence may contain — the board's causal and verdict
 * words (the same list Release 2's signalsText uses). A sentence states a
 * difference; whether it is good news is the reader's call.
 */
export const BANNED_WORDS = ["correlat", "track", "lead", "lag", "explain", "driv", "predict", "outperform", "beat", "strong", "weak", "healthy", "sustainab", "premium"];

const moved = (x: number, plural = false) => {
  const r = Number((x * 100).toFixed(1));
  return r > 0 ? `rose ${fmtPct(x).replace(/^[+−]/, "")}` : r < 0 ? `fell ${fmtPct(x).replace(/^[+−]/, "")}` : plural ? "were unchanged" : "was unchanged";
};

const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** "Asia (아시아)" → "Asia revenue"; "Parent direct exports" → "parent direct exports". */
function lineNoun(label: string): string {
  const short = label.split(" (")[0].trim();
  if (short === "Other") return "revenue booked as Other";
  if (/revenue|exports|sales/i.test(short)) return /^Parent\b/.test(short) ? short[0].toLowerCase() + short.slice(1) : short;
  return `${short} revenue`;
}

const bn = (krwMn: number) => `₩${(krwMn / 1000).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}bn`;
const pct1 = (x: number) => `${(x * 100).toFixed(1)}%`;

function listWords(xs: string[]): string {
  if (xs.length <= 1) return xs.join("");
  return `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

/** A reason in words: the event's label, the window's why, the held point's note, or the small-base bar. */
export function reasonText(record: Pick<CompanyHistoryRecord, "events" | "windows" | "series">, seriesId: string, r: HistoryReason): string {
  if (r.kind === "event") return record.events.find((e) => e.id === r.id)?.label ?? r.id;
  if (r.kind === "window") return record.windows.find((w) => w.id === r.id)?.why ?? r.id;
  if (r.kind === "flag") {
    const p = record.series.find((s) => s.id === seriesId)?.points.find((x) => x.q === r.q);
    return `${pointLabel(r.q)}: ${p?.note ?? FLAG_WORDS[r.flag]}`;
  }
  return `${pointLabel(r.q)} is under the small-base bar (₩${SMALL_LINE_KRW_MN_PER_MONTH / 1000}bn a month)`;
}

function limitFor(record: CompanyHistoryRecord, s: HistorySeries): string {
  // A line's own limit first: the company-wide one can be wrong for one of its lines (an ODM's direct exports), and
  // it never applies to a line with no comparison at all (Kolmar's parent China).
  if (s.limit) return s.limit;
  const c = s.comparator;
  if (c.link === "none") return "No export comparison.";
  if (record.limit) return record.limit;
  const regions = regionsInSentence([...c.regions]);
  const summed = c.regions.length > 1 ? ` The ${NUMBER_WORDS[c.regions.length] ?? c.regions.length} regions are summed, so their own mix stands in for the line's.` : "";
  if (c.link === "shipment")
    return `The line is ${record.name}'s own revenue that its geographic note books in this region (the filing does not state on what basis), including sales to its own subsidiaries; the exports to ${regions} count every Korean exporter.${summed}`;
  if (c.link === "proxy") return `Where ${record.name}'s sales finally go abroad is not disclosed; Korea's total cosmetics exports to the World are a stand-in.`;
  return `Exports are Korea-reported shipments to ${regions}, not ${record.name}'s sales: they include other companies' goods and miss output made abroad.${summed}`;
}

// ─── The fold ───────────────────────────────────────────────────────────────

const smallBar = (months: number) => SMALL_LINE_KRW_MN_PER_MONTH * months;

interface Ctx {
  record: CompanyHistoryRecord;
  market: MarketContext | null;
  marketUnavailable?: string;
  fx: Map<string, FxAverage>;
  /** The bank's first month: as read, or CUSTOMS_BANK_FROM when nothing was read. */
  bankFrom: Period;
  events: HistoryEvent[];
  /** Event id → its chart letter (eventLetters); an event on no drawn line has none. */
  letters: Map<string, string>;
  windows: QualityWindow[];
}

const rateOf = (fx: Map<string, FxAverage>, key: string) => {
  const r = fx.get(key)?.rate;
  return r != null && r > 0 ? r : null;
};

function marketFor(c: Ctx, s: HistorySeries, cur: Period[], prior: Period[]): HistoryMarket | null {
  const comp = s.comparator;
  if (comp.link === "none" || !s.compared) return null;
  // Before the bank first, store read or not: a quarter outside the span is never "not read".
  if (prior[0] < c.bankFrom) return { growth: null, current: null, prior: null, withheld: { kind: "before_bank", text: `The customs bank starts ${monthLabel(c.bankFrom)}.` } };
  if (!c.market) return { growth: null, current: null, prior: null, withheld: { kind: "unavailable", text: c.marketUnavailable ?? "Korea Customs exports are not available." } };
  const r = marketWindow(c.market, [...comp.regions], s.buckets, cur, prior);
  return { growth: r.growth, current: r.current, prior: r.prior, ...(r.withheld ? { withheld: r.withheld } : {}) };
}

function markersFor(c: Ctx, s: HistorySeries, q: string): { id: string; marker: string }[] {
  const out: { id: string; marker: string }[] = [];
  for (const e of c.events) {
    const marker = c.letters.get(e.id);
    if (marker && e.lines.includes(s.id) && (e.markerQuarter ?? quarterOfDate(e.date.from)) === q) out.push({ id: e.id, marker });
  }
  return out;
}

/** Events in date order — the break list's numbering. */
function eventsInDateOrder(events: HistoryEvent[]): HistoryEvent[] {
  return [...events].sort((a, b) => (a.date.from < b.date.from ? -1 : a.date.from > b.date.from ? 1 : 0));
}

/**
 * Series a 10-year chart draws: every run of a line whose current series is
 * compared, has a comparator and is not merely listed — the view's isDrawn,
 * on the record.
 */
export function drawnSeries(record: Pick<CompanyHistoryRecord, "views" | "series">): Set<string> {
  const out = new Set<string>();
  for (const v of record.views)
    for (const l of v.lines) {
      const main = record.series.find((s) => s.id === l.series[l.series.length - 1]);
      if (main && main.compared && main.comparator.link !== "none" && !main.listedOnly) for (const id of l.series) out.add(id);
    }
  return out;
}

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/**
 * One letter per event, never two events on one letter — on a chart, in the
 * card's break list and in Reference's register alike. Letters mark the
 * 10-year chart, so only an event on a line it draws gets one (drawnSeries).
 * In date order each takes its declared letter (T = Tata Harper, C = COSRX)
 * unless an earlier event of the company holds it, else the next free letter
 * after it, wrapping at Z. The declared letters repeated (LG H&H's two
 * Whoo distributors were both M, three Japan acquisitions J, Kolmar's notes
 * all N), and LG H&H declares 30 events against 26 letters — 12 of them on
 * its two drawn lines. An event on no drawn line is known by its number.
 */
export function eventLetters(record: Pick<CompanyHistoryRecord, "events" | "views" | "series">): Map<string, string> {
  const drawn = drawnSeries(record);
  const used = new Set<string>();
  const out = new Map<string, string>();
  for (const e of eventsInDateOrder(record.events)) {
    if (!e.lines.some((id) => drawn.has(id))) continue;
    const start = Math.max(0, ALPHABET.indexOf(e.marker));
    for (let k = 0; k < ALPHABET.length; k++) {
      const letter = ALPHABET[(start + k) % ALPHABET.length];
      if (used.has(letter)) continue;
      used.add(letter);
      out.set(e.id, letter);
      break;
    }
  }
  return out;
}

/** Why the company side of a comparison is not like-for-like, for a quarter span. */
function companyReasons(c: Ctx, s: HistorySeries, q: string, back: Span, pts: Map<string, HistoryPoint>): HistoryReason[] {
  const out: HistoryReason[] = [];
  for (const e of c.events) {
    if (e.effect !== "withhold" || !e.lines.includes(s.id)) continue;
    if (ruleWithholds(e.date, q, back) || declaredHolds(e, q, back)) out.push({ kind: "event", id: e.id });
  }
  // The quarters whose figures the comparison uses: q and q−4, or all eight of a trailing pair.
  const used = back === 4 ? [addQuarters(q, -4), q] : quarterRange(addQuarters(q, -7), q);
  for (const w of c.windows) {
    if (!w.lines.includes(s.id)) continue;
    if (used.some((u) => u >= w.from && u <= w.to)) out.push({ kind: "window", id: w.id });
  }
  for (const u of used) {
    const p = pts.get(u);
    if (p?.flag && HOLDING_FLAGS.includes(p.flag)) out.push({ kind: "flag", q: u, flag: p.flag });
  }
  return out;
}

function stateOf(s: HistorySeries, reasons: HistoryReason[], usd: number | null, m: HistoryMarket | null): HistoryPointState {
  // Before the customs bank the quarter is outside the comparison span altogether, like-for-like or not.
  if (m?.withheld?.kind === "before_bank") return "before_bank";
  if (reasons.length) return "withheld";
  if (!s.compared || s.comparator.link === "none") return "like_for_like";
  if (!m || m.growth == null) return "market_withheld";
  if (usd == null) return "fx_withheld";
  return "compared";
}

function growth(cur: number | null, prior: number | null): number | null {
  return cur != null && prior != null && prior > 0 ? cur / prior - 1 : null;
}

/** Single-quarter points of one run. */
function quarterPoints(c: Ctx, s: HistorySeries): HistoryPointFold[] {
  const pts = new Map(s.points.map((p) => [p.q, p]));
  const out: HistoryPointFold[] = [];
  for (const p of s.points) {
    if (!isQuarterKey(p.q)) continue;
    const q = p.q;
    const pq = addQuarters(q, -4);
    const prior = pts.get(pq) ?? null;
    const rate = rateOf(c.fx, q);
    const usd = p.krwMn != null && rate ? p.krwMn / rate : null;
    const priorRate = prior ? rateOf(c.fx, pq) : null;
    const priorUsd = prior?.krwMn != null && priorRate ? prior.krwMn / priorRate : null;
    const base: HistoryPointFold = {
      q,
      label: pointLabel(q),
      series: s.id,
      basis: s.basis,
      krwMn: p.krwMn,
      how: p.how,
      ...(p.flag ? { flag: p.flag } : {}),
      source: p.source,
      ...(p.derivation ? { derivation: p.derivation } : {}),
      ...(p.note ? { note: p.note } : {}),
      fx: rate,
      usdMn: usd,
      prior: prior ? { q: pq, krwMn: prior.krwMn, usdMn: priorUsd } : null,
      yoy: { krw: null, usd: null },
      likeForLike: false,
      reasons: [],
      market: null,
      diffPp: null,
      state: "no_prior",
      markers: markersFor(c, s, q),
    };
    if (!prior) {
      out.push(base);
      continue;
    }
    if (p.krwMn == null || prior.krwMn == null) {
      out.push({ ...base, state: "not_disclosed" });
      continue;
    }
    const yoyKrw = growth(p.krwMn, prior.krwMn);
    const yoyUsd = growth(usd, priorUsd);
    const reasons = companyReasons(c, s, q, 4, pts);
    if (prior.krwMn < smallBar(3)) reasons.push({ kind: "small_base", q: pq });
    const m = marketFor(c, s, quarterMonths(q), quarterMonths(pq));
    const state = stateOf(s, reasons, yoyUsd, m);
    out.push({
      ...base,
      yoy: { krw: yoyKrw, usd: yoyUsd },
      likeForLike: reasons.length === 0,
      reasons,
      market: m,
      diffPp: state === "compared" ? (yoyUsd! - m!.growth!) * 100 : null,
      state,
    });
  }
  return out;
}

/** Trailing-four-quarter points of one run: the four quarters to q against the four before. */
function trailingPoints(c: Ctx, s: HistorySeries): HistoryPointFold[] {
  const pts = new Map<string, HistoryPoint>(s.points.map((p) => [p.q, p]));
  const quarters = s.points.map((p) => p.q).filter(isQuarterKey);
  const out: HistoryPointFold[] = [];
  for (const q of quarters) {
    const span = quarterRange(addQuarters(q, -7), q);
    if (!span.every((u) => pts.has(u))) continue;
    const cur = span.slice(4);
    const pri = span.slice(0, 4);
    const sum = (qs: string[]) => (qs.every((u) => pts.get(u)!.krwMn != null) ? qs.reduce((t, u) => t + pts.get(u)!.krwMn!, 0) : null);
    const usdSum = (qs: string[]) => {
      let t = 0;
      for (const u of qs) {
        const v = pts.get(u)!.krwMn;
        const r = rateOf(c.fx, u);
        if (v == null || !r) return null;
        t += v / r;
      }
      return t;
    };
    const k = sum(cur);
    const kp = sum(pri);
    const usd = usdSum(cur);
    const usdP = usdSum(pri);
    const base: HistoryPointFold = {
      q,
      // "4 quarters to 2Q26", never "4Q to 2Q26": on this board 4Q26 is the fourth quarter.
      label: `4 quarters to ${pointLabel(q)}`,
      series: s.id,
      basis: s.basis,
      krwMn: k,
      fx: null,
      usdMn: usd,
      prior: { q: pri[3], krwMn: kp, usdMn: usdP },
      yoy: { krw: null, usd: null },
      likeForLike: false,
      reasons: [],
      market: null,
      diffPp: null,
      state: "not_disclosed",
      markers: markersFor(c, s, q),
    };
    if (k == null || kp == null) {
      out.push(base);
      continue;
    }
    const reasons = companyReasons(c, s, q, 7, pts);
    if (kp < smallBar(12)) reasons.push({ kind: "small_base", q: pri[3] });
    const months = (qs: string[]) => qs.flatMap((u) => quarterMonths(u));
    const m = marketFor(c, s, months(cur), months(pri));
    const yoyUsd = growth(usd, usdP);
    const state = stateOf(s, reasons, yoyUsd, m);
    out.push({
      ...base,
      yoy: { krw: growth(k, kp), usd: yoyUsd },
      likeForLike: reasons.length === 0,
      reasons,
      market: m,
      diffPp: state === "compared" ? (yoyUsd! - m!.growth!) * 100 : null,
      state,
    });
  }
  return out;
}

/** Half-year rows: H1 against the H1 a year earlier, where the run has both. */
function halfPoints(c: Ctx, s: HistorySeries): HistoryPointFold[] {
  const halves = new Map(s.points.filter((p) => H_RE.test(p.q)).map((p) => [p.q, p]));
  const qpts = new Map(s.points.map((p) => [p.q, p]));
  const out: HistoryPointFold[] = [];
  for (const [h, p] of halves) {
    const y = Number(h.slice(0, 4));
    const ph = `${y - 1}-H1`;
    const prior = halves.get(ph as PointKey);
    if (!prior) continue;
    const rate = rateOf(c.fx, h);
    const priorRate = rateOf(c.fx, ph);
    const usd = p.krwMn != null && rate ? p.krwMn / rate : null;
    const priorUsd = prior.krwMn != null && priorRate ? prior.krwMn / priorRate : null;
    const reasons: HistoryReason[] = [];
    const span = { from: `${y - 1}-01-01`, to: `${y}-06-30` };
    const quartersIn = [`${y}-Q1`, `${y}-Q2`];
    const used = [`${y - 1}-Q1`, `${y - 1}-Q2`, ...quartersIn];
    for (const e of c.events) {
      if (e.effect !== "withhold" || !e.lines.includes(s.id)) continue;
      const rule = e.date.from <= span.to && e.date.to > span.from;
      if (rule || quartersIn.some((q) => declaredHolds(e, q, 4))) reasons.push({ kind: "event", id: e.id });
    }
    for (const w of c.windows) if (w.lines.includes(s.id) && used.some((u) => u >= w.from && u <= w.to)) reasons.push({ kind: "window", id: w.id });
    for (const k of [ph, h]) {
      const f = qpts.get(k as PointKey)?.flag;
      if (f && HOLDING_FLAGS.includes(f)) reasons.push({ kind: "flag", q: k, flag: f });
    }
    if (prior.krwMn == null || p.krwMn == null) continue;
    if (prior.krwMn < smallBar(6)) reasons.push({ kind: "small_base", q: ph });
    const m = marketFor(c, s, halfMonths(y), halfMonths(y - 1));
    const yoyUsd = growth(usd, priorUsd);
    const state = stateOf(s, reasons, yoyUsd, m);
    out.push({
      q: h,
      label: pointLabel(h),
      series: s.id,
      basis: s.basis,
      krwMn: p.krwMn,
      how: p.how,
      flag: p.flag,
      source: p.source,
      ...(p.note ? { note: p.note } : {}),
      fx: rate,
      usdMn: usd,
      prior: { q: ph, krwMn: prior.krwMn, usdMn: priorUsd },
      yoy: { krw: growth(p.krwMn, prior.krwMn), usd: yoyUsd },
      likeForLike: reasons.length === 0,
      reasons,
      market: m,
      diffPp: state === "compared" ? (yoyUsd! - m!.growth!) * 100 : null,
      state,
      markers: [],
    });
  }
  return out.sort((a, b) => (a.q < b.q ? -1 : 1));
}

const COUNTED: HistoryPointState[] = ["compared", "withheld", "market_withheld", "fx_withheld", "like_for_like"];

function countsOf(points: HistoryPointFold[]): HistoryCounts {
  const inSpan = points.filter((p) => COUNTED.includes(p.state)).sort((a, b) => (a.q < b.q ? -1 : 1));
  const cmp = inSpan.filter((p) => p.state === "compared");
  return {
    n: inSpan.length,
    lfl: inSpan.filter((p) => p.likeForLike).length,
    k: cmp.length,
    a: cmp.filter((p) => p.diffPp! > 0).length,
    unread: inSpan.filter((p) => p.state === "market_withheld").length,
    fxMissing: inSpan.filter((p) => p.state === "fx_withheld").length,
    small: inSpan.filter(smallBaseOnly).length,
    since: inSpan[0]?.q ?? null,
    latestFour: inSpan.slice(-4).map((p) => ({ q: p.q, label: p.label, diffPp: p.diffPp, state: p.state, smallBase: smallBaseOnly(p) })),
  };
}

const STATE_WORD: Record<HistoryPointState, string> = {
  compared: "",
  like_for_like: "like-for-like",
  withheld: "not like-for-like",
  market_withheld: "exports not read in full",
  fx_withheld: "USD/KRW not read",
  before_bank: "before the customs bank",
  no_prior: "no year-earlier figure",
  not_disclosed: "not disclosed",
};

/** The summary's words for its small-base count; the latest-four list says "small base". */
export const SMALL_BASE_WORDS = `small base (the year-earlier figure under ${SMALL_LINE_LABEL} a month, so no rate)`;

function summaryText(counts: HistoryCounts, trailing: boolean): string | null {
  if (!counts.n) return null;
  const since = pointLabel(counts.since!);
  const head = trailing ? "Trailing four quarters, like-for-like" : "Like-for-like quarters";
  // Why a like-for-like quarter was not compared, each cause by name: the export feed and the USD/KRW read fail
  // apart, and a Yahoo failure must never read as exports not read.
  const missing = [
    ...(counts.unread > 0 ? [`exports not read in full in ${counts.unread}`] : []),
    ...(counts.fxMissing > 0 ? [`USD/KRW not read in ${counts.fxMissing}`] : []),
  ];
  const four = counts.latestFour.map((x) => `${x.label} ${x.state === "compared" ? fmtPp(x.diffPp!) : x.smallBase ? "small base" : STATE_WORD[x.state]}`).join(", ");
  return (
    `${head}: ${counts.lfl} of ${counts.n} since ${since}` +
    // A small base is not a perimeter break: counted apart, so "17 of 35" is not read as eighteen breaks.
    (counts.small > 0 ? `; ${counts.small} on a ${SMALL_BASE_WORDS}` : "") +
    (missing.length ? `; compared with exports in ${counts.k} (${missing.join("; ")})` : "") +
    // "above its market in 0 of 0" says nothing: with no quarter compared the clause is left out.
    (counts.k > 0 ? ` · above its market in ${counts.a} of ${counts.k}` : "") +
    ` · latest four: ${four}.`
  );
}

/**
 * "Reads as", for one measure: the newest single quarter compared, or the
 * newest trailing year — the card prints the one its Measure toggle shows, so
 * the sentence and the stat boxes beside it always read the same comparison.
 */
function readsAsText(record: CompanyHistoryRecord, s: HistorySeries, label: string, points: HistoryPointFold[], trailing: boolean): string | null {
  const cmp = points.filter((p) => p.state === "compared");
  const last = cmp[cmp.length - 1];
  if (!last || s.comparator.link === "none") return null;
  const latest = points.filter((p) => p.krwMn != null).slice(-1)[0];
  const at = pointLabel(last.q);
  const lead = latest && latest.q !== last.q ? (trailing ? `The latest four quarters compared run to ${at}: ` : `The latest quarter compared is ${last.label}: `) : "";
  const when = trailing ? `in the four quarters to ${at} against the four to ${pointLabel(last.prior!.q)}` : `in ${last.label} against ${pointLabel(last.prior!.q)}`;
  const where = regionsInSentence([...s.comparator.regions]);
  return (
    `${lead}${record.name}'s ${lineNoun(label)} ${moved(last.yoy.usd!)} in USD ${when} (${fmtPct(last.yoy.krw!)} in KRW); ` +
    `Korea's cosmetics exports to ${where} ${moved(last.market!.growth!, true)} over the same months — a difference of ${fmtPp(last.diffPp!)}.`
  );
}

/** Each member's share of a composite comparator, at the first and the last 12-month windows read in full. */
function mixOf(c: Ctx, s: HistorySeries): HistoryLineFold["mix"] {
  const comp = s.comparator;
  if (comp.link === "none" || comp.regions.length < 2 || !s.compared) return null;
  if (!c.market || !c.market.periods.length) return { windows: [], note: "Korea Customs exports are not available." };
  const ctx = c.market;
  const codes = codesFor(s.buckets);
  const periods = ctx.periods.filter((p) => !ctx.latestComplete || p <= ctx.latestComplete);
  const read = (months: Period[]) => {
    const vals = comp.regions.map((k) => readMonths(ctx, [k], codes, months).value);
    if (vals.some((v) => v == null)) return null;
    const sum = vals.reduce<number>((t, v) => t + v!, 0);
    if (sum <= 0) return null;
    return comp.regions.map((k, i) => ({ key: k, label: seriesLabel(k), share: vals[i]! / sum }));
  };
  const windows: HistoryMix[] = [];
  for (let i = 0; i + 12 <= periods.length; i++) {
    const w = periods.slice(i, i + 12);
    const r = read(w);
    if (r) {
      windows.push({ window: "first", from: w[0], to: w[11], shares: r });
      break;
    }
  }
  for (let i = periods.length - 12; i >= 0; i--) {
    const w = periods.slice(i, i + 12);
    const r = read(w);
    if (r) {
      if (!windows.length || windows[0].from !== w[0]) windows.push({ window: "last", from: w[0], to: w[11], shares: r });
      break;
    }
  }
  return { windows, note: windows.length ? null : "No 12-month window has every member read yet." };
}

/** The line's share of total revenue by fiscal year (the latest year to date). */
function shareOf(series: HistorySeries[], totalFor: (s: HistorySeries) => HistorySeries | null): HistoryLineFold["share"] {
  const out = new Map<number, { period: string; share: number | null }>();
  // Newest run first: where two runs hold the same year (LG H&H 2017), the later basis wins.
  for (const s of [...series].reverse()) {
    const total = totalFor(s);
    if (!total) continue;
    const tv = new Map(total.points.map((p) => [p.q as string, p.krwMn]));
    const lv = new Map(s.points.map((p) => [p.q as string, p.krwMn]));
    const has = (m: Map<string, number | null>, k: string) => m.get(k) != null;
    const years = [...new Set(s.points.filter((p) => p.krwMn != null).map((p) => Number(p.q.slice(0, 4))))].sort((a, b) => a - b);
    const latest = years[years.length - 1];
    for (const y of years) {
      if (out.has(y)) continue;
      const qs = [1, 2, 3, 4].map((n) => `${y}-Q${n}`);
      let parts: string[] | null = null;
      let period = `FY${y}`;
      if (qs.every((q) => has(lv, q))) parts = qs;
      // A year whose first half is only a half-year row (Amorepacific's DART 2016, Kolmar's 2017).
      else if (!has(lv, qs[0]) && !has(lv, qs[1]) && has(lv, `${y}-H1`) && has(lv, qs[2]) && has(lv, qs[3])) parts = [`${y}-H1`, qs[2], qs[3]];
      else if (y === latest) {
        let k = 0;
        while (k < 4 && has(lv, qs[k])) k++;
        if (k > 0 && qs.slice(k).every((q) => !has(lv, q))) {
          parts = qs.slice(0, k);
          period = k === 1 ? `1Q${String(y).slice(2)}` : k === 2 ? `H1 ${y}` : `9M ${y}`;
        }
      }
      if (!parts) continue;
      const ok = parts.every((q) => has(tv, q));
      const lsum = parts.reduce((t, q) => t + (lv.get(q) ?? 0), 0);
      const tsum = ok ? parts.reduce((t, q) => t + tv.get(q)!, 0) : 0;
      out.set(y, { period, share: ok && tsum > 0 ? lsum / tsum : null });
    }
  }
  return [...out.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v);
}

function foldLine(c: Ctx, view: HistoryView, line: HistoryView["lines"][number]): { fold: HistoryLineFold; gaps: string[] } {
  const record = c.record;
  const series = line.series.map((id) => {
    const s = record.series.find((x) => x.id === id);
    if (!s) throw new Error(`${record.companyId}: view ${view.basis} line ${line.id} names an unknown series ${id}`);
    assertComparator(s.comparator, s.id);
    return s;
  });
  const main = series[series.length - 1];
  const totalFor = (s: HistorySeries) => record.series.find((x) => x.basis === s.basis && x.lineId === "total") ?? record.series.find((x) => x.id === view.total) ?? null;
  const quarters = series.flatMap((s) => quarterPoints(c, s)).sort((a, b) => (a.q < b.q ? -1 : a.q > b.q ? 1 : 0));
  const trailing = series.flatMap((s) => trailingPoints(c, s)).sort((a, b) => (a.q < b.q ? -1 : a.q > b.q ? 1 : 0));
  const halves = series.flatMap((s) => halfPoints(c, s));
  // Runs never overlap in comparisons: at most one run has a comparison for a quarter.
  for (const pts of [quarters, trailing]) {
    const seen = new Set<string>();
    for (const p of pts) {
      if (p.state === "no_prior" || p.state === "not_disclosed") continue;
      if (seen.has(p.q)) throw new Error(`${line.id}: two runs compare ${p.q}`);
      seen.add(p.q);
    }
  }
  const counts = { quarter: countsOf(quarters), trailing: countsOf(trailing) };

  // The running quarter's market so far (single-quarter mode only), for a line still disclosed.
  let running: HistoryRunning | null = null;
  const ctx = c.market;
  if (main.compared && main.comparator.link !== "none" && ctx?.latestComplete && main.throughQuarter === record.throughQuarter) {
    const q = quarterKey(ctx.latestComplete) as QuarterKey;
    if (q > main.throughQuarter) {
      const monthsIn = quarterMonths(q).filter((p) => p <= ctx.latestComplete!);
      const prior = monthsIn.map((p) => addMonths(p, -12));
      const m = marketFor(c, main, monthsIn, prior)!;
      const hold = c.events.filter((e) => e.effect === "withhold" && e.lines.includes(main.id) && (ruleWithholds(e.date, q, 4) || declaredHolds(e, q, 4)));
      running = { quarter: q, label: pointLabel(q), months: monthsIn.length, of: 3, monthsIn, market: m, companyWithheld: hold.length ? hold.map((e) => e.label).join("; ") : null };
    }
  }

  const disclosed = quarters.filter((p) => p.krwMn != null && p.series === main.id);
  const lastPoint = disclosed[disclosed.length - 1] ?? null;
  const latest = lastPoint
    ? {
        q: lastPoint.q,
        label: lastPoint.label,
        usd: lastPoint.yoy.usd,
        krw: lastPoint.yoy.krw,
        market: lastPoint.market?.growth ?? null,
        diffPp: lastPoint.diffPp,
        state: lastPoint.state,
        withheld:
          lastPoint.state === "withheld"
            ? `${smallBaseOnly(lastPoint) ? "no rate" : "not like-for-like"}: ${[...new Set(lastPoint.reasons.map((r) => reasonText(record, lastPoint.series, r)))].join("; ")}`
            : null,
      }
    : null;

  const gaps: string[] = [];
  const unread = quarters.filter((p) => p.state === "market_withheld" && p.market?.withheld && p.market.withheld.kind !== "before_bank");
  if (unread.length) {
    const lastW = unread[unread.length - 1].market!.withheld as Withheld;
    gaps.push(`${line.label} (${view.chip.split(" · ")[0]}): exports not read in full for ${unread.length} quarter${unread.length > 1 ? "s" : ""}${lastW.gaps?.length ? ` — ${lastW.gaps.join("; ")}` : ` — ${lastW.text}`}`);
  }
  if (running?.market.withheld && running.market.withheld.kind !== "before_bank") {
    const w = running.market.withheld as Withheld;
    gaps.push(`${line.label} (${view.chip.split(" · ")[0]}), ${running.label} so far: ${w.gaps?.length ? w.gaps.join("; ") : w.text}`);
  }

  const comp = main.comparator;
  return {
    gaps,
    fold: {
      id: line.id,
      label: line.label,
      compared: main.compared,
      ...(main.listedOnly ? { listedOnly: main.listedOnly } : {}),
      ...(main.notCompared ? { notCompared: main.notCompared } : {}),
      comparator: comp,
      linkNote: LINK_NOTE[comp.link],
      mappingNote: mappingNoteFor(comp),
      regions: comp.link === "none" ? [] : comp.regions.map((k) => ({ key: k, label: seriesLabel(k) })),
      note: main.note,
      runs: series.map((s) => ({ series: s.id, basis: s.basis, from: s.points[0].q, to: s.points[s.points.length - 1].q, label: s.basis === "pre_ifrs15" ? "Before IFRS 15 (original basis)" : view.chip.split(" · ")[0] })),
      quarters,
      trailing,
      halves,
      running,
      mix: mixOf(c, main),
      share: shareOf(series, totalFor),
      counts,
      latest,
      text: {
        summary: main.compared && comp.link !== "none" ? summaryText(counts.quarter, false) : null,
        trailingSummary: main.compared && comp.link !== "none" ? summaryText(counts.trailing, true) : null,
        readsAs: main.compared ? readsAsText(record, main, line.label, quarters, false) : null,
        trailingReadsAs: main.compared ? readsAsText(record, main, line.label, trailing, true) : null,
        limit: limitFor(record, main),
      },
    },
  };
}

/**
 * "China and Other Asia accounted for 14.5% of H1 2026 revenue on this basis
 * (₩469.2bn of ₩3,234.0bn)." "Accounted for" agrees with one line or several, and
 * with a label that is itself plural ("Parent sales abroad").
 */
function coverageText(record: CompanyHistoryRecord, view: HistoryView): string | null {
  const total = record.series.find((s) => s.id === view.total);
  if (!total) return null;
  const compared = view.lines
    .map((l) => record.series.find((s) => s.id === l.series[l.series.length - 1])!)
    .filter((s) => s.compared && s.comparator.link !== "none" && s.id !== total.id && s.throughQuarter === record.throughQuarter && !s.listedOnly);
  if (!compared.length) return null;
  const year = Number(record.throughQuarter.slice(0, 4));
  const n = Number(record.throughQuarter.slice(-1));
  const qs = [1, 2, 3, 4].slice(0, n).map((k) => `${year}-Q${k}`);
  const sum = (s: HistorySeries) => {
    const m = new Map(s.points.map((p) => [p.q, p.krwMn]));
    return qs.every((q) => m.get(q as PointKey) != null) ? qs.reduce((t, q) => t + m.get(q as PointKey)!, 0) : null;
  };
  const parts = compared.map(sum);
  const tot = sum(total);
  if (parts.some((v) => v == null) || tot == null || tot <= 0) return null;
  const a = parts.reduce((t, v) => t! + v!, 0)!;
  const period = n === 4 ? `FY${year}` : n === 2 ? `H1 ${year}` : n === 1 ? `1Q${String(year).slice(2)}` : `9M ${year}`;
  const names = listWords(view.lines.filter((l) => compared.some((s) => s.lineId === l.id)).map((l) => l.label.split(" (")[0].split(" / ")[0]));
  return `${names} accounted for ${pct1(a / tot)} of ${period} revenue on this basis (${bn(a)} of ${bn(tot)}).`;
}

/** One company's ten-year history: every view, every line, both measures. */
export function foldCompanyHistory(input: HistoryFoldInput): CompanyHistoryFold {
  const { record } = input;
  for (const s of record.series) assertComparator(s.comparator, s.id);
  const ctx: Ctx = {
    record,
    market: input.market,
    marketUnavailable: input.marketUnavailable,
    fx: input.fx,
    bankFrom: input.market?.periods[0] ?? CUSTOMS_BANK_FROM,
    events: record.events,
    letters: eventLetters(record),
    windows: record.windows,
  };
  const gaps: string[] = [];
  if (!input.market) gaps.push(`Korea Customs exports: ${input.marketUnavailable ?? "not available"}.`);
  const views: HistoryViewFold[] = record.views.map((view) => {
    const lines = view.lines.map((l) => foldLine(ctx, view, l));
    for (const l of lines) gaps.push(...l.gaps);
    const folds = lines.map((l) => l.fold);
    const since = folds
      .filter((l) => l.compared && l.comparator.link !== "none" && !l.listedOnly)
      .map((l) => l.counts.quarter.since)
      .filter((x): x is string => !!x)
      .sort()[0];
    const header = [
      `filings through ${pointLabel(record.throughQuarter)}`,
      input.market?.latestComplete ? `exports through ${monthLabel(input.market.latestComplete)}` : "exports not read",
      ...(since ? [`since ${pointLabel(since)}`] : []),
    ].join(" · ");
    return { basis: view.basis, isDefault: view.basis === record.defaultBasis, chip: view.chip, note: view.note, header, coverage: coverageText(record, view), lines: folds };
  });
  // USD/KRW: a quarter in a comparison span whose average was withheld.
  const fxMissing = new Set<string>();
  for (const v of views)
    for (const l of v.lines)
      for (const p of l.quarters) if (p.state === "fx_withheld") for (const k of [p.q, p.prior?.q]) if (k && !rateOf(input.fx, k)) fxMissing.add(k);
  for (const k of [...fxMissing].sort()) gaps.push(`USD/KRW average for ${pointLabel(k)}: ${input.fx.get(k)?.withheld ?? "not read"}.`);

  const events: HistoryEventFold[] = eventsInDateOrder(record.events).map((e, i) => {
    const lettered = { ...e, marker: ctx.letters.get(e.id) ?? null, number: i + 1 };
    if (e.effect !== "withhold") return { ...lettered, window: null, rule: null };
    const rule = ruleWindow(e.date, 4);
    const from = e.withholds && e.withholds.from < rule.from ? e.withholds.from : rule.from;
    const to = e.withholds && e.withholds.to > rule.to ? e.withholds.to : rule.to;
    return { ...lettered, window: { from, to }, rule };
  });
  return {
    companyId: record.companyId,
    name: record.name,
    ticker: record.ticker,
    throughQuarter: record.throughQuarter,
    throughLabel: pointLabel(record.throughQuarter),
    defaultBasis: record.defaultBasis,
    header: record.header,
    limit: record.limit ?? null,
    notes: record.notes,
    bank: { from: input.market?.periods[0] ?? null, through: input.market?.latestComplete ?? null },
    views,
    events,
    windows: record.windows,
    state: gaps.length ? "partial" : "complete",
    gaps,
    reviewed: record.reviewed,
    sources: record.sources,
  };
}

/** The four companies with a ten-year view, in declared order (strongest export links first). Client-safe. */
export const HISTORY_COMPANIES: { companyId: string; name: string }[] = [
  { companyId: "amorepacific", name: "Amorepacific" },
  { companyId: "lg-hnh", name: "LG H&H" },
  { companyId: "cosmax", name: "Cosmax" },
  { companyId: "kolmar-korea", name: "Kolmar Korea" },
];

/** Every generated sentence of a fold, for the banned-words test. */
export function historySentences(f: CompanyHistoryFold): string[] {
  const out: string[] = [];
  for (const v of f.views) {
    out.push(v.header);
    if (v.coverage) out.push(v.coverage);
    for (const l of v.lines) {
      for (const t of [l.text.summary, l.text.trailingSummary, l.text.readsAs, l.text.trailingReadsAs, l.latest?.withheld]) if (t) out.push(t);
      if (l.running?.companyWithheld) out.push(l.running.companyWithheld);
    }
  }
  return out;
}

export { STATE_WORD as HISTORY_STATE_WORDS };
