import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ABOUT_THE_DATA } from "../aboutData";
import { nowcastCell, nowcastCellOf, rowModel } from "../companiesView";
import { COMPANY_DRIVERS, driverById } from "../companyDrivers";
import { COMPANY_DRIVERS_ARCHIVE, recordOnBoard } from "../companyDriversArchive";
import { COMPANIES_METHOD, buildCompaniesPayload, marketContext, quarterAfter, recordOnRegions, spanKey, type CompaniesPayload, type CompanyEntry } from "../companyFold";
import type { CompanyDriver } from "../companyDrivers";
import { QUARTER_METHOD_FROM, QUARTER_METHOD_MONTH, QUARTER_METHOD_QUARTER } from "../companyRules";
import { COMPANY_HISTORIES } from "../companyHistory";
import { companiesRead, snapshotOf } from "../overview";
import { companiesChangeLines, companiesText, filingLine, quarterMethodLine } from "../overviewText";
import type { FxAverage } from "../fx";
import { formatPct } from "../tradeFormat";
import { regionsOn, type Region } from "../tradeRegions";
import type { TradeCell } from "../tradeTypes";
import { boardBefore3Q26, fxAt, syntheticCells } from "./companyFixtures";
import LIVE from "./data/customs-jul-aug-2026.json";

/**
 * The Companies tab's quarter not yet filed (plan item 2, Phase A): the cell
 * weighs each line by the filed comparison's own base period, follows the
 * record rather than the calendar, applies the register on its own window —
 * pinned on the declared records and on the customs bank as read on
 * 2026-10-06 (Jul–Aug 2025 and Jul–Aug 2026, every partner and line: the
 * board month is Aug 2026), Australia from the same view as read 2026-10-15
 * (a destination of its own from the day that change deployed), so the
 * before/after figures stated to the user are the ones the code produces —
 * read on the destinations of the day the method changed (`THEN`: Australia
 * inside Rest of world) and on today's.
 */

const REGISTERS = new Map(COMPANY_HISTORIES.map((r) => [r.companyId, r.events] as const));
/** The records on the board on 6 Oct 2026 (before the 3Q26 re-transcription): the pinned reads are that day's. */
const BOARD = boardBefore3Q26(COMPANY_DRIVERS);
/** The records on 3Q26 since the 3Q26 re-transcription (21 Nov 2026), in board order, and the records they replaced, in archive order. */
const ON_3Q26 = ["dalba-global", "clio", "ifamily-sc", "manyo", "silicon2", "amorepacific", "lg-hnh", "cosmax", "kolmar-korea", "cosmecca", "cnc-intl", "genic"];
const ARCHIVED = ["clio 2Q26", "manyo H1 2026", "silicon2 H1 2026", "dalba-global H1 2026", "cosmecca H1 2026", "amorepacific H1 2026", "lg-hnh H1 2026", "cosmax H1 2026", "kolmar-korea H1 2026", "cnc-intl H1 2026", "ifamily-sc H1 2026", "genic H1 2026"];
const SPANS = [...new Map(BOARD.flatMap((d) => [d.current, d.prior]).map((s) => [spanKey(s), s])).values()];
const FX = new Map<string, FxAverage>(SPANS.map((s) => [spanKey(s), fxAt(1400, s)]));

function liveCells(): TradeCell[] {
  const out: TradeCell[] = [];
  for (const [partner, byLine] of Object.entries(LIVE.cells as Record<string, Record<string, (number | null)[]>>)) {
    for (const [hs10, values] of Object.entries(byLine)) {
      values.forEach((value, i) => {
        if (value != null) out.push({ partner, hs10, period: LIVE.periods[i], value, qty: 0, first: value, vintages: 1 });
      });
    }
  }
  return out;
}

function payloadOn(cells: TradeCell[] | null, drivers: CompanyDriver[] = BOARD, regions?: Region[]): CompaniesPayload {
  const fx = new Map(FX);
  for (const d of drivers) for (const sp of [d.current, d.prior]) if (!fx.has(spanKey(sp))) fx.set(spanKey(sp), fxAt(1400, sp));
  return buildCompaniesPayload({
    now: new Date("2026-10-06T12:00:00Z"),
    drivers,
    exports: cells
      ? { ctx: marketContext(cells, { regions }), source: "banked", banner: null, state: "current", message: "current", behind: false, readFailed: false }
      : { ctx: null, source: "unavailable", banner: null, state: "failed", message: "store down", behind: true, readFailed: true, unavailable: "store down" },
    fx,
    prices: { result: null, failed: [] },
    registers: REGISTERS,
  });
}

