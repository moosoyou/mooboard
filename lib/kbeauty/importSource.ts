import { CENSUS_KOREA, CENSUS_SUM_TOLERANCE, CENSUS_TOTAL, COMEXT_EXTRA, COMEXT_SUM_TOLERANCE, COMEXT_UK_SPLIT, NFDH_COUNTRIES, NFDH_KOREA, NFDH_KOREA_NAME, censusKind, comextBanked, nfdhKind } from "./importCodes";
import { ABS_TOTAL_BAND, AU_MONTHS_FROM, US_KG_FROM } from "./importRules";
import { addMonths, makePeriod, type Period } from "./tradePeriods";

/**
 * The four sources of the import-share view, and their parsers. No scraping
 * of an interactive page: each is a public file or a public API answer. Japan,
 * the EU-27 and Australia are keyless; the US needs a free Census API key
 * (CENSUS_API_KEY), sent on every query and never written anywhere else.
 *
 *  · JAPAN — Ministry of Finance trade statistics, published on e-Stat as
 *    monthly CSV files: "Commodity by Country (Import …) Section VI
 *    Chapter 28-38", one cumulative file per calendar year (this year's
 *    carries the months published so far). Its statInfId changes with every
 *    release, so the file is found each time in the year's file listing, by
 *    its title, whatever the status words in it ("Jan-Jul:Detailed,Aug:9-digit
 *    Provisional", "Jan-Dec:Revised", "2015/12. … Jan-Dec:Fixed").
 *  · EU-27 — Eurostat Comext, dataset DS-045409 (EU trade since 2002 by HS2-4-6
 *    and CN8), one SDMX call: reporter EU27_2020, product 3304, flow 1
 *    (imports), indicator VALUE_IN_EUROS — and QUANTITY_IN_100KG beside it
 *    when weight is asked for — every partner, monthly.
 *  · US — the Census Bureau's international trade API, dataset
 *    timeseries/intltrade/imports/hs, one call per calendar year: HS4 3304,
 *    general imports at CIF value (GEN_CIF_MO), every country of origin and
 *    the total (SUMMARY_LVL=DET), monthly from Jan 2010; and, for weight, a
 *    second call per year from 2020 at HS10 (the API has no quantity at HS4).
 *  · AUSTRALIA — the ABS's international merchandise trade, imports, as the
 *    National Freight Data Hub (Department of Infrastructure) republishes it:
 *    two ZIP files, one CSV each — monthly from Jul 2020, replaced whole at each
 *    update, and quarterly for Jul 2005 – Jun 2020, frozen — one row per
 *    origin, port pair, mode and state, in SITC, with no HS code: basic
 *    heading 553.20 is HS 3304 by the UN's HS–SITC correspondence
 *    (NFDH_COMMODITY; the files' own label for it is worded differently).
 *    Read from the ZIP's central directory with byte ranges and inflated as a
 *    stream (importNfdh.ts); FOB value in Australian dollars. FOB, not the
 *    files' CIF beside it (the spec of 16 Oct chose CIF, to match the other
 *    three markets; decided 20 Oct 2026 to keep FOB): FOB is the basis the
 *    ABS publishes its own totals on, so it is the figure the ingest can
 *    check against the ABS's API month by month (`nfdhTotalCheck`; the FOB
 *    sums of SITC 553 come within 1% of the API's; the CIF ones, 4–6% above
 *    FOB, would not), and a share is one importer's figures against
 *    themselves on one basis: on CIF, Korea's share read about 0.1pt lower
 *    (the research of 16 Oct). The Method, the Reference and the block's
 *    source line all say "FOB value".
 *
 * WHAT A PARSER RETURNS. The 3304 value per origin and month, for the months
 * the file says are PUBLISHED, in the importer's own currency (yen; euros;
 * dollars; Australian dollars) — and, when weight is asked for (`kg: true`),
 * its kilograms from the same file or call: a number, or null where the
 * importer publishes none (the US before Jan 2020; a Comext cell with a value
 * and no quantity; Australia always — below). No
 * other heading and no other quantity is kept. Without `kg` a parser reads
 * and checks exactly what it did before weight was added, and its cells
 * carry no `kg` at all: the refresh asks for weight only once the store has
 * its kg column (scripts/kbeauty-imports-koreas-share.sql), so until then a
 * quantity column can never stop a value from being read.
 *
 * LAYOUT CHANGES ARE LOUD. A parser that does not find exactly the columns it
 * was written against, a value that is not a number, or (Comext) a month whose
 * parts do not add up to the published extra-EU total, answers
 * `layout_changed` with the reason — and the refresh then writes nothing for
 * that source and keeps the last bank (importRefresh.ts). Guessing at a new
 * layout would put a wrong share on the board that looks right.
 *
 * Verified against the real files on 2026-10-07: the 2015-2016 files spell
 * April "Apl" and the 2017+ files "Apr" (the column is matched by pattern); the
 * nine-digit lines under 3304 were split differently over the years
 * (330491000 vs 330491010/090, 330499010 vs 330499011/012/019), so the
 * heading is summed by its 3304 prefix, which survives every split.
 * Fixtures: lib/kbeauty/__tests__/fixtures/imports.
 */

/* ── Shared ─────────────────────────────────────────────────────────── */

/** A descriptive user agent for every source. No contact address: none is needed and none is sent. */
export const IMPORT_USER_AGENT = "Mooboard/1.0 (+https://mooboard.xyz; monthly import-share refresh)";

/** At least this long between two calls to the same host. */
export const IMPORT_CALL_GAP_MS = 2_000;

export type ImportReporter = "JP" | "EU27" | "US" | "AU";
export type ImportSourceId = "estat" | "comext" | "census" | "nfdh";

/** One origin's HS 3304 imports in one month, in the importer's currency. */
export interface ImportCell {
  partner: string;
  period: Period;
  value: number;
  /**
   * Its weight in kilograms, from the same file or call; null where the
   * importer publishes none. ABSENT when weight was not asked for — the
   * writer then keeps whatever the store holds (importRefresh.planImportWrites).
   */
  kg?: number | null;
}

/** What a parser is asked for: weight (kilograms) beside the value, or the value alone (the default, as before weight was kept). */
export interface ParseOptions {
  kg?: boolean;
}

export type ParseResult =
  | { ok: true; cells: ImportCell[]; published: Period[]; note?: string }
  | { ok: false; status: "layout_changed"; reason: string };

/* ── Japan: e-Stat ──────────────────────────────────────────────────── */

const ESTAT = "https://www.e-stat.go.jp";

/**
 * The year's file listing: Trade Statistics (00350300) › Trade Statistics Data
 * for Japan › Commodity by Country › Import, monthly. Without a `month`
 * parameter it lists the year's current file per section on one page
 * (verified for 2025 and 2026 on 2026-10-07).
 */
export function estatListingUrl(year: number): string {
  const q = new URLSearchParams({
    page: "1",
    layout: "datalist",
    toukei: "00350300",
    tstat: "000001013141",
    cycle: "1",
    year: `${year}0`,
    tclass1: "000001013180",
    tclass2: "000001013182",
    tclass3val: "0",
  });
  return `${ESTAT}/en/stat-search/files?${q}`;
}

export function estatFileUrl(statInfId: string): string {
  return `${ESTAT}/en/stat-search/file-download?statInfId=${encodeURIComponent(statInfId)}&fileKind=1`;
}

export interface EstatEntry {
  statInfId: string;
  title: string;
  /** "2026-08" from "Survey date 2026Aug." — the last month the file holds. */
  surveyMonth: Period | null;
  /** "2026-09-29" from "Update date". */
  updated: string | null;
}

const MONTH_INDEX: Record<string, number> = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, Apl: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };

function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/** Every file entry on a listing page (one per `stat-dataset_list-item` article with a CSV link). */
export function parseEstatListing(html: string): EstatEntry[] {
  const out: EstatEntry[] = [];
  for (const block of html.split(/<article\b[^>]*class="[^"]*stat-dataset_list-item[^"]*"[^>]*>/).slice(1)) {
    const art = block.split("</article>")[0];
    const csv = /file-download\?statInfId=(\d+)&(?:amp;)?fileKind=1/.exec(art);
    if (!csv) continue;
    const titleLink = /<a\b[^>]*js-data[^>]*>([\s\S]*?)<\/a>/.exec(art);
    const title = text(titleLink ? titleLink[1] : art);
    const all = text(art);
    const survey = /Survey date\s*(\d{4})\s*([A-Z][a-z]{2})\./.exec(all);
    const updated = /Update date\s*(\d{4}-\d{2}-\d{2})/.exec(all);
    out.push({
      statInfId: csv[1],
      title,
      surveyMonth: survey && MONTH_INDEX[survey[2]] ? makePeriod(Number(survey[1]), MONTH_INDEX[survey[2]]) : null,
      updated: updated ? updated[1] : null,
    });
  }
  return out;
}

