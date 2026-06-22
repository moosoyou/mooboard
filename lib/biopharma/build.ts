/**
 * Pure event builder — turns a real NewsItem + curated universe entry into a
 * deterministic ("rule") BiopharmaEvent. No network, no synthesized values:
 * facts are verbatim-derived from the headline/summary, and detail fields are
 * populated ONLY from text that literally appears in the source.
 */
import type { NewsItem } from "../types";
import type {
  BiopharmaEvent,
  Confidence,
  EventDetail,
  EventType,
  Impact,
} from "./types";
import type { BioEntry } from "./universe";
import { resolvePeers } from "./universe";
import {
  classifyImpact,
  classifyType,
  extractAgency,
  extractDecision,
  extractDealTerms,
  extractPhase,
} from "./classify";
import { sourceQuality } from "./sourceQuality";
import { factualConfidence, overallConfidence } from "./confidence";
import { buildReadThrough, buildSoWhat, type SoWhatInput } from "./sowhat";
import { scoreRelevance } from "./sourceRelevance";
import { companyExposure, deriveEventTags } from "./eventTags";
import { extractDealAmount, extractDealTarget, isLikelyAcquirer } from "./cluster";

const CROSS_TRIAL_CAVEAT =
  "Cross-trial comparisons are not like-for-like; populations and endpoints differ.";

/** ≤3 verbatim facts: the headline plus up to two summary sentences. */
function deriveFacts(headline: string, summary: string): string[] {
  const h = headline.trim();
  const facts = [h];
  const clean = summary.trim();
  if (clean) {
    const sentences = clean
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const s of sentences) {
      if (facts.length >= 3) break;
      if (s.toLowerCase() === h.toLowerCase()) continue;
      facts.push(s.length > 160 ? s.slice(0, 157).trimEnd() + "…" : s);
    }
  }
  return facts.slice(0, 3);
}

function buildDetail(
  type: EventType,
  text: string,
  diseaseArea: string | null,
  asset: string | null,
  evidenceQuality: Confidence,
  whyItMatters: string | null,
  peers: { symbol: string; name: string }[],
): EventDetail | null {
  switch (type) {
    case "deal": {
      const dealType = /tender offer/i.test(text)
        ? "Tender offer"
        : /acquisition|acquir|buyout|takeover/i.test(text)
          ? "Acquisition"
          : /licen[sc]|licensing/i.test(text)
            ? "Licensing"
            : /partnership|partner with|collaborat|joint venture/i.test(text)
              ? "Partnership / collaboration"
              : null;
      const terms = extractDealTerms(text);
      return {
        kind: "deal",
        dealType,
        upfront: terms.upfront,
        milestones: terms.milestones,
        royalty: terms.royalty,
        perShare: terms.perShare,
        transactionValue: terms.transactionValue,
        premium: terms.premium,
        territory: null,
        optionRights: null,
        asset,
        stage: null,
        buyerRationale: null,
        sellerRationale: null,
        economicSubstance: null,
        keyRisk: null,
        readThrough: null,
      };
    }
    case "clinical":
      return {
        kind: "clinical",
        drug: asset,
        indication: diseaseArea,
        phase: extractPhase(text),
        population: null,
        endpoint: null,
        efficacy: null,
        safety: null,
        comparator: null,
        evidenceQuality,
        crossTrialCaveat: CROSS_TRIAL_CAVEAT,
        posDirection: null,
      };
    case "regulatory":
      return {
        kind: "regulatory",
        agency: extractAgency(text),
        decision: extractDecision(text),
        date: null,
        labelScope: null,
      };
    case "catalyst":
      return {
        kind: "catalyst",
        expectedTiming: null,
        whyItMatters,
        relatedNames: peers.map((p) => p.name),
        expectationRisk: null,
      };
    case "commercial":
      return null;
  }
}

export function buildEvent(
  item: NewsItem,
  entry: BioEntry | undefined,
  symbol: string,
  company: string,
): BiopharmaEvent {
  const headline = item.headline;
  const summary = item.summary ?? "";
  const text = `${headline} ${summary}`;

  const { type, certain } = classifyType(text);
  const impact: Impact = classifyImpact(text);
  // Tags are derived from the EVENT text, not the company's whole business.
  const derived = deriveEventTags(text, entry);
  const diseaseArea = derived.diseaseArea;
  const modality = derived.modality;
  const exposure = companyExposure(entry, derived.tags);
  const peers = entry ? resolvePeers(entry.peers) : [];

  const tier = sourceQuality(item.source);
  const rel = scoreRelevance({ headline, summary, source: item.source, url: item.url });
  const factual = factualConfidence(tier);
  const confidence = overallConfidence({
    factual,
    impact,
    certainType: certain,
    textLength: text.length,
  });

  const isAcquirer = type === "deal" && isLikelyAcquirer(headline, company);
  const dealAmount = type === "deal" ? extractDealAmount(text)?.display ?? null : null;
  const target = type === "deal" ? extractDealTarget(text)?.name ?? null : null;
  const swInput: SoWhatInput = {
    type,
    impact,
    company,
    diseaseArea,
    modality,
    certainType: certain,
    peers,
    dealAmount,
    target,
    isAcquirer,
  };
  const soWhat = buildSoWhat(swInput);
  const readThrough = buildReadThrough(swInput);

  const detail = buildDetail(
    type,
    text,
    diseaseArea,
    null,
    factual,
    soWhat.whyItMatters,
    peers,
  );

  return {
    id: item.id,
    symbol,
    company,
    asset: null,
    type,
    diseaseArea,
    modality,
    eventTags: derived.tags,
    companyExposure: exposure,
    impact,
    facts: deriveFacts(headline, summary),
    soWhat,
    readThrough,
    source: {
      name: item.source || "Unknown",
      url: item.url || "#",
      tier,
      datetime: item.datetime,
    },
    relevance: rel.tier,
    opinionLike: rel.opinionLike,
    provenance: "rule",
    factualConfidence: factual,
    confidence,
    headline,
    detail,
    coverageCount: 1,
  };
}