const LIVE_PAYLOAD = payloadOn(liveCells());
/** The same read on the destinations of the day the method changed (7 Oct): Australia inside Rest of world, as every reader then saw it. */
const THEN = regionsOn(QUARTER_METHOD_FROM);
const THEN_PAYLOAD = payloadOn(
  liveCells(),
  BOARD.map((d) => recordOnRegions(d, THEN)),
  THEN,
);
const SYNTH_PAYLOAD = payloadOn(
  syntheticCells("2025-01", "2026-08", { region: { US: 1.3, EU27: 1.2, JP: 1.1, CN: 0.9, ASEAN: 1.15, UK: 1.6, ME: 1.2, RUCA: 1.1, HK: 1.05, TW: 1.1, ROW: 1.25 } }),
);
const by = (p: CompaniesPayload, id: string): CompanyEntry => p.companies.find((c) => c.companyId === id)!;

const METHOD_LEAD =
  "Method (from 7 Oct 2026): “Quarter so far” is now “Quarter not yet filed”, and weighs each line by the company's filed base period, as the filed comparison does, not by the latest disclosed mix";

describe("the Jul–Aug 2026 read, before and after the change (pinned)", () => {
  /** [before, after] as printed on the day the method changed; null where there was, or is, no cell. */
  const PINNED: Record<string, [string | null, string | null]> = {
    apr: ["+75.2%", "+54.0%"],
    "dalba-global": ["+52.5%", "+41.5%"],
    vt: ["+56.2%", "+48.6%"],
    clio: ["+13.3%", "+12.5%"],
    "ifamily-sc": [null, null],
    manyo: ["+40.3%", "+43.4%"],
    silicon2: ["+85.8%", "+75.6%"],
    amorepacific: ["+26.3%", "+23.8%"],
    "lg-hnh": [null, "+12.3%"],
    cosmax: ["+44.3%", "+44.3%"],
    "kolmar-korea": ["+44.3%", "+44.3%"],
    cosmecca: ["+44.6%", "+44.9%"],
    "cnc-intl": ["+44.3%", "+44.3%"],
    genic: ["+44.3%", "+44.3%"],
  };

  it("reads Aug 2026 as the board month, every quarter 3Q26 for two months", () => {
    expect(marketContext(liveCells()).boardMonth).toBe("2026-08");
    for (const e of LIVE_PAYLOAD.companies) {
      expect(e.nowcast!.quarter, e.companyId).toBe("2026-Q3");
      expect(e.nowcast!.monthsIn, e.companyId).toEqual(e.companyId === "ifamily-sc" ? [] : ["2026-07", "2026-08"]);
    }
  });

  const printed = (p: CompaniesPayload) =>
    Object.fromEntries(
      p.companies.map((e) => {
        const now = nowcastCell(e.nowcast);
        return [e.companyId, [e.quarterBefore ? formatPct(e.quarterBefore.marketGrowth) : null, now ? formatPct(now.value) : null]];
      }),
    );

  it("moves each company's cell from the latest disclosed mix to the filed comparison's base mix — every cell kept, LG H&H gains one", () => {
    expect(printed(THEN_PAYLOAD)).toEqual(PINNED);
    // To four decimals of a percent, the figures the user was given.
    const g = (id: string) => [by(LIVE_PAYLOAD, id).quarterBefore?.marketGrowth ?? null, by(LIVE_PAYLOAD, id).nowcast!.marketGrowth];
    expect(g("apr")[0]).toBeCloseTo(0.752063, 6);
    expect(g("apr")[1]).toBeCloseTo(0.540002, 6);
    expect(g("dalba-global")[1]).toBeCloseTo(0.414991, 6);
    expect(g("vt")[1]).toBeCloseTo(0.485725, 6);
    expect(g("silicon2")[1]).toBeCloseTo(0.755587, 6);
    expect(g("lg-hnh")[1]).toBeCloseTo(0.122688, 6);
  });

  /**
   * One name's comparator moved when Australia became a destination of its
   * own (16 Oct): the line that names it among its countries took it in —
   * Amorepacific's Other Asia / Japan & APAC, +23.8% → +25.4% on the new rule
   * (+26.3% → +28.0% on the old one, which no reader saw with Australia in).
   * APR, d'Alba and VT, whose "other" lines sum Rest of world, took Australia
   * beside it, so their sums — and figures — are unchanged; Manyo's Other
   * (Europe including Russia; no filing places Australia there) keeps its
   * comparator, and its figures.
   */
  it("on today's destinations: only Amorepacific's figures move", () => {
    expect(printed(LIVE_PAYLOAD)).toEqual({ ...PINNED, amorepacific: ["+28.0%", "+25.4%"] });
  });

  it("is the base mix in the categories too: d'Alba's +42.4% weighed its categories by the latest split; at the H1 2025 split it is +41.5%", () => {
    const d = by(LIVE_PAYLOAD, "dalba-global").nowcast!;
    expect(d.weights).toBe("prior");
    for (const l of d.lines) for (const gr of l.market.groups) expect(gr.weight).not.toBeNull();
    const skin = d.lines[0].market.groups.find((x) => x.id === "skincare_sun")!;
    // The record on the board that day (its H1 2026 record, archived since its 3Q26 record shipped).
    const decl = BOARD.find((x) => x.companyId === "dalba-global")!.categories.groups;
    const base = decl.filter((x) => x.compared && x.buckets.length).reduce((s, x) => s + x.weight!.prior, 0);
    expect(skin.weight).toBeCloseTo(decl.find((x) => x.id === "skincare_sun")!.weight!.prior / base, 12);
  });

  it("states the change once — the rename too — with the numbers of the day it shipped", () => {
    expect(QUARTER_METHOD_MONTH).toBe("2026-08");
    expect(quarterMethodLine(THEN_PAYLOAD)).toBe(
      `${METHOD_LEAD} — ` +
        "3Q26 · Jul–Aug 2026 (2 of 3 months): APR Corp +75.2% → +54.0%, d'Alba Global +52.5% → +41.5%, VT Co. +56.2% → +48.6%, CLIO Cosmetics +13.3% → +12.5%, Manyo Factory +40.3% → +43.4%, " +
        // LG H&H's +12.3% is not on the board — its filed comparison compares no line — so it is never "now shown".
        "Silicon2 +85.8% → +75.6%, Amorepacific Corp +26.3% → +23.8% and Cosmecca Korea +44.6% → +44.9%.",
    );
    const before = { ...snapshotOf({ companies: THEN_PAYLOAD }).companies! };
    delete before.method;
    expect(companiesChangeLines(THEN_PAYLOAD, { companies: before }).map((l) => l.text)).toEqual([quarterMethodLine(THEN_PAYLOAD)]);
  });

  it("states the method alone once a compared line reads a destination added after it — never Amorepacific's +28.0%, which no reader saw", () => {
    // The same Jul–Aug read on today's destinations: Amorepacific's Japan & APAC has taken Australia in.
    expect(quarterMethodLine(LIVE_PAYLOAD)).toBe(`${METHOD_LEAD}.`);
    const before = { ...snapshotOf({ companies: LIVE_PAYLOAD }).companies! };
    delete before.method;
    expect(companiesChangeLines(LIVE_PAYLOAD, { companies: before }).map((l) => l.text)).toEqual([`${METHOD_LEAD}.`]);
  });

  it("prints APR's cell as the plan's mockup does", () => {
    const c = nowcastCell(by(LIVE_PAYLOAD, "apr").nowcast)!;
    expect([c.period, formatPct(c.value), c.weights]).toEqual(["3Q26 · Jul–Aug 2026 (2 of 3 months)", "+54.0%", "weights 2Q25"]);
    expect(c.line).toBe("3Q26 not yet filed · Jul–Aug 2026 (2 of 3 months): its markets +54.0% · weights 2Q25");
    expect(nowcastCell(by(LIVE_PAYLOAD, "cosmax").nowcast)!.weights).toBe("World cosmetics exports");
    // One line leads with its comparator, as the table names it, and does not repeat it.
    expect(nowcastCell(by(LIVE_PAYLOAD, "cosmax").nowcast)!.line).toMatch(/^3Q26 not yet filed · Jul–Aug 2026 \(2 of 3 months\): World cosmetics exports [+−]\d+\.\d%$/);
  });

  it("keys the one-line wording on the NUMBER of lines: a single line that is not the World names its comparator and claims no mix", () => {
    // No company compares one non-World line today; a filed comparison or quarter could leave one with a single regional line.
    const drivers = BOARD.map((d) =>
      d.companyId !== "cosmax" ? d : { ...d, lines: d.lines.map((l) => (l.id === "parent" ? { ...l, regions: ["CN" as const], mapping: "direct" as const } : l)) },
    );
    const e = by(payloadOn(liveCells(), drivers), "cosmax");
    expect(e.fold.mix!.comparedLines).toBe(1);
    const c = nowcastCell(e.nowcast)!;
    expect([c.weights, c.market, c.oneLine]).toEqual(["exports to China", "exports to China", true]);
    expect(c.line).toBe(`3Q26 not yet filed · Jul–Aug 2026 (2 of 3 months): exports to China ${formatPct(c.value)}`);
    expect(c.title).toMatch(/^Line covered: [^:]+ \([+−]\d+\.\d%\)\./);
    expect(e.nowcast!.note).toBe(
      "3Q26, Jul–Aug 2026 (2 of 3 months): exports to China against Jul–Aug 2025, the filed comparison's own comparator. A market reading, not a revenue estimate.",
    );
    // The H1 cells are not in this Jul–Aug bank; the filed comparison's cells are pinned in companiesView.test.
  });
});

