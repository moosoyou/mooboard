import type { NewsItem } from "../types";

const SEC_TICKERS_URL = "https://www.sec.gov/files/company_tickers.json";
const SEC_CACHE_TTL_MS = 6 * 60 * 60_000;
const SEC_SUBMISSIONS_TTL_MS = 15 * 60_000;
const SEC_UA = "Mooboard/1.0 contact@mooboard.local";

const tickerCache = new Map<string, { exp: number; cikByTicker: Map<string, string> }>();
const submissionsCache = new Map<string, { exp: number; json: SecSubmission }>();

export type SecTickerEntry = {
  cik_str: number;
  ticker: string;
  title: string;
};

type SecSubmission = {
  cik: string;
  name: string;
  tickers?: string[];
  filings?: {
    recent?: {
      accessionNumber?: string[];
      filingDate?: string[];
      reportDate?: string[];
      form?: string[];
      primaryDocument?: string[];
      primaryDocDescription?: string[];
    };
  };
};

const MATERIAL_FORMS = new Set([
  "8-K",
  "6-K",
  "10-K",
  "10-Q",
  "20-F",
  "40-F",
  "S-1",
  "S-3",
  "F-1",
  "F-3",
  "424B5",
  "424B2",
  "DEF 14A",
  "DEFA14A",
  "SC 13D",
  "SC 13G",
  "13F-HR",
]);

function cik10(cik: string | number): string {
  return String(cik).replace(/\D/g, "").padStart(10, "0");
}

function archiveUrl(cik: string, accessionNumber: string, primaryDocument?: string): string {
  const compactAccession = accessionNumber.replace(/-/g, "");
  const doc = primaryDocument || `${accessionNumber}.txt`;
  return `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${compactAccession}/${doc}`;
}

function normalizeForm(form?: string): string {
  return (form || "").trim().toUpperCase();
}

export function buildCikMap(entries: Record<string, SecTickerEntry>): Map<string, string> {
  const map = new Map<string, string>();
  for (const entry of Object.values(entries)) {
    if (!entry?.ticker || !entry?.cik_str) continue;
    map.set(entry.ticker.toUpperCase(), cik10(entry.cik_str));
  }
  return map;
}

export function secSubmissionToNewsItems(submission: SecSubmission, symbol: string, companyName?: string): NewsItem[] {
  const recent = submission.filings?.recent;
  if (!recent?.accessionNumber?.length) return [];
  const displayName = companyName || submission.name || symbol;
  const cik = cik10(submission.cik);
  const items: NewsItem[] = [];

  for (let i = 0; i < recent.accessionNumber.length && items.length < 6; i += 1) {
    const accession = recent.accessionNumber[i];
    const form = normalizeForm(recent.form?.[i]);
    const filingDate = recent.filingDate?.[i];
    if (!accession || !form || !filingDate || !MATERIAL_FORMS.has(form)) continue;

    const reportDate = recent.reportDate?.[i];
    const primaryDocument = recent.primaryDocument?.[i];
    const description = recent.primaryDocDescription?.[i];
    const timestamp = Math.floor(new Date(`${filingDate}T12:00:00Z`).getTime() / 1000);
    const headline = `${displayName} (${symbol.toUpperCase()}) filed Form ${form}`;
    const summaryParts = [
      `Factual SEC filing record dated ${filingDate}.`,
      reportDate ? `Report date: ${reportDate}.` : "",
      description ? `Document: ${description}.` : "",
    ].filter(Boolean);

    items.push({
      id: `sec-${accession}`,
      headline,
      summary: summaryParts.join(" "),
      source: "SEC",
      url: archiveUrl(cik, accession, primaryDocument),
      datetime: Number.isFinite(timestamp) ? timestamp : Math.floor(Date.now() / 1000) - i * 60,
      related: symbol.toUpperCase(),
      relevanceScope: "company",
      relevanceScore: 95,
      relevanceReasons: ["official SEC filing", form],
      sourceTier: "official",
      confidence: "high",
    });
  }
  return items;
}

async function secJson<T>(url: string, ttl: number): Promise<T> {
  const cacheKey = url;
  if (url === SEC_TICKERS_URL) {
    const cached = tickerCache.get(cacheKey);
    if (cached && cached.exp > Date.now()) return Object.fromEntries(cached.cikByTicker) as T;
  }
  const res = await fetch(url, {
    next: { revalidate: 0 },
    headers: { "User-Agent": SEC_UA, Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`SEC request failed ${res.status}`);
  return (await res.json()) as T;
}

export async function getSecCik(symbol: string): Promise<string | undefined> {
  const cacheKey = SEC_TICKERS_URL;
  const cached = tickerCache.get(cacheKey);
  if (cached && cached.exp > Date.now()) return cached.cikByTicker.get(symbol.toUpperCase());

  const raw = await secJson<Record<string, SecTickerEntry>>(SEC_TICKERS_URL, SEC_CACHE_TTL_MS);
  const map = buildCikMap(raw);
  tickerCache.set(cacheKey, { exp: Date.now() + SEC_CACHE_TTL_MS, cikByTicker: map });
  return map.get(symbol.toUpperCase());
}

export async function getSecFilingNews(symbol: string, companyName?: string): Promise<NewsItem[]> {
  try {
    const cik = await getSecCik(symbol);
    if (!cik) return [];
    const cached = submissionsCache.get(cik);
    let submission: SecSubmission;
    if (cached && cached.exp > Date.now()) {
      submission = cached.json;
    } else {
      const url = `https://data.sec.gov/submissions/CIK${cik}.json`;
      submission = await secJson<SecSubmission>(url, SEC_SUBMISSIONS_TTL_MS);
      submissionsCache.set(cik, { exp: Date.now() + SEC_SUBMISSIONS_TTL_MS, json: submission });
    }
    return secSubmissionToNewsItems(submission, symbol, companyName);
  } catch {
    return [];
  }
}
