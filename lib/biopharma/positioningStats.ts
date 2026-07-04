/**
 * Pure types + parsers for the trial drawer's "Market positioning" card. Kept
 * free of server-only imports so the shapes are shared with the client card and
 * the parsers can be unit-tested; the engine (positioning.ts) does the fetching.
 *
 * Discipline: every field is independently nullable and a missing/NA value stays
 * null so the UI renders "—" — never a fabricated zero. The US-market signals
 * (short interest, estimate revisions) are only attempted for plain US tickers
 * upstream, so a non-US sponsor surfaces honest blanks, not zeros.
 */

/** Short interest, from Yahoo `defaultKeyStatistics`. Both legs independently
 * nullable — a name may report one but not the other. */
export interface ShortInterest {
  /** Fraction of float sold short (decimal, e.g. 0.182 = 18.2%). */
  percentOfFloat: number | null;
  /** Days to cover (short ratio). */
  daysToCover: number | null;
}

/** Estimate-revision direction, from Yahoo `earningsTrend`. */
export interface EstimateRevisions {
  /** Yahoo trend period this reflects (e.g. "0y" = current fiscal year). */
  period: string;
  /** Count of analyst EPS-estimate revisions up / down in the last 30 days. */
  up30d: number | null;
  down30d: number | null;
  /** Signed % change of the mean EPS estimate vs 30 / 90 days ago (direction of
   * the estimate itself; a |base| denominator so a narrowing loss reads as up). */
  epsPct30d: number | null;
  epsPct90d: number | null;
}

/** Same-day sector-relative move: stock day %chg minus the biotech benchmark. */
export interface SectorRelative {
  stockPct: number;
  benchPct: number;
  /** stockPct − benchPct, in percentage points (rounded to 0.1pp). */
  spreadPp: number;
  /** Benchmark symbol used (e.g. "^NBI"). */
  benchmark: string;
}

export interface PositioningSignals {
  symbol: string;
  /** True only for plain US tickers; false → all signals null (honest blanks). */
  usListed: boolean;
  sectorRelative: SectorRelative | null;
  shortInterest: ShortInterest | null;
  revisions: EstimateRevisions | null;
  updatedAt: number;
}

/** A plain US-listed ticker (no exchange suffix like ".HK", perp "-XYZ", FX/
 * future "=X"/"=F", or index "^" prefix). Only these get the US-market signals;
 * everything else surfaces "—" so non-US names are never shown fabricated data. */
export function isPlainUsTicker(symbol: string): boolean {
  return /^[A-Z]{1,6}$/.test(symbol);
}

/** Yahoo wraps numbers as `{ raw, fmt, longFmt }`. Extract a finite raw number,
 * else null (also accepts a bare number for hand-built test fixtures). */
export function ynum(field: unknown): number | null {
  if (field && typeof field === "object" && "raw" in field) {
    const raw = (field as { raw: unknown }).raw;
    return typeof raw === "number" && Number.isFinite(raw) ? raw : null;
  }
  return typeof field === "number" && Number.isFinite(field) ? field : null;
}

export function parseShortInterest(dks: unknown): ShortInterest | null {
  if (!dks || typeof dks !== "object") return null;
  const d = dks as Record<string, unknown>;
  const percentOfFloat = ynum(d.shortPercentOfFloat);
  const daysToCover = ynum(d.shortRatio);
  if (percentOfFloat == null && daysToCover == null) return null;
  return { percentOfFloat, daysToCover };
}

/** Signed % change with a |base| denominator so the sign tracks the estimate's
 * direction even when EPS is negative (a loss narrowing reads as up). Null when
 * either leg is missing or the base is ~0 (percent change is meaningless there). */
function pctChange(cur: number | null, ago: number | null): number | null {
  if (cur == null || ago == null) return null;
  if (Math.abs(ago) < 1e-6) return null;
  return ((cur - ago) / Math.abs(ago)) * 100;
}

export function parseRevisions(earningsTrend: unknown): EstimateRevisions | null {
  const trends = (earningsTrend as { trend?: unknown } | null)?.trend;
  if (!Array.isArray(trends) || trends.length === 0) return null;
  // Prefer the current full fiscal year ("0y"); fall back to next year ("+1y").
  const t =
    trends.find((x) => x?.period === "0y") ?? trends.find((x) => x?.period === "+1y");
  if (!t) return null;
  const rev = t.epsRevisions ?? {};
  const trend = t.epsTrend ?? {};
  const up30d = ynum(rev.upLast30days);
  const down30d = ynum(rev.downLast30days);
  const epsPct30d = pctChange(ynum(trend.current), ynum(trend["30daysAgo"]));
  const epsPct90d = pctChange(ynum(trend.current), ynum(trend["90daysAgo"]));
  if (up30d == null && down30d == null && epsPct30d == null && epsPct90d == null) return null;
  return { period: typeof t.period === "string" ? t.period : "0y", up30d, down30d, epsPct30d, epsPct90d };
}

/** Same-day sector-relative spread. Both legs must be real, positive-priced
 * quotes with finite day moves, else null (never a fabricated 0.0pp). */
export function computeSectorRelative(
  stock: { price: number; changePct: number } | null | undefined,
  bench: { price: number; changePct: number } | null | undefined,
  benchmark: string,
): SectorRelative | null {
  if (!stock || !bench) return null;
  if (!(stock.price > 0) || !Number.isFinite(stock.changePct)) return null;
  if (!(bench.price > 0) || !Number.isFinite(bench.changePct)) return null;
  const spreadPp = Number((stock.changePct - bench.changePct).toFixed(1));
  return { stockPct: stock.changePct, benchPct: bench.changePct, spreadPp, benchmark };
}

/**
 * Compact positioning for the universe-feed inline chip — just the two facts the
 * chip shows (short interest + sector-relative), dropping estimate revisions.
 * Each independently nullable → the chip renders "—" for a null field, never a
 * fabricated 0.
 */
export interface CompactPositioning {
  symbol: string;
  shortInterest: ShortInterest | null;
  sectorRelative: SectorRelative | null;
}

/** "18.2%" from a float fraction — matches PositioningCard's SI formatting. */
export function formatSiPct(percentOfFloat: number): string {
  return `${(percentOfFloat * 100).toFixed(1)}%`;
}

/** Signed "pp" spread ("+3.1pp" / "-3.1pp" / "0.0pp") — matches PositioningCard's
 * sector formatting (ASCII sign, flat zero). */
export function formatSpreadPp(spreadPp: number): string {
  return spreadPp === 0 ? "0.0pp" : `${spreadPp > 0 ? "+" : "-"}${Math.abs(spreadPp).toFixed(1)}pp`;
}
