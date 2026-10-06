import { lineExists } from "./tradeCodes";
import { addMonths, monthsBetween, periodRange, type Period } from "./tradePeriods";

/**
 * What to ask the API for, and what to bank from its answers. Pure — the cron
 * and the backfill share it, and the tests pin it without a network.
 *
 * THE STORE IS APPEND-ONLY AND VINTAGED. A cell is (partner, HS line, month).
 * A row is written only when the cell is new or its value or weight differs
 * from the latest row banked for it, so KCS's monthly re-statements become
 * dated vintages and an unchanged re-read writes nothing.
 *
 * ZEROS ARE BANKED, AND ONLY PROVEN ONES. A successful call that returns no
 * line for a (line, month) it covered means no exports that month — and that
 * zero is written, because without it "read, nothing shipped" and "never
 * read" are the same absence, and a region total could not tell a quiet
 * member from an unread one. A zero is proven only for a month KCS has
 * PUBLISHED (the publication probe decides that, never the calendar alone): a
 * month not yet released also comes back empty, and banking that as zero
 * would fabricate a collapse. A failed call writes nothing at all.
 */

export const SOURCE = "kcs" as const;
export const FLOW = "export" as const;

/** A row of kb_trade_obs, as written. */
export interface ObsRow {
  source: typeof SOURCE;
  flow: typeof FLOW;
  hs10: string;
  partner: string;
  period: Period;
  value_usd: number;
  qty_kg: number;
  first_seen: string;
}

export interface CellValue {
  value: number;
  qty: number;
}

/** partner|hs10|period → the latest banked vintage. */
export type LatestMap = Map<string, CellValue>;

export function cellKey(partner: string, hs10: string, period: Period): string {
  return `${partner}|${hs10}|${period}`;
}

/** One query and the lines it answers for. */
export interface PlannedQuery {
  partner: string;
  hsSgn: string;
  codes: string[];
  from: Period;
  to: Period;
}

/** How a failed query is named in the run row: "US:3304991000:2025-08..2026-07". */
export function queryKey(q: Pick<PlannedQuery, "partner" | "hsSgn" | "from" | "to">): string {
  return `${q.partner}:${q.hsSgn}:${q.from}..${q.to}`;
}

/**
 * Which hsSgn values cover `codes`. Exact mode asks for each 10-digit line on
 * its own. Heading mode asks once per 4-digit heading holding two or more of
 * the lines — valid ONLY once the API is confirmed to expand a heading into
 * its 10-digit lines (key-day checklist 3); a lone line stays exact, so the
 * device line never pulls the whole of 8543.
 */
export function queryGroups(codes: string[], mode: "exact" | "heading"): { hsSgn: string; codes: string[] }[] {
  if (mode === "exact") return codes.map((c) => ({ hsSgn: c, codes: [c] }));
  const byHeading = new Map<string, string[]>();
  for (const c of codes) byHeading.set(c.slice(0, 4), [...(byHeading.get(c.slice(0, 4)) ?? []), c]);
  const out: { hsSgn: string; codes: string[] }[] = [];
  for (const [heading, cs] of byHeading) {
    if (cs.length >= 2) out.push({ hsSgn: heading, codes: cs });
    else out.push({ hsSgn: cs[0], codes: cs });
  }
  return out;
}

/** [from..to] cut into windows of at most `max` months, NEWEST FIRST — the
 *  months that matter most are asked for first, so a backfill cut short by
 *  its budget has banked the recent end. (The monthly refresh takes each
 *  line's windows oldest first: planQueries, ORDER.) */
export function windows(from: Period, to: Period, max: number): [Period, Period][] {
  const out: [Period, Period][] = [];
  let end = to;
  while (monthsBetween(from, end) >= 0) {
    const start = monthsBetween(from, end) + 1 > max ? addMonths(end, -(max - 1)) : from;
    out.push([start, end]);
    end = addMonths(start, -1);
  }
  return out;
}

export interface PlanInput {
  /** In priority order — World first, then partners as the regions list them. */
  partners: string[];
  codes: string[];
  from: Period;
  to: Period;
  mode: "exact" | "heading";
  maxWindowMonths: number;
  /**
   * `fill` (the backfill): each window is due on its own when any cell in it
   * is missing, so an interrupted backfill resumes where it stopped.
   * `refresh` (the monthly cycle): the same, AND when a partner-group lacks a
   * banked cell for `to` — a month not yet taken in — EVERY window of
   * [from..to] is re-read, so KCS's re-statements (it re-states data through
   * the previous month every month) land as vintages for the months in that
   * range; a month older than `from` is not re-read. The fill rule is kept inside refresh on purpose: without it,
   * a window that failed on the run that banked the new month would never be
   * asked for again (the group is no longer "missing `to`"), leaving a
   * permanent hole that reads as an unread member.
   *
   * ORDER. Partners keep priority order (World first). Under `refresh` each
   * partner-line's windows go OLDEST first: the run takes the plan in order
   * behind an admission budget (tradeRefresh), so a run cut short can stop
   * between a line's windows, and a line holding `to` is not re-planned. Had
   * its newest window gone first, the cut would leave the line's oldest month
   * unread for the rest of the cycle — no failed key to say so, and Rest of
   * world netting World's re-read of that month against the partner's old
   * figure (tradeCycle.ts). Oldest first, the cut leaves the line without
   * `to`, and the next run re-reads every window of it. Only the order
   * changes, never what is read or banked. `fill` keeps newest first: it
   * completes no cycle, and a backfill cut short should hold the recent end.
   */
  strategy: "refresh" | "fill";
  has: (partner: string, hs10: string, period: Period) => boolean;
}

