"use client";

import { useMemo, useState } from "react";
import { REVISION_LEGEND, movementOf, type CellSeries, type View } from "@/lib/kbeauty/trade";
import { formatPerKg, formatTonnes, formatUsd } from "@/lib/kbeauty/tradeFormat";
import { periodMonth, periodYear, shortMonth, type Period } from "@/lib/kbeauty/tradePeriods";
import { MONTHLY_BARS, chartPoints, formatMeasure, formatTick, niceTicks, periodKeyLabel, pointMarks, revisionText, type ChartPoint, type Measure } from "@/lib/kbeauty/tradeView";
import { windowLetters } from "@/lib/kbeauty/tradeNotes";
import { MOVEMENT_TONE } from "@/lib/kbeauty/signal";
import { unitValueOffered } from "@/lib/kbeauty/tradeBreadth";
import { chartFlags } from "@/lib/kbeauty/tradeLongRun";
import { DeltaText, Swatch, useWidth } from "./ExportsBits";
import { Mark } from "./EntryMarks";

/**
 * One export series as the tab draws it: grey bars (value, or $/kg), a
 * 3-month line over them in the monthly view, and the YoY strip underneath —
 * green up, red down, grey flat — on its own scale, so a change is never read
 * off the height of a bar.
 *
 * WHAT A BAR NEVER IS. A period whose months are not all read is a plain gap —
 * never a short bar, never a mark that annotates what is missing; a quarter or
 * year still in progress is not on the chart (each is the sum of its months);
 * a line that did not exist yet (sheet masks before Oct 2019) starts at its
 * first month. A change that is not shown (a small base, a definition change)
 * leaves its slot in the YoY strip empty. Calendar-shifted and revised periods
 * are marked C and R in a lane above the bars, in the caution hue: those are
 * cautions about figures that ARE shown. R is a month's mark only, in US
 * dollars only (trade.ts `revisionAt`, tradeView `chartPoints`): a quarter, a
 * year or a $ per kg reading never carries one.
 *
 * The readout above the chart shows the hovered (or tapped, or arrow-keyed)
 * period, and the newest one otherwise — every value on the chart is readable
 * without a tooltip.
 *
 * THE LONG RUN'S OPTIONS (ExportsLongRun), each off by default so the Monthly
 * view draws exactly as before:
 *  · `completeOnly` — complete periods only: no slot for the period in
 *    progress (the year-to-date lives in the lede). C stays and R does not
 *    (chartFlags, tradeLongRun.ts, says why: R measures a year against the
 *    board's own first read, which only the newest months can differ from);
 *  · `volume={false}` — dollars only in the readout, no tonnes or $ per kg.
 *
 * `entries` — the lettered single-month entries in this series (the long
 * run's a and b, the Monthly view's c; tradeNotes.ts): in the readout after
 * each figure that holds one (tradeView.pointMarks) — the period's value, and
 * a change whose earlier window holds it, as the year after an entry's YoY
 * does — and, on the long run's charts only (`completeOnly`), a neutral letter
 * in the flag lane over the period that holds one. The Monthly view's lane
 * carries the amber C and R, and a lowercase c beside an amber C reads as one
 * mark at 8px, so its letters stay with the figures. The view lists their
 * words (`entriesWhere`).
 */

