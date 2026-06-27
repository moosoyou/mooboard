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

  it("detects a constructive EMA stack without invented text", () => {
    const closes = Array.from({ length: 220 }, (_, i) => 100 + i);
    const summary = buildEquitySignalSummary(candlesFrom(closes));

    expect(summary?.trend.value).toBe("Constructive");
    expect(summary?.trend.detail).toBe("Price ≥ EMA20 ≥ EMA50 ≥ EMA200");
    expect(summary?.trend.tone).toBe("up");
    expect(summary?.movingAverages.ema20).toBeGreaterThan(summary?.movingAverages.ema50 ?? 0);
    expect(summary?.movingAverages.ema50).toBeGreaterThan(summary?.movingAverages.ema200 ?? 0);
    expect(summary?.dataPoints).toBe(220);
    expect(summary?.statusLabel).toBe("Constructive setup");
    expect(summary?.primaryLine).toBe("trend and range supportive");
    expect(summary?.confirmationLine).toBe("2 supportive · 3 neutral · 0 caution");
  });

  it("detects a deteriorating EMA stack", () => {
    const closes = Array.from({ length: 220 }, (_, i) => 320 - i);
    const summary = buildEquitySignalSummary(candlesFrom(closes));

    expect(summary?.trend.value).toBe("Deteriorating");
    expect(summary?.trend.detail).toBe("Price ≤ EMA20 ≤ EMA50 ≤ EMA200");
    expect(summary?.trend.tone).toBe("down");
  });

  it("uses EMA20/50 when EMA200 is unavailable", () => {
    const closes = Array.from({ length: 60 }, (_, i) => 100 + i);
    const summary = buildEquitySignalSummary(candlesFrom(closes));

    expect(summary?.trend.detail).toBe("Price ≥ EMA20 ≥ EMA50; EMA200 unavailable");
    expect(summary?.movingAverages.ema200).toBeUndefined();
  });

  it("flags volume pulse relative to prior 20D average", () => {
    const closes = Array.from({ length: 30 }, (_, i) => 100 + i);
    const volumes = Array.from({ length: 30 }, () => 1_000);
    volumes[29] = 2_500;
    const summary = buildEquitySignalSummary(candlesFrom(closes, volumes));

    expect(summary?.volume.value).toBe("2.5×");
    expect(summary?.volume.tone).toBe("up");
  });

  it("computes ATR14 as a percentage of current price", () => {
    const closes = Array.from({ length: 30 }, () => 100);
    const summary = buildEquitySignalSummary(candlesFrom(closes));

    expect(summary?.volatility.label).toBe("ATR14");
    expect(summary?.volatility.value).toBe("4.0%");
    expect(summary?.volatility.detail).toBe("ATR14 as % of price");
  });

  it("computes distance to support and resistance", () => {
    const closes = Array.from({ length: 60 }, (_, i) => 100 + i);
    const summary = buildEquitySignalSummary(candlesFrom(closes));

    expect(summary?.levels.support).toBe(138);
    expect(summary?.levels.resistance).toBe(161);
    expect(summary?.levels.downsideToSupportPct).toBeLessThan(0);
    expect(summary?.levels.upsideToResistancePct).toBeGreaterThan(0);
  });

  it("summarizes the verdict count from all visible signal cards", () => {
    const closes = Array.from({ length: 60 }, (_, i) => 100 + i);
    const summary = buildEquitySignalSummary(candlesFrom(closes));

    expect(summary?.primaryLine).toBe("trend, momentum, range, and ATR14 supportive");
    expect(summary?.confirmationLine).toBe("4 supportive · 1 neutral · 0 caution");
  });

  it("leads risk setups with dominant caution signals, not a lone supportive metric", () => {
    const closes = Array.from({ length: 220 }, (_, i) => 320 - i);
    const summary = buildEquitySignalSummary(candlesFrom(closes));

    expect(summary?.statusLabel).toBe("Risk setup");
    expect(summary?.statusTone).toBe("down");
    expect(summary?.primaryLine).toBe("trend, momentum, and range caution");
    expect(summary?.confirmationLine).toBe("1 supportive · 1 neutral · 3 caution");
  });

  it("keeps the verdict header tone aligned to the setup verdict, not just trend", () => {
    const closes = [
      ...Array.from({ length: 200 }, (_, i) => 80 + i * 0.25),
      122,
      123,
      124,
      125,
      126,
      127,
      128,
      129,
      130,
      131,
      132,
      133,
      134,
      135,
      160,
      155,
      150,
      145,
      142,
      140,
    ];
    const volumes = Array.from({ length: closes.length }, () => 1_000);
    volumes[closes.length - 1] = 450;
    const summary = buildEquitySignalSummary(candlesFrom(closes, volumes), {
      symbol: "TEST",
      price: 140,
      change: -4,
      changePct: -2.78,
      high: 160,
      low: 135,
      open: 145,
      prevClose: 144,
      t: 1_700_000_000,
    });

    expect(summary?.trend.tone).toBe("up");
    expect(summary?.statusLabel).toBe("Risk setup");
    expect(summary?.statusTone).toBe("down");
    expect(summary?.primaryLine).toBe("momentum and volume caution");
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
