"use client";

import { Fragment, createContext, useContext, useId, useMemo, useState } from "react";
import { useCompanies, type CompaniesPayload } from "@/lib/kbeauty/useCompanies";
import type { CompanyEntry, LineFold } from "@/lib/kbeauty/companyFold";
import { SMALL_LINE_LABEL } from "@/lib/kbeauty/companyRules";
import {
  COMPANIES_IDENTITY,
  COMPANIES_LEDE,
  KIND_LABEL,
  comparedGrowthLabel,
  contributionTotals,
  excess,
  fxText,
  krwMn,
  marketCell,
  marketCellOf,
  mixBar,
  mixLegend,
  odmNote,
  pct,
  pp,
  ppNum,
  historyLinkText,
  readsAs,
  rowModel,
  tabHasCaution,
  concentrationRows,
  nowcastCellOf,
  mixCell,
  sparkGeometry,
  usdMn,
  type MarketCell,
  type MixBar as MixBarModel,
  type RowCaution,
  type RowModel,
} from "@/lib/kbeauty/companiesView";
import { niceDate } from "@/lib/kbeauty/equityIndex";
import { keepTogetherIn } from "@/lib/kbeauty/keepTogether";
import { MOVEMENT_TONE, moveText, TICKER_CHIP } from "@/lib/kbeauty/signal";
import { BASES } from "@/lib/kbeauty/tradeCodes";
import { monthLabel } from "@/lib/kbeauty/tradePeriods";
import { COMPANIES_VIEWS, isHistoryCompany, type CompaniesView, type HistoryCompanyId } from "@/lib/kbeauty/boardTabs";
import { CompanyConcentration } from "./CompanyConcentration";
import { CompanyShelf } from "./CompanyShelf";
import { CompanyName } from "./ReferenceLinks";
import { CompanyHistoryView } from "./CompanyHistoryView";
import { Fold } from "./SignalBits";
import type { LinkProps } from "./links";
import { COMPANIES_UNAVAILABLE } from "@/lib/kbeauty/unavailable";
import { companiesEntries, filedMarks, nowcastMarks } from "@/lib/kbeauty/companyEntries";
import type { EntryMark } from "@/lib/kbeauty/tradeNotes";
import { EntryList, Mark, Marked } from "./EntryMarks";

/**
 * Companies — each of the 14 core listed names read two ways, side by side:
 *
 *  · its REVENUE against its MARKETS — compared revenue growth = market
 *    growth at its mix + outgrowth (the driver framing agreed 2026-10-01),
 *    where "compared revenue" is the lines with an export comparator (an
 *    ODM's Korea entity), never relabelled as the company's total, and
 *    "market" is Korea Customs exports in the company's own categories to
 *    the regions that revenue comes from, weighted by its disclosed mix;
 *  · its SHARE PRICE against ITS OWN exchange index — .KS against KOSPI, .KQ
 *    against KOSDAQ — never a basket average.
 *
 * The arithmetic is the data layer's (lib/kbeauty/companyFold.ts, served by
 * /api/kbeauty/companies); what each cell says, and whether it is amber, is
 * lib/kbeauty/companiesView.ts, pinned by its tests. This file only lays it
 * out.
 *
 * LAYOUT. A compact table from `lg`, one row per company, that expands into
 * a driver card; below `lg` the same rows become cards (a phone at 375px
 * cannot hold eight columns, and a sideways-scrolling table hides the
 * comparison it exists to show). Both are rendered from one row model.
 *
 * HUE, as everywhere on the board: blue for the ticker (you can buy it),
 * green/red for the DIFFERENCES (outgrowth, excess return — through
 * `moveText`, so a 0.0 never lights up), amber only for a caution about a
 * complete figure (a comparison on composites alone, a share-price line drawn
 * from a ±30% break). A figure whose inputs are incomplete is left out — a
 * blank cell — and the Reference says which and why. The sparkline and the mix
 * bar are neutral: the stock is the text colour, its index a dashed grey,
 * regions a lightness ramp of one grey — a region has no hue of its own.
 * Interface state (an expanded row) keeps accent-2.
 *
 * NO SCORE AND NO RANKING. Rows stay in the declared order (brand owners,
 * the distributor, the conglomerates, the ODMs) rather than sorted by
 * outgrowth: a sort is a league table, and a league table is a verdict.
 *
 * LETTERED ENTRIES. A quarter not yet filed whose months hold a declared
 * single-month entry inside Rest of world (payload `entries`; the Aug 2026
 * entry to Canada, c) carries its letter after its figure and after each
 * line's market that reads World or Rest of world (lib/kbeauty/
 * companyEntries.ts), as the Exports tab letters the same months; the words
 * are listed once, under the legend. Shown as published, never adjusted.
 *
 * TWO VIEWS, one tab (the Shelf pattern, boardTabs.COMPANIES_VIEWS): Latest
 * period (this file) and the 10-year view (CompanyHistoryView.tsx), each a
 * link to its own address; the 10-year view has one address per company.
 */

const BUCKET_LABEL = new Map(BASES.all.buckets.map((b) => [b.key, b.label]));

/** A difference in pp, coloured by direction (flat when it rounds to 0.0). */
function PpText({ v, className = "", bare = false }: { v: number | null | undefined; className?: string; bare?: boolean }) {
  return <span className={`num ${moveText(v == null ? null : v / 100)} ${className}`}>{bare ? ppNum(v) : pp(v)}</span>;
}

function CautionChip({ c }: { c: RowCaution }) {
  return (
    <span title={c.title} className="inline-block whitespace-nowrap rounded border border-caution-mark bg-caution-tint px-1 text-micro font-semibold text-caution">
      {c.label}
    </span>
  );
}

export function CompaniesPanel({
  view,
  company,
  viewLink,
  companyLink,
  onSelect,
}: {
  view: CompaniesView;
  company: HistoryCompanyId;
  viewLink: (v: CompaniesView) => LinkProps;
  companyLink: (id: HistoryCompanyId) => LinkProps;
  onSelect?: (symbol: string) => void;
}) {
  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-4 py-1.5">
        <nav aria-label="Companies view" className="flex flex-wrap gap-1">
          {COMPANIES_VIEWS.map((v) => (
            <a
              key={v.id}
              {...viewLink(v.id)}
              title={v.title}
              aria-current={view === v.id ? "page" : undefined}
              className={`rounded border px-2 py-0.5 text-label uppercase tracking-wider transition-colors focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent-2 ${
                view === v.id ? "border-accent-2/50 bg-panel-2 text-text" : "border-border text-text-faint hover:text-text-dim"
              }`}
            >
              {v.label}
            </a>
          ))}
        </nav>
        <span className="ml-auto hidden shrink-0 whitespace-nowrap text-label uppercase tracking-wider text-text-faint sm:inline">
          {view === "latest" ? "14 names · latest disclosed period" : "4 names · quarter by quarter · Korea Customs, FOB USD"}
        </span>
      </div>
      <div className="min-h-0 flex-1">
        {view === "latest" ? <LatestPeriod companyLink={companyLink} onSelect={onSelect} /> : <CompanyHistoryView company={company} companyLink={companyLink} onSelect={onSelect} />}
      </div>
    </div>
  );
}

