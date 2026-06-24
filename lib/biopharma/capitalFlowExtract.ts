import type { BiopharmaEvent, SourceTier } from "./types";
import { scoreDeal } from "./capitalFlowScoring";
import type { DealModality, DealTherapeuticArea, DealType, HealthcareDeal } from "./capitalFlowTypes";

const LARGE_CAP_TICKERS = new Set(["LLY", "NVO", "MRK", "AZN", "PFE", "ABBV", "AMGN", "BMY", "REGN", "VRTX", "ROG", "NVS", "JNJ", "GSK", "SNY", "GILD", "BIIB"]);

function textOf(event: BiopharmaEvent): string {
  return `${event.headline} ${event.facts.join(" ")} ${event.detail?.kind === "deal" ? `${event.detail.dealType ?? ""} ${event.detail.upfront ?? ""} ${event.detail.milestones ?? ""} ${event.detail.transactionValue ?? ""}` : ""}`;
}

export function parseUsdAmount(text: string, cue: "upfront" | "total" = "total"): number | null {
  const pattern = cue === "upfront"
    ? /(?:(?:upfront|initial|cash payment|consideration)[^$€£]{0,40}([$€£])\s?([0-9]+(?:\.[0-9]+)?)\s?(billion|million|bn|m)\b|([$€£])\s?([0-9]+(?:\.[0-9]+)?)\s?(billion|million|bn|m)\b[^.]{0,40}(?:upfront|initial|cash payment|consideration))/i
    : /([$€£])\s?([0-9]+(?:\.[0-9]+)?)\s?(billion|million|bn|m)\b/i;
  const match = text.match(pattern);
  if (!match) return null;
  const currency = match[1] ?? match[4];
  const value = Number(match[2] ?? match[5]);
  const unit = String(match[3] ?? match[6]).toLowerCase();
  if (!Number.isFinite(value)) return null;
  const multiplier = unit.startsWith("b") ? 1_000_000_000 : 1_000_000;
  // Keep currency normalization deliberately simple in v1; most deal headlines are USD.
  const fx = currency === "€" ? 1.08 : currency === "£" ? 1.27 : 1;
  return Math.round(value * multiplier * fx);
}

function classifyDealType(text: string): DealType {
  if (/acquir|merger|buyout|takeover|purchase/i.test(text)) return "m&a";
  if (/license|licensing/i.test(text)) return "licensing";
  if (/option/i.test(text)) return "option";
  if (/royalt/i.test(text)) return "royalty";
  if (/equity|stake/i.test(text)) return "equity";
  if (/collaborat|partner/i.test(text)) return "collaboration";
  if (/china|japan|korea|regional|territor/i.test(text)) return "regional-rights";
  return "other";
}

function classifyModality(text: string, event: BiopharmaEvent): DealModality {
  const combined = `${text} ${event.modality ?? ""} ${event.eventTags.join(" ")}`;
  if (/antibody-drug conjugate|\bADC\b/i.test(combined)) return "adc";
  if (/radiopharma|radioligand|radioisotope|radiotherapeutic/i.test(combined)) return "radiopharma";
  if (/cell therap|CAR-T|TCR/i.test(combined)) return "cell-therapy";
  if (/gene therap|AAV|lentiviral/i.test(combined)) return "gene-therapy";
  if (/siRNA|RNA|oligonucleotide|antisense|mRNA/i.test(combined)) return "rna";
  if (/bispecific/i.test(combined)) return "bispecific";
  if (/antibody|monoclonal|mAb/i.test(combined)) return "antibody";
  if (/degrader|PROTAC|molecular glue/i.test(combined)) return "protein-degrader";
  if (/vaccine/i.test(combined)) return "vaccine";
  if (/AI|machine learning|discovery platform/i.test(combined)) return "ai-discovery";
  if (/platform/i.test(combined)) return "platform";
  if (/small molecule|oral/i.test(combined)) return "small-molecule";
  return event.modality ? "other" : "unknown";
}

function classifyTherapeuticArea(text: string, event: BiopharmaEvent): DealTherapeuticArea {
  const combined = `${text} ${event.diseaseArea ?? ""} ${event.eventTags.join(" ")}`;
  if (/cancer|oncolog|tumou?r|myeloma|lymphoma|leukemia|NSCLC|solid tumor/i.test(combined)) return "oncology";
  if (/immunolog|autoimmune|inflammation|IBD|Crohn|eczema|dermatitis|lupus/i.test(combined)) return "immunology";
  if (/obesity|diabetes|metabolic|GLP-1|MASH|NASH|weight/i.test(combined)) return "metabolic";
  if (/rare disease|orphan|hemophilia|cystic fibrosis|Duchenne/i.test(combined)) return "rare-disease";
  if (/neuro|CNS|Alzheimer|Parkinson|psychiat|depression|schizophrenia/i.test(combined)) return "cns";
  if (/cardio|renal|kidney|heart|lipoprotein|hypertension/i.test(combined)) return "cardiovascular";
  if (/ophthalm|retina|eye/i.test(combined)) return "ophthalmology";
  if (/infectious|antibiotic|antiviral|COVID|HIV|vaccine/i.test(combined)) return "infectious-disease";
  if (/respiratory|COPD|asthma/i.test(combined)) return "respiratory";
  return event.diseaseArea ? "other" : "unknown";
}

