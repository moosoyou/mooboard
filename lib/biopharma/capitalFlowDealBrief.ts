import "server-only";
import { getProvider } from "./llm/enrich";
import type { CapitalFlowDealBrief, HealthcareDeal } from "./capitalFlowTypes";

const DEAL_BRIEF_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["specificRationaleImplication", "keyRisk", "watchNext"],
  properties: {
    specificRationaleImplication: { type: "string" },
    keyRisk: { type: "string" },
    watchNext: { type: "string" },
  },
};

const SYSTEM = [
  "You write a concise, source-grounded biopharma deal brief for an institutional reader.",
  "Use ONLY the provided tracker row and SOURCE ARTICLE EXCERPT. Do not use outside knowledge.",
  "HARD RULE — no fabrication: do NOT state a target class, mechanism of action, modality, or asset name unless it appears verbatim in the SOURCE ARTICLE EXCERPT. The tracker's modality and therapeutic-area are INFERRED classifications, not source facts — never restate them as fact.",
  "Separate facts from interpretation: the facts ('Known from source') are shown to the reader separately and are NOT your job. Your three fields are interpretation/diligence, and any claim beyond the disclosed facts must be phrased as a hypothesis or question, not an assertion.",
  "Return strict JSON only. Keep each field one crisp sentence.",
  "specificRationaleImplication: why this specific transaction matters and the read-through, grounded in the source. If the source gives no asset/mechanism specifics, say plainly that the rationale can't be specified beyond the disclosed terms — do not invent a mechanism.",
  "keyRisk: the most source-supported diligence risk; if the source only supports terms/integration risk, say exactly that.",
  "watchNext: phrase as the open diligence QUESTION(S) / next evidence that would confirm or change the read — e.g. 'Does the official release name the lead asset and stage?'. Never assert un-sourced specifics here.",
  "Forbidden boilerplate: 'bolsters deal appetite', 'signals capital allocation', 'watch for disclosures next', 'strengthens portfolio', 'strategic fit', 'asset-level diligence', 'not enough for standalone valuation work'.",
].join("\n");

interface DealSourceContext {
  title: string | null;
  description: string | null;
  excerpt: string | null;
}

function money(value: number | null): string {
  if (!value) return "undisclosed value";
  return `$${(value / 1_000_000_000).toFixed(value >= 10_000_000_000 ? 0 : 1)}B`;
}

function displayCategory(deal: HealthcareDeal): string {
  if (deal.therapeuticArea === "unknown") return "undisclosed therapeutic category";
  return deal.therapeuticArea.replace(/-/g, " ");
}

function targetHint(deal: HealthcareDeal): string {
  const hints: string[] = [];
  if (deal.modality !== "unknown") hints.push(deal.modality.replace(/-/g, " "));
  if (deal.indication && deal.indication.toLowerCase() !== displayCategory(deal)) hints.push(deal.indication);
  return hints.length ? hints.join(" / ") : displayCategory(deal);
}

const DEAL_TYPE_LABELS: Record<string, string> = {
  "m&a": "M&A / acquisition",
  licensing: "Licensing",
  collaboration: "Collaboration",
  option: "Option",
  royalty: "Royalty",
  equity: "Equity",
  "regional-rights": "Regional rights",
  other: "Deal",
};

/** Hard facts straight from the tracker/source — NOT inferred modality/area. */
function knownFromSource(deal: HealthcareDeal): string[] {
  const facts: string[] = [];
  facts.push(`${deal.buyer} → ${deal.seller} · ${DEAL_TYPE_LABELS[deal.dealType] ?? "Deal"}`);
  if (deal.totalValueUsd) {
    facts.push(
      deal.upfrontUsd && deal.upfrontUsd !== deal.totalValueUsd
        ? `Disclosed value: ${money(deal.totalValueUsd)} total · ${money(deal.upfrontUsd)} upfront`
        : `Disclosed value: ${money(deal.totalValueUsd)}`,
    );
  } else {
    facts.push("Value: undisclosed");
  }
  facts.push(`Announced: ${new Date(deal.announcedAt).toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric" })}`);
  // Named asset is extracted from the source text; indication/therapeutic-area are
  // keyword-inferred classifications, so they are deliberately NOT listed as facts.
  if (deal.asset) facts.push(`Named asset: ${deal.asset}`);
  facts.push(`Source: ${deal.sourceName}`);
  return facts;
}

