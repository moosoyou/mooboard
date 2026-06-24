import "server-only";
import { getProvider } from "./llm/enrich";
import type { CapitalFlowDealBrief, HealthcareDeal } from "./capitalFlowTypes";

const DEAL_BRIEF_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["specificRationaleImplication", "keyRisk", "pmReadThrough", "watchNext"],
  properties: {
    specificRationaleImplication: { type: "string" },
    keyRisk: { type: "string" },
    pmReadThrough: { type: "string" },
    watchNext: { type: "string" },
  },
};

const SYSTEM = [
  "You are a healthcare equity PM assistant writing a concise, source-grounded M&A deal brief.",
  "Use ONLY the provided BioPharma Dive tracker row fields. Do not use outside knowledge or invent product names, mechanisms, or financial terms.",
  "If the tracker row is sparse, provide conservative strategic interpretation and clearly frame it as inference from buyer/target/category/value.",
  "Return strict JSON only. Keep each field one crisp, specific sentence, useful for mobile display.",
  "Avoid generic or repetitive buyer/seller rationale. Combine what matters into specificRationaleImplication: why this deal likely happened and what it implies for the buyer, category, or capital-allocation tape.",
].join("\n");

function deterministicBrief(deal: HealthcareDeal): CapitalFlowDealBrief {
  const value = deal.totalValueUsd ? `$${(deal.totalValueUsd / 1_000_000_000).toFixed(deal.totalValueUsd >= 10_000_000_000 ? 0 : 1)}B` : "undisclosed value";
  const category = deal.therapeuticArea === "unknown" ? "undisclosed therapeutic category" : deal.therapeuticArea;
  return {
    dealId: deal.id,
    specificRationaleImplication: `${deal.buyer} is paying ${value} for ${deal.seller} to add ${category} exposure, a capital-allocation signal that still needs primary-source asset detail before it becomes valuation evidence.`,
    keyRisk: `BioPharma Dive tracker data is concise; asset details, integration risk, and pipeline-specific assumptions need confirmation from primary sources.`,
    pmReadThrough: `${deal.buyer} → ${deal.seller} is useful for category and buyer-pattern tracking, but not yet enough for standalone valuation work.`,
    watchNext: `Open the source and confirm target assets, closing terms, premium, and any buyer commentary on strategic fit.`,
    confidence: "deterministic",
    sourceUrl: deal.sourceUrl,
  };
}

function buildUser(deal: HealthcareDeal): string {
  return [
    "BioPharma Dive tracker row:",
    `Date: ${new Date(deal.announcedAt).toISOString().slice(0, 10)}`,
    `Buyer: ${deal.buyer}`,
    `Target: ${deal.seller}`,
    `Therapeutic category: ${deal.therapeuticArea}`,
    `Deal type: ${deal.dealType}`,
    `Disclosed consideration: ${deal.totalValueUsd ?? "null"} USD`,
    `Premium / asset detail: ${deal.evidence}`,
    `Source: ${deal.sourceName}`,
    `URL: ${deal.sourceUrl}`,
    "",
    "Write a PM-style deal brief with one combined specific rationale & implication, key risk, PM read-through, and watch-next. No outside facts. Avoid vague phrasing and do not repeat separate buyer/seller rationale.",
  ].join("\n");
}

function clean(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

export async function buildCapitalFlowDealBrief(deal: HealthcareDeal): Promise<CapitalFlowDealBrief> {
  const fallback = deterministicBrief(deal);
  const provider = getProvider();
  if (!provider) return fallback;
  try {
    const raw = await provider.complete(SYSTEM, buildUser(deal), DEAL_BRIEF_SCHEMA);
    if (!raw || typeof raw !== "object") return fallback;
    const o = raw as Record<string, unknown>;
    const specificRationaleImplication = clean(o.specificRationaleImplication);
    const keyRisk = clean(o.keyRisk);
    const pmReadThrough = clean(o.pmReadThrough);
    const watchNext = clean(o.watchNext);
    if (!specificRationaleImplication || !keyRisk || !pmReadThrough || !watchNext) return fallback;
    return {
      dealId: deal.id,
      specificRationaleImplication,
      keyRisk,
      pmReadThrough,
      watchNext,
      confidence: "llm",
      sourceUrl: deal.sourceUrl,
    };
  } catch {
    return fallback;
  }
}
