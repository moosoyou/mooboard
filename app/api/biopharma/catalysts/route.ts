import { NextResponse } from "next/server";
import { getCatalystCalendar } from "@/lib/biopharma/catalystCalendar";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await getCatalystCalendar();
    return NextResponse.json(data);
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
