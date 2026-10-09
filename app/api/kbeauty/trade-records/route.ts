import { NextResponse } from "next/server";
import { buildLongRunAll } from "@/lib/kbeauty/tradeLongRun";
import { readLongRun } from "@/lib/kbeauty/tradeLongRunRead";
import { recordsOf, type TradeRecords } from "@/lib/kbeauty/tradeRecords";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** The long run's read and fold (see /api/kbeauty/trade-history), then the record fold over it. */
export const maxDuration = 60;

export type TradeRecordsPayload = { records: TradeRecords | null };

/**
 * The record line ("Since 2002, to Aug 2026: …", lib/kbeauty/tradeRecords.ts)
 * — the newest export month placed in the whole stored history, folded on the
 * server from the long run's read, so the Monthly lede and the Overview's
 * Exports tile fetch about 3KB instead of the long run's 135KB. The fold
 * builds the All cosmetics basis only (buildLongRunAll), the one the readings
 * use, and its Server-Timing "fold" includes the record fold. `records` is
 * null when the store holds nothing to read. States and cache as the long
 * run's (lib/kbeauty/tradeLongRunRead.ts).
 */
export async function GET() {
  const r = await readLongRun((input) => {
    const all = buildLongRunAll(input);
    return { status: all.status, records: recordsOf(all) };
  });
  if ("error" in r) return r.error;
  const body: TradeRecordsPayload = { records: r.payload.records };
  return NextResponse.json(body, { headers: r.headers });
}
