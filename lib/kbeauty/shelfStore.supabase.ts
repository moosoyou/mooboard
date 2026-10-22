import "server-only";

import { getSupabaseAdmin } from "@/lib/biopharma/supabaseClient";
import type { ShelfCapture, ShelfSlot } from "./shelf";
import type { CandidateSlot } from "./candidates";
import { DEPTH, NODE, refusalsByMarket } from "./collector";
import { MARKETS } from "./marketplaces";
import { NODES, nodeByKey } from "./nodes";
import { MAX_PAGES, PAGE_SIZE, missingSchema, pageAll } from "./storePaging";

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

/*
 * PostgREST caps an unbounded select at 1000 rows and reports the truncation
 * nowhere, so every read here that can outgrow the ceiling pages through it
 * (`pageAll`, lib/kbeauty/storePaging.ts — shared with the trade store; read
 * its two requirements before adding a caller).
 *
 * kb_asin passed 338 rows after a single capture day and grows with every new
 * product, so an unbounded read of it was a silent-failure timer: past 1,000
 * ASINs, hydration would quietly stop finding titles and brand counts would
 * simply drift down with nothing to indicate why. For kb_slot the unique key
 * is the whole of (capture_date, marketplace, node, rank): ordering by
 * capture_date alone is NOT enough, since 500 rows share a date.
 */

export interface ShelfRun {
  marketplace: string;
  captureDate: string;
  status: "ok" | "error";
  slots: number;
  titled: number;
  error?: string;
  /** Browse node the run read. Defaults to the root node for older callers. */
  node?: string;
}

/** The board's lists — every shelf read a view makes is limited to these. */
const BOARD_NODE_KEYS = NODES.map((n) => n.key);

/**
 * Insert one capture's ladder, refresh the ASIN cache from its titled slots,
 * and append the day's observations.
 *
 * The ladder is banked FIRST and its failure throws; the observation append is
 * tolerant and reports instead. A missing kb_asin_obs table (the SQL not yet
 * run) must degrade to "observations not banked" in the cron summary, never to
 * a day of ladders lost.
 *
 * `cacheTitles: false` (the category lists) banks the ladder and the day's
 * observations but leaves kb_asin alone. kb_asin is SHARED: it fills the bare
 * slots of every ladder the board reads, so titles from lists the board does
 * not show yet would quietly move the broad lists' attributed counts. Every
 * title is still kept, in kb_asin_obs, and can be folded into the cache when
 * the category lists reach the board.
 */
export async function putCapture(capture: ShelfCapture, opts: { cacheTitles?: boolean } = {}): Promise<{ obsError?: string }> {
  const cacheTitles = opts.cacheTitles ?? true;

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
  const asinRows = cacheTitles ? [...byAsin.values()] : [];
  if (asinRows.length) {
    const { error: asinErr } = await db()
      .from("kb_asin")
      .upsert(asinRows, { onConflict: "asin,marketplace" });
    if (asinErr) throw new Error(`kb_asin upsert failed: ${asinErr.message}`);
  }

  // kb_asin_obs — one row per SIGHTING, never overwritten. kb_asin above keeps
  // only the latest values, so this is the sole record of how a listing's
  // ratings count moved day by day, and of the title it carried on each day.
  // Same-day re-runs hit ON CONFLICT DO NOTHING (ignoreDuplicates) rather than
  // failing; the table has no update grant, so nothing here can rewrite a past
  // observation. Rank is the listing's BEST rank that day (the ladder dedupe).
  const obsByAsin = new Map<string, Record<string, unknown>>();
  for (const s of capture.slots) {
    if (!s.title) continue;
    const prev = obsByAsin.get(s.asin);
    if (prev && (prev.rank as number) <= s.rank) continue;
    obsByAsin.set(s.asin, {
      asin: s.asin,
      marketplace: capture.marketplace,
      node: capture.node,
      capture_date: capture.date,
      rank: s.rank,
      title: s.title,
      rating: s.rating ?? null,
      reviews: s.reviews ?? null,
    });
  }
  const obsRows = [...obsByAsin.values()];
  if (!obsRows.length) return {};
  const { error: obsErr } = await db()
    .from("kb_asin_obs")
    .upsert(obsRows, { onConflict: "asin,marketplace,node,capture_date", ignoreDuplicates: true });
  if (obsErr) {
    return {
      obsError: missingSchema(obsErr.message)
        ? `kb_asin_obs not provisioned — run scripts/kbeauty-history.sql (${obsErr.message})`
        : `kb_asin_obs insert failed: ${obsErr.message}`,
    };
  }
  return {};
}

