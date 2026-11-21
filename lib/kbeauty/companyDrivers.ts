import type { BucketKey } from "./tradeCodes";
import type { Period } from "./tradePeriods";
import type { SeriesKey } from "./tradeRegions";

/**
 * Revenue by region for the 14 core listed K-beauty names, DECLARED line by
 * line from their filings, with the export regions and customs categories
 * each line is compared against. Client-safe: no I/O, no numbers computed.
 *
 * WHAT THIS FEEDS. The Companies view's driver framing: a company's growth is
 * read against "market growth at its mix" — Korea Customs exports, in the
 * company's own categories, to the regions its revenue comes from, weighted
 * by its own disclosed regional mix — and the gap between the two is its
 * outgrowth (share gained or lost), region by region in pp. The arithmetic
 * lives in companyFold.ts; this file only says what each company disclosed
 * and how each line maps.
 *
 * WHY DECLARED, NOT SCRAPED. Each company discloses a different taxonomy on a
 * different basis (customer location, selling entity, shipping destination,
 * IR management accounting), some only in IR decks, some only in DART notes,
 * and several restate their prior year onto a new taxonomy. No parser could
 * decide which cut to use; a person did, and wrote down why. Every amount
 * here was transcribed from the filings and then RE-DERIVED independently
 * from the same filings in a second pass (current period and prior-year
 * comparatives, 2026-10-01); every correction that pass made is applied
 * below, and the line notes say where a figure is derived rather than
 * printed.
 *
 * UNITS. KRW millions throughout, as filed (thousand-won and won figures
 * divided down; IR ₩bn figures multiplied up). USD conversion happens in the
 * fold, at the period-average USD/KRW rate (fx.ts), never here.
 *
 * THE MAPPING VOCABULARY — one word per line, so the UI can flag it:
 *  · direct      the line's geography is one of our export regions.
 *  · approximate the line is one export region plus minor countries we cannot
 *                isolate (named in `outside`), compared to that region alone.
 *                North America → United States is the usual case: Canada sits
 *                in Rest of world, which cannot be split. LG H&H's China is
 *                another: Hong Kong customers may be booked in it (placement
 *                not disclosed), and Hong Kong is not added to the comparator.
 *                A line with anything named in `outside` is never `direct`.
 *  · partial     the line is part of a wider export region (one or a few of
 *                its members) and is compared to the whole region (Silicon2's
 *                UAE → Middle East); anything the line holds outside that
 *                region is named in `outside`.
 *  · composite   the line spans several export regions and the company does
 *                not say in what proportions, so they are SUMMED — the sum's
 *                own country mix stands in for the company's. Flagged on
 *                screen: an unweighted China + Japan sum is China-heavy
 *                whatever the company's own split is.
 *  · proxy       where the line's sales finally go is not disclosed — an
 *                ODM sells mostly to brand owners, who do any exporting, or
 *                its own export share is not given — so it is compared to a stand-in
 *                (an ODM's Korea entity against World exports).
 *  · none        no export comparison.
 *
 * REST OF WORLD IS SUMMED ONLY WHERE IT IS MOST OF THE LINE. Rest of world is
 * World minus every named region — Canada, Latin America, India, Oceania
 * other than Australia, Africa, Türkiye, non-EU Europe — and it is a large
 * block. The research rows
 * added it to every composite that held one minor non-named country (Canada
 * inside "North America", Norway inside "Europe"), which would have made a
 * North America comparator mostly NOT North America. So it is summed only
 * into lines the company itself defines as "other", whose disclosed country
 * lists name Rest-of-world countries ALONGSIDE named regions — APR "Other"
 * (the Middle East, Latin America), d'Alba "Others" (Australia, India, CIS,
 * the Middle East, Latin America), VT "Other overseas" (Southeast Asia,
 * Mongolia, India, the Middle East, Latin America, Oceania, Canada, Mexico) —
 * and each is compared with the named regions it lists plus Rest of world.
 * Australia was inside Rest of world until it became a destination of its
 * own (read 15 Oct 2026; on the board from its tradeRegions `firstRead.named`
 * day), so each of the three has it added beside Rest of world to keep its
 * sum unchanged. Only d'Alba and VT name Australia or Oceania; APR's deck
 * names neither.
 * None discloses how much of the line falls in Rest of world, so the sum's
 * own mix stands in (they are flagged composite). Everywhere else the
 * uncompared remainder is named in `outside`. The second pass applied the
 * same rule to Silicon2's Canada and Manyo's India, and it is applied here to
 * every line, which is why d'Alba's Canada has no comparator either.
 *
 * THE ODM RULE (stated to the user 2026-10-01): an ODM's Korea entity is
 * compared with ALL cosmetics exports to the WORLD — most of its sales go to
 * brand owners whose onward export destinations are not disclosed — and its
 * overseas plants
 * are local-market lines with no export comparison (made and sold abroad).
 * ONE EXCEPTION, and every sentence about the rule must name it rather than
 * call each ODM World-only: Cosmecca's Englewood Lab Korea is an Incheon
 * plant exporting to Englewood's US customers, so it is compared with
 * all-cosmetics exports to the United States. The Overview limit
 * (overviewText.odmClause) and the card note (companiesView.odmNote) are
 * built from the compared lines' regions for that reason.
 * Two ODMs also carry a SECONDARY, labelled context comparison in their own
 * categories, beside the default and never replacing it (agreed 2026-10-02):
 * C&C International against Makeup exports (98% of its revenue is colour
 * cosmetics), and Genic against Skincare + Functional & sun care + Sheet
 * masks (84% of its revenue is hydrogel masks, which fall under 3304.99).
 *
 * NO COMPOSITE SCORE, NO VERDICT. The fold returns numbers and templated
 * sentences; whether an outgrowth is good news is the reader's call.
 *
 * A NEW FILING NEVER OVERWRITES A RECORD. When a company files a new period,
 * copy its record as it stands into companyDriversArchive.ts first (the
 * procedure is in that file's header), then replace it here with the new
 * period and that period's `firstDisclosure`. The quarter not yet filed is
 * weighed by the record on the board, so a past day's reading can be rebuilt
 * only from the record that was on the board that day.
 */

export type CompanyKind = "brand" | "odm" | "distributor" | "conglomerate";
export type Exchange = "KOSPI" | "KOSDAQ";
export type LineMapping = "direct" | "approximate" | "partial" | "composite" | "proxy" | "none";
/** `likely`: figures derived from rounded shares (VT). `not_disclosed`: no regional split exists. */
export type Confidence = "verified" | "likely" | "not_disclosed";

export const MAPPING_NOTE: Record<LineMapping, string> = {
  direct: "The line is one of the export regions.",
  approximate: "The line is one export region plus minor countries that cannot be isolated; compared to that region alone.",
  partial: "The line is part of a wider export region (one or a few of its members); compared to the whole region.",
  composite: "The line spans several export regions in undisclosed proportions; they are summed, so the sum's own country mix stands in for the company's.",
  proxy: "Where the line's sales finally go is not disclosed (an ODM sells mostly to brand owners, who do any exporting; or its own export share is not given); compared to a stand-in series.",
  none: "No export comparison.",
};

/** A run of calendar months, inclusive, as "YYYY-MM". */
export interface MonthSpan {
  /** "H1 2026", "2Q26". */
  label: string;
  from: Period;
  to: Period;
}

export interface RevenueLine {
  /** Stable id within the company. */
  id: string;
  /** English first, the disclosed Korean term in brackets when the source is Korean. */
  label: string;
  /** KRW mn. */
  current: number;
  prior: number;
  mapping: LineMapping;
  /** Export series summed as the comparator; empty when `mapping` is none. */
  regions: SeriesKey[];
  /** Overseas revenue Korean exports can feed. Export-linked with mapping
   *  `none` means "exported, but no defensible comparator" (counted as
   *  uncovered, never estimated). */
  exportLinked: boolean;
  /** The part of the line no compared region covers, in words. */
  outside?: string;
  /**
   * Why an export-linked line is NOT compared, when there is a declared
   * reason (a line whose revenue is only weakly linked to Korean exports —
   * mostly local production, or domestic duty-free — gets mapping `none` and
   * says why here, rather than being compared under a caveat). Printed in the
   * company's Reference profile in place of the generic "no export region
   * represents it"; never on the face of the board.
   */
  notComparedWhy?: string;
  /**
   * The 10-year register's series this line is (companyHistory/*.ts), for the
   * companies whose history is on the board. The like-for-like rule of the
   * 10-year view applies to the line through it: a declared `withhold` event
   * on this series inside the line's window means the line is not compared
   * (companyFold.applyRegister). Required on every compared line of a company
   * with a register (a test pins it).
   */
  historySeries?: string;
  /** Derived (by subtraction or from rounded shares) rather than printed. */
  derived?: string;
  note: string;
}

/**
 * A slice of the company's business mapped to customs buckets. Groups are
 * SUMMED inside (Skincare + Functional for "skincare whose functional claims
 * were not checked per SKU"), and WEIGHTED against each other only where the
 * company discloses the split.
 */
export interface CategoryGroup {
  id: string;
  label: string;
  /** Buckets of the all-cosmetics basis (tradeCodes.ts). Empty = no customs match. */
  buckets: BucketKey[];
  /** In the market comparison. False for unmatched or immaterial slices, which
   *  still count in the category-coverage figure. */
  compared: boolean;
  /** Disclosed revenue (KRW mn) or share (%) of this slice — any unit, used
   *  only as relative weights within one period. */
  weight?: { prior: number; current: number };
  note?: string;
}

export interface CategoryBasis {
  groups: CategoryGroup[];
  /** Where the weights come from, when declared. */
  weightsBasis?: string;
  rationale: string;
}

export interface CompanySource {
  what: string;
  url: string;
  where?: string;
}

/**
 * The company's FIRST public disclosure of the period a record compares
 * (`current`): the preliminary results filing (잠정실적 공정공시), the IR deck,
 * or the quarterly / half-year report — whichever came first. A notice that
 * results are coming (결산실적공시예고) or of an IR event (기업설명회 개최)
 * does not count: it carries no figure.
 *
 * Declared per company-quarter, with every transcription, because it is the
 * dividing line of the quarter's record: what the customs bank had published
 * BEFORE this date is what the board could show before the company reported.
 * Read from the DART receipt (a receipt number starts with its filing date).
 * Not on the face of the board.
 */
export interface FirstDisclosure {
  /** KST day, "2026-08-05". */
  date: string;
  kind: "preliminary" | "deck" | "report";
  /** What it is, in English, with the filed title in brackets. */
  what: string;
  url: string;
}

// ─── Customer concentration, as filed (Release 2) ───────────────────────────

/** Consolidated group, or the listed parent entity alone (separate statements / its own II.4 heading). */
export type CustomerBasis = "consolidated" | "parent";
/**
 * What the figure measures: the largest customer's share; the top three or
 * top five together (as the business section states them); or, where the
 * filing gives only the K-IFRS 1108 ¶34 statement, whether ANY customer
 * reached 10% of revenue.
 */
/**
 * `largest_named`: the largest of the customers the business section names
 * (Silicon2's II.4 lists, per business unit) — the notes name none at 10% or
 * more, and whether one customer buys from several units is not disclosed, so
 * "largest customer" would claim more than the filing does.
 */
export type CustomerMeasure = "largest" | "largest_named" | "top3" | "top5" | "each_at_10pct";
/**
 * Two absence states, never a blank and never 0%:
 *  · below_threshold — the note was read and SAYS no customer reached 10%;
 *  · not_recorded — no statement either way was found (or none was read).
 */
export type CustomerState = "value" | "below_threshold" | "not_recorded";

export interface CustomerFigure {
  state: CustomerState;
  /** "H1 2026"; "H1 2026 report" where the filing does not write the period. */
  period: string;
  /** % of revenue on the stated basis, as a percentage (35.74 = 35.74%). */
  pct?: number;
  /** The customer's revenue, KRW mn, where the filing prints it. */
  krwMn?: number;
  /** Printed by the filing (`stated`), or ₩ ÷ the same filing's same-basis revenue (`derived`). */
  how?: "stated" | "derived";
  /** The arithmetic, whenever the % is derived — the tooltip prints it. */
  derived?: string;
  /** The filing writes it as approximate ("약"). */
  approximate?: boolean;
  /** Customers the filing names — most name none. */
  named?: string[];
}

export interface CustomerConcentration {
  basis: CustomerBasis;
  measure: CustomerMeasure;
  current: CustomerFigure;
  prior: CustomerFigure;
  /** Other disclosed cuts and caveats, each one sentence, neutral. */
  notes: string[];
  /** Every figure's source, with its note or section. */
  sources: CompanySource[];
}

export interface CompanyDriver {
  /** `Company.id` in universe.ts — also the equity basket member id. */
  companyId: string;
  name: string;
  nameKo: string;
  ticker: string;
  exchange: Exchange;
  kind: CompanyKind;
  current: MonthSpan;
  prior: MonthSpan;
  /** What the lines are and how both periods were put on one basis. */
  basis: string;
  /** Why this period, where another disclosed period would read differently —
   *  shown in the driver card as a neutral note (APR: 2Q, not 1H). */
  periodNote?: string;
  /** KRW mn. Lines sum to these (within rounding). */
  total: { current: number; prior: number };
  /** Set only when the lines and `total` are NOT consolidated: "parent" = the
   *  parent's own (separate) revenue (VT, whose IR deck is the only regional
   *  split). A share of it names the basis, since the customer line beside it
   *  may be consolidated. */
  linesBasis?: "parent";
  regionalSplit: "disclosed" | "not_disclosed";
  lines: RevenueLine[];
  categories: CategoryBasis;
  /** A labelled context comparison beside the default, in the company's own
   *  categories (C&C: Makeup; Genic: Skincare + Functional & sun care + Sheet masks). */
  secondary?: { label: string; note: string; categories: CategoryBasis };
  sources: CompanySource[];
  /** The first public disclosure of `current` — the date its quarter's record divides on. */
  firstDisclosure: FirstDisclosure;
  /** Customer concentration as filed (K-IFRS 1108 ¶34 and the business section). */
  customers: CustomerConcentration;
  confidence: Confidence;
  /** Short and neutral. */
  caveats: string[];
  /** When the figures were last re-derived from the filings. */
  reviewed: string;
}

const ALL_BUCKETS: BucketKey[] = ["skincare", "functional", "makeup", "sheet_masks", "other"];

const ODM_RATIONALE =
  "The ODM rule, the board's default: the Korea entity is compared with Korea's total cosmetics exports to the World, because most of its sales go to brand owners whose onward export destinations are not disclosed. Its own direct exports, where disclosed, are named in the line note.";

const dart = (rcpNo: string) => `https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${rcpNo}`;

const H1_26: MonthSpan = { label: "H1 2026", from: "2026-01", to: "2026-06" };
const H1_25: MonthSpan = { label: "H1 2025", from: "2025-01", to: "2025-06" };
const Q2_26: MonthSpan = { label: "2Q26", from: "2026-04", to: "2026-06" };
const Q2_25: MonthSpan = { label: "2Q25", from: "2025-04", to: "2025-06" };
const Q3_26: MonthSpan = { label: "3Q26", from: "2026-07", to: "2026-09" };
const Q3_25: MonthSpan = { label: "3Q25", from: "2025-07", to: "2025-09" };

const REVIEWED = "2026-10-01";
/** The 3Q26 re-transcription (Phase B): CLIO, Manyo, Silicon2, d'Alba, Cosmecca, Amorepacific, LG H&H, Cosmax, Kolmar Korea, C&C International, iFamily SC and Genic, each tied to its income statement and re-derived. */
const REVIEWED_3Q26 = "2026-11-21";

const APR_DECK_2Q26 = "https://apr-in.aprd.io/ir/APR_%EA%B2%BD%EC%98%81%EC%8B%A4%EC%A0%81_2Q26_KOR_vF.pdf";
const APR_DECK_1Q26 = "https://apr-in.aprd.io/ir/APR_%EA%B2%BD%EC%98%81%EC%8B%A4%EC%A0%81_1Q26_KOR_vF.pdf";
const DALBA_FACTSHEET = "https://docs.google.com/spreadsheets/d/1qQAReJfvupyRJFql22JOaE1SEUypeFG2g_OFIz7I5NY";
const VT_DECK = "http://www.vt-cosmetics.co.kr/bbs/board.php?bo_table=referencelibrary&wr_id=11";
const CLIO_DECK_2Q26 =
  "https://www.cliocosmetic.com/uploads/%5B%ED%81%B4%EB%A6%AC%EC%98%A4%5D%202026%EB%85%84%202%EB%B6%84%EA%B8%B0%20%EC%8B%A4%EC%A0%81%EB%B0%9C%ED%91%9C%20%EC%9E%90%EB%A3%8C.pdf";
const CLIO_DECK_2Q25 =
  "https://www.cliocosmetic.com/uploads/%5B%ED%81%B4%EB%A6%AC%EC%98%A4%5D%202025%EB%85%84%202%EB%B6%84%EA%B8%B0%20%EC%8B%A4%EC%A0%81%EB%B0%9C%ED%91%9C%20IR%20%EC%9E%90%EB%A3%8C_250813.pdf";
const CLIO_DECK_1Q26 =
  "https://www.cliocosmetic.com/uploads/%5B%ED%81%B4%EB%A6%AC%EC%98%A4%5D%202026%EB%85%84%201%EB%B6%84%EA%B8%B0%20%EC%8B%A4%EC%A0%81%EB%B0%9C%ED%91%9C%20IR%20%EC%9E%90%EB%A3%8C.pdf";
const CLIO_DECK_3Q26 =
  "https://www.cliocosmetic.com/uploads/%5B%ED%81%B4%EB%A6%AC%EC%98%A4%5D%202026%EB%85%84%203%EB%B6%84%EA%B8%B0%20%EA%B2%BD%EC%98%81%EC%8B%A4%EC%A0%81_261113_F.pdf";
const SILICON2_DECK_3Q26 = "https://www.siliconii.com/module/board/download.php?boardid=ir&b_idx=42&idx=151";
const AP_IR = "https://www.apgroup.com/int/en/investors/amorepacific-corporation/ir-reports/quarterly-results/__icsFiles/afieldfile";

