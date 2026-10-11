import type { ShelfHistory } from "./history";
import { bankedDays, MIN_HISTORY_DAYS } from "./historyNodes";
import { MARKETS } from "./marketplaces";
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

/** The ladders that were read at all. */
const readLadders = (ladders: readonly LadderHistory[]) => ladders.filter((l) => l.history.window.dates.length > 0);

/** The newest day across the ladders: the date the reads run to. */
function lastDay(ladders: readonly LadderHistory[]): string {
  return ladders.reduce((d, l) => (l.history.window.last > d ? l.history.window.last : d), "");
}

/** "Beauty from 26 Jul; Facial skin care and Makeup from 20 Sep" — ladders that share a first day named together. */
export function laddersFrom(ladders: readonly LadderHistory[]): string {
  const from = new Map<string, string[]>();
  for (const l of readLadders(ladders)) from.set(l.history.window.first, [...(from.get(l.history.window.first) ?? []), l.label]);
  return [...from.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([d, names]) => `${listJoin(names)} from ${dayMonthLabel(d)}`)
    .join("; ");
}

/**
 * One company's own attributed slots — its OWNER id on the ledger, as the
 * History view credits them — across every ladder given:
 *
 *   "Read to 11 Oct: AESTURA, COSRX, Illiyoon and Laneige held an attributed
 *    slot on some day — Beauty (from 26 Jul): US, UK, DE, ES, JP; Facial skin
 *    care (from 20 Sep): US, UK, DE, FR, ES, JP."
 *
 * or, with none, the ladders it was read on and "a floor, not proof of
 * absence" (an untitled slot or an unmatched title may hold its listings).
 * Null with no ladder read.
 */
export function presenceLine(companyId: string, ladders: readonly LadderHistory[]): string | null {
  const read = readLadders(ladders);
  if (!read.length) return null;
  const to = dayMonthLabel(lastDay(read));
  const brands = new Set<string>();
  const parts: string[] = [];
  for (const l of read) {
    const o = l.history.owners.find((x) => x.id === companyId);
    const markets = o ? Object.values(o.markets).filter((m) => m.presenceDays > 0).map((m) => m.marketplace).sort(byMarket) : [];
    if (!o || !markets.length) continue;
    for (const b of o.brands) brands.add(b);
    // One ladder to a clause, its markets comma-joined: an "and" inside a market list would blur where the next ladder starts.
    parts.push(`${l.label} (from ${dayMonthLabel(l.history.window.first)}): ${markets.join(", ")}`);
  }
  if (!parts.length) return `Read to ${to} (${laddersFrom(read)}): no attributed slot on any ladder — a floor, not proof of absence.`;
  const names = [...brands].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
  return `Read to ${to}: ${listJoin(names)} held an attributed slot on some day — ${parts.join("; ")}.`;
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
 */
export function absentListedOwners(companies: readonly Company[], ladders: readonly LadderHistory[]): Company[] {
  const present = ownersWithSlots(ladders);
  return companies.filter((c) => c.listed && (c.tier === "brand_owner" || c.tier === "conglomerate") && !present.has(c.id));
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
