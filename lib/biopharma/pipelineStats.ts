/**
 * Pure aggregation of clinical-trial records into a company "clinical pipeline":
 * active programs grouped by asset × indication × phase. Kept free of
 * `server-only` and network so it's unit-tested directly.
 *
 * This is the *trial-derived* pipeline (what's registered + running), not the
 * company's official IR pipeline. The `assetKey` is a conservative normalized
 * grouping key — designed so a future curated official-asset record can attach
 * to it (Phase B) without reshaping this data.
 */

import { therapeuticArea, type TherapeuticArea } from "./therapeuticArea";

export type PipelinePhase = "Phase 1" | "Phase 2" | "Phase 3" | "Phase 4" | "Other";

export const PHASE_RANK: Record<PipelinePhase, number> = {
  Other: 0,
  "Phase 1": 1,
  "Phase 2": 2,
  "Phase 3": 3,
  "Phase 4": 4,
};

/** Developmental matrix columns (Phase 4 is post-marketing → shown separately). */
export const MATRIX_PHASES: PipelinePhase[] = ["Phase 1", "Phase 2", "Phase 3"];

export interface RawStudy {
  nctId: string;
  phases: string[]; // raw CT.gov values, e.g. ["PHASE2","PHASE3"]
  status: string;
  interventions: { name: string; type: string }[];
  conditions: string[];
  title?: string; // briefTitle — used to infer the target area for healthy-only PK studies
}

export interface PipelineTrial {
  nctId: string;
  status: string;
}

export interface PipelineProgram {
  assetKey: string;
  asset: string;
  indication: string;
  phase: PipelinePhase;
  trials: PipelineTrial[];
  /** Therapeutic area for coloring. For healthy-only PK studies this is inherited
   * from the asset's lead area (see aggregatePipeline). */
  area: TherapeuticArea;
  /** True when the study(ies) only enrolled healthy volunteers (no disease condition). */
  isHealthy?: boolean;
}

export interface PipelineAsset {
  assetKey: string;
  asset: string;
  /** Furthest-along phase across this asset's programs. */
  topPhase: PipelinePhase;
  /** The asset's lead therapeutic area — trial-count × phase weighted over its
   * disease (non-healthy) programs; "Other" only if nothing classifies. */
  area: TherapeuticArea;
  programs: PipelineProgram[];
  /** Resolved molecular target (attached server-side by the pipeline engine);
   * null/undefined when no tier resolved it. */
  target?: import("./moaFormat").MoaResult | null;
}

/**
 * How much of the sponsor's registry a matrix was built from. `read` counts the
 * studies CT.gov returned for the sponsor query (before the attribution guard
 * and aggregation drop anything); `total` is CT.gov's own count for that query.
 * `truncated` means the reader hit its page/time cap with pages outstanding, so
 * the matrix is PARTIAL — the UI must say so and the pipeline cron must not
 * diff it.
 */
export interface PipelineCoverage {
  read: number;
  total: number | null;
  truncated: boolean;
}

export interface PipelineData {
  symbol: string;
  company: string;
  source: "clinicaltrials";
  totalTrials: number;
  assetCount: number;
  programCount: number;
  phaseCounts: Record<PipelinePhase, number>;
  assets: PipelineAsset[];
  updatedAt: number;
  /** Set by the live reader; absent on data built elsewhere (tests, fixtures). */
  coverage?: PipelineCoverage;
}

/**
 * A pipeline resolution with an explicit transient-failure flag so the UI can
 * distinguish "couldn't load" (ClinicalTrials.gov error/rate-limit) from a
 * genuine empty. `pipeline` is null in BOTH the failed and the genuine-empty
 * cases; `failed` is the discriminator. Kept here (not in the server-only
 * engine) so the client hook can share the shape.
 */
export interface PipelineResult {
  pipeline: PipelineData | null;
  failed: boolean;
}

/** Highest developmental phase present in a trial's phase list. */
export function normalizePhase(phases: string[]): PipelinePhase {
  const up = phases.map((p) => p.toUpperCase());
  if (up.includes("PHASE4")) return "Phase 4";
  if (up.includes("PHASE3")) return "Phase 3";
  if (up.includes("PHASE2")) return "Phase 2";
  if (up.some((p) => p === "PHASE1" || p === "EARLY_PHASE1")) return "Phase 1";
  return "Other";
}

const COMPARATOR_RE = /\b(placebo|saline|standard of care|best supportive|vehicle|sham|matching)\b/i;

/**
 * Intervention types that carry an experimental asset. CT.gov v2 sends enum
 * values — DRUG, BIOLOGICAL, GENETIC, COMBINATION_PRODUCT — so the pattern has
 * to accept the underscore. It was written as "combination product" and never
 * matched: every drug-device combination was dropped, which is why Halozyme
 * (its one active Phase 3, XYOSTED, is a COMBINATION_PRODUCT) read as an empty
 * pipeline, and AZN, Roche, GSK, argenx and Otsuka lost trials too (measured
 * 2026-09-28). The space form stays accepted for the v1-style labels in fixtures.
 */
export const DRUG_TYPE_RE = /drug|biological|combination[ _]product|genetic/i;

/** Pick the experimental asset from a trial's interventions: first drug/biological
 * that isn't a comparator. Returns null for non-drug studies (devices, behavioral). */
export function pickAsset(interventions: { name: string; type: string }[]): string | null {
  const drugs = interventions.filter(
    (i) => DRUG_TYPE_RE.test(i.type ?? "") && i.name && !COMPARATOR_RE.test(i.name),
  );
  return drugs[0]?.name?.trim() ?? null;
}

/** Conservative grouping key — lowercase + collapse whitespace. Deliberately
 * does NOT merge synonyms/code-names (under-merge beats wrong-merge). */
