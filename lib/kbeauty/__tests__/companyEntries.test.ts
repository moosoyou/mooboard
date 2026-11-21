import { describe, expect, it } from "vitest";
import { companiesEntries, filedMarks, marketLetters, nowcastMarks, quarterBeforeLetters, readingLetters } from "../companyEntries";
import { nowcastCell, nowcastCellOf } from "../companiesView";
import { COMPANY_DRIVERS } from "../companyDrivers";
import { COMPANY_HISTORIES } from "../companyHistory";
import type { PointKey } from "../companyHistory/types";
import { buildCompaniesPayload, isCompared, marketContext, quarterMonths, recordOnRegions, spanKey, type CompaniesPayload } from "../companyFold";
import { QUARTER_METHOD_FROM } from "../companyRules";
import { addQuarters, foldCompanyHistory, historyFxKeys, isQuarterKey, type CompanyHistoryFold } from "../companyHistoryFold";
import { chartDomain, chartModel, runningText } from "../companyHistoryView";
import { companiesRead } from "../overview";
import { filingLine, quarterMethodLine } from "../overviewText";
import { residualEntries } from "../trade";
import { MARK_SPLIT, RESIDUAL_ENTRIES, entryReadSpan, type EntryMark } from "../tradeNotes";
import { makePeriod, periodRange } from "../tradePeriods";
import { NAMED_PARTNERS, WORLD, regionsOn, type Region } from "../tradeRegions";
import type { FxAverage } from "../fx";
import type { TradeCell } from "../tradeTypes";
import { boardBefore3Q26, fxAt, syntheticCells } from "./companyFixtures";

/**
 * Companies' market readings that hold the Aug 2026 entry inside Rest of world
 * (tradeNotes.RESIDUAL_ENTRIES, c): the quarter not yet filed is lettered
 * where one of its lines reads World or Rest of world in a category holding
 * 3304991000 or 3304999000 — the figures as without the letter.
 */

const C = RESIDUAL_ENTRIES[0];
/** The records on the board whose filed comparison holds c (21 Nov 2026). */
const LETTERED_FILED = ["cnc-intl", "cosmax", "cosmecca", "dalba-global", "genic", "kolmar-korea"];
const REGISTERS = new Map(COMPANY_HISTORIES.map((r) => [r.companyId, r.events] as const));
const GROWTH = { region: { US: 1.3, EU27: 1.2, JP: 1.1, CN: 0.9, ASEAN: 1.15, UK: 1.6, ME: 1.2, RUCA: 1.1, HK: 1.05, TW: 1.1, ROW: 1.25 } };

/** World's 3304991000 in Aug 2026 with `extra` dollars at `kg` kilograms more — inside Rest of world. */
function cellsWith(extra: number, kg: number): TradeCell[] {
  return syntheticCells("2025-01", "2026-08", GROWTH).map((c) =>
    c.partner === WORLD && c.period === C.period && c.hs10 === "3304991000" ? { ...c, value: c.value + extra, qty: c.qty + kg, first: c.first + extra } : c,
  );
}

/** 6 Oct 2026, customs read through Aug 2026: the board as it stood then (before the 3Q26 re-transcription). */
const BOARD_THEN = boardBefore3Q26(COMPANY_DRIVERS);

function payloadOn(cells: TradeCell[], entryCells?: TradeCell[], regions?: Region[]): CompaniesPayload {
  const fx = new Map<string, FxAverage>();
  for (const d of BOARD_THEN) for (const sp of [d.current, d.prior]) fx.set(spanKey(sp), fxAt(1400, sp));
  return buildCompaniesPayload({
    now: new Date("2026-10-06T12:00:00Z"),
    drivers: regions ? BOARD_THEN.map((d) => recordOnRegions(d, regions)) : BOARD_THEN,
    exports: { ctx: marketContext(cells, { regions }), source: "banked", banner: null, state: "current", message: "current", behind: false, readFailed: false },
    entryCells,
    fx,
    prices: { result: null, failed: [] },
    registers: REGISTERS,
  });
}

const P = payloadOn(cellsWith(20_000_000, 50_000));
const RESTATED = payloadOn(cellsWith(1_000_000, 100_000));
const strip = (s: string) => s.replace(new RegExp(MARK_SPLIT.source, "g"), "");

