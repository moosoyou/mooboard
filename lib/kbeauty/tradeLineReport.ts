import type { HsLine } from "./tradeCodes";
import { periodRange, periodYear, type Period } from "./tradePeriods";
import type { TradeCell } from "./tradeTypes";

/**
 * The backfill's line report: for each declared line, the first and last month
 * the bank holds World exports for it, and every calendar year it holds no
 * World exports at all. Pure, so the guard it implements is pinned by a test.
 *
 * WHY THE ZERO YEAR IS THE FLAG. The API answers a code that does not exist —
 * mistyped, not yet created, already deleted — exactly as it answers a real
 * line with no trade: HTTP 200, code 00, no items. The writer banks either as
 * a proven zero, so a wrong or not-in-force code is invisible in the store
 * except as a run of zeros. A whole calendar year with no World export at all
 * is the tell worth a look — a flag to check, not a verdict: a few small lines
 * have months with no trade before 2013 (3307901000 depilatories, 3401111000
 * medicated soap), and a check of the code's HSK table settles it. A line that
 * existed for only part of a year (its `since` inside it) is not judged on that
 * year.
 */

export interface LineReportRow {
  hs10: string;
  titleEn: string;
  /** The line's declared first month, if any. */
  since?: Period;
  /** First and last banked month with World exports above zero. */
  first: Period | null;
  last: Period | null;
  /** Calendar years the line existed for in full, banked for all twelve months, with no World exports in any. */
  zeroYears: number[];
  /** What a maintainer should check, in words; empty when nothing. */
  flags: string[];
}

export interface LineReport {
  /** Oldest and newest banked World month across every line. */
  oldest: Period | null;
  newest: Period | null;
  rows: LineReportRow[];
}

/** `cells`: World's banked cells (other partners are ignored). */
export function lineReport(cells: TradeCell[], lines: HsLine[]): LineReport {
  const world = cells.filter((c) => c.partner === "WORLD");
  let oldest: Period | null = null;
  let newest: Period | null = null;
  const byLine = new Map<string, Map<Period, number>>();
  for (const c of world) {
    if (oldest == null || c.period < oldest) oldest = c.period;
    if (newest == null || c.period > newest) newest = c.period;
    let m = byLine.get(c.hs10);
    if (!m) byLine.set(c.hs10, (m = new Map()));
    m.set(c.period, c.value);
  }
  const rows = lines.map((l): LineReportRow => {
    const m = byLine.get(l.hs10) ?? new Map<Period, number>();
    const shown = [...m].filter(([, v]) => v > 0).map(([p]) => p).sort();
    const row: LineReportRow = { hs10: l.hs10, titleEn: l.titleEn, since: l.since, first: shown[0] ?? null, last: shown.at(-1) ?? null, zeroYears: [], flags: [] };
    if (oldest && newest) {
      for (let y = periodYear(oldest); y <= periodYear(newest); y++) {
        const months = periodRange(`${y}-01`, `${y}-12`);
        if (l.since && l.since > months[0]) continue;
        if (months.every((p) => m.has(p)) && months.every((p) => m.get(p) === 0)) row.zeroYears.push(y);
      }
    }
    if (m.size && !shown.length) row.flags.push("no World exports in any banked month — a mistyped or not-in-force code?");
    else if (row.zeroYears.length) row.flags.push(`no World exports in ${yearRuns(row.zeroYears)} — check the code was in force (a late line needs a \`since\` and a CODE_SPLITS entry)`);
    return row;
  });
  return { oldest, newest, rows };
}

/** "2003–2005, 2009". */
export function yearRuns(years: number[]): string {
  const out: string[] = [];
  let i = 0;
  while (i < years.length) {
    let j = i;
    while (j + 1 < years.length && years[j + 1] === years[j] + 1) j++;
    out.push(i === j ? String(years[i]) : `${years[i]}–${years[j]}`);
    i = j + 1;
  }
  return out.join(", ");
}
