import { andList } from "./companiesView";
import { atLeast, floorSentence, RANK_RECALC, SLOT_CHANGE_CAVEAT } from "./amazonTerms";
import { SHELF_HISTORY_WINDOW_DAYS } from "./historyNodes";
import { compareWindows, DURABLE_RESIDENCY, TRANSIENT_RESIDENCY, TURNOVER_HORIZON_DAYS, type BackdropDay, type MarketCalendar, type MarketEvent, type MarketPresence, type OwnerHistory, type TurnoverLabel, type WindowComparison } from "./history";
import { MARKET_LABEL, marketInProse } from "./marketplaces";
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

/** The printed definition of "durable" — must match history.ts exactly. A no-break space after "≥", so the mark never ends a line apart from its figure. */
export const DURABLE_LABEL = `≥\u00a0${pct(DURABLE_RESIDENCY)} residency and on the latest read day`;

export function mainMarket(o: OwnerHistory): MarketPresence {
  return Object.values(o.markets).sort((a, b) => b.slotDays - a.slotDays || a.marketplace.localeCompare(b.marketplace))[0];
}

/** True when "≤" is licensed: the window hero outranked every bare slot on
 *  every observed day (see history.ts rule 4). */
export const heroBoundEstablished = (m: MarketPresence) => m.boundDays === m.observed;

/**
 * The concentration clause — only a BOUNDED share ("≤ x%", the hero outranked
 * every untitled slot on every observed day), or the fact of one titled
 * listing seen ("seen": the count it rests on is a floor, ≥1, so never
 * "single" or "only"); null otherwise (a share among titled listings alone is
 * incomplete).
 */
