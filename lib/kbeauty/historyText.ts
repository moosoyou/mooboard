import { compareWindows, DURABLE_RESIDENCY, TRANSIENT_RESIDENCY, type MarketPresence, type OwnerHistory } from "./history";
import { MARKET_LABEL } from "./marketplaces";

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
  /** What to watch — concentration, the 7-vs-7 read, transient listings. */
  watch: string;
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

export function heroLine(m: MarketPresence): string {
  if (m.listingCount < 2) return `single visible listing in ${where(m)} — no concentration stated`;
  const share = pct(m.heroShare ?? 0);
  if (heroBoundEstablished(m))
    return `top listing ≤ ${share} of rank-weighted slot-days in ${where(m)} (bound established on every observed day)`;
  return `top listing ${share} of attributed slot-days in ${where(m)} — bound established on ${m.boundDays} of ${m.observed} observed days, so a bare slot may outrank it`;
}

export function moveLine(m: MarketPresence): string {
  const c = compareWindows(m.series, m.breaks);
  if (!c) return `${where(m)}: fewer than 14 observed days, no 7-vs-7 read yet`;
  if (!c.comparable) return `${where(m)}: last 7 vs prior 7 not comparable — ${c.reason}`;
  const best = c.bestPrior != null && c.bestLast != null ? `median best rank #${c.bestPrior} → #${c.bestLast}` : `best-rank medians withheld (${c.reason})`;
  return `${where(m)}: ${c.slotsPrior} → ${c.slotsLast} slots, ${best}, comparable coverage`;
}

export function ownerRead(o: OwnerHistory, nodeLabel: string): OwnerRead {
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
    `Revenue, units or growth. Rank is relative unit velocity in one channel (Amazon ${nodeLabel}, 07:00 KST snapshot), ` +
    `and every count is a floor while bare slots exist — ${main.bareLatest} on the latest ${where(main)} ladder.`;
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

  const watch =
    `${heroLine(main)}. ${moveLine(main)}.` +
    (transient ? ` ${plural(transient, "listing")} at ≤ ${pct(TRANSIENT_RESIDENCY)} residency.` : "");

  return { shows, cannot: channel + ownership, watch };
}
