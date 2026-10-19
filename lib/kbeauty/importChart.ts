import { IMPORT_MARKETS, behindText, inText, listJoin, monthPos, ordinal, pctText, ppText, printedPct, printedPp, shortMonthYear, type ImportMarketView, type ImportPoint } from "./importShare";
import { makePeriod, monthLabel, periodYear } from "./tradePeriods";
import { niceTicks, spreadLabels } from "./tradeView";

/**
 * The geometry of one market's small chart on the Korea's share view —
 * pure, so the true time axis and the 375px layout are pinned by tests, and the
 * component only draws what this returns.
 *
 *  · A TRUE TIME AXIS. Every point sits at the END of its twelve months: a
 *    calendar year at the end of December, a 12-month window at the end of its
 *    last month. So the window to Aug 2025 sits two-thirds of the way from the
 *    2024 point to the 2025 point, where it belongs, and the hollow dots show
 *    the change the text states.
 *  · LINES: Korea in the foreground; the two largest other origins of the
 *    latest window in grey, fixed for the whole chart — the first solid, the
 *    second dashed (OTHER_DASH), so two grey lines that cross can still be
 *    told apart without a country colour. A line never crosses a declared
 *    break (`segment`). Korea's rank counts every origin, so in a year where
 *    an undrawn origin was ahead of it, the readout and the rank's tooltip
 *    name it, and the key says how the grey lines were chosen (`othersKey`).
 *  · END LABELS at the latest window, nudged apart (spreadLabels), each after
 *    a short sample of its line — the name sits on the line it names, with no
 *    legend.
 *  · YEAR LABELS BY CALENDAR YEAR: every `every` years back from the newest
 *    drawn, each at its year's true place — so a year the fold leaves out (a
 *    month withheld: Australia's 2017) keeps its label over an empty slot,
 *    with no point and no rank, and the labels stay evenly stepped across the
 *    gap rather than jumping it.
 *  · THE RANK TRAIL under the axis: Korea's rank under each labelled year
 *    (every year where they all fit; on a phone, the years the axis labels),
 *    then the latest window's after a bar, beside its dot in the right margin
 *    with the end labels — ordinals ("3rd") where they fit, digits where they
 *    would touch each other or the bar. The hover readout gives every year's
 *    rank. Where even digits would touch the bar, or the window's month
 *    ("Jan 27") the last year's label — a January window — they are left
 *    out: the block's text names the window and its rank.
 *  · NO CHART WITHOUT A COMPLETE YEAR (fact only). The chart is the calendar
 *    years with the windows placed among them; a market whose bank holds no
 *    whole calendar year yet (a backfill not complete) has only its latest
 *    window — one dot on an axis with no span — so it has no chart at all
 *    (`hasImportChart`), and its block is the text. The axis starts at the
 *    oldest point drawn, so a year-earlier window older than the first
 *    complete year sits on the plot, never left of it.
 */

export const CHART_PLOT_H = 132;
const TOP = 10;
const PADL = 36;
/** The rank row's "rank" key: four letters of the 9px monospace. */
const RANK_KEY_W = 4 * 5.5;
/** The end labels' line samples start this far right of the latest window. */
const END_GAP = 8;
/** An end label's line sample, and the gap before its text. */
const SWATCH_W = 10;
const SWATCH_GAP = 3;
/** The second other origin's dash — its line and its end label's sample. */
export const OTHER_DASH = "3 2";
/** Approximate advance of the 10px monospace digits and letters the axis uses. */
const CHAR_W = 6.1;
/** Least gap between two labels in a row. */
const LABEL_GAP = 4;
/** 16, not 14: the 0% tick's label sits just above the first year's, and needs the room. */
const YEAR_ROW = TOP + CHART_PLOT_H + 16;
const RANK_ROW = YEAR_ROW + 15;
export const CHART_H = RANK_ROW + 6;

export interface ChartPointGeo {
  kind: "year" | "window";
  point: ImportPoint;
  x: number;
}

