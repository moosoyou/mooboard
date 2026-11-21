import { mixCell, regionsPhrase, shortLineLabel } from "./companiesView";
import { filedMarks } from "./companyEntries";
import type { CompaniesPayload } from "./companyFold";
import { QUARTER_METHOD_FROM } from "./companyRules";
import type { EquityIndexResult } from "./equityIndex";
import { BARE_TOLERANCE, NO_TURNOVER, WINDOW_OK_DAYS, coverageSpan, spansTurnover, type BackdropDay, type MarketCalendar, type MarketEvent, type OwnerHistory, type ShelfHistory, type TurnoverLabel } from "./history";
import { MARKETS } from "./marketplaces";
import { floorChange } from "./amazonTerms";
import { ROOT_NODE_KEY, nodeByKey } from "./nodes";
import { READ_COVERAGE_WARN, isTradable } from "./signal";
import { brandMovements, poolablePair, shelfLede, type BrandMovement, type ShelfLede } from "./shelfLede";
import type { ShelfCapture } from "./shelf";
import { FLAT_YOY, windowSum, type BasisCube, type DestinationInfo } from "./trade";
import { deltaOf, exportsLede, headlineMarks, type HeadlineMarks, type Lede, type Why } from "./tradeView";
import { BLOCK_SLOTS_KEY, breadthAt, contributionMarks, contributions, hasBreadthReading, type BreadthMonth, type ContributionMarks, type Contributions } from "./tradeBreadth";
import { MARK_SPLIT, entriesOn, windowLetters, type EntryMark } from "./tradeNotes";
import { recordMarks, recordsLine, type TradeRecords } from "./tradeRecords";
import { dayMonthLabel, type Period } from "./tradePeriods";
import { WORLD, type RegionKey, type SeriesKey } from "./tradeRegions";

/**
 * The Overview's numbers — one screen across every source the board reads,
 * derived from the payloads the four tabs already fetch. Pure and
 * client-safe: payloads in, small read models out. No clock (callers pass
 * `nowMs`), no I/O, no storage (the panel owns localStorage; this module
 * only decides what a stored record MEANS).
 *
 * WHAT THE OVERVIEW IS NOT. It is not a fifth source and it computes no new
 * kind of number: every figure here is one a tab already shows, or a mean or
 * a difference of ones it shows, under a rule stated beside it. Above all it
 * has NO COMPOSITE SCORE. The sources run on different clocks (monthly
 * customs with a ~15-day lag, daily Amazon captures, KRX closes, half-yearly
 * filings) and measure different things (shipments, rank, price, revenue);
 * a weighted blend of them would be a number nobody could falsify. The
 * exports-and-shelf rows set two facts side by side, each with its own
 * months, and read neither against the other.
 *
 * The sentences that go with these numbers are lib/kbeauty/overviewText.ts —
 * kept apart so the wording is pinned by its own tests and cannot drift from
 * the arithmetic it describes.
 */

// ─── Shelf: K-brand slots per market and their 30-day change ────────────────

/**
 * The one ladder the Overview reads: Amazon Beauty · Top 100, the root node.
 * It is the only node with months of banked history in five markets (the
 * face and makeup ladders began on 2026-09-20), so it is the only one a
 * 30-day comparison can be made on. The ladders route reads the same node,
 * so the Shelf and Brands tiles describe one ladder.
 */
export const SHELF_NODE = ROOT_NODE_KEY;

/** Calendar days in each of the two windows the 30-day change compares. */
export const SHELF_WINDOW_DAYS = 7;
/** How far back the earlier window ends, in calendar days. */
export const SHELF_LOOKBACK_DAYS = 30;

/**
 * Inside ±1 slot a 30-day change is FLAT — grey, on the tile and in the
 * exports-and-shelf rows. One slot of a hundred is one point of share, and the 7-day
 * means it is measured on still move by about that much from day-to-day
 * reshuffling at the edges of the ladder (a listing sliding between rank 100
 * and 101). It is the shelf's counterpart of the exports' ±1% flat band.
 */
export const FLAT_SLOTS = 1;

/** A market whose newest read day is this many days behind the node's newest is stale. */
export const SHELF_STALE_DAYS = 3;

export type ShelfWhy = "not_collected" | "thin" | "break" | "bare";

export interface ShelfWindow {
  from: string;
  to: string;
  /** Days READ inside the window (failed and unread days are not counted). */
  days: number;
  /** Mean attributed K-brand slots per read day — a floor. Null with no day read. */
  k: number | null;
  /** Mean bare (untitled) slots per read day — the floor's slack. */
  bare: number | null;
}

export interface ShelfChange {
  /** Mean slots now minus mean slots then (= points of the top 100). Null when withheld. */
  delta: number | null;
  why: ShelfWhy | null;
  /** The reason in words, for a tooltip. */
  detail: string | null;
  /** Situational — amber. "Not collected that far back" is a standing fact, not a caution. */
  caution: boolean;
  now: ShelfWindow;
  then: ShelfWindow;
}

export interface ShelfMarketRead {
  market: string;
  label: string;
  /** The market's newest READ day. Null when no ladder for it was ever read. */
  latest: { date: string; k: number; kt: number; bare: number } | null;
  /** Days read of the days the market has been collected on this node. */
  coverage: { read: number; span: number; since?: string; low: boolean };
  /** Calendar days the market's newest read day trails the node's newest day. */
  lagDays: number;
  change: ShelfChange;
  /** The market-wide turnovers the change's label names (history.ts `spansTurnover`): the change is labelled, never adjusted. */
  turnovers: TurnoverLabel;
  /** Mapped brands holding at least one slot on the latest read day — a floor too. */
  brands: string[];
}

const DAY_MS = 86_400_000;
export const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

function windowOf(days: BackdropDay[], from: string, to: string): ShelfWindow {
  const inside = days.filter((d) => d.date >= from && d.date <= to);
  return { from, to, days: inside.length, k: mean(inside.map((d) => d.k)), bare: mean(inside.map((d) => d.bare)) };
}

/**
 * The 30-day change in a market's K-brand slots: the mean over the 7
 * calendar days ending on its newest read day, against the mean over the 7
 * days ending 30 days before that. Means of days READ — a failed day is
 * never a zero, and is never interpolated.
 *
 * Withheld, with the reason, when:
 *  · the market was not collected on this node that far back (its declared
 *    `since`, or the bank simply does not reach) — neutral: a standing fact;
 *  · either window has fewer than WINDOW_OK_DAYS of its 7 days read — amber;
 *  · a continuity break (a reshuffle, or turnover hidden by a gap) falls
 *    between the two windows — amber: the ladder itself changed;
 *  · the two windows' bare-slot means differ by BARE_TOLERANCE or more —
 *    amber. The count is a FLOOR while bare slots exist, and recent days are
 *    systematically less hydrated than old ones (titles arrive after the
 *    rank), so a falling count beside a rising bare count is the artefact,
 *    not the market. The same tolerance the Shelf tab's 7-vs-7 uses, so the
 *    two never disagree about what is comparable.
 */
