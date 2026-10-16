"use client";

import { useMemo, useState } from "react";
import { TradeError, useTrade, type TradePayload } from "@/lib/kbeauty/useTrade";
import { EARLIEST_HELD_NOTE, EXPORT_GUARDRAILS, EXPORTS_TAB_MONTHS, RELEASE_CADENCE, kstStamp, type BucketOrTotal, type TradeStatus, type View } from "@/lib/kbeauty/trade";
import type { StoredByKind } from "@/lib/kbeauty/tradeCycle";
import type { BasisKey } from "@/lib/kbeauty/tradeCodes";
import type { SeriesKey } from "@/lib/kbeauty/tradeRegions";
import { formatTonnes, formatUsd } from "@/lib/kbeauty/tradeFormat";
import { addMonths, monthLabel, monthsSoFarLabel, shortMonth, type Period } from "@/lib/kbeauty/tradePeriods";
import { exportsLede, formatMeasure, headline, headlineMarks, quarterLabel, type Headline, type HeadlineMarks, type Measure } from "@/lib/kbeauty/tradeView";
import { recordMarks, recordsLine, windowLine, type TradeRecords } from "@/lib/kbeauty/tradeRecords";
import { entriesOn, windowLetters, type EntryMark } from "@/lib/kbeauty/tradeNotes";
import { useTradeRecords } from "@/lib/kbeauty/useTradeRecords";
import { gridWindow } from "@/lib/kbeauty/trade";
import { DeltaText, MomBand, SectionHeader, ShiftNote, Tile, Toggle } from "./ExportsBits";
import { ExportsBreadth } from "./ExportsBreadth";
import { ExportsDevices } from "./ExportsDevices";
import { ExportsCountries } from "./ExportsCountries";
import { ExportsMarketMap } from "./ExportsMarketMap";
import { ExportsMix } from "./ExportsMix";
import { ExportsGrid, type Pick } from "./ExportsGrid";
import { ExportsMixShift } from "./ExportsMixShift";
import { ExportsSeasonal } from "./ExportsSeasonal";
import { ExportsSeriesChart } from "./ExportsSeriesChart";
import { ExportsUnitValue } from "./ExportsUnitValue";
import { ExportsYtd } from "./ExportsYtd";
import { EntryList, Mark, Marked } from "./EntryMarks";
import { EXPORTS_UNAVAILABLE } from "@/lib/kbeauty/unavailable";

/**
 * Exports — Korean cosmetics exports by destination, monthly, from Korea
 * Customs (data.go.kr 15100475 × country, 15101609 World), folded server-side
 * by lib/kbeauty/trade.ts and read here through lib/kbeauty/tradeView.ts.
 *
 * The macro read the rest of the board lacks: the shelf tabs say which brands
 * chart on Amazon; this says how much left Korea, and for where.
 *
 * ONE FILTER ROW scopes the whole tab — basis (All cosmetics / HS 3304 / MFDS
 * basis) and view (monthly / quarterly / annual) — and every panel re-reads
 * the same monthly rows at read time, so a toggle never refetches and a
 * quarter is always the sum of its months. Values are FOB US dollars; unit
 * value ($ per kg) is read only in Volume and unit value, inside buckets of
 * one or two customs lines, where it is not mostly product mix.
 *
 * FACTS ONLY. The axis ends at the board month (lib/kbeauty/trade.ts
 * `boardMonth`), so its newest month is read in full; an older month not read
 * is a plain gap; a section with nothing complete to show is left out. A tab
 * that cannot load at all says so in one neutral line (a development build
 * also lists what turns the feed on). The header says "through" the board
 * month and when the next is due; the feed's run log is for maintainers
 * (?maint=1). The dev-only synthetic fixture renders under a sticky "Sample
 * data — not real figures" banner that cannot scroll out of view.
 *
 * CHAPTERS — the reading order, each under its own band and reachable from
 * the Jump to row: WORLD (the headline, the series, the calendar year as a
 * running total or month by month) → DESTINATIONS (the year to date by
 * destination with contributions, the grid, what each market buys, breadth
 * and concentration, mix shift) → COUNTRIES (the market map of every country read, then one
 * market at a time, country by country) → PRODUCTS
 * (volume and unit value, home beauty devices) → the method, folded. Breadth and concentration and Volume and unit
 * value (Release 2) read the same cube under their own fixed windows.
 *
 * THE RECORD LINE ("Since 2002, to Aug 2026: …"). One line under the lede, and
 * a destination's line in its Total tooltip and in the panel a picked Total
 * opens — both only under a grid window ending at that month (windowLine) —
 * place the newest month in the whole stored history
 * (lib/kbeauty/tradeRecords.ts). Read from its own small route
 * (useTradeRecords, about 3KB, made beside this view's request, never the
 * long run's). On the All cosmetics basis only, and only when the readings
 * end at this view's month: otherwise the line is not there.
 *
 * LETTERED ENTRIES. A declared single-month entry inside Rest of world
 * (tradeNotes.RESIDUAL_ENTRIES, payload `entries`, present only while the
 * stored month still carries it) is lettered after every figure that holds
 * it — tiles, lede, record line, chart readouts, the calendar-year readout,
 * the year-to-date table's World and Rest of world rows, grid cells, the
 * breadth and unit-value sentences, the market map's World line — each mix
 * view says once that its shares are of a World that holds it, and its words
 * are listed once, under the lede.
 *
 * NOT HERE, deliberately: company link cards (exports → tickers) — the
 * Companies tab compares each company with its own export markets, under a
 * declared, researched exposure; a guessed one here would turn a trade flow
 * into a stock call.
 */

