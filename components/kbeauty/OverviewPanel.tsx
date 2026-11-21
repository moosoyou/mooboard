"use client";

import { Fragment, useEffect, useMemo, type ReactNode } from "react";
import { DeltaText } from "./ExportsBits";
import { BrandName, CompanyName, TurnoverTerm } from "./ReferenceLinks";
import { HISTORY_COMPANIES, type BoardTab, type HistoryCompanyId, type ShelfView } from "@/lib/kbeauty/boardTabs";
import type { LinkProps } from "./links";
import { buildIndex, exposureOf, resolveBrand } from "@/lib/kbeauty/bridge";
import { andList } from "@/lib/kbeauty/companiesView";
import { niceDate } from "@/lib/kbeauty/equityIndex";
import {
  MARKET_NAME,
  SHELF_LOOKBACK_DAYS,
  SHELF_NODE,
  SHELF_WINDOW_DAYS,
  brandsRead,
  brandsTurnovers,
  companiesRead,
  crossCheck,
  demandEntries,
  demandRead,
  demandRecordLine,
  largestOwner,
  lettersIn,
  recentMonths,
  shelfDirection,
  shelfMarkets,
  snapshotOf,
  sparkPaths,
  type CompaniesRead,
  type CompanyGroupEntry,
  type CrossRow,
  type ShelfMarketRead,
  type StocksRead,
  type TopOwnerRead,
  stocksRead,
} from "@/lib/kbeauty/overview";
import {
  CHANGES_FOOTER,
  EXPORTS_SHELF_LEDE,
  SHELF_RULE,
  breadthChangeLines,
  breadthLine,
  brandsChangeLines,
  brandsText,
  companiesChangeLines,
  companiesText,
  crossExportsFact,
  crossShelfFacts,
  crossShelfTurnoverSentence,
  demandText,
  exportsChangeLines,
  ownerChangeLines,
  pairText,
  shelfChangeLines,
  shelfText,
  sinceText,
  slotChange,
  stocksChangeLines,
  stocksText,
  type ChangeLine,
  type ChangeSource,
  type ReadsAs,
} from "@/lib/kbeauty/overviewText";
import { turnoverText, type TurnoverSubject } from "@/lib/kbeauty/historyText";
import { describeMovement } from "@/lib/kbeauty/shelfLede";
import { EXPRESSION_CHIP, MOVEMENT_TONE, TICKER_CHIP, moveText, ownerEstablished } from "@/lib/kbeauty/signal";
import { formatPct, formatPp, formatUsd } from "@/lib/kbeauty/tradeFormat";
import { dayMonthLabel, monthLabel, shortMonth } from "@/lib/kbeauty/tradePeriods";
import { KBEAUTY_COMPANIES } from "@/lib/kbeauty/universe";
import {
  CLOSES_UNAVAILABLE,
  COMPANIES_UNAVAILABLE,
  EXPORTS_UNAVAILABLE,
  HISTORY_UNAVAILABLE,
  LADDERS_UNAVAILABLE,
  closesLoaded,
  companiesLoaded,
  exportsLoaded,
  historyLoaded,
  laddersLoaded,
  tileSlot,
  type TileSlot,
} from "@/lib/kbeauty/unavailable";
import { useCompanies } from "@/lib/kbeauty/useCompanies";
import { useEquityIndex } from "@/lib/kbeauty/useEquityIndex";
import { useLadders } from "@/lib/kbeauty/useLadders";
import { readTimeOf } from "@/lib/kbeauty/nodes";
import { atLeast } from "@/lib/kbeauty/amazonTerms";
import { useOverviewVisit } from "@/lib/kbeauty/useOverviewVisit";
import { useShelfHistory } from "@/lib/kbeauty/useShelfHistory";
import { useTrade } from "@/lib/kbeauty/useTrade";
import { useTradeRecords } from "@/lib/kbeauty/useTradeRecords";
import { entriesOn, markText, windowLetters, type EntryMark } from "@/lib/kbeauty/tradeNotes";
import { EntryList, Mark, Marked, plainMarks } from "./EntryMarks";
import { lastShown, type TradePayload } from "@/lib/kbeauty/trade";
import { countryTable, ytdAddedMost, ytdTable, ytdWorldReads } from "@/lib/kbeauty/tradeCountries";
import { marketMap } from "@/lib/kbeauty/tradeMarketMap";
import { COUNTRY_MARKETS } from "@/lib/kbeauty/tradeRegions";
import { keepTogetherIn } from "@/lib/kbeauty/keepTogether";

/**
 * Overview — the board's default tab: one screen across every source the
 * board reads, for a reader who has a minute.
 *
 *  · FIVE TILES, one per source, each with its OWN as-of date — Exports
 *    (Korea Customs, monthly; called "demand" in the code's identifiers, but
 *    shipments are not demand, so never on screen), Shelf (Amazon K-brand
 *    slots, daily), Brands (the latest pair of reads), Stocks (the K-beauty
 *    equal-weight line, KRX closes) and Companies (filed revenue against
 *    export markets, half-yearly filings — the one tile that combines two
 *    sources, under the rule its tab prints). Each carries a "Reads as" sentence from a fixed
 *    template (lib/kbeauty/overviewText.ts — never generated text), always
 *    with its limit. Each links to the tab or view it summarises.
 *  · EXPORTS AND THE AMAZON SHELF, BY MARKET: two facts per market, only
 *    where both are complete, each with its own dates and colour — exports'
 *    3-month YoY and the 30-day change in Amazon K-brand slots. No verdict
 *    joins them: a monthly series with a fortnight's lag and a daily ladder do
 *    not describe the same weeks. (Self-contained: the section and its one
 *    `crossCheck` call are all there is to remove.)
 *  · WHAT CHANGED since the reader last looked, remembered per browser.
 *
 * NO COMPOSITE SCORE, no ranking, no verdict. Every number here is one a tab
 * already shows (or a mean or difference of them, under a rule printed on
 * this screen), so nothing on the Overview can disagree with the tab behind
 * it. The arithmetic is lib/kbeauty/overview.ts, pinned by tests; this file
 * lays it out.
 *
 * FACTS ONLY. Five sources, five tiles. A FAILED LOAD is not incomplete
 * data (lib/kbeauty/unavailable.ts): a tile whose feed did not load keeps its
 * slot and prints its tab's own neutral line, so the Overview never looks
 * complete while a source is missing; a tile whose feed loaded with nothing
 * complete to show is left out entirely — no shell, no chip. Within a tile, a
 * figure whose inputs are incomplete is left out. What the board leaves out,
 * and why, is stated once, in the Reference. The queries are the tabs' own
 * (same keys), so opening a tab after the Overview costs nothing — the
 * Exports tile's record line among them (useTradeRecords, the Monthly view's
 * own small request, never the long run's): it is left out while that loads
 * or if it fails.
 *
 * HUE, as everywhere on the board: green/red only for movement (through
 * signal.ts, with its flat bands), blue only for a ticker you can buy; the
 * sparkline is neutral, and links and the selected state keep accent-2.
 */

