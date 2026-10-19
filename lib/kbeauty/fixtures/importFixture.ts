import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { nfdhMonthlyParser, nfdhQuarterlyParser, parseCensusHs10, parseCensusJson, parseComextCsv, parseEstatCsv, parseNfdhText, withCensusKg } from "../importSource";
import type { ImportObs, ImportQtrObs } from "../importShare";

/**
 * The import-share view's FIXTURE — real public files, captured, never made
 * up. Used by the tests (the parsers and the plan's headlines) and, in local
 * development only, by /api/kbeauty/imports while the tables do not exist, so
 * the view can be built and checked before the SQL and the backfill have run.
 *
 * WHAT IS IN lib/kbeauty/__tests__/fixtures/imports (gzipped, byte-for-byte
 * lines of the originals):
 *
 *  · estat-YYYY-section6.trim.csv.gz, 2015-2026 — Japan's Ministry of Finance
 *    "Commodity by Country (Import) Section VI Chapter 28-38" file for each
 *    year, as served by e-Stat (file-download?statInfId=…&fileKind=1). Kept:
 *    the header, the first 20 data rows (other headings, so the parser's
 *    published-month rule sees more than 3304) and every row under 3304.
 *    Nothing else is changed. 2015-2016 spell April "Apl", 2017 on "Apr";
 *    2026 is "Jan-Jul: Detailed, Aug: 9-digit Provisional" (Sep-Dec zero).
 *    Originals downloaded 2026-10-06 (the research pass) and, for 2026,
 *    re-downloaded 2026-10-07 through the listing → statInfId 000040507878
 *    path and found byte-identical. sha256 of the full originals:
 *      2015 fd69d48f…2c7df4  2016 af26cad2…b202b0  2017 4a871117…db22f9  2018 8a96908e…388b9e
 *      2019 ada39620…3c2582  2020 f1d7aef8…388233  2021 e2dd27f8…021235  2022 c64d1b4d…4dfb63
 *      2023 3d588f94…bed7bc  2024 f5bf60b5…73a7c5  2025 ae84636a…9f1863  2026 5cc55439…043083
 *  · comext-ds045409-eu27-3304.csv.gz — ONE Eurostat Comext SDMX answer,
 *    whole: DS-045409, M.EU27_2020..3304.1.VALUE_IN_EUROS, startPeriod
 *    2021-01, format SDMX-CSV, read 2026-10-07 (LAST UPDATE 15/09/26
 *    11:00:00; 10,774 rows, 240 partner codes, Jan 2021-Jul 2026). sha256
 *    125b6fee…646733. The answer to the value-only call (comextUrl() without
 *    weight), which the refresh makes until the store has its kg column.
 *  · comext-ds045409-eu27-3304-qty.csv.gz — the same release with weight:
 *    M.EU27_2020..3304.1.QUANTITY_IN_100KG+VALUE_IN_EUROS, startPeriod
 *    2021-01, SDMX-CSV, read 2026-10-15 (LAST UPDATE 15/09/26 11:00:00;
 *    21,548 rows: the 10,774 value rows above, line for line, and a quantity
 *    row for each). comextUrl(…, { kg: true }) names the two indicators the
 *    other way round; the answer is the same series. sha256 3ffd4039…0c7155.
 *  · estat-list-2026.articles.html / estat-list-2015.articles.html — the
 *    Section V-VII entries of e-Stat's file listing for 2026 (read 2026-10-07,
 *    no month parameter) and 2015 (2026-10-06), for the listing parser.
 *  · census-YYYY-3304.json.gz, 2010-2026 — the Census Bureau API's answer to
 *    importSource.censusUrl(YYYY, key) — get=CTY_CODE,CTY_NAME,GEN_CIF_MO,
 *    I_COMMODITY=3304, COMM_LVL=HS4, SUMMARY_LVL=DET,
 *    time=from YYYY-01 to YYYY-12, key=REDACTED — whole, as served, read
 *    2026-10-12 (2026: Jan-Aug published). The key is in the URL only, never
 *    in an answer: none of these files carries it (checked byte for byte).
 *    19,293 rows; every month's countries add up to its total to the dollar.
 *    sha256 of the answers:
 *      2010 a1dcb359…750d50ef  2011 c7b44fb0…23b87d8d  2012 add2a806…3b2e8174  2013 c015abee…1579eb2e
 *      2014 eaad1a9d…822c7f1e  2015 a9ea87e5…2ce21223  2016 aee94ca1…cf321466  2017 8dcc8699…3392617c
 *      2018 5a962213…2907f379  2019 391693d1…ce15aa25  2020 25d8713b…fa178233  2021 9eab9af0…923e6501
 *      2022 cb4aa566…6d863506  2023 57d04a33…ce59ce00  2024 a7a4d251…cfbee59c  2025 1cf097a6…551d7111
 *      2026 5863922a…c790bd63
 *  · census-hs10-YYYY.json.gz, 2024-2026 — the API's answer to
 *    importSource.censusHs10Url(YYYY, key) — get=CTY_CODE,GEN_CIF_MO,
 *    GEN_QY1_MO,UNIT_QY1,I_COMMODITY, I_COMMODITY=3304*, COMM_LVL=HS10,
 *    SUMMARY_LVL=DET, key=REDACTED — whole, as served, read 2026-10-16
 *    (I_COMMODITY echoed twice; every line KG; 2026: Jan-Aug). In every
 *    country-month the HS10 CIF values add up to the HS4 answers above to the
 *    dollar, and the countries' kilograms to the total's. Checked byte for
 *    byte for the key, as above. 10,052 rows. sha256 of the answers:
 *      2024 678c0a3b…5b412a7b  2025 eab2a781…fa0699a  2026 fdce9513…aa49a4e
 *    The US years 2020-2023 have no HS10 answer here, so in the fixture they
 *    have no weight (the bank, backfilled, has it from Jan 2020).
 *  · nfdh-imports-monthly.trim.csv.gz — the ABS's monthly import file as the
 *    National Freight Data Hub serves it (imports.csv.zip → imports.csv, the
 *    entry of 2026-07-07, CRC-32 694dba38, 4,378,257,337 bytes, Jul 2020 –
 *    Apr 2026; ZIP sha256 10afb645…b3f3a9ef), read 2026-10-19. Kept: the
 *    header, the first 20 data rows (other goods, so the parser sees more than
 *    553.20) and every SITC 55320 row of Jan 2024 – Apr 2026 (31,459 rows),
 *    byte for byte, CRLF line ends kept; nothing else is changed.
 *  · nfdh-imports-quarterly.trim.csv.gz — the quarterly history the same way
 *    (imports_qtrs_july_2005_June_2020.zip → qtr_imports.csv, the entry of
 *    2022-09-15, CRC-32 07fccb51; ZIP sha256 1dd2d5c4…2dfa76): the header, the
 *    first 20 data rows and every 55320 row of 2019 Q1 – 2020 Q2 (10,105
 *    rows). Between them the fixture has no month of Jul 2020 – Dec 2023, so
 *    its Australian block draws 2024 and 2025 only (2019 too, from the
 *    quarters, where the fold is given them: importRules.AU_QUARTERS_SHIPPED);
 *    the full files give every year from 2021 (from 2006 with the quarters).
 *  · abs-merch-imp-553.trim.csv.gz — the ABS Data API's answer to
 *    importSource.ABS_MERCH_IMP_URL (MERCH_IMP, SITC 553, every country of
 *    origin, all states, monthly, A$ thousands, labelled CSV), read
 *    2026-10-20: 15,594 rows, Jul 2005 – Aug 2026, sha256 5b90e7fb…123a8208.
 *    Kept: the header and the total's (TOT) and Korea's (RKOR) rows (254
 *    each), byte for byte, CRLF kept — what the total check reads.
 *
 * Reuse: e-Stat under the Government of Japan Standard Terms of Use (2.0);
 * Eurostat © European Union, reuse authorised with acknowledgement; the
 * Census Bureau's data are public, used under its API terms — "This product
 * uses the Census Bureau Data API but is not endorsed or certified by the
 * Census Bureau."; the ABS's, as republished by the National Freight Data
 * Hub, under CC BY 3.0 AU (importRules.NFDH_ATTRIBUTION); the ABS Data
 * API's, under CC BY 4.0 (the ABS website's licence).
 */

