import { NextRequest, NextResponse } from "next/server";
import { enrichEvent } from "@/lib/biopharma/llm/enrich";
import type { BiopharmaEvent } from "@/lib/biopharma/types";

export const dynamic = "force-dynamic";
// Allow the on-demand LLM call (up to ~20s provider timeout) to finish before
// the platform kills the function. Clamped to the deployment plan's max.
export const maxDuration = 30;

/**
 * On-demand, source-grounded LLM enrichment for a SINGLE event (drawer open).
 * Server-only: the API key never reaches the client. Returns the deterministic
 * event unchanged when no provider is configured or anything fails.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const event = body?.event as BiopharmaEvent | undefined;
    if (!event || typeof event !== "object" || !event.id || !event.headline) {
      return NextResponse.json({ error: "Invalid event payload" }, { status: 400 });
    }
    const result = await enrichEvent(event);
    return NextResponse.json(result);
  } catch (e) {
    // Never surface enrichment errors as a hard failure to the user.
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
