"use client";

import { useEffect, useRef, useState } from "react";
import { useSearch } from "@/lib/hooks";
import { fmtPair } from "@/lib/format";

export function SymbolSearch({
  onSelect,
  assetClass = "equity",
}: {
  onSelect: (symbol: string) => void;
  assetClass?: "equity" | "crypto";
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [debounced, setDebounced] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);
  const { data: results, isFetching } = useSearch(debounced, assetClass);

  useEffect(() => {
    const id = setTimeout(() => setDebounced(q), 250);
    return () => clearTimeout(id);
  }, [q]);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  function choose(symbol: string) {
    onSelect(symbol.toUpperCase());
    setQ("");
    setOpen(false);
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const first = results?.[0]?.symbol;
    if (first) {
      choose(first);
      return;
    }
    // No match — only accept free text that looks like a ticker, never a
    // company name (which would resolve to nothing / break the chart).
    const raw = q.trim().toUpperCase();
    // Accept tickers, crypto (BTC-USD), and FX (EURUSD=X) free-text.
    if (/^[A-Z][A-Z0-9.\-:=]{0,11}$/.test(raw)) choose(raw);
  }

  return (
    <div ref={wrapRef} className="relative w-full max-w-xs">
      <form onSubmit={onSubmit}>
        <div className="flex items-center gap-2 rounded border border-border bg-panel-2 px-2.5 py-1.5 focus-within:border-border-strong">
          <span className="text-text-faint text-xs">⌕</span>
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            placeholder={
              assetClass === "crypto"
                ? "Search crypto — Hyperliquid"
                : "Search ticker — add to watchlist"
            }
            className="num w-full bg-transparent text-sm text-text placeholder:text-text-faint outline-none"
          />
        </div>
      </form>
      {open && debounced && (
        <div className="absolute z-50 mt-1 w-full overflow-hidden rounded border border-border-strong bg-panel shadow-2xl">
          {isFetching && (
            <div className="px-3 py-2 text-xs text-text-faint">Searching…</div>
          )}
          {!isFetching && results?.length === 0 && (
            <div className="px-3 py-2 text-xs text-text-faint">No matches</div>
          )}
          {results?.map((r) => (
            <button
              key={r.symbol}
              onClick={() => choose(r.symbol)}
              className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-panel-2"
            >
              <span className="num text-sm font-semibold text-text">
                {fmtPair(r.symbol)}
              </span>
              <span className="truncate text-xs text-text-dim">
                {r.description}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
