import { KBEAUTY_COMPANIES } from "./universe";
import type { Company } from "./types";

/**
 * K-beauty equity index — DECLARED MEMBERSHIP.
 *
 * Every KRX-listed company in the universe map is judged here, once, in
 * writing: either it is a member of exactly one sub-basket, or it is excluded
 * under a named rule with a one-line reason. Nothing is left out by omission —
 * `equityBasket.test.ts` fails the moment a listed company is added to
 * `universe.ts` without a decision here, because an index whose membership is
 * "whatever happened to be typed in" cannot be audited.
 *
 * The ticker and name are NOT repeated here; they are read from the universe
 * by `companyId`, so a ticker correction there cannot leave a stale copy here.
 *
 * THE RULES, in the order they are applied:
 *   1. KRX only. The benchmarks are KOSPI and KOSDAQ; a US listing would mix
 *      currencies and sessions into a KRW price index.
 *   2. One ticker per parent chain. A holding company and the operating
 *      company it controls are the same exposure counted twice. Keep the
 *      OPERATING company; where both parent and child operate, keep the parent
 *      that consolidates the child, since its reported results already carry
 *      the child's.
 *   3. No diluted exposure in the headline. "Diluted" (the universe's own
 *      word, see `Expression`) covers an equity-method stake, and a company
 *      whose cosmetics line is a side business beside something else —
 *      pharma, aesthetics, fashion, household goods, industrial, a
 *      conglomerate. Its price is mostly a read on that something else.
 *   4. Established evidence only. A member whose brand link the universe
 *      rates `uncertain`, or whose K-beauty exposure is too new to size, waits.
 *   5. It must fit one of the four declared sub-baskets. Four lines are
 *      declared up front, and a company that fits none of them is named here
 *      rather than forced into the nearest one — equal weighting gives every
 *      member the same vote, so a misfit changes what the line means.
 *
 * HINDSIGHT, STATED PLAINLY. These classifications are made in 2026 and
 * applied back to each member's listing date. That removes look-ahead in
 * WHEN a member joins, but not in WHO was chosen: the New-wave basket holds
 * the brand owners that became the export wave, so its early years flatter
 * the thesis. The panel says so on screen.
 */

export type SubBasket = "new_wave" | "legacy" | "odm" | "distributor";

export interface SubBasketDef {
  id: SubBasket;
  label: string;
  /** The membership rule, as shown on screen. */
  rule: string;
}

export const SUB_BASKETS: SubBasketDef[] = [
  {
    id: "new_wave",
    label: "New-wave brand owners",
    rule:
      "Listed brand owners whose core brands grew through online and multi-brand retail — Olive Young, " +
      "Amazon, Qoo10, Japanese and US drugstores — rather than owned road-shop chains and China duty-free.",
  },
  {
    id: "legacy",
    label: "Legacy majors",
    rule:
      "The two trillion-won cosmetics groups that built the industry's China and duty-free era. " +
      "Two members: a pair, not a broad basket.",
  },
  {
    id: "odm",
    label: "ODM/OEM",
    rule: "Listed contract manufacturers that make formulas for other brands — one ticker per group, the operating company.",
  },
  {
    id: "distributor",
    label: "Distributors",
    rule: "Listed companies whose cosmetics business is exporting and distributing other companies' K-beauty brands.",
  },
];

export interface BasketMember {
  /** `Company.id` in universe.ts. Ticker and name are read from there. */
  companyId: string;
  basket: SubBasket;
  /**
   * The first KRX session the ticker traded. The member becomes eligible on
   * this date and joins at the first monthly rebalance on or after it, so
   * no day before an investor could have held it is ever in the index.
   */
  listedOn: string;
  /** Where `listedOn` comes from. */
  listedSource: string;
  /**
   * The LAST session the ticker traded, when it delists. Omitted = listed.
   *
   * From its last close to the next month-end the member is carried at that
   * close (what a holder is left with), then dropped at that rebalance and
   * its weight shared among the rest. A cash takeover is the same case: the
   * takeover price is the last close. The ±30% test is not applied in KRX's
   * seven-session liquidation window before this date, where the exchange
   * lifts the limit, so that collapse is booked as the loss it is.
   *
   * It stays in every past level ONLY WHILE THE PROVIDER SERVES ITS HISTORY.
   * Yahoo drops delisted KRX tickers (091990.KQ, delisted Jan 2024, answers
   * HTTP 404 "No data found, symbol may be delisted"). Once it does, the member
   * is excluded from every past level and named on screen as survivorship
   * bias. Only a banked copy of its daily closes, captured before the provider
   * drops it, would keep it in; this board does not bank them yet.
   */
  delistedAfter?: string;
  /** Why it is in — one line, shown on screen. */
  reason: string;
  /** What a reader should know before leaning on this member. */
  caveat?: string;
}

