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
import { useChartPrefs } from "@/lib/useChartPrefs";
import { fmtPrice, fmtVolume, fmtPct, fmtPair } from "@/lib/format";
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
      return d.toLocaleString(locale, { ...base, hour: "2-digit", minute: "2-digit", hour12: false });
    default:
      return d.toLocaleString(locale, { ...base, hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  }
}

const TIMEFRAMES: { label: string; value: Resolution }[] = [
  { label: "1m", value: "1min" },
  { label: "5m", value: "5min" },
  { label: "15m", value: "15min" },
  { label: "1H", value: "1h" },
  { label: "4H", value: "4h" },
  { label: "6H", value: "6h" },
  { label: "12H", value: "12h" },
  { label: "1D", value: "1day" },
  { label: "1W", value: "1week" },
  { label: "1M", value: "1month" },
];

const EMAS: { period: number; color: string }[] = [
  { period: 5, color: "#f0b90b" },
  { period: 10, color: "#4c9aff" },
  { period: 20, color: "#3fce8f" },
  { period: 50, color: "#f0555f" },
  { period: 100, color: "#a855f7" },
  { period: 150, color: "#ec4899" },
  { period: 200, color: "#94a3b8" },
];

/** Read theme-dependent chart colors from CSS variables (so candles/grid/text
 * follow light/dark mode). */
function chartColors() {
  const s = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => s.getPropertyValue(name).trim() || fallback;
  return {
    text: v("--text-dim", "#a3a3a3"),
    grid: v("--chart-grid", "rgba(255,255,255,0.05)"),
    border: v("--border", "#262626"),
    up: v("--up", "#3fce8f"),
    down: v("--down", "#f0555f"),
  };
}

type Pt = { time: UTCTimestamp; value: number };

type Legend = {
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  emas: { period: number; color: string; value: number }[];
};

// ---- indicator math ----
function emaPts(candles: Candle[], period: number): Pt[] {
  const v = emaArr(candles.map((c) => c.close), period);
  return toPts(candles, v);
}
function emaArr(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (values.length < period) return out;
  const k = 2 / (period + 1);
  let prev = 0;
  for (let i = 0; i < period; i++) prev += values[i];
  prev /= period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}