/** "Commodity by Country (Import …) Section VI Chapter 28-38", whatever the status words. */
export const ESTAT_TITLE = /Commodity by Country \(Import\b[^)]*\)\s*Section VI Chapter 28-38\b/;

/**
 * The Section VI import file among a listing's entries: the one with the
 * latest survey month, then the latest update date. Null when the listing has
 * none (a year whose first month is not out yet).
 */
export function pickEstatFile(entries: EstatEntry[]): EstatEntry | null {
  const hits = entries.filter((e) => ESTAT_TITLE.test(e.title));
  hits.sort((a, b) => (b.surveyMonth ?? "").localeCompare(a.surveyMonth ?? "") || (b.updated ?? "").localeCompare(a.updated ?? ""));
  return hits[0] ?? null;
}

/** Japan's heading prefix: summed over every nine-digit line under it. */
export const ESTAT_HS_PREFIX = "3304";
/** The file's values are in thousands of yen. */
export const ESTAT_VALUE_UNIT = 1000;
/** The unit every 3304 line's second quantity must be in: kilograms (its first quantity unit is blank). */
export const ESTAT_KG_UNIT = "KG";

/** Split one CSV line. The e-Stat files quote nothing but the HS code ('330410000'), and never with a comma inside. */
function cells(line: string): string[] {
  return line.split(",").map((s) => s.trim());
}

/**
 * Parse one year's Section VI import file.
 *
 *  · Columns are found by name; the twelve month value columns by the pattern
 *    Value-(Jan|Feb|Mar|Ap[rl]|…|Dec). All twelve, plus "Exp or Imp", "Year",
 *    "HS" and "Country", or the layout has changed.
 *  · Every row must be an import ("Exp or Imp" = 2) of the expected year.
 *  · A month counts as PUBLISHED only when the section's total over every row
 *    is non-zero: the current year's file carries all twelve columns, zero
 *    until the month is out.
 *  · 3304 is summed by prefix over the nine-digit lines, per origin, for the
 *    published months only; values are thousands of yen, returned in yen.
 *
 * WITH `kg`: the twelve Quantity2-(month) columns too, and Unit1 and Unit2,
 * or the layout has changed; every 3304 line must read Unit2 KG with Unit1
 * blank — a line in another unit would add, say, pieces to kilograms, so its
 * quantities are never summed — and every quantity must be a non-negative
 * number. A line that fails either leaves the year with no weight at all: its
 * values are returned as usual, with no `kg` on any cell (each row keeps its
 * stored weight only where its value is unchanged — importRefresh.
 * planImportWrites), and `kgLayout` names the first such line and its fault —
 * the weight never holds up a value, as in the EU-27 and the US
 * (importRefresh: the run is red, the values written). Kilograms are summed by
 * the same prefix, per origin and published month, as published: a 0 beside a
 * value means under one unit after rounding (Japan Customs' usage notes), and
 * is kept.
 */
export function parseEstatCsv(csvText: string, year: number, opts: ParseOptions = {}): ParseResult & { kgLayout?: string } {
  const lines = csvText.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.length > 0);
  if (!lines.length) return { ok: false, status: "layout_changed", reason: "the file is empty" };
  const head = cells(lines[0]);
  const col = (name: string) => head.indexOf(name);
  const iExp = col("Exp or Imp");
  const iYear = col("Year");
  const iHs = col("HS");
  const iCountry = col("Country");
  if (iExp < 0 || iYear < 0 || iHs < 0 || iCountry < 0) {
    return { ok: false, status: "layout_changed", reason: `expected columns Exp or Imp, Year, HS and Country; found ${head.slice(0, 6).join(", ")}` };
  }
  const monthCol = new Map<number, number>();
  head.forEach((h, i) => {
    const m = /^Value-(Jan|Feb|Mar|Ap[rl]|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)$/.exec(h);
    if (m) monthCol.set(MONTH_INDEX[m[1]], i);
  });
  if (monthCol.size !== 12) {
    return { ok: false, status: "layout_changed", reason: `found ${monthCol.size} monthly value columns, not 12` };
  }
  const kg = opts.kg === true;
  const qtyCol = new Map<number, number>();
  const iUnit1 = col("Unit1");
  const iUnit2 = col("Unit2");
  if (kg) {
    head.forEach((h, i) => {
      const m = /^Quantity2-(Jan|Feb|Mar|Ap[rl]|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)$/.exec(h);
      if (m) qtyCol.set(MONTH_INDEX[m[1]], i);
    });
    if (qtyCol.size !== 12) return { ok: false, status: "layout_changed", reason: `found ${qtyCol.size} monthly Quantity2 columns, not 12` };
    if (iUnit1 < 0 || iUnit2 < 0) return { ok: false, status: "layout_changed", reason: "expected columns Unit1 and Unit2 for the weight" };
  }
  const sectionTotal = new Array<number>(13).fill(0);
  const sums = new Map<string, number[]>();
  const kgSums = new Map<string, number[]>();
  let kgLayout: string | undefined;
  for (let n = 1; n < lines.length; n++) {
    const r = cells(lines[n]);
    if (r.length < head.length) return { ok: false, status: "layout_changed", reason: `line ${n + 1} has ${r.length} fields, the header ${head.length}` };
    if (r[iExp] !== "2") return { ok: false, status: "layout_changed", reason: `line ${n + 1} is not an import row (Exp or Imp = ${r[iExp]})` };
    if (Number(r[iYear]) !== year) return { ok: false, status: "layout_changed", reason: `line ${n + 1} is for ${r[iYear]}, not ${year}` };
    const hs = r[iHs].replace(/'/g, "");
    const country = r[iCountry];
    let row: number[] | null = null;
    let kgRow: number[] | null = null;
    if (hs.startsWith(ESTAT_HS_PREFIX)) {
      row = sums.get(country) ?? new Array<number>(13).fill(0);
      sums.set(country, row);
      if (kg && !kgLayout && (r[iUnit2] !== ESTAT_KG_UNIT || r[iUnit1] !== "")) {
        kgLayout = `line ${n + 1} (${hs}): units "${r[iUnit1]}"/"${r[iUnit2]}", not a blank Unit1 and Unit2 ${ESTAT_KG_UNIT}`;
      }
      if (kg && !kgLayout) {
        kgRow = kgSums.get(country) ?? new Array<number>(13).fill(0);
        kgSums.set(country, kgRow);
      }
    }
    for (let m = 1; m <= 12; m++) {
      const raw = r[monthCol.get(m)!];
      const v = raw === "" ? 0 : Number(raw);
      if (!Number.isFinite(v) || v < 0) return { ok: false, status: "layout_changed", reason: `line ${n + 1}: value "${raw}" is not a non-negative number` };
      sectionTotal[m] += v;
      if (row) row[m] += v;
      if (kgRow && !kgLayout) {
        const rawKg = r[qtyCol.get(m)!];
        const q = rawKg === "" ? 0 : Number(rawKg);
        if (!Number.isFinite(q) || q < 0) kgLayout = `line ${n + 1} (${hs}): quantity "${rawKg}" is not a non-negative number`;
        else kgRow[m] += q;
      }
    }
  }
  const published: Period[] = [];
  for (let m = 1; m <= 12; m++) if (sectionTotal[m] > 0) published.push(makePeriod(year, m));
  // A gap — a month out before an earlier one — is not a file this parser knows.
  for (let k = 0; k < published.length; k++) {
    if (published[k] !== makePeriod(year, k + 1)) return { ok: false, status: "layout_changed", reason: `published months are not a run from January: ${published.join(", ")}` };
  }
  const out: ImportCell[] = [];
  for (const [partner, row] of sums) {
    for (const p of published) {
      const m = Number(p.slice(5));
      const v = row[m];
      if (v > 0) out.push(kg && !kgLayout ? { partner, period: p, value: v * ESTAT_VALUE_UNIT, kg: kgSums.get(partner)![m] } : { partner, period: p, value: v * ESTAT_VALUE_UNIT });
    }
  }
  if (published.length && !out.length) return { ok: false, status: "layout_changed", reason: `no ${ESTAT_HS_PREFIX} line in a file with ${published.length} published months` };
  return kgLayout ? { ok: true, cells: out, published, kgLayout } : { ok: true, cells: out, published };
}

/* ── EU-27: Comext SDMX ─────────────────────────────────────────────── */

/** The like-for-like start of the EU series (EU27_2020 from the first month after the Brexit transition), and of the one call. */
export const COMEXT_FROM: Period = "2021-01";

