import { describe, expect, it } from "vitest";
import {
  homeBiopharmaTapeCtaLabel,
  homeBiopharmaTapeRoute,
  homeMarketCtaLabel,
  homeMarketRoute,
} from "../home/navigation";

describe("home navigation helpers", () => {
  it("deep-links market preview cards to the active top symbol when available", () => {
    expect(homeMarketRoute("equity", "LLY")).toBe("/equity/LLY");
    expect(homeMarketRoute("crypto", "BTC-USD")).toBe("/crypto/BTC-USD");
    expect(homeMarketRoute("crypto", "HYPE/USDC")).toBe("/crypto/HYPE%2FUSDC");
  });

  it("falls back to the board route when no symbol is resolved", () => {
    expect(homeMarketRoute("equity", null)).toBe("/equity");
    expect(homeMarketRoute("crypto", "   ")).toBe("/crypto");
  });

  it("builds destination-aware CTA labels for market cards", () => {
    expect(homeMarketCtaLabel("equity", "LLY")).toBe("LLY");
    expect(homeMarketCtaLabel("crypto", "BTC-USD")).toBe("BTC");
    expect(homeMarketCtaLabel("crypto", "HYPE/USDC")).toBe("HYPE/USDC");
    expect(homeMarketCtaLabel("equity", null)).toBe("Equity");
  });

  it("routes the biopharma tape to the source-backed event lane", () => {
    expect(homeBiopharmaTapeRoute("clinical")).toBe("/biopharma/clinical");
    expect(homeBiopharmaTapeRoute("regulatory")).toBe("/biopharma/regulatory");
    expect(homeBiopharmaTapeRoute("deal")).toBe("/biopharma/deal");
    expect(homeBiopharmaTapeRoute("catalyst")).toBe("/biopharma/catalyst");
  });

  it("falls back to the main biopharma board for unknown tape lanes", () => {
    expect(homeBiopharmaTapeRoute(undefined)).toBe("/biopharma");
  });

  it("builds destination-aware CTA labels for the biopharma tape", () => {
    expect(homeBiopharmaTapeCtaLabel("clinical")).toBe("Clinical lane");
    expect(homeBiopharmaTapeCtaLabel("commercial")).toBe("Commercial lane");
    expect(homeBiopharmaTapeCtaLabel(undefined)).toBe("Biopharma");
  });
});
