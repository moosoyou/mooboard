"use client";

import { useMemo } from "react";
import type { CSSProperties } from "react";
import { useMacroChanges } from "./useMacroChanges";
import { SEVERITY_DOT, timeAgo, severityRank } from "@/components/biopharma/trialChange/changeFormat";
import type { MacroChange } from "@/lib/macro/macroDiff";

/**
 * Home-cockpit tile: banked macro-regime CHANGES — bucket flips (risk-on/off,
 * vol band, rate direction), never raw prices. Twin of the trial-changes tile;
 * states the delta factually (Risk-on → Risk-off · 2d ago), no interpretation.
 * Honest states: a failed load is said plainly (couldn't-load ≠ "no changes"),
 * and a genuine empty ("no flips yet") is distinct from both.
 */
export function RegimeChangeTile({ className }: { className?: string }) {
  const { changes, loading, error } = useMacroChanges();

  // High-severity first, then most recent (mirrors the trial tile ordering).
  const material = useMemo(
    () =>
      [...changes].sort(
        (a, b) => severityRank(b.severity) - severityRank(a.severity) || (a.detectedAt < b.detectedAt ? 1 : -1),
      ),
    [changes],
  );
  const highCount = material.filter((c) => c.severity === "high").length;
  const topRows = material.slice(0, 3);

  const state: "loading" | "error" | "empty" | "changes" =
    material.length > 0 ? "changes" : loading ? "loading" : error ? "error" : "empty";

  const accentVar =
    state === "changes" ? (highCount > 0 ? "--accent-3" : "--accent-2") : state === "error" ? "--accent-2" : "--text-faint";

  return (
    <section
      style={{ "--card-accent": `var(${accentVar})` } as CSSProperties}
      className={`relative flex min-h-[120px] flex-col gap-2 overflow-hidden rounded-xl border border-border bg-panel/60 p-4 backdrop-blur-md ${className ?? ""}`}
    >
      <span aria-hidden className="absolute inset-y-0 left-0 z-0 w-[3px] bg-[var(--card-accent)] opacity-50" />

      <header className="relative z-[1] flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-[var(--card-accent)]" />
          <h3 className="whitespace-nowrap text-[11px] font-semibold uppercase tracking-wider text-text-dim">Regime changes</h3>
          {material.length > 0 && (
            <span
              className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-px text-[9px] font-semibold ${
                highCount > 0 ? "border-accent-3/50 text-accent-3" : "border-accent-2/50 text-accent-2"
              }`}
            >
              ▲ {material.length}
            </span>
          )}
        </div>
        <span className="shrink-0 text-[10px] uppercase tracking-wider text-text-faint">Daily · post-close</span>
      </header>

      <div className="relative z-[1] min-h-0 flex-1">
        {state === "loading" && <Body line="Reading regime changes…" />}
        {state === "error" && (
          <Body
            tone="warn"
            line="Couldn’t check — regime history unavailable."
            sub="This isn’t “no changes” — the banked macro store didn’t load."
          />
        )}
        {state === "empty" && (
          <Body
            line="No regime changes banked yet."
            sub="Daily snapshots bank flips — risk-on/off, vol band, rate direction — as they happen."
          />
        )}
        {state === "changes" && (
          <div className="flex h-full flex-col gap-1.5">
            <p className="text-[12px] leading-snug text-text">
              <b className="num font-semibold">{material.length}</b> regime change{material.length === 1 ? "" : "s"}
              {highCount > 0 ? <> · <span className="font-semibold text-accent-3">{highCount} high</span></> : null}.
            </p>
            <ul className="space-y-1">
              {topRows.map((c, i) => (
                <ChangeRow key={`${c.kind}-${c.detectedAt}-${i}`} c={c} />
              ))}
            </ul>
            {material.length > topRows.length && (
              <p className="text-[10px] text-text-faint">+{material.length - topRows.length} more</p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function Body({ line, sub, tone = "muted" }: { line: string; sub?: string; tone?: "muted" | "warn" }) {
  return (
    <div className="flex h-full flex-col justify-center">
      <p className={`text-[12px] leading-snug ${tone === "warn" ? "text-text" : "text-text-dim"}`}>{line}</p>
      {sub && <p className="mt-0.5 text-[11px] leading-snug text-text-faint">{sub}</p>}
    </div>
  );
}

/** Factual bucket transition: field · prev → next · age. No interpretation. */
function ChangeRow({ c }: { c: MacroChange }) {
  return (
    <li className="flex items-baseline gap-1.5 text-[11px]">
      <span aria-hidden className={`mt-1 size-1.5 shrink-0 rounded-full ${SEVERITY_DOT[c.severity]}`} />
      <span className="shrink-0 font-semibold text-text">{c.field}</span>
      <span className="min-w-0 flex-1 truncate text-text-dim">
        {c.prev} → {c.next}
      </span>
      <span className="shrink-0 font-mono text-[10px] text-text-faint">{timeAgo(c.detectedAt)}</span>
    </li>
  );
}
