import { describe, expect, it } from "vitest";
import { COMPANY_HISTORIES, historyRecord } from "../companyHistory";
import type { CompanyHistoryRecord } from "../companyHistory/types";
import { fmtPp, marketContext } from "../companyFold";
import {
  BANNED_WORDS,
  WORLD_COMPOSITE_NOTE,
  addQuarters,
  assertComparator,
  foldCompanyHistory,
  historyFxKeys,
  historyPartners,
  historySentences,
  quarterRange,
  ruleWindow,
  ruleWithholds,
  smallBaseOnly,
  type CompanyHistoryFold,
  type HistoryLineFold,
} from "../companyHistoryFold";
import type { FxAverage } from "../fx";
import { syntheticCells } from "./companyFixtures";

/**
 * The ten-year fold (TEST_PLAN 8), on a fixture bank from 2016-09 — the bank
 * as it stands, so the first comparable quarter is 4Q17 — with every member
 * read and USD/KRW at a flat 1,400 unless a test says otherwise. The like-
 * for-like counts are PINNED here: they are what the rule yields on the
 * declared records, and a changed record or rule must change them on purpose.
 */

const BANK_FROM = "2016-09";
const BANK_TO = "2026-08";
const CELLS = syntheticCells(BANK_FROM, BANK_TO, { region: { US: 1.3, EU27: 1.2, JP: 1.1, ROW: 1.25 } });
const CTX = marketContext(CELLS);
/** The same bank through Sep 2026: every quarter Amorepacific and LG H&H have filed (through 3Q26) read in full. */
const CELLS_3Q = syntheticCells(BANK_FROM, "2026-09", { region: { US: 1.3, EU27: 1.2, JP: 1.1, ROW: 1.25 } });

const flatFx = (r: CompanyHistoryRecord, rate = 1400, over: Record<string, number | null> = {}) =>
  new Map<string, FxAverage>(
    historyFxKeys(r).map((k) => {
      const v = k in over ? over[k] : rate;
      return [k, { rate: v, withheld: v == null ? "too few USD/KRW daily closes (test)" : undefined } as FxAverage];
    }),
  );

const fold = (id: string, market = CTX, fx?: Map<string, FxAverage>) => {
  const r = historyRecord(id)!;
  return foldCompanyHistory({ record: r, market, fx: fx ?? flatFx(r) });
};
const line = (f: CompanyHistoryFold, basis: string, id: string): HistoryLineFold => f.views.find((v) => v.basis === basis)!.lines.find((l) => l.id === id)!;
const withheld = (l: HistoryLineFold) => l.quarters.filter((p) => p.state === "withheld" && p.q >= l.counts.quarter.since!).map((p) => p.q);
const compared = (l: HistoryLineFold) => l.quarters.filter((p) => p.state === "compared").map((p) => p.q);

const AP = fold("amorepacific");
const LG = fold("lg-hnh");
const CX = fold("cosmax");
const KM = fold("kolmar-korea");

describe("the rule", () => {
  it("withholds start(q−4) < d ≤ end(q), a range touching it if any day does", () => {
    // Tata Harper, a day.
    expect(ruleWindow({ from: "2022-10-27", to: "2022-10-27" })).toEqual({ from: "2022-Q4", to: "2023-Q4" });
    // COSRX: 2Q25 still holds a 2Q24 with two months of it.
    expect(ruleWindow({ from: "2024-04-30", to: "2024-04-30" })).toEqual({ from: "2024-Q2", to: "2025-Q2" });
    // A boundary on the first day of a quarter: the quarter before is clean.
    expect(ruleWindow({ from: "2019-10-01", to: "2019-10-01" })).toEqual({ from: "2019-Q4", to: "2020-Q3" });
    // A month taken whole (Hangzhou, May 2021), a year taken whole (Goutal, 2025).
    expect(ruleWindow({ from: "2021-05-01", to: "2021-05-31" })).toEqual({ from: "2021-Q2", to: "2022-Q2" });
    expect(ruleWindow({ from: "2025-01-01", to: "2025-12-31" })).toEqual({ from: "2025-Q1", to: "2026-Q4" });
    // The trailing year spans eight quarters.
    expect(ruleWindow({ from: "2022-10-27", to: "2022-10-27" }, 7)).toEqual({ from: "2022-Q4", to: "2024-Q3" });
    expect(ruleWithholds({ from: "2024-04-30", to: "2024-04-30" }, "2026-Q1", 7)).toBe(true);
    expect(ruleWithholds({ from: "2024-04-30", to: "2024-04-30" }, "2026-Q2", 7)).toBe(false);
  });

  it("is a floor at runtime: every quarter the rule touches is withheld, in both measures, on every line", () => {
    let checked = 0;
    for (const f of [AP, LG, CX, KM]) {
      const r = historyRecord(f.companyId)!;
      for (const v of f.views)
        for (const l of v.lines) {
          for (const [pts, back] of [[l.quarters, 4], [l.trailing, 7]] as const) {
            for (const p of pts) {
              if (p.state === "no_prior" || p.state === "not_disclosed" || p.state === "before_bank") continue;
              for (const e of r.events) {
                if (e.effect !== "withhold" || !e.lines.includes(p.series)) continue;
                if (ruleWithholds(e.date, p.q, back)) {
                  expect(p.state, `${f.companyId} ${p.series} ${p.label} ${e.id}`).toBe("withheld");
                  expect(p.reasons.some((x) => x.kind === "event" && x.id === e.id)).toBe(true);
                  checked++;
                }
              }
            }
          }
        }
    }
    expect(checked).toBeGreaterThan(300);
  });

  it("holds a flagged point and every comparison that uses it — both quarters of a single comparison, all eight of a trailing one", () => {
    const abroad = line(KM, "parent_separate", "abroad");
    // 2019Q4 held: 4Q19 and 4Q20; 2021Q1–Q2 held: 1Q21, 2Q21, 1Q22, 2Q22.
    expect(withheld(abroad)).toEqual(["2019-Q4", "2020-Q4", "2021-Q1", "2021-Q2", "2022-Q1", "2022-Q2"]);
    const t = abroad.trailing.filter((p) => p.state === "withheld").map((p) => p.q);
    for (const q of quarterRange("2019-Q4", "2023-Q1")) expect(t, q).toContain(q);
    expect(t).not.toContain("2023-Q2");
  });
});

