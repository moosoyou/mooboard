import { BASES, type BasisKey } from "./tradeCodes";
import { entriesOn, windowLetters, type EntryMark } from "./tradeNotes";
import { UNWEIGHED_MAX, movementOf, perKg, windowSum, type BasisCube, type BucketOrTotal, type CellSeries, type Movement } from "./trade";
import { deltaOf, ppMovement, type Why } from "./tradeView";
import { REGION_KEYS, seriesLabel, type SeriesKey } from "./tradeRegions";
import { addMonths, type Period } from "./tradePeriods";
import { formatPp } from "./tradeFormat";

/**
 * Breadth, contributions and unit value — three readings of the Exports
 * fold's own series, for Release 2's "Breadth and concentration" and "Volume
 * and unit value" sections and the Overview's Exports line. Pure and
 * client-safe: a BasisCube in, small read models out. No new series, no
 * server change, no per-country grain: every number is a window sum the fold
 * already serves, under the fold's own guards (`deltaOf`).
 *
 * THREE QUESTIONS, THREE RULES.
 *  · Is the upswing broad? Count the destination blocs whose 3-month YoY is up
 *    (above +1%, the fold's flat band), out of those READ in full, comparable
 *    and above the small-base bar. An unread bloc is never counted as falling:
 *    it leaves the denominator and is named. Blocs, never countries — hubs
 *    (the Netherlands, Poland, the UAE, Singapore, Hong Kong) forward goods
 *    elsewhere, so a country count would count routes.
 *  · Who added it? Each read bloc's change in pp of World's prior window, plus
 *    ONE residual slot (World − Σ read blocs), so the bars add up to World's
 *    growth exactly. Never sorted: the declared order is the grid's.
 *  · More kilograms or more dollars per kilogram? Only inside a bucket of one
 *    or two customs lines, where $/kg is not mostly product mix, and only
 *    where weight is reported for (almost) every dollar. The identity
 *    (1 + value) = (1 + kg)(1 + $/kg) is exact and is the only decomposition.
 *
 * No score, no ranking beyond "the named destination contributing most" (never
 * Rest of world, which the count compares too, so never "the largest"), no adjective.
 */

// ─── Slots ──────────────────────────────────────────────────────────────────

/**
 * The twelve slots breadth counts: the eleven declared blocs, then Rest of
 * world — the grid's own order (World first is the grid's header row, not a
 * slot).
 */
export const BLOCK_SLOTS: SeriesKey[] = [...REGION_KEYS, "ROW"];

/**
 * The slots as one string, stored with a remembered count (overview.ts
 * OverviewSnapshot.breadth.k): two counts are compared only over the same
 * slots, so a destination joining (Australia) — which also moves
 * Rest of world — never reads as a change in how many rose.
 */
export const BLOCK_SLOTS_KEY = BLOCK_SLOTS.join(",");

/** Breadth reads 3-month windows against the same three months a year earlier. */
export const BREADTH_WINDOW = 3;

/** Below this many readable slots (read, comparable, small base included) a
 *  month has no breadth reading: it is a gap in the count, and no sentence reads it. */
export const MIN_READABLE_SLOTS = 6;

/**
 * Up, down or flat on the fold's ±1% band (movementOf), with floating-point
 * noise rounded away first: a change of exactly +1.0% — 1.01 in a ratio, which
 * a double stores a hair above — is flat, as the band says, not up.
 */
export function directionOf(pct: number | null): Movement | null {
  if (pct == null || !Number.isFinite(pct)) return null;
  return movementOf(Math.round(pct * 1e10) / 1e10);
}

// ─── (a) Direction: how many blocs rose ─────────────────────────────────────

export type SlotClass = Movement | "small_base" | "unread" | "break" | "no_prior";

export interface SlotRead {
  key: SeriesKey;
  label: string;
  cls: SlotClass;
  /** 3-month YoY (fraction) when the slot has one. */
  pct: number | null;
  /** The two 3-month sums, USD. */
  value: number | null;
  prior: number | null;
  /** Worst member coverage in either window, when a member was unread. */
  missing?: [number, number];
}

