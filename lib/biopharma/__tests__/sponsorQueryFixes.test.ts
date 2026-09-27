import { describe, expect, it, vi } from "vitest";

// The corrections must resolve without the quote provider: if a fix ever fell
// through to dynamic resolution, this mock makes the test fail loudly instead
// of reaching the network.
vi.mock("../../providers", () => ({
  resolveCompanyProfile: vi.fn(async () => {
    throw new Error("dynamic resolution reached — the override did not apply");
  }),
}));

import { COVERED_SPONSOR_TICKERS, sponsorForSymbol } from "../catalystCalendar";
import { sponsorMatches, sponsorQuery } from "../catalystResolve";

describe("sponsor query corrections", () => {
  it("queries GSK under the registry's legal name, not the ticker-profile name", async () => {
    // What dynamic resolution produced from the profile name "GSK plc".
    expect(sponsorQuery("GSK plc")).toBe("GSK");
    expect(await sponsorForSymbol("GSK")).toEqual({
      company: "GSK",
      queries: ["GlaxoSmithKline"],
      matchName: "GlaxoSmithKline",
    });
    expect(sponsorMatches("GlaxoSmithKline", "GlaxoSmithKline")).toBe(true);
    // The subsidiaries the old query matched are not GSK-sponsored programs.
    expect(sponsorMatches("GlaxoSmithKline", "Bellus Health Inc. - a GSK company")).toBe(false);
  });

  it("queries Zai Lab under its registry name instead of the expanded 'Zai Laboratory'", async () => {
    expect(sponsorQuery("Zai Lab Ltd")).toBe("Zai Laboratory");
    expect(await sponsorForSymbol("ZLAB")).toEqual({ company: "Zai Lab", queries: ["Zai Lab"], matchName: "Zai Lab" });
    expect(sponsorMatches("Zai Lab", "Zai Lab (Shanghai) Co., Ltd.")).toBe(true);
  });

  it("fixes resolution without widening the trial-history cron's covered universe", () => {
    expect(COVERED_SPONSOR_TICKERS).not.toContain("GSK");
    expect(COVERED_SPONSOR_TICKERS).not.toContain("ZLAB");
    expect(COVERED_SPONSOR_TICKERS).toHaveLength(22);
  });
});
