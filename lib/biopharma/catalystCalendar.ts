import "server-only";
import type {
  CatalystCalendarResponse,
  CatalystCalendarRow,
  CatalystCalendarSourceLane,
  CatalystSourceLaneStatus,
} from "./catalystCalendarTypes";
import { catalystStats } from "./catalystCalendarStats";
import { seedRows, seededLanes } from "./catalystSeed";

interface RegistryTarget {
  symbol: string;
  company: string;
  sponsorQueries: string[];
}

const REGISTRY_TARGETS: RegistryTarget[] = [
  { symbol: "LLY", company: "Eli Lilly", sponsorQueries: ["Eli Lilly and Company", "Eli Lilly"] },
  { symbol: "NVO", company: "Novo Nordisk", sponsorQueries: ["Novo Nordisk A/S", "Novo Nordisk"] },
  { symbol: "MRK", company: "Merck & Co.", sponsorQueries: ["Merck Sharp & Dohme LLC", "Merck Sharp & Dohme"] },
  { symbol: "AZN", company: "AstraZeneca", sponsorQueries: ["AstraZeneca"] },
  { symbol: "PFE", company: "Pfizer", sponsorQueries: ["Pfizer"] },
  { symbol: "ABBV", company: "AbbVie", sponsorQueries: ["AbbVie"] },
  { symbol: "AMGN", company: "Amgen", sponsorQueries: ["Amgen"] },
  { symbol: "BMY", company: "Bristol Myers Squibb", sponsorQueries: ["Bristol-Myers Squibb", "Bristol Myers Squibb"] },
  { symbol: "REGN", company: "Regeneron", sponsorQueries: ["Regeneron Pharmaceuticals"] },
  { symbol: "VRTX", company: "Vertex", sponsorQueries: ["Vertex Pharmaceuticals"] },
];

const UA = "Mooboard/1.0 public catalyst calendar";
const CACHE_TTL = 6 * 60 * 60_000;
const MAX_ROWS = 28;

let cache: { exp: number; data: CatalystCalendarResponse } | null = null;

type ClinicalTrialsStudy = {
  protocolSection?: {
    identificationModule?: { nctId?: string; briefTitle?: string; acronym?: string };
    statusModule?: {
      overallStatus?: string;
      lastUpdateSubmitDate?: string;
      primaryCompletionDateStruct?: { date?: string; type?: string };
      studyFirstSubmitDate?: string;
    };
    sponsorCollaboratorsModule?: { leadSponsor?: { name?: string } };
    conditionsModule?: { conditions?: string[] };
    designModule?: { phases?: string[]; studyType?: string };
    armsInterventionsModule?: { interventions?: Array<{ name?: string; type?: string }> };
  };
};

function parseDateMs(raw: string | undefined): number | null {
  if (!raw) return null;
  const ms = Date.parse(raw.length === 7 ? `${raw}-01T00:00:00Z` : `${raw}T00:00:00Z`);
  return Number.isFinite(ms) ? ms : null;
}

