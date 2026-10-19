import { NextRequest, NextResponse } from "next/server";
import { KG_CALL_BUDGET_MS, runImportRefresh, scheduledJpYears, scheduledUsYears } from "@/lib/kbeauty/importRefresh";
import { importTablesReady, supabaseImportStore } from "@/lib/kbeauty/importStore.supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/**
 * Japan's listing and file (~1.3 MB), the Comext answer (~1 MB, ~2 MB with weight; ~15 s) and two to four Census answers
 * (~70 kB each), with weight two to four more at HS10 (~300 kB each), 2 s apart per host; 300 s is margin. The worst case is
 * one 90 s timeout per source (each source stops at its first): 270 s, and an HS10 timeout, or a US call after one, would add
 * 90 s more — so no US call, HS4 or HS10, starts once the run has used KG_CALL_BUDGET_MS (190 s): the last one started, its 2 s
 * gap included, ends by about 282 s, leaving ~18 s for the year's writes. A year whose HS4 call was made keeps its values, with its stored weight where a value is unchanged, and is read next run.
 * Australia's run (?source=nfdh) is a run of its own: two small calls, and — only when the NFDH entry is new — the ABS API's
 * call for the total check (ABS_API_TIMEOUT_MS, 30 s) and one ~450 MB stream, inflated as it arrives, allowed
 * NFDH_STREAM_TIMEOUT_MS (180 s; the two small calls 20 s each): 252 s at worst, so the writes and the run row still fit in
 * the 300 s.
 */
export const maxDuration = 300;