function sentences(context: DealSourceContext | null): string[] {
  const text = [context?.description, context?.excerpt].filter(Boolean).join(" ");
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s.length > 35 && s.length < 350);
}

function pickSentence(lines: string[], patterns: RegExp[]): string | null {
  for (const re of patterns) {
    const match = lines.find((s) => re.test(s));
    if (match) return match;
  }
  return null;
}

function trimSentence(value: string | null, max = 210): string | null {
  if (!value) return null;
  return value.length <= max ? value : `${value.slice(0, max - 1).trim()}…`;
}

function assetToken(value: string | null): string | null {
  const token = value?.match(/\b[A-Z]{2,}\d{2,}\b/)?.[0] ?? null;
  return token && !/^ASCO\d+$/i.test(token) ? token : null;
}

function deterministicBrief(deal: HealthcareDeal, context: DealSourceContext | null): CapitalFlowDealBrief {
  const value = money(deal.totalValueUsd);
  const lines = sentences(context);
  // Cues are pulled from the SOURCE excerpt only (never the inferred classifiers).
  const assetCue = trimSentence(
    pickSentence(lines, [
      /\b[A-Z]{2,}\d{2,}\b/,
      /first-in-class|best-in-class|late-stage|Phase\s[123]|experimental medicine|drug candidate|technology|medicine/i,
      /once-monthly|under-the-skin|subcutaneous|oral|intravenous|radiopharma|ADC|degrader|antibody|cell therapy|gene therapy/i,
      /disease|cancer|tumou?r|bleeding|metabolic|immune|CNS|rare/i,
    ]),
  );
  const buyerNeed = trimSentence(
    pickSentence(lines, [
      /patent|revenue|pressure|growth driver|next chapter|strategy|franchise|focus|approved|dealmaking|CEO/i,
    ]),
  );
  const termsCue = trimSentence(pickSentence(lines, [/up front|milestone|eligible|premium|close|slated|sales goal/i]), 180);
  const asset = assetToken(assetCue) ?? deal.asset;
  const base = {
    dealId: deal.id,
    knownFromSource: knownFromSource(deal),
    confidence: "deterministic" as const,
    sourceUrl: deal.sourceUrl,
  };

  if (assetCue || buyerNeed) {
    return {
      ...base,
      specificRationaleImplication: assetCue
        ? `Source hook${asset ? ` (${asset})` : ""}: ${assetCue}`
        : `Source-stated rationale cue: ${buyerNeed}`,
      keyRisk: termsCue
        ? `Whether the ${value} economics are justified by the asset path rather than deal scarcity — source terms cue: ${termsCue}`
        : `The excerpt lacks the economics/development detail needed to separate scarcity value from headline M&A interest.`,
      watchNext: asset
        ? `Do ${asset}'s trial design, endpoint timing and competitive profile support the price — and how does management frame the deal (growth, defense, modality entry)?`
        : `Does the official release/filing name the lead asset, clinical stage and remaining endpoints?`,
    };
  }
  return {
    ...base,
    specificRationaleImplication: `Beyond the disclosed terms, the linked source does not specify the asset-level rationale for this ${value} deal — treat the read-through as unconfirmed.`,
    keyRisk: `Over-reading capital-flow direction from a source-light row: named assets, stage, mechanism and premium are not disclosed here.`,
    watchNext: `What do the buyer/target transaction materials name as the lead assets, development stage, premium and management's stated rationale?`,
  };
}

function decodeHtml(value: string): string {
  let decoded = value;
  for (let i = 0; i < 2; i += 1) {
    decoded = decoded
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&apos;/g, "'")
      .replace(/&nbsp;/g, " ")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
  }
  return decoded;
}

