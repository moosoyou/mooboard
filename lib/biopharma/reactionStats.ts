/**
 * Pure price-reaction statistics from daily candles. Kept free of `server-only`
 * and network so it can be unit-tested directly. The moves are real, dated
 * price changes; the engine layer (reaction.ts) optionally annotates the
 * biggest ones with a catalyst news headline as a *possible* driver.
 */

export interface ReactionMove {
  /** Trading day, YYYY-MM-DD (UTC). */
  date: string;
  /** Close-over-prior-close move, percent (sign = direction). */
  pct: number;
  /** Catalyst headline that landed on this day, if any (possible driver). */
  headline?: string;
  source?: string;
}

export interface ReactionProfile {
  symbol: string;
  /** Lookback window label, e.g. "1Y". */
  window: string;
  /** Number of daily moves analysed. */
  sampleDays: number;
  /** Typical daily move — median |%|. */
  medianAbsMove: number;
  /** Count of days that moved at least ±10% (binary-event sensitivity). */
  bigMoveDays: number;
  /** Annualised volatility from daily returns, percent. */
  annualizedVol: number;
  /** Largest |%| single-day moves, biggest first (annotated where possible). */
  topMoves: ReactionMove[];
  updatedAt: number;
}

/** Epoch seconds → YYYY-MM-DD (UTC). */
export function toDateUTC(timeSec: number): string {
  return new Date(timeSec * 1000).toISOString().slice(0, 10);
}

function round(n: number, dp = 1): number {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}

/**
 * Compute reaction stats from a chronological list of daily closes. Returns the
 * profile fields except `symbol`/`window`/`updatedAt` (set by the caller) and
 * unannotated `topMoves` (headlines added by the engine layer).
 */
export function computeMoveStats(
  closes: { time: number; close: number }[],
  topN = 6,
): Pick<ReactionProfile, "sampleDays" | "medianAbsMove" | "bigMoveDays" | "annualizedVol" | "topMoves"> {
  const moves: ReactionMove[] = [];
  for (let i = 1; i < closes.length; i++) {
    const prev = closes[i - 1].close;
    const cur = closes[i].close;
    if (prev > 0 && Number.isFinite(prev) && Number.isFinite(cur)) {
      moves.push({ date: toDateUTC(closes[i].time), pct: ((cur - prev) / prev) * 100 });
    }
  }
  if (moves.length === 0) {
    return { sampleDays: 0, medianAbsMove: 0, bigMoveDays: 0, annualizedVol: 0, topMoves: [] };
  }
  const absSorted = moves.map((m) => Math.abs(m.pct)).sort((a, b) => a - b);
  const medianAbsMove = absSorted[Math.floor(absSorted.length / 2)];
  const bigMoveDays = moves.filter((m) => Math.abs(m.pct) >= 10).length;
  const rets = moves.map((m) => m.pct / 100);
  const mean = rets.reduce((s, r) => s + r, 0) / rets.length;
  const variance = rets.reduce((s, r) => s + (r - mean) ** 2, 0) / rets.length;
  const annualizedVol = Math.sqrt(variance) * Math.sqrt(252) * 100;
  const topMoves = [...moves]
    .sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct))
    .slice(0, topN)
    .map((m) => ({ date: m.date, pct: round(m.pct) }));
  return {
    sampleDays: moves.length,
    medianAbsMove: round(medianAbsMove),
    bigMoveDays,
    annualizedVol: round(annualizedVol),
    topMoves,
  };
}