export function shelfChange(days: BackdropDay[], cal: Pick<MarketCalendar, "days" | "breaks">, since?: string): ShelfChange {
  const w = shelfWindows(days, cal, since, SHELF_LOOKBACK_DAYS);
  // The difference of the two levels as printed ("≥23.1 … against ≥23.0"), so the change, its band and its tooltip agree (amazonTerms.floorChange).
  return { delta: w.why ? null : floorChange(w.now.k!, w.then.k!), why: w.why, detail: w.detail, caution: w.caution, now: w.now, then: w.then };
}

export interface ShelfWindowPair {
  now: ShelfWindow;
  then: ShelfWindow;
  /** Why the two windows may not be compared; null when they may. */
  why: ShelfWhy | null;
  detail: string | null;
  caution: boolean;
}

/**
 * The two SHELF_WINDOW_DAYS-day windows a shelf change compares — the one
 * ending on the newest read day, and the one ending `lookback` days earlier —
 * with the comparability gates every shelf change on the board uses, in this
 * order: not collected that far back (neutral), fewer than WINDOW_OK_DAYS read
 * in either (amber), a continuity break between them (amber), bare-slot means
 * BARE_TOLERANCE or more apart (amber). The 30-day change reads them 30 days
 * apart; the Shelf · History concentration block back to back (7).
 */
export function shelfWindows(days: BackdropDay[], cal: Pick<MarketCalendar, "days" | "breaks">, since: string | undefined, lookback: number): ShelfWindowPair {
  const last = days[days.length - 1]?.date;
  const empty: ShelfWindow = { from: "", to: "", days: 0, k: null, bare: null };
  if (!last) return { why: "thin", detail: "no list read", caution: true, now: empty, then: empty };
  const now = windowOf(days, addDays(last, -(SHELF_WINDOW_DAYS - 1)), last);
  const thenTo = addDays(last, -lookback);
  const then = windowOf(days, addDays(thenTo, -(SHELF_WINDOW_DAYS - 1)), thenTo);
  const out = (why: ShelfWhy | null, detail: string | null, caution: boolean): ShelfWindowPair => ({ why, detail, caution, now, then });

  const bankStart = cal.days[0]?.date;
  if ((since && since > then.from) || !bankStart || bankStart > then.from) {
    const from = since && since > (bankStart ?? "") ? since : bankStart;
    return out("not_collected", from ? `collected only since ${dayMonthLabel(from)}` : `not collected ${lookback} days earlier`, false);
  }
  if (now.days < WINDOW_OK_DAYS || then.days < WINDOW_OK_DAYS) {
    return out("thin", `${then.days} and ${now.days} of ${SHELF_WINDOW_DAYS} days read in the two windows (at least ${WINDOW_OK_DAYS} needed)`, true);
  }
  const brk = cal.breaks.find((b) => b.date > then.from && b.date <= now.to);
  if (brk) {
    return out("break", brk.kind === "reshuffle" ? `the list was reshuffled on ${dayMonthLabel(brk.date)}` : `turnover is unobservable across a gap before ${dayMonthLabel(brk.date)}`, true);
  }
  if (Math.abs(now.bare! - then.bare!) >= BARE_TOLERANCE) {
    return out("bare", `untitled slots ${then.bare!.toFixed(1)} → ${now.bare!.toFixed(1)} a day, so the floor moved on its own`, true);
  }
  return out(null, null, false);
}

// ─── Shelf: who holds the most K-brand slots (Release 2) ────────────────────

/** The id the ledger gives listings whose parent is not established — never an owner. */
export const UNRESOLVED_OWNER = "unresolved";

/**
 * Listings whose parent is not established: the ledger's fallback id, or —
 * the case on live data — the map's own "Parent not established" bucket
 * (`unresolved-indie`), which resolves with expression 'unresolved'. K-brand
 * slots, never an owner: not counted among owners, never named top owner.
 */
export function notAnOwner(id: string, expression?: OwnerHistory["expression"]): boolean {
  return id === UNRESOLVED_OWNER || expression === "unresolved";
}

/**
 * The owners tied with the first at the most slot-days. The order on a tie is
 * by name, and the alphabet is not a reading, so a consumer that names "the
 * owner with the most" says it is a tie instead (companyShelf names no brand
 * on a tie for the same reason).
 */
export function tiedAtTop(shares: OwnerShare[]): OwnerShare[] {
  return shares.length > 1 ? shares.slice(1).filter((o) => o.slots === shares[0].slots) : [];
}

/**
 * The top owner of two windows, read across a tie. When one window's top is
 * a tie and the other window's top is among the tied owners, that owner is
 * named in both — the shelf did not change hands, the alphabet would have. So
 * `now.id !== then.id` only when no owner tops both: a real change.
 */
export function topPair(nowAll: OwnerShare[], thenAll: OwnerShare[]): { now: OwnerShare | null; then: OwnerShare | null; tiedWith: OwnerShare[]; thenTiedWith: OwnerShare[] } {
  const top = (xs: OwnerShare[]) => (xs.length ? xs.filter((o) => o.slots === xs[0].slots) : []);
  const nowTop = top(nowAll);
  const thenTop = top(thenAll);
  let now = nowTop[0] ?? null;
  let then = thenTop[0] ?? null;
  if (now && then && now.id !== then.id) {
    const sameNow = nowTop.find((o) => o.id === then!.id);
    const sameThen = thenTop.find((o) => o.id === now!.id);
    if (sameNow) now = sameNow;
    else if (sameThen) then = sameThen;
  }
  return { now, then, tiedWith: nowTop.filter((o) => o.id !== now?.id), thenTiedWith: thenTop.filter((o) => o.id !== then?.id) };
}

const namesOf = (xs: { name: string }[]) => (xs.length <= 1 ? xs.map((x) => x.name).join("") : `${xs.slice(0, -1).map((x) => x.name).join(", ")} and ${xs[xs.length - 1].name}`);

export interface OwnerShare {
  id: string;
  name: string;
  ticker?: string;
  /** Set when `ticker` belongs to a listed ANCESTOR (OwnerHistory.viaName): the chip names it, "via CJ Corp 001040.KS". */
  viaName?: string;
  expression: OwnerHistory["expression"];
  /** Can be bought today (direct or diluted) — the only case the board draws it blue. */
  tradable: boolean;
  /** Σ the owner's slots over the window's read days. */
  slots: number;
  /** Σ attributed K-brand slots over the same days. */
  k: number;
  /** slots ÷ k: the owner's share of attributed K-brand slot-days. */
  share: number | null;
  /** Per read day. */
  meanSlots: number;
  meanK: number;
  days: number;
}

/**
 * Owners by their slot-days over the read days in [from, to], most first
 * (name on a tie). Read from the backdrop's per-day owner counts; listings
 * whose parent is not established are K-brand slots but not an owner.
 */
