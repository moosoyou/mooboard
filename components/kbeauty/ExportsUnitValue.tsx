"use client";

import { useMemo, useState } from "react";
import type { BasisCube } from "@/lib/kbeauty/trade";
import { formatPct, formatPerKg, formatTonnes } from "@/lib/kbeauty/tradeFormat";
import { monthLabel, type Period } from "@/lib/kbeauty/tradePeriods";
import { lastIndex } from "@/lib/kbeauty/tradeView";
import { UNIT_AXIS, UNIT_VALUE_BUCKETS, unitAxisLabels, unitAxisX, unitValueSplit, type UnitValueBucket, type UnitValueRow } from "@/lib/kbeauty/tradeBreadth";
import { UNIT_VALUE_LEGEND, UNIT_VALUE_LIMIT, unitIdentityText, unitTone, unitValueText } from "@/lib/kbeauty/signalsText";
import { SHORT_DEST, SectionHeader, Toggle, useWidth } from "./ExportsBits";
import { AboutLink } from "./ReferenceLinks";
import { TONE_TEXT } from "./SignalBits";
import { Mark, Marked, plainMarks } from "./EntryMarks";
import { entriesOn, windowLetters, type EntryMark } from "@/lib/kbeauty/tradeNotes";
import type { SeriesKey } from "@/lib/kbeauty/tradeRegions";

/**
 * Volume and unit value (Release 2, R2.4) — inside one category, is a bloc's
 * change in value more kilograms or more dollars per kilogram? The split is
 * exact, (1 + value) = (1 + kilograms) × (1 + $/kg), and is the only
 * decomposition made (lib/kbeauty/tradeBreadth.ts, pinned by its tests).
 *
 * Only in the three buckets of one or two customs lines (Skincare,
 * Functional & sun care, Sheet masks) and only on the All cosmetics basis:
 * anywhere else $/kg moves mostly with the product mix, and the section is
 * left out (the Reference says why, per basis).
 *
 * THE CHART. One % axis with a zero line, clipped to −60%…+150% (an arrow at
 * the edge carries the number). Hollow ○ = kilograms YoY, filled ● = dollars
 * per kilogram YoY, both in the text colour — two series, not directions. The
 * value change sits at the right in the movement colours (grey within ±1%),
 * the $/kg level faint beneath it. A destination with no split is left out —
 * the row's only job is the split — and so is the section when World has none.
 *
 * A row whose two windows hold a lettered entry (`entries`: World and Rest of
 * world, in the bucket holding its line) carries the letter after its name,
 * and World's sentence after "World {bucket}" — every figure in either is
 * that series'.
 */

const { lo: LO, hi: HI, ticks: TICKS } = UNIT_AXIS;
const ROW_H = 32;
const MONO = "var(--font-mono), monospace";

/** Hong Kong is a re-export hub: its kilograms and $/kg describe goods passing through. */
const FOOTNOTED = new Set(["HK"]);

