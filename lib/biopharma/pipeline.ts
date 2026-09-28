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

export type CtStudy = {
  protocolSection?: {
    identificationModule?: { nctId?: string; briefTitle?: string };
    statusModule?: { overallStatus?: string };
    designModule?: { phases?: string[] };
    conditionsModule?: { conditions?: string[] };
    armsInterventionsModule?: { interventions?: { name?: string; type?: string }[] };
    sponsorCollaboratorsModule?: { leadSponsor?: { name?: string } };
  };
};

/**
 * WHY THIS READER PAGES. It used to take ONE page of 200 with no sort and never
 * followed `nextPageToken`. Eight covered sponsors register more active trials
 * than that (measured 2026-09-27: AstraZeneca 502, Novartis 365, Pfizer 251,
 * AbbVie 239, Lilly 230, MSD 220, BMS 210, Roche 201), and CT.gov documents
 * that unsorted results come back in no particular order — so each daily read
 * held a DIFFERENT 200-trial slice. The pipeline matrix was partial, and the
 * pipeline-change feed diffed one random slice against the next: ~400 false
 * "asset gone / asset new" rows every weekday, 913 of 1,334 programs flipping
 * three or more times in 14 captures, while the "gone" AZN assets were still
 * RECRUITING on CT.gov.
 *
 * Now: every page, at CT.gov's maximum page size, with an immutable sort key
 * so paging can't skip or repeat a study that updates mid-read, and only the
 * fields the aggregation reads. The field list is what makes this cheaper than
 * the old single page, not dearer — measured for AstraZeneca:
 *   old  1 page x 200, all fields    2.1-2.4s   8.5 MB   200 of 502 trials
 *   new  1 page x 1000, 8 fields     1.0-1.3s   0.29 MB  502 of 502
 *   (Novartis, new: 0.97-1.15s, 0.21 MB, 368 of 368)
 * No covered sponsor needs a second page today; paging is the guarantee, not
 * the common path. The token path was checked live all the same: AstraZeneca
 * at 200 per page came back in 3 pages, 1.4s, 502 distinct trials.
 *
 * Bounded in pages AND time. The pipeline route has 30s in total and the target
 * resolution after this read may take 8s of it, so the read gets READ_BUDGET_MS.
 * Hitting either cap with a page still outstanding returns what was read with
 * `truncated: true` — a partial matrix the UI labels and the pipeline cron
 * refuses to diff, never a partial read passed off as the whole registry.
 */
const PAGE_SIZE = 1000; // CT.gov v2's maximum
const MAX_PAGES = 5; // 5,000 trials — 10x the largest covered sponsor
const READ_BUDGET_MS = 15_000;
/** Immutable per study, so a trial updated between page requests can't move
 * across a page boundary. (CT.gov rejects NCTId as a sort key.) */
const SORT = "StudyFirstPostDate:asc";
/** Exactly the paths CtStudy declares — everything aggregatePipeline and the
 * attribution guard read. Adding a use of another field means adding it here. */
export const PIPELINE_FIELDS = [
  "protocolSection.identificationModule.nctId",
  "protocolSection.identificationModule.briefTitle",
  "protocolSection.statusModule.overallStatus",
  "protocolSection.designModule.phases",
  "protocolSection.conditionsModule.conditions",
  "protocolSection.armsInterventionsModule.interventions.name",
  "protocolSection.armsInterventionsModule.interventions.type",
  "protocolSection.sponsorCollaboratorsModule.leadSponsor.name",
].join(",");

export interface PipelineStudiesRead {
  /** Sorted by NCT id, so aggregation (and the asset display name it keeps
   * from the first study seen) is deterministic day to day. */
  studies: CtStudy[];
  /** CT.gov's totalCount for the query that answered; null if not reported. */
  total: number | null;
  /** Stopped at the page or time cap with a page still outstanding. */
  truncated: boolean;
  pages: number;
}

/** All ongoing trials for a sponsor (every phase, every page) — the raw
 * material for the pipeline matrix. Exported for tests; `limits` exists only
 * so they can exercise the caps without 5,000 fixtures or a 15s wait. */
