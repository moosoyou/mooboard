import "server-only";

import { getSupabaseAdmin } from "@/lib/biopharma/supabaseClient";
import type { ShelfCapture, ShelfSlot } from "./shelf";
import { DEPTH, NODE } from "./collector";

/**
 * Supabase-backed store for the Amazon shelf.
 *
 * TWO TABLES, and the split is the whole point:
 *
 *  kb_slot — the raw ladder, (marketplace, node, capture_date, rank) → asin.
 *    Only the ladder is stored, never a derived share or brand. Every roll-up
 *    is recomputed on read, so thresholds, weights and the universe map can
 *    change without re-collecting a single day.
 *
 *  kb_asin — the ASIN cache: (asin, marketplace) → title, rating, reviews,
 *    image. This is what closes the coverage gap. Amazon server-renders detail
 *    for only ~60 of 100 slots (ranks 31-50 and 81-100 arrive bare), so on any
 *    single capture 40% of the chart is unattributable. But an ASIN seen titled
 *    ONCE is recognisable forever: the cache hydrates those bare slots from
 *    earlier sightings, and coverage rises toward complete as days accumulate.
 *    Measured against an independent tracker, single-capture attribution saw
 *    59% of the SKUs it reported — the cache is the difference.
 *
 * Writes FAIL LOUD. A misconfigured store must surface as an HTTP 500 from the
 * cron, never as a silent no-op that leaves the board looking merely quiet.
 */

/** Supabase or a loud failure — never a silent no-op. A missing service-role
 *  config must surface as a 500 from the cron, because a cron that "succeeds"
 *  while banking nothing is how data quietly stops arriving. */
function db() {
  const client = getSupabaseAdmin();
  if (!client)
    throw new Error(
      "Supabase is not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY) — refusing to no-op",
    );
  return client;
}

export interface ShelfRun {
  marketplace: string;
  captureDate: string;
  status: "ok" | "error";
  slots: number;
  titled: number;
  error?: string;
}

/** Insert one capture's ladder and refresh the ASIN cache from its titled slots. */
export async function putCapture(capture: ShelfCapture): Promise<void> {

  // kb_slot is keyed on rank, and validateCapture already rejects duplicate
  // ranks, so this batch cannot self-conflict.
  const slotRows = capture.slots.map((s) => ({
    marketplace: capture.marketplace,
    node: capture.node,
    capture_date: capture.date,
    rank: s.rank,
    asin: s.asin,
  }));
  const { error: slotErr } = await db().from("kb_slot").upsert(slotRows, {
    onConflict: "marketplace,node,capture_date,rank",
  });
  if (slotErr) throw new Error(`kb_slot upsert failed: ${slotErr.message}`);

  // Only titled slots teach the cache anything — and they must be DEDUPED on
  // (asin, marketplace) first. Amazon repeats some products across the two
  // pages of a ladder, so the same ASIN can occupy more than one rank; a batch
  // containing it twice makes Postgres reject the whole upsert with "ON
  // CONFLICT DO UPDATE command cannot affect row a second time". Observed on
  // the first live run (DE returned 64 titled slots for 60 distinct products).
  const byAsin = new Map<string, Record<string, unknown>>();
  for (const s of capture.slots) {
    if (!s.title) continue;
    byAsin.set(s.asin, {
      asin: s.asin,
      marketplace: capture.marketplace,
      title: s.title,
      rating: s.rating ?? null,
      reviews: s.reviews ?? null,
      image: s.image ?? null,
      last_seen: capture.date,
    });
  }
  const asinRows = [...byAsin.values()];
  if (asinRows.length) {
    const { error: asinErr } = await db()
      .from("kb_asin")
      .upsert(asinRows, { onConflict: "asin,marketplace" });
    if (asinErr) throw new Error(`kb_asin upsert failed: ${asinErr.message}`);
  }
}

