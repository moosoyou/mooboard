import type { EventType } from "../biopharma/types";

export type HomeMarketAssetClass = "equity" | "crypto";

const BIOPHARMA_EVENT_TABS = new Set<EventType>([
  "catalyst",
  "clinical",
  "deal",
  "regulatory",
  "commercial",
]);

export function homeMarketRoute(assetClass: HomeMarketAssetClass, symbol: string | undefined | null): string {
  const base = assetClass === "crypto" ? "/crypto" : "/equity";
  const trimmed = symbol?.trim();
  return trimmed ? `${base}/${encodeURIComponent(trimmed)}` : base;
}

export function homeMarketCtaLabel(assetClass: HomeMarketAssetClass, symbol: string | undefined | null): string {
  const trimmed = symbol?.trim();
  if (!trimmed) return assetClass === "crypto" ? "Crypto" : "Equity";
  return assetClass === "crypto" ? trimmed.replace(/-USD$/i, "") : trimmed;
}

export function homeBiopharmaTapeRoute(eventType: EventType | undefined | null): string {
  return eventType && BIOPHARMA_EVENT_TABS.has(eventType) ? `/biopharma/${eventType}` : "/biopharma";
}

function titleCaseLane(eventType: EventType): string {
  return eventType.charAt(0).toUpperCase() + eventType.slice(1);
}

export function homeBiopharmaTapeCtaLabel(eventType: EventType | undefined | null): string {
  return eventType && BIOPHARMA_EVENT_TABS.has(eventType) ? `${titleCaseLane(eventType)} lane` : "Biopharma";
}
