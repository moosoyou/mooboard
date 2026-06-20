"use client";

import { useEffect, useRef, useState } from "react";
import {
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  ColorType,
  CrosshairMode,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import { useCandles } from "@/lib/hooks";
import type { Candle, Resolution } from "@/lib/types";

const TIMEFRAMES: { label: string; value: Resolution }[] = [
  { label: "5m", value: "5min" },
  { label: "15m", value: "15min" },
  { label: "1H", value: "1h" },
  { label: "1D", value: "1day" },
  { label: "1W", value: "1week" },
];

function sma(candles: Candle[], period: number) {
  const out: { time: UTCTimestamp; value: number }[] = [];
  for (let i = period - 1; i < candles.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += candles[j].close;
    out.push({ time: candles[i].time as UTCTimestamp, value: sum / period });
  }
  return out;
}

/** Self-hosted candlestick chart (TradingView lightweight-charts) fed by our
 * own /api/candles — used for international symbols the TV widget can't show. */
export function LightweightChart({ symbol }: { symbol: string }) {
  const [resolution, setResolution] = useState<Resolution>("1day");
  const [showMA, setShowMA] = useState(true);
  const { data: candles, isLoading } = useCandles(symbol, resolution);

  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const maSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);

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
      timeScale: { borderColor: "#1c2430", timeVisible: true, secondsVisible: false },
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
    chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    maSeriesRef.current = chart.addSeries(LineSeries, {
      color: "#f0b90b",
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
    });
    return () => {
      chart.remove();
      chartRef.current = null;
    };
  }, []);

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
    maSeriesRef.current?.setData(showMA ? sma(candles, 20) : []);
    chartRef.current?.timeScale().fitContent();
  }, [candles, showMA]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-end gap-1 border-b border-border px-4 py-1.5">
        <button
          onClick={() => setShowMA((v) => !v)}
          className={`rounded px-2 py-1 text-[11px] font-medium ${
            showMA ? "bg-accent/15 text-accent" : "text-text-faint hover:text-text-dim"
          }`}
          title="20-period moving average"
        >
          MA20
        </button>
        <div className="mx-1 h-4 w-px bg-border" />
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