export type BreadthState = "ok" | "world_unread" | "break" | "no_prior";

export interface BreadthMonth {
  period: Period;
  index: number;
  state: BreadthState;
  slots: SlotRead[];
  up: number;
  down: number;
  flat: number;
  /** The denominator: slots read in full, comparable and above the small-base bar. */
  of: number;
  /** Slots with a reading at all — the denominator plus small bases. */
  readable: number;
  /** Fewer than MIN_READABLE_SLOTS readable: the count prints, no sentence reads it. */
  thin: boolean;
  smallBase: SeriesKey[];
  unread: SeriesKey[];
  broken: SeriesKey[];
  world: { pct: number | null; why: Why | null };
}

function classOf(why: Why | null, pct: number | null): SlotClass {
  if (why === "break") return "break";
  if (why === "unread") return "unread";
  if (why === "small_base") return "small_base";
  if (why || pct == null) return "no_prior";
  return directionOf(pct)!;
}

function slotRead(cube: BasisCube, periods: Period[], key: SeriesKey, i: number, bucket: BucketOrTotal): SlotRead {
  const s = cube.series[key]?.[bucket];
  if (!s) return { key, label: seriesLabel(key), cls: "no_prior", pct: null, value: null, prior: null };
  const d = deltaOf(s, periods, i, BREADTH_WINDOW, 12, "usd");
  const cur = windowSum(s, i, BREADTH_WINDOW);
  const pr = windowSum(s, i - 12, BREADTH_WINDOW);
  const missing = cur.missing ?? pr.missing;
  return {
    key,
    label: seriesLabel(key),
    cls: classOf(d.why, d.pct),
    pct: d.pct,
    value: cur.value,
    prior: pr.value,
    ...(missing ? { missing } : {}),
  };
}

/**
 * Breadth at month `i`: every slot's class, and the count of those that rose
 * out of those read. When World itself is not read in full for either window
 * there is no breadth that month (a bloc's reading means nothing beside a
 * World total that is not there).
 */
export function breadthAt(cube: BasisCube, periods: Period[], i: number, bucket: BucketOrTotal = "total"): BreadthMonth {
  const world = cube.series.WORLD?.[bucket];
  const wd = world ? deltaOf(world, periods, i, BREADTH_WINDOW, 12, "usd") : { pct: null, why: "no_prior" as Why };
  const slots = BLOCK_SLOTS.map((k) => slotRead(cube, periods, k, i, bucket));
  const of = (c: SlotClass) => slots.filter((s) => s.cls === c).map((s) => s.key);
  const state: BreadthState = wd.why === "unread" ? "world_unread" : wd.why === "break" ? "break" : wd.why === "no_prior" || wd.why === "incomplete" ? "no_prior" : "ok";
  const up = of("up").length;
  const down = of("down").length;
  const flat = of("flat").length;
  const readable = up + down + flat + of("small_base").length;
  const ok = state === "ok";
  return {
    period: periods[i],
    index: i,
    state,
    slots,
    up: ok ? up : 0,
    down: ok ? down : 0,
    flat: ok ? flat : 0,
    of: ok ? up + down + flat : 0,
    readable: ok ? readable : 0,
    thin: !ok || readable < MIN_READABLE_SLOTS,
    smallBase: of("small_base"),
    unread: of("unread"),
    broken: of("break"),
    world: { pct: wd.pct, why: wd.why },
  };
}

/**
 * Breadth for every month that can have a 3-month YoY on the axis — from the
 * fifteenth month (three months plus a year), which on the bank from 2016-09
 * is Nov 2017. Months with no reading are returned with their state, never
 * dropped: the count chart draws them as gaps with a reason.
 */
export function breadthSeries(cube: BasisCube, periods: Period[], bucket: BucketOrTotal = "total"): BreadthMonth[] {
  const out: BreadthMonth[] = [];
  for (let i = BREADTH_WINDOW - 1 + 12; i < periods.length; i++) out.push(breadthAt(cube, periods, i, bucket));
  return out;
}