/**
 * Import-share refresh — Japan (e-Stat) and the EU-27 (Comext), keyless, and
 * the US (the Census Bureau's API, with CENSUS_API_KEY); and, in a run of its
 * own (?source=nfdh, half an hour later — vercel.json), Australia (the ABS's
 * monthly import file on the National Freight Data Hub, keyless).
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
 * 2 calls a run, about 10 a month. The US: one Census call for last year and
 * one for this year (the Census Bureau publishes a month on its monthly trade
 * release day, about five weeks after the month), and in June and July two
 * more, for the three years its annual revision recompiles
 * (scheduledUsYears): 2 calls a run, 4 in June and July.
 *
 * WEIGHT ONCE THE STORE HAS ITS kg COLUMN (scripts/kbeauty-imports-koreas-share.sql).
 * Until then a run is exactly what it was: the same calls, values only. After
 * it, Japan's weight comes from the same file and the EU-27's from the same
 * Comext call (two indicators), and the US's from one more call per year, at
 * HS10 — 4 Census calls a run, 8 in June and July, far inside the key's 500 a
 * day (importRefresh.ts). The weight never holds up a value: a US month whose
 * HS10 figures do not add up to its HS4 values is written with no weight, and
 * one the HS10 answer lacks keeps its stored weight where its value is
 * unchanged (a changed value is written with none) — `partial` (200); an
 * HS10 answer in a layout the parser does not know, or with no month while the
 * HS4 call has some, is `layout_changed` (502) whatever else the run wrote,
 * and every year's values are still written, each row keeping its stored
 * weight where its value is unchanged. Japan's file with a 3304 line in
 * another unit is the same: values written, 502. But Japan's weight and the
 * EU-27's come in the same file or answer as their values, so one with no
 * weight in it at all — no Quantity2 columns in Japan's file, no quantity
 * indicator in Comext's answer — is a change to the whole file: 502 with
 * nothing written, the last bank kept, as for any other layout change.
 *
 * A JAPANESE FILE IS READ ONCE WITH ITS WEIGHT. A run with weight skips only
 * a file tagged "…+kg" (importRefresh.ts), so a file banked by a value-only
 * run is downloaded once more and its weight filled in.
 *
 * AUSTRALIA, ?source=nfdh: the monthly NFDH file only — its ZIP directory
 * (a HEAD and one ~66 kB byte range), and the entry itself only when its date
 * and CRC-32 are not the ones stored (the file is replaced whole at each
 * update, last on 7 Jul 2026), after one call to the ABS's own API, keyless,
 * whose totals the file's must meet month by month before anything is written
 * (importRefresh.ts): 2 calls a run, 4 when it is new. A file that fails the
 * check, or whose link answers 404 or 410, is `layout_changed` (502). A new
 * file's months past importRules.AU_TABLE92_CHECKED_THROUGH are stored but not
 * shown until Table 92 is checked for them (the run row's note names them).
 * Its quarterly history is frozen, is loaded only by the backfill (--only au
 * --part quarterly) and is not shown (importRules.AU_QUARTERS_SHIPPED). A run of
 * its own because the new entry's stream (~450 MB, ~4.4 GB inflated) needs
 * the time Japan, the EU-27 and the US already use. Before
 * scripts/kbeauty-imports-koreas-share.sql the store refuses Australia's rows
 * and it is `not_configured`, as the US before its SQL.
 *
 * THE US IS OPTIONAL UNTIL IT IS SET UP. Without CENSUS_API_KEY the US is
 * reported `not_configured` and not called; before
 * scripts/kbeauty-imports-us.sql its first refused write stops it the same
 * way. Neither writes a US run row, turns the cron red, or touches Japan or
 * the EU-27 (importRefresh.ts).
 *
 * NOT CONFIGURED IS AN HONEST STATE, NOT AN ERROR: until
 * scripts/kbeauty-imports.sql has been run the tables do not exist, and the run
 * answers 200 'not_configured' WITHOUT calling any source — a merge that
 * lands before the SQL must not turn the cron red, nor fetch what it cannot
 * bank. Any other store failure is a 500.
 *
 * A SOURCE THAT CANNOT BE REACHED IS RECORDED, NOT THROWN: DNS, a reset, a
 * refused connection or the timeout is that source's `error` in its own run
 * row, with the reason, and the other sources still run (importRefresh.ts).
 * The answer is always this JSON, never a bare 500.
 *
 * Status codes: 200 for a run that did its job (up to date and partial
 * included, and a source unreachable while another was read — the run row
 * names what failed); 502 when no source that was tried could be read (a
 * source that is not set up — the US without its key or SQL — is not tried;
 * nothing new could be recorded; each run row says why), or when a source's file no longer has
 * the layout its parser knows (`layout_changed`: the last bank is kept, and
 * the cron goes red so a maintainer looks — the US's weight call at HS10
 * included: an answer its parser does not know, or none while the value call
 * has months, turns the US run `layout_changed` even when the run wrote
 * values, which keep their stored weight where unchanged), or when the Census API refuses
 * the key or the query (`refused`: the Invalid Key page, an HTTP 400
 * "error: unknown variable" — the same answer would come next week, so the
 * cron goes red rather than leave the US block quietly stale); 500 when the
 * store could not bank or log.
 *
 * ?dry=1 reads and compares but writes nothing, not even a run row.
 */
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const dry = req.nextUrl.searchParams.get("dry") === "1";
  const source = req.nextUrl.searchParams.get("source");
  if (source !== null && source !== "nfdh") return NextResponse.json({ error: `unknown source "${source}" (only nfdh runs on its own)` }, { status: 400 });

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
    summary = await runImportRefresh(
      source === "nfdh"
        ? { store: supabaseImportStore, jpYears: [], eu: false, au: true, dry, log: (line) => console.log(`[kbeauty-imports nfdh] ${line}`) }
        : {
            store: supabaseImportStore,
            jpYears: scheduledJpYears(new Date()),
            eu: true,
            usYears: scheduledUsYears(new Date()),
            censusKey: process.env.CENSUS_API_KEY || undefined,
            kgBudgetMs: KG_CALL_BUDGET_MS,
            dry,
            log: (line) => console.log(`[kbeauty-imports] ${line}`),
          },
    );
  } catch (e) {
    // The refresh records every source failure itself; reaching here is a bug — still a JSON answer.
    return NextResponse.json({ ok: false, dry, status: "error", note: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }

  // A source that is not set up (the US without its key or SQL) was never read: it neither counts as read nor as failed.
  const tried = summary.sources.filter((s) => s.status !== "not_configured");
  const unread = tried.length > 0 && tried.every((s) => s.status === "error" || s.status === "throttled");
  // A lasting failure a maintainer must fix: a layout the parser does not know, or a key or query the Census API refuses.
  const changed = summary.sources.some((s) => s.status === "layout_changed" || s.status === "refused");
  const status = summary.storeError ? 500 : unread || changed ? 502 : 200;
  return NextResponse.json({ ok: status === 200, ...summary }, { status });
}