function timingLabel(raw: string | undefined): string {
  if (!raw) return "Timing TBA";
  const ms = parseDateMs(raw);
  if (!ms) return raw;
  return new Intl.DateTimeFormat("en", { month: "short", day: raw.length === 7 ? undefined : "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(ms));
}

function priorityFor(phase: string | null, status: string | undefined): CatalystCalendarRow["priority"] {
  if (phase?.includes("3")) return "high";
  if (/recruiting|active/i.test(status ?? "")) return "medium";
  return "low";
}

function assetFrom(study: ClinicalTrialsStudy): string | null {
  const interventions = study.protocolSection?.armsInterventionsModule?.interventions ?? [];
  const drug = interventions.find((i) => /drug|biological|combination product/i.test(i.type ?? "")) ?? interventions[0];
  return drug?.name ?? null;
}

function registryRow(study: ClinicalTrialsStudy, target: RegistryTarget, verifiedAt: number): CatalystCalendarRow | null {
  const p = study.protocolSection;
  const nctId = p?.identificationModule?.nctId;
  if (!p || !nctId) return null;
  const title = p.identificationModule?.briefTitle ?? nctId;
  const status = p.statusModule?.overallStatus;
  const completion = p.statusModule?.primaryCompletionDateStruct;
  const startMs = parseDateMs(completion?.date);
  const now = Date.now();
  if (startMs == null || startMs < now - 30 * 86400_000) return null;
  const phases = p.designModule?.phases ?? [];
  const phase = phases.map((x) => x.replace("PHASE", "Phase ")).join(" / ") || null;
  const indication = p.conditionsModule?.conditions?.slice(0, 2).join("; ") ?? null;
  const asset = assetFrom(study);
  const estimated = completion?.type ? completion.type.toLowerCase() : "date stated";
  return {
    id: `ctgov:${nctId}`,
    symbol: target.symbol,
    company: target.company,
    asset,
    indication,
    phase,
    eventType: "clinical-readout",
    eventLabel: "Primary completion / readout watch",
    timingLabel: timingLabel(completion?.date),
    timingStartMs: startMs,
    timingEndMs: startMs,
    priority: priorityFor(phase, status),
    sourceLane: "clinicaltrials",
    sourceStatus: "calendar-grade",
    sourceName: "ClinicalTrials.gov",
    sourceUrl: `https://clinicaltrials.gov/study/${nctId}`,
    lastVerified: verifiedAt,
    evidence: `${nctId}: ${title}. Primary completion ${completion?.date ?? "not stated"} (${estimated}); status ${status ?? "not stated"}.`,
    watchNext: "Track registry updates, topline disclosure timing, and whether primary completion translates into an investable readout window.",
  };
}

async function fetchRegistryRows(target: RegistryTarget, verifiedAt: number): Promise<CatalystCalendarRow[]> {
  const rows: CatalystCalendarRow[] = [];
  for (const sponsor of target.sponsorQueries.slice(0, 2)) {
    const term = `AREA[LeadSponsorName]${sponsor} AND AREA[Phase]PHASE3`;
    const params = new URLSearchParams({ "query.term": term, pageSize: "12", format: "json" });
    const res = await fetch(`https://clinicaltrials.gov/api/v2/studies?${params.toString()}`, {
      headers: { "User-Agent": UA },
      next: { revalidate: 0 },
    });
    if (!res.ok) continue;
    const json = (await res.json()) as { studies?: ClinicalTrialsStudy[] };
    for (const study of json.studies ?? []) {
      const row = registryRow(study, target, verifiedAt);
      if (row) rows.push(row);
    }
  }
  return rows;
}

function dedupeRows(rows: CatalystCalendarRow[]): CatalystCalendarRow[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    if (seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
}

function laneStatuses(rows: CatalystCalendarRow[]): CatalystSourceLaneStatus[] {
  const count = (lane: CatalystCalendarSourceLane) => rows.filter((r) => r.sourceLane === lane).length;
  const seeded = seededLanes(rows);
  // A lane is "active" only when it actually contributes verified rows; until
  // then it stays "planned" so the calendar never over-promises a lane it
  // isn't feeding yet.
  const laneStatus = (lane: CatalystCalendarSourceLane): CatalystSourceLaneStatus["status"] =>
    seeded.has(lane) || count(lane) > 0 ? "active" : "planned";
  return [
    {
      id: "clinicaltrials",
      label: "ClinicalTrials.gov",
      status: "active",
      rows: count("clinicaltrials"),
      cadence: "public API refresh · ~6h cache",
      note: "Phase 3 primary-completion/readout watch from registry data, independent of news headlines.",
    },
    {
      id: "fda-ema-sec",
      label: "FDA / EMA / SEC",
      status: laneStatus("fda-ema-sec"),
      rows: count("fda-ema-sec"),
      cadence: "verified AdCom / PDUFA / decision dates from official sources",
      note: "PDUFA and AdCom dates are disclosed across company releases, filings, and FDA calendars; rows appear here only when transcribed from an official source.",
    },
    {
      id: "company-ir",
      label: "Company IR / PR",
      status: laneStatus("company-ir"),
      rows: count("company-ir"),
      cadence: "verified guidance / deal-close dates from company sources",
      note: "Primary source for PDUFA dates, topline guidance, label decisions, and deal-close timing.",
    },
    {
      id: "congress",
      label: "Congress calendars",
      status: laneStatus("congress"),
      rows: count("congress"),
      cadence: "verified ASCO / ESMO / ASH / AACR presentation windows",
      note: "Abstract and late-breaker schedules become conference catalyst rows once transcribed from the official program.",
    },
    {
      id: "news-discovery",
      label: "News discovery queue",
      status: "discovery-only",
      rows: count("news-discovery"),
      cadence: "not promoted unless official source verified",
      note: "Media can discover candidates, but the Catalyst tab should feel like a calendar, not a news feed.",
    },
  ];
}

export async function getCatalystCalendar(): Promise<CatalystCalendarResponse> {
  const now = Date.now();
  if (cache && cache.exp > now) return cache.data;

  const settled = await Promise.allSettled(REGISTRY_TARGETS.map((target) => fetchRegistryRows(target, now)));
  const registryRows = settled.flatMap((result) => (result.status === "fulfilled" ? result.value : []));
  // Curated, source-linked rows (AdCom / PDUFA / conference) lead, then the
  // automated registry readout watch. Both are deduped, sorted by timing, and
  // capped together.
  const rows = dedupeRows([...seedRows(now), ...registryRows])
    .sort((a, b) => (a.timingStartMs ?? Number.MAX_SAFE_INTEGER) - (b.timingStartMs ?? Number.MAX_SAFE_INTEGER))
    .slice(0, MAX_ROWS);

  const data: CatalystCalendarResponse = {
    rows,
    stats: catalystStats(rows, now),
    lanes: laneStatuses(rows),
    mode: "public-data",
    updatedAt: now,
    window: "forward calendar",
  };
  cache = { exp: now + CACHE_TTL, data };
  return data;
}
