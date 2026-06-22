/**
 * Defense-in-depth guards for LLM enrichment output. All pure.
 *
 *  - forbiddenClaim: reject outputs containing target prices, buy/sell calls,
 *    PoS, rNPV, valuation impact, etc. (these must never appear).
 *  - numericProvenance: null any field whose numbers/%/$/dates/months are NOT
 *    present in the supplied source text (no fabricated figures survive).
 *  - clampConfidence: thin/short source or many nulls cannot be high confidence.
 */
import type { Confidence, EnrichmentOutput } from "./types";

const FORBIDDEN_RE =
  /\btarget price\b|\bprice target\b|\bpt\b\s*(?:of\s*)?\$|\b(?:raise|raised|cut|lower|lowered)\s+(?:the\s+)?(?:price\s+)?target\b|\bprobability of success\b|\bpos\b|\brnpv\b|\bnpv\b|\bvaluation\b|\bfair value\b|\b(?:over|under)weight\b|\boutperform\b|\bmarket perform\b|\b(?:buy|sell|hold)\s+rating\b|\brated?\s+(?:a\s+)?(?:buy|sell|hold)\b|\brecommend(?:s|ed|ation)?\s+(?:to\s+)?(?:buy|sell|the stock|shares|investors)\b|\bupside\b|\bdownside\b|\bstrong buy\b|\bprice would\b|\b(?:stock|shares)\s+(?:could|will|should|may)\s+(?:rise|fall|reach|hit|double|surge)/i;

/** All human-readable strings in the output (for whole-output scans). */
function allStrings(o: EnrichmentOutput): string[] {
  const out: string[] = [];
  const push = (v: unknown) => {
    if (typeof v === "string") out.push(v);
    else if (Array.isArray(v)) v.forEach(push);
    else if (v && typeof v === "object") Object.values(v).forEach(push);
  };
  push(o.eventTags);
  push(o.asset);
  push(o.diseaseArea);
  push(o.modality);
  push(o.dealTerms);
  push(o.clinicalData);
  push(o.regulatoryData);
  push(o.soWhat);
  push(o.readThrough);
  push(o.caveats);
  return out;
}

export function hasForbiddenClaim(o: EnrichmentOutput): boolean {
  return allStrings(o).some((s) => FORBIDDEN_RE.test(s));
}

// ---- numeric provenance ----
function normalize(s: string): string {
  return s.toLowerCase().replace(/,/g, "");
}

/** True if `value` contains a number / percent / currency / year / month /
 * quarter token that does NOT appear in the source text. */
export function hasUnsupportedNumber(value: string, sourceNorm: string): boolean {
  const nums = value.match(/\d[\d,]*(?:\.\d+)?/g) ?? [];
  for (const n of nums) {
    if (!sourceNorm.includes(n.replace(/,/g, ""))) return true;
  }
  const months = value.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/gi) ?? [];
  for (const m of months) {
    if (!sourceNorm.includes(m.toLowerCase().slice(0, 3))) return true;
  }
  const quarters = value.match(/\bq[1-4]\b/gi) ?? [];
  for (const q of quarters) {
    if (!sourceNorm.includes(q.toLowerCase())) return true;
  }
  return false;
}

const clean = (v: string | null, src: string): string | null =>
  v && hasUnsupportedNumber(v, src) ? null : v;

function cleanObj<T extends object>(o: T | null, src: string): T | null {
  if (!o) return o;
  const out = { ...o } as T;
  const rec = out as Record<string, unknown>;
  for (const k of Object.keys(rec)) {
    const v = rec[k];
    if (typeof v === "string") rec[k] = clean(v, src);
  }
  return out;
}

/**
 * Null every field that surfaces an unsupported number; drop offending array
 * entries. Source-grounded numbers (present in the article) are kept.
 */
export function numericProvenanceGuard(o: EnrichmentOutput, sourceText: string): EnrichmentOutput {
  const src = normalize(sourceText);
  const arr = (a: string[] | null) => (a ? a.filter((s) => !hasUnsupportedNumber(s, src)) : a);
  return {
    ...o,
    eventTags: arr(o.eventTags),
    asset: clean(o.asset, src),
    diseaseArea: clean(o.diseaseArea, src),
    modality: clean(o.modality, src),
    dealTerms: cleanObj(o.dealTerms, src),
    clinicalData: cleanObj(o.clinicalData, src),
    regulatoryData: cleanObj(o.regulatoryData, src),
    soWhat: cleanObj(o.soWhat, src),
    readThrough: o.readThrough
      ? {
          directImpact: clean(o.readThrough.directImpact, src),
          themeImpact: clean(o.readThrough.themeImpact, src),
          peerReadThrough: o.readThrough.peerReadThrough
            ? o.readThrough.peerReadThrough.filter(
                (p) => !p.rationale || !hasUnsupportedNumber(p.rationale, src),
              )
            : o.readThrough.peerReadThrough,
        }
      : o.readThrough,
    caveats: arr(o.caveats),
  };
}

// ---- confidence clamp ----
const ORDER: Confidence[] = ["low", "medium", "high"];
const min = (a: Confidence, b: Confidence): Confidence =>
  ORDER.indexOf(a) <= ORDER.indexOf(b) ? a : b;

/** Count populated leaf fields to gauge how "thin" the enrichment is. */
function populatedCount(o: EnrichmentOutput): number {
  return allStrings(o).length;
}

export function clampConfidence(o: EnrichmentOutput, sourceText: string): EnrichmentOutput {
  let c: Confidence = o.overallConfidence ?? "low";
  // Short / thin source can't support a high-confidence read.
  if (sourceText.trim().length < 240) c = min(c, "medium");
  if (populatedCount(o) < 3) c = min(c, "low");
  return { ...o, overallConfidence: c };
}
