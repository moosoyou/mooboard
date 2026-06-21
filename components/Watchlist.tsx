"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useMarketCaps, useQuotes } from "@/lib/hooks";
import { colorClass, fmtMktCap, fmtPct, fmtPrice } from "@/lib/format";
import type { Quote } from "@/lib/types";

type SortKey = "manual" | "symbol" | "price" | "changePct" | "marketCap";

/** Overlay a live streamed price onto a polled quote. */
function applyLive(q: Quote, live?: number): Quote {
  if (live == null || live <= 0 || q.prevClose <= 0) return q;
  const change = live - q.prevClose;
  return {
    ...q,
    price: live,
    change,
    changePct: (change / q.prevClose) * 100,
  };
}

export function Watchlist({
  symbols,
  active,
  livePrices,
  onSelect,
  onRemove,
  onReorder,
}: {
  symbols: string[];
  active: string;
  livePrices: Record<string, number>;
  onSelect: (s: string) => void;
  onRemove: (s: string) => void;
  onReorder: (from: number, to: number) => void;
}) {
  const { data, isLoading, isError } = useQuotes(symbols);
  const { data: caps } = useMarketCaps(symbols);
  const capMap = caps ?? {};
  const [sortKey, setSortKey] = useState<SortKey>("manual");
  const [asc, setAsc] = useState(false);
  const prevPrices = useRef<Record<string, number>>({});
  const [flash, setFlash] = useState<Record<string, "up" | "down">>({});
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);

  const quotes = useMemo(() => {
    const map = new Map((data ?? []).map((q) => [q.symbol, q]));
    return symbols.map((s) => {
      const base =
        map.get(s) ??
        ({
          symbol: s,
          price: 0,
          change: 0,
          changePct: 0,
          high: 0,
          low: 0,
          open: 0,
          prevClose: 0,
          t: 0,
        } as Quote);
      return applyLive(base, livePrices[s]);
    });
  }, [data, symbols, livePrices]);

  useEffect(() => {
    const next: Record<string, "up" | "down"> = {};
    for (const q of quotes) {
      const prev = prevPrices.current[q.symbol];
      if (prev != null && q.price !== 0 && prev !== q.price) {
        next[q.symbol] = q.price > prev ? "up" : "down";
      }
      if (q.price !== 0) prevPrices.current[q.symbol] = q.price;
    }
    if (Object.keys(next).length) {
      setFlash(next);
      const id = setTimeout(() => setFlash({}), 600);
      return () => clearTimeout(id);
    }
  }, [quotes]);

  const sorted = useMemo(() => {
    if (sortKey === "manual") return quotes;
    const arr = [...quotes];
    arr.sort((a, b) => {
      let cmp: number;
      if (sortKey === "symbol") cmp = a.symbol.localeCompare(b.symbol);
      else if (sortKey === "marketCap")
        cmp = (capMap[a.symbol] ?? 0) - (capMap[b.symbol] ?? 0);
      else cmp = (a[sortKey] as number) - (b[sortKey] as number);
      return asc ? cmp : -cmp;
    });
    return arr;
  }, [quotes, sortKey, asc, capMap]);

  function toggleSort(key: Exclude<SortKey, "manual">) {
    if (key === sortKey) setAsc((v) => !v);
    else {
      setSortKey(key);
      setAsc(key === "symbol");
    }
  }

  const arrow = (key: SortKey) => (sortKey === key ? (asc ? " ▲" : " ▼") : "");
  const draggable = sortKey === "manual";

  function handleDrop(toIdx: number) {
    if (dragIdx != null && dragIdx !== toIdx) onReorder(dragIdx, toIdx);
    setDragIdx(null);
    setOverIdx(null);
  }

  return (
    <div className="flex h-full flex-col">
      <div className="grid grid-cols-[1fr_auto_auto_auto_20px] gap-2 border-b border-border px-3 py-2 text-[10px] uppercase tracking-wider text-text-faint">
        <button
          className="text-left hover:text-text-dim"
          onClick={() => (sortKey === "manual" ? toggleSort("symbol") : setSortKey("manual"))}
          title={sortKey === "manual" ? "Sort A–Z" : "Back to manual order (drag to reorder)"}
        >
          {sortKey === "manual" ? "⠿ Symbol" : `Symbol${arrow("symbol")}`}
        </button>
        <button
          className="text-right hover:text-text-dim"
          onClick={() => toggleSort("price")}
        >
          Last{arrow("price")}
        </button>
        <button
          className="text-right hover:text-text-dim"
          onClick={() => toggleSort("changePct")}
        >
          Chg%{arrow("changePct")}
        </button>
        <button
          className="text-right hover:text-text-dim"
          onClick={() => toggleSort("marketCap")}
          title="Market cap (USD)"
        >
          Cap{arrow("marketCap")}
        </button>
        <span />
      </div>
      <div className="flex-1 overflow-y-auto">
        {isLoading && (
          <div className="px-3 py-4 text-xs text-text-faint">Loading quotes…</div>
        )}
        {isError && (
          <div className="px-3 py-4 text-xs text-down">Failed to load quotes.</div>
        )}
        {sorted.length === 0 && !isLoading && (
          <div className="px-3 py-6 text-center text-xs text-text-faint">
            Watchlist empty — search a ticker above to add one.
          </div>
        )}
        {sorted.map((q) => {
          const idx = symbols.indexOf(q.symbol);
          const isActive = q.symbol === active;
          const fl = flash[q.symbol];
          return (
            <div
              key={q.symbol}
              draggable={draggable}
              onDragStart={() => setDragIdx(idx)}
              onDragOver={(e) => {
                if (!draggable) return;
                e.preventDefault();
                setOverIdx(idx);
              }}
              onDrop={() => handleDrop(idx)}
              onDragEnd={() => {
                setDragIdx(null);
                setOverIdx(null);
              }}
              onClick={() => onSelect(q.symbol)}
              className={`group grid grid-cols-[1fr_auto_auto_auto_20px] items-center gap-2 border-b border-border/40 px-3 py-2 text-sm transition-colors ${
                draggable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
              } ${isActive ? "bg-panel-2" : "hover:bg-panel-2/60"} ${
                overIdx === idx && dragIdx !== idx ? "border-t-2 border-t-accent" : ""
              } ${dragIdx === idx ? "opacity-40" : ""} ${
                fl === "up" ? "flash-up" : fl === "down" ? "flash-down" : ""
              }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                {isActive && (
                  <span className="h-7 w-0.5 shrink-0 rounded bg-accent" />
                )}
                <div className="min-w-0">
                  <div className="num truncate font-semibold leading-tight text-text">
                    {q.symbol}
                  </div>
                  {q.name && (
                    <div className="truncate text-[10px] leading-tight text-text-faint">
                      {q.name}
                    </div>
                  )}
                </div>
              </div>
              <span className="num text-right text-text-dim">
                {q.price ? fmtPrice(q.price) : "—"}
              </span>
              <span className={`num text-right ${colorClass(q.changePct)}`}>
                {q.price ? fmtPct(q.changePct) : "—"}
              </span>
              <span className="num text-right text-text-dim">
                {fmtMktCap(capMap[q.symbol])}
              </span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove(q.symbol);
                }}
                className="text-text-faint opacity-0 transition-opacity hover:text-down group-hover:opacity-100"
                title="Remove"
              >
                ✕
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
