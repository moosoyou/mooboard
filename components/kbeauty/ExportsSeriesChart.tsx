"use client";

import { useId, useMemo, useState } from "react";
import { movementOf, type CellSeries, type View } from "@/lib/kbeauty/trade";
import { formatPct, formatPerKg, formatTonnes, formatUsd } from "@/lib/kbeauty/tradeFormat";
import { periodMonth, periodYear, shortMonth, type Period } from "@/lib/kbeauty/tradePeriods";
import { MONTHLY_BARS, chartPoints, coverageText, formatMeasure, formatTick, niceTicks, periodKeyLabel, type ChartPoint, type Measure } from "@/lib/kbeauty/tradeView";
import { MOVEMENT_TONE, UNREAD_HATCH } from "@/lib/kbeauty/signal";
import { chartFlags } from "@/lib/kbeauty/tradeLongRun";
import { DeltaText, HatchPattern, Swatch, useWidth } from "./ExportsBits";

/**
 * One export series as the tab draws it: grey bars (value, or $/kg), a
 * 3-month line over them in the monthly view, and the YoY strip underneath —
 * green up, red down, grey flat — on its own scale, so a change is never read
 * off the height of a bar.
 *
 * WHAT A BAR NEVER IS. A month with an unread member is hatched in the caution
 * hue across the bar area (not a short bar, not a gap that reads as zero); a
 * quarter or year still in progress is an empty slot marked "2/3", not a
 * short bar that reads as a collapse; a line that did not exist yet (sheet
 * masks before Oct 2019) is simply absent. Calendar-shifted and revised
 * periods are marked C and R in a lane above the bars, in the caution hue.
 *
 * The readout above the chart shows the hovered (or tapped, or arrow-keyed)
 * period, and the newest one otherwise — every value on the chart is readable
 * without a tooltip.
 *
 * THE LONG RUN'S OPTIONS (ExportsLongRun), each off by default so the Monthly
 * view draws exactly as before:
 *  · `completeOnly` — complete periods only: no slot for the period in
 *    progress (the year-to-date lives in the lede), and a period that cannot
 *    be drawn is a plain gap, with no hatch, no "n/len", no small-base dot and
 *    no break tick; a change that is not shown leaves no words in the readout
 *    either. C stays and R does not (chartFlags, tradeLongRun.ts, says why: R
 *    measures a year against the board's own first read, which only the
 *    newest months can differ from);
 *  · `events` — neutral letters in the flag lane (a, b: single-month entries
 *    the view lists under the chart);
 *  · `volume={false}` — dollars only in the readout, no tonnes or $ per kg.
 */

/** A letter in the flag lane at the point keyed `key` ("2004"). */
export interface ChartEvent {
  key: string;
  letter: string;
  title?: string;
}

const FLAG = 14;
const GAP = 10;
const STRIP = 46;
const AXIS = 18;
const PADL = 52;
const PADR = 10;

