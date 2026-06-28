import type { CatalystCalendarRow } from "./biopharma/catalystCalendarTypes";
import type { BiopharmaEvent } from "./biopharma/types";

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

export interface PortfolioExposureContext {
  events?: BiopharmaEvent[];
  calendarRows?: CatalystCalendarRow[];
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

export function buildPortfolioExposureSummary(rows: PortfolioExposureInputRow[], context: PortfolioExposureContext = {}): PortfolioExposureSummary {
  const priced = rows.filter((row) => Number.isFinite(row.mktValue) && row.mktValue > 0);
  const totalValue = priced.reduce((acc, row) => acc + row.mktValue, 0);
  const positions = priced
    .map((row) => ({
      symbol: row.symbol,
      value: row.mktValue,
      weight: safeWeight(row.mktValue, totalValue),
      dayPL: row.dayPL,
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
    chips,
  };
}
