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
  /**
   * Names on this brand that are REAL but must never be used as a matching key.
   *
   * The length floors in `attribution.ts` catch the short generic cases — "VT"
   * is two characters, ヘラ is two katakana — but they cannot catch a name that
   * is long enough and still collides. Aekyung's cushion line is called LUNA,
   * which is also FOREO's flagship device: without this, every "FOREO LUNA 4
   * Facial Cleansing Brush" on the ladder was credited to 018250.KS.
   *
   * The name stays in the record because the OWNERSHIP FACT is true and a
   * reader deserves to see it. Only the matcher is denied it — which costs the
   * brand its attribution, and that is the trade this map always makes: a
   * mis-attribution is worse than no attribution.
   */
  neverMatch?: string[];
  /**
   * Where this owner holds the brand, when the rights are split by territory.
   * Omitted = everywhere, which is true of almost every brand in the map.
   *
   * A brand name is not always one owner's. LG H&H bought Physiogel from GSK
   * for Asia-Pacific and North America only; the same name on amazon.de is Klinge
   * Pharma's product and on amazon.es Aristo Pharma's. Without this, every
   * European Physiogel listing would be a K-brand slot credited to 051900.KS.
   *
   * Outside `markets` the listing is not this owner's brand at all — so the
   * matcher does not attribute it (it is not a K-brand slot), and
   * `resolveBrand` given that market finds no owner.
   */
  rights?: BrandRights;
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

/** An owner's territory for a brand whose rights are split between companies. */
export interface BrandRights {
  /**
   * The marketplaces the board reads (`MARKETS` codes) that fall inside the
   * owner's territory. LISTED ONE BY ONE, never derived from `territory`: a
   * marketplace added later stays outside until someone has read the deal for
   * it. "Asia" does not settle whether Australia is in, and a guess there is a
   * mis-attribution.
   */
  markets: readonly string[];
  /**
   * The territory in the deal's own words, as the owner filed it — ONE
   * wording, used everywhere the board states it: Reference › About the data
   * prints it, and the brand's `note` (the map chip's hover text) repeats it
   * verbatim (universe.test.ts holds the two together).
   */
  territory: string;
  /** Who holds the brand outside the territory, as far as sources establish. */
  elsewhere?: string;
  source: string;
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
  /**
   * The owner's brands this relation is actually DISCLOSED for.
   *
   * A read-through hangs off the brand OWNER, so without this it fans out to
   * every brand that owner has: "Kolmar makes Relief Sun" became "Kolmar makes
   * Beauty of Joseon, TIRTIR, Round Lab and Skinfood". Omit it only when the
   * disclosure really is company-wide — a row with no `brands` must render as a
   * company-level chip with no per-brand rows and no numbers.
   */
  brands?: string[];
  /** Named products the relation is disclosed for, when it is narrower still. */
  skus?: string[];
  /** Where the disclosure appears — an IR deck, a filing, with its date. */
  disclosedIn?: string;
  /** ISO dates bounding the relation. A stake that was cut, or an ODM contract
   *  that ended, is a fact about a PERIOD; banked history must keep reading the
   *  relation that was true at the time. */
  from?: string;
  to?: string;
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

/**
 * A company's parent, when one company's results roll into another's.
 *
 * This is the OPCO→HOLDCO and subsidiary→group edge, and without it those
 * chains live only in prose: a reader looking at Amorepacific Holdings would
 * silently miss COSRX, and Craver's economics would read as Goodai's. Kept
 * separate from `ReadThrough`, which is the weaker "related but not owned"
 * relation.
 */
export interface ParentLink {
  companyId: string;
  /** Direct holding in the child, as a percentage. */
  stakePct?: number;
  /** Whether the child consolidates into the parent's reported revenue. A
   *  consolidated 38% parent reports 100% of the child's top line and only its
   *  share of net income — the distinction that decides how it is modelled. */
  consolidated: boolean;
  /** Economic interest after intermediate holdings, when it differs from
   *  `stakePct` (Craver reaches Goodai through TM Beauty). */
  lookThroughPct?: number;
  from?: string;
  to?: string;
  confidence: Confidence;
  source?: string;
  note?: string;
}

/**
 * How much of this company's business runs through Amazon — DECLARED by a
 * human, never inferred from a slot count.
 *
 * Absence on the ladder is otherwise ambiguous: a company with no slots may be
 * losing, or may sell through Olive Young, duty-free and China and never touch
 * Amazon at all. Measured over 57 banked days, 80 of 97 mapped brands never
 * charted once, so this field is what stops that reading as weakness.
 */
export type ChannelMateriality = "material" | "minor" | "not_applicable" | "unassessed";

/**
 * Whether a private company is on a path to becoming buyable — DECLARED,
 * because the alternative was keyword-sniffing the free-text `ipoStatus` next
 * to it, and that field is prose written for a human reader.
 *
 * The sniff failed in both directions, live, on this map. "PE-owned — no
 * announced IPO" contains "announced" and rendered Purito as a pending
 * listing. Craver's "own Japan listing plan reported 2026-04" contains none of
 * the keywords and collapsed to the same flat state as a company that has
 * explicitly declined to list — erasing the one distinction on this board that
 * changes what a reader does next.
 *
 *  · none      — no known plan. A sale process is not an IPO and belongs here.
 *  · exploring — a listing is reported or being weighed, nothing filed.
 *  · pending   — formally preparing or filed, with a mandate behind it.
 *  · blocked   — a route exists but is shut: taken private, on hold, or barred
 *                by a rule. Distinct from `none`, which never started.
 */
export type IpoState = "none" | "exploring" | "pending" | "blocked";

export interface Company {
  /** Stable slug; never reused if a company renames. */
  id: string;
  nameKo: string;
  nameEn: string;
  /** Yahoo-form ticker ("278470.KS" / "241710.KQ"). Absent = unlisted. */
  ticker?: string;
  listed: boolean;
  /** For unlisted names: "filed 2026-03" / "preparing" / "no known plan".
   *  PROSE FOR A HUMAN. Nothing renders off this string — see `ipoState`. */
  ipoStatus?: string;
  /** The machine-readable listing state. Required on every unlisted company
   *  the map can actually name; the synthetic unresolved bucket has none
   *  because it is not a company. */
  ipoState?: IpoState;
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
  /** The company this one's results roll into, when it has one. */
  parent?: ParentLink;
  /** How much of this company's business runs through Amazon. Declared, not inferred;
   *  `unassessed` is the honest default for a name nobody has judged yet. */
  channelMateriality?: ChannelMateriality;
  /** Why that materiality was assigned — the sentence a reader needs to trust
   *  it, since the field is a human judgement rather than a measurement. */
  channelNote?: string;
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
  /** The listed ANCESTOR whose ticker carries this brand, when the brand's own
   *  owner is unlisted but rolls up into a listed group. Rendered explicitly so
   *  a ticker never implies that the owner itself is the listed entity. */
  via?: Company;
  /** The UNLISTED ancestor whose filing makes this brand `ipo_pending`, when
   *  the brand's own owner has no filing of its own. Without it the board
   *  labels a company with its parent's listing state and offers no way to say
   *  so: SKIN1004 read IPO PENDING while Craver, its owner, correctly read
   *  "listing reported" one tab away. */
  pendingVia?: Company;
}
