import { windowSum, type BasisCube, type BucketOrTotal, type CellSeries, type DestinationInfo } from "./trade";
import type { BucketKey } from "./tradeCodes";
import type { SeriesKey } from "./tradeRegions";

/**
 * What each market buys — each destination's category mix against World's,
 * over the same 12 months. Pure; read by the Exports tab.
 *
 * THE INDEX is a category's share of the destination's total divided by its
 * share of World's: 2.0× means the market takes twice the world's proportion
 * of it. It says what a market leans to, not how much it takes — a small
 * market can lean hard. A year-earlier index sits beside it, so a market
 * moving into a category reads as a change in its lean, not in its size.
 *
 * Twelve months, because a category's month swings with single shipments and
 * festival dates. A destination with a month not read in a window shows no
 * index for it; so does a category it took nothing of a year earlier (no base
 * to lean from) — never a guessed one.
 */

/** An index this far from 1 either way is set in bold: half again or a third less. */
export const MIX_LEAN = 1.5;

/**
 * The cell's tint: one neutral ramp, the text colour at an opacity that grows
 * with log2 of the lean above 1, capped at 3× (0.32); clear at or below 1.
 */
export function mixTint(index: number): number {
  return index > 1 ? Math.min(1, Math.log2(index) / Math.log2(3)) * 0.32 : 0;
}

/** The darkest tint dim text clears 4.5:1 on (light 4.6:1; about 1.6×). */
export const MIX_DIM_MAX_TINT = 0.14;

/**
 * The shade of a cell's secondary line (its share and its arrow), which sits
 * on the cell's own tint: faint clears 4.5:1 only on a clear cell, dim up to
 * MIX_DIM_MAX_TINT, and a darker tint takes the text shade (signal.test.ts).
 */
export function mixSubTone(tint: number): "text-text-faint" | "text-text-dim" | "text-text" {
  return tint === 0 ? "text-text-faint" : tint <= MIX_DIM_MAX_TINT ? "text-text-dim" : "text-text";
}

export interface MixCell {
  bucket: BucketKey;
  /** Share of the destination's own total; null if not complete. */
  share: number | null;
  index: number | null;
  /** The same index for the 12 months to a year earlier. */
  priorIndex: number | null;
}

export interface MixRow {
  key: SeriesKey;
  label: string;
  total: number | null;
  cells: MixCell[];
}

export interface MixTable {
  end: number;
  world: { bucket: BucketKey; share: number | null }[];
  rows: MixRow[];
  /** The strongest leans among destinations of at least `minTotal` a year: largest index first. */
  leans: { key: SeriesKey; label: string; bucket: BucketKey; index: number }[];
}

function sum(s: CellSeries | undefined, end: number, len: number): number | null {
  return s ? windowSum(s, end, len).value : null;
}

export function mixTable(cube: BasisCube, destinations: DestinationInfo[], end: number, len = 12, minTotal = 100_000_000): MixTable | null {
  if (end - 12 - len + 1 < 0) return null;
  const buckets = cube.buckets.map((b) => b.key);
  const sharesAt = (key: SeriesKey, e: number) => {
    const t = sum(cube.series[key]?.total, e, len);
    return {
      total: t,
      shares: buckets.map((b) => {
        const v = sum(cube.series[key]?.[b as BucketOrTotal], e, len);
        return v != null && t != null && t > 0 ? v / t : null;
      }),
    };
  };
  const w = sharesAt("WORLD", end);
  const wp = sharesAt("WORLD", end - 12);
  if (w.total == null) return null;
  const idx = (a: number | null, b: number | null) => (a != null && b != null && b > 0 ? a / b : null);
  const rows: MixRow[] = destinations
    .filter((d) => d.key !== "WORLD")
    .map((d) => {
      const now = sharesAt(d.key, end);
      const then = sharesAt(d.key, end - 12);
      return {
        key: d.key,
        label: d.label,
        total: now.total,
        cells: buckets.map((b, i) => ({
          bucket: b,
          share: now.shares[i],
          index: idx(now.shares[i], w.shares[i]),
          // No lean from nothing: a category the market took none of a year earlier has no prior index.
          priorIndex: then.shares[i] ? idx(then.shares[i], wp.shares[i]) : null,
        })),
      };
    });
  const leans = rows
    .filter((r) => r.key !== "ROW" && r.total != null && r.total >= minTotal)
    .flatMap((r) => r.cells.filter((c) => c.index != null && c.index >= MIX_LEAN).map((c) => ({ key: r.key, label: r.label, bucket: c.bucket, index: c.index! })))
    .sort((a, b) => b.index - a.index);
  return { end, world: buckets.map((b, i) => ({ bucket: b, share: w.shares[i] })), rows, leans };
}
