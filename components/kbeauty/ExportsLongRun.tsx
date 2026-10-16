"use client";

import { useMemo, useState } from "react";
import { EARLIEST_HELD_NOTE, EXPORT_GUARDRAILS, movementOf } from "@/lib/kbeauty/trade";
import { LONG_RUN_FROM, type BasisKey } from "@/lib/kbeauty/tradeCodes";
import { formatPct, formatUsd } from "@/lib/kbeauty/tradeFormat";
import {
  GROWTH_RULE,
  HISTORY_READ,
  HISTORY_READ_TEXT,
  axisYears,
  beforeStartText,
  cardShares,
  devicesView,
  growthTable,
  lastFlipYear,
  ledeEntries,
  ledeLines,
  longRunHeader,
  longRunLede,
  longRunNotes,
  longRunView,
  maskShareText,
  maskSplitText,
  mixEntriesLine,
  notesFor,
  omissions,
  shareMarks,
  smallBaseText,
  spanLabel,
  yearLetters,
  type CardShares,
  type GrowthRow,
  type LongRunBasis,
  type LongRunNote,
  type YearShare,
} from "@/lib/kbeauty/tradeLongRun";
import { monthLabel, periodYear, type Period } from "@/lib/kbeauty/tradePeriods";
import { largestText, recordsOf } from "@/lib/kbeauty/tradeRecords";
import type { SeriesKey } from "@/lib/kbeauty/tradeRegions";
import { niceTicks } from "@/lib/kbeauty/tradeView";
import { entriesOn, windowLetters, type EntryMark } from "@/lib/kbeauty/tradeNotes";
import { movementText } from "@/lib/kbeauty/signal";
import { TradeError } from "@/lib/kbeauty/useTrade";
import { useTradeHistory, type LongRunPayload } from "@/lib/kbeauty/useTradeHistory";
import { SHORT_DEST, SectionHeader, Swatch, Toggle, useWidth } from "./ExportsBits";
import { ExportsSeriesChart } from "./ExportsSeriesChart";
import { SHARE_LINES_H, ShareLines } from "./ShareLines";
import { EntryList, Mark, Marked } from "./EntryMarks";

/**
 * Exports · the long run ("Since {year}") — Korean cosmetics exports from
 * Korea Customs in complete calendar years, folded by
 * /api/kbeauty/trade-history and read here through lib/kbeauty/tradeLongRun.ts.
 * Its own request, made only when this view is opened.
 *
 * FACT ONLY. One unbroken run of complete years, from the year every basis
 * holds it (longRunView) — the year the switch and the header name, never the
 * declared LONG_RUN_FROM. The year in progress appears once, in the lede,
 * against the same months a year earlier. A year, a share or a period that
 * cannot be computed on one settled definition is not drawn — no hatch, no
 * amber, no label, no tooltip giving a reason — and the Method lists every
 * such gap once, in words. One axis per chart, no hue but movement
 * (green/red, grey inside ±1%): the shares are told apart by weight and
 * labelled at their ends. No blue (nothing here is a ticker), no amber (the
 * World chart's R is dropped — chartFlags says why — and C never arises on a
 * calendar year), no eras: a period is a calendar span, never a cause.
 *
 * ONE FILTER, basis. Every block re-reads the same monthly series, so the
 * toggle never refetches.
 *
 * One clause reads months, not years: on All cosmetics, United States vs
 * China says which of the two has been the largest of the named destinations in
 * every 12-month total from which window to the newest (lib/kbeauty/
 * tradeRecords.ts, folded here from this view's own payload — the same fold
 * the record line's route runs). Whom it passed is left to the header when
 * it is the chart's other line.
 *
 * LETTERED ENTRIES. The China entries a and b (tradeNotes.TRADE_NOTES) and,
 * once its year is complete, an entry inside Rest of world (payload
 * `entries`, c; tradeLongRun.entryNotes) sit over their years in the World
 * chart and on the series holding their line — a category card, China's line,
 * Rest of world's card — on the next year's YoY in the readout, whose base
 * holds them, and on a growth cell or a latest-year value that holds their
 * year; each mix section and the growth table say once which years' shares
 * are of a World that holds one. Each is listed once, under World exports by
 * year. An entry in the year in progress — its months, or for its change the
 * same months a year earlier — is lettered in the lede, and listed under it
 * unless World exports by year already lists it.
 */

const SHOW_SETUP = process.env.NODE_ENV !== "production";

export function ExportsLongRun() {
  const q = useTradeHistory();
  const notProvisioned = q.isError && q.error instanceof TradeError && q.error.kind === "not_provisioned";
  return (
    <div className="relative h-full overflow-y-auto">
      {q.isPending ? (
        <p className="px-4 py-6 text-xs text-text-dim">Loading the export history…</p>
      ) : notProvisioned ? (
        <div className="px-4 py-6">
          <p className="text-sm font-semibold text-text">Trade store not provisioned</p>
          <p className="mt-1 max-w-[80ch] text-data text-text-dim">The export store is not set up yet — a configuration state, not an empty feed.</p>
          {SHOW_SETUP && <p className="mt-1 max-w-[80ch] text-label text-text-faint">{q.error.message}</p>}
        </div>
      ) : q.isError ? (
        <div className="px-4 py-6">
          <p className="text-sm font-semibold text-text">Couldn’t load the export history</p>
          <p className="mt-1 max-w-[80ch] text-data text-text-dim">A failed load, not an empty feed — nothing is shown because nothing could be read.</p>
          {SHOW_SETUP && <p className="mt-1 max-w-[80ch] text-label text-text-faint">{q.error.message}</p>}
        </div>
      ) : (
        <Board data={q.data} />
      )}
    </div>
  );
}

