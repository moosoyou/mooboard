/**
 * Edge cache policies for the K-beauty read routes. The equity index's,
 * which follows the KRX close, is at the end of this file.
 *
 * The shelf read routes — /api/kbeauty/ladders and /api/kbeauty/history —
 * share one constant so the two cannot drift apart.
 *
 * Both serve rows the collector writes once a day (22:00 UTC, 07:00 KST), so
 * fifteen minutes fresh plus an hour of stale-while-revalidate costs at most
 * one revalidation's lag after a new capture, and turns every other view into
 * an edge hit. Without it the ladders route — the board's default tab, and the
 * feed behind Home's "since last look" tile — was a MISS on every load and
 * paid the full 7-12 s store read each time.
 *
 * That lag has one visible cost. A visit served the pre-capture copy still
 * counts as a look on Home's "since last look" tile, so that day's shelf move
 * is not counted as new on the next visit. A visit between midnight KST and the
 * 07:00 run already has the same effect, since the tile anchors a capture at
 * the start of its KST day. Stale-while-revalidate only stretches that window
 * past the run by that one revalidation's lag.
 *
 * SUCCESSFUL reads only. A 500 or 503 carrying this header would be served
 * from the edge for fifteen minutes after the store had recovered — an outage
 * outliving its cause.
 */
export const SHELF_CACHE_CONTROL = "public, s-maxage=900, stale-while-revalidate=3600";

/**
 * Edge cache for /api/kbeauty/equity-index — daily closes, which change once a
 * day when KRX closes.
 *
 * Six hours fresh, but never past the next 16:00 KST (when the day's closes
 * are final — see `KRX_CLOSED_BY_KST_MINUTES`): a copy cached at 15:00 holds
 * yesterday's close as its latest, and a flat six hours would keep serving it
 * until 21:00. Floored at five minutes so a request at 15:59 still caches.
 * Six more hours of stale-while-revalidate: a day-old close shown while the
 * refresh runs is labelled with its own as-of date, so it is never mistaken
 * for today's.
 *
 * Successful reads only, as with the shelf routes.
 */
const EQUITY_MAX_AGE_S = 6 * 3600;
const EQUITY_MIN_AGE_S = 300;
export function equityIndexCacheControl(nowMs: number): string {
  const kstMs = nowMs + 9 * 3_600_000;
  const dayStart = Math.floor(kstMs / 86_400_000) * 86_400_000;
  let close = dayStart + 16 * 3_600_000;
  if (close <= kstMs) close += 86_400_000;
  const untilClose = Math.floor((close - kstMs) / 1000);
  const maxAge = Math.max(EQUITY_MIN_AGE_S, Math.min(EQUITY_MAX_AGE_S, untilClose));
  return `public, s-maxage=${maxAge}, stale-while-revalidate=${EQUITY_MAX_AGE_S}`;
}