describe("the companies payload carries the entries its market context's cells still carry", () => {
  it("c while the stored month carries it; none once restated", () => {
    expect(P.entries.map((e) => e.letter)).toEqual(["c"]);
    expect(RESTATED.entries).toEqual([]);
  });
});

describe("once the market read starts after the entry's year, the route reads that year too (tradeNotes.entryReadSpan)", () => {
  it("the months the read no longer reaches: the entry's month and the 11 before, never past the read's start or the expected month", () => {
    // Today the read starts Jan 2025, before Sep 2025: nothing more.
    expect(entryReadSpan("2025-01", "2026-08")).toBeNull();
    expect(entryReadSpan("2025-09", "2026-08")).toBeNull();
    // Not yet due.
    expect(entryReadSpan("2026-01", "2026-07")).toBeNull();
    // Records on H1 2027 against H1 2026 (3Q27 not yet filed): the read starts Jan 2026.
    expect(entryReadSpan("2026-01", "2027-08")).toEqual({ since: "2025-09", until: "2025-12" });
    // A read starting after the entry: its whole year.
    expect(entryReadSpan("2026-10", "2027-10")).toEqual({ since: "2025-09", until: "2026-08" });
  });

  it("the payload finds c on the market read and that year together, in the same words as on a read reaching it", () => {
    const all = cellsWith(20_000_000, 50_000);
    const late = all.filter((c) => c.period >= "2026-01");
    const span = entryReadSpan("2026-01", "2027-08")!;
    const partners: string[] = [WORLD, ...NAMED_PARTNERS];
    const year = all.filter((c) => c.period >= span.since && c.period <= span.until && partners.includes(c.partner));
    // Without it the entry cannot be found: Sep–Dec 2025 are not read.
    expect(payloadOn(late).entries).toEqual([]);
    expect(payloadOn(late, year).entries).toEqual(P.entries);
    // Restated, it goes as before.
    const restated = cellsWith(1_000_000, 100_000);
    expect(payloadOn(restated.filter((c) => c.period >= "2026-01"), restated.filter((c) => c.period >= span.since && c.period <= span.until && partners.includes(c.partner))).entries).toEqual([]);
  });
});

