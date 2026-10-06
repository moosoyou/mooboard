import { describe, expect, it } from "vitest";
import { COMEXT_FIXTURE, estatFixtureName, IMPORT_FIXTURE_YEARS, importsFixtureEnabled, readImportFixture } from "../fixtures/importFixture";
import { COMEXT_EXTRA, EU27_MEMBERS, MOF_COUNTRIES, MOF_KOREA, MOF_SPECIAL, comextBanked, comextKind, comextName, mofName } from "../importCodes";
import {
  ESTAT_TITLE,
  comextUrl,
  estatFileUrl,
  estatListingUrl,
  parseComextCsv,
  parseEstatCsv,
  parseEstatListing,
  pickEstatFile,
} from "../importSource";

/**
 * The import-share sources against the REAL public files captured under
 * lib/kbeauty/__tests__/fixtures/imports (lib/kbeauty/fixtures/importFixture.ts
 * says what each is): the e-Stat layouts of 2015, 2016 and 2026, the listing
 * pages, and one whole Comext SDMX answer.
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

describe("the fixture gate", () => {
  it("serves the fixture only with KB_IMPORTS_FIXTURE=1 outside production", () => {
    expect(importsFixtureEnabled({ KB_IMPORTS_FIXTURE: "1", NODE_ENV: "development" })).toBe(true);
    expect(importsFixtureEnabled({ KB_IMPORTS_FIXTURE: "1", NODE_ENV: "production" })).toBe(false);
    expect(importsFixtureEnabled({ KB_IMPORTS_FIXTURE: "1", NODE_ENV: "development", VERCEL_ENV: "production" })).toBe(false);
    expect(importsFixtureEnabled({ NODE_ENV: "development" })).toBe(false);
  });
});
