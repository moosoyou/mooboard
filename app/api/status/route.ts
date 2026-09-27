import { NextResponse } from "next/server";
import { hasFinnhub } from "@/lib/providers";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    quotes: hasFinnhub ? "live" : "demo",
    news: hasFinnhub ? "live" : "demo",
    // Charts need no key. /api/candles -> getCandles serves Hyperliquid candles
    // for crypto and tradfi perps and Yahoo Finance for everything else, drawn
    // by the in-house lightweight-charts engine. This field said "tradingview"
    // for three months after that widget was removed (June 2026), and the
    // banner repeated it. With no Finnhub key an empty upstream read falls back
    // to synthetic candles (demo mode); with one, the chart shows "no data".
    charts: "yahoo+hyperliquid",
    live: hasFinnhub,
  });
}
