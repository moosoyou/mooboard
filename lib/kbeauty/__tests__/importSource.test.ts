import { describe, expect, it } from "vitest";
import {
  CENSUS_FIXTURE_YEARS,
  CENSUS_HS10_FIXTURE_YEARS,
  COMEXT_FIXTURE,
  COMEXT_QTY_FIXTURE,
  censusFixtureName,
  censusHs10FixtureName,
  estatFixtureName,
  IMPORT_FIXTURE_YEARS,
  importsFixtureEnabled,
  importsUsFixtureEnabled,
  readImportFixture,
} from "../fixtures/importFixture";
import { CENSUS_COUNTRIES, CENSUS_KOREA, CENSUS_TOTAL, COMEXT_EXTRA, EU27_MEMBERS, MOF_COUNTRIES, MOF_KOREA, MOF_SPECIAL, censusKind, censusName, comextBanked, comextKind, comextName, mofName } from "../importCodes";
import { US_KG_FROM } from "../importRules";
import {
  CENSUS_HEADER,
  CENSUS_HS10_COLUMNS,
  ESTAT_TITLE,
  censusHs10Url,
  censusKeyRefused,
  censusQueryRefused,
  censusUrl,
  comextUrl,
  estatFileUrl,
  estatListingUrl,
  parseCensusHs10,
  parseCensusJson,
  parseComextCsv,
  parseEstatCsv,
  parseEstatListing,
  pickEstatFile,
  redactKey,
  withCensusKg,
  type ImportCell,
} from "../importSource";

/**
 * The import-share sources against the REAL public files captured under
 * lib/kbeauty/__tests__/fixtures/imports (lib/kbeauty/fixtures/importFixture.ts
 * says what each is): the e-Stat layouts of 2015, 2016 and 2026, the listing
 * pages, one whole Comext SDMX answer, and the Census API's answers for every
 * year 2010-2026.
 */

const estat = (y: number) => readImportFixture(estatFixtureName(y));

/** An independent read of one origin's 3304 total in one month — plain string work, not the parser. */
function rawSum(csv: string, country: string, monthCol: string): number {
  const lines = csv.split("\n").filter(Boolean);
  const head = lines[0].split(",");
  const i = head.indexOf(monthCol);
  let s = 0;
  for (const l of lines.slice(1)) {
    const r = l.split(",");
    if (r[2].startsWith("'3304") && r[3] === country) s += Number(r[i]);
  }
  return s;
}

describe("e-Stat files (Japan, Section VI Chapter 28-38, imports)", () => {
  it("reads the 2015 and 2016 layout, where April is spelt Apl", () => {
    for (const y of [2015, 2016]) {
      const csv = estat(y);
      expect(csv.split("\n")[0]).toContain("Value-Apl");
      expect(csv.split("\n")[0]).not.toContain("Value-Apr");
      const p = parseEstatCsv(csv, y);
      expect(p.ok, String(y)).toBe(true);
      if (!p.ok) continue;
      expect(p.published).toEqual(Array.from({ length: 12 }, (_, k) => `${y}-${String(k + 1).padStart(2, "0")}`));
      // April is read from the "Apl" column, in yen (the file is in thousands).
      const apr = p.cells.find((c) => c.partner === MOF_KOREA && c.period === `${y}-04`)!;
      expect(apr.value).toBe(rawSum(csv, MOF_KOREA, "Value-Apl") * 1000);
      expect(apr.value).toBeGreaterThan(0);
    }
  });

  it("reads the 2026 layout (Apr), and only the months published so far — Jan-Aug, Sep-Dec are zero in every row", () => {
    const csv = estat(2026);
    expect(csv.split("\n")[0]).toContain("Value-Apr");
    const p = parseEstatCsv(csv, 2026);
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.published).toEqual(["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08"]);
    expect(p.cells.some((c) => c.period >= "2026-09")).toBe(false);
    expect(p.cells.find((c) => c.partner === MOF_KOREA && c.period === "2026-08")!.value).toBe(rawSum(csv, MOF_KOREA, "Value-Aug") * 1000);
  });

  it("sums 3304 by prefix across the nine-digit lines, which were split differently over the years", () => {
    const codes = (y: number) => new Set(estat(y).split("\n").slice(1).map((l) => l.split(",")[2] ?? "").filter((h) => h.startsWith("'3304")));
    const c15 = codes(2015);
    const c26 = codes(2026);
    expect(c15.has("'330491010'") && c15.has("'330499011'")).toBe(true);
    expect(c26.has("'330491000'") && c26.has("'330499010'")).toBe(true);
    expect(c26.has("'330491010'")).toBe(false);
    // Every line counts: the parser's January total for Korea equals the raw sum over all its lines.
    for (const y of [2015, 2026]) {
      const p = parseEstatCsv(estat(y), y);
      if (!p.ok) throw new Error(p.reason);
      expect(p.cells.find((c) => c.partner === MOF_KOREA && c.period === `${y}-01`)!.value).toBe(rawSum(estat(y), MOF_KOREA, "Value-Jan") * 1000);
    }
  });

  it("parses every captured year, and names every origin with Japan Customs' own code list", () => {
    for (const y of IMPORT_FIXTURE_YEARS) {
      const p = parseEstatCsv(estat(y), y);
      expect(p.ok, String(y)).toBe(true);
      if (!p.ok) continue;
      for (const c of p.cells) expect(MOF_COUNTRIES[c.partner], `${y} ${c.partner}`).toBeDefined();
    }
    expect(Object.keys(MOF_COUNTRIES)).toHaveLength(235);
    expect(mofName("103")).toBe("Korea");
    expect(mofName("210")).toBe("France");
    expect(mofName("105")).toBe("China");
    expect(mofName("304")).toBe("US");
    expect(mofName("999")).toBe("country code 999");
    expect([...MOF_SPECIAL].map((c) => MOF_COUNTRIES[c])).toEqual(["For Order", "Unknown", "Bonded Manufacturing Warehouse,Integrated Hozei Area"]);
  });

  it("counts a month as published from the section total, not from 3304", () => {
    // A file where only another heading has a value in March: March is published, with no 3304 cell.
    const head = estat(2026).split("\n")[0];
    const cols = head.split(",");
    const row = (hs: string, country: string, vals: Record<string, number>) =>
      cols.map((c, i) => (i === 0 ? "2" : i === 1 ? "2026" : c === "HS" ? `'${hs}'` : c === "Country" ? country : c.startsWith("Value-") ? String(vals[c.slice(6)] ?? 0) : "0")).join(",");
    const csv = [head, row("330410000", "103", { Jan: 5, Feb: 6 }), row("280120000", "105", { Jan: 1, Feb: 1, Mar: 9 })].join("\n");
    const p = parseEstatCsv(csv, 2026);
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.published).toEqual(["2026-01", "2026-02", "2026-03"]);
    expect(p.cells).toEqual([
      { partner: "103", period: "2026-01", value: 5000 },
      { partner: "103", period: "2026-02", value: 6000 },
    ]);
  });

  it("answers layout_changed — never a guess — when the file is not the one it was written for", () => {
    const csv = estat(2026);
    const [head, ...rest] = csv.split("\n");
    const bad = (h: string, body = rest) => parseEstatCsv([h, ...body].join("\n"), 2026);
    expect(bad(head.replace("Value-Apr", "Value-April"))).toMatchObject({ ok: false, status: "layout_changed" });
    expect(bad(head.replace("Country", "Ctry"))).toMatchObject({ ok: false, status: "layout_changed" });
    expect(parseEstatCsv(csv, 2025)).toMatchObject({ ok: false, status: "layout_changed" });
    expect(bad(head, [rest[0].replace(/^2,/, "1,"), ...rest.slice(1)])).toMatchObject({ ok: false, status: "layout_changed" });
    const parts = rest[0].split(",");
    parts[parts.length - 1] = "n/a";
    expect(bad(head, [parts.join(","), ...rest.slice(1)])).toMatchObject({ ok: false, status: "layout_changed" });
    expect(parseEstatCsv("", 2026)).toMatchObject({ ok: false, status: "layout_changed" });
  });

  it("reads Windows line endings and a byte-order mark as the same file", () => {
    const csv = estat(2016);
    const a = parseEstatCsv(csv, 2016);
    const b = parseEstatCsv(`﻿${csv.replace(/\n/g, "\r\n")}`, 2016);
    expect(b).toEqual(a);
  });
});

