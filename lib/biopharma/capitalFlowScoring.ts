import type { HealthcareDeal, RiskAppetiteLabel } from "./capitalFlowTypes";

function clamp(n: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, Math.round(n)));
}

function sourceQuality(deal: Pick<HealthcareDeal, "sourceTier" | "coverageCount" | "economicsQuality">): number {
  let score = 0;
  if (deal.sourceTier === "official-pr") score += 12;
  else if (deal.sourceTier === "filing") score += 14;
  else if (deal.sourceTier === "specialist-media") score += 10;
  else if (deal.sourceTier === "wire") score += 9;
  else if (deal.sourceTier === "reputable-media") score += 7;
  else score += 3;
  if (deal.coverageCount >= 2) score += 3;
  if (deal.economicsQuality === "disclosed") score += 5;
  if (deal.economicsQuality === "undisclosed") score -= 3;
  return clamp(score, 0, 20);
}

function economicCommitment(deal: Pick<HealthcareDeal, "dealType" | "upfrontUsd" | "totalValueUsd" | "economicsQuality">): number {
  let score = 0;
  if (deal.dealType === "m&a") score += 10;
  const upfront = deal.upfrontUsd ?? 0;
  const total = deal.totalValueUsd ?? 0;
  if (upfront >= 1_000_000_000) score += 10;
  else if (upfront >= 500_000_000) score += 8;
  else if (upfront >= 100_000_000) score += 5;
  else if (upfront > 0) score += 3;
  if (total >= 5_000_000_000) score += 5;
  else if (total >= 1_000_000_000) score += 3;
  if (upfront > 0 && total > 0 && upfront / total >= 0.3) score += 5;
  if (deal.economicsQuality === "undisclosed") score -= 4;
  if (deal.economicsQuality === "partial" && total > 0 && upfront === 0) score -= 2;
  return clamp(score, 0, 25);
}

function strategicRelevance(deal: Pick<HealthcareDeal, "buyerTicker" | "dealType" | "modality" | "therapeuticArea" | "totalValueUsd" | "upfrontUsd">): number {
  let score = 6;
  if (deal.buyerTicker) score += 5;
  if (["m&a", "licensing", "option"].includes(deal.dealType)) score += 4;
  if (["adc", "radiopharma", "rna", "bispecific", "protein-degrader", "cell-therapy", "gene-therapy"].includes(deal.modality)) score += 5;
  if (["oncology", "metabolic", "immunology", "cns", "rare-disease"].includes(deal.therapeuticArea)) score += 3;
  if ((deal.totalValueUsd ?? 0) >= 1_000_000_000 || (deal.upfrontUsd ?? 0) >= 250_000_000) score += 4;
  return clamp(score, 0, 25);
}

function riskAppetiteScore(deal: Pick<HealthcareDeal, "dealType" | "upfrontUsd" | "totalValueUsd" | "economicsQuality">): number {
  let score = 10;
  const upfront = deal.upfrontUsd ?? 0;
  const total = deal.totalValueUsd ?? 0;
  if (deal.dealType === "m&a") score += 9;
  if (deal.dealType === "option" || deal.dealType === "regional-rights") score -= 2;
  if (upfront >= 500_000_000) score += 5;
  if (upfront > 0 && total > 0 && upfront / total < 0.1) score -= 5;
  if (deal.economicsQuality === "undisclosed") score -= 4;
  return clamp(score, 0, 20);
}

function riskLabel(score: number): RiskAppetiteLabel {
  if (score >= 18) return "risk-on";
  if (score >= 14) return "selective";
  if (score >= 10) return "risk-sharing";
  if (score >= 6) return "defensive";
  return "risk-off";
}

export function scoreDeal(deal: Omit<HealthcareDeal, "scores" | "riskLabel">): Pick<HealthcareDeal, "scores" | "riskLabel"> {
  const source = sourceQuality(deal);
  const economics = economicCommitment(deal);
  const strategic = strategicRelevance(deal);
  const risk = riskAppetiteScore(deal);
  const modalityMomentum = ["adc", "radiopharma", "rna", "bispecific", "protein-degrader"].includes(deal.modality) ? 12 : 7;
  const total = clamp(source + economics + strategic + modalityMomentum + risk, 0, 100);
  return {
    scores: {
      sourceQuality: source,
      economicCommitment: economics,
      strategicRelevance: strategic,
      modalityMomentum,
      riskAppetite: risk,
      total,
    },
    riskLabel: riskLabel(risk),
  };
}