export function ExportsSeriesChart({
  series,
  periods,
  view,
  measure,
  label,
  barsHeight = 150,
  completeOnly = false,
  events,
  volume = true,
}: {
  series: CellSeries;
  periods: Period[];
  view: View;
  measure: Measure;
  /** What the series is, for the chart's accessible name. */
  label: string;
  barsHeight?: number;
  completeOnly?: boolean;
  events?: ChartEvent[];
  volume?: boolean;
}) {
  const pts = useMemo(() => {
    const all = chartPoints(series, periods, view, measure, view === "monthly" ? MONTHLY_BARS : undefined);
    return completeOnly && all.length && !all[all.length - 1].complete ? all.slice(0, -1) : all;
  }, [series, periods, view, measure, completeOnly]);
  const [hover, setHover] = useState<number | null>(null);
  const [ref, w] = useWidth<HTMLDivElement>();
  const uid = useId().replace(/:/g, "");
  const H = FLAG + barsHeight + GAP + STRIP + AXIS;

  const latest = useMemo(() => {
    for (let k = pts.length - 1; k >= 0; k--) if (pts[k].value != null) return k;
    return pts.length - 1;
  }, [pts]);
  const focus = hover != null && hover < pts.length ? hover : latest;
  const shown = pts[focus];

  return (
    <div className="min-w-0">
      {shown && <Readout p={shown} view={view} measure={measure} hovered={hover != null} completeOnly={completeOnly} volume={volume} />}
      <div ref={ref} className="mt-1.5 w-full" style={{ height: H }}>
        {w != null && w > 0 && pts.length > 0 && (
          <Plot
            pts={pts}
            w={w}
            H={H}
            barsHeight={barsHeight}
            view={view}
            measure={measure}
            hover={hover}
            focus={focus}
            setHover={setHover}
            uid={uid}
            label={label}
            completeOnly={completeOnly}
            events={events}
          />
        )}
      </div>
      <Legend pts={pts} view={view} measure={measure} completeOnly={completeOnly} events={events} />
    </div>
  );
}

