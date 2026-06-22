/**
 * Deterministic same-event clustering. Multiple articles covering the SAME
 * underlying event (e.g. three AbbVie–Apogee acquisition write-ups) collapse
 * into one card with a coverage count + the other sources preserved.
 *
 * Conservative by design — prefers UNDER-merging. Two events merge only when
 * they share company + event type + a tight time window AND a corroborating
 * signal (equal key amount, equal target, or high headline-token overlap), with
 * conflicting amounts/targets blocking a merge. No LLM, no network.
 */
import type { BiopharmaEvent, CoverageSource, RelevanceTier } from "./types";

const WINDOW_S = 48 * 3600;
const TOKEN_JACCARD_MIN = 0.5;

/** Money figure → display string + canonical key ("$10.9 Billion" → "10.9b"). */
export function extractDealAmount(text: string): { display: string; key: string } | null {
  const m = text.match(/(?:\$|US\$|USD\s?)\s?\d[\d.,]*\s*(?:billion|bn|million|mn|trillion|tn)\b/i);
  if (!m) return null;
  const display = m[0].replace(/\s+/g, " ").trim();
  const num = display.match(/\d[\d.,]*/)?.[0]?.replace(/,/g, "") ?? "";
  const unit = /billion|bn/i.test(display) ? "b" : /trillion|tn/i.test(display) ? "t" : "m";
  return num ? { display, key: `${num}${unit}` } : null;
}

const TARGET_SUFFIX_RE =
  /\b(Therapeutics|Pharmaceuticals|Pharma|Inc|Incorporated|Corp|Corporation|Ltd|Limited|plc|PLC|Holdings|Sciences|Biosciences|Bio|Biologics|Company|Co)\b\.?/g;

/** Acquisition/partner target → display name + match key ("Apogee Therapeutics"
 * → { name: "Apogee", key: "apogee" }). Returns null when not clearly stated. */
export function extractDealTarget(text: string): { name: string; key: string } | null {
  // Case-insensitive verb match (handles Title Case headlines); the target is
  // then the leading run of Capitalized words that follows.
  const m = text.match(
    /\b(?:to acquire|acquires?|acquisition of|to buy|buyout of|takeover of|deal for|merger with|combine with|tender offer for)\s+(.+)/i,
  );
  if (!m) return null;
  const proper: string[] = [];
  for (const w of m[1].split(/\s+/)) {
    if (/^[A-Z][A-Za-z0-9&.\-]*$/.test(w)) proper.push(w);
    else break;
    if (proper.length >= 4) break;
  }
  if (!proper.length) return null;
  const cleaned = proper.join(" ").replace(TARGET_SUFFIX_RE, "").replace(/[.,]+$/, "").trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  return { name: words.slice(0, 2).join(" "), key: words[0].toLowerCase() };
}

const ACQUIRER_STOP = new Set([
  "the", "inc", "corp", "corporation", "group", "co", "ltd", "plc", "holdings",
  "sciences", "pharmaceuticals", "pharma", "therapeutics", "company", "and",
]);

/** Is the event's company the ACQUIRER in this headline (vs. merely mentioned)?
 * Guards against attributing another company's deal to this ticker. */
export function isLikelyAcquirer(headline: string, company: string): boolean {
  const verb = headline.match(
    /\b(?:to acquire|acquires?|to buy|buyout|takeover|strikes?|deal for|merger with|tender offer for|acquisition of|combine with)\b/i,
  );
  if (!verb || verb.index == null) return false;
  const before = headline.slice(0, verb.index).toLowerCase();
  if (before.trim().length === 0) return true; // verb leads → implied subject = company
  const nameWords = company
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !ACQUIRER_STOP.has(w));
  return nameWords.some((w) => before.includes(w));
}

const STOP = new Set([
  "the", "and", "for", "with", "its", "into", "from", "that", "this", "are", "has",
  "after", "amid", "over", "new", "inc", "corp", "ltd", "plc", "stock", "shares",
  "says", "said", "will", "deal", "billion", "million", "bn", "report", "reports",
]);

function tokens(headline: string): Set<string> {
  const words = headline.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  return new Set(words.filter((w) => w.length >= 3 && !STOP.has(w)));
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter += 1;
  return inter / (a.size + b.size - inter);
}

const textOf = (e: BiopharmaEvent) => `${e.headline} ${e.facts.join(" ")}`;

/** Do two events describe the same underlying event? Conservative. */
export function sameEvent(a: BiopharmaEvent, b: BiopharmaEvent): boolean {
  if (a.symbol !== b.symbol) return false;
  if (a.type !== b.type) return false;
  if (Math.abs(a.source.datetime - b.source.datetime) > WINDOW_S) return false;

  const ta = textOf(a);
  const tb = textOf(b);
  const amtA = extractDealAmount(ta)?.key;
  const amtB = extractDealAmount(tb)?.key;
  const tgtA = extractDealTarget(ta)?.key;
  const tgtB = extractDealTarget(tb)?.key;

  // Conflicting strong signals → definitely different events.
  if (amtA && amtB && amtA !== amtB) return false;
  if (tgtA && tgtB && tgtA !== tgtB) return false;
  // Matching strong signal → same event.
  if (amtA && amtB && amtA === amtB) return true;
  if (tgtA && tgtB && tgtA === tgtB) return true;
  // Otherwise fall back to headline-token overlap (high bar).
  return jaccard(tokens(a.headline), tokens(b.headline)) >= TOKEN_JACCARD_MIN;
}

// Primary-source preference: official/wire > specialist > reputable > general > opinion.
const REL_RANK: Record<RelevanceTier, number> = {
  official_or_wire: 0,
  specialist: 1,
  reputable_media: 2,
  general_financial: 3,
  opinion_low_signal: 4,
};

function byPrimary(a: BiopharmaEvent, b: BiopharmaEvent): number {
  const r = REL_RANK[a.relevance] - REL_RANK[b.relevance];
  if (r !== 0) return r;
  // Tie-break: factual density, then recency.
  const dens = textOf(b).length - textOf(a).length;
  if (dens !== 0) return dens;
  return b.source.datetime - a.source.datetime;
}

function merge(members: BiopharmaEvent[]): BiopharmaEvent {
  if (members.length === 1) return { ...members[0], coverageCount: 1 };
  const sorted = [...members].sort(byPrimary);
  const [primary, ...others] = sorted;
  const coverage: CoverageSource[] = others.map((o) => ({
    name: o.source.name,
    url: o.source.url,
    headline: o.headline,
    tier: o.source.tier,
    datetime: o.source.datetime,
  }));
  return { ...primary, coverageCount: members.length, coverage };
}

/** Cluster same-event articles into single events (each carrying coverage). */
export function clusterEvents(events: BiopharmaEvent[]): BiopharmaEvent[] {
  const clusters: BiopharmaEvent[][] = [];
  for (const e of events) {
    const cluster = clusters.find((c) => sameEvent(c[0], e));
    if (cluster) cluster.push(e);
    else clusters.push([e]);
  }
  return clusters.map(merge);
}