function emaNullable(arr: (number | null)[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(arr.length).fill(null);
  const start = arr.findIndex((v) => v != null);
  if (start < 0 || arr.length - start < period) return out;
  const k = 2 / (period + 1);
  let prev = 0;
  for (let i = start; i < start + period; i++) prev += arr[i] as number;
  prev /= period;
  out[start + period - 1] = prev;
  for (let i = start + period; i < arr.length; i++) {
    if (arr[i] == null) continue;
    prev = (arr[i] as number) * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}
function rsiArr(closes: number[], period = 14): (number | null)[] {
  const out: (number | null)[] = new Array(closes.length).fill(null);
  if (closes.length <= period) return out;
  let g = 0, l = 0;
  for (let i = 1; i <= period; i++) {
    const ch = closes[i] - closes[i - 1];
    if (ch >= 0) g += ch;
    else l -= ch;
  }
  let aG = g / period, aL = l / period;
  out[period] = aL === 0 ? 100 : 100 - 100 / (1 + aG / aL);
  for (let i = period + 1; i < closes.length; i++) {
    const ch = closes[i] - closes[i - 1];
    aG = (aG * (period - 1) + (ch > 0 ? ch : 0)) / period;
    aL = (aL * (period - 1) + (ch < 0 ? -ch : 0)) / period;
    out[i] = aL === 0 ? 100 : 100 - 100 / (1 + aG / aL);
  }
  return out;
}
function smaArr(arr: (number | null)[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(arr.length).fill(null);
  const buf: number[] = [];
  let sum = 0;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (v == null) { buf.length = 0; sum = 0; continue; }
    buf.push(v); sum += v;
    if (buf.length > period) sum -= buf.shift() as number;
    if (buf.length === period) out[i] = sum / period;
  }
  return out;
}
function toPts(candles: Candle[], arr: (number | null)[]): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < candles.length; i++) {
    if (arr[i] != null) out.push({ time: candles[i].time as UTCTimestamp, value: arr[i] as number });
  }
  return out;
}
function stochRsi(candles: Candle[]) {
  const r = rsiArr(candles.map((c) => c.close), 14);
  const stoch: (number | null)[] = new Array(r.length).fill(null);
  for (let i = 0; i < r.length; i++) {
    if (r[i] == null) continue;
    let lo = Infinity, hi = -Infinity, ok = true;
    for (let j = i - 13; j <= i; j++) {
      const rv = j >= 0 ? r[j] : null;
      if (rv == null) { ok = false; break; }
      lo = Math.min(lo, rv); hi = Math.max(hi, rv);
    }
    if (!ok) continue;
    stoch[i] = hi === lo ? 0 : (((r[i] as number) - lo) / (hi - lo)) * 100;
  }
  const k = smaArr(stoch, 3);
  return { k: toPts(candles, k), d: toPts(candles, smaArr(k, 3)) };
}
function bollinger(candles: Candle[], period = 20, mult = 2) {
  const upper: Pt[] = [], mid: Pt[] = [], lower: Pt[] = [];
  for (let i = period - 1; i < candles.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += candles[j].close;
    const m = sum / period;
    let v = 0;
    for (let j = i - period + 1; j <= i; j++) { const d = candles[j].close - m; v += d * d; }
    const sd = Math.sqrt(v / period);
    const t = candles[i].time as UTCTimestamp;
    mid.push({ time: t, value: m });
    upper.push({ time: t, value: m + mult * sd });
    lower.push({ time: t, value: m - mult * sd });
  }
  return { upper, mid, lower };
}
function macd(candles: Candle[]) {
  const closes = candles.map((c) => c.close);
  const e12 = emaArr(closes, 12), e26 = emaArr(closes, 26);
  const line = closes.map((_, i) =>
    e12[i] != null && e26[i] != null ? (e12[i] as number) - (e26[i] as number) : null,
  );
  const signal = emaNullable(line, 9);
  const macdPts: Pt[] = [], sigPts: Pt[] = [];
  const hist: { time: UTCTimestamp; value: number; color: string }[] = [];
  for (let i = 0; i < candles.length; i++) {
    const t = candles[i].time as UTCTimestamp;
    if (line[i] != null) macdPts.push({ time: t, value: line[i] as number });
    if (signal[i] != null) sigPts.push({ time: t, value: signal[i] as number });
    if (line[i] != null && signal[i] != null) {
      const h = (line[i] as number) - (signal[i] as number);
      hist.push({ time: t, value: h, color: h >= 0 ? "rgba(63,206,143,0.5)" : "rgba(240,85,95,0.5)" });
    }
  }
  return { macdPts, sigPts, hist };
}

/** Oscillator pane heights, smaller on mobile so the candle pane keeps the
 * majority of the chart. RSI is intentionally the most compact. */
function paneHeights(): { stoch: number; rsi: number; macd: number } {
  const mobile = typeof window !== "undefined" && window.innerWidth < 640;
  return mobile ? { stoch: 70, rsi: 60, macd: 78 } : { stoch: 96, rsi: 84, macd: 108 };
}

