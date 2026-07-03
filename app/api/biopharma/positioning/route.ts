import { NextResponse } from "next/server";
import { getPositioning } from "@/lib/biopharma/positioning";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const symbol = new URL(req.url).searchParams.get("symbol")?.trim();
  if (!symbol) return NextResponse.json({ error: "symbol required" }, { status: 400 });
  // Ticker-shaped guard (letters/digits plus . - ^ =, ≤12 chars). The route is
  // the only access control, mirroring the other biopharma read routes.
  if (!/^[A-Za-z0-9.^=-]{1,12}$/.test(symbol)) {
    return NextResponse.json({ error: "invalid symbol" }, { status: 400 });
  }
  try {
    const positioning = await getPositioning(symbol.toUpperCase());
    return NextResponse.json({ positioning });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
