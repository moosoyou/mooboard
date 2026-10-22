import { diffShelf, marketWideTurnover, type ShelfCapture } from "./shelf";

/**
 * The lede — what the shelf data actually says, in one line.
 *
 * A board that renders five views and leaves the reader to synthesise them has
 * pushed the work back onto the reader. This derives the single most notable
 * movement across every marketplace and states it as FACT: which brand moved,
 * how many SKUs, in how many markets, and whose ticker carries it.
 *
 * Deliberately arithmetic only — counts, directions and magnitudes. No
 * interpretation, no forecast, no buy/sell framing. "medicube added 13 SKUs
 * and climbed in 4 markets" is a fact; "medicube is accelerating" is a claim
 * the data does not license.
 *
 * Returns null when there is nothing worth saying (baseline capture, or no
 * movement) — an honest silence rather than a manufactured headline.
 */

export interface BrandMovement {
  brand: string;
  /** Markets where this brand holds at least one ranked SKU today. */
  markets: string[];
  entries: number;
  exits: number;
  climbs: number;
  falls: number;
  /** Today's SKU count minus the prior capture's. */
  netSkus: number;
  /** Largest single-SKU climb, in ranks. */
  bestClimb: number;
  /** Best rank held today. */
  best: number;
  /** Total absolute rank movement — the notability score. */
  momentum: number;
}

export interface ShelfLede {
  top: BrandMovement;
  runnersUp: BrandMovement[];
  /** True when no market had a usable prior, so movement is unknown. */
  baseline: boolean;
  /** Markets whose capture FAILED and were excluded from the read. */
  unread: string[];
  /** Markets with a valid capture but no usable PRIOR — excluded too, because
   *  their held ranks would otherwise book as a fabricated "+N SKUs, N new". */
  noPrior: string[];
}

/**
 * THE HEADER PAIR, and the markets a pooled day-over-day read may pool: the
 * newest capture date across the markets, and the prior date of the market(s)
 * captured on it (the newest such prior). Only a market whose own (prior,
 * latest) pair IS the header pair is pooled; any other — a market whose newest
 * capture is older, or whose prior is (Japan 2 Oct → 4 Oct, 3 Oct failed) —
 * appears only under its own chip, with its own interval. Labelling a two-day
 * move as one day would be a factual error, not a caveat.
 */
export function poolablePair(
  captures: Record<string, ShelfCapture>,
  priors?: Record<string, ShelfCapture>,
): { latest: Record<string, ShelfCapture>; prior: Record<string, ShelfCapture> | undefined; latestDate: string | null; priorDate: string | null; pooled: string[] } {
  const markets = Object.keys(captures);
  const latestDate = markets.map((m) => captures[m].date).sort().at(-1) ?? null;
  if (!latestDate) return { latest: {}, prior: priors ? {} : undefined, latestDate: null, priorDate: null, pooled: [] };
  const atLatest = markets.filter((m) => captures[m].date === latestDate);
  const priorDate = atLatest.map((m) => priors?.[m]?.date).filter((d): d is string => !!d && d < latestDate).sort().at(-1) ?? null;
  const pooled = atLatest.filter((m) => (priorDate == null ? !priors?.[m] : priors?.[m]?.date === priorDate));
  const latest = Object.fromEntries(pooled.map((m) => [m, captures[m]]));
  const prior = priors ? Object.fromEntries(pooled.filter((m) => priors[m]).map((m) => [m, priors[m]])) : undefined;
  return { latest, prior, latestDate, priorDate, pooled };
}

/** A market's own pair, "2 Oct → 4 Oct" style dates (ISO), for its chip and rows. */
export function marketPair(m: string, captures: Record<string, ShelfCapture>, priors?: Record<string, ShelfCapture>): { latest: string | null; prior: string | null } {
  return { latest: captures[m]?.date ?? null, prior: priors?.[m]?.date ?? null };
}

