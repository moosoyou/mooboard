import { nodeShortLabel } from "./companyShelf";
import {
  BARE_TOLERANCE,
  calendarDates,
  dedupe,
  spansTurnover,
  TOP_BAND,
  TURNOVER_HORIZON_DAYS,
  WINDOW_OK_DAYS,
  type BackdropDay,
  type ContinuityBreak,
  type MarketCalendar,
  type MarketEvent,
  type OwnerRef,
  type ShelfHistory,
  type TurnoverLabel,
} from "./history";
import { MIN_HISTORY_DAYS } from "./historyNodes";
import { MARKETS } from "./marketplaces";
import { NODES, nodeByKey, readTimeOf } from "./nodes";
import { SHELF_STALE_DAYS } from "./overview";
import { classOf, medianRank, rankPoints, type PersistenceClass } from "./persistence";
import { MIN_LADDER_COMPLETENESS, SALE_QUORUM_MARKETS, type ShelfCapture } from "./shelf";
import type { Expression } from "./types";

/**
 * Shelf · Track record — the latest read of a list set beside its last 30 days
 * of reads, per market (a lane): which listings hold a slot, and which are
 * spikers. Pure; every figure is a count over the board's own once-a-day
 * reads of Amazon's rank, never an estimate of units, revenue or share.
 *
 * The definitions are the approved "Snapshot vs Track Record" page's
 * (scratchpad compute.mjs, 21 Oct 2026), so the board and the page say the
 * same thing about the same day:
 *
 *  · THE WINDOW is the 30 calendar days ending at the lane's latest read,
 *    clipped to its first banked read (and a declared collection start); its
 *    reads are the lane's validated reads inside it (history.ts calendar
 *    `observed`). A day not read is a gap, never an absence.
 *  · A LISTING is one ASIN on one market's list; an ASIN repeated on a read
 *    counts once, at its best rank (history.ts `dedupe`).
 *  · PRESENCE is reads present ÷ reads; TOP-10 DAYS the reads at ranks 1–10;
 *    MEDIAN RANK over the reads present (persistence.ts `medianRank`);
 *    RANK POINTS the average over the reads of 101 − rank, 0 when absent.
 *  · TRACK-RECORD ORDER: by rank points, then presence, then best rank, then
 *    ASIN. "track record #n" is a listing's place in it: a persistence order
 *    of reads of Amazon's rank, not a sales order.
 *  · CLASSES from persistence.ts (stayer ≥ 80%, regular ≥ 40%, occasional).
 *  · A SPIKER is in the latest top 20 and either occasional or first held a
 *    slot within the lane's last 7 banked reads — that last test reads
 *    `kb_listing_span.first_date` against the 7th-latest banked read in
 *    `kb_lane_day`, and only where the lane has banked at least 21 reads.
 *    No first-seen DATE leaves this module: dating a first sighting is the
 *    passport's job.
 *
 * WHICH LANES ARE SHOWN (`laneGate`): at least MIN_HISTORY_DAYS reads in the
 * 30 days, a latest read fewer than SHELF_STALE_DAYS days behind the newest
 * read on any board list, and no continuity break (history.ts: a reshuffle,
 * or a gap across which more than 25% of the list changed, not lifted into a
 * market-wide turnover) dated after the window's first read. Any other lane
 * is not shown, and the Reference says so once.
 *
 * K-BRAND FIGURES are read in parts at every market-wide turnover the window
 * spans (the halves rule, aboutData.MARKET_WIDE_TURNOVER_RULE), a part shown
 * only with at least WINDOW_OK_DAYS reads and set beside the figure for all
 * 30 days only where the untitled slots of the columns side by side differ by
 * less than BARE_TOLERANCE (`kParts`). Every read always counts in the 30 days.
 */

/** The track record's window: the last 30 calendar days of reads. */
export const TRACK_WINDOW_DAYS = 30;
/**
 * The calendar days the Track record reads (`getHistory(node, TRACK_READ_DAYS)`):
 * the window, the turnover label's horizon, and a week of slack, so a turnover
 * whose previous read sat a few unread days earlier is still detected.
 */
