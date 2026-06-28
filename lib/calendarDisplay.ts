import type { EarningsEvent } from "./types";

const HOUR_LABEL: Record<string, string> = {
  bmo: "Before open",
  amc: "After close",
  dmh: "Mid-day",
};

const HOUR_SHORT_LABEL: Record<string, string> = {
  bmo: "BMO",
  amc: "AMC",
  dmh: "Mid-day",
};

export interface EarningsDisplayMeta {
  timingLabel: string;
  timingShortLabel: string;
  estimateLabel: string;
  sourceLabel: string;
  confidenceLabel: string;
  summary: string;
}

export function formatEpsEstimate(epsEstimate: number | null | undefined): string {
  return epsEstimate == null ? "Estimate TBA" : `EPS est ${epsEstimate.toFixed(2)}`;
}

export function formatEarningsTiming(hour: string | null | undefined): { label: string; shortLabel: string } {
  const key = (hour ?? "").toLowerCase();
  return {
    label: HOUR_LABEL[key] ?? "Timing TBA",
    shortLabel: HOUR_SHORT_LABEL[key] ?? "TBA",
  };
}

export function buildEarningsDisplayMeta(event: Pick<EarningsEvent, "hour" | "epsEstimate">): EarningsDisplayMeta {
  const timing = formatEarningsTiming(event.hour);
  const estimateLabel = formatEpsEstimate(event.epsEstimate);
  const sourceLabel = "Finnhub earnings calendar";
  const confidenceLabel = event.epsEstimate == null ? "Date sourced · estimate pending" : "Date + estimate sourced";

  return {
    timingLabel: timing.label,
    timingShortLabel: timing.shortLabel,
    estimateLabel,
    sourceLabel,
    confidenceLabel,
    summary: `${timing.label} · ${estimateLabel}`,
  };
}
