/**
 * URL ↔ state mapping for the Heatmap, so its asset-class subtab, sub-category
 * (region / crypto market+metric / commodity category) and view mode are all
 * deep-linkable and survive refresh — driven by the path (no query params, so
 * no useSearchParams/Suspense needed), mirroring the biopharma sub-routing.
 *
 * Path shape (under /heatmap):
 *   equity:    /heatmap/equity/{region}[/{mode}]
 *   commodity: /heatmap/commodity/{category}[/{mode}]
 *   crypto:    /heatmap/crypto/{market}/{metric}[/{mode}]
 * Default mode (heatmap) is omitted for shorter URLs.
 */
import { REGIONS } from "./regions";
import { COMMODITY_CATEGORIES } from "./commodities";

export type HeatmapClass = "equity" | "crypto" | "commodity";
export type HeatmapMode = "heatmap" | "movers" | "rank";
export type HeatmapCryptoMarket = "crypto" | "tradfi";
export type HeatmapCryptoMetric = "volumeUsd" | "openInterestUsd" | "changePct";

export interface HeatmapState {
  assetClass: HeatmapClass;
  region: string;
  cryptoMarket: HeatmapCryptoMarket;
  metric: HeatmapCryptoMetric;
  commodityCat: string;
  mode: HeatmapMode;
}

const EQUITY_REGION_IDS = new Set(REGIONS.filter((r) => r.id !== "crypto").map((r) => r.id));
const DEFAULT_REGION = REGIONS.find((r) => r.id !== "crypto")!.id;
const MARKETS = new Set<string>(["crypto", "tradfi"]);
const METRICS = new Set<string>(["volumeUsd", "openInterestUsd", "changePct"]);
const MODES = new Set<string>(["heatmap", "movers", "rank"]);
const COMMODITY_CAT_IDS = new Set<string>(["all", ...COMMODITY_CATEGORIES]);

export const HEATMAP_DEFAULT: HeatmapState = {
  assetClass: "equity",
  region: DEFAULT_REGION,
  cryptoMarket: "crypto",
  metric: "volumeUsd",
  commodityCat: "all",
  mode: "heatmap",
};

/** Parse the path segments after "/heatmap" into heatmap state (invalid/missing
 * segments fall back to defaults — never throws). */
export function parseHeatmap(slug: string[] | undefined): HeatmapState {
  const s = slug ?? [];
  const st: HeatmapState = { ...HEATMAP_DEFAULT };
  if (s[0] === "crypto") {
    st.assetClass = "crypto";
    if (s[1] && MARKETS.has(s[1])) st.cryptoMarket = s[1] as HeatmapCryptoMarket;
    if (s[2] && METRICS.has(s[2])) st.metric = s[2] as HeatmapCryptoMetric;
    if (s[3] && MODES.has(s[3])) st.mode = s[3] as HeatmapMode;
  } else if (s[0] === "commodity") {
    st.assetClass = "commodity";
    if (s[1] && COMMODITY_CAT_IDS.has(s[1])) st.commodityCat = s[1];
    if (s[2] && MODES.has(s[2])) st.mode = s[2] as HeatmapMode;
  } else if (s[0] === "equity") {
    st.assetClass = "equity";
    if (s[1] && EQUITY_REGION_IDS.has(s[1])) st.region = s[1];
    if (s[2] && MODES.has(s[2])) st.mode = s[2] as HeatmapMode;
  }
  return st;
}

/** Build the canonical /heatmap path for a state. */
export function buildHeatmap(st: HeatmapState): string {
  const parts = ["heatmap", st.assetClass];
  if (st.assetClass === "crypto") parts.push(st.cryptoMarket, st.metric);
  else if (st.assetClass === "commodity") parts.push(st.commodityCat);
  else parts.push(st.region);
  if (st.mode !== "heatmap") parts.push(st.mode);
  return "/" + parts.join("/");
}
