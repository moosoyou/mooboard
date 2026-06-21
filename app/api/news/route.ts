import { NextRequest, NextResponse } from "next/server";
import { getNews } from "@/lib/providers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const symbol = req.nextUrl.searchParams.get("symbol")?.toUpperCase() || undefined;
  const crypto = req.nextUrl.searchParams.get("class") === "crypto";
  try {
    const news = await getNews(symbol, { crypto });
    return NextResponse.json({ news });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
