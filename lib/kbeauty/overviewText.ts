import { WORLD_ONLY, andList, mixCell, nowcastCell, stop } from "./companiesView";
import type { CompaniesPayload, CompanyEntry } from "./companyFold";
import { QUARTER_METHOD_FROM, QUARTER_METHOD_QUARTER, dayLabel } from "./companyRules";
import { krxClosedThrough, niceDate, type EquityIndexResult } from "./equityIndex";
import { BARE_TOLERANCE, WINDOW_OK_DAYS, type ShelfHistory } from "./history";
import {
  FLAT_SLOTS,
  SHELF_LOOKBACK_DAYS,
  SHELF_WINDOW_DAYS,
  addDays,
  capturesSince,
  companiesRead,
  kstIsoDate,
  returnSince,
  shelfSeenThrough,
  type BrandsRead,
  MARKET_NAME,
  type CompaniesRead,
  type CompanyGroupEntry,
  type CrossRow,
  type DemandRead,
  type OverviewSnapshot,
  type ShelfMarketRead,
  type StockPeriod,
  type StocksRead,
  type TopOwnerRead,
  type VisitWindow,
  snapBreadth,
  topOwnerAsOf,
} from "./overview";
import { describeMovement } from "./shelfLede";
import { breadthCountPhrase, residualBeside } from "./signalsText";
import { FLAT_YOY, kstStamp, type TradeStatus } from "./trade";
import { contributionsDrawn, hasBreadthReading } from "./tradeBreadth";
import { formatPct, formatPp, formatUsd } from "./tradeFormat";
import { markText } from "./tradeNotes";
import { addMonths, dayMonthLabel, monthLabel, quarterKey, releaseDateOf, shortMonth, type Period } from "./tradePeriods";
import { theName } from "./tradeRegions";
import { nowcastMarks, quarterBeforeLetters } from "./companyEntries";

/**
 * The Overview's sentences — every "Reads as" line, its limit, the
 * cross-check's read and the "what changed" list. DETERMINISTIC TEMPLATES:
 * numbers in, fixed wording out, no generated text anywhere. Pure, and pinned
 * branch by branch in __tests__/overviewText.test.ts.
 *
 * THE RULES THE WORDING KEEPS (the board's, not new ones):
 *  · Every "Reads as" sentence travels with its LIMIT — what the number is
 *    not — because the Overview is the screen most likely to be quoted
 *    without the tab behind it.
 *  · Verbs, not verdicts: "rose", "fell", "above", "below", "highest",
 *    "lowest", "agree", "diverge" — and a verb the number beside it cannot
 *    contradict ("grew faster" over a revenue that fell is out). Never strong,
 *    weak, outperform, beat, healthy — the reader decides what a difference
 *    means.
 *  · FACTS ONLY (2026-10-05). A sentence carries only complete clauses: a
 *    figure whose inputs are incomplete is left out, never named as withheld
 *    and never caveated. A ranking is stated only over a complete set ("Of the
 *    11 destinations"). What the board leaves out, and why, is stated once, in
 *    the Reference.
 *  · Thresholds are stated where they decide a word (the ±1% and under-1-slot
 *    flat bands, the 0.0pp split), read from the constants that decide them,
 *    so a reader can check the sentence against the numbers beside it.
 */