describe("e-Stat listing", () => {
  it("finds this year's Section VI import file by its title, whatever the status words", () => {
    const entries = parseEstatListing(readImportFixture("estat-list-2026.articles.html"));
    expect(entries.map((e) => e.statInfId)).toEqual(["000040507877", "000040507878", "000040507879"]);
    const f = pickEstatFile(entries)!;
    expect(f).toEqual({
      statInfId: "000040507878",
      title: "Commodity by Country (Import Jan-Jul:Detailed,Aug:9-digit Provisional) Section VI Chapter 28-38",
      surveyMonth: "2026-08",
      updated: "2026-09-29",
    });
  });

  it("finds a closed year's file under its older title form (\"2015/12. … Jan-Dec:Fixed\")", () => {
    const f = pickEstatFile(parseEstatListing(readImportFixture("estat-list-2015.articles.html")))!;
    expect(f.title).toBe("2015/12. Commodity by Country (Import Jan-Dec:Fixed) Section VI Chapter 28-38");
    expect(f.surveyMonth).toBe("2015-12");
    expect(f.updated).toBe("2016-03-10");
    expect(f.statInfId).toMatch(/^\d{12}$/);
  });

  it("never takes Section V or VII, an export table, or nothing for something", () => {
    expect(ESTAT_TITLE.test("Commodity by Country (Import Jan-Jul:Detailed) Section VII Chapter 39-40")).toBe(false);
    expect(ESTAT_TITLE.test("Commodity by Country (Export Jan-Jul:Detailed) Section VI Chapter 28-38")).toBe(false);
    expect(pickEstatFile([])).toBeNull();
    expect(pickEstatFile(parseEstatListing("<html><body>No data</body></html>"))).toBeNull();
  });

  it("asks e-Stat for the year's listing with no month, and the file by its id", () => {
    const u = new URL(estatListingUrl(2026));
    expect(u.host).toBe("www.e-stat.go.jp");
    expect(u.searchParams.get("year")).toBe("20260");
    expect(u.searchParams.get("toukei")).toBe("00350300");
    expect(u.searchParams.has("month")).toBe(false);
    expect(estatFileUrl("000040507878")).toBe("https://www.e-stat.go.jp/en/stat-search/file-download?statInfId=000040507878&fileKind=1");
  });
});

