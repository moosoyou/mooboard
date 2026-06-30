"use client";

import { useEffect, useRef, useState } from "react";
import { useQuotes } from "@/lib/hooks";
import { fmtPct, fmtPrice } from "@/lib/format";

// Each tape item: the Yahoo symbol, a short display label, and an optional
// `kind`. Indices use the real index level (^GSPC ≈ 6800, not SPY's share
// price). Yields ("^TNX" etc.) come back as the yield itself (4.38 = 4.38%), so
// they render as a percent with a basis-point change rather than a $ price.
type Kind = "index" | "yield" | "fx" | "stock";
type TapeItem = { symbol: string; label: string; kind: Kind };

const TAPE: TapeItem[] = [
  { symbol: "^GSPC", label: "S&P 500", kind: "index" },
  { symbol: "^IXIC", label: "NASDAQ", kind: "index" },
  { symbol: "^DJI", label: "DOW", kind: "index" },
  { symbol: "^RUT", label: "RUSSELL", kind: "index" },
  { symbol: "^VIX", label: "VIX", kind: "index" },
  // US Treasury yield curve (Yahoo's live CBOE rate indices: 3M/5Y/10Y/30Y are
  // the tenors Yahoo quotes intraday) plus the dollar index.
  { symbol: "^IRX", label: "US 3M", kind: "yield" },
  { symbol: "^FVX", label: "US 5Y", kind: "yield" },
  { symbol: "^TNX", label: "US 10Y", kind: "yield" },
  { symbol: "^TYX", label: "US 30Y", kind: "yield" },
  { symbol: "DX-Y.NYB", label: "DXY", kind: "fx" },
  // Megacaps.
  { symbol: "AAPL", label: "AAPL", kind: "stock" },
  { symbol: "MSFT", label: "MSFT", kind: "stock" },
  { symbol: "NVDA", label: "NVDA", kind: "stock" },
  { symbol: "TSLA", label: "TSLA", kind: "stock" },
  { symbol: "AMZN", label: "AMZN", kind: "stock" },
  { symbol: "META", label: "META", kind: "stock" },
  { symbol: "GOOGL", label: "GOOGL", kind: "stock" },
  { symbol: "JPM", label: "JPM", kind: "stock" },
];

// Mobile only shows a narrow slice of the marquee at any moment. Keep the
// macro additions near the front there so yields/DXY are visible immediately
// instead of waiting ~15–20s for the desktop ordering to scroll into view.
const MOBILE_TAPE: TapeItem[] = [
  { symbol: "^GSPC", label: "S&P 500", kind: "index" },
  { symbol: "^TNX", label: "US 10Y", kind: "yield" },
  { symbol: "DX-Y.NYB", label: "DXY", kind: "fx" },
  { symbol: "^IXIC", label: "NASDAQ", kind: "index" },
  { symbol: "^IRX", label: "US 3M", kind: "yield" },
  { symbol: "^FVX", label: "US 5Y", kind: "yield" },
  { symbol: "^TYX", label: "US 30Y", kind: "yield" },
  ...TAPE.filter((t) => !new Set(["^GSPC", "^TNX", "DX-Y.NYB", "^IXIC", "^IRX", "^FVX", "^TYX"]).has(t.symbol)),
];

// Symbols fetched by the tape. `^NBI` (Nasdaq Biotech) is appended so it stays
// globally warm for the RegimeStrip, but is intentionally NOT in TAPE/MOBILE_TAPE
// — the marquee renders from those display lists, so NBI is fetched, never shown.
// Exported so RegimeStrip subscribes to this EXACT array → identical useQuotes
// key → it shares this cache entry and adds zero incremental fetches.
export const TAPE_SYMBOLS = [...TAPE.map((t) => t.symbol), "^NBI"];
const KIND = new Map(TAPE.map((t) => [t.symbol, t.kind]));
const LABEL = new Map(TAPE.map((t) => [t.symbol, t.label]));

/** Yields show the level as a percent ("4.38%"); everything else as a price. */
function fmtValue(symbol: string, price: number): string {
  if (KIND.get(symbol) === "yield") return `${price.toFixed(2)}%`;
  return fmtPrice(price);
}

/** Yield moves read most naturally in basis points (4.392→4.378 = "1.4bp"). */
function fmtMove(symbol: string, change: number, changePct: number): string {
  if (KIND.get(symbol) === "yield") return `${Math.abs(change * 100).toFixed(1)}bp`;
  return fmtPct(changePct).replace(/^[+-]/, ""); // arrow carries the sign
}

function orderedQuotes(items: TapeItem[], quotes: ReturnType<typeof useQuotes>["data"]) {
  const quoteMap = new Map((quotes ?? []).map((q) => [q.symbol, q]));
  return items.map((item) => quoteMap.get(item.symbol)).filter((q): q is NonNullable<typeof q> => Boolean(q));
}

function TapeRow({
  items,
  quotes,
  flash,
  className = "",
}: {
  items: TapeItem[];
  quotes: ReturnType<typeof useQuotes>["data"];
  flash: Record<string, "up" | "down">;
  className?: string;
}) {
  const row = [...orderedQuotes(items, quotes), ...orderedQuotes(items, quotes)];
  return (
    <div className={`tape-scroll h-full w-max items-center whitespace-nowrap ${className}`}>
      {row.map((q, i) => {
        const up = q.changePct >= 0;
        const fl = flash[q.symbol];
        return (
          <span
            key={`${q.symbol}-${i}`}
            className={`flex items-center gap-2 rounded px-4 text-xs border-r border-border/50 ${
              fl === "up" ? "flash-up" : fl === "down" ? "flash-down" : ""
            }`}
          >
            <span className="font-semibold text-text">
              {LABEL.get(q.symbol) ?? q.symbol}
            </span>
            <span className="num text-text-dim">{fmtValue(q.symbol, q.price)}</span>
            <span className={`num ${up ? "text-up" : "text-down"}`}>
              {up ? "▲" : "▼"} {fmtMove(q.symbol, q.change, q.changePct)}
            </span>
          </span>
        );
      })}
    </div>
  );
}

export function TickerTape() {
  const { data } = useQuotes(TAPE_SYMBOLS);
  const quotes = data ?? [];

  // Tick flash: highlight a pill briefly when its price changes (terminal feel).
  const prevPrices = useRef<Record<string, number>>({});
  const [flash, setFlash] = useState<Record<string, "up" | "down">>({});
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

  if (!quotes.length) {
    return <div className="h-8 border-b border-border bg-panel lg:h-9" />;
  }

  return (
    <div className="relative h-8 overflow-hidden border-b border-border bg-panel lg:h-9">
      <TapeRow items={MOBILE_TAPE} quotes={quotes} flash={flash} className="flex lg:hidden" />
      <TapeRow items={TAPE} quotes={quotes} flash={flash} className="hidden lg:flex" />
    </div>
  );
}