function LatestPeriod({ companyLink, onSelect }: { companyLink: (id: HistoryCompanyId) => LinkProps; onSelect?: (symbol: string) => void }) {
  const q = useCompanies();
  return (
    <div className="relative h-full overflow-y-auto">
      <header className="border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold text-text">Companies</h2>
        <p className="mt-1 text-data font-semibold text-text">{COMPANIES_IDENTITY}</p>
        <p className="mt-1 max-w-[110ch] text-label leading-snug text-text-dim">
          {COMPANIES_LEDE} Each share price is set against its own exchange index: KOSPI for .KS tickers, KOSDAQ for .KQ. Numbers, not verdicts; there is no score.
        </p>
      </header>
      {q.isPending ? (
        <p className="px-4 py-6 text-xs text-text-dim">Reading 14 companies’ filings, Korea Customs exports and daily closes…</p>
      ) : q.isError ? (
        <p className="px-4 py-6 text-data text-text-dim">{COMPANIES_UNAVAILABLE}</p>
      ) : (
        <Loaded data={q.data} companyLink={companyLink} onSelect={onSelect} />
      )}
    </div>
  );
}


function Loaded({ data, companyLink, onSelect }: { data: CompaniesPayload; companyLink: (id: HistoryCompanyId) => LinkProps; onSelect?: (symbol: string) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (id: string) => setOpen((o) => (o === id ? null : id));
  const rows = useMemo(() => data.companies.map((e) => ({ e, row: rowModel(e), bar: mixBar(e.fold) })), [data]);
  const sparkDates = data.prices.spark?.dates ?? [];
  // Fixture numbers are not facts: a body that would sit under the sample
  // banner is left out (the fixture never reaches a deployed build).
  if (data.exports.banner) return <p className="px-4 py-6 text-data text-text-dim">{COMPANIES_UNAVAILABLE}</p>;
  return (
    // A payload cached before `entries` existed has none: nothing is lettered or listed.
    <EntriesContext.Provider value={data.entries ?? []}>
      <StatusStrip data={data} />
      <Legend data={data} />
      {/* A lettered entry a quarter not yet filed holds (companyEntries.ts), listed once. */}
      <EntryList entries={companiesEntries(data.companies, data.entries)} className="px-4 pb-2" />

      {/* lg and up: the table. */}
      <div className="hidden px-4 pb-4 lg:block">
        <table className="w-full border-collapse text-left">
          <caption className="sr-only">Companies: compared revenue growth against its market’s growth, and each share price against its own index</caption>
          <colgroup span={3} />
          <colgroup span={3} />
          <colgroup span={1} />
          <thead>
            {/* The two clocks on one row: what the last filing compared, and the quarter it has not filed yet. */}
            <tr className="text-micro font-semibold uppercase tracking-wider text-text-faint">
              <td colSpan={3} />
              <th scope="colgroup" colSpan={3} className="pr-3 pt-2 font-semibold">
                <span className="block border-b border-border-strong pb-0.5 text-center">Last filing</span>
              </th>
              <th scope="colgroup" className="pt-2 font-semibold">
                <span className="block border-b border-border-strong pb-0.5">Not yet filed</span>
              </th>
            </tr>
            <tr className="border-b border-border align-bottom text-micro font-semibold uppercase tracking-wider text-text-faint">
              <th scope="col" className="py-2 pr-3 font-semibold">Company</th>
              <th scope="col" className="py-2 pr-3 font-semibold">
                Share price vs its index
                <span className="block font-normal normal-case tracking-normal">1Y line · excess vs index</span>
              </th>
              <th scope="col" className="py-2 pr-3 font-semibold">
                Revenue mix
                <span className="block font-normal normal-case tracking-normal">latest disclosed period</span>
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-semibold" title="Growth of the revenue lines with an export comparator (an ODM's Korea entity), not total revenue. Total revenue growth is the faint last line.">
                Compared revenue growth
                <span className="block font-normal normal-case tracking-normal">USD, YoY · its period · share of revenue</span>
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-semibold">
                Market growth
                <span className="block font-normal normal-case tracking-normal">at its mix, or its one comparator · exports, same months</span>
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-semibold">
                Outgrowth
                <span className="block font-normal normal-case tracking-normal">difference, pp</span>
              </th>
              <th scope="col" className="py-2 font-semibold">
                Quarter not yet filed
                <span className="block font-normal normal-case tracking-normal">its markets, YoY</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ e, row, bar }) => (
              <TableRows key={e.companyId} e={e} row={row} bar={bar} dates={sparkDates} open={open === e.companyId} toggle={() => toggle(e.companyId)} onSelect={onSelect} data={data} companyLink={companyLink} />
            ))}
          </tbody>
        </table>
      </div>

      {/* Below lg: the same rows as cards. */}
      <div className="space-y-3 px-3 pb-4 sm:px-4 lg:hidden">
        {rows.map(({ e, row, bar }) => (
          <CompanyCard key={e.companyId} e={e} row={row} bar={bar} dates={sparkDates} open={open === e.companyId} toggle={() => toggle(e.companyId)} onSelect={onSelect} data={data} companyLink={companyLink} />
        ))}
      </div>

      <Method data={data} />
    </EntriesContext.Provider>
  );
}

/* ── status and legend ──────────────────────────────────────────────── */

/**
 * The as-of line for each of the three clocks the tab joins: the filing
 * periods, the board month the exports run through, the price close. Facts
 * only — a clock that was not read is left out of the line.
 */
function StatusStrip({ data }: { data: CompaniesPayload }) {
  const periods = new Map<string, string[]>();
  for (const c of data.companies) {
    const k = `${c.fold.current.label} vs ${c.fold.prior.label}`;
    periods.set(k, [...(periods.get(k) ?? []), c.fold.name]);
  }
  const [main, ...others] = [...periods].sort((a, b) => b[1].length - a[1].length);
  return (
    <section className="border-b border-border px-4 py-2 text-label text-text-faint">
      <p className="flex flex-wrap gap-x-4 gap-y-0.5">
        <span>
          Filings: <span className="text-text-dim">{main?.[0]}</span>
          {others.map(([k, names]) => (
            <span key={k}>
              {" "}
              (<span className="text-text-dim">{k}</span> for {names.join(", ")})
            </span>
          ))}
        </span>
        {data.exports.latestBanked && (
          <span>
            Exports through <span className="num text-text-dim">{monthLabel(data.exports.latestBanked)}</span> · Korea Customs, FOB USD
          </span>
        )}
        {data.prices.asOf && (
          <span>
            Prices: <span className="num text-text-dim">{niceDate(data.prices.asOf)} close</span>
          </span>
        )}
        <span>USD at each period’s average USD/KRW</span>
      </p>
    </section>
  );
}

