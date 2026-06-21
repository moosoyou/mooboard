"use client";

import { useMemo, useState } from "react";
import { useMovers } from "@/lib/hooks";
import { REGIONS, DEFAULT_REGION } from "@/lib/regions";
import { colorClass, fmtPct, fmtPrice } from "@/lib/format";
import type { Mover } from "@/lib/types";

export function MoversPanel({
  livePrices,
  onSelect,
}: {
  livePrices: Record<string, number>;
  onSelect: (s: string) => void;
}) {
  const [region, setRegion] = useState(DEFAULT_REGION);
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

  const ranked = useMemo(
    () => [...movers].filter((m) => m.price > 0).sort((a, b) => b.changePct - a.changePct),
    [movers],
  );
  const gainers = ranked.slice(0, 12);
  const losers = ranked.slice(Math.max(12, ranked.length - 12)).reverse();

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      {/* Region tabs */}
      <div className="flex flex-wrap items-center gap-1 border-b border-border px-4 py-2">
        {REGIONS.map((r) => (
          <button
            key={r.id}
            onClick={() => setRegion(r.id)}
            className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
              region === r.id
                ? "bg-panel-2 text-text"
                : "text-text-faint hover:text-text-dim"
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>

      {isLoading && movers.length === 0 ? (
        <div className="flex flex-1 items-center justify-center text-xs text-text-faint">
          Loading movers…
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-px bg-border md:grid-cols-2">
          <MoverList title="Top Gainers" rows={gainers} onSelect={onSelect} />
          <MoverList title="Top Losers" rows={losers} onSelect={onSelect} />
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
