import type { HealthcareDeal } from "./capitalFlowTypes";

function normalizeBuyer(value: string): string {
  return value.trim().toLowerCase();
}

export function filterDealsByBuyer(deals: HealthcareDeal[], buyer: string | null): HealthcareDeal[] {
  if (!buyer) return deals;
  const key = normalizeBuyer(buyer);
  return deals.filter((deal) => normalizeBuyer(deal.buyer) === key);
}
