import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { historyRecord } from "../companyHistory";
import type { CompanyHistoryRecord } from "../companyHistory/types";
import { marketContext } from "../companyFold";
import { BANNED_WORDS, foldCompanyHistory, historyFxKeys, reasonText, smallBaseOnly as foldSmallBaseOnly, type CompanyHistoryFold, type HistoryLineFold } from "../companyHistoryFold";
import { COMPANY_HISTORIES } from "../companyHistory";
import {
  HELD_FLAGS,
  HISTORY_IDENTITY,
  HISTORY_LEDE,
  HISTORY_LEDE_SHORT,
  SMALL_BASE_LEGEND,
  TRAILING_PREFIX,
  Y_CLIP,
  chartDomain,
  chartModel,
  drawnLines,
  eventDate,
  exportsLegend,
  eventWindow,
  latestPoint,
  BREAKS_SHOWN,
  TABLE_WHY_HEADER,
  TABLE_WHY_TITLE,
  breakListLink,
  disclosureCount,
  lflRanges,
  lineEvents,
  listedLines,
  listedSummary,
  qLabel,
  readout,
  reasonsText,
  signedTicks,
  smallBaseOnly,
  sharePct,
  shareText,
  smallBaseClause,
  smallBaseRanges,
  sourceLabel,
  sourceParts,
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
  it("draws compared lines with a comparator, and lists the rest with one sentence each", () => {
    expect(drawnLines(view(AP, "parent_separate")).map((l) => l.id)).toEqual(["asia", "north_america", "other"]);
    expect(drawnLines(view(AP, "dart_consolidated")).map((l) => l.id)).toEqual(["asia", "north_america", "other"]);
    // EMEA has one like-for-like quarter: listed, not drawn.
    expect(drawnLines(view(AP, "ir")).map((l) => l.id)).toEqual(["greater_china", "other_asia", "americas"]);
    expect(listedLines(view(AP, "ir")).map((x) => x.line.id)).toEqual(["emea", "korea"]);
    expect(listedLines(view(AP, "ir"))[0].reason).toMatch(/^One like-for-like quarter \(1Q24\)/);
    // LG H&H: China and Other Asia only; six regions listed with why — Japan and North America included (link 'none').
    expect(drawnLines(view(LG, "dart_consolidated")).map((l) => l.id)).toEqual(["china", "other_asia"]);
    expect(listedLines(view(LG, "dart_consolidated")).map((x) => x.line.id).sort()).toEqual(["europe", "japan", "korea", "latin_america", "north_america", "other"]);
    for (const x of listedLines(view(LG, "dart_consolidated"))) expect(x.reason.length, x.line.id).toBeGreaterThan(20);
    // ODMs: both lines against the World; Kolmar's parent China listed.
    expect(drawnLines(view(CX, "parent_separate")).map((l) => l.id)).toEqual(["revenue", "exports"]);
    expect(drawnLines(view(KM, "parent_separate")).map((l) => l.id)).toEqual(["revenue", "abroad"]);
    expect(listedLines(view(KM, "parent_separate")).map((x) => x.line.id)).toEqual(["china"]);
    for (const f of [CX, KM]) for (const l of drawnLines(f.views[0])) expect(l.regions.map((r) => r.key), `${f.companyId} ${l.id}`).toEqual(["WORLD"]);
  });
});

