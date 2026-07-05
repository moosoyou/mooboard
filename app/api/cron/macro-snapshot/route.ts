import { NextResponse } from "next/server";
import { getQuotes } from "@/lib/providers";
import { createMacroStore } from "@/lib/macro/macroStore.supabase";
import { buildMacroSnapshot, MACRO_SERIES } from "@/lib/macro/macroSnapshot";
import { diffMacro } from "@/lib/macro/macroDiff";

/**
 * Daily macro-regime snapshot cron (post-US-close). Mirrors the trial-snapshot
 * cron's pattern for a single GLOBAL state: read the vitals off the existing
 * quote path, build the day's bucketed snapshot, diff it against the last banked
 * one (bucket flips only — never raw prices), append the changes, and bank the
 * snapshot. Cold start (no prior) = a baseline snapshot with zero changes.
 *
 * Trigger: Vercel cron (GET, `Authorization: Bearer $CRON_SECRET`, weekdays
 * 21:00 UTC ≈ after the US close). Writes fail loud if Supabase is unconfigured.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const store = createMacroStore();
    const quotes = await getQuotes([...MACRO_SERIES]);
    const prev = await store.getLatestSnapshot();
    const snapshot = buildMacroSnapshot(quotes, prev, new Date().toISOString());
    // Incomplete quote set → skip honestly (don't bank a fabricated state).
    if (!snapshot) {
      return NextResponse.json({ ok: true, skipped: "incomplete-quotes" });
    }

    const changes = diffMacro(prev, snapshot);
    // Bank the snapshot FIRST: if the append then fails, the next run diffs
    // new-vs-new (0 changes) — a silent under-count at worst. The reverse order
    // would re-diff a stale prev and append DUPLICATE change rows (macro_changes
    // is a plain insert with an auto id — no dedup).
    await store.putMacroSnapshot(snapshot); // fails loud if unconfigured
    await store.appendMacroChanges(changes); // no-op on []

    return NextResponse.json({
      ok: true,
      coldStart: !prev,
      regime: snapshot.regime,
      vixBand: snapshot.vixBand,
      rateDirection: snapshot.rateDirection,
      changes: changes.length,
    });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}
