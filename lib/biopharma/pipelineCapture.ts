import { diffPipeline, type PipelineChange, type ProgramRow } from "./pipelineDiff";
import type { PipelineCoverage } from "./pipelineStats";

/**
 * Capture planning — what the pipeline-snapshots cron does with one company's
 * fresh read, given what is already banked. Pure: the cron does the I/O, every
 * decision is made here and pinned by tests.
 *
 * THREE WAYS A READ CAN BE WRONG TO DIFF, and each one used to reach the feed:
 *
 * 1. TRUNCATED. The reader stopped at its page/time cap with pages outstanding
 *    (see pipeline.ts). A partial matrix diffed against a full one is a wall of
 *    false "asset gone". It is not banked and not diffed; the run log records it
 *    as `truncated`, and the prior capture stands — exactly like `collapsed`.
 *    Not banking it is deliberate: pipeline_program then only ever holds whole
 *    reads, so the next full read diffs across the gap against the last whole
 *    one and loses no movement, and nothing downstream can mistake a partial
 *    matrix for a complete one. Nothing is lost for display either: the banked
 *    matrix is read ONLY as a diff base (getLatestPrograms); what the Pipeline
 *    tab shows is the live read, which carries its own "partial" label.
 *
 * 2. LEGACY TRUNCATED. Every capture banked before the paged reader shipped was
 *    ONE unsorted page of 200 trials. For a sponsor with more active trials than
 *    that, the banked capture is a random slice of its registry. The first full
 *    read diffed against it would emit one last wave of false "asset new" — so
 *    it is banked as a `rebaseline` instead: the new diff base, no changes.
 *
 * 3. SPONSOR REMAPPED. GSK and Zai Lab were resolved to the wrong CT.gov
 *    sponsor query until the same release (see SPONSOR_QUERY_FIXES in
 *    catalystCalendar.ts). GSK's legacy captures hold 3 subsidiary trials and
 *    3 programs; its first correct read holds 162 trials and 119 programs, all
 *    of which a diff would call new. Same treatment: `rebaseline`. Zai Lab is
 *    NOT in SPONSOR_REMAPPED although its query changed too: every legacy read
 *    was empty (24 `empty` runs, 0 pipeline_program rows, checked 2026-09-28),
 *    so it has no legacy capture to distrust and simply baselines. Listing it
 *    would distrust its own switch-day baseline the next day (a switch-day
 *    capture is vouched for only by a rebaseline — see below), re-baseline it
 *    with a false "different query" note, and name it as legacy noise forever.
 *
 * 4. ASSET PARSER CHANGED. pickAsset's intervention-type pattern never matched
 *    CT.gov's COMBINATION_PRODUCT (see DRUG_TYPE_RE in pipelineStats.ts), so
 *    every drug-device combination was dropped until the fix. Fixing it changes
 *    what a read yields for the sponsors that run such trials — new assets, and
 *    renames where a combination is now the first drug listed. Diffed across the
 *    fix, that is a one-off wave of false "asset new/gone". Those sponsors are
 *    banked once as `reparse`: a new diff base, no changes. Unlike `rebaseline`,
 *    it does NOT mark the sponsor's earlier changes as noise — its legacy diffs
 *    compared like with like (the parser was consistently wrong on both sides),
 *    so they stay in the feed. When a sponsor needs both, `rebaseline` wins: its
 *    legacy history is noise for the other reason.
 *
 * HOW A LEGACY CAPTURE IS RECOGNISED WITHOUT A SCHEMA CHANGE. pipeline_run has
 * no reader-version column, and the old reader's captures look like any other.
 * Nor does a banked capture show the cap it was read at: the attribution guard
 * and aggregation drop trials after the read, so AZN's legacy captures hold 137
 * distinct NCT ids, not 200 (MRK 198, LLY 193 — measured 2026-09-27). The one
 * reliable size signal is today's full read: CT.gov's total for the query.
 * But only the paged reader ever writes the statuses `rebaseline` and
 * `truncated`, and every sponsor over the old cap gets one on its first paged
 * read. So the run log dates the switch:
 *   - a capture on or after the symbol's OWN first `rebaseline` is paged;
 *   - a capture dated strictly AFTER the first day any paged-only status was
 *     written anywhere is paged (no legacy run can happen after that day — this
 *     is what keeps a brand-new symbol, or one that crosses 200 trials later,
 *     from being re-baselined a second time);
 *   - anything else is legacy. It is still a fine diff base when the old page
 *     held the sponsor's whole registry (total <= 200) and the sponsor query did
 *     not change — re-baselining those would silently swallow a real day of
 *     movement for ~40 companies.
 * "Strictly after" rather than "on or after" because the day the paged reader
 * first runs can also hold a legacy capture (the scheduled run fires before a
 * deploy, a manual run fires after it).
 *
 * The rule's two blind spots, both one-offs at the cap. A sponsor that sat above
 * 200 trials in the legacy era but at or below it on its first paged read is
 * diffed against a slightly short legacy page — at the measured counts (Roche
 * 201, Janssen 196) a trial or two, once. And the mirror case: a sponsor at or
 * below 200 on the switch day that crosses it the very next day is re-baselined
 * once, because a switch-day capture is vouched for only by its own rebaseline
 * — one day of that sponsor's movement goes unreported. And the rule assumes
 * the old reader never runs again:
 * running this reader non-dry against production data from anywhere but the
 * deployed cron (a preview deploy, a laptop) before the merge would date the
 * switch too early. Use `?dry=1` for that.
 */

