/**
 * Unmapped SKUs — the review queue for brands the universe map does not know.
 *
 * THE GAP THIS CLOSES. The collector banks all 100 ranks per marketplace
 * regardless of brand, but attribution only recognises what `universe.ts`
 * contains. So a K-beauty brand that breaks into a Top 100 while absent from the
 * map is banked and then rendered as nothing — the board looks complete and is
 * quietly missing a name. Nothing in the pipeline could ever tell you that.
 *
 * WHY A QUEUE AND NOT AN AUTO-ADD. Guessing that an unrecognised title belongs
 * to a Korean brand is precisely the fuzzy inference `attribution.ts` exists to
 * refuse — the same reasoning that once read "Hera" out of MEDI-THERA-PY. A
 * wrong auto-add inflates a company's slot count silently and corrupts the
 * roll-up everything else rests on; an unreviewed candidate just sits in a list
 * until a human looks at it. So this module ranks and explains. It never
 * decides.
 *
 * SIGNALS ARE WEIGHTED, NOT BOOLEAN, and the split is load-bearing. Measured on
 * a live capture, ingredient markers alone surfaced La Roche-Posay Cicaplast
 * (centella) and an own-label vitamin-C serum next to a genuine miss — Erborian,
 * Korean-founded, sitting at FR #21 and ES #27 with no map entry. An ingredient
 * is a hint; Hangul or the word "Korea" is evidence. Scoring them the same would
 * bury the real find under cosmetics-industry vocabulary.
 *
 * EVERYTHING IS DECIDED PER ASIN, ACROSS ALL ITS LOCALES — never per slot. The
 * same product carries a different title in every marketplace, and only some of
 * them say "coreano"/"coréen". Judging each slot independently made the outcome
 * depend on which locale the database happened to return first: a SKU could be
 * filtered out as known in Spanish while entering the queue unrecognised in
 * German, and a strong signal present in one locale could be lost entirely.
 * Both Centellian 24 and Mizon were found by their SPANISH titles alone, so this
 * is not hypothetical.
 */

export interface CandidateSlot {
  asin: string;
  marketplace: string;
  date: string;
  rank: number;
  title?: string;
  image?: string;
}

export interface Candidate {
  asin: string;
  /** The title actually shown — the locale whose wording carries the evidence. */
  title: string;
  /** Marketplace `title` came from. The product link uses THIS, not bestMarket,
   *  so the words on screen and the page behind them can never disagree. */
  titleMarket: string;
  image?: string;
  /** Every marketplace this ASIN charted in, over the scanned window. */
  markets: string[];
  /** Best (lowest) rank reached anywhere in the window, and where. */
  bestRank: number;
  bestMarket: string;
  /** Distinct capture dates seen — persistence, not a one-day blip. */
  days: number;
  /** Total (marketplace, date) sightings. */
  sightings: number;
  /** Evidence it is Korean, unioned across every locale's title. */
  strong: string[];
  /** Formulation/format hints common in K-beauty but not exclusive to it. */
  weak: string[];
  /** 2 = evidence it is Korean · 1 = formulation hint only · 0 = no signal.
   *  Sorting is tiered on this BEFORE score, because rank must never promote a
   *  signal-free title above a signalled one: a #1-ranked Maybelline is not a
   *  more promising candidate than a #64 Korean brand, and a flat weighted sum
   *  would rank it that way. */
  tier: 0 | 1 | 2;
  score: number;
}

export interface CandidateReport {
  candidates: Candidate[];
  /** SLOT counts — one per (marketplace, date) sighting. */
  scannedSlots: number;
  /** Slots with no product detail. Amazon renders ~60 of 100, so these cannot be
   *  judged at all; reported so the queue reads as a lower bound. */
  bareSlots: number;
  /** SKU counts — distinct ASINs. `candidates`, `signalled` and `unmappedSkus`
   *  all use this unit, so the panel can state a ratio without mixing units:
   *  an ASIN charting in five marketplaces for six days is ONE unmapped SKU,
   *  not thirty. */
  knownSkus: number;
  unmappedSkus: number;
  /** Unmapped SKUs carrying at least a formulation hint (tier ≥ 1). The rest are
   *  almost all legitimately non-Korean — the browse node is all of Beauty — so
   *  this is the number worth a human's attention. */
  signalled: number;
  /** Capture dates covered by the scan, newest first. */
  dates: string[];
  /** Candidates that existed beyond the returned limit. */
  truncated: number;
}

/**
 * Word-boundary matcher with UNICODE boundaries.
 *
 * `\b` is ASCII-only, so an accented letter counts as a non-word character and
 * opens a false boundary mid-word: `/\bcorée\w*\b/` matches inside the French
 * "décorée" (dé·corée), flagging a decorated candle as evidence of Korea.
 * Verified — it is the exact failure this helper exists to prevent.
 */
function word(...alternatives: string[]): RegExp {
  return new RegExp(`(?<!\\p{L})(?:${alternatives.join("|")})(?!\\p{L})`, "iu");
}