function Plot({
  pts,
  w,
  H,
  barsHeight,
  view,
  measure,
  hover,
  focus,
  setHover,
  uid,
  label,
  completeOnly,
  events,
}: {
  pts: ChartPoint[];
  w: number;
  H: number;
  barsHeight: number;
  view: View;
  measure: Measure;
  hover: number | null;
  focus: number;
  setHover: (k: number | null) => void;
  uid: string;
  label: string;
  completeOnly: boolean;
  events?: ChartEvent[];
}) {
  const n = pts.length;
  const plotW = Math.max(40, w - PADL - PADR);
  const band = plotW / n;
  const barW = Math.max(1, Math.min(24, band * 0.72));
  const left = (k: number) => PADL + k * band;
  const cx = (k: number) => PADL + (k + 0.5) * band;

  const ticks = niceTicks(Math.max(0, ...pts.map((p) => Math.max(p.value ?? 0, p.avg ?? 0))));
  const yMax = ticks[ticks.length - 1];
  const y = (v: number) => FLAG + barsHeight * (1 - v / yMax);
  const base = y(0);

  // The YoY strip's own scale: the largest |YoY| on screen, rounded, capped at
  // ±100% so one tiny-base doubling cannot flatten every other bar. Anything
  // beyond the cap is drawn to the edge with a notch.
  const maxAbs = Math.max(0, ...pts.map((p) => Math.abs(p.yoy.pct ?? 0)));
  const capTicks = niceTicks(Math.min(1, Math.max(0.05, maxAbs)));
  const cap = capTicks[capTicks.length - 1];
  const sTop = FLAG + barsHeight + GAP;
  const mid = sTop + STRIP / 2;
  const half = STRIP / 2 - 2;

  let line = "";
  let pen = false;
  pts.forEach((p, k) => {
    if (p.avg == null) {
      pen = false;
      return;
    }
    line += `${pen ? "L" : "M"}${cx(k).toFixed(1)},${y(p.avg).toFixed(1)}`;
    pen = true;
  });

  // X labels: the year at each January (monthly) / Q1 (quarterly) / every
  // year (annual), skipped when too close to the last one drawn.
  const xLabels: { k: number; text: string }[] = [];
  let lastX = -Infinity;
  pts.forEach((p, k) => {
    const period: Period = periodOf(p);
    const isStart = view === "annual" || (view === "quarterly" ? p.key.endsWith("Q1") : periodMonth(period) === 1);
    if (!isStart) return;
    if (cx(k) - lastX < 34) return;
    xLabels.push({ k, text: String(periodYear(period)) });
    lastX = cx(k);
  });
  const endK = n - 1;
  const endText = view === "monthly" ? shortMonth(periodOf(pts[endK])) : view === "quarterly" ? pts[endK].key.slice(5) : "";
  const showEnd = endText && cx(endK) - lastX >= 30 && !xLabels.some((l) => l.k === endK);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const next = Math.min(n - 1, Math.max(0, (hover ?? focus) + (e.key === "ArrowLeft" ? -1 : 1)));
    setHover(next);
  };

  const mono = "var(--font-mono), monospace";
  return (
    <svg
      width={w}
      height={H}
      className="block overflow-visible outline-none focus-visible:ring-1 focus-visible:ring-accent-2/60"
      role="img"
      aria-label={`${label}: ${view} ${measure === "usd" ? "value" : "unit value"}, with year-on-year change. Use the arrow keys to read each period.`}
      tabIndex={0}
      onKeyDown={onKey}
      onMouseLeave={() => setHover(null)}
      onBlur={() => setHover(null)}
    >
      <HatchPattern id={`hatch-${uid}`} />
      {/* gridlines and value ticks */}
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PADL} x2={w - PADR} y1={y(t)} y2={y(t)} stroke="var(--chart-grid)" strokeWidth={1} />
          <text x={PADL - 6} y={y(t) + 3.5} fontSize={10} textAnchor="end" className="fill-text-faint" fontFamily={mono}>
            {formatTick(t, measure)}
          </text>
        </g>
      ))}
      {/* the focused period */}
      <rect x={left(focus)} y={FLAG} width={band} height={H - FLAG - AXIS} className="fill-text/[0.05]" />

      {pts.map((p, k) => {
        const x = cx(k) - barW / 2;
        if (p.value == null) {
          if (completeOnly) return null;
          if (p.missing || p.note) {
            return <rect key={p.key} x={left(k) + 0.5} y={FLAG} width={Math.max(1, band - 1)} height={barsHeight} fill={`url(#hatch-${uid})`} />;
          }
          if (!p.complete && p.months > 0) {
            return band >= 22 ? (
              <text key={p.key} x={cx(k)} y={base - 4} fontSize={9} textAnchor="middle" className="fill-text-faint" fontFamily={mono}>
                {p.months}/{p.len}
              </text>
            ) : (
              <circle key={p.key} cx={cx(k)} cy={base - 3} r={1.5} className="fill-text-faint" />
            );
          }
          return null;
        }
        const top = y(p.value);
        const h = Math.max(0, base - top);
        const r = Math.min(3, barW / 2, h);
        const d = `M${x},${base}V${top + r}Q${x},${top} ${x + r},${top}H${x + barW - r}Q${x + barW},${top} ${x + barW},${top + r}V${base}Z`;
        return <path key={p.key} d={d} className="fill-text-dim" fillOpacity={k === focus ? 0.9 : 0.5} />;
      })}

      {/* baseline */}
      <line x1={PADL} x2={w - PADR} y1={base} y2={base} className="stroke-border-strong" strokeWidth={1} />

      {/* the 3-month line: text colour, 2px, on top of the bars */}
      {line && <path d={line} fill="none" className="stroke-text" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}

      {/* flags: C calendar-shifted, R revised — caution, in a lane of their own;
          an event's letter in neutral ink beside them */}
      {pts.map((p, k) => {
        const fl = chartFlags(p, completeOnly);
        const f = `${fl.shift ? "C" : ""}${fl.revised ? "R" : ""}`;
        const ev = events?.filter((e) => e.key === p.key) ?? [];
        if (!f && !ev.length) return null;
        const letters = ev.map((e) => e.letter).join("");
        return (
          <text key={`f${p.key}`} x={cx(k)} y={FLAG - 4} fontSize={8} fontWeight={700} textAnchor="middle" fontFamily={mono}>
            {ev.length > 0 && <title>{ev.map((e) => e.title ?? e.letter).join("\n")}</title>}
            {letters && <tspan className="fill-text-dim">{letters}</tspan>}
            {f && <tspan className="fill-caution">{letters ? ` ${f}` : f}</tspan>}
          </text>
        );
      })}

      {/* YoY strip */}
      <line x1={PADL} x2={w - PADR} y1={mid} y2={mid} className="stroke-border-strong" strokeWidth={1} />
      <text x={PADL - 6} y={sTop + 8} fontSize={9} textAnchor="end" className="fill-text-faint" fontFamily={mono}>
        +{Math.round(cap * 100)}%
      </text>
      <text x={PADL - 6} y={mid + 3} fontSize={9} textAnchor="end" className="fill-text-faint" fontFamily={mono}>
        YoY
      </text>
      <text x={PADL - 6} y={sTop + STRIP - 2} fontSize={9} textAnchor="end" className="fill-text-faint" fontFamily={mono}>
        −{Math.round(cap * 100)}%
      </text>
      {pts.map((p, k) => {
        const pct = p.yoy.pct;
        if (pct == null) {
          if (completeOnly) return null;
          if (p.yoy.why === "small_base") return <circle key={`y${p.key}`} cx={cx(k)} cy={mid} r={1.6} className="fill-text-faint" />;
          if (p.yoy.why === "break") return <line key={`y${p.key}`} x1={cx(k)} x2={cx(k)} y1={mid - 5} y2={mid + 5} className="stroke-caution-mark" strokeWidth={1.5} />;
          return null;
        }
        const mv = movementOf(pct) ?? "flat";
        const clipped = Math.abs(pct) > cap;
        const h = Math.max(1, (Math.min(Math.abs(pct), cap) / cap) * half);
        const yy = pct >= 0 ? mid - h : mid;
        return (
          <g key={`y${p.key}`}>
            <rect x={cx(k) - barW / 2} y={yy} width={barW} height={h} rx={Math.min(1.5, barW / 2)} className={MOVEMENT_TONE[mv].fill} fillOpacity={k === focus ? 1 : 0.8} />
            {clipped && <line x1={cx(k) - barW / 2} x2={cx(k) + barW / 2} y1={pct >= 0 ? yy + 3 : yy + h - 3} y2={pct >= 0 ? yy + 3 : yy + h - 3} className="stroke-panel" strokeWidth={1.5} />}
          </g>
        );
      })}

      {/* x labels */}
      {xLabels.map((l) => (
        <text key={l.k} x={view === "annual" ? cx(l.k) : left(l.k)} y={H - 4} fontSize={10} textAnchor={view === "annual" ? "middle" : "start"} className="fill-text-faint" fontFamily={mono}>
          {l.text}
        </text>
      ))}
      {showEnd && (
        <text x={cx(endK)} y={H - 4} fontSize={10} textAnchor="end" className="fill-text-faint" fontFamily={mono}>
          {endText}
        </text>
      )}

      {/* hit targets: a whole band per period, wider than any bar */}
      {pts.map((p, k) => (
        <rect key={`h${p.key}`} x={left(k)} y={0} width={band} height={H - AXIS} fill="transparent" onMouseEnter={() => setHover(k)} onClick={() => setHover(k)} />
      ))}
    </svg>
  );
}

