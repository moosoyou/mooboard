import { atLeast, FLOOR_REASONS, K_BRAND_SHORT, RANK_POINTS_LINE, RANK_SHORT, SLOT_CHANGE_CAVEAT, SNAPSHOT_RECORD_LINE } from "./amazonTerms";
import { andList } from "./companiesView";
import { spanText, turnoverSentence, type TurnoverSubject } from "./historyText";
import { MIN_HISTORY_DAYS } from "./historyNodes";
import { MARKET_NAME } from "./overview";
import { REGULAR_MIN, STAYER_MIN } from "./persistence";
import { dayMonthLabel } from "./tradePeriods";
import { SPIKER_RECENT_READS, SPIKER_TOP, TRACK_WINDOW_DAYS, type KPart, type TrackLane, type TrackRecordPayload, type TrackRow } from "./trackRecord";

/**
 * Every line Shelf · Track record prints, as templates over its payload (the
 * historyText pattern), so the wording cannot drift between its blocks and a
 * sentence never says more than its numbers. Every framing sentence is
 * imported from amazonTerms.ts, never reworded here: the rank (RANK_SHORT),
 * snapshot against track record (SNAPSHOT_RECORD_LINE), what rank points are
 * not (RANK_POINTS_LINE), the floor reasons and the K-slot caveat.
 *
 * One word per concept: a listing "holds a slot" (never a place); the view
 * says "latest read" (never today), "30 days" or "{N} reads in the 30 days
 * to {date}" (never "30-day", which the Overview's change uses); "track
 * record" names this view's figures alone. Stayer, regular and occasional are
 * this view's classes, kept apart from History's durable and transient.
 */

/** The reading's name in a turnover label: "The track record spans …", "The track records span …". */
export const TRACK_RECORD_SUBJECT: TurnoverSubject = ["the track record", "the track records"];

/** The lede: what a rank is, then what the snapshot and the track record are — neither is sales. */
export const TRACK_LEDE = `${RANK_SHORT} ${SNAPSHOT_RECORD_LINE}`;

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** The legend, one wrapped line: the class glyphs, the spiker tag, and how a K-brand row reads. */
export const LEGEND = {
  stayer: `Stayer · in the top 100 on ${pct(STAYER_MIN)} or more of the reads`,
  regular: `Regular · ${pct(REGULAR_MIN)} to under ${pct(STAYER_MIN)}`,
  occasional: `Occasional · under ${pct(REGULAR_MIN)}`,
  spikerTag: "Spiker",
  spiker: `in the latest top ${SPIKER_TOP}, and either occasional or first held a slot within the list's last ${SPIKER_RECENT_READS} reads`,
  brandOwner: "Brand · owner",
  kBrand: `${K_BRAND_SHORT} Blue marks an owner you can buy; dashed, IPO pending; private owners are grey; no owner is shown where the parent is not established.`,
} as const;

/** The class glyph's accessible name: "Stayer: on 30 of 30 reads". */
export function classLabel(row: Pick<TrackRow, "cls" | "present" | "reads">): string {
  const name = row.cls === "STAYER" ? "Stayer" : row.cls === "REGULAR" ? "Regular" : "Occasional";
  return `${name}: on ${row.present} of ${row.reads} reads`;
}

/** A K-brand share as the board prints it: a floor, one decimal ("≥19.7%"); a zero bare, "0%". */
export function kShare(x: number): string {
  return x > 0 ? `${atLeast(x * 100, 1)}%` : "0%";
}

/** A mean of K-brand slots a read: a floor, one decimal ("≥18.7"); a zero bare, "0". */
export function kMeanText(x: number): string {
  return x > 0 ? atLeast(x, 1) : "0";
}

const shareOf = (p: Pick<KPart, "top10">) => (p.top10.all > 0 ? p.top10.k / p.top10.all : 0);

/** The header line beside the view switch (sm and up). */
export function trackHeader(readTime: string): string {
  return `${TRACK_WINDOW_DAYS} days of reads at ${readTime} · snapshot against track record`;
}

/** No list has a lane to show. */
export const NO_LANE = `No list has a lane with ${MIN_HISTORY_DAYS} reads in its last ${TRACK_WINDOW_DAYS} days and no break in them yet.`;

/** The payload could not be read, or is not one this build can render. */
export const TRACK_UNAVAILABLE = "The track record could not be loaded.";

/* ── The glance: every market of the list ────────────────────────────── */

export function glanceHeading(list: string): string {
  return `${list}: each market's latest read against its ${TRACK_WINDOW_DAYS} days`;
}

