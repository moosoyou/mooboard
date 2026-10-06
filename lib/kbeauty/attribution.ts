/**
 * Brand attribution — matching a shelf product title to a known brand.
 *
 * This layer is where a fuzzy match does real damage: a mis-attributed SKU
 * inflates a company's slot count, which is the number the whole Billboard
 * roll-up rests on. Getting it wrong is worse than leaving a slot unattributed.
 *
 * WHY WORD BOUNDARIES, NOT SUBSTRINGS. Naive normalization (strip everything
 * non-alphanumeric, then `includes`) produced these REAL false positives on a
 * live Amazon US Top-100 capture:
 *   "Hera" ← MEDI-THERA-PY Retinal Skin Booster      (therapy)
 *   "Hera" ← Aquaphor Advanced THERA-py Ointment     (therapy)
 *   "Ryo"  ← batte-RY O-perated trimmer              (battery operated)
 *   "Ryo"  ← d-RY, O-ily skin                        (dry, oily)
 * Short brand names (Hera, Ryo, VT, Abib) make this a systematic problem, not
 * an edge case. So punctuation collapses to a SPACE and matching requires the
 * brand to occupy whole word positions.
 *
 * Amazon titles conventionally lead with the brand, so a prefix match is
 * treated as strong evidence and an interior match as weaker — used to break
 * ties when two brands both appear (e.g. a comparison or bundle listing).
 */

export interface BrandAlias {
  /** The string to look for. */
  alias: string;
  /** The canonical brand this alias resolves to. */
  brand: string;
  /** `alias` already run through `normalizeAlias`. `aliasesFrom` fills it so
   *  the matcher normalizes each alias once per table rather than once per
   *  title; a hand-built table may omit it and pays the old cost. */
  needle?: string;
  /** The marketplaces this alias may attribute in, when the brand's owner holds
   *  it only in some (`BrandOwnership.rights`). Omitted = every marketplace. */
  markets?: readonly string[];
}

export interface Attribution {
  brand: string;
  /** "prefix" = title starts with the brand (Amazon's convention, strongest).
   *  "word" = appears at a word boundary elsewhere in the title. */
  basis: "prefix" | "word";
  matched: string;
}

/**
 * Characters a brand name can be written in: Latin, digits, Hangul, and
 * KATAKANA — which is how Japan writes a Korean brand. Everything else
 * (kanji, hiragana, punctuation, brackets) collapses to a single space.
 *
 * That collapse is what makes whole-word matching work in a language without
 * spaces. Japanese titles conventionally set the brand off with brackets or
 * parentheses — 【イニスフリー】ノーセバム, ANUA(アヌア), メディキューブ ゼロ毛穴パッド —
 * and since the surrounding kanji and brackets become spaces, the katakana
 * name lands on its own word boundary just as a Latin one does. A katakana
 * brand glued to the next katakana word with no separator will NOT match, and
 * that is the intended outcome: it surfaces in the unmapped queue for a human
 * rather than being guessed at.
 */
const KEEP = /[^a-z0-9가-힣ァ-ヺー\u0001]+/g;

/**
 * A CHANGE OF SCRIPT IS A WORD BOUNDARY.
 *
 * Japanese and Korean titles run scripts together with no space —
 * "COSRXアドバンスドスネイル96ムチン", "【公式】ANUAアヌア ドクダミ77トナー",
 * "メディキューブMEDICUBE ゼロ毛穴パッド" — and all three are real shapes from
 * live ladders. While katakana was being deleted these still matched, because
 * deleting it left the Latin name standing alone. Keeping katakana without
 * this rule would have GLUED it to the Latin name and broken every one of
 * them: a change made to read Japanese would have stopped reading the Latin
 * brand beside it. Splitting at the Latin/CJK seam keeps both readable, and
 * costs nothing in Latin-only or CJK-only text.
 */
const SCRIPT_EDGE_A = /([a-z0-9])([가-힣ァ-ヺー])/g;
const SCRIPT_EDGE_B = /([가-힣ァ-ヺー])([a-z0-9])/g;

/**
 * A COMMA IS NOT AN AMPERSAND.
 *
 * `KEEP` flattens every separator to one space, so "SKIN&LAB" and "for Dry
 * Skin, Lab Tested" both became the needle `skin lab` — and CeraVe, which
 * charts in the US Beauty Top 100 most weeks, was one adjacency away from
 * being credited to a Korean private company.
 *
 * Clause punctuation becomes a token of its own that no alias can contain, so
 * a multi-word brand name cannot be assembled across it. Deliberately NARROW:
 * only separators that end a clause. A period is excluded because "Dr. Jart+"
 * is a brand written with one, a colon because ma:nyo and Su:m37 are, and a
 * hyphen because AXIS-Y and LABO-H are. Widening this list means checking each
 * addition against the alias table first — `normalizeAlias` runs the same
 * transform, so a separator that appears in a real brand name would make that
 * brand permanently unmatchable.
 */