export const TRACK_READ_DAYS = TRACK_WINDOW_DAYS + TURNOVER_HORIZON_DAYS + 7;
/** Spikers are read in the latest top 20; the lists print the first 20. */
export const SPIKER_TOP = 20;
export const TRACK_LIST_ROWS = 20;
/** "First held a slot within the last 7 reads" … */
export const SPIKER_RECENT_READS = 7;
/** … tested only where the lane has banked at least this many reads (7 + 14): on a thinner lane nearly every listing is new. */
export const SPIKER_NEW_MIN_BANKED = SPIKER_RECENT_READS + MIN_HISTORY_DAYS;
/** The brand table's rows. */
export const K_BRAND_ROWS = 8;
/** Titles are cut server-side; the UI clamps to two lines. */
export const TITLE_MAX = 120;

/* ── Payload ─────────────────────────────────────────────────────────── */

/** An owner as the Shelf lede renders it (OwnerTag): its ticker, the listed group it comes through, or its chip. */
export interface OwnerChip {
  id: string;
  name: string;
  expression: Expression;
  /** The ticker carrying the brand: the owner's own, or its listed group's (`viaName`). */
  ticker?: string;
  /** The listed group the ticker belongs to, when it is not the owner's own. */
  viaName?: string;
  /** Whose filing makes the owner read IPO PENDING, when it is not its own. */
  pendingViaName?: string;
}

export interface TrackRow {
  asin: string;
  title: string | null;
  /** The K-brand the board's matcher attributes the title to; null for a non-K or untitled listing. */
  brand: string | null;
  owner: OwnerChip | null;
  /** Rank on the latest read; null when not in the latest 100. */
  latestRank: number | null;
  /** Its place in the track-record order. */
  recordRank: number;
  cls: PersistenceClass;
  spiker: boolean;
  /** Reads present, and reads in the window. */
  present: number;
  reads: number;
  top10Days: number;
  medianRank: number;
  /** Latest-top-20 rows only: whether it first held a slot within the lane's last 7 banked reads; null where the test does not apply. */
  newWithin7: boolean | null;
}

export interface KPart {
  /** The part's first and last read. */
  from: string;
  to: string;
  /** The turnover date the part ends before, and the one it starts from; null at the window's ends. */
  splitBefore: string | null;
  splitFrom: string | null;
  reads: number;
  /** At least WINDOW_OK_DAYS reads. */
  shown: boolean;
  /** Top-10 slot-days: all, K-brand, untitled. */
  top10: { k: number; all: number; bare: number };
  /** Mean K-brand slots a read (the backdrop's `k`). */
  kMean: number;
  /** The bare gate's inputs: mean untitled slots a read in the top 100, and in the top 10. */
  bareMean: number;
  top10BareMean: number;
}

export interface KBrand {
  brand: string;
  owner: OwnerChip | null;
  /** Reads with any of the brand's listings in the top 100, by class. */
  cls: PersistenceClass;
  /** Those reads, counted (of the lane's reads in the window). */
  present: number;
  /** Share of rank points per part, aligned with `k.parts`; null where not printed. */
  parts: (number | null)[];
  /** Share of rank points over all 30 days. */
  all: number;
}

export interface TrackLane {
  market: string;
  latestRead: string;
  priorRead: string | null;
  window: { from: string; to: string; calendarDays: number; reads: number; missed: { refused: number; other: number } };
  turnover: TurnoverLabel;
  counts: { top10Overlap: number; latest10Stayers: number; spikersTop20: number; occasional: number; latestDistinct: number; distinctTop10: number };
  /** The latest read's top 20, by latest rank, deduped. */
  latest: TrackRow[];
  /** The track record's top 20, in track-record order. */
  record: TrackRow[];
  spikers: TrackRow[];
  /** The track-record top 10 not in the latest top 10, in track-record order: 10 − top10Overlap rows. */
  recordTop10Out: TrackRow[];
  k: { parts: KPart[]; all: KPart; showParts: { share: boolean; mean: boolean }; brands: KBrand[] };
}

