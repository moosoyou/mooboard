import type { Quote } from "../types";
import { buildMarketVitalsSummary } from "../home/marketVitals";

/**
 * Macro/regime snapshot — the discrete, bucketed market state captured once per
 * day (post-close), the macro analog of a TrialSnapshot. It deliberately banks
 * STATE, not raw prices: the regime label, breadth counts, and two bucketed
 * signals (rate direction, vol band) that the diff compares. Closing levels are
 * kept only so the next day's rate-direction band can be computed — never diffed
 * tick-by-tick. Pure: no I/O.
 */

export type Regime = "risk-on" | "risk-off" | "mixed";
export type RateDirection = "rising" | "falling" | "flat";
export type VixBand = "calm" | "elevated" | "stressed";

export interface MacroSnapshot {
  capturedAt: string; // ISO, post-close
  regime: Regime;
  riskOn: number;
  riskOff: number;
  defensivePressure: number;
  rateDirection: RateDirection;
  vixBand: VixBand;
  /** Closing levels for the diffed series (rate band needs the prior tnx). */
  closes: { spx: number; nbi: number; vix: number; tnx: number; dxy: number };
}

/** The 8 vitals feeding the regime breadth (matches the Home Helix set); the
 * snapshot stores only the 5 closes the diff cares about. */
export const MACRO_SERIES = ["^GSPC", "^IXIC", "^NBI", "^VIX", "^TNX", "DX-Y.NYB", "BTC-USD", "GC=F"] as const;

/** VIX level → band. calm < 15 ≤ elevated ≤ 25 < stressed. */
export function vixBandOf(vix: number): VixBand {
  if (vix < 15) return "calm";
  if (vix > 25) return "stressed";
  return "elevated";
}

/** Deadband on the day-over-day 10Y move: 10 basis points. */
export const RATE_BAND_BP = 10;

/**
 * Rate-direction bucket with a ±10bp deadband and STICKINESS: a sub-band move
 * holds the prior direction rather than flapping to "flat", so only a real ≥10bp
 * move flips the state (no whipsaw). Cold start (no prior close) → "flat".
 *
 * Compared in integer basis points — ^TNX arrives as a raw float, and IEEE-754
 * makes e.g. `4.6 - 4.5 === 0.09999999999999964`, which would silently drop an
 * exact-10bp move (both directions) if compared against 0.1 directly.
 */
export function rateDirectionOf(tnx: number, prevTnx: number | null, prevDir: RateDirection | null): RateDirection {
  if (prevTnx == null) return "flat";
  const deltaBp = Math.round((tnx - prevTnx) * 100);
  if (deltaBp >= RATE_BAND_BP) return "rising";
  if (deltaBp <= -RATE_BAND_BP) return "falling";
  return prevDir ?? "flat";
}

/** Map the existing market-vitals status label to a regime bucket (single source
 * of truth for the risk-on/off calibration; unknown → "mixed"). */
function regimeFromStatusLabel(label: string): Regime {
  if (label === "Risk-on breadth") return "risk-on";
  if (label === "Risk-off breadth") return "risk-off";
  return "mixed";
}

function level(bySymbol: Map<string, Quote>, symbol: string): number | null {
  const q = bySymbol.get(symbol);
  return q && Number.isFinite(q.price) && q.price > 0 ? q.price : null;
}

/**
 * Build the day's macro snapshot from the live quote set (reusing the existing
 * breadth summary for the regime). Returns null when any of the 5 diffed closes
 * is missing — an incomplete day is skipped, never fabricated. `prev` supplies
 * the reference close + direction for the sticky rate band.
 */
export function buildMacroSnapshot(quotes: Quote[], prev: MacroSnapshot | null, capturedAt: string): MacroSnapshot | null {
  const bySymbol = new Map(quotes.map((q) => [q.symbol, q]));
  const spx = level(bySymbol, "^GSPC");
  const nbi = level(bySymbol, "^NBI");
  const vix = level(bySymbol, "^VIX");
  const tnx = level(bySymbol, "^TNX");
  const dxy = level(bySymbol, "DX-Y.NYB");
  if (spx == null || nbi == null || vix == null || tnx == null || dxy == null) return null;

  const summary = buildMarketVitalsSummary(quotes);
  return {
    capturedAt,
    regime: regimeFromStatusLabel(summary.statusLabel),
    riskOn: summary.riskOn,
    riskOff: summary.riskOff,
    defensivePressure: summary.defensivePressure,
    rateDirection: rateDirectionOf(tnx, prev?.closes.tnx ?? null, prev?.rateDirection ?? null),
    vixBand: vixBandOf(vix),
    closes: { spx, nbi, vix, tnx, dxy },
  };
}
