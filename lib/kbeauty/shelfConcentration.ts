import { floorChange } from "./amazonTerms";
import { WINDOW_OK_DAYS, coverageSpan, spansTurnover, type ShelfHistory, type TurnoverLabel } from "./history";
import { MIN_HISTORY_DAYS } from "./historyNodes";
import { MARKETS } from "./marketplaces";
import { nodeByKey } from "./nodes";
import {
  MARKET_NAME,
  SHELF_WINDOW_DAYS,
  notAnOwner,
  ownerShares,
  shelfDirection,
  shelfWindows,
  topPair,
  type Direction,
  type OwnerShare,
  type ShelfWhy,
} from "./overview";
import { READ_COVERAGE_WARN, isTradable } from "./signal";
import { nodeShortLabel } from "./companyShelf";

/**
 * "Who holds the K-beauty shelf" — per market on one ladder: how many
 * attributed K-brands, owners and buyable owners chart on a day, who holds the
 * most K-brand slots and how much, and how many of today's listings were
 * first seen 30 or more days earlier. Pure and client-safe; ShelfHistory in, a read model
 * out, no new read.
 *
 * WINDOWS. The SHELF_WINDOW_DAYS calendar days to the market's newest read
 * day, against the same span immediately before it — the Overview's own
 * windows and gates (`shelfWindows`), read back to back instead of 30 days
 * apart: at least WINDOW_OK_DAYS read in each, no continuity break between,
 * bare-slot means within BARE_TOLERANCE, and "not collected" where the bank
 * does not reach. Never pooled across markets or ladders.
 *
 * TOP OWNER. Named only where the window has at least WINDOW_OK_DAYS read,
 * the Overview's own gate (`largestOwner`): the two surfaces print the same
 * dated window, so one cannot name an owner the other withholds. On fewer the
 * cell is blank (`topUnnamed`), never "no K-brand charted"; the Reference
 * lists it among what the board leaves out.
 *
 * FLOORS. A bare (untitled) slot could be any brand, so every count is a
 * floor while one exists, and says so ("≥"). The top owner may be private:
 * it is drawn blue only when it can be bought today (`isTradable`).
 */

/** "First seen ≥30 days ago": a listing first seen at least this many days before the latest read day — its first read, not how many reads it was on the list (a listing first seen 20 Sep and on 17 reads since counts). */
export const INCUMBENCY_DAYS = 30;
/** The ≥30-day count opens once the lane has been collected this many days (30 plus a 7-day window). */
export const INCUMBENCY_MIN_SPAN = 37;

const DAY = 86_400_000;
const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
/**
 * The median day's count, as a whole count: on an even number of read days the
 * LOWER middle value — a count of brands or owners is never "11.5", and where
 * the counts are floors (a bare slot) the lower value keeps "≥" a true floor.
 */
const medianCount = (xs: number[]): number | null => {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return null;
  return s[(s.length - 1) >> 1];
};

export interface DayCounts {
  date: string;
  brands: number;
  owners: number;
  tradable: number;
  bare: number;
}

