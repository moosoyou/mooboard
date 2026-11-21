import { andList, mixCell, nowcastCellOf, stop } from "./companiesView";
import { isCompared, type CompaniesPayload, type CompanyEntry } from "./companyFold";
import { QUARTER_METHOD_FROM, QUARTER_METHOD_MONTH, QUARTER_METHOD_QUARTER, dayLabel } from "./companyRules";
import { krxClosedThrough, niceDate, type EquityIndexResult } from "./equityIndex";
import { BARE_TOLERANCE, NO_TURNOVER, WINDOW_OK_DAYS, spansTurnover, type MarketEvent, type ShelfHistory, type TurnoverLabel } from "./history";
import { COMPARISON, PAIR, turnoverSentence, turnoverText } from "./historyText";
import {
  FLAT_SLOTS,
  addDays,
  brandsTurnovers,
  SHELF_LOOKBACK_DAYS,
  SHELF_WINDOW_DAYS,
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
  type CrossShelf,
  type DemandRead,
  type Direction,
  type OverviewSnapshot,
  type ShelfMarketRead,
  type StockPeriod,
  type StocksRead,
  type TopOwnerRead,
  type VisitWindow,
  snapBreadth,
  topOwnerAsOf,
} from "./overview";
import { TAXONOMY_BREAK_CHURN, type ShelfCapture } from "./shelf";
import { describeMovement } from "./shelfLede";
import { marketInProse } from "./marketplaces";
import { FLOOR_REASONS, MOVE_CAVEAT, RANK_SHORT, SLOT_CHANGE_CAVEAT, atLeast } from "./amazonTerms";
import { breadthCountPhrase, residualBeside } from "./signalsText";
import { kstStamp, type TradeStatus } from "./trade";
import { BLOCK_SLOTS_KEY, contributionsDrawn, hasBreadthReading } from "./tradeBreadth";
import { formatPct, formatPp, formatUsd } from "./tradeFormat";
import { markText } from "./tradeNotes";
import { addMonths, dayMonthLabel, monthLabel, releaseDateOf, shortMonth, type Period } from "./tradePeriods";
import { WORLD, regionsOn, theName, type SeriesKey } from "./tradeRegions";
import { filedMarks, nowcastMarks, quarterBeforeLetters } from "./companyEntries";

/**
 * The Overview's sentences — every "Reads as" line, its limit, the
 * exports-and-shelf rows' labels and the "what changed" list. DETERMINISTIC TEMPLATES:
 * numbers in, fixed wording out, no generated text anywhere. Pure, and pinned
 * branch by branch in __tests__/overviewText.test.ts.
 *
 * THE RULES THE WORDING KEEPS (the board's, not new ones):
 *  · Every "Reads as" sentence travels with its LIMIT — what the number is
 *    not — because the Overview is the screen most likely to be quoted
 *    without the tab behind it.
 *  · Verbs, not verdicts: "rose", "fell", "above", "below", "highest",
 *    "lowest" — and a verb the number beside it cannot
 *    contradict ("grew faster" over a revenue that fell is out). Never strong,
 *    weak, outperform, beat, healthy — the reader decides what a difference
 *    means.
 *  · FACTS ONLY (2026-10-05). A sentence carries only complete clauses: a
 *    figure whose inputs are incomplete is left out, never named as withheld
 *    and never caveated. A ranking is stated only over a complete set ("Of the
 *    12 destinations"). What the board leaves out, and why, is stated once, in
 *    the Reference.
 *  · Thresholds are stated where they decide a word (the ±1% and under-1-slot
 *    flat bands, the 0.0pp split), read from the constants that decide them,
 *    so a reader can check the sentence against the numbers beside it.
 *  · A shelf reading that spans a market-wide turnover, or includes days
 *    within 5 weeks after one (history.ts `spansTurnover`), says so in one
 *    clause per section (historyText.turnoverText), the date named once; the
 *    number itself is unchanged.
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

/**
 * A slot change, true minus: "+2.4" · "−5.6" · "+0.05" · "0.0". Every change
 * the board prints is the difference of its two levels as printed
 * (amazonTerms.floorChange), so it ends where they end: printed exactly, with
 * the fewest decimals (at least one) that hold it — "+0.05" beside "≥0.05",
 * "−0.25" between "≥0.05" and "≥0.3". On that grid a change inside the flat
 * band can never print as the band's edge ("+1.0" beside "moved less than 1
 * slot"). A figure off every grid of up to three decimals is cut toward zero at
 * one, so it never prints more movement than it holds.
 */
