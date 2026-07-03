import { NextResponse } from "next/server";
import { getPipelineResult } from "@/lib/biopharma/pipeline";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(req: Request) {
  const symbol = new URL(req.url).searchParams.get("symbol")?.trim();
  if (!symbol) return NextResponse.json({ error: "symbol required" }, { status: 400 });
  try {
    // `failed` distinguishes a transient CT.gov failure from a genuine empty, so
    // the client shows "couldn't load — retry" rather than a false "no programs".
    const { pipeline, failed } = await getPipelineResult(symbol.toUpperCase());
    return NextResponse.json({ pipeline, failed });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
