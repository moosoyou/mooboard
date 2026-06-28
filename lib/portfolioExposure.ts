import type { CatalystCalendarRow } from "./biopharma/catalystCalendarTypes";
import type { BiopharmaEvent } from "./biopharma/types";
import { buildPortfolioComposition, type CompositionAxis, type PortfolioComposition } from "./portfolioComposition";

export type { CompositionAxis, CompositionBucket, PortfolioComposition } from "./portfolioComposition";

export interface PortfolioExposureInputRow {
  id: string;
  symbol: string;
  ccy: string;
  mktValue: number;
  costValue: number;
  dayPL: number;
  totalPL: number;
  totalPLPct: number;
}

export interface PortfolioExposurePosition {
  symbol: string;
  value: number;
  weight: number;
  dayPL: number;
  /** Single-name contribution to total portfolio day move, in basis points. */
  dayContributionBps: number;
  totalPL: number;
  totalPLPct: number;
}

export interface PortfolioCurrencyExposure {
  currency: string;
  value: number;
  weight: number;
  count: number;
}

export interface PortfolioBiopharmaHoldingLink {
  symbol: string;
  value: number;
  weight: number;
  tapeEvents: BiopharmaEvent[];
  catalystRows: CatalystCalendarRow[];
}

export interface PortfolioBiopharmaLinkSummary {
  linkedHoldingCount: number;
  linkedValue: number;
  linkedWeight: number;
  tapeEventCount: number;
  catalystCount: number;
  calendarGradeCount: number;
  timingToVerifyCount: number;
  officialVerifyCount: number;
  holdings: PortfolioBiopharmaHoldingLink[];
  chips: string[];
}

export type PortfolioAttentionKind =
  | "concentration"
  | "day-driver"
  | "bio-signal"
  | "data-quality"
  | "currency";

export type PortfolioAttentionSeverity = "info" | "watch" | "high";

export interface PortfolioAttentionItem {
  id: string;
  kind: PortfolioAttentionKind;
  severity: PortfolioAttentionSeverity;
  symbol?: string;
  title: string;
  detail: string;
  route?: string;
}

export interface PortfolioExposureContext {
  events?: BiopharmaEvent[];
  calendarRows?: CatalystCalendarRow[];
  /**
   * True when the input `mktValue`s are already normalized to a single base
   * currency (Portfolio page FX-converts). Home passes native, un-converted
   * values, so for a multi-currency book the weights are NOT comparable — the
   * derived brief line / concentration cue suppress any % claim in that case.
   */
  fxConverted?: boolean;
  /** Symbol → sourced GICS sector (Yahoo). Missing → bucketed by asset class. */
  sectorBySymbol?: Record<string, string | undefined>;
  /** Symbol → USD market cap (sourced). Missing → size "Unclassified". */
  marketCapBySymbol?: Record<string, number | undefined>;
}

export interface PortfolioClassificationCoverage {
  sectorClassifiedCount: number;
  sectorUnclassifiedCount: number;
  sectorClassifiedWeight: number;
  sectorUnclassifiedSymbols: string[];
  sizeClassifiedCount: number;
  sizeUnclassifiedCount: number;
  sizeClassifiedWeight: number;
  sizeUnclassifiedSymbols: string[];
}

export type PortfolioRiskCategory = "concentration" | "data" | "fx" | "classification" | "biopharma";

export interface PortfolioRiskFlag {
  id: string;
  severity: "info" | "watch" | "elevated";
  category: PortfolioRiskCategory;
  priority: number;
  label: string;
  metric: string;
  threshold: string;
  rationale: string;
  implication: string;
  basis: string;
}

