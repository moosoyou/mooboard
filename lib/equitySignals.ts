import type { Candle, Quote } from "./types";

export type SignalTone = "up" | "down" | "neutral";

export interface EquitySignalMetric {
  label: string;
  value: string;
  detail?: string;
  tone: SignalTone;
}

export interface EquitySignalSummary {
  trend: EquitySignalMetric;
  momentum: EquitySignalMetric;
  range: EquitySignalMetric;
  volume: EquitySignalMetric;
  volatility: EquitySignalMetric;
  statusLabel: string;
  statusTone: SignalTone;
  primaryLine: string;
  confirmationLine: string;
  levels: {
    support?: number;
    resistance?: number;
    stopReference?: number;
    downsideToSupportPct?: number;
    upsideToResistancePct?: number;
  };
  movingAverages: {
    ema20?: number;
    ema50?: number;
    ema200?: number;
  };
  checklist: string[];
  dataPoints: number;
}

function fmtPct(value: number): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(1)}%`;
}

function avg(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function pctChange(current: number, base: number | undefined): number | undefined {
  if (base == null || base <= 0) return undefined;
  return ((current - base) / base) * 100;
}

function pctDistance(current: number, target: number | undefined): number | undefined {
  if (target == null || target <= 0 || current <= 0) return undefined;
  return ((target - current) / current) * 100;
}

function nearestLow(candles: Candle[]): number | undefined {
  const lows = candles.map((c) => c.low).filter((v) => v > 0);
  return lows.length ? Math.min(...lows) : undefined;
}

function nearestHigh(candles: Candle[]): number | undefined {
  const highs = candles.map((c) => c.high).filter((v) => v > 0);
  return highs.length ? Math.max(...highs) : undefined;
}

function ema(values: number[], period: number): number | undefined {
  if (values.length < period) return undefined;
  const seed = avg(values.slice(0, period));
  if (seed == null) return undefined;
  const k = 2 / (period + 1);
  let value = seed;
  for (const price of values.slice(period)) {
    value = price * k + value * (1 - k);
  }
  return value;
}

function trueRanges(candles: Candle[]): number[] {
  const ranges: number[] = [];
  for (let i = 0; i < candles.length; i += 1) {
    const c = candles[i];
    if (c.high <= 0 || c.low <= 0 || c.high < c.low) continue;
    const prevClose = candles[i - 1]?.close;
    const tr =
      prevClose && prevClose > 0
        ? Math.max(c.high - c.low, Math.abs(c.high - prevClose), Math.abs(c.low - prevClose))
        : c.high - c.low;
    if (Number.isFinite(tr) && tr > 0) ranges.push(tr);
  }
  return ranges;
}

function atr(candles: Candle[], period: number): number | undefined {
  const ranges = trueRanges(candles);
  if (ranges.length < period) return undefined;
  return avg(ranges.slice(-period));
}

function metric(label: string, value: string, tone: SignalTone, detail?: string): EquitySignalMetric {
  return { label, value, tone, detail };
}

function joinLabels(labels: string[]): string {
  if (labels.length === 0) return "none";
  if (labels.length === 1) return labels[0];
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(", ")}, and ${labels[labels.length - 1]}`;
}

