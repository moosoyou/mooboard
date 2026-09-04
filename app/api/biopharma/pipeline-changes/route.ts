import { NextRequest, NextResponse } from "next/server";
import { captureSummary, listChanges } from "@/lib/biopharma/pipelineStore.supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

/** Server-fixed bounds — no request parameter can widen them. */
const ROW_CAP = 200;
const MAX_SYMBOLS = 80;

/**
 * Banked pipeline changes — what moved in the asset x indication x phase matrix
 * between a company's two most recent captures.
 *
 * `?symbols=` narrows to a list (the user's universe); absent, it is the whole
 * covered universe. `?since=` (ISO) narrows by detection time, for "since you
 * last looked". Alongside the rows it returns per-symbol capture history, so a
 * silent symbol can be rendered honestly: never captured, captured once (no
 * prior to diff against), or captured twice and genuinely unchanged — three
 * states that must not share a rendering.
 */
export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("symbols") ?? "";
  const symbols = raw
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, MAX_SYMBOLS);
  const since = req.nextUrl.searchParams.get("since") ?? undefined;
  if (since && Number.isNaN(Date.parse(since))) {
    return NextResponse.json({ error: "since must be an ISO timestamp" }, { status: 400 });
  }

  try {
    const changes = await listChanges({
      symbols: symbols.length ? symbols : undefined,
      since,
      limit: ROW_CAP,
    });
    // Empty `symbols` = whole universe; the store reads capture history from the
    // run log, so a baseline day with zero changes still reports what was banked.
    const captures = await captureSummary(symbols);
    return NextResponse.json({ changes, captures, since: since ?? null, provisioned: true });
  } catch (e) {
    const msg = String(e);
    // The tables are created out-of-band (scripts/pipeline-tables.sql). Until
    // they exist, that is "not set up yet" — a distinct, calm state — rather
    // than a failure of something that was working.
    // Postgres says "relation … does not exist" (42P01); PostgREST's own wording
    // is "Could not find the table … in the schema cache". Either is "not set up".
    if (/does not exist|42P01|Could not find the table|schema cache/i.test(msg)) {
      return NextResponse.json({ changes: [], captures: {}, since: since ?? null, provisioned: false });
    }
    // Anything else: a store failure must never read as "no pipeline changes".
    return NextResponse.json({ error: `pipeline changes read failed: ${msg}` }, { status: 500 });
  }
}
