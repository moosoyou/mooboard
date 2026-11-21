import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ABOUT_THE_DATA } from "../aboutData";
import { rowModel } from "../companiesView";
import { COMPANY_DRIVERS, driverById } from "../companyDrivers";
import { COMPANY_DRIVERS_ARCHIVE, recordOnBoard } from "../companyDriversArchive";
import { COMPANIES_METHOD, buildCompaniesPayload, marketContext, spanKey, type CompaniesPayload } from "../companyFold";
import type { CompanyDriver } from "../companyDrivers";
import { COMPANY_HISTORIES } from "../companyHistory";
import { companiesRead } from "../overview";
import { companiesText, filingLine } from "../overviewText";
import { COMPANY_RESULTS_3Q26 } from "../companyResults3Q26";
import { actualsModel, actualsReferenceText, ACTUALS_HEAD, ACTUALS_SUB } from "../companyResultsView";
import type { FxAverage } from "../fx";
import type { TradeCell } from "../tradeTypes";
import { boardBefore3Q26, fxAt, syntheticCells } from "./companyFixtures";
import LIVE from "./data/customs-jul-aug-2026.json";

/**
 * What the Companies tab's records keep, and its words: each record's first
 * disclosure and the archive of every record that left the board (the
 * capture), and the words the tab and the Overview print — on the declared
 * records and on the customs bank as read on 2026-10-06 (Jul–Aug 2025 and
 * Jul–Aug 2026, every partner and line). The tab shows filed periods only:
 * no quarter a company has not filed is read (owner, 21 Nov 2026).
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

function payloadOn(cells: TradeCell[] | null, drivers: CompanyDriver[] = BOARD): CompaniesPayload {
  const fx = new Map(FX);
  for (const d of drivers) for (const sp of [d.current, d.prior]) if (!fx.has(spanKey(sp))) fx.set(spanKey(sp), fxAt(1400, sp));
  return buildCompaniesPayload({
    now: new Date("2026-10-06T12:00:00Z"),
    drivers,
    exports: cells
      ? { ctx: marketContext(cells), source: "banked", banner: null, state: "current", message: "current", behind: false, readFailed: false }
      : { ctx: null, source: "unavailable", banner: null, state: "failed", message: "store down", behind: true, readFailed: true, unavailable: "store down" },
    fx,
    prices: { result: null, failed: [] },
    registers: REGISTERS,
  });
}

const LIVE_PAYLOAD = payloadOn(liveCells());
const SYNTH_PAYLOAD = payloadOn(
  syntheticCells("2025-01", "2026-08", { region: { US: 1.3, EU27: 1.2, JP: 1.1, CN: 0.9, ASEAN: 1.15, UK: 1.6, ME: 1.2, RUCA: 1.1, HK: 1.05, TW: 1.1, ROW: 1.25 } }),
);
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

});

describe("words", () => {
  /** Never on screen in an affirmative sense. The fixed negations below are the only uses allowed. */
  const BANNED = /\b(nowcasts?|forecasts?|estimat\w*|beats?|miss(es|ed)?|accura\w*|hit rate|track record)\b/i;
  const ALLOWED = ["not a forecast or a score", "miss output made abroad"];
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
        const r = rowModel(e);
        texts.push(r.companyGrowth.period, r.companyGrowth.scope, r.companyGrowth.basis, r.mix.weights ?? "", r.mix.title);
        texts.push(filingLine(e));
        const m = actualsModel(e.companyId, p.fx);
        if (m) texts.push(m.period, m.title, m.netProfitBasis, m.source.label, m.note ?? "", ...m.rows.flatMap((x) => [x.label, x.change]));
      }
      const t = companiesText(companiesRead(p));
      if (t) texts.push(t.text, t.limit);
    }
    for (const id of ["revenue", "results"]) {
      const rev = ABOUT_THE_DATA.find((s) => s.id === id)!;
      texts.push(rev.measures, rev.cadence, ...rev.limits, ...(rev.leavesOut ?? []));
    }
    const ref = actualsReferenceText((id) => id);
    texts.push(...COMPANIES_METHOD, ref.measures, ...ref.notes, ACTUALS_HEAD, ACTUALS_SUB);
    const panel = jsxText("CompaniesPanel.tsx");
    // The scan reaches the headers: the two groups.
    for (const h of ["Regional comparison · latest regional filing", "All 14 filed"]) expect(panel.some((t) => t.includes(h)), h).toBe(true);
    texts.push(...panel, ...jsxText("CompanyActuals.tsx"), ...jsxText("OverviewPanel.tsx"));
    expect(texts.length).toBeGreaterThan(200);
    for (const t of texts) expect(affirmative(t), t).toBeNull();
  });

  it("never presents a quarter a company has not filed", () => {
    const NOT_FILED = /not yet filed|so far|quarter-to-date|4Q26/i;
    const texts: string[] = [...COMPANIES_METHOD];
    for (const p of [LIVE_PAYLOAD, SYNTH_PAYLOAD]) for (const e of p.companies) texts.push(filingLine(e), ...Object.keys(e));
    for (const id of ["revenue", "results"] as const) {
      const rev = ABOUT_THE_DATA.find((s) => s.id === id)!;
      texts.push(rev.measures, rev.cadence, ...rev.limits);
    }
    texts.push(...jsxText("CompaniesPanel.tsx"), ...jsxText("CompanyActuals.tsx"));
    for (const t of texts) expect(NOT_FILED.test(t), t).toBe(false);
    expect(LIVE_PAYLOAD.companies.every((e) => !("nowcast" in e))).toBe(true);
    expect(COMPANY_RESULTS_3Q26).toHaveLength(14);
  });

  it("keeps the fixed negations where they belong", () => {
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