describe("pinned like-for-like counts on the bank from 2016-09", () => {
  // Amorepacific and LG H&H file through 3Q26; this bank ends at Aug 2026, so a like-for-like 3Q26 is counted (lfl) but
  // its market is not read in full (September): `lfl` is then one above `k`.
  const pin = (l: HistoryLineFold, k: number, n: number, lfl = k) => {
    expect(l.counts.quarter.k, `${l.id} k`).toBe(k);
    expect(l.counts.quarter.lfl, `${l.id} lfl`).toBe(lfl);
    expect(l.counts.quarter.n, `${l.id} n`).toBe(n);
  };

  it("Amorepacific, DART consolidated (Basis A): Asia 22/36, North America 19/36, Other 16/36", () => {
    // The judged spec's 27 / 24 / 21, less the five quarters the Estra merger and Cosvision consolidation (2021-09-01)
    // withhold on every line: 3Q21–3Q22.
    const asia = line(AP, "dart_consolidated", "asia");
    const na = line(AP, "dart_consolidated", "north_america");
    const other = line(AP, "dart_consolidated", "other");
    pin(asia, 22, 36, 23);
    pin(na, 19, 36, 20);
    // Other's 3Q26 is held (Goutal's window), so it is not counted like-for-like.
    pin(other, 16, 36);
    for (const l of [asia, na, other]) expect(l.counts.quarter.since).toBe("2017-Q4");
    for (const l of [asia, na, other, line(AP, "dart_consolidated", "korea")])
      for (const q of quarterRange("2021-Q3", "2022-Q3")) {
        const p = l.quarters.find((x) => x.q === q)!;
        expect(p.state, `${l.id} ${q}`).toBe("withheld");
        expect(p.reasons, `${l.id} ${q}`).toContainEqual({ kind: "event", id: "ap-estra-cosvision" });
      }
    for (const l of [asia, na, other]) for (const q of ["2021-Q2", "2022-Q4"]) expect(l.quarters.find((x) => x.q === q)!.reasons, `${l.id} ${q}`).not.toContainEqual({ kind: "event", id: "ap-estra-cosvision" });
    // 1Q23, 2Q23 (not separable) and 1Q24, 2Q24 (their bases) on every line.
    for (const l of [asia, na, other]) for (const q of ["2023-Q1", "2023-Q2", "2024-Q1", "2024-Q2"]) expect(withheld(l), `${l.id} ${q}`).toContain(q);
    // COSRX: 2Q24–2Q25 everywhere; like-for-like again from 3Q25 (bar Other's Goutal window).
    for (const l of [asia, na, other]) for (const q of quarterRange("2024-Q2", "2025-Q2")) expect(withheld(l), `${l.id} ${q}`).toContain(q);
    expect(withheld(na)).toEqual(expect.arrayContaining(quarterRange("2022-Q4", "2023-Q4")));
    // Tata Harper's window starts at 4Q22 (2022-Q3 is held by Estra/Cosvision alone).
    expect(na.quarters.find((p) => p.q === "2022-Q3")!.reasons).toEqual([{ kind: "event", id: "ap-estra-cosvision" }]);
    expect(withheld(other)).toEqual(expect.arrayContaining(["2017-Q4", "2018-Q1", ...quarterRange("2025-Q1", "2026-Q2")]));
    expect(compared(other).filter((q) => q > "2023-Q4")).toEqual([]);
    // The half row: H1 2023 against H1 2022, for Asia and Other; North America held (Tata Harper); Korea not compared.
    expect(asia.halves.map((h) => [h.q, h.state])).toEqual([["2023-H1", "compared"]]);
    expect(other.halves.map((h) => [h.q, h.state])).toEqual([["2023-H1", "compared"]]);
    expect(na.halves.map((h) => [h.q, h.state])).toEqual([["2023-H1", "withheld"]]);
    expect(line(AP, "dart_consolidated", "korea").halves.map((h) => h.state)).toEqual(["like_for_like"]);
  });

  it("Amorepacific, IR regions (Basis B): Greater China 10, Americas 5, Other Asia 4, EMEA 1 (listed, not drawn)", () => {
    pin(line(AP, "ir", "greater_china"), 10, 11, 11);
    pin(line(AP, "ir", "americas"), 5, 11, 6);
    expect(compared(line(AP, "ir", "americas"))).toEqual(["2024-Q1", "2025-Q3", "2025-Q4", "2026-Q1", "2026-Q2"]);
    pin(line(AP, "ir", "other_asia"), 4, 11, 5);
    expect(compared(line(AP, "ir", "other_asia"))).toEqual(["2025-Q3", "2025-Q4", "2026-Q1", "2026-Q2"]);
    const emea = line(AP, "ir", "emea");
    pin(emea, 1, 11);
    expect(compared(emea)).toEqual(["2024-Q1"]);
    expect(emea.listedOnly).toMatch(/One like-for-like quarter/);
  });

  it("Amorepacific, parent-only (Basis C, the default): Asia 29/36, North America 28/36, Other 17/36", () => {
    // Not in the judged spec (Basis C was pending research); pinned from the rule. Asia: 4Q16 held (the
    // restatement split), so 4Q17. North America: 4Q19 held (negative), so 4Q19 and 4Q20. Both: Estra, merged into
    // the parent on 2021-09-01, so 3Q21–3Q22. Other: 4Q17, and seventeen quarters whose year-earlier quarter is
    // under ₩3bn (the small-base bar) — five of them, 3Q21–3Q22, held by Estra too, so its count does not move.
    expect(AP.defaultBasis).toBe("parent_separate");
    const estra = quarterRange("2021-Q3", "2022-Q3");
    pin(line(AP, "parent_separate", "asia"), 29, 36, 30);
    expect(withheld(line(AP, "parent_separate", "asia"))).toEqual(["2017-Q4", ...estra]);
    pin(line(AP, "parent_separate", "north_america"), 28, 36, 29);
    expect(withheld(line(AP, "parent_separate", "north_america"))).toEqual(["2019-Q4", "2020-Q4", ...estra]);
    const other = line(AP, "parent_separate", "other");
    pin(other, 17, 36, 18);
    const smallBase = other.quarters.filter((p) => p.state === "withheld" && p.reasons.some((r) => r.kind === "small_base"));
    expect(smallBase.length).toBe(17);
    for (const q of estra) {
      const reasons = other.quarters.find((p) => p.q === q)!.reasons;
      expect(reasons, q).toContainEqual({ kind: "event", id: "ap-estra-cosvision" });
      expect(reasons.some((r) => r.kind === "small_base"), q).toBe(true);
    }
    // The consolidated perimeter events never reach the parent basis; its own are Osulloc and Jincheon (parent
    // businesses transferred out, Korea only) and Estra (merged into the parent).
    for (const l of AP.views.find((v) => v.basis === "parent_separate")!.lines)
      for (const p of l.quarters) {
        const events = p.reasons.filter((r) => r.kind === "event").map((r) => (r.kind === "event" ? r.id : ""));
        expect(events.filter((id) => /cosrx|tata|goutal|lolita/.test(id)), `${l.id} ${p.q}`).toEqual([]);
        for (const id of events) expect(l.id === "korea" ? ["ap-osulloc", "ap-estra-cosvision", "ap-jincheon"] : ["ap-estra-cosvision"], `${l.id} ${p.q}`).toContain(id);
      }
  });

  it("listed lines (counted, never compared): Amorepacific Korea 33 / 18 / 5, LG H&H Korea 12 and Japan 13, Kolmar China 11", () => {
    const pinListed = (l: HistoryLineFold, lfl: number, n: number) => {
      expect(l.compared, l.id).toBe(false);
      expect(l.counts.quarter.k, `${l.id} k`).toBe(0);
      expect(l.counts.quarter.lfl, `${l.id} lfl`).toBe(lfl);
      expect(l.counts.quarter.n, `${l.id} n`).toBe(n);
    };
    const reasonsAt = (l: HistoryLineFold, q: string) => l.quarters.find((p) => p.q === q)!.reasons;
    // Amorepacific: the Jincheon transfer (2023-08-01) withholds 3Q23–3Q24 on all three Korea lines (38 → 33,
    // 20 → 18, 6 → 5, 3Q26 included; on DART and IR, 1Q24–3Q24 were already held by the 2023 restatement and COSRX).
    const jincheon: string[] = quarterRange("2023-Q3", "2024-Q3");
    const apKorea = [line(AP, "parent_separate", "korea"), line(AP, "dart_consolidated", "korea"), line(AP, "ir", "korea")];
    pinListed(apKorea[0], 33, 47);
    pinListed(apKorea[1], 18, 37);
    pinListed(apKorea[2], 5, 11);
    for (const l of apKorea)
      for (const p of l.quarters.filter((x) => x.krwMn != null && x.state !== "no_prior" && x.state !== "before_bank")) {
        const held = p.reasons.some((r) => r.kind === "event" && r.id === "ap-jincheon");
        expect(held, `${l.id} ${p.q}`).toBe(jincheon.includes(p.q));
        if (held) expect(p.state, `${l.id} ${p.q}`).toBe("withheld");
      }
    for (const q of ["2023-Q2", "2024-Q4"]) expect(reasonsAt(apKorea[0], q), q).toEqual([]);
    // LG H&H: Physiogel's Asia-Pacific rights hold Korea and Japan 2Q20–3Q20 (4Q20–2Q21 were Euthymol's already);
    // REACH 2016's Asia/Oceania rights hold Korea's pre-IFRS 15 4Q16.
    const lgKorea = line(LG, "dart_consolidated", "korea");
    const lgJapan = line(LG, "dart_consolidated", "japan");
    pinListed(lgKorea, 12, 43);
    pinListed(lgJapan, 13, 43);
    for (const l of [lgKorea, lgJapan]) for (const q of quarterRange("2020-Q2", "2021-Q2")) expect(reasonsAt(l, q), `${l.id} ${q}`).toContainEqual({ kind: "event", id: "lghh-physiogel" });
    expect(lgKorea.quarters.find((p) => p.q === "2016-Q4" && p.basis === "pre_ifrs15")!.reasons).toContainEqual({ kind: "event", id: "lghh-reach-2016" });
    // Other (Oceania) takes Physiogel too, but its 2Q20–3Q20 were already under the small-base bar: no count moves.
    pinListed(line(LG, "dart_consolidated", "other"), 22, 43);
    // Kolmar: China 2019Q4 flagged (the skeptic's correction), so 4Q19 and 4Q20 are held (13 → 11).
    const kmChina = line(KM, "parent_separate", "china");
    pinListed(kmChina, 11, 32);
    for (const q of ["2019-Q4", "2020-Q4"]) {
      expect(kmChina.quarters.find((p) => p.q === q)!.state, q).toBe("withheld");
      expect(reasonsAt(kmChina, q), q).toContainEqual({ kind: "flag", q: "2019-Q4", flag: "suspect" });
    }
  });

  it("LG H&H: China 3Q22–1Q25 (11); Other Asia 1Q22–1Q25 (13, not 15: Euthymol's global rights); LG Pra.L holds 2Q25–2Q26; no combined line", () => {
    const china = line(LG, "dart_consolidated", "china");
    const oa = line(LG, "dart_consolidated", "other_asia");
    expect(compared(china)).toEqual(quarterRange("2022-Q3", "2025-Q1"));
    // 3Q26's window (Jul 2025 – Sep 2026) is clear of LG Pra.L: like-for-like, its September past this bank.
    pin(china, 11, 36, 12);
    expect(compared(oa)).toEqual(quarterRange("2022-Q1", "2025-Q1"));
    pin(oa, 13, 36, 14);
    // LG Pra.L (June 2025, no region split, a global purpose): every line, 2Q25–2Q26 — the latest five quarters.
    for (const l of [china, oa])
      for (const q of quarterRange("2025-Q2", "2026-Q2")) expect(l.quarters.find((p) => p.q === q)!.reasons, `${l.id} ${q}`).toContainEqual({ kind: "event", id: "lghh-prael" });
    for (const l of LG.views[0].lines) expect(l.quarters.find((p) => p.q === "2026-Q2")!.reasons, l.id).toContainEqual({ kind: "event", id: "lghh-prael" });
    expect(china.quarters.find((p) => p.q === "2026-Q2")!.state).toBe("withheld");
    expect(china.latest).toMatchObject({ q: "2026-Q3", state: "market_withheld" });
    expect(Object.keys(china.latest!)).not.toContain("withheld");
    expect(oa.quarters.find((p) => p.q === "2021-Q4")!.reasons).toEqual(expect.arrayContaining([{ kind: "event", id: "lghh-reach-euthymol" }]));
    expect(LG.views[0].lines.map((l) => l.id)).toEqual(["china", "other_asia", "japan", "north_america", "europe", "korea", "latin_america", "other"]);
    expect(LG.views[0].lines.filter((l) => l.compared).map((l) => l.id)).toEqual(["china", "other_asia"]);
    // The two runs never compare the same quarter; the pre-IFRS 15 run's last comparison is 4Q17 (held).
    expect(china.quarters.filter((p) => p.basis === "pre_ifrs15" && p.state === "withheld").map((p) => p.q)).toContain("2017-Q4");
    expect(china.runs.map((r) => r.basis)).toEqual(["pre_ifrs15", "dart_consolidated"]);
  });

  it("Cosmax: parent 35/35; exports 29/30 (3Q18 held on a conflicting base; 2016Q2–Q4 and 3Q25 onward not disclosed)", () => {
    pin(line(CX, "parent_separate", "revenue"), 35, 35);
    const ex = line(CX, "parent_separate", "exports");
    pin(ex, 29, 30);
    expect(ex.counts.quarter.since).toBe("2018-Q1");
    expect(withheld(ex)).toEqual(["2018-Q3"]);
    expect(ex.quarters.find((p) => p.q === "2018-Q3")!.reasons).toEqual([{ kind: "flag", q: "2017-Q3", flag: "conflict" }]);
    // 4Q18 and 4Q19 carry a neutral marker, not a hold.
    expect(ex.quarters.find((p) => p.q === "2019-Q4")!.state).toBe("compared");
    expect(ex.quarters.find((p) => p.q === "2018-Q4")!.flag).toBe("derived_restated_fy");
    for (const q of ["2016-Q2", "2016-Q3", "2016-Q4", "2025-Q3", "2025-Q4", "2026-Q1", "2026-Q2"]) {
      const p = ex.quarters.find((x) => x.q === q)!;
      expect(p.krwMn, q).toBeNull();
      expect(["no_prior", "not_disclosed"], q).toContain(p.state);
    }
    expect(ex.running).toBeNull(); // the line ended at 2Q25
  });

  it("Kolmar Korea: parent 28/32 (toothpaste boundary 4Q19–3Q20); sales abroad 26/32", () => {
    const rev = line(KM, "parent_separate", "revenue");
    pin(rev, 28, 32);
    expect(withheld(rev)).toEqual(quarterRange("2019-Q4", "2020-Q3"));
    pin(line(KM, "parent_separate", "abroad"), 26, 32);
    expect(line(KM, "parent_separate", "china").compared).toBe(false);
  });
});