/** One line over the glance, when any shown lane is labelled: "The track records span the market-wide turnover of 8 Oct." */
export function glanceTurnover(lanes: readonly Pick<TrackLane, "market" | "turnover">[]): string | null {
  return turnoverSentence(
    lanes.map((l) => ({ who: l.market, ...l.turnover })),
    lanes.length,
    TRACK_RECORD_SUBJECT,
  );
}

export const GLANCE_COLUMNS: readonly { head: string; sub?: string }[] = [
  { head: "Market" },
  { head: "Reads", sub: `in ${TRACK_WINDOW_DAYS} days` },
  { head: "Top-10 overlap", sub: "of 10, latest and track record" },
  { head: "Stayers", sub: "in the latest top 10" },
  { head: "Spikers", sub: `in the latest top ${SPIKER_TOP}` },
  { head: "Occasional", sub: "of the latest 100" },
  { head: "Top-10 listings", sub: `different, in ${TRACK_WINDOW_DAYS} days` },
];

export const K_GLANCE_GROUP = "K-brands' share of top-10 slots";

/** The day before an ISO date. */
const dayBefore = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** The parts' dates, by the turnovers that split them: "before 8 Oct", "from 8 Oct"; a middle part "27–30 Nov". */
export function partDates(splits: readonly string[]): string[] {
  if (!splits.length) return [];
  return [
    `before ${dayMonthLabel(splits[0])}`,
    ...splits.slice(1).map((d, i) => spanText(splits[i], dayBefore(d))),
    `from ${dayMonthLabel(splits[splits.length - 1])}`,
  ];
}

/** The glance's K columns: one per part of `splits`, then the 30 days; with no split, one column that names itself. */
export function glanceKHeaders(splits: readonly string[]): { group: string | null; heads: string[] } {
  if (!splits.length) return { group: null, heads: [`${K_GLANCE_GROUP} · ${TRACK_WINDOW_DAYS} days`] };
  return { group: K_GLANCE_GROUP, heads: [...partDates(splits), `${TRACK_WINDOW_DAYS} days`] };
}

/** The dates that split a lane's window (its own parts). */
export function laneSplits(lane: Pick<TrackLane, "k">): string[] {
  return lane.k.parts.slice(1).map((p) => p.splitFrom ?? "");
}

export interface GlanceRow {
  market: string;
  name: string;
  /** "to 20 Oct" when the lane's latest read is older than the newest among the list's shown lanes. */
  to: string | null;
  cells: string[];
  /** One per part of the list's `splits` ("" where the cell is left empty), then the 30 days. */
  k: string[];
}

/**
 * One market's glance row. A part cell prints only when the lane is split at
 * exactly the list's dates, the part has its reads and the share row passes the
 * bare gate; otherwise it is empty. The 30 days always prints.
 */
export function glanceRow(lane: TrackLane, splits: readonly string[], newestShown: string): GlanceRow {
  const own = laneSplits(lane);
  const same = own.length === splits.length && own.every((d, i) => d === splits[i]);
  const parts = splits.length
    ? lane.k.parts.length && same && lane.k.showParts.share
      ? lane.k.parts.map((p) => (p.shown ? kShare(shareOf(p)) : ""))
      : Array<string>(splits.length + 1).fill("")
    : [];
  return {
    market: lane.market,
    name: MARKET_NAME[lane.market] ?? lane.market,
    to: lane.latestRead < newestShown ? `to ${dayMonthLabel(lane.latestRead)}` : null,
    cells: [lane.window.reads, lane.counts.top10Overlap, lane.counts.latest10Stayers, lane.counts.spikersTop20, lane.counts.occasional, lane.counts.distinctTop10].map(String),
    k: [...parts, kShare(shareOf(lane.k.all))],
  };
}

/** The note under the glance and under the K-brand card: floors, and what a K-slot change can come from. */
export const FLOORS_NOTE = `K-brand figures are floors (≥): ${FLOOR_REASONS}. ${SLOT_CHANGE_CAVEAT}`;

/* ── A lane ──────────────────────────────────────────────────────────── */

export function laneHeading(market: string, list: string): string {
  return `${MARKET_NAME[market] ?? market} · ${list}`;
}

/** The lane's one turnover sentence, under its heading, covering every block of the lane. */
export function laneTurnover(lane: Pick<TrackLane, "turnover">): string | null {
  return turnoverSentence([{ who: "", ...lane.turnover }], 1, TRACK_RECORD_SUBJECT);
}

const isAre = (n: number) => (n === 1 ? "is" : "are");

