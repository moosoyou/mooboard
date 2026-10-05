"use client";

import { Fragment, useEffect, useMemo, type ReactNode } from "react";
import { DeltaText } from "./ExportsBits";
import { BrandName, CompanyName } from "./ReferenceLinks";
import { HISTORY_COMPANIES, type BoardTab, type HistoryCompanyId, type ShelfView } from "@/lib/kbeauty/boardTabs";
import type { LinkProps } from "./links";
import { buildIndex, exposureOf, resolveBrand } from "@/lib/kbeauty/bridge";
import { niceDate } from "@/lib/kbeauty/equityIndex";
import {
  SHELF_LOOKBACK_DAYS,
  SHELF_NODE,
  SHELF_WINDOW_DAYS,
  brandsRead,
  companiesRead,
  crossCheck,
  demandRead,
  largestOwner,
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
  AGREEMENT_RULE,
  SHELF_RULE,
  WITHHELD_SHORT,
  breadthChangeLines,
  breadthLine,
  brandsChangeLines,
  brandsChips,
  brandsText,
  clocksText,
  companiesChangeLines,
  companiesChips,
  companiesText,
  crossReadText,
  demandChips,
  demandText,
  exportsCellText,
  exportsChangeLines,
  ownerChangeLines,
  shelfChangeLines,
  shelfChips,
  shelfText,
  sinceText,
  slots,
  stocksChangeLines,
  stocksText,
  type ChangeLine,
  type ChangeSource,
  type QualityChip,
  type ReadsAs,
} from "@/lib/kbeauty/overviewText";
import { describeMovement } from "@/lib/kbeauty/shelfLede";
import { EXPRESSION_CHIP, MOVEMENT_TONE, TICKER_CHIP, moveText } from "@/lib/kbeauty/signal";
import { formatPct, formatPp, formatUsd } from "@/lib/kbeauty/tradeFormat";
import { dayMonthLabel, monthLabel } from "@/lib/kbeauty/tradePeriods";
import { KBEAUTY_COMPANIES } from "@/lib/kbeauty/universe";
import { useCompanies } from "@/lib/kbeauty/useCompanies";
import { useEquityIndex } from "@/lib/kbeauty/useEquityIndex";
import { useLadders } from "@/lib/kbeauty/useLadders";
import { useOverviewVisit } from "@/lib/kbeauty/useOverviewVisit";
import { useShelfHistory } from "@/lib/kbeauty/useShelfHistory";
import { useTrade } from "@/lib/kbeauty/useTrade";

