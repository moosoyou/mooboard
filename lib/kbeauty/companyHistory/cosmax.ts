// GENERATED from the verified research by the session generator
// (scratchpad/r23-research/gen, not committed: its inputs are session scratch).
// This file is now the durable copy. Edit by hand only with a source; every
// correction a skeptic pass made is written below as an explicit, commented
// OVERRIDE, and corrections win over the first transcription.
import "server-only";
import type { BucketKey } from "../tradeCodes";
import type { CompanyHistoryRecord, HistoryAnchor, HistoryPoint, HistorySeries, WorldOnlyComparator } from "./types";

/**
 * Cosmax (192820.KS), ten years of the KOREA PARENT (Cosmax Inc., separate
 * statements) — Release 1's ODM rule taken back to 2016:
 *
 *  · parent revenue, 2016Q1–2026Q2 (the default line), set against Korea's
 *    total cosmetics exports to the World as a stand-in (most of it goes to
 *    Korean brand owners, who do any exporting, to undisclosed destinations);
 *  · parent direct exports (국외매출액; 기타 국가 from FY2024), 2016Q1 and
 *    2017Q1–2025Q2, set against the same World total: goods leaving Korea,
 *    including sales to Cosmax's own overseas subsidiaries. Not disclosed for
 *    2016Q2–Q4 or from 3Q25 (grey gaps, never zeros).
 *
 * Destinations are never disclosed, so no single-region comparison is ever
 * drawn: both lines are typed World-only (WorldOnlyComparator), and a test
 * asserts it again. Overseas entities (China, US, Indonesia, Thailand, Japan)
 * make and sell abroad and are not compared.
 */

const ALL: BucketKey[] = ["skincare", "functional", "makeup", "sheet_masks", "other"];