export function ExportsUnitValue({ cube, periods, entries }: { cube: BasisCube; periods: Period[]; entries: readonly EntryMark[] }) {
  const [pickedBucket, setBucket] = useState<UnitValueBucket>("skincare");
  const [pickedLen, setLen] = useState<3 | 12>(12);
  const [table, setTable] = useState(false);
  const end = lastIndex(cube.series.WORLD.total?.value ?? []);
  // Only the categories and windows where World has a split are offered, so a
  // toggle never lands on a section with nothing to draw.
  const offered = useMemo(() => {
    const ok = (b: UnitValueBucket, l: 3 | 12) => {
      if (end < 0) return false;
      const w = unitValueSplit(cube, periods, end, l, b);
      return w.state === "ok" && w.rows[0]?.k != null && w.rows[0]?.p != null;
    };
    return UNIT_VALUE_BUCKETS.flatMap((b) => ([12, 3] as const).filter((l) => ok(b, l)).map((l) => ({ b, l })));
  }, [cube, periods, end]);
  const has = (b: UnitValueBucket, l: 3 | 12) => offered.some((o) => o.b === b && o.l === l);
  const bucket: UnitValueBucket = offered.some((o) => o.b === pickedBucket) ? pickedBucket : (offered[0]?.b ?? pickedBucket);
  const len: 3 | 12 = has(bucket, pickedLen) ? pickedLen : (offered.find((o) => o.b === bucket)?.l ?? pickedLen);
  const u = useMemo(() => (end >= 0 ? unitValueSplit(cube, periods, end, len, bucket) : null), [cube, periods, end, len, bucket]);
  const labelOf = (b: string) => cube.buckets.find((x) => x.key === b)?.label ?? b;
  // A row's letters: the entries in its window or the year-earlier one, on its own series.
  const lettersOf = (key: SeriesKey) => (u ? windowLetters(entriesOn(entries, cube.key, bucket, key), u.period, len, 12) : []);
  const text = u ? unitValueText(u, labelOf(bucket), lettersOf("WORLD")) : null;
  const rows = u ? u.rows.filter((r) => r.k != null && r.p != null) : [];

  // Another basis, or World with no split: nothing complete to draw.
  if (!u || u.state !== "ok" || u.rows[0]?.k == null || u.rows[0]?.p == null) return null;

  return (
    <section className="border-b border-border px-4 pb-4 pt-4">
      <SectionHeader title="Volume and unit value">
        Value YoY split exactly into kilograms and dollars per kilogram, inside one category of one or two customs lines; All cosmetics basis, USD.
      </SectionHeader>
        <>
          <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2">
            <Toggle<UnitValueBucket>
              label="Category"
              value={bucket}
              onChange={setBucket}
              options={UNIT_VALUE_BUCKETS.filter((b) => offered.some((o) => o.b === b)).map((b) => ({ key: b, label: labelOf(b), title: cube.buckets.find((x) => x.key === b)?.tooltip }))}
            />
            <Toggle<"12" | "3">
              label="Window"
              value={String(len) as "12" | "3"}
              onChange={(v) => setLen(v === "3" ? 3 : 12)}
              options={(
                [
                  { key: "12", label: "12 months" },
                  { key: "3", label: "3 months" },
                ] as const
              ).filter((o) => has(bucket, o.key === "3" ? 3 : 12))}
            />
          </div>
          {text && (
            <p className="max-w-[120ch] text-data leading-snug text-text">
              <Marked text={text.text} entries={entries} />
            </p>
          )}
          <div className="mt-3 max-w-[900px] rounded-lg border border-border bg-panel p-3">
            <p className="mb-1 text-micro text-text-faint">
              {labelOf(bucket)} · {len} months to {monthLabel(u.period)} against a year earlier · {UNIT_VALUE_LEGEND}
            </p>
            <DotPlot rows={rows} lettersOf={lettersOf} entries={entries} />
            <p className="mt-1.5 text-micro text-text-faint">
              † Hong Kong is largely a re-export hub: its kilograms and dollars per kilogram describe goods passing through, not Hong Kong demand. Faint beneath each value: dollars per
              kilogram over the window. Where the two changes meet, the ring is drawn around the dot.
            </p>
            <button type="button" onClick={() => setTable((t) => !t)} aria-expanded={table} className="mt-1 rounded-sm text-micro text-text-faint underline decoration-dotted underline-offset-2 hover:text-text-dim">
              {table ? "Hide the table" : "Show as a table"}
            </button>
            {table && <UnitTable rows={rows} lettersOf={lettersOf} entries={entries} />}
          </div>
          <p className="mt-3 max-w-[120ch] text-label leading-snug text-text-faint">
            <span className="font-semibold text-text-dim">Limit.</span> {UNIT_VALUE_LIMIT} <AboutLink entry="signals" />
          </p>
        </>
    </section>
  );
}

const ANCHOR_CLASS = { start: "", middle: "-translate-x-1/2", end: "-translate-x-full" } as const;

function DotPlot({ rows, lettersOf, entries }: { rows: UnitValueRow[]; lettersOf: (key: SeriesKey) => string[]; entries: readonly EntryMark[] }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const pw = w ?? 0;
  const x = (v: number) => unitAxisX(v, pw);
  return (
    <div className="grid grid-cols-[5rem_minmax(0,1fr)_3.5rem] items-center gap-x-2 sm:grid-cols-[8.5rem_minmax(0,1fr)_5.5rem]">
      <span />
      <div ref={ref} className="relative h-4">
        {/* Every tick has a gridline; the labels are the set that fits at their own widths (unitAxisLabels), so none
            touch — at 320px (a ~100px plot) that is "0" and "+100%". */}
        {pw > 0 &&
          unitAxisLabels(pw).map((l) => (
            <span key={l.t} className={`num absolute top-0 whitespace-nowrap text-micro text-text-faint ${ANCHOR_CLASS[l.anchor]}`} style={{ left: l.at }}>
              {l.text}
            </span>
          ))}
      </div>
      <span className="text-right text-micro text-text-faint">Value</span>
      {rows.map((r, i) => (
        <Row key={r.key} r={r} first={i === 0} x={x} pw={pw} letters={lettersOf(r.key)} entries={entries} />
      ))}
    </div>
  );
}

