"use client";

import { useMemo, useState } from "react";
import { useMovers } from "@/lib/hooks";
import { REGIONS, DEFAULT_REGION } from "@/lib/regions";
import { colorClass, fmtPct, fmtPrice } from "@/lib/format";
import type { Mover } from "@/lib/types";

function heatColor(pct: number): string {
  const clamped = Math.max(-4, Math.min(4, pct));
  const intensity = Math.min(1, Math.abs(clamped) / 4);
  if (clamped >= 0) return `rgba(22, 199, 132, ${0.12 + intensity * 0.6})`;
  return `rgba(234, 57, 67, ${0.12 + intensity * 0.6})`;
}

interface SectorGroup {
  sector: string;
  rows: Mover[];
  avg: number;
}

export function MoversPanel({
  livePrices,
  onSelect,
}: {
  livePrices: Record<string, number>;
  onSelect: (s: string) => void;
}) {
  const [region, setRegion] = useState(DEFAULT_REGION);
  const [focus, setFocus] = useState<string | null>(null);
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
  const gainers = ranked.slice(0, 8);
  // Start losers past the gainers so the two lists never overlap (small regions).
  const losers = ranked.slice(Math.max(8, ranked.length - 8)).reverse();

  // Group by sector, sorted by average move (most bullish sector first).
  const sectors = useMemo<SectorGroup[]>(() => {
    const map = new Map<string, Mover[]>();
    for (const m of movers) {
      if (!map.has(m.sector)) map.set(m.sector, []);
      map.get(m.sector)!.push(m);
    }
    return [...map.entries()]
      .map(([sector, rows]) => {
        const valid = rows.filter((r) => r.price > 0);
        const avg = valid.length
          ? valid.reduce((s, r) => s + r.changePct, 0) / valid.length
          : 0;
        rows.sort((a, b) => b.changePct - a.changePct);
        return { sector, rows, avg };
      })
      .sort((a, b) => b.avg - a.avg);
  }, [movers]);

  const focused = focus ? sectors.find((s) => s.sector === focus) : null;

  function changeRegion(id: string) {
    setRegion(id);
    setFocus(null);
  }

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      {/* Region tabs */}
      <div className="flex flex-wrap items-center gap-1 border-b border-border px-4 py-2">
        {REGIONS.map((r) => (
          <button
            key={r.id}
            onClick={() => changeRegion(r.id)}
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
      ) : focused ? (
        /* ---- Drill-down: one sector, magnified ---- */
        <div className="px-4 py-3">
          <div className="mb-3 flex items-center gap-3">
            <button
              onClick={() => setFocus(null)}
              className="rounded border border-border px-2 py-1 text-[11px] text-text-dim hover:border-border-strong hover:text-text"
            >
              ← All sectors
            </button>
            <span className="text-sm font-semibold text-text">{focused.sector}</span>
            <span className={`num text-xs ${colorClass(focused.avg)}`}>
              avg {fmtPct(focused.avg)}
            </span>
            <span className="num text-[11px] text-text-faint">
              {focused.rows.length} names
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4">
            {focused.rows.map((m) => (
              <button
                key={m.symbol}
                onClick={() => onSelect(m.symbol)}
                style={{ background: heatColor(m.changePct) }}
                className="flex flex-col items-start rounded p-3 text-left transition-transform hover:scale-[1.03]"
                title={m.name}
              >
                <span className="num text-base font-bold text-text">{m.symbol}</span>
                <span className="w-full truncate text-[11px] text-text-dim">
                  {m.name}
                </span>
                <div className="mt-1 flex w-full items-baseline justify-between">
                  <span className="num text-xs text-text-dim">
                    {m.price > 0 ? fmtPrice(m.price) : "—"}
                  </span>
                  <span className="num text-sm font-semibold text-text">
                    {m.price > 0 ? fmtPct(m.changePct) : "—"}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      ) : (
        /* ---- Overview: gainers/losers + sector-grouped heatmap ---- */
        <>
          <div className="grid grid-cols-1 gap-px border-b border-border bg-border md:grid-cols-2">
            <MoverList title="Top Gainers" rows={gainers} onSelect={onSelect} />
            <MoverList title="Top Losers" rows={losers} onSelect={onSelect} />
          </div>

          <div className="px-4 py-3">
            <div className="mb-2 text-[10px] uppercase tracking-wider text-text-faint">
              Heatmap · by sector · click a sector to expand
            </div>
            <div className="space-y-3">
              {sectors.map((g) => (
                <div key={g.sector}>
                  <button
                    onClick={() => setFocus(g.sector)}
                    className="mb-1 flex w-full items-center gap-2 text-left"
                  >
                    <span className="text-[11px] font-semibold text-text-dim group-hover:text-text">
                      {g.sector}
                    </span>
                    <span
                      className="inline-block h-2 w-2 rounded-sm"
                      style={{ background: heatColor(g.avg) }}
                    />
                    <span className={`num text-[10px] ${colorClass(g.avg)}`}>
                      {fmtPct(g.avg)}
                    </span>
                    <span className="text-[10px] text-text-faint">
                      ({g.rows.length}) ⤢
                    </span>
                  </button>
                  <div className="grid grid-cols-3 gap-1 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
                    {g.rows.map((m) => (
                      <button
                        key={m.symbol}
                        onClick={() => onSelect(m.symbol)}
                        style={{ background: heatColor(m.changePct) }}
                        className="flex flex-col items-start rounded px-1.5 py-1 text-left transition-transform hover:scale-[1.04]"
                        title={`${m.name} · ${fmtPct(m.changePct)}`}
                      >
                        <span className="num truncate text-[11px] font-bold text-text">
                          {m.symbol.replace(/\.[A-Z]+$/, "")}
                        </span>
                        <span className="num text-[10px] font-semibold text-text">
                          {m.price > 0 ? fmtPct(m.changePct) : "—"}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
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
          className="flex w-full items-center gap-3 border-b border-border/40 px-4 py-2 text-sm hover:bg-panel-2/60"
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
