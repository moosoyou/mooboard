"use client";

import type { CSSProperties, ReactNode } from "react";
import { CornerBrackets, Sheen } from "./CockpitMotifs";

export type MonitorAccent = "accent" | "accent-2" | "accent-3" | "up" | "down";

/**
 * A single monitor in the PM Lens wall: a Rainmeter-inspired cockpit module that
 * previews one core area and clicks through to its tab. Keep content read-only
 * (no nested interactive elements) — the whole card is one button for keyboard
 * access. Cockpit chrome (corner brackets, scanlines, sheen) is decorative only.
 */
export function MonitorCard({
  title,
  accent = "accent",
  badge,
  freshness,
  cta,
  ctaVerb = "Open",
  onOpen,
  className,
  /** Optional decorative motif rendered faintly behind the content. */
  motif,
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
  /** Command verb for the footer, e.g. "Open" / "Enter". */
  ctaVerb?: string;
  onOpen: () => void;
  className?: string;
  motif?: ReactNode;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${ctaVerb} ${cta}`}
      style={{ "--card-accent": `var(--${accent})` } as CSSProperties}
      className={`cockpit-module group relative flex min-h-[168px] flex-col gap-3 overflow-hidden rounded-xl border border-border bg-panel/60 p-4 text-left backdrop-blur-md hover:border-[var(--card-accent)] focus:outline-none focus-visible:border-[var(--card-accent)] focus-visible:ring-1 focus-visible:ring-[var(--card-accent)] ${className ?? ""}`}
    >
      {/* ── Decorative cockpit chrome (all aria-hidden, behind content) ── */}
      <span aria-hidden className="scanline-overlay pointer-events-none absolute inset-0 z-0 opacity-40" />
      {motif && (
        <span aria-hidden className="pointer-events-none absolute -right-3 -top-2 z-0 h-24 w-24 opacity-[0.10] transition-opacity duration-200 group-hover:opacity-20">
          {motif}
        </span>
      )}
      <Sheen />
      <CornerBrackets />
      {/* Left identity rail — gives each module its own instrument colour. */}
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 z-0 w-[3px] bg-[var(--card-accent)] opacity-50 transition-opacity group-hover:opacity-90"
      />
      {/* Faint accent wash at the top edge. */}
      <span
        aria-hidden
        className="absolute inset-x-0 top-0 z-0 h-px opacity-40 transition-opacity group-hover:opacity-80"
        style={{ background: "linear-gradient(90deg, var(--card-accent), transparent 70%)" }}
      />

      {/* ── Content (above chrome) ── */}
      <header className="relative z-[1] flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span aria-hidden className="cockpit-dot size-1.5 shrink-0 rounded-full bg-[var(--card-accent)]" />
          <h3 className="whitespace-nowrap text-[11px] font-semibold uppercase tracking-wider text-text-dim">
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

      <div className="relative z-[1] min-h-0 flex-1">{children}</div>

      <footer className="relative z-[1] flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-text-faint transition-colors group-hover:text-[var(--card-accent)]">
        <span aria-hidden className="h-px w-3 bg-current opacity-60" />
        <span>{ctaVerb} {cta}</span>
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

/** Honest empty/loading line for a monitor with no data yet — styled as a small
 * console panel so it reads as intentional, not broken. */
export function MonitorEmpty({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full min-h-[64px] flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-border bg-bg/30 px-3 py-4 text-center">
      <span aria-hidden className="font-mono text-[10px] text-text-faint/70">[ — ]</span>
      <span className="text-[11px] leading-relaxed text-text-faint">{children}</span>
    </div>
  );
}