describe("the arithmetic", () => {
  it("keeps the identity exact: company USD growth = market growth + difference", () => {
    let n = 0;
    for (const f of [AP, LG, CX, KM])
      for (const v of f.views)
        for (const l of v.lines)
          for (const p of [...l.quarters, ...l.trailing, ...l.halves]) {
            if (p.state !== "compared") {
              expect(p.diffPp, `${l.id} ${p.label}`).toBeNull();
              continue;
            }
            expect(p.diffPp).toBe((p.yoy.usd! - p.market!.growth!) * 100);
            expect(p.yoy.usd! - (p.market!.growth! + p.diffPp! / 100)).toBeCloseTo(0, 12);
            n++;
          }
    expect(n).toBeGreaterThan(500);
  });

  it("converts each quarter at its own average, and a trailing year as four quarters each at its own", () => {
    const r = historyRecord("lg-hnh")!;
    const fx = flatFx(r, 1400, { "2025-Q2": 1300, "2026-Q2": 1500, "2025-Q3": 1350 });
    const f = foldCompanyHistory({ record: r, market: CTX, fx });
    const p = line(f, "dart_consolidated", "china").quarters.find((x) => x.q === "2026-Q2")!;
    expect(p.yoy.usd).toBeCloseTo(142_995 / 1500 / (152_578 / 1300) - 1, 12);
    expect(p.yoy.krw).toBeCloseTo(142_995 / 152_578 - 1, 12);
    const t = line(f, "dart_consolidated", "china").trailing.find((x) => x.q === "2026-Q2")!;
    const cur = 131_035 / 1350 + 209_191 / 1400 + 180_658 / 1400 + 142_995 / 1500;
    const pri = 136_904 / 1400 + 248_796 / 1400 + 189_009 / 1400 + 152_578 / 1300;
    expect(t.usdMn).toBeCloseTo(cur, 9);
    expect(t.yoy.usd).toBeCloseTo(cur / pri - 1, 12);
  });

  it("withholds USD but keeps KRW when a quarter's USD/KRW average is short", () => {
    const r = historyRecord("cosmax")!;
    const f = foldCompanyHistory({ record: r, market: CTX, fx: flatFx(r, 1400, { "2024-Q3": null }) });
    const l = line(f, "parent_separate", "revenue");
    for (const q of ["2024-Q3", "2025-Q3"]) {
      const p = l.quarters.find((x) => x.q === q)!;
      expect(p.state, q).toBe("fx_withheld");
      expect(p.yoy.krw, q).not.toBeNull();
      expect(p.yoy.usd, q).toBeNull();
    }
    expect(f.state).toBe("partial");
    expect(f.gaps.join(" ")).toMatch(/USD\/KRW average for 3Q24/);
    // Counted apart from an unread export month, and named for what failed: the exports were read in full.
    expect(l.counts.quarter).toMatchObject({ k: 33, unread: 0, fxMissing: 2 });
    // The face states what was compared; why the other two were not is the Reference's.
    expect(l.text.summary).toMatch(/^Compared: 33 of 35 quarters since 4Q17 · above its market in \d+ of 33 · latest four compared: /);
    expect(l.text.summary).not.toMatch(/not read/);
  });

  it("counts each cause apart when both the exports and USD/KRW are short, and names neither on the face", () => {
    const r = historyRecord("amorepacific")!;
    const cells = CELLS_3Q.filter((c) => !(c.partner === "RU" && c.period === "2025-02"));
    const f = foldCompanyHistory({ record: r, market: marketContext(cells), fx: flatFx(r, 1400, { "2024-Q3": null }) });
    const other = line(f, "parent_separate", "other");
    expect(other.counts.quarter).toMatchObject({ unread: 2, fxMissing: 2 });
    expect(other.text.summary).toMatch(/^Compared: \d+ of 36 quarters since 4Q17 · above its market in /);
    expect(other.text.summary).not.toMatch(/not read|withheld|USD\/KRW/);
    for (const f0 of [AP, LG, CX, KM]) for (const v of f0.views) for (const l of v.lines) if (l.text.summary) expect(l.text.summary, l.id).not.toMatch(/not read/);
  });

  it("withholds the market on any unread member-month, names it, and leaves the company side alone", () => {
    const r = historyRecord("amorepacific")!;
    // Russia unread for Feb 2025: 1Q25 and 1Q26 on the DART and parent Other lines.
    const cells = CELLS_3Q.filter((c) => !(c.partner === "RU" && c.period === "2025-02"));
    const f = foldCompanyHistory({ record: r, market: marketContext(cells), fx: flatFx(r) });
    const other = line(f, "parent_separate", "other");
    for (const q of ["2025-Q1", "2026-Q1"]) {
      const p = other.quarters.find((x) => x.q === q)!;
      expect(p.state, q).toBe("market_withheld");
      expect(p.likeForLike, q).toBe(true);
      expect(p.market!.withheld!.kind).toBe("unread");
    }
    expect(other.counts.quarter.lfl - other.counts.quarter.k).toBe(2);
    expect(other.text.summary).not.toMatch(/not read/);
    expect(f.state).toBe("partial");
    expect(f.gaps.join(" ")).toMatch(/Russia & Central Asia: 5 of 6 read in Feb 2025/);
    // Asia is untouched: its 29 on the August bank, and 3Q26 read in full on this one.
    expect(line(f, "parent_separate", "asia").counts.quarter.k).toBe(30);
  });

  it("leaves out 'above its market' when no quarter could be compared (Russia never read, as before backfill day 3)", () => {
    const r = historyRecord("amorepacific")!;
    const f = foldCompanyHistory({ record: r, market: marketContext(CELLS.filter((c) => c.partner !== "RU")), fx: flatFx(r) });
    const other = line(f, "dart_consolidated", "other");
    expect(other.counts.quarter.k).toBe(0);
    expect(other.counts.quarter.lfl).toBeGreaterThan(0);
    expect(other.text.summary).toBe("Compared: 0 of 36 quarters since 4Q17.");
    expect(other.text.summary).not.toContain("above its market");
    // A line with comparisons keeps the clause.
    expect(line(f, "dart_consolidated", "asia").text.summary).toMatch(/ · above its market in \d+ of 22 · latest four compared: /);
  });

  it("puts every quarter whose market window starts before the bank outside the span, uncounted", () => {
    const asia = line(AP, "dart_consolidated", "asia");
    for (const q of ["2016-Q3", "2017-Q3"]) expect(["before_bank", "no_prior", "not_disclosed"]).toContain(asia.quarters.find((p) => p.q === q)!.state);
    expect(asia.quarters.find((p) => p.q === "2017-Q3")!.state).toBe("before_bank");
    // Without any bank there is nothing to count, and the gap is named.
    const none = foldCompanyHistory({ record: historyRecord("cosmax")!, market: null, marketUnavailable: "the export feed is not connected", fx: flatFx(historyRecord("cosmax")!) });
    expect(line(none, "parent_separate", "revenue").quarters.filter((p) => p.state === "compared")).toEqual([]);
    expect(none.gaps[0]).toMatch(/not connected/);
  });

  it("keeps the span at the bank's when the store cannot be read: the same n and since, nothing compared, nothing earlier counted", () => {
    // The store down (or empty) used to make every quarter with a prior "exports not read": counted, hatched
    // amber, and the span widened to 1Q15 on Amorepacific's parent basis.
    for (const id of ["amorepacific", "lg-hnh", "cosmax", "kolmar-korea"]) {
      const r = historyRecord(id)!;
      const ok = fold(id);
      const down = foldCompanyHistory({ record: r, market: null, marketUnavailable: "Export store could not be read: timeout", fx: flatFx(r) });
      for (const v of down.views) {
        const vOk = ok.views.find((x) => x.basis === v.basis)!;
        // Nothing compared: the header names the filings alone — no "exports not read", no "since".
        expect(vOk.header, `${id} ${v.basis}`).toMatch(/^filings through \dQ\d\d · exports through Aug 2026/);
        expect(v.header, `${id} ${v.basis}`).toBe(vOk.header.split(" · ")[0]);
        for (const l of v.lines) {
          const lOk = vOk.lines.find((x) => x.id === l.id)!;
          for (const m of ["quarter", "trailing"] as const) {
            expect(l.counts[m].n, `${id} ${l.id} ${m} n`).toBe(lOk.counts[m].n);
            expect(l.counts[m].since, `${id} ${l.id} ${m} since`).toBe(lOk.counts[m].since);
            expect(l.counts[m].lfl, `${id} ${l.id} ${m} lfl`).toBe(lOk.counts[m].lfl);
            expect(l.counts[m].k, `${id} ${l.id} ${m} k`).toBe(0);
          }
          for (const p of l.quarters) if (p.market?.withheld?.kind === "unavailable") expect(p.q >= "2017-Q4", `${id} ${l.id} ${p.q}`).toBe(true);
        }
      }
    }
    const down = foldCompanyHistory({ record: historyRecord("amorepacific")!, market: null, fx: flatFx(historyRecord("amorepacific")!) });
    const asia = line(down, "dart_consolidated", "asia");
    expect(asia.counts.quarter).toMatchObject({ n: 36, lfl: 23, k: 0, unread: 23, since: "2017-Q4" });
    expect(asia.quarters.find((p) => p.q === "2017-Q3")!.state).toBe("before_bank");
    expect(asia.text.summary).toBe("Compared: 0 of 36 quarters since 4Q17.");
    expect(line(down, "parent_separate", "asia").counts.quarter).toMatchObject({ n: 36, since: "2017-Q4" });
    expect(down.views.find((v) => v.basis === "parent_separate")!.header).toBe("filings through 3Q26");
  });

  it("counts a small year-earlier base apart from the breaks — Amorepacific's parent Other", () => {
    const other = line(AP, "parent_separate", "other");
    const small = other.quarters.filter(smallBaseOnly);
    // Seventeen quarters are under the bar; five of them (3Q21–3Q22) are Estra's too, so twelve are small base alone.
    expect(small.map((p) => p.q)).toEqual(["2018-Q2", "2018-Q4", "2019-Q1", "2019-Q4", "2020-Q1", "2020-Q3", "2020-Q4", "2021-Q1", "2021-Q2", "2022-Q4", "2023-Q3", "2024-Q1"]);
    // 3Q26 is like-for-like, its September past this bank: counted, not compared.
    expect(other.counts.quarter).toMatchObject({ n: 36, lfl: 18, k: 17, small: 12 });
    // Counted apart, but the face says only what was compared: no "small base" clause.
    expect(other.text.summary).toMatch(/^Compared: 17 of 36 quarters since 4Q17 · above its market in \d+ of 17 · latest four compared: /);
    expect(other.counts.trailing.small).toBe(5);
    expect(other.text.summary).not.toMatch(/small base/);
    expect(other.text.trailingSummary).not.toMatch(/small base/);
    // A quarter with a break AND a small base is a break.
    const estra = other.quarters.find((p) => p.q === "2021-Q3")!;
    expect(smallBaseOnly(estra)).toBe(false);
    expect(estra.state).toBe("withheld");
    // A line with no small base says nothing about one.
    expect(line(AP, "parent_separate", "asia").text.summary).not.toMatch(/small base/);
  });

  it("reads 'Reads as' for the measure shown: the newest single quarter, or the newest trailing year", () => {
    // Live: Cosmax's direct exports read +3.4% / +18.4% / −15.0pp trailing beside a single-quarter "+3.0pp".
    let n = 0;
    for (const f of [AP, LG, CX, KM])
      for (const v of f.views)
        for (const l of v.lines) {
          for (const [pts, text, trailing] of [
            [l.quarters, l.text.readsAs, false],
            [l.trailing, l.text.trailingReadsAs, true],
          ] as const) {
            const cmp = pts.filter((p) => p.state === "compared");
            const last = cmp[cmp.length - 1];
            if (!l.compared || !last) {
              expect(text, `${l.id} ${trailing}`).toBeNull();
              continue;
            }
            const at = last.q.replace(/^(\d{2})(\d{2})-Q(\d)$/, "$3Q$2");
            expect(text, `${l.id} ${trailing}`).toContain(trailing ? `in the four quarters to ${at} against the four to ` : `in ${at} against `);
            expect(text, `${l.id} ${trailing}`).toContain(`a difference of ${fmtPp(last.diffPp!)}.`);
            n++;
          }
        }
    expect(n).toBeGreaterThan(20);
    expect(line(CX, "parent_separate", "exports").text.trailingReadsAs).toMatch(
      /^Cosmax's parent direct exports (rose|fell) \d+\.\d% in USD in the four quarters to 2Q25 against the four to 2Q24 \([+−]\d+\.\d% in KRW\); Korea's cosmetics exports to the World (rose|fell|were unchanged)( \d+\.\d%)? over the same months — a difference of [+−]?\d+\.\dpp\.$/,
    );
    expect(line(LG, "dart_consolidated", "china").text.trailingReadsAs).toMatch(/^The latest four quarters compared run to 1Q25: /);
  });

  it("shows the quarter so far in single-quarter mode only, labelled n of 3", () => {
    // Cosmax's register runs through 2Q26 (Amorepacific's and LG H&H's through 3Q26: no quarter so far on this bank).
    const l = line(CX, "parent_separate", "revenue");
    expect(l.running).toMatchObject({ quarter: "2026-Q3", label: "3Q26", months: 2, of: 3, monthsIn: ["2026-07", "2026-08"] });
    expect(l.running!.market.growth).not.toBeNull();
    expect(Object.keys(l)).not.toContain("trailingRunning");
    // The running quarter is the market's months read in full — a fact; it carries no company clause.
    expect(Object.keys(line(KM, "parent_separate", "revenue").running!)).not.toContain("companyWithheld");
    expect(line(LG, "dart_consolidated", "china").running).toBeNull();
    // It runs through the board month: China unread for Aug 2026 ends the board at Jul 2026.
    const short = marketContext(CELLS.filter((c) => !(c.partner === "CN" && c.period === "2026-08")));
    expect(short!.boardMonth).toBe("2026-07");
    const f = foldCompanyHistory({ record: historyRecord("cosmax")!, market: short, fx: flatFx(historyRecord("cosmax")!) });
    expect(line(f, "parent_separate", "revenue").running).toMatchObject({ quarter: "2026-Q3", months: 1, monthsIn: ["2026-07"] });
  });

  it("prints a composite comparator's own mix at the first and last full 12-month windows", () => {
    const mix = line(AP, "dart_consolidated", "asia").mix!;
    expect(mix.windows.map((w) => [w.window, w.from, w.to])).toEqual([
      ["first", "2016-09", "2017-08"],
      ["last", "2025-09", "2026-08"],
    ]);
    for (const w of mix.windows) expect(w.shares.reduce((t, s) => t + s.share, 0)).toBeCloseTo(1, 12);
    expect(line(AP, "dart_consolidated", "north_america").mix).toBeNull(); // one region
    expect(line(CX, "parent_separate", "revenue").mix).toBeNull(); // World
  });

  it("reads the share strips the research verified (Cosmax exports, Kolmar abroad)", () => {
    const share = (l: HistoryLineFold, p: string) => l.share.find((s) => s.period === p)!.share!;
    const ex = line(CX, "parent_separate", "exports");
    for (const y of [2018, 2019, 2020, 2021]) {
      expect(share(ex, `FY${y}`), `FY${y}`).toBeGreaterThanOrEqual(0.26);
      expect(share(ex, `FY${y}`), `FY${y}`).toBeLessThanOrEqual(0.32);
    }
    for (const p of ["FY2024", "H1 2025"]) {
      expect(share(ex, p), p).toBeGreaterThanOrEqual(0.19);
      expect(share(ex, p), p).toBeLessThanOrEqual(0.24);
    }
    expect(share(line(KM, "parent_separate", "abroad"), "H1 2026")).toBeCloseTo(55_627.4 / 773_447.7, 9);
    // A year whose first half is only a half-year row.
    expect(line(AP, "dart_consolidated", "asia").share.find((s) => s.period === "FY2016")!.share).toBeCloseTo(1_636_165 / (2_054_736 + 814_116 + 27_055 + 32_581 + 995_005 + 369_426 + 15_884 + 20_606 + 795_651 + 452_623 + 10_899 + 56_858), 9);
  });
});