export function slots(delta: number): string {
  const abs = Math.abs(delta);
  let d = 1;
  while (d <= 3 && Math.abs(abs * 10 ** d - Math.round(abs * 10 ** d)) > 1e-6) d++;
  const s = d <= 3 ? abs.toFixed(d) : (Math.floor(abs * 10) / 10).toFixed(1);
  if (Number(s) === 0) return "0.0";
  return `${delta > 0 ? "+" : "−"}${s}`;
}

/** A shown slot change, as a cell prints it: inside the flat band it says so, with the figure ("flat (+0.1)"); outside it, `slots`. */
export function slotChange(delta: number): string {
  return Math.abs(delta) < FLAT_SLOTS ? `flat (${slots(delta)})` : slots(delta);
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
 * count in the same words ("Rose in 10 of 12 destinations compared (3-month
 * YoY); the named destination contributing most: …"), only for a month with a
 * complete reading (every destination read, not thin), and that contributor
 * only when the contributions can be drawn. Null otherwise.
 */
export function breadthLine(d: DemandRead | null): string | null {
  const b = d?.breadth;
  if (!d || !b || !hasBreadthReading(b)) return null;
  const c = d.contributions ?? null;
  // Rest of world is never the named destination; its pp follows only when it added at least as much, to 0.1pp (residualBeside).
  const rw = contributionsDrawn(c) ? residualBeside(c) : null;
  const m = d.marks?.contributions;
  const largest =
    contributionsDrawn(c) && c.largest && c.world.pct != null
      ? `; the named destination contributing most: ${theName(c.largest.label)}, ${formatPp(c.largest.pp)}${markText(m?.largest)} of World's ${formatPct(c.world.pct)}${markText(m?.world)}${rw ? ` (Rest of world, a residual of many countries, ${formatPp(rw.pp)}${markText(m?.residual)})` : ""}`
      : "";
  const phrase = breadthCountPhrase(b);
  return `${phrase.charAt(0).toUpperCase()}${phrase.slice(1)} (3-month YoY)${largest}.`;
}

// ─── Shelf (Amazon K-brand slots) ───────────────────────────────────────────

export const SHELF_RULE = `30-day change: the mean of K-brand slots over the ${SHELF_WINDOW_DAYS} days to the newest read day, minus the mean over the ${SHELF_WINDOW_DAYS} days ending ${SHELF_LOOKBACK_DAYS} days earlier (days read only), each as printed (rounded down); flat when it moved less than ${FLAT_SLOTS} slot either way. Shown where each window has at least ${WINDOW_OK_DAYS} days read, the list was not reshuffled between them (more than ${TAXONOMY_BREAK_CHURN * 100}% of its listings turned over in one or two markets alone, or in Japan; a market-wide turnover is labelled, never excluded), and the two windows' mean untitled slots a day differ by less than ${BARE_TOLERANCE}.`;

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
  // The basis, named: the reads in the 7 calendar days to each market's newest read — one date when they share it.
  const ends = [...new Set(read.map((r) => r.window?.to).filter((d): d is string => !!d))];
  const basis = ends.length
    ? `(${SHELF_WINDOW_DAYS}-day means, reads in the ${SHELF_WINDOW_DAYS} days to ${ends.length === 1 ? dayMonthLabel(ends[0]) : "each market's newest read"})`
    : `(${SHELF_WINDOW_DAYS}-day means)`;
  if (!groups.size) return `${ties.map((t, i) => (i ? tieText(t) : `${t.names} tie for the most K-brand slots in ${t.market}`)).join("; ")} ${basis}`;
  const [first, ...rest] = [...groups.values()].sort((a, b) => b.markets.length - a.markets.length);
  const lead1 =
    read.length === 1
      ? `${first.name} holds the most K-brand slots in ${first.markets[0]}`
      : first.markets.length === read.length
        ? `${first.name} holds the most K-brand slots in each of the ${read.length} markets with a named owner`
        : `${first.name} holds the most K-brand slots in ${first.markets.length} of the ${read.length} markets with a named owner`;
  return `${lead1}${rest.map((g) => `; ${g.name} in ${andList(g.markets)}`).join("")}${ties.map((t) => `; ${tieText(t)}`).join("")} ${basis}`;
}

