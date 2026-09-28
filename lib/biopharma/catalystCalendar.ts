import "server-only";
import type {
  CatalystCalendarResponse,
  CatalystCalendarRow,
  CatalystCalendarSourceLane,
  CatalystSourceLaneStatus,
} from "./catalystCalendarTypes";
import { catalystStats, filterForwardCalendarRows, startOfUtcDayMs } from "./catalystCalendarStats";
import { seedRows, seededLanes } from "./catalystSeed";
import { resolveCompanyProfile } from "../providers";
import { distinctiveAnchor, priorityForPhase, shouldQueryCatalysts, sponsorMatches, sponsorQuery } from "./catalystResolve";
import { DRUG_TYPE_RE } from "./pipelineStats";

interface SponsorTarget {
  symbol: string;
  company: string;
  /** Hand-verified sponsor query, used as an accuracy override for majors and
   * as the featured-fallback set. Resolution is otherwise fully dynamic. */
  sponsorQuery: string;
}

/** Featured large-caps shown when the watchlist is empty or has no biopharma
 * names. NOT a ceiling — any resolvable ticker is covered dynamically. Doubles
 * as a curated accuracy override (verified sponsor strings) keyed by ticker. */
const FEATURED: SponsorTarget[] = [
  { symbol: "LLY", company: "Eli Lilly", sponsorQuery: "Eli Lilly" },
  { symbol: "NVO", company: "Novo Nordisk", sponsorQuery: "Novo Nordisk" },
  { symbol: "MRK", company: "Merck Sharp & Dohme", sponsorQuery: "Merck Sharp & Dohme" },
  { symbol: "AZN", company: "AstraZeneca", sponsorQuery: "AstraZeneca" },
  { symbol: "PFE", company: "Pfizer", sponsorQuery: "Pfizer" },
  { symbol: "ABBV", company: "AbbVie", sponsorQuery: "AbbVie" },
  { symbol: "AMGN", company: "Amgen", sponsorQuery: "Amgen" },
  { symbol: "BMY", company: "Bristol Myers Squibb", sponsorQuery: "Bristol Myers Squibb" },
  { symbol: "REGN", company: "Regeneron", sponsorQuery: "Regeneron Pharmaceuticals" },
  { symbol: "VRTX", company: "Vertex", sponsorQuery: "Vertex Pharmaceuticals" },
];
/**
 * Sponsor aliases for tickers whose ClinicalTrials.gov lead sponsor differs
 * from the company name (subsidiaries / local naming), so dynamic resolution
 * would miss them. Each `sponsorQuery` was verified against the registry to
 * return matching Phase 2/3 trials. `company` stays the display name. These are
 * an accuracy layer, NOT part of the featured-fallback set.
 */
const SPONSOR_ALIASES: SponsorTarget[] = [
  { symbol: "JNJ", company: "Johnson & Johnson", sponsorQuery: "Janssen" },
  { symbol: "MRNA", company: "Moderna", sponsorQuery: "ModernaTX" },
  { symbol: "RO.SW", company: "Roche", sponsorQuery: "Hoffmann-La Roche" },
  { symbol: "TAK", company: "Takeda", sponsorQuery: "Takeda" },
  { symbol: "BAYN.DE", company: "Bayer", sponsorQuery: "Bayer" },
  { symbol: "UCB.BR", company: "UCB", sponsorQuery: "UCB Biopharma" },
  { symbol: "4519.T", company: "Chugai", sponsorQuery: "Chugai" },
  { symbol: "4523.T", company: "Eisai", sponsorQuery: "Eisai" },
  // Hengrui files trials under several group entities (Jiangsu HengRui Medicine,
  // Shanghai/Guangdong Hengrui Pharmaceutical). Query the group anchor so the
  // consolidated pipeline is complete and consistent across its A- and H-share
  // listings (600276.SS / 1276.HK); sponsorMatches still guards attribution.
  { symbol: "600276.SS", company: "Hengrui", sponsorQuery: "Hengrui" },
  { symbol: "1093.HK", company: "CSPC Pharmaceutical", sponsorQuery: "CSPC" },
  { symbol: "1177.HK", company: "Sino Biopharm", sponsorQuery: "Chia Tai Tianqing" },
  { symbol: "TEVA", company: "Teva", sponsorQuery: "Teva" },
];
/**
 * Sponsor-query CORRECTIONS: tickers dynamic resolution reaches but resolves to
 * the wrong registry string. Same override mechanics as SPONSOR_ALIASES, but
 * deliberately NOT part of COVERED_SPONSOR_TICKERS below — they fix how a ticker
 * resolves, not which tickers the trial-history cron banks. (Putting GSK in the
 * covered set would add its 162 active trials to that universe; a separate call.)
 */
