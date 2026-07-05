import { describe, it, expect } from "vitest";
import { vixBandOf, rateDirectionOf, buildMacroSnapshot, type MacroSnapshot } from "../macroSnapshot";
import type { Quote } from "../../types";

function q(symbol: string, price: number, changePct: number): Quote {
  return { symbol, price, changePct } as Quote;
}

describe("vixBandOf", () => {
  it("buckets at the 15 / 25 boundaries", () => {
    expect(vixBandOf(14.9)).toBe("calm");
    expect(vixBandOf(15)).toBe("elevated");
    expect(vixBandOf(25)).toBe("elevated");
    expect(vixBandOf(25.1)).toBe("stressed");
  });
});

describe("rateDirectionOf", () => {
  it("cold start (no prior close) is flat", () => {
    expect(rateDirectionOf(4.48, null, null)).toBe("flat");
  });
  it("flips on a >=10bp move, in TNX percent units", () => {
    expect(rateDirectionOf(4.6, 4.48, "flat")).toBe("rising"); // +12bp
    expect(rateDirectionOf(4.35, 4.53, "rising")).toBe("falling"); // -18bp
  });
  it("flips at EXACTLY 10bp on both sides (IEEE-754 float boundary)", () => {
    expect(rateDirectionOf(4.6, 4.5, "flat")).toBe("rising"); // 4.6-4.5 !== 0.1 as a float
    expect(rateDirectionOf(4.5, 4.6, "rising")).toBe("falling"); // symmetric
    expect(rateDirectionOf(3.5, 3.6, "flat")).toBe("falling"); // another exact-10bp fall
  });
  it("holds inside 9bp (below the band)", () => {
    expect(rateDirectionOf(4.59, 4.5, "falling")).toBe("falling"); // +9bp, held
  });
  it("holds the prior direction inside the deadband (no flicker)", () => {
    expect(rateDirectionOf(4.53, 4.6, "rising")).toBe("rising"); // -7bp, held
    expect(rateDirectionOf(4.5, 4.48, "falling")).toBe("falling"); // +2bp, held
  });
});

describe("buildMacroSnapshot", () => {
  const full = [
    q("^GSPC", 5000, 1.2),
    q("^IXIC", 16000, 1.4),
    q("^NBI", 4500, 0.9),
    q("^VIX", 13, -3),
    q("^TNX", 4.6, 0.5),
    q("DX-Y.NYB", 101, 0.2),
    q("BTC-USD", 70000, 2),
    q("GC=F", 2400, 0.1),
  ];

  it("returns null when any diffed close is missing (never fabricated)", () => {
    const missingVix = full.filter((x) => x.symbol !== "^VIX");
    expect(buildMacroSnapshot(missingVix, null, "2026-07-06T21:00:00Z")).toBeNull();
  });

  it("captures regime + buckets from the live set; cold start rate is flat", () => {
    const s = buildMacroSnapshot(full, null, "2026-07-06T21:00:00Z")!;
    expect(s.regime).toBe("risk-on"); // SPX/NASDAQ/NBI/BTC all up → risk-on breadth
    expect(s.vixBand).toBe("calm"); // VIX 13
    expect(s.rateDirection).toBe("flat"); // no prior snapshot
    expect(s.closes.tnx).toBe(4.6);
  });

  it("uses the prior snapshot's tnx close + direction for the sticky rate band", () => {
    const prev: MacroSnapshot = {
      capturedAt: "2026-07-03T21:00:00Z",
      regime: "mixed",
      riskOn: 2,
      riskOff: 2,
      defensivePressure: 1,
      rateDirection: "flat",
      vixBand: "elevated",
      closes: { spx: 4900, nbi: 4400, vix: 18, tnx: 4.4, dxy: 100 },
    };
    const s = buildMacroSnapshot(full, prev, "2026-07-06T21:00:00Z")!;
    expect(s.rateDirection).toBe("rising"); // 4.6 vs 4.4 = +20bp
  });
});
