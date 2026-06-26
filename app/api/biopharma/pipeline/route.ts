import { NextResponse } from "next/server";
import { getPipeline } from "@/lib/biopharma/pipeline";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(req: Request) {
  const symbol = new URL(req.url).searchParams.get("symbol")?.trim();
  if (!symbol) return NextResponse.json({ error: "symbol required" }, { status: 400 });
  try {
    const pipeline = await getPipeline(symbol.toUpperCase());
    return NextResponse.json({ pipeline });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