/**
 * Record a run. Carries the node once the column exists. Until the SQL has
 * been run: a ROOT-node row falls back to the pre-migration shape (the root is
 * the only thing older rows can mean), and a row for any other node is NOT
 * written — filing it without a node would label a face-node failure as a
 * root-node failure on that date. The skip is returned, never thrown, so the
 * ladder that was just banked is never reported as a store error.
 */
export async function putRun(run: ShelfRun): Promise<{ note?: string }> {
  const base = {
    marketplace: run.marketplace,
    capture_date: run.captureDate,
    status: run.status,
    slots: run.slots,
    titled: run.titled,
    error: run.error ?? null,
  };
  const node = run.node ?? NODE;
  const { error } = await db().from("kb_run").insert({ ...base, node });
  if (!error) return {};
  if (missingSchema(error.message)) {
    if (node !== NODE) return { note: `kb_run row not written: kb_run.node not provisioned — run scripts/kbeauty-history.sql` };
    const { error: legacyErr } = await db().from("kb_run").insert(base);
    if (legacyErr) throw new Error(`kb_run insert failed: ${legacyErr.message}`);
    return { note: "kb_run row written without a node column (pre-migration)" };
  }
  throw new Error(`kb_run insert failed: ${error.message}`);
}

/**
 * Marketplaces whose lanes on `nodes` Amazon refused on `date`, each with what
 * it refused them with: its bot check ("bot_check p1"/"bot_check p2") or an
 * HTTP 403, 429 or 503 ("stopped p1: HTTP 503") — see `refusalOf`. The 07:20
 * run reads this for the 07:00 run's nodes and asks those markets no list it
 * adds that day. Every failed row of the day is read (a dozen at most) and
 * classified here rather than in the filter, so the row formats live in one
 * place. Throws on a failed read: the caller decides what an unanswered
 * question means, and must not mistake it for "no refusals".
 */
export async function refusedMarkets(date: string, nodes: string[]): Promise<Map<string, string>> {
  const { data, error } = await db()
    .from("kb_run")
    .select("marketplace,error")
    .eq("capture_date", date)
    .in("node", nodes)
    .eq("status", "error")
    .limit(PAGE_SIZE);
  if (error) throw new Error(`kb_run refusal read failed: ${error.message}`);
  return refusalsByMarket((data ?? []) as { marketplace: string; error: string | null }[]);
}

/** One kb_run row as `laneRunsSince` reads it. */
export interface LaneRunRow {
  captureDate: string;
  node: string;
  marketplace: string;
  status: string;
  /** The run row's error ("bot_check p1", "stopped p1: HTTP 503", "skipped: …"); null on an ok row. */
  error: string | null;
  /** When the row was written (timestamptz). */
  capturedAt: string | null;
}

/**
 * Every run row on `nodes` × `markets` from `from` (a Seoul date) on — the
 * 07:20 run's pause guard counts the 07:00 run's banked lane-days from these,
 * and the badge pilot's health and today gates read them with their error and
 * time (badgeGate.ts). A handful of rows a day; bounded by PostgREST's
 * 1,000-row ceiling, which a week of the 07:00 run's ten Western lanes is far
 * inside. Throws on a failed read, like `refusedMarkets`.
 */
