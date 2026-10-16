import type { CompanyDriver, CompanyKind, CustomerConcentration, CustomerFigure, CustomerMeasure, RevenueLine } from "./companyDrivers";
import type { CompanyEntry, CompanyFold, LineFold, MarketRead, NowcastFold, StockExcess } from "./companyFold";
import { SPIKE_GUARD, type FxAverage } from "./fx";
import { formatPct, formatPp, formatUsd } from "./tradeFormat";
import { monthsSoFarLabel, quarterShort } from "./tradePeriods";
import { WORLD } from "./tradeRegions";

/**
 * The Companies tab's render logic — what each cell SAYS and whether it wears
 * the caution hue — kept pure so the rules are pinned by tests instead of
 * living in JSX conditionals. Payload in (/api/kbeauty/companies, folded by
 * companyFold.ts), strings and flags out. No clock, no I/O, no arithmetic the
 * fold has not already done except sums for display and the geometry of a
 * sparkline.
 *
 * THE TAB'S ONE IDEA, stated in its header and nowhere contradicted:
 *
 *     compared revenue growth = market growth at its mix + outgrowth
 *
 * so the three numbers sit side by side in the table, in that order, and the
 * driver card shows the same identity line by line. "Compared revenue" is
 * the lines with an export comparator — for an ODM its Korea entity — and
 * NOT the company's total: APR's compared growth differs from its filed
 * total because its Korea line is left out. So the label never says
 * "company growth", and the filing's total growth is printed faint beside
 * it, for a reader checking the cell against reported results.
 *
 * Growth rates are printed
 * neutral; colour goes to the DIFFERENCES — outgrowth and excess return — so
 * a reader's eye lands on the comparison, not on a column of greens in a
 * market that is up 40% for everyone.
 *
 * FACTS ONLY. A figure whose inputs are incomplete — a market not fully
 * read, a USD/KRW average not read, a share price not read — is left out: its
 * cell is blank, and a sentence keeps only its complete clauses. Which figures
 * are left out, and why, is stated once, in the Reference.
 *
 * AMBER IS A CAUTION ABOUT A COMPLETE FIGURE that a reader must not miss (the
 * board's colour rules: tokens in app/globals.css, roles in
 * lib/kbeauty/signal.ts): a comparison that rests on composites alone (the
 * row's "Composite only" chip), a composite mapping chip on a line, a
 * share-price line drawn from a ±30% break. Provenance — figures derived from
 * rounded shares, a proxy or approximate mapping, an ODM's World proxy — is
 * neutral text: amber on every row would say nothing.
 *
 * NO VERDICT WORDS. The sentences say "rose", "fell", "difference"; never
 * outperform, beat, strong, weak — the reader decides what a difference means.
 */

// ─── Formatting ─────────────────────────────────────────────────────────────

export const KIND_LABEL: Record<CompanyKind, string> = {
  brand: "Brand owner",
  odm: "ODM",
  distributor: "Distributor",
  conglomerate: "Conglomerate",
};

/** Company money in the fold is USD MILLIONS (KRW mn ÷ KRW per USD). */
export const usdMn = (mn: number | null | undefined) => formatUsd(mn == null || !Number.isFinite(mn) ? null : mn * 1e6);

/** KRW millions as filed → "₩767.5bn", "₩2.31tn", "₩880mn". */
export function krwMn(mn: number | null | undefined): string {
  if (mn == null || !Number.isFinite(mn)) return "—";
  const sign = mn < 0 ? "−" : "";
  const a = Math.abs(mn);
  if (a >= 999_950) return `${sign}₩${(a / 1e6).toFixed(2)}tn`;
  if (a >= 999.5) return `${sign}₩${(a / 1e3).toFixed(1)}bn`;
  return `${sign}₩${Math.round(a)}mn`;
}

export const pct = formatPct;
/** Percentage points from a pp number (the fold's outgrowth and excess are already in pp). */
export const pp = (x: number | null | undefined) => formatPp(x);
/** The same, without the unit — for a column whose header carries it. */
export const ppNum = (x: number | null | undefined) => formatPp(x).replace(/pp$/, "");

/** "2026-Q3" → "3Q26": the board's one quarter notation. */
export function quarterName(q: string | null | undefined): string {
  return q && /^\d{4}-Q[1-4]$/.test(q) ? quarterShort(q) : "—";
}

/**
 * A line's name short enough for a bar legend: the English head of the
 * disclosed label, without the bracketed Korean term or the qualifying
 * clause. "Korea parent, Cosmax Inc. (코스맥스㈜, separate)" → "Korea parent";
 * "Asia: Japan, Southeast Asia (아시아)" → "Asia". The full label is always
 * one hover or one click away.
 */
export function shortLineLabel(label: string): string {
  let s = label;
  // Brackets, innermost first, so "(pharma (HK inno.N))" goes in one pass each.
  for (let i = 0; i < 3 && /\([^()]*\)/.test(s); i++) s = s.replace(/\s*\([^()]*\)/g, "");
  s = s.split(/[:,]/)[0].trim();
  return s || label;
}

const moved = (g: number) => {
  const r = Number((g * 100).toFixed(1));
  return r > 0 ? `rose ${Math.abs(r).toFixed(1)}%` : r < 0 ? `fell ${Math.abs(r).toFixed(1)}%` : "was unchanged";
};