describe("the comparator type, at runtime", () => {
  it("refuses a 'none' link carrying regions, and a linked one without", () => {
    expect(() => assertComparator({ link: "none", regions: ["CN"] } as never, "x")).toThrow(/cannot carry regions/);
    expect(() => assertComparator({ link: "market", mapping: "direct", regions: [] } as never, "x")).toThrow(/at least one region/);
    const r = historyRecord("lg-hnh")!;
    const bad: CompanyHistoryRecord = { ...r, series: r.series.map((s) => (s.id === "lghh.dart.japan" ? { ...s, comparator: { link: "none", regions: ["JP"] } as never } : s)) };
    expect(() => foldCompanyHistory({ record: bad, market: CTX, fx: flatFx(r) })).toThrow(/lghh\.dart\.japan.*cannot carry regions/);
  });

  it("reads only the partners a record maps to, plus World — World alone for an ODM", () => {
    expect(historyPartners(historyRecord("cosmax")!)).toEqual(["WORLD"]);
    expect(historyPartners(historyRecord("kolmar-korea")!)).toEqual(["WORLD"]);
    const ap = historyPartners(historyRecord("amorepacific")!);
    expect(ap).toEqual(expect.arrayContaining(["WORLD", "CN", "HK", "TW", "JP", "US", "GB", "RU", "AE", "DE", "VN"]));
    expect(ap).not.toContain("CA");
    expect(historyPartners(historyRecord("lg-hnh")!).sort()).toEqual(["CN", "TW", "WORLD", "BN", "KH", "ID", "LA", "MY", "MM", "PH", "SG", "TH", "VN"].sort());
  });
});

