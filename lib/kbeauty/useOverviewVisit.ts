"use client";

import { useCallback, useEffect, useState } from "react";
import { VISIT_KEY, noStorageWindow, openVisit, parseVisit, withSnapshot, type OverviewSnapshot, type VisitRecord, type VisitWindow } from "./overview";

/**
 * "Since you last looked" — the window the Overview's change list covers,
 * remembered PER BROWSER in localStorage and never sent anywhere. What a
 * stored record means (same visit, new visit, first visit) is decided by the
 * pure `openVisit` in overview.ts; this hook only reads and writes.
 *
 * ONE VISIT PER PAGE LOAD. The window is opened once, the first time the
 * Overview mounts after the page loads, and kept in module state: the panel
 * unmounts whenever the reader switches tab, and re-opening the visit on
 * every return would move "since you last looked" to a minute ago and empty
 * the list the reader came back to. (A reload inside SESSION_GAP_MS is the
 * same visit too — `openVisit` keeps its window.)
 *
 * STORAGE CAN FAIL — a private window, blocked site data, a quota error — and
 * every access is wrapped. When the read itself throws, the window is the
 * default seven days and the panel says the browser keeps no date, rather
 * than calling it a first visit.
 */

let opened: { window: VisitWindow; record: VisitRecord | null } | null = null;

function open(nowMs: number): { window: VisitWindow; record: VisitRecord | null } {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(VISIT_KEY);
  } catch {
    return { window: noStorageWindow(nowMs), record: null };
  }
  const { window: w, record } = openVisit(parseVisit(raw), nowMs);
  write(record);
  return { window: w, record };
}

function write(record: VisitRecord) {
  try {
    window.localStorage.setItem(VISIT_KEY, JSON.stringify(record));
  } catch {
    // Quota or blocked storage: the change list still renders for this visit.
  }
}

export function useOverviewVisit(): { window: VisitWindow | null; saveSnapshot: (snap: OverviewSnapshot) => void } {
  // Null on the server and on the first client render, so the HTML the
  // server sends never depends on a browser's storage.
  const [w, setW] = useState<VisitWindow | null>(null);
  useEffect(() => {
    if (!opened) opened = open(Date.now());
    setW(opened.window);
  }, []);
  const saveSnapshot = useCallback((snap: OverviewSnapshot) => {
    if (!opened?.record) return;
    opened.record = withSnapshot(opened.record, snap);
    write(opened.record);
  }, []);
  return { window: w, saveSnapshot };
}