/**
 * A month has a breadth reading — a complete count — only when World is read
 * and comparable, every bloc is read, and enough slots are readable. A bloc
 * left out BY RULE (a small base, a definition change) leaves the
 * denominator, which the sentence names as "compared"; a bloc NOT READ makes
 * the count incomplete, so the month has none. Anything else is a gap.
 */
export function hasBreadthReading(m: BreadthMonth): boolean {
  return m.state === "ok" && !m.thin && m.unread.length === 0;
}

/** The newest month with a breadth reading, or null. */
export function latestBreadth(series: BreadthMonth[]): BreadthMonth | null {
  for (let j = series.length - 1; j >= 0; j--) if (hasBreadthReading(series[j])) return series[j];
  return null;
}

/**
 * The count chart's months: from the first month with a reading (Sheet masks'
 * first comparable month is Mar 2023, the first whose year-earlier window
 * starts on the settled line after the Oct 2019 code split), so a category
 * never opens on a run of gaps.
 */
export function breadthChartMonths(series: BreadthMonth[]): BreadthMonth[] {
  const first = series.findIndex(hasBreadthReading);
  return first < 0 ? [] : series.slice(first);
}

// ─── (b) Contributions: pp of World growth by bloc, with an exact residual ──

export const RESIDUAL = "RESIDUAL" as const;
export type ContributionKey = SeriesKey | typeof RESIDUAL;

export interface ContributionSlot {
  key: ContributionKey;
  label: string;
  /** Change in pp of World's prior window; null for a bloc folded into the residual. */
  pp: number | null;
  value: number | null;
  prior: number | null;
  /** Green / red / grey on the pp flat band (FLAT_PP); null without a pp. */
  movement: Movement | null;
  /** Why a bloc is folded into the residual instead of drawn. */
  why?: Why;
}

export interface Contributions {
  period: Period;
  end: number;
  len: number;
  state: BreadthState;
  world: { value: number | null; prior: number | null; pct: number | null; pp: number | null };
  /** The eleven blocs in declared order, then the residual. */
  slots: ContributionSlot[];
  /** Blocs not drawn — unread, or a definition break across the window — and why. */
  notRead: { key: SeriesKey; label: string; why: Why }[];
  /** The residual's share of World's current window (Rest of world is about this large). */
  residualShare: number | null;
  /**
   * The bloc that contributed the most, only when World rose by more than the
   * flat band AND every bloc is drawn: a share of a decline is not a
   * contribution to growth, and a bloc not read could be the largest. Named
   * among the declared blocs only — never the residual (Rest of world, which
   * may hold more pp than any bloc) — and only with a positive pp.
   */
  largest: { key: ContributionKey; label: string; pp: number } | null;
  /** The same window a year earlier, per slot — the ghost tick. */
  ghost: Partial<Record<ContributionKey, number | null>>;
}

const NAMED_BLOCS = BLOCK_SLOTS.filter((k) => k !== "ROW");

/**
 * Whether the contributions can be drawn: World read and comparable, and
 * every bloc drawn. A bloc that cannot be drawn would have to be folded into
 * the residual, which then stops being Rest of world — so the card is left
 * out instead.
 */
export function contributionsDrawn(c: Contributions | null): c is Contributions {
  return !!c && c.state === "ok" && c.notRead.length === 0;
}