export function heroLine(m: MarketPresence): string | null {
  if (m.listingCount < 2) return `one titled listing seen in ${where(m)}`;
  if (heroBoundEstablished(m)) return `top listing ≤\u00a0${pct(m.heroShare ?? 0)} of rank-weighted slot-days in ${where(m)}`;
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

/** "8–14 Oct", "29 Sep – 5 Oct": a span of days in the board's date style. */
export function spanText(from: string, to: string): string {
  if (from === to) return dayMonthLabel(to);
  return from.slice(0, 7) === to.slice(0, 7) ? `${Number(from.slice(8, 10))}–${dayMonthLabel(to)}` : `${dayMonthLabel(from)} – ${dayMonthLabel(to)}`;
}

/**
 * The two read-count windows a 7-vs-7 reading compares, by their dates: "8–14
 * Oct vs 15–21 Oct" — the 7 reads before the last 7, and the last 7 — so a
 * reader sees where each falls (a market-wide turnover can sit in either).
 * Null under 14 reads.
 */
export function readWindowsText(dates: readonly string[]): string | null {
  if (dates.length < 14) return null;
  const prior = dates.slice(-14, -7);
  const last = dates.slice(-7);
  return `${spanText(prior[0], prior[6])} vs ${spanText(last[0], last[6])}`;
}

/** The 7-vs-7 clause, where `shownMove` shows one; null otherwise. Medians of the owner's slots a day read — floors (≥) — over the 7 reads before the last 7 against the last 7, dated: the words, the arrow and the dates all run earlier → later. */
export function moveLine(m: MarketPresence): string | null {
  const c = shownMove(m);
  if (!c) return null;
  const best = c.bestPrior != null && c.bestLast != null ? `, median best rank #${c.bestPrior} → #${c.bestLast}` : "";
  const when = readWindowsText(m.series.map((s) => s.date));
  return `${where(m)}: ${atLeast(c.slotsPrior ?? 0)} → ${atLeast(c.slotsLast ?? 0)} slots a day (medians), the 7 reads before vs the last 7${when ? ` (${when})` : ""}${best}`;
}

/**
 * The owner card's floor sentence: its slot and titled-listing counts print
 * with ≥; its days present (the Present stat, the market-days in Shows) and
 * top-10 listing-days print bare, and are floors as well. Its reasons are the
 * card's own, as before.
 */
export const OWNER_CARD_FLOORS = floorSentence(["slot", "listing"], {
  days: ["days present", "top-10 listing-days"],
  reasons: "untitled slots and titles the matcher misses are not counted",
});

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

  // The listings total is a floor (≥), as on the card's stat and the scorecard; its parts (durable, transient) print bare, as On Amazon prints them.
  const titled = `${atLeast(listings)} titled listing${listings === 1 ? "" : "s"}`;
  const shows =
    `${o.brands.join(", ")} held an attributed slot on ${presence} of ${observed} market-days read across ${plural(ms.length, "market")}: ` +
    `${titled}, ${durable} durable (${DURABLE_LABEL}), best rank #${best} (${bestWhere}).`;

  // The agreed framing (amazonTerms): a rank is Amazon's relative ranking, RANK_RECALC (imported, the clause RANK_SHORT and
  // MOVE_CAVEAT are built on), read once a day; a read is a snapshot — neither is sales. "Track record" names Shelf · Track record's
  // figures alone: the card's own (its Present stat, days present, and its "top-10 listing-days", never "top-10 days") are counted
  // over History's window of reads — "up to" its 180 days, since the bank began on 26 Jul and the card prints its own market-days read.
  // The floor sentence names what the card prints with ≥ (slots, titled listings), then its day counts, floors too though bare (amazonTerms.floorSentence).
  const channel =
    `Revenue, units or growth. A rank is Amazon's own relative ranking in one category on one marketplace (Amazon ${nodeLabel}), ${RANK_RECALC}, and read here once a day at ${readTime}: ` +
    `each read is a snapshot; days present and top-10 listing-days are counted over History's window of up to ${SHELF_HISTORY_WINDOW_DAYS} days of reads, and neither is sales. ${OWNER_CARD_FLOORS} ` +
    // Point 2: the Watch line reads a change in slots (the 7 vs 7), so the card says what one can come from.
    SLOT_CHANGE_CAVEAT;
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
  // Every titled listing transient: "1 of ≥1 titled listing" read as "one of at least one", so the whole is named instead —
  // for one, from the floored count ("≥1 titled listing" in Shows): the one seen, never "its only".
  const transientPart =
    transient < listings ? `${transient} of ${titled}` : listings === 1 ? "the one titled listing seen is" : `all ${titled}`;
  if (transient) clauses.push(`${ms.length > 1 ? `Across ${plural(ms.length, "market")}` : `In ${where(ms[0])}`}, ${transientPart} at ≤\u00a0${pct(TRANSIENT_RESIDENCY)} residency.`);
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
  /** Its one turnover falls on its first day: "starts on …, with no day before it" — for a comparison ("earlier"), its earlier window opens on it. */
  starts?: TurnoverLabel["starts"];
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
 * the market-wide turnover of 8 Oct; those in US and Spain also span the
 * 10 Oct turnover". A reading whose one turnover falls on its first day (`starts`)
 * "starts on the market-wide turnover of 8 Oct, with no day before it": it
 * spans the date, but has no "before" half to read. A comparison says which
 * of its windows that is — "starts on the market-wide turnover of 8 Oct: its
 * earlier window opens on it, with no day before it" — so a change "vs 8–14
 * Oct" is read as measured against the turnover's own days, not an ordinary
 * week before them. Null when none is labelled.
 */
export function turnoverText(spans: readonly TurnoverReading[], shown = spans.length, subject: TurnoverSubject = COMPARISON): string | null {
  type Kind = "span" | "start" | "after";
  // A reading whose one turnover is its first day "starts on" it: it has no day before it, so no "before" half to read.
  const starts = (s: TurnoverReading) => !!s.starts && s.dates.length === 1;
  const datesOf = (s: TurnoverReading, kind: Kind) =>
    kind === "span" ? (starts(s) ? [] : new Set(s.dates)) : kind === "start" ? (starts(s) ? s.dates : []) : s.after ? [s.after] : [];
  // The dates by the readings they label (null: every reading shown), per kind: spans first, then starts, then "after"; within each, that group first, then by date.
  const groups = new Map<string, { kind: Kind; who: string[] | null; dates: string[]; earlier: boolean }>();
  for (const kind of ["span", "start", "after"] as const) {
    const byDate = new Map<string, TurnoverReading[]>();
    for (const s of spans) for (const d of datesOf(s, kind)) byDate.set(d, [...(byDate.get(d) ?? []), s]);
    for (const d of [...byDate.keys()].sort()) {
      const on = byDate.get(d)!;
      const who = on.length >= shown ? null : on.map((s) => s.who);
      // Its earlier window opens on the date: said only when every reading it names compares windows.
      const earlier = kind === "start" && on.every((s) => s.starts === "earlier");
      const key = `${kind}\n${who?.join("\n") ?? ""}\n${earlier}`;
      groups.set(key, { kind, who, earlier, dates: [...(groups.get(key)?.dates ?? []), d] });
    }
  }
  if (!groups.size) return null;
  const [first, ...rest] = [...groups.values()].sort((a, b) => Number(!!a.who) - Number(!!b.who));
  const many = (who: string[] | null) => (who?.length ?? shown) > 1;
  const verb = (g: { kind: Kind; who: string[] | null }) =>
    g.kind === "span" ? (many(g.who) ? "span" : "spans") : g.kind === "start" ? (many(g.who) ? "start on" : "starts on") : many(g.who) ? "include days within" : "includes days within";
  const rel = (kind: Kind) => (kind === "after" ? `${HORIZON_WORDS} after ` : "");
  const tail = (g: { kind: Kind; who: string[] | null; earlier: boolean }) =>
    g.kind !== "start" ? "" : g.earlier ? `: ${many(g.who) ? "their earlier windows open" : "its earlier window opens"} on it, with no day before it` : ", with no day before it";
  const days = (dates: string[]) => andList(dates.map(dayMonthLabel));
  const named = new Set(first.who ?? spans.map((s) => s.who));
  // Markets in prose, as the Reference names them: "in the US and Spain", never "in US and Spain".
  const inList = (who: string[]) => `in ${andList(who.map(marketInProse))}`;
  const lead = [subject[many(first.who) ? 1 : 0], first.who && inList(first.who), verb(first)].filter(Boolean).join(" ");
  const clauses = [`${lead} ${rel(first.kind)}the market-wide ${first.dates.length > 1 ? "turnovers" : "turnover"} of ${days(first.dates)}${tail(first)}`];
  for (const g of rest) {
    const who = g.who!;
    // A reading named already spans another date too ("also"); a reading after a turnover spans none, so is never named twice.
    const also = g.kind === "span" && who.every((w) => named.has(w)) ? " also" : "";
    for (const w of who) named.add(w);
    // "the 8 Oct turnover", never "that of 8 Oct": the date names the turnover where it is read, with nothing to look back for.
    clauses.push(`${many(who) ? "those" : "the one"} ${inList(who)}${also} ${verb(g)} ${rel(g.kind)}the ${days(g.dates)} ${g.dates.length > 1 ? "turnovers" : "turnover"}${tail(g)}`);
  }
  return clauses.join("; ");
}

/** `turnoverText` as a sentence of its own — capitalised, with its full stop; null when none spans one. */
export function turnoverSentence(...args: Parameters<typeof turnoverText>): string | null {
  const t = turnoverText(...args);
  return t && `${t.charAt(0).toUpperCase()}${t.slice(1)}.`;
}

/**
 * Two readings' labels, said once where they say the same of the same dates:
 * "The 30-day shares span the market-wide turnover of 8 Oct, and so do the
 * changes vs the 30 days before." Two sentences that differed only in their
 * subject read as one clause printed twice (APR's On Amazon footer). `so` is
 * the second subject with its verb, [singular, plural], number taken from the
 * second reading's own label. A label of several clauses (";") or one that
 * differs in any word but its subject is printed as two sentences, as before.
 */
export function turnoverSentences(
  first: Parameters<typeof turnoverText>,
  second: Parameters<typeof turnoverText>,
  so: TurnoverSubject,
): string | null {
  const a = turnoverSentence(...first);
  const b = turnoverSentence(...second);
  if (a && b) {
    const bare = (args: Parameters<typeof turnoverText>) => turnoverText(args[0], args[1], ["", ""]);
    const same = bare(first);
    if (same && !same.includes(";") && same === bare(second)) {
      const plural = !!second[2] && b.toLowerCase().startsWith(`${second[2][1].toLowerCase()} `);
      return `${a.slice(0, -1)}, and so ${so[plural ? 1 : 0]}.`;
    }
  }
  return [a, b].filter(Boolean).join(" ") || null;
}

/**
 * The market-wide turnovers a whole-window figure spans (framing point 4): the
 * dates of `events` from `from` to `to`, both counted, as "the market-wide
 * turnover of 8 Oct" (several: "the market-wide turnovers of 8 Oct and 10
 * Oct"); null when none falls in it. For a figure counted over every day read
 * — the scorecard's where, durable and concentrated, the Reference's share of
 * banked slot-days — which `spansTurnover` (a reading's windows) does not see.
 */
export function turnoversWithin(events: readonly Pick<MarketEvent, "date">[] | null | undefined, from: string, to: string): string | null {
  const dates = [...new Set((events ?? []).map((e) => e.date))].filter((d) => d >= from && d <= to).sort();
  if (!dates.length) return null;
  return `the market-wide ${dates.length > 1 ? "turnovers" : "turnover"} of ${andList(dates.map(dayMonthLabel))}`;
}

/**
 * The market-wide turnover rule in one clause (history.ts rule 2), worded once
 * for the History card (TURNOVER_RULE) and the Reference
 * (aboutData.MARKET_WIDE_TURNOVER_RULE, "A market-wide turnover is a read on
 * which …"), so the rule is never put two ways. Churn is the share of a
 * market's previous top 100 gone from the next read: "lost more than 25% of
 * a list's top 100", as the card's Turned over column prints it. "Since the
 * same previous read" (shelf.marketWideGroups: the same pair of reads): "between
 * the same two reads" (to 2026-10-22) referred to a pair no words had named.
 */
export const TURNOVER_RULE_CLAUSE = `at least ${SALE_QUORUM} of the ${SALE_QUORUM_MARKETS.length} Western markets (${andList(SALE_QUORUM_MARKETS.map(marketInProse))}) each lost more than ${pct(TAXONOMY_BREAK_CHURN)} of a list's top 100 since the same previous read`;

/**
 * The History card's one clause on the rule (history.ts rule 2): churn is the
 * share of a market's previous top 100 gone from the next read — the same read
 * for every market counted. The reads show the turnover, never its cause, so
 * the card names no sale or event beside it: the 8 Oct 2026 card once said the
 * day "fell in Amazon's October Prime event", but Prime Big Deal Days ran 6–7
 * Oct 2026 (local time), and the read dated 8 Oct (07:00 KST, 22:00 UTC on
 * 7 Oct) was taken while it still ran in the US and the UK, and as it ended in
 * Germany, France and Spain.
 */
export const TURNOVER_RULE = `${TURNOVER_RULE_CLAUSE.charAt(0).toUpperCase()}${TURNOVER_RULE_CLAUSE.slice(1)}. The reads show the turnover, not its cause.`;

/** "one or two", for "in one or two markets alone": the counts under SALE_QUORUM, in words. */
const UP_TO = ["", "one", "one or two", "one to three", "one to four"];
/**
 * Where a list turned over by more than TAXONOMY_BREAK_CHURN without making a market-wide turnover — a reshuffle, or days
 * not read in between, that the board withholds a comparison across (history.ts breaks that separateMarketEvents did not
 * lift): fewer than SALE_QUORUM Western markets on the same pair of reads, or Japan, which the rule never counts. One
 * phrase for the Amazon entry's leaves-out line and the Track record's (aboutData, trackRecordText.NO_LANE), so a lane
 * held for a break and a list labelled for a turnover are never told apart two ways.
 */
export const BREAK_SCOPE = `in ${UP_TO[SALE_QUORUM - 1]} markets alone, or in Japan`;

/**
 * The card's reading of its own table (framing points 2 and 4): the change on
 * the day, in the agreed words (SLOT_CHANGE_CAVEAT), and a window holding the
 * day read in two halves; nothing is excluded.
 */
export const TURNOVER_CARD_NOTE = `On the day, ${SLOT_CHANGE_CAVEAT.charAt(0).toLowerCase()}${SLOT_CHANGE_CAVEAT.slice(1)} Read any figure whose days hold this one in two halves, before it and from it; nothing is excluded.`;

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
   * on both days, "Turned over 25% or less: Germany." Null when every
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
  const name = marketInProse;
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
        line(onDay.filter((m) => prev(m) === e.from), `Turned over ${pct(TAXONOMY_BREAK_CHURN)} or less`),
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
