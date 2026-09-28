import { NextResponse } from "next/server";
import { COVERED_SPONSOR_TICKERS, getCatalystCalendar } from "@/lib/biopharma/catalystCalendar";
import { getPipeline } from "@/lib/biopharma/pipeline";
import { getTrialStamps } from "@/lib/biopharma/trialStamps";
import { getTrialDetail } from "@/lib/biopharma/trialDetail";
import { toTrialSnapshot } from "@/lib/biopharma/trialSnapshot";
import { diffTrial } from "@/lib/biopharma/trialDiff";
import { createSupabaseSnapshotStore } from "@/lib/biopharma/snapshotStore.supabase";
import { flattenAssociations } from "@/lib/biopharma/nctTicker";
import { getSupabaseAdmin } from "@/lib/biopharma/supabaseClient";

/**
 * Headless universe-snapshot cron: banks ClinicalTrials.gov history server-side
 * so material changes are detected for the whole covered universe, not only the
 * trials a client happens to open. Reuses the existing core wholesale — the
 * catalyst/pipeline resolvers for the universe, trialStamps for the cheap
 * pre-filter, trialDetail for deep reads, toTrialSnapshot + diffTrial for the
 * detection — and persists via the Supabase SnapshotStore. No diff logic lives
 * here.
 *
 * Trigger: Vercel cron (GET, `Authorization: Bearer $CRON_SECRET`). The bank pass
 * runs every 6h off the cached universe (nct_ticker); the heavy universe RESOLVER
 * (`?mode=resolve`) runs on its own 12h cron so a slow CT.gov scan can never
 * starve/504 banking. The same guarded GET doubles as the manual trigger.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300; // banks a few hundred trials, paced to spare CT.gov

/** CT.gov pacing: deep-fetch in small concurrent batches with a short gap. */
const DEEP_CONCURRENCY = 5;
const DEEP_DELAY_MS = 300;
/**
 * Pipeline resolution reads every active trial per sponsor (pipeline.ts pages
 * CT.gov; AstraZeneca is 502 trials) — keep its fan-out low. The paged read is
 * lighter than the old single page (fields-limited: 0.3 MB vs 8.5 MB for AZN)
 * and did NOT grow this universe: measured 2026-09-28, all 2,525 pipeline NCTs
 * the paged reader surfaces for the covered tickers were already among the
 * 2,722 cached in nct_ticker, because the resolver only ever upserts and three
 * weeks of random 200-trial slices had accumulated to the whole registry. So
 * stamping and deep-fetch load is unchanged by it.
 */
const UNIVERSE_CONCURRENCY = 4;
/** getTrialStamps caps each call at 100 ids; chunk the universe to match. */
const STAMP_CHUNK = 100;
/**
 * Max trials deep-fetched per run. The broad universe (catalyst calendar ∪ full
 * pipeline) is ~2.2k trials, whose one-time cold-start baseline would run past
 * `maxDuration`. Capping per run spreads the cold start over a few invocations —
 * deferred trials stay unseen in the store, so the next run picks them up with
 * no extra bookkeeping. `deferred` shrinks to 0 over the first runs, then stays
 * 0 at steady state (only moved trials are ever eligible).
 *
 * Budget math @ 400 / DEEP_CONCURRENCY=5 / DEEP_DELAY_MS=300:
 *   80 batches → 79 inter-batch gaps × 300ms ≈ 24s of pacing.
 *   Measured throughput in the live cold run was ~9 trials/s end-to-end
 *   (fetch + Supabase read/write, inclusive of pacing) → ~45s for 400.
 *   Per-run fixed cost (universe resolve + full-universe stamp pre-filter,
 *   cold caches) measured ~85s. Total worst-case ≈ 130s — comfortably < 300s.
 */
const DEEP_FETCH_BUDGET = 400;

/**
 * Wall-clock budget so the run ALWAYS reaches — and returns from — the
 * incremental deep-fetch/bank phase before the 300s function ceiling. A 504
 * timeout banks NOTHING (the whole run is wasted), which is exactly what stalled
 * banking: resolution + the stamp pre-filter run BEFORE any write, so if an
 * upstream (CT.gov) call hangs or the phase slows, the function is killed having
 * persisted zero rows. Each pre-write phase is capped so banking is always
 * reached; the deep-fetch loop stops at the run budget with whatever it got, and
 * no single upstream call may consume the budget.
 */
