"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  buildHeatmap,
  classMove,
  heatmapNeighbors,
  heatmapStateFromPath,
  type HeatmapState,
} from "@/lib/heatmapRoute";
import { useHeatmap, useMovers } from "@/lib/hooks";
import { REGIONS } from "@/lib/regions";
import { COMMODITY_CATEGORIES } from "@/lib/commodities";
import { colorClass, fmtMktCap, fmtPair, fmtPct, fmtPrice } from "@/lib/format";
import { marketForRegion, type MarketId } from "@/lib/marketSession";

type AssetClass = "equity" | "crypto" | "commodity";
type Mode = "heatmap" | "movers" | "rank";

const ASSET_CLASSES: { id: AssetClass; label: string }[] = [
  { id: "equity", label: "Equity" },
  { id: "crypto", label: "Crypto" },
  { id: "commodity", label: "Commodities" },
];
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

/** A heatmap constituent, normalized across asset classes. */
interface Tile {
  symbol: string;
  name: string;
  sector: string;
  price: number;
  changePct: number;
  /** Treemap area weight. */
  area: number;
  /** Value for the ranking table / column. */
  metricVal: number;
}

/** Tile background — green/red, intensity scaling with |% move| (saturates ±6%).
 * Alpha floor is 0.18 so small-move and neutral tiles stay visible on the
 * pure-black base (0.1 sank into #000). */
function tileColor(pct: number): string {
  const a = 0.18 + Math.min(Math.abs(pct) / 6, 1) * 0.54;
  if (pct > 0) return `rgba(63,206,143,${a})`;
  if (pct < 0) return `rgba(240,85,95,${a})`;
  return "rgba(148,148,148,0.22)";
}

const short = (sym: string) => sym.replace(/-USD$|-XYZ$/i, "");

/** Exchange/asset tag derived from a symbol's shape. */
function venueOf(sym: string): string {
  const dot = sym.lastIndexOf(".");
  if (dot !== -1) return sym.slice(dot + 1).toUpperCase();
  if (/-USD$/i.test(sym)) return "Crypto";
  if (/-XYZ$/i.test(sym)) return "HL Perp";
  if (/=F$/i.test(sym)) return "Future";
  return "US";
}

/** Rich hover tooltip for a heatmap tile. */
function tileTooltip(t: Tile): string {
  const parts = [
    `${short(t.symbol)} · ${t.name}`,
    venueOf(t.symbol),
    fmtPrice(t.price),
    fmtPct(t.changePct),
  ];
  if (t.metricVal > 0) parts.push(fmtMktCap(t.metricVal));
  return parts.join("  ·  ");
}
/** Tile label: US tickers/crypto are recognizable as-is, but Asian numeric
 * codes (0005.HK, 005930.KS) aren't — show the company name for those. */
const tileLabel = (t: { symbol: string; name: string }) =>
  /\.[A-Za-z]+$/.test(t.symbol) || t.symbol.endsWith("=F") ? t.name : short(t.symbol);

// ---- squarified treemap ----
interface Rect { x: number; y: number; w: number; h: number }
function squarify<T extends { value: number }>(items: T[], rect: Rect): (T & Rect)[] {
  const out: (T & Rect)[] = [];
  const valid = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  const total = valid.reduce((s, i) => s + i.value, 0);
  if (total <= 0 || rect.w <= 0 || rect.h <= 0) return out;
  let { x, y, w, h } = rect;
  const area = w * h;
  const scaled = valid.map((i) => ({ item: i, a: (i.value / total) * area }));
  let row: { item: T; a: number }[] = [];
  const sum = (r: { a: number }[]) => r.reduce((s, e) => s + e.a, 0);
  const worst = (r: { a: number }[], side: number) => {
    if (!r.length) return Infinity;
    const s = sum(r);
    const mx = Math.max(...r.map((e) => e.a));
    const mn = Math.min(...r.map((e) => e.a));
    return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn));
  };
  const layoutRow = (r: { item: T; a: number }[]) => {
    const s = sum(r);
    if (w <= h) {
      const rh = s / w;
      let cx = x;
      for (const e of r) { const rw = e.a / rh; out.push({ ...(e.item as T), x: cx, y, w: rw, h: rh }); cx += rw; }
      y += rh; h -= rh;
    } else {
      const cw = s / h;
      let cy = y;
      for (const e of r) { const rh = e.a / cw; out.push({ ...(e.item as T), x, y: cy, w: cw, h: rh }); cy += rh; }
      x += cw; w -= cw;
    }
  };
  for (const e of scaled) {
    const side = Math.min(w, h);
    if (!row.length || worst([...row, e], side) <= worst(row, side)) row.push(e);
    else { layoutRow(row); row = [e]; }
  }
  if (row.length) layoutRow(row);
  return out;
}