export function ownerShares(days: BackdropDay[], from: string, to: string, owners: OwnerHistory[]): OwnerShare[] {
  const inside = days.filter((d) => d.date >= from && d.date <= to);
  const k = inside.reduce((a, d) => a + d.k, 0);
  const byId = new Map(owners.map((o) => [o.id, o]));
  const slots = new Map<string, number>();
  for (const d of inside) for (const [id, n] of Object.entries(d.owners)) if (!notAnOwner(id, byId.get(id)?.expression)) slots.set(id, (slots.get(id) ?? 0) + n);
  return [...slots.entries()]
    .map(([id, n]): OwnerShare => {
      const o = byId.get(id);
      return {
        id,
        name: o?.name ?? id,
        ...(o?.ticker ? { ticker: o.ticker } : {}),
        ...(o?.ticker && o.viaName ? { viaName: o.viaName } : {}),
        expression: o?.expression ?? "unresolved",
        tradable: isTradable(o?.expression),
        slots: n,
        k,
        share: k > 0 ? n / k : null,
        meanSlots: inside.length ? n / inside.length : 0,
        meanK: inside.length ? k / inside.length : 0,
        days: inside.length,
      };
    })
    .filter((x) => x.slots > 0)
    .sort((a, b) => b.slots - a.slots || a.name.localeCompare(b.name));
}

export type TopOwnerWhy = ShelfWhy | "owner_changed";

export interface TopOwnerRead {
  market: string;
  label: string;
  /** The owner with the most K-brand slots over the 7 days to the newest read day (on a tie, the one `then` names if it is tied; topPair). */
  now: OwnerShare | null;
  /** Owners with exactly as many slots as `now`: a tie, said as one — never "holds the most". */
  tiedWith: { id: string; name: string }[];
  /** The owner with the most over the 7 days ending 30 days earlier. */
  then: OwnerShare | null;
  /** The market-wide turnovers its label names — the 30-day change's own windows, so its own label. */
  turnovers: TurnoverLabel;
  /** The window `now` is read over: the 7 calendar days to the market's newest read, and the days read in it. */
  window: { from: string; to: string; days: number };
  /** The turnovers the 7-day LEVEL's own window spans or follows (a level is labelled as well as its change). */
  levelTurnovers: TurnoverLabel;
  change: {
    /** The top owner's mean slots a read day, now minus 30 days earlier. Null when withheld or the owner changed. */
    delta: number | null;
    direction: Direction | null;
    why: TopOwnerWhy | null;
    detail: string | null;
    /** The 30-day change's own gates (thin, break, bare) are amber; a change of owner and "not collected" are not. */
    caution: boolean;
    /** Who held the most 30 days earlier, when that was a different owner. */
    previous?: { id: string; name: string };
  };
}

/**
 * The Overview Shelf tile's "Top owner" column: per market on the root node,
 * the owner with the most attributed K-brand slots over exactly the windows
 * and gates of the 30-day change (`shelfChange`) — so the column can never be
 * comparable where the K-slot change beside it is not. When a different owner
 * held the most 30 days earlier, the cell names that owner instead of a delta.
 */
export function largestOwner(h: ShelfHistory): TopOwnerRead[] {
  const node = nodeByKey(h.node || SHELF_NODE);
  const configured = MARKETS.map((m) => m.marketplace).filter((m) => !node || m in node.paths);
  const order = [...configured, ...h.markets.filter((m) => !configured.includes(m))];
  return order.map((m): TopOwnerRead => {
    const days = h.backdrop[m] ?? [];
    const cal = h.calendar[m] ?? { days: [], breaks: [] };
    const w = shelfWindows(days, cal, node?.since?.[m], SHELF_LOOKBACK_DAYS);
    // A window with fewer than WINDOW_OK_DAYS read days names no owner, whatever
    // reason the change is withheld for: "not collected" is checked first, so
    // it can stand over a current window of 3 read days (JP root, collected
    // from late September), and topOwnerAsOf already refuses that window.
    const nowAll = w.now.days >= WINDOW_OK_DAYS ? ownerShares(days, w.now.from, w.now.to, h.owners) : [];
    const thenAll = w.then.days >= WINDOW_OK_DAYS ? ownerShares(days, w.then.from, w.then.to, h.owners) : [];
    const pair = topPair(nowAll, thenAll);
    const { now, then } = pair;
    const tiedWith = pair.tiedWith.map((o) => ({ id: o.id, name: o.name }));
    const label = MARKET_NAME[m] ?? m;
    const turnovers = spansTurnover([w.now, w.then], h.marketEvents, m);
    const window = { from: w.now.from, to: w.now.to, days: w.now.days };
    const levelTurnovers = spansTurnover([w.now], h.marketEvents, m);
    if (!now || w.why) {
      const short = w.why && w.why !== "thin" && w.now.days < WINDOW_OK_DAYS ? `; ${w.now.days} of ${SHELF_WINDOW_DAYS} days read, so no owner is named (at least ${WINDOW_OK_DAYS} needed)` : "";
      return { market: m, label, now, tiedWith, then, turnovers, window, levelTurnovers, change: { delta: null, direction: null, why: w.why ?? "thin", detail: `${w.detail ?? "no owner read"}${short}`, caution: w.why ? w.caution : false } };
    }
    if (!then) return { market: m, label, now, tiedWith, then, turnovers, window, levelTurnovers, change: { delta: null, direction: null, why: "thin", detail: "no owner read 30 days earlier", caution: true } };
    // Read across a tie (topPair): different ids here mean no owner topped both windows.
    if (then.id !== now.id) {
      const earlier = [then, ...pair.thenTiedWith];
      return {
        market: m,
        label,
        now,
        tiedWith,
        then,
        turnovers,
        window,
        levelTurnovers,
        change: {
          delta: null,
          direction: null,
          why: "owner_changed",
          detail: `${namesOf(earlier)} held the most 30 days earlier${earlier.length > 1 ? " (tied)" : ""}`,
          caution: false,
          previous: { id: then.id, name: then.name },
        },
      };
    }
    // The difference of the two printed levels, as every slot change is (amazonTerms.floorChange).
    const delta = floorChange(now.meanSlots, then.meanSlots);
    return { market: m, label, now, tiedWith, then, turnovers, window, levelTurnovers, change: { delta, direction: shelfDirection(delta), why: null, detail: null, caution: false } };
  });
}

/**
 * The top owner over the SHELF_WINDOW_DAYS days to the newest read day on or
 * before `through`, per market — what the Top owner column showed a reader on
 * that day. Null for a market with fewer than WINDOW_OK_DAYS read days in it,
 * and on a tie at the top.
 */
export function topOwnerAsOf(h: ShelfHistory, market: string, through: string): OwnerShare | null {
  const days = (h.backdrop[market] ?? []).filter((d) => d.date <= through);
  const last = days[days.length - 1]?.date;
  if (!last) return null;
  const from = addDays(last, -(SHELF_WINDOW_DAYS - 1));
  if (days.filter((d) => d.date >= from).length < WINDOW_OK_DAYS) return null;
  const all = ownerShares(days, from, last, h.owners);
  // A tie names no top owner: what the column showed was a tie, and a "change" out of one is the alphabet.
  return tiedAtTop(all).length ? null : (all[0] ?? null);
}

