import "server-only";
import type { OpenFdaSubmissionInput, RegulatoryEvent } from "./regulatoryTypes";
import {
  classifyOpenFdaSubmission,
  classifyRssItem,
  extractApprovedName,
  openFdaNaturalKey,
  resolveSponsorTicker,
} from "./regulatoryClassify";
import { parseRssItems } from "./regulatoryRss";

/**
 * Server-only fetchers for the regulatory tracker: openFDA drugsfda window
 * query + FDA-press / EMA-news RSS pulls, each normalized into RegulatoryEvent
 * rows ready for the Supabase bank. All classification is delegated to the
 * pure `regulatoryClassify` module — no rules live here.
 *
 * Every fetcher is self-bounded by its caller (the cron wraps each in
 * withTimeout); on a network/parse failure it THROWS so the cron can log the
 * per-source error honestly in regulatory_runs rather than banking a silent
 * empty that reads as "no decisions".
 */

const OPENFDA_URL = "https://api.fda.gov/drug/drugsfda.json";
const FDA_PRESS_RSS = "https://www.fda.gov/about-fda/contact-fda/stay-informed/rss-feeds/press-releases/rss.xml";
const EMA_NEWS_RSS = "https://www.ema.europa.eu/en/news.xml";
const UA = "Mooboard/1.0 regulatory tracker";
/** openFDA caps `limit` at 100; two pages covers a heavy 10-day window. */
const PAGE_LIMIT = 100;
const MAX_PAGES = 2;

function yyyymmdd(d: Date): string {
  return d.toISOString().slice(0, 10).replace(/-/g, "");
}

function isoFromOpenFda(d: string): string | null {
  return /^\d{8}$/.test(d) ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : null;
}

/* ---------------------------------- types --------------------------------- */

interface OpenFdaRecord {
  application_number?: string;
  sponsor_name?: string;
  products?: { brand_name?: string; active_ingredients?: { name?: string }[] }[];
  submissions?: {
    submission_type?: string;
    submission_number?: string;
    submission_status?: string;
    submission_status_date?: string;
    review_priority?: string;
    submission_class_code?: string;
    submission_class_code_description?: string;
    application_docs?: { url?: string; type?: string; date?: string }[];
  }[];
}

/* ------------------------------ openFDA stream ---------------------------- */

/**
 * Fetch openFDA drugsfda records whose submissions were approved inside the
 * rolling window, then emit one event per in-window APPROVED submission.
 * NOTE: the date-range search matches a record if ANY submission is in range,
 * and returns the record with ALL its submissions — so the per-submission
 * window filter below is what actually scopes the events.
 */
export async function fetchOpenFdaEvents(windowDays: number, now = new Date()): Promise<RegulatoryEvent[]> {
  const from = new Date(now.getTime() - windowDays * 86_400_000);
  const range = `search=submissions.submission_status_date:[${yyyymmdd(from)} TO ${yyyymmdd(now)}]`;
  const events: RegulatoryEvent[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const url = `${OPENFDA_URL}?${range}&limit=${PAGE_LIMIT}&skip=${page * PAGE_LIMIT}`;
    const res = await fetch(url, { headers: { "User-Agent": UA }, cache: "no-store" });
    if (res.status === 404) break; // openFDA 404 = no matches for the window
    if (!res.ok) throw new Error(`openFDA ${res.status}`);
    const body = (await res.json()) as { results?: OpenFdaRecord[]; meta?: { results?: { total?: number } } };
    const results = body.results ?? [];
    for (const rec of results) {
      const appNum = rec.application_number ?? "";
      const brand = rec.products?.[0]?.brand_name?.trim() || null;
      const generic = rec.products?.[0]?.active_ingredients?.[0]?.name?.trim() || null;
      const sponsor = rec.sponsor_name?.trim() || null;
      const ticker = resolveSponsorTicker(sponsor);
      for (const s of rec.submissions ?? []) {
        const input: OpenFdaSubmissionInput = {
          applicationNumber: appNum,
          submissionType: s.submission_type ?? null,
          submissionNumber: s.submission_number ?? null,
          submissionStatus: s.submission_status ?? null,
          submissionStatusDate: s.submission_status_date ?? null,
          reviewPriority: s.review_priority ?? null,
          submissionClassCode: s.submission_class_code ?? null,
          submissionClassCodeDescription: s.submission_class_code_description ?? null,
        };
        const decisionDate = s.submission_status_date ? isoFromOpenFda(s.submission_status_date) : null;
        if (!decisionDate) continue;
        // Per-submission window scoping (see note above).
        if (decisionDate < from.toISOString().slice(0, 10) || decisionDate > now.toISOString().slice(0, 10)) continue;
        const action = classifyOpenFdaSubmission(input);
        if (!action) continue;
        const letter = s.application_docs?.find((d) => (d.type ?? "").toLowerCase() === "letter")?.url ?? null;
        const classDesc = s.submission_class_code_description?.trim() || null;
        events.push({
          naturalKey: openFdaNaturalKey(input),
          agency: "FDA",
          actionType: action.actionType,
          severity: action.severity,
          drugName: brand ? brand.charAt(0).toUpperCase() + brand.slice(1).toLowerCase() : null,
          genericName: generic,
          sponsor,
          ticker,
          label: `${brand ?? appNum}${classDesc ? ` — ${classDesc}` : ""}${s.review_priority === "PRIORITY" ? " (priority review)" : ""}`,
          indicationText: null,
          decisionDate,
          sourceName: "openFDA drugsfda",
          sourceUrl: letter,
        });
      }
    }
    const total = body.meta?.results?.total ?? 0;
    if ((page + 1) * PAGE_LIMIT >= total) break;
  }
  return events;
}