export type HeldWhy = "thin" | "stale" | "break";

export interface HeldLane {
  market: string;
  why: HeldWhy;
  reads: number;
  latestRead: string;
  breakDate?: string;
}

export interface TrackRecordPayload {
  schema: 1;
  view: "track";
  /** BUILD_VERSION of the deploy that folded it. */
  version: string;
  node: string;
  nodeLabel: string;
  windowDays: typeof TRACK_WINDOW_DAYS;
  /** The newest read on any board list (the stale rule). */
  newestRead: string;
  /** When the list is read each day (`readTimeOf`). */
  readTime: string;
  /** This list's market-wide turnovers, from the read. */
  marketEvents: MarketEvent[];
  /** The list picker: each board list, and whether it has a lane shown. */
  lists: { node: string; label: string; shown: boolean }[];
  /** Turnover dates that split any shown lane's window (the glance's K columns); [] when none. */
  splits: string[];
  /** Shown lanes only, in the collector's market order. */
  lanes: TrackLane[];
  /** Lanes not shown, and why: for tests and verification, never rendered. */
  held: HeldLane[];
}

/* ── Lane days (kb_lane_day) ─────────────────────────────────────────── */

/** One kb_lane_day row, as `readLaneDays` reads it (LANE_DAY_BASE). */
export interface LaneDay {
  marketplace: string;
  node: string;
  capture_date: string;
  slots: number;
  ranks: number;
}

/** A banked read: as many slots as `validateCapture` asks of the list, and no rank twice. */
export function isBankedRead(d: LaneDay): boolean {
  const expected = nodeByKey(d.node)?.expectedSlots ?? 100;
  return d.slots >= expected * MIN_LADDER_COMPLETENESS && d.ranks === d.slots;
}

/** `${node}|${market}` → the lane's banked reads over its whole history, ascending. */
export function laneBanks(rows: readonly LaneDay[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const r of rows) {
    if (!isBankedRead(r)) continue;
    const k = `${r.node}|${r.marketplace}`;
    out.set(k, [...(out.get(k) ?? []), r.capture_date]);
  }
  for (const [k, ds] of out) out.set(k, [...new Set(ds)].sort());
  return out;
}

/** The newest banked read on any board list (NODES); null with none. */
export function newestBoardRead(rows: readonly LaneDay[]): string | null {
  const board = new Set(NODES.map((n) => n.key));
  let best: string | null = null;
  for (const r of rows) if (board.has(r.node) && isBankedRead(r) && (best == null || r.capture_date > best)) best = r.capture_date;
  return best;
}

/* ── Dates ───────────────────────────────────────────────────────────── */

const isoPlus = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const maxIso = (...xs: (string | null | undefined)[]) => xs.filter((x): x is string => !!x).sort().at(-1)!;

/** A failed day whose reason is Amazon refusing the collector: its automated-access check, or HTTP 403, 429 or 503. */
const REFUSAL = /bot_check|HTTP (?:403|429|503)/i;

/* ── The fold ────────────────────────────────────────────────────────── */

export interface LaneInput {
  market: string;
  /** From `buildHistory` over the read: the lane's calendar (days, validated reads, true breaks) and its K-brand backdrop. */
  calendar: MarketCalendar;
  backdrop: readonly BackdropDay[];
  /** date → the banked ladder, titles hydrated (getHistory). */
  captures: Record<string, ShelfCapture>;
  /** The list's market-wide turnovers. */
  events: readonly MarketEvent[];
  attribute: (title: string, market: string) => string | null;
  /** Owner as of a date in a market; without it no owner is named. */
  resolve?: (brand: string, date: string, market: string) => OwnerRef | null;
  /** The lane's banked reads over its whole history (kb_lane_day), ascending. */
  banked: readonly string[];
  /** The newest read on any board list. */
  newestRead: string;
  /** A declared collection start (nodes.ts `since`). */
  since?: string;
  /** kb_listing_span first dates for the latest top-20 ASINs (the newness test); absent → the test is not applied. */
  firstDates?: Readonly<Record<string, string>> | null;
}