describe("Comext (EU-27, DS-045409)", () => {
  const csv = readImportFixture(COMEXT_FIXTURE);

  it("is one call: EU27_2020 imports of 3304 in euros, every partner, from Jan 2021", () => {
    expect(comextUrl()).toBe(
      "https://ec.europa.eu/eurostat/api/comext/dissemination/sdmx/2.1/data/DS-045409/M.EU27_2020..3304.1.VALUE_IN_EUROS?startPeriod=2021-01&format=SDMX-CSV",
    );
  });

  it("keeps extra-EU partners only, every published month, and checks the parts add up to EXT_EU27_2020", () => {
    const p = parseComextCsv(csv);
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.published[0]).toBe("2021-01");
    expect(p.published[p.published.length - 1]).toBe("2026-07");
    expect(p.published).toHaveLength(67);
    expect(p.lastUpdate).toBe("15/09/26 11:00:00");
    const partners = new Set(p.cells.map((c) => c.partner));
    expect(partners.has(COMEXT_EXTRA)).toBe(true);
    for (const m of EU27_MEMBERS) expect(partners.has(m), m).toBe(false);
    expect(partners.has("INT_EU27_2020")).toBe(false);
    expect(partners.has("QV")).toBe(false);
    for (const k of ["KR", "CN", "US", "GB", "CH", "QA", "QW", "QZ", "XC", "XK", "XL", "XS"]) expect(partners.has(k), k).toBe(true);
  });

  it("ranks Qatar (QA) and never the special Q codes; members, aggregates and the UK's split codes are not origins", () => {
    expect(comextKind("QA")).toBe("origin");
    expect(comextName("QA")).toBe("Qatar");
    for (const q of ["QP", "QQ", "QR", "QS", "QU", "QV", "QW", "QX", "QY", "QZ", "XI", "XU"]) expect(comextKind(q), q).toBe("special");
    expect(comextKind("FR")).toBe("member");
    expect(comextKind("EXT_EU27_2020")).toBe("aggregate");
    expect(comextKind("XS")).toBe("origin");
    expect(comextBanked("QV")).toBe(false);
    expect(comextBanked("QW")).toBe(true);
    expect(comextBanked("FR")).toBe(false);
    expect(comextName("KR")).toBe("Korea");
    expect(comextName("US")).toBe("US");
    expect(comextName("GB")).toBe("UK");
    expect(comextName("HK")).toBe("Hong Kong");
    expect(comextName("AG")).toBe("Antigua and Barbuda");
  });

  it("answers layout_changed when the parts no longer add up, the UK's split codes appear, or the header moves", () => {
    const lines = csv.split(/\r?\n/);
    const dropKorea = lines.filter((l) => !/,KR,3304,1,VALUE_IN_EUROS,2024-06,/.test(l)).join("\n");
    expect(parseComextCsv(dropKorea)).toMatchObject({ ok: false, status: "layout_changed" });
    const xu = [...lines.filter(Boolean), "ESTAT:DS-045409(1.0),15/09/26 11:00:00,M,EU27_2020,XU,3304,1,VALUE_IN_EUROS,2026-07,1000"].join("\n");
    expect(parseComextCsv(xu)).toMatchObject({ ok: false, status: "layout_changed" });
    expect(parseComextCsv(csv.replace("OBS_VALUE", "VALUE"))).toMatchObject({ ok: false, status: "layout_changed" });
    // Not asked for weight, a quantity row is not part of the answer asked for (the value-only call the refresh makes until the kg column exists).
    expect(parseComextCsv(csv.replace(",VALUE_IN_EUROS,2021-01,", ",QUANTITY_IN_100KG,2021-01,"))).toMatchObject({ ok: false, status: "layout_changed" });
  });
});