function Legend({ data }: { data: CompaniesPayload }) {
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 px-4 py-2 text-micro text-text-faint">
      <span>
        <i className="mr-1 inline-block h-0.5 w-3 bg-text align-middle" />
        stock <i className="mx-1 inline-block w-3 border-t border-dashed border-faint-mark align-middle" />
        its index, both 100 on {data.prices.spark ? niceDate(data.prices.spark.from) : "the 1Y start"}
      </span>
      <span>
        <i className="mr-1 inline-block size-2.5 align-middle" style={{ background: "color-mix(in srgb, var(--text) 60%, transparent)" }} />
        compared <i className="ml-1.5 mr-1 inline-block size-2.5 border border-faint-mark align-middle" />
        not compared (domestic, overseas plants, no export region)
      </span>
      <span>
        <span className={MOVEMENT_TONE.up.text}>green</span> / <span className={MOVEMENT_TONE.down.text}>red</span>: direction of a difference
        {tabHasCaution(data.companies) && (
          <>
            {" · "}
            <span className="text-caution">amber</span>: a caution about the figure beside it
          </>
        )}
      </span>
    </p>
  );
}

/* ── the table ──────────────────────────────────────────────────────── */

interface RowProps {
  e: CompanyEntry;
  row: RowModel;
  bar: MixBarModel;
  dates: string[];
  open: boolean;
  toggle: () => void;
  onSelect?: (symbol: string) => void;
  data: CompaniesPayload;
  companyLink: (id: HistoryCompanyId) => LinkProps;
}

function TickerChip({ e, onSelect }: { e: CompanyEntry; onSelect?: (symbol: string) => void }) {
  return (
    <button
      type="button"
      onClick={(ev) => {
        ev.stopPropagation();
        onSelect?.(e.record.ticker);
      }}
      title={`Open the ${e.record.ticker} chart`}
      className={`num rounded border px-1 text-label font-semibold hover:underline ${TICKER_CHIP}`}
    >
      {e.record.ticker}
    </button>
  );
}

function NameBlock({ e, row, onSelect, open, toggle, controls }: { e: CompanyEntry; row: RowModel; onSelect?: (symbol: string) => void; open: boolean; toggle: () => void; controls: string }) {
  return (
    <div className="min-w-0">
      <div className="flex items-baseline gap-1.5">
        <button
          type="button"
          onClick={(ev) => {
            ev.stopPropagation();
            toggle();
          }}
          aria-expanded={open}
          aria-controls={controls}
          title={open ? "Hide the driver card" : "Show the driver card"}
          className="shrink-0 rounded px-0.5 text-label text-text-dim transition-colors hover:text-accent-2 focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent-2"
        >
          <span aria-hidden className={`inline-block transition-transform ${open ? "rotate-90" : ""}`}>
            ▸
          </span>
          <span className="sr-only">{open ? "Hide" : "Show"} drivers for {e.fold.name}</span>
        </button>
        <CompanyName id={e.companyId} className="truncate text-data font-semibold text-text">
          {e.fold.name}
        </CompanyName>
      </div>
      <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 pl-4">
        <TickerChip e={e} onSelect={onSelect} />
        <span className="text-micro text-text-faint">vs {e.stock.benchmark.label}</span>
        <span className="text-micro text-text-faint">· {KIND_LABEL[e.record.kind]}</span>
      </div>
      {row.cautions.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1 pl-4">
          {row.cautions.map((c) => (
            <CautionChip key={c.label} c={c} />
          ))}
        </div>
      )}
    </div>
  );
}

function TableRows(p: RowProps) {
  const { e, row, bar, open, toggle } = p;
  const id = useId();
  const g = row.companyGrowth;
  return (
    <>
      <tr
        onClick={toggle}
        className={`cursor-pointer border-b border-border align-top transition-colors hover:bg-panel-2/50 ${open ? "bg-panel-2/40 shadow-[inset_2px_0_0_0_var(--accent-2)]" : ""}`}
      >
        <td className="w-[15rem] py-2 pr-3">
          <NameBlock e={e} row={row} onSelect={p.onSelect} open={open} toggle={toggle} controls={id} />
        </td>
        <td className="w-[13.5rem] py-2 pr-3">
          <StockCell e={e} dates={p.dates} />
        </td>
        <td className="min-w-[13rem] py-2 pr-3">
          <MixBarView bar={bar} compact />
        </td>
        <td className="w-[9.5rem] py-2 pr-3 text-right">
          <GrowthCell g={g} />
        </td>
        <td className="w-[9rem] py-2 pr-3 text-right">
          <MixValue row={row} e={e} />
        </td>
        <td className="w-[6.5rem] py-2 pr-3 text-right">
          <OutgrowthValue row={row} e={e} />
        </td>
        <td className="w-[12rem] py-2">
          <NowcastValue row={row} e={e} />
        </td>
      </tr>
      {open && (
        <tr className="border-b border-border bg-panel-2/20 shadow-[inset_2px_0_0_0_var(--accent-2)]">
          <td colSpan={7} id={id} className="px-4 py-3">
            <DriverCard e={e} data={p.data} companyLink={p.companyLink} wide />
          </td>
        </tr>
      )}
    </>
  );
}

/**
 * Compared revenue growth, the periods it compares, its scope, and the
 * filing's total growth faint beneath — never the total in its place. A figure
 * that is not complete is left out; the period shows beside any figure shown.
 */
function GrowthCell({ g }: { g: RowModel["companyGrowth"] }) {
  return (
    <div title={g.basis}>
      {g.usd != null && <span className="num text-data font-semibold text-text">{pct(g.usd)}</span>}
      {g.usd != null && g.krw != null && <span className="num block text-micro text-text-faint">KRW {pct(g.krw)}</span>}
      {/* The period on a line of its own, never broken: it is what makes a mixed column (2Q26 beside H1 2026) readable. */}
      {(g.usd != null || g.total != null) && <span className="block whitespace-nowrap text-micro leading-tight text-text-dim">{g.period}</span>}
      {g.scope && <span className="block text-micro leading-tight text-text-faint">{g.scope}</span>}
      {g.total != null && <span className="num block text-micro leading-tight text-text-faint">total {pct(g.total)}</span>}
    </div>
  );
}

/** "+39.1% · at 2Q25 mix" — only when every term is complete. */
function MixValue({ row, e }: { row: RowModel; e: CompanyEntry }) {
  const m = row.mix;
  if (m.state !== "ok" || m.marketGrowth == null) return null;
  return (
    <div title={m.title || undefined}>
      <span className="num text-data font-semibold text-text">{pct(m.marketGrowth)}</span>
      <FiledMark e={e} />
      {m.weights && <span className="block text-micro text-text-faint">{m.weights}</span>}
    </div>
  );
}

