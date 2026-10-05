import type { CompanyDriver, CompanyKind, CustomerConcentration, CustomerFigure, CustomerMeasure, RevenueLine } from "./companyDrivers";
import type { CompanyEntry, CompanyFold, LineFold, MarketRead, NowcastFold, StockExcess } from "./companyFold";
import { SPIKE_GUARD, type FxAverage } from "./fx";
import { formatPct, formatPp, formatUsd } from "./tradeFormat";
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
 * AMBER IS SITUATIONAL (the board's colour rules: tokens in app/globals.css,
 * roles in lib/kbeauty/signal.ts): a withheld or unavailable
 * market, a comparison that is composite-only, figures derived from rounded
 * shares, a weak export link, a price or FX read that failed or carries a
 * corporate-action break. A standing property of the method — a small base,
 * an ODM's World proxy, iFamily SC's undisclosed regional split, a line with
 * no export comparator — is neutral text: amber on every row would say
 * nothing.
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

/** "2026-Q3" → "Q3 2026". */
export function quarterName(q: string | null | undefined): string {
  const m = q ? /^(\d{4})-Q([1-4])$/.exec(q) : null;
  return m ? `Q${m[2]} ${m[1]}` : "—";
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
  value: number | null;
  /** What to print when there is no value. */
  text: string;
  caution: boolean;
  /** Tooltip / detail: the full reason. */
  title: string;
  /** Each unread destination with its months. */
  gaps: string[];
}

/** One market read: a growth rate, or the reason there is none. */
export function marketCellOf(m: MarketRead | null, notCompared?: string): MarketCell {
  if (!m) return { value: null, text: "not compared", caution: false, title: notCompared ?? "No export comparison.", gaps: [] };
  if (m.growth != null) {
    const parts = m.weighted ? m.groups.map((g) => `${g.label} ${formatPct(g.growth)} × ${Math.round((g.weight ?? 0) * 100)}%`) : [];
    return { value: m.growth, text: formatPct(m.growth), caution: false, title: parts.length ? `Weighted by the disclosed category split: ${parts.join(" + ")}` : "", gaps: [] };
  }
  const w = m.withheld;
  const gaps = w?.gaps ?? [];
  switch (w?.kind) {
    case "unread":
      return { value: null, text: "withheld", caution: true, title: w.text, gaps };
    case "unavailable":
      return { value: null, text: "not available", caution: true, title: w.text, gaps };
    case "definition_break":
      return { value: null, text: "not comparable", caution: true, title: w.text, gaps };
    case "small_base":
      return { value: null, text: "small base", caution: false, title: w.text, gaps };
    default:
      return { value: null, text: "—", caution: false, title: "", gaps };
  }
}

export function marketCell(l: LineFold): MarketCell {
  if (!l.compared) {
    const why = l.notCompared ?? "Not export-linked: no export comparison.";
    return { value: null, text: l.exportLinked ? "no comparator" : "not compared", caution: false, title: why, gaps: [] };
  }
  return marketCellOf(l.market);
}

// ─── The table row ──────────────────────────────────────────────────────────

export interface RowCaution {
  label: string;
  title: string;
}

export interface MixCell {
  state: "ok" | "withheld" | "not_disclosed" | "no_usd" | "no_lines";
  /** Market growth at mix, fractional. */
  marketGrowth: number | null;
  outgrowthPp: number | null;
  /** "at H1 2025 mix". */
  weights: string | null;
  /** "4 of 4 lines read" — compared lines whose market growth is in. */
  linesText: string;
  /** Why there is no number, when there is none. */
  reason: string | null;
  caution: boolean;
  /** Tooltip: every withheld line and its gaps. */
  title: string;
}

export interface CompanyGrowthCell {
  /** USD growth of the compared lines (an ODM's Korea entity), fractional; null when nothing is compared or USD is withheld. */
  usd: number | null;
  krw: number | null;
  /** Short, for the cell: "77% of 2Q25 revenue" / "Korea entity · 64% of H1 2025 revenue" / "no regional split". */
  scope: string;
  /** Full, for the tooltip. */
  basis: string;
  /** The filing's total revenue growth, USD — never in the identity, printed faint beside it. */
  total: number | null;
  reason: string | null;
}

export interface NowcastCell {
  head: string;
  value: number | null;
  sub: string;
  caution: boolean;
  title: string;
}

