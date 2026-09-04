"use client";

import { useCallback, useEffect, useState } from "react";

export type BiopharmaScope = "global" | "mine";

const KEY = "mooboard.biopharma.scope.v1";

/**
 * Whether the Biopharma board follows the user's universe or the whole covered
 * set. One choice for the whole board — the event feed, Capital Flow, Regulatory
 * and the Universe change feed all read it — persisted in the browser like every
 * other preference, so "my universe" survives a reload instead of being a filter
 * that resets on every tab.
 *
 * Starts as "global" until hydrated so the server and client agree on the first
 * render; the stored value applies after mount.
 */
export function useBiopharmaScope(): [BiopharmaScope, (s: BiopharmaScope) => void] {
  const [scope, setScopeState] = useState<BiopharmaScope>("global");

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw === "mine" || raw === "global") setScopeState(raw);
    } catch {
      /* storage unavailable — stay global */
    }
  }, []);

  const setScope = useCallback((s: BiopharmaScope) => {
    setScopeState(s);
    try {
      localStorage.setItem(KEY, s);
    } catch {
      /* ignore */
    }
  }, []);

  return [scope, setScope];
}