/** "A", "A and B", "A, B and C". */
export function andList(xs: string[]): string {
  if (xs.length <= 1) return xs.join("");
  return `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

/**
 * Ends a sentence once. Many registered names already end in a full stop
 * ("GOODAI GLOBAL INC.", "VT Co.", "The Founders Inc."), and a sentence that
 * closes on one must not print two.
 */
export function stop(s: string): string {
  return /[.!?]$/.test(s) ? s : `${s}.`;
}

/** Region names that read with "the" in a sentence ("exports to the United States"). */
const WITH_THE = new Set(["US", "UK", "ME", "WORLD"]);

/** A line's export regions for a sentence: "the United States", "EU-27, the United Kingdom and the Middle East". */
export function regionsPhrase(regions: { key: string; label: string }[]): string {
  return andList(regions.map((r) => (r.key === "ROW" ? "the rest of the world" : WITH_THE.has(r.key) ? `the ${r.label}` : r.label)));
}

// ─── The revenue mix bar ────────────────────────────────────────────────────

export interface MixSegment {
  id: string;
  label: string;
  short: string;
  /** Of the gross positive revenue the bar draws. */
  share: number;
  /** In the market comparison: drawn filled. Not compared: drawn outlined. */
  compared: boolean;
  /** Fill strength on the neutral text colour, compared lines only. */
  opacity: number | null;
}

export interface MixBar {
  /** "H1 2026": the period the shares are of. */
  period: string;
  segments: MixSegment[];
  /** Compared lines' share of what the bar draws. */
  comparedShare: number;
  /** Set when a negative line (an elimination) is left out of the bar. */
  grossNote: string | null;
  /**
   * The line under the bar: "H1 2026 revenue", or with ", shares before
   * eliminations" when a negative line is left out — the bar's shares are
   * then of the gross, not of reported revenue, and differ from the driver
   * card's (Cosmax's Korea parent is 56% of the H1 2026 bar, 64% of revenue), so
   * the difference cannot be left to a tooltip.
   */
  caption: string;
}

/** Lightness ramp for compared segments, darkest first. */
const RAMP_HI = 0.85;
const RAMP_LO = 0.3;

/**
 * The latest disclosed period's revenue by line, as a bar. One neutral hue in
 * a lightness ramp, in the order the company discloses its lines — a region
 * is not given a colour of its own, because the board has no hues to spare
 * beside green, red, blue and amber (lib/kbeauty/signal.ts). Lines in the
 * market comparison are filled; lines outside it (domestic sales, overseas
 * plants, revenue with no export region) are outlined, so the bar also shows
 * how much of the business the comparison covers.
 *
 * Negative lines (an inter-segment elimination, a consolidation adjustment)
 * cannot be drawn as a share, so the bar is of the gross positive lines and
 * says what it left out.
 */
export function mixBar(fold: CompanyFold, which: "current" | "prior" = "current"): MixBar {
  const pos = fold.lines.filter((l) => l.krw[which] > 0);
  const neg = fold.lines.filter((l) => l.krw[which] < 0);
  const gross = pos.reduce((s, l) => s + l.krw[which], 0);
  const cmp = pos.filter((l) => l.compared);
  let k = 0;
  const segments: MixSegment[] = pos.map((l) => {
    const opacity = l.compared ? (cmp.length === 1 ? RAMP_HI : RAMP_HI - (k++ / (cmp.length - 1)) * (RAMP_HI - RAMP_LO)) : null;
    return { id: l.id, label: l.label, short: shortLineLabel(l.label), share: gross > 0 ? l.krw[which] / gross : 0, compared: l.compared, opacity };
  });
  // USD like every value on the board; KRW only if the period's rate is missing.
  const negUsd = neg.every((l) => l.usd[which] != null) ? usdMn(neg.reduce((s, l) => s + l.usd[which]!, 0)) : krwMn(neg.reduce((s, l) => s + l.krw[which], 0));
  return {
    period: fold[which].label,
    segments,
    comparedShare: gross > 0 ? cmp.reduce((s, l) => s + l.krw[which], 0) / gross : 0,
    caption: `${fold[which].label} revenue${neg.length ? ", shares before eliminations" : ""}`,
    grossNote: neg.length
      ? `Shares of the positive lines' gross sum; ${andList(neg.map((l) => shortLineLabel(l.label).toLowerCase()))} (${negUsd}) cannot be drawn as a share and ${neg.length === 1 ? "is" : "are"} left out.`
      : null,
  };
}

/** The largest segments for a one-line legend, with how many are not named. */
export function mixLegend(bar: MixBar, n = 3): { top: MixSegment[]; more: number } {
  const top = [...bar.segments].sort((a, b) => b.share - a.share).slice(0, n);
  return { top, more: Math.max(0, bar.segments.length - top.length) };
}

// ─── Market cells ───────────────────────────────────────────────────────────

export interface MarketCell {
  /** The market growth, or null — and then the cell is blank. */
  value: number | null;
  /** The value, formatted; "" when there is none. */
  text: string;
  /** Tooltip: the category weights behind a weighted rate. */
  title: string;
}

/** One market read: a growth rate, or a blank cell. Why a rate is missing is stated once, in the Reference. */
export function marketCellOf(m: MarketRead | null): MarketCell {
  if (!m || m.growth == null) return { value: null, text: "", title: "" };
  const parts = m.weighted ? m.groups.map((g) => `${g.label} ${formatPct(g.growth)} × ${Math.round((g.weight ?? 0) * 100)}%`) : [];
  return { value: m.growth, text: formatPct(m.growth), title: parts.length ? `Weighted by the disclosed category split: ${parts.join(" + ")}` : "" };
}

