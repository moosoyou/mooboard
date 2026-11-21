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
 *      whose K-beauty business is one of several — pharma, aesthetics,
 *      fashion and imported luxury, household goods, industrial, a
 *      conglomerate — so its price is partly or mostly a read on the others.
 *      Cosmetics can be a large share and the company still be out: Shinsegae
 *      International's cosmetics line is mostly imported luxury, and its one
 *      mapped K-beauty brand is ~4% of the company.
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
      "Amazon, Qoo10, Japanese and US drugstores — rather than owned road-shop chains and China duty-free. " +
      "Chosen in 2026, so its early years flatter the thesis (see Method).",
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
    // No shelf fact written by hand ("60+ listings across all six marketplaces" goes stale); the shelf reads it live.
    reason: "medicube's owner sells its brands direct through its own sites and abroad, with Amazon one of its shelves there; 90.5% of H1 2026 revenue was exported (universe) — the clearest case of the wave.",
    caveat: "Includes a beauty-device business (AGE-R) alongside cosmetics.",
  },
  {
    companyId: "dalba-global",
    basket: "new_wave",
    listedOn: "2025-05-22",
    listedSource: "KOSPI listing 2025-05-22 (universe; press reports of the first trading day). The provider's first bar is 2025-05-23.",
    reason: "d'Alba grew through online and export channels; exports were 62.7% of FY2025 sales (45.6% in FY2024).",
  },
  {
    companyId: "vt",
    basket: "new_wave",
    listedOn: "2000-02-11",
    listedSource: BEFORE_BASE,
    // VT is a member on its channel evidence (the universe's channel note: most
    // sales abroad, Amazon one of its shelves there — no shelf fact written by
    // hand, which goes stale). The universe now puts cosmetics at ~94% of revenue (H1 2026;
    // 93.6% in FY2025), but it records the segment mix only from FY2025, and
    // VT consolidated Cube Entertainment (bought Feb 2020, press) until a
    // 2024-07-22 partial sale. The caveat carries that and when it weighs
    // most: the New-wave line had two members until iFamily SC joined at the
    // Oct 2021 month-end, three until Manyo in June 2023.
    reason: "Cosmetics (VT Cosmetics, Reedle Shot) is nearly all of VT's revenue, and most of its sales are abroad, with Amazon one of its shelves there (universe).",
    caveat:
      "Cosmetics is about 94% of revenue today (H1 2026; 93.6% in FY2025), with GMP laminating most of the rest. Until a 2024-07-22 partial sale " +
      "VT also consolidated Cube Entertainment (a stake bought in Feb 2020, per press), so part of its earlier price was an entertainment read — and VT " +
      "was half of this line from the base to Oct 2021 and a third until June 2023, so that weighs most on the early years. The universe records the " +
      "segment mix only from FY2025.",
  },
  {
    companyId: "clio",
    basket: "new_wave",
    listedOn: "2016-11-09",
    listedSource: BEFORE_BASE,
    reason:
      "CLIO, peripera and goodal: online and health-and-beauty stores were 66% of Q1 2023 sales after it closed its own Club Clio chain; 42% of H1 2026 sales exported.",
    caveat:
      "Ran its own Club Clio store chain (100+ stores in 2018) until H1 2022 (IB Tomato, 2023-06-30) — inside this line's early years, when CLIO was half of it (to Oct 2021) and then a third.",
  },
  {
    companyId: "ifamily-sc",
    basket: "new_wave",
    listedOn: "2021-10-28",
    listedSource: "KOSDAQ listing 2021-10-28 (press reports of the first trading day); provider first bar is the same day.",
    reason:
      "rom&nd is the main line of its four brands (cosmetics ~95% of H1 2026 sales), a colour brand; &nd by rom&nd launched with Japan's Lawson convenience stores in 2023-03.",
  },
  {
    companyId: "manyo",
    basket: "new_wave",
    listedOn: "2023-06-08",
    listedSource: "KOSDAQ listing 2023-06-08 (press reports of the first trading day). The provider's first bar is 2023-06-12.",
    reason:
      "A single-category skincare owner whose route to market is Olive Young at home and export abroad (Japan moving from online to offline, US Costco and Ulta placements planned for 2024 — press, Asiae CORE 2024-04-24); its Amazon presence is not yet assessed.",
    caveat:
      "Controlled since 2025-04-30 by K-Beauty Holdings, a KL&Partners-led acquisition vehicle (51.82% at 2026-06-30); the seller, L&P Cosmetic, rolled into that vehicle and kept ~19% look-through at closing (its current share is not disclosed).",
  },

  // ── Legacy majors ────────────────────────────────────────────────────
  {
    companyId: "amorepacific",
    basket: "legacy",
    listedOn: "2006-06-29",
    listedSource: BEFORE_BASE,
    reason: "The operating company that owns Laneige, Sulwhasoo and COSRX (Holdings consolidates it, but only ~34% of its profit is attributable to Holdings).",
    caveat: "COSRX is consolidated only from 2024-05-01 (control 2024-04-30), so reported revenue growth across that date is partly inorganic — FY2024 carries an 8-month stub.",
  },
  {
    companyId: "lg-hnh",
    basket: "legacy",
    listedOn: "2001-04-25",
    listedSource: BEFORE_BASE,
    reason: "The second major (The History of Whoo, Su:m37, belif, The Face Shop). Kept by declaration although Beauty is one of its three divisions — see caveat.",
    caveat:
      "Beauty is one of three divisions beside Home Care & Daily Beauty (HDB) and Refreshment — 36.9% of FY2025 revenue, 49.1% of H1 2026 partly by re-segmentation — so this price is only partly a cosmetics read.",
  },

  // ── ODM/OEM ──────────────────────────────────────────────────────────
  {
    companyId: "cosmax",
    basket: "odm",
    listedOn: "2014-04-07",
    listedSource: BEFORE_BASE,
    reason:
      "Global #1 cosmetics ODM by ODM-segment revenue (its own filing's measure); its quarterly IR deck names Korean customers in a rotating list — Q2'26: medicube, Anua, Jung Saem Mool, Biodance.",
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
    reason:
      "Colour-cosmetics ODM; CLIO discloses it as its second-largest supplier (₩11.2bn, H1 2026) and its own filings name Amorepacific; links to rom&nd, 3CE and AMUSE are press-reported only.",
  },
  {
    companyId: "genic",
    basket: "odm",
    listedOn: "2011-08-03",
    listedSource: BEFORE_BASE,
    reason:
      "Hydrogel-mask ODM (OEM/ODM 88% of H1'26 sales); its filings list Biodance's Bio-Collagen Real Deep Mask among products of its hydrogel R&D, and the supply relationship itself is press-reported.",
    caveat:
      "Small cap and concentrated: one unnamed customer was 70% of H1'26 revenue. The Biodance link is not a disclosed contract, and Genic is not Biodance's sole supplier. Consolidated by Soulbrain Holdings (036830.KQ) since 2024-07-15.",
  },

  // ── Distributors ─────────────────────────────────────────────────────
  {
    companyId: "silicon2",
    basket: "distributor",
    listedOn: "2021-09-29",
    listedSource: "KOSDAQ listing 2021-09-29 (press reports of the first trading day). The provider's first bar is 2021-10-01.",
    reason:
      "Exports and distributes other companies' K-beauty brands — wholesale was 94.3% of H1 2026 revenue (it also runs StyleKorean); by the H1 2026 filing, EU 33.3% + UK 9.2% of revenue against US 18.0% + Canada 2.2%.",
    caveat: "One member: this line is Silicon2's own price, rebased — not a basket.",
  },
];

