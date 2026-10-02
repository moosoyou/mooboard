"use client";

import { useMemo } from "react";
import { gridWindow, type BasisCube, type BucketOrTotal, type DestinationInfo, type View } from "@/lib/kbeauty/trade";
import { formatPct } from "@/lib/kbeauty/tradeFormat";
import { WHY_TEXT, coverageText, formatMeasure, gridShift, gridView, measureOfWindow, periodKeyLabel, type GridViewCell, type Measure } from "@/lib/kbeauty/tradeView";
import { shortMonth, type Period } from "@/lib/kbeauty/tradePeriods";
import type { SeriesKey } from "@/lib/kbeauty/tradeRegions";
import { MOVEMENT_TONE } from "@/lib/kbeauty/signal";
import { MAX_UNIT_VALUE_LINES, perKgMix } from "@/lib/kbeauty/tradeBreadth";
import { DeltaText, Swatch } from "./ExportsBits";

/**
 * Destination × category at one window — the newest month, the newest
 * complete quarter or the newest complete year, following the view toggle.
 *
 * Each cell carries its value and its YoY together, in figures. The
 * background says only which way it moved — green up, red down, grey inside
 * ±1% — and the YoY is set in bold at |YoY| ≥ 25%; the numbers themselves
 * stay in the text colours. A cell that cannot carry a % says why instead of
 * going blank: "small base" (neutral, value still shown), "not comparable"
 * (caution: the definition changed under it), "prior unread" (caution: the
 * year-earlier window had an unread member), or "n of m read" (caution: a
 * member of the destination was not read, so the total is withheld — never a
 * partial sum that would read as a fall).
 *
 * A window whose festival moved month against a year earlier (Seollal,
 * Chuseok) gets ONE caution line under its label: every cell shares the
 * window, so every tint in it carries the same working-day distortion.
 */

export type Pick = { dest: SeriesKey; bucket: BucketOrTotal };

