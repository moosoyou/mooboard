import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { COMPANY_DRIVERS } from "../companyDrivers";
import { COMPANY_RESULTS_3Q26, RESULTS_3Q26, dartUrl, results3Q26, wonToMn, yoyOf } from "../companyResults3Q26";
import { ACTUALS_HEAD, ACTUALS_SUB, actualsModel, actualsReferenceText, changeText, fxRateFor } from "../companyResultsView";
import { ABOUT_THE_DATA } from "../aboutData";
import { fxAt } from "./companyFixtures";

/**
 * The 3Q26 actuals (companyResults3Q26.ts): every figure pinned as the 3Q26
 * quarterly report prints it — the income statement's 3-month columns, KRW —
 * with its DART receipt; revenue tied to the regional record's total wherever
 * that record is 3Q26; and the words the tab prints for them.
 */

/** companyId → [3Q26 report rcpNo, revenue 3Q26, 3Q25, operating profit 3Q26, 3Q25, net profit 3Q26, 3Q25], KRW as printed. */
const PINNED: Record<string, [string, number, number, number, number, number, number]> = {
  "apr": ["20261113001366", 773_114_833_337, 385_942_757_341, 160_639_988_453, 95_090_738_439, 110_188_171_380, 74_634_440_014],
  "dalba-global": ["20261116000110", 155_591_234_403, 114_165_748_515, 33_424_483_222, 16_652_191_024, 14_783_045_107, 14_014_411_521],
  "vt": ["20261113000876", 137_789_224_150, 110_219_156_432, 14_853_824_016, 12_123_907_082, 6_611_701_727, 7_970_061_170],
  "clio": ["20261113001150", 80_235_265_471, 83_815_552_800, 7_656_163_915, 4_720_043_216, 3_367_597_701, 5_529_123_111],
  "ifamily-sc": ["20261116000382", 55_567_383_707, 53_467_225_918, 1_883_892_875, 6_184_940_598, 571_601_666, 5_250_243_821],
  "manyo": ["20261116001172", 24_643_628_716, 28_702_264_604, 319_930_415, 4_019_840_932, 61_310_521, 2_691_400_960],
  "silicon2": ["20261113000882", 424_362_712_228, 299_375_144_222, 69_617_046_443, 63_073_092_892, 8_800_673_748, 58_403_517_595],
  "amorepacific": ["20261116001414", 1_129_492_646_397, 1_016_903_549_806, 115_242_673_026, 91_886_526_963, 56_229_263_650, 66_005_305_415],
  "lg-hnh": ["20261116001266", 1_577_365_237_343, 1_579_950_874_205, 70_396_055_085, 46_195_070_525, 8_394_076_570, 18_224_596_742],
  "cosmax": ["20261113001208", 875_777_156_106, 585_616_672_949, 83_288_399_119, 42_726_679_740, 42_580_957_966, 8_955_258_212],
  "kolmar-korea": ["20261116001508", 828_165_850_065, 683_014_538_376, 81_931_194_103, 58_330_238_822, 40_557_272_784, 31_803_763_499],
  "cosmecca": ["20261113001568", 247_544_457_039, 182_371_114_252, 27_223_104_448, 27_193_065_325, 10_933_683_446, 16_742_357_166],
  "cnc-intl": ["20261116000807", 70_783_782_116, 75_360_612_333, -440_442_259, 6_897_766_730, -7_763_491_145, 7_461_631_555],
  "genic": ["20261116000972", 52_816_379_143, 23_555_447_939, 7_632_817_157, 5_647_706_160, 7_485_196_622, 5_277_719_419],
};

