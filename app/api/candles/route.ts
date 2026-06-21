import { NextRequest, NextResponse } from "next/server";
import { getCandles } from "@/lib/providers";
import type { Resolution } from "@/lib/types";

export const dynamic = "force-dynamic";

const ALLOWED: Resolution[] = [
  "1month",
  "1week",
  "1day",
  "12h",
  "6h",
  "4h",
  "1h",
  "15min",
  "5min",
  "1min",
];

export async function GET(req: NextRequest) {
  const symbol = req.nextUrl.searchParams.get("symbol")?.toUpperCase();
  const resParam = (req.nextUrl.searchParams.get("resolution") ??
    "1day") as Resolution;
  const resolution = ALLOWED.includes(resParam) ? resParam : "1day";
  if (!symbol) {
    return NextResponse.json({ error: "symbol required" }, { status: 400 });
  }
  try {
    const candles = await getCandles(symbol, resolution);
    return NextResponse.json({ symbol, resolution, candles });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