export type ExclusionRule = "not_krx" | "same_chain" | "diluted" | "unestablished" | "no_sub_basket";

export interface BasketExclusion {
  companyId: string;
  rule: ExclusionRule;
  /** For `same_chain`: the company that represents the chain. Recorded because
   *  several of these chains exist only in prose in the universe (a holdco
   *  with no `parent` edge), and the one-per-chain test must see them. */
  chainOf?: string;
  reason: string;
}

/** A stake the universe records, read from it so a reason cannot drift from the row. */
function universeStake(companyId: string, pick: (c: Company) => number | undefined): string {
  const pct = pick(KBEAUTY_COMPANIES.find((c) => c.id === companyId)!);
  if (pct === undefined) throw new Error(`equityBasket: no stake recorded for ${companyId}`);
  return `${pct}%`;
}
const NEOPHARM_STAKE = universeStake("neopharm", (c) => c.parent?.stakePct);
const PFD_STAKE_OF_VITZROSYS = universeStake("pfd", (c) => c.readThrough?.find((r) => r.companyId === "vitzrosys")?.stakePct);
const OLIVE_YOUNG_STAKE = universeStake("cj-olive-young", (c) => c.parent?.stakePct);

export const BASKET_EXCLUSIONS: BasketExclusion[] = [
  // Rule 1
  { companyId: "estee-lauder", rule: "not_krx", reason: "US-listed in USD, and Dr.Jart+ is a rounding error in Estée Lauder's P&L (universe)." },

  // Rule 2 — one ticker per parent chain
  { companyId: "amorepacific-holdings", rule: "same_chain", chainOf: "amorepacific", reason: "Holding company that consolidates Amorepacific Corp and directly owns Innisfree, Etude and espoir; one ticker per chain keeps the operating company, so those brands are outside the index." },
  { companyId: "cosmax-bti", rule: "same_chain", chainOf: "cosmax", reason: "Holding company above Cosmax 192820.KS, which is the member." },
  { companyId: "kolmar-holdings", rule: "same_chain", chainOf: "kolmar-korea", reason: "Holding company above Kolmar Korea 161890.KS (26.31% held), which is the member." },
  { companyId: "englewood-lab", rule: "same_chain", chainOf: "cosmecca", reason: "Consolidated by Cosmecca Korea since 2018-06-08 (now 66.67%), so it is already inside Cosmecca's results." },
  { companyId: "neopharm", rule: "same_chain", chainOf: "its-hanbul", reason: `Consolidated by It's Hanbul (${NEOPHARM_STAKE} of the shares outside treasury, de facto control since 2017-05-01); the chain is represented by It's Hanbul, itself excluded below.` },

  // Rule 3 — diluted
  { companyId: "hugel", rule: "diluted", reason: "A botulinum-toxin and filler company; Wellage is a small in-house cosmetics line." },
  { companyId: "pharma-research", rule: "diluted", reason: "A PDRN/PN medical-aesthetics company; the Rejuran cosmetics line is a fraction of the P&L (universe)." },
  { companyId: "dongkook", rule: "diluted", reason: "A pharmaceutical company whose cosmetics arm is now its largest business line but ~30% of consolidated revenue (universe, 1Q26), so a move there is ~0.3x at the group line." },
  { companyId: "cj-corp", rule: "diluted", reason: `A food, logistics and entertainment conglomerate whose beauty exposure is one unlisted retailer (CJ Olive Young, ${OLIVE_YOUNG_STAKE} of its issued shares).` },
  { companyId: "shinsegae-intl", rule: "diluted", reason: "Fashion plus cosmetics: cosmetics is 43.2% of H1 2026 continuing sales, but mostly imported luxury fragrance and makeup (Diptyque, Byredo, Hermès perfume) beside own lines such as VIDIVICI; AMUSE, the one K-beauty brand the universe maps, was ~9% of that line, ~4% of the company." },
  { companyId: "aekyung", rule: "diluted", reason: "Household and personal care (2080, Kerasys) sits beside cosmetics, and control changed hands in 2025-26 (universe)." },
  { companyId: "wonik", rule: "diluted", reason: "An industrial group; Cell Fusion C reaches it through a subsidiary, CMS Lab (universe)." },
  { companyId: "vitzrosys", rule: "diluted", reason: `A power-systems and IT company; its K-beauty link is an ${PFD_STAKE_OF_VITZROSYS} minority stake in PFD, carried at fair value rather than equity-accounted, plus APAC distribution rights.` },

  // Rule 4 — not established
  // The brand link is filing-read since 2026-11-21 (universe confidence: verified), so the old reason
  // ("secondary sources only") is gone. It stays out until the owner decides the basket rule: admitting it
  // changes the index from its base date, and its exposure is not yet settled.
  { companyId: "outin-futures", rule: "unestablished", reason: "Its H1 2026 report names NEOGEN DERMALOGY as an in-house brand, but it is also a cosmetics ODM, and how its revenue splits between its own brands and ODM work has not been read, so neither its exposure nor its sub-basket is settled. Revisit before admitting it." },
  { companyId: "seoulligare", rule: "unestablished", reason: "Consolidated beplain only from 2025-12-26 (85.94% look-through). Cosmetics was 85.6% of H1 2026 revenue, the rest toxin/filler distribution — but that is one half-year of post-deal results, and part of the cosmetics line is ODM (its Sihwa plant, running since 2025-04) rather than brand, so neither the exposure nor its sub-basket is settled. Revisit after FY2026 results." },

  // Rule 5 — no declared sub-basket
  { companyId: "its-hanbul", rule: "no_sub_basket", reason: "A China-era brand house (It's Skin) that consolidates NeoPharm, where the group's profit sits (universe); far below major scale — equal-weighted beside Amorepacific it would turn Legacy majors into a small-cap line." },
  { companyId: "able-cnc", rule: "no_sub_basket", reason: "A road-shop-era brand house (MISSHA, A'PIEU; IMM PE-controlled) whose core brands grew through its own brand-store (road-shop) chain — the opposite of the New-wave rule. On 2025-12-11 it resolved to close every own store and exit duty-free for export and overseas online (69.8% of H1 2026 separate sales exported); too recent to reclassify. Revisit after FY2026 results." },
  { companyId: "tonymoly", rule: "no_sub_basket", reason: "A road-shop-era brand house whose core brand grew through its own brand-store (road-shop) chain; it also owns an ODM subsidiary (Megacos) that makes SKUs for medicube and others, and its Daiso-channel brand BONCEPT has been in Japan's Welcia drugstores only since 2026-03 — so it fits neither New-wave nor the ODM rule cleanly." },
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