export const IMPORT_FIXTURE_DIR = path.join("lib", "kbeauty", "__tests__", "fixtures", "imports");

export const IMPORT_FIXTURE_YEARS = [2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026] as const;

export function readImportFixture(name: string, root = process.cwd()): string {
  const buf = fs.readFileSync(path.join(root, IMPORT_FIXTURE_DIR, name));
  return name.endsWith(".gz") ? zlib.gunzipSync(buf).toString("utf8") : buf.toString("utf8");
}

export const estatFixtureName = (year: number) => `estat-${year}-section6.trim.csv.gz`;
export const COMEXT_FIXTURE = "comext-ds045409-eu27-3304.csv.gz";
/** The two-indicator answer (value and weight) of the same release. */
export const COMEXT_QTY_FIXTURE = "comext-ds045409-eu27-3304-qty.csv.gz";
export const CENSUS_FIXTURE_YEARS = [2010, 2011, 2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026] as const;
export const censusFixtureName = (year: number) => `census-${year}-3304.json.gz`;
export const CENSUS_HS10_FIXTURE_YEARS = [2024, 2025, 2026] as const;
export const censusHs10FixtureName = (year: number) => `census-hs10-${year}.json.gz`;
export const NFDH_MONTHLY_FIXTURE = "nfdh-imports-monthly.trim.csv.gz";
export const NFDH_QUARTERLY_FIXTURE = "nfdh-imports-quarterly.trim.csv.gz";
/** The ABS Data API's SITC 553 answer (importSource.ABS_MERCH_IMP_URL), its total and Korea's rows: the total check's other side. */
export const ABS_MERCH_IMP_FIXTURE = "abs-merch-imp-553.trim.csv.gz";

