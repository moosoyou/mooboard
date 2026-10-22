import type { BadgeMarket } from "./badge";
import { BADGE_MIN_READS } from "./badgeGate";
import { buildHistory, type OwnerRef } from "./history";
import { nodeByKey, ROOT_NODE_KEY } from "./nodes";
import type { ShelfCapture } from "./shelf";
import { foldLane, laneBanks, laneGate, newestBoardRead, type LaneDay } from "./trackRecord";

/**
 * "Bought in past month" badge pilot (PRIVATE) — which ASINs a slot asks for
 * (build spec §3, gate 13). Pure.
 *
 * STAYERS ONLY, FROM THE TRACK RECORD'S OWN FOLD. The market's Beauty lane is
 * folded exactly as Shelf · Track record folds it (`buildHistory`, then
 * `foldLane`, gated by `laneGate`): the same window, presence, rank-points
 * order, Stayer rule and continuity-break rule — no second definition. Its
 * lane days come from `readLaneDays` alone (kb_lane_day), as the Track
 * record's do. The selected ASINs are the listings in the track-record top
 * 20 whose class is Stayer (presence ≥ 0.8) AND that hold a rank on today's
 * read, in track-record order, the first `cap` of them. A stayer absent from
 * today's read is never asked for.
 *
 * Stands down with: "Beauty not read today"; the lane gate's own reasons —
 * too few reads (the US 14, Japan 10: BADGE_MIN_READS), a latest read behind
 * the board's newest, or "the 30 days include a break on {date}"; or "no
 * stayers on today's read".
 */

export interface SelectedAsin {
  asin: string;
  /** Track record #n. */
  recordRank: number;
  /** Rank on today's read. */
  latestRank: number;
  /** Presence over the 30 days of reads (0–1), and the reads behind it. */
  presence: number;
  present: number;
  reads: number;
  top10Days: number;
  /** The window's last read (today). */
  windowTo: string;
  /** The board's title, when it has one (the report marks K rows by the matcher). */
  title: string | null;
}

/** What the run row records about the selection (no keys, nothing personal). */
export interface SelectionBasis {
  node: string;
  window: { from: string; to: string };
  reads: number;
  minReads: number;
  /** Stayers in the track-record top 20 on today's read, before the cap. */
  available: number;
  availableAsins: string[];
  cap: number;
}

export type Selection =
  | { ok: true; selected: SelectedAsin[]; basis: SelectionBasis }
  | { ok: false; reason: string; basis?: Partial<SelectionBasis> };

export interface SelectionInput {
  market: BadgeMarket;
  cap: number;
  /** Today's Seoul date. */
  today: string;
  /** `getHistory("beauty", TRACK_READ_DAYS)`: the list's ladders and failed run rows. */
  captures: Record<string, Record<string, ShelfCapture>>;
  runs: { marketplace: string; captureDate: string; status: string; error?: string | null }[];
  /** `readLaneDays` — the only lane-day input. */
  laneDays: readonly LaneDay[];
  attribute: (title: string, market: string) => string | null;
  resolve: (brand: string, date: string, market: string) => OwnerRef | null;
}

export function badgeSelection(input: SelectionInput): Selection {
  const { market, cap, today } = input;
  const node = ROOT_NODE_KEY;
  const ledger = buildHistory({ node, captures: input.captures, runs: input.runs, attribute: input.attribute, resolve: input.resolve });
  const cal = ledger.calendar[market];
  if (!cal || cal.observed.at(-1) !== today) return { ok: false, reason: "Beauty not read today" };

  const banked = laneBanks(input.laneDays).get(`${node}|${market}`) ?? [];
  const newestRead = newestBoardRead(input.laneDays) ?? today;
  const lane = foldLane({
    market,
    calendar: cal,
    backdrop: ledger.backdrop[market] ?? [],
    captures: input.captures[market] ?? {},
    events: ledger.marketEvents ?? [],
    attribute: input.attribute,
    resolve: input.resolve,
    banked,
    newestRead,
    since: nodeByKey(node)?.since?.[market],
    // No kb_listing_span read: the pilot selects stayers, and the spiker test is not needed.
    firstDates: null,
  });
  if (!lane) return { ok: false, reason: "Beauty not read today" };
  const minReads = BADGE_MIN_READS[market];
  const basis = { node, window: { from: lane.window.from, to: lane.window.to }, reads: lane.window.reads, minReads, cap };
  const gate = laneGate(lane, { minReads });
  if (!gate.shown) {
    const reason =
      gate.why === "break" ? `the 30 days include a break on ${gate.detail}` : gate.why === "thin" ? `too few reads: ${gate.detail}` : `stale: ${gate.detail}`;
    return { ok: false, reason, basis };
  }

  const stayers = lane.record.filter((r) => r.cls === "STAYER" && r.latestRank != null);
  const selected: SelectedAsin[] = stayers.slice(0, cap).map((r) => ({
    asin: r.asin,
    recordRank: r.recordRank,
    latestRank: r.latestRank!,
    presence: r.present / r.reads,
    present: r.present,
    reads: r.reads,
    top10Days: r.top10Days,
    windowTo: lane.window.to,
    title: r.title,
  }));
  const full: SelectionBasis = { ...basis, available: stayers.length, availableAsins: stayers.map((r) => r.asin) };
  if (!selected.length) return { ok: false, reason: "no stayers on today's read", basis: full };
  return { ok: true, selected, basis: full };
}
