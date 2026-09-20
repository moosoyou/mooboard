/**
 * K-beauty coverage universe — types.
 *
 * The map is COMPANY-centric (listed and unlisted alike) with brands nested
 * under the company that owns them, because that is how the sector actually
 * trades: a brand winning on a shelf is only actionable once you know whose
 * P&L it lands in — or that it lands in nobody's you can buy.
 *
 * Two disciplines are baked into the types rather than left to convention:
 *
 * 1. EFFECTIVE DATING. Ownership changes (Amorepacific stepping up in COSRX,
 *    Gudai acquiring TIRTIR). A brand's parent is a function of (brand, date),
 *    never a constant. Banked history must stay frozen against the owner that
 *    was true at the time, so eras carry `from`/`to` and are never edited.
 *
 * 2. HONEST TRADABILITY. Much of the Amazon K-beauty leaderboard is privately
 *    held. `Expression` makes "you cannot buy this" a first-class, rendered
 *    state — never an empty cell that reads like an absence of signal.
 */

/** How (or whether) a brand's momentum reaches something you can buy. */
export type Expression =
  /** Listed parent, consolidated — brand revenue lands in reported results. */
  | "direct"
  /** Listed parent but equity-method/minority, or a small slice of a diversified
   *  issuer — the read-through is real but attenuated. */
  | "diluted"
  /** Privately held. May still read through to a listed ODM/distributor. */
  | "none_private"
  /** Private but with a filed/announced IPO — worth watching for promotion. */
  | "ipo_pending"
  /** Parent could not be established. Never guess; render as unresolved. */
  | "unresolved";

/** Evidence strength. `unresolved` is a legitimate, useful answer. */
export type Confidence = "verified" | "likely" | "uncertain" | "unresolved";

export type Tier =
  | "brand_owner"
  | "odm_oem"
  | "distributor"
  | "retailer"
  | "packaging"
  | "conglomerate";

/** One ownership era for one brand. Eras are append-only. */
export interface BrandOwnership {
  /** Canonical English brand name — the join key to shelf/registration data. */
  brand: string;
  brandKo?: string;
  /** The KATAKANA trade name the brand is sold under in Japan. Japanese
   *  listings write a Korean brand as 【イニスフリー】 or ANUA(アヌア), so without
   *  this the Japanese ladder attributes almost nothing and Japan reads as a
   *  market K-beauty has not reached. Same discipline as every other alias:
   *  present only when a source established it, never transliterated by hand. */
  brandJa?: string;
  /** Alternate spellings seen in product titles and filings. Matching is exact
   *  against this set (case/space-normalized) — never fuzzy, because a fuzzy
   *  hit silently attributes revenue to the wrong ticker. */
  aliases?: string[];
  /** ISO date this era began; omitted = "since inception / before coverage". */
  from?: string;
  /** ISO date this era ended; omitted = current. */
  to?: string;
  /** Parent's economic stake, when it is not wholly owned. */
  stakePct?: number;
  /** Whether the brand consolidates into the parent's reported revenue.
   *  This is the difference between `direct` and `diluted` expression. */
  consolidated?: boolean;
  confidence: Confidence;
  source?: string;
  note?: string;
}

/** A listed company with some economic link to an unlisted brand — usually the
 *  only tradable expression private-brand momentum has. Three kinds, in
 *  descending directness, and they must never be presented as ownership:
 *   · equity_stake — a listed co holds shares in the brand's owner. Closest to
 *     ownership, but a minority equity-method stake contributes only its share
 *     of NET INCOME below the operating line, not revenue.
 *   · distributor  — resells the product; captures distribution margin and
 *     flows through the distributor's REVENUE line.
 *   · odm          — manufactures it; captures manufacturing margin, and is
 *     almost never exclusive. */
export interface ReadThrough {
  /** `Company.id` of the listed ODM / distributor / stakeholder. */
  companyId: string;
  relation: "odm" | "distributor" | "equity_stake";
  /** For equity_stake: the percentage held. */
  stakePct?: number;
  /** For equity_stake: true if consolidated, false if equity-method associate.
   *  An equity-method stake does NOT put the brand's revenue in the holder's
   *  top line — a distinction that decides how the exposure is modelled. */
  consolidated?: boolean;
  /** Free-text detail (dates, carrying value, materiality caveats). */
  note?: string;
  confidence: Confidence;
  /** Disclosed in IR/filings, or merely reported? Rumored links must not be
   *  presented with the same weight as disclosed ones. */
  disclosed: boolean;
  source?: string;
}

export interface Company {
  /** Stable slug; never reused if a company renames. */
  id: string;
  nameKo: string;
  nameEn: string;
  /** Yahoo-form ticker ("278470.KS" / "241710.KQ"). Absent = unlisted. */
  ticker?: string;
  listed: boolean;
  /** For unlisted names: "filed 2026-03" / "preparing" / "no known plan". */
  ipoStatus?: string;
  tier: Tier;
  brands: BrandOwnership[];
  readThrough?: ReadThrough[];
  confidence: Confidence;
  source?: string;
  /** Scale/exposure context, always with the year it refers to. */
  revenueNote?: string;
  /** Staleness gate: past this date the UI downgrades the confidence badge
   *  rather than continuing to show a `verified` chip on rotting data. */
  reviewBy?: string;
  /** Coverage priority — 1 = the user's core names, built/verified first. */
  tier1?: boolean;
}

/** Result of resolving a brand to something investable at a point in time. */
export interface BrandResolution {
  brand: string;
  company: Company;
  ownership: BrandOwnership;
  expression: Expression;
  /** Tickers carrying the exposure. Empty for a private brand with no
   *  read-through — which is a real answer, not a missing one. */
  tickers: string[];
  /** Weakest link across the company and ownership evidence. */
  confidence: Confidence;
  /** Populated when expression is `none_private`/`ipo_pending` and a listed
   *  ODM/distributor carries the brand. */
  readThrough?: ReadThrough[];
}
