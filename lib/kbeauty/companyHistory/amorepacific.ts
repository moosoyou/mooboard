// GENERATED from the verified research by the session generator
// (scratchpad/r23-research/gen, not committed: its inputs are session scratch).
// This file is now the durable copy. Edit by hand only with a source; every
// correction a skeptic pass made is written below as an explicit, commented
// OVERRIDE, and corrections win over the first transcription.
import "server-only";
import type { BucketKey } from "../tradeCodes";
import type { CompanyHistoryRecord, HistoryAnchor, HistoryPoint } from "./types";

/**
 * Amorepacific Corp (090430.KS), ten-year revenue by region on THREE bases,
 * one per view, never overlaid or spliced:
 *
 *  · PARENT-ONLY (default) — the separate (별도) statements' revenue by
 *    region, 2014Q1–2026Q2 (Asia and Other from 2016 on the 2017 taxonomy).
 *    The parent company's own revenue, so the consolidated perimeter changes
 *    (Tata Harper, COSRX, Goutal — all subsidiaries) are not in it; its own
 *    perimeter changed three times: the Osulloc tea business was transferred
 *    out on 2019-10-01 (Korea only), Estra was merged into it on 2021-09-01
 *    (every line, as Estra and Cosvision are on the DART basis), and the
 *    Jincheon plant's green-tea production was transferred out on 2023-08-01
 *    (Korea only, as on the DART and IR bases). The basis
 *    of the split is NOT stated in any filing, and the total includes rent,
 *    services and royalties (about 2–4%) and sales to the company's own
 *    overseas subsidiaries — most of each foreign line, by the separate
 *    related-party note (84% of FY2025 North America). Verified by a skeptic
 *    re-derivation of all 292 cumulative cells (2026-10-02) and again by an
 *    independent parser on 569 cells and 220 quarters (retry, 2026-10-03),
 *    so it ships as the default basis.
 *  · DART CONSOLIDATED — the consolidated geographic note, 3Q16–3Q26 plus H1
 *    2016, H1 2022 and H1 2023 rows; basis not stated either.
 *  · IR REGIONS — the deck's Greater China / Other Asia / Americas / EMEA,
 *    1Q23–3Q26: Release 1's basis, so the Latest-period card and this view
 *    reconcile exactly.
 *
 * Not here (Reference only): IR 2015–2022 and the 2023-geography IR Asia, a
 * different allocation over the same years (the 1Q22 restated IR Asia print
 * of ₩379.2bn does not tie to FY2022 and is never used); the old DART
 * taxonomy of 2014–3Q16, the only China-only figures, which predates the
 * customs bank.
 */

const ALL: BucketKey[] = ["skincare", "functional", "makeup", "sheet_masks", "other"];
const DART = (rcpNo: string) => `https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${rcpNo}`;
const IR = "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile";

const PARENT_KOREA: HistoryPoint[] = [
  { q: "2014-Q1", krwMn: 735_517, how: "printed", source: "Q1 2014 report (review report) [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20140515000945" },
  { q: "2014-Q2", krwMn: 769_517, how: "derived", source: "H1 2014 report (review report) [cur] minus Q1 2014 report (review report) [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20140814001017", derivation: "2014-6M 1,505,034 − 2014-3M 735,517" },
  { q: "2014-Q3", krwMn: 794_478, how: "derived", source: "Q3 2014 report (review report) [cur] minus H1 2014 report (review report) [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20141114000811", derivation: "2014-9M 2,299,512 − 2014-6M 1,505,034" },
  { q: "2014-Q4", krwMn: 716_904, how: "derived", source: "FY2014 report (amended) [cur] minus Q3 2014 report (review report) [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20150527000426", derivation: "2014-12M 3,016,416 − 2014-9M 2,299,512" },
  { q: "2015-Q1", krwMn: 920_693, how: "printed", source: "Q1 2015 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20150515002443" },
  { q: "2015-Q2", krwMn: 933_330, how: "derived", source: "H1 2015 report [cur] minus Q1 2015 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20150817001545", derivation: "2015-6M 1,854,023 − 2015-3M 920,693" },
  { q: "2015-Q3", krwMn: 829_852, how: "derived", source: "Q3 2015 report [cur] minus H1 2015 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20151116001793", derivation: "2015-9M 2,683,875 − 2015-6M 1,854,023" },
  { q: "2015-Q4", krwMn: 878_175, how: "derived", source: "FY2015 report [cur] minus Q3 2015 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20160330003658", derivation: "2015-12M 3,562,050 − 2015-9M 2,683,875" },
  { q: "2016-Q1", krwMn: 1_053_272, how: "printed", source: "Q1 2016 report (amended) [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20160520000167" },
  { q: "2016-Q2", krwMn: 1_001_464, how: "derived", source: "H1 2016 report [cur] minus Q1 2016 report (amended) [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20160816001435", derivation: "2016-6M 2,054,736 − 2016-3M 1,053,272" },
  { q: "2016-Q3", krwMn: 962_965, how: "derived", source: "Q3 2016 report (amended) [cur] minus H1 2016 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20161121000391", derivation: "2016-9M 3,017,701 − 2016-6M 2,054,736" },
  { q: "2016-Q4", krwMn: 827_472, how: "derived", source: "FY2016 report [cur] minus Q3 2016 report (amended) [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20170331004188", derivation: "2016-12M 3,845,173 − 2016-9M 3,017,701" },
  { q: "2017-Q1", krwMn: 1_054_159, how: "printed", source: "Q1 2017 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20170515001535" },
  { q: "2017-Q2", krwMn: 765_348, how: "derived", source: "H1 2017 report [cur] minus Q1 2017 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20170814000880", derivation: "2017-6M 1,819,507 − 2017-3M 1,054,159" },
  { q: "2017-Q3", krwMn: 749_502, how: "derived", source: "Q3 2017 report [cur] minus H1 2017 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20171114001617", derivation: "2017-9M 2,569,009 − 2017-6M 1,819,507" },
  { q: "2017-Q4", krwMn: 629_816, how: "derived", source: "FY2017 report (amended) [cur] minus Q3 2017 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20180814001102", derivation: "2017-12M 3,198,825 − 2017-9M 2,569,009" },
  { q: "2018-Q1", krwMn: 899_860, how: "printed", source: "Q1 2018 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20180515001055" },
  { q: "2018-Q2", krwMn: 821_220, how: "derived", source: "H1 2018 report [cur] minus Q1 2018 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20180814001378", derivation: "2018-6M 1,721,080 − 2018-3M 899,860" },
  { q: "2018-Q3", krwMn: 794_639, how: "derived", source: "Q3 2018 report [cur] minus H1 2018 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20181114001027", derivation: "2018-9M 2,515,719 − 2018-6M 1,721,080" },
  { q: "2018-Q4", krwMn: 650_890, how: "derived", source: "FY2018 report [cur] minus Q3 2018 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20190401001674", derivation: "2018-12M 3,166,609 − 2018-9M 2,515,719" },
  { q: "2019-Q1", krwMn: 896_320, how: "printed", source: "Q1 2019 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20190515002217" },
  { q: "2019-Q2", krwMn: 841_637, how: "derived", source: "H1 2019 report [cur] minus Q1 2019 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20190814001167", derivation: "2019-6M 1,737,957 − 2019-3M 896,320" },
  { q: "2019-Q3", krwMn: 884_675, how: "derived", source: "Q3 2019 report [cur] minus H1 2019 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20191114001343", derivation: "2019-9M 2,622,632 − 2019-6M 1,737,957" },
  { q: "2019-Q4", krwMn: 737_337, how: "derived", source: "FY2019 report (amended) [cur] minus Q3 2019 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20200429000436", derivation: "2019-12M 3,359,969 − 2019-9M 2,622,632" },
  { q: "2020-Q1", krwMn: 705_281, how: "printed", source: "Q1 2020 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20200515001141" },
  { q: "2020-Q2", krwMn: 591_219, how: "derived", source: "H1 2020 report [cur] minus Q1 2020 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20200814001145", derivation: "2020-6M 1,296,500 − 2020-3M 705,281" },
  { q: "2020-Q3", krwMn: 613_103, how: "derived", source: "Q3 2020 report [cur] minus H1 2020 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20201116000804", derivation: "2020-9M 1,909,603 − 2020-6M 1,296,500" },
  { q: "2020-Q4", krwMn: 583_395, how: "derived", source: "FY2020 report [cur] minus Q3 2020 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20210311001368", derivation: "2020-12M 2,492,998 − 2020-9M 1,909,603" },
  { q: "2021-Q1", krwMn: 726_769, how: "printed", source: "Q1 2021 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20210517000732" },
  { q: "2021-Q2", krwMn: 658_035, how: "derived", source: "H1 2021 report (amended) [cur] minus Q1 2021 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20220316001535", derivation: "2021-6M 1,384,804 − 2021-3M 726,769" },
  { q: "2021-Q3", krwMn: 678_666, how: "derived", source: "Q3 2021 report [cur] minus H1 2021 report (amended) [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20211115000938", derivation: "2021-9M 2,063,470 − 2021-6M 1,384,804" },
  { q: "2021-Q4", krwMn: 709_320, how: "derived", source: "FY2021 report [cur] minus Q3 2021 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20220316001284", derivation: "2021-12M 2,772,790 − 2021-9M 2,063,470" },
  { q: "2022-Q1", krwMn: 649_847, how: "printed", source: "Q1 2022 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20220516001093" },
  { q: "2022-Q2", krwMn: 549_729, how: "derived", source: "H1 2022 report [cur] minus Q1 2022 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20220816001317", derivation: "2022-6M 1,199,576 − 2022-3M 649,847" },
  { q: "2022-Q3", krwMn: 539_202, how: "derived", source: "Q3 2022 report [cur] minus H1 2022 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20221114001305", derivation: "2022-9M 1,738,778 − 2022-6M 1,199,576" },
  { q: "2022-Q4", krwMn: 577_455, how: "derived", source: "FY2022 report [cur] minus Q3 2022 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20230309001368", derivation: "2022-12M 2,316,233 − 2022-9M 1,738,778" },
  { q: "2023-Q1", krwMn: 511_703, how: "printed", source: "Q1 2023 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20230515000916" },
  { q: "2023-Q2", krwMn: 518_478, how: "derived", source: "H1 2023 report [cur] minus Q1 2023 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20230814001012", derivation: "2023-6M 1,030,181 − 2023-3M 511,703" },
  { q: "2023-Q3", krwMn: 520_666, how: "derived", source: "Q3 2023 report [cur] minus H1 2023 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20231114001278", derivation: "2023-9M 1,550,847 − 2023-6M 1,030,181" },
  { q: "2023-Q4", krwMn: 514_712, how: "derived", source: "FY2023 report [cur] minus Q3 2023 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20240307000683", derivation: "2023-12M 2,065,559 − 2023-9M 1,550,847" },
  { q: "2024-Q1", krwMn: 532_098, how: "printed", source: "Q1 2024 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20240516000641" },
  { q: "2024-Q2", krwMn: 477_993, how: "derived", source: "H1 2024 report [cur] minus Q1 2024 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20240814001221", derivation: "2024-6M 1,010,091 − 2024-3M 532,098" },
  { q: "2024-Q3", krwMn: 493_423, how: "derived", source: "Q3 2024 report [cur] minus H1 2024 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20241114001162", derivation: "2024-9M 1,503,514 − 2024-6M 1,010,091" },
  { q: "2024-Q4", krwMn: 508_482, how: "derived", source: "FY2024 report [cur] minus Q3 2024 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20250317000456", derivation: "2024-12M 2,011,996 − 2024-9M 1,503,514" },
  { q: "2025-Q1", krwMn: 535_331, how: "printed", source: "Q1 2025 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20250515001484" },
  { q: "2025-Q2", krwMn: 515_282, how: "printed", source: "H1 2026 report [prior], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20260814001885" },
  { q: "2025-Q3", krwMn: 514_797, how: "derived", source: "Q3 2025 report [cur] minus H1 2025 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20251114001173", derivation: "2025-9M 1,565,410 − 2025-6M 1,050,613" },
  { q: "2025-Q4", krwMn: 545_725, how: "derived", source: "FY2025 report [cur] minus Q3 2025 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20260318001026", derivation: "2025-12M 2,111,135 − 2025-9M 1,565,410" },
  { q: "2026-Q1", krwMn: 587_959, how: "printed", source: "Q1 2026 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20260515001318" },
  { q: "2026-Q2", krwMn: 565_148, how: "printed", source: "H1 2026 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20260814001885" },
  { q: "2026-Q3", krwMn: 570_782, how: "printed", source: "3Q26 report [cur, three months], separate note 4 (revenue by region) — https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20261116001414" },
];
const PARENT_KOREA_ANCHORS: HistoryAnchor[] = [
  { label: "FY2014", krwMn: 3_016_416, sumOf: ["2014-Q1", "2014-Q2", "2014-Q3", "2014-Q4"], source: "FY2014 report (amended) [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20150527000426" },
  { label: "FY2015", krwMn: 3_562_050, sumOf: ["2015-Q1", "2015-Q2", "2015-Q3", "2015-Q4"], source: "FY2015 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20160330003658" },
  { label: "FY2016", krwMn: 3_845_173, sumOf: ["2016-Q1", "2016-Q2", "2016-Q3", "2016-Q4"], source: "FY2017 report [prior], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20180402000953" },
  { label: "FY2017", krwMn: 3_198_825, sumOf: ["2017-Q1", "2017-Q2", "2017-Q3", "2017-Q4"], source: "FY2017 report (amended) [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20180814001102" },
  { label: "FY2018", krwMn: 3_166_609, sumOf: ["2018-Q1", "2018-Q2", "2018-Q3", "2018-Q4"], source: "FY2018 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20190401001674" },
  { label: "FY2019", krwMn: 3_359_969, sumOf: ["2019-Q1", "2019-Q2", "2019-Q3", "2019-Q4"], source: "FY2019 report (amended) [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20200429000436" },
  { label: "FY2020", krwMn: 2_492_998, sumOf: ["2020-Q1", "2020-Q2", "2020-Q3", "2020-Q4"], source: "FY2020 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20210311001368" },
  { label: "FY2021", krwMn: 2_772_790, sumOf: ["2021-Q1", "2021-Q2", "2021-Q3", "2021-Q4"], source: "FY2021 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20220316001284" },
  { label: "FY2022", krwMn: 2_316_233, sumOf: ["2022-Q1", "2022-Q2", "2022-Q3", "2022-Q4"], source: "FY2022 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20230309001368" },
  { label: "FY2023", krwMn: 2_065_559, sumOf: ["2023-Q1", "2023-Q2", "2023-Q3", "2023-Q4"], source: "FY2023 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20240307000683" },
  { label: "FY2024", krwMn: 2_011_996, sumOf: ["2024-Q1", "2024-Q2", "2024-Q3", "2024-Q4"], source: "FY2024 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20250317000456" },
  { label: "FY2025", krwMn: 2_111_135, sumOf: ["2025-Q1", "2025-Q2", "2025-Q3", "2025-Q4"], source: "FY2025 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20260318001026" },
];

