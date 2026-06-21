import { NextRequest, NextResponse } from "next/server";
import { getMarketCapsUsd } from "@/lib/providers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const symbolsParam = req.nextUrl.searchParams.get("symbols");
  if (!symbolsParam) return NextResponse.json({ caps: {} });
  const symbols = symbolsParam
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 50);
  try {
    const caps = await getMarketCapsUsd(symbols);
    return NextResponse.json({ caps });
  } catch (e) {
    return NextResponse.json({ error: String(e), caps: {} }, { status: 500 });
  }
}