function stripTags(html: string): string {
  return decodeHtml(html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
}

function meta(html: string, name: string): string | null {
  const re = new RegExp(`<meta[^>]+(?:name|property)=["']${name}["'][^>]+content=["']([^"']+)["'][^>]*>`, "i");
  const reverse = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["']${name}["'][^>]*>`, "i");
  return decodeHtml(html.match(re)?.[1] ?? html.match(reverse)?.[1] ?? "").trim() || null;
}

async function fetchDealSourceContext(url: string): Promise<DealSourceContext | null> {
  if (!/^https:\/\/www\.biopharmadive\.com\//.test(url)) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    const res = await fetch(url, {
      cache: "no-store",
      signal: controller.signal,
      headers: {
        accept: "text/html,application/xhtml+xml",
        "user-agent": "Mozilla/5.0 (compatible; MooboardBot/1.0; +https://mooboard.xyz)",
      },
    });
    if (!res.ok) return null;
    const html = await res.text();
    const title = stripTags(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "") || null;
    const description = meta(html, "description") ?? meta(html, "og:description");
    const articleish = html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ");
    const blocks = Array.from(articleish.matchAll(/<(?:p|li)[^>]*>([\s\S]*?)<\/(?:p|li)>/gi))
      .map((m) => stripTags(m[1]))
      .filter((t) => t.length > 60 && !/sign up|newsletter|copyright|advertisement|permission granted/i.test(t));
    const excerpt = blocks.slice(0, 12).join(" ").slice(0, 3500) || null;
    return title || description || excerpt ? { title, description, excerpt } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function buildUser(deal: HealthcareDeal, context: DealSourceContext | null): string {
  return [
    "BioPharma Dive tracker row:",
    `Date: ${new Date(deal.announcedAt).toISOString().slice(0, 10)}`,
    `Buyer: ${deal.buyer}`,
    `Target: ${deal.seller}`,
    `Deal type: ${deal.dealType}`,
    `Disclosed consideration: ${deal.totalValueUsd ?? "null"} USD`,
    `Tracker evidence: ${deal.evidence}`,
    `Source: ${deal.sourceName}`,
    `URL: ${deal.sourceUrl}`,
    "",
    "INFERRED CLASSIFICATION (keyword-derived, NOT a source claim — do not restate as fact):",
    `  therapeutic-area=${displayCategory(deal)}; modality/focus=${targetHint(deal)}`,
    "",
    "SOURCE ARTICLE EXCERPT (use only if present; do not infer beyond it):",
    `Title: ${context?.title ?? "null"}`,
    `Description: ${context?.description ?? "null"}`,
    `Excerpt: ${context?.excerpt ?? "null"}`,
    "",
    "Write three fields: specificRationaleImplication, keyRisk, watchNext (open diligence questions). Do not state any mechanism/target/asset/modality that isn't verbatim in the excerpt. If the source is thin, say exactly what is missing and what evidence would resolve it.",
  ].join("\n");
}

function clean(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

const GENERIC_PATTERNS = [
  /bolsters?\s+deal\s+appetite/i,
  /watch\s+for\s+disclosures?\s+next/i,
  /strengthens?\s+.*portfolio/i,
  /strategic\s+fit/i,
  /signals?\s+capital\s+allocation/i,
  /not\s+enough\s+for\s+standalone\s+valuation/i,
];

function isGeneric(value: string): boolean {
  return GENERIC_PATTERNS.some((re) => re.test(value));
}

export async function buildCapitalFlowDealBrief(deal: HealthcareDeal): Promise<CapitalFlowDealBrief> {
  const context = await fetchDealSourceContext(deal.sourceUrl);
  const fallback = deterministicBrief(deal, context);
  const provider = getProvider();
  if (!provider) return fallback;
  try {
    const raw = await provider.complete(SYSTEM, buildUser(deal, context), DEAL_BRIEF_SCHEMA);
    if (!raw || typeof raw !== "object") return fallback;
    const o = raw as Record<string, unknown>;
    const specificRationaleImplication = clean(o.specificRationaleImplication);
    const keyRisk = clean(o.keyRisk);
    const watchNext = clean(o.watchNext);
    if (!specificRationaleImplication || !keyRisk || !watchNext) return fallback;
    if ([specificRationaleImplication, keyRisk, watchNext].some(isGeneric)) return fallback;
    return {
      dealId: deal.id,
      knownFromSource: knownFromSource(deal), // facts always deterministic
      specificRationaleImplication,
      keyRisk,
      watchNext,
      confidence: "llm",
      sourceUrl: deal.sourceUrl,
    };
  } catch {
    return fallback;
  }
}
