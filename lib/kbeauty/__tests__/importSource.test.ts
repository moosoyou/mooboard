import { describe, expect, it } from "vitest";
import { CENSUS_FIXTURE_YEARS, COMEXT_FIXTURE, censusFixtureName, estatFixtureName, IMPORT_FIXTURE_YEARS, importsFixtureEnabled, importsUsFixtureEnabled, readImportFixture } from "../fixtures/importFixture";
import { CENSUS_COUNTRIES, CENSUS_KOREA, CENSUS_TOTAL, COMEXT_EXTRA, EU27_MEMBERS, MOF_COUNTRIES, MOF_KOREA, MOF_SPECIAL, censusKind, censusName, comextBanked, comextKind, comextName, mofName } from "../importCodes";
import {
  CENSUS_HEADER,
  ESTAT_TITLE,
  censusKeyRefused,
  censusQueryRefused,
  censusUrl,
  comextUrl,
  estatFileUrl,
  estatListingUrl,
  parseCensusJson,
  parseComextCsv,
  parseEstatCsv,
  parseEstatListing,
  pickEstatFile,
  redactKey,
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
