import { NextRequest, NextResponse } from "next/server";
import { getEquityHeatmap } from "@/lib/providers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const region = req.nextUrl.searchParams.get("region") ?? undefined;
  try {
    const cells = await getEquityHeatmap(region);
    return NextResponse.json({ region, cells });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
