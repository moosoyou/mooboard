/**
 * Edge cache policy for the shelf read routes — /api/kbeauty/ladders and
 * /api/kbeauty/history. One constant so the two cannot drift apart.
 *
 * Both serve rows the collector writes once a day (22:00 UTC, 07:00 KST), so
 * fifteen minutes fresh plus an hour of stale-while-revalidate costs at most
 * one revalidation's lag after a new capture, and turns every other view into
 * an edge hit. Without it the ladders route — the board's default tab, and the
 * feed behind Home's "since last look" tile — was a MISS on every load and
 * paid the full 7-12 s store read each time.
 *
 * SUCCESSFUL reads only. A 500 or 503 carrying this header would be served
 * from the edge for fifteen minutes after the store had recovered — an outage
 * outliving its cause.
 */
export const SHELF_CACHE_CONTROL = "public, s-maxage=900, stale-while-revalidate=3600";
