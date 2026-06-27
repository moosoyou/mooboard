"use client";

import type { CSSProperties, ReactNode } from "react";

export type MonitorAccent = "accent" | "accent-2" | "accent-3" | "up" | "down";

/**
 * A single monitor in the PM Lens wall: a glass panel that previews one core
 * area and clicks through to its tab. Keep content read-only (no nested
 * interactive elements) — the whole card is one button for keyboard access.
 */
export function MonitorCard({
  title,
  accent = "accent",
  badge,
  freshness,
  cta,
  onOpen,
  className,
  children,
}: {
  title: string;
  accent?: MonitorAccent;
  /** Small status pill, e.g. "Live" / "Demo" / "Watchlist-based". */
  badge?: ReactNode;
  /** Freshness / source label shown top-right, e.g. "Updated 3m ago · Yahoo". */
  freshness?: ReactNode;
  /** Destination label, e.g. "Biopharma". */
  cta: string;
  onOpen: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Open ${cta}`}
      style={{ "--card-accent": `var(--${accent})` } as CSSProperties}
      className={`group relative flex min-h-[168px] flex-col gap-3 overflow-hidden rounded-xl border border-border bg-panel/70 p-4 text-left shadow-sm backdrop-blur transition-colors duration-150 hover:border-[var(--card-accent)] focus:outline-none focus-visible:border-[var(--card-accent)] focus-visible:ring-1 focus-visible:ring-[var(--card-accent)] ${className ?? ""}`}
    >
      {/* Restrained accent rail */}
      <span
        aria-hidden
        className="absolute inset-x-0 top-0 h-px opacity-50 transition-opacity group-hover:opacity-100"
        style={{ background: "linear-gradient(90deg, var(--card-accent), transparent 70%)" }}
      />
      <header className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-[var(--card-accent)]" />
          <h3 className="truncate text-[11px] font-semibold uppercase tracking-wider text-text-dim">
            {title}
          </h3>
          {badge}
        </div>
        {freshness && (
          <span className="shrink-0 text-[10px] uppercase tracking-wider text-text-faint">
            {freshness}
          </span>
        )}
      </header>

      <div className="min-h-0 flex-1">{children}</div>

      <footer className="flex items-center gap-1 text-[11px] font-medium text-text-faint transition-colors group-hover:text-[var(--card-accent)]">
        <span>Open {cta}</span>
        <span aria-hidden className="transition-transform group-hover:translate-x-0.5">→</span>
      </footer>
    </button>
  );
}

/** Small status pill used in monitor headers. */
export function MonitorBadge({ tone, children }: { tone: "live" | "demo" | "muted"; children: ReactNode }) {
  const cls =
    tone === "live"
      ? "border-up/40 text-up"
      : tone === "demo"
        ? "border-accent-2/50 text-accent-2"
        : "border-border text-text-faint";
  return (
    <span className={`shrink-0 rounded-full border px-1.5 py-px text-[9px] font-semibold uppercase tracking-wider ${cls}`}>
      {children}
    </span>
  );
}

/** Honest empty/loading line for a monitor with no data yet. */
export function MonitorEmpty({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full min-h-[64px] items-center justify-center rounded-lg border border-dashed border-border px-3 py-4 text-center text-[11px] leading-relaxed text-text-faint">
      {children}
    </div>
  );
}
