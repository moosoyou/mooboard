import { describe, expect, it } from "vitest";
import { ABS_MERCH_IMP_FIXTURE, NFDH_MONTHLY_FIXTURE, NFDH_MONTHLY_FIXTURE_FROM, NFDH_QUARTERLY_FIXTURE, nfdhFixtureQuarters, nfdhFixtureRows, readImportFixture } from "../fixtures/importFixture";
import { NFDH_KOREA, NFDH_SPECIAL, nfdhKind, nfdhName } from "../importCodes";
import { memoryZipHost, readZipDirectory, streamZipEntryLines, zipEntryTag, type ZipHost } from "../importNfdh";
import { planQtrWrites, runImportRefresh, storeRefusesAu, type ImportObsRow, type ImportQtrRow, type ImportRunRow, type ImportStore } from "../importRefresh";
import { importBackfillFailed } from "../importBackfill";
import { importChartLayout } from "../importChart";
import { AU_QUARTERS_SHIPPED, AU_TABLE92_CHECKED_THROUGH, IMPORT_FIRST_MONTH, IMPORT_SHOWN_THROUGH, NFDH_ATTRIBUTION } from "../importRules";
import { buildImportPayload, buildMarketView, marketDecl, nfdhSourceLine, type ImportObs, type ImportQtrObs } from "../importShare";
import {
  ABS_MERCH_IMP_URL,
  ABS_TOTAL_BAND,
  IMPORT_CALL_GAP_MS,
  NFDH_COMMODITY_TEXT,
  NFDH_LINE_NEEDLE,
  NFDH_MONTHLY_ENTRY,
  NFDH_MONTHLY_FROM,
  NFDH_MONTHLY_HEADER,
  NFDH_MONTHLY_URL,
  NFDH_QUARTERLY_ENTRY,
  NFDH_QUARTERLY_URL,
  csvFields,
  nfdhMonth,
  nfdhMonthlyParser,
  nfdhQuarter,
  nfdhQuarterlyParser,
  nfdhTotalCheck,
  parseAbsMerchImp,
  parseNfdhText,
} from "../importSource";
import { addMonths } from "../tradePeriods";
import { absAnswerFor, absFetch } from "./absApi";
import { crc32, makeZip, splitBlockBytes } from "./nfdhZip";

/**
 * Australia — the ABS's import files on the National Freight Data Hub: the
 * parsers on the captured (trimmed) real files, the ZIP reader that streams
 * one entry out of a ~450 MB archive, the refresh's Australian run, and the
 * fold's quarterly history. The headline figures are the research brief's,
 * re-derived here from the captured rows through the real parsers.
 */

const MONTHLY = readImportFixture(NFDH_MONTHLY_FIXTURE);
/** The trimmed monthly capture starts in Jan 2024, not the file's Jul 2020: the parser's start check is given that. */
const FROM = { firstMonth: NFDH_MONTHLY_FIXTURE_FROM };
/** A few lines, for the parser's other checks: no start month asked for. */
const ANY = { firstMonth: null };
const QUARTERLY = readImportFixture(NFDH_QUARTERLY_FIXTURE);
const sum = <T extends { value: number; partner: string }>(rows: T[], f: (r: T) => boolean) => rows.filter(f).reduce((a, r) => a + r.value, 0);

const MONTHLY_ZIP = makeZip([{ name: NFDH_MONTHLY_ENTRY, text: MONTHLY }], { zip64: true });
/** The quarterly archive's shape: decode files around the one entry read. */
const QUARTERLY_ZIP = makeZip(
  [
    { name: "abs_int_merch_trade_decode_files/country.csv", text: '"country_code","country"\r\n"RKOR","Korea, Republic of"\r\n' },
    { name: NFDH_QUARTERLY_ENTRY, text: QUARTERLY },
    { name: "abs_int_merch_trade_decode_files/state.csv", text: '"state_code","state"\r\n' },
  ],
  { localExtra: 9 },
);

/* ── The parsers, on the captured files ─────────────────────────────── */

