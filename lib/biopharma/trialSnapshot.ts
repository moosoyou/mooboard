import type { TrialDetail } from "./trialDetail";

/**
 * A stable, diff-relevant subset of a ClinicalTrials.gov record — the unit we
 * persist and compare. Intentionally a small, frozen shape: only the fields the
 * change-detector watches, so a snapshot is cheap to store and trivial to diff.
 * Pure data — no storage concerns here.
 */
export interface TrialSnapshot {
  nctId: string;
  capturedAt: string; // ISO, when we stored it
  lastUpdatePostDate: string; // CT.gov's own stamp — the cheap pre-filter
  overallStatus: string;
  whyStopped?: string;
  phases: string[];
  primaryCompletion: { date: string; type: "Actual" | "Estimated" };
  completion?: { date: string; type: "Actual" | "Estimated" };
  enrollment: { count: number; type: "Actual" | "Estimated" };
  arms: string[]; // intervention/arm labels, sorted
  hasResults: boolean;
  resultsFirstPostedDate?: string;
}

/**
 * Pure mapper: existing `TrialDetail` → frozen `TrialSnapshot`. No I/O. Returns
 * null when there's no detail to snapshot. Arms are sorted so set comparisons in
 * the diff are order-independent. Missing date/enrollment precision defaults to
 * "Estimated" (CT.gov nearly always types these; the default is the safe,
 * non-escalating choice — it can only ever flip *to* Actual later).
 */
export function toTrialSnapshot(detail: TrialDetail | null, capturedAt: string): TrialSnapshot | null {
  if (!detail) return null;
  const snapshot: TrialSnapshot = {
    nctId: detail.nctId,
    capturedAt,
    lastUpdatePostDate: detail.lastUpdated ?? "",
    overallStatus: detail.status ?? "",
    phases: [...detail.phases].sort(),
    primaryCompletion: {
      date: detail.primaryCompletionDate ?? "",
      type: detail.primaryCompletionType ?? "Estimated",
    },
    enrollment: {
      count: detail.enrollment ?? 0,
      type: detail.enrollmentType ?? "Estimated",
    },
    arms: [...detail.interventions].sort(),
    hasResults: detail.hasResults,
  };
  if (detail.whyStopped) snapshot.whyStopped = detail.whyStopped;
  if (detail.completionDate) {
    snapshot.completion = { date: detail.completionDate, type: detail.completionType ?? "Estimated" };
  }
  if (detail.resultsFirstPostedDate) snapshot.resultsFirstPostedDate = detail.resultsFirstPostedDate;
  return snapshot;
}
