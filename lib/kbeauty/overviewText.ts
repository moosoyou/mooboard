import { andList, stop } from "./companiesView";
import type { CompaniesPayload } from "./companyFold";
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
  type NaReason,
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
import { breadthText, residualBeside } from "./signalsText";
import { FLAT_YOY, kstStamp, type TradeStatus } from "./trade";
import { formatPct, formatPp, formatUsd } from "./tradeFormat";
import { addMonths, dayMonthLabel, monthLabel, releaseDateOf, shortMonth, type Period } from "./tradePeriods";
import { seriesLabel } from "./tradeRegions";
import { WHY_TEXT, coverageText } from "./tradeView";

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
 *  · A withheld number is named as withheld, with why, never smoothed over:
 *    "8 are withheld until every destination behind them has been read"
 *    rather than a sentence about the six that remain as if they were all.
 *  · Thresholds are stated where they decide a word (the ±1% and under-1-slot
 *    flat bands, the 0.0pp split), read from the constants that decide them,
 *    so a reader can check the sentence against the numbers beside it.
 */

export interface ReadsAs {
  text: string;
  limit: string;
}

/** A data-quality chip: always the caution hue, with its reason as the tooltip. */
export interface QualityChip {
  label: string;
  title: string;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const isAre = (n: number) => (n === 1 ? "is" : "are");

/** "rose 23.6%" · "fell 7.5%" · "was unchanged" — as printed, one decimal. */
export function moved(x: number): string {
  const r = Number((x * 100).toFixed(1));
  return r > 0 ? `rose ${Math.abs(r).toFixed(1)}%` : r < 0 ? `fell ${Math.abs(r).toFixed(1)}%` : "was unchanged";
}

/** A slot change, one decimal, true minus: "+2.4" · "−5.6" · "0.0". */
export function slots(delta: number): string {
  const s = Math.abs(delta).toFixed(1);
  if (Number(s) === 0) return "0.0";
  return `${delta > 0 ? "+" : "−"}${s}`;
}

// ─── Exports (Korea Customs; the Exports tile — identifiers say "demand") ────

const EXPORTS_LIMIT = "FOB shipments leaving Korea, not sell-through or K-brand sales — they include ODM output for foreign brands";

export function demandText(d: DemandRead): ReadsAs {
  const { lede, destinations } = d;
  const h = lede.world;
  const mon = shortMonth(lede.period);
  const from = shortMonth(addMonths(lede.period, -2));
  let text = `Korean cosmetics exports were ${formatUsd(h.usd)} in ${monthLabel(lede.period)}`;
  text += h.yoy.delta.pct != null ? `, ${formatPct(h.yoy.delta.pct)} YoY` : ` (no YoY: ${WHY_TEXT[h.yoy.delta.why ?? "no_prior"]})`;
  text += h.yoy3mma.pct != null ? `; ${from}–${mon} ${formatPct(h.yoy3mma.pct)} on a year earlier.` : `; no 3-month YoY (${WHY_TEXT[h.yoy3mma.why ?? "no_prior"]}).`;
  const shift = h.shift ?? h.shift3;
  if (shift) {
    text += ` Calendar-shifted by ${shift.festival}` + (h.pair?.pct != null ? `; ${shortMonth(shift.pair[0])}–${shortMonth(shift.pair[1])} combined ${formatPct(h.pair.pct)}.` : ".");
  }
  const readIn = destinations - lede.withheld.length;
  text +=
    lede.fastest && lede.weakest
      ? ` Of ${readIn} destinations read in full, ${lede.fastest.label} had the highest 3-month YoY (${formatPct(lede.fastest.pct)}), ${lede.weakest.label} the lowest (${formatPct(lede.weakest.pct)}).`
      : ` Fewer than two destinations have a 3-month YoY for ${mon}, so none is named fastest.`;
  const w = lede.withheld.length;
  const limit = (w ? `${EXPORTS_LIMIT}. ${plural(w, "destination")} not read in full for ${mon} ${isAre(w)} not ranked.` : `${EXPORTS_LIMIT}.`) + ` ${BLOCS_LIMIT}`;
  return { text, limit };
}

/** Release 2: the Exports tile's limit names what a "destination" is. */
export const BLOCS_LIMIT = "Destinations are blocs; Rest of world is a residual.";

/**
 * Release 2: the Exports tile's one line under its three stats — how many
 * destination blocs rose on the 3-month YoY at the lede's month, out of those
 * read in full (tradeBreadth.ts, the Exports tab's own count), and the largest
 * contributor only under that section's rule: World up more than 1% and every
 * bloc read. While blocs are unread the line carries an amber chip naming
 * them; an unread bloc is never counted as falling.
 */
export function breadthLine(d: DemandRead | null): { text: string; chip: QualityChip | null } | null {
  const b = d?.breadth;
  if (!d || !b) return null;
  const month = monthLabel(b.period);
  const chip: QualityChip | null = b.unread.length
    ? {
        label: `${b.unread.length} not read`,
        title: `Not read in full for the three months to ${month} or the same months a year earlier, so not counted: ${andList(b.slots.filter((s) => b.unread.includes(s.key)).map((s) => s.label))}. An unread destination is never counted as falling.`,
      }
    : null;
  if (b.state !== "ok") return { text: breadthText(b).text, chip };
  if (b.thin) return { text: `Too few destinations read for a breadth reading in ${month}.`, chip };
  const c = d.contributions;
  // Rest of world is never the named bloc; its pp follows only when its bar is at least as long (residualBeside).
  const rw = residualBeside(c);
  const largest =
    c?.largest && c.world.pct != null
      ? `; largest contributing bloc: ${c.largest.label}, ${formatPp(c.largest.pp)} of World's ${formatPct(c.world.pct)}${rw ? ` (Rest of world, a residual of many countries, ${formatPp(rw.pp)})` : ""}`
      : "";
  return { text: `Rose in ${b.up} of ${b.of} read destinations (3-month YoY)${largest}`, chip };
}

const STATUS_CHIP: Partial<Record<TradeStatus["state"], string>> = {
  partial: "Not fully banked",
  stale: "Not checked since due",
  fetch_failed: "Last check failed",
  not_connected: "Feed not connected",
};

/** The Exports tile's caution chips: a feed state worth a caution, withheld destinations, a newest month not shown. */
export function demandChips(d: DemandRead | null, status: TradeStatus | null): QualityChip[] {
  const out: QualityChip[] = [];
  const st = status ? STATUS_CHIP[status.state] : undefined;
  if (st && status) out.push({ label: st, title: status.message });
  if (d) {
    const w = d.lede.withheld;
    if (w.length) {
      out.push({
        label: `${w.length} of ${d.destinations} destinations withheld`,
        title: `Not shown for ${monthLabel(d.lede.period)} — a total with a member unread is withheld, never estimated: ${w
          .map((x) => `${x.label}${x.missing ? ` (${coverageText(x.missing)})` : x.note ? " (datasets disagree)" : ""}`)
          .join(", ")}.`,
      });
    }
    const after = d.lede.world.withheldAfter;
    if (after) {
      out.push({
        label: `${monthLabel(after.period)} incomplete`,
        title: `${monthLabel(after.period)} is on the axis but World is not complete for it${after.missing ? ` (${coverageText(after.missing)})` : ""}, so the latest month shown is ${monthLabel(d.lede.period)}.`,
      });
    }
  }
  return out;
}

// ─── Shelf (Amazon K-brand slots) ───────────────────────────────────────────

export const SHELF_RULE = `30-day change: the mean of K-brand slots over the ${SHELF_WINDOW_DAYS} days to the newest read day, minus the mean over the ${SHELF_WINDOW_DAYS} days ending ${SHELF_LOOKBACK_DAYS} days earlier (days read only). Flat when the change is under ${FLAT_SLOTS} slot either way. Withheld when a window has fewer than ${WINDOW_OK_DAYS} days read, the ladder was reshuffled between them, or the bare-slot means differ by ${BARE_TOLERANCE} or more.`;

/**
 * Release 2: who holds the most attributed K-brand slots, market by market —
 * "APR Corp holds the most K-brand slots in 5 of 6 markets; The Founders in
 * Japan." Owners grouped by the markets they top, most markets first.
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
        ? `${first.name} holds the most K-brand slots in each of ${read.length} markets`
        : `${first.name} holds the most K-brand slots in ${first.markets.length} of ${read.length} markets`;
  return `${lead1}${rest.map((g) => `; ${g.name} in ${andList(g.markets)}`).join("")}${ties.map((t) => `; ${tieText(t)}`).join("")} (7-day means)`;
}

export function shelfText(markets: ShelfMarketRead[], owners?: TopOwnerRead[]): ReadsAs {
  const r = shelfTextCore(markets);
  const clause = owners ? topOwnerClause(owners) : null;
  return clause ? { text: `${r.text} ${clause}.`, limit: r.limit } : r;
}

function shelfTextCore(markets: ShelfMarketRead[]): ReadsAs {
  const read = markets.filter((m) => m.latest);
  const maxBare = Math.max(0, ...read.map((m) => m.latest!.bare));
  const limit = `A floor: untitled slots (up to ${maxBare} on a latest ladder) and brands the map does not know are not counted. Rank orders listings by recent unit sales on one Amazon node; it is not revenue or market share.`;
  if (!read.length) return { text: "No Amazon ladder has been read on this node yet.", limit };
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
  const out = markets.filter((m) => d(m) == null);
  const names = (xs: ShelfMarketRead[]) => andList(xs.map((m) => m.label));
  const parts: string[] = [];
  if (rose.length) parts.push(`rose in ${names(rose)}`);
  if (fell.length) parts.push(`fell in ${names(fell)}`);
  if (flat.length) parts.push(`moved less than ${FLAT_SLOTS} slot in ${names(flat)}`);
  if (parts.length) {
    text += ` Over ${SHELF_LOOKBACK_DAYS} days (${SHELF_WINDOW_DAYS}-day means) the count ${andList(parts)}`;
    text += out.length ? `; ${names(out)} ${isAre(out.length)} not compared.` : ".";
  } else {
    text += ` No marketplace has a comparable ${SHELF_LOOKBACK_DAYS}-day change yet.`;
  }
  return { text, limit };
}

/** The Shelf tile's caution chips: thin coverage, a stale market, a market never read. */
export function shelfChips(markets: ShelfMarketRead[]): QualityChip[] {
  const out: QualityChip[] = [];
  for (const m of markets) {
    if (!m.latest) {
      out.push({ label: `${m.label}: not read`, title: `No ${m.label} ladder has been read on this node — absent from every count, not zero.` });
      continue;
    }
    if (m.coverage.low) {
      out.push({
        label: `${m.label}: ${m.coverage.read} of ${m.coverage.span} days read`,
        title: `${Math.round((100 * m.coverage.read) / Math.max(1, m.coverage.span))}% of days read${m.coverage.since ? ` since ${dayMonthLabel(m.coverage.since)}` : ""} — below 80%. Failed captures are gaps, never interpolated.`,
      });
    }
    if (m.lagDays >= 3) {
      out.push({ label: `${m.label}: last read ${dayMonthLabel(m.latest.date)}`, title: `The newest ${m.label} ladder read is ${plural(m.lagDays, "day")} older than the other markets'.` });
    }
  }
  return out;
}

// ─── Brands (the shelf lede) ────────────────────────────────────────────────

export function brandsText(b: BrandsRead): ReadsAs {
  const left = [...b.unread, ...b.noPrior];
  const limit =
    `Day over day on one Amazon node. "Moved most" is the Shelf lede's order — rank moves plus 12 per SKU in or out — a sort, not a score. Rank orders listings by recent unit sales on one Amazon node; it is not revenue or market share.` +
    (left.length ? ` ${andList(left)} left out of this pair.` : "");
  if (b.baseline) return { text: "No marketplace has two usable captures in a row, so there is no movement to read yet.", limit };
  if (!b.lede) return { text: "No mapped brand moved between the last two captures.", limit };
  let text = `${b.lede.top.brand} moved most between the last two captures: ${describeMovement(b.lede.top)}.`;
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

export function brandsChips(b: BrandsRead): QualityChip[] {
  const out: QualityChip[] = [];
  if (b.unread.length) out.push({ label: `${andList(b.unread)} unread`, title: "The latest capture failed or is missing for these markets, so they are excluded from this read — not counted as no movement." });
  if (b.noPrior.length) out.push({ label: `${andList(b.noPrior)}: no prior`, title: "No usable prior capture for these markets, so their ranks cannot be read as movement and are excluded." });
  return out;
}

// ─── Stocks (the K-beauty equal-weight line; the equity fold's "all" line) ──

const PERIOD_PHRASE: Record<StockPeriod, string> = {
  "1m": "over the last month",
  "3m": "over the last three months",
  ytd: "this year",
  "1y": "over the last year",
};

export function stocksText(s: StocksRead, period: StockPeriod = "ytd"): ReadsAs {
  const [all, ks, kq] = s.rows;
  const a = all.returns[period];
  const idx = (r: (typeof s.rows)[number]) => (r.returns[period] != null ? `${r.label} ${moved(r.returns[period]!)}` : `${r.label} has no figure`);
  let text =
    a != null
      ? `The equal-weight line of ${s.members.n} K-beauty names ${moved(a)} ${PERIOD_PHRASE[period]} to ${niceDate(s.asOf)}; ${idx(ks)} and ${idx(kq)}.`
      : `The equal-weight line of ${s.members.n} K-beauty names has no figure ${PERIOD_PHRASE[period]} to ${niceDate(s.asOf)}.`;
  const vk = s.vs.kospi[period];
  const vq = s.vs.kosdaq[period];
  const vs = [vk != null ? `${formatPp(vk)} against KOSPI` : null, vq != null ? `${formatPp(vq)} against KOSDAQ` : null].filter(Boolean);
  if (vs.length) text += ` That is ${vs.join(" and ")}.`;
  const limit =
    `Prices only (split-adjusted, no dividends), equal weight, rebalanced each month-end. ` +
    `${s.members.kospi} names list on KOSPI and ${s.members.kosdaq} on KOSDAQ, so both are shown. A line, not a score or a portfolio.`;
  return { text, limit };
}

// ─── Companies (compared revenue growth above / below their markets) ────────

const WITHHELD_CLAUSE: Record<string, (names: string, n: number) => string> = {
  unread: (_names, n) => ` ${n === 1 ? "One is" : `${n} are`} withheld until every destination behind ${n === 1 ? "it" : "them"} is read — nothing is estimated.`,
  fx: (names, n) => ` ${names} ${n === 1 ? "has" : "have"} no USD growth (the USD/KRW average is not available).`,
  unavailable: (_names, n) => ` For ${n === 1 ? "one" : n}, Korea Customs exports could not be read.`,
  not_comparable: (names) => ` For ${names}, a customs code change makes the market comparison not comparable.`,
  no_rate: (names) => ` For ${names}, a market line has no growth rate (small base).`,
};

export function companiesText(r: CompaniesRead): ReadsAs {
  const cmp = [...r.faster, ...r.slower, ...r.level];
  let text: string;
  if (!r.total) text = "No company records are loaded.";
  else if (!cmp.length) text = `None of the ${r.total} companies can be compared with their markets today.`;
  else {
    text =
      // Split by the sign of outgrowth only, so the wording must not say
      // "grew": a name whose revenue fell less than its market is "above".
      `${cmp.length} of ${r.total} companies can be compared with their markets today: ${r.faster.length} with compared revenue growth above market growth at their mix (positive outgrowth), ${r.slower.length} below` +
      (r.level.length ? `, ${r.level.length} level to one decimal` : "") +
      ".";
  }
  const byWhy = new Map<string, string[]>();
  for (const w of r.withheld) byWhy.set(w.why, [...(byWhy.get(w.why) ?? []), w.name]);
  for (const [why, names] of byWhy) text += WITHHELD_CLAUSE[why](andList(names), names.length);
  const nd = r.notCompared.filter((x) => x.why === "not_disclosed").map((x) => x.name);
  const nl = r.notCompared.filter((x) => x.why === "no_lines").map((x) => x.name);
  if (nd.length) text += ` ${andList(nd)} ${nd.length === 1 ? "discloses" : "disclose"} no regional split.`;
  if (nl.length) text += ` ${andList(nl)} ${nl.length === 1 ? "has" : "have"} no export comparator.`;

  const [main, ...others] = r.periods;
  let limit = main ? `Latest filing, USD: ${main.label}${others.length ? ` (${others.map((o) => `${andList(o.names)}: ${o.label}`).join("; ")})` : ""}.` : "";
  // The names are split above/below by the growth of their COMPARED lines,
  // not their total revenue — APR's Korea line and an ODM's overseas plants
  // sit outside it — so a reader checking a name against its reported total
  // must be told which revenue this is before the two numbers disagree.
  if (cmp.length) limit += " Growth is of each company's compared revenue lines, not its total revenue.";
  limit += odmClause(cmp);
  limit += " Outgrowth = compared revenue growth − market growth, in pp, split at 0.0pp as printed; not a forecast or a score.";
  return { text, limit: limit.trim() };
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
  const n = odms.length;
  // Every ODM's Korea parent is compared with the World (companyDrivers
  // tests pin it), so an off-World line is a second Korea entity.
  const whose = n > 1 ? "their Korea entities" : odms[0].offWorld.length ? "its Korea entities" : "its Korea entity";
  const lead = n === cmp.length ? `${n === 1 ? "The compared name is an ODM" : `All ${n} compared are ODMs`},` : n === 1 ? "The ODM among them is" : `The ${n} ODMs among them are`;
  const off = odms.flatMap((c) => c.offWorld.map((l) => `${c.name}'s ${l.line} against exports to ${l.regions}`));
  return ` ${lead} read by ${whose} only and set against total cosmetics exports to the World${off.length ? ` (${andList(off)})` : ""}.`;
}

export function companiesChips(r: CompaniesRead): QualityChip[] {
  if (!r.withheld.length) return [];
  return [
    {
      label: `${r.withheld.length} of ${r.total} withheld`,
      title: `${andList(r.withheld.map((w) => w.name))}: market growth at their mix is withheld (${[...new Set(r.withheld.map((w) => WITHHELD_SHORT[w.why]))].join("; ")}). Nothing is estimated in the meantime.`,
    },
  ];
}

export const WITHHELD_SHORT: Record<string, string> = {
  unread: "markets not fully read",
  fx: "USD/KRW average not available",
  unavailable: "exports not available",
  not_comparable: "customs code change",
  no_rate: "a line with no rate",
};

// ─── The cross-check ────────────────────────────────────────────────────────

export const AGREEMENT_RULE = `Each side is up, down or flat — exports flat within ±${Math.round(FLAT_YOY * 100)}%, the shelf flat when it moved less than ${FLAT_SLOTS} slot either way. The same direction reads "agree", different directions "diverge"; a missing side, or Amazon markets in one row pointing different ways, reads "n/a". Nothing is weighed, netted or summed into a score.`;

const NA_TEXT: Record<NaReason, string> = {
  exports_unavailable: "exports not loaded",
  exports_withheld: "no export rate",
  no_amazon: "no Amazon marketplace read",
  shelf_unavailable: "shelf not loaded",
  shelf_withheld: "shelf change withheld",
  shelf_mixed: "Amazon markets point different ways",
};

/** The Read column: the state's word, and for n/a the reason. */
export function crossReadText(row: CrossRow): { label: string; reason: string | null } {
  if (row.read === "agree") return { label: "agree", reason: null };
  if (row.read === "diverge") return { label: "diverge", reason: null };
  return { label: "n/a", reason: row.naReason ? NA_TEXT[row.naReason] : null };
}

/** The export cell's words when there is no rate: the fold's reason, with member coverage when unread. */
export function exportsCellText(row: CrossRow): { text: string; title: string; caution: boolean } {
  const e = row.exports;
  if (!e) return { text: "not loaded", title: "The export payload is not available.", caution: true };
  if (e.pct != null) return { text: formatPct(e.pct), title: `Three months to ${monthLabel(e.period)} against the same months a year earlier.`, caution: false };
  if (e.why === "unread") return { text: e.missing ? coverageText(e.missing) : "unread", title: `${WHY_TEXT.unread}, so the 3-month YoY is withheld.`, caution: true };
  if (e.why === "break") return { text: "not comparable", title: WHY_TEXT.break, caution: true };
  return { text: e.why === "small_base" ? "small base" : "—", title: e.why ? WHY_TEXT[e.why] : "", caution: false };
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
  caution: boolean;
}

/** The window's heading: since the last visit, or why it is the default. */
export function sinceText(w: VisitWindow): string {
  if (w.kind === "last_visit") return `Since your last visit, ${kstStamp(w.since)}`;
  if (w.kind === "no_storage") return `This browser keeps no last-visit date, so this covers the last 7 days (since ${dayMonthLabel(kstIsoDate(w.since))})`;
  return `First visit in this browser — the last 7 days (since ${dayMonthLabel(kstIsoDate(w.since))})`;
}

export function exportsChangeLines(d: DemandRead | null, status: TradeStatus | null, prev: OverviewSnapshot | null, sinceIso: string): ChangeLine[] {
  if (!d) return [];
  const out: ChangeLine[] = [];
  const p = d.lede.period;
  const h = d.lede.world;
  const prevEx = prev?.exports;
  const isNew = prevEx ? p > prevEx.latest : releaseDateOf(p) > kstIsoDate(sinceIso);
  if (isNew) {
    out.push({
      source: "exports",
      text: `Korea Customs: ${monthLabel(p)} is in — ${formatUsd(h.usd)}, ${h.yoy.delta.pct != null ? `${formatPct(h.yoy.delta.pct)} YoY` : "no YoY"}${h.yoy3mma.pct != null ? `, ${formatPct(h.yoy3mma.pct)} on the 3-month measure` : ""}.`,
      caution: false,
    });
  }
  const now = new Set(d.lede.withheld.map((w) => w.key));
  if (prevEx && prevEx.latest === p) {
    const filled = prevEx.withheld.filter((k) => !now.has(k));
    if (filled.length) out.push({ source: "exports", text: `Now read in full for ${shortMonth(p)}: ${andList(filled.map(seriesLabel))}.`, caution: false });
    const lost = [...now].filter((k) => !prevEx.withheld.includes(k));
    if (lost.length) out.push({ source: "exports", text: `Withheld for ${shortMonth(p)} since your last visit: ${andList(lost.map(seriesLabel))} (not every member read).`, caution: true });
  } else if (isNew && now.size) {
    out.push({ source: "exports", text: `For ${shortMonth(p)}, ${plural(now.size, "destination")} ${isAre(now.size)} not read in full yet and ${now.size === 1 ? "is" : "are"} withheld.`, caution: true });
  }
  if (!out.length) {
    const next = status?.next;
    out.push({
      source: "exports",
      text: `Korea Customs: no new month${next ? `; ${monthLabel(next.period)} ${next.overdue ? "was due" : "is due"} ≈ ${dayMonthLabel(next.approxDate)}` : ""}.`,
      caution: !!next?.overdue,
    });
  }
  return out;
}

export function shelfChangeLines(h: ShelfHistory | null, sinceIso: string, labelOf: (m: string) => string = (m) => MARKET_NAME[m] ?? m): ChangeLine[] {
  if (!h) return [];
  const c = capturesSince(h, shelfSeenThrough(sinceIso));
  if (!c.max) return [{ source: "shelf", text: `Amazon: no new daily capture${c.latest ? ` (latest ${dayMonthLabel(c.latest)})` : ""}.`, caution: false }];
  const fewer = c.perMarket.filter((p) => p.n < c.max);
  return [
    {
      source: "shelf",
      text: `Amazon: ${plural(c.max, "new daily capture")} through ${dayMonthLabel(c.latest!)}${fewer.length ? `; fewer for ${andList(fewer.map((p) => `${labelOf(p.market)} (${p.n})`))}` : ""}.`,
      caution: fewer.length > 0,
    },
  ];
}

export function brandsChangeLines(b: BrandsRead | null, sinceIso: string): ChangeLine[] {
  if (!b || b.baseline || !b.latestDate || b.latestDate <= shelfSeenThrough(sinceIso)) return [];
  const pair = b.priorDate ? `${dayMonthLabel(b.priorDate)} → ${dayMonthLabel(b.latestDate)}` : dayMonthLabel(b.latestDate);
  if (!b.lede) return [{ source: "brands", text: `Latest pair (${pair}): no mapped brand moved.`, caution: false }];
  return [{ source: "brands", text: `Latest pair (${pair}): ${b.lede.top.brand} moved most — ${describeMovement(b.lede.top)}.`, caution: false }];
}

export function stocksChangeLines(r: EquityIndexResult | null, sinceIso: string): ChangeLine[] {
  if (!r) return [];
  // The last session whose close the reader could have seen: the board's own
  // close cutoff (KRX_CLOSED_BY_KST_MINUTES), applied at the moment they looked.
  const sinceDate = krxClosedThrough(Date.parse(sinceIso));
  const all = r.lines.find((l) => l.id === "all");
  const line = returnSince(r.dates, all?.levels, sinceDate, r.asOf);
  if (!line) {
    const newer = r.dates.some((d) => d > sinceDate && d <= r.asOf);
    return [{ source: "stocks", text: newer ? "KRX: the K-beauty line has no level to compare across your window." : `KRX: no new close (latest ${niceDate(r.asOf)}).`, caution: newer }];
  }
  const idx = (sym: string, label: string) => {
    const b = r.benchmarks.find((x) => x.symbol === sym);
    const x = returnSince(r.dates, b?.levels, sinceDate, r.asOf);
    return x ? `${label} ${formatPct(x.pct)}` : `${label} not available`;
  };
  return [
    {
      source: "stocks",
      text: `K-beauty equal-weight line ${formatPct(line.pct)} from the ${niceDate(line.from)} close to ${niceDate(line.to)} (${plural(line.sessions, "session")}); ${idx("^KS11", "KOSPI")}, ${idx("^KQ11", "KOSDAQ")}.`,
      caution: false,
    },
  ];
}

export function companiesChangeLines(c: CompaniesPayload | null, prev: OverviewSnapshot | null): ChangeLine[] {
  if (!c || !prev?.companies) return [];
  const r: CompaniesRead = companiesRead(c);
  const was = prev.companies;
  const nameOf = new Map(c.companies.map((e) => [e.companyId, e.fold.name]));
  const out: ChangeLine[] = [];
  const cmp = [...r.faster, ...r.slower, ...r.level];
  const added = cmp.filter((x) => !was.compared.includes(x.companyId));
  if (added.length) out.push({ source: "companies", text: `Now compared with their markets: ${andList(added.map((x) => `${x.name} (${formatPp(x.pp)})`))}.`, caution: false });
  const dropped = was.compared.filter((id) => !cmp.some((x) => x.companyId === id));
  if (dropped.length) out.push({ source: "companies", text: `No longer compared: ${andList(dropped.map((id) => nameOf.get(id) ?? id))} — now withheld.`, caution: true });
  const filings = c.companies.filter((e) => was.periods[e.companyId] && was.periods[e.companyId] !== e.fold.current.label);
  if (filings.length) out.push({ source: "companies", text: `New filing period: ${andList(filings.map((e) => `${e.fold.name} (${e.fold.current.label})`))}.`, caution: false });
  if (!out.length) out.push({ source: "companies", text: "Companies: no change in which names can be compared.", caution: false });
  return out;
}

/**
 * Release 2: "Destinations rising (3-month YoY): 7 of 8 → 9 of 11 since your
 * last visit (Aug 2026)" — only when the month or the count moved. Amber only
 * when the denominator moved because unread blocs did (read in, or dropped
 * out): that is about the read, not the market.
 */
export function breadthChangeLines(d: DemandRead | null, prev: OverviewSnapshot | null): ChangeLine[] {
  const b = d?.breadth;
  const was = snapBreadth(prev);
  if (!b || b.state !== "ok" || !was) return [];
  if (was.period === b.period && was.n === b.up && was.m === b.of) return [];
  const when = was.period === b.period ? monthLabel(b.period) : `${monthLabel(was.period)} → ${monthLabel(b.period)}`;
  const unreadMoved = was.u == null || was.u !== b.unread.length;
  return [
    {
      source: "exports",
      text: `Destinations rising (3-month YoY): ${was.n} of ${was.m} → ${b.up} of ${b.of} since your last visit (${when}).`,
      caution: was.m !== b.of && unreadMoved,
    },
  ];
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
      out.push({ source: "shelf", text: stop(`${labelOf(m)}: top K-brand owner changed from ${before.name} to ${now.name}`), caution: false });
    }
  }
  return out;
}
