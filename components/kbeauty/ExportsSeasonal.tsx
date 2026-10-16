"use client";

import { useMemo, useState } from "react";
import type { CellSeries } from "@/lib/kbeauty/trade";
import type { Period } from "@/lib/kbeauty/tradePeriods";
import { windowLetters, type EntryMark } from "@/lib/kbeauty/tradeNotes";
import { formatMeasure, formatTick, niceTicks, seasonLines, spreadLabels, type Measure, type SeasonLine } from "@/lib/kbeauty/tradeView";
import { cumulativeLines } from "@/lib/kbeauty/tradeCountries";
import { DeltaText, SectionHeader, Swatch, Toggle, useWidth } from "./ExportsBits";
import { Mark } from "./EntryMarks";

/**
 * The seasonal overlay: one Jan-Dec line per year, so a month is read against
 * the same month of earlier years rather than against its neighbour (raw MoM
 * is mostly seasonality — December ships for Q1 shelves, February loses
 * Seollal).
 *
 * NO HUE PER YEAR. Past years are one grey at rising opacity — oldest
 * faintest — and the current year is drawn in the text colour, so the eye
 * lands on this year and reads the others as its backdrop. A rainbow of six
 * years would need six hues this board does not have (green and red mean
 * movement, blue tradable, amber caution) and would make 2021 as loud as
 * 2026. Every line is labelled with its year at its end; labels that would
 * collide are spread apart with a leader back to their line.
 *
 * CUMULATIVE: the same overlay as running January-to-month totals — the
 * year-to-date curve. A year's line stops at its first month not read (a
 * running total cannot step over a hole), and the readout puts this year's
 * total against last year's at the same month.
 *
 * A value that holds a lettered entry (`entries`, those on this series) —
 * the month itself, or in the running total any month from January to it —
 * carries its letter after its value in the readout, and so does the
 * running-total YoY when either year's months hold one.
 */

const H = 220;
const TOP = 12;
const BOTTOM = 22;
const PADL = 52;
const PADR = 46;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Past years' opacity, oldest → newest. Grey at rising strength. */
function rampOpacity(i: number, n: number): number {
  return n <= 1 ? 0.55 : 0.2 + (0.42 * i) / (n - 1);
}

function lastAt(values: (number | null)[]): number {
  for (let m = values.length - 1; m >= 0; m--) if (values[m] != null) return m;
  return -1;
}