export async function putRun(run: ShelfRun): Promise<void> {
  const { error } = await db().from("kb_run").insert({
    marketplace: run.marketplace,
    capture_date: run.captureDate,
    status: run.status,
    slots: run.slots,
    titled: run.titled,
    error: run.error ?? null,
  });
  if (error) throw new Error(`kb_run insert failed: ${error.message}`);
}

/** The most recent N distinct capture dates that were banked for a marketplace. */
async function recentDates(marketplace: string, n: number): Promise<string[]> {
  const { data, error } = await db()
    .from("kb_slot")
    .select("capture_date")
    .eq("marketplace", marketplace)
    .eq("node", NODE)
    .order("capture_date", { ascending: false })
    .limit(DEPTH * n);
  if (error) throw new Error(`kb_slot date read failed: ${error.message}`);
  const seen: string[] = [];
  for (const r of (data ?? []) as { capture_date: string }[]) {
    const d = r.capture_date;
    if (!seen.includes(d)) seen.push(d);
    if (seen.length === n) break;
  }
  return seen;
}

/**
 * Read the latest two captures per marketplace, hydrated from the ASIN cache.
 *
 * Hydration is why the cache exists: a slot banked without a title gets its
 * title/rating/reviews/image from any earlier sighting of that ASIN in that
 * marketplace, so a SKU sitting in a blind rank band is still attributable.
 * Nothing is invented — if an ASIN has never been seen titled, the slot stays
 * bare and the UI keeps marking counts as lower bounds.
 */
export async function getLatestPair(): Promise<{
  latest: Record<string, ShelfCapture>;
  prior: Record<string, ShelfCapture>;
}> {
  const latest: Record<string, ShelfCapture> = {};
  const prior: Record<string, ShelfCapture> = {};

  const { data: cacheRows, error: cacheErr } = await db()
    .from("kb_asin")
    .select("asin,marketplace,title,rating,reviews,image");
  if (cacheErr) throw new Error(`kb_asin read failed: ${cacheErr.message}`);
  const cache = new Map<string, Partial<ShelfSlot>>();
  for (const r of (cacheRows ?? []) as { asin: string; marketplace: string; title: string | null; rating: number | null; reviews: number | null; image: string | null }[])
    cache.set(`${r.marketplace}|${r.asin}`, {
      title: r.title ?? undefined,
      rating: r.rating ?? undefined,
      reviews: r.reviews ?? undefined,
      image: r.image ?? undefined,
    });

  const marketplaces = [...new Set(((cacheRows ?? []) as { marketplace: string }[]).map((r) => r.marketplace))];
  // Fall back to reading distinct marketplaces from kb_slot when the cache is
  // still empty (first ever run).
  const targets = marketplaces.length
    ? marketplaces
    : (((await db().from("kb_slot").select("marketplace").limit(1000)).data ?? []) as { marketplace: string }[]).map(
        (r) => r.marketplace,
      );

  for (const m of [...new Set(targets)]) {
    const dates = await recentDates(m, 2);
    for (const [i, date] of dates.entries()) {
      const { data, error } = await db()
        .from("kb_slot")
        .select("rank,asin")
        .eq("marketplace", m)
        .eq("node", NODE)
        .eq("capture_date", date)
        .order("rank", { ascending: true });
      if (error) throw new Error(`kb_slot read failed: ${error.message}`);
      const slots: ShelfSlot[] = ((data ?? []) as { rank: number; asin: string }[]).map((r) => ({
        rank: r.rank,
        asin: r.asin,
        ...(cache.get(`${m}|${r.asin}`) ?? {}),
      }));
      const capture: ShelfCapture = {
        marketplace: m,
        node: NODE,
        date,
        expectedSlots: DEPTH,
        slots,
      };
      if (i === 0) latest[m] = capture;
      else prior[m] = capture;
    }
  }
  return { latest, prior };
}

/** True when at least one capture has been banked — lets the read route decide
 *  between live rows and the committed fixture without guessing. */
export async function hasBankedData(): Promise<boolean> {
  const { data, error } = await db().from("kb_slot").select("rank").limit(1);
  if (error) return false;
  return (data ?? []).length > 0;
}