describe("the one-time method line once the cards and the board month move on", () => {
  const Q3_26 = { label: "3Q26", from: "2026-07", to: "2026-09" };
  const Q3_25 = { label: "3Q25", from: "2025-07", to: "2025-09" };
  /** APR's card on 3Q26 (its 3Q26 filing transcribed); every other name still on its 2Q26 or H1 2026 record. */
  const APR_ON_3Q = BOARD.map((d) => (d.companyId === "apr" ? { ...d, current: Q3_26, prior: Q3_25 } : d));
  const GROWTH = { region: { US: 1.3, EU27: 1.2, JP: 1.1, CN: 0.9, ASEAN: 1.15, UK: 1.6, ME: 1.2, RUCA: 1.1, HK: 1.05, TW: 1.1, ROW: 1.25 } };
  const through = (to: string, drivers = APR_ON_3Q) => payloadOn(syntheticCells("2025-01", to, GROWTH), drivers);

  it("dates its figures to the quarter the board month was in when the change shipped", () => {
    expect(QUARTER_METHOD_FROM).toBe("2026-10-07");
    expect(QUARTER_METHOD_QUARTER).toBe("2026-Q3");
  });

  it("board month Oct 2026, APR on 3Q26, the rest on H1 2026: the method alone — never 3Q26 figures under a 4Q26 heading, never a false 'now shown'", () => {
    const p = through("2026-10");
    // The two quarters on the board at once: APR's cell is 4Q26 (October), d'Alba's 3Q26 (all three months) — while
    // the old rule would read the board month's quarter, 4Q26, for both.
    expect(nowcastCell(by(p, "apr").nowcast)!.period).toBe("4Q26 · Oct 2026 (1 of 3 months)");
    expect(nowcastCell(by(p, "dalba-global").nowcast)!.period).toBe("3Q26 · Jul–Sep 2026 (all 3 months)");
    expect(by(p, "dalba-global").quarterBefore!.quarter).toBe("2026-Q4");
    expect(quarterMethodLine(p)).toBe(`${METHOD_LEAD}.`);
    // The same with every card still on its first record: the board month has left the quarter the change shipped in.
    expect(quarterMethodLine(through("2026-10", BOARD))).toBe(`${METHOD_LEAD}.`);
  });

  it("board month Aug 2026, APR on 3Q26: only the names read on 3Q26, under its heading — APR's cell has moved on, and is never 'now shown'", () => {
    // On the destinations of the day the method changed, as the board then read them.
    const p = payloadOn(
      syntheticCells("2025-01", "2026-08", GROWTH),
      APR_ON_3Q.map((d) => recordOnRegions(d, THEN)),
      THEN,
    );
    expect(by(p, "apr").nowcast!.quarter).toBe("2026-Q4");
    const line = quarterMethodLine(p);
    expect(line.startsWith(`${METHOD_LEAD} — 3Q26 · Jul–Aug 2026 (2 of 3 months): `), line).toBe(true);
    expect(line).not.toContain("APR");
    expect(line).toMatch(/d'Alba Global [+−]\d+\.\d% → [+−]\d+\.\d%/);
    // LG H&H had no reading under the old rule for 3Q26, and has none on the board now: never "now shown".
    expect(line).not.toMatch(/now shown|LG H&H/);
  });

  it("board month Sep 2026: the method alone — the old rule was retired with Aug on the board, so no reader saw its Jul–Sep figure", () => {
    expect(quarterMethodLine(through("2026-09"))).toBe(`${METHOD_LEAD}.`);
    // Not even on the destinations of the day it changed.
    expect(quarterMethodLine(payloadOn(syntheticCells("2025-01", "2026-09", GROWTH), APR_ON_3Q.map((d) => recordOnRegions(d, THEN)), THEN))).toBe(`${METHOD_LEAD}.`);
  });

  it("with no customs read: the method alone, still once", () => {
    const p = payloadOn(null);
    expect(quarterMethodLine(p)).toBe(`${METHOD_LEAD}.`);
    const before = { ...snapshotOf({ companies: p }).companies! };
    delete before.method;
    expect(companiesChangeLines(p, { companies: before }).map((l) => l.text)).toEqual([`${METHOD_LEAD}.`]);
  });
});

describe("which lines and weights", () => {
  it("weighs every line as the filed column's mix does, wherever the two compare the same lines", () => {
    let n = 0;
    for (const e of SYNTH_PAYLOAD.companies) {
      const nc = e.nowcast!;
      if (nc.state === "not_disclosed" || nc.linesDiffer) continue;
      const cmp = e.fold.lines.filter((l) => l.compared);
      expect(nc.lines.map((l) => l.id), e.companyId).toEqual(cmp.map((l) => l.id));
      // The fold's own base weight: a line's market contribution over its market growth.
      for (const l of cmp) expect(nc.lines.find((x) => x.id === l.id)!.weight, `${e.companyId} ${l.id}`).toBeCloseTo(l.contribution!.marketPp! / (l.market!.growth! * 100), 12);
      n++;
    }
    expect(n).toBe(12);
  });

  /**
   * The fold still reads LG H&H's quarter on China and Other Asia (the 10-year
   * view's compared lines, kept for the record and its archive), but the board
   * leaves the cell blank: its filed comparison compares no line, and a
   * reading on two other lines — a small share of revenue — beside that blank
   * comparison, under a header naming its weighting, is the weak comparison
   * the fact-only rule drops rather than caveats.
   */
  it("reads LG H&H's quarter on China and Other Asia but shows no cell beside its blank filed comparison — and iFamily SC none", () => {
    const lg = by(LIVE_PAYLOAD, "lg-hnh");
    expect(lg.fold.mix!.comparedLines).toBe(0);
    expect(lg.nowcast!.lines.map((l) => [l.id, Number(l.weight.toFixed(4))])).toEqual([
      ["china", Number((341_587 / (341_587 + 159_448)).toFixed(4))],
      ["other_asia", Number((159_448 / (341_587 + 159_448)).toFixed(4))],
    ]);
    const c = nowcastCell(lg.nowcast)!;
    expect(c.weights).toBe("weights H1 2025");
    expect(c.linesDiffer).toBe(true);
    // A weight is a share of these lines' base revenue, never "68% of H1 2025" beside the line table's share of total revenue.
    expect(c.title).toMatch(/^Lines covered, each weighted by its share of these lines' H1 2025 revenue: China 68% \(\+13\.4%\) · Other Asia 32% \(\+9\.7%\)\. These are not the filed comparison's lines/);
    // A phone has no tooltip: the card names the lines instead of a bare glyph.
    expect(c.covers).toBe("China and Other Asia lines");
    expect(c.line).toBe("3Q26 not yet filed · Jul–Aug 2026 (2 of 3 months): its markets +12.3% · weights H1 2025 · China and Other Asia lines");
    // Its filed comparison compares no line, so the note claims only the shared base period, not the same weighting.
    expect(lg.nowcast!.note).toContain("weighted by H1 2025 revenue shares, the filed comparison's base period.");
    expect(lg.nowcast!.note).not.toContain("as the filed comparison beside it is");
    // On the board: no cell, no card line, no tooltip.
    expect(nowcastCellOf(lg)).toBeNull();
    expect(rowModel(lg).nowcast).toBeNull();
    expect(nowcastCell(by(LIVE_PAYLOAD, "apr").nowcast)!.covers).toBeNull();
    expect(nowcastCellOf(by(LIVE_PAYLOAD, "apr"))).toEqual(nowcastCell(by(LIVE_PAYLOAD, "apr").nowcast));
    expect(nowcastCell(by(LIVE_PAYLOAD, "ifamily-sc").nowcast)).toBeNull();
    expect(by(LIVE_PAYLOAD, "ifamily-sc").nowcast!.state).toBe("not_disclosed");
  });

  it("follows the record: a record ending in June reads 3Q26, one on 3Q26 reads 4Q26", () => {
    // On 6 Oct 2026 every record ended in June. Since the 3Q26 re-transcription (21 Nov) the 3Q26 records end in September.
    expect(new Set(BOARD.map((d) => quarterAfter(d.current.to)))).toEqual(new Set(["2026-Q3"]));
    const next = (q: string) => COMPANY_DRIVERS.filter((d) => quarterAfter(d.current.to) === q).map((d) => d.companyId);
    expect(next("2026-Q4")).toEqual(ON_3Q26);
    expect(next("2026-Q3").length + next("2026-Q4").length).toBe(COMPANY_DRIVERS.length);
  });
});

describe("the capture: each record's first disclosure, and the archive", () => {
  it("declares every record's first disclosure: a dated DART receipt after its period ended, never a notice", () => {
    for (const d of COMPANY_DRIVERS) {
      const f = d.firstDisclosure;
      expect(f.date > `${d.current.to}-31`, d.companyId).toBe(true);
      // A DART receipt number starts with its filing date.
      expect(/rcpNo=(\d{8})/.exec(f.url)?.[1], d.companyId).toBe(f.date.replace(/-/g, ""));
      expect(["preliminary", "deck", "report"]).toContain(f.kind);
      expect(f.what, d.companyId).not.toMatch(/예고|기업설명회|IR\)?개최/);
      // A preliminary filing, where there is one, is the earlier of the two: never after the period's own report.
      // Only reports filed after the period ended carry its figures (a 3Q26 record also cites the H1 2026 report it
      // subtracts; Kolmar Korea's toothpaste-transfer filing of 1 Oct 2026 carries none).
      const ended = `${d.current.to.replace("-", "")}31`;
      const report = d.sources
        .concat(d.customers.sources)
        .filter((s) => /report/.test(s.where ?? ""))
        .map((s) => /rcpNo=(2026\d{4})/.exec(s.url)?.[1])
        .filter((x): x is string => !!x && x > ended);
      if (report.length) expect(f.date.replace(/-/g, "") <= report.sort()[0], d.companyId).toBe(true);
    }
    // No preliminary results filed: the half-year report (VT) or the 3Q26 quarterly report (iFamily SC, Manyo, Genic) is the first disclosure.
    expect(COMPANY_DRIVERS.filter((d) => d.firstDisclosure.kind === "report").map((d) => d.companyId)).toEqual(["vt", "ifamily-sc", "manyo", "genic"]);
    expect(driverById("apr")!.firstDisclosure.date).toBe("2026-08-05");
  });

  it("holds the archive to its shape: one entry per company and period, older than the record on the board, in date order", () => {
    const seen = new Set<string>();
    for (const a of COMPANY_DRIVERS_ARCHIVE) {
      const key = `${a.record.companyId}|${a.record.current.label}`;
      expect(seen.has(key), key).toBe(false);
      seen.add(key);
      const now = driverById(a.record.companyId)!;
      expect(a.record.current.to < now.current.to, key).toBe(true);
      expect(a.until >= a.record.firstDisclosure.date, key).toBe(true);
    }
    for (const id of new Set(COMPANY_DRIVERS_ARCHIVE.map((a) => a.record.companyId))) {
      const xs = COMPANY_DRIVERS_ARCHIVE.filter((a) => a.record.companyId === id);
      expect(xs.map((a) => a.until), id).toEqual([...xs.map((a) => a.until)].sort());
    }
    // The 3Q26 re-transcription (21 Nov 2026) archived the record each 3Q26 record replaced (CLIO's 2Q26, the rest H1 2026):
    // a day before it reads them; a company not re-transcribed reads its live record on any day.
    expect(COMPANY_DRIVERS_ARCHIVE.map((a) => `${a.record.companyId} ${a.record.current.label}`)).toEqual(ARCHIVED);
    for (const id of ON_3Q26) {
      expect(recordOnBoard(id, "2026-10-06")!.current.to, id).toBe("2026-06");
      expect(recordOnBoard(id, "2026-11-22"), id).toBe(driverById(id));
    }
    expect(recordOnBoard("apr", "2026-10-06")).toBe(driverById("apr"));
  });

  it("holds each archived record equal to its committed JSON, so no edit elsewhere can move it", () => {
    const dir = path.join(__dirname, "data/archive");
    const fileOf = (a: (typeof COMPANY_DRIVERS_ARCHIVE)[number]) => `${a.record.companyId}-${a.record.current.label.replace(/ /g, "-")}.json`;
    const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".json")) : [];
    expect(files.sort()).toEqual(COMPANY_DRIVERS_ARCHIVE.map(fileOf).sort());
    for (const a of COMPANY_DRIVERS_ARCHIVE) {
      expect(JSON.parse(JSON.stringify(a.record)), fileOf(a)).toEqual(JSON.parse(fs.readFileSync(path.join(dir, fileOf(a)), "utf8")));
    }
  });

  it("dates every register event added after the method change, so a past day reads the register as it stood", () => {
    /** The events on the register before QUARTER_METHOD_FROM — frozen: an event added later carries `declared`, and none is removed. */
    const UNDATED: Record<string, string[]> = {
      amorepacific: [
        "ap-taxonomy-2017", "ap-1q17-restated", "ap-lolita", "ap-osulloc", "ap-ifrs15-parent", "ap-estra-cosvision", "ap-tata", "ap-2023-restated",
        "ap-jincheon", "ap-goutal-merger", "ap-cosrx", "ap-japan-ir", "ap-label-2024", "ap-goutal-exit", "ap-goutal-korea", "ap-ir-2026-labels",
      ],
      "lg-hnh": [
        "lghh-hk", "lghh-toiletry", "lghh-reach-2016", "lghh-lgchem", "lghh-questeam", "lghh-ifrs15", "lghh-taeguk", "lghh-avon-japan", "lghh-mille",
        "lghh-evermere", "lghh-malaysia-whoo", "lghh-luciferno", "lghh-avon-guangzhou", "lghh-new-avon", "lghh-physiogel", "lghh-reach-euthymol",
        "lghh-roa", "lghh-hangzhou", "lghh-boinca", "lghh-dr-facility", "lghh-creme-shop", "lghh-everlife-hb", "lghh-vivawave", "lghh-vivawave-japan",
        "lghh-prael", "lghh-format-2023", "lghh-europe-other-2025", "lghh-brand-reclass-2026", "lghh-avon-us-sale", "lghh-avon-canada",
      ],
      cosmax: ["cosmax-export-label", "cosmax-export-end", "cosmax-artlab"],
      "kolmar-korea": ["kolmar-toothpaste-in", "kolmar-pharma-sale", "kolmar-taxonomy-9m25", "kolmar-hg", "kolmar-mod", "kolmar-toothpaste-out"],
    };
    for (const r of COMPANY_HISTORIES) {
      const ids = new Set(r.events.map((e) => e.id));
      for (const id of UNDATED[r.companyId] ?? []) expect(ids.has(id), `${r.companyId} ${id} removed`).toBe(true);
      expect(r.events.filter((e) => !e.declared).map((e) => e.id), r.companyId).toEqual(UNDATED[r.companyId] ?? []);
      for (const e of r.events.filter((x) => x.declared)) {
        expect(e.declared, e.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(e.declared! >= QUARTER_METHOD_FROM, e.id).toBe(true);
      }
    }
  });
});

