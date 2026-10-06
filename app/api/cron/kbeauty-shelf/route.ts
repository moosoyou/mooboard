import { NextRequest, NextResponse } from "next/server";
import { LANE_DEADLINE_MS, MARKETS, collectMarket, refusalOf } from "@/lib/kbeauty/collector";
import { collectedSince, nodeByKey, nodesInBatch, type CollectionBatch, type ShelfNode } from "@/lib/kbeauty/nodes";
import {
  crossBatchApplies, crossBatchSkip, daysBefore, PAUSE_WINDOW_DAYS, pauseGuard, WESTERN_MARKETS, type RefusedAt0700,
} from "@/lib/kbeauty/shelfBatch";
import { laneRunsSince, putCapture, putRun, refusedMarkets } from "@/lib/kbeauty/shelfStore.supabase";
import { putRawPages } from "@/lib/kbeauty/rawStore.supabase";
import { trimBestsellerPage } from "@/lib/kbeauty/rawPage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Wall-clock budget for STARTING a lane. Every node × every marketplace × two
 * pages plus writes and snapshot uploads; a slow marketplace must not starve
 * the ones after it, so the run banks incrementally and returns a 200 with a
 * partial summary rather than a 504 that banks nothing. A lane the budget
 * turns away is recorded as "skipped: run budget", so a shortened run reads as
 * a shortened run rather than as markets that were never scheduled.
 *
 * SIZED FROM THE WORST CASE OF ONE LANE ADMITTED AT THE LAST MOMENT, counting
 * every round-trip rather than every call:
 *   collect   LANE_DEADLINE_MS                                    55 s
 *   putCapture  kb_slot + kb_asin + kb_asin_obs, 3 × 15 s         45 s
 *   putRun      1 × 15 s                                          15 s
 *   snapshots   skipped — by then elapsed already exceeds this     0 s
 * That is 150 + 115 = 265 s, inside HARD_STOP_MS and 35 s inside maxDuration.
 * 15 s is the Supabase client's own per-request ceiling. Reading a lane's
 * pages one after the other does not move it: LANE_DEADLINE_MS bounds the
 * lane however its pages are scheduled. It does make the typical lane longer,
 * which is why the 07:00 run no longer carries Japan's Makeup ladder — that
 * lane was the last one admitted, so it was the one a long run would starve.
 * Each batch is its own invocation and gets the whole budget, and the 07:20
 * run's two up-front kb_run reads (run concurrently, 15 s at worst) count
 * against it like everything else — so the sum above still holds for it. That
 * run is 13 lanes once the category lists are in: Japan's Makeup ladder (two
 * pages) and twelve category lists (page 1 only) — 14 requests, at most 3 a
 * marketplace, against the 07:00 run's 24.
 *
 * The two writes are deliberately NOT gated on the clock the way the snapshot
 * is. A ladder already fetched is data in hand; refusing to bank it because the
 * run is old would throw away the very thing the lane was for. The bound is
 * kept at admission instead, which is why this number is derived above rather
 * than asserted.
 */
const RUN_BUDGET_MS = 150_000;
/** Past this, nothing but the response is attempted — not even a skipped-lane
 *  run row, which on a stalled store could itself outlive the function. */
const HARD_STOP_MS = maxDuration * 1000 - 20_000;
const FETCH_TIMEOUT_MS = 20_000;

/** Local calendar date in Asia/Seoul — the operator's timezone, so a "day" in
 *  the banked history matches the day they think they collected. */
function captureDate(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
}