export async function laneRunsSince(nodes: string[], markets: string[], from: string): Promise<LaneRunRow[]> {
  const { data, error } = await db()
    .from("kb_run")
    .select("capture_date,node,marketplace,status,error,captured_at")
    .in("node", nodes)
    .in("marketplace", markets)
    .gte("capture_date", from)
    .order("capture_date", { ascending: false })
    .limit(PAGE_SIZE);
  if (error) throw new Error(`kb_run lane read failed: ${error.message}`);
  const rows = (data ?? []) as { capture_date: string; node: string; marketplace: string; status: string; error: string | null; captured_at: string | null }[];
  return rows.map((r) => ({
    captureDate: r.capture_date, node: r.node, marketplace: r.marketplace, status: r.status, error: r.error ?? null, capturedAt: r.captured_at ?? null,
  }));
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
      // Every board list: this is the date index for the candidate window,
      // which reads every board ladder, so restricting it to the root would
      // hide a date only a sub-node captured.
      .in("node", BOARD_NODE_KEYS)
      .order("capture_date", { ascending: false })
      .order("marketplace", { ascending: true })
      .order("node", { ascending: true })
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
 * EVERY BOARD LIST, not just the root. The queue exists to catch a K-beauty
 * brand the map does not know, and a sub-node ladder is where such a brand
 * surfaces first — filtering to the root node would leave the very ladder with
 * the highest Korean density unreviewed while the queue still read as
 * complete. The node travels with each slot so ranks are never compared across
 * ladders. The category lists (CATEGORY_LISTS) are NOT read here: they are kept
 * off every view until the Categories view and their brand-match review exist,
 * and the queue names each row's ladders by the board's labels.
 *
 * Dates come from kb_run, not kb_slot. kb_run holds a row per collection
 * ATTEMPT, so a day is normally 13 rows (one per configured lane) but is more
 * whenever a lane was re-run — which is why the date bound above matters and
 * why the dates are de-duplicated below rather than counted. Either way N
 * dates cost one small query, whereas asking kb_slot for them means paging
 * 1,000 rows per day just to read a date column.
 */
export async function getCandidateWindow(days = 7): Promise<CandidateSlot[]> {
  const { data: runRows, error: runErr } = await db()
    .from("kb_run")
    .select("capture_date")
    .eq("status", "ok")
    .in("node", BOARD_NODE_KEYS)
    // A floor as well as a limit: without one, a thirty-day window asks for
    // 1,200 rows, PostgREST silently returns its 1,000-row ceiling, and the
    // window quietly comes back shorter than asked for. Bounding by DATE means
    // the rows requested are the rows wanted, however many runs a day holds.
    .gte("capture_date", isoDaysAgo(days * 3))
    .order("capture_date", { ascending: false })
    .limit(PAGE_SIZE);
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

  const slots = await pageAll<{ marketplace: string; node: string; capture_date: string; rank: number; asin: string }>(
    "kb_slot window read",
    (from, to) =>
      db()
        .from("kb_slot")
        .select("marketplace,node,capture_date,rank,asin", { count: "exact" })
        .in("capture_date", dates)
        .in("node", BOARD_NODE_KEYS)
        // Must be the FULL unique key — capture_date alone is shared by a
        // thousand rows, and offset paging over a non-unique order duplicates
        // and drops rows. `node` is part of that key now that more than one
        // ladder is banked per (marketplace, date).
        .order("capture_date", { ascending: false })
        .order("marketplace", { ascending: true })
        .order("node", { ascending: true })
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
      node: s.node,
      date: s.capture_date,
      rank: s.rank,
      title: d?.title ?? undefined,
      image: d?.image ?? undefined,
    };
  });
}

/** Markets `getLatestPair` reads at once — see the note there. Six are
 *  configured today, so this is a single batch. */