/** A lettered entry as the chart reads it: its letter, its month and its words. */
export interface ChartEntry {
  letter: string;
  period: Period;
  text: string | null;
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
  lines = Infinity,
  completeOnly = false,
  entries,
  entriesWhere = "listed below",
  volume = true,
}: {
  series: CellSeries;
  periods: Period[];
  view: View;
  measure: Measure;
  /** What the series is, for the chart's accessible name. */
  label: string;
  barsHeight?: number;
  /** The series' customs lines: its $ per kg is printed only when `unitValueOffered` (a pooled one is mostly mix). */
  lines?: number;
  completeOnly?: boolean;
  entries?: readonly ChartEntry[];
  /** Where the view lists the entries' words, for the legend. */
  entriesWhere?: string;
  volume?: boolean;
}) {
  const pts = useMemo(() => {
    const all = chartPoints(series, periods, view, measure, view === "monthly" ? MONTHLY_BARS : undefined);
    return completeOnly && all.length && !all[all.length - 1].complete ? all.slice(0, -1) : all;
  }, [series, periods, view, measure, completeOnly]);
  const [hover, setHover] = useState<number | null>(null);
  const [ref, w] = useWidth<HTMLDivElement>();
  const H = FLAG + barsHeight + GAP + STRIP + AXIS;

  const latest = useMemo(() => {
    for (let k = pts.length - 1; k >= 0; k--) if (pts[k].value != null) return k;
    return pts.length - 1;
  }, [pts]);
  const focus = hover != null && hover < pts.length ? hover : latest;
  const shown = pts[focus];

  return (
    <div className="min-w-0">
      {shown && (
        <Readout p={shown} periods={periods} view={view} measure={measure} hovered={hover != null} perKgShown={unitValueOffered(lines)} completeOnly={completeOnly} volume={volume} entries={entries} />
      )}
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
            label={label}
            completeOnly={completeOnly}
            periods={periods}
            entries={entries}
          />
        )}
      </div>
      <Legend pts={pts} periods={periods} view={view} measure={measure} completeOnly={completeOnly} entries={entries} entriesWhere={entriesWhere} />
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
  label,
  completeOnly,
  periods,
  entries,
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
  label: string;
  completeOnly: boolean;
  periods: Period[];
  entries?: readonly ChartEntry[];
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

  // X labels: the year at each January (monthly) / Q1 (quarterly), skipped
  // when too close to the last one drawn. Annual: every `stride`-th year,
  // counted back from the newest, so the newest bar is always labelled (on
  // 24 years at 390px, 2004 … 2025 — not 2002 … 2023).
  const xLabels: { k: number; text: string }[] = [];
  let lastX = -Infinity;
  if (view === "annual") {
    const stride = Math.max(1, Math.ceil(34 / band));
    pts.forEach((p, k) => {
      if ((n - 1 - k) % stride === 0) xLabels.push({ k, text: String(periodYear(periodOf(p))) });
    });
  } else {
    pts.forEach((p, k) => {
      const period: Period = periodOf(p);
      const isStart = view === "quarterly" ? p.key.endsWith("Q1") : periodMonth(period) === 1;
      if (!isStart) return;
      if (cx(k) - lastX < 34) return;
      xLabels.push({ k, text: String(periodYear(period)) });
      lastX = cx(k);
    });
  }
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
        if (p.value == null) return null;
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
          on the long run, an entry's letter in neutral ink beside them, over the period that holds it */}
      {pts.map((p, k) => {
        const fl = chartFlags(p, completeOnly);
        const f = `${fl.shift ? "C" : ""}${fl.revised ? "R" : ""}`;
        const ev = entries && completeOnly ? windowLetters(entries, periods[p.end], p.len) : [];
        if (!f && !ev.length) return null;
        const letters = ev.join("");
        return (
          <text key={`f${p.key}`} x={cx(k)} y={FLAG - 4} fontSize={8} fontWeight={700} textAnchor="middle" fontFamily={mono}>
            {ev.length > 0 && <title>{ev.map((l) => entries?.find((e) => e.letter === l)?.text ?? l).join("\n")}</title>}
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
        if (pct == null) return null;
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

function Readout({
  p,
  periods,
  view,
  measure,
  hovered,
  perKgShown,
  completeOnly,
  volume,
  entries,
}: {
  p: ChartPoint;
  periods: Period[];
  view: View;
  measure: Measure;
  hovered: boolean;
  perKgShown: boolean;
  completeOnly: boolean;
  volume: boolean;
  entries?: readonly ChartEntry[];
}) {
  const pop = view === "monthly" ? "MoM" : "QoQ";
  const mk = entries?.length ? pointMarks(p, periods, entries) : null;
  // Each clause only when its figure is there — never a "—" — and $/kg only for a series of at most two lines.
  const side =
    measure === "usd"
      ? [p.kg != null ? formatTonnes(p.kg) : null, perKgShown && p.perKg != null ? formatPerKg(p.perKg) : null]
      : [p.usd != null ? formatUsd(p.usd) : null, p.kg != null ? formatTonnes(p.kg) : null];
  const sideText = side.filter((x): x is string => !!x).join(" · ");
  return (
    <p className="num flex min-h-[1.4em] flex-wrap items-baseline gap-x-3 gap-y-0.5 text-label" aria-live="polite">
      <b className="font-semibold text-text">
        {periodKeyLabel(p.key)}
        {!hovered && <span className="font-normal text-text-faint"> · newest shown</span>}
      </b>
      {p.value != null && (
        <>
          <span className="font-semibold text-text">
            {formatMeasure(p.value, measure)}
            <Mark letters={mk?.value} entries={entries} />
          </span>
          {p.pop && p.pop.pct != null && (
            <span>
              <DeltaText d={p.pop} label={pop} />
              <Mark letters={mk?.pop} entries={entries} />
            </span>
          )}
          {p.yoy.pct != null && (
            <span>
              <DeltaText d={p.yoy} label="YoY" />
              <Mark letters={mk?.yoy} entries={entries} />
            </span>
          )}
          {p.yoy3mma && p.yoy3mma.pct != null && (
            <span>
              <DeltaText d={p.yoy3mma} label="3‑mo YoY" />
              <Mark letters={mk?.yoy3} entries={entries} />
            </span>
          )}
          {volume && sideText && (
            <span className="text-text-faint">
              {sideText}
              {/* The period's tonnes and $ per kg hold what its value holds. */}
              <Mark letters={mk?.value} entries={entries} />
            </span>
          )}
        </>
      )}
      {p.shift && chartFlags(p, completeOnly).shift && (
        <span className="text-caution">
          calendar-shifted · {p.shift.note}
          {/* The figure the note points to, where both months are out. */}
          {p.pair?.pct != null && (
            <>
              {" "}
              {shortMonth(p.shift.pair[0])}–{shortMonth(p.shift.pair[1])} combined <DeltaText d={p.pair} />.
            </>
          )}
        </span>
      )}
      {/* Its own line: the clause is long, and at phone width it must not split the figures above it. */}
      {p.revised && chartFlags(p, completeOnly).revised && <span className="basis-full text-caution">{revisionText(p.revised)}</span>}
    </p>
  );
}

function Legend({
  pts,
  periods,
  view,
  measure,
  completeOnly,
  entries,
  entriesWhere,
}: {
  pts: ChartPoint[];
  periods: Period[];
  view: View;
  measure: Measure;
  completeOnly: boolean;
  entries?: readonly ChartEntry[];
  entriesWhere: string;
}) {
  const any = (f: (p: ChartPoint) => boolean) => pts.some(f);
  // The letters a drawn period holds — the legend names only what the chart shows: by letter where the lane draws
  // them (the long run), in words where they sit only after the readout's figures (the Monthly view).
  const lettered = entries ? [...new Set(pts.flatMap((p) => windowLetters(entries, periods[p.end], p.len, 12)))].sort() : [];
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
      {lettered.length > 0 &&
        (completeOnly ? (
          <span>
            {lettered.join(", ")}: single-month entr{lettered.length === 1 ? "y" : "ies"}, {entriesWhere}
          </span>
        ) : (
          // "lower case": this view's lane flags a calendar shift with an amber capital C.
          <span>
            {lettered.join(", ")} (lower case) after a figure: a single-month entr{lettered.length === 1 ? "y" : "ies"} it holds, {entriesWhere}
          </span>
        ))}
      {any((p) => chartFlags(p, completeOnly).shift) && <span className="text-caution">C calendar-shifted (Seollal/Chuseok moved month vs last year)</span>}
      {any((p) => chartFlags(p, completeOnly).revised) && <span className="text-caution">R {REVISION_LEGEND}</span>}
    </p>
  );
}
