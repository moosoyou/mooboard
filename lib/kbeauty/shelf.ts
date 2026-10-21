/**
 * Amazon shelf — the Billboard ladder and its day-over-day diff.
 *
 * The unit of observation is a SLOT: (marketplace, node, capture_date, rank)
 * → ASIN. The raw 100-slot ladder is what gets banked; every share/roll-up
 * number is a DERIVED view, so weights and thresholds can be recalibrated
 * later without re-collecting a single day of history.
 *
 * THE CARDINAL GUARD. A failed capture must never be diffed. Amazon returns
 * HTTP 200 with an empty or partial body often enough to matter (~10% of
 * first attempts in testing), and diffing an empty ladder against yesterday's
 * 100 slots would bank 100 phantom EXITs — a fabricated mass-exit that reads
 * exactly like a brand collapsing. Status code is never proof; slot count is.
 */

/** `unknown` = there was no usable prior capture, so movement is genuinely
 *  unobserved. It is NOT "new" (that asserts a debut we did not witness) and
 *  NOT "flat" (that asserts stability we did not witness). */
export type ShelfMove = "new" | "reentry" | "up" | "down" | "flat" | "exit" | "unknown";

export interface ShelfSlot {
  rank: number;
  asin: string;
  title?: string;
  brand?: string;
  rating?: number;
  reviews?: number;
  price?: number;
  /** Product thumbnail from Amazon's regional CDN, when the slot was
   *  server-rendered. Absent for the ~40% of slots served without detail. */
  image?: string;
}

export interface ShelfCapture {
  marketplace: string;
  /** Browse-node key, e.g. "beauty" or "beauty/skincare". */
  node: string;
  /** ISO date of capture. */
  date: string;
  slots: ShelfSlot[];
  /** Slots the collector EXPECTED (depth). A short ladder is a failed capture. */
  expectedSlots: number;
}

export interface ShelfRow extends ShelfSlot {
  move: ShelfMove;
  /** Rank change vs the prior capture; positive = moved UP the chart. */
  delta: number | null;
  prevRank: number | null;
  /** Best rank ever seen for this ASIN on this ladder. */
  peak: number | null;
  /** Consecutive captures present, including this one. */
  daysOn: number | null;
}

/** Per-ASIN history carried between captures (peak / tenure). */
export interface ShelfHistory {
  [asin: string]: { peak: number; daysOn: number; lastSeen: string };
}

/**
 * How much of the ladder we can actually SEE.
 *
 * Amazon server-renders product detail for only the first ~30 slots of each
 * 50-slot page, so ranks 31-50 and 81-100 arrive as rank+ASIN with no title.
 * That makes every brand slot-count a FLOOR, not a count — and the blindness
 * is deterministic by rank band, so it systematically favours brands with
 * top-30 products. The UI must never present a count from a partially-visible
 * ladder as though it were complete.
 */
export interface DetailCoverage {
  /** Slots carrying a product title. */
  titled: number;
  total: number;
  /** Contiguous rank ranges with no detail, e.g. [[31,50],[81,100]]. */
  blindBands: [number, number][];
  /** True when any slot lacks detail — i.e. counts are lower bounds. */
  partial: boolean;
}

/** Collapse the untitled ranks into contiguous bands for display. */
export function detailCoverage(rows: { rank: number; title?: string }[], total: number): DetailCoverage {
  const blind = rows.filter((r) => !r.title).map((r) => r.rank).sort((a, b) => a - b);
  const bands: [number, number][] = [];
  for (const r of blind) {
    const last = bands[bands.length - 1];
    if (last && r === last[1] + 1) last[1] = r;
    else bands.push([r, r]);
  }
  return { titled: rows.length - blind.length, total, blindBands: bands, partial: blind.length > 0 };
}

/** Why a count stays a floor on a list where every slot carries a title (amazonTerms, framing point 5). */
const FLOOR_ALWAYS = "brands outside the board's map or titles the matcher misses are not counted";

/**
 * The Today view's Limit line, generated from the read's own coverage. A K
 * count is ALWAYS a floor (≥): "Counts are floors (≥): 9 of 100 slots on this
 * list carry no title, and brands outside the board's map or titles the
 * matcher misses are not counted." — and on a list with every slot titled,
 * still a floor for the other two reasons. Read from the list, never a fixed
 * rank band.
 */
export function floorLine(c: DetailCoverage): string {
  if (!c.partial) return `Counts are floors (≥): every slot on this list carries a title, but ${FLOOR_ALWAYS}.`;
  const untitled = c.total - c.titled;
  return `Counts are floors (≥): ${untitled} of ${c.total} slot${c.total === 1 ? "" : "s"} on this list carry no title, and ${FLOOR_ALWAYS}.`;
}

