"use client";

import { useEffect, useState } from "react";

// READ-ONLY view of the existing pinned-trials key. We never write it here — the
// pin toggle in TrialDrawer remains the sole writer (config storage untouched).
const PINS_KEY = "mooboard.biopharma.pinnedTrials.v1";

function readPins(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const v = JSON.parse(localStorage.getItem(PINS_KEY) || "[]");
    return Array.isArray(v) ? (v as string[]) : [];
  } catch {
    return [];
  }
}

export function usePinnedTrials(): string[] {
  const [pins, setPins] = useState<string[]>([]);
  useEffect(() => {
    setPins(readPins());
    const refresh = () => setPins(readPins());
    const onStorage = (e: StorageEvent) => {
      if (e.key === PINS_KEY) refresh();
    };
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return pins;
}