/** up / down / flat for a 30-day slot change; null when withheld. */
export function shelfDirection(delta: number | null): Direction | null {
  if (delta == null || !Number.isFinite(delta)) return null;
  if (delta >= FLAT_SLOTS) return "up";
  if (delta <= -FLAT_SLOTS) return "down";
  return "flat";
}

/**
 * Every market configured on the Overview's node, in the collector's order,
 * with its latest read, its coverage, its 30-day change and the brands on its
 * latest ladder. A configured market with no ladder read at all is RETURNED
 * (latest null), not dropped — dropping it would read as "no K-brands there".
 */
export function shelfMarkets(h: ShelfHistory): ShelfMarketRead[] {
  const node = nodeByKey(h.node || SHELF_NODE);
  const configured = MARKETS.map((m) => m.marketplace).filter((m) => !node || m in node.paths);
  const order = [...configured, ...h.markets.filter((m) => !configured.includes(m))];
  const windowLast = h.window.last;
  return order.map((m): ShelfMarketRead => {
    const label = MARKET_NAME[m] ?? m;
    const since = node?.since?.[m];
    const days = h.backdrop[m] ?? [];
    const cal = h.calendar[m];
    const span = coverageSpan(h.window.dates, since).length;
    const read = cal?.observed.length ?? 0;
    const lastDay = days[days.length - 1];
    const brands = new Set<string>();
    for (const o of h.owners) for (const l of o.markets[m]?.listings ?? []) if (l.onLatest) brands.add(l.brand);
    const change = cal ? shelfChange(days, cal, since) : shelfChange([], { days: [], breaks: [] }, since);
    return {
      market: m,
      label,
      latest: lastDay ? { date: lastDay.date, k: lastDay.k, kt: lastDay.kt, bare: lastDay.bare } : null,
      coverage: { read, span, ...(since ? { since } : {}), low: span > 0 && read / span < READ_COVERAGE_WARN },
      lagDays: lastDay && windowLast ? daysBetween(lastDay.date, windowLast) : 0,
      change,
      turnovers: spansTurnover([change.now, change.then], h.marketEvents, m),
      brands: [...brands].sort((a, b) => a.localeCompare(b)),
    };
  });
}

/** Country names for the marketplaces — the Overview names markets, not storefronts. */
export const MARKET_NAME: Record<string, string> = {
  US: "US",
  UK: "UK",
  DE: "Germany",
  FR: "France",
  ES: "Spain",
  JP: "Japan",
};

// ─── Exports: the Exports tile and the exports-and-shelf rows ───────────────
// (The read is still called `demandRead` / `DemandRead` in code; on screen the
// tile is "Exports", because shipments leaving Korea are not demand — see
// EXPORT_GUARDRAILS in trade.ts.)

export interface DemandRead {
  lede: Lede;
  /** Destinations the lede considers (every named region and Rest of world). */
  destinations: number;
  /**
   * Release 2: the Exports tab's breadth and 3-month contributions at the
   * lede's month (tradeBreadth.ts) — the same functions, the same month, so
   * the Overview line and the tab can never disagree. Optional so a record
   * built without them (a test, an older caller) still reads.
   */
  breadth?: BreadthMonth | null;
  contributions?: Contributions | null;
  /**
   * The letters of the entries the tile's figures hold (tradeNotes.EntryMark,
   * from the payload's `entries`), worked out as the Exports tab works them
   * out — absent when there is none, so every sentence reads as before.
   */
  marks?: DemandMarks;
}

export interface DemandMarks {
  /** World's figures: the month, its YoY, the 3-month YoY. */
  world: HeadlineMarks;
  /** The fastest and slowest destination's 3-month YoY. */
  fastest: string[];
  weakest: string[];
  contributions: ContributionMarks | null;
  /**
   * The entries the tile's figures can hold, for its one list and its bars'
   * tooltips — in the DEMAND_MONTHS to its month: the bars it draws, and the
   * year-earlier windows of its YoYs. A benchmark the record line names, or a
   * World base the year to date reads, can be further back: demandEntries
   * adds what those letter.
   */
  entries: EntryMark[];
}

/** The Exports tab's own lede, on the all-cosmetics basis — the Overview adds no export arithmetic of its own. */
export function demandRead(cube: BasisCube, periods: Period[], destinations: DestinationInfo[], entries?: readonly EntryMark[] | null): DemandRead | null {
  const lede = exportsLede(cube, periods, destinations);
  if (!lede) return null;
  const i = lede.world.index;
  const c = contributions(cube, periods, i, 3);
  const out: DemandRead = {
    lede,
    destinations: destinations.filter((d) => d.key !== "WORLD").length,
    breadth: breadthAt(cube, periods, i),
    contributions: c,
  };
  const world = entriesOn(entries, cube.key, "total", "WORLD");
  if (!world.length) return out;
  const yoy3 = (key: SeriesKey | undefined) => (key ? windowLetters(entriesOn(entries, cube.key, "total", key), lede.period, 3, 12) : []);
  return {
    ...out,
    marks: {
      world: headlineMarks(lede.world, world),
      fastest: yoy3(lede.fastest?.key),
      weakest: yoy3(lede.weakest?.key),
      contributions: contributionMarks(c, entries, cube.key, "total"),
      // The tile's bars and stats reach back DEMAND_MONTHS: the bars, and their YoYs' year-earlier windows.
      entries: world.filter((e) => windowLetters([e], lede.period, DEMAND_MONTHS).length > 0),
    },
  };
}

/**
 * The months the Exports tile's bars and stats reach back: its bars, and
 * their YoYs' year-earlier windows. The record line (a 12-month total, a
 * 3-month YoY and benchmarks of any age) is lettered from every entry
 * (demandRecordLine), not from these.
 */
export const DEMAND_MONTHS = 24;

/**
 * The Exports tab's record line on the tile, in the same words and letters:
 * recordMarks on every entry, as the Exports lede — a month it names as a
 * benchmark is at least two years back, past DEMAND_MONTHS. Only when the
 * readings end at the tile's month, so the line and the stats above it are
 * one month's reading.
 */
export function demandRecordLine(records: TradeRecords | null, demand: Pick<DemandRead, "lede">, entries: readonly EntryMark[]): string | null {
  return records && records.end === demand.lede.period ? recordsLine(records, recordMarks(records, entries, "WORLD")) : null;
}

/** The letters a sentence carries in markText's form, each once. */
export function lettersIn(text: string | null | undefined): string[] {
  if (!text) return [];
  return [...new Set(text.split(new RegExp(MARK_SPLIT.source, "g")).flatMap((p, i) => (i % 2 ? p.split(",") : [])))];
}

/**
 * The Exports tile's entries, listed once: those its bars and stats reach
 * (`own`, demandRead's marks.entries), and any of `all` whose letter the
 * record line or the year to date prints (`letters`) — a benchmark month or a
 * World base further back.
 */