/** The month a point ends on. */
function periodOf(p: ChartPoint): Period {
  if (/^\d{4}-\d{2}$/.test(p.key)) return p.key;
  const q = /^(\d{4})-Q([1-4])$/.exec(p.key);
  if (q) return `${q[1]}-${String(Number(q[2]) * 3).padStart(2, "0")}`;
  return `${p.key}-12`;
}

function Readout({ p, view, measure, hovered, completeOnly, volume }: { p: ChartPoint; view: View; measure: Measure; hovered: boolean; completeOnly: boolean; volume: boolean }) {
  const pop = view === "monthly" ? "MoM" : "QoQ";
  return (
    <p className="num flex min-h-[1.4em] flex-wrap items-baseline gap-x-3 gap-y-0.5 text-label" aria-live="polite">
      <b className="font-semibold text-text">
        {periodKeyLabel(p.key)}
        {!hovered && <span className="font-normal text-text-faint"> · newest shown</span>}
      </b>
      {p.value != null ? (
        <>
          <span className="font-semibold text-text">{formatMeasure(p.value, measure)}</span>
          {p.pop && <DeltaText d={p.pop} label={pop} />}
          {/* completeOnly: a change that is not shown leaves no "—" or reason behind. */}
          {(!completeOnly || p.yoy.pct != null) && <DeltaText d={p.yoy} label="YoY" />}
          {p.yoy3mma && <DeltaText d={p.yoy3mma} label="3‑mo YoY" />}
          {volume && (
            <span className="text-text-faint">
              {measure === "usd" ? `${formatTonnes(p.kg)} · ${formatPerKg(p.perKg)}` : `${formatUsd(p.usd)} · ${formatTonnes(p.kg)}`}
            </span>
          )}
        </>
      ) : completeOnly ? null : p.missing ? (
        <span className="text-caution">{coverageText(p.missing)} — withheld, not zero</span>
      ) : p.note ? (
        <span className="text-caution">{p.note}</span>
      ) : p.notDefined ? (
        <span className="text-text-faint">the customs line did not exist yet</span>
      ) : !p.complete && p.months > 0 ? (
        <span className="text-text-faint">
          {p.months} of {p.len} months in — shown once the {view === "quarterly" ? "quarter" : "year"} is complete
        </span>
      ) : (
        <span className="text-text-faint">not published yet</span>
      )}
      {p.shift && <span className="text-caution">calendar-shifted · {p.shift.note}</span>}
      {p.revised && chartFlags(p, completeOnly).revised && (
        <span className="text-caution">
          revised {formatPct(p.revised.pct)} since first banked ({formatUsd(p.revised.first)} → {formatUsd(p.revised.latest)})
        </span>
      )}
    </p>
  );
}

