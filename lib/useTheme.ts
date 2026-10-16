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

/** The stored choice, else the system preference: what the no-FOUC inline script in layout sets. */
function preferred(): Theme {
  try {
    const t = localStorage.getItem(KEY);
    if (t === "light" || t === "dark") return t;
  } catch {
    /* ignore */
  }
  return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

/** Reads the theme set by the no-FOUC inline script (lib in layout) and lets
 * components toggle it. Persisted to localStorage; defaults to system. */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>("dark");
  useEffect(() => {
    // The inline script sets <html data-theme> before hydration, outside
    // React. If hydration fails anywhere (React #418), React renders the page
    // again in the browser and resets <html> to its JSX, dropping the
    // attribute: set it again, without storing a choice the person never made.
    const root = document.documentElement;
    if (root.dataset.theme !== "light" && root.dataset.theme !== "dark") {
      const t = preferred();
      root.dataset.theme = t;
      window.dispatchEvent(new CustomEvent("themechange", { detail: t }));
    }
    setTheme(current());
  }, []);

  const toggle = useCallback(() => {
    const next: Theme = current() === "light" ? "dark" : "light";
    apply(next);
    setTheme(next);
  }, []);

  return { theme, toggle };
}
