import type {
  BrandOwnership,
  BrandResolution,
  Company,
  Confidence,
  Expression,
  ParentLink,
  ReadThrough,
} from "./types";

/**
 * The bridge: brand -> owning company -> tradable expression, at a point in time.
 *
 * Pure (no React, no I/O, injectable `asOf`) so every mapping is unit-testable.
 * Deliberately EXACT-MATCH only: a fuzzy brand match would silently attribute a
 * shelf move to the wrong ticker, which is worse than reporting nothing. An
 * unrecognized brand returns null and the UI says "parent not verified".
 */

/**
 * Normalize for matching: case, spaces, and the punctuation that varies wildly
 * across product titles (d'Alba / dAlba / d alba, ma:nyo / manyo).
 *
 * KATAKANA IS KEPT, like Hangul. Without it every Japanese trade name reduced
 * to the empty string and `buildIndex` silently dropped it — so the Japanese
 * keys the index claims to carry were not there at all. Worse, a mixed-script
 * name such as スム37 survived as the bare key "37", which any other brand
 * containing those digits could then collide with. Both were live before this
 * was widened; the assertion in `buildIndex` now refuses to register a key
 * that normalizes to nothing.
 */
export function normalizeBrand(s: string): string {
  return s
    .toLowerCase()
    .replace(/[’'`´]/g, "")
    .replace(/[^a-z0-9가-힣ァ-ヺー]+/g, "")
    .trim();
}

/**
 * Is a normalized key long enough to identify a brand?
 *
 * The floors mirror `attribution.ts` exactly, and for the same reasons: Hangul
 * is dense enough that 달바 or 후 is already specific, katakana needs three,
 * and a two-letter Latin stub like "vt" is a collision magnet. Keys below the
 * floor are not registered — before katakana was kept, every Japanese name
 * normalized to "" and was dropped silently, and スム37 survived as the bare
 * key "37", which any brand containing those digits could have collided with.
 */
const HANGUL = /[가-힣]/;
const KATAKANA = /[ァ-ヺ]/;
function indexable(key: string): boolean {
  const min = HANGUL.test(key) ? 2 : KATAKANA.test(key) ? 3 : 3;
  return key.length >= min;
}

const CONFIDENCE_RANK: Record<Confidence, number> = {
  verified: 3,
  likely: 2,
  uncertain: 1,
  unresolved: 0,
};

/** Weakest link wins — a verified company with an uncertain brand link is
 *  uncertain overall. */
export function weakestConfidence(...cs: Confidence[]): Confidence {
  return cs.reduce((a, b) => (CONFIDENCE_RANK[b] < CONFIDENCE_RANK[a] ? b : a), "verified");
}

/** Is `asOf` inside this ownership era? Open-ended on both sides. */
export function eraCovers(o: BrandOwnership, asOf: string): boolean {
  if (o.from && asOf < o.from) return false;
  if (o.to && asOf >= o.to) return false;
  return true;
}

/**
 * Does this era's owner hold the brand on this marketplace?
 *
 * No market = the question is about ownership, not about a shelf slot (the
 * Universe map, a profile, the distributor ranking), and the era answers it
 * whatever its territory. Those surfaces do not print the territory beside
 * the owner: it is in the brand's `note` (the map chip's hover text), in the
 * same filed words as `rights.territory`, and in Reference › About the data. A
 * shelf slot always has a market, and the matcher has already declined to
 * attribute one read outside the territory (`attribution.ts`) — this check is
 * the same rule at the second gate, so a caller that resolves a brand for a
 * slot by name alone still cannot land it on the wrong owner.
 */
export function rightsCover(o: BrandOwnership, market?: string): boolean {
  if (!o.rights || market == null) return true;
  return o.rights.markets.includes(market);
}

/**
 * Does this read-through apply to THIS brand on THIS date?
 *
 * A read-through is stored on the brand OWNER, so without a filter it fans out
 * to every brand that owner has: "Kolmar manufactures Relief Sun" silently
 * becomes "Kolmar manufactures Beauty of Joseon, TIRTIR, Round Lab and
 * Skinfood", and Kolmar's ticker lands on all four as an exposure nobody
 * disclosed. That is a mis-attribution, which this map treats as worse than no
 * attribution at all.
 *
 * Two deliberate asymmetries:
 *  · A row with NO `brands` really is company-wide, so it applies to every
 *    brand — the UI marks it "scope not disclosed" rather than implying a
 *    precision the disclosure does not have.
 *  · `skus` narrows the row below brand level but never below the brand it
 *    names, so it is not consulted here; the UI prints it so the reader can
 *    see that only one product is covered.
 */
export function readThroughCovers(rt: ReadThrough, brand: string, asOf: string): boolean {
  if (rt.from && asOf < rt.from) return false;
  if (rt.to && asOf >= rt.to) return false;
  if (!rt.brands?.length) return true;
  const want = normalizeBrand(brand);
  return rt.brands.some((b) => normalizeBrand(b) === want);
}

/** Is `asOf` inside this parent link's effective window? */
function parentCovers(p: ParentLink, asOf: string): boolean {
  if (p.from && asOf < p.from) return false;
  if (p.to && asOf >= p.to) return false;
  return true;
}

/**
 * Walk up the ownership chain to the first LISTED ancestor.
 *
 * Without this an unlisted owner resolved to zero tickers even when a listed
 * group consolidates it, while an unlisted owner with a 10% equity-method
 * associate resolved to one — the weaker relation surfaced and the stronger
 * one dropped. CJ Olive Young is the live case: CJ Corp 001040.KS holds ~51%
 * and consolidates it, so Bring Green's shelf move really does land in a
 * reported P&L, and the board was saying it landed in none.
 *
 * `consolidated` is AND-ed down the chain: one equity-method link anywhere
 * attenuates everything below it, because revenue stops flowing at that link
 * whatever the links beneath it look like.
 *
 * `ipoPending` reports an unlisted ancestor with a live filing, so a brand
 * whose group is about to list is a watch item rather than a flat "private".
 * The walk is depth-capped: a cycle in hand-maintained data must not hang the
 * board, and `buildIndex`'s callers cannot detect one.
 */
export function listedAncestor(
  index: UniverseIndex,
  company: Company,
  asOf: string,
):
  | { company: Company; consolidated: boolean; confidence: Confidence }
  | { ipoPending: Company; confidence: Confidence }
  | null {
  let cur = company;
  let consolidated = true;
  let ipoPending: Company | null = null;
  // The confidence AT THE MOMENT the pending ancestor was reached. Taken then
  // rather than at the end of the walk, because links traversed after it say
  // nothing about how well that filing is established.
  let pendingConfidence: Confidence = "verified";
  // The chain is only as good as its weakest link: a `verified` parent reached
  // through an `uncertain` one is uncertain, exactly as a verified company with
  // an uncertain brand era is. Tracked down the walk rather than read off the
  // first link, so a two-hop chain cannot launder a weak edge into a strong
  // answer.
  let confidence: Confidence = "verified";
  const seen = new Set<string>([company.id]);
  for (let hop = 0; hop < 8; hop++) {
    const link = cur.parent;
    if (!link || !parentCovers(link, asOf)) break;
    const up = index.byId.get(link.companyId);
    // A cycle in hand-maintained data must not hang the board, and no caller
    // can detect one — so the walk refuses to revisit a company it has seen.
    if (!up || seen.has(up.id)) break;
    seen.add(up.id);
    consolidated = consolidated && link.consolidated;
    confidence = weakestConfidence(confidence, link.confidence, up.confidence);
    if (up.listed && up.ticker) return { company: up, consolidated, confidence };
    if (!ipoPending && up.ipoState === "pending") {
      ipoPending = up;
      pendingConfidence = confidence;
    }
    cur = up;
  }
  return ipoPending ? { ipoPending, confidence: pendingConfidence } : null;
}

/** How a brand's momentum reaches something buyable. */
export function expressionOf(company: Company, o: BrandOwnership): Expression {
  if (company.confidence === "unresolved" || o.confidence === "unresolved") return "unresolved";
  if (!company.listed) {
    // A filed IPO is materially different from a permanently private owner — it
    // is a watch item, so it gets its own state. READ FROM THE DECLARED FIELD:
    // this used to sniff the free-text `ipoStatus` for "filed" / "preparing" /
    // "announced", which made a sentence written for a human reader decide a
    // rendered chip. "no announced IPO" rendered as pending; "own Japan listing
    // plan reported" rendered as no plan at all.
    return company.ipoState === "pending" ? "ipo_pending" : "none_private";
  }
  // Listed. Non-consolidated stakes (equity-method associates) do NOT put the
  // brand's revenue in the parent's top line — the read-through is attenuated.
  if (o.consolidated === false) return "diluted";
  if (o.stakePct != null && o.stakePct < 50 && o.consolidated !== true) return "diluted";
  return "direct";
}

export interface UniverseIndex {
  companies: Company[];
  /** normalized brand/alias -> list of (company, ownership) candidates. */
  byBrand: Map<string, { company: Company; ownership: BrandOwnership }[]>;
  byId: Map<string, Company>;
}

/** Build the lookup index once; resolution is then O(1) per brand. */
export function buildIndex(companies: Company[]): UniverseIndex {
  const byBrand = new Map<string, { company: Company; ownership: BrandOwnership }[]>();
  const byId = new Map<string, Company>();
  for (const company of companies) {
    byId.set(company.id, company);
    for (const ownership of company.brands) {
      // The Korean and Japanese names are first-class lookup keys, not
      // decoration: MFDS filings and Korean listings carry 달바 / 메디큐브, and
      // Amazon.co.jp carries ダルバ / メディキューブ, never the Latin form.
      const keys = [ownership.brand, ownership.brandKo, ownership.brandJa, ...(ownership.aliases ?? [])];
      for (const key of keys) {
        if (!key) continue;
        const k = normalizeBrand(key);
        // A key the normalizer reduced to nothing, or to a stub too short to
        // name anything, is not registered: it would either vanish silently or
        // become a collision magnet for every brand sharing those characters.
        if (!indexable(k)) continue;
        const list = byBrand.get(k) ?? [];
        list.push({ company, ownership });
        byBrand.set(k, list);
      }
    }
  }
  return { companies, byBrand, byId };
}

/**
 * Resolve a brand as of a date. Returns null when the brand is unknown OR when
 * no ownership era covers the date — both mean "we cannot say", and the caller
 * must render that rather than fall back to a current-day guess.
 *
 * `market` (a `MARKETS` code) is the marketplace a shelf slot was read on.
 * Given one, an era whose owner holds the brand only elsewhere does not
 * resolve (`rightsCover`): Physiogel on amazon.de is not LG H&H's.
 */
export function resolveBrand(
  index: UniverseIndex,
  brand: string,
  asOf: string,
  market?: string,
): BrandResolution | null {
  const candidates = index.byBrand.get(normalizeBrand(brand));
  if (!candidates?.length) return null;

  const inEra = candidates.filter((c) => eraCovers(c.ownership, asOf) && rightsCover(c.ownership, market));
  if (!inEra.length) return null;
  // Overlapping eras are a data error; prefer the best-evidenced one and let
  // the universe test suite catch the overlap rather than silently averaging.
  const best = inEra.sort(
    (a, b) => CONFIDENCE_RANK[b.ownership.confidence] - CONFIDENCE_RANK[a.ownership.confidence],
  )[0];

  const { company, ownership } = best;
  // An unlisted owner may still roll up into a listed group. That edge is
  // STRONGER than any read-through, so it is consulted first and, when it
  // exists, it — not an ODM contract — decides the expression.
  const up = company.listed ? null : listedAncestor(index, company, asOf);
  const via = up && "company" in up ? up : null;
  const expression: Expression = via
    ? via.consolidated
      ? "direct"
      : "diluted"
    : up && "ipoPending" in up && company.confidence !== "unresolved"
      ? "ipo_pending"
      : expressionOf(company, ownership);
  // Whose filing it is. An inherited pending state that cannot name its source
  // is the same drift `ipoState` was added to end.
  const pendingVia =
    expression === "ipo_pending" && up && "ipoPending" in up ? up.ipoPending : undefined;
  // Scoped to the brand being resolved and to the date — see
  // `readThroughCovers`. An empty result is `undefined`, not an empty array, so
  // "this owner has read-throughs but none reach this brand" renders the same
  // as "this owner has none": in both cases there is no disclosed path from
  // this brand to that ticker, which is the honest answer.
  const covering = (company.readThrough ?? []).filter((r) =>
    readThroughCovers(r, ownership.brand, asOf),
  );
  const readThrough = covering.length ? covering : undefined;

  // Tickers carrying the exposure. For a private owner the direct answer is
  // "none" — but a listed ODM/distributor may still carry it, so surface those
  // rather than pretending the brand is untradable in every sense.
  //
  // An `uncertain` read-through (press-asserted, not disclosed) is deliberately
  // EXCLUDED here: it still renders in the readThrough list with its weak
  // confidence, but it must not put a ticker in the primary field where it
  // would read as an established exposure.
  //
  // A SET, not a list: one listed company can carry the same brand twice
  // over — Silicon2 both holds an equity stake in heimish's owner and
  // distributes heimish, disclosed as two relations — and "which tickers
  // carry this exposure" must name 257720.KQ once, not once per relation.
  const tickers =
    company.listed && company.ticker
      ? [company.ticker]
      : via
        ? [via.company.ticker!]
        : [
          ...new Set(
            (readThrough ?? [])
              .filter((r) => r.confidence === "verified" || r.confidence === "likely")
              .map((r) => index.byId.get(r.companyId)?.ticker)
              .filter((t): t is string => !!t),
          ),
        ];

  return {
    brand: ownership.brand,
    company,
    ownership,
    expression,
    tickers,
    // An INHERITED state is only as good as the chain it came down. Reading
    // the owner's own confidence alone would present "Goodai is preparing to
    // list, therefore SKIN1004 is a promotion watch" at the strength of the
    // brand record, while the link that makes the claim true might be the weak
    // one.
    confidence: up
      ? weakestConfidence(company.confidence, ownership.confidence, up.confidence)
      : weakestConfidence(company.confidence, ownership.confidence),
    readThrough,
    via: via?.company,
    pendingVia,
  };
}

/**
 * The ticker a reader should actually look at for this brand, and — when that
 * ticker is NOT the brand's owner — the company it belongs to.
 *
 * Every shelf surface used to pick a ticker as `company.listed ? ticker :
 * undefined`. Once `resolveBrand` began walking the parent chain, a brand
 * owned by an unlisted company inside a listed group came back with
 * expression "direct" and no ticker, so the board painted a green DIRECT chip
 * — tradable — beside nothing to trade. CJ Olive Young's own brands are the
 * live case: BIOHEAL BOH charts, and 001040.KS is what carries it.
 *
 * Returning `via` alongside is the point: the ticker must never imply that the
 * brand's own owner is the listed entity.
 *
 * `market`, when the ticker is for a shelf slot: a resolution made by name
 * alone (no market) still carries the owner's territory, and a slot read
 * outside it gets no ticker — 051900.KS is never printed beside a European
 * Physiogel listing, whichever gate the caller came through.
 */
export function exposureOf(
  res: BrandResolution | null | undefined,
  market?: string,
): {
  ticker?: string;
  via?: Company;
} {
  if (!res) return {};
  if (!rightsCover(res.ownership, market)) return {};
  if (res.company.listed && res.company.ticker) return { ticker: res.company.ticker };
  if (res.via?.ticker) return { ticker: res.via.ticker, via: res.via };
  return {};
}

/** Every brand tracked as of a date, flattened — powers the Universe tab. */
export function allBrandsAsOf(index: UniverseIndex, asOf: string): BrandResolution[] {
  const out: BrandResolution[] = [];
  const seen = new Set<string>();
  for (const company of index.companies) {
    for (const ownership of company.brands) {
      if (!eraCovers(ownership, asOf)) continue;
      const key = `${company.id}|${normalizeBrand(ownership.brand)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const r = resolveBrand(index, ownership.brand, asOf);
      if (r && r.company.id === company.id) out.push(r);
    }
  }
  return out.sort((a, b) => a.brand.localeCompare(b.brand));
}

/** Map rows past their `reviewBy` date — the UI downgrades their badge and the
 *  integrity strip counts them, so a stale `verified` chip can't persist. */
export function staleCompanies(companies: Company[], today: string): Company[] {
  return companies.filter((c) => c.reviewBy && c.reviewBy < today);
}