export interface RowModel {
  companyGrowth: CompanyGrowthCell;
  mix: MixCell;
  nowcast: NowcastCell;
  cautions: RowCaution[];
}

/**
 * How many compared lines have a market rate. "read" when every missing one
 * is a read gap (the usual case while a backfill runs), "compared" otherwise
 * — a small export base or a code change is not something a read will fix.
 */
function linesIn(fold: CompanyFold): { n: number; of: number; text: string } {
  const cmp = fold.lines.filter((l) => l.compared);
  const n = cmp.filter((l) => l.market?.growth != null).length;
  const allRead = cmp.every((l) => l.market?.growth != null || l.market?.withheld?.kind === "unread" || l.market?.withheld?.kind === "unavailable");
  return { n, of: cmp.length, text: `${n} of ${cmp.length} line${cmp.length === 1 ? "" : "s"} ${allRead ? "read" : "with a market rate"}` };
}

const FX_REASON = "USD/KRW average not available";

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
  if (!f.mix || !n) {
    const none = !f.mix;
    return {
      usd: null,
      krw: null,
      scope: none ? "no regional split" : "no compared line",
      basis: `${none ? "No regional revenue split is disclosed" : "No line has an export comparator"}, so no revenue is compared. Total revenue growth is shown for reference.`,
      total,
      reason: total == null ? FX_REASON : null,
    };
  }
  const usd = f.mix.company.usd.growth;
  const share = `${Math.round(f.mix.coverage.prior * 100)}% of ${f.prior.label} revenue`;
  const odm = e.record.kind === "odm";
  const lines = `${n} compared line${n === 1 ? "" : "s"}`;
  return {
    usd,
    krw: f.mix.company.krw.growth,
    scope: odm ? `${n === 1 ? "Korea entity" : "Korea entities"} · ${share}` : share,
    basis: `${odm ? `The Korea ${n === 1 ? "entity" : "entities"} only (${lines})` : `The ${lines} together`}, ${share}: the revenue the market comparison covers, not total revenue.`,
    total,
    reason: usd == null ? FX_REASON : null,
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

export function mixCell(e: CompanyEntry): MixCell {
  const f = e.fold;
  if (f.disclosure === "not_disclosed" || !f.mix) {
    return {
      state: "not_disclosed",
      marketGrowth: null,
      outgrowthPp: null,
      weights: null,
      linesText: "",
      reason: "Regional split not disclosed",
      caution: false,
      title: "The company discloses no revenue by destination, so there is no mix to weigh exports by.",
    };
  }
  const m = f.mix;
  const li = linesIn(f);
  const weights = `at ${f.prior.label} mix`;
  if (!m.comparedLines) {
    return { state: "no_lines", marketGrowth: null, outgrowthPp: null, weights, linesText: li.text, reason: "No line has an export comparator", caution: false, title: "" };
  }
  if (m.marketGrowth == null) {
    const withheld = f.lines.filter((l) => l.compared && l.market?.growth == null);
    const caution = withheld.some((l) => {
      const k = l.market?.withheld?.kind;
      return k === "unread" || k === "unavailable" || k === "definition_break";
    });
    const title = withheld
      .map((l) => {
        const c = marketCell(l);
        return `${l.label}: ${c.title}${c.gaps.length ? ` ${c.gaps.join("; ")}.` : ""}`;
      })
      .join("\n");
    return { state: "withheld", marketGrowth: null, outgrowthPp: null, weights, linesText: li.text, reason: "Withheld", caution, title };
  }
  if (m.outgrowthPp == null) {
    return {
      state: "no_usd",
      marketGrowth: m.marketGrowth,
      outgrowthPp: null,
      weights,
      linesText: li.text,
      reason: "USD growth not available",
      caution: true,
      title: f.gaps.filter((g) => g.startsWith("USD/KRW")).join("\n"),
    };
  }
  return { state: "ok", marketGrowth: m.marketGrowth, outgrowthPp: m.outgrowthPp, weights, linesText: li.text, reason: null, caution: false, title: m.currentWeights.note ?? "" };
}

/**
 * The quarter-so-far market reading. A market reading at the company's latest
 * mix, NOT a revenue estimate — the card says so in the fold's own words.
 */
export function nowcastCell(n: NowcastFold | null, exportsMessage?: string): NowcastCell {
  if (!n) return { head: "Quarter so far", value: null, sub: "exports not available", caution: true, title: exportsMessage ?? "Korea Customs exports could not be read." };
  if (n.state === "not_disclosed") return { head: "Quarter so far", value: null, sub: "no regional mix to weigh", caution: false, title: n.note };
  if (n.state === "no_data") return { head: `${quarterName(n.quarter)} so far`, value: null, sub: "no month banked yet", caution: false, title: n.note };
  const months = `${n.months} of ${n.of} months`;
  if (n.state === "partial" || n.marketGrowth == null) {
    const read = n.lines.filter((l) => l.market.growth != null).length;
    return {
      head: `${quarterName(n.quarter)} so far`,
      value: null,
      sub: `withheld · ${read} of ${n.lines.length} lines read · ${months}`,
      caution: true,
      title: [n.note, ...n.gaps].join("\n"),
    };
  }
  return { head: `${quarterName(n.quarter)} so far`, value: n.marketGrowth, sub: `its markets · ${months}`, caution: false, title: n.note };
}

/**
 * Row-level cautions, each a short label with its reason. Only what is
 * situational for THIS company's read — see the module note.
 */
export function rowCautions(e: CompanyEntry): RowCaution[] {
  const out: RowCaution[] = [];
  const f = e.fold;
  if (e.record.confidence === "likely") {
    out.push({ label: "Derived shares", title: `The regional amounts are derived, not printed: ${e.record.basis}` });
  }
  if (f.mix && f.mix.comparedLines > 0 && f.mix.compositeShare >= 0.999) {
    out.push({
      label: "Composite only",
      title: "Every compared line spans several export regions in undisclosed proportions, so each comparator is a sum whose own country mix stands in for the company's.",
    });
  }
  const weak = f.lines.filter((l) => l.compared && l.weakLink);
  if (weak.length) out.push({ label: weak.length === 1 ? "Weak export link" : `${weak.length} weak export links`, title: weak.map((l) => `${l.label}: ${l.weakLink}`).join("\n") });
  const fxGaps = f.gaps.filter((g) => g.startsWith("USD/KRW"));
  if (fxGaps.length) out.push({ label: "FX withheld", title: fxGaps.join("\n") });
  if (e.stock.error) out.push({ label: "Price not read", title: e.stock.error });
  const priceNotes = [...e.stock.cautions, ...(e.stock.spark?.startNote?.caution ? [e.stock.spark.startNote.text] : [])];
  if (priceNotes.length) out.push({ label: "Price data note", title: priceNotes.join("\n") });
  return out;
}

export function rowModel(e: CompanyEntry, exportsMessage?: string): RowModel {
  return { companyGrowth: companyGrowthCell(e), mix: mixCell(e), nowcast: nowcastCell(e.nowcast, exportsMessage), cautions: rowCautions(e) };
}

/** The excess for one period id, or null. */
export function excess(stock: StockExcess, id: "1m" | "3m" | "ytd" | "1y"): StockExcess["periods"][number] | null {
  return stock.periods.find((p) => p.id === id) ?? null;
}

// ─── The driver card ────────────────────────────────────────────────────────

/**
 * The card's lead sentence: the fold's own templated sentence when every
 * number is in; otherwise a templated sentence that says what is missing and
 * why, with the numbers that ARE in. Deterministic, never generated text.
 */
export function readsAs(e: CompanyEntry): { text: string; limit: string | null } {
  const f = e.fold;
  if (f.readsAs) return f.readsAs;
  const span = `${f.current.label} against ${f.prior.label}`;
  if (f.disclosure === "not_disclosed") {
    const g = f.total.usd.growth;
    return {
      text:
        `${f.name} discloses no regional revenue split, so there is no mix to weigh exports by. ` +
        (g != null ? `Its total revenue ${moved(g)} in USD (${span}).` : "Its USD revenue growth is not available."),
      limit: null,
    };
  }
  const m = f.mix;
  const odm = e.record.kind === "odm";
  // Same label as the fold's sentence: the compared lines, not every
  // export-linked one (a line with no comparator is outside the number).
  const who = odm ? `${f.name}'s Korea-entity revenue` : `${f.name}'s compared revenue (the lines with an export comparator)`;
  const own = m?.company.usd.growth != null ? `${who} ${moved(m.company.usd.growth)} in USD (${span}).` : `${who}: USD growth is not available.`;
  if (!m || !m.comparedLines) return { text: `${own} No line has an export comparator.`, limit: null };
  if (m.marketGrowth == null) {
    const withheld = f.lines.filter((l) => l.compared && l.market?.growth == null);
    const unread = withheld.filter((l) => l.market?.withheld?.kind === "unread");
    const names = andList(withheld.map((l) => shortLineLabel(l.label)));
    const why =
      unread.length === withheld.length
        ? `until every destination behind ${names} has been read`
        : `because ${names} ${withheld.length === 1 ? "has" : "have"} no market rate (see the line notes)`;
    return { text: `${own} Market growth at its ${f.prior.label} mix is withheld ${why}; nothing is estimated in the meantime.`, limit: null };
  }
  return { text: `${own} USD/KRW for one of the periods is not available, so the difference is not computed.`, limit: null };
}

export interface ContributionTotals {
  companyPp: number | null;
  marketPp: number | null;
  outgrowthPp: number | null;
}

/**
 * The sum row under the lines. With base-period weights the lines'
 * contributions add up exactly to these (the fold pins it); the card prints
 * the fold's own totals, not a re-summation.
 */
export function contributionTotals(f: CompanyFold): ContributionTotals | null {
  const m = f.mix;
  if (!m || !m.comparedLines) return null;
  return {
    companyPp: m.company.usd.growth == null ? null : m.company.usd.growth * 100,
    marketPp: m.marketGrowth == null ? null : m.marketGrowth * 100,
    outgrowthPp: m.outgrowthPp,
  };
}

/** "₩1,481.6 per US$ — H1 2026: mean of 128 daily closes (Yahoo KRW=X)". */
export function fxText(f: FxAverage | null, label: string): { text: string; caution: boolean } {
  if (!f || f.rate == null) return { text: `${label}: withheld — ${f?.withheld ?? "not read"}`, caution: true };
  const dropped = f.dropped.length
    ? ` ${f.dropped.length} close${f.dropped.length === 1 ? "" : "s"} more than ${Math.round(SPIKE_GUARD * 100)}% from the month's median dropped.`
    : "";
  return {
    text: `${label}: ₩${f.rate.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} per US$, mean of ${f.closes} daily closes (Yahoo ${f.symbol}).${dropped}`,
    caution: false,
  };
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
export const COMPANIES_IDENTITY = "Compared revenue growth = market growth at its mix + outgrowth";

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
  customers: ConcentrationLine;
  region: ConcentrationLine;
  /** The footnote on the 10% rule, printed once under the block. */
  footnote: string;
}

export const TEN_PCT_FOOTNOTE =
  "The notes must disclose a customer at 10% of revenue or more (K-IFRS 1108, IFRS 8 ¶34), and seldom name it; the business section sometimes names smaller ones or gives a top-three or top-five share. 'No customer at 10% or more' means none that large, not none.";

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

/** The customer line, from the declared field. */
export function customerLine(c: CustomerConcentration): ConcentrationLine {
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
  return { text: "Customers: not recorded", faint: true, bar: null, tick: null, derived, title, tone: "neutral" };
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
 * eliminations, the bracket says its basis in the identity's own words
 * ("65% of H1 2025 revenue"), so the two bases are never read as one.
 */
export function regionLine(d: CompanyDriver, fold: CompanyFold | null): ConcentrationLine {
  if (d.regionalSplit === "not_disclosed") {
    return { text: "No regional split disclosed", faint: true, bar: null, tick: null, derived: [], title: "", tone: "neutral" };
  }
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
  const compared = fold?.mix ? (elim.length ? mixBar(fold, "current").comparedShare : fold.mix.coverage.current) : null;
  // The identity's coverage, whatever the line's own basis: the bracket must read what "Covers x%" reads.
  const comparedPrior = fold?.mix ? fold.mix.coverage.prior : null;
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
            comparedPrior == null ? "" : elim.length ? ` (${pct0(comparedPrior)} of ${d.prior.label} revenue)` : ` (${d.prior.label} ${pct0(comparedPrior)})`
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
      ? ["Compared via a proxy: lines whose export destinations are not disclosed (an ODM sells to brand owners who export onward, or its own export share is not given), compared with a stand-in series; not counted as export-linked."]
      : []),
    elim.length
      ? `Compared: lines in the market comparison, ${d.current.label}, before eliminations as the bar draws them; in brackets their share of ${d.prior.label} revenue after eliminations, the period and basis the comparison weights by (the identity's "Covers").`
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
  return { customers: customerLine(d.customers), region: regionLine(d, fold), footnote: TEN_PCT_FOOTNOTE };
}
