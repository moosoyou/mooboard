import { NextResponse } from "next/server";
import { createSupabaseRegulatoryStore } from "@/lib/biopharma/regulatoryStore.supabase";
import type { RegulatoryResponse, RegulatorySeverity } from "@/lib/biopharma/regulatoryTypes";
import { isRegulatoryWindowTruncated, resolveRegulatoryWindow } from "@/lib/biopharma/regulatoryWindow";

/**
 * Open read of the cron-banked regulatory events. Deliberately OPEN (public
 * decisions, no personal data) — so the bounds are SERVER-FIXED and not
 * client-overridable beyond the window/severity filters below: a per-window
 * row cap and a fixed max window (see `regulatoryWindow.ts` for how the caps
 * were sized). The service_role key never leaves the server.
 *
 * `?window=30d|90d` (default 30d), `?severity=high,medium` (default all).
 * Response: `{ events, truncated, total }` — `truncated` is true only when the
 * window held more rows than the cap let through, so the panel can say so
 * instead of presenting a clipped window as complete.
 * Empty bank → `events: []` — the client distinguishes "no decisions" from
 * "couldn't check" via the sibling `/meta` route, never from this payload. A
 * FAILED read is an uncached 500 (the panel's "Couldn't check"), never an
 * empty window the CDN would then serve as "no decisions".
 *
 * Caching: 15 min at the CDN (per URL, so 30d and 90d cache separately) against
 * a bank the cron refreshes every 6h. The full 90d window is ~115 KB of JSON /
 * ~14 KB gzipped at today's 283 rows; the cap bounds it at ~370 KB raw.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

const SEVERITIES: RegulatorySeverity[] = ["high", "medium", "low"];

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const { days, cap } = resolveRegulatoryWindow(params.get("window"));
  const severityParam = params.get("severity");
  const severities = severityParam
    ? (severityParam.split(",").filter((s): s is RegulatorySeverity => SEVERITIES.includes(s as RegulatorySeverity)))
    : undefined;

  const since = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
  const store = createSupabaseRegulatoryStore();
  try {
    const { events, total } = await store.listEvents({ sinceDate: since, severities, limit: cap });
    const body: RegulatoryResponse = {
      events,
      truncated: isRegulatoryWindowTruncated(events.length, total, cap),
      total,
    };
    return NextResponse.json(body, {
      headers: { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600" },
    });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