/** A lane folded, with what its gate reads. */
export interface FoldedLane extends TrackLane {
  newestRead: string;
  /** Continuity breaks dated after the window's first read and by its last. */
  breaks: ContinuityBreak[];
}

interface Stat {
  asin: string;
  title: string | null;
  brand: string | null;
  ranks: (number | null)[];
  present: number;
  top10Days: number;
  best: number;
  median: number;
  /** Σ rank points over the window's reads (an integer); ÷ reads is the listing's rank points. */
  points: number;
  presence: number;
  cls: PersistenceClass;
  recordRank: number;
}

const cut = (t: string | undefined | null) => (t == null ? null : t.length > TITLE_MAX ? `${t.slice(0, TITLE_MAX - 1).trimEnd()}…` : t);

/** An owner as the payload carries it: the ticker's group named only when the ticker is not the owner's own. */
export function ownerChip(ref: OwnerRef | null | undefined): OwnerChip | null {
  if (!ref) return null;
  const chip: OwnerChip = { id: ref.id, name: ref.name, expression: ref.expression };
  if (ref.ticker) chip.ticker = ref.ticker;
  if (ref.ticker && !ref.listed && ref.viaName) chip.viaName = ref.viaName;
  if (ref.pendingViaName) chip.pendingViaName = ref.pendingViaName;
  return chip;
}

/** The turnover dates that split `reads`: a Western lane's turnovers with a read before the date and one on or after it. */
export function splitDates(reads: readonly string[], events: readonly MarketEvent[] | null | undefined, market: string): string[] {
  if (!reads.length || !(SALE_QUORUM_MARKETS as readonly string[]).includes(market)) return [];
  const first = reads[0];
  const last = reads[reads.length - 1];
  return [...new Set((events ?? []).map((e) => e.date))].filter((d) => first < d && d <= last).sort();
}

const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const spread = (xs: readonly number[]) => (xs.length ? Math.max(...xs) - Math.min(...xs) : 0);

/**
 * The K-brand parts of a lane's window: its reads split at each turnover date
 * in `splits`, each part's top-10 slot-days, mean K-brand slots and the bare
 * gate's inputs, and the same over all reads; then which rows may set their
 * shown parts beside the 30 days (`showParts`): a part with at least
 * WINDOW_OK_DAYS reads, and every column side by side within BARE_TOLERANCE
 * mean untitled slots a read — in the top 10 for the share row, in the top
 * 100 for the slots row and the brand table.
 */
export function kParts(
  reads: readonly string[],
  splits: readonly string[],
  day: (date: string) => { top10: { k: number; all: number; bare: number }; k: number; bare: number },
): { parts: KPart[]; all: KPart; showParts: { share: boolean; mean: boolean } } {
  const part = (rs: readonly string[], splitBefore: string | null, splitFrom: string | null): KPart => {
    const days = rs.map(day);
    const top10 = days.reduce((a, d) => ({ k: a.k + d.top10.k, all: a.all + d.top10.all, bare: a.bare + d.top10.bare }), { k: 0, all: 0, bare: 0 });
    return {
      from: rs[0] ?? "",
      to: rs[rs.length - 1] ?? "",
      splitBefore,
      splitFrom,
      reads: rs.length,
      shown: rs.length >= WINDOW_OK_DAYS,
      top10,
      kMean: mean(days.map((d) => d.k)),
      bareMean: mean(days.map((d) => d.bare)),
      top10BareMean: rs.length ? top10.bare / rs.length : 0,
    };
  };
  const all = part(reads, null, null);
  if (!splits.length) return { parts: [], all, showParts: { share: false, mean: false } };
  const bounds = [null, ...splits, null];
  const parts = bounds.slice(0, -1).map((from, i) => {
    const before = bounds[i + 1];
    return part(
      reads.filter((d) => (from == null || d >= from) && (before == null || d < before)),
      before,
      from,
    );
  });
  const shown = parts.filter((p) => p.shown);
  const gate = (of: (p: KPart) => number) => shown.length > 0 && spread([...shown.map(of), of(all)]) < BARE_TOLERANCE;
  return { parts, all, showParts: { share: gate((p) => p.top10BareMean), mean: gate((p) => p.bareMean) } };
}

