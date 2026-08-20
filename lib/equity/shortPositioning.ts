import { isPlainUsTicker, ynum } from "@/lib/format";

/**
 * Short positioning for equities — crowding, direction of travel, and squeeze
 * pressure, from the bi-monthly short-interest report.
 *
 * WHAT THIS IS NOT. Short INTEREST is the position outstanding at a settlement
 * date. It is not short VOLUME, the daily count of shares sold short, and the
 * two are routinely confused into nonsense. Measured against FINRA's daily Reg
 * SHO file on 2026-08-18: across 1,151 liquid US names the mean short-volume
 * ratio was 49.8%, because a market maker filling a buy books a short sale even
 * when flat by the close. GME's 51.7% that day was dead average and TSLA's 43.9%
 * was BELOW average. A board rendering those as "% short" would read as bearish
 * while carrying no information at all. So this module reports positions only.
 *
 * EVERYTHING HERE IS STALE BY CONSTRUCTION. Short interest settles twice a month
 * and publishes about eight business days later, so a read is routinely two to
 * three weeks old — 20 days, on the data this was built against. `staleDays` is
 * therefore not a diagnostic, it is a required part of the reading, and the UI
 * shows the settlement date next to every number rather than implying live data.
 *
 * COVERAGE IS US-ONLY. The short-interest regime behind these fields covers US
 * listings; a Korean or Hong Kong line returns nothing. That must render as "not
 * covered", never as a blank — a blank on a crowding measure reads as "no shorts
 * here", which is the most misleading answer available.
 */

export interface ShortRead {
  symbol: string;
  /** False for a non-US listing: not assessed, as opposed to assessed-and-low. */
  covered: boolean;
  /** Fraction of float sold short (decimal, 0.1313 = 13.13%). */
  percentOfFloat: number | null;
  /** Days to cover — short interest over average daily volume. */
  daysToCover: number | null;
  sharesShort: number | null;
  sharesShortPrior: number | null;
  /** ISO date the position was measured. Always shown; never implied as live. */
  settlement: string | null;
  priorSettlement: string | null;
  floatShares: number | null;
}

export type Crowding = "extreme" | "high" | "moderate" | "low";
export type Direction = "build" | "cover" | "flat";

export interface ShortSignal {
  crowding: Crowding | null;
  direction: Direction | null;
  /** Signed change in shares short vs the prior settlement, as a fraction. */
  changePct: number | null;
  /** Days between settlement and the reading date. */
  staleDays: number | null;
  /** Crowded AND slow to exit — the combination that actually squeezes. */
  squeeze: boolean;
}

/**
 * Desk conventions, not laws of nature — stated as constants so the thresholds
 * are arguable in one place instead of buried in a component.
 */
export const CROWDING_FLOAT: Record<Exclude<Crowding, "low">, number> = {
  extreme: 0.2,
  high: 0.1,
  moderate: 0.05,
};
/** Days to cover above which a crowded position is genuinely hard to exit. */
export const HARD_TO_COVER_DTC = 5;
/** Shares short must move more than this before it is called a build or a cover.
 *  Report-to-report noise is real; without a floor every name "moves". */
export const MOVE_THRESHOLD = 0.03;

export function crowdingOf(percentOfFloat: number | null): Crowding | null {
  if (percentOfFloat == null) return null;
  if (percentOfFloat >= CROWDING_FLOAT.extreme) return "extreme";
  if (percentOfFloat >= CROWDING_FLOAT.high) return "high";
  if (percentOfFloat >= CROWDING_FLOAT.moderate) return "moderate";
  return "low";
}

/** Parse Yahoo's `defaultKeyStatistics` into a read. Every field independently
 *  nullable — a name may report float but not days-to-cover. */
export function parseShortRead(symbol: string, dks: unknown): ShortRead {
  const sym = symbol.trim().toUpperCase();
  const base: ShortRead = {
    symbol: sym,
    covered: isPlainUsTicker(sym),
    percentOfFloat: null,
    daysToCover: null,
    sharesShort: null,
    sharesShortPrior: null,
    settlement: null,
    priorSettlement: null,
    floatShares: null,
  };
  if (!dks || typeof dks !== "object") return base;
  const d = dks as Record<string, unknown>;
  return {
    ...base,
    percentOfFloat: ynum(d.shortPercentOfFloat),
    daysToCover: ynum(d.shortRatio),
    sharesShort: ynum(d.sharesShort),
    sharesShortPrior: ynum(d.sharesShortPriorMonth),
    settlement: epochToIso(ynum(d.dateShortInterest)),
    priorSettlement: epochToIso(ynum(d.sharesShortPreviousMonthDate)),
    floatShares: ynum(d.floatShares),
  };
}

