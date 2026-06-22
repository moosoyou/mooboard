"use client";

import { useQuotes } from "@/lib/hooks";
import { fmtPct, fmtPrice } from "@/lib/format";

// Indices are real Yahoo index symbols (the index level itself, not a tracking
// ETF), so "S&P 500" shows ~6800 rather than SPY's ~$600 share price.
const TAPE_SYMBOLS = ["^GSPC", "^IXIC", "^DJI", "^RUT", "^VIX", "AAPL", "MSFT", "NVDA", "TSLA", "AMZN", "META", "GOOGL", "JPM"];

const LABELS: Record<string, string> = {
  "^GSPC": "S&P 500",
  "^IXIC": "NASDAQ",
  "^DJI": "DOW",
  "^RUT": "RUSSELL",
  "^VIX": "VIX",
};

export function TickerTape() {
  const { data } = useQuotes(TAPE_SYMBOLS);
  const quotes = data ?? [];
  if (!quotes.length) {
    return <div className="h-9 border-b border-border bg-panel" />;
  }
  const row = [...quotes, ...quotes]; // duplicate for seamless loop

  return (
    <div className="relative h-9 overflow-hidden border-b border-border bg-panel">
      <div className="tape-scroll flex h-full w-max items-center whitespace-nowrap">
        {row.map((q, i) => {
          const up = q.changePct >= 0;
          return (
            <span
              key={`${q.symbol}-${i}`}
              className="flex items-center gap-2 px-4 text-xs border-r border-border/50"
            >
              <span className="font-semibold text-text">
                {LABELS[q.symbol] ?? q.symbol}
              </span>
              <span className="num text-text-dim">{fmtPrice(q.price)}</span>
              <span className={`num ${up ? "text-up" : "text-down"}`}>
                {up ? "▲" : "▼"} {fmtPct(q.changePct)}
              </span>
            </span>
          );
        })}
      </div>
    </div>
  );
}