export interface ChartLayout {
  w: number;
  h: number;
  padL: number;
  plotR: number;
  top: number;
  bottom: number;
  ticks: { y: number; text: string }[];
  /** Korea's path and each other's, in `view.others` order. */
  korea: string;
  others: string[];
  /** Years drawn, then the windows (prior when like for like, then latest). */
  points: ChartPointGeo[];
  y: (share: number) => number;
  /**
   * Centred under each labelled year. `undrawn` (present only then) for a year inside the run that has no point — the fold
   * left it out — whose label sits over an empty slot, with no rank under it; a chart with no such year is laid out exactly
   * as before.
   */
  yearLabels: { x: number; text: string; undrawn?: true }[];
  /**
   * The latest window's month ("Aug 26"), left-aligned in the right margin beside its dot; null when it is a calendar
   * year, or when it would come within LABEL_GAP of the last year's label (a January window) — the figure line and the
   * key under the chart name it.
   */
  windowLabel: { x: number; text: string } | null;
  /** Korea's rank under each labelled year, centred under its point. */
  rankLabels: { x: number; text: string; title: string }[];
  /**
   * The latest window's rank after a bar, left-aligned in the right margin; null when the window is a calendar year,
   * or when even the last year's rank in digits would touch the bar (a January window on a narrow chart).
   */
  windowRank: { x: number; barX: number; text: string; title: string } | null;
  /** Where the row's "rank" key ends (text-anchor end), clear of the first label. */
  rankKeyX: number;
  rankRow: number;
  yearRow: number;
  /** `x` is where the text starts; the line sample runs from `swatchX` to `x - SWATCH_GAP`. */
  endLabels: { y: number; x: number; swatchX: number; swatchW: number; text: string; tone: "korea" | "a" | "b" }[];
  /** Hover zones, left to right: each point's band. */
  zones: { from: number; to: number; i: number }[];
  /** The zones' height: the plot and the year row, stopping above the rank row so each rank's tooltip (joint with whom) can be reached. */
  zoneH: number;
}

const labelW = (s: string) => s.length * CHAR_W;

/** True when labels centred at `xs` with these texts would touch. */
function crowded(xs: number[], texts: string[]): boolean {
  for (let k = 1; k < xs.length; k++) if (xs[k] - xs[k - 1] < (labelW(texts[k]) + labelW(texts[k - 1])) / 2 + LABEL_GAP) return true;
  return false;
}

export function rankText(p: ImportPoint, short: boolean): string {
  const n = short ? String(p.rank.n) : ordinal(p.rank.n);
  return p.rank.joint.length ? `=${n}` : n;
}

/** A chart needs at least one complete calendar year; until then the block is its text alone. */
export function hasImportChart(view: ImportMarketView): boolean {
  return view.years.length > 0;
}

