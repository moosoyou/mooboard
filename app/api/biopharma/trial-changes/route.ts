import { NextResponse } from "next/server";
import { createSupabaseSnapshotStore } from "@/lib/biopharma/snapshotStore.supabase";

// Node runtime: the Supabase store is server-only (service_role) and must not
// land on the edge/client.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

const NCT = /^NCT\d{8}$/;
const MAX_IDS = 100;

/**
 * Read-only, NCT-filtered view of the cron-banked `trial_changes`, so a client
 * that pins a trial can backfill the history the Supabase cron already recorded.
 *
 * SECURITY: the Supabase store uses the SERVICE_ROLE key, which BYPASSES RLS —
 * so THIS handler is the only access control. It validates every id against
 * ^NCT\d{8}$, drops anything else, and caps the list, so the endpoint can only
 * ever return change rows for well-formed NCT ids the caller named (never an
 * open read proxy over the table). The service_role key never leaves the server.
 */
export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("nct")?.trim();
  if (!raw) return NextResponse.json({ changes: [] });

  const nctIds = [...new Set(raw.split(",").map((s) => s.trim().toUpperCase()))]
    .filter((id) => NCT.test(id))
    .slice(0, MAX_IDS);
  if (!nctIds.length) return NextResponse.json({ changes: [] });

  try {
    const changes = await createSupabaseSnapshotStore().listChanges({ nctIds });
    return NextResponse.json({ changes });
  } catch (e) {
    // Surface failure via the HTTP status so the client shows "couldn't check"
    // rather than a false all-clear; body kept shape-stable for safety.
    return NextResponse.json({ error: String(e), changes: [] }, { status: 500 });
  }
}