export function OverviewPanel({
  onOpen,
  historyLink,
  onSelect,
}: {
  onOpen?: (tab: BoardTab, view?: ShelfView) => void;
  /** The Companies 10-year cards, for the Companies tile's footer. */
  historyLink?: (id: HistoryCompanyId) => LinkProps;
  onSelect?: (symbol: string) => void;
}) {
  const trade = useTrade();
  const records = useTradeRecords();
  const history = useShelfHistory(SHELF_NODE);
  const ladders = useLadders();
  const eq = useEquityIndex();
  const comp = useCompanies();
  const visit = useOverviewVisit();

  // Fixture numbers are not facts: a tile that would sit under a sample banner is left out.
  const tradeData = trade.data && trade.data.periods.length && !trade.data.banner ? trade.data : null;
  const laddersData = ladders.data && ladders.data.source !== "fixture" ? ladders.data : null;
  const demand = useMemo(() => (tradeData ? demandRead(tradeData.bases.all, tradeData.periods, tradeData.destinations, tradeData.entries) : null), [tradeData]);
  const markets = useMemo(() => (history.data ? shelfMarkets(history.data) : null), [history.data]);
  const owners = useMemo(() => (history.data ? largestOwner(history.data) : null), [history.data]);
  const brands = useMemo(() => (laddersData?.latest && Object.keys(laddersData.latest).length ? brandsRead(laddersData.latest, laddersData.prior) : null), [laddersData]);
  const stocks = useMemo(() => (eq.data ? stocksRead(eq.data) : null), [eq.data]);
  const compData = comp.data && !comp.data.exports.banner ? comp.data : null;
  const companies = useMemo(() => (compData ? companiesRead(compData) : null), [compData]);
  const companiesRa = companies ? companiesText(companies) : null;
  const demandRa = demand ? demandText(demand) : null;
  // The record line, lettered from every entry on World (a benchmark it names can be years back), and the
  // year to date's lines; the tile lists its own entries plus any either letters (tileEntries).
  const recordLine = useMemo(
    () => (demand && tradeData ? demandRecordLine(records.data ?? null, demand, tradeData.entries) : null),
    [records.data, demand, tradeData],
  );
  const ytd = useMemo(() => (tradeData ? ytdRead(tradeData) : null), [tradeData]);
  const tileEntries = useMemo(
    () => (tradeData && demand ? demandEntries(tradeData.entries, demand.marks?.entries ?? [], [...lettersIn(recordLine), ...(ytd?.contribution ?? []), ...(ytd?.residual ? ytd.residualMarks : [])]) : []),
    [tradeData, demand, recordLine, ytd],
  );
  const shelfRa = markets ? shelfText(markets, owners ?? undefined) : null;
  // The Brands tile's pair, and What changed's line for the same pair, carry one label when it spans a market-wide turnover or includes days within 5 weeks after one.
  const brandsSpans = brands ? brandsTurnovers(brands, history.data?.marketEvents) : undefined;
  const brandsRa = brands ? brandsText(brands, brandsSpans) : null;
  const stocksRa = stocks ? stocksText(stocks) : null;
  const rows = useMemo(
    () => crossCheck(tradeData && demand ? { cube: tradeData.bases.all, periods: tradeData.periods, end: demand.lede.world.index } : null, markets),
    [tradeData, demand, markets],
  );
  // Each slot: loading, a feed that did not load (its tab's line), shown, or left out.
  const slot = {
    companies: tileSlot(comp, companiesLoaded, !!(companies && companiesRa), COMPANIES_UNAVAILABLE),
    exports: tileSlot(trade, exportsLoaded, !!(demand && demandRa && tradeData), EXPORTS_UNAVAILABLE),
    shelf: tileSlot(history, historyLoaded, !!(markets && shelfRa), HISTORY_UNAVAILABLE),
    brands: tileSlot(ladders, laddersLoaded, !!(brands && brandsRa), LADDERS_UNAVAILABLE),
    stocks: tileSlot(eq, closesLoaded, !!(stocks && stocksRa), CLOSES_UNAVAILABLE),
  };
  // The exports-and-shelf rows need both feeds; one that did not load is named, once.
  const crossFailed = [slot.exports, slot.shelf].flatMap((x) => (x.state === "failed" ? [x.line] : []));

  // What the reader saw, for the next visit's change list. Only parts that
  // loaded are written; a part that failed keeps its previous snapshot.
  const { saveSnapshot } = visit;
  useEffect(() => {
    if (demand || compData) saveSnapshot(snapshotOf({ demand, companies: compData }));
  }, [demand, compData, saveSnapshot]);

  const go = (tab: BoardTab, view?: ShelfView) => (onOpen ? () => onOpen(tab, view) : undefined);

  return (
    <div className="relative h-full overflow-y-auto">
      <header className="border-b border-border px-4 py-2">
        <h2 className="text-sm font-semibold text-text">Overview</h2>
        <p className="mt-0.5 max-w-[120ch] text-label leading-snug text-text-dim">
          What each source says, on its own clock and as-of date. Every “Reads as” line is a fixed template with its limit. Sources are not netted into a score; only the
          Companies tile combines two (exports weighted by each company’s filed revenue mix, or its one comparator), under the rule printed on that tab — there is no composite score.
        </p>
      </header>

      <div className="grid gap-3 px-3 py-3 sm:px-4 md:grid-cols-2 xl:grid-cols-3">
        {/* ── Companies — the headline tile: outgrowing or lagging their markets ── */}
        {slot.companies.state !== "omitted" && (
        <Tile
          kicker="Companies"
          source="revenue vs their markets"
          asOf={companies?.periods[0] ? `filings ${companies.periods[0].label.split(" vs ")[0]}` : undefined}
          asOfTitle={companies ? companies.periods.map((p) => `${p.label}: ${p.names.join(", ")}`).join("\n") : undefined}
          open={go("companies")}
          openLabel="Companies"
        >
          {slot.companies.state === "pending" ? (
            <Pending what="filings, exports and closes" />
          ) : slot.companies.state === "failed" ? (
            <Unavailable slot={slot.companies} />
          ) : companies && companiesRa ? (
            <>
              <CompanyGroups r={companies} entries={compData?.entries ?? []} />
              <ReadsAsBlock r={companiesRa} />
              {/* The entries the names' outgrowth letters (companyEntries.filedMarks), listed once. */}
              <EntryList entries={groupEntries(companies, compData?.entries ?? [])} className="mt-1" />
            </>
          ) : null}
          {/* Numbers unchanged; a way into the long run for the four names that have one. */}
          {historyLink && (
            <p className="mt-2 text-label text-text-faint">
              10-year view:{" "}
              {HISTORY_COMPANIES.map((c, i) => (
                <span key={c.id}>
                  {i > 0 && " · "}
                  <a
                    {...historyLink(c.id)}
                    className="rounded-sm text-text-dim underline decoration-dotted underline-offset-2 transition-colors hover:text-accent-2 focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent-2"
                  >
                    {c.id === "kolmar-korea" ? "Kolmar" : c.label}
                  </a>
                </span>
              ))}
            </p>
          )}
        </Tile>
        )}

        {/* ── Exports ── */}
        {slot.exports.state !== "omitted" && (
        <Tile
          kicker="Exports"
          source="Korea Customs, FOB USD"
          asOf={demand ? `through ${monthLabel(demand.lede.period)}` : undefined}
          asOfTitle={trade.data?.status.header}
          open={go("exports")}
          openLabel="Exports"
        >
          {slot.exports.state === "pending" ? (
            <Pending what="the export series" />
          ) : slot.exports.state === "failed" ? (
            <Unavailable slot={slot.exports} />
          ) : demand && demandRa && tradeData ? (
            <>
              <Big
                value={
                  <>
                    {formatUsd(demand.lede.world.usd)}
                    <Mark letters={demand.marks?.world.value} entries={demand.marks?.entries} />
                  </>
                }
                sub={`${monthLabel(demand.lede.period)} · all cosmetics, World`}
              />
              <ExportStats demand={demand} />
              <BreadthLine demand={demand} />
              <RecordLine line={recordLine} entries={tileEntries} />
              <YtdLines read={ytd} entries={tileEntries} />
              <DemandBars months={recentMonths(tradeData.bases.all, tradeData.periods, demand.lede.world.index)} entries={demand.marks?.entries ?? []} />
              <ReadsAsBlock r={demandRa} entries={demand.marks?.entries} />
              {/* The tile's lettered entries, listed once: demandRead's marks.entries, and any the record line or the year to date letters. */}
              <EntryList entries={tileEntries} className="mt-1" />
            </>
          ) : null}
        </Tile>
        )}

        {/* ── Shelf ── */}
        {slot.shelf.state !== "omitted" && (
        <Tile
          kicker="Shelf"
          // "top 100" kept together (a no-break space): at 320 the heading left "100" alone on its own line.
          source={"Amazon Best Sellers · Beauty · top\u00a0100"}
          asOf={markets ? newest(markets) : undefined}
          asOfTitle={`Newest read, once a day at ${readTimeOf(SHELF_NODE)}: one day's snapshot of a ranking Amazon recalculates about hourly. A market read on an earlier day says so in its row.`}
          open={go("shelf", "history")}
          openLabel="Shelf · History"
        >
          {slot.shelf.state === "pending" ? (
            <Pending what="the banked lists" />
          ) : slot.shelf.state === "failed" ? (
            <Unavailable slot={slot.shelf} />
          ) : markets && shelfRa ? (
            <>
              <ShelfTable markets={markets.filter((m) => m.latest)} owners={owners} onSelect={onSelect} />
              <ReadsAsBlock r={shelfRa} />
            </>
          ) : null}
        </Tile>
        )}

        {/* ── Brands ── */}
        {slot.brands.state !== "omitted" && (
        <Tile
          kicker="Brands"
          source="latest pair of reads"
          asOf={brands ? (pairText(brands) ?? undefined) : undefined}
          asOfTitle={brands?.markets.length ? `The markets read on both days of the pair: ${andList(Object.keys(MARKET_NAME).filter((m) => brands.markets.includes(m)).map((m) => MARKET_NAME[m]))}` : "The markets read on both days of the pair"}
          open={go("shelf", "movement")}
          openLabel="Shelf · Movement"
        >
          {slot.brands.state === "pending" ? (
            <Pending what="the lists" />
          ) : slot.brands.state === "failed" ? (
            <Unavailable slot={slot.brands} />
          ) : brands && brandsRa ? (
            <>
              <BrandsFigures b={brands} onSelect={onSelect} />
              <ReadsAsBlock r={brandsRa} />
            </>
          ) : null}
        </Tile>
        )}

        {/* ── Stocks ── The equal-weight line is drawn only here; the link opens each company's own share price against its index. */}
        {slot.stocks.state !== "omitted" && (
        <Tile kicker="Stocks" source="K-beauty equal-weight line, KRX closes" asOf={stocks ? `${niceDate(stocks.asOf)} close` : undefined} open={go("companies")} openLabel="Companies · each share price">
          {slot.stocks.state === "pending" ? (
            <Pending what="daily closes" />
          ) : slot.stocks.state === "failed" ? (
            <Unavailable slot={slot.stocks} />
          ) : stocks && stocksRa ? (
            <>
              <StocksFigures s={stocks} />
              <ReadsAsBlock r={stocksRa} />
            </>
          ) : null}
        </Tile>
        )}

        {/* ── What changed ── */}
        <ChangesTile
          window={visit.window}
          lines={
            visit.window
              ? [
                  ...exportsChangeLines(demand, trade.data?.status ?? null, visit.window.prevSnap, visit.window.since),
                  ...breadthChangeLines(demand, visit.window.prevSnap),
                  ...shelfChangeLines(history.data ?? null, visit.window.since),
                  ...ownerChangeLines(history.data ?? null, visit.window.since),
                  ...brandsChangeLines(brands, visit.window.since, brandsSpans),
                  ...stocksChangeLines(eq.data ?? null, visit.window.since),
                  ...companiesChangeLines(compData, visit.window.prevSnap),
                ]
              : []
          }
          pending={[trade, history, ladders, eq, comp].some((q) => q.isPending)}
          companiesTracked={!!visit.window?.prevSnap?.companies}
          go={go}
        />
      </div>

      {(trade.isPending || history.isPending || rows.length > 0 || crossFailed.length > 0) && (
        <ExportsAndShelf rows={rows} pending={trade.isPending || history.isPending} failed={crossFailed} />
      )}
    </div>
  );
}