function contributionsCore(cube: BasisCube, periods: Period[], end: number, len: number, bucket: BucketOrTotal): Omit<Contributions, "ghost"> {
  const world = cube.series.WORLD?.[bucket];
  const wd = world ? deltaOf(world, periods, end, len, 12, "usd") : { pct: null, why: "no_prior" as Why };
  const W = world ? windowSum(world, end, len).value : null;
  const Wp = world ? windowSum(world, end - 12, len).value : null;
  const state: BreadthState =
    wd.why === "unread" ? "world_unread" : wd.why === "break" ? "break" : W == null || Wp == null || !(Wp > 0) ? "no_prior" : "ok";
  const empty = { period: periods[end], end, len, state, slots: [], notRead: [], residualShare: null, largest: null };
  if (state !== "ok") return { ...empty, world: { value: W, prior: Wp, pct: null, pp: null } };

  const slots: ContributionSlot[] = [];
  const notRead: Contributions["notRead"] = [];
  let sum = 0;
  let sumPrior = 0;
  for (const key of NAMED_BLOCS) {
    const s = cube.series[key]?.[bucket];
    const label = seriesLabel(key);
    const d: { why: Why | null } = s ? deltaOf(s, periods, end, len, 12, "usd") : { why: "no_prior" };
    const v = s ? windowSum(s, end, len).value : null;
    const p = s ? windowSum(s, end - 12, len).value : null;
    // A small base is still read: its pp of World is small, and honest. Unread,
    // a definition break or no prior on the axis folds the bloc into the residual.
    const drawn = v != null && p != null && (d.why == null || d.why === "small_base");
    if (!drawn) {
      const why: Why = d.why ?? "no_prior";
      notRead.push({ key, label, why });
      slots.push({ key, label, pp: null, value: v, prior: p, movement: null, why });
      continue;
    }
    sum += v!;
    sumPrior += p!;
    const pp = ((v! - p!) / Wp!) * 100;
    slots.push({ key, label, pp, value: v, prior: p, movement: ppMovement(pp) });
  }
  const r = W! - sum;
  const rp = Wp! - sumPrior;
  const rpp = ((r - rp) / Wp!) * 100;
  slots.push({ key: RESIDUAL, label: "Rest of world", pp: rpp, value: r, prior: rp, movement: ppMovement(rpp) });

  const pct = W! / Wp! - 1;
  let largest: Contributions["largest"] = null;
  if (directionOf(pct) === "up" && !notRead.length) {
    // Blocs only: the residual is several dozen countries, not a bloc, and it
    // could otherwise be "the largest contributor" by sheer breadth. A bloc
    // that fell adds nothing to a rise, so only a positive pp is named.
    for (const s of slots) if (s.key !== RESIDUAL && s.pp != null && s.pp > 0 && (!largest || s.pp > largest.pp)) largest = { key: s.key, label: s.label, pp: s.pp };
  }
  return {
    ...empty,
    world: { value: W, prior: Wp, pct, pp: pct * 100 },
    slots,
    notRead,
    residualShare: W! > 0 ? r / W! : null,
    largest,
  };
}

/** The letters on the contribution sentence's figures: World's change, Rest of world's pp and the named destination's (tradeNotes.windowLetters). */
export interface ContributionMarks {
  world: string[];
  residual: string[];
  /** The named destination's pp: its own series' windows, and World's year-earlier window (`base`) it is pp of. */
  largest: string[];
  /**
   * World's year-earlier window: every slot's pp is of it, so a named
   * destination's moves with what it holds though its own series does not —
   * the Who added it card says so once, under its bars.
   */
  base: string[];
  /**
   * The year-before ticks (`Contributions.ghost`): the same reading a year
   * earlier. Rest of world's holds what its own windows a year and two years
   * earlier hold, on its tick's table cell and tooltip; every tick is pp of
   * World's window two years earlier (`ghostBase`), said once under the bars.
   */
  ghostResidual: string[];
  ghostBase: string[];
}

/**
 * Which entries each figure of a contribution reading holds — over its window
 * and the year-earlier one, on the series it is read from. The residual is
 * computed from World less the blocs, so it holds what Rest of world holds.
 * Every pp is of World's year-earlier window, so the named destination's
 * carries what that window holds too (a year on: "+3.1pp[c]"). The
 * year-before ticks are the same reading a year earlier, so they hold an
 * entry a year later than the bars do (two years on, from Aug 2028 for c).
 */
export function contributionMarks(c: Pick<Contributions, "period" | "len" | "largest">, entries: readonly EntryMark[] | null | undefined, basis: BasisKey, bucket: BucketOrTotal): ContributionMarks {
  const on = (dest: SeriesKey) => windowLetters(entriesOn(entries, basis, bucket, dest), c.period, c.len, 12);
  const base = windowLetters(entriesOn(entries, basis, bucket, "WORLD"), addMonths(c.period, -12), c.len);
  const largest = c.largest && c.largest.key !== RESIDUAL ? [...new Set([...on(c.largest.key), ...base])].sort() : [];
  // The ticks are the same reading a year earlier: Rest of world's windows a year and two years back, over World's two years back.
  const ghostResidual = windowLetters(entriesOn(entries, basis, bucket, "ROW"), addMonths(c.period, -12), c.len, 12);
  const ghostBase = windowLetters(entriesOn(entries, basis, bucket, "WORLD"), addMonths(c.period, -24), c.len);
  return { world: on("WORLD"), residual: on("ROW"), largest, base, ghostResidual, ghostBase };
}