describe("Census Bureau API (US, timeseries/intltrade/imports/hs)", () => {
  const answer = (y: number) => readImportFixture(censusFixtureName(y));
  type Row = string[];
  const rowsOf = (y: number) => JSON.parse(answer(y)) as Row[];
  const KEY = "0123456789abcdef0123456789abcdef01234567";

  it("asks for one calendar year: HS4 3304, general imports at CIF value, countries and the total (DET), the key last", () => {
    expect(censusUrl(2025, KEY)).toBe(
      `https://api.census.gov/data/timeseries/intltrade/imports/hs?get=CTY_CODE,CTY_NAME,GEN_CIF_MO&I_COMMODITY=3304&COMM_LVL=HS4&SUMMARY_LVL=DET&time=from+2025-01+to+2025-12&key=${KEY}`,
    );
    // The answer's header: the three asked for, then the predicates echoed back.
    for (const y of CENSUS_FIXTURE_YEARS) expect(rowsOf(y)[0], String(y)).toEqual([...CENSUS_HEADER]);
  });

  it("never lets the key through: a key= parameter and the key itself are cut out of any text", () => {
    expect(redactKey(censusUrl(2025, KEY))).toBe(censusUrl(2025, "REDACTED"));
    expect(redactKey(`TypeError: Failed to parse URL from ${censusUrl(2025, KEY)}`, KEY)).not.toContain(KEY);
    expect(redactKey(`the key ${KEY} appears bare`, KEY)).toBe("the key REDACTED appears bare");
    // No captured answer carries a key= parameter (the key itself was checked absent byte for byte when they were captured).
    for (const y of CENSUS_FIXTURE_YEARS) expect(answer(y)).not.toMatch(/key=/i);
  });

  it("parses every captured year: Jan 2010–Aug 2026, every month published in full, the countries adding up to the total to the dollar", () => {
    const months: string[] = [];
    for (const y of CENSUS_FIXTURE_YEARS) {
      const p = parseCensusJson(answer(y), y);
      expect(p.ok, String(y)).toBe(true);
      if (!p.ok) continue;
      months.push(...p.published);
      // An independent sum, plain array work: the countries against the total, month by month.
      for (const m of p.published) {
        const rows = rowsOf(y).slice(1).filter((r) => r[6] === m);
        const total = Number(rows.find((r) => r[0] === "-")![2]);
        const parts = rows.filter((r) => r[0] !== "-").reduce((a, r) => a + Number(r[2]), 0);
        expect(parts, m).toBe(total);
      }
    }
    expect(months[0]).toBe("2010-01");
    expect(months[months.length - 1]).toBe("2026-08");
    expect(months).toHaveLength(200);
    const p26 = parseCensusJson(answer(2026), 2026);
    if (!p26.ok) throw new Error(p26.reason);
    expect(p26.published).toEqual(["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08"]);
  });

  it("reads CIF value: Korea's Dec 2025 is $147,688,372 — the customs value $142,563,797 (the brief's test call) plus $5,124,575 of import charges", () => {
    // GEN_VAL_MO and GEN_CHA_MO were read for Dec 2025 in the same session (2026-10-12) and add up to GEN_CIF_MO, as the Census Bureau defines it.
    const p = parseCensusJson(answer(2025), 2025);
    if (!p.ok) throw new Error(p.reason);
    expect(p.cells.find((c) => c.partner === CENSUS_KOREA && c.period === "2025-12")!.value).toBe(147_688_372);
    expect(142_563_797 + 5_124_575).toBe(147_688_372);
    expect(p.cells.find((c) => c.partner === CENSUS_TOTAL && c.period === "2025-12")!.value).toBe(587_271_143);
  });

  it("keeps the total and every country with a value; drops the zeros the answer lists for countries with imports earlier in the year", () => {
    const p = parseCensusJson(answer(2025), 2025);
    if (!p.ok) throw new Error(p.reason);
    const zeros = rowsOf(2025).slice(1).filter((r) => r[2] === "0");
    expect(zeros.length).toBeGreaterThan(0);
    expect(p.cells.every((c) => c.value > 0)).toBe(true);
    expect(p.cells.filter((c) => c.partner === CENSUS_TOTAL)).toHaveLength(12);
    expect(p.cells.length).toBe(rowsOf(2025).length - 1 - zeros.length);
  });

  it("names every code in the answers with the Census Bureau's own list, short where long", () => {
    const codes = new Set<string>();
    for (const y of CENSUS_FIXTURE_YEARS) for (const r of rowsOf(y).slice(1)) if (r[0] !== "-") codes.add(r[0]);
    expect(codes.size).toBe(178);
    for (const c of codes) {
      expect(CENSUS_COUNTRIES[c], c).toBeDefined();
      expect(censusKind(c), c).toBe("origin");
      expect(censusName(c), c).not.toMatch(/^country code/);
    }
    expect(Object.keys(CENSUS_COUNTRIES)).toHaveLength(242);
    expect(["5800", "5700", "4120", "4280", "4279", "1220", "5520", "5200", "5820"].map(censusName)).toEqual(["Korea", "China", "UK", "Germany", "France", "Canada", "Viet Nam", "UAE", "Hong Kong"]);
    expect(censusName("9999")).toBe("country code 9999");
    // The groupings — what SUMMARY_LVL=DET keeps out — are never countries.
    for (const g of ["0003", "0014", "0022", "0026", "1XXX", "4XXX", "7XXX"]) expect(censusKind(g), g).toBe("grouping");
    expect(censusKind("-")).toBe("total");
  });

  it("answers layout_changed — never a guess — when the answer is not the one it was written for", () => {
    const rows = rowsOf(2025);
    const json = (rs: Row[]) => JSON.stringify(rs);
    const bad = (rs: Row[]) => parseCensusJson(json(rs), 2025);
    const lc = { ok: false, status: "layout_changed" };
    expect(parseCensusJson("<html><title>Invalid Key</title></html>", 2025)).toMatchObject(lc);
    expect(parseCensusJson("[]", 2025)).toMatchObject(lc);
    expect(bad([rows[0].map((h) => (h === "GEN_CIF_MO" ? "GEN_VAL_MO" : h)), ...rows.slice(1)])).toMatchObject(lc);
    // A grouping among the detail rows: the API no longer keeps them apart as documented.
    expect(bad([...rows, ["0003", "EUROPEAN UNION", "194379035", "3304", "HS4", "DET", "2025-12"]])).toMatchObject({ ...lc, reason: expect.stringContaining('"0003" (EUROPEAN UNION)') });
    // Korea's code given to another name.
    expect(bad(rows.map((r) => (r[0] === "5800" ? [r[0], "KOREA, NORTH", ...r.slice(2)] : r)))).toMatchObject(lc);
    // Another heading, level or summary; a month of another year; a value that is not a whole number; a duplicate row.
    expect(bad(rows.map((r, i) => (i === 1 ? [...r.slice(0, 3), "3305", ...r.slice(4)] : r)))).toMatchObject(lc);
    expect(bad(rows.map((r, i) => (i === 1 ? [...r.slice(0, 5), "CGP", r[6]] : r)))).toMatchObject(lc);
    expect(parseCensusJson(answer(2025), 2024)).toMatchObject(lc);
    expect(bad(rows.map((r, i) => (i === 2 ? [r[0], r[1], "12.5", ...r.slice(3)] : r)))).toMatchObject(lc);
    expect(bad([...rows, rows[2]])).toMatchObject(lc);
    // A country dropped from a month: the rest no longer add up to the total.
    expect(bad(rows.filter((r) => !(r[0] === "5800" && r[6] === "2025-06")))).toMatchObject({ ...lc, reason: expect.stringMatching(/^2025-06: the countries add up to/) });
    // A month missing inside the year.
    expect(bad(rows.filter((r) => r[6] !== "2025-03"))).toMatchObject({ ...lc, reason: expect.stringMatching(/not a run from January/) });
  });

  it("knows the API's answer to a query it does not know: HTTP 400 with a body starting \"error:\"", () => {
    expect(censusQueryRefused(400, "error: unknown variable 'GEN_CIF_MOX'")).toBe(true);
    expect(censusQueryRefused(400, "<html>Bad Request</html>")).toBe(false);
    expect(censusQueryRefused(500, "error: internal")).toBe(false);
    expect(censusQueryRefused(200, answer(2025))).toBe(false);
  });

  it("knows the API's answer to a key it does not know: an HTML page titled Invalid Key, with HTTP 200", () => {
    expect(censusKeyRefused('<html style="font-size: 14px;">\n\n<head>\n    <title>Invalid Key</title>')).toBe(true);
    expect(censusKeyRefused(answer(2025))).toBe(false);
  });
});

