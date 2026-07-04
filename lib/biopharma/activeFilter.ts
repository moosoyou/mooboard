import type { MaterialChange } from "./trialDiff";

/**
 * "Active-only" noise filter for the universe-changes feed. A trial that is
 * already terminal (Completed / Terminated / Withdrawn) keeps accruing admin
 * edits that are pure noise — EXCEPT the status transition that halted or
 * completed it, which is the highest-signal event and must never be suppressed.
 *
 * Pure + unit-testable. The route joins each change to its trial's CURRENT
 * banked status (the latest snapshot's overallStatus) and applies this rule at
 * read time. The diff core and stored snapshots are untouched — this is read
 * logic only.
 *
 * Terminal set is exactly {Completed, Terminated, Withdrawn}. SUSPENDED is
 * deliberately NOT terminal (a suspended study can resume) and
 * ACTIVE_NOT_RECRUITING is active — both keep all their changes.
 */
const TERMINAL = new Set(["COMPLETED", "TERMINATED", "WITHDRAWN"]);

/** Leading status token, normalized. A halt change's `next` may carry a
 * "STATUS — whyStopped" suffix (see diffTrial); take the status part only. */
function statusToken(v: string | number | null | undefined): string {
  return typeof v === "string" ? v.split(" — ")[0].trim().toUpperCase() : "";
}

export function isTerminalStatus(status: string | number | null | undefined): boolean {
  return TERMINAL.has(statusToken(status));
}

/** The change that MADE the trial terminal: a status transition FROM a
 * non-terminal state INTO a terminal one (a study halting/completing). */
export function isIntoTerminalTransition(c: MaterialChange): boolean {
  return c.field === "overallStatus" && isTerminalStatus(c.next) && !isTerminalStatus(c.prev);
}

/**
 * Keep a change UNLESS the trial is currently terminal AND this change is not
 * the transition that made it terminal. Active trials (and trials whose current
 * status is unknown/unmapped) keep everything; the halt-transition itself is
 * always kept; only admin edits on already-dead trials are dropped.
 */
export function keepUniverseChange(c: MaterialChange, currentStatus: string | null | undefined): boolean {
  if (!isTerminalStatus(currentStatus)) return true;
  return isIntoTerminalTransition(c);
}
