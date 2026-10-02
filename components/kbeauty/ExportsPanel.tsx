"use client";

import { useMemo, useState } from "react";
import { TradeError, useTrade, type TradePayload } from "@/lib/kbeauty/useTrade";
import { EXPORT_GUARDRAILS, EXPORTS_TAB_MONTHS, kstStamp, type BucketOrTotal, type TradeStatus, type View } from "@/lib/kbeauty/trade";
import type { BasisKey } from "@/lib/kbeauty/tradeCodes";
import { formatPerKg, formatTonnes, formatUsd } from "@/lib/kbeauty/tradeFormat";
import { addMonths, monthLabel, shortMonth, type Period } from "@/lib/kbeauty/tradePeriods";
import { coverageText, exportsLede, formatMeasure, headline, quarterLabel, type Headline, type Measure } from "@/lib/kbeauty/tradeView";
import { DeltaText, SectionHeader, Tile, Toggle } from "./ExportsBits";
import { ExportsBreadth } from "./ExportsBreadth";
import { ExportsDevices } from "./ExportsDevices";
import { ExportsGrid, type Pick } from "./ExportsGrid";
import { ExportsMixShift } from "./ExportsMixShift";
import { ExportsSeasonal } from "./ExportsSeasonal";
import { ExportsSeriesChart } from "./ExportsSeriesChart";
import { ExportsUnitValue } from "./ExportsUnitValue";

/**
 * Exports — Korean cosmetics exports by destination, monthly, from Korea
 * Customs (data.go.kr 15100475 × country, 15101609 World), folded server-side
 * by lib/kbeauty/trade.ts and read here through lib/kbeauty/tradeView.ts.
 *
 * The macro read the rest of the board lacks: the shelf tabs say which brands
 * chart on Amazon; this says how much left Korea, and for where.
 *
 * ONE FILTER ROW scopes the whole tab — basis (All cosmetics / HS 3304 / MFDS
 * basis), view (monthly / quarterly / annual) and measure (USD / $ per kg) —
 * and every panel re-reads the same monthly rows at read time, so a toggle
 * never refetches and a quarter is always the sum of its months.
 *
 * STATES, never collapsed into one another: loading; a failed load (caution —
 * not an empty feed); a store not set up; a feed not connected yet (neutral:
 * a known configuration state; a development build also lists what turns it
 * on); nothing banked yet;
 * and the board, whose header says whether the newest month is current, not
 * yet published by Korea Customs, or failed to fetch. The dev-only synthetic
 * fixture renders under a sticky "Sample data — not real figures" banner that
 * cannot scroll out of view.
 *
 * SECTION ORDER — the reading order: World → is it broad → who added it →
 * the grid → kilograms or dollars per kilogram → the seasonal, mix and device
 * views → the method, folded. Breadth and concentration and Volume and unit
 * value (Release 2) read the same cube under their own fixed windows.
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

const MEASURE_OPTIONS: { key: Measure; label: string; title: string }[] = [
  { key: "usd", label: "USD", title: "Value, FOB US dollars" },
  { key: "perKg", label: "$ per kg", title: "Unit value: dollars ÷ net kilograms over the same period. It moves with the product mix as much as with price." },
];

export function ExportsPanel() {
  // The whole bank (from 2016-09), so the breadth count runs from its first
  // reading in Nov 2017; the Overview keeps the default window and reads the
  // identical latest month.
  const q = useTrade(EXPORTS_TAB_MONTHS);
  const notProvisioned = q.isError && q.error instanceof TradeError && q.error.kind === "not_provisioned";

  return (
    <div className="relative flex h-full flex-col overflow-y-auto">
      {q.isPending ? (
        <p className="px-4 py-6 text-xs text-text-dim">Loading the export series…</p>
      ) : notProvisioned ? (
        <div className="px-4 py-6">
          <p className="text-sm font-semibold text-text">Trade store not provisioned</p>
          <p className="mt-1 max-w-[80ch] text-data text-caution">
            {SHOW_SETUP ? (
              <>
                A data.go.kr key is set but the trade tables are not — a configuration state, not an empty feed. Run <code className="num">scripts/kbeauty-trade.sql</code> in Supabase, then reload.
              </>
            ) : (
              "The export store is not set up yet — a configuration state, not an empty feed."
            )}
          </p>
          {SHOW_SETUP && <p className="mt-1 max-w-[80ch] text-label text-text-faint">{q.error.message}</p>}
        </div>
      ) : q.isError ? (
        <div className="px-4 py-6">
          <p className="text-sm font-semibold text-text">Couldn’t load the export series</p>
          <p className="mt-1 max-w-[80ch] text-data text-caution">A failed load, not an empty feed — nothing is shown because nothing could be read.</p>
          <p className="mt-1 max-w-[80ch] text-label text-text-faint">{q.error.message}</p>
        </div>
      ) : q.data.periods.length === 0 ? (
        <FeedNotReady data={q.data} />
      ) : (
        <Board data={q.data} />
      )}
    </div>
  );
}

/* ── no data yet ──────────────────────────────────────────────────── */

