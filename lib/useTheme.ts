"use client";

import { useCallback, useEffect, useState } from "react";

export type Theme = "dark" | "light";
const KEY = "mooboard.theme";

function current(): Theme {
  if (typeof document === "undefined") return "dark";
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* ignore */
  }
  // Let theme-dependent canvases (the chart) react.
  window.dispatchEvent(new CustomEvent("themechange", { detail: theme }));
}

/** Reads the theme set by the no-FOUC inline script (lib in layout) and lets
 * components toggle it. Persisted to localStorage; defaults to system. */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>("dark");
  useEffect(() => setTheme(current()), []);

  const toggle = useCallback(() => {
    const next: Theme = current() === "light" ? "dark" : "light";
    apply(next);
    setTheme(next);
  }, []);

  return { theme, toggle };
}
