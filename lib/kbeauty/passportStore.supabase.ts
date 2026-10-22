import "server-only";

import { getSupabaseAdmin } from "@/lib/biopharma/supabaseClient";
import { pageAll } from "./storePaging";
import type { LaneDay } from "./trackRecord";

/**
 * The narrow readers of the passport's two read-only views (owner SQL
 * scripts/kbeauty-brand-passport.sql, run 21 Oct 2026; the file is on branch
 * ready/kbeauty-brand-passport-sql until the passport build brings it in):
 *
 *  · kb_lane_day — one row per banked ladder (market × list × Seoul day): its
 *    slots, distinct ranks and listings, and (passport only) the listings it
 *    lost since the read before;
 *  · kb_listing_span — one row per listing per list per market: the first and
 *    last day it held a slot.
 *
 * Shelf · Track record ships first and creates this module; the passport
 * extends it (its wider kb_lane_day column set, its probe), so there is never
 * a second reader of the same view. The badge pilot reads lane days here too.
 *
 * Rules, each learned on this store:
 *  · Explicit columns, never `*`: kb_lane_day's `gone` is a correlated count
 *    over kb_slot, computed only when selected — the passport selects it, the
 *    Track record does not.
 *  · Through `pageAll`, with an exact count and an order by a unique key.
 *    Never a HEAD count: on a missing view supabase-js answers one with
 *    status 204, count null and no error, which reads as "present, zero rows".
 *  · A missing view throws its PostgREST message ("could not find the table",
 *    42P01, "schema cache"), which the route answers as not provisioned.
 */

function db() {
  const client = getSupabaseAdmin();
  if (!client) throw new Error("Supabase is not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)");
  return client;
}

/** kb_lane_day's columns the Track record reads: enough to tell a banked read and its date. */
export const LANE_DAY_BASE = "marketplace,node,capture_date,slots,ranks";

/** kb_listing_span ASINs per request, at most. */
export const SPAN_CHUNK = 150;

/**
 * kb_lane_day for `nodes` (every market), ordered by (marketplace, node,
 * capture_date) — the view's unique key. 535 rows on 21 Oct 2026, about 10 a
 * day: it crosses one 1,000-row page in early December, and pages from there.
 */
export async function readLaneDays<T extends LaneDay = LaneDay>(nodes: readonly string[], columns: string = LANE_DAY_BASE): Promise<T[]> {
  return pageAll<T>("kb_lane_day read", (from, to) =>
    db()
      .from("kb_lane_day")
      .select(columns, { count: "exact" })
      .in("node", [...nodes])
      .order("marketplace", { ascending: true })
      .order("node", { ascending: true })
      .order("capture_date", { ascending: true })
      .range(from, to) as unknown as PromiseLike<{ data: T[] | null; error: { message: string } | null; count: number | null }>,
  );
}

/**
 * kb_listing_span first dates for some ASINs of one lane: asin → first_date,
 * the first banked day it held a slot over the whole bank (from 26 Jul 2026).
 * Asked SPAN_CHUNK ASINs at a time, ordered by ASIN.
 */
export async function readListingSpans(node: string, market: string, asins: readonly string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const unique = [...new Set(asins)];
  for (let i = 0; i < unique.length; i += SPAN_CHUNK) {
    const chunk = unique.slice(i, i + SPAN_CHUNK);
    const rows = await pageAll<{ asin: string; first_date: string }>(`kb_listing_span read (${market})`, (from, to) =>
      db()
        .from("kb_listing_span")
        .select("asin,first_date", { count: "exact" })
        .eq("node", node)
        .eq("marketplace", market)
        .in("asin", chunk)
        .order("asin", { ascending: true })
        .range(from, to),
    );
    for (const r of rows) out[r.asin] = r.first_date;
  }
  return out;
}