export interface LaneConcentration {
  node: string;
  nodeLabel: string;
  market: string;
  marketLabel: string;
  /** Held under MIN_HISTORY_DAYS observed days: hidden and named, never drawn. */
  state: "shown" | "held";
  /** Observed (validated) days on this market, all told. */
  observed: number;
  latest: string | null;
  window: { from: string; to: string; days: number };
  /** The 7 days before `window`, which the change and the tick read. */
  priorWindow: { from: string; to: string; days: number };
  /** Medians over the window's read days; always floors (≥) on the board — `floor` says only whether a slot was untitled. */
  counts: { brands: number | null; owners: number | null; tradable: number | null; floor: boolean };
  /** Owners that can be bought today and charted in the window — the blue chips. */
  /** `viaName` where the ticker is a listed ancestor's (CJ Olive Young's is CJ Corp's 001040.KS). */
  tradableOwners: { id: string; name: string; ticker?: string; viaName?: string }[];
  top: OwnerShare | null;
  /** An owner held K-brand slots, but the window had fewer than WINDOW_OK_DAYS read: none is named (`top` null). */
  topUnnamed: boolean;
  /** Owners with exactly as many slot-days as `top`: a tie, said as one. */
  tiedWith: { id: string; name: string }[];
  /** The runner-up's share — tooltip only. */
  second: OwnerShare | null;
  /** The top owner's own share over the prior window — the faint tick. */
  prior: OwnerShare | null;
  change: {
    /** The top owner's mean slots a read day, this window minus the one before. */
    delta: number | null;
    /** Its share of K-brand slot-days, this window minus the one before, in pp. */
    sharePp: number | null;
    direction: Direction | null;
    why: ShelfWhy | null;
    detail: string | null;
    caution: boolean;
    /** Who held the most over the prior window, when that was a different owner. */
    previousTop?: { id: string; name: string };
  };
  /** The market-wide turnovers the change's label names (history.ts `spansTurnover`): the change is labelled, never adjusted. */
  turnovers: TurnoverLabel;
  /** The turnovers the 7-day LEVEL's own window spans or follows: a level is labelled as well as its change. */
  levelTurnovers: TurnoverLabel;
  incumbency: {
    /** `too_new` until the lane has INCUMBENCY_MIN_SPAN days since collection began. */
    state: "ok" | "too_new";
    /** Listings on the latest day first seen INCUMBENCY_DAYS or more before it, however few days they were on the list since. */
    charted: number;
    /** Listings attributed on the latest day. */
    of: number;
    /** Of `charted`, those already on the first collected day — their tenure is "≥". */
    censored: number;
    /** Collection start for this market on this ladder. */
    since: string;
  };
  coverage: { read: number; span: number; since?: string; low: boolean };
}

/** Per read day: distinct attributed K-brands, owners, and owners buyable today. */
export function dayCounts(h: ShelfHistory, market: string): DayCounts[] {
  const obs = h.calendar[market]?.observed ?? [];
  const back = new Map((h.backdrop[market] ?? []).map((d) => [d.date, d]));
  return obs.map((date, i) => {
    const brands = new Set<string>();
    let owners = 0;
    let tradable = 0;
    for (const o of h.owners) {
      const mp = o.markets[market];
      if (!mp) continue;
      let on = false;
      for (const l of mp.listings) {
        if (l.ranks[i] != null) {
          brands.add(l.brand);
          on = true;
        }
      }
      // "Parent not established" charts K-brands but is not an owner (overview.notAnOwner).
      if (!on || notAnOwner(o.id, o.expression)) continue;
      owners += 1;
      if (isTradable(o.expression)) tradable += 1;
    }
    return { date, brands: brands.size, owners, tradable, bare: back.get(date)?.bare ?? 0 };
  });
}

