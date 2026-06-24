import "server-only";
import { fetchBioPharmaDiveMADeals } from "./capitalFlowBioPharmaDive";
import { getBiopharmaEvents } from "./engine";
import { extractCapitalFlowDeals } from "./capitalFlowExtract";
import { buildAnnualTrend, buildBuyerMap, buildHeatmap, buildYtdFrame, capitalFlowSourceLanes, capitalFlowStats } from "./capitalFlowStats";
import type { CapitalFlowResponse, CapitalFlowWindow, HealthcareDeal } from "./capitalFlowTypes";

const WINDOW_MS: Record<Exclude<CapitalFlowWindow, "ytd">, number | null> = {
  "30d": 30 * 86400_000,
  "90d": 90 * 86400_000,
  "6m": 183 * 86400_000,
  "1y": 365 * 86400_000,
  all: null,
};

function normalizeWindow(raw: string | null): CapitalFlowWindow {
  if (raw === "30d" || raw === "90d" || raw === "6m" || raw === "ytd" || raw === "1y" || raw === "all") return raw;
  return "90d";
}

function filterWindow(deals: HealthcareDeal[], window: CapitalFlowWindow, now: number): HealthcareDeal[] {
  if (window === "ytd") {
    const yearStart = Date.UTC(new Date(now).getUTCFullYear(), 0, 1);
    return deals.filter((deal) => deal.announcedAt >= yearStart && deal.announcedAt <= now);
  }
  const ms = WINDOW_MS[window];
  if (!ms) return deals;
  return deals.filter((deal) => deal.announcedAt >= now - ms);
}

function dedupeDeals(deals: HealthcareDeal[]): HealthcareDeal[] {
  const seen = new Set<string>();
  const out: HealthcareDeal[] = [];
  for (const deal of deals) {
    const key = `${deal.dealType}:${deal.buyer}:${deal.seller}:${new Date(deal.announcedAt).getUTCFullYear()}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(deal);
  }
  return out;
}

export async function getCapitalFlow(rawWindow: string | null = "90d"): Promise<CapitalFlowResponse> {
  const now = Date.now();
  const window = normalizeWindow(rawWindow);
  const [feed, historicalMA] = await Promise.all([getBiopharmaEvents(), fetchBioPharmaDiveMADeals(now)]);
  const feedDeals = extractCapitalFlowDeals(feed.events, now);
  const allDeals = dedupeDeals([...feedDeals, ...historicalMA]);
  const deals = filterWindow(allDeals, window, now);
  return {
    deals,
    stats: capitalFlowStats(deals),
    heatmap: buildHeatmap(deals),
    buyerMap: buildBuyerMap(deals),
    annualTrend: buildAnnualTrend(deals),
    ytdFrame: buildYtdFrame(allDeals, now),
    sourceLanes: capitalFlowSourceLanes(deals, { feedRows: feedDeals.length, bioPharmaDiveRows: historicalMA.length }),
    window,
    mode: historicalMA.length > 0 ? "hybrid" : feed.mode === "demo" ? "demo" : "feed-derived",
    updatedAt: now,
  };
}