export function buildEquitySignalSummary(
  candles: Candle[],
  quote?: Quote,
): EquitySignalSummary | null {
  const sorted = [...candles]
    .filter((c) => Number.isFinite(c.close) && c.close > 0)
    .sort((a, b) => a.time - b.time);
  if (sorted.length < 5) return null;

  const last = sorted[sorted.length - 1];
  const current = quote && quote.price > 0 ? quote.price : last.close;
  const closes = sorted.map((c) => c.close);
  const ema20 = ema(closes, 20);
  const ema50 = ema(closes, 50);
  const ema200 = ema(closes, 200);
  const ret5 = pctChange(current, sorted.at(-6)?.close);
  const ret20 = pctChange(current, sorted.at(-21)?.close);
  const window60 = sorted.slice(-60);
  const support = nearestLow(window60.slice(-20));
  const resistance = nearestHigh(window60.slice(-20));
  const low60 = nearestLow(window60);
  const high60 = nearestHigh(window60);
  const downsideToSupportPct = pctDistance(current, support);
  const upsideToResistancePct = pctDistance(current, resistance);
  const atr14 = atr(sorted, 14);
  const atrPct = atr14 && current > 0 ? (atr14 / current) * 100 : undefined;

  let trendTone: SignalTone = "neutral";
  let trendValue = "Range / mixed";
  let trendDetail = "Needs more EMA confirmation";
  if (ema20 && ema50 && ema200) {
    if (current >= ema20 && ema20 >= ema50 && ema50 >= ema200) {
      trendTone = "up";
      trendValue = "Constructive";
      trendDetail = "Price ≥ EMA20 ≥ EMA50 ≥ EMA200";
    } else if (current <= ema20 && ema20 <= ema50 && ema50 <= ema200) {
      trendTone = "down";
      trendValue = "Deteriorating";
      trendDetail = "Price ≤ EMA20 ≤ EMA50 ≤ EMA200";
    } else {
      trendDetail = "EMA stack is not aligned";
    }
  } else if (ema20 && ema50) {
    if (current >= ema20 && ema20 >= ema50) {
      trendTone = "up";
      trendValue = "Constructive";
      trendDetail = "Price ≥ EMA20 ≥ EMA50; EMA200 unavailable";
    } else if (current <= ema20 && ema20 <= ema50) {
      trendTone = "down";
      trendValue = "Deteriorating";
      trendDetail = "Price ≤ EMA20 ≤ EMA50; EMA200 unavailable";
    } else {
      trendDetail = "EMA20/50 stack is not aligned";
    }
  } else if (ema20) {
    trendTone = current >= ema20 ? "up" : "down";
    trendValue = current >= ema20 ? "Above EMA20" : "Below EMA20";
    trendDetail = "EMA50/200 unavailable";
  }

  const momentumTone: SignalTone = ret5 == null ? "neutral" : ret5 > 2 ? "up" : ret5 < -2 ? "down" : "neutral";
  const momentumValue = ret5 == null ? "—" : fmtPct(ret5);
  const momentumDetail = ret20 == null ? "5D move" : `5D / 20D: ${momentumValue} / ${fmtPct(ret20)}`;

  let rangeTone: SignalTone = "neutral";
  let rangeValue = "—";
  let rangeDetail = "60D range unavailable";
  if (low60 && high60 && high60 > low60) {
    const pos = ((current - low60) / (high60 - low60)) * 100;
    rangeValue = `${Math.max(0, Math.min(100, pos)).toFixed(0)}%`;
    rangeDetail = "Position inside 60D high-low range";
    rangeTone = pos >= 75 ? "up" : pos <= 25 ? "down" : "neutral";
  }

  const recentVolumes = sorted.slice(-21, -1).map((c) => c.volume).filter((v) => v > 0);
  const avgVol = avg(recentVolumes);
  const latestVol = last.volume > 0 ? last.volume : undefined;
  let volumeTone: SignalTone = "neutral";
  let volumeValue = "—";
  let volumeDetail = "Volume data unavailable";
  if (avgVol && latestVol) {
    const ratio = latestVol / avgVol;
    volumeValue = `${ratio.toFixed(1)}×`;
    volumeDetail = "Latest volume vs prior 20D average";
    volumeTone = ratio >= 1.5 ? "up" : ratio <= 0.7 ? "down" : "neutral";
  }

  let volatilityTone: SignalTone = "neutral";
  let volatilityValue = "—";
  let volatilityDetail = "ATR14 unavailable";
  if (atrPct != null) {
    volatilityValue = `${atrPct.toFixed(1)}%`;
    volatilityDetail = "ATR14 as % of price";
    volatilityTone = atrPct >= 5 ? "down" : atrPct <= 1.5 ? "neutral" : "up";
  }

  const checklist: string[] = [];
  if (trendTone === "up") checklist.push("Trend tailwind: price/EMA stack is supportive.");
  if (trendTone === "down") checklist.push("Trend risk: price/EMA stack is weakening.");
  if (ret5 != null && ret5 > 5) checklist.push("Chase risk: short-term move is extended.");
  if (ret5 != null && ret5 < -5) checklist.push("Drawdown watch: recent momentum is negative.");
  if (low60 && high60 && high60 > low60) {
    const pos = ((current - low60) / (high60 - low60)) * 100;
    if (pos >= 80) checklist.push("Near upper range: watch breakout vs fade.");
    if (pos <= 20) checklist.push("Near lower range: watch breakdown vs base-building.");
  }
  if (volumeTone === "up") checklist.push("Volume confirmation: latest bar traded above normal activity.");
  if (atrPct != null && atrPct >= 5) checklist.push("High volatility: ATR14 is elevated relative to price.");
  if (downsideToSupportPct != null && upsideToResistancePct != null) {
    const upside = Math.max(0, upsideToResistancePct);
    const downside = Math.abs(Math.min(0, downsideToSupportPct));
    if (upside > downside * 1.5) checklist.push("Risk/reward skew: resistance is farther than support.");
    if (downside > upside * 1.5) checklist.push("Risk/reward skew: support is farther than resistance.");
  }
  if (checklist.length === 0) checklist.push("No strong deterministic setup flag from available candles.");

  const signalTones = [
    { label: "trend", tone: trendTone },
    { label: "momentum", tone: momentumTone },
    { label: "range", tone: rangeTone },
    { label: "volume", tone: volumeTone },
    { label: "ATR14", tone: volatilityTone },
  ];
  const positiveSignals = signalTones.filter((signal) => signal.tone === "up");
  const cautionSignals = signalTones.filter((signal) => signal.tone === "down");
  const neutralSignals = signalTones.filter((signal) => signal.tone === "neutral");
  const statusLabel =
    trendTone === "up" && positiveSignals.length >= 2 && cautionSignals.length === 0
      ? "Constructive setup"
      : trendTone === "down" || cautionSignals.length >= 2
        ? "Risk setup"
        : "Watch setup";
  const statusTone: SignalTone =
    statusLabel === "Constructive setup" ? "up" : statusLabel === "Risk setup" ? "down" : "neutral";
  const primaryLine =
    statusLabel === "Risk setup" && cautionSignals.length > 0
      ? `${joinLabels(cautionSignals.map((signal) => signal.label))} caution`
      : positiveSignals.length > 0
        ? `${joinLabels(positiveSignals.map((signal) => signal.label))} supportive`
        : cautionSignals.length > 0
          ? `${joinLabels(cautionSignals.map((signal) => signal.label))} caution`
          : "No strong deterministic setup flag";
  const confirmationLine = `${positiveSignals.length} supportive · ${neutralSignals.length} neutral · ${cautionSignals.length} caution`;

  return {
    trend: metric("Trend", trendValue, trendTone, trendDetail),
    momentum: metric("Momentum", momentumValue, momentumTone, momentumDetail),
    range: metric("Range", rangeValue, rangeTone, rangeDetail),
    volume: metric("Volume", volumeValue, volumeTone, volumeDetail),
    volatility: metric("ATR14", volatilityValue, volatilityTone, volatilityDetail),
    statusLabel,
    statusTone,
    primaryLine,
    confirmationLine,
    levels: {
      support,
      resistance,
      stopReference: support,
      downsideToSupportPct,
      upsideToResistancePct,
    },
    movingAverages: {
      ema20,
      ema50,
      ema200,
    },
    checklist,
    dataPoints: sorted.length,
  };
}