const LATEST_PAIR_CONCURRENCY = 6;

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

  /** Newest-first captures for one marketplace: [latest, prior?]. */
  const readPair = async (m: string): Promise<ShelfCapture[]> => {
    const dates = await recentDates(m, 2);
    return Promise.all(
      dates.map(async (date): Promise<ShelfCapture> => {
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
        return { marketplace: m, node: NODE, date, expectedSlots: DEPTH, slots };
      }),
    );
  };

  // CONCURRENT. One after another this was three round trips per market —
  // six markets, eighteen serial reads — and the ladders route took 7-12 s on
  // every load in production. Locally the serial loop was ~590 ms of a
  // ~680 ms read; concurrent, the whole read is ~290 ms, with identical
  // output. Markets share nothing but the read-only cache map built above, so
  // there is no ordering dependency between them, and the two dates of one
  // market are independent once `recentDates` has named them.
  //
  // Bounded anyway: the list comes from the ASIN cache, not from MARKETS, so it
  // is not fixed at six; at most LATEST_PAIR_CONCURRENCY markets (twice that
  // in slot reads) are in flight at once.
  //
  // Results are ASSIGNED in list order, not completion order. `latest`'s key
  // order is the payload's market order and the route's `capturedAt` (the
  // first market's date), so letting whichever market answered first go first
  // would make both vary from one load to the next.
  const list = [...new Set(targets)];
  const pairs: ShelfCapture[][] = [];
  for (let i = 0; i < list.length; i += LATEST_PAIR_CONCURRENCY) {
    pairs.push(...(await Promise.all(list.slice(i, i + LATEST_PAIR_CONCURRENCY).map(readPair))));
  }
  list.forEach((m, k) => {
    const [newest, older] = pairs[k];
    if (newest) latest[m] = newest;
    if (older) prior[m] = older;
  });
  return { latest, prior };
}

/** True when at least one capture has been banked — lets the read route decide
 *  between live rows and the committed fixture without guessing. */
export async function hasBankedData(): Promise<boolean> {
  const { data, error } = await db().from("kb_slot").select("rank").limit(1);
  // THROW, never "nothing banked". postgrest-js hands a network failure or a
  // timeout back as `{ error }` rather than rejecting, and this used to read
  // any error as an empty store — so a Supabase blip sent the ladders route
  // down its fixture path: the board announced "demo snapshot, collector not
  // yet run" and Home's shelf lane read as an all-clear. Now that the route
  // edge-caches the fixture, that would outlive the blip by fifteen minutes and
  // more. Thrown, it reaches the route's uncached 500 instead.
  //
  // Not `missingSchema` either: its pattern also matches PostgREST's transient
  // "Could not query the database for the schema cache" (PGRST002, served
  // while the database restarts), which is exactly the blip above.
  if (error) throw new Error(`kb_slot probe failed: ${error.message}`);
  return (data ?? []).length > 0;
}

export interface HistoryRead {
  /** marketplace → capture date → ladder, hydrated with titles from the cache. */
  captures: Record<string, Record<string, ShelfCapture>>;
  /** Failed-run rows in the window — only used to explain missing days. */
  runs: { marketplace: string; captureDate: string; status: string; error: string | null }[];
  /** True when more failed-run rows exist than could be read; the OLDEST
   *  failures then render as "unread" rather than with their reason. */
  runsTruncated: boolean;
  /** Number of calendar days the read covered. */
  windowDays: number;
}

/** Default and ceiling for the history window. 180 days keeps every market's
 *  read at ≤ 18,000 rows — 18 pages — well under pageAll's 50-page backstop
 *  (a whole-table read would have crossed it around day 100). */
export const HISTORY_WINDOW_DAYS = 180;

function isoDaysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Every banked ladder for one node over the window, per marketplace.
 *
 * The marketplace list is the collector's own table (MARKETS), never
 * discovered from a sample of kb_slot: an unordered `limit 1000` over a
 * 90,000-row window returns ten ladders from whichever market Postgres reaches
 * first, and any other market would silently vanish from the whole history.
 * A market with no rows in the window simply yields no ladders.
 *
 * Paged PER MARKETPLACE, concurrently, on the market's own unique key
 * (capture_date, rank) so the row count per call is bounded by the window, not
 * by the table's age. Titles are hydrated from the CURRENT cache, uniformly
 * across every date, so older and newer days get identical attribution
 * coverage — the only honest way to compare them (the bare-slot count per day
 * still shows what the cache cannot name).
 *
 * Every ladder in the window is returned, including short or partial ones:
 * validation runs at read time in `buildHistory`, so a ladder that fails it is
 * labelled a failed day with its reason rather than silently omitted.
 */