/** Yahoo dates arrive as epoch SECONDS. */
function epochToIso(sec: number | null): string | null {
  if (sec == null) return null;
  const d = new Date(sec * 1000);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

/**
 * Derive the signal. `today` is injected rather than read from the clock so the
 * staleness arithmetic is testable and deterministic.
 */
export function signalOf(read: ShortRead, today: string): ShortSignal {
  const crowding = crowdingOf(read.percentOfFloat);

  let changePct: number | null = null;
  if (read.sharesShort != null && read.sharesShortPrior != null && read.sharesShortPrior > 0) {
    changePct = (read.sharesShort - read.sharesShortPrior) / read.sharesShortPrior;
  }
  const direction: Direction | null =
    changePct == null
      ? null
      : Math.abs(changePct) < MOVE_THRESHOLD
        ? "flat"
        : changePct > 0
          ? "build"
          : "cover";

  let staleDays: number | null = null;
  if (read.settlement) {
    const ms = Date.parse(`${today}T00:00:00Z`) - Date.parse(`${read.settlement}T00:00:00Z`);
    if (Number.isFinite(ms)) staleDays = Math.max(0, Math.round(ms / 86_400_000));
  }

  // A crowded name that trades enormous volume is not a squeeze setup — the
  // shorts can leave. Both legs are required.
  const squeeze =
    (crowding === "extreme" || crowding === "high") &&
    read.daysToCover != null &&
    read.daysToCover >= HARD_TO_COVER_DTC;

  return { crowding, direction, changePct, staleDays, squeeze };
}

export interface ConcentrationRow {
  read: ShortRead;
  signal: ShortSignal;
}

export interface ConcentrationReport {
  /** Covered names that returned data, most crowded first. */
  rows: ConcentrationRow[];
  /** Counts across `rows`. */
  crowded: number;
  squeezes: number;
  builds: number;
  /** Non-US listings — not assessable, which is different from low. */
  uncovered: string[];
  /** US listings whose short interest could not be read — also different. */
  noData: string[];
  /** The settlement date the reads share, when they agree on one. */
  settlement: string | null;
}

/**
 * Rank a watchlist by crowding.
 *
 * THREE KINDS OF ABSENCE, kept apart. A name can be missing from `rows` because
 * it is not a US listing, because its short interest could not be read, or
 * because it is genuinely uncrowded — and collapsing those into one empty state
 * would let a failed fetch read as an all-clear on positioning risk.
 */
export function rankConcentration(reads: ShortRead[], today: string): ConcentrationReport {
  const rows: ConcentrationRow[] = [];
  const uncovered: string[] = [];
  const noData: string[] = [];

  for (const read of reads) {
    if (!read.covered) {
      uncovered.push(read.symbol);
      continue;
    }
    if (read.percentOfFloat == null && read.daysToCover == null) {
      noData.push(read.symbol);
      continue;
    }
    rows.push({ read, signal: signalOf(read, today) });
  }

  rows.sort(
    (a, b) =>
      (b.read.percentOfFloat ?? -1) - (a.read.percentOfFloat ?? -1) ||
      (b.read.daysToCover ?? -1) - (a.read.daysToCover ?? -1) ||
      a.read.symbol.localeCompare(b.read.symbol),
  );

  const settlements = [...new Set(rows.map((r) => r.read.settlement).filter(Boolean))];

  return {
    rows,
    crowded: rows.filter((r) => r.signal.crowding === "high" || r.signal.crowding === "extreme").length,
    squeezes: rows.filter((r) => r.signal.squeeze).length,
    builds: rows.filter((r) => r.signal.direction === "build").length,
    uncovered: uncovered.sort(),
    noData: noData.sort(),
    settlement: settlements.length === 1 ? (settlements[0] as string) : null,
  };
}