const RESOLVE_BUDGET_MS = 110_000;
const STAMP_BUDGET_MS = 160_000;
const RUN_BUDGET_MS = 180_000;
/** Per CT.gov call cap (via withTimeout). Supabase is bounded at the client. */
const CALL_TIMEOUT_MS = 20_000;
/** Cap for an AGGREGATE multi-chunk Supabase op (getStamps / bulk upserts): the
 * client bounds each request, this bounds the whole chunked sequence so a slow
 * pre-banking op can't accumulate past the run budget. */
const STORE_OP_TIMEOUT_MS = 30_000;
/** The resolver job does ONLY resolution + cache write (no banking), so it gets
 * most of the function budget; still bounded so it returns partial (accumulating
 * in nct_ticker across runs) rather than 504 if CT.gov degrades further. */
const RESOLVE_REFRESH_BUDGET_MS = 250_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Race a promise against a timeout, resolving to `fallback` on timeout OR error
 * (never throws) — so one slow/hung upstream call can't consume the function
 * budget. Matches the run's existing "skip and continue" philosophy. */
function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

const isNct = (s: string) => /^NCT\d{8}$/.test(s);

/**
 * Resolve the covered universe by reusing both registry engines: the catalyst
 * calendar (forward readout-watch trials) and the clinical pipeline (all ongoing
 * registered programs per covered sponsor). Returns nctId → set of covered
 * tickers it was surfaced under (many-to-many: the same NCT can be reached via
 * more than one covered ticker — aliases, subsidiaries, co-sponsored trials), so
 * the association isn't clobbered to a single symbol. The NCT set is the map's
 * keys. No sponsor logic is re-derived here.
 */
async function resolveUniverse(tickers: string[], deadlineAt = Infinity): Promise<Map<string, Set<string>>> {
  const nctToSymbols = new Map<string, Set<string>>();
  // Register the NCT (so it joins the universe even if the symbol is empty) and
  // record the covered ticker it came from when present. Merge, never overwrite.
  const add = (nctRaw: string, symbol: string) => {
    const nct = nctRaw.toUpperCase();
    let set = nctToSymbols.get(nct);
    if (!set) {
      set = new Set<string>();
      nctToSymbols.set(nct, set);
    }
    const s = symbol?.trim();
    if (s) set.add(s);
  };

  // (1) Catalyst calendar — clinicaltrials-lane rows carry `ctgov:<NCT>` ids and
  // a covered `row.symbol`.
  // Timeout-guarded (empty rows on hang; the pipeline below still contributes).
  {
    const rows = await withTimeout(
      getCatalystCalendar(tickers).then((c) => c.rows),
      CALL_TIMEOUT_MS,
      [] as Awaited<ReturnType<typeof getCatalystCalendar>>["rows"],
    );
    for (const row of rows) {
      if (row.sourceLane === "clinicaltrials" && row.id.startsWith("ctgov:")) {
        const id = row.id.slice("ctgov:".length).toUpperCase();
        if (isNct(id)) add(id, row.symbol);
      }
    }
  }

  // (2) Pipeline — every ongoing trial NCT per covered ticker. Bind the ticker
  // `t` to its result through `Promise.allSettled` so the association survives.
  // Bounded by `deadlineAt`: a spent resolution budget leaves a PARTIAL universe
  // (the catalyst calendar above already covers the forward-watch trials), and
  // the next run continues — far better than a 504 that banks nothing.
  for (const batch of chunk(tickers, UNIVERSE_CONCURRENCY)) {
    if (Date.now() > deadlineAt) break;
    const settled = await Promise.allSettled(
      batch.map((t) => withTimeout(getPipeline(t), CALL_TIMEOUT_MS, null).then((data) => ({ t, data }))),
    );
    for (const r of settled) {
      if (r.status !== "fulfilled" || !r.value.data) continue;
      const { t, data } = r.value;
      for (const asset of data.assets) {
        for (const program of asset.programs) {
          for (const trial of program.trials) {
            const id = trial.nctId?.toUpperCase();
            if (id && isNct(id)) add(id, t);
          }
        }
      }
    }
  }

  return nctToSymbols;
}

