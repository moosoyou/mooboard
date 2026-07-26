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

/** Lowercase; collapse punctuation to single spaces; keep Hangul. Crucially
 *  does NOT delete separators, so word boundaries survive. */
export function normalizeTitle(s: string): string {
  return ` ${s.toLowerCase().replace(/[’'`´]/g, "").replace(/[^a-z0-9가-힣]+/g, " ").trim()} `;
}

/** Same normalization, trimmed to the bare token sequence. */
export function normalizeAlias(s: string): string {
  return s.toLowerCase().replace(/[’'`´]/g, "").replace(/[^a-z0-9가-힣]+/g, " ").trim();
}

/** Latin aliases shorter than this are too collision-prone to match alone
 *  ("VT" would hit far too much). */
export const MIN_ALIAS_LENGTH = 3;
/** Hangul is denser: a 2-syllable name like 달바 or 후 is already specific, and
 *  most Korean brand names are 2-4 syllables, so a Latin-calibrated floor
 *  would silently drop them all. */
export const MIN_HANGUL_ALIAS_LENGTH = 2;

const HANGUL = /[가-힣]/;

function longEnough(needle: string): boolean {
  const min = HANGUL.test(needle) ? MIN_HANGUL_ALIAS_LENGTH : MIN_ALIAS_LENGTH;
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
  companies: { brands: { brand: string; brandKo?: string; aliases?: string[] }[] }[],
): BrandAlias[] {
  const out: BrandAlias[] = [];
  for (const c of companies) {
    for (const b of c.brands) {
      for (const a of [b.brand, b.brandKo, ...(b.aliases ?? [])]) {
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
