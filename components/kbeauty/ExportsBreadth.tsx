"use client";

import { Fragment, useMemo, useState } from "react";
import type { BasisCube, BucketOrTotal } from "@/lib/kbeauty/trade";
import { formatPp, formatUsd } from "@/lib/kbeauty/tradeFormat";
import { monthLabel, periodMonth, periodYear, shortMonth, type Period } from "@/lib/kbeauty/tradePeriods";
import type { SeriesKey } from "@/lib/kbeauty/tradeRegions";
import {
  BLOCK_SLOTS,
  BREADTH_WINDOW,
  RESIDUAL,
  breadthChartMonths,
  breadthSeries,
  contributionMarks,
  contributionTickLabel,
  contributionTicks,
  contributions,
  contributionsDrawn,
  hasBreadthReading,
  latestBreadth,
  type BreadthMonth,
  type ContributionMarks,
  type ContributionSlot,
  type Contributions,
} from "@/lib/kbeauty/tradeBreadth";
import { entriesOn, lettersBeyond, markText, windowLetters, type EntryMark } from "@/lib/kbeauty/tradeNotes";
import { breadthLimit, breadthText, contributionTone, contributionsFooter, slotTone, slotTooltip } from "@/lib/kbeauty/signalsText";
import { FLAT_PP } from "@/lib/kbeauty/tradeView";
import { MOVEMENT_TONE } from "@/lib/kbeauty/signal";
import { SHORT_DEST, SectionHeader, Swatch, Toggle, useWidth } from "./ExportsBits";
import { AboutLink } from "./ReferenceLinks";
import { TONE_FILL } from "./SignalBits";
import { Mark, Marked, plainMarks } from "./EntryMarks";

/**
 * Breadth and concentration (Release 2, R2.2) — is the export upswing broad,
 * and who added it? Three cards over the tab's own BasisCube, read through
 * lib/kbeauty/tradeBreadth.ts (pure, pinned by its tests); every sentence is
 * a template from lib/kbeauty/signalsText.ts.
 *
 *  A · COUNT from the first month with a reading: per month, how many
 *      destination blocs rose on the 3-month YoY (filled, text colour) out of
 *      those compared (faint column). A month without a complete reading
 *      (`hasBreadthReading`) is a plain gap.
 *  B · DIRECTION MATRIX: the twelve slots × the last 24 months (12 where the
 *      card is narrow): green up, red down, grey flat; any other cell blank.
 *  C · CONTRIBUTIONS: each bloc's change in pp of World's year-earlier window,
 *      plus Rest of world, so the bars add up to World's growth exactly. Fixed
 *      declared order, never sorted; a faint tick for the same months a year
 *      earlier. Drawn only when every bloc can be (`contributionsDrawn`);
 *      otherwise the card is left out.
 *
 * With no reading at all, the section is left out.
 *
 * Reads USD over 3-month windows (contributions over 3 or 12), so the tab's
 * View and Value toggles do not apply here; the Basis toggle does, and the
 * category chips are that basis's buckets. No map, no country heat, no score.
 *
 * A figure of the contributions that holds a lettered entry (`entries`,
 * contributionMarks: World's change, Rest of world's pp, the named
 * destination's) carries its letter in the sentence, the footer, on Rest of
 * world's bar and its table row; a matrix dot whose windows hold one, after
 * the destination's name in its readout and tooltip. Every bar is pp of
 * World's year-earlier window: when that window holds one (a year on), one
 * line under the bars says so, once, instead of a letter on every bar — the
 * sentence's named destination carries it. The ticks are the same reading a
 * year earlier: Rest of world's carries its own windows' letters in its table
 * cell and tooltip, and when World's window two years earlier holds one (two
 * years on), one line says so for every tick. A count of destinations is not
 * lettered.
 */

const MONO = "var(--font-mono), monospace";

