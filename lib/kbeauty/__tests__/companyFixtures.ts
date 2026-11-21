import fs from "node:fs";
import path from "node:path";
import type { CategoryBasis, CompanyDriver, LineMapping, MonthSpan, RevenueLine } from "../companyDrivers";
import type { FxAverage } from "../fx";
import { ALL_TRADE_CODES, BASES, lineExists, type BucketKey } from "../tradeCodes";
import { periodRange, periodYear, type Period } from "../tradePeriods";
import { NAMED_PARTNERS, REGIONS, WORLD, type RegionKey, type SeriesKey } from "../tradeRegions";
import type { TradeCell } from "../tradeTypes";

/**
 * Hand-built inputs for the companies fold. Every cell is a round number so a
 * test can state its expected growth exactly: a cell is BASE dollars, times
 * the region's and the bucket's 2026 factor when the month is in 2026, times
 * the month's own factor when one is given — so a window shifted by a month
 * gives a different rate than the right one, and a test can tell them apart.
 */

/**
 * The board as it stood before the 3Q26 re-transcription (to 21 Nov 2026):
 * APR and CLIO on 2Q26, the rest on H1 2026. Read from the archive's committed
 * JSON (data/archive), the records exactly as they were on the board, so a
 * test pinned to a day of that period (customs read through Aug 2026, NOW in
 * October) keeps reading the records that day read. `current` is the live
 * list; a company without an archived H1/2Q record (never re-transcribed) keeps
 * its live one.
 */
export function boardBefore3Q26(current: readonly CompanyDriver[]): CompanyDriver[] {
  const dir = path.join(__dirname, "data/archive");
  const old = new Map<string, CompanyDriver>();
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    const r = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as CompanyDriver;
    if (r.current.to === "2026-06") old.set(r.companyId, r);
  }
  return current.map((d) => old.get(d.companyId) ?? d);
}

export const BASE = 1_000_000;
/** Rest of world per line per month (World = every named partner + this). */
export const ROW_BASE = 5_000_000;

const REGION_OF = new Map<string, RegionKey>(REGIONS.flatMap((r) => r.members.map((m) => [m.iso2, r.key] as const)));
const BUCKET_OF = new Map<string, BucketKey>(BASES.all.buckets.flatMap((b) => b.codes.map((c) => [c, b.key] as const)));

export interface Growth {
  /** 2026 factor per region (1.2 = +20%), default 1. */
  region?: Partial<Record<RegionKey | "ROW", number>>;
  /** 2026 factor per bucket, default 1 — multiplies the region's. */
  bucket?: Partial<Record<BucketKey, number>>;
  /** Factor for one month, any year, every partner and line — multiplies the others. */
  month?: Partial<Record<Period, number>>;
}

export function factor(g: Growth, region: RegionKey | "ROW", hs10: string, period: Period): number {
  const m = g.month?.[period] ?? 1;
  if (periodYear(period) < 2026) return m;
  return m * (g.region?.[region] ?? 1) * (g.bucket?.[BUCKET_OF.get(hs10)!] ?? 1);
}

/**
 * Every named partner and World, every basket line and the device line (the
 * board month needs both read), every month from `from` to `to`. `skip` drops
 * a cell (an unread member); World is the named partners plus Rest of world,
 * so Rest of world grows at `region.ROW`.
 */
export function syntheticCells(from: Period, to: Period, g: Growth = {}, skip?: (partner: string, hs10: string, period: Period) => boolean): TradeCell[] {
  const out: TradeCell[] = [];
  for (const period of periodRange(from, to)) {
    for (const hs10 of ALL_TRADE_CODES) {
      if (!lineExists(hs10, period)) continue;
      let named = 0;
      for (const partner of NAMED_PARTNERS) {
        const value = BASE * factor(g, REGION_OF.get(partner)!, hs10, period);
        named += value;
        if (skip?.(partner, hs10, period)) continue;
        out.push({ partner, hs10, period, value, qty: value / 10, first: value, vintages: 1 });
      }
      if (skip?.(WORLD, hs10, period)) continue;
      const world = named + ROW_BASE * factor(g, "ROW", hs10, period);
      out.push({ partner: WORLD, hs10, period, value: world, qty: world / 10, first: world, vintages: 1 });
    }
  }
  return out;
}

export const H1_26: MonthSpan = { label: "H1 2026", from: "2026-01", to: "2026-06" };
export const H1_25: MonthSpan = { label: "H1 2025", from: "2025-01", to: "2025-06" };

export function line(id: string, regions: SeriesKey[], prior: number, current: number, mapping?: LineMapping, extra: Partial<RevenueLine> = {}): RevenueLine {
  const m: LineMapping = mapping ?? (regions.length === 0 ? "none" : regions.length > 1 ? "composite" : regions[0] === "WORLD" ? "proxy" : "direct");
  return { id, label: `Line ${id}`, current, prior, mapping: m, regions, exportLinked: m !== "none" || !!extra.exportLinked, note: "test line", ...extra };
}

export const ALL_CATS: CategoryBasis = {
  groups: [{ id: "all", label: "All cosmetics", buckets: ["skincare", "functional", "makeup", "sheet_masks", "other"], compared: true }],
  rationale: "test",
};

export function testDriver(lines: RevenueLine[], over: Partial<CompanyDriver> = {}): CompanyDriver {
  return {
    companyId: "test",
    name: "Test Co",
    nameKo: "테스트",
    ticker: "000000.KS",
    exchange: "KOSPI",
    kind: "brand",
    current: H1_26,
    prior: H1_25,
    basis: "test",
    total: { current: lines.reduce((s, l) => s + l.current, 0), prior: lines.reduce((s, l) => s + l.prior, 0) },
    regionalSplit: "disclosed",
    lines,
    categories: ALL_CATS,
    sources: [{ what: "test source", url: "https://example.com" }],
    firstDisclosure: { date: "2026-08-13", kind: "report", what: "test report", url: "https://example.com" },
    customers: {
      basis: "consolidated",
      measure: "each_at_10pct",
      current: { state: "not_recorded", period: "H1 2026" },
      prior: { state: "not_recorded", period: "H1 2025" },
      notes: [],
      sources: [{ what: "test source", url: "https://example.com" }],
    },
    confidence: "verified",
    caveats: [],
    reviewed: "2026-10-01",
    ...over,
  };
}

export function fxAt(rate: number | null, span: MonthSpan, withheld?: string): FxAverage {
  return {
    pair: "USD/KRW",
    symbol: "KRW=X",
    label: span.label,
    from: span.from,
    to: span.to,
    rate,
    closes: rate == null ? 0 : 120,
    months: [],
    dropped: [],
    ...(withheld ? { withheld } : {}),
  };
}