function FeedNotReady({ data }: { data: TradePayload }) {
  const s = data.status;
  const failed = s.state === "fetch_failed";
  return (
    <div className="max-w-[90ch] px-4 py-6">
      <p className="text-sm font-semibold text-text">{s.message}</p>
      {failed && <p className="mt-1 text-data text-caution">A failed fetch, not an empty market — no figure is shown because none was read.</p>}
      <p className="mt-2 text-data text-text-dim">
        When connected, this tab shows Korean cosmetics exports by destination from Korea Customs — monthly, FOB US dollars and net kilograms — for World, ten destinations and
        Rest of world, split into Skincare, Functional &amp; sun care, Makeup, Sheet masks and Other cosmetics, with home beauty devices on a panel of their own. Nothing on it is
        estimated or filled in the meantime.
      </p>
      {s.state === "not_connected" && !SHOW_SETUP && (
        <p className="mt-2 text-data text-text-dim">Figures will appear once the Korea Customs feed is connected and its history has been loaded.</p>
      )}
      {s.state === "not_connected" && SHOW_SETUP && (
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
          {/* A not-configured run's note names the missing env variable —
              operator detail, kept off the public site. */}
          {s.lastRun.note && (SHOW_SETUP || s.lastRun.status !== "not_configured") ? ` · ${s.lastRun.note}` : ""}
        </p>
      )}
    </div>
  );
}

/* ── the board ────────────────────────────────────────────────────── */