/** "Latest read 21 Oct: 7 of its top 10 are in the track-record top 10, and 10 are stayers; no listing in the top 20 is a spiker." */
export function laneSentence(lane: Pick<TrackLane, "latestRead" | "counts">): string {
  const { top10Overlap: o, latest10Stayers: s, spikersTop20: k } = lane.counts;
  const stayers = s === 1 ? "1 is a stayer" : `${s} are stayers`;
  const spikers = k === 0 ? `no listing in the top ${SPIKER_TOP} is a spiker` : k === 1 ? `1 of the top ${SPIKER_TOP} is a spiker` : `${k} of the top ${SPIKER_TOP} are spikers`;
  return `Latest read ${dayMonthLabel(lane.latestRead)}: ${o} of its top 10 ${isAre(o)} in the track-record top 10, and ${stayers}; ${spikers}.`;
}

/** The five counts. */
export function tiles(lane: Pick<TrackLane, "counts">): { value: string; label: string }[] {
  const c = lane.counts;
  return [
    { value: `${c.top10Overlap} / 10`, label: "of the latest top 10 are also in the track-record top 10" },
    { value: `${c.latest10Stayers} / 10`, label: "of the latest top 10 are stayers" },
    { value: String(c.spikersTop20), label: `spikers in the latest top ${SPIKER_TOP}` },
    { value: String(c.occasional), label: "of the latest 100 are occasional" },
    { value: String(c.distinctTop10), label: `different listings reached the top 10 in the ${TRACK_WINDOW_DAYS} days` },
  ];
}

export function snapshotHeading(lane: Pick<TrackLane, "latestRead">): string {
  return `Snapshot · latest read ${dayMonthLabel(lane.latestRead)}`;
}

/** "previous read 15 Oct" — only when the previous read is not the day before; a plain fact. */
export function snapshotSub(lane: Pick<TrackLane, "latestRead" | "priorRead">): string | null {
  if (!lane.priorRead || lane.priorRead === dayBefore(lane.latestRead)) return null;
  return `previous read ${dayMonthLabel(lane.priorRead)}`;
}

export function recordHeading(lane: Pick<TrackLane, "window">): string {
  return `Track record · ${lane.window.reads} reads in the ${TRACK_WINDOW_DAYS} days to ${dayMonthLabel(lane.window.to)}`;
}

export const RECORD_SUB = "In order of rank points: 101 − its rank on each read, 0 when absent, averaged over the reads.";

export const SHOW_MORE = `Show top ${SPIKER_TOP}`;
export const SHOW_LESS = "Show top 10";

/** A listing's title, or what it is when Amazon gave none. */
export function titleOf(row: Pick<TrackRow, "title" | "asin">): string {
  return row.title ?? `Untitled listing · ${row.asin}`;
}

const latestRankText = (row: Pick<TrackRow, "latestRank">) => (row.latestRank != null ? `latest #${row.latestRank}` : "not in the latest 100");

/** A snapshot row's meta: "track record #12 · on 18 of 30 reads". */
export function latestMeta(row: TrackRow): string {
  return `track record #${row.recordRank} · on ${row.present} of ${row.reads} reads`;
}

/** A track-record row's meta: "latest #14 · top 10 on 20 of 30 reads · median #4.5". */
export function recordMeta(row: TrackRow): string {
  return `${latestRankText(row)} · top 10 on ${row.top10Days} of ${row.reads} reads · median #${row.medianRank}`;
}

export const SPIKERS_HEADING = `Spikers in the latest top ${SPIKER_TOP}`;
export const SPIKERS_EMPTY = `No listing in the latest top ${SPIKER_TOP} is a spiker.`;
export const NEW_WITHIN = `first held a slot within the last ${SPIKER_RECENT_READS} reads`;

/** A spiker's line, around its title: "#6", then "— on 3 of 22 reads · first held a slot within the last 7 reads". */
export function spikerLine(row: TrackRow): { lead: string; tail: string } {
  return { lead: `#${row.latestRank}`, tail: `— on ${row.present} of ${row.reads} reads${row.newWithin7 ? ` · ${NEW_WITHIN}` : ""}` };
}

export const OUT_HEADING = "In the track-record top 10, not in the latest top 10";
export const OUT_EMPTY = "Every listing in the track-record top 10 is in the latest top 10.";

/** "track record #6", title, then "— latest #14 · top 10 on 20 of 30 reads". */
export function outLine(row: TrackRow): { lead: string; tail: string } {
  return { lead: `track record #${row.recordRank}`, tail: `— ${latestRankText(row)} · top 10 on ${row.top10Days} of ${row.reads} reads` };
}

