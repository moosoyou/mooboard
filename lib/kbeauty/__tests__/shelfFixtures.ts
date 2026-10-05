import { buildHistory, calendarDates, type OwnerRef, type ShelfHistory } from "../history";
import type { ShelfCapture, ShelfSlot } from "../shelf";

/**
 * Hand-built Amazon ledgers for Release 2's shelf reads (companyShelf,
 * shelfConcentration, largestOwner): real `buildHistory` over 100-slot
 * ladders, with a handful of named listings placed by rank on each day and
 * non-K filler everywhere else — so every count, residency and bound a test
 * names can be checked by hand.
 */

export const OWNERS: Record<string, OwnerRef> = {
  apr: { id: "apr", name: "APR Corp", ticker: "278470.KS", listed: true, expression: "direct" },
  cosrxPrivate: { id: "cosrx-private", name: "COSRX Inc (before the acquisition)", listed: false, expression: "none_private" },
  cosrx: { id: "cosrx", name: "COSRX Inc", ticker: "090430.KS", viaName: "Amorepacific", listed: false, expression: "direct" },
  amore: { id: "amorepacific", name: "Amorepacific", ticker: "090430.KS", listed: true, expression: "direct" },
  holdings: { id: "amorepacific-holdings", name: "Amorepacific Holdings", ticker: "002790.KS", listed: true, expression: "direct" },
  equity: { id: "equity-co", name: "Equity Co", ticker: "278470.KS", listed: false, expression: "diluted" },
  founders: { id: "the-founders", name: "The Founders", listed: false, expression: "none_private" },
  // A legal name that ends in its own full stop, as the universe spells it.
  goodai: { id: "goodai-global", name: "GOODAI GLOBAL INC.", listed: false, expression: "ipo_pending" },
  // The map's own "Parent not established" bucket, as the bridge resolves it (universe.ts `unresolved-indie`).
  unresolved: { id: "unresolved-indie", name: "Parent not established", listed: false, expression: "unresolved" },
};

/** COSRX is credited to Amorepacific from this day. */
export const COSRX_SWITCH = "2026-09-10";

const BRAND_OWNER: Record<string, (date: string) => OwnerRef> = {
  medicube: () => OWNERS.apr,
  "AGE-R": () => OWNERS.apr,
  COSRX: (d) => (d >= COSRX_SWITCH ? OWNERS.cosrx : OWNERS.cosrxPrivate),
  Illiyoon: () => OWNERS.amore,
  Innisfree: () => OWNERS.holdings,
  EquityBrand: () => OWNERS.equity,
  Anua: () => OWNERS.founders,
  Joseon: () => OWNERS.goodai,
  LAKA: () => OWNERS.unresolved,
};

export const attribute = (t: string) => Object.keys(BRAND_OWNER).find((b) => t.startsWith(b)) ?? null;
export const resolve = (brand: string, date: string) => BRAND_OWNER[brand]?.(date) ?? null;

/** A listing on the ladder: an ASIN and its title (the title's first word is its brand). */
export type Place = { asin: string; title: string } | "bare";

/**
 * A full 100-slot ladder for `market` on `date`: `place[rank]` puts a listing
 * (or a bare slot) at a rank; every other rank is non-K filler. `shift`
 * renames the filler, so a shift of N swaps N filler ASINs for new ones — the
 * churn a reshuffle test needs.
 */
export function cap(market: string, date: string, place: Record<number, Place>, shift = 0, node = "beauty"): ShelfCapture {
  const slots: ShelfSlot[] = Array.from({ length: 100 }, (_, i) => {
    const rank = i + 1;
    const p = place[rank];
    if (p === "bare") return { rank, asin: `BARE${String(rank).padStart(3, "0")}` };
    if (p) return { rank, asin: p.asin, title: p.title };
    return { rank, asin: `F${String(i + shift).padStart(4, "0")}`, title: `Filler product ${i + shift}` };
  });
  return { marketplace: market, node, date, expectedSlots: 100, slots };
}

/**
 * A ledger over [from, to] for each market: `day(date)` returns the day's
 * placements, or null for a day not read (no ladder, no run row).
 */
export function ledgerOf(
  from: string,
  to: string,
  markets: Record<string, (date: string, i: number) => { place: Record<number, Place>; shift?: number } | null>,
  node = "beauty",
): ShelfHistory {
  const captures: Record<string, Record<string, ShelfCapture>> = {};
  for (const [m, day] of Object.entries(markets)) {
    captures[m] = {};
    calendarDates(from, to).forEach((d, i) => {
      const x = day(d, i);
      if (x) captures[m][d] = cap(m, d, x.place, x.shift ?? 0, node);
    });
  }
  return buildHistory({ node, captures, runs: [], attribute, resolve });
}

export const L = (asin: string, title: string): Place => ({ asin, title });