export interface PortfolioExposureSummary {
  connected: boolean;
  holdingCount: number;
  pricedCount: number;
  totalValue: number;
  topPosition: PortfolioExposurePosition | null;
  topThreeWeight: number;
  concentrationLabel: "not-connected" | "balanced" | "focused" | "concentrated";
  largestDayDriver: PortfolioExposurePosition | null;
  largestTotalPLDriver: PortfolioExposurePosition | null;
  currencyExposure: PortfolioCurrencyExposure[];
  biopharmaLinks: PortfolioBiopharmaLinkSummary;
  classificationCoverage: PortfolioClassificationCoverage;
  /**
   * True when computed weights can be trusted as portfolio shares. False only
   * for a multi-currency book whose values were not FX-normalized (Home native
   * values) — consumers must not present a concentration % in that case.
   */
  weightsReliable: boolean;
  /** One concise, deterministic PM sentence for the Home Exposure Lens. */
  homeBriefLine: string;
  /**
   * Deterministic, source-backed "what to look at" cues for the book, ordered by
   * kind (data-quality → concentration → bio-signal → day-driver → currency).
   * Empty when no holdings are connected. Never derived from watchlists.
   */
  attentionQueue: PortfolioAttentionItem[];
  /** Quantified, NFA-safe portfolio risk diagnostics. */
  riskFlags: PortfolioRiskFlag[];
  /**
   * Value-weighted composition with day-P&L attribution across sourced axes
   * (sector / listing geography / size / catalyst). Honest "Unclassified"
   * buckets for anything we can't source. Only meaningful when `weightsReliable`.
   */
  composition: PortfolioComposition;
  chips: string[];
}

function safeWeight(value: number, total: number): number {
  return total > 0 ? value / total : 0;
}

function concentrationLabel(topWeight: number, topThreeWeight: number, holdingCount: number): PortfolioExposureSummary["concentrationLabel"] {
  if (holdingCount === 0) return "not-connected";
  if (topWeight >= 0.4 || topThreeWeight >= 0.75) return "concentrated";
  if (topWeight >= 0.25 || topThreeWeight >= 0.55) return "focused";
  return "balanced";
}

function normalizeTicker(value: string | null | undefined): string {
  return (value ?? "").trim().toUpperCase();
}

function pctRound(weight: number): number {
  return Math.round(weight * 100);
}

function dayContributionBps(dayPL: number, totalValue: number, totalDayPL: number): number {
  const priorTotal = totalValue - totalDayPL;
  return priorTotal > 0 ? (dayPL / priorTotal) * 10000 : 0;
}

function buildClassificationCoverage(
  priced: PortfolioExposureInputRow[],
  totalValue: number,
  context: PortfolioExposureContext,
): PortfolioClassificationCoverage {
  const sectorBySymbol = context.sectorBySymbol ?? {};
  const capBySymbol = context.marketCapBySymbol ?? {};
  let sectorClassifiedCount = 0;
  let sectorClassifiedValue = 0;
  let sizeClassifiedCount = 0;
  let sizeClassifiedValue = 0;
  const sectorUnclassifiedSymbols: string[] = [];
  const sizeUnclassifiedSymbols: string[] = [];

  for (const row of priced) {
    const symbol = normalizeTicker(row.symbol);
    const sector = sectorBySymbol[symbol];
    if (sector) {
      sectorClassifiedCount += 1;
      sectorClassifiedValue += row.mktValue;
    } else {
      sectorUnclassifiedSymbols.push(symbol);
    }

    const cap = capBySymbol[symbol];
    if (cap != null && Number.isFinite(cap) && cap > 0) {
      sizeClassifiedCount += 1;
      sizeClassifiedValue += row.mktValue;
    } else {
      sizeUnclassifiedSymbols.push(symbol);
    }
  }

  return {
    sectorClassifiedCount,
    sectorUnclassifiedCount: sectorUnclassifiedSymbols.length,
    sectorClassifiedWeight: safeWeight(sectorClassifiedValue, totalValue),
    sectorUnclassifiedSymbols,
    sizeClassifiedCount,
    sizeUnclassifiedCount: sizeUnclassifiedSymbols.length,
    sizeClassifiedWeight: safeWeight(sizeClassifiedValue, totalValue),
    sizeUnclassifiedSymbols,
  };
}

/**
 * Concentration weight at/above which the brief leads with the top holding.
 * Aligned with the concentration attention cue so the two surfaces agree.
 */
const CONCENTRATION_BRIEF_WEIGHT = 0.5;

/**
 * Deterministic one-line PM brief for the Home Exposure Lens. Derived only from
 * already-computed, source-backed summary fields — no AI wording, no sector/theme
 * inference, no watchlist input. Never asserts a % when weights are unreliable.
 */