/** A line's market cell: blank for a line not compared, or compared without a complete market read. */
export function marketCell(l: LineFold): MarketCell {
  return l.compared ? marketCellOf(l.market) : marketCellOf(null);
}

// ─── The table row ──────────────────────────────────────────────────────────

export interface RowCaution {
  label: string;
  title: string;
}

export interface MixCell {
  /** Only `ok` carries figures; every other state is a blank cell. */
  state: "ok" | "none";
  /** Market growth at mix, fractional. */
  marketGrowth: number | null;
  outgrowthPp: number | null;
  /** "at H1 2025 mix"; for ONE compared line, which has no mix, its comparator (`oneLineMarket`): "World cosmetics exports". */
  weights: string | null;
  /** One compared line: `weights` names the comparator, and no mix is claimed anywhere. */
  oneLine: boolean;
  /** Tooltip: the current-weight note, when it applies. */
  title: string;
}

export interface CompanyGrowthCell {
  /**
   * "2Q26 vs 2Q25": the periods this row's filed figures compare. Every cell
   * names its own, so a column holding APR's 2Q26 beside the others' H1 2026
   * is never ambiguous.
   */
  period: string;
  /** USD growth of the compared lines (an ODM's Korea entity), fractional; null when nothing is compared or USD is not complete. */
  usd: number | null;
  krw: number | null;
  /** Short, for the cell: "77% of 2Q25 revenue" / "Korea entity · 64% of H1 2025 revenue"; "" when nothing is compared. */
  scope: string;
  /** Full, for the tooltip. */
  basis: string;
  /** The filing's total revenue growth, USD — never in the identity, printed faint beside it. */
  total: number | null;
}

/**
 * The quarter not yet filed: a complete market reading for the months
 * published, or null (a blank cell).
 */
export interface NowcastCell {
  /** "3Q26 · Jul–Aug 2026 (2 of 3 months)"; "3Q26 · Jul–Sep 2026 (all 3 months)" once September is read. */
  period: string;
  /** Its two unbreakable parts, for a narrow cell: "3Q26 · Jul–Aug 2026" and "2 of 3 months". */
  head: string;
  count: string;
  value: number;
  /** "weights 2Q25"; for ONE line, which has no mix, its comparator (`oneLineMarket`): "World cosmetics exports". */
  weights: string;
  /** What the figure is: "its markets", or for one line its comparator — "World cosmetics exports +38.9%". */
  market: string;
  /** One line: `weights` already names the comparator, so a line leading with `market` does not repeat it. */
  oneLine: boolean;
  /** The quarter reads other lines than the filed comparison (the register on each window): the cell carries an ⓘ, and its tooltip names the lines. */
  linesDiffer: boolean;
  /**
   * Those lines, in words, where they differ — "China and Other Asia lines" — for
   * the card below lg, where a touch reader cannot open a tooltip; null otherwise.
   */
  covers: string | null;
  /** The card's lead below lg: "3Q26 not yet filed · Jul–Aug 2026 (2 of 3 months)". */
  lead: string;
  /** That line whole: "3Q26 not yet filed · Jul–Aug 2026 (2 of 3 months): its markets +54.0% · weights 2Q25" (then " · China and Other Asia lines" where they differ); for one line "…: World cosmetics exports +38.9%". */
  line: string;
  /** Tooltip: the lines covered, their weights and each one's market, then the fold's note. */
  title: string;
}

export interface RowModel {
  companyGrowth: CompanyGrowthCell;
  mix: MixCell;
  nowcast: NowcastCell | null;
  cautions: RowCaution[];
}

/**
 * The compared revenue's growth, never relabelled as the company's: a column
 * that printed APR's compared lines (+158.9%) under "Company growth" beside a
 * filed total of +118.4% would hand a PM a number that disagrees with the
 * filing under a label that says it should not. A company with nothing
 * compared (iFamily SC) gets no growth figure in this column at all — only
 * its total, on the faint line — so the column never mixes two meanings.
 */
export function companyGrowthCell(e: CompanyEntry): CompanyGrowthCell {
  const f = e.fold;
  const total = f.total.usd.growth;
  const n = f.mix?.comparedLines ?? 0;
  const period = `${f.current.label} vs ${f.prior.label}`;
  if (!f.mix || !n) {
    return { period, usd: null, krw: null, scope: "", basis: "No revenue is compared. Total revenue growth is shown for reference.", total };
  }
  const usd = f.mix.company.usd.growth;
  const share = `${Math.round(f.mix.coverage.prior * 100)}% of ${f.prior.label} revenue`;
  const odm = e.record.kind === "odm";
  const lines = `${n} compared line${n === 1 ? "" : "s"}`;
  return {
    period,
    usd,
    krw: f.mix.company.krw.growth,
    scope: odm ? `${n === 1 ? "Korea entity" : "Korea entities"} · ${share}` : share,
    basis: `${odm ? `The Korea ${n === 1 ? "entity" : "entities"} only (${lines})` : `The ${lines} together`}, ${share}: the revenue the market comparison covers, not total revenue.`,
    total,
  };
}

/**
 * The identity's first term, named for what it is: "Korea-entity revenue
 * growth" for an ODM, "Compared revenue growth" otherwise.
 */
