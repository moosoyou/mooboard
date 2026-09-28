import { NextRequest, NextResponse } from "next/server";
import { PRESETS } from "@/lib/presets";
import { getPipelineResult } from "@/lib/biopharma/pipeline";
import { flattenPipeline } from "@/lib/biopharma/pipelineDiff";
import { planCapture, type PagedEra } from "@/lib/biopharma/pipelineCapture";
import {
  appendChanges,
  getLatestPrograms,
  getPagedEra,
  putPrograms,
  putRun,
} from "@/lib/biopharma/pipelineStore.supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Wall-clock budget for the whole run. Banks incrementally, so a slow symbol
 *  costs the ones after it a day, not the whole run its data. */
const RUN_BUDGET_MS = 240_000;

/** Local calendar date in Asia/Seoul — the operator's day, matching every other
 *  banked lane. */
function captureDate(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
}

/** Every biopharma preset, unioned — the same universe the ChEMBL sync scans. */
function universe(): string[] {
  const out = new Set<string>();
  for (const p of PRESETS) if (p.class === "biopharma") for (const s of p.symbols) out.add(s);
  return [...out];
}

/**
 * Daily pipeline-snapshot cron.
 *
 * For every company in the covered universe: read the live pipeline (the same
 * call the Pipeline tab makes — CT.gov trials aggregated to asset x indication x
 * phase), bank the matrix as raw rows, and diff it against the most recent
 * capture from an earlier day. What moved is appended as changes.
 *
 * Bank the SNAPSHOT before the CHANGES: if the second write fails, the next run
 * diffs new-vs-new and under-counts by one day at worst. The other order would
 * re-diff a stale prior and append the same changes twice.
 *
 * What is NOT banked, deliberately:
 *   failed     — CT.gov didn't answer; nothing to compare, nothing to store.
 *   truncated  — the reader hit its page/time cap with pages outstanding. A
 *                partial matrix; the prior capture stands (pipelineCapture.ts).
 *   empty      — zero programs for a large-cap is a partial read until proven
 *                otherwise; banking it would make tomorrow's real read look
 *                like an entire pipeline appearing overnight.
 *   collapsed  — under half of yesterday's programs on a sizeable pipeline
 *                (see diffPipeline). The prior capture stands.
 * And what is banked but NOT diffed:
 *   rebaseline — the prior capture isn't a like-for-like base (a legacy
 *                single-page read of a sponsor over 200 trials, or a sponsor
 *                whose query was corrected). Today's read becomes the base.
 *   reparse    — the prior capture predates the combination-product parser
 *                fix, so it names this sponsor's assets differently. Today's
 *                read becomes the base; earlier changes stay in the feed.
 * Each is recorded in pipeline_run so the UI can tell "no change" from "not
 * read", and `?dry=1` runs the whole thing without writing.
 *
 * Budget: 50 symbols, run sequentially. Measured 57-119s/run (median 67s,
 * first-to-last pipeline_run row) with the legacy single-page reader over
 * 09-04..09-27. The paged reader is smaller and faster per sponsor (see
 * pipeline.ts): all 50 symbols through it took 37s on 2026-09-28 (live CT.gov,
 * no store writes), every one in a single page. Worst case is still bounded —
 * no symbol starts after RUN_BUDGET_MS, and one symbol is at most the read cap
 * (15s) plus target resolution (8s) — so RUN_BUDGET_MS is unchanged.
 */
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const dry = req.nextUrl.searchParams.get("dry") === "1";
  const only = req.nextUrl.searchParams.get("symbols");
  const startedAt = Date.now();
  const date = captureDate();
  const detectedAt = new Date().toISOString();
  const symbols = only ? only.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean) : universe();

  const summary: Record<string, unknown>[] = [];
  let banked = 0;
  let changed = 0;

  // When the paged reader took over, read once per run. Loud on failure: a
  // guessed "not yet" would re-baseline sponsors already on the new base and
  // swallow a day of their movement.
  let era: PagedEra;
  try {
    era = await getPagedEra();
  } catch (e) {
    if (!dry) return NextResponse.json({ ok: false, error: `paged-era read failed: ${String(e)}` }, { status: 500 });
    era = { since: null, rebaselined: new Map() };
  }

  for (const symbol of symbols) {
    if (Date.now() - startedAt > RUN_BUDGET_MS) {
      summary.push({ symbol, status: "skipped", reason: "run budget" });
      continue;
    }
    try {
      const { pipeline, failed } = await getPipelineResult(symbol);
      if (failed) {
        summary.push({ symbol, status: "error", error: "pipeline read failed" });
        if (!dry) await putRun({ symbol, captureDate: date, status: "error", programs: 0, changes: 0, error: "pipeline read failed" });
        continue;
      }
      const next = pipeline ? flattenPipeline(symbol, pipeline) : [];
      const coverage = pipeline?.coverage ?? null;
      // A truncated or empty read never reaches the diff, so it needs no prior.
      const needsPrior = !coverage?.truncated && next.length > 0;
      const prior = !needsPrior
        ? null
        : dry
          ? await getLatestPrograms(symbol, date).catch(() => null)
          : await getLatestPrograms(symbol, date);
      const plan = planCapture({ symbol, next, coverage, prior, era });
      const read = coverage ? { read: coverage.read, total: coverage.total } : {};

      if (!plan.bank) {
        summary.push({
          symbol,
          status: plan.status,
          programs: next.length,
          ...(prior ? { prior: prior.rows.length } : {}),
          ...read,
        });
        if (!dry) {
          await putRun({
            symbol,
            captureDate: date,
            status: plan.status,
            programs: plan.status === "empty" ? 0 : next.length,
            changes: 0,
            ...(plan.note ? { error: plan.note } : {}),
          });
        }
        continue;
      }

      if (!dry) {
        await putPrograms(symbol, date, next);
        await appendChanges(plan.changes, date, detectedAt);
        await putRun({
          symbol,
          captureDate: date,
          status: plan.status,
          programs: next.length,
          changes: plan.changes.length,
          ...(plan.note ? { error: plan.note } : {}),
        });
      }
      banked += 1;
      changed += plan.changes.length;
      summary.push({
        symbol,
        status: plan.status,
        programs: next.length,
        prior: prior?.captureDate ?? null,
        changes: plan.changes.length,
        high: plan.changes.filter((c) => c.severity === "high").length,
        ...read,
      });
    } catch (e) {
      // One bad symbol must not take the run down: record it and move on.
      summary.push({ symbol, status: "error", error: String(e).slice(0, 200) });
      if (!dry) await putRun({ symbol, captureDate: date, status: "error", programs: 0, changes: 0, error: String(e).slice(0, 500) }).catch(() => undefined);
    }
  }

  return NextResponse.json({
    ok: true,
    dry,
    date,
    symbols: symbols.length,
    banked,
    changes: changed,
    elapsedMs: Date.now() - startedAt,
    summary,
  });
}