/** The one Comext call: every partner's value, and with `kg` its weight beside it (two indicators, one answer of ~2 MB). */
export function comextUrl(startPeriod: Period = COMEXT_FROM, opts: ParseOptions = {}): string {
  const indicators = opts.kg ? `${COMEXT_VALUE}+${COMEXT_QUANTITY}` : COMEXT_VALUE;
  return `https://ec.europa.eu/eurostat/api/comext/dissemination/sdmx/2.1/data/DS-045409/M.EU27_2020..3304.1.${indicators}?startPeriod=${startPeriod}&format=SDMX-CSV`;
}

const COMEXT_HEADER = ["DATAFLOW", "LAST UPDATE", "freq", "reporter", "partner", "product", "flow", "indicators", "TIME_PERIOD", "OBS_VALUE"];
const COMEXT_VALUE = "VALUE_IN_EUROS";
/** Comext's weight indicator, in hundreds of kilograms to two decimals: kg = OBS_VALUE × 100. */
const COMEXT_QUANTITY = "QUANTITY_IN_100KG";

/** Kilograms from hundreds of kilograms, without binary-fraction noise (2.45 × 100 is 245.00000000000003). */
function kgFrom100(x: number): number {
  return Math.round(x * 100 * 1e6) / 1e6;
}

/**
 * Parse the Comext answer (SDMX-CSV 1.0). Keeps extra-EU partners only
 * (importCodes.comextBanked): the aggregate EXT_EU27_2020, every non-member
 * origin and the extra-EU special codes. A month is PUBLISHED when its
 * EXT_EU27_2020 value is positive; for each, the banked parts must add up to
 * it within COMEXT_SUM_TOLERANCE.
 *
 * WITH `kg`: the answer must hold exactly the two indicators asked for —
 * VALUE_IN_EUROS and QUANTITY_IN_100KG; any other is layout_changed — paired
 * per partner and month. A cell's weight is its quantity × 100; a partner-month
 * with a value and no quantity row, or a quantity of 0 beside a positive value
 * (368 cells since 2021, €0.03mn in all, read 2026-10-15), has none: null,
 * never 0. And the banked parts' weights (none counting 0) must add up to
 * EXT_EU27_2020's within the same tolerance, as their values do (they do, to
 * 1e-7, in every month to Jul 2026). A month whose weights do not is named in
 * `kgUnsummed` and has NO weight for any partner (null) — its values stand,
 * and every other month keeps its weight: the weight never holds up a value,
 * as the US's HS10 check never does (importRefresh: the run is `partial`).
 * Without `kg` a quantity row is layout_changed: it was not asked for.
 */
export function parseComextCsv(csvText: string, opts: ParseOptions = {}): ParseResult & { lastUpdate?: string; kgUnsummed?: Period[] } {
  const kg = opts.kg === true;
  const lines = csvText.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.length > 0);
  if (!lines.length) return { ok: false, status: "layout_changed", reason: "the answer is empty" };
  const head = cells(lines[0]);
  if (head.join(",") !== COMEXT_HEADER.join(",")) return { ok: false, status: "layout_changed", reason: `unexpected header: ${head.join(",")}` };
  const values: ImportCell[] = [];
  const ext = new Map<Period, number>();
  const parts = new Map<Period, number>();
  /** Banked partners' kilograms, "partner|period" → kg (a quantity row's, as published), and per month the parts' sum. */
  const qty = new Map<string, number>();
  const qtyParts = new Map<Period, number>();
  let lastUpdate: string | undefined;
  for (let n = 1; n < lines.length; n++) {
    const r = cells(lines[n]);
    if (r.length !== COMEXT_HEADER.length) return { ok: false, status: "layout_changed", reason: `line ${n + 1} has ${r.length} fields` };
    const [, upd, freq, reporter, partner, product, flow, indicator, period, raw] = r;
    const isQty = kg && indicator === COMEXT_QUANTITY;
    if (freq !== "M" || reporter !== "EU27_2020" || product !== "3304" || flow !== "1" || (indicator !== COMEXT_VALUE && !isQty)) {
      return { ok: false, status: "layout_changed", reason: `line ${n + 1} is not EU27_2020 monthly 3304 imports in euros${kg ? " or 100 kg" : ""}: ${r.slice(2, 8).join(",")}` };
    }
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return { ok: false, status: "layout_changed", reason: `line ${n + 1}: period "${period}"` };
    const v = raw === "" ? 0 : Number(raw);
    if (!Number.isFinite(v) || v < 0) return { ok: false, status: "layout_changed", reason: `line ${n + 1}: ${isQty ? "quantity" : "value"} "${raw}" is not a non-negative number` };
    lastUpdate ??= upd;
    if (COMEXT_UK_SPLIT.has(partner) && v > 0) {
      return { ok: false, status: "layout_changed", reason: `${partner} appears (${period}): the UK's split codes overlap GB, so the ranks would need a declared rule first` };
    }
    if (!comextBanked(partner)) continue;
    const key = `${partner}|${period}`;
    if (isQty) {
      if (qty.has(key)) return { ok: false, status: "layout_changed", reason: `line ${n + 1}: ${partner} has two quantity rows for ${period}` };
      qty.set(key, kgFrom100(v));
      if (partner !== COMEXT_EXTRA) qtyParts.set(period, (qtyParts.get(period) ?? 0) + kgFrom100(v));
      continue;
    }
    if (partner === COMEXT_EXTRA) ext.set(period, v);
    else parts.set(period, (parts.get(period) ?? 0) + v);
    if (v > 0) values.push({ partner, period, value: v });
  }
  const published = [...ext.entries()].filter(([, v]) => v > 0).map(([p]) => p).sort();
  for (const p of published) {
    const e = ext.get(p)!;
    const s = parts.get(p) ?? 0;
    if (Math.abs(s - e) > e * COMEXT_SUM_TOLERANCE) {
      return { ok: false, status: "layout_changed", reason: `${p}: the partners add up to ${s} EUR, EXT_EU27_2020 is ${e}` };
    }
  }
  if (!published.length) return { ok: false, status: "layout_changed", reason: "no month with an EXT_EU27_2020 value" };
  const kept = new Set(published);
  const out = values.filter((c) => kept.has(c.period));
  if (!kg) return { ok: true, cells: out, published, lastUpdate };
  if (!qty.size) return { ok: false, status: "layout_changed", reason: `no ${COMEXT_QUANTITY} row in an answer asked for weight` };
  // The weights' own sum check, month by month, as the values': the parts (a partner with no quantity counting none) against
  // EXT_EU27_2020's. A month that fails it has no weight; the values, and the other months' weights, stand.
  const kgUnsummed = published.filter((p) => {
    const e = qty.get(`${COMEXT_EXTRA}|${p}`) ?? 0;
    const s = qtyParts.get(p) ?? 0;
    return Math.abs(s - e) > e * COMEXT_SUM_TOLERANCE;
  });
  const unweighed = new Set(kgUnsummed);
  return {
    ok: true,
    cells: out.map((c) => {
      const q = unweighed.has(c.period) ? undefined : qty.get(`${c.partner}|${c.period}`);
      return { ...c, kg: q != null && q > 0 ? q : null };
    }),
    published,
    lastUpdate,
    kgUnsummed,
  };
}

/* ── US: Census Bureau API ──────────────────────────────────────────── */

/** The first month the dataset carries: the US series' like-for-like start, and the backfill's. */
export const CENSUS_FROM: Period = "2010-01";

const CENSUS_API = "https://api.census.gov/data/timeseries/intltrade/imports/hs";

/**
 * The columns of an answer: the three asked for, then each predicate echoed
 * back by the API, in this order (verified on the 2026-10-12 answers).
 */
export const CENSUS_HEADER = ["CTY_CODE", "CTY_NAME", "GEN_CIF_MO", "I_COMMODITY", "COMM_LVL", "SUMMARY_LVL", "time"] as const;

/**
 * One calendar year's call: HS4 3304, general imports at CIF value, every
 * country of origin and the total (SUMMARY_LVL=DET — the API's country
 * groupings are CGP and are never asked for), every published month of
 * `year`. A year with no month published yet answers HTTP 204, no body.
 *
 * The key is the last parameter, so `redactKey` can always cut it out of
 * anything that is logged. Commas and the spaces of the time range are
 * written as the 2026-10-12 calls wrote them.
 */
export function censusUrl(year: number, key: string): string {
  return `${CENSUS_API}?get=CTY_CODE,CTY_NAME,GEN_CIF_MO&I_COMMODITY=3304&COMM_LVL=HS4&SUMMARY_LVL=DET&time=from+${year}-01+to+${year}-12&key=${encodeURIComponent(key)}`;
}

/**
 * Any text with the key cut out: a `key=` parameter's value, and the key
 * itself wherever else it appears (an error message that quotes the URL).
 * Every note, log line and run row about the US passes through this.
 */