export function demandEntries(all: readonly EntryMark[], own: readonly EntryMark[], letters: readonly string[]): EntryMark[] {
  const extra = all.filter((e) => letters.includes(e.letter) && !own.some((o) => o.letter === e.letter));
  return extra.length ? [...own, ...extra].sort((a, b) => a.letter.localeCompare(b.letter)) : [...own];
}

/**
 * The newest `n` months of a series ending at `end`, for the Exports tile's
 * small bar strip. A month that is not shown stays null — drawn as a gap,
 * never as a zero bar.
 */
export function recentMonths(cube: BasisCube, periods: Period[], end: number, n = DEMAND_MONTHS): { period: Period; value: number | null }[] {
  const s = cube.series.WORLD.total;
  const out: { period: Period; value: number | null }[] = [];
  for (let i = Math.max(0, end - n + 1); i <= end; i++) out.push({ period: periods[i], value: s?.value[i] ?? null });
  return out;
}

export interface RegionRead {
  key: SeriesKey;
  /** 3-month YoY: the three months to `period` against the same three a year earlier. */
  pct: number | null;
  why: Why | null;
  /** Worst member coverage inside either window, when a member was unread. */
  missing?: [number, number];
  period: Period;
}

/**
 * A region's 3-month YoY at month `end` — the measure the Exports lede ranks
 * destinations on, under the fold's guards (complete months only, small base,
 * definition breaks). The month is World's newest, so every exports-and-shelf
 * row is read for the same three months.
 */
export function regionRead(cube: BasisCube, periods: Period[], key: SeriesKey, end: number): RegionRead {
  const s = cube.series[key]?.total;
  if (!s) return { key, pct: null, why: "no_prior", period: periods[end] };
  const d = deltaOf(s, periods, end, 3, 12, "usd");
  const missing = windowSum(s, end, 3).missing ?? windowSum(s, end - 12, 3).missing;
  return { key, pct: d.pct, why: d.why, ...(missing ? { missing } : {}), period: periods[end] };
}

// ─── Directions ─────────────────────────────────────────────────────────────

export type Direction = "up" | "down" | "flat";

/** up / down / flat for an export growth rate, on the fold's own ±1% flat band (FLAT_YOY). */
export function exportsDirection(pct: number | null): Direction | null {
  if (pct == null || !Number.isFinite(pct)) return null;
  if (pct > FLAT_YOY) return "up";
  if (pct < -FLAT_YOY) return "down";
  return "flat";
}

// ─── Exports and the Amazon shelf, by market ────────────────────────────────

export interface CrossMarketDef {
  key: string;
  label: string;
  region: RegionKey;
  /** Amazon marketplaces read for this market. */
  amazon: string[];
}

/**
 * The markets the exports-and-shelf rows read, in a fixed display order. China
 * is not among them: it has no Amazon marketplace (Amazon closed it in 2019),
 * and a row exists only to set the two facts side by side — the Reference
 * says so.
 */
export const CROSS_MARKETS: CrossMarketDef[] = [
  { key: "US", label: "United States", region: "US", amazon: ["US"] },
  { key: "JP", label: "Japan", region: "JP", amazon: ["JP"] },
  { key: "EU27", label: "EU-27", region: "EU27", amazon: ["DE", "FR", "ES"] },
  { key: "UK", label: "United Kingdom", region: "UK", amazon: ["UK"] },
];

export interface CrossShelf {
  market: string;
  label: string;
  delta: number;
  direction: Direction;
  /** The market's newest read day — the end of the 7 days the change reads. */
  date: string;
  /** The change's own label (ShelfMarketRead.turnovers). */
  turnovers: TurnoverLabel;
}

/**
 * One market's two facts, each with its own dates and its own colour: the
 * export region's 3-month YoY and each of its Amazon markets' 30-day change.
 * No verdict joins them — the two windows differ in length and timing.
 */
export interface CrossRow {
  def: CrossMarketDef;
  exports: RegionRead & { pct: number; direction: Direction };
  shelf: CrossShelf[];
}

/**
 * The exports-and-shelf rows — only where BOTH facts are complete: the export
 * region's 3-month YoY, and a 30-day change for every Amazon market in the
 * row. A row with either incomplete is left out (a row exists only to set the
 * two side by side); with either payload missing there are no rows.
 */
export function crossCheck(
  trade: { cube: BasisCube; periods: Period[]; end: number } | null,
  shelf: ShelfMarketRead[] | null,
  markets: CrossMarketDef[] = CROSS_MARKETS,
): CrossRow[] {
  if (!trade || !shelf) return [];
  const byMarket = new Map(shelf.map((m) => [m.market, m]));
  const out: CrossRow[] = [];
  for (const def of markets) {
    const ex = regionRead(trade.cube, trade.periods, def.region, trade.end);
    const exDir = exportsDirection(ex.pct);
    if (ex.pct == null || !exDir || !def.amazon.length) continue;
    const cells: CrossShelf[] = [];
    for (const m of def.amazon) {
      const r = byMarket.get(m);
      const delta = r?.change.delta ?? null;
      const direction = shelfDirection(delta);
      if (!r?.latest || delta == null || !direction) break;
      cells.push({ market: m, label: MARKET_NAME[m] ?? m, delta, direction, date: r.latest.date, turnovers: r.turnovers ?? NO_TURNOVER });
    }
    if (cells.length !== def.amazon.length) continue;
    out.push({ def, exports: { ...ex, pct: ex.pct, direction: exDir }, shelf: cells });
  }
  return out;
}

// ─── Brands: the shelf lede, at Overview length ─────────────────────────────

export interface BrandsRead {
  /** The Shelf tab's own lede; null on a quiet day or with no usable prior. */
  lede: ShelfLede | null;
  /** No market had a usable prior capture — there is no pair to read (the tile is left out). */
  baseline: boolean;
  /** Brands with at least one SKU new or returning to a ladder, most entries first. */
  entrants: { brand: string; entries: number; markets: string[] }[];
  /** The largest single-SKU climb, when one cleared the move threshold. */
  climb: { brand: string; ranks: number } | null;
  /** The header pair: the newest capture date and its prior — only markets with exactly this pair are pooled. */
  latestDate: string | null;
  priorDate: string | null;
  /** The markets pooled on the header pair. */
  markets: string[];
}

/**
 * The Brands tile: the latest-pair movement the Shelf tab's lede reads
 * (brandMovements / shelfLede, unchanged), cut three ways — who moved most by
 * the lede's own order, who entered a ladder, and the largest single climb.
 * Entrants keep the lede's ASIN-level guard: an SKU is "new" only when its
 * ASIN was absent from the prior ladder entirely, so a listing that merely
 * gained a title is not an entry.
 *
 * ONE PAIR OF DAYS. Only the markets whose (prior, latest) captures are the
 * header pair are pooled (shelfLede.poolablePair): a market whose prior
 * capture is older — Japan 2 Oct → 4 Oct with 3 Oct failed — is a two-day
 * move, and pooling it under "4 Oct → 5 Oct" would label it a one-day move.
 */