async function runPass() {
  const startedAt = Date.now();
  // Cron-only guard: this headless job is the sole writer of the persistent
  // history asset, so a missing/misconfigured store must fail LOUD. Without
  // this, a null client makes every write a silent no-op and the run returns
  // HTTP 200 with a busy-looking summary over an empty DB — false success.
  // (Note: the IndexedDB client store's quiet SSR-safe degrade is correct and
  // stays; only the cron, which silently banks the asset, fails loud here.)
  if (!getSupabaseAdmin()) {
    throw new Error(
      "supabase unconfigured — refusing to run (would persist nothing and report false success)",
    );
  }

  const store = createSupabaseSnapshotStore();

  // Read the universe from the CACHED nct_ticker map (fast) rather than
  // re-resolving the full pipeline cold every run — resolution is decoupled into
  // ?mode=resolve (a separate cron), so a slow CT.gov pipeline scan can never
  // starve or 504 banking. A cold/empty cache self-heals by resolving once here
  // (budgeted).
  //
  // A FAILED cache read is not an empty cache. getUniverseNctIds throws on a
  // page error (it used to return the pages it had read as the whole universe);
  // the run still falls back to a budgeted resolve, but reports why, so a
  // store problem can't hide behind a busy-looking run.
  const cached = await withTimeout(
    store.getUniverseNctIds().then(
      (ids) => ({ ids, error: null as string | null }),
      (e: unknown) => ({ ids: [] as string[], error: String(e).slice(0, 300) }),
    ),
    STORE_OP_TIMEOUT_MS,
    { ids: [] as string[], error: `nct_ticker read timed out after ${STORE_OP_TIMEOUT_MS}ms` },
  );
  const universeReadError = cached.error;
  let universe = cached.ids;
  let associationsUpserted = 0;
  if (universe.length === 0) {
    const resolved = await resolveUniverse(COVERED_SPONSOR_TICKERS, startedAt + RESOLVE_BUDGET_MS);
    associationsUpserted = await withTimeout(store.putNctTickers(flattenAssociations(resolved)), STORE_OP_TIMEOUT_MS, 0);
    universe = [...resolved.keys()];
  }
  // Still empty → scoping genuinely failed (no cache and resolve found nothing);
  // abort loudly rather than bank zero history.
  if (universe.length === 0) {
    throw new Error("empty universe — no cached nct_ticker rows and resolve returned 0");
  }

  // (a) Stored stamps (what we last banked) — bounded aggregate read; on
  // timeout/failure → {} so more trials look unseen → baselined (safe), never a
  // hang that banks nothing.
  const stored = await withTimeout(store.getStamps(universe), STORE_OP_TIMEOUT_MS, {} as Record<string, string>);
  // (b) Current registry stamps for the universe, chunked to the endpoint's cap.
  // Bounded + timeout-guarded: an incomplete stamp sweep just means fewer
  // "advanced" trials are detected this run (unseen trials still baseline, and
  // the missed ones are caught next run) — never a 504 that banks nothing.
  const current: Record<string, string | null> = {};
  let stampsComplete = true;
  for (const group of chunk(universe, STAMP_CHUNK)) {
    if (Date.now() - startedAt > STAMP_BUDGET_MS) {
      stampsComplete = false;
      break;
    }
    Object.assign(current, await withTimeout(getTrialStamps(group), CALL_TIMEOUT_MS, {} as Record<string, string | null>));
  }

  // Classify: a seen trial whose registry stamp advanced past what we stored, or
  // any unseen trial (cold-start baseline). Sub-set both get a deep fetch.
  const advancedSeen: string[] = [];
  const unseen: string[] = [];
  for (const id of universe) {
    if (!(id in stored)) {
      unseen.push(id);
      continue;
    }
    const cur = current[id] ?? null;
    if (cur != null && cur > stored[id]) advancedSeen.push(id);
  }
  // Advanced (genuinely changed) trials first, then cold-start baselines, so a
  // run's budget always prioritizes real changes over backfill.
  const eligible: { id: string; seen: boolean }[] = [
    ...advancedSeen.map((id) => ({ id, seen: true })),
    ...unseen.map((id) => ({ id, seen: false })),
  ];
  // Cap deep-fetches per run; the overflow is deferred (left unseen/unadvanced
  // in the store) and naturally picked up next run.
  const toFetch = eligible.slice(0, DEEP_FETCH_BUDGET);
  const deferred = Math.max(0, eligible.length - DEEP_FETCH_BUDGET);

  let deepFetched = 0;
  let baselinesCreated = 0;
  let changesAppended = 0;
  // nct→sponsor labels captured for free from the deep-fetched detail (the trial's
  // lead sponsor is already in hand). Persisted to the nct_sponsor side table
  // after the pass — additive, snapshot core untouched.
  const sponsorPairs: { nctId: string; sponsor: string }[] = [];

  // (c)–(f) Paced deep-fetch → snapshot → diff/baseline → persist. Each trial is
  // banked incrementally (putSnapshot below), so stopping at the run budget keeps
  // everything written up to that point — the run returns partial, never 504s.
  let timedOut = false;
  const batches = chunk(toFetch, DEEP_CONCURRENCY);
  for (let i = 0; i < batches.length; i++) {
    if (Date.now() - startedAt > RUN_BUDGET_MS) {
      timedOut = true;
      break;
    }
    await Promise.all(
      batches[i].map(async ({ id, seen }) => {
        try {
          const detail = await withTimeout(getTrialDetail(id), CALL_TIMEOUT_MS, null);
          const snapshot = toTrialSnapshot(detail, new Date().toISOString());
          if (!snapshot) return;

          // Decide the outcome, then persist; only count it after every write
          // for this trial has actually succeeded, so the summary can never
          // over-report relative to the rows Supabase holds.
          let appended = 0;
          let baseline = false;
          if (seen) {
            const prev = await store.getSnapshot(id);
            if (prev) {
              const changes = diffTrial(prev, snapshot);
              if (changes.length) {
                await store.appendChanges(changes);
                appended = changes.length;
              }
            } else {
              // Stamp said seen but the snapshot row is gone — treat as baseline.
              baseline = true;
            }
          } else {
            baseline = true; // cold-start: store baseline, emit zero changes
          }

          await store.putSnapshot(snapshot);
          deepFetched++;
          changesAppended += appended;
          if (baseline) baselinesCreated++;
          if (detail?.leadSponsor) sponsorPairs.push({ nctId: id, sponsor: detail.leadSponsor });
        } catch {
          /* skip this trial — a single failure must not abort the run */
        }
      }),
    );
    if (i < batches.length - 1) await sleep(DEEP_DELAY_MS);
  }

  // Persist the nct→sponsor labels captured above (additive side table; bounded
  // like the ticker upsert — a timeout/failure self-heals next run, never aborts).
  const sponsorsUpserted = await withTimeout(store.putNctSponsors(sponsorPairs), STORE_OP_TIMEOUT_MS, 0);

  return {
    universeSize: universe.length,
    stampsAdvanced: advancedSeen.length,
    deepFetched,
    baselinesCreated,
    changesAppended,
    deferred,
    // Budget signals: a healthy steady-state run is timedOut:false, stampsComplete:true.
    timedOut,
    stampsComplete,
    elapsedMs: Date.now() - startedAt,
    associationsUpserted,
    sponsorsUpserted,
    universeReadError,
  };
}

