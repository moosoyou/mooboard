import { NextRequest, NextResponse } from "next/server";
import { getShortReads } from "@/lib/equity/shortBatch";
import { rankConcentration } from "@/lib/equity/shortPositioning";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 25;

/** Guard against an unbounded symbol list arriving from a URL. */
const MAX_SYMBOLS = 60;

/**
 * Short positioning for one or many symbols.
 *
 * Returns the ranked concentration report plus the raw reads, so a single-symbol
 * card and the watchlist lens share one fetch and can never disagree about a
 * name's crowding. The reading date is resolved server-side in the operator's
 * timezone so `staleDays` does not shift with the viewer's clock.
 */
export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("symbols") ?? "";
  const symbols = raw.split(",").map((s) => s.trim()).filter(Boolean).slice(0, MAX_SYMBOLS);
  if (!symbols.length) return NextResponse.json({ error: "symbols required" }, { status: 400 });

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
  try {
    const { reads, unread } = await getShortReads(symbols);
    return NextResponse.json({ ...rankConcentration(reads, today), unread, today });
  } catch (e) {
    // A failed read must not render as "nothing is crowded".
    return NextResponse.json({ error: `short positioning failed: ${String(e)}` }, { status: 500 });
  }
}
