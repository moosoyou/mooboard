import { NextResponse } from "next/server";
import { getCatalystCalendar } from "@/lib/biopharma/catalystCalendar";

export const dynamic = "force-dynamic";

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
