import { compare, countrySeries, type CellSeries, type Comparison, type CountryCube } from "./trade";
import type { BasisKey } from "./tradeCodes";
import { type Period } from "./tradePeriods";
import { DECLARED_NOT_DEMAND, countryGroupLabel } from "./tradeRegions";

/**
 * The market map — every country the board reads, placed by how much it took
 * over the last 12 months (x) and how fast that grew against the 12 months
 * before (y), with where it stood a year earlier. Pure; the Exports tab draws
 * it, the Overview reads its lists.
 *
 * WHY 12 MONTHS. A month swings on single orders and festival dates; three
 * months still move with Chuseok. Twelve months is the shortest window a
 * small market reads steadily in, and it is the window every point and every
 * list here uses, so they agree.
 *
 * WHAT IS LEFT OFF THE PLOT: a country with a month not read in either
 * window, and one whose year-earlier 12 months average under the board's
 * small-base bar (compare's rule) — its growth rate swings on single orders.
 * Both are counted under the chart, never drawn at a guessed place.
 *
 * HUBS AND ROUTES keep their place but are drawn hollow (DECLARED_NOT_DEMAND):
 * their figure is where goods were declared to, not where they are sold.
 */

/** A 12-month figure crossing this, from below, is a milestone. */
export const MILESTONE_USD = 100_000_000;

export interface MapPoint {
  iso2: string;
  name: string;
  group: string;
  flag: "hub" | "route" | null;
  /** The 12 months to `end`, and the 12 before. */
  value: number;
  prior: number;
  pct: number;
  gain: number;
  /** Where it stood a year earlier — the 12 months to end−12 against the 12 before them; null when not readable. */
  then: { value: number; pct: number } | null;
  series: CellSeries;
}

export interface MarketMap {
  end: number;
  points: MapPoint[];
  /** Read but not plotted: a month not read, or a small year-earlier base. */
  unread: string[];
  /** No growth rate under compare's rules: a small year-earlier base, or a definition change. */
  noRate: string[];
  /** Largest 12-month gains and losses in dollars, any size. */
  added: MapPoint[];
  lost: MapPoint[];
  /** Crossed MILESTONE_USD over the last 12 months: below it a year earlier, at or above it now. */
  crossed: MapPoint[];
}

export function marketMap(cube: CountryCube, basis: BasisKey, periods: Period[], end: number, n = 8): MarketMap | null {
  if (end < 23 || end >= periods.length) return null;
  const points: MapPoint[] = [];
  const unread: string[] = [];
  const noRate: string[] = [];
  for (const c of cube.countries) {
    const s = countrySeries(cube, basis, c.iso2);
    const now: Comparison = compare(s, periods, end, 12, 12);
    if (now.value == null || now.prior == null) {
      unread.push(c.name);
      continue;
    }
    if (now.pct == null) {
      noRate.push(c.name);
      continue;
    }
    const before = compare(s, periods, end - 12, 12, 12);
    points.push({
      iso2: c.iso2,
      name: c.name,
      group: countryGroupLabel(c.iso2),
      flag: DECLARED_NOT_DEMAND[c.iso2] ?? null,
      value: now.value,
      prior: now.prior,
      pct: now.pct,
      gain: now.value - now.prior,
      then: before.value != null && before.pct != null ? { value: before.value, pct: before.pct } : null,
      series: s,
    });
  }
  points.sort((a, b) => b.value - a.value);
  const byGain = [...points].sort((a, b) => b.gain - a.gain);
  return {
    end,
    points,
    unread,
    noRate,
    added: byGain.filter((p) => p.gain > 0).slice(0, n),
    lost: byGain
      .filter((p) => p.gain < 0)
      .reverse()
      .slice(0, 3),
    crossed: points.filter((p) => p.value >= MILESTONE_USD && p.prior < MILESTONE_USD).sort((a, b) => b.value - a.value),
  };
}

/**
 * The growth axis: log2 of (1 + change), so doubling and halving sit the same
 * distance from zero and +250% does not flatten the −20% to +60% where most
 * markets are.
 */
export function growthScale(pct: number): number {
  return Math.log2(1 + pct);
}

/** Ticks on the growth axis, as changes: −50% to +300%, within [lo, hi]. */
export function growthTicks(lo: number, hi: number): number[] {
  return [-0.5, -0.25, 0, 0.5, 1, 2, 3].filter((t) => growthScale(t) >= lo - 1e-9 && growthScale(t) <= hi + 1e-9);
}

/** Ticks on the value axis (log10): $1mn, $10mn, $100mn, $1bn, $10bn within [lo, hi] dollars. */
export function valueTicks(lo: number, hi: number): number[] {
  const out: number[] = [];
  for (let e = 6; e <= 10; e++) {
    const t = 10 ** e;
    if (t >= lo && t <= hi) out.push(t);
  }
  return out;
}