export function redactKey(text: string, key?: string): string {
  let out = text.replace(/([?&]key=)[^&\s"'<>]*/g, "$1REDACTED");
  if (key) out = out.split(key).join("REDACTED");
  const encoded = key ? encodeURIComponent(key) : "";
  if (encoded && encoded !== key) out = out.split(encoded).join("REDACTED");
  return out;
}

/** The API's answer to a key it does not know: an HTML page titled "Invalid Key", with HTTP 200 (verified 2026-10-12). */
export function censusKeyRefused(text: string): boolean {
  return /^\s*</.test(text) && /<title>\s*Invalid Key\s*<\/title>/i.test(text);
}

/**
 * The API's answer to a query it does not know — a variable or predicate it
 * no longer has ("error: unknown variable 'GEN_CIF_MOX'"): HTTP 400 with a
 * plain-text body starting "error:". Lasting, like an unknown key: asking
 * again next week gets the same answer, so it is never retried around.
 */
export function censusQueryRefused(status: number, text: string): boolean {
  return status === 400 && /^\s*error:/i.test(text);
}

/**
 * Parse one year's answer (JSON, an array of rows, the first the header).
 *
 *  · The header must be CENSUS_HEADER exactly, and every row seven strings:
 *    I_COMMODITY 3304, COMM_LVL HS4, SUMMARY_LVL DET, a month of `year`.
 *  · Every code is the total ("-") or a country (four digits). A grouping
 *    in the detail rows means the API no longer keeps them apart as
 *    documented: layout_changed, never a guess.
 *  · Korea's code must still be "KOREA, SOUTH" — a code that moved would
 *    rank the wrong country.
 *  · A month is PUBLISHED when its total is positive; the published months
 *    must be a run from January, and for each the countries must add up to
 *    the total within CENSUS_SUM_TOLERANCE.
 *  · The answer lists, for a month, every country with imports earlier in the
 *    year, zeros included; only positive values are returned, the total
 *    among them.
 */
export function parseCensusJson(jsonText: string, year: number): ParseResult {
  const bad = (reason: string): ParseResult => ({ ok: false, status: "layout_changed", reason });
  let rows: unknown;
  try {
    rows = JSON.parse(jsonText);
  } catch {
    return bad("the answer is not JSON");
  }
  if (!Array.isArray(rows) || !rows.length || !Array.isArray(rows[0])) return bad("the answer is not an array of rows");
  const head = rows[0] as unknown[];
  if (head.join(",") !== CENSUS_HEADER.join(",")) return bad(`unexpected header: ${head.join(",")}`);
  const totals = new Map<Period, number>();
  const parts = new Map<Period, number>();
  const seen = new Set<string>();
  const cells: ImportCell[] = [];
  for (let n = 1; n < rows.length; n++) {
    const r = rows[n] as unknown[];
    if (!Array.isArray(r) || r.length !== CENSUS_HEADER.length || r.some((x) => typeof x !== "string")) return bad(`row ${n + 1} is not ${CENSUS_HEADER.length} strings`);
    const [code, name, raw, hs, level, summary, time] = r as string[];
    if (hs !== "3304" || level !== "HS4" || summary !== "DET") return bad(`row ${n + 1} is not HS4 3304 detail: ${hs},${level},${summary}`);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(time) || !time.startsWith(`${year}-`)) return bad(`row ${n + 1}: month "${time}" is not in ${year}`);
    const kind = censusKind(code);
    if (kind === "grouping") return bad(`row ${n + 1}: "${code}" (${name}) is neither a country nor the total`);
    if (code === CENSUS_KOREA && name !== "KOREA, SOUTH") return bad(`code ${CENSUS_KOREA} is "${name}", not KOREA, SOUTH`);
    if (!/^\d+$/.test(raw)) return bad(`row ${n + 1}: value "${raw}" is not a non-negative whole number`);
    const k = `${code}|${time}`;
    if (seen.has(k)) return bad(`row ${n + 1}: ${code} appears twice for ${time}`);
    seen.add(k);
    const v = Number(raw);
    if (kind === "total") totals.set(time, v);
    else parts.set(time, (parts.get(time) ?? 0) + v);
    if (v > 0) cells.push({ partner: code, period: time, value: v });
  }
  const published = [...totals.entries()].filter(([, v]) => v > 0).map(([p]) => p).sort();
  if (!published.length) return bad(`no month of ${year} with a total`);
  for (let k = 0; k < published.length; k++) {
    if (published[k] !== makePeriod(year, k + 1)) return bad(`published months are not a run from January: ${published.join(", ")}`);
  }
  for (const p of published) {
    const t = totals.get(p)!;
    const s = parts.get(p) ?? 0;
    if (Math.abs(s - t) > t * CENSUS_SUM_TOLERANCE) return bad(`${p}: the countries add up to ${s} USD, the total is ${t}`);
  }
  const kept = new Set(published);
  return { ok: true, cells: cells.filter((c) => kept.has(c.period)), published };
}


/* ── US weight: the Census Bureau API at HS10 ───────────────────────── */

/**
 * The weight call for one calendar year: every HS10 line under 3304
 * (I_COMMODITY=3304*: 3304.10.0000, .20.0000, .30.0000, .91.0010, .91.0050,
 * .99.1000 petroleum jelly put up for retail sale, .99.5000 other), general
 * imports at CIF value and the first quantity with its unit, every country of
 * origin and the total, every published month of `year`. The API has weight
 * only at this level: at HS4 it answers GEN_QY1_MO 0 with UNIT_QY1 "-"
 * (verified 2026-10-15). The key last, as in `censusUrl`.
 */
export function censusHs10Url(year: number, key: string): string {
  return `${CENSUS_API}?get=CTY_CODE,GEN_CIF_MO,GEN_QY1_MO,UNIT_QY1,I_COMMODITY&I_COMMODITY=3304*&COMM_LVL=HS10&SUMMARY_LVL=DET&time=from+${year}-01+to+${year}-12&key=${encodeURIComponent(key)}`;
}

/**
 * The columns of an HS10 answer, found by NAME. A variable both asked for and
 * given as a predicate is echoed twice — I_COMMODITY here (the 2026-10-16
 * answers: CTY_CODE, GEN_CIF_MO, GEN_QY1_MO, UNIT_QY1, I_COMMODITY,
 * I_COMMODITY, COMM_LVL, SUMMARY_LVL, time), and CTY_CODE when a call names a
 * country — so a column may appear twice, only with the same value on every
 * row; no other column may appear.
 */
export const CENSUS_HS10_COLUMNS = ["CTY_CODE", "GEN_CIF_MO", "GEN_QY1_MO", "UNIT_QY1", "I_COMMODITY", "COMM_LVL", "SUMMARY_LVL", "time"] as const;

/** The unit every HS10 line under 3304 must read. */
export const CENSUS_KG_UNIT = "KG";

/** One year's HS10 answer, summed over the lines to each country (and the total) and month: "code|period" → CIF dollars, kilograms. */
export interface CensusWeights {
  /** The months whose total has a CIF value, Jan first. */
  months: Period[];
  cif: Map<string, number>;
  kg: Map<string, number>;
  /** Months of `months` whose countries' kilograms do not add up to the total's: no weight for any code there (withCensusKg). Absent: none. */
  unsummed?: Period[];
}

export type CensusHs10Result = { ok: true; weights: CensusWeights } | { ok: false; status: "layout_changed"; reason: string };

/**
 * Parse one year's HS10 answer. Every row: an HS10 line under 3304, COMM_LVL
 * HS10, SUMMARY_LVL DET, a month of `year`, UNIT_QY1 KG, whole numbers; the
 * total or a country, never a grouping; one row per code, line and month.
 * The lines are summed to each code and month. Anything else is
 * layout_changed: a unit or a line the parser does not know would add the
 * wrong thing to Korea's weight, in every month of the year.
 *
 * In each month the countries' kilograms must add up to the total's within
 * CENSUS_SUM_TOLERANCE (they do to the kilogram in every month of 2024–2026).
 * A month that does not is named in `unsummed` — that month has no weight
 * for any code (withCensusKg), as a month that fails the CIF check has none —
 * and never costs the rest of the year its weight: one bad month of 2020–2023,
 * which no captured answer covers, must not stop the backfill's --kg.
 */
export function parseCensusHs10(jsonText: string, year: number): CensusHs10Result {
  const bad = (reason: string): CensusHs10Result => ({ ok: false, status: "layout_changed", reason });
  let rows: unknown;
  try {
    rows = JSON.parse(jsonText);
  } catch {
    return bad("the HS10 answer is not JSON");
  }
  if (!Array.isArray(rows) || !rows.length || !Array.isArray(rows[0])) return bad("the HS10 answer is not an array of rows");
  const head = (rows[0] as unknown[]).map(String);
  const known = new Set<string>(CENSUS_HS10_COLUMNS);
  const stray = head.filter((h) => !known.has(h));
  const missing = CENSUS_HS10_COLUMNS.filter((c) => !head.includes(c));
  if (stray.length || missing.length) return bad(`unexpected HS10 header: ${head.join(",")}`);
  const at = (name: (typeof CENSUS_HS10_COLUMNS)[number]) => head.indexOf(name);
  // Each column's other positions, if echoed: their value must equal the first's on every row.
  const echoes = head.map((h, i) => [i, head.indexOf(h)] as const).filter(([i, first]) => i !== first);
  const cif = new Map<string, number>();
  const kg = new Map<string, number>();
  const seen = new Set<string>();
  for (let n = 1; n < rows.length; n++) {
    const r = rows[n] as unknown[];
    if (!Array.isArray(r) || r.length !== head.length || r.some((x) => typeof x !== "string")) return bad(`HS10 row ${n + 1} is not ${head.length} strings`);
    const s = r as string[];
    for (const [i, first] of echoes) if (s[i] !== s[first]) return bad(`HS10 row ${n + 1}: ${head[i]} is echoed as "${s[i]}", not "${s[first]}"`);
    const code = s[at("CTY_CODE")];
    const line = s[at("I_COMMODITY")];
    const time = s[at("time")];
    if (!/^3304\d{6}$/.test(line) || s[at("COMM_LVL")] !== "HS10" || s[at("SUMMARY_LVL")] !== "DET") return bad(`HS10 row ${n + 1} is not an HS10 line under 3304, detail: ${line},${s[at("COMM_LVL")]},${s[at("SUMMARY_LVL")]}`);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(time) || !time.startsWith(`${year}-`)) return bad(`HS10 row ${n + 1}: month "${time}" is not in ${year}`);
    if (censusKind(code) === "grouping") return bad(`HS10 row ${n + 1}: "${code}" is neither a country nor the total`);
    if (s[at("UNIT_QY1")] !== CENSUS_KG_UNIT) return bad(`HS10 row ${n + 1} (${line}): unit "${s[at("UNIT_QY1")]}", not ${CENSUS_KG_UNIT}`);
    const rawCif = s[at("GEN_CIF_MO")];
    const rawKg = s[at("GEN_QY1_MO")];
    if (!/^\d+$/.test(rawCif) || !/^\d+$/.test(rawKg)) return bad(`HS10 row ${n + 1}: "${rawCif}" or "${rawKg}" is not a non-negative whole number`);
    const k = `${code}|${line}|${time}`;
    if (seen.has(k)) return bad(`HS10 row ${n + 1}: ${code} ${line} appears twice for ${time}`);
    seen.add(k);
    const key = `${code}|${time}`;
    cif.set(key, (cif.get(key) ?? 0) + Number(rawCif));
    kg.set(key, (kg.get(key) ?? 0) + Number(rawKg));
  }
  const months = [...cif.entries()].filter(([k, v]) => k.startsWith(`${CENSUS_TOTAL}|`) && v > 0).map(([k]) => k.slice(CENSUS_TOTAL.length + 1)).sort();
  const unsummed: Period[] = [];
  for (const p of months) {
    const total = kg.get(`${CENSUS_TOTAL}|${p}`) ?? 0;
    let parts = 0;
    for (const [k, v] of kg) if (k.endsWith(`|${p}`) && !k.startsWith(`${CENSUS_TOTAL}|`)) parts += v;
    if (Math.abs(parts - total) > total * CENSUS_SUM_TOLERANCE) unsummed.push(p);
  }
  return { ok: true, weights: { months, cif, kg, unsummed } };
}

