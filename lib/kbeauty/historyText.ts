import { andList } from "./companiesView";
import { compareWindows, DURABLE_RESIDENCY, TRANSIENT_RESIDENCY, TURNOVER_HORIZON_DAYS, type BackdropDay, type MarketCalendar, type MarketEvent, type MarketPresence, type OwnerHistory, type WindowComparison } from "./history";
import { MARKET_LABEL } from "./marketplaces";
import { MARKET_NAME } from "./overview";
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

/**
 * The 7-vs-7 comparison a market shows — the scorecard's "Did it move", the
 * Watch line, the cards' clause: only where the windows pass the gates (no
 * break, steady untitled slots) and the owner held a slot in either (0 → 0 is
 * no reading); null otherwise.
 */
export function shownMove(m: MarketPresence): WindowComparison | null {
  const c = compareWindows(m.series, m.breaks);
  return c && c.comparable && ((c.slotsPrior ?? 0) > 0 || (c.slotsLast ?? 0) > 0) ? c : null;
}

/** The 7-vs-7 clause, where `shownMove` shows one; null otherwise. */
export function moveLine(m: MarketPresence): string | null {
  const c = shownMove(m);
  if (!c) return null;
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
  // Every market's listings, as in Shows — so its scope is named: the clauses before it read the main market alone.
  if (transient) clauses.push(`${ms.length > 1 ? `Across ${plural(ms.length, "market")}` : `In ${where(ms[0])}`}, ${transient} of ${plural(listings, "titled listing")} at ≤ ${pct(TRANSIENT_RESIDENCY)} residency.`);
  const watch = clauses.length ? clauses.join(" ") : null;

  return { shows, cannot: channel + ownership, watch };
}

/** A reading's name in the label, for one reading and for several: ["the comparison", "the comparisons"]. */
export type TurnoverSubject = readonly [one: string, many: string];

/** The default subject, and the day-over-day pair's (the Shelf lede, Movement, the Brands tile). */
export const COMPARISON: TurnoverSubject = ["the comparison", "the comparisons"];
export const PAIR: TurnoverSubject = ["the pair", "the pairs"];

/** One reading, for the label: its name, and what `spansTurnover` found for it. */
export interface TurnoverReading {
  who: string;
  dates: readonly string[];
  after?: string | null;
}

/** "5 weeks", from the horizon the label is decided by. */
const HORIZON_WORDS = TURNOVER_HORIZON_DAYS % 7 === 0 ? `${TURNOVER_HORIZON_DAYS / 7} weeks` : `${TURNOVER_HORIZON_DAYS} days`;

/**
 * THE LABEL, worded once (whether a reading is labelled is `spansTurnover`'s
 * call): "the comparison spans the market-wide turnover of 8 Oct", or, for a
 * reading whose days all fall after it, "the comparison includes days within
 * 5 weeks after the market-wide turnover of 8 Oct" — calendar days, as the
 * test counts them, not days read. `subject` names the
 * reading, and its number — and the verb's — is that of the readings the
 * clause is about ("" leaves only "spans …", after a figure). Several readings
 * shown together get ONE clause, each date named once: no names when every
 * reading shown (`shown`, default all passed) is labelled alike, otherwise
 * "the comparisons in US and UK span …". When the readings differ, the names
 * stay with the READINGS, never with a date — a reading spans a date by its
 * own days, whether or not its market turned over then: "the comparisons span
 * the market-wide turnover of 8 Oct; those in US and Spain also span that of
 * 10 Oct". Null when none is labelled.
 */
export function turnoverText(spans: readonly TurnoverReading[], shown = spans.length, subject: TurnoverSubject = COMPARISON): string | null {
  type Kind = "span" | "after";
  // The dates by the readings they label (null: every reading shown), per kind: spans first, then "after"; within each, that group first, then by date.
  const groups = new Map<string, { kind: Kind; who: string[] | null; dates: string[] }>();
  for (const kind of ["span", "after"] as const) {
    const byDate = new Map<string, string[]>();
    for (const s of spans) for (const d of kind === "span" ? new Set(s.dates) : s.after ? [s.after] : []) byDate.set(d, [...(byDate.get(d) ?? []), s.who]);
    for (const d of [...byDate.keys()].sort()) {
      const who = byDate.get(d)!.length >= shown ? null : byDate.get(d)!;
      const key = `${kind}\n${who?.join("\n") ?? ""}`;
      groups.set(key, { kind, who, dates: [...(groups.get(key)?.dates ?? []), d] });
    }
  }
  if (!groups.size) return null;
  const [first, ...rest] = [...groups.values()].sort((a, b) => Number(!!a.who) - Number(!!b.who));
  const many = (who: string[] | null) => (who?.length ?? shown) > 1;
  const verb = (g: { kind: Kind; who: string[] | null }) => (g.kind === "span" ? (many(g.who) ? "span" : "spans") : many(g.who) ? "include days within" : "includes days within");
  const rel = (kind: Kind) => (kind === "span" ? "" : `${HORIZON_WORDS} after `);
  const days = (dates: string[]) => andList(dates.map(dayMonthLabel));
  const named = new Set(first.who ?? spans.map((s) => s.who));
  const lead = [subject[many(first.who) ? 1 : 0], first.who && `in ${andList(first.who)}`, verb(first)].filter(Boolean).join(" ");
  const clauses = [`${lead} ${rel(first.kind)}the market-wide ${first.dates.length > 1 ? "turnovers" : "turnover"} of ${days(first.dates)}`];
  for (const g of rest) {
    const who = g.who!;
    // A reading named already spans another date too ("also"); a reading after a turnover spans none, so is never named twice.
    const also = g.kind === "span" && who.every((w) => named.has(w)) ? " also" : "";
    for (const w of who) named.add(w);
    clauses.push(`${many(who) ? "those" : "the one"} in ${andList(who)}${also} ${verb(g)} ${rel(g.kind)}${g.dates.length > 1 ? "those" : "that"} of ${days(g.dates)}`);
  }
  return clauses.join("; ");
}