function buildHomeBriefLine(params: {
  connected: boolean;
  pricedCount: number;
  weightsReliable: boolean;
  topPosition: PortfolioExposurePosition | null;
  linkedHoldingCount: number;
  linkedWeight: number;
}): string {
  const { connected, pricedCount, weightsReliable, topPosition, linkedHoldingCount, linkedWeight } = params;
  if (!connected) return "No portfolio weights connected yet";
  if (pricedCount === 0 || !topPosition) return "Holdings connected · quotes pending for weighted exposure";
  if (!weightsReliable) return "Holdings connected · open Portfolio for FX-weighted exposure";

  const hasBioLink = linkedHoldingCount > 0 && linkedWeight > 0;
  if (topPosition.weight >= CONCENTRATION_BRIEF_WEIGHT) {
    const lead = `${topPosition.symbol} drives ${pctRound(topPosition.weight)}%`;
    return hasBioLink ? `${lead} · bio-linked exposure ${pctRound(linkedWeight)}%` : `${lead} of portfolio exposure`;
  }
  if (hasBioLink) return `Bio-linked holdings represent ${pctRound(linkedWeight)}% of portfolio`;
  return "Portfolio connected · no exact bio signal links";
}

function buildBiopharmaLinkSummary(
  rows: PortfolioExposureInputRow[],
  context: PortfolioExposureContext,
  totalValue: number,
): PortfolioBiopharmaLinkSummary {
  const eventsBySymbol = new Map<string, BiopharmaEvent[]>();
  for (const event of context.events ?? []) {
    const symbol = normalizeTicker(event.symbol);
    if (!symbol) continue;
    const current = eventsBySymbol.get(symbol) ?? [];
    current.push(event);
    eventsBySymbol.set(symbol, current);
  }

  const catalystsBySymbol = new Map<string, CatalystCalendarRow[]>();
  for (const row of context.calendarRows ?? []) {
    const symbol = normalizeTicker(row.symbol);
    if (!symbol) continue;
    const current = catalystsBySymbol.get(symbol) ?? [];
    current.push(row);
    catalystsBySymbol.set(symbol, current);
  }

  const valueBySymbol = new Map<string, number>();
  for (const row of rows) {
    const symbol = normalizeTicker(row.symbol);
    if (!symbol || !Number.isFinite(row.mktValue) || row.mktValue <= 0) continue;
    valueBySymbol.set(symbol, (valueBySymbol.get(symbol) ?? 0) + row.mktValue);
  }

  const uniqueHoldingSymbols = [...valueBySymbol.keys()];
  const holdings = uniqueHoldingSymbols
    .map((symbol) => ({
      symbol,
      value: valueBySymbol.get(symbol) ?? 0,
      weight: safeWeight(valueBySymbol.get(symbol) ?? 0, totalValue),
      tapeEvents: eventsBySymbol.get(symbol) ?? [],
      catalystRows: catalystsBySymbol.get(symbol) ?? [],
    }))
    .filter((item) => item.tapeEvents.length > 0 || item.catalystRows.length > 0);

  const tapeEventCount = holdings.reduce((acc, item) => acc + item.tapeEvents.length, 0);
  const catalystCount = holdings.reduce((acc, item) => acc + item.catalystRows.length, 0);
  const allCatalysts = holdings.flatMap((item) => item.catalystRows);
  const calendarGradeCount = allCatalysts.filter((row) => row.sourceStatus === "calendar-grade").length;
  const timingToVerifyCount = allCatalysts.filter((row) => row.sourceStatus === "timing-to-verify").length;
  const officialVerifyCount = allCatalysts.filter((row) => row.sourceStatus === "official-verify").length;

  const linkedValue = holdings.reduce((acc, item) => acc + item.value, 0);
  const linkedWeight = safeWeight(linkedValue, totalValue);

  const chips: string[] = [];
  if (holdings.length > 0) chips.push(`${holdings.length} bio-linked holding${holdings.length === 1 ? "" : "s"}`);
  if (linkedWeight > 0) chips.push(`${Math.round(linkedWeight * 100)}% bio signal weight`);
  if (tapeEventCount > 0) chips.push(`${tapeEventCount} tape event${tapeEventCount === 1 ? "" : "s"}`);
  if (catalystCount > 0) chips.push(`${catalystCount} catalyst${catalystCount === 1 ? "" : "s"}`);
  if (timingToVerifyCount > 0) chips.push(`${timingToVerifyCount} timing verify`);

  return {
    linkedHoldingCount: holdings.length,
    linkedValue,
    linkedWeight,
    tapeEventCount,
    catalystCount,
    calendarGradeCount,
    timingToVerifyCount,
    officialVerifyCount,
    holdings,
    chips,
  };
}

