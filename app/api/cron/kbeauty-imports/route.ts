import { NextRequest, NextResponse } from "next/server";
import { runImportRefresh, scheduledJpYears } from "@/lib/kbeauty/importRefresh";
import { importTablesReady, supabaseImportStore } from "@/lib/kbeauty/importStore.supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Japan's listing and file (~1.3 MB) and the Comext answer (~1 MB, ~15 s) at 2 s apart; 300 s is margin. */
export const maxDuration = 300;

/**
 * Import-share refresh — Japan (e-Stat) and the EU-27 (Comext), keyless.
 *
 * Runs at 12:00 UTC (21:00 KST) on the 1st, 8th, 15th and 22nd (vercel.json):
 * weekly. Japan's file for a month appears on e-Stat near the end of the next
 * month, so the 1st picks it up (the 8th if it slips). Comext publishes around
 * the middle of the month (the 2026-10-07 answer: 15 Sep, 11:00): the 15th's
 * run takes a release by then, and the 22nd's one from the 16th to the 21st —
 * so a mid-month release waits a week at most, never until the 1st. Each run
 * reads Japan's listing for this year (and last year in January–March and
 * November, when its final and revised files appear), downloads a file only
 * when the listing names one not yet banked, and makes one Comext call: about
 * 2 calls a run, about 10 a month.
 *
 * NOT CONFIGURED IS AN HONEST STATE, NOT AN ERROR: until
 * scripts/kbeauty-imports.sql has been run the tables do not exist, and the run
 * answers 200 'not_configured' WITHOUT calling either source — a merge that
 * lands before the SQL must not turn the cron red, nor fetch what it cannot
 * bank. Any other store failure is a 500.
 *
 * A SOURCE THAT CANNOT BE REACHED IS RECORDED, NOT THROWN: DNS, a reset, a
 * refused connection or the timeout is that source's `error` in its own run
 * row, with the reason, and the other source still runs (importRefresh.ts).
 * The answer is always this JSON, never a bare 500.
 *
 * Status codes: 200 for a run that did its job (up to date and partial
 * included, and one source unreachable while the other was read — the run row
 * names what failed); 502 when neither source could be read (nothing new could
 * be recorded; each run row says why), or when a source's file no longer has
 * the layout its parser knows (`layout_changed`: the last bank is kept, and
 * the cron goes red so a maintainer looks); 500 when the store could not bank
 * or log.
 *
 * ?dry=1 reads and compares but writes nothing, not even a run row.
 */
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const dry = req.nextUrl.searchParams.get("dry") === "1";

  let ready: boolean;
  try {
    ready = await importTablesReady();
  } catch (e) {
    return NextResponse.json({ ok: false, status: "error", note: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
  if (!ready) {
    return NextResponse.json({ ok: true, status: "not_configured", note: "import tables not provisioned (run scripts/kbeauty-imports.sql) — no source was called" });
  }

  let summary: Awaited<ReturnType<typeof runImportRefresh>>;
  try {
    summary = await runImportRefresh({
      store: supabaseImportStore,
      jpYears: scheduledJpYears(new Date()),
      eu: true,
      dry,
      log: (line) => console.log(`[kbeauty-imports] ${line}`),
    });
  } catch (e) {
    // The refresh records every source failure itself; reaching here is a bug — still a JSON answer.
    return NextResponse.json({ ok: false, dry, status: "error", note: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }

  const unread = summary.sources.length > 0 && summary.sources.every((s) => s.status === "error" || s.status === "throttled");
  const changed = summary.sources.some((s) => s.status === "layout_changed");
  const status = summary.storeError ? 500 : unread || changed ? 502 : 200;
  return NextResponse.json({ ok: status === 200, ...summary }, { status });
}
