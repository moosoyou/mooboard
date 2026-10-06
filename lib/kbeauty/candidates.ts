import { ROOT_NODE_KEY } from "./nodes";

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
 *
 * AND ACROSS EVERY BOARD LADDER. The queue reads each broad ladder the board
 * shows (NODES), not just the root one. A sub-node is where an unmapped
 * K-beauty brand is most likely to surface first — the facial skin care ladder
 * carries roughly twice the Korean density of all-of-Beauty — so a queue blind
 * to it would go on looking complete while missing exactly the names it exists
 * to catch. Ranks are kept per node and never compared across them. The
 * category lists (nodes.ts CATEGORY_LISTS) are collected but not read here
 * until they reach the board: their first week of brand matches is reviewed on
 * its own.
 */

export interface CandidateSlot {
  asin: string;
  marketplace: string;
  /** Browse node the slot was read from. Ranks are NOT comparable across
   *  nodes — #5 in a category ladder is not #5 in all of Beauty. */
  node: string;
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
  /** Every browse node it charted in. */
  nodes: string[];
  /** Best (lowest) rank reached in the window, and where — WITHIN one node,
   *  named by `bestNode`. The root node wins when the SKU charts there at all,
   *  so a category ladder's easier ranks can never flatter a candidate above a
   *  Top-100 one; a sub-node-only SKU is ranked in its own node and says so. */
  bestRank: number;
  bestMarket: string;
  bestNode: string;
  /** Distinct capture dates seen — persistence, not a one-day blip. */
  days: number;
  /** Distinct (marketplace, date) sightings. A SKU on both ladders on the same
   *  day in one market is ONE sighting of the product, not two. */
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
  /** Browse nodes the scan covered, so the panel can never imply it looked at
   *  a ladder it did not read. */
  nodes: string[];
  /** Capture dates each node actually contributed. A ladder that banked one
   *  day of a thirty-day window is NOT the same coverage as one that banked
   *  all thirty, and naming both as "scanned" would imply it was. */
  nodeDays: Record<string, number>;
  /** SLOT counts — one per (marketplace, node, date) sighting. */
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
  // "Korea/Korean" across the collected locales, INCLUDING the inflected
  // forms titles actually use: koreanisch(e), coréen(ne), coreano/coreana.
  { label: "Korea", re: word("korea\\p{L}*", "cor[eé]a\\p{L}*", "cor[eé]e\\p{L}*") },
  // Japanese needs no word boundary: 韓国 ("Korea") is two kanji that do not
  // occur inside unrelated words, and Japanese is written without spaces, so a
  // boundary rule would simply never fire. 韓国コスメ is the standard retail
  // phrase for the category.
  { label: "Korea (JP)", re: /韓国/u },
  { label: "K-beauty", re: /\bk[-\s]?beauty\b/iu },
  // ソウル cannot go through `word()`: those lookarounds require a non-letter
  // on each side, and every character adjacent to a katakana run in Japanese
  // is itself a letter, so the boundary could never hold. Like 韓国 it is
  // specific enough to stand without one.
  { label: "Seoul", re: /(?<!\p{L})s[eé]oul(?!\p{L})|ソウル/iu },
];

/** Hints, not evidence. Common in K-beauty formulations and product formats but
 *  routinely used by Western brands too — these only break ties. */
