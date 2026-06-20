"use client";

import { useMemo } from "react";
import { useMovers } from "@/lib/hooks";
import { colorClass, fmtPct, fmtPrice } from "@/lib/format";
import type { Mover } from "@/lib/types";

function heatColor(pct: number): string {
  const clamped = Math.max(-4, Math.min(4, pct));
  const intensity = Math.min(1, Math.abs(clamped) / 4);
  if (clamped >= 0) {
    return `rgba(22, 199, 132, ${0.15 + intensity * 0.6})`;
  }
  return `rgba(234, 57, 67, ${0.15 + intensity * 0.6})`;
}

export function MoversPanel({
  livePrices,
  onSelect,
}: {
  livePrices: Record<string, number>;
  onSelect: (s: string) => void;
}) {
  const { data, isLoading } = useMovers();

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

  const gainers = [...movers].sort((a, b) => b.changePct - a.changePct).slice(0, 8);
  const losers = [...movers].sort((a, b) => a.changePct - b.changePct).slice(0, 8);

  const sectors = useMemo(() => {
    const map = new Map<string, Mover[]>();
    for (const m of movers) {
      if (!map.has(m.sector)) map.set(m.sector, []);
      map.get(m.sector)!.push(m);
    }
    return [...map.entries()];
  }, [movers]);

  if (isLoading && movers.length === 0) {
    return (
      <div className="flex h-full items-center justify-center text-xs text-text-faint">
        Loading market movers…
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      {/* Gainers / Losers */}
      <div className="grid grid-cols-1 gap-px border-b border-border bg-border md:grid-cols-2">
        <MoverList title="Top Gainers" rows={gainers} onSelect={onSelect} />
        <MoverList title="Top Losers" rows={losers} onSelect={onSelect} />
      </div>

      {/* Heatmap */}
      <div className="px-4 py-3">
        <div className="mb-2 text-[10px] uppercase tracking-wider text-text-faint">
          Heatmap · % change by sector
        </div>
        <div className="space-y-3">
          {sectors.map(([sector, items]) => (
            <div key={sector}>
              <div className="mb-1 text-[11px] font-medium text-text-dim">
                {sector}
              </div>
              <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
                {items
                  .slice()
                  .sort((a, b) => b.changePct - a.changePct)
                  .map((m) => (
                    <button
                      key={m.symbol}
                      onClick={() => onSelect(m.symbol)}
                      style={{ background: heatColor(m.changePct) }}
                      className="flex flex-col items-start rounded p-2 text-left transition-transform hover:scale-[1.03]"
                    >
                      <span className="num text-sm font-bold text-text">
                        {m.symbol}
                      </span>
                      <span className="num text-xs font-semibold text-text">
                        {fmtPct(m.changePct)}
                      </span>
                    </button>
                  ))}
              </div>
            </div>
          ))}
        </div>
      </div>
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
          className="flex w-full items-center gap-3 border-b border-border/40 px-4 py-2 text-sm hover:bg-panel-2/60"
        >
          <span className="num w-14 text-left font-semibold text-text">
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
