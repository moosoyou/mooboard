"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useMarketCaps, useQuotes } from "@/lib/hooks";
import { colorClass, fmtMktCap, fmtPair, fmtPct, fmtPrice } from "@/lib/format";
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
  assetClass = "equity",
  presets,
  onLoadPreset,
  onAdd,
  compact = false,
}: {
  symbols: string[];
  active: string;
  livePrices: Record<string, number>;
  onSelect: (s: string) => void;
  onRemove: (s: string) => void;
  onReorder: (from: number, to: number) => void;
  assetClass?: "equity" | "crypto";
  presets?: { id: string; label: string; symbols: string[] }[];
  onLoadPreset?: (p: { id: string; label: string; symbols: string[] }) => void;
  onAdd?: (symbol: string) => void;
  compact?: boolean;
}) {
  const isCrypto = assetClass === "crypto";
  const { data, isLoading, isError } = useQuotes(symbols);
  // Crypto has no market cap — the 4th column shows Hyperliquid 24h volume from
  // the quote instead, so skip the (equity-only) Yahoo market-cap fetch.
  const { data: caps } = useMarketCaps(isCrypto ? [] : symbols);
  const capMap = caps ?? {};
  const metricOf = (q: Quote) =>
    isCrypto ? q.volumeUsd ?? 0 : capMap[q.symbol] ?? 0;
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
      else if (sortKey === "marketCap") cmp = metricOf(a) - metricOf(b);
      else cmp = (a[sortKey] as number) - (b[sortKey] as number);
      return asc ? cmp : -cmp;
    });
    return arr;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quotes, sortKey, asc, capMap, isCrypto]);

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
      <div
        className={
          compact
            ? "flex items-center justify-center border-b border-border px-1.5 py-2 text-[9px] uppercase tracking-wider text-text-faint"
            : "grid grid-cols-[1fr_auto_auto_auto_20px] gap-2 border-b border-border px-3 py-2 text-[10px] uppercase tracking-wider text-text-faint"
        }
      >
        <button
          className={compact ? "truncate hover:text-text-dim" : "text-left hover:text-text-dim"}
          onClick={() => (sortKey === "manual" ? toggleSort("symbol") : setSortKey("manual"))}
          title={sortKey === "manual" ? "Sort A–Z" : "Back to manual order (drag to reorder)"}
        >
          {compact
            ? sortKey === "manual"
              ? "List"
              : `A–Z${arrow("symbol")}`
            : sortKey === "manual"
              ? "⠿ Symbol"
              : `Symbol${arrow("symbol")}`}
        </button>
        {!compact && (
          <>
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
              title={isCrypto ? "24h volume (USD)" : "Market cap (USD)"}
            >
              {isCrypto ? "Vol" : "Cap"}
              {arrow("marketCap")}
            </button>
            <span />
          </>
        )}
      </div>
      <div className="flex-1 overflow-y-auto">
        {isLoading && (
          <div className="px-3 py-4 text-xs text-text-faint">Loading quotes…</div>
        )}
        {isError && (
          <div className="px-3 py-4 text-xs text-down">Failed to load quotes.</div>
        )}
        {sorted.length === 0 && !isLoading && (
          compact ? (
            <div className="px-1.5 py-4 text-center text-[10px] text-text-faint">
              <div className="text-text-dim">Empty</div>
              <div className="mt-1 leading-tight">Use search</div>
            </div>
          ) : (
            <div className="px-3 py-6 text-center text-xs text-text-faint">
              <div className="text-text-dim">Your watchlist is empty</div>
              {onAdd && (
                <>
                  <div className="mt-3 text-[10px] uppercase tracking-wider">Try a ticker</div>
                  <div className="mt-1.5 flex flex-wrap justify-center gap-1.5">
                    {(isCrypto ? ["BTC-USD", "ETH-USD", "SOL-USD"] : ["AAPL", "NVDA", "MSFT"]).map((s) => (
                      <button
                        key={s}
                        onClick={() => onAdd(s)}
                        className="num rounded-full border border-border px-2.5 py-1 text-[11px] text-text-dim transition-colors hover:border-accent hover:text-text"
                      >
                        + {fmtPair(s)}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {presets && onLoadPreset && (
                <>
                  <div className="mt-4 text-[10px] uppercase tracking-wider">Or load a group</div>
                  <div className="mt-1.5 flex flex-wrap justify-center gap-1.5">
                    {presets.slice(0, 6).map((p) => (
                      <button
                        key={p.id}
                        onClick={() => onLoadPreset(p)}
                        className="rounded border border-border px-2 py-1 text-[11px] text-text-dim transition-colors hover:border-accent hover:text-text"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )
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
              role="button"
              aria-pressed={isActive}
              aria-label={`${fmtPair(q.symbol)}${q.name ? `, ${q.name}` : ""}${
                q.price ? `, ${fmtPrice(q.price)}, ${fmtPct(q.changePct)}` : ""
              }`}
              className={`group grid grid-cols-[1fr_auto_auto_auto_20px] items-center gap-2 border-b border-border/40 px-3 py-2 text-sm transition-colors ${
                compact ? "!grid-cols-1 !gap-1 !px-1.5 !py-1.5 text-center" : ""
              } ${draggable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"} ${
                isActive ? "bg-panel-2" : "hover:bg-panel-2/60"
              } ${overIdx === idx && dragIdx !== idx ? "border-t-2 border-t-accent" : ""} ${
                dragIdx === idx ? "opacity-40" : ""
              } ${fl === "up" ? "flash-up" : fl === "down" ? "flash-down" : ""}`}
            >
              <div className={compact ? "flex min-w-0 flex-col items-center gap-1" : "flex min-w-0 items-center gap-2"}>
                {isActive && (
                  <span
                    className={
                      compact
                        ? "h-0.5 w-8 shrink-0 rounded bg-accent"
                        : "h-7 w-0.5 shrink-0 rounded bg-accent"
                    }
                  />
                )}
                <div className="min-w-0">
                  <div
                    className={
                      compact
                        ? "num max-w-[4.4rem] truncate text-[11px] font-semibold leading-tight text-text"
                        : "num truncate font-semibold leading-tight text-text"
                    }
                  >
                    {fmtPair(q.symbol)}
                  </div>
                  {!compact && q.name && (
                    <div className="truncate text-[10px] leading-tight text-text-faint">
                      {q.name}
                    </div>
                  )}
                  {compact && (
                    <div className={`num mt-0.5 text-[10px] leading-tight ${colorClass(q.changePct)}`}>
                      {q.price ? fmtPct(q.changePct) : "—"}
                    </div>
                  )}
                </div>
              </div>
              {!compact && (
                <>
                  <span className="num text-right text-text-dim">
                    {q.price ? fmtPrice(q.price) : "—"}
                  </span>
                  <span className={`num text-right ${colorClass(q.changePct)}`}>
                    {q.price ? fmtPct(q.changePct) : "—"}
                  </span>
                  <span className="num text-right text-text-dim">
                    {fmtMktCap(metricOf(q) || null)}
                  </span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemove(q.symbol);
                    }}
                    className="text-text-faint opacity-0 transition-opacity hover:text-down group-hover:opacity-100 focus:opacity-100"
                    title="Remove"
                    aria-label={`Remove ${fmtPair(q.symbol)} from watchlist`}
                  >
                    ✕
                  </button>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