function mapSourceTier(tier: SourceTier, sourceName: string): HealthcareDeal["sourceTier"] {
  if (tier === "official-pr") return "official-pr";
  if (tier === "regulatory-filing") return "filing";
  if (/biopharma dive|fierce|endpoint|stat/i.test(sourceName)) return "specialist-media";
  if (/business wire|globenewswire|prnewswire|reuters/i.test(sourceName)) return "wire";
  if (tier === "reputable-media") return "reputable-media";
  return "unverified";
}

function inferSeller(event: BiopharmaEvent, text: string): string {
  const m = text.match(/(?:acquire|acquires|acquiring|buy|buying|license|licenses|partner with|collaborate with)\s+([A-Z][A-Za-z0-9 .&-]{2,45})/);
  if (m?.[1]) return m[1].replace(/\s+(for|in|to|on).*$/i, "").trim();
  return "Counterparty not parsed";
}

export function extractCapitalFlowDeals(events: BiopharmaEvent[], nowMs = Date.now()): HealthcareDeal[] {
  const candidates = events.filter((event) => event.type === "deal" || /acquir|merger|licens|collaborat|partner|royalt|upfront|milestone/i.test(textOf(event)));
  const seen = new Set<string>();
  const deals: HealthcareDeal[] = [];
  for (const event of candidates) {
    const text = textOf(event);
    const total = event.detail?.kind === "deal" && event.detail.transactionValue ? parseUsdAmount(event.detail.transactionValue) : parseUsdAmount(text, "total");
    const upfront = event.detail?.kind === "deal" && event.detail.upfront ? parseUsdAmount(event.detail.upfront, "upfront") : parseUsdAmount(text, "upfront");
    const dealType = classifyDealType(text);
    const idKey = `${event.symbol}:${dealType}:${event.headline.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 70)}`;
    if (seen.has(idKey)) continue;
    seen.add(idKey);
    const base: Omit<HealthcareDeal, "scores" | "riskLabel"> = {
      id: `cf:${event.id}`,
      announcedAt: event.source.datetime * 1000,
      buyer: event.company,
      buyerTicker: LARGE_CAP_TICKERS.has(event.symbol) ? event.symbol : event.symbol,
      seller: inferSeller(event, text),
      sellerTicker: null,
      asset: event.asset ?? (event.detail?.kind === "deal" ? event.detail.asset : null),
      indication: event.diseaseArea,
      dealType,
      modality: classifyModality(text, event),
      therapeuticArea: classifyTherapeuticArea(text, event),
      upfrontUsd: upfront,
      totalValueUsd: total,
      economicsQuality: upfront && total ? "disclosed" : upfront || total ? "partial" : "undisclosed",
      sourceName: event.source.name,
      sourceUrl: event.source.url,
      sourceTier: mapSourceTier(event.source.tier, event.source.name),
      confidence: event.factualConfidence,
      evidence: event.facts[0] ?? event.headline,
      strategicRationale: strategicRationale(dealType, event.symbol, classifyModality(text, event), classifyTherapeuticArea(text, event)),
      pmReadThrough: pmReadThrough(dealType, upfront, total, classifyModality(text, event), classifyTherapeuticArea(text, event)),
      coverageCount: event.coverageCount,
    };
    deals.push({ ...base, ...scoreDeal(base) });
  }
  return deals.sort((a, b) => b.announcedAt - a.announcedAt || b.scores.total - a.scores.total).filter((deal) => deal.announcedAt <= nowMs);
}

function strategicRationale(type: DealType, symbol: string, modality: DealModality, ta: DealTherapeuticArea): string {
  if (type === "m&a") return `${symbol} is committing balance-sheet capital to secure ${modality}/${ta} exposure.`;
  if (type === "licensing" || type === "option") return `${symbol} is buying optionality in ${modality}/${ta} while sharing development risk.`;
  if (type === "collaboration") return `${symbol} is using partnership structure to access ${modality}/${ta} capability without full ownership.`;
  return `${symbol} deal activity adds a capital-flow signal for ${modality}/${ta}.`;
}

function pmReadThrough(type: DealType, upfront: number | null, total: number | null, modality: DealModality, ta: DealTherapeuticArea): string {
  const economics = upfront ? `upfront commitment is visible` : total ? `headline value is disclosed but upfront is not visible` : `economics are not disclosed`;
  const structure = type === "m&a" ? "strategic conviction" : type === "option" || type === "licensing" ? "risk-sharing appetite" : "selective BD interest";
  return `${structure}: ${economics}; watch whether repeat deals confirm ${modality}/${ta} heat rather than one-off noise.`;
}
