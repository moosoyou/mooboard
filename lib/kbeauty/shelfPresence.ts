import type { ShelfHistory } from "./history";
import { bankedDays, MIN_HISTORY_DAYS } from "./historyNodes";
import { MARKETS, marketInProse } from "./marketplaces";
import { NODES } from "./nodes";
import { dayMonthLabel } from "./tradePeriods";
import type { Company } from "./types";

/**
 * The shelf facts the Reference states about a company — who held a slot,
 * on which ladder, in which market — READ LIVE from the ladders' own
 * histories (the Shelf tab's queries), never written by hand.
 *
 * WHY. The profiles' channel notes used to carry them as prose: "only COSRX
 * has ever charted, and only in Germany", "not one of its fifteen brands has
 * charted in 57 observed days", "SKIN1004 charts on the Japanese facial-skin-
 * care ladder". Each was true the day it was written and false weeks later —
 * Amorepacific held slots with four brands in six markets, LG H&H's VDL on
 * Japan's Makeup ladder, SKIN1004 nowhere in Japan. A channel note now says
 * only why its materiality was assigned; what the shelf shows is this line.
 *
 * Every ladder the board reads (nodes.NODES) counts, Japan's Makeup ladder
 * included: a slot there is a fact even while the History view holds the
 * ladder back for want of days (`heldLaddersLine` names it). Pure, so each
 * sentence is pinned by its tests.
 */

export interface LadderHistory {
  /** "Beauty", "Facial skin care" — the ladder's short name. */
  label: string;
  history: ShelfHistory;
}

const listJoin = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const ORDER = MARKETS.map((m) => m.marketplace);
const byMarket = (a: string, b: string) => ORDER.indexOf(a) - ORDER.indexOf(b);

/** A market's newest observed day on a ladder (history.calendar); "" when it was never read there. */
const lastRead = (l: LadderHistory, m: string): string => l.history.calendar[m]?.observed.at(-1) ?? "";

/** A market's first observed day on a ladder; "" when it was never read there. */
const firstRead = (l: LadderHistory, m: string): string => l.history.calendar[m]?.observed[0] ?? "";

/** A ladder's markets read on at least one day, in board order. */
const readMarkets = (l: LadderHistory): string[] => l.history.markets.filter((m) => lastRead(l, m) !== "").sort(byMarket);

/** The ladders that were read at all: at least one market observed on at least one day. */
const readLadders = (ladders: readonly LadderHistory[]) => ladders.filter((l) => l.history.window.dates.length > 0 && readMarkets(l).length > 0);

/**
 * "26 Jul", or "26 Jul 2026" when the day falls in another year than `to`
 * (the line's last day read, which is printed without one): a range across
 * New Year says which year its earlier end is in — "from 26 Jul 2026 … Read to
 * 3 Jan" — where a bare "26 Jul" would read as the coming July.
 */
export function shelfDay(day: string, to: string): string {
  return to && day.slice(0, 4) !== to.slice(0, 4) ? `${dayMonthLabel(day)} ${day.slice(0, 4)}` : dayMonthLabel(day);
}

/**
 * The newest OBSERVED day across the ladders, any market: the date the reads
 * run to. Not a ladder's window end, which counts a day every lane failed on
 * (a run row with no ladder) — that day was not read.
 */
export function readTo(ladders: readonly LadderHistory[]): string {
  let to = "";
  for (const l of ladders) for (const m of l.history.markets) if (lastRead(l, m) > to) to = lastRead(l, m);
  return to;
}

/**
 * The oldest OBSERVED day across the ladders, any market: the date the reads
 * run from. Not a ladder's window start, which can be a day every lane failed
 * on, as its end can.
 */
export function readFrom(ladders: readonly LadderHistory[]): string {
  let from = "";
  for (const l of ladders) for (const m of l.history.markets) if (firstRead(l, m) && (!from || firstRead(l, m) < from)) from = firstRead(l, m);
  return from;
}

/**
 * A ladder's markets that joined after it began, each with its first day —
 * the node's DECLARED `since` (nodes.ts), the date the History view starts
 * that market's coverage from — in board order. Japan joined the Beauty
 * ladder on 20 Sep, eight weeks after the others: "Beauty (from 26 Jul): US,
 * UK, DE, ES, JP" read as if Japan had been read since July.
 */
function lateMarkets(l: LadderHistory): [string, string][] {
  const since = NODES.find((n) => n.key === l.history.node)?.since ?? {};
  return Object.entries(since)
    .filter(([m, d]) => d > l.history.window.first && l.history.markets.includes(m))
    .sort(([a], [b]) => byMarket(a, b));
}

