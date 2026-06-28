import type { PortfolioExposureInputRow } from "./portfolioExposure";

/**
 * Portfolio composition — what the book is made OF across sourced dimensions,
 * value-weighted, with day-P&L attribution per bucket. Every bucket is derived
 * from real, sourced inputs (Yahoo GICS sector, market cap, listing currency,
 * exact biopharma links). Anything that can't be classified lands in an explicit
 * "Unclassified" / asset-class bucket — never guessed, never fabricated.
 *
 * Weights are only meaningful on a single-currency or FX-normalized book, so the
 * caller (which knows `fxConverted` / `weightsReliable`) decides whether to show
 * this at all — this module just does the deterministic grouping.
 */

export type CompositionAxisId = "sector" | "geography" | "size" | "catalyst";

export interface CompositionBucket {
  key: string;
  label: string;
  value: number;
  weight: number;
  dayPL: number;
  /** Bucket's own day move: dayPL / prior bucket value. Null when not derivable. */
  dayPLPct: number | null;
  count: number;
  /** True for the residual bucket (Unclassified / no-signal) — UI may de-emphasize. */
  residual: boolean;
}

export interface CompositionAxis {
  id: CompositionAxisId;
  label: string;
  buckets: CompositionBucket[];
  /** Weight that carries a real classification (excludes residual buckets). */
  classifiedWeight: number;
  topBucket: CompositionBucket | null;
}

export interface PortfolioComposition {
  sector: CompositionAxis;
  geography: CompositionAxis;
  size: CompositionAxis;
  catalyst: CompositionAxis;
}

export interface CompositionContext {
  /** Symbol → GICS-style sector (sourced). Missing → bucketed by asset class. */
  sectorBySymbol?: Record<string, string | undefined>;
  /** Symbol → USD market cap (sourced). Missing → size "Unclassified". */
  marketCapBySymbol?: Record<string, number | undefined>;
  /** Exact biopharma-linked held symbols (uppercase). */
  bioLinkedSymbols?: Set<string>;
}

const UNCLASSIFIED = "Unclassified";

function isCryptoSymbol(symbol: string): boolean {
  return /-USD$/i.test(symbol);
}
function isCommoditySymbol(symbol: string): boolean {
  return /=F$/i.test(symbol);
}

/** Size bucket from a USD market cap (conventional thresholds). */
function sizeBucket(capUsd: number | undefined): string {
  if (capUsd == null || !Number.isFinite(capUsd) || capUsd <= 0) return UNCLASSIFIED;
  if (capUsd >= 200e9) return "Mega";
  if (capUsd >= 10e9) return "Large";
  if (capUsd >= 2e9) return "Mid";
  return "Small";
}

const SIZE_ORDER = ["Mega", "Large", "Mid", "Small", UNCLASSIFIED];

interface Accum {
  value: number;
  dayPL: number;
  count: number;
}

function buildAxis(
  id: CompositionAxisId,
  label: string,
  rows: PortfolioExposureInputRow[],
  totalValue: number,
  keyOf: (row: PortfolioExposureInputRow) => string,
  labelOf: (key: string) => string,
  isResidual: (key: string) => boolean,
  order?: (a: CompositionBucket, b: CompositionBucket) => number,
): CompositionAxis {
  const map = new Map<string, Accum>();
  for (const row of rows) {
    const key = keyOf(row);
    const cur = map.get(key) ?? { value: 0, dayPL: 0, count: 0 };
    cur.value += row.mktValue;
    cur.dayPL += Number.isFinite(row.dayPL) ? row.dayPL : 0;
    cur.count += 1;
    map.set(key, cur);
  }

  const buckets: CompositionBucket[] = [...map.entries()].map(([key, a]) => {
    const prior = a.value - a.dayPL;
    return {
      key,
      label: labelOf(key),
      value: a.value,
      weight: totalValue > 0 ? a.value / totalValue : 0,
      dayPL: a.dayPL,
      dayPLPct: prior > 0 ? (a.dayPL / prior) * 100 : null,
      count: a.count,
      residual: isResidual(key),
    };
  });

  // Default sort: weight desc, but residual buckets always sink to the bottom.
  buckets.sort(
    order ??
      ((x, y) => {
        if (x.residual !== y.residual) return x.residual ? 1 : -1;
        return y.weight - x.weight;
      }),
  );

  const classifiedWeight = buckets.filter((b) => !b.residual).reduce((s, b) => s + b.weight, 0);
  const topBucket = buckets.find((b) => !b.residual) ?? null;
  return { id, label, buckets, classifiedWeight, topBucket };
}

export function buildPortfolioComposition(
  rows: PortfolioExposureInputRow[],
  context: CompositionContext = {},
): PortfolioComposition {
  const priced = rows.filter((r) => Number.isFinite(r.mktValue) && r.mktValue > 0);
  const totalValue = priced.reduce((s, r) => s + r.mktValue, 0);
  const sectorBySymbol = context.sectorBySymbol ?? {};
  const capBySymbol = context.marketCapBySymbol ?? {};
  const bioLinked = context.bioLinkedSymbols ?? new Set<string>();

  const sector = buildAxis(
    "sector",
    "Sector",
    priced,
    totalValue,
    (r) => {
      const s = sectorBySymbol[r.symbol.toUpperCase()];
      if (s) return s;
      if (isCryptoSymbol(r.symbol)) return "Crypto";
      if (isCommoditySymbol(r.symbol)) return "Commodity";
      return UNCLASSIFIED;
    },
    (k) => k,
    (k) => k === UNCLASSIFIED,
  );

  const geography = buildAxis(
    "geography",
    "Listing currency",
    priced,
    totalValue,
    (r) => {
      const c = (r.ccy || "").trim().toUpperCase();
      return c && c !== "UNKNOWN" ? c : UNCLASSIFIED;
    },
    (k) => k,
    (k) => k === UNCLASSIFIED,
  );

  const size = buildAxis(
    "size",
    "Size",
    priced,
    totalValue,
    (r) => sizeBucket(capBySymbol[r.symbol.toUpperCase()]),
    (k) => k,
    (k) => k === UNCLASSIFIED,
    (x, y) => SIZE_ORDER.indexOf(x.key) - SIZE_ORDER.indexOf(y.key),
  );

  const catalyst = buildAxis(
    "catalyst",
    "Catalyst overlap",
    priced,
    totalValue,
    (r) => (bioLinked.has(r.symbol.toUpperCase()) ? "Bio-linked" : "No signal"),
    (k) => k,
    (k) => k === "No signal",
    (x, y) => (x.key === "Bio-linked" ? -1 : y.key === "Bio-linked" ? 1 : 0),
  );

  return { sector, geography, size, catalyst };
}
