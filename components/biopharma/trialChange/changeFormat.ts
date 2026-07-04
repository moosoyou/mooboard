import type { MaterialChange } from "@/lib/biopharma/trialDiff";

/**
 * Shared presentation helpers for a MaterialChange — used by the in-board feed
 * and the home-cockpit tile so both label/format a change identically. Pure (no
 * React, no I/O): just maps the factual delta to display strings. No
 * interpretation, no buy/sell framing.
 */

export const FIELD_LABEL: Record<string, string> = {
  overallStatus: "Status",
  primaryCompletion: "Primary completion",
  enrollment: "Enrollment",
  phases: "Phase",
  arms: "Arm",
  results: "Results",
};

/** Severity → dot/background utility class (shared across feed + tile). */
export const SEVERITY_DOT: Record<MaterialChange["severity"], string> = {
  high: "bg-accent-3",
  medium: "bg-accent-2",
  low: "bg-text-faint",
};

export function fieldLabel(c: MaterialChange): string {
  return FIELD_LABEL[c.field] ?? c.field;
}

/** Relative "time since" for an ISO timestamp; guards non-finite/negative. */
export function timeAgo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "just now";
  const m = Math.floor(ms / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

/** Factual delta string — state what moved, nothing interpretive. */
export function deltaText(c: MaterialChange): string {
  if (c.kind === "arm") {
    return c.next != null ? `added · ${c.next}` : `removed · ${c.prev}`;
  }
  if (c.kind === "results_posted") {
    return `first posted${c.next && c.next !== "posted" ? ` · ${c.next}` : ""}`;
  }
  const arrow = `${c.prev ?? "—"} → ${c.next ?? "—"}`;
  if (c.kind === "date_shift") {
    return `${arrow}${c.magnitudeDays != null ? ` · ${c.magnitudeDays}d ${c.direction}` : ""}`;
  }
  if (c.kind === "enrollment") {
    return `${arrow}${c.direction ? ` · ${c.direction}` : ""}`;
  }
  return arrow; // status, date_type_flip, phase
}

/** Severity rank for sorting (high first). */
export function severityRank(s: MaterialChange["severity"]): number {
  return s === "high" ? 2 : s === "medium" ? 1 : 0;
}

/**
 * A material change enriched with the covered ticker(s) it's surfaced under
 * (from the nct_ticker map), for the universe feed. `symbols` is empty for an
 * NCT the cron hasn't yet mapped to a covered ticker — the UI renders "—" for
 * that, never a fabricated symbol.
 */
export type UniverseChange = MaterialChange & {
  symbols: string[];
  /** Fallback label when no covered ticker: the trial's lead-sponsor name (from
   * nct_sponsor), or null when neither a ticker nor a sponsor is known. */
  sponsor?: string | null;
};