/** Top holding weight at/above which concentration is escalated to "high". */
const CONCENTRATION_HIGH_WEIGHT = 0.65;
/** Top-sector weights for the sector-concentration cue (mirrors holding cue). */
const SECTOR_CONCENTRATION_WATCH = 0.4;
const SECTOR_CONCENTRATION_HIGH = 0.6;
/** Minimum classified coverage before a sector-concentration cue is trustworthy
 * — suppress it when too much of the book is Unclassified (avoids overstating a
 * sector tilt computed over a thinly-classified book). */
const SECTOR_COVERAGE_MIN = 0.7;
/** Most cues a single book should surface before it becomes noise. */
const MAX_ATTENTION_ITEMS = 5;

function plural(n: number, singular: string, pluralLabel = `${singular}s`): string {
  return `${n} ${n === 1 ? singular : pluralLabel}`;
}

/**
 * Deterministic, source-backed attention queue for a book. Items are pushed in a
 * fixed kind order (data-quality → concentration → bio-signal → day-driver →
 * currency) so the output is stable. No AI scoring, no sector/theme inference,
 * no watchlist input, and no fabricated currency/amount on the day-driver cue.
 */
function buildAttentionQueue(params: {
  holdingCount: number;
  pricedCount: number;
  weightsReliable: boolean;
  topPosition: PortfolioExposurePosition | null;
  largestDayDriver: PortfolioExposurePosition | null;
  biopharmaLinks: PortfolioBiopharmaLinkSummary;
  knownCurrencies: PortfolioCurrencyExposure[];
  sectorAxis: CompositionAxis;
}): PortfolioAttentionItem[] {
  const { holdingCount, pricedCount, weightsReliable, topPosition, largestDayDriver, biopharmaLinks, knownCurrencies, sectorAxis } = params;
  if (holdingCount === 0) return [];

  const items: PortfolioAttentionItem[] = [];

  // 1) Data-quality blockers / caveats.
  if (pricedCount === 0) {
    items.push({
      id: "data-quality:unpriced",
      kind: "data-quality",
      severity: "watch",
      title: "Quotes pending",
      detail: "Quotes pending for weighted exposure",
      route: "/portfolio",
    });
  } else {
    if (pricedCount < holdingCount) {
      items.push({
        id: "data-quality:partial-unpriced",
        kind: "data-quality",
        severity: "info",
        title: "Quotes pending",
        detail: `${plural(holdingCount - pricedCount, "holding")} unpriced`,
        route: "/portfolio",
      });
    }
    if (!weightsReliable) {
      items.push({
        id: "data-quality:fx",
        kind: "data-quality",
        severity: "info",
        title: "FX weighting",
        detail: "Open Portfolio for base-currency weighting",
        route: "/portfolio",
      });
    }
  }

  // 2) Concentration — only when weights can be trusted.
  if (weightsReliable && topPosition && topPosition.weight >= CONCENTRATION_BRIEF_WEIGHT) {
    items.push({
      id: "concentration",
      kind: "concentration",
      severity: topPosition.weight >= CONCENTRATION_HIGH_WEIGHT ? "high" : "watch",
      symbol: topPosition.symbol,
      title: `${topPosition.symbol} concentration`,
      detail: `${pctRound(topPosition.weight)}% of priced portfolio value`,
      route: "/portfolio",
    });
  }

  // 2b) Sector concentration — sourced classification, same concentration kind.
  // Suppressed unless classification coverage is high enough to be trustworthy.
  const topSector = sectorAxis.topBucket;
  if (
    weightsReliable &&
    topSector &&
    sectorAxis.classifiedWeight >= SECTOR_COVERAGE_MIN &&
    topSector.weight >= SECTOR_CONCENTRATION_WATCH
  ) {
    items.push({
      id: "sector-concentration",
      kind: "concentration",
      severity: topSector.weight >= SECTOR_CONCENTRATION_HIGH ? "high" : "watch",
      title: `${topSector.label} concentration`,
      detail: `${pctRound(topSector.weight)}% of book in ${topSector.label}`,
      route: "/portfolio",
    });
  }

  // 3) Bio-signal overlap — exact held-symbol links only.
  if (biopharmaLinks.linkedHoldingCount > 0) {
    const topLinked = [...biopharmaLinks.holdings].sort((a, b) => b.weight - a.weight)[0];
    const coverage = biopharmaLinks.catalystCount > 0
      ? plural(biopharmaLinks.catalystCount, "catalyst row")
      : plural(biopharmaLinks.tapeEventCount, "tape event");
    // Weight % is only trustworthy on an FX-normalized book; otherwise state the
    // count (currency-agnostic) so we never imply an unreliable share.
    const linkLabel = weightsReliable
      ? `${pctRound(biopharmaLinks.linkedWeight)}% linked`
      : `${plural(biopharmaLinks.linkedHoldingCount, "holding")} linked`;
    items.push({
      id: "bio-signal",
      kind: "bio-signal",
      severity: "info",
      symbol: topLinked?.symbol,
      title: "Bio signal overlap",
      detail: `${linkLabel} · ${coverage}`,
      route: "/biopharma/catalyst",
    });
  }

  // 4) Day driver — direction is source-backed; no fabricated currency/amount.
  if (largestDayDriver && Number.isFinite(largestDayDriver.dayPL) && largestDayDriver.dayPL !== 0) {
    items.push({
      id: "day-driver",
      kind: "day-driver",
      severity: "info",
      symbol: largestDayDriver.symbol,
      title: `${largestDayDriver.symbol} day driver`,
      detail: `Largest single-name day move (${largestDayDriver.dayPL > 0 ? "gain" : "loss"})`,
      route: "/portfolio",
    });
  }

  // 5) Currency mix — state the mix, do not overstate FX risk.
  if (knownCurrencies.length > 1) {
    const codes = knownCurrencies.map((c) => c.currency);
    const shown = codes.slice(0, 3).join(" + ");
    items.push({
      id: "currency",
      kind: "currency",
      severity: "info",
      title: "Currency mix",
      detail: codes.length > 3 ? `${shown} + ${codes.length - 3} more` : shown,
      route: "/portfolio",
    });
  }

  return items.slice(0, MAX_ATTENTION_ITEMS);
}