const PARENT_ASIA: HistoryPoint[] = [
  { q: "2016-Q1", krwMn: 86_968, how: "restated", source: "Q1 2017 report [prior], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20170515001535", note: "2016 on the 2017 taxonomy exists only as the comparative column of the 2017 reports." },
  { q: "2016-Q2", krwMn: 93_790, how: "derived", source: "H1 2017 report [prior] minus Q1 2017 report [prior], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20170814000880", derivation: "2016-6M 180,758 − 2016-3M 86,968" },
  { q: "2016-Q3", krwMn: 102_012, how: "derived", source: "Q3 2017 report [prior] minus H1 2017 report [prior], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20171114001617", derivation: "2016-9M 282,770 − 2016-6M 180,758" },
  // OVERRIDE (ap_parent skeptic, 2026-10-02): HOLD, not only caution. The FY2016 restatement in the FY2017
  // report moves about ₩40bn from Asia to Other against the 9M restatement in the Q3 2017 report, and the old
  // taxonomy shows no such move (China 48,580 / Europe 6,479 / Other 46,230 in 4Q16). No filing gives a reason.
  { q: "2016-Q4", krwMn: 61_052, how: "derived", flag: "suspect", source: "FY2017 report [prior] minus Q3 2017 report [prior], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20180402000953", derivation: "2016-12M 343,822 − 2016-9M 282,770", note: "Q4 2016 split between Asia and Other moves against the 9M restatement; the filings give no reason. Held." },
  { q: "2017-Q1", krwMn: 115_595, how: "printed", source: "Q1 2017 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20170515001535" },
  { q: "2017-Q2", krwMn: 81_304, how: "derived", source: "H1 2017 report [cur] minus Q1 2017 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20170814000880", derivation: "2017-6M 196,899 − 2017-3M 115,595" },
  { q: "2017-Q3", krwMn: 104_238, how: "derived", source: "Q3 2017 report [cur] minus H1 2017 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20171114001617", derivation: "2017-9M 301,137 − 2017-6M 196,899" },
  { q: "2017-Q4", krwMn: 84_845, how: "derived", source: "FY2017 report (amended) [cur] minus Q3 2017 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20180814001102", derivation: "2017-12M 385,982 − 2017-9M 301,137" },
  { q: "2018-Q1", krwMn: 109_554, how: "printed", source: "Q1 2018 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20180515001055" },
  { q: "2018-Q2", krwMn: 101_851, how: "derived", source: "H1 2018 report [cur] minus Q1 2018 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20180814001378", derivation: "2018-6M 211,405 − 2018-3M 109,554" },
  { q: "2018-Q3", krwMn: 107_936, how: "derived", source: "Q3 2018 report [cur] minus H1 2018 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20181114001027", derivation: "2018-9M 319,341 − 2018-6M 211,405" },
  { q: "2018-Q4", krwMn: 139_274, how: "derived", source: "FY2018 report [cur] minus Q3 2018 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20190401001674", derivation: "2018-12M 458,615 − 2018-9M 319,341" },
  { q: "2019-Q1", krwMn: 126_457, how: "printed", source: "Q1 2019 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20190515002217" },
  { q: "2019-Q2", krwMn: 136_202, how: "derived", source: "H1 2019 report [cur] minus Q1 2019 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20190814001167", derivation: "2019-6M 262,659 − 2019-3M 126,457" },
  { q: "2019-Q3", krwMn: 155_529, how: "derived", source: "Q3 2019 report [cur] minus H1 2019 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20191114001343", derivation: "2019-9M 418,188 − 2019-6M 262,659" },
  { q: "2019-Q4", krwMn: 94_834, how: "derived", source: "FY2019 report (amended) [cur] minus Q3 2019 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20200429000436", derivation: "2019-12M 513,022 − 2019-9M 418,188" },
  { q: "2020-Q1", krwMn: 127_552, how: "printed", source: "Q1 2020 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20200515001141" },
  { q: "2020-Q2", krwMn: 127_939, how: "derived", source: "H1 2020 report [cur] minus Q1 2020 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20200814001145", derivation: "2020-6M 255,491 − 2020-3M 127,552" },
  { q: "2020-Q3", krwMn: 133_040, how: "derived", source: "Q3 2020 report [cur] minus H1 2020 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20201116000804", derivation: "2020-9M 388,531 − 2020-6M 255,491" },
  { q: "2020-Q4", krwMn: 106_216, how: "derived", source: "FY2020 report [cur] minus Q3 2020 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20210311001368", derivation: "2020-12M 494,747 − 2020-9M 388,531" },
  { q: "2021-Q1", krwMn: 165_328, how: "printed", source: "Q1 2021 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20210517000732" },
  { q: "2021-Q2", krwMn: 162_363, how: "derived", source: "H1 2021 report (amended) [cur] minus Q1 2021 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20220316001535", derivation: "2021-6M 327,691 − 2021-3M 165,328" },
  { q: "2021-Q3", krwMn: 174_440, how: "derived", source: "Q3 2021 report [cur] minus H1 2021 report (amended) [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20211115000938", derivation: "2021-9M 502,131 − 2021-6M 327,691" },
  { q: "2021-Q4", krwMn: 149_105, how: "derived", source: "FY2021 report [cur] minus Q3 2021 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20220316001284", derivation: "2021-12M 651,236 − 2021-9M 502,131" },
  { q: "2022-Q1", krwMn: 126_087, how: "printed", source: "Q1 2022 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20220516001093" },
  { q: "2022-Q2", krwMn: 148_031, how: "derived", source: "H1 2022 report [cur] minus Q1 2022 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20220816001317", derivation: "2022-6M 274,118 − 2022-3M 126,087" },
  { q: "2022-Q3", krwMn: 99_278, how: "derived", source: "Q3 2022 report [cur] minus H1 2022 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20221114001305", derivation: "2022-9M 373,396 − 2022-6M 274,118" },
  { q: "2022-Q4", krwMn: 70_951, how: "derived", source: "FY2022 report [cur] minus Q3 2022 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20230309001368", derivation: "2022-12M 444,347 − 2022-9M 373,396" },
  { q: "2023-Q1", krwMn: 63_387, how: "printed", source: "Q1 2023 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20230515000916" },
  { q: "2023-Q2", krwMn: 46_795, how: "derived", source: "H1 2023 report [cur] minus Q1 2023 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20230814001012", derivation: "2023-6M 110,182 − 2023-3M 63,387" },
  { q: "2023-Q3", krwMn: 66_055, how: "derived", source: "Q3 2023 report [cur] minus H1 2023 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20231114001278", derivation: "2023-9M 176,237 − 2023-6M 110,182" },
  { q: "2023-Q4", krwMn: 51_921, how: "derived", source: "FY2023 report [cur] minus Q3 2023 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20240307000683", derivation: "2023-12M 228,158 − 2023-9M 176,237" },
  { q: "2024-Q1", krwMn: 58_497, how: "printed", source: "Q1 2024 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20240516000641" },
  { q: "2024-Q2", krwMn: 25_813, how: "derived", source: "H1 2024 report [cur] minus Q1 2024 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20240814001221", derivation: "2024-6M 84,310 − 2024-3M 58,497" },
  { q: "2024-Q3", krwMn: 37_311, how: "derived", source: "Q3 2024 report [cur] minus H1 2024 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20241114001162", derivation: "2024-9M 121,621 − 2024-6M 84,310" },
  { q: "2024-Q4", krwMn: 70_897, how: "derived", source: "FY2024 report [cur] minus Q3 2024 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20250317000456", derivation: "2024-12M 192,518 − 2024-9M 121,621" },
  { q: "2025-Q1", krwMn: 87_031, how: "printed", source: "Q1 2025 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20250515001484" },
  { q: "2025-Q2", krwMn: 63_276, how: "printed", source: "H1 2026 report [prior], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20260814001885" },
  { q: "2025-Q3", krwMn: 67_162, how: "derived", source: "Q3 2025 report [cur] minus H1 2025 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20251114001173", derivation: "2025-9M 217,469 − 2025-6M 150,307" },
  { q: "2025-Q4", krwMn: 40_913, how: "derived", source: "FY2025 report [cur] minus Q3 2025 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20260318001026", derivation: "2025-12M 258,382 − 2025-9M 217,469" },
  { q: "2026-Q1", krwMn: 47_864, how: "printed", source: "Q1 2026 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20260515001318" },
  { q: "2026-Q2", krwMn: 60_312, how: "printed", source: "H1 2026 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20260814001885" },
  { q: "2026-Q3", krwMn: 70_000, how: "printed", source: "3Q26 report [cur, three months], separate note 4 (revenue by region) — https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20261116001414" },
];
const PARENT_ASIA_ANCHORS: HistoryAnchor[] = [
  { label: "FY2016 (restated onto the 2017 taxonomy)", krwMn: 343_822, sumOf: ["2016-Q1", "2016-Q2", "2016-Q3", "2016-Q4"], source: "FY2017 report [prior], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20180402000953" },
  { label: "FY2017", krwMn: 385_982, sumOf: ["2017-Q1", "2017-Q2", "2017-Q3", "2017-Q4"], source: "FY2017 report (amended) [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20180814001102" },
  { label: "FY2018", krwMn: 458_615, sumOf: ["2018-Q1", "2018-Q2", "2018-Q3", "2018-Q4"], source: "FY2018 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20190401001674" },
  { label: "FY2019", krwMn: 513_022, sumOf: ["2019-Q1", "2019-Q2", "2019-Q3", "2019-Q4"], source: "FY2019 report (amended) [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20200429000436" },
  { label: "FY2020", krwMn: 494_747, sumOf: ["2020-Q1", "2020-Q2", "2020-Q3", "2020-Q4"], source: "FY2020 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20210311001368" },
  { label: "FY2021", krwMn: 651_236, sumOf: ["2021-Q1", "2021-Q2", "2021-Q3", "2021-Q4"], source: "FY2021 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20220316001284" },
  { label: "FY2022", krwMn: 444_347, sumOf: ["2022-Q1", "2022-Q2", "2022-Q3", "2022-Q4"], source: "FY2022 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20230309001368" },
  { label: "FY2023", krwMn: 228_158, sumOf: ["2023-Q1", "2023-Q2", "2023-Q3", "2023-Q4"], source: "FY2023 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20240307000683" },
  { label: "FY2024", krwMn: 192_518, sumOf: ["2024-Q1", "2024-Q2", "2024-Q3", "2024-Q4"], source: "FY2024 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20250317000456" },
  { label: "FY2025", krwMn: 258_382, sumOf: ["2025-Q1", "2025-Q2", "2025-Q3", "2025-Q4"], source: "FY2025 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20260318001026" },
];

const PARENT_NORTH_AMERICA: HistoryPoint[] = [
  { q: "2014-Q1", krwMn: 3_826, how: "printed", source: "Q1 2014 report (review report) [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20140515000945" },
  { q: "2014-Q2", krwMn: 4_633, how: "derived", source: "H1 2014 report (review report) [cur] minus Q1 2014 report (review report) [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20140814001017", derivation: "2014-6M 8,459 − 2014-3M 3,826" },
  { q: "2014-Q3", krwMn: 3_414, how: "derived", source: "Q3 2014 report (review report) [cur] minus H1 2014 report (review report) [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20141114000811", derivation: "2014-9M 11,873 − 2014-6M 8,459" },
  { q: "2014-Q4", krwMn: 4_324, how: "derived", source: "FY2014 report (amended) [cur] minus Q3 2014 report (review report) [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20150527000426", derivation: "2014-12M 16,197 − 2014-9M 11,873" },
  { q: "2015-Q1", krwMn: 7_723, how: "printed", source: "Q1 2015 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20150515002443" },
  { q: "2015-Q2", krwMn: 4_708, how: "derived", source: "H1 2015 report [cur] minus Q1 2015 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20150817001545", derivation: "2015-6M 12,431 − 2015-3M 7,723" },
  { q: "2015-Q3", krwMn: 1_426, how: "derived", source: "Q3 2015 report [cur] minus H1 2015 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20151116001793", derivation: "2015-9M 13,857 − 2015-6M 12,431" },
  { q: "2015-Q4", krwMn: 5_269, how: "derived", source: "FY2015 report [cur] minus Q3 2015 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20160330003658", derivation: "2015-12M 19,126 − 2015-9M 13,857" },
  { q: "2016-Q1", krwMn: 6_359, how: "printed", source: "Q1 2016 report (amended) [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20160520000167" },
  { q: "2016-Q2", krwMn: 5_442, how: "derived", source: "H1 2016 report [cur] minus Q1 2016 report (amended) [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20160816001435", derivation: "2016-6M 11,801 − 2016-3M 6,359" },
  { q: "2016-Q3", krwMn: 7_302, how: "derived", source: "Q3 2016 report (amended) [cur] minus H1 2016 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20161121000391", derivation: "2016-9M 19,103 − 2016-6M 11,801" },
  { q: "2016-Q4", krwMn: 5_569, how: "derived", source: "FY2016 report [cur] minus Q3 2016 report (amended) [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20170331004188", derivation: "2016-12M 24,672 − 2016-9M 19,103" },
  { q: "2017-Q1", krwMn: 7_626, how: "printed", source: "Q1 2017 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20170515001535" },
  { q: "2017-Q2", krwMn: 8_187, how: "derived", source: "H1 2017 report [cur] minus Q1 2017 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20170814000880", derivation: "2017-6M 15,813 − 2017-3M 7,626" },
  { q: "2017-Q3", krwMn: 7_086, how: "derived", source: "Q3 2017 report [cur] minus H1 2017 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20171114001617", derivation: "2017-9M 22,899 − 2017-6M 15,813" },
  { q: "2017-Q4", krwMn: 7_692, how: "derived", source: "FY2017 report (amended) [cur] minus Q3 2017 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20180814001102", derivation: "2017-12M 30,591 − 2017-9M 22,899" },
  { q: "2018-Q1", krwMn: 7_673, how: "printed", source: "Q1 2018 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20180515001055" },
  { q: "2018-Q2", krwMn: 7_492, how: "derived", source: "H1 2018 report [cur] minus Q1 2018 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20180814001378", derivation: "2018-6M 15,165 − 2018-3M 7,673" },
  { q: "2018-Q3", krwMn: 9_130, how: "derived", source: "Q3 2018 report [cur] minus H1 2018 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20181114001027", derivation: "2018-9M 24,295 − 2018-6M 15,165" },
  { q: "2018-Q4", krwMn: 6_676, how: "derived", source: "FY2018 report [cur] minus Q3 2018 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20190401001674", derivation: "2018-12M 30,971 − 2018-9M 24,295" },
  { q: "2019-Q1", krwMn: 7_840, how: "printed", source: "Q1 2019 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20190515002217" },
  { q: "2019-Q2", krwMn: 12_665, how: "derived", source: "H1 2019 report [cur] minus Q1 2019 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20190814001167", derivation: "2019-6M 20,505 − 2019-3M 7,840" },
  { q: "2019-Q3", krwMn: 10_787, how: "derived", source: "Q3 2019 report [cur] minus H1 2019 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20191114001343", derivation: "2019-9M 31,292 − 2019-6M 20,505" },
  // Research flag, skeptic confirmed: FY2019 North America (30,058) is below 9M 2019 (31,292) in every later
  // comparative, so the derived quarter is negative. Held, never back-filled.
  { q: "2019-Q4", krwMn: -1_234, how: "derived", flag: "suspect", source: "FY2019 report (amended) [cur] minus Q3 2019 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20200429000436", derivation: "2019-12M 30,058 − 2019-9M 31,292", note: "Negative derived quarter: FY2019 (30,058) is below 9M 2019 (31,292) in every later comparative. Held." },
  { q: "2020-Q1", krwMn: 7_811, how: "printed", source: "Q1 2020 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20200515001141" },
  { q: "2020-Q2", krwMn: 6_637, how: "derived", source: "H1 2020 report [cur] minus Q1 2020 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20200814001145", derivation: "2020-6M 14,448 − 2020-3M 7,811" },
  { q: "2020-Q3", krwMn: 4_195, how: "derived", source: "Q3 2020 report [cur] minus H1 2020 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20201116000804", derivation: "2020-9M 18,643 − 2020-6M 14,448" },
  { q: "2020-Q4", krwMn: 4_430, how: "derived", source: "FY2020 report [cur] minus Q3 2020 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20210311001368", derivation: "2020-12M 23,073 − 2020-9M 18,643" },
  { q: "2021-Q1", krwMn: 6_636, how: "printed", source: "Q1 2021 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20210517000732" },
  { q: "2021-Q2", krwMn: 13_993, how: "derived", source: "H1 2021 report (amended) [cur] minus Q1 2021 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20220316001535", derivation: "2021-6M 20,629 − 2021-3M 6,636" },
  { q: "2021-Q3", krwMn: 9_048, how: "derived", source: "Q3 2021 report [cur] minus H1 2021 report (amended) [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20211115000938", derivation: "2021-9M 29,677 − 2021-6M 20,629" },
  { q: "2021-Q4", krwMn: 15_780, how: "derived", source: "FY2021 report [cur] minus Q3 2021 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20220316001284", derivation: "2021-12M 45,457 − 2021-9M 29,677" },
  { q: "2022-Q1", krwMn: 16_865, how: "printed", source: "Q1 2022 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20220516001093" },
  { q: "2022-Q2", krwMn: 25_717, how: "derived", source: "H1 2022 report [cur] minus Q1 2022 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20220816001317", derivation: "2022-6M 42,582 − 2022-3M 16,865" },
  { q: "2022-Q3", krwMn: 12_388, how: "derived", source: "Q3 2022 report [cur] minus H1 2022 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20221114001305", derivation: "2022-9M 54,970 − 2022-6M 42,582" },
  { q: "2022-Q4", krwMn: 41_149, how: "derived", source: "FY2022 report [cur] minus Q3 2022 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20230309001368", derivation: "2022-12M 96,119 − 2022-9M 54,970" },
  { q: "2023-Q1", krwMn: 29_555, how: "printed", source: "Q1 2023 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20230515000916" },
  { q: "2023-Q2", krwMn: 31_370, how: "derived", source: "H1 2023 report [cur] minus Q1 2023 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20230814001012", derivation: "2023-6M 60,925 − 2023-3M 29,555" },
  { q: "2023-Q3", krwMn: 21_041, how: "derived", source: "Q3 2023 report [cur] minus H1 2023 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20231114001278", derivation: "2023-9M 81,966 − 2023-6M 60,925" },
  { q: "2023-Q4", krwMn: 34_241, how: "derived", source: "FY2023 report [cur] minus Q3 2023 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20240307000683", derivation: "2023-12M 116,207 − 2023-9M 81,966" },
  { q: "2024-Q1", krwMn: 36_896, how: "printed", source: "Q1 2024 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20240516000641" },
  { q: "2024-Q2", krwMn: 45_455, how: "derived", source: "H1 2024 report [cur] minus Q1 2024 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20240814001221", derivation: "2024-6M 82,351 − 2024-3M 36,896" },
  { q: "2024-Q3", krwMn: 29_445, how: "derived", source: "Q3 2024 report [cur] minus H1 2024 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20241114001162", derivation: "2024-9M 111,796 − 2024-6M 82,351" },
  { q: "2024-Q4", krwMn: 40_761, how: "derived", source: "FY2024 report [cur] minus Q3 2024 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20250317000456", derivation: "2024-12M 152,557 − 2024-9M 111,796" },
  { q: "2025-Q1", krwMn: 41_062, how: "printed", source: "Q1 2025 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20250515001484" },
  { q: "2025-Q2", krwMn: 65_042, how: "printed", source: "H1 2026 report [prior], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20260814001885" },
  { q: "2025-Q3", krwMn: 38_897, how: "derived", source: "Q3 2025 report [cur] minus H1 2025 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20251114001173", derivation: "2025-9M 145,001 − 2025-6M 106,104" },
  { q: "2025-Q4", krwMn: 56_069, how: "derived", source: "FY2025 report [cur] minus Q3 2025 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20260318001026", derivation: "2025-12M 201,070 − 2025-9M 145,001" },
  { q: "2026-Q1", krwMn: 34_179, how: "printed", source: "Q1 2026 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20260515001318" },
  { q: "2026-Q2", krwMn: 36_933, how: "printed", source: "H1 2026 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20260814001885" },
  { q: "2026-Q3", krwMn: 32_965, how: "printed", source: "3Q26 report [cur, three months], separate note 4 (revenue by region) — https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20261116001414" },
];
const PARENT_NORTH_AMERICA_ANCHORS: HistoryAnchor[] = [
  { label: "FY2014", krwMn: 16_197, sumOf: ["2014-Q1", "2014-Q2", "2014-Q3", "2014-Q4"], source: "FY2014 report (amended) [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20150527000426" },
  { label: "FY2015", krwMn: 19_126, sumOf: ["2015-Q1", "2015-Q2", "2015-Q3", "2015-Q4"], source: "FY2015 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20160330003658" },
  { label: "FY2016", krwMn: 24_672, sumOf: ["2016-Q1", "2016-Q2", "2016-Q3", "2016-Q4"], source: "FY2017 report [prior], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20180402000953" },
  { label: "FY2017", krwMn: 30_591, sumOf: ["2017-Q1", "2017-Q2", "2017-Q3", "2017-Q4"], source: "FY2017 report (amended) [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20180814001102" },
  { label: "FY2018", krwMn: 30_971, sumOf: ["2018-Q1", "2018-Q2", "2018-Q3", "2018-Q4"], source: "FY2018 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20190401001674" },
  { label: "FY2019", krwMn: 30_058, sumOf: ["2019-Q1", "2019-Q2", "2019-Q3", "2019-Q4"], source: "FY2019 report (amended) [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20200429000436" },
  { label: "FY2020", krwMn: 23_073, sumOf: ["2020-Q1", "2020-Q2", "2020-Q3", "2020-Q4"], source: "FY2020 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20210311001368" },
  { label: "FY2021", krwMn: 45_457, sumOf: ["2021-Q1", "2021-Q2", "2021-Q3", "2021-Q4"], source: "FY2021 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20220316001284" },
  { label: "FY2022", krwMn: 96_119, sumOf: ["2022-Q1", "2022-Q2", "2022-Q3", "2022-Q4"], source: "FY2022 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20230309001368" },
  { label: "FY2023", krwMn: 116_207, sumOf: ["2023-Q1", "2023-Q2", "2023-Q3", "2023-Q4"], source: "FY2023 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20240307000683" },
  { label: "FY2024", krwMn: 152_557, sumOf: ["2024-Q1", "2024-Q2", "2024-Q3", "2024-Q4"], source: "FY2024 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20250317000456" },
  { label: "FY2025", krwMn: 201_070, sumOf: ["2025-Q1", "2025-Q2", "2025-Q3", "2025-Q4"], source: "FY2025 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20260318001026" },
];

