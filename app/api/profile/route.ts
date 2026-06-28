import { NextRequest, NextResponse } from "next/server";
import { getCompanyProfiles } from "@/lib/providers";

export const dynamic = "force-dynamic";

// Sector/industry classification per symbol for portfolio composition. Takes a
// symbol list only — holding weights/shares never leave the browser. Symbols
// that don't classify are simply absent (caller buckets as "Unclassified").
export async function GET(req: NextRequest) {
  const symbolsParam = req.nextUrl.searchParams.get("symbols");
  if (!symbolsParam) return NextResponse.json({ profiles: {} });
  const symbols = symbolsParam
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 50);
  try {
    const profiles = await getCompanyProfiles(symbols);
    return NextResponse.json({ profiles });
  } catch (e) {
    return NextResponse.json({ error: String(e), profiles: {} }, { status: 500 });
  }
}
