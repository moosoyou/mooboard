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
import { formatTargets, type MoaTargetFact, type MoaResult } from "./moaFormat";

export type { MoaResult };

interface ChemblData {
  _meta: { source: string; syncedAt?: string; assetsScanned?: number; assetsResolved?: number };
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

/**
 * When the committed ChEMBL snapshot was generated, and how big it is.
 *
 * WHY THIS IS EXPORTED. The snapshot is refreshed by a scheduled job, and that
 * job can stop delivering without anything breaking: the file still parses, the
 * matrix still renders, assets simply resolve to no target. It stayed stale for
 * 53 days exactly that way — the sync kept producing good snapshots, they never
 * reached production, and the board reported ~6% target coverage as if that were
 * the answer rather than a symptom.
 *
 * Every other lane on this board stamps its own freshness — short interest
 * carries its settlement date, trial checks say "checked 4m ago". This one had
 * no way to: `syncedAt` was not even in the type. Now it is, so the age can be
 * rendered and a pipeline that quietly stops delivering says so.
 */
export const MOA_SNAPSHOT = {
  syncedAt: CHEMBL._meta.syncedAt ?? null,
  assetsScanned: CHEMBL._meta.assetsScanned ?? null,
  assetsResolved: CHEMBL._meta.assetsResolved ?? null,
} as const;

/** Past this, the snapshot is old enough that thin target coverage is more
 *  likely a stalled sync than a genuine absence of mapped targets. */
export const MOA_STALE_DAYS = 21;

/**
 * Age of the snapshot in CALENDAR days, or null when it carries no date.
 *
 * Deliberately date-to-date, not elapsed hours. `syncedAt` is a full timestamp
 * (13:01Z on the snapshot this was written against), so flooring elapsed time
 * would report 52 days until early afternoon and 53 after — a number that moves
 * under the reader for no reason they can see. "Dated 06-29, that is 53 days
 * ago" is what the line means, and it should hold all day.
 *
 * `today` is injected so the arithmetic is deterministic and testable.
 */
export function moaSnapshotAgeDays(today: string): number | null {
  if (!MOA_SNAPSHOT.syncedAt) return null;
  const syncedDate = MOA_SNAPSHOT.syncedAt.slice(0, 10);
  const ms = Date.parse(`${today}T00:00:00Z`) - Date.parse(`${syncedDate}T00:00:00Z`);
  return Number.isFinite(ms) ? Math.max(0, Math.round(ms / 86_400_000)) : null;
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