/* ------------------------------- RSS streams ------------------------------ */

function isoFromRssDate(raw: string | null): string | null {
  if (!raw) return null;
  const t = Date.parse(raw);
  return Number.isNaN(t) ? null : new Date(t).toISOString().slice(0, 10);
}

async function fetchRss(url: string): Promise<string> {
  const res = await fetch(url, { headers: { "User-Agent": UA }, cache: "no-store" });
  if (!res.ok) throw new Error(`rss ${res.status} for ${url}`);
  return res.text();
}

/** FDA press releases → events. Only headlines the deterministic classifier
 * maps to a therapeutic action survive; drug names come from the description's
 * approval sentence when present (never guessed). */
export async function fetchFdaPressEvents(): Promise<RegulatoryEvent[]> {
  const xml = await fetchRss(FDA_PRESS_RSS);
  const events: RegulatoryEvent[] = [];
  for (const item of parseRssItems(xml)) {
    const action = classifyRssItem({ agency: "FDA", title: item.title, description: item.description });
    if (!action) continue;
    const decisionDate = isoFromRssDate(item.pubDate);
    if (!decisionDate) continue;
    const { brand, generic } = extractApprovedName(item.description);
    const key = item.guid ?? item.link ?? `${item.title}:${decisionDate}`;
    events.push({
      naturalKey: `fda:press:${key}`,
      agency: "FDA",
      actionType: action.actionType,
      severity: action.severity,
      drugName: brand,
      genericName: generic,
      sponsor: null, // press items don't carry a structured sponsor
      ticker: null,
      label: item.title,
      indicationText: null,
      decisionDate,
      sourceName: "FDA Press",
      sourceUrl: item.link,
    });
  }
  return events;
}

/** EMA news → events (CHMP opinions + committee highlights). The RSS item
 * links to the official page; no HTML scraping of the detail page in Phase 1. */
export async function fetchEmaNewsEvents(): Promise<RegulatoryEvent[]> {
  const xml = await fetchRss(EMA_NEWS_RSS);
  const events: RegulatoryEvent[] = [];
  for (const item of parseRssItems(xml)) {
    const action = classifyRssItem({ agency: "EMA", title: item.title, description: item.description });
    if (!action) continue;
    const decisionDate = isoFromRssDate(item.pubDate);
    if (!decisionDate) continue;
    const key = item.guid ?? item.link ?? `${item.title}:${decisionDate}`;
    events.push({
      naturalKey: `ema:news:${key}`,
      agency: "EMA",
      actionType: action.actionType,
      severity: action.severity,
      drugName: null, // EMA headlines name medicines inconsistently; raw title shown
      genericName: null,
      sponsor: null,
      ticker: null,
      label: item.title,
      indicationText: null,
      decisionDate,
      sourceName: "EMA News",
      sourceUrl: item.link,
    });
  }
  return events;
}