const PARENT_OTHER: HistoryPoint[] = [
  { q: "2016-Q1", krwMn: 3_308, how: "restated", source: "Q1 2017 report [prior], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20170515001535", note: "2016 on the 2017 taxonomy exists only as the comparative column of the 2017 reports." },
  { q: "2016-Q2", krwMn: 4_823, how: "derived", source: "H1 2017 report [prior] minus Q1 2017 report [prior], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20170814000880", derivation: "2016-6M 8,131 − 2016-3M 3,308" },
  { q: "2016-Q3", krwMn: 8_832, how: "derived", source: "Q3 2017 report [prior] minus H1 2017 report [prior], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20171114001617", derivation: "2016-9M 16,963 − 2016-6M 8,131" },
  // OVERRIDE (ap_parent skeptic, 2026-10-02): HOLD, not only caution. The FY2016 restatement in the FY2017
  // report moves about ₩40bn from Asia to Other against the 9M restatement in the Q3 2017 report, and the old
  // taxonomy shows no such move (China 48,580 / Europe 6,479 / Other 46,230 in 4Q16). No filing gives a reason.
  { q: "2016-Q4", krwMn: 40_237, how: "derived", flag: "suspect", source: "FY2017 report [prior] minus Q3 2017 report [prior], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20180402000953", derivation: "2016-12M 57,200 − 2016-9M 16,963", note: "Q4 2016 split between Asia and Other moves against the 9M restatement; the filings give no reason. Held." },
  { q: "2017-Q1", krwMn: 3_936, how: "printed", source: "Q1 2017 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20170515001535" },
  { q: "2017-Q2", krwMn: 2_746, how: "derived", source: "H1 2017 report [cur] minus Q1 2017 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20170814000880", derivation: "2017-6M 6,682 − 2017-3M 3,936" },
  { q: "2017-Q3", krwMn: 3_919, how: "derived", source: "Q3 2017 report [cur] minus H1 2017 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20171114001617", derivation: "2017-9M 10,601 − 2017-6M 6,682" },
  { q: "2017-Q4", krwMn: 1_544, how: "derived", source: "FY2017 report (amended) [cur] minus Q3 2017 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20180814001102", derivation: "2017-12M 12,145 − 2017-9M 10,601" },
  { q: "2018-Q1", krwMn: 1_360, how: "printed", source: "Q1 2018 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20180515001055" },
  { q: "2018-Q2", krwMn: 6_279, how: "derived", source: "H1 2018 report [cur] minus Q1 2018 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20180814001378", derivation: "2018-6M 7,639 − 2018-3M 1,360" },
  { q: "2018-Q3", krwMn: 4_623, how: "derived", source: "Q3 2018 report [cur] minus H1 2018 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20181114001027", derivation: "2018-9M 12,262 − 2018-6M 7,639" },
  { q: "2018-Q4", krwMn: 2_249, how: "derived", source: "FY2018 report [cur] minus Q3 2018 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20190401001674", derivation: "2018-12M 14,511 − 2018-9M 12,262" },
  { q: "2019-Q1", krwMn: 2_032, how: "printed", source: "Q1 2019 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20190515002217" },
  { q: "2019-Q2", krwMn: 3_174, how: "derived", source: "H1 2019 report [cur] minus Q1 2019 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20190814001167", derivation: "2019-6M 5,206 − 2019-3M 2,032" },
  { q: "2019-Q3", krwMn: 2_831, how: "derived", source: "Q3 2019 report [cur] minus H1 2019 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20191114001343", derivation: "2019-9M 8,037 − 2019-6M 5,206" },
  { q: "2019-Q4", krwMn: 2_744, how: "derived", source: "FY2019 report (amended) [cur] minus Q3 2019 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20200429000436", derivation: "2019-12M 10,781 − 2019-9M 8,037" },
  { q: "2020-Q1", krwMn: 987, how: "printed", source: "Q1 2020 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20200515001141" },
  { q: "2020-Q2", krwMn: 1_772, how: "derived", source: "H1 2020 report [cur] minus Q1 2020 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20200814001145", derivation: "2020-6M 2,759 − 2020-3M 987" },
  { q: "2020-Q3", krwMn: 2_033, how: "derived", source: "Q3 2020 report [cur] minus H1 2020 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20201116000804", derivation: "2020-9M 4,792 − 2020-6M 2,759" },
  // Release 3 data audit (2026-10-02): the only parent value not from its period's own report, on purpose — noted.
  { q: "2020-Q4", krwMn: 1_341, how: "derived", source: "FY2021 report [prior] minus Q3 2020 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20220316001284", derivation: "2020-12M 6,133 − 2020-9M 4,792", note: "The FY2020 report prints FY2020 Other at ₩6,132mn, which leaves its four regions ₩1mn short of its own total (₩3,016,951mn); the FY2021 report's comparative, ₩6,133mn, ties to the total and is used." },
  { q: "2021-Q1", krwMn: 1_116, how: "printed", source: "Q1 2021 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20210517000732" },
  { q: "2021-Q2", krwMn: 2_098, how: "derived", source: "H1 2021 report (amended) [cur] minus Q1 2021 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20220316001535", derivation: "2021-6M 3,214 − 2021-3M 1,116" },
  { q: "2021-Q3", krwMn: 645, how: "derived", source: "Q3 2021 report [cur] minus H1 2021 report (amended) [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20211115000938", derivation: "2021-9M 3,859 − 2021-6M 3,214" },
  { q: "2021-Q4", krwMn: 1_891, how: "derived", source: "FY2021 report [cur] minus Q3 2021 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20220316001284", derivation: "2021-12M 5,750 − 2021-9M 3,859" },
  { q: "2022-Q1", krwMn: 3_624, how: "printed", source: "Q1 2022 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20220516001093" },
  { q: "2022-Q2", krwMn: 4_867, how: "derived", source: "H1 2022 report [cur] minus Q1 2022 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20220816001317", derivation: "2022-6M 8,491 − 2022-3M 3,624" },
  { q: "2022-Q3", krwMn: 2_980, how: "derived", source: "Q3 2022 report [cur] minus H1 2022 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20221114001305", derivation: "2022-9M 11,471 − 2022-6M 8,491" },
  { q: "2022-Q4", krwMn: 6_292, how: "derived", source: "FY2022 report [cur] minus Q3 2022 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20230309001368", derivation: "2022-12M 17,763 − 2022-9M 11,471" },
  { q: "2023-Q1", krwMn: 2_777, how: "printed", source: "Q1 2023 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20230515000916" },
  { q: "2023-Q2", krwMn: 8_622, how: "derived", source: "H1 2023 report [cur] minus Q1 2023 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20230814001012", derivation: "2023-6M 11,399 − 2023-3M 2,777" },
  { q: "2023-Q3", krwMn: 4_710, how: "derived", source: "Q3 2023 report [cur] minus H1 2023 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20231114001278", derivation: "2023-9M 16,109 − 2023-6M 11,399" },
  { q: "2023-Q4", krwMn: 13_403, how: "derived", source: "FY2023 report [cur] minus Q3 2023 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20240307000683", derivation: "2023-12M 29,512 − 2023-9M 16,109" },
  { q: "2024-Q1", krwMn: 4_943, how: "printed", source: "Q1 2024 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20240516000641" },
  { q: "2024-Q2", krwMn: 11_678, how: "derived", source: "H1 2024 report [cur] minus Q1 2024 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20240814001221", derivation: "2024-6M 16,621 − 2024-3M 4,943" },
  { q: "2024-Q3", krwMn: 11_263, how: "derived", source: "Q3 2024 report [cur] minus H1 2024 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20241114001162", derivation: "2024-9M 27,884 − 2024-6M 16,621" },
  { q: "2024-Q4", krwMn: 28_831, how: "derived", source: "FY2024 report [cur] minus Q3 2024 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20250317000456", derivation: "2024-12M 56,715 − 2024-9M 27,884" },
  { q: "2025-Q1", krwMn: 18_949, how: "printed", source: "Q1 2025 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20250515001484" },
  { q: "2025-Q2", krwMn: 17_086, how: "printed", source: "H1 2026 report [prior], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20260814001885" },
  { q: "2025-Q3", krwMn: 17_311, how: "derived", source: "Q3 2025 report [cur] minus H1 2025 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20251114001173", derivation: "2025-9M 53,346 − 2025-6M 36,035" },
  { q: "2025-Q4", krwMn: 29_793, how: "derived", source: "FY2025 report [cur] minus Q3 2025 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20260318001026", derivation: "2025-12M 83,139 − 2025-9M 53,346" },
  { q: "2026-Q1", krwMn: 20_666, how: "printed", source: "Q1 2026 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20260515001318" },
  { q: "2026-Q2", krwMn: 19_691, how: "printed", source: "H1 2026 report [cur], separate note 4 (revenue by region) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20260814001885" },
  { q: "2026-Q3", krwMn: 20_865, how: "printed", source: "3Q26 report [cur, three months], separate note 4 (revenue by region) — https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20261116001414" },
];
const PARENT_OTHER_ANCHORS: HistoryAnchor[] = [
  { label: "FY2016 (restated onto the 2017 taxonomy)", krwMn: 57_200, sumOf: ["2016-Q1", "2016-Q2", "2016-Q3", "2016-Q4"], source: "FY2017 report [prior], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20180402000953" },
  { label: "FY2017", krwMn: 12_145, sumOf: ["2017-Q1", "2017-Q2", "2017-Q3", "2017-Q4"], source: "FY2017 report (amended) [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20180814001102" },
  { label: "FY2018", krwMn: 14_511, sumOf: ["2018-Q1", "2018-Q2", "2018-Q3", "2018-Q4"], source: "FY2018 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20190401001674" },
  { label: "FY2019", krwMn: 10_781, sumOf: ["2019-Q1", "2019-Q2", "2019-Q3", "2019-Q4"], source: "FY2019 report (amended) [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20200429000436" },
  { label: "FY2020", krwMn: 6_133, sumOf: ["2020-Q1", "2020-Q2", "2020-Q3", "2020-Q4"], source: "FY2021 report [prior], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20220316001284" },
  { label: "FY2021", krwMn: 5_750, sumOf: ["2021-Q1", "2021-Q2", "2021-Q3", "2021-Q4"], source: "FY2021 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20220316001284" },
  { label: "FY2022", krwMn: 17_763, sumOf: ["2022-Q1", "2022-Q2", "2022-Q3", "2022-Q4"], source: "FY2022 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20230309001368" },
  { label: "FY2023", krwMn: 29_512, sumOf: ["2023-Q1", "2023-Q2", "2023-Q3", "2023-Q4"], source: "FY2023 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20240307000683" },
  { label: "FY2024", krwMn: 56_715, sumOf: ["2024-Q1", "2024-Q2", "2024-Q3", "2024-Q4"], source: "FY2024 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20250317000456" },
  { label: "FY2025", krwMn: 83_139, sumOf: ["2025-Q1", "2025-Q2", "2025-Q3", "2025-Q4"], source: "FY2025 report [cur], separate note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20260318001026" },
];

