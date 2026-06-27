import type { Quote } from "../types";

export const MARKET_VITAL_SYMBOLS = ["^GSPC", "^IXIC", "^NBI", "^VIX", "^TNX", "DX-Y.NYB", "BTC-USD", "GC=F"] as const;
const RISK_ASSET_SYMBOLS = new Set(["^GSPC", "^IXIC", "^NBI", "BTC-USD"]);
const DEFENSIVE_SYMBOLS = new Set(["^VIX", "^TNX", "DX-Y.NYB", "GC=F"]);

export interface MarketVitalsSummary {
  total: number;
  loaded: number;
  missing: number;
  riskOn: number;
  riskOff: number;
  defensivePressure: number;
  statusLabel: string;
  primaryLine: string;
  chips: string[];
}

function hasValidQuote(q: Quote | undefined): q is Quote {
  return !!q && Number.isFinite(q.price) && q.price > 0 && Number.isFinite(q.changePct);
}

function plural(n: number, singular: string, pluralLabel = `${singular}s`): string {
  return `${n} ${n === 1 ? singular : pluralLabel}`;
}

/**
 * Deterministic Home PM Lens market-vitals breadth summary.
 *
 * This never infers a market regime from narratives or missing data. It only
 * reads the quoted 8-vital set used by the Home Helix Core and labels missing
 * symbols explicitly so the card does not look more complete than the feed is.
 */
export function buildMarketVitalsSummary(quotes: Quote[] | undefined): MarketVitalsSummary {
  const bySymbol = new Map((quotes ?? []).map((q) => [q.symbol, q]));
  const valid = MARKET_VITAL_SYMBOLS.filter((symbol) => hasValidQuote(bySymbol.get(symbol)));
  const missing = MARKET_VITAL_SYMBOLS.length - valid.length;

  const riskSymbols = valid.filter((symbol) => RISK_ASSET_SYMBOLS.has(symbol));
  const riskOn = riskSymbols.filter((symbol) => (bySymbol.get(symbol)?.changePct ?? 0) > 0).length;
  const riskOff = riskSymbols.filter((symbol) => (bySymbol.get(symbol)?.changePct ?? 0) < 0).length;

  const defensivePressure = valid.filter((symbol) => {
    const q = bySymbol.get(symbol);
    return DEFENSIVE_SYMBOLS.has(symbol) && q != null && q.changePct > 0;
  }).length;

  const statusLabel =
    riskOn >= 3 && riskOn > riskOff
      ? "Risk-on breadth"
      : riskOff >= 3 && riskOff > riskOn
        ? "Risk-off breadth"
        : "Mixed tape";

  const missingSuffix = missing > 0 ? `; ${plural(missing, "vital")} unavailable` : "";
  const primaryLine =
    riskSymbols.length > 0
      ? `${riskOn} of ${riskSymbols.length} risk assets higher${defensivePressure >= 3 ? `; ${defensivePressure} defensive/rate instruments firm` : missingSuffix}`
      : missing > 0
        ? `${plural(missing, "vital")} unavailable; waiting for market data`
        : "Market vitals loaded";

  const chips = [
    `Risk assets ${riskOn}↑ / ${riskOff}↓`,
    defensivePressure > 0 ? `Defensive pressure ${defensivePressure}` : "No defensive pressure",
  ];
  if (missing > 0) chips.push(`${missing} missing`);
  else chips.push(`${valid.length}/${MARKET_VITAL_SYMBOLS.length} live`);

  return {
    total: MARKET_VITAL_SYMBOLS.length,
    loaded: valid.length,
    missing,
    riskOn,
    riskOff,
    defensivePressure,
    statusLabel,
    primaryLine,
    chips: chips.slice(0, 3),
  };
}
