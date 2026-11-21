import type { Period } from "./tradePeriods";

/**
 * 3Q26 ACTUALS — each of the 14 core names' revenue, operating profit and net
 * profit for the three months July–September 2026, against the same three
 * months of 2025, as the filed 3Q26 quarterly report (분기보고서) prints them.
 * Curated, client-safe data; no I/O.
 *
 * WHAT IS READ. The income statement's 3-month columns (3개월): the 3Q26
 * column, and the 3Q25 comparative column OF THE SAME REPORT — so a 3Q25
 * figure is what the 3Q26 report prints, after any restatement (d'Alba's
 * 3Q25 report was amended; its comparative column matches the amendment).
 * All 14 file consolidated statements, so every figure is consolidated:
 *  · revenue — 매출액 (iFamily SC prints 수익);
 *  · operating profit — 영업이익 (a loss negative);
 *  · net profit — attributable to owners of the parent (지배기업 소유주지분),
 *    except where the consolidated statement prints no such split (Manyo,
 *    C&C International): there the consolidated 분기순이익, and
 *    `netProfitBasis` says so.
 * Figures are in KRW (원) exactly as printed; every figure carries the DART
 * receipt of the report it is read from. A figure that could not be read
 * from a filing is left out of the module — none is, as of 21 Nov 2026.
 *
 * WHY. The board shows what companies filed, never a reading of a quarter
 * they have not filed (owner, 21 Nov 2026). These are the latest quarter
 * every one of the 14 has filed, in one block beside the regional
 * comparison, which keeps each record's own period.
 */

export const RESULTS_3Q26 = {
  label: "3Q26",
  priorLabel: "3Q25",
  current: { label: "3Q26", from: "2026-07" as Period, to: "2026-09" as Period },
  prior: { label: "3Q25", from: "2025-07" as Period, to: "2025-09" as Period },
} as const;

export interface FiledFigure {
  /** KRW as printed: the 3Q26 three months, and the 3Q25 three months of the same report's comparative column. */
  won: { current: number; prior: number };
  /** The income-statement row it is read from, as printed. */
  row: string;
  /** DART receipt number of the 3Q26 report. */
  rcpNo: string;
}

export interface CompanyResults3Q26 {
  /** companyDrivers.ts `companyId`. */
  companyId: string;
  rcpNo: string;
  revenue: FiledFigure;
  operatingProfit: FiledFigure;
  netProfit: FiledFigure;
  /** "owners": attributable to owners of the parent; "consolidated_total": the statement prints no split. */
  netProfitBasis: "owners" | "consolidated_total";
  /** A fact about how a figure is printed, for the Reference. */
  note?: string;
}

export const dartUrl = (rcpNo: string) => `https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${rcpNo}`;

