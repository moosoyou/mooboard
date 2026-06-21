"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

export interface Watchlist {
  id: string;
  name: string;
  symbols: string[];
}

interface State {
  lists: Watchlist[];
  activeId: string;
}

import { PRESETS } from "./presets";

/** Per-asset-class seeds for a fresh install. Equity starts blank; Crypto opens
 * on the TradFi-perps group (high market attention). */
const TRADFI_SEED = PRESETS.find((p) => p.id === "tradfi")?.symbols ?? [];
const SEEDS: Record<string, string[]> = {
  equity: [],
  crypto: TRADFI_SEED,
};
const SEED_NAME: Record<string, string> = { crypto: "TradFi perps" };

function newId() {
  return Math.random().toString(36).slice(2, 9);
}

function initial(ns: string): State {
  const id = newId();
  const symbols = SEEDS[ns] ?? [];
  const name = (symbols.length && SEED_NAME[ns]) || "Watchlist 1";
  return { lists: [{ id, name, symbols }], activeId: id };
}

/**
 * Named watchlists, namespaced per asset class (e.g. "equity", "crypto") so the
 * Equity and Crypto tabs keep independent lists. Defaults to "equity", which
 * also migrates the pre-namespace storage keys.
 */
export function useWatchlists(ns: string = "equity") {
  const KEY = `mooboard.watchlists.${ns}.v1`;
  const [state, setState] = useState<State>(() => initial(ns));
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.lists?.length) {
          setState(parsed);
          setLoaded(true);
          return;
        }
      }
      // Equity inherits the pre-namespace storage (single combined watchlist).
      if (ns === "equity") {
        const prior = localStorage.getItem("mooboard.watchlists.v1");
        if (prior) {
          const parsed = JSON.parse(prior);
          if (parsed?.lists?.length) {
            setState(parsed);
            setLoaded(true);
            return;
          }
        }
        const legacy = localStorage.getItem("mooboard.watchlist.v1");
        if (legacy) {
          const syms = JSON.parse(legacy);
          if (Array.isArray(syms) && syms.length) {
            const id = newId();
            setState({ lists: [{ id, name: "Watchlist 1", symbols: syms }], activeId: id });
          }
        }
      }
    } catch {
      /* ignore */
    }
    setLoaded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [KEY]);

  useEffect(() => {
    if (loaded) localStorage.setItem(KEY, JSON.stringify(state));
  }, [state, loaded, KEY]);

  const active = useMemo(
    () => state.lists.find((l) => l.id === state.activeId) ?? state.lists[0],
    [state],
  );

  const mutate = useCallback(
    (fn: (symbols: string[]) => string[]) =>
      setState((s) => ({
        ...s,
        lists: s.lists.map((l) =>
          l.id === s.activeId ? { ...l, symbols: fn(l.symbols) } : l,
        ),
      })),
    [],
  );

  const add = useCallback(
    (s: string) => {
      const sym = s.trim().toUpperCase();
      if (sym) mutate((prev) => (prev.includes(sym) ? prev : [...prev, sym]));
    },
    [mutate],
  );
  const addMany = useCallback(
    (syms: string[]) => {
      const clean = syms.map((s) => s.trim().toUpperCase()).filter(Boolean);
      mutate((prev) => {
        const set = new Set(prev);
        return [...prev, ...clean.filter((s) => !set.has(s))];
      });
    },
    [mutate],
  );
  const remove = useCallback((s: string) => mutate((prev) => prev.filter((x) => x !== s)), [mutate]);
  const clear = useCallback(() => mutate(() => []), [mutate]);
  const reorder = useCallback(
    (from: number, to: number) =>
      mutate((prev) => {
        if (from === to || from < 0 || to < 0 || from >= prev.length || to >= prev.length)
          return prev;
        const next = [...prev];
        const [m] = next.splice(from, 1);
        next.splice(to, 0, m);
        return next;
      }),
    [mutate],
  );

  /** Load a preset group as a named list: switch to it if it already exists,
   * reuse the current list if it's empty, otherwise create a new one. Never
   * appends to (or overwrites) an existing populated list. */
  const loadPreset = useCallback((name: string, symbols: string[]) => {
    const clean = [
      ...new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean)),
    ];
    setState((s) => {
      const existing = s.lists.find((l) => l.name === name);
      if (existing) return { ...s, activeId: existing.id };
      const active = s.lists.find((l) => l.id === s.activeId);
      if (active && active.symbols.length === 0) {
        return {
          ...s,
          lists: s.lists.map((l) =>
            l.id === active.id ? { ...l, name, symbols: clean } : l,
          ),
        };
      }
      const id = newId();
      return { lists: [...s.lists, { id, name, symbols: clean }], activeId: id };
    });
  }, []);

  /** Fork a list into a new editable "(copy)" list and switch to it — so a
   * loaded preset can become the user's own customizable watchlist. */
  const duplicateList = useCallback((id?: string) => {
    setState((s) => {
      const src = s.lists.find((l) => l.id === (id ?? s.activeId));
      if (!src) return s;
      const base = src.name.replace(/ \(copy(?: \d+)?\)$/, "");
      let name = `${base} (copy)`;
      let n = 2;
      while (s.lists.some((l) => l.name === name)) name = `${base} (copy ${n++})`;
      const nid = newId();
      return {
        lists: [...s.lists, { id: nid, name, symbols: [...src.symbols] }],
        activeId: nid,
      };
    });
  }, []);

  const switchList = useCallback((id: string) => setState((s) => ({ ...s, activeId: id })), []);
  const createList = useCallback((name?: string) => {
    const id = newId();
    setState((s) => ({
      lists: [...s.lists, { id, name: name?.trim() || `Watchlist ${s.lists.length + 1}`, symbols: [] }],
      activeId: id,
    }));
  }, []);
  const renameList = useCallback(
    (id: string, name: string) =>
      setState((s) => ({
        ...s,
        lists: s.lists.map((l) => (l.id === id ? { ...l, name: name.trim() || l.name } : l)),
      })),
    [],
  );
  const deleteList = useCallback(
    (id: string) =>
      setState((s) => {
        if (s.lists.length <= 1) return { ...s, lists: [{ ...s.lists[0], symbols: [] }] };
        const lists = s.lists.filter((l) => l.id !== id);
        const activeId = s.activeId === id ? lists[0].id : s.activeId;
        return { lists, activeId };
      }),
    [],
  );

  return {
    lists: state.lists,
    activeId: state.activeId,
    active,
    symbols: active?.symbols ?? [],
    loaded,
    add,
    addMany,
    remove,
    reorder,
    clear,
    loadPreset,
    duplicateList,
    switchList,
    createList,
    renameList,
    deleteList,
  };
}