function OutgrowthValue({ row, e }: { row: RowModel; e: CompanyEntry }) {
  const m = row.mix;
  if (m.state !== "ok" || m.outgrowthPp == null) return null;
  return (
    <>
      <PpText v={m.outgrowthPp} className="text-data font-semibold" />
      <FiledMark e={e} />
    </>
  );
}

/** The payload's lettered entries (companyEntries.ts), for the quarter's marks wherever a row, card or driver card prints it. */
const EntriesContext = createContext<readonly EntryMark[]>([]);

/** A quarter not yet filed's letters — after its figure, or after one line's market (`line`); nothing when it holds none. */
function NowcastMark({ e, line }: { e: CompanyEntry; line?: string }) {
  const entries = useContext(EntriesContext);
  const m = nowcastMarks(e, entries);
  return <Mark letters={line ? m?.lines[line] : m?.value} entries={entries} />;
}

/**
 * The filed comparison's letters (companyEntries.filedMarks) — after the market
 * at its mix and the outgrowth, or one line's market, outgrowth and
 * contribution (`line`), or the context comparison's figures (`secondary`);
 * nothing when it holds none.
 */
function FiledMark({ e, line, secondary }: { e: CompanyEntry; line?: string; secondary?: boolean }) {
  const entries = useContext(EntriesContext);
  const m = filedMarks(e);
  return <Mark letters={secondary ? m?.secondary : line ? m?.lines[line] : m?.value} entries={entries} />;
}

/** The quarter not yet filed, for the months published: its period, the figure (lettered where it holds an entry), its weights — or a blank cell. */
function NowcastValue({ row, e }: { row: RowModel; e: CompanyEntry }) {
  const n = row.nowcast;
  if (!n) return null;
  return (
    <div title={n.title}>
      {/* The quarter and its months stay whole; a narrow cell breaks only before the count. */}
      <span className="block text-micro leading-tight text-text-dim">
        <span className="whitespace-nowrap">{n.head}</span> <span className="whitespace-nowrap text-text-faint">({n.count})</span>
      </span>
      <span className="num text-data font-semibold text-text">{pct(n.value)}</span>
      <NowcastMark e={e} />
      <span className="block text-micro leading-tight text-text-faint">
        {n.weights}
        {n.linesDiffer && (
          <>
            {" "}
            <span aria-hidden>ⓘ</span>
            <span className="sr-only">(other lines than the filed comparison; the lines are listed in the driver card)</span>
          </>
        )}
      </span>
    </div>
  );
}

/* ── the stock cell and sparkline ───────────────────────────────────── */

function Spark({ e, dates, w = 112, h = 34 }: { e: CompanyEntry; dates: string[]; w?: number; h?: number }) {
  const sp = e.stock.spark;
  const geo = useMemo(() => (sp ? sparkGeometry(sp.stock, sp.index, w, h) : null), [sp, w, h]);
  if (!sp || !geo) return null;
  const oneY = excess(e.stock, "1y");
  const label =
    `${e.fold.name} against ${e.stock.benchmark.label} from ${niceDate(sp.from)} to ${dates.length ? niceDate(dates[dates.length - 1]) : "the latest close"}, both rebased to 100` +
    (oneY?.excessPp != null ? `; 1Y excess ${pp(oneY.excessPp)}` : "");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} className="block shrink-0 overflow-visible" role="img" aria-label={label}>
      <title>{label}</title>
      <line x1={0} x2={w} y1={geo.y100} y2={geo.y100} stroke="var(--chart-grid)" strokeWidth={1} />
      {geo.index && <path d={geo.index} fill="none" className="stroke-faint-mark" strokeWidth={1} strokeDasharray="2.5 2" />}
      <path d={geo.stock} fill="none" className="stroke-text" strokeWidth={1.3} strokeLinejoin="round" />
      {geo.end.stockY != null && <circle cx={geo.end.x} cy={geo.end.stockY} r={1.8} className="fill-text" />}
    </svg>
  );
}

/** The 1Y line and the excess returns that are complete; nothing when neither is. */
function StockCell({ e, dates }: { e: CompanyEntry; dates: string[] }) {
  const s = e.stock;
  const rows = (["3m", "ytd", "1y"] as const).map((id) => ({ id, label: id === "3m" ? "3M" : id === "ytd" ? "YTD" : "1Y", p: excess(s, id) })).filter((r) => r.p?.excessPp != null);
  if (!s.spark && !rows.length) return null;
  return (
    <div className="flex items-center gap-2">
      <Spark e={e} dates={dates} />
      {rows.length > 0 && (
        <dl className="grid grid-cols-[auto_auto] gap-x-1.5 text-micro leading-tight">
          {rows.map((r) => (
            <Fragment key={r.id}>
              <dt className="text-text-faint" title={r.p?.detail}>
                {r.label}
              </dt>
              <dd className="text-right">
                <PpText v={r.p?.excessPp} />
              </dd>
            </Fragment>
          ))}
        </dl>
      )}
    </div>
  );
}

/* ── the mix bar ────────────────────────────────────────────────────── */

function MixBarView({ bar, compact = false }: { bar: MixBarModel; compact?: boolean }) {
  const legend = mixLegend(bar, compact ? 3 : bar.segments.length);
  const all = bar.segments.map((s) => `${s.label}: ${Math.round(s.share * 100)}%${s.compared ? "" : " (not compared)"}`).join("\n");
  return (
    <div className="min-w-0" title={compact ? `${bar.period} revenue by line\n${all}${bar.grossNote ? `\n${bar.grossNote}` : ""}` : undefined}>
      <div className="flex h-3 w-full gap-px overflow-hidden rounded-sm" role="img" aria-label={`${bar.period} revenue by line: ${all.replace(/\n/g, "; ")}`}>
        {bar.segments.map((s) => (
          <span
            key={s.id}
            className={`h-full shrink-0 ${s.compared ? "" : "border border-faint-mark"}`}
            style={{
              width: `${s.share * 100}%`,
              ...(s.opacity != null ? { background: `color-mix(in srgb, var(--text) ${Math.round(s.opacity * 100)}%, transparent)` } : {}),
            }}
          />
        ))}
      </div>
      <p className="mt-0.5 flex flex-wrap gap-x-2 text-micro leading-tight text-text-faint">
        {legend.top.map((s) => (
          <span key={s.id} className="whitespace-nowrap">
            {s.short} <span className="num text-text-dim">{Math.round(s.share * 100)}%</span>
          </span>
        ))}
        {legend.more > 0 && <span>+{legend.more} more</span>}
      </p>
      <p className="text-micro text-text-faint" title={bar.grossNote ?? undefined}>
        {bar.caption}
      </p>
    </div>
  );
}