export function ExportsSeasonal({
  series,
  periods,
  measure,
  label,
  subject,
  initial = "cumulative",
  entries = [],
}: {
  series: CellSeries;
  periods: Period[];
  measure: Measure;
  label: string;
  /** What is drawn, after the chart's own name: "World · All cosmetics". */
  subject: string;
  initial?: "cumulative" | "monthly";
  entries?: readonly EntryMark[];
}) {
  const [mode, setMode] = useState<"cumulative" | "monthly">(initial);
  const cumulative = mode === "cumulative";
  const title = `${cumulative ? "Year to date, running total" : "Seasonal overlay"} · ${subject}`;
  const lines = useMemo(() => {
    const raw = seasonLines(series, periods, measure, 6);
    return cumulative ? cumulativeLines(raw) : raw;
  }, [series, periods, measure, cumulative]);
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const current = lines.find((l) => l.current);
  const past = lines.filter((l) => !l.current);
  const defaultMonth = current ? lastAt(current.values) : 11;
  const month = hover ?? Math.max(0, defaultMonth);

  // Nothing to overlay: the section is left out.
  if (!lines.length) return null;

  return (
    <section className="border-b border-border px-4 pb-4 pt-4">
      <div className="mb-2">
        <Toggle<"cumulative" | "monthly">
          label="Calendar year"
          value={mode}
          onChange={(m) => {
            setMode(m);
            setHover(null);
          }}
          options={[
            { key: "cumulative", label: "Running total (YTD)" },
            { key: "monthly", label: "Month by month" },
          ]}
        />
      </div>
      <SectionHeader title={title}>
        {cumulative
          ? "Running total from January, one line per year; this year in the text colour, earlier years fading with age."
          : "Each year January to December; this year in the text colour, earlier years fading with age."}
      </SectionHeader>
    <div className="min-w-0 max-w-[1100px]">
      <p className="num flex min-h-[1.4em] flex-wrap items-baseline gap-x-3 gap-y-0.5 text-label" aria-live="polite">
        <b className="font-semibold text-text">{MONTHS[month]}</b>
        {/* A year with no value for the month is left out of the readout. */}
        {[...lines]
          .reverse()
          .filter((l) => l.values[month] != null)
          .map((l) => (
            <span key={l.year} className={l.current ? "font-semibold text-text" : "text-text-dim"}>
              <span className="text-text-faint">{l.year}</span> {formatMeasure(l.values[month], measure)}
              <Mark letters={windowLetters(entries, monthOf(l.year, month), cumulative ? month + 1 : 1)} entries={entries} />
            </span>
          ))}
        {cumulative && <CumulativeYoY lines={lines} month={month} entries={entries} />}
      </p>
      <div ref={ref} className="mt-1.5 w-full" style={{ height: H }}>
        {w != null && w > 0 && <Plot lines={lines} past={past} w={w} measure={measure} month={month} hovered={hover} setHover={setHover} label={label} />}
      </div>
      <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-micro text-text-faint">
        {past.map((l, i) => (
          <span key={l.year}>
            <Swatch kind="line" className="bg-text" style={{ opacity: rampOpacity(i, past.length) }} />
            {l.year}
          </span>
        ))}
        {current && (
          <span className="font-semibold text-text-dim">
            <Swatch kind="line" className="bg-text" />
            {current.year} (current)
          </span>
        )}
      </p>
    </div>
    </section>
  );
}

