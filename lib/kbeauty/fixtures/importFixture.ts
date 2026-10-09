import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { parseComextCsv, parseEstatCsv } from "../importSource";
import type { ImportObs } from "../importShare";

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
 *    125b6fee…646733.
 *  · estat-list-2026.articles.html / estat-list-2015.articles.html — the
 *    Section V-VII entries of e-Stat's file listing for 2026 (read 2026-10-07,
 *    no month parameter) and 2015 (2026-10-06), for the listing parser.
 *
 * Reuse: e-Stat under the Government of Japan Standard Terms of Use (2.0);
 * Eurostat © European Union, reuse authorised with acknowledgement.
 */

export const IMPORT_FIXTURE_DIR = path.join("lib", "kbeauty", "__tests__", "fixtures", "imports");

export const IMPORT_FIXTURE_YEARS = [2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026] as const;

export function readImportFixture(name: string, root = process.cwd()): string {
  const buf = fs.readFileSync(path.join(root, IMPORT_FIXTURE_DIR, name));
  return name.endsWith(".gz") ? zlib.gunzipSync(buf).toString("utf8") : buf.toString("utf8");
}

export const estatFixtureName = (year: number) => `estat-${year}-section6.trim.csv.gz`;
export const COMEXT_FIXTURE = "comext-ds045409-eu27-3304.csv.gz";

/** Every fixture file through the REAL parsers, as the bank would hold it. Throws if a parser refuses one. */
export function importFixtureRows(root = process.cwd()): ImportObs[] {
  const rows: ImportObs[] = [];
  for (const y of IMPORT_FIXTURE_YEARS) {
    const parsed = parseEstatCsv(readImportFixture(estatFixtureName(y), root), y);
    if (!parsed.ok) throw new Error(`estat fixture ${y}: ${parsed.reason}`);
    for (const c of parsed.cells) rows.push({ reporter: "JP", ...c });
  }
  const eu = parseComextCsv(readImportFixture(COMEXT_FIXTURE, root));
  if (!eu.ok) throw new Error(`comext fixture: ${eu.reason}`);
  for (const c of eu.cells) rows.push({ reporter: "EU27", ...c });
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