export function comparedGrowthLabel(e: CompanyEntry): string {
  if (e.record.kind !== "odm") return "Compared revenue growth";
  return (e.fold.mix?.comparedLines ?? 0) > 1 ? "Korea entities' revenue growth" : "Korea-entity revenue growth";
}

/**
 * A comparison on ONE line has no mix to name, whatever it is set against:
 * its market figure is that line's comparator, and the cells name it instead
 * of "at H1 2025 mix" or "weights 2Q25". Against Korea's total cosmetics
 * exports to the World — the single-line ODMs (Cosmax, Kolmar Korea, C&C,
 * Genic) — it is WORLD_ONLY; any other single line reads "exports to China".
 * Cosmecca, with two lines, keeps its mix. The wording keys on the NUMBER of
 * lines everywhere (`oneLineMarket`); WORLD_ONLY only names the comparator.
 */
export const WORLD_ONLY = "World cosmetics exports";
export function oneLineMarket(lines: readonly { regions: readonly { key: string; label: string }[] }[]): string | null {
  if (lines.length !== 1) return null;
  const r = lines[0].regions;
  return r.length === 1 && r[0].key === WORLD ? WORLD_ONLY : `exports to ${regionsPhrase([...r])}`;
}

/** Market growth at mix and outgrowth — only when every term is complete; otherwise a blank cell. */
export function mixCell(e: CompanyEntry): MixCell {
  const f = e.fold;
  const m = f.mix;
  if (!m || !m.comparedLines || m.marketGrowth == null || m.outgrowthPp == null) {
    return { state: "none", marketGrowth: null, outgrowthPp: null, weights: null, oneLine: false, title: "" };
  }
  const one = oneLineMarket(f.lines.filter((l) => l.compared));
  return { state: "ok", marketGrowth: m.marketGrowth, outgrowthPp: m.outgrowthPp, weights: one ?? `at ${f.prior.label} mix`, oneLine: one != null, title: m.currentWeights.note ?? "" };
}

/**
 * The quarter not yet filed, for the months published — a market reading
 * weighed like the filed comparison beside it, NOT a revenue estimate (the
 * tooltip says so in the fold's own words). Only a complete reading (`ok`) is
 * shown; any other state is a blank cell, and the Reference says why.
 */
export function nowcastCell(n: NowcastFold | null): NowcastCell | null {
  if (!n || n.state !== "ok" || n.marketGrowth == null || !n.monthsIn.length) return null;
  const so = monthsSoFarLabel(n.monthsIn[n.monthsIn.length - 1], n.label);
  const head = `${n.label} · ${so.range}`;
  const period = `${head} (${so.of})`;
  const oneMarket = oneLineMarket(n.lines);
  const weights = oneMarket ?? `weights ${n.base}`;
  const market = oneMarket ?? "its markets";
  // A weight is a share of THESE lines' base revenue, never of total revenue: "China 68% of H1 2025" sat on the
  // card beside the line table's "China 10%" (of total revenue) for the same line. One line needs no weight.
  const one = oneMarket != null;
  const covered = n.lines.map((l) => `${shortLineLabel(l.label)}${one ? "" : ` ${Math.round(l.weight * 100)}%`} (${formatPct(l.market.growth)})`).join(" · ");
  const coveredHead = one ? "Line covered" : `Lines covered, each weighted by its share of these lines' ${n.base} revenue`;
  const differ = n.linesDiffer
    ? " These are not the filed comparison's lines: a declared acquisition, disposal or exit touches one comparison's window and not the other (the 10-year register)."
    : "";
  const lead = `${n.label} not yet filed · ${so.range} (${so.of})`;
  const covers = n.linesDiffer ? `${andList(n.lines.map((l) => shortLineLabel(l.label)))} line${n.lines.length === 1 ? "" : "s"}` : null;
  return {
    period,
    head,
    count: so.of,
    value: n.marketGrowth,
    weights,
    market,
    oneLine: one,
    linesDiffer: n.linesDiffer,
    covers,
    lead,
    line: `${lead}: ${market} ${formatPct(n.marketGrowth)}${one ? "" : ` · ${weights}`}${covers ? ` · ${covers}` : ""}`,
    title: `${coveredHead}: ${covered}.${differ}\n${n.note}`,
  };
}

/**
 * Row-level cautions: only the must-not-miss caution about a complete
 * comparison — every compared line on a composite comparator. Provenance
 * (derived shares) is neutral and lives on the card; a figure that is not
 * complete is left out, not flagged.
 */
export function rowCautions(e: CompanyEntry): RowCaution[] {
  const out: RowCaution[] = [];
  const f = e.fold;
  if (f.mix && f.mix.comparedLines > 0 && f.mix.compositeShare >= 0.999) {
    out.push({
      label: "Composite only",
      title: "Every compared line spans several export regions in undisclosed proportions, so each comparator is a sum whose own country mix stands in for the company's.",
    });
  }
  return out;
}

/**
 * Whether the tab shows any amber at all — a row's "Composite only" chip, a
 * composite mapping chip on a line, or a share-price line drawn from a ±30%
 * break — so the legend explains amber only when there is amber to explain.
 */
export function tabHasCaution(companies: CompanyEntry[]): boolean {
  return companies.some((e) => rowCautions(e).length > 0 || e.fold.lines.some((l) => l.mapping === "composite") || !!e.stock.spark?.startNote?.caution);
}

