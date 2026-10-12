import { CENSUS_KOREA, CENSUS_SUM_TOLERANCE, COMEXT_EXTRA, COMEXT_SUM_TOLERANCE, COMEXT_UK_SPLIT, censusKind, comextBanked } from "./importCodes";
import { makePeriod, type Period } from "./tradePeriods";

/**
 * The three sources of the import-share view, and their parsers. No scraping
 * of an interactive page: each is a public file or a public API answer. Japan
 * and the EU-27 are keyless; the US needs a free Census API key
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
 *    (imports), indicator VALUE_IN_EUROS, every partner, monthly.
 *  · US — the Census Bureau's international trade API, dataset
 *    timeseries/intltrade/imports/hs, one call per calendar year: HS4 3304,
 *    general imports at CIF value (GEN_CIF_MO), every country of origin and
 *    the total (SUMMARY_LVL=DET), monthly from Jan 2010.
 *
 * WHAT A PARSER RETURNS. The 3304 value per origin and month, for the months
 * the file says are PUBLISHED, in the importer's own currency (yen; euros;
 * dollars). Nothing else is kept: no quantities, no other heading.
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

export type ImportReporter = "JP" | "EU27" | "US";
export type ImportSourceId = "estat" | "comext" | "census";

/** One origin's HS 3304 imports in one month, in the importer's currency. */
export interface ImportCell {
  partner: string;
  period: Period;
  value: number;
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
 */
export function parseEstatCsv(csvText: string, year: number): ParseResult {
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
  const sectionTotal = new Array<number>(13).fill(0);
  const sums = new Map<string, number[]>();
  for (let n = 1; n < lines.length; n++) {
    const r = cells(lines[n]);
    if (r.length < head.length) return { ok: false, status: "layout_changed", reason: `line ${n + 1} has ${r.length} fields, the header ${head.length}` };
    if (r[iExp] !== "2") return { ok: false, status: "layout_changed", reason: `line ${n + 1} is not an import row (Exp or Imp = ${r[iExp]})` };
    if (Number(r[iYear]) !== year) return { ok: false, status: "layout_changed", reason: `line ${n + 1} is for ${r[iYear]}, not ${year}` };
    const hs = r[iHs].replace(/'/g, "");
    const country = r[iCountry];
    let row: number[] | null = null;
    if (hs.startsWith(ESTAT_HS_PREFIX)) {
      row = sums.get(country) ?? new Array<number>(13).fill(0);
      sums.set(country, row);
    }
    for (let m = 1; m <= 12; m++) {
      const raw = r[monthCol.get(m)!];
      const v = raw === "" ? 0 : Number(raw);
      if (!Number.isFinite(v) || v < 0) return { ok: false, status: "layout_changed", reason: `line ${n + 1}: value "${raw}" is not a non-negative number` };
      sectionTotal[m] += v;
      if (row) row[m] += v;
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
      const v = row[Number(p.slice(5))];
      if (v > 0) out.push({ partner, period: p, value: v * ESTAT_VALUE_UNIT });
    }
  }
  if (published.length && !out.length) return { ok: false, status: "layout_changed", reason: `no ${ESTAT_HS_PREFIX} line in a file with ${published.length} published months` };
  return { ok: true, cells: out, published };
}

/* ── EU-27: Comext SDMX ─────────────────────────────────────────────── */

/** The like-for-like start of the EU series (EU27_2020 from the first month after the Brexit transition), and of the one call. */
export const COMEXT_FROM: Period = "2021-01";

export function comextUrl(startPeriod: Period = COMEXT_FROM): string {
  return `https://ec.europa.eu/eurostat/api/comext/dissemination/sdmx/2.1/data/DS-045409/M.EU27_2020..3304.1.VALUE_IN_EUROS?startPeriod=${startPeriod}&format=SDMX-CSV`;
}

const COMEXT_HEADER = ["DATAFLOW", "LAST UPDATE", "freq", "reporter", "partner", "product", "flow", "indicators", "TIME_PERIOD", "OBS_VALUE"];

/**
 * Parse the Comext answer (SDMX-CSV 1.0). Keeps extra-EU partners only
 * (importCodes.comextBanked): the aggregate EXT_EU27_2020, every non-member
 * origin and the extra-EU special codes. A month is PUBLISHED when its
 * EXT_EU27_2020 value is positive; for each, the banked parts must add up to
 * it within COMEXT_SUM_TOLERANCE.
 */
export function parseComextCsv(csvText: string): ParseResult & { lastUpdate?: string } {
  const lines = csvText.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.length > 0);
  if (!lines.length) return { ok: false, status: "layout_changed", reason: "the answer is empty" };
  const head = cells(lines[0]);
  if (head.join(",") !== COMEXT_HEADER.join(",")) return { ok: false, status: "layout_changed", reason: `unexpected header: ${head.join(",")}` };
  const out: ImportCell[] = [];
  const ext = new Map<Period, number>();
  const parts = new Map<Period, number>();
  let lastUpdate: string | undefined;
  for (let n = 1; n < lines.length; n++) {
    const r = cells(lines[n]);
    if (r.length !== COMEXT_HEADER.length) return { ok: false, status: "layout_changed", reason: `line ${n + 1} has ${r.length} fields` };
    const [, upd, freq, reporter, partner, product, flow, indicator, period, raw] = r;
    if (freq !== "M" || reporter !== "EU27_2020" || product !== "3304" || flow !== "1" || indicator !== "VALUE_IN_EUROS") {
      return { ok: false, status: "layout_changed", reason: `line ${n + 1} is not EU27_2020 monthly 3304 imports in euros: ${r.slice(2, 8).join(",")}` };
    }
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return { ok: false, status: "layout_changed", reason: `line ${n + 1}: period "${period}"` };
    const v = raw === "" ? 0 : Number(raw);
    if (!Number.isFinite(v) || v < 0) return { ok: false, status: "layout_changed", reason: `line ${n + 1}: value "${raw}" is not a non-negative number` };
    lastUpdate ??= upd;
    if (COMEXT_UK_SPLIT.has(partner) && v > 0) {
      return { ok: false, status: "layout_changed", reason: `${partner} appears (${period}): the UK's split codes overlap GB, so the ranks would need a declared rule first` };
    }
    if (!comextBanked(partner)) continue;
    if (partner === COMEXT_EXTRA) ext.set(period, v);
    else parts.set(period, (parts.get(period) ?? 0) + v);
    if (v > 0) out.push({ partner, period, value: v });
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
  return { ok: true, cells: out.filter((c) => kept.has(c.period)), published, lastUpdate };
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