function buildRiskFlags(params: {
  holdingCount: number;
  pricedCount: number;
  weightsReliable: boolean;
  topPosition: PortfolioExposurePosition | null;
  topThreeWeight: number;
  currencyExposure: PortfolioCurrencyExposure[];
  classificationCoverage: PortfolioClassificationCoverage;
  biopharmaLinks: PortfolioBiopharmaLinkSummary;
}): PortfolioRiskFlag[] {
  const {
    holdingCount,
    pricedCount,
    weightsReliable,
    topPosition,
    topThreeWeight,
    currencyExposure,
    classificationCoverage,
    biopharmaLinks,
  } = params;
  if (holdingCount === 0) return [];

  const flags: PortfolioRiskFlag[] = [];
  const topWeight = topPosition?.weight ?? 0;

  if (pricedCount === 0) {
    flags.push({
      id: "risk:data-unpriced",
      severity: "watch",
      category: "data",
      priority: 10,
      label: "Quote coverage pending",
      metric: `${holdingCount}/${holdingCount} unpriced`,
      threshold: "Shown when no holding has a positive live market value",
      rationale: "No priced holdings are available yet, so portfolio weights and attribution are not shown.",
      implication: "Exposure read-through stays incomplete until live quotes resolve.",
      basis: "Entered holdings + quote availability",
    });
    return flags;
  }

  if (pricedCount < holdingCount) {
    flags.push({
      id: "risk:partial-unpriced",
      severity: "info",
      category: "data",
      priority: 20,
      label: "Partial quote coverage",
      metric: `${holdingCount - pricedCount} unpriced`,
      threshold: "Shown when at least one holding lacks a positive live quote",
      rationale: `${pricedCount}/${holdingCount} holdings have priced market value.`,
      implication: "Weights exclude unpriced rows rather than estimating missing values.",
      basis: "Entered holdings + quote availability",
    });
  }

  if (!weightsReliable) {
    flags.push({
      id: "risk:fx-weighting",
      severity: "info",
      category: "fx",
      priority: 30,
      label: "FX weighting pending",
      metric: "Native values mixed",
      threshold: "Shown when multi-currency values are not base-currency normalized",
      rationale: "Multiple listing currencies are present without base-currency normalization.",
      implication: "Weight percentages are suppressed until the Portfolio view converts values with FX.",
      basis: "Holding currencies + FX normalization status",
    });
    return flags;
  }

  if (topPosition && topWeight >= 0.35) {
    flags.push({
      id: "risk:single-name",
      severity: topWeight >= 0.6 ? "elevated" : "watch",
      category: "concentration",
      priority: topWeight >= 0.6 ? 100 : 90,
      label: "Single-name concentration",
      metric: `${topPosition.symbol} ${pctRound(topWeight)}%`,
      threshold: "Watch ≥35% · Elevated ≥60% of priced portfolio value",
      rationale: `${topPosition.symbol} is ${pctRound(topWeight)}% of priced portfolio value.`,
      implication: "Portfolio-level moves may be dominated by this holding rather than broad book behavior.",
      basis: "Market value / total priced portfolio value",
    });
  }

  if (holdingCount >= 3 && topThreeWeight >= 0.75) {
    flags.push({
      id: "risk:top-three",
      severity: topThreeWeight >= 0.9 ? "elevated" : "watch",
      category: "concentration",
      priority: topThreeWeight >= 0.9 ? 95 : 80,
      label: "Top-heavy book",
      metric: `Top 3 ${pctRound(topThreeWeight)}%`,
      threshold: "Watch ≥75% · Elevated ≥90% in the three largest priced holdings",
      rationale: `The three largest priced positions account for ${pctRound(topThreeWeight)}% of portfolio value.`,
      implication: "Diversification read-through depends heavily on the largest few holdings.",
      basis: "Ranked market-value weights",
    });
  }

  const nonLeadCurrencyWeight = 1 - (currencyExposure[0]?.weight ?? 1);
  if (currencyExposure.length > 1 && nonLeadCurrencyWeight >= 0.25) {
    const mix = currencyExposure.slice(0, 3).map((c) => `${c.currency} ${pctRound(c.weight)}%`).join(" · ");
    flags.push({
      id: "risk:currency-mix",
      severity: nonLeadCurrencyWeight >= 0.45 ? "watch" : "info",
      category: "fx",
      priority: nonLeadCurrencyWeight >= 0.45 ? 70 : 45,
      label: "Currency mix",
      metric: mix,
      threshold: "Shown when non-lead listing currency weight is ≥25%",
      rationale: `${pctRound(nonLeadCurrencyWeight)}% of priced value is outside the largest listing currency bucket.`,
      implication: "Base-currency P&L can move differently from local share-price moves when FX shifts.",
      basis: "Holding listing currency + selected base-currency FX",
    });
  }

  if (classificationCoverage.sectorClassifiedWeight < 0.7 && pricedCount > 0) {
    flags.push({
      id: "risk:sector-coverage",
      severity: "info",
      category: "classification",
      priority: 55,
      label: "Sector read-through incomplete",
      metric: `${pctRound(classificationCoverage.sectorClassifiedWeight)}% classified`,
      threshold: "Shown when exact sector profile coverage is <70% of priced value",
      rationale: `${classificationCoverage.sectorClassifiedCount}/${pricedCount} priced holdings have exact sector profiles.`,
      implication: "Sector concentration may be understated until pending symbols classify.",
      basis: "Exact Yahoo profile match only",
    });
  }

  if (biopharmaLinks.linkedWeight >= 0.35) {
    flags.push({
      id: "risk:bio-linked",
      severity: biopharmaLinks.linkedWeight >= 0.6 ? "watch" : "info",
      category: "biopharma",
      priority: biopharmaLinks.linkedWeight >= 0.6 ? 75 : 50,
      label: "Biopharma signal overlap",
      metric: `${pctRound(biopharmaLinks.linkedWeight)}% linked`,
      threshold: "Shown when exact held-symbol bio signal overlap is ≥35% of priced value",
      rationale: `${biopharmaLinks.linkedHoldingCount} held symbol${biopharmaLinks.linkedHoldingCount === 1 ? "" : "s"} link to ${plural(biopharmaLinks.catalystCount, "catalyst row")}/${plural(biopharmaLinks.tapeEventCount, "tape event")}.`,
      implication: "Clinical, regulatory, or catalyst tape may matter more for portfolio monitoring.",
      basis: "Exact held-symbol links only",
    });
  }

  return flags.sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id)).slice(0, 5);
}

