import { compare, europeSeries, gridWindow, lastShown, type BasisCube, type CellSeries, type Comparison, type DestinationInfo, type EuropeCube, type GridWindow } from "./trade";
import type { BasisKey } from "./tradeCodes";
import { periodMonth, type Period } from "./tradePeriods";
import type { SeriesKey } from "./tradeRegions";

/**
 * Year to date and Europe by country — pure folds over the payload, read in
 * the Exports tab. Every figure is a sum of the monthly rows, like the rest
 * of the tab: a window is shown only when every month in it was read, and a
 * change follows `compare`'s rules (small base, definition change).
 *
 * CONTRIBUTION is a destination's change in dollars over the window, as
 * percentage points of the parent's prior-year total: the rows add up to the
 * parent's own growth (World's YoY, or the EU-27's), so it says who added the
 * growth rather than who grew fastest from a small base.
 */

/** Months summed into one series: a month is shown only when every part has it. */
export function sumSeries(parts: CellSeries[]): CellSeries {
  const n = parts[0]?.value.length ?? 0;
  const out: CellSeries = { value: Array(n).fill(null), kg: Array(n).fill(null) };
  const breaks = [...new Set(parts.flatMap((p) => p.breaks ?? []))].sort();
  if (breaks.length) out.breaks = breaks;
  for (let i = 0; i < n; i++) {
    let v = 0;
    let k = 0;
    let ok = parts.length > 0;
    for (const p of parts) {
      if (p.value[i] == null) {
        ok = false;
        break;
      }
      v += p.value[i]!;
      k += p.kg[i] ?? 0;
    }
    if (ok) {
      out.value[i] = v;
      out.kg[i] = k;
    }
  }
  return out;
}

/** Percentage points of the parent's prior total; null unless both windows are complete and comparable. */
export function contributionPp(c: Comparison, parent: Comparison): number | null {
  if (c.value == null || c.prior == null || c.broken || parent.broken || parent.prior == null || parent.prior <= 0) return null;
  return ((c.value - c.prior) / parent.prior) * 100;
}

/** Share of the parent in the window; null unless both are complete. */
export function shareOf(c: Comparison, parent: Comparison): number | null {
  return c.value != null && parent.value != null && parent.value > 0 ? c.value / parent.value : null;
}

/** The year-to-date window ending at the newest month World shows. */
export function ytdWindow(world: CellSeries, periods: Period[]): GridWindow | null {
  return gridWindow(world, periods, "ytd");
}

// ─── Year to date by destination ────────────────────────────────────────────

export interface YtdRow {
  key: SeriesKey;
  label: string;
  ytd: Comparison;
  share: number | null;
  /** Change in share of World against the same months a year earlier, in pp. */
  sharePp: number | null;
  contribution: number | null;
}

export interface YtdTable {
  window: GridWindow;
  world: YtdRow;
  /** Every destination but World, largest YTD value first; Rest of world last. */
  rows: YtdRow[];
}

export function ytdTable(cube: BasisCube, periods: Period[], destinations: DestinationInfo[]): YtdTable | null {
  const worldS = cube.series.WORLD.total!;
  const w = ytdWindow(worldS, periods);
  if (!w) return null;
  const world = compare(worldS, periods, w.end, w.len, 12);
  const row = (d: DestinationInfo): YtdRow => {
    const c = compare(cube.series[d.key].total!, periods, w.end, w.len, 12);
    const share = shareOf(c, world);
    const priorShare = c.prior != null && world.prior != null && world.prior > 0 ? c.prior / world.prior : null;
    return {
      key: d.key,
      label: d.label,
      ytd: c,
      share,
      sharePp: share != null && priorShare != null && !c.broken ? (share - priorShare) * 100 : null,
      contribution: contributionPp(c, world),
    };
  };
  const rows = destinations.filter((d) => d.key !== "WORLD" && d.key !== "ROW").map(row);
  rows.sort((a, b) => (b.ytd.value ?? -1) - (a.ytd.value ?? -1));
  const rest = destinations.find((d) => d.key === "ROW");
  if (rest) rows.push(row(rest));
  return { window: w, world: { ...row(destinations.find((d) => d.key === "WORLD")!), share: 1, sharePp: null }, rows };
}

/**
 * Cumulative Jan-to-month lines, one per year: a year's line stops at its
 * first month not shown, since a running total cannot step over a hole.
 */