/* ── shells ─────────────────────────────────────────────────────────── */

function Tile({
  kicker,
  source,
  asOf,
  asOfTitle,
  open,
  openLabel,
  children,
}: {
  kicker: string;
  source: string;
  asOf?: string;
  asOfTitle?: string;
  open?: () => void;
  openLabel?: string;
  children: ReactNode;
}) {
  // The heading's "·" never starts a line, nor "→" ends one alone (keepTogether): "Shelf · Amazon Best Sellers · Beauty · top 100".
  return keepTogetherIn(
    <section className="flex min-w-0 flex-col rounded-lg border border-border bg-panel p-3">
      <header className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
        <h3 className="text-data font-semibold uppercase tracking-wider text-text-dim">
          {kicker} <span className="font-normal normal-case tracking-normal text-text-faint">· {source}</span>
        </h3>
        {asOf && (
          <span className="num shrink-0 text-micro text-text-faint" title={asOfTitle}>
            {asOf}
          </span>
        )}
      </header>
      <div className="mt-2 flex min-w-0 flex-1 flex-col">{children}</div>
      {open && (
        <button
          type="button"
          onClick={open}
          className="mt-2 self-start rounded-sm text-label text-text-faint transition-colors hover:text-accent-2 focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent-2"
        >
          Open {openLabel} →
        </button>
      )}
    </section>
  );
}