export const COMPANY_RESULTS_3Q26: readonly CompanyResults3Q26[] = [
  {
    companyId: "apr",
    rcpNo: "20261113001366",
    revenue: { won: { current: 773_114_833_337, prior: 385_942_757_341 }, row: "매출액", rcpNo: "20261113001366" },
    operatingProfit: { won: { current: 160_639_988_453, prior: 95_090_738_439 }, row: "영업이익", rcpNo: "20261113001366" },
    netProfit: { won: { current: 110_188_171_380, prior: 74_634_440_014 }, row: "지배기업 소유주지분", rcpNo: "20261113001366" },
    netProfitBasis: "owners",
    note: "Operating profit as printed, after other operating income and expenses, which APR presents above it.",
  },
  {
    companyId: "dalba-global",
    rcpNo: "20261116000110",
    revenue: { won: { current: 155_591_234_403, prior: 114_165_748_515 }, row: "매출액", rcpNo: "20261116000110" },
    operatingProfit: { won: { current: 33_424_483_222, prior: 16_652_191_024 }, row: "영업이익", rcpNo: "20261116000110" },
    netProfit: { won: { current: 14_783_045_107, prior: 14_014_411_521 }, row: "지배기업소유주지분", rcpNo: "20261116000110" },
    netProfitBasis: "owners",
    note: "3Q25 as the 3Q26 report prints it. The 3Q25 report itself was amended on 19 Feb 2026 (20260219001288); the comparative column matches the amended figures.",
  },
  {
    companyId: "vt",
    rcpNo: "20261113000876",
    revenue: { won: { current: 137_789_224_150, prior: 110_219_156_432 }, row: "매출액", rcpNo: "20261113000876" },
    operatingProfit: { won: { current: 14_853_824_016, prior: 12_123_907_082 }, row: "영업이익(손실)", rcpNo: "20261113000876" },
    netProfit: { won: { current: 6_611_701_727, prior: 7_970_061_170 }, row: "지배기업의 소유주에게 귀속되는 당기순이익(손실)", rcpNo: "20261113000876" },
    netProfitBasis: "owners",
  },
  {
    companyId: "clio",
    rcpNo: "20261113001150",
    revenue: { won: { current: 80_235_265_471, prior: 83_815_552_800 }, row: "매출액 (주4,27)", rcpNo: "20261113001150" },
    operatingProfit: { won: { current: 7_656_163_915, prior: 4_720_043_216 }, row: "영업이익", rcpNo: "20261113001150" },
    netProfit: { won: { current: 3_367_597_701, prior: 5_529_123_111 }, row: "지배기업의 소유주지분", rcpNo: "20261113001150" },
    netProfitBasis: "owners",
  },
  {
    companyId: "ifamily-sc",
    rcpNo: "20261116000382",
    revenue: { won: { current: 55_567_383_707, prior: 53_467_225_918 }, row: "수익", rcpNo: "20261116000382" },
    operatingProfit: { won: { current: 1_883_892_875, prior: 6_184_940_598 }, row: "영업이익(손실)", rcpNo: "20261116000382" },
    netProfit: { won: { current: 571_601_666, prior: 5_250_243_821 }, row: "지배기업의 소유주에게 귀속되는 당기순이익(손실)", rcpNo: "20261116000382" },
    netProfitBasis: "owners",
    note: "Revenue is the row printed as 수익 (revenue).",
  },
  {
    companyId: "manyo",
    rcpNo: "20261116001172",
    revenue: { won: { current: 24_643_628_716, prior: 28_702_264_604 }, row: "매출액 (주15)", rcpNo: "20261116001172" },
    operatingProfit: { won: { current: 319_930_415, prior: 4_019_840_932 }, row: "영업이익(손실)", rcpNo: "20261116001172" },
    netProfit: { won: { current: 61_310_521, prior: 2_691_400_960 }, row: "분기순이익(손실)", rcpNo: "20261116001172" },
    netProfitBasis: "consolidated_total",
  },
  {
    companyId: "silicon2",
    rcpNo: "20261113000882",
    revenue: { won: { current: 424_362_712_228, prior: 299_375_144_222 }, row: "매출액 (주4,28,35)", rcpNo: "20261113000882" },
    operatingProfit: { won: { current: 69_617_046_443, prior: 63_073_092_892 }, row: "영업이익", rcpNo: "20261113000882" },
    netProfit: { won: { current: 8_800_673_748, prior: 58_403_517_595 }, row: "지배기업 소유주지분", rcpNo: "20261113000882" },
    netProfitBasis: "owners",
  },
  {
    companyId: "amorepacific",
    rcpNo: "20261116001414",
    revenue: { won: { current: 1_129_492_646_397, prior: 1_016_903_549_806 }, row: "매출액", rcpNo: "20261116001414" },
    operatingProfit: { won: { current: 115_242_673_026, prior: 91_886_526_963 }, row: "영업이익", rcpNo: "20261116001414" },
    netProfit: { won: { current: 56_229_263_650, prior: 66_005_305_415 }, row: "지배기업의 소유주지분", rcpNo: "20261116001414" },
    netProfitBasis: "owners",
  },
  {
    companyId: "lg-hnh",
    rcpNo: "20261116001266",
    revenue: { won: { current: 1_577_365_237_343, prior: 1_579_950_874_205 }, row: "매출액 (주4,34)", rcpNo: "20261116001266" },
    operatingProfit: { won: { current: 70_396_055_085, prior: 46_195_070_525 }, row: "영업이익 (주4)", rcpNo: "20261116001266" },
    netProfit: { won: { current: 8_394_076_570, prior: 18_224_596_742 }, row: "지배기업소유주지분 (주32)", rcpNo: "20261116001266" },
    netProfitBasis: "owners",
  },
  {
    companyId: "cosmax",
    rcpNo: "20261113001208",
    revenue: { won: { current: 875_777_156_106, prior: 585_616_672_949 }, row: "매출액", rcpNo: "20261113001208" },
    operatingProfit: { won: { current: 83_288_399_119, prior: 42_726_679_740 }, row: "영업이익", rcpNo: "20261113001208" },
    netProfit: { won: { current: 42_580_957_966, prior: 8_955_258_212 }, row: "지배기업의 소유주에게 귀속되는 당기순이익(손실)", rcpNo: "20261113001208" },
    netProfitBasis: "owners",
  },
  {
    companyId: "kolmar-korea",
    rcpNo: "20261116001508",
    revenue: { won: { current: 828_165_850_065, prior: 683_014_538_376 }, row: "매출액", rcpNo: "20261116001508" },
    operatingProfit: { won: { current: 81_931_194_103, prior: 58_330_238_822 }, row: "영업이익", rcpNo: "20261116001508" },
    netProfit: { won: { current: 40_557_272_784, prior: 31_803_763_499 }, row: "지배기업의 소유주에게 귀속되는 분기순이익", rcpNo: "20261116001508" },
    netProfitBasis: "owners",
  },
  {
    companyId: "cosmecca",
    rcpNo: "20261113001568",
    revenue: { won: { current: 247_544_457_039, prior: 182_371_114_252 }, row: "매출액 (주20)", rcpNo: "20261113001568" },
    operatingProfit: { won: { current: 27_223_104_448, prior: 27_193_065_325 }, row: "영업이익", rcpNo: "20261113001568" },
    netProfit: { won: { current: 10_933_683_446, prior: 16_742_357_166 }, row: "지배기업의 소유주에게 귀속되는 당기순이익(손실)", rcpNo: "20261113001568" },
    netProfitBasis: "owners",
  },
  {
    companyId: "cnc-intl",
    rcpNo: "20261116000807",
    revenue: { won: { current: 70_783_782_116, prior: 75_360_612_333 }, row: "매출액 (주34)", rcpNo: "20261116000807" },
    operatingProfit: { won: { current: -440_442_259, prior: 6_897_766_730 }, row: "영업이익", rcpNo: "20261116000807" },
    netProfit: { won: { current: -7_763_491_145, prior: 7_461_631_555 }, row: "분기순이익(손실)", rcpNo: "20261116000807" },
    netProfitBasis: "consolidated_total",
  },
  {
    companyId: "genic",
    rcpNo: "20261116000972",
    revenue: { won: { current: 52_816_379_143, prior: 23_555_447_939 }, row: "매출액", rcpNo: "20261116000972" },
    operatingProfit: { won: { current: 7_632_817_157, prior: 5_647_706_160 }, row: "영업이익(손실)", rcpNo: "20261116000972" },
    netProfit: { won: { current: 7_485_196_622, prior: 5_277_719_419 }, row: "지배기업의 소유주에게 귀속되는 당기순이익(손실)", rcpNo: "20261116000972" },
    netProfitBasis: "owners",
  },
];