export async function getHistory(node: string, windowDays = HISTORY_WINDOW_DAYS): Promise<HistoryRead> {
  const days = Math.min(HISTORY_WINDOW_DAYS, Math.max(1, windowDays));
  // Each ladder is validated against its own node's depth: a category list's
  // full read is 50 ranks, and measured against 100 every day of it would
  // read as a failed, half-empty capture.
  const expectedSlots = nodeByKey(node)?.expectedSlots ?? DEPTH;
  const since = isoDaysAgo(days);

  const cacheRows = await readAsinCache();
  const cache = new Map<string, Partial<ShelfSlot>>();
  for (const r of cacheRows)
    cache.set(`${r.marketplace}|${r.asin}`, {
      title: r.title ?? undefined,
      rating: r.rating ?? undefined,
      reviews: r.reviews ?? undefined,
    });

  const perMarket = await Promise.all(
    MARKETS.map(async (cfg) => {
      const m = cfg.marketplace;
      const rows = await pageAll<{ capture_date: string; rank: number; asin: string }>(
        `kb_slot history read (${m})`,
        (from, to) =>
          db()
            .from("kb_slot")
            .select("capture_date,rank,asin", { count: "exact" })
            .eq("node", node)
            .eq("marketplace", m)
            .gte("capture_date", since)
            .order("capture_date", { ascending: true })
            .order("rank", { ascending: true })
            .range(from, to),
      );
      const byDate: Record<string, ShelfCapture> = {};
      for (const r of rows) {
        const cap = (byDate[r.capture_date] ??= { marketplace: m, node, date: r.capture_date, expectedSlots, slots: [] });
        cap.slots.push({ rank: r.rank, asin: r.asin, ...(cache.get(`${m}|${r.asin}`) ?? {}) });
      }
      return [m, byDate] as const;
    }),
  );
  const captures: Record<string, Record<string, ShelfCapture>> = {};
  for (const [m, byDate] of perMarket) if (Object.keys(byDate).length) captures[m] = byDate;

  const { runs, truncated } = await readRuns(node, since);
  return { captures, runs, runsTruncated: truncated, windowDays: days };
}

/**
 * FAILED run rows for the window — the calendar only ever uses a run row to
 * explain a missing day, so ok rows are not read at all.
 *
 * Bounded by PostgREST's 1,000-row ceiling, which caps an explicit `.limit`
 * too, so the read is ordered NEWEST FIRST: if the window ever holds more than
 * a thousand failures, the rows that fall off are the oldest, and the caller
 * is told (`truncated`) so it can say so. Tolerates the pre-migration kb_run
 * shape: without a node column every row is the root node's, and other nodes
 * have none.
 */
const RUNS_CEILING = 1000;
async function readRuns(node: string, since: string): Promise<{ runs: HistoryRead["runs"]; truncated: boolean }> {
  type Row = { marketplace: string; capture_date: string; status: string; error: string | null };
  const shape = (rows: Row[], count: number | null) => ({
    runs: rows.map((r) => ({ marketplace: r.marketplace, captureDate: r.capture_date, status: r.status, error: r.error })),
    truncated: count != null && count > rows.length,
  });
  const { data, error, count } = await db()
    .from("kb_run")
    .select("marketplace,capture_date,status,error,node", { count: "exact" })
    .eq("node", node)
    .eq("status", "error")
    .gte("capture_date", since)
    .order("capture_date", { ascending: false })
    .limit(RUNS_CEILING);
  if (!error) return shape((data ?? []) as Row[], count);
  if (!missingSchema(error.message)) throw new Error(`kb_run read failed: ${error.message}`);
  if (node !== NODE) return { runs: [], truncated: false };
  const legacy = await db()
    .from("kb_run")
    .select("marketplace,capture_date,status,error", { count: "exact" })
    .eq("status", "error")
    .gte("capture_date", since)
    .order("capture_date", { ascending: false })
    .limit(RUNS_CEILING);
  if (legacy.error) throw new Error(`kb_run read failed: ${legacy.error.message}`);
  return shape((legacy.data ?? []) as Row[], legacy.count);
}
