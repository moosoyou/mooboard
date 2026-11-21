import { COMPANY_DRIVERS as LIVE_DRIVERS } from "../companyDrivers";
import { buildCompaniesPayload, marketContext, spanKey, type CompaniesPayload } from "../companyFold";
import type { FxAverage } from "../fx";
import { calendarDates, type BackdropDay, type ContinuityBreak, type MarketCalendar, type OwnerHistory, type ShelfHistory } from "../history";
import type { ShelfMarketRead } from "../overview";
import type { BasisCube, CellSeries, DestinationInfo } from "../trade";
import { periodRange, periodYear, type Period } from "../tradePeriods";
import { REGIONS, type SeriesKey } from "../tradeRegions";
import { boardBefore3Q26, fxAt, syntheticCells } from "./companyFixtures";

/** Customs read through Aug 2026: the board as it stood then (before the 3Q26 re-transcription). */
const COMPANY_DRIVERS = boardBefore3Q26(LIVE_DRIVERS);

/**
 * Hand-built inputs for the Overview: an export cube whose every number is
 * round, and shelf histories whose every day is stated. Each test can then
 * name the figure it expects exactly.
 */

export const MONTH = 100_000_000;

/**
 * An all-cosmetics cube from Jan 2025 to `to`: every destination ships
 * MONTH a month in 2025 and MONTH × its factor in 2026. `unread` withholds a
 * destination from `unread[key]` onwards, with that member coverage.
 */
export function cube(
  factors: Partial<Record<SeriesKey, number>>,
  opts: { to?: Period; unread?: Partial<Record<SeriesKey, { from: Period; missing: [number, number] }>> } = {},
): { cube: BasisCube; periods: Period[]; destinations: DestinationInfo[] } {
  const periods = periodRange("2025-01", opts.to ?? "2026-08");
  const keys: SeriesKey[] = ["WORLD", ...REGIONS.map((r) => r.key), "ROW"];
  const series = {} as BasisCube["series"];
  for (const key of keys) {
    const f = factors[key] ?? 1;
    const u = opts.unread?.[key];
    const s: CellSeries = { value: [], kg: [] };
    periods.forEach((p, i) => {
      if (u && p >= u.from) {
        s.value.push(null);
        s.kg.push(null);
        (s.missing ??= {})[i] = u.missing;
        return;
      }
      const v = periodYear(p) >= 2026 ? MONTH * f : MONTH;
      s.value.push(v);
      s.kg.push(v / 10);
    });
    series[key] = { total: s };
  }
  const destinations: DestinationInfo[] = [
    { key: "WORLD", label: "World", members: [] },
    ...REGIONS.map((r) => ({ key: r.key, label: r.label, members: [] })),
    { key: "ROW", label: "Rest of world", members: [] },
  ];
  return { cube: { key: "all", label: "All cosmetics", note: "", inferred: false, buckets: [], series } as BasisCube, periods, destinations };
}

/** One backdrop day per date in [from, to], except `skip`, with `k` and `bare` from the callbacks. */
export function days(from: string, to: string, k: (d: string) => number, bare: (d: string) => number = () => 0, skip: (d: string) => boolean = () => false): BackdropDay[] {
  return calendarDates(from, to)
    .filter((d) => !skip(d))
    .map((d) => ({ date: d, k: k(d), kt: Math.floor(k(d) / 2), bare: bare(d), bareBest: bare(d) > 0 ? 100 - bare(d) + 1 : null, k30: 0, bare30: 0, top30Complete: true, owners: {} }));
}

/** The calendar a backdrop implies: its days observed, every other day of [from, to] unread. */
export function calendarOf(market: string, from: string, to: string, observed: BackdropDay[], breaks: ContinuityBreak[] = []): MarketCalendar {
  const seen = new Set(observed.map((d) => d.date));
  return {
    marketplace: market,
    days: calendarDates(from, to).map((date) => ({ date, state: seen.has(date) ? ("observed" as const) : ("unread" as const) })),
    observed: observed.map((d) => d.date),
    breaks,
  };
}