function Pending({ what }: { what: string }) {
  return <p className="text-xs text-text-dim">Loading {what}…</p>;
}

/** A feed that did not load: its tab's own line, neutral — never amber, never error text. */
function Unavailable({ slot }: { slot: Extract<TileSlot, { state: "failed" }> }) {
  return <p className="text-data text-text-dim">{slot.line}</p>;
}

function Big({ value, sub }: { value: ReactNode; sub: ReactNode }) {
  return (
    <div>
      <span className="block text-2xl font-semibold leading-tight text-text">{value}</span>
      <span className="block text-micro text-text-faint">{sub}</span>
    </div>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-micro uppercase tracking-wider text-text-faint">{label}</dt>
      <dd className="text-data font-semibold">{children}</dd>
    </div>
  );
}

/** A tile's sentence and its limit; `entries` draws a lettered entry's marks in the sentence (Marked). */
function ReadsAsBlock({ r, entries }: { r: ReadsAs; entries?: readonly EntryMark[] }) {
  // Its limit's dates and marks held together (keepTogether); the sentence's plain parts hold theirs in TurnoverTerm.
  return keepTogetherIn(
    <div className="mt-auto pt-2">
      <p className="border-t border-border pt-2 text-xs leading-snug text-text">
        <span className="mr-1.5 text-micro font-semibold uppercase tracking-wider text-text-faint">Reads as</span>
        <Marked text={r.text} entries={entries} plain={(p) => <TurnoverTerm text={p} />} />
      </p>
      <p className="mt-1 text-label leading-snug text-text-faint">
        <span className="font-semibold text-text-dim">Limit.</span> {r.limit}
      </p>
    </div>
  );
}

const newestIso = (ms: ShelfMarketRead[]) => ms.map((m) => m.latest?.date ?? "").sort().at(-1) || null;
const newest = (ms: ShelfMarketRead[]) => {
  const d = newestIso(ms);
  return d ? `${dayMonthLabel(d)} ${d.slice(0, 4)}` : undefined;
};

/* ── exports (identifiers say "demand") ─────────────────────────────── */

/**
 * World exports, the last 24 months, as plain bars: neutral, because a bar's
 * height is a level, not a movement — the latest month in the text colour,
 * the rest faint. A month not shown is a gap, never a zero.
 */
function DemandBars({ months, entries }: { months: { period: string; value: number | null }[]; entries: readonly EntryMark[] }) {
  const W = 240;
  const H = 40;
  const max = Math.max(1, ...months.map((m) => m.value ?? 0));
  const bw = W / Math.max(1, months.length);
  if (months.length < 2) return null;
  return (
    <figure className="mt-2">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-10 w-full" role="img" aria-label={`World cosmetics exports by month, ${monthLabel(months[0].period)} to ${monthLabel(months[months.length - 1].period)}`}>
        {months.map((m, i) =>
          m.value == null ? null : (
            <rect key={m.period} x={i * bw + bw * 0.15} width={bw * 0.7} y={H - (m.value / max) * H} height={(m.value / max) * H} className={i === months.length - 1 ? "fill-text" : "fill-faint-mark/50"}>
              <title>{`${monthLabel(m.period)}: ${formatUsd(m.value)}${plainMarks(markText(windowLetters(entries, m.period, 1)))}`}</title>
            </rect>
          ),
        )}
      </svg>
      <figcaption className="mt-0.5 flex justify-between text-micro text-text-faint">
        <span>{monthLabel(months[0].period)}</span>
        <span>World, monthly</span>
        <span>{monthLabel(months[months.length - 1].period)}</span>
      </figcaption>
    </figure>
  );
}

/** The Exports tile's stats: only the rates that exist; the highest destination only over the complete set. */
function ExportStats({ demand }: { demand: NonNullable<ReturnType<typeof demandRead>> }) {
  const h = demand.lede.world;
  const m = demand.marks;
  const stats: ReactNode[] = [];
  if (h.yoy.delta.pct != null)
    stats.push(
      <Stat key="yoy" label="YoY">
        <DeltaText className="num" d={h.yoy.delta} />
        <Mark letters={m?.world.yoy} entries={m?.entries} />
      </Stat>,
    );
  if (h.yoy3mma.pct != null)
    stats.push(
      <Stat key="yoy3" label="3-month YoY">
        <DeltaText className="num" d={h.yoy3mma} />
        <Mark letters={m?.world.yoy3} entries={m?.entries} />
      </Stat>,
    );
  if (demand.lede.fastest)
    stats.push(
      <Stat key="hi" label="Highest 3-month YoY">
        <span className="text-text-dim">{demand.lede.fastest.label}</span> <DeltaText className="num" d={{ pct: demand.lede.fastest.pct, why: null }} />
        <Mark letters={m?.fastest} entries={m?.entries} />
      </Stat>,
    );
  if (!stats.length) return null;
  return <dl className={`mt-2 grid gap-2 ${stats.length === 3 ? "grid-cols-3" : stats.length === 2 ? "grid-cols-2" : "grid-cols-1"}`}>{stats}</dl>;
}

/**
 * The Exports tab's breadth count, one line under the tile's stats, in the
 * same words — only for a month with a complete reading (every bloc read).
 */
function BreadthLine({ demand }: { demand: NonNullable<ReturnType<typeof demandRead>> }) {
  const b = breadthLine(demand);
  if (!b) return null;
  return (
    <p className="mt-2 text-label leading-snug text-text-dim">
      <Marked text={b} entries={demand.marks?.entries} />
    </p>
  );
}

/**
 * The Exports tab's record line, in the same words and letters (recordsLine
 * with recordMarks on every entry, as the Exports lede) — only when the
 * readings end at the tile's month, so the line and the stats above it are
 * one month's reading.
 */
function RecordLine({ line, entries }: { line: string | null; entries: readonly EntryMark[] }) {
  if (!line) return null;
  return (
    <p className="mt-2 text-label leading-snug text-text-dim">
      <Marked text={line} entries={entries} />
    </p>
  );
}

/**
 * The year to date's figures, from the Exports tab's own folds. `contribution`:
 * the entries World's year-earlier total holds (tradeCountries.ytdWorldReads)
 * — every "added most" pp is of it, so each carries the letter, as the
 * Exports tab's year-to-date table says once under its rows. `residual`:
 * Rest of world's row when it would rank among the named ones
 * (ytdAddedMost), with `residualMarks` — its own series' windows, as the
 * table's Rest of world row letters its contribution, and that base.
 */