export function assetKeyOf(asset: string): string {
  return asset.toLowerCase().replace(/\s+/g, " ").trim();
}

const EMPTY_PHASE_COUNTS = (): Record<PipelinePhase, number> => ({
  Other: 0,
  "Phase 1": 0,
  "Phase 2": 0,
  "Phase 3": 0,
  "Phase 4": 0,
});

/** A study that only enrolled healthy volunteers (PK/PD), with no disease condition. */
const HEALTHY_RE = /\bhealthy\b|\bvolunteers?\b/i;
const isHealthyCondition = (c: string) => HEALTHY_RE.test(c) && !/cancer|tumou?r|disease in/i.test(c);

/**
 * Aggregate raw studies into the pipeline. Studies without a developmental phase
 * or an experimental drug are skipped. The disease indication is the first
 * NON-healthy condition; studies that only list "healthy volunteers" are kept as
 * a PK/early program whose area is inferred from the trial title, then (if still
 * unknown) inherited from the asset's lead area. Programs are deduped by
 * asset × indication × phase; trials by NCT id.
 */
export function aggregatePipeline(
  studies: RawStudy[],
  meta: { symbol: string; company: string },
): PipelineData {
  const programs = new Map<string, PipelineProgram>();
  const usedTrials = new Set<string>();
  let totalTrials = 0;

  for (const s of studies) {
    const phase = normalizePhase(s.phases);
    if (phase === "Other") continue;
    const asset = pickAsset(s.interventions);
    if (!asset) continue;
    const conditions = s.conditions.map((c) => c.trim()).filter(Boolean);
    const disease = conditions.find((c) => !isHealthyCondition(c));
    // Skip only if there's truly nothing (no conditions at all and not even a healthy tag).
    if (conditions.length === 0) continue;

    const isHealthy = !disease;
    const indication = disease ?? "Healthy volunteers";
    // Non-healthy: area from the indication. Healthy: provisional area from the
    // trial title (may be Other → resolved to the asset's area in the post-pass).
    const provArea = isHealthy ? therapeuticArea(s.title ?? "") : therapeuticArea(indication);

    totalTrials++;
    const assetKey = assetKeyOf(asset);
    const indKey = isHealthy ? "__healthy__" : indication.toLowerCase();
    const key = `${assetKey}|${indKey}|${phase}`;
    let program = programs.get(key);
    if (!program) {
      program = { assetKey, asset, indication, phase, trials: [], area: provArea, isHealthy };
      programs.set(key, program);
    } else if (isHealthy && program.area === "Other" && provArea !== "Other") {
      program.area = provArea; // a later healthy study's title gave a better area
    }
    const trialId = `${key}:${s.nctId}`;
    if (s.nctId && !usedTrials.has(trialId)) {
      usedTrials.add(trialId);
      program.trials.push({ nctId: s.nctId, status: s.status });
    }
  }

  // Group programs into assets.
  const assetMap = new Map<string, PipelineAsset>();
  const phaseCounts = EMPTY_PHASE_COUNTS();
  for (const program of programs.values()) {
    phaseCounts[program.phase]++;
    let asset = assetMap.get(program.assetKey);
    if (!asset) {
      asset = { assetKey: program.assetKey, asset: program.asset, topPhase: program.phase, area: "Other", programs: [] };
      assetMap.set(program.assetKey, asset);
    }
    asset.programs.push(program);
    if (PHASE_RANK[program.phase] > PHASE_RANK[asset.topPhase]) asset.topPhase = program.phase;
  }

  const assets = [...assetMap.values()];
  for (const a of assets) {
    // Lead area = trial-count × phase-rank weighted over the asset's DISEASE
    // programs (so a metabolic drug's obesity/diabetes lead beats its scattered
    // secondary indications). "Other" never wins unless nothing classifies.
    const score = new Map<TherapeuticArea, number>();
    for (const p of a.programs) {
      if (p.isHealthy || p.area === "Other") continue;
      score.set(p.area, (score.get(p.area) ?? 0) + PHASE_RANK[p.phase] * Math.max(1, p.trials.length));
    }
    let area: TherapeuticArea = "Other";
    let best = 0;
    for (const [ar, sc] of score) if (sc > best) ((best = sc), (area = ar));
    if (area === "Other") {
      // Fallback for assets with only PK/healthy programs: most common title area.
      const h = new Map<TherapeuticArea, number>();
      for (const p of a.programs) if (p.area !== "Other") h.set(p.area, (h.get(p.area) ?? 0) + 1);
      let hb = 0;
      for (const [ar, c] of h) if (c > hb) ((hb = c), (area = ar));
    }
    a.area = area;

    // Healthy/PK programs inherit the lead area (color) and are relabeled to the
    // area name when known — honest: we show the target area, not a fabricated
    // specific disease.
    for (const p of a.programs) {
      if (!p.isHealthy) continue;
      const eff = p.area !== "Other" ? p.area : area;
      p.area = eff;
      if (eff !== "Other") p.indication = eff;
    }

    // Sort programs by phase (most advanced first), then indication.
    a.programs.sort(
      (x, y) => PHASE_RANK[y.phase] - PHASE_RANK[x.phase] || x.indication.localeCompare(y.indication),
    );
  }
  // Sort assets: most advanced, then most programs, then name.
  assets.sort(
    (x, y) =>
      PHASE_RANK[y.topPhase] - PHASE_RANK[x.topPhase] ||
      y.programs.length - x.programs.length ||
      x.asset.localeCompare(y.asset),
  );

  return {
    symbol: meta.symbol,
    company: meta.company,
    source: "clinicaltrials",
    totalTrials,
    assetCount: assets.length,
    programCount: programs.size,
    phaseCounts,
    assets,
    updatedAt: Date.now(),
  };
}
