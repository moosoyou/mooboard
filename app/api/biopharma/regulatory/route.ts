import { NextResponse } from "next/server";
import { createSupabaseRegulatoryStore } from "@/lib/biopharma/regulatoryStore.supabase";
import type { RegulatorySeverity } from "@/lib/biopharma/regulatoryTypes";

/**
 * Open read of the cron-banked regulatory events. Deliberately OPEN (public
 * decisions, no personal data) — so the bounds are SERVER-FIXED and not
 * client-overridable beyond the window/severity filters below: a hard row cap
 * and a fixed max window. The service_role key never leaves the server.
 *
 * `?window=30d|90d` (default 30d), `?severity=high,medium` (default all).
 * Empty bank → `{ events: [] }` — the client distinguishes "no decisions" from
 * "couldn't check" via the sibling `/meta` route, never from this payload.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

const ROW_CAP = 200;
const WINDOWS: Record<string, number> = { "30d": 30, "90d": 90 };
const SEVERITIES: RegulatorySeverity[] = ["high", "medium", "low"];

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const windowDays = WINDOWS[params.get("window") ?? "30d"] ?? 30;
  const severityParam = params.get("severity");
  const severities = severityParam
    ? (severityParam.split(",").filter((s): s is RegulatorySeverity => SEVERITIES.includes(s as RegulatorySeverity)))
    : undefined;

  const since = new Date(Date.now() - windowDays * 86_400_000).toISOString().slice(0, 10);
  const store = createSupabaseRegulatoryStore();
  try {
    const events = await store.listEvents({ sinceDate: since, severities, limit: ROW_CAP });
    return NextResponse.json(
      { events },
      { headers: { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600" } },
    );
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
