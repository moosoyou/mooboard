"use client";

import { useEffect, useRef, useState } from "react";
import { useSearch } from "@/lib/hooks";
import { fmtPair } from "@/lib/format";
import type { SearchResult } from "@/lib/types";

export function SymbolSearch({
  onSelect,
  assetClass = "equity",
}: {
  onSelect: (symbol: string) => void;
  assetClass?: "equity" | "crypto" | "commodity";
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [debounced, setDebounced] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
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

  async function lookupNow(query: string): Promise<SearchResult[]> {
    const params = new URLSearchParams({ q: query });
    if (assetClass) params.set("class", assetClass);
    const res = await fetch(`/api/search?${params.toString()}`);
    if (!res.ok) throw new Error(`Search failed: ${res.status}`);
    const data = (await res.json()) as { results?: SearchResult[] };
    return data.results ?? [];
  }

  function bestMatch(rows: SearchResult[], rawUpper: string): SearchResult | undefined {
    return rows.find((r) => r.symbol.toUpperCase() === rawUpper) ?? rows[0];
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const rawInput = q.trim();
    const raw = rawInput.toUpperCase();
    if (!raw) return;

    // Submit must use the user's latest text, not the last debounced query.
    // Otherwise fast Enter after typing a company name can validate against a
    // stale/empty result set and incorrectly show "No symbol found".
    setSubmitting(true);
    setOpen(true);
    setError(null);
    setDebounced(rawInput);
    try {
      const fresh = await lookupNow(rawInput);
      const picked = bestMatch(fresh, raw);
      if (picked) {
        choose(picked.symbol);
        return;
      }
      setError(`No symbol found for “${rawInput}”`);
    } catch {
      const picked = bestMatch(results ?? [], raw);
      if (picked) {
        choose(picked.symbol);
        return;
      }
      setError(`Search unavailable for “${rawInput}”`);
    } finally {
      setSubmitting(false);
    }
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
                ? "Search crypto / TradFi perp"
                : assetClass === "commodity"
                  ? "Search commodity — Gold, Crude, Wheat…"
                  : "Search ticker or company name"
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
          {(isFetching || submitting) && (
            <div className="px-3 py-2 text-xs text-text-faint">Searching…</div>
          )}
          {!isFetching && !submitting && results?.length === 0 && (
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
  if (r.symbol.endsWith("=F")) return "Future";
  if (/-USD$/i.test(r.symbol)) return "Crypto";
  if (/-XYZ$/i.test(r.symbol)) return "Perp";
  const t = r.type || "";
  if (/stock/i.test(t)) return "Stock";
  if (/etf/i.test(t)) return "ETF";
  return t.slice(0, 6);
}