describe("Australia's monthly file (the captured rows of Jan 2024 – Apr 2026)", () => {
  const parsed = parseNfdhText(MONTHLY, nfdhMonthlyParser(FROM));
  if (!parsed.ok) throw new Error(parsed.reason);

  it("publishes every month of the rows kept, Jan 2024 to Apr 2026, and sums each origin's rows to its month", () => {
    expect(parsed.published[0]).toBe("2024-01");
    expect(parsed.published.at(-1)).toBe("2026-04");
    expect(parsed.published).toHaveLength(28);
    // The brief's figures (SITC 55320, FOB, AUD), from the full file: 2024 total 1,735.9m, Korea 187.6m (10.81%);
    // 2025 1,850.6m and 270.1m (14.59%); Jan–Apr 2026 601.4m and 100.7m (16.75%).
    const year = (y: string) => [sum(parsed.cells, (c) => c.period.startsWith(y)), sum(parsed.cells, (c) => c.period.startsWith(y) && c.partner === NFDH_KOREA)];
    expect(year("2024").map((x) => Math.round(x))).toEqual([1_735_933_982, 187_626_747]);
    expect(year("2025").map((x) => Math.round(x))).toEqual([1_850_644_866, 270_056_844]);
    expect(year("2026").map((x) => Math.round(x))).toEqual([601_358_354, 100_728_293]);
    // One cell per origin and month, to the cent; nothing but positive values.
    const keys = parsed.cells.map((c) => `${c.partner}|${c.period}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const c of parsed.cells) {
      expect(c.value).toBeGreaterThan(0);
      expect(Math.round(c.value * 100) / 100).toBe(c.value);
    }
  });

  it("reads no weight: without kg no cell has the field; with it every cell's weight is null (none), never a figure from part of the rows", () => {
    expect(parsed.cells.every((c) => !("kg" in c))).toBe(true);
    const withKg = parseNfdhText(MONTHLY, nfdhMonthlyParser({ kg: true, ...FROM }));
    expect(withKg.ok && withKg.cells.every((c) => c.kg === null)).toBe(true);
    // The file's own weight column is not empty — it is incomplete: Korea's rows carry tonnes, and many with a value carry 0.
    const korea = MONTHLY.split("\n").filter((l) => l.includes(NFDH_LINE_NEEDLE) && l.includes('"RKOR"')).map((l) => csvFields(l.replace(/\r$/, ""))!);
    const w = NFDH_MONTHLY_HEADER.indexOf("weight");
    const fob = NFDH_MONTHLY_HEADER.indexOf("valuefob");
    expect(korea.some((r) => Number(r[w]) > 0)).toBe(true);
    expect(korea.filter((r) => Number(r[fob]) > 0 && Number(r[w]) === 0).length).toBeGreaterThan(100);
  });

  it("skips the other goods, and counts re-imports in the total but never as an origin", () => {
    // The fixture keeps the file's first 20 rows, none of them 553.20.
    expect(MONTHLY.split("\n").slice(1, 21).some((l) => l.includes(NFDH_LINE_NEEDLE))).toBe(false);
    expect(parsed.cells.some((c) => c.partner === "AUST")).toBe(true);
    expect(nfdhKind("AUST")).toBe("special");
    expect(NFDH_SPECIAL.has("UNKN")).toBe(true);
    expect(nfdhName(NFDH_KOREA)).toBe("Korea");
    expect(nfdhName("USA")).toBe("US");
    expect(nfdhName("QQQQ")).toBe("country code QQQQ");
  });
});

describe("Australia's quarterly file (the captured rows of 2019 Q1 – 2020 Q2)", () => {
  it("publishes calendar quarters from the file's codes, and sums each origin's rows to its quarter", () => {
    const parsed = parseNfdhText(QUARTERLY, nfdhQuarterlyParser());
    if (!parsed.ok) throw new Error(parsed.reason);
    expect(parsed.published).toEqual(["2019-Q1", "2019-Q2", "2019-Q3", "2019-Q4", "2020-Q1", "2020-Q2"]);
    // The brief: 2019, total 1,273.8m, Korea 61.33m (4.82%).
    expect(Math.round(sum(parsed.cells, (c) => c.quarter.startsWith("2019")))).toBe(1_273_780_535);
    expect(Math.round(sum(parsed.cells, (c) => c.quarter.startsWith("2019") && c.partner === NFDH_KOREA))).toBe(61_334_047);
    expect(nfdhQuarter("20053")).toBe("2005-Q3");
    expect(nfdhQuarter("20055")).toBeNull();
    expect(nfdhMonth("June 2025")).toBe("2025-06");
    expect(nfdhMonth("Jun 2025")).toBeNull();
  });
});

describe("a file the parsers do not know is layout_changed, never a guess", () => {
  const [head, ...rest] = MONTHLY.split("\n");
  const all = rest.filter((l) => l.includes(NFDH_LINE_NEEDLE));
  const korea = all.find((l) => l.includes('"RKOR"'))!;
  const rows = [...all.filter((l) => l.startsWith(korea.slice(0, korea.indexOf(",")))).slice(0, 49), korea];
  const parse = (lines: string[]) => parseNfdhText(lines.join("\n"), nfdhMonthlyParser(ANY));
  const reason = (lines: string[]) => {
    const r = parse(lines);
    return r.ok ? null : r.reason;
  };

  it("reads the captured rows", () => {
    expect(parse([head, ...rows]).ok).toBe(true);
  });

  it("refuses a changed header, a renamed heading, a moved Korea code, an aggregate, a value that is not a number, a gap and an empty read", () => {
    expect(reason([head.replace("valuefob", "value_fob"), ...rows])).toMatch(/unexpected monthly header/);
    expect(reason([head, ...rows.map((l) => l.replace(NFDH_COMMODITY_TEXT, "Beauty preparations"))])).toMatch(/not the label this parser expects \(NFDH_COMMODITY_TEXT\)/);
    expect(reason([head, korea.replace("Korea, Republic of (South)", "Korea, Dem People's Rep")])).toMatch(/RKOR is "Korea, Dem People's Rep"/);
    expect(reason([head, korea.replace('"RKOR"', '"OECD"')])).toMatch(/not a single origin/);
    expect(reason([head, korea.replace('"RKOR"', '"#"')])).toMatch(/not a single origin/);
    const f = csvFields(korea.replace(/\r$/, ""))!;
    const fob = NFDH_MONTHLY_HEADER.indexOf("valuefob");
    expect(reason([head, korea.replace(`,${f[fob]},`, ",n/a,")])).toMatch(/FOB value "n\/a"/);
    const month = (p: string) => korea.replace(/^"[A-Za-z]+ \d{4}"/, `"${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][Number(p.slice(5)) - 1]} ${p.slice(0, 4)}"`);
    expect(reason([head, month("2025-01"), month("2025-03")])).toMatch(/published months have a gap: 2025-01 → 2025-03/);
    expect(reason([head, month("2025-01"), month("2025-02")])).toBeNull();
    // Guard 2's start: the file's months begin with Jul 2020 (NFDH_MONTHLY_FROM) — a file that lost its oldest months is refused.
    expect(NFDH_MONTHLY_FROM).toBe("2020-07");
    const from = (first: string | undefined, lines: string[]) => {
      const r = parseNfdhText([head, ...lines].join("\n"), first === undefined ? nfdhMonthlyParser() : nfdhMonthlyParser({ firstMonth: first }));
      return r.ok ? null : r.reason;
    };
    expect(from(undefined, [month("2025-01"), month("2025-02")])).toBe("published months start with 2025-01, not 2020-07: the file has lost months, or changed");
    expect(from(undefined, [month("2020-07"), month("2020-08")])).toBeNull();
    expect(from("2025-01", [month("2025-01"), month("2025-02")])).toBeNull();
    expect(from("2024-12", [month("2025-01")])).toMatch(/start with 2025-01, not 2024-12/);
    expect(reason([head])).toMatch(/no 55320 row/);
    expect(reason([head, korea.replace(/,[^,]*$/, "")])).toMatch(/is not 17 CSV fields/);
    expect(reason([head, korea.replace(`"${NFDH_COMMODITY_TEXT}"`, `"${NFDH_COMMODITY_TEXT}`)])).toMatch(/is not 17 CSV fields/);
  });

  it("skips a row whose needle sits in another column — the commodity code decides", () => {
    // A port code that happens to read 553… (none does today): the row is another good's (not SITC 553), and is passed over.
    const other = korea.replace(`"55320","${NFDH_COMMODITY_TEXT}"`, '"69410","Nails"').replace(/,"[^"]*","Busan[^"]*",|,"\d{6}",/, ',"553201",');
    expect(other.includes(NFDH_LINE_NEEDLE)).toBe(true);
    const p = nfdhMonthlyParser(ANY);
    const r = parseNfdhText([head, ...rows, other].join("\n"), p);
    expect(r.ok && r.cells).toEqual((parse([head, ...rows]) as { cells: unknown }).cells);
    const q = nfdhMonthlyParser(ANY);
    parseNfdhText([head, ...rows].join("\n"), q);
    expect(p.checks()).toEqual(q.checks());
  });

  it("splits CSV as the files write it: quoted commas and doubled quotes, and nothing malformed", () => {
    expect(csvFields('a,"b, c","d ""e""",,7')).toEqual(["a", "b, c", 'd "e"', "", "7"]);
    expect(csvFields("x,")).toEqual(["x", ""]);
    expect(csvFields('"open')).toBeNull();
    expect(csvFields('"a"b')).toBeNull();
  });
});

describe("exact duplicate lines, the rest of SITC 553 and unknown codes (guards 3 and 7)", () => {
  const [head, ...rest] = MONTHLY.split("\n");
  const korea = rest.find((l) => l.includes(NFDH_LINE_NEEDLE) && l.includes('"RKOR"'))!.replace(/\r$/, "");
  const f = csvFields(korea)!;
  const fob = NFDH_MONTHLY_HEADER.indexOf("valuefob");
  const period = nfdhMonth(f[0])!;
  /** The Korea line with another FOB value — the same key (period, mode, ports, state, origin), another consignment. */
  const withFob = (v: string) => korea.replace(`,${f[fob]},`, `,${v},`);
  const perfume = korea.replace(`"55320","${NFDH_COMMODITY_TEXT}"`, '"55310","Perfumes and toilet waters"').replace(`,${f[fob]},`, ",1000.00,");
  const parse = (lines: string[]) => {
    const p = nfdhMonthlyParser(ANY);
    const r = parseNfdhText([head, ...lines].join("\n"), p);
    return { r, checks: p.checks() };
  };
  const korean = (r: ReturnType<typeof parse>["r"]) => (r.ok ? r.cells.find((c) => c.partner === NFDH_KOREA)!.value : null);

  it("drops a line identical in every field to one already read, and counts it for its month", () => {
    const once = parse([korea]);
    const twice = parse([korea, korea, korea]);
    expect(korean(twice.r)).toBe(korean(once.r));
    expect(twice.checks.dupes.get(period)).toEqual({ group: 2, item: 2 });
    expect(twice.checks.group.get(period)).toBe(once.checks.group.get(period));
    expect(once.checks.dupes.size).toBe(0);
  });

  it("never merges lines that only share a key: another value is another consignment, summed", () => {
    const two = parse([korea, withFob("12.34")]);
    expect(korean(two.r)).toBe(Math.round((Number(f[fob]) + 12.34) * 100) / 100);
    expect(two.checks.dupes.size).toBe(0);
    // A line differing only by its CR (the files end lines with CRLF) is the same line.
    expect(parse([korea, `${korea}\r`]).checks.dupes.get(period)).toEqual({ group: 1, item: 1 });
  });

  it("sums every SITC 553 line into the month's group total (and Korea's) for the ABS check, but banks 553.20's only", () => {
    const r = parse([korea, perfume, perfume]);
    expect(korean(r.r)).toBe(Number(f[fob]));
    expect(r.checks.group.get(period)).toBeCloseTo(Number(f[fob]) + 1000, 6);
    expect(r.checks.korea.get(period)).toBeCloseTo(Number(f[fob]) + 1000, 6);
    expect(r.checks.dupes.get(period)).toEqual({ group: 1, item: 0 });
    // A good outside 553 is never read, whatever its columns hold.
    const soap = korea.replace(`"55320","${NFDH_COMMODITY_TEXT}"`, '"55410","Soap"');
    expect(soap.includes(NFDH_LINE_NEEDLE)).toBe(false);
    expect(parse([korea, soap]).checks.group.get(period)).toBe(Number(f[fob]));
  });

  it("stops at a country code the ABS's list does not hold — an aggregate would count twice, a recoded country split its series", () => {
    const r = parse([korea, korea.replace('"RKOR","Korea, Republic of (South)"', '"QQQQ","Somewhere new"')]);
    expect(r.r.ok).toBe(false);
    expect(!r.r.ok && r.r.reason).toMatch(/country code "QQQQ" \(\d{4}-\d{2}\) is not in the ABS's country list/);
    // Every code in both captured files is in it.
    expect(parseNfdhText(MONTHLY, nfdhMonthlyParser(FROM)).ok).toBe(true);
    expect(parseNfdhText(QUARTERLY, nfdhQuarterlyParser()).ok).toBe(true);
  });
});

describe("the total check against the ABS's own API (guard 4)", () => {
  const real = parseAbsMerchImp(readImportFixture(ABS_MERCH_IMP_FIXTURE));
  if (!real.ok) throw new Error(real.reason);

  it("reads the API's labelled CSV: the total and Korea's, month by month, in A$ (thousands × 1,000)", () => {
    expect(real.total.size).toBe(254);
    expect([...real.total.keys()][0]).toBe("2005-07");
    expect(real.total.get("2026-08")).toBe(398_758_000);
    expect(real.total.get("2021-05")).toBe(214_864_000);
    // May 2017: the item the ABS restricted that month (IMPORT_WITHHELD_MONTHS) is out of the API's total too.
    expect(real.total.get("2017-05")).toBe(106_661_000);
    expect(real.korea.get("2017-05")).toBe(651_000);
    const text = readImportFixture(ABS_MERCH_IMP_FIXTURE);
    expect(parseAbsMerchImp(text.replace(",3,Thousands,", ",6,Millions,"))).toMatchObject({ ok: false, reason: expect.stringMatching(/not A\$ thousands/) });
    expect(parseAbsMerchImp(text.replace("OBS_VALUE", "VALUE"))).toMatchObject({ ok: false, reason: "the ABS API's answer has no OBS_VALUE column" });
    expect(parseAbsMerchImp("")).toMatchObject({ ok: false });
  });

  // The file of 7 Jul 2026, read by the research on 16 Oct 2026: SITC 553 FOB in May 2021 with its exact duplicates, and without.
  const may2021 = (group: number) => ({ group: new Map([["2021-05", group]]), korea: new Map([["2021-05", 7_092_596.25]]), dupes: new Map([["2021-05", { group: 984, item: 739 }]]) });

  it("passes the month without its duplicates and stops it with them — 1.506 times the API's", () => {
    const ok = nfdhTotalCheck("monthly", may2021(214_694_729.08), real);
    expect(ok).toEqual({
      ok: true,
      note: "exact duplicate lines dropped: 2021-05 984 (739 of 55320); SITC 553 FOB against the ABS API's total: 0.9992 (2021-05) to 0.9992 (2021-05) over 1 months; Korea's 0.9994 (2021-05) to 0.9994 (2021-05), logged only",
    });
    expect(nfdhTotalCheck("monthly", may2021(323_563_284.16), real)).toEqual({
      ok: false,
      reason:
        "SITC 553 FOB against the ABS API's total is outside [0.99, 1.01]: 2021-05 1.5059 (1 of 1 months; all 1.5059 (2021-05) to 1.5059 (2021-05)); exact duplicate lines dropped: 2021-05 984 (739 of 55320)",
    });
    expect(ABS_TOTAL_BAND).toEqual([0.99, 1.01]);
  });

  it("refuses a month the API lacks; a quarter is checked against its three months, and one without them is named, not checked", () => {
    const later = { group: new Map([["2026-09", 1]]), korea: new Map(), dupes: new Map() };
    expect(nfdhTotalCheck("monthly", later, real)).toMatchObject({ ok: false, reason: expect.stringMatching(/has no SITC 553 total for 2026-09/) });
    const q2017 = [4, 5, 6].reduce((a, m) => a + real.total.get(`2017-0${m}`)!, 0);
    const quarters = { group: new Map([["2017-Q2", q2017 * 1.004], ["2004-Q4", 5]]), korea: new Map(), dupes: new Map() };
    const q = nfdhTotalCheck("quarterly", quarters, real);
    expect(q).toEqual({ ok: true, note: "no exact duplicate line; SITC 553 FOB against the ABS API's total: 1.0040 (2017-Q2) to 1.0040 (2017-Q2) over 1 quarters, each against its three months; not checked, no API months: 2004-Q4" });
    expect(nfdhTotalCheck("quarterly", { ...quarters, group: new Map([["2004-Q4", 5]]) }, real)).toMatchObject({ ok: false, reason: "no quarter of the file has an ABS API total to check it against" });
  });
});

/* ── The ZIP reader ─────────────────────────────────────────────────── */

describe("one CSV out of a ZIP on a web host, by byte ranges", () => {
  it("reads the directory from the tail — ZIP64 sizes included — and tags the entry by its own date and CRC-32", async () => {
    const host = memoryZipHost({ [NFDH_MONTHLY_URL]: MONTHLY_ZIP });
    const dir = await readZipDirectory(host, NFDH_MONTHLY_URL);
    if (!dir.ok) throw new Error("no directory");
    expect(dir.entries.map((e) => [e.name, e.size, e.method])).toEqual([[NFDH_MONTHLY_ENTRY, Buffer.byteLength(MONTHLY), 8]]);
    expect(dir.entries[0].modified).toBe("2026-07-07T12:03:12");
    expect(zipEntryTag("nfdh", dir.entries[0])).toBe(`nfdh:imports.csv@2026-07-07/${crc32(Buffer.from(MONTHLY)).toString(16).padStart(8, "0")}`);
    // A HEAD and one range — the last 65,633 bytes: an end record, a full-length comment and the ZIP64 records — nothing of the entry itself.
    expect(host.calls).toEqual([`HEAD ${NFDH_MONTHLY_URL}`, `GET ${NFDH_MONTHLY_URL} ${MONTHLY_ZIP.length - 65_633}-${MONTHLY_ZIP.length - 1}`]);
  });

  it("streams the entry in any chunking and hands on the header and the 553.20 lines only — the same parse as the whole text", async () => {
    const whole = parseNfdhText(MONTHLY, nfdhMonthlyParser(FROM));
    for (const chunk of [333, 4096, 64 * 1024]) {
      const host = memoryZipHost({ [NFDH_MONTHLY_URL]: MONTHLY_ZIP }, chunk);
      const dir = await readZipDirectory(host, NFDH_MONTHLY_URL);
      if (!dir.ok) throw new Error("no directory");
      const seen: string[] = [];
      const parser = nfdhMonthlyParser(FROM);
      const read = await streamZipEntryLines(host, NFDH_MONTHLY_URL, dir.size, dir.entries[0], NFDH_LINE_NEEDLE, {
        header: (l) => (seen.push(l), parser.header(l)),
        line: (l) => (seen.push(l), parser.line(l)),
      });
      expect(read).toEqual({ ok: true, bytes: Buffer.byteLength(MONTHLY) });
      expect(parser.done()).toEqual(whole);
      expect(seen.length).toBe(1 + MONTHLY.split("\n").filter((l) => l.includes(NFDH_LINE_NEEDLE)).length);
      expect(seen.every((l) => !l.endsWith("\r"))).toBe(true);
    }
  });

  it("finds an entry that is not the first, past a local header longer than the directory's", async () => {
    const host = memoryZipHost({ [NFDH_QUARTERLY_URL]: QUARTERLY_ZIP }, 4096);
    const dir = await readZipDirectory(host, NFDH_QUARTERLY_URL);
    if (!dir.ok) throw new Error("no directory");
    const entry = dir.entries.find((e) => e.name === NFDH_QUARTERLY_ENTRY)!;
    expect(entry.localOffset).toBeGreaterThan(0);
    const parser = nfdhQuarterlyParser();
    expect((await streamZipEntryLines(host, NFDH_QUARTERLY_URL, dir.size, entry, NFDH_LINE_NEEDLE, parser)).ok).toBe(true);
    expect(parser.done()).toEqual(parseNfdhText(QUARTERLY, nfdhQuarterlyParser()));
  });

  it("never reads a cut-off download as a whole file, never takes a whole archive for a range, and stops at a sink's reason", async () => {
    const dirOf = async (h: ZipHost) => {
      const d = await readZipDirectory(h, NFDH_MONTHLY_URL);
      if (!d.ok) throw new Error("no directory");
      return d;
    };
    const full = memoryZipHost({ [NFDH_MONTHLY_URL]: MONTHLY_ZIP });
    const d = await dirOf(full);
    // The stream ends early: inflation fails, or the length is short — a throw, the caller's `error`.
    const cut: ZipHost = { ...full, stream: (u, a) => full.stream(u, a, a + 50_000) };
    await expect(streamZipEntryLines(cut, NFDH_MONTHLY_URL, d.size, d.entries[0], NFDH_LINE_NEEDLE, nfdhMonthlyParser(FROM))).rejects.toThrow();
    // A host that ignores the range (HTTP 200) is refused at the first read.
    const ignoring: ZipHost = { ...full, bytes: async () => ({ status: 200, bytes: null }) };
    expect(await readZipDirectory(ignoring, NFDH_MONTHLY_URL)).toMatchObject({ ok: false, http: 200 });
    // Not a ZIP at all.
    expect(await readZipDirectory(memoryZipHost({ [NFDH_MONTHLY_URL]: Buffer.from("<html>moved</html>") }), NFDH_MONTHLY_URL)).toMatchObject({ ok: false, layout: "no ZIP end record in the file's tail" });
    // The parser's reason stops the stream, and comes back as the layout.
    const stop = await streamZipEntryLines(full, NFDH_MONTHLY_URL, d.size, d.entries[0], NFDH_LINE_NEEDLE, { header: () => "no thanks", line: () => null });
    expect(stop).toEqual({ ok: false, layout: "no thanks" });
  });

  it("the download cut short — a stored entry, or a deflated one cut on a block boundary — throws, never reads its last line as a layout change", async () => {
    const bytes = Buffer.from(MONTHLY, "utf8");
    // Halfway, on a line of 553.20's, so the stored cut leaves half a line holding the needle.
    const mid = bytes.indexOf(NFDH_LINE_NEEDLE, bytes.length >> 1) + 5;
    const lineEnd = bytes.indexOf(0x0a, mid) + 1;
    const stored = makeZip([{ name: NFDH_MONTHLY_ENTRY, text: MONTHLY }], { stored: true });
    const split = makeZip([{ name: NFDH_MONTHLY_ENTRY, text: MONTHLY }], { splitAt: lineEnd });
    for (const [zip, keep, why] of [
      [stored, mid, /inflated to \d+ bytes, its directory says \d+ — the download was cut short/],
      [split, splitBlockBytes(MONTHLY, lineEnd), /cut short|unexpected end of file/],
    ] as const) {
      const full = memoryZipHost({ [NFDH_MONTHLY_URL]: zip });
      const d = await readZipDirectory(full, NFDH_MONTHLY_URL);
      if (!d.ok) throw new Error("no directory");
      // The whole file reads; the stream stopping, with no error, after `keep` bytes of the entry's data does not.
      expect(await streamZipEntryLines(full, NFDH_MONTHLY_URL, d.size, d.entries[0], NFDH_LINE_NEEDLE, nfdhMonthlyParser(FROM))).toEqual({ ok: true, bytes: bytes.length });
      const cut: ZipHost = { ...full, stream: (u, a) => full.stream(u, a, a + 30 + NFDH_MONTHLY_ENTRY.length + keep - 1) };
      await expect(streamZipEntryLines(cut, NFDH_MONTHLY_URL, d.size, d.entries[0], NFDH_LINE_NEEDLE, nfdhMonthlyParser(FROM))).rejects.toThrow(why);
      // In the refresh: that file's error (not a layout change), and nothing written.
      const store = memoryStore();
      const s = await runImportRefresh({ ...quick, store, au: true, zipHost: cut });
      expect(s.sources[0]).toMatchObject({ source: "nfdh", status: "error", upserted: 0, files: [] });
      expect(s.sources[0].note).toMatch(/^monthly: not read \(/);
      expect(store.obs.size).toBe(0);
      expect(store.runs.map((r) => r.status)).toEqual(["error"]);
    }
  });
});

/* ── The refresh's Australian run ───────────────────────────────────── */

function memoryStore(opts: { quarters?: boolean } = {}): ImportStore & { obs: Map<string, ImportObsRow>; qtr: Map<string, ImportQtrRow>; runs: ImportRunRow[] } {
  const obs = new Map<string, ImportObsRow>();
  const qtr = new Map<string, ImportQtrRow>();
  const runs: ImportRunRow[] = [];
  return {
    obs,
    qtr,
    runs,
    readMonths: async (q) =>
      [...obs.values()].filter((r) => r.source === q.source && r.reporter === q.reporter && q.periods.includes(r.period)).map((r) => ({ partner: r.partner, period: r.period, value: r.value, ...(q.kg ? { kg: r.kg ?? null } : {}) })),
    upsertObs: async (rows) => {
      for (const r of rows) obs.set(`${r.source}|${r.reporter}|${r.partner}|${r.period}`, r);
    },
    putRun: async (r) => void runs.unshift(r),
    readRuns: async () => runs,
    kgStored: async () => true,
    ...(opts.quarters === false
      ? {}
      : {
          readQuarters: async (q: { quarters: string[] }) => [...qtr.values()].filter((r) => q.quarters.includes(r.quarter)).map((r) => ({ partner: r.partner, quarter: r.quarter, value: r.value })),
          upsertQtr: async (rows: ImportQtrRow[]) => {
            for (const r of rows) qtr.set(`${r.partner}|${r.quarter}`, r);
          },
        }),
  };
}

const HOST_FILES = { [NFDH_MONTHLY_URL]: MONTHLY_ZIP, [NFDH_QUARTERLY_URL]: QUARTERLY_ZIP };
/** The ABS API's answer for the two captured files: their own SITC 553 sums (only 553.20's lines were kept), so the total check passes. */
const ABS_ANSWER = absAnswerFor({ monthly: MONTHLY, quarterly: QUARTERLY });
const quick = { jpYears: [], eu: false, sleep: async () => {}, fetchText: absFetch(ABS_ANSWER), nfdhMonthlyFrom: NFDH_MONTHLY_FIXTURE_FROM };
/** Only the ABS API's URL is ever fetched by Australia's run (the NFDH files come through the ZIP host). */
const fetchUrlOnly = (calls: string[]) => calls.every((u) => u === ABS_MERCH_IMP_URL);

describe("runImportRefresh — Australia", () => {
  it("reads both files, stores the months and the quarters apart, names each entry — and a re-run downloads nothing", async () => {
    const store = memoryStore();
    const host = memoryZipHost(HOST_FILES);
    const first = await runImportRefresh({ ...quick, store, au: true, auQuarterly: true, zipHost: host });
    const run = first.sources[0];
    // Per file a HEAD, a directory range and the stream; one ABS API call for both, before the first stream.
    expect(run).toMatchObject({ source: "nfdh", status: "ok", newestPeriod: "2026-04", calls: 7 });
    expect(run.files).toEqual([expect.stringMatching(/^nfdh:imports\.csv@2026-07-07\/[0-9a-f]{8}$/), expect.stringMatching(/^nfdh:qtr_imports\.csv@2026-07-07\/[0-9a-f]{8}$/)]);
    expect(store.obs.size).toBe(nfdhFixtureRows().length);
    expect(store.qtr.size).toBe(nfdhFixtureQuarters().length);
    // Months in kb_import_obs, in AUD, with no weight; quarters only in kb_import_qtr.
    expect([...store.obs.values()].every((r) => r.source === "nfdh" && r.reporter === "AU" && r.currency === "AUD" && r.kg === null && /^\d{4}-\d{2}$/.test(r.period))).toBe(true);
    expect([...store.qtr.values()].every((r) => /^\d{4}-Q[1-4]$/.test(r.quarter) && r.currency === "AUD")).toBe(true);
    expect(store.runs).toHaveLength(1);
    const streams = host.calls.filter((c) => c.endsWith("(stream)")).length;
    expect(streams).toBe(2);

    const again = await runImportRefresh({ ...quick, store, au: true, auQuarterly: true, zipHost: host });
    expect(again.sources[0]).toMatchObject({ status: "up_to_date", calls: 4, toWrite: 0 });
    expect(host.calls.filter((c) => c.endsWith("(stream)")).length).toBe(streams);
    // Forced, each file is read again — and, unchanged, nothing is written.
    const forced = await runImportRefresh({ ...quick, store, au: true, auQuarterly: true, zipHost: host, force: true });
    expect(forced.sources[0]).toMatchObject({ status: "up_to_date", toWrite: 0 });
    expect(forced.sources[0].unchanged).toBe(store.obs.size + store.qtr.size);
  });

  it("an unchanged file whose tag is older than the runs read is looked up by its tag, and not downloaded again", async () => {
    const store = memoryStore();
    const host = memoryZipHost(HOST_FILES);
    await runImportRefresh({ ...quick, store, au: true, zipHost: host });
    const streams = host.calls.filter((c) => c.endsWith("(stream)")).length;
    expect(streams).toBe(1);
    const tag = store.runs[0].files[0];
    // Two hundred newer runs of the other sources push Australia's out of the newest runs the refresh reads.
    for (let i = 0; i < 200; i++) store.runs.unshift({ source: "estat", status: "up_to_date", newestPeriod: null, calls: 1, files: [`2026:x${i}@2026-08-01`], upserted: 0, note: null });
    const lookups: string[] = [];
    const windowed: ImportStore = {
      ...store,
      readRuns: async (limit = 50) => store.runs.slice(0, limit),
      fileBanked: async (source, t) => {
        lookups.push(`${source} ${t}`);
        return store.runs.some((r) => r.source === source && r.status !== "layout_changed" && r.files.includes(t));
      },
    };
    const again = await runImportRefresh({ ...quick, store: windowed, au: true, zipHost: host });
    expect(lookups).toEqual([`nfdh ${tag}`]);
    expect(again.sources[0]).toMatchObject({ status: "up_to_date", toWrite: 0 });
    expect(host.calls.filter((c) => c.endsWith("(stream)")).length).toBe(streams);
    // A failed lookup is the store's error: the file is not read.
    const failing = await runImportRefresh({ ...quick, store: { ...windowed, fileBanked: async () => Promise.reject(new Error("kb_import_runs read: timeout")) }, au: true, zipHost: host });
    expect(failing.storeError).toBe("kb_import_runs read: timeout");
    expect(host.calls.filter((c) => c.endsWith("(stream)")).length).toBe(streams);
    // Without the lookup, the same window downloads the file again (the store before it).
    const { fileBanked: _, ...bare } = windowed;
    await runImportRefresh({ ...quick, store: bare, au: true, zipHost: host });
    expect(host.calls.filter((c) => c.endsWith("(stream)")).length).toBe(streams + 1);
  });

  it("keeps the per-host gap as `call` does — from the end of one request (a stream's body read out) to the start of the next", async () => {
    // A slow host on a fake clock: every request takes 7 s, every chunk of a body 1 s; `sleep` advances the same clock.
    let t = 0;
    const raw = memoryZipHost(HOST_FILES);
    const spans: { start: number; end: number }[] = [];
    const slow: ZipHost = {
      size: async (url) => {
        const span = { start: t, end: 0 };
        spans.push(span);
        t += 7_000;
        const a = await raw.size(url);
        span.end = t;
        return a;
      },
      bytes: async (url, a, b) => {
        const span = { start: t, end: 0 };
        spans.push(span);
        t += 7_000;
        const r = await raw.bytes(url, a, b);
        span.end = t;
        return r;
      },
      stream: async (url, a, b) => {
        const span = { start: t, end: 0 };
        spans.push(span);
        t += 7_000;
        const r = await raw.stream(url, a, b);
        const body = r.body!;
        return {
          ...r,
          body: (async function* () {
            try {
              for await (const c of body) {
                t += 1_000;
                yield c;
              }
            } finally {
              span.end = t;
            }
          })(),
        };
      },
    };
    const s = await runImportRefresh({ ...quick, store: memoryStore(), au: true, auQuarterly: true, zipHost: slow, clock: () => t, sleep: async (ms) => void (t += ms) });
    expect(s.sources[0].status).toBe("ok");
    expect(spans).toHaveLength(6);
    for (let k = 1; k < spans.length; k++) expect(spans[k].start - spans[k - 1].end).toBeGreaterThanOrEqual(IMPORT_CALL_GAP_MS);
  });

  it("dry: reads and plans, writes nothing — not even a run row", async () => {
    const store = memoryStore();
    const planned: ImportObsRow[] = [];
    const plannedQ: ImportQtrRow[] = [];
    const s = await runImportRefresh({ ...quick, store, au: true, auQuarterly: true, zipHost: memoryZipHost(HOST_FILES), dry: true, onPlan: (r) => void planned.push(...r), onPlanQtr: (r) => void plannedQ.push(...r) });
    expect(s.sources[0]).toMatchObject({ status: "ok", upserted: 0, toWrite: planned.length + plannedQ.length });
    expect(store.obs.size + store.qtr.size + store.runs.length).toBe(0);
    expect(plannedQ.length).toBe(nfdhFixtureQuarters().length);
  });

  it("a layout it does not know writes nothing for that file and is layout_changed; a throttle stops Australia before the quarterly file", async () => {
    const store = memoryStore();
    const odd = makeZip([{ name: NFDH_MONTHLY_ENTRY, text: MONTHLY.replace("valuefob", "fob") }]);
    const s = await runImportRefresh({ ...quick, store, au: true, auQuarterly: true, zipHost: memoryZipHost({ ...HOST_FILES, [NFDH_MONTHLY_URL]: odd }) });
    // One file changed and the other read: partial, as for a Japanese year (the cron, which reads the monthly file alone, goes red)
    // — and the backfill, which reads both, exits 1: no Australian month is stored, so the board has no block.
    expect(s.sources[0].status).toBe("partial");
    expect(importBackfillFailed(s, { dry: false })).toBe(true);
    expect(s.sources[0].note).toMatch(/^monthly \(nfdh:imports\.csv@[^)]+\): unexpected monthly header/);
    const alone = await runImportRefresh({ ...quick, store: memoryStore(), au: true, zipHost: memoryZipHost({ [NFDH_MONTHLY_URL]: odd }) });
    expect(alone.sources[0].status).toBe("layout_changed");
    expect(store.obs.size).toBe(0);
    // The quarterly file was still read and stored: one file's layout never holds up the other.
    expect(store.qtr.size).toBe(nfdhFixtureQuarters().length);

    const throttled: ZipHost = { ...memoryZipHost(HOST_FILES), size: async () => ({ status: 429, size: null }) };
    const t = await runImportRefresh({ ...quick, store: memoryStore(), au: true, auQuarterly: true, zipHost: throttled });
    expect(t.sources[0]).toMatchObject({ status: "throttled", calls: 1 });
    // No answer at all: that file's error, named.
    const down: ZipHost = { ...memoryZipHost(HOST_FILES), size: async () => Promise.reject(new TypeError("fetch failed", { cause: Object.assign(new Error("ECONNRESET"), { code: "ECONNRESET" }) })) };
    const e = await runImportRefresh({ ...quick, store: memoryStore(), au: true, zipHost: down });
    expect(e.sources[0]).toMatchObject({ status: "error" });
    expect(e.sources[0].note).toBe("monthly: not read (fetch failed (ECONNRESET))");
  });

  it("the backfill exits 1 whenever the quarterly file fails after the months are banked — for any reason — and only then", async () => {
    const quarterlyFails: [string, (h: ZipHost) => ZipHost][] = [
      // The ~420 MB stream cut short (a reset, the timeout): its body throws mid-read.
      [
        "a stream that dies",
        (h) => ({
          ...h,
          stream: async (url, a, b) => {
            const r = await h.stream(url, a, b);
            if (url !== NFDH_QUARTERLY_URL || !r.body) return r;
            const body = r.body;
            return {
              ...r,
              body: (async function* () {
                let n = 0;
                for await (const c of body) {
                  if (++n > 1) throw new TypeError("fetch failed", { cause: Object.assign(new Error("ECONNRESET"), { code: "ECONNRESET" }) });
                  yield c;
                }
                throw new TypeError("terminated");
              })(),
            };
          },
        }),
      ],
      // No answer at all for its directory.
      ["no answer", (h) => ({ ...h, size: async (url) => (url === NFDH_QUARTERLY_URL ? Promise.reject(new TypeError("fetch failed")) : h.size(url)) })],
      // A throttle on it.
      ["a throttle", (h) => ({ ...h, size: async (url) => (url === NFDH_QUARTERLY_URL ? { status: 429, size: null } : h.size(url)) })],
      // A server error on it.
      ["a 503", (h) => ({ ...h, size: async (url) => (url === NFDH_QUARTERLY_URL ? { status: 503, size: null } : h.size(url)) })],
    ];
    for (const [why, wrap] of quarterlyFails) {
      const store = memoryStore();
      const s = await runImportRefresh({ ...quick, store, au: true, auQuarterly: true, zipHost: wrap(memoryZipHost(HOST_FILES)) });
      expect(store.obs.size, why).toBeGreaterThan(0);
      expect(store.qtr.size, why).toBe(0);
      expect(s.sources[0].status, why).not.toBe("ok");
      expect(importBackfillFailed(s, { dry: false }), why).toBe(true);
      expect(importBackfillFailed(s, { dry: true }), why).toBe(true);
    }
    // Its layout changed: the months stored, the quarters not.
    const oddQ = makeZip([{ name: NFDH_QUARTERLY_ENTRY, text: QUARTERLY.replace("valuefob", "fob") }]);
    const layoutStore = memoryStore();
    const l = await runImportRefresh({ ...quick, store: layoutStore, au: true, auQuarterly: true, zipHost: memoryZipHost({ ...HOST_FILES, [NFDH_QUARTERLY_URL]: oddQ }) });
    expect([layoutStore.obs.size > 0, layoutStore.qtr.size, l.sources[0].status]).toEqual([true, 0, "partial"]);
    expect(importBackfillFailed(l, { dry: false })).toBe(true);
    // The call cap reached before it (the monthly file's HEAD, range, ABS API call and stream: 4).
    const capStore = memoryStore();
    const capped = await runImportRefresh({ ...quick, store: capStore, au: true, auQuarterly: true, zipHost: memoryZipHost(HOST_FILES), maxCalls: 4 });
    expect([capStore.obs.size > 0, capStore.qtr.size, capped.sources[0].status]).toEqual([true, 0, "partial"]);
    expect(importBackfillFailed(capped, { dry: false })).toBe(true);
    // Both read, or both already banked: success.
    const whole = memoryStore();
    const ok = await runImportRefresh({ ...quick, store: whole, au: true, auQuarterly: true, zipHost: memoryZipHost(HOST_FILES) });
    expect(ok.sources[0].status).toBe("ok");
    expect(importBackfillFailed(ok, { dry: false })).toBe(false);
    const again = await runImportRefresh({ ...quick, store: whole, au: true, auQuarterly: true, zipHost: memoryZipHost(HOST_FILES) });
    expect(again.sources[0].status).toBe("up_to_date");
    expect(importBackfillFailed(again, { dry: false })).toBe(false);
  });

  it("before scripts/kbeauty-imports-koreas-share.sql: the store's refusal is not_configured, and no run row is written", async () => {
    const store = memoryStore();
    const refusal = 'kb_import_obs upsert failed: new row for relation "kb_import_obs" violates check constraint "kb_import_obs_source_check"';
    store.upsertObs = async () => {
      throw new Error(refusal);
    };
    store.putRun = async () => {
      throw new Error('kb_import_runs insert failed: new row for relation "kb_import_runs" violates check constraint "kb_import_runs_source_check"');
    };
    const s = await runImportRefresh({ ...quick, store, au: true, auQuarterly: true, zipHost: memoryZipHost(HOST_FILES) });
    expect(s.sources[0].status).toBe("not_configured");
    expect(s.sources[0].note).toMatch(/run scripts\/kbeauty-imports-koreas-share\.sql/);
    expect(s.storeError).toBeUndefined();
    expect(s.runsRecorded).toBe(0);
    expect(storeRefusesAu(refusal)).toBe(true);
    expect(storeRefusesAu("kb_import_qtr upsert: import tables not provisioned — run scripts/kbeauty-imports.sql (Could not find the table 'public.kb_import_qtr' in the schema cache)")).toBe(true);
    expect(storeRefusesAu("kb_import_obs upsert failed: connection reset")).toBe(false);
    // A store with no quarter table at all reads the months and names what it could not hold — and the run is not green:
    // `refused`, so the backfill exits 1 while the history is missing.
    const noQ = memoryStore({ quarters: false });
    const q = await runImportRefresh({ ...quick, store: noQ, au: true, auQuarterly: true, zipHost: memoryZipHost(HOST_FILES) });
    expect(q.sources[0].status).toBe("refused");
    expect(q.sources[0].note).toMatch(/quarterly: this store has no kb_import_qtr$/);
    expect(importBackfillFailed(q, { dry: false })).toBe(true);
    // The same when the quarter table is refused by the store after the months were banked (the SQL run only in part).
    const partSql = memoryStore();
    partSql.readQuarters = async () => {
      throw new Error("kb_import_qtr read: import tables not provisioned — run scripts/kbeauty-imports.sql (Could not find the table 'public.kb_import_qtr' in the schema cache)");
    };
    const p = await runImportRefresh({ ...quick, store: partSql, au: true, auQuarterly: true, zipHost: memoryZipHost(HOST_FILES) });
    expect(p.sources[0].status).toBe("refused");
    expect(p.sources[0].note).toMatch(/quarterly: the store refuses Australia's rows/);
    expect(partSql.obs.size).toBeGreaterThan(0);
    expect(importBackfillFailed(p, { dry: false })).toBe(true);
  });

  it("writes nothing of a file that fails the ABS total check, or holds an unknown country code — and names why in the run row", async () => {
    // The API's totals 3% below the file's: every month is outside the band.
    const store = memoryStore();
    const off = await runImportRefresh({ ...quick, store, au: true, zipHost: memoryZipHost(HOST_FILES), fetchText: absFetch(absAnswerFor({ monthly: MONTHLY }, 0.97)) });
    expect(off.sources[0].status).toBe("layout_changed");
    expect(off.sources[0].note).toMatch(/^monthly \(nfdh:imports\.csv@[^)]+\): SITC 553 FOB against the ABS API's total is outside \[0\.99, 1\.01\]: 2024-01 1\.03\d\d, /);
    expect(store.obs.size + store.runs.filter((r) => r.status !== "layout_changed").length).toBe(0);
    // A month the file holds twice over (its lines duplicated) — what the file of 7 Jul 2026 did in May 2021 — is caught by
    // the exact-duplicate rule first: the same file read whole, its months as the clean file's, the drops in the note.
    const lines = MONTHLY.split("\n");
    const may = lines.filter((l) => l.startsWith('"May 2025"'));
    const doubled = makeZip([{ name: NFDH_MONTHLY_ENTRY, text: [...lines, ...may].join("\n") }]);
    const dStore = memoryStore();
    const d = await runImportRefresh({ ...quick, store: dStore, au: true, zipHost: memoryZipHost({ [NFDH_MONTHLY_URL]: doubled }) });
    expect(d.sources[0].status).toBe("ok");
    expect(d.sources[0].note).toMatch(new RegExp(`; exact duplicate lines dropped: 2025-05 ${may.length} \\(${may.length} of 55320\\); SITC 553 FOB against the ABS API's total: 1\\.0000 \\(\\d{4}-\\d{2}\\) to 1\\.0000 \\(\\d{4}-\\d{2}\\) over 28 months; Korea's 1\\.0000 `));
    expect([...dStore.obs.values()].map((r) => r.value)).toEqual(nfdhFixtureRows().map((r) => r.value));
    // An unknown origin code: the file stops, nothing written.
    const korea = lines.find((l) => l.includes('"RKOR"') && l.includes(NFDH_LINE_NEEDLE))!;
    const unknown = makeZip([{ name: NFDH_MONTHLY_ENTRY, text: [...lines, korea.replace('"RKOR","Korea, Republic of (South)"', '"QQQQ","Somewhere new"')].join("\n") }]);
    const uStore = memoryStore();
    const u = await runImportRefresh({ ...quick, store: uStore, au: true, zipHost: memoryZipHost({ [NFDH_MONTHLY_URL]: unknown }) });
    expect(u.sources[0].status).toBe("layout_changed");
    expect(u.sources[0].note).toMatch(/country code "QQQQ" .* is not in the ABS's country list/);
    expect(uStore.obs.size).toBe(0);
  });

  it("never streams a file it cannot check: the ABS API unreachable is an error, throttled stops, another layout is layout_changed", async () => {
    const run = async (fetchText: ReturnType<typeof absFetch>) => {
      const host = memoryZipHost(HOST_FILES);
      const store = memoryStore();
      const s = await runImportRefresh({ ...quick, store, au: true, auQuarterly: true, zipHost: host, fetchText });
      return { s: s.sources[0], streams: host.calls.filter((c) => c.endsWith("(stream)")).length, stored: store.obs.size + store.qtr.size, asked: fetchText.calls.length };
    };
    const down = absFetch(ABS_ANSWER);
    const failing = Object.assign(async (url: string) => (down.calls.push(url), Promise.reject(new TypeError("fetch failed", { cause: Object.assign(new Error("ETIMEDOUT"), { code: "ETIMEDOUT" }) }))), { calls: down.calls });
    const e = await run(failing as unknown as ReturnType<typeof absFetch>);
    // One call a run, shared: the quarterly file meets the same failure without a second call.
    expect(e).toMatchObject({ streams: 0, stored: 0, asked: 1 });
    expect(e.s.status).toBe("error");
    expect(e.s.note).toMatch(/^monthly \(nfdh:imports\.csv@[^)]+\): the total check against the ABS API could not be made: no answer \(fetch failed \(ETIMEDOUT\)\); quarterly \(/);
    const t = await run(absFetch("", 429));
    expect(t).toMatchObject({ streams: 0, stored: 0, asked: 1 });
    expect(t.s.status).toBe("throttled");
    expect(t.s.note).toMatch(/HTTP 429 — stopped$/);
    const l = await run(absFetch(ABS_ANSWER.replace(/,3,Thousands,/g, ",6,Millions,")));
    expect(l).toMatchObject({ streams: 0, stored: 0 });
    expect(l.s.status).toBe("layout_changed");
    expect(fetchUrlOnly(down.calls)).toBe(true);
  });

  it("stores a new file's months past the Table 92 check and names them as waiting; refuses a file whose months do not start with Jul 2020", async () => {
    const lines = MONTHLY.split("\n").filter((l) => l.length);
    const may = lines.filter((l) => l.startsWith('"April 2026",') && l.includes(NFDH_LINE_NEEDLE)).map((l) => l.replace('"April 2026",', '"May 2026",'));
    const longer = [...lines, ...may].join("\n");
    const store = memoryStore();
    const s = await runImportRefresh({
      ...quick,
      store,
      au: true,
      zipHost: memoryZipHost({ [NFDH_MONTHLY_URL]: makeZip([{ name: NFDH_MONTHLY_ENTRY, text: longer }], { zip64: true }) }),
      fetchText: absFetch(absAnswerFor({ monthly: longer })),
    });
    expect(s.sources[0]).toMatchObject({ source: "nfdh", status: "ok", newestPeriod: "2026-05" });
    expect(s.sources[0].note).toMatch(/; not shown until 5368\.0 Table 92 is checked for them and importRules\.AU_TABLE92_CHECKED_THROUGH \(2026-04\) is raised: 2026-05 to 2026-05$/);
    expect([...store.obs.values()].some((r) => r.period === "2026-05")).toBe(true);
    // Stored, not shown: the block still ends with Apr 2026.
    const rows = [...store.obs.values()].map((r) => ({ reporter: r.reporter, partner: r.partner, period: r.period, value: r.value }));
    expect(buildMarketView(marketDecl("AU"), rows)!.newest).toBe("2026-04");
    // The file as the cron reads it must start with Jul 2020: the trimmed capture (from Jan 2024) is refused, nothing written.
    const strict = memoryStore();
    const r = await runImportRefresh({ ...quick, nfdhMonthlyFrom: undefined, store: strict, au: true, zipHost: memoryZipHost(HOST_FILES) });
    expect(r.sources[0]).toMatchObject({ source: "nfdh", status: "layout_changed", upserted: 0 });
    expect(r.sources[0].note).toMatch(/published months start with 2024-01, not 2020-07/);
    expect(strict.obs.size).toBe(0);
  });

  it("a file whose link answers 404 or 410 has moved: layout_changed (red), never a quiet error", async () => {
    for (const status of [404, 410]) {
      const gone: ZipHost = { ...memoryZipHost(HOST_FILES), size: async () => ({ status, size: null }) };
      const s = await runImportRefresh({ ...quick, store: memoryStore(), au: true, zipHost: gone });
      expect(s.sources[0].status).toBe("layout_changed");
      expect(s.sources[0].note).toBe(`monthly: HEAD answered HTTP ${status} — the file has moved; find its new link on the dataset's page by hand`);
    }
  });

  it("plans quarter writes by the months' rule: new or changed values, and a zero for an origin a quarter no longer lists", () => {
    const plan = planQtrWrites([{ partner: "RKOR", quarter: "2019-Q1", value: 5 }], ["2019-Q1"], [
      { partner: "RKOR", quarter: "2019-Q1", value: 5 },
      { partner: "FRAN", quarter: "2019-Q1", value: 3 },
    ]);
    expect(plan).toEqual({ rows: [{ source: "nfdh", reporter: "AU", partner: "FRAN", hs: "3304", quarter: "2019-Q1", value: 0, currency: "AUD" }], unchanged: 1 });
  });
});

/* ── The fold: Australia's block, its quarterly years ───────────────── */

describe("Australia's block, from the captured files", () => {
  const payload = buildImportPayload({ rows: nfdhFixtureRows(), quarters: nfdhFixtureQuarters(), now: new Date("2026-10-19T00:00:00Z"), source: "fixture", provisioned: false });
  const au = payload.markets.find((m) => m.reporter === "AU")!;

  it("states the headline — share, rank and change — in Australian dollars against Australian dollars", () => {
    expect(au.title).toBe("Australia · imports by country of origin, all origins");
    expect(au.text.figure).toBe("15.4% of Australia's make-up and skin-care imports · 12 months to Apr 2026");
    expect(au.text.rank).toBe("2nd of all origins");
    expect(au.text.change).toBe("+3.2pp of share on the 12 months to Apr 2025 (12.2%)");
    expect(au.text.readsAs[0]).toBe("Behind the US (21.5%).");
    expect(au.others.map((o) => o.name)).toEqual(["US", "France"]);
    // The latest window ends with the newest month the file holds — never a month named by hand.
    expect(au.newest).toBe("2026-04");
    // Its sub-line says where its months come from and the newest month shown — composed for the page to print — and nothing
    // of when or how often the file is replaced: the dataset is listed as monthly, and no record gives an interval. Never who is
    // late: the ABS's own API carries SITC 553 to Aug 2026 (the fixture), but the ABS does not release 553.20 by country itself,
    // and the dataset's maintainer is the ABS.
    expect(au.subLine).toBe(
      "Coded SITC 553.20, which corresponds to HS 3304; the files the board reads carry no HS code. Read from the National Freight Data Hub's file of ABS figures; the block's newest month is Apr 2026.",
    );
    expect(au.subLine).not.toMatch(/republish|months after|late|irregular|no fixed time|replaced/i);
    const abs = parseAbsMerchImp(readImportFixture(ABS_MERCH_IMP_FIXTURE));
    expect(abs.ok && [...abs.total.keys()].sort().pop()).toBe("2026-08");
    const cut = buildImportPayload({ rows: nfdhFixtureRows().filter((r) => r.period <= "2025-12"), quarters: nfdhFixtureQuarters(), now: new Date("2026-10-19T00:00:00Z"), source: "fixture", provisioned: false });
    expect(cut.markets.find((m) => m.reporter === "AU")!.subLine).toMatch(/; the block's newest month is Dec 2025\.$/);
    // The other blocks' sub-lines are as they were.
    expect(marketDecl("JP").lagLine).toBeUndefined();
    // No row C (its weight is never read) and the ABS's attribution, word for word, as the block's source line.
    expect(au.weight).toBeNull();
    expect(au.notice).toBe(nfdhSourceLine(false));
    expect(au.notice!.startsWith(NFDH_ATTRIBUTION)).toBe(true);
    expect(nfdhSourceLine(false)).toBe(
      "Based on Australian Bureau of Statistics data (International Merchandise Trade), as published on the National Freight Data Hub, Department of Infrastructure; CC BY 3.0 AU. FOB value; shares computed by Mooboard.",
    );
  });

  it("draws 2019 from the quarterly history and 2024–2025 from the months; the long run spans them; re-imports are never ranked", () => {
    expect(au.years.map((y) => [y.label, Math.round(y.korea * 1000) / 10, y.rank.n])).toEqual([
      ["2019", 4.8, 6],
      ["2024", 10.8, 4],
      ["2025", 14.6, 2],
    ]);
    expect(au.text.longRun).toBe("2019: 4.8% (6th) → 2025: 14.6% (2nd).");
    for (const p of [...au.years, au.latest]) expect(p.rank.ahead).not.toContain("Australia (re-imports)");
    expect(JSON.stringify(au.fell)).not.toMatch(/AUST|re-imports/);
  });

  it("as served while the quarterly history is not shown (AU_QUARTERS_SHIPPED off): its months alone — years from the first whole one, the same windows", () => {
    expect(AU_QUARTERS_SHIPPED).toBe(false);
    const served = buildImportPayload({ rows: nfdhFixtureRows(), now: new Date("2026-10-19T00:00:00Z"), source: "fixture", provisioned: false }).markets.find((m) => m.reporter === "AU")!;
    expect(served.years.map((y) => y.label)).toEqual(["2024", "2025"]);
    expect(served.text.longRun).toBe("2024: 10.8% (4th) → 2025: 14.6% (2nd).");
    expect([served.text.figure, served.text.rank, served.text.change, served.subLine]).toEqual([au.text.figure, au.text.rank, au.text.change, au.subLine]);
    expect(served.fell?.find((f) => f.span === "year")).toEqual(au.fell?.find((f) => f.span === "year"));
  });

  it("shows no month past the Table 92 check (AU_TABLE92_CHECKED_THROUGH): a newer file's months wait, and change nothing, until it is raised", () => {
    expect(AU_TABLE92_CHECKED_THROUGH).toBe("2026-04");
    expect(IMPORT_SHOWN_THROUGH).toEqual({ AU: "2026-04" });
    // Three more months, Korea's value doubled in them: stored, never read by the fold.
    const later = nfdhFixtureRows()
      .filter((r) => r.period === "2026-04")
      .flatMap((r) => ["2026-05", "2026-06", "2026-07"].map((period) => ({ ...r, period, value: r.partner === NFDH_KOREA ? r.value * 2 : r.value })));
    const now = new Date("2026-10-19T00:00:00Z");
    const without = buildImportPayload({ rows: nfdhFixtureRows(), now, source: "fixture", provisioned: false });
    const withLater = buildImportPayload({ rows: [...nfdhFixtureRows(), ...later], now, source: "fixture", provisioned: false });
    expect(withLater).toEqual(without);
    expect(withLater.markets.find((m) => m.reporter === "AU")!.newest).toBe("2026-04");
    // Only Australia's months wait: no other market has a limit.
    expect(Object.keys(IMPORT_SHOWN_THROUGH)).toEqual(["AU"]);
    // Only months after it: a month on or before it that a newer file restates is shown with its new value once stored,
    // as the Reference says (aboutData's Table 92 line).
    const restated = nfdhFixtureRows().map((r) => (r.period === "2026-04" && r.partner === NFDH_KOREA ? { ...r, value: r.value * 2 } : r));
    const withRestated = buildImportPayload({ rows: [...restated, ...later], now, source: "fixture", provisioned: false });
    const auOf = (p: typeof without) => p.markets.find((m) => m.reporter === "AU")!;
    expect(auOf(withRestated).newest).toBe("2026-04");
    expect(auOf(withRestated).latest.korea).toBeGreaterThan(auOf(without).latest.korea);
  });
});

describe("Australia's quarters in the fold", () => {
  const AU = marketDecl("AU");
  /** Months from `from` to `to`, each with these values by origin. */
  const months = (from: string, to: string, v: Record<string, number>): ImportObs[] => {
    const out: ImportObs[] = [];
    for (let p = from; p <= to; p = addMonths(p, 1)) for (const [partner, value] of Object.entries(v)) out.push({ reporter: "AU", partner, period: p, value });
    return out;
  };
  const quarters = (year: number, qs: number[], v: Record<string, number>): ImportQtrObs[] => qs.flatMap((q) => Object.entries(v).map(([partner, value]) => ({ reporter: "AU" as const, partner, quarter: `${year}-Q${q}`, value })));

  it("makes a year of the quarterly file's first half and the monthly file's second — 2020 — and never a window of quarters", () => {
    const rows = months("2020-07", "2021-12", { RKOR: 10, USA: 30 });
    const q = [...quarters(2019, [1, 2, 3, 4], { RKOR: 3, USA: 27 }), ...quarters(2020, [1, 2], { RKOR: 30, USA: 60 })];
    const v = buildMarketView(AU, rows, q)!;
    // 2020: Korea 2×30 + 6×10 = 120 of 2×90 + 6×40 = 420.
    expect(v.years.map((y) => [y.label, Math.round(y.korea * 1000) / 1000])).toEqual([
      ["2019", 0.1],
      ["2020", Math.round((120 / 420) * 1000) / 1000],
      ["2021", 0.25],
    ]);
    // The windows start with the months: 12 months to Dec 2021, and none a year earlier (Jul 2020 is the first month).
    expect(v.latest.end).toBe("2021-12");
    expect(v.prior).toBeNull();
    expect(v.text.change).toBeNull();
  });

  it("takes a quarter only where none of its months is stored — never a quarter with some of its months beside it — and no year before Nov 2005", () => {
    const rows = months("2020-08", "2021-12", { RKOR: 10, USA: 30 });
    const q = [...quarters(2020, [1, 2, 3], { RKOR: 30, USA: 60 })];
    // Jul 2020 missing: the Sep quarter has two of its months, so 2020 is not whole, whatever the quarter says.
    expect(buildMarketView(AU, rows, q)!.years.map((y) => y.label)).toEqual(["2021"]);
    // 2005 is a half year in the file, and before the threshold change of Nov 2005 in any case.
    expect(IMPORT_FIRST_MONTH.AU).toBe("2005-11");
    const early = buildMarketView(AU, months("2021-01", "2021-12", { RKOR: 1, USA: 1 }), [...quarters(2005, [1, 2, 3, 4], { RKOR: 1, USA: 9 }), ...quarters(2006, [1, 2, 3, 4], { RKOR: 1, USA: 9 })])!;
    expect(early.years.map((y) => y.label)).toEqual(["2006", "2021"]);
    // Another market's quarters are never read.
    expect(buildMarketView(marketDecl("JP"), [], quarters(2019, [1, 2, 3, 4], { "103": 1 }))).toBeNull();
  });
});

describe("Australia's chart across the year it leaves out (2017)", () => {
  // A bank shaped as the stored one: quarters Sep 2005 – Jun 2020, months Jul 2020 – Apr 2026; 2017 not drawn (May 2017 withheld).
  const AU = marketDecl("AU");
  const quarters: ImportQtrObs[] = [];
  for (let y = 2005; y <= 2020; y++)
    for (let q = 1; q <= 4; q++) {
      if ((y === 2005 && q < 3) || (y === 2020 && q > 2)) continue;
      const i = (y - 2005) * 4 + q;
      for (const [partner, value] of [["RKOR", 1 + i / 10], ["USA", 20], ["FRAN", 10 + (i % 3)]] as const) quarters.push({ reporter: "AU", partner, quarter: `${y}-Q${q}`, value });
    }
  const months: ImportObs[] = [];
  for (let p = "2020-07", i = 0; p <= "2026-04"; p = addMonths(p, 1), i++)
    for (const [partner, value] of [["RKOR", 3 + i / 20], ["USA", 7], ["FRAN", 4]] as const) months.push({ reporter: "AU", partner, period: p, value });
  const v = buildMarketView(AU, months, quarters)!;

  it("labels the axis by calendar year, evenly stepped at every width — 2017's label over an empty slot, with no point and no rank", () => {
    expect(v.years.map((y) => y.label)).not.toContain("2017");
    let seen2017 = 0;
    for (const w of [288, 358, 480, 640, 728, 968, 1100]) {
      const geo = importChartLayout(v, w)!;
      const years = geo.yearLabels.map((l) => Number(l.text));
      // Every step the same number of calendar years, ending with the newest drawn year, and the labels evenly spaced.
      const every = years.length > 1 ? years[1] - years[0] : 1;
      expect(years.at(-1), `${w}px`).toBe(2025);
      for (let k = 1; k < years.length; k++) {
        expect(years[k] - years[k - 1], `${w}px`).toBe(every);
        expect(geo.yearLabels[k].x - geo.yearLabels[k - 1].x).toBeCloseTo(geo.yearLabels[1].x - geo.yearLabels[0].x, 6);
      }
      expect(years[0] - every, `${w}px`).toBeLessThan(2006);
      const l2017 = geo.yearLabels.find((l) => l.text === "2017");
      if (l2017) {
        seen2017++;
        expect(l2017.undrawn).toBe(true);
        expect(geo.rankLabels.some((r) => Math.abs(r.x - l2017.x) < 1)).toBe(false);
      }
      expect(geo.yearLabels.filter((l) => l.undrawn).map((l) => l.text)).toEqual(l2017 ? ["2017"] : []);
      expect(geo.points.some((p) => p.point.label === "2017")).toBe(false);
      // Every drawn labelled year has its rank under it.
      expect(geo.rankLabels.map((r) => r.x)).toEqual(geo.yearLabels.filter((l) => !l.undrawn).map((l) => l.x));
    }
    expect(seen2017).toBeGreaterThan(0);
  });
});
