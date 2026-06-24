import { NextRequest, NextResponse } from "next/server";
import { getCapitalFlow } from "@/lib/biopharma/capitalFlow";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const window = req.nextUrl.searchParams.get("window");
    const data = await getCapitalFlow(window);
    return NextResponse.json(data);
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
