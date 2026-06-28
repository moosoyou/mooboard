import { describe, expect, it } from "vitest";
import { toTrialSnapshot } from "../trialSnapshot";
import type { TrialDetail } from "../trialDetail";

function detail(overrides: Partial<TrialDetail> = {}): TrialDetail {
  return {
    nctId: "NCT00000002",
    title: "A trial",
    status: "RECRUITING",
    whyStopped: null,
    phases: ["PHASE3"],
    leadSponsor: "Acme",
    collaborators: [],
    enrollment: 200,
    enrollmentType: "Estimated",
    conditions: ["Cancer"],
    interventions: ["Placebo", "Drug A"],
    primaryOutcomes: ["ORR"],
    startDate: "2025-01-01",
    primaryCompletionDate: "2027-01-01",
    primaryCompletionType: "Estimated",
    completionDate: "2027-06-01",
    completionType: "Estimated",
    lastUpdated: "2026-06-01",
    hasResults: false,
    resultsFirstPostedDate: null,
    url: "https://clinicaltrials.gov/study/NCT00000002",
    ...overrides,
  };
}

describe("toTrialSnapshot", () => {
  it("returns null for null detail", () => {
    expect(toTrialSnapshot(null, "2026-06-29T00:00:00.000Z")).toBeNull();
  });

  it("maps the diff-relevant subset and sorts arms", () => {
    const s = toTrialSnapshot(detail(), "2026-06-29T00:00:00.000Z");
    expect(s).toMatchObject({
      nctId: "NCT00000002",
      capturedAt: "2026-06-29T00:00:00.000Z",
      lastUpdatePostDate: "2026-06-01",
      overallStatus: "RECRUITING",
      phases: ["PHASE3"],
      primaryCompletion: { date: "2027-01-01", type: "Estimated" },
      completion: { date: "2027-06-01", type: "Estimated" },
      enrollment: { count: 200, type: "Estimated" },
      arms: ["Drug A", "Placebo"], // sorted
      hasResults: false,
    });
    expect(s?.whyStopped).toBeUndefined();
    expect(s?.resultsFirstPostedDate).toBeUndefined();
  });

  it("carries whyStopped + results date and defaults missing precision to Estimated", () => {
    const s = toTrialSnapshot(
      detail({
        status: "TERMINATED",
        whyStopped: "Business decision",
        primaryCompletionType: null,
        enrollmentType: null,
        hasResults: true,
        resultsFirstPostedDate: "2026-05-20",
      }),
      "2026-06-29T00:00:00.000Z",
    );
    expect(s?.whyStopped).toBe("Business decision");
    expect(s?.primaryCompletion.type).toBe("Estimated");
    expect(s?.enrollment.type).toBe("Estimated");
    expect(s?.hasResults).toBe(true);
    expect(s?.resultsFirstPostedDate).toBe("2026-05-20");
  });
});