describe("the fixture gate", () => {
  it("serves the fixture only with KB_IMPORTS_FIXTURE=1 outside production", () => {
    expect(importsFixtureEnabled({ KB_IMPORTS_FIXTURE: "1", NODE_ENV: "development" })).toBe(true);
    expect(importsFixtureEnabled({ KB_IMPORTS_FIXTURE: "1", NODE_ENV: "production" })).toBe(false);
    expect(importsFixtureEnabled({ KB_IMPORTS_FIXTURE: "1", NODE_ENV: "development", VERCEL_ENV: "production" })).toBe(false);
    expect(importsFixtureEnabled({ NODE_ENV: "development" })).toBe(false);
  });

  it("allows the US preview with KB_IMPORTS_US_FIXTURE=1 in a local build, and never on Vercel", () => {
    expect(importsUsFixtureEnabled({ KB_IMPORTS_US_FIXTURE: "1", NODE_ENV: "production" })).toBe(true);
    expect(importsUsFixtureEnabled({ KB_IMPORTS_US_FIXTURE: "1", NODE_ENV: "development" })).toBe(true);
    for (const v of [{ VERCEL: "1" }, { VERCEL_ENV: "preview" }, { VERCEL_ENV: "production" }, { VERCEL: "1", VERCEL_ENV: "development" }, { VERCEL_URL: "mooboard-abc123.vercel.app" }]) {
      expect(importsUsFixtureEnabled({ KB_IMPORTS_US_FIXTURE: "1", NODE_ENV: "production", ...v }), JSON.stringify(v)).toBe(false);
    }
    expect(importsUsFixtureEnabled({ NODE_ENV: "production" })).toBe(false);
    expect(importsUsFixtureEnabled({ KB_IMPORTS_US_FIXTURE: "true" })).toBe(false);
  });
});

/* ── Weight (row C): each source's kilograms, from the same files, and the US's from a second call ── */

/** One origin's kilograms over a calendar year, summed from parsed cells (null if any cell has none). */
function kgOf(cells: ImportCell[], partner: string, year: number): number | null {
  let sum = 0;
  for (const c of cells) {
    if (c.partner !== partner || !c.period.startsWith(`${year}-`)) continue;
    if (c.kg == null) return null;
    sum += c.kg;
  }
  return sum;
}

describe("weight — e-Stat (Japan): Quantity2, in KG on every 3304 line", () => {
  it("sums the kilograms by the 3304 prefix, as the value: Korea 3.60mn kg in 2015, 20.33mn kg in 2025 (the research's figures)", () => {
    const p15 = parseEstatCsv(estat(2015), 2015, { kg: true });
    const p25 = parseEstatCsv(estat(2025), 2025, { kg: true });
    if (!p15.ok || !p25.ok) throw new Error("parse");
    expect(kgOf(p15.cells, MOF_KOREA, 2015)).toBe(3_603_090);
    expect(kgOf(p25.cells, MOF_KOREA, 2025)).toBe(20_326_657);
    // An independent read, plain string work: Korea's Quantity2 in Aug 2025 over the 3304 lines.
    expect(p25.cells.find((c) => c.partner === MOF_KOREA && c.period === "2025-08")!.kg).toBe(rawSum(estat(2025), MOF_KOREA, "Quantity2-Aug"));
    // Every year's file, 2015-2026 (April "Apl" in 2015-16), parses with weight on every cell.
    for (const y of IMPORT_FIXTURE_YEARS) {
      const p = parseEstatCsv(estat(y), y, { kg: true });
      expect(p.ok, String(y)).toBe(true);
      if (p.ok) for (const c of p.cells) expect(typeof c.kg, `${y} ${c.partner} ${c.period}`).toBe("number");
    }
  });

  it("gives the same values with weight as without — and without, no cell carries a kg at all", () => {
    for (const y of [2015, 2025, 2026]) {
      const a = parseEstatCsv(estat(y), y);
      const b = parseEstatCsv(estat(y), y, { kg: true });
      if (!a.ok || !b.ok) throw new Error(String(y));
      expect(a.cells.some((c) => "kg" in c)).toBe(false);
      expect(b.cells.map(({ kg: _kg, ...c }) => c)).toEqual(a.cells);
      expect(b.published).toEqual(a.published);
    }
  });

  it("reads no weight for the year when a 3304 line is in another unit or its quantity is not a number — its values stand; layout_changed only when the quantity columns move", () => {
    const [head, ...rest] = estat(2026).split("\n");
    const korea3304 = rest.findIndex((l) => l.startsWith("2,2026,'3304") && l.split(",")[3] === MOF_KOREA);
    expect(korea3304).toBeGreaterThan(-1);
    const withLine = (line: string) => [head, ...rest.map((l, i) => (i === korea3304 ? line : l))].join("\n");
    const parts = rest[korea3304].split(",");
    const unit2 = [...parts.slice(0, 5), "NO", ...parts.slice(6)].join(",");
    const unit1 = [...parts.slice(0, 4), "DZ", ...parts.slice(5)].join(",");
    // The weight never holds up a value: the values are the value-only read's, cell for cell, and no cell carries a kg.
    const valueOnly = (text: string) => {
      const v = parseEstatCsv(text, 2026);
      if (!v.ok) throw new Error("value-only parse");
      return v;
    };
    const noWeight = (text: string, fault: string) => {
      const p = parseEstatCsv(text, 2026, { kg: true });
      expect(p).toMatchObject({ ok: true, kgLayout: expect.stringContaining(fault) });
      if (!p.ok) return;
      expect(p.kgLayout).toContain(`line ${korea3304 + 2} (`);
      expect(p.cells).toEqual(valueOnly(text).cells);
      expect(p.cells.some((c) => "kg" in c)).toBe(false);
      expect(p.published).toEqual(valueOnly(text).published);
    };
    for (const bad of [unit2, unit1]) noWeight(withLine(bad), "units");
    // The whole file read whole has no kgLayout.
    expect(parseEstatCsv(estat(2026), 2026, { kg: true })).not.toHaveProperty("kgLayout");
    // Another heading's line in another unit is not 3304's business.
    const other = rest.findIndex((l) => !l.includes("'3304"));
    const op = rest[other].split(",");
    const otherUnit = [head, ...rest.map((l, i) => (i === other ? [...op.slice(0, 5), "NO", ...op.slice(6)].join(",") : l))].join("\n");
    expect(parseEstatCsv(otherUnit, 2026, { kg: true })).toMatchObject({ ok: true });
    expect(parseEstatCsv(otherUnit, 2026, { kg: true })).not.toHaveProperty("kgLayout");
    expect(parseEstatCsv([head.replace("Quantity2-Mar", "Quantity2-March"), ...rest].join("\n"), 2026, { kg: true })).toMatchObject({ ok: false, status: "layout_changed", reason: expect.stringContaining("Quantity2") });
    const q = [...parts];
    q[head.split(",").indexOf("Quantity2-Jan")] = "n/a";
    noWeight(withLine(q.join(",")), "quantity");
  });
});