describe("the quarter not yet filed is lettered where a line reads World or Rest of world in a category holding the lines", () => {
  const holds = (regions: string[], buckets: string[]) => regions.some((k) => k === "WORLD" || k === "ROW") && buckets.some((b) => b === "skincare" || b === "functional");

  it("each line by its regions, categories and months; the figure by its lines", () => {
    let lettered = 0;
    let bare = 0;
    for (const e of P.companies) {
      const n = e.nowcast;
      if (!n || !n.lines.length) continue;
      expect(n.monthsIn, e.companyId).toEqual(["2026-07", "2026-08"]);
      const buckets = e.record.categories.groups.filter((g) => g.compared && g.buckets.length).flatMap((g) => g.buckets);
      const m = nowcastMarks(e, P.entries);
      for (const l of n.lines) {
        const want = holds(l.regions.map((r) => r.key), buckets) ? ["c"] : [];
        expect(m?.lines[l.id] ?? [], `${e.companyId} ${l.id}`).toEqual(want);
      }
      const any = n.lines.some((l) => holds(l.regions.map((r) => r.key), buckets));
      expect(m?.value ?? [], e.companyId).toEqual(any ? ["c"] : []);
      if (any) lettered++;
      else bare++;
    }
    // The World-only ODMs and the names with a Rest of world line are lettered; a name reading named destinations only is not.
    expect(lettered).toBeGreaterThan(4);
    expect(bare).toBeGreaterThan(0);
    for (const id of ["cosmax", "kolmar-korea", "cnc-intl", "genic", "apr", "vt", "dalba-global"]) expect(nowcastMarks(P.companies.find((e) => e.companyId === id)!, P.entries)?.value, id).toEqual(["c"]);
  });

  it("goes with the entry: restated, nothing is lettered and nothing listed", () => {
    for (const e of RESTATED.companies) expect(nowcastMarks(e, RESTATED.entries), e.companyId).toBeNull();
    expect(companiesEntries(RESTATED.companies, RESTATED.entries)).toEqual([]);
    expect(companiesEntries(P.companies, P.entries).map((e) => e.letter)).toEqual(["c"]);
    // A payload cached before the field existed.
    expect(companiesEntries(P.companies, undefined)).toEqual([]);
    expect(nowcastMarks(P.companies[0], undefined)).toBeNull();
  });

  it("lists only what a shown quarter letters: a quarter left out beside a blank filed comparison names no entry", () => {
    // LG H&H's quarter is left out while its filed comparison compares no line (companiesView.nowcastCellOf); were
    // it the only one holding c, the tab's list would name an entry no figure on it carries.
    const shown = P.companies.filter((e) => nowcastCellOf(e) != null);
    const hidden = P.companies.filter((e) => nowcastCellOf(e) == null && nowcastMarks(e, P.entries)?.value.length);
    expect(companiesEntries(shown, P.entries).map((e) => e.letter)).toEqual(["c"]);
    expect(companiesEntries(hidden, P.entries)).toEqual([]);
    // The same quarter, lettered, with its filed comparison blanked: dropped from the list.
    const km = P.companies.find((e) => e.companyId === "kolmar-korea")!;
    expect(nowcastMarks(km, P.entries)?.value).toEqual(["c"]);
    expect(companiesEntries([km], P.entries).map((e) => e.letter)).toEqual(["c"]);
    const blank = { ...km, fold: { ...km.fold, mix: km.fold.mix ? { ...km.fold.mix, comparedLines: 0 } : null } };
    expect(nowcastCellOf(blank)).toBeNull();
    expect(nowcastMarks(blank, P.entries)?.value).toEqual(["c"]);
    expect(companiesEntries([blank], P.entries)).toEqual([]);
  });

  it("reads the months and the same months a year earlier, and only a category holding a line", () => {
    const cats = { groups: [{ id: "x", label: "x", buckets: ["skincare" as const], compared: true }], rationale: "t" };
    const makeup = { groups: [{ id: "x", label: "x", buckets: ["makeup" as const], compared: true }], rationale: "t" };
    expect(readingLetters(P.entries, ["WORLD"], cats, ["2026-08"])).toEqual(["c"]);
    expect(readingLetters(P.entries, ["ROW"], cats, ["2027-08"])).toEqual(["c"]);
    expect(readingLetters(P.entries, ["WORLD"], cats, ["2026-07"])).toEqual([]);
    expect(readingLetters(P.entries, ["US", "JP"], cats, ["2026-08"])).toEqual([]);
    expect(readingLetters(P.entries, ["WORLD"], makeup, ["2026-08"])).toEqual([]);
  });

  it("changes no figure: the method line reads as without its letters", () => {
    for (const e of P.companies) {
      const a = nowcastCell(e.nowcast);
      if (a) expect(a.value).toBe(e.nowcast!.marketGrowth);
    }
    // The line gives figures only on the destinations of the day the method changed (Australia inside Rest of world).
    const then = payloadOn(cellsWith(20_000_000, 50_000), undefined, regionsOn(QUARTER_METHOD_FROM));
    expect(then.entries.map((e) => e.letter)).toEqual(["c"]);
    const line = quarterMethodLine(then);
    expect(line).toMatch(/APR Corp [+−]\d+\.\d%\[c\] → [+−]\d+\.\d%\[c\]/);
    expect(strip(line)).toBe(quarterMethodLine({ ...then, entries: [] }));
    const apr = P.companies.find((e) => e.companyId === "apr")!;
    expect(quarterBeforeLetters(apr.record, "2026-Q3", "2026-08", P.entries)).toEqual(["c"]);
  });
});

