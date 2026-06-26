/**
 * Fact-driven molecular-target overlay for the trial-derived clinical pipeline.
 * ClinicalTrials.gov carries no target/MoA field, so targets come from two
 * version-controlled, provenance-tagged tiers:
 *
 *  1. ChEMBL (EMBL-EBI) — the authoritative spine. `npm run sync:moa`.
 *  2. Public disclosure (LLM web-extraction) — fills ChEMBL gaps for brand-new
 *     assets whose mechanism is disclosed but not yet catalogued. Every entry is
 *     citation-gated (source URL + verbatim quote). `npm run sync:moa:disclosures`.
 *
 * Integrity rule: an asset shows a target ONLY if one of these tiers resolved
 * it — never a guess. ChEMBL wins when both have it; disclosure entries surface
 * with a distinct marker so they're never conflated with ChEMBL-verified ones.
 */
import chembl from "./data/moaTargets.generated.json";
import disclosures from "./data/moaDisclosures.generated.json";
import { formatTargets, type MoaTargetFact } from "./moaFormat";

interface ChemblData {
  _meta: { source: string };
  targets: Record<string, { asset: string; chemblId: string; targets: MoaTargetFact[] }>;
}
interface DisclosureData {
  _meta: { source: string };
  targets: Record<string, { asset: string; target: string; sourceUrl: string; quote: string }>;
}

const CHEMBL = chembl as unknown as ChemblData;
const DISCLOSURES = disclosures as unknown as DisclosureData;

/** Provenance label for the authoritative (ChEMBL) tier, shown as attribution. */
export const MOA_SOURCE = CHEMBL._meta.source;

export interface MoaResult {
  label: string;
  /** "chembl" = database-verified; "disclosure" = company-disclosed, citation-gated. */
  source: "chembl" | "disclosure";
  citation?: { url: string; quote: string };
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Pure resolver — kept separate from the JSON imports so it's unit-testable.
 * ChEMBL takes priority; disclosure is the fallback tier. Tries the exact key
 * then a parenthetical-stripped form (so "Pembrolizumab (MK-3475)" resolves).
 */
export function pickMoa(
  asset: string,
  chemblTargets: ChemblData["targets"],
  disclosureTargets: DisclosureData["targets"],
): MoaResult | null {
  for (const key of [norm(asset), norm(asset.replace(/\([^)]*\)/g, ""))]) {
    const c = chemblTargets[key];
    if (c) {
      const label = formatTargets(c.targets);
      if (label) return { label, source: "chembl" };
    }
    const d = disclosureTargets[key];
    if (d?.target) {
      return { label: d.target, source: "disclosure", citation: { url: d.sourceUrl, quote: d.quote } };
    }
  }
  return null;
}

/** Curated molecular target for an asset name, or null when no tier resolved it. */
export function moaTarget(asset: string): MoaResult | null {
  return pickMoa(asset, CHEMBL.targets, DISCLOSURES.targets);
}