/** The monthly fixture's first month: it keeps Jan 2024 – Apr 2026 only, so the parser's start check (NFDH_MONTHLY_FROM, Jul 2020) is given this instead. */
export const NFDH_MONTHLY_FIXTURE_FROM = "2024-01";

/** Australia's monthly fixture through the REAL parser, with weight asked for (none: every kg null), as the bank would hold it. Throws if the parser refuses it. */
export function nfdhFixtureRows(root = process.cwd()): ImportObs[] {
  const parsed = parseNfdhText(readImportFixture(NFDH_MONTHLY_FIXTURE, root), nfdhMonthlyParser({ kg: true, firstMonth: NFDH_MONTHLY_FIXTURE_FROM }));
  if (!parsed.ok) throw new Error(`nfdh monthly fixture: ${parsed.reason}`);
  return parsed.cells.map((c) => ({ reporter: "AU", ...c }));
}

/** Australia's quarterly fixture through the REAL parser, as kb_import_qtr would hold it. */
export function nfdhFixtureQuarters(root = process.cwd()): ImportQtrObs[] {
  const parsed = parseNfdhText(readImportFixture(NFDH_QUARTERLY_FIXTURE, root), nfdhQuarterlyParser());
  if (!parsed.ok) throw new Error(`nfdh quarterly fixture: ${parsed.reason}`);
  return parsed.cells.map((c) => ({ reporter: "AU", ...c }));
}

/**
 * The US answers through the REAL parsers, as the bank would hold them — each
 * HS4 year with its weight from the HS10 answer where one is captured
 * (importSource.withCensusKg's check included), else none. Throws if a parser
 * refuses one, or a month fails the check.
 */
export function censusFixtureRows(root = process.cwd()): ImportObs[] {
  const rows: ImportObs[] = [];
  for (const y of CENSUS_FIXTURE_YEARS) {
    const parsed = parseCensusJson(readImportFixture(censusFixtureName(y), root), y);
    if (!parsed.ok) throw new Error(`census fixture ${y}: ${parsed.reason}`);
    const hs10 = (CENSUS_HS10_FIXTURE_YEARS as readonly number[]).includes(y) ? parseCensusHs10(readImportFixture(censusHs10FixtureName(y), root), y) : null;
    if (hs10 && !hs10.ok) throw new Error(`census HS10 fixture ${y}: ${hs10.reason}`);
    const merged = withCensusKg(parsed.cells, parsed.published, hs10 ? hs10.weights : null);
    const gaps = [...merged.unmatched, ...merged.unsummed, ...merged.missing, ...merged.zeroKg];
    if (gaps.length) throw new Error(`census HS10 fixture ${y}: no weight for ${gaps.join(", ")}`);
    for (const c of merged.cells) rows.push({ reporter: "US", ...c });
  }
  return rows;
}

/** Every monthly fixture file through the REAL parsers, with weight, as the bank would hold it — Japan, the EU-27, the US, then Australia (its quarters: nfdhFixtureQuarters). Throws if a parser refuses one. */
export function importFixtureRows(root = process.cwd()): ImportObs[] {
  const rows: ImportObs[] = [];
  for (const y of IMPORT_FIXTURE_YEARS) {
    const parsed = parseEstatCsv(readImportFixture(estatFixtureName(y), root), y, { kg: true });
    if (!parsed.ok) throw new Error(`estat fixture ${y}: ${parsed.reason}`);
    for (const c of parsed.cells) rows.push({ reporter: "JP", ...c });
  }
  const eu = parseComextCsv(readImportFixture(COMEXT_QTY_FIXTURE, root), { kg: true });
  if (!eu.ok) throw new Error(`comext fixture: ${eu.reason}`);
  for (const c of eu.cells) rows.push({ reporter: "EU27", ...c });
  rows.push(...censusFixtureRows(root));
  rows.push(...nfdhFixtureRows(root));
  return rows;
}

/**
 * Whether /api/kbeauty/imports may serve the fixture: KB_IMPORTS_FIXTURE=1
 * AND a non-production runtime, so no environment variable on Vercel can put
 * a fixture on the public site in place of the bank.
 */
export function importsFixtureEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.KB_IMPORTS_FIXTURE === "1" && env.NODE_ENV !== "production" && env.VERCEL_ENV !== "production";
}

/**
 * Whether /api/kbeauty/imports may add the captured US answers to the stored
 * Japan and EU-27 rows while the store holds no US row — the preview that lets
 * the US block be checked in a local production build (`next start`) before
 * scripts/kbeauty-imports-us.sql and the US backfill have run, under its own
 * banner. KB_IMPORTS_US_FIXTURE=1 AND not on Vercel: Vercel sets VERCEL=1 in
 * every deployment, preview and production, at build and at run time, so no
 * environment variable there can put it on a public page. VERCEL_ENV and
 * VERCEL_URL are checked too, so one system variable missing is not enough to
 * let it through; and the flag is kept out of Vercel's project environment.
 * Once a US row is stored the route ignores the flag.
 */
export function importsUsFixtureEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.KB_IMPORTS_US_FIXTURE === "1" && !env.VERCEL && !env.VERCEL_ENV && !env.VERCEL_URL;
}