/** One market on one ladder. */
export function laneConcentration(h: ShelfHistory, market: string): LaneConcentration {
  const node = nodeByKey(h.node);
  const since = node?.since?.[market];
  const days = h.backdrop[market] ?? [];
  const cal = h.calendar[market] ?? { marketplace: market, days: [], observed: [], breaks: [] };
  const latest = days[days.length - 1]?.date ?? null;
  const w = shelfWindows(days, cal, since, SHELF_WINDOW_DAYS);
  const counts = dayCounts(h, market).filter((d) => latest && d.date >= w.now.from && d.date <= w.now.to);
  const nowAll = w.now.days ? ownerShares(days, w.now.from, w.now.to, h.owners) : [];
  const thenAll = w.then.days ? ownerShares(days, w.then.from, w.then.to, h.owners) : [];
  // Across a tie, the owner both windows share is named (topPair): the alphabet is not a reading.
  const pair = topPair(nowAll, thenAll);
  // The Overview's gate (largestOwner): no owner is named over fewer than WINDOW_OK_DAYS days read.
  const topUnnamed = !!pair.now && w.now.days < WINDOW_OK_DAYS;
  const top = topUnnamed ? null : pair.now;
  const prior = top ? (thenAll.find((o) => o.id === top.id) ?? null) : null;

  let change: LaneConcentration["change"];
  if (!top || w.why) {
    change = { delta: null, sharePp: null, direction: null, why: w.why ?? "thin", detail: w.detail ?? (topUnnamed ? "no owner named" : "no owner charted"), caution: w.why ? w.caution : false };
  } else {
    // Absent over the prior window is a share of zero, read on the same gates.
    const thenK = days.filter((d) => d.date >= w.then.from && d.date <= w.then.to).reduce((a, d) => a + d.k, 0);
    const pMean = prior?.meanSlots ?? 0;
    const pShare = prior?.share ?? (thenK > 0 ? 0 : null);
    // The difference of the two levels as printed, as every slot change is (amazonTerms.floorChange).
    const delta = floorChange(top.meanSlots, pMean);
    change = {
      delta,
      sharePp: top.share != null && pShare != null ? (top.share - pShare) * 100 : null,
      direction: shelfDirection(delta),
      why: null,
      detail: null,
      caution: false,
      ...(pair.then && pair.then.id !== top.id ? { previousTop: { id: pair.then.id, name: pair.then.name } } : {}),
    };
  }

  // Incumbency: the listings on the latest day, and how long each has charted.
  const start = since && since > (cal.days[0]?.date ?? "") ? since : (cal.days[0]?.date ?? latest ?? "");
  const lastIdx = cal.observed.length - 1;
  const seen = new Map<string, { first: string; censored: boolean }>();
  for (const o of h.owners) {
    for (const l of o.markets[market]?.listings ?? []) {
      if (lastIdx < 0 || l.ranks[lastIdx] == null) continue;
      seen.set(l.asin, { first: l.first, censored: l.censored });
    }
  }
  const onLatest = [...seen.values()];
  const charted = latest ? onLatest.filter((x) => dayDiff(x.first, latest) >= INCUMBENCY_DAYS) : [];
  const span = latest && start ? dayDiff(start, latest) + 1 : 0;

  const covSpan = coverageSpan(h.window.dates, since).length;
  const read = cal.observed.length;
  const tradableOwners = new Map<string, { id: string; name: string; ticker?: string; viaName?: string }>();
  for (const o of nowAll) if (o.tradable) tradableOwners.set(o.id, { id: o.id, name: o.name, ...(o.ticker ? { ticker: o.ticker } : {}), ...(o.viaName ? { viaName: o.viaName } : {}) });

  return {
    node: h.node,
    nodeLabel: nodeShortLabel(h.node),
    market,
    marketLabel: MARKET_NAME[market] ?? market,
    state: read < MIN_HISTORY_DAYS ? "held" : "shown",
    observed: read,
    latest,
    window: { from: w.now.from, to: w.now.to, days: w.now.days },
    priorWindow: { from: w.then.from, to: w.then.to, days: w.then.days },
    counts: {
      brands: medianCount(counts.map((d) => d.brands)),
      owners: medianCount(counts.map((d) => d.owners)),
      tradable: medianCount(counts.map((d) => d.tradable)),
      floor: counts.some((d) => d.bare > 0),
    },
    tradableOwners: [...tradableOwners.values()],
    top,
    topUnnamed,
    tiedWith: top ? pair.tiedWith.map((o) => ({ id: o.id, name: o.name })) : [],
    second: top ? (nowAll.find((o) => o.id !== top.id) ?? null) : null,
    prior,
    change,
    turnovers: spansTurnover([w.now, w.then], h.marketEvents, market),
    levelTurnovers: spansTurnover([w.now], h.marketEvents, market),
    incumbency: {
      state: span >= INCUMBENCY_MIN_SPAN ? "ok" : "too_new",
      charted: charted.length,
      of: onLatest.length,
      censored: charted.filter((x) => x.censored).length,
      since: start,
    },
    coverage: { read, span: covSpan, ...(since ? { since } : {}), low: covSpan > 0 && read / covSpan < READ_COVERAGE_WARN },
  };
}

/** Every configured market on the ladder, in the collector's order (held ones included, flagged). */
export function shelfConcentration(h: ShelfHistory): LaneConcentration[] {
  const node = nodeByKey(h.node);
  const configured = MARKETS.map((m) => m.marketplace).filter((m) => !node || m in node.paths);
  const order = [...configured.filter((m) => h.markets.includes(m)), ...h.markets.filter((m) => !configured.includes(m))];
  return order.map((m) => laneConcentration(h, m));
}

