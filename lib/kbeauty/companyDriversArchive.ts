import { COMPANY_DRIVERS, type CompanyDriver } from "./companyDrivers";

/**
 * Every company record that has LEFT the board, kept exactly as it stood —
 * never overwritten, never edited. Client-safe data, no I/O.
 *
 * WHY. The Companies tab's quarter not yet filed weighs each line by the
 * filed comparison's base period, and those weights come from the record
 * (companyDrivers.ts), not from the customs bank. The bank is append-only and
 * vintaged, so the MARKET side of a past day's reading is rebuilt exactly from
 * it (companyFold.nowcastAsOf); the lines and weights only if the record that
 * was on the board that day still exists — this file — and the register as it
 * stood that day (each event added later carries `declared`;
 * companyFold.registerAsOf). Together with each record's `firstDisclosure`,
 * that is what a quarter-by-quarter record will be built from: the reading on
 * the customs data published before the company's first disclosure, beside
 * the figure it then filed. A day before QUARTER_METHOD_FROM is rebuilt under
 * the current method, not the one then on the board. Nothing here is on
 * screen.
 *
 * THE PROCEDURE, at every re-transcription (a company files a new period):
 *  1. Copy the record as it is on the board — unchanged, its own
 *     `firstDisclosure` included — into COMPANY_DRIVERS_ARCHIVE, with `until`,
 *     the last KST day it was on the board (the day before the new record
 *     ships). Write it as a LITERAL (paste the JSON of the record as it
 *     stands), never by referring to or spreading the live constants it was
 *     built from (CUSTOMERS, the category objects, the bucket lists …): a
 *     later edit to those would move the archived weights silently.
 *  2. Save the same JSON as lib/kbeauty/__tests__/data/archive/
 *     <companyId>-<period label, spaces as hyphens>.json ("apr-2Q26.json",
 *     "vt-H1-2026.json"); the tests hold each archived entry equal to its
 *     file, so an edit anywhere that moves an archived record fails them.
 *  3. Only then replace the record in companyDrivers.ts with the new period,
 *     declaring the new period's `firstDisclosure`.
 * An archived record is never edited afterwards, even to correct it: a
 * correction is a new record on the board, and the old one stays what the
 * board showed. The tests hold the archive to this shape (one entry per
 * company and period, older than the company's record on the board, in date
 * order, each equal to its committed JSON).
 */
export interface ArchivedDriver {
  record: CompanyDriver;
  /** The last KST day this record was on the board, "2026-11-10". */
  until: string;
}

/**
 * Oldest first per company. The first re-transcription (3Q26 filings,
 * transcribed 2026-11-21) archived the records it replaced: CLIO, Manyo and
 * Silicon2, shipped on 2026-11-21, so their `until` is 2026-11-20, the last
 * day they were on the board; those entries are now fixed for good. Its second
 * part archived d'Alba's and Cosmecca's H1 2026 records (held until a filed
 * comparison could carry the letter of the customs entry its months hold,
 * companyEntries.ts), Amorepacific's, LG H&H's and Cosmax's H1 2026 records,
 * and Kolmar Korea's, C&C International's, iFamily SC's and Genic's. Their `until` is the day before that part ships: set
 * to 2026-11-20 for a ship on 2026-11-21, and moved to the day before the
 * real ship day, in the same change, if it ships later.
 */
