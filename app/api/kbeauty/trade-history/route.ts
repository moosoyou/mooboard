import { NextResponse } from "next/server";
import { buildLongRunPayload, type LongRunPayload } from "@/lib/kbeauty/tradeLongRun";
import { readLongRun } from "@/lib/kbeauty/tradeLongRunRead";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/**
 * Every banked month from LONG_RUN_FROM: ~60 partners × ~296 months, about
 * 18,000 packed rows read in groups of three partners six at a time
 * (readTradeCellsPooled), then a fold over ~600,000 cells. With the stored
 * copy behind kb_trade_packed (scripts/kbeauty-trade-serving.sql) a group is
 * one fast page; on the live aggregate view it is several seconds. Sixty
 * seconds is margin, not a target — Server-Timing says what it took.
 */
export const maxDuration = 60;

export type { LongRunPayload };

/**
 * Korea Customs exports from 2002 for the Exports tab's long-run view,
 * folded server-side into a lean cube (lib/kbeauty/tradeLongRun.ts): per
 * basis, World by bucket and the total, and each destination's total; the
 * World device line; the lettered single-month entries, worded from the cells.
 * Every year, share and growth rate is computed in the browser from these
 * monthly series. Fetched only when the view opens; the Monthly view's route
 * (/api/kbeauty/trade) is untouched by it, and the record line reads its own
 * small route (/api/kbeauty/trade-records) off the same read.
 *
 * States and cache: lib/kbeauty/tradeLongRunRead.ts.
 */
export async function GET() {
  const r = await readLongRun(buildLongRunPayload);
  if ("error" in r) return r.error;
  return NextResponse.json(r.payload, { headers: r.headers });
}
