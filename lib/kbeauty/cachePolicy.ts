import { KRX_CLOSED_BY_KST_MINUTES, type EquityIndexResult } from "./equityIndex";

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
 * Edge cache for /api/kbeauty/trade — six hours fresh, an hour of
 * stale-while-revalidate. The feed changes at most once a day (the cron runs
 * 10:10 KST on the 15th-28th) and a month's figures land once, so six hours
 * makes every view of a CURRENT feed an edge hit on a read that folds
 * ~150,000 cells. Only a current feed gets it: while a month is due, not yet
 * published or half banked, the route uses the fifteen-minute policy below,
 * or a release-morning "first check at 10:10" would still be served at 3pm,
 * hours after the run had banked the month.
 *
 * SUCCESSFUL reads only, for the same reason as the shelf routes: a cached 500
 * would outlive the outage.
 */
export const TRADE_CACHE_CONTROL = "public, s-maxage=21600, stale-while-revalidate=3600";

/**
 * The trade route's empty and in-between states — "not connected", "nothing
 * banked yet", and any feed that is not current (due, awaiting release,
 * partial, stale). Fifteen minutes, not six hours: the moment the key, the SQL
 * and the backfill land, or a scheduled run banks the new month, the tab
 * should say so within the quarter hour, not by the afternoon.
 */
export const TRADE_EMPTY_CACHE_CONTROL = SHELF_CACHE_CONTROL;

/**
 * Edge cache for /api/kbeauty/trade-history — the Exports tab's long run
 * (2002 on), served whole. Six hours fresh, as the monthly route, and a DAY of
 * stale-while-revalidate: the view draws complete calendar years and one
 * year-to-date line, so a copy a day old differs only when a release has
 * landed in between — and it reads ~18,000 packed rows, the heaviest read on
 * the board, which a reader should almost never wait for. Only a current feed
 * gets it; any other state uses TRADE_EMPTY_CACHE_CONTROL, and a store
 * failure answers an uncached 500. /api/kbeauty/trade-records, the record
 * readings folded from the same read, is served under the same policy
 * (lib/kbeauty/tradeLongRunRead.ts): a copy older than the Monthly view's
 * month is simply not shown there.
 */
export const TRADE_HISTORY_CACHE_CONTROL = "public, s-maxage=21600, stale-while-revalidate=86400";

/**
 * Edge cache for /api/kbeauty/imports — the Exports tab's Korea's share.
 * Its sources move at most a few times a month (the cron runs on the 1st, 8th,
 * 15th and 22nd), so six hours fresh and a day of stale-while-revalidate whenever
 * a market is drawn; an empty answer (tables not yet provisioned, nothing
 * banked) gets the trade route's fifteen minutes, so the view fills within the
 * quarter hour of the backfill. A 500 carries no cache header.
 */
export const IMPORTS_CACHE_CONTROL = "public, s-maxage=21600, stale-while-revalidate=86400";
export const IMPORTS_EMPTY_CACHE_CONTROL = SHELF_CACHE_CONTROL;

/**
 * Edge cache for /api/kbeauty/equity-index — daily closes, which change once a
 * day when KRX closes.
 *
 * Six hours fresh, but never past the next time today's close counts as final
 * (`KRX_CLOSED_BY_KST_MINUTES`, 17:00 KST): a copy cached at 15:00 holds
 * yesterday's close as its latest, and a flat six hours would keep serving it
 * until 21:00. Floored at five minutes so a request just before the cutoff
 * still caches. Six more hours of stale-while-revalidate: a day-old close
 * shown while the refresh runs is labelled with its own as-of date, so it is
 * never mistaken for today's.
 *
 * COMPLETE reads only. A partial read gets `EQUITY_PARTIAL_CACHE_CONTROL`, and
 * a 500 gets no cache header at all, as with the shelf routes.
 */
const EQUITY_MAX_AGE_S = 6 * 3600;
const EQUITY_MIN_AGE_S = 300;
export function equityIndexCacheControl(nowMs: number): string {
  const kstMs = nowMs + 9 * 3_600_000;
  const dayStart = Math.floor(kstMs / 86_400_000) * 86_400_000;
  let close = dayStart + KRX_CLOSED_BY_KST_MINUTES * 60_000;
  if (close <= kstMs) close += 86_400_000;
  const untilClose = Math.floor((close - kstMs) / 1000);
  const maxAge = Math.max(EQUITY_MIN_AGE_S, Math.min(EQUITY_MAX_AGE_S, untilClose));
  return `public, s-maxage=${maxAge}, stale-while-revalidate=${EQUITY_MAX_AGE_S}`;
}

/**
 * Edge cache for a PARTIAL equity index — a 200 that is missing something a
 * complete read would have (see `equityIndexIsPartial`).
 *
 * Five minutes, and no stale-while-revalidate. A partial read is usually a
 * transient provider failure — one 429 or timeout — but its damage is not
 * transient: a member whose read failed is out of its sub-basket's WHOLE
 * history (with Silicon2 gone the Distributors line never starts), and under
 * the complete-read policy that copy would be served until the next close and
 * then served stale while it refreshed — up to twelve hours of an outage
 * outliving its cause. Five minutes still turns a burst of views into one
 * recompute; no SWR means the first view after it waits for a fresh read
 * rather than being handed the damaged copy once more. When the failure is
 * not transient, the cost is sixteen provider reads per five minutes of
 * traffic — named on screen the whole time, which is the point.
 */
export const EQUITY_PARTIAL_CACHE_CONTROL = "public, s-maxage=300";