/**
 * The days a ladder's clause covers, for the markets it names — `only`, or
 * every market read on it:
 *
 *   "from 26 Jul, Japan from 20 Sep" — the first day a market named was READ,
 *     then each market that joined late with its own (the later of its
 *     declared `since` and its first day read; the first only while a market
 *     named was read from it: "Japan from 20 Sep" alone for Innisfree);
 *   "from 20 Sep, France to 14 Oct, Japan to 7 Oct" — a market whose newest read is
 *     older than `to` (the line's "Read to" day) carries its own last day, as
 *     the Amazon entry's rule says;
 *   "23 Sep to 12 Oct" — and when every market named stopped on the same
 *     earlier day, the clause's range closes there.
 *
 * Markets are named in prose (marketInProse: "Japan", "the UK"), as the
 * Reference names them; a bare "JP from 20 Sep" read as a code used as a noun.
 * The list after a clause's colon keeps its codes: it is a list of labels.
 *
 * Both ends are days read, and a day in an earlier year than `to` carries its
 * year (`shelfDay`). Japan's Facial skin care and Makeup reads stopped
 * days before the others; "Read to 15 Oct: … Facial skin care (from 20 Sep):
 * JP" said they ran on. And the Makeup ladder's first day collected, 20 Sep,
 * failed (Japan's reads were short ladders until 23 Sep): "Makeup (20 Sep to
 * 12 Oct)" counted three days nothing was read.
 */
function spanText(l: LadderHistory, to: string, only?: readonly string[]): string {
  const named = (only ? [...only] : readMarkets(l)).sort(byMarket);
  const late = new Map(lateMarkets(l));
  const end = (m: string): string | null => {
    const d = lastRead(l, m);
    return d && d < to ? d : null;
  };
  const day = (d: string) => shelfDay(d, to);
  const parts: string[] = [];
  const base = named.filter((m) => !late.has(m));
  if (base.length) {
    const ends = base.map(end);
    const first = day(opensOn(l, base));
    if (ends.every((e) => e && e === ends[0])) parts.push(`${first} to ${day(ends[0]!)}`);
    else {
      parts.push(`from ${first}`);
      const stopped = new Map<string, string[]>();
      base.forEach((m, i) => {
        const e = ends[i];
        if (e) stopped.set(e, [...(stopped.get(e) ?? []), m]);
      });
      for (const [e, ms] of stopped) parts.push(`${listJoin(ms.map(marketInProse))} to ${day(e)}`);
    }
  }
  for (const m of named.filter((x) => late.has(x))) {
    const e = end(m);
    const from = day(opensOn(l, [m], late.get(m)));
    parts.push(e ? `${marketInProse(m)} ${from} to ${day(e)}` : `${marketInProse(m)} from ${from}`);
  }
  return parts.join(", ");
}

/**
 * The first day read among `markets` on a ladder — never before `since` (a
 * late market's declared first day) — or, with none read, the ladder's own
 * first day.
 */
function opensOn(l: LadderHistory, markets: readonly string[], since = ""): string {
  const firsts = markets.map((m) => firstRead(l, m)).filter((d) => d !== "").sort();
  const first = firsts[0] ?? l.history.window.first;
  return since > first ? since : first;
}

/**
 * "Beauty from 26 Jul, Japan from 20 Sep; Facial skin care from 20 Sep, Japan
 * to 7 Oct; Makeup 23 Sep to 12 Oct" — the ladders read, each with its days read (a
 * market that stopped early carries its own last day); ladders read over the
 * same days are named together.
 */
export function laddersFrom(ladders: readonly LadderHistory[]): string {
  const read = readLadders(ladders);
  const to = readTo(read);
  const from = new Map<string, { first: string; names: string[] }>();
  for (const l of read) {
    const key = spanText(l, to);
    from.set(key, { first: readFrom([l]), names: [...(from.get(key)?.names ?? []), l.label] });
  }
  return [...from.entries()]
    // By first day, then in the order given (Beauty, Facial skin care, Makeup): the sort is stable.
    .sort(([, a], [, b]) => a.first.localeCompare(b.first))
    .map(([key, { names }]) => `${listJoin(names)} ${key}`)
    .join("; ");
}

/**
 * "Its own brands only: those of Amorepacific Corp are on that company's
 * profile." — for a parent whose consolidated subsidiaries are rows of their
 * own: the ledger credits a slot to the row that owns the brand, so a
 * holdco's line counts its own brands and not its opco's.
 */
