import "server-only";
import { getBiopharmaEvents } from "./engine";
import { extractCapitalFlowDeals } from "./capitalFlowExtract";
import { buildBuyerMap, buildHeatmap, capitalFlowSourceLanes, capitalFlowStats } from "./capitalFlowStats";
import type { CapitalFlowResponse, CapitalFlowWindow, HealthcareDeal } from "./capitalFlowTypes";

const WINDOW_MS: Record<CapitalFlowWindow, number | null> = {
  "30d": 30 * 86400_000,
  "90d": 90 * 86400_000,
  "6m": 183 * 86400_000,
  "1y": 365 * 86400_000,
  all: null,
};

function normalizeWindow(raw: string | null): CapitalFlowWindow {
  if (raw === "30d" || raw === "90d" || raw === "6m" || raw === "1y" || raw === "all") return raw;
  return "90d";
}

function filterWindow(deals: HealthcareDeal[], window: CapitalFlowWindow, now: number): HealthcareDeal[] {
  const ms = WINDOW_MS[window];
  if (!ms) return deals;
  return deals.filter((deal) => deal.announcedAt >= now - ms);
}

export async function getCapitalFlow(rawWindow: string | null = "90d"): Promise<CapitalFlowResponse> {
  const now = Date.now();
  const window = normalizeWindow(rawWindow);
  const feed = await getBiopharmaEvents();
  const allDeals = extractCapitalFlowDeals(feed.events, now);
  const deals = filterWindow(allDeals, window, now);
  return {
    deals,
    stats: capitalFlowStats(deals),
    heatmap: buildHeatmap(deals),
    buyerMap: buildBuyerMap(deals),
    sourceLanes: capitalFlowSourceLanes(deals),
    window,
    mode: feed.mode === "demo" ? "demo" : "feed-derived",
    updatedAt: now,
  };
}