export function LightweightChart({ symbol }: { symbol: string }) {
  const { prefs, setResolution, toggleEma, toggleEmaVisible, toggle } = useChartPrefs();
  const { resolution, emaVisible, emaOn, showVolume, showBoll, showStoch, showRsi, showMacd } = prefs;
  const { data: candles, isLoading } = useCandles(symbol, resolution);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [legend, setLegend] = useState<Legend | null>(null);
  const defaultLegend = useRef<Legend | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const emaRefs = useRef<Map<number, ISeriesApi<"Line">>>(new Map());
  const bollRef = useRef<{ u: ISeriesApi<"Line">; m: ISeriesApi<"Line">; l: ISeriesApi<"Line"> } | null>(null);
  // oscillator refs (rebuilt when the enabled set changes)
  const oscList = useRef<ISeriesApi<"Line" | "Histogram">[]>([]);
  const stochK = useRef<ISeriesApi<"Line"> | null>(null);
  const stochD = useRef<ISeriesApi<"Line"> | null>(null);
  const rsiRef = useRef<ISeriesApi<"Line"> | null>(null);
  const macdHist = useRef<ISeriesApi<"Histogram"> | null>(null);
  const macdLine = useRef<ISeriesApi<"Line"> | null>(null);
  const macdSig = useRef<ISeriesApi<"Line"> | null>(null);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  // Create chart + price-pane series once.
  useEffect(() => {
    if (!containerRef.current) return;
    const cc = chartColors();
    const chart = createChart(containerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: cc.text,
        fontFamily: "var(--font-geist-mono), monospace",
      },
      grid: { vertLines: { color: cc.grid }, horzLines: { color: cc.grid } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: cc.border },
      timeScale: {
        borderColor: cc.border,
        timeVisible: true,
        secondsVisible: false,
        tickMarkFormatter: kstTickFormatter,
      },
      localization: {
        timeFormatter: (t: UTCTimestamp | number) =>
          new Date((t as number) * 1000).toLocaleString("en-US", {
            timeZone: TZ, month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
          }),
      },
      autoSize: true,
    });
    chartRef.current = chart;
    candleRef.current = chart.addSeries(CandlestickSeries, {
      upColor: cc.up, downColor: cc.down,
      borderUpColor: cc.up, borderDownColor: cc.down,
      wickUpColor: cc.up, wickDownColor: cc.down,
    });
    volRef.current = chart.addSeries(HistogramSeries, { priceFormat: { type: "volume" }, priceScaleId: "vol" });
    chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.85, bottom: 0 } });
    for (const { period, color } of EMAS) {
      emaRefs.current.set(
        period,
        chart.addSeries(LineSeries, { color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }),
      );
    }
    const mkBoll = (color: string, style: LineStyle) =>
      chart.addSeries(LineSeries, { color, lineWidth: 1, lineStyle: style, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    bollRef.current = {
      u: mkBoll("rgba(76,154,255,0.7)", LineStyle.Solid),
      m: mkBoll("rgba(139,152,168,0.8)", LineStyle.Dashed),
      l: mkBoll("rgba(76,154,255,0.7)", LineStyle.Solid),
    };

    // OHLC + indicator legend that tracks the crosshair (falls back to the
    // latest candle when the pointer leaves the chart).
    chart.subscribeCrosshairMove((param) => {
      const bar =
        param.time && candleRef.current
          ? (param.seriesData.get(candleRef.current) as
              | { open: number; high: number; low: number; close: number }
              | undefined)
          : undefined;
      if (!bar) {
        setLegend(defaultLegend.current);
        return;
      }
      const vol = volRef.current
        ? (param.seriesData.get(volRef.current) as { value: number } | undefined)
        : undefined;
      const emas: Legend["emas"] = [];
      for (const { period, color } of EMAS) {
        const s = emaRefs.current.get(period);
        const d = s ? (param.seriesData.get(s) as { value: number } | undefined) : undefined;
        if (d) emas.push({ period, color, value: d.value });
      }
      setLegend({ ...bar, volume: vol?.value ?? 0, emas });
    });

    return () => {
      chart.remove();
      chartRef.current = null;
      emaRefs.current.clear();
      bollRef.current = null;
      oscList.current = [];
    };
  }, []);

  // Re-apply theme-dependent colors when the user toggles light/dark.
  useEffect(() => {
    function onTheme() {
      const chart = chartRef.current;
      if (!chart) return;
      const cc = chartColors();
      chart.applyOptions({
        layout: { textColor: cc.text },
        grid: { vertLines: { color: cc.grid }, horzLines: { color: cc.grid } },
        rightPriceScale: { borderColor: cc.border },
        timeScale: { borderColor: cc.border },
      });
      candleRef.current?.applyOptions({
        upColor: cc.up, downColor: cc.down,
        borderUpColor: cc.up, borderDownColor: cc.down,
        wickUpColor: cc.up, wickDownColor: cc.down,
      });
    }
    window.addEventListener("themechange", onTheme);
    return () => window.removeEventListener("themechange", onTheme);
  }, []);

  // Rebuild oscillator panes when the enabled set changes.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    for (const s of oscList.current) { try { chart.removeSeries(s); } catch { /* ignore */ } }
    oscList.current = [];
    stochK.current = stochD.current = rsiRef.current = null;
    macdHist.current = macdLine.current = macdSig.current = null;

    let pane = 1;
    const line = (color: string, p: number) =>
      chart.addSeries(LineSeries, { color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false }, p);
    // Remember which pane index holds which oscillator so heights can be
    // re-applied responsively on resize (mobile ⇄ desktop).
    const layout: { pane: number; kind: "stoch" | "rsi" | "macd" }[] = [];

    if (showStoch) {
      const k = line("#4c9aff", pane);
      const d = line("#f0b90b", pane);
      k.createPriceLine({ price: 80, color: "rgba(240,85,95,0.45)", lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: true, title: "80" });
      k.createPriceLine({ price: 20, color: "rgba(63,206,143,0.45)", lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: true, title: "20" });
      layout.push({ pane, kind: "stoch" });
      stochK.current = k; stochD.current = d; oscList.current.push(k, d); pane++;
    }
    if (showRsi) {
      const r = line("#a855f7", pane);
      r.createPriceLine({ price: 70, color: "rgba(240,85,95,0.45)", lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: true, title: "70" });
      r.createPriceLine({ price: 30, color: "rgba(63,206,143,0.45)", lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: true, title: "30" });
      layout.push({ pane, kind: "rsi" });
      rsiRef.current = r; oscList.current.push(r); pane++;
    }
    if (showMacd) {
      const h = chart.addSeries(HistogramSeries, { priceFormat: { type: "price", precision: 4, minMove: 0.0001 }, priceLineVisible: false, lastValueVisible: false }, pane);
      const m = line("#4c9aff", pane);
      const sg = line("#f0b90b", pane);
      layout.push({ pane, kind: "macd" });
      macdHist.current = h; macdLine.current = m; macdSig.current = sg;
      oscList.current.push(h, m, sg); pane++;
    }

    const applyHeights = () => {
      const h = paneHeights();
      const panes = chart.panes();
      for (const { pane: idx, kind } of layout) panes[idx]?.setHeight(h[kind]);
    };
    applyHeights();
    window.addEventListener("resize", applyHeights);
    return () => window.removeEventListener("resize", applyHeights);
  }, [showStoch, showRsi, showMacd]);

  // Push data on candle / indicator changes.
  useEffect(() => {
    if (!candles || !candleRef.current) return;
    candleRef.current.setData(
      candles.map((c) => ({ time: c.time as UTCTimestamp, open: c.open, high: c.high, low: c.low, close: c.close })),
    );
    volRef.current?.setData(
      showVolume
        ? candles.map((c) => ({ time: c.time as UTCTimestamp, value: c.volume, color: c.close >= c.open ? "rgba(63,206,143,0.5)" : "rgba(240,85,95,0.5)" }))
        : [],
    );
    for (const { period } of EMAS) {
      emaRefs.current.get(period)?.setData(emaVisible && emaOn[period] ? emaPts(candles, period) : []);
    }
    if (bollRef.current) {
      const b = showBoll ? bollinger(candles) : { upper: [], mid: [], lower: [] };
      bollRef.current.u.setData(b.upper);
      bollRef.current.m.setData(b.mid);
      bollRef.current.l.setData(b.lower);
    }
    if (stochK.current) { const s = stochRsi(candles); stochK.current.setData(s.k); stochD.current?.setData(s.d); }
    if (rsiRef.current) rsiRef.current.setData(toPts(candles, rsiArr(candles.map((c) => c.close))));
    if (macdLine.current) {
      const m = macd(candles);
      macdHist.current?.setData(m.hist);
      macdLine.current.setData(m.macdPts);
      macdSig.current?.setData(m.sigPts);
    }
    chartRef.current?.timeScale().fitContent();

    // Default legend = latest candle (shown when not hovering).
    const last = candles[candles.length - 1];
    if (last) {
      const emas: Legend["emas"] = [];
      for (const { period, color } of EMAS) {
        if (!emaVisible || !emaOn[period]) continue;
        const pts = emaPts(candles, period);
        if (pts.length) emas.push({ period, color, value: pts[pts.length - 1].value });
      }
      defaultLegend.current = {
        open: last.open,
        high: last.high,
        low: last.low,
        close: last.close,
        volume: last.volume,
        emas,
      };
      setLegend(defaultLegend.current);
    }
  }, [candles, emaVisible, emaOn, showVolume, showBoll, showStoch, showRsi, showMacd]);

  const INDICATORS: { key: "showVolume" | "showBoll" | "showStoch" | "showRsi" | "showMacd"; label: string }[] = [
    { key: "showVolume", label: "Volume" },
    { key: "showBoll", label: "Bollinger Bands (20,2)" },
    { key: "showStoch", label: "Stochastic RSI" },
    { key: "showRsi", label: "RSI (14)" },
    { key: "showMacd", label: "MACD (12,26,9)" },
  ];

  return (
    <div className="flex h-full min-w-0 flex-col overflow-hidden">
      {/* Above the OHLC legend, which is also a z-20 overlay. The chart-area
          wrapper below is `relative` with z-auto, so it opens NO stacking
          context and that legend competes directly with this toolbar; on a tie
          the later element in the DOM wins, so the legend painted over the
          Indicators menu. The menu's own z-50 cannot help — it is trapped in
          this toolbar's stacking context, so the toolbar is what has to rise. */}
      <div className="relative z-30 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border px-4 py-1.5">
        <button
          onClick={toggleEmaVisible}
          aria-pressed={emaVisible}
          title={emaVisible ? "Hide EMA overlays" : "Show EMA overlays"}
          className={`rounded px-1.5 py-0.5 text-label font-semibold uppercase tracking-wider transition-colors ${
            emaVisible ? "text-text-dim hover:text-text" : "text-text-faint hover:text-text-dim"
          }`}
        >
          EMA {emaVisible ? "▾" : "▸"}
        </button>
        {emaVisible && (
          <div className="flex items-center gap-1">
            {EMAS.map((e) => (
              <button
                key={e.period}
                onClick={() => toggleEma(e.period)}
                aria-pressed={emaOn[e.period]}
                aria-label={`EMA ${e.period}`}
                className="num rounded px-1.5 py-0.5 text-data font-semibold"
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
        )}

        <span className="mx-0.5 hidden h-4 w-px bg-border sm:block" />

        {/* Indicators menu */}
        <div ref={menuRef} className="relative">
          <button
            onClick={() => setMenuOpen((v) => !v)}
            className="rounded border border-border px-2 py-0.5 text-data font-medium text-text-dim hover:border-border-strong hover:text-text"
          >
            Indicators ▾
          </button>
          {menuOpen && (
            <div className="absolute left-0 z-50 mt-1 w-52 overflow-hidden rounded border border-border-strong bg-panel shadow-2xl">
              {INDICATORS.map((ind) => (
                <button
                  key={ind.key}
                  onClick={() => toggle(ind.key)}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-panel-2"
                >
                  <span
                    className={`flex h-3.5 w-3.5 items-center justify-center rounded-sm border text-meta ${
                      prefs[ind.key] ? "border-accent bg-accent text-black" : "border-border-strong text-transparent"
                    }`}
                  >
                    ✓
                  </span>
                  <span className={prefs[ind.key] ? "text-text" : "text-text-dim"}>{ind.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1">
          <span className="mr-0.5 hidden text-label uppercase tracking-wider text-text-faint sm:inline">
            TF
          </span>
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf.value}
              onClick={() => setResolution(tf.value)}
              aria-pressed={resolution === tf.value}
              className={`rounded px-2.5 py-1 text-data font-semibold transition-colors ${
                resolution === tf.value
                  ? "bg-accent/15 text-accent ring-1 ring-inset ring-accent/40"
                  : "text-text-faint hover:text-text-dim"
              }`}
            >
              {tf.label}
            </button>
          ))}
          <span className="mx-1 h-4 w-px bg-border" />
          <button
            onClick={() => {
              const c = chartRef.current;
              if (!c) return;
              c.timeScale().fitContent();
              c.priceScale("right").applyOptions({ autoScale: true });
            }}
            title="Reset view — fit all candles"
            aria-label="Reset chart view"
            className="rounded px-2 py-1 text-data font-semibold text-text-faint hover:text-text-dim"
          >
            ⤢ Fit
          </button>
        </div>
      </div>
      <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        {isLoading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center text-xs text-text-faint">
            Loading chart…
          </div>
        )}
        {!isLoading && candles && candles.length === 0 && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-1 text-center text-xs text-text-faint">
            <span className="text-text-dim">No chart data for {fmtPair(symbol)}</span>
            <span>This symbol may be delisted or unsupported.</span>
          </div>
        )}
        {legend && (
          <div className="pointer-events-none z-20 flex shrink-0 flex-wrap items-center gap-x-2.5 gap-y-0.5 overflow-hidden border-b border-border bg-panel/75 px-2 py-1 text-data backdrop-blur-sm sm:absolute sm:left-2 sm:top-2 sm:max-w-[calc(100%-1rem)] sm:shrink sm:rounded sm:border-0">
            <span className="font-semibold text-text">{fmtPair(symbol)}</span>
            {(() => {
              const up = legend.close >= legend.open;
              const c = up ? "text-up" : "text-down";
              const chg = legend.close - legend.open;
              const pct = legend.open ? (chg / legend.open) * 100 : 0;
              return (
                <>
                  <span className="text-text-faint">
                    O <span className={`num ${c}`}>{fmtPrice(legend.open)}</span>
                  </span>
                  <span className="text-text-faint">
                    H <span className={`num ${c}`}>{fmtPrice(legend.high)}</span>
                  </span>
                  <span className="text-text-faint">
                    L <span className={`num ${c}`}>{fmtPrice(legend.low)}</span>
                  </span>
                  <span className="text-text-faint">
                    C <span className={`num ${c}`}>{fmtPrice(legend.close)}</span>
                  </span>
                  <span className={`num ${c}`}>
                    {chg >= 0 ? "+" : ""}
                    {fmtPrice(chg)} ({fmtPct(pct)})
                  </span>
                  {legend.volume > 0 && (
                    <span className="text-text-faint">
                      Vol <span className="num text-text-dim">{fmtVolume(legend.volume)}</span>
                    </span>
                  )}
                  {legend.emas.map((e) => (
                    <span key={e.period} className="num" style={{ color: e.color }}>
                      {e.period} {fmtPrice(e.value)}
                    </span>
                  ))}
                </>
              );
            })()}
          </div>
        )}
        <div ref={containerRef} className="relative w-full flex-1 sm:absolute sm:inset-0" />
      </div>
    </div>
  );
}