/**
 * The width of one character of an axis label (the contribution axis and the
 * unit-value axis): the labels are text-micro (at most 11px) in Geist Mono,
 * which advances 0.6em a character.
 */
export const TICK_CHAR_PX = 6.6;
/** The clear space kept between two neighbouring labels on the contribution axis. */
export const TICK_GAP_PX = 6;

/** A contribution-axis label: "0", "+5pp", "−2.5pp". */
export function contributionTickLabel(t: number): string {
  return t === 0 ? "0" : formatPp(t, Number.isInteger(t) ? 0 : 1);
}

/** Whether two neighbouring labels, each centred on its tick, keep TICK_GAP_PX clear at `pxPerPp`. */
export function tickLabelsClear(a: number, b: number, pxPerPp: number): boolean {
  const half = (t: number) => (contributionTickLabel(t).length * TICK_CHAR_PX) / 2;
  return Math.abs(b - a) * pxPerPp >= half(a) + half(b) + TICK_GAP_PX - 1e-9;
}

const TICK_STEPS = [0.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100];
/** Tried only when no step above marks a value besides 0: −4.8 to +4.8pp on a phone clears neither 2 nor 2.5, and 5 is off the range. */
const FALLBACK_STEPS = [4];

/**
 * The labelled pp ticks over [lo, hi] (lo ≤ 0 ≤ hi) for an axis drawn at
 * `pxPerPp`: the finest step whose labels, at their own widths, never touch
 * ("+7.5pp" and "+10pp" were 2px apart at 1440 on five ticks), that leaves at
 * most `maxIntervals` intervals (a wide card is not ruled every pp), and that
 * marks a value besides 0 wherever the range reaches the finest step (½pp).
 *
 * Spaced by each label's width, not by one fixed gap: a 48px floor sized for
 * "+7.5pp" refused "0 +5pp" at 42px apart on a phone (they need 23px), and the
 * next step, 10, fell outside a −4.1 to +8.2pp range — the axis read "0" alone.
 *
 * In order: 0 labelled beside a scale tick; else 0's label is dropped and the
 * scale kept — both sides, else the wider side alone. At 320px the track keeps
 * about 50px for the bars (46px each side holds the bars' own pp), so "0" and
 * "+5pp" (22.5px apart at the least) fit no clean step: Skincare over 12
 * months and Sheet masks over 3 months read "0" alone. The zero rule is drawn
 * in every row, so a missing "0" loses nothing a missing scale does. 0 is in
 * the result exactly when it is labelled.
 */
export function contributionTicks(lo: number, hi: number, pxPerPp: number, maxIntervals = 5): number[] {
  const at = (step: number) => {
    const out: number[] = [];
    for (let i = Math.ceil(lo / step - 1e-9); i * step <= hi + 1e-9; i++) out.push(i === 0 ? 0 : Number((i * step).toPrecision(12)));
    return out;
  };
  const clear = (t: number[]) => t.every((x, i) => i === 0 || tickLabelsClear(t[i - 1], x, pxPerPp));
  /** The finest step, clean steps before a step of 4, whose ticks — shaped by `pick` — number at least `min` and all clear. */
  const finest = (pick: (t: number[]) => number[], min: number) => {
    for (const steps of [TICK_STEPS, FALLBACK_STEPS])
      for (const s of steps) {
        if ((hi - lo) / s > maxIntervals) continue;
        const t = pick(at(s));
        if (t.length >= min && clear(t)) return t;
      }
    return null;
  };
  const scaleOnly = (t: number[]) => t.filter((x) => x !== 0);
  const widerSide = (t: number[]) => t.filter((x) => (hi >= -lo ? x > 0 : x < 0));
  return finest((t) => t, 2) ?? finest(scaleOnly, 1) ?? finest(widerSide, 1) ?? [0];
}

