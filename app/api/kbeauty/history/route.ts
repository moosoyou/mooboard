import { NextRequest, NextResponse } from "next/server";
import { buildHistory, type MarketEvent, type ShelfHistory } from "@/lib/kbeauty/history";
import { makeShelfResolvers } from "@/lib/kbeauty/shelfResolve";
import { NODES, ROOT_NODE_KEY } from "@/lib/kbeauty/nodes";
import { getHistory, HISTORY_WINDOW_DAYS } from "@/lib/kbeauty/shelfStore.supabase";
import { readLaneDays, readListingSpans } from "@/lib/kbeauty/passportStore.supabase";
import { buildTrackRecord, spanRequests, TRACK_READ_DAYS, type TrackRecordPayload } from "@/lib/kbeauty/trackRecord";
import { BUILD_VERSION } from "@/lib/kbeauty/buildVersion";
import { SHELF_CACHE_CONTROL, trackCacheControl } from "@/lib/kbeauty/cachePolicy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Five marketplaces page concurrently; at the 180-day ceiling that is ~18
 *  requests each plus the ASIN cache. Sixty seconds is margin, not a target. */
export const maxDuration = 60;

export interface HistoryPayload extends ShelfHistory {
  /** "banked" only — there is no fixture for history; an empty ledger is empty. */
  source: "banked";
  windowDays: number;
  /** More failed-run rows existed than could be read: the oldest failed days
   *  render as "unread" rather than with their reason. */
  runsTruncated: boolean;
  /** Nodes the board can ask for, so the picker never offers one that cannot be read. */
  nodes: { key: string; label: string }[];
}

/**
 * `?view=events`: the ladder's market-wide turnovers alone, from the same
 * fold. The Shelf's Today and Movement read a market's moves on a recorded
 * turnover as recorded, and label its pair, from these ~200 bytes rather than
 * the whole ledger (~490 KB on the root ladder).
 */
export interface HistoryEventsPayload {
  node: string;
  marketEvents: MarketEvent[];
}

/**
 * `?view=track`: Shelf · Track record (lib/kbeauty/trackRecord.ts) — its own
 * bounded read of the list (TRACK_READ_DAYS: the 30-day window, the turnover
 * label's horizon and a week's slack), folded by the same `buildHistory` and
 * the same attribution as the ledger; the board's lane days from kb_lane_day
 * (banked reads, the newest read on any list, the newness cut); and
 * kb_listing_span first dates for each lane's latest top 20 only. `v` (the
 * deploy's build version) is ignored here: it keys the edge cache per deploy.
 */
async function trackRecord(
  node: string,
  attribute: (title: string, market: string) => string | null,
  resolve: Parameters<typeof buildTrackRecord>[0]["resolve"],
): Promise<TrackRecordPayload> {
  const [read, laneDays] = await Promise.all([getHistory(node, TRACK_READ_DAYS), readLaneDays(NODES.map((n) => n.key))]);
  const ledger = buildHistory({ node, captures: read.captures, runs: read.runs, attribute, resolve });
  const spans = Object.fromEntries(
    await Promise.all(spanRequests(node, ledger, read.captures, laneDays).map(async (r) => [r.market, await readListingSpans(node, r.market, r.asins)] as const)),
  );
  return buildTrackRecord({ node, ledger, captures: read.captures, laneDays, spans, attribute, resolve, version: BUILD_VERSION });
}

/** A store that is unconfigured or not yet migrated is a distinct state from a
 *  transient failure, and the panel names it. */
const NOT_PROVISIONED = /not configured|does not exist|could not find|schema cache|42P01|42703/i;

/**
 * The shelf's whole banked history for one browse node, folded to the ledger
 * the Shelf history tab renders — computed HERE, once per read, so the client
 * never receives ~25,000 slot rows to fold itself.
 *
 * No fixture fallback, unlike the ladders route: a longevity view over a canned
 * two-day snapshot would be a fabricated history. With nothing banked the
 * ledger is empty and the UI says "no captures yet".
 *
 * Attribution and ownership resolve at read time against the live universe
 * map, per day, so a brand added tomorrow retro-fits every banked day and an
 * ownership era boundary steps on the day it happened.
 *
 * Cached at the edge for 15 minutes: the data changes once a day at 07:00 KST.
 * `view=track` (Shelf · Track record) is cached until the next 07:30 KST
 * instead (cachePolicy.trackCacheControl): it reads once-a-day lists and
 * prints every date from its own payload.
 */
export async function GET(req: NextRequest) {
  const node = req.nextUrl.searchParams.get("node") ?? ROOT_NODE_KEY;
  if (!NODES.some((n) => n.key === node)) {
    return NextResponse.json({ error: `unknown node: ${node}` }, { status: 400 });
  }
  const daysParam = Number(req.nextUrl.searchParams.get("days"));
  const windowDays = Number.isFinite(daysParam) && daysParam > 0 ? Math.min(HISTORY_WINDOW_DAYS, Math.trunc(daysParam)) : HISTORY_WINDOW_DAYS;

  // Attribution and ownership as of each banked day, shared with the Track
  // record (lib/kbeauty/shelfResolve.ts): memoized per title for this request.
  const { attribute, resolve } = makeShelfResolvers();

  try {
    if (req.nextUrl.searchParams.get("view") === "track") {
      const payload = await trackRecord(node, attribute, resolve);
      return NextResponse.json(payload, { headers: { "Cache-Control": trackCacheControl(Date.now()) } });
    }
    const read = await getHistory(node, windowDays);
    const ledger = buildHistory({ node, captures: read.captures, runs: read.runs, attribute, resolve });
    if (req.nextUrl.searchParams.get("view") === "events") {
      const events: HistoryEventsPayload = { node: ledger.node, marketEvents: ledger.marketEvents };
      return NextResponse.json(events, { headers: { "Cache-Control": SHELF_CACHE_CONTROL } });
    }
    const payload: HistoryPayload = {
      ...ledger,
      source: "banked",
      windowDays: read.windowDays,
      runsTruncated: read.runsTruncated,
      nodes: NODES.map((n) => ({ key: n.key, label: n.label })),
    };
    return NextResponse.json(payload, { headers: { "Cache-Control": SHELF_CACHE_CONTROL } });
  } catch (e) {
    // A store failure is a failed load, never an empty shelf. Say so — and say
    // which kind: a store that is not set up is not a store that is down.
    const message = String(e);
    if (NOT_PROVISIONED.test(message)) {
      return NextResponse.json({ error: `store not provisioned: ${message}`, kind: "not_provisioned" }, { status: 503 });
    }
    return NextResponse.json({ error: `history read failed: ${message}`, kind: "failed" }, { status: 500 });
  }
}