export function ExportsBreadth({ cube, periods, entries }: { cube: BasisCube; periods: Period[]; entries: readonly EntryMark[] }) {
  const [picked, setPicked] = useState<BucketOrTotal>("total");
  const [pickedLen, setLen] = useState<3 | 12>(3);
  // Only the categories with a complete reading are offered; a pick survives a
  // basis change only if that basis offers it.
  const offered = useMemo(
    () => (["total", ...cube.buckets.map((b) => b.key)] as BucketOrTotal[]).filter((b) => latestBreadth(breadthSeries(cube, periods, b)) != null),
    [cube, periods],
  );
  const bucket: BucketOrTotal = offered.includes(picked) ? picked : (offered[0] ?? "total");
  const series = useMemo(() => breadthSeries(cube, periods, bucket), [cube, periods, bucket]);
  const shown = useMemo(() => latestBreadth(series), [series]);
  const months = useMemo(() => breadthChartMonths(series), [series]);
  const c3 = useMemo(() => (shown ? contributions(cube, periods, shown.index, 3, bucket) : null), [cube, periods, shown, bucket]);
  const c12 = useMemo(() => (shown ? contributions(cube, periods, shown.index, 12, bucket) : null), [cube, periods, shown, bucket]);
  const lens = ([3, 12] as const).filter((l) => contributionsDrawn(l === 3 ? c3 : c12));
  const len: 3 | 12 = lens.includes(pickedLen) ? pickedLen : (lens[0] ?? pickedLen);
  const c = len === 3 ? c3 : c12;
  const drawn = contributionsDrawn(c);
  // The count is the 3-month YoY; the contributor clause follows the toggle, like the bars.
  const marks = useMemo(() => (c && drawn ? contributionMarks(c, entries, cube.key, bucket) : null), [c, drawn, entries, cube.key, bucket]);
  const text = shown ? breadthText(shown, drawn ? c : null, marks) : null;
  const bucketName = bucket === "total" ? cube.label : (cube.buckets.find((b) => b.key === bucket)?.label ?? bucket);

  // No complete reading on this basis: the section is left out.
  if (!shown) return null;

  return (
    <section className="border-b border-border px-4 pb-4 pt-4">
      <SectionHeader title="Breadth and concentration">
        Destinations, USD, {BREADTH_WINDOW}-month windows against the same months a year earlier (contributions over 3 or 12) — so the View toggle above does not apply
        here. The Basis does.
      </SectionHeader>
      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2">
        <Toggle<BucketOrTotal>
          label="Category"
          value={bucket}
          onChange={setPicked}
          options={[{ key: "total" as BucketOrTotal, label: "Total", title: `Every line in ${cube.label}` }, ...cube.buckets.map((b) => ({ key: b.key as BucketOrTotal, label: b.label, title: b.tooltip }))].filter((o) =>
            offered.includes(o.key),
          )}
        />
        {lens.length > 0 && (
          <Toggle<"3" | "12">
            label="Contributions over"
            value={String(len) as "3" | "12"}
            onChange={(v) => setLen(v === "3" ? 3 : 12)}
            options={lens.map((l) => (l === 3 ? { key: "3" as const, label: "3 months", title: "The Overview's window" } : { key: "12" as const, label: "12 months" }))}
          />
        )}
      </div>

      <>
          {text && (
            <p className="max-w-[120ch] text-data leading-snug text-text">
              <Marked text={text.text} entries={entries} />
            </p>
          )}
          <div className={`mt-3 grid gap-3 md:grid-cols-2 ${drawn ? "xl:grid-cols-3" : ""}`}>
            <Card title="How many destinations rose" sub={`3-month YoY · ${bucketName} · since ${monthLabel(months[0].period)}`}>
              <CountChart series={months} />
            </Card>
            <Card title="Which ones" sub="3-month YoY by destination, latest months">
              <Matrix series={months} lettersOf={(key, period) => windowLetters(entriesOn(entries, cube.key, bucket, key), period, BREADTH_WINDOW, 12)} entries={entries} />
            </Card>
            {drawn && (
              <Card title="Who added it" sub={`pp of World's year-earlier window · ${len} months to ${monthLabel(shown.period)}`} className="md:col-span-2 xl:col-span-1">
                <ContributionBars c={c} marks={marks} entries={entries} />
              </Card>
            )}
          </div>
          <p className="mt-3 max-w-[120ch] text-label leading-snug text-text-faint">
            <span className="font-semibold text-text-dim">Limit.</span> {breadthLimit()} <AboutLink entry="signals" />
          </p>
      </>
    </section>
  );
}

function Card({ title, sub, className = "", children }: { title: string; sub: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={`min-w-0 rounded-lg border border-border bg-panel p-3 ${className}`}>
      <h4 className="text-data font-semibold text-text">{title}</h4>
      <p className="mb-2 text-micro text-text-faint">{sub}</p>
      {children}
    </div>
  );
}

