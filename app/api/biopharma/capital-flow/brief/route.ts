import { NextRequest, NextResponse } from "next/server";
import { getCapitalFlow } from "@/lib/biopharma/capitalFlow";
import { buildCapitalFlowDealBrief } from "@/lib/biopharma/capitalFlowDealBrief";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const dealId = typeof body?.dealId === "string" ? body.dealId : null;
    if (!dealId) return NextResponse.json({ error: "Missing dealId" }, { status: 400 });
    const data = await getCapitalFlow("all");
    const deal = data.deals.find((row) => row.id === dealId);
    if (!deal) return NextResponse.json({ error: "Deal not found" }, { status: 404 });
    const brief = await buildCapitalFlowDealBrief(deal);
    return NextResponse.json({ brief });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
