/**
 * A FAILED LOAD IS NOT INCOMPLETE DATA.
 *
 * The fact-only rule leaves out a figure whose inputs are incomplete, with no
 * placeholder. A feed that did not load at all is a different fact: leaving
 * its section out silently would make the board look complete while a source
 * is missing. So each section whose feed failed prints ONE neutral line — the
 * same words on its tab and in its Overview slot — never amber, never error
 * text (setup hints are development-only, on the tabs).
 *
 * The predicates below say when a feed counts as loaded: exactly when its tab
 * would draw something other than its "could not be loaded" line.
 */

export const EXPORTS_UNAVAILABLE = "The export series could not be loaded.";
export const HISTORY_UNAVAILABLE = "The shelf history could not be loaded.";
export const LADDERS_UNAVAILABLE = "The Amazon ladders could not be loaded.";
export const CLOSES_UNAVAILABLE = "The daily closes could not be loaded.";
export const COMPANIES_UNAVAILABLE = "The Companies view is not available right now.";
export const FX_UNAVAILABLE = "USD/KRW could not be loaded.";

/** The query fields a slot needs (TanStack Query's own names). */
export interface QueryLike<T> {
  isPending: boolean;
  isError: boolean;
  data?: T;
}

/**
 * One Overview tile slot:
 *  · pending — loading;
 *  · failed  — the feed did not load: the slot prints `line`;
 *  · shown   — the tile has a complete figure to show;
 *  · omitted — the feed loaded but nothing in it is complete: no tile at all.
 */
export type TileSlot = { state: "pending" } | { state: "failed"; line: string } | { state: "shown" } | { state: "omitted" };

/**
 * `loaded` decides failed vs loaded once the query settled: null when the feed
 * loaded, or the line to print when it did not. `shown` is whether the tile
 * has a complete figure — read only when the feed loaded.
 */
export function tileSlot<T>(q: QueryLike<T>, loaded: (d: T | undefined) => string | null, shown: boolean, onError: string): TileSlot {
  if (q.isPending) return { state: "pending" };
  if (q.isError) return { state: "failed", line: onError };
  const line = loaded(q.data);
  if (line) return { state: "failed", line };
  return shown ? { state: "shown" } : { state: "omitted" };
}

// ─── when each feed counts as loaded (null = loaded) ────────────────────────

/** The Exports tab draws its board only with a month on the axis. */
export const exportsLoaded = (d: { periods: unknown[] } | undefined): string | null => (d && d.periods.length > 0 ? null : EXPORTS_UNAVAILABLE);

/** The History view draws only a ledger with banked days. */
export const historyLoaded = (d: { window: { dates: unknown[] } } | undefined): string | null => (d && d.window.dates.length > 0 ? null : HISTORY_UNAVAILABLE);

/** Today and Movement draw only a non-empty latest capture. */
export const laddersLoaded = (d: { latest?: Record<string, unknown> | null } | undefined): string | null =>
  d?.latest && Object.keys(d.latest).length > 0 ? null : LADDERS_UNAVAILABLE;

/** The equal-weight line needs a computed index with a line to read. */
export const closesLoaded = (d: { lines?: unknown[] } | undefined): string | null => (d && (d.lines?.length ?? 0) > 0 ? null : CLOSES_UNAVAILABLE);

/**
 * The Companies comparison needs the export series: with no board month the
 * store was not read (or not connected), so no company can be compared — the
 * slot says the exports did not load, not that the companies are incomplete.
 */
export const companiesLoaded = (d: { exports: { latestBanked: string | null } } | undefined): string | null =>
  !d ? COMPANIES_UNAVAILABLE : d.exports.latestBanked == null ? EXPORTS_UNAVAILABLE : null;

/**
 * The 10-year card's one line when no line can be drawn because a feed did
 * not load: the export series first (no comparison exists without it), then
 * USD/KRW (every quarter's USD growth needs it). Null when both loaded — a
 * card with nothing drawn for any other reason prints no line.
 */
export function historyCardUnavailable(p: { exports: { latestBanked: string | null }; fx: { periods: number; withheld: number } }): string | null {
  if (p.exports.latestBanked == null) return EXPORTS_UNAVAILABLE;
  if (p.fx.periods > 0 && p.fx.withheld >= p.fx.periods) return FX_UNAVAILABLE;
  return null;
}