const WEAK: { label: string; re: RegExp }[] = [
  // Japanese forms sit alongside the Latin ones: the signal is the same
  // formulation vocabulary, written in the market's own script.
  // ツボクサ only, never bare シカ: katakana compounds run together, so シカ is a
  // substring of ブラシカバー (brush cover) and would put a "centella" chip on
  // one. Japanese listings write the ingredient as CICA in Latin anyway, which
  // the Latin alternative already catches.
  { label: "centella/cica", re: /(?<!\p{L})(?:centella|cica|asi[áa]tica|asiatica)(?!\p{L})|ツボクサ/iu },
  { label: "snail mucin", re: /snail mucin|bave d['’]escargot|schneckenschleim|baba de caracol|カタツムリ|スネイル/iu },
  { label: "PDRN", re: /(?<!\p{L})(?:pdrn|polydeoxyribonucleotide)(?!\p{L})|ポリヌクレオチド/iu },
  { label: "ginseng", re: /(?<!\p{L})ginseng(?!\p{L})|高麗人参|紅参/iu },
  { label: "propolis", re: /(?<!\p{L})propolis(?!\p{L})|プロポリス/iu },
  { label: "mugwort", re: /(?<!\p{L})(?:mugwort|artemisia|wermut)(?!\p{L})|ヨモギ/iu },
  { label: "heartleaf", re: /(?<!\p{L})(?:heartleaf|houttuynia)(?!\p{L})|ドクダミ/iu },
  { label: "ampoule", re: /(?<!\p{L})(?:ampoule|ampolla|ampulle)(?!\p{L})|アンプル/iu },
  { label: "cushion", re: /\bcushion\b.{0,20}(foundation|compact)|クッションファンデ/iu },
  // シートマスク is the K-beauty format term; フェイスマスク is the generic Japanese
  // word every domestic mask brand uses, so it would signal on its own market.
  { label: "sheet mask", re: /sheet mask|masque en tissu|tuchmaske|mascarilla facial|シートマスク/iu },
  // Likewise 拭き取り化粧水 ("wipe-off toner") is generic Japanese; トナーパッド is the
  // Korean format.
  { label: "essence/toner", re: /\bessence toner\b|\btoner pads?\b|\bt[óo]nico\b|トナーパッド/iu },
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
/**
 * Japanese does the same thing with a suffix rather than a word: 韓国風 and
 * 韓国っぽい are "Korean-STYLE", a claim that the product is NOT Korean, while
 * 韓国コスメ and 韓国製 are origin claims. インスパイア is the loanword.
 *
 * The suffix attaches to the end of the noun PHRASE, not to 韓国 itself —
 * 韓国コスメ風 and 韓国スキンケア系 are both style claims — so a short run of
 * Japanese is allowed between the two rather than anchoring them together.
 */
const KOREA_QUALIFIER_JA = /^[ぁ-んァ-ヺー一-龥]{0,8}(?:風|っぽ|系|テイスト)|インスパイア/u;

export function koreaIsOriginClaim(title: string): boolean {
  const re = /(?<!\p{L})(?:korea|cor[eé]a|cor[eé]e)\p{L}*|韓国/giu;
  let m: RegExpExecArray | null;
  let sawAny = false;
  while ((m = re.exec(title))) {
    sawAny = true;
    const after = title.slice(m.index + m[0].length, m.index + m[0].length + QUALIFIER_WINDOW);
    const from = Math.max(0, m.index - QUALIFIER_WINDOW);
    const to = Math.min(title.length, m.index + m[0].length + QUALIFIER_WINDOW);
    // BOTH qualifier sets are tried on every match, never one or the other:
    // Japanese listings mix scripts freely, so a "Korean-inspired" disclaimer
    // can sit in Latin beside a 韓国 mention and vice versa.
    const qualified = KOREA_QUALIFIER.test(title.slice(from, to)) || KOREA_QUALIFIER_JA.test(after);
    // One unqualified mention is enough: "Korean-inspired … made in Korea" is
    // still an origin claim.
    if (!qualified) return true;
  }
  return !sawAny;
}

/** Signals for one title, with the origin-vs-positioning distinction applied. */
function scanSignals(title: string): { strong: string[]; weak: string[] } {
  const strong = scan(title, STRONG);
  const weak = scan(title, WEAK);
  if (!koreaIsOriginClaim(title)) {
    let demoted = false;
    for (const label of ["Korea", "Korea (JP)"]) {
      const i = strong.indexOf(label);
      if (i >= 0) {
        strong.splice(i, 1);
        demoted = true;
      }
    }
    if (demoted) weak.push("Korea (inspired-by)");
  }
  return { strong, weak };
}

export function tierOf(strong: string[], weak: string[]): 0 | 1 | 2 {
  if (strong.length > 0) return 2;
  if (weak.length > 0) return 1;
  return 0;
}

/**
 * RANK ONLY COUNTS WHEN IT IS COMPARABLE.
 *
 * The rank term orders SKUs within a tier, which is only meaningful while every
 * rank being compared comes from the same ladder. A category node is a
 * shallower field than all-of-Beauty — #3 there is not #3 here — so feeding a
 * sub-node rank into the same term would let an easier ladder buy position in a
 * single merged list, which is exactly what this module and the panel both
 * promise it does not do. A SKU that never charted in the root ladder therefore
 * scores on its evidence, breadth and persistence alone, and its rank is shown
 * with the ladder it came from rather than spent on ordering.
 */
export function scoreCandidate(c: Omit<Candidate, "score" | "tier">, rootNode: string = ROOT_NODE_KEY): number {
  const rankTerm = c.bestNode === rootNode ? (101 - c.bestRank) * RANK_WEIGHT : 0;
  return (
    c.strong.length * STRONG_WEIGHT +
    c.weak.length * WEAK_WEIGHT +
    rankTerm +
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
  nodes: Set<string>;
  dates: Set<string>;
  /** Distinct `marketplace|date` keys, so two nodes on one day count once. */
  sightingKeys: Set<string>;
  titledSlots: number;
  /** Best rank per node — never reduced to one number across nodes. */
  bestByNode: Map<string, { rank: number; market: string }>;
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
  rootNode: string = ROOT_NODE_KEY,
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
        nodes: new Set(),
        dates: new Set(),
        sightingKeys: new Set(),
        titledSlots: 0,
        bestByNode: new Map(),
      };
      byAsin.set(s.asin, e);
    }
    // First title wins PER MARKETPLACE; every marketplace is kept, because the
    // evidence may live in only one of them.
    if (!e.titles.has(s.marketplace)) e.titles.set(s.marketplace, s.title);
    e.markets.add(s.marketplace);
    e.nodes.add(s.node);
    e.dates.add(s.date);
    e.sightingKeys.add(`${s.marketplace}|${s.date}`);
    e.titledSlots += 1;
    // Keep an image if any sighting had one — detail is rendered for only some
    // slots, so the first sighting is not reliably the richest.
    if (!e.image && s.image) e.image = s.image;
    const best = e.bestByNode.get(s.node);
    if (!best || s.rank < best.rank) e.bestByNode.set(s.node, { rank: s.rank, market: s.marketplace });
  }

  let knownSkus = 0;
  const all: Candidate[] = [];

  for (const e of byAsin.values()) {
    // Rank the SKU inside ONE node. The root ladder wins whenever the SKU
    // charts there, so a category ladder's shallower field cannot lift a
    // candidate above a Top-100 one; a SKU seen only in a sub-node keeps that
    // node's rank and carries the label, rather than being silently compared.
    const rankNode = e.bestByNode.has(rootNode) ? rootNode : [...e.bestByNode.keys()].sort()[0];
    const best = e.bestByNode.get(rankNode)!;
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
          (a.market === best.market ? -1 : b.market === best.market ? 1 : 0) ||
          a.market.localeCompare(b.market),
      )[0] ?? perLocale[0];

    const base = {
      asin: e.asin,
      title: pick.title,
      titleMarket: pick.market,
      image: e.image,
      markets: [...e.markets].sort(),
      nodes: [...e.nodes].sort(),
      bestRank: best.rank,
      bestMarket: best.market,
      bestNode: rankNode,
      days: e.dates.size,
      sightings: e.sightingKeys.size,
      strong,
      weak,
    };
    all.push({ ...base, tier: tierOf(strong, weak), score: scoreCandidate(base, rootNode) });
  }

  // Tier first — see the `tier` field for why rank must not cross tiers. The
  // rank tie-break is root-ladder only, for the same reason the score's rank
  // term is: a sub-node rank sorts after every comparable one rather than
  // being measured against it.
  const sortRank = (c: Candidate) => (c.bestNode === rootNode ? c.bestRank : Number.MAX_SAFE_INTEGER);
  all.sort(
    (a, b) =>
      b.tier - a.tier ||
      b.score - a.score ||
      sortRank(a) - sortRank(b) ||
      a.asin.localeCompare(b.asin),
  );

  const nodeDatePairs = new Set(slots.map((s) => `${s.node}|${s.date}`));
  const nodeDays: Record<string, number> = {};
  for (const k of nodeDatePairs) {
    const node = k.slice(0, k.lastIndexOf("|"));
    nodeDays[node] = (nodeDays[node] ?? 0) + 1;
  }

  return {
    candidates: all.slice(0, limit),
    nodes: Object.keys(nodeDays).sort(),
    nodeDays,
    scannedSlots,
    bareSlots,
    knownSkus,
    unmappedSkus: all.length,
    signalled: all.filter((c) => c.tier >= 1).length,
    dates,
    truncated: Math.max(0, all.length - limit),
  };
}