/** The chart's geometry, or null when there is no chart to draw (`hasImportChart`). */
export function importChartLayout(view: ImportMarketView, w: number): ChartLayout | null {
  if (!hasImportChart(view)) return null;
  // End labels at the latest window: Korea, then the two others. The right
  // margin is exactly as wide as the longest of them needs.
  const series = [
    { tone: "korea" as const, name: "Korea", v: view.latest.korea },
    ...view.others.map((o, k) => ({ tone: (k === 0 ? "a" : "b") as "a" | "b", name: o.name, v: view.latest.others[k] })),
  ].map((s) => ({ ...s, text: `${s.name} ${printedPct(s.v).toFixed(1)}` }));
  const padR = END_GAP + SWATCH_W + SWATCH_GAP + Math.max(...series.map((s) => labelW(s.text))) + 2;
  // The left margin holds the "rank" key before the first year's rank: wider only when that rank is ("10th", "=11th") —
  // a first rank of three characters ("3rd") fits the usual 36px, so such a chart is laid out exactly as before.
  const padL = view.years.length ? Math.max(PADL, RANK_KEY_W + LABEL_GAP + labelW(rankText(view.years[0], false)) / 2) : PADL;
  const plotR = Math.max(padL + 40, w - padR);
  const years = view.years;
  const windows = [view.prior, view.latest].filter((p): p is ImportPoint => p != null);
  // From the oldest point drawn — a year-earlier window can be older than the first complete year.
  const t0 = Math.min(...[...years, ...windows].map((p) => monthPos(p.end)));
  const t1 = monthPos(view.latest.end);
  const span = Math.max(1, t1 - t0);
  const x = (pos: number) => padL + ((pos - t0) / span) * (plotR - padL);

  const values = [...years, ...windows].flatMap((p) => [p.korea, ...p.others]);
  const tickVals = niceTicks(Math.max(0.05, ...values));
  const yMax = tickVals[tickVals.length - 1];
  const bottom = TOP + CHART_PLOT_H;
  const y = (v: number) => TOP + CHART_PLOT_H * (1 - v / yMax);

  const path = (get: (p: ImportPoint) => number) => {
    let d = "";
    let prev: ImportPoint | null = null;
    for (const p of years) {
      const pen = prev != null && prev.segment === p.segment && monthPos(p.end) - monthPos(prev.end) === 12;
      d += `${pen ? "L" : "M"}${x(monthPos(p.end)).toFixed(1)},${y(get(p)).toFixed(1)}`;
      prev = p;
    }
    return d;
  };

  const points: ChartPointGeo[] = [
    ...years.map((p) => ({ kind: "year" as const, point: p, x: x(monthPos(p.end)) })),
    ...windows.map((p) => ({ kind: "window" as const, point: p, x: x(monthPos(p.end)) })),
  ];

  // Year labels: the latest year always, then back in steps of calendar years wide enough to read — by year, not by
  // drawn point, so a year left out keeps its place (and its label) and the steps never jump a gap.
  const yearPx = (12 / span) * (plotR - padL);
  const every = Math.max(1, Math.ceil((labelW("2020") + 8) / yearPx));
  const drawnYear = new Map(years.map((p) => [periodYear(p.end), p]));
  const firstYear = periodYear(years[0].end);
  const steps: { p: ImportPoint | null; year: number; x: number }[] = [];
  for (let yr = periodYear(years[years.length - 1].end); yr >= firstYear; yr -= every) steps.unshift({ p: drawnYear.get(yr) ?? null, year: yr, x: x(monthPos(makePeriod(yr, 12))) });
  const yearLabels = steps.map(({ p, year, x }) => (p ? { x, text: p.label } : { x, text: String(year), undrawn: true as const }));
  // The rank trail is the drawn years' only: a year left out has no rank.
  const labelled = steps.filter((l): l is { p: ImportPoint; year: number; x: number } => l.p != null);
  // The latest window sits at the right edge of the plot; its month and its
  // rank go in the right margin beside it, left-aligned, where the end labels
  // are; the rank's bar sits halfway. Each keeps LABEL_GAP from the last
  // year's label in its row, as two labels in a row do. In the first months
  // after a December the window is only a few pixels right of the last year
  // (a January window on every chart; later months on a long axis or a
  // phone), and what would touch is left out — the block's figure and rank
  // lines name the window and its rank, and the key under the chart says where
  // it sits.
  const wx = x(t1);
  const latestIsYear = years.some((p) => p.end === view.latest.end);
  const lastYear = yearLabels[yearLabels.length - 1];
  const monthFits = wx + END_GAP - (lastYear.x + labelW(lastYear.text) / 2) >= LABEL_GAP;
  const windowLabel = latestIsYear || !monthFits ? null : { x: wx + END_GAP, text: shortMonthYear(view.latest.end) };

  // The rank trail: under each labelled year — ordinals where they fit, digits where they would touch: each other, or
  // the bar before the window's rank. The bar is a thin stroke at barX, so the last year's rank must end LABEL_GAP
  // before it — over a long run (the US's ~200 months) the months after the last December squeeze to a few pixels.
  // Where even the last year's digits would touch the bar, the window's rank and its bar are left out, and the row is
  // the years' ranks alone.
  const rankTitle = (p: ImportPoint) =>
    `${p.label}: Korea ${ordinal(p.rank.n)}${p.rank.joint.length ? ` (joint with ${listJoin(p.rank.joint.map(inText))})` : ""}${p.rank.ahead.length ? `, ${behindText(p.rank)}` : ""}`;
  const barX = wx + END_GAP / 2;
  const last = labelled[labelled.length - 1];
  const clearOfBar = (short: boolean) => last.x + labelW(rankText(last.p, short)) / 2 + LABEL_GAP <= barX;
  const rankFits = !latestIsYear && clearOfBar(true);
  const short = (rankFits && !clearOfBar(false)) || crowded(labelled.map((l) => l.x), labelled.map((l) => rankText(l.p, false)));
  const rankLabels = labelled.map(({ p, x }) => ({ x, text: rankText(p, short), title: rankTitle(p) }));
  const windowRank = rankFits ? { x: wx + END_GAP, barX, text: rankText(view.latest, short), title: rankTitle(view.latest) } : null;

  const ly = spreadLabels(series.map((s) => y(s.v)), 12, TOP + 4, bottom);
  const endLabels = series.map((s, k) => ({ x: wx + END_GAP + SWATCH_W + SWATCH_GAP, swatchX: wx + END_GAP, swatchW: SWATCH_W, y: ly[k], text: s.text, tone: s.tone }));

  // Hover zones: each point's band, split halfway to its neighbours.
  const order = points.map((p, i) => ({ x: p.x, i })).sort((a, b) => a.x - b.x || a.i - b.i);
  const zones = order.map((o, k) => ({
    i: o.i,
    from: k === 0 ? padL - 8 : (order[k - 1].x + o.x) / 2,
    to: k === order.length - 1 ? Math.min(w, wx + END_GAP) : (o.x + order[k + 1].x) / 2,
  }));

  return {
    w,
    h: CHART_H,
    padL,
    plotR,
    top: TOP,
    bottom,
    ticks: tickVals.map((t) => ({ y: y(t), text: `${Math.round(t * 100)}%` })),
    korea: path((p) => p.korea),
    others: view.others.map((_, k) => path((p) => p.others[k])),
    points,
    y,
    yearLabels,
    windowLabel,
    rankLabels,
    windowRank,
    rankKeyX: (rankLabels[0]?.x ?? padL) - labelW(rankLabels[0]?.text ?? "") / 2 - LABEL_GAP,
    rankRow: RANK_ROW,
    yearRow: YEAR_ROW,
    endLabels,
    zones,
    // The rank row's 10px digits rise about 8px above their baseline.
    zoneH: RANK_ROW - 10,
  };
}

