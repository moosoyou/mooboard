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
import { BIOPHARMA_UNIVERSE, BIO_BY_SYMBOL } from "./universe";
import { canOriginateEvent } from "./sourceTrust";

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

// ---- cross-ticker deal fingerprinting ------------------------------------
// Distinctive lowercase name tokens → ticker, so the ACQUIRER can be resolved
// from the headline even when the article was served under another feed's ticker.
const NAME_GENERIC = new Set([
  "pharmaceuticals", "pharmaceutical", "pharma", "therapeutics", "sciences",
  "biosciences", "bio", "biologics", "nordisk", "group", "inc", "corp", "co",
  "plc", "ltd", "and",
]);
const COMPANY_TOKENS: { symbol: string; tokens: string[] }[] = BIOPHARMA_UNIVERSE.map(
  (e) => ({
    symbol: e.symbol,
    tokens: e.company
      .toLowerCase()
      .split(/[\s&]+/)
      .map((t) => t.replace(/[^a-z0-9]/g, ""))
      .filter((t) => t.length >= 3 && !NAME_GENERIC.has(t)),
  }),
);

/** The universe company appearing EARLIEST in the text = the likely acquirer
 * (deal headlines lead with the buyer). Returns a ticker, or null. */
function acquirerKey(text: string): string | null {
  const lower = text.toLowerCase();
  let best: string | null = null;
  let bestIdx = Infinity;
  for (const c of COMPANY_TOKENS) {
    for (const tok of c.tokens) {
      const idx = lower.search(new RegExp(`\\b${tok}\\b`));
      if (idx >= 0 && idx < bestIdx) {
        bestIdx = idx;
        best = c.symbol;
      }
    }
  }
  return best;
}

/** Target via verb-form ("to buy X", "acquire X"), "deal with X", or noun-form
 * ("X buyout"). Used only for cross-ticker fingerprinting. */
function robustTargetKey(text: string): string | null {
  const v = extractDealTarget(text);
  if (v) return v.key;
  // "X's deal/partnership/agreement with Y"
  const w = text.match(/\b(?:deal|partnership|collaboration|agreement|tie-?up)\s+with\s+([A-Za-z][A-Za-z0-9&.\-]+)/i);
  if (w && /^[A-Z]/.test(w[1])) {
    const k = w[1].replace(TARGET_SUFFIX_RE, "").replace(/[.,]+$/, "").trim().toLowerCase();
    if (k) return k;
  }
  const m = text.match(
    /\b([A-Za-z][A-Za-z0-9&.\-]*(?:\s+[A-Za-z][A-Za-z0-9&.\-]*){0,3})\s+(?:buyout|takeover|acquisition)\b/i,
  );
  if (!m) return null;
  const words = m[1]
    .split(/\s+/)
    .filter((w) => /^[A-Z]/.test(w) && !/^(billion|million|trillion|bn|mn|tn|deal|its|the|new)$/i.test(w));
  const cleaned = words.join(" ").replace(TARGET_SUFFIX_RE, "").replace(/[.,]+$/, "").trim();
  const cw = cleaned.split(/\s+/).filter(Boolean);
  return cw.length ? cw[0].toLowerCase() : null;
}

function parseAmt(key: string): { n: number; u: string } | null {
  const m = key.match(/^([\d.]+)([mbt])$/);
  return m ? { n: parseFloat(m[1]), u: m[2] } : null;
}
/** Tolerant amount match — handles rounding ("$10.9B" vs "$11B"). */
function amountsClose(a: string, b: string): boolean {
  const pa = parseAmt(a);
  const pb = parseAmt(b);
  if (!pa || !pb) return a === b;
  if (pa.u !== pb.u) return false; // different magnitude → not the same figure
  const hi = Math.max(pa.n, pb.n);
  return hi > 0 && Math.abs(pa.n - pb.n) / hi <= 0.15;
}

export interface DealFingerprint {
  acquirer: string; // ticker
  target: string;
  amount: string | null;
}
/** A confident acquisition fingerprint, or null. Requires BOTH an acquirer
 * (universe company) and a target — so passing mentions don't fingerprint. */
