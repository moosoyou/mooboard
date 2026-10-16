"use client";

import { useMemo } from "react";
import { SMALL_BASE_RULE, gridWindow, type BasisCube, type BucketOrTotal, type DestinationInfo, type View } from "@/lib/kbeauty/trade";
import { formatPct } from "@/lib/kbeauty/tradeFormat";
import { formatMeasure, gridShift, gridView, measureOfWindow, periodKeyLabel, type GridViewCell, type Measure } from "@/lib/kbeauty/tradeView";
import { windowLine, type TradeRecords } from "@/lib/kbeauty/tradeRecords";
import { periodYear, shortMonth, type Period } from "@/lib/kbeauty/tradePeriods";
import { entriesOn, lettersBeyond, windowLetters, type EntryMark } from "@/lib/kbeauty/tradeNotes";
import type { SeriesKey } from "@/lib/kbeauty/tradeRegions";
import { MOVEMENT_TONE } from "@/lib/kbeauty/signal";
import { DeltaText, Swatch } from "./ExportsBits";
import { Mark, plainMarks } from "./EntryMarks";

/**
 * Destination × category at one window — the newest month, the newest
 * complete quarter or the newest complete year, following the view toggle.
 *
 * Each cell carries its value and its YoY together, in figures. The
 * background says only which way it moved — green up, red down, grey inside
 * ±1% — and the YoY is set in bold at |YoY| ≥ 25%; the numbers themselves
 * stay in the text colours. A cell with no % (a small base, a definition
 * change, a year-earlier month not read) shows its value and nothing under
 * it, with no tint; a cell whose value is not complete, or whose line did not
 * exist yet, is blank. The rules are stated once, in the Reference.
 *
 * A window whose festival moved month against a year earlier (Seollal,
 * Chuseok) gets ONE caution line under its label: every cell shares the
 * window, so every tint in it carries the same working-day distortion.
 *
 * A destination's Total tooltip also carries its record line ("Since 2002, to
 * Aug 2026: …", lib/kbeauty/tradeRecords.ts), when `records` is given (All
 * cosmetics only) and the grid's window ends at its month (windowLine) — words
 * in a tooltip, never a badge on the cell, and never under a quarter or a year
 * it does not read.
 *
 * A cell whose window, or whose year-earlier window, holds a lettered entry
 * (tradeNotes, payload `entries` — Rest of world and World, in a bucket
 * holding its lines) carries the letter once: after its value when the value
 * holds it (its YoY beneath then holds it too), after its YoY when only the
 * YoY's year-earlier window does. The tooltip gives the entry's words; they
 * are listed once, under the lede.
 */

export type Pick = { dest: SeriesKey; bucket: BucketOrTotal };

const NO_ENTRIES: readonly EntryMark[] = [];