/**
 * One lane's track record: every listing's figures over the window, the
 * snapshot, the spikers, the comparison counts and the K-brand parts. Null
 * when the read holds no validated read of the lane.
 */
export function foldLane(input: LaneInput): FoldedLane | null {
  const { market, calendar, captures, attribute } = input;
  const observed = calendar.observed;
  if (!observed.length) return null;
  const latestRead = observed[observed.length - 1];
  const firstRead = input.banked[0] && input.banked[0] < observed[0] ? input.banked[0] : observed[0];
  const from = maxIso(isoPlus(latestRead, -(TRACK_WINDOW_DAYS - 1)), firstRead, input.since);
  const reads = observed.filter((d) => d >= from && d <= latestRead);
  const N = reads.length;
  const priorIdx = observed.indexOf(latestRead) - 1;
  const priorRead = priorIdx >= 0 ? observed[priorIdx] : null;

  // Missed days in the window, by kind: Amazon refusing the collector, or anything else (a short read, a day not read).
  const state = new Map(calendar.days.map((d) => [d.date, d]));
  const missed = { refused: 0, other: 0 };
  for (const d of calendarDates(from, latestRead)) {
    const c = state.get(d);
    if (c?.state === "observed") continue;
    if (c?.state === "failed" && REFUSAL.test(c.reason ?? "")) missed.refused++;
    else missed.other++;
  }

  // Every listing's ranks over the window's reads, deduped (best rank on a read).
  const ladders = reads.map((d) => dedupe(captures[d]));
  const acc = new Map<string, { title: string | null; ranks: (number | null)[] }>();
  ladders.forEach((ladder, i) => {
    for (const [asin, { rank, title }] of ladder) {
      const a = acc.get(asin) ?? { title: null, ranks: Array<number | null>(N).fill(null) };
      acc.set(asin, a);
      a.ranks[i] = rank;
      if (!a.title && title) a.title = title;
    }
  });
  const brandOf = new Map<string, string | null>();
  const stats: Stat[] = [...acc.entries()].map(([asin, a]) => {
    const ranks = a.ranks.filter((r): r is number => r != null);
    const presence = ranks.length / N;
    const brand = a.title ? attribute(a.title, market) : null;
    brandOf.set(asin, brand);
    return {
      asin,
      title: a.title,
      brand,
      ranks: a.ranks,
      present: ranks.length,
      top10Days: ranks.filter((r) => r <= TOP_BAND).length,
      best: Math.min(...ranks),
      median: medianRank(ranks)!,
      points: ranks.reduce((s, r) => s + rankPoints(r), 0),
      presence,
      cls: classOf(presence),
      recordRank: 0,
    };
  });
  stats.sort((x, y) => y.points - x.points || y.presence - x.presence || x.best - y.best || x.asin.localeCompare(y.asin));
  stats.forEach((s, i) => (s.recordRank = i + 1));
  const byAsin = new Map(stats.map((s) => [s.asin, s]));

  // The latest read, deduped: a repeated ASIN keeps its best rank.
  const latest = dedupe(captures[latestRead]);
  const latestRank = (asin: string) => latest.get(asin)?.rank ?? null;
  const latestOrder = [...latest.entries()].sort((a, b) => a[1].rank - b[1].rank);
  const latestTop = (n: number) => latestOrder.filter(([, v]) => v.rank <= n).map(([a]) => a);

  // The newness test: first held a slot on or after the lane's 7th-latest banked read, where it has banked 21 or more.
  const newApplies = input.banked.length >= SPIKER_NEW_MIN_BANKED && !!input.firstDates;
  const newCut = newApplies ? input.banked[input.banked.length - SPIKER_RECENT_READS] : null;
  const top20 = new Set(latestTop(SPIKER_TOP));
  const newWithin7 = (asin: string): boolean | null => {
    if (!top20.has(asin) || !newCut) return null;
    const first = input.firstDates?.[asin];
    return first ? first >= newCut : null;
  };
  const isSpiker = (asin: string) => top20.has(asin) && (byAsin.get(asin)!.cls === "OCCASIONAL" || newWithin7(asin) === true);

  const owners = new Map<string, OwnerChip | null>();
  const ownerOf = (brand: string | null) => {
    if (!brand || !input.resolve) return null;
    if (!owners.has(brand)) owners.set(brand, ownerChip(input.resolve(brand, latestRead, market)));
    return owners.get(brand)!;
  };
  const row = (asin: string): TrackRow => {
    const s = byAsin.get(asin)!;
    return {
      asin,
      title: cut(s.title),
      brand: s.brand,
      owner: ownerOf(s.brand),
      latestRank: latestRank(asin),
      recordRank: s.recordRank,
      cls: s.cls,
      spiker: isSpiker(asin),
      present: s.present,
      reads: N,
      top10Days: s.top10Days,
      medianRank: s.median,
      newWithin7: newWithin7(asin),
    };
  };

  const latest10 = latestTop(TOP_BAND);
  const record10 = new Set(stats.slice(0, TOP_BAND).map((s) => s.asin));
  const latestRows = latestTop(SPIKER_TOP).map(row);
  const counts = {
    top10Overlap: latest10.filter((a) => record10.has(a)).length,
    latest10Stayers: latest10.filter((a) => byAsin.get(a)!.cls === "STAYER").length,
    spikersTop20: latestRows.filter((r) => r.spiker).length,
    occasional: latestOrder.filter(([a]) => byAsin.get(a)!.cls === "OCCASIONAL").length,
    latestDistinct: latest.size,
    distinctTop10: new Set(ladders.flatMap((l) => [...l.entries()].filter(([, v]) => v.rank <= TOP_BAND).map(([a]) => a))).size,
  };

  // K-brand parts: top-10 slot-days and the backdrop's K and untitled slots per read.
  const backdrop = new Map(input.backdrop.map((b) => [b.date, b]));
  const ladderOf = new Map(reads.map((d, i) => [d, ladders[i]]));
  const day = (d: string) => {
    const top10 = { k: 0, all: 0, bare: 0 };
    for (const [asin, { rank, title }] of ladderOf.get(d)!) {
      if (rank > TOP_BAND) continue;
      top10.all++;
      if (!title) top10.bare++;
      else if (brandOf.get(asin)) top10.k++;
    }
    const b = backdrop.get(d);
    return { top10, k: b?.k ?? 0, bare: b?.bare ?? 0 };
  };
  const splits = splitDates(reads, input.events, market);
  const { parts, all, showParts } = kParts(reads, splits, day);

  // K-brands by share of rank points: over all reads, and per part.
  const pointsIn = (s: Stat, idx: readonly number[]) => idx.reduce((a, i) => a + (s.ranks[i] != null ? rankPoints(s.ranks[i]!) : 0), 0);
  const partIdx = parts.map((p) => reads.map((d, i) => (d >= p.from && d <= p.to ? i : -1)).filter((i) => i >= 0));
  const totalAll = stats.reduce((a, s) => a + s.points, 0);
  const totalPart = partIdx.map((idx) => stats.reduce((a, s) => a + pointsIn(s, idx), 0));
  const byBrand = new Map<string, Stat[]>();
  for (const s of stats) if (s.brand) byBrand.set(s.brand, [...(byBrand.get(s.brand) ?? []), s]);
  const brands: KBrand[] = [...byBrand.entries()]
    .map(([brand, ls]) => {
      const pts = ls.reduce((a, s) => a + s.points, 0);
      const presentReads = reads.filter((_, i) => ls.some((s) => s.ranks[i] != null)).length;
      return {
        brand,
        owner: ownerOf(brand),
        cls: classOf(presentReads / N),
        present: presentReads,
        parts: parts.map((p, j) => (p.shown && showParts.mean && totalPart[j] > 0 ? ls.reduce((a, s) => a + pointsIn(s, partIdx[j]), 0) / totalPart[j] : null)),
        all: totalAll > 0 ? pts / totalAll : 0,
        _pts: pts,
      };
    })
    .sort((a, b) => b._pts - a._pts || a.brand.localeCompare(b.brand))
    .slice(0, K_BRAND_ROWS)
    .map(({ _pts, ...b }) => b);

  const record = stats.slice(0, TRACK_LIST_ROWS).map((s) => row(s.asin));
  return {
    market,
    latestRead,
    priorRead,
    window: { from, to: latestRead, calendarDays: dayDiff(from, latestRead) + 1, reads: N, missed },
    turnover: spansTurnover([{ from, to: latestRead }], input.events, market),
    counts,
    latest: latestRows,
    record,
    spikers: latestRows.filter((r) => r.spiker),
    recordTop10Out: record.slice(0, TOP_BAND).filter((r) => r.latestRank == null || r.latestRank > TOP_BAND),
    k: { parts, all, showParts, brands },
    newestRead: input.newestRead,
    breaks: calendar.breaks.filter((b) => reads.length > 0 && b.date > reads[0] && b.date <= latestRead),
  };
}

