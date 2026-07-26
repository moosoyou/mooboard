import "server-only";

import { getSupabaseAdmin } from "@/lib/biopharma/supabaseClient";
import type { ShelfCapture, ShelfSlot } from "./shelf";
import type { CandidateSlot } from "./candidates";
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

/**
 * PostgREST caps an unbounded select at 1000 rows and reports the truncation
 * NOWHERE — no error, no flag, just fewer rows than exist. Verified against
 * this project: a 2,502-row table returns 1,000.
 *
 * kb_asin passed 338 rows after a single capture day and grows with every new
 * product, so an unbounded read of it was a silent-failure timer: past 1,000
 * ASINs, hydration would quietly stop finding titles and brand counts would
 * simply drift down with nothing to indicate why. Anything that can outgrow the
 * ceiling pages through it.
 */
const PAGE_SIZE = 1000;
/** ~50k rows. Not a real ceiling for this data — a backstop so a paging bug
 *  fails loudly instead of looping forever. */
const MAX_PAGES = 50;

/**
 * Page a select to completion.
 *
 * TWO REQUIREMENTS ON EVERY CALLER, both learned the hard way:
 *
 * 1. ORDER BY A UNIQUE KEY. Offset paging over an unordered — or
 *    non-uniquely-ordered — select has no stable row order between requests, so
 *    Postgres may return a row on two pages and never return another. That
 *    silently duplicates and drops rows, which is the same invisible-corruption
 *    class the paging was added to fix. Ordering by `capture_date` alone is NOT
 *    enough: 500 rows share a date.
 *
 * 2. REQUEST AN EXACT COUNT. `batch.length < PAGE_SIZE` cannot distinguish "end
 *    of data" from "PostgREST truncated this page at its max-rows ceiling". If
 *    that ceiling were ever lowered below PAGE_SIZE, the loop would stop on page
 *    one and report a partial read as complete. The server-reported total is the
 *    only authority on whether everything arrived.
 */
async function pageAll<T>(
  label: string,
  run: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null; count: number | null }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const from = page * PAGE_SIZE;
    const { data, error, count } = await run(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`${label} failed: ${error.message}`);
    const batch = data ?? [];
    out.push(...batch);
    // An empty page always terminates, so a null count degrades to "stop when
    // the server stops sending" rather than looping.
    if (batch.length === 0) return out;
    if (count == null || out.length >= count) return out;
  }
  throw new Error(`${label} exceeded ${MAX_PAGES * PAGE_SIZE} rows — refusing to page further`);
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

interface AsinCacheRow {
  asin: string;
  marketplace: string;
  title: string | null;
  rating: number | null;
  reviews: number | null;
  image: string | null;
}

/** The whole ASIN cache, paged — see PAGE_SIZE for why this must never be a
 *  plain unbounded select, and why (asin, marketplace) — the table's primary
 *  key, hence unique — is the ordering. */
function readAsinCache(): Promise<AsinCacheRow[]> {
  return pageAll<AsinCacheRow>("kb_asin read", (from, to) =>
    db()
      .from("kb_asin")
      .select("asin,marketplace,title,rating,reviews,image", { count: "exact" })
      .order("asin", { ascending: true })
      .order("marketplace", { ascending: true })
      .range(from, to),
  );
}

/**
 * Recent capture dates read straight from kb_slot — the fallback when kb_run has
 * no usable rows.
 *
 * Paged with an early exit rather than a single big `.limit()`: a day is ~500
 * rows across all marketplaces, so any limit wide enough for a week would be
 * silently clipped at PostgREST's 1000-row ceiling and quietly return a shorter
 * window than asked for.
 */
async function slotDates(days: number): Promise<string[]> {
  const out: string[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const from = page * PAGE_SIZE;
    const { data, error } = await db()
      .from("kb_slot")
      .select("capture_date")
      .eq("node", NODE)
      .order("capture_date", { ascending: false })
      .order("marketplace", { ascending: true })
      .order("rank", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`kb_slot date fallback failed: ${error.message}`);
    const rows = (data ?? []) as { capture_date: string }[];
    for (const r of rows) {
      if (!out.includes(r.capture_date)) out.push(r.capture_date);
      if (out.length === days) return out;
    }
    if (rows.length < PAGE_SIZE) return out;
  }
  return out;
}

/**
 * Every banked slot over the last N capture dates, hydrated with product detail.
 *
 * Feeds the unmapped-SKU queue, which needs a WINDOW rather than the latest
 * pair: a title that holds a Top-100 slot for six days is a brand worth mapping,
 * while one that appears for an afternoon is noise, and a single capture cannot
 * tell those apart.
 *
 * Dates come from kb_run, not kb_slot. kb_run holds one row per (marketplace,
 * date) — five a day — so N dates cost one small query, whereas asking kb_slot
 * for them means paging 500 rows per day just to read a date column.
 */
export async function getCandidateWindow(days = 7): Promise<CandidateSlot[]> {
  const { data: runRows, error: runErr } = await db()
    .from("kb_run")
    .select("capture_date")
    .eq("status", "ok")
    .order("capture_date", { ascending: false })
    // Generous margin over the ~5 rows a day this table gets, so a burst of
    // retries can never shorten the window without saying so.
    .limit(days * 40);
  if (runErr) throw new Error(`kb_run date read failed: ${runErr.message}`);

  const dates: string[] = [];
  for (const r of (runRows ?? []) as { capture_date: string }[]) {
    if (!dates.includes(r.capture_date)) dates.push(r.capture_date);
    if (dates.length === days) break;
  }
  // kb_run is the cheap index, not the source of truth. Slots banked without a
  // matching run row (a manual backfill, a partially-written run) would
  // otherwise read as "nothing banked", which is a failure dressed as an
  // absence — so fall back to asking kb_slot itself.
  if (dates.length === 0) dates.push(...(await slotDates(days)));
  if (dates.length === 0) return [];

  const slots = await pageAll<{ marketplace: string; capture_date: string; rank: number; asin: string }>(
    "kb_slot window read",
    (from, to) =>
      db()
        .from("kb_slot")
        .select("marketplace,capture_date,rank,asin", { count: "exact" })
        .eq("node", NODE)
        .in("capture_date", dates)
        // Must be the FULL unique key — capture_date alone is shared by 500 rows
        // and offset paging over a non-unique order duplicates and drops rows.
        .order("capture_date", { ascending: false })
        .order("marketplace", { ascending: true })
        .order("rank", { ascending: true })
        .range(from, to),
  );

  const cache = new Map<string, AsinCacheRow>();
  for (const r of await readAsinCache()) cache.set(`${r.marketplace}|${r.asin}`, r);

  return slots.map((s) => {
    const d = cache.get(`${s.marketplace}|${s.asin}`);
    return {
      asin: s.asin,
      marketplace: s.marketplace,
      date: s.capture_date,
      rank: s.rank,
      title: d?.title ?? undefined,
      image: d?.image ?? undefined,
    };
  });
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

  const cacheRows = await readAsinCache();
  const cache = new Map<string, Partial<ShelfSlot>>();
  for (const r of cacheRows)
    cache.set(`${r.marketplace}|${r.asin}`, {
      title: r.title ?? undefined,
      rating: r.rating ?? undefined,
      reviews: r.reviews ?? undefined,
      image: r.image ?? undefined,
    });

  const marketplaces = [...new Set(cacheRows.map((r) => r.marketplace))];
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