export function brandsRead(allLatest: Record<string, ShelfCapture>, allPrior?: Record<string, ShelfCapture>): BrandsRead {
  const pair = poolablePair(allLatest, allPrior);
  const latest = pair.latest;
  const prior = pair.prior;
  const { movements, baseline } = brandMovements(latest, prior);
  const lede = shelfLede(latest, prior);
  const entrants = movements
    .filter((m) => m.entries > 0)
    .map((m) => ({ brand: m.brand, entries: m.entries, markets: m.markets }))
    .sort((a, b) => b.entries - a.entries || a.brand.localeCompare(b.brand));
  const best = movements.reduce<BrandMovement | null>((b, m) => (m.bestClimb > (b?.bestClimb ?? 0) ? m : b), null);
  return {
    lede,
    baseline,
    entrants,
    climb: best && best.bestClimb > 0 ? { brand: best.brand, ranks: best.bestClimb } : null,
    latestDate: pair.latestDate,
    priorDate: pair.priorDate,
    markets: pair.pooled,
  };
}

/**
 * The label of a day-over-day pair — the Brands tile's, What changed's latest
 * pair and the Shelf lede, all the same pair, and a market's own pair in Today
 * and Movement — by `spansTurnover`, the one test every reading takes, over
 * the pair's days after its prior read and by its newest, in any of the
 * markets it pools. It spans a turnover dated in those days, so its moves
 * include that turnover; spanning none, it is labelled while those days
 * include one within the horizon after the latest turnover — a pair that
 * starts on the turnover read too, as France's 8 Oct → 12 Oct did, or 11 →
 * 12 Oct with the ladders still raised. Labelled only, never adjusted; none
 * without a prior or without events.
 */
export function brandsTurnovers(b: Pick<BrandsRead, "latestDate" | "priorDate" | "markets">, events: readonly MarketEvent[] | null | undefined): TurnoverLabel {
  if (!b.latestDate || !b.priorDate) return NO_TURNOVER;
  const span = { from: addDays(b.priorDate, 1), to: b.latestDate };
  const labels = (b.markets ?? []).map((m) => spansTurnover([span], events, m));
  const dates = [...new Set(labels.flatMap((l) => l.dates))].sort();
  // Every pooled market reads the same days against the same dates, so their "after" is one date; a pair that spans one names that alone.
  const after = dates.length ? null : (labels.map((l) => l.after).filter((d): d is string => !!d).sort().at(-1) ?? null);
  return { dates, after };
}

// ─── Stocks: the equity index's All-members line ────────────────────────────

export const STOCK_PERIODS = ["1m", "3m", "ytd", "1y"] as const;
export type StockPeriod = (typeof STOCK_PERIODS)[number];

export interface StocksRead {
  asOf: string;
  /** Members in the line at the latest close, by exchange. */
  members: { n: number; kospi: number; kosdaq: number };
  /** The K-beauty line first, then each index that was read. */
  rows: { id: "all" | "^KS11" | "^KQ11"; label: string; returns: Record<StockPeriod, number | null> }[];
  periods: { id: StockPeriod; label: string; detail: string; from: string | null }[];
  /** All-members return minus each index's, in pp, per period; null for an index that was not read. */
  vs: { kospi: Record<StockPeriod, number | null> | null; kosdaq: Record<StockPeriod, number | null> | null };
  /** The last year rebased to 100, for the tile's sparkline. */
  spark: { dates: string[]; all: (number | null)[]; kospi: (number | null)[] | null; kosdaq: (number | null)[] | null } | null;
}

const rebase = (xs: (number | null)[]): (number | null)[] => {
  const b = xs.find((x) => x != null && x > 0);
  return b == null ? xs.map(() => null) : xs.map((x) => (x == null ? null : (100 * x) / b));
};

/**
 * The All-members line of the equity index against BOTH exchange indices.
 * Its members sit on both (the declared benchmark is wherever most of them
 * list, which today is KOSDAQ), so showing one index would hide how far the
 * other one moved. Excess is in percentage points, a difference, never a
 * ratio and never a score.
 *
 * FACTS ONLY. An index that was not read has no row and no "against" figure;
 * with a member not read, the equal-weight line's inputs are incomplete, so
 * there is no read at all (null — the tile is left out). Delisted members
 * (survivorship) are stated in the Reference.
 */
export function stocksRead(r: EquityIndexResult): StocksRead | null {
  const all = r.lines.find((l) => l.id === "all");
  if (!all) return null;
  const pick = (ret: Record<string, number | null>) =>
    Object.fromEntries(STOCK_PERIODS.map((p) => [p, ret[p] ?? null])) as Record<StockPeriod, number | null>;
  const ks = r.benchmarks.find((b) => b.symbol === "^KS11");
  const kq = r.benchmarks.find((b) => b.symbol === "^KQ11");
  const allRet = pick(all.returns);
  const diff = (b: typeof ks) =>
    Object.fromEntries(STOCK_PERIODS.map((p) => {
      const a = allRet[p];
      const x = b?.returns[p];
      return [p, a != null && x != null ? (a - x) * 100 : null];
    })) as Record<StockPeriod, number | null>;
  const inNow = r.members.filter((m) => m.inIndexNow);
  // A member not read: the equal-weight line's inputs are incomplete.
  if (r.excluded.some((x) => !x.gone)) return null;
  const ksOk = ks && !ks.error ? ks : null;
  const kqOk = kq && !kq.error ? kq : null;

  const p1y = r.periods.find((p) => p.id === "1y");
  let spark: StocksRead["spark"] = null;
  const from = p1y?.from ? r.dates.indexOf(p1y.from) : -1;
  const to = r.dates.indexOf(r.asOf);
  if (from >= 0 && to > from) {
    const cut = (xs: (number | null)[] | null | undefined) => (xs ? rebase(xs.slice(from, to + 1)) : null);
    spark = { dates: r.dates.slice(from, to + 1), all: cut(all.levels)!, kospi: cut(ksOk?.levels), kosdaq: cut(kqOk?.levels) };
  }
  return {
    asOf: r.asOf,
    members: { n: inNow.length, kospi: inNow.filter((m) => m.symbol.endsWith(".KS")).length, kosdaq: inNow.filter((m) => m.symbol.endsWith(".KQ")).length },
    rows: [
      { id: "all", label: "K-beauty, all members", returns: allRet },
      ...(ksOk ? [{ id: "^KS11" as const, label: "KOSPI", returns: pick(ksOk.returns) }] : []),
      ...(kqOk ? [{ id: "^KQ11" as const, label: "KOSDAQ", returns: pick(kqOk.returns) }] : []),
    ],
    periods: STOCK_PERIODS.map((id) => {
      const p = r.periods.find((x) => x.id === id);
      return { id, label: p?.label ?? id.toUpperCase(), detail: p?.detail ?? "", from: p?.from ?? null };
    }),
    vs: { kospi: ksOk ? diff(ksOk) : null, kosdaq: kqOk ? diff(kqOk) : null },
    spark,
  };
}