function Legend({ pts, view, measure, completeOnly, events }: { pts: ChartPoint[]; view: View; measure: Measure; completeOnly: boolean; events?: ChartEvent[] }) {
  const any = (f: (p: ChartPoint) => boolean) => pts.some(f);
  const unit = view === "monthly" ? "Monthly" : view === "quarterly" ? "Quarterly" : "Annual";
  return (
    <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-micro text-text-faint">
      <span>
        <Swatch kind="bar" className="bg-text-dim/50" />
        {unit} {measure === "usd" ? "value, FOB USD" : "unit value, $ per kg"}
      </span>
      {view === "monthly" && (
        <span>
          <Swatch kind="line" className="bg-text" />
          {measure === "usd" ? "3-month average" : "3-month unit value"}
        </span>
      )}
      <span>
        YoY strip: <Swatch kind="bar" className={MOVEMENT_TONE.up.swatch} />
        up · <Swatch kind="bar" className={MOVEMENT_TONE.down.swatch} />
        down · <Swatch kind="bar" className={MOVEMENT_TONE.flat.swatch} />
        {MOVEMENT_TONE.flat.label}
      </span>
      {!completeOnly && any((p) => p.yoy.why === "small_base") && <span>· dot = small base, no %</span>}
      {events && events.some((e) => pts.some((p) => p.key === e.key)) && <span>{events.map((e) => e.letter).join(", ")}: single-month entries, listed below</span>}
      {any((p) => !!p.shift) && <span className="text-caution">C calendar-shifted (Seollal/Chuseok moved month vs last year)</span>}
      {any((p) => chartFlags(p, completeOnly).revised) && <span className="text-caution">R revised more than 1% since first banked</span>}
      {!completeOnly && any((p) => p.yoy.why === "break") && <span className="text-caution">| definition break — YoY not comparable</span>}
      {!completeOnly && any((p) => !!p.missing || !!p.note) && (
        <span>
          <Swatch kind="box" style={{ background: UNREAD_HATCH }} />
          not every member read — withheld, not zero
        </span>
      )}
    </p>
  );
}