export function dealFingerprint(text: string): DealFingerprint | null {
  const acquirer = acquirerKey(text);
  const target = robustTargetKey(text);
  if (!acquirer || !target) return null;
  if (target === acquirer.toLowerCase()) return null;
  return { acquirer, target, amount: extractDealAmount(text)?.key ?? null };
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

function eventSubjectKey(text: string): string | null {
  const lower = text.toLowerCase();
  if (/\bflu vaccine\b|seasonal flu vaccine|influenza vaccine/i.test(text) && /\bfda\b|adcom|advisory committee|panel/i.test(text)) {
    return "flu-vaccine-fda-panel";
  }
  const productCode = lower.match(/\bmrna-\d+\b/)?.[0];
  if (productCode) return productCode;
  const branded = text.match(/\b([A-Z][A-Za-z0-9-]{2,})®/)?.[1]?.toLowerCase();
  if (branded) return branded;
  return null;
}

/** Do two events describe the same underlying event? Conservative. */
export function sameEvent(a: BiopharmaEvent, b: BiopharmaEvent): boolean {
  if (Math.abs(a.source.datetime - b.source.datetime) > WINDOW_S) return false;

  const ta = textOf(a);
  const tb = textOf(b);

  // Cross-ticker deal path: when BOTH headlines are confident acquisitions,
  // merge iff same acquirer + same target (amount must not strongly conflict).
  // This is terminal — two distinct fingerprinted deals are NOT the same event.
  const fa = dealFingerprint(ta);
  const fb = dealFingerprint(tb);
  if (fa && fb) {
    if (fa.acquirer !== fb.acquirer || fa.target !== fb.target) return false;
    if (fa.amount && fb.amount && !amountsClose(fa.amount, fb.amount)) return false;
    return true;
  }

  // Same-ticker path: needs same ticker + type + a corroborating signal.
  if (a.symbol !== b.symbol) return false;
  if (a.type !== b.type) return false;
  const amtA = extractDealAmount(ta)?.key;
  const amtB = extractDealAmount(tb)?.key;
  const tgtA = extractDealTarget(ta)?.key;
  const tgtB = extractDealTarget(tb)?.key;
  if (amtA && amtB && amtA !== amtB) return false;
  if (tgtA && tgtB && tgtA !== tgtB) return false;
  if (amtA && amtB && amtA === amtB) return true;
  if (tgtA && tgtB && tgtA === tgtB) return true;
  const subjectA = eventSubjectKey(ta);
  const subjectB = eventSubjectKey(tb);
  if (subjectA && subjectB) return subjectA === subjectB;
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

const ROUNDUP_RE = /[|;]|stock movers|\bmovers\b|watchlist|round-?up|things to know|what to watch/i;

/** Penalty for poor primary candidates: multi-topic roundups and amount-less
 * deal headlines should not become the card's title when a clean one exists. */
function demerit(e: BiopharmaEvent): number {
  let d = 0;
  if (ROUNDUP_RE.test(e.headline)) d += 2;
  if (!extractDealAmount(textOf(e))) d += 1;
  return d;
}

function byPrimary(a: BiopharmaEvent, b: BiopharmaEvent): number {
  const r = REL_RANK[a.relevance] - REL_RANK[b.relevance];
  if (r !== 0) return r;
  const dm = demerit(a) - demerit(b);
  if (dm !== 0) return dm;
  // Tie-break: factual density, then recency.
  const dens = textOf(b).length - textOf(a).length;
  if (dens !== 0) return dens;
  return b.source.datetime - a.source.datetime;
}

function merge(members: BiopharmaEvent[], acquirerSym?: string | null): BiopharmaEvent {
  if (members.length === 1) return { ...members[0], coverageCount: 1 };
  // Prefer the acquirer's own article as primary, then quality/density/recency.
  const sorted = [...members].sort((a, b) => {
    if (acquirerSym) {
      const r = (a.symbol === acquirerSym ? 0 : 1) - (b.symbol === acquirerSym ? 0 : 1);
      if (r !== 0) return r;
    }
    return byPrimary(a, b);
  });
  const [primary, ...others] = sorted;
  const coverage: CoverageSource[] = others.map((o) => ({
    name: o.source.name,
    url: o.source.url,
    headline: o.headline,
    tier: o.source.tier,
    datetime: o.source.datetime,
  }));
  let out: BiopharmaEvent = { ...primary, coverageCount: members.length, coverage };
  // If the deal is clearly the acquirer's but the primary article came from a
  // cross-posted ticker feed, re-attribute the card to the acquirer.
  if (acquirerSym && out.symbol !== acquirerSym) {
    const co = BIO_BY_SYMBOL.get(acquirerSym);
    if (co) out = { ...out, symbol: acquirerSym, company: co.company };
  }
  return out;
}

/** Cluster same-event articles into single events (each carrying coverage). */
export function clusterEvents(events: BiopharmaEvent[]): BiopharmaEvent[] {
  const clusters: BiopharmaEvent[][] = [];
  for (const e of events) {
    const cluster = clusters.find((c) => sameEvent(c[0], e));
    if (cluster) cluster.push(e);
    else clusters.push([e]);
  }
  return clusters
    .filter((c) => c.some(canOriginateEvent))
    .map((c) => {
      const acquirerSym = c.map((e) => dealFingerprint(textOf(e))?.acquirer).find((s): s is string => !!s) ?? null;
      return merge(c, acquirerSym);
    });
}
