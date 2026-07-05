import { NextResponse } from "next/server";
import { createMacroStore } from "@/lib/macro/macroStore.supabase";

// Node runtime: the macro store is server-only (service_role).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

const LIMIT = 50;

/**
 * Open, capped read of the banked macro-regime changes (bucket flips only) for
 * the home "Regime changes" tile. Server-fixed bounds, no client params. The
 * store degrades to [] when Supabase is unconfigured; the tile distinguishes a
 * failed load from a genuine "no changes".
 */
export async function GET() {
  try {
    const changes = await createMacroStore().listMacroChanges({ severities: ["high", "medium"], limit: LIMIT });
    return NextResponse.json({ changes });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