/** `floorLine` over several lists (a brand's markets in Today): one list's own line, or one line for them all. */
export function floorLines(cs: readonly DetailCoverage[]): string | null {
  if (!cs.length) return null;
  if (cs.length === 1) return floorLine(cs[0]);
  return cs.some((c) => c.partial)
    ? `Counts are floors (≥): some slots on these lists carry no title, and ${FLOOR_ALWAYS}.`
    : `Counts are floors (≥): every slot on these lists carries a title, but ${FLOOR_ALWAYS}.`;
}

export interface ShelfDiff {
  /** The full ladder, annotated — this is what the Billboard renders. */
  rows: ShelfRow[];
  /** ASINs that dropped out, carrying their last known rank. */
  exits: ShelfRow[];
  /** True when there is no usable prior — movement is genuinely unknown, and
   *  the UI must say "baseline" rather than render every row as unchanged. */
  baseline: boolean;
  /** Set when the capture was rejected; rows/exits are empty and NOTHING may
   *  be banked or rendered as a change. */
  rejected?: ShelfRejection;
  /** Day-over-day ASIN churn (0-1). Above TAXONOMY_BREAK_CHURN the prior is
   *  not used for movement (`baseline` is true), never a wave of real exits. */
  churn: number | null;
  /** How much of the ladder carries product detail. When `partial`, every
   *  brand slot-count derived from these rows is a LOWER BOUND. */
  coverage: DetailCoverage;
}

export interface ShelfRejection {
  reason: "short_ladder" | "empty" | "duplicate_ranks";
  detail: string;
}

/** Turnover from a market's read before above this, in that market alone (or
 *  with one other), makes the day's MOVEMENT unobservable: a reshuffled browse
 *  node breaks the link between yesterday's ranks and today's (normal days
 *  turn over 5–12%). The ladder itself is still a complete fact and is shown;
 *  only the up/down, new and exit reads are left out, and History cuts runs at
 *  the break. The same turnover across the Western markets at once is a
 *  market-wide turnover, not a reshuffle — see SALE_QUORUM_MARKETS. */
export const TAXONOMY_BREAK_CHURN = 0.25;
/**
 * A turnover above TAXONOMY_BREAK_CHURN on at least SALE_QUORUM of these
 * marketplaces between the same two reads is a MARKET-WIDE event (on the read
 * of 8 Oct 2026, 22:00 UTC on 7 Oct, at the end of Amazon's 6–7 Oct Prime Big
 * Deal Days, 28–47% of every Western Beauty top 100 turned over), not a
 * reshuffled node: Amazon reshuffles one market's node, never
 * five at once. On such a day the prior still vouches for each listing — the
 * moves are real, if large — so the Shelf reads movement as recorded and
 * History neither cuts runs nor withholds comparisons (history.ts rule 2).
 * Both read the day through `marketWideGroups`, so they read it alike.
 * Japan is outside the rule and never part of the quorum.
 */
export const SALE_QUORUM_MARKETS = ["US", "UK", "DE", "FR", "ES"] as const;
export const SALE_QUORUM = 3;

/** One market's turnover (0–1) between two of its reads (`from` → `to`,
 *  capture dates): the share of the `from` ladder's listings gone by `to`. */
export interface PairTurnover {
  market: string;
  from: string;
  to: string;
  churn: number;
}

/**
 * The market-wide events among some markets' turnovers — the one reading of
 * "the same day" the Shelf (`marketWideTurnover`) and History
 * (`separateMarketEvents`) share: at least SALE_QUORUM of SALE_QUORUM_MARKETS
 * above TAXONOMY_BREAK_CHURN between the SAME pair of reads. A market read the
 * day before and one that was not (a gap) are on different pairs and never
 * pool; three markets that all missed the same day and all turned over across
 * it are on one. Turnover at or under the threshold, and any market outside
 * SALE_QUORUM_MARKETS (Japan), is ignored. Each group lists its markets in
 * SALE_QUORUM_MARKETS order; groups ascend by `to`.
 */
export function marketWideGroups(turnovers: Iterable<PairTurnover>): PairTurnover[][] {
  const order = new Map<string, number>(SALE_QUORUM_MARKETS.map((m, i) => [m, i]));
  const byPair = new Map<string, Map<string, PairTurnover>>();
  for (const t of turnovers) {
    if (!order.has(t.market) || !(t.churn > TAXONOMY_BREAK_CHURN)) continue;
    const key = `${t.from}>${t.to}`;
    const pair = byPair.get(key) ?? new Map<string, PairTurnover>();
    pair.set(t.market, t);
    byPair.set(key, pair);
  }
  return [...byPair.values()]
    .filter((pair) => pair.size >= SALE_QUORUM)
    .map((pair) => [...pair.values()].sort((a, b) => order.get(a.market)! - order.get(b.market)!))
    .sort((a, b) => a[0].to.localeCompare(b[0].to) || a[0].from.localeCompare(b[0].from));
}

