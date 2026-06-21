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

const KEY = "mooboard.watchlists.v1";
const LEGACY_KEY = "mooboard.watchlist.v1";

function newId() {
  return Math.random().toString(36).slice(2, 9);
}

function initial(): State {
  const id = newId();
  return { lists: [{ id, name: "Watchlist 1", symbols: [] }], activeId: id };
}

export function useWatchlists() {
  const [state, setState] = useState<State>(initial);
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
      // Migrate a single legacy watchlist into a named list.
      const legacy = localStorage.getItem(LEGACY_KEY);
      if (legacy) {
        const syms = JSON.parse(legacy);
        if (Array.isArray(syms) && syms.length) {
          const id = newId();
          setState({ lists: [{ id, name: "Watchlist 1", symbols: syms }], activeId: id });
        }
      }
    } catch {
      /* ignore */
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) localStorage.setItem(KEY, JSON.stringify(state));
  }, [state, loaded]);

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
    switchList,
    createList,
    renameList,
    deleteList,
  };
}
