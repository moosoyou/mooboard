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
  const [error, setError] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const { data: results, isFetching } = useSearch(debounced, assetClass);

  useEffect(() => {
    const id = setTimeout(() => setDebounced(q), 250);
    return () => clearTimeout(id);
  }, [q]);

  // Clear any "not found" error as soon as the user edits the query.
  useEffect(() => {
    if (error) setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    setError(null);
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const raw = q.trim().toUpperCase();
    if (!raw) return;
    // Only add symbols that resolve to a real listing. Prefer an exact
    // ticker match; otherwise take the top autocomplete result. A typed
    // string with no matches is rejected — we never add an unvalidated
    // ticker (which would resolve to no quote and a blank/fabricated chart).
    if (results && results.length > 0) {
      const exact = results.find((r) => r.symbol.toUpperCase() === raw);
      choose((exact ?? results[0]).symbol);
      return;
    }
    if (isFetching) return; // results still loading — wait for them
    setError(`No symbol found for “${raw}”`);
    setOpen(true);
  }

  return (
    <div ref={wrapRef} className="relative w-full lg:max-w-xs">
      <form onSubmit={onSubmit}>
        <div className="flex items-center gap-2 rounded border border-border bg-input-bg px-2.5 py-1.5 focus-within:border-accent">
          <span className="text-accent text-sm">⌕</span>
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
            aria-label="Search symbols"
            aria-invalid={!!error}
            className="num w-full bg-transparent text-sm text-text placeholder:text-text-faint outline-none"
          />
        </div>
      </form>
      {/* Inline "not found" error — keeps the current tab context (nothing added). */}
      {error && (
        <div
          role="alert"
          className="absolute z-50 mt-1 w-full rounded border border-down/50 bg-down/10 px-3 py-2 text-xs text-down"
        >
          {error}
        </div>
      )}
      {open && !error && debounced && (
        <div className="absolute z-50 mt-1 w-full overflow-hidden rounded border border-border-strong bg-panel shadow-2xl">
          {isFetching && (
            <div className="px-3 py-2 text-xs text-text-faint">Searching…</div>
          )}
          {!isFetching && results?.length === 0 && (
            <div className="px-3 py-2 text-xs text-text-faint">
              No symbol found — try a different ticker or name.
            </div>
          )}
          {results?.map((r) => (
            <button
              key={r.symbol}
              onClick={() => choose(r.symbol)}
              className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-panel-2"
            >
              <span className="num shrink-0 text-sm font-semibold text-text">
                {fmtPair(r.symbol)}
              </span>
              <span className="flex-1 truncate text-xs text-text-dim">
                {r.description}
              </span>
              {assetType(r) && (
                <span className="shrink-0 rounded bg-panel-2 px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-text-faint">
                  {assetType(r)}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Compact asset-type / exchange tag for a search row. */
function assetType(r: { symbol: string; type: string }): string {
  const dot = r.symbol.lastIndexOf(".");
  if (dot !== -1) return r.symbol.slice(dot + 1).toUpperCase(); // exchange, e.g. HK
  if (r.symbol.endsWith("=X")) return "FX";
  if (/-USD$/i.test(r.symbol)) return "Crypto";
  if (/-XYZ$/i.test(r.symbol)) return "Perp";
  const t = r.type || "";
  if (/stock/i.test(t)) return "Stock";
  if (/etf/i.test(t)) return "ETF";
  return t.slice(0, 6);
}
