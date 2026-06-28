import { NextResponse } from "next/server";
import { getTrialStamps } from "@/lib/biopharma/trialStamps";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

// Cheap change-detector pre-filter: lastUpdatePostDate per NCT, batched.
export async function GET(req: Request) {
  const nct = new URL(req.url).searchParams.get("nct")?.trim();
  if (!nct) return NextResponse.json({ stamps: {} });
  try {
    const stamps = await getTrialStamps(nct.split(","));
    return NextResponse.json({ stamps });
  } catch (e) {
    return NextResponse.json({ error: String(e), stamps: {} }, { status: 500 });
  }
}