/** Page size of the legacy single-page reader. */
export const LEGACY_PAGE_CAP = 200;

/**
 * Tickers whose CT.gov sponsor query changed in the same release as the paged
 * reader AND that have legacy captures banked under the old query. Those read a
 * different registry slice, whatever its size. A remapped ticker with no legacy
 * capture (ZLAB — see header) must not be listed. Only consulted for legacy
 * priors, so it is inert once each has been re-baselined; kept rather than
 * deleted so the rule stays explainable.
 *
 * It cannot carry a LATER query fix (e.g. a future 207940.KS correction): by
 * then every prior is a paged capture, which is trusted before this set is
 * read. A later remap needs a date-keyed rule instead — symbol -> date the
 * query changed, priors before that date untrusted.
 */
export const SPONSOR_REMAPPED: ReadonlySet<string> = new Set(["GSK"]);

/**
 * Tickers whose read changes under the combination-product fix (header, case 4),
 * with every capture dated before `before` made by the old parser. Measured
 * 2026-09-28 by reading all 50 covered tickers under both patterns (production
 * on the old one, the fix locally, same paged reader): programs changed for
 * JNJ (+1 -2), RO.SW (+3 -2), AZN (+12 -1), GSK (+5 -1), 4578.T (+1), ARGX (+3),
 * MRK.DE (+1 -1), HALO (0 -> 1) and ZLAB (+1); the other 41 were identical.
 * HALO and ZLAB are left out for the reason ZLAB is left out of
 * SPONSOR_REMAPPED: nothing was ever banked for them, so they simply baseline.
 * AZN, GSK and (while it holds more than 200 trials) RO.SW re-baseline anyway.
 *
 * `before` is the first capture date the fixed parser can write: the fix
 * deployed 2026-09-28 ahead of that evening's 22:30 UTC run, whose capture date
 * is the KST day, 2026-09-29. A capture on or after it is trusted as usual —
 * which also means this set cannot carry a LATER parser change; give that its
 * own date.
 */
export const PARSER_REPARSE: { before: string; symbols: ReadonlySet<string> } = {
  before: "2026-09-29",
  symbols: new Set(["JNJ", "RO.SW", "AZN", "GSK", "4578.T", "ARGX", "MRK.DE"]),
};

/** Run statuses only the paged reader writes — the evidence the switch happened. */
export const PAGED_ONLY_STATUSES = ["rebaseline", "truncated", "reparse"] as const;

export interface EraRun {
  symbol: string;
  captureDate: string;
  status: string;
}

export interface PagedEra {
  /** First capture date on which any paged-only status was written; null until
   *  the paged reader has written one. */
  since: string | null;
  /** Each re-baselined symbol's FIRST rebaseline capture date. */
  rebaselined: Map<string, string>;
  /** Each re-parsed symbol's FIRST reparse capture date. Vouches for the
   *  capture like a rebaseline does, but is never legacy noise. */
  reparsed?: Map<string, string>;
}

export function pagedEra(runs: EraRun[]): PagedEra {
  let since: string | null = null;
  const rebaselined = new Map<string, string>();
  const reparsed = new Map<string, string>();
  for (const r of runs) {
    if (!(PAGED_ONLY_STATUSES as readonly string[]).includes(r.status)) continue;
    if (since == null || r.captureDate < since) since = r.captureDate;
    const into = r.status === "rebaseline" ? rebaselined : r.status === "reparse" ? reparsed : null;
    if (!into) continue;
    const first = into.get(r.symbol);
    if (first == null || r.captureDate < first) into.set(r.symbol, r.captureDate);
  }
  return { since, rebaselined, reparsed };
}

/** Was this banked capture made by the paged reader? */
export function isPagedCapture(symbol: string, captureDate: string, era: PagedEra): boolean {
  // A reparse vouches for its own capture exactly as a rebaseline does. Without
  // it, a reparse landing on the switch day would leave that capture "legacy"
  // under the strictly-after rule — and a sponsor sitting at the cap (JNJ, 196)
  // that crossed 200 the next day would be re-baselined as well.
  for (const own of [era.rebaselined.get(symbol), era.reparsed?.get(symbol)]) {
    if (own != null && captureDate >= own) return true;
  }
  return era.since != null && captureDate > era.since;
}

