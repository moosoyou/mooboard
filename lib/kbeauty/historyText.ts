import { compareWindows, DURABLE_RESIDENCY, TRANSIENT_RESIDENCY, type MarketEvent, type MarketPresence, type OwnerHistory } from "./history";
import { MARKET_LABEL } from "./marketplaces";
import { NODES } from "./nodes";
import { SALE_QUORUM, SALE_QUORUM_MARKETS } from "./shelf";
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

/** The 7-vs-7 clause — only where the windows pass the gates (no break, steady untitled slots); null otherwise. */
export function moveLine(m: MarketPresence): string | null {
  const c = compareWindows(m.series, m.breaks);
  if (!c || !c.comparable) return null;
  const best = c.bestPrior != null && c.bestLast != null ? `, median best rank #${c.bestPrior} → #${c.bestLast}` : "";
  return `${where(m)}: ${c.slotsPrior} → ${c.slotsLast} slots, last 7 against prior 7 observed days${best}`;
}

/** `readTime` is when the node is read each day (`readTimeOf` in nodes.ts):
 *  Japan's Makeup ladder is read at 07:20 KST, the others at 07:00. */
export function ownerRead(o: OwnerHistory, nodeLabel: string, readTime = "07:00 KST"): OwnerRead {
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

  const clauses = [heroLine(main), moveLine(main)].filter((x): x is string => !!x).map((x) => `${x.charAt(0).toUpperCase()}${x.slice(1)}.`);
  if (transient) clauses.push(`${plural(transient, "listing")} at ≤ ${pct(TRANSIENT_RESIDENCY)} residency.`);
  const watch = clauses.length ? clauses.join(" ") : null;

  return { shows, cannot: channel + ownership, watch };
}

/** The ladders a market-wide sale day can be read on: those collected in at
 *  least SALE_QUORUM of the Western markets (Beauty and Facial skin care;
 *  Japan's Makeup ladder never can be). */
export const SALE_LADDER_KEYS: readonly string[] = NODES.filter(
  (n) => SALE_QUORUM_MARKETS.filter((m) => m in n.paths).length >= SALE_QUORUM,
).map((n) => n.key);

const dayBefore = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/**
 * The Reference's one naming of the market-wide sale days (history.ts rule 2):
 * per day, each ladder with the markets that turned over past the threshold
 * and by how much — against the read before, named when it was not the day
 * before (every one of those markets missed a day). Null when no ladder given
 * holds one.
 */
export function marketEventsLine(ladders: readonly { label: string; events: readonly MarketEvent[] }[]): string | null {
  const byDate = new Map<string, string[]>();
  for (const l of ladders) {
    for (const e of l.events) {
      const since = e.from === dayBefore(e.date) ? "" : ` (from ${dayMonthLabel(e.from)})`;
      const part = `${l.label}${since}: ${e.markets.map((m) => `${m} ${pct(e.churn[m])}`).join(", ")}`;
      byDate.set(e.date, [...(byDate.get(e.date) ?? []), part]);
    }
  }
  if (!byDate.size) return null;
  const days = [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([d, parts]) => `${dayMonthLabel(d)} — ${parts.join(" · ")}`);
  return (
    `Market-wide sale ${days.length === 1 ? "day" : "days"} in the window, read as one event rather than a reshuffle — ` +
    `the share of each top 100 that turned over from the day before: ${days.join("; ")}.`
  );
}
