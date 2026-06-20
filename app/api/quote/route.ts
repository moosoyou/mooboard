import { NextRequest, NextResponse } from "next/server";
import { getQuotes } from "@/lib/providers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const symbolsParam = req.nextUrl.searchParams.get("symbols");
  if (!symbolsParam) {
    return NextResponse.json({ error: "symbols required" }, { status: 400 });
  }
  const symbols = symbolsParam
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 30);
  try {
    const quotes = await getQuotes(symbols);
    return NextResponse.json({ quotes });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
