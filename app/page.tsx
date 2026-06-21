"use client";

import { useEffect, useMemo, useState } from "react";
import { Panel, PanelGroup, PanelResizeHandle } from "react-resizable-panels";
import { TickerTape } from "@/components/TickerTape";
import { Watchlist } from "@/components/Watchlist";
import { PriceChart } from "@/components/PriceChart";
import { NewsFeed } from "@/components/NewsFeed";
import { SymbolSearch } from "@/components/SymbolSearch";
import { Clock } from "@/components/Clock";
import { StatusBanner } from "@/components/StatusBanner";
import { PresetMenu } from "@/components/PresetMenu";
import { WatchlistSelector } from "@/components/WatchlistSelector";
import { PortfolioPanel } from "@/components/PortfolioPanel";
import { MoversPanel } from "@/components/MoversPanel";
import { CalendarPanel } from "@/components/CalendarPanel";
import { useWatchlists } from "@/lib/useWatchlists";
import { useTradeStream } from "@/lib/useTradeStream";

type View = "markets" | "portfolio" | "movers" | "calendar";

const VIEWS: { id: View; label: string }[] = [
  { id: "markets", label: "Markets" },
  { id: "portfolio", label: "Portfolio" },
  { id: "movers", label: "Movers" },
  { id: "calendar", label: "Calendar" },
];

export default function Home() {
  const {
    lists, activeId, symbols, loaded,
    add, addMany, remove, reorder, clear,
    switchList, createList, renameList, deleteList,
  } = useWatchlists();
  const [active, setActive] = useState("AAPL");
  const [view, setView] = useState<View>("markets");

  // Resizable panels only on wide screens; stacked on small.
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => setWide(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const streamSymbols = useMemo(
    () => [...new Set([active, ...symbols])],
    [active, symbols],
  );
  const { prices: livePrices, streaming } = useTradeStream(streamSymbols);

  function handleAdd(symbol: string) {
    add(symbol);
    setActive(symbol);
    setView("markets");
  }
  function handleRemove(symbol: string) {
    remove(symbol);
    if (symbol === active) {
      const next = symbols.find((s) => s !== symbol);
      if (next) setActive(next);
    }
  }
  function jumpTo(symbol: string) {
    setActive(symbol);
    setView("markets");
  }
  function handleAddGroup(syms: string[]) {
    addMany(syms);
    if (syms[0]) setActive(syms[0]);
  }

  const watchlistPane = (
    <section className="flex h-full min-h-0 flex-col bg-panel">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-1.5">
        <WatchlistSelector
          lists={lists}
          activeId={activeId}
          onSwitch={switchList}
          onCreate={createList}
          onRename={renameList}
          onDelete={deleteList}
        />
        <div className="flex items-center gap-2">
          <span className="num text-[10px] text-text-faint">{symbols.length}</span>
          <PresetMenu onAdd={handleAddGroup} onClear={clear} />
        </div>
      </div>
      {loaded && (
        <Watchlist
          symbols={symbols}
          active={active}
          livePrices={livePrices}
          onSelect={setActive}
          onRemove={handleRemove}
          onReorder={reorder}
        />
      )}
    </section>
  );
  const chartPane = (
    <section className="flex h-full min-h-0 flex-col bg-panel">
      <PriceChart symbol={active} livePrice={livePrices[active]} />
    </section>
  );
  const newsPane = (
    <section className="flex h-full min-h-0 flex-col bg-panel">
      <NewsFeed symbol={active} />
    </section>
  );

  const handle = (
    <PanelResizeHandle className="w-1 bg-border transition-colors hover:bg-accent data-[resize-handle-state=drag]:bg-accent" />
  );

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <header className="flex items-center gap-3 border-b border-border-strong bg-panel px-4 py-2">
        <span className="text-lg font-black tracking-tight text-accent">
          MOO<span className="text-text">BOARD</span>
        </span>
        <nav className="ml-2 flex items-center gap-0.5">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              onClick={() => setView(v.id)}
              className={`rounded px-2.5 py-1 text-[12px] font-medium transition-colors ${
                view === v.id ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"
              }`}
            >
              {v.label}
            </button>
          ))}
        </nav>
        <div className="ml-2 flex-1">
          <SymbolSearch onSelect={handleAdd} />
        </div>
        <span
          className="hidden items-center gap-1.5 text-[10px] uppercase tracking-wider md:flex"
          title={streaming ? "Live streaming via WebSocket" : "Polling"}
        >
          <span
            className="inline-block h-1.5 w-1.5 rounded-full"
            style={{
              background: streaming ? "var(--up)" : "var(--text-faint)",
              boxShadow: streaming ? "0 0 6px var(--up)" : "none",
            }}
          />
          <span className="text-text-faint">{streaming ? "Live" : "Polling"}</span>
        </span>
        <Clock />
      </header>

      <TickerTape />
      <StatusBanner />

      {view === "markets" &&
        (wide ? (
          <PanelGroup
            direction="horizontal"
            autoSaveId="mooboard.markets.layout"
            className="flex-1 overflow-hidden bg-border"
          >
            <Panel defaultSize={22} minSize={12}>{watchlistPane}</Panel>
            {handle}
            <Panel defaultSize={52} minSize={30}>{chartPane}</Panel>
            {handle}
            <Panel defaultSize={26} minSize={15}>{newsPane}</Panel>
          </PanelGroup>
        ) : (
          <main className="flex flex-1 flex-col gap-px overflow-y-auto bg-border">
            <div className="min-h-[320px]">{watchlistPane}</div>
            <div className="min-h-[460px]">{chartPane}</div>
            <div className="min-h-[400px]">{newsPane}</div>
          </main>
        ))}

      {view === "portfolio" && (
        <main className="flex-1 overflow-hidden bg-panel">
          <PortfolioPanel livePrices={livePrices} onSelect={jumpTo} />
        </main>
      )}
      {view === "movers" && (
        <main className="flex-1 overflow-hidden bg-panel">
          <MoversPanel livePrices={livePrices} onSelect={jumpTo} />
        </main>
      )}
      {view === "calendar" && (
        <main className="flex-1 overflow-hidden bg-panel">
          <CalendarPanel onSelect={jumpTo} />
        </main>
      )}
    </div>
  );
}
