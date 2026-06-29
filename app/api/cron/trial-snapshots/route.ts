import { NextResponse } from "next/server";
import { COVERED_SPONSOR_TICKERS, getCatalystCalendar } from "@/lib/biopharma/catalystCalendar";
import { getPipeline } from "@/lib/biopharma/pipeline";
import { getTrialStamps } from "@/lib/biopharma/trialStamps";
import { getTrialDetail } from "@/lib/biopharma/trialDetail";
import { toTrialSnapshot } from "@/lib/biopharma/trialSnapshot";
import { diffTrial } from "@/lib/biopharma/trialDiff";
import { createSupabaseSnapshotStore } from "@/lib/biopharma/snapshotStore.supabase";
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
 * Trigger: Vercel cron (GET, `Authorization: Bearer $CRON_SECRET`, every 6h).
 * The same guarded GET doubles as the manual on-demand trigger for verification.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300; // banks a few hundred trials, paced to spare CT.gov

/** CT.gov pacing: deep-fetch in small concurrent batches with a short gap. */
const DEEP_CONCURRENCY = 5;
const DEEP_DELAY_MS = 300;
/** Pipeline resolution is heavy (≤200 studies/sponsor) — keep its fan-out low. */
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

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

const isNct = (s: string) => /^NCT\d{8}$/.test(s);

/**
 * Resolve the covered universe's NCT id set by reusing both registry engines:
 * the catalyst calendar (forward readout-watch trials) and the clinical pipeline
 * (all ongoing registered programs per covered sponsor). Union + dedupe; no
 * sponsor logic is re-derived here.
 */
async function resolveUniverse(tickers: string[]): Promise<string[]> {
  const ids = new Set<string>();

  // (1) Catalyst calendar — clinicaltrials-lane rows carry `ctgov:<NCT>` ids.
  try {
    const cal = await getCatalystCalendar(tickers);
    for (const row of cal.rows) {
      if (row.sourceLane === "clinicaltrials" && row.id.startsWith("ctgov:")) {
        const id = row.id.slice("ctgov:".length).toUpperCase();
        if (isNct(id)) ids.add(id);
      }
    }
  } catch {
    /* calendar unavailable — pipeline below still contributes */
  }

  // (2) Pipeline — every ongoing trial NCT per covered ticker.
  for (const batch of chunk(tickers, UNIVERSE_CONCURRENCY)) {
    const settled = await Promise.allSettled(batch.map((t) => getPipeline(t)));
    for (const r of settled) {
      if (r.status !== "fulfilled" || !r.value) continue;
      for (const asset of r.value.assets) {
        for (const program of asset.programs) {
          for (const trial of program.trials) {
            const id = trial.nctId?.toUpperCase();
            if (id && isNct(id)) ids.add(id);
          }
        }
      }
    }
  }

  return [...ids];
}

async function runPass() {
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
  const universe = await resolveUniverse(COVERED_SPONSOR_TICKERS);

  // An empty universe means scoping failed (resolvers returned nothing), not
  // that there's nothing to do — abort loudly rather than bank zero history.
  if (universe.length === 0) {
    throw new Error("empty universe — sponsor/trial scoping resolved 0 NCT ids");
  }

  // (a) Stored stamps (what we last banked) — one batched read.
  const stored = await store.getStamps(universe);
  // (b) Current registry stamps for the universe, chunked to the endpoint's cap.
  const current: Record<string, string | null> = {};
  for (const group of chunk(universe, STAMP_CHUNK)) {
    Object.assign(current, await getTrialStamps(group));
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

  // (c)–(f) Paced deep-fetch → snapshot → diff/baseline → persist.
  const batches = chunk(toFetch, DEEP_CONCURRENCY);
  for (let i = 0; i < batches.length; i++) {
    await Promise.all(
      batches[i].map(async ({ id, seen }) => {
        try {
          const detail = await getTrialDetail(id);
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
        } catch {
          /* skip this trial — a single failure must not abort the run */
        }
      }),
    );
    if (i < batches.length - 1) await sleep(DEEP_DELAY_MS);
  }

  return {
    universeSize: universe.length,
    stampsAdvanced: advancedSeen.length,
    deepFetched,
    baselinesCreated,
    changesAppended,
    deferred,
  };
}

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  // Reject unless the request carries the shared secret. Unset secret → locked
  // (never accidentally open). Vercel cron injects this header automatically;
  // the same check gates the manual on-demand trigger.
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const summary = await runPass();
    return NextResponse.json({ ok: true, ...summary });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}