/* ── A · the count ─────────────────────────────────────────────────── */

const SLOTS = BLOCK_SLOTS.length;

/** The count chart's readout: a month with a reading, in the text colour; a gap month, its name only. */
function monthReadout(m: BreadthMonth): string {
  const head = monthLabel(m.period);
  if (!hasBreadthReading(m)) return head;
  const parts = [`${head}: rose in ${m.up} of ${m.of} compared`];
  if (m.down) parts.push(`fell in ${m.down}`);
  if (m.flat) parts.push(`flat in ${m.flat}`);
  return parts.join(" · ");
}

function CountChart({ series }: { series: BreadthMonth[] }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const latestIdx = useMemo(() => {
    for (let k = series.length - 1; k >= 0; k--) if (hasBreadthReading(series[k])) return k;
    return series.length - 1;
  }, [series]);
  const focus = hover ?? latestIdx;
  const r = series[focus] ? monthReadout(series[focus]) : null;
  const H = 168;
  const AX = 16;
  const latest = series[latestIdx];
  return (
    <div className="min-w-0">
      <p className="num min-h-[2.8em] text-micro leading-snug text-text-dim" aria-live="polite">
        {r}
        {hover == null && <span className="text-text-faint"> · newest</span>}
      </p>
      <div ref={ref} className="mt-1 w-full" style={{ height: H + AX }}>
        {w != null && w > 0 && series.length > 0 && <CountPlot series={series} w={w} H={H} AX={AX} focus={focus} hover={hover} setHover={setHover} latestIdx={latestIdx} />}
      </div>
      <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-micro text-text-faint">
        <span>
          <Swatch kind="box" className="border-0 bg-text-dim" />
          rose
        </span>
        <span>
          <Swatch kind="box" className="border-0 bg-text/[0.14]" />
          compared, did not rise
        </span>
      </p>
      {latest && hasBreadthReading(latest) && <p className="sr-only">{`${monthLabel(latest.period)}: ${latest.up} of ${latest.of} destinations compared rose.`}</p>}
    </div>
  );
}

function CountPlot({
  series,
  w,
  H,
  AX,
  focus,
  hover,
  setHover,
  latestIdx,
}: {
  series: BreadthMonth[];
  w: number;
  H: number;
  AX: number;
  focus: number;
  hover: number | null;
  setHover: (k: number | null) => void;
  latestIdx: number;
}) {
  const PADL = 18;
  // Room for the latest count beside its bar: "10/12" at 10px mono is about 33px with its 3px gap.
  const PADR = 38;
  const PADT = 10;
  const n = series.length;
  const plotW = Math.max(40, w - PADL - PADR);
  const band = plotW / n;
  const barW = Math.max(1, band >= 3 ? band - 1 : band * 0.7);
  const y = (v: number) => PADT + (H - PADT) * (1 - v / SLOTS);
  const x = (k: number) => PADL + k * band + (band - barW) / 2;
  const base = y(0);

  const xLabels: { k: number; text: string }[] = [];
  let lastX = -Infinity;
  // Years at each January; the first month is named in the card's subtitle.
  series.forEach((m, k) => {
    if (periodMonth(m.period) !== 1) return;
    const px = PADL + k * band;
    if (px - lastX < 30) return;
    xLabels.push({ k, text: String(periodYear(m.period)) });
    lastX = px;
  });

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    setHover(Math.min(n - 1, Math.max(0, focus + (e.key === "ArrowLeft" ? -1 : 1))));
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const k = Math.floor((e.clientX - box.left - PADL) / band);
    setHover(k >= 0 && k < n ? k : null);
  };
  const latest = series[latestIdx];
  const first = series[0];
  return (
    <svg
      width={w}
      height={H + AX}
      className="block overflow-visible outline-none focus-visible:ring-1 focus-visible:ring-accent-2/60"
      role="img"
      aria-label={`Destinations whose 3-month YoY rose, each month from ${monthLabel(first.period)} to ${monthLabel(series[n - 1].period)}${latest && hasBreadthReading(latest) ? `; ${latest.up} of ${latest.of} compared in ${monthLabel(latest.period)}` : ""}. Use the arrow keys to read each month.`}
      tabIndex={0}
      onKeyDown={onKey}
      onPointerMove={onMove}
      onPointerLeave={() => setHover(null)}
      onBlur={() => setHover(null)}
    >
      {[0, 5, 10].map((t) => (
        <g key={t}>
          <line x1={PADL} x2={w - PADR} y1={y(t)} y2={y(t)} stroke="var(--chart-grid)" strokeWidth={1} />
          <text x={PADL - 4} y={y(t) + 3.5} fontSize={9} textAnchor="end" className="fill-text-faint" fontFamily={MONO}>
            {t}
          </text>
        </g>
      ))}
      <rect x={PADL + focus * band} y={PADT - 4} width={band} height={base - PADT + 4} className="fill-text/[0.06]" />
      {series.map((m, k) => {
        // A month without a complete reading is a plain gap.
        if (!hasBreadthReading(m)) return null;
        return (
          <g key={m.period}>
            <rect x={x(k)} y={y(m.of)} width={barW} height={base - y(m.of)} className="fill-text/[0.14]" />
            <rect x={x(k)} y={y(m.up)} width={barW} height={base - y(m.up)} className="fill-text-dim" fillOpacity={k === focus ? 1 : 0.85} />
          </g>
        );
      })}
      <line x1={PADL} x2={w - PADR} y1={base} y2={base} className="stroke-border-strong" strokeWidth={1} />
      {latest && hasBreadthReading(latest) && (
        <text x={x(latestIdx) + barW + 3} y={y(latest.up) + 3.5} fontSize={10} className="fill-text" fontFamily={MONO}>
          {latest.up}/{latest.of}
        </text>
      )}
      {xLabels.map((l) => (
        <text key={l.k} x={PADL + l.k * band} y={H + AX - 3} fontSize={9} className="fill-text-faint" fontFamily={MONO}>
          {l.text}
        </text>
      ))}
      {hover != null && hover !== latestIdx && series[hover] && hasBreadthReading(series[hover]) && (
        <text x={Math.min(x(hover) + barW / 2, w - PADR)} y={PADT - 1} fontSize={9} textAnchor="middle" className="fill-text-dim" fontFamily={MONO}>
          {series[hover].up}/{series[hover].of}
        </text>
      )}
    </svg>
  );
}

