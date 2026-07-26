import { NextRequest, NextResponse } from "next/server";
import { MARKETS, collectMarket } from "@/lib/kbeauty/collector";
import { putCapture, putRun } from "@/lib/kbeauty/shelfStore.supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Wall-clock budget. Ten upstream fetches plus writes; a slow marketplace must
 *  not starve the ones after it, so the run banks incrementally and returns a
 *  200 with a partial summary rather than a 504 that banks nothing. */
const RUN_BUDGET_MS = 100_000;
const FETCH_TIMEOUT_MS = 20_000;

/** Local calendar date in Asia/Seoul — the operator's timezone, so a "day" in
 *  the banked history matches the day they think they collected. */
function captureDate(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
}

/**
 * Daily Amazon shelf collector.
 *
 * Fetches the Top-100 ladder for each marketplace, validates it, and banks the
 * raw slots plus any newly-seen product detail. Per-marketplace isolation is
 * deliberate: one dark marketplace is recorded as an error row and the others
 * still bank, because a partial day of real data beats no day at all — and the
 * UI already renders an unread marketplace as unread rather than as empty.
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
  const dry = req.nextUrl.searchParams.get("dry") === "1";
  const startedAt = Date.now();
  const date = captureDate();
  const summary: Record<string, unknown>[] = [];
  let banked = 0;
  let dark = 0;

  try {
    for (const cfg of MARKETS) {
      if (Date.now() - startedAt > RUN_BUDGET_MS) {
        summary.push({ marketplace: cfg.marketplace, status: "skipped", reason: "run budget" });
        continue;
      }
      const result = await collectMarket(cfg, date, FETCH_TIMEOUT_MS);
      const titled = result.capture?.slots.filter((s) => s.title).length ?? 0;

      if (!result.capture) {
        dark += 1;
        summary.push({
          marketplace: cfg.marketplace, status: "error",
          error: result.error, attempts: result.attempts,
        });
        if (dry) continue;
        // Record the failure so the board can say "unread" with a date, rather
        // than silently showing yesterday as if it were today.
        await putRun({
          marketplace: cfg.marketplace, captureDate: date, status: "error",
          slots: 0, titled: 0, error: result.error,
        });
        continue;
      }

      if (dry) {
        summary.push({
          marketplace: cfg.marketplace, status: "ok",
          slots: result.capture.slots.length, titled, attempts: result.attempts,
        });
        continue;
      }

      // Per-marketplace isolation: a write failure here must not abort the
      // markets after it. A partial day of real data beats no day at all, and
      // the board already renders a missing market as unread rather than empty.
      try {
        await putCapture(result.capture);
        await putRun({
          marketplace: cfg.marketplace, captureDate: date, status: "ok",
          slots: result.capture.slots.length, titled,
        });
        banked += 1;
        summary.push({
          marketplace: cfg.marketplace, status: "ok",
          slots: result.capture.slots.length, titled, attempts: result.attempts,
        });
      } catch (e) {
        dark += 1;
        summary.push({ marketplace: cfg.marketplace, status: "store_error", error: String(e) });
      }
    }

    return NextResponse.json({
      ok: true, dry, date, banked, dark,
      elapsedMs: Date.now() - startedAt,
      markets: summary,
    });
  } catch (e) {
    // Fail loud — a store misconfiguration (the grants gotcha) must be a 500 in
    // the logs, not a green run that banked nothing.
    return NextResponse.json(
      { error: String(e), date, banked, dark, markets: summary },
      { status: 500 },
    );
  }
}
