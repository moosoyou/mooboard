"use client";

import { useMemo, useState } from "react";
import { TickerTape } from "@/components/TickerTape";
import { Watchlist } from "@/components/Watchlist";
import { PriceChart } from "@/components/PriceChart";
import { NewsFeed } from "@/components/NewsFeed";
import { SymbolSearch } from "@/components/SymbolSearch";
import { Clock } from "@/components/Clock";
import { StatusBanner } from "@/components/StatusBanner";
import { PresetMenu } from "@/components/PresetMenu";
import { PortfolioPanel } from "@/components/PortfolioPanel";
import { MoversPanel } from "@/components/MoversPanel";
import { CalendarPanel } from "@/components/CalendarPanel";
import { useWatchlist } from "@/lib/useWatchlist";
import { useTradeStream } from "@/lib/useTradeStream";

type View = "markets" | "portfolio" | "movers" | "calendar";

const VIEWS: { id: View; label: string }[] = [
  { id: "markets", label: "Markets" },
  { id: "portfolio", label: "Portfolio" },
  { id: "movers", label: "Movers" },
  { id: "calendar", label: "Calendar" },
];

export default function Home() {
  const { symbols, add, addMany, remove, reorder, clear, loaded } =
    useWatchlist();
  const [active, setActive] = useState("2359.HK");
  const [view, setView] = useState<View>("markets");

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

  /** Selecting a symbol anywhere jumps to the chart. */
  function jumpTo(symbol: string) {
    setActive(symbol);
    setView("markets");
  }

  function handleAddGroup(syms: string[]) {
    addMany(syms);
    if (syms[0]) setActive(syms[0]);
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      {/* Top bar */}
      <header className="flex items-center gap-3 border-b border-border-strong bg-panel px-4 py-2">
        <span className="text-lg font-black tracking-tight text-accent">
          MOO<span className="text-text">BOARD</span>
        </span>

        {/* View nav */}
        <nav className="ml-2 flex items-center gap-0.5">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              onClick={() => setView(v.id)}
              className={`rounded px-2.5 py-1 text-[12px] font-medium transition-colors ${
                view === v.id
                  ? "bg-panel-2 text-text"
                  : "text-text-faint hover:text-text-dim"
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
          title={streaming ? "Live streaming via WebSocket" : "Polling every 10s"}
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

      {/* Views */}
      {view === "markets" && (
        <main className="grid flex-1 grid-cols-1 gap-px overflow-hidden bg-border lg:grid-cols-[260px_1fr_320px]">
          <section className="flex min-h-0 flex-col bg-panel">
            <div className="flex items-center justify-between border-b border-border px-3 py-1.5">
              <span className="text-[10px] uppercase tracking-wider text-text-faint">
                Watchlist
              </span>
              <div className="flex items-center gap-2">
                <span className="num text-[10px] text-text-faint">
                  {symbols.length}
                </span>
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

          <section className="flex min-h-[460px] flex-col bg-panel lg:min-h-0">
            <PriceChart symbol={active} livePrice={livePrices[active]} />
          </section>

          <section className="flex min-h-0 flex-col bg-panel">
            <NewsFeed symbol={active} />
          </section>
        </main>
      )}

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
