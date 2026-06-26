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
}

export interface PipelineAsset {
  assetKey: string;
  asset: string;
  /** Furthest-along phase across this asset's programs. */
  topPhase: PipelinePhase;
  programs: PipelineProgram[];
  /** Resolved molecular target (attached server-side by the pipeline engine);
   * null/undefined when no tier resolved it. */
  target?: import("./moaFormat").MoaResult | null;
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

/** Pick the experimental asset from a trial's interventions: first drug/biological
 * that isn't a comparator. Returns null for non-drug studies (devices, behavioral). */
export function pickAsset(interventions: { name: string; type: string }[]): string | null {
  const drugs = interventions.filter(
    (i) => /drug|biological|combination product|genetic/i.test(i.type ?? "") && i.name && !COMPARATOR_RE.test(i.name),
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

/**
 * Aggregate raw studies into the pipeline. Studies without a developmental phase,
 * an experimental drug, or a condition are skipped. Programs are deduped by
 * asset × indication × phase; trials are deduped by NCT id.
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
    const indication = s.conditions[0]?.trim();
    if (!indication) continue;

    totalTrials++;
    const assetKey = assetKeyOf(asset);
    const key = `${assetKey}|${indication.toLowerCase()}|${phase}`;
    let program = programs.get(key);
    if (!program) {
      program = { assetKey, asset, indication, phase, trials: [] };
      programs.set(key, program);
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
      asset = { assetKey: program.assetKey, asset: program.asset, topPhase: program.phase, programs: [] };
      assetMap.set(program.assetKey, asset);
    }
    asset.programs.push(program);
    if (PHASE_RANK[program.phase] > PHASE_RANK[asset.topPhase]) asset.topPhase = program.phase;
  }

  const assets = [...assetMap.values()];
  // Sort programs within each asset by phase (most advanced first), then indication.
  for (const a of assets) {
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