function Plot({
  lines,
  past,
  w,
  measure,
  month,
  hovered,
  setHover,
  label,
}: {
  lines: SeasonLine[];
  past: SeasonLine[];
  w: number;
  measure: Measure;
  month: number;
  hovered: number | null;
  setHover: (m: number | null) => void;
  label: string;
}) {
  const plotW = Math.max(40, w - PADL - PADR);
  const plotH = H - TOP - BOTTOM;
  const x = (m: number) => PADL + (m / 11) * plotW;
  const ticks = niceTicks(Math.max(0, ...lines.flatMap((l) => l.values.map((v) => v ?? 0))));
  const yMax = ticks[ticks.length - 1];
  const y = (v: number) => TOP + plotH * (1 - v / yMax);
  const mono = "var(--font-mono), monospace";
  const narrow = plotW < 420;

  const pathOf = (vals: (number | null)[]) => {
    let d = "";
    let pen = false;
    vals.forEach((v, m) => {
      if (v == null) {
        pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${x(m).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };

  // End labels. Lines that run to December share the right margin, spread so
  // they cannot overlap; a line that stops earlier (the current year, or a
  // year whose later months were not read) is labelled where it stops.
  const ends = lines.map((l) => ({ l, m: lastAt(l.values) })).filter((e) => e.m >= 0);
  const right = ends.filter((e) => e.m === 11);
  const rightY = spreadLabels(right.map((e) => y(e.l.values[11]!)), 11, TOP + 4, TOP + plotH);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    setHover(Math.min(11, Math.max(0, (hovered ?? month) + (e.key === "ArrowLeft" ? -1 : 1))));
  };

  return (
    <svg
      width={w}
      height={H}
      className="block overflow-visible outline-none focus-visible:ring-1 focus-visible:ring-accent-2/60"
      role="img"
      aria-label={`${label}: each year's months overlaid, January to December. Use the arrow keys to read each month.`}
      tabIndex={0}
      onKeyDown={onKey}
      onMouseLeave={() => setHover(null)}
      onBlur={() => setHover(null)}
    >
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PADL} x2={PADL + plotW} y1={y(t)} y2={y(t)} stroke="var(--chart-grid)" strokeWidth={1} />
          <text x={PADL - 6} y={y(t) + 3.5} fontSize={10} textAnchor="end" className="fill-text-faint" fontFamily={mono}>
            {formatTick(t, measure)}
          </text>
        </g>
      ))}
      <line x1={x(month)} x2={x(month)} y1={TOP} y2={TOP + plotH} className="stroke-border-strong" strokeWidth={1} />
      {MONTHS.map((mn, m) => (
        <text key={mn} x={x(m)} y={H - 6} fontSize={10} textAnchor="middle" className={m === month ? "fill-text-dim" : "fill-text-faint"} fontFamily={mono}>
          {narrow ? mn[0] : mn}
        </text>
      ))}
      {past.map((l, i) => (
        <path key={l.year} d={pathOf(l.values)} fill="none" className="stroke-text" strokeOpacity={rampOpacity(i, past.length)} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      ))}
      {lines
        .filter((l) => l.current)
        .map((l) => (
          <path key={l.year} d={pathOf(l.values)} fill="none" className="stroke-text" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        ))}
      {/* the hovered month's points, ringed in the surface colour */}
      {lines.map((l) => {
        const v = l.values[month];
        if (v == null) return null;
        const i = past.indexOf(l);
        return <circle key={`d${l.year}`} cx={x(month)} cy={y(v)} r={l.current ? 4 : 3} className="fill-text stroke-panel" fillOpacity={l.current ? 1 : rampOpacity(i, past.length)} strokeWidth={2} />;
      })}
      {right.map((e, k) => {
        const ly = rightY[k];
        const ey = y(e.l.values[11]!);
        return (
          <g key={`l${e.l.year}`}>
            {Math.abs(ly - ey) > 1.5 && <line x1={x(11) + 2} x2={x(11) + 7} y1={ey} y2={ly - 3} className="stroke-faint-mark" strokeWidth={1} />}
            {/* The lines fade by year; their labels do not: dim at reduced opacity falls under 4.5:1 (2021 read 2.6:1 light). */}
            <text x={x(11) + 9} y={ly} fontSize={10} className={e.l.current ? "fill-text" : "fill-text-dim"} fontWeight={e.l.current ? 700 : 400} fontFamily={mono}>
              {e.l.year}
            </text>
          </g>
        );
      })}
      {ends
        .filter((e) => e.m < 11)
        .map((e) => {
          const ey = y(e.l.values[e.m]!);
          return (
            <text key={`e${e.l.year}`} x={x(e.m) + 7} y={ey - 6} fontSize={10} fontWeight={e.l.current ? 700 : 400} className={e.l.current ? "fill-text" : "fill-text-dim"} fontFamily={mono}>
              {e.l.year}
            </text>
          );
        })}
      {/* hit columns, one per month */}
      {MONTHS.map((mn, m) => (
        <rect key={`h${mn}`} x={x(m) - plotW / 22} y={TOP} width={plotW / 11} height={plotH + BOTTOM} fill="transparent" onMouseEnter={() => setHover(m)} onClick={() => setHover(m)} />
      ))}
    </svg>
  );
}

/** "2026-08" — a year's month on the overlay, as an entry's period reads it. */
function monthOf(year: number, month: number): Period {
  return `${year}-${String(month + 1).padStart(2, "0")}` as Period;
}

/** This year's Jan-to-month total against last year's — only when both are read; lettered when either year's months hold an entry. */
function CumulativeYoY({ lines, month, entries }: { lines: SeasonLine[]; month: number; entries: readonly EntryMark[] }) {
  const cur = lines.find((l) => l.current);
  const prev = cur ? lines.find((l) => l.year === cur.year - 1) : undefined;
  const a = cur?.values[month];
  const b = prev?.values[month];
  if (a == null || b == null || b <= 0) return null;
  return (
    <span className="text-text-faint">
      Jan–{MONTHS[month]} {cur!.year} vs {prev!.year} <DeltaText className="font-semibold" d={{ pct: a / b - 1, why: null }} />
      <Mark letters={windowLetters(entries, monthOf(cur!.year, month), month + 1, 12)} entries={entries} />
    </span>
  );
}
