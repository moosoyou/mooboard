"use client";

import { useTheme } from "@/lib/useTheme";

export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const isLight = theme === "light";
  return (
    <button
      onClick={toggle}
      title={isLight ? "Switch to dark" : "Switch to light"}
      aria-label="Toggle theme"
      className="flex h-7 w-7 items-center justify-center rounded border border-border text-sm text-text-dim transition-colors hover:border-border-strong hover:text-text"
    >
      {isLight ? "☾" : "☀"}
    </button>
  );
}
