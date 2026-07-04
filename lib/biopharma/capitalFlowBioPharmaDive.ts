import { scoreDeal } from "./capitalFlowScoring";
import type { DealTherapeuticArea, HealthcareDeal } from "./capitalFlowTypes";

export const BIOPHARMA_DIVE_MA_TRACKER_URL =
  "https://www.biopharmadive.com/news/biotech-pharma-deals-merger-acquisitions-tracker/604262/";

const BIOPHARMA_DIVE_SHEET_URL =
  "https://sheets2json.diveapi.com/sheet/1jvTolveA02KzjLgcNEa5EDg_XjjGqpL3AOeFO8liHR4/1/simple.json";

type BioPharmaDiveRow = {
  acquired_company?: string;
  acquirer?: string;
  additional_consideration?: string;
  currency?: string;
  date_of_deal_announcement?: string;
  link_to_deal_coverage?: string;
  premium_over_prev_days_close?: string;
  price_paid_cash_mil?: string;
  price_paid_equity_mil?: string;
  therapeutic_focus?: string;
  total_consideration_mil?: string;
};

function parseDate(value: string | undefined): number | null {
  if (!value) return null;
  const parts = value.split("/").map((v) => Number(v));
  if (parts.length !== 3 || parts.some((v) => !Number.isFinite(v))) return null;
  const [month, day, year] = parts;
  const fullYear = year < 100 ? 2000 + year : year;
  return Date.UTC(fullYear, month - 1, day);
}

function parseMillions(value: string | undefined, currency: string | undefined): number | null {
  if (!value || value === "N/A") return null;
  const numeric = Number(String(value).replace(/,/g, ""));
  if (!Number.isFinite(numeric)) return null;
  const fx = currency === "&euro;" || currency === "€" ? 1.08 : currency === "£" || currency === "&pound;" ? 1.27 : currency === "CHF" ? 1.12 : 1;
  return Math.round(numeric * 1_000_000 * fx);
}

function mapTherapeuticArea(focus: string | undefined): DealTherapeuticArea {
  switch ((focus ?? "").toLowerCase()) {
    case "cancer":
      return "oncology";
    case "immune":
      return "immunology";
    case "rare":
      return "rare-disease";
    case "cns":
      return "cns";
    case "infectious":
      return "infectious-disease";
    default:
      return "other";
  }
}

function inferModality(row: BioPharmaDiveRow): HealthcareDeal["modality"] {
  const text = `${row.acquired_company ?? ""} ${row.additional_consideration ?? ""}`;
  if (/ADC|antibody-drug|ImmunoGen|Mersana|Seagen|Araris|Profound Bio/i.test(text)) return "adc";
  if (/RayzeBio|Mariana|Fusion|Point Biopharma|theragnostic|radiopharma|radioligand/i.test(text)) return "radiopharma";
  if (/CAR|cell therap|Tmunity|Gracell|CellPoint|CureVac/i.test(text)) return "cell-therapy";
  if (/gene therap|AAV|Spark|AveXis|Nightstar|Akouos|LogicBio|Orchard/i.test(text)) return "gene-therapy";
  if (/RNA|siRNA|Dicerna|Translate Bio|mRNA|oligonucleotide|Avidity|Regulus/i.test(text)) return "rna";
  if (/bispecific|Teneo|Harpoon|F-Star/i.test(text)) return "bispecific";
  if (/protein degrader|degrader|molecular glue/i.test(text)) return "protein-degrader";
  if (/AI|InstaDeep|ZebiAI|discovery/i.test(text)) return "ai-discovery";
  return "unknown";
}

function rowId(row: BioPharmaDiveRow): string {
  return `bpd-ma:${row.date_of_deal_announcement ?? "na"}:${row.acquirer ?? "buyer"}:${row.acquired_company ?? "target"}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function normalizeBioPharmaDiveRows(rows: BioPharmaDiveRow[], nowMs = Date.now()): HealthcareDeal[] {
  return rows
    .map((row) => {
      const announcedAt = parseDate(row.date_of_deal_announcement);
      const valueUsd = parseMillions(row.total_consideration_mil, row.currency);
      if (!announcedAt || !row.acquirer || !row.acquired_company || !valueUsd || announcedAt > nowMs) return null;
      const therapeuticArea = mapTherapeuticArea(row.therapeutic_focus);
      const modality = inferModality(row);
      const sourceUrl = row.link_to_deal_coverage || BIOPHARMA_DIVE_MA_TRACKER_URL;
      const base: Omit<HealthcareDeal, "scores" | "riskLabel"> = {
        id: rowId(row),
        announcedAt,
        buyer: row.acquirer,
        buyerTicker: null,
        seller: row.acquired_company,
        sellerTicker: null,
        asset: null,
        indication: row.therapeutic_focus ?? null,
        dealType: "m&a",
        modality,
        therapeuticArea,
        upfrontUsd: valueUsd,
        totalValueUsd: valueUsd,
        economicsQuality: "disclosed",
        sourceName: "BioPharma Dive M&A tracker",
        sourceUrl,
        sourceTier: "specialist-media",
        confidence: "high",
        evidence: `${row.acquirer} agreed to acquire ${row.acquired_company} for ${row.currency ?? "$"}${row.total_consideration_mil}M upfront consideration in BioPharma Dive's M&A tracker.`,
        strategicRationale: `${row.acquirer} committed M&A capital to acquire ${row.acquired_company}, adding historical ${therapeuticArea} capital-flow evidence.`,
        pmReadThrough: `M&A backbone row: disclosed upfront consideration supports trend-memory scoring; verify asset, stage, and endpoint detail in source coverage or filings before thesis work.`,
        coverageCount: sourceUrl === BIOPHARMA_DIVE_MA_TRACKER_URL ? 1 : 2,
      };
      return { ...base, ...scoreDeal(base) };
    })
    .filter((deal): deal is HealthcareDeal => Boolean(deal))
    .sort((a, b) => b.announcedAt - a.announcedAt || b.totalValueUsd! - a.totalValueUsd!);
}

export async function fetchBioPharmaDiveMADeals(nowMs = Date.now()): Promise<HealthcareDeal[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    const res = await fetch(BIOPHARMA_DIVE_SHEET_URL, {
      cache: "no-store",
      signal: controller.signal,
      headers: { accept: "application/json" },
    });
    if (!res.ok) return [];
    const rows = (await res.json()) as BioPharmaDiveRow[];
    return normalizeBioPharmaDiveRows(rows, nowMs);
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}