/**
 * Daily Amazon shelf collector, in two runs (`?batch=a` at 07:00 KST, the
 * default; `?batch=b` at 07:20 KST — see CollectionBatch in nodes.ts).
 *
 * For each browse node and each marketplace: fetch the Top-100 ladder, validate
 * it, bank the raw slots, the day's per-listing observations and any newly-seen
 * product detail, then store the pages that were read. Per-(node, marketplace)
 * isolation is deliberate: one dark lane is recorded as an error row and the
 * others still bank, because a partial day of real data beats no day at all —
 * and the UI renders an unread lane as unread rather than as empty.
 *
 * WRITE ORDER IS PRIORITY ORDER, AND EACH WRITE IS ISOLATED. The ladder first
 * (its failure is the lane's failure), then the run row, then the raw pages.
 * Once the ladder is banked the lane counts as banked whatever happens after:
 * a run-row or snapshot failure is named in the summary, never allowed to
 * relabel a banked ladder as a store error. The observation append inside
 * putCapture reports rather than throws for the same reason.
 *
 * FAIL LOUD WHEN NOTHING BANKED. Per-lane isolation must not turn a
 * misconfigured store into a green run: if no lane banked and at least one
 * failed in the store, the response is a 500 with the same summary.
 *
 * A REFUSAL STOPS THE LANE, and at 07:20 the lists that run adds. A lane
 * Amazon answered with its bot check is recorded as "bot_check p1"/
 * "bot_check p2" with the page kept whole; one it answered with a plain HTTP
 * 403, 429 or 503 as "stopped p1: HTTP 503". When the 07:20 run holds a list
 * it adds to the day (`crossBatchApplies`: the category lists), it reads the
 * day's 07:00 run rows and does not ask such a list in a marketplace refused
 * either way: each lane it would have read is recorded as skipped, with the
 * reason, so the day reads as not collected rather than as missing. A board
 * ladder — Japan's Makeup, first in the 07:20 run — is read whatever 07:00
 * met, as it was inside that run. A refusal met inside the 07:20 run — a bot
 * check, or a plain 403/429/503 — stops that market's later lists the same
 * way ("HTTP 503 earlier in the 07:20 KST run"). And the 07:20 run stands its
 * lists down whole while the 07:00 run's Western lanes bank under 90% of their
 * lane-days over a week (`pauseGuard`) — the lists, not Makeup: a Western
 * slump says nothing about Japan.
 *
 * A LIST IS NOT READ BEFORE ITS `since`: the declared first day of a category
 * list is also the day its collection begins, so its 14-day clock and its
 * banked history start together. Before it, the lane is reported as
 * not_started and nothing is asked or written.
 *
 * CATEGORY LISTS are banked like any lane, with two differences: their titles
 * stay out of the shared ASIN cache (see `putCapture`), and their pages are
 * banked trimmed (`trimBestsellerPage`) — a failed read's pages, bot checks
 * included, stay whole.
 *
 * Nothing derived is stored. Brand attribution and every roll-up happen at read
 * time against the live universe map, so adding a brand later retro-fits the
 * whole banked history instead of only tomorrow's.
 */
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  // ?dry=1 collects and reports WITHOUT writing. Two real uses: verifying the
  // parser against live markup before trusting a write, and probing from the
  // deploy's own IPs whether Amazon serves us at all — the answer differs
  // between a residential machine and Vercel's AWS ranges.
  // ?node=<key> restricts a run (dry or real) to one node, in that node's own
  // batch. ?batch=a|b picks the run; no ?batch and no ?node is the 07:00 run.
  const dry = req.nextUrl.searchParams.get("dry") === "1";
  const only = req.nextUrl.searchParams.get("node");
  const batchParam = req.nextUrl.searchParams.get("batch");
  if (batchParam != null && batchParam !== "a" && batchParam !== "b")
    return NextResponse.json({ error: `unknown batch: ${batchParam}` }, { status: 400 });
  const onlyNode = only ? nodeByKey(only) : undefined;
  if (only && !onlyNode) return NextResponse.json({ error: `unknown node: ${only}` }, { status: 400 });
  if (onlyNode && batchParam && onlyNode.batch !== batchParam)
    return NextResponse.json({ error: `node ${only} is read in batch ${onlyNode.batch}, not ${batchParam}` }, { status: 400 });
  const batch: CollectionBatch = onlyNode?.batch ?? (batchParam as CollectionBatch | null) ?? "a";
  const nodes = onlyNode ? [onlyNode] : nodesInBatch(batch);

  const startedAt = Date.now();
  const elapsed = () => Date.now() - startedAt;
  const date = captureDate();
  const summary: Record<string, unknown>[] = [];
  let banked = 0;
  let dark = 0;

  // A list the 07:20 run adds is not asked in a market Amazon refused at
  // 07:00 today (its bot check, or an HTTP 403/429/503) or refused either way
  // earlier in this run, and none is asked while the 07:00 run is
  // struggling. A read that fails leaves the question open, and an open
  // question is answered by not asking: every such list is skipped, with
  // that reason. Japan's Makeup ladder is a board ladder, not an added list:
  // none of this governs it, and a run with no added list asks none of it.
  let refused: RefusedAt0700 = new Map();
  let paused: string | null = null;
  let pauseRead: { banked: number; expected: number } | undefined;
  const refusedThisRun = new Map<string, string>();
  if (nodes.some((n) => crossBatchApplies(batch, n))) {
    const aNodes = nodesInBatch("a");
    const [checked, runs] = await Promise.allSettled([
      refusedMarkets(date, aNodes.map((n) => n.key)),
      laneRunsSince(aNodes.map((n) => n.key), [...WESTERN_MARKETS], daysBefore(date, PAUSE_WINDOW_DAYS - 1)),
    ]);
    refused = checked.status === "fulfilled" ? checked.value : { unreadable: String(checked.reason) };
    if (runs.status === "rejected") paused = `the 07:00 KST run's lane rows could not be read (${String(runs.reason)})`;
    else {
      const lanes = aNodes.flatMap((n) =>
        WESTERN_MARKETS.filter((m) => n.paths[m]).map((m) => ({ node: n.key, marketplace: m, since: n.since?.[m] })),
      );
      const g = pauseGuard(runs.value, lanes, date);
      paused = g.pause;
      pauseRead = { banked: g.banked, expected: g.expected };
    }
  }

  for (const node of nodes) {
    for (const cfg of MARKETS) {
      const lane = { node: node.key, marketplace: cfg.marketplace };
      if (!node.paths[cfg.marketplace]) {
        summary.push({ ...lane, status: "not_configured" });
        continue;
      }
      const since = collectedSince(node.key, cfg.marketplace);
      if (since && date < since) {
        summary.push({ ...lane, status: "not_started", since });
        continue;
      }
      const skip = (crossBatchApplies(batch, node) ? paused : null) ?? crossBatchSkip(batch, node, cfg.marketplace, refused, refusedThisRun);
      if (skip) {
        const row: Record<string, unknown> = { ...lane, status: "skipped", reason: skip };
        if (!dry && elapsed() < HARD_STOP_MS) {
          try {
            const { note } = await putRun({
              marketplace: cfg.marketplace, node: node.key, captureDate: date, status: "error",
              slots: 0, titled: 0, error: `skipped: ${skip}`,
            });
            if (note) row.runNote = note;
          } catch (e) {
            row.runError = String(e);
          }
        }
        summary.push(row);
        continue;
      }
      if (elapsed() > RUN_BUDGET_MS) {
        const row: Record<string, unknown> = { ...lane, status: "skipped", reason: "run budget" };
        // A skipped lane is still a fact about the day: record it so the
        // calendar can say "not read: run budget" instead of nothing — unless
        // even that write could outlive the function.
        if (!dry && elapsed() < HARD_STOP_MS) {
          try {
            const { note } = await putRun({
              marketplace: cfg.marketplace, node: node.key, captureDate: date, status: "error",
              slots: 0, titled: 0, error: "skipped: run budget",
            });
            if (note) row.runNote = note;
          } catch (e) {
            row.runError = String(e);
          }
        }
        summary.push(row);
        continue;
      }
      // Bound the lane by its own ceiling AND by what is left of the run, so a
      // market that will not answer cannot eat the markets queued behind it.
      const laneDeadline = Math.min(Date.now() + LANE_DEADLINE_MS, startedAt + HARD_STOP_MS);
      const result = await collectMarket(cfg, date, FETCH_TIMEOUT_MS, node, laneDeadline);
      // The lane's own verdict, read the way the 07:00 rows are read: a bot
      // check or a plain 403/429/503 ends this market's lists for the run.
      const refusal = refusalOf(result.error);
      if (refusal && !refusedThisRun.has(cfg.marketplace)) refusedThisRun.set(cfg.marketplace, refusal);
      const titled = result.capture?.slots.filter((s) => s.title).length ?? 0;

      if (!result.capture) {
        // Unconfigured lanes were turned away above, so a lane with no
        // attempts ran out of time before its first request: an error with
        // that reason, never "not configured".
        dark += 1;
        const row: Record<string, unknown> = {
          ...lane, status: result.botCheck != null ? "bot_check" : result.stopped ? "stopped" : "error", error: result.error, attempts: result.attempts,
        };
        if (dry) {
          summary.push(row);
          continue;
        }
        // Record the failure so the board can say "unread" with a reason,
        // rather than silently showing yesterday as if it were today.
        try {
          const { note } = await putRun({
            marketplace: cfg.marketplace, node: node.key, captureDate: date, status: "error",
            slots: 0, titled: 0, error: result.error,
          });
          if (note) row.runNote = note;
        } catch (e) {
          row.runError = String(e);
        }
        // Failed pages are the only evidence of why a day is a hole — a bot
        // check is banked whole, like every failed page.
        if (result.pages.length && elapsed() < RUN_BUDGET_MS) {
          try {
            row.snapshot = (await putRawPages(node.key, cfg.marketplace, date, result.pages, false)).stored;
          } catch (e) {
            row.snapshotError = String(e);
          }
        }
        summary.push(row);
        continue;
      }

      if (dry) {
        summary.push({ ...lane, status: "ok", slots: result.capture.slots.length, titled, attempts: result.attempts });
        continue;
      }

      // The ladder. Its failure is the lane's failure — and the only one.
      let obsError: string | undefined;
      try {
        ({ obsError } = await putCapture(result.capture, { cacheTitles: node.kind === "broad" }));
      } catch (e) {
        dark += 1;
        summary.push({ ...lane, status: "store_error", error: String(e) });
        continue;
      }
      banked += 1;
      const row: Record<string, unknown> = {
        ...lane, status: "ok", slots: result.capture.slots.length, titled, attempts: result.attempts,
      };
      if (obsError) row.obsError = obsError;
      // The run row and the snapshot: named if they fail, never fatal.
      try {
        const { note } = await putRun({
          marketplace: cfg.marketplace, node: node.key, captureDate: date, status: "ok",
          slots: result.capture.slots.length, titled,
        });
        if (note) row.runNote = note;
      } catch (e) {
        row.runError = String(e);
      }
      if (elapsed() < RUN_BUDGET_MS) {
        try {
          row.snapshot = (await putRawPages(node.key, cfg.marketplace, date, bankedPages(node, result.pages), true)).stored;
        } catch (e) {
          row.snapshotError = String(e);
        }
      } else {
        row.snapshotError = "skipped: run budget";
      }
      summary.push(row);
    }
  }

  const storeFailed = summary.some((r) => r.status === "store_error");
  const body = {
    ok: dry || banked > 0 || !storeFailed, dry, batch, date, banked, dark, elapsedMs: elapsed(),
    ...("unreadable" in refused ? { refusalReadError: refused.unreadable } : {}),
    ...(pauseRead ? { westernLaneDays0700: pauseRead } : {}),
    ...(paused ? { paused } : {}),
    lanes: summary,
  };
  // Fail loud — a store misconfiguration (the grants gotcha) must be a 500 in
  // the logs, not a green run that banked nothing.
  const status = !dry && banked === 0 && storeFailed ? 500 : 200;
  return NextResponse.json(body, { status });
}

/** The pages a banked capture stores: whole for a broad list, trimmed for a
 *  category list (see rawPage.ts). Only a banked capture's pages pass through
 *  here — a failed read's pages are always stored whole. */
function bankedPages(node: ShelfNode, pages: { page: number; html: string }[]): { page: number; html: string }[] {
  return node.kind === "category" ? pages.map((p) => ({ page: p.page, html: trimBestsellerPage(p.html) })) : pages;
}