const VIEW_OPTIONS: { key: View; label: string }[] = [
  { key: "monthly", label: "Monthly" },
  { key: "quarterly", label: "Quarterly" },
  { key: "annual", label: "Annual" },
];
/**
 * Setup steps (Supabase SQL, env files, npm scripts) are an operator's
 * runbook. A development build shows them; the public site says only what
 * state the feed is in — a reader cannot act on them, and an analyst could
 * take "register at data.go.kr" as something asked of them.
 */
const SHOW_SETUP = process.env.NODE_ENV !== "production";


export function ExportsPanel({ maint = false }: { maint?: boolean }) {
  // The whole bank (from 2016-09), so the breadth count runs from its first
  // reading in Nov 2017; the Overview keeps the default window and reads the
  // identical latest month.
  const q = useTrade(EXPORTS_TAB_MONTHS);
  // Started beside the tab's own request, not after it, so the record line is
  // usually in by the time the board draws.
  const records = useTradeRecords().data ?? null;
  const notProvisioned = q.isError && q.error instanceof TradeError && q.error.kind === "not_provisioned";

  return (
    <div className="relative flex h-full flex-col overflow-y-auto">
      {q.isPending ? (
        <p className="px-4 py-6 text-xs text-text-dim">Loading the export series…</p>
      ) : q.isError ? (
        <div className="px-4 py-6">
          <p className="text-data text-text-dim">{EXPORTS_UNAVAILABLE}</p>
          {SHOW_SETUP && notProvisioned && (
            <p className="mt-1 max-w-[80ch] text-label text-text-faint">
              Development: a data.go.kr key is set but the trade tables are not. Run <code className="num">scripts/kbeauty-trade.sql</code> in Supabase, then reload.
            </p>
          )}
          {SHOW_SETUP && <p className="mt-1 max-w-[80ch] text-label text-text-faint">{q.error.message}</p>}
        </div>
      ) : q.data.periods.length === 0 ? (
        <FeedNotReady data={q.data} />
      ) : (
        <Board data={q.data} maint={maint} allRecords={records} />
      )}
    </div>
  );
}

/* ── no data yet ──────────────────────────────────────────────────── */