describe("words", () => {
  /** Never on screen in an affirmative sense. The fixed negations below are the only uses allowed. */
  const BANNED = /\b(nowcasts?|forecasts?|estimat\w*|beats?|miss(es|ed)?|accura\w*|hit rate|track record)\b/i;
  const ALLOWED = ["not a revenue estimate", "not a forecast or a score", "miss output made abroad"];
  const affirmative = (t: string) => ALLOWED.reduce((s, a) => s.split(a).join(" "), t).match(BANNED)?.[0] ?? null;
  /** The static text of a component: what sits between tags, outside braces. */
  const jsxText = (file: string) =>
    [...fs.readFileSync(path.join(__dirname, "../../../components/kbeauty", file), "utf8").matchAll(/(?<![=-])>([^<>{}]*[A-Za-z][^<>{}]*)</g)]
      .map((m) => m[1])
      .filter((t) => !/[;=]|&&|\|\|/.test(t));

  it("never says nowcast, forecast, estimate, beat, miss, accuracy, hit rate or track record — except the fixed negations", () => {
    const texts: string[] = [];
    for (const p of [LIVE_PAYLOAD, SYNTH_PAYLOAD]) {
      for (const e of p.companies) {
        const c = nowcastCell(e.nowcast);
        if (c) texts.push(c.period, c.weights, c.lead, c.line, c.title);
        if (e.nowcast) texts.push(e.nowcast.note);
        const r = rowModel(e);
        texts.push(r.companyGrowth.period, r.companyGrowth.scope, r.companyGrowth.basis, r.mix.weights ?? "", r.mix.title);
        texts.push(filingLine(e));
      }
      texts.push(quarterMethodLine(p) ?? "");
      const t = companiesText(companiesRead(p));
      if (t) texts.push(t.text, t.limit);
    }
    const rev = ABOUT_THE_DATA.find((s) => s.id === "revenue")!;
    texts.push(...COMPANIES_METHOD, rev.measures, rev.cadence, ...rev.limits, ...(rev.leavesOut ?? []));
    const panel = jsxText("CompaniesPanel.tsx");
    // The scan reaches the headers: the two groups and the column.
    for (const h of ["Last filing", "Not yet filed", "Quarter not yet filed", "its markets, YoY"]) expect(panel.some((t) => t.includes(h)), h).toBe(true);
    texts.push(...panel, ...jsxText("OverviewPanel.tsx"));
    expect(texts.length).toBeGreaterThan(200);
    for (const t of texts) expect(affirmative(t), t).toBeNull();
  });

  it("keeps the fixed negations where they belong", () => {
    for (const e of LIVE_PAYLOAD.companies) if (e.nowcast?.state === "ok") expect(e.nowcast.note, e.companyId).toMatch(/A market reading, not a revenue estimate\.$/);
    expect(COMPANIES_METHOD.join(" ")).toContain("not a revenue estimate");
    expect(companiesText(companiesRead(LIVE_PAYLOAD.companies.some((e) => e.fold.mix?.marketGrowth != null) ? LIVE_PAYLOAD : SYNTH_PAYLOAD))!.limit).toContain("not a forecast or a score");
  });

  it("tags each Overview name with its filed period, so periods are never pooled silently", () => {
    const r = companiesRead(SYNTH_PAYLOAD);
    const all = [...r.faster, ...r.slower, ...r.level];
    expect(all.length).toBeGreaterThan(0);
    for (const c of all) expect(c.filed, c.companyId).toBe(BOARD.find((d) => d.companyId === c.companyId)!.current.label);
    expect(all.find((c) => c.companyId === "apr")!.filed).toBe("2Q26");
  });
});