/** Declared: provider first-trade dates for listings before the base date,
 *  where the exact day cannot move entry. For every listing after it, where
 *  the day decides the join: the universe's listing record or press reports
 *  of the first trading day, checked against the provider's first bar —
 *  `listedSource` says which. */
const BEFORE_BASE = "Provider first-trade date. Precedes the index base, so it cannot move entry.";

export const BASKET_MEMBERS: BasketMember[] = [
  // ── New-wave brand owners ─────────────────────────────────────────────
  {
    companyId: "apr",
    basket: "new_wave",
    listedOn: "2024-02-27",
    listedSource: "KOSPI IPO 2024-02-27 (universe revenue note); provider first bar is the same day.",
    reason: "medicube and APRILSKIN are sold direct online and on Amazon in all six marketplaces the board reads — the clearest case of the wave.",
    caveat: "Includes a beauty-device business (AGE-R) alongside cosmetics.",
  },
  {
    companyId: "dalba-global",
    basket: "new_wave",
    listedOn: "2025-05-22",
    listedSource: "KOSPI listing 2025-05-22 (universe; press reports of the first trading day). The provider's first bar is 2025-05-23.",
    reason: "d'Alba grew through online and export channels; overseas was 45% of FY2024 sales.",
  },
  {
    companyId: "vt",
    basket: "new_wave",
    listedOn: "2000-02-11",
    listedSource: BEFORE_BASE,
    // The universe records VT as diversified with cosmetics as ONE segment and
    // gives no segment share, so the reason must not claim "dominant". VT is
    // a member on its channel evidence; the caveat carries the mix, and when
    // it weighs most: the New-wave line had two members until iFamily SC
    // joined at the Oct 2021 month-end, three until Manyo in June 2023.
    reason: "VT Cosmetics (Reedle Shot) grew through Japanese drugstores and Qoo10 — the channel mark of the wave. Kept on that evidence; see caveat for the company mix.",
    caveat:
      "Cosmetics is one segment of a diversified company — GMP laminating and a residual Cube Ent. stake sit beside it, and the universe records no segment share. " +
      "VT was half of this line from the base to Oct 2021 and a third until June 2023, so that mix weighs most on the early years.",
  },
  {
    companyId: "clio",
    basket: "new_wave",
    listedOn: "2016-11-09",
    listedSource: BEFORE_BASE,
    reason: "CLIO, peripera and goodal sell through Olive Young, Japanese drugstores and online rather than an owned store chain.",
  },
  {
    companyId: "ifamily-sc",
    basket: "new_wave",
    listedOn: "2021-10-28",
    listedSource: "KOSDAQ listing 2021-10-28 (press reports of the first trading day); provider first bar is the same day.",
    reason: "rom&nd is a single-brand colour line that grew through Olive Young and Japanese Qoo10 and variety stores.",
  },
  {
    companyId: "manyo",
    basket: "new_wave",
    listedOn: "2023-06-08",
    listedSource: "KOSDAQ listing 2023-06-08 (press reports of the first trading day). The provider's first bar is 2023-06-12.",
    reason: "ma:nyo grew through Olive Young, Amazon and Japan; a single-category skincare owner.",
    caveat: "PEF-controlled (KL&Partners, 51.87%, closed 2025-04-30).",
  },

  // ── Legacy majors ────────────────────────────────────────────────────
  {
    companyId: "amorepacific",
    basket: "legacy",
    listedOn: "2006-06-29",
    listedSource: BEFORE_BASE,
    reason: "The operating company: Laneige, Sulwhasoo and COSRX sit here, not in the holding company.",
    caveat: "COSRX consolidates only from 2024-05-01, so returns across that date are partly inorganic.",
  },
  {
    companyId: "lg-hnh",
    basket: "legacy",
    listedOn: "2001-04-25",
    listedSource: BEFORE_BASE,
    reason: "The second major (The History of Whoo, Su:m37, belif, The Face Shop). Kept by declaration although Beauty is one of its three divisions — see caveat.",
    caveat: "Beauty is one of three divisions beside Household & Daily Beauty and Refreshment, so this price is only partly a cosmetics read.",
  },

  // ── ODM/OEM ──────────────────────────────────────────────────────────
  {
    companyId: "cosmax",
    basket: "odm",
    listedOn: "2014-04-07",
    listedSource: BEFORE_BASE,
    reason: "The largest cosmetics ODM, and the only listed one that names its customers (Anua, medicube, numbuzin).",
  },
  {
    companyId: "kolmar-korea",
    basket: "odm",
    listedOn: "2012-10-18",
    listedSource: BEFORE_BASE,
    reason: "The operating company of the Kolmar group's cosmetics ODM (Beauty of Joseon's Relief Sun maker).",
    caveat: "Holds 43.0% of HK inno.N, a pharma company, so part of this price is a pharma read.",
  },
  {
    companyId: "cosmecca",
    basket: "odm",
    listedOn: "2016-10-28",
    listedSource: BEFORE_BASE,
    reason: "Skincare and colour ODM; consolidates Englewood Lab (US plants), which is therefore not counted again.",
  },
  {
    companyId: "cnc-intl",
    basket: "odm",
    listedOn: "2021-05-17",
    listedSource: "KOSDAQ listing 2021-05-17 (press reports of the first trading day); provider first bar is the same day.",
    reason: "Colour-cosmetics ODM; its customer links (rom&nd, 3CE, CLIO) are press-reported, not disclosed.",
  },
  {
    companyId: "genic",
    basket: "odm",
    listedOn: "2011-08-03",
    listedSource: BEFORE_BASE,
    reason: "Mask-sheet ODM with a disclosed supply contract for Biodance's Bio-Collagen mask.",
    caveat: "Small cap; the Biodance contract is its one disclosed customer link, and it is not the sole supplier.",
  },

  // ── Distributors ─────────────────────────────────────────────────────
  {
    companyId: "silicon2",
    basket: "distributor",
    listedOn: "2021-09-29",
    listedSource: "KOSDAQ listing 2021-09-29 (press reports of the first trading day). The provider's first bar is 2021-10-01.",
    reason: "Exports and distributes other companies' K-beauty brands (StyleKorean); Q3'25 revenue was 34.0% Europe, 24.3% North America.",
    caveat: "One member: this line is Silicon2's own price, rebased — not a basket.",
  },
];

