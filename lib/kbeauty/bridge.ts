import type {
  BrandOwnership,
  BrandResolution,
  Company,
  Confidence,
  Expression,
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

/** How a brand's momentum reaches something buyable. */
export function expressionOf(company: Company, o: BrandOwnership): Expression {
  if (company.confidence === "unresolved" || o.confidence === "unresolved") return "unresolved";
  if (!company.listed) {
    // A filed/announced IPO is materially different from a permanently private
    // owner — it is a watch item, so it gets its own state.
    const ipo = (company.ipoStatus ?? "").toLowerCase();
    const pending = ipo.includes("filed") || ipo.includes("preparing") || ipo.includes("announced");
    return pending ? "ipo_pending" : "none_private";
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
 */
export function resolveBrand(
  index: UniverseIndex,
  brand: string,
  asOf: string,
): BrandResolution | null {
  const candidates = index.byBrand.get(normalizeBrand(brand));
  if (!candidates?.length) return null;

  const inEra = candidates.filter((c) => eraCovers(c.ownership, asOf));
  if (!inEra.length) return null;
  // Overlapping eras are a data error; prefer the best-evidenced one and let
  // the universe test suite catch the overlap rather than silently averaging.
  const best = inEra.sort(
    (a, b) => CONFIDENCE_RANK[b.ownership.confidence] - CONFIDENCE_RANK[a.ownership.confidence],
  )[0];

  const { company, ownership } = best;
  const expression = expressionOf(company, ownership);
  const readThrough = company.readThrough?.length ? company.readThrough : undefined;

  // Tickers carrying the exposure. For a private owner the direct answer is
  // "none" — but a listed ODM/distributor may still carry it, so surface those
  // rather than pretending the brand is untradable in every sense.
  //
  // An `uncertain` read-through (press-asserted, not disclosed) is deliberately
  // EXCLUDED here: it still renders in the readThrough list with its weak
  // confidence, but it must not put a ticker in the primary field where it
  // would read as an established exposure.
  const tickers =
    company.listed && company.ticker
      ? [company.ticker]
      : (readThrough ?? [])
          .filter((r) => r.confidence === "verified" || r.confidence === "likely")
          .map((r) => index.byId.get(r.companyId)?.ticker)
          .filter((t): t is string => !!t);

  return {
    brand: ownership.brand,
    company,
    ownership,
    expression,
    tickers,
    confidence: weakestConfidence(company.confidence, ownership.confidence),
    readThrough,
  };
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