/** Share of yesterday's listings gone today (0–1), or null without a usable pair. */
export function churnOf(today: ShelfCapture, prior: ShelfCapture | null): number | null {
  if (!prior || validateCapture(today) || validateCapture(prior)) return null;
  const todayAsins = new Set(today.slots.map((s) => s.asin));
  const priorAsins = new Set(prior.slots.map((s) => s.asin));
  if (!priorAsins.size) return null;
  let gone = 0;
  for (const a of priorAsins) if (!todayAsins.has(a)) gone++;
  return gone / priorAsins.size;
}

/**
 * The marketplaces whose turnover today is part of a market-wide event
 * (`marketWideGroups` over each market's pair of today and its prior). Empty
 * on an ordinary day, and for a one- or two-market spike (that stays a
 * reshuffle).
 *
 * `events`, when given, are the ladder's recorded market-wide turnovers
 * (History's `marketEvents`, the same rule over every banked pair): a market
 * whose own pair IS one of them, among its markets, is one too. Without them a
 * market that lags on the turnover's pair is alone on it — France read 7 → 8
 * Oct while the others had moved on to 10 → 11 Oct — and its recorded moves
 * would read as a reshuffle.
 */
export function marketWideTurnover(
  captures: Record<string, ShelfCapture>,
  priors?: Record<string, ShelfCapture | null> | null,
  events?: readonly { date: string; from: string; markets: readonly string[] }[] | null,
): Set<string> {
  const turnovers: PairTurnover[] = [];
  for (const m of SALE_QUORUM_MARKETS) {
    const t = captures[m];
    const p = priors?.[m] ?? null;
    if (!t || !p) continue;
    const c = churnOf(t, p);
    if (c != null) turnovers.push({ market: m, from: p.date, to: t.date, churn: c });
  }
  const out = new Set(marketWideGroups(turnovers).flatMap((g) => g.map((t) => t.market)));
  for (const e of events ?? []) for (const m of e.markets) if (captures[m]?.date === e.date && priors?.[m]?.date === e.from) out.add(m);
  return out;
}

/** A capture must carry at least this share of its expected depth to be usable. */
export const MIN_LADDER_COMPLETENESS = 0.95;
/** Rank moves smaller than this are chart noise, not events. */
export const MOVE_THRESHOLD = 3;

/** Validate a capture BEFORE it is allowed anywhere near a diff. */
export function validateCapture(c: ShelfCapture): ShelfRejection | null {
  if (!c.slots.length) return { reason: "empty", detail: "capture returned no slots" };
  if (c.slots.length < c.expectedSlots * MIN_LADDER_COMPLETENESS)
    return {
      reason: "short_ladder",
      detail: `${c.slots.length}/${c.expectedSlots} slots parsed — below ${Math.round(MIN_LADDER_COMPLETENESS * 100)}% completeness`,
    };
  const ranks = new Set(c.slots.map((s) => s.rank));
  if (ranks.size !== c.slots.length)
    return { reason: "duplicate_ranks", detail: "ladder contains duplicate ranks" };
  return null;
}

/**
 * Classify a SKU's movement.
 *
 * PRECEDENCE MATTERS: presence in the PRIOR capture is checked first. An
 * earlier version tested `seenBefore` (the peak/tenure history) first, which
 * made every row read "new" whenever history was empty — even when the SKU
 * plainly held a rank yesterday. History only distinguishes a re-entry from a
 * true debut; it must never override an observed prior rank.
 */
function moveOf(delta: number | null, seenBefore: boolean, wasPresent: boolean): ShelfMove {
  if (wasPresent) {
    if (delta == null || Math.abs(delta) < MOVE_THRESHOLD) return "flat";
    return delta > 0 ? "up" : "down";
  }
  return seenBefore ? "reentry" : "new";
}

/**
 * Diff today's ladder against yesterday's. `history` carries peak/tenure and is
 * returned updated. A rejected capture yields no rows and no exits — the caller
 * renders "couldn't check", never a flat chart and never a wave of exits.
 */
