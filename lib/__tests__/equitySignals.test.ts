import { describe, expect, it } from "vitest";
import { buildEquitySignalSummary } from "../equitySignals";
import type { Candle } from "../types";

function candlesFrom(closes: number[], volumes?: number[]): Candle[] {
  return closes.map((close, i) => ({
    time: 1_700_000_000 + i * 86_400,
    open: close - 1,
    high: close + 2,
    low: close - 2,
    close,
    volume: volumes?.[i] ?? 1_000,
  }));
}

describe("buildEquitySignalSummary", () => {
  it("returns null when there are too few candles", () => {
    expect(buildEquitySignalSummary(candlesFrom([1, 2, 3, 4]))).toBeNull();
  });

  it("detects a constructive MA stack without invented text", () => {
    const closes = Array.from({ length: 60 }, (_, i) => 100 + i);
    const summary = buildEquitySignalSummary(candlesFrom(closes));

    expect(summary?.trend.value).toBe("Constructive");
    expect(summary?.trend.detail).toBe("Price ≥ 20D MA ≥ 50D MA");
    expect(summary?.trend.tone).toBe("up");
    expect(summary?.dataPoints).toBe(60);
  });

  it("detects a deteriorating MA stack", () => {
    const closes = Array.from({ length: 60 }, (_, i) => 160 - i);
    const summary = buildEquitySignalSummary(candlesFrom(closes));

    expect(summary?.trend.value).toBe("Deteriorating");
    expect(summary?.trend.tone).toBe("down");
  });

  it("flags volume pulse relative to prior 20D average", () => {
    const closes = Array.from({ length: 30 }, (_, i) => 100 + i);
    const volumes = Array.from({ length: 30 }, () => 1_000);
    volumes[29] = 2_500;
    const summary = buildEquitySignalSummary(candlesFrom(closes, volumes));

    expect(summary?.volume.value).toBe("2.5×");
    expect(summary?.volume.tone).toBe("up");
  });

  it("uses live quote price when available", () => {
    const closes = Array.from({ length: 60 }, () => 100);
    const summary = buildEquitySignalSummary(candlesFrom(closes), {
      symbol: "TEST",
      price: 120,
      change: 0,
      changePct: 0,
      high: 120,
      low: 100,
      open: 100,
      prevClose: 100,
      t: 1_700_000_000,
    });

    expect(summary?.momentum.value).toBe("+20.0%");
    expect(summary?.range.value).toBe("100%");
  });
});