/** `turnoverText` as a sentence of its own — capitalised, with its full stop; null when none spans one. */
export function turnoverSentence(...args: Parameters<typeof turnoverText>): string | null {
  const t = turnoverText(...args);
  return t && `${t.charAt(0).toUpperCase()}${t.slice(1)}.`;
}

/** The History card's one clause on the rule (history.ts rule 2): churn is the share of a market's previous top 100 gone from the next read — the same read for every market counted. */
export const TURNOVER_RULE = `${SALE_QUORUM} or more of the ${SALE_QUORUM_MARKETS.length} Western markets (${andList(SALE_QUORUM_MARKETS.map((m) => MARKET_NAME[m] ?? m))}) each had more than ${
  TAXONOMY_BREAK_CHURN === 0.25 ? "a quarter" : pct(TAXONOMY_BREAK_CHURN)
} of the listings on the same previous read leave the top 100, as during a store-wide sale.`;

/** A turnover on the card, rounded down so it never reads as under the rule: "47%", or ">25%" when the whole percent would not clear it. */
export function churnText(churn: number): string {
  const whole = Math.floor(churn * 100 + 1e-9); // 0.29 * 100 is 28.999…
  return whole > TAXONOMY_BREAK_CHURN * 100 ? `${whole}%` : `>${pct(TAXONOMY_BREAK_CHURN)}`;
}

export interface TurnoverCard {
  /** The read the turnover landed on, and the read before it. */
  date: string;
  from: string;
  /** "Market-wide turnover · 8 Oct 2026" */
  title: string;
  /** One row per market that turned over: its turnover (0–1) and its attributed K-brand slots on the read before and on the day — floors while a slot was bare. */
  rows: { market: string; churn: number; before: { k: number; floor: boolean } | null; on: { k: number; floor: boolean } | null }[];
  /**
   * The ladder's other Western markets, so a market missing from the rows is
   * never read as one that held still: "Not read on 8 Oct: France." — or, read
   * on both days, "Turned over a quarter or less: Germany." Null when every
   * Western market on the ladder is a row.
   */
  note: string | null;
}

/**
 * One dated card per market-wide turnover on a ladder, newest first: the
 * markets that turned over, by how much, and their K-brand slot counts on the
 * two reads — counts only, never a ratio — and which of the ladder's other
 * Western markets were not read on the pair. None when the payload carries no
 * events (an older cached one included).
 */
export function turnoverCards(h: {
  marketEvents?: readonly MarketEvent[] | null;
  backdrop: Record<string, readonly BackdropDay[]>;
  calendar?: Record<string, Pick<MarketCalendar, "observed">>;
  markets?: readonly string[];
}): TurnoverCard[] {
  const count = (m: string, d: string) => {
    const b = h.backdrop[m]?.find((x) => x.date === d);
    return b ? { k: b.k, floor: b.bare > 0 } : null;
  };
  const name = (m: string) => MARKET_NAME[m] ?? m;
  const west = SALE_QUORUM_MARKETS.filter((m) => (h.markets ?? Object.keys(h.backdrop)).includes(m));
  return [...(h.marketEvents ?? [])]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((e) => {
      const others = west.filter((m) => !e.markets.includes(m));
      const obs = (m: string) => h.calendar?.[m]?.observed ?? [];
      const prev = (m: string) => obs(m)[obs(m).indexOf(e.date) - 1];
      const onDay = others.filter((m) => obs(m).includes(e.date));
      // Each other Western market by its own pair: not read on the day; read, but not on the read before; on the same pair, under the rule.
      const line = (ms: string[], what: string) => (ms.length ? `${what}: ${andList(ms.map(name))}.` : null);
      const note = [
        line(others.filter((m) => !obs(m).includes(e.date)), `Not read on ${dayMonthLabel(e.date)}`),
        line(onDay.filter((m) => !obs(m).includes(e.from)), `Not read on ${dayMonthLabel(e.from)}`),
        line(onDay.filter((m) => obs(m).includes(e.from) && prev(m) !== e.from), "Read on another pair of days"),
        line(onDay.filter((m) => prev(m) === e.from), `Turned over ${TAXONOMY_BREAK_CHURN === 0.25 ? "a quarter" : pct(TAXONOMY_BREAK_CHURN)} or less`),
      ].filter(Boolean);
      return {
        date: e.date,
        from: e.from,
        title: `Market-wide turnover · ${dayMonthLabel(e.date)} ${e.date.slice(0, 4)}`,
        rows: e.markets.map((m) => ({ market: m, churn: e.churn[m], before: count(m, e.from), on: count(m, e.date) })),
        note: h.calendar && note.length ? note.join(" ") : null,
      };
    });
}