function ytdRead(data: TradePayload) {
  const t = ytdTable(data.bases.all, data.periods, data.destinations);
  if (!t || t.world.ytd.value == null) return null;
  const end = lastShown(data.bases.all.series.WORLD.total!);
  const { top, residual } = ytdAddedMost(t);
  const markets = data.countries
    ? COUNTRY_MARKETS.map((m) => countryTable(m, data.countries, "all", data.periods, end)).filter((x) => x && x.total.ytd.value != null)
    : [];
  const map = data.countries ? marketMap(data.countries, "all", data.periods, end) : null;
  const wEnd = data.periods[t.window.end];
  const contribution = ytdWorldReads(data.entries, "all", wEnd, t.window.len)
    .filter((x) => x.read.includes("contribution"))
    .map((x) => x.e.letter);
  const residualMarks = [...new Set([...windowLetters(entriesOn(data.entries, "all", "total", "ROW"), wEnd, t.window.len, 12), ...contribution])].sort();
  return { t, top, residual, residualMarks, markets, crossed: map?.crossed ?? [], span: t.window.len === 1 ? shortMonth(data.periods[end]) : `Jan–${shortMonth(data.periods[end])}`, wEnd, contribution };
}

/**
 * The year to date in two lines, from the Exports tab's own folds: World's
 * Jan-to-month total and the three named destinations that added most of its
 * growth (pp of World's prior total; Rest of world, a residual, is never one
 * of them, and its pp follows in brackets when it would rank among them, as
 * in Breadth), then each By country market's total, then the countries whose
 * 12 months crossed $100mn (the market map's list). A figure not complete is
 * left out with its label.
 */
function YtdLines({ read, entries }: { read: ReturnType<typeof ytdRead>; entries: readonly EntryMark[] }) {
  if (!read) return null;
  const { t, top, residual, residualMarks, markets, crossed, span, wEnd, contribution } = read;
  // World's year to date holds an entry in its months; its YoY also in the same months a year earlier.
  return (
    <div className="mt-2 space-y-0.5 text-label leading-snug text-text-dim">
      <p>
        <b className="font-semibold text-text-dim">YTD</b> ({span}) <span className="num text-text">{formatUsd(t.world.ytd.value)}</span>
        <Mark letters={windowLetters(entries, wEnd, t.window.len)} entries={entries} />
        {t.world.ytd.pct != null && (
          <>
            {" "}
            <DeltaText className="num" d={{ pct: t.world.ytd.pct, why: null }} />
            <Mark letters={windowLetters(entries, wEnd, t.window.len, 12)} entries={entries} />
          </>
        )}
        {top.length > 0 && (
          <>
            {" "}
            · named destinations that added most:{" "}
            {top.map((r, i) => (
              <span key={r.key}>
                {i ? ", " : ""}
                {r.label} <span className="num">{formatPp(r.contribution)}</span>
                <Mark letters={contribution} entries={entries} />
              </span>
            ))}
            {/* Rest of world's gloss ("a residual of many countries") is given once on the tile: in the breadth line above and the Limit. */}
            {residual && (
              <>
                {" "}
                (Rest of world <span className="num">{formatPp(residual.contribution)}</span>
                <Mark letters={residualMarks} entries={entries} />)
              </>
            )}
          </>
        )}
      </p>
      {markets.length > 0 && (
        <p>
          <b className="font-semibold text-text-dim">By country</b> (YTD){" "}
          {markets.map((m, i) => (
            <span key={m!.market.key}>
              {i ? " · " : ""}
              {m!.market.label} <span className="num text-text">{formatUsd(m!.total.ytd.value)}</span>
              {m!.total.ytd.pct != null && (
                <>
                  {" "}
                  <DeltaText className="num" d={{ pct: m!.total.ytd.pct, why: null }} />
                </>
              )}
            </span>
          ))}
        </p>
      )}
      {crossed.length > 0 && (
        <p>
          <b className="font-semibold text-text-dim">Crossed $100mn a year</b> (12 months) {crossed.map((p) => p.name).join(", ")}
        </p>
      )}
    </div>
  );
}

/* ── shelf ──────────────────────────────────────────────────────────── */

const TOP_OWNER_RULE = `Top owner: the owner with the most attributed K-brand slots a read day over the ${SHELF_WINDOW_DAYS} days to the newest read day, as a mean of slots against all attributed K-brand slots; its change is against the ${SHELF_WINDOW_DAYS} days ending ${SHELF_LOOKBACK_DAYS} days earlier, shown under the 30-day change's own rule. Where a different owner held the most then, it is named instead of a change.`;