export function ExportsGrid({
  cube,
  periods,
  view,
  measure,
  destinations,
  picked,
  onPick,
}: {
  cube: BasisCube;
  periods: Period[];
  view: View;
  measure: Measure;
  destinations: DestinationInfo[];
  picked: Pick | null;
  onPick: (p: Pick | null) => void;
}) {
  const w = useMemo(() => gridWindow(cube.series.WORLD.total!, periods, view), [cube, periods, view]);
  const cells = useMemo(() => {
    const m = new Map<string, GridViewCell>();
    if (w) for (const c of gridView(cube, periods, w, measure)) m.set(`${c.destination}|${c.bucket}`, c);
    return m;
  }, [cube, periods, w, measure]);
  const shifted = useMemo(() => (w ? gridShift(cube.series.WORLD.total!, periods, w, measure) : null), [cube, periods, w, measure]);

  if (!w) {
    return (
      <p className="text-data text-text-dim">
        No complete {view === "quarterly" ? "quarter" : view === "annual" ? "year" : "month"} of World exports on the axis yet — the grid starts at the first one.
      </p>
    );
  }

  const cols: { key: BucketOrTotal; label: string; title: string; mix: boolean }[] = [
    ...cube.buckets.map((b) => ({ key: b.key as BucketOrTotal, label: b.label, title: `${b.tooltip}\n\n${b.codes.map((c) => `${c.hs10}  ${c.titleKo} — ${c.titleEn}`).join("\n")}`, mix: false })),
    { key: "total" as BucketOrTotal, label: "Total", title: `Every line in ${cube.label}.`, mix: false },
  ].map((c) => ({ ...c, mix: measure === "perKg" && perKgMix(cube, c.key) }));
  const anyMix = cols.some((c) => c.mix);
  const windowLabel = periodKeyLabel(w.label);

  return (
    <>
      <p className="mb-2 text-label text-text-faint">
        <b className="font-semibold text-text-dim">{windowLabel}</b> {measure === "usd" ? "value, FOB USD," : "unit value, $ per kg,"} and YoY against {w.len === 1 ? "the same month" : w.len === 3 ? "the same quarter" : "the year"} a year earlier. Click a cell for its series.
      </p>
      {shifted && (
        <p className="-mt-1 mb-2 max-w-[120ch] text-label text-caution">
          Calendar-shifted — every YoY below: {shifted.shift.note}
          {shifted.pair &&
            (shifted.pair.pct != null ? (
              <>
                {" "}
                World {shortMonth(shifted.shift.pair[0])}–{shortMonth(shifted.shift.pair[1])} combined: <DeltaText d={shifted.pair} />.
              </>
            ) : (
              ` World ${shortMonth(shifted.shift.pair[0])}–${shortMonth(shifted.shift.pair[1])} combined YoY once both months are out.`
            ))}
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
                    return (
                      <td key={c.key} className={`p-0 align-middle ${cell?.movement ? MOVEMENT_TONE[cell.movement].tint : ""} ${c.key === "total" ? "border-l border-border-strong" : ""}`}>
                        {cell ? (
                          <button
                            type="button"
                            onClick={() => onPick(sel ? null : { dest: d.key, bucket: c.key })}
                            aria-pressed={sel}
                            title={cellTitle(cell, d.label, c.label, windowLabel, cube, periods, w, measure)}
                            className={`block w-full px-2 py-1 text-right ${sel ? "outline outline-2 -outline-offset-2 outline-accent-2" : "hover:bg-panel-2/70"}`}
                          >
                            <CellBody cell={cell} measure={measure} mix={c.mix} />
                          </button>
                        ) : (
                          <span className="block px-2 py-1 text-right text-text-faint">—</span>
                        )}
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
        <span>small base = prior period under $1mn a month: value shown, no %</span>
        <span>
          <span className="text-caution">n of m read</span> = a member was not read; the total is withheld, not partial
          {" · "}
          <span className="text-caution">prior unread</span> = the same for the year-earlier period, so no %
        </span>
        <span>Hong Kong is largely re-export; hubs (NL, PL, UAE, SG) misattribute demand — read the blocs.</span>
        {anyMix && <span title={MIX_TITLE}>mix = $ per kg of a bucket of more than {MAX_UNIT_VALUE_LINES} customs lines: mostly product mix, not price</span>}
      </p>
    </>
  );
}

/** "mix": in $ per kg, a bucket of more than MAX_UNIT_VALUE_LINES customs lines moves mostly with what is in it. Neutral — a standing fact, not a caution. */
const MIX_TITLE = `More than ${MAX_UNIT_VALUE_LINES} customs lines in this bucket: its $ per kg moves mostly with the product mix inside it, not with price. Volume and unit value reads the single- and two-line buckets.`;

function CellBody({ cell, measure, mix = false }: { cell: GridViewCell; measure: Measure; mix?: boolean }) {
  if (cell.notDefined) {
    return (
      <>
        <span className="num block text-text-faint">—</span>
        <span className="block text-micro text-text-faint">line not yet defined</span>
      </>
    );
  }
  if (cell.value == null) {
    if (cell.missing) {
      return (
        <>
          <span className="num block text-caution">{coverageText(cell.missing)}</span>
          <span className="block text-micro text-caution">withheld</span>
        </>
      );
    }
    return (
      <>
        <span className="num block text-text-faint">—</span>
        {cell.note && <span className="block text-micro text-caution">not shown</span>}
      </>
    );
  }
  const d = cell.delta;
  return (
    <>
      <span className="num block text-text">
        {mix && (
          <span className="mr-1 align-[1px] text-micro font-normal text-text-faint" title={MIX_TITLE}>
            mix
          </span>
        )}
        {formatMeasure(cell.value, measure)}
      </span>
      {d.pct != null ? (
        <span className={`num block text-micro ${cell.bold ? "font-bold text-text" : "text-text-dim"}`}>{formatPct(d.pct)}</span>
      ) : d.why === "break" ? (
        <span className="block text-micro text-caution">not comparable</span>
      ) : d.why === "small_base" ? (
        <span className="block text-micro text-text-faint">small base</span>
      ) : d.why === "unread" ? (
        // The value is shown, so it is the year-earlier window that had an
        // unread member — a read gap, amber like every other, not a faint dash.
        <span className="block text-micro text-caution">prior unread</span>
      ) : (
        <span className="block text-micro text-text-faint">—</span>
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
): string {
  const head = `${dest} · ${bucket} · ${windowLabel}`;
  if (cell.notDefined) return `${head}\nThe customs line did not exist yet for this period.`;
  if (cell.value == null) {
    if (cell.missing) return `${head}\n${coverageText(cell.missing)} — the total is withheld rather than shown partial.`;
    return `${head}\n${cell.note ?? "Not shown."}`;
  }
  const s = cube.series[cell.destination][cell.bucket]!;
  const prior = measureOfWindow(s, w.end - 12, w.len, measure);
  const change = cell.delta.pct != null ? `YoY ${formatPct(cell.delta.pct)} against ${formatMeasure(prior, measure)}` : `No YoY: ${cell.delta.why ? WHY_TEXT[cell.delta.why] : "not available"}.`;
  return `${head}\n${formatMeasure(cell.value, measure)}\n${change}\nClick for the series.`;
}
