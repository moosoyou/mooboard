"use client";

import type { MouseEvent } from "react";
import { ShelfGallery } from "./ShelfGallery";
import { RankArrows } from "./RankArrows";
import { ShelfHistoryPanel } from "./ShelfHistoryPanel";
import { Silicon2Billboard } from "./Silicon2Billboard";
import { BrandName, CompanyName } from "./ReferenceLinks";
import { useLadders } from "@/lib/kbeauty/useLadders";
import { describeMovement, shelfLede } from "@/lib/kbeauty/shelfLede";
import { EXPRESSION_CHIP } from "@/lib/kbeauty/signal";
import { buildIndex, exposureOf, resolveBrand } from "@/lib/kbeauty/bridge";
import { KBEAUTY_COMPANIES } from "@/lib/kbeauty/universe";
import { LATEST_PAIR_VIEWS, SHELF_VIEWS, type ShelfView } from "@/lib/kbeauty/boardTabs";
import type { ShelfCapture } from "@/lib/kbeauty/shelf";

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
            ? ladders.data?.source === "banked"
              ? // Count what is on screen, never the configured market list:
                // the fixture carries five markets and the collector now reads
                // six, so a MARKETS-derived count would credit the demo
                // snapshot with a market it does not contain.
                `${Object.keys(latest ?? {}).length} marketplaces · banked ${ladders.data.capturedAt ?? ""}`
              : ladders.data
                ? `${Object.keys(latest ?? {}).length} marketplaces · demo snapshot, collector not yet run`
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
            <p className="px-4 py-6 text-xs text-text-dim">Loading captured ladders…</p>
          ) : ladders.isError ? (
            <div className="px-4 py-6">
              <p className="text-sm font-semibold text-text">Couldn’t load the ladders</p>
              <p className="mt-1 text-data text-caution">
                This is a failed load, not an empty shelf — no SKU counts are shown because none could be read.
              </p>
            </div>
          ) : !latest || Object.keys(latest).length === 0 ? (
            <p className="px-4 py-6 text-xs text-text-dim">No captures available yet.</p>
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
 * The lede — what today's shelf data says, in one factual line.
 *
 * Arithmetic only: counts, directions, magnitudes, and the ticker that carries
 * them. Renders nothing when nothing moved — a quiet day should look quiet,
 * not be dressed up with a manufactured headline.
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
  // Three distinct states, never collapsed: still loading, failed, loaded.
  if (state.isPending) return null;
  if (state.isError)
    return (
      <div className="shrink-0 border-b border-border bg-panel-2/40 px-4 py-2">
        <p className="text-xs text-caution">Ladder data couldn’t be loaded — no read is shown rather than a misleading one.</p>
      </div>
    );
  if (!latest) return null;
  const lede = shelfLede(latest, prior);
  if (!lede) return null;
  const anyDate = Object.values(latest)[0]?.date ?? "";
  const res = resolveBrand(buildIndex(KBEAUTY_COMPANIES), lede.top.brand, anyDate);
  const { ticker, via } = exposureOf(res);

  return (
    <div className="shrink-0 border-b border-border bg-panel-2/40 px-4 py-2">
      <p className="text-xs leading-snug text-text">
        <BrandName brand={lede.top.brand} asOf={anyDate} className="font-semibold" />{" "}
        <span className="text-text-dim">{describeMovement(lede.top)}</span>
        {res && (
          <>
            {" — "}
            <CompanyName id={res.company.id} className="text-text-dim">
              {res.company.nameEn}
            </CompanyName>
            {ticker ? (
              <>
                {via && <span className="text-text-faint"> via</span>}
                <span className="num text-tradable"> {ticker}</span>
              </>
            ) : (
              <>
                {" "}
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
      </p>
      {(lede.runnersUp.length > 0 || lede.unread.length > 0 || lede.noPrior.length > 0) && (
        <p className="mt-0.5 text-label text-text-faint">
          {lede.runnersUp.map((r, i) => (
            <span key={r.brand}>
              {i > 0 && " · "}
              <BrandName brand={r.brand} asOf={anyDate} /> {describeMovement(r)}
            </span>
          ))}
          {lede.unread.length > 0 && (
            <span className="text-caution">
              {lede.runnersUp.length > 0 ? " · " : ""}
              {lede.unread.join(", ")} unread — excluded from this read
            </span>
          )}
          {lede.noPrior.length > 0 && (
            <span className="text-caution">
              {lede.runnersUp.length > 0 || lede.unread.length > 0 ? " · " : ""}
              {lede.noPrior.join(", ")} — no prior capture, excluded
            </span>
          )}
        </p>
      )}
    </div>
  );
}