/** Nothing on the axis: one neutral line; a development build also lists what turns the feed on. */
function FeedNotReady({ data }: { data: TradePayload }) {
  const s = data.status;
  return (
    <div className="max-w-[90ch] px-4 py-6">
      <p className="text-data text-text-dim">{EXPORTS_UNAVAILABLE}</p>
      {SHOW_SETUP && (
        <>
          <p className="mt-2 text-label text-text-faint">Development: {s.message}</p>
          {s.state === "not_connected" && (
            <>
              <p className="mt-3 text-micro uppercase tracking-wider text-text-faint">What turns it on</p>
              <ol className="mt-1 list-decimal space-y-1 pl-5 text-data text-text-dim">
                <li>
                  Register at data.go.kr and request use (활용신청) of datasets <span className="num">15100475</span> and <span className="num">15101609</span>. The development key is
                  issued automatically.
                </li>
                <li>
                  Run <code className="num">scripts/kbeauty-trade.sql</code> in the Supabase SQL editor
                  {data.storeProvisioned === false ? " — the trade tables do not exist yet" : ""}.
                </li>
                <li>
                  Put the key in <code className="num">.env.local</code> only, run <code className="num">npm run backfill:kb-trade -- --probe</code> and settle the key-day checklist in{" "}
                  <code className="num">lib/kbeauty/tradeSource.ts</code> (the dollar unit first) before any scheduled run can bank a figure.
                </li>
                <li>
                  Set <code className="num">DATA_GO_KR_SERVICE_KEY</code> in Vercel (Production) and redeploy — a running deployment does not see a new variable.
                </li>
                <li>
                  Run <code className="num">npm run backfill:kb-trade</code> once for the history. The scheduled run then refreshes on the 15th–28th of each month, around 10:10 KST.
                </li>
              </ol>
            </>
          )}
          {s.lastRun && (
            <p className="mt-3 text-label text-text-faint">
              Last run {kstStamp(s.lastRun.ranAt)} · {s.lastRun.status.replace(/_/g, " ")}
              {s.lastRun.note ? ` · ${s.lastRun.note}` : ""}
            </p>
          )}
        </>
      )}
    </div>
  );
}

/* ── the board ────────────────────────────────────────────────────── */

/** The tab reads value in US dollars; unit value lives in Volume and unit value only. */
const MEASURE: Measure = "usd";

/** Where this view lists a lettered entry's words, for a chart's legend. */
const ENTRIES_WHERE = "listed at the top of the tab";