export type ExclusionRule = "not_krx" | "same_chain" | "diluted" | "unestablished" | "no_sub_basket";

export const EXCLUSION_RULE_LABEL: Record<ExclusionRule, string> = {
  not_krx: "Not KRX-listed",
  same_chain: "Same parent chain as a member",
  diluted: "Diluted — cosmetics is a side business",
  unestablished: "Exposure not yet established",
  no_sub_basket: "Fits no declared sub-basket",
};

export interface BasketExclusion {
  companyId: string;
  rule: ExclusionRule;
  /** For `same_chain`: the company that represents the chain. Recorded because
   *  several of these chains exist only in prose in the universe (a holdco
   *  with no `parent` edge), and the one-per-chain test must see them. */
  chainOf?: string;
  reason: string;
}

export const BASKET_EXCLUSIONS: BasketExclusion[] = [
  // Rule 1
  { companyId: "estee-lauder", rule: "not_krx", reason: "US-listed in USD, and Dr.Jart+ is a rounding error in Estée Lauder's P&L (universe)." },

  // Rule 2 — one ticker per parent chain
  { companyId: "amorepacific-holdings", rule: "same_chain", chainOf: "amorepacific", reason: "Holding company above Amorepacific Corp; the operating company, where the main brands sit, is the member." },
  { companyId: "cosmax-bti", rule: "same_chain", chainOf: "cosmax", reason: "Holding company above Cosmax 192820.KS, which is the member." },
  { companyId: "kolmar-holdings", rule: "same_chain", chainOf: "kolmar-korea", reason: "Holding company above Kolmar Korea 161890.KS (26.31% held), which is the member." },
  { companyId: "englewood-lab", rule: "same_chain", chainOf: "cosmecca", reason: "Consolidated by Cosmecca Korea since 2018-06-08 (now 66.67%), so it is already inside Cosmecca's results." },
  { companyId: "neopharm", rule: "same_chain", chainOf: "its-hanbul", reason: "Consolidated by It's Hanbul (41.11%, de facto control since 2017-05-01); the chain is represented by It's Hanbul, itself excluded below." },

  // Rule 3 — diluted
  { companyId: "hugel", rule: "diluted", reason: "A botulinum-toxin and filler company; Wellage is a small in-house cosmetics line." },
  { companyId: "pharma-research", rule: "diluted", reason: "A PDRN/PN medical-aesthetics company; the Rejuran cosmetics line is a fraction of the P&L (universe)." },
  { companyId: "dongkook", rule: "diluted", reason: "A pharmaceutical company; cosmetics is about 30% of consolidated revenue (universe, 1Q26), so a move there is ~0.3x at the group line." },
  { companyId: "cj-corp", rule: "diluted", reason: "A food, logistics and entertainment conglomerate whose beauty exposure is one unlisted retailer (CJ Olive Young, ~51%)." },
  { companyId: "shinsegae-intl", rule: "diluted", reason: "A fashion and lifestyle group; AMUSE is the only brand the universe maps to it." },
  { companyId: "aekyung", rule: "diluted", reason: "Household and personal care (2080, Kerasys) sits beside cosmetics, and control changed hands in 2025-26 (universe)." },
  { companyId: "wonik", rule: "diluted", reason: "An industrial group; Cell Fusion C reaches it through a subsidiary, CMS Lab (universe)." },
  { companyId: "vitzrosys", rule: "diluted", reason: "A power-systems and IT company; its K-beauty link is an 18.90% equity-method stake in PFD plus APAC distribution rights." },

  // Rule 4 — not established
  { companyId: "outin-futures", rule: "unestablished", reason: "The link to Neogen Dermalogy rests on secondary sources only (universe confidence: uncertain)." },
  { companyId: "seoulligare", rule: "unestablished", reason: "A pharmaceutical company until it consolidated beplain on 2025-12-26 (86%); the post-deal revenue mix is not yet in the universe. Revisit after FY2026 results." },

  // Rule 5 — no declared sub-basket
  { companyId: "its-hanbul", rule: "no_sub_basket", reason: "A China-era brand house (It's Skin) far below major scale; equal-weighted beside Amorepacific it would turn Legacy majors into a small-cap line." },
  { companyId: "able-cnc", rule: "no_sub_basket", reason: "A road-shop-era brand house (MISSHA, A'PIEU) under PE control — neither a major nor part of the online wave." },
  { companyId: "tonymoly", rule: "no_sub_basket", reason: "A road-shop-era brand house — neither a major nor part of the online wave." },
  { companyId: "pumtech", rule: "no_sub_basket", reason: "A packaging supplier (pumps, tubes). It makes containers, not formulas, so it is not an ODM." },
];