export interface ReadsAs {
  text: string;
  limit: string;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "rose 23.6%" · "fell 7.5%" · "was unchanged" — as printed, one decimal. */
export function moved(x: number): string {
  const r = Number((x * 100).toFixed(1));
  return r > 0 ? `rose ${Math.abs(r).toFixed(1)}%` : r < 0 ? `fell ${Math.abs(r).toFixed(1)}%` : "was unchanged";
}

/** A slot change, one decimal, true minus: "+2.4" · "−5.6" · "0.0". A change
 *  inside the flat band that one decimal would round up to the band's edge
 *  prints two (0.976 → "+0.97", never "+1.0" beside "moved less than 1 slot"). */
export function slots(delta: number): string {
  const abs = Math.abs(delta);
  let s = abs.toFixed(1);
  if (abs < FLAT_SLOTS && Number(s) >= FLAT_SLOTS) s = (Math.floor(abs * 100) / 100).toFixed(2);
  if (Number(s) === 0) return "0.0";
  return `${delta > 0 ? "+" : "−"}${s}`;
}

// ─── Exports (Korea Customs; the Exports tile — identifiers say "demand") ────

const EXPORTS_LIMIT = "FOB shipments leaving Korea, not sell-through or K-brand sales — they include ODM output for foreign brands";

/**
 * The Exports tile's sentence: the World total, the YoY rates that exist, and
 * the highest and lowest destination only over the complete set — each figure
 * that holds a lettered entry carries its letter (d.marks, markText's form).
 */
export function demandText(d: DemandRead): ReadsAs {
  const { lede } = d;
  const h = lede.world;
  const m = d.marks;
  const mon = shortMonth(lede.period);
  const from = shortMonth(addMonths(lede.period, -2));
  let text = `Korean cosmetics exports were ${formatUsd(h.usd)}${markText(m?.world.value)} in ${monthLabel(lede.period)}`;
  if (h.yoy.delta.pct != null) text += `, ${formatPct(h.yoy.delta.pct)}${markText(m?.world.yoy)} YoY`;
  if (h.yoy3mma.pct != null) text += `; ${from}–${mon} ${formatPct(h.yoy3mma.pct)}${markText(m?.world.yoy3)} on a year earlier`;
  text += ".";
  const shift = h.yoy.delta.pct != null ? (h.shift ?? (h.yoy3mma.pct != null ? h.shift3 : null)) : h.yoy3mma.pct != null ? h.shift3 : null;
  if (shift) {
    text += ` Calendar-shifted by ${shift.festival}` + (h.pair?.pct != null ? `; ${shortMonth(shift.pair[0])}–${shortMonth(shift.pair[1])} combined ${formatPct(h.pair.pct)}.` : ".");
  }
  // Named only when EVERY destination has a 3-month YoY (exportsLede): a ranking over an incomplete set is not a fact.
  if (lede.fastest && lede.weakest) {
    // "the United Kingdom", as the breadth line names a single country.
    text += ` Of the ${lede.of} destinations, ${theName(lede.fastest.label)} had the highest 3-month YoY (${formatPct(lede.fastest.pct)}${markText(m?.fastest)}), ${theName(lede.weakest.label)} the lowest (${formatPct(lede.weakest.pct)}${markText(m?.weakest)}).`;
  }
  return { text, limit: `${EXPORTS_LIMIT}. ${BLOCS_LIMIT}` };
}

/** Release 2: the Exports tile's limit names what a "destination" is. */
export const BLOCS_LIMIT = "Destinations are countries or blocs of countries; Rest of world is a residual.";

/**
 * The Exports tile's one line under its stats — the Exports tab's breadth
 * count in the same words ("Rose in 10 of 11 destinations compared (3-month
 * YoY); largest contribution from …"), only for a month with a complete
 * reading (every destination read, not thin), and the largest contributor only when
 * the contributions can be drawn. Null otherwise.
 */
export function breadthLine(d: DemandRead | null): string | null {
  const b = d?.breadth;
  if (!d || !b || !hasBreadthReading(b)) return null;
  const c = d.contributions ?? null;
  // Rest of world is never the named destination; its pp follows only when its bar is at least as long (residualBeside).
  const rw = contributionsDrawn(c) ? residualBeside(c) : null;
  const m = d.marks?.contributions;
  const largest =
    contributionsDrawn(c) && c.largest && c.world.pct != null
      ? `; largest contribution from ${theName(c.largest.label)}, ${formatPp(c.largest.pp)}${markText(m?.largest)} of World's ${formatPct(c.world.pct)}${markText(m?.world)}${rw ? ` (Rest of world, a residual of many countries, ${formatPp(rw.pp)}${markText(m?.residual)})` : ""}`
      : "";
  const phrase = breadthCountPhrase(b);
  return `${phrase.charAt(0).toUpperCase()}${phrase.slice(1)} (3-month YoY)${largest}.`;
}

// ─── Shelf (Amazon K-brand slots) ───────────────────────────────────────────

export const SHELF_RULE = `30-day change: the mean of K-brand slots over the ${SHELF_WINDOW_DAYS} days to the newest read day, minus the mean over the ${SHELF_WINDOW_DAYS} days ending ${SHELF_LOOKBACK_DAYS} days earlier (days read only); flat when it moved less than ${FLAT_SLOTS} slot either way. Shown where each window has at least ${WINDOW_OK_DAYS} days read, the ladder was not reshuffled between them and the untitled-slot means differ by less than ${BARE_TOLERANCE}.`;

/**
 * Release 2: who holds the most attributed K-brand slots, market by market —
 * "APR Corp holds the most K-brand slots in 4 of the 6 markets with a named
 * owner; The Founders in Japan." Owners grouped by the markets they top, most
 * markets first. Only markets with a named owner count.
 */
export function topOwnerClause(reads: TopOwnerRead[]): string | null {
  const read = reads.filter((r) => r.now);
  if (!read.length) return null;
  // A tie is said as one: no owner "holds the most" where another holds as many.
  const ties = read.filter((r) => r.tiedWith.length).map((r) => ({ names: andList([r.now!.name, ...r.tiedWith.map((o) => o.name)]), market: r.label }));
  const groups = new Map<string, { name: string; markets: string[] }>();
  for (const r of read) {
    if (r.tiedWith.length) continue;
    const g = groups.get(r.now!.id) ?? { name: r.now!.name, markets: [] };
    g.markets.push(r.label);
    groups.set(r.now!.id, g);
  }
  const tieText = (t: { names: string; market: string }) => `${t.names} tie for the most in ${t.market}`;
  if (!groups.size) return `${ties.map((t, i) => (i ? tieText(t) : `${t.names} tie for the most K-brand slots in ${t.market}`)).join("; ")} (7-day means)`;
  const [first, ...rest] = [...groups.values()].sort((a, b) => b.markets.length - a.markets.length);
  const lead1 =
    read.length === 1
      ? `${first.name} holds the most K-brand slots in ${first.markets[0]}`
      : first.markets.length === read.length
        ? `${first.name} holds the most K-brand slots in each of the ${read.length} markets with a named owner`
        : `${first.name} holds the most K-brand slots in ${first.markets.length} of the ${read.length} markets with a named owner`;
  return `${lead1}${rest.map((g) => `; ${g.name} in ${andList(g.markets)}`).join("")}${ties.map((t) => `; ${tieText(t)}`).join("")} (7-day means)`;
}

export function shelfText(markets: ShelfMarketRead[], owners?: TopOwnerRead[]): ReadsAs | null {
  const r = shelfTextCore(markets);
  if (!r) return null;
  const clause = owners ? topOwnerClause(owners) : null;
  return clause ? { text: `${r.text} ${clause}.`, limit: r.limit } : r;
}

function shelfTextCore(markets: ShelfMarketRead[]): ReadsAs | null {
  const read = markets.filter((m) => m.latest);
  if (!read.length) return null;
  const maxBare = Math.max(0, ...read.map((m) => m.latest!.bare));
  const limit = `A floor (≥): untitled slots (up to ${maxBare} on a latest ladder) and brands the map does not know are not counted. Rank orders listings by recent unit sales on one Amazon node; it is not revenue or market share.`;
  const ks = read.map((m) => m.latest!.k);
  const lo = Math.min(...ks);
  const hi = Math.max(...ks);
  const at = (k: number) => andList(read.filter((m) => m.latest!.k === k).map((m) => m.label));
  let text =
    read.length === 1
      ? `Mapped Korean brands held ${lo} of the top 100 Beauty ranks in ${read[0].label} on the latest ladder.`
      : lo === hi
        ? `Mapped Korean brands held ${lo} of the top 100 Beauty ranks in each of ${read.length} marketplaces on the latest ladders.`
        : `Mapped Korean brands held ${lo} (${at(lo)}) to ${hi} (${at(hi)}) of the top 100 Beauty ranks on the latest ladders.`;

  const d = (m: ShelfMarketRead) => m.change.delta;
  const rose = read.filter((m) => d(m) != null && d(m)! >= FLAT_SLOTS);
  const fell = read.filter((m) => d(m) != null && d(m)! <= -FLAT_SLOTS);
  const flat = read.filter((m) => d(m) != null && Math.abs(d(m)!) < FLAT_SLOTS);
  const names = (xs: ShelfMarketRead[]) => andList(xs.map((m) => m.label));
  const parts: string[] = [];
  if (rose.length) parts.push(`rose in ${names(rose)}`);
  if (fell.length) parts.push(`fell in ${names(fell)}`);
  if (flat.length) parts.push(`moved less than ${FLAT_SLOTS} slot in ${names(flat)}`);
  if (parts.length) text += ` Over ${SHELF_LOOKBACK_DAYS} days (${SHELF_WINDOW_DAYS}-day means) the count ${andList(parts)}.`;
  return { text, limit };
}

// ─── Brands (the shelf lede) ────────────────────────────────────────────────

/** The header pair in words: "4 Oct → 5 Oct". */
export function pairText(b: Pick<BrandsRead, "latestDate" | "priorDate">): string | null {
  if (!b.latestDate) return null;
  return b.priorDate ? `${dayMonthLabel(b.priorDate)} → ${dayMonthLabel(b.latestDate)}` : dayMonthLabel(b.latestDate);
}

/** The Brands tile's sentence, over the markets read on the header pair; null with no pair to read (the tile is left out). */
export function brandsText(b: BrandsRead): ReadsAs | null {
  if (b.baseline) return null;
  const limit = `Day over day on one Amazon node, the markets captured on both days of the pair. "Moved most" is the Shelf lede's order — rank moves plus 12 per SKU in or out — a sort, not a score. Rank orders listings by recent unit sales on one Amazon node; it is not revenue or market share.`;
  const between = b.priorDate && b.latestDate ? `between ${dayMonthLabel(b.priorDate)} and ${dayMonthLabel(b.latestDate)}` : "between the last two captures";
  if (!b.lede) return { text: `No mapped brand moved ${between}.`, limit };
  let text = `${b.lede.top.brand} moved most ${between}: ${describeMovement(b.lede.top)}.`;
  if (b.entrants.length) {
    const top = b.entrants.slice(0, 3).map((e) => `${e.brand} (${e.entries})`);
    const more = b.entrants.length - top.length;
    text += ` New or returning SKUs: ${top.join(", ")}${more ? ` and ${plural(more, "more brand")}` : ""}.`;
  } else {
    text += " No mapped brand added a SKU.";
  }
  if (b.climb) text += ` Largest single climb: ${b.climb.brand}, up ${plural(b.climb.ranks, "rank")}.`;
  return { text, limit };
}

// ─── Stocks (the K-beauty equal-weight line; the equity fold's "all" line) ──

const PERIOD_PHRASE: Record<StockPeriod, string> = {
  "1m": "over the last month",
  "3m": "over the last three months",
  ytd: "this year",
  "1y": "over the last year",
};

/** The Stocks tile's sentence — the K-beauty line and each index that was read; null when the line has no figure for the period. */
export function stocksText(s: StocksRead, period: StockPeriod = "ytd"): ReadsAs | null {
  const [all, ...indices] = s.rows;
  const a = all.returns[period];
  if (a == null) return null;
  const idx = indices.filter((r) => r.returns[period] != null).map((r) => `${r.label} ${moved(r.returns[period]!)}`);
  let text = `The equal-weight line of ${s.members.n} K-beauty names ${moved(a)} ${PERIOD_PHRASE[period]} to ${niceDate(s.asOf)}${idx.length ? `; ${andList(idx)}` : ""}.`;
  const vk = s.vs.kospi?.[period] ?? null;
  const vq = s.vs.kosdaq?.[period] ?? null;
  const vs = [vk != null ? `${formatPp(vk)} against KOSPI` : null, vq != null ? `${formatPp(vq)} against KOSDAQ` : null].filter(Boolean);
  if (vs.length) text += ` That is ${vs.join(" and ")}.`;
  const limit =
    `Prices only (split-adjusted, no dividends), equal weight, rebalanced each month-end. ` +
    `${s.members.kospi} names list on KOSPI and ${s.members.kosdaq} on KOSDAQ, so both are shown. A line, not a score or a portfolio.`;
  return { text, limit };
}

// ─── Companies (compared revenue growth above / below their markets) ────────

/**
 * The Companies tile's sentence: of the companies compared with their markets,
 * how many had compared revenue growth above and below market growth at their
 * mix (split at 0.0pp as printed). Only the companies compared — which are
 * not, and why, is stated in the Reference. Null when none is compared.
 */
export function companiesText(r: CompaniesRead): ReadsAs | null {
  const cmp = [...r.faster, ...r.slower, ...r.level];
  if (!cmp.length) return null;
  // Split by the sign of outgrowth only, so the wording must not say "grew": a name whose revenue fell less than
  // its market is "above".
  const text =
    `Of the ${cmp.length} companies compared with their markets, ${r.faster.length} had compared revenue growth above market growth at their mix, ${r.slower.length} below` +
    (r.level.length ? `, ${r.level.length} level to one decimal` : "") +
    ".";
  const periods = new Map<string, string[]>();
  for (const c of cmp) periods.set(c.period, [...(periods.get(c.period) ?? []), c.name]);
  const [main, ...others] = [...periods].sort((a, b) => b[1].length - a[1].length);
  let limit = `Latest filing, USD: ${main[0]}${others.length ? ` (${others.map(([label, names]) => `${andList(names)}: ${label}`).join("; ")})` : ""}.`;
  // The names are split by the growth of their COMPARED lines, not their total revenue — APR's Korea line and an
  // ODM's overseas plants sit outside it.
  limit += " Growth is of each company's compared revenue lines, not its total revenue.";
  if (cmp.some((c) => c.kind === "odm")) limit += odmClause(cmp);
  limit += " Outgrowth = compared revenue growth − market growth, in pp, split at 0.0pp as printed; not a forecast or a score.";
  return { text, limit };
}

/**
 * What an ODM's comparison is, built from the compared lines rather than
 * from the rule as stated: the rule (Korea entity against World exports) is
 * the default, and a line that departs from it is named — Cosmecca's
 * Englewood Lab Korea, an Incheon plant shipping to US customers, is set
 * against exports to the United States, so "every ODM against the World"
 * would be a sentence the number beside it does not follow.
 */
function odmClause(cmp: CompanyGroupEntry[]): string {
  const odms = cmp.filter((c) => c.kind === "odm");
  if (!odms.length) return "";
  const off = odms.flatMap((c) => c.offWorld.map((l) => `${c.name}'s ${l.line} against exports to ${l.regions}`));
  return ` ${odms.length === 1 ? "The ODM is read by its Korea entity" : "ODMs are read by their Korea entities"} against total cosmetics exports to the World${off.length ? ` (${andList(off)})` : ""}.`;
}

// ─── The cross-check ────────────────────────────────────────────────────────

export const AGREEMENT_RULE = `Rows appear only where both sides are complete. Each side is up, down or flat — exports flat within ±${Math.round(FLAT_YOY * 100)}%, the shelf flat when it moved less than ${FLAT_SLOTS} slot either way. The same direction reads "agree", different directions "diverge"; Amazon markets in one row pointing different ways read "mixed". Nothing is weighed, netted or summed into a score.`;

/** The Read column's words. */
export function crossReadText(row: CrossRow): { label: string; reason: string | null } {
  if (row.read === "mixed") return { label: "mixed", reason: "Amazon markets point different ways" };
  return { label: row.read, reason: null };
}

/** The export cell: the 3-month YoY (a row exists only with one). */
export function exportsCellText(row: CrossRow): { text: string; title: string } {
  return { text: formatPct(row.exports.pct), title: `Three months to ${monthLabel(row.exports.period)} against the same months a year earlier.` };
}

/**
 * The two clocks, stated under the cross-check. Different lengths, different
 * lags — and NOT disjoint: the earlier shelf window ends 30 days before the
 * newest read, so for about three weeks of each monthly cycle it falls inside
 * the newest export month — so a match of directions is a match of
 * directions, and the sentence says so without claiming the windows are
 * separate.
 */
export function clocksText(exportsPeriod: Period | null, shelfLatest: string | null): string {
  const ex = exportsPeriod
    ? `Exports are monthly: the three months to ${monthLabel(exportsPeriod)} against the same three a year earlier, published about 15 days after each month ends.`
    : "Exports are monthly, published about 15 days after each month ends.";
  const sh = shelfLatest
    ? ` The shelf is daily: the ${SHELF_WINDOW_DAYS} days to ${dayMonthLabel(shelfLatest)} against the ${SHELF_WINDOW_DAYS} days to ${dayMonthLabel(addDays(shelfLatest, -SHELF_LOOKBACK_DAYS))}.`
    : " The shelf is daily, read as 7-day means 30 days apart.";
  return `${ex}${sh} The two windows differ in length and timing, so "agree" is a match of directions, not a measured link between the two.`;
}

// ─── What changed since you last looked ─────────────────────────────────────

export type ChangeSource = "exports" | "shelf" | "brands" | "stocks" | "companies";

export interface ChangeLine {
  source: ChangeSource;
  text: string;
}

/** The window's heading: since the last visit, or why it is the default. */
export function sinceText(w: VisitWindow): string {
  if (w.kind === "last_visit") return `Since your last visit, ${kstStamp(w.since)}`;
  if (w.kind === "no_storage") return `This browser keeps no last-visit date, so this covers the last 7 days (since ${dayMonthLabel(kstIsoDate(w.since))})`;
  return `First visit in this browser — the last 7 days (since ${dayMonthLabel(kstIsoDate(w.since))})`;
}

/** The footer of the What changed tile. */
export const CHANGES_FOOTER = "New export months, filings and comparisons are tracked from your next visit in this browser. Stored in this browser only, never sent anywhere.";

/** A new export month, with its complete values; otherwise when the next is due (a scheduling fact, neutral). */
export function exportsChangeLines(d: DemandRead | null, status: TradeStatus | null, prev: OverviewSnapshot | null, sinceIso: string): ChangeLine[] {
  if (!d) return [];
  const p = d.lede.period;
  const h = d.lede.world;
  const prevEx = prev?.exports;
  const isNew = prevEx ? p > prevEx.latest : releaseDateOf(p) > kstIsoDate(sinceIso);
  if (isNew) {
    const m = d.marks?.world;
    const rates = [
      h.yoy.delta.pct != null ? `${formatPct(h.yoy.delta.pct)}${markText(m?.yoy)} YoY` : null,
      h.yoy3mma.pct != null ? `${formatPct(h.yoy3mma.pct)}${markText(m?.yoy3)} on the 3-month measure` : null,
    ].filter(Boolean);
    return [{ source: "exports", text: `Korea Customs: ${monthLabel(p)} is in — ${formatUsd(h.usd)}${markText(m?.value)}${rates.length ? `, ${rates.join(", ")}` : ""}.` }];
  }
  const next = status?.next;
  return [{ source: "exports", text: `Korea Customs: no new month${next ? `; ${monthLabel(next.period)} ${next.overdue ? "was due" : "is due"} ≈ ${dayMonthLabel(next.approxDate)}` : ""}.` }];
}

/**
 * "Amazon: 7 new daily captures through 5 Oct." when every market has that
 * many; "Amazon: up to 7 …" when they differ — the most any market has,
 * never worded as every market's count.
 */
export function shelfChangeLines(h: ShelfHistory | null, sinceIso: string): ChangeLine[] {
  if (!h) return [];
  const c = capturesSince(h, shelfSeenThrough(sinceIso));
  if (!c.max) return [{ source: "shelf", text: `Amazon: no new daily capture${c.latest ? ` (latest ${dayMonthLabel(c.latest)})` : ""}.` }];
  // "up to" when the markets' counts differ: the largest count is not every market's.
  const upTo = c.perMarket.some((p) => p.n < c.max) ? "up to " : "";
  return [{ source: "shelf", text: `Amazon: ${upTo}${plural(c.max, "new daily capture")} through ${dayMonthLabel(c.latest!)}.` }];
}

export function brandsChangeLines(b: BrandsRead | null, sinceIso: string): ChangeLine[] {
  if (!b || b.baseline || !b.latestDate || b.latestDate <= shelfSeenThrough(sinceIso)) return [];
  const pair = pairText(b)!;
  if (!b.lede) return [{ source: "brands", text: `Latest pair (${pair}): no mapped brand moved.` }];
  return [{ source: "brands", text: `Latest pair (${pair}): ${b.lede.top.brand} moved most — ${describeMovement(b.lede.top)}.` }];
}

/** The K-beauty line since the reader last looked, and each index read over the same sessions; nothing when the line has no level to compare. */
export function stocksChangeLines(r: EquityIndexResult | null, sinceIso: string): ChangeLine[] {
  if (!r) return [];
  // The last session whose close the reader could have seen: the board's own
  // close cutoff (KRX_CLOSED_BY_KST_MINUTES), applied at the moment they looked.
  const sinceDate = krxClosedThrough(Date.parse(sinceIso));
  const all = r.lines.find((l) => l.id === "all");
  const line = returnSince(r.dates, all?.levels, sinceDate, r.asOf);
  if (!line) {
    const newer = r.dates.some((d) => d > sinceDate && d <= r.asOf);
    return newer ? [] : [{ source: "stocks", text: `KRX: no new close (latest ${niceDate(r.asOf)}).` }];
  }
  const idx = [["^KS11", "KOSPI"], ["^KQ11", "KOSDAQ"]]
    .map(([sym, label]) => {
      const b = r.benchmarks.find((x) => x.symbol === sym);
      const x = b && !b.error ? returnSince(r.dates, b.levels, sinceDate, r.asOf) : null;
      return x ? `${label} ${formatPct(x.pct)}` : null;
    })
    .filter((x): x is string => !!x);
  return [
    {
      source: "stocks",
      text: `K-beauty equal-weight line ${formatPct(line.pct)} from the ${niceDate(line.from)} close to ${niceDate(line.to)} (${plural(line.sessions, "session")})${idx.length ? `; ${idx.join(", ")}` : ""}.`,
    },
  ];
}

/**
 * THE RESULTS-DAY LINE — a company's new filing, in one templated line,
 * complete clauses only: "APR filed 3Q26: compared revenue (77% of 3Q25
 * revenue) +x.x% in USD, KRW +x.x%; total revenue KRW +x.x%; market growth at
 * its mix +x.x%; outgrowth +x.xpp." The KRW total is the figure the press
 * quotes. This is the whole results-day card: no separate card, no stock move
 * on the day, no score.
 */
export function filingLine(e: CompanyEntry): string {
  const f = e.fold;
  const m = f.mix;
  const parts: string[] = [];
  if (m && m.comparedLines > 0 && m.company.usd.growth != null) {
    const who = e.record.kind === "odm" ? (m.comparedLines > 1 ? "Korea entities' revenue" : "Korea-entity revenue") : "compared revenue";
    const krw = m.company.krw.growth != null ? `, KRW ${formatPct(m.company.krw.growth)}` : "";
    parts.push(`${who} (${Math.round(m.coverage.prior * 100)}% of ${f.prior.label} revenue) ${formatPct(m.company.usd.growth)} in USD${krw}`);
  }
  if (f.total.krw.growth != null) parts.push(`total revenue KRW ${formatPct(f.total.krw.growth)}`);
  const c = mixCell(e);
  if (c.state === "ok") {
    parts.push(c.weights === WORLD_ONLY ? `${WORLD_ONLY} ${formatPct(c.marketGrowth)}` : `market growth at its mix ${formatPct(c.marketGrowth)}`);
    parts.push(`outgrowth ${formatPp(c.outgrowthPp)}`);
  }
  return stop(`${f.name} filed ${f.current.label}${parts.length ? `: ${parts.join("; ")}` : ""}`);
}

/**
 * The one-time line for the quarter-not-yet-filed method change: the rename
 * and the rule, dated. While the board month is still in the quarter it was in
 * when the change shipped (QUARTER_METHOD_QUARTER), the line also gives that
 * quarter's figures under the old rule and the new, under that quarter's own
 * heading — only for the names whose cell reads THAT quarter (a name whose
 * card has moved past it reads a later quarter, and is left out), only where
 * the printed figure moved, and "now shown" only for a name the old rule had
 * no reading for in that quarter. Once the board month has left that quarter,
 * or no name has a reading in it, the sentence alone: an old-rule figure for
 * another quarter is one the board never showed.
 */
export function quarterMethodLine(c: CompaniesPayload): string {
  const q = QUARTER_METHOD_QUARTER;
  const board = c.exports.latestBanked;
  const moved: string[] = [];
  const shown: string[] = [];
  let when: string | null = null;
  if (board && quarterKey(board) === q) {
    for (const e of c.companies) {
      if (e.nowcast?.quarter !== q) continue;
      const now = nowcastCell(e.nowcast);
      if (!now) continue;
      // Every name read on this quarter has the same months (the quarter's, through the board month): one heading.
      when ??= now.period;
      const was = e.quarterBefore?.quarter === q ? e.quarterBefore.marketGrowth : null;
      // A figure that holds a lettered entry carries its letter, as on the Companies tab (companyEntries.ts).
      const nowMark = markText(nowcastMarks(e, c.entries)?.value);
      const wasMark = was == null ? "" : markText(quarterBeforeLetters(e.record, q, board, c.entries));
      if (was == null) shown.push(`${e.fold.name} ${formatPct(now.value)}${nowMark}`);
      else if (formatPct(was) !== formatPct(now.value)) moved.push(`${e.fold.name} ${formatPct(was)}${wasMark} → ${formatPct(now.value)}${nowMark}`);
    }
  }
  const list = [moved.length ? andList(moved) : "", shown.length ? `now shown: ${andList(shown)}` : ""].filter(Boolean).join("; ");
  return (
    `Method (from ${dayLabel(QUARTER_METHOD_FROM)}): “Quarter so far” is now “Quarter not yet filed”, and weighs each line by the company's filed base period, ` +
    `as the filed comparison does, not by the latest disclosed mix${when && list ? ` — ${when}: ${list}` : ""}.`
  );
}

/**
 * Since the last visit: the method line once (a stored snapshot from before
 * QUARTER_METHOD_FROM), each new filing as its results-day line, and names
 * newly compared; nothing when none of these changed.
 */
export function companiesChangeLines(c: CompaniesPayload | null, prev: OverviewSnapshot | null): ChangeLine[] {
  if (!c || !prev?.companies) return [];
  const r: CompaniesRead = companiesRead(c);
  const was = prev.companies;
  const out: ChangeLine[] = [];
  if (was.method !== QUARTER_METHOD_FROM) out.push({ source: "companies", text: quarterMethodLine(c) });
  const filings = c.companies.filter((e) => was.periods[e.companyId] && was.periods[e.companyId] !== e.fold.current.label);
  for (const e of filings) out.push({ source: "companies", text: filingLine(e) });
  const cmp = [...r.faster, ...r.slower, ...r.level];
  const added = cmp.filter((x) => !was.compared.includes(x.companyId));
  if (added.length) out.push({ source: "companies", text: `Now compared with their markets: ${andList(added.map((x) => `${x.name} ${x.filed} (${formatPp(x.pp)})`))}.` });
  return out;
}

/**
 * "Destinations rising (3-month YoY): 7 of 8 → 9 of 11 since your last visit
 * (Aug 2026)" — only between two complete readings (every bloc read both
 * times), and only when the month or the count moved.
 */
export function breadthChangeLines(d: DemandRead | null, prev: OverviewSnapshot | null): ChangeLine[] {
  const b = d?.breadth;
  const was = snapBreadth(prev);
  if (!b || !hasBreadthReading(b) || !was || was.u !== 0) return [];
  if (was.period === b.period && was.n === b.up && was.m === b.of) return [];
  const when = was.period === b.period ? monthLabel(b.period) : `${monthLabel(was.period)} → ${monthLabel(b.period)}`;
  return [{ source: "exports", text: `Destinations rising (3-month YoY): ${was.n} of ${was.m} → ${b.up} of ${b.of} compared, since your last visit (${when}).` }];
}

/**
 * Release 2: "{market}: top K-brand owner changed from {A} to {B}" — the owner
 * with the most K-brand slots over the 7 days to the newest read day the
 * reader could have seen, against now. Shelf captures are dated, so nothing is
 * stored: the earlier owner is read from the bank as of that day. Only on a
 * change, and only where both windows have enough days read.
 */
export function ownerChangeLines(h: ShelfHistory | null, sinceIso: string, labelOf: (m: string) => string = (m) => MARKET_NAME[m] ?? m): ChangeLine[] {
  if (!h) return [];
  const seen = shelfSeenThrough(sinceIso);
  const out: ChangeLine[] = [];
  for (const m of h.markets) {
    const latest = h.calendar[m]?.observed.at(-1);
    if (!latest || latest <= seen) continue;
    const before = topOwnerAsOf(h, m, seen);
    const now = topOwnerAsOf(h, m, latest);
    if (before && now && before.id !== now.id) {
      out.push({ source: "shelf", text: stop(`${labelOf(m)}: top K-brand owner changed from ${before.name} to ${now.name}`) });
    }
  }
  return out;
}
