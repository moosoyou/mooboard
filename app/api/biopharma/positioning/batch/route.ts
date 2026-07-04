import { NextResponse } from "next/server";
import { getPositionings } from "@/lib/biopharma/positioningBatch";

export const dynamic = "force-dynamic";
export const maxDuration = 20;

const TICKER = /^[A-Za-z0-9.^=-]{1,12}$/;
const MAX = 40;

/**
 * Batch positioning for the universe feed's inline chips: `?symbols=A,B,C` →
 * { positioning: { SYM: { shortInterest, sectorRelative } } }. Distinct US
 * tickers are resolved in one Yahoo v7 quote call + per-symbol quoteSummary (see
 * getPositionings); non-US/non-plain tickers fast-exit with zero network. This
 * is the batch counterpart to the drawer's single-symbol route — separate route,
 * off the feed's critical path.
 */
export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("symbols")?.trim();
  if (!raw) return NextResponse.json({ positioning: {} });
  const symbols = [
    ...new Set(
      raw
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .filter((s) => TICKER.test(s)),
    ),
  ].slice(0, MAX);
  if (!symbols.length) return NextResponse.json({ positioning: {} });
  try {
    const positioning = await getPositionings(symbols);
    return NextResponse.json({ positioning });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