/* ── phone and tablet: cards ────────────────────────────────────────── */

function CompanyCard(p: RowProps) {
  const { e, row, bar, open, toggle } = p;
  const id = useId();
  return (
    <article className={`rounded-lg border bg-panel p-3 ${open ? "border-accent-2/60" : "border-border"}`}>
      <NameBlock e={e} row={row} onSelect={p.onSelect} open={open} toggle={toggle} controls={id} />
      <div className="mt-2">
        <StockCell e={e} dates={p.dates} />
      </div>
      <div className="mt-2">
        <MixBarView bar={bar} compact />
      </div>
      {/* Only the cells with a complete figure; the compared-growth cell always carries at least the total. */}
      <div className="mt-2 grid grid-cols-3 gap-2">
        <div>
          <span className="block text-micro text-text-faint">{row.companyGrowth.usd != null ? "Compared growth" : "Revenue"}</span>
          <GrowthCell g={row.companyGrowth} />
        </div>
        {row.mix.state === "ok" && (
          <>
            <div>
              <span className="block text-micro text-text-faint">{row.mix.oneLine ? "Market" : "Market at its mix"}</span>
              <MixValue row={row} e={e} />
            </div>
            <div>
              <span className="block text-micro text-text-faint">Outgrowth</span>
              <OutgrowthValue row={row} e={e} />
            </div>
          </>
        )}
      </div>
      {row.nowcast && (
        <p className="mt-2 text-label leading-snug text-text-dim" title={row.nowcast.title}>
          {/* One line leads with its comparator ("World cosmetics exports"), as the table cell names it, and does not repeat it. */}
          {row.nowcast.lead}: {row.nowcast.market} <span className="num font-semibold text-text">{pct(row.nowcast.value)}</span>
          <NowcastMark e={e} />
          {!row.nowcast.oneLine && <> · {row.nowcast.weights}</>}
          {/* No tooltip on a phone: where the lines differ from the filed comparison's, the card names them. */}
          {row.nowcast.covers && <> · {row.nowcast.covers}</>}
        </p>
      )}
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={id}
        className="mt-2 w-full rounded border border-border px-2 py-1 text-label text-text-dim transition-colors hover:border-accent-2/50 hover:text-text"
      >
        {open ? "Hide drivers" : "Show drivers, line by line"}
      </button>
      {open && (
        <div id={id} className="mt-3 border-t border-border pt-3">
          <DriverCard e={e} data={p.data} companyLink={p.companyLink} wide={false} />
        </div>
      )}
    </article>
  );
}

/* ── the driver card ────────────────────────────────────────────────── */

