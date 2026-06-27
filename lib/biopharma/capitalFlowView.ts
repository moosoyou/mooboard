import type { DealTherapeuticArea, HealthcareDeal } from "./capitalFlowTypes";
import type { CatalystCalendarRow } from "./catalystCalendarTypes";
import type { BiopharmaEvent } from "./types";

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


const LEGAL_SUFFIXES = new Set([
  "inc",
  "incorporated",
  "corp",
  "corporation",
  "co",
  "company",
  "ltd",
  "limited",
  "plc",
  "ag",
  "sa",
  "nv",
  "ab",
  "as",
  "se",
  "gmbh",
  "llc",
  "lp",
  "holdings",
]);

function normalizeCompanyKey(value: string | null | undefined): string {
  if (!value) return "";
  const compact = value
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((part) => part && !LEGAL_SUFFIXES.has(part))
    .join(" ");
  return compact;
}

function normalizeTicker(value: string | null | undefined): string {
  return (value ?? "").trim().toUpperCase();
}

export type CapitalFlowCrossLinkKind = "tape" | "catalyst";
export type CapitalFlowCrossLinkSide = "buyer" | "target";

export interface CapitalFlowCrossLink {
  kind: CapitalFlowCrossLinkKind;
  side: CapitalFlowCrossLinkSide;
  label: string;
  href: string;
  sourceStatus: string;
  matchKey: string;
}

function sideForCompany(deal: HealthcareDeal, company: string, symbol: string | null | undefined): CapitalFlowCrossLinkSide | null {
  const companyKey = normalizeCompanyKey(company);
  const symbolKey = normalizeTicker(symbol);
  const buyerTicker = normalizeTicker(deal.buyerTicker);
  const sellerTicker = normalizeTicker(deal.sellerTicker);
  if (companyKey && companyKey === normalizeCompanyKey(deal.buyer)) return "buyer";
  if (companyKey && companyKey === normalizeCompanyKey(deal.seller)) return "target";
  if (symbolKey && buyerTicker && symbolKey === buyerTicker) return "buyer";
  if (symbolKey && sellerTicker && symbolKey === sellerTicker) return "target";
  return null;
}

export function buildDealCrossLinks(
  deal: HealthcareDeal,
  events: BiopharmaEvent[] = [],
  calendarRows: CatalystCalendarRow[] = [],
): CapitalFlowCrossLink[] {
  const links: CapitalFlowCrossLink[] = [];
  const seen = new Set<string>();

  for (const event of events) {
    const side = sideForCompany(deal, event.company, event.symbol);
    if (!side) continue;
    const id = `tape:${side}:${event.id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    links.push({
      kind: "tape",
      side,
      label: `${side === "buyer" ? "Buyer" : "Target"} tape: ${event.type}`,
      href: `/biopharma/${event.type}`,
      sourceStatus: event.source.tier,
      matchKey: normalizeTicker(event.symbol) || normalizeCompanyKey(event.company),
    });
  }

  for (const row of calendarRows) {
    const side = sideForCompany(deal, row.company, row.symbol);
    if (!side) continue;
    const id = `catalyst:${side}:${row.id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    links.push({
      kind: "catalyst",
      side,
      label: `${side === "buyer" ? "Buyer" : "Target"} catalyst`,
      href: "/biopharma/catalyst",
      sourceStatus: row.sourceStatus,
      matchKey: normalizeTicker(row.symbol) || normalizeCompanyKey(row.company),
    });
  }

  return links.sort((a, b) => {
    const kindOrder = a.kind.localeCompare(b.kind);
    if (kindOrder) return kindOrder;
    return a.label.localeCompare(b.label);
  });
}