export const COMPANY_DRIVERS_ARCHIVE: readonly ArchivedDriver[] = [
  // clio 2Q26: replaced by its 3Q26 record (transcribed 2026-11-21).
  {
    until: "2026-11-20",
    record: {
      "companyId": "clio",
      "name": "CLIO Cosmetics",
      "nameKo": "클리오",
      "ticker": "237880.KQ",
      "exchange": "KOSDAQ",
      "kind": "brand",
      "current": {
        "label": "2Q26",
        "from": "2026-04",
        "to": "2026-06"
      },
      "prior": {
        "label": "2Q25",
        "from": "2025-04",
        "to": "2025-06"
      },
      "basis": "IR deck 'overseas and regional sales' (해외 및 지역별 매출), consolidated, preliminary; 2Q25 restated by the company onto the 2Q26 taxonomy in the same table. Korean duty-free counts as OVERSEAS in the IR and sits somewhere inside Greater China + EMEA + Other (not disclosed where). Totals tie to DART three-month revenue.",
      "total": {
        "current": 86805,
        "prior": 82130
      },
      "regionalSplit": "disclosed",
      "lines": [
        {
          "id": "domestic",
          "label": "Domestic, excluding Korean duty-free (국내)",
          "current": 45718,
          "prior": 41575,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "note": "DART's Korea vs foreign split (basis not stated; duty-free evidently in Korea) was ₩45.8bn → ₩49.1bn, +7.1%."
        },
        {
          "id": "asia",
          "label": "Asia: Japan, Southeast Asia (아시아)",
          "current": 14857,
          "prior": 18294,
          "mapping": "composite",
          "regions": [
            "JP",
            "ASEAN"
          ],
          "exportLinked": true,
          "note": "No split for 2Q26. 2Q25 on the old taxonomy: Japan ₩10.98bn + Southeast Asia ₩7.31bn. The latest Japan-only figure is 1Q26: ₩6.31bn, −36% YoY. The deck cites a restructuring of Japan distribution. Japan revenue is booked through subsidiaries CLIO Japan and KIWAMI (transfer pricing)."
        },
        {
          "id": "greater_china",
          "label": "Greater China: China, Taiwan, Hong Kong (중화권)",
          "current": 10614,
          "prior": 7960,
          "mapping": "composite",
          "regions": [
            "CN",
            "HK",
            "TW"
          ],
          "exportLinked": true,
          "note": "May contain up to ₩1.35bn of 2Q25 Korean duty-free (derived bound). Deck drivers: goodal on Douyin, POYA in Taiwan, Don Quijote in Hong Kong."
        },
        {
          "id": "north_america",
          "label": "North America: US, Canada (북미)",
          "current": 9088,
          "prior": 5762,
          "mapping": "approximate",
          "regions": [
            "US"
          ],
          "exportLinked": true,
          "outside": "Canada, in Rest of world",
          "note": "No US/Canada split; no duty-free inside (the restated 2Q25 equals the old North America). Deck drivers: CLIO mascara on Amazon, Healing Bird at Ulta."
        },
        {
          "id": "emea",
          "label": "EMEA",
          "current": 3541,
          "prior": 3138,
          "mapping": "none",
          "regions": [],
          "exportLinked": true,
          "notComparedWhy": "Not compared: the IR deck counts Korean duty-free (domestic sales to travellers) as overseas and books it somewhere in Greater China, EMEA and Other. EMEA and Other together held at least ₩3.03bn of 2Q25 duty-free (derived) against EMEA's whole 2Q25 base of ₩3.14bn, so the filing cannot rule out that almost all of EMEA is domestic duty-free rather than exports; no location is given for 2Q26.",
          "note": "No country split, and the deck does not define EMEA."
        },
        {
          "id": "other",
          "label": "Other countries (기타 국가)",
          "current": 2988,
          "prior": 5402,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "note": "Undefined, and holds part of Korean duty-free (domestic sales to travellers), so it gets no export comparison."
        }
      ],
      "categories": {
        "groups": [
          {
            "id": "eye_lip",
            "label": "Eye and lip makeup",
            "buckets": [
              "makeup"
            ],
            "compared": true,
            "weight": {
              "prior": 47.04,
              "current": 49.75
            }
          },
          {
            "id": "base",
            "label": "Base makeup",
            "buckets": [
              "makeup",
              "functional"
            ],
            "compared": true,
            "weight": {
              "prior": 24.99,
              "current": 23.16
            },
            "note": "Powders and non-SPF bases are Makeup; SPF cushions, BB and CC are Functional & sun care under the customs rulings. The split is not disclosed, so both lines are summed."
          },
          {
            "id": "skincare",
            "label": "Skincare (goodal, Dermatory)",
            "buckets": [
              "skincare",
              "functional"
            ],
            "compared": true,
            "weight": {
              "prior": 25.3,
              "current": 24.74
            },
            "note": "Functional SKUs (dark-spot serum, sun line) go to Functional & sun care; claim status not checked."
          },
          {
            "id": "other",
            "label": "Other (Healing Bird hair, TYPE NUMBER body)",
            "buckets": [
              "other"
            ],
            "compared": false,
            "weight": {
              "prior": 2.66,
              "current": 2.35
            },
            "note": "Immaterial."
          }
        ],
        "weightsBasis": "DART II-2 category mix (% of revenue): FY2025 stands in for the 2Q25 base, which is not disclosed by quarter; H1 2026 for the current period.",
        "rationale": "Weighted, because summing makeup, skincare and functional exports unweighted would make the comparator mostly skincare (Korea's national mix) for a company whose revenue is about half eye and lip makeup."
      },
      "sources": [
        {
          "what": "Region table 2Q25 vs 2Q26 with shares and YoY",
          "url": "https://www.cliocosmetic.com/uploads/%5B%ED%81%B4%EB%A6%AC%EC%98%A4%5D%202026%EB%85%84%202%EB%B6%84%EA%B8%B0%20%EC%8B%A4%EC%A0%81%EB%B0%9C%ED%91%9C%20%EC%9E%90%EB%A3%8C.pdf",
          "where": "2Q26 IR deck p.6"
        },
        {
          "what": "Region definitions and drivers by region",
          "url": "https://www.cliocosmetic.com/uploads/%5B%ED%81%B4%EB%A6%AC%EC%98%A4%5D%202026%EB%85%84%202%EB%B6%84%EA%B8%B0%20%EC%8B%A4%EC%A0%81%EB%B0%9C%ED%91%9C%20%EC%9E%90%EB%A3%8C.pdf",
          "where": "2Q26 IR deck p.8"
        },
        {
          "what": "2Q25 on the old taxonomy, with duty-free inside overseas",
          "url": "https://www.cliocosmetic.com/uploads/%5B%ED%81%B4%EB%A6%AC%EC%98%A4%5D%202025%EB%85%84%202%EB%B6%84%EA%B8%B0%20%EC%8B%A4%EC%A0%81%EB%B0%9C%ED%91%9C%20IR%20%EC%9E%90%EB%A3%8C_250813.pdf",
          "where": "2Q25 IR deck p.7"
        },
        {
          "what": "1Q26 on the old taxonomy: Japan, Southeast Asia, duty-free",
          "url": "https://www.cliocosmetic.com/uploads/%5B%ED%81%B4%EB%A6%AC%EC%98%A4%5D%202026%EB%85%84%201%EB%B6%84%EA%B8%B0%20%EC%8B%A4%EC%A0%81%EB%B0%9C%ED%91%9C%20IR%20%EC%9E%90%EB%A3%8C.pdf",
          "where": "1Q26 IR deck p.6"
        },
        {
          "what": "Three-month Korea/foreign split; category mix FY2024, FY2025, H1 2026",
          "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814004258",
          "where": "[기재정정] H1 2026 half-year report, consolidated note 4; II-2"
        }
      ],
      "firstDisclosure": {
        "date": "2026-08-13",
        "kind": "preliminary",
        "what": "Preliminary consolidated results (연결재무제표기준영업(잠정)실적(공정공시))",
        "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260813900811"
      },
      "customers": {
        "basis": "consolidated",
        "measure": "largest",
        "current": {
          "state": "value",
          "period": "H1 2026",
          "pct": 35.74,
          "krwMn": 59030.8,
          "how": "derived",
          "derived": "₩59,030,832k ÷ consolidated revenue ₩165,153,041,056 = 35.74%"
        },
        "prior": {
          "state": "value",
          "period": "H1 2025",
          "pct": 31.58,
          "krwMn": 51936.8,
          "how": "derived",
          "derived": "₩51,936,843k ÷ consolidated revenue ₩164,465,536,031 = 31.58%"
        },
        "notes": [
          "The H1 2026 note prints one '주요 고객' row without a count; that it is one customer rests on the H1 2025 report (one customer, ₩51,937mn) and the Q1 2026 report (one customer in each quarter).",
          "On the card's quarterly basis (derived: half-year less Q1): 2Q26 ₩29,507,879k, 33.99% of 2Q26 revenue; 2Q25 ₩23,877,717k, 29.07%.",
          "Parent basis: 37.50% against 32.36% of parent revenue (derived)."
        ],
        "sources": [
          {
            "what": "Major customer ₩59,030,832k (H1 2026) and ₩51,936,843k (H1 2025); consolidated revenue (the amendment changed notes 12 and 35 only)",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814004258",
            "where": "H1 2026 half-year report [기재정정]: consolidated note 4 (영업부문); separate note 4; consolidated income statement"
          },
          {
            "what": "One customer at 10% or more, ₩51,937mn (H1 2024: one, ₩56,177mn)",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814001809",
            "where": "H1 2025 half-year report, consolidated note 4.3"
          },
          {
            "what": "One customer in Q1 2026 (₩29,522,953k) and Q1 2025 (₩28,059,126k)",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260513000622",
            "where": "Q1 2026 quarterly report, consolidated note 4.3"
          }
        ]
      },
      "confidence": "verified",
      "caveats": [
        "Quarterly on purpose: Japan stopped being a separate line in 2Q26, and 2Q is the only period printed for both years on the new taxonomy. On a coarser common split (1Q26 + 2Q26 decks), 1H reads, in KRW, North America +43.4%, Asia −21.0%, and Greater China + EMEA + Other + duty-free +5.9%.",
        "Duty-free sits inside IR overseas, so IR overseas growth (+1.3%) differs from DART foreign growth (+3.9%).",
        "No own factories: made in Korea by ODMs (Cosmax, C&C International, Kolmar Korea, Intercos Korea, Coco), so exports leave Korea.",
        "A customer at 35.7% of H1 2026 revenue is unnamed."
      ],
      "reviewed": "2026-10-01"
    },
  },
  // manyo H1 2026: replaced by its 3Q26 record (transcribed 2026-11-21).
  {
    until: "2026-11-20",
    record: {
      "companyId": "manyo",
      "name": "Manyo Factory",
      "nameKo": "마녀공장",
      "ticker": "439090.KQ",
      "exchange": "KOSDAQ",
      "kind": "brand",
      "current": {
        "label": "H1 2026",
        "from": "2026-01",
        "to": "2026-06"
      },
      "prior": {
        "label": "H1 2025",
        "from": "2025-01",
        "to": "2025-06"
      },
      "basis": "Consolidated revenue by geographic market (note 15(3)), H1 2026 with H1 2025 in the same table on the same four lines; the H1 2025 report shows identical figures. Korea equals domestic sales and the three overseas lines sum to export sales in both periods, so it reads as sales destination (an inference; the basis is not stated). Nearly all sales are booked by the Korean parent.",
      "total": {
        "current": 52725,
        "prior": 58562.7
      },
      "regionalSplit": "disclosed",
      "lines": [
        {
          "id": "korea",
          "label": "Korea (국내)",
          "current": 17848.1,
          "prior": 21404.1,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "note": "Domestic."
        },
        {
          "id": "asia",
          "label": "Asia (아시아)",
          "current": 20861.6,
          "prior": 20494.2,
          "mapping": "composite",
          "regions": [
            "JP",
            "CN",
            "HK",
            "TW",
            "ASEAN",
            "ME"
          ],
          "exportLinked": true,
          "outside": "India and the rest of South Asia, in Rest of world",
          "note": "The company's Asia includes the Middle East and India (2024 deck-to-filing ties). Stale context only: in 3Q24 year-to-date, Japan was ₩23.50bn of a ₩37.21bn Asia (63%), China 28% and other Asia & Middle East 9%. The unweighted export sum is China-heavy, so it is not the company's mix."
        },
        {
          "id": "north_america",
          "label": "North America (북미)",
          "current": 9442.6,
          "prior": 11128.9,
          "mapping": "approximate",
          "regions": [
            "US"
          ],
          "exportLinked": true,
          "outside": "Canada (and possibly Mexico), in Rest of world; the Canada share is unknown",
          "note": "Manyo Factory US LLC, set up 2026-01-22, booked ₩0.73bn of H1 2026 revenue (entity level)."
        },
        {
          "id": "other",
          "label": "Other (기타)",
          "current": 4572.7,
          "prior": 5535.5,
          "mapping": "composite",
          "regions": [
            "EU27",
            "UK",
            "RUCA"
          ],
          "exportLinked": true,
          "outside": "Australia, a destination of its own; New Zealand and the rest of Oceania, Latin America, Türkiye and non-EU Europe, in Rest of world",
          "note": "Europe including Russia, on the 2024 convention (an inference that it still holds)."
        }
      ],
      "categories": {
        "groups": [
          {
            "id": "all_lines",
            "label": "Cleansing, ampoules and serums, skincare",
            "buckets": [
              "skincare",
              "functional",
              "other"
            ],
            "compared": true,
            "note": "Cleansing oils are 3304.99 (Skincare, or Functional), surfactant foams 3401.30 (Other cosmetics); serums and skincare are Skincare, or Functional with a whitening or anti-wrinkle claim."
          }
        ],
        "rationale": "Exports by product line are disclosed (cleansing 49%, ampoules and serums 31%, skincare 12%), but cleansing splits between Skincare and Other cosmetics in undisclosed proportions, so no defensible weights exist; the three categories are summed. Other cosmetics also holds hair, perfume and soap, which dilutes it."
      },
      "sources": [
        {
          "what": "Revenue by geographic market, H1 2026 and H1 2025 (₩k)",
          "url": "https://dart.fss.or.kr/report/viewer.do?rcpNo=20260814002458&dcmNo=11533383&eleId=24&offset=329956&length=179034&dtd=dart4.xsd",
          "where": "H1 2026 half-year report, note 15(3)"
        },
        {
          "what": "Domestic / export sales and exports by product line",
          "url": "https://dart.fss.or.kr/report/viewer.do?rcpNo=20260814002458&dcmNo=11533383&eleId=13&offset=126790&length=15252&dtd=dart4.xsd",
          "where": "H1 2026 half-year report, II.4"
        },
        {
          "what": "H1 2025 geographic market (same figures, not restated)",
          "url": "https://dart.fss.or.kr/report/viewer.do?rcpNo=20250814003076&dcmNo=10770119&eleId=24&offset=266779&length=150736&dtd=dart4.xsd",
          "where": "H1 2025 half-year report, note 15(3)"
        },
        {
          "what": "H1 2025 domestic / export sales and exports by product line",
          "url": "https://dart.fss.or.kr/report/viewer.do?rcpNo=20250814003076&dcmNo=10770119&eleId=13&offset=93186&length=15266&dtd=dart4.xsd",
          "where": "H1 2025 half-year report, II.4"
        },
        {
          "what": "STALE context: 3Q24 year-to-date overseas by country",
          "url": "https://file.irgo.co.kr/data/BOARD/ATTACH_PDF/YAV55PJUUMPUUTNFFHB84XDH9JAKVACP20241125171937.pdf",
          "where": "Yuanta Corporate Day deck (2024-11-25) pp.4, 6, 10, 11"
        }
      ],
      "firstDisclosure": {
        "date": "2026-08-12",
        "kind": "preliminary",
        "what": "Preliminary consolidated results (연결재무제표기준영업(잠정)실적(공정공시))",
        "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260812900626"
      },
      "customers": {
        "basis": "consolidated",
        "measure": "largest",
        "current": {
          "state": "value",
          "period": "H1 2026",
          "pct": 20.64,
          "krwMn": 10884,
          "how": "stated",
          "derived": "Check: ₩10,883,986k ÷ revenue ₩52,725,030k = 20.64%"
        },
        "prior": {
          "state": "value",
          "period": "H1 2025",
          "pct": 18.09,
          "krwMn": 10596.5,
          "how": "stated",
          "derived": "Check: ₩10,596,484k ÷ revenue ₩58,562,694k = 18.09%"
        },
        "notes": [
          "The largest customer, A 사, is at 10% or more in both halves (both percentages printed in II.4).",
          "A second customer, B 사, was 14.22% of H1 2025 revenue (₩8,328,341k) and is listed '-' for H1 2026: not at 10% or more."
        ],
        "sources": [
          {
            "what": "A 사 ₩10,883,986k = 20.64% of H1 2026 revenue",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002458",
            "where": "H1 2026 half-year report, II.4 (판매경로 및 매출처)"
          },
          {
            "what": "A 사 ₩10,883,986k / ₩10,596,484k; B 사 '-' / ₩8,328,341k",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002458",
            "where": "H1 2026 half-year report, consolidated note 15(6) (separate note 15(5) identical)"
          },
          {
            "what": "A 사 18.09% and B 사 14.22% of H1 2025 revenue",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814003076",
            "where": "H1 2025 half-year report, II.4"
          },
          {
            "what": "A 사 ₩10,596,484k (H1 2024 ₩11,306,188k) and B 사 ₩8,328,341k (H1 2024 '-')",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814003076",
            "where": "H1 2025 half-year report, consolidated note 15(6)"
          }
        ]
      },
      "confidence": "verified",
      "caveats": [
        "Japan cannot be isolated: it sits inside Asia with China, Hong Kong, Taiwan, ASEAN, the Middle East and India; the last country figure is from 2024.",
        "A large channel shift: export online (own Amazon, Qoo10 and Rakuten stores, booked at retail price at sell-through) rose 32% while export offline fell 29%, so regional growth is partly a price-level and timing effect, not volume-comparable to customs.",
        "The largest customer (unnamed, region not given) was 20.64% of H1 2026 revenue against 18.09%; a second, 14.22% of H1 2025 revenue, is not at 10% or more in H1 2026.",
        "The quarter was weaker than the half: Q2 2026 revenue −18.6% YoY."
      ],
      "reviewed": "2026-10-01"
    },
  },
  // silicon2 H1 2026: replaced by its 3Q26 record (transcribed 2026-11-21).
  {
    until: "2026-11-20",
    record: {
      "companyId": "silicon2",
      "name": "Silicon2",
      "nameKo": "실리콘투",
      "ticker": "257720.KQ",
      "exchange": "KOSDAQ",
      "kind": "distributor",
      "current": {
        "label": "H1 2026",
        "from": "2026-01",
        "to": "2026-06"
      },
      "prior": {
        "label": "H1 2025",
        "from": "2025-01",
        "to": "2025-06"
      },
      "basis": "Consolidated revenue by country (note 4(1)), H1 2026 with its own H1 2025 comparative on the SAME named-country list. The H1 2025 report as first filed named Mexico instead of Russia; the H1 2026 comparative re-cuts it, so it is the like-for-like source. Customer location is supported by the Canada line, where Silicon2 has no entity of any kind; the basis is not stated.",
      "total": {
        "current": 749153.2,
        "prior": 510963.1
      },
      "regionalSplit": "disclosed",
      "lines": [
        {
          "id": "eu",
          "label": "EU (유럽연합)",
          "current": 249319.5,
          "prior": 147766.3,
          "mapping": "direct",
          "regions": [
            "EU27"
          ],
          "exportLinked": true,
          "note": "Exact bloc. Silicon2 ships to its own EU hubs (Netherlands, Poland) as exporter of record, so hub routing can put the customs destination in a different member state than the customer; the bloc total is unaffected only if hub stock is sold on inside the EU, which is not disclosed."
        },
        {
          "id": "us",
          "label": "United States (미국)",
          "current": 135004.8,
          "prior": 80534.3,
          "mapping": "direct",
          "regions": [
            "US"
          ],
          "exportLinked": true,
          "note": "Exact. US + Canada ties to the IR deck's North America."
        },
        {
          "id": "uk",
          "label": "United Kingdom (영국)",
          "current": 68751.7,
          "prior": 31025.2,
          "mapping": "direct",
          "regions": [
            "UK"
          ],
          "exportLinked": true,
          "note": "Exact. Boots UK was the largest named customer (4.08% of H1 2026 revenue)."
        },
        {
          "id": "uae",
          "label": "UAE (아랍에미리트)",
          "current": 34523,
          "prior": 38913.9,
          "mapping": "partial",
          "regions": [
            "ME"
          ],
          "exportLinked": true,
          "note": "One member of the Middle East region, and a re-export hub. The deck cites war effects (2Q26 Middle East −7.1%)."
        },
        {
          "id": "russia",
          "label": "Russia (러시아)",
          "current": 23782.6,
          "prior": 7691.3,
          "mapping": "partial",
          "regions": [
            "RUCA"
          ],
          "exportLinked": true,
          "note": "Russia only; Central Asia is in other countries. The Russia & Central Asia region is the better comparator because goods also route via Kazakhstan and Kyrgyzstan, and the Moscow subsidiary MOIDA LLC sells on."
        },
        {
          "id": "indonesia",
          "label": "Indonesia (인도네시아)",
          "current": 17072.3,
          "prior": 16334.2,
          "mapping": "partial",
          "regions": [
            "ASEAN"
          ],
          "exportLinked": true,
          "note": "One member of ASEAN-10. Sales to PT. Style Korean Indonesia, a 49% associate, were 97.8% of this line in H1 2026 and 90.0% in H1 2025; they are Silicon2's own Korean exports."
        },
        {
          "id": "canada",
          "label": "Canada (캐나다)",
          "current": 16522.2,
          "prior": 13635.5,
          "mapping": "none",
          "regions": [],
          "exportLinked": true,
          "note": "No comparison: Canada sits in Rest of world, a residual that does not represent it."
        },
        {
          "id": "malaysia",
          "label": "Malaysia (말레이시아)",
          "current": 14635.8,
          "prior": 18076.5,
          "mapping": "partial",
          "regions": [
            "ASEAN"
          ],
          "exportLinked": true,
          "note": "One member of ASEAN-10."
        },
        {
          "id": "other",
          "label": "Other countries (기타 국가)",
          "current": 174898.5,
          "prior": 136013.1,
          "mapping": "none",
          "regions": [],
          "exportLinked": true,
          "note": "Composition not disclosed, so no comparison. Derived from the IR deck (not disclosed as such), at least about a third is Latin America, Oceania and Africa, and the rest is spread across several regions; Japan sales go through an equity-accounted joint venture."
        },
        {
          "id": "korea",
          "label": "Korea (본사 소재지 국가)",
          "current": 14642.9,
          "prior": 20972.7,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "note": "Domestic. Close to, not equal to, the domestic wholesale figure in II.4."
        }
      ],
      "categories": {
        "groups": [
          {
            "id": "k_beauty",
            "label": "Third-party K-beauty (skincare, sun care, masks, makeup)",
            "buckets": [
              "skincare",
              "functional",
              "sheet_masks",
              "makeup"
            ],
            "compared": true,
            "note": "Top brands are skincare, sun care and mask led (medicube, Beauty of Joseon, Dr.Althea, Biodance, Anua, COSRX). Biodance's hydrogel masks are 3304.99, not the sheet-mask line."
          }
        ],
        "rationale": "A distributor with no product-category split disclosed; the comparator is HS 3304 plus sheet masks, unweighted. All cosmetics would be an equally defensible fallback (the difference is hair, soap and perfume)."
      },
      "sources": [
        {
          "what": "Revenue by country, H1 2026 and its H1 2025 comparative (₩)",
          "url": "https://dart.fss.or.kr/report/viewer.do?rcpNo=20260814003895&dcmNo=11538955&eleId=28&offset=527939&length=16838&dtd=dart4.xsd",
          "where": "H1 2026 half-year report, note 4(1)"
        },
        {
          "what": "H1 2025 revenue by country as first filed (Mexico named, Russia not)",
          "url": "https://dart.fss.or.kr/report/viewer.do?rcpNo=20250814001307&dcmNo=10764511&eleId=24&offset=419123&length=399070&dtd=dart4.xsd",
          "where": "H1 2025 half-year report, note 4(1)"
        },
        {
          "what": "Business lines, domestic/export, subsidiaries, related-party sales",
          "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814003895",
          "where": "H1 2026 half-year report, II.4, XII.1, related-party note"
        },
        {
          "what": "Quarterly IR regions and top-10 brands",
          "url": "https://www.siliconii.com/sub/sub05_02.php?boardid=data&mode=view&idx=40",
          "where": "2Q26 results deck pp.5, 6, 8"
        }
      ],
      "firstDisclosure": {
        "date": "2026-08-12",
        "kind": "preliminary",
        "what": "Preliminary consolidated results (연결재무제표기준영업(잠정)실적(공정공시))",
        "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260812900140"
      },
      "customers": {
        "basis": "consolidated",
        "measure": "largest_named",
        "current": {
          "state": "value",
          "period": "H1 2026",
          "pct": 4.08,
          "krwMn": 30563,
          "how": "stated",
          "named": [
            "Boots UK"
          ]
        },
        "prior": {
          "state": "value",
          "period": "H1 2025",
          "pct": 5.52,
          "krwMn": 28195,
          "how": "stated",
          "named": [
            "Orien Trade Group"
          ]
        },
        "notes": [
          "The largest named customer in II.4's per-business-unit lists, and a different customer in each half. No customer reached 10% of revenue in either half (note 4(2)).",
          "Whether any customer buys from more than one business unit is not disclosed, which bears on calling it the largest.",
          "The H1 2025 report prints Orien Trade Group at 5.52% in one table and 5.53% in another."
        ],
        "sources": [
          {
            "what": "Boots UK ₩30,563mn, 4.08% of revenue",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814003895",
            "where": "H1 2026 half-year report, II.4 마. (주요 매출처)"
          },
          {
            "what": "No external customer at 10% or more in H1 2026 or H1 2025",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814003895",
            "where": "H1 2026 half-year report, consolidated note 4(2); separate note 4(2)"
          },
          {
            "what": "Orien Trade Group ₩28,195mn, 5.52% of revenue (the table's footnote says customers at 5% or more; it also lists smaller ones)",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814001307",
            "where": "H1 2025 half-year report, II.4 마."
          }
        ]
      },
      "confidence": "verified",
      "caveats": [
        "Silicon2 is itself a large exporter of record, so its sales are partly INSIDE the Korea Customs series, especially for the EU, the US and the UK: company and market are not two independent signals.",
        "A three-stage inventory (domestic, at sea, overseas subsidiaries) rose 33% QoQ at 2Q26 as a precautionary build, so shipments can lead revenue.",
        "The UAE, Russia, Indonesia and Malaysia lines are single members of wider export regions.",
        "The 2Q26 Fact Sheet's English row labels are swapped (North America/Asia, CIS/South America); the Korean labels are right."
      ],
      "reviewed": "2026-10-01"
    },
  },
  // dalba-global H1 2026: replaced by its 3Q26 record (transcribed 2026-11-21).
  {
    until: "2026-11-20",
    record: {
      "companyId": "dalba-global",
      "name": "d'Alba Global",
      "nameKo": "달바글로벌",
      "ticker": "483650.KS",
      "exchange": "KOSPI",
      "kind": "brand",
      "current": {
        "label": "H1 2026",
        "from": "2026-01",
        "to": "2026-06"
      },
      "prior": {
        "label": "H1 2025",
        "from": "2025-01",
        "to": "2025-06"
      },
      "basis": "DART reviewed consolidated geography by customer location (H1 2026 note 26, with H1 2025 in the same table; the same H1 2025 figures in the H1 2025 report, note 25(3)). DART's 'other countries' is split, the same way in both years, into the company factsheet's unrounded regions (quarterly ₩mn, 1Q + 2Q), whose overseas total ties to DART foreign revenue within ₩3mn.",
      "total": {
        "current": 358102.9,
        "prior": 242132.6
      },
      "regionalSplit": "disclosed",
      "lines": [
        {
          "id": "korea",
          "label": "Korea (본사 소재지 국가)",
          "current": 98902.4,
          "prior": 97321.3,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "note": "Domestic."
        },
        {
          "id": "japan",
          "label": "Japan (일본)",
          "current": 72809.6,
          "prior": 47880.8,
          "mapping": "direct",
          "regions": [
            "JP"
          ],
          "exportLinked": true,
          "note": "Mostly booked by the Korean parent (Dalba Japan's own H1 2026 revenue was ₩1.06bn), so transfer pricing is a small factor. Sold both online (Qoo10, Rakuten and Amazon: up an average 4% in 2Q) and offline (+88% in 2Q, which the company attributes to expansion at Matsumoto Kiyoshi and AEON Mall), per the company's 2Q26 call notes; how customs attributes small-parcel exports by country is not verified (see caveats)."
        },
        {
          "id": "us",
          "label": "United States (미국)",
          "current": 50298,
          "prior": 18692.8,
          "mapping": "direct",
          "regions": [
            "US"
          ],
          "exportLinked": true,
          "note": "US only (Canada is the separate line below). Mostly parent-booked: DALBA USA's own H1 2026 revenue was ₩2.31bn."
        },
        {
          "id": "russia",
          "label": "Russia (러시아)",
          "current": 22978.5,
          "prior": 29304.5,
          "mapping": "partial",
          "regions": [
            "RUCA"
          ],
          "exportLinked": true,
          "note": "The export region also holds the five Central Asian states, while d'Alba books other CIS sales in Others. DALBA RUS (₩15.5bn own revenue) resells, so customs records shipments to it at transfer price. The company's call notes say about ₩3.0bn of a ₩7.0bn Gold Apple shipment slipped from late June into July."
        },
        {
          "id": "asean",
          "label": "ASEAN (in 기타 국가; company factsheet)",
          "current": 40382,
          "prior": 23892,
          "mapping": "direct",
          "regions": [
            "ASEAN"
          ],
          "exportLinked": true,
          "derived": "Factsheet 1Q + 2Q, management accounting",
          "note": "Singapore, Vietnam, Indonesia, Malaysia, the Philippines and others (factsheet note 3)."
        },
        {
          "id": "europe",
          "label": "Europe (in 기타 국가; company factsheet)",
          "current": 34327,
          "prior": 10400,
          "mapping": "composite",
          "regions": [
            "EU27",
            "UK"
          ],
          "exportLinked": true,
          "derived": "Factsheet 1Q + 2Q, management accounting",
          "outside": "non-EU Europe other than the UK, in Rest of world",
          "note": "Italy, the UK, Spain, Germany and others (factsheet note 2)."
        },
        {
          "id": "pan_china",
          "label": "Pan-China (in 기타 국가; company factsheet)",
          "current": 19547,
          "prior": 10105,
          "mapping": "composite",
          "regions": [
            "CN",
            "HK",
            "TW"
          ],
          "exportLinked": true,
          "derived": "Factsheet 1Q + 2Q, management accounting",
          "note": "Country list not given. DALBA (Shanghai), set up 2026-06-04, is not yet in the accounts; expect transfer-price effects from 2H26."
        },
        {
          "id": "canada",
          "label": "Canada (derived)",
          "current": 8788,
          "prior": 2304.2,
          "mapping": "none",
          "regions": [],
          "exportLinked": true,
          "derived": "Factsheet North America (USA + Canada) less DART United States",
          "note": "No comparison: Canada sits in Rest of world, a residual (Latin America, India, Africa, Oceania other than Australia, Türkiye) that does not represent it."
        },
        {
          "id": "others",
          "label": "Others (in 기타 국가; company factsheet)",
          "current": 10175,
          "prior": 2233,
          "mapping": "composite",
          "regions": [
            "AU",
            "ME",
            "RUCA",
            "ROW"
          ],
          "exportLinked": true,
          "derived": "Factsheet 1Q + 2Q, management accounting",
          "note": "Australia, India, CIS, the Middle East and Latin America, per the company's call notes."
        },
        {
          "id": "reconciliation",
          "label": "Factsheet-to-DART difference (derived)",
          "current": -104.6,
          "prior": -1,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "derived": "DART other countries less the factsheet lines",
          "note": "Rounding and basis: mostly factsheet Japan (₩72,703mn) against DART Japan (₩72,810mn)."
        }
      ],
      "categories": {
        "groups": [
          {
            "id": "skincare_sun",
            "label": "Mist serums, creams and sun care",
            "buckets": [
              "skincare",
              "functional"
            ],
            "compared": true,
            "weight": {
              "prior": 108285,
              "current": 192496
            },
            "note": "Mist serum and cream go to Skincare, or Functional & sun care with an MFDS functional claim (not checked per SKU); all SPF is functional in Korea."
          },
          {
            "id": "masks",
            "label": "Masks",
            "buckets": [
              "sheet_masks"
            ],
            "compared": true,
            "weight": {
              "prior": 10857,
              "current": 13070
            },
            "note": "Sheet masks only if nonwoven; hydrogel or wash-off masks fall under 3304.99 in the customs rulings. The type is not disclosed."
          },
          {
            "id": "other",
            "label": "Other cosmetics (undefined by the company)",
            "buckets": [
              "other"
            ],
            "compared": true,
            "weight": {
              "prior": 24757,
              "current": 51770
            },
            "note": "The company does not define the line; Other cosmetics (hair, body, cleansers) is a best fit."
          },
          {
            "id": "devices",
            "label": "Devices",
            "buckets": [],
            "compared": false,
            "weight": {
              "prior": 678,
              "current": 1454
            },
            "note": "Immaterial (under 1% of overseas revenue)."
          }
        ],
        "weightsBasis": "Company factsheet: overseas revenue by product, 1H25 and 1H26 (1Q + 2Q, ₩mn).",
        "rationale": "Weighted by d'Alba's own overseas product mix. No product split by region is disclosed, so every region uses the same category weights."
      },
      "sources": [
        {
          "what": "Geography by customer location, H1 2026 and H1 2025 (₩k)",
          "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814001262",
          "where": "H1 2026 half-year report, consolidated note 26"
        },
        {
          "what": "H1 2025 geography as first reported, with the customer-location basis",
          "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814002391",
          "where": "H1 2025 half-year report, consolidated note 25(3)"
        },
        {
          "what": "Export revenue by product line; subsidiaries' own revenue",
          "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814001262",
          "where": "II-2, II-4; consolidated note 1"
        },
        {
          "what": "Company factsheet (linked from its IR item 'Factsheet 2026.2Q'): quarterly regions in ₩mn with definitions; overseas revenue by product",
          "url": "https://docs.google.com/spreadsheets/d/1qQAReJfvupyRJFql22JOaE1SEUypeFG2g_OFIz7I5NY",
          "where": "Tab 'Quarterly Sales Breakdown by Region (Consolidated Basis)' (gid=235075117), 1Q and 2Q columns"
        },
        {
          "what": "Company 2Q26 call notes: 'Other' regions; the Gold Apple shipment timing",
          "url": "https://docs.google.com/spreadsheets/d/1qQAReJfvupyRJFql22JOaE1SEUypeFG2g_OFIz7I5NY",
          "where": "Call-notes tab (gid=784797876)"
        },
        {
          "what": "IR Book (ENG) regions, rounded ₩bn",
          "url": "https://www.dalbaglobal.com/_upload_files/20260818150934_0x.pdf",
          "where": "2Q26 IR Book p.17"
        }
      ],
      "firstDisclosure": {
        "date": "2026-08-13",
        "kind": "preliminary",
        "what": "Preliminary consolidated results (연결재무제표기준영업(잠정)실적(공정공시))",
        "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260813800135"
      },
      "customers": {
        "basis": "consolidated",
        "measure": "largest",
        "current": {
          "state": "value",
          "period": "H1 2026",
          "pct": 10.12,
          "krwMn": 36247.9,
          "how": "derived",
          "derived": "₩36,247,855k ÷ consolidated revenue ₩358,102,940,883 = 10.12%"
        },
        "prior": {
          "state": "below_threshold",
          "period": "H1 2025"
        },
        "notes": [
          "The H1 2026 note lists customer A without writing out the 10% threshold, so its place at 10% or more rests on the derived 10.12%. The same note shows it at ₩0 in H1 2025.",
          "Parent basis: 10.50% of H1 2026 parent revenue (derived)."
        ],
        "sources": [
          {
            "what": "Customer A ₩36,247,855k (H1 2026), ₩0 (H1 2025); consolidated revenue",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814001262",
            "where": "H1 2026 half-year report: consolidated note 26 (주요 고객); separate note 25; consolidated income statement"
          },
          {
            "what": "No external customer at 10% or more in H1 2025 or H1 2024",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814002391",
            "where": "H1 2025 half-year report, consolidated note 25(2); separate note 24(2)"
          }
        ]
      },
      "confidence": "verified",
      "caveats": [
        "Korea, Japan, US, Russia and the other-countries total are reviewed DART figures; ASEAN, Europe, Pan-China and Others are the company's unaudited management figures inside that total.",
        "Cross-border online exports (47.8% of H1 2026 revenue) may ship as small parcels under simplified export declarations, which could affect how customs attributes them by country; not verified.",
        "Transfer-price distortion matters mainly for Russia; Japan and US revenue is mostly booked by the parent.",
        "A customer at 10.1% of H1 2026 revenue (nil in H1 2025) is unnamed."
      ],
      "reviewed": "2026-10-01"
    },
  },
  // cosmecca H1 2026: replaced by its 3Q26 record (transcribed 2026-11-21).
  {
    until: "2026-11-20",
    record: {
      "companyId": "cosmecca",
      "name": "Cosmecca Korea",
      "nameKo": "코스메카코리아",
      "ticker": "241710.KQ",
      "exchange": "KOSDAQ",
      "kind": "odm",
      "current": {
        "label": "H1 2026",
        "from": "2026-01",
        "to": "2026-06"
      },
      "prior": {
        "label": "H1 2025",
        "from": "2025-01",
        "to": "2025-06"
      },
      "basis": "Entity. The parent's separate revenue and Englewood Lab Korea's own revenue, each split into external sales and sales inside the group (separate note 26-1); the other subsidiaries from note 1-3 (H1 2025 from the amended report, which changed only R&D cost); consolidation adjustments derived. Lines reconcile to consolidated revenue.",
      "total": {
        "current": 411222.8,
        "prior": 280100
      },
      "regionalSplit": "disclosed",
      "lines": [
        {
          "id": "parent",
          "label": "Korea parent, Cosmecca Korea (㈜코스메카코리아), external sales",
          "current": 301829.8,
          "prior": 163994.2,
          "mapping": "proxy",
          "regions": [
            "WORLD"
          ],
          "exportLinked": true,
          "derived": "Separate revenue (₩321.0bn / ₩184.3bn) less sales to group companies (₩19.21bn / ₩20.34bn)",
          "note": "Domestic sales were 87% of parent revenue; direct exports ₩40.8bn vs ₩33.2bn, Europe the largest. One customer grew from ₩2.3bn to ₩51.2bn (16.0% of parent revenue), about 38% of the rise in domestic sales."
        },
        {
          "id": "parent_intra",
          "label": "Parent sales to group companies (separate note 26-1)",
          "current": 19210,
          "prior": 20340,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "note": "Mostly inputs sold to Englewood Lab Korea (₩14.78bn / ₩16.74bn); eliminated in the consolidation adjustment below."
        },
        {
          "id": "englewood_korea",
          "label": "Englewood Lab Korea (㈜잉글우드랩코리아, Incheon plant), excluding sales to the parent",
          "current": 35088.1,
          "prior": 42474.7,
          "mapping": "proxy",
          "regions": [
            "US"
          ],
          "exportLinked": true,
          "derived": "Entity revenue (₩40.59bn / ₩43.18bn) less its sales to the parent (₩5.50bn / ₩0.71bn)",
          "note": "A Korean plant whose output is largely exported to Englewood's US customers; the US-export portion itself is not disclosed, so this is the closest separable stand-in. Englewood Lab's own filing: cross-border product exports $23.27mn vs $28.15mn (−17.4%), about 93% skincare; its largest US customer fell from $18.80mn to $10.25mn."
        },
        {
          "id": "englewood_korea_intra",
          "label": "Englewood Lab Korea sales to the parent",
          "current": 5500,
          "prior": 710,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "note": "Eliminated in the consolidation adjustment below."
        },
        {
          "id": "englewood_us",
          "label": "Englewood Lab, Inc. (New Jersey plant)",
          "current": 62372.4,
          "prior": 59002,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "note": "Local US production. OTC and sun products are almost all US-made and US-sold."
        },
        {
          "id": "china",
          "label": "COSMECCA CHINA (China plant)",
          "current": 14114.4,
          "prior": 17314,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "note": "Local-market line."
        },
        {
          "id": "other_subs",
          "label": "Other subsidiaries",
          "current": 7272.8,
          "prior": 6301.7,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "note": "Small entities; SP Beauty Global (Korea) merges into the parent on 2026-12-01."
        },
        {
          "id": "adjustments",
          "label": "Consolidation adjustments (derived)",
          "current": -34164.7,
          "prior": -30036.6,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "derived": "Consolidated revenue less the lines above",
          "note": "Includes the elimination of both intra-group lines."
        }
      ],
      "categories": {
        "groups": [
          {
            "id": "all",
            "label": "All cosmetics",
            "buckets": [
              "skincare",
              "functional",
              "makeup",
              "sheet_masks",
              "other"
            ],
            "compared": true
          }
        ],
        "rationale": "The ODM rule, the board's default: the Korea entity is compared with Korea's total cosmetics exports to the World, because most of its sales go to brand owners whose onward export destinations are not disclosed. Its own direct exports, where disclosed, are named in the line note. Cosmecca is skincare-led (2Q'26: skincare 76%, colour 14%, sun/OTC 9%). Englewood Lab Korea is compared with all-cosmetics exports to the US; its exports are about 93% skincare."
      },
      "sources": [
        {
          "what": "Parent separate revenue; subsidiaries' revenue; regional notes; intra-group sales",
          "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814003595",
          "where": "H1 2026 half-year report: separate income statement, note 1-3, note 20-2, separate note 26-1"
        },
        {
          "what": "H1 2025 subsidiaries' revenue (amended report)",
          "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20251114002682",
          "where": "H1 2025 half-year report [기재정정], note 1-3"
        },
        {
          "what": "Englewood Lab: customer location (USD), exports, product mix, largest customer",
          "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260811000551",
          "where": "Englewood Lab H1 2026 half-year report, note 30, II.4"
        },
        {
          "what": "Englewood Lab: H1 2025 exports",
          "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250812000507",
          "where": "Englewood Lab H1 2025 half-year report, II.4"
        },
        {
          "what": "Quarterly Korea, USA and China series; category and client mix",
          "url": "http://www.cosmecca.com/file/get/2696/2Q26_IR_BOOK_CosmeccaKorea_EN.pdf",
          "where": "2Q26 IR book PDF pp.18-21"
        }
      ],
      "firstDisclosure": {
        "date": "2026-08-10",
        "kind": "preliminary",
        "what": "Preliminary consolidated results (연결재무제표기준영업(잠정)실적(공정공시))",
        "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260810900426"
      },
      "customers": {
        "basis": "parent",
        "measure": "largest",
        "current": {
          "state": "value",
          "period": "H1 2026",
          "pct": 15.95,
          "krwMn": 51210.3,
          "how": "derived",
          "derived": "₩51,210,332,708 ÷ parent revenue ₩321,039,808,966 = 15.95%"
        },
        "prior": {
          "state": "below_threshold",
          "period": "H1 2025"
        },
        "notes": [
          "The row is labelled '당사 매출액 10% 이상 차지하는 고객1' (a customer at 10% or more of the Company's revenue). It also sits in the consolidated note, where ₩51.2bn would be 12.45% of consolidated revenue (derived; the filing states no consolidated percentage).",
          "Under the same label the H1 2026 note prints this customer's H1 2025 purchases, ₩2,335,846,898 — 1.27% of H1 2025 parent revenue (derived), below the 10% its label states. The prior shown is the H1 2025 report's own statement: no customer at 10% or more.",
          "II.4 (5) says no customer reached 10% of consolidated revenue in either half, which the notes contradict; it repeats the H1 2025 wording."
        ],
        "sources": [
          {
            "what": "Customer 1 ₩51,210,332,708 (H1 2026) and ₩2,335,846,898 (H1 2025)",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814003595",
            "where": "H1 2026 half-year report: consolidated note 20-1; separate note 20-2; separate income statement"
          },
          {
            "what": "II.4 statement of no customer at 10% or more (contradicted by the notes)",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814003595",
            "where": "H1 2026 half-year report, II.4 (5)"
          },
          {
            "what": "No customer at 10% or more in H1 2025 (amended report; the amendment changed R&D cost only)",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20251114002682",
            "where": "H1 2025 half-year report [기재정정], consolidated note 22; separate note 23"
          }
        ]
      },
      "confidence": "verified",
      "caveats": [
        "The consolidated US customer row is MIXED: New Jersey output plus Korean-made exports from the Incheon plant and the parent, so Korean exports to the US are a partial driver; the split is not disclosed.",
        "The parent's ₩51.2bn customer conflicts with II.4's statement that no customer is 10% of consolidated revenue.",
        "Cosmecca's own consolidated 'exports' figure is roughly the parent's direct exports and misses the Incheon plant's US shipments."
      ],
      "reviewed": "2026-10-01"
    },
  },
  // amorepacific H1 2026: replaced by its 3Q26 record (transcribed 2026-11-21).
  {
    until: "2026-11-20",
    record: {
      "companyId": "amorepacific",
      "name": "Amorepacific Corp",
      "nameKo": "아모레퍼시픽",
      "ticker": "090430.KS",
      "exchange": "KOSPI",
      "kind": "brand",
      "current": {
        "label": "H1 2026",
        "from": "2026-01",
        "to": "2026-06"
      },
      "prior": {
        "label": "H1 2025",
        "from": "2025-01",
        "to": "2025-06"
      },
      "basis": "Company IR regional split, consolidated operating company, unaudited: each half is the sum of two quarterly deck tables (1Q26 deck with 1Q25 comparatives, 2Q26 deck with 2Q25 comparatives). Same definitions in both years: the 2Q26 relabels (Greater China → North Asia, Other Asia → Japan & APAC) keep the comparatives, and the prior Other Asia figures are the company's own restatement for a Japan revenue-recognition change. Chosen over the DART split because it isolates Greater China and EMEA; never mix the two series.",
      "total": {
        "current": 2311700,
        "prior": 2072500
      },
      "regionalSplit": "disclosed",
      "lines": [
        {
          "id": "korea",
          "label": "Korea Business (Domestic Business in 1Q26)",
          "current": 1237200,
          "prior": 1130900,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "note": "Not purely domestic: Travel Retail & Cross-Border is 22-24% of the line, and travel retail includes global counters outside Korea (Western region, Japan). Cross-border shipments are in customs exports but without a destination split, so no comparison is drawn."
        },
        {
          "id": "americas",
          "label": "Americas",
          "current": 385100,
          "prior": 291600,
          "mapping": "approximate",
          "regions": [
            "US"
          ],
          "exportLinked": true,
          "historySeries": "amorepacific.ir.americas",
          "outside": "Canada and Latin America (Sephora Mexico entry in 2Q26), in Rest of world; the US weight is not disclosed",
          "note": "Contains COSRX (consolidated in both periods), Innisfree products sold through opco subsidiaries, and Tata Harper — a US brand made in the US (Tata's Natural Alchemy, ₩35.0bn in FY2025, about 5.6% of FY2025 Americas), never a Korean export."
        },
        {
          "id": "emea",
          "label": "EMEA",
          "current": 136400,
          "prior": 99400,
          "mapping": "composite",
          "regions": [
            "EU27",
            "UK",
            "ME"
          ],
          "exportLinked": true,
          "historySeries": "amorepacific.ir.emea",
          "outside": "Africa and non-EU Europe, in Rest of world; whether Russia is here is not stated (Amorepacific Russia LLC, ₩5.9bn in FY2025, is immaterial either way)",
          "note": "Europe, the Middle East and Africa are not split; the Middle East is inside (Ramadan sets under EMEA)."
        },
        {
          "id": "greater_china",
          "label": "Greater China / North Asia",
          "current": 239400,
          "prior": 265500,
          "mapping": "composite",
          "regions": [
            "CN",
            "HK",
            "TW"
          ],
          "exportLinked": true,
          "historySeries": "amorepacific.ir.greater_china",
          "note": "Defined as Mainland China + Hong Kong SAR + Taiwan, so the three export regions match the definition exactly. Some revenue is made at the Shanghai plant and is never a Korean export."
        },
        {
          "id": "japan_apac",
          "label": "Other Asia / Japan & APAC",
          "current": 287800,
          "prior": 245700,
          "mapping": "composite",
          "regions": [
            "JP",
            "ASEAN",
            "AU"
          ],
          "exportLinked": true,
          "historySeries": "amorepacific.ir.other_asia",
          "outside": "India, in Rest of world",
          "note": "Prior restated by the company (Japan revenue-recognition change from Q3 2025). Japan is not split from APAC; named countries are Japan, India, Indonesia, Vietnam, Thailand and Australia."
        },
        {
          "id": "residual",
          "label": "Other subsidiaries and intercompany eliminations (derived)",
          "current": 25800,
          "prior": 39400,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "derived": "Total less Korea and the four overseas lines",
          "note": "Nets eliminations and absorbs rounding, so its growth rate means nothing."
        }
      ],
      "categories": {
        "groups": [
          {
            "id": "all",
            "label": "Cosmetics and Hair & Beauty (no category split disclosed)",
            "buckets": [
              "skincare",
              "functional",
              "makeup",
              "sheet_masks",
              "other"
            ],
            "compared": true,
            "note": "Sun lines and masks are named in the decks but not sized; oral care and household items in Hair & Beauty fall outside the customs basket."
          }
        ],
        "rationale": "The whole cosmetics basket: no split between skincare, makeup, sun care or masks is disclosed, so no single category is defensible."
      },
      "sources": [
        {
          "what": "2Q26 regional table with 2Q25 comparatives; North Asia definition",
          "url": "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/07/29/AP_2Q26_EN.pdf",
          "where": "2Q26 deck PDF p.5, p.4 footnote 3, p.6"
        },
        {
          "what": "1Q26 regional table with 1Q25 comparatives",
          "url": "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/05/28/AP_1Q26_EN_vf.pdf",
          "where": "1Q26 deck PDF p.5, p.6"
        },
        {
          "what": "Restatement of Other Asia for the Japan change; Goutal exit",
          "url": "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2026/02/06/AP_4Q25_EN_vff.pdf",
          "where": "4Q25 deck PDF p.4 footnote 3, p.3"
        },
        {
          "what": "1Q25 deck: COSRX consolidation effect; Ramadan sets under EMEA",
          "url": "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile/2025/04/29/AP_1Q25_EN_vF.pdf",
          "where": "1Q25 deck PDF p.3, p.9"
        },
        {
          "what": "DART geographic split (cross-check basis), H1 2026 and H1 2025",
          "url": "https://dart.fss.or.kr/report/viewer.do?rcpNo=20260814002449&dcmNo=11533350&eleId=28&offset=484401&length=33629&dtd=dart4.xsd",
          "where": "H1 2026 half-year report, consolidated note 4"
        },
        {
          "what": "Shanghai output; sales channels",
          "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002449",
          "where": "H1 2026 half-year report, II.3, II.4"
        },
        {
          "what": "2Q26 results release (Innisfree under opco Americas/EMEA)",
          "url": "https://www.apgroup.com/int/en/news/2026-07-30-1.html"
        }
      ],
      "firstDisclosure": {
        "date": "2026-07-30",
        "kind": "preliminary",
        "what": "Preliminary consolidated results (연결재무제표기준영업(잠정)실적(공정공시))",
        "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260730800354"
      },
      "customers": {
        "basis": "consolidated",
        "measure": "each_at_10pct",
        "current": {
          "state": "below_threshold",
          "period": "H1 2026"
        },
        "prior": {
          "state": "below_threshold",
          "period": "H1 2025"
        },
        "notes": [
          "The same statement on the parent basis (separate note 4) in both halves."
        ],
        "sources": [
          {
            "what": "No external customer at 10% or more of consolidated revenue in H1 2026 or H1 2025",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002449",
            "where": "H1 2026 half-year report: consolidated note 4 (부문별 정보); separate note 4; II.4 4)"
          },
          {
            "what": "The same for H1 2025 and H1 2024",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814001993",
            "where": "H1 2025 half-year report: consolidated note 4; separate note 4; II.4"
          }
        ]
      },
      "confidence": "verified",
      "caveats": [
        "DART's own split (Korea / Asia / North America / Other) differs: DART Korea is ₩40.2bn below IR Korea in H1 2026, and DART North America is above IR Americas although Americas is wider. Use one series per chart.",
        "Innisfree, Etude and others are Holdings subsidiaries, but Innisfree products sold through the opco's overseas subsidiaries are in these lines.",
        "Some overseas revenue is not Korean exports: Tata Harper (US-made), Shanghai output, and subsidiaries' local prices and inventory timing.",
        "Halves are summed quarters converted at one half-year average rate; converting each quarter at its own rate would differ slightly."
      ],
      "reviewed": "2026-10-01"
    },
  },
  // lg-hnh H1 2026: replaced by its 3Q26 record (transcribed 2026-11-21).
  {
    until: "2026-11-20",
    record: {
      "companyId": "lg-hnh",
      "name": "LG H&H",
      "nameKo": "LG생활건강",
      "ticker": "051900.KS",
      "exchange": "KOSPI",
      "kind": "conglomerate",
      "current": {
        "label": "H1 2026",
        "from": "2026-01",
        "to": "2026-06"
      },
      "prior": {
        "label": "H1 2025",
        "from": "2025-01",
        "to": "2025-06"
      },
      "basis": "K-IFRS geographic disclosure by CUSTOMER LOCATION (consolidated note 4; the basis sentence is printed in the FY2025 annual report). WHOLE COMPANY — Beauty, Home Care & Daily Beauty and Refreshment; no Beauty-only regional split exists. The prior column equals the H1 2025 report as filed. The IR split diverges materially; never mix the two.",
      "total": {
        "current": 3234011,
        "prior": 3302750
      },
      "regionalSplit": "disclosed",
      "lines": [
        {
          "id": "korea",
          "label": "Korea (한국)",
          "current": 2130750,
          "prior": 2243418,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "note": "Mostly household goods and beverages (non-Beauty is about 68% of gross Korea revenue). Includes duty-free sales to Korea-located customers, with no destination split."
        },
        {
          "id": "china",
          "label": "China (중국)",
          "current": 323653,
          "prior": 341587,
          "mapping": "approximate",
          "regions": [
            "CN"
          ],
          "exportLinked": true,
          "historySeries": "lghh.dart.china",
          "outside": "Hong Kong, if Hong Kong customers are booked here (not disclosed; Hong Kong is in neither comparator)",
          "note": "Provisional match: an LG H&H HK LIMITED sits under the Shanghai trading subsidiary, and the table has no Hong Kong line. Some China revenue is made locally (Avon Guangzhou plant). IR 'China' is larger in both years."
        },
        {
          "id": "japan",
          "label": "Japan (일본)",
          "current": 203277,
          "prior": 219706,
          "mapping": "none",
          "regions": [],
          "exportLinked": true,
          "historySeries": "lghh.dart.japan",
          "notComparedWhy": "Not compared: the Ginza Stefany and Everlife groups had entity revenue equal to 94.5% of FY2025 Japan revenue (an entity-to-region ratio, not a composition), so a comparison would read the Japanese subsidiaries' sales as a share of Korea's exports to Japan.",
          "note": "Close to the IR figure. Local brands and a Saitama plant; the Korean-made share is not disclosed."
        },
        {
          "id": "other_asia",
          "label": "Other Asia (기타 아시아)",
          "current": 145536,
          "prior": 159448,
          "mapping": "composite",
          "regions": [
            "TW",
            "ASEAN"
          ],
          "exportLinked": true,
          "historySeries": "lghh.dart.other_asia",
          "outside": "Hong Kong, India and Oceania, if booked here (placement not disclosed). Hong Kong and Australia are destinations of their own; India and the rest of Oceania are in Rest of world",
          "note": "Taiwan, Vietnam and Thailand subsidiaries; the Vietnam plant (about 22% of FY2025 Other Asia by entity revenue) makes product locally."
        },
        {
          "id": "north_america",
          "label": "North America (북미)",
          "current": 395584,
          "prior": 297549,
          "mapping": "none",
          "regions": [],
          "exportLinked": true,
          "historySeries": "lghh.dart.north_america",
          "notComparedWhy": "Not compared: The Avon Company, Avon Canada, The Creme Shop and the Boinca group had entity revenue equal to 63.2% of FY2025 North America (Avon US alone 42.1%) — an entity-to-region ratio.",
          "note": "Slide 6 says overseas growth was led by North America and that Dr.Groot grew at a triple-digit rate (geography not stated); slide 7 places Dr.Groot's push in North America (Sephora, Costco). Boinca Distribution Canada was newly set up in FY2025, not acquired."
        },
        {
          "id": "latin_america",
          "label": "Latin America (중남미)",
          "current": 1203,
          "prior": 7577,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "note": "Immaterial (0.04% of revenue); it falls inside Rest of world, which is far wider, so no comparison."
        },
        {
          "id": "europe",
          "label": "Europe (유럽)",
          "current": 27797,
          "prior": 26336,
          "mapping": "none",
          "regions": [],
          "exportLinked": true,
          "historySeries": "lghh.dart.europe",
          "notComparedWhy": "Not compared: under 1% of revenue and UK-weighted; it holds REACH/Euthymol oral care (outside the cosmetics basket) from Nov 2020, and the 1H25 Europe/Other re-allocation leaves no like-for-like quarter after 4Q24.",
          "note": "EU and UK not split; LG H&H UK LTD's FY2025 revenue was about 52% of FY2025 Europe (an entity-to-region ratio), so the line is UK-weighted. Small: 0.9% of revenue."
        },
        {
          "id": "other",
          "label": "Other countries (기타 국가)",
          "current": 6211,
          "prior": 7129,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "note": "Undefined residual; immaterial (0.2%), so no comparison."
        }
      ],
      "categories": {
        "groups": [
          {
            "id": "all",
            "label": "Beauty plus HDB personal care (no category split disclosed)",
            "buckets": [
              "skincare",
              "functional",
              "makeup",
              "sheet_masks",
              "other"
            ],
            "compared": true,
            "note": "Overseas revenue is mostly Beauty (gross H1 2026: Beauty ₩1.11tn, HDB ₩0.29tn, Refreshment ₩0.01tn). Toothpaste and detergent fall outside the basket; Pra.L devices are not sized, so the device line is not used."
          }
        ],
        "rationale": "The whole cosmetics basket: no skincare/makeup split is disclosed, and the regional table covers the whole company."
      },
      "sources": [
        {
          "what": "Geographic table, H1 2026 and H1 2025; segments",
          "url": "https://dart.fss.or.kr/report/viewer.do?rcpNo=20260814002412&dcmNo=11533203&eleId=29&offset=574447&length=76262&dtd=dart4.xsd",
          "where": "H1 2026 half-year report, consolidated note 4"
        },
        {
          "what": "H1 2025 geographic table as filed (identical prior figures)",
          "url": "https://dart.fss.or.kr/report/viewer.do?rcpNo=20250814002650&dcmNo=10768659&eleId=29&offset=550241&length=76327&dtd=dart4.xsd",
          "where": "H1 2025 half-year report, consolidated note 4"
        },
        {
          "what": "Customer-location basis sentence",
          "url": "https://dart.fss.or.kr/report/viewer.do?rcpNo=20260316000985&dcmNo=11126592&eleId=32&offset=760550&length=88978&dtd=dart4.xsd",
          "where": "FY2025 annual report, consolidated note 7"
        },
        {
          "what": "Subsidiary revenues (Avon, Ginza Stefany, Everlife, The Creme Shop, LG H&H UK, LG Vina)",
          "url": "https://dart.fss.or.kr/report/viewer.do?rcpNo=20260316000985&dcmNo=11126592&eleId=30&offset=679717&length=55635&dtd=dart4.xsd",
          "where": "FY2025 annual report, note 5.2"
        },
        {
          "what": "Brands, plants, overseas revenue by segment",
          "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002412",
          "where": "H1 2026 half-year report, II.2-II.4"
        },
        {
          "what": "Avon US disposal closed 2026-09-01; Avon Canada to be transferred for USD 1",
          "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260901800452",
          "where": "[기재정정] 타법인주식및출자증권처분결정"
        },
        {
          "what": "IR regional split (cross-check only)",
          "url": "https://www.lghnh.com/ir/download.jsp?seq=1521&kind=ir",
          "where": "2Q26 deck PDF p.7 (slide 5)"
        }
      ],
      "firstDisclosure": {
        "date": "2026-07-29",
        "kind": "preliminary",
        "what": "Preliminary consolidated results (연결재무제표기준영업(잠정)실적(공정공시))",
        "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260729800683"
      },
      "customers": {
        "basis": "consolidated",
        "measure": "each_at_10pct",
        "current": {
          "state": "below_threshold",
          "period": "H1 2026"
        },
        "prior": {
          "state": "below_threshold",
          "period": "H1 2025"
        },
        "notes": [
          "The whole company, Beauty, Home Care & Daily Beauty and Refreshment together. No parent-basis statement is made."
        ],
        "sources": [
          {
            "what": "No customer at 10% or more of consolidated revenue in H1 2026 or H1 2025",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002412",
            "where": "H1 2026 half-year report, consolidated note 4 (영업부문)"
          },
          {
            "what": "The same for H1 2025 and H1 2024",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814002650",
            "where": "H1 2025 half-year report, consolidated note 4"
          }
        ]
      },
      "confidence": "verified",
      "caveats": [
        "Whole company: the 66-68% Korea weight is driven by household goods and beverages; Beauty fell 4.7% YoY on the restated basis.",
        "The IR split diverges from this one (IR North America +41.5% vs +32.9% here; the four smaller regions together move in opposite directions on the two bases).",
        "Overseas plants (Vietnam, Avon Guangzhou, Saitama, the Dominican Republic) mean some overseas revenue is never a Korean export.",
        "Watch whether Q3 or FY2026 re-presents Avon as a discontinued operation, which would restate the prior North America base."
      ],
      "reviewed": "2026-10-01"
    },
  },
  // cosmax H1 2026: replaced by its 3Q26 record (transcribed 2026-11-21).
  {
    until: "2026-11-20",
    record: {
      "companyId": "cosmax",
      "name": "Cosmax",
      "nameKo": "코스맥스",
      "ticker": "192820.KS",
      "exchange": "KOSPI",
      "kind": "odm",
      "current": {
        "label": "H1 2026",
        "from": "2026-01",
        "to": "2026-06"
      },
      "prior": {
        "label": "H1 2025",
        "from": "2025-01",
        "to": "2025-06"
      },
      "basis": "Entity location. The Korea parent's separate revenue, plus the consolidated regional note (note 34, gross entity-location sums, reconciled to the won with each subsidiary's own revenue in note 1(3)) and its single inter-segment elimination. Lines sum to consolidated revenue.",
      "total": {
        "current": 1476914.5,
        "prior": 1212134.8
      },
      "regionalSplit": "disclosed",
      "lines": [
        {
          "id": "parent",
          "label": "Korea parent, Cosmax Inc. (코스맥스㈜, separate)",
          "current": 941655.4,
          "prior": 783233.6,
          "mapping": "proxy",
          "regions": [
            "WORLD"
          ],
          "exportLinked": true,
          "historySeries": "cosmax.parent.revenue",
          "note": "Sells mostly to Korean brand owners (medicube, Anua, Jung Saem Mool and Biodance named in the Q2'26 deck), plus direct exports; the domestic/export split and destinations are not disclosed. Includes ₩56.7bn (H1 2025 ₩37.4bn) of sales to overseas subsidiaries, which are Korean exports, and ₩5.5bn (₩7.5bn) to Korean subsidiaries; excluding all intra-group sales it grew +19.1% against +20.2%. Mix: skincare 61.0%, makeup 32.5%."
        },
        {
          "id": "korea_other",
          "label": "Other Korea-located entities (국내 less the parent; derived)",
          "current": 77236.9,
          "prior": 85560.1,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "derived": "Note 34 domestic row less the parent",
          "note": "Not like-for-like: excluding two entities gone in 2026 and holding company 코스맥스이스트 (₩14.5bn in H1 2025, ₩0.16bn in H1 2026), ₩77.1bn vs ₩68.2bn (+13.0%). Mostly containers, from Cosmax Neo (코스맥스네오), and raw materials, not finished cosmetics."
        },
        {
          "id": "asia",
          "label": "Asia, overseas entities (아시아)",
          "current": 548181.6,
          "prior": 479507.9,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "note": "Local-market line: mostly made and sold abroad, though the parent sold ₩34.2bn (H1 2025 ₩28.7bn) to its Asian subsidiaries (separate note 32) — Korean exports inside a local line. By entity (note 1(3), gross): China mainland ₩403.1bn vs ₩339.4bn (+18.8%); Hong Kong-registered entities ₩26.4bn vs ₩24.8bn, of which ₩24.8bn in each half is China business booked through COS HONGKONG BUSINESS, the Shanghai subsidiary's entity renamed from COSMAX HONGKONG in Q1 2025 (the IR deck's Shanghai revenue equals the two combined) — not the Customs Hong Kong market — and ₩1.5bn in H1 2026 is COSGZ(HK), a sales subsidiary of Cosmax Guangzhou set up in 2025, customer location not disclosed; ASEAN ₩114.0bn vs ₩108.8bn, Japan ₩4.7bn vs ₩6.5bn."
        },
        {
          "id": "us",
          "label": "United States entities (미국)",
          "current": 119118.7,
          "prior": 79317.5,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "note": "Local-market line: the gross sum of Cosmax USA (New Jersey plant) and Cosmax California (distribution). The parent sold ₩22.6bn (H1 2025 ₩8.7bn) to these entities — Korean exports inside a local line."
        },
        {
          "id": "elimination",
          "label": "Inter-segment elimination (부문간 제거)",
          "current": -209278,
          "prior": -215484.3,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "note": "One column in note 34, not allocated to regions."
        }
      ],
      "categories": {
        "groups": [
          {
            "id": "all",
            "label": "All cosmetics",
            "buckets": [
              "skincare",
              "functional",
              "makeup",
              "sheet_masks",
              "other"
            ],
            "compared": true
          }
        ],
        "rationale": "The ODM rule, the board's default: the Korea entity is compared with Korea's total cosmetics exports to the World, because most of its sales go to brand owners whose onward export destinations are not disclosed. Its own direct exports, where disclosed, are named in the line note. Cosmax makes skincare, makeup, sun care and gel masks for many brand owners; no customer reaches 10%."
      },
      "sources": [
        {
          "what": "Parent separate revenue; consolidated regional note; subsidiaries' revenue; parent intra-group sales",
          "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260813001436",
          "where": "H1 2026 half-year report: separate income statement (4-2), note 34, note 1(3), separate note 32"
        },
        {
          "what": "COSMAX HONGKONG Limited renamed COS HONGKONG BUSINESS Limited",
          "url": "https://kind.krx.co.kr/external/2025/05/14/001166/20250514002540/11013.htm",
          "where": "Q1 2025 quarterly report (KIND copy), note 1, footnote (*3)"
        },
        {
          "what": "Earnings by region (Korea, East, West, Indonesia, Thailand), Q2'25 vs Q2'26",
          "url": "https://a.storyblok.com/f/288782/x/b44f620427/cosmax-q2-2026-earnings-en-f.pdf",
          "where": "Q2 2026 deck PDF pp.5, 8, 12"
        },
        {
          "what": "Earnings by region, Q1'25 vs Q1'26",
          "url": "https://a.storyblok.com/f/288782/x/e5f6e1b072/cosmax-q1-2026-earnings-en-f.pdf",
          "where": "Q1 2026 deck PDF p.5"
        }
      ],
      "firstDisclosure": {
        "date": "2026-08-11",
        "kind": "preliminary",
        "what": "Preliminary consolidated results (연결재무제표기준영업(잠정)실적(공정공시))",
        "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260811800420"
      },
      "customers": {
        "basis": "consolidated",
        "measure": "each_at_10pct",
        "current": {
          "state": "below_threshold",
          "period": "H1 2026"
        },
        "prior": {
          "state": "below_threshold",
          "period": "H1 2025"
        },
        "notes": [
          "No parent-basis statement is made."
        ],
        "sources": [
          {
            "what": "No external customer at 10% or more of consolidated revenue in H1 2026 or H1 2025",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260813001436",
            "where": "H1 2026 half-year report, consolidated note 34 (영업부문)"
          },
          {
            "what": "The same for H1 2025 and H1 2024",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814000437",
            "where": "H1 2025 half-year report, consolidated note 37"
          }
        ]
      },
      "confidence": "verified",
      "caveats": [
        "Only the parent line has an export comparison, and an indirect one: its customers' destinations are not disclosed.",
        "Korean exports to China, ASEAN or the US are not the driver of the overseas lines, which make product locally — except the parent's sales to its overseas subsidiaries (₩56.7bn vs ₩37.4bn: ₩22.6bn to the US entities, ₩34.2bn to the Asian ones).",
        "The group's 'exports' figure in II.4 includes overseas subsidiaries' cross-border sales, so it is not exports from Korea."
      ],
      "reviewed": "2026-10-01"
    },
  },
  // kolmar-korea H1 2026: replaced by its 3Q26 record (transcribed 2026-11-21).
  {
    until: "2026-11-20",
    record: {
      "companyId": "kolmar-korea",
      "name": "Kolmar Korea",
      "nameKo": "한국콜마",
      "ticker": "161890.KS",
      "exchange": "KOSPI",
      "kind": "odm",
      "current": {
        "label": "H1 2026",
        "from": "2026-01",
        "to": "2026-06"
      },
      "prior": {
        "label": "H1 2025",
        "from": "2025-01",
        "to": "2025-06"
      },
      "basis": "Entity and segment. The parent's separate revenue; overseas plants and other cosmetics subsidiaries from II.4 revenue by entity (each year's report, same table design); cosmetics eliminations derived; non-cosmetics segments from note 23. Lines reconcile to consolidated revenue.",
      "total": {
        "current": 1589313.2,
        "prior": 1383934.9
      },
      "regionalSplit": "disclosed",
      "lines": [
        {
          "id": "parent",
          "label": "Korea parent, Kolmar Korea (한국콜마㈜, separate)",
          "current": 773447.7,
          "prior": 602472.6,
          "mapping": "proxy",
          "regions": [
            "WORLD"
          ],
          "exportLinked": true,
          "historySeries": "kolmar-korea.parent.revenue",
          "note": "More than 92% domestic, so the export link runs through customers (top five 36.0% vs 34.2%). Direct exports ₩55.6bn vs ₩45.6bn (France, China, other). Includes rental income and the toothpaste business — HS 3306, outside the cosmetics basket, size not disclosed — which the board approved transferring to an affiliate with 2026-11-02 as the planned closing date, breaking the series from then. Sales to subsidiaries are small (₩7.3bn vs ₩5.0bn)."
        },
        {
          "id": "wuxi",
          "label": "China plant, Kolmar Cosmetics (Wuxi)",
          "current": 105168,
          "prior": 91539,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "note": "Local-market line, all domestic sales in China."
        },
        {
          "id": "usa",
          "label": "US plant, HK Kolmar USA",
          "current": 31179,
          "prior": 40025,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "note": "Local-market line."
        },
        {
          "id": "canada",
          "label": "Canada plant, HK Kolmar Canada",
          "current": 17615,
          "prior": 18732,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "note": "Local-market line; part of its output is booked to customers outside Canada."
        },
        {
          "id": "other_subs",
          "label": "Other cosmetics subsidiaries",
          "current": 71643,
          "prior": 17406,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "note": "Not like-for-like: the perimeter changed. Kolmar UX (콜마유엑스) was consolidated during H1 2025 and Kolmask (콜마스크) in 2026; MOD Materials (엠오디머티어리얼즈) was sold in 2026."
        },
        {
          "id": "cosmetics_elim",
          "label": "Cosmetics intra-group eliminations (derived)",
          "current": -57716.7,
          "prior": -16181.9,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "derived": "Cosmetics segment revenue less the cosmetics entities",
          "note": "Assumes the packaging eliminations are Yonwoo's alone."
        },
        {
          "id": "non_cosmetics",
          "label": "Non-cosmetics segments: pharma (HK inno.N), food, packaging (Yonwoo)",
          "current": 647977.2,
          "prior": 629942.3,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "note": "Not cosmetics."
        }
      ],
      "categories": {
        "groups": [
          {
            "id": "all",
            "label": "All cosmetics",
            "buckets": [
              "skincare",
              "functional",
              "makeup",
              "sheet_masks",
              "other"
            ],
            "compared": true
          }
        ],
        "rationale": "The ODM rule, the board's default: the Korea entity is compared with Korea's total cosmetics exports to the World, because most of its sales go to brand owners whose onward export destinations are not disclosed. Its own direct exports, where disclosed, are named in the line note. The parent is one cosmetics ODM segment (skincare, large sun-care volumes, makeup) with no parent-level category split."
      },
      "sources": [
        {
          "what": "Segments, consolidated and separate regional notes; revenue by entity",
          "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002721",
          "where": "H1 2026 half-year report: note 23 (consolidated and separate), II.4"
        },
        {
          "what": "H1 2025 revenue by entity and regional note",
          "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814003001",
          "where": "H1 2025 half-year report: II.4, note 23"
        },
        {
          "what": "Toothpaste business transfer to an affiliate (planned closing 2026-11-02)",
          "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20261001000180",
          "where": "특수관계인에대한영업양도, 2026-10-01"
        }
      ],
      "firstDisclosure": {
        "date": "2026-08-12",
        "kind": "preliminary",
        "what": "Preliminary consolidated results (연결재무제표기준영업(잠정)실적(공정공시))",
        "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260812800082"
      },
      "customers": {
        "basis": "parent",
        "measure": "top5",
        "current": {
          "state": "value",
          "period": "H1 2026 report",
          "pct": 36,
          "how": "stated",
          "named": [
            "Atomy",
            "Goodai Global",
            "CJ Olive Young",
            "The Pure Lab",
            "The Founders"
          ]
        },
        "prior": {
          "state": "value",
          "period": "H1 2025 report",
          "pct": 34.2,
          "how": "stated",
          "named": [
            "Atomy",
            "CJ Olive Young",
            "Goodai Global",
            "Carver Korea",
            "Dongkook Pharmaceutical"
          ]
        },
        "notes": [
          "Stated under the parent entity's heading (한국콜마㈜); the sentence does not write the period or the denominator. Two of the five changed between the reports.",
          "Neither report's segment note (note 23, consolidated or separate) states whether any customer reached 10%: not recorded."
        ],
        "sources": [
          {
            "what": "Top five customers 36.0%, named",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002721",
            "where": "H1 2026 half-year report, II.4 나. (판매경로 및 판매방법)"
          },
          {
            "what": "Top five customers 34.2%, named",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814003001",
            "where": "H1 2025 half-year report, II.4 나."
          }
        ]
      },
      "confidence": "verified",
      "caveats": [
        "The consolidated customer-location split mixes in pharma and packaging; use the parent line for K-beauty.",
        "The parent's revenue is more than 92% domestic, so it does not track any one export region.",
        "The parent also books sales to affiliate Kolmar BNH gross before paid-materials netting, so the recognised amount is not disclosed."
      ],
      "reviewed": "2026-10-01"
    },
  },
  // cnc-intl H1 2026: replaced by its 3Q26 record (transcribed 2026-11-21).
  {
    until: "2026-11-20",
    record: {
      "companyId": "cnc-intl",
      "name": "C&C International",
      "nameKo": "씨앤씨인터내셔널",
      "ticker": "352480.KQ",
      "exchange": "KOSDAQ",
      "kind": "odm",
      "current": {
        "label": "H1 2026",
        "from": "2026-01",
        "to": "2026-06"
      },
      "prior": {
        "label": "H1 2025",
        "from": "2025-01",
        "to": "2025-06"
      },
      "basis": "Entity. The parent's separate revenue, the Shanghai plant's own revenue (note 1, both periods) and the consolidation adjustment (II.4). The parent's export destinations for both years come from each year's II.4 export table (same design).",
      "total": {
        "current": 144158.4,
        "prior": 139879.5
      },
      "regionalSplit": "disclosed",
      "lines": [
        {
          "id": "parent",
          "label": "Korea parent, C&C International (㈜씨앤씨인터내셔널, separate)",
          "current": 132673.2,
          "prior": 129190,
          "mapping": "proxy",
          "regions": [
            "WORLD"
          ],
          "exportLinked": true,
          "note": "Domestic ₩88.4bn vs ₩73.6bn (+20.1%); direct exports ₩44.3bn vs ₩55.6bn (−20.3%) — Americas ₩32.1bn vs ₩41.0bn, Asia ₩4.7bn vs ₩7.2bn, Europe/Middle East/Oceania ₩7.5bn vs ₩7.3bn (shipping destination, inferred). Top-3 customers, located in Korea and North America, were about 24.5% of revenue (H1 2025: about 28.0%). Makeup is 98% of parent revenue."
        },
        {
          "id": "shanghai",
          "label": "China plant, C&C Shanghai",
          "current": 12256.7,
          "prior": 12140.1,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "note": "Local Chinese sales, mostly lip products."
        },
        {
          "id": "adjustment",
          "label": "Consolidation adjustment (연결조정)",
          "current": -771.4,
          "prior": -1450.6,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "note": "As in II.4."
        }
      ],
      "categories": {
        "groups": [
          {
            "id": "all",
            "label": "All cosmetics",
            "buckets": [
              "skincare",
              "functional",
              "makeup",
              "sheet_masks",
              "other"
            ],
            "compared": true
          }
        ],
        "rationale": "The ODM rule, the board's default: the Korea entity is compared with Korea's total cosmetics exports to the World, because most of its sales go to brand owners whose onward export destinations are not disclosed. Its own direct exports, where disclosed, are named in the line note. For C&C the premise is weakest: its direct exports, with destinations disclosed for both years, were a third of parent revenue in H1 2026 (₩44.3bn of ₩132.7bn, ₩32.1bn of it to the Americas; see the parent line). The World default is kept so every ODM is read on one rule, although C&C is also a colour specialist (makeup 98.9% of revenue); Makeup exports are carried beside it as a labelled context comparison."
      },
      "secondary": {
        "label": "Makeup exports (context)",
        "note": "Colour cosmetics are 98.9% of revenue (lip 57%, base 24%, eye 18%), and all-cosmetics exports are dominated by skincare and functional lines. Functional & sun care is left out: SPF bases may be filed there, but base is at most a quarter of revenue and the SPF part is unquantified. Context beside the ODM default, not a replacement for it.",
        "categories": {
          "groups": [
            {
              "id": "makeup",
              "label": "Makeup",
              "buckets": [
                "makeup"
              ],
              "compared": true
            }
          ],
          "rationale": "C&C's own category, shown as context only."
        }
      },
      "sources": [
        {
          "what": "Parent separate revenue; Shanghai revenue; regional notes; II.4 sales and exports by destination",
          "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002473",
          "where": "H1 2026 half-year report: separate income statement, note 1, notes 34-35, II.4"
        },
        {
          "what": "H1 2025 sales and exports by destination",
          "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814001817",
          "where": "H1 2025 half-year report, II.4"
        }
      ],
      "firstDisclosure": {
        "date": "2026-08-10",
        "kind": "preliminary",
        "what": "Preliminary consolidated results (연결재무제표기준영업(잠정)실적(공정공시))",
        "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260810900119"
      },
      "customers": {
        "basis": "consolidated",
        "measure": "top3",
        "current": {
          "state": "value",
          "period": "H1 2026 report",
          "pct": 24.5,
          "how": "stated",
          "approximate": true
        },
        "prior": {
          "state": "value",
          "period": "H1 2025 report",
          "pct": 27.97,
          "how": "stated",
          "approximate": true
        },
        "notes": [
          "The top three are located in Korea and North America. The consolidated note says no customer reached 10% in either half.",
          "On the parent basis, separate note 35 lists one customer at ₩13,811,650k, ratio 0.1041 (10.41% of parent revenue; 9.58% of consolidated, derived). That table has no period heading: it is dated to H1 2026 only because the ratio matches that denominator. The H1 2025 separate note is silent."
        ],
        "sources": [
          {
            "what": "Top three customers about 24.5% of revenue",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002473",
            "where": "H1 2026 half-year report, II.4 (5) (주요 매출처)"
          },
          {
            "what": "No customer at 10% or more (consolidated); parent customer 1, ratio 0.1041",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814002473",
            "where": "H1 2026 half-year report: consolidated note 34; separate note 35"
          },
          {
            "what": "Top three customers about 27.97% of revenue; no customer at 10% or more",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814001817",
            "where": "H1 2025 half-year report: II.4 (5); consolidated note 31(2)"
          }
        ]
      },
      "confidence": "verified",
      "caveats": [
        "The notes and II.4 classify part of the exports differently (Asia differs by about ₩1bn).",
        "The parent posted an H1 2026 net loss (other expenses ₩15.9bn); revenue is unaffected."
      ],
      "reviewed": "2026-10-01"
    },
  },
  // ifamily-sc H1 2026: replaced by its 3Q26 record (transcribed 2026-11-21).
  {
    until: "2026-11-20",
    record: {
      "companyId": "ifamily-sc",
      "name": "iFamily SC",
      "nameKo": "아이패밀리에스씨",
      "ticker": "114840.KQ",
      "exchange": "KOSDAQ",
      "kind": "brand",
      "current": {
        "label": "H1 2026",
        "from": "2026-01",
        "to": "2026-06"
      },
      "prior": {
        "label": "H1 2025",
        "from": "2025-01",
        "to": "2025-06"
      },
      "basis": "Consolidated export vs domestic sales (II.4, 'actual exports', including indirect exports through Korean distributors), from each year's half-year report on the same definition. No destination split exists in any 2025-26 filing, so there is no regional mix to weigh exports by: stock and shelf only.",
      "total": {
        "current": 113507.4,
        "prior": 112053.4
      },
      "regionalSplit": "not_disclosed",
      "lines": [
        {
          "id": "exports",
          "label": "Exports, cosmetics (수출; destination not disclosed)",
          "current": 71171.1,
          "prior": 77513.9,
          "mapping": "none",
          "regions": [],
          "exportLinked": true,
          "note": "Composition changed: H1 2026 adds overseas online consignment (6% of revenue, counted 'from this half'), which is recognised when the consignee sells on, after the customs shipment; the US subsidiary books retailer-facing prices. So the growth rate is not volume-comparable to customs FOB. The largest customer fell from ₩47.6bn to ₩33.8bn (−29.0%, ₩13.8bn), about three quarters of the ₩18.0bn derived fall in indirect exports through Korean distributors."
        },
        {
          "id": "domestic",
          "label": "Domestic cosmetics (내수)",
          "current": 36725.9,
          "prior": 31601.1,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "note": "Health-and-beauty stores, duty-free and own mall."
        },
        {
          "id": "non_cosmetics",
          "label": "Non-cosmetics, domestic (화장품사업부 외)",
          "current": 5610.5,
          "prior": 2938.4,
          "mapping": "none",
          "regions": [],
          "exportLinked": false,
          "note": "Wedding, living and app businesses; not cosmetics."
        }
      ],
      "categories": {
        "groups": [
          {
            "id": "makeup",
            "label": "Makeup (lip tint, eye, cheek, lipstick)",
            "buckets": [
              "makeup"
            ],
            "compared": true
          }
        ],
        "rationale": "At least 94% of cosmetics revenue is colour cosmetics. SPF base and sun products (Functional & sun care) and the RDRD skincare line are minor and left out: summing them in would make the comparator mostly non-makeup."
      },
      "sources": [
        {
          "what": "H1 2026 export / domestic sales and sales channels",
          "url": "https://dart.fss.or.kr/report/viewer.do?rcpNo=20260813000938&dcmNo=11523893&eleId=13&offset=129870&length=15782&dtd=dart4.xsd",
          "where": "H1 2026 half-year report, II.4"
        },
        {
          "what": "H1 2025 export / domestic sales (prior period, same definition)",
          "url": "https://dart.fss.or.kr/report/viewer.do?rcpNo=20250814001244&dcmNo=10764349&eleId=13&offset=102456&length=14487&dtd=dart4.xsd",
          "where": "H1 2025 half-year report, II.4"
        },
        {
          "what": "Customer-location split (a different cut, cross-check only) and its basis statement",
          "url": "https://dart.fss.or.kr/report/viewer.do?rcpNo=20260813000938&dcmNo=11523893&eleId=24&offset=381990&length=223084&dtd=dart4.xsd",
          "where": "H1 2026 notes 25.1(2), 33.4, 1.3"
        },
        {
          "what": "Company estimate of its share of Korea's colour-cosmetics exports (about 7%, 2024)",
          "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260320000432",
          "where": "FY2025 annual report (amended), II.7"
        }
      ],
      "firstDisclosure": {
        "date": "2026-08-13",
        "kind": "report",
        "what": "H1 2026 half-year report (반기보고서)",
        "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260813000938"
      },
      "customers": {
        "basis": "consolidated",
        "measure": "largest",
        "current": {
          "state": "value",
          "period": "H1 2026",
          "pct": 29.79,
          "krwMn": 33815.5,
          "how": "derived",
          "derived": "A사 ₩33,815,514k ÷ consolidated revenue ₩113,507,432,157 = 29.79%"
        },
        "prior": {
          "state": "value",
          "period": "H1 2025",
          "pct": 42.52,
          "krwMn": 47645.7,
          "how": "derived",
          "derived": "A사 ₩47,645,710k ÷ consolidated revenue ₩112,053,408,395 = 42.52%"
        },
        "notes": [
          "Three customers at 10% or more in each half (all derived): A 29.79% against 42.52%, C 20.95% against 15.90%, K 14.43% against 16.67% — together 65.17% against 75.09%.",
          "C in the H1 2026 note carries H사's identical ₩17,814,781k comparative in the H1 2025 report: the match is inferred, not stated."
        ],
        "sources": [
          {
            "what": "A사, K사 and C사 with H1 2025 comparatives; revenue",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260813000938",
            "where": "H1 2026 half-year report: consolidated note 33.3 (separate note 33.3 identical); consolidated income statement"
          },
          {
            "what": "A사, K사 and H사 for H1 2025 and H1 2024",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814001244",
            "where": "H1 2025 half-year report, consolidated note 33.3"
          }
        ]
      },
      "confidence": "not_disclosed",
      "caveats": [
        "No regional or country revenue split exists for H1 2026, H1 2025 or FY2025; do not assign rom&nd revenue to Japan or any other region.",
        "rom&nd is itself a visible part of Korea's makeup exports (the company estimated about 7% in 2024), so the two would not be independent signals.",
        "The customer-location note is a different cut: overseas-located customers were ₩34.8bn vs ₩23.1bn (+50.5%), while exports via Korean distributors fell 33%."
      ],
      "reviewed": "2026-10-01"
    },
  },
  // genic H1 2026: replaced by its 3Q26 record (transcribed 2026-11-21).
  {
    until: "2026-11-20",
    record: {
      "companyId": "genic",
      "name": "Genic",
      "nameKo": "제닉",
      "ticker": "123330.KQ",
      "exchange": "KOSDAQ",
      "kind": "odm",
      "current": {
        "label": "H1 2026",
        "from": "2026-01",
        "to": "2026-06"
      },
      "prior": {
        "label": "H1 2025",
        "from": "2025-01",
        "to": "2025-06"
      },
      "basis": "Entity. The Korea parent's separate revenue equals consolidated revenue in both periods; the only subsidiary, a small Chinese sales company, adds no external revenue.",
      "total": {
        "current": 78566.4,
        "prior": 42476.9
      },
      "regionalSplit": "disclosed",
      "lines": [
        {
          "id": "parent",
          "label": "Korea parent, Genic (㈜제닉; equals consolidated)",
          "current": 78566.4,
          "prior": 42476.9,
          "mapping": "proxy",
          "regions": [
            "WORLD"
          ],
          "exportLinked": true,
          "note": "Customer location (inferred): Korea ₩72.8bn vs ₩38.9bn; Europe ₩4.8bn vs ₩2.5bn; North America and Asia under ₩1bn each. Hydrogel face masks ₩62.9bn vs ₩33.1bn (+90.2%). One customer took ₩54.8bn vs ₩29.3bn (69.8% vs 68.9%; the H1 2025 report's C사 carries the identical ₩29.3bn, so it is inferred to be the same customer, not stated); the filing does not name it."
        }
      ],
      "categories": {
        "groups": [
          {
            "id": "all",
            "label": "All cosmetics",
            "buckets": [
              "skincare",
              "functional",
              "makeup",
              "sheet_masks",
              "other"
            ],
            "compared": true
          }
        ],
        "rationale": "The ODM rule, the board's default: the Korea entity is compared with Korea's total cosmetics exports to the World, because most of its sales go to brand owners whose onward export destinations are not disclosed. Its own direct exports, where disclosed, are named in the line note. Genic is a hydrogel-mask specialist (face masks 80%, eye patches 4%), and its masks fall under 3304.99 in the customs rulings (Skincare, or Functional with a claim), not the sheet-mask line. The World default is kept so every ODM is read on one rule; a Skincare + Functional & sun care + Sheet masks basket, which fits its products better, is carried beside it as a labelled context comparison."
      },
      "secondary": {
        "label": "Skincare, Functional & sun care and Sheet masks exports (context)",
        "note": "Hydrogel masks are 84.4% of revenue (face 80.0%, eye patches 4.4%; H1 2026) and fall under 3304.99 in the customs rulings: Skincare, or Functional & sun care with an MFDS functional claim, which the filing states for its own Cellderma line. How the ODM volume splits between the two is not disclosed, so they are summed. Essence sheet masks (5.4%) are the Sheet masks line. Other skincare (7.7%) is Skincare, or Functional & sun care where a product carries a functional claim; the filing's R&D results name two that do, a barrier cream that passed MFDS functional review and a sunscreen reported as a UV-protection functional cosmetic. The rest is film and nose packs (0.6%), which the filing describes as collagen film cosmetics for export to China, and other sales (1.9%), whose main item it gives as raw materials and components. Makeup and Other cosmetics are left out: the product table lists neither. Context beside the ODM default, not a replacement for it.",
        "categories": {
          "groups": [
            {
              "id": "masks_skincare",
              "label": "Hydrogel and sheet masks, skincare",
              "buckets": [
                "skincare",
                "functional",
                "sheet_masks"
              ],
              "compared": true
            }
          ],
          "rationale": "Genic's own categories (its hydrogel-mask specialism), shown as context only."
        }
      },
      "sources": [
        {
          "what": "Separate and consolidated revenue; regional note; customer A with its prior-period comparative",
          "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260813001174",
          "where": "H1 2026 half-year report: income statement, note 4(3), note 4(5)"
        },
        {
          "what": "Product lines (shares of revenue), exports, customers",
          "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260813001174",
          "where": "H1 2026 half-year report, II.4 (품목별 매출 현황)"
        },
        {
          "what": "Functional products named in the R&D results (a barrier cream, a sunscreen)",
          "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260813001174",
          "where": "H1 2026 half-year report, II.6 (연구개발 실적)"
        },
        {
          "what": "H1 2025 product lines, exports, customers",
          "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814002438",
          "where": "H1 2025 half-year report, II.4"
        }
      ],
      "firstDisclosure": {
        "date": "2026-08-13",
        "kind": "report",
        "what": "H1 2026 half-year report (반기보고서)",
        "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260813001174"
      },
      "customers": {
        "basis": "consolidated",
        "measure": "largest",
        "current": {
          "state": "value",
          "period": "H1 2026",
          "pct": 69.8,
          "krwMn": 54841.6,
          "how": "derived",
          "derived": "A사 ₩54,841,649k ÷ consolidated revenue ₩78,566,374,757 = 69.80%"
        },
        "prior": {
          "state": "value",
          "period": "H1 2025",
          "pct": 68.91,
          "krwMn": 29272.2,
          "how": "derived",
          "derived": "₩29,272,178k ÷ consolidated revenue ₩42,476,915,748 = 68.91%"
        },
        "notes": [
          "The H1 2025 report labels it C사; the match rests on the identical ₩29,272,178k comparative, so it is inferred, not stated."
        ],
        "sources": [
          {
            "what": "A사 ₩54,841,649k (H1 2026) and ₩29,272,178k (H1 2025)",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260813001174",
            "where": "H1 2026 half-year report: consolidated note 4(5); II.4 다.; income statement"
          },
          {
            "what": "C사 ₩29,272,178k (H1 2024 ₩2,285,250k), a new customer",
            "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20250814002438",
            "where": "H1 2025 half-year report, consolidated note 4(5)"
          }
        ]
      },
      "confidence": "verified",
      "caveats": [
        "About 92% of revenue is booked in Korea (92.6% in H1 2026, 91.6% in H1 2025), mostly to one unnamed customer; the export link runs only through that customer's exports, whose destinations are not disclosed.",
        "The regional note's foreign rows are below II.4 export sales in both periods (by ₩0.43bn and ₩0.28bn); the filing does not explain the gap.",
        "No IR deck: the filing is the only source."
      ],
      "reviewed": "2026-10-01"
    },
  },
];

/**
 * The record that was on the board at the end of KST day `date`: the oldest
 * archived record of the company still on the board that day, else the record
 * on the board now. Before the first archived record there is nothing older
 * to return, so the oldest one known answers.
 */
export function recordOnBoard(
  companyId: string,
  date: string,
  current: readonly CompanyDriver[] = COMPANY_DRIVERS,
  archive: readonly ArchivedDriver[] = COMPANY_DRIVERS_ARCHIVE,
): CompanyDriver | null {
  const past = archive.filter((a) => a.record.companyId === companyId).sort((a, b) => (a.until < b.until ? -1 : a.until > b.until ? 1 : 0));
  const hit = past.find((a) => date <= a.until);
  return hit?.record ?? current.find((d) => d.companyId === companyId) ?? null;
}