function Row({
  r,
  first,
  x,
  pw,
  letters,
  entries,
}: {
  r: UnitValueRow;
  first: boolean;
  x: (v: number) => number;
  pw: number;
  letters: string[];
  entries: readonly EntryMark[];
}) {
  const tone = unitTone(r);
  // Its letters read as words in a tooltip: "Rest of world (c): …".
  const title = plainMarks(unitIdentityText(r, letters));
  const border = first ? "border-b border-border-strong" : "";
  return (
    <>
      <span title={title} className={`flex h-full min-w-0 items-center text-label leading-tight ${first ? "font-semibold text-text" : "text-text-dim"} ${border}`}>
        {/* One inline run, so the letter sits as a superscript inside the flex cell. */}
        <span>
          <span className="sm:hidden">{SHORT_DEST[r.key]}</span>
          <span className="hidden sm:inline">{r.label}</span>
          {FOOTNOTED.has(r.key) && <span className="text-text-faint">†</span>}
          <Mark letters={letters} entries={entries} />
        </span>
      </span>
      <div className={`min-w-0 ${border}`} title={title}>
        {pw > 0 && r.k != null && r.p != null && (
            <svg width={pw} height={ROW_H} className="block" role="img" aria-label={title}>
              {TICKS.map((t) => (t === 0 ? null : <line key={t} x1={x(t)} x2={x(t)} y1={0} y2={ROW_H} stroke="var(--chart-grid)" strokeWidth={1} />))}
              <line x1={x(0)} x2={x(0)} y1={0} y2={ROW_H} className="stroke-text-faint" strokeWidth={1} />
              {/* The ring first, the dot on top with its surface ring. Where the two meet (live: China
                  Skincare, kilograms and $/kg both −14%) the ring widens around the dot, so neither hides
                  the other. */}
              <Dot v={r.k} x={x} pw={pw} filled={false} around={meets(r.k, r.p, x)} />
              <Dot v={r.p} x={x} pw={pw} filled />
            </svg>
          )}
      </div>
      <span className={`flex h-full flex-col justify-center text-right leading-tight ${border}`} title={title}>
        <span className={`num block text-label ${TONE_TEXT[tone.value]}`}>{r.v != null ? formatPct(r.v) : ""}</span>
        {r.perKg.cur != null && <span className="num block text-micro text-text-faint">{formatPerKg(r.perKg.cur)}</span>}
      </span>
    </>
  );
}

/** Ring radius around a dot it meets: clears the dot (4.5) and its 2px surface ring. */
const AROUND_R = 7.5;

/** Both markers on the plot (neither clipped) and closer than a marker's width: the ring is drawn around the dot. */
function meets(k: number, p: number, x: (v: number) => number): boolean {
  const on = (v: number) => v >= LO && v <= HI;
  return on(k) && on(p) && Math.abs(x(k) - x(p)) < 8;
}

/**
 * One marker: filled ● for $/kg (with a 2px surface ring, so it stays legible
 * where it meets the other), hollow ○ for kilograms — wider, around the dot,
 * where the two meet. Past the clip, an arrow at the edge and the number
 * beside it.
 */
function Dot({ v, x, pw, filled, around = false }: { v: number; x: (v: number) => number; pw: number; filled: boolean; around?: boolean }) {
  const cy = ROW_H / 2;
  const clipped = v < LO ? "lo" : v > HI ? "hi" : null;
  if (clipped) {
    const ex = clipped === "hi" ? pw - 2 : 2;
    const dir = clipped === "hi" ? 1 : -1;
    const tip = `M${ex},${cy}L${ex - dir * 6},${cy - 4.5}L${ex - dir * 6},${cy + 4.5}Z`;
    return (
      <g>
        <path d={tip} className={filled ? "fill-text" : "fill-none stroke-text"} strokeWidth={filled ? 0 : 1.25} />
        <text x={ex - dir * 9} y={filled ? cy - 3 : cy + 9} fontSize={9} textAnchor={clipped === "hi" ? "end" : "start"} className="fill-text-dim" fontFamily={MONO}>
          {filled ? "● " : "○ "}
          {formatPct(v, 0)}
        </text>
      </g>
    );
  }
  return filled ? (
    <circle cx={x(v)} cy={cy} r={4.5} className="fill-text stroke-panel" strokeWidth={2} />
  ) : (
    <circle cx={x(v)} cy={cy} r={around ? AROUND_R : 4} className="fill-none stroke-text" strokeWidth={1.5} />
  );
}

function UnitTable({ rows, lettersOf, entries }: { rows: UnitValueRow[]; lettersOf: (key: SeriesKey) => string[]; entries: readonly EntryMark[] }) {
  return (
    <div className="mt-1 overflow-x-auto">
      <table className="w-full min-w-[520px] border-collapse text-micro">
        <thead>
          <tr className="border-b border-border text-left text-text-faint">
            <th scope="col" className="py-0.5 pr-2 font-normal">Destination</th>
            <th scope="col" className="py-0.5 pr-2 text-right font-normal">Value YoY</th>
            <th scope="col" className="py-0.5 pr-2 text-right font-normal">Kilograms YoY</th>
            <th scope="col" className="py-0.5 pr-2 text-right font-normal">$/kg YoY</th>
            <th scope="col" className="py-0.5 pr-2 text-right font-normal">$/kg</th>
            <th scope="col" className="py-0.5 text-right font-normal">Weight</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-b border-border/50">
              <th scope="row" className="py-0.5 pr-2 text-left font-normal text-text-dim">
                {r.label}
                <Mark letters={lettersOf(r.key)} entries={entries} />
              </th>
              <td className={`num py-0.5 pr-2 text-right ${TONE_TEXT[unitTone(r).value]}`}>{formatPct(r.v)}</td>
              <td className="num py-0.5 pr-2 text-right text-text">{formatPct(r.k)}</td>
              <td className="num py-0.5 pr-2 text-right text-text">{formatPct(r.p)}</td>
              <td className="num py-0.5 pr-2 text-right text-text-dim">{formatPerKg(r.perKg.cur)}</td>
              <td className="num py-0.5 text-right text-text-dim">{formatTonnes(r.kg.cur)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