export type PriorTrust = { trusted: true } | { trusted: false; reason: string };

/**
 * May `priorDate`'s capture be diffed against today's full read?
 * `registryTotal` is how many active trials the sponsor query holds today —
 * the proxy for whether the legacy page of 200 held all of them.
 */
export function priorTrust(symbol: string, priorDate: string, registryTotal: number, era: PagedEra): PriorTrust {
  if (isPagedCapture(symbol, priorDate, era)) return { trusted: true };
  if (SPONSOR_REMAPPED.has(symbol)) {
    return { trusted: false, reason: `prior capture ${priorDate} read a different CT.gov sponsor query` };
  }
  if (registryTotal > LEGACY_PAGE_CAP) {
    return {
      trusted: false,
      reason: `prior capture ${priorDate} was one legacy page of ${LEGACY_PAGE_CAP} of ${registryTotal} active trials`,
    };
  }
  return { trusted: true };
}

export type CaptureStatus = "truncated" | "empty" | "baseline" | "rebaseline" | "reparse" | "collapsed" | "ok";

export interface CapturePlan {
  status: CaptureStatus;
  /** Write `next` to pipeline_program. */
  bank: boolean;
  /** Changes to append — non-empty only for `ok`. */
  changes: PipelineChange[];
  /** Why, for pipeline_run.error on the statuses that skip the diff. */
  note?: string;
}

export function planCapture(input: {
  symbol: string;
  next: ProgramRow[];
  coverage: PipelineCoverage | null | undefined;
  prior: { captureDate: string; rows: ProgramRow[] } | null;
  era: PagedEra;
}): CapturePlan {
  const { symbol, next, coverage, prior, era } = input;

  if (coverage?.truncated) {
    return {
      status: "truncated",
      bank: false,
      changes: [],
      note: `truncated: read ${coverage.read} of ${coverage.total ?? "?"} active trials before the page/time cap — not banked, not diffed`,
    };
  }
  if (next.length === 0) return { status: "empty", bank: false, changes: [] };
  if (prior == null) return { status: "baseline", bank: true, changes: [] };

  // No coverage means the read didn't come from the live reader; an unknown
  // total can't vouch for a legacy prior, so it is treated as over the cap.
  const total = coverage?.total ?? coverage?.read ?? Number.POSITIVE_INFINITY;
  const trust = priorTrust(symbol, prior.captureDate, total, era);
  if (!trust.trusted) {
    return { status: "rebaseline", bank: true, changes: [], note: `rebaseline: ${trust.reason} — banked as the new diff base, not diffed` };
  }
  if (PARSER_REPARSE.symbols.has(symbol) && prior.captureDate < PARSER_REPARSE.before) {
    return {
      status: "reparse",
      bank: true,
      changes: [],
      note: `reparse: prior capture ${prior.captureDate} predates the combination-product parser fix — banked as the new diff base, not diffed`,
    };
  }

  const diff = diffPipeline(symbol, prior.rows, next);
  if (diff.collapsed) {
    return {
      status: "collapsed",
      bank: false,
      changes: [],
      note: `collapsed: ${next.length} programs vs ${prior.rows.length} prior — not banked`,
    };
  }
  return { status: "ok", bank: true, changes: diff.changes };
}

/**
 * The feed's view of the legacy noise already banked. Changes a re-baselined
 * symbol accrued on or before the day the paged reader switched on were diffed
 * between two legacy captures the paged reader refused to trust — random slice
 * against random slice of a registry the legacy page could not hold, or (GSK)
 * reads under the wrong sponsor query — so none of them is evidence of anything.
 * They stay in pipeline_change untouched; the feed just stops reading them.
 * Null until the switch has happened (nothing to suppress yet).
 *
 * Measured on the live table 2026-09-28: 5,782 of the 5,854 banked changes
 * belong to the nine symbols expected to re-baseline on the first paged run
 * (AZN 1,824, NVS 1,541, PFE 712, ABBV 576, LLY 487, MRK 457, BMY 171, RO.SW 13,
 * GSK 1); the other 72 stay visible.
 *
 * A symbol re-baselined AFTER the switch day (the one-off crossing edge in the
 * header) is suppressed through the same day. That is deliberate rather than
 * precise: a registry that crosses 200 the day after the switch was sitting at
 * the cap through the legacy era, so its legacy diffs were slice-against-slice
 * too on any day it was over — and nothing stored says which days those were.
 */
export function legacyNoise(era: PagedEra): { symbols: string[]; through: string } | null {
  if (era.since == null || era.rebaselined.size === 0) return null;
  return { symbols: [...era.rebaselined.keys()].sort(), through: era.since };
}