/**
 * Is this equity index read missing something a complete read would have?
 *
 *  · a member excluded for lack of data (a failed read, or an empty answer) —
 *    EXCEPT a declared delisting the provider no longer serves (`gone`).
 *    Yahoo drops delisted KRX tickers for good, so that exclusion is the
 *    same on every read: a five-minute cache would re-read sixteen histories
 *    every five minutes of traffic, forever, to get the same answer. It is
 *    named on screen on every read instead, as survivorship bias;
 *  · a benchmark with no line (its panels lose their comparison);
 *  · the latest session not in yet — a published KRX session after `asOf`
 *    that no benchmark printed, or most members without a bar on `asOf`
 *    while the indices printed. Both are what a provider still posting the
 *    day's bars looks like just after the cutoff; cached as complete, the
 *    read would hold yesterday's close, or carried prices, for hours.
 *
 * NOT partial: data flags on history (a ±30% break, a late provider start, a
 * common gap on a past session). Those are the same on every read, and a
 * short cache would only re-read the same answer.
 */
export function equityIndexIsPartial(r: Pick<EquityIndexResult, "asOf" | "excluded" | "benchmarks" | "calendar">): boolean {
  return (
    r.excluded.some((x) => !x.gone) ||
    r.benchmarks.some((b) => b.error != null) ||
    r.calendar.unprintedSessions.some((d) => d > r.asOf) ||
    r.calendar.commonGaps.some((g) => g.date === r.asOf)
  );
}

/**
 * Edge cache for Shelf · Track record (/api/kbeauty/history?view=track), a
 * reading of once-a-day lists: fresh until the next 07:30 KST — both daily
 * runs have written by 07:21 on every day of the run log — floored at fifteen
 * minutes and capped at six hours, then a day of stale-while-revalidate. A
 * region refreshes it about five times a day instead of up to 96, and nothing
 * shown changes: the view prints every date from the payload and never says
 * "today". SUCCESSFUL reads only, as with the shelf routes. The `v` parameter
 * (buildVersion.ts) keys each deploy's entries apart.
 */
const TRACK_REFRESH_KST_MINUTES = 7 * 60 + 30;
const TRACK_MIN_AGE_S = 900;
const TRACK_MAX_AGE_S = 6 * 3600;
const TRACK_STALE_S = 86_400;
export function trackCacheControl(nowMs: number): string {
  const kstMs = nowMs + 9 * 3_600_000;
  const dayStart = Math.floor(kstMs / 86_400_000) * 86_400_000;
  let next = dayStart + TRACK_REFRESH_KST_MINUTES * 60_000;
  if (next <= kstMs) next += 86_400_000;
  const maxAge = Math.max(TRACK_MIN_AGE_S, Math.min(TRACK_MAX_AGE_S, Math.floor((next - kstMs) / 1000)));
  return `public, s-maxage=${maxAge}, stale-while-revalidate=${TRACK_STALE_S}`;
}

/**
 * Edge cache for /api/kbeauty/companies, which joins three feeds with three
 * clocks: declared filings (change by commit), Korea Customs months (at most
 * once a day, around the 15th) and daily closes (once a day at the KRX close).
 * The answer is only as fresh as its fastest feed, so each state borrows the
 * policy of the feed that set it:
 *
 *  · complete — every price, FX and export read in, every line compared:
 *    the equity index's policy, fresh until the next KRX close, at most six
 *    hours (also the trade route's current-feed policy);
 *  · exports partial — the feed is not current, or a line's markets are not
 *    fully read (the normal state for a day or two after each release, and
 *    for the whole of a backfill): the trade route's fifteen minutes, so the
 *    run that banks the missing partners shows within the quarter hour;
 *  · provider partial — a price, FX or store READ failed: five minutes and
 *    no stale-while-revalidate, as for a partial equity index, so a transient
 *    429 heals in minutes instead of being served for hours.
 *
 * A 500 carries no cache header.
 */
export function companiesCacheControl(nowMs: number, kind: "complete" | "exports" | "provider"): string {
  if (kind === "provider") return EQUITY_PARTIAL_CACHE_CONTROL;
  if (kind === "exports") return TRADE_EMPTY_CACHE_CONTROL;
  return equityIndexCacheControl(nowMs);
}

/**
 * The companies route's track-record mode (`?asOf=YYYY-MM-DD`): what the
 * banked vintages said on a PAST day can no longer change — the store is
 * append-only and each vintage is dated by the KST day it was read — so a day,
 * plus a day stale. Today's answer can still gain vintages and gets the
 * fifteen-minute policy.
 */
export const COMPANIES_ASOF_PAST_CACHE_CONTROL = "public, s-maxage=86400, stale-while-revalidate=86400";

/**
 * Edge cache for /api/kbeauty/company-history (the ten-year view, one company
 * per request). Its inputs change rarely: declared filings (by commit), a
 * customs bank that gains a month around the 15th, and USD/KRW quarter
 * averages that are final once a quarter ends. So:
 *
 *  · complete — every compared quarter's market read: six hours fresh and an
 *    hour stale-while-revalidate, as the trade route's current feed;
 *  · partial — any export month unread (a backfill in progress, a market not
 *    yet in the bank), a USD/KRW read that failed, or the store not read:
 *    the trade route's fifteen minutes, so the run that banks the missing
 *    partners shows within the quarter hour;
 *  · failed — the fold or the route threw: never stored anywhere.
 */
export const COMPANY_HISTORY_CACHE_CONTROL = "public, s-maxage=21600, stale-while-revalidate=3600";
export const COMPANY_HISTORY_PARTIAL_CACHE_CONTROL = TRADE_EMPTY_CACHE_CONTROL;
export const COMPANY_HISTORY_FAILED_CACHE_CONTROL = "no-store";

export function companyHistoryCacheControl(kind: "complete" | "partial"): string {
  return kind === "complete" ? COMPANY_HISTORY_CACHE_CONTROL : COMPANY_HISTORY_PARTIAL_CACHE_CONTROL;
}