/** The first KRX session of 2021. See the method note for why. */
export const INDEX_BASE_DATE = "2021-01-04";

/** The All-members line needs at least this many members at its base. */
export const ALL_MIN_MEMBERS = 3;

export const BENCHMARKS = [
  { symbol: "^KS11", label: "KOSPI" },
  { symbol: "^KQ11", label: "KOSDAQ" },
] as const;
export type BenchmarkSymbol = (typeof BENCHMARKS)[number]["symbol"];

/** Is this a KRX ticker in Yahoo form? `.KS` = KOSPI, `.KQ` = KOSDAQ. */
export function isKrxTicker(t: string | undefined): t is string {
  return !!t && /^\d{6}\.(KS|KQ)$/.test(t);
}

const byId = new Map(KBEAUTY_COMPANIES.map((c) => [c.id, c]));

export interface ResolvedMember extends BasketMember {
  ticker: string;
  name: string;
  company: Company;
}

/** Members joined to the universe. Throws on a member the universe cannot back —
 *  a declared member with no listed company behind it is a data error, not a
 *  row to skip. */
export function resolvedMembers(members: BasketMember[] = BASKET_MEMBERS): ResolvedMember[] {
  return members.map((m) => {
    const company = byId.get(m.companyId);
    if (!company) throw new Error(`equity basket: ${m.companyId} is not in the universe`);
    if (!company.listed || !isKrxTicker(company.ticker)) {
      throw new Error(`equity basket: ${m.companyId} is not a KRX-listed company in the universe`);
    }
    return { ...m, ticker: company.ticker, name: company.nameEn, company };
  });
}

/**
 * A sub-basket's benchmark: the exchange where MOST of its members list, by
 * count (the basket is equal-weighted, so each member counts once); a tie goes
 * to KOSPI, the broader market. Derived rather than declared so that adding a
 * member cannot leave a panel measured against the wrong market.
 */
export function benchmarkFor(tickers: string[]): BenchmarkSymbol {
  const kq = tickers.filter((t) => t.endsWith(".KQ")).length;
  const ks = tickers.filter((t) => t.endsWith(".KS")).length;
  return kq > ks ? "^KQ11" : "^KS11";
}