function Board({ data }: { data: LongRunPayload }) {
  const [basisKey, setBasisKey] = useState<BasisKey>("all");
  // Every block starts at the long run's first year — the first of the
  // unbroken run of complete years every basis holds, the year the switch
  // names: no run of empty years before it, and none of a bank's older years
  // across a gap that is still loading.
  const view = useMemo(() => longRunView(data, basisKey), [data, basisKey]);
  const lede = useMemo(() => (view ? longRunLede(view.basis, view.periods, data.destinations) : null), [view, data.destinations]);
  // a and b, and an entry inside Rest of world once its year is drawn.
  const notes = useMemo(() => (view ? longRunNotes(data, view.periods) : []), [view, data]);
  // "The United States has been the largest destination in every 12-month total from the one to Oct 2025
  // to the one to Aug 2026." — US or China only; "when it passed China" is the header's, on calendar years.
  const largest = useMemo(() => {
    const r = recordsOf(data);
    return r?.largest && (r.largest.key === "US" || r.largest.key === "CN") ? largestText(r.largest, r.end, ["US", "CN"]) : null;
  }, [data]);

  if (!view || !lede) {
    return (
      <div className="max-w-[90ch] px-4 py-6">
        {data.banner && <SampleBanner text={data.banner} />}
        <p className="text-sm font-semibold text-text">No complete year of exports is stored yet.</p>
        <p className="mt-2 text-data text-text-dim">
          This view shows Korean cosmetics exports from Korea Customs in complete calendar years, from {monthLabel(LONG_RUN_FROM)} at the earliest — World, the categories and
          the named destinations, growth by five-year period, and home beauty devices. Nothing is estimated or filled in.
        </p>
        {SHOW_SETUP && <p className="mt-2 text-label text-text-faint">{data.status.message}</p>}
      </div>
    );
  }

  const { basis, periods } = view;
  // The entries inside Rest of world on this basis' World total that the year in progress holds — its months, or for its
  // change the same months a year earlier: lettered after each figure in the lede, and listed under it.
  const ytd = lede.ytd;
  const inWorld = entriesOn(data.entries ?? [], basisKey, "total", "WORLD");
  const end = periods[periods.length - 1];
  const ytdMarks = ytd ? { value: windowLetters(inWorld, end, ytd.months), change: ytd.pct != null ? windowLetters(inWorld, end, ytd.months, 12) : [] } : {};
  const ytdEntries = inWorld.filter((e) => ytdMarks.value?.includes(e.letter) || ytdMarks.change?.includes(e.letter));
  // Listed under the lede only when World exports by year does not list it already.
  const ledeListed = ledeEntries(ytdEntries, notesFor(notes, basisKey, "total", "WORLD"));
  return (
    <>
      {data.banner && <SampleBanner text={data.banner} />}
      <p className="border-b border-border px-4 py-2 text-label uppercase tracking-wider text-text-dim">{longRunHeader(basis, periods)}</p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-border px-4 py-2">
        <Toggle<BasisKey>
          label="Basis"
          value={basisKey}
          onChange={setBasisKey}
          options={(["all", "hs3304", "mfds"] as BasisKey[]).map((k) => ({ key: k, label: data.bases[k].label, title: data.bases[k].note }))}
        />
      </div>
      <p className="border-b border-border px-4 py-1.5 text-label text-text-faint">
        {basis.inferred && <span className="mr-1.5 rounded border border-dashed border-border-strong px-1 text-micro font-semibold uppercase tracking-wider text-text-dim">inferred mapping</span>}
        <b className="font-semibold text-text-dim">{basis.label}:</b> {basis.note}
      </p>
      <div className="border-b border-border bg-panel-2/40 px-4 py-2">
        {ledeLines(lede, ytdMarks).map((l, i) => (
          <p key={i} className={i === 0 ? "text-xs leading-snug text-text" : "mt-0.5 text-label leading-snug text-text-dim"}>
            <Marked text={l} entries={ytdEntries} />
          </p>
        ))}
        <EntryList entries={ledeListed} className="mt-0.5" />
      </div>

      <WorldByYear basis={basis} periods={periods} notes={notes} />
      <GrowthBlock basis={basis} periods={periods} data={data} notes={notes} />
      <CategoryMix basis={basis} periods={periods} notes={notes} />
      <DestinationMix basis={basis} periods={periods} data={data} notes={notes} largest={basisKey === "all" ? largest : null} />
      <Devices data={data} from={view.from} />
      <Method data={data} basisKey={basisKey} basis={basis} periods={periods} from={view.from} notes={notes} ytdEntries={ytdEntries} />
    </>
  );
}

