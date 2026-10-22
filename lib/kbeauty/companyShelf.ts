import { floorChange } from "./amazonTerms";
import { BARE_TOLERANCE, DEPTH, DURABLE_RESIDENCY, TOP_BAND, TRANSIENT_RESIDENCY, spansTurnover, type ShelfHistory, type TurnoverLabel } from "./history";
import { MIN_HISTORY_DAYS } from "./historyNodes";
import { MARKETS } from "./marketplaces";
import { NODES, ROOT_NODE_KEY, nodeByKey } from "./nodes";
import { MARKET_NAME, SHELF_STALE_DAYS, addDays, shelfDirection, type Direction } from "./overview";
import { READ_COVERAGE_WARN } from "./signal";
import { dayMonthLabel } from "./tradePeriods";

/**
 * "On Amazon · last 30 days" — one listed company's read of the Amazon
 * ladders, lane by lane (node × marketplace). Pure and client-safe: the
 * ShelfHistory ledgers the Shelf tab already folds (history.ts) in, a small
 * read model out. No new fetch and no new arithmetic kind: slot counts, a
 * residency, a rank weight and a bound, each the ledger's own rule applied to
 * a fixed 30-day window, so two companies are read on the same span.
 *
 * WHO COUNTS. An owner counts toward a company only when the ledger credits
 * it to the company's OWN ticker AND its expression is `direct` — listed and
 * consolidated, so the listing's sales sit in that ticker's revenue (COSRX for
 * Amorepacific, 090430.KS). An equity-accounted (`diluted`) owner on the same
 * ticker is named and never counted: its sales are not in revenue. A brand
 * held by a listed PARENT on another ticker is another company (Innisfree is
 * Amorepacific Holdings', 002790.KS), whatever subsidiary sells it abroad.
 *
 * THE LEDGER'S RULES, KEPT.
 *  · Days credited to another owner (an ownership era boundary inside the
 *    window — `elsewhere`) are skipped, never counted as absent.
 *  · Durable = residency ≥ DURABLE_RESIDENCY in the window AND on the newest
 *    day; transient = residency ≤ TRANSIENT_RESIDENCY.
 *  · The top listing's share of the company's rank-weighted slot-days is an
 *    upper bound ("≤") only when it outranked the best bare slot (`bareBest`)
 *    on every day of the window; otherwise it is a share among titled listings.
 *  · Counts are floors while any slot was bare.
 *  · A lane under MIN_HISTORY_DAYS days read in the window is held; the change
 *    against the prior 30 days needs both windows over that bar, no continuity
 *    break between them, and bare-slot means within BARE_TOLERANCE.
 * No score, no sort across companies, no estimate of a sale.
 */

export const COMPANY_SHELF_WINDOW_DAYS = 30;

/**
 * The ladders On Amazon reads: Beauty and Facial skin care, the two read in
 * every market. Japan's Makeup ladder is not one of them, so a company whose
 * only slots are there (LG H&H's VDL, Manyo Factory's ma:nyo) "held no
 * K-brand slot" on THESE ladders — the card names them, never "the Amazon
 * ladders" as if they were all.
 */
export const COMPANY_SHELF_NODES = [ROOT_NODE_KEY, "beauty/face"] as const;

export interface CompanyRef {
  companyId: string;
  ticker: string;
}

export interface ListingSummary {
  asin: string;
  title?: string;
  brand: string;
  /** Of the company's rank-weighted slot-days in the window (weight DEPTH − rank + 1). */
  share: number;
  /** Outranked the best bare slot on every day of the window: the share is an upper bound ("≤"). */
  bound: boolean;
  /** The company's only listing in the window — its share is the whole presence by definition. */
  single: boolean;
  /** On the ladder on the market's first collected day: tenure prints "≥". */
  censored: boolean;
  /** Days present in the window. */
  days: number;
}

export interface LaneCaution {
  kind: "coverage" | "stale";
  label: string;
  title: string;
}

export type LaneWhy = "not_collected" | "thin" | "break" | "bare";

export interface LaneChange {
  /** Mean company slots a read day, now minus the prior 30 days. Null when withheld. */
  delta: number | null;
  /** Share of K-brand slot-days, now minus prior, in pp. */
  sharePp: number | null;
  /** Up / down / flat on the Overview's own band (FLAT_SLOTS). */
  direction: Direction | null;
  why: LaneWhy | null;
  detail: string | null;
  /** Thin, break or bare: amber. Not collected that far back: a standing fact, neutral. */
  caution: boolean;
}