const BY_ID = new Map(COMPANY_RESULTS_3Q26.map((r) => [r.companyId, r]));

/** The company's 3Q26 actuals, or null when none is curated. */
export function results3Q26(companyId: string): CompanyResults3Q26 | null {
  return BY_ID.get(companyId) ?? null;
}

/**
 * A figure against a year earlier, as the board words it. A growth rate only
 * between two positive figures; across a sign it is no rate at all:
 *  · "pct" — both positive: the change, fractional;
 *  · "turned_to_profit" / "turned_to_loss" — the sign changed;
 *  · "loss" — a loss in both quarters (no rate).
 * A zero prior has no rate either ("none").
 */
export type YoY =
  | { kind: "pct"; value: number }
  | { kind: "turned_to_profit" }
  | { kind: "turned_to_loss" }
  | { kind: "loss" }
  | { kind: "none" };

export function yoyOf(current: number, prior: number): YoY {
  if (current > 0 && prior > 0) return { kind: "pct", value: current / prior - 1 };
  if (current >= 0 && prior < 0) return { kind: "turned_to_profit" };
  if (current < 0 && prior >= 0) return prior > 0 ? { kind: "turned_to_loss" } : { kind: "loss" };
  if (current < 0 && prior < 0) return { kind: "loss" };
  return { kind: "none" };
}

/** KRW millions (the board's company-money unit), from the KRW printed. */
export const wonToMn = (won: number) => won / 1e6;