function Board({ data, maint, allRecords }: { data: TradePayload; maint: boolean; allRecords: TradeRecords | null }) {
  const [basis, setBasis] = useState<BasisKey>("all");
  const [view, setView] = useState<View>("monthly");
  const measure = MEASURE;
  const [picked, setPicked] = useState<Pick | null>(null);
  const cube = data.bases[basis];
  const periods = data.periods;
  // A payload cached before the field existed has none.
  const entries: EntryMark[] = data.entries ?? [];
  const worldEntries = useMemo(() => entriesOn(entries, basis, "total", "WORLD"), [entries, basis]);
  // Listed once, under the lede: the entries in World on this basis whose month is on the axis.
  const listed = useMemo(() => worldEntries.filter((e) => periods.includes(e.period)), [worldEntries, periods]);
  const world = cube.series.WORLD.total!;
  const h = useMemo(() => headline(world, periods, measure), [world, periods, measure]);
  const lede = useMemo(() => exportsLede(cube, periods, data.destinations), [cube, periods, data.destinations]);
  const gw = useMemo(() => gridWindow(world, periods, view), [world, periods, view]);
  const hasGrid = gw != null;
  // The record readings are All cosmetics, to the long run's newest month: shown
  // on that basis, and only when that month is this view's.
  const records = basis === "all" && allRecords && allRecords.end === periods[periods.length - 1] ? allRecords : null;
  // A picked cell survives a basis change only if that basis has the bucket.
  const pickedSeries = picked ? cube.series[picked.dest]?.[picked.bucket] : undefined;
  const pickedLabel = picked ? `${data.destinations.find((d) => d.key === picked.dest)?.label ?? picked.dest} · ${bucketLabel(cube, picked.bucket)}` : "";
  // A picked Total's record line, as in its tooltip — the tap's way to it on a phone — and, as there,
  // only under a grid window ending at the readings' month: never above a Q2 2026 or a 2025 chart.
  const pickedRecord = picked?.bucket === "total" ? windowLine(records, gw ? periods[gw.end] : null, picked.dest, entries) : null;
  // The picked series' customs lines: its $/kg is printed only for a bucket of at most two.
  const pickedLines = picked ? (picked.bucket === "total" ? cube.buckets.reduce((n, b) => n + b.codes.length, 0) : (cube.buckets.find((b) => b.key === picked.bucket)?.codes.length ?? Infinity)) : Infinity;

  return (
    <>
      {data.banner && <SampleBanner text={data.banner} />}
      <StatusStrip status={data.status} maint={maint} />

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-border px-4 py-2">
        <Toggle<BasisKey>
          label="Basis"
          value={basis}
          onChange={setBasis}
          options={(["all", "hs3304", "mfds"] as BasisKey[]).map((k) => ({ key: k, label: data.bases[k].label, title: data.bases[k].note }))}
        />
        <Toggle<View> label="View" value={view} onChange={setView} options={VIEW_OPTIONS} />
      </div>
      <p className="border-b border-border px-4 py-1.5 text-label text-text-faint">
        {cube.inferred && <span className="mr-1.5 rounded border border-dashed border-border-strong px-1 text-micro font-semibold uppercase tracking-wider text-text-dim">inferred mapping</span>}
        <b className="font-semibold text-text-dim">{cube.label}:</b> {cube.note}
      </p>

      {lede && <LedeBar lede={lede} basisLabel={cube.label} records={records} basis={basis} entries={entries} listed={listed} />}

      <ChapterNav />

      <Chapter id="world" title="World" question="How much left Korea, and how does this year compare?">
        <section className="border-b border-border px-4 pb-4 pt-4">
          {h && <HeadlineTiles h={h} measure={measure} marks={headlineMarks(h, worldEntries)} entries={entries} />}
          <div className={h ? "mt-4" : ""}>
            <SectionHeader title={`World · ${cube.label} · ${view}${view === "monthly" ? ", last 36 months" : ""}`}>
              {view === "monthly" ? "Raw MoM is mostly seasonality; read the 3-month line and the YoY strip." : `Each ${view === "quarterly" ? "quarter" : "year"} is the sum of its months.`}
            </SectionHeader>
            <ExportsSeriesChart series={world} periods={periods} view={view} measure={measure} label={`World, ${cube.label}`} barsHeight={170} entries={worldEntries} entriesWhere={ENTRIES_WHERE} />
          </div>
        </section>
        <ExportsSeasonal series={world} periods={periods} measure={measure} label={`World, ${cube.label}`} subject={`World · ${cube.label}`} entries={worldEntries} />
      </Chapter>

      <Chapter id="destinations" title="Destinations" question="Where did it go, who added the growth, what does each market buy, and is the growth broad?">
        <ExportsYtd cube={cube} periods={periods} destinations={data.destinations} entries={entries} />
        {hasGrid && (
          <section className="border-b border-border px-4 pb-4 pt-4">
            <SectionHeader title="Destination × category" />
            <ExportsGrid cube={cube} periods={periods} view={view} measure={measure} destinations={data.destinations} picked={picked} onPick={setPicked} records={records} entries={entries} />
            {picked && pickedSeries && (
              <div className="mt-3 rounded-lg border border-border bg-panel p-3">
                <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
                  <b className="text-data font-semibold text-text">{pickedLabel}</b>
                  <button type="button" onClick={() => setPicked(null)} className="rounded border border-border px-2 py-0.5 text-label uppercase tracking-wider text-text-faint hover:text-text-dim">
                    Close
                  </button>
                </div>
                {pickedRecord && (
                  <p className="mb-1 text-label leading-snug text-text-dim">
                    <Marked text={pickedRecord} entries={entries} />
                  </p>
                )}
                <ExportsSeriesChart
                  series={pickedSeries}
                  periods={periods}
                  view={view}
                  measure={measure}
                  label={pickedLabel}
                  barsHeight={130}
                  lines={pickedLines}
                  entries={entriesOn(entries, basis, picked.bucket, picked.dest)}
                  entriesWhere={ENTRIES_WHERE}
                />
              </div>
            )}
          </section>
        )}
        <ExportsMix cube={cube} periods={periods} destinations={data.destinations} entries={entries} />
        <ExportsBreadth cube={cube} periods={periods} entries={entries} />
        <ExportsMixShift cube={cube} periods={periods} destinations={data.destinations} entries={entries} />
      </Chapter>

      {data.countries && (
        <Chapter id="countries" title="Countries" question="Every country read: who is growing, who is slowing — and inside the blocs, how much of it is hubs?">
          <ExportsMarketMap countries={data.countries} basis={basis} cube={cube} periods={periods} view={view} entries={entries} />
          <ExportsCountries countries={data.countries} basis={basis} cube={cube} periods={periods} view={view} />
        </Chapter>
      )}

      <Chapter id="products" title="Products" question="Kilograms or dollars per kilogram — and the home beauty devices kept out of the total.">
        <ExportsUnitValue cube={cube} periods={periods} entries={entries} />
        <ExportsDevices devices={data.devices} periods={periods} view={view} measure={measure} />
      </Chapter>

      <Footer data={data} maint={maint} listed={listed} />
    </>
  );
}