/**
 * Whether a lane is shown, and if not, why — the view's gate, and the badge
 * pilot's (with its own `minReads`): too few reads in the 30 days ("thin"), a
 * latest read SHELF_STALE_DAYS or more behind the board's newest ("stale"), or
 * a continuity break inside the window ("break"), in that order.
 */
export function laneGate(
  lane: Pick<FoldedLane, "window" | "latestRead" | "newestRead" | "breaks">,
  { minReads = MIN_HISTORY_DAYS }: { minReads?: number } = {},
): { shown: true } | { shown: false; why: HeldWhy; detail: string } {
  if (lane.window.reads < minReads) return { shown: false, why: "thin", detail: `${lane.window.reads} reads in the 30 days (at least ${minReads})` };
  const lag = dayDiff(lane.latestRead, lane.newestRead);
  if (lag >= SHELF_STALE_DAYS) return { shown: false, why: "stale", detail: `latest read ${lane.latestRead}, ${lag} days behind ${lane.newestRead}` };
  const b = lane.breaks[0];
  if (b) return { shown: false, why: "break", detail: b.date };
  return { shown: true };
}

/* ── The list ────────────────────────────────────────────────────────── */

export interface TrackRecordInput {
  node: string;
  /** `buildHistory` over the list's read (TRACK_READ_DAYS). */
  ledger: ShelfHistory;
  captures: Record<string, Record<string, ShelfCapture>>;
  /** kb_lane_day rows for the board's lists (`readLaneDays`). */
  laneDays: readonly LaneDay[];
  /** market → ASIN → kb_listing_span first date, for the ASINs `spanRequests` named. */
  spans: Readonly<Record<string, Readonly<Record<string, string>>>>;
  attribute: (title: string, market: string) => string | null;
  resolve: (brand: string, date: string, market: string) => OwnerRef | null;
  version: string;
}

