"use client";

import { useMemo, useState } from "react";
import { useMarketCaps, useMovers } from "@/lib/hooks";
import { REGIONS } from "@/lib/regions";
import { colorClass, fmtMktCap, fmtPair, fmtPct, fmtPrice } from "@/lib/format";
import type { Mover } from "@/lib/types";

type AssetClass = "equity" | "crypto";
type Mode = "heatmap" | "movers" | "rank";
type CryptoMetric = "volumeUsd" | "openInterestUsd" | "changePct";
type CryptoMarket = "crypto" | "tradfi";

const EQUITY_REGIONS = REGIONS.filter((r) => r.id !== "crypto");

const CRYPTO_MARKETS: { id: CryptoMarket; label: string }[] = [
  { id: "crypto", label: "Crypto" },
  { id: "tradfi", label: "TradFi" },
];

const CRYPTO_METRICS: { id: CryptoMetric; label: string }[] = [
  { id: "volumeUsd", label: "24h Vol" },
  { id: "openInterestUsd", label: "Open Int" },
  { id: "changePct", label: "% Change" },
];

/** Tile background — green/red, intensity scaling with |% move| (saturates ±6%). */
function tileColor(pct: number): string {
  const a = 0.12 + Math.min(Math.abs(pct) / 6, 1) * 0.6;
  if (pct > 0) return `rgba(22,199,132,${a})`;
  if (pct < 0) return `rgba(234,57,67,${a})`;
  return "rgba(139,152,168,0.12)";
}