/**
 * The HS4 cells of one year with their weight from the HS10 answer — the
 * INTEGRITY CHECK first, month by month: for every code the month lists (the
 * total and each country), the sum of its HS10 CIF values must equal its HS4
 * CIF value within CENSUS_SUM_TOLERANCE, and no code may have HS10 value the
 * HS4 month lacks. They agree to the dollar in every country-month of
 * 2024–2026 (the answers of 2026-10-12 and -16). Each published month is then
 * one of:
 *
 *  · weighed — every cell gets its kilograms (but see 0 kg, below);
 *  · `unmatched` — its HS10 CIF values do not add up to its HS4 values — or
 *    `unsummed` — its countries' kilograms do not add up to the total's
 *    (parseCensusHs10): NO weight for any code (null), never a weight from a
 *    different set of lines; the value is never touched;
 *  · `missing` — the HS10 answer has no figure for it at all: its cells carry
 *    no kg field, so each row KEEPS the weight already stored (importRefresh's
 *    planImportWrites). An answer that lacks a month says nothing about it —
 *    unlike one whose figures disagree — so it never wipes a stored weight;
 *  · `zeroKg` — its total has a value and 0 kg, as the API answers every month
 *    before US_KG_FROM (still reading KG): NO weight for any code (null), never
 *    0 kg — 0 is not "unknown" (spec §5.1), and the sum checks pass on zeros.
 *
 * 0 kg: within a weighed month, a code with a value and 0 kg has no weight (null),
 * the rest of the month keeping its own; where that code is Korea's, the
 * month is named in `zeroKg` too, since row C then has no weight for it. (No
 * country-month of 2024–2026 has a value without kilograms.)
 *
 * `weighed`: the months that kept a weight. A month before US_KG_FROM has no
 * weight either, by rule: the API answers 0 kg there. `weights` null: no HS10
 * answer for this year (a year before US_KG_FROM is never asked) — every
 * cell's weight is null.
 */
export function withCensusKg(
  cells: ImportCell[],
  published: Period[],
  weights: CensusWeights | null,
): { cells: ImportCell[]; weighed: Period[]; unmatched: Period[]; unsummed: Period[]; missing: Period[]; zeroKg: Period[] } {
  const byMonth = new Map<Period, ImportCell[]>();
  for (const c of cells) {
    const m = byMonth.get(c.period);
    if (m) m.push(c);
    else byMonth.set(c.period, [c]);
  }
  const unmatched: Period[] = [];
  const unsummed: Period[] = [];
  const missing: Period[] = [];
  const zeroKg: Period[] = [];
  const weighed = new Set<Period>();
  /** A code's kilograms in a weighed month: null where it has a value and none (0 kg is no weight, never "unknown"). */
  const kgOf = (c: ImportCell): number | null => {
    const k = weights!.kg.get(`${c.partner}|${c.period}`) ?? 0;
    return c.value > 0 && !(k > 0) ? null : k;
  };
  if (weights) {
    const answered = new Set(weights.months);
    const badKg = new Set(weights.unsummed ?? []);
    for (const p of published) {
      if (p < US_KG_FROM) continue;
      if (!answered.has(p)) {
        missing.push(p);
        continue;
      }
      if (badKg.has(p)) {
        unsummed.push(p);
        continue;
      }
      const month = byMonth.get(p) ?? [];
      const hs4 = new Set(month.map((c) => c.partner));
      let ok = true;
      for (const c of month) if (Math.abs((weights.cif.get(`${c.partner}|${p}`) ?? 0) - c.value) > c.value * CENSUS_SUM_TOLERANCE) ok = false;
      for (const [k, v] of weights.cif) if (v > 0 && k.endsWith(`|${p}`) && !hs4.has(k.slice(0, k.length - p.length - 1))) ok = false;
      if (!ok) {
        unmatched.push(p);
        continue;
      }
      // A month with a value and no kilograms: the API's answer before US_KG_FROM — no weight, not 0 kg, for any code.
      if (!((weights.kg.get(`${CENSUS_TOTAL}|${p}`) ?? 0) > 0)) {
        zeroKg.push(p);
        continue;
      }
      weighed.add(p);
      const korea = month.find((c) => c.partner === CENSUS_KOREA);
      if (korea && kgOf(korea) === null) zeroKg.push(p);
    }
  }
  const keep = new Set(missing);
  // In the cells' own order, each with its weight, none (null), or — a month the answer lacks — no kg field at all.
  return {
    cells: cells.map((c) => (keep.has(c.period) ? { partner: c.partner, period: c.period, value: c.value } : { ...c, kg: weighed.has(c.period) ? kgOf(c) : null })),
    weighed: [...weighed],
    unmatched,
    unsummed,
    missing,
    zeroKg,
  };
}

/* ── Australia: the ABS's import files, on the National Freight Data Hub ── */