export function cumulativeLines<T extends { values: (number | null)[] }>(lines: T[]): T[] {
  return lines.map((l) => {
    let run = 0;
    let open = true;
    return {
      ...l,
      values: l.values.map((v) => {
        if (!open || v == null) {
          open = false;
          return null;
        }
        run += v;
        return run;
      }),
    };
  });
}

// ─── Europe by country ──────────────────────────────────────────────────────

/** How many EU-27 members are listed one by one; the rest are summed into one row. */
export const EUROPE_TOP_N = 12;

export type EuropeRowKind = "country" | "other" | "eu" | "hubs" | "exHubs" | "outside";

export interface EuropeRow {
  key: string;
  label: string;
  kind: EuropeRowKind;
  hub: boolean;
  /** Members behind a summed row, for its tooltip. */
  members?: string[];
  series: CellSeries;
  month: Comparison;
  ytd: Comparison;
  /** Share of the EU-27's YTD — EU-27 rows only. */
  share: number | null;
  /** Contribution to the EU-27's YTD growth, pp — EU-27 rows only. */
  contribution: number | null;
}

export interface EuropeTable {
  /** Index of the newest month shown, and the YTD window ending there. */
  end: number;
  ytdLen: number;
  /** The top members by YTD value, then "Other EU" and the EU-27 total. */
  eu: EuropeRow[];
  /** The hubs together, and the EU-27 without them. */
  split: EuropeRow[];
  /** The European markets outside the EU, largest YTD first. */
  outside: EuropeRow[];
}

export function europeTable(europe: EuropeCube, basis: BasisKey, eu27: CellSeries, periods: Period[], topN = EUROPE_TOP_N): EuropeTable | null {
  const end = lastShown(eu27);
  if (end < 0) return null;
  const ytdLen = periodMonth(periods[end]);
  const byIso = (iso2: string) => europeSeries(europe, basis, iso2);
  const euTotal = { month: compare(eu27, periods, end, 1, 12), ytd: compare(eu27, periods, end, ytdLen, 12) };
  const make = (key: string, label: string, kind: EuropeRowKind, s: CellSeries, extra: Partial<EuropeRow> = {}): EuropeRow => {
    const month = compare(s, periods, end, 1, 12);
    const ytd = compare(s, periods, end, ytdLen, 12);
    const inEu = kind !== "outside";
    return {
      key,
      label,
      kind,
      hub: false,
      series: s,
      month,
      ytd,
      share: inEu ? shareOf(ytd, euTotal.ytd) : null,
      contribution: inEu ? contributionPp(ytd, euTotal.ytd) : null,
      ...extra,
    };
  };

  const members = europe.countries.filter((c) => c.eu);
  const ranked = members
    .map((c) => make(c.iso2, c.name, "country", byIso(c.iso2), { hub: c.hub }))
    .sort((a, b) => (b.ytd.value ?? -1) - (a.ytd.value ?? -1));
  const top = ranked.slice(0, topN);
  const rest = ranked.slice(topN);
  const eu: EuropeRow[] = [...top];
  if (rest.length) {
    eu.push(make("OTHER_EU", `Other EU (${rest.length})`, "other", sumSeries(rest.map((r) => r.series)), { members: rest.map((r) => r.label) }));
  }
  eu.push(make("EU27", "EU-27", "eu", eu27));

  const hubs = members.filter((c) => c.hub);
  const others = members.filter((c) => !c.hub);
  const split: EuropeRow[] = hubs.length
    ? [
        make("HUBS", hubs.map((h) => h.name).join(" + "), "hubs", sumSeries(hubs.map((h) => byIso(h.iso2))), { members: hubs.map((h) => h.name) }),
        make("EX_HUBS", `EU-27 excluding ${hubs.map((h) => h.name).join(" and ")}`, "exHubs", sumSeries(others.map((c) => byIso(c.iso2))), { members: others.map((c) => c.name) }),
      ]
    : [];

  const outside = europe.countries
    .filter((c) => !c.eu)
    .map((c) => make(c.iso2, c.name, "outside", byIso(c.iso2)))
    .sort((a, b) => (b.ytd.value ?? -1) - (a.ytd.value ?? -1));

  return { end, ytdLen, eu, split, outside };
}