describe("the 10-year view's quarter so far is lettered by the same rule", () => {
  // As the company-history route reads it: the entries from World and every named partner, the fold on the company's cells.
  const ctx = marketContext(cellsWith(20_000_000, 50_000));
  const restated = marketContext(cellsWith(1_000_000, 100_000));
  const entries = residualEntries(ctx.idx);
  const fold = (id: string, e: readonly EntryMark[] | undefined, market = ctx): CompanyHistoryFold => {
    const record = COMPANY_HISTORIES.find((r) => r.companyId === id)!;
    const fx = new Map(historyFxKeys(record).map((k) => [k, { rate: 1400 } as FxAverage]));
    return foldCompanyHistory({ record, market, fx, entries: e });
  };
  const running = (f: CompanyHistoryFold) => f.views.flatMap((v) => v.lines.filter((l) => l.running).map((l) => ({ v, l })));

  it("c on a line reading World or Rest of world in a category holding the lines; none elsewhere; the figures as without it", () => {
    expect(entries.map((e) => e.letter)).toEqual(["c"]);
    expect(residualEntries(restated.idx)).toEqual([]);
    let lettered = 0;
    let bare = 0;
    for (const r of COMPANY_HISTORIES) {
      const f = fold(r.companyId, entries);
      const without = fold(r.companyId, []);
      for (const { v, l } of running(f)) {
        expect(l.running!.monthsIn, `${r.companyId} ${l.id}`).toEqual(["2026-07", "2026-08"]);
        const s = r.series.find((x) => x.id === l.runs[l.runs.length - 1].series)!;
        const holds = s.comparator.link !== "none" && s.comparator.regions.some((k) => k === "WORLD" || k === "ROW") && s.buckets.some((b) => b === "skincare" || b === "functional");
        expect(l.running!.letters, `${r.companyId} ${v.basis} ${l.id}`).toEqual(holds ? ["c"] : []);
        if (holds) lettered++;
        else bare++;
        // The figure is the one without the letter.
        const twin = without.views.find((x) => x.basis === v.basis)!.lines.find((x) => x.id === l.id)!;
        expect(l.running!.market).toEqual(twin.running!.market);
        expect(twin.running!.letters).toEqual([]);
      }
    }
    expect(lettered).toBeGreaterThan(1);
    // Every register with a quarter so far on this bank reads World (Cosmax, Kolmar Korea, through 2Q26);
    // Amorepacific's and LG H&H's run through 3Q26, so they have none.
    expect(bare).toBe(0);
    for (const id of ["amorepacific", "lg-hnh"]) expect(running(fold(id, entries)), id).toEqual([]);
  });

  it("Cosmax and Kolmar Korea (World) carry c in the readout and the chart model; Amorepacific's named regions do not", () => {
    for (const id of ["cosmax", "kolmar-korea"]) {
      const f = fold(id, entries);
      const v = f.views.find((x) => x.isDefault)!;
      const l = v.lines.find((x) => x.running)!;
      expect(l.regions.map((r) => r.key), id).toEqual(["WORLD"]);
      const model = chartModel(l, "quarter", chartDomain(v, "quarter"));
      expect(model.running!.letters, id).toEqual(["c"]);
      const text = runningText(model.running!).text;
      expect(text, id).toMatch(/^Jul–Aug 2026 \(2 of 3 months of 3Q26\): exports [+−]\d+\.\d%\[c\] against Jul–Aug 2025; the company has not filed the quarter$/);
      // Restated: the same words, no letter.
      const r = fold(id, residualEntries(restated.idx), restated);
      const rl = r.views.find((x) => x.isDefault)!.lines.find((x) => x.id === l.id)!;
      expect(rl.running!.letters, id).toEqual([]);
      expect(runningText(chartModel(rl, "quarter", chartDomain(r.views.find((x) => x.isDefault)!, "quarter")).running!).text).not.toMatch(MARK_SPLIT);
    }
    for (const { l } of running(fold("amorepacific", entries))) expect(l.running!.letters, l.id).toEqual([]);
    // A payload cached before `letters` existed: nothing is lettered.
    const f = fold("cosmax", entries);
    const v = f.views.find((x) => x.isDefault)!;
    const l = v.lines.find((x) => x.running)!;
    const old = { ...l, running: { ...l.running!, letters: undefined } };
    expect(chartModel(old, "quarter", chartDomain(v, "quarter")).running!.letters).toEqual([]);
  });
});