/** Per-brand movement across every marketplace, most notable first. */
export function brandMovements(
  captures: Record<string, ShelfCapture>,
  priors?: Record<string, ShelfCapture>,
): { movements: BrandMovement[]; baseline: boolean; unread: string[]; noPrior: string[] } {
  const acc = new Map<string, BrandMovement>();
  const unread: string[] = [];
  const noPrior: string[] = [];
  let anyPrior = false;
  // A same-day turnover across the Western markets is a market-wide turnover, not a reshuffle: moves are read.
  const saleDay = marketWideTurnover(captures, priors);

  // Markets we have a prior for but did not capture today: not read, so named.
  if (priors) for (const m of Object.keys(priors)) if (!(m in captures)) unread.push(m);

  for (const m of Object.keys(captures)) {
    const { diff } = diffShelf(captures[m], priors?.[m] ?? null, {}, { marketEvent: saleDay.has(m) });
    if (diff.rejected) {
      unread.push(m);
      continue;
    }
    // A market with no usable prior contributes NO movement read. Counting its
    // rows would book every held rank as a brand-new SKU.
    if (diff.baseline) {
      noPrior.push(m);
      continue;
    }
    anyPrior = true;

    const touch = (brand: string): BrandMovement => {
      const e =
        acc.get(brand) ??
        ({
          brand,
          markets: [],
          entries: 0,
          exits: 0,
          climbs: 0,
          falls: 0,
          netSkus: 0,
          bestClimb: 0,
          best: 999,
          momentum: 0,
        } satisfies BrandMovement);
      acc.set(brand, e);
      return e;
    };

    for (const r of diff.rows) {
      if (!r.brand) continue;
      const e = touch(r.brand);
      if (!e.markets.includes(m)) e.markets.push(m);
      e.best = Math.min(e.best, r.rank);
      e.netSkus += 1;
      if (r.move === "new" || r.move === "reentry") e.entries += 1;
      else if (r.move === "up" && r.delta) {
        e.climbs += 1;
        e.bestClimb = Math.max(e.bestClimb, r.delta);
        e.momentum += r.delta;
      } else if (r.move === "down" && r.delta) {
        e.falls += 1;
        e.momentum += Math.abs(r.delta);
      }
    }
    for (const x of diff.exits) {
      if (!x.brand) continue;
      // Count the exit, but do NOT adjust netSkus here — that is computed
      // purely as (today's slots − prior's slots) below, and decrementing in
      // both places double-counts every dropped SKU.
      touch(x.brand).exits += 1;
    }
  }

  // Prior SKU counts, so netSkus is a true day-over-day delta.
  //
  // Three guards, each preventing a fabricated loss:
  //  1. Only markets we actually READ today count. A market present in priors
  //     but absent from today's captures was never processed above, so it is in
  //     neither `unread` nor `noPrior` — subtracting its whole prior ladder
  //     would invent a loss for every brand in it.
  //  2. Markets already excluded (failed capture, no usable prior) stay excluded.
  //  3. A prior SKU whose ASIN is STILL in today's ladder has not left; we may
  //     simply be unable to see its brand because it slid into a blind rank
  //     band (ranks 31-50 / 81-100 arrive without a title). Counting that as a loss
  //     turns an unobservable position into a reported decline.
  if (priors) {
    for (const m of Object.keys(priors)) {
      if (!(m in captures)) continue;                        // (1)
      if (unread.includes(m) || noPrior.includes(m)) continue; // (2)
      // asin -> whether today's slot for it carries a brand at all.
      const todayBrand = new Map(captures[m].slots.map((x) => [x.asin, x.brand]));
      for (const s of priors[m].slots) {
        if (!s.brand) continue;
        // (3) Present today but UNATTRIBUTED: it slid into a blind rank band, so
        // its position is unobservable. It was not added to today's count, so
        // subtracting it here would book an invisible SKU as a loss. A SKU that
        // is present AND attributed today IS counted above, so it must still be
        // subtracted for the delta to balance.
        if (todayBrand.has(s.asin) && !todayBrand.get(s.asin)) continue;
        const e = acc.get(s.brand);
        if (e) e.netSkus -= 1;
      }
    }
  }

  // Exits are notable events, weighted like entries — a day where a brand only
  // LOST slots is a real read, and leaving exits out of the sort meant such a
  // day produced no lede at all.
  const notability = (m: BrandMovement) => m.momentum + m.entries * 12 + m.exits * 12;
  const movements = [...acc.values()].sort(
    (a, b) => notability(b) - notability(a) || b.netSkus - a.netSkus || a.best - b.best,
  );
  return { movements, baseline: !anyPrior, unread, noPrior };
}

export function shelfLede(
  captures: Record<string, ShelfCapture>,
  priors?: Record<string, ShelfCapture>,
): ShelfLede | null {
  const { movements, baseline, unread, noPrior } = brandMovements(captures, priors);
  // No market had a usable prior: there is no movement to report. Honest
  // silence, exactly as the docstring promises.
  if (baseline || !movements.length) return null;
  const top = movements[0];
  // Nothing moved: don't manufacture a headline out of a quiet day.
  if (top.momentum === 0 && top.entries === 0 && top.exits === 0) return null;
  return { top, runnersUp: movements.slice(1, 3), baseline, unread, noPrior };
}

/** Render a movement as its factual sentence. Kept pure so it is testable and
 *  so the wording cannot drift between surfaces. */
export function describeMovement(m: BrandMovement): string {
  const bits: string[] = [];
  if (m.netSkus > 0) bits.push(`+${m.netSkus} listing${m.netSkus === 1 ? "" : "s"}`);
  else if (m.netSkus < 0) bits.push(`−${-m.netSkus} listing${m.netSkus === -1 ? "" : "s"}`);
  if (m.climbs) bits.push(`${m.climbs} climbing`);
  if (m.falls) bits.push(`${m.falls} falling`);
  if (m.entries) bits.push(`${m.entries} new`);
  if (m.exits) bits.push(`${m.exits} dropped`);
  if (m.markets.length === 0) {
    // Exit-only: nothing held today, so there is no market count to state.
    return bits.length ? bits.join(" · ") : "no ranked listings";
  }
  const where = `${m.markets.length} market${m.markets.length === 1 ? "" : "s"}`;
  return bits.length ? `${bits.join(" · ")} across ${where}` : `steady across ${where}`;
}
