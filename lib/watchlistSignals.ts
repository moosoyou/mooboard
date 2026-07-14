import type { EarningsEvent, Quote } from "./types";

/**
 * Pure classifier: cross the user's watched equity names (holdings ∪ active
 * watchlist, resolved client-side) with data Mooboard already fetches, and
 * keep only MEANINGFUL events:
 *
 *   earnings_ahead  — a watched name reports within the next window (or has
 *                     just reported with numbers still pending)
 *   earnings_result — a watched name just reported (beat / miss vs estimate)
 *   sharp_move      — a watched name moved sharply in its latest session
 *
 * Deliberately NOT signals: ADR/new listings, analyst chatter, news volume,
 * small day-to-day drift. Factual deltas only, no buy/sell framing — same
 * contract as trial-changes and regime-flips.
 *
 * `today` must be the US-Eastern calendar date (the frame earnings-calendar
 * dates are quoted in) — a user-local date runs a day ahead of ET for much of
 * every day east of New York and would silently drop AMC-day reports.
 *
 * Pure (no React, no I/O, injectable `today`) so it unit-tests exhaustively.
 * (Not to be confused with lib/equitySignals.ts — the per-symbol EMA/ATR
 * technical-setup summary behind EquitySignalPanel.)
 */

export type SignalSeverity = "high" | "medium" | "low";

/** Earnings within the next N days count as "approaching". */
export const EARNINGS_AHEAD_DAYS = 7;
/** Results posted within the last N days count as "just reported". */
export const EARNINGS_RESULT_DAYS = 3;
/** |EPS surprise| ≥ this % marks a result high-severity… */
export const SURPRISE_HIGH_PCT = 10;
/** …but only when the absolute delta clears a cent — a ±40% "surprise" on a
 * $0.01 estimate is penny-EPS noise, not a high-severity event. */
export const EPS_MATERIAL_ABS = 0.01;
/** |session change| ≥ these % mark a move medium / high severity. */
export const SHARP_MOVE_MEDIUM_PCT = 5;
export const SHARP_MOVE_HIGH_PCT = 8;
/** |open gap| ≥ this % is worth calling out on a sharp-move row. */
export const GAP_NOTE_PCT = 3;

export interface EarningsAheadSignal {
  kind: "earnings_ahead";
  symbol: string;
  severity: SignalSeverity;
  /** YYYY-MM-DD report date (US-Eastern calendar). */
  date: string;
  /** Days until the report; -1 = reported yesterday ET, numbers still pending
   * (AMC prints often post to the feed overnight). */
  daysUntil: number;
  /** "bmo" | "amc" | "dmh" | "" (Finnhub timing code). */
  hour: string;
  epsEstimate: number | null;
}

export interface EarningsResultSignal {
  kind: "earnings_result";
  symbol: string;
  severity: SignalSeverity;
  date: string;
  daysAgo: number;
  epsActual: number;
  epsEstimate: number | null;
  /** (actual − estimate) / |estimate| × 100; null when no usable estimate. */
  surprisePct: number | null;
  direction: "beat" | "miss" | "inline" | "reported";
}

export interface SharpMoveSignal {
  kind: "sharp_move";
  symbol: string;
  severity: SignalSeverity;
  /** Latest-session % change (may be a prior session on non-trading days). */
  changePct: number;
  /** Open vs prev close % — null when either side is unusable. */
  gapPct: number | null;
  /** Epoch seconds of the quote's last update. */
  t: number;
}

export type WatchlistSignal = EarningsAheadSignal | EarningsResultSignal | SharpMoveSignal;

export interface ClassifyWatchlistSignalsInput {
  /** Watched equity names (watchlists ∪ holdings). Case-insensitive. */
  symbols: string[];
  /** Earnings window rows (whole calendar window — filtered to scope here). */
  earnings: EarningsEvent[];
  /** Quotes for the scoped symbols. */
  quotes: Quote[];
  /** Local calendar date, YYYY-MM-DD. Injectable for determinism. */
  today: string;
}

/** Parse YYYY-MM-DD as a UTC day number; NaN when malformed. */
function dayNumber(date: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return NaN;
  return Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86_400_000;
}

const EPS_INLINE_TOLERANCE = 0.005; // sub-cent EPS diff reads as "in line"