/**
 * Each read bloc's change over the `len` months to `end`, in pp of World's
 * year-earlier window, and the residual — World minus every bloc drawn — so
 * the bars sum to World's growth exactly (to floating point). The residual is
 * computed, never read from the Rest-of-world series: it is what makes the
 * bars add up whatever is unread, and its label names what it holds.
 */
export function contributions(cube: BasisCube, periods: Period[], end: number, len: 3 | 12 = 3, bucket: BucketOrTotal = "total"): Contributions {
  const core = contributionsCore(cube, periods, end, len, bucket);
  const ghost: Contributions["ghost"] = {};
  if (end - 12 >= 0) {
    const g = contributionsCore(cube, periods, end - 12, len, bucket);
    if (g.state === "ok") for (const s of g.slots) ghost[s.key] = s.pp;
  }
  return { ...core, ghost };
}

// ─── (c) Volume and unit value ──────────────────────────────────────────────

/** The buckets unit value is read in: one or two customs lines each, so $/kg is not mostly mix. */
export const UNIT_VALUE_BUCKETS = ["skincare", "functional", "sheet_masks"] as const;
export type UnitValueBucket = (typeof UNIT_VALUE_BUCKETS)[number];

/** Rows: World first, then the twelve slots in the grid's order. */
export const UNIT_VALUE_ROWS: SeriesKey[] = ["WORLD", ...BLOCK_SLOTS];

/** A bucket pools more customs lines than this → its $/kg is mostly product mix. */
export const MAX_UNIT_VALUE_LINES = 2;

/**
 * Whether a series of `lines` customs lines may print a $ per kg: at most
 * MAX_UNIT_VALUE_LINES. A $/kg pooled over more lines moves mostly with
 * product mix, so the board does not print one — not in a headline, not in a
 * chart's readout (the Reference says so, from this same constant).
 */
export const unitValueOffered = (lines: number): boolean => lines > 0 && lines <= MAX_UNIT_VALUE_LINES;

export type UnitWhy = Why | "weight_missing";

export interface UnitValueRow {
  key: SeriesKey;
  label: string;
  value: { cur: number | null; prior: number | null };
  kg: { cur: number | null; prior: number | null };
  perKg: { cur: number | null; prior: number | null };
  /** Value YoY (fraction): shown whenever the fold shows it. */
  v: number | null;
  /** Kilograms YoY and $/kg YoY: both, or neither. */
  k: number | null;
  p: number | null;
  /** Why the value change is withheld (the fold's guard). */
  valueWhy: Why | null;
  /** Why the kg / $/kg split is withheld — the value's reason, or no weight, or weight missing. */
  why: UnitWhy | null;
  /** The larger of the two windows' shares of value shipped with no weight. */
  unweighedShare: number | null;
  missing?: [number, number];
}

export interface UnitValueSplit {
  state: "ok" | "basis" | "not_offered";
  /** Why the section is absent, when it is. */
  reason: string | null;
  bucket: BucketOrTotal;
  period: Period;
  end: number;
  len: number;
  rows: UnitValueRow[];
}

export function isUnitValueBucket(b: BucketOrTotal): b is UnitValueBucket {
  return (UNIT_VALUE_BUCKETS as readonly string[]).includes(b);
}

