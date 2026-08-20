"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Panel, PanelGroup, PanelResizeHandle } from "react-resizable-panels";
import { TickerTape } from "@/components/TickerTape";
import { Watchlist } from "@/components/Watchlist";
import { PriceChart } from "@/components/PriceChart";
import { EquitySignalPanel } from "@/components/EquitySignalPanel";
import { SymbolSearch } from "@/components/SymbolSearch";
import { Clock } from "@/components/Clock";
import { StatusBanner } from "@/components/StatusBanner";
import { PresetMenu } from "@/components/PresetMenu";
import { WatchlistSelector } from "@/components/WatchlistSelector";
import { ThemeToggle } from "@/components/ThemeToggle";
import { MarketStatus } from "@/components/MarketStatus";
import { PortfolioPanel } from "@/components/PortfolioPanel";
import { MoversPanel } from "@/components/MoversPanel";
import { CalendarPanel } from "@/components/CalendarPanel";
import { RegimeStrip } from "@/components/RegimeStrip";
import { BiopharmaBoard } from "@/components/biopharma/BiopharmaBoard";
import { KBeautyBoard } from "@/components/kbeauty/KBeautyBoard";
import { PMLensHome } from "@/components/home/PMLensHome";
import { SnapshotStoreProvider } from "@/components/biopharma/trialChange/SnapshotStoreProvider";
import { useWatchlists } from "@/lib/useWatchlists";
import { useTradeStream } from "@/lib/useTradeStream";
import { fmtPair, isCryptoTabSymbol } from "@/lib/format";
import { isCommoditySymbol } from "@/lib/commodities";
import { PRESETS } from "@/lib/presets";
import type { BoardContext, MarketId } from "@/lib/marketSession";

export type View = "home" | "equity" | "crypto" | "commodity" | "heatmap" | "calendar" | "portfolio" | "biopharma" | "kbeauty";

/** Initial dashboard state derived from the URL by the route-wrapper pages, so a
 * deep link / refresh lands on the right view. Live navigation then keeps the
 * URL in sync (router.push for tabs, history.replaceState for symbol/subtab). */
export interface DashboardInitial {
  view?: View;
  /** Biopharma subtab filter id (all | catalyst | pipeline | clinical | deal | capital-flow | regulatory | commercial). */
  biopharmaTab?: string;
  /** Active symbol for equity/crypto/commodity, or the pipeline company. */
  symbol?: string;
  /** Capital-flow window (e.g. 90d). */
  window?: string;
}

const VIEWS: { id: View; label: string }[] = [
  { id: "home", label: "Home" },
  { id: "equity", label: "Equity" },
  { id: "crypto", label: "Crypto" },
  { id: "commodity", label: "Commodities" },
  { id: "heatmap", label: "Heatmap" },
  { id: "biopharma", label: "Biopharma" },
  { id: "kbeauty", label: "K-Beauty" },
  { id: "calendar", label: "Calendar" },
  { id: "portfolio", label: "Portfolio" },
];

const CRYPTO_PRESETS = PRESETS.filter((p) => p.class === "crypto");
const COMMODITY_PRESETS = PRESETS.filter((p) => p.class === "commodity");
const EQUITY_PRESETS = PRESETS.filter(
  (p) => p.class !== "crypto" && p.class !== "commodity" && p.class !== "biopharma",
);

/** Canonical path for a main view (used for back-navigable tab changes). The
 * PM Lens home is the root "/"; every other view (equity included) is its own
 * route so the home wall and the equity board are independently deep-linkable. */
function pathForView(view: View): string {
  return view === "home" ? "/" : `/${view}`;
}
/** Path for an asset-class symbol (deep-linkable; updated via replaceState). */
function symbolPath(assetClass: "equity" | "crypto" | "commodity", sym: string): string {
  return `/${assetClass}/${encodeURIComponent(sym)}`;
}

