import { NextRequest, NextResponse } from "next/server";
import { getEarningsCalendar, getIpoCalendar } from "@/lib/providers";

export const dynamic = "force-dynamic";

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export async function GET(req: NextRequest) {
  const type = req.nextUrl.searchParams.get("type") ?? "earnings";
  const today = new Date();
  const from =
    req.nextUrl.searchParams.get("from") ?? isoDate(today);
  const to =
    req.nextUrl.searchParams.get("to") ??
    isoDate(new Date(today.getTime() + 14 * 86400_000));

  try {
    if (type === "ipo") {
      const ipos = await getIpoCalendar(from, to);
      return NextResponse.json({ type, from, to, ipos });
    }
    const earnings = await getEarningsCalendar(from, to);
    return NextResponse.json({ type, from, to, earnings });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
