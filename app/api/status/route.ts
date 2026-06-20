import { NextResponse } from "next/server";
import { hasFinnhub } from "@/lib/providers";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    quotes: hasFinnhub ? "live" : "demo",
    news: hasFinnhub ? "live" : "demo",
    charts: "tradingview", // always live — supplied by the TradingView widget
    live: hasFinnhub,
  });
}
