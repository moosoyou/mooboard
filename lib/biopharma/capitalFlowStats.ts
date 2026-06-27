import type { BuyerActivity, CapitalFlowPeriodTrend, CapitalFlowSourceLane, CapitalFlowStats, CapitalFlowYtdFrame, DealModality, DealTherapeuticArea, HealthcareDeal, HeatmapCell, RiskAppetiteLabel, TherapeuticCategoryCell } from "./capitalFlowTypes";

function sum(values: Array<number | null | undefined>): number {
  return values.reduce<number>((acc, value) => acc + (value ?? 0), 0);
}

function topByCount<T extends string>(deals: HealthcareDeal[], pick: (deal: HealthcareDeal) => T): T | null {
  const counts = new Map<T, number>();
  for (const deal of deals) counts.set(pick(deal), (counts.get(pick(deal)) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

function aggregateRiskLabel(deals: HealthcareDeal[]): RiskAppetiteLabel {
  if (deals.length === 0) return "risk-off";
  const avg = deals.reduce((acc, deal) => acc + deal.scores.riskAppetite, 0) / deals.length;
  if (avg >= 18) return "risk-on";
  if (avg >= 14) return "selective";
  if (avg >= 10) return "risk-sharing";
  if (avg >= 6) return "defensive";
  return "risk-off";
}

export function capitalFlowStats(deals: HealthcareDeal[]): CapitalFlowStats {
  const totalDeals = deals.length;
  const disclosedTotalUsd = sum(deals.map((deal) => deal.totalValueUsd));
  const disclosedUpfrontUsd = sum(deals.map((deal) => deal.upfrontUsd));
  return {
    totalDeals,
    disclosedTotalUsd,
    disclosedUpfrontUsd,
    upfrontToTotalRatio: disclosedTotalUsd > 0 ? disclosedUpfrontUsd / disclosedTotalUsd : null,
    maShare: totalDeals ? deals.filter((deal) => deal.dealType === "m&a").length / totalDeals : 0,
    licensingShare: totalDeals ? deals.filter((deal) => deal.dealType === "licensing" || deal.dealType === "option").length / totalDeals : 0,
    officialAnchoredShare: totalDeals ? deals.filter((deal) => ["official-pr", "filing", "wire"].includes(deal.sourceTier)).length / totalDeals : 0,
    disclosedEconomicsShare: totalDeals ? deals.filter((deal) => deal.economicsQuality !== "undisclosed").length / totalDeals : 0,
    hottestModality: topByCount(deals, (deal) => deal.modality),
    hottestTherapeuticArea: topByCount(deals, (deal) => deal.therapeuticArea),
    riskLabel: aggregateRiskLabel(deals),
  };
}

export function buildHeatmap(deals: HealthcareDeal[]): HeatmapCell[] {
  const groups = new Map<string, HealthcareDeal[]>();
  for (const deal of deals) {
    const key = `${deal.therapeuticArea}|${deal.modality}`;
    groups.set(key, [...(groups.get(key) ?? []), deal]);
  }
  return [...groups.entries()]
    .map(([key, group]) => {
      const [therapeuticArea, modality] = key.split("|") as [DealTherapeuticArea, DealModality];
      const dealCount = group.length;
      const upfrontUsd = sum(group.map((deal) => deal.upfrontUsd));
      const totalValueUsd = sum(group.map((deal) => deal.totalValueUsd));
      const avgQualityScore = group.reduce((acc, deal) => acc + deal.scores.total, 0) / dealCount;
      const dominantDealType = topByCount(group, (deal) => deal.dealType) ?? "other";
      const heatScore = Math.min(100, Math.round(avgQualityScore * 0.65 + Math.log10(totalValueUsd + upfrontUsd + 10_000_000) * 4 + dealCount * 5));
      return {
        modality,
        therapeuticArea,
        dealCount,
        upfrontUsd,
        totalValueUsd,
        heatScore,
        avgQualityScore: Math.round(avgQualityScore),
        dominantDealType,
        signal: heatScore >= 75 ? "heating" : heatScore >= 55 ? "active/selective" : "watchlist",
      } satisfies HeatmapCell;
    })
    .sort((a, b) => b.heatScore - a.heatScore);
}

export function buildTherapeuticCategoryMix(deals: HealthcareDeal[]): TherapeuticCategoryCell[] {
  const groups = new Map<DealTherapeuticArea, HealthcareDeal[]>();
  for (const deal of deals) groups.set(deal.therapeuticArea, [...(groups.get(deal.therapeuticArea) ?? []), deal]);
  const totalDeals = deals.length;
  return [...groups.entries()]
    .map(([therapeuticArea, group]) => {
      const dealCount = group.length;
      const upfrontUsd = sum(group.map((deal) => deal.upfrontUsd));
      const totalValueUsd = sum(group.map((deal) => deal.totalValueUsd));
      const avgQualityScore = group.reduce((acc, deal) => acc + deal.scores.total, 0) / dealCount;
      const score = Math.min(100, Math.round(avgQualityScore * 0.6 + Math.log10(totalValueUsd + upfrontUsd + 10_000_000) * 4 + dealCount * 5));
      return {
        therapeuticArea,
        dealCount,
        upfrontUsd,
        totalValueUsd,
        shareOfDeals: totalDeals ? dealCount / totalDeals : 0,
        avgQualityScore: Math.round(avgQualityScore),
        topBuyer: topByCount(group, (deal) => deal.buyer),
        signal: score >= 75 ? "heating" : score >= 55 ? "active/selective" : "watchlist",
      } satisfies TherapeuticCategoryCell;
    })
    .sort((a, b) => b.dealCount - a.dealCount || b.totalValueUsd - a.totalValueUsd);
}

export function buildBuyerMap(deals: HealthcareDeal[]): BuyerActivity[] {
  const groups = new Map<string, HealthcareDeal[]>();
  for (const deal of deals) groups.set(deal.buyer, [...(groups.get(deal.buyer) ?? []), deal]);
  const totalDeals = deals.length;
  return [...groups.entries()]
    .map(([buyer, group]) => ({
      buyer,
      dealCount: group.length,
      shareOfDeals: totalDeals ? group.length / totalDeals : 0,
      latestDealAt: Math.max(...group.map((deal) => deal.announcedAt)),
      totalValueUsd: sum(group.map((deal) => deal.totalValueUsd)),
      upfrontUsd: sum(group.map((deal) => deal.upfrontUsd)),
      preferredModality: topByCount(group, (deal) => deal.modality) ?? "unknown",
      preferredTherapeuticArea: topByCount(group, (deal) => deal.therapeuticArea) ?? "unknown",
      riskLabel: aggregateRiskLabel(group),
    }))
    .sort((a, b) => b.dealCount - a.dealCount || b.totalValueUsd - a.totalValueUsd)
    .slice(0, 8);
}

export function buildAnnualTrend(deals: HealthcareDeal[]): CapitalFlowPeriodTrend[] {
  const groups = new Map<string, HealthcareDeal[]>();
  for (const deal of deals) {
    const year = String(new Date(deal.announcedAt).getUTCFullYear());
    groups.set(year, [...(groups.get(year) ?? []), deal]);
  }
  return [...groups.entries()]
    .sort((a, b) => Number(b[0]) - Number(a[0]))
    .slice(0, 9)
    .map(([period, group]) => buildPeriodTrend(period, group));
}

function buildPeriodTrend(period: string, group: HealthcareDeal[]): CapitalFlowPeriodTrend {
  return {
    period,
    dealCount: group.length,
    totalValueUsd: sum(group.map((deal) => deal.totalValueUsd)),
    upfrontUsd: sum(group.map((deal) => deal.upfrontUsd)),
    maShare: group.length ? group.filter((deal) => deal.dealType === "m&a").length / group.length : 0,
    topTherapeuticArea: topByCount(group, (deal) => deal.therapeuticArea),
    topModality: topByCount(group, (deal) => deal.modality),
  };
}

function pctChange(current: number, prior: number): number | null {
  if (prior <= 0) return current > 0 ? null : 0;
  return (current - prior) / prior;
}

function dayOfYear(date: Date): number {
  const start = Date.UTC(date.getUTCFullYear(), 0, 1);
  return Math.floor((Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - start) / 86400_000) + 1;
}

export function buildYtdFrame(deals: HealthcareDeal[], nowMs = Date.now()): CapitalFlowYtdFrame {
  const now = new Date(nowMs);
  const currentYear = now.getUTCFullYear();
  const asOfDayOfYear = dayOfYear(now);
  const daysInYear = Date.UTC(currentYear + 1, 0, 1) - Date.UTC(currentYear, 0, 1) === 366 * 86400_000 ? 366 : 365;
  const elapsedYearPct = asOfDayOfYear / daysInYear;
  const currentYtdStart = Date.UTC(currentYear, 0, 1);
  const priorYtdStart = Date.UTC(currentYear - 1, 0, 1);
  const priorYtdEnd = Date.UTC(currentYear - 1, 0, asOfDayOfYear + 1);
  const priorFullYearStart = priorYtdStart;
  const priorFullYearEnd = Date.UTC(currentYear, 0, 1);

  const ytdDeals = deals.filter((deal) => deal.announcedAt >= currentYtdStart && deal.announcedAt <= nowMs);
  const priorYtdDeals = deals.filter((deal) => deal.announcedAt >= priorYtdStart && deal.announcedAt < priorYtdEnd);
  const priorFullYearDeals = deals.filter((deal) => deal.announcedAt >= priorFullYearStart && deal.announcedAt < priorFullYearEnd);
  const ytd = buildPeriodTrend(`${currentYear} YTD`, ytdDeals);
  const priorYtd = buildPeriodTrend(`${currentYear - 1} comparable YTD`, priorYtdDeals);
  const priorFullYear = buildPeriodTrend(`${currentYear - 1} full-year`, priorFullYearDeals);
  const impliedFullYearDealCount = elapsedYearPct > 0 ? Math.round(ytd.dealCount / elapsedYearPct) : 0;
  const impliedFullYearTotalValueUsd = elapsedYearPct > 0 ? Math.round(ytd.totalValueUsd / elapsedYearPct) : 0;
  const paceVsPriorFullYearDeals = priorFullYear.dealCount ? impliedFullYearDealCount / priorFullYear.dealCount - 1 : null;
  const paceVsPriorFullYearValue = priorFullYear.totalValueUsd ? impliedFullYearTotalValueUsd / priorFullYear.totalValueUsd - 1 : null;
  const dealCountYoY = pctChange(ytd.dealCount, priorYtd.dealCount);
  const totalValueYoY = pctChange(ytd.totalValueUsd, priorYtd.totalValueUsd);
  const progressSignal = priorYtd.dealCount < 3
    ? "insufficient-data"
    : (dealCountYoY ?? 0) >= 0.15 || (totalValueYoY ?? 0) >= 0.25
      ? "ahead"
      : (dealCountYoY ?? 0) <= -0.15 && (totalValueYoY ?? 0) <= -0.25
        ? "lagging"
        : "in-line";

  return {
    currentYear,
    asOfDayOfYear,
    elapsedYearPct,
    ytd,
    priorYtd,
    priorFullYear,
    dealCountYoY,
    totalValueYoY,
    impliedFullYearDealCount,
    impliedFullYearTotalValueUsd,
    paceVsPriorFullYearDeals,
    paceVsPriorFullYearValue,
    progressSignal,
  };
}

export function capitalFlowSourceLanes(deals: HealthcareDeal[], counts?: { bioPharmaDiveRows?: number }): CapitalFlowSourceLane[] {
  const bioPharmaDiveRows = counts?.bioPharmaDiveRows ?? deals.filter((deal) => deal.sourceName === "BioPharma Dive M&A tracker").length;
  return [
    {
      id: "biopharma-dive-ma-tracker",
      label: "BioPharma Dive M&A tracker",
      status: bioPharmaDiveRows > 0 ? "active" : "seed-next",
      rows: bioPharmaDiveRows,
      note: "Single-source M&A backbone for $50M+ upfront drugmaker buyouts since 2018; avoids noisy deal-like news rows.",
    },
  ];
}