const SPONSOR_QUERY_FIXES: SponsorTarget[] = [
  // GSK files under its pre-rebrand legal name. Dynamic resolution turned the
  // profile name "GSK plc" into the query "GSK", which matches only subsidiaries
  // that mention GSK in their sponsor string — 3 active trials (IDRX, Bellus,
  // RAPT), so the pipeline showed 3 assets against peers' 70-90. The registry
  // holds 162 active trials under "GlaxoSmithKline" (measured 2026-09-27).
  // ViiV Healthcare (GSK's HIV company, 26 active) files under its own name and
  // stays out: one query per ticker, and the attribution guard is per name.
  { symbol: "GSK", company: "GSK", sponsorQuery: "GlaxoSmithKline" },
  // Abbreviation expansion rewrites "Zai Lab Ltd" to the query "Zai Laboratory",
  // which matches nothing; the registry's sponsor is "Zai Lab (Shanghai) Co.,
  // Ltd." — 9 active trials (measured 2026-09-27). Empty every day before this.
  { symbol: "ZLAB", company: "Zai Lab", sponsorQuery: "Zai Lab" },
];
const OVERRIDE = new Map([...FEATURED, ...SPONSOR_ALIASES, ...SPONSOR_QUERY_FIXES].map((t) => [t.symbol, t]));

/**
 * The covered-sponsor ticker universe: featured large-caps + verified sponsor
 * aliases. This is the default scope the headless snapshot cron banks trial
 * history for, so it reuses the same curated set the catalyst/pipeline engines
 * resolve against rather than re-deriving one. A floor, not a ceiling — a
 * user-facing request can still pass any resolvable ticker.
 */
export const COVERED_SPONSOR_TICKERS: string[] = [...FEATURED, ...SPONSOR_ALIASES].map((t) => t.symbol);

const UA = "Mooboard/1.0 public catalyst calendar";
const CACHE_TTL = 6 * 60 * 60_000;
const MAX_ROWS = 120; // generous so a large preset (e.g. "Global 50") isn't truncated
const MAX_SYMBOLS = 60; // bound fan-out; fits the curated "Global 50" preset + headroom
const CONCURRENCY = 8;

/** Per-ticker row cache so overlapping watchlists reuse work across requests. */
const tickerCache = new Map<string, { exp: number; rows: CatalystCalendarRow[] }>();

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

function assetFrom(study: ClinicalTrialsStudy): string | null {
  const interventions = study.protocolSection?.armsInterventionsModule?.interventions ?? [];
  // Same intervention-type rule as the pipeline matrix (pipelineStats.ts), so a
  // drug-device combination names the same asset in both places.
  const drug = interventions.find((i) => DRUG_TYPE_RE.test(i.type ?? "")) ?? interventions[0];
  return drug?.name ?? null;
}

