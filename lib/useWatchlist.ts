"use client";

import { useCallback, useEffect, useState } from "react";
import { PRESETS } from "./presets";

const KEY = "mooboard.watchlist.v1";
// Default coverage: China biopharma, market-cap ordered (first preset).
const DEFAULT = PRESETS[0].symbols;

export function useWatchlist() {
  const [symbols, setSymbols] = useState<string[]>(DEFAULT);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) setSymbols(parsed);
      }
    } catch {
      /* ignore */
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) localStorage.setItem(KEY, JSON.stringify(symbols));
  }, [symbols, loaded]);

  const add = useCallback((s: string) => {
    const sym = s.trim().toUpperCase();
    if (!sym) return;
    setSymbols((prev) => (prev.includes(sym) ? prev : [...prev, sym]));
  }, []);

  const addMany = useCallback((syms: string[]) => {
    const clean = syms.map((s) => s.trim().toUpperCase()).filter(Boolean);
    setSymbols((prev) => {
      const set = new Set(prev);
      return [...prev, ...clean.filter((s) => !set.has(s))];
    });
  }, []);

  const remove = useCallback((s: string) => {
    setSymbols((prev) => prev.filter((x) => x !== s));
  }, []);

  const clear = useCallback(() => setSymbols([]), []);

  const reorder = useCallback((from: number, to: number) => {
    setSymbols((prev) => {
      if (from === to || from < 0 || to < 0 || from >= prev.length || to >= prev.length)
        return prev;
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  }, []);

  return { symbols, add, addMany, remove, reorder, clear, loaded };
}
