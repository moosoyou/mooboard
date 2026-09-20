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
const KEEP = /[^a-z0-9가-힣ァ-ヺー]+/g;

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

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[’'`´]/g, "")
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
 * Attribute a product title to a brand. Returns null when nothing matches at a
 * word boundary — the caller must render that as unattributed, never guess.
 *
 * Longest alias wins, so "medicube AGE-R" beats "medicube"; ties break toward
 * a prefix match.
 */
export function attributeTitle(title: string, aliases: BrandAlias[]): Attribution | null {
  const hay = normalizeTitle(title);
  let best: Attribution | null = null;
  let bestLen = 0;

  for (const { alias, brand } of aliases) {
    const needle = normalizeAlias(alias);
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

/** Flatten a universe into the alias table this module matches against. */
export function aliasesFrom(
  companies: { brands: { brand: string; brandKo?: string; brandJa?: string; aliases?: string[] }[] }[],
): BrandAlias[] {
  const out: BrandAlias[] = [];
  for (const c of companies) {
    for (const b of c.brands) {
      for (const a of [b.brand, b.brandKo, b.brandJa, ...(b.aliases ?? [])]) {
        if (!a) continue;
        out.push({ alias: a, brand: b.brand });
        // An apostrophe is a spelling choice, not a word break: listings write
        // "d'alba", "dAlba" and "d alba". Register the split form too so the
        // word-boundary matcher sees all three without loosening boundaries.
        if (/['’]/.test(a)) out.push({ alias: a.replace(/['’]/g, " "), brand: b.brand });
      }
    }
  }
  // Longest first so the most specific alias is tried first.
  return out.sort((a, b) => b.alias.length - a.alias.length);
}