/**
 * The quarter not yet filed as a company's row and card show it: only beside
 * a filed comparison that compares a line. LG H&H's compares none while LG
 * Pra.L sits in its window, and its quarter — read on two other lines, a small
 * share of revenue — stood beside that blank comparison under a header naming
 * the filed comparison's weighting: a weak comparison, left out rather than
 * caveated (the Reference says so). iFamily SC has none for want of a split.
 */
export function nowcastCellOf(e: CompanyEntry): NowcastCell | null {
  return (e.fold.mix?.comparedLines ?? 0) > 0 ? nowcastCell(e.nowcast) : null;
}

export function rowModel(e: CompanyEntry): RowModel {
  return { companyGrowth: companyGrowthCell(e), mix: mixCell(e), nowcast: nowcastCellOf(e), cautions: rowCautions(e) };
}

/** The excess for one period id, or null. */
export function excess(stock: StockExcess, id: "1m" | "3m" | "ytd" | "1y"): StockExcess["periods"][number] | null {
  return stock.periods.find((p) => p.id === id) ?? null;
}

// ─── The driver card ────────────────────────────────────────────────────────

/**
 * The card's lead sentence: the fold's own templated sentence when every
 * number is in; otherwise only the complete clauses — the compared revenue's
 * growth when that is complete, else the total revenue's (iFamily SC, which
 * discloses no regional split; LG H&H while no line is compared). Null when
 * not even that is complete. Deterministic, never generated text.
 */
export function readsAs(e: CompanyEntry): { text: string; limit: string | null } | null {
  const f = e.fold;
  if (f.readsAs) return f.readsAs;
  const span = `${f.current.label} against ${f.prior.label}`;
  const m = f.mix;
  if (m && m.comparedLines && m.company.usd.growth != null) {
    const who = e.record.kind === "odm" ? `${f.name}'s Korea-entity revenue` : `${f.name}'s compared revenue (the lines with an export comparator)`;
    return { text: `${who} ${moved(m.company.usd.growth)} in USD (${span}).`, limit: null };
  }
  const g = f.total.usd.growth;
  return g != null ? { text: `${f.name}'s total revenue ${moved(g)} in USD (${span}).`, limit: null } : null;
}

export interface ContributionTotals {
  companyPp: number | null;
  marketPp: number | null;
  outgrowthPp: number | null;
}

/**
 * The sum row under the lines — only when all three terms are complete. With
 * base-period weights the lines' contributions add up exactly to these (the
 * fold pins it); the card prints the fold's own totals, not a re-summation.
 */
export function contributionTotals(f: CompanyFold): ContributionTotals | null {
  const m = f.mix;
  if (!m || !m.comparedLines || m.company.usd.growth == null || m.marketGrowth == null || m.outgrowthPp == null) return null;
  return { companyPp: m.company.usd.growth * 100, marketPp: m.marketGrowth * 100, outgrowthPp: m.outgrowthPp };
}

/** "₩1,481.6 per US$ — H1 2026: mean of 128 daily closes (Yahoo KRW=X)"; null when the average was not read (the line is left out). */
export function fxText(f: FxAverage | null, label: string): { text: string } | null {
  if (!f || f.rate == null) return null;
  const dropped = f.dropped.length
    ? ` ${f.dropped.length} close${f.dropped.length === 1 ? "" : "s"} more than ${Math.round(SPIKE_GUARD * 100)}% from the month's median dropped.`
    : "";
  return { text: `${label}: ₩${f.rate.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} per US$, mean of ${f.closes} daily closes (Yahoo ${f.symbol}).${dropped}` };
}

/**
 * The ODM rule in words, for an ODM's card (the board's stated default),
 * BUILT FROM THE COMPARED LINES rather than fixed: the rule is the Korea
 * entity against World exports, but Cosmecca also compares Englewood Lab
 * Korea — an Incheon plant shipping to its US customers — with exports to
 * the United States, and a fixed "only the Korea entity, against the World"
 * would sit directly above a line whose "Compared with" column says United
 * States. The record's own category rationale repeats why all cosmetics.
 */
export function odmNote(f: CompanyFold): string {
  const cmp = f.lines.filter((l) => l.compared);
  const plants = "Overseas plants make and sell locally, so they are listed without an export comparison.";
  const world = (l: LineFold) => l.regions.length === 1 && l.regions[0].key === WORLD;
  if (cmp.every(world)) {
    return `ODM: only the Korea entity is compared, with Korea's total cosmetics exports to the World (most sales go to brand owners whose onward destinations are not disclosed). ${plants}`;
  }
  const parts = cmp.map((l) => `${shortLineLabel(l.label)} with ${world(l) ? "Korea's total cosmetics exports to the World" : `total cosmetics exports to ${regionsPhrase(l.regions)}`}`);
  const why = cmp.some(world) ? " The World stands in where most sales go to brand owners whose onward destinations are not disclosed." : "";
  return `ODM: only the Korea ${cmp.length === 1 ? "entity is" : "entities are"} compared — ${parts.join("; ")}.${why} ${plants}`;
}

/** The identity, as the tab header states it. */
// Above every row, the four one-comparator ODM rows included: they have no mix, so the identity names none (the
// lede says what market growth is for each kind of row).
export const COMPANIES_IDENTITY = "Compared revenue growth = market growth + outgrowth";