export function diffShelf(
  today: ShelfCapture,
  prior: ShelfCapture | null,
  history: ShelfHistory = {},
  opts: { marketEvent?: boolean } = {},
): { diff: ShelfDiff; history: ShelfHistory } {
  const rejected = validateCapture(today);
  if (rejected) {
    return {
      diff: {
        rows: [], exits: [], baseline: false, rejected, churn: null,
        coverage: detailCoverage(today.slots, today.expectedSlots),
      },
      history,
    };
  }

  const validPrior = prior && !validateCapture(prior) ? prior : null;

  // Churn first. Above TAXONOMY_BREAK_CHURN the prior cannot vouch for today's
  // movement (a reshuffled node), so it is not used — unless the caller found
  // the turnover market-wide (opts.marketEvent, from marketWideTurnover). When
  // it is not used, today's complete ladder is still shown — a true fact — with every row's
  // movement "unknown" and no exits, exactly as with no prior. It used to be
  // rejected outright, which on 8 Oct 2026 (the market-wide turnover) hid all five
  // Western ladders and left Japan's as the only shelf on the board.
  let churn: number | null = null;
  if (validPrior) {
    const todayAsins = new Set(today.slots.map((s) => s.asin));
    const priorAsins = new Set(validPrior.slots.map((s) => s.asin));
    const gone = [...priorAsins].filter((a) => !todayAsins.has(a)).length;
    churn = priorAsins.size ? gone / priorAsins.size : null;
  }
  // A market-wide event (marketWideTurnover) keeps the prior: the moves are real.
  const priorUsable = validPrior && (opts.marketEvent || !(churn != null && churn > TAXONOMY_BREAK_CHURN)) ? validPrior : null;
  const priorRank = new Map<string, number>();
  for (const s of priorUsable?.slots ?? []) priorRank.set(s.asin, s.rank);

  const nextHistory: ShelfHistory = { ...history };
  const rows: ShelfRow[] = today.slots
    .slice()
    .sort((a, b) => a.rank - b.rank)
    .map((s) => {
      const prev = priorRank.get(s.asin) ?? null;
      const h = history[s.asin];
      // NO USABLE PRIOR: movement is unobserved, not a debut. Classifying
      // these as new/reentry mints ~100 phantom ENTRY events — the exact
      // mirror of the phantom-exit bug the validation guard prevents — and
      // resetting daysOn to 1 would bank a false tenure fact.
      // Positive delta = moved UP (rank number got smaller).
      const delta = prev == null ? null : prev - s.rank;
      const move: ShelfMove = priorUsable ? moveOf(delta, !!h, prev != null) : "unknown";
      const peak = h ? Math.min(h.peak, s.rank) : s.rank;
      const daysOn = priorUsable ? (h && prev != null ? h.daysOn + 1 : 1) : null;
      // Freeze banked tenure rather than overwriting it with a fabricated 1.
      nextHistory[s.asin] = { peak, daysOn: daysOn ?? h?.daysOn ?? 1, lastSeen: today.date };
      return { ...s, move, delta, prevRank: prev, peak, daysOn };
    });

  const present = new Set(today.slots.map((s) => s.asin));
  const exits: ShelfRow[] = (priorUsable?.slots ?? [])
    .filter((s) => !present.has(s.asin))
    .map((s) => ({
      ...s,
      move: "exit" as const,
      delta: null,
      prevRank: s.rank,
      peak: history[s.asin]?.peak ?? s.rank,
      daysOn: history[s.asin]?.daysOn ?? null,
    }))
    .sort((a, b) => (a.prevRank ?? 0) - (b.prevRank ?? 0));

  return {
    diff: {
      rows, exits, baseline: !priorUsable, churn,
      coverage: detailCoverage(today.slots, today.expectedSlots),
    },
    history: nextHistory,
  };
}

/** Brand roll-up for a ladder — slot count and rank-weighted share.
 *  Weight decays with rank so #1 is worth more than #100; share is a DERIVED
 *  view of the banked ladder, never a stored fact. */
export function brandRollup(rows: ShelfRow[], depth: number): {
  brand: string;
  slots: number;
  weightedShare: number;
  best: number;
  entries: number;
  exits: number;
}[] {
  const weight = (rank: number) => Math.max(0, depth - rank + 1);
  const total = Array.from({ length: depth }, (_, i) => weight(i + 1)).reduce((a, b) => a + b, 0);
  const acc = new Map<string, { slots: number; w: number; best: number; entries: number }>();
  for (const r of rows) {
    if (!r.brand) continue;
    const cur = acc.get(r.brand) ?? { slots: 0, w: 0, best: r.rank, entries: 0 };
    cur.slots += 1;
    cur.w += weight(r.rank);
    cur.best = Math.min(cur.best, r.rank);
    if (r.move === "new" || r.move === "reentry") cur.entries += 1;
    acc.set(r.brand, cur);
  }
  return [...acc.entries()]
    .map(([brand, v]) => ({
      brand,
      slots: v.slots,
      weightedShare: total ? (v.w / total) * 100 : 0,
      best: v.best,
      entries: v.entries,
      exits: 0,
    }))
    .sort((a, b) => b.weightedShare - a.weightedShare);
}