export interface LaneRead {
  node: string;
  /** "Facial skin care" */
  nodeLabel: string;
  market: string;
  marketLabel: string;
  state: "shown" | "held";
  window: { from: string; to: string };
  /** The days the lane was collected inside the window: the window itself, or a shorter span for a lane collected for less (printed "20 Sep – 5 Oct"). */
  span: { from: string; to: string; full: boolean };
  /** Observed (validated) days inside the window. */
  days: number;
  /** Calendar days inside the window the lane was being collected. */
  collected: number;
  slotDays: number;
  kSlotDays: number;
  /** Company slot-days ÷ attributed K-brand slot-days. */
  share: number | null;
  meanSlots: number | null;
  prior: { from: string; to: string; days: number; share: number | null; meanSlots: number | null } | null;
  change: LaneChange;
  /** The market-wide turnovers the change's label names, from the start of the 30 days before to the end of the window (history.ts `spansTurnover`): the change is labelled, never adjusted. */
  turnovers: TurnoverLabel;
  /** The turnovers the 30-day LEVEL's own window spans or follows: the share is labelled as well as its change (framing point 4). */
  levelTurnovers: TurnoverLabel;
  listings: number;
  durable: number;
  transient: number;
  topListing: ListingSummary | null;
  /** Shown only when more than one brand charted and one charted on more slot-days than every other; null on a tie. */
  topBrand: { brand: string; share: number } | null;
  brands: string[];
  /** Best rank on the lane's newest day; null when absent that day. */
  best: number | null;
  /** Days on which any of the company's listings held a top-10 rank. */
  top10Days: number;
  /** A slot was bare on some day of the window: every count is a floor. */
  floor: boolean;
  cautions: LaneCaution[];
}

export interface CompanyShelfRead {
  companyId: string;
  ticker: string;
  /** Lanes with any company slot-day in the window, in node then marketplace order. */
  lanes: LaneRead[];
  /** Equity-accounted owners on the ticker: named, never counted. */
  equityAccounted: string[];
  /** No slot-day on any lane read — one sentence, never a row of zeros. */
  none?: true;
}

const DAY = 86_400_000;
const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
const weightOf = (rank: number) => Math.max(0, DEPTH - rank + 1);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** "Facial skin care" from "Facial skin care · Top 100". */
export function nodeShortLabel(key: string): string {
  return (nodeByKey(key)?.label ?? key).split("·")[0].trim();
}

interface Merged {
  asin: string;
  brand: string;
  title?: string;
  ranks: (number | null)[];
  elsewhere: Set<number>;
  censored: boolean;
}

