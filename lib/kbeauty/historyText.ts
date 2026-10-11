import { andList } from "./companiesView";
import {
  compareWindows,
  DURABLE_RESIDENCY,
  sevenSevenWindows,
  spansTurnover,
  TRANSIENT_RESIDENCY,
  type BackdropDay,
  type MarketEvent,
  type MarketPresence,
  type OwnerHistory,
} from "./history";
import { MARKET_LABEL } from "./marketplaces";
import { SALE_QUORUM, SALE_QUORUM_MARKETS, TAXONOMY_BREAK_CHURN } from "./shelf";
import { dayMonthLabel } from "./tradePeriods";

/**
 * The "so what" under an owner's shelf history — three fixed lines, every one
 * of them arithmetic on the ledger. Kept pure so the wording cannot drift
 * between surfaces and so a sentence can never say more than its numbers.
 *
 * The lines are deliberately templated rather than written per company: prose
 * written for one quarter's numbers is wrong the next quarter, and a sentence
 * that claims "accelerating" or "franchise" has left arithmetic for opinion.
 */

export interface OwnerRead {
  /** What the ledger shows — presence, breadth, durability, best rank. */
  shows: string;
  /** What it cannot say — the channel caveat and the ownership caveat. */
  cannot: string;
  /** What to watch — concentration, the 7-vs-7 read, transient listings; null when no clause passes its gate. */
  watch: string | null;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const plural = (n: number, s: string) => `${n} ${s}${n === 1 ? "" : "s"}`;
const where = (m: MarketPresence) => MARKET_LABEL[m.marketplace] ?? m.marketplace;

/** The printed definition of "durable" — must match history.ts exactly. */
export const DURABLE_LABEL = `≥ ${pct(DURABLE_RESIDENCY)} residency and on the latest read day`;

export function mainMarket(o: OwnerHistory): MarketPresence {
  return Object.values(o.markets).sort((a, b) => b.slotDays - a.slotDays || a.marketplace.localeCompare(b.marketplace))[0];
}

/** True when "≤" is licensed: the window hero outranked every bare slot on
 *  every observed day (see history.ts rule 4). */
export const heroBoundEstablished = (m: MarketPresence) => m.boundDays === m.observed;

/**
 * The concentration clause — only a BOUNDED share ("≤ x%", the hero outranked
 * every untitled slot on every observed day), or the fact of a single visible
 * listing; null otherwise (a share among titled listings alone is incomplete).
 */
export function heroLine(m: MarketPresence): string | null {
  if (m.listingCount < 2) return `single visible listing in ${where(m)}`;
  if (heroBoundEstablished(m)) return `top listing ≤ ${pct(m.heroShare ?? 0)} of rank-weighted slot-days in ${where(m)}`;
  return null;
}

/** The 7-vs-7 clause — only where the windows pass the gates (no break, steady untitled slots); null otherwise. Labelled when its windows span a market-wide turnover (`events`, the ledger's). */
export function moveLine(m: MarketPresence, events?: readonly MarketEvent[] | null): string | null {
  const c = compareWindows(m.series, m.breaks);
  if (!c || !c.comparable) return null;
  const best = c.bestPrior != null && c.bestLast != null ? `, median best rank #${c.bestPrior} → #${c.bestLast}` : "";
  const turnover = turnoverText([{ who: "", dates: spansTurnover(sevenSevenWindows(m.series.map((s) => s.date)), events, m.marketplace) }]);
  return `${where(m)}: ${c.slotsPrior} → ${c.slotsLast} slots, last 7 against prior 7 observed days${best}${turnover ? `; ${turnover}` : ""}`;
}

/** `readTime` is when the node is read each day (`readTimeOf` in nodes.ts):
 *  Japan's Makeup ladder is read at 07:20 KST, the others at 07:00. `events`
 *  are the ledger's market-wide turnovers, for the 7-vs-7 clause's label. */
export function ownerRead(o: OwnerHistory, nodeLabel: string, readTime = "07:00 KST", events?: readonly MarketEvent[] | null): OwnerRead {
  const ms = Object.values(o.markets);
  const presence = ms.reduce((a, m) => a + m.presenceDays, 0);
  const observed = ms.reduce((a, m) => a + m.observed, 0);
  const listings = ms.reduce((a, m) => a + m.listingCount, 0);
  const durable = ms.reduce((a, m) => a + m.durable, 0);
  const transient = ms.reduce((a, m) => a + m.transient, 0);
  const best = Math.min(...ms.map((m) => m.best));
  const bestWhere = ms.filter((m) => m.best === best).map((m) => m.marketplace).join("/");
  const main = mainMarket(o);

  const shows =
    `${o.brands.join(", ")} held an attributed slot on ${presence} of ${observed} observed market-days across ${plural(ms.length, "market")}: ` +
    `${plural(listings, "titled listing")}, ${durable} durable (${DURABLE_LABEL}), best rank #${best} (${bestWhere}).`;

  const channel =
    `Revenue, units or growth. Rank is relative unit velocity in one channel (Amazon ${nodeLabel}, ${readTime} snapshot), ` +
    `and every count is a floor (≥) while untitled slots exist.`;
  // `via` is named wherever a ticker or a filing belongs to an ANCESTOR rather
  // than to this owner. Without it the sentence asserts something the owner's
  // own record denies: Craver reads "listing reported" on the map while its
  // brands read "IPO in preparation" here, and the filing is Goodai's.
  const upstream = o.viaName ? ` via ${o.viaName}` : "";
  const ownership =
    o.expression === "direct"
      ? ` Consolidated into ${o.ticker ? `${o.ticker}${upstream}` : "the listed parent"}; still one channel among many.`
      : o.expression === "diluted"
        ? ` Listed parent, but minority or equity-method: the read-through to ${o.ticker ? `${o.ticker}${upstream}` : "the ticker"} is attenuated.`
        : o.expression === "ipo_pending"
          ? o.pendingViaName
            ? ` Private; ${o.pendingViaName} is the entity preparing to list, not this owner — a watch item, not a position.`
            : ` Private with an IPO in preparation: a watch item, not a position.`
          : o.expression === "none_private"
            ? ` Private owner — no tradable expression; an ODM or distributor link is a read-through, never ownership.`
            : ` Parent not established — this brand is unattributed to any company.`;

  const clauses = [heroLine(main), moveLine(main, events)].filter((x): x is string => !!x).map((x) => `${x.charAt(0).toUpperCase()}${x.slice(1)}.`);
  if (transient) clauses.push(`${plural(transient, "listing")} at ≤ ${pct(TRANSIENT_RESIDENCY)} residency.`);
  const watch = clauses.length ? clauses.join(" ") : null;

  return { shows, cannot: channel + ownership, watch };
}

/**
 * THE LABEL, worded once (whether a reading spans a turnover is
 * `spansTurnover`'s call): "the windows span the market-wide turnover of
 * 8 Oct". Several readings shown together get ONE clause naming each date
 * once — with no names when every reading shown (`shown`, default all passed)
 * spans the same turnovers, otherwise "in US and UK the windows span …",
 * grouped by date. Null when none spans one. `subject` names what spans it:
 * "the windows" (plural) by default, "the pair" for a day-over-day pair.
 */
export function turnoverText(spans: readonly { who: string; dates: readonly string[] }[], shown = spans.length, subject = "the windows"): string | null {
  const hit = spans.filter((s) => s.dates.length);
  if (!hit.length) return null;
  const groups = new Map<string, { who: string[]; dates: string[] }>();
  for (const s of hit) {
    const dates = [...new Set(s.dates)].sort();
    const g = groups.get(dates.join()) ?? { who: [], dates };
    g.who.push(s.who);
    groups.set(dates.join(), g);
  }
  const verb = subject.endsWith("s") ? "span" : "spans";
  const clause = (ds: string[]) => `${subject} ${verb} the market-wide ${ds.length === 1 ? "turnover" : "turnovers"} of ${andList(ds.map(dayMonthLabel))}`;
  const gs = [...groups.values()];
  if (gs.length === 1 && hit.length === shown) return clause(gs[0].dates);
  return gs.map((g) => `in ${andList(g.who)} ${clause(g.dates)}`).join("; ");
}

/** The History card's one clause on the rule (history.ts rule 2). */
export const TURNOVER_RULE = `${SALE_QUORUM} or more of the ${SALE_QUORUM_MARKETS.length} Western markets had more than ${
  TAXONOMY_BREAK_CHURN === 0.25 ? "a quarter" : pct(TAXONOMY_BREAK_CHURN)
} of their ladder change since the previous read, as during a store-wide sale.`;

export interface TurnoverCard {
  /** The read the turnover landed on, and the read before it. */
  date: string;
  from: string;
  /** "Market-wide turnover · 8 Oct 2026" */
  title: string;
  /** One row per market that turned over: its turnover (0–1) and its attributed K-brand slots on the read before and on the day — floors while a slot was bare. */
  rows: { market: string; churn: number; before: { k: number; floor: boolean } | null; on: { k: number; floor: boolean } | null }[];
}

/**
 * One dated card per market-wide turnover on a ladder, newest first: the
 * markets that turned over, by how much, and their K-brand slot counts on the
 * two reads — counts only, never a ratio. None when the payload carries no
 * events (an older cached one included).
 */
export function turnoverCards(h: { marketEvents?: readonly MarketEvent[] | null; backdrop: Record<string, readonly BackdropDay[]> }): TurnoverCard[] {
  const count = (m: string, d: string) => {
    const b = h.backdrop[m]?.find((x) => x.date === d);
    return b ? { k: b.k, floor: b.bare > 0 } : null;
  };
  return [...(h.marketEvents ?? [])]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((e) => ({
      date: e.date,
      from: e.from,
      title: `Market-wide turnover · ${dayMonthLabel(e.date)} ${e.date.slice(0, 4)}`,
      rows: e.markets.map((m) => ({ market: m, churn: e.churn[m], before: count(m, e.from), on: count(m, e.date) })),
    }));
}