/* ── K-brands ────────────────────────────────────────────────────────── */

export const K_CARD_HEADING = "K-brands in this list";
export const K_EMPTY = `No K-brand listing held a slot in this list's ${TRACK_WINDOW_DAYS} days.`;
export const K_CARD_NOTE = `Every read counts in the ${TRACK_WINDOW_DAYS} days column. ${FLOORS_NOTE}`;
export const BRAND_TABLE_HEADING = "K-brands by share of rank points";
export const BRAND_TABLE_SUB = `Rank points: 101 − its rank on each read, 0 when absent. ${RANK_POINTS_LINE} Class: reads with any of the brand's listings in the top 100. Shares are floors (≥).`;

const NUMBER_WORDS = ["", "one", "two", "three", "four", "five", "six"];

/** "Read in two halves at the market-wide turnover of 8 Oct"; "Read in three parts at the market-wide turnovers of 27 Nov and 1 Dec". */
export function partsHeading(lane: Pick<TrackLane, "k">): string | null {
  const dates = laneSplits(lane);
  if (!dates.length || !kColumns(lane).some((c) => c.part != null)) return null;
  const days = andList(dates.map(dayMonthLabel));
  return dates.length === 1
    ? `Read in two halves at the market-wide turnover of ${days}`
    : `Read in ${NUMBER_WORDS[dates.length + 1] ?? dates.length + 1} parts at the market-wide turnovers of ${days}`;
}

/** The K card's columns: each part a row prints a value in, then the 30 days, each with its reads. */
export function kColumns(lane: Pick<TrackLane, "k">): { head: string; part: number | null }[] {
  const { parts, all, showParts } = lane.k;
  const dates = partDates(laneSplits(lane));
  const drawn = parts.map((p, i) => ({ p, i })).filter(({ p }) => p.shown && (showParts.share || showParts.mean));
  return [
    ...drawn.map(({ p, i }) => ({ head: `${dates[i]} · ${p.reads} reads`, part: i })),
    { head: `${TRACK_WINDOW_DAYS} days · ${all.reads} reads`, part: null },
  ];
}

/** The K card's two rows, cell by cell under `kColumns` ("" where a row prints no value). */
export function kRows(lane: Pick<TrackLane, "k">): { label: string; cells: string[] }[] {
  const { parts, all, showParts } = lane.k;
  const cols = kColumns(lane);
  const cell = (show: boolean, of: (p: KPart) => string) => cols.map((c) => (c.part == null ? of(all) : show && parts[c.part].shown ? of(parts[c.part]) : ""));
  return [
    { label: "Share of top-10 slots held by K-brands", cells: cell(showParts.share, (p) => kShare(shareOf(p))) },
    { label: "K-brand slots a read (mean)", cells: cell(showParts.mean, (p) => kMeanText(p.kMean)) },
  ];
}

/** A brand's share cells under `kColumns`. */
export function brandCells(lane: Pick<TrackLane, "k">, brand: TrackLane["k"]["brands"][number]): string[] {
  return kColumns(lane).map((c) => (c.part == null ? kShare(brand.all) : brand.parts[c.part] != null ? kShare(brand.parts[c.part]!) : ""));
}

/* ── The payload, as this build reads it ─────────────────────────────── */

/**
 * The payload when it is one this build renders — `view: "track"`, schema 1 —
 * with every optional part defaulted; null for anything else (an old full
 * ledger cached by an older deployment, a future schema, an error body), which
 * the view answers with TRACK_UNAVAILABLE. Never throws.
 */
export function readTrackPayload(x: unknown): TrackRecordPayload | null {
  if (!x || typeof x !== "object") return null;
  const p = x as Partial<TrackRecordPayload>;
  if (p.view !== "track" || p.schema !== 1) return null;
  // A lane missing a block it renders is left out rather than read half-built.
  const lanes = (Array.isArray(p.lanes) ? p.lanes : []).filter((l) => !!l && !!l.window && !!l.counts && !!l.k?.all);
  return {
    ...(p as TrackRecordPayload),
    marketEvents: p.marketEvents ?? [],
    lists: p.lists ?? [],
    splits: p.splits ?? [],
    held: p.held ?? [],
    lanes: lanes.map((l) => ({
      ...l,
      latest: l.latest ?? [],
      record: l.record ?? [],
      spikers: l.spikers ?? [],
      recordTop10Out: l.recordTop10Out ?? [],
      k: { ...l.k, parts: l.k?.parts ?? [], brands: l.k?.brands ?? [], showParts: l.k?.showParts ?? { share: false, mean: false } },
    })),
  };
}
