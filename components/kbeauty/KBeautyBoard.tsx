"use client";

import { useState } from "react";
import { ShelfGallery } from "./ShelfGallery";
import { RankArrows } from "./RankArrows";
import { Silicon2Billboard } from "./Silicon2Billboard";
import { KBeautyUniversePanel } from "./KBeautyUniversePanel";
import { UnmappedPanel } from "./UnmappedPanel";
import { ShelfHistoryPanel } from "./ShelfHistoryPanel";
import { ExportsPanel } from "./ExportsPanel";
import { EquityIndexPanel } from "./EquityIndexPanel";
import { useLadders } from "@/lib/kbeauty/useLadders";
import { describeMovement, shelfLede } from "@/lib/kbeauty/shelfLede";
import { EXPRESSION_CHIP } from "@/lib/kbeauty/signal";
import type { ShelfCapture } from "@/lib/kbeauty/shelf";
import { buildIndex, exposureOf, resolveBrand } from "@/lib/kbeauty/bridge";
import { KBEAUTY_COMPANIES } from "@/lib/kbeauty/universe";

type Tab = "skus" | "bump" | "history" | "exports" | "ranking" | "equity" | "universe" | "unmapped";

const TABS: { id: Tab; label: string }[] = [
  { id: "skus", label: "Charting SKUs" },
  { id: "bump", label: "Rank movement" },
  // The window, where the two tabs above are the latest pair.
  { id: "history", label: "Shelf history" },
  // The industry behind the shelf: how much left Korea, and for where.
  { id: "exports", label: "Exports" },
  { id: "ranking", label: "Silicon2 brand ranking" },
  // The listed complex as price indices — the market's read beside the shelf's.
  { id: "equity", label: "Equity index" },
  { id: "universe", label: "Universe" },
  // Last on purpose: it is the map's maintenance view, not a read of the market.
  { id: "unmapped", label: "Unmapped" },
];

/**
 * K-Beauty workspace.
 *
 * The Amazon ranking board leads: read the Top-100 ladder per marketplace,
 * identify which ranked SKUs belong to a covered brand, and present the board
 * rolled up to the company that owns them. The Silicon2 IR table supplies the
 * coverage brand list; Universe is the brand → company → ticker join key.
 *
 * Ladders come from the daily collector across every marketplace in
 * `marketplaces.ts`; the committed fixture stands in only until the first
 * capture is banked, and the header says which of the two is on screen.
 */
export function KBeautyBoard({ onSelect }: { onSelect?: (symbol: string) => void }) {
  const [tab, setTab] = useState<Tab>("skus");
  const ladders = useLadders();
  const latest = ladders.data?.latest;
  const prior = ladders.data?.prior;

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Scrollable on narrow screens: the five tabs need ~206px more than a
          375px phone has, and without this the last two were simply
          unreachable rather than merely off-screen. */}
      <nav className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border px-4 py-1.5">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            aria-current={tab === t.id ? "page" : undefined}
            className={`shrink-0 rounded px-2 py-0.5 text-data font-semibold uppercase tracking-wider transition-colors ${
              tab === t.id ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"
            }`}
          >
            {t.label}
          </button>
        ))}
        <span className="ml-auto hidden shrink-0 whitespace-nowrap text-label uppercase tracking-wider text-text-faint sm:inline">
          {tab === "skus" || tab === "bump"
            ? ladders.data?.source === "banked"
              ? // Count what is on screen, never the configured market list:
                // the fixture carries five markets and the collector now reads
                // six, so a MARKETS-derived count would credit the demo
                // snapshot with a market it does not contain.
                `${Object.keys(latest ?? {}).length} marketplaces · banked ${ladders.data.capturedAt ?? ""}`
              : `${Object.keys(latest ?? {}).length} marketplaces · demo snapshot, collector not yet run`
            : tab === "history"
              ? "Last 180 banked days · longevity and trend"
              : tab === "exports"
                ? "Monthly · Korea Customs · FOB USD"
                : tab === "ranking"
                ? "Annual · Silicon2 IR"
                : tab === "equity"
                  ? "Daily KRX closes · Yahoo · price index"
                  : tab === "unmapped"
                    ? "Brands the map doesn’t know"
                    : "Coverage map"}
        </span>
      </nav>

      <ShelfLedeBar latest={latest} prior={prior} state={ladders} />

      <div className="min-h-0 flex-1">
        {(tab === "skus" || tab === "bump") &&
          (ladders.isPending ? (
            <p className="px-4 py-6 text-xs text-text-dim">Loading captured ladders…</p>
          ) : ladders.isError ? (
            <div className="px-4 py-6">
              <p className="text-sm font-semibold text-text">Couldn’t load the ladders</p>
              <p className="mt-1 text-data text-caution">
                This is a failed load, not an empty shelf — no SKU counts are shown because none
                could be read.
              </p>
            </div>
          ) : !latest || Object.keys(latest).length === 0 ? (
            <p className="px-4 py-6 text-xs text-text-dim">No captures available yet.</p>
          ) : tab === "skus" ? (
            <ShelfGallery captures={latest} priors={prior} onSelect={onSelect} />
          ) : (
            <RankArrows captures={latest} priors={prior} onSelect={onSelect} />
          ))}
        {tab === "history" && <ShelfHistoryPanel onSelect={onSelect} />}
        {tab === "exports" && <ExportsPanel />}
        {tab === "ranking" && <Silicon2Billboard onSelect={onSelect} />}
        {tab === "equity" && <EquityIndexPanel onSelect={onSelect} />}
        {tab === "universe" && <KBeautyUniversePanel onSelect={onSelect} />}
        {tab === "unmapped" && <UnmappedPanel />}
      </div>
    </div>
  );
}

/**
 * The lede — what today's shelf data says, in one factual line.
 *
 * Sits above the views because the point of the board is the implication, not
 * the tables. Arithmetic only: counts, directions, magnitudes, and the ticker
 * that carries them. Renders nothing when nothing moved — a quiet day should
 * look quiet, not be dressed up with a manufactured headline.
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
        <p className="text-xs text-caution">
          Ladder data couldn’t be loaded — no read is shown rather than a misleading one.
        </p>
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
        <span className="font-semibold">{lede.top.brand}</span>{" "}
        <span className="text-text-dim">{describeMovement(lede.top)}</span>
        {res && (
          <>
            {" — "}
            <span className="text-text-dim">{res.company.nameEn}</span>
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
          {lede.runnersUp.map((r) => `${r.brand} ${describeMovement(r)}`).join(" · ")}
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