describe("weight — Comext (EU-27): QUANTITY_IN_100KG beside VALUE_IN_EUROS, in the one call", () => {
  const qty = readImportFixture(COMEXT_QTY_FIXTURE);

  it("asks for both indicators in the one call when weight is asked for, and for the value alone otherwise", () => {
    expect(comextUrl(undefined, { kg: true })).toBe(
      "https://ec.europa.eu/eurostat/api/comext/dissemination/sdmx/2.1/data/DS-045409/M.EU27_2020..3304.1.VALUE_IN_EUROS+QUANTITY_IN_100KG?startPeriod=2021-01&format=SDMX-CSV",
    );
    expect(comextUrl()).toBe(comextUrl("2021-01", { kg: false }));
  });

  it("pairs each partner-month's value with its quantity × 100: Korea 29.83mn kg in 2025; the values are the value-only answer's, cell for cell", () => {
    const p = parseComextCsv(qty, { kg: true });
    const v = parseComextCsv(readImportFixture(COMEXT_FIXTURE));
    if (!p.ok || !v.ok) throw new Error("parse");
    expect(kgOf(p.cells, "KR", 2025)).toBe(29_828_384);
    expect(p.cells.map(({ kg: _kg, ...c }) => c)).toEqual(v.cells);
    expect(p.published).toEqual(v.published);
    // 2.45 hundred kg is 245 kg, not 245.00000000000003.
    expect(p.cells.find((c) => c.partner === "AD" && c.period === "2021-01")!.kg).toBe(245);
    // A value with a quantity of 0 has no weight: null, never 0 (368 cells, €0.03mn in all).
    const none = p.cells.filter((c) => c.kg === null);
    expect(none).toHaveLength(368);
    expect(Math.round(none.reduce((a, c) => a + c.value, 0))).toBe(31_247);
    expect(none.some((c) => c.partner === "KR" || c.partner === COMEXT_EXTRA)).toBe(false);
  });

  it("answers layout_changed on a third indicator or on no quantity at all — the wrong set of indicators", () => {
    const lc = { ok: false, status: "layout_changed" };
    const lines = qty.split(/\r?\n/);
    const stray = [...lines.filter(Boolean), "ESTAT:DS-045409(1.0),15/09/26 11:00:00,M,EU27_2020,KR,3304,1,SUPPLEMENTARY_QUANTITY,2026-07,1000"].join("\n");
    expect(parseComextCsv(stray, { kg: true })).toMatchObject(lc);
    const valueOnly = lines.filter((l) => !l.includes(",QUANTITY_IN_100KG,")).join("\n");
    expect(parseComextCsv(valueOnly, { kg: true })).toMatchObject(lc);
    // Not asked for weight, the two-indicator answer is not the one asked for.
    expect(parseComextCsv(qty)).toMatchObject(lc);
  });

  it("gives a month whose weights no longer add up to EXT_EU27_2020's no weight for any partner — and names it; its values and every other month's weight stand", () => {
    const whole = parseComextCsv(qty, { kg: true });
    if (!whole.ok) throw new Error(whole.reason);
    expect(whole.kgUnsummed).toEqual([]);
    // Korea's quantity row for Jun 2024 dropped: the partners' weights no longer add up to the aggregate's.
    const dropKr = qty
      .split(/\r?\n/)
      .filter((l) => !/,KR,3304,1,QUANTITY_IN_100KG,2024-06,/.test(l))
      .join("\n");
    const p = parseComextCsv(dropKr, { kg: true });
    if (!p.ok) throw new Error(p.reason);
    expect(p.kgUnsummed).toEqual(["2024-06"]);
    expect(p.cells.filter((c) => c.period === "2024-06").every((c) => c.kg === null)).toBe(true);
    expect(p.cells.map((c) => c.value)).toEqual(whole.cells.map((c) => c.value));
    expect(p.published).toEqual(whole.published);
    expect(p.cells.filter((c) => c.period !== "2024-06")).toEqual(whole.cells.filter((c) => c.period !== "2024-06"));
  });
});