function registryRow(
  study: ClinicalTrialsStudy,
  target: { symbol: string; company: string },
  verifiedAt: number,
  resolvedName: string,
): CatalystCalendarRow | null {
  const p = study.protocolSection;
  const nctId = p?.identificationModule?.nctId;
  if (!p || !nctId) return null;
  // Attribution guard: only keep studies whose lead sponsor actually matches
  // the resolved company, so a fuzzy sponsor query can't credit another firm's
  // pipeline to this ticker.
  const leadSponsor = p.sponsorCollaboratorsModule?.leadSponsor?.name;
  if (!sponsorMatches(resolvedName, leadSponsor)) return null;
  const title = p.identificationModule?.briefTitle ?? nctId;
  const status = p.statusModule?.overallStatus;
  const completion = p.statusModule?.primaryCompletionDateStruct;
  const startMs = parseDateMs(completion?.date);
  if (startMs == null || startMs < startOfUtcDayMs(verifiedAt)) return null;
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
    priority: priorityForPhase(phase, status),
    sourceLane: "clinicaltrials",
    sourceStatus: "calendar-grade",
    sourceName: "ClinicalTrials.gov",
    sourceUrl: `https://clinicaltrials.gov/study/${nctId}`,
    lastVerified: verifiedAt,
    evidence: `${nctId}: ${title}. Primary completion ${completion?.date ?? "not stated"} (${estimated}); status ${status ?? "not stated"}.`,
    watchNext: "Track registry updates, topline disclosure timing, and whether primary completion translates into an investable readout window.",
  };
}

/** Fetch ongoing Phase 2 + Phase 3 studies for one sponsor query from CT.gov.
 * Restricting to active statuses (and sorting by soonest primary completion)
 * surfaces upcoming readouts — without it, high-volume sponsors (Roche, Eisai)
 * return mostly completed trials that the forward window then discards. */
async function fetchStudies(queries: string[]): Promise<ClinicalTrialsStudy[]> {
  // Only trials whose primary completion is today-or-future, soonest
  // first, so the 25 we fetch are the imminent readouts (not the far-future or
  // already-completed bulk of a high-volume sponsor). Try each sponsor query
  // candidate (full name, then distinctive-anchor fallback) until one returns.
  const floor = new Date(startOfUtcDayMs()).toISOString().slice(0, 10);
  for (const sponsor of queries) {
    const term =
      `AREA[LeadSponsorName]"${sponsor}" AND (AREA[Phase]PHASE2 OR AREA[Phase]PHASE3) ` +
      `AND AREA[OverallStatus](RECRUITING OR ACTIVE_NOT_RECRUITING OR NOT_YET_RECRUITING OR ENROLLING_BY_INVITATION) ` +
      `AND AREA[PrimaryCompletionDate]RANGE[${floor},MAX]`;
    const params = new URLSearchParams({
      "query.term": term,
      pageSize: "25",
      sort: "PrimaryCompletionDate:asc",
      format: "json",
    });
    const res = await fetch(`https://clinicaltrials.gov/api/v2/studies?${params.toString()}`, {
      headers: { "User-Agent": UA },
      next: { revalidate: 0 },
    });
    if (!res.ok) continue;
    const json = (await res.json()) as { studies?: ClinicalTrialsStudy[] };
    const studies = json.studies ?? [];
    if (studies.length) return studies;
  }
  return [];
}

/**
 * Resolve one watchlist ticker to its catalyst rows: ticker → company profile →
 * (gate non-biopharma) → CT.gov sponsor query → attribution-guarded rows.
 * Cached per ticker so repeat/overlapping requests are cheap.
 */
/**
 * Resolve a ticker to its CT.gov sponsor query + display company. Uses the
 * verified override/alias map first (JNJ→Janssen, MRNA→ModernaTX, …), else a
 * dynamic company-profile lookup gated to biopharma. `matchName` is what the
 * attribution guard matches lead-sponsor names against. Shared by the catalyst
 * and pipeline engines. Returns null when the ticker isn't a resolvable
 * biopharma sponsor.
 */
export async function sponsorForSymbol(
  symbol: string,
): Promise<{ company: string; queries: string[]; matchName: string } | null> {
  const override = OVERRIDE.get(symbol);
  if (override) {
    // Match against the (verified) sponsor query, not the display company, so
    // aliases like JNJ→"Janssen" / MRNA→"ModernaTX" pass the attribution guard.
    return { company: override.company, queries: [override.sponsorQuery], matchName: override.sponsorQuery };
  }
  const profile = await resolveCompanyProfile(symbol);
  if (!profile.name || !shouldQueryCatalysts(profile.industry)) return null;
  const q = sponsorQuery(profile.name);
  if (!q) return null;
  // Primary = full (abbreviation-expanded) name; fallback = the distinctive
  // anchor token, tried only if the full name returns nothing. sponsorMatches
  // guards attribution for whichever query resolves.
  const anchor = distinctiveAnchor(profile.name);
  const queries = anchor && anchor.toLowerCase() !== q.toLowerCase() ? [q, anchor] : [q];
  return { company: profile.name, queries, matchName: profile.name };
}

