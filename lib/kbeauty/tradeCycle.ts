import { addMonths, kstDate, periodRange, type Period } from "./tradePeriods";
import { NAMED_PARTNERS, WORLD } from "./tradeRegions";
import type { TradeCell, TradeRunRow, TradeVintage } from "./tradeTypes";

/**
 * Release cycles, read from the run log — when Rest of world and the blocs may
 * take an R mark. Pure and client-safe.
 *
 * WHY. Each monthly cycle re-reads the trailing 13 months destination by
 * destination over one to three daily runs: World first, then the named
 * partners in region order. A SUM of separately read destinations — Rest of
 * world (World less every named partner) and each bloc — is therefore part
 * re-read for a day or two: World's new figures less the partners' old ones.
 * Compared with its first figure, such a sum shows a "revision" Korea Customs
 * never made (Rest of world absorbs every partner's revision before that
 * partner is re-read). So a sum takes its R only from a COMPLETE cycle, and
 * while a newer one is part-read it keeps the state of the last complete one
 * (trade.ts `settled`). A single destination's figures are Korea Customs'
 * own, so they take an R as soon as they are re-read.
 *
 * A CYCLE IS COMPLETE at a run of it that answered every call it was due
 * (status ok, or up to date) when no run of the cycle up to then failed to
 * re-read an OLDER window — a window ending before the cycle's month. A
 * failed NEWEST window leaves its partner and line without the new month, so
 * the next run re-reads every window of that line again (tradePlan
 * `planQueries`) and the failure heals; a failed older window is not asked
 * for again that cycle, and looks exactly like "unchanged". A key that cannot
 * be read (the "+N more" overflow) counts as such a failure.
 *
 * NOT DETECTABLE HERE. A run cut short by its budget between a line's newest
 * and older window leaves that older window unread without naming it (it is
 * neither failed nor due again). The run row counts such calls only as "left",
 * so they cannot be told from calls the next run did take up.
 *
 * Monthly-cycle runs are the rows that name an expected month; a history fill
 * writes none (tradeRefresh.ts) and never speaks for a cycle. A cycle is keyed
 * by the month the run found published (`newestPeriod`): a run that found the
 * expected month not yet out finishes the previous month's cycle.
 */

/** Months a cycle re-reads: the new month and the twelve before it (the cron's trailing 13). */
export const CYCLE_REREAD_MONTHS = 13;

export interface CycleState {
  /** The newest complete cycle: its month and the KST day of its last complete run. Null when no cycle in the runs read is complete. */
  complete: { month: Period; day: string } | null;
  /**
   * Monthly-cycle runs after the complete one that may have written figures —
   * a newer cycle under way (or ended incomplete), or a later run of the same
   * cycle: the months their re-reads cover. Null when there are none.
   */
  pending: { month: Period; window: Period[] } | null;
}

const KEY = /^([A-Z]{2}|WORLD):[0-9]+:(\d{4}-\d{2})\.\.(\d{4}-\d{2}) \(/;
const READ = new Set([WORLD, ...NAMED_PARTNERS]);

/** Whether a failed key leaves an older window of cycle `month` unread for the rest of the cycle. */
export function failedOlderWindow(key: string, month: Period): boolean {
  const m = KEY.exec(key);
  if (!m) return true;
  if (!READ.has(m[1])) return false;
  const to = m[3];
  return to < month && to >= addMonths(month, -(CYCLE_REREAD_MONTHS - 1));
}

/** The KST day of a run row. */
export function runDay(r: TradeRunRow): string {
  return kstDate(new Date(r.ranAt)).iso;
}

/** The monthly-cycle runs, oldest first. */
function cycleRuns(runs: TradeRunRow[]): TradeRunRow[] {
  return runs.filter((r) => r.expectedPeriod != null && r.newestPeriod != null).sort((a, b) => (a.ranAt < b.ranAt ? -1 : a.ranAt > b.ranAt ? 1 : 0));
}

export function releaseCycleState(runs: TradeRunRow[]): CycleState {
  const rs = cycleRuns(runs);
  const byMonth = new Map<Period, TradeRunRow[]>();
  for (const r of rs) {
    const xs = byMonth.get(r.newestPeriod!);
    if (xs) xs.push(r);
    else byMonth.set(r.newestPeriod!, [r]);
  }
  let complete: { month: Period; run: TradeRunRow } | null = null;
  for (const month of [...byMonth.keys()].sort().reverse()) {
    let last: TradeRunRow | null = null;
    for (const r of byMonth.get(month)!) {
      if (r.failedKeys.some((k) => failedOlderWindow(k, month))) break;
      if (r.status === "ok" || r.status === "up_to_date") last = r;
    }
    if (last) {
      complete = { month, run: last };
      break;
    }
  }
  if (!complete) return { complete: null, pending: null };
  const after = rs.filter((r) => r.ranAt > complete!.run.ranAt && (r.newestPeriod! > complete!.month || r.inserted > 0));
  let pending: CycleState["pending"] = null;
  if (after.length) {
    const months = after.map((r) => r.newestPeriod!).sort();
    const hi = months[months.length - 1];
    pending = { month: hi, window: periodRange(addMonths(months[0], -(CYCLE_REREAD_MONTHS - 1)), hi) };
  }
  return { complete: { month: complete.month, day: runDay(complete.run) }, pending };
}

/**
 * What the last monthly-cycle run stored, by kind — the Exports feed line
 * (maintainers only). `rows` are the figures first seen on that run's day in
 * its cycle's re-read window; `cells` the store's latest view, which says
 * whether a figure had an earlier one. Null when the kinds do not add up to
 * what the run row says it stored (another run that day, or a run that wrote
 * outside the window): the line then gives the total only.
 */
export interface StoredByKind {
  total: number;
  newMonth: number;
  changed: number;
  earlier: number;
}

export function storedByKind(run: TradeRunRow, rows: TradeVintage[], cells: TradeCell[]): StoredByKind | null {
  if (run.newestPeriod == null) return null;
  const day = runDay(run);
  const vintages = new Map(cells.map((c) => [`${c.partner}|${c.hs10}|${c.period}`, c.vintages]));
  const out: StoredByKind = { total: run.inserted, newMonth: 0, changed: 0, earlier: 0 };
  for (const r of rows) {
    if (r.firstSeen !== day) continue;
    if ((vintages.get(`${r.partner}|${r.hs10}|${r.period}`) ?? 1) > 1) out.changed += 1;
    else if (r.period === run.newestPeriod) out.newMonth += 1;
    else out.earlier += 1;
  }
  return out.newMonth + out.changed + out.earlier === run.inserted ? out : null;
}

/** The re-read window of a run's cycle: the months its figures can be in. */
export function cycleWindow(month: Period): Period[] {
  return periodRange(addMonths(month, -(CYCLE_REREAD_MONTHS - 1)), month);
}