export function shelfText(markets: ShelfMarketRead[], owners?: TopOwnerRead[]): ReadsAs | null {
  const r = shelfTextCore(markets);
  if (!r) return null;
  const clause = owners ? topOwnerClause(owners) : null;
  return { text: [r.text, clause && `${clause}.`, shelfTurnoverSentence(markets, owners), topOwnerLevelSentence(owners)].filter(Boolean).join(" "), limit: r.limit };
}

/**
 * The top owners' 7-day LEVELS, labelled by their own windows (framing point
 * 4): a level whose days span a market-wide turnover, or follow one within the
 * horizon, says so as its change does — one clause, the date named once. Null
 * when none is labelled, or no owner is named.
 */
export function topOwnerLevelSentence(owners?: TopOwnerRead[]): string | null {
  const named = (owners ?? []).filter((r) => r.now);
  return turnoverSentence(
    named.map((r) => ({ who: r.label, ...(r.levelTurnovers ?? NO_TURNOVER) })),
    named.length,
    ["the top owner's 7-day level", "the top owners' 7-day levels"],
  );
}

/**
 * The Shelf tile's one turnover sentence, closing its Reads-as line: over
 * every market whose 30-day change is shown — the count's (the 30-day column)
 * or the top owner's (its change, or "was …") — which read the same two
 * windows, so one clause covers both, the date named once
 * (historyText.turnoverText).
 */
export function shelfTurnoverSentence(markets: ShelfMarketRead[], owners?: TopOwnerRead[]): string | null {
  const ownerShown = new Set((owners ?? []).filter((r) => r.now && (r.change.delta != null || r.change.why === "owner_changed")).map((r) => r.market));
  const shown = markets.filter((m) => (m.latest && m.change.delta != null) || ownerShown.has(m.market));
  return turnoverSentence(shown.map((m) => ({ who: m.label, ...(m.turnovers ?? NO_TURNOVER) })), shown.length, ["the 30-day change", "the 30-day changes"]);
}