describe("the templated sentences", () => {
  it("never contain a banned stem — on a full bank and on a partial one", () => {
    const partial = marketContext(CELLS.filter((c) => !["RU", "KZ", "IL"].includes(c.partner)));
    for (const r of COMPANY_HISTORIES) {
      for (const f of [foldCompanyHistory({ record: r, market: CTX, fx: flatFx(r) }), foldCompanyHistory({ record: r, market: partial, fx: flatFx(r) })]) {
        const sentences = historySentences(f);
        expect(sentences.length, r.companyId).toBeGreaterThan(3);
        for (const s of sentences) for (const w of BANNED_WORDS) expect(s.toLowerCase(), `${r.companyId}: "${w}" in "${s}"`).not.toContain(w);
      }
    }
  });

  it("states counts, the market and the difference in fixed templates", () => {
    const asia = line(AP, "dart_consolidated", "asia");
    expect(asia.text.summary).toMatch(/^Compared: 22 of 36 quarters since 4Q17 · above its market in \d+ of 22 · latest four compared: 3Q25 [+−]\d+\.\dpp, 4Q25 [+−]\d+\.\dpp, 1Q26 [+−]\d+\.\dpp, 2Q26 [+−]\d+\.\dpp\.$/);
    // The latest four are the four newest COMPARED quarters: a withheld quarter is never named on the face.
    const apOther = line(AP, "dart_consolidated", "other");
    expect(apOther.text.summary).not.toMatch(/not like-for-like/);
    expect(apOther.counts.quarter.latestFour.map((x) => x.q)).toEqual(compared(apOther).slice(-4));
    expect(line(LG, "dart_consolidated", "china").text.readsAs).toMatch(
      /^The latest quarter compared is 1Q25: LG H&H's China revenue (rose|fell) \d+\.\d% in USD in 1Q25 against 1Q24 \([+−]\d+\.\d% in KRW\); Korea's cosmetics exports to China (rose|fell|were unchanged)( \d+\.\d%)? over the same months — a difference of [+−]\d+\.\dpp\.$/,
    );
    expect(LG.views[0].coverage).toBe("China and Other Asia accounted for 13.1% of 9M 2026 revenue on this basis (₩632.3bn of ₩4,811.4bn).");
    // One line whose label is plural: the verb agrees whatever the label (live, 3 Oct: "Parent sales abroad was 7.2%").
    expect(KM.views[0].coverage).toBe("Parent sales abroad accounted for 7.2% of H1 2026 revenue on this basis (₩55.6bn of ₩773.4bn).");
    // "since" is the start of the comparable span — the axis start and every summary's "since" — not the
    // first compared quarter (Other Asia's 1Q22): one anchor on the card.
    expect(LG.views[0].header).toBe("filings through 3Q26 · exports through Aug 2026 · since 4Q17");
    expect(line(KM, "parent_separate", "revenue").text.limit).toBe(
      "In H1 2026 more than 92% of the parent's revenue was in its Korea line, sold to brand owners, who do any exporting; its link to customs data is indirect by construction.",
    );
    // The latest disclosed quarter keeps its state; the stat boxes read the newest compared one (companyHistoryView).
    expect(line(AP, "dart_consolidated", "other").latest).toMatchObject({ q: "2026-Q3", state: "withheld" });
  });

  it("fits the mapping note and the limit to each line: a World-only composite reads one series; an ODM's export line has its own limit", () => {
    const ex = line(CX, "parent_separate", "exports");
    const abroad = line(KM, "parent_separate", "abroad");
    for (const l of [ex, abroad]) {
      expect(l.mappingNote, l.id).toBe(WORLD_COMPOSITE_NOTE);
      expect(l.mappingNote, l.id).not.toMatch(/several|summed/);
      expect(l.text.limit, l.id).not.toMatch(/brand owners/);
      for (const w of BANNED_WORDS) expect(`${l.mappingNote} ${l.text.limit}`.toLowerCase(), w).not.toContain(w);
    }
    expect(ex.text.limit).toMatch(/^The line is Cosmax Inc\.'s direct exports from Korea/);
    expect(abroad.text.limit).toMatch(/^The line is Kolmar Korea's own sales to customers outside Korea/);
    // The revenue lines keep the company-wide ODM limit; a line with no comparison never takes it.
    expect(line(CX, "parent_separate", "revenue").text.limit).toMatch(/Korean brand owners/);
    expect(line(KM, "parent_separate", "china").text.limit).toBe("No export comparison.");
    // A multi-region composite keeps Release 1's sentence.
    expect(line(AP, "dart_consolidated", "asia").mappingNote).toMatch(/several export regions/);
    // The parent-only shipment lines do not claim a customer basis.
    expect(line(AP, "parent_separate", "asia").text.limit).toMatch(/books in this region \(the filing does not state on what basis\)/);
    expect(line(AP, "parent_separate", "asia").text.limit).not.toMatch(/customers/);
  });

  it("numbers the break list by date and gives each break its window, rule ∪ declared", () => {
    const ev = AP.events;
    expect(ev.map((e) => e.number)).toEqual(ev.map((_, i) => i + 1));
    expect([...ev].map((e) => e.date.from)).toEqual([...ev].map((e) => e.date.from).sort());
    expect(ev.find((e) => e.id === "ap-goutal-exit")!.window).toEqual({ from: "2025-Q1", to: "2026-Q4" });
    expect(ev.find((e) => e.id === "ap-cosrx")!.window).toEqual({ from: "2024-Q2", to: "2025-Q2" });
    expect(ev.find((e) => e.id === "ap-goutal-merger")!.window).toBeNull();
    expect(addQuarters("2026-Q2", 6)).toBe("2027-Q4");
  });
});