function ownBrandsOnly(children: readonly string[]): string {
  if (!children.length) return "";
  return ` Its own brands only: those of ${listJoin([...children])} are on ${children.length === 1 ? "that company's profile" : "their own profiles"}.`;
}

/**
 * One company's own attributed slots — its OWNER id on the ledger, as the
 * History view credits them — across every ladder given:
 *
 *   "Read to 11 Oct: AESTURA, COSRX, Illiyoon and Laneige held an attributed
 *    slot on some day — Beauty (from 26 Jul, Japan from 20 Sep): US, UK, DE,
 *    ES, JP; Facial skin care (from 20 Sep): US, UK, DE, FR, ES, JP."
 *
 * A market that joined a ladder late carries its own first day, and one
 * whose newest read is older than the line's "Read to" day its own last day
 * ("Facial skin care (20 Sep to 7 Oct): JP"). Or, with none, the ladders it
 * was read on and "a floor, not proof of absence" (an untitled slot or an
 * unmatched title may hold its listings). `children` are
 * the company's subsidiaries mapped as rows of their own, whose slots are not
 * in this line (`ownBrandsOnly`). Null with no ladder read.
 */
export function presenceLine(companyId: string, ladders: readonly LadderHistory[], children: readonly string[] = []): string | null {
  const read = readLadders(ladders);
  if (!read.length) return null;
  const last = readTo(read);
  const to = dayMonthLabel(last);
  const brands = new Set<string>();
  const parts: string[] = [];
  for (const l of read) {
    const o = l.history.owners.find((x) => x.id === companyId);
    const markets = o ? Object.values(o.markets).filter((m) => m.presenceDays > 0).map((m) => m.marketplace).sort(byMarket) : [];
    if (!o || !markets.length) continue;
    for (const b of o.brands) brands.add(b);
    // One ladder to a clause, its markets comma-joined: an "and" inside a market list would blur where the next ladder starts.
    parts.push(`${l.label} (${spanText(l, last, markets)}): ${markets.join(", ")}`);
  }
  const own = ownBrandsOnly(children);
  if (!parts.length) return `Read to ${to} (${laddersFrom(read)}): no attributed slot on any list — a floor, not proof of absence.${own}`;
  const names = [...brands].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
  return `Read to ${to}: ${listJoin(names)} held an attributed slot on some day — ${parts.join("; ")}.${own}`;
}

/** Every owner with an attributed slot on any of the ladders given, any market, any day of its window. */
export function ownersWithSlots(ladders: readonly LadderHistory[]): Set<string> {
  return new Set(ladders.flatMap((l) => l.history.owners.filter((o) => Object.values(o.markets).some((m) => m.presenceDays > 0)).map((o) => o.id)));
}

/**
 * The listed brand owners and groups with no attributed slot on ANY ladder
 * given — the Reference's "a floor, not proof of absence" list. Built from
 * every ladder the board reads, never one: from Beauty alone it named Able
 * C&C (MISSHA, on the US Facial skin care ladder every day), LG H&H (VDL)
 * and Manyo Factory (both on Japan's Makeup ladder) under "all markets".
 * Only an owner with a brand in the map can hold a slot: Cosmax BTI, Kolmar
 * Holdings and CJ Corp own none of their own, so naming them said nothing.
 */
export function absentListedOwners(companies: readonly Company[], ladders: readonly LadderHistory[]): Company[] {
  const present = ownersWithSlots(ladders);
  return companies.filter((c) => c.listed && (c.tier === "brand_owner" || c.tier === "conglomerate") && c.brands.length > 0 && !present.has(c.id));
}

/**
 * The ladders the History view does not offer yet — under MIN_HISTORY_DAYS
 * banked days on their best-read market (historyNodes.ts) — each with its
 * markets and its days, so holding one back is stated, not silent:
 *
 *   "Not yet offered in History (under 14 banked days on its best-read
 *    market): Makeup (JP), 7 days."
 *
 * Null when every ladder is offered.
 */
export function heldLaddersLine(ladders: readonly LadderHistory[]): string | null {
  const held = ladders
    .map((l) => ({ l, days: bankedDays(l.history.calendar) }))
    .filter((x) => x.days < MIN_HISTORY_DAYS)
    .map(({ l, days }) => `${l.label} (${Object.keys(l.history.calendar).sort(byMarket).join(", ")}), ${days} day${days === 1 ? "" : "s"}`);
  if (!held.length) return null;
  return `Not yet offered in History (under ${MIN_HISTORY_DAYS} banked days on its best-read market): ${held.join("; ")}.`;
}
