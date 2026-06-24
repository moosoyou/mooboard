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
  "Use ONLY the provided BioPharma Dive tracker row and SOURCE ARTICLE EXCERPT. Do not use outside knowledge or invent product names, mechanisms, indications, or financial terms.",
  "Quality bar: write like a sharp healthcare PM, not a generic summarizer. The user already knows buyer paid target for a category; add the specific asset/franchise/mechanism/indication implication if the source supports it.",
  "If the excerpt names assets, technology, indication, premium, development stage, or buyer strategic quote, use those specifics. If it does not, state the exact source limitation instead of padding.",
  "Return strict JSON only. Keep each field one crisp sentence, useful for mobile display.",
  "specificRationaleImplication: combine why this transaction matters and the read-through in one event-specific sentence; avoid separate buyer/seller rationale.",
  "keyRisk: name the most source-supported diligence risk, not generic integration risk, unless the source only supports integration/terms risk.",
  "pmReadThrough: make it investor-useful: what changes in category scarcity, buyer pattern, modality appetite, franchise defense, or competitive intensity because of THIS deal.",
  "watchNext: state the next evidence item that would change interpretation; avoid generic 'watch for disclosures' unless the source truly lacks asset detail.",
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
  const focus = targetHint(deal);
  const sparse = deal.sourceUrl.includes("biotech-pharma-deals-merger-acquisitions-tracker");
  const lines = sentences(context);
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
  const asset = assetToken(assetCue);
  if (assetCue || buyerNeed) {
    return {
      dealId: deal.id,
      specificRationaleImplication: assetCue
        ? `${deal.buyer} is buying ${deal.seller} for ${value} around ${asset ? `${asset}: ` : "this source-stated hook: "}${assetCue}`
        : `${deal.buyer} is buying ${deal.seller} for ${value}; source-stated rationale cue: ${buyerNeed}`,
      keyRisk: termsCue
        ? `Risk is whether the ${value} upfront/contingent economics can be justified by the asset path, not just by deal scarcity: ${termsCue}`
        : `Risk is that the article does not provide enough economics or development detail to separate scarcity value from headline M&A excitement.`,
      pmReadThrough: buyerNeed && buyerNeed !== assetCue
        ? `Read-through is buyer-specific, not generic sector appetite: ${buyerNeed}`
        : `Read-through is asset-specific: the deal only matters if the acquired program can shift ${deal.buyer}'s growth mix, not because another large buyer wrote a check.`,
      watchNext: asset
        ? `Verify ${asset}'s trial design, endpoint timing, and competitive profile against current treatment burden before treating this as durable growth replacement.`
        : assetCue
          ? `Verify the official release/filing for the named asset, clinical stage, remaining endpoints, and whether management frames it as growth, defense, or modality entry.`
        : `Find official transaction materials that name the assets, stage, and buyer rationale before assigning portfolio-level significance.`,
      confidence: "deterministic",
      sourceUrl: deal.sourceUrl,
    };
  }
  return {
    dealId: deal.id,
    specificRationaleImplication: sparse
      ? `${deal.buyer} → ${deal.seller} is a ${value} ${focus} M&A row, but the tracker alone does not disclose the asset logic needed for a high-conviction read-through.`
      : `${deal.buyer} is using ${value} M&A to buy ${deal.seller}'s ${focus} exposure; the source excerpt did not yield a named asset or mechanism in this run.`,
    keyRisk: sparse
      ? `The tracker row lacks named assets, stage, and mechanism, so the main risk is over-reading capital-flow direction from a source-light transaction row.`
      : `The linked source needs official follow-up for named assets, stage, mechanism, and premium detail before drawing a thesis-level conclusion.`,
    pmReadThrough: `${displayCategory(deal)} deal flow is only investable if clustered with comparable asset buys; this row is a prompt for source work, not a conclusion.`,
    watchNext: sparse
      ? `Find the buyer or target transaction release and extract named assets, development stage, premium, and management's stated rationale.`
      : `Re-open the BioPharma Dive source or official release and extract the named assets, stage, and management rationale.` ,
    confidence: "deterministic",
    sourceUrl: deal.sourceUrl,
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
    `Therapeutic category: ${displayCategory(deal)}`,
    `Inferred modality/focus: ${targetHint(deal)}`,
    `Deal type: ${deal.dealType}`,
    `Disclosed consideration: ${deal.totalValueUsd ?? "null"} USD`,
    `Tracker evidence: ${deal.evidence}`,
    `Source: ${deal.sourceName}`,
    `URL: ${deal.sourceUrl}`,
    "",
    "SOURCE ARTICLE EXCERPT (use only if present; do not infer beyond it):",
    `Title: ${context?.title ?? "null"}`,
    `Description: ${context?.description ?? "null"}`,
    `Excerpt: ${context?.excerpt ?? "null"}`,
    "",
    "Write a PM-style deal brief with one combined specific rationale & implication, key risk, PM read-through, and watch-next. If all you can say is generic, explicitly say what source detail is missing and what specific evidence would be needed.",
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
    const pmReadThrough = clean(o.pmReadThrough);
    const watchNext = clean(o.watchNext);
    if (!specificRationaleImplication || !keyRisk || !pmReadThrough || !watchNext) return fallback;
    const fields = [specificRationaleImplication, keyRisk, pmReadThrough, watchNext];
    if (fields.some(isGeneric)) return fallback;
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
