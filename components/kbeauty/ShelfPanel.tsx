"use client";

import type { MouseEvent } from "react";
import { ShelfGallery } from "./ShelfGallery";
import { RankArrows } from "./RankArrows";
import { ShelfHistoryPanel } from "./ShelfHistoryPanel";
import { Silicon2Billboard } from "./Silicon2Billboard";
import { ExposureTicker } from "./ExposureTicker";
import { BrandName, CompanyName, TurnoverTerm } from "./ReferenceLinks";
import { useLadders } from "@/lib/kbeauty/useLadders";
import { useMarketEvents } from "@/lib/kbeauty/useShelfHistory";
import { SHELF_NODE, brandsTurnovers } from "@/lib/kbeauty/overview";
import { PAIR, turnoverText } from "@/lib/kbeauty/historyText";
import { describeMovement, poolablePair, shelfLede } from "@/lib/kbeauty/shelfLede";
import { dayMonthLabel } from "@/lib/kbeauty/tradePeriods";
import { EXPRESSION_CHIP, ownerEstablished } from "@/lib/kbeauty/signal";
import { buildIndex, exposureOf, resolveBrand } from "@/lib/kbeauty/bridge";
import { KBEAUTY_COMPANIES } from "@/lib/kbeauty/universe";
import { LATEST_PAIR_VIEWS, SHELF_VIEWS, type ShelfView } from "@/lib/kbeauty/boardTabs";
import type { ShelfCapture } from "@/lib/kbeauty/shelf";
import { LADDERS_UNAVAILABLE } from "@/lib/kbeauty/unavailable";
import { keepTogetherIn } from "@/lib/kbeauty/keepTogether";

/**
 * Shelf — every shelf view as one tab.
 *
 * They were four tabs (Charting SKUs, Rank movement, Shelf history, Silicon2
 * brand ranking) and they read the same question at different lengths of
 * time: what is on the ladder today, how it moved since the last capture, how
 * it has held over the banked window, and how a distributor ranks the brands
 * in its book (yearly to 2025, then by results deck). The views are the old
 * components; besides where they are reached from, the one change is that
 * History holds back a ladder until one of its markets has MIN_HISTORY_DAYS
 * banked days (historyNodes.ts).
 *
 * Each view is a link to its own address (`viewLink`, from KBeautyBoard), so
 * Cmd/Ctrl-click opens it in a new tab and a plain click moves in place.
 */