/** The dataset's catalogue page (CKAN id b30acf6d-c176-4cd4-b122-8ff2c35c27ce, publisher ABS, organisation nfdh). */
export const NFDH_DATASET_URL = "https://catalogue.data.infrastructure.gov.au/dataset/abs-data-for-international-merchandise-trade";
/** The monthly imports file: one ZIP, one entry (imports.csv, ~4.4 GB), Jul 2020 on (NFDH_MONTHLY_FROM); replaced whole at each update. */
export const NFDH_MONTHLY_URL = "https://aueprod01ckanstg.blob.core.windows.net/public-catalogue/public/82d5fb9d-61ae-4ddd-873b-5c9501b6b743/imports.csv.zip";
/** The quarterly imports file: one ZIP (qtr_imports.csv, ~1.6 GB, and its decode files), Jul 2005 – Jun 2020; frozen (last replaced 24 Nov 2022). */
export const NFDH_QUARTERLY_URL = "https://aueprod01ckanstg.blob.core.windows.net/public-catalogue/3296c1a6d5d6d070c97a56c2e839bbd00e1e8d3f_data/imports_qtrs_july_2005_June_2020.zip";
export const NFDH_MONTHLY_ENTRY = "imports.csv";
/** The monthly file's first month (importRules.AU_MONTHS_FROM): its 553.20 months must start here and run without a gap (spec §6.3, guard 2), or it is not read. */
export const NFDH_MONTHLY_FROM: Period = AU_MONTHS_FROM;
export const NFDH_QUARTERLY_ENTRY = "qtr_imports.csv";

/**
 * The SITC basic heading read, and the monthly file's label for it, exactly.
 * The UN's HS–SITC correspondence matches SITC 553.20 to HS 3304 exactly — all
 * five of its subheadings, and nothing else, in every HS edition 1992–2022 —
 * and the ABS's own concordance (5489.0 Appendix 6.2) maps its five HTISC
 * 3304 codes, and only those, to 55320 (the concordance check of 16 Oct 2026;
 * the files carry no HS code); the label below is the files' own, not HS 3304's
 * heading — it has no "and preparations", says "excl." for "other than" and
 * adds "(excl. soaps)". A file whose 55320 rows name anything else has changed:
 * layout_changed, so the code is looked at before it is read as HS 3304.
 */
export const NFDH_COMMODITY = "55320";
export const NFDH_COMMODITY_TEXT =
  "Beauty or make-up preparations for the care of the skin (excl. medicaments) including sunscreen or suntan preparations; manicure or pedicure preparations (excl. soaps)";

/** The monthly file's columns, exactly (verified on the file of 7 Jul 2026). */
export const NFDH_MONTHLY_HEADER = [
  "month", "mode", "mode_description", "commodity_code", "commodity_description", "ausport_code", "ausport_description", "osport_code",
  "osport_description", "state", "country_code", "country_description", "weight", "valuefob", "valuecif", "unit_quantity", "quantity",
] as const;
/** The quarterly file's columns, exactly: codes only (verified on the file of 24 Nov 2022). */
export const NFDH_QUARTERLY_HEADER = [
  "quarter", "mode", "commodity_code", "ausport_code", "osport_code", "state_code", "country_code", "weight", "valuefob", "valuecif", "unit_quantity", "quantity",
] as const;

/**
 * SITC group 553, "perfumery, cosmetic or toilet preparations (excluding
 * soaps)": 553.20 and its neighbours (perfumes, hair, oral, shaving and bath
 * preparations). Only 553.20 is banked; the whole group is read too, because
 * the ABS's own API publishes SITC to three digits only, so the group's sum is
 * what the ingest checks against it (`nfdhTotalCheck`).
 */
export const NFDH_GROUP = "553";

/**
 * The bytes every SITC 553 row holds, quoted as both files quote their codes
 * (`…,"553…`): the stream (importNfdh.ts) hands the parser only the lines
 * that hold them, so 15 million rows of other goods are never split into
 * fields. A file that stopped quoting its codes would hand over none, and the
 * parser says so (layout_changed).
 */
export const NFDH_LINE_NEEDLE = `,"${NFDH_GROUP}`;

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** A calendar quarter as stored in kb_import_qtr: "2019-Q1". */
export type Quarter = string;

/** One origin's 553.20 imports in one calendar quarter, in Australian dollars (the quarterly file). */
export interface ImportQtrCell {
  partner: string;
  quarter: Quarter;
  value: number;
}

export type QtrParseResult = { ok: true; cells: ImportQtrCell[]; published: Quarter[] } | { ok: false; status: "layout_changed"; reason: string };

/**
 * One CSV line's fields — quoted fields may hold commas (the commodity
 * descriptions do) and doubled quotes. Null for a line that is not CSV (an
 * unclosed quote, or anything but a comma after a closing one).
 */
export function csvFields(line: string): string[] | null {
  const out: string[] = [];
  let i = 0;
  for (;;) {
    if (line[i] === '"') {
      let v = "";
      i++;
      for (;;) {
        const q = line.indexOf('"', i);
        if (q < 0) return null;
        v += line.slice(i, q);
        if (line[q + 1] === '"') {
          v += '"';
          i = q + 2;
          continue;
        }
        i = q + 1;
        break;
      }
      out.push(v);
    } else {
      const c = line.indexOf(",", i);
      const end = c < 0 ? line.length : c;
      out.push(line.slice(i, end));
      i = end;
    }
    if (i >= line.length) return out;
    if (line[i] !== ",") return null;
    i++;
  }
}

/** Australian dollars to the cent, without binary-fraction noise from summing (the quarterly file's values are single-precision floats). */
function cents(x: number): number {
  return Math.round(x * 100) / 100;
}

/** "June 2025" → "2025-06"; null for anything else. */
export function nfdhMonth(text: string): Period | null {
  const m = /^([A-Z][a-z]+) (\d{4})$/.exec(text);
  const k = m ? MONTH_NAMES.indexOf(m[1]) : -1;
  return m && k >= 0 ? makePeriod(Number(m[2]), k + 1) : null;
}

/** "20191" (the file's calendar-quarter code: 2019, March quarter) → "2019-Q1"; null for anything else. */
export function nfdhQuarter(code: string): Quarter | null {
  const m = /^(\d{4})([1-4])$/.exec(code);
  return m ? `${m[1]}-Q${m[2]}` : null;
}

/** The quarter after `q`: "2019-Q4" → "2020-Q1". */
export function nextQuarter(q: Quarter): Quarter {
  const y = Number(q.slice(0, 4));
  const n = Number(q.slice(6));
  return n === 4 ? `${y + 1}-Q1` : `${y}-Q${n + 1}`;
}

/**
 * A parser for one NFDH import file, fed line by line — the header first,
 * then each row (or only the rows holding NFDH_LINE_NEEDLE: the stream's
 * filter; any other line is ignored here too) — so a 4 GB file is never held
 * whole. `line` answers a reason to stop (layout_changed), or null.
 *
 *  · The header must be the file's columns exactly (NFDH_MONTHLY_HEADER,
 *    NFDH_QUARTERLY_HEADER).
 *  · Every SITC 553 row: all its fields; a five-digit code; a period of the
 *    file's kind ("June 2025"; "20191"); an FOB value that is a non-negative
 *    number.
 *  · EXACT DUPLICATES ARE DROPPED: a line identical in every field to one
 *    already read is passed over and counted for its period (`checks().dupes`).
 *    The file of 7 Jul 2026 repeats 984 of its SITC 553 lines, 739 of them
 *    553.20's, all in May 2021: summed, they made May 2021's 553 total 1.507
 *    times the ABS's own and Korea's 553.20 value more than its whole 553.
 *    Lines that only share a key — origin, period, port pair, mode, state —
 *    are never merged or dropped: thousands of 553.20 lines repeat a key with
 *    other values or units, and each is a consignment of its own.
 *  · Each 553 row's FOB value goes into its period's group sum, and Korea's
 *    into Korea's (`checks()`), for the total check against the ABS's API
 *    (`nfdhTotalCheck`); only 553.20's rows are banked.
 *  · Every 553.20 row: the monthly file's commodity text exactly
 *    NFDH_COMMODITY_TEXT; a country code of 2–5 capitals in the ABS's country
 *    list (importCodes.NFDH_COUNTRIES) — never an aggregate (NFDH_AGGREGATES:
 *    it would count its members twice) and never a code the list does not
 *    hold: the denominator is the sum of every row, so an unknown aggregate
 *    would count twice and a recoded country would split its series — and
 *    RKOR named "Korea, Republic of (South)" wherever the file names it.
 *  · Rows are summed per country of origin and period (each row is one
 *    origin's goods through one port pair, mode and state: the overseas port
 *    is where the goods were loaded, never the origin), to the cent.
 *  · A period counts as PUBLISHED when it has a 553.20 row; the published
 *    periods must run without a gap, and there must be some — and the monthly
 *    file's must start with its first month (NFDH_MONTHLY_FROM, Jul 2020), so
 *    a file that lost its oldest months is never read as the whole series.
 *  · Weight is not read: the files' `weight` (tonnes) and `quantity` (kg)
 *    columns are incomplete — many 553.20 rows with a value carry weight 0, and
 *    quantity is "Not Recorded" in most — so with `kg` every cell's weight is
 *    null (none), never a figure built on part of the rows.
 */
export interface NfdhParser<R> {
  header(line: string): string | null;
  line(line: string): string | null;
  done(): R;
  /** What the total check needs (nfdhTotalCheck), for every period read. */
  checks(): NfdhChecks;
}

