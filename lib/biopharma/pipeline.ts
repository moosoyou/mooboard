import "server-only";
import { sponsorForSymbol } from "./catalystCalendar";
import { sponsorMatches } from "./catalystResolve";
import { aggregatePipeline, type PipelineData, type PipelineResult, type RawStudy } from "./pipelineStats";
import { resolveTargets } from "./moaResolve";

const UA = "Mooboard/1.0 clinical pipeline";
const TTL = 6 * 60 * 60_000;
/** Short TTL for a transient CT.gov failure — a fetch error or rate-limit must
 * NOT be cached as a 6h "no programs"; it should self-heal within ~a minute. */
const FAIL_TTL = 60_000;
const cache = new Map<string, { exp: number; result: PipelineResult }>();

type CtStudy = {
  protocolSection?: {
    identificationModule?: { nctId?: string; briefTitle?: string };
    statusModule?: { overallStatus?: string };
    designModule?: { phases?: string[] };
    conditionsModule?: { conditions?: string[] };
    armsInterventionsModule?: { interventions?: { name?: string; type?: string }[] };
    sponsorCollaboratorsModule?: { leadSponsor?: { name?: string } };
  };
};

/** All ongoing interventional trials for a sponsor (every phase), up to 200 —
 * the raw material for the pipeline matrix. */
async function fetchPipelineStudies(queries: string[]): Promise<CtStudy[]> {
  // Try each sponsor-query candidate (full name, then distinctive-anchor
  // fallback) until one returns studies; sponsorMatches then guards attribution.
  let reached = false; // did CT.gov return at least one usable (2xx) response?
  for (const sponsor of queries) {
    const term =
      `AREA[LeadSponsorName]"${sponsor}" ` +
      `AND AREA[OverallStatus](RECRUITING OR ACTIVE_NOT_RECRUITING OR NOT_YET_RECRUITING OR ENROLLING_BY_INVITATION)`;
    const params = new URLSearchParams({ "query.term": term, pageSize: "200", format: "json" });
    const res = await fetch(`https://clinicaltrials.gov/api/v2/studies?${params.toString()}`, {
      headers: { "User-Agent": UA },
      next: { revalidate: 0 },
    });
    if (!res.ok) continue;
    reached = true;
    const json = (await res.json()) as { studies?: CtStudy[] };
    const studies = json.studies ?? [];
    if (studies.length) return studies;
  }
  // Distinguish a transient outage (no query returned ok — e.g. rate limiting) from
  // a genuine empty (CT.gov responded but the sponsor has 0 ongoing trials). The
  // former is surfaced as a failure so getPipeline caches it only briefly; the
  // latter returns [] and is cache-worthy for the full TTL.
  if (!reached) throw new Error("clinicaltrials.gov unavailable (no query returned ok)");
  return [];
}

/**
 * Trial-derived clinical pipeline for a ticker, WITH an explicit transient-
 * failure flag: active registered programs by asset × indication × phase, from
 * ClinicalTrials.gov. Reuses the verified sponsor resolution (aliases incl.) +
 * attribution guard. `{ pipeline: null, failed: false }` = genuine empty (not a
 * resolvable sponsor, or resolved but 0 ongoing programs) — cached 6h.
 * `{ pipeline: null, failed: true }` = a CT.gov fetch failure (network/rate
 * limit) — cached only briefly (FAIL_TTL) so it self-heals rather than rendering
 * a sticky false "no programs". Never throws.
 */
export async function getPipelineResult(symbol: string): Promise<PipelineResult> {
  const now = Date.now();
  const cached = cache.get(symbol);
  if (cached && cached.exp > now) return cached.result;

  const sponsor = await sponsorForSymbol(symbol);
  if (!sponsor) {
    const result: PipelineResult = { pipeline: null, failed: false };
    cache.set(symbol, { exp: now + TTL, result });
    return result;
  }

  try {
    const studies = await fetchPipelineStudies(sponsor.queries);
    const raw: RawStudy[] = studies
      .filter((s) => sponsorMatches(sponsor.matchName, s.protocolSection?.sponsorCollaboratorsModule?.leadSponsor?.name))
      .map((s) => {
        const p = s.protocolSection!;
        return {
          nctId: p.identificationModule?.nctId ?? "",
          title: p.identificationModule?.briefTitle ?? "",
          phases: p.designModule?.phases ?? [],
          status: p.statusModule?.overallStatus ?? "",
          interventions: (p.armsInterventionsModule?.interventions ?? []).map((i) => ({
            name: i.name ?? "",
            type: i.type ?? "",
          })),
          conditions: p.conditionsModule?.conditions ?? [],
        };
      });
    const agg = aggregatePipeline(raw, { symbol, company: sponsor.company });
    let pipeline: PipelineData | null = null;
    if (agg.programCount > 0) {
      // Resolve a molecular target per asset (global, on-demand): generated files
      // first, then live ChEMBL for anything novel. Cached with the pipeline, so
      // it runs once per ticker per 6h window. Never fails the pipeline.
      try {
        const targets = await resolveTargets(agg.assets.map((a) => a.asset));
        for (const a of agg.assets) a.target = targets.get(a.asset) ?? null;
      } catch {
        /* leave targets unset — matrix shows area only */
      }
      pipeline = agg;
    }
    const result: PipelineResult = { pipeline, failed: false };
    cache.set(symbol, { exp: now + TTL, result });
    return result;
  } catch {
    // Transient CT.gov failure (network error or all-non-ok, e.g. rate limiting)
    // — NOT "no programs". Flag it and cache only briefly so it self-heals within
    // a minute instead of sticking for the 6h TTL and rendering a false empty.
    const result: PipelineResult = { pipeline: null, failed: true };
    cache.set(symbol, { exp: now + FAIL_TTL, result });
    return result;
  }
}

/**
 * Pipeline for a ticker (null when unresolvable, empty, or on a transient
 * failure). Thin wrapper over getPipelineResult that drops the `failed` flag —
 * kept stable for the cron universe resolver and the SSR/SEO path, which only
 * need the data. UI surfaces use getPipelineResult to distinguish failure.
 */
export async function getPipeline(symbol: string): Promise<PipelineData | null> {
  return (await getPipelineResult(symbol)).pipeline;
}
