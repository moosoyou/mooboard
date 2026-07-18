import { NextResponse } from "next/server";
import { createSupabaseRegulatoryStore } from "@/lib/biopharma/regulatoryStore.supabase";

/**
 * Freshness meta for the regulatory bank: the latest ingestion run per source
 * (fda_drugsfda / fda_press / ema_news). The Regulatory tab derives its honest
 * "checked Xh ago" / "couldn't check since {date}" states from this — a
 * missing or error run is surfaced as-is, never smoothed over.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function GET() {
  const store = createSupabaseRegulatoryStore();
  try {
    const sources = await store.listLatestRuns(1);
    return NextResponse.json(
      { sources },
      { headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1800" } },
    );
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