describe("the 3Q26 actuals", () => {
  it("covers all 14 names on the board, in board order, once each", () => {
    expect(COMPANY_RESULTS_3Q26.map((r) => r.companyId)).toEqual(COMPANY_DRIVERS.map((d) => d.companyId));
    expect(Object.keys(PINNED)).toEqual(COMPANY_DRIVERS.map((d) => d.companyId));
  });

  it("pins every figure, with the receipt of the 3Q26 quarterly report it is read from", () => {
    for (const r of COMPANY_RESULTS_3Q26) {
      const [rcp, rev, revP, op, opP, np, npP] = PINNED[r.companyId];
      expect(r.rcpNo, r.companyId).toBe(rcp);
      expect([r.revenue.won.current, r.revenue.won.prior], r.companyId).toEqual([rev, revP]);
      expect([r.operatingProfit.won.current, r.operatingProfit.won.prior], r.companyId).toEqual([op, opP]);
      expect([r.netProfit.won.current, r.netProfit.won.prior], r.companyId).toEqual([np, npP]);
      for (const f of [r.revenue, r.operatingProfit, r.netProfit]) {
        expect(f.rcpNo, r.companyId).toBe(rcp);
        // A whole number of won, as printed.
        expect(Number.isInteger(f.won.current) && Number.isInteger(f.won.prior), r.companyId).toBe(true);
        expect(f.row.length, r.companyId).toBeGreaterThan(0);
      }
      // A 3Q26 quarterly report is filed after 30 Sep 2026, within the 45 days the rules allow: 13–16 Nov 2026.
      expect(rcp.slice(0, 8) >= "20261113" && rcp.slice(0, 8) <= "20261116", r.companyId).toBe(true);
      expect(dartUrl(rcp)).toBe(`https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${rcp}`);
      // Revenue is never negative, and operating profit and net profit are never above revenue.
      expect(r.revenue.won.current > 0 && r.revenue.won.prior > 0, r.companyId).toBe(true);
      expect(r.operatingProfit.won.current < r.revenue.won.current && r.netProfit.won.current < r.revenue.won.current, r.companyId).toBe(true);
    }
  });

  it("reads net profit attributable to owners of the parent, except where the consolidated statement prints no split", () => {
    expect(COMPANY_RESULTS_3Q26.filter((r) => r.netProfitBasis === "consolidated_total").map((r) => r.companyId)).toEqual(["manyo", "cnc-intl"]);
    for (const r of COMPANY_RESULTS_3Q26) {
      if (r.netProfitBasis === "owners") expect(r.netProfit.row, r.companyId).toMatch(/지배기업/);
      else expect(r.netProfit.row, r.companyId).toMatch(/^분기순이익/);
      expect(r.operatingProfit.row, r.companyId).toMatch(/^영업이익/);
      expect(r.revenue.row, r.companyId).toMatch(/^(매출액|수익)/);
    }
  });

  it("ties each revenue to the regional record's total wherever that record is 3Q26, within the record's rounding", () => {
    const on3Q26 = COMPANY_DRIVERS.filter((d) => d.current.label === "3Q26");
    expect(on3Q26.length).toBeGreaterThanOrEqual(8);
    for (const d of on3Q26) {
      const r = results3Q26(d.companyId)!;
      expect(d.current).toMatchObject({ from: RESULTS_3Q26.current.from, to: RESULTS_3Q26.current.to });
      for (const [rec, won] of [
        [d.total.current, r.revenue.won.current],
        [d.total.prior, r.revenue.won.prior],
      ] as const) {
        // The record's own precision: ₩0.1mn where it has a decimal, else under ₩1mn (LG H&H's 3Q25 is cut, not rounded,
        // to the ₩mn) — or ₩100mn where it is rounded to ₩0.1bn (Amorepacific).
        const tol = !Number.isInteger(rec) ? 0.05 + 1e-9 : rec % 100 === 0 ? 50 : 1;
        expect(Math.abs(rec - wonToMn(won)), `${d.companyId} ${rec} vs ${wonToMn(won)}`).toBeLessThanOrEqual(tol);
      }
    }
  });

  it("words a change across a sign as no rate", () => {
    expect(yoyOf(120, 100)).toEqual({ kind: "pct", value: expect.closeTo(0.2, 12) });
    expect(yoyOf(-1, 5)).toEqual({ kind: "turned_to_loss" });
    expect(yoyOf(5, -1)).toEqual({ kind: "turned_to_profit" });
    // Breakeven after a loss is not a profit: no change is printed.
    expect(yoyOf(0, -5)).toEqual({ kind: "none" });
    expect(yoyOf(-5, -1)).toEqual({ kind: "loss" });
    expect(yoyOf(-5, 0)).toEqual({ kind: "loss" });
    expect(yoyOf(5, 0)).toEqual({ kind: "none" });
    expect(changeText({ kind: "turned_to_loss" })).toBe("turned to loss");
    expect(changeText({ kind: "pct", value: 1.003 })).toBe("+100.3%");
    // C&C International's 3Q26: an operating and a net loss after a profit a year earlier.
    const cnc = actualsModel("cnc-intl", [])!;
    expect(cnc.rows.map((x) => x.change)).toEqual(["−6.1%", "turned to loss", "turned to loss"]);
    expect(cnc.rows[1].current.krw).toBe("−₩440mn");
    expect(cnc.rows[2].current.krw).toBe("−₩7.8bn");
  });

  it("prints KRW as filed and USD at each quarter's average, leaving USD out when the average was not read", () => {
    const fx = [fxAt(1400, RESULTS_3Q26.current), fxAt(1350, RESULTS_3Q26.prior)];
    expect(fxRateFor(fx, RESULTS_3Q26.current)).toBe(1400);
    const apr = actualsModel("apr", fx)!;
    expect(apr.period).toBe("3Q26 vs 3Q25");
    expect(apr.rows.map((x) => [x.label, x.current.krw, x.current.usd, x.prior.krw, x.prior.usd, x.change])).toEqual([
      ["Revenue", "₩773.1bn", "$552mn", "₩385.9bn", "$286mn", "+100.3%"],
      ["Op. profit", "₩160.6bn", "$115mn", "₩95.1bn", "$70.4mn", "+68.9%"],
      ["Net profit", "₩110.2bn", "$78.7mn", "₩74.6bn", "$55.3mn", "+47.6%"],
    ]);
    expect(apr.source).toEqual({ rcpNo: "20261113001366", url: dartUrl("20261113001366"), label: "3Q26 quarterly report, DART 20261113001366" });
    const noFx = actualsModel("apr", [fxAt(null, RESULTS_3Q26.current, "not read")])!;
    expect(noFx.rows.every((x) => x.current.usd === null && x.prior.usd === null)).toBe(true);
    expect(noFx.rows[0].current.krw).toBe("₩773.1bn");
    expect(actualsModel("nobody", fx)).toBeNull();
    expect(ACTUALS_HEAD).toBe("3Q26 actuals");
    expect(ACTUALS_SUB).toBe("3 months vs 3Q25 · change in KRW, as filed");
  });

  it("states the basis once in the Reference, naming the two net-profit exceptions and each company's note", () => {
    const e = ABOUT_THE_DATA.find((s) => s.id === "results")!;
    expect(e.measures).toBe(actualsReferenceText((id) => ({ manyo: "Manyo Factory", "cnc-intl": "C&C International" })[id] ?? id).measures);
    expect(e.measures).toContain("attributable to owners of the parent (지배기업 소유주지분)");
    expect(e.measures).toContain("(Manyo Factory and C&C International), where it is the consolidated net profit");
    expect(e.limits.some((x) => x.startsWith("d'Alba Global: 3Q25 as the 3Q26 report prints it."))).toBe(true);
    expect(e.leavesOut[0]).toBe("A figure that cannot be read from a filing is left out and named here; for 3Q26 every figure of all 14 names is read.");
  });

  it("is shown on the table, the phone card and the driver card", () => {
    const panel = fs.readFileSync(path.join(__dirname, "../../../components/kbeauty/CompaniesPanel.tsx"), "utf8");
    expect(panel.match(/<ActualsCell /g)).toHaveLength(2);
    expect(panel).toContain("<ActualsDetail m={actuals} />");
  });
});
