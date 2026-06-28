"use client";

import { useCallback, useEffect, useState } from "react";

export interface Holding {
  id: string;
  symbol: string;
  shares: number;
  costBasis: number; // per-share average cost
}

const KEY = "mooboard.portfolio.v1";

export function usePortfolio() {
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setHoldings(parsed);
      }
    } catch {
      /* ignore */
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) localStorage.setItem(KEY, JSON.stringify(holdings));
  }, [holdings, loaded]);

  const add = useCallback(
    (symbol: string, shares: number, costBasis: number) => {
      const sym = symbol.trim().toUpperCase();
      if (!sym || shares <= 0) return;
      setHoldings((prev) => {
        const existing = prev.find((h) => h.symbol === sym);
        if (existing) {
          // Weighted-average into the existing lot.
          const totalShares = existing.shares + shares;
          const totalCost =
            existing.shares * existing.costBasis + shares * costBasis;
          return prev.map((h) =>
            h.symbol === sym
              ? { ...h, shares: totalShares, costBasis: totalCost / totalShares }
              : h,
          );
        }
        return [
          ...prev,
          {
            id: `${sym}-${Date.now()}`,
            symbol: sym,
            shares,
            costBasis,
          },
        ];
      });
    },
    [],
  );

  const update = useCallback((id: string, symbol: string, shares: number, costBasis: number) => {
    const sym = symbol.trim().toUpperCase();
    if (!id || !sym || shares <= 0 || costBasis < 0) return;
    setHoldings((prev) =>
      prev.map((h) =>
        h.id === id
          ? { ...h, symbol: sym, shares, costBasis }
          : h,
      ),
    );
  }, []);

  const remove = useCallback((id: string) => {
    setHoldings((prev) => prev.filter((h) => h.id !== id));
  }, []);

  return { holdings, add, update, remove, loaded };
}