/** A file's figures for the total check against the ABS's API — by period ("2021-05", or "2019-Q1"), after exact duplicates are dropped. */
export interface NfdhChecks {
  /** SITC 553's FOB value, every origin, in Australian dollars. */
  group: Map<string, number>;
  /** Korea's (RKOR) SITC 553 FOB value: logged against the API's, never a gate. */
  korea: Map<string, number>;
  /** Exact-duplicate lines dropped: of SITC 553, and of them 553.20's. Periods with none are absent. */
  dupes: Map<string, { group: number; item: number }>;
}

/**
 * A line's fingerprint for the exact-duplicate test: two 53-bit cyrb53 hashes
 * of the whole line, under two seeds — ~100 bits, so ~400,000 lines a file
 * never collide in practice, kept in a few MB rather than the lines' ~100 MB.
 */
function lineKey(s: string): string {
  const h = (seed: number) => {
    let h1 = 0xdeadbeef ^ seed;
    let h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 2654435761);
      h2 = Math.imul(h2 ^ c, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 4294967296 * (2097151 & h2) + (h1 >>> 0);
  };
  return `${h(0).toString(36)}.${h(0x9e3779b9).toString(36)}`;
}

function nfdhParser<R>(
  kind: "monthly" | "quarterly",
  finish: (sums: Map<string, number>, periods: Set<string>) => R,
): NfdhParser<R> {
  const head = kind === "monthly" ? NFDH_MONTHLY_HEADER : NFDH_QUARTERLY_HEADER;
  const at = (name: string) => (head as readonly string[]).indexOf(name);
  const iPeriod = 0;
  const iCode = at("commodity_code");
  const iCountry = at("country_code");
  const iFob = at("valuefob");
  const iText = kind === "monthly" ? at("commodity_description") : -1;
  const iName = kind === "monthly" ? at("country_description") : -1;
  const sums = new Map<string, number>();
  const periods = new Set<string>();
  const seen = new Set<string>();
  const checks: NfdhChecks = { group: new Map(), korea: new Map(), dupes: new Map() };
  const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  let rows = 0;
  let headed = false;
  let failed: string | null = null;
  const fail = (reason: string) => (failed ??= reason);
  return {
    header(line) {
      const h = csvFields(line.replace(/^﻿/, "").replace(/\r$/, ""));
      headed = true;
      if (!h || h.join(",") !== head.join(",")) return fail(`unexpected ${kind} header: ${line.slice(0, 200)}`);
      return null;
    },
    line(raw) {
      if (failed) return failed;
      if (!headed) return fail("no header line");
      const line = raw.replace(/\r$/, "");
      if (!line.includes(NFDH_LINE_NEEDLE)) return null;
      const r = csvFields(line);
      // Every line holding the needle must be a whole row; one whose needle is in another column (a port code) is then skipped.
      if (!r || r.length !== head.length) return fail(`a line holding ${NFDH_LINE_NEEDLE} is not ${head.length} CSV fields: ${line.slice(0, 120)}`);
      const sitc = r[iCode];
      if (!sitc.startsWith(NFDH_GROUP)) return null;
      if (!/^\d{5}$/.test(sitc)) return fail(`SITC code "${sitc}" is not five digits`);
      const period = kind === "monthly" ? nfdhMonth(r[iPeriod]) : nfdhQuarter(r[iPeriod]);
      if (!period) return fail(`${kind} period "${r[iPeriod]}" is not one this parser knows`);
      const item = sitc === NFDH_COMMODITY;
      // An exact duplicate of a line already read: passed over, and counted. A line that only shares a key is read.
      const key = lineKey(line);
      if (seen.has(key)) {
        const d = checks.dupes.get(period) ?? { group: 0, item: 0 };
        d.group++;
        if (item) d.item++;
        checks.dupes.set(period, d);
        return null;
      }
      seen.add(key);
      const code = r[iCountry];
      const raw$ = r[iFob];
      if (!/^\d+(\.\d+)?$/.test(raw$)) return fail(`${period} ${code} (${sitc}): FOB value "${raw$}" is not a non-negative number`);
      const fob = Number(raw$);
      add(checks.group, period, fob);
      if (code === NFDH_KOREA) add(checks.korea, period, fob);
      if (!item) return null;
      rows++;
      if (kind === "monthly" && r[iText] !== NFDH_COMMODITY_TEXT) return fail(`${NFDH_COMMODITY} is described as "${r[iText].slice(0, 160)}", not the label this parser expects (NFDH_COMMODITY_TEXT)`);
      if (!/^[A-Z]{2,5}$/.test(code) || nfdhKind(code) === "aggregate") return fail(`country code "${code}" (${period}) is not a single origin`);
      if (!Object.prototype.hasOwnProperty.call(NFDH_COUNTRIES, code)) return fail(`country code "${code}" (${period}) is not in the ABS's country list (importCodes.NFDH_COUNTRIES): an aggregate would count twice, a recoded country would split its series`);
      if (kind === "monthly" && code === NFDH_KOREA && r[iName] !== NFDH_KOREA_NAME) return fail(`code ${NFDH_KOREA} is "${r[iName]}", not ${NFDH_KOREA_NAME}`);
      periods.add(period);
      add(sums, `${code}|${period}`, fob);
      return null;
    },
    done() {
      if (failed) return { ok: false, status: "layout_changed", reason: failed } as R;
      if (!headed) return { ok: false, status: "layout_changed", reason: "the file is empty" } as R;
      if (!rows) return { ok: false, status: "layout_changed", reason: `no ${NFDH_COMMODITY} row (the stream looks for ${NFDH_LINE_NEEDLE})` } as R;
      return finish(sums, periods);
    },
    checks: () => checks,
  };
}

/**
 * The monthly file's parser: Australia's 553.20 imports per origin and month, FOB, in Australian dollars. `firstMonth`: the
 * month the published months must start with — the file's own (NFDH_MONTHLY_FROM, the default) but for the tests' trimmed
 * capture, which keeps later months only and says so; null only in the unit tests of the other checks, on a few lines.
 */
export function nfdhMonthlyParser(opts: ParseOptions & { firstMonth?: Period | null } = {}): NfdhParser<ParseResult> {
  const first = opts.firstMonth === undefined ? NFDH_MONTHLY_FROM : opts.firstMonth;
  return nfdhParser<ParseResult>("monthly", (sums, periods) => {
    const published = [...periods].sort();
    if (first !== null && published[0] !== first) return { ok: false, status: "layout_changed", reason: `published months start with ${published[0]}, not ${first}: the file has lost months, or changed` };
    for (let k = 1; k < published.length; k++) {
      if (published[k] !== addMonths(published[k - 1], 1)) return { ok: false, status: "layout_changed", reason: `published months have a gap: ${published[k - 1]} → ${published[k]}` };
    }
    const cells: ImportCell[] = [];
    for (const [key, v] of sums) {
      const [partner, period] = key.split("|");
      const value = cents(v);
      if (value > 0) cells.push(opts.kg ? { partner, period, value, kg: null } : { partner, period, value });
    }
    cells.sort((a, b) => a.period.localeCompare(b.period) || a.partner.localeCompare(b.partner));
    return { ok: true, cells, published };
  });
}

/** The quarterly file's parser: Australia's 553.20 imports per origin and calendar quarter, FOB, in Australian dollars. */
export function nfdhQuarterlyParser(): NfdhParser<QtrParseResult> {
  return nfdhParser<QtrParseResult>("quarterly", (sums, periods) => {
    const published = [...periods].sort();
    for (let k = 1; k < published.length; k++) {
      if (published[k] !== nextQuarter(published[k - 1])) return { ok: false, status: "layout_changed", reason: `published quarters have a gap: ${published[k - 1]} → ${published[k]}` };
    }
    const cells: ImportQtrCell[] = [];
    for (const [key, v] of sums) {
      const [partner, quarter] = key.split("|");
      const value = cents(v);
      if (value > 0) cells.push({ partner, quarter, value });
    }
    cells.sort((a, b) => a.quarter.localeCompare(b.quarter) || a.partner.localeCompare(b.partner));
    return { ok: true, cells, published };
  });
}

/** A whole file's text through a parser — the tests' and the fixture's way in; the refresh streams instead (importNfdh.ts). */
export function parseNfdhText<R>(text: string, parser: NfdhParser<R>): R {
  const lines = text.split("\n");
  const first = lines.shift() ?? "";
  if (first.length) parser.header(first);
  for (const l of lines) if (l.length) parser.line(l);
  return parser.done();
}

/* ── Australia: the total check against the ABS's own API ──────────── */