const CLAUSE_BREAK = /[,;|/\\(){}[\]"“”«»]+/g;
/**
 * A dash or colon with whitespace on EITHER side is punctuation; the same
 * character with no space at all is part of a name. AXIS-Y, LABO-H, ma:nyo,
 * Su:m37, AGE-R and Dive-In are all written closed up, so splitting on any
 * form that touches whitespace keeps every one of them matchable.
 *
 * One-sided is the point, and it was the gap in the first version of this
 * rule: Amazon sellers attach the dash to whichever side they please —
 * "Dry Skin- Lab Tested", "for Sensitive Skin -Lab Tested" — and requiring
 * whitespace on BOTH sides let the exact false assembly this rule exists to
 * kill through in two of the three common stylings.
 */
const SPACED_BREAK = /(?:\s[-–—:]+|[-–—:]+(?=\s))/g;

/**
 * Fold diacritics instead of deleting them. `KEEP` drops anything outside its
 * character set, so "Mise-en-scène" normalized to "mise en sc ne" — a token
 * sequence no listing on earth produces — and the brand looked mapped while
 * being unmatchable in all five Latin marketplaces. Amazon writes accented
 * brands in ASCII; folding makes both spellings meet.
 */
function foldDiacritics(s: string): string {
  // RECOMPOSE. NFD also decomposes Hangul syllables into Jamo and katakana
  // into base + dakuten, none of which are in the Latin combining-mark range
  // being stripped — so without the NFC pass they survive decomposed, fall
  // outside `KEEP`, and every Korean and Japanese key normalizes to the empty
  // string. That silently unmapped the entire non-Latin half of the map.
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFC");
}
const BREAK = "\u0001";

function normalize(s: string): string {
  return foldDiacritics(s)
    .toLowerCase()
    .replace(/[’'`´]/g, "")
    .replace(CLAUSE_BREAK, ` ${BREAK} `)
    .replace(SPACED_BREAK, ` ${BREAK} `)
    .replace(KEEP, " ")
    .replace(SCRIPT_EDGE_A, "$1 $2")
    .replace(SCRIPT_EDGE_B, "$1 $2")
    .trim();
}

/** Lowercase; collapse punctuation to single spaces; keep Hangul and katakana;
 *  split at a change of script. Crucially does NOT delete separators, so word
 *  boundaries survive. */
export function normalizeTitle(s: string): string {
  return ` ${normalize(s)} `;
}

/** Same normalization, trimmed to the bare token sequence. Alias and title go
 *  through the identical transform, so a mixed-script alias such as "スム37"
 *  splits the same way on both sides and still matches. */
export function normalizeAlias(s: string): string {
  return normalize(s);
}

/** Latin aliases shorter than this are too collision-prone to match alone
 *  ("VT" would hit far too much). */
export const MIN_ALIAS_LENGTH = 3;
/** Hangul is denser: a 2-syllable name like 달바 or 후 is already specific, and
 *  most Korean brand names are 2-4 syllables, so a Latin-calibrated floor
 *  would silently drop them all. */
export const MIN_HANGUL_ALIAS_LENGTH = 2;
/**
 * Katakana sits between the two: アヌア (Anua) is three characters and already
 * specific, while two katakana characters are an ordinary Japanese word as
 * often as a brand.
 *
 * DO NOT LOWER THIS TO 2. Two real brands in the map are excluded by it, and
 * both are excluded correctly: Hera is ヘラ, which is also the everyday word
 * for a spatula and appears in cosmetics copy as the applicator ("付属のヘラ"),
 * and LAKA is ラカ. Admitting them would reproduce, in Japanese, the exact
 * failure this module was written against — "Hera" read out of MEDI-THERA-PY.
 * Both brands keep their Latin and Hangul aliases, which are specific enough.
 */
export const MIN_KATAKANA_ALIAS_LENGTH = 3;

const HANGUL = /[가-힣]/;
const KATAKANA = /[ァ-ヺ]/;

function longEnough(needle: string): boolean {
  const min = HANGUL.test(needle)
    ? MIN_HANGUL_ALIAS_LENGTH
    : KATAKANA.test(needle)
      ? MIN_KATAKANA_ALIAS_LENGTH
      : MIN_ALIAS_LENGTH;
  return needle.replace(/\s+/g, "").length >= min;
}

/**
 * May this alias attribute a title read on `market`?
 *
 * A NAME IS NOT ALWAYS ONE OWNER'S. Physiogel is LG H&H's in Asia-Pacific and
 * North America and two German companies' in Europe, so a Physiogel title on
 * amazon.de is not a K-brand listing at all. The answer is decided here, at
 * the match, rather than by finding no owner afterwards: an attributed title
 * with no owner is still counted as a K-brand slot ("parent not established"),
 * which would be a different wrong answer.
 *
 * FAILS CLOSED. A scoped alias with no market to check against does not match.
 * Every shelf slot is read on a marketplace, so a caller without one has
 * dropped it, and the safe reading of a dropped market is "not inside the
 * territory".
 */
function inMarket(markets: readonly string[] | undefined, market: string | undefined): boolean {
  if (!markets) return true;
  return market != null && markets.includes(market);
}

/**
 * Attribute a product title to a brand. Returns null when nothing matches at a
 * word boundary — the caller must render that as unattributed, never guess.
 *
 * Longest alias wins, so "medicube AGE-R" beats "medicube"; ties break toward
 * a prefix match.
 *
 * `market` is the marketplace the title was read on (`MARKETS` code). A brand
 * whose rights are split by territory matches only inside its owner's.
 */
export function attributeTitle(title: string, aliases: BrandAlias[], market?: string): Attribution | null {
  const hay = normalizeTitle(title);
  let best: Attribution | null = null;
  let bestLen = 0;

  for (const { alias, brand, needle: pre, markets } of aliases) {
    if (!inMarket(markets, market)) continue;
    // Two Unicode normalizations and six regex passes per alias, repeated for
    // every title: re-normalizing here was about two thirds of the matcher's
    // cost (the history fold alone went 5.4 s → 1.7 s without it). The table
    // from `aliasesFrom` carries the result; the fallback is the same
    // transform, so a hand-built table matches identically.
    const needle = pre ?? normalizeAlias(alias);
    if (!longEnough(needle)) continue;
    // Padding both sides forces whole-word alignment: " hera " will not match
    // inside " meditherapy ".
    const idx = hay.indexOf(` ${needle} `);
    if (idx === -1) continue;
    const basis: Attribution["basis"] = idx === 0 ? "prefix" : "word";
    const score = needle.length;
    if (score > bestLen || (score === bestLen && basis === "prefix" && best?.basis !== "prefix")) {
      best = { brand, basis, matched: alias };
      bestLen = score;
    }
  }
  return best;
}

/**
 * `attributeTitle(title, aliases)?.brand`, memoized by title for the life of
 * the returned function. Build one per request, next to the alias table it
 * closes over, so a change to the map can never be answered from a stale memo.
 *
 * WHY. The shelf-history fold attributes every titled slot on every banked
 * day, and the same listing sits on the ladder day after day: on 2026-09-28
 * the root node's 64-day window held 26,526 titled slot-days but only 1,109
 * distinct titles. Re-matching each one against the whole alias table on every
 * sighting was the bulk of a ~25 s uncached read in production. Attribution is
 * a pure function of (title, market, table), so the memo cannot change an
 * answer — only how many times it is computed. The market is part of the key:
 * the same Physiogel title is LG H&H's on amazon.com and nobody's on amazon.de.
 */
export function brandAttributor(aliases: BrandAlias[]): (title: string, market?: string) => string | null {
  const memo = new Map<string, string | null>();
  return (title, market) => {
    const key = `${market ?? ""}\u0000${title}`;
    const hit = memo.get(key);
    if (hit !== undefined) return hit;
    const brand = attributeTitle(title, aliases, market)?.brand ?? null;
    memo.set(key, brand);
    return brand;
  };
}

/** Flatten a universe into the alias table this module matches against. */
export function aliasesFrom(
  companies: {
    brands: {
      brand: string;
      brandKo?: string;
      brandJa?: string;
      aliases?: string[];
      neverMatch?: string[];
      rights?: { markets: readonly string[] };
    }[];
  }[],
): BrandAlias[] {
  const out: BrandAlias[] = [];
  for (const c of companies) {
    for (const b of c.brands) {
      // Names the map declares unmatchable. The length floors above cannot
      // reach these: LUNA is four characters and perfectly specific as a
      // Korean cushion line, and is also FOREO's best-selling device. Excluded
      // here rather than deleted, so the ownership fact survives and only the
      // matcher loses it.
      const banned = new Set((b.neverMatch ?? []).map((x) => normalizeAlias(x)));
      // Every name of a territory-scoped brand carries the territory, the
      // Korean and Japanese ones included: the scope is a fact about the
      // brand, not about one spelling of it.
      const markets = b.rights?.markets;
      const scope = markets ? { markets } : {};
      for (const a of [b.brand, b.brandKo, b.brandJa, ...(b.aliases ?? [])]) {
        if (!a) continue;
        const needle = normalizeAlias(a);
        if (banned.has(needle)) continue;
        out.push({ alias: a, brand: b.brand, needle, ...scope });
        // An apostrophe is a spelling choice, not a word break: listings write
        // "d'alba", "dAlba" and "d alba". Register the split form too so the
        // word-boundary matcher sees all three without loosening boundaries.
        if (/['’]/.test(a)) {
          const split = a.replace(/['’]/g, " ");
          out.push({ alias: split, brand: b.brand, needle: normalizeAlias(split), ...scope });
        }
      }
    }
  }
  // Longest first so the most specific alias is tried first.
  return out.sort((a, b) => b.alias.length - a.alias.length);
}
