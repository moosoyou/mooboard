import { ALL_TRADE_CODES, DEVICE_LINE, lineExists } from "../tradeCodes";
import { addMonths, periodMonth, periodRange, periodYear, type Period } from "../tradePeriods";
import { NAMED_PARTNERS, WORLD } from "../tradeRegions";
import type { TradeCell, TradeRunRow } from "../tradeTypes";

/**
 * A DETERMINISTIC SYNTHETIC trade fixture — for tests and local development
 * ONLY. Every number is generated from a seeded hash: trend × seasonality ×
 * noise. None is, or is derived from, a real KCS or KCII figure (KCII forbids
 * redistribution, and a plausible fake is exactly what must never reach the
 * public site looking real). The route serves it only when KB_TRADE_FIXTURE=1
 * outside production, and the payload then carries SAMPLE_BANNER, which the
 * tab must render unmissably.
 *
 * It deliberately exercises the states the board must render honestly:
 *  - Malaysia unread in the newest month → ASEAN-10 "9 of 10 read" and Rest of
 *    world withheld for that month.
 *  - US skincare revised 4% since the first figure held, two months back —
 *    large enough to mark R on US and US skincare — and Taiwan's sheet masks
 *    revised −20% the same month, a small cell whose change is under
 *    REVISION_MIN_USD, so it must NOT mark. World carries both revisions (its
 *    figure is the sum of the same shipments), so Rest of world is unrevised.
 *  - Sheet masks absent before 2019-10, their value inside 3307909000 until
 *    then (the real split's shape, with made-up numbers).
 *  - Small Central Asian lines under the $1mn small-base guard.
 *  - Seollal and Chuseok months, flagged by the real holiday table.
 */

/**
 * Whether the trade route may serve this fixture: KB_TRADE_FIXTURE=1 AND a
 * non-production runtime, so a stray env var on Vercel can never put made-up
 * export figures on the public site.
 */
