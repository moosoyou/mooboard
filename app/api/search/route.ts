import { NextRequest, NextResponse } from "next/server";
import { searchSymbols, type AssetClass } from "@/lib/providers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q")?.trim();
  const cls = req.nextUrl.searchParams.get("class");
  const assetClass: AssetClass | undefined =
    cls === "crypto" || cls === "equity" || cls === "commodity" ? cls : undefined;
  if (!q) return NextResponse.json({ results: [] });
  try {
    const results = await searchSymbols(q, assetClass);
    return NextResponse.json({ results });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
