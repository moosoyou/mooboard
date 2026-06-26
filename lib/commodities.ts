/**
 * Commodity universe — liquid front-month futures quoted via Yahoo Finance
 * (`GC=F` etc., keyless). There is no good free commodity *search* API, but the
 * liquid set is small and finite, so a curated list is the authoritative source
 * (mirroring how crypto leans on the Hyperliquid universe). Prices/charts route
 * to Yahoo automatically because the symbols contain "=".
 */

export type CommodityCategory = "Energy" | "Metals" | "Agriculture" | "Softs";

export interface Commodity {
  symbol: string;
  name: string;
  category: CommodityCategory;
}

export const COMMODITY_CATEGORIES: CommodityCategory[] = [
  "Energy",
  "Metals",
  "Agriculture",
  "Softs",
];

export const COMMODITIES: Commodity[] = [
  // Energy
  { symbol: "CL=F", name: "WTI Crude Oil", category: "Energy" },
  { symbol: "BZ=F", name: "Brent Crude Oil", category: "Energy" },
  { symbol: "NG=F", name: "Natural Gas", category: "Energy" },
  { symbol: "RB=F", name: "RBOB Gasoline", category: "Energy" },
  { symbol: "HO=F", name: "Heating Oil", category: "Energy" },
  // Metals
  { symbol: "GC=F", name: "Gold", category: "Metals" },
  { symbol: "SI=F", name: "Silver", category: "Metals" },
  { symbol: "PL=F", name: "Platinum", category: "Metals" },
  { symbol: "PA=F", name: "Palladium", category: "Metals" },
  { symbol: "HG=F", name: "Copper", category: "Metals" },
  // Agriculture (grains, oilseeds, livestock)
  { symbol: "ZC=F", name: "Corn", category: "Agriculture" },
  { symbol: "ZW=F", name: "Wheat", category: "Agriculture" },
  { symbol: "ZS=F", name: "Soybeans", category: "Agriculture" },
  { symbol: "ZL=F", name: "Soybean Oil", category: "Agriculture" },
  { symbol: "ZM=F", name: "Soybean Meal", category: "Agriculture" },
  { symbol: "LE=F", name: "Live Cattle", category: "Agriculture" },
  { symbol: "HE=F", name: "Lean Hogs", category: "Agriculture" },
  // Softs
  { symbol: "KC=F", name: "Coffee", category: "Softs" },
  { symbol: "CT=F", name: "Cotton", category: "Softs" },
  { symbol: "SB=F", name: "Sugar", category: "Softs" },
  { symbol: "CC=F", name: "Cocoa", category: "Softs" },
  { symbol: "OJ=F", name: "Orange Juice", category: "Softs" },
];

export const COMMODITY_SYMBOLS = COMMODITIES.map((c) => c.symbol);
export const COMMODITY_BY_SYMBOL = new Map(COMMODITIES.map((c) => [c.symbol, c]));

/** Any futures symbol (`GC=F`) — used for quote/session routing. */
export function isCommoditySymbol(symbol: string): boolean {
  return /=F$/i.test(symbol);
}

/** Friendly display name for a commodity future, else null. */
export function commodityName(symbol: string): string | null {
  return COMMODITY_BY_SYMBOL.get(symbol)?.name ?? null;
}

/** Default seed watchlist for the Commodities tab — the headline contracts. */
export const COMMODITY_SEED = ["GC=F", "CL=F", "SI=F", "HG=F", "NG=F"];