describe("the filed comparison is lettered by the same rule", () => {
  // Since 21 Nov 2026 the 3Q26 records' filed comparison (3Q26 against 3Q25) holds Aug 2026: wherever a compared
  // line reads World or Rest of world in a category holding the entry's lines (companyEntries.readingLetters), its
  // market, outgrowth and contribution carry the letter, and so do the market at its mix, the outgrowth, the sentence
  // and the Overview's figures read from it (companyFold `marks`, companyEntries.filedMarks). The figures are those
  // without the letter.
  const MARKS: EntryMark[] = RESIDUAL_ENTRIES.map((e) => ({ ...e, lines: [...e.lines], text: "", source: e.source }));
  const filedPayload = (extra: number, kg: number, drivers = COMPANY_DRIVERS): CompaniesPayload => {
    const cells = syntheticCells("2025-01", "2026-09", GROWTH).map((c) =>
      c.partner === WORLD && c.period === C.period && c.hs10 === "3304991000" ? { ...c, value: c.value + extra, qty: c.qty + kg, first: c.first + extra } : c,
    );
    const fx = new Map<string, FxAverage>();
    for (const d of drivers) for (const sp of [d.current, d.prior]) fx.set(spanKey(sp), fxAt(1400, sp));
    return buildCompaniesPayload({
      now: new Date("2026-11-21T12:00:00Z"),
      drivers,
      exports: { ctx: marketContext(cells), source: "banked", banner: null, state: "current", message: "current", behind: false, readFailed: false },
      fx,
      prices: { result: null, failed: [] },
      registers: REGISTERS,
    });
  };
  const NOW = filedPayload(20_000_000, 50_000);
  const NOW_RESTATED = filedPayload(1_000_000, 100_000);
  const holdsC = (regions: readonly string[], buckets: readonly string[]) => regions.some((k) => k === "WORLD" || k === "ROW") && buckets.some((b) => b === "skincare" || b === "functional");

  it("each compared line by its regions, its compared categories and the current and base periods' months; the mix by its lines", () => {
    expect(NOW.entries.map((e) => e.letter)).toEqual(["c"]);
    const lettered: string[] = [];
    for (const e of NOW.companies) {
      const d = e.record;
      const months = [...periodRange(d.current.from, d.current.to), ...periodRange(d.prior.from, d.prior.to)];
      const reaches = RESIDUAL_ENTRIES.some((x) => months.includes(x.period));
      const buckets = d.categories.groups.filter((g) => g.compared && g.buckets.length).flatMap((g) => g.buckets);
      const m = filedMarks(e);
      for (const l of e.fold.lines.filter((x) => x.compared)) {
        const want = reaches && holdsC(l.regions.map((r) => r.key), buckets) ? ["c"] : [];
        expect(m?.lines[l.id] ?? [], `${e.companyId} ${l.id}`).toEqual(want);
        // The rule the quarter not yet filed reads, on the filed comparison's own months.
        expect(m?.lines[l.id] ?? [], `${e.companyId} ${l.id}`).toEqual(readingLetters(MARKS, l.regions.map((r) => r.key), d.categories, months).filter(() => reaches));
      }
      const any = Object.values(m?.lines ?? {}).some((x) => x.length);
      expect(m?.value ?? [], e.companyId).toEqual(any ? ["c"] : []);
      if (any) lettered.push(e.companyId);
      // The sentence carries it after the market figure and the difference; without it, the words are the same.
      const ra = e.fold.readsAs;
      if (ra && any) expect(ra.text, e.companyId).toMatch(/[+−]?\d+\.\d%\[c\] — a difference of [+−]\d+\.\dpp\[c\]\.$/);
      if (ra && !any) expect(ra.text, e.companyId).not.toMatch(MARK_SPLIT);
    }
    // The 3Q26 records whose compared lines read World or Rest of world: d'Alba's Others (Rest of world) and the ODM
    // parents (World: Cosmax, Kolmar Korea, Cosmecca, C&C International, Genic). CLIO's, Manyo's, Silicon2's,
    // Amorepacific's and LG H&H's 3Q26 lines read named destinations only, iFamily SC compares none; the records on
    // H1 2026 or 2Q26 do not reach Aug 2026.
    expect(lettered.sort()).toEqual(LETTERED_FILED);
    // The records whose filed period reaches the entry's month.
    expect(NOW.companies.filter((e) => e.record.current.to >= C.period).map((e) => e.companyId).sort()).toEqual(
      COMPANY_DRIVERS.filter((d) => d.current.label === "3Q26").map((d) => d.companyId).sort(),
    );
  });

  it("changes no figure, and goes with the entry: restated, nothing is lettered and nothing listed", () => {
    for (const e of NOW.companies) {
      const twin = NOW_RESTATED.companies.find((x) => x.companyId === e.companyId)!;
      expect(filedMarks(twin), e.companyId).toBeNull();
      if (e.fold.readsAs) expect(e.fold.readsAs.text.replace(new RegExp(MARK_SPLIT.source, "g"), ""), e.companyId).toBe(e.fold.readsAs.text.replace(/\[c\]/g, ""));
    }
    expect(NOW_RESTATED.entries).toEqual([]);
    expect(companiesEntries(NOW_RESTATED.companies, NOW_RESTATED.entries)).toEqual([]);
    // Listed once on the tab from the filed comparisons alone: a 3Q26 record's quarter not yet filed (4Q26) has no month in.
    const q3 = NOW.companies.filter((e) => e.record.current.label === "3Q26");
    expect(q3.filter((e) => nowcastCellOf(e) != null)).toEqual([]);
    expect(companiesEntries(q3, NOW.entries).map((e) => e.letter)).toEqual(["c"]);
    expect(companiesEntries(q3.filter((e) => !LETTERED_FILED.includes(e.companyId)), NOW.entries)).toEqual([]);
    // A payload cached before the field existed letters nothing.
    const old = { ...NOW.companies[0], fold: { ...NOW.companies[0].fold, marks: undefined } };
    expect(filedMarks(old)).toBeNull();
  });

  it("letters the context comparison by its own categories", () => {
    for (const e of NOW.companies) {
      const sec = e.record.secondary;
      const m = filedMarks(e);
      if (!sec) {
        expect(m?.secondary ?? [], e.companyId).toEqual([]);
        continue;
      }
      const months = [...periodRange(e.record.current.from, e.record.current.to), ...periodRange(e.record.prior.from, e.record.prior.to)];
      const buckets = sec.categories.groups.flatMap((g) => g.buckets);
      const want = RESIDUAL_ENTRIES.some((x) => months.includes(x.period)) && e.fold.lines.some((l) => l.compared && holdsC(l.regions.map((r) => r.key), buckets)) ? ["c"] : [];
      expect(m?.secondary ?? [], e.companyId).toEqual(want);
    }
  });

  it("carries the letter into the Overview: the tile's outgrowth per name and the results-day line", () => {
    const r = companiesRead(NOW);
    for (const c of [...r.faster, ...r.slower, ...r.level]) expect(c.marks ?? [], c.companyId).toEqual(LETTERED_FILED.includes(c.companyId) ? ["c"] : []);
    for (const id of LETTERED_FILED) {
      const e = NOW.companies.find((x) => x.companyId === id)!;
      const line = filingLine(e);
      expect(line, id).toMatch(/[+−]\d+\.\d%\[c\]; outgrowth [+−]\d+\.\dpp\[c\]\.$/);
      expect(strip(line), id).toBe(filingLine({ ...e, fold: { ...e.fold, marks: null } }));
    }
  });
});

