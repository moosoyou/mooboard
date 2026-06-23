import type { NewsItem } from "../types";
import type { BiopharmaEvent, RelevanceTier } from "./types";
import { scoreRelevance, shouldDrop } from "./sourceRelevance";

/**
 * Morning Bio News-style source discipline for Biopharma primary cards.
 *
 * A source may originate a standalone event only if it is a trusted primary
 * publisher class: official/wire, specialist healthcare trade press, or a
 * high-quality mainstream outlet resolved either from source name or URL/domain.
 * Low-signal opinion/general-finance sources may still be retained as clustered
 * coverage, but they should never be the only anchor for a card.
 */
const OFFICIAL_STYLE_HEADLINE_RE =
  /\b(announces?|receives?|reports?|presents?|publishes?|submits?|files?|wins?|secures?|grants?|approves?|accepts?|completes?|initiates?)\b[\s\S]{0,80}\b(phase\s*(1|2|3|i{1,3})|top-?line|results?|data|fda|ema|chmp|approval|approved|clearance|submission|application|endpoint|acquisition|acquire|buyout|transaction|milestone|royalty|label expansion)\b/i;
const AGENCY_ACTION_HEADLINE_RE =
  /\b(fda|ema|chmp|mhra|pmda)\b[\s\S]{0,80}\b(approves?|approval|authori[sz]es?|clearance|accepts?|grants?|recommends?|backs?|rejects?|issues?|decision|panel|committee|review)\b/i;

function isOfficialStyleHeadline(headline: string): boolean {
  return OFFICIAL_STYLE_HEADLINE_RE.test(headline) || AGENCY_ACTION_HEADLINE_RE.test(headline);
}

function isTrustedSyndicator(source: string): boolean {
  return /^(yahoo|benzinga)$/i.test(source.trim());
}

const COMPANY_STOP = new Set([
  "the", "inc", "corp", "corporation", "company", "co", "ltd", "plc", "pharmaceuticals",
  "pharmaceutical", "pharma", "therapeutics", "sciences", "biosciences", "biologics", "group", "and",
]);

export function mentionsCompanyOrTicker(text: string, symbol: string, company: string): boolean {
  const lower = text.toLowerCase();
  if (new RegExp(`\\b${symbol.replace(/[^a-z0-9]/gi, "")}\\b`, "i").test(text)) return true;
  const tokens = company
    .toLowerCase()
    .split(/[\s&]+/)
    .map((t) => t.replace(/[^a-z0-9]/g, ""))
    .filter((t) => t.length >= 3 && !COMPANY_STOP.has(t));
  return tokens.some((t) => new RegExp(`\\b${t}\\b`).test(lower));
}

export function canOriginateFromRelevance(args: {
  tier: RelevanceTier;
  opinionLike: boolean;
  materialEventSubstance?: boolean;
  officialStyle?: boolean;
  trustedSyndicator?: boolean;
  dropped?: boolean;
}): boolean {
  if (args.dropped) return false;
  if (args.opinionLike) return false;
  if (args.tier === "official_or_wire" || args.tier === "specialist") return true;
  if (args.tier === "reputable_media") return !!args.materialEventSubstance;
  if (args.tier === "general_financial") {
    return !!args.materialEventSubstance && !!args.officialStyle && !!args.trustedSyndicator;
  }
  return false;
}

export function canOriginateBiopharmaEvent(item: NewsItem): boolean {
  const rel = scoreRelevance({
    headline: item.headline,
    summary: item.summary,
    source: item.source,
    url: item.url,
  });
  return canOriginateFromRelevance({
    tier: rel.tier,
    opinionLike: rel.opinionLike,
    materialEventSubstance: rel.materialEventSubstance,
    officialStyle: isOfficialStyleHeadline(item.headline),
    trustedSyndicator: isTrustedSyndicator(item.source),
    dropped: shouldDrop(rel),
  });
}

export function canOriginateEvent(event: BiopharmaEvent): boolean {
  const rel = scoreRelevance({
    headline: event.headline,
    summary: event.facts.join(" "),
    source: event.source.name,
    url: event.source.url,
  });
  return canOriginateFromRelevance({
    tier: rel.tier,
    opinionLike: rel.opinionLike,
    materialEventSubstance: rel.materialEventSubstance,
    officialStyle: isOfficialStyleHeadline(event.headline),
    trustedSyndicator: isTrustedSyndicator(event.source.name),
    dropped: shouldDrop(rel),
  });
}