/** Evidence the product is Korean. Worth an order of magnitude more than a
 *  formulation hint, so a genuine find cannot be buried under ingredient noise. */
const STRONG: { label: string; re: RegExp }[] = [
  { label: "Hangul", re: /[가-힣]/u },
  // "Korea/Korean" across the five collected locales, INCLUDING the inflected
  // forms titles actually use: koreanisch(e), coréen(ne), coreano/coreana.
  { label: "Korea", re: word("korea\\p{L}*", "cor[eé]a\\p{L}*", "cor[eé]e\\p{L}*") },
  { label: "K-beauty", re: /\bk[-\s]?beauty\b/iu },
  { label: "Seoul", re: word("s[eé]oul") },
];

/** Hints, not evidence. Common in K-beauty formulations and product formats but
 *  routinely used by Western brands too — these only break ties. */
const WEAK: { label: string; re: RegExp }[] = [
  { label: "centella/cica", re: word("centella", "cica", "asi[áa]tica", "asiatica") },
  { label: "snail mucin", re: /snail mucin|bave d['’]escargot|schneckenschleim|baba de caracol/iu },
  { label: "PDRN", re: word("pdrn", "polydeoxyribonucleotide") },
  { label: "ginseng", re: word("ginseng") },
  { label: "propolis", re: word("propolis") },
  { label: "mugwort", re: word("mugwort", "artemisia", "wermut") },
  { label: "heartleaf", re: word("heartleaf", "houttuynia") },
  { label: "ampoule", re: word("ampoule", "ampolla", "ampulle") },
  { label: "cushion", re: /\bcushion\b.{0,20}(foundation|compact)/iu },
  { label: "sheet mask", re: /sheet mask|masque en tissu|tuchmaske|mascarilla facial/iu },
  { label: "essence/toner", re: /\bessence toner\b|\btoner pads?\b|\bt[óo]nico\b/iu },
];

/** A strong signal outweighs every weak one combined, by construction. */
const STRONG_WEIGHT = 100;
const WEAK_WEIGHT = 8;
/** How much a good rank is worth: #1 ≈ 40 points, #100 ≈ 0. It orders SKUs
 *  within a tier; the tier sort stops it from ever crossing tiers. */
const RANK_WEIGHT = 0.4;
const MARKET_WEIGHT = 10;
const DAY_WEIGHT = 6;

function scan(title: string, set: { label: string; re: RegExp }[]): string[] {
  return set.filter((s) => s.re.test(title)).map((s) => s.label);
}

/**
 * "Korean-INSPIRED" is a claim that the product is NOT Korean.
 *
 * Western brands increasingly market K-beauty positioning, and their titles trip
 * the Korea signal on wording that explicitly disclaims origin. Observed on a
 * live 7-day window, all in the top tier alongside genuine finds:
 *   "L'Oreal Paris Glass Skin … | Korean Skincare Inspired"
 *   "L'Oréal Paris Revitalift … Inspiré de la science coréenne"
 * against real origin claims that must stay strong:
 *   "Erborian … Cosmétique Coréen"      (Korean cosmetics)
 *   "CENTELLIAN 24 … cuidado de la piel coreano"
 *
 * `inspir*` covers the inflected forms across all five collected locales
 * (inspired / inspiré / inspirado / inspiriert). A qualified match is DEMOTED to
 * a hint rather than dropped — the product does reference Korea, so it stays
 * reviewable; it just stops crowding out the genuine finds.
 *
 * Proximity is a proxy for grammatical attachment, and a coarse one. A title
 * that packs an origin claim and an "inspired" mention within QUALIFIER_WINDOW
 * of each other is demoted even though the origin claim is real. That bias is
 * deliberate: a demoted candidate still sits in the queue for a human, whereas a
 * promoted one displaces a genuine find from the top tier.
 */
const KOREA_QUALIFIER = /inspir\w*/i;
/** How close the qualifier must sit to the match to be read as qualifying it. */
const QUALIFIER_WINDOW = 40;

export function koreaIsOriginClaim(title: string): boolean {
  const re = /(?<!\p{L})(?:korea|cor[eé]a|cor[eé]e)\p{L}*/giu;
  let m: RegExpExecArray | null;
  let sawAny = false;
  while ((m = re.exec(title))) {
    sawAny = true;
    const from = Math.max(0, m.index - QUALIFIER_WINDOW);
    const to = Math.min(title.length, m.index + m[0].length + QUALIFIER_WINDOW);
    // One unqualified mention is enough: "Korean-inspired … made in Korea" is
    // still an origin claim.
    if (!KOREA_QUALIFIER.test(title.slice(from, to))) return true;
  }
  return !sawAny;
}

/** Signals for one title, with the origin-vs-positioning distinction applied. */
function scanSignals(title: string): { strong: string[]; weak: string[] } {
  const strong = scan(title, STRONG);
  const weak = scan(title, WEAK);
  const i = strong.indexOf("Korea");
  if (i >= 0 && !koreaIsOriginClaim(title)) {
    strong.splice(i, 1);
    weak.push("Korea (inspired-by)");
  }
  return { strong, weak };
}

export function tierOf(strong: string[], weak: string[]): 0 | 1 | 2 {
  if (strong.length > 0) return 2;
  if (weak.length > 0) return 1;
  return 0;
}

export function scoreCandidate(c: Omit<Candidate, "score" | "tier">): number {
  return (
    c.strong.length * STRONG_WEIGHT +
    c.weak.length * WEAK_WEIGHT +
    (101 - c.bestRank) * RANK_WEIGHT +
    (c.markets.length - 1) * MARKET_WEIGHT +
    (c.days - 1) * DAY_WEIGHT
  );
}

interface Grouped {
  asin: string;
  /** One title per marketplace — the same product is worded differently in each. */
  titles: Map<string, string>;
  image?: string;
  markets: Set<string>;
  dates: Set<string>;
  sightings: number;
  titledSlots: number;
  bestRank: number;
  bestMarket: string;
}

/**
 * Rank every unrecognised SKU in a window of captures.
 *
 * `isKnownBrand` is injected rather than imported so the rule "a candidate is a
 * SKU that does NOT resolve to a mapped brand in ANY of its locales" is stated
 * once, here, and can be tested without standing up an alias table.
 *
 * Slots are grouped by ASIN — Amazon's own key — so the same product charting in
 * DE and FR is one candidate across two markets, never two rows. No attempt is
 * made to infer a brand name from the title; that is the guess this whole module
 * exists to avoid.
 */
export function rankCandidates(
  slots: CandidateSlot[],
  isKnownBrand: (title: string) => boolean,
  limit = 60,
): CandidateReport {
  const dates = [...new Set(slots.map((s) => s.date))].sort().reverse();

  let bareSlots = 0;
  let scannedSlots = 0;
  const byAsin = new Map<string, Grouped>();

  for (const s of slots) {
    if (!s.title) {
      bareSlots += 1;
      continue;
    }
    scannedSlots += 1;
    let e = byAsin.get(s.asin);
    if (!e) {
      e = {
        asin: s.asin,
        titles: new Map(),
        markets: new Set(),
        dates: new Set(),
        sightings: 0,
        titledSlots: 0,
        bestRank: s.rank,
        bestMarket: s.marketplace,
      };
      byAsin.set(s.asin, e);
    }
    // First title wins PER MARKETPLACE; every marketplace is kept, because the
    // evidence may live in only one of them.
    if (!e.titles.has(s.marketplace)) e.titles.set(s.marketplace, s.title);
    e.markets.add(s.marketplace);
    e.dates.add(s.date);
    e.sightings += 1;
    e.titledSlots += 1;
    // Keep an image if any sighting had one — detail is rendered for only some
    // slots, so the first sighting is not reliably the richest.
    if (!e.image && s.image) e.image = s.image;
    if (s.rank < e.bestRank) {
      e.bestRank = s.rank;
      e.bestMarket = s.marketplace;
    }
  }

  let knownSkus = 0;
  const all: Candidate[] = [];

  for (const e of byAsin.values()) {
    const titles = [...e.titles.entries()];
    // Known in ANY locale means known, full stop. Judging locales separately let
    // one ASIN be both filtered and queued in the same run.
    if (titles.some(([, t]) => isKnownBrand(t))) {
      knownSkus += 1;
      continue;
    }

    // Signals are the UNION across locales, and the displayed title is the one
    // that actually carries them — so the chips on a row are always readable in
    // the words next to them.
    const perLocale = titles.map(([market, title]) => ({
      market,
      title,
      ...scanSignals(title),
    }));
    const strong = [...new Set(perLocale.flatMap((p) => p.strong))];
    const weak = [...new Set(perLocale.flatMap((p) => p.weak))];

    const pick =
      [...perLocale].sort(
        (a, b) =>
          b.strong.length - a.strong.length ||
          b.weak.length - a.weak.length ||
          // Tie-break to the best-ranked marketplace, then alphabetically, so
          // the choice is deterministic and not dependent on row order.
          (a.market === e.bestMarket ? -1 : b.market === e.bestMarket ? 1 : 0) ||
          a.market.localeCompare(b.market),
      )[0] ?? perLocale[0];

    const base = {
      asin: e.asin,
      title: pick.title,
      titleMarket: pick.market,
      image: e.image,
      markets: [...e.markets].sort(),
      bestRank: e.bestRank,
      bestMarket: e.bestMarket,
      days: e.dates.size,
      sightings: e.sightings,
      strong,
      weak,
    };
    all.push({ ...base, tier: tierOf(strong, weak), score: scoreCandidate(base) });
  }

  // Tier first — see the `tier` field for why rank must not cross tiers.
  all.sort(
    (a, b) =>
      b.tier - a.tier ||
      b.score - a.score ||
      a.bestRank - b.bestRank ||
      a.asin.localeCompare(b.asin),
  );

  return {
    candidates: all.slice(0, limit),
    scannedSlots,
    bareSlots,
    knownSkus,
    unmappedSkus: all.length,
    signalled: all.filter((c) => c.tier >= 1).length,
    dates,
    truncated: Math.max(0, all.length - limit),
  };
}