const PARENT_REVENUE: HistoryPoint[] = [
  { q: "2016-Q1", krwMn: 123_941.9, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20160516002654 (separate income statement, revenue)" },
  { q: "2016-Q2", krwMn: 128_020.8, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20160816001295 (separate income statement, revenue)" },
  { q: "2016-Q3", krwMn: 123_663.5, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20161111000466 (separate income statement, revenue)" },
  { q: "2016-Q4", krwMn: 129_878.7, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20170331001606 (separate income statement, revenue); 9M from https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20161111000466", derivation: "FY 505,505.0 − 9M 375,626.3 (₩mn at one decimal; the statement prints won, and the quarter is the difference in won)" },
  { q: "2017-Q1", krwMn: 142_328, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20170515003106 (separate income statement, revenue)" },
  { q: "2017-Q2", krwMn: 137_660.2, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20170811000647 (separate income statement, revenue)" },
  { q: "2017-Q3", krwMn: 119_219.3, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20171114001256 (separate income statement, revenue)" },
  { q: "2017-Q4", krwMn: 128_997.1, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180402004405 (separate income statement, revenue); 9M from https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20171114001256", derivation: "FY 528,204.5 − 9M 399,207.4 (₩mn at one decimal; the statement prints won, and the quarter is the difference in won)" },
  { q: "2018-Q1", krwMn: 152_419, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180515001089 (separate income statement, revenue)" },
  { q: "2018-Q2", krwMn: 190_184.4, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814001346 (separate income statement, revenue)" },
  { q: "2018-Q3", krwMn: 167_263.3, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20181114001229 (separate income statement, revenue)" },
  { q: "2018-Q4", krwMn: 169_518.6, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190401002962 (separate income statement, revenue); 9M from https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20181114001229", derivation: "FY 679,385.4 − 9M 509,866.7 (₩mn at one decimal; the statement prints won, and the quarter is the difference in won)" },
  { q: "2019-Q1", krwMn: 190_183.7, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190515002042 (separate income statement, revenue)" },
  { q: "2019-Q2", krwMn: 192_845.7, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190814002144 (separate income statement, revenue)" },
  { q: "2019-Q3", krwMn: 171_364.4, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20191114001428 (separate income statement, revenue)" },
  { q: "2019-Q4", krwMn: 184_617, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20200330003755 (separate income statement, revenue); 9M from https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20191114001428", derivation: "FY 739,010.7 − 9M 554,393.8 (₩mn at one decimal; the statement prints won, and the quarter is the difference in won)" },
  { q: "2020-Q1", krwMn: 201_993.7, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20200515001343 (separate income statement, revenue)" },
  { q: "2020-Q2", krwMn: 208_972.6, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20200814001367 (separate income statement, revenue)" },
  { q: "2020-Q3", krwMn: 172_103.6, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20201116001056 (separate income statement, revenue)" },
  { q: "2020-Q4", krwMn: 182_330.3, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210318000961 (separate income statement, revenue); 9M from https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20201116001056", derivation: "FY 765,400.2 − 9M 583,069.9 (₩mn at one decimal; the statement prints won, and the quarter is the difference in won)" },
  { q: "2021-Q1", krwMn: 188_472.6, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210517001079 (separate income statement, revenue)" },
  { q: "2021-Q2", krwMn: 229_992.5, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210817001048 (separate income statement, revenue)" },
  { q: "2021-Q3", krwMn: 217_684.3, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20211115001389 (separate income statement, revenue)" },
  { q: "2021-Q4", krwMn: 216_995.7, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220816001048 (separate income statement, revenue); 9M from https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20211115001389", derivation: "FY 853,145.1 − 9M 636,149.4 (₩mn at one decimal; the statement prints won, and the quarter is the difference in won)" },
  { q: "2022-Q1", krwMn: 205_141.1, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220516001805 (separate income statement, revenue)" },
  { q: "2022-Q2", krwMn: 225_475.3, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220816001063 (separate income statement, revenue)" },
  { q: "2022-Q3", krwMn: 206_710.6, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20221114000994 (separate income statement, revenue)" },
  { q: "2022-Q4", krwMn: 216_652.8, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230322001169 (separate income statement, revenue); 9M from https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20221114000994", derivation: "FY 853,979.8 − 9M 637,327.0 (₩mn at one decimal; the statement prints won, and the quarter is the difference in won)" },
  { q: "2023-Q1", krwMn: 243_374, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230515001659 (separate income statement, revenue)" },
  { q: "2023-Q2", krwMn: 278_288.6, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230811002117 (separate income statement, revenue)" },
  { q: "2023-Q3", krwMn: 288_006.7, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20231114001975 (separate income statement, revenue)" },
  { q: "2023-Q4", krwMn: 247_867.9, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240320001628 (separate income statement, revenue); 9M from https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20231114001975", derivation: "FY 1,057,537.1 − 9M 809,669.2 (₩mn at one decimal; the statement prints won, and the quarter is the difference in won)" },
  { q: "2024-Q1", krwMn: 315_386.9, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240516001029 (separate income statement, revenue)" },
  { q: "2024-Q2", krwMn: 348_176.5, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240814002635 (separate income statement, revenue)" },
  { q: "2024-Q3", krwMn: 347_781.1, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20241114001836 (separate income statement, revenue)" },
  { q: "2024-Q4", krwMn: 346_315.4, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250416000526 (separate income statement, revenue); 9M from https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20241114001836", derivation: "FY 1,357,660.0 − 9M 1,011,344.6 (₩mn at one decimal; the statement prints won, and the quarter is the difference in won)" },
  { q: "2025-Q1", krwMn: 362_753.6, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250514001171 (separate income statement, revenue)" },
  { q: "2025-Q2", krwMn: 420_480, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814000437 (separate income statement, revenue)" },
  { q: "2025-Q3", krwMn: 383_493.6, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20251113000556 (separate income statement, revenue)" },
  { q: "2025-Q4", krwMn: 359_687.5, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260318000694 (separate income statement, revenue); 9M from https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20251113000556", derivation: "FY 1,526,414.6 − 9M 1,166,727.2 (₩mn at one decimal; the statement prints won, and the quarter is the difference in won)" },
  { q: "2026-Q1", krwMn: 423_237.7, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260514000806 (separate income statement, revenue)" },
  { q: "2026-Q2", krwMn: 518_417.6, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260813001436 (separate income statement, revenue)" },
];
// OVERRIDE (Release 3 data audit, 2026-10-02): the full years at one decimal, as the statement prints them in won
// (FY2017 528,204,487,117 won is ₩528,204.5mn, not 528,204); the first transcription rounded them to whole ₩mn.
const PARENT_REVENUE_ANCHORS: HistoryAnchor[] = [
  { label: "FY2016", krwMn: 505_505, sumOf: ["2016-Q1", "2016-Q2", "2016-Q3", "2016-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20170331001606 (separate income statement, revenue)" },
  { label: "FY2017", krwMn: 528_204.5, sumOf: ["2017-Q1", "2017-Q2", "2017-Q3", "2017-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180402004405 (separate income statement, revenue)" },
  { label: "FY2018", krwMn: 679_385.4, sumOf: ["2018-Q1", "2018-Q2", "2018-Q3", "2018-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190401002962 (separate income statement, revenue)" },
  { label: "FY2019", krwMn: 739_010.7, sumOf: ["2019-Q1", "2019-Q2", "2019-Q3", "2019-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20200330003755 (separate income statement, revenue)" },
  { label: "FY2020", krwMn: 765_400.2, sumOf: ["2020-Q1", "2020-Q2", "2020-Q3", "2020-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210318000961 (separate income statement, revenue)" },
  { label: "FY2021", krwMn: 853_145.1, sumOf: ["2021-Q1", "2021-Q2", "2021-Q3", "2021-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220816001048 (separate income statement, revenue)" },
  { label: "FY2022", krwMn: 853_979.8, sumOf: ["2022-Q1", "2022-Q2", "2022-Q3", "2022-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230322001169 (separate income statement, revenue)" },
  { label: "FY2023", krwMn: 1_057_537.1, sumOf: ["2023-Q1", "2023-Q2", "2023-Q3", "2023-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240320001628 (separate income statement, revenue)" },
  { label: "FY2024", krwMn: 1_357_660, sumOf: ["2024-Q1", "2024-Q2", "2024-Q3", "2024-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250416000526 (separate income statement, revenue)" },
  { label: "FY2025", krwMn: 1_526_414.6, sumOf: ["2025-Q1", "2025-Q2", "2025-Q3", "2025-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260318000694 (separate income statement, revenue)" },
];
const PARENT_EXPORTS: HistoryPoint[] = [
  { q: "2016-Q1", krwMn: 34_961.5, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20160516002654 (separate note, revenue by region (매출액의 지역별 내용))" },
  { q: "2016-Q2", krwMn: null, how: "not_disclosed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20160816001295 (separate revenue note (no regional split))", note: "Not disclosed: the parent's domestic/export split is absent from this period's filings." },
  { q: "2016-Q3", krwMn: null, how: "not_disclosed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20161111000466 (separate revenue note (no regional split))", note: "Not disclosed: the parent's domestic/export split is absent from this period's filings." },
  { q: "2016-Q4", krwMn: null, how: "not_disclosed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20170331001606 (separate revenue note (no regional split))", note: "Not disclosed: the parent's domestic/export split is absent from this period's filings." },
  { q: "2017-Q1", krwMn: 41_153.8, how: "restated", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180515001089 (separate note, revenue by region (매출액의 지역별 내용))", note: "Three-month comparative in the Q1 2018 report (the Q1 2017 report has no split)." },
  // OVERRIDE (Cosmax history skeptic): the research used the H1'18 report's 3-month comparative (32,843.6),
  // but that column sums to 2017Q1 revenue, not 2017Q2 — provably wrong. The year-to-date chain ties at every step.
  { q: "2017-Q2", krwMn: 34_369.3, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814001346 (separate note, revenue by region: H1 2017 year-to-date comparative) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180515001089 (Q1 2017 comparative)", derivation: "H1 2017 75,523.1 − 1Q17 41,153.8" },
  // OVERRIDE (Cosmax history skeptic): prefer the year-to-date difference 42,780.9 (consistent with FY2017) over the
  // 3-month comparative 37,370.7, and FLAG the conflict.
  { q: "2017-Q3", krwMn: 42_780.9, how: "derived", flag: "conflict", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20181114001229 (separate note, revenue by region: 9M 2017 year-to-date comparative) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814001346 (H1 2017 year-to-date comparative)", derivation: "9M 2017 118,304.0 − H1 2017 75,523.1", note: "The Q3 2018 report's three-month comparative prints 37,370.7, which also sums to the quarter's revenue; the year-to-date chain, which ties to FY2017, gives 42,780.9. Two prints disagree, so the quarter and the comparison that uses it as a base (3Q18) are held." },
  // OVERRIDE (Cosmax history skeptic): derivable after all — its domestic part 91,660.5 plus this export gives
  // 128,997.1, which equals Q4 revenue. The research left it null.
  { q: "2017-Q4", krwMn: 37_336.6, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190401002962 (separate note, revenue by region: FY2017 comparative) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20181114001229 (9M 2017 comparative)", derivation: "FY2017 155,640.6 − 9M 2017 118,304.0" },
  { q: "2018-Q1", krwMn: 42_999.4, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180515001089 (separate note, revenue by region (매출액의 지역별 내용))" },
  { q: "2018-Q2", krwMn: 51_902.7, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814001346 (separate note, revenue by region (매출액의 지역별 내용))" },
  { q: "2018-Q3", krwMn: 53_411.8, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20181114001229 (separate note, revenue by region (매출액의 지역별 내용))" },
  // OVERRIDE (Cosmax history skeptic): include 2018Q4 = FY2018-restated − 9M (the research left it null);
  // a clerical error in the FY note, not a re-classification. Neutral marker, not held.
  { q: "2018-Q4", krwMn: 46_718.4, how: "derived", flag: "derived_restated_fy", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20200330003755 (separate note, revenue by region: FY2018 as restated in the FY2019 report) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20181114001229 (9M 2018)", derivation: "FY2018 restated 195,032.3 − 9M 2018 148,313.8", note: "As filed, the FY2018 note booked all of Q4 as domestic (FY export equal to 9M); the FY2019 report restates FY2018, and the restated year less 9M gives the quarter. Domestic 122,800.2 plus this export equals Q4 revenue." },
  { q: "2019-Q1", krwMn: 55_076, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190515002042 (separate note, revenue by region (매출액의 지역별 내용))" },
  { q: "2019-Q2", krwMn: 51_132.3, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190814002144 (separate note, revenue by region (매출액의 지역별 내용))" },
  { q: "2019-Q3", krwMn: 52_454.2, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20191114001428 (separate note, revenue by region (매출액의 지역별 내용))" },
  { q: "2019-Q4", krwMn: 51_662.9, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20200330003755 (separate note, revenue by region (매출액의 지역별 내용))", derivation: "FY 210,325.3 − 9M 158,662.4" },
  { q: "2020-Q1", krwMn: 52_391.1, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20200515001343 (separate note, revenue by region (매출액의 지역별 내용))" },
  { q: "2020-Q2", krwMn: 60_733.2, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20200814001367 (separate note, revenue by region (매출액의 지역별 내용))" },
  { q: "2020-Q3", krwMn: 46_492.4, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20201116001056 (separate note, revenue by region (매출액의 지역별 내용))" },
  { q: "2020-Q4", krwMn: 54_220.7, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210318000961 (separate note, revenue by region (매출액의 지역별 내용))", derivation: "FY 213,837.4 − 9M 159,616.7" },
  { q: "2021-Q1", krwMn: 52_063.6, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210517001079 (separate note, revenue by region (매출액의 지역별 내용))" },
  { q: "2021-Q2", krwMn: 62_003.6, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210817001048 (separate note, revenue by region (매출액의 지역별 내용))" },
  { q: "2021-Q3", krwMn: 56_838.6, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20211115001389 (separate note, revenue by region (매출액의 지역별 내용))" },
  { q: "2021-Q4", krwMn: 63_568.1, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220816001048 (separate note, revenue by region (매출액의 지역별 내용))", derivation: "FY 234,474.0 − 9M 170,905.8" },
  { q: "2022-Q1", krwMn: 55_568, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220516001805 (separate note, revenue by region (매출액의 지역별 내용))" },
  { q: "2022-Q2", krwMn: 54_353.4, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220816001063 (separate note, revenue by region (매출액의 지역별 내용))" },
  { q: "2022-Q3", krwMn: 48_826.8, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20221114000994 (separate note, revenue by region (매출액의 지역별 내용))" },
  { q: "2022-Q4", krwMn: 55_851.3, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230322001169 (separate note, revenue by region (매출액의 지역별 내용))", derivation: "FY 214,599.5 − 9M 158,748.2" },
  { q: "2023-Q1", krwMn: 58_460.4, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230515001659 (separate note, revenue by region (매출액의 지역별 내용))" },
  { q: "2023-Q2", krwMn: 64_089.4, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230811002117 (separate note, revenue by region (매출액의 지역별 내용))" },
  { q: "2023-Q3", krwMn: 78_855.9, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20231114001975 (separate note, revenue by region (매출액의 지역별 내용))" },
  { q: "2023-Q4", krwMn: 59_935.4, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240320001628 (separate note, revenue by region (매출액의 지역별 내용))", derivation: "FY 261,341.1 − 9M 201,405.7" },
  { q: "2024-Q1", krwMn: 75_535.5, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240516001029 (separate note, revenue by region (매출액의 지역별 내용))" },
  { q: "2024-Q2", krwMn: 73_746.6, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240814002635 (separate note, revenue by region (매출액의 지역별 내용))" },
  { q: "2024-Q3", krwMn: 72_018.2, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20241114001836 (separate note, revenue by region (매출액의 지역별 내용))" },
  { q: "2024-Q4", krwMn: 80_783.1, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250416000526 (separate note, revenue by region (매출액의 지역별 내용))", derivation: "FY 302,083.4 − 9M 221,300.3" },
  { q: "2025-Q1", krwMn: 70_030.5, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250514001171 (separate note, revenue by region (매출액의 지역별 내용))", note: "Labelled 기타 국가 from FY2024." },
  { q: "2025-Q2", krwMn: 89_950.3, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814000437 (separate note, revenue by region (매출액의 지역별 내용))", note: "Labelled 기타 국가 from FY2024." },
  { q: "2025-Q3", krwMn: null, how: "not_disclosed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20251113000556 (separate revenue note (no regional split))", note: "Not disclosed: the parent's domestic/export split is absent from this period's filings." },
  { q: "2025-Q4", krwMn: null, how: "not_disclosed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260318000694 (separate revenue note (no regional split))", note: "Not disclosed: the parent's domestic/export split is absent from this period's filings." },
  { q: "2026-Q1", krwMn: null, how: "not_disclosed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260514000806 (separate revenue note (no regional split))", note: "Not disclosed: the parent's domestic/export split is absent from this period's filings." },
  { q: "2026-Q2", krwMn: null, how: "not_disclosed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260813001436 (separate revenue note (no regional split))", note: "Not disclosed: the parent's domestic/export split is absent from this period's filings." },
];
const PARENT_EXPORTS_ANCHORS: HistoryAnchor[] = [
  { label: "FY2017", krwMn: 155_640.6, sumOf: ["2017-Q1", "2017-Q2", "2017-Q3", "2017-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190401002962 (separate note, revenue by region: FY2017 comparative)" },
  { label: "FY2018 (restated in the FY2019 report)", krwMn: 195_032.3, sumOf: ["2018-Q1", "2018-Q2", "2018-Q3", "2018-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20200330003755 (separate note, revenue by region: prior-year column)" },
  { label: "FY2019", krwMn: 210_325.3, sumOf: ["2019-Q1", "2019-Q2", "2019-Q3", "2019-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20200330003755 (separate note, revenue by region (매출액의 지역별 내용))" },
  { label: "FY2020", krwMn: 213_837.4, sumOf: ["2020-Q1", "2020-Q2", "2020-Q3", "2020-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210318000961 (separate note, revenue by region (매출액의 지역별 내용))" },
  { label: "FY2021", krwMn: 234_474, sumOf: ["2021-Q1", "2021-Q2", "2021-Q3", "2021-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220816001048 (separate note, revenue by region (매출액의 지역별 내용))" },
  { label: "FY2022", krwMn: 214_599.5, sumOf: ["2022-Q1", "2022-Q2", "2022-Q3", "2022-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230322001169 (separate note, revenue by region (매출액의 지역별 내용))" },
  { label: "FY2023", krwMn: 261_341.1, sumOf: ["2023-Q1", "2023-Q2", "2023-Q3", "2023-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240320001628 (separate note, revenue by region (매출액의 지역별 내용))" },
  { label: "FY2024", krwMn: 302_083.4, sumOf: ["2024-Q1", "2024-Q2", "2024-Q3", "2024-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250416000526 (separate note, revenue by region (매출액의 지역별 내용))" },
];

const ODM_SERIES: (HistorySeries & { comparator: WorldOnlyComparator })[] = [
  {
    id: "cosmax.parent.revenue",
    companyId: "cosmax",
    basis: "parent_separate",
    lineId: "revenue",
    label: "Korea parent revenue (코스맥스㈜, separate)",
    comparator: { link: "proxy", mapping: "proxy", regions: ["WORLD"] },
    buckets: ALL,
    compared: true,
    note: "Cosmax Inc.'s separate revenue: sales to Korean brand owners (who do any exporting) plus its own direct exports. Equals the IR deck's Korea row from 2021.",
    throughQuarter: "2026-Q2",
    points: PARENT_REVENUE,
    anchors: PARENT_REVENUE_ANCHORS,
  },
  {
    id: "cosmax.parent.exports",
    companyId: "cosmax",
    basis: "parent_separate",
    lineId: "exports",
    label: "Parent direct exports (국외매출액 / 기타 국가)",
    comparator: { link: "shipment", mapping: "composite", regions: ["WORLD"] },
    buckets: ALL,
    compared: true,
    // Release 3 data audit (2026-10-02): the record's limit ("most of the parent's sales go to Korean brand owners")
    // describes the revenue line, not this one; the line carries its own.
    limit:
      "The line is Cosmax Inc.'s direct exports from Korea (국외매출액), including sales to its own overseas subsidiaries; their destinations are never disclosed, so it is set against Korea's cosmetics exports to the World, which count every Korean exporter.",
    note: "Direct exports from Korea to every destination, never split by country; includes sales to Cosmax's own overseas subsidiaries. No longer disclosed from 3Q25: the line ends at 2Q25.",
    throughQuarter: "2025-Q2",
    points: PARENT_EXPORTS,
    anchors: PARENT_EXPORTS_ANCHORS,
  },
];

export const COSMAX_HISTORY: CompanyHistoryRecord = {
  companyId: "cosmax",
  name: "Cosmax",
  ticker: "192820.KS",
  throughQuarter: "2026-Q2",
  defaultBasis: "parent_separate",
  header:
    "The ODM rule: the Korea parent is set against Korea's total cosmetics exports to the World; overseas plants make and sell abroad and are not compared. Cosmax never discloses destinations, so no single-region comparison exists.",
  limit: "The comparison is indirect by construction: most of the parent's sales go to Korean brand owners, whose export destinations are not disclosed.",
  views: [
    {
      basis: "parent_separate",
      chip: "Korea parent (Cosmax Inc.) · separate statements",
      note: "Second and third quarters of revenue are as printed (three-month columns); fourth quarters are full year less nine months; the export line is three-month columns and year-to-date differences.",
      lines: [
        { id: "revenue", label: "Korea parent revenue", series: ["cosmax.parent.revenue"] },
        { id: "exports", label: "Parent direct exports", series: ["cosmax.parent.exports"] },
      ],
      total: "cosmax.parent.revenue",
    },
  ],
  series: ODM_SERIES,
  events: [
    {
      id: "cosmax-export-label",
      marker: "N",
      date: { from: "2024-10-01", to: "2024-12-31" },
      precision: "quarter",
      lines: ["cosmax.parent.exports"],
      kind: "note",
      effect: "note",
      label: "Export line labelled 기타 국가 from FY2024 (same concept)",
      text: "The FY2024 XBRL notes label the parent's export revenue 기타 국가 (country other than Korea) instead of 국외매출액; the FY2023 comparative is identical, so not a break.",
      source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250416000526 (separate note, revenue by region)",
    },
    {
      id: "cosmax-export-end",
      marker: "N",
      date: { from: "2025-07-01", to: "2025-09-30" },
      precision: "quarter",
      lines: ["cosmax.parent.exports"],
      kind: "note",
      effect: "note",
      label: "Export split no longer disclosed from 3Q25",
      text: "The parent's domestic/export split is absent from the Q3 2025, FY2025, Q1 2026 and H1 2026 separate notes (the H1 2026 note even re-presents H1 2025 without it); the line ends at 2Q25.",
      source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20251113000556 (separate revenue note)",
    },
    {
      id: "cosmax-artlab",
      marker: "N",
      date: { from: "2025-11-06", to: "2025-11-06" },
      precision: "day",
      lines: ["cosmax.parent.revenue"],
      kind: "note",
      effect: "note",
      label: "Artlab merged into the parent 2025-11-06 (₩78mn FY2024 revenue)",
      text: "Artlab (아트랩) merged into Cosmax Inc. on 2025-11-06; its FY2024 revenue was ₩78mn, immaterial to the parent series.",
      source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260318000694 (1-1, changes in consolidated entities)",
    },
  ],
  windows: [],
  notes: [
    "Exports' share of parent revenue is shown under the export line, year by year; quarter by quarter it was 26–32% in 2018–2021 and 19–24% in 2024–2Q25.",
  ],
  notShown: [
    "Overseas entities and the IR deck's five regions (Korea, East, West, Indonesia, Thailand) and the quarterly consolidated 국내/아시아/미국 note are local production by entity location: made and sold abroad, never compared.",
    "The Shanghai entity was restated for 2022 (2022Q4 ₩99.8bn, not ₩83.6bn), and from 1Q25 part of its sales are booked through COS HONGKONG BUSINESS — China business, not the customs Hong Kong market.",
    "The business section's group 'exports' include overseas subsidiaries' cross-border sales, so they are not exports from Korea.",
  ],
  reviewed: "2026-10-02",
  sources: [
    { what: "Parent separate revenue and revenue by region, 2016–2026", url: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260813001436", where: "H1 2026 half-year report, separate income statement (4-2) (each period's report)" },
    { what: "Parent export line restated for FY2018", url: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20200330003755", where: "FY2019 annual report, separate note (prior-year column)" },
  ],
};