function shelfTextCore(markets: ShelfMarketRead[]): ReadsAs | null {
  const read = markets.filter((m) => m.latest);
  if (!read.length) return null;
  const maxBare = Math.max(0, ...read.map((m) => m.latest!.bare));
  const limit = `A floor (≥): untitled slots (up to ${maxBare} on a latest read), brands outside the board's map and titles the matcher misses are not counted. ${RANK_SHORT} ${SLOT_CHANGE_CAVEAT}`;
  const ks = read.map((m) => m.latest!.k);
  const lo = Math.min(...ks);
  const hi = Math.max(...ks);
  const at = (k: number) => andList(read.filter((m) => m.latest!.k === k).map((m) => m.label));
  // A count is always a floor (≥), and one read is one day's snapshot; the track record is in Shelf · Track record.
  let text =
    read.length === 1
      ? `K-brands held ${atLeast(lo)} of the Amazon Best Sellers Beauty top 100 in ${marketInProse(read[0].label)} on the latest read (one day's snapshot).`
      : lo === hi
        ? `K-brands held ${atLeast(lo)} of the Amazon Best Sellers Beauty top 100 in each of ${read.length} marketplaces on each one's latest read (one day's snapshot).`
        : `K-brands held ${atLeast(lo)} (${at(lo)}) to ${atLeast(hi)} (${at(hi)}) of the Amazon Best Sellers Beauty top 100 on each market's latest read (one day's snapshot).`;

  const d = (m: ShelfMarketRead) => m.change.delta;
  const rose = read.filter((m) => d(m) != null && d(m)! >= FLAT_SLOTS);
  const fell = read.filter((m) => d(m) != null && d(m)! <= -FLAT_SLOTS);
  const flat = read.filter((m) => d(m) != null && Math.abs(d(m)!) < FLAT_SLOTS);
  // Markets in prose ("rose in the US"), as the Reference names them; the range's labels in parentheses keep their short form.
  const names = (xs: ShelfMarketRead[]) => andList(xs.map((m) => marketInProse(m.label)));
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

/** The Brands tile's sentence, over the markets read on the header pair; null with no pair to read (the tile is left out). `turnovers`: the pair's label (`brandsTurnovers`), said in one closing sentence. */
export function brandsText(b: BrandsRead, turnovers: TurnoverLabel = NO_TURNOVER): ReadsAs | null {
  const r = brandsTextCore(b);
  const t = turnoverSentence([{ who: "", ...turnovers }], 1, PAIR);
  return r && t ? { text: `${r.text} ${t}`, limit: r.limit } : r;
}

function brandsTextCore(b: BrandsRead): ReadsAs | null {
  if (b.baseline) return null;
  // Framing point 5: the tile's counts (listings climbing, falling, new, dropped; New or returning) are K counts, so floors — said here as on the Shelf tile, Today and Movement.
  const limit = `Day over day on one Amazon list, the markets read on both days of the pair. "Moved most" is the Shelf lede's order\u00a0— rank moves plus 12 per listing in or out\u00a0— a sort, not a score. ${MOVE_CAVEAT} Counts are floors: ${FLOOR_REASONS}.`;
  const between = b.priorDate && b.latestDate ? `between ${dayMonthLabel(b.priorDate)} and ${dayMonthLabel(b.latestDate)}` : "between the last two reads";
  if (!b.lede) return { text: `No K-brand moved ${between}.`, limit };
  let text = `${b.lede.top.brand} moved most ${between}: ${describeMovement(b.lede.top)}.`;
  if (b.entrants.length) {
    const top = b.entrants.slice(0, 3).map((e) => `${e.brand} (${e.entries})`);
    const more = b.entrants.length - top.length;
    text += ` New or returning listings: ${top.join(", ")}${more ? ` and ${plural(more, "more brand")}` : ""}.`;
  } else {
    text += " No K-brand added a listing.";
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
 * how many had compared revenue growth above and below their market's growth
 * (at its mix, or its one comparator; split at 0.0pp as printed). Only the companies compared — which are
 * not, and why, is stated in the Reference. Null when none is compared.
 */
export function companiesText(r: CompaniesRead): ReadsAs | null {
  const cmp = [...r.faster, ...r.slower, ...r.level];
  if (!cmp.length) return null;
  // Split by the sign of outgrowth only, so the wording must not say "grew": a name whose revenue fell less than
  // its market is "above".
  const text =
    `Of the ${cmp.length} companies compared with their markets, ${r.faster.length} had compared revenue growth above their market's growth, ${r.slower.length} below` +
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

// ─── Exports and the Amazon shelf, by market ────────────────────────────────

/** The section's one line: what the two facts are, and that neither is read against the other. */
export const EXPORTS_SHELF_LEDE =
  `Two facts per market, each with its own dates: Korea's cosmetics exports there (Korea Customs, published about 15 days after each month ends) and K-brands' slots in its Amazon Best Sellers Beauty top 100 (read once a day). The two windows differ in length and timing, and neither is read against the other: exports are shipments and slots are listings in Amazon's ranking, so neither is K-brand sales. ${SLOT_CHANGE_CAVEAT}`;

/** "Jun–Aug 2026", "Nov 2025–Jan 2026" — three months to `end`. */
function threeMonths(end: Period): string {
  const start = addMonths(end, -2);
  return start.slice(0, 4) === end.slice(0, 4) ? `${shortMonth(start)}–${monthLabel(end)}` : `${monthLabel(start)}–${monthLabel(end)}`;
}

/** A row's export fact: "Exports, Jun–Aug 2026 vs a year earlier" and "+49.0%". */
export function crossExportsFact(row: CrossRow): { label: string; value: string; direction: Direction } {
  return { label: `Exports, ${threeMonths(row.exports.period)} vs a year earlier`, value: formatPct(row.exports.pct), direction: row.exports.direction };
}

export interface CrossShelfFact {
  /** "Amazon US K-brand slots a day, 7-day mean to 9 Oct vs 30 days earlier" — the market named here on a one-market row. */
  label: string;
  /** Each market's change; `name` only on a row of several markets. */
  values: { market: string; name: string | null; value: string; direction: Direction }[];
}

/**
 * A row's Amazon facts, each with its own 7 days: the markets of a row that
 * share a newest read day are one fact, so a market read a day earlier
 * (Germany on 8 Oct, with Spain on 9 Oct) carries its own dates rather than
 * the row's.
 */
export function crossShelfFacts(row: CrossRow): CrossShelfFact[] {
  const one = row.shelf.length === 1;
  const groups = new Map<string, CrossShelf[]>();
  for (const c of row.shelf) groups.set(c.date, [...(groups.get(c.date) ?? []), c]);
  return [...groups.values()].map((cs) => {
    const who = one ? `Amazon ${cs[0].label}` : "Amazon";
    return {
      label: `${who} K-brand slots a day, ${SHELF_WINDOW_DAYS}-day mean to ${dayMonthLabel(cs[0].date)} vs ${SHELF_LOOKBACK_DAYS} days earlier`,
      values: cs.map((c) => ({ market: c.market, name: one ? null : c.label, value: slotChange(c.delta), direction: c.direction })),
    };
  });
}

/** The section's one turnover sentence, under its rows: every Amazon change shown, the date named once (historyText.turnoverText). */
export function crossShelfTurnoverSentence(rows: CrossRow[]): string | null {
  const cells = rows.flatMap((r) => r.shelf);
  return turnoverSentence(cells.map((c) => ({ who: c.label, ...(c.turnovers ?? NO_TURNOVER) })), cells.length, ["the Amazon change", "the Amazon changes"]);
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
 * "Amazon: 7 new daily reads through 5 Oct." when every market has that
 * many; "Amazon: up to 7 …" when they differ — the most any market has,
 * never worded as every market's count.
 */
export function shelfChangeLines(h: ShelfHistory | null, sinceIso: string): ChangeLine[] {
  if (!h) return [];
  const c = capturesSince(h, shelfSeenThrough(sinceIso));
  if (!c.max) return [{ source: "shelf", text: `Amazon: no new daily read${c.latest ? ` (latest ${dayMonthLabel(c.latest)})` : ""}.` }];
  // "up to" when the markets' counts differ: the largest count is not every market's.
  const upTo = c.perMarket.some((p) => p.n < c.max) ? "up to " : "";
  return [{ source: "shelf", text: `Amazon: ${upTo}${plural(c.max, "new daily read")} through ${dayMonthLabel(c.latest!)}.` }];
}

/** The Brands tile's pair, as one line; `turnovers` as for `brandsText` (the same pair, so the same clause). */
export function brandsChangeLines(b: BrandsRead | null, sinceIso: string, turnovers: TurnoverLabel = NO_TURNOVER): ChangeLine[] {
  if (!b || b.baseline || !b.latestDate || b.latestDate <= shelfSeenThrough(sinceIso)) return [];
  const pair = pairText(b)!;
  const t = turnoverText([{ who: "", ...turnovers }], 1, PAIR);
  const label = t ? `; ${t}` : "";
  if (!b.lede) return [{ source: "brands", text: `Latest pair (${pair}): no K-brand moved${label}.` }];
  return [{ source: "brands", text: `Latest pair (${pair}): ${b.lede.top.brand} moved most — ${describeMovement(b.lede.top)}${label}.` }];
}

/**
 * The label of a market's own pair of days in Today and Movement — the Brands
 * tile's test (`brandsTurnovers`) on that one market: "the pair spans the
 * market-wide turnover of 8 Oct" for France read 7 → 8 Oct, "the pair
 * includes days within 5 weeks after …" for France read 8 → 12 Oct, or null.
 */
export function ownPairTurnover(
  market: string,
  captures: Record<string, ShelfCapture>,
  priors: Record<string, ShelfCapture> | undefined,
  events: readonly MarketEvent[] | null | undefined,
): string | null {
  const label = brandsTurnovers({ latestDate: captures[market]?.date ?? null, priorDate: priors?.[market]?.date ?? null, markets: [market] }, events);
  return turnoverText([{ who: "", ...label }], 1, PAIR);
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
    // A figure that holds a lettered entry carries its letter, as on the Companies tab (companyEntries.filedMarks).
    const mk = markText(filedMarks(e)?.value);
    // One compared line has no mix: its comparator names the figure ("World cosmetics exports +26.8%").
    parts.push(c.oneLine ? `${c.weights} ${formatPct(c.marketGrowth)}${mk}` : `market growth at its mix ${formatPct(c.marketGrowth)}${mk}`);
    parts.push(`outgrowth ${formatPp(c.outgrowthPp)}${mk}`);
  }
  return stop(`${f.name} filed ${f.current.label}${parts.length ? `: ${parts.join("; ")}` : ""}`);
}

/** World, Rest of world and the destinations on the board on QUARTER_METHOD_FROM. */
const METHOD_DAY_SERIES = new Set<SeriesKey>([WORLD, "ROW", ...regionsOn(QUARTER_METHOD_FROM).map((r) => r.key)]);

/**
 * Whether a name's quarter reads only destinations that were on the board on
 * QUARTER_METHOD_FROM — on the filed comparison's lines (the old rule's) and
 * the quarter's own. A line that names one added later (Australia, from 16 Oct
 * 2026) is not the comparator any reader saw under the old rule.
 */
const readsMethodDaySeries = (e: CompanyEntry) =>
  e.record.lines.filter(isCompared).every((l) => l.regions.every((k) => METHOD_DAY_SERIES.has(k))) &&
  (e.nowcast?.lines ?? []).every((l) => l.regions.every((r) => METHOD_DAY_SERIES.has(r.key)));

/**
 * The one-time line for the quarter-not-yet-filed method change: the rename
 * and the rule, dated. While the board month is still the one it was when the
 * change shipped (QUARTER_METHOD_MONTH, Aug 2026), the line also gives its
 * quarter's figures under the old rule and the new, under that quarter's own
 * heading — only for the names whose cell reads THAT quarter (a name whose
 * card has moved past it reads a later quarter, and is left out), only where
 * the printed figure moved, and "now shown" only for a name the old rule had
 * no reading for in that quarter. The sentence alone once the board month has
 * moved on (the old rule never read a later month on the board), when no name
 * has a reading in that quarter, or when any of those names reads a
 * destination added after the change (`readsMethodDaySeries`): an old-rule
 * figure the board never showed is never printed.
 */
export function quarterMethodLine(c: CompaniesPayload): string {
  const q = QUARTER_METHOD_QUARTER;
  const board = c.exports.latestBanked;
  const moved: string[] = [];
  const shown: string[] = [];
  let when: string | null = null;
  const read = board === QUARTER_METHOD_MONTH ? c.companies.filter((e) => e.nowcast?.quarter === q && nowcastCellOf(e)) : [];
  if (board && read.every(readsMethodDaySeries)) {
    for (const e of read) {
      const now = nowcastCellOf(e);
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
  if (added.length) out.push({ source: "companies", text: `Now compared with their markets: ${andList(added.map((x) => `${x.name} ${x.filed} (${formatPp(x.pp)}${markText(x.marks)})`))}.` });
  return out;
}

/**
 * "Destinations rising (3-month YoY): 7 of 8 → 9 of 12 since your last visit
 * (Aug 2026)" — only between two complete readings (every bloc read both
 * times) over the same slots (a count stored before Australia joined is over
 * other slots, and is not compared), and only when the month or the count
 * moved.
 */
export function breadthChangeLines(d: DemandRead | null, prev: OverviewSnapshot | null): ChangeLine[] {
  const b = d?.breadth;
  const was = snapBreadth(prev);
  if (!b || !hasBreadthReading(b) || !was || was.u !== 0 || was.k !== BLOCK_SLOTS_KEY) return [];
  if (was.period === b.period && was.n === b.up && was.m === b.of) return [];
  const when = was.period === b.period ? monthLabel(b.period) : `${monthLabel(was.period)} → ${monthLabel(b.period)}`;
  return [{ source: "exports", text: `Destinations rising (3-month YoY): ${was.n} of ${was.m} → ${b.up} of ${b.of} compared, since your last visit (${when}).` }];
}

/**
 * Release 2: "{market}: the owner with the most K-brand slots (7-day mean) changed from {A} to {B}" — the owner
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
      // topOwnerAsOf's two windows: the 7 days to the newest read on or before `seen`, and to `latest`.
      const was = (h.backdrop[m] ?? []).filter((d) => d.date <= seen).at(-1)!.date;
      const spans = spansTurnover([was, latest].map((to) => ({ from: addDays(to, -(SHELF_WINDOW_DAYS - 1)), to })), h.marketEvents, m);
      const turnover = turnoverText([{ who: labelOf(m), ...spans }], 1, COMPARISON);
      out.push({ source: "shelf", text: stop(`${labelOf(m)}: the owner with the most K-brand slots (${SHELF_WINDOW_DAYS}-day mean) changed from ${before.name} to ${now.name}${turnover ? ` (${turnover})` : ""}`) });
    }
  }
  return out;
}