export function ExportsGrid({
  cube,
  periods,
  view,
  measure,
  destinations,
  picked,
  onPick,
  records = null,
  entries = NO_ENTRIES,
}: {
  cube: BasisCube;
  periods: Period[];
  view: View;
  measure: Measure;
  destinations: DestinationInfo[];
  picked: Pick | null;
  onPick: (p: Pick | null) => void;
  /** The record readings, when they are this cube's (All cosmetics) and to its newest month. */
  records?: TradeRecords | null;
  /** The lettered entries (EntryMark), each placed on the series that hold it. */
  entries?: readonly EntryMark[];
}) {
  const w = useMemo(() => gridWindow(cube.series.WORLD.total!, periods, view), [cube, periods, view]);
  const cells = useMemo(() => {
    const m = new Map<string, GridViewCell>();
    if (w) for (const c of gridView(cube, periods, w, measure)) m.set(`${c.destination}|${c.bucket}`, c);
    return m;
  }, [cube, periods, w, measure]);
  const shifted = useMemo(() => (w ? gridShift(cube.series.WORLD.total!, periods, w, measure) : null), [cube, periods, w, measure]);
  // "Since 2002, to Aug 2026: 12-month total …" per destination, for its Total tooltip —
  // only under a window that ends at the readings' month (the Monthly grid, not Q2 or 2025).
  const recordNote = useMemo(() => {
    const m = new Map<SeriesKey, string>();
    for (const d of destinations) {
      const line = windowLine(records, w ? periods[w.end] : null, d.key, entries);
      if (line) m.set(d.key, line);
    }
    return m;
  }, [records, w, periods, destinations, entries]);
  // A cell's letters: the entries its window or its year-earlier window holds, on its own series.
  const lettersAt = (dest: SeriesKey, bucket: BucketOrTotal) => (w ? windowLetters(entriesOn(entries, cube.key, bucket, dest), periods[w.end], w.len, 12) : []);
  // Those its value's own window holds: the rest sit after its YoY.
  const valueLetters = (dest: SeriesKey, bucket: BucketOrTotal) => (w ? windowLetters(entriesOn(entries, cube.key, bucket, dest), periods[w.end], w.len) : []);
  const gridLetters = [...new Set(destinations.flatMap((d) => ["total" as BucketOrTotal, ...cube.buckets.map((b) => b.key)].flatMap((b) => lettersAt(d.key, b))))].sort();

  if (!w) return null;

  const cols: { key: BucketOrTotal; label: string; title: string }[] = [
    ...cube.buckets.map((b) => ({ key: b.key as BucketOrTotal, label: b.label, title: `${b.tooltip}\n\n${b.codes.map((c) => `${c.hs10}  ${c.titleKo} — ${c.titleEn}`).join("\n")}` })),
    { key: "total" as BucketOrTotal, label: "Total", title: `Every line in ${cube.label}.` },
  ];
  const windowLabel = periodKeyLabel(w.label);

  return (
    <>
      <p className="mb-2 text-label text-text-faint">
        <b className="font-semibold text-text-dim">{windowLabel}</b> {measure === "usd" ? "value, FOB USD," : "unit value, $ per kg,"} and YoY against{" "}
        {w.len === 12 ? String(periodYear(periods[w.end]) - 1) : `the same ${w.len === 1 ? "month" : "quarter"} a year earlier`}. Click a cell for its series.
      </p>
      {shifted && (
        <p className="-mt-1 mb-2 max-w-[120ch] text-label text-caution">
          Calendar-shifted — every YoY below: {shifted.shift.note}
          {shifted.pair?.pct != null && (
            <>
              {" "}
              World {shortMonth(shifted.shift.pair[0])}–{shortMonth(shifted.shift.pair[1])} combined: <DeltaText d={shifted.pair} />.
            </>
          )}
        </p>
      )}
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[760px] border-collapse text-data">
          <thead>
            <tr className="border-b border-border-strong text-left align-bottom text-micro uppercase tracking-wider text-text-faint">
              <th scope="col" className="sticky left-0 z-[1] bg-panel px-2 py-1.5 font-semibold">
                Destination
              </th>
              {cols.map((c) => (
                <th key={c.key} scope="col" title={c.title} className={`cursor-help px-2 py-1.5 text-right font-semibold ${c.key === "total" ? "border-l border-border-strong" : ""}`}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {destinations.map((d) => {
              const members = d.members.length > 1 ? `${d.members.length} countries: ${d.members.map((m) => m.name).join(", ")}` : "";
              const tip = [d.note, members].filter(Boolean).join("\n\n");
              return (
                <tr key={d.key} className={d.key === "WORLD" ? "border-b border-border-strong" : d.key === "ROW" ? "border-t border-border-strong" : "border-b border-border"}>
                  <th scope="row" title={tip || undefined} className={`sticky left-0 z-[1] bg-panel px-2 py-1 text-left align-middle ${tip ? "cursor-help" : ""}`}>
                    <span className={`block whitespace-nowrap ${d.key === "WORLD" ? "font-semibold text-text" : "font-medium text-text-dim"}`}>{d.label}</span>
                    {d.members.length > 1 && <span className="block text-micro font-normal text-text-faint">{d.members.length} countries</span>}
                  </th>
                  {cols.map((c) => {
                    const cell = cells.get(`${d.key}|${c.key}`);
                    const sel = picked?.dest === d.key && picked.bucket === c.key;
                    const letters = lettersAt(d.key, c.key);
                    const words = letters.flatMap((l) => entries.filter((e) => e.letter === l).map((e) => `${l}: ${e.text}`));
                    return (
                      // A cell with no rate keeps the panel's own fill: any grey would read as "flat" (the legend's grey). Why it has
                      // no rate is the method line under the table (SMALL_BASE_RULE), not a mark on the cell.
                      <td key={c.key} className={`p-0 align-middle ${cell?.movement ? MOVEMENT_TONE[cell.movement].tint : "bg-panel"} ${c.key === "total" ? "border-l border-border-strong" : ""}`}>
                        {cell ? (
                          <button
                            type="button"
                            onClick={() => onPick(sel ? null : { dest: d.key, bucket: c.key })}
                            aria-pressed={sel}
                            title={[cellTitle(cell, d.label, c.label, windowLabel, cube, periods, w, measure, c.key === "total" ? (recordNote.get(d.key) ?? null) : null), ...words].join("\n\n")}
                            className={`block w-full px-2 py-1 text-right ${sel ? "outline outline-2 -outline-offset-2 outline-accent-2" : "hover:bg-panel-2/70"}`}
                          >
                            <CellBody cell={cell} measure={measure} letters={letters} valueLetters={valueLetters(d.key, c.key)} />
                          </button>
                        ) : null}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-micro text-text-faint">
        <span>
          <Swatch kind="box" className={MOVEMENT_TONE.up.tint} />
          YoY up
        </span>
        <span>
          <Swatch kind="box" className={MOVEMENT_TONE.down.tint} />
          YoY down
        </span>
        <span>
          <Swatch kind="box" className={MOVEMENT_TONE.flat.tint} />
          {MOVEMENT_TONE.flat.label}
        </span>
        <span>
          <b className="font-bold text-text-dim">bold</b> = |YoY| ≥ 25%
        </span>
        <span>{SMALL_BASE_RULE}</span>
        {/* "lower case": the view's charts flag a calendar shift with an amber capital C. */}
        {gridLetters.length > 0 && <span>{gridLetters.join(", ")} (lower case) in a cell: a single-month entry its value or YoY holds, listed at the top of the tab</span>}
      </p>
    </>
  );
}

function CellBody({ cell, measure, letters, valueLetters }: { cell: GridViewCell; measure: Measure; letters: string[]; valueLetters: string[] }) {
  if (cell.notDefined || cell.value == null) return null;
  const d = cell.delta;
  return (
    <>
      <span className="num block text-text">
        {formatMeasure(cell.value, measure)}
        <Mark letters={valueLetters} />
      </span>
      {d.pct != null && (
        <span className={`num block text-micro ${cell.bold ? "font-bold text-text" : "text-text-dim"}`}>
          {formatPct(d.pct)}
          <Mark letters={lettersBeyond(letters, valueLetters)} />
        </span>
      )}
    </>
  );
}

function cellTitle(
  cell: GridViewCell,
  dest: string,
  bucket: string,
  windowLabel: string,
  cube: BasisCube,
  periods: Period[],
  w: { end: number; len: number },
  measure: Measure,
  record: string | null,
): string {
  const head = `${dest} · ${bucket} · ${windowLabel}`;
  // Its letters read as words in a tooltip: "+43.3% (c)".
  const rec = record ? `\n\n${plainMarks(record)}\n` : "\n";
  if (cell.notDefined || cell.value == null) return `${head}${rec}Click for the series.`;
  const s = cube.series[cell.destination][cell.bucket]!;
  const prior = measureOfWindow(s, w.end - 12, w.len, measure);
  const change = cell.delta.pct != null ? `\nYoY ${formatPct(cell.delta.pct)} against ${formatMeasure(prior, measure)}` : "";
  return `${head}\n${formatMeasure(cell.value, measure)}${change}${rec}Click for the series.`;
}