function TreeMap({
  tiles,
  groupBySector,
  onSelect,
}: {
  tiles: Tile[];
  groupBySector: boolean;
  onSelect: (s: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [dim, setDim] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setDim({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { cells, labels } = useMemo(() => {
    const W = dim.w, H = dim.h;
    if (!W || !H || !tiles.length) return { cells: [] as (Tile & Rect)[], labels: [] as (Rect & { sector: string })[] };
    const withVal = (t: Tile) => ({ ...t, value: Math.max(t.area, 1) });
    if (!groupBySector) {
      return { cells: squarify(tiles.map(withVal), { x: 0, y: 0, w: W, h: H }), labels: [] };
    }
    const groups = new Map<string, Tile[]>();
    for (const t of tiles) {
      const s = t.sector || "Other";
      if (!groups.has(s)) groups.set(s, []);
      groups.get(s)!.push(t);
    }
    const groupItems = [...groups.entries()].map(([sector, children]) => ({
      sector,
      children,
      value: children.reduce((s, c) => s + Math.max(c.area, 1), 0),
    }));
    const sectorRects = squarify(groupItems, { x: 0, y: 0, w: W, h: H });
    const cells: (Tile & Rect)[] = [];
    const labels: (Rect & { sector: string })[] = [];
    const LH = 14;
    for (const sr of sectorRects) {
      labels.push({ sector: sr.sector, x: sr.x, y: sr.y, w: sr.w, h: LH });
      const inner = { x: sr.x + 1, y: sr.y + LH, w: sr.w - 2, h: sr.h - LH - 1 };
      if (inner.w > 2 && inner.h > 2) cells.push(...squarify(sr.children.map(withVal), inner));
    }
    return { cells, labels };
  }, [tiles, dim, groupBySector]);

  return (
    <div ref={ref} className="relative min-h-0 flex-1">
      {labels.map((l) => (
        <div
          key={`L${l.sector}-${l.x}`}
          className="pointer-events-none absolute overflow-hidden whitespace-nowrap px-1 text-meta font-semibold uppercase tracking-wider text-text-faint"
          style={{ left: l.x, top: l.y, width: l.w, height: l.h, lineHeight: `${l.h}px` }}
        >
          {l.sector}
        </div>
      ))}
      {cells.map((c) => (
        <button
          key={c.symbol}
          onClick={() => onSelect(c.symbol)}
          title={tileTooltip(c)}
          aria-label={tileTooltip(c)}
          className="group absolute flex flex-col items-center justify-center overflow-hidden border border-bg/60 px-0.5 text-center transition-[filter] hover:brightness-125"
          style={{ left: c.x, top: c.y, width: c.w, height: c.h, background: tileColor(c.changePct) }}
        >
          {c.w >= 30 && c.h >= 18 && (
            <span className="w-full truncate px-0.5 font-bold leading-none text-text" style={{ fontSize: Math.min(15, Math.max(8, c.w / 5)) }}>
              {tileLabel(c)}
            </span>
          )}
          {c.w >= 38 && c.h >= 32 && (
            <span className="num leading-none text-text/90" style={{ fontSize: 10, marginTop: 2 }}>
              {fmtPct(c.changePct)}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

export function MoversPanel({
  onSelect,
  onContextChange,
}: {
  livePrices?: Record<string, number>;
  onSelect: (s: string) => void;
  /** Report the market currently shown so the header session label can match. */
  onContextChange?: (market: MarketId) => void;
}) {
  // Heatmap state is driven by the URL (/heatmap/<class>/<category>[/<mode>]) so
  // each sheet is deep-linkable, refresh-stable and Back/Forward-navigable. The
  // board is rendered by app/heatmap/layout.tsx, so a move does not remount it.
  const pathname = usePathname();
  const { assetClass, region, cryptoMarket, metric, commodityCat, mode } = heatmapStateFromPath(pathname);

  // One history entry per move, through the Next router — NOT raw
  // window.history.pushState. Next's patched pushState copies the CURRENT
  // router tree into every entry it adds, so /heatmap/crypto/… was stored with
  // the /heatmap page's tree; after a refresh, Back restored those mismatched
  // entries and the panel froze on one sheet while the URL moved on, and every
  // later click changed only the URL. router.push stores each address with its
  // own tree, as the Biopharma and K-beauty boards do. scroll: false, because
  // a toggle is not a new page.
  //
  // A move builds on the LIVE address, not this render's closure, so
  // back-to-back toggles never rebuild from stale state — and on the move still
  // in flight, if any, because router.push changes the URL only once the move
  // commits: a second click before then would otherwise drop the first. A click
  // on what is already shown adds nothing to the history.
  const router = useRouter();
  const inFlight = useRef<string | null>(null);
  useEffect(() => {
    inFlight.current = null;
  }, [pathname]);
  const go = (move: Partial<HeatmapState> | ((current: HeatmapState) => Partial<HeatmapState>)) => {
    const current = heatmapStateFromPath(inFlight.current ?? window.location.pathname);
    const href = buildHeatmap({ ...current, ...(typeof move === "function" ? move(current) : move) });
    if (href === buildHeatmap(current)) return;
    inFlight.current = href;
    router.push(href, { scroll: false });
  };

  // Prefetch what the buttons on screen lead to, so a move commits without
  // waiting on the server, as instantly as the old in-page switch. The pages
  // are prerendered and render nothing; addresses already fetched are reused.
  useEffect(() => {
    for (const href of heatmapNeighbors(heatmapStateFromPath(pathname))) router.prefetch(href);
  }, [router, pathname]);

  const isCrypto = assetClass === "crypto";
  const isCommodity = assetClass === "commodity";

  // Keep the parent informed of the active market (for the header session).
  useEffect(() => {
    onContextChange?.(isCrypto ? "crypto" : isCommodity ? "commodity" : marketForRegion(region));
  }, [isCrypto, isCommodity, region, onContextChange]);
  const eqHeat = useHeatmap(region, !isCrypto && !isCommodity);
  const cryptoMov = useMovers(cryptoMarket, isCrypto);
  const commodityMov = useMovers("commodities", isCommodity);
  const isLoading = isCrypto ? cryptoMov.isLoading : isCommodity ? commodityMov.isLoading : eqHeat.isLoading;

  const tiles = useMemo<Tile[]>(() => {
    if (isCrypto) {
      return (cryptoMov.data ?? [])
        .filter((m) => m.price > 0)
        .map((m) => {
          const vol = m.volumeUsd ?? 0;
          const oi = m.openInterestUsd ?? 0;
          return {
            symbol: m.symbol,
            name: m.name,
            sector: m.sector,
            price: m.price,
            changePct: m.changePct,
            area: metric === "openInterestUsd" ? oi : vol,
            metricVal: metric === "changePct" ? m.changePct : metric === "openInterestUsd" ? oi : vol,
          };
        });
    }
    if (isCommodity) {
      // No market cap / clean USD volume → equal-area tiles grouped by category,
      // colored by % move (same visual language as the crypto % heatmap).
      return (commodityMov.data ?? [])
        .filter((m) => m.price > 0 && (commodityCat === "all" || m.sector === commodityCat))
        .map((m) => ({
          symbol: m.symbol,
          name: m.name,
          sector: m.sector,
          price: m.price,
          changePct: m.changePct,
          area: 1,
          metricVal: m.changePct,
        }));
    }
    return (eqHeat.data ?? [])
      .filter((c) => c.price > 0)
      .map((c) => ({
        symbol: c.symbol,
        name: c.name,
        sector: c.sector,
        price: c.price,
        changePct: c.changePct,
        area: c.marketCap,
        metricVal: c.marketCap,
      }));
  }, [isCrypto, isCommodity, cryptoMov.data, commodityMov.data, eqHeat.data, metric, commodityCat]);

  const ranked = useMemo(() => [...tiles].sort((a, b) => b.changePct - a.changePct), [tiles]);
  const gainers = ranked.slice(0, 10);
  const losers = ranked.slice(Math.max(10, ranked.length - 10)).reverse();
  const byMetric = useMemo(
    () => [...tiles].sort((a, b) => b.metricVal - a.metricVal),
    [tiles],
  );

  // Group tiles by sector only when we actually have sectors (US/HK); Korea
  // (Naver) has no sector data → render a flat market-cap treemap.
  const sectorCount = useMemo(
    () => new Set(tiles.filter((t) => t.sector && t.sector !== "Other").map((t) => t.sector)).size,
    [tiles],
  );
  const groupBySector = !isCrypto && sectorCount >= 2;

  const metricLabel = isCrypto
    ? CRYPTO_METRICS.find((x) => x.id === metric)!.label
    : isCommodity
      ? "Chg%"
      : "Mkt Cap";
  const fmtMetric = (t: Tile) =>
    (isCrypto && metric === "changePct") || isCommodity ? fmtPct(t.changePct) : fmtMktCap(t.metricVal || null);

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Asset class + mode */}
      <div className="flex items-center gap-1 border-b border-border px-4 py-2">
        {ASSET_CLASSES.map((c) => (
          <button
            key={c.id}
            onClick={() => go((current) => classMove(current, c.id))}
            className={`rounded px-3 py-1 text-xs font-semibold transition-colors ${
              assetClass === c.id ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"
            }`}
          >
            {c.label}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-1">
          <ModeBtn active={mode === "heatmap"} onClick={() => go({ mode: "heatmap" })}>Heatmap</ModeBtn>
          <ModeBtn active={mode === "movers"} onClick={() => go({ mode: "movers" })}>Movers</ModeBtn>
          <ModeBtn active={mode === "rank"} onClick={() => go({ mode: "rank" })}>
            {isCrypto || isCommodity ? "Ranking" : "Market Cap"}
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
                  onClick={() => go({ cryptoMarket: m.id })}
                  className={`rounded px-2.5 py-1 text-data font-semibold ${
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
                  onClick={() => go({ metric: x.id })}
                  className={`rounded px-2.5 py-1 text-data font-medium ${
                    metric === x.id ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"
                  }`}
                >
                  {x.label}
                </button>
              )),
            ]
          : isCommodity
          ? ["all", ...COMMODITY_CATEGORIES].map((cat) => (
              <button
                key={cat}
                onClick={() => go({ commodityCat: cat })}
                className={`rounded px-2.5 py-1 text-data font-medium ${
                  commodityCat === cat ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"
                }`}
              >
                {cat === "all" ? "All" : cat}
              </button>
            ))
          : EQUITY_REGIONS.map((r) => (
              <button
                key={r.id}
                onClick={() => go({ region: r.id })}
                className={`rounded px-2.5 py-1 text-data font-medium ${
                  region === r.id ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"
                }`}
              >
                {r.label}
              </button>
            ))}
      </div>

      {isLoading && tiles.length === 0 ? (
        <div className="flex flex-1 items-center justify-center text-xs text-text-faint">
          Loading {assetClass}…
        </div>
      ) : mode === "heatmap" ? (
        <TreeMap tiles={isCrypto ? byMetric.slice(0, 120) : tiles} groupBySector={groupBySector} onSelect={onSelect} />
      ) : mode === "movers" ? (
        <div className="grid flex-1 grid-cols-1 gap-px overflow-y-auto bg-border md:grid-cols-2">
          <MoverList title="Top Gainers" rows={gainers} onSelect={onSelect} />
          <MoverList title="Top Losers" rows={losers} onSelect={onSelect} />
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto">
          <div className="grid grid-cols-[1.6fr_auto_auto_auto] gap-3 border-b border-border px-4 py-2 text-label uppercase tracking-wider text-text-faint">
            <span>Name</span>
            <span className="text-right">Price</span>
            <span className="text-right">Chg%</span>
            <span className="text-right">{metricLabel}</span>
          </div>
          {byMetric.map((t, i) => (
            <button
              key={t.symbol}
              onClick={() => onSelect(t.symbol)}
              className="grid w-full grid-cols-[1.6fr_auto_auto_auto] items-center gap-3 border-b border-border/40 px-4 py-2 text-sm hover:bg-panel-2/60"
            >
              <span className="flex min-w-0 items-center gap-2 text-left">
                <span className="num w-5 shrink-0 text-text-faint">{i + 1}</span>
                <span className="num shrink-0 font-semibold text-text">{fmtPair(t.symbol)}</span>
                <span className="truncate text-xs text-text-dim">{t.name}</span>
              </span>
              <span className="num text-right text-text-dim">{fmtPrice(t.price)}</span>
              <span className={`num w-16 text-right ${colorClass(t.changePct)}`}>{fmtPct(t.changePct)}</span>
              <span className="num w-20 text-right text-text">{fmtMetric(t)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ModeBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`rounded px-2.5 py-1 text-data font-medium ${
        active ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"
      }`}
    >
      {children}
    </button>
  );
}

function MoverList({ title, rows, onSelect }: { title: string; rows: Tile[]; onSelect: (s: string) => void }) {
  return (
    <div className="bg-panel">
      <div className="border-b border-border px-4 py-2 text-label uppercase tracking-wider text-text-faint">
        {title}
      </div>
      {rows.map((m) => (
        <button
          key={m.symbol}
          onClick={() => onSelect(m.symbol)}
          className="flex w-full items-center gap-3 border-b border-border/40 px-4 py-2.5 text-sm hover:bg-panel-2/60"
        >
          <span className="num w-24 shrink-0 text-left font-semibold text-text">{fmtPair(m.symbol)}</span>
          <span className="flex-1 truncate text-left text-xs text-text-dim">{m.name}</span>
          <span className="num text-text-dim">{fmtPrice(m.price)}</span>
          <span className={`num w-16 text-right ${colorClass(m.changePct)}`}>{fmtPct(m.changePct)}</span>
        </button>
      ))}
    </div>
  );
}
