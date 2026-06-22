import { NextResponse } from "next/server";
import { getBiopharmaEvents } from "@/lib/biopharma/engine";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await getBiopharmaEvents();
    return NextResponse.json(data);
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