/**
 * Overview — the board's default tab: one screen across every source the
 * board reads, for a reader who has a minute.
 *
 *  · FIVE TILES, one per source, each with its OWN as-of date — Exports
 *    (Korea Customs, monthly; called "demand" in the code's identifiers, but
 *    shipments are not demand, so never on screen), Shelf (Amazon K-brand
 *    slots, daily), Brands (the latest pair of captures), Stocks (the K-beauty
 *    equal-weight line, KRX closes) and Companies (filed revenue against
 *    export markets, half-yearly filings — the one tile that combines two
 *    sources, under the rule its tab prints). Each carries a "Reads as" sentence from a fixed
 *    template (lib/kbeauty/overviewText.ts — never generated text), always
 *    with its limit, and amber chips where its coverage is thin. Each links
 *    to the tab or view it summarises.
 *  · A CROSS-CHECK BY MARKET that puts exports beside the shelf and says only
 *    whether the two DIRECTIONS agree, diverge or cannot be compared. It
 *    states the two clocks, because a monthly series with a fortnight's lag
 *    and a daily ladder do not describe the same weeks.
 *  · WHAT CHANGED since the reader last looked, remembered per browser.
 *
 * NO COMPOSITE SCORE, no ranking, no verdict. Every number here is one a tab
 * already shows (or a mean or difference of them, under a rule printed on
 * this screen), so nothing on the Overview can disagree with the tab behind
 * it. The arithmetic is lib/kbeauty/overview.ts, pinned by tests; this file
 * lays it out.
 *
 * EVERY FEED FAILS ON ITS OWN. Five queries, five tiles: one that is loading
 * or failed renders its own state and the other four still read. The
 * queries are the tabs' own (same keys), so opening a tab after the Overview
 * costs nothing.
 *
 * HUE, as everywhere on the board: green/red only for movement (through
 * signal.ts, with its flat bands), blue only for a ticker you can buy, amber
 * only for a read that is situationally weak; the sparkline is neutral, and
 * links and the selected state keep accent-2.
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
  const history = useShelfHistory(SHELF_NODE);
  const ladders = useLadders();
  const eq = useEquityIndex();
  const comp = useCompanies();
  const visit = useOverviewVisit();

  const tradeData = trade.data && trade.data.periods.length ? trade.data : null;
  const demand = useMemo(() => (tradeData ? demandRead(tradeData.bases.all, tradeData.periods, tradeData.destinations) : null), [tradeData]);
  const markets = useMemo(() => (history.data ? shelfMarkets(history.data) : null), [history.data]);
  const owners = useMemo(() => (history.data ? largestOwner(history.data) : null), [history.data]);
  const brands = useMemo(() => (ladders.data?.latest && Object.keys(ladders.data.latest).length ? brandsRead(ladders.data.latest, ladders.data.prior) : null), [ladders.data]);
  const stocks = useMemo(() => (eq.data ? stocksRead(eq.data) : null), [eq.data]);
  const companies = useMemo(() => (comp.data ? companiesRead(comp.data) : null), [comp.data]);
  const rows = useMemo(
    () => crossCheck(tradeData && demand ? { cube: tradeData.bases.all, periods: tradeData.periods, end: demand.lede.world.index } : null, markets),
    [tradeData, demand, markets],
  );

  // What the reader saw, for the next visit's change list. Only parts that
  // loaded are written; a part that failed keeps its previous snapshot.
  const { saveSnapshot } = visit;
  useEffect(() => {
    if (demand || comp.data) saveSnapshot(snapshotOf({ demand, companies: comp.data ?? null }));
  }, [demand, comp.data, saveSnapshot]);

  const go = (tab: BoardTab, view?: ShelfView) => (onOpen ? () => onOpen(tab, view) : undefined);

  return (
    <div className="relative h-full overflow-y-auto">
      <header className="border-b border-border px-4 py-2">
        <h2 className="text-sm font-semibold text-text">Overview</h2>
        <p className="mt-0.5 max-w-[120ch] text-label leading-snug text-text-dim">
          What each source says, on its own clock and as-of date. Every “Reads as” line is a fixed template with its limit. Sources are not netted into a score; only the
          Companies tile combines two (exports weighted by each company’s filed revenue mix), under the rule printed on that tab — there is no composite score.
        </p>
      </header>

      {trade.data?.banner && (
        <div role="note" className="sticky top-0 z-20 border-b-2 border-caution-mark bg-panel px-4 py-1.5">
          <p className="text-sm font-bold uppercase tracking-wider text-caution">{trade.data.banner} — exports</p>
        </div>
      )}

      <div className="grid gap-3 px-3 py-3 sm:px-4 md:grid-cols-2 xl:grid-cols-3">
        {/* ── Companies — the headline tile: outgrowing or lagging their markets ── */}
        <Tile
          kicker="Companies"
          source="revenue vs their markets"
          asOf={companies?.periods[0] ? `filings ${companies.periods[0].label.split(" vs ")[0]}` : undefined}
          asOfTitle={companies ? companies.periods.map((p) => `${p.label}: ${p.names.join(", ")}`).join("\n") : undefined}
          open={go("companies")}
          openLabel="Companies"
        >
          {comp.isPending ? (
            <Pending what="filings, exports and closes" />
          ) : comp.isError ? (
            <Failed what="the companies view" message={comp.error.message} />
          ) : !companies ? null : (
            <>
              {comp.data?.exports.banner && <p className="mb-1 text-label font-semibold text-caution">{comp.data.exports.banner}</p>}
              <CompanyGroups r={companies} />
              <ReadsAsBlock r={companiesText(companies)} />
            </>
          )}
          <Chips chips={companies ? companiesChips(companies) : []} />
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

        {/* ── Exports ── */}
        <Tile
          kicker="Exports"
          source="Korea Customs, FOB USD"
          asOf={demand ? `through ${monthLabel(demand.lede.period)}` : undefined}
          asOfTitle={trade.data?.status.header}
          open={go("exports")}
          openLabel="Exports"
        >
          {trade.isPending ? (
            <Pending what="the export series" />
          ) : trade.isError ? (
            <Failed what="exports" message={trade.error.message} />
          ) : !tradeData ? (
            // Not connected, nothing banked, a failed first fetch: the feed's own words.
            <p className={`text-xs ${trade.data.status.state === "fetch_failed" || trade.data.status.state === "stale" ? "text-caution" : "text-text-dim"}`}>{trade.data.status.message}</p>
          ) : !demand ? (
            <p className="text-xs text-text-dim">No complete month of World exports on the all-cosmetics basis yet — nothing is shown rather than a partial total.</p>
          ) : (
            <>
              <Big value={formatUsd(demand.lede.world.usd)} sub={`${monthLabel(demand.lede.period)} · all cosmetics, World`} />
              <dl className="mt-2 grid grid-cols-3 gap-2">
                <Stat label="YoY">
                  <DeltaText className="num" d={demand.lede.world.yoy.delta} />
                </Stat>
                <Stat label="3-month YoY">
                  <DeltaText className="num" d={demand.lede.world.yoy3mma} />
                </Stat>
                <Stat label="Highest 3-month YoY">
                  {demand.lede.fastest ? (
                    <>
                      <span className="text-text-dim">{demand.lede.fastest.label}</span> <DeltaText className="num" d={{ pct: demand.lede.fastest.pct, why: null }} />
                    </>
                  ) : (
                    <span className="text-text-faint">—</span>
                  )}
                </Stat>
              </dl>
              <BreadthLine demand={demand} />
              {tradeData && <DemandBars months={recentMonths(tradeData.bases.all, tradeData.periods, demand.lede.world.index)} />}
              <ReadsAsBlock r={demandText(demand)} />
            </>
          )}
          <Chips chips={trade.data ? demandChips(demand, trade.data.status) : []} />
        </Tile>

        {/* ── Shelf ── */}
        <Tile
          kicker="Shelf"
          source="Amazon Beauty · Top 100"
          asOf={markets ? newest(markets) : undefined}
          asOfTitle="Newest ladder read; a market read on an earlier day says so in its row."
          open={go("shelf", "history")}
          openLabel="Shelf · History"
        >
          {history.isPending ? (
            <Pending what="the banked ladders" />
          ) : history.isError ? (
            <Failed what="shelf history" message={history.error.message} />
          ) : !markets?.some((m) => m.latest) ? (
            <p className="text-xs text-text-dim">No ladder banked on this node yet — nothing is shown rather than a zero.</p>
          ) : (
            <>
              <ShelfTable markets={markets} owners={owners} onSelect={onSelect} />
              <ReadsAsBlock r={shelfText(markets, owners ?? undefined)} />
            </>
          )}
          <Chips chips={markets ? shelfChips(markets) : []} />
        </Tile>

        {/* ── Brands ── */}
        <Tile
          kicker="Brands"
          source="latest pair of captures"
          asOf={brands?.latestDate ? (brands.priorDate ? `${dayMonthLabel(brands.priorDate)} → ${dayMonthLabel(brands.latestDate)}` : dayMonthLabel(brands.latestDate)) : undefined}
          asOfTitle={ladders.data?.source === "fixture" ? "Demo snapshot — the collector has not run" : "Each market's latest capture against its prior one"}
          open={go("shelf", "movement")}
          openLabel="Shelf · Movement"
        >
          {ladders.isPending ? (
            <Pending what="the ladders" />
          ) : ladders.isError ? (
            <Failed what="the ladders" message={ladders.error.message} />
          ) : !brands ? (
            <p className="text-xs text-text-dim">No captures available yet.</p>
          ) : (
            <>
              {ladders.data?.source === "fixture" && <p className="mb-1 text-label font-semibold text-caution">Demo snapshot — the collector has not run; not live data.</p>}
              <BrandsFigures b={brands} onSelect={onSelect} />
              <ReadsAsBlock r={brandsText(brands)} />
            </>
          )}
          <Chips chips={brands ? brandsChips(brands) : []} />
        </Tile>

        {/* ── Stocks ── */}
        <Tile kicker="Stocks" source="K-beauty equal-weight line, KRX closes" asOf={stocks ? `${niceDate(stocks.asOf)} close` : undefined} open={go("companies")} openLabel="Companies">
          {eq.isPending ? (
            <Pending what="daily closes" />
          ) : eq.isError ? (
            <Failed what="the K-beauty price line" message={eq.error.message} />
          ) : !stocks ? (
            <p className="text-xs text-text-dim">The K-beauty equal-weight line is not in this read.</p>
          ) : (
            <>
              <StocksFigures s={stocks} />
              <ReadsAsBlock r={stocksText(stocks)} />
            </>
          )}
          <Chips chips={stocks?.cautions ?? []} />
        </Tile>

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
                  ...brandsChangeLines(brands, visit.window.since),
                  ...stocksChangeLines(eq.data ?? null, visit.window.since),
                  ...companiesChangeLines(comp.data ?? null, visit.window.prevSnap),
                ]
              : []
          }
          pending={[trade, history, ladders, eq, comp].some((q) => q.isPending)}
          companiesTracked={!!visit.window?.prevSnap?.companies}
          go={go}
        />
      </div>

      <CrossCheck rows={rows} pending={trade.isPending || history.isPending} exportsPeriod={demand?.lede.period ?? null} shelfLatest={markets ? newestIso(markets) : null} />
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
  return (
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

/** A failed read is a caution, never an empty finding — and never the down-red. */
function Failed({ what, message }: { what: string; message: string }) {
  return (
    <div>
      <p className="text-xs text-caution">Couldn’t load {what} — a failed read, not a finding. Nothing is shown because nothing could be read.</p>
      <p className="mt-0.5 break-words text-micro text-text-faint">{message}</p>
    </div>
  );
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

function ReadsAsBlock({ r }: { r: ReadsAs }) {
  return (
    <div className="mt-auto pt-2">
      <p className="border-t border-border pt-2 text-xs leading-snug text-text">
        <span className="mr-1.5 text-micro font-semibold uppercase tracking-wider text-text-faint">Reads as</span>
        {r.text}
      </p>
      <p className="mt-1 text-label leading-snug text-text-faint">
        <span className="font-semibold text-text-dim">Limit.</span> {r.limit}
      </p>
    </div>
  );
}

/** Amber, always: a chip on the Overview exists only to say a read is thin. */
function Chips({ chips }: { chips: QualityChip[] }) {
  if (!chips.length) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-1" aria-label="Data quality">
      {chips.map((c) => (
        <li key={c.label} title={c.title} className="rounded border border-caution-mark bg-caution-tint px-1 text-micro font-semibold text-caution">
          {c.label}
          <span className="sr-only">: {c.title}</span>
        </li>
      ))}
    </ul>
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
function DemandBars({ months }: { months: { period: string; value: number | null }[] }) {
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
            <rect key={m.period} x={i * bw + bw * 0.15} width={bw * 0.7} y={H - (m.value / max) * H} height={(m.value / max) * H} className={i === months.length - 1 ? "fill-text" : "fill-text-faint/50"}>
              <title>{`${monthLabel(m.period)}: ${formatUsd(m.value)}`}</title>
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

/**
 * The Exports tab's breadth count, one line under the tile's three stats —
 * how many destination blocs rose on the 3-month YoY out of those read, and
 * the largest contributing bloc only under that tab's rule. While blocs are
 * unread it carries an amber chip naming them.
 */
function BreadthLine({ demand }: { demand: NonNullable<ReturnType<typeof demandRead>> }) {
  const b = breadthLine(demand);
  if (!b) return null;
  return (
    <p className="mt-2 text-label leading-snug text-text-dim">
      {b.text}
      {b.chip && (
        <>
          {" "}
          <span title={b.chip.title} className="inline-block whitespace-nowrap rounded border border-caution-mark bg-caution-tint px-1 text-micro font-semibold text-caution">
            {b.chip.label}
            <span className="sr-only">: {b.chip.title}</span>
          </span>
        </>
      )}
    </p>
  );
}

/* ── shelf ──────────────────────────────────────────────────────────── */

const TOP_OWNER_RULE = `Top owner: the owner with the most attributed K-brand slots a read day over the ${SHELF_WINDOW_DAYS} days to the newest read day, as a mean of slots against all attributed K-brand slots; its change is against the ${SHELF_WINDOW_DAYS} days ending ${SHELF_LOOKBACK_DAYS} days earlier, under the 30-day change's own rule. Where a different owner held the most then, it is named instead of a change.`;

function ShelfTable({ markets, owners, onSelect }: { markets: ShelfMarketRead[]; owners: TopOwnerRead[] | null; onSelect?: (symbol: string) => void }) {
  const top = newestIso(markets);
  const ownerOf = new Map((owners ?? []).map((o) => [o.market, o]));
  // A container query, not a viewport one: the tile is a third of the screen
  // at xl and half at md, so it is narrow at every viewport. The owner gets a
  // column only where the TILE is wide enough; elsewhere it is a sub-line.
  return (
    <div className="@container">
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">Mapped Korean brands on each latest Amazon Beauty Top 100 ladder, the 30-day change, and the owner holding the most K-brand slots</caption>
        <thead>
          <tr className="border-b border-border text-micro uppercase tracking-wider text-text-faint">
            <th scope="col" className="py-1 pr-2 font-semibold">Market</th>
            <th scope="col" className="py-1 pr-2 text-right font-semibold" title="Attributed K-brand slots of the top 100 on the latest read day — a floor">
              K-brand slots
            </th>
            <th scope="col" className="py-1 pr-2 text-right font-semibold" title={SHELF_RULE}>
              30-day
            </th>
            <th scope="col" className="py-1 pr-2 text-right font-semibold" title="Mapped brands with at least one slot on the latest ladder">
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
                <td className="num py-0.5 pr-2 text-right text-text">
                  {m.latest ? (
                    <span title={`${m.latest.k} attributed · ${m.latest.bare} bare (untitled) — a floor: untitled slots and brands the map does not know are not counted · ${m.latest.kt} with a listed owner you can buy`}>
                      {m.latest.k}
                      {m.latest.bare > 0 && <span className="text-micro text-text-faint"> +{m.latest.bare} bare</span>}
                    </span>
                  ) : (
                    <span className="text-caution">not read</span>
                  )}
                </td>
                <td className="num py-0.5 pr-2 text-right">
                  <ShelfChangeCell m={m} />
                </td>
                <td className="num py-0.5 pr-2 text-right text-text-dim">{m.latest ? m.brands.length : "—"}</td>
                {owners && (
                  <td className="hidden py-0.5 @lg:table-cell">
                    <TopOwnerCell r={ownerOf.get(m.market) ?? null} onSelect={onSelect} />
                  </td>
                )}
              </tr>
              {/* In a narrow tile the owner is a sub-line of its market's row. */}
              {owners && (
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

/**
 * The owner holding the most K-brand slots on the root ladder: its name (a
 * blue ticker chip only when it can be bought today), its slots against all
 * attributed K-brand slots a day, and the change over 30 days — or, when a
 * different owner held the most then, that owner's name instead of a change.
 */
function TopOwnerCell({ r, onSelect, sub = false }: { r: TopOwnerRead | null; onSelect?: (symbol: string) => void; sub?: boolean }) {
  if (!r || !r.now) {
    return (
      <span className="text-micro text-text-faint" title={r?.change.detail ?? undefined}>
        {sub ? "Top owner: " : ""}not named — too few days read
      </span>
    );
  }
  const n = r.now;
  const c = r.change;
  const change =
    c.delta != null ? (
      <span className={`num ${MOVEMENT_TONE[c.direction!].text}`} title={`${n.meanSlots.toFixed(1)} a day against ${r.then!.meanSlots.toFixed(1)} 30 days earlier`}>
        {slots(c.delta)}
      </span>
    ) : c.why === "owner_changed" ? (
      <span className="text-micro text-text-faint" title={c.detail ?? undefined}>
        was {c.previous?.name}
      </span>
    ) : c.why === "not_collected" ? (
      <span className="text-micro text-text-faint" title={c.detail ?? undefined}>
        under 30 days
      </span>
    ) : (
      <span className={`text-micro ${c.caution ? "text-caution" : "text-text-faint"}`} title={c.detail ?? undefined}>
        {c.why === "thin" ? "too few days" : "not comparable"}
      </span>
    );
  return (
    <span className={`flex flex-wrap items-baseline gap-x-1.5 ${sub ? "text-label" : "text-data"}`} title={TOP_OWNER_RULE}>
      {sub && <span className="text-micro uppercase tracking-wider text-text-faint">Top owner</span>}
      <CompanyName id={n.id} className="text-text">
        {n.name}
      </CompanyName>
      {r.tiedWith.length > 0 && <span className="text-micro text-text-faint">tied with {r.tiedWith.map((o) => o.name).join(", ")}</span>}
      {n.tradable && n.ticker && (
        <button type="button" onClick={onSelect ? () => onSelect(n.ticker!) : undefined} title={`${n.name} — open the chart`} className={`num rounded-full border px-1 text-micro font-semibold ${TICKER_CHIP}`}>
          {n.ticker}
        </button>
      )}
      <span className="num whitespace-nowrap text-micro text-text-faint">
        {n.meanSlots.toFixed(1)} of {n.meanK.toFixed(1)} K slots
      </span>
      {change}
    </span>
  );
}

function ShelfChangeCell({ m }: { m: Pick<ShelfMarketRead, "change"> }) {
  const c = m.change;
  if (c.delta != null) {
    const dir = shelfDirection(c.delta)!;
    return (
      <span className={MOVEMENT_TONE[dir].text} title={`${c.now.k!.toFixed(1)} a day over ${c.now.from} – ${c.now.to}, against ${c.then.k!.toFixed(1)} over ${c.then.from} – ${c.then.to}`}>
        {slots(c.delta)}
      </span>
    );
  }
  if (c.why === "not_collected") {
    return (
      <span className="text-micro text-text-faint" title={c.detail ?? undefined}>
        under 30 days
      </span>
    );
  }
  return (
    <span className="text-micro text-caution" title={c.detail ?? undefined}>
      {c.why === "thin" ? "too few days" : "not comparable"}
    </span>
  );
}

/* ── brands ─────────────────────────────────────────────────────────── */

const BRAND_INDEX = buildIndex(KBEAUTY_COMPANIES);

function BrandsFigures({ b, onSelect }: { b: NonNullable<ReturnType<typeof brandsRead>>; onSelect?: (symbol: string) => void }) {
  const asOf = b.latestDate ?? undefined;
  if (b.baseline) return <p className="text-xs text-text-dim">No usable prior capture — movement is unobserved, not zero.</p>;
  return (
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
        <p className="text-xs text-text-dim">No mapped brand moved between the last two captures.</p>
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
  if (!res) return null;
  const { ticker, via } = exposureOf(res);
  if (ticker) {
    return (
      <>
        {via && <span className="text-micro text-text-faint">via </span>}
        <button
          type="button"
          onClick={onSelect ? () => onSelect(ticker) : undefined}
          title={`${res.company.nameEn}${via ? ` (via ${via})` : ""} — open the chart`}
          className={`num rounded-full border px-1 text-micro font-semibold ${TICKER_CHIP}`}
        >
          {ticker}
        </button>
      </>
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
            {geo.paths[1] && <path d={geo.paths[1]} fill="none" className="stroke-text-faint" strokeWidth={1.2} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />}
            {geo.paths[2] && <path d={geo.paths[2]} fill="none" className="stroke-text-faint" strokeWidth={1.2} strokeDasharray="1 2.5" vectorEffect="non-scaling-stroke" />}
            {geo.paths[0] && <path d={geo.paths[0]} fill="none" className="stroke-text" strokeWidth={1.6} vectorEffect="non-scaling-stroke" />}
          </svg>
          <figcaption className="mt-0.5 flex flex-wrap gap-x-3 text-micro text-text-faint">
            <span>
              <i aria-hidden className="mr-1 inline-block h-0.5 w-3 bg-text align-middle" />K-beauty, {s.members.n} names
            </span>
            <span>
              <i aria-hidden className="mr-1 inline-block w-3 border-t border-dashed border-text-faint align-middle" />KOSPI
            </span>
            <span>
              <i aria-hidden className="mr-1 inline-block w-3 border-t border-dotted border-text-faint align-middle" />KOSDAQ
            </span>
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
              <th scope="row" className={`py-0.5 pr-2 text-left font-normal ${r.id === "all" ? "text-text" : "text-text-dim"}`} title={r.error}>
                {r.id === "all" ? "K-beauty" : r.label}
              </th>
              {s.periods.map((p) => (
                <td key={p.id} className={`num py-0.5 pl-2 text-right ${moveText(r.returns[p.id])}`}>
                  {formatPct(r.returns[p.id])}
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

function CompanyGroups({ r }: { r: CompaniesRead }) {
  const withPp = (xs: CompanyGroupEntry[]) =>
    xs.map((c, i) => (
      <span key={c.companyId}>
        {i > 0 && " · "}
        <CompanyName id={c.companyId} className="text-text">
          {c.name}
        </CompanyName>{" "}
        <span className={`num ${moveText(c.pp == null ? null : c.pp / 100)}`}>{formatPp(c.pp)}</span>
      </span>
    ));
  const names = (xs: CompanyGroupEntry[]) =>
    xs.map((c, i) => (
      <span key={c.companyId}>
        {i > 0 && ", "}
        <CompanyName id={c.companyId}>{c.name}</CompanyName>
      </span>
    ));
  const withheldWhys = [...new Set(r.withheld.map((w) => w.why))];
  return (
    <div className="space-y-1.5 text-data">
      <Group label="Compared revenue growth above their markets" empty="none">
        {r.faster.length ? withPp(r.faster) : null}
      </Group>
      <Group label="Compared revenue growth below their markets" empty="none">
        {r.slower.length ? withPp(r.slower) : null}
      </Group>
      {r.level.length > 0 && <Group label="Level, to one decimal">{withPp(r.level)}</Group>}
      {r.withheld.length > 0 && (
        <Group label={`Withheld · ${withheldWhys.map((w) => WITHHELD_SHORT[w]).join("; ")}`} caution>
          <span className="text-text-dim">{names(r.withheld)}</span>
        </Group>
      )}
      {r.notCompared.length > 0 && (
        <Group label="Not compared">
          <span className="text-text-dim">
            {r.notCompared.map((c, i) => (
              <span key={c.companyId}>
                {i > 0 && ", "}
                <CompanyName id={c.companyId}>{c.name}</CompanyName>
                <span className="text-text-faint"> — {c.why === "not_disclosed" ? "no regional split" : "no export comparator"}</span>
              </span>
            ))}
          </span>
        </Group>
      )}
    </div>
  );
}

function Group({ label, caution = false, empty, children }: { label: string; caution?: boolean; empty?: string; children: ReactNode }) {
  return (
    <div>
      <span className={`block text-micro uppercase tracking-wider ${caution ? "text-caution" : "text-text-faint"}`}>{label}</span>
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
              <span className={l.caution ? "text-caution" : "text-text-dim"}>{l.text}</span>
            </li>
          );
        })}
        {pending && <li className="text-label text-text-faint">Some sources are still loading…</li>}
      </ul>
      {w && !companiesTracked && (
        <p className="mt-auto pt-2 text-micro leading-snug text-text-faint">
          Which companies can be compared, and which export destinations are read, is tracked from your next visit in this browser. Stored in this browser only, never sent anywhere.
        </p>
      )}
    </section>
  );
}

/* ── cross-check ────────────────────────────────────────────────────── */

/**
 * While either feed is still loading, the rows are not drawn: a side that
 * has not arrived yet would otherwise read "not loaded" in amber — a
 * failure claimed of a read still in flight. Amber is kept for a read that
 * settled and failed.
 */
function CrossCheck({ rows, pending, exportsPeriod, shelfLatest }: { rows: CrossRow[]; pending: boolean; exportsPeriod: string | null; shelfLatest: string | null }) {
  return (
    <section className="border-t border-border px-4 pb-5 pt-4">
      <header className="mb-2">
        <h3 className="text-data font-semibold uppercase tracking-wider text-text-dim">Cross-check by market</h3>
        <p className="mt-0.5 max-w-[120ch] text-label leading-snug text-text-faint">
          Exports’ 3-month YoY beside the 30-day change in Amazon K-brand slots. The Read column says only whether the two directions agree, diverge or cannot be compared — it never weighs them.
        </p>
      </header>

      {pending ? (
        <Pending what="exports and the Amazon shelf" />
      ) : (
        <>
          {/* md and up: a table. */}
          <table className="hidden w-full border-collapse text-left md:table">
            <caption className="sr-only">Export growth and Amazon shelf change by market, and whether their directions agree</caption>
            <thead>
              <tr className="border-b border-border align-bottom text-micro font-semibold uppercase tracking-wider text-text-faint">
                <th scope="col" className="py-1.5 pr-3 font-semibold">Market</th>
                <th scope="col" className="py-1.5 pr-3 text-right font-semibold">
                  Exports
                  <span className="block font-normal normal-case tracking-normal">3-month YoY{exportsPeriod ? `, to ${monthLabel(exportsPeriod)}` : ""}</span>
                </th>
                <th scope="col" className="py-1.5 pr-3 font-semibold">
                  Amazon K-brand slots
                  <span className="block font-normal normal-case tracking-normal">30-day change, of 100</span>
                </th>
                <th scope="col" className="py-1.5 pr-3 font-semibold">
                  Brands charting
                  <span className="block font-normal normal-case tracking-normal">latest ladder</span>
                </th>
                <th scope="col" className="py-1.5 font-semibold">Read</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.def.key} className="border-b border-border/60 align-top text-data">
                  <th scope="row" className="py-1.5 pr-3 font-normal text-text">
                    {r.def.label}
                    {r.def.amazon.length > 1 && <span className="block text-micro text-text-faint">Amazon {r.def.amazon.map((m) => r.shelf.find((c) => c.market === m)?.label ?? m).join(", ")}</span>}
                  </th>
                  <td className="py-1.5 pr-3 text-right">
                    <ExportsCell r={r} />
                  </td>
                  <td className="py-1.5 pr-3">
                    <ShelfCells r={r} />
                  </td>
                  <td className="py-1.5 pr-3">
                    <BrandsCells r={r} />
                  </td>
                  <td className="py-1.5">
                    <ReadCell r={r} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Below md: one card per market. */}
          <div className="space-y-2 md:hidden">
            {rows.map((r) => (
              <div key={r.def.key} className="rounded-lg border border-border bg-panel p-2.5 text-data">
                <div className="flex items-baseline justify-between gap-2">
                  <b className="font-semibold text-text">{r.def.label}</b>
                  <ReadCell r={r} />
                </div>
                <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
                  <dt className="text-micro uppercase tracking-wider text-text-faint">Exports, 3-mo</dt>
                  <dd>
                    <ExportsCell r={r} />
                  </dd>
                  <dt className="text-micro uppercase tracking-wider text-text-faint">Amazon, 30-day</dt>
                  <dd>
                    <ShelfCells r={r} />
                  </dd>
                  <dt className="text-micro uppercase tracking-wider text-text-faint">Brands</dt>
                  <dd>
                    <BrandsCells r={r} />
                  </dd>
                </dl>
              </div>
            ))}
          </div>
        </>
      )}

      <p className="mt-3 max-w-[120ch] text-label leading-snug text-text-dim">
        <span className="font-semibold">Two clocks.</span> {clocksText(exportsPeriod, shelfLatest)}
      </p>
      <p className="mt-1 max-w-[120ch] text-label leading-snug text-text-faint">
        <span className="font-semibold text-text-dim">The read rule.</span> {AGREEMENT_RULE}
      </p>
      <p className="mt-1 max-w-[120ch] text-label leading-snug text-text-faint">
        <span className="font-semibold text-text-dim">The shelf rule.</span> {SHELF_RULE}
      </p>
    </section>
  );
}

function ExportsCell({ r }: { r: CrossRow }) {
  const c = exportsCellText(r);
  const tone = r.exports?.pct != null ? MOVEMENT_TONE[r.exports.direction!].text : c.caution ? "text-caution" : "text-text-faint";
  return (
    <span className={`num ${tone}`} title={c.title}>
      {c.text}
    </span>
  );
}

function ShelfCells({ r }: { r: CrossRow }) {
  if (!r.def.amazon.length) return <span className="text-text-faint">no Amazon marketplace read</span>;
  if (!r.shelf.length) return <span className="text-caution">shelf not loaded</span>;
  return (
    <span className="flex flex-wrap gap-x-3">
      {r.shelf.map((c) => (
        <span key={c.market}>
          {r.shelf.length > 1 && <span className="whitespace-nowrap text-text-dim">{c.label} </span>}
          {c.delta != null ? (
            <span className={`num ${MOVEMENT_TONE[c.direction!].text}`}>{slots(c.delta)}</span>
          ) : (
            <span className={`text-micro ${c.caution ? "text-caution" : "text-text-faint"}`} title={c.detail ?? undefined}>
              {c.detail ?? "withheld"}
            </span>
          )}
        </span>
      ))}
    </span>
  );
}

function BrandsCells({ r }: { r: CrossRow }) {
  if (!r.def.amazon.length || !r.shelf.length) return <span className="text-text-faint">—</span>;
  return (
    <span className="num text-text-dim">
      {r.shelf.map((c, i) => (
        <span key={c.market} title={c.date ? `${c.label}: mapped brands on the ${dayMonthLabel(c.date)} ladder — a floor` : `${c.label}: no ladder read`}>
          {i > 0 && " · "}
          {r.shelf.length > 1 && <span className="text-text-faint">{c.label} </span>}
          {c.brands ?? "—"}
        </span>
      ))}
    </span>
  );
}

/** Neutral words: agreeing is not good news and diverging is not bad news. */
function ReadCell({ r }: { r: CrossRow }) {
  const t = crossReadText(r);
  return (
    <span>
      <span className={`whitespace-nowrap ${r.read === "na" ? "text-text-faint" : "font-semibold text-text"}`}>{t.label}</span>
      {t.reason && <span className="text-micro text-text-faint"> — {t.reason}</span>}
    </span>
  );
}
