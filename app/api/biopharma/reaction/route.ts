import { NextResponse } from "next/server";
import { getReactionProfile } from "@/lib/biopharma/reaction";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const symbol = new URL(req.url).searchParams.get("symbol")?.trim();
  if (!symbol) return NextResponse.json({ error: "symbol required" }, { status: 400 });
  try {
    const profile = await getReactionProfile(symbol.toUpperCase());
    return NextResponse.json({ profile });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
