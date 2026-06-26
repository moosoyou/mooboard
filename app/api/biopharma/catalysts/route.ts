import { NextResponse } from "next/server";
import { getCatalystCalendar } from "@/lib/biopharma/catalystCalendar";

export const dynamic = "force-dynamic";
// A large preset (e.g. "Global Pharma/Biotech 50") resolves many tickers on a
// cold cache; allow headroom beyond the serverless default. Per-ticker results
// cache ~6h, so subsequent loads are fast.
export const maxDuration = 60;

export async function GET(req: Request) {
  try {
    const symbols = (new URL(req.url).searchParams.get("symbols") ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const data = await getCatalystCalendar(symbols);
    return NextResponse.json(data);
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