describe("no 10-year point holds the entry yet", () => {
  // The 10-year view letters only its quarter so far. A 3Q26 point transcribed into companyHistory/*.ts on a line
  // reading World or Rest of world brings the entry into a filed comparison — the quarter, the trailing four
  // quarters to it and the four after, the chart, stat boxes, table and "Reads as" — which must be lettered first.
  it("on every 10-year point's comparison: the quarter, the trailing four and a half year, each against a year earlier", () => {
    const marks = RESIDUAL_ENTRIES.map((e) => ({ ...e, lines: [...e.lines], text: "", source: e.source }));
    const months = (q: PointKey) => (isQuarterKey(q) ? quarterMonths(q) : periodRange(makePeriod(Number(q.slice(0, 4)), 1), makePeriod(Number(q.slice(0, 4)), 6)));
    let n = 0;
    for (const r of COMPANY_HISTORIES)
      for (const s of r.series) {
        if (s.comparator.link === "none") continue;
        for (const p of s.points) {
          if (p.krwMn == null) continue;
          const reads = [months(p.q), ...(isQuarterKey(p.q) ? [[0, 1, 2, 3].flatMap((k) => quarterMonths(addQuarters(p.q, -k)))] : [])];
          for (const m of reads) expect(marketLetters(marks, s.comparator.regions, s.buckets, m), `${s.id} ${p.q} holds an entry: letter the filed comparison`).toEqual([]);
          n++;
        }
      }
    expect(n).toBeGreaterThan(500);
    // It fires on the first such point: 3Q26 on World, and 3Q27 against it.
    for (const q of ["2026-Q3", "2027-Q3"] as const) expect(marketLetters(marks, ["WORLD"], ["skincare"], quarterMonths(q)), q).toEqual(["c"]);
  });
});