/* ── B · the matrix ────────────────────────────────────────────────── */

/** `lettersOf`: the entries a destination's 3-month YoY in a month holds — either window. */
function Matrix({ series, lettersOf, entries }: { series: BreadthMonth[]; lettersOf: (key: SeriesKey, period: Period) => string[]; entries: readonly EntryMark[] }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [cursor, setCursor] = useState<{ r: number; c: number } | null>(null);
  const labelW = w != null && w < 400 ? 72 : 96;
  const cols = w != null && (w - labelW) / 24 >= 12 ? 24 : 12;
  const months = series.slice(-cols);
  const cell = w != null ? Math.min(22, Math.max(14, (w - labelW) / Math.max(1, months.length))) : 18;
  const ROW = 18;
  const AX = 16;
  const H = BLOCK_SLOTS.length * ROW + AX;
  const at = cursor && months[cursor.c] ? months[cursor.c] : null;
  const readout = at && cursor ? slotTooltip(at.slots[cursor.r], at.period, lettersOf(at.slots[cursor.r].key, at.period)) : null;

  const onKey = (e: React.KeyboardEvent) => {
    const moves: Record<string, [number, number]> = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
    const m = moves[e.key];
    if (!m) return;
    e.preventDefault();
    // The first key press reads the first destination's newest month; later ones move from there.
    if (!cursor) return setCursor({ r: 0, c: months.length - 1 });
    setCursor({ r: Math.min(BLOCK_SLOTS.length - 1, Math.max(0, cursor.r + m[0])), c: Math.min(months.length - 1, Math.max(0, cursor.c + m[1])) });
  };

  return (
    <div className="min-w-0">
      <p className={`num min-h-[2.8em] text-micro leading-snug ${readout ? "text-text-dim" : "text-text-faint"}`} aria-live="polite">
        {readout ? <Marked text={readout} entries={entries} /> : "Each dot is one destination’s 3-month YoY in one month. Hover, tap or use the arrow keys to read it."}
      </p>
      <div ref={ref} className="mt-1 w-full" style={{ height: H }}>
        {w != null && w > 0 && months.length > 0 && (
          <svg
            width={w}
            height={H}
            className="block overflow-visible outline-none focus-visible:ring-1 focus-visible:ring-accent-2/60"
            role="img"
            aria-label={`Direction of each destination's 3-month YoY, ${monthLabel(months[0].period)} to ${monthLabel(months[months.length - 1].period)}. Use the arrow keys to read each dot.`}
            tabIndex={0}
            onKeyDown={onKey}
            onPointerLeave={() => setCursor(null)}
            onBlur={() => setCursor(null)}
          >
            {BLOCK_SLOTS.map((key, r) => (
              <text key={key} x={0} y={r * ROW + ROW / 2 + 3.5} fontSize={10} className="fill-text-dim">
                <title>{months[0].slots[r].label}</title>
                {SHORT_DEST[key]}
              </text>
            ))}
            {cursor && <rect x={labelW + cursor.c * cell} y={0} width={cell} height={BLOCK_SLOTS.length * ROW} className="fill-text/[0.05]" />}
            {months.map((m, c) => {
              const cx = labelW + c * cell + cell / 2;
              return (
                <g key={m.period}>
                  {m.slots.map((s, r) => {
                    const cy = r * ROW + ROW / 2;
                    const on = cursor?.r === r && cursor.c === c;
                    // Only a direction is drawn: a slot with no comparison is a blank cell.
                    const tip = slotTooltip(s, m.period, lettersOf(s.key, m.period));
                    return (
                      <g key={s.key} onPointerEnter={() => setCursor({ r, c })} onClick={() => setCursor({ r, c })}>
                        <rect x={cx - cell / 2} y={cy - ROW / 2} width={cell} height={ROW} fill="transparent" />
                        {tip && <circle cx={cx} cy={cy} r={on ? 5 : 4} className={TONE_FILL[slotTone(s.cls)]} />}
                        {tip && <title>{plainMarks(tip)}</title>}
                      </g>
                    );
                  })}
                  {(c === 0 || periodMonth(m.period) === 1 || c === months.length - 1) && (
                    <text
                      x={c === months.length - 1 ? cx + cell / 2 : labelW + c * cell}
                      y={H - 3}
                      fontSize={9}
                      textAnchor={c === months.length - 1 ? "end" : "start"}
                      className="fill-text-faint"
                      fontFamily={MONO}
                    >
                      {/* "Sep ’24", never "Sep 24", which reads as the board's day-month dates ("20 Sep"). */}
                      {c === months.length - 1 ? shortMonth(m.period) : periodMonth(m.period) === 1 ? String(periodYear(m.period)) : `${shortMonth(m.period)} ’${String(periodYear(m.period)).slice(2)}`}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        )}
      </div>
      <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-micro text-text-faint">
        <span>
          <i aria-hidden className={`mr-1 inline-block size-2 rounded-full align-middle ${MOVEMENT_TONE.up.swatch}`} />
          up · <i aria-hidden className={`mr-1 inline-block size-2 rounded-full align-middle ${MOVEMENT_TONE.down.swatch}`} />
          down · <i aria-hidden className={`mr-1 inline-block size-2 rounded-full align-middle ${MOVEMENT_TONE.flat.swatch}`} />
          {MOVEMENT_TONE.flat.label}
        </span>
      </p>
    </div>
  );
}

/* ── C · the contributions ─────────────────────────────────────────── */

const LABEL_PX = 46;

/**
 * A slot's letters, on its bar and its table row alike: Rest of world's, and
 * the named destination's (the one contributing most) from its own series — World's year-earlier window
 * (`base`), which every bar is pp of, is said once under the bars.
 */
function slotLetters(c: Contributions, marks: ContributionMarks | null, key: ContributionSlot["key"]): string[] | undefined {
  return key === RESIDUAL ? marks?.residual : key === c.largest?.key && marks ? lettersBeyond(marks.largest, marks.base) : undefined;
}

/**
 * A year-before tick's letters, in its table cell and its tooltip: Rest of
 * world's own windows a year earlier, beyond the letters its row already
 * carries. World's window two years earlier (`ghostBase`), which every tick
 * is pp of, is said once under the bars.
 */
function ghostLetters(marks: ContributionMarks | null, key: ContributionSlot["key"]): string[] | undefined {
  return key === RESIDUAL && marks ? lettersBeyond(marks.ghostResidual, marks.residual) : undefined;
}

function ContributionBars({ c, marks, entries }: { c: Contributions; marks: ContributionMarks | null; entries: readonly EntryMark[] }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [table, setTable] = useState(false);
  const vals = c.slots.flatMap((s) => [s.pp, c.ghost[s.key] ?? null]).filter((v): v is number => v != null && Number.isFinite(v));
  const lo = Math.min(0, ...vals);
  const hi = Math.max(0, ...vals);
  const tw = w ?? 0;
  const leftRes = lo < 0 ? LABEL_PX : 4;
  const rightRes = hi > 0 ? LABEL_PX : 4;
  const k = tw > 0 ? Math.max(0, tw - leftRes - rightRes) / Math.max(0.5, hi - lo) : 0;
  const x = (v: number) => leftRes + (v - lo) * k;
  // Spaced by each label's width in pixels, not by count: labels never touch, and 0 is never alone where a step fits.
  // On a 320px phone "0" can give way to the scale ("−5pp  +5pp"); every row still draws the zero rule.
  const ticks = contributionTicks(lo, hi, k);
  const footer = contributionsFooter(c, marks?.world);
  // The entries World's year-earlier window holds: every bar is pp of it; and its window two years earlier: every tick is.
  const inBase = entries.filter((e) => marks?.base.includes(e.letter));
  const inGhostBase = entries.filter((e) => marks?.ghostBase.includes(e.letter) && !marks.base.includes(e.letter));
  return (
    <div className="min-w-0">
      <div className="grid grid-cols-[minmax(0,6.5rem)_minmax(0,1fr)] gap-x-2 sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)]">
        <span />
        <div ref={ref} className="relative h-4">
          {tw > 0 &&
            ticks.map((t) => (
              <span key={t} className="num absolute top-0 -translate-x-1/2 whitespace-nowrap text-micro text-text-faint" style={{ left: x(t) }}>
                {contributionTickLabel(t)}
              </span>
            ))}
        </div>
        {c.slots.map((s) => (
          <Fragment key={s.key}>
            {/* One rule across both columns: the residual is a different kind of row, not a bloc. */}
            {s.key === RESIDUAL && <div aria-hidden className="col-span-2 mt-0.5 border-t border-border-strong" />}
            <BarRow s={s} ghost={c.ghost[s.key] ?? null} x={x} tw={tw} ticks={ticks} letters={slotLetters(c, marks, s.key)} ghostLetters={ghostLetters(marks, s.key)} entries={entries} />
          </Fragment>
        ))}
      </div>
      <p className="mt-1.5 text-micro text-text-faint">
        {footer && (
          <span className="num text-text-dim">
            <Marked text={footer} entries={entries} />
          </span>
        )}
        {footer && " · "}
        <i aria-hidden className="mx-0.5 inline-block h-2.5 w-0.5 bg-text-dim align-middle" /> the same months a year earlier ·{" "}
        <span className={MOVEMENT_TONE.up.text}>green</span> / <span className={MOVEMENT_TONE.down.text}>red</span> added or took away, grey within ±{FLAT_PP}pp
      </p>
      {inBase.map((e) => (
        <p key={e.id} className="mt-1 text-micro text-text-faint">
          Every bar here is pp of a World year-earlier window that holds <b className="font-semibold text-text-dim">{e.letter}</b>, listed at the top of the tab.
        </p>
      ))}
      {inGhostBase.map((e) => (
        <p key={`${e.id}-ticks`} className="mt-1 text-micro text-text-faint">
          Every tick for the same months a year earlier is pp of a World window two years earlier that holds <b className="font-semibold text-text-dim">{e.letter}</b>, listed at the top of the tab.
        </p>
      ))}
      <button type="button" onClick={() => setTable((t) => !t)} aria-expanded={table} className="mt-1 rounded-sm text-micro text-text-faint underline decoration-dotted underline-offset-2 hover:text-text-dim">
        {table ? "Hide the table" : "Show as a table"}
      </button>
      {table && (
        <table className="mt-1 w-full border-collapse text-micro">
          <thead>
            <tr className="border-b border-border text-left text-text-faint">
              <th scope="col" className="py-0.5 pr-2 font-normal">Destination</th>
              <th scope="col" className="py-0.5 pr-2 text-right font-normal">pp</th>
              <th scope="col" className="py-0.5 pr-2 text-right font-normal">{c.len} months</th>
              <th scope="col" className="py-0.5 pr-2 text-right font-normal">a year earlier</th>
              <th scope="col" className="py-0.5 text-right font-normal">pp, year before</th>
            </tr>
          </thead>
          <tbody>
            {c.slots.map((s) => {
              return (
                <tr key={s.key} className="border-b border-border/50 align-top">
                  <th scope="row" className="py-0.5 pr-2 text-left font-normal text-text-dim">
                    {s.label}
                    <Mark letters={slotLetters(c, marks, s.key)} entries={entries} />
                  </th>
                  <td className="num py-0.5 pr-2 text-right text-text">{formatPp(s.pp, 2)}</td>
                  <td className="num py-0.5 pr-2 text-right text-text-dim">{formatUsd(s.value)}</td>
                  <td className="num py-0.5 pr-2 text-right text-text-dim">{formatUsd(s.prior)}</td>
                  <td className="num py-0.5 text-right text-text-faint">
                    {formatPp(c.ghost[s.key] ?? null, 2)}
                    {c.ghost[s.key] != null && <Mark letters={ghostLetters(marks, s.key)} entries={entries} />}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}

function BarRow({
  s,
  ghost,
  x,
  tw,
  ticks,
  letters,
  ghostLetters,
  entries,
}: {
  s: ContributionSlot;
  ghost: number | null;
  x: (v: number) => number;
  tw: number;
  ticks: number[];
  letters?: string[];
  ghostLetters?: string[];
  entries: readonly EntryMark[];
}) {
  const tone = contributionTone(s.movement);
  const H = 22;
  // Every slot is drawn: the card is shown only when every bloc can be (contributionsDrawn).
  if (s.pp == null) return null;
  const pp = s.pp;
  // Its letters read as words in a tooltip: "Rest of world (c): …".
  const title = `${s.label}${plainMarks(markText(letters))}: ${formatPp(pp, 2)} of World's year-earlier window (${formatUsd(s.value)} against ${formatUsd(s.prior)})${ghost != null ? `; the same months a year earlier ${formatPp(ghost, 2)}${plainMarks(markText(ghostLetters))}` : ""}`;
  return (
    <>
      <span title={title} className="min-w-0 py-1 text-micro leading-tight text-text-dim">
        {s.label}
        <Mark letters={letters} entries={entries} />
      </span>
      <div className="min-w-0" title={title}>
        {tw > 0 && (
            <svg width={tw} height={H} className="block overflow-visible" role="img" aria-label={title}>
              {ticks.map((t) => (t === 0 ? null : <line key={t} x1={x(t)} x2={x(t)} y1={0} y2={H} stroke="var(--chart-grid)" strokeWidth={1} />))}
              <line x1={x(0)} x2={x(0)} y1={0} y2={H} className="stroke-text-faint" strokeWidth={1} />
              <Bar from={x(0)} to={x(pp)} y={H / 2 - 5} h={10} cls={TONE_FILL[tone]} />
              {ghost != null && <line x1={x(ghost)} x2={x(ghost)} y1={H / 2 - 7} y2={H / 2 + 7} className="stroke-text-dim" strokeWidth={1.5} />}
              <text
                x={pp >= 0 ? Math.max(x(pp), ghost != null && ghost > pp ? x(ghost) : 0) + 4 : Math.min(x(pp), ghost != null && ghost < pp ? x(ghost) : Infinity) - 4}
                y={H / 2 + 3.5}
                fontSize={10}
                textAnchor={pp >= 0 ? "start" : "end"}
                className="fill-text"
                fontFamily={MONO}
              >
                {formatPp(pp)}
              </text>
            </svg>
          )}
      </div>
    </>
  );
}

/** A horizontal bar from the zero line, its far end rounded 2px, square at the baseline. */
function Bar({ from, to, y, h, cls }: { from: number; to: number; y: number; h: number; cls: string }) {
  const len = Math.abs(to - from);
  if (len < 0.5) return <rect x={from - 0.5} y={y} width={1} height={h} className={cls} />;
  const r = Math.min(2, len / 2);
  const d =
    to >= from
      ? `M${from},${y}H${to - r}Q${to},${y} ${to},${y + r}V${y + h - r}Q${to},${y + h} ${to - r},${y + h}H${from}Z`
      : `M${from},${y}H${to + r}Q${to},${y} ${to},${y + r}V${y + h - r}Q${to},${y + h} ${to + r},${y + h}H${from}Z`;
  return <path d={d} className={cls} />;
}