/**
 * SVG paths for several rebased lines on ONE linear scale that includes 100,
 * so the start line is always in view and the end gaps read as the
 * differences the table prints. A null breaks the line (never bridged).
 * `w`/`h` are viewBox units.
 */
export function sparkPaths(lines: ((number | null)[] | null)[], w: number, h: number, pad = 2): { paths: (string | null)[]; y100: number } {
  const vals = [100, ...lines.flatMap((l) => l ?? [])].filter((v): v is number => v != null && Number.isFinite(v));
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  if (hi - lo < 1e-9) {
    lo -= 1;
    hi += 1;
  }
  const n = Math.max(1, ...lines.map((l) => l?.length ?? 0));
  const x = (i: number) => pad + (n <= 1 ? 0 : (i / (n - 1)) * (w - 2 * pad));
  const y = (v: number) => pad + (1 - (v - lo) / (hi - lo)) * (h - 2 * pad);
  const paths = lines.map((l) => {
    if (!l) return null;
    let d = "";
    let pen = false;
    l.forEach((v, i) => {
      if (v == null || !Number.isFinite(v)) {
        pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return d || null;
  });
  return { paths, y100: y(100) };
}

/**
 * A line's change from the last close ON OR BEFORE `sinceDate` to the newest
 * close — the "since you last looked" return. Null when no session closed
 * after `sinceDate`, or the line has no level at either end.
 */
export function returnSince(dates: string[], levels: (number | null)[] | null | undefined, sinceDate: string, asOf: string): { from: string; to: string; sessions: number; pct: number } | null {
  if (!levels) return null;
  const end = dates.indexOf(asOf);
  if (end < 0) return null;
  let base = -1;
  for (let i = end; i >= 0; i--) {
    if (dates[i] <= sinceDate) {
      base = i;
      break;
    }
  }
  if (base < 0 || base === end) return null;
  const a = levels[base];
  const b = levels[end];
  if (a == null || b == null || a <= 0) return null;
  return { from: dates[base], to: dates[end], sessions: end - base, pct: b / a - 1 };
}

// ─── Companies: faster / slower than their markets ──────────────────────────

export interface CompanyGroupEntry {
  companyId: string;
  name: string;
  kind: string;
  /** Outgrowth in pp (compared names only). */
  pp: number | null;
  /** "H1 2026 vs H1 2025". */
  period: string;
  /** "2Q26", "H1 2026": the filed period, tagged on the name wherever it is listed, so periods are never pooled silently. */
  filed: string;
  /**
   * Compared lines whose comparator is NOT the World total, by short label and
   * region names. For a brand owner that is every compared line; for an ODM it
   * is the exception to the World rule — Cosmecca's Englewood Lab Korea, an
   * Incheon export plant compared with exports to the United States — which
   * the tile's limit must name rather than call every ODM World-only.
   */
  offWorld: { line: string; regions: string }[];
  /** The lettered customs entries the outgrowth holds (companyEntries.filedMarks); none when it holds none, or is not compared. */
  marks?: string[];
}

export interface CompaniesRead {
  /** Outgrowth that prints above 0.0pp — the Companies tab colours it green. */
  faster: CompanyGroupEntry[];
  /** Outgrowth that prints below 0.0pp — red there. */
  slower: CompanyGroupEntry[];
  /** Outgrowth that prints as 0.0pp. */
  level: CompanyGroupEntry[];
  /** Every other company: no complete comparison (the Reference says which and why). */
  notCompared: CompanyGroupEntry[];
  total: number;
  /** "H1 2026 vs H1 2025" → company names, most common first. */
  periods: { label: string; names: string[] }[];
}

/**
 * The companies fold, grouped for one sentence. Classification is the
 * Companies tab's own (`mixCell`), so the tile can never call a company
 * compared that the tab does not show as compared. Groups keep the DECLARED order of the
 * companies, never sorted by outgrowth: a sort is a league table, and the
 * Companies tab refuses one for the same reason.
 *
 * The split is the sign of the outgrowth AS PRINTED (one decimal), the rule
 * the tab's colours follow (`moveText`): a name the tab shows green is
 * "faster" here, red is "slower", and a printed 0.0pp is neither.
 */
export function companiesRead(p: CompaniesPayload): CompaniesRead {
  const out: CompaniesRead = { faster: [], slower: [], level: [], notCompared: [], total: p.companies.length, periods: [] };
  const periods = new Map<string, string[]>();
  for (const e of p.companies) {
    const f = e.fold;
    const offWorld = f.lines
      .filter((l) => l.compared && !(l.regions.length === 1 && l.regions[0].key === WORLD))
      .map((l) => ({ line: shortLineLabel(l.label), regions: regionsPhrase(l.regions) }));
    const base: CompanyGroupEntry = { companyId: e.companyId, name: f.name, kind: e.record.kind, pp: null, period: `${f.current.label} vs ${f.prior.label}`, filed: f.current.label, offWorld };
    periods.set(base.period, [...(periods.get(base.period) ?? []), f.name]);
    const c = mixCell(e);
    if (c.state === "ok") {
      const pp = c.outgrowthPp!;
      const printed = Number(pp.toFixed(1));
      (printed > 0 ? out.faster : printed < 0 ? out.slower : out.level).push({ ...base, pp, ...(filedMarks(e)?.value.length ? { marks: filedMarks(e)!.value } : {}) });
    } else {
      out.notCompared.push(base);
    }
  }
  out.periods = [...periods].map(([label, names]) => ({ label, names })).sort((a, b) => b.names.length - a.names.length);
  return out;
}

// ─── "What changed since you last looked": the visit record ────────────────

/** The localStorage key — per browser, never sent anywhere. */
export const VISIT_KEY = "mooboard:kbeauty:overview:v1";

/**
 * Two opens of the Overview less than this apart are ONE visit: a reload, or
 * a hop to another tab and back, must not reset "since you last looked" to a
 * few seconds ago and empty the list the reader was in the middle of.
 */
export const SESSION_GAP_MS = 30 * 60_000;

/** With no visit on record in this browser, the list covers this many days. */
export const DEFAULT_WINDOW_DAYS = 7;

/**
 * What the Overview remembers of the board as the reader last saw it — only
 * what a dated feed cannot answer by itself: which export month was newest,
 * which companies were compared and on which filed period, and which version
 * of the quarter-not-yet-filed method was on screen (`companies.method`, the
 * QUARTER_METHOD_FROM date; absent in a record stored before it, which is
 * what fires the one-time method line). (`withheld` fields are read from
 * older records and never written.)
 * (Shelf captures and KRX closes are dated, so their "since" is computed
 * from the dates, and needs nothing stored.)
 */
export interface OverviewSnapshot {
  exports?: { latest: Period; withheld: SeriesKey[] };
  companies?: { compared: string[]; withheld: string[]; periods: Record<string, string>; method?: string };
  /**
   * Release 2: destinations rising at the lede month — n of m read, and how
   * many slots were unread (so a change of denominator can say whether unread
   * blocs moved it). Optional: records stored before it existed still parse
   * (VISIT_KEY stays v1) and simply have no breadth to compare.
   * `k`: the slots the count was over (BLOCK_SLOTS_KEY). A record stored
   * before it (before Australia joined the destinations) has none,
   * so its count, over other slots, is never compared with today's.
   */
  breadth?: { period: Period; n: number; m: number; u?: number; k?: string };
}

/** A stored breadth snapshot, or null for anything that is not one (absent, an older record, corrupt). */
export function snapBreadth(s: OverviewSnapshot | null | undefined): Required<Pick<NonNullable<OverviewSnapshot["breadth"]>, "period" | "n" | "m">> & { u?: number; k?: string } | null {
  const b = s?.breadth;
  if (!b || typeof b.period !== "string" || !Number.isInteger(b.n) || !Number.isInteger(b.m)) return null;
  return { period: b.period, n: b.n, m: b.m, ...(Number.isInteger(b.u) ? { u: b.u } : {}), ...(typeof b.k === "string" ? { k: b.k } : {}) };
}

export type SinceKind = "last_visit" | "default" | "no_storage";

export interface VisitRecord {
  v: 1;
  /** The most recent open of the Overview, ISO. */
  lastSeen: string;
  /** Where the current visit's window starts, ISO. */
  since: string;
  kind: Exclude<SinceKind, "no_storage">;
  /** The snapshot as it stood at the END of the previous visit — what "changed" is measured against. */
  prevSnap: OverviewSnapshot | null;
  /** The snapshot as of the latest open, carried into the next visit. */
  snap: OverviewSnapshot | null;
}

export interface VisitWindow {
  since: string;
  kind: SinceKind;
  prevSnap: OverviewSnapshot | null;
}

/** A stored record, or null for anything that is not one (absent, corrupt, an old shape). */
export function parseVisit(raw: string | null | undefined): VisitRecord | null {
  if (!raw) return null;
  try {
    const r = JSON.parse(raw) as Partial<VisitRecord>;
    if (r?.v !== 1 || typeof r.lastSeen !== "string" || typeof r.since !== "string") return null;
    if (Number.isNaN(Date.parse(r.lastSeen)) || Number.isNaN(Date.parse(r.since))) return null;
    return {
      v: 1,
      lastSeen: r.lastSeen,
      since: r.since,
      kind: r.kind === "last_visit" ? "last_visit" : "default",
      prevSnap: r.prevSnap ?? null,
      snap: r.snap ?? null,
    };
  } catch {
    return null;
  }
}

/**
 * Open a visit: the window this visit reads "since", and the record to store.
 *
 *  · No record (first visit, or storage cleared): the last DEFAULT_WINDOW_DAYS.
 *  · A record seen within SESSION_GAP_MS: the same visit — keep its window.
 *  · An older record: a new visit — the window starts at the previous visit,
 *    and its last snapshot becomes the one changes are measured against.
 *  · A record dated in the future (a clock moved back) is treated as absent:
 *    a window that starts tomorrow would list nothing and say so wrongly.
 */
export function openVisit(prev: VisitRecord | null, nowMs: number): { window: VisitWindow; record: VisitRecord } {
  const now = new Date(nowMs).toISOString();
  const valid = prev && Date.parse(prev.lastSeen) <= nowMs && Date.parse(prev.since) <= nowMs ? prev : null;
  if (!valid) {
    const since = new Date(nowMs - DEFAULT_WINDOW_DAYS * DAY_MS).toISOString();
    return { window: { since, kind: "default", prevSnap: null }, record: { v: 1, lastSeen: now, since, kind: "default", prevSnap: null, snap: null } };
  }
  if (nowMs - Date.parse(valid.lastSeen) < SESSION_GAP_MS) {
    return { window: { since: valid.since, kind: valid.kind, prevSnap: valid.prevSnap }, record: { ...valid, lastSeen: now } };
  }
  return {
    window: { since: valid.lastSeen, kind: "last_visit", prevSnap: valid.snap },
    record: { v: 1, lastSeen: now, since: valid.lastSeen, kind: "last_visit", prevSnap: valid.snap, snap: valid.snap },
  };
}

/** The window when the browser keeps nothing (storage blocked or throwing). */
export function noStorageWindow(nowMs: number): VisitWindow {
  return { since: new Date(nowMs - DEFAULT_WINDOW_DAYS * DAY_MS).toISOString(), kind: "no_storage", prevSnap: null };
}

/** The record with this open's snapshot merged in (parts not loaded keep their previous value). */
export function withSnapshot(rec: VisitRecord, snap: OverviewSnapshot): VisitRecord {
  return { ...rec, snap: { ...(rec.snap ?? {}), ...snap } };
}

/** The snapshot of what is on screen now. */
export function snapshotOf(parts: { demand?: DemandRead | null; companies?: CompaniesPayload | null }): OverviewSnapshot {
  const out: OverviewSnapshot = {};
  if (parts.demand) out.exports = { latest: parts.demand.lede.period, withheld: [] };
  const b = parts.demand?.breadth;
  // Only a complete reading is remembered, so a change is only ever read between two complete readings.
  if (b && hasBreadthReading(b)) out.breadth = { period: b.period, n: b.up, m: b.of, u: 0, k: BLOCK_SLOTS_KEY };
  if (parts.companies) {
    const r = companiesRead(parts.companies);
    out.companies = {
      compared: [...r.faster, ...r.slower, ...r.level].map((c) => c.companyId),
      withheld: [],
      periods: Object.fromEntries(parts.companies.companies.map((c) => [c.companyId, c.fold.current.label])),
      method: QUARTER_METHOD_FROM,
    };
  }
  return out;
}

/** The KST calendar date of an ISO instant — the clock every feed on the board is dated in. */
export function kstIsoDate(iso: string): string {
  return new Date(Date.parse(iso) + 9 * 3_600_000).toISOString().slice(0, 10);
}

/**
 * The shelf collector runs at 07:00 KST (vercel.json "0 22 * * *") and dates
 * each capture by its KST day, so a capture dated D was banked at about D
 * 07:00 KST. The newest capture date banked BEFORE `sinceIso` — every date
 * after it is new to the reader. (Comparing bare dates would miss the
 * morning's capture for a reader who last looked just after midnight.)
 */
export const CAPTURE_HOUR_KST = 7;
export function shelfSeenThrough(sinceIso: string): string {
  return kstIsoDate(new Date(Date.parse(sinceIso) - CAPTURE_HOUR_KST * 3_600_000).toISOString());
}

/** Shelf captures read after `sinceDate`, per market (the most any market has, and the newest date). */
export function capturesSince(h: ShelfHistory, sinceDate: string): { max: number; latest: string | null; perMarket: { market: string; n: number }[] } {
  const perMarket = h.markets.map((m) => ({ market: m, n: (h.calendar[m]?.observed ?? []).filter((d) => d > sinceDate).length }));
  const latest = h.markets.map((m) => h.calendar[m]?.observed.at(-1) ?? "").sort().at(-1) || null;
  return { max: Math.max(0, ...perMarket.map((p) => p.n)), latest, perMarket };
}

export type { Lede, Why };