const PARENT_TOTAL: HistoryPoint[] = [
  { q: "2014-Q1", krwMn: 771_393, how: "printed", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20140515000945" },
  { q: "2014-Q2", krwMn: 809_647, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20140814001017", derivation: "2014-6M 1,581,040 − 2014-3M 771,393" },
  { q: "2014-Q3", krwMn: 838_038, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20141114000811", derivation: "2014-9M 2,419,078 − 2014-6M 1,581,040" },
  { q: "2014-Q4", krwMn: 763_239, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20150527000426", derivation: "2014-12M 3,182,317 − 2014-9M 2,419,078" },
  { q: "2015-Q1", krwMn: 983_280, how: "printed", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20150515002443" },
  { q: "2015-Q2", krwMn: 966_415, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20150817001545", derivation: "2015-6M 1,949,695 − 2015-3M 983,280" },
  { q: "2015-Q3", krwMn: 873_731, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20151116001793", derivation: "2015-9M 2,823,426 − 2015-6M 1,949,695" },
  { q: "2015-Q4", krwMn: 934_533, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20160330003658", derivation: "2015-12M 3,757,959 − 2015-9M 2,823,426" },
  { q: "2016-Q1", krwMn: 1_149_907, how: "printed", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20160520000167" },
  { q: "2016-Q2", krwMn: 1_105_519, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20160816001435", derivation: "2016-6M 2,255,426 − 2016-3M 1,149,907" },
  { q: "2016-Q3", krwMn: 1_081_111, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20161121000391", derivation: "2016-9M 3,336,537 − 2016-6M 2,255,426" },
  { q: "2016-Q4", krwMn: 934_330, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20170331004188", derivation: "2016-12M 4,270,867 − 2016-9M 3,336,537" },
  { q: "2017-Q1", krwMn: 1_181_316, how: "printed", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20170515001535" },
  { q: "2017-Q2", krwMn: 857_585, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20170814000880", derivation: "2017-6M 2,038,901 − 2017-3M 1,181,316" },
  { q: "2017-Q3", krwMn: 864_745, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20171114001617", derivation: "2017-9M 2,903,646 − 2017-6M 2,038,901" },
  { q: "2017-Q4", krwMn: 723_897, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20180814001102", derivation: "2017-12M 3,627,543 − 2017-9M 2,903,646" },
  { q: "2018-Q1", krwMn: 1_018_447, how: "printed", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20180515001055" },
  { q: "2018-Q2", krwMn: 936_842, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20180814001378", derivation: "2018-6M 1,955,289 − 2018-3M 1,018,447" },
  { q: "2018-Q3", krwMn: 916_328, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20181114001027", derivation: "2018-9M 2,871,617 − 2018-6M 1,955,289" },
  { q: "2018-Q4", krwMn: 799_088, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20190401001674", derivation: "2018-12M 3,670,705 − 2018-9M 2,871,617" },
  { q: "2019-Q1", krwMn: 1_032_649, how: "printed", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20190515002217" },
  { q: "2019-Q2", krwMn: 993_678, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20190814001167", derivation: "2019-6M 2,026,327 − 2019-3M 1,032,649" },
  { q: "2019-Q3", krwMn: 1_053_822, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20191114001343", derivation: "2019-9M 3,080,149 − 2019-6M 2,026,327" },
  { q: "2019-Q4", krwMn: 833_681, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20200429000436", derivation: "2019-12M 3,913,830 − 2019-9M 3,080,149" },
  { q: "2020-Q1", krwMn: 841_631, how: "printed", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20200515001141" },
  { q: "2020-Q2", krwMn: 727_567, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20200814001145", derivation: "2020-6M 1,569,198 − 2020-3M 841,631" },
  { q: "2020-Q3", krwMn: 752_371, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20201116000804", derivation: "2020-9M 2,321,569 − 2020-6M 1,569,198" },
  { q: "2020-Q4", krwMn: 695_382, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20210311001368", derivation: "2020-12M 3,016,951 − 2020-9M 2,321,569" },
  { q: "2021-Q1", krwMn: 899_849, how: "printed", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20210517000732" },
  { q: "2021-Q2", krwMn: 836_489, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20220316001535", derivation: "2021-6M 1,736,338 − 2021-3M 899,849" },
  { q: "2021-Q3", krwMn: 862_799, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20211115000938", derivation: "2021-9M 2,599,137 − 2021-6M 1,736,338" },
  { q: "2021-Q4", krwMn: 876_096, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20220316001284", derivation: "2021-12M 3,475,233 − 2021-9M 2,599,137" },
  { q: "2022-Q1", krwMn: 796_423, how: "printed", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20220516001093" },
  { q: "2022-Q2", krwMn: 728_344, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20220816001317", derivation: "2022-6M 1,524,767 − 2022-3M 796,423" },
  { q: "2022-Q3", krwMn: 653_848, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20221114001305", derivation: "2022-9M 2,178,615 − 2022-6M 1,524,767" },
  { q: "2022-Q4", krwMn: 695_847, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20230309001368", derivation: "2022-12M 2,874,462 − 2022-9M 2,178,615" },
  { q: "2023-Q1", krwMn: 607_422, how: "printed", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20230515000916" },
  { q: "2023-Q2", krwMn: 605_265, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20230814001012", derivation: "2023-6M 1,212,687 − 2023-3M 607,422" },
  { q: "2023-Q3", krwMn: 612_472, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20231114001278", derivation: "2023-9M 1,825,159 − 2023-6M 1,212,687" },
  { q: "2023-Q4", krwMn: 614_277, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20240307000683", derivation: "2023-12M 2,439,436 − 2023-9M 1,825,159" },
  { q: "2024-Q1", krwMn: 632_434, how: "printed", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20240516000641" },
  { q: "2024-Q2", krwMn: 560_939, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20240814001221", derivation: "2024-6M 1,193,373 − 2024-3M 632,434" },
  { q: "2024-Q3", krwMn: 571_442, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20241114001162", derivation: "2024-9M 1,764,815 − 2024-6M 1,193,373" },
  { q: "2024-Q4", krwMn: 648_971, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20250317000456", derivation: "2024-12M 2,413,786 − 2024-9M 1,764,815" },
  { q: "2025-Q1", krwMn: 682_373, how: "printed", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20250515001484" },
  { q: "2025-Q2", krwMn: 660_686, how: "printed", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20260814001885" },
  { q: "2025-Q3", krwMn: 638_167, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20251114001173", derivation: "2025-9M 1,981,226 − 2025-6M 1,343,059" },
  { q: "2025-Q4", krwMn: 672_500, how: "derived", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20260318001026", derivation: "2025-12M 2,653,726 − 2025-9M 1,981,226" },
  { q: "2026-Q1", krwMn: 690_668, how: "printed", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20260515001318" },
  { q: "2026-Q2", krwMn: 682_084, how: "printed", source: "Total row of the same table (= separate income statement revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20260814001885" },
  { q: "2026-Q3", krwMn: 694_612, how: "printed", source: "Total row of the same table (= separate income statement revenue) — https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20261116001414" },
];

const DART_KOREA: HistoryPoint[] = [
  { q: "2016-H1", krwMn: 2_054_736, how: "restated", flag: "half", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20170814000951 note4 [prior, restated 2016]", note: "Half-year, as restated in the H1 2017 report (2017 taxonomy)" },
  { q: "2016-Q1", krwMn: null, how: "not_disclosed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20170515003521 note4 [prior]" },
  { q: "2016-Q2", krwMn: null, how: "not_disclosed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20170814000951 note4 [prior]" },
  { q: "2016-Q3", krwMn: 995_005, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20171114001672 note4 [prior, restated 2016] minus rcpNo 20170814000951 [prior, restated 2016]", derivation: "derived 9M−H1; 2016 as restated in the 2017 reports" },
  { q: "2016-Q4", krwMn: 795_651, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814001068 note4 [prior, restated 2016] minus rcpNo 20171114001672 [prior, restated 2016]", derivation: "derived FY−9M; 2016 as restated in the 2017 reports" },
  { q: "2017-Q1", krwMn: 1_054_265, how: "restated", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180515000965 note4 [prior, restated 1Q17]", note: "Q1 3M as restated in the Q1 2018 report (as filed: 1,105,302)" },
  { q: "2017-Q2", krwMn: 765_556, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20170814000951 note4 [cur] minus rcpNo 20180515000965 [prior, restated 1Q17]", derivation: "derived H1−1Q (restated 1Q17)" },
  { q: "2017-Q3", krwMn: 784_448, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20171114001672 note4 [cur] minus rcpNo 20170814000951 [cur]", derivation: "derived 9M−H1" },
  { q: "2017-Q4", krwMn: 595_272, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814001068 note4 [cur] minus rcpNo 20171114001672 [cur]", derivation: "derived FY−9M" },
  { q: "2018-Q1", krwMn: 900_104, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180515000965 note4 [cur]" },
  { q: "2018-Q2", krwMn: 821_521, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814001339 note4 [cur] minus rcpNo 20180515000965 [cur]", derivation: "derived H1−1Q" },
  { q: "2018-Q3", krwMn: 794_685, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20181114001097 note4 [cur] minus rcpNo 20180814001339 [cur]", derivation: "derived 9M−H1" },
  { q: "2018-Q4", krwMn: 650_959, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190401002349 note4 [cur] minus rcpNo 20181114001097 [cur]", derivation: "derived FY−9M" },
  { q: "2019-Q1", krwMn: 896_381, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190515002086 note4 [cur]" },
  { q: "2019-Q2", krwMn: 841_704, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190814001077 note4 [cur] minus rcpNo 20190515002086 [cur]", derivation: "derived H1−1Q" },
  { q: "2019-Q3", krwMn: 884_793, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20191114001226 note4 [cur] minus rcpNo 20190814001077 [cur]", derivation: "derived 9M−H1" },
  { q: "2019-Q4", krwMn: 737_514, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20200429000691 note4 [cur] minus rcpNo 20191114001226 [cur]", derivation: "derived FY−9M" },
  { q: "2020-Q1", krwMn: 705_528, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20200515001150 note4 [cur]" },
  { q: "2020-Q2", krwMn: 591_485, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20200814000970 note4 [cur] minus rcpNo 20200515001150 [cur]", derivation: "derived H1−1Q" },
  { q: "2020-Q3", krwMn: 613_355, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20201116000698 note4 [cur] minus rcpNo 20200814000970 [cur]", derivation: "derived 9M−H1" },
  { q: "2020-Q4", krwMn: 583_800, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210311000870 note4 [cur] minus rcpNo 20201116000698 [cur]", derivation: "derived FY−9M" },
  { q: "2021-Q1", krwMn: 727_188, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210517000680 note4 [cur]" },
  { q: "2021-Q2", krwMn: 658_831, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220316000922 note4 [cur] minus rcpNo 20210517000680 [cur]", derivation: "derived H1−1Q" },
  { q: "2021-Q3", krwMn: 687_358, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20211115000817 note4 [cur] minus rcpNo 20220316000922 [cur]", derivation: "derived 9M−H1" },
  { q: "2021-Q4", krwMn: 738_019, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220316000772 note4 [cur] minus rcpNo 20211115000817 [cur]", derivation: "derived FY−9M" },
  { q: "2022-H1", krwMn: 1_255_807, how: "printed", flag: "half", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220816001187 note 4 [cur, cumulative 6M]", note: "H1 2022 as filed (equals 1Q22 + 2Q22)." },
  { q: "2022-Q1", krwMn: 673_165, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220516001117 note4 [cur]" },
  { q: "2022-Q2", krwMn: 582_642, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220816001187 note4 [cur] minus rcpNo 20220516001117 [cur]", derivation: "derived H1−1Q" },
  { q: "2022-Q3", krwMn: 565_748, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20221114001205 note4 [cur] minus rcpNo 20220816001187 [cur]", derivation: "derived 9M−H1" },
  { q: "2022-Q4", krwMn: 603_098, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230309000802 note4 [cur] minus rcpNo 20221114001205 [cur]", derivation: "derived FY−9M" },
  { q: "2023-H1", krwMn: 1_084_283, how: "restated", flag: "half", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240814002094 note 4 [prior, restated H1 2023]", note: "H1 2023 as restated in the H1 2024 report (as filed in the H1 2023 report: 1,114,840)." },
  // Research: the H1/9M 2023 interim geography was restated in the 2024 interims but 1Q23 was never
  // re-presented, so 1Q23 and 2Q23 mix allocation bases. Held; H1 2023 is compared as a half.
  { q: "2023-Q1", krwMn: 531_320, how: "printed", flag: "not_separable", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230515000993 note4 [cur]", note: "Q1 3M, as filed; never re-presented although H1/9M 2023 were later restated" },
  // Research: the H1/9M 2023 interim geography was restated in the 2024 interims but 1Q23 was never
  // re-presented, so 1Q23 and 2Q23 mix allocation bases. Held; H1 2023 is compared as a half.
  { q: "2023-Q2", krwMn: 552_963, how: "derived", flag: "not_separable", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240814002094 note4 [prior, restated H1 2023] minus rcpNo 20230515000993 [cur]", derivation: "derived restated H1 2023 − as-filed 1Q23; mixes allocation bases, use H1 2023 as a half" },
  { q: "2023-Q3", krwMn: 554_328, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20241114001073 note4 [prior, restated 9M 2023] minus rcpNo 20240814002094 [prior, restated H1 2023]", derivation: "derived 9M−H1, both as restated in 2024 reports" },
  { q: "2023-Q4", krwMn: 549_723, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240307000545 note4 [cur] minus rcpNo 20241114001073 [prior, restated 9M 2023]", derivation: "derived FY−9M (restated 9M)" },
  { q: "2024-Q1", krwMn: 549_910, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240516000601 note4 [cur]" },
  { q: "2024-Q2", krwMn: 519_021, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240814002094 note4 [cur] minus rcpNo 20240516000601 [cur]", derivation: "derived H1−1Q" },
  { q: "2024-Q3", krwMn: 532_478, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20241114001073 note4 [cur] minus rcpNo 20240814002094 [cur]", derivation: "derived 9M−H1" },
  { q: "2024-Q4", krwMn: 547_734, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250317000429 note4 [cur] minus rcpNo 20241114001073 [cur]", derivation: "derived FY−9M" },
  { q: "2025-Q1", krwMn: 551_616, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250515001510 note4 [cur]" },
  { q: "2025-Q2", krwMn: 559_296, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814001993 note4 [cur] minus rcpNo 20250515001510 [cur]", derivation: "derived H1−1Q (also printed as 3M in H1 2026 report)" },
  { q: "2025-Q3", krwMn: 560_662, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20251114001075 note4 [cur] minus rcpNo 20250814001993 [cur]", derivation: "derived 9M−H1" },
  { q: "2025-Q4", krwMn: 592_921, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260318000785 note4 [cur] minus rcpNo 20251114001075 [cur]", derivation: "derived FY−9M" },
  { q: "2026-Q1", krwMn: 607_662, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260515001182 note4 [cur]" },
  { q: "2026-Q2", krwMn: 589_340, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002449 note4 [current 3M]" },
  { q: "2026-Q3", krwMn: 594_762, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20261116001414 note4 [current 3M]" },
];
const DART_KOREA_ANCHORS: HistoryAnchor[] = [
  { label: "FY2016 (restated)", krwMn: 3_845_392, sumOf: ["2016-H1", "2016-Q3", "2016-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814001068 note 4 [prior, restated 2016]" },
  { label: "FY2023", krwMn: 2_188_334, sumOf: ["2023-Q1", "2023-Q2", "2023-Q3", "2023-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240307000545 note 4 [cur]" },
  { label: "9M 2024", krwMn: 1_601_409, sumOf: ["2024-Q1", "2024-Q2", "2024-Q3"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20251114001075 note 4 [prior]" },
  { label: "FY2024", krwMn: 2_149_143, sumOf: ["2024-Q1", "2024-Q2", "2024-Q3", "2024-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260318000785 note 4 [prior]" },
];

const DART_ASIA: HistoryPoint[] = [
  { q: "2016-H1", krwMn: 814_116, how: "restated", flag: "half", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20170814000951 note4 [prior, restated 2016]", note: "Half-year, as restated in the H1 2017 report (2017 taxonomy)" },
  { q: "2016-Q1", krwMn: null, how: "not_disclosed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20170515003521 note4 [prior]" },
  { q: "2016-Q2", krwMn: null, how: "not_disclosed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20170814000951 note4 [prior]" },
  { q: "2016-Q3", krwMn: 369_426, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20171114001672 note4 [prior, restated 2016] minus rcpNo 20170814000951 [prior, restated 2016]", derivation: "derived 9M−H1; 2016 as restated in the 2017 reports" },
  { q: "2016-Q4", krwMn: 452_623, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814001068 note4 [prior, restated 2016] minus rcpNo 20171114001672 [prior, restated 2016]", derivation: "derived FY−9M; 2016 as restated in the 2017 reports" },
  { q: "2017-Q1", krwMn: 484_786, how: "restated", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180515000965 note4 [prior, restated 1Q17]", note: "Q1 3M as restated in the Q1 2018 report (as filed: 438,733)" },
  { q: "2017-Q2", krwMn: 421_006, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20170814000951 note4 [cur] minus rcpNo 20180515000965 [prior, restated 1Q17]", derivation: "derived H1−1Q (restated 1Q17)" },
  { q: "2017-Q3", krwMn: 403_500, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20171114001672 note4 [cur] minus rcpNo 20170814000951 [cur]", derivation: "derived 9M−H1" },
  { q: "2017-Q4", krwMn: 523_444, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814001068 note4 [cur] minus rcpNo 20171114001672 [cur]", derivation: "derived FY−9M" },
  { q: "2018-Q1", krwMn: 509_804, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180515000965 note4 [cur]" },
  { q: "2018-Q2", krwMn: 494_557, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814001339 note4 [cur] minus rcpNo 20180515000965 [cur]", derivation: "derived H1−1Q" },
  { q: "2018-Q3", krwMn: 453_572, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20181114001097 note4 [cur] minus rcpNo 20180814001339 [cur]", derivation: "derived 9M−H1" },
  { q: "2018-Q4", krwMn: 545_789, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190401002349 note4 [cur] minus rcpNo 20181114001097 [cur]", derivation: "derived FY−9M" },
  { q: "2019-Q1", krwMn: 529_333, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190515002086 note4 [cur]" },
  { q: "2019-Q2", krwMn: 521_403, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190814001077 note4 [cur] minus rcpNo 20190515002086 [cur]", derivation: "derived H1−1Q" },
  { q: "2019-Q3", krwMn: 479_818, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20191114001226 note4 [cur] minus rcpNo 20190814001077 [cur]", derivation: "derived 9M−H1" },
  { q: "2019-Q4", krwMn: 561_454, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20200429000691 note4 [cur] minus rcpNo 20191114001226 [cur]", derivation: "derived FY−9M" },
  { q: "2020-Q1", krwMn: 394_818, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20200515001150 note4 [cur]" },
  { q: "2020-Q2", krwMn: 444_573, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20200814000970 note4 [cur] minus rcpNo 20200515001150 [cur]", derivation: "derived H1−1Q" },
  { q: "2020-Q3", krwMn: 444_230, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20201116000698 note4 [cur] minus rcpNo 20200814000970 [cur]", derivation: "derived 9M−H1" },
  { q: "2020-Q4", krwMn: 548_144, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210311000870 note4 [cur] minus rcpNo 20201116000698 [cur]", derivation: "derived FY−9M" },
  { q: "2021-Q1", krwMn: 495_928, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210517000680 note4 [cur]" },
  { q: "2021-Q2", krwMn: 486_529, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220316000922 note4 [cur] minus rcpNo 20210517000680 [cur]", derivation: "derived H1−1Q" },
  { q: "2021-Q3", krwMn: 386_958, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20211115000817 note4 [cur] minus rcpNo 20220316000922 [cur]", derivation: "derived 9M−H1" },
  { q: "2021-Q4", krwMn: 543_666, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220316000772 note4 [cur] minus rcpNo 20211115000817 [cur]", derivation: "derived FY−9M" },
  { q: "2022-H1", krwMn: 760_586, how: "printed", flag: "half", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220816001187 note 4 [cur, cumulative 6M]", note: "H1 2022 as filed (equals 1Q22 + 2Q22)." },
  { q: "2022-Q1", krwMn: 445_463, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220516001117 note4 [cur]" },
  { q: "2022-Q2", krwMn: 315_123, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220816001187 note4 [cur] minus rcpNo 20220516001117 [cur]", derivation: "derived H1−1Q" },
  { q: "2022-Q3", krwMn: 303_380, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20221114001205 note4 [cur] minus rcpNo 20220816001187 [cur]", derivation: "derived 9M−H1" },
  { q: "2022-Q4", krwMn: 412_551, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230309000802 note4 [cur] minus rcpNo 20221114001205 [cur]", derivation: "derived FY−9M" },
  { q: "2023-H1", krwMn: 599_769, how: "restated", flag: "half", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240814002094 note 4 [prior, restated H1 2023]", note: "H1 2023 as restated in the H1 2024 report (as filed in the H1 2023 report: 554,154)." },
  // Research: the H1/9M 2023 interim geography was restated in the 2024 interims but 1Q23 was never
  // re-presented, so 1Q23 and 2Q23 mix allocation bases. Held; H1 2023 is compared as a half.
  { q: "2023-Q1", krwMn: 289_061, how: "printed", flag: "not_separable", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230515000993 note4 [cur]", note: "Q1 3M, as filed; never re-presented although H1/9M 2023 were later restated" },
  // Research: the H1/9M 2023 interim geography was restated in the 2024 interims but 1Q23 was never
  // re-presented, so 1Q23 and 2Q23 mix allocation bases. Held; H1 2023 is compared as a half.
  { q: "2023-Q2", krwMn: 310_708, how: "derived", flag: "not_separable", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240814002094 note4 [prior, restated H1 2023] minus rcpNo 20230515000993 [cur]", derivation: "derived restated H1 2023 − as-filed 1Q23; mixes allocation bases, use H1 2023 as a half" },
  { q: "2023-Q3", krwMn: 245_297, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20241114001073 note4 [prior, restated 9M 2023] minus rcpNo 20240814002094 [prior, restated H1 2023]", derivation: "derived 9M−H1, both as restated in 2024 reports" },
  { q: "2023-Q4", krwMn: 275_052, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240307000545 note4 [cur] minus rcpNo 20241114001073 [prior, restated 9M 2023]", derivation: "derived FY−9M (restated 9M)" },
  { q: "2024-Q1", krwMn: 232_961, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240516000601 note4 [cur]" },
  { q: "2024-Q2", krwMn: 244_507, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240814002094 note4 [cur] minus rcpNo 20240516000601 [cur]", derivation: "derived H1−1Q; COSRX consolidated from 30 Apr 2024" },
  { q: "2024-Q3", krwMn: 244_787, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20241114001073 note4 [cur] minus rcpNo 20240814002094 [cur]", derivation: "derived 9M−H1" },
  { q: "2024-Q4", krwMn: 309_772, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250317000429 note4 [cur] minus rcpNo 20241114001073 [cur]", derivation: "derived FY−9M" },
  { q: "2025-Q1", krwMn: 273_460, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250515001510 note4 [cur]" },
  { q: "2025-Q2", krwMn: 265_005, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814001993 note4 [cur] minus rcpNo 20250515001510 [cur]", derivation: "derived H1−1Q (also printed as 3M in H1 2026 report)" },
  { q: "2025-Q3", krwMn: 244_062, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20251114001075 note4 [cur] minus rcpNo 20250814001993 [cur]", derivation: "derived 9M−H1" },
  { q: "2025-Q4", krwMn: 301_377, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260318000785 note4 [cur] minus rcpNo 20251114001075 [cur]", derivation: "derived FY−9M" },
  { q: "2026-Q1", krwMn: 268_730, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260515001182 note4 [cur]" },
  { q: "2026-Q2", krwMn: 283_301, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002449 note4 [current 3M]" },
  { q: "2026-Q3", krwMn: 266_657, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20261116001414 note4 [current 3M]" },
];
const DART_ASIA_ANCHORS: HistoryAnchor[] = [
  { label: "FY2016 (restated)", krwMn: 1_636_165, sumOf: ["2016-H1", "2016-Q3", "2016-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814001068 note 4 [prior, restated 2016]" },
  { label: "FY2023", krwMn: 1_120_118, sumOf: ["2023-Q1", "2023-Q2", "2023-Q3", "2023-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240307000545 note 4 [cur]" },
  { label: "9M 2024", krwMn: 722_255, sumOf: ["2024-Q1", "2024-Q2", "2024-Q3"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20251114001075 note 4 [prior]" },
  { label: "FY2024", krwMn: 1_032_027, sumOf: ["2024-Q1", "2024-Q2", "2024-Q3", "2024-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260318000785 note 4 [prior]" },
];

const DART_NORTH_AMERICA: HistoryPoint[] = [
  { q: "2016-H1", krwMn: 27_055, how: "restated", flag: "half", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20170814000951 note4 [prior, restated 2016]", note: "Half-year, as restated in the H1 2017 report (2017 taxonomy)" },
  { q: "2016-Q1", krwMn: null, how: "not_disclosed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20170515003521 note4 [prior]" },
  { q: "2016-Q2", krwMn: null, how: "not_disclosed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20170814000951 note4 [prior]" },
  { q: "2016-Q3", krwMn: 15_884, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20171114001672 note4 [prior, restated 2016] minus rcpNo 20170814000951 [prior, restated 2016]", derivation: "derived 9M−H1; 2016 as restated in the 2017 reports" },
  { q: "2016-Q4", krwMn: 10_899, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814001068 note4 [prior, restated 2016] minus rcpNo 20171114001672 [prior, restated 2016]", derivation: "derived FY−9M; 2016 as restated in the 2017 reports" },
  { q: "2017-Q1", krwMn: 13_105, how: "restated", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180515000965 note4 [prior, restated 1Q17]", note: "Q1 3M as restated in the Q1 2018 report (as filed: 11,716)" },
  { q: "2017-Q2", krwMn: 12_942, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20170814000951 note4 [cur] minus rcpNo 20180515000965 [prior, restated 1Q17]", derivation: "derived H1−1Q (restated 1Q17)" },
  { q: "2017-Q3", krwMn: 14_418, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20171114001672 note4 [cur] minus rcpNo 20170814000951 [cur]", derivation: "derived 9M−H1" },
  { q: "2017-Q4", krwMn: 16_598, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814001068 note4 [cur] minus rcpNo 20171114001672 [cur]", derivation: "derived FY−9M" },
  { q: "2018-Q1", krwMn: 15_885, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180515000965 note4 [cur]" },
  { q: "2018-Q2", krwMn: 16_206, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814001339 note4 [cur] minus rcpNo 20180515000965 [cur]", derivation: "derived H1−1Q" },
  { q: "2018-Q3", krwMn: 20_727, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20181114001097 note4 [cur] minus rcpNo 20180814001339 [cur]", derivation: "derived 9M−H1" },
  { q: "2018-Q4", krwMn: 19_112, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190401002349 note4 [cur] minus rcpNo 20181114001097 [cur]", derivation: "derived FY−9M" },
  { q: "2019-Q1", krwMn: 18_295, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190515002086 note4 [cur]" },
  { q: "2019-Q2", krwMn: 22_009, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190814001077 note4 [cur] minus rcpNo 20190515002086 [cur]", derivation: "derived H1−1Q" },
  { q: "2019-Q3", krwMn: 28_738, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20191114001226 note4 [cur] minus rcpNo 20190814001077 [cur]", derivation: "derived 9M−H1" },
  { q: "2019-Q4", krwMn: 24_528, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20200429000691 note4 [cur] minus rcpNo 20191114001226 [cur]", derivation: "derived FY−9M" },
  { q: "2020-Q1", krwMn: 22_885, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20200515001150 note4 [cur]" },
  { q: "2020-Q2", krwMn: 13_628, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20200814000970 note4 [cur] minus rcpNo 20200515001150 [cur]", derivation: "derived H1−1Q" },
  { q: "2020-Q3", krwMn: 23_961, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20201116000698 note4 [cur] minus rcpNo 20200814000970 [cur]", derivation: "derived 9M−H1" },
  { q: "2020-Q4", krwMn: 15_564, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210311000870 note4 [cur] minus rcpNo 20201116000698 [cur]", derivation: "derived FY−9M" },
  { q: "2021-Q1", krwMn: 21_181, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210517000680 note4 [cur]" },
  { q: "2021-Q2", krwMn: 22_345, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220316000922 note4 [cur] minus rcpNo 20210517000680 [cur]", derivation: "derived H1−1Q" },
  { q: "2021-Q3", krwMn: 27_757, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20211115000817 note4 [cur] minus rcpNo 20220316000922 [cur]", derivation: "derived 9M−H1" },
  { q: "2021-Q4", krwMn: 30_517, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220316000772 note4 [cur] minus rcpNo 20211115000817 [cur]", derivation: "derived FY−9M" },
  { q: "2022-H1", krwMn: 73_448, how: "printed", flag: "half", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220816001187 note 4 [cur, cumulative 6M]", note: "H1 2022 as filed (equals 1Q22 + 2Q22)." },
  { q: "2022-Q1", krwMn: 36_254, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220516001117 note4 [cur]" },
  { q: "2022-Q2", krwMn: 37_194, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220816001187 note4 [cur] minus rcpNo 20220516001117 [cur]", derivation: "derived H1−1Q" },
  { q: "2022-Q3", krwMn: 53_442, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20221114001205 note4 [cur] minus rcpNo 20220816001187 [cur]", derivation: "derived 9M−H1" },
  { q: "2022-Q4", krwMn: 56_391, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230309000802 note4 [cur] minus rcpNo 20221114001205 [cur]", derivation: "derived FY−9M; Tata Harper acquired in 2022" },
  { q: "2023-H1", krwMn: 142_089, how: "restated", flag: "half", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240814002094 note 4 [prior, restated H1 2023]", note: "H1 2023 as restated in the H1 2024 report (as filed in the H1 2023 report: 157,147)." },
  // Research: the H1/9M 2023 interim geography was restated in the 2024 interims but 1Q23 was never
  // re-presented, so 1Q23 and 2Q23 mix allocation bases. Held; H1 2023 is compared as a half.
  { q: "2023-Q1", krwMn: 77_703, how: "printed", flag: "not_separable", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230515000993 note4 [cur]", note: "Q1 3M, as filed; never re-presented although H1/9M 2023 were later restated" },
  // Research: the H1/9M 2023 interim geography was restated in the 2024 interims but 1Q23 was never
  // re-presented, so 1Q23 and 2Q23 mix allocation bases. Held; H1 2023 is compared as a half.
  { q: "2023-Q2", krwMn: 64_386, how: "derived", flag: "not_separable", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240814002094 note4 [prior, restated H1 2023] minus rcpNo 20230515000993 [cur]", derivation: "derived restated H1 2023 − as-filed 1Q23; mixes allocation bases, use H1 2023 as a half" },
  { q: "2023-Q3", krwMn: 72_757, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20241114001073 note4 [prior, restated 9M 2023] minus rcpNo 20240814002094 [prior, restated H1 2023]", derivation: "derived 9M−H1, both as restated in 2024 reports" },
  { q: "2023-Q4", krwMn: 82_865, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240307000545 note4 [cur] minus rcpNo 20241114001073 [prior, restated 9M 2023]", derivation: "derived FY−9M (restated 9M)" },
  { q: "2024-Q1", krwMn: 106_432, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240516000601 note4 [cur]" },
  { q: "2024-Q2", krwMn: 103_461, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240814002094 note4 [cur] minus rcpNo 20240516000601 [cur]", derivation: "derived H1−1Q; COSRX consolidated from 30 Apr 2024" },
  { q: "2024-Q3", krwMn: 144_675, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20241114001073 note4 [cur] minus rcpNo 20240814002094 [cur]", derivation: "derived 9M−H1" },
  { q: "2024-Q4", krwMn: 170_988, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250317000429 note4 [cur] minus rcpNo 20241114001073 [cur]", derivation: "derived FY−9M" },
  { q: "2025-Q1", krwMn: 173_595, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250515001510 note4 [cur]" },
  { q: "2025-Q2", krwMn: 130_655, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814001993 note4 [cur] minus rcpNo 20250515001510 [cur]", derivation: "derived H1−1Q (also printed as 3M in H1 2026 report)" },
  { q: "2025-Q3", krwMn: 150_380, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20251114001075 note4 [cur] minus rcpNo 20250814001993 [cur]", derivation: "derived 9M−H1" },
  { q: "2025-Q4", krwMn: 186_115, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260318000785 note4 [cur] minus rcpNo 20251114001075 [cur]", derivation: "derived FY−9M" },
  { q: "2026-Q1", krwMn: 179_958, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260515001182 note4 [cur]" },
  { q: "2026-Q2", krwMn: 214_937, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002449 note4 [current 3M]" },
  { q: "2026-Q3", krwMn: 186_840, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20261116001414 note4 [current 3M]" },
];
const DART_NORTH_AMERICA_ANCHORS: HistoryAnchor[] = [
  { label: "FY2016 (restated)", krwMn: 53_838, sumOf: ["2016-H1", "2016-Q3", "2016-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814001068 note 4 [prior, restated 2016]" },
  { label: "FY2023", krwMn: 297_711, sumOf: ["2023-Q1", "2023-Q2", "2023-Q3", "2023-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240307000545 note 4 [cur]" },
  { label: "9M 2024", krwMn: 354_568, sumOf: ["2024-Q1", "2024-Q2", "2024-Q3"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20251114001075 note 4 [prior]" },
  { label: "FY2024", krwMn: 525_556, sumOf: ["2024-Q1", "2024-Q2", "2024-Q3", "2024-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260318000785 note 4 [prior]" },
  { label: "FY2025", krwMn: 640_745, sumOf: ["2025-Q1", "2025-Q2", "2025-Q3", "2025-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260318000785 note 4 [cur]" },
];

const DART_OTHER: HistoryPoint[] = [
  { q: "2016-H1", krwMn: 32_581, how: "restated", flag: "half", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20170814000951 note4 [prior, restated 2016]", note: "Half-year, as restated in the H1 2017 report (2017 taxonomy)" },
  { q: "2016-Q1", krwMn: null, how: "not_disclosed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20170515003521 note4 [prior]" },
  { q: "2016-Q2", krwMn: null, how: "not_disclosed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20170814000951 note4 [prior]" },
  { q: "2016-Q3", krwMn: 20_606, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20171114001672 note4 [prior, restated 2016] minus rcpNo 20170814000951 [prior, restated 2016]", derivation: "derived 9M−H1; 2016 as restated in the 2017 reports" },
  // Research caveat, kept by the judged spec: 4Q16 Other derives at ₩56.9bn against IR 4Q16 Europe ₩20.8bn —
  // an intra-year re-allocation, not a sales event. Held (suspect), so 4Q17 Other is withheld.
  { q: "2016-Q4", krwMn: 56_858, how: "derived", flag: "suspect", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814001068 note4 [prior, restated 2016] minus rcpNo 20171114001672 [prior, restated 2016]", derivation: "derived FY−9M; 2016 as restated in the 2017 reports; anomalously high vs IR 4Q16 Europe 20.8bn (intra-year re-allocation)" },
  { q: "2017-Q1", krwMn: 16_892, how: "restated", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180515000965 note4 [prior, restated 1Q17]", note: "Q1 3M as restated in the Q1 2018 report (as filed: 13,297)" },
  { q: "2017-Q2", krwMn: 5_449, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20170814000951 note4 [cur] minus rcpNo 20180515000965 [prior, restated 1Q17]", derivation: "derived H1−1Q (restated 1Q17); Lolita Lempicka licence ended" },
  { q: "2017-Q3", krwMn: 7_496, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20171114001672 note4 [cur] minus rcpNo 20170814000951 [cur]", derivation: "derived 9M−H1" },
  { q: "2017-Q4", krwMn: 4_649, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814001068 note4 [cur] minus rcpNo 20171114001672 [cur]", derivation: "derived FY−9M" },
  { q: "2018-Q1", krwMn: 5_800, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180515000965 note4 [cur]" },
  { q: "2018-Q2", krwMn: 11_395, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814001339 note4 [cur] minus rcpNo 20180515000965 [cur]", derivation: "derived H1−1Q" },
  { q: "2018-Q3", krwMn: 9_439, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20181114001097 note4 [cur] minus rcpNo 20180814001339 [cur]", derivation: "derived 9M−H1" },
  { q: "2018-Q4", krwMn: 8_290, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190401002349 note4 [cur] minus rcpNo 20181114001097 [cur]", derivation: "derived FY−9M" },
  { q: "2019-Q1", krwMn: 7_321, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190515002086 note4 [cur]" },
  { q: "2019-Q2", krwMn: 8_018, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190814001077 note4 [cur] minus rcpNo 20190515002086 [cur]", derivation: "derived H1−1Q" },
  { q: "2019-Q3", krwMn: 8_654, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20191114001226 note4 [cur] minus rcpNo 20190814001077 [cur]", derivation: "derived 9M−H1" },
  { q: "2019-Q4", krwMn: 10_179, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20200429000691 note4 [cur] minus rcpNo 20191114001226 [cur]", derivation: "derived FY−9M" },
  { q: "2020-Q1", krwMn: 7_626, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20200515001150 note4 [cur]" },
  { q: "2020-Q2", krwMn: 6_049, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20200814000970 note4 [cur] minus rcpNo 20200515001150 [cur]", derivation: "derived H1−1Q" },
  { q: "2020-Q3", krwMn: 7_095, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20201116000698 note4 [cur] minus rcpNo 20200814000970 [cur]", derivation: "derived 9M−H1" },
  { q: "2020-Q4", krwMn: 9_438, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210311000870 note4 [cur] minus rcpNo 20201116000698 [cur]", derivation: "derived FY−9M" },
  { q: "2021-Q1", krwMn: 8_487, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210517000680 note4 [cur]" },
  { q: "2021-Q2", krwMn: 8_951, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220316000922 note4 [cur] minus rcpNo 20210517000680 [cur]", derivation: "derived H1−1Q" },
  { q: "2021-Q3", krwMn: 6_867, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20211115000817 note4 [cur] minus rcpNo 20220316000922 [cur]", derivation: "derived 9M−H1" },
  { q: "2021-Q4", krwMn: 12_546, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220316000772 note4 [cur] minus rcpNo 20211115000817 [cur]", derivation: "derived FY−9M" },
  { q: "2022-H1", krwMn: 20_911, how: "printed", flag: "half", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220816001187 note 4 [cur, cumulative 6M]", note: "H1 2022 as filed (equals 1Q22 + 2Q22)." },
  { q: "2022-Q1", krwMn: 10_148, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220516001117 note4 [cur]" },
  { q: "2022-Q2", krwMn: 10_763, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220816001187 note4 [cur] minus rcpNo 20220516001117 [cur]", derivation: "derived H1−1Q" },
  { q: "2022-Q3", krwMn: 13_842, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20221114001205 note4 [cur] minus rcpNo 20220816001187 [cur]", derivation: "derived 9M−H1" },
  { q: "2022-Q4", krwMn: 15_729, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230309000802 note4 [cur] minus rcpNo 20221114001205 [cur]", derivation: "derived FY−9M" },
  { q: "2023-H1", krwMn: 32_941, how: "restated", flag: "half", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240814002094 note 4 [prior, restated H1 2023]", note: "H1 2023 as restated in the H1 2024 report (as filed in the H1 2023 report: 32,941)." },
  // Research: the H1/9M 2023 interim geography was restated in the 2024 interims but 1Q23 was never
  // re-presented, so 1Q23 and 2Q23 mix allocation bases. Held; H1 2023 is compared as a half.
  { q: "2023-Q1", krwMn: 15_614, how: "printed", flag: "not_separable", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230515000993 note4 [cur]", note: "Q1 3M, as filed; never re-presented although H1/9M 2023 were later restated" },
  // Research: the H1/9M 2023 interim geography was restated in the 2024 interims but 1Q23 was never
  // re-presented, so 1Q23 and 2Q23 mix allocation bases. Held; H1 2023 is compared as a half.
  { q: "2023-Q2", krwMn: 17_327, how: "derived", flag: "not_separable", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240814002094 note4 [prior, restated H1 2023] minus rcpNo 20230515000993 [cur]", derivation: "derived restated H1 2023 − as-filed 1Q23 (Other was not changed by the restatement)" },
  { q: "2023-Q3", krwMn: 16_450, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20241114001073 note4 [prior, restated 9M 2023] minus rcpNo 20240814002094 [prior, restated H1 2023]", derivation: "derived 9M−H1, both as restated in 2024 reports" },
  { q: "2023-Q4", krwMn: 18_410, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240307000545 note4 [cur] minus rcpNo 20241114001073 [prior, restated 9M 2023]", derivation: "derived FY−9M (restated 9M)" },
  { q: "2024-Q1", krwMn: 22_150, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240516000601 note4 [cur]" },
  { q: "2024-Q2", krwMn: 37_762, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240814002094 note4 [cur] minus rcpNo 20240516000601 [cur]", derivation: "derived H1−1Q; COSRX consolidated from 30 Apr 2024" },
  { q: "2024-Q3", krwMn: 55_268, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20241114001073 note4 [cur] minus rcpNo 20240814002094 [cur]", derivation: "derived 9M−H1" },
  { q: "2024-Q4", krwMn: 63_205, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250317000429 note4 [cur] minus rcpNo 20241114001073 [cur]", derivation: "derived FY−9M (label 기타지역)" },
  { q: "2025-Q1", krwMn: 68_841, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250515001510 note4 [cur]" },
  { q: "2025-Q2", krwMn: 50_068, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814001993 note4 [cur] minus rcpNo 20250515001510 [cur]", derivation: "derived H1−1Q (also printed as 3M in H1 2026 report)" },
  { q: "2025-Q3", krwMn: 61_799, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20251114001075 note4 [cur] minus rcpNo 20250814001993 [cur]", derivation: "derived 9M−H1" },
  { q: "2025-Q4", krwMn: 82_968, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260318000785 note4 [cur] minus rcpNo 20251114001075 [cur]", derivation: "derived FY−9M" },
  { q: "2026-Q1", krwMn: 79_406, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260515001182 note4 [cur]" },
  { q: "2026-Q2", krwMn: 88_321, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002449 note4 [current 3M]" },
  { q: "2026-Q3", krwMn: 81_234, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20261116001414 note4 [current 3M]" },
];
const DART_OTHER_ANCHORS: HistoryAnchor[] = [
  { label: "FY2016 (restated)", krwMn: 110_045, sumOf: ["2016-H1", "2016-Q3", "2016-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814001068 note 4 [prior, restated 2016]" },
  { label: "FY2023", krwMn: 67_801, sumOf: ["2023-Q1", "2023-Q2", "2023-Q3", "2023-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240307000545 note 4 [cur]" },
  { label: "9M 2024", krwMn: 115_180, sumOf: ["2024-Q1", "2024-Q2", "2024-Q3"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20251114001075 note 4 [prior]" },
  { label: "FY2024", krwMn: 178_385, sumOf: ["2024-Q1", "2024-Q2", "2024-Q3", "2024-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260318000785 note 4 [prior]" },
  { label: "FY2025", krwMn: 263_676, sumOf: ["2025-Q1", "2025-Q2", "2025-Q3", "2025-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260318000785 note 4 [cur]" },
];

const DART_TOTAL: HistoryPoint[] = [
  { q: "2016-H1", krwMn: 2_928_488, how: "derived", flag: "half", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2016-Q1", krwMn: null, how: "not_disclosed", source: "Not disclosed on the 2017 allocation (see H1 2016)." },
  { q: "2016-Q2", krwMn: null, how: "not_disclosed", source: "Not disclosed on the 2017 allocation (see H1 2016)." },
  { q: "2016-Q3", krwMn: 1_400_921, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2016-Q4", krwMn: 1_316_031, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2017-Q1", krwMn: 1_569_048, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2017-Q2", krwMn: 1_204_953, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2017-Q3", krwMn: 1_209_862, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2017-Q4", krwMn: 1_139_963, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2018-Q1", krwMn: 1_431_593, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2018-Q2", krwMn: 1_343_679, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2018-Q3", krwMn: 1_278_423, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2018-Q4", krwMn: 1_224_150, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2019-Q1", krwMn: 1_451_330, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2019-Q2", krwMn: 1_393_134, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2019-Q3", krwMn: 1_402_003, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2019-Q4", krwMn: 1_333_675, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2020-Q1", krwMn: 1_130_857, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2020-Q2", krwMn: 1_055_735, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2020-Q3", krwMn: 1_088_641, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2020-Q4", krwMn: 1_156_946, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2021-Q1", krwMn: 1_252_784, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2021-Q2", krwMn: 1_176_656, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2021-Q3", krwMn: 1_108_940, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2021-Q4", krwMn: 1_324_748, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2022-H1", krwMn: 2_110_752, how: "derived", flag: "half", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2022-Q1", krwMn: 1_165_030, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2022-Q2", krwMn: 945_722, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2022-Q3", krwMn: 936_412, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2022-Q4", krwMn: 1_087_769, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2023-H1", krwMn: 1_859_082, how: "derived", flag: "half", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2023-Q1", krwMn: 913_698, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2023-Q2", krwMn: 945_384, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2023-Q3", krwMn: 888_832, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2023-Q4", krwMn: 926_050, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2024-Q1", krwMn: 911_453, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2024-Q2", krwMn: 904_751, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2024-Q3", krwMn: 977_208, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2024-Q4", krwMn: 1_091_699, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2025-Q1", krwMn: 1_067_512, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2025-Q2", krwMn: 1_005_024, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2025-Q3", krwMn: 1_016_903, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2025-Q4", krwMn: 1_163_381, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2026-Q1", krwMn: 1_135_756, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2026-Q2", krwMn: 1_175_899, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
  { q: "2026-Q3", krwMn: 1_129_493, how: "derived", source: "Sum of the four regional lines of the same note (= consolidated revenue)" },
];

const IR_GREATER_CHINA: HistoryPoint[] = [
  { q: "2023-Q1", krwMn: 183_600, how: "restated", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2024/04/29/AP_Corp_1Q24_EN_vff.pdf p.3, 9, 10 (prior-yr col)" },
  { q: "2023-Q2", krwMn: 193_400, how: "restated", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2024/08/05/AP_2Q24_EN_vf.pdf p.3, 9, 10 (prior-yr col)" },
  { q: "2023-Q3", krwMn: 147_600, how: "restated", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2024/11/15/AP_3Q24_EN_vFF.pdf p.3, 9, 10 (prior-yr col)" },
  { q: "2023-Q4", krwMn: 171_600, how: "restated", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2025/02/06/AP_4Q24_EN_vff.pdf p.6, 12, 13 (prior-yr col)" },
  { q: "2024-Q1", krwMn: 148_200, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2024/04/29/AP_Corp_1Q24_EN_vff.pdf p.3, 9, 10" },
  { q: "2024-Q2", krwMn: 107_700, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2024/08/05/AP_2Q24_EN_vf.pdf p.3, 9, 10" },
  { q: "2024-Q3", krwMn: 97_600, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2024/11/15/AP_3Q24_EN_vFF.pdf p.3, 9, 10" },
  { q: "2024-Q4", krwMn: 156_500, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2025/02/06/AP_4Q24_EN_vff.pdf p.6, 12, 13" },
  { q: "2025-Q1", krwMn: 132_800, how: "restated", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/05/28/AP_1Q26_EN_vf.pdf p.5 (prior-yr col)" },
  { q: "2025-Q2", krwMn: 132_700, how: "restated", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/07/29/AP_2Q26_EN.pdf p.5 (prior-yr col)" },
  { q: "2025-Q3", krwMn: 106_000, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2025/11/13/AP_3Q25_EN_vff.pdf p.5" },
  { q: "2025-Q4", krwMn: 141_000, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/02/06/AP_4Q25_EN_vff.pdf p.9" },
  { q: "2026-Q1", krwMn: 114_900, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/05/28/AP_1Q26_EN_vf.pdf p.5" },
  { q: "2026-Q2", krwMn: 124_500, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/07/29/AP_2Q26_EN.pdf p.5 (definition: p.4 footnote 3)", note: "printed; labelled North Asia, same definition" },
  { q: "2026-Q3", krwMn: 104_400, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/10/28/AP_3Q26_EN.pdf p.5 (definition: footnote 2)", note: "printed; labelled North Asia, same definition" },
];

const IR_OTHER_ASIA: HistoryPoint[] = [
  { q: "2023-Q1", krwMn: 87_100, how: "restated", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2024/04/29/AP_Corp_1Q24_EN_vff.pdf p.3, 9, 10 (prior-yr col)", note: "printed; pre-Japan-change basis (2023 never restated)" },
  { q: "2023-Q2", krwMn: 91_900, how: "restated", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2024/08/05/AP_2Q24_EN_vf.pdf p.3, 9, 10 (prior-yr col)", note: "printed; pre-Japan-change basis (2023 never restated)" },
  { q: "2023-Q3", krwMn: 87_000, how: "restated", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2024/11/15/AP_3Q24_EN_vFF.pdf p.3, 9, 10 (prior-yr col)", note: "printed; pre-Japan-change basis (2023 never restated)" },
  { q: "2023-Q4", krwMn: 91_100, how: "restated", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2025/02/06/AP_4Q24_EN_vff.pdf p.6, 12, 13 (prior-yr col)", note: "printed; pre-Japan-change basis (2023 never restated)" },
  // OVERRIDE (generator, from the research's own break list): the revised value is printed in the 3Q25 deck
  // footnote 3 and the 4Q25 deck footnote 3, not in the deck the research cites (83.5 as first printed).
  { q: "2024-Q1", krwMn: 80_100, how: "restated", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2025/11/13/AP_3Q25_EN_vff.pdf p.5 footnote 3; https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/02/06/AP_4Q25_EN_vff.pdf p.4 footnote 3", note: "printed; revised Japan basis (83.5 as first printed)" },
  // OVERRIDE (generator, from the research's own break list): the revised value is printed in the 3Q25 deck
  // footnote 3 and the 4Q25 deck footnote 3, not in the deck the research cites (114.6 as first printed).
  { q: "2024-Q2", krwMn: 111_000, how: "restated", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2025/11/13/AP_3Q25_EN_vff.pdf p.5 footnote 3; https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/02/06/AP_4Q25_EN_vff.pdf p.4 footnote 3", note: "printed; revised Japan basis (114.6 as first printed)" },
  { q: "2024-Q3", krwMn: 129_600, how: "restated", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2025/11/13/AP_3Q25_EN_vff.pdf p.5 (2024 3Q column; footnote 3)", note: "printed; revised Japan basis (132.5 as first printed)" },
  { q: "2024-Q4", krwMn: 139_100, how: "restated", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/02/06/AP_4Q25_EN_vff.pdf p.9 (2024 4Q column; footnote 3)", note: "printed; revised Japan basis (143.3 as first printed)" },
  { q: "2025-Q1", krwMn: 124_400, how: "restated", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/05/28/AP_1Q26_EN_vf.pdf p.5 (prior-yr col)", note: "printed; revised Japan basis (127.8 as first printed)" },
  { q: "2025-Q2", krwMn: 121_300, how: "restated", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/07/29/AP_2Q26_EN.pdf p.5 (prior-yr col)", note: "printed; revised Japan basis (125.3 as first printed)" },
  { q: "2025-Q3", krwMn: 125_400, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2025/11/13/AP_3Q25_EN_vff.pdf p.5", note: "printed; revised Japan basis" },
  { q: "2025-Q4", krwMn: 153_700, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/02/06/AP_4Q25_EN_vff.pdf p.9", note: "printed; revised Japan basis" },
  { q: "2026-Q1", krwMn: 143_100, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/05/28/AP_1Q26_EN_vf.pdf p.5", note: "printed; revised Japan basis" },
  { q: "2026-Q2", krwMn: 144_700, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/07/29/AP_2Q26_EN.pdf p.5", note: "printed; revised Japan basis; labelled Japan & APAC" },
  { q: "2026-Q3", krwMn: 149_900, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/10/28/AP_3Q26_EN.pdf p.5", note: "printed; revised Japan basis; labelled Japan & APAC" },
];

const IR_AMERICAS: HistoryPoint[] = [
  { q: "2023-Q1", krwMn: 62_800, how: "restated", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2024/04/29/AP_Corp_1Q24_EN_vff.pdf p.3, 9, 10 (1Q23 comparative in the 1Q24 deck)" },
  { q: "2023-Q2", krwMn: 73_900, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2023/07/26/AMOREPACIFIC_2Q23_vf_EN.pdf p.9" },
  { q: "2023-Q3", krwMn: 70_700, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2023/10/31/AMOREPACIFIC_3Q23_EN_vf.pdf p.9" },
  { q: "2023-Q4", krwMn: 79_400, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2024/01/30/AMOREPACIFIC_4Q23_EN_vf.pdf p.14" },
  { q: "2024-Q1", krwMn: 87_800, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2024/04/29/AP_Corp_1Q24_EN_vff.pdf p.3, 9, 10" },
  { q: "2024-Q2", krwMn: 121_800, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2024/08/05/AP_2Q24_EN_vf.pdf p.3, 9, 10", note: "printed; COSRX consolidated from May 2024" },
  { q: "2024-Q3", krwMn: 146_600, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2024/11/15/AP_3Q24_EN_vFF.pdf p.3, 9, 10" },
  { q: "2024-Q4", krwMn: 168_400, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2025/02/06/AP_4Q24_EN_vff.pdf p.6, 12, 13" },
  { q: "2025-Q1", krwMn: 157_200, how: "restated", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/05/28/AP_1Q26_EN_vf.pdf p.5 (prior-yr col)" },
  { q: "2025-Q2", krwMn: 134_400, how: "restated", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/07/29/AP_2Q26_EN.pdf p.5 (prior-yr col)" },
  { q: "2025-Q3", krwMn: 156_800, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2025/11/13/AP_3Q25_EN_vff.pdf p.5" },
  { q: "2025-Q4", krwMn: 182_600, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/02/06/AP_4Q25_EN_vff.pdf p.9" },
  { q: "2026-Q1", krwMn: 174_700, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/05/28/AP_1Q26_EN_vf.pdf p.5" },
  { q: "2026-Q2", krwMn: 210_400, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/07/29/AP_2Q26_EN.pdf p.5" },
  { q: "2026-Q3", krwMn: 183_200, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/10/28/AP_3Q26_EN.pdf p.5" },
];

const IR_EMEA: HistoryPoint[] = [
  { q: "2023-Q1", krwMn: 11_400, how: "restated", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2024/04/29/AP_Corp_1Q24_EN_vff.pdf p.3, 9, 10 (1Q23 comparative in the 1Q24 deck)", note: "printed (2023 geography)" },
  { q: "2023-Q2", krwMn: 13_200, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2023/07/26/AMOREPACIFIC_2Q23_vf_EN.pdf p.9", note: "printed (2023 geography)" },
  { q: "2023-Q3", krwMn: 12_400, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2023/10/31/AMOREPACIFIC_3Q23_EN_vf.pdf p.9", note: "printed (2023 geography)" },
  { q: "2023-Q4", krwMn: 14_800, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2024/01/30/AMOREPACIFIC_4Q23_EN_vf.pdf p.14", note: "printed (2023 geography)" },
  { q: "2024-Q1", krwMn: 17_300, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2024/04/29/AP_Corp_1Q24_EN_vff.pdf p.3, 9, 10" },
  { q: "2024-Q2", krwMn: 37_300, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2024/08/05/AP_2Q24_EN_vf.pdf p.3, 9, 10", note: "printed; COSRX consolidated from May 2024" },
  { q: "2024-Q3", krwMn: 54_500, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2024/11/15/AP_3Q24_EN_vFF.pdf p.3, 9, 10" },
  { q: "2024-Q4", krwMn: 61_100, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2025/02/06/AP_4Q24_EN_vff.pdf p.6, 12, 13" },
  { q: "2025-Q1", krwMn: 55_300, how: "restated", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/05/28/AP_1Q26_EN_vf.pdf p.5 (prior-yr col)" },
  { q: "2025-Q2", krwMn: 44_100, how: "restated", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/07/29/AP_2Q26_EN.pdf p.5 (prior-yr col)" },
  { q: "2025-Q3", krwMn: 52_700, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2025/11/13/AP_3Q25_EN_vff.pdf p.5" },
  { q: "2025-Q4", krwMn: 88_900, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/02/06/AP_4Q25_EN_vff.pdf p.9" },
  { q: "2026-Q1", krwMn: 64_400, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/05/28/AP_1Q26_EN_vf.pdf p.5" },
  { q: "2026-Q2", krwMn: 72_000, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/07/29/AP_2Q26_EN.pdf p.5" },
  { q: "2026-Q3", krwMn: 57_900, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/10/28/AP_3Q26_EN.pdf p.5" },
];

const IR_KOREA: HistoryPoint[] = [
  { q: "2023-Q1", krwMn: 552_200, how: "restated", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2024/04/29/AP_Corp_1Q24_EN_vff.pdf p.3 (prior-yr col)" },
  { q: "2023-Q2", krwMn: 555_000, how: "restated", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2024/08/05/AP_2Q24_EN_vf.pdf p.3 (prior-yr col)" },
  { q: "2023-Q3", krwMn: 543_200, how: "restated", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2024/11/15/AP_3Q24_EN_vFF.pdf p.3 (prior-yr col)" },
  { q: "2023-Q4", krwMn: 560_400, how: "restated", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2025/02/06/AP_4Q24_EN_vff.pdf p.6 (prior-yr col)" },
  { q: "2024-Q1", krwMn: 563_600, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2024/04/29/AP_Corp_1Q24_EN_vff.pdf p.3" },
  { q: "2024-Q2", krwMn: 511_900, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2024/08/05/AP_2Q24_EN_vf.pdf p.3" },
  { q: "2024-Q3", krwMn: 534_500, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2024/11/15/AP_3Q24_EN_vFF.pdf p.3" },
  { q: "2024-Q4", krwMn: 547_000, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2025/02/06/AP_4Q24_EN_vff.pdf p.6" },
  { q: "2025-Q1", krwMn: 577_300, how: "restated", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/05/28/AP_1Q26_EN_vf.pdf p.5 (prior-yr col)" },
  { q: "2025-Q2", krwMn: 553_600, how: "restated", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/07/29/AP_2Q26_EN.pdf p.5 (prior-yr col)" },
  { q: "2025-Q3", krwMn: 556_600, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2025/11/13/AP_3Q25_EN_vff.pdf p.5" },
  { q: "2025-Q4", krwMn: 587_600, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/02/06/AP_4Q25_EN_vff.pdf p.9" },
  { q: "2026-Q1", krwMn: 626_400, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/05/28/AP_1Q26_EN_vf.pdf p.5" },
  { q: "2026-Q2", krwMn: 610_800, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/07/29/AP_2Q26_EN.pdf p.5", note: "printed; labelled Korea Business" },
  { q: "2026-Q3", krwMn: 620_500, how: "printed", source: "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/10/28/AP_3Q26_EN.pdf p.5", note: "printed; labelled Korea Business" },
];


const P = "amorepacific.parent";
const D = "amorepacific.dart";
const I = "amorepacific.ir";

export const AMOREPACIFIC_HISTORY: CompanyHistoryRecord = {
  companyId: "amorepacific",
  name: "Amorepacific Corp",
  ticker: "090430.KS",
  throughQuarter: "2026-Q3",
  defaultBasis: "parent_separate",
  header:
    "Three disclosures of the same company, one per view and never spliced: the parent company's own revenue by region (the default), the consolidated DART note, and the IR deck's regions from 2023. None of the filings states whether regions follow customer location or shipment destination.",
  views: [
    {
      basis: "parent_separate",
      // OVERRIDE (ap_parent skeptic, 2026-10-02): the chip does NOT say "Korean shipments" (orchestrator decision 2's
      // working label). The filings never state the basis, and the total holds rent, services and royalties and sales
      // to the company's own subsidiaries; corrections win.
      chip: "Parent-company revenue by region · basis not stated in the filing",
      // OVERRIDE (ap_parent skeptic, retry 2026-10-03): the research said the filings do not split the foreign lines by
      // customer type. The separate related-party note does disclose the parent's sales to each subsidiary, and they
      // are most of each foreign line (North America 84% in FY2025, 86% in H1 2026, 89% in FY2016; FY2016 China, old
      // taxonomy, 77%). Re-read from the KIND copies: FY2025 note 33 (US 144,043 + Canada 25,146), H1 2026
      // (53,644 + 7,272), FY2016 note 32 (Trading Co. 159,657). So this basis is never described as market demand.
      // OVERRIDE (ap_parent skeptic, retry): Osulloc left on 2019-10-01 (a business transfer), not "in 2019".
      // OVERRIDE (ap-events skeptic, retry, missed item): the parent resold Goutal products in Korea (FY2022 separate
      // note 34: purchases from Annick Goutal S.A.S ₩1,497mn; FY2022 II, domestic cosmetics names 구딸).
      // Release 3 review (2026-10-03): three parent-level transfers, not two — the FY2023 report's I.라 list adds the
      // 2023-08 Jincheon plant transfer (ap-jincheon) to the 2019-10 Osulloc and 2021-09 Estra ones.
      note:
        "Amorepacific Corporation's own revenue (separate statements), by region. Most of each foreign line is sales to the company's own overseas subsidiaries — the related-party note puts sales to the US and Canadian subsidiaries at 84% of FY2025 North America — so this basis shows the parent's own sales, mostly within the group, not demand in the region. It also includes rent, services and royalties (about 2–4% of the total in FY2019–FY2025), and it excludes the consolidated subsidiaries' own sales: Tata Harper, COSRX and Goutal are subsidiaries, so their arrivals and exits are not in this basis (Goutal products the parent resold in Korea are). The parent's own perimeter changed three times: the Osulloc tea business was transferred out on 2019-10-01 (Korea only), Estra was merged into it on 2021-09-01 (every line, 3Q21–3Q22), and the Jincheon plant's green-tea production was transferred out on 2023-08-01 (Korea only, 3Q23–3Q24); no comparison spans any of them. Korea includes duty-free sales: it is not domestic demand.",
      lines: [
        { id: "asia", label: "Asia (아시아)", series: [`${P}.asia`] },
        { id: "north_america", label: "North America (북미)", series: [`${P}.north_america`] },
        { id: "other", label: "Other (기타)", series: [`${P}.other`] },
        { id: "korea", label: "Korea (한국)", series: [`${P}.korea`] },
      ],
      total: `${P}.total`,
    },
    {
      basis: "dart_consolidated",
      chip: "DART consolidated note · basis not stated in the filing",
      note:
        "The consolidated note's four regions, 3Q16 onward (the 1Q17 taxonomy, with 2016 restated onto it). Second to fourth quarters are derived from cumulative figures; 1Q23 and 2Q23 mix two allocations and are compared as H1 2023 instead.",
      lines: [
        { id: "asia", label: "Asia (아시아)", series: [`${D}.asia`] },
        { id: "north_america", label: "North America (북미)", series: [`${D}.north_america`] },
        { id: "other", label: "Other (기타 / 기타지역)", series: [`${D}.other`] },
        { id: "korea", label: "Korea (한국)", series: [`${D}.korea`] },
      ],
      total: `${D}.total`,
    },
    {
      basis: "ir",
      chip: "IR deck regions · company management figures, unaudited · 1Q23 onward",
      // OVERRIDE (ap-events skeptic, retry 2026-10-03, missed item): IR Domestic's cross-border channel holds sales into
      // overseas markets (4Q25 deck p.5: Laneige South America, Aestura India, Mamonde Europe and Thailand, Illiyoon UK
      // entered new markets as cross-border), so an IR overseas region is not all of the company's sales there.
      note:
        "The deck's overseas regions, as in the Latest-period card. Greater China is labelled North Asia and Other Asia Japan & APAC from 2Q26, with the same definitions. Some sales into overseas markets are booked in Domestic as cross-border (the 4Q25 deck names Laneige in South America, Aestura in India, Mamonde in Europe and Thailand and Illiyoon in the UK), so an overseas region holds less than all of the company's sales there. Total revenue is the consolidated figure (the DART note's four lines sum to it).",
      lines: [
        { id: "greater_china", label: "Greater China / North Asia", series: [`${I}.greater_china`] },
        { id: "other_asia", label: "Other Asia / Japan & APAC", series: [`${I}.other_asia`] },
        { id: "americas", label: "Americas", series: [`${I}.americas`] },
        { id: "emea", label: "EMEA", series: [`${I}.emea`] },
        { id: "korea", label: "Domestic / Korea Business", series: [`${I}.korea`] },
      ],
      total: `${D}.total`,
    },
  ],
  series: [
    // ── Parent-only basis ──
    {
      id: `${P}.asia`,
      companyId: "amorepacific",
      basis: "parent_separate",
      lineId: "asia",
      label: "Asia (아시아)",
      comparator: {
        link: "shipment",
        mapping: "composite",
        regions: ["CN", "HK", "TW", "JP", "ASEAN"],
        // OVERRIDE (ap-events research + skeptic): placement of India, Australia and the Middle East is NOT stated;
        // never claim Australia sits in Asia.
        outside: "India (Rest of world) and Australia (a destination of its own); whether they, or the Middle East, are booked in Asia or Other is not stated",
      },
      buckets: ALL,
      compared: true,
      // Release 3 data audit (2026-10-02): "revenue from customers in Asia" claimed a basis the filing never states.
      note: "Revenue the parent's note books in Asia (basis not stated), including its sales to its own Asian subsidiaries (Shanghai, Hong Kong, Taiwan, Japan, ASEAN). Five export regions summed in undisclosed proportions.",
      throughQuarter: "2026-Q3",
      points: PARENT_ASIA,
      anchors: PARENT_ASIA_ANCHORS,
    },
    {
      id: `${P}.north_america`,
      companyId: "amorepacific",
      basis: "parent_separate",
      lineId: "north_america",
      label: "North America (북미)",
      comparator: { link: "shipment", mapping: "approximate", regions: ["US"], outside: "Canada (Rest of world)" },
      buckets: ALL,
      compared: true,
      // OVERRIDE (ap_parent skeptic, retry 2026-10-03): the intra-group share is disclosed (separate related-party note).
      note: "Revenue the parent's note books in North America (basis not stated), mostly its sales to its US and Canadian subsidiaries: ₩169,189mn in FY2025, equal to 84% of the line, and ₩60,916mn in H1 2026 (86%), per the separate related-party note.",
      throughQuarter: "2026-Q3",
      points: PARENT_NORTH_AMERICA,
      anchors: PARENT_NORTH_AMERICA_ANCHORS,
    },
    {
      id: `${P}.other`,
      companyId: "amorepacific",
      basis: "parent_separate",
      lineId: "other",
      label: "Other (기타)",
      comparator: {
        link: "shipment",
        mapping: "composite",
        regions: ["EU27", "UK", "ME", "RUCA"],
        outside: "Australia (a destination of its own) and Latin America, Africa and the rest of Oceania (Rest of world); whether Australia or the Middle East is booked here or in Asia is not stated",
      },
      buckets: ALL,
      compared: true,
      note: "Everything outside Korea, Asia and North America.",
      throughQuarter: "2026-Q3",
      points: PARENT_OTHER,
      anchors: PARENT_OTHER_ANCHORS,
    },
    {
      id: `${P}.korea`,
      companyId: "amorepacific",
      basis: "parent_separate",
      lineId: "korea",
      label: "Korea (한국)",
      comparator: { link: "none" },
      buckets: ALL,
      compared: false,
      // OVERRIDE (ap_parent skeptic): caption Korea as including duty-free, not domestic demand.
      notCompared: "No destination: Korea includes duty-free sales (most of the parent's travel-retail revenue, by the arithmetic of FY2016), so it is not domestic demand.",
      note: "Labelled 본사 소재지 국가 (country of domicile) in the FY2023–3Q24 XBRL tables.",
      throughQuarter: "2026-Q3",
      points: PARENT_KOREA,
      anchors: PARENT_KOREA_ANCHORS,
    },
    {
      id: `${P}.total`,
      companyId: "amorepacific",
      basis: "parent_separate",
      lineId: "total",
      label: "Total, parent company",
      comparator: { link: "none" },
      buckets: ALL,
      compared: false,
      note: "The table's total, equal to the separate income statement's revenue (every quarter ties within ₩1mn).",
      throughQuarter: "2026-Q3",
      points: PARENT_TOTAL,
    },
    // ── DART consolidated basis ──
    {
      id: `${D}.asia`,
      companyId: "amorepacific",
      basis: "dart_consolidated",
      lineId: "asia",
      label: "Asia (아시아)",
      comparator: {
        link: "market",
        mapping: "composite",
        regions: ["CN", "HK", "TW", "JP", "ASEAN"],
        outside: "India (Rest of world) and Australia (a destination of its own); whether they, or the Middle East, are booked in Asia or Other is not stated",
      },
      buckets: ALL,
      compared: true,
      note: "Includes the Shanghai plant's local output, which is never a Korean export, and from May 2024 COSRX.",
      throughQuarter: "2026-Q3",
      points: DART_ASIA,
      anchors: DART_ASIA_ANCHORS,
    },
    {
      id: `${D}.north_america`,
      companyId: "amorepacific",
      basis: "dart_consolidated",
      lineId: "north_america",
      label: "North America (북미)",
      comparator: { link: "market", mapping: "approximate", regions: ["US"], outside: "Canada (Rest of world)" },
      buckets: ALL,
      compared: true,
      note: "Includes Tata Harper (made in the US) from 4Q22 and COSRX from May 2024.",
      throughQuarter: "2026-Q3",
      points: DART_NORTH_AMERICA,
      anchors: DART_NORTH_AMERICA_ANCHORS,
    },
    {
      id: `${D}.other`,
      companyId: "amorepacific",
      basis: "dart_consolidated",
      lineId: "other",
      label: "Other (기타 / 기타지역)",
      comparator: {
        link: "market",
        mapping: "composite",
        regions: ["EU27", "UK", "ME", "RUCA"],
        outside: "Australia (a destination of its own) and Latin America, Africa and the rest of Oceania (Rest of world); whether Australia or the Middle East is booked here or in Asia is not stated",
      },
      buckets: ALL,
      compared: true,
      note: "Europe (with the Goutal fragrance business, France), the Middle East, Russia and the rest of the world.",
      throughQuarter: "2026-Q3",
      points: DART_OTHER,
      anchors: DART_OTHER_ANCHORS,
    },
    {
      id: `${D}.korea`,
      companyId: "amorepacific",
      basis: "dart_consolidated",
      lineId: "korea",
      label: "Korea (한국)",
      comparator: { link: "none" },
      buckets: ALL,
      compared: false,
      notCompared: "No destination: it holds travel retail, cross-border sales and, from May 2024, COSRX.",
      note: "DART Korea runs below IR Korea Business (H1 2026: ₩1,197.0bn against ₩1,237.2bn); the two allocate the same revenue differently.",
      throughQuarter: "2026-Q3",
      points: DART_KOREA,
      anchors: DART_KOREA_ANCHORS,
    },
    {
      id: `${D}.total`,
      companyId: "amorepacific",
      basis: "dart_consolidated",
      lineId: "total",
      label: "Total, consolidated",
      comparator: { link: "none" },
      buckets: ALL,
      compared: false,
      note: "The four lines summed: consolidated revenue (2Q26 ₩1,175,899mn, as the 2Q26 deck prints).",
      throughQuarter: "2026-Q3",
      points: DART_TOTAL,
    },
    // ── IR basis ──
    {
      id: `${I}.greater_china`,
      companyId: "amorepacific",
      basis: "ir",
      lineId: "greater_china",
      label: "Greater China / North Asia",
      comparator: { link: "market", mapping: "composite", regions: ["CN", "HK", "TW"] },
      buckets: ALL,
      compared: true,
      note: "Defined as Mainland China + Hong Kong SAR + Taiwan, so the three export regions match the definition exactly. China and Hainan travel retail sit in IR Domestic, and the Shanghai plant's output is never a Korean export.",
      throughQuarter: "2026-Q3",
      points: IR_GREATER_CHINA,
    },
    {
      id: `${I}.other_asia`,
      companyId: "amorepacific",
      basis: "ir",
      lineId: "other_asia",
      label: "Other Asia / Japan & APAC",
      comparator: { link: "market", mapping: "composite", regions: ["JP", "ASEAN", "AU"], outside: "India (Rest of world)" },
      buckets: ALL,
      compared: true,
      note: "Japan is not split from APAC. 2024–2Q25 are the company's restatement for a Japan revenue-recognition change; 2023 was never restated.",
      throughQuarter: "2026-Q3",
      points: IR_OTHER_ASIA,
    },
    {
      id: `${I}.americas`,
      companyId: "amorepacific",
      basis: "ir",
      lineId: "americas",
      label: "Americas",
      comparator: { link: "market", mapping: "approximate", regions: ["US"], outside: "Canada and Latin America (Rest of world)" },
      buckets: ALL,
      compared: true,
      note: "Holds Tata Harper (made in the US) and, from May 2024, COSRX.",
      throughQuarter: "2026-Q3",
      points: IR_AMERICAS,
    },
    {
      id: `${I}.emea`,
      companyId: "amorepacific",
      basis: "ir",
      lineId: "emea",
      label: "EMEA",
      comparator: { link: "market", mapping: "composite", regions: ["EU27", "UK", "ME"], outside: "Africa and non-EU Europe (Rest of world); Russia is not placed" },
      buckets: ALL,
      compared: true,
      listedOnly: "One like-for-like quarter (1Q24): COSRX from May 2024 and the Goutal exit in 2025 leave every later one not compared.",
      // OVERRIDE (ap-events skeptic, retry 2026-10-03): the Middle East's EMEA placement rests on the 1Q25 deck p.9
      // (Ramadan sets in the EMEA text) and the FY2023 DART narrative — not on the 4Q23 deck's p.14 footnote, which
      // concerns domestic operating profit.
      note: "Europe and the Middle East; Ramadan sets are booked here (1Q25 deck).",
      throughQuarter: "2026-Q3",
      points: IR_EMEA,
    },
    {
      id: `${I}.korea`,
      companyId: "amorepacific",
      basis: "ir",
      lineId: "korea",
      label: "Domestic / Korea Business",
      comparator: { link: "none" },
      buckets: ALL,
      compared: false,
      notCompared: "No destination: it holds travel retail (including overseas and Hainan counters), cross-border sales into overseas markets and part of COSRX.",
      note: "Labelled Korea Business from 2Q26.",
      throughQuarter: "2026-Q3",
      points: IR_KOREA,
    },
  ],
  events: [
    {
      id: "ap-taxonomy-2017",
      marker: "R",
      date: { from: "2017-01-01", to: "2017-03-31" },
      precision: "quarter",
      lines: [`${D}.asia`, `${D}.north_america`, `${D}.other`, `${D}.korea`, `${P}.asia`, `${P}.other`, `${P}.korea`, `${P}.north_america`],
      kind: "taxonomy",
      effect: "note",
      label: "Regional taxonomy changed in 1Q17; 2016 restated onto it",
      text:
        "From 1Q17 both notes read Korea / Asia / North America / Other (before: Korea / North America / Europe / China / Other), and the 2017 reports restated 2016 onto the new taxonomy — so comparisons from 3Q17 are on one taxonomy. On the consolidated note it was an allocation change too: about ₩151.9bn of FY2016 moved out of Korea, and 1Q16 and 2Q16 exist only as H1 2016. The old taxonomy is a Reference table, never spliced.",
      source: `${DART("20180814001068")} note 4 [prior column]; ${DART("20170814000951")} note 4 [prior column]`,
    },
    {
      id: "ap-1q17-restated",
      marker: "R",
      // Dated by the report that restated it (Q1 2018, filed 2018-05-15).
      date: { from: "2018-05-15", to: "2018-05-15" },
      precision: "day",
      markerQuarter: "2017-Q1",
      lines: [`${D}.asia`, `${D}.north_america`, `${D}.other`, `${D}.korea`],
      kind: "restatement",
      effect: "note",
      label: "1Q17 restated in the Q1 2018 report",
      text: "The Q1 2018 report restated 1Q17 (Korea ₩1,105,302mn → ₩1,054,265mn, Asia ₩438,733mn → ₩484,786mn); H1 2017 as filed already matched, so 2Q17 is H1 2017 less the restated 1Q17.",
      source: `${DART("20180515000965")} note 4 [prior column] against ${DART("20170515003521")} note 4`,
    },
    {
      id: "ap-lolita",
      marker: "L",
      // The 1Q17 deck reports the licence as terminated; IR Europe revenue fell from 2Q17. The day is not given, so
      // the whole of 1Q17 is taken. The rule then withholds 1Q17–1Q18 (the spec's 2Q17–1Q18 plus 1Q17, which lies
      // before the customs bank; no count changes).
      date: { from: "2017-01-01", to: "2017-03-31" },
      precision: "quarter",
      lines: [`${D}.other`],
      kind: "perimeter_out",
      effect: "withhold",
      withholds: { from: "2017-Q1", to: "2018-Q1" },
      label: "Lolita Lempicka fragrance licence ended in 1Q17",
      text: "The Lolita Lempicka fragrance licence was terminated (1Q17 deck), and IR Europe revenue fell 67.4% in 2Q17 — a perimeter loss in the consolidated Other line, not demand.",
      size: "IR Europe ₩16.6bn in 2Q16 against ₩5.4bn in 2Q17",
      source: `${IR}/2019/10/08/Amorepacific_Earnings_Release_1Q_2017.pdf p.5; ${IR}/2019/10/08/Amorepacific_Earnings_Release_2Q_2017.pdf p.5`,
    },
    {
      id: "ap-osulloc",
      marker: "O",
      // OVERRIDE (ap_parent skeptic, retry 2026-10-03): dated to the day. The FY2019 report (I.라 합병등; II/X, the
      // 영업양수도 note and the related-party transaction table) gives a transfer of the Osulloc division's assets,
      // liabilities, staff and contracts to (주)오설록 — set up by the holding company, Amorepacific Group, on
      // 2019-08-12 — on the transfer date 2019-10-01 (board 2019-08-20). Was "sold or spun off in 2019" (year
      // precision, 1Q19–4Q20); the rule now gives 4Q19–3Q20. Korea lines only, none compared, so no count moves.
      date: { from: "2019-10-01", to: "2019-10-01" },
      precision: "day",
      lines: [`${D}.korea`, `${P}.korea`, `${I}.korea`],
      kind: "perimeter_out",
      effect: "withhold",
      withholds: { from: "2019-Q4", to: "2020-Q3" },
      label: "Osulloc tea business transferred out on 2019-10-01 (Korea only)",
      text: "The Osulloc tea business — its assets, liabilities, staff and contracts — was transferred on 2019-10-01 to Osulloc Co., a subsidiary of the holding company (Amorepacific Group), so it left this company and its consolidated group; its revenue is included until the transfer. From 4Q19 the IR Domestic line excludes it. Korea only.",
      size: "Consideration ₩31,536mn in cash at the transfer date; the business's own revenue is not shown separately (the segment table combines it with Daily Beauty)",
      source: `FY2019 report I.라 and the business-transfer note — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20200429000436; ${DART("20210311000870")} note 4(1) footnote; ${IR}/2023/08/17/2020.4Q_AMOREPACIFIC_EN.pdf p.2 footnote`,
    },
    {
      id: "ap-ifrs15-parent",
      marker: "I",
      date: { from: "2018-01-01", to: "2018-01-01" },
      precision: "day",
      lines: [`${P}.asia`, `${P}.north_america`, `${P}.other`, `${P}.korea`],
      kind: "note",
      effect: "note",
      label: "K-IFRS 1115 from 2018, not restated (₩12mn effect in 1Q18)",
      text: "K-IFRS 1115 was applied from 1 Jan 2018 without restating 2017; the filing puts the 1Q18 revenue effect at ₩12mn — immaterial, so not a break.",
      source: "Q1 2018 quarterly report, separate note 21.2 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20180515001055",
    },
    {
      id: "ap-estra-cosvision",
      marker: "E",
      // Added by the Release 3 data audit (2026-10-02): missed by the ap-events and ap_parent research. Every line, on
      // the board's rule for an undisclosed regional split (LG H&H HK, Euthymol): neither filing splits the two
      // businesses' revenue by region, and Estra is inside the parent, the DEFAULT basis. Not on the IR lines, which
      // start in 1Q23, after the window.
      date: { from: "2021-09-01", to: "2021-09-01" },
      precision: "day",
      lines: [`${P}.asia`, `${P}.north_america`, `${P}.other`, `${P}.korea`, `${D}.asia`, `${D}.north_america`, `${D}.other`, `${D}.korea`],
      kind: "perimeter_in",
      effect: "withhold",
      withholds: { from: "2021-Q3", to: "2022-Q3" },
      label: "Estra merged into the parent and Cosvision consolidated, 2021-09-01",
      text: "On 2021-09-01 two subsidiaries of the holding company (Amorepacific Group) came into this company: Estra, a derma-cosmetics and health-functional-food maker, was merged into the parent, and Cosvision, a cosmetics manufacturer, became a wholly owned subsidiary by share exchange. Both were combinations under common control, booked at carrying amounts, and no earlier period was restated on either basis. Estra is in the parent-only and consolidated bases from that day, Cosvision (a subsidiary) in the consolidated one only. Neither filing splits their revenue by region, so no line is compared across it.",
      // Release 3 review (2026-10-03): ₩57,655mn is NOT Cosvision's FY2021 revenue. The same report's share-exchange
      // follow-up table (합병등 전후의 재무사항 비교표; 1차연도 = 2021, the year of the 2021-09-01 exchange) gives its 2021
      // actual revenue as ₩170,630mn, and FY2022's subsidiary summary and 2차연도 both give ₩162,411mn — so the
      // subsidiary summary's ₩57,655mn is the part of 2021 after the exchange. Re-read from the local KIND copies.
      size: "Estra ₩45,127mn of revenue in 2021, the merger year, excluding health-functional foods (it sold those to this company before the merger, and they cannot be separated after it); net assets taken over ₩106,395mn. Cosvision ₩57,655mn from consolidation on 2021-09-01 to year-end (subsidiary summary); its full-year 2021 revenue was ₩170,630mn (share-exchange follow-up table, FY2021 report); net assets ₩71,552mn.",
      source: "FY2021 report I.1 가-1 (new consolidation), I.4 라 (mergers), separate note 37 and consolidated note 38 (business combinations), the subsidiary summary, and the merger follow-up table (합병등 전후의 재무사항 비교표) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20220316001284",
    },
    {
      id: "ap-tata",
      marker: "T",
      date: { from: "2022-10-27", to: "2022-10-27" },
      precision: "day",
      lines: [`${D}.north_america`, `${I}.americas`],
      kind: "perimeter_in",
      effect: "withhold",
      withholds: { from: "2022-Q4", to: "2023-Q4" },
      label: "Tata Harper acquired 2022-10-27; made and sold in the US",
      // OVERRIDE (history verifier): the size IS disclosed, annually, in the subsidiary summary (the first research
      // said it was not).
      text: "Tata's Natural Alchemy (Tata Harper) was acquired: the merger completed on 2022-10-27 and it is consolidated from 31 Oct 2022. It makes and sells in the US (Whiting, Vermont), so its revenue is never a Korean export.",
      size: "₩8,942mn in FY2022 after the close (about two months); ₩39,227mn in FY2023, ₩35,065mn in FY2024, ₩35,044mn in FY2025 (subsidiary revenue before eliminations; no pro-forma disclosed)",
      source: "FY2022 report I and note 38 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20230309001368; FY2024 and FY2025 notes 1.3",
    },
    {
      id: "ap-2023-restated",
      marker: "R",
      // Dated by the first report that restated it (H1 2024, filed 2024-08-14).
      date: { from: "2024-08-14", to: "2024-08-14" },
      precision: "day",
      markerQuarter: "2023-Q2",
      lines: [`${D}.asia`, `${D}.north_america`, `${D}.other`, `${D}.korea`],
      kind: "restatement",
      effect: "note",
      label: "2023 interim geography restated; 1Q23 never re-presented",
      text: "The H1 2024 and Q3 2024 reports restated the 2023 interim geography (H1 2023 Korea ₩1,114,840mn → ₩1,084,283mn, Asia ₩554,154mn → ₩599,769mn, North America ₩157,147mn → ₩142,089mn; Other unchanged). 1Q23 was reproduced unchanged, so 1Q23 and 2Q23 are not separable: they are held, and H1 2023 is compared with H1 2022 as a half.",
      source: `${DART("20240814002094")} and ${DART("20241114001073")} note 4 [prior columns] against ${DART("20230814001440")} and ${DART("20231114001116")}`,
    },
    {
      id: "ap-jincheon",
      marker: "O",
      // Added by the Release 3 review (2026-10-03): the ap-events and ap_parent research knew of this transfer (the
      // parent series notes it as "not adjusted") but declared no event. Re-read from the local KIND copy of the FY2023
      // report: I.라 lists "2023. 08. 당사의 진천공장 사업부문에 대하여 농업회사법인 (주)오설록농장과의 영업양수도"
      // beside the 2019-10 Osulloc and 2021-09 Estra transfers; II, the production tables' footnote 주3, includes the
      // Jincheon green-tea plant only through July 2023; X (대주주와의 자산양수도) gives 영업양도 on 2023.08.01 to
      // 농업회사법인 (주)오설록농장 (계열회사), consideration 5,628,882,828원, the business being green-tea production and
      // packing (녹차제품 생산·포장 사업). Osulloc Farm is the holding company's subsidiary (Amorepacific Group, 98.6%),
      // so the business left the consolidated group too. The plant's own revenue is not disclosed; nothing is derived.
      // The rule gives 3Q23–3Q24 on the three Korea lines, none of them compared: parent Korea 37 → 32, DART Korea
      // 19 → 17, IR Korea 5 → 4 like-for-like quarters. Marker O: the second transfer to an Osulloc company.
      date: { from: "2023-08-01", to: "2023-08-01" },
      precision: "day",
      lines: [`${P}.korea`, `${D}.korea`, `${I}.korea`],
      kind: "perimeter_out",
      effect: "withhold",
      withholds: { from: "2023-Q3", to: "2024-Q3" },
      label: "Jincheon green-tea production transferred out on 2023-08-01 (Korea only)",
      text: "Part of the Jincheon plant business — green-tea production and packing, with its assets, liabilities and staff — was transferred on 2023-08-01 to Osulloc Farm, a subsidiary of the holding company (Amorepacific Group), so it left this company and its consolidated group; the FY2023 production tables include the plant through July 2023. Korea only.",
      size: "Consideration ₩5,629mn; the business's revenue is not disclosed",
      source: "FY2023 report I.라 (mergers and business transfers), II (production tables, footnote 3) and X (transactions with the largest shareholder: business transfer) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20240307000683",
    },
    {
      id: "ap-goutal-merger",
      marker: "M",
      date: { from: "2023-10-01", to: "2023-12-31" },
      precision: "quarter",
      lines: [`${D}.other`, `${I}.emea`],
      kind: "note",
      effect: "note",
      label: "Goutal entity merged into Amorepacific Europe in 4Q23 (intra-group)",
      // OVERRIDE (ap-events skeptic): "₩13,721mn to the merger date" is an inference; the table prints the year column.
      text: "Annick Goutal S.A.S. was absorbed by Amorepacific Europe S.A.S. during 4Q23 and liquidated the same day — an intra-group merger, so no revenue left the group and it is not a break. The exact date is not stated.",
      size: "Goutal subsidiary revenue ₩12,299mn in FY2022 and ₩13,721mn in FY2023 (before eliminations)",
      source: "Q3 2023 report note 1 (31 subsidiaries incl. Goutal); FY2023 report I.가-1 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20240307000683; FY2024 note 1.4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20250317000456",
    },
    {
      id: "ap-cosrx",
      marker: "C",
      date: { from: "2024-04-30", to: "2024-04-30" },
      precision: "day",
      // OVERRIDE (history verifier): COSRX also enters IR Domestic and DART Korea (1Q25 deck, Domestic commentary).
      lines: [`${D}.asia`, `${D}.north_america`, `${D}.other`, `${D}.korea`, `${I}.americas`, `${I}.emea`, `${I}.other_asia`, `${I}.korea`],
      kind: "perimeter_in",
      effect: "withhold",
      withholds: { from: "2024-Q2", to: "2025-Q2" },
      label: "COSRX consolidated 2024-04-30",
      text: "COSRX was consolidated on 2024-04-30 (39.38% → 90.2%); before that it was an associate, with no revenue in any line. No regional split is disclosed: the decks book it in Americas, EMEA, Other Asia and Domestic. Not in the parent-only basis (COSRX is a subsidiary).",
      // OVERRIDE (ap-events skeptic, retry 2026-10-03; supersedes the earlier "shown only as printed, with its label"):
      // the ₩197,294mn / ₩60,799mn printed under 사업결합이 기초에 발생하였다고 가정할 경우 결합기업의 수익 is NOT shown.
      // The filing never states its period; it is repeated unchanged in the H1, 9M and FY2024 reports, under the FY
      // label it is smaller than May–Dec post-close revenue (₩389,382mn), and its arithmetic fits the Jan–Apr
      // pre-acquisition stub — so printing it as any period's revenue would assert what the filing does not say. No
      // Jan–Apr figure is derived from it either (the history verifier's ₩103,342mn stays withdrawn). The size before
      // the close is the disclosed FY2023 figure from the associate note (re-read: FY2024 report, 관계기업 요약재무정보,
      // prior-year column — revenue 486,714, operating profit 164,038, net income 130,042).
      size: "₩93,952mn for May–Jun 2024 and ₩389,382mn for May–Dec 2024 after the close; ₩456,246mn in FY2025 (subsidiary revenue). Before the close, as an associate: ₩486,714mn of revenue in FY2023.",
      // The decks book it in the overseas regions too (1Q25 p.9: Americas up 79% with the COSRX consolidation effect;
      // 4Q24 p.7: Other Asia), which confirms the IR lines' window.
      source: "H1 2024 report note 25 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20240814001221; FY2024 notes 38 and the associate note (FY2023 revenue) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20250317000456; FY2025 note 1.3; 1Q25 deck p.9 and 4Q24 deck p.7 (COSRX in the overseas regions)",
    },
    {
      id: "ap-japan-ir",
      marker: "J",
      // Dated by the deck that first printed the restatement (3Q25, 2025-11-13).
      date: { from: "2025-11-13", to: "2025-11-13" },
      precision: "day",
      markerQuarter: "2024-Q1",
      lines: [`${I}.other_asia`],
      kind: "restatement",
      effect: "note",
      label: "Other Asia restated for a Japan revenue-recognition change (2024 onward)",
      text: "A Japan revenue-recognition change applied from 3Q25 restated Other Asia for 1Q24–2Q25 (1Q24 ₩83.5bn → ₩80.1bn … 2Q25 ₩125.3bn → ₩121.3bn); total revenue was not restated, and 2023 was never restated, so 2024 against 2023 is not like-for-like.",
      source: `${IR}/2025/11/13/AP_3Q25_EN_vff.pdf p.5 footnote 3; ${IR}/2026/02/06/AP_4Q25_EN_vff.pdf p.4 footnote 3`,
    },
    {
      id: "ap-label-2024",
      marker: "R",
      date: { from: "2024-10-01", to: "2024-12-31" },
      precision: "quarter",
      lines: [`${D}.other`, `${P}.other`],
      kind: "note",
      effect: "note",
      label: "Label changes only (기타 → 기타지역)",
      // OVERRIDE (ap-events skeptic): the 기타 → 기타지역 claim holds for the CONSOLIDATED note only; the parent note
      // alternates 기타부문 / 기타지역 / 기타.
      text: "The consolidated note prints 기타지역 in the FY2024 and FY2025 annual reports and 기타 in every interim report; the parent note alternates 기타부문 (FY2023–3Q24), 기타지역 (FY2024–H1 2025, FY2025) and 기타 (3Q25 onward). Label changes only; the figures roll forward unchanged.",
      source: "FY2024 report note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20250317000456; FY2025 report note 4 — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20260318001026",
    },
    {
      id: "ap-goutal-exit",
      marker: "G",
      // OVERRIDE (ap-events skeptic, 2026-10-02): do NOT narrow to 4Q25–4Q26. The decks date only the one-off exit costs
      // (4Q25), not when Goutal's revenue stopped, and do not rule out wind-down sales in 2026; the whole of 2025 is
      // taken and the window stays 1Q25–4Q26 (the judged spec as written). Re-open if a later filing dates it.
      // Confirmed by the retry (2026-10-03): no Q1/H1/Q3 report for 2024–2026 has a per-subsidiary revenue table, the
      // Goutal entity itself was absorbed by Amorepacific Europe in 4Q23 (intra-group, ap-goutal-merger), and only the
      // 4Q25 deck mentions the exit — so the quarter its revenue stopped cannot be pinned and the window is not
      // narrowed. MAINTENANCE: if wind-down sales ran into 2026, the rule would extend past 4Q26; revisit before 3Q26+
      // filings are added.
      date: { from: "2025-01-01", to: "2025-12-31" },
      precision: "year",
      markerQuarter: "2025-Q4",
      lines: [`${D}.other`, `${I}.emea`],
      kind: "perimeter_out",
      effect: "withhold",
      withholds: { from: "2025-Q1", to: "2026-Q4" },
      label: "Goutal business terminated (one-off costs booked 4Q25); the quarter its revenue stopped is not disclosed",
      text: "The Goutal fragrance business was terminated in 2025: the 4Q25 deck books one-off costs, including personnel costs, from exiting it, in the Western Region. No filing or deck says when its revenue stopped or how large it was in 2025; it is described as a termination, not a sale.",
      size: "Goutal revenue ₩12.3bn in FY2022 and ₩13.7bn in FY2023 (subsidiary summary); not shown separately for FY2024–FY2025 (inside Amorepacific Europe S.A.S., ₩60.7bn and ₩74.9bn)",
      source: `${IR}/2026/02/06/AP_4Q25_EN_vff.pdf p.3, p.8 (KR deck p.3, p.8: 구딸 사업 종료); FY2024 and FY2025 notes 1.3`,
    },
    {
      id: "ap-goutal-korea",
      marker: "G",
      // Added by the ap-events skeptic (retry 2026-10-03, missed item): Goutal also sold in Korea through the parent —
      // the FY2022 domestic cosmetics narrative names 구딸, and the separate related-party note shows the parent buying
      // ₩1,497mn from Annick Goutal S.A.S in FY2022 (selling it ₩623mn). Re-read from the FY2022 KIND copy. A NOTE on
      // the Korea lines, not a withholding: the parent's perimeter did not change, no Korea line is compared, and the
      // Korean size is not disclosed.
      date: { from: "2025-01-01", to: "2025-12-31" },
      precision: "year",
      markerQuarter: "2025-Q4",
      lines: [`${P}.korea`, `${D}.korea`, `${I}.korea`],
      kind: "note",
      effect: "note",
      label: "The Goutal exit may touch Korea too (products sold through the parent); size not disclosed",
      text: "Goutal products were also sold in Korea through the parent: the FY2022 report names Goutal among its domestic cosmetics brands, and the parent bought ₩1,497mn of goods from Annick Goutal S.A.S. that year. How much of the 2025 exit falls in Korea is not disclosed.",
      source: "FY2022 report II (domestic cosmetics) and separate note 34 (related-party transactions) — https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20230309001368",
    },
    {
      id: "ap-ir-2026-labels",
      marker: "R",
      date: { from: "2026-04-01", to: "2026-06-30" },
      precision: "quarter",
      lines: [`${I}.greater_china`, `${I}.other_asia`, `${I}.korea`],
      kind: "note",
      effect: "note",
      label: "2Q26 relabels, same definitions",
      text: "From 2Q26 Greater China is labelled North Asia (Mainland China, Hong Kong SAR, Taiwan), Other Asia Japan & APAC, and Domestic Business Korea Business; the 2Q25 comparatives carry over unchanged.",
      source: `${IR}/2026/07/29/AP_2Q26_EN.pdf p.4 footnote 3, p.5`,
    },
  ],
  windows: [
    {
      id: "ap-ir-other-asia-2023",
      lines: [`${I}.other_asia`],
      from: "2023-Q1",
      to: "2023-Q4",
      why: "2023 Other Asia is on the basis before the Japan revenue-recognition change and was never restated, while 2024 onward is restated.",
      source: `${IR}/2025/11/13/AP_3Q25_EN_vff.pdf p.5 footnote 3`,
    },
  ],
  notes: [
    "Sizes of acquisitions and exits are printed beside the chart as facts; they are never netted out of any figure.",
    "Innisfree and Etude are Amorepacific Holdings companies, not this company's brands; Innisfree products sold through this company's overseas subsidiaries are inside its overseas lines.",
    "One basis per chart: the DART note and the IR deck allocate the same revenue differently (DART Korea ₩1,197.0bn against IR Korea Business ₩1,237.2bn in H1 2026).",
  ],
  notShown: [
    "Korea is never set against exports: it has no destination.",
    "The IR 2015–2022 regions and the 2023-geography IR Asia (another allocation of the same years), and the 2014–2016 DART taxonomy with China on its own (it predates the customs bank).",
  ],
  // Corrected against the filings again on 2026-10-03 (the retry skeptics and the Release 3 review; 323001d, f3c780d);
  // the 3Q26 points added 2026-11-21 (`reviewed` stays the date of the full re-derivation): both notes print the quarter (three-month columns, their 3Q25 columns within ₩1mn of
  // the points already here), and the 3Q26 deck's p.5 (₩bn, one decimal).
  reviewed: "2026-10-03",
  sources: [
    { what: "Parent-only revenue by region, every Q1/H1/9M/FY report 2014–2026 (KIND copies)", url: "https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20260814001885", where: "separate note 4, revenue by region (H1 2026 shown)" },
    { what: "3Q26 revenue by region, parent-only and consolidated (three-month columns)", url: DART("20261116001414"), where: "3Q26 quarterly report: separate note 4, consolidated note 4" },
    { what: "Consolidated geographic note, 2016–2026", url: DART("20260814002449"), where: "consolidated note 4 (H1 2026 shown)" },
    { what: "IR regional tables 1Q23–3Q26", url: `${IR}/2026/10/28/AP_3Q26_EN.pdf`, where: "3Q26 deck p.5 (and each quarter's deck)" },
    { what: "COSRX business combination", url: "https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20240814001221", where: "H1 2024 report note 25" },
    { what: "Tata Harper acquisition", url: "https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=20230309001368", where: "FY2022 report I, note 38" },
    { what: "Goutal exit costs", url: `${IR}/2026/02/06/AP_4Q25_EN_vff.pdf`, where: "4Q25 deck p.3, p.8" },
  ],
};