/**
 * Universe RESOLVER (`?mode=resolve`, also `?mode=backfill`): the heavy, slow
 * pass — resolve the covered universe (catalyst calendar ∪ full pipeline over
 * every covered sponsor) and refresh the `nct_ticker` cache the bank cron reads.
 * Runs on its OWN cron (every 12h), decoupled from banking so a slow CT.gov scan
 * can never starve/504 the snapshot pass. Budgeted (resolves what it can, writes
 * partial; the upsert accumulates in nct_ticker across runs), so it degrades
 * rather than 504ing if CT.gov degrades further. Idempotent — safe to re-run.
 */
async function runResolve() {
  if (!getSupabaseAdmin()) {
    throw new Error(
      "supabase unconfigured — refusing to run resolve (would persist nothing and report false success)",
    );
  }
  const startedAt = Date.now();
  const store = createSupabaseSnapshotStore();
  const nctToSymbols = await resolveUniverse(COVERED_SPONSOR_TICKERS, startedAt + RESOLVE_REFRESH_BUDGET_MS);
  const universe = [...nctToSymbols.keys()];
  if (universe.length === 0) {
    throw new Error("empty universe — sponsor/trial scoping resolved 0 NCT ids");
  }
  const associationsUpserted = await store.putNctTickers(flattenAssociations(nctToSymbols));
  return { mode: "resolve" as const, universeSize: universe.length, associationsUpserted, elapsedMs: Date.now() - startedAt };
}

