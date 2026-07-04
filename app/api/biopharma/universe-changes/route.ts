import { NextResponse } from "next/server";
import { createSupabaseSnapshotStore } from "@/lib/biopharma/snapshotStore.supabase";
import { keepUniverseChange } from "@/lib/biopharma/activeFilter";
import type { UniverseChange } from "@/components/biopharma/trialChange/changeFormat";

// Node runtime: the Supabase store is server-only (service_role) and must not
// land on the edge/client.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

/**
 * Open, capped, severity-floored read of the cron-banked `trial_changes` across
 * the WHOLE covered universe (not just pinned trials), each change joined to the
 * covered ticker(s) it's surfaced under via `nct_ticker`.
 *
 * SECURITY / SHAPE: unlike the pinned `trial-changes` route (which only returns
 * rows for NCT ids the caller explicitly named), this is deliberately an OPEN
 * read — so the bounds are SERVER-FIXED and NOT client-overridable: a severity
 * floor (high+medium only) and a hard row cap. There are no request params to
 * widen it. The service_role key never leaves the server.
 */
const SEVERITY_FLOOR: ("high" | "medium")[] = ["high", "medium"];
const ROW_CAP = 100;
// Over-fetch before filtering so the page fills with ROW_CAP real active-trial
// changes rather than "whatever survived the first ROW_CAP". Bounded so the read
// stays cheap even when already-terminal-trial noise is heavy.
const FETCH_WINDOW = 300;

export async function GET() {
  const store = createSupabaseSnapshotStore();
  try {
    const changes = await store.listChanges({ severities: SEVERITY_FLOOR, limit: FETCH_WINDOW });
    if (changes.length === 0) return NextResponse.json({ changes: [] });
    const nctIds = [...new Set(changes.map((c) => c.nctId))];

    // Active-only filter, applied BEFORE the row cap: hide admin-edit noise on
    // already-terminal trials, but KEEP the transition that halted/completed
    // them. "Currently terminal" = each NCT's latest banked snapshot
    // overallStatus, joined here at read time — the diff core and stored
    // snapshots are untouched. Server-fixed, no client override. Filter over the
    // FETCH_WINDOW, THEN slice to ROW_CAP so the page fills with real changes.
    const statuses = await store.getStatuses(nctIds);
    const active = changes.filter((c) => keepUniverseChange(c, statuses[c.nctId])).slice(0, ROW_CAP);
    if (active.length === 0) return NextResponse.json({ changes: [] });

    // Attach covered ticker(s) + a lead-sponsor fallback per surviving change.
    // Ticker(s) come from nct_ticker (many-to-many); sponsor from nct_sponsor
    // (one per NCT). The feed renders ticker → sponsor (greyed) → "—". Both empty
    // when the cron/backfill hasn't reached that NCT yet — never a fake value.
    const keptNctIds = [...new Set(active.map((c) => c.nctId))];
    const [tickers, sponsors] = await Promise.all([
      store.getNctTickers(keptNctIds),
      store.getSponsors(keptNctIds),
    ]);
    const enriched: UniverseChange[] = active.map((c) => ({
      ...c,
      symbols: tickers[c.nctId] ?? [],
      sponsor: sponsors[c.nctId] ?? null,
    }));
    return NextResponse.json({ changes: enriched });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
