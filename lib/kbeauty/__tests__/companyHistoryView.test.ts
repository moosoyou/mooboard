import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { historyRecord } from "../companyHistory";
import type { CompanyHistoryRecord } from "../companyHistory/types";
import { marketContext } from "../companyFold";
import { BANNED_WORDS, drawnSeries, eventLetters, foldCompanyHistory, historyFxKeys, quarterRange, smallBaseOnly, type CompanyHistoryFold, type HistoryLineFold } from "../companyHistoryFold";
import { COMPANY_HISTORIES } from "../companyHistory";
import {
  HISTORY_IDENTITY,
  HISTORY_LEDE,
  HISTORY_LEDE_SHORT,
  TRAILING_PREFIX,
  Y_CLIP,
  chartDomain,
  chartModel,
  disclosureComparison,
  drawnLines,
  eventCode,
  eventDate,
  eventHeadline,
  eventTag,
  isDrawn,
  listDates,
  NOT_COMPARED_HEADING,
  exportsLegend,
  eventWindow,
  latestPoint,
  BREAKS_SHOWN,
  breakListLink,
  disclosureCount,
  lflRanges,
  latestCompared,
  lineEvents,
  qLabel,
  readout,
  runningText,
  signedTicks,
  sharePct,
  shareText,
  sourceLabel,
  sourceParts,
  docName,
  statBoxes,
  viewSentences,
} from "../companyHistoryView";
import type { FxAverage } from "../fx";
import { syntheticCells } from "./companyFixtures";

/**
 * The 10-year card's view model (lib/kbeauty/companyHistoryView.ts): what the
 * chart draws where, and in which words — on the fold test's fixture bank
 * (from 2016-09, every member read, USD/KRW flat 1,400), so every expectation
 * follows from the declared records and the rule, not from live data.
 */

const CELLS = syntheticCells("2016-09", "2026-08", { region: { US: 1.3, EU27: 1.2, JP: 1.1, ROW: 1.25 } });
const CTX = marketContext(CELLS);
const flatFx = (r: CompanyHistoryRecord) => new Map<string, FxAverage>(historyFxKeys(r).map((k) => [k, { rate: 1400 } as FxAverage]));
const fold = (id: string, cells = CELLS): CompanyHistoryFold => {
  const r = historyRecord(id)!;
  return foldCompanyHistory({ record: r, market: cells === CELLS ? CTX : marketContext(cells), fx: flatFx(r) });
};
const AP = fold("amorepacific");
const LG = fold("lg-hnh");
const CX = fold("cosmax");
const KM = fold("kolmar-korea");
const ALL = [AP, LG, CX, KM];
const view = (f: CompanyHistoryFold, basis: string) => f.views.find((v) => v.basis === basis)!;
const line = (f: CompanyHistoryFold, basis: string, id: string): HistoryLineFold => view(f, basis).lines.find((l) => l.id === id)!;