export function MoversPanel({
  livePrices,
  onSelect,
}: {
  livePrices: Record<string, number>;
  onSelect: (s: string) => void;
}) {
  const [assetClass, setAssetClass] = useState<AssetClass>("equity");
  const [region, setRegion] = useState(EQUITY_REGIONS[0].id);
  const [cryptoMarket, setCryptoMarket] = useState<CryptoMarket>("crypto");
  const [metric, setMetric] = useState<CryptoMetric>("volumeUsd");
  const [mode, setMode] = useState<Mode>("heatmap");

  const isCrypto = assetClass === "crypto";
  const regionId = isCrypto ? cryptoMarket : region;
  const { data, isLoading } = useMovers(regionId);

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

  const valid = useMemo(() => movers.filter((m) => m.price > 0), [movers]);

  // Equity market cap (rank mode only).
  const symbols = useMemo(() => valid.map((m) => m.symbol), [valid]);
  const { data: caps } = useMarketCaps(
    !isCrypto && mode === "rank" ? symbols : [],
  );
  const capMap = caps ?? {};

  const metricOf = (m: Mover) =>
    isCrypto
      ? metric === "changePct"
        ? m.changePct
        : (m[metric] ?? 0)
      : capMap[m.symbol] ?? 0;

  const ranked = useMemo(
    () => [...valid].sort((a, b) => b.changePct - a.changePct),
    [valid],
  );
  const gainers = ranked.slice(0, 10);
  // Bottom 10, biggest loser first.
  const losers = ranked.slice(Math.max(10, ranked.length - 10)).reverse();

  const byMetric = useMemo(
    () => [...valid].sort((a, b) => metricOf(b) - metricOf(a)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [valid, capMap, isCrypto, metric],
  );

  // Heatmap tiles: equity grouped by sector; crypto a flat grid (top by metric).
  const heatTiles = isCrypto ? byMetric.slice(0, 96) : valid;
  const sectorGroups = useMemo(() => {
    if (isCrypto) return null;
    const m = new Map<string, Mover[]>();
    for (const t of heatTiles) {
      const s = t.sector || "Other";
      if (!m.has(s)) m.set(s, []);
      m.get(s)!.push(t);
    }
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [heatTiles, isCrypto]);

  const rankLabel = isCrypto
    ? CRYPTO_METRICS.find((x) => x.id === metric)!.label
    : "Mkt Cap";

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      {/* Asset class */}
      <div className="flex items-center gap-1 border-b border-border px-4 py-2">
        {(["equity", "crypto"] as AssetClass[]).map((c) => (
          <button
            key={c}
            onClick={() => {
              setAssetClass(c);
              if (c === "crypto" && mode === "rank") setMode("heatmap");
            }}
            className={`rounded px-3 py-1 text-[12px] font-semibold capitalize transition-colors ${
              assetClass === c ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"
            }`}
          >
            {c}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-1">
          <ModeBtn active={mode === "heatmap"} onClick={() => setMode("heatmap")}>
            Heatmap
          </ModeBtn>
          <ModeBtn active={mode === "movers"} onClick={() => setMode("movers")}>
            Movers
          </ModeBtn>
          <ModeBtn active={mode === "rank"} onClick={() => setMode("rank")}>
            {isCrypto ? "Ranking" : "Market Cap"}
          </ModeBtn>
        </div>
      </div>

      {/* Subcategory: equity regions, or crypto market + rank metric */}
      <div className="flex flex-wrap items-center gap-1 border-b border-border px-4 py-1.5">
        {isCrypto
          ? [
              ...CRYPTO_MARKETS.map((m) => (
                <button
                  key={m.id}
                  onClick={() => setCryptoMarket(m.id)}
                  className={`rounded px-2.5 py-1 text-[11px] font-semibold ${
                    cryptoMarket === m.id ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"
                  }`}
                >
                  {m.label}
                </button>
              )),
              <span key="sep" className="mx-1 text-text-faint">·</span>,
              ...CRYPTO_METRICS.map((x) => (
                <button
                  key={x.id}
                  onClick={() => setMetric(x.id)}
                  className={`rounded px-2.5 py-1 text-[11px] font-medium ${
                    metric === x.id ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"
                  }`}
                >
                  {x.label}
                </button>
              )),
            ]
          : EQUITY_REGIONS.map((r) => (
              <button
                key={r.id}
                onClick={() => setRegion(r.id)}
                className={`rounded px-2.5 py-1 text-[11px] font-medium ${
                  region === r.id ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"
                }`}
              >
                {r.label}
              </button>
            ))}
      </div>

      {isLoading && valid.length === 0 ? (
        <div className="flex flex-1 items-center justify-center text-xs text-text-faint">
          Loading {assetClass}…
        </div>
      ) : mode === "movers" ? (
        <div className="grid grid-cols-1 gap-px bg-border md:grid-cols-2">
          <MoverList title="Top Gainers" rows={gainers} onSelect={onSelect} />
          <MoverList title="Top Losers" rows={losers} onSelect={onSelect} />
        </div>
      ) : mode === "rank" ? (
        <RankTable
          rows={byMetric}
          metricOf={metricOf}
          metricLabel={rankLabel}
          onSelect={onSelect}
        />
      ) : isCrypto ? (
        <TileGrid rows={heatTiles} onSelect={onSelect} />
      ) : (
        <div className="flex flex-col gap-3 p-3">
          {sectorGroups!.map(([sector, rows]) => (
            <div key={sector}>
              <div className="mb-1 px-1 text-[10px] uppercase tracking-wider text-text-faint">
                {sector}
              </div>
              <TileGrid rows={rows} onSelect={onSelect} flat />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function TileGrid({
  rows,
  onSelect,
  flat,
}: {
  rows: Mover[];
  onSelect: (s: string) => void;
  flat?: boolean;
}) {
  return (
    <div
      className={`grid gap-1 ${flat ? "" : "p-3"}`}
      style={{ gridTemplateColumns: "repeat(auto-fill, minmax(96px, 1fr))" }}
    >
      {rows.map((m) => (
        <button
          key={m.symbol}
          onClick={() => onSelect(m.symbol)}
          title={`${m.name} · ${fmtPct(m.changePct)}`}
          className="flex flex-col gap-0.5 rounded px-2 py-1.5 text-left transition-transform hover:scale-[1.03]"
          style={{ background: tileColor(m.changePct) }}
        >
          <span className="num truncate text-[11px] font-bold text-text">
            {m.symbol.replace(/-USD$|-XYZ$/i, "")}
          </span>
          <span className="num text-[10px] text-text/80">{fmtPrice(m.price)}</span>
          <span className="num text-[10px] font-semibold text-text">
            {fmtPct(m.changePct)}
          </span>
        </button>
      ))}
    </div>
  );
}

function RankTable({
  rows,
  metricOf,
  metricLabel,
  onSelect,
}: {
  rows: Mover[];
  metricOf: (m: Mover) => number;
  metricLabel: string;
  onSelect: (s: string) => void;
}) {
  return (
    <div>
      <div className="grid grid-cols-[1.6fr_auto_auto_auto] gap-3 border-b border-border px-4 py-2 text-[10px] uppercase tracking-wider text-text-faint">
        <span>Name</span>
        <span className="text-right">Price</span>
        <span className="text-right">Chg%</span>
        <span className="text-right">{metricLabel}</span>
      </div>
      {rows.map((m, i) => (
        <button
          key={m.symbol}
          onClick={() => onSelect(m.symbol)}
          className="grid w-full grid-cols-[1.6fr_auto_auto_auto] items-center gap-3 border-b border-border/40 px-4 py-2 text-sm hover:bg-panel-2/60"
        >
          <span className="flex min-w-0 items-center gap-2 text-left">
            <span className="num w-5 shrink-0 text-text-faint">{i + 1}</span>
            <span className="num shrink-0 font-semibold text-text">
              {fmtPair(m.symbol)}
            </span>
            <span className="truncate text-xs text-text-dim">{m.name}</span>
          </span>
          <span className="num text-right text-text-dim">{fmtPrice(m.price)}</span>
          <span className={`num w-16 text-right ${colorClass(m.changePct)}`}>
            {fmtPct(m.changePct)}
          </span>
          <span className="num w-20 text-right text-text">
            {fmtMktCap(metricOf(m) || null)}
          </span>
        </button>
      ))}
    </div>
  );
}

function ModeBtn({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded px-2.5 py-1 text-[11px] font-medium ${
        active ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"
      }`}
    >
      {children}
    </button>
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
          <span className="num w-24 shrink-0 text-left font-semibold text-text">
            {fmtPair(m.symbol)}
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