/** The dev fixture's banner — sticky, so no screenshot can be taken without it. */
function SampleBanner({ text }: { text: string }) {
  return (
    <div role="note" className="sticky top-0 z-20 border-b-2 border-caution-mark bg-panel">
      <div className="bg-caution-tint px-4 py-1.5">
        <p className="text-sm font-bold uppercase tracking-wider text-caution">{text}</p>
        <p className="hidden text-label text-caution sm:block">Synthetic series from a seeded generator, for local development only. No number on this view is a Korea Customs figure.</p>
      </div>
    </div>
  );
}

/* ── World by year ────────────────────────────────────────────────── */

function WorldByYear({ basis, periods, notes }: { basis: LongRunBasis; periods: Period[]; notes: LongRunNote[] }) {
  const landed = notesFor(notes, basis.key, "total", "WORLD");
  return (
    <section className="border-b border-border px-4 pb-4 pt-4">
      <SectionHeader title={`World exports by year · ${basis.label}`}>Each year is the sum of its twelve months; the year in progress is in the line above, not drawn short.</SectionHeader>
      <div className="max-w-[1100px]">
        <ExportsSeriesChart series={basis.world.total!} periods={periods} view="annual" measure="usd" label={`World, ${basis.label}, by year`} barsHeight={170} completeOnly entries={landed} volume={false} />
      </div>
      <NoteList notes={landed} />
    </section>
  );
}

/** One line under a mix header: which years' shares are of a World total that holds a lettered entry (mixEntriesLine). */
function MixEntriesLine({ notes }: { notes: LongRunNote[] }) {
  const line = mixEntriesLine(notes);
  if (!line) return null;
  return <p className="-mt-2 mb-3 max-w-[120ch] text-label text-text-faint">{line}</p>;
}

function NoteList({ notes }: { notes: LongRunNote[] }) {
  if (!notes.length) return null;
  return (
    <ul className="mt-2 max-w-[120ch] space-y-0.5 text-label text-text-dim">
      {notes.map((n) => (
        <li key={n.id}>
          <b className="num mr-1 font-semibold text-text">{n.letter}</b>
          {n.text} <span className="text-text-faint">Shown as published.</span>
        </li>
      ))}
    </ul>
  );
}

/* ── Growth by period ─────────────────────────────────────────────── */

/** "+15.8%"; three figures past ±100% ("+138%") so a phone's 40px column holds it. */
function growthText(pct: number): string {
  return Math.abs(pct) >= 1 ? formatPct(pct, 0) : formatPct(pct, 1);
}

/**
 * A growth cell is (end ÷ start), so it holds a lettered entry only when one
 * of its two years does; the latest year's value and share when that year
 * does (yearLetters, on the row's own series). Every share is of World, so a
 * World entry in the latest year is said once under the header, as the mix
 * sections say it.
 */
function GrowthBlock({ basis, periods, data, notes }: { basis: LongRunBasis; periods: Period[]; data: LongRunPayload; notes: LongRunNote[] }) {
  const t = useMemo(() => growthTable(basis, periods, data.destinations), [basis, periods, data.destinations]);
  if (!t || !t.spans.length) return null;
  const latestNotes = notesFor(notes, basis.key, "total", "WORLD").filter((n) => periodYear(n.period) === t.latest);
  const cols = t.spans.length;
  const yy = (y: number) => String(y).slice(2);
  // Phone: an 88px label column holding the value and share (80px where a
  // classic scrollbar takes its 8px), and columns of at least 40px — five fit
  // a 320px screen. Wider: label, value and share in columns of their own.
  const narrowCols = `minmax(80px, 88px) repeat(${cols}, minmax(40px, 1fr))`;
  const wideCols = `minmax(9rem, 14rem) 5.5rem 4.5rem repeat(${cols}, 4.25rem)`;
  return (
    <section className="border-b border-border px-4 pb-4 pt-4">
      <SectionHeader title={`Growth by five-year period · ${basis.label}`}>
        Average growth a year between every fifth year from {t.first}; the last period runs to {t.latest}. Rows in a fixed order, never sorted. Value and share of World are for {t.latest}.
      </SectionHeader>
      <MixEntriesLine notes={latestNotes} />
      <div className="max-w-[1100px] overflow-x-auto">
        <div role="table" aria-label={`Growth by five-year period, ${basis.label}`} className="num min-w-0 text-micro sm:text-label">
          <div role="row" className="grid items-end gap-x-0 border-b border-border pb-1 text-text-faint max-sm:[grid-template-columns:var(--cols-n)] sm:[grid-template-columns:var(--cols-w)]" style={{ ["--cols-n" as string]: narrowCols, ["--cols-w" as string]: wideCols }}>
            <span role="columnheader" className="pr-1 text-left font-sans uppercase tracking-wider">
              <span className="sm:hidden">{t.latest} · share</span>
              <span className="sr-only">Series</span>
            </span>
            <span role="columnheader" className="hidden pr-2 text-right sm:block">
              {t.latest}
            </span>
            <span role="columnheader" className="hidden pr-2 text-right sm:block">
              Share
            </span>
            {t.spans.map((s, i) => (
              <span role="columnheader" key={i} className="text-right" title={`${s[0]} to ${s[1]}: average growth a year`}>
                <span className="sm:hidden">
                  {yy(s[0])}–{yy(s[1])}
                </span>
                <span className="hidden sm:inline">{spanLabel(s, i)}</span>
              </span>
            ))}
          </div>
          {t.rows.map((r, k) => (
            <GrowthRowView
              key={r.key}
              r={r}
              first={k === 0 || (r.group === "destinations" && t.rows[k - 1].group === "world")}
              narrowCols={narrowCols}
              wideCols={wideCols}
              notes={notesFor(notes, basis.key, r.bucket, r.dest)}
              latestYear={t.latest}
            />
          ))}
        </div>
      </div>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-micro text-text-faint">
        <span>
          Average growth a year, %: <span className={movementText("up")}>up</span> · <span className={movementText("down")}>down</span> · <span className={movementText("flat")}>within ±1%</span>
        </span>
        <span>{GROWTH_RULE}</span>
      </p>
    </section>
  );
}

