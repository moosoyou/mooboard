"use client";

import { useEffect, useRef, useState } from "react";
import {
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  ColorType,
  CrosshairMode,
  LineStyle,
  TickMarkType,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import { useCandles } from "@/lib/hooks";
import type { Candle, Resolution } from "@/lib/types";

const TZ = "Asia/Seoul";

function kstTickFormatter(
  time: UTCTimestamp | number,
  tickMarkType: TickMarkType,
  locale: string,
): string {
  const d = new Date((time as number) * 1000);
  const base: Intl.DateTimeFormatOptions = { timeZone: TZ };
  switch (tickMarkType) {
    case TickMarkType.Year:
      return d.toLocaleString(locale, { ...base, year: "numeric" });
    case TickMarkType.Month:
      return d.toLocaleString(locale, { ...base, month: "short" });
    case TickMarkType.DayOfMonth:
      return d.toLocaleString(locale, { ...base, day: "numeric" });
    case TickMarkType.Time:
      return d.toLocaleString(locale, {
        ...base,
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
    default:
      return d.toLocaleString(locale, {
        ...base,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      });
  }
}

const TIMEFRAMES: { label: string; value: Resolution }[] = [
  { label: "5m", value: "5min" },
  { label: "15m", value: "15min" },
  { label: "1H", value: "1h" },
  { label: "1D", value: "1day" },
  { label: "1W", value: "1week" },
  { label: "1M", value: "1month" },
];

// EMA ribbon periods and colors.
const EMAS: { period: number; color: string }[] = [
  { period: 5, color: "#f0b90b" },
  { period: 10, color: "#4c9aff" },
  { period: 20, color: "#16c784" },
  { period: 50, color: "#ea3943" },
  { period: 100, color: "#a855f7" },
  { period: 150, color: "#ec4899" },
  { period: 200, color: "#e6edf3" },
];

type Pt = { time: UTCTimestamp; value: number };

function ema(candles: Candle[], period: number): Pt[] {
  if (candles.length < period) return [];
  const k = 2 / (period + 1);
  const out: Pt[] = [];
  let prev = 0;
  for (let i = 0; i < period; i++) prev += candles[i].close;
  prev /= period;
  out.push({ time: candles[period - 1].time as UTCTimestamp, value: prev });
  for (let i = period; i < candles.length; i++) {
    prev = candles[i].close * k + prev * (1 - k);
    out.push({ time: candles[i].time as UTCTimestamp, value: prev });
  }
  return out;
}

/** Wilder RSI, aligned to candle indices (null until enough data). */
function rsi(closes: number[], period = 14): (number | null)[] {
  const out: (number | null)[] = new Array(closes.length).fill(null);
  if (closes.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const ch = closes[i] - closes[i - 1];
    if (ch >= 0) gain += ch;
    else loss -= ch;
  }
  let avgG = gain / period;
  let avgL = loss / period;
  out[period] = avgL === 0 ? 100 : 100 - 100 / (1 + avgG / avgL);
  for (let i = period + 1; i < closes.length; i++) {
    const ch = closes[i] - closes[i - 1];
    avgG = (avgG * (period - 1) + (ch > 0 ? ch : 0)) / period;
    avgL = (avgL * (period - 1) + (ch < 0 ? -ch : 0)) / period;
    out[i] = avgL === 0 ? 100 : 100 - 100 / (1 + avgG / avgL);
  }
  return out;
}

/** Simple moving average over a contiguous (null-aware) series. */
function smaArr(arr: (number | null)[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(arr.length).fill(null);
  const buf: number[] = [];
  let sum = 0;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (v == null) {
      buf.length = 0;
      sum = 0;
      continue;
    }
    buf.push(v);
    sum += v;
    if (buf.length > period) sum -= buf.shift() as number;
    if (buf.length === period) out[i] = sum / period;
  }
  return out;
}

/** Stochastic RSI (14,14,3,3) → %K and %D. */
function stochRsi(candles: Candle[]) {
  const closes = candles.map((c) => c.close);
  const r = rsi(closes, 14);
  const stoch: (number | null)[] = new Array(closes.length).fill(null);
  for (let i = 0; i < closes.length; i++) {
    if (r[i] == null) continue;
    let lo = Infinity;
    let hi = -Infinity;
    let ok = true;
    for (let j = i - 13; j <= i; j++) {
      const rv = j >= 0 ? r[j] : null;
      if (rv == null) {
        ok = false;
        break;
      }
      lo = Math.min(lo, rv);
      hi = Math.max(hi, rv);
    }
    if (!ok) continue;
    stoch[i] = hi === lo ? 0 : ((r[i] as number - lo) / (hi - lo)) * 100;
  }
  const k = smaArr(stoch, 3);
  const d = smaArr(k, 3);
  const toPts = (a: (number | null)[]): Pt[] =>
    a
      .map((v, i) =>
        v == null ? null : { time: candles[i].time as UTCTimestamp, value: v },
      )
      .filter((x): x is Pt => x !== null);
  return { k: toPts(k), d: toPts(d) };
}

export function LightweightChart({ symbol }: { symbol: string }) {
  const [resolution, setResolution] = useState<Resolution>("1day");
  const [emaOn, setEmaOn] = useState<Record<number, boolean>>(
    Object.fromEntries(EMAS.map((e) => [e.period, true])),
  );
  const [showStoch, setShowStoch] = useState(true);
  const { data: candles, isLoading } = useCandles(symbol, resolution);

  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const emaRefs = useRef<Map<number, ISeriesApi<"Line">>>(new Map());
  const stochKRef = useRef<ISeriesApi<"Line"> | null>(null);
  const stochDRef = useRef<ISeriesApi<"Line"> | null>(null);

  // Create chart + price-pane series once.
  useEffect(() => {
    if (!containerRef.current) return;
    const chart = createChart(containerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#8b98a8",
        fontFamily: "var(--font-geist-mono), monospace",
      },
      grid: {
        vertLines: { color: "rgba(28,36,48,0.5)" },
        horzLines: { color: "rgba(28,36,48,0.5)" },
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: "#1c2430" },
      timeScale: {
        borderColor: "#1c2430",
        timeVisible: true,
        secondsVisible: false,
        tickMarkFormatter: kstTickFormatter,
      },
      localization: {
        timeFormatter: (t: UTCTimestamp | number) =>
          new Date((t as number) * 1000).toLocaleString("en-US", {
            timeZone: TZ,
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
          }),
      },
      autoSize: true,
    });
    chartRef.current = chart;

    candleSeriesRef.current = chart.addSeries(CandlestickSeries, {
      upColor: "#16c784",
      downColor: "#ea3943",
      borderUpColor: "#16c784",
      borderDownColor: "#ea3943",
      wickUpColor: "#16c784",
      wickDownColor: "#ea3943",
    });
    volSeriesRef.current = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "vol",
    });
    chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.85, bottom: 0 } });

    for (const { period, color } of EMAS) {
      const s = chart.addSeries(LineSeries, {
        color,
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      emaRefs.current.set(period, s);
    }

    return () => {
      chart.remove();
      chartRef.current = null;
      emaRefs.current.clear();
      stochKRef.current = null;
      stochDRef.current = null;
    };
  }, []);

  // Price / volume / EMA data.
  useEffect(() => {
    if (!candles || !candleSeriesRef.current) return;
    candleSeriesRef.current.setData(
      candles.map((c) => ({
        time: c.time as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      })),
    );
    volSeriesRef.current?.setData(
      candles.map((c) => ({
        time: c.time as UTCTimestamp,
        value: c.volume,
        color: c.close >= c.open ? "rgba(22,199,132,0.4)" : "rgba(234,57,67,0.4)",
      })),
    );
    for (const { period } of EMAS) {
      const s = emaRefs.current.get(period);
      s?.setData(emaOn[period] ? ema(candles, period) : []);
    }
    chartRef.current?.timeScale().fitContent();
  }, [candles, emaOn]);

  // Stochastic RSI in its own lower pane.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    if (showStoch && candles) {
      if (!stochKRef.current) {
        stochKRef.current = chart.addSeries(
          LineSeries,
          { color: "#4c9aff", lineWidth: 1, priceLineVisible: false, lastValueVisible: false },
          1,
        );
        stochDRef.current = chart.addSeries(
          LineSeries,
          { color: "#f0b90b", lineWidth: 1, priceLineVisible: false, lastValueVisible: false },
          1,
        );
        stochKRef.current.createPriceLine({
          price: 80,
          color: "rgba(234,57,67,0.5)",
          lineStyle: LineStyle.Dashed,
          lineWidth: 1,
          axisLabelVisible: true,
          title: "80",
        });
        stochKRef.current.createPriceLine({
          price: 20,
          color: "rgba(22,199,132,0.5)",
          lineStyle: LineStyle.Dashed,
          lineWidth: 1,
          axisLabelVisible: true,
          title: "20",
        });
        chart.panes()[1]?.setHeight(120);
      }
      const { k, d } = stochRsi(candles);
      stochKRef.current.setData(k);
      stochDRef.current?.setData(d);
    } else {
      if (stochKRef.current) chart.removeSeries(stochKRef.current);
      if (stochDRef.current) chart.removeSeries(stochDRef.current);
      stochKRef.current = null;
      stochDRef.current = null;
    }
  }, [candles, showStoch]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border px-4 py-1.5">
        {/* EMA ribbon toggles */}
        <span className="text-[10px] uppercase tracking-wider text-text-faint">
          EMA
        </span>
        <div className="flex items-center gap-1">
          {EMAS.map((e) => (
            <button
              key={e.period}
              onClick={() =>
                setEmaOn((prev) => ({ ...prev, [e.period]: !prev[e.period] }))
              }
              className="num rounded px-1.5 py-0.5 text-[11px] font-semibold transition-opacity"
              style={{
                color: emaOn[e.period] ? "#07090d" : e.color,
                background: emaOn[e.period] ? e.color : "transparent",
                opacity: emaOn[e.period] ? 1 : 0.5,
                border: `1px solid ${e.color}`,
              }}
              title={`EMA ${e.period}`}
            >
              {e.period}
            </button>
          ))}
        </div>
        <button
          onClick={() => setShowStoch((v) => !v)}
          className={`rounded px-2 py-0.5 text-[11px] font-medium ${
            showStoch ? "bg-accent/15 text-accent" : "text-text-faint hover:text-text-dim"
          }`}
          title="Stochastic RSI (14, 14, 3, 3)"
        >
          Stoch RSI
        </button>

        <div className="ml-auto flex items-center gap-1">
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf.value}
              onClick={() => setResolution(tf.value)}
              className={`rounded px-2.5 py-1 text-[11px] font-semibold ${
                resolution === tf.value
                  ? "bg-panel-2 text-text"
                  : "text-text-faint hover:text-text-dim"
              }`}
            >
              {tf.label}
            </button>
          ))}
        </div>
      </div>
      <div className="relative flex-1">
        {isLoading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center text-xs text-text-faint">
            Loading chart…
          </div>
        )}
        <div ref={containerRef} className="absolute inset-0" />
      </div>
    </div>
  );
}