/** How many recent high+medium changes to scan for "—" (no-ticker) NCTs. */
const SPONSOR_SCAN = 1000;
/** Max CT.gov detail fetches per sponsor-backfill run (bounded; re-runnable). */
const SPONSOR_BACKFILL_BUDGET = 300;

/**
 * One-time (idempotent, re-runnable) sponsor backfill for already-banked NCTs
 * that currently show "—" in the universe feed — i.e. NCTs with a banked change
 * but NO covered ticker and NO sponsor yet. Resolves each one's lead sponsor
 * from CT.gov (bounded per run; already-populated NCTs are skipped) and upserts
 * it into nct_sponsor. Scoped to no-ticker NCTs to keep the CT.gov fetch cheap.
 * Same CRON_SECRET guard.
 */
async function runSponsorBackfill() {
  if (!getSupabaseAdmin()) {
    throw new Error("supabase unconfigured — refusing to run sponsor backfill");
  }
  const store = createSupabaseSnapshotStore();
  // The NCTs a user could see in the feed (high+medium banked changes).
  const changes = await store.listChanges({ severities: ["high", "medium"], limit: SPONSOR_SCAN });
  const nctIds = [...new Set(changes.map((c) => c.nctId))];
  if (nctIds.length === 0) {
    return { mode: "sponsor-backfill" as const, candidates: 0, fetched: 0, sponsorsUpserted: 0, deferred: 0 };
  }

  const [tickers, sponsors] = await Promise.all([store.getNctTickers(nctIds), store.getSponsors(nctIds)]);
  // Only the ones that would show "—": no ticker AND no sponsor yet.
  const need = nctIds.filter((id) => !(tickers[id]?.length) && !sponsors[id]);
  const toFetch = need.slice(0, SPONSOR_BACKFILL_BUDGET);
  const deferred = Math.max(0, need.length - SPONSOR_BACKFILL_BUDGET);

  const pairs: { nctId: string; sponsor: string }[] = [];
  const batches = chunk(toFetch, DEEP_CONCURRENCY);
  for (let i = 0; i < batches.length; i++) {
    await Promise.all(
      batches[i].map(async (id) => {
        try {
          const detail = await withTimeout(getTrialDetail(id), CALL_TIMEOUT_MS, null);
          if (detail?.leadSponsor) pairs.push({ nctId: id, sponsor: detail.leadSponsor });
        } catch {
          /* skip — a single CT.gov failure must not abort the backfill */
        }
      }),
    );
    if (i < batches.length - 1) await sleep(DEEP_DELAY_MS);
  }
  const sponsorsUpserted = await store.putNctSponsors(pairs);
  return { mode: "sponsor-backfill" as const, candidates: need.length, fetched: toFetch.length, sponsorsUpserted, deferred };
}

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  // Reject unless the request carries the shared secret. Unset secret → locked
  // (never accidentally open). Vercel cron injects this header automatically;
  // the same check gates the manual on-demand trigger.
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  // `?mode=resolve` (alias `backfill`) = the heavy universe resolver that
  // refreshes the nct_ticker cache (its own 12h cron); `?mode=sponsor-backfill` =
  // one-time nct→sponsor catch-up for the "—" NCTs. Default = the bank cron
  // (reads the cached universe, banks incrementally).
  const mode = new URL(req.url).searchParams.get("mode");
  try {
    const summary =
      mode === "resolve" || mode === "backfill"
        ? await runResolve()
        : mode === "sponsor-backfill"
          ? await runSponsorBackfill()
          : await runPass();
    return NextResponse.json({ ok: true, ...summary });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}
