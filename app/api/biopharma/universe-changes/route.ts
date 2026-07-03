import { NextResponse } from "next/server";
import { createSupabaseSnapshotStore } from "@/lib/biopharma/snapshotStore.supabase";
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

export async function GET() {
  const store = createSupabaseSnapshotStore();
  try {
    const changes = await store.listChanges({ severities: SEVERITY_FLOOR, limit: ROW_CAP });
    if (changes.length === 0) return NextResponse.json({ changes: [] });
    // Attach covered ticker(s) per change (many-to-many; empty when the cron
    // hasn't mapped that NCT yet — the UI renders "—", never a fake symbol).
    const nctIds = [...new Set(changes.map((c) => c.nctId))];
    const tickers = await store.getNctTickers(nctIds);
    const enriched: UniverseChange[] = changes.map((c) => ({ ...c, symbols: tickers[c.nctId] ?? [] }));
    return NextResponse.json({ changes: enriched });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