function GrowthRowView({
  r,
  first,
  narrowCols,
  wideCols,
  notes,
  latestYear,
}: {
  r: GrowthRow;
  first: boolean;
  narrowCols: string;
  wideCols: string;
  /** The lettered entries on this row's own series. */
  notes: LongRunNote[];
  latestYear: number;
}) {
  const indent = r.group === "world" && r.bucket !== "total";
  const label = r.group === "destinations" ? (SHORT_DEST[r.dest as SeriesKey] ?? r.label) : r.label;
  const share = r.share == null ? "" : `${(r.share * 100).toFixed(1)}%`;
  const latestMarks = yearLetters(notes, [latestYear]);
  const mark = (letters: string[]) => <Mark letters={letters} entries={notes} />;
  return (
    <div
      role="row"
      className={`grid items-baseline py-1 max-sm:[grid-template-columns:var(--cols-n)] sm:[grid-template-columns:var(--cols-w)] ${first ? "border-t border-border-strong" : "border-t border-border/60"}`}
      style={{ ["--cols-n" as string]: narrowCols, ["--cols-w" as string]: wideCols }}
    >
      <span role="rowheader" className={`min-w-0 pr-1 font-sans ${indent ? "pl-2 text-text-dim" : "font-semibold text-text"}`} title={r.label}>
        <span className="block [overflow-wrap:anywhere] sm:truncate">{label}</span>
        <span className="num block font-normal text-text-faint sm:hidden">
          {r.latest != null && (
            <>
              {formatUsd(r.latest)}
              {mark(latestMarks)}
            </>
          )}
        </span>
        <span className="num block font-normal text-text-faint sm:hidden">
          {share}
          {share && mark(latestMarks)}
        </span>
      </span>
      <span role="cell" className="hidden pr-2 text-right text-text sm:block">
        {r.latest != null && (
          <>
            {formatUsd(r.latest)}
            {mark(latestMarks)}
          </>
        )}
      </span>
      <span role="cell" className="hidden pr-2 text-right text-text-dim sm:block">
        {share}
        {share && mark(latestMarks)}
      </span>
      {r.cells.map((c, i) => (
        <span
          role="cell"
          key={i}
          className={`text-right ${c.pct == null ? "text-text-faint" : movementText(movementOf(c.pct))}`}
          title={c.pct == null ? undefined : `${c.from}–${c.to}: average growth a year`}
        >
          {c.pct == null ? null : (
            <>
              {/* A phone drops the % sign (the legend says the unit), so five columns read apart at 320px. */}
              <span className="sm:hidden">{growthText(c.pct).replace("%", "")}</span>
              <span className="hidden sm:inline">{growthText(c.pct)}</span>
              {mark(yearLetters(notes, [c.from, c.to]))}
            </>
          )}
        </span>
      ))}
    </div>
  );
}

/* ── Category and destination mix ─────────────────────────────────── */

const pct1 = (x: number | null | undefined) => (x == null ? "" : `${(x * 100).toFixed(1)}%`);

/**
 * One share of World, year by year, as a small multiple: from zero, on the
 * scale it is given (common across the categories, which are parts of one
 * whole; its own for each destination). Hover or tap a year to read it — a
 * year the card does not draw keeps the reading where it was. One settled
 * definition per card (cardShares): a card whose series changed definition
 * starts once the change has settled, and its foot names its first year; the
 * reason is stated once, in the Method, never on the card. Its title wraps,
 * never cut to "Functional & sun …" (a phone has no hover to read the rest):
 * the card takes three rows of its grid (subgrid), so a two-line title lowers
 * every chart in that row alike and the cards stay aligned. A lettered entry
 * on the card's own series (`marks`) sits over its year, and after that
 * year's share in the readout and the foot (markAt).
 */
type SparkMark = { year: number; letter: string; title: string };

/** A card's letters for one year, after its share in the readout or the foot. */
function MarkAt({ marks, year }: { marks: SparkMark[]; year: number | undefined }) {
  const at = marks.filter((m) => m.year === year);
  return <Mark letters={at.map((m) => m.letter)} entries={at.map((m) => ({ letter: m.letter, text: m.title }))} />;
}

