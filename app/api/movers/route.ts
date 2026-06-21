import { NextRequest, NextResponse } from "next/server";
import { getMovers } from "@/lib/providers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const region = req.nextUrl.searchParams.get("region") ?? undefined;
  try {
    const movers = await getMovers(region);
    return NextResponse.json({ region, movers });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
