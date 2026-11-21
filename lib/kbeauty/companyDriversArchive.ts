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
 * transcribed 2026-11-21) archived the three records it replaced: CLIO, Manyo
 * and Silicon2. (d'Alba's and Cosmecca's 3Q26 records were transcribed too but
 * held off the board, so their H1 2026 records are still live: each reads Aug
 * 2026 on World or Rest of world, where a lettered customs entry sits, and a
 * filed comparison is not lettered yet — companyEntries.ts.) `until` is the day the 3Q26 records were
 * prepared; if they ship later, it is moved to the day before they ship, in the
 * same change (and only then is the entry fixed for good).
 */
export const COMPANY_DRIVERS_ARCHIVE: readonly ArchivedDriver[] = [
  // clio 2Q26: replaced by its 3Q26 record (transcribed 2026-11-21).
  {
    until: "2026-11-21",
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
    until: "2026-11-21",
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
    until: "2026-11-21",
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