describe("which lines are drawn", () => {
  it("draws compared lines with a comparator; every other line is left off the card, its reason in Reference", () => {
    expect(drawnLines(view(AP, "parent_separate")).map((l) => l.id)).toEqual(["asia", "north_america", "other"]);
    expect(drawnLines(view(AP, "dart_consolidated")).map((l) => l.id)).toEqual(["asia", "north_america", "other"]);
    // EMEA has one like-for-like quarter: not drawn.
    expect(drawnLines(view(AP, "ir")).map((l) => l.id)).toEqual(["greater_china", "other_asia", "americas"]);
    // LG H&H: China and Other Asia only — Japan and North America have no export link ('none').
    expect(drawnLines(view(LG, "dart_consolidated")).map((l) => l.id)).toEqual(["china", "other_asia"]);
    expect(view(LG, "dart_consolidated").lines.filter((l) => !isDrawn(l)).map((l) => l.id).sort()).toEqual(["europe", "japan", "korea", "latin_america", "north_america", "other"]);
    // ODMs: both lines against the World; Kolmar's parent China not drawn.
    expect(drawnLines(view(CX, "parent_separate")).map((l) => l.id)).toEqual(["revenue", "exports"]);
    expect(drawnLines(view(KM, "parent_separate")).map((l) => l.id)).toEqual(["revenue", "abroad"]);
    expect(view(KM, "parent_separate").lines.filter((l) => !isDrawn(l)).map((l) => l.id)).toEqual(["china"]);
    for (const f of [CX, KM]) for (const l of drawnLines(f.views[0])) expect(l.regions.map((r) => r.key), `${f.companyId} ${l.id}`).toEqual(["WORLD"]);
    // The card has no "Not compared" list of its own: what is left out is said once, in Reference.
    const card = fs.readFileSync(path.resolve(__dirname, "../../../components/kbeauty/CompanyHistoryView.tsx"), "utf8");
    expect(card).not.toMatch(/NOT_COMPARED_HEADING|function NotCompared\(/);
  });
});

describe("Reference's Long-run disclosure", () => {
  it("reads a line the card lists under 'Not compared on this basis' the same way — never as a compared market link", () => {
    // Live: Amorepacific IR EMEA read "market link, composite — Korean exports to EU-27, the United Kingdom and the
    // Middle East" in Reference while the card listed it, not drawn (one like-for-like quarter).
    const emea = line(AP, "ir", "emea");
    expect(isDrawn(emea)).toBe(false);
    expect(disclosureComparison(emea).compared).toBe(false);
    expect(disclosureComparison(emea).text).toMatch(/^Not compared on this basis: One like-for-like quarter \(1Q24\)/);
    // A line with no export link says the record's own reason, never a bare "no export comparison".
    const japan = line(LG, "dart_consolidated", "japan");
    expect(disclosureComparison(japan).text).toBe(`Not compared on this basis: ${japan.notCompared!.replace(/^Not compared:\s*/, "")}`);
    expect(disclosureComparison(japan).text).toMatch(/Ginza Stefany/);
    expect(disclosureComparison(line(AP, "ir", "americas")).text).toMatch(/^market link, approximate — Korean exports to the United States$/);
    for (const f of ALL)
      for (const v of f.views)
        for (const l of v.lines) {
          const d = disclosureComparison(l);
          expect(d.compared, `${f.companyId} ${v.basis} ${l.id}`).toBe(isDrawn(l));
          expect(d.text.startsWith(NOT_COMPARED_HEADING), `${f.companyId} ${v.basis} ${l.id}`).toBe(!isDrawn(l));
          if (!d.compared) {
            expect(d.text, l.id).not.toMatch(/ link, /);
            expect(d.text.length - NOT_COMPARED_HEADING.length, `${f.companyId} ${v.basis} ${l.id}`).toBeGreaterThan(10);
          }
        }
    const lr = fs.readFileSync(path.resolve(__dirname, "../../../components/kbeauty/LongRunDisclosure.tsx"), "utf8");
    expect(lr).toMatch(/\{disclosureComparison\(l\)\.text\}/);
    expect(lr).not.toMatch(/comparator\.link === "none"/);
  });
});

describe("a line's share", () => {
  it("state a share under a tenth of a percent in words, not as 0.0%", () => {
    expect(sharePct(0.00037)).toBe("under 0.1%");
    expect(sharePct(0.0005)).toBe("0.1%");
    expect(sharePct(0.0019)).toBe("0.2%");
    expect(sharePct(0.145)).toBe("14.5%");
    expect(sharePct(0)).toBe("0.0%");
  });
});

describe("the legend's dashed line", () => {
  it("names the region when there is one, and counts the regions summed when there are several", () => {
    expect(exportsLegend(line(CX, "parent_separate", "revenue"))).toBe("Korean exports to the World");
    expect(exportsLegend(line(KM, "parent_separate", "abroad"))).toBe("Korean exports to the World");
    expect(exportsLegend(line(LG, "dart_consolidated", "china"))).toBe("Korean exports to China");
    expect(exportsLegend(line(AP, "parent_separate", "asia"))).toBe("Korean exports to its five regions, summed");
  });
});

describe("the x-axis", () => {
  it("starts at the comparable span the summaries count from, and ends at the quarter the exports have reached", () => {
    for (const [f, basis] of [[AP, "parent_separate"], [AP, "dart_consolidated"], [LG, "dart_consolidated"], [CX, "parent_separate"]] as const) {
      const v = view(f, basis);
      const d = chartDomain(v, "quarter");
      const first = drawnLines(v)
        .filter((l) => l.counts.quarter.firstCompared)
        .map((l) => l.counts.quarter.since!)
        .sort()[0];
      expect(d[0], `${f.companyId} ${basis}`).toBe(first);
      // The card's one "since": the header names the quarter the axis starts at.
      expect(v.header, `${f.companyId} ${basis}`).toMatch(new RegExp(` · since ${qLabel(first)}$`));
      // Exports through Aug 2026: the axis ends at 3Q26 — the running quarter one slot past Cosmax's and Kolmar Korea's
      // last filing (2Q26), and Amorepacific's and LG H&H's last filing itself.
      expect(d[d.length - 1], `${f.companyId} ${basis}`).toBe("2026-Q3");
    }
    // LG H&H's first comparison is 1Q22, but its span runs from 4Q17: the years before show as gaps, as
    // interior gaps do, and the header and every line's summary share "since 4Q17".
    const lg = view(LG, "dart_consolidated");
    expect(chartDomain(lg, "quarter")[0]).toBe("2017-Q4");
    expect(lg.header).toBe("filings through 3Q26 · exports through Aug 2026 · since 4Q17");
    for (const l of drawnLines(lg)) if (l.counts.quarter.firstCompared) expect(l.text.summary, l.id).toMatch(/ since 4Q17[ .]/);
    expect(chartDomain(view(KM, "parent_separate"), "quarter")[0]).toBe("2018-Q3");
    // The trailing measure ends at the last filed quarter (no running point there).
    const t = chartDomain(view(AP, "parent_separate"), "trailing");
    expect(t[t.length - 1]).toBe("2026-Q3");
    const tc = chartDomain(view(CX, "parent_separate"), "trailing");
    expect(tc[tc.length - 1]).toBe("2026-Q2");
  });

  it("is one frame per view, whichever line is shown", () => {
    const v = view(AP, "parent_separate");
    const d = chartDomain(v, "quarter");
    for (const l of drawnLines(v)) expect(chartModel(l, "quarter", d).slots.map((s) => s.q)).toEqual(d);
  });
});

describe("the chart never draws a quarter that is not like-for-like", () => {
  it("draws only compared quarters — both lines together — and leaves every other quarter an unmarked gap", () => {
    let gaps = 0;
    for (const f of ALL)
      for (const v of f.views)
        for (const l of drawnLines(v))
          for (const m of ["quarter", "trailing"] as const) {
            const d = chartDomain(v, m);
            for (const s of chartModel(l, m, d).slots) {
              // No tick, no held dot, no hatch: a slot carries its numbers or nothing.
              expect(Object.keys(s).sort(), `${f.companyId} ${l.id} ${s.q}`).toEqual(["company", "diffPp", "label", "markers", "market", "point", "q"]);
              if (s.point?.state === "compared") {
                expect(s.company, `${f.companyId} ${l.id} ${s.q}`).not.toBeNull();
                expect(s.market, `${f.companyId} ${l.id} ${s.q}`).not.toBeNull();
                continue;
              }
              gaps++;
              expect(s.company, `${f.companyId} ${l.id} ${s.q}`).toBeNull();
              expect(s.market, `${f.companyId} ${l.id} ${s.q}`).toBeNull();
              expect(s.diffPp).toBeNull();
            }
          }
    expect(gaps).toBeGreaterThan(100);
  });

  it("leaves a small year-earlier base and a held figure as plain gaps — Amorepacific's parent Other, Cosmax's 3Q18", () => {
    const l = line(AP, "parent_separate", "other");
    const model = chartModel(l, "quarter", chartDomain(view(AP, "parent_separate"), "quarter"));
    const at = (q: string) => model.slots.find((s) => s.q === q)!;
    expect(smallBaseOnly(at("2018-Q2").point!)).toBe(true);
    expect(at("2018-Q2")).toMatchObject({ company: null, market: null, diffPp: null });
    expect(at("2021-Q3")).toMatchObject({ company: null, market: null, diffPp: null });
    // The readout of a gap is its quarter label alone — what is missing, and why, is the Reference's.
    expect(readout(AP, l, at("2018-Q2"), "quarter")).toEqual({ head: "2Q18", parts: [] });
    // Cosmax's 2017Q3 export print conflicts; 3Q18 compares against it — a gap.
    const cx = chartModel(line(CX, "parent_separate", "exports"), "quarter", chartDomain(view(CX, "parent_separate"), "quarter")).slots.find((x) => x.q === "2018-Q3")!;
    expect(cx.point?.state).toBe("withheld");
    expect(cx).toMatchObject({ company: null, market: null });
  });

  it("reads the y-scale off like-for-like points only, clipped at ±150%", () => {
    for (const f of ALL)
      for (const v of f.views)
        for (const l of drawnLines(v))
          for (const m of ["quarter", "trailing"] as const) {
            const model = chartModel(l, m, chartDomain(v, m));
            expect(model.y.lo).toBeGreaterThanOrEqual(-Y_CLIP - 1e-9);
            expect(model.y.hi).toBeLessThanOrEqual(Y_CLIP + 1e-9);
            expect(model.y.ticks).toContain(0);
            // A withheld quarter's as-filed rate, however large, never widens the axis.
            const lfl = model.slots.flatMap((s) => [s.company, s.market]).filter((x): x is number => x != null);
            if (model.running?.growth != null) lfl.push(model.running.growth);
            const span = (xs: number[]) => [Math.max(-Y_CLIP, Math.min(0, ...xs)), Math.min(Y_CLIP, Math.max(0, ...xs))];
            const [lo, hi] = span(lfl);
            expect(model.y.lo).toBeLessThanOrEqual(lo + 1e-9);
            expect(model.y.hi).toBeGreaterThanOrEqual(hi - 1e-9);
          }
  });

  it("leaves out a like-for-like quarter whose export months were not all read — no hatch, and never the company line alone", () => {
    const cells = CELLS.filter((c) => !(c.partner === "RU" && c.period === "2025-02"));
    const f = fold("amorepacific", cells);
    const l = line(f, "parent_separate", "other");
    const s = chartModel(l, "quarter", chartDomain(view(f, "parent_separate"), "quarter")).slots.find((x) => x.q === "2025-Q1")!;
    expect(s.point!.state).toBe("market_withheld");
    expect(s.point!.yoy.usd).not.toBeNull();
    expect(s.company).toBeNull();
    expect(s.market).toBeNull();
  });
});

describe("what the chart marks", () => {
  it("divides LG H&H's two runs at 1Q18 and never joins them", () => {
    const l = line(LG, "dart_consolidated", "china");
    // On a frame that reaches back to 4Q17 the hand-over is a divider.
    const model = chartModel(l, "quarter", quarterRange("2017-Q4", "2026-Q3"));
    expect(model.dividers).toEqual([{ index: 1, label: "IFRS 15 basis from 1Q18" }]);
    expect(model.slots[0].point!.series).toBe("lghh.pre.china");
    expect(model.slots[1].point!.series).toBe("lghh.dart.china");
    // The card's own frame starts at the span (4Q17), so the hand-over — a fact about the filings — is drawn there too.
    expect(chartModel(l, "quarter", chartDomain(view(LG, "dart_consolidated"), "quarter")).dividers).toEqual([{ index: 1, label: "IFRS 15 basis from 1Q18" }]);
  });

  it("ends Cosmax's direct exports where they stop being disclosed", () => {
    const l = line(CX, "parent_separate", "exports");
    const d = chartDomain(view(CX, "parent_separate"), "quarter");
    const model = chartModel(l, "quarter", d);
    expect(model.end).toEqual({ index: d.indexOf("2025-Q2"), label: "ends 2Q25 (no longer disclosed)" });
    expect(model.running).toBeNull();
    expect(chartModel(line(CX, "parent_separate", "revenue"), "quarter", d).end).toBeNull();
  });

  it("shows the market's quarter so far in single-quarter mode only, labelled n of 3", () => {
    // Cosmax files through 2Q26 (Amorepacific and LG H&H through 3Q26: no quarter so far on this bank).
    const l = line(CX, "parent_separate", "revenue");
    const q = chartModel(l, "quarter", chartDomain(view(CX, "parent_separate"), "quarter"));
    expect(q.running).toMatchObject({ label: "3Q26", months: 2, of: 3 });
    expect(q.running!.growth).not.toBeNull();
    expect(runningText(q.running!).text).toMatch(/^Jul–Aug 2026 \(2 of 3 months of 3Q26\): exports [+−]\d+\.\d% against Jul–Aug 2025; the company has not filed the quarter$/);
    expect(chartModel(l, "trailing", chartDomain(view(CX, "parent_separate"), "trailing")).running).toBeNull();
    expect(chartModel(line(AP, "parent_separate", "asia"), "quarter", chartDomain(view(AP, "parent_separate"), "quarter")).running).toBeNull();
  });

  it("gives each event on a drawn line a letter of its own — one letter, one event, on a chart and in Reference", () => {
    // Live: LG H&H Other Asia showed M twice (MILLE 2018-07, Malaysia 2019-01), Kolmar N three times, Cosmax N twice,
    // Amorepacific DART Other R twice; LG H&H's Reference list used [K] four times. LG H&H declares 30 events.
    for (const f of ALL) {
      const letters = f.events.map((e) => e.marker).filter((m): m is string => !!m);
      expect(new Set(letters).size, f.companyId).toBe(letters.length);
      for (const m of letters) expect(m, f.companyId).toMatch(/^[A-Z]$/);
      const drawn = new Set(f.views.flatMap((v) => v.lines.filter(isDrawn).flatMap((l) => l.runs.map((r) => r.series))));
      for (const e of f.events) expect(e.marker != null, `${f.companyId} ${e.id}`).toBe(e.lines.some((id) => drawn.has(id)));
      // On every chart, a letter stands for one event and an event for one letter.
      for (const v of f.views)
        for (const l of drawnLines(v))
          for (const m of ["quarter", "trailing"] as const) {
            const marks = chartModel(l, m, chartDomain(v, m)).slots.flatMap((s) => s.markers);
            const byLetter = new Map<string, Set<string>>();
            for (const x of marks) byLetter.set(x.marker, new Set([...(byLetter.get(x.marker) ?? []), x.id]));
            for (const [letter, ids] of byLetter) expect(ids.size, `${f.companyId} ${v.basis} ${l.id} ${m}: ${letter}`).toBe(1);
          }
    }
    const lg = (id: string) => LG.events.find((e) => e.id === id)!;
    expect(LG.events.length).toBe(31);
    expect(LG.events.filter((e) => e.marker).length).toBe(12);
    expect([lg("lghh-mille").marker, lg("lghh-malaysia-whoo").marker]).toEqual(["M", "N"]);
    // A declared letter is kept by the first event to hold it: T = Tata Harper, C = COSRX.
    expect(AP.events.find((e) => e.id === "ap-tata")!.marker).toBe("T");
    expect(AP.events.find((e) => e.id === "ap-cosrx")!.marker).toBe("C");
    expect(KM.events.map((e) => e.marker)).toEqual(["P", "N", "O", "Q", "R", "S"]);
    // The fold's letters are eventLetters' own, and drawnSeries is the view's isDrawn on the record.
    for (const f of ALL) {
      const r = historyRecord(f.companyId)!;
      expect(Object.fromEntries(eventLetters(r))).toEqual(Object.fromEntries(f.events.filter((e) => e.marker).map((e) => [e.id, e.marker])));
      expect([...drawnSeries(r)].sort()).toEqual([...new Set(f.views.flatMap((v) => drawnLines(v).flatMap((l) => l.runs.map((x) => x.series))))].sort());
    }
    // An event on no drawn line (Amorepacific's Korea-only transfers) is known by its number: "#5" in a table.
    const osulloc = AP.events.find((e) => e.id === "ap-osulloc")!;
    expect(osulloc.marker).toBeNull();
    expect(eventCode(osulloc)).toBe(`#${osulloc.number}`);
    expect(eventCode(AP.events.find((e) => e.id === "ap-tata")!)).toBe("T7");
    // Reference prints [letter] only where there is one.
    const lr = fs.readFileSync(path.resolve(__dirname, "../../../components/kbeauty/LongRunDisclosure.tsx"), "utf8");
    expect(lr).toMatch(/\{e\.marker \? `\[\$\{e\.marker\}\] ` : ""\}/);
  });

  it("puts declared events under their quarter as neutral letters, including quarters with no comparison", () => {
    const l = line(AP, "dart_consolidated", "north_america");
    const model = chartModel(l, "quarter", chartDomain(view(AP, "dart_consolidated"), "quarter"));
    expect(model.slots.find((s) => s.q === "2022-Q4")!.markers.map((m) => m.marker)).toContain("T");
    expect(model.slots.find((s) => s.q === "2024-Q2")!.markers.map((m) => m.marker)).toContain("C");
    const exp = chartModel(line(CX, "parent_separate", "exports"), "quarter", chartDomain(view(CX, "parent_separate"), "quarter"));
    expect(exp.slots.find((s) => s.q === "2025-Q3")!.markers.length).toBeGreaterThan(0);
  });

  it("states a line's size under the chips — Kolmar's sales abroad, Cosmax's exports — and nothing for a line that is the total", () => {
    expect(shareText(line(KM, "parent_separate", "abroad"))).toMatch(/^Share of revenue on this basis: \d+\.\d%–\d+\.\d% a year, FY2017–FY2025; \d+\.\d% in H1 2026\.$/);
    expect(shareText(line(CX, "parent_separate", "exports"))).toMatch(/FY2017–FY2024; \d+\.\d% in H1 2025\.$/);
    expect(shareText(line(CX, "parent_separate", "revenue"))).toBeNull();
    expect(shareText(line(KM, "parent_separate", "revenue"))).toBeNull();
  });

  it("shows a share strip only where the line is not the whole total", () => {
    const d = chartDomain(view(CX, "parent_separate"), "quarter");
    expect(line(CX, "parent_separate", "revenue").share.every((s) => s.share === 1)).toBe(true);
    const ex = chartModel(line(CX, "parent_separate", "exports"), "quarter", d);
    expect(ex.share.length).toBeGreaterThan(5);
    for (const s of ex.share) expect(s.to).toBeGreaterThanOrEqual(s.from);
  });
});

describe("the stat boxes", () => {
  it("print the line's newest COMPARED quarter, dated — company, exports, and the difference coloured by its sign", () => {
    let n = 0;
    for (const f of ALL)
      for (const v of f.views)
        for (const l of drawnLines(v))
          for (const m of ["quarter", "trailing"] as const) {
            const s = statBoxes(f, l, m);
            const p = latestCompared(l, m);
            if (!p) {
              expect(s, `${f.companyId} ${l.id} ${m}`).toBeNull();
              continue;
            }
            expect(s!.period, `${f.companyId} ${l.id} ${m}`).toMatch(/^Latest compared · /);
            expect(s!.boxes[2].diffPp).toBeCloseTo(p.diffPp!, 9);
            for (const b of s!.boxes) expect(Object.keys(b), `${f.companyId} ${l.id}`).not.toEqual(expect.arrayContaining(["outline"]));
            for (const b of s!.boxes) expect(`${b.value} ${b.sub}`, `${f.companyId} ${l.id}`).not.toMatch(/withheld|not like-for-like|no rate|as filed/);
            n++;
          }
    expect(n).toBeGreaterThan(20);
  });

  it("read LG H&H China's 1Q25 and Amorepacific's DART Other's newest comparison, not a withheld latest quarter", () => {
    // LG Pra.L (Jun 2025) holds 2Q25–2Q26: the boxes date their quarter rather than say why the newer ones are gaps.
    expect(statBoxes(LG, line(LG, "dart_consolidated", "china"), "quarter")!.period).toBe("Latest compared · 1Q25 against 1Q24");
    const other = line(AP, "dart_consolidated", "other");
    const s = statBoxes(AP, other, "quarter")!;
    expect(latestPoint(other, "quarter")!.state).toBe("withheld");
    expect(s.period).toBe(`Latest compared · ${latestCompared(other, "quarter")!.label} against ${qLabel(latestCompared(other, "quarter")!.prior!.q)}`);
    expect(s.boxes[2].value).toMatch(/^[+−]\d+\.\dpp$/);
  });
});

describe("a declared event that is not a break", () => {
  it("is tagged 'noted, not a break' in the list and the readout — a break never is", () => {
    const tagged = ALL.flatMap((f) => f.events).filter((e) => eventTag(e) != null);
    const breaks = ALL.flatMap((f) => f.events).filter((e) => eventTag(e) == null);
    expect(tagged.length).toBeGreaterThan(0);
    expect(breaks.length).toBeGreaterThan(0);
    for (const e of tagged) expect(e.effect !== "withhold" || !e.window, e.id).toBe(true);
    for (const e of breaks) expect(e.effect === "withhold" && !!e.window, e.id).toBe(true);
    // Live: Kolmar's 2Q26 is compared, and its marker (MOD Materials, a subsidiary) reads as a note, not a break.
    const l = line(KM, "parent_separate", "revenue");
    const s = chartModel(l, "quarter", chartDomain(view(KM, "parent_separate"), "quarter")).slots.find((x) => x.q === "2026-Q2")!;
    expect(s.point?.state).toBe("compared");
    const r = readout(KM, l, s, "quarter");
    const ev = r.parts.filter((x) => x.tone === "faint").map((x) => x.text);
    expect(ev.length).toBeGreaterThan(0);
    for (const t of ev) expect(t).toMatch(/\(noted, not a break\)$/);
    // The card prints the tag beside the headline.
    expect(fs.readFileSync(path.join(__dirname, "../../../components/kbeauty/CompanyHistoryView.tsx"), "utf8")).toMatch(/\{eventTag\(e\) && <span className="text-text-faint"> · \{eventTag\(e\)\}<\/span>\}/);
  });
});

describe("words", () => {
  it("read a quarter that is not compared as its label and its event letters only — never a reason on the face", () => {
    let n = 0;
    for (const f of ALL)
      for (const v of f.views)
        for (const l of drawnLines(v)) {
          const d = chartDomain(v, "quarter");
          for (const s of chartModel(l, "quarter", d).slots) {
            if (s.point?.state === "compared") continue;
            const r = readout(f, l, s, "quarter");
            expect(r.head).toBe(s.label);
            expect(r.parts.map((x) => x.text)).toEqual(
              s.markers.map((mk) => {
                const e = f.events.find((x) => x.id === mk.id)!;
                return `${mk.marker} · ${e.label}${eventTag(e) ? ` (${eventTag(e)})` : ""}`;
              }),
            );
            for (const x of r.parts) expect(x.text, `${f.companyId} ${l.id} ${s.q}`).not.toMatch(/withheld|not read|small base|no rate|not like-for-like/);
            n++;
          }
        }
    expect(n).toBeGreaterThan(50);
  });

  it("never use a causal or verdict word, never 'sustainability', never promise ten years", () => {
    const fixed = [HISTORY_IDENTITY, HISTORY_LEDE, HISTORY_LEDE_SHORT];
    for (const f of ALL)
      for (const t of [...viewSentences(f), ...fixed]) {
        const low = t.toLowerCase();
        for (const w of BANNED_WORDS) expect(low.includes(w), `"${w}" in: ${t}`).toBe(false);
        expect(t).not.toMatch(/10 years|ten years/i);
      }
  });

  it("date an event at the precision the filing gives, in one format for every precision", () => {
    const ev = (id: string) => [...AP.events, ...LG.events, ...KM.events].find((e) => e.id === id)!;
    // The list switched between "2020-11-13", "Jun 2025" and "4Q23"; now day, month(s) and year in words throughout.
    expect(eventDate(ev("ap-tata"))).toBe("27 Oct 2022");
    expect(eventDate(ev("lghh-prael"))).toBe("Jun 2025");
    expect(eventDate(ev("ap-goutal-merger"))).toBe("Oct–Dec 2023");
    expect(eventDate(ev("kolmar-mod"))).toBe("Jan–Jun 2026");
    expect(eventDate(ev("ap-goutal-exit"))).toBe("2025");
    expect(eventWindow(ev("ap-cosrx"))).toBe("not compared 2Q24–2Q25");
    expect(eventWindow(ev("ap-taxonomy-2017"))).toBe("a note");
    for (const e of [...AP.events, ...LG.events, ...CX.events, ...KM.events]) expect(eventDate(e), e.id).toMatch(/^(?:\d{1,2} )?(?:[A-Z][a-z]{2}(?:–[A-Z][a-z]{2})? )?\d{4}$/);
  });

  it("say an event's date once in a list: the headline drops the label's own date, and every other date is in the list's format", () => {
    const ev = (id: string) => ALL.flatMap((f) => f.events).find((e) => e.id === id)!;
    // Live, LG H&H in Reference: "2020-11-13 · REACH … acquired 2020-11-13".
    expect(eventHeadline(ev("lghh-reach-euthymol"))).toBe("REACH (North America, Europe) and Euthymol (global) rights acquired");
    expect(eventHeadline(ev("ap-tata"))).toBe("Tata Harper acquired; made and sold in the US");
    expect(eventHeadline(ev("lghh-hk"))).toBe("LG H&H HK Ltd acquired; booking line not disclosed");
    expect(eventHeadline(ev("lghh-prael"))).toBe("LG Pra.L beauty-device brand and assets acquired from LG Electronics");
    expect(eventHeadline(ev("ap-taxonomy-2017"))).toBe("Regional taxonomy changed; 2016 restated onto it");
    expect(eventHeadline(ev("lghh-ifrs15"))).toBe("IFRS 15, with 2017 restated");
    expect(eventHeadline(ev("kolmar-mod"))).toBe("MOD Materials sold (a subsidiary)");
    // A label that starts with its date starts with a capital once the date is gone.
    expect(eventHeadline(ev("ap-ir-2026-labels"))).toBe("Relabels, same definitions");
    const MONTHS_FULL = /\b(?:January|February|March|April|June|July|August|September|October|November|December) \d{4}\b/;
    for (const f of ALL)
      for (const e of f.events) {
        const h = eventHeadline(e);
        const { from } = e.date;
        const own = [from, from.slice(0, 7), eventDate(e)];
        if (e.precision === "quarter") own.push(qLabel(`${from.slice(0, 4)}-Q${Math.floor((Number(from.slice(5, 7)) - 1) / 3) + 1}`));
        if (e.precision === "half") own.push(`H1 ${from.slice(0, 4)}`);
        for (const d of own) expect(h, `${e.id}: ${d}`).not.toContain(d);
        expect(h.length, e.id).toBeGreaterThan(8);
        expect(h, e.id).not.toMatch(/^[a-z]|\s{2}|\s[,;)]|\(\s*\)|[,;]$/);
        // The list's other words carry no second date format either.
        for (const t of [h, listDates(e.text), listDates(e.size ?? "")]) {
          expect(t, e.id).not.toMatch(/\b\d{4}-\d{2}\b/);
          expect(t, e.id).not.toMatch(MONTHS_FULL);
        }
      }
    expect(listDates(ev("ap-tata").text)).toContain("the merger completed on 27 Oct 2022 and it is consolidated from 31 Oct 2022");
    expect(listDates("in June 2016; liquidated 2025-03; on 2019-01-01; FY2023-24; 2018–2026")).toBe("in Jun 2016; liquidated Mar 2025; on 1 Jan 2019; FY2023-24; 2018–2026");
    // Both lists print the headline and the list's dates, never the raw label.
    for (const file of ["LongRunDisclosure.tsx", "CompanyHistoryView.tsx"]) {
      const src = fs.readFileSync(path.resolve(__dirname, `../../../components/kbeauty/${file}`), "utf8");
      expect(src, file).toMatch(/\{eventHeadline\(e\)\}/);
      expect(src, file).not.toMatch(/\{e\.label\}/);
      expect(src, file).toMatch(/\{listDates\(e\.size\)\}/);
    }
    expect(fs.readFileSync(path.resolve(__dirname, "../../../components/kbeauty/LongRunDisclosure.tsx"), "utf8")).toMatch(/\{listDates\(e\.text\)\}/);
  });

  it("list a line's breaks that withhold first, then its notes, each newest first, keeping their date-order numbers", () => {
    for (const f of ALL)
      for (const v of f.views)
        for (const l of v.lines) {
          const ev = lineEvents(f, l);
          const gaps = ev.filter((e) => e.effect === "withhold" && e.window);
          const notes = ev.filter((e) => !(e.effect === "withhold" && e.window));
          expect(ev, `${f.companyId} ${v.basis} ${l.id}`).toEqual([...gaps, ...notes]);
          for (const part of [gaps, notes]) expect(part.map((e) => e.number)).toEqual([...part.map((e) => e.number)].sort((a, b) => b - a));
        }
    expect(lineEvents(AP, line(AP, "dart_consolidated", "north_america")).map((e) => e.marker)).toContain("T");
    // Kolmar's revenue line: its one gapping break (toothpaste in, 4Q19–3Q20) is in the first two — a phone's
    // list — behind only the declared exit, never behind the three subsidiary notes.
    const km = lineEvents(KM, line(KM, "parent_separate", "revenue")).map((e) => e.id);
    expect(km.slice(0, 2)).toEqual(["kolmar-toothpaste-out", "kolmar-toothpaste-in"]);
  });

  it("split a source into its words and its link", () => {
    expect(sourceParts("H1 2026 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/x?acptno=1")).toMatchObject({
      text: "H1 2026 report [cur], separate note 4 (revenue by region)",
      href: "https://kind.krx.co.kr/x?acptno=1",
    });
    expect(sourceParts("https://dart.fss.or.kr/a?rcpNo=2 note 8.4")).toMatchObject({ text: "note 8.4", href: "https://dart.fss.or.kr/a?rcpNo=2" });
    expect(sourceParts(undefined)).toEqual({ text: "", href: null, links: [] });
    // Cited by KIND receipt number only: the first receipt, in KIND's viewer; the words stay whole.
    expect(sourceParts("KIND acptno 20250814001979 (H1 2025 report, II.7); KIND acptno 20260316001500 (FY2025 report)")).toMatchObject({
      text: "KIND acptno 20250814001979 (H1 2025 report, II.7); KIND acptno 20260316001500 (FY2025 report)",
      href: "https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20250814001979",
    });
    // A link stripped from the end leaves no dangling separator.
    expect(sourceParts("KIND acptno 20200527000596 (영업양도 결정); https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210318001200").text).toBe("KIND acptno 20200527000596 (영업양도 결정)");
    // Several filings: each address becomes its document's name in place, and every one is linked.
    const two = sourceParts("https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814001068 note 4 [prior column]; https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20170814000951 note 4 [prior column]");
    expect(two.text).toBe("DART 2018-08-14 note 4 [prior column]; DART 2017-08-14 note 4 [prior column]");
    expect(two.links.map((l) => l.label)).toEqual(["DART 2018-08-14", "DART 2017-08-14"]);
    expect(sourceParts("https://x.dart.fss.or.kr/a?rcpNo=20240814002094 and https://dart.fss.or.kr/a?rcpNo=20241114001073 note 4 [prior columns] against https://dart.fss.or.kr/a?rcpNo=20230814001440").text).toBe(
      "DART 2024-08-14 and DART 2024-11-14 note 4 [prior columns] against DART 2023-08-14",
    );
    expect(sourceParts("FY2023 report I.가-1 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20240307000683; FY2024 note 1.4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20250317000456").text).toBe(
      "FY2023 report I.가-1 — KIND 2024-03-07; FY2024 note 1.4 — KIND 2025-03-17",
    );
    // A deck is named by the quarter in its file name, not the folder date it was posted under.
    expect(docName("https://www.apgroup.com/a/__icsFiles/afieldfile/2019/10/08/Amorepacific_Earnings_Release_1Q_2017.pdf")).toBe("IR deck 1Q 2017");
    expect(docName("https://www.apgroup.com/a/__icsFiles/afieldfile/2023/08/17/2020.4Q_AMOREPACIFIC_EN.pdf")).toBe("IR deck 4Q 2020");
    expect(docName("https://www.apgroup.com/a/__icsFiles/afieldfile/2024/04/29/AP_Corp_1Q24_EN_vff.pdf")).toBe("IR deck 1Q 2024");
    expect(docName("https://www.apgroup.com/a/__icsFiles/afieldfile/2023/07/26/AMOREPACIFIC_2Q23_vf_EN.pdf")).toBe("IR deck 2Q 2023");
    // No declared source's words keep a bare address, and none is left with only joining words.
    for (const f of ALL) {
      const srcs = [...f.events.map((e) => e.source), ...f.windows.map((w) => w.source)];
      for (const s of srcs) {
        const p = sourceParts(s);
        expect(p.text, s).not.toMatch(/https?:\/\//);
        expect(p.text.replace(/\b(and|against|minus)\b|[;,—\s]/g, ""), s).not.toBe("");
        const n = (s ?? "").match(/https?:\/\//g)?.length ?? 0;
        expect(p.links.length, s).toBe(n);
      }
    }
    // Every declared break and quality window links its filing.
    for (const f of ALL) {
      for (const e of f.events) expect(sourceParts(e.source).href, `${f.companyId} ${e.id}`).toMatch(/^https:\/\//);
      for (const w of f.windows) expect(sourceParts(w.source).href, `${f.companyId} ${w.id}`).toMatch(/^https:\/\//);
    }
  });

  it("write like-for-like spans as quarter ranges, and quarter labels the board's way", () => {
    expect(qLabel("2026-Q2")).toBe("2Q26");
    expect(qLabel("2023-H1")).toBe("H1 2023");
    const ranges = lflRanges(line(AP, "dart_consolidated", "north_america").quarters);
    expect(ranges[0]).toBe("4Q17–2Q21");
    expect(ranges.join(", ")).toMatch(/3Q25–3Q26$/);
  });

  it("count the like-for-like quarters as ranges in Reference — the small-base bar is stated once, in the leaves-out list", () => {
    const other = line(AP, "parent_separate", "other");
    expect(disclosureCount(other)).toBe(`like-for-like 18 of 36 quarters since 4Q17: ${lflRanges(other.quarters).join(", ")}`);
    // Every quarter in the span is like-for-like, a small base, or one of the breaks — the remainder is the breaks alone.
    const c = other.counts.quarter;
    const breaks = other.quarters.filter((p) => p.state === "withheld" && !smallBaseOnly(p)).length;
    expect(c.lfl + c.small + breaks).toBe(c.n);
    // A line with no small base says nothing about one, and is otherwise unchanged.
    const asia = line(AP, "parent_separate", "asia");
    expect(disclosureCount(asia)).not.toMatch(/small base/);
    expect(disclosureCount(asia)).toBe(`like-for-like ${asia.counts.quarter.lfl} of ${asia.counts.quarter.n} quarters since 4Q17: ${lflRanges(asia.quarters).join(", ")}`);
    // The Reference profile prints this count, not its own copy of the like-for-like clause.
    const disclosure = fs.readFileSync(path.resolve(__dirname, "../../../components/kbeauty/LongRunDisclosure.tsx"), "utf8");
    expect(disclosure).toMatch(/disclosureCount\(l\)/);
    expect(disclosure).not.toMatch(/lflRanges/);
  });

  it("put zero on a tick, whatever the range", () => {
    for (const [lo, hi] of [[-0.3, 0.6], [0.05, 0.4], [-1.5, 1.5], [-0.02, 0.01], [0, 0]]) {
      const t = signedTicks(lo, hi);
      expect(t.ticks, `${lo} ${hi}`).toContain(0);
      expect(t.lo).toBeLessThanOrEqual(Math.min(0, lo));
      expect(t.hi).toBeGreaterThanOrEqual(Math.max(0, hi));
      expect(t.ticks.length).toBeGreaterThanOrEqual(2);
      expect(t.ticks.length).toBeLessThanOrEqual(8);
    }
  });
});

/** The card's colour rules, guarded in the source (the suite has no DOM). */
describe("the card's hues", () => {
  const ROOT = path.resolve(__dirname, "../../..");
  const chart = fs.readFileSync(path.join(ROOT, "components/kbeauty/GrowthPairChart.tsx"), "utf8");
  const card = fs.readFileSync(path.join(ROOT, "components/kbeauty/CompanyHistoryView.tsx"), "utf8");

  it("keeps event letters and dividers neutral, and draws no amber at all: no tick, no held dot, no hatch", () => {
    expect(chart).toMatch(/the event lane[\s\S]{0,400}className="fill-text-dim"/);
    expect(chart.match(/(stroke|fill|text|bg|border)-caution(-mark)?/g) ?? []).toEqual([]);
    expect(chart).not.toMatch(/HatchPattern|UNREAD_HATCH|s\.tick|s\.held|s\.small|s\.unread/);
  });

  it("prints the Reads-as sentence of the measure shown, beside the stat boxes of the same measure", () => {
    expect(card).toMatch(/const readsAs = measure === "quarter" \? line\.text\.readsAs : line\.text\.trailingReadsAs;/);
    expect(card).not.toMatch(/\{line\.text\.readsAs\}/);
    for (const f of ALL)
      for (const v of f.views)
        for (const l of drawnLines(v)) {
          const s = statBoxes(f, l, "trailing");
          const p = latestPoint(l, "trailing");
          if (!s || p?.state !== "compared") continue;
          // The newest trailing year compared is the one the boxes print, so the two never disagree in sign.
          expect(l.text.trailingReadsAs, `${f.companyId} ${l.id}`).toContain(`a difference of ${s.boxes[2].value}.`);
        }
  });

  it("labels a trailing year '4 quarters to 2Q26' — '4Q to' reads as the fourth quarter on this board", () => {
    const t = line(AP, "parent_separate", "asia").trailing.find((p) => p.q === "2026-Q2")!;
    expect(t.label).toBe(`${TRAILING_PREFIX}2Q26`);
    expect(TRAILING_PREFIX).toBe("4 quarters to ");
    for (const f of ALL) for (const v of f.views) for (const l of v.lines) for (const p of l.trailing) expect(p.label.startsWith(TRAILING_PREFIX), p.label).toBe(true);
    for (const src of [chart, fs.readFileSync(path.join(ROOT, "components/kbeauty/HistoryTable.tsx"), "utf8")]) expect(src).not.toMatch(/4Q to/);
  });

  it("gives the table no 'why' column and no amber: a rate is printed or the cell is blank", () => {
    const table = fs.readFileSync(path.join(ROOT, "components/kbeauty/HistoryTable.tsx"), "utf8");
    expect(table).not.toMatch(/TABLE_WHY|text-caution|Not like-for-like|small base/);
    expect(card).not.toMatch(/SMALL_BASE_LEGEND|small base/);
  });

  it("names the break-list link by its visible words first, at every width (label in name)", () => {
    // Live: the link read "+6 more in Reference" under an aria-label "Every declared break of LG H&H, with sources,
    // in Reference" — a voice-control reader saying what they saw matched nothing.
    expect(breakListLink("LG H&H", 2)).toBeNull();
    const lg = breakListLink("LG H&H", 8)!;
    expect(lg.phone).toEqual({ label: "+6 more in Reference", context: " — LG H&H’s declared breaks, with sources" });
    expect(lg.wide).toEqual({ label: "+4 more in Reference", context: " — LG H&H’s declared breaks, with sources" });
    expect(breakListLink("Cosmax", 3)!.wide).toEqual({ label: "Every break, with sources, in Reference", context: " — Cosmax’s declared breaks" });
    for (const f of ALL)
      for (const v of f.views)
        for (const l of v.lines) {
          const n = lineEvents(f, l).length;
          const m = breakListLink(f.name, n);
          if (n <= BREAKS_SHOWN.phone) {
            expect(m, `${f.companyId} ${l.id}`).toBeNull();
            continue;
          }
          for (const w of [m!.phone, m!.wide]) expect(`${w.label}${w.context}`.startsWith(w.label), `${f.companyId} ${l.id}`).toBe(true);
        }
    // No aria-label replaces the words; the context is screen-reader text inside each width's span.
    const from = card.indexOf("function Breaks(");
    const next = card.indexOf("\nfunction ", from + 1);
    const breaks = card.slice(from, next < 0 ? undefined : next);
    expect(breaks).not.toMatch(/aria-label=/);
    expect(breaks).toMatch(/\{more\.phone\.label\}\s*<span className="sr-only">\{more\.phone\.context\}<\/span>/);
    expect(breaks).toMatch(/\{more\.wide\.label\}\s*<span className="sr-only">\{more\.wide\.context\}<\/span>/);
  });

  it("puts blue only on the ticker", () => {
    expect(card.match(/TICKER_CHIP/g)).toHaveLength(2); // the import and the one chip
    expect(card).not.toMatch(/text-tradable|bg-tradable|border-tradable/);
    expect(chart).not.toMatch(/tradable/);
  });

  it("never says 'sustainability', and never promises ten years", () => {
    for (const src of [chart, card]) {
      expect(src).not.toMatch(/sustainab/i);
      expect(src).not.toMatch(/10 years|ten years/i);
    }
  });
});

describe("a point's filing, in a table cell", () => {
  it("names whose document and when it was filed, read off the link", () => {
    expect(sourceLabel("https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814001885 note4 [cur]")).toBe("DART 2026-08-14");
    expect(sourceLabel("H1 2026 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20260814001885")).toBe("KIND 2026-08-14");
    expect(sourceLabel("https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814001885 note4 [cur] minus rcpNo 20260515001510 [cur]")).toBe("DART 2026-08-14 (two filings)");
    expect(sourceLabel("https://dart.fss.or.kr/a?rcpNo=20190401004774 note 8.4 minus https://dart.fss.or.kr/a?rcpNo=20181114002603 note 5.4")).toBe("DART 2019-04-01 (two filings)");
    // A deck by its quarter, not the date it was posted (the 1Q 2017 deck sits in a 2019 folder).
    expect(sourceLabel("https://www.apgroup.com/x/afieldfile/2026/07/29/AP_2Q26_EN.pdf p.5")).toBe("IR deck 2Q 2026");
    expect(sourceLabel("https://www.apgroup.com/x/afieldfile/2019/10/08/Amorepacific_Earnings_Release_1Q_2017.pdf p.5")).toBe("IR deck 1Q 2017");
    expect(sourceLabel(undefined)).toBe("—");
    // Every point of every record gets a dated label (a deck: its quarter).
    for (const f of ALL)
      for (const v of f.views)
        for (const l of v.lines)
          for (const p of l.quarters) if (p.source) expect(sourceLabel(p.source), `${f.companyId} ${l.id} ${p.q}`).toMatch(/^((DART|KIND) \d{4}-\d{2}-\d{2}|IR deck [1-4]Q \d{4})/);
  });
});