/**
 * The ABS's Data API (keyless — its user guide says keys "have been removed",
 * 29 Nov 2024; beta, availability "not guaranteed"): SITC group 553's imports
 * (MERCH_IMP), every country of origin and the total (the wildcard is
 * COUNTRY_ORIGIN; STATE_DEST TOT is all states), monthly from Jul 2005, in A$
 * thousands, as labelled CSV. One call, made only when an NFDH file is read
 * (a new entry, or forced). A cross-check only: nothing from it is shown or
 * stored, but in the run's note. Its answer of 20 Oct 2026: 15,594 rows, 180
 * codes (TOT and RKOR among them), Jul 2005 to Aug 2026, ~3.9 MB.
 */
export const ABS_MERCH_IMP_URL = "https://data.api.abs.gov.au/rest/data/ABS,MERCH_IMP,1.0.0/553..TOT.M?startPeriod=2005-07&format=csvfilewithlabels";

/**
 * The band (importRules.ABS_TOTAL_BAND, [0.99, 1.01]): an NFDH file's SITC 553
 * FOB sum against the API's total, every month (every quarter against its
 * three months). THE QUARTERLY FILE DOES NOT FIT IT: five of its 60 quarters
 * read 0.9890–0.9895 (importRules.AU_QUARTERS_OUTSIDE), so a read of it is
 * refused (layout_changed) and its history is not shown
 * (importRules.AU_QUARTERS_SHIPPED); whether a band of its own fits a file
 * frozen since 2022 against an API revised since is the owner's call (spec
 * §6.3: "stop and report; don't widen silently").
 */
export { ABS_TOTAL_BAND };

/** The API's SITC 553 totals and Korea's, by month, in Australian dollars. */
export type AbsTotals = { ok: true; total: Map<Period, number>; korea: Map<Period, number> } | { ok: false; reason: string };

/** The ABS API's labelled CSV → the total's and Korea's month by month, in A$ (thousands × 1,000); anything but SITC 553, all states, monthly, A$ thousands is refused. */
export function parseAbsMerchImp(text: string): AbsTotals {
  const lines = text.replace(/^﻿/, "").split("\n").map((l) => l.replace(/\r$/, "")).filter((l) => l.length);
  const head = lines.length ? csvFields(lines[0]) : null;
  const need = ["COMMODITY_SITC", "COUNTRY_ORIGIN", "STATE_DEST", "FREQ", "TIME_PERIOD", "OBS_VALUE", "UNIT_MEASURE", "UNIT_MULT"] as const;
  if (!head) return { ok: false, reason: "the ABS API's answer is empty or not CSV" };
  const at = Object.fromEntries(need.map((n) => [n, head.indexOf(n)])) as Record<(typeof need)[number], number>;
  const missing = need.filter((n) => at[n] < 0);
  if (missing.length) return { ok: false, reason: `the ABS API's answer has no ${missing.join(", ")} column` };
  const total = new Map<Period, number>();
  const korea = new Map<Period, number>();
  for (const l of lines.slice(1)) {
    const r = csvFields(l);
    if (!r || r.length !== head.length) return { ok: false, reason: `an ABS API line is not ${head.length} CSV fields: ${l.slice(0, 120)}` };
    if (r[at.COMMODITY_SITC] !== NFDH_GROUP || r[at.STATE_DEST] !== "TOT" || r[at.FREQ] !== "M") return { ok: false, reason: `the ABS API answered for ${r[at.COMMODITY_SITC]}/${r[at.STATE_DEST]}/${r[at.FREQ]}, not SITC ${NFDH_GROUP}, all states, monthly` };
    if (r[at.UNIT_MEASURE] !== "AUD" || r[at.UNIT_MULT] !== "3") return { ok: false, reason: `the ABS API's unit is ${r[at.UNIT_MEASURE]} × 10^${r[at.UNIT_MULT]}, not A$ thousands` };
    const code = r[at.COUNTRY_ORIGIN];
    if (code !== "TOT" && code !== NFDH_KOREA) continue;
    const period = r[at.TIME_PERIOD];
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return { ok: false, reason: `the ABS API's period "${period}" is not a month` };
    const v = r[at.OBS_VALUE];
    if (v === "") continue;
    if (!/^\d+(\.\d+)?$/.test(v)) return { ok: false, reason: `the ABS API's value for ${code} ${period} is "${v}"` };
    (code === "TOT" ? total : korea).set(period, Number(v) * 1000);
  }
  if (!total.size) return { ok: false, reason: "the ABS API's answer has no total (TOT) row" };
  return { ok: true, total, korea };
}

const QUARTER_MONTHS = (q: string): Period[] => {
  const y = Number(q.slice(0, 4));
  const n = Number(q.slice(6));
  return [1, 2, 3].map((k) => makePeriod(y, 3 * (n - 1) + k));
};

/**
 * GUARD: an NFDH file's SITC 553 FOB sums, period by period, against the ABS
 * API's totals (each quarter against its three months) — every one inside
 * ABS_TOTAL_BAND, or the file is not banked (layout_changed: a month the API
 * lacks, or one outside the band). A quarter none of whose three months the
 * API holds is named in the note as not checked; a file of which no period
 * could be checked is refused. Korea's own ratio is logged, never a gate
 * (later ABS revisions can move one country by a few per cent, which the
 * total cannot see; the board shows the file as published). The note — for
 * the run row — names the exact duplicates dropped, the ratio's range with
 * its periods, and Korea's.
 */
export function nfdhTotalCheck(kind: "monthly" | "quarterly", checks: NfdhChecks, abs: Extract<AbsTotals, { ok: true }>): { ok: true; note: string } | { ok: false; reason: string } {
  const [lo, hi] = ABS_TOTAL_BAND;
  const apiOf = (m: Map<Period, number>, p: string): number | null => {
    if (kind === "monthly") return m.get(p) ?? null;
    const ms = QUARTER_MONTHS(p);
    return ms.every((x) => m.has(x)) ? ms.reduce((a, x) => a + m.get(x)!, 0) : null;
  };
  const r4 = (x: number) => x.toFixed(4);
  const periods = [...checks.group.keys()].sort();
  const lacking: string[] = [];
  const outside: string[] = [];
  let min: [number, string] | null = null;
  let max: [number, string] | null = null;
  for (const p of periods) {
    const api = apiOf(abs.total, p);
    if (api == null || api <= 0) {
      lacking.push(p);
      continue;
    }
    const ratio = checks.group.get(p)! / api;
    if (!min || ratio < min[0]) min = [ratio, p];
    if (!max || ratio > max[0]) max = [ratio, p];
    if (ratio < lo || ratio > hi) outside.push(`${p} ${r4(ratio)}`);
  }
  const what = `SITC ${NFDH_GROUP} FOB against the ABS API's total`;
  if (kind === "monthly" && lacking.length) return { ok: false, reason: `the ABS API has no SITC ${NFDH_GROUP} total for ${lacking.join(", ")}, so the file's total cannot be checked` };
  if (!min || !max) return { ok: false, reason: `no ${kind === "monthly" ? "month" : "quarter"} of the file has an ABS API total to check it against` };
  const dupes = [...checks.dupes.entries()].sort(([a], [b]) => a.localeCompare(b));
  const dupeNote = dupes.length
    ? `exact duplicate lines dropped: ${dupes.map(([p, d]) => `${p} ${d.group} (${d.item} of ${NFDH_COMMODITY})`).join(", ")}`
    : "no exact duplicate line";
  const checked = periods.length - lacking.length;
  const unit = kind === "monthly" ? "months" : "quarters";
  // A failure says what a maintainer needs to judge it: which periods, how many of how many, the whole range, the duplicates.
  if (outside.length)
    return {
      ok: false,
      reason: `${what} is outside [${lo}, ${hi}]: ${outside.slice(0, 8).join(", ")}${outside.length > 8 ? ` and ${outside.length - 8} more` : ""} (${outside.length} of ${checked} ${unit}; all ${r4(min[0])} (${min[1]}) to ${r4(max[0])} (${max[1]})); ${dupeNote}`,
    };
  let kmin: [number, string] | null = null;
  let kmax: [number, string] | null = null;
  for (const p of periods) {
    const api = apiOf(abs.korea, p);
    const mine = checks.korea.get(p);
    if (api == null || api <= 0 || mine == null) continue;
    const ratio = mine / api;
    if (!kmin || ratio < kmin[0]) kmin = [ratio, p];
    if (!kmax || ratio > kmax[0]) kmax = [ratio, p];
  }
  const korea = kmin && kmax ? `; Korea's ${r4(kmin[0])} (${kmin[1]}) to ${r4(kmax[0])} (${kmax[1]}), logged only` : "";
  const unchecked = lacking.length ? `; not checked, no API months: ${lacking.join(", ")}` : "";
  return {
    ok: true,
    note: `${dupeNote}; ${what}: ${r4(min[0])} (${min[1]}) to ${r4(max[0])} (${max[1]}) over ${checked} ${kind === "monthly" ? unit : `${unit}, each against its three months`}${unchecked}${korea}`,
  };
}