/** The markets of a list, in the collector's order. */
function marketsOf(node: string): string[] {
  const paths = nodeByKey(node)?.paths ?? {};
  return MARKETS.map((m) => m.marketplace).filter((m) => m in paths);
}

/**
 * The kb_listing_span reads the newness test needs: per market of the list
 * with at least SPIKER_NEW_MIN_BANKED banked reads, the latest read's top-20
 * ASINs (deduped) — at most 20 a market.
 */
export function spanRequests(node: string, ledger: ShelfHistory, captures: TrackRecordInput["captures"], laneDays: readonly LaneDay[]): { market: string; asins: string[] }[] {
  const banks = laneBanks(laneDays);
  const out: { market: string; asins: string[] }[] = [];
  for (const m of marketsOf(node)) {
    const latest = ledger.calendar[m]?.observed.at(-1);
    if (!latest || !captures[m]?.[latest] || (banks.get(`${node}|${m}`)?.length ?? 0) < SPIKER_NEW_MIN_BANKED) continue;
    const asins = [...dedupe(captures[m][latest]).entries()].filter(([, v]) => v.rank <= SPIKER_TOP).sort((a, b) => a[1].rank - b[1].rank).map(([a]) => a);
    if (asins.length) out.push({ market: m, asins });
  }
  return out;
}

