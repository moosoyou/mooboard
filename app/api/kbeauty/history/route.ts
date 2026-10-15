import { NextRequest, NextResponse } from "next/server";
import { aliasesFrom, brandAttributor } from "@/lib/kbeauty/attribution";
import { buildIndex, exposureOf, resolveBrand } from "@/lib/kbeauty/bridge";
import { KBEAUTY_COMPANIES } from "@/lib/kbeauty/universe";
import { buildHistory, type MarketEvent, type OwnerRef, type ShelfHistory } from "@/lib/kbeauty/history";
import { NODES, ROOT_NODE_KEY } from "@/lib/kbeauty/nodes";
import { getHistory, HISTORY_WINDOW_DAYS } from "@/lib/kbeauty/shelfStore.supabase";
import { SHELF_CACHE_CONTROL } from "@/lib/kbeauty/cachePolicy";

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
 */
export async function GET(req: NextRequest) {
  const node = req.nextUrl.searchParams.get("node") ?? ROOT_NODE_KEY;
  if (!NODES.some((n) => n.key === node)) {
    return NextResponse.json({ error: `unknown node: ${node}` }, { status: 400 });
  }
  const daysParam = Number(req.nextUrl.searchParams.get("days"));
  const windowDays = Number.isFinite(daysParam) && daysParam > 0 ? Math.min(HISTORY_WINDOW_DAYS, Math.trunc(daysParam)) : HISTORY_WINDOW_DAYS;

  const aliases = aliasesFrom(KBEAUTY_COMPANIES);
  const idx = buildIndex(KBEAUTY_COMPANIES);
  // Memoized per title for this request: the fold asks about the same
  // listings on every banked day, and re-matching each sighting was nearly
  // all of an uncached read — ~25 s in production. Locally, on the 64-day
  // root window, the fold went from 5.4 s to 0.09 s and the whole request from
  // 5.7 s to 0.6 s, with the response byte-identical for every node. See
  // `brandAttributor`.
  const attribute = brandAttributor(aliases);
  const resolve = (brand: string, date: string, market: string): OwnerRef | null => {
    const r = resolveBrand(idx, brand, date, market);
    if (!r) return null;
    return {
      id: r.company.id,
      name: r.company.nameEn,
      // The ticker that actually carries the brand — the owner's own when it
      // is listed, otherwise the listed ancestor's. Without the fallback an
      // owner inside a listed group reported `direct` with no ticker at all.
      ticker: exposureOf(r, market).ticker,
      viaName: r.via?.nameEn,
      // Whose filing makes this owner read IPO PENDING, when it is not its
      // own. Without it the history tab stated a pending listing for a company
      // whose declared state is "listing reported", with nothing to say the
      // filing belongs to its parent.
      pendingViaName: r.pendingVia?.nameEn,
      listed: r.company.listed,
      expression: r.expression,
      ipoStatus: r.company.ipoStatus,
    };
  };

  try {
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
