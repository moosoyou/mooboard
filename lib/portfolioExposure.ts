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

export function buildPortfolioExposureSummary(rows: PortfolioExposureInputRow[]): PortfolioExposureSummary {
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
    chips,
  };
}