/** A ledger for the root node from per-market backdrops; `brands` puts listings on each market's latest day. */
export function ledger(
  from: string,
  to: string,
  markets: Record<string, { days: BackdropDay[]; breaks?: ContinuityBreak[]; brands?: string[] }>,
): ShelfHistory {
  const owners: OwnerHistory[] = [];
  const calendar: Record<string, MarketCalendar> = {};
  const backdrop: Record<string, BackdropDay[]> = {};
  for (const [m, x] of Object.entries(markets)) {
    calendar[m] = calendarOf(m, from, to, x.days, x.breaks);
    backdrop[m] = x.days;
    (x.brands ?? []).forEach((brand, i) => {
      owners.push({
        id: `${m}-${i}`,
        name: brand,
        listed: false,
        expression: "none_private",
        brands: [brand],
        markets: {
          [m]: {
            listings: [{ brand, onLatest: true }, { brand, onLatest: false }],
          } as unknown as OwnerHistory["markets"][string],
        },
      });
    });
  }
  return {
    node: "beauty",
    window: { first: from, last: to, dates: calendarDates(from, to) },
    markets: Object.keys(markets).sort(),
    calendar,
    backdrop,
    owners,
    marketEvents: [],
    blindByBand: { "1-30": 0, "31-50": 0, "51-80": 0, "81-100": 0 },
    attributedSlotDays: 0,
    totalSlotDays: 0,
  };
}

/** A shelf market read with only what the templates and the cross-check look at. */
export function shelfRead(market: string, label: string, k: number | null, delta: number | null, over: Partial<ShelfMarketRead> = {}): ShelfMarketRead {
  const win = { from: "", to: "", days: 7, k: null, bare: null };
  return {
    market,
    label,
    latest: k == null ? null : { date: "2026-10-01", k, kt: 0, bare: 2 },
    coverage: { read: 60, span: 68, low: false },
    lagDays: 0,
    change: delta == null ? { delta: null, why: "bare", detail: "untitled slots 1.0 → 6.0 a day, so the floor moved on its own", caution: true, now: win, then: win } : { delta, why: null, detail: null, caution: false, now: win, then: win },
    turnovers: { dates: [], after: null },
    brands: ["a", "b"],
    ...over,
  };
}

const SPANS = [...new Map(COMPANY_DRIVERS.flatMap((d) => [d.current, d.prior]).map((s) => [spanKey(s), s])).values()];
const GROWTH = { region: { US: 1.3, EU27: 1.2, JP: 1.1, ROW: 1.25 } } as const;

/** The 14 declared companies through the real fold, on the synthetic customs cells. */
export function companiesPayload(opts: { skip?: Parameters<typeof syntheticCells>[3]; fxRate?: number | null; noExports?: boolean } = {}): CompaniesPayload {
  const rate = opts.fxRate === undefined ? 1400 : opts.fxRate;
  const fx = new Map<string, FxAverage>(SPANS.map((s) => [spanKey(s), fxAt(rate, s, rate == null ? "HTTP 429" : undefined)]));
  const ctx = opts.noExports ? null : marketContext(syntheticCells("2025-01", "2026-08", GROWTH, opts.skip));
  return buildCompaniesPayload({
    now: new Date("2026-10-02T12:00:00Z"),
    drivers: COMPANY_DRIVERS,
    exports: ctx
      ? { ctx, source: "banked", banner: null, state: "current", message: "current", behind: false, readFailed: false }
      : { ctx: null, source: "unavailable", banner: null, state: "failed", message: "store down", behind: true, readFailed: true, unavailable: "store down" },
    fx,
    prices: { result: null, failed: [] },
  });
}

/** Germany unread for May 2026: every company with a line mapped to EU-27 is withheld. */
export const GERMANY_UNREAD = (partner: string, _hs: string, period: string) => partner === "DE" && period === "2026-05";
