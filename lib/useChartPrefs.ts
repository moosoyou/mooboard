"use client";

import { useCallback, useEffect, useState } from "react";
import type { Resolution } from "./types";

export interface ChartPrefs {
  resolution: Resolution;
  /** Master EMA overlay visibility — collapses the whole EMA group (lines +
   * buttons + legend values) without losing per-period selections. */
  emaVisible: boolean;
  emaOn: Record<number, boolean>;
  showVolume: boolean;
  showBoll: boolean;
  showStoch: boolean;
  showRsi: boolean;
  showMacd: boolean;
}

const KEY = "mooboard.chartprefs.v2";

const DEFAULT: ChartPrefs = {
  resolution: "1day",
  emaVisible: true,
  emaOn: { 5: true, 10: true, 20: true, 50: true, 100: true, 150: true, 200: true },
  showVolume: true,
  showBoll: false,
  showStoch: true,
  showRsi: false,
  showMacd: false,
};

/** Persisted chart indicator + timeframe preferences (localStorage). */
export function useChartPrefs() {
  const [prefs, setPrefs] = useState<ChartPrefs>(DEFAULT);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const p = JSON.parse(raw);
        setPrefs({
          ...DEFAULT,
          ...p,
          emaOn: { ...DEFAULT.emaOn, ...(p.emaOn ?? {}) },
        });
      }
    } catch {
      /* ignore */
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) localStorage.setItem(KEY, JSON.stringify(prefs));
  }, [prefs, loaded]);

  const setResolution = useCallback(
    (resolution: Resolution) => setPrefs((p) => ({ ...p, resolution })),
    [],
  );
  const toggleEma = useCallback(
    (period: number) =>
      setPrefs((p) => ({
        ...p,
        emaOn: { ...p.emaOn, [period]: !p.emaOn[period] },
      })),
    [],
  );
  const toggleEmaVisible = useCallback(
    () => setPrefs((p) => ({ ...p, emaVisible: !p.emaVisible })),
    [],
  );
  const toggle = useCallback(
    (key: "showVolume" | "showBoll" | "showStoch" | "showRsi" | "showMacd") =>
      setPrefs((p) => ({ ...p, [key]: !p[key] })),
    [],
  );

  return { prefs, setResolution, toggleEma, toggleEmaVisible, toggle };
}
