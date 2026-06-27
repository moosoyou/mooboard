import type { DealTherapeuticArea, HealthcareDeal } from "./capitalFlowTypes";

function normalizeBuyer(value: string): string {
  return value.trim().toLowerCase();
}

function sum(values: Array<number | null | undefined>): number {
  return values.reduce<number>((acc, value) => acc + (value ?? 0), 0);
}

function topTherapeuticArea(deals: HealthcareDeal[]): DealTherapeuticArea | null {
  const counts = new Map<DealTherapeuticArea, number>();
  for (const deal of deals) counts.set(deal.therapeuticArea, (counts.get(deal.therapeuticArea) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

export interface BuyerFocusSummary {
  buyer: string;
  dealCount: number;
  totalValueUsd: number;
  latestDealAt: number | null;
  topTherapeuticArea: DealTherapeuticArea | null;
}

export function filterDealsByBuyer(deals: HealthcareDeal[], buyer: string | null): HealthcareDeal[] {
  if (!buyer) return deals;
  const key = normalizeBuyer(buyer);
  return deals.filter((deal) => normalizeBuyer(deal.buyer) === key);
}

export function buildBuyerFocusSummary(deals: HealthcareDeal[], buyer: string | null): BuyerFocusSummary | null {
  if (!buyer) return null;
  const focusedDeals = filterDealsByBuyer(deals, buyer);
  if (focusedDeals.length === 0) return null;
  return {
    buyer,
    dealCount: focusedDeals.length,
    totalValueUsd: sum(focusedDeals.map((deal) => deal.totalValueUsd)),
    latestDealAt: Math.max(...focusedDeals.map((deal) => deal.announcedAt)),
    topTherapeuticArea: topTherapeuticArea(focusedDeals),
  };
}