function classifyEarnings(
  e: EarningsEvent,
  today: number,
): EarningsAheadSignal | EarningsResultSignal | null {
  const day = dayNumber(e.date);
  if (!Number.isFinite(day)) return null;
  const delta = day - today; // >0 upcoming, <0 past

  if (e.epsActual == null || !Number.isFinite(e.epsActual)) {
    // Upcoming report — or yesterday's with numbers still pending (AMC prints
    // often reach the feed overnight; that's the window the name matters
    // most, so surface it rather than skip). Older no-actual rows are stale.
    if (delta < -1 || delta > EARNINGS_AHEAD_DAYS) return null;
    const severity: SignalSeverity = delta <= 1 ? "high" : delta <= 3 ? "medium" : "low";
    return {
      kind: "earnings_ahead",
      symbol: e.symbol,
      severity,
      date: e.date,
      daysUntil: delta,
      hour: e.hour ?? "",
      epsEstimate: e.epsEstimate,
    };
  }

  // Posted result — only fresh ones (an "actual" dated in the future is bad
  // data; skip rather than invent a result).
  if (delta > 0 || -delta > EARNINGS_RESULT_DAYS) return null;
  const est = e.epsEstimate != null && Number.isFinite(e.epsEstimate) ? e.epsEstimate : null;
  let surprisePct: number | null = null;
  let direction: EarningsResultSignal["direction"];
  if (est == null) {
    direction = "reported";
  } else if (Math.abs(e.epsActual - est) < EPS_INLINE_TOLERANCE) {
    // In line — a non-event by definition, so no "surprise" is reported even
    // when a near-zero estimate makes the ratio numerically huge.
    direction = "inline";
  } else {
    direction = e.epsActual > est ? "beat" : "miss";
    if (est !== 0) surprisePct = ((e.epsActual - est) / Math.abs(est)) * 100;
  }
  // High needs a big relative surprise AND a material absolute delta —
  // a ±40% "surprise" on a $0.01 estimate is penny noise, not high-severity.
  const severity: SignalSeverity =
    direction === "inline"
      ? "low"
      : surprisePct != null &&
          Math.abs(surprisePct) >= SURPRISE_HIGH_PCT &&
          Math.abs(e.epsActual - est!) >= EPS_MATERIAL_ABS
        ? "high"
        : "medium";
  return {
    kind: "earnings_result",
    symbol: e.symbol,
    severity,
    date: e.date,
    daysAgo: -delta,
    epsActual: e.epsActual,
    epsEstimate: est,
    surprisePct,
    direction,
  };
}

function classifyMove(q: Quote): SharpMoveSignal | null {
  // A quote without a real prior close can't state a % move honestly
  // (fresh listings print changePct 0 with prevClose 0 on their first day).
  if (!(q.prevClose > 0) || !(q.price > 0) || !Number.isFinite(q.changePct)) return null;
  const abs = Math.abs(q.changePct);
  if (abs < SHARP_MOVE_MEDIUM_PCT) return null;
  const gapPct =
    q.open > 0 && q.prevClose > 0 ? ((q.open - q.prevClose) / q.prevClose) * 100 : null;
  return {
    kind: "sharp_move",
    symbol: q.symbol,
    severity: abs >= SHARP_MOVE_HIGH_PCT ? "high" : "medium",
    changePct: q.changePct,
    gapPct,
    t: q.t,
  };
}

const SEVERITY_RANK: Record<SignalSeverity, number> = { high: 2, medium: 1, low: 0 };
// Happened (result, move) outranks upcoming (ahead) at equal severity.
const KIND_RANK: Record<WatchlistSignal["kind"], number> = {
  earnings_result: 2,
  sharp_move: 1,
  earnings_ahead: 0,
};

/** Within a kind: fresher result / bigger move / sooner report first. */
function proximity(s: WatchlistSignal): number {
  switch (s.kind) {
    case "earnings_result":
      return -s.daysAgo;
    case "sharp_move":
      return Math.abs(s.changePct);
    case "earnings_ahead":
      return -s.daysUntil;
  }
}

export function classifyWatchlistSignals(
  input: ClassifyWatchlistSignalsInput,
): WatchlistSignal[] {
  const today = dayNumber(input.today);
  if (!Number.isFinite(today)) return [];
  const scope = new Set(
    input.symbols.map((s) => s.trim().toUpperCase()).filter(Boolean),
  );
  if (scope.size === 0) return [];

  const signals: WatchlistSignal[] = [];
  // Finnhub's whole-market window occasionally repeats rows — dedupe on the
  // event identity so a duplicate never double-counts the badge.
  const seenEvents = new Set<string>();
  for (const e of input.earnings) {
    if (!scope.has(e.symbol?.trim().toUpperCase() ?? "")) continue;
    const s = classifyEarnings(e, today);
    if (!s) continue;
    const key = `${s.kind}|${s.symbol}|${s.date}`;
    if (seenEvents.has(key)) continue;
    seenEvents.add(key);
    signals.push(s);
  }
  for (const q of input.quotes) {
    if (!scope.has(q.symbol?.trim().toUpperCase() ?? "")) continue;
    const s = classifyMove(q);
    if (s) signals.push(s);
  }

  return signals.sort(
    (a, b) =>
      SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
      KIND_RANK[b.kind] - KIND_RANK[a.kind] ||
      proximity(b) - proximity(a) ||
      a.symbol.localeCompare(b.symbol),
  );
}