export function planQueries(p: PlanInput): PlannedQuery[] {
  const out: PlannedQuery[] = [];
  // Newest first; under refresh each line's oldest first (PlanInput `strategy`, ORDER).
  const wins = p.strategy === "refresh" ? windows(p.from, p.to, p.maxWindowMonths).reverse() : windows(p.from, p.to, p.maxWindowMonths);
  for (const partner of p.partners) {
    for (const g of queryGroups(p.codes, p.mode)) {
      const newMonth = p.strategy === "refresh" && g.codes.some((c) => lineExists(c, p.to) && !p.has(partner, c, p.to));
      for (const [from, to] of wins) {
        const hole = periodRange(from, to).some((per) => g.codes.some((c) => lineExists(c, per) && !p.has(partner, c, per)));
        if (newMonth || hole) out.push({ partner, hsSgn: g.hsSgn, codes: g.codes, from, to });
      }
    }
  }
  return out;
}

export interface ReturnedRow {
  partner: string;
  hs10: string;
  period: Period;
  valueUsd: number;
  qtyKg: number;
}

export interface BankResult {
  insert: ObsRow[];
  /** Cells re-read with the same value and weight — nothing written. */
  unchanged: number;
  /** Cells banked as a proven zero. */
  zeroFilled: number;
  /** Lines the answer carried that the query does not count (a heading's other lines). */
  foreignLines: number;
  /** Months newer than the publication bound — never banked. */
  beyondPublished: number;
}

function same(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
}

/**
 * Turn one successful answer into the rows to insert, updating `latest` in
 * place so a later answer in the same run compares against what this one
 * queued.
 *
 * Throws when the answer does not fit the question — a month outside the
 * window, or (exact mode) a line other than the one asked for. A misfiled row
 * is worse than a missing one: the caller counts the query as failed and
 * banks nothing from it.
 */
export function bankAnswer(a: {
  query: PlannedQuery;
  rows: ReturnedRow[];
  /** Newest month KCS has published — zeros are proven only up to here. */
  publishedThrough: Period;
  /** Oldest month the API holds; no zero is proven before it. */
  floor?: Period;
  latest: LatestMap;
  firstSeen: string;
}): BankResult {
  const { query: q } = a;
  const wanted = new Set(q.codes);
  const exact = q.codes.length === 1 && q.hsSgn === q.codes[0];
  const got = new Map<string, ReturnedRow>();
  let foreignLines = 0;
  let beyondPublished = 0;

  for (const r of a.rows) {
    if (r.partner !== q.partner) throw new Error(`${queryKey(q)}: answer carries partner ${r.partner}`);
    if (r.period < q.from || r.period > q.to) throw new Error(`${queryKey(q)}: answer carries ${r.period}, outside the window`);
    if (exact && r.hs10 !== q.hsSgn) {
      throw new Error(`${queryKey(q)}: asked for ${q.hsSgn}, got line ${r.hs10} — the API may aggregate; refusing to file it`);
    }
    if (!exact && (r.hs10.length !== 10 || !r.hs10.startsWith(q.hsSgn))) {
      throw new Error(`${queryKey(q)}: heading query returned line "${r.hs10}" — not an expansion to 10-digit lines; switch hsQueryMode back to "exact"`);
    }
    if (!wanted.has(r.hs10)) {
      foreignLines += 1;
      continue;
    }
    if (r.period > a.publishedThrough) {
      beyondPublished += 1;
      continue;
    }
    got.set(`${r.hs10}|${r.period}`, r);
  }

  const insert: ObsRow[] = [];
  let unchanged = 0;
  let zeroFilled = 0;
  const lo = a.floor && a.floor > q.from ? a.floor : q.from;
  const hi = a.publishedThrough < q.to ? a.publishedThrough : q.to;
  for (const code of q.codes) {
    for (const period of periodRange(lo, hi)) {
      const r = got.get(`${code}|${period}`);
      if (!r && !lineExists(code, period)) continue;
      const value = r ? r.valueUsd : 0;
      const qty = r ? r.qtyKg : 0;
      const k = cellKey(q.partner, code, period);
      const prev = a.latest.get(k);
      if (prev && same(prev.value, value) && same(prev.qty, qty)) {
        unchanged += 1;
        continue;
      }
      if (!r) zeroFilled += 1;
      a.latest.set(k, { value, qty });
      insert.push({ source: SOURCE, flow: FLOW, hs10: code, partner: q.partner, period, value_usd: value, qty_kg: qty, first_seen: a.firstSeen });
    }
  }
  // Lines that came back for months before the floor (or before a line's
  // declared start) are real data: bank them as returned.
  for (const r of got.values()) {
    if (r.period >= lo && r.period <= hi) continue;
    const k = cellKey(q.partner, r.hs10, r.period);
    const prev = a.latest.get(k);
    if (prev && same(prev.value, r.valueUsd) && same(prev.qty, r.qtyKg)) {
      unchanged += 1;
      continue;
    }
    a.latest.set(k, { value: r.valueUsd, qty: r.qtyKg });
    insert.push({ source: SOURCE, flow: FLOW, hs10: r.hs10, partner: q.partner, period: r.period, value_usd: r.valueUsd, qty_kg: r.qtyKg, first_seen: a.firstSeen });
  }
  return { insert, unchanged, zeroFilled, foreignLines, beyondPublished };
}

/** True when an answer shows exports in `period` — the publication test. A
 *  published month of World or US skincare exports is never zero. */
export function showsMonth(rows: ReturnedRow[], period: Period): boolean {
  return rows.some((r) => r.period === period && r.valueUsd > 0);
}
