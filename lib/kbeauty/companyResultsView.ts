import { krwMn, usdMn } from "./companiesView";
import { COMPANY_RESULTS_3Q26, RESULTS_3Q26, dartUrl, results3Q26, wonToMn, yoyOf, type CompanyResults3Q26, type FiledFigure, type YoY } from "./companyResults3Q26";
import type { FxAverage } from "./fx";
import { formatPct } from "./tradeFormat";

/**
 * What the Companies tab prints for a company's 3Q26 actuals
 * (companyResults3Q26.ts): revenue, operating profit and net profit for the
 * three months, KRW as filed and USD at the quarter's average USD/KRW, each
 * against the same quarter a year earlier. Pure; pinned by its tests.
 *
 * The change is the filed KRW change — the figure the company and the press
 * print — so the currency never moves it. A change across a sign is no rate:
 * "turned to profit", "turned to loss", or "loss" when both quarters are
 * losses. Changes are printed neutral, as every growth rate on the tab is.
 * USD is shown only where that quarter's average was read; KRW always.
 */

export interface ActualsValue {
  /** "₩773.1bn", "−₩0.4bn". */
  krw: string;
  /** "$556mn"; null when the quarter's USD/KRW average was not read. */
  usd: string | null;
}

export interface ActualsRow {
  id: "revenue" | "operatingProfit" | "netProfit";
  label: string;
  current: ActualsValue;
  prior: ActualsValue;
  yoy: YoY;
  /** "+100.3%", "turned to profit", "turned to loss", "loss". */
  change: string;
  /** The row as printed in the filing, for a tooltip. */
  row: string;
}

export interface ActualsModel {
  /** "3Q26 vs 3Q25". */
  period: string;
  rows: ActualsRow[];
  /** What net profit is: "attributable to owners of the parent" or "consolidated, no owners' split printed". */
  netProfitBasis: string;
  source: { rcpNo: string; url: string; label: string };
  note: string | null;
  /** Tooltip for the compact cell: each figure with its year-earlier value and the source. */
  title: string;
}

export const ACTUALS_LABEL: Record<ActualsRow["id"], string> = {
  revenue: "Revenue",
  operatingProfit: "Op. profit",
  netProfit: "Net profit",
};

export const ACTUALS_HEAD = `${RESULTS_3Q26.label} actuals`;
export const ACTUALS_SUB = `3 months vs ${RESULTS_3Q26.priorLabel} · change in KRW, as filed`;

/** The change in words: a rate only between two profits (or two revenues). */
export function changeText(y: YoY): string {
  switch (y.kind) {
    case "pct":
      return formatPct(y.value);
    case "turned_to_profit":
      return "turned to profit";
    case "turned_to_loss":
      return "turned to loss";
    case "loss":
      return "loss";
    default:
      return "";
  }
}

/** The quarter's average KRW per USD from the payload's averages, or null when it was not read. */
export function fxRateFor(fx: readonly FxAverage[] | null | undefined, span: { from: string; to: string }): number | null {
  const f = fx?.find((x) => x.from === span.from && x.to === span.to);
  return f?.rate != null && f.rate > 0 ? f.rate : null;
}

function value(won: number, rate: number | null): ActualsValue {
  const mn = wonToMn(won);
  return { krw: krwMn(mn), usd: rate == null ? null : usdMn(mn / rate) };
}

function row(id: ActualsRow["id"], f: FiledFigure, rates: { current: number | null; prior: number | null }): ActualsRow {
  const yoy = yoyOf(f.won.current, f.won.prior);
  return { id, label: ACTUALS_LABEL[id], current: value(f.won.current, rates.current), prior: value(f.won.prior, rates.prior), yoy, change: changeText(yoy), row: f.row };
}

export function actualsModelOf(r: CompanyResults3Q26, fx: readonly FxAverage[] | null | undefined): ActualsModel {
  const rates = { current: fxRateFor(fx, RESULTS_3Q26.current), prior: fxRateFor(fx, RESULTS_3Q26.prior) };
  const rows = [row("revenue", r.revenue, rates), row("operatingProfit", r.operatingProfit, rates), row("netProfit", r.netProfit, rates)];
  const netProfitBasis = r.netProfitBasis === "owners" ? "attributable to owners of the parent" : "consolidated (the statement prints no owners' split)";
  const period = `${RESULTS_3Q26.label} vs ${RESULTS_3Q26.priorLabel}`;
  const lines = rows.map((x) => `${x.label} ${x.current.krw}${x.current.usd ? ` (${x.current.usd})` : ""}, ${RESULTS_3Q26.priorLabel} ${x.prior.krw}: ${x.change}`);
  return {
    period,
    rows,
    netProfitBasis,
    source: { rcpNo: r.rcpNo, url: dartUrl(r.rcpNo), label: `${RESULTS_3Q26.label} quarterly report, DART ${r.rcpNo}` },
    note: r.note ?? null,
    title: `${period}, three months, consolidated:\n${lines.join("\n")}\nNet profit ${netProfitBasis}. Change in KRW as filed.\nSource: ${RESULTS_3Q26.label} quarterly report (DART ${r.rcpNo}).`,
  };
}

/** The company's 3Q26 actuals as the tab prints them, or null when none is curated. */
export function actualsModel(companyId: string, fx: readonly FxAverage[] | null | undefined): ActualsModel | null {
  const r = results3Q26(companyId);
  return r ? actualsModelOf(r, fx) : null;
}

/** The Reference's words for the block: what it reads, and its notes, once. */
export function actualsReferenceText(nameOf: (companyId: string) => string): { measures: string; notes: string[] } {
  return {
    measures:
      `Revenue, operating profit and net profit for ${RESULTS_3Q26.label} (July–September 2026, three months) against ${RESULTS_3Q26.priorLabel}, for all ${COMPANY_RESULTS_3Q26.length} names, read from the three-month columns of each company's filed ${RESULTS_3Q26.label} quarterly report (분기보고서) on DART; ` +
      `${RESULTS_3Q26.priorLabel} is that report's own comparative column, so it is what the ${RESULTS_3Q26.label} report prints after any restatement. Consolidated statements throughout; net profit is attributable to owners of the parent (지배기업 소유주지분), ` +
      `except where the consolidated statement prints no such split (${COMPANY_RESULTS_3Q26.filter((r) => r.netProfitBasis === "consolidated_total").map((r) => nameOf(r.companyId)).join(" and ")}), where it is the consolidated net profit. ` +
      "The change is in KRW as filed; USD at each quarter's average USD/KRW. A change across a sign is not a rate: it reads turned to profit, turned to loss, or loss when both quarters are losses.",
    notes: COMPANY_RESULTS_3Q26.filter((r) => r.note).map((r) => `${nameOf(r.companyId)}: ${r.note}`),
  };
}
