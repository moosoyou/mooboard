import { NextRequest, NextResponse } from "next/server";
import { PRESETS } from "@/lib/presets";
import { getPipelineResult } from "@/lib/biopharma/pipeline";
import { diffPipeline, flattenPipeline } from "@/lib/biopharma/pipelineDiff";
import { appendChanges, getLatestPrograms, putPrograms, putRun } from "@/lib/biopharma/pipelineStore.supabase";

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
 *   empty      — zero programs for a large-cap is a partial read until proven
 *                otherwise; banking it would make tomorrow's real read look
 *                like an entire pipeline appearing overnight.
 *   collapsed  — under half of yesterday's programs on a sizeable pipeline
 *                (see diffPipeline). The prior capture stands.
 * Each is recorded in pipeline_run so the UI can tell "no change" from "not
 * read", and `?dry=1` runs the whole thing without writing.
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
      if (next.length === 0) {
        summary.push({ symbol, status: "empty" });
        if (!dry) await putRun({ symbol, captureDate: date, status: "empty", programs: 0, changes: 0 });
        continue;
      }

      const prior = dry ? await getLatestPrograms(symbol, date).catch(() => null) : await getLatestPrograms(symbol, date);
      const diff = diffPipeline(symbol, prior?.rows ?? null, next);

      if (diff.collapsed) {
        const err = `collapsed: ${next.length} programs vs ${prior?.rows.length ?? 0} prior — not banked`;
        summary.push({ symbol, status: "collapsed", programs: next.length, prior: prior?.rows.length ?? 0 });
        if (!dry) await putRun({ symbol, captureDate: date, status: "collapsed", programs: next.length, changes: 0, error: err });
        continue;
      }

      if (!dry) {
        await putPrograms(symbol, date, next);
        await appendChanges(diff.changes, date, detectedAt);
        await putRun({
          symbol,
          captureDate: date,
          status: diff.baseline ? "baseline" : "ok",
          programs: next.length,
          changes: diff.changes.length,
        });
      }
      banked += 1;
      changed += diff.changes.length;
      summary.push({
        symbol,
        status: diff.baseline ? "baseline" : "ok",
        programs: next.length,
        prior: prior?.captureDate ?? null,
        changes: diff.changes.length,
        high: diff.changes.filter((c) => c.severity === "high").length,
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