export function buildPortfolioExposureSummary(rows: PortfolioExposureInputRow[], context: PortfolioExposureContext = {}): PortfolioExposureSummary {
  const priced = rows.filter((row) => Number.isFinite(row.mktValue) && row.mktValue > 0);
  const totalValue = priced.reduce((acc, row) => acc + row.mktValue, 0);
  const totalDayPL = priced.reduce((acc, row) => acc + (Number.isFinite(row.dayPL) ? row.dayPL : 0), 0);
  const positions = priced
    .map((row) => ({
      symbol: row.symbol,
      value: row.mktValue,
      weight: safeWeight(row.mktValue, totalValue),
      dayPL: row.dayPL,
      dayContributionBps: dayContributionBps(row.dayPL, totalValue, totalDayPL),
      totalPL: row.totalPL,
      totalPLPct: row.totalPLPct,
    }))
    .sort((a, b) => b.value - a.value);

  const currencyMap = new Map<string, { value: number; count: number }>();
  for (const row of priced) {
    const key = row.ccy || "Unknown";
    const current = currencyMap.get(key) ?? { value: 0, count: 0 };
    current.value += row.mktValue;
    current.count += 1;
    currencyMap.set(key, current);
  }
  const currencyExposure = [...currencyMap.entries()]
    .map(([currency, item]) => ({
      currency,
      value: item.value,
      weight: safeWeight(item.value, totalValue),
      count: item.count,
    }))
    .sort((a, b) => b.value - a.value);

  const topPosition = positions[0] ?? null;
  const topThreeWeight = positions.slice(0, 3).reduce((acc, row) => acc + row.weight, 0);
  const largestDayDriver = [...positions].sort((a, b) => Math.abs(b.dayPL) - Math.abs(a.dayPL))[0] ?? null;
  const largestTotalPLDriver = [...positions].sort((a, b) => Math.abs(b.totalPL) - Math.abs(a.totalPL))[0] ?? null;
  const label = concentrationLabel(topPosition?.weight ?? 0, topThreeWeight, rows.length);

  const chips: string[] = [];
  const biopharmaLinks = buildBiopharmaLinkSummary(rows, context, totalValue);

  const knownCurrencies = currencyExposure.filter((c) => c.currency !== "Unknown");
  const multiCurrency = knownCurrencies.length > 1;
  const weightsReliable = !multiCurrency || context.fxConverted === true;

  const bioLinkedSymbols = new Set(biopharmaLinks.holdings.map((h) => h.symbol));
  const composition = buildPortfolioComposition(rows, {
    sectorBySymbol: context.sectorBySymbol,
    marketCapBySymbol: context.marketCapBySymbol,
    bioLinkedSymbols,
  });
  const classificationCoverage = buildClassificationCoverage(priced, totalValue, context);

  const homeBriefLine = buildHomeBriefLine({
    connected: rows.length > 0,
    pricedCount: priced.length,
    weightsReliable,
    topPosition,
    linkedHoldingCount: biopharmaLinks.linkedHoldingCount,
    linkedWeight: biopharmaLinks.linkedWeight,
  });
  const attentionQueue = buildAttentionQueue({
    holdingCount: rows.length,
    pricedCount: priced.length,
    weightsReliable,
    topPosition,
    largestDayDriver,
    biopharmaLinks,
    knownCurrencies,
    sectorAxis: composition.sector,
  });
  const riskFlags = buildRiskFlags({
    holdingCount: rows.length,
    pricedCount: priced.length,
    weightsReliable,
    topPosition,
    topThreeWeight,
    currencyExposure,
    classificationCoverage,
    biopharmaLinks,
  });

  if (rows.length === 0) chips.push("No portfolio weights connected");
  else {
    chips.push(`${rows.length} holding${rows.length === 1 ? "" : "s"}`);
    if (priced.length < rows.length) chips.push(`${rows.length - priced.length} unpriced`);
    if (topPosition) chips.push(`Top ${topPosition.symbol} ${(topPosition.weight * 100).toFixed(1)}%`);
    if (currencyExposure[0]) chips.push(`${currencyExposure[0].currency} ${(currencyExposure[0].weight * 100).toFixed(0)}% ccy`);
  }

  return {
    connected: rows.length > 0,
    holdingCount: rows.length,
    pricedCount: priced.length,
    totalValue,
    topPosition,
    topThreeWeight,
    concentrationLabel: label,
    largestDayDriver,
    largestTotalPLDriver,
    currencyExposure,
    biopharmaLinks,
    classificationCoverage,
    weightsReliable,
    homeBriefLine,
    attentionQueue,
    riskFlags,
    composition,
    chips,
  };
}
