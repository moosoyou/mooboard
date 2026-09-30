import { NextRequest, NextResponse } from "next/server";
import { expectedLatest, monthLabel } from "@/lib/kbeauty/tradePeriods";
import { runTradeRefresh } from "@/lib/kbeauty/tradeRefresh";
import { DATA_GO_KR_ENV, KCS_API, serviceKey } from "@/lib/kbeauty/tradeSource";
import { putTradeRun, supabaseTradeStore } from "@/lib/kbeauty/tradeStore.supabase";
import { missingSchema } from "@/lib/kbeauty/storePaging";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Wall-clock budget for STARTING a call. One started is allowed to finish and
 * bank — an answer in hand is the thing the run is for — so the bound is kept
 * at admission and sized from the worst case of the last call admitted:
 *
 *   the call            3 attempts × 15 s timeout + 1 s + 3 s backoff      49 s
 *   closing flush       ≤ FLUSH_AT + concurrency × 144 rows ≈ 1,100 rows,
 *                       3 inserts of 500 × 15 s (the Supabase client cap)   45 s
 *   run row             1 × 15 s                                            15 s
 *
 * 180 + 109 = 289 s, inside maxDuration's 300. (144 rows is the largest single
 * answer: a 12-line heading × 12 months, in heading mode.)
 *
 * WHAT ONE RUN COVERS. Exact mode (until key-day checklist 3 is settled) asks
 * 34 lines × 60 partners × 2 windows ≈ 4,000 calls for a fresh month. Latency
 * from Vercel to apis.data.go.kr is unmeasured until key day; IF a call takes
 * ~0.5 s, `KCS_API.concurrency` 4 fits ~1,400 calls in the budget, and a new
 * month lands over two to three daily runs. The schedule (the 15th-28th)
 * leaves room for that, each run banks what it read, and a run that could not
 * finish is "partial" with the remainder counted. Heading mode, once verified,
 * needs ~700 calls: one run.
 */
const RUN_BUDGET_MS = 180_000;

/**
 * Korea Customs export refresh — the monthly cycle.
 *
 * Runs 10:10 KST daily on the 15th-28th (vercel.json). Each run probes whether
 * the month due on the 15th is out; if it is, re-reads the trailing 13 months
 * for every partner and line not yet banked for it (KCS re-states data through
 * the previous month every month; this run re-reads the trailing 13 months, so
 * those re-statements land as dated vintages — an older month's re-statement
 * is not re-read); if it is not, it finishes the previous month's cycle or records
 * "not yet published". After a month is fully banked, the remaining days of
 * the window cost two probe calls each.
 *
 * NO KEY IS AN HONEST STATE, NOT AN ERROR: until DATA_GO_KR_SERVICE_KEY exists
 * the run writes a `not_configured` run row and answers 200, so the tab can
 * say "waiting for the data.go.kr key" with a date on it. Without a key, trade
 * tables that do not exist yet are the same state (the read route agrees): a
 * merge that lands before scripts/kbeauty-trade.sql is run must not turn
 * fourteen cron days a month red. Any OTHER store failure stays a 500.
 *
 * Status codes: 200 for a run that did its job (including "not yet published"
 * and a partial run, whose failures are named in the body and the run row);
 * 502 when nothing could be read from KCS; 500 when the store could not bank
 * anything — the grants gotcha must be loud, not a green run.
 *
 * ?dry=1 reads and plans and calls the API but writes nothing (not even a run
 * row); ?max=N caps the calls, probes included — both for the key day.
 */
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const dry = req.nextUrl.searchParams.get("dry") === "1";
  const maxParam = Number(req.nextUrl.searchParams.get("max"));
  const maxCalls = Number.isFinite(maxParam) && maxParam > 0 ? Math.trunc(maxParam) : undefined;

  const key = serviceKey();
  if (!key) {
    const expected = expectedLatest(new Date());
    const note = `${DATA_GO_KR_ENV} is not set — the Exports feed is not connected; ${monthLabel(expected)} was not checked`;
    if (dry) return NextResponse.json({ ok: true, dry, status: "not_configured", note });
    try {
      await putTradeRun({
        status: "not_configured", expectedPeriod: expected, newestPeriod: null,
        requested: 0, ok: 0, failed: 0, failedKeys: [], inserted: 0, note,
      });
    } catch (e) {
      const runError = String(e);
      if (missingSchema(runError)) {
        return NextResponse.json({ ok: true, status: "not_configured", note: `${note}; trade tables not provisioned (run scripts/kbeauty-trade.sql)` });
      }
      // Nothing to bank and the store refused even the run row: that is a
      // misconfigured store, and it must be loud.
      return NextResponse.json({ ok: false, status: "not_configured", note, runError }, { status: 500 });
    }
    return NextResponse.json({ ok: true, status: "not_configured", note });
  }

  const summary = await runTradeRefresh({
    key,
    store: supabaseTradeStore,
    strategy: "refresh",
    budgetMs: RUN_BUDGET_MS,
    maxCalls,
    dry,
    concurrency: KCS_API.concurrency,
    log: (line) => console.log(`[kbeauty-trade] ${line}`),
  });

  const storeFailed = !!summary.storeError || !!summary.runError;
  const status = !dry && storeFailed && summary.inserted === 0 ? 500 : summary.status === "error" ? 502 : 200;
  // The run row keeps up to 200 failed keys; the response (read in the Vercel
  // log) keeps 50 and the count, so a total outage stays one screen long.
  const run = { ...summary, failedKeys: summary.failedKeys.slice(0, 50), failedKeysTotal: summary.failedKeys.length };
  return NextResponse.json({ ok: status === 200, dry, status: summary.status, run }, { status });
}