/** "a", "a and b", "a, b and c". */
function listWords(xs: string[]): string {
  return xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

/**
 * Why Volume and unit value is not drawn on another basis — worked out from
 * the bucket definitions, so it is true of the basis selected. The rule is
 * the All cosmetics basis only. HS 3304's Skincare and Functional & sun care
 * are the very customs lines All cosmetics reads, so for them the reason is
 * that rule, never product mix (the old sentence, "this basis pools lines
 * whose $ per kg is mostly product mix", was false there); a bucket that
 * pools more than MAX_UNIT_VALUE_LINES lines (HS 3304's Makeup, every MFDS
 * bucket) moves mostly with the mix.
 */
export function unitValueBasisReason(basis: Exclude<BasisKey, "all">): string {
  const read = BASES.all.buckets.filter((b) => isUnitValueBucket(b.key));
  const sameAs = (codes: string[]) => read.find((a) => a.codes.length === codes.length && a.codes.every((c) => codes.includes(c))) ?? null;
  const def = BASES[basis];
  const shared = def.buckets.filter((b) => sameAs(b.codes));
  const pooled = def.buckets.filter((b) => !sameAs(b.codes) && b.codes.length > MAX_UNIT_VALUE_LINES);
  const on = /\bbasis$/i.test(def.label) ? `the ${def.label}` : def.label;
  const clauses: string[] = [];
  if (shared.length) {
    clauses.push(`${listWords(shared.map((b) => b.label))} ${shared.length === 1 ? "holds" : "hold"} the same customs lines as on All cosmetics — switch the Basis to All cosmetics to read ${shared.length === 1 ? "it" : "them"}`);
  }
  if (pooled.length) {
    const counts = pooled.map((b, i) => (i === 0 ? `${b.label} pools ${b.codes.length} customs lines` : `${b.label} ${b.codes.length}`));
    clauses.push(`${listWords(counts)}, so ${pooled.length === 1 ? "its" : "their"} $ per kg moves mostly with the product mix`);
  }
  return (
    `Unit value is read on the All cosmetics basis only, in its buckets of one or two customs lines (${read.map((b) => b.label).join(", ")}).` +
    (clauses.length ? ` On ${on}, ${clauses.join("; ")}.` : "")
  );
}

function unitRow(s: CellSeries | undefined, key: SeriesKey, periods: Period[], end: number, len: number): UnitValueRow {
  const base: UnitValueRow = {
    key,
    label: seriesLabel(key),
    value: { cur: null, prior: null },
    kg: { cur: null, prior: null },
    perKg: { cur: null, prior: null },
    v: null,
    k: null,
    p: null,
    valueWhy: "no_prior",
    why: "no_prior",
    unweighedShare: null,
  };
  if (!s) return base;
  const cur = windowSum(s, end, len);
  const pr = windowSum(s, end - 12, len);
  const d = deltaOf(s, periods, end, len, 12, "usd");
  const missing = cur.missing ?? pr.missing;
  const row: UnitValueRow = {
    ...base,
    value: { cur: cur.value, prior: pr.value },
    kg: { cur: cur.kg, prior: pr.kg },
    perKg: { cur: perKg(cur), prior: perKg(pr) },
    v: d.pct,
    valueWhy: d.why,
    why: d.why,
    ...(missing ? { missing } : {}),
  };
  if (d.why) return row;
  if (!cur.kg || !pr.kg) return { ...row, why: "no_weight" };
  const share = (w: typeof cur) => (w.value && w.value > 0 ? (w.unweighed ?? 0) / w.value : 0);
  const unweighedShare = Math.max(share(cur), share(pr));
  if (unweighedShare > UNWEIGHED_MAX) return { ...row, why: "weight_missing", unweighedShare };
  return {
    ...row,
    why: null,
    unweighedShare,
    k: cur.kg / pr.kg - 1,
    p: (cur.value! / cur.kg) / (pr.value! / pr.kg) - 1,
  };
}

/**
 * Value, kilograms and dollars per kilogram, YoY, over the `len` months to
 * `end`, for World and each slot, inside ONE single- or two-line bucket on the
 * all-cosmetics basis. The value change follows the fold's guards exactly;
 * the split needs weight in both windows and weight reported for all but
 * UNWEIGHED_MAX of either window's value.
 */
export function unitValueSplit(cube: BasisCube, periods: Period[], end: number, len: 3 | 12, bucket: BucketOrTotal): UnitValueSplit {
  const out = { bucket, period: periods[end], end, len, rows: [] as UnitValueRow[] };
  if (cube.key !== "all") return { ...out, state: "basis", reason: unitValueBasisReason(cube.key) };
  if (!isUnitValueBucket(bucket)) {
    const def = bucket === "total" ? null : BASES.all.buckets.find((b) => b.key === bucket);
    const n = bucket === "total" ? BASES.all.buckets.flatMap((b) => b.codes).length : (def?.codes.length ?? 0);
    return {
      ...out,
      state: "not_offered",
      reason: `No unit value for ${def?.label ?? "All cosmetics"}: it pools ${n} customs lines, so its $ per kg moves mostly with the product mix.`,
    };
  }
  return { ...out, state: "ok", reason: null, rows: UNIT_VALUE_ROWS.map((k) => unitRow(cube.series[k]?.[bucket], k, periods, end, len)) };
}

// ─── The unit-value axis ───────────────────────────────────────────────────

/** Volume and unit value's one % axis: clipped to −60%…+150% (an arrow carries a number past it), a gridline at every tick, `pad` px in from each edge. */
export const UNIT_AXIS = { lo: -0.6, hi: 1.5, ticks: [-0.5, 0, 0.5, 1, 1.5], pad: 6 } as const;

/** A value's x on a plot `pw` px wide, clipped to the axis. */
export function unitAxisX(v: number, pw: number): number {
  const { lo, hi, pad } = UNIT_AXIS;
  return pad + ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * Math.max(0, pw - 2 * pad);
}

/** "0", "+50%", "−50%". */
export function unitTickLabel(t: number): string {
  return t === 0 ? "0" : `${t > 0 ? "+" : "−"}${Math.round(Math.abs(t) * 100)}%`;
}

export interface UnitAxisLabel {
  t: number;
  text: string;
  /** How the label hangs on `at`: from it (the first tick), centred on it, or ending at it (the last). */
  anchor: "start" | "middle" | "end";
  at: number;
  /** Its extent at TICK_CHAR_PX a character — what "never touch" is checked against. */
  left: number;
  right: number;
}

/** The label sets tried, in order: every tick, then fewer — 0 is in every one. */
const UNIT_LABEL_SETS: readonly (readonly number[])[] = [[-0.5, 0, 0.5, 1, 1.5], [0, 0.5, 1, 1.5], [-0.5, 0, 0.5, 1], [0, 0.5, 1], [0, 1], [0]];

function unitAxisLabel(t: number, pw: number): UnitAxisLabel {
  const { ticks } = UNIT_AXIS;
  const text = unitTickLabel(t);
  const w = text.length * TICK_CHAR_PX;
  const x = unitAxisX(t, pw);
  // The end ticks' labels sit inside the plot: the first starts just left of its tick, the last ends just right of it.
  if (t === ticks[0]) {
    const at = Math.max(0, x - 10);
    return { t, text, anchor: "start", at, left: at, right: at + w };
  }
  if (t === ticks[ticks.length - 1]) {
    const at = Math.min(pw, x + 12);
    return { t, text, anchor: "end", at, left: at - w, right: at };
  }
  return { t, text, anchor: "middle", at: x, left: x - w / 2, right: x + w / 2 };
}

/**
 * The axis labels for a plot `pw` px wide: the first set whose labels, at
 * their own widths, keep TICK_GAP_PX between neighbours and stay on the plot.
 * The gridlines are drawn at every tick whatever is labelled. At 320px the
 * plot is about 100px and kept "0 +50% +100%" — "+50%" ran into "+100%"
 * ("0 +50%100%"): the old rule dropped only the end labels below 260px. Empty
 * where not even "0" fits.
 */
export function unitAxisLabels(pw: number): UnitAxisLabel[] {
  for (const set of UNIT_LABEL_SETS) {
    const labels = set.map((t) => unitAxisLabel(t, pw));
    const fits = labels.every((l, i) => l.left >= -1e-9 && l.right <= pw + 1e-9 && (i === 0 || l.left - labels[i - 1].right >= TICK_GAP_PX - 1e-9));
    if (fits) return labels;
  }
  return [];
}

/** True when a row's split holds: (1 + v) = (1 + k)(1 + p), to `tol`. */
export function identityHolds(r: UnitValueRow, tol = 1e-12): boolean {
  if (r.v == null || r.k == null || r.p == null) return false;
  return Math.abs((1 + r.v) - (1 + r.k) * (1 + r.p)) <= tol;
}