async function rowsForSymbol(symbol: string, verifiedAt: number): Promise<CatalystCalendarRow[]> {
  const cached = tickerCache.get(symbol);
  if (cached && cached.exp > verifiedAt) return cached.rows;

  const sponsor = await sponsorForSymbol(symbol);
  if (!sponsor) {
    tickerCache.set(symbol, { exp: verifiedAt + CACHE_TTL, rows: [] });
    return [];
  }

  let rows: CatalystCalendarRow[] = [];
  try {
    const studies = await fetchStudies(sponsor.queries);
    rows = studies
      .map((study) => registryRow(study, { symbol, company: sponsor.company }, verifiedAt, sponsor.matchName))
      .filter((r): r is CatalystCalendarRow => r != null);
  } catch {
    rows = [];
  }
  tickerCache.set(symbol, { exp: verifiedAt + CACHE_TTL, rows });
  return rows;
}

/** Resolve many tickers with bounded concurrency. */
async function rowsForSymbols(symbols: string[], verifiedAt: number): Promise<CatalystCalendarRow[]> {
  const out: CatalystCalendarRow[] = [];
  for (let i = 0; i < symbols.length; i += CONCURRENCY) {
    const batch = symbols.slice(i, i + CONCURRENCY);
    const settled = await Promise.allSettled(batch.map((s) => rowsForSymbol(s, verifiedAt)));
    for (const r of settled) if (r.status === "fulfilled") out.push(...r.value);
  }
  return out;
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

function normalizeSymbols(symbols: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of symbols) {
    const s = raw.trim().toUpperCase();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
    if (out.length >= MAX_SYMBOLS) break;
  }
  return out;
}

/**
 * Build the catalyst calendar for the user's watchlist. Resolves each ticker to
 * CT.gov catalysts globally. An *empty* watchlist falls back to the featured
 * large-cap set (clearly flagged via `personalized: false`). A non-empty
 * watchlist always stays personalized — even when its names currently have no
 * in-window catalysts (the UI then shows an honest "no upcoming catalysts"
 * state rather than misleadingly swapping in featured names). Seed (curated
 * AdCom/PDUFA/conference) rows are merged in, scoped to the active symbol set.
 */
export async function getCatalystCalendar(symbols: string[] = []): Promise<CatalystCalendarResponse> {
  const now = Date.now();
  const requested = normalizeSymbols(symbols);

  let registryRows: CatalystCalendarRow[];
  let personalized: boolean;
  let activeSymbols: Set<string>;

  if (requested.length > 0) {
    registryRows = await rowsForSymbols(requested, now);
    personalized = true;
    activeSymbols = new Set(requested);
  } else {
    // Empty watchlist → featured large-caps so the tab is useful out of the box
    // (the 10 names are a floor, never a ceiling).
    registryRows = await rowsForSymbols(FEATURED.map((f) => f.symbol), now);
    personalized = false;
    activeSymbols = new Set(FEATURED.map((f) => f.symbol));
  }

  const seeded = seedRows(now).filter((r) => activeSymbols.has(r.symbol));
  const ranked = filterForwardCalendarRows(dedupeRows([...seeded, ...registryRows]), now).sort(
    (a, b) => (a.timingStartMs ?? Number.MAX_SAFE_INTEGER) - (b.timingStartMs ?? Number.MAX_SAFE_INTEGER),
  );
  // Coverage is computed from the full ranked set (before the display cap) so
  // the banner count and per-chip "has catalyst" markers never under-report.
  const covered = [...new Set(ranked.map((r) => r.symbol))];
  const rows = ranked.slice(0, MAX_ROWS);

  return {
    rows,
    stats: catalystStats(rows, now),
    lanes: laneStatuses(rows),
    mode: "public-data",
    personalized,
    coveredSymbols: covered.length,
    covered,
    updatedAt: now,
    window: "forward calendar",
  };
}
