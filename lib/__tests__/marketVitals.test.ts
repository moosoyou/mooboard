import { describe, expect, it } from "vitest";
import { buildMarketVitalsSummary } from "../home/marketVitals";
import type { Quote } from "../types";

function quote(symbol: string, changePct: number, price = 100): Quote {
  return {
    symbol,
    price,
    change: changePct,
    changePct,
    high: price,
    low: price,
    open: price,
    prevClose: price,
    t: 1,
  };
}

describe("buildMarketVitalsSummary", () => {
  it("summarizes risk assets and defensive pressure without fabricating missing vitals", () => {
    const summary = buildMarketVitalsSummary([
      quote("^GSPC", 0.8),
      quote("^IXIC", 1.1),
      quote("^NBI", -0.4),
      quote("^VIX", -3.2, 18),
      quote("^TNX", 1.5, 4.25),
      quote("BTC-USD", 2.4, 65000),
    ]);

    expect(summary.loaded).toBe(6);
    expect(summary.missing).toBe(2);
    expect(summary.riskOn).toBe(3);
    expect(summary.riskOff).toBe(1);
    expect(summary.defensivePressure).toBe(1);
    expect(summary.statusLabel).toBe("Risk-on breadth");
    expect(summary.primaryLine).toBe("3 of 4 risk assets higher; 2 vitals unavailable");
    expect(summary.driverLine).toBe("Lead BTC +2.40%; drag NBI -0.40%");
    expect(summary.defensiveLine).toBe("Defensive watch: US 10Y +1.50%");
    expect(summary.chips).toEqual(["Risk assets 3↑ / 1↓", "Defensive pressure 1", "2 missing"]);
  });

  it("labels mixed tape when breadth is balanced", () => {
    const summary = buildMarketVitalsSummary([
      quote("^GSPC", 0.2),
      quote("^IXIC", -0.1),
      quote("^NBI", 0),
      quote("BTC-USD", -0.3),
      quote("^VIX", 4.2),
      quote("DX-Y.NYB", 0.3),
      quote("GC=F", 0.6),
      quote("^TNX", -0.2),
    ]);

    expect(summary.statusLabel).toBe("Mixed tape");
    expect(summary.primaryLine).toBe("1 of 4 risk assets higher; 3 defensive/rate instruments firm");
    expect(summary.driverLine).toBe("Lead S&P 500 +0.20%; drag BTC -0.30%");
    expect(summary.defensiveLine).toBe("Defensive watch: VIX +4.20%");
    expect(summary.chips).toContain("Defensive pressure 3");
  });
});