function ShelfTable({ markets, owners, onSelect }: { markets: ShelfMarketRead[]; owners: TopOwnerRead[] | null; onSelect?: (symbol: string) => void }) {
  const top = newestIso(markets);
  const ownerOf = new Map((owners ?? []).map((o) => [o.market, o]));
  // A container query, not a viewport one: the tile is a third of the screen
  // at xl and half at md, so it is narrow at every viewport. The owner gets a
  // column only where the TILE is wide enough; elsewhere it is a sub-line.
  // "Germany · 21 Oct": the market and its date held together, the "·" never starting a line (keepTogether).
  return keepTogetherIn(
    <div className="@container">
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">K-brands on each latest read of the Amazon Best Sellers Beauty top 100, the 30-day change, and the owner with the most K-brand slots</caption>
        <thead>
          <tr className="border-b border-border text-micro uppercase tracking-wider text-text-faint">
            <th scope="col" className="py-1 pr-2 font-semibold">Market</th>
            <th scope="col" className="py-1 pr-2 text-right font-semibold" title="Attributed K-brand slots of the top 100 on the latest read day — a floor">
              {/* "K-brand" as one unit: at 320 the header broke "K-" / "BRAND" / "SLOTS". */}
              <span className="whitespace-nowrap">K-brand</span> slots
            </th>
            <th scope="col" className="py-1 pr-2 text-right font-semibold" title={SHELF_RULE}>
              30-day
            </th>
            <th scope="col" className="py-1 pr-2 text-right font-semibold" title="K-brands with at least one slot on the latest read — a floor">
              Brands
            </th>
            {owners && (
              <th scope="col" className="hidden py-1 font-semibold @lg:table-cell" title={TOP_OWNER_RULE}>
                Top owner
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {markets.map((m) => (
            <Fragment key={m.market}>
              <tr className={`text-data ${owners ? "border-border/50 @lg:border-b" : "border-b border-border/50 last:border-0"}`}>
                <th scope="row" className="py-0.5 pr-2 font-normal text-text-dim">
                  {m.label}
                  {/* The date breaks onto its own line as a whole ("Japan · 4 / Oct" split it on a phone). */}
                  {m.latest && top && m.latest.date !== top && (
                    <>
                      {" "}
                      <span className="num whitespace-nowrap text-micro text-text-faint">· {dayMonthLabel(m.latest.date)}</span>
                    </>
                  )}
                </th>
                {/* ≥ marks a floor, always: untitled slots, brands outside the map and matcher misses are never counted (amazonTerms). */}
                <td className="num py-0.5 pr-2 text-right text-text" title={`${atLeast(m.latest!.kt)} with a listed owner you can buy`}>
                  {atLeast(m.latest!.k)}
                </td>
                <td className="num py-0.5 pr-2 text-right">
                  <ShelfChangeCell m={m} />
                </td>
                <td className="num py-0.5 pr-2 text-right text-text-dim">{atLeast(m.brands.length)}</td>
                {owners && (
                  <td className="hidden py-0.5 @lg:table-cell">
                    <TopOwnerCell r={ownerOf.get(m.market) ?? null} onSelect={onSelect} />
                  </td>
                )}
              </tr>
              {/* In a narrow tile the owner is a sub-line of its market's row — left out when no owner is named. */}
              {owners && ownerOf.get(m.market)?.now && (
                <tr className="border-b border-border/50 @lg:hidden">
                  <td colSpan={4} className="pb-1 pl-3">
                    <TopOwnerCell r={ownerOf.get(m.market) ?? null} onSelect={onSelect} sub />
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A cell's tooltip names its own change. */
const THIS_CHANGE: TurnoverSubject = ["this change", "these changes"];

/**
 * The owner holding the most K-brand slots on the root list: its name (a
 * blue ticker chip only when it can be bought today), its slots against all
 * attributed K-brand slots a day — a 7-day mean, so said beside the figure,
 * which sits next to the latest day's count — and the change against 30 days
 * earlier, named as such; or, when a different owner held the most then, that
 * owner's name instead of a change. Each piece keeps its words on its line.
 */
function TopOwnerCell({ r, onSelect, sub = false }: { r: TopOwnerRead | null; onSelect?: (symbol: string) => void; sub?: boolean }) {
  // No owner named (too few days read in the window): the cell is blank.
  if (!r || !r.now) return null;
  const n = r.now;
  const c = r.change;
  // A change only where the gates pass; a different owner 30 days earlier is named (a complete fact); otherwise blank.
  // Its windows are the 30-day change's, so the Reads-as line's turnover clause covers it; each tooltip repeats it.
  const turnover = turnoverText([{ who: r.label, ...r.turnovers }], 1, THIS_CHANGE);
  const also = turnover ? `; ${turnover}` : "";
  // The level is labelled by its own window as well (framing point 4); the Reads-as line says it for every market at once.
  const level = turnoverText([{ who: r.label, ...(r.levelTurnovers ?? { dates: [], after: null }) }], 1, ["this 7-day level", "these 7-day levels"]);
  const change =
    c.delta != null ? (
      <span className="whitespace-nowrap" title={`${atLeast(n.meanSlots, 1)} a day against ${atLeast(r.then!.meanSlots, 1)} ${SHELF_LOOKBACK_DAYS} days earlier${also}`}>
        <span className={`num ${MOVEMENT_TONE[c.direction!].text}`}>{slotChange(c.delta)}</span> <span className="text-micro text-text-faint">vs {SHELF_LOOKBACK_DAYS} days earlier</span>
      </span>
    ) : c.why === "owner_changed" ? (
      <span className="text-micro text-text-faint" title={c.detail ? `${c.detail}${also}` : turnover ?? undefined}>
        {SHELF_LOOKBACK_DAYS} days earlier: {c.previous?.name}
      </span>
    ) : null;
  return keepTogetherIn(
    <span className={`flex flex-wrap items-baseline gap-x-1.5 ${sub ? "text-label" : "text-data"}`} title={TOP_OWNER_RULE}>
      {sub && <span className="text-micro uppercase tracking-wider text-text-faint">Top owner</span>}
      <CompanyName id={n.id} className="text-text">
        {n.name}
      </CompanyName>
      {r.tiedWith.length > 0 && <span className="text-micro text-text-faint">tied with {r.tiedWith.map((o) => o.name).join(", ")}</span>}
      {/* A parent's ticker names the parent, as the Brands tile's Ticker does: a bare 001040.KS beside CJ Olive Young would read as the retailer's own. */}
      {n.tradable && n.ticker && (
        <>
          {n.viaName && <span className="whitespace-nowrap text-micro text-text-faint">via {n.viaName}</span>}
          <button
            type="button"
            onClick={onSelect ? () => onSelect(n.ticker!) : undefined}
            title={`${n.name}${n.viaName ? ` (via ${n.viaName})` : ""} — open the ${n.ticker} chart`}
            className={`num rounded-full border px-1 text-micro font-semibold ${TICKER_CHIP}`}
          >
            {n.ticker}
          </button>
        </>
      )}
      {/* The level's basis, as Korea's share prints it: its dates and the days read in them; its own turnover label in the tooltip. */}
      <span className="num text-micro text-text-faint" title={level ? `${level.charAt(0).toUpperCase()}${level.slice(1)}.` : undefined}>
        <span className="whitespace-nowrap">{atLeast(n.meanSlots, 1)} of {atLeast(n.meanK, 1)} K-brand slots a day</span>{" "}
        <span className="whitespace-nowrap">
          ({SHELF_WINDOW_DAYS}-day mean{r.window ? `, ${daySpan(r.window)}${r.window.days < SHELF_WINDOW_DAYS ? `, ${r.window.days} of ${SHELF_WINDOW_DAYS} days read` : ""}` : ""})
        </span>
      </span>
      {change}
    </span>
  );
}

/** "5–11 Oct", "29 Sep – 5 Oct": a window in the board's date style. */
const daySpan = (w: { from: string; to: string }) =>
  w.from.slice(0, 7) === w.to.slice(0, 7) ? `${Number(w.from.slice(8, 10))}–${dayMonthLabel(w.to)}` : `${dayMonthLabel(w.from)} – ${dayMonthLabel(w.to)}`;

/** The 30-day change where its gates pass (SHELF_RULE); otherwise a blank cell. A turnover its windows span is said in the Reads-as line, and in the tooltip. */
function ShelfChangeCell({ m }: { m: Pick<ShelfMarketRead, "change" | "label" | "turnovers"> }) {
  const c = m.change;
  if (c.delta == null) return null;
  const dir = shelfDirection(c.delta)!;
  const turnover = turnoverText([{ who: m.label, ...m.turnovers }], 1, THIS_CHANGE);
  return (
    // nowrap: at 320 "flat" and "(+0.1)" broke onto two lines.
    <span className={`whitespace-nowrap ${MOVEMENT_TONE[dir].text}`} title={`${atLeast(c.now.k!, 1)} a day over ${daySpan(c.now)}, against ${atLeast(c.then.k!, 1)} over ${daySpan(c.then)}${turnover ? `; ${turnover}` : ""}`}>
      {slotChange(c.delta)}
    </span>
  );
}

/* ── brands ─────────────────────────────────────────────────────────── */

const BRAND_INDEX = buildIndex(KBEAUTY_COMPANIES);

function BrandsFigures({ b, onSelect }: { b: NonNullable<ReturnType<typeof brandsRead>>; onSelect?: (symbol: string) => void }) {
  const asOf = b.latestDate ?? undefined;
  return keepTogetherIn(
    <div className="space-y-1.5 text-data">
      {b.lede ? (
        <div>
          <span className="block text-micro uppercase tracking-wider text-text-faint">Moved most</span>
          <span className="text-lg font-semibold leading-tight">
            <BrandName brand={b.lede.top.brand} asOf={asOf} className="text-text" />
          </span>{" "}
          <Ticker brand={b.lede.top.brand} asOf={asOf} onSelect={onSelect} />
          <span className="block text-label text-text-dim">{describeMovement(b.lede.top)}</span>
        </div>
      ) : (
        <p className="text-xs text-text-dim">No K-brand moved between the last two reads.</p>
      )}
      {b.entrants.length > 0 && (
        <p className="text-label text-text-dim">
          <span className="text-micro uppercase tracking-wider text-text-faint">New or returning </span>
          {b.entrants.slice(0, 4).map((e, i) => (
            <span key={e.brand}>
              {i > 0 && ", "}
              <BrandName brand={e.brand} asOf={asOf} className="text-text" /> <span className={`num ${MOVEMENT_TONE.up.text}`}>+{e.entries}</span>
            </span>
          ))}
          {b.entrants.length > 4 && <span className="text-text-faint">, {b.entrants.length - 4} more</span>}
        </p>
      )}
      {b.climb && (
        <p className="text-label text-text-dim">
          <span className="text-micro uppercase tracking-wider text-text-faint">Largest single climb </span>
          <BrandName brand={b.climb.brand} asOf={asOf} className="text-text" /> <span className={`num ${MOVEMENT_TONE.up.text}`}>▲{b.climb.ranks}</span>
        </p>
      )}
    </div>
  );
}

/**
 * The ticker that carries a brand — blue, because it can be bought — or its
 * ownership state when nothing can. The same resolution the Shelf lede uses.
 */
function Ticker({ brand, asOf, onSelect }: { brand: string; asOf?: string; onSelect?: (symbol: string) => void }) {
  const res = resolveBrand(BRAND_INDEX, brand, asOf ?? "");
  // An owner that is not established shows no ticker and no chip.
  if (!res || !ownerEstablished(res)) return null;
  const { ticker, via } = exposureOf(res);
  if (ticker) {
    // One no-wrap unit, the ticker held to the words before it (keepTogether's rule): a no-break space does not hold a button.
    return (
      <span className="whitespace-nowrap">
        {/* The listed group named, as everywhere a ticker is a parent's ("via CJ Corp"); the title printed "[object Object]". */}
        {via && <span className="whitespace-nowrap text-micro text-text-faint">via {via.nameEn} </span>}
        <button
          type="button"
          onClick={onSelect ? () => onSelect(ticker) : undefined}
          title={`${res.company.nameEn}${via ? ` (via ${via.nameEn})` : ""} — open the chart`}
          className={`num rounded-full border px-1 text-micro font-semibold ${TICKER_CHIP}`}
        >
          {ticker}
        </button>
      </span>
    );
  }
  const chip = EXPRESSION_CHIP[res.expression];
  return (
    <span className={`rounded-full border px-1 text-micro font-semibold tracking-wider ${chip.cls}`} title={chip.title}>
      {chip.short}
    </span>
  );
}

/* ── stocks ─────────────────────────────────────────────────────────── */

function StocksFigures({ s }: { s: StocksRead }) {
  const W = 240;
  const H = 52;
  const geo = s.spark ? sparkPaths([s.spark.all, s.spark.kospi, s.spark.kosdaq], W, H) : null;
  return (
    <div>
      {geo && s.spark && (
        <figure>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-14 w-full" role="img" aria-label="K-beauty equal-weight line against KOSPI and KOSDAQ, last year, rebased to 100">
            <line x1={0} x2={W} y1={geo.y100} y2={geo.y100} className="stroke-border" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            {geo.paths[1] && <path d={geo.paths[1]} fill="none" className="stroke-faint-mark" strokeWidth={1.2} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />}
            {geo.paths[2] && <path d={geo.paths[2]} fill="none" className="stroke-faint-mark" strokeWidth={1.2} strokeDasharray="1 2.5" vectorEffect="non-scaling-stroke" />}
            {geo.paths[0] && <path d={geo.paths[0]} fill="none" className="stroke-text" strokeWidth={1.6} vectorEffect="non-scaling-stroke" />}
          </svg>
          <figcaption className="mt-0.5 flex flex-wrap gap-x-3 text-micro text-text-faint">
            <span>
              <i aria-hidden className="mr-1 inline-block h-0.5 w-3 bg-text align-middle" />K-beauty, {s.members.n} names
            </span>
            {s.spark.kospi && (
              <span>
                <i aria-hidden className="mr-1 inline-block w-3 border-t border-dashed border-faint-mark align-middle" />KOSPI
              </span>
            )}
            {s.spark.kosdaq && (
              <span>
                <i aria-hidden className="mr-1 inline-block w-3 border-t border-dotted border-faint-mark align-middle" />KOSDAQ
              </span>
            )}
            <span>1Y, rebased to 100</span>
          </figcaption>
        </figure>
      )}
      <table className="mt-2 w-full border-collapse text-left">
        <caption className="sr-only">Price returns of the K-beauty equal-weight line, KOSPI and KOSDAQ</caption>
        <thead>
          <tr className="border-b border-border text-micro uppercase tracking-wider text-text-faint">
            <th scope="col" className="py-1 pr-2 font-semibold">
              <span className="sr-only">Line</span>
            </th>
            {s.periods.map((p) => (
              <th key={p.id} scope="col" className="py-1 pl-2 text-right font-semibold" title={p.detail}>
                {p.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {s.rows.map((r) => (
            <tr key={r.id} className="border-b border-border/50 text-data last:border-0">
              <th scope="row" className={`py-0.5 pr-2 text-left font-normal ${r.id === "all" ? "text-text" : "text-text-dim"}`}>
                {r.id === "all" ? "K-beauty" : r.label}
              </th>
              {s.periods.map((p) => (
                <td key={p.id} className={`num py-0.5 pl-2 text-right ${moveText(r.returns[p.id])}`}>
                  {r.returns[p.id] != null ? formatPct(r.returns[p.id]) : ""}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ── companies ──────────────────────────────────────────────────────── */

/** The entries a tile's names letter, in the payload's order, each once. */
function groupEntries(r: CompaniesRead, entries: readonly EntryMark[]): EntryMark[] {
  const used = new Set([...r.faster, ...r.slower, ...r.level].flatMap((c) => c.marks ?? []));
  return entries.filter((e) => used.has(e.letter));
}

function CompanyGroups({ r, entries }: { r: CompaniesRead; entries: readonly EntryMark[] }) {
  const withPp = (xs: CompanyGroupEntry[]) =>
    xs.map((c, i) => (
      <span key={c.companyId}>
        {i > 0 && " · "}
        <CompanyName id={c.companyId} className="text-text">
          {c.name}
        </CompanyName>{" "}
        {/* Each name carries its filed period, so 2Q26 and H1 2026 are never pooled silently. */}
        <span className="text-label text-text-faint">{c.filed}</span>{" "}
        <span className={`num ${moveText(c.pp == null ? null : c.pp / 100)}`}>{formatPp(c.pp)}</span>
        <Mark letters={c.marks} entries={entries} />
      </span>
    ));
  return (
    <div className="space-y-1.5 text-data">
      <Group label="Compared revenue growth above their markets" empty="none">
        {r.faster.length ? withPp(r.faster) : null}
      </Group>
      <Group label="Compared revenue growth below their markets" empty="none">
        {r.slower.length ? withPp(r.slower) : null}
      </Group>
      {r.level.length > 0 && <Group label="Level, to one decimal">{withPp(r.level)}</Group>}
    </div>
  );
}

function Group({ label, empty, children }: { label: string; empty?: string; children: ReactNode }) {
  return (
    <div>
      <span className="block text-micro uppercase tracking-wider text-text-faint">{label}</span>
      {children ?? <span className="text-text-faint">{empty}</span>}
    </div>
  );
}

/* ── what changed ───────────────────────────────────────────────────── */

const SOURCE: Record<ChangeSource, { label: string; tab: BoardTab; view?: ShelfView }> = {
  exports: { label: "Exports", tab: "exports" },
  shelf: { label: "Shelf", tab: "shelf", view: "history" },
  brands: { label: "Brands", tab: "shelf", view: "movement" },
  stocks: { label: "Stocks", tab: "companies" },
  companies: { label: "Companies", tab: "companies" },
};

function ChangesTile({
  window: w,
  lines,
  pending,
  companiesTracked,
  go,
}: {
  window: ReturnType<typeof useOverviewVisit>["window"];
  lines: ChangeLine[];
  pending: boolean;
  companiesTracked: boolean;
  go: (tab: BoardTab, view?: ShelfView) => (() => void) | undefined;
}) {
  return (
    <section className="flex min-w-0 flex-col rounded-lg border border-border bg-panel p-3">
      <header>
        <h3 className="text-data font-semibold uppercase tracking-wider text-text-dim">What changed</h3>
        <p className="mt-0.5 text-micro text-text-faint">{w ? sinceText(w) : "Reading this browser’s last visit…"}</p>
      </header>
      <ul className="mt-2 space-y-1.5">
        {lines.map((l, i) => {
          const s = SOURCE[l.source];
          const open = go(s.tab, s.view);
          return (
            <li key={`${l.source}-${i}`} className="text-label leading-snug">
              <button
                type="button"
                onClick={open}
                disabled={!open}
                className="mr-1.5 rounded-sm text-micro font-semibold uppercase tracking-wider text-text-faint transition-colors hover:text-accent-2 focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent-2 disabled:hover:text-text-faint"
                title={`Open ${s.label}`}
              >
                {s.label}
              </button>
              <span className="text-text-dim">
                <Marked text={l.text} plain={(p) => <TurnoverTerm text={p} />} />
              </span>
            </li>
          );
        })}
        {pending && <li className="text-label text-text-faint">Some sources are still loading…</li>}
      </ul>
      {w && !companiesTracked && <p className="mt-auto pt-2 text-micro leading-snug text-text-faint">{CHANGES_FOOTER}</p>}
    </section>
  );
}

/* ── exports and the Amazon shelf ───────────────────────────────────── */

/**
 * Rows only where both facts are complete (overview.crossCheck); while either
 * feed is still loading, the rows are not drawn. With no complete row the
 * section is left out (the caller). Each fact carries its own dates and its
 * own up/down/flat colour; nothing joins the two.
 */
function ExportsAndShelf({
  rows,
  pending,
  failed,
}: {
  rows: CrossRow[];
  pending: boolean;
  /** The lines of the feeds that did not load: the rows need both. */
  failed: string[];
}) {
  // One clause under the rows for every Amazon change that spans a market-wide turnover, the date named once.
  const turnover = crossShelfTurnoverSentence(rows);
  return keepTogetherIn(
    <section className="border-t border-border px-4 pb-5 pt-4">
      <header className="mb-2">
        <h3 className="text-data font-semibold uppercase tracking-wider text-text-dim">Exports and the Amazon shelf, by market</h3>
        <p className="mt-0.5 max-w-[120ch] text-label leading-snug text-text-faint">{EXPORTS_SHELF_LEDE}</p>
      </header>

      {pending ? (
        <Pending what="exports and the Amazon shelf" />
      ) : failed.length ? (
        <div className="space-y-0.5">
          {failed.map((line) => (
            <p key={line} className="text-data text-text-dim">
              {line}
            </p>
          ))}
        </div>
      ) : (
        <>
          <dl className="divide-y divide-border/60 border-y border-border/60">
            {rows.map((r) => (
              <div key={r.def.key} className="grid gap-x-4 gap-y-0.5 py-1.5 text-data md:grid-cols-[10rem_1fr]">
                <dt className="font-semibold text-text">{r.def.label}</dt>
                <dd className="space-y-0.5">
                  <ExportsFact r={r} />
                  <ShelfFacts r={r} />
                </dd>
              </div>
            ))}
          </dl>
          {turnover && (
            <p className="mt-2 max-w-[120ch] text-label leading-snug text-text-dim">
              <TurnoverTerm text={turnover} />
            </p>
          )}
        </>
      )}

      <p className="mt-3 max-w-[120ch] text-label leading-snug text-text-faint">
        <span className="font-semibold text-text-dim">The shelf rule.</span> {SHELF_RULE}
      </p>
    </section>
  );
}

function ExportsFact({ r }: { r: CrossRow }) {
  const f = crossExportsFact(r);
  return (
    <p className="text-text-dim">
      {f.label}: <span className={`num font-semibold ${MOVEMENT_TONE[f.direction].text}`}>{f.value}</span>
    </p>
  );
}

function ShelfFacts({ r }: { r: CrossRow }) {
  return keepTogetherIn(
    <>
      {crossShelfFacts(r).map((f) => (
        <p key={f.label} className="text-text-dim">
          {f.label}:{" "}
          {f.values.map((v, i) => (
            <span key={v.market} className="whitespace-nowrap">
              {i > 0 && ", "}
              {v.name && `${v.name} `}
              <span className={`num font-semibold ${MOVEMENT_TONE[v.direction].text}`}>{v.value}</span>
            </span>
          ))}
        </p>
      ))}
    </>
  );
}
