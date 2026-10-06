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
 * partner is re-read). So a sum takes its R only from a COMPLETE cycle; while
 * a newer one is part-read, a month it has moved carries none, and the others
 * keep the last complete cycle's marks (trade.ts `settled`). A single
 * destination's figures are Korea Customs' own, so they take an R as soon as
 * they are re-read.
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
 * MONTHLY-CYCLE RUNS are the cron's: rows that name an expected month and are
 * not a fill. A fill (scripts/backfill-kb-trade.mjs, its note led by
 * FILL_NOTE) asks for every window holding a cell the store lacks — so it
 * re-reads that window's other months too, and mid-cycle can read a partner's
 * newest window without its older one (a fill plans newest first) — and it
 * never speaks for a cycle, whether or not it names the month (main's fill
 * names it on every row; the long-run fill names it only when its plan
 * reaches the cycle's month). Fills are kept off a cycle's days by rule (no
 * manual trade runs while a cycle is under way), not by this log. A cycle is
 * keyed by the month the run found published (`newestPeriod`): a run that
 * found the expected month not yet out finishes the previous month's cycle.
 *
 * A CYCLE'S STATE IS READ ONLY UP TO THE FIRST RUN OF A NEWER ONE. A run of
 * the older cycle after it — a publication probe that answered empty for the
 * new month one day (an API glitch) and fell back to the older one — finishes
 * nothing: the store already holds the newer cycle's part-read figures, so it
 * cannot date the older cycle's state.
 *
 * THE DAY IT IS READ AS OF (`asOf`). A figure is dated by the KST day its
 * run STARTED (tradeRefresh `firstSeen`), not by the time, and a run row by
 * the time it ended, at most RUN_MAX_MS later. So the complete cycle's state
 * is rebuilt as of the END of a day: the complete run's own day, unless a
 * later run stored figures that may be dated that day — then the day before,
 * if no run up to and including the complete one stored any that may be
 * dated the complete run's day. Otherwise there is no such day (null): a
 * cron run that completed the cycle and a manual run of the next, both
 * storing figures on one KST day, cannot be told apart.
 *
 * NOT DETECTABLE HERE — so the Reference claims only "runs that finished with
 * no failed re-read" (trade.ts REVISION_SCOPE):
 *  · A cycle blocked by a failed older window is superseded once a later
 *    cycle completes; that later cycle's window no longer holds the blocked
 *    cycle's oldest month, so the failed window is never re-read and the
 *    sums there compare as they stand.
 *  · A run that stored figures but wrote no row (stopped at the time limit,
 *    or its row write failed) is not in the log; trade.ts `settleMode` reads
 *    one from the cells instead — a World month newer than the complete
 *    cycle's with nothing pending.
 * (A run cut short by its budget between a line's two windows no longer
 * leaves the older one unread without naming it: the cron plans each line's
 * older window first — tradePlan `planQueries` — so a cut leaves the line
 * without the new month, and the next run re-reads both.)
 */

/** A fill's run row starts its note with this (scripts/backfill-kb-trade.mjs `label`). */
export const FILL_NOTE = "backfill";

/** Whether a run row is a fill's, which never speaks for a cycle. */
export function isFillRun(r: TradeRunRow): boolean {
  return r.note === FILL_NOTE || (r.note?.startsWith(`${FILL_NOTE} ·`) ?? false);
}

/** Months a cycle re-reads: the new month and the twelve before it (the cron's trailing 13). */
export const CYCLE_REREAD_MONTHS = 13;

export interface CycleState {
  /**
   * The newest complete cycle: its month, and `asOf` — the KST day at whose
   * end the store held what it held when the cycle completed, the day its
   * figures are rebuilt as of (companyFold `cellsAsOf`). `asOf` is null when
   * no day's end can be told from a later run's figures (see the header).
   * Null when no cycle in the runs read is complete.
   */
  complete: { month: Period; asOf: string | null } | null;
  /**
   * Monthly-cycle runs after the complete one that may have written figures —
   * a newer cycle under way (or ended incomplete), or a later run of the same
   * cycle: the months their re-reads cover. Null when there are none.
   */
  pending: { month: Period; window: Period[] } | null;
}

/**
 * The longest a monthly-cycle run lasts, from its start (the day its figures
 * are dated) to its run row: the cron route's `maxDuration`
 * (app/api/cron/kbeauty-trade/route.ts, a literal there; a test pins the two).
 */
export const RUN_MAX_MS = 300_000;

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
  return runs.filter((r) => r.expectedPeriod != null && r.newestPeriod != null && !isFillRun(r)).sort((a, b) => (a.ranAt < b.ranAt ? -1 : a.ranAt > b.ranAt ? 1 : 0));
}

/** The KST days a run's figures may be dated: from the day it may have started (RUN_MAX_MS before its row) to its row's day. */
function figureDays(r: TradeRunRow): { from: string; to: string } {
  const end = new Date(r.ranAt);
  return { from: kstDate(new Date(end.getTime() - RUN_MAX_MS)).iso, to: kstDate(end).iso };
}

/** The calendar day before an ISO day. */
function dayBefore(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * The day the complete cycle's state is read as of (see the header): the
 * latest of the complete run's day and the day before it at whose end every
 * figure stored up to the complete run is in, and none stored after it.
 */
function settledAsOf(rs: TradeRunRow[], complete: TradeRunRow): string | null {
  const stored = rs.filter((r) => r.inserted > 0);
  const upTo = stored.filter((r) => r.ranAt <= complete.ranAt);
  const later = stored.filter((r) => r.ranAt > complete.ranAt);
  const day = runDay(complete);
  for (const end of [day, dayBefore(day)]) {
    if (upTo.every((r) => figureDays(r).to <= end) && later.every((r) => figureDays(r).from > end)) return end;
  }
  return null;
}

export function releaseCycleState(runs: TradeRunRow[]): CycleState {
  const rs = cycleRuns(runs);
  let complete: { month: Period; run: TradeRunRow } | null = null;
  for (const month of [...new Set(rs.map((r) => r.newestPeriod!))].sort().reverse()) {
    // Only up to the first run of a newer cycle (see the header).
    const newer = rs.findIndex((r) => r.newestPeriod! > month);
    const own = (newer < 0 ? rs : rs.slice(0, newer)).filter((r) => r.newestPeriod === month);
    let last: TradeRunRow | null = null;
    for (const r of own) {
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
  return { complete: { month: complete.month, asOf: settledAsOf(rs, complete.run) }, pending };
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
