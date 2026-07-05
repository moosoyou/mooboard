import type { MacroSnapshot, Regime, RateDirection, VixBand } from "./macroSnapshot";

/**
 * Pure macro diff — the calibration that separates a meaningful regime change
 * from price noise. It compares two ALREADY-BUCKETED daily snapshots and emits a
 * change ONLY when a discrete bucket flips (never on raw levels / intraday
 * flicker). v1 signals only: regime flip, vol-band cross, rate-direction flip.
 * Relationship-break and breadth-thrust are deliberately out of scope (v2).
 */

export type MacroChangeKind = "regime" | "vix-band" | "rate-direction";

export interface MacroChange {
  field: string; // display field ("Regime" | "Volatility" | "Rate direction")
  kind: MacroChangeKind;
  prev: string;
  next: string;
  severity: "high" | "medium";
  detectedAt: string; // = next.capturedAt
}

const REGIME_LABEL: Record<Regime, string> = { "risk-on": "Risk-on", "risk-off": "Risk-off", mixed: "Mixed" };
const RATE_LABEL: Record<RateDirection, string> = { rising: "Rising", falling: "Falling", flat: "Flat" };
const VIX_LABEL: Record<VixBand, string> = { calm: "Calm", elevated: "Elevated", stressed: "Stressed" };

/**
 * Diff two consecutive macro snapshots. `prev == null` (cold start) → [] — the
 * first capture is a baseline, not a change. Identical buckets → []. Otherwise a
 * factual bucket transition per flipped signal; `detectedAt` is next's capture.
 */
export function diffMacro(prev: MacroSnapshot | null, next: MacroSnapshot): MacroChange[] {
  if (!prev) return [];
  const out: MacroChange[] = [];
  const at = next.capturedAt;

  // Regime flip — the highest-signal macro event (risk-on ↔ risk-off ↔ mixed).
  if (prev.regime !== next.regime) {
    out.push({
      field: "Regime",
      kind: "regime",
      prev: REGIME_LABEL[prev.regime],
      next: REGIME_LABEL[next.regime],
      severity: "high",
      detectedAt: at,
    });
  }

  // Vol-band cross — HIGH when it enters "stressed", otherwise MEDIUM.
  if (prev.vixBand !== next.vixBand) {
    out.push({
      field: "Volatility",
      kind: "vix-band",
      prev: VIX_LABEL[prev.vixBand],
      next: VIX_LABEL[next.vixBand],
      severity: next.vixBand === "stressed" ? "high" : "medium",
      detectedAt: at,
    });
  }

  // Rate-direction flip — MEDIUM (already deadband + sticky at snapshot time).
  if (prev.rateDirection !== next.rateDirection) {
    out.push({
      field: "Rate direction",
      kind: "rate-direction",
      prev: RATE_LABEL[prev.rateDirection],
      next: RATE_LABEL[next.rateDirection],
      severity: "medium",
      detectedAt: at,
    });
  }

  return out;
}
