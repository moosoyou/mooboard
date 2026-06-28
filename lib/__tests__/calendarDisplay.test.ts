import { describe, expect, it } from "vitest";
import { buildEarningsDisplayMeta, formatEarningsTiming, formatEpsEstimate } from "../calendarDisplay";

describe("calendar display helpers", () => {
  it("renders sourced timing and EPS estimate copy for known reporting windows", () => {
    const meta = buildEarningsDisplayMeta({ hour: "bmo", epsEstimate: 3.42 });

    expect(meta).toMatchObject({
      timingLabel: "Before open",
      timingShortLabel: "BMO",
      estimateLabel: "EPS est 3.42",
      sourceLabel: "Finnhub earnings calendar",
      confidenceLabel: "Date + estimate sourced",
      summary: "Before open · EPS est 3.42",
    });
  });

  it("keeps missing timing and estimate honest instead of implying precision", () => {
    expect(formatEarningsTiming("")).toEqual({ label: "Timing TBA", shortLabel: "TBA" });
    expect(formatEpsEstimate(null)).toBe("Estimate TBA");

    const meta = buildEarningsDisplayMeta({ hour: "", epsEstimate: null });
    expect(meta.summary).toBe("Timing TBA · Estimate TBA");
    expect(meta.confidenceLabel).toBe("Date sourced · estimate pending");
  });
});