/**
 * CUSTOMER CONCENTRATION, transcribed 2026-10-02 from the H1 2026 and H1 2025
 * half-year reports (and, for APR and CLIO's quarter, the Q1 reports), then
 * re-read independently by a second pass from fresh copies of 31 filings;
 * every correction that pass made is applied here. A percentage marked
 * `derived` is the filing's own ₩ amount divided by revenue on the same basis
 * in the same filing — never another filing's denominator. Nothing is
 * estimated: a statement not found is `not_recorded`.
 *
 * Bases and measures differ by company, as filed — Kolmar Korea and Cosmecca
 * are parent-basis, Kolmar and C&C state top-N shares, the rest are
 * consolidated single customers or the ¶34 statement — so the card names the
 * basis and the measure on every line and nothing is compared across them.
 * Where a customer carries a different letter in each year's report, the
 * match rests on the identical comparative amount: inferred, not stated.
 *
 * A third, independent pass (2026-10-03) re-read every figure and confirmed
 * them; it also checked each cited report's DART version list (2026-10-02):
 * only Cosmecca H1 2025 and CLIO H1 2026 were amended, and the amended
 * versions are the ones cited. Where a filing's own label and amount disagree
 * (Cosmecca's '10% or more' row printing a 1.27% prior; Silicon2's '5% or
 * more' footnote over smaller rows) the note says so rather than choosing.
 */
const CUSTOMERS: Record<string, CustomerConcentration> = {
  apr: {
    basis: "consolidated",
    measure: "largest",
    current: {
      state: "value",
      period: "H1 2026",
      pct: 11.78,
      krwMn: 160_298.5,
      how: "derived",
      derived: "₩160,298,480k ÷ consolidated revenue ₩1,360,888,888,861 (H1 2026 income statement) = 11.78%",
    },
    prior: {
      state: "value",
      period: "H1 2025",
      pct: 11.53,
      krwMn: 68_486.0,
      how: "derived",
      derived: "₩68,485,986k ÷ consolidated revenue ₩593,767,620,563 = 11.53%",
    },
    notes: [
      "One customer, labelled 고객(A), is listed at 10% or more in each half; the H1 2025 note says it first passed 10% that half (H1 2024: ₩152,925k).",
      "On the card's quarterly basis (derived: half-year less Q1, both from the filings): 2Q26 ₩91,593,643k, 11.93% of 2Q26 revenue; 2Q25 ₩44,756,158k, 13.66%. That the Q1 and half-year figures are the same customer is implied by the label, not stated.",
      "Parent basis (separate note 8): the same amounts, 11.75% of H1 2026 parent revenue (derived).",
    ],
    sources: [
      { what: "Customer (A) ₩160,298,480k in H1 2026 and ₩68,485,986k in H1 2025; consolidated revenue", url: dart("20260814002503"), where: "H1 2026 half-year report: consolidated note 8 (영업부문, 주요 고객); consolidated income statement" },
      { what: "Customer (A) in H1 2025 and H1 2024, with the first-passed-10% footnote", url: dart("20250814001828"), where: "H1 2025 half-year report, consolidated note 8" },
      { what: "Customer (A) in Q1 2026 (₩68,704,837k) and Q1 2025 (₩23,729,828k)", url: dart("20260515001577"), where: "Q1 2026 quarterly report, consolidated note 8" },
      { what: "No customer at 10% or more in Q1 2025", url: dart("20250515001164"), where: "Q1 2025 quarterly report, consolidated note 8" },
    ],
  },
  "dalba-global": {
    basis: "consolidated",
    measure: "largest",
    current: {
      state: "value",
      period: "H1 2026",
      pct: 10.12,
      krwMn: 36_247.9,
      how: "derived",
      derived: "₩36,247,855k ÷ consolidated revenue ₩358,102,940,883 = 10.12%",
    },
    prior: { state: "below_threshold", period: "H1 2025" },
    notes: [
      "The H1 2026 note lists customer A without writing out the 10% threshold, so its place at 10% or more rests on the derived 10.12%. The same note shows it at ₩0 in H1 2025.",
      "Parent basis: 10.50% of H1 2026 parent revenue (derived).",
    ],
    sources: [
      { what: "Customer A ₩36,247,855k (H1 2026), ₩0 (H1 2025); consolidated revenue", url: dart("20260814001262"), where: "H1 2026 half-year report: consolidated note 26 (주요 고객); separate note 25; consolidated income statement" },
      { what: "No external customer at 10% or more in H1 2025 or H1 2024", url: dart("20250814002391"), where: "H1 2025 half-year report, consolidated note 25(2); separate note 24(2)" },
    ],
  },
  vt: {
    basis: "consolidated",
    measure: "largest",
    current: {
      state: "value",
      period: "H1 2026",
      pct: 11.6,
      krwMn: 28_449.9,
      how: "stated",
      derived: "Printed ratio 0.1160. Check: ₩28,449,937k ÷ consolidated revenue ₩245,959,168,417 = 11.57%",
    },
    prior: {
      state: "value",
      period: "H1 2025",
      pct: 19.2,
      krwMn: 40_785.9,
      how: "stated",
      derived: "Printed ratio 0.1920. Check: ₩40,785,876k ÷ consolidated revenue ₩211,970,485,800 = 19.24%",
    },
    notes: [
      "One customer, V사, at the ratio the note prints (0.1160 against 0.1920); the derived checks on the filing's own revenue are 11.57% and 19.24%, so the printed ratios are shown as stated.",
      "The H1 2025 report also listed a second customer, Q사, at 10.5% of H1 2025 revenue; the H1 2026 comparative omits it, and whether it fell below 10% in H1 2026 is not stated.",
      "Parent basis (separate note 4): V사 14.3% against 22.0%, as printed.",
      "V사's amounts match, to the ₩10mn, the parent's sales to VT JAPAN (separate note 27: ₩28.45bn and ₩40.79bn) — a 20.3% associate through 3Q25 and a 100% subsidiary since, so consolidated figures now eliminate those sales. If V사 were VT JAPAN, the H1 2026 consolidated note would be listing a sale it eliminates; the filing does not say which it is.",
    ],
    sources: [
      { what: "V사 ₩28,449,937k, ratio 0.1160 (H1 2026) and ₩40,785,876k, ratio 0.1920 (H1 2025)", url: dart("20260813001156"), where: "H1 2026 half-year report: consolidated note 4 (부문정보, 주요 고객); separate note 4" },
      { what: "V사 19.2% and Q사 10.5% of H1 2025 revenue", url: dart("20250812000592"), where: "H1 2025 half-year report, consolidated note 4(3)" },
    ],
  },
  clio: {
    basis: "consolidated",
    measure: "largest",
    current: {
      state: "value",
      period: "H1 2026",
      pct: 35.74,
      krwMn: 59_030.8,
      how: "derived",
      derived: "₩59,030,832k ÷ consolidated revenue ₩165,153,041,056 = 35.74%",
    },
    prior: {
      state: "value",
      period: "H1 2025",
      pct: 31.58,
      krwMn: 51_936.8,
      how: "derived",
      derived: "₩51,936,843k ÷ consolidated revenue ₩164,465,536,031 = 31.58%",
    },
    notes: [
      "The H1 2026 note prints one '주요 고객' row without a count; that it is one customer rests on the H1 2025 report (one customer, ₩51,937mn) and the Q1 2026 report (one customer in each quarter).",
      "On the card's quarterly basis (derived: half-year less Q1): 2Q26 ₩29,507,879k, 33.99% of 2Q26 revenue; 2Q25 ₩23,877,717k, 29.07%.",
      "Parent basis: 37.50% against 32.36% of parent revenue (derived).",
    ],
    sources: [
      { what: "Major customer ₩59,030,832k (H1 2026) and ₩51,936,843k (H1 2025); consolidated revenue (the amendment changed notes 12 and 35 only)", url: dart("20260814004258"), where: "H1 2026 half-year report [기재정정]: consolidated note 4 (영업부문); separate note 4; consolidated income statement" },
      { what: "One customer at 10% or more, ₩51,937mn (H1 2024: one, ₩56,177mn)", url: dart("20250814001809"), where: "H1 2025 half-year report, consolidated note 4.3" },
      { what: "One customer in Q1 2026 (₩29,522,953k) and Q1 2025 (₩28,059,126k)", url: dart("20260513000622"), where: "Q1 2026 quarterly report, consolidated note 4.3" },
    ],
  },
  "ifamily-sc": {
    basis: "consolidated",
    measure: "largest",
    current: {
      state: "value",
      period: "H1 2026",
      pct: 29.79,
      krwMn: 33_815.5,
      how: "derived",
      derived: "A사 ₩33,815,514k ÷ consolidated revenue ₩113,507,432,157 = 29.79%",
    },
    prior: {
      state: "value",
      period: "H1 2025",
      pct: 42.52,
      krwMn: 47_645.7,
      how: "derived",
      derived: "A사 ₩47,645,710k ÷ consolidated revenue ₩112,053,408,395 = 42.52%",
    },
    notes: [
      "Three customers at 10% or more in each half (all derived): A 29.79% against 42.52%, C 20.95% against 15.90%, K 14.43% against 16.67% — together 65.17% against 75.09%.",
      "C in the H1 2026 note carries H사's identical ₩17,814,781k comparative in the H1 2025 report: the match is inferred, not stated.",
    ],
    sources: [
      { what: "A사, K사 and C사 with H1 2025 comparatives; revenue", url: dart("20260813000938"), where: "H1 2026 half-year report: consolidated note 33.3 (separate note 33.3 identical); consolidated income statement" },
      { what: "A사, K사 and H사 for H1 2025 and H1 2024", url: dart("20250814001244"), where: "H1 2025 half-year report, consolidated note 33.3" },
    ],
  },
  manyo: {
    basis: "consolidated",
    measure: "largest",
    current: {
      state: "value",
      period: "H1 2026",
      pct: 20.64,
      krwMn: 10_884.0,
      how: "stated",
      derived: "Check: ₩10,883,986k ÷ revenue ₩52,725,030k = 20.64%",
    },
    prior: {
      state: "value",
      period: "H1 2025",
      pct: 18.09,
      krwMn: 10_596.5,
      how: "stated",
      derived: "Check: ₩10,596,484k ÷ revenue ₩58,562,694k = 18.09%",
    },
    notes: [
      "The largest customer, A 사, is at 10% or more in both halves (both percentages printed in II.4).",
      "A second customer, B 사, was 14.22% of H1 2025 revenue (₩8,328,341k) and is listed '-' for H1 2026: not at 10% or more.",
    ],
    sources: [
      { what: "A 사 ₩10,883,986k = 20.64% of H1 2026 revenue", url: dart("20260814002458"), where: "H1 2026 half-year report, II.4 (판매경로 및 매출처)" },
      { what: "A 사 ₩10,883,986k / ₩10,596,484k; B 사 '-' / ₩8,328,341k", url: dart("20260814002458"), where: "H1 2026 half-year report, consolidated note 15(6) (separate note 15(5) identical)" },
      { what: "A 사 18.09% and B 사 14.22% of H1 2025 revenue", url: dart("20250814003076"), where: "H1 2025 half-year report, II.4" },
      { what: "A 사 ₩10,596,484k (H1 2024 ₩11,306,188k) and B 사 ₩8,328,341k (H1 2024 '-')", url: dart("20250814003076"), where: "H1 2025 half-year report, consolidated note 15(6)" },
    ],
  },
  silicon2: {
    basis: "consolidated",
    measure: "largest_named",
    current: { state: "value", period: "H1 2026", pct: 4.08, krwMn: 30_563, how: "stated", named: ["Boots UK"] },
    prior: { state: "value", period: "H1 2025", pct: 5.52, krwMn: 28_195, how: "stated", named: ["Orien Trade Group"] },
    notes: [
      "The largest named customer in II.4's per-business-unit lists, and a different customer in each half. No customer reached 10% of revenue in either half (note 4(2)).",
      "Whether any customer buys from more than one business unit is not disclosed, which bears on calling it the largest.",
      "The H1 2025 report prints Orien Trade Group at 5.52% in one table and 5.53% in another.",
    ],
    sources: [
      { what: "Boots UK ₩30,563mn, 4.08% of revenue", url: dart("20260814003895"), where: "H1 2026 half-year report, II.4 마. (주요 매출처)" },
      { what: "No external customer at 10% or more in H1 2026 or H1 2025", url: dart("20260814003895"), where: "H1 2026 half-year report, consolidated note 4(2); separate note 4(2)" },
      { what: "Orien Trade Group ₩28,195mn, 5.52% of revenue (the table's footnote says customers at 5% or more; it also lists smaller ones)", url: dart("20250814001307"), where: "H1 2025 half-year report, II.4 마." },
    ],
  },
  amorepacific: {
    basis: "consolidated",
    measure: "each_at_10pct",
    current: { state: "below_threshold", period: "H1 2026" },
    prior: { state: "below_threshold", period: "H1 2025" },
    notes: ["The same statement on the parent basis (separate note 4) in both halves."],
    sources: [
      { what: "No external customer at 10% or more of consolidated revenue in H1 2026 or H1 2025", url: dart("20260814002449"), where: "H1 2026 half-year report: consolidated note 4 (부문별 정보); separate note 4; II.4 4)" },
      { what: "The same for H1 2025 and H1 2024", url: dart("20250814001993"), where: "H1 2025 half-year report: consolidated note 4; separate note 4; II.4" },
    ],
  },
  "lg-hnh": {
    basis: "consolidated",
    measure: "each_at_10pct",
    current: { state: "below_threshold", period: "H1 2026" },
    prior: { state: "below_threshold", period: "H1 2025" },
    notes: ["The whole company, Beauty, Home Care & Daily Beauty and Refreshment together. No parent-basis statement is made."],
    sources: [
      { what: "No customer at 10% or more of consolidated revenue in H1 2026 or H1 2025", url: dart("20260814002412"), where: "H1 2026 half-year report, consolidated note 4 (영업부문)" },
      { what: "The same for H1 2025 and H1 2024", url: dart("20250814002650"), where: "H1 2025 half-year report, consolidated note 4" },
    ],
  },
  cosmax: {
    basis: "consolidated",
    measure: "each_at_10pct",
    current: { state: "below_threshold", period: "H1 2026" },
    prior: { state: "below_threshold", period: "H1 2025" },
    notes: ["No parent-basis statement is made."],
    sources: [
      { what: "No external customer at 10% or more of consolidated revenue in H1 2026 or H1 2025", url: dart("20260813001436"), where: "H1 2026 half-year report, consolidated note 34 (영업부문)" },
      { what: "The same for H1 2025 and H1 2024", url: dart("20250814000437"), where: "H1 2025 half-year report, consolidated note 37" },
    ],
  },
  "kolmar-korea": {
    basis: "parent",
    measure: "top5",
    current: {
      state: "value",
      period: "H1 2026 report",
      pct: 36.0,
      how: "stated",
      named: ["Atomy", "Goodai Global", "CJ Olive Young", "The Pure Lab", "The Founders"],
    },
    prior: {
      state: "value",
      period: "H1 2025 report",
      pct: 34.2,
      how: "stated",
      named: ["Atomy", "CJ Olive Young", "Goodai Global", "Carver Korea", "Dongkook Pharmaceutical"],
    },
    notes: [
      "Stated under the parent entity's heading (한국콜마㈜); the sentence does not write the period or the denominator. Two of the five changed between the reports.",
      "Neither report's segment note (note 23, consolidated or separate) states whether any customer reached 10%: not recorded.",
    ],
    sources: [
      { what: "Top five customers 36.0%, named", url: dart("20260814002721"), where: "H1 2026 half-year report, II.4 나. (판매경로 및 판매방법)" },
      { what: "Top five customers 34.2%, named", url: dart("20250814003001"), where: "H1 2025 half-year report, II.4 나." },
    ],
  },
  cosmecca: {
    basis: "parent",
    measure: "largest",
    current: {
      state: "value",
      period: "H1 2026",
      pct: 15.95,
      krwMn: 51_210.3,
      how: "derived",
      derived: "₩51,210,332,708 ÷ parent revenue ₩321,039,808,966 = 15.95%",
    },
    prior: { state: "below_threshold", period: "H1 2025" },
    notes: [
      "The row is labelled '당사 매출액 10% 이상 차지하는 고객1' (a customer at 10% or more of the Company's revenue). It also sits in the consolidated note, where ₩51.2bn would be 12.45% of consolidated revenue (derived; the filing states no consolidated percentage).",
      "Under the same label the H1 2026 note prints this customer's H1 2025 purchases, ₩2,335,846,898 — 1.27% of H1 2025 parent revenue (derived), below the 10% its label states. The prior shown is the H1 2025 report's own statement: no customer at 10% or more.",
      "II.4 (5) says no customer reached 10% of consolidated revenue in either half, which the notes contradict; it repeats the H1 2025 wording.",
    ],
    sources: [
      { what: "Customer 1 ₩51,210,332,708 (H1 2026) and ₩2,335,846,898 (H1 2025)", url: dart("20260814003595"), where: "H1 2026 half-year report: consolidated note 20-1; separate note 20-2; separate income statement" },
      { what: "II.4 statement of no customer at 10% or more (contradicted by the notes)", url: dart("20260814003595"), where: "H1 2026 half-year report, II.4 (5)" },
      { what: "No customer at 10% or more in H1 2025 (amended report; the amendment changed R&D cost only)", url: dart("20251114002682"), where: "H1 2025 half-year report [기재정정], consolidated note 22; separate note 23" },
    ],
  },
  "cnc-intl": {
    basis: "consolidated",
    measure: "top3",
    current: { state: "value", period: "H1 2026 report", pct: 24.5, how: "stated", approximate: true },
    prior: { state: "value", period: "H1 2025 report", pct: 27.97, how: "stated", approximate: true },
    notes: [
      "The top three are located in Korea and North America. The consolidated note says no customer reached 10% in either half.",
      "On the parent basis, separate note 35 lists one customer at ₩13,811,650k, ratio 0.1041 (10.41% of parent revenue; 9.58% of consolidated, derived). That table has no period heading: it is dated to H1 2026 only because the ratio matches that denominator. The H1 2025 separate note is silent.",
    ],
    sources: [
      { what: "Top three customers about 24.5% of revenue", url: dart("20260814002473"), where: "H1 2026 half-year report, II.4 (5) (주요 매출처)" },
      { what: "No customer at 10% or more (consolidated); parent customer 1, ratio 0.1041", url: dart("20260814002473"), where: "H1 2026 half-year report: consolidated note 34; separate note 35" },
      { what: "Top three customers about 27.97% of revenue; no customer at 10% or more", url: dart("20250814001817"), where: "H1 2025 half-year report: II.4 (5); consolidated note 31(2)" },
    ],
  },
  genic: {
    basis: "consolidated",
    measure: "largest",
    current: {
      state: "value",
      period: "H1 2026",
      pct: 69.8,
      krwMn: 54_841.6,
      how: "derived",
      derived: "A사 ₩54,841,649k ÷ consolidated revenue ₩78,566,374,757 = 69.80%",
    },
    prior: {
      state: "value",
      period: "H1 2025",
      pct: 68.91,
      krwMn: 29_272.2,
      how: "derived",
      derived: "₩29,272,178k ÷ consolidated revenue ₩42,476,915,748 = 68.91%",
    },
    notes: ["The H1 2025 report labels it C사; the match rests on the identical ₩29,272,178k comparative, so it is inferred, not stated."],
    sources: [
      { what: "A사 ₩54,841,649k (H1 2026) and ₩29,272,178k (H1 2025)", url: dart("20260813001174"), where: "H1 2026 half-year report: consolidated note 4(5); II.4 다.; income statement" },
      { what: "C사 ₩29,272,178k (H1 2024 ₩2,285,250k), a new customer", url: dart("20250814002438"), where: "H1 2025 half-year report, consolidated note 4(5)" },
    ],
  },
};