function lane(h: ShelfHistory, market: string, ticker: string, windowDays: number): LaneRead | null {
  const cal = h.calendar[market];
  const obs = cal?.observed ?? [];
  if (!obs.length) return null;
  const owners = h.owners.filter((o) => o.ticker === ticker && o.expression === "direct" && o.markets[market]);
  if (!owners.length) return null;

  // Merge the counted owners' listings by ASIN: a listing credited to two
  // counted owners across an era boundary is one listing of the company.
  const merged = new Map<string, Merged>();
  for (const o of owners) {
    for (const l of o.markets[market].listings) {
      const m = merged.get(l.asin) ?? { asin: l.asin, brand: l.brand, title: l.title, ranks: Array<number | null>(obs.length).fill(null), elsewhere: new Set<number>(), censored: false };
      l.ranks.forEach((r, i) => {
        if (r != null) m.ranks[i] = m.ranks[i] == null ? r : Math.min(m.ranks[i]!, r);
      });
      for (const i of l.elsewhere) m.elsewhere.add(i);
      m.censored ||= l.censored;
      m.title ??= l.title;
      merged.set(l.asin, m);
    }
  }
  // `elsewhere` = credited to an owner that is NOT counted for this company.
  for (const m of merged.values()) for (const i of [...m.elsewhere]) if (m.ranks[i] != null) m.elsewhere.delete(i);

  const newest = obs[obs.length - 1];
  const last = obs.length - 1;
  const from = addDays(newest, -(windowDays - 1));
  const priorTo = addDays(newest, -windowDays);
  const priorFrom = addDays(newest, -(2 * windowDays - 1));
  const idxIn = (a: string, b: string) => obs.map((d, i) => (d >= a && d <= b ? i : -1)).filter((i) => i >= 0);
  const win = idxIn(from, newest);
  const pri = idxIn(priorFrom, priorTo);
  const back = new Map((h.backdrop[market] ?? []).map((d) => [d.date, d]));

  const slotsOn = (i: number) => [...merged.values()].filter((m) => m.ranks[i] != null).length;
  const kOn = (i: number) => back.get(obs[i])?.k ?? 0;
  const bareOn = (i: number) => back.get(obs[i])?.bare ?? 0;
  const slotDays = sum(win.map(slotsOn));
  if (slotDays === 0) return null;
  const kSlotDays = sum(win.map(kOn));

  // Listings charted in the window, with the ledger's residency rule.
  const listings = [...merged.values()]
    .map((m) => {
      const present = win.filter((i) => m.ranks[i] != null).length;
      const eligible = win.filter((i) => !m.elsewhere.has(i)).length;
      const residency = eligible > 0 ? present / eligible : 0;
      const weight = sum(win.map((i) => (m.ranks[i] != null ? weightOf(m.ranks[i]!) : 0)));
      return { m, present, residency, weight };
    })
    .filter((x) => x.present > 0)
    .sort((a, b) => b.weight - a.weight || a.m.asin.localeCompare(b.m.asin));
  const totalW = sum(listings.map((x) => x.weight));
  const top = listings[0];
  const bound = top
    ? win.every((i) => {
        const bb = back.get(obs[i])?.bareBest ?? null;
        return bb == null || (top.m.ranks[i] != null && top.m.ranks[i]! < bb);
      })
    : false;

  const byBrand = new Map<string, number>();
  for (const x of listings) byBrand.set(x.m.brand, (byBrand.get(x.m.brand) ?? 0) + x.present);
  const brands = [...byBrand.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  const node = nodeByKey(h.node);
  const since = node?.since?.[market];
  const start = since && since > (h.window.first || "") ? since : h.window.first;
  const collected = (h.window.dates.length ? h.window.dates : obs).filter((d) => d >= from && d <= newest && d >= start).length;
  const days = win.length;

  const cautions: LaneCaution[] = [];
  if (collected > 0 && days / collected < READ_COVERAGE_WARN) {
    cautions.push({
      kind: "coverage",
      label: `${days} of ${collected} days read`,
      title: `${Math.round((100 * days) / collected)}% of the window's days read${since ? ` (collected since ${dayMonthLabel(since)})` : ""} — below ${Math.round(READ_COVERAGE_WARN * 100)}%. A failed read is a gap, never filled in.`,
    });
  }
  const lag = h.window.last ? dayDiff(newest, h.window.last) : 0;
  if (lag >= SHELF_STALE_DAYS) {
    cautions.push({ kind: "stale", label: "stale", title: `The newest read for this lane is ${dayMonthLabel(newest)}, ${lag} days behind the list's newest day.` });
  }

  const share = kSlotDays > 0 ? slotDays / kSlotDays : null;
  const meanSlots = days > 0 ? slotDays / days : null;

  // The prior 30 days, under the Overview's own comparability gates.
  const priorSlotDays = sum(pri.map(slotsOn));
  const priorK = sum(pri.map(kOn));
  const prior = { from: priorFrom, to: priorTo, days: pri.length, share: priorK > 0 ? priorSlotDays / priorK : null, meanSlots: pri.length ? priorSlotDays / pri.length : null };
  const bankStart = cal.days[0]?.date ?? obs[0];
  const meanBare = (ix: number[]) => (ix.length ? sum(ix.map(bareOn)) / ix.length : 0);
  let change: LaneChange;
  const withheld = (why: LaneWhy, detail: string, caution: boolean): LaneChange => ({ delta: null, sharePp: null, direction: null, why, detail, caution });
  const brk = cal.breaks.find((b) => b.date > priorFrom && b.date <= newest);
  if ((since && since > priorFrom) || bankStart > priorFrom) {
    change = withheld("not_collected", `collected only since ${dayMonthLabel(since && since > bankStart ? since : bankStart)}`, false);
  } else if (days < MIN_HISTORY_DAYS || pri.length < MIN_HISTORY_DAYS) {
    change = withheld("thin", `${pri.length} and ${days} days read in the two windows (at least ${MIN_HISTORY_DAYS} needed)`, true);
  } else if (brk) {
    change = withheld("break", brk.kind === "reshuffle" ? `the list was reshuffled on ${dayMonthLabel(brk.date)}` : `turnover is unobservable across a gap before ${dayMonthLabel(brk.date)}`, true);
  } else if (Math.abs(meanBare(win) - meanBare(pri)) >= BARE_TOLERANCE) {
    change = withheld("bare", `untitled slots ${meanBare(pri).toFixed(1)} → ${meanBare(win).toFixed(1)} a day, so the floor moved on its own`, true);
  } else {
    // The difference of the two levels as printed (amazonTerms.floorChange): "≥0.05" beside "+0.05", never "+0.1".
    const delta = floorChange(meanSlots!, prior.meanSlots!);
    change = {
      delta,
      sharePp: share != null && prior.share != null ? (share - prior.share) * 100 : null,
      direction: shelfDirection(delta),
      why: null,
      detail: null,
      caution: false,
    };
  }

  const onNewest = listings.map((x) => x.m.ranks[last]).filter((r): r is number => r != null);
  return {
    node: h.node,
    nodeLabel: nodeShortLabel(h.node),
    market,
    marketLabel: MARKET_NAME[market] ?? market,
    state: days < MIN_HISTORY_DAYS ? "held" : "shown",
    window: { from, to: newest },
    span: { from: start > from ? start : from, to: newest, full: !(start > from) },
    days,
    collected,
    slotDays,
    kSlotDays,
    share,
    meanSlots,
    prior: change.why === "not_collected" ? null : prior,
    change,
    turnovers: spansTurnover([{ from, to: newest }, { from: priorFrom, to: priorTo }], h.marketEvents, market),
    levelTurnovers: spansTurnover([{ from, to: newest }], h.marketEvents, market),
    listings: listings.length,
    durable: listings.filter((x) => x.residency >= DURABLE_RESIDENCY && x.m.ranks[last] != null).length,
    transient: listings.filter((x) => x.residency <= TRANSIENT_RESIDENCY).length,
    topListing: top
      ? {
          asin: top.m.asin,
          ...(top.m.title ? { title: top.m.title } : {}),
          brand: top.m.brand,
          share: totalW > 0 ? top.weight / totalW : 0,
          bound,
          single: listings.length === 1,
          censored: top.m.censored,
          days: top.present,
        }
      : null,
    // A tie at the top names no brand: the alphabetical tiebreak that orders `brands` is not a reading.
    topBrand: brands.length > 1 && brands[0][1] > brands[1][1] ? { brand: brands[0][0], share: brands[0][1] / slotDays } : null,
    brands: brands.map((b) => b[0]),
    best: onNewest.length ? Math.min(...onNewest) : null,
    top10Days: win.filter((i) => listings.some((x) => x.m.ranks[i] != null && x.m.ranks[i]! <= TOP_BAND)).length,
    floor: win.some((i) => bareOn(i) > 0),
    cautions,
  };
}

/**
 * One company's lanes, from the ledgers of every node read (keyed by node).
 * A ledger that is missing or empty contributes nothing; a lane where the
 * company has no slot-day in the window has no row.
 */
export function companyShelf(
  histories: Record<string, ShelfHistory | null | undefined>,
  company: CompanyRef,
  opts: { windowDays?: number } = {},
): CompanyShelfRead {
  const windowDays = opts.windowDays ?? COMPANY_SHELF_WINDOW_DAYS;
  const order = MARKETS.map((m) => m.marketplace);
  const lanes: LaneRead[] = [];
  const equity = new Set<string>();
  const nodeKeys = [...NODES.map((n) => n.key), ...Object.keys(histories).filter((k) => !NODES.some((n) => n.key === k))];
  for (const key of nodeKeys) {
    const h = histories[key];
    if (!h) continue;
    for (const o of h.owners) if (o.ticker === company.ticker && o.expression === "diluted") equity.add(o.name);
    const markets = [...h.markets].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99) || a.localeCompare(b));
    for (const m of markets) {
      const l = lane(h, m, company.ticker, windowDays);
      if (l) lanes.push(l);
    }
  }
  return {
    companyId: company.companyId,
    ticker: company.ticker,
    lanes,
    equityAccounted: [...equity].sort((a, b) => a.localeCompare(b)),
    ...(lanes.length ? {} : { none: true as const }),
  };
}

/**
 * The lane the card's sentence reads: the shown lane with the most company
 * slots a READ DAY (declared order on a tie). Not the most slot-days: lanes
 * have different numbers of days read inside the window (the Facial ladder's
 * bank is younger than Beauty's), so a slot-day total would switch the
 * sentence's lane as a younger bank fills, with nothing changed on the shelf.
 * Mean slots a day is the same presence on a common footing.
 */
export function largestLane(r: CompanyShelfRead): LaneRead | null {
  let best: LaneRead | null = null;
  for (const l of r.lanes) if (l.state === "shown" && l.meanSlots != null && (!best || l.meanSlots > best.meanSlots!)) best = l;
  return best;
}

/**
 * Slots on these ladders in the window, but on no lane read on enough days to
 * show (MIN_HISTORY_DAYS in the 30): the card leaves its On Amazon block out
 * entirely, and the Reference names the company so "unread" is never taken for
 * "absent" (VT Co. and iFamily SC, whose only lanes are Japan's, in October 2026).
 */
export function onAmazonLeftOut(r: CompanyShelfRead): boolean {
  return !r.none && !r.lanes.some((l) => l.state === "shown");
}
