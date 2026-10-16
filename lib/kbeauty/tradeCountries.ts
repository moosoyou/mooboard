import { compare, countrySeries, gridWindow, type BasisCube, type CellSeries, type Comparison, type CountryCube, type DestinationInfo, type GridWindow } from "./trade";
import type { BasisKey } from "./tradeCodes";
import { addMonths, periodMonth, type Period } from "./tradePeriods";
import { entriesOn, windowLetters } from "./tradeNotes";
import type { CountryMarket, SeriesKey } from "./tradeRegions";

/**
 * Year to date and By country — pure folds over the payload, read in
 * the Exports tab. Every figure is a sum of the monthly rows, like the rest
 * of the tab: a window is shown only when every month in it was read, and a
 * change follows `compare`'s rules (small base, definition change).
 *
 * CONTRIBUTION is a destination's change in dollars over the window, as
 * percentage points of the parent's prior-year total: the rows add up to the
 * parent's own growth (World's YoY, or a market's), so it says who added the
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

/**
 * The entries World's year-to-date totals hold, each with the figures every
 * row reads through World that it moves: a share of World (this year's
 * total), a share change (either year's) and a contribution (last year's,
 * its base). ExportsYtd says so once, under the table.
 */
export function ytdWorldReads<T extends { letter: string; period: Period; partner: string; lines: readonly string[] }>(entries: readonly T[], basis: BasisKey, end: Period, len: number): { e: T; read: string[] }[] {
  const world = entriesOn(entries, basis, "total", "WORLD");
  const now = windowLetters(world, end, len);
  const prior = windowLetters(world, addMonths(end, -12), len);
  return entries
    .map((e) => ({ e, read: [now.includes(e.letter) && "share of World", (now.includes(e.letter) || prior.includes(e.letter)) && "share change", prior.includes(e.letter) && "contribution"].filter((x): x is string => !!x) }))
    .filter((x) => x.read.length > 0);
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

/** How many named destinations the Overview's year to date gives as adding most. */
export const YTD_ADDED_MOST = 3;

/**
 * The Overview's "named destinations that added most": the named destinations
 * with the largest positive contributions to World's YTD growth, up to `n`,
 * largest first. Rest of world, a residual of many countries, is never one of
 * them — the Breadth rule (signalsText.residualBeside) — but `residual` gives
 * its row when it would rank among them: it added, and fewer than `n` are
 * named or its pp is at least the last one's as printed (to 0.1pp). Empty when
 * no named destination added.
 */
export function ytdAddedMost(t: YtdTable, n = YTD_ADDED_MOST): { top: YtdRow[]; residual: YtdRow | null } {
  const top = t.rows
    .filter((r) => r.key !== "ROW" && r.contribution != null && r.contribution > 0)
    .sort((a, b) => b.contribution! - a.contribution!)
    .slice(0, n);
  if (!top.length) return { top, residual: null };
  const r = t.rows.find((x) => x.key === "ROW");
  const tenths = (x: number) => Math.round(x * 10);
  const ranks = r?.contribution != null && r.contribution > 0 && (top.length < n || tenths(r.contribution) >= tenths(top[top.length - 1].contribution!));
  return { top, residual: ranks ? r! : null };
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

// ─── By country ─────────────────────────────────────────────────────────────

export type CountryRowKind = "country" | "other" | "group" | "hubs" | "exHubs" | "total";

export interface CountryRow {
  key: string;
  label: string;
  kind: CountryRowKind;
  hub: boolean;
  /** Members behind a summed row, for its tooltip. */
  members?: string[];
  series: CellSeries;
  month: Comparison;
  ytd: Comparison;
  /** Share of the market's YTD total; null on the total itself. */
  share: number | null;
  /** Contribution to the market total's YTD growth, pp; null on the total itself. */
  contribution: number | null;
}

export interface CountryTableGroup {
  key: string;
  label: string;
  /** Members one by one (the largest `topN`), then "Other …" when some are summed. */
  rows: CountryRow[];
  /** The group's own total — groups of more than one country. */
  total: CountryRow | null;
  /** The group split into its hubs and the rest (`CountryGroup.split`). */
  split: CountryRow[];
}

export interface CountryTable {
  market: CountryMarket;
  /** Index of the newest month on the board, and the YTD window ending there. */
  end: number;
  ytdLen: number;
  groups: CountryTableGroup[];
  total: CountryRow;
}

/**
 * One market's table at the board's newest month `end` (World's, so the
 * table never runs a month behind the rest of the tab: a country not read
 * for that month is blank there, and so is every sum it is in).
 */
export function countryTable(market: CountryMarket, cube: CountryCube, basis: BasisKey, periods: Period[], end: number): CountryTable | null {
  if (end < 0 || end >= periods.length) return null;
  const ytdLen = periodMonth(periods[end]);
  const name = new Map(cube.countries.map((c) => [c.iso2, c.name]));
  const series = (iso2: string) => countrySeries(cube, basis, iso2);
  const all = market.groups.flatMap((g) => g.members);
  const totalSeries = sumSeries(all.map(series));
  const totalYtd = compare(totalSeries, periods, end, ytdLen, 12);

  const make = (key: string, label: string, kind: CountryRowKind, s: CellSeries, extra: Partial<CountryRow> = {}): CountryRow => {
    const ytd = compare(s, periods, end, ytdLen, 12);
    const isTotal = kind === "total";
    return {
      key,
      label,
      kind,
      hub: false,
      series: s,
      month: compare(s, periods, end, 1, 12),
      ytd,
      share: isTotal ? null : shareOf(ytd, totalYtd),
      contribution: isTotal ? null : contributionPp(ytd, totalYtd),
      ...extra,
    };
  };

  const groups = market.groups.map((g): CountryTableGroup => {
    const ranked = g.members
      .map((iso2) => make(iso2, name.get(iso2) ?? iso2, "country", series(iso2), { hub: market.hubs.includes(iso2) }))
      .sort((a, b) => (b.ytd.value ?? -1) - (a.ytd.value ?? -1));
    const n = g.topN ?? ranked.length;
    const rows = ranked.slice(0, n);
    const rest = ranked.slice(n);
    if (rest.length) rows.push(make(`${g.key}_OTHER`, `Other ${g.label} (${rest.length})`, "other", sumSeries(rest.map((r) => r.series)), { members: rest.map((r) => r.label) }));
    const total = g.members.length > 1 ? make(g.key, g.label, "group", sumSeries(g.members.map(series)), { members: g.members.map((m) => name.get(m) ?? m) }) : null;
    const hubs = g.members.filter((m) => market.hubs.includes(m));
    const others = g.members.filter((m) => !market.hubs.includes(m));
    const hubNames = hubs.map((m) => name.get(m) ?? m);
    const split =
      g.split && hubs.length && others.length
        ? [
            make(`${g.key}_HUBS`, hubNames.join(" + "), "hubs", sumSeries(hubs.map(series)), { members: hubNames }),
            make(`${g.key}_EX_HUBS`, `${g.label} excluding ${hubNames.join(" and ")}`, "exHubs", sumSeries(others.map(series)), { members: others.map((m) => name.get(m) ?? m) }),
          ]
        : [];
    return { key: g.key, label: g.label, rows, total, split };
  });

  return { market, end, ytdLen, groups, total: make(market.key.toUpperCase(), market.totalLabel, "total", totalSeries, { members: all.map((m) => name.get(m) ?? m) }) };
}