describe("weight — Census API (US): HS10, from Jan 2020, checked against the HS4 values", () => {
  const KEY = "0123456789abcdef0123456789abcdef01234567";
  const hs10 = (y: number) => readImportFixture(censusHs10FixtureName(y));
  type Row = string[];
  const rowsOf = (y: number) => JSON.parse(hs10(y)) as Row[];
  const hs4 = (y: number) => {
    const p = parseCensusJson(readImportFixture(censusFixtureName(y)), y);
    if (!p.ok) throw new Error(p.reason);
    return p;
  };

  it("asks for every HS10 line under 3304, CIF value and the first quantity with its unit, the key last", () => {
    expect(censusHs10Url(2025, KEY)).toBe(
      `https://api.census.gov/data/timeseries/intltrade/imports/hs?get=CTY_CODE,GEN_CIF_MO,GEN_QY1_MO,UNIT_QY1,I_COMMODITY&I_COMMODITY=3304*&COMM_LVL=HS10&SUMMARY_LVL=DET&time=from+2025-01+to+2025-12&key=${KEY}`,
    );
    expect(redactKey(censusHs10Url(2025, KEY))).toBe(censusHs10Url(2025, "REDACTED"));
    // As served: I_COMMODITY asked for and echoed as a predicate, so twice. No answer carries a key.
    for (const y of CENSUS_HS10_FIXTURE_YEARS) {
      expect(rowsOf(y)[0], String(y)).toEqual(["CTY_CODE", "GEN_CIF_MO", "GEN_QY1_MO", "UNIT_QY1", "I_COMMODITY", "I_COMMODITY", "COMM_LVL", "SUMMARY_LVL", "time"]);
      expect(hs10(y)).not.toMatch(/key=/i);
    }
    expect(new Set(rowsOf(2025).slice(1).map((r) => r[4]))).toEqual(new Set(["3304100000", "3304200000", "3304300000", "3304910010", "3304910050", "3304991000", "3304995000"]));
  });

  it("sums the seven lines to each country and month: Korea 60.74mn kg in 2024, 70.08mn kg in 2025, 62.19mn kg in Jan–Aug 2026", () => {
    const kr = (y: number) => {
      const p = parseCensusHs10(hs10(y), y);
      if (!p.ok) throw new Error(p.reason);
      return p.weights.months.reduce((a, m) => a + (p.weights.kg.get(`${CENSUS_KOREA}|${m}`) ?? 0), 0);
    };
    expect([kr(2024), kr(2025), kr(2026)]).toEqual([60_735_815, 70_080_202, 62_194_595]);
    const p = parseCensusHs10(hs10(2026), 2026);
    if (!p.ok) throw new Error(p.reason);
    expect(p.weights.months).toEqual(["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08"]);
  });

  it("matches the HS4 values to the dollar in every country-month of 2024–2026, so every month has its weight", () => {
    for (const y of CENSUS_HS10_FIXTURE_YEARS) {
      const v = hs4(y);
      const w = parseCensusHs10(hs10(y), y);
      if (!w.ok) throw new Error(w.reason);
      const m = withCensusKg(v.cells, v.published, w.weights);
      expect(m.unmatched, String(y)).toEqual([]);
      expect(m.cells.map(({ kg: _kg, ...c }) => c)).toEqual(v.cells);
      for (const c of m.cells) expect(typeof c.kg, `${y} ${c.partner} ${c.period}`).toBe("number");
    }
  });

  it("gives a month whose HS10 CIF values do not add up to the HS4 value no weight for any country — and names it; the value is untouched", () => {
    const v = hs4(2025);
    const w = parseCensusHs10(hs10(2025), 2025);
    if (!w.ok) throw new Error(w.reason);
    const cif = new Map(w.weights.cif);
    cif.set(`${CENSUS_KOREA}|2025-06`, cif.get(`${CENSUS_KOREA}|2025-06`)! + 50_000);
    const m = withCensusKg(v.cells, v.published, { ...w.weights, cif });
    expect(m.unmatched).toEqual(["2025-06"]);
    expect(m.cells.filter((c) => c.period === "2025-06").every((c) => c.kg === null)).toBe(true);
    expect(m.cells.filter((c) => c.period !== "2025-06").every((c) => typeof c.kg === "number")).toBe(true);
    expect(m.cells.map((c) => c.value)).toEqual(v.cells.map((c) => c.value));
    expect([m.unsummed, m.missing]).toEqual([[], []]);
  });

  it("leaves a month the HS10 answer lacks with no kg field at all — so its stored weight is kept, never wiped — and names it apart", () => {
    const v = hs4(2025);
    const w = parseCensusHs10(hs10(2025), 2025);
    if (!w.ok) throw new Error(w.reason);
    const lacking = withCensusKg(v.cells, v.published, { ...w.weights, months: w.weights.months.filter((p) => p !== "2025-12") });
    expect([lacking.unmatched, lacking.unsummed, lacking.missing]).toEqual([[], [], ["2025-12"]]);
    expect(lacking.cells.filter((c) => c.period === "2025-12").every((c) => !("kg" in c))).toBe(true);
    expect(lacking.cells.filter((c) => c.period !== "2025-12").every((c) => typeof c.kg === "number")).toBe(true);
  });

  it("has no weight before Jan 2020 — the API answers 0 kg there while still reading KG — and never calls it a failed month", () => {
    expect(US_KG_FROM).toBe("2020-01");
    const v = hs4(2019);
    const none = withCensusKg(v.cells, v.published, null);
    expect(none.unmatched).toEqual([]);
    expect(none.cells.every((c) => c.kg === null)).toBe(true);
    // Even handed weights for a year before it, a month before Jan 2020 takes none.
    const w = parseCensusHs10(hs10(2025), 2025);
    if (!w.ok) throw new Error(w.reason);
    expect(withCensusKg(v.cells, v.published, w.weights).cells.every((c) => c.kg === null)).toBe(true);
  });

  it("reads the columns by name: CTY_CODE echoed twice (a call naming a country) is accepted; an echo that disagrees is not", () => {
    const rows = rowsOf(2025);
    const head = rows[0];
    // As the research's call with CTY_CODE=5800 answered: CTY_CODE again before time.
    const twice = [[...head.slice(0, 8), "CTY_CODE", head[8]], ...rows.slice(1).map((r) => [...r.slice(0, 8), r[0], r[8]])];
    const a = parseCensusHs10(JSON.stringify(twice), 2025);
    const b = parseCensusHs10(hs10(2025), 2025);
    if (!a.ok || !b.ok) throw new Error("parse");
    expect(a.weights).toEqual(b.weights);
    const disagree = twice.map((r, i) => (i === 3 ? [...r.slice(0, 8), "9999", r[9]] : r));
    expect(parseCensusHs10(JSON.stringify(disagree), 2025)).toMatchObject({ ok: false, status: "layout_changed", reason: expect.stringContaining("echoed") });
    expect([...CENSUS_HS10_COLUMNS]).toEqual(["CTY_CODE", "GEN_CIF_MO", "GEN_QY1_MO", "UNIT_QY1", "I_COMMODITY", "COMM_LVL", "SUMMARY_LVL", "time"]);
  });

  it("answers layout_changed — never a guess — on another unit, a line outside 3304, a grouping or a stray column", () => {
    const rows = rowsOf(2025);
    const lc = { ok: false, status: "layout_changed" };
    const bad = (rs: Row[]) => parseCensusHs10(JSON.stringify(rs), 2025);
    expect(bad(rows.map((r, i) => (i === 1 ? [...r.slice(0, 3), "NO", ...r.slice(4)] : r)))).toMatchObject({ ...lc, reason: expect.stringContaining('unit "NO"') });
    expect(bad(rows.map((r, i) => (i === 1 ? [...r.slice(0, 4), "3305100000", "3305100000", ...r.slice(6)] : r)))).toMatchObject(lc);
    expect(bad([...rows, ["0003", "1", "1", "KG", "3304995000", "3304995000", "HS10", "DET", "2025-12"]])).toMatchObject(lc);
    expect(bad([[...rows[0].slice(0, 8), "CTY_NAME", rows[0][8]], ...rows.slice(1).map((r) => [...r.slice(0, 8), "X", r[8]])])).toMatchObject(lc);
    expect(bad([...rows, rows[5]])).toMatchObject(lc);
    expect(bad(rows.map((r, i) => (i === 7 ? [r[0], r[1], "12.5", ...r.slice(3)] : r)))).toMatchObject(lc);
    expect(parseCensusHs10(hs10(2025), 2024)).toMatchObject(lc);
    expect(parseCensusHs10("<html><title>Invalid Key</title></html>", 2025)).toMatchObject(lc);
  });

  it("gives a month whose countries' kilograms do not add up to the total's no weight for any code — and only that month: the rest of the year keeps its own", () => {
    // Korea's lines dropped from Jun 2025: the countries' kilograms no longer add up to the total's.
    const p = parseCensusHs10(JSON.stringify(rowsOf(2025).filter((r) => !(r[0] === CENSUS_KOREA && r[8] === "2025-06"))), 2025);
    if (!p.ok) throw new Error(p.reason);
    expect(p.weights.unsummed).toEqual(["2025-06"]);
    const whole = parseCensusHs10(hs10(2025), 2025);
    if (!whole.ok) throw new Error(whole.reason);
    expect(whole.weights.unsummed).toEqual([]);
    const v = hs4(2025);
    const m = withCensusKg(v.cells, v.published, p.weights);
    expect([m.unmatched, m.unsummed, m.missing]).toEqual([[], ["2025-06"], []]);
    expect(m.cells.filter((c) => c.period === "2025-06").every((c) => c.kg === null)).toBe(true);
    expect(m.cells.filter((c) => c.period !== "2025-06").every((c) => typeof c.kg === "number")).toBe(true);
  });

  it("gives a month answered with 0 kg against its values — as the API answers every month before 2020 — no weight, never 0 kg; Korea's alone at 0 kg leaves only Korea without one", () => {
    const v = hs4(2026);
    const rows = rowsOf(2026);
    // Every line of Aug 2026 at 0 kg, the unit still KG: the parser's checks pass on zeros (0 against 0).
    const zero = parseCensusHs10(JSON.stringify(rows.map((r, k) => (k > 0 && r[8] === "2026-08" ? [r[0], r[1], "0", ...r.slice(3)] : r))), 2026);
    if (!zero.ok) throw new Error(zero.reason);
    expect(zero.weights.unsummed).toEqual([]);
    const m = withCensusKg(v.cells, v.published, zero.weights);
    expect([m.unmatched, m.unsummed, m.missing, m.zeroKg]).toEqual([[], [], [], ["2026-08"]]);
    expect(m.weighed).not.toContain("2026-08");
    expect(m.weighed).toHaveLength(7);
    expect(m.cells.filter((c) => c.period === "2026-08").every((c) => c.kg === null)).toBe(true);
    expect(m.cells.filter((c) => c.period !== "2026-08").every((c) => typeof c.kg === "number" && c.kg > 0)).toBe(true);
    expect(m.cells.map((c) => c.value)).toEqual(v.cells.map((c) => c.value));
    // Only Korea's Aug lines at 0 kg, the total less by as much: the countries still add up, and Korea alone has no weight.
    let cut = rows.filter((r) => r[0] === CENSUS_KOREA && r[8] === "2026-08").reduce((a, r) => a + Number(r[2]), 0);
    const korea = rows.map((r, k) => {
      if (k === 0 || r[8] !== "2026-08") return r;
      if (r[0] === CENSUS_KOREA) return [r[0], r[1], "0", ...r.slice(3)];
      if (r[0] === "-" && cut > 0) {
        const take = Math.min(cut, Number(r[2]));
        cut -= take;
        return [r[0], r[1], String(Number(r[2]) - take), ...r.slice(3)];
      }
      return r;
    });
    const k = parseCensusHs10(JSON.stringify(korea), 2026);
    if (!k.ok) throw new Error(k.reason);
    expect(k.weights.unsummed).toEqual([]);
    const mk = withCensusKg(v.cells, v.published, k.weights);
    expect(mk.zeroKg).toEqual(["2026-08"]);
    expect(mk.weighed).toContain("2026-08");
    const aug = mk.cells.filter((c) => c.period === "2026-08");
    expect(aug.find((c) => c.partner === CENSUS_KOREA)).toMatchObject({ value: 222_774_111, kg: null });
    expect(aug.filter((c) => c.partner !== CENSUS_KOREA).every((c) => typeof c.kg === "number" && c.kg > 0)).toBe(true);
    // As captured, no country-month of 2024–2026 has a value without kilograms.
    for (const y of CENSUS_HS10_FIXTURE_YEARS) {
      const w = parseCensusHs10(hs10(y), y);
      if (!w.ok) throw new Error(w.reason);
      expect(withCensusKg(hs4(y).cells, hs4(y).published, w.weights).zeroKg, String(y)).toEqual([]);
    }
  });
});
