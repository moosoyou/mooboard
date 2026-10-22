import { aliasesFrom, brandAttributor } from "./attribution";
import { buildIndex, exposureOf, resolveBrand } from "./bridge";
import type { OwnerRef } from "./history";
import { KBEAUTY_COMPANIES } from "./universe";

/**
 * The History route's attribution and ownership, shared: one place where a
 * banked title becomes a K-brand and a brand becomes the owner true on a day
 * in a market. Shelf · History (the full ledger and `view=events`) and
 * Shelf · Track record (`view=track`) read through it, and the badge pilot's
 * selection does too, so no reading attributes a listing differently.
 *
 * Server-safe and pure apart from the universe map it closes over; each call
 * builds fresh resolvers, so a request's title memo (`brandAttributor`) lives
 * only as long as the request.
 */
export interface ShelfResolvers {
  /** A brand for a title read on a marketplace, or null when unattributed. */
  attribute: (title: string, market: string) => string | null;
  /** The owner of a brand as of a date on a marketplace, or null when the map cannot say. */
  resolve: (brand: string, date: string, market: string) => OwnerRef | null;
}

export function makeShelfResolvers(): ShelfResolvers {
  const aliases = aliasesFrom(KBEAUTY_COMPANIES);
  const idx = buildIndex(KBEAUTY_COMPANIES);
  // Memoized per title for this request: the fold asks about the same
  // listings on every banked day, and re-matching each sighting was nearly
  // all of an uncached read — ~25 s in production. Locally, on the 64-day
  // root window, the fold went from 5.4 s to 0.09 s and the whole request from
  // 5.7 s to 0.6 s, with the response byte-identical for every node. See
  // `brandAttributor`.
  const attribute = brandAttributor(aliases);
  const resolve = (brand: string, date: string, market: string): OwnerRef | null => {
    const r = resolveBrand(idx, brand, date, market);
    if (!r) return null;
    return {
      id: r.company.id,
      name: r.company.nameEn,
      // The ticker that actually carries the brand — the owner's own when it
      // is listed, otherwise the listed ancestor's. Without the fallback an
      // owner inside a listed group reported `direct` with no ticker at all.
      ticker: exposureOf(r, market).ticker,
      viaName: r.via?.nameEn,
      // Whose filing makes this owner read IPO PENDING, when it is not its
      // own. Without it the history tab stated a pending listing for a company
      // whose declared state is "listing reported", with nothing to say the
      // filing belongs to its parent.
      pendingViaName: r.pendingVia?.nameEn,
      listed: r.company.listed,
      expression: r.expression,
      ipoStatus: r.company.ipoStatus,
    };
  };
  return { attribute, resolve };
}
