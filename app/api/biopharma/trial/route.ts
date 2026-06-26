import { NextResponse } from "next/server";
import { getTrialDetail } from "@/lib/biopharma/trialDetail";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function GET(req: Request) {
  const nct = new URL(req.url).searchParams.get("nct")?.trim();
  if (!nct) return NextResponse.json({ error: "nct required" }, { status: 400 });
  try {
    const trial = await getTrialDetail(nct);
    return NextResponse.json({ trial });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