function Section({ title, children, className = "" }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 ${className}`}>
      {/* A title is a prop, which the card's keepTogetherIn does not see: held here ("H1 2026 vs H1" / "2025" at 320). */}
      <h4 className="text-micro font-semibold uppercase tracking-wider text-text-faint">{keepTogetherIn(title)}</h4>
      <div className="mt-1">{children}</div>
    </section>
  );
}

/** A market growth, or nothing: a rate that is not complete leaves its cell blank. */
function MarketText({ c }: { c: MarketCell }) {
  if (c.value == null) return null;
  return (
    <span className="num text-text" title={c.title || undefined}>
      {pct(c.value)}
    </span>
  );
}

const MAPPING_WORD: Record<LineFold["mapping"], string> = {
  direct: "direct",
  approximate: "approximate",
  partial: "partial",
  composite: "composite",
  proxy: "proxy",
  none: "none",
};

/**
 * The mapping word as a chip, with the definition as its tooltip. Every
 * mapping is a sum or a stand-in of read data, labelled for what it is; the
 * COMPOSITE chip wears amber (here and on the 10-year card) — a situational
 * caution about a complete comparison that a reader must not miss: the
 * comparator sums several export regions in undisclosed proportions, so its
 * own country mix stands in for the company's. The others are neutral.
 */
function MappingChip({ l }: { l: LineFold }) {
  if (l.mapping === "none") return null;
  const composite = l.mapping === "composite";
  return (
    <span
      title={l.mappingNote}
      className={`inline-block rounded border px-1 text-micro ${composite ? "border-caution-mark bg-caution-tint font-semibold text-caution" : "border-border text-text-faint"}`}
    >
      {MAPPING_WORD[l.mapping]}
    </span>
  );
}

/**
 * One company's drivers, in reading order: the sentence, the identity, the
 * revenue lines, concentration as filed, the section grid, its Amazon read,
 * then — for the four names with a long-run history — the link to their
 * 10-year card. `wide` is the lg table; below lg the Release 2 blocks start
 * folded, because the card is already long on a phone.
 */
function DriverCard({
  e,
  data,
  companyLink,
  wide,
}: {
  e: CompanyEntry;
  data: CompaniesPayload;
  companyLink: (id: HistoryCompanyId) => LinkProps;
  wide: boolean;
}) {
  const f = e.fold;
  const r = e.record;
  const ra = readsAs(e);
  const entries = useContext(EntriesContext);
  const totals = contributionTotals(f);
  const odm = r.kind === "odm";
  const fxLines = [fxText(f.fx.current, f.current.label), fxText(f.fx.prior, f.prior.label)].filter((t): t is { text: string } => t != null);
  const conc = concentrationRows(r, f);
  const nowcastShown = nowcastCellOf(e) != null;
  const stockShown = stockDetailShown(e);
  const secondaryShown = f.secondary?.mix?.marketGrowth != null && f.secondary.mix.outgrowthPp != null;
  // The card's prose with its breaks held (keepTogether): a date and the word before it ("re-derived 1 Oct 2026 ·"), a "·"
  // never starting a line. The sections it places (the lines table, the price detail, On Amazon) hold their own.
  return keepTogetherIn(
    <div className="space-y-4">
      {/* The sentence: deterministic, numbers and their limit — complete clauses only. */}
      {ra && (
        <div>
          <p className="max-w-[110ch] text-data leading-snug text-text">
            <Marked text={ra.text} entries={entries} />
          </p>
          {ra.limit && <p className="mt-1 max-w-[110ch] text-label leading-snug text-text-faint">{ra.limit}</p>}
          {f.mix?.currentWeights.note && <p className="mt-1 max-w-[110ch] text-label leading-snug text-text-dim">{f.mix.currentWeights.note}</p>}
        </div>
      )}

      <Identity e={e} />

      <Section title={`Revenue lines as disclosed · ${f.current.label} vs ${f.prior.label}`}>
        <p className="max-w-[110ch] text-label leading-snug text-text-faint">{r.basis}</p>
        {/* Why this period, where another would read differently (APR: 2Q, not 1H). Neutral, not amber: it is the stated choice, not a situational warning. */}
        {r.periodNote && <p className="mt-1 max-w-[110ch] text-label leading-snug text-text-dim">{r.periodNote}</p>}
        {odm && <p className="mt-1 max-w-[110ch] text-label leading-snug text-text-dim">{odmNote(f)}</p>}
        <LinesTable e={e} totals={totals} />
      </Section>

      {(conc.customers || conc.region) && (
        <Fold title="Concentration" defaultOpen={wide}>
          <CompanyConcentration e={e} />
        </Fold>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {/* With no line compared this period (iFamily SC; LG H&H while LG Pra.L sits in its window), the categories are a record, not a comparison. */}
        <Section title={f.disclosure === "not_disclosed" || !f.mix?.comparedLines ? "Customs categories (recorded, not compared)" : "Customs categories compared"}>
          <ul className="space-y-1 text-label leading-snug">
            {r.categories.groups.map((g) => (
              <li key={g.id}>
                <span className={g.compared && g.buckets.length && f.mix?.comparedLines ? "text-text" : "text-text-faint"}>{g.label}</span>
                <span className="text-text-faint">
                  {" "}
                  → {g.buckets.length ? g.buckets.map((b) => BUCKET_LABEL.get(b) ?? b).join(" + ") : "no customs match"}
                  {!!f.mix?.comparedLines && !(g.compared && g.buckets.length) && " · not compared"}
                </span>
                {g.note && <span className="block text-micro text-text-faint">{g.note}</span>}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-micro leading-snug text-text-faint">{r.categories.rationale}</p>
          {r.categories.weightsBasis && <p className="mt-1 text-micro text-text-faint">Weights: {r.categories.weightsBasis}</p>}
          {f.secondary && secondaryShown && (
            <div className="mt-2 rounded border border-border p-2">
              <p className="text-label text-text">
                Context, not the default: {f.secondary.label} · market <span className="num">{pct(f.secondary.mix!.marketGrowth)}</span>
                <FiledMark e={e} secondary />, difference <PpText v={f.secondary.mix!.outgrowthPp} />
                <FiledMark e={e} secondary />
              </p>
              <p className="mt-0.5 text-micro leading-snug text-text-faint">{f.secondary.note}</p>
            </div>
          )}
        </Section>

        {nowcastShown && (
          <Section title="Quarter not yet filed">
            <NowcastDetail e={e} />
          </Section>
        )}

        {stockShown && (
          <Section title={`Share price vs ${e.stock.benchmark.label}`}>
            <StockDetail e={e} data={data} />
          </Section>
        )}

        {fxLines.length > 0 && (
          <Section title="USD/KRW used">
            <ul className="space-y-0.5 text-label leading-snug">
              {fxLines.map((t) => (
                <li key={t.text} className="text-text-dim">
                  {t.text}
                </li>
              ))}
            </ul>
          </Section>
        )}

        <Section title="Sources">
          <ul className="space-y-1 text-label leading-snug">
            {r.sources.map((s) => (
              <li key={`${s.url}|${s.what}`}>
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-text-dim underline decoration-dotted underline-offset-2 hover:text-accent-2">
                  {s.what}
                </a>
                {s.where && <span className="block text-micro text-text-faint">{s.where}</span>}
              </li>
            ))}
          </ul>
        </Section>

        <Section title={r.caveats.length ? "Caveats" : "Provenance"}>
          {r.caveats.length > 0 && (
            <ul className="list-disc space-y-0.5 pl-4 text-label leading-snug text-text-dim">
              {r.caveats.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          )}
          <p className={`${r.caveats.length ? "mt-2 " : ""}text-micro text-text-faint`}>
            Confidence: {r.confidence === "likely" ? "derived from rounded shares" : r.confidence === "not_disclosed" ? "no regional split disclosed" : "verified against the cited sources"} ·
            re-derived {niceDate(r.reviewed)} ·{" "}
            <CompanyName id={e.companyId} className="text-text-dim">
              open the company profile
            </CompanyName>
          </p>
        </Section>
      </div>

      <CompanyShelf e={e} wide={wide} />

      {/* The four names with a long-run history: one link to their 10-year card, last in the card. */}
      {isHistoryCompany(e.companyId) && (
        <p>
          <a
            {...companyLink(e.companyId)}
            className="rounded-sm text-label text-text-dim underline decoration-dotted underline-offset-2 transition-colors hover:text-accent-2 focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent-2"
          >
            10-year view →
          </a>
          <span className="text-label text-text-faint"> {historyLinkText(e.record.kind)}</span>
        </p>
      )}
    </div>,
  );
}

/** The identity, with this company's numbers in it — only when all three terms are complete; the total revenue sentence always. */
function Identity({ e }: { e: CompanyEntry }) {
  const f = e.fold;
  const m = f.mix;
  const t = f.total;
  const complete = !!m && m.comparedLines > 0 && m.company.usd.growth != null && m.marketGrowth != null && m.outgrowthPp != null;
  const cell = mixCell(e);
  const usd = t.usd.prior != null && t.usd.current != null && t.usd.growth != null;
  // Its period held together and to the word before it (keepTogether): "₩2.31tn in H1" / "2026)." and "in" / "2Q26)." at 320 and 390.
  return keepTogetherIn(
    <div className="rounded border border-border bg-panel px-3 py-2">
      {complete && (
        <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-data">
          <span>
            <span className="text-text-faint">{comparedGrowthLabel(e)} </span>
            <span className="num font-semibold text-text">{pct(m!.company.usd.growth)}</span>
          </span>
          <span className="text-text-faint">=</span>
          <span>
            {/* One compared line has no mix to name: the table's own words, its comparator (oneLineMarket). */}
            <span className="text-text-faint">{cell.oneLine ? `${cell.weights} ` : `market growth at its ${f.prior.label} mix `}</span>
            <span className="num font-semibold text-text">{pct(m!.marketGrowth)}</span>
            <FiledMark e={e} />
          </span>
          <span className="text-text-faint">+</span>
          <span>
            <span className="text-text-faint">outgrowth </span>
            <PpText v={m!.outgrowthPp} className="font-semibold" />
            <FiledMark e={e} />
          </span>
        </p>
      )}
      <p className={`${complete ? "mt-1 " : ""}text-label text-text-faint`}>
        {complete && (
          <>
            Over {m!.comparedLines === 1 ? "its one compared line" : `the ${m!.comparedLines} compared lines`}, {Math.round(m!.coverage.prior * 100)}% of {f.prior.label} revenue
            {m!.comparedLines > 1 && <>, weighted by {m!.weightsLabel}</>}.{" "}
          </>
        )}
        {usd ? (
          <>
            Total revenue <span className="num text-text-dim">{usdMn(t.usd.prior)}</span> → <span className="num text-text-dim">{usdMn(t.usd.current)}</span> ({pct(t.usd.growth)} USD,{" "}
            {pct(t.krw.growth)} KRW; {krwMn(t.krw.current)} in {f.current.label}).
          </>
        ) : (
          <>
            Total revenue <span className="num text-text-dim">{krwMn(t.krw.prior)}</span> → <span className="num text-text-dim">{krwMn(t.krw.current)}</span>
            {t.krw.growth != null && <> ({pct(t.krw.growth)} KRW)</>}.
          </>
        )}
      </p>
    </div>,
  );
}

function LinesTable({ e, totals }: { e: CompanyEntry; totals: ReturnType<typeof contributionTotals> }) {
  const f = e.fold;
  const oneLine = f.mix?.comparedLines === 1;
  return (
    <div className="mt-2">
      {/* md and up: a table. */}
      <table className="hidden w-full border-collapse text-left text-label md:table">
        <thead>
          <tr className="border-b border-border align-bottom text-micro uppercase tracking-wider text-text-faint">
            <th scope="col" className="py-1 pr-2 font-semibold">Line</th>
            <th scope="col" className="py-1 pr-2 font-semibold">Compared with</th>
            <th scope="col" className="py-1 pr-2 text-right font-semibold">
              {f.current.label}
              <span className="block font-normal normal-case tracking-normal">USD · share</span>
            </th>
            <th scope="col" className="py-1 pr-2 text-right font-semibold">
              Growth
              <span className="block font-normal normal-case tracking-normal">USD (KRW)</span>
            </th>
            <th scope="col" className="py-1 pr-2 text-right font-semibold">Market</th>
            <th scope="col" className="py-1 pr-2 text-right font-semibold">Outgrowth</th>
            <th scope="col" className="py-1 text-right font-semibold" title="Each compared line's part of the totals, in pp: its USD increment over the compared prior base; its prior share × its market growth; and the difference. They add up to the row below.">
              Contribution, pp
              <span className="block font-normal normal-case tracking-normal">company · market · outgrowth</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {f.lines.map((l) => (
            <LineRows key={l.id} l={l} f={f} e={e} />
          ))}
          {totals && (
            <tr className="border-t-2 border-border-strong align-top font-semibold">
              <td className="py-1 pr-2 text-text" colSpan={3}>
                {/* One compared line (an ODM's Korea entity) has no weights to name, as its identity and sentence say. */}
                {oneLine ? "The compared line" : <>Compared lines together <span className="font-normal text-text-faint">({f.prior.label} weights)</span></>}
              </td>
              <td className="num py-1 pr-2 text-right text-text">{pct(totals.companyPp! / 100)}</td>
              <td className="num py-1 pr-2 text-right">
                {pct(totals.marketPp! / 100)}
                <FiledMark e={e} />
              </td>
              <td className="py-1 pr-2 text-right">
                <PpText v={totals.outgrowthPp} />
                <FiledMark e={e} />
              </td>
              <td className="num whitespace-nowrap py-1 text-right text-text-dim">
                {ppNum(totals.companyPp)} · {ppNum(totals.marketPp)}
                <FiledMark e={e} /> · <PpText v={totals.outgrowthPp} bare />
                <FiledMark e={e} />
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {/* Phones: one block per line. */}
      <ul className="space-y-2 md:hidden">
        {f.lines.map((l) => (
          <LineBlock key={l.id} l={l} f={f} e={e} />
        ))}
        {totals && (
          <li className="rounded border border-border-strong p-2 text-label">
            <p className="font-semibold text-text">{oneLine ? "The compared line" : "Compared lines together"}</p>
            <p className="num mt-0.5 text-text-dim">
              company {pct(totals.companyPp! / 100)} · market {pct(totals.marketPp! / 100)}
              <FiledMark e={e} /> · outgrowth <PpText v={totals.outgrowthPp} />
              <FiledMark e={e} />
            </p>
          </li>
        )}
      </ul>
    </div>
  );
}

/** The regions a compared line is set against; nothing for a line that is not compared (its outline says so). */
function regionsText(l: LineFold): string {
  return l.compared ? l.regions.map((x) => x.label).join(" + ") : "";
}

/** Growth in USD with KRW alongside — only the rates that exist (a small base has none). */
function GrowthText({ l }: { l: LineFold }) {
  if (l.krw.growth == null) return null;
  return (
    <span className="num whitespace-nowrap">
      {l.usd.growth != null && <span className="text-text">{pct(l.usd.growth)} </span>}
      <span className="text-text-faint">({pct(l.krw.growth)})</span>
    </span>
  );
}

/** Notes that sit under a line: its scope and provenance, neutral. Why a line is not compared is in the Reference profile. */
function LineNotes({ l }: { l: LineFold }) {
  return (
    <div className="space-y-0.5 text-micro leading-snug">
      {l.compared && l.outside && <p className="text-text-faint">Outside the comparison: {l.outside}.</p>}
      {l.derived && <p className="text-text-faint">Derived: {l.derived}.</p>}
      <p className="max-w-[110ch] text-text-faint">{l.note}</p>
    </div>
  );
}

function LineRows({ l, f, e }: { l: LineFold; f: CompanyEntry["fold"]; e: CompanyEntry }) {
  const c = marketCell(l);
  const k = l.contribution;
  const kComplete = !!k && k.companyPp != null && k.marketPp != null && k.outgrowthPp != null;
  return (
    <Fragment>
      <tr className="align-top">
        <td className="pt-1.5 pr-2">
          <span className="text-text">{l.label}</span> <MappingChip l={l} />
        </td>
        <td className="pt-1.5 pr-2 text-text-dim">{regionsText(l)}</td>
        <td className="num pt-1.5 pr-2 text-right">
          <span className="text-text">{l.usd.current != null ? usdMn(l.usd.current) : krwMn(l.krw.current)}</span>
          <span className="block text-micro text-text-faint">
            {Math.round(l.share.prior * 100)}% → {Math.round(l.share.current * 100)}%
          </span>
        </td>
        <td className="pt-1.5 pr-2 text-right">
          <GrowthText l={l} />
        </td>
        <td className="pt-1.5 pr-2 text-right">
          <MarketText c={c} />
          {c.value != null && <FiledMark e={e} line={l.id} />}
        </td>
        <td className="pt-1.5 pr-2 text-right">
          {l.outgrowthPp != null && (
            <>
              <PpText v={l.outgrowthPp} />
              <FiledMark e={e} line={l.id} />
            </>
          )}
        </td>
        <td className="num whitespace-nowrap pt-1.5 text-right text-text-dim">
          {kComplete && (
            <>
              {ppNum(k!.companyPp)} · {ppNum(k!.marketPp)}
              <FiledMark e={e} line={l.id} /> · <PpText v={k!.outgrowthPp} bare />
              <FiledMark e={e} line={l.id} />
            </>
          )}
        </td>
      </tr>
      <tr className="border-b border-border/60">
        <td colSpan={7} className="pb-1.5 pr-2">
          <LineNotes l={l} />
          <span className="sr-only">{`Prior period ${f.prior.label}: ${l.usd.prior != null ? usdMn(l.usd.prior) : krwMn(l.krw.prior)}`}</span>
        </td>
      </tr>
    </Fragment>
  );
}

function LineBlock({ l, f, e }: { l: LineFold; f: CompanyEntry["fold"]; e: CompanyEntry }) {
  const c = marketCell(l);
  return (
    <li className="rounded border border-border p-2 text-label">
      <p>
        <span className="text-text">{l.label}</span> <MappingChip l={l} />
      </p>
      {l.compared && <p className="text-micro text-text-faint">Compared with: {regionsText(l)}</p>}
      <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5">
        <dt className="text-text-faint">{f.current.label}</dt>
        <dd className="num text-right text-text">
          {l.usd.current != null ? usdMn(l.usd.current) : krwMn(l.krw.current)} <span className="text-text-faint">({Math.round(l.share.current * 100)}%)</span>
        </dd>
        {l.krw.growth != null && (
          <>
            <dt className="text-text-faint">Growth, USD (KRW)</dt>
            <dd className="text-right">
              <GrowthText l={l} />
            </dd>
          </>
        )}
        {c.value != null && (
          <>
            <dt className="text-text-faint">Market</dt>
            <dd className="text-right">
              <MarketText c={c} />
              <FiledMark e={e} line={l.id} />
            </dd>
          </>
        )}
        {l.outgrowthPp != null && (
          <>
            <dt className="text-text-faint">Outgrowth</dt>
            <dd className="text-right">
              <PpText v={l.outgrowthPp} />
              <FiledMark e={e} line={l.id} />
            </dd>
          </>
        )}
      </dl>
      <div className="mt-1">
        <LineNotes l={l} />
      </div>
    </li>
  );
}

/** The quarter not yet filed, for the months published — shown only when complete and beside a filed comparison (`nowcastCellOf`): the figure, the fold's note, each line's weight and market. */
function NowcastDetail({ e }: { e: CompanyEntry }) {
  const n = e.nowcast;
  const cell = nowcastCellOf(e);
  if (!n || !cell) return null;
  // A weight is a share of these lines' base revenue, not of total revenue (the line table's share): said once, above the list.
  const weighted = n.lines.length > 1;
  return (
    <div className="text-label leading-snug">
      <p className="text-text">
        {cell.period}: {cell.market} <span className="num font-semibold">{pct(cell.value)}</span>
        <NowcastMark e={e} />
      </p>
      <p className="mt-0.5 text-micro text-text-faint">{n.note}</p>
      {weighted && <p className="mt-1 text-micro text-text-faint">Weight: each line&rsquo;s share of these lines&rsquo; {n.base} revenue.</p>}
      {n.lines.length > 0 && (
        <ul className="mt-1 space-y-0.5">
          {n.lines.map((l) => {
            const c = marketCellOf(l.market);
            return (
              <li key={l.id} className="flex justify-between gap-2 text-micro">
                <span className="min-w-0 text-text-dim">
                  {l.label}
                  {weighted && <span className="text-text-faint"> · weight {Math.round(l.weight * 100)}%</span>}
                </span>
                <span>
                  <MarketText c={c} />
                  <NowcastMark e={e} line={l.id} />
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {n.linesDiffer && (
        <p className="mt-1 text-micro text-text-faint">
          These are not the filed comparison’s lines: a declared acquisition, disposal or exit touches one comparison’s window and not the other (the 10-year register).
        </p>
      )}
    </div>
  );
}

/** Whether the share-price section has anything complete to show. */
function stockDetailShown(e: CompanyEntry): boolean {
  return !!e.stock.spark || e.stock.periods.some((p) => p.stock != null && p.index != null && p.excessPp != null);
}

/** The 1Y line and the periods whose three figures are complete; the price basis and as-of. */
function StockDetail({ e, data }: { e: CompanyEntry; data: CompaniesPayload }) {
  const s = e.stock;
  const rows = s.periods.filter((p) => p.stock != null && p.index != null && p.excessPp != null);
  // Its as-of date held together and to the word before it (keepTogether): "as of the 20" / "Oct 2026 close" split at 320.
  return keepTogetherIn(
    <div className="text-label">
      {/* At 320px the spark (150px) and the table (~162px) do not fit side by side: the table wraps under the spark,
          and scrolls inside its own box if even that is too narrow — the page never scrolls sideways. */}
      <div className="flex flex-wrap items-start gap-3">
        <Spark e={e} dates={data.prices.spark?.dates ?? []} w={150} h={46} />
        {rows.length > 0 && (
          <div className="min-w-0 max-w-full overflow-x-auto">
            <table className="border-collapse text-micro">
              <thead>
                <tr className="text-text-faint">
                  <th scope="col" className="pr-2 text-left font-normal" />
                  <th scope="col" className="pr-2 text-right font-normal">Stock</th>
                  <th scope="col" className="pr-2 text-right font-normal">{s.benchmark.label}</th>
                  <th scope="col" className="text-right font-normal">Excess</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id} title={p.detail}>
                    <th scope="row" className="pr-2 text-left font-normal text-text-faint">{p.label}</th>
                    <td className="num pr-2 text-right text-text-dim">{pct(p.stock)}</td>
                    <td className="num pr-2 text-right text-text-dim">{pct(p.index)}</td>
                    <td className="text-right">
                      <PpText v={p.excessPp} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <p className="mt-1 text-micro text-text-faint">
        Split-adjusted closes, not dividend-adjusted{s.asOf ? `; as of the ${niceDate(s.asOf)} close` : ""}.
      </p>
      {/* A line drawn from a ±30% break is a caution about the drawn line (amber); a later first close is neutral. */}
      {s.spark?.startNote && <p className={`mt-0.5 text-micro ${s.spark.startNote.caution ? "text-caution" : "text-text-faint"}`}>{s.spark.startNote.text}</p>}
    </div>,
  );
}

/* ── method ─────────────────────────────────────────────────────────── */

function Method({ data }: { data: CompaniesPayload }) {
  return (
    <details className="border-t border-border px-4 py-3">
      <summary className="cursor-pointer text-micro font-semibold uppercase tracking-wider text-text-faint hover:text-text-dim">Method</summary>
      <ul className="mt-2 max-w-[110ch] list-disc space-y-1 pl-4 text-label leading-snug text-text-dim">
        {data.method.map((m) => (
          <li key={m}>{m}</li>
        ))}
        <li>
          The revenue mix bar shows the latest disclosed period’s shares, in the company’s own line order; the market comparison weighs lines by the prior period’s shares, as stated beside
          each number. Rows are in a fixed order, not ranked: a sort by outgrowth would be a league table.
        </li>
      </ul>
    </details>
  );
}