/**
 * FIRST DISCLOSURE of each record's current period (2Q26 for APR; H1 2026
 * for VT; 3Q26 for the rest). The
 * H1 2026 and 2Q26 disclosures were read 2026-10-06 from the public DART filing list
 * (dart.fss.or.kr, 15 Jul – 6 Oct 2026, every results-bearing filing kept).
 * The earliest filing carrying the period's figures, by receipt date. A
 * results notice (결산실적공시예고) and an IR-event notice do not count; the
 * IR notices filed before a company's first results filing were read, and
 * each names a later event day (VT 14 Aug, Silicon2 13 Aug, C&C 10 Aug), so
 * none came first. VT, iFamily SC and Genic filed no preliminary results: the
 * half-year report is their first disclosure.
 *
 * The 3Q26 records were read the same way on 2026-11-21 (DART list 1 Oct –
 * 21 Nov 2026). Silicon2's IR
 * notice of 10 Nov carries no figure; its deck and preliminary filing are both
 * dated 11 Nov. Manyo filed no 3Q26 preliminary results, so its quarterly
 * report (16 Nov) is the first disclosure. Kolmar Korea, C&C International,
 * iFamily SC and Genic were read on the list again later that day (1 Oct –
 * 21 Nov): Kolmar Korea's IR notice of 30 Oct names its 3Q26 call for 6 Nov,
 * the day of its preliminary filing; iFamily SC (whose October filings are
 * a third party's tender offer) and Genic filed no 3Q26 preliminary results,
 * so their quarterly reports (16 Nov) are the first disclosure.
 */
const PRELIM = "Preliminary consolidated results (연결재무제표기준영업(잠정)실적(공정공시))";
const HALF_REPORT = "H1 2026 half-year report (반기보고서)";
const Q3_REPORT = "3Q26 quarterly report (분기보고서)";
const FIRST_DISCLOSURES: Record<string, FirstDisclosure> = {
  apr: { date: "2026-08-05", kind: "preliminary", what: PRELIM, url: dart("20260805800100") },
  "dalba-global": { date: "2026-11-12", kind: "preliminary", what: PRELIM, url: dart("20261112800251") },
  vt: { date: "2026-08-13", kind: "report", what: HALF_REPORT, url: dart("20260813001156") },
  // 3Q26 (2026-11-21). The deck is dated 13 Nov, the day after the preliminary filing.
  clio: { date: "2026-11-12", kind: "preliminary", what: PRELIM, url: dart("20261112900880") },
  "ifamily-sc": { date: "2026-11-16", kind: "report", what: Q3_REPORT, url: dart("20261116000382") },
  manyo: { date: "2026-11-16", kind: "report", what: Q3_REPORT, url: dart("20261116001172") },
  // The 3Q26 results deck is dated the same day (2026-11-11); the DART receipt is cited.
  silicon2: { date: "2026-11-11", kind: "preliminary", what: PRELIM, url: dart("20261111900551") },
  amorepacific: { date: "2026-10-29", kind: "preliminary", what: PRELIM, url: dart("20261029800690") },
  "lg-hnh": { date: "2026-11-03", kind: "preliminary", what: PRELIM, url: dart("20261103800407") },
  cosmax: { date: "2026-11-11", kind: "preliminary", what: PRELIM, url: dart("20261111800375") },
  // The consolidated and the separate preliminary results were filed the same day; the consolidated one is cited.
  "kolmar-korea": { date: "2026-11-06", kind: "preliminary", what: PRELIM, url: dart("20261106800151") },
  cosmecca: { date: "2026-11-06", kind: "preliminary", what: PRELIM, url: dart("20261106900602") },
  "cnc-intl": { date: "2026-11-09", kind: "preliminary", what: PRELIM, url: dart("20261109900490") },
  genic: { date: "2026-11-16", kind: "report", what: Q3_REPORT, url: dart("20261116000972") },
};