/** One sentence of method for the tab header. */
export const COMPANIES_LEDE =
  "Compared revenue is the part of a company's revenue that has an export comparator — the lines its filing ties to export regions, or for an ODM its Korea entity — not its total revenue. " +
  "Its growth over the latest disclosed period, in USD, is split into market growth at its mix (Korea Customs exports in the company's own categories to the regions that revenue comes from, weighted by its prior-period regional mix; for an ODM, its Korea entity against Korea's total cosmetics exports to the World, and Cosmecca's Englewood Lab Korea against those to the United States) and outgrowth, the difference in percentage points. " +
  "Total revenue growth is printed beside it, for checking against reported results.";

// ─── Sparkline geometry ─────────────────────────────────────────────────────

export interface SparkGeometry {
  stock: string;
  index: string | null;
  /** y of the 100 line (the start). */
  y100: number;
  end: { x: number; stockY: number | null; indexY: number | null };
}

/**
 * Paths for a stock and its index on one linear scale that includes 100, so
 * the start line is always in view and the end gap reads as the excess. Pure
 * so its scale is testable; `w`/`h` are viewBox units.
 */
export function sparkGeometry(stock: (number | null)[], index: (number | null)[] | null, w: number, h: number, pad = 2): SparkGeometry {
  const vals = [100, ...stock, ...(index ?? [])].filter((v): v is number => v != null && Number.isFinite(v));
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  if (hi - lo < 1e-9) {
    lo -= 1;
    hi += 1;
  }
  const n = Math.max(stock.length, index?.length ?? 0);
  const x = (i: number) => pad + (n <= 1 ? 0 : (i / (n - 1)) * (w - 2 * pad));
  const y = (v: number) => pad + (1 - (v - lo) / (hi - lo)) * (h - 2 * pad);
  const path = (s: (number | null)[]) => {
    let d = "";
    let pen = false;
    s.forEach((v, i) => {
      if (v == null) {
        pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  const lastOf = (s: (number | null)[] | null) => {
    const v = s?.[s.length - 1];
    return v == null ? null : y(v);
  };
  return { stock: path(stock), index: index ? path(index) : null, y100: y(100), end: { x: x(n - 1), stockY: lastOf(stock), indexY: lastOf(index) } };
}

// ─── The 10-year link (Release 3) ───────────────────────────────────────────

/**
 * The words beside a driver card's "10-year view →": what the card compares.
 * An ODM's lines are its Korea parent's, set against Korea's total cosmetics
 * exports to the World (it never discloses destinations), so "the regions it
 * maps to" would promise regions its card does not have.
 */
export function historyLinkText(kind: CompanyKind): string {
  return kind === "odm"
    ? "the Korea parent’s lines, quarter by quarter, against Korea’s total cosmetics exports to the World"
    : "each disclosed line, quarter by quarter, against Korea’s exports to the regions it maps to";
}

// ─── Concentration as filed (Release 2) ─────────────────────────────────────

/**
 * The driver card's "Concentration" block: the largest customer (or top three
 * or five, or the ¶34 statement) and the largest disclosed region line, each
 * as filed for one period pair, with a neutral 0–100% bar and a tick for the
 * prior period. NEUTRAL BY RULE: a high share is not a data caution, so never
 * amber, and not a movement, so never green or red — and no column in the
 * table, no Overview presence, no sort across companies.
 */
export interface ConcentrationLine {
  text: string;
  /** "Not recorded" lines print faint. */
  faint: boolean;
  /** The current share, 0–1, for the bar; null with no figure. */
  bar: number | null;
  /** The prior period's share, 0–1, for the tick; null when none was disclosed. */
  tick: number | null;
  /** Arithmetic for each derived %, for the tooltip. */
  derived: string[];
  /** Notes and sources, one per line, for the tooltip. */
  title: string;
  /** What the bar is a share of, for its accessible name: "revenue", or "revenue before eliminations". */
  barOf?: string;
  tone: "neutral";
}

export interface ConcentrationRows {
  /** Null when no customer figure is recorded (the line is left out). */
  customers: ConcentrationLine | null;
  /** Null when no regional split is disclosed (the line is left out). */
  region: ConcentrationLine | null;
}

const MEASURE_HEAD: Record<CustomerMeasure, string> = {
  largest: "Largest customer",
  largest_named: "Largest named customer",
  top3: "Top three customers",
  top5: "Top five customers",
  each_at_10pct: "Customers at 10% or more",
};

/** "35.7%", "about 24.5%". One decimal, as the filings print most of them. */
function customerPct(f: CustomerFigure): string {
  // Half up on the decimal as written: 15.95 is 16.0, not the 15.9 a binary toFixed gives.
  return `${f.approximate ? "about " : ""}${(Math.round(f.pct! * 10 + 1e-9) / 10).toFixed(1)}%`;
}

/** One customer, not a top-N: its name can be printed. */
const ONE_CUSTOMER = (m: CustomerMeasure) => m === "largest" || m === "largest_named";

function whoText(f: CustomerFigure, measure: CustomerMeasure): string {
  if (!f.named?.length) return "unnamed";
  return ONE_CUSTOMER(measure) && f.named.length === 1 ? f.named[0] : "named in the filing";
}

function priorClause(c: CustomerConcentration): string {
  const p = c.prior;
  if (p.state === "value") return `; ${p.period}: ${customerPct(p)}${p.named?.length && ONE_CUSTOMER(c.measure) ? ` (${whoText(p, c.measure)})` : ""}`;
  if (p.state === "below_threshold") return `; none at 10% or more in ${p.period}`;
  return "";
}

/** The customer line, from the declared field; null when none is recorded. */
export function customerLine(c: CustomerConcentration): ConcentrationLine | null {
  const f = c.current;
  const derived = [f, c.prior].filter((x) => x.how === "derived" || (x.how === "stated" && x.derived)).map((x) => `${x.period}: ${x.derived}`);
  const title = [
    ...(f.named && f.named.length > 1 ? [`${f.period}: ${f.named.join(", ")}`] : []),
    ...(c.prior.named && c.prior.named.length > 1 ? [`${c.prior.period}: ${c.prior.named.join(", ")}`] : []),
    ...c.notes,
    ...c.sources.map((s) => `Source: ${s.what} — ${s.where ?? s.url}`),
  ].join("\n");
  const tick = c.prior.state === "value" && c.prior.pct != null ? c.prior.pct / 100 : null;
  if (f.state === "value") {
    const derivedMark = f.how === "derived" ? ", derived" : "";
    return {
      text: `${MEASURE_HEAD[c.measure]}: ${customerPct(f)} of revenue, ${f.period} (${c.basis}, ${whoText(f, c.measure)}${derivedMark})${priorClause(c)}`,
      faint: false,
      bar: f.pct! / 100,
      tick,
      derived,
      title,
      tone: "neutral",
    };
  }
  if (f.state === "below_threshold") {
    const prior = c.prior.state === "below_threshold" ? `; ${c.prior.period} likewise` : priorClause(c);
    return {
      text: `No customer at 10% of revenue or more is disclosed (${f.period}${c.basis === "parent" ? ", parent" : ""})${prior}`,
      faint: false,
      bar: null,
      tick,
      derived,
      title,
      tone: "neutral",
    };
  }
  return null;
}

/**
 * The largest disclosed line's share of revenue, current against prior, with
 * the export-linked share, the share compared only via a proxy, and the
 * compared share (the mix's coverage). Each company's own taxonomy: a region,
 * an entity or a channel, as filed — so it is never compared across companies.
 *
 * EXPORT-LINKED is the driver's own declaration (RevenueLine.exportLinked),
 * the flag the revenue table reads, so the two never disagree: it counts a
 * line that is exported but has no comparator (Silicon2's Canada and Other
 * countries, d'Alba's Canada — "no comparator" in the table) as well as every
 * region-mapped one. It can therefore exceed "compared", and that gap is the
 * clause's information. A PROXY line is not counted: an ODM's Korea parent
 * books mostly domestic sales to brand owners (Genic about 92% in Korea,
 * Kolmar more than 92%), and is compared with World exports only because where
 * its customers ship onward is not disclosed. Counting it would print Genic
 * "export-linked 100%"; it gets its own clause instead.
 *
 * BASIS. Lines are consolidated unless the driver says otherwise
 * (`linesBasis`); VT's are the parent's own revenue, so its shares say
 * "parent revenue" beside a customer line that may be consolidated.
 *
 * An ODM's lines are legal entities and plants, not regions, so its largest
 * line is the "largest disclosed line".
 *
 * ONE BASIS WITH THE REVENUE BAR. Where a line is negative in a period (an
 * inter-segment elimination, a consolidation adjustment), every share of that
 * period is of the positive lines' gross sum, "before eliminations" — exactly
 * what the card's revenue bar draws (`mixBar`). A parent's separate revenue
 * includes its sales to its own subsidiaries, which only the elimination line
 * removes: Cosmax's parent ÷ consolidated revenue printed "64%" beside the
 * bar's 56%, a gross numerator over a net denominator. The compared share
 * follows, so the line never mixes the two bases.
 *
 * PERIODS. The shares after the largest line are the current period's, and
 * say so; the compared share also prints the prior period's, which is the
 * share the identity's "Covers x% of {prior} revenue" states (the comparison
 * weights by the prior period), so the card never shows two unlabelled
 * "compared" shares. That bracket is ALWAYS the identity's figure
 * (`fold.mix.coverage.prior`, of reported revenue): on the bar's gross basis it
 * read "H1 2025 55%" beside Cosmax's "Covers 65% of H1 2025 revenue" — two
 * H1 2025 compared shares on one card. Where the line's own shares are before
 * eliminations, the bracket gives BOTH periods on the identity's basis, in its
 * own words, and names that basis on its face ("after eliminations: 64% of H1
 * 2026 revenue, 65% of H1 2025"): Cosmax's "compared 56% (65% of H1 2025
 * revenue)" set a before-eliminations share beside an after-eliminations one,
 * so coverage seemed to fall 9pp when it fell 1pp — and Kolmar Korea's line
 * table read 44% → 49% beside it. With the basis only in the tooltip, two
 * H1 2026 compared shares (56%, 64%) stood side by side unexplained.
 */
export function regionLine(d: CompanyDriver, fold: CompanyFold | null): ConcentrationLine | null {
  if (d.regionalSplit === "not_disclosed") return null;
  const pos = d.lines.filter((l) => l.current > 0);
  const top = [...pos].sort((a, b) => b.current - a.current || d.lines.indexOf(a) - d.lines.indexOf(b))[0];
  const negIn = (which: "current" | "prior") => d.lines.filter((l) => l[which] < 0);
  const gross = (which: "current" | "prior") => (negIn(which).length ? d.lines.filter((l) => l[which] > 0).reduce((s, l) => s + l[which], 0) : d.total[which]);
  const elim = negIn("current");
  const base = gross("current");
  const basePrior = gross("prior");
  const share = top.current / base;
  const prior = top.prior > 0 && basePrior > 0 ? top.prior / basePrior : null;
  const shareOf = (keep: (l: RevenueLine) => boolean) => d.lines.filter((l) => keep(l) && l.current > 0).reduce((s, l) => s + l.current, 0) / base;
  const linked = shareOf((l) => l.exportLinked && l.mapping !== "proxy");
  const hasProxy = d.lines.some((l) => l.mapping === "proxy");
  const proxy = shareOf((l) => l.mapping === "proxy");
  // Only with a line compared: "compared 0%" beside a company with none this period says nothing the card does not.
  const mix = fold?.mix && fold.mix.comparedLines > 0 ? fold.mix : null;
  const oneLine = fold != null && oneLineMarket(fold.lines.filter((l) => l.compared)) != null;
  const compared = mix ? (elim.length ? mixBar(fold!, "current").comparedShare : mix.coverage.current) : null;
  // The identity's coverage, whatever the line's own basis: the bracket must read what "Covers x%" reads —
  // and, beside a before-eliminations share, the current period's on that basis too, so both periods compare.
  const comparedPrior = mix ? mix.coverage.prior : null;
  const pct0 = (x: number) => `${Math.round(x * 100)}%`;
  const head = d.kind === "odm" ? "Largest disclosed line" : "Largest region line";
  const revenue = `${d.linesBasis === "parent" ? "parent revenue" : "revenue"}${elim.length ? " before eliminations" : ""}`;
  const shares = [
    // "export-linked 0%" beside an ODM would read as "exports nothing"; its
    // link is the proxy clause, so a zero is left out where a proxy line exists.
    ...(linked > 0 || !hasProxy ? [`export-linked ${pct0(linked)}`] : []),
    ...(hasProxy ? [`compared via a proxy ${pct0(proxy)}`] : []),
    ...(compared != null
      ? [
          `compared ${pct0(compared)}${
            comparedPrior == null
              ? ""
              : elim.length
                ? ` (after eliminations: ${pct0(mix!.coverage.current)} of ${d.current.label} revenue, ${pct0(comparedPrior)} of ${d.prior.label})`
                : ` (${d.prior.label} ${pct0(comparedPrior)})`
          }`,
        ]
      : []),
  ];
  const parts = [
    `${head}: ${shortLineLabel(top.label)} ${pct0(share)} of ${d.current.label} ${revenue}${prior != null ? ` (${d.prior.label} ${pct0(prior)})` : ""}`,
    ...shares.map((x, i) => (i === 0 ? `${d.current.label}: ${x}` : x)),
  ];
  const titleParts = [
    `${top.label}.`,
    ...(d.linesBasis === "parent" ? ["Parent (separate) basis: shares of the parent company's own revenue, not consolidated revenue."] : []),
    ...(elim.length
      ? [
          `Before eliminations: shares of the positive lines' gross sum, as the revenue bar draws them; ${andList(elim.map((l) => shortLineLabel(l.label).toLowerCase()))} (${krwMn(elim.reduce((t, l) => t + l.current, 0))}) cannot be a share. A line that includes sales inside the group (a parent's sales to its own subsidiaries) is gross of what that line removes, so its share of consolidated revenue would overstate it.`,
        ]
      : []),
    "Export-linked: overseas lines Korean exports can feed, as the revenue table declares them — mapped to an export region or exported with no comparator.",
    ...(hasProxy
      ? ["Compared via a proxy: lines whose export destinations are not disclosed (an ODM sells mostly to brand owners, who do any exporting; or its own export share is not given), compared with a stand-in series; not counted as export-linked."]
      : []),
    // One compared line has no mix and so no weights (Cosmax, Kolmar Korea, C&C, Genic): the bracket is only the
    // identity's "Covers". The wording keys on the number of lines, as the cells do (oneLineMarket).
    elim.length
      ? oneLine
        ? `Compared: lines in the market comparison, ${d.current.label}, before eliminations as the bar draws them; in brackets their share of ${d.current.label} and ${d.prior.label} revenue after eliminations, the basis of the identity's "Covers" (its ${d.prior.label} share).`
        : `Compared: lines in the market comparison, ${d.current.label}, before eliminations as the bar draws them; in brackets their share of ${d.current.label} and ${d.prior.label} revenue after eliminations, the basis the comparison weights by (the identity's "Covers" is the ${d.prior.label} share).`
      : oneLine
        ? `Compared: lines in the market comparison, ${d.current.label}; in brackets ${d.prior.label}, the period of the identity's "Covers".`
        : `Compared: lines in the market comparison, ${d.current.label}; in brackets ${d.prior.label}, the period the comparison weights by (the identity's "Covers").`,
  ];
  return {
    text: parts.join(" · "),
    faint: false,
    bar: share,
    tick: prior,
    derived: top.derived ? [`${shortLineLabel(top.label)}: ${top.derived}`] : [],
    title: titleParts.join(" "),
    barOf: revenue,
    tone: "neutral",
  };
}

export function concentrationRows(d: CompanyDriver, fold: CompanyFold | null): ConcentrationRows {
  return { customers: customerLine(d.customers), region: regionLine(d, fold) };
}