/**
 * The chart's accessible name, with the importer's own words for its imports —
 * "Korea's share of Japan's make-up and skin-care imports by calendar year, …"
 * — and how to read it from the keyboard, as the board's other charts say.
 * Never throws on a market this code does not declare (main's did, on
 * Australia's block — importWire): its words are then the figure line's own,
 * which the answer carries ("15.3% of Australia's … imports · 12 months to …").
 */
export function chartLabel(view: ImportMarketView): string {
  const figureOf = IMPORT_MARKETS.find((d) => d.reporter === view.reporter)?.figureOf ?? view.text.figure.slice(pctText(view.latest.korea).length + 1).split(" · ")[0];
  return `Korea's share ${figureOf} by calendar year, and the latest 12 months. Use the arrow keys to read each year and window.`;
}

/**
 * The point an arrow key moves to from point `at`: its neighbour to the left
 * or right ON THE AXIS — the zones' order, so a window comes where it sits
 * among the years — stopping at either end, as the board's other charts do.
 * The live readout then reads it, rank and the origins ahead included.
 */
export function stepPoint(geo: ChartLayout, at: number, dir: -1 | 1): number {
  const k = geo.zones.findIndex((z) => z.i === at);
  return geo.zones[Math.min(geo.zones.length - 1, Math.max(0, k + dir))].i;
}

/** The key to the hollow dots, under the chart: "12 months to Aug 2025 and to Aug 2026, each at its last month". */
export function windowKey(view: ImportMarketView): string {
  return view.prior
    ? `12 months to ${monthLabel(view.prior.end)} and to ${monthLabel(view.latest.end)}, each at its last month`
    : `12 months to ${monthLabel(view.latest.end)}, at its last month`;
}

/**
 * The key to the grey lines, under the chart: how they were chosen, and that
 * Korea's rank is not among them alone. Null when no other origin is drawn.
 */
export function othersKey(view: ImportMarketView): string | null {
  if (!view.others.length) return null;
  const which = view.others.length === 1 ? "Grey line: the largest other origin" : "Grey lines: the two largest other origins";
  return `${which} in the latest 12 months, the same in every year; Korea's rank counts every origin.`;
}

/**
 * The points Korea gained on the year before, for a calendar year: "+2.6pp on
 * 2024" · "unchanged on 2024" — the difference of the two PRINTED shares, as
 * the block's change is. Only where the year before is drawn in the same
 * like-for-like segment; null otherwise, and for a 12-month window (the block's
 * change line states the latest one's).
 */
export function gainedOnYearBefore(view: ImportMarketView, p: ImportPoint): string | null {
  if (!view.years.includes(p)) return null;
  const before = view.years.find((y) => periodYear(y.end) === periodYear(p.end) - 1 && y.segment === p.segment);
  if (!before) return null;
  const pp = printedPp(before.korea, p.korea);
  return pp === 0 ? `unchanged on ${before.label}` : `${ppText(pp)} on ${before.label}`;
}

/**
 * The hover readout: the drawn series and Korea's rank, with the origins ahead
 * of it named — they need not be drawn — and, for a calendar year, the points
 * gained on the year before: "2015 · Korea 7.6% (3rd, behind France and the
 * US) · France 33.3% · China 7.2%" · "2025 · Korea 42.9% (1st) · +2.6pp on
 * 2024 · France 23.7% · China 7.6%". Year by year, never an average, so the
 * reader sees when the gain happened.
 */
export function readout(view: ImportMarketView, p: ImportPoint): string {
  const rank = `${p.rank.joint.length ? "joint " : ""}${ordinal(p.rank.n)}${p.rank.ahead.length ? `, ${behindText(p.rank)}` : ""}`;
  const gained = gainedOnYearBefore(view, p);
  return [p.label, `Korea ${pctText(p.korea)} (${rank})`, ...(gained ? [gained] : []), ...view.others.map((o, k) => `${o.name} ${pctText(p.others[k])}`)].join(" · ");
}

/**
 * Every readout the chart can show, one per point, in `points` order. The
 * component stacks them, invisible, in the live readout's own grid cell, so
 * the line is as tall as the tallest of them at the current width — measured
 * by the browser, not guessed in lines — and hovering never moves the chart,
 * however long a rank clause grows.
 */
export function readouts(view: ImportMarketView): string[] {
  return [...view.years, ...[view.prior, view.latest].filter((p): p is ImportPoint => p != null)].map((p) => readout(view, p));
}
