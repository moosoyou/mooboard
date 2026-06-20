import { NextResponse } from "next/server";
import { getMovers } from "@/lib/providers";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const movers = await getMovers();
    return NextResponse.json({ movers });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