export const COMPANY_DRIVERS: CompanyDriver[] = [
  // ── APR ────────────────────────────────────────────────────────────────
  {
    companyId: "apr",
    name: "APR Corp",
    nameKo: "에이피알",
    ticker: "278470.KS",
    exchange: "KOSPI",
    kind: "brand",
    // Quarterly on purpose, the stated default: 2Q is the period the deck
    // prints for both years on its new five-region taxonomy. A 1H comparison
    // is constructible (NA, Europe and Other printed; Korea summed from two
    // decks; Asia a derived residual) and reads Asia very differently — see
    // the Asia note — so the choice is stated rather than hidden.
    current: Q2_26,
    prior: Q2_25,
    // 1H Asia is the residual of the 1H totals in the DART half-year income
    // statement (₩1,360,889mn and ₩593,768mn, which equal the 1Q and 2Q deck
    // totals summed) less Korea (1Q + 2Q decks: ₩128,606mn and ₩151,413mn)
    // and the 1H North America, Europe and Other the 2Q26 deck prints on p.8:
    // ₩256,945mn against ₩183,768mn. Both notes name that source the same
    // way. Pinned by companyDrivers.test.ts.
    periodNote:
      "Compared as single quarters, year on year (2Q26 against 2Q25): the only period the deck discloses on one regional taxonomy for every region (2Q25 restated onto the 2Q26 five-region table). The half-year reads Asia differently: in KRW, 1H +39.8% against 2Q +14.5% (1H Asia is derived: the 1H total in the DART half-year income statement, less Korea and the 1H North America, Europe and Other the deck prints).",
    basis:
      "IR deck 'sales by region' (지역별 매출), consolidated, preliminary and unaudited; both quarters in one table, 2Q25 restated by the company onto the 2Q26 five-region taxonomy. Restating 2025 for IFRS 18 did not change revenue (2Q25 total equals the original preliminary filing). Whether regions follow customer location or ship-to destination is not stated. Overseas sales go through overseas subsidiaries and distributors; the split between them is not disclosed.",
    total: { current: 767_533, prior: 327_735 },
    regionalSplit: "disclosed",
    lines: [
      {
        id: "korea",
        label: "Korea (한국)",
        current: 63_315,
        prior: 74_050,
        mapping: "none",
        regions: [],
        exportLinked: false,
        note: "Domestic. Holds all of the non-core apparel and photo-studio revenue (DART: that business is domestic only); without it Korea was ₩55.95bn vs ₩63.43bn, −11.8% (derived). IR 1H25 Korea (₩151.4bn) is ₩1.45bn above DART 1H25 domestic sales (₩150.0bn); 1H26 agrees.",
      },
      {
        id: "north_america",
        label: "North America (북미)",
        current: 376_251,
        prior: 103_195,
        mapping: "approximate",
        regions: ["US"],
        exportLinked: true,
        outside: "Canada (and possibly Mexico), in Rest of world",
        note: "No US-only figure for either quarter. US-dominant: in 1Q26 (older taxonomy) the US was ₩248.5bn of a derived ₩271.6bn North America (91.5%). Deck drivers: online, plus Target, Walmart and Nordstrom entry.",
      },
      {
        id: "europe",
        label: "Europe (유럽)",
        current: 145_084,
        prior: 30_204,
        mapping: "composite",
        regions: ["EU27", "UK"],
        exportLinked: true,
        outside: "non-EU Europe other than the UK, in Rest of world; whether Russia is here or in Other is not disclosed",
        note: "Country mix not disclosed; the deck cites online launches in five major countries. Sales subsidiaries in the UK, France and the Netherlands.",
      },
      {
        id: "asia",
        label: "Asia (아시아)",
        current: 121_142,
        prior: 105_757,
        mapping: "composite",
        regions: ["JP", "CN", "HK", "TW", "ASEAN"],
        exportLinked: true,
        outside: "India (APR GLOBAL INDIA, acquired 2026-03-16; whether it sits in Asia or Other is not disclosed) and other Asia, in Rest of world",
        note: "Not split in either quarter; for scale, the 1Q26 deck gave Japan ₩58.9bn and Greater China ₩30.7bn. The quarter choice matters most here: in KRW, 2Q is +14.5%, while 1H (Asia derived as the residual of the 1H total in the DART half-year income statement, ₩183.8bn → ₩256.9bn) is +39.8% and the implied 1Q +74.1%.",
      },
      {
        id: "other",
        label: "Other (기타)",
        current: 61_741,
        prior: 14_529,
        mapping: "composite",
        regions: ["AU", "ME", "ROW"],
        exportLinked: true,
        note: "The deck names the Middle East and Latin America as the expansion regions here; no country amounts. Russia & Central Asia is not mapped because the deck never places Russia. Australia is compared only because it sat in Rest of world before it became a destination of its own; the deck does not name it.",
      },
    ],
    categories: {
      groups: [
        {
          id: "cosmetics",
          label: "Cosmetics and beauty (medicube etc.)",
          buckets: ["skincare", "functional"],
          compared: true,
          weight: { prior: 227_062, current: 648_281 },
          note: "Mainly medicube dermocosmetic skincare: Skincare, or Functional & sun care where a SKU carries an MFDS functional claim (not checked per SKU); the deck names a sun cream. APRILSKIN colour and forment fragrance are minor and unquantified.",
        },
        {
          id: "devices",
          label: "Beauty devices (AGE-R, Booster Glow)",
          buckets: [],
          compared: false,
          weight: { prior: 90_049, current: 111_887 },
          note: "NOT matched to the home beauty device export line (HSK 8543702020): APR's FY2025 device revenue (₩407.0bn) exceeded Korea's entire exports under that code (about $166mn), so the code cannot stand for APR's devices. Devices are not split by region, so they stay inside the regional lines.",
        },
        {
          id: "other",
          label: "Other (apparel, photo studios)",
          buckets: [],
          compared: false,
          weight: { prior: 10_623, current: 7_365 },
          note: "Not cosmetics; domestic only.",
        },
      ],
      weightsBasis: "2Q26 IR deck p.5 business split, 2Q25 and 2Q26 (₩mn).",
      rationale:
        "The market comparison covers the cosmetics business only. Devices sit inside every regional line (they are not split by region), so APR's regional growth includes devices that have no export comparator.",
    },
    sources: [
      { what: "Region table, 2Q25 and 2Q26 with YoY", url: APR_DECK_2Q26, where: "2Q26 IR deck p.7 (지역별 매출)" },
      { what: "Domestic/overseas split and region shares, both quarters", url: APR_DECK_2Q26, where: "2Q26 IR deck p.6" },
      { what: "Business split (cosmetics/beauty, devices, other), both quarters", url: APR_DECK_2Q26, where: "2Q26 IR deck p.5" },
      { what: "1H25 vs 1H26 for North America, Europe and Other", url: APR_DECK_2Q26, where: "2Q26 IR deck p.8 (Appendix)" },
      { what: "IFRS 18 early adoption, 2025 restated", url: APR_DECK_2Q26, where: "2Q26 IR deck p.2" },
      { what: "2Q26 preliminary results (Q2 ₩767,533mn)", url: dart("20260805800100"), where: "연결재무제표기준영업(잠정)실적, table 1" },
      { what: "2Q25 preliminary results as first filed (₩327,735mn)", url: dart("20250806800043"), where: "연결재무제표기준영업(잠정)실적, table 1" },
      { what: "1Q26 deck, older taxonomy (US, Japan, Greater China, Korea and the total, 1Q25/1Q26)", url: APR_DECK_1Q26, where: "1Q26 IR deck p.7" },
      { what: "H1 2026 half-year report: 1H totals (₩1,360,889mn and ₩593,768mn), export channels, product table, subsidiaries", url: dart("20260814002503"), where: "III-2-2 (consolidated income statement), II-2, II-4, XII" },
      { what: "H1 2025 half-year report: 1H25 domestic sales ₩149,964mn", url: dart("20250814001828"), where: "II-4" },
    ],
    firstDisclosure: FIRST_DISCLOSURES["apr"],
    customers: CUSTOMERS["apr"],
    confidence: "verified",
    caveats: [
      "Every overseas line spans several countries; there is no US-only, Japan-only or China-only figure for 2Q in either year.",
      "Regional detail is from the IR deck only (unaudited); DART gives no country split.",
      "Part of overseas revenue is resale by local subsidiaries (size undisclosed), so customs records it at transfer price and on shipment timing.",
      "The mix moved a lot: North America and Europe went from 40% to 68% of revenue between 2Q25 and 2Q26, so base-period and current-period weights give very different mixes.",
      "A 10%+ customer (₩160.3bn in H1 2026) is unnamed.",
    ],
    reviewed: REVIEWED,
  },

  // ── d'Alba Global ──────────────────────────────────────────────────────
  {
    companyId: "dalba-global",
    name: "d'Alba Global",
    nameKo: "달바글로벌",
    ticker: "483650.KS",
    exchange: "KOSPI",
    kind: "brand",
    // 3Q26 against 3Q25 (re-transcribed 2026-11-21; the H1 2026 record is in
    // companyDriversArchive.ts). The country table is cumulative only, so every
    // DART line is 9M less H1, each year from the same filing family: 9M26 and
    // its 9M25 comparative (3Q26 report note 26(3)) less H1 2026 and its H1 2025
    // comparative (H1 2026 report note 26). The derived totals equal the printed
    // three-month revenue (₩155,591,233k and ₩114,165,749k).
    current: Q3_26,
    prior: Q3_25,
    basis:
      "DART consolidated geography by customer location, nine months less the half-year (3Q26 quarterly report note 26(3), 9M 2026 with 9M 2025 in the same table, less H1 2026 report note 26); the derived quarters equal the printed three-month revenue. 3Q25 is on the AMENDED basis: the 3Q25 report was amended on 2026-02-19 to net sales incentives out of Russia (9M 2025 Russia ₩44,048,936k → ₩40,874,271k), and the 3Q26 report's 9M 2025 comparative is the amended figure. DART's 'other countries' is split, the same way in both years, into the company factsheet's 3Q regions (₩mn, management accounting).",
    total: { current: 155_591.2, prior: 114_165.7 },
    regionalSplit: "disclosed",
    lines: [
      {
        id: "korea",
        label: "Korea (본사 소재지 국가)",
        current: 39_037.1,
        prior: 40_701.5,
        mapping: "none",
        regions: [],
        exportLinked: false,
        derived: "9M less H1, DART note 26 (equals the printed three-month domestic revenue)",
        note: "Domestic.",
      },
      {
        id: "japan",
        label: "Japan (일본)",
        current: 22_963.8,
        prior: 18_442.0,
        mapping: "direct",
        regions: ["JP"],
        exportLinked: true,
        derived: "9M less H1, DART note 26",
        note: "Mostly booked by the Korean parent in H1 2026 (Dalba Japan's own H1 revenue was ₩1.06bn), so transfer pricing is a small factor. The factsheet's 3Q26 Japan (₩24,703mn) is ₩1.74bn above this DART figure; the difference sits in DART's other countries (see the reconciliation line). How customs attributes small-parcel exports by country is not verified (see caveats).",
      },
      {
        id: "us",
        label: "United States (미국)",
        current: 19_221.4,
        prior: 15_644.8,
        mapping: "direct",
        regions: ["US"],
        exportLinked: true,
        derived: "9M less H1, DART note 26",
        note: "US only (Canada is the separate line below). Mostly parent-booked in H1 2026 (DALBA USA's own H1 revenue was ₩2.31bn).",
      },
      {
        id: "russia",
        label: "Russia (러시아)",
        current: 15_005.1,
        prior: 11_569.8,
        mapping: "partial",
        regions: ["RUCA"],
        exportLinked: true,
        derived: "9M less H1, DART note 26; 3Q25 on the amended 9M 2025",
        note: "3Q25 is net of sales incentives (the amended 3Q25 report; ₩14.74bn as first filed). The export region also holds the five Central Asian states, while d'Alba books other CIS sales in Others. DALBA RUS resells, so customs records shipments to it at transfer price. The company's 2Q26 call notes said about ₩3.0bn of a Gold Apple shipment slipped from late June into July, which falls in 3Q26.",
      },
      {
        id: "asean",
        label: "ASEAN (in 기타 국가; company factsheet)",
        current: 22_406,
        prior: 14_428,
        mapping: "direct",
        regions: ["ASEAN"],
        exportLinked: true,
        derived: "Factsheet 3Q column, management accounting",
        note: "Singapore, Vietnam, Indonesia, Malaysia, the Philippines and others (factsheet note 3).",
      },
      {
        id: "europe",
        label: "Europe (in 기타 국가; company factsheet)",
        current: 16_444,
        prior: 6_241,
        mapping: "composite",
        regions: ["EU27", "UK"],
        exportLinked: true,
        derived: "Factsheet 3Q column, management accounting",
        outside: "non-EU Europe other than the UK, in Rest of world",
        note: "Italy, the UK, Spain, Germany and others (factsheet note 2).",
      },
      {
        id: "pan_china",
        label: "Pan-China (in 기타 국가; company factsheet)",
        current: 7_940,
        prior: 3_398,
        mapping: "composite",
        regions: ["CN", "HK", "TW"],
        exportLinked: true,
        derived: "Factsheet 3Q column, management accounting",
        note: "Country list not given. DALBA (Shanghai) was set up 2026-06-04; shipments to it would be recorded by customs at transfer price.",
      },
      {
        id: "canada",
        label: "Canada (derived)",
        current: 3_996.6,
        prior: 1_986.2,
        mapping: "none",
        regions: [],
        exportLinked: true,
        derived: "Factsheet 3Q North America (USA + Canada: ₩23,218mn / ₩17,631mn) less DART United States",
        note: "No comparison: Canada sits in Rest of world, a residual (Latin America, India, Africa, Oceania other than Australia, Türkiye) that does not represent it.",
      },
      {
        id: "others",
        label: "Others (in 기타 국가; company factsheet)",
        current: 6_839,
        prior: 1_756,
        mapping: "composite",
        regions: ["AU", "ME", "RUCA", "ROW"],
        exportLinked: true,
        derived: "Factsheet 3Q column, management accounting",
        note: "Australia, India, CIS, the Middle East and Latin America, per the company's call notes.",
      },
      {
        id: "reconciliation",
        label: "Factsheet-to-DART difference (derived)",
        current: 1_738.2,
        prior: -1.5,
        mapping: "none",
        regions: [],
        exportLinked: false,
        derived: "DART other countries (₩59,363.8mn / ₩27,807.7mn) less the factsheet lines",
        note: "Basis: the factsheet books ₩1.74bn more in Japan in 3Q26 (₩24,703mn) than DART's customer-location Japan (₩22,963.8mn); DART has it in other countries. In 3Q25 the two agree within rounding.",
      },
    ],
    categories: {
      groups: [
        {
          id: "skincare_sun",
          label: "Mist serums, creams and sun care",
          buckets: ["skincare", "functional"],
          compared: true,
          weight: { prior: 54_452, current: 83_050 },
          note: "Mist serum and cream go to Skincare, or Functional & sun care with an MFDS functional claim (not checked per SKU); all SPF is functional in Korea.",
        },
        {
          id: "masks",
          label: "Masks",
          buckets: ["sheet_masks"],
          compared: true,
          weight: { prior: 6_162, current: 8_826 },
          note: "Sheet masks only if nonwoven; hydrogel or wash-off masks fall under 3304.99 in the customs rulings. The type is not disclosed.",
        },
        {
          id: "other",
          label: "Other cosmetics (undefined by the company)",
          buckets: ["other"],
          compared: true,
          weight: { prior: 12_164, current: 23_983 },
          note: "The company does not define the line; Other cosmetics (hair, body, cleansers) is a best fit.",
        },
        {
          id: "devices",
          label: "Devices",
          buckets: [],
          compared: false,
          weight: { prior: 512, current: 395 },
          note: "Immaterial (under 1% of overseas revenue).",
        },
      ],
      weightsBasis: "Company factsheet: overseas revenue by product, 3Q25 and 3Q26 (₩mn): mists + sunscreens + creams; masks; others; devices.",
      rationale:
        "Weighted by d'Alba's own overseas product mix. No product split by region is disclosed, so every region uses the same category weights.",
    },
    sources: [
      { what: "Geography by customer location, 9M 2026 and 9M 2025 (₩k); three-month domestic/overseas revenue", url: dart("20261116000110"), where: "3Q26 quarterly report, consolidated note 26(1) and 26(3)" },
      { what: "Geography by customer location, H1 2026 and H1 2025 (₩k), subtracted from 9M", url: dart("20260814001262"), where: "H1 2026 half-year report, consolidated note 26" },
      { what: "9M 2025 geography as amended (Russia ₩40,874,271k), against the original ₩44,048,936k", url: dart("20260219001288"), where: "[기재정정] 3Q25 quarterly report, consolidated note on geography; original: dart 20251114001988" },
      { what: "Subsidiaries' own H1 2026 revenue (Japan, US, Russia)", url: dart("20260814001262"), where: "H1 2026 half-year report, consolidated note 1" },
      {
        what: "Company factsheet (linked from its IR item): quarterly regions in ₩mn with definitions; overseas revenue by product",
        url: DALBA_FACTSHEET,
        where: "Tab 'Quarterly Sales Breakdown by Region (Consolidated Basis)' (gid=235075117), 2025.3Q and 2026.3Q columns, read 2026-11-21",
      },
      { what: "Company 2Q26 call notes: 'Other' regions; the Gold Apple shipment timing", url: DALBA_FACTSHEET, where: "Call-notes tab (gid=784797876)" },
    ],
    firstDisclosure: FIRST_DISCLOSURES["dalba-global"],
    customers: CUSTOMERS["dalba-global"],
    confidence: "verified",
    caveats: [
      "Korea, Japan, US, Russia and the other-countries total are DART figures (nine months less the half-year); ASEAN, Europe, Pan-China and Others are the company's unaudited management figures inside that total.",
      "3Q25 Russia is net of sales incentives (amended report); H1 2025 Russia was not restated, so a 9M or half-year comparison would mix gross and net. A single quarter does not.",
      "Cross-border online exports may ship as small parcels under simplified export declarations, which could affect how customs attributes them by country; not verified.",
      "Transfer-price distortion matters mainly for Russia; Japan and US revenue was mostly booked by the parent in H1 2026.",
      "The customer line is H1 2026 (a customer at 10.1%); the 3Q26 report says no customer reached 10% of 9M revenue.",
    ],
    reviewed: REVIEWED_3Q26,
  },

  // ── VT ─────────────────────────────────────────────────────────────────
  {
    companyId: "vt",
    name: "VT Co.",
    nameKo: "브이티",
    ticker: "018290.KQ",
    exchange: "KOSDAQ",
    kind: "brand",
    current: H1_26,
    prior: H1_25,
    // The second check's optional method fix, applied: each side's share-derived
    // lines are scaled to that side's exact IR total (domestic and overseas
    // separately) so they tie, instead of share × total revenue. Europe and
    // Russia/CIS priors stay implied from the DISCLOSED growth rates, because
    // their 1%/2% prior shares are too coarse to carry a growth rate; that is
    // why the prior side leaves a ₩0.55bn residual.
    basis:
      "IR deck '2026 H1 review (separate)': whole-% regional shares for 1H25 and 1H26 side by side, plus exact domestic and overseas ₩mn. Amounts are DERIVED: each share scaled to its side's exact IR total. The Europe and Russia/CIS priors are implied from the growth rates the deck discloses (+571%, +261%). Separate (parent) basis, so sales to VT JAPAN count at transfer price; no consolidated regional split exists.",
    total: { current: 199_567.2, prior: 185_143.1 },
    linesBasis: "parent",
    regionalSplit: "disclosed",
    lines: [
      {
        id: "korea",
        label: "Korea (한국)",
        current: 56_933.9,
        prior: 45_647.0,
        mapping: "none",
        regions: [],
        exportLinked: false,
        derived: "28% / 25% of total revenue (deck pie), scaled to the exact IR domestic total (÷34% / ÷33%)",
        note: "Domestic.",
      },
      {
        id: "duty_free",
        label: "Duty-free, Korea (면세)",
        current: 12_200.1,
        prior: 14_607.0,
        mapping: "none",
        regions: [],
        exportLinked: false,
        derived: "6% / 8% of total revenue (deck pie), scaled to the exact IR domestic total (÷34% / ÷33%)",
        note: "The deck counts duty-free as domestic.",
      },
      {
        id: "japan",
        label: "Japan (일본)",
        current: 57_311.5,
        prior: 76_424.6,
        mapping: "direct",
        regions: ["JP"],
        exportLinked: true,
        derived: "29% / 41% of total revenue (deck pie), scaled to the exact IR overseas total (÷66% / ÷67%)",
        note: "About half of this line is the parent's sales to its own Japan subsidiary, VT JAPAN, at transfer price: ₩28.45bn in H1 2026 vs ₩40.79bn in H1 2025 (separate note 27; −30.2%). Other Japan sales fell about 19% (derived from this line: ₩28.9bn vs ₩35.6bn; whole-% rounding allows about −21% to −11%). So most of the decline is intercompany sell-in, which follows distributor inventory: it fits a customs comparison but says less about Japanese demand. For the whole line, whole-% rounding leaves a range of about −26% to −21%.",
      },
      {
        id: "us",
        label: "United States (미국)",
        current: 17_786.3,
        prior: 16_776.1,
        mapping: "direct",
        regions: ["US"],
        exportLinked: true,
        derived: "9% / 9% of total revenue (deck pie), scaled to the exact IR overseas total (÷66% / ÷67%)",
        note: "Rounding leaves the growth rate essentially undetermined (about −4% to +21%). VT COSMETICS US INC was set up on 2026-06-18, so H1 US sales were direct exports or marketplace sales.",
      },
      {
        id: "russia_cis",
        label: "Russia/CIS (러시아/CIS; 1H25 labelled 러시아)",
        current: 15_810.1,
        prior: 4_379.5,
        mapping: "partial",
        regions: ["RUCA"],
        exportLinked: true,
        derived: "8% of total revenue (deck pie), scaled to the exact IR overseas total (÷66%); prior implied from the disclosed +261%",
        outside: "Possibly Egypt, Côte d'Ivoire, South Africa, Kenya and Tanzania (the deck's Russia/CIS/Africa group), in Rest of world",
        note: "The label widened from Russia to Russia/CIS; whether the group changed is not stated, nor whether the African countries on the deck's map sit here or in Other overseas.",
      },
      {
        id: "europe",
        label: "Europe (유럽)",
        current: 11_857.5,
        prior: 1_767.1,
        mapping: "composite",
        regions: ["EU27", "UK"],
        exportLinked: true,
        derived: "6% of total revenue (deck pie), scaled to the exact IR overseas total (÷66%); prior implied from the disclosed +571%",
        outside: "Ukraine, Moldova, Albania, Switzerland, Norway and other non-EU Europe, in Rest of world",
        note: "The deck's country list includes the UK and several non-EU countries.",
      },
      {
        id: "greater_china",
        label: "Greater China (중화권)",
        current: 7_905.0,
        prior: 9_320.1,
        mapping: "composite",
        regions: ["CN", "HK", "TW"],
        exportLinked: true,
        derived: "4% / 5% of total revenue (deck pie), scaled to the exact IR overseas total (÷66% / ÷67%)",
        note: "No sub-split. Rounding leaves the growth rate undetermined (about −31% to +8%).",
      },
      {
        id: "other",
        label: "Other overseas (해외기타)",
        current: 19_762.6,
        prior: 16_776.1,
        mapping: "composite",
        regions: ["ASEAN", "AU", "ME", "ROW"],
        exportLinked: true,
        derived: "10% / 9% of total revenue (deck pie), scaled to the exact IR overseas total (÷66% / ÷67%)",
        note: "Southeast Asia, Mongolia, India, the Middle East (2Q26 growth +546% disclosed), Latin America and Oceania — and Canada and Mexico, which the deck's North America group lists but its pie leaves out of 'United States'.",
      },
      {
        id: "reconciliation",
        label: "Rounding residual (derived)",
        current: 0.2,
        prior: -554.4,
        mapping: "none",
        regions: [],
        exportLinked: false,
        derived: "DART separate total less the lines above",
        note: "The prior side does not tie because the Europe and Russia/CIS priors are implied from disclosed growth rates rather than from shares.",
      },
    ],
    categories: {
      groups: [
        {
          id: "skincare",
          label: "Skincare and functional (Reedle Shot, PDRN, CICA)",
          buckets: ["skincare", "functional"],
          compared: true,
          note: "Reedle Shot essences and toner pads, PDRN hydrogel eye patches: Skincare, or Functional & sun care with a functional claim (not checked).",
        },
        { id: "masks", label: "Sheet masks (CICA Daily Rich Mask)", buckets: ["sheet_masks"], compared: false, note: "Minor and unquantified." },
        { id: "makeup", label: "Makeup (lip plumper)", buckets: ["makeup"], compared: false, note: "Minor and unquantified." },
        { id: "other", label: "Other cosmetics (PDRN hair serum)", buckets: ["other"], compared: false, note: "Minor and unquantified." },
      ],
      rationale:
        "No category weights are disclosed (the deck splits by brand line, not by product type), so the comparison uses the two primary categories only; summing five categories would weight them by Korea's national mix, not VT's.",
    },
    sources: [
      { what: "1H25 vs 1H26 separate regional shares and exact domestic/overseas ₩mn; Europe +571% and Russia/CIS +261%", url: VT_DECK, where: "2Q26 IR deck p.10" },
      { what: "2Q25 vs 2Q26 shares; Middle East +546%", url: VT_DECK, where: "2Q26 IR deck p.9" },
      { what: "Country lists per region", url: VT_DECK, where: "2Q26 IR deck p.11" },
      { what: "Brand-line mix (separate, H1 2026)", url: VT_DECK, where: "2Q26 IR deck p.19" },
      // Checked 2026-11-21: the half-year report was amended on 2026-10-08 ([기재정정], rcpNo 20261008000451). Its
      // correction statement lists two items only, both marked as related to a correction request: I.4-6 (treasury shares held) added,
      // and the treasury-share report attached. No note, table or figure this record uses changed, so the original
      // (20260813001156) stays cited.
      { what: "Separate and consolidated geography; sales to VT JAPAN (related parties)", url: dart("20260813001156"), where: "H1 2026 half-year report: separate note 4, separate note 27, consolidated note 4" },
      { what: "VTCUBEJAPAN as a 20.3% associate in 2025", url: dart("20250812000592"), where: "H1 2025 half-year report, equity-method investments" },
    ],
    firstDisclosure: FIRST_DISCLOSURES["vt"],
    customers: CUSTOMERS["vt"],
    confidence: "likely",
    caveats: [
      "Every regional amount is derived from whole-% shares, so regional growth rates are indicative only, except Japan (range about 5pp) and the two disclosed rates (Europe, Russia/CIS).",
      "Separate, not consolidated: consolidated growth is not like-for-like either, because VT JAPAN went from a 20.3% associate (through 3Q25) to a 100% subsidiary.",
      "IR overseas grew 4.4% while DART separate foreign revenue grew 9.6%; the basis gap is unexplained.",
      "The deck's own p.11 (as of 2026-06-30) prints Europe 7% and Other overseas 9% against p.10's 6% and 10%; p.10, the half-year review, is used.",
      "Cross-border online sales may ship under simplified declarations, which could affect customs attribution; not verified.",
      "Made in Korea by ODMs (Cosmecca Korea and subsidiary ENC), so exports leave Korea.",
    ],
    reviewed: REVIEWED,
  },

  // ── CLIO ───────────────────────────────────────────────────────────────
  {
    companyId: "clio",
    name: "CLIO Cosmetics",
    nameKo: "클리오",
    ticker: "237880.KQ",
    exchange: "KOSDAQ",
    kind: "brand",
    // 3Q26 against 3Q25 (re-transcribed 2026-11-21; the 2Q26 record is in
    // companyDriversArchive.ts). The deck prints both quarters on the 2026
    // six-line taxonomy, Canada inside North America in both; its 3Q25
    // domestic (₩47,682mn) and North America (₩7,547mn) equal the 3Q25 deck's,
    // and the totals tie to the DART three-month revenue.
    current: Q3_26,
    prior: Q3_25,
    basis:
      "IR deck 'overseas and regional sales' (해외 및 지역별 매출), consolidated, three months; 3Q25 printed by the company on the 2026 taxonomy in the same table. Korean duty-free counts as OVERSEAS in the IR: DART books ₩3.53bn more in Korea than the IR domestic line in 3Q26 (₩3.26bn in 3Q25, derived), and the deck does not say which overseas lines hold it. Totals tie to DART three-month revenue (₩80,235mn and ₩83,816mn).",
    total: { current: 80_235, prior: 83_816 },
    regionalSplit: "disclosed",
    lines: [
      {
        id: "domestic",
        label: "Domestic, excluding Korean duty-free (국내)",
        current: 45_405,
        prior: 47_682,
        mapping: "none",
        regions: [],
        exportLinked: false,
        note: "DART's Korea vs foreign split (basis not stated; duty-free evidently in Korea) was ₩50.9bn → ₩48.9bn, −3.9%. The deck attributes the fall to home shopping moving to data broadcasting.",
      },
      {
        id: "asia",
        label: "Asia: Japan, Southeast Asia (아시아)",
        current: 12_018,
        prior: 14_599,
        mapping: "composite",
        regions: ["JP", "ASEAN"],
        exportLinked: true,
        note: "No Japan / Southeast Asia split for either quarter. The deck cites a slower Japanese offline K-beauty market and Vietnam offline +21%. Japan revenue is booked through subsidiaries CLIO Japan and KIWAMI (transfer pricing).",
      },
      {
        id: "greater_china",
        label: "Greater China: China, Taiwan, Hong Kong (중화권)",
        current: 7_880,
        prior: 7_610,
        mapping: "composite",
        regions: ["CN", "HK", "TW"],
        exportLinked: true,
        note: "May contain part of the Korean duty-free sales the IR counts as overseas (location not disclosed). Deck drivers: CLIO eye palettes, and a shift to Douyin with in-house live streaming.",
      },
      {
        id: "north_america",
        label: "North America: US, Canada (북미)",
        current: 8_589,
        prior: 7_547,
        mapping: "approximate",
        regions: ["US"],
        exportLinked: true,
        outside: "Canada, in Rest of world",
        note: "No US/Canada split. Deck drivers: Amazon (+1.2%, Prime Day moved from July to June), Nordstrom (80 stores, September), Shoppers Drug Mart in Canada (750 stores, September).",
      },
      {
        id: "emea",
        label: "EMEA",
        current: 2_374,
        prior: 3_490,
        // Rule 4 (fact-only, 2026-10-05): weakly linked to exports, so not
        // compared — the same rule as CLIO's Other line.
        mapping: "none",
        regions: [],
        exportLinked: true,
        notComparedWhy:
          "Not compared: the IR deck counts Korean duty-free (domestic sales to travellers) as overseas without saying which lines hold it. The IR overseas lines held ₩3.26bn more than DART's foreign revenue in 3Q25 (derived), against EMEA's whole 3Q25 base of ₩3.49bn, so the filing cannot rule out that most of EMEA is domestic duty-free rather than exports.",
        note: "No country split, and the deck does not define EMEA. The deck attributes the fall to Russian shipments moving into 4Q.",
      },
      {
        id: "other",
        label: "Other countries (기타 국가)",
        current: 3_968,
        prior: 2_889,
        mapping: "none",
        regions: [],
        exportLinked: false,
        note: "Undefined, and may hold part of Korean duty-free (domestic sales to travellers), so it gets no export comparison.",
      },
    ],
    categories: {
      groups: [
        { id: "eye_lip", label: "Eye and lip makeup", buckets: ["makeup"], compared: true, weight: { prior: 47.04, current: 39_348 } },
        {
          id: "base",
          label: "Base makeup",
          buckets: ["makeup", "functional"],
          compared: true,
          weight: { prior: 24.99, current: 17_326 },
          note: "Powders and non-SPF bases are Makeup; SPF cushions, BB and CC are Functional & sun care under the customs rulings. The split is not disclosed, so both lines are summed.",
        },
        {
          id: "skincare",
          label: "Skincare (goodal, Dermatory)",
          buckets: ["skincare", "functional"],
          compared: true,
          weight: { prior: 25.3, current: 22_215 },
          note: "Functional SKUs (dark-spot serum, sun line) go to Functional & sun care; claim status not checked.",
        },
        { id: "other", label: "Other (Healing Bird hair, TYPE NUMBER body)", buckets: ["other"], compared: false, weight: { prior: 2.66, current: 1_346 }, note: "Immaterial." },
      ],
      weightsBasis:
        "DART II-2 category mix: FY2025 (% of revenue) stands in for the 3Q25 base, which is not disclosed by quarter (the 9M 2025 table does not tie to revenue); 3Q26 is derived in ₩mn, 9M 2026 (3Q26 report) less H1 2026 (H1 2026 report), and sums to the quarter's revenue.",
      rationale:
        "Weighted, because summing makeup, skincare and functional exports unweighted would make the comparator mostly skincare (Korea's national mix) for a company whose revenue is about half eye and lip makeup.",
    },
    sources: [
      { what: "Region table 3Q25 vs 3Q26 with shares and YoY", url: CLIO_DECK_3Q26, where: "3Q26 IR deck p.6 (2026년 3분기 지역별 매출)" },
      { what: "Drivers by region", url: CLIO_DECK_3Q26, where: "3Q26 IR deck pp.6, 8" },
      { what: "Three-month Korea/foreign split and revenue; category mix 9M 2026", url: dart("20261113001150"), where: "3Q26 quarterly report, consolidated note 4.2; income statement; II-2" },
      { what: "Category mix H1 2026 (₩mn), subtracted from 9M", url: dart("20260814004258"), where: "[기재정정] H1 2026 half-year report, II-2" },
    ],
    firstDisclosure: FIRST_DISCLOSURES["clio"],
    customers: CUSTOMERS["clio"],
    confidence: "verified",
    caveats: [
      "Quarterly, as the deck discloses: 3Q is printed for both years on the 2026 taxonomy (Japan and Southeast Asia together in Asia).",
      "Duty-free sits inside IR overseas, so IR overseas growth (−3.6%) differs from DART foreign growth (−4.8%).",
      "No own factories: made in Korea by ODMs (Cosmax, C&C International, Kolmar Korea, Intercos Korea, Coco), so exports leave Korea.",
      "A customer at 35.7% of H1 2026 revenue is unnamed.",
    ],
    reviewed: REVIEWED_3Q26,
  },

  // ── iFamily SC ─────────────────────────────────────────────────────────
  {
    companyId: "ifamily-sc",
    name: "iFamily SC",
    nameKo: "아이패밀리에스씨",
    ticker: "114840.KQ",
    exchange: "KOSDAQ",
    kind: "brand",
    // 3Q26 against 3Q25 (re-transcribed 2026-11-21; the H1 2026 record is in
    // companyDriversArchive.ts). Every line is II.4's sub-rows, nine months
    // less the half-year: 9M26 from the 3Q26 report, 9M25 from the 3Q25
    // report (the 3Q26 table prints 2025 full year), each half from that
    // year's half-year report. The 3Q25 report's totals row differs from its
    // sub-rows (exports ₩113,387,892k against the cosmetics sub-row
    // ₩111,484,683k, domestic lower by the same ₩1,903,209k); the sub-rows are
    // used, as for every period. The lines sum to the income statement's
    // three-month revenue (₩55,567,383,707 and ₩53,467,225,918) within ₩0.01mn.
    current: Q3_26,
    prior: Q3_25,
    basis:
      "Consolidated export vs domestic sales (II.4 sub-rows, 'actual exports', including indirect exports through Korean distributors), nine months less the half-year, each year from its own reports on the same definition. No destination split exists in any 2025-26 filing, so there is no regional mix to weigh exports by: stock and shelf only.",
    total: { current: 55_567.4, prior: 53_467.2 },
    regionalSplit: "not_disclosed",
    lines: [
      {
        id: "exports",
        label: "Exports, cosmetics (수출; destination not disclosed)",
        current: 34_712.4,
        prior: 33_970.8,
        mapping: "none",
        regions: [],
        exportLinked: true,
        note: "Composition changed: 2026 adds overseas online consignment (6% of nine-month revenue, counted from this year), which is recognised when the consignee sells on, after the customs shipment; the US subsidiary books retailer-facing prices. So the growth rate is not volume-comparable to customs FOB. Over the nine months the largest customer (A) bought ₩47.8bn against ₩64.5bn (note 33.3).",
      },
      {
        id: "domestic",
        label: "Domestic cosmetics (내수)",
        current: 18_381.4,
        prior: 17_485.9,
        mapping: "none",
        regions: [],
        exportLinked: false,
        note: "Health-and-beauty stores, duty-free and own mall.",
      },
      {
        id: "non_cosmetics",
        label: "Non-cosmetics, domestic (화장품사업부 외)",
        current: 2_473.5,
        prior: 2_010.5,
        mapping: "none",
        regions: [],
        exportLinked: false,
        note: "Wedding, living and app businesses; not cosmetics.",
      },
    ],
    categories: {
      groups: [{ id: "makeup", label: "Makeup (lip tint, eye, cheek, lipstick)", buckets: ["makeup"], compared: true }],
      rationale:
        "At least 94% of cosmetics revenue is colour cosmetics. SPF base and sun products (Functional & sun care) and the RDRD skincare line are minor and left out: summing them in would make the comparator mostly non-makeup.",
    },
    sources: [
      {
        what: "9M26 export / domestic sales and sales channels",
        url: "https://dart.fss.or.kr/report/viewer.do?rcpNo=20261116000382&dcmNo=11657693&eleId=13&offset=22928&length=15916&dtd=dart4.xsd",
        where: "3Q26 quarterly report, II.4",
      },
      { what: "Consolidated revenue, three months; customers at 10% or more and the customer-location split, nine months", url: dart("20261116000382"), where: "3Q26 quarterly report: consolidated income statement (2-2), notes 33.3, 33.4" },
      {
        what: "H1 2026 export / domestic sales (the half-year subtracted)",
        url: "https://dart.fss.or.kr/report/viewer.do?rcpNo=20260813000938&dcmNo=11523893&eleId=13&offset=129870&length=15782&dtd=dart4.xsd",
        where: "H1 2026 half-year report, II.4",
      },
      {
        what: "9M25 export / domestic sales (prior period, same definition; sub-rows)",
        url: "https://dart.fss.or.kr/report/viewer.do?rcpNo=20251114000329&dcmNo=10877791&eleId=13&offset=26511&length=14549&dtd=dart4.xsd",
        where: "3Q25 quarterly report, II.4",
      },
      {
        what: "H1 2025 export / domestic sales (the half-year subtracted)",
        url: "https://dart.fss.or.kr/report/viewer.do?rcpNo=20250814001244&dcmNo=10764349&eleId=13&offset=102456&length=14487&dtd=dart4.xsd",
        where: "H1 2025 half-year report, II.4",
      },
      { what: "Company estimate of its share of Korea's colour-cosmetics exports (about 7%, 2024)", url: dart("20260320000432"), where: "FY2025 annual report (amended), II.7" },
    ],
    firstDisclosure: FIRST_DISCLOSURES["ifamily-sc"],
    customers: CUSTOMERS["ifamily-sc"],
    confidence: "not_disclosed",
    caveats: [
      "No regional or country revenue split exists for 3Q26, 3Q25, H1 2026, H1 2025 or FY2025; do not assign rom&nd revenue to Japan or any other region.",
      "rom&nd is itself a visible part of Korea's makeup exports (the company estimated about 7% in 2024), so the two would not be independent signals.",
      "The customer-location note is a different cut, nine months only: overseas-located customers were ₩53.1bn vs ₩40.1bn (+32.4%), while exports in II.4 fell from ₩111.5bn to ₩105.9bn over the nine months.",
    ],
    reviewed: REVIEWED_3Q26,
  },

  // ── Manyo Factory ──────────────────────────────────────────────────────
  {
    companyId: "manyo",
    name: "Manyo Factory",
    nameKo: "마녀공장",
    ticker: "439090.KQ",
    exchange: "KOSDAQ",
    kind: "brand",
    // 3Q26 against 3Q25 (re-transcribed 2026-11-21; the H1 2026 record is in
    // companyDriversArchive.ts). Printed, not derived: note 15(3) has
    // three-month columns for both years. Each line also equals nine months
    // less the half-year within ₩0.1mn, and the totals equal the income
    // statement's three-month revenue (₩24,643,628,716 and ₩28,702,264,604).
    current: Q3_26,
    prior: Q3_25,
    basis:
      "Consolidated revenue by geographic market (note 15(3)), three months, 3Q26 with 3Q25 in the same table on the same four lines. In the half-year reports Korea equalled domestic sales and the three overseas lines summed to export sales, so it reads as sales destination (an inference; the basis is not stated). Nearly all sales are booked by the Korean parent.",
    total: { current: 24_643.6, prior: 28_702.3 },
    regionalSplit: "disclosed",
    lines: [
      {
        id: "korea",
        label: "Korea (국내)",
        current: 8_120.3,
        prior: 13_055.9,
        mapping: "none",
        regions: [],
        exportLinked: false,
        note: "Domestic.",
      },
      {
        id: "asia",
        label: "Asia (아시아)",
        current: 10_198.0,
        prior: 9_703.7,
        mapping: "composite",
        regions: ["JP", "CN", "HK", "TW", "ASEAN", "ME"],
        exportLinked: true,
        outside: "India and the rest of South Asia, in Rest of world",
        note: "The company's Asia includes the Middle East and India (2024 deck-to-filing ties). Stale context only: in 3Q24 year-to-date, Japan was ₩23.50bn of a ₩37.21bn Asia (63%), China 28% and other Asia & Middle East 9%. The unweighted export sum is China-heavy, so it is not the company's mix.",
      },
      {
        id: "north_america",
        label: "North America (북미)",
        current: 5_689.9,
        prior: 2_468.1,
        mapping: "approximate",
        regions: ["US"],
        exportLinked: true,
        outside: "Canada (and possibly Mexico), in Rest of world; the Canada share is unknown",
        note: "Manyo Factory US LLC, set up 2026-01-22, booked ₩0.73bn of H1 2026 revenue (entity level). The 3Q25 base is small (₩2.47bn, against ₩11.13bn in the six months of H1 2025), so the year-on-year rate is large.",
      },
      {
        id: "other",
        label: "Other (기타)",
        current: 635.5,
        prior: 3_474.6,
        mapping: "composite",
        regions: ["EU27", "UK", "RUCA"],
        exportLinked: true,
        outside: "Australia, a destination of its own; New Zealand and the rest of Oceania, Latin America, Türkiye and non-EU Europe, in Rest of world",
        note: "Europe including Russia, on the 2024 convention (an inference that it still holds).",
      },
    ],
    categories: {
      groups: [
        {
          id: "all_lines",
          label: "Cleansing, ampoules and serums, skincare",
          buckets: ["skincare", "functional", "other"],
          compared: true,
          note: "Cleansing oils are 3304.99 (Skincare, or Functional), surfactant foams 3401.30 (Other cosmetics); serums and skincare are Skincare, or Functional with a whitening or anti-wrinkle claim.",
        },
      ],
      rationale:
        "Exports by product line are disclosed (cleansing 49%, ampoules and serums 31%, skincare 12%), but cleansing splits between Skincare and Other cosmetics in undisclosed proportions, so no defensible weights exist; the three categories are summed. Other cosmetics also holds hair, perfume and soap, which dilutes it.",
    },
    sources: [
      {
        what: "Revenue by geographic market, 3Q26 and 3Q25, three months and cumulative (₩k)",
        url: "https://dart.fss.or.kr/report/viewer.do?rcpNo=20261116001172&dcmNo=11659757&eleId=24&offset=279028&length=176404&dtd=dart4.xsd",
        where: "3Q26 quarterly report, note 15(3) 지리적 시장",
      },
      {
        what: "Three-month revenue, 3Q26 and 3Q25 (₩)",
        url: "https://dart.fss.or.kr/report/viewer.do?rcpNo=20261116001172&dcmNo=11659757&eleId=21&offset=175434&length=22485&dtd=dart4.xsd",
        where: "3Q26 quarterly report, consolidated statement of comprehensive income",
      },
      {
        what: "Revenue by geographic market, H1 2026 and H1 2025 (₩k): the nine-months-less-half-year check",
        url: "https://dart.fss.or.kr/report/viewer.do?rcpNo=20260814002458&dcmNo=11533383&eleId=24&offset=329956&length=179034&dtd=dart4.xsd",
        where: "H1 2026 half-year report, note 15(3)",
      },
      {
        what: "Domestic / export sales and exports by product line",
        url: "https://dart.fss.or.kr/report/viewer.do?rcpNo=20260814002458&dcmNo=11533383&eleId=13&offset=126790&length=15252&dtd=dart4.xsd",
        where: "H1 2026 half-year report, II.4",
      },
      {
        what: "H1 2025 geographic market (same figures, not restated)",
        url: "https://dart.fss.or.kr/report/viewer.do?rcpNo=20250814003076&dcmNo=10770119&eleId=24&offset=266779&length=150736&dtd=dart4.xsd",
        where: "H1 2025 half-year report, note 15(3)",
      },
      {
        what: "H1 2025 domestic / export sales and exports by product line",
        url: "https://dart.fss.or.kr/report/viewer.do?rcpNo=20250814003076&dcmNo=10770119&eleId=13&offset=93186&length=15266&dtd=dart4.xsd",
        where: "H1 2025 half-year report, II.4",
      },
      {
        what: "STALE context: 3Q24 year-to-date overseas by country",
        url: "https://file.irgo.co.kr/data/BOARD/ATTACH_PDF/YAV55PJUUMPUUTNFFHB84XDH9JAKVACP20241125171937.pdf",
        where: "Yuanta Corporate Day deck (2024-11-25) pp.4, 6, 10, 11",
      },
    ],
    firstDisclosure: FIRST_DISCLOSURES["manyo"],
    customers: CUSTOMERS["manyo"],
    confidence: "verified",
    caveats: [
      "Japan cannot be isolated: it sits inside Asia with China, Hong Kong, Taiwan, ASEAN, the Middle East and India; the last country figure is from 2024.",
      "In H1 2026, a large channel shift: export online (own Amazon, Qoo10 and Rakuten stores, booked at retail price at sell-through) rose 32% while export offline fell 29%, so regional growth is partly a price-level and timing effect, not volume-comparable to customs.",
      "The largest customer (unnamed, region not given) was 20.64% of H1 2026 revenue against 18.09%; a second, 14.22% of H1 2025 revenue, is not at 10% or more in H1 2026.",
      "In 3Q26, three-month B2C revenue fell from ₩12.62bn to ₩9.14bn (−27.6%) and B2B from ₩16.09bn to ₩15.51bn (−3.6%) (note 15(3)).",
    ],
    reviewed: REVIEWED_3Q26,
  },

  // ── Silicon2 ───────────────────────────────────────────────────────────
  {
    companyId: "silicon2",
    name: "Silicon2",
    nameKo: "실리콘투",
    ticker: "257720.KQ",
    exchange: "KOSDAQ",
    kind: "distributor",
    // 3Q26 against 3Q25 (re-transcribed 2026-11-21; the H1 2026 record is in
    // companyDriversArchive.ts). WHY THE REPORT NOTE, NOT THE DECK. The 3Q26
    // deck (p.5) prints eight regions for three months, 3Q25 beside them, on
    // the company's own consistent taxonomy — but its Asia holds Korea
    // (domestic sales, no export link) with Japan and Southeast Asia, its
    // Europe joins the EU, the UK and non-EU Europe, and it is rounded to
    // ₩0.1bn. The note (cumulative only) names the countries the export
    // regions are built from, to the won, so 3Q is nine months less the
    // half-year on the lines named in BOTH reports: the EU, the US, the UK,
    // the UAE, Russia, Indonesia, Canada and Korea. Malaysia (H1 list only) and
    // Mexico (9M list only) are in Other on both sides of the subtraction, so
    // Other is the residual of the same named lines in each period. The deck
    // is the cross-check: its North America (₩108.5bn / ₩72.6bn) equals US +
    // Canada here (₩108.50bn / ₩72.61bn), and its total equals the income
    // statement's three months (₩424,362.7mn / ₩299,375.1mn).
    current: Q3_26,
    prior: Q3_25,
    basis:
      "Consolidated revenue by country (note 4(1)), nine months less the half-year: 9M 2026 with its 9M 2025 comparative (3Q26 quarterly report) less H1 2026 with its H1 2025 comparative (H1 2026 half-year report), each comparative re-cut by the company onto its own report's named-country list. Only the lines named in both lists are kept; Malaysia (named at H1) and Mexico (named at 9M) fall in other countries. The derived totals equal the income statement's three-month revenue. Customer location is supported by the Canada line, where Silicon2 has no entity of any kind; the basis is not stated.",
    total: { current: 424_362.7, prior: 299_375.1 },
    regionalSplit: "disclosed",
    lines: [
      {
        id: "eu",
        label: "EU (유럽연합)",
        current: 116_748.0,
        prior: 79_057.6,
        derived: "9M less H1, note 4(1)",
        mapping: "direct",
        regions: ["EU27"],
        exportLinked: true,
        note: "Exact bloc. Silicon2 ships to its own EU hubs (Netherlands, Poland) as exporter of record, so hub routing can put the customs destination in a different member state than the customer; the bloc total is unaffected only if hub stock is sold on inside the EU, which is not disclosed.",
      },
      {
        id: "us",
        label: "United States (미국)",
        current: 100_009.7,
        prior: 64_499.5,
        derived: "9M less H1, note 4(1)",
        mapping: "direct",
        regions: ["US"],
        exportLinked: true,
        note: "Exact. US + Canada equals the 3Q26 deck's North America (₩108.5bn against ₩72.6bn).",
      },
      {
        id: "uk",
        label: "United Kingdom (영국)",
        current: 34_692.1,
        prior: 18_655.9,
        derived: "9M less H1, note 4(1)",
        mapping: "direct",
        regions: ["UK"],
        exportLinked: true,
        note: "Exact. Boots UK was the largest named customer in H1 2026 (4.08% of revenue).",
      },
      {
        id: "uae",
        label: "UAE (아랍에미리트)",
        current: 18_014.3,
        prior: 20_560.5,
        derived: "9M less H1, note 4(1)",
        mapping: "partial",
        regions: ["ME"],
        exportLinked: true,
        note: "One member of the Middle East region, and a re-export hub. The 3Q26 deck cites continuing geopolitical effects (Middle East ₩29.7bn against ₩30.5bn, −2.8%; +14% on 2Q26).",
      },
      {
        id: "russia",
        label: "Russia (러시아)",
        current: 13_400.6,
        prior: 8_793.5,
        derived: "9M less H1, note 4(1)",
        mapping: "partial",
        regions: ["RUCA"],
        exportLinked: true,
        note: "Russia only; Central Asia is in other countries. The Russia & Central Asia region is the better comparator because goods also route via Kazakhstan and Kyrgyzstan, and the Moscow subsidiary MOIDA LLC sells on.",
      },
      {
        id: "indonesia",
        label: "Indonesia (인도네시아)",
        current: 10_404.6,
        prior: 15_142.3,
        derived: "9M less H1, note 4(1)",
        mapping: "partial",
        regions: ["ASEAN"],
        exportLinked: true,
        note: "One member of ASEAN-10. Sales to PT. Style Korean Indonesia, a 49% associate, were 97.8% of this line in H1 2026 and 90.0% in H1 2025; they are Silicon2's own Korean exports. The 3Q26 deck cites slower Southeast Asian demand.",
      },
      {
        id: "canada",
        label: "Canada (캐나다)",
        current: 8_489.9,
        prior: 8_112.0,
        derived: "9M less H1, note 4(1)",
        mapping: "none",
        regions: [],
        exportLinked: true,
        note: "No comparison: Canada sits in Rest of world, a residual that does not represent it.",
      },
      {
        id: "other",
        label: "Other countries (기타 국가)",
        current: 112_293.0,
        prior: 75_047.9,
        derived: "9M less H1, note 4(1)",
        mapping: "none",
        regions: [],
        exportLinked: true,
        note: "Composition not disclosed, so no comparison. Holds Malaysia and Mexico in both quarters (each named in only one of the two reports). From the 3Q26 deck (not disclosed as such), Latin America, Oceania and Africa alone were ₩48.0bn of 3Q26 revenue against ₩26.8bn; Japan sales went through an equity-accounted joint venture (the deck says a Japan subsidiary has now been set up).",
      },
      {
        id: "korea",
        label: "Korea (본사 소재지 국가)",
        current: 10_310.5,
        prior: 9_505.8,
        derived: "9M less H1, note 4(1)",
        mapping: "none",
        regions: [],
        exportLinked: false,
        note: "Domestic. In H1 2026 close to, not equal to, the domestic wholesale figure in II.4.",
      },
    ],
    categories: {
      groups: [
        {
          id: "k_beauty",
          label: "Third-party K-beauty (skincare, sun care, masks, makeup)",
          buckets: ["skincare", "functional", "sheet_masks", "makeup"],
          compared: true,
          note: "Top brands are skincare, sun care and mask led (medicube, Beauty of Joseon, Dr.Althea, Biodance, Anua, COSRX). Biodance's hydrogel masks are 3304.99, not the sheet-mask line.",
        },
      ],
      rationale:
        "A distributor with no product-category split disclosed; the comparator is HS 3304 plus sheet masks, unweighted. All cosmetics would be an equally defensible fallback (the difference is hair, soap and perfume).",
    },
    sources: [
      {
        what: "Revenue by country, 9M 2026 and its 9M 2025 comparative (₩); three-month revenue",
        url: "https://dart.fss.or.kr/report/viewer.do?rcpNo=20261113000882&dcmNo=11654561&eleId=28&offset=544277&length=16841&dtd=dart4.xsd",
        where: "3Q26 quarterly report, note 4(1); consolidated statement of comprehensive income",
      },
      {
        what: "Revenue by country, H1 2026 and its H1 2025 comparative (₩), subtracted from 9M",
        url: "https://dart.fss.or.kr/report/viewer.do?rcpNo=20260814003895&dcmNo=11538955&eleId=28&offset=527939&length=16838&dtd=dart4.xsd",
        where: "H1 2026 half-year report, note 4(1)",
      },
      {
        what: "H1 2025 revenue by country as first filed (Mexico named, Russia not)",
        url: "https://dart.fss.or.kr/report/viewer.do?rcpNo=20250814001307&dcmNo=10764511&eleId=24&offset=419123&length=399070&dtd=dart4.xsd",
        where: "H1 2025 half-year report, note 4(1)",
      },
      { what: "Business lines, domestic/export, subsidiaries, related-party sales", url: dart("20260814003895"), where: "H1 2026 half-year report, II.4, XII.1, related-party note" },
      { what: "Quarterly IR regions, 3Q26 with 3Q25 and 2Q26 (₩bn): the cross-check", url: SILICON2_DECK_3Q26, where: "3Q26 results deck p.5 (권역별 매출), dated 2026-11-11; listed at siliconii.com/ir/resources/42" },
      { what: "Quarterly IR regions and top-10 brands, 2Q26", url: "https://www.siliconii.com/sub/sub05_02.php?boardid=data&mode=view&idx=40", where: "2Q26 results deck pp.5, 6, 8" },
    ],
    firstDisclosure: FIRST_DISCLOSURES["silicon2"],
    customers: CUSTOMERS["silicon2"],
    confidence: "verified",
    caveats: [
      "Silicon2 is itself a large exporter of record, so its sales are partly INSIDE the Korea Customs series, especially for the EU, the US and the UK: company and market are not two independent signals.",
      "A three-stage inventory (domestic, at sea, overseas subsidiaries) rose 33% QoQ at 2Q26 as a precautionary build, so shipments can lead revenue.",
      "The UAE, Russia and Indonesia lines are single members of wider export regions.",
      "The named-country list moves with each report (top eight by cumulative amount): Malaysia, named at H1 2026, is in other countries here, and Mexico, named at 9M 2026, is too.",
    ],
    reviewed: REVIEWED_3Q26,
  },

  // ── Amorepacific ───────────────────────────────────────────────────────
  {
    companyId: "amorepacific",
    name: "Amorepacific Corp",
    nameKo: "아모레퍼시픽",
    ticker: "090430.KS",
    exchange: "KOSPI",
    kind: "brand",
    // 3Q26 against 3Q25 (re-transcribed 2026-11-21; the H1 2026 record is in
    // companyDriversArchive.ts). Printed, not derived: the 3Q26 deck's p.5
    // table gives three months for both quarters, in ₩bn to one decimal. Its
    // revenue (₩1,129.5bn / ₩1,016.9bn) equals the income statement's
    // three-month revenue (₩1,129,492,646,397 and ₩1,016,903,549,806).
    current: Q3_26,
    prior: Q3_25,
    basis:
      "Company IR regional split, consolidated operating company, unaudited: the 3Q26 deck's regional table, three months, 3Q26 with 3Q25 in the same table on the same definitions (₩bn to one decimal). Its 3Q25 Japan & APAC (₩125.4bn) is the company's restated Other Asia for the Japan revenue-recognition change, as listed in the 4Q25 deck; North Asia is Mainland China, Hong Kong SAR and Taiwan, the former Greater China. Chosen over the DART split because it isolates North Asia and EMEA; never mix the two series.",
    total: { current: 1_129_500, prior: 1_016_900 },
    regionalSplit: "disclosed",
    lines: [
      {
        id: "korea",
        label: "Korea Business",
        current: 620_500,
        prior: 556_600,
        mapping: "none",
        regions: [],
        exportLinked: false,
        note: "Not purely domestic: Travel Retail & Cross-Border was 25% of the line in 3Q26 (23% in 3Q25), and travel retail includes global counters outside Korea (Western markets). Cross-border shipments are in customs exports but without a destination split, so no comparison is drawn.",
      },
      {
        id: "americas",
        label: "Americas",
        current: 183_200,
        prior: 156_800,
        mapping: "approximate",
        regions: ["US"],
        exportLinked: true,
        historySeries: "amorepacific.ir.americas",
        outside: "Canada and Latin America (Sephora Mexico entry in 2Q26), in Rest of world; the US weight is not disclosed",
        note: "Contains COSRX (consolidated in both periods), Innisfree products sold through opco subsidiaries, and Tata Harper — a US brand made in the US (Tata's Natural Alchemy, ₩35.0bn in FY2025, about 5.6% of FY2025 Americas), never a Korean export.",
      },
      {
        id: "emea",
        label: "EMEA",
        current: 57_900,
        prior: 52_700,
        mapping: "composite",
        regions: ["EU27", "UK", "ME"],
        exportLinked: true,
        historySeries: "amorepacific.ir.emea",
        outside: "Africa and non-EU Europe, in Rest of world; whether Russia is here is not stated (Amorepacific Russia LLC, ₩5.9bn in FY2025, is immaterial either way)",
        note: "Europe, the Middle East and Africa are not split; the Middle East is inside (Ramadan sets under EMEA).",
      },
      {
        id: "greater_china",
        label: "Greater China / North Asia",
        current: 104_400,
        prior: 106_000,
        mapping: "composite",
        regions: ["CN", "HK", "TW"],
        exportLinked: true,
        historySeries: "amorepacific.ir.greater_china",
        note: "Defined as Mainland China + Hong Kong SAR + Taiwan (3Q26 deck p.5 footnote 2), so the three export regions match the definition exactly. Some revenue is made at the Shanghai plant and is never a Korean export.",
      },
      {
        id: "japan_apac",
        label: "Other Asia / Japan & APAC",
        current: 149_900,
        prior: 125_400,
        mapping: "composite",
        regions: ["JP", "ASEAN", "AU"],
        exportLinked: true,
        historySeries: "amorepacific.ir.other_asia",
        outside: "India, in Rest of world",
        note: "3Q25 is the company's restated figure (Japan revenue-recognition change from Q3 2025; the 4Q25 deck lists 3Q25 Other Asia as ₩125.4bn, the 3Q26 deck's comparative). Japan is not split from APAC; named countries are Japan, India, Indonesia, Vietnam, Thailand and Australia.",
      },
      {
        id: "residual",
        label: "Other subsidiaries and intercompany eliminations (derived)",
        current: 13_600,
        prior: 19_400,
        mapping: "none",
        regions: [],
        exportLinked: false,
        derived: "Total less Korea and the four overseas lines",
        note: "Nets eliminations and absorbs rounding (the deck's overseas subtotal, ₩495.5bn in 3Q26, is ₩0.1bn above its four lines), so its growth rate means nothing.",
      },
    ],
    categories: {
      groups: [
        {
          id: "all",
          label: "Cosmetics and Hair & Beauty (no category split disclosed)",
          buckets: ALL_BUCKETS,
          compared: true,
          note: "Sun lines and masks are named in the decks but not sized; oral care and household items in Hair & Beauty fall outside the customs basket.",
        },
      ],
      rationale: "The whole cosmetics basket: no split between skincare, makeup, sun care or masks is disclosed, so no single category is defensible.",
    },
    sources: [
      { what: "3Q26 regional table with 3Q25 comparatives; North Asia definition; Korea channel mix", url: `${AP_IR}/2026/10/28/AP_3Q26_EN.pdf`, where: "3Q26 deck PDF p.5 and footnote 2, p.6" },
      {
        what: "Three-month revenue, 3Q26 and 3Q25 (₩)",
        url: "https://dart.fss.or.kr/report/viewer.do?rcpNo=20261116001414&dcmNo=11660425&eleId=21&offset=300670&length=40608&dtd=dart4.xsd",
        where: "3Q26 quarterly report, consolidated statement of comprehensive income",
      },
      { what: "Restated Other Asia by quarter (3Q25 ₩125.4bn) for the Japan change; Goutal exit", url: `${AP_IR}/2026/02/06/AP_4Q25_EN_vff.pdf`, where: "4Q25 deck PDF p.4 footnote 3, p.3" },
      { what: "1Q25 deck: COSRX consolidation effect; Ramadan sets under EMEA", url: `${AP_IR}/2025/04/29/AP_1Q25_EN_vF.pdf`, where: "1Q25 deck PDF p.3, p.9" },
      {
        what: "DART geographic split (cross-check basis), nine months 2026 and 2025",
        url: "https://dart.fss.or.kr/report/viewer.do?rcpNo=20261116001414&dcmNo=11660425&eleId=28&offset=491560&length=33638&dtd=dart4.xsd",
        where: "3Q26 quarterly report, consolidated note 4",
      },
      { what: "Shanghai output; sales channels", url: dart("20260814002449"), where: "H1 2026 half-year report, II.3, II.4" },
      { what: "2Q26 results release (Innisfree under opco Americas/EMEA)", url: "https://www.apgroup.com/int/en/news/2026-07-30-1.html" },
    ],
    firstDisclosure: FIRST_DISCLOSURES["amorepacific"],
    customers: CUSTOMERS["amorepacific"],
    confidence: "verified",
    caveats: [
      "DART's own split (Korea / Asia / North America / Other) differs from the IR regions and is nine months only. Use one series per chart.",
      "Innisfree, Etude and others are Holdings subsidiaries, but Innisfree products sold through the opco's overseas subsidiaries are in these lines.",
      "Some overseas revenue is not Korean exports: Tata Harper (US-made), Shanghai output, and subsidiaries' local prices and inventory timing.",
      "The deck prints ₩bn to one decimal, so each line carries up to ₩50mn of rounding; the deck's own YoY rates (Americas +16.9%, Japan & APAC +19.6%) are on unrounded figures.",
    ],
    reviewed: REVIEWED_3Q26,
  },

  // ── LG H&H ─────────────────────────────────────────────────────────────
  {
    companyId: "lg-hnh",
    name: "LG H&H",
    nameKo: "LG생활건강",
    ticker: "051900.KS",
    exchange: "KOSPI",
    kind: "conglomerate",
    // 3Q26 against 3Q25 (re-transcribed 2026-11-21; the H1 2026 record is in
    // companyDriversArchive.ts). Derived: note 4 gives nine months only, so
    // each line is nine months (3Q26 report) less the half-year (H1 2026
    // report), both years. The totals equal the income statement's three-month
    // revenue (₩1,577,365,237,343 and ₩1,579,950,874,205, within ₩1mn of rounding).
    current: Q3_26,
    prior: Q3_25,
    basis:
      "K-IFRS geographic disclosure by CUSTOMER LOCATION (consolidated note 4; the basis sentence is printed in the FY2025 annual report), three months derived as nine months less the half-year, in both years. WHOLE COMPANY — Beauty, Home Care & Daily Beauty and Refreshment; no Beauty-only regional split exists. The 3Q26 report's 2025 nine-month column and the H1 2026 report's H1 2025 column are on the same eight lines and tie to their income statements; no 2025 figure is re-presented. The IR split diverges materially; never mix the two.",
    total: { current: 1_577_365, prior: 1_579_950 },
    regionalSplit: "disclosed",
    lines: [
      {
        id: "korea",
        label: "Korea (한국)",
        current: 1_153_544,
        prior: 1_089_973,
        mapping: "none",
        regions: [],
        exportLinked: false,
        derived: "9M less H1, note 4",
        note: "Mostly household goods and beverages. Includes duty-free sales to Korea-located customers, with no destination split.",
      },
      {
        id: "china",
        label: "China (중국)",
        current: 102_310,
        prior: 131_035,
        // Approximate, not direct (the history verifier's correction): Hong
        // Kong customers may be booked here and Hong Kong is not in the
        // comparator, which is what `outside` says.
        mapping: "approximate",
        regions: ["CN"],
        exportLinked: true,
        historySeries: "lghh.dart.china",
        outside: "Hong Kong, if Hong Kong customers are booked here (not disclosed; Hong Kong is in neither comparator)",
        derived: "9M less H1, note 4",
        note: "Provisional match: an LG H&H HK LIMITED sits under the Shanghai trading subsidiary, and the table has no Hong Kong line. Some China revenue is made locally (Avon Guangzhou plant). IR 'China' is larger in both years.",
      },
      {
        id: "japan",
        label: "Japan (일본)",
        current: 100_341,
        prior: 100_598,
        // Rule 4 (fact-only, 2026-10-05): mostly local production, so not
        // compared. The reason is the 10-year record's skeptic-confirmed
        // sentence word for word (lghh.ts, lghh.dart.japan; a test pins it).
        mapping: "none",
        regions: [],
        exportLinked: true,
        historySeries: "lghh.dart.japan",
        notComparedWhy:
          "Not compared: the Ginza Stefany and Everlife groups had entity revenue equal to 94.5% of FY2025 Japan revenue (an entity-to-region ratio, not a composition), so a comparison would read the Japanese subsidiaries' sales as a share of Korea's exports to Japan.",
        derived: "9M less H1, note 4",
        note: "Local brands and a Saitama plant; the Korean-made share is not disclosed.",
      },
      {
        id: "other_asia",
        label: "Other Asia (기타 아시아)",
        current: 60_780,
        prior: 68_677,
        mapping: "composite",
        regions: ["TW", "ASEAN"],
        exportLinked: true,
        historySeries: "lghh.dart.other_asia",
        outside: "Hong Kong, India and Oceania, if booked here (placement not disclosed). Hong Kong and Australia are destinations of their own; India and the rest of Oceania are in Rest of world",
        derived: "9M less H1, note 4",
        note: "Taiwan, Vietnam and Thailand subsidiaries; the Vietnam plant (about 22% of FY2025 Other Asia by entity revenue) makes product locally.",
      },
      {
        id: "north_america",
        label: "North America (북미)",
        current: 144_174,
        prior: 170_480,
        // Rule 4 (fact-only, 2026-10-05): see japan.
        mapping: "none",
        regions: [],
        exportLinked: true,
        historySeries: "lghh.dart.north_america",
        notComparedWhy:
          "Not compared: The Avon Company, Avon Canada, The Creme Shop and the Boinca group had entity revenue equal to 63.2% of FY2025 North America (Avon US alone 42.1%) — an entity-to-region ratio.",
        derived: "9M less H1, note 4",
        note: "The Avon Company (US) and The Avon Company Canada were disposed of during 3Q26 and deconsolidated; their results to the day control was lost are in Beauty (3Q26 report, note 4), so 3Q26 holds them only to the day control was lost (Avon US: 2026-09-01) and 3Q25 the whole quarter. Boinca Distribution Canada was newly set up in FY2025, not acquired.",
      },
      {
        id: "latin_america",
        label: "Latin America (중남미)",
        current: 716,
        prior: 2_290,
        mapping: "none",
        regions: [],
        exportLinked: false,
        derived: "9M less H1, note 4",
        note: "Immaterial (0.05% of 3Q26 revenue); it falls inside Rest of world, which is far wider, so no comparison.",
      },
      {
        id: "europe",
        label: "Europe (유럽)",
        current: 12_257,
        prior: 12_997,
        // Not compared, as in the 10-year record (2026-10-06): the latest-period view and the 10-year view sit on one
        // tab, so a line one of them compares and the other does not would read as two answers. The reason is the
        // 10-year record's sentence word for word (lghh.ts, lghh.dart.europe; a test pins it).
        mapping: "none",
        regions: [],
        exportLinked: true,
        historySeries: "lghh.dart.europe",
        notComparedWhy:
          "Not compared: under 1% of revenue and UK-weighted; it holds REACH/Euthymol oral care (outside the cosmetics basket) from Nov 2020, and the 1H25 Europe/Other re-allocation leaves no like-for-like quarter after 4Q24.",
        derived: "9M less H1, note 4",
        note: "EU and UK not split; LG H&H UK LTD's FY2025 revenue was about 52% of FY2025 Europe (an entity-to-region ratio), so the line is UK-weighted. Small: 0.8% of 3Q26 revenue.",
      },
      {
        id: "other",
        label: "Other countries (기타 국가)",
        current: 3_243,
        prior: 3_900,
        mapping: "none",
        regions: [],
        exportLinked: false,
        derived: "9M less H1, note 4",
        note: "Undefined residual; immaterial (0.2%), so no comparison.",
      },
    ],
    categories: {
      groups: [
        {
          id: "all",
          label: "Beauty plus HDB personal care (no category split disclosed)",
          buckets: ALL_BUCKETS,
          compared: true,
          note: "Overseas revenue is mostly Beauty (gross H1 2026: Beauty ₩1.11tn, HDB ₩0.29tn, Refreshment ₩0.01tn). Toothpaste and detergent fall outside the basket; Pra.L devices are not sized, so the device line is not used.",
        },
      ],
      rationale: "The whole cosmetics basket: no skincare/makeup split is disclosed, and the regional table covers the whole company.",
    },
    sources: [
      {
        what: "Geographic table, nine months 2026 and 2025; segments; the Avon US and Canada deconsolidation",
        url: "https://dart.fss.or.kr/report/viewer.do?rcpNo=20261116001266&dcmNo=11660022&eleId=29&offset=437655&length=76915&dtd=dart4.xsd",
        where: "3Q26 quarterly report, consolidated note 4",
      },
      {
        what: "Three-month and nine-month revenue, 3Q26 and 3Q25 (₩)",
        url: "https://dart.fss.or.kr/report/viewer.do?rcpNo=20261116001266&dcmNo=11660022&eleId=21&offset=236357&length=27918&dtd=dart4.xsd",
        where: "3Q26 quarterly report, consolidated income statement",
      },
      {
        what: "Geographic table, H1 2026 and H1 2025 (the half-year subtracted)",
        url: "https://dart.fss.or.kr/report/viewer.do?rcpNo=20260814002412&dcmNo=11533203&eleId=29&offset=574447&length=76262&dtd=dart4.xsd",
        where: "H1 2026 half-year report, consolidated note 4",
      },
      {
        what: "Customer-location basis sentence",
        url: "https://dart.fss.or.kr/report/viewer.do?rcpNo=20260316000985&dcmNo=11126592&eleId=32&offset=760550&length=88978&dtd=dart4.xsd",
        where: "FY2025 annual report, consolidated note 7",
      },
      {
        what: "Subsidiary revenues (Avon, Ginza Stefany, Everlife, The Creme Shop, LG H&H UK, LG Vina)",
        url: "https://dart.fss.or.kr/report/viewer.do?rcpNo=20260316000985&dcmNo=11126592&eleId=30&offset=679717&length=55635&dtd=dart4.xsd",
        where: "FY2025 annual report, note 5.2",
      },
      { what: "Brands, plants, overseas revenue by segment", url: dart("20260814002412"), where: "H1 2026 half-year report, II.2-II.4" },
      { what: "Avon US disposal closed 2026-09-01; Avon Canada transfer", url: dart("20260901800452"), where: "[기재정정] 타법인주식및출자증권처분결정" },
    ],
    firstDisclosure: FIRST_DISCLOSURES["lg-hnh"],
    customers: CUSTOMERS["lg-hnh"],
    confidence: "verified",
    caveats: [
      "Whole company: the 69-73% Korea weight is driven by household goods and beverages; Beauty's nine-month revenue fell 3.4% (₩2,250.3bn against ₩2,329.6bn, segments restated for a move of part of HDB into Beauty).",
      "The IR split diverges from this one; use one series per chart.",
      "Overseas plants (Vietnam, Avon Guangzhou, Saitama, the Dominican Republic) mean some overseas revenue is never a Korean export.",
      "Avon US and Avon Canada left the group during 3Q26 (deconsolidated, not presented as discontinued operations; 2025 is not re-presented), so North America's 3Q26 holds part of a quarter of them.",
    ],
    reviewed: REVIEWED_3Q26,
  },

  // ── Cosmax ─────────────────────────────────────────────────────────────
  {
    companyId: "cosmax",
    name: "Cosmax",
    nameKo: "코스맥스",
    ticker: "192820.KS",
    exchange: "KOSPI",
    kind: "odm",
    // 3Q26 against 3Q25 (re-transcribed 2026-11-21; the H1 2026 record is in
    // companyDriversArchive.ts). The parent's three-month revenue is printed
    // and equals nine months less the half-year; every other line is nine
    // months (3Q26 report note 34) less the half-year (H1 2026 report note 34,
    // whose 2026-10-29 amendment touched only the treasury-share section). The
    // lines sum to the income statement's three-month revenue
    // (₩875,777,156,106 and ₩585,616,672,949).
    current: Q3_26,
    prior: Q3_25,
    basis:
      "Entity location, three months. The Korea parent's separate revenue (printed for the quarter), plus the consolidated regional note (note 34, gross entity-location sums: nine months less the half-year, reconciled to the won with each subsidiary's own revenue in note 1(3)) and its single inter-segment elimination. Lines sum to consolidated three-month revenue.",
    total: { current: 875_777.2, prior: 585_616.7 },
    regionalSplit: "disclosed",
    lines: [
      {
        id: "parent",
        label: "Korea parent, Cosmax Inc. (코스맥스㈜, separate)",
        current: 616_149.2,
        prior: 383_493.6,
        mapping: "proxy",
        regions: ["WORLD"],
        exportLinked: true,
        historySeries: "cosmax.parent.revenue",
        note: "Sells mostly to Korean brand owners, plus direct exports; the domestic/export split and destinations are not disclosed. Includes ₩37.7bn (3Q25 ₩23.1bn) of sales to overseas subsidiaries, which are Korean exports, and ₩4.4bn (₩3.5bn) to Korean subsidiaries (separate note 33, nine months less the half-year); excluding all intra-group sales it grew +60.9% against +60.7%.",
      },
      {
        id: "korea_other",
        label: "Other Korea-located entities (국내 less the parent; derived)",
        current: 49_667.0,
        prior: 34_137.7,
        mapping: "none",
        regions: [],
        exportLinked: false,
        derived: "Note 34 domestic row less the parent, each nine months less the half-year",
        note: "Mostly containers, from Cosmax Neo (코스맥스네오; ₩36.4bn vs ₩27.0bn), and raw materials, from CM Tech (씨엠테크; ₩9.0bn vs ₩5.4bn), not finished cosmetics (note 1(3), each entity's own revenue, nine months less the half-year).",
      },
      {
        id: "asia",
        label: "Asia, overseas entities (아시아)",
        current: 257_204.6,
        prior: 204_183.9,
        mapping: "none",
        regions: [],
        exportLinked: false,
        note: "Local-market line: mostly made and sold abroad, though the parent sold ₩15.9bn (3Q25 ₩15.6bn) to its Asian subsidiaries (separate note 33) — Korean exports inside a local line. By entity (note 1(3), gross, nine months less the half-year): China mainland ₩190.8bn vs ₩154.7bn (+23.3%); Hong Kong-registered entities ₩13.6bn vs ₩3.2bn, of which ₩10.3bn and ₩3.2bn is China business booked through COS HONGKONG BUSINESS, the Shanghai subsidiary's entity (renamed from COSMAX HONGKONG in Q1 2025) — not the Customs Hong Kong market — and ₩3.3bn in 3Q26 is COSGZ(HK), a sales subsidiary of Cosmax Guangzhou set up in 2025, customer location not disclosed; ASEAN ₩50.6bn vs ₩41.4bn, Japan ₩2.2bn vs ₩4.8bn.",
      },
      {
        id: "us",
        label: "United States entities (미국)",
        current: 81_710.4,
        prior: 45_922.7,
        mapping: "none",
        regions: [],
        exportLinked: false,
        note: "Local-market line: the gross sum of Cosmax USA (New Jersey plant) and Cosmax California (distribution). The parent sold ₩21.8bn (3Q25 ₩7.5bn) to these entities — Korean exports inside a local line.",
      },
      {
        id: "elimination",
        label: "Inter-segment elimination (부문간 제거)",
        current: -128_954.0,
        prior: -82_121.2,
        mapping: "none",
        regions: [],
        exportLinked: false,
        note: "One column in note 34, not allocated to regions.",
      },
    ],
    categories: {
      groups: [{ id: "all", label: "All cosmetics", buckets: ALL_BUCKETS, compared: true }],
      rationale: `${ODM_RATIONALE} Cosmax makes skincare, makeup, sun care and gel masks for many brand owners; no customer reaches 10%.`,
    },
    sources: [
      {
        what: "Parent separate revenue (three months and nine months); consolidated revenue; regional note; subsidiaries' revenue; parent intra-group sales",
        url: dart("20261113001208"),
        where: "3Q26 quarterly report: separate income statement (4-2), consolidated income statement (2-2), note 34, note 1(3), separate note 33",
      },
      {
        what: "The half-year figures subtracted: parent separate revenue, regional note, subsidiaries' revenue, parent intra-group sales",
        url: dart("20260813001436"),
        where: "H1 2026 half-year report: separate income statement (4-2), note 34, note 1(3), separate note 32 (amended 2026-10-29, 20261029000602: treasury-share section only)",
      },
      { what: "COSMAX HONGKONG Limited renamed COS HONGKONG BUSINESS Limited", url: "https://kind.krx.co.kr/external/2025/05/14/001166/20250514002540/11013.htm", where: "Q1 2025 quarterly report (KIND copy), note 1, footnote (*3)" },
    ],
    firstDisclosure: FIRST_DISCLOSURES["cosmax"],
    customers: CUSTOMERS["cosmax"],
    confidence: "verified",
    caveats: [
      "Only the parent line has an export comparison, and an indirect one: its customers' destinations are not disclosed.",
      "Korean exports to China, ASEAN or the US are not the driver of the overseas lines, which make product locally — except the parent's sales to its overseas subsidiaries (₩37.7bn vs ₩23.1bn in the quarter: ₩21.8bn to the US entities, ₩15.9bn to the Asian ones).",
      "The group's 'exports' figure in II.4 includes overseas subsidiaries' cross-border sales, so it is not exports from Korea.",
    ],
    reviewed: REVIEWED_3Q26,
  },

  // ── Kolmar Korea ───────────────────────────────────────────────────────
  {
    companyId: "kolmar-korea",
    name: "Kolmar Korea",
    nameKo: "한국콜마",
    ticker: "161890.KS",
    exchange: "KOSPI",
    kind: "odm",
    // 3Q26 against 3Q25 (re-transcribed 2026-11-21; the H1 2026 record is in
    // companyDriversArchive.ts). The parent's three-month revenue is printed
    // (separate income statement) and equals nine months less the half-year.
    // The entity lines are II.4 revenue by entity, nine months less the
    // half-year: 9M26 from the 3Q26 report, 9M25 from the 3Q25 report (the
    // 3Q26 table prints 2025 full year, not 9M25), each half from that year's
    // half-year report. Non-cosmetics is note 23, nine months less the
    // half-year; the cosmetics eliminations are the cosmetics segment less the
    // entities. The lines sum to the consolidated three-month revenue
    // (₩828,165,850,065 and ₩683,014,538,376) within ₩0.1mn.
    current: Q3_26,
    prior: Q3_25,
    basis:
      "Entity and segment, three months. The parent's separate revenue (printed for the quarter); overseas plants and other cosmetics subsidiaries from II.4 revenue by entity (nine months less the half-year, each from that year's reports, same table design); cosmetics eliminations derived; non-cosmetics segments from note 23. Lines reconcile to consolidated three-month revenue.",
    total: { current: 828_165.9, prior: 683_014.5 },
    regionalSplit: "disclosed",
    lines: [
      {
        id: "parent",
        label: "Korea parent, Kolmar Korea (한국콜마㈜, separate)",
        current: 433_674.7,
        prior: 321_983.3,
        mapping: "proxy",
        regions: ["WORLD"],
        exportLinked: true,
        historySeries: "kolmar-korea.parent.revenue",
        note: "93.4% booked in Korea (3Q25 91.2%), so the export link runs through customers (top five 41.2% in the 3Q26 report, 36.0% in the H1 2026 report). Direct exports ₩28.7bn vs ₩28.3bn (France ₩19.3bn vs ₩15.0bn, China ₩1.4bn vs ₩0.8bn, other ₩8.1bn vs ₩12.5bn; separate note 23, nine months less the half-year). Includes rental income and the toothpaste business — HS 3306, outside the cosmetics basket, size not disclosed — which the board approved transferring to an affiliate with 2026-11-02 as the planned closing date, after this quarter, breaking the series from then.",
      },
      {
        id: "wuxi",
        label: "China plant, Kolmar Cosmetics (Wuxi)",
        current: 30_393,
        prior: 31_822,
        mapping: "none",
        regions: [],
        exportLinked: false,
        note: "Local-market line, all domestic sales in China.",
      },
      {
        id: "usa",
        label: "US plant, HK Kolmar USA",
        current: 18_041,
        prior: 8_119,
        mapping: "none",
        regions: [],
        exportLinked: false,
        note: "Local-market line.",
      },
      {
        id: "canada",
        label: "Canada plant, HK Kolmar Canada",
        current: 8_123,
        prior: 9_239,
        mapping: "none",
        regions: [],
        exportLinked: false,
        note: "Local-market line; part of its output is booked to customers outside Canada.",
      },
      {
        id: "other_subs",
        label: "Other cosmetics subsidiaries",
        current: 33_717,
        prior: 9_181,
        mapping: "none",
        regions: [],
        exportLinked: false,
        note: "Not like-for-like: the perimeter changed. Kolmar UX (콜마유엑스) was consolidated during H1 2025 (₩23.8bn of this quarter) and Kolmask (콜마스크) in 2026 (₩8.8bn); MOD Materials (엠오디머티어리얼즈) was sold in 2026.",
      },
      {
        id: "cosmetics_elim",
        label: "Cosmetics intra-group eliminations (derived)",
        current: -22_246.7,
        prior: -8_967.6,
        mapping: "none",
        regions: [],
        exportLinked: false,
        derived: "Cosmetics segment revenue less the cosmetics entities",
        note: "Assumes the packaging eliminations are Yonwoo's alone.",
      },
      {
        id: "non_cosmetics",
        label: "Non-cosmetics segments: pharma (HK inno.N), food, packaging (Yonwoo)",
        current: 326_463.9,
        prior: 311_637.9,
        mapping: "none",
        regions: [],
        exportLinked: false,
        note: "Not cosmetics.",
      },
    ],
    categories: {
      groups: [{ id: "all", label: "All cosmetics", buckets: ALL_BUCKETS, compared: true }],
      rationale: `${ODM_RATIONALE} The parent is one cosmetics ODM segment (skincare, large sun-care volumes, makeup) with no parent-level category split.`,
    },
    sources: [
      {
        what: "Parent separate revenue (three months and nine months); consolidated revenue; segments and the parent's regional note; revenue by entity (nine months)",
        url: dart("20261116001508"),
        where: "3Q26 quarterly report: separate income statement (4-2), consolidated income statement (2-2), note 23 (consolidated and separate), II.4",
      },
      { what: "The half-year figures subtracted: revenue by entity, segments, the parent's regional note", url: dart("20260814002721"), where: "H1 2026 half-year report: II.4, note 23 (consolidated and separate)" },
      { what: "9M25 revenue by entity (the 3Q26 table prints 2025 full year instead)", url: dart("20251114001172"), where: "3Q25 quarterly report, II.4" },
      { what: "H1 2025 revenue by entity", url: dart("20250814003001"), where: "H1 2025 half-year report, II.4" },
      { what: "Toothpaste business transfer to an affiliate (planned closing 2026-11-02)", url: dart("20261001000180"), where: "특수관계인에대한영업양도, 2026-10-01" },
    ],
    firstDisclosure: FIRST_DISCLOSURES["kolmar-korea"],
    customers: CUSTOMERS["kolmar-korea"],
    confidence: "verified",
    caveats: [
      "The consolidated customer-location split mixes in pharma and packaging; use the parent line for K-beauty.",
      "More than 90% of the parent's revenue is booked in Korea, so it does not track any one export region.",
      "The parent also books sales to affiliate Kolmar BNH gross before paid-materials netting, so the recognised amount is not disclosed.",
    ],
    reviewed: REVIEWED_3Q26,
  },

  // ── Cosmecca Korea ─────────────────────────────────────────────────────
  {
    companyId: "cosmecca",
    name: "Cosmecca Korea",
    nameKo: "코스메카코리아",
    ticker: "241710.KQ",
    exchange: "KOSDAQ",
    kind: "odm",
    // 3Q26 against 3Q25 (re-transcribed 2026-11-21; the H1 2026 record is in
    // companyDriversArchive.ts). Every line is nine months less the half-year,
    // each from the same filing family: the parent's separate revenue
    // (printed three-month figures agree), its intra-group sales (separate note
    // 26-1-2 in the 3Q26 report, 31-2 in the 3Q25 report, against the half-year
    // reports' same note), and the subsidiaries' revenue (note 1-3, which gives
    // the current period only, so 9M 2025 is from the 3Q25 report and H1 2025
    // from the amended H1 2025 report). Lines reconcile to consolidated
    // three-month revenue (₩247,544.5mn / ₩182,371.1mn).
    current: Q3_26,
    prior: Q3_25,
    // Both Korean entities are compared NET of the sales between them and to
    // the rest of the group (separate note 26-1): the parent sells inputs to
    // Englewood Lab Korea, which exports to the US, so comparing both gross
    // lines with exports counts ₩14.78bn twice. The second check's corrected
    // figures: parent +84.0% (not +74.2%), Englewood Lab Korea −17.4% (not
    // −6.0%, matching Englewood's own −17.4% USD export decline).
    basis:
      "Entity, three months, each line nine months less the half-year. The parent's separate revenue and Englewood Lab Korea's own revenue, each split into external sales and sales inside the group (separate related-party note); the other subsidiaries from note 1-3 (9M 2025 from the 3Q25 report, H1 2025 from the amended H1 2025 report, which changed only R&D cost); consolidation adjustments derived. Lines reconcile to consolidated three-month revenue.",
    total: { current: 247_544.5, prior: 182_371.1 },
    regionalSplit: "disclosed",
    lines: [
      {
        id: "parent",
        label: "Korea parent, Cosmecca Korea (㈜코스메카코리아), external sales",
        current: 195_553.9,
        prior: 112_650.8,
        mapping: "proxy",
        regions: ["WORLD"],
        exportLinked: true,
        derived: "Separate three-month revenue (₩201.09bn / ₩129.84bn, printed; equal to 9M less H1) less sales to group companies (₩5.54bn / ₩17.19bn, 9M less H1)",
        note: "Mostly domestic: in H1 2026 domestic sales were 87% of parent revenue and one customer was 16.0% of it. Consolidated exports (II.4) were ₩75.9bn for 9M 2026 against ₩47.0bn for H1 2026.",
      },
      {
        id: "parent_intra",
        label: "Parent sales to group companies (separate note 26-1)",
        current: 5_539.4,
        prior: 17_188.4,
        mapping: "none",
        regions: [],
        exportLinked: false,
        derived: "9M less H1, separate related-party note (₩24,750.1mn − ₩19,210.7mn; ₩37,529.4mn − ₩20,341.0mn)",
        note: "Mostly inputs sold to Englewood Lab Korea (₩3.34bn / ₩15.80bn); eliminated in the consolidation adjustment below.",
      },
      {
        id: "englewood_korea",
        label: "Englewood Lab Korea (㈜잉글우드랩코리아, Incheon plant), excluding sales to the parent",
        current: 15_583.9,
        prior: 31_701.1,
        mapping: "proxy",
        regions: ["US"],
        exportLinked: true,
        derived: "Entity revenue, 9M less H1 (₩18.60bn / ₩31.85bn), less its sales to the parent (₩3.01bn / ₩0.15bn)",
        note: "A Korean plant whose output is largely exported to Englewood's US customers; the US-export portion itself is not disclosed, so this is the closest separable stand-in. In H1 2026, Englewood Lab's own filing gave cross-border product exports of $23.27mn vs $28.15mn (−17.4%), about 93% skincare.",
      },
      {
        id: "englewood_korea_intra",
        label: "Englewood Lab Korea sales to the parent",
        current: 3_011.4,
        prior: 149.0,
        derived: "9M less H1: the parent's purchases from Englewood Lab Korea, separate related-party note",
        mapping: "none",
        regions: [],
        exportLinked: false,
        note: "Eliminated in the consolidation adjustment below.",
      },
      {
        id: "englewood_us",
        label: "Englewood Lab, Inc. (New Jersey plant)",
        current: 27_281.4,
        prior: 30_341.4,
        derived: "9M less H1, note 1-3 (Englewood Lab, Inc. separate revenue)",
        mapping: "none",
        regions: [],
        exportLinked: false,
        note: "Local US production. OTC and sun products are almost all US-made and US-sold.",
      },
      {
        id: "china",
        label: "COSMECCA CHINA (China plant)",
        current: 9_597.3,
        prior: 8_141.6,
        derived: "9M less H1, note 1-3",
        mapping: "none",
        regions: [],
        exportLinked: false,
        note: "Local-market line.",
      },
      {
        id: "other_subs",
        label: "Other subsidiaries",
        current: 3_774.0,
        prior: 2_639.4,
        derived: "9M less H1, note 1-3: Endolphin Cosmetic, CM Global, SP Beauty Global (Korea) and SP Beauty Global Inc.",
        mapping: "none",
        regions: [],
        exportLinked: false,
        note: "Small entities; SP Beauty Global (Korea) merges into the parent on 2026-12-01.",
      },
      {
        id: "adjustments",
        label: "Consolidation adjustments (derived)",
        current: -12_796.8,
        prior: -20_440.5,
        mapping: "none",
        regions: [],
        exportLinked: false,
        derived: "Consolidated revenue less the lines above",
        note: "Includes the elimination of both intra-group lines.",
      },
    ],
    categories: {
      groups: [{ id: "all", label: "All cosmetics", buckets: ALL_BUCKETS, compared: true }],
      rationale: `${ODM_RATIONALE} Cosmecca is skincare-led (2Q'26: skincare 76%, colour 14%, sun/OTC 9%). Englewood Lab Korea is compared with all-cosmetics exports to the US; its exports are about 93% skincare.`,
    },
    sources: [
      { what: "Parent separate revenue (3-month and 9M, both years); subsidiaries' 9M 2026 revenue; intra-group sales 9M 2026 and 9M 2025; consolidated revenue", url: dart("20261113001568"), where: "3Q26 quarterly report: separate and consolidated income statements, note 1-3, separate note 26-1-2, II.4" },
      { what: "Parent separate revenue; subsidiaries' H1 2026 revenue; intra-group sales H1 2026 and H1 2025, subtracted from 9M", url: dart("20260814003595"), where: "H1 2026 half-year report: separate income statement, note 1-3, separate note 26-1" },
      { what: "Subsidiaries' 9M 2025 revenue (₩k); intra-group sales 9M 2025", url: dart("20251114002845"), where: "3Q25 quarterly report, note 1-3; separate note 31-2" },
      { what: "H1 2025 subsidiaries' revenue (amended report), subtracted from 9M 2025", url: dart("20251114002682"), where: "H1 2025 half-year report [기재정정], note 1-3" },
      { what: "Englewood Lab: customer location (USD), exports, product mix, largest customer", url: dart("20260811000551"), where: "Englewood Lab H1 2026 half-year report, note 30, II.4" },
      { what: "Englewood Lab: H1 2025 exports", url: dart("20250812000507"), where: "Englewood Lab H1 2025 half-year report, II.4" },
      { what: "Quarterly Korea, USA and China series; category and client mix", url: "http://www.cosmecca.com/file/get/2696/2Q26_IR_BOOK_CosmeccaKorea_EN.pdf", where: "2Q26 IR book PDF pp.18-21" },
    ],
    firstDisclosure: FIRST_DISCLOSURES["cosmecca"],
    customers: CUSTOMERS["cosmecca"],
    confidence: "verified",
    caveats: [
      "The consolidated US customer row is MIXED: New Jersey output plus Korean-made exports from the Incheon plant and the parent, so Korean exports to the US are a partial driver; the split is not disclosed.",
      "The parent's ₩51.2bn H1 2026 customer conflicts with II.4's statement that no customer is 10% of consolidated revenue.",
      "Englewood Lab Korea's external sales halved (₩31.70bn → ₩15.58bn) while the parent's sales to it fell from ₩15.80bn to ₩3.34bn; 3Q25 was a high base for the entity (₩31.85bn, against ₩43.18bn for the whole of H1 2025).",
      "Note 1-3 marks Englewood Lab, Inc. and Englewood Lab Korea as separate-statement figures in the 3Q26 report, and Englewood Lab, Inc. and SP Beauty Global (Korea) in the H1 2026 report; the other-subsidiaries line is under 2% of revenue either way.",
      "Cosmecca's own consolidated 'exports' figure is roughly the parent's direct exports and misses the Incheon plant's US shipments.",
    ],
    reviewed: REVIEWED_3Q26,
  },

  // ── C&C International ──────────────────────────────────────────────────
  {
    companyId: "cnc-intl",
    name: "C&C International",
    nameKo: "씨앤씨인터내셔널",
    ticker: "352480.KQ",
    exchange: "KOSDAQ",
    kind: "odm",
    // 3Q26 against 3Q25 (re-transcribed 2026-11-21; the H1 2026 record is in
    // companyDriversArchive.ts). The parent's three-month revenue is printed
    // (separate income statement); the Shanghai plant's is note 1(2) nine
    // months less the half-year (3Q26 report: 9M26 ₩14,904,444k and 9M25
    // ₩16,183,049k; H1 2026 report: ₩12,256,675k and ₩12,140,094k); the
    // adjustment is the consolidated three-month revenue (₩70,783,782,116 and
    // ₩75,360,612,333) less the two, within ₩1mn of II.4's nine months less
    // the half-year. The parent's domestic sales and exports by destination
    // are II.4, nine months less the half-year (9M25 from the 3Q25 report,
    // H1 2025 from the H1 2025 report: the 3Q26 table prints 2025 full year).
    current: Q3_26,
    prior: Q3_25,
    basis:
      "Entity, three months. The parent's separate revenue (printed for the quarter), the Shanghai plant's own revenue (note 1, nine months less the half-year) and the consolidation adjustment (derived). The parent's export destinations for both years come from each year's II.4 export table (same design), nine months less the half-year.",
    total: { current: 70_783.8, prior: 75_360.6 },
    regionalSplit: "disclosed",
    lines: [
      {
        id: "parent",
        label: "Korea parent, C&C International (㈜씨앤씨인터내셔널, separate)",
        current: 68_384.3,
        prior: 71_704.3,
        mapping: "proxy",
        regions: ["WORLD"],
        exportLinked: true,
        note: "Domestic ₩44.6bn vs ₩36.6bn (+21.9%); direct exports ₩23.8bn vs ₩35.2bn (−32.2%) — Americas ₩15.7bn vs ₩27.2bn, Asia ₩2.9bn vs ₩3.5bn, Europe/Middle East/Oceania ₩5.2bn vs ₩4.4bn (shipping destination, inferred). Top-3 customers, located in Korea and North America, were about 25% of revenue in the 3Q26 report (H1 2026 report: about 24.5%; H1 2025 report: about 28.0%). Makeup is 98.8% of the quarter's parent revenue.",
      },
      {
        id: "shanghai",
        label: "China plant, C&C Shanghai",
        current: 2_647.8,
        prior: 4_043.0,
        mapping: "none",
        regions: [],
        exportLinked: false,
        note: "Local Chinese sales, mostly lip products.",
      },
      {
        id: "adjustment",
        label: "Consolidation adjustment (연결조정)",
        current: -248.3,
        prior: -386.6,
        mapping: "none",
        regions: [],
        exportLinked: false,
        derived: "Consolidated revenue less the parent and Shanghai",
        note: "Within ₩1mn of II.4's adjustment, nine months less the half-year.",
      },
    ],
    categories: {
      groups: [{ id: "all", label: "All cosmetics", buckets: ALL_BUCKETS, compared: true }],
      rationale: `${ODM_RATIONALE} For C&C the premise is weakest: its direct exports, with destinations disclosed for both years, were about a third of parent revenue in 3Q26 (₩23.8bn of ₩68.4bn, ₩15.7bn of it to the Americas; see the parent line). The World default is kept so every ODM is read on one rule, although C&C is also a colour specialist (makeup 98.9% of revenue in H1 2026, 98.8% of the parent's in 3Q26); Makeup exports are carried beside it as a labelled context comparison.`,
    },
    secondary: {
      label: "Makeup exports (context)",
      note:
        "Colour cosmetics are 98.9% of revenue (lip 57%, base 24%, eye 18%; H1 2026), and all-cosmetics exports are dominated by skincare and functional lines. Functional & sun care is left out: SPF bases may be filed there, but base is at most a quarter of revenue and the SPF part is unquantified. Context beside the ODM default, not a replacement for it.",
      categories: {
        groups: [{ id: "makeup", label: "Makeup", buckets: ["makeup"], compared: true }],
        rationale: "C&C's own category, shown as context only.",
      },
    },
    sources: [
      {
        what: "Parent separate revenue (three months and nine months); consolidated revenue; Shanghai revenue (nine months, both years); II.4 sales and exports by destination (nine months)",
        url: dart("20261116000807"),
        where: "3Q26 quarterly report: separate income statement (4-2), consolidated income statement (2-2), note 1(2), II.4",
      },
      { what: "The half-year figures subtracted: Shanghai revenue (both years), sales and exports by destination", url: dart("20260814002473"), where: "H1 2026 half-year report: note 1(2), II.4" },
      { what: "9M25 sales and exports by destination", url: dart("20251114000902"), where: "3Q25 quarterly report, II.4" },
      { what: "H1 2025 sales and exports by destination", url: dart("20250814001817"), where: "H1 2025 half-year report, II.4" },
    ],
    firstDisclosure: FIRST_DISCLOSURES["cnc-intl"],
    customers: CUSTOMERS["cnc-intl"],
    confidence: "verified",
    caveats: [
      "In the half-year report the notes and II.4 classified part of the exports differently (Asia differed by about ₩1bn); the destinations here are II.4's.",
    ],
    reviewed: REVIEWED_3Q26,
  },

  // ── Genic ──────────────────────────────────────────────────────────────
  {
    companyId: "genic",
    name: "Genic",
    nameKo: "제닉",
    ticker: "123330.KQ",
    exchange: "KOSDAQ",
    kind: "odm",
    // 3Q26 against 3Q25 (re-transcribed 2026-11-21; the H1 2026 record is in
    // companyDriversArchive.ts). Printed, not derived: consolidated note 4(2)
    // and 4(3) have three-month columns for both years. Each equals nine
    // months less the half-year (H1 2026 report note 4, ₩k), and the totals
    // equal the income statement's three-month revenue.
    current: Q3_26,
    prior: Q3_25,
    basis:
      "Entity, three months. The Korea parent's revenue equals consolidated revenue in both quarters; the only subsidiary, a small Chinese sales company, booked no revenue in the nine months of either year.",
    total: { current: 52_816.4, prior: 23_555.4 },
    regionalSplit: "disclosed",
    lines: [
      {
        id: "parent",
        label: "Korea parent, Genic (㈜제닉; equals consolidated)",
        current: 52_816.4,
        prior: 23_555.4,
        mapping: "proxy",
        regions: ["WORLD"],
        exportLinked: true,
        note: "Customer location (inferred; note 4(3), three months): Korea ₩48.9bn vs ₩22.0bn; Europe ₩2.7bn vs ₩1.2bn; North America ₩0.8bn vs ₩0.1bn; Asia ₩0.4bn vs ₩0.3bn. Goods bought in for resale were ₩4.0bn of the quarter (₩0.03bn in 3Q25; note 4(2)). One customer, not named, took ₩95.3bn of the nine months' ₩131.4bn (72.5%) against ₩42.3bn of ₩66.0bn (64.1%) (note 4(5), nine months only); in H1 2026 it took ₩54.8bn vs ₩29.3bn (69.8% vs 68.9%; the H1 2025 report's C사 carries the identical ₩29.3bn, so it is inferred to be the same customer, not stated). Hydrogel face masks were ₩101.9bn, 77.5% of nine-month revenue (II.4).",
      },
    ],
    categories: {
      groups: [{ id: "all", label: "All cosmetics", buckets: ALL_BUCKETS, compared: true }],
      rationale: `${ODM_RATIONALE} Genic is a hydrogel-mask specialist (face masks 80%, eye patches 4%), and its masks fall under 3304.99 in the customs rulings (Skincare, or Functional with a claim), not the sheet-mask line. The World default is kept so every ODM is read on one rule; a Skincare + Functional & sun care + Sheet masks basket, which fits its products better, is carried beside it as a labelled context comparison.`,
    },
    secondary: {
      label: "Skincare, Functional & sun care and Sheet masks exports (context)",
      note:
        "Hydrogel masks are 84.4% of revenue (face 80.0%, eye patches 4.4%; H1 2026) and fall under 3304.99 in the customs rulings: Skincare, or Functional & sun care with an MFDS functional claim, which the filing states for its own Cellderma line. How the ODM volume splits between the two is not disclosed, so they are summed. Essence sheet masks (5.4%) are the Sheet masks line. Other skincare (7.7%) is Skincare, or Functional & sun care where a product carries a functional claim; the filing's R&D results name two that do, a barrier cream that passed MFDS functional review and a sunscreen reported as a UV-protection functional cosmetic. The rest is film and nose packs (0.6%), which the filing describes as collagen film cosmetics for export to China, and other sales (1.9%), whose main item it gives as raw materials and components. Makeup and Other cosmetics are left out: the product table lists neither. Context beside the ODM default, not a replacement for it.",
      categories: {
        groups: [{ id: "masks_skincare", label: "Hydrogel and sheet masks, skincare", buckets: ["skincare", "functional", "sheet_masks"], compared: true }],
        rationale: "Genic's own categories (its hydrogel-mask specialism), shown as context only.",
      },
    },
    sources: [
      { what: "Revenue by type and by region, three months and nine months; customer A, nine months", url: dart("20261116000972"), where: "3Q26 quarterly report: consolidated note 4(2), 4(3), 4(5); income statements" },
      { what: "Product lines (shares of nine-month revenue), domestic and export sales, customers", url: dart("20261116000972"), where: "3Q26 quarterly report, II.4" },
      { what: "The half-year figures subtracted (the nine-months-less-half-year check)", url: dart("20260813001174"), where: "H1 2026 half-year report: income statement, note 4(2), 4(3)" },
      { what: "H1 2026 product lines (the context comparison's shares), customers", url: dart("20260813001174"), where: "H1 2026 half-year report, II.4 (품목별 매출 현황)" },
      { what: "Functional products named in the R&D results (a barrier cream, a sunscreen)", url: dart("20260813001174"), where: "H1 2026 half-year report, II.6 (연구개발 실적)" },
    ],
    firstDisclosure: FIRST_DISCLOSURES["genic"],
    customers: CUSTOMERS["genic"],
    confidence: "verified",
    caveats: [
      "About 92% of revenue is booked in Korea (92.5% in 3Q26, 93.3% in 3Q25), mostly to one unnamed customer; the export link runs only through that customer's exports, whose destinations are not disclosed.",
      "Goods bought in for resale (상품매출) rose from ₩0.03bn to ₩4.0bn of the quarter, so part of the growth is not Genic's own manufacturing.",
      "No IR deck: the filing is the only source.",
    ],
    reviewed: REVIEWED_3Q26,
  },
];

/** By `companyId`. */
export function driverById(id: string): CompanyDriver | undefined {
  return COMPANY_DRIVERS.find((d) => d.companyId === id);
}
