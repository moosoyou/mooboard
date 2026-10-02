// GENERATED from the verified research by the session generator
// (scratchpad/r23-research/gen, not committed: its inputs are session scratch).
// This file is now the durable copy. Edit by hand only with a source; every
// correction a skeptic pass made is written below as an explicit, commented
// OVERRIDE, and corrections win over the first transcription.
import "server-only";
import type { BucketKey } from "../tradeCodes";
import type { CompanyHistoryRecord, HistoryAnchor, HistoryPoint, HistorySeries, WorldOnlyComparator } from "./types";

/**
 * Kolmar Korea (161890.KS), the KOREA PARENT (Kolmar Korea, separate
 * statements), by customer-location lines of its geographic note:
 *
 *  · parent cosmetics revenue = customers in Korea + outside Korea,
 *    2017Q3–2026Q2 with an H1 2017 year-to-date anchor (the default line),
 *    set against Korea's total cosmetics exports to the World as a stand-in:
 *    more than 92% of it goes to Korea-located brand owners, who export;
 *    toothpaste is outside it to 3Q19 and inside it from 4Q19 (the 2020
 *    restatement), and leaves again on 2026-11-02;
 *  · parent sales to customers outside Korea, the same span, set against the
 *    same World total (3–7% of parent revenue; includes sales to Kolmar's own
 *    plants abroad);
 *  · parent China, listed and never compared: 46–96% of it is sales to
 *    Kolmar's own Beijing and Wuxi plants.
 *
 * Whether the geographic split follows customer domicile or ship-to is never
 * stated. Both compared lines are typed World-only.
 */

const ALL: BucketKey[] = ["skincare", "functional", "makeup", "sheet_masks", "other"];
const DART = (rcpNo: string) => `https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${rcpNo}`;