describe("lines listed, not compared", () => {
  it("print their like-for-like count and point to the table, never a rate of their own", () => {
    // Judged spec: a line that is not compared shows its year-on-year in the table only — beside the reason it
    // is not compared, a bare rate reads as a finding (and LG H&H Latin America's newest is a negative quarter).
    let n = 0;
    for (const f of ALL)
      for (const v of f.views)
        for (const { line: l } of listedLines(v)) {
          const s = listedSummary(l);
          expect(s, `${f.companyId} ${v.basis} ${l.id}`).not.toMatch(/%|USD|KRW|latest/);
          expect(s, `${f.companyId} ${v.basis} ${l.id}`).toMatch(/table below$/);
          n++;
        }
    expect(n).toBeGreaterThanOrEqual(10);
    expect(listedSummary(line(LG, "dart_consolidated", "japan"))).toMatch(/^\d+ of \d+ quarters like-for-like since 1Q16 · /);
  });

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
  it("starts at the first comparable quarter — 4Q17 on a bank from Sep 2016 — and ends at the quarter the exports have reached", () => {
    for (const [f, basis] of [[AP, "parent_separate"], [AP, "dart_consolidated"], [LG, "dart_consolidated"], [CX, "parent_separate"]] as const) {
      const d = chartDomain(view(f, basis), "quarter");
      expect(d[0], `${f.companyId} ${basis}`).toBe("2017-Q4");
      // Exports through Aug 2026: 3Q26 is the running quarter, one slot past the last filing.
      expect(d[d.length - 1], `${f.companyId} ${basis}`).toBe("2026-Q3");
    }
    expect(chartDomain(view(KM, "parent_separate"), "quarter")[0]).toBe("2018-Q3");
    expect(chartDomain(view(AP, "ir"), "quarter")[0]).toBe("2024-Q1");
    // The trailing measure ends at the last filed quarter (no running point there).
    const t = chartDomain(view(AP, "parent_separate"), "trailing");
    expect(t[t.length - 1]).toBe("2026-Q2");
  });

  it("is one frame per view, whichever line is shown", () => {
    const v = view(AP, "parent_separate");
    const d = chartDomain(v, "quarter");
    for (const l of drawnLines(v)) expect(chartModel(l, "quarter", d).slots.map((s) => s.q)).toEqual(d);
  });
});

