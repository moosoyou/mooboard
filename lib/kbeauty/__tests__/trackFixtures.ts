import { buildHistory, calendarDates, type ShelfHistory } from "../history";
import type { ShelfCapture, ShelfSlot } from "../shelf";
import { buildTrackRecord, foldLane, type LaneDay, type TrackRecordPayload } from "../trackRecord";
import { attribute, resolve } from "./shelfFixtures";

/**
 * Hand-built reads for the Track record (trackRecord.ts): real `buildHistory`
 * folds over 100-slot ladders, so every presence, order, spiker, gate and part
 * a test names can be checked by hand. Brands and owners are shelfFixtures'
 * (a title's first word is its brand: medicube → APR, Anua → The Founders, …).
 */

/** A slot on a ladder: an ASIN with a title, or an untitled one. */
export type Slot = { asin: string; title?: string };
export const K = (asin: string, title: string): Slot => ({ asin, title });
export const bare = (asin: string): Slot => ({ asin });

/**
 * A full 100-slot ladder: `place[rank]` puts a listing at a rank; every other
 * rank is non-K filler "F<n>" — the same ASIN at the same rank every day,
 * renamed by `shift` (a shift of N swaps N filler ASINs for new ones: N%
 * churn). `depth` under 95 makes a short read that fails validation.
 */
export function ladder(market: string, date: string, place: Partial<Record<number, Slot>>, shift = 0, depth = 100, node = "beauty"): ShelfCapture {
  const slots: ShelfSlot[] = [];
  for (let rank = 1; rank <= depth; rank++) {
    const p = place[rank];
    if (p) slots.push(p.title ? { rank, asin: p.asin, title: p.title } : { rank, asin: p.asin });
    else slots.push({ rank, asin: `F${market}${String(rank + shift).padStart(4, "0")}`, title: `Filler product ${rank + shift}` });
  }
  return { marketplace: market, node, date, expectedSlots: 100, slots };
}

export type DayFn = (date: string, i: number) => { place?: Partial<Record<number, Slot>>; shift?: number; depth?: number; extra?: ShelfSlot[] } | null;

export interface Read {
  captures: Record<string, Record<string, ShelfCapture>>;
  runs: { marketplace: string; captureDate: string; status: string; error: string | null }[];
  ledger: ShelfHistory;
}

/** A read of `node` over [from, to]: each market's day function gives the day's ladder, or null for a day not read. */
export function readOf(from: string, to: string, markets: Record<string, DayFn>, runs: Read["runs"] = [], node = "beauty"): Read {
  const captures: Record<string, Record<string, ShelfCapture>> = {};
  for (const [m, day] of Object.entries(markets)) {
    captures[m] = {};
    calendarDates(from, to).forEach((d, i) => {
      const x = day(d, i);
      if (!x) return;
      const c = ladder(m, d, x.place ?? {}, x.shift ?? 0, x.depth ?? 100, node);
      for (const e of x.extra ?? []) c.slots.push(e);
      captures[m][d] = c;
    });
  }
  return { captures, runs, ledger: buildHistory({ node, captures, runs, attribute, resolve }) };
}

/** kb_lane_day rows for a read, as the view computes them from kb_slot (slots, distinct ranks). */
export function laneDaysOf(read: Pick<Read, "captures">, node = "beauty"): LaneDay[] {
  const out: LaneDay[] = [];
  for (const [m, byDate] of Object.entries(read.captures))
    for (const [d, c] of Object.entries(byDate)) out.push({ marketplace: m, node, capture_date: d, slots: c.slots.length, ranks: new Set(c.slots.map((s) => s.rank)).size });
  return out.sort((a, b) => a.marketplace.localeCompare(b.marketplace) || a.capture_date.localeCompare(b.capture_date));
}

/** Banked dates every day of [from, to] — a lane's whole-history bank where the read is only its tail. */
export function bankedDays(market: string, from: string, to: string, node = "beauty"): LaneDay[] {
  return calendarDates(from, to).map((d) => ({ marketplace: market, node, capture_date: d, slots: 100, ranks: 100 }));
}

/** Fold one market of a read, with the bank and the newest read defaulting to the read's own. */
export function fold(read: Read, market: string, opts: { banked?: string[]; newestRead?: string; firstDates?: Record<string, string> | null; since?: string } = {}) {
  const cal = read.ledger.calendar[market];
  const newest = Object.values(read.ledger.calendar).map((c) => c.observed.at(-1) ?? "").sort().at(-1)!;
  return foldLane({
    market,
    calendar: cal,
    backdrop: read.ledger.backdrop[market] ?? [],
    captures: read.captures[market],
    events: read.ledger.marketEvents,
    attribute,
    resolve,
    banked: opts.banked ?? cal.observed,
    newestRead: opts.newestRead ?? newest,
    since: opts.since,
    firstDates: opts.firstDates ?? null,
  });
}

/** The whole list's answer for a read. */
export function track(read: Read, opts: { laneDays?: LaneDay[]; spans?: Record<string, Record<string, string>>; node?: string } = {}): TrackRecordPayload {
  return buildTrackRecord({
    node: opts.node ?? "beauty",
    ledger: read.ledger,
    captures: read.captures,
    laneDays: opts.laneDays ?? laneDaysOf(read, opts.node ?? "beauty"),
    spans: opts.spans ?? {},
    attribute,
    resolve,
    version: "test",
  });
}

export const WEST = ["US", "UK", "DE", "FR", "ES"] as const;

/**
 * A list read 20 Aug – `to` in the five Western markets and Japan: 40% of
 * every Western list turns over on 8 Oct (a market-wide turnover); medicube
 * and Anua hold the top 10 throughout, Joseon joins it from 8 Oct; an
 * untitled listing sits at #15; Spain's #6 is a spiker from 19 Oct; the UK's
 * latest read is a day behind; Germany is not read after 15 Oct.
 */
export function saleListRead(to = "2026-10-21", opts: { back?: string } = {}): Read {
  const day = (m: string): DayFn => (d) => {
    if (m === "UK" && d === to) return null;
    if (m === "DE" && d > "2026-10-15") return null;
    const shift = (d >= "2026-10-08" ? 40 : 0) - (opts.back && d >= opts.back ? 40 : 0);
    const place: Partial<Record<number, Slot>> = { 2: K(`MC${m}`, "medicube Zero Pore Pad"), 4: K(`AN${m}`, "Anua Heartleaf toner"), 15: bare(`UNT${m}`) };
    if (d >= "2026-10-08" && (!opts.back || d < opts.back)) place[9] = K(`JS${m}`, "Joseon Relief Sun");
    if (m === "ES" && d >= "2026-10-19") place[6] = K("SPKES", "COSRX Snail Mucin");
    return { shift, place };
  };
  return readOf("2026-08-20", to, { ...Object.fromEntries(WEST.map((m) => [m, day(m)])), JP: () => ({ place: { 3: K("MCJP", "medicube Zero Pore Pad") } }) });
}

/** `saleListRead` folded into the list's answer, with the newness test's spans for Spain. */
export function salePayload(to = "2026-10-21", opts: { back?: string } = {}): TrackRecordPayload {
  const r = saleListRead(to, opts);
  return track(r, { spans: { ES: { SPKES: plusDays(to, -2) } } });
}

const plusDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
