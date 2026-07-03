"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * Single read+write path for the biopharma pinned-trial list (localStorage
 * `mooboard.biopharma.pinnedTrials.v1`). Returns the current pins plus
 * `isPinned` / `toggle`. Every mounted instance re-reads on a same-tab pin write
 * (the `mooboard:pins` event), on window focus, and on a cross-tab `storage`
 * event — so the drawer, catalyst-row button, panel, and home tile all reflect a
 * pin instantly, in the same tab and across tabs.
 */
const PINS_KEY = "mooboard.biopharma.pinnedTrials.v1";
/** Same-tab broadcast: `storage` events don't fire in the writing tab, so a
 * local write notifies in-tab listeners directly. */
const PINS_EVENT = "mooboard:pins";

function readPins(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const v = JSON.parse(localStorage.getItem(PINS_KEY) || "[]");
    return Array.isArray(v) ? (v as string[]) : [];
  } catch {
    return [];
  }
}

function writePins(next: string[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(PINS_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable — best-effort */
  }
  window.dispatchEvent(new Event(PINS_EVENT));
}

export function usePinnedTrials(): {
  pins: string[];
  isPinned: (nct: string) => boolean;
  toggle: (nct: string) => void;
} {
  const [pins, setPins] = useState<string[]>([]);

  useEffect(() => {
    const refresh = () => setPins(readPins());
    refresh();
    const onStorage = (e: StorageEvent) => {
      if (e.key === PINS_KEY) refresh();
    };
    window.addEventListener(PINS_EVENT, refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(PINS_EVENT, refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const isPinned = useCallback((nct: string) => pins.includes(nct), [pins]);

  const toggle = useCallback((nct: string) => {
    if (!nct) return;
    // Read fresh (not the closed-over state) so concurrent toggles from other
    // instances can't clobber each other. The broadcast refreshes every instance.
    const current = readPins();
    const next = current.includes(nct) ? current.filter((p) => p !== nct) : [...current, nct];
    writePins(next);
    setPins(next);
  }, []);

  return { pins, isPinned, toggle };
}
