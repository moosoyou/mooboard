import { describe, expect, it } from "vitest";
import { isGenericCapitalFlowBriefCopy, sourceGroundedRationaleLine } from "../capitalFlowBriefCopy";

describe("capitalFlowBriefCopy", () => {
  it("uses a reader-clear source-specific rationale label instead of terse fallback jargon", () => {
    const line = sourceGroundedRationaleLine("CND123", "Candid said its once-monthly medicine is in Phase 2 testing.");
    expect(line).toBe("Source-specific rationale (CND123): Candid said its once-monthly medicine is in Phase 2 testing.");
    expect(line).not.toMatch(/Source hook/i);
  });

  it("rejects generic PM-brief boilerplate before it reaches the UI", () => {
    expect(isGenericCapitalFlowBriefCopy("This signals capital allocation and strategic fit.")).toBe(true);
    expect(isGenericCapitalFlowBriefCopy("Use source coverage/filings for asset-level diligence before thesis work.")).toBe(true);
    expect(isGenericCapitalFlowBriefCopy("Does the official release name the lead asset and stage?")).toBe(false);
  });
});