export function tradeFixtureEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.KB_TRADE_FIXTURE === "1" && env.NODE_ENV !== "production" && env.VERCEL_ENV !== "production";
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** A uniform number in [0, 1) fixed by `key`. */
function rand(key: string): number {
  let t = hash(key) + 0x6d2b79f5;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * Synthetic destination weights — round numbers, not measured shares. China
 * starts ahead of the United States and falls behind inside the window, so
 * the Mix-shift headline's crossover marker has a flip to mark in local dev.
 */
const MAJOR: Record<string, { w: number; growth: number }> = {
  US: { w: 0.2, growth: 0.15 },
  CN: { w: 0.3, growth: -0.12 },
  JP: { w: 0.1, growth: 0.05 },
  HK: { w: 0.06, growth: 0.03 },
  TW: { w: 0.02, growth: 0.04 },
  VN: { w: 0.03, growth: 0.1 },
  GB: { w: 0.02, growth: 0.3 },
  RU: { w: 0.04, growth: 0.02 },
  AE: { w: 0.02, growth: 0.12 },
  NL: { w: 0.015, growth: 0.2 },
  PL: { w: 0.015, growth: 0.25 },
  DE: { w: 0.01, growth: 0.1 },
};
/** Everyone else: a small hash-derived weight. Tajikistan and Turkmenistan
 *  are pinned tiny so the small-base guard has something to guard. */
function partnerProfile(p: string): { w: number; growth: number } {
  if (MAJOR[p]) return MAJOR[p];
  if (p === "TJ" || p === "TM") return { w: 0.00005, growth: 0.05 };
  return { w: 0.001 + 0.006 * rand(`w:${p}`), growth: -0.05 + 0.25 * rand(`g:${p}`) };
}
const ROW_WEIGHT = 0.15;

/** Synthetic line weights within the basket. */
function codeWeight(hs10: string): number {
  if (hs10 === "3304991000") return 0.4;
  if (hs10 === "3304999000") return 0.22;
  if (hs10 === "3304992000") return 0.07;
  if (hs10 === "3307904000") return 0.05;
  if (hs10 === "3401300000") return 0.04;
  if (hs10 === "3304109000") return 0.04;
  if (hs10 === DEVICE_LINE.hs10) return 0.015;
  return 0.004 + 0.01 * rand(`c:${hs10}`);
}

const SEASON = [0.92, 0.84, 1.02, 1.0, 1.03, 1.01, 0.98, 1.0, 0.97, 1.02, 1.06, 1.12];
/** Synthetic scale: roughly a $1bn month at the start of the window. */
const WORLD_MONTH_USD = 1_000_000_000;
const MASK_SPLIT: Period = "2019-10";

function cellValue(partner: string, hs10: string, period: Period, start: Period): number {
  const prof = partner === "ROW" ? { w: ROW_WEIGHT, growth: 0.18 } : partnerProfile(partner);
  const years = (periodYear(period) - periodYear(start)) + (periodMonth(period) - periodMonth(start)) / 12;
  const trend = Math.pow(1 + prof.growth, years);
  const noise = 0.94 + 0.12 * rand(`n:${partner}:${hs10}:${period}`);
  return WORLD_MONTH_USD * prof.w * codeWeight(hs10) * trend * SEASON[periodMonth(period) - 1] * noise;
}

function unitPrice(hs10: string): number {
  return 12 + 30 * rand(`u:${hs10}`);
}

export interface SyntheticOptions {
  /** Newest month in the fixture. */
  through: Period;
  months?: number;
}

/**
 * A member left unread for one month three months before the fixture's end —
 * an older hole, so the board month is still the newest (a destination with a
 * month not read is a blank there, as on the live board) — and the revised cell.
 */
export const SYNTHETIC_UNREAD = { partner: "MY", monthsBack: 3 } as const;
export const SYNTHETIC_REVISION = { partner: "US", hs10: "3304991000", monthsBack: 2, factor: 0.96 } as const;
/** A small cell revised −20% (first = 1.25 × latest): a change of about $0.3mn, under the R mark's size bar. */
export const SYNTHETIC_SMALL_REVISION = { partner: "TW", hs10: "3307904000", monthsBack: 2, factor: 1.25 } as const;

/**
 * Every (partner, line, month) cell the fixture holds, WORLD included — the
 * same shape the store serves, so it runs through the same fold.
 */
export function syntheticTradeCells(o: SyntheticOptions): TradeCell[] {
  const months = o.months ?? 84;
  const start = addMonths(o.through, -(months - 1));
  const periods = periodRange(start, o.through);
  const revisedAt = addMonths(o.through, -SYNTHETIC_REVISION.monthsBack);
  const smallAt = addMonths(o.through, -SYNTHETIC_SMALL_REVISION.monthsBack);
  const unreadAt = addMonths(o.through, -SYNTHETIC_UNREAD.monthsBack);
  const out: TradeCell[] = [];
  for (const period of periods) {
    for (const hs10 of ALL_TRADE_CODES) {
      if (!lineExists(hs10, period)) continue;
      let worldValue = 0;
      let worldFirst = 0;
      let worldQty = 0;
      const partnerValue = (p: string) => {
        let v = cellValue(p, hs10, period, start);
        // Before the split, the masks were inside 3307909000.
        if (hs10 === "3307909000" && period < MASK_SPLIT) v += cellValue(p, "3307904000", period, start);
        return Math.round(v);
      };
      for (const partner of [...NAMED_PARTNERS, "ROW"]) {
        const value = partnerValue(partner);
        const qty = Math.round(value / unitPrice(hs10));
        const rev = [SYNTHETIC_REVISION, SYNTHETIC_SMALL_REVISION].find((r) => partner === r.partner && hs10 === r.hs10 && period === (r === SYNTHETIC_REVISION ? revisedAt : smallAt));
        const first = rev ? Math.round(value * rev.factor) : value;
        worldValue += value;
        worldFirst += first;
        worldQty += qty;
        if (partner === "ROW") continue;
        if (partner === SYNTHETIC_UNREAD.partner && period === unreadAt) continue;
        out.push({ partner, hs10, period, value, qty, first, vintages: rev ? 2 : 1 });
      }
      out.push({ partner: WORLD, hs10, period, value: worldValue, qty: worldQty, first: worldFirst, vintages: worldFirst === worldValue ? 1 : 2 });
    }
  }
  return out;
}

/** One synthetic "ok" run, dated the month's release. */
export function syntheticRuns(through: Period): TradeRunRow[] {
  return [
    {
      ranAt: `${addMonths(through, 1)}-15T01:10:00.000Z`,
      status: "ok",
      expectedPeriod: through,
      newestPeriod: through,
      requested: 0,
      ok: 0,
      failed: 0,
      failedKeys: [],
      inserted: 0,
      note: "synthetic fixture",
    },
  ];
}
