"use client";

import { useMemo, useState } from "react";
import { useMarketCaps, useMovers } from "@/lib/hooks";
import { REGIONS, DEFAULT_REGION } from "@/lib/regions";
import { colorClass, fmtMktCap, fmtPct, fmtPrice } from "@/lib/format";
import type { Mover } from "@/lib/types";

type Mode = "movers" | "mcap";

export function MoversPanel({
  livePrices,
  onSelect,
}: {
  livePrices: Record<string, number>;
  onSelect: (s: string) => void;
}) {
  const [region, setRegion] = useState(DEFAULT_REGION);
  const [mode, setMode] = useState<Mode>("movers");
  const { data, isLoading } = useMovers(region);

  const movers = useMemo(() => {
    return (data ?? []).map((m) => {
      const live = livePrices[m.symbol];
      if (live && live > 0 && m.price > 0) {
        const prevClose = m.price - m.change;
        if (prevClose > 0) {
          const change = live - prevClose;
          return { ...m, price: live, change, changePct: (change / prevClose) * 100 };
        }
      }
      return m;
    });
  }, [data, livePrices]);

  const symbols = useMemo(() => movers.map((m) => m.symbol), [movers]);
  const { data: caps } = useMarketCaps(mode === "mcap" ? symbols : []);
  const capMap = caps ?? {};

  const ranked = useMemo(
    () => [...movers].filter((m) => m.price > 0).sort((a, b) => b.changePct - a.changePct),
    [movers],
  );
  const gainers = ranked.slice(0, 12);
  const losers = ranked.slice(Math.max(12, ranked.length - 12)).reverse();

  const byCap = useMemo(
    () =>
      [...movers]
        .filter((m) => m.price > 0)
        .sort((a, b) => (capMap[b.symbol] ?? 0) - (capMap[a.symbol] ?? 0)),
    [movers, capMap],
  );

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      {/* Region tabs */}
      <div className="flex flex-wrap items-center gap-1 border-b border-border px-4 py-2">
        {REGIONS.map((r) => (
          <button
            key={r.id}
            onClick={() => setRegion(r.id)}
            className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
              region === r.id ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>

      {/* Mode toggle */}
      <div className="flex items-center gap-1 border-b border-border px-4 py-1.5">
        <button
          onClick={() => setMode("movers")}
          className={`rounded px-2.5 py-1 text-[11px] font-medium ${
            mode === "movers" ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"
          }`}
        >
          Top Movers
        </button>
        <button
          onClick={() => setMode("mcap")}
          className={`rounded px-2.5 py-1 text-[11px] font-medium ${
            mode === "mcap" ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"
          }`}
        >
          Market Cap
        </button>
      </div>

      {isLoading && movers.length === 0 ? (
        <div className="flex flex-1 items-center justify-center text-xs text-text-faint">
          Loading movers…
        </div>
      ) : mode === "movers" ? (
        <div className="grid grid-cols-1 gap-px bg-border md:grid-cols-2">
          <MoverList title="Top Gainers" rows={gainers} onSelect={onSelect} />
          <MoverList title="Top Losers" rows={losers} onSelect={onSelect} />
        </div>
      ) : (
        <div>
          <div className="grid grid-cols-[1.6fr_auto_auto_auto] gap-3 border-b border-border px-4 py-2 text-[10px] uppercase tracking-wider text-text-faint">
            <span>Name</span>
            <span className="text-right">Price</span>
            <span className="text-right">Chg%</span>
            <span className="text-right">Mkt Cap</span>
          </div>
          {byCap.map((m, i) => (
            <button
              key={m.symbol}
              onClick={() => onSelect(m.symbol)}
              className="grid w-full grid-cols-[1.6fr_auto_auto_auto] items-center gap-3 border-b border-border/40 px-4 py-2 text-sm hover:bg-panel-2/60"
            >
              <span className="flex min-w-0 items-center gap-2 text-left">
                <span className="num w-5 shrink-0 text-text-faint">{i + 1}</span>
                <span className="num shrink-0 font-semibold text-text">
                  {m.symbol.replace(/-USD$/, "")}
                </span>
                <span className="truncate text-xs text-text-dim">{m.name}</span>
              </span>
              <span className="num text-right text-text-dim">{fmtPrice(m.price)}</span>
              <span className={`num w-16 text-right ${colorClass(m.changePct)}`}>
                {fmtPct(m.changePct)}
              </span>
              <span className="num w-20 text-right text-text">
                {fmtMktCap(capMap[m.symbol])}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function MoverList({
  title,
  rows,
  onSelect,
}: {
  title: string;
  rows: Mover[];
  onSelect: (s: string) => void;
}) {
  return (
    <div className="bg-panel">
      <div className="border-b border-border px-4 py-2 text-[10px] uppercase tracking-wider text-text-faint">
        {title}
      </div>
      {rows.map((m) => (
        <button
          key={m.symbol}
          onClick={() => onSelect(m.symbol)}
          className="flex w-full items-center gap-3 border-b border-border/40 px-4 py-2.5 text-sm hover:bg-panel-2/60"
        >
          <span className="num w-20 shrink-0 text-left font-semibold text-text">
            {m.symbol}
          </span>
          <span className="flex-1 truncate text-left text-xs text-text-dim">
            {m.name}
          </span>
          <span className="num text-text-dim">{fmtPrice(m.price)}</span>
          <span className={`num w-16 text-right ${colorClass(m.changePct)}`}>
            {fmtPct(m.changePct)}
          </span>
        </button>
      ))}
    </div>
  );
}
