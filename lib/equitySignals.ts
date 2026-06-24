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
  levels: {
    support?: number;
    resistance?: number;
    stopReference?: number;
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

function nearestLow(candles: Candle[]): number | undefined {
  const lows = candles.map((c) => c.low).filter((v) => v > 0);
  return lows.length ? Math.min(...lows) : undefined;
}

function nearestHigh(candles: Candle[]): number | undefined {
  const highs = candles.map((c) => c.high).filter((v) => v > 0);
  return highs.length ? Math.max(...highs) : undefined;
}

function metric(label: string, value: string, tone: SignalTone, detail?: string): EquitySignalMetric {
  return { label, value, tone, detail };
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
  const ma20 = avg(closes.slice(-20));
  const ma50 = avg(closes.slice(-50));
  const ret5 = pctChange(current, sorted.at(-6)?.close);
  const ret20 = pctChange(current, sorted.at(-21)?.close);
  const window60 = sorted.slice(-60);
  const support = nearestLow(window60.slice(-20));
  const resistance = nearestHigh(window60.slice(-20));
  const low60 = nearestLow(window60);
  const high60 = nearestHigh(window60);

  let trendTone: SignalTone = "neutral";
  let trendValue = "Range / mixed";
  let trendDetail = "Needs more MA confirmation";
  if (ma20 && ma50) {
    if (current >= ma20 && ma20 >= ma50) {
      trendTone = "up";
      trendValue = "Constructive";
      trendDetail = "Price ≥ 20D MA ≥ 50D MA";
    } else if (current <= ma20 && ma20 <= ma50) {
      trendTone = "down";
      trendValue = "Deteriorating";
      trendDetail = "Price ≤ 20D MA ≤ 50D MA";
    } else {
      trendDetail = "MA stack is not aligned";
    }
  } else if (ma20) {
    trendTone = current >= ma20 ? "up" : "down";
    trendValue = current >= ma20 ? "Above 20D" : "Below 20D";
    trendDetail = "50D MA unavailable";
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

  const checklist: string[] = [];
  if (trendTone === "up") checklist.push("Trend tailwind: price/MA stack is supportive.");
  if (trendTone === "down") checklist.push("Trend risk: price/MA stack is weakening.");
  if (ret5 != null && ret5 > 5) checklist.push("Chase risk: short-term move is extended.");
  if (ret5 != null && ret5 < -5) checklist.push("Drawdown watch: recent momentum is negative.");
  if (low60 && high60 && high60 > low60) {
    const pos = ((current - low60) / (high60 - low60)) * 100;
    if (pos >= 80) checklist.push("Near upper range: watch breakout vs fade.");
    if (pos <= 20) checklist.push("Near lower range: watch breakdown vs base-building.");
  }
  if (volumeTone === "up") checklist.push("Volume confirmation: latest bar traded above normal activity.");
  if (checklist.length === 0) checklist.push("No strong deterministic setup flag from available candles.");

  return {
    trend: metric("Trend", trendValue, trendTone, trendDetail),
    momentum: metric("Momentum", momentumValue, momentumTone, momentumDetail),
    range: metric("Range", rangeValue, rangeTone, rangeDetail),
    volume: metric("Volume", volumeValue, volumeTone, volumeDetail),
    levels: {
      support,
      resistance,
      stopReference: support,
    },
    checklist,
    dataPoints: sorted.length,
  };
}