/* ── chapters ─────────────────────────────────────────────────────── */

const CHAPTERS: { id: string; title: string }[] = [
  { id: "world", title: "World" },
  { id: "destinations", title: "Destinations" },
  { id: "countries", title: "Countries" },
  { id: "products", title: "Products" },
];

/**
 * The tab's table of contents: one chip per chapter. It scrolls the tab's own
 * panel (the element scrolls, not the window), and never the URL — the tab's
 * route stays the tab's.
 */
function ChapterNav() {
  const go = (id: string) => document.getElementById(`exports-ch-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  return (
    <nav aria-label="Sections" className="flex flex-wrap items-center gap-1 border-b border-border px-4 py-1.5">
      <span className="mr-1 text-micro uppercase tracking-wider text-text-faint">Jump to</span>
      {CHAPTERS.map((c) => (
        <button key={c.id} type="button" onClick={() => go(c.id)} className="rounded border border-border px-2 py-0.5 text-label uppercase tracking-wider text-text-faint hover:text-text-dim">
          {c.title}
        </button>
      ))}
    </nav>
  );
}

/** A chapter: its name and the question it answers, then its sections. */
function Chapter({ id, title, question, children }: { id: string; title: string; question: string; children: React.ReactNode }) {
  return (
    <div id={`exports-ch-${id}`} className="scroll-mt-2">
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-b border-border-strong bg-panel-2/60 px-4 pb-1.5 pt-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-text">{title}</h2>
        {/* Dim, not faint: on the header's panel-2/60 light faint reads 4.39:1. */}
        <p className="text-label text-text-dim">{question}</p>
      </header>
      {children}
    </div>
  );
}

function bucketLabel(cube: TradePayload["bases"][BasisKey], b: BucketOrTotal): string {
  return b === "total" ? "Total" : (cube.buckets.find((x) => x.key === b)?.label ?? b);
}

/* ── header pieces ────────────────────────────────────────────────── */

/**
 * The dev fixture's banner. Sticky, so no screenshot of any panel below can be
 * taken without it, and in the caution hue because "do not lean on this" is
 * exactly what it says.
 */
function SampleBanner({ text }: { text: string }) {
  return (
    <div role="note" className="sticky top-0 z-20 border-b-2 border-caution-mark bg-panel">
      <div className="bg-caution-tint px-4 py-1.5">
        <p className="text-sm font-bold uppercase tracking-wider text-caution">{text}</p>
        <p className="hidden text-label text-caution sm:block">Synthetic series from a seeded generator, for local development only. No number on this tab is a Korea Customs figure.</p>
      </div>
    </div>
  );
}

/**
 * The feed's freshness in one line: "Korea Customs · FOB USD · monthly ·
 * through Aug 2026 · next ≈ 15 Oct", computed from the board month. The run
 * state and the last check are an operator's log, shown only to maintainers
 * (?maint=1).
 */
function StatusStrip({ status, maint }: { status: TradeStatus; maint: boolean }) {
  const showMessage = maint && status.state !== "current" && status.state !== "fixture";
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-border px-4 py-2">
      <span className="text-label uppercase tracking-wider text-text-dim">{status.header}</span>
      {showMessage && <span className="text-label text-text-dim">{status.message}</span>}
      {maint && status.lastRun && status.state !== "fixture" && (
        <span className="text-micro text-text-faint">
          last checked {kstStamp(status.lastRun.ranAt)} · {status.lastRun.status.replace(/_/g, " ")}
        </span>
      )}
    </div>
  );
}

/**
 * The lede sentence. A calendar-shifted YoY carries its marker inline — the
 * lede is the one line a reader may take away, and a Sep 2026 "−9%" that is
 * two lost Chuseok working days must not travel without it. A change that is
 * not shown takes its label and its marker with it. Under it, when there is
 * one, the record line (recordsLine) in the lede's secondary text, and the
 * view's lettered entries, listed once (`listed`): each figure above that
 * holds one carries its letter, the month's YoY as well as its value.
 */
function LedeBar({
  lede,
  basisLabel,
  records,
  basis,
  entries,
  listed,
}: {
  lede: NonNullable<ReturnType<typeof exportsLede>>;
  basisLabel: string;
  records: TradeRecords | null;
  basis: BasisKey;
  entries: EntryMark[];
  listed: EntryMark[];
}) {
  const h = lede.world;
  const m = headlineMarks(h, entriesOn(entries, basis, "total", "WORLD"));
  const yoy3 = (key: SeriesKey) => windowLetters(entriesOn(entries, basis, "total", key), lede.period, 3, 12);
  const record = records ? recordsLine(records, recordMarks(records, entries, "WORLD")) : null;
  return (
    <div className="border-b border-border bg-panel-2/40 px-4 py-2">
      <p className="text-xs leading-snug text-text">
        <b className="font-semibold">{monthLabel(lede.period)}</b> <span className="text-text-dim">{basisLabel}</span> <b className="num font-semibold">{formatUsd(h.usd)}</b>
        <Mark letters={m.value} entries={entries} />
        {h.yoy.delta.pct != null && (
          <>
            {" "}
            <span className="text-text-faint">·</span> <DeltaText className="num" d={h.yoy.delta} label="YoY" />
            <Mark letters={m.yoy} entries={entries} />
            {h.shift && (
              <span className="text-caution" title={h.shift.note}>
                {" "}
                (calendar-shifted: {h.shift.festival}
                {h.pair?.pct != null && (
                  <>
                    ; {shortMonth(h.shift.pair[0])}–{shortMonth(h.shift.pair[1])} combined <DeltaText className="num" d={h.pair} />
                  </>
                )}
                )
              </span>
            )}
          </>
        )}
        {h.yoy3mma.pct != null && (
          <>
            {" "}
            <span className="text-text-faint">·</span> <DeltaText className="num" d={h.yoy3mma} label="3‑mo YoY" />
            <Mark letters={m.yoy3} entries={entries} />
            {h.shift3 && (
              <span className="text-caution" title={h.shift3.note}>
                {" "}
                (calendar-shifted)
              </span>
            )}
          </>
        )}
        {lede.fastest && lede.weakest && (
          <>
            {" "}
            <span className="text-text-faint">· of the {lede.of} destinations, fastest on 3‑mo YoY</span> <span className="text-text-dim">{lede.fastest.label}</span>{" "}
            <DeltaText className="num" d={{ pct: lede.fastest.pct, why: null }} />
            <Mark letters={yoy3(lede.fastest.key)} entries={entries} /> <span className="text-text-faint">· slowest</span> <span className="text-text-dim">{lede.weakest.label}</span>{" "}
            <DeltaText className="num" d={{ pct: lede.weakest.pct, why: null }} />
            <Mark letters={yoy3(lede.weakest.key)} entries={entries} />
          </>
        )}
      </p>
      {record && (
        <p className="mt-0.5 text-label leading-snug text-text-dim">
          <Marked text={record} entries={entries} />
        </p>
      )}
      <EntryList entries={listed} className="mt-0.5" />
    </div>
  );
}

/**
 * The headline tiles. A tile whose main figure is a change that is not shown
 * is left out (the grid closes up); the quarter to date names its months
 * first, as a fact for the months published. Each figure that holds a
 * lettered entry carries its letter (`marks`, headlineMarks), a change
 * printed under its value as well as the value.
 */
function HeadlineTiles({ h, measure, marks: m, entries }: { h: Headline; measure: Measure; marks: HeadlineMarks; entries: EntryMark[] }) {
  const month = monthLabel(h.period);
  const priorYear = monthLabel(addMonths(h.period, -12));
  const qtd = monthsSoFarLabel(h.period, quarterLabel(h.period));
  const range = (from: Period, to: Period) => (from === to ? shortMonth(to) : `${shortMonth(from)}–${shortMonth(to)}`);
  const mk = (letters: string[]) => <Mark letters={letters} entries={entries} />;
  const tiles: React.ReactNode[] = [
    <Tile
      key="latest"
      label={`Latest month · ${month}`}
      value={
        <>
          {formatMeasure(h.value, measure)}
          {mk(m.value)}
        </>
      }
    >
      {h.mom.pct != null && (
        <p>
          <DeltaText d={h.mom} label="MoM" />
          {mk(m.mom)}
          <MomBand band={h.momBand} period={h.period} marks={{ min: m.bandMin, max: m.bandMax }} entries={entries} />
        </p>
      )}
    </Tile>,
  ];
  if (h.yoy.delta.pct != null) {
    tiles.push(
      <Tile
        key="yoy"
        label="YoY"
        value={
          <>
            <DeltaText d={h.yoy.delta} />
            {mk(m.yoy)}
          </>
        }
      >
        <p>
          against {formatMeasure(h.yoy.prior, measure)}
          {mk(m.yoyPrior)} in {priorYear}
        </p>
        {h.shift && (
          <p className="text-caution">
            Calendar-shifted: <ShiftNote note={h.shift.note} pair={h.pair} />
          </p>
        )}
      </Tile>,
    );
  }
  if (h.yoy3mma.pct != null) {
    tiles.push(
      <Tile
        key="yoy3"
        label="3-month YoY"
        value={
          <>
            <DeltaText d={h.yoy3mma} />
            {mk(m.yoy3)}
          </>
        }
      >
        <p>
          {range(addMonths(h.period, -2), h.period)} {h.period.slice(0, 4)} against the same months a year earlier
        </p>
        {h.shift3 && <p className="text-caution">Calendar-shifted: {h.shift3.note}</p>}
      </Tile>,
    );
  }
  if (h.qtd.delta.pct != null) {
    tiles.push(
      <Tile
        key="qtd"
        label="Quarter to date"
        value={
          <>
            <DeltaText d={h.qtd.delta} />
            {mk(m.qtd)}
          </>
        }
      >
        <p>
          <b className="font-semibold text-text-dim">{qtd.text}</b> · {formatMeasure(h.qtd.value, measure)}
          {mk(m.qtdValue)} vs {formatMeasure(h.qtd.prior, measure)}
          {mk(m.qtdPrior)} in {qtd.priorRange}
        </p>
        {h.qtd.shift && <p className="text-caution">Calendar-shifted: {h.qtd.shift.note}</p>}
      </Tile>,
    );
  }
  return (
    <>
      <div className={`grid grid-cols-2 gap-2 ${tiles.length >= 4 ? "lg:grid-cols-4" : tiles.length === 3 ? "lg:grid-cols-3" : ""}`}>{tiles}</div>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-label text-text-faint">
        {/* Each clause only when its figure is there: a formatter's "—" never reaches the face. */}
        {h.ytd.value != null && (
          <span>
            <b className="font-semibold text-text-dim">YTD</b> ({range(`${h.period.slice(0, 4)}-01`, h.period)}) <span className="num text-text">{formatMeasure(h.ytd.value, measure)}</span>
            {mk(m.ytdValue)}
            {h.ytd.delta.pct != null && (
              <>
                {" "}
                · <DeltaText d={h.ytd.delta} label="YoY" />
                {mk(m.ytd)}
                {h.ytd.shift && <span className="text-caution"> · calendar-shifted</span>}
              </>
            )}
          </span>
        )}
        {h.t12m.value != null && (
          <span>
            <b className="font-semibold text-text-dim">Trailing 12 months</b> <span className="num text-text">{formatMeasure(h.t12m.value, measure)}</span>
            {mk(m.t12mValue)}
            {h.t12m.delta.pct != null && (
              <>
                {" "}
                · <DeltaText d={h.t12m.delta} label="YoY" />
                {mk(m.t12m)}
              </>
            )}
          </span>
        )}
        {/* Tonnes only: a $/kg pooled over every cosmetics line moves mostly with product mix (unitValueOffered). */}
        {h.kg != null && (
          <span>
            <b className="font-semibold text-text-dim">{shortMonth(h.period)} volume</b> <span className="num">{formatTonnes(h.kg)}</span>
            {mk(m.value)}
          </span>
        )}
      </p>
    </>
  );
}

/** "2,040 figures stored: 2,009 for the new month, 31 changed on re-read" — the kinds only when they add up to the run's own count. */
function storedLine(inserted: number, by: StoredByKind | null): string {
  const n = (x: number) => x.toLocaleString("en-US");
  const head = `${n(inserted)} figure${inserted === 1 ? "" : "s"} stored`;
  if (!by || inserted === 0) return head;
  const parts = [`${n(by.newMonth)} for the new month`, `${n(by.changed)} changed on re-read`];
  if (by.earlier) parts.push(`${n(by.earlier)} first read for an earlier month`);
  return `${head}: ${parts.join(", ")}`;
}


/* ── footer ───────────────────────────────────────────────────────── */

/** The method, folded; the feed's run log only for maintainers (?maint=1). `listed`: the lettered entries, with where each was found. */
function Footer({ data, maint, listed }: { data: TradePayload; maint: boolean; listed: EntryMark[] }) {
  const run = maint && data.source === "banked" ? data.status.lastRun : null;
  return (
    <footer className="px-4 py-4 text-micro text-text-faint">
      <details>
        <summary className="cursor-pointer font-semibold uppercase tracking-wider text-text-faint hover:text-text-dim">Method</summary>
        <p className="mb-1 mt-2 font-semibold uppercase tracking-wider text-text-dim">Read with care</p>
        <ul className="list-disc space-y-0.5 pl-4">
          {EXPORT_GUARDRAILS.map((g) => (
            <li key={g}>{g}</li>
          ))}
        </ul>
        <p className="mt-3 max-w-[120ch]">
          <b className="font-medium text-text-dim">Source</b> Korea Customs Service (관세청) trade statistics via data.go.kr — item × country (15100475) and item × World (15101609). FOB US
          dollars and net kilograms. {RELEASE_CADENCE} {EARLIEST_HELD_NOTE} Cosmetics = the 33 HSK10 lines (the list of codes only) of the export basket of the Korea Cosmetic
          Industry Institute (KCII); in 2025 they summed to within about $1mn of the trade ministry’s (MOTIE) cosmetics export item (MTI 2273), our inference from the totals rather than a checked code
          list; home beauty devices (8543702020) are kept out of it. Quarterly, annual, YTD and trailing-12-month figures are summed from the monthly rows when you read them.
          No seasonal adjustment.
        </p>
        {listed.length > 0 && (
          <div className="mt-3 max-w-[120ch]">
            <b className="font-medium text-text-dim">Single-month entries</b> Shown as published, never adjusted; the board does not know why they are as they are.
            <ul className="mt-0.5 list-disc space-y-0.5 pl-4">
              {listed.map((e) => (
                <li key={e.id}>
                  {e.letter}: {e.text} Source: {e.source}.
                </li>
              ))}
            </ul>
          </div>
        )}
      </details>
      {run && (
        <p className="mt-2">
          <b className="font-medium text-text-dim">Feed</b> last run {kstStamp(run.ranAt)} · {run.status.replace(/_/g, " ")} · {run.ok} of {run.requested} calls answered
          {run.failed ? `, ${run.failed} failed` : ""} · {storedLine(run.inserted, data.lastRunStored ?? null)}
          {run.note ? ` · ${run.note}` : ""}
        </p>
      )}
      {run && run.failedKeys.length > 0 && (
        <details className="mt-1">
          <summary className="cursor-pointer text-text-dim">{run.failedKeys.length} calls did not answer on the last run</summary>
          <ul className="num mt-1 max-h-40 overflow-y-auto pl-4">
            {run.failedKeys.map((k) => (
              <li key={k}>{k}</li>
            ))}
          </ul>
        </details>
      )}
    </footer>
  );
}