/** Another list's offer from its lane days alone (reads in its 30 days, and its lag): the list's own payload decides once read. */
function offeredByLaneDays(node: string, banks: Map<string, string[]>, newestRead: string): boolean {
  return marketsOf(node).some((m) => {
    const ds = banks.get(`${node}|${m}`) ?? [];
    const latest = ds.at(-1);
    if (!latest || dayDiff(latest, newestRead) >= SHELF_STALE_DAYS) return false;
    const from = isoPlus(latest, -(TRACK_WINDOW_DAYS - 1));
    return ds.filter((d) => d >= from).length >= MIN_HISTORY_DAYS;
  });
}

/** The whole answer for one list: its shown lanes, the glance's split dates, the list picker, and what is held. */
export function buildTrackRecord(input: TrackRecordInput): TrackRecordPayload {
  const { node, ledger, captures } = input;
  const cfg = nodeByKey(node);
  const banks = laneBanks(input.laneDays);
  const newestRead =
    newestBoardRead(input.laneDays) ??
    Object.values(ledger.calendar)
      .map((c) => c.observed.at(-1) ?? "")
      .sort()
      .at(-1) ??
    "";
  const lanes: TrackLane[] = [];
  const held: HeldLane[] = [];
  for (const m of marketsOf(node)) {
    const cal = ledger.calendar[m];
    const banked = banks.get(`${node}|${m}`) ?? [];
    const lane = cal
      ? foldLane({
          market: m,
          calendar: cal,
          backdrop: ledger.backdrop[m] ?? [],
          captures: captures[m] ?? {},
          events: ledger.marketEvents ?? [],
          attribute: input.attribute,
          resolve: input.resolve,
          banked,
          newestRead,
          since: cfg?.since?.[m],
          firstDates: input.spans[m] ?? null,
        })
      : null;
    if (!lane) {
      // No read of the lane in the read at all: its latest read, if any, is far behind.
      if (banked.length) held.push({ market: m, why: "stale", reads: 0, latestRead: banked[banked.length - 1] });
      continue;
    }
    const gate = laneGate(lane);
    if (gate.shown) {
      const { newestRead: _n, breaks: _b, ...shown } = lane;
      lanes.push(shown);
    } else {
      held.push({ market: m, why: gate.why, reads: lane.window.reads, latestRead: lane.latestRead, ...(gate.why === "break" ? { breakDate: gate.detail } : {}) });
    }
  }
  const splits = [...new Set(lanes.flatMap((l) => l.k.parts.slice(1).map((p) => p.splitFrom!)))].sort();
  return {
    schema: 1,
    view: "track",
    version: input.version,
    node,
    nodeLabel: nodeShortLabel(node),
    windowDays: TRACK_WINDOW_DAYS,
    newestRead,
    readTime: readTimeOf(node),
    marketEvents: ledger.marketEvents ?? [],
    lists: NODES.map((n) => ({ node: n.key, label: nodeShortLabel(n.key), shown: n.key === node ? lanes.length > 0 : offeredByLaneDays(n.key, banks, newestRead) })),
    splits,
    lanes,
    held,
  };
}