export function ShelfPanel({
  view,
  viewLink,
  onSelect,
}: {
  view: ShelfView;
  viewLink: (v: ShelfView) => { href: string; onClick: (e: MouseEvent<HTMLAnchorElement>) => void };
  onSelect?: (symbol: string) => void;
}) {
  const ladders = useLadders();
  const latest = ladders.data?.latest;
  const prior = ladders.data?.prior;
  const latestPair = LATEST_PAIR_VIEWS.has(view);

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-4 py-1.5">
        <nav aria-label="Shelf view" className="flex flex-wrap gap-1">
          {SHELF_VIEWS.map((v) => (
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
          {latestPair
            ? latest && Object.keys(latest).length
              ? capturedHeader(latest)
              : ""
            : view === "history"
              ? "Up to 180 days of banked reads · longevity and trend"
              : "Yearly, then quarterly · Silicon2 IR"}
        </span>
      </div>

      {/* The lede describes the latest PAIR of captures, so it sits above the
          two views that read that pair — not above the banked window or the
          distributor's ranking table, which it does not describe. */}
      {latestPair && <ShelfLedeBar latest={latest} prior={prior} state={ladders} />}

      <div className="min-h-0 flex-1">
        {latestPair &&
          (ladders.isPending ? (
            <p className="px-4 py-6 text-xs text-text-dim">Loading the latest reads…</p>
          ) : ladders.isError || !latest || Object.keys(latest).length === 0 ? (
            <p className="px-4 py-6 text-data text-text-dim">{LADDERS_UNAVAILABLE}</p>
          ) : view === "today" ? (
            <ShelfGallery captures={latest} priors={prior} onSelect={onSelect} />
          ) : (
            <RankArrows captures={latest} priors={prior} onSelect={onSelect} />
          ))}
        {view === "history" && <ShelfHistoryPanel onSelect={onSelect} />}
        {view === "ranking" && <Silicon2Billboard onSelect={onSelect} />}
      </div>
    </div>
  );
}


/**
 * "6 marketplaces · 5 Oct · JP 4 Oct": the newest capture date, and each
 * market whose own newest capture is on another day, with its date — never
 * one market's date standing for all.
 */
export function capturedHeader(latest: Record<string, ShelfCapture>): string {
  const markets = Object.keys(latest);
  const newest = markets.map((m) => latest[m].date).sort().at(-1) ?? "";
  const other = markets.filter((m) => latest[m].date !== newest).map((m) => `${m} ${dayMonthLabel(latest[m].date)}`);
  return [`${markets.length} marketplaces`, dayMonthLabel(newest), ...other].join(" · ");
}

/**
 * The lede — what today's shelf data says, in one factual line, over the
 * markets captured on both days of the header pair (shelfLede.poolablePair):
 * a market on another pair of days is read under its own chip in Movement.
 *
 * Arithmetic only: counts, directions, magnitudes, and the ticker that carries
 * them. Renders nothing when nothing moved — a quiet day should look quiet,
 * not be dressed up with a manufactured headline. When the pair spans a
 * market-wide turnover, or includes days within 5 weeks after one (the root
 * ladder's events, `brandsTurnovers` — the Overview's Brands tile reads the
 * same pair), one clause says so.
 */
function ShelfLedeBar({
  latest,
  prior,
  state,
}: {
  latest?: Record<string, ShelfCapture>;
  prior?: Record<string, ShelfCapture>;
  state: { isPending: boolean; isError: boolean };
}) {
  const events = useMarketEvents(SHELF_NODE).data;
  // Loading or failed: no lede (the view below says the ladders could not be loaded).
  if (state.isPending || state.isError) return null;
  if (!latest) return null;
  const pair = poolablePair(latest, prior);
  const lede = shelfLede(pair.latest, pair.prior);
  if (!lede) return null;
  const turnover = turnoverText([{ who: "", ...brandsTurnovers({ latestDate: pair.latestDate, priorDate: pair.priorDate, markets: pair.pooled }, events) }], 1, PAIR);
  const anyDate = pair.latestDate ?? "";
  const res = resolveBrand(buildIndex(KBEAUTY_COMPANIES), lede.top.brand, anyDate);
  const { ticker, via } = exposureOf(res);

  // The lede's dates, marks and tickers held together (keepTogether): "8 Oct → 9 Oct ·" never breaks inside a date or before a mark.
  return keepTogetherIn(
    <div className="shrink-0 border-b border-border bg-panel-2/40 px-4 py-2">
      <p className="text-xs leading-snug text-text">
        {pair.priorDate && pair.latestDate && (
          <span className="num text-text-faint">
            {dayMonthLabel(pair.priorDate)} → {dayMonthLabel(pair.latestDate)} ·{" "}
          </span>
        )}
        {/* A colon after the brand: "Centellian 24 3 climbing" read as one number. */}
        <BrandName brand={lede.top.brand} asOf={anyDate} className="font-semibold" />:{" "}
        <span className="text-text-dim">{describeMovement(lede.top)}</span>
        {res && ownerEstablished(res) && (
          <>
            {" — "}
            {ticker ? (
              // The owner's name and its ticker in one no-wrap unit: a no-break space does not hold a button (CompanyName), and
              // the ticker is ExposureTicker's own text, which keepTogetherIn does not see ("APR Corp" / "278470.KS · …" at 390).
              <span className="whitespace-nowrap">
                <CompanyName id={res.company.id} className="text-text-dim">
                  {res.company.nameEn}
                </CompanyName>{" "}
                <ExposureTicker ticker={ticker} via={via} />
              </span>
            ) : (
              <>
                <CompanyName id={res.company.id} className="text-text-dim">
                  {res.company.nameEn}
                </CompanyName>{" "}
                <span
                  className={`rounded-full border px-1 text-micro font-semibold tracking-wider ${EXPRESSION_CHIP[res.expression].cls}`}
                  title={
                    res.pendingVia
                      ? `${res.pendingVia.nameEn} is the entity preparing to list, not ${res.company.nameEn}.`
                      : EXPRESSION_CHIP[res.expression].title
                  }
                >
                  {EXPRESSION_CHIP[res.expression].label}
                  {res.pendingVia && ` · via ${res.pendingVia.nameEn}`}
                </span>
              </>
            )}
          </>
        )}
        {lede.top.bestClimb > 0 && (
          <span className="text-text-faint">
            {" "}
            · biggest single climb <b className="num text-up">▲{lede.top.bestClimb}</b>
          </span>
        )}
        {turnover && (
          <span className="text-text-dim">
            {" "}
            · <TurnoverTerm text={turnover} />
          </span>
        )}
      </p>
      {lede.runnersUp.length > 0 && (
        <p className="mt-0.5 text-label text-text-faint">
          {lede.runnersUp.map((r, i) => (
            <span key={r.brand}>
              {i > 0 && " · "}
              <BrandName brand={r.brand} asOf={anyDate} />: {describeMovement(r)}
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