function Board({ data }: { data: TradePayload }) {
  const [basis, setBasis] = useState<BasisKey>("all");
  const [view, setView] = useState<View>("monthly");
  const [measure, setMeasure] = useState<Measure>("usd");
  const [picked, setPicked] = useState<Pick | null>(null);
  const cube = data.bases[basis];
  const periods = data.periods;
  const world = cube.series.WORLD.total!;
  const h = useMemo(() => headline(world, periods, measure), [world, periods, measure]);
  const lede = useMemo(() => exportsLede(cube, periods, data.destinations), [cube, periods, data.destinations]);
  // A picked cell survives a basis change only if that basis has the bucket.
  const pickedSeries = picked ? cube.series[picked.dest]?.[picked.bucket] : undefined;
  const pickedLabel = picked ? `${data.destinations.find((d) => d.key === picked.dest)?.label ?? picked.dest} · ${bucketLabel(cube, picked.bucket)}` : "";

  return (
    <>
      {data.banner && <SampleBanner text={data.banner} />}
      <StatusStrip status={data.status} />

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-border px-4 py-2">
        <Toggle<BasisKey>
          label="Basis"
          value={basis}
          onChange={setBasis}
          options={(["all", "hs3304", "mfds"] as BasisKey[]).map((k) => ({ key: k, label: data.bases[k].label, title: data.bases[k].note }))}
        />
        <Toggle<View> label="View" value={view} onChange={setView} options={VIEW_OPTIONS} />
        <Toggle<Measure> label="Value" value={measure} onChange={setMeasure} options={MEASURE_OPTIONS} />
      </div>
      <p className="border-b border-border px-4 py-1.5 text-label text-text-faint">
        {cube.inferred && <span className="mr-1.5 rounded border border-dashed border-border-strong px-1 text-micro font-semibold uppercase tracking-wider text-text-dim">inferred mapping</span>}
        <b className="font-semibold text-text-dim">{cube.label}:</b> {cube.note}
        {measure === "perKg" && " Unit value is dollars ÷ net kilograms over the period — it moves with the product mix as much as with price."}
      </p>

      {lede && <LedeBar lede={lede} basisLabel={cube.label} />}

      <section className="border-b border-border px-4 pb-4 pt-4">
        {h ? <HeadlineTiles h={h} measure={measure} /> : <p className="text-data text-text-dim">No complete month of World exports on this basis yet.</p>}
        <div className="mt-4">
          <SectionHeader title={`World · ${cube.label} · ${view}${view === "monthly" ? ", last 36 months" : ""}`}>
            {view === "monthly"
              ? "Raw MoM is mostly seasonality; read the 3-month line and the YoY strip."
              : `Each ${view === "quarterly" ? "quarter" : "year"} is summed from its months when you read it; the one in progress is marked, not drawn short.`}
          </SectionHeader>
          <ExportsSeriesChart series={world} periods={periods} view={view} measure={measure} label={`World, ${cube.label}`} barsHeight={170} />
        </div>
      </section>

      <ExportsBreadth cube={cube} periods={periods} />

      <section className="border-b border-border px-4 pb-4 pt-4">
        <SectionHeader title="Destination × category" />
        <ExportsGrid cube={cube} periods={periods} view={view} measure={measure} destinations={data.destinations} picked={picked} onPick={setPicked} />
        {picked && pickedSeries && (
          <div className="mt-3 rounded-lg border border-border bg-panel p-3">
            <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
              <b className="text-data font-semibold text-text">{pickedLabel}</b>
              <button type="button" onClick={() => setPicked(null)} className="rounded border border-border px-2 py-0.5 text-label uppercase tracking-wider text-text-faint hover:text-text-dim">
                Close
              </button>
            </div>
            <ExportsSeriesChart series={pickedSeries} periods={periods} view={view} measure={measure} label={pickedLabel} barsHeight={130} />
          </div>
        )}
      </section>

      <ExportsUnitValue cube={cube} periods={periods} />

      <section className="border-b border-border px-4 pb-4 pt-4">
        <SectionHeader title={`Seasonal overlay · World · ${cube.label}`}>Each year January to December; this year in the text colour, earlier years fading with age.</SectionHeader>
        <div className="max-w-[1100px]">
          <ExportsSeasonal series={world} periods={periods} measure={measure} label={`World, ${cube.label}`} />
        </div>
      </section>

      <section className="border-b border-border px-4 pb-4 pt-4">
        <SectionHeader title={`Mix shift · share of World · ${cube.label}`}>
          Trailing-12-month share of World exports by value. Small multiples each start at zero on their own scale; the change is against the twelve months a year earlier.
        </SectionHeader>
        <ExportsMixShift cube={cube} periods={periods} destinations={data.destinations} />
      </section>

      <ExportsDevices devices={data.devices} periods={periods} view={view} measure={measure} />

      <Footer data={data} />
    </>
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
 * The feed's freshness in one line. "Not yet published" is the normal state
 * between the 1st and ~15th and is neutral; a failed or partial fetch, a
 * month nobody has checked, or a key that went missing is a caution.
 */
function StatusStrip({ status }: { status: TradeStatus }) {
  const warn = status.state === "fetch_failed" || status.state === "partial" || status.state === "stale" || status.state === "not_connected";
  const showMessage = status.state !== "current" && status.state !== "fixture";
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-border px-4 py-2">
      <span className="text-label uppercase tracking-wider text-text-dim">{status.header}</span>
      {showMessage && <span className={`text-label ${warn ? "text-caution" : "text-text-dim"}`}>{status.message}</span>}
      {status.lastRun && status.state !== "fixture" && (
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
 * two lost Chuseok working days must not travel without it.
 */
function LedeBar({ lede, basisLabel }: { lede: NonNullable<ReturnType<typeof exportsLede>>; basisLabel: string }) {
  const h = lede.world;
  return (
    <div className="border-b border-border bg-panel-2/40 px-4 py-2">
      <p className="text-xs leading-snug text-text">
        <b className="font-semibold">{monthLabel(lede.period)}</b> <span className="text-text-dim">{basisLabel}</span> <b className="num font-semibold">{formatUsd(h.usd)}</b>{" "}
        <span className="text-text-faint">·</span> <DeltaText className="num" d={h.yoy.delta} label="YoY" />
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
        )}{" "}
        <span className="text-text-faint">·</span> <DeltaText className="num" d={h.yoy3mma} label="3‑mo YoY" />
        {h.shift3 && (
          <span className="text-caution" title={h.shift3.note}>
            {" "}
            (calendar-shifted)
          </span>
        )}
        {lede.fastest && lede.weakest && (
          <>
            {" "}
            <span className="text-text-faint">· fastest on 3‑mo YoY</span> <span className="text-text-dim">{lede.fastest.label}</span> <DeltaText className="num" d={{ pct: lede.fastest.pct, why: null }} />{" "}
            <span className="text-text-faint">· slowest</span> <span className="text-text-dim">{lede.weakest.label}</span> <DeltaText className="num" d={{ pct: lede.weakest.pct, why: null }} />
          </>
        )}
      </p>
      {lede.withheld.length > 0 && (
        <p className="mt-0.5 text-label text-caution">
          Withheld for {shortMonth(lede.period)}:{" "}
          {lede.withheld.map((w) => `${w.label}${w.missing ? ` (${coverageText(w.missing)})` : w.note ? " (datasets disagree)" : ""}`).join(", ")} — a total with a member unread is not shown.
        </p>
      )}
    </div>
  );
}

function HeadlineTiles({ h, measure }: { h: Headline; measure: Measure }) {
  const month = monthLabel(h.period);
  const priorYear = monthLabel(addMonths(h.period, -12));
  const qStart = addMonths(h.period, -(h.qtd.months - 1));
  const range = (from: Period, to: Period) => (from === to ? shortMonth(to) : `${shortMonth(from)}–${shortMonth(to)}`);
  return (
    <>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Tile label={`Latest month · ${month}`} value={formatMeasure(h.value, measure)}>
          <p>
            <DeltaText d={h.mom} label="MoM" />
            {h.momBand && (
              <span className="num">
                {" "}
                · {shortMonth(h.period)}’s MoM over the prior {h.momBand.n} years: {pctRange(h.momBand.min, h.momBand.max)}
              </span>
            )}
          </p>
          {h.revised && <p className="text-caution">Revised {pctSigned(h.revised.pct)} since first banked ({formatUsd(h.revised.first)}).</p>}
          {h.withheldAfter && (
            <p className="text-caution">
              {monthLabel(h.withheldAfter.period)} withheld{h.withheldAfter.missing ? ` — ${coverageText(h.withheldAfter.missing)}` : h.withheldAfter.note ? ` — ${h.withheldAfter.note}` : ""}.
            </p>
          )}
        </Tile>
        <Tile label="YoY" value={<DeltaText d={h.yoy.delta} />}>
          <p>
            against {formatMeasure(h.yoy.prior, measure)} in {priorYear}
          </p>
          {h.shift && (
            <p className="text-caution">
              Calendar-shifted: {h.shift.note}
              {h.pair && (h.pair.pct != null ? <> Combined: <DeltaText d={h.pair} /></> : " Combined YoY once both months are out.")}
            </p>
          )}
        </Tile>
        <Tile label="3-month YoY" value={<DeltaText d={h.yoy3mma} />}>
          <p>
            {range(addMonths(h.period, -2), h.period)} {h.period.slice(0, 4)} against the same months a year earlier
          </p>
          {h.shift3 && <p className="text-caution">Calendar-shifted: {h.shift3.note}</p>}
        </Tile>
        <Tile label={`Quarter to date · ${quarterLabel(h.period)}`} value={<DeltaText d={h.qtd.delta} />}>
          <p>
            <b className="font-semibold text-text-dim">
              {h.qtd.months} of 3 months
            </b>{" "}
            ({range(qStart, h.period)}) · {formatMeasure(h.qtd.value, measure)} vs {formatMeasure(h.qtd.prior, measure)}
          </p>
          {h.qtd.shift && <p className="text-caution">Calendar-shifted: {h.qtd.shift.note}</p>}
        </Tile>
      </div>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-label text-text-faint">
        <span>
          <b className="font-semibold text-text-dim">YTD</b> ({range(`${h.period.slice(0, 4)}-01`, h.period)}) <span className="num text-text">{formatMeasure(h.ytd.value, measure)}</span> · <DeltaText d={h.ytd.delta} label="YoY" />
          {h.ytd.shift && <span className="text-caution"> · calendar-shifted</span>}
        </span>
        <span>
          <b className="font-semibold text-text-dim">Trailing 12 months</b> <span className="num text-text">{formatMeasure(h.t12m.value, measure)}</span> · <DeltaText d={h.t12m.delta} label="YoY" />
        </span>
        <span>
          <b className="font-semibold text-text-dim">{shortMonth(h.period)} volume</b>{" "}
          <span className="num">
            {formatTonnes(h.kg)} · {measure === "usd" ? formatPerKg(h.perKg) : formatUsd(h.usd)}
          </span>
        </span>
      </p>
    </>
  );
}

const pctSigned = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x * 100).toFixed(1)}%`;
const pctRange = (a: number, b: number) => `${pctSigned(a)} to ${pctSigned(b)}`;

/* ── footer ───────────────────────────────────────────────────────── */

function Footer({ data }: { data: TradePayload }) {
  const run = data.status.lastRun;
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
          dollars and net kilograms, confirmed monthly figures released around the 15th of the following month. Cosmetics = the 33 HSK10 lines of KCII’s export basket (the list of codes
          only); in 2025 they summed to within about $1mn of MOTIE’s cosmetics item (MTI 2273), our inference from the totals rather than a checked code list; home beauty devices
          (8543702020) are kept out of it. Quarterly, annual, YTD and trailing-12-month figures are summed from the monthly rows when you read them. No seasonal adjustment. A revision
          within the 13 months re-read each cycle is kept as a new vintage (R marks one above 1%); older months are not re-read. For months loaded by the initial backfill, the
          comparison starts from that read, not KCS’s first release.
        </p>
      </details>
      {run && data.source === "banked" && (
        <p className="mt-2">
          <b className="font-medium text-text-dim">Feed</b> last run {kstStamp(run.ranAt)} · {run.status.replace(/_/g, " ")} · {run.ok} of {run.requested} calls answered
          {run.failed ? `, ${run.failed} failed` : ""} · {run.inserted} rows banked{run.note ? ` · ${run.note}` : ""}
        </p>
      )}
      {run && data.source === "banked" && run.failedKeys.length > 0 && (
        <details className="mt-1">
          <summary className="cursor-pointer text-caution">{run.failedKeys.length} calls did not answer on the last run</summary>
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