export async function fetchPipelineStudies(
  queries: string[],
  limits: { maxPages?: number; budgetMs?: number } = {},
): Promise<PipelineStudiesRead> {
  const maxPages = limits.maxPages ?? MAX_PAGES;
  const deadline = Date.now() + (limits.budgetMs ?? READ_BUDGET_MS);
  // Try each sponsor-query candidate (full name, then distinctive-anchor
  // fallback) until one returns studies; sponsorMatches then guards attribution.
  let reached = false; // did CT.gov return at least one usable (2xx) response?
  for (const sponsor of queries) {
    const term =
      `AREA[LeadSponsorName]"${sponsor}" ` +
      `AND AREA[OverallStatus](RECRUITING OR ACTIVE_NOT_RECRUITING OR NOT_YET_RECRUITING OR ENROLLING_BY_INVITATION)`;
    const page = async (token: string | null) => {
      const params = new URLSearchParams({
        "query.term": term,
        pageSize: String(PAGE_SIZE),
        sort: SORT,
        fields: PIPELINE_FIELDS,
        countTotal: "true",
        format: "json",
      });
      if (token) params.set("pageToken", token);
      return fetch(`https://clinicaltrials.gov/api/v2/studies?${params.toString()}`, {
        headers: { "User-Agent": UA },
        next: { revalidate: 0 },
        // No page may outlive the read budget — a hung CT.gov connection would
        // otherwise hold the route until the platform kills it.
        signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())),
      });
    };

    // First page: a non-2xx moves on to the next candidate; a network error or
    // timeout throws, which getPipelineResult reports as a transient failure.
    const first = await page(null);
    if (!first.ok) continue;
    reached = true;
    const json = (await first.json()) as { studies?: CtStudy[]; nextPageToken?: string; totalCount?: number };
    const studies = [...(json.studies ?? [])];
    if (studies.length === 0) continue;
    const total = typeof json.totalCount === "number" ? json.totalCount : null;
    let token = json.nextPageToken ?? null;
    let pages = 1;

    // Later pages: any failure (non-2xx, network, timeout) or a spent cap ends
    // the read as TRUNCATED rather than throwing away the pages already held.
    while (token) {
      if (pages >= maxPages || Date.now() >= deadline) break;
      try {
        const res = await page(token);
        if (!res.ok) break;
        const more = (await res.json()) as { studies?: CtStudy[]; nextPageToken?: string };
        studies.push(...(more.studies ?? []));
        token = more.nextPageToken ?? null;
        pages += 1;
      } catch {
        break;
      }
    }

    // Sort-key ties could in principle repeat a study across a page boundary;
    // dedupe on NCT id so a repeat can't double-count a trial.
    const idOf = (s: CtStudy) => s.protocolSection?.identificationModule?.nctId ?? "";
    const seen = new Set<string>();
    const unique = studies.filter((s) => {
      const id = idOf(s);
      if (!id) return true;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    unique.sort((a, b) => (idOf(a) < idOf(b) ? -1 : idOf(a) > idOf(b) ? 1 : 0));
    return { studies: unique, total, truncated: token != null, pages };
  }
  // Distinguish a transient outage (no query returned ok — e.g. rate limiting) from
  // a genuine empty (CT.gov responded but the sponsor has 0 ongoing trials). The
  // former is surfaced as a failure so getPipeline caches it only briefly; the
  // latter returns [] and is cache-worthy for the full TTL.
  if (!reached) throw new Error("clinicaltrials.gov unavailable (no query returned ok)");
  return { studies: [], total: 0, truncated: false, pages: 0 };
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
    const read = await fetchPipelineStudies(sponsor.queries);
    const raw: RawStudy[] = read.studies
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
    // A capped read that aggregated to nothing is not "no programs" — it is a
    // read that didn't get far enough to know. Same handling as a failure.
    if (read.truncated && agg.programCount === 0) throw new Error("truncated read with no programs");
    agg.coverage = { read: read.studies.length, total: read.total, truncated: read.truncated };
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
    // A truncated read is served (labelled partial) but cached only briefly: the
    // cap is usually CT.gov being slow, and a full read should replace it within
    // a minute rather than after six hours.
    cache.set(symbol, { exp: now + (read.truncated ? FAIL_TTL : TTL), result });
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
