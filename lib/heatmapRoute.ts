/**
 * URL ↔ state mapping for the Heatmap, so its asset-class subtab, sub-category
 * (region / crypto market+metric / commodity category) and view mode are all
 * deep-linkable and survive refresh — driven by the path (no query params, so
 * no useSearchParams/Suspense needed), mirroring the biopharma sub-routing.
 *
 * MoversPanel derives its state from usePathname() and moves with
 * router.push(href, { scroll: false }), as the Biopharma and K-beauty boards
 * do — not raw history.pushState, whose entries carry the current page's
 * router tree and, after a refresh, froze the panel when Back restored them.
 * The board is rendered by app/heatmap/layout.tsx, so a move does not remount
 * it; app/heatmap/[[...slug]]/page.tsx renders nothing and prerenders every
 * canonical address (heatmapStaticSlugs).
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

const CLASS_IDS: HeatmapClass[] = ["equity", "crypto", "commodity"];
const MARKET_IDS: HeatmapCryptoMarket[] = ["crypto", "tradfi"];
const METRIC_IDS: HeatmapCryptoMetric[] = ["volumeUsd", "openInterestUsd", "changePct"];
const MODE_IDS: HeatmapMode[] = ["heatmap", "movers", "rank"];
const EQUITY_REGION_IDS = new Set(REGIONS.filter((r) => r.id !== "crypto").map((r) => r.id));
const DEFAULT_REGION = REGIONS.find((r) => r.id !== "crypto")!.id;
const MARKETS = new Set<string>(MARKET_IDS);
const METRICS = new Set<string>(METRIC_IDS);
const MODES = new Set<string>(MODE_IDS);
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

/** Heatmap state for a whole pathname ("/heatmap/crypto/…"), as usePathname()
 * and window.location give it. */
export function heatmapStateFromPath(pathname: string): HeatmapState {
  return parseHeatmap(pathname.split("/").filter(Boolean).slice(1));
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

/** The move an asset-class button makes: switching to Crypto from a ranking
 * opens the crypto heatmap instead (the panel's long-standing behaviour). */
export function classMove(st: HeatmapState, assetClass: HeatmapClass): Partial<HeatmapState> {
  return { assetClass, ...(assetClass === "crypto" && st.mode === "rank" ? { mode: "heatmap" as const } : {}) };
}

/** Every address one click away on the panel — another asset class, mode, or
 * sub-category of the class shown — which the panel prefetches so a move
 * commits without waiting on the server. The current address is left out. */
export function heatmapNeighbors(st: HeatmapState): string[] {
  const moves: Partial<HeatmapState>[] = [
    ...CLASS_IDS.map((c) => classMove(st, c)),
    ...MODE_IDS.map((mode) => ({ mode })),
    ...(st.assetClass === "crypto"
      ? [...MARKET_IDS.map((cryptoMarket) => ({ cryptoMarket })), ...METRIC_IDS.map((metric) => ({ metric }))]
      : st.assetClass === "commodity"
        ? [...COMMODITY_CAT_IDS].map((commodityCat) => ({ commodityCat }))
        : [...EQUITY_REGION_IDS].map((region) => ({ region }))),
  ];
  const here = buildHeatmap(st);
  return [...new Set(moves.map((m) => buildHeatmap({ ...st, ...m })))].filter((href) => href !== here);
}

/** Every canonical address under /heatmap as [[...slug]] params — [] is
 * /heatmap itself — for generateStaticParams. */
export function heatmapStaticSlugs(): string[][] {
  const states: HeatmapState[] = [];
  for (const mode of MODE_IDS) {
    for (const region of EQUITY_REGION_IDS) states.push({ ...HEATMAP_DEFAULT, assetClass: "equity", region, mode });
    for (const commodityCat of COMMODITY_CAT_IDS)
      states.push({ ...HEATMAP_DEFAULT, assetClass: "commodity", commodityCat, mode });
    for (const cryptoMarket of MARKET_IDS)
      for (const metric of METRIC_IDS)
        states.push({ ...HEATMAP_DEFAULT, assetClass: "crypto", cryptoMarket, metric, mode });
  }
  return [[], ...states.map((st) => buildHeatmap(st).split("/").slice(2))];
}