const PARENT_REVENUE: HistoryPoint[] = [
  { q: "2017-H1", krwMn: 244_959.5, how: "restated", flag: "half", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814000926 separate note 19 (prior-period column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814000926 separate note 19 (prior-period column)", derivation: "Korea 232,847.6 + outside Korea 12,111.9", note: "Year-to-date anchor (H1 2017), from the H1 2018 report's comparative." },
  { q: "2017-Q3", krwMn: 114_128, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20181114000965 separate note 19 (prior-period column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814000926 note 19 (prior-period column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20181114000965 separate note 19 (prior-period column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814000926 note 19 (prior-period column)", derivation: "Korea 105,295.3 + outside Korea 8,832.7", note: "Toothpaste excluded (in the pharma division until Aug 2020)." },
  { q: "2017-Q4", krwMn: 130_456.9, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190329003108 separate note 25 (prior-period column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20181114000965 note 19 (prior-period column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190329003108 separate note 25 (prior-period column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20181114000965 note 19 (prior-period column)", derivation: "Korea 121,940.4 + outside Korea 8,516.5", note: "Toothpaste excluded (in the pharma division until Aug 2020)." },
  { q: "2018-Q1", krwMn: 156_407.9, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190514001045 separate note 20 (prior-period column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190514001045 separate note 20 (prior-period column)", derivation: "Korea 146,749.4 + outside Korea 9,658.5", note: "Toothpaste excluded (in the pharma division until Aug 2020)." },
  { q: "2018-Q2", krwMn: 193_035.5, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814000926 separate note 19 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190514001045 note 20 (prior-period column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814000926 separate note 19 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190514001045 note 20 (prior-period column)", derivation: "Korea 179,695.5 + outside Korea 13,340", note: "Toothpaste excluded (in the pharma division until Aug 2020)." },
  { q: "2018-Q3", krwMn: 177_402.7, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20181114000965 separate note 19 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814000926 note 19 (current column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20181114000965 separate note 19 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814000926 note 19 (current column)", derivation: "Korea 157,391.6 + outside Korea 20,011.1", note: "Toothpaste excluded (in the pharma division until Aug 2020)." },
  { q: "2018-Q4", krwMn: 170_500.9, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190329003108 separate note 25 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20181114000965 note 19 (current column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190329003108 separate note 25 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20181114000965 note 19 (current column)", derivation: "Korea 158,726.2 + outside Korea 11,774.7", note: "Toothpaste excluded (in the pharma division until Aug 2020)." },
  { q: "2019-Q1", krwMn: 174_658.3, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190514001045 separate note 20 (current column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190514001045 separate note 20 (current column)", derivation: "Korea 163,045.6 + outside Korea 11,612.7", note: "Toothpaste excluded (in the pharma division until Aug 2020)." },
  { q: "2019-Q2", krwMn: 192_060.1, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190814000983 separate note 20 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190514001045 note 20 (current column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190814000983 separate note 20 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190514001045 note 20 (current column)", derivation: "Korea 182,606.4 + outside Korea 9,453.7", note: "Toothpaste excluded (in the pharma division until Aug 2020)." },
  { q: "2019-Q3", krwMn: 139_341.4, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20191114001550 separate note 21 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190814000983 note 20 (current column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20191114001550 separate note 21 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190814000983 note 20 (current column)", derivation: "Korea 130,897.6 + outside Korea 8,443.8", note: "Toothpaste excluded (in the pharma division until Aug 2020)." },
  { q: "2019-Q4", krwMn: 164_900.2, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210318001200 separate note 27 (prior-period column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20201116002013 note 21 (prior-period column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210318001200 separate note 27 (prior-period column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20201116002013 note 21 (prior-period column)", derivation: "Korea 161,603.7 + outside Korea 3,296.5", note: "Restated to include toothpaste." },
  { q: "2020-Q1", krwMn: 172_604.7, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210514001506 separate note 22 (prior-period column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210514001506 separate note 22 (prior-period column)", derivation: "Korea 164,420 + outside Korea 8,184.7", note: "Restated to include toothpaste." },
  { q: "2020-Q2", krwMn: 160_883.5, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210817002111 separate note 22 (prior-period column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210514001506 note 22 (prior-period column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210817002111 separate note 22 (prior-period column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210514001506 note 22 (prior-period column)", derivation: "Korea 157,236.2 + outside Korea 3,647.3", note: "Restated to include toothpaste." },
  { q: "2020-Q3", krwMn: 138_229.7, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20201116002013 separate note 21 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210817002111 note 22 (prior-period column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20201116002013 separate note 21 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210817002111 note 22 (prior-period column)", derivation: "Korea 131,258.9 + outside Korea 6,970.8", note: "Restated to include toothpaste." },
  { q: "2020-Q4", krwMn: 137_482.7, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210318001200 separate note 27 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20201116002013 note 21 (current column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210318001200 separate note 27 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20201116002013 note 21 (current column)", derivation: "Korea 130,937.1 + outside Korea 6,545.6" },
  { q: "2021-Q1", krwMn: 172_374.1, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210514001506 separate note 22 (current column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210514001506 separate note 22 (current column)", derivation: "Korea 163,060 + outside Korea 9,314.1" },
  { q: "2021-Q2", krwMn: 170_192.8, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210817002111 separate note 22 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210514001506 note 22 (current column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210817002111 separate note 22 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210514001506 note 22 (current column)", derivation: "Korea 170,130.9 + outside Korea 61.9" },
  { q: "2021-Q3", krwMn: 141_840, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20211115001620 separate note 22 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210817002111 note 22 (current column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20211115001620 separate note 22 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210817002111 note 22 (current column)", derivation: "Korea 136,674.6 + outside Korea 5,165.4" },
  { q: "2021-Q4", krwMn: 148_416.6, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220317001031 separate note 27 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20211115001620 note 22 (current column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220317001031 separate note 27 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20211115001620 note 22 (current column)", derivation: "Korea 141,481.3 + outside Korea 6,935.3" },
  { q: "2022-Q1", krwMn: 179_448.1, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220516001954 separate note 22 (current column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220516001954 separate note 22 (current column)", derivation: "Korea 174,496.5 + outside Korea 4,951.6" },
  { q: "2022-Q2", krwMn: 205_791.1, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220816002498 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220516001954 note 22 (current column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220816002498 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220516001954 note 22 (current column)", derivation: "Korea 199,810.1 + outside Korea 5,981" },
  { q: "2022-Q3", krwMn: 175_482.3, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20221114002701 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220816002498 note 23 (current column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20221114002701 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220816002498 note 23 (current column)", derivation: "Korea 170,345 + outside Korea 5,137.3" },
  { q: "2022-Q4", krwMn: 163_924.1, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240321001772 separate note 27 (prior-period column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20221114002701 note 23 (current column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240321001772 separate note 27 (prior-period column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20221114002701 note 23 (current column)", derivation: "Korea 159,180.8 + outside Korea 4,743.3" },
  { q: "2023-Q1", krwMn: 201_754.7, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230512001394 separate note 23 (current column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230512001394 separate note 23 (current column)", derivation: "Korea 196,385.6 + outside Korea 5,369.1" },
  { q: "2023-Q2", krwMn: 254_405.9, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230814003077 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230512001394 note 23 (current column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230814003077 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230512001394 note 23 (current column)", derivation: "Korea 248,891.1 + outside Korea 5,514.8" },
  { q: "2023-Q3", krwMn: 186_091.7, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20231114002768 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230814003077 note 23 (current column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20231114002768 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230814003077 note 23 (current column)", derivation: "Korea 178,236.3 + outside Korea 7,855.4" },
  { q: "2023-Q4", krwMn: 214_503.1, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240321001772 separate note 27 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20231114002768 note 23 (current column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240321001772 separate note 27 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20231114002768 note 23 (current column)", derivation: "Korea 201,296.2 + outside Korea 13,206.9" },
  { q: "2024-Q1", krwMn: 247_796.1, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240516001645 separate note 23 (current column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240516001645 separate note 23 (current column)", derivation: "Korea 237,571.6 + outside Korea 10,224.5" },
  { q: "2024-Q2", krwMn: 296_999.4, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240814002200 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240516001645 note 23 (current column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240814002200 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240516001645 note 23 (current column)", derivation: "Korea 285,537.3 + outside Korea 11,462.1" },
  { q: "2024-Q3", krwMn: 273_647.9, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20241114001418 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240814002200 note 23 (current column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20241114001418 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240814002200 note 23 (current column)", derivation: "Korea 259,127.7 + outside Korea 14,520.2" },
  { q: "2024-Q4", krwMn: 241_225.6, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250318001173 separate note 29 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20241114001418 note 23 (current column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250318001173 separate note 29 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20241114001418 note 23 (current column)", derivation: "Korea 224,083.5 + outside Korea 17,142.1" },
  { q: "2025-Q1", krwMn: 274_328, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250515002436 separate note 23 (current column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250515002436 separate note 23 (current column)", derivation: "Korea 252,882.6 + outside Korea 21,445.4" },
  { q: "2025-Q2", krwMn: 328_144.6, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814003001 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250515002436 note 23 (current column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814003001 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250515002436 note 23 (current column)", derivation: "Korea 303,971 + outside Korea 24,173.6" },
  { q: "2025-Q3", krwMn: 321_983.3, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20251114001172 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814003001 note 23 (current column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20251114001172 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814003001 note 23 (current column)", derivation: "Korea 293,671.4 + outside Korea 28,311.9" },
  { q: "2025-Q4", krwMn: 268_296.5, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260318001196 separate note 28 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20251114001172 note 23 (current column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260318001196 separate note 28 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20251114001172 note 23 (current column)", derivation: "Korea 251,655.4 + outside Korea 16,641.1" },
  { q: "2026-Q1", krwMn: 343_046.5, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260514000877 separate note 23 (current column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260514000877 separate note 23 (current column)", derivation: "Korea 315,285.8 + outside Korea 27,760.7" },
  { q: "2026-Q2", krwMn: 430_401.2, how: "derived", source: "Customers in Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002721 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260514000877 note 23 (current column); outside Korea: https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002721 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260514000877 note 23 (current column)", derivation: "Korea 402,534.5 + outside Korea 27,866.7" },
];
const PARENT_REVENUE_ANCHORS: HistoryAnchor[] = [
  { label: "H1 2025", krwMn: 602_472.6, sumOf: ["2025-Q1", "2025-Q2"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814003001 separate income statement (Release 1's figure)" },
  { label: "H1 2026", krwMn: 773_447.7, sumOf: ["2026-Q1", "2026-Q2"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002721 separate note 23 (current column; total 773,447,684 thousand won)" },
];
const PARENT_ABROAD: HistoryPoint[] = [
  { q: "2017-H1", krwMn: 12_111.9, how: "restated", flag: "half", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814000926 separate note 19 (prior-period column)", note: "Year-to-date anchor (H1 2017), from the H1 2018 report's comparative." },
  { q: "2017-Q3", krwMn: 8_832.7, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20181114000965 separate note 19 (prior-period column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814000926 note 19 (prior-period column)", derivation: "9M17−H117" },
  { q: "2017-Q4", krwMn: 8_516.5, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190329003108 separate note 25 (prior-period column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20181114000965 note 19 (prior-period column)", derivation: "FY17−9M17" },
  { q: "2018-Q1", krwMn: 9_658.5, how: "restated", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190514001045 separate note 20 (prior-period column)" },
  { q: "2018-Q2", krwMn: 13_340, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814000926 separate note 19 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190514001045 note 20 (prior-period column)", derivation: "H118−1Q18" },
  { q: "2018-Q3", krwMn: 20_011.1, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20181114000965 separate note 19 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814000926 note 19 (current column)", derivation: "9M18−H118" },
  { q: "2018-Q4", krwMn: 11_774.7, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190329003108 separate note 25 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20181114000965 note 19 (current column)", derivation: "FY18−9M18" },
  { q: "2019-Q1", krwMn: 11_612.7, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190514001045 separate note 20 (current column)" },
  { q: "2019-Q2", krwMn: 9_453.7, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190814000983 separate note 20 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190514001045 note 20 (current column)", derivation: "H119−1Q19" },
  { q: "2019-Q3", krwMn: 8_443.8, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20191114001550 separate note 21 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190814000983 note 20 (current column)", derivation: "9M19−H119" },
  // OVERRIDE (Kolmar history skeptic): flag the 2019Q4 foreign total as suspect — it absorbs the same −3.5bn
  // 'Other' re-classification that nulls 'Other'. The research left it unflagged.
  { q: "2019-Q4", krwMn: 3_296.5, how: "derived", flag: "suspect", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210318001200 separate note 27 (prior-period column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20201116002013 note 21 (prior-period column)", derivation: "FY19−9M19 [TP-in restated]", note: "Absorbs the −₩3.5bn re-classification of 'Other' between 9M19 and FY2019 (Q1–Q3 2019 were ₩11.6bn, ₩9.5bn and ₩8.4bn). Held." },
  { q: "2020-Q1", krwMn: 8_184.7, how: "restated", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210514001506 separate note 22 (prior-period column)" },
  { q: "2020-Q2", krwMn: 3_647.3, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210817002111 separate note 22 (prior-period column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210514001506 note 22 (prior-period column)", derivation: "H120−1Q20 [TP-in restated]" },
  { q: "2020-Q3", krwMn: 6_970.8, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20201116002013 separate note 21 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210817002111 note 22 (prior-period column)", derivation: "9M20−H120 [TP-in restated]" },
  { q: "2020-Q4", krwMn: 6_545.6, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210318001200 separate note 27 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20201116002013 note 21 (current column)", derivation: "FY20−9M20" },
  // Research flag: suspect (within-year re-classification).
  { q: "2021-Q1", krwMn: 9_314.1, how: "printed", flag: "suspect", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210514001506 separate note 22 (current column)", note: "Re-classified within H1 2021 (China 1Q21 ₩6.3bn is above H1 2021 ₩3.2bn). Held." },
  // Research flag: suspect (within-year re-classification).
  { q: "2021-Q2", krwMn: 61.9, how: "derived", flag: "suspect", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210817002111 separate note 22 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210514001506 note 22 (current column)", derivation: "H121−1Q21 (suspect: within-year reclass; use H1 21 YTD 9,376 instead)", note: "Re-classified within H1 2021: the derived quarter is ₩0.06bn. Held." },
  { q: "2021-Q3", krwMn: 5_165.4, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20211115001620 separate note 22 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210817002111 note 22 (current column)", derivation: "9M21−H121" },
  { q: "2021-Q4", krwMn: 6_935.3, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220317001031 separate note 27 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20211115001620 note 22 (current column)", derivation: "FY21−9M21" },
  { q: "2022-Q1", krwMn: 4_951.6, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220516001954 separate note 22 (current column)" },
  { q: "2022-Q2", krwMn: 5_981, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220816002498 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220516001954 note 22 (current column)", derivation: "H122−1Q22" },
  { q: "2022-Q3", krwMn: 5_137.3, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20221114002701 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220816002498 note 23 (current column)", derivation: "9M22−H122" },
  { q: "2022-Q4", krwMn: 4_743.3, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240321001772 separate note 27 (prior-period column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20221114002701 note 23 (current column)", derivation: "FY22−9M22" },
  { q: "2023-Q1", krwMn: 5_369.1, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230512001394 separate note 23 (current column)" },
  { q: "2023-Q2", krwMn: 5_514.8, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230814003077 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230512001394 note 23 (current column)", derivation: "H123−1Q23" },
  { q: "2023-Q3", krwMn: 7_855.4, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20231114002768 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230814003077 note 23 (current column)", derivation: "9M23−H123" },
  { q: "2023-Q4", krwMn: 13_206.9, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240321001772 separate note 27 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20231114002768 note 23 (current column)", derivation: "FY23−9M23" },
  { q: "2024-Q1", krwMn: 10_224.5, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240516001645 separate note 23 (current column)" },
  { q: "2024-Q2", krwMn: 11_462.1, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240814002200 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240516001645 note 23 (current column)", derivation: "H124−1Q24" },
  { q: "2024-Q3", krwMn: 14_520.2, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20241114001418 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240814002200 note 23 (current column)", derivation: "9M24−H124" },
  { q: "2024-Q4", krwMn: 17_142.1, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250318001173 separate note 29 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20241114001418 note 23 (current column)", derivation: "FY24−9M24" },
  { q: "2025-Q1", krwMn: 21_445.4, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250515002436 separate note 23 (current column)" },
  { q: "2025-Q2", krwMn: 24_173.6, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814003001 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250515002436 note 23 (current column)", derivation: "H125−1Q25" },
  { q: "2025-Q3", krwMn: 28_311.9, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20251114001172 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814003001 note 23 (current column)", derivation: "9M25−H125" },
  { q: "2025-Q4", krwMn: 16_641.1, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260318001196 separate note 28 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20251114001172 note 23 (current column)", derivation: "FY25−9M25" },
  { q: "2026-Q1", krwMn: 27_760.7, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260514000877 separate note 23 (current column)" },
  { q: "2026-Q2", krwMn: 27_866.7, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002721 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260514000877 note 23 (current column)", derivation: "H126−1Q26" },
];
const PARENT_ABROAD_ANCHORS: HistoryAnchor[] = [
  { label: "FY2022", krwMn: 20_813, sumOf: ["2022-Q1", "2022-Q2", "2022-Q3", "2022-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240321001772 separate note 27 (prior-period column)" },
  { label: "FY2023", krwMn: 31_946.2, sumOf: ["2023-Q1", "2023-Q2", "2023-Q3", "2023-Q4"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240321001772 separate note 27 (current column); equals the business section's export column from FY2023" },
  { label: "H1 2026", krwMn: 55_627.4, sumOf: ["2026-Q1", "2026-Q2"], source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002721 separate note 23 (current column)" },
];
const PARENT_CHINA: HistoryPoint[] = [
  { q: "2017-H1", krwMn: 5_246.7, how: "restated", flag: "half", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814000926 separate note 19 (prior-period column)", note: "Year-to-date anchor (H1 2017), from the H1 2018 report's comparative." },
  { q: "2017-Q3", krwMn: 3_344.1, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20181114000965 separate note 19 (prior-period column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814000926 note 19 (prior-period column)", derivation: "9M17−H117" },
  { q: "2017-Q4", krwMn: 4_741.2, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190329003108 separate note 25 (prior-period column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20181114000965 note 19 (prior-period column)", derivation: "FY17−9M17" },
  { q: "2018-Q1", krwMn: 4_124.1, how: "restated", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190514001045 separate note 20 (prior-period column)" },
  { q: "2018-Q2", krwMn: 8_665.7, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814000926 separate note 19 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190514001045 note 20 (prior-period column)", derivation: "H118−1Q18" },
  { q: "2018-Q3", krwMn: 10_610.3, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20181114000965 separate note 19 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20180814000926 note 19 (current column)", derivation: "9M18−H118" },
  { q: "2018-Q4", krwMn: 6_949.7, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190329003108 separate note 25 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20181114000965 note 19 (current column)", derivation: "FY18−9M18" },
  { q: "2019-Q1", krwMn: 5_026.3, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190514001045 separate note 20 (current column)" },
  { q: "2019-Q2", krwMn: 3_771.9, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190814000983 separate note 20 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190514001045 note 20 (current column)", derivation: "H119−1Q19" },
  { q: "2019-Q3", krwMn: 2_794.4, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20191114001550 separate note 21 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20190814000983 note 20 (current column)", derivation: "9M19−H119" },
  { q: "2019-Q4", krwMn: 3_853.3, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210318001200 separate note 27 (prior-period column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20201116002013 note 21 (prior-period column)", derivation: "FY19−9M19 [TP-in restated]" },
  { q: "2020-Q1", krwMn: 2_076.4, how: "restated", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210514001506 separate note 22 (prior-period column)" },
  { q: "2020-Q2", krwMn: 2_340.2, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210817002111 separate note 22 (prior-period column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210514001506 note 22 (prior-period column)", derivation: "H120−1Q20 [TP-in restated]" },
  { q: "2020-Q3", krwMn: 3_589.4, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20201116002013 separate note 21 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210817002111 note 22 (prior-period column)", derivation: "9M20−H120 [TP-in restated]" },
  { q: "2020-Q4", krwMn: 4_138.8, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210318001200 separate note 27 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20201116002013 note 21 (current column)", derivation: "FY20−9M20" },
  { q: "2021-Q1", krwMn: 6_319.3, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210514001506 separate note 22 (current column)" },
  // The research nulled this negative derived quarter; the value as filed is kept and held, as every other
  // negative derived quarter on the board is (one rule).
  { q: "2021-Q2", krwMn: -3_103.5, how: "derived", flag: "suspect", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210817002111 separate note 22 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210514001506 note 22 (current column)", derivation: "H1 2021 3,215.7 − 1Q21 6,319.3", note: "Negative derived quarter (a re-classification within H1 2021). Held." },
  { q: "2021-Q3", krwMn: 573.1, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20211115001620 separate note 22 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20210817002111 note 22 (current column)", derivation: "9M21−H121" },
  { q: "2021-Q4", krwMn: 2_448.7, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220317001031 separate note 27 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20211115001620 note 22 (current column)", derivation: "FY21−9M21" },
  { q: "2022-Q1", krwMn: 1_984.1, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220516001954 separate note 22 (current column)" },
  { q: "2022-Q2", krwMn: 1_900.8, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220816002498 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220516001954 note 22 (current column)", derivation: "H122−1Q22" },
  { q: "2022-Q3", krwMn: 580.1, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20221114002701 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20220816002498 note 23 (current column)", derivation: "9M22−H122" },
  { q: "2022-Q4", krwMn: 1_010.8, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240321001772 separate note 27 (prior-period column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20221114002701 note 23 (current column)", derivation: "FY22−9M22" },
  { q: "2023-Q1", krwMn: 1_446.2, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230512001394 separate note 23 (current column)" },
  { q: "2023-Q2", krwMn: 1_853.6, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230814003077 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230512001394 note 23 (current column)", derivation: "H123−1Q23" },
  { q: "2023-Q3", krwMn: 940.1, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20231114002768 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20230814003077 note 23 (current column)", derivation: "9M23−H123" },
  { q: "2023-Q4", krwMn: 966.9, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240321001772 separate note 27 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20231114002768 note 23 (current column)", derivation: "FY23−9M23" },
  { q: "2024-Q1", krwMn: 2_436.6, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240516001645 separate note 23 (current column)" },
  { q: "2024-Q2", krwMn: 2_158.6, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240814002200 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240516001645 note 23 (current column)", derivation: "H124−1Q24" },
  { q: "2024-Q3", krwMn: 1_227.1, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20241114001418 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20240814002200 note 23 (current column)", derivation: "9M24−H124" },
  { q: "2024-Q4", krwMn: 883.6, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250318001173 separate note 29 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20241114001418 note 23 (current column)", derivation: "FY24−9M24" },
  { q: "2025-Q1", krwMn: 2_414.2, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250515002436 separate note 23 (current column)" },
  { q: "2025-Q2", krwMn: 3_667.7, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814003001 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250515002436 note 23 (current column)", derivation: "H125−1Q25" },
  { q: "2025-Q3", krwMn: 789.7, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20251114001172 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814003001 note 23 (current column)", derivation: "9M25−H125" },
  { q: "2025-Q4", krwMn: 1_037.4, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260318001196 separate note 28 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20251114001172 note 23 (current column)", derivation: "FY25−9M25" },
  { q: "2026-Q1", krwMn: 2_861, how: "printed", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260514000877 separate note 23 (current column)" },
  { q: "2026-Q2", krwMn: 2_917.1, how: "derived", source: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002721 separate note 23 (current column) minus https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260514000877 note 23 (current column)", derivation: "H126−1Q26" },
];

const ODM_SERIES: (HistorySeries & { comparator: WorldOnlyComparator })[] = [
  {
    id: "kolmar-korea.parent.revenue",
    companyId: "kolmar-korea",
    basis: "parent_separate",
    lineId: "revenue",
    label: "Korea parent cosmetics revenue (한국콜마㈜, separate)",
    comparator: { link: "proxy", mapping: "proxy", regions: ["WORLD"] },
    buckets: ALL,
    compared: true,
    note: "The parent's cosmetics revenue, summed from its customer-location lines (Korea + outside Korea); it includes rental income and, from 4Q19, toothpaste (HS 3306, outside the cosmetics basket, size not disclosed).",
    throughQuarter: "2026-Q2",
    points: PARENT_REVENUE,
    anchors: PARENT_REVENUE_ANCHORS,
  },
  {
    id: "kolmar-korea.parent.abroad",
    companyId: "kolmar-korea",
    basis: "parent_separate",
    lineId: "abroad",
    label: "Parent sales to customers outside Korea",
    comparator: { link: "shipment", mapping: "composite", regions: ["WORLD"] },
    buckets: ALL,
    compared: true,
    note: "Every foreign column of the parent's geographic note (China, US, Canada, France, Other over the years), summed; includes sales to Kolmar's own plants abroad. The 9M25 taxonomy change reconciles exactly. The 2020 toothpaste restatement moves it by ₩0.06bn at most, so it is not a break here.",
    throughQuarter: "2026-Q2",
    points: PARENT_ABROAD,
    anchors: PARENT_ABROAD_ANCHORS,
  },
  {
    id: "kolmar-korea.parent.china",
    companyId: "kolmar-korea",
    basis: "parent_separate",
    lineId: "china",
    label: "China (parent)",
    comparator: { link: "none" },
    buckets: ALL,
    compared: false,
    notCompared: "China (parent): not compared — 46–96% of it is sales to Kolmar's own Beijing and Wuxi plants (separate related-party notes, 2018–2026), so it would chart Kolmar's internal supply, not demand.",
    note: "Customers located in China, as the parent's note prints them; inside the outside-Korea line.",
    throughQuarter: "2026-Q2",
    points: PARENT_CHINA,
  },
];

export const KOLMAR_HISTORY: CompanyHistoryRecord = {
  companyId: "kolmar-korea",
  name: "Kolmar Korea",
  ticker: "161890.KS",
  throughQuarter: "2026-Q2",
  defaultBasis: "parent_separate",
  header:
    "The ODM rule: the Korea parent is set against Korea's total cosmetics exports to the World. Whether its geographic split follows customer domicile or ship-to is never stated.",
  limit: "More than 92% of Kolmar's revenue goes to Korea-located brand owners, who do the exporting; its link to customs data is indirect by construction.",
  views: [
    {
      basis: "parent_separate",
      chip: "Korea parent (Kolmar Korea) · separate statements · basis of the split not stated",
      note: "Quarters are first quarters as printed and year-to-date differences; the geographic notes are in thousand won, divided down to ₩mn.",
      lines: [
        { id: "revenue", label: "Korea parent cosmetics revenue", series: ["kolmar-korea.parent.revenue"] },
        { id: "abroad", label: "Parent sales abroad", series: ["kolmar-korea.parent.abroad"] },
        { id: "china", label: "China (parent)", series: ["kolmar-korea.parent.china"] },
      ],
      total: "kolmar-korea.parent.revenue",
    },
  ],
  series: ODM_SERIES,
  events: [
    {
      id: "kolmar-toothpaste-in",
      marker: "P",
      // A basis boundary in the declared line: ex-toothpaste through 3Q19, toothpaste included from 4Q19 (the
      // restated comparatives). Dated at the first day of the new basis, the rule withholds exactly 4Q19–3Q20.
      date: { from: "2019-10-01", to: "2019-10-01" },
      precision: "day",
      lines: ["kolmar-korea.parent.revenue"],
      kind: "restatement",
      effect: "withhold",
      withholds: { from: "2019-Q4", to: "2020-Q3" },
      label: "Toothpaste moved into parent cosmetics (restated from 9M19)",
      text: "Toothpaste moved from the parent's pharma division into cosmetics in Aug 2020, with 9M19 to H1 2020 restated (FY2019 +₩23.4bn, almost all Korea-located customers). The line excludes it to 3Q19 and includes it from 4Q19, so comparisons spanning the boundary are withheld.",
      size: "Restatement deltas: 9M19 +₩16.5bn, FY2019 +₩23.4bn, 1Q20 +₩6.7bn, H1 2020 +₩13.5bn (toothpaste revenue itself is never disclosed)",
      source: `${DART("20201116002013")} II footnote 주3; ${DART("20210318001200")} separate note 27`,
    },
    {
      id: "kolmar-pharma-sale",
      marker: "N",
      date: { from: "2020-12-28", to: "2020-12-28" },
      precision: "day",
      lines: ["kolmar-korea.parent.revenue"],
      kind: "note",
      effect: "note",
      label: "Pharma CMO division sold 2020-12-28 (outside the cosmetics lines)",
      text: "The parent's pharma CMO division was sold to IMM Rosegold 4 PEF on 2020-12-28 (₩336.3bn; FY2019 division revenue ₩166.5bn). It was never inside the cosmetics lines.",
      source: "KIND acptno 20200527000596 (영업양도 결정); " + DART("20210318001200"),
    },
    {
      id: "kolmar-taxonomy-9m25",
      marker: "N",
      date: { from: "2025-07-01", to: "2025-09-30" },
      precision: "quarter",
      lines: ["kolmar-korea.parent.abroad", "kolmar-korea.parent.china"],
      kind: "taxonomy",
      effect: "note",
      label: "Foreign columns re-cut in the 9M25 report (reconciles exactly)",
      text: "From the 9M25 report the parent's split reads Korea / France / China / Other (before: Korea / China / US / Canada / Other), restated back to 9M24; the old and new foreign totals reconcile exactly.",
      source: `${DART("20251114001172")} separate note 23; ${DART("20260318001196")} separate note 28`,
    },
    {
      id: "kolmar-hg",
      marker: "N",
      // OVERRIDE (Kolmar history skeptic): the H&G deal closed 2026-02-28 for ₩22.4bn (H1 2026 consolidated note 32),
      // not 2026-03-03 for ₩19.5bn (the planned values in the 2026-01-30 decision filing).
      date: { from: "2026-02-28", to: "2026-02-28" },
      precision: "day",
      lines: ["kolmar-korea.parent.revenue"],
      kind: "note",
      effect: "note",
      label: "Kolmar UX bought H&G's cosmetics plant business 2026-02-28 (a subsidiary)",
      text: "Kolmar UX acquired H&G's cosmetics manufacturing business on 2026-02-28 for ₩22.4bn — a subsidiary event, not on the parent lines.",
      size: "Consideration ₩22,439mn",
      source: `${DART("20260814002721")} consolidated note 32`,
    },
    {
      id: "kolmar-mod",
      marker: "N",
      date: { from: "2026-01-01", to: "2026-06-30" },
      precision: "half",
      markerQuarter: "2026-Q2",
      lines: ["kolmar-korea.parent.revenue"],
      kind: "note",
      effect: "note",
      label: "MOD Materials sold in H1 2026 (a subsidiary)",
      // Kolmar history skeptic: the filings disagree on its consolidation year (2021 per the 9M22 footnote, 2022 per
      // the 1Q26 footnote); recorded as a conflict, not resolved.
      text: "MOD Materials (domestic raw materials) was sold in H1 2026; the filings disagree on whether it was consolidated in 2021 or 2022. A subsidiary, not on the parent lines.",
      source: `${DART("20260814002721")} II footnote 주2; ${DART("20220816002498")} II footnote`,
    },
    {
      id: "kolmar-toothpaste-out",
      marker: "P",
      date: { from: "2026-11-02", to: "2026-11-02" },
      precision: "day",
      lines: ["kolmar-korea.parent.revenue"],
      kind: "future",
      effect: "withhold",
      withholds: { from: "2026-Q4", to: "2027-Q4" },
      label: "Toothpaste leaves the parent on 2026-11-02",
      text: "The toothpaste business transfers to the affiliate Kolmar Orals on 2026-11-02 (board approval 2026-03-11): the reverse of the 2020 change.",
      size: "Transfer value ₩14,135mn; the business's revenue is not disclosed",
      source: DART("20261001000180") + " (특수관계인에대한영업양도, 2026-10-01)",
    },
  ],
  windows: [],
  notes: [
    "Not compared: parent China (mostly Kolmar's own plants), parent US to 2Q25 (its intra-group share is unknown, mostly under ₩3bn a quarter), France from 4Q24 (a customer-domicile line with three year-on-year points), and the plant lines (Wuxi, Beijing, US, Canada: local production).",
    "The old 'Other' column was mostly France from about 2H23 (60% of FY2024, 74% of H1 2025); it is never spread across Asian destinations.",
    "The business section's broad export column (2016Q1–2023Q3) is about twice the customer-location total and another definition: never spliced.",
  ],
  reviewed: "2026-10-02",
  sources: [
    { what: "Parent geographic note (customer location), 2017–2026", url: DART("20260814002721"), where: "H1 2026 half-year report, separate note 23 (each period's report)" },
    { what: "Toothpaste restatement", url: DART("20201116002013"), where: "9M 2020 report, II footnote 주3" },
    { what: "Toothpaste transfer to Kolmar Orals", url: DART("20261001000180"), where: "특수관계인에대한영업양도, 2026-10-01" },
  ],
};