describe("the chart never draws a quarter that is not like-for-like", () => {
  it("leaves a gap in BOTH lines, with an amber tick (or a held dot) on the zero line instead", () => {
    let withheld = 0;
    for (const f of ALL)
      for (const v of f.views)
        for (const l of drawnLines(v))
          for (const m of ["quarter", "trailing"] as const) {
            const d = chartDomain(v, m);
            for (const s of chartModel(l, m, d).slots) {
              if (s.point?.state !== "withheld") continue;
              withheld++;
              expect(s.company, `${f.companyId} ${l.id} ${s.q}`).toBeNull();
              expect(s.market, `${f.companyId} ${l.id} ${s.q}`).toBeNull();
              expect(s.diffPp).toBeNull();
              // One mark: an amber tick, a held dot, or — for a small base alone — a neutral tick.
              expect([s.tick, s.held, s.small].filter(Boolean).length, `${s.q}: one mark, never two`).toBe(1);
              expect(s.small, `${f.companyId} ${l.id} ${s.q}`).toBe(smallBaseOnly(s.point));
            }
          }
    expect(withheld).toBeGreaterThan(100);
  });

  it("draws a small year-earlier base as a neutral tick, not an amber break — Amorepacific's parent Other", () => {
    const l = line(AP, "parent_separate", "other");
    const model = chartModel(l, "quarter", chartDomain(view(AP, "parent_separate"), "quarter"));
    const at = (q: string) => model.slots.find((s) => s.q === q)!;
    // 2Q18: under the bar and nothing else — a gap with a neutral tick. 3Q21: Estra's merger too — amber.
    expect(at("2018-Q2")).toMatchObject({ company: null, market: null, tick: false, held: false, small: true });
    expect(at("2021-Q3")).toMatchObject({ tick: true, small: false });
    expect(model.slots.filter((s) => s.small).length).toBe(12);
    // Its words are neutral too: the readout, the table code, and the stat box when it is the newest quarter.
    const r = readout(AP, l, at("2018-Q2"), "quarter");
    expect(r.parts[0]).toEqual({ text: "small base, no rate: 2Q17 is under the small-base bar (₩1bn a month)", tone: "faint" });
    expect(SMALL_BASE_LEGEND).toBe("small base — the year-earlier figure under ₩1bn a month: no rate, not a break");
    const p = at("2018-Q2").point!;
    const small = statBoxes(AP, { ...l, quarters: l.quarters.filter((x) => x.q <= p.q) }, "quarter")!;
    expect(small.boxes[2]).toMatchObject({ label: "Difference", value: "no rate", caution: false });
    expect(small.boxes[2].outline).toBeFalsy();
    // The fold and the view agree on what a small base alone is.
    for (const f of ALL) for (const v of f.views) for (const ln of v.lines) for (const x of [...ln.quarters, ...ln.trailing]) expect(smallBaseOnly(x), `${ln.id} ${x.q}`).toBe(foldSmallBaseOnly(x));
  });

  it("draws a held point (a conflict, a suspect figure) as the amber dot", () => {
    // Cosmax's 2017Q3 export print conflicts; 3Q18 compares against it — a tick there, since 3Q18 itself is not held.
    const l = line(CX, "parent_separate", "exports");
    const s = chartModel(l, "quarter", chartDomain(view(CX, "parent_separate"), "quarter")).slots.find((x) => x.q === "2018-Q3")!;
    expect(s.point?.state).toBe("withheld");
    expect(s.tick).toBe(true);
    // A quarter whose own figure is held is a dot.
    for (const f of ALL)
      for (const v of f.views)
        for (const ln of drawnLines(v)) {
          const d = chartDomain(v, "quarter");
          for (const x of chartModel(ln, "quarter", d).slots) if (x.held) expect(HELD_FLAGS).toContain(x.point!.flag);
        }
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

  it("hatches a like-for-like quarter whose export months were not all read — never a gap that reads as nothing", () => {
    const cells = CELLS.filter((c) => !(c.partner === "RU" && c.period === "2025-02"));
    const f = fold("amorepacific", cells);
    const l = line(f, "parent_separate", "other");
    const s = chartModel(l, "quarter", chartDomain(view(f, "parent_separate"), "quarter")).slots.find((x) => x.q === "2025-Q1")!;
    expect(s.unread).toBe(true);
    expect(s.company).not.toBeNull();
    expect(s.market).toBeNull();
    expect(s.tick).toBe(false);
  });
});

describe("what the chart marks", () => {
  it("divides LG H&H's two runs at 1Q18 and never joins them", () => {
    const l = line(LG, "dart_consolidated", "china");
    const model = chartModel(l, "quarter", chartDomain(view(LG, "dart_consolidated"), "quarter"));
    expect(model.dividers).toEqual([{ index: 1, label: "IFRS 15 basis from 1Q18" }]);
    expect(model.slots[0].point!.series).toBe("lghh.pre.china");
    expect(model.slots[1].point!.series).toBe("lghh.dart.china");
  });

  it("ends Cosmax's direct exports where they stop being disclosed", () => {
    const l = line(CX, "parent_separate", "exports");
    const d = chartDomain(view(CX, "parent_separate"), "quarter");
    const model = chartModel(l, "quarter", d);
    expect(model.end).toEqual({ index: d.indexOf("2025-Q2"), label: "not disclosed from 3Q25" });
    expect(model.running).toBeNull();
    expect(chartModel(line(CX, "parent_separate", "revenue"), "quarter", d).end).toBeNull();
  });

  it("shows the market's quarter so far in single-quarter mode only, labelled n of 3", () => {
    const l = line(AP, "parent_separate", "asia");
    const q = chartModel(l, "quarter", chartDomain(view(AP, "parent_separate"), "quarter"));
    expect(q.running).toMatchObject({ label: "3Q26", months: 2, of: 3 });
    expect(q.running!.growth).not.toBeNull();
    expect(chartModel(l, "trailing", chartDomain(view(AP, "parent_separate"), "trailing")).running).toBeNull();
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
  it("print the line's newest quarter: company, exports, and the difference coloured by its sign", () => {
    for (const f of ALL)
      for (const v of f.views)
        for (const l of drawnLines(v)) {
          const s = statBoxes(f, l, "quarter")!;
          const p = latestPoint(l, "quarter")!;
          expect(p.q, `${f.companyId} ${l.id}`).toBe(l.latest!.q);
          if (p.state === "compared") {
            expect(s.boxes[2].diffPp).toBeCloseTo(l.latest!.diffPp!, 9);
            expect(s.boxes[2].outline).toBeFalsy();
          }
          if (p.state === "withheld") {
            // The amber outline, with the fold's own words — or, for a small base alone, neutral, in the same words.
            expect(s.boxes[2].outline).toBe(smallBaseOnly(p) ? undefined : true);
            expect(s.boxes[2].sub).toBe(l.latest!.withheld);
            expect(s.boxes[0].sub).toMatch(/as filed$/);
          }
        }
  });

  it("say the Goutal exit when Amorepacific's DART Other is not like-for-like", () => {
    const s = statBoxes(AP, line(AP, "dart_consolidated", "other"), "quarter")!;
    expect(s.boxes[2]).toMatchObject({ value: "withheld", outline: true, caution: true });
    expect(s.boxes[2].sub).toMatch(/^not like-for-like: Goutal business terminated/);
  });
});

describe("words", () => {
  it("say a reason exactly as the fold does", () => {
    let n = 0;
    for (const f of ALL) {
      const r = historyRecord(f.companyId)!;
      for (const v of f.views)
        for (const l of v.lines)
          for (const p of [...l.quarters, ...l.trailing])
            if (p.reasons.length) {
              n++;
              expect(reasonsText(f, l, p), `${f.companyId} ${l.id} ${p.q}`).toBe([...new Set(p.reasons.map((x) => reasonText(r, p.series, x)))].join("; "));
            }
    }
    expect(n).toBeGreaterThan(200);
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

  it("date an event at the precision the filing gives", () => {
    const ev = (id: string) => [...AP.events, ...LG.events, ...KM.events].find((e) => e.id === id)!;
    expect(eventDate(ev("ap-tata"))).toBe("2022-10-27");
    expect(eventDate(ev("ap-goutal-exit"))).toBe("2025");
    expect(eventWindow(ev("ap-cosrx"))).toBe("withholds 2Q24–2Q25");
    expect(eventWindow(ev("ap-taxonomy-2017"))).toBe("noted; nothing withheld");
    for (const e of [...AP.events, ...LG.events, ...CX.events, ...KM.events]) expect(eventDate(e), e.id).not.toMatch(/ to /);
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
    expect(sourceParts("H1 2026 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/x?acptno=1")).toEqual({
      text: "H1 2026 report [cur], separate note 4 (revenue by region)",
      href: "https://kind.krx.co.kr/x?acptno=1",
    });
    expect(sourceParts("https://dart.fss.or.kr/a?rcpNo=2 note 8.4")).toEqual({ text: "note 8.4", href: "https://dart.fss.or.kr/a?rcpNo=2" });
    expect(sourceParts(undefined)).toEqual({ text: "", href: null });
    // Cited by KIND receipt number only: the first receipt, in KIND's viewer; the words stay whole.
    expect(sourceParts("KIND acptno 20250814001979 (H1 2025 report, II.7); KIND acptno 20260316001500 (FY2025 report)")).toEqual({
      text: "KIND acptno 20250814001979 (H1 2025 report, II.7); KIND acptno 20260316001500 (FY2025 report)",
      href: "https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20250814001979",
    });
    // A link stripped from the end leaves no dangling separator.
    expect(sourceParts("KIND acptno 20200527000596 (영업양도 결정); https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210318001200").text).toBe("KIND acptno 20200527000596 (영업양도 결정)");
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
    expect(ranges.join(", ")).toMatch(/3Q25–2Q26$/);
  });

  it("count and list the small-base quarters apart from the like-for-like ones — never as unexplained missing quarters", () => {
    // Live, Amorepacific's parent Other read "like-for-like 17 of 35 quarters since 4Q17: 1Q18, 3Q18, …" with the
    // twelve small-base quarters in neither the count nor the ranges: eighteen quarters read as breaks against six amber ticks.
    const other = line(AP, "parent_separate", "other");
    expect(smallBaseRanges(other.quarters)).toEqual(["2Q18", "4Q18–1Q19", "4Q19–1Q20", "3Q20–2Q21", "4Q22", "3Q23", "1Q24"]);
    const t = disclosureCount(other)!;
    expect(t).toBe(
      `like-for-like 17 of 35 quarters since 4Q17: ${lflRanges(other.quarters).join(", ")}; 12 on a small base (the year-earlier figure under ₩1bn a month: no rate, not a break): 2Q18, 4Q18–1Q19, 4Q19–1Q20, 3Q20–2Q21, 4Q22, 3Q23, 1Q24`,
    );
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

  it("count a listed line's small-base quarters apart too", () => {
    expect(smallBaseClause(3)).toBe("3 on a small base (the year-earlier figure under ₩1bn a month: no rate, not a break)");
    let seen = 0;
    for (const f of ALL)
      for (const v of f.views)
        for (const l of v.lines) {
          const s = listedSummary(l);
          const c = l.counts.quarter;
          if (c.small > 0 && c.n > 0) {
            expect(s, `${f.companyId} ${l.id}`).toContain(`${c.lfl} of ${c.n} quarters like-for-like since ${qLabel(c.since!)}; ${smallBaseClause(c.small)} · `);
            seen++;
          } else expect(s, `${f.companyId} ${l.id}`).not.toMatch(/small base/);
        }
    expect(seen).toBeGreaterThanOrEqual(1);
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

  it("keeps event letters and dividers neutral; amber only on the not-comparable tick, a held dot and the unread hatch", () => {
    expect(chart).toMatch(/the event lane[\s\S]{0,400}className="fill-text-dim"/);
    const amber = chart.match(/(stroke|fill|text|bg|border)-caution(-mark)?/g) ?? [];
    // On the plot: one tick (stroke) and one dot (fill), nothing else; the hatch is the shared caution pattern.
    expect(amber.filter((c) => c.startsWith("stroke-") || c.startsWith("fill-"))).toEqual(["fill-caution-mark", "stroke-caution-mark"]);
    // Off the plot: the readout's and the legend's caution text and keys only.
    expect(new Set(amber)).toEqual(new Set(["fill-caution-mark", "stroke-caution-mark", "text-caution", "bg-caution-mark"]));
    expect(chart).toMatch(/<HatchPattern id=/);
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

  it("draws the small-base tick neutral and says so in the legend; the table's small-base code is neutral too", () => {
    expect(chart).toMatch(/s\.small \? \(\s*<line [^>]*className="stroke-text-faint"/);
    expect(chart).toMatch(/any\(\(s\) => s\.small\) && \(\s*<span>/);
    expect(chart).toMatch(/\{SMALL_BASE_LEGEND\}/);
    const table = fs.readFileSync(path.join(ROOT, "components/kbeauty/HistoryTable.tsx"), "utf8");
    expect(table).toMatch(/smallBaseOnly\(p\) \? "text-text-faint" : "text-caution"/);
    // The column holding the small-base rows says so in its header, and its tooltip says which is amber.
    expect(table).toMatch(/title=\{TABLE_WHY_TITLE\}>\s*\{TABLE_WHY_HEADER\}/);
    expect(table).not.toMatch(/>Not like-for-like</);
    expect(TABLE_WHY_HEADER).toBe("Not like-for-like · small base");
    expect(TABLE_WHY_TITLE).toContain(`Grey: ${SMALL_BASE_LEGEND}.`);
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
    const breaks = card.slice(card.indexOf("function Breaks("), card.indexOf("function NotCompared("));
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
    expect(sourceLabel("https://www.apgroup.com/x/afieldfile/2026/07/29/AP_2Q26_EN.pdf p.5")).toBe("IR deck 2026-07-29");
    expect(sourceLabel(undefined)).toBe("—");
    // Every point of every record gets a dated label.
    for (const f of ALL)
      for (const v of f.views)
        for (const l of v.lines)
          for (const p of l.quarters) if (p.source) expect(sourceLabel(p.source), `${f.companyId} ${l.id} ${p.q}`).toMatch(/^(DART|KIND|IR deck) \d{4}-\d{2}-\d{2}/);
  });
});