export function Dashboard({ initial }: { initial?: DashboardInitial }) {
  const router = useRouter();
  const eq = useWatchlists("equity");
  const cx = useWatchlists("crypto");
  const cm = useWatchlists("commodity");
  // View is derived from the route (a real navigation remounts with the right
  // initial). Symbols stay local state so selecting one is instant (no remount);
  // the URL is kept in sync with history.replaceState.
  const view: View = initial?.view ?? "home";
  const [activeEquity, setActiveEquity] = useState(
    initial?.view === "equity" && initial?.symbol ? initial.symbol : "AAPL",
  );
  const [activeCrypto, setActiveCrypto] = useState(
    initial?.view === "crypto" && initial?.symbol ? initial.symbol : "BTC-USD",
  );
  const [activeCommodity, setActiveCommodity] = useState(
    initial?.view === "commodity" && initial?.symbol ? initial.symbol : "GC=F",
  );
  const [watchlistExpanded, setWatchlistExpanded] = useState(false);
  // Market the Heatmap is currently showing (reported up by MoversPanel) so the
  // header session label matches the selected region.
  const [heatmapMarket, setHeatmapMarket] = useState<MarketId>("us");

  // Transient toast (e.g. "list duplicated"), auto-dismissed.
  const [toast, setToast] = useState<string | null>(null);
  function notify(msg: string) {
    setToast(msg);
    window.clearTimeout((notify as { _t?: number })._t);
    (notify as { _t?: number })._t = window.setTimeout(() => setToast(null), 2600);
  }

  // Resizable panels only on wide screens; stacked on small.
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => setWide(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // Live streaming (Finnhub WebSocket) is US-equity only.
  const streamSymbols = useMemo(
    () => [...new Set([activeEquity, ...eq.symbols])],
    [activeEquity, eq.symbols],
  );
  const { prices: livePrices, streaming, lastUpdate } = useTradeStream(streamSymbols);

  // Route a symbol to the right asset-class tab (crypto coins + HL tradfi perps
  // → Crypto tab; everything else → Equity), persisting to that watchlist and
  // navigating to its route.
  function handleAdd(symbol: string) {
    if (isCryptoTabSymbol(symbol)) {
      cx.add(symbol);
      router.push(symbolPath("crypto", symbol));
    } else if (isCommoditySymbol(symbol)) {
      cm.add(symbol);
      router.push(symbolPath("commodity", symbol));
    } else {
      eq.add(symbol);
      router.push(symbolPath("equity", symbol));
    }
  }
  function jumpTo(symbol: string) {
    if (isCryptoTabSymbol(symbol)) router.push(symbolPath("crypto", symbol));
    else if (isCommoditySymbol(symbol)) router.push(symbolPath("commodity", symbol));
    else router.push(symbolPath("equity", symbol));
  }
  // Clicking the logo returns to the default landing view.
  function goHome() {
    router.push("/");
  }

  /** Keep the URL in sync with the active symbol without a remount. */
  function replaceSymbolUrl(assetClass: "equity" | "crypto" | "commodity", sym: string) {
    if (typeof window !== "undefined") window.history.replaceState(null, "", symbolPath(assetClass, sym));
  }
  const handle = (
    <PanelResizeHandle className="w-1 bg-border transition-colors hover:bg-accent data-[resize-handle-state=drag]:bg-accent" />
  );

  type Wl = ReturnType<typeof useWatchlists>;
  function marketsView(
    wl: Wl,
    active: string,
    setActive: (s: string) => void,
    assetClass: "equity" | "crypto" | "commodity",
    layoutId: string,
  ) {
    const presets =
      assetClass === "crypto" ? CRYPTO_PRESETS : assetClass === "commodity" ? COMMODITY_PRESETS : EQUITY_PRESETS;
    const live = assetClass === "equity" ? livePrices : {};
    // Select a symbol: instant local state + URL sync (no remount).
    const select = (s: string) => {
      setActive(s);
      replaceSymbolUrl(assetClass, s);
    };
    function onRemove(symbol: string) {
      wl.remove(symbol);
      if (symbol === active) {
        const next = wl.symbols.find((s) => s !== symbol);
        if (next) select(next);
      }
    }
    const sidebarCompact = wide && !watchlistExpanded;
    const watchlistPane = (
      <section className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-panel">
        <div
          className={
            sidebarCompact
              ? "flex flex-col items-center gap-1.5 border-b border-border px-1.5 py-2"
              : "flex items-center justify-between gap-2 border-b border-border px-3 py-1.5"
          }
        >
          <div className={sidebarCompact ? "max-w-full" : "min-w-0"}>
            {sidebarCompact ? (
              <button
                onClick={() => setWatchlistExpanded(true)}
                title="Expand watchlist"
                aria-label="Expand watchlist"
                className="rounded border border-border px-2 py-1 text-label font-semibold uppercase tracking-wider text-text-faint hover:border-accent hover:text-text"
              >
                WL
              </button>
            ) : (
              <WatchlistSelector
                lists={wl.lists}
                activeId={wl.activeId}
                onSwitch={wl.switchList}
                onCreate={wl.createList}
                onRename={wl.renameList}
                onDelete={wl.deleteList}
              />
            )}
          </div>
          <div className={sidebarCompact ? "flex flex-col items-center gap-1" : "flex items-center gap-2"}>
            <span className="num text-label text-text-faint">{wl.symbols.length}</span>
            {wide && (
              <button
                onClick={() => setWatchlistExpanded((v) => !v)}
                title={sidebarCompact ? "Expand watchlist" : "Collapse watchlist to sidebar"}
                aria-label={sidebarCompact ? "Expand watchlist" : "Collapse watchlist to sidebar"}
                className="rounded border border-border px-1.5 py-0.5 text-label uppercase tracking-wider text-text-faint hover:border-border-strong hover:text-text-dim"
              >
                {sidebarCompact ? "»" : "« Sidebar"}
              </button>
            )}
            {!sidebarCompact && wl.symbols.length > 0 && (
              <button
                onClick={() => {
                  wl.duplicateList();
                  notify("List duplicated — now editable as your own copy");
                }}
                title="Duplicate this list into your own editable watchlist"
                className="rounded border border-border px-1.5 py-0.5 text-label uppercase tracking-wider text-text-faint hover:border-border-strong hover:text-text-dim"
              >
                ⧉ Duplicate
              </button>
            )}
            {!sidebarCompact && (
              <PresetMenu
                presets={presets}
                onLoad={(preset) => {
                  wl.loadPreset(preset.label, preset.symbols);
                  if (preset.symbols[0]) select(preset.symbols[0]);
                }}
                onClear={wl.clear}
              />
            )}
          </div>
        </div>
        {wl.loaded && (
          <Watchlist
            symbols={wl.symbols}
            active={active}
            livePrices={live}
            onSelect={select}
            onRemove={onRemove}
            onReorder={wl.reorder}
            assetClass={assetClass}
            presets={presets}
            onLoadPreset={(preset) => {
              wl.loadPreset(preset.label, preset.symbols);
              if (preset.symbols[0]) select(preset.symbols[0]);
            }}
            onAdd={(symbol) => {
              wl.add(symbol);
              select(symbol);
            }}
            compact={sidebarCompact}
          />
        )}
      </section>
    );
    const chartPane = (
      <section className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-panel">
        <PriceChart symbol={active} livePrice={live[active]} />
      </section>
    );
    const insightPane = (
      <section className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-panel">
        <EquitySignalPanel
          symbol={active}
          watchlist={wl.symbols}
          onSelect={select}
          showShortPositioning={assetClass === "equity"}
        />
      </section>
    );

    const mobileTickerStrip = (
      <div className="sticky top-0 z-10 border-b border-border bg-panel/95 px-3 py-2 backdrop-blur">
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="text-label uppercase tracking-wider text-text-faint">Watchlist</span>
          <span className="num text-label text-text-faint">{wl.symbols.length}</span>
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-0.5 [-webkit-overflow-scrolling:touch]">
          {wl.symbols.length === 0 ? (
            <span className="shrink-0 rounded border border-border px-2.5 py-1.5 text-data text-text-faint">
              Use search to add symbols
            </span>
          ) : (
            wl.symbols.map((symbol) => {
              const selected = symbol === active;
              return (
                <button
                  key={symbol}
                  onClick={() => select(symbol)}
                  aria-pressed={selected}
                  className={`num shrink-0 rounded-full border px-2.5 py-1.5 text-data font-semibold transition-colors ${
                    selected
                      ? "border-accent bg-accent/15 text-text"
                      : "border-border text-text-dim hover:border-border-strong hover:text-text"
                  }`}
                >
                  {fmtPair(symbol)}
                </button>
              );
            })
          )}
        </div>
      </div>
    );

    const boardBody = wide ? (
      <PanelGroup
        direction="horizontal"
        key={`${layoutId}.${watchlistExpanded ? "expanded" : "compact"}`}
        autoSaveId={`${layoutId}.${watchlistExpanded ? "expanded" : "compact"}`}
        className="flex-1 overflow-hidden bg-border"
      >
        <Panel className="min-w-0 overflow-hidden" defaultSize={watchlistExpanded ? 22 : 9} minSize={7} maxSize={watchlistExpanded ? 30 : 12}>{watchlistPane}</Panel>
        {handle}
        <Panel className="min-w-0 overflow-hidden" defaultSize={watchlistExpanded ? 52 : 63} minSize={38}>{chartPane}</Panel>
        {handle}
        <Panel className="min-w-0 overflow-hidden" defaultSize={watchlistExpanded ? 26 : 28} minSize={18}>{insightPane}</Panel>
      </PanelGroup>
    ) : (
      <main className="flex flex-1 flex-col gap-px overflow-y-auto bg-border">
        {mobileTickerStrip}
        <div className="min-h-[460px]">{chartPane}</div>
        <div className="min-h-[400px]">{insightPane}</div>
        <details className="bg-panel">
          <summary className="cursor-pointer border-b border-border px-3 py-2 text-xs uppercase tracking-wider text-text-faint">
            Manage watchlist
          </summary>
          <div className="min-h-[320px]">{watchlistPane}</div>
        </details>
      </main>
    );
    // Macro regime band framing the board, above the watchlist/chart/insight area.
    return (
      <>
        <RegimeStrip className="shrink-0" />
        {boardBody}
      </>
    );
  }

  const searchClass = view === "crypto" ? "crypto" : view === "commodity" ? "commodity" : "equity";

  const context: BoardContext =
    view === "equity" || view === "home"
      ? { board: "equity", symbol: activeEquity }
      : view === "crypto"
        ? { board: "crypto", symbol: activeCrypto }
        : view === "commodity"
          ? { board: "commodity", symbol: activeCommodity }
          : view === "heatmap"
          ? { board: "heatmap", market: heatmapMarket }
          : view === "portfolio"
            ? { board: "portfolio" }
            : view === "biopharma"
              ? { board: "biopharma" }
              : view === "kbeauty"
                ? { board: "equity", symbol: activeEquity }
                : { board: "calendar" };

  return (
    // The trial-change store provider is hoisted here (above both Home and the
    // Biopharma board) so the home cockpit can READ already-banked changes.
    // Mounting it is cheap — it instantiates the IndexedDB store + runs a one-off
    // availability probe; it does NOT run detection. Detection still only fires
    // where useTrialChangeDetection({auto:true}) is mounted (the Biopharma panel)
    // or via an explicit user recheck.
    <SnapshotStoreProvider>
    <div className="flex h-screen flex-col overflow-hidden">
      {/* Single row only once there is genuinely room for one. At 1280 the
          children need ~1285px, so `lg:flex-nowrap` squeezed the one flexible
          child — the symbol search — to ZERO width and still clipped 37px off
          the end. Measured before this type change too, so it predates it; the
          larger type only made it 4px worse. Wrapping to two rows below 2xl
          costs ~28px of height and keeps every control usable. */}
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border-strong bg-panel px-3 py-1.5 lg:px-4 lg:py-2 2xl:flex-nowrap">
        <button
          onClick={goHome}
          title="Home"
          aria-label="Mooboard home"
          className="order-1 flex items-center gap-2 text-accent transition-opacity hover:opacity-80"
        >
          <svg width="26" height="26" viewBox="0 0 40 40" aria-hidden="true" className="shrink-0">
            <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
              <path d="M12 12 C8 7 11 4 15 9" />
              <path d="M28 12 C32 7 29 4 25 9" />
              <rect x="8" y="10" width="24" height="22" rx="12" />
              <path d="M18 9 q2 -3 4 0" />
              <path d="M16 26 q4 3.5 8 0" />
            </g>
            <g fill="currentColor">
              <circle cx="16" cy="19.5" r="2.7" />
              <circle cx="24" cy="19.5" r="2.7" />
            </g>
            <g fill="currentColor" opacity="0.4">
              <circle cx="12.5" cy="24" r="1.9" />
              <circle cx="27.5" cy="24" r="1.9" />
            </g>
          </svg>
          <span className="text-lg font-bold tracking-tight text-text">mooboard</span>
        </button>
        <nav className="order-7 -mx-1 flex w-full items-center gap-0.5 overflow-x-auto px-1 2xl:order-2 2xl:mx-0 2xl:ml-2 2xl:w-auto 2xl:overflow-visible">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              onClick={() => router.push(pathForView(v.id))}
              aria-current={view === v.id ? "page" : undefined}
              className={`shrink-0 rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                view === v.id ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"
              }`}
            >
              {v.label}
            </button>
          ))}
        </nav>
        <div className="order-2 min-w-[9rem] flex-1 lg:order-3 lg:ml-2">
          <SymbolSearch onSelect={handleAdd} assetClass={searchClass} />
        </div>
        <div className="order-4 hidden lg:order-4 lg:block">
          <MarketStatus streaming={streaming} lastUpdate={lastUpdate} pollSeconds={15} context={context} />
        </div>
        <div className="order-3 lg:order-5">
          <ThemeToggle />
        </div>
        <div className="order-2 hidden lg:order-6 lg:block">
          <Clock />
        </div>
      </header>

      <TickerTape />
      <StatusBanner />

      {view === "home" && (
        // min-h-0 lets this flex child shrink below its content so its own
        // overflow-y-auto scrolls (otherwise the wall grows past the viewport
        // and slides under the footer).
        <main className="cockpit-grid cockpit-drift min-h-0 flex-1 overflow-y-auto">
          <PMLensHome />
        </main>
      )}

      {view === "equity" &&
        marketsView(eq, activeEquity, setActiveEquity, "equity", "mooboard.equity.layout")}
      {view === "crypto" &&
        marketsView(cx, activeCrypto, setActiveCrypto, "crypto", "mooboard.crypto.layout")}
      {view === "commodity" &&
        marketsView(cm, activeCommodity, setActiveCommodity, "commodity", "mooboard.commodity.layout")}

      {view === "heatmap" && (
        <main className="flex-1 overflow-hidden bg-panel">
          <MoversPanel livePrices={livePrices} onSelect={jumpTo} onContextChange={setHeatmapMarket} />
        </main>
      )}
      {view === "biopharma" && (
        <main className="flex-1 overflow-hidden bg-panel">
          {/* Biopharma sub-state (subtab / pipeline company / window) is driven by
              the URL via usePathname inside the board — shareable + Back/Forward. */}
          <BiopharmaBoard />
        </main>
      )}
      {view === "kbeauty" && (
        <main className="flex-1 overflow-hidden bg-panel">
          {/* Billboard (Top-100 rankings + changes) is the product; Universe
              (brand → company → ticker) is the join key behind it. The shelf
              currently reads one real captured ladder held as a fixture, so it
              renders as a baseline — no scheduled collector yet. */}
          <KBeautyBoard onSelect={jumpTo} />
        </main>
      )}
      {view === "calendar" && (
        <main className="flex-1 overflow-hidden bg-panel">
          <CalendarPanel onSelect={jumpTo} />
        </main>
      )}
      {view === "portfolio" && (
        <main className="flex-1 overflow-hidden bg-panel">
          <PortfolioPanel livePrices={livePrices} onSelect={jumpTo} />
        </main>
      )}

      <footer className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 border-t border-border bg-panel px-4 py-1 text-label text-text-faint">
        <span>© {new Date().getFullYear()} Mooboard. Built by Moo.</span>
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="shrink-0 uppercase tracking-wider">Channel</span>
          <a
            href="https://t.me/moosoyoo"
            target="_blank"
            rel="noopener noreferrer"
            className="select-all break-all font-mono text-text-dim transition-colors hover:text-accent"
            title="Mooboard on Telegram"
          >
            @moosoyoo
          </a>
        </span>
        <span className="hidden truncate sm:inline">
          Market data may be delayed · For informational purposes only, not investment advice.
        </span>
      </footer>

      {toast && (
        <div
          role="status"
          className="pointer-events-none fixed bottom-6 left-1/2 z-[100] -translate-x-1/2 rounded-md border border-border-strong bg-panel-2 px-4 py-2 text-xs font-medium text-text shadow-2xl"
        >
          {toast}
        </div>
      )}
    </div>
    </SnapshotStoreProvider>
  );
}
