/**
 * Source-of-truth trial facts for the pipeline Trial Detail drawer, fetched from
 * ClinicalTrials.gov by NCT id. Pure fact mapping — every field is taken
 * straight from the registry; anything absent is returned as null/[] and the UI
 * shows "—" rather than inventing it. Cached per NCT (6h, in-memory).
 */
const UA = "Mooboard/1.0 trial detail";
const TTL = 6 * 60 * 60_000;
const cache = new Map<string, { exp: number; data: TrialDetail | null }>();

/** CT.gov date/enrollment precision — normalized from raw "ACTUAL"/"ESTIMATED". */
export type CtPrecision = "Actual" | "Estimated";

export interface TrialDetail {
  nctId: string;
  title: string | null;
  status: string | null; // raw CT.gov overall status (e.g. RECRUITING)
  whyStopped: string | null; // statusModule.whyStopped (Terminated/Suspended reason)
  phases: string[]; // raw phases (e.g. ["PHASE2","PHASE3"])
  leadSponsor: string | null;
  collaborators: string[];
  enrollment: number | null;
  enrollmentType: CtPrecision | null;
  conditions: string[];
  interventions: string[];
  primaryOutcomes: string[];
  startDate: string | null;
  primaryCompletionDate: string | null;
  primaryCompletionType: CtPrecision | null;
  completionDate: string | null;
  completionType: CtPrecision | null;
  lastUpdated: string | null;
  hasResults: boolean;
  resultsFirstPostedDate: string | null;
  url: string;
}

/** Normalize CT.gov's uppercase ACTUAL/ESTIMATED date-precision flag. */
function ctPrecision(t?: string): CtPrecision | null {
  if (!t) return null;
  const u = t.toUpperCase();
  return u === "ACTUAL" ? "Actual" : u === "ESTIMATED" ? "Estimated" : null;
}

type CtStudy = {
  hasResults?: boolean;
  protocolSection?: {
    identificationModule?: { nctId?: string; briefTitle?: string; officialTitle?: string };
    statusModule?: {
      overallStatus?: string;
      whyStopped?: string;
      startDateStruct?: { date?: string; type?: string };
      primaryCompletionDateStruct?: { date?: string; type?: string };
      completionDateStruct?: { date?: string; type?: string };
      lastUpdatePostDateStruct?: { date?: string };
      resultsFirstPostDateStruct?: { date?: string };
    };
    sponsorCollaboratorsModule?: { leadSponsor?: { name?: string }; collaborators?: { name?: string }[] };
    designModule?: { phases?: string[]; enrollmentInfo?: { count?: number; type?: string } };
    conditionsModule?: { conditions?: string[] };
    armsInterventionsModule?: { interventions?: { name?: string }[] };
    outcomesModule?: { primaryOutcomes?: { measure?: string }[] };
  };
};

export async function getTrialDetail(nct: string): Promise<TrialDetail | null> {
  const id = nct.trim().toUpperCase();
  if (!/^NCT\d{8}$/.test(id)) return null;
  const now = Date.now();
  const cached = cache.get(id);
  if (cached && cached.exp > now) return cached.data;

  let data: TrialDetail | null = null;
  try {
    const res = await fetch(`https://clinicaltrials.gov/api/v2/studies/${id}?format=json`, {
      headers: { "User-Agent": UA },
      next: { revalidate: 0 },
    });
    if (res.ok) {
      const study = (await res.json()) as CtStudy;
      const p = study.protocolSection ?? {};
      data = {
        nctId: id,
        title: p.identificationModule?.briefTitle ?? p.identificationModule?.officialTitle ?? null,
        status: p.statusModule?.overallStatus ?? null,
        whyStopped: p.statusModule?.whyStopped ?? null,
        phases: p.designModule?.phases ?? [],
        leadSponsor: p.sponsorCollaboratorsModule?.leadSponsor?.name ?? null,
        collaborators: (p.sponsorCollaboratorsModule?.collaborators ?? []).map((c) => c.name ?? "").filter(Boolean),
        enrollment: p.designModule?.enrollmentInfo?.count ?? null,
        enrollmentType: ctPrecision(p.designModule?.enrollmentInfo?.type),
        conditions: p.conditionsModule?.conditions ?? [],
        interventions: (p.armsInterventionsModule?.interventions ?? []).map((i) => i.name ?? "").filter(Boolean),
        primaryOutcomes: (p.outcomesModule?.primaryOutcomes ?? []).map((o) => o.measure ?? "").filter(Boolean),
        startDate: p.statusModule?.startDateStruct?.date ?? null,
        primaryCompletionDate: p.statusModule?.primaryCompletionDateStruct?.date ?? null,
        primaryCompletionType: ctPrecision(p.statusModule?.primaryCompletionDateStruct?.type),
        completionDate: p.statusModule?.completionDateStruct?.date ?? null,
        completionType: ctPrecision(p.statusModule?.completionDateStruct?.type),
        lastUpdated: p.statusModule?.lastUpdatePostDateStruct?.date ?? null,
        hasResults: study.hasResults ?? false,
        resultsFirstPostedDate: p.statusModule?.resultsFirstPostDateStruct?.date ?? null,
        url: `https://clinicaltrials.gov/study/${id}`,
      };
    }
  } catch {
    data = null;
  }
  cache.set(id, { exp: now + TTL, data });
  return data;
}