/** A series' entries as a card's marks, by year. */
const sparkMarks = (notes: LongRunNote[]): SparkMark[] => notes.map((n) => ({ year: periodYear(n.period), letter: n.letter, title: n.text ?? "" }));

function YearSpark({
  label,
  title,
  shares,
  top,
  marks,
  foot,
  className = "",
}: {
  label: string;
  title?: string;
  shares: YearShare[];
  top: number;
  marks: SparkMark[];
  foot: React.ReactNode;
  /** Extra grid classes, e.g. a span for a card alone on its row. */
  className?: string;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHoverAt] = useState<number | null>(null);
  const setHover = (i: number | null) => {
    if (i == null || shares[i]?.share != null) setHoverAt(i);
  };
  const HH = 48;
  const PAD = 4;
  const n = shares.length;
  const x = (i: number) => (w ? PAD + (n <= 1 ? 0 : (i / (n - 1)) * (w - 2 * PAD)) : 0);
  const y = (v: number) => 10 + (HH - 12) * (1 - v / top);
  let d = "";
  let pen = false;
  shares.forEach((s, i) => {
    if (s.share == null) {
      pen = false;
      return;
    }
    d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(s.share).toFixed(1)}`;
    pen = true;
  });
  const latestIdx = (() => {
    for (let i = n - 1; i >= 0; i--) if (shares[i].share != null) return i;
    return -1;
  })();
  const at = hover ?? latestIdx;
  const step = n > 1 && w ? (w - 2 * PAD) / (n - 1) : 0;
  return (
    <div className={`row-span-3 grid min-w-0 grid-rows-subgrid gap-y-1 rounded-lg border border-border bg-panel p-2.5 ${className}`} title={title}>
      <div className="flex items-baseline justify-between gap-2">
        <b className="min-w-0 text-label font-semibold text-text-dim [overflow-wrap:anywhere]">{label}</b>
        <span className="num whitespace-nowrap text-data font-semibold text-text">
          {at >= 0 && shares[at]?.share != null ? (
            <>
              {pct1(shares[at].share)}
              <MarkAt marks={marks} year={shares[at].year} />
              {/* The latest year is in the foot; a hovered one is named here. */}
              {hover != null && <span className="text-micro font-normal text-text-faint"> {shares[at].year}</span>}
            </>
          ) : null}
        </span>
      </div>
      <div ref={ref} className="h-12 w-full" onMouseLeave={() => setHover(null)}>
        {w != null && w > 0 && (
          <svg width={w} height={HH} className="block overflow-visible" role="img" aria-label={`${label}: share of World by year`}>
            <line x1={0} x2={w} y1={HH - 0.5} y2={HH - 0.5} className="stroke-border" strokeWidth={1} />
            {hover != null && <line x1={x(hover)} x2={x(hover)} y1={8} y2={HH} className="stroke-border-strong" strokeWidth={1} />}
            {d && <path d={d} fill="none" className="stroke-text-dim" strokeWidth={1.5} strokeLinejoin="round" />}
            {marks.map((m) => {
              const i = shares.findIndex((s) => s.year === m.year);
              const v = shares[i]?.share;
              if (i < 0 || v == null) return null;
              return (
                <text key={m.letter} x={x(i)} y={y(v) - 4} fontSize={9} fontWeight={700} textAnchor="middle" className="fill-text-dim" fontFamily="var(--font-mono), monospace">
                  <title>{m.title}</title>
                  {m.letter}
                </text>
              );
            })}
            {shares.map((s, i) => (
              <rect key={s.year} x={x(i) - step / 2} y={0} width={Math.max(1, step)} height={HH} fill="transparent" onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} />
            ))}
          </svg>
        )}
      </div>
      <div className="num flex flex-wrap justify-between gap-x-2 text-micro text-text-faint">{foot}</div>
    </div>
  );
}

function CategoryMix({ basis, periods, notes }: { basis: LongRunBasis; periods: Period[]; notes: LongRunNote[] }) {
  const total = basis.world.total!;
  // A category with no year drawn has no card (no empty frame in its place).
  const rows = useMemo(
    () =>
      basis.buckets.flatMap((b) => {
        const s = basis.world[b.key];
        const card = s ? cardShares(s, total, periods) : null;
        const m = card ? shareMarks(card.shares) : null;
        return card && m ? [{ b, card, m }] : [];
      }),
    [basis, total, periods],
  );
  const max = Math.max(0, ...rows.flatMap((r) => r.card.shares.map((s) => s.share ?? 0)));
  const ticks = niceTicks(Math.max(0.05, max));
  const top = ticks[ticks.length - 1];
  return (
    <section className="border-b border-border px-4 pb-4 pt-4">
      <SectionHeader title={`Category mix · share of World · ${basis.label}`}>
        Each category’s share of World by year, all on one scale from 0 to {Math.round(top * 100)}% — they are parts of one whole.
      </SectionHeader>
      <MixEntriesLine notes={notesFor(notes, basis.key, "total", "WORLD")} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {rows.map(({ b, card, m }) => {
          const marks = sparkMarks(notesFor(notes, basis.key, b.key, "WORLD"));
          return (
            <YearSpark
              key={b.key}
              label={b.label}
              title={b.tooltip}
              shares={card.shares}
              top={top}
              marks={marks}
              foot={
                <>
                  <span>
                    {m.first.year} {pct1(m.first.share)}
                    <MarkAt marks={marks} year={m.first.year} />
                  </span>
                  <span>
                    {m.latest.year} {pct1(m.latest.share)}
                    <MarkAt marks={marks} year={m.latest.year} />
                  </span>
                </>
              }
            />
          );
        })}
      </div>
    </section>
  );
}

function DestinationMix({ basis, periods, data, notes, largest }: { basis: LongRunBasis; periods: Period[]; data: LongRunPayload; notes: LongRunNote[]; largest: string | null }) {
  const total = basis.world.total!;
  const label = (k: SeriesKey) => data.destinations.find((d) => d.key === k)?.label ?? k;
  const share = useMemo(() => {
    const m = new Map<SeriesKey, CardShares>();
    for (const d of data.destinations) {
      if (d.key === "WORLD") continue;
      const s = basis.destinations[d.key as Exclude<SeriesKey, "WORLD">];
      if (s) m.set(d.key, cardShares(s, total, periods));
    }
    return m;
  }, [basis, total, periods, data.destinations]);
  const us = share.get("US")?.shares ?? [];
  const cn = share.get("CN")?.shares ?? [];
  // A destination with no year drawn has no card.
  const others = data.destinations.filter((d) => d.key !== "WORLD" && d.key !== "US" && d.key !== "CN" && shareMarks(share.get(d.key)?.shares ?? []) != null);
  const cnMarks = notesFor(notes, basis.key, "total", "CN");
  return (
    <section className="border-b border-border px-4 pb-4 pt-4">
      <SectionHeader title={`Destination mix · share of World · ${basis.label}`}>
        Each destination’s share of World exports by value, by year. The small multiples each start at zero on their own scale.
      </SectionHeader>
      <MixEntriesLine notes={notesFor(notes, basis.key, "total", "WORLD")} />
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,2fr)]">
        <UsVsChina us={us} cn={cn} usLabel={label("US")} cnLabel={label("CN")} marks={cnMarks} largest={largest} />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {others.map((d, i) => {
            const xs = share.get(d.key)?.shares ?? [];
            const m = shareMarks(xs)!;
            const top = m.high.share! * 1.15;
            const tip = [d.note, d.members.length > 1 ? `${d.members.length} countries: ${d.members.map((x) => x.name).join(", ")}` : ""].filter(Boolean).join("\n\n");
            // An entry filed to a partner inside this card's series: Rest of world's, for an entry to a country no destination names.
            const marks = sparkMarks(notesFor(notes, basis.key, "total", d.key));
            return (
              <YearSpark
                key={d.key}
                label={d.label}
                title={tip || undefined}
                // The last card, alone on its row of three, spans it rather than leaving two empty cells.
                className={i === others.length - 1 && others.length % 3 === 1 ? "sm:col-span-3" : ""}
                shares={xs}
                top={top}
                marks={marks}
                foot={
                  <>
                    <span>
                      {m.first.year} {pct1(m.first.share)}
                      <MarkAt marks={marks} year={m.first.year} />
                    </span>
                    <span>
                      high {pct1(m.high.share)}
                      <MarkAt marks={marks} year={m.high.year} /> ({m.high.year})
                    </span>
                    <span>
                      {m.latest.year} {pct1(m.latest.share)}
                      <MarkAt marks={marks} year={m.latest.year} />
                    </span>
                  </>
                }
              />
            );
          })}
        </div>
      </div>
    </section>
  );
}

/** `largest`: which of the two has been the largest of the named destinations on 12-month totals, and from which window to the newest (All cosmetics only) — one line under the title. */
function UsVsChina({
  us,
  cn,
  usLabel,
  cnLabel,
  marks,
  largest,
}: {
  us: YearShare[];
  cn: YearShare[];
  usLabel: string;
  cnLabel: string;
  marks: LongRunNote[];
  largest: string | null;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHoverAt] = useState<number | null>(null);
  const a = us.map((x) => x.share);
  const b = cn.map((x) => x.share);
  // A year neither line draws keeps the reading where it was: no bare year in the readout.
  const setHover = (i: number | null) => {
    if (i == null || a[i] != null || b[i] != null) setHoverAt(i);
  };
  const first = Math.max(0, Math.min(...[a, b].map((s) => s.findIndex((v) => v != null)).filter((i) => i >= 0)));
  const last = (xs: (number | null)[]) => {
    for (let i = xs.length - 1; i >= 0; i--) if (xs[i] != null) return i;
    return -1;
  };
  const end = Math.max(last(a), last(b));
  const flip = lastFlipYear(us, cn);
  const flipAt = flip ? us.findIndex((x) => x.year === flip.year) : null;
  const at = hover ?? end;
  const ahead = a[end] != null && b[end] != null ? (a[end]! > b[end]! ? usLabel : cnLabel) : null;
  const years = us.map((x) => x.year);
  if (end < 0) return null;
  // Year labels every `every` years counted back from the latest, so the
  // latest year is always labelled. ShareLines centres each under its year,
  // the latest too, and holds the first clear of the y-axis — up to half a
  // 24px label right of its point — so points ≥ 46px apart keep every pair
  // of labels 10px clear (the plot is the card less ShareLines' 40px axis and
  // its end-label room).
  const plotW = w ? Math.max(40, w - 40 - (w < 480 ? 64 : 118)) : 0;
  const every = plotW > 0 && end > first ? Math.max(1, Math.ceil(46 / (plotW / (end - first)))) : 1;
  return (
    <div className="min-w-0 rounded-lg border border-border bg-panel p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <b className="text-data font-semibold text-text">
          {usLabel} vs {cnLabel}
        </b>
        <span className="text-label text-text-faint">
          {flip ? (
            <>
              {flip.aAhead ? `${usLabel} passed ${cnLabel}` : `${cnLabel} passed ${usLabel}`} in <b className="font-semibold text-text-dim">{flip.year}</b>
            </>
          ) : ahead ? (
            `${ahead} ahead in every year drawn`
          ) : null}
        </span>
      </div>
      {largest && <p className="mt-0.5 text-label leading-snug text-text-dim">{largest}</p>}
      <p className="num mt-1 flex min-h-[1.4em] flex-wrap gap-x-3 text-label" aria-live="polite">
        <b className="font-semibold text-text">{years[at] ?? ""}</b>
        {a[at] != null && (
          <span className="text-text">
            <span className="text-text-faint">{usLabel}</span> {pct1(a[at])}
          </span>
        )}
        {b[at] != null && (
          <span className="text-text-dim">
            <span className="text-text-faint">{cnLabel}</span> {pct1(b[at])}
            <Mark letters={yearLetters(marks, [years[at]])} entries={marks} />
          </span>
        )}
      </p>
      <div ref={ref} className="mt-1 w-full" style={{ height: SHARE_LINES_H }}>
        {w != null && w > 0 && end >= first && (
          <ShareLines
            a={a}
            b={b}
            first={first}
            end={end}
            w={w}
            at={at}
            flipAt={flipAt != null && flipAt >= 0 ? flipAt : null}
            aLabel={usLabel}
            bLabel={cnLabel}
            aShort="US"
            bShort="CN"
            tickAt={(i) => ((end - i) % every === 0 ? String(years[i]) : null)}
            endTick={String(years[end])}
            tickAnchor="middle"
            ariaLabel={`${usLabel} and ${cnLabel} share of World exports by year`}
            setHover={setHover}
            marks={marks.map((n) => ({ i: years.indexOf(periodYear(n.period)), on: "b" as const, letter: n.letter, title: n.text ?? undefined }))}
          />
        )}
      </div>
      <p className="mt-1 flex flex-wrap gap-x-4 text-micro text-text-faint">
        <span>
          <Swatch kind="line" className="bg-text" />
          {usLabel}
        </span>
        <span>
          <Swatch kind="line" className="bg-text-dim" />
          {cnLabel}
        </span>
        <span>share of World exports by value, calendar years</span>
        {marks.length > 0 && <span>{marks.map((n) => n.letter).join(", ")}: single-month entries, listed under World exports by year</span>}
      </p>
    </div>
  );
}

/* ── Devices ──────────────────────────────────────────────────────── */

function Devices({ data, from }: { data: LongRunPayload; from: number }) {
  const dev = data.devices;
  const created = dev.world.undefinedBefore;
  // Not before the view's first year, then from the line's own unbroken run —
  // 2007, its first year, once the history is loaded.
  const v = useMemo(() => devicesView(data, from), [data, from]);
  if (!v || !axisYears(v.periods).length) return null;
  return (
    <section className="border-b border-border px-4 pb-4 pt-4">
      <SectionHeader title={<span title={dev.tooltip}>{`${dev.label} since ${v.first} · World · HSK ${dev.hs10}`}</span>}>
        Not in any total above.{created ? ` The line exists from ${monthLabel(created)}.` : ""} {dev.excluded}
      </SectionHeader>
      <div className="max-w-[1100px]">
        <ExportsSeriesChart series={v.series} periods={v.periods} view="annual" measure="usd" label={`${dev.label}, World, by year`} barsHeight={110} completeOnly volume={false} />
      </div>
      <p className="mt-2 max-w-[120ch] text-label text-text-faint">{dev.notAProxy}</p>
    </section>
  );
}

/* ── Method ───────────────────────────────────────────────────────── */

function Method({
  data,
  basisKey,
  basis,
  periods,
  from,
  notes,
  ytdEntries,
}: {
  data: LongRunPayload;
  basisKey: BasisKey;
  basis: LongRunBasis;
  periods: Period[];
  from: number;
  notes: LongRunNote[];
  /** The entries inside Rest of world the lede letters (the year in progress). */
  ytdEntries: EntryMark[];
}) {
  const gaps = useMemo(() => {
    const total = data.bases[basisKey].world.total;
    const before = total ? beforeStartText(total, data.periods, from) : null;
    return [...(before ? [before] : []), ...omissions(basis, periods, data.destinations)];
  }, [data, basisKey, basis, periods, from]);
  // The device chart's years with no YoY for a small base (2008 and 2009): an empty slot must not read as 0%. The
  // device line is in no basis, so it is listed on its own, not under the open basis' gaps.
  const devSmall = useMemo(() => {
    const dev = devicesView(data, from);
    return dev ? smallBaseText(data.devices.label, dev.series, dev.periods) : null;
  }, [data, from]);
  const masks = maskShareText(data.facts.maskShare);
  const devFrom = data.devices.world.undefinedBefore;
  // Only the entries this basis' World total holds: on HS 3304, not the shampoo line's. Each once.
  const landed = notesFor(notes, basisKey, "total", "WORLD");
  const entries = [...landed, ...ledeEntries(ytdEntries, landed)];
  return (
    <footer className="px-4 py-4 text-micro text-text-faint">
      <details>
        <summary className="cursor-pointer font-semibold uppercase tracking-wider text-text-faint hover:text-text-dim">Method</summary>
        <div className="mt-2 max-w-[120ch] space-y-2">
          <p>
            <b className="font-medium text-text-dim">Source</b> Korea Customs Service (관세청) trade statistics via data.go.kr — item × country (15100475) and item × World
            (15101609). FOB US dollars. Each year is summed from its twelve monthly figures when you read it; the year in progress appears only in the lede, against the same
            months a year earlier. No seasonal adjustment, no estimate, nothing filled in.
          </p>
          <p>
            <b className="font-medium text-text-dim">Start</b>{" "}
            {from === periodYear(LONG_RUN_FROM)
              ? `One unbroken run of complete years from ${monthLabel(LONG_RUN_FROM)}, the earliest every basis can start on one definition`
              : `One unbroken run of complete years, from ${from} among the months the board stores, and never before ${monthLabel(LONG_RUN_FROM)}`}
            : the skin-washing line 3401300000 was created that month (HS2002), from part of subheading 3402.20, outside the basket, so before it the All cosmetics and MFDS totals are
            a different basket and nothing is drawn across the change.
            {from === periodYear(LONG_RUN_FROM) && data.facts.skinWashFirst ? ` Its first export record is ${monthLabel(data.facts.skinWashFirst)}.` : ""} The API itself reaches
            back to Jan 1995; HS 3304 alone could start there, but every basis starts together, on one span.
          </p>
          <p>
            <b className="font-medium text-text-dim">Code changes</b> {maskSplitText(basisKey, masks)}
            {/* Only on the bases holding 3307909000: HS 3304 holds no 3307 line. */}
            {basisKey !== "hs3304" &&
              " 3307902000 (scented sachets), never in the basket, was deleted in Jan 2022; by the code structure such goods can only fall in 3307909000 from then (Korea Customs does not name the destination), and no break is declared for it."}{" "}
            In Jul–Dec 2016 Korea Customs also filed a few small rows under six-digit codes only; they are in no ten-digit line and are not counted.
            {devFrom ? ` Home beauty devices start in ${monthLabel(devFrom)}, when 8543702020 was created; its predecessor code (8543891020, same title) is not chained to it.` : ""}
          </p>
          <p>
            <b className="font-medium text-text-dim">Growth by period</b> Average growth a year, (end ÷ start)^(1 ÷ years) − 1, between every fifth year from the first complete
            year; the last period runs to the latest complete year, and becomes a full five years when that year completes. {GROWTH_RULE}
          </p>
          <p>
            <b className="font-medium text-text-dim">Largest destination</b> The largest named destination in each complete year in which every named destination was read. Rest of world,
            a residual of many countries, never counts; a tie goes to the destination listed first.
          </p>
          {entries.length > 0 && (
            <div>
              <b className="font-medium text-text-dim">Single-month entries</b> Shown as published, never adjusted; the board does not know why they are as they are.
              <ul className="mt-0.5 list-disc space-y-0.5 pl-4">
                {entries.map((n) => (
                  <li key={n.id}>
                    {n.letter}: {n.text} Source: {n.source}.
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p>
            <b className="font-medium text-text-dim">Revisions</b> Each year is summed from its months as the board last read them. The thirteen most recent months are re-read
            at each monthly release; an older month stays as Korea Customs served it when the board last read it
            {from <= periodYear(HISTORY_READ.to) ? ` (${HISTORY_READ_TEXT})` : ""}, and whether Korea Customs restates months that old is not known. {EARLIEST_HELD_NOTE} So
            this view marks no revision.
          </p>
          <div>
            <b className="font-medium text-text-dim">Read with care</b>
            <ul className="mt-0.5 list-disc space-y-0.5 pl-4">
              {EXPORT_GUARDRAILS.map((g) => (
                <li key={g}>{g}</li>
              ))}
            </ul>
          </div>
          {gaps.length > 0 && (
            <div>
              <b className="font-medium text-text-dim">Not drawn on this basis ({basis.label})</b>
              <ul className="mt-0.5 list-disc space-y-0.5 pl-4">
                {gaps.map((g) => (
                  <li key={g}>{g}</li>
                ))}
              </ul>
            </div>
          )}
          {devSmall && (
            <p>
              <b className="font-medium text-text-dim">Not drawn on any basis</b> {devSmall}
            </p>
          )}
        </div>
      </details>
    </footer>
  );
}
