import { describe, expect, it } from "vitest";
import { aliasesFrom, attributeTitle, normalizeAlias, normalizeTitle } from "../attribution";
import { KBEAUTY_COMPANIES } from "../universe";

const ALIASES = aliasesFrom(KBEAUTY_COMPANIES);

describe("the false positives that motivated this module", () => {
  /** Every title here is REAL — captured from Amazon US Beauty Top 100 on
   *  2026-07-25 — and every one was mis-attributed by substring matching. */
  const REAL_FALSE_POSITIVES: [string, string][] = [
    ["MEDITHERAPY Retinal Skin Booster Serum 5.07 fl oz | Retinaldehyde, Niacinamide, Cica | Korean Hydrating Face", "Hera"],
    ["Aquaphor Healing Ointment, Advanced Therapy Skin Protectant, Multi-Purpose Healing Ointment and Body Moisturizer", "Hera"],
    ["Ear and Nose Hair Trimmer Clipper - 2026 Professional Painless Eyebrow & Facial Hair Trimmer, Battery Operated", "Ryo"],
    ["La Roche-Posay Toleriane Purifying Foaming Facial Cleanser for dry, oily and sensitive skin", "Ryo"],
  ];

  it.each(REAL_FALSE_POSITIVES)("does not attribute %s", (title, wrongBrand) => {
    const hit = attributeTitle(title, ALIASES);
    expect(hit?.brand).not.toBe(wrongBrand);
  });

  it("'hera' does not match inside 'therapy'", () => {
    expect(normalizeTitle("MEDITHERAPY serum")).not.toContain(" hera ");
  });

  it("'ryo' does not match across a word break in 'battery operated'", () => {
    expect(normalizeTitle("battery operated")).not.toContain(" ryo ");
  });
});

describe("true positives from the same capture", () => {
  const REAL_HITS: [string, string][] = [
    ["medicube Toner Pads Zero Pore Pad 2.0 | Dual-Textured Facial Pad for Exfoliation and Pore Care", "medicube"],
    ["BIODANCE Bio-Collagen Real Deep Mask, Hydrating Overnight Hydrogel Face Mask", "Biodance"],
    ["d'alba Piedmont Italian White Truffle First Spray Serum, Vegan Skin Care", "d'Alba"],
    ["medicube PDRN Pink Peptide Serum with Salmon DNA | Pink Glow Serum", "medicube"],
  ];

  it.each(REAL_HITS)("attributes %s", (title, brand) => {
    expect(attributeTitle(title, ALIASES)?.brand).toBe(brand);
  });

  it("marks an Amazon-convention leading brand as a prefix match", () => {
    expect(attributeTitle("medicube Zero Pore Pad 2.0", ALIASES)?.basis).toBe("prefix");
  });

  it("still finds a brand that appears mid-title, but marks it weaker", () => {
    const hit = attributeTitle("Korean Skincare Set featuring COSRX Snail Mucin Essence", ALIASES);
    expect(hit?.brand).toBe("COSRX");
    expect(hit?.basis).toBe("word");
  });
});

describe("matching discipline", () => {
  it("prefers the longest alias so a sub-brand beats its parent brand", () => {
    const aliases = [
      { alias: "medicube", brand: "medicube" },
      { alias: "medicube AGE-R", brand: "medicube AGE-R" },
    ];
    expect(attributeTitle("medicube AGE-R Booster Pro device", aliases)?.brand).toBe("medicube AGE-R");
  });

  it("returns null rather than guessing when nothing matches", () => {
    expect(attributeTitle("Amazon Basics Cotton Swabs 500 Count", ALIASES)).toBeNull();
    expect(attributeTitle("CeraVe PM Facial Moisturizing Lotion", ALIASES)).toBeNull();
  });

  it("ignores aliases below the minimum length as too collision-prone", () => {
    expect(attributeTitle("VT is a two letter token", [{ alias: "VT", brand: "VT Cosmetics" }])).toBeNull();
  });

  it("matches Korean brand names as whole tokens", () => {
    expect(attributeTitle("달바 화이트 트러플 세럼", ALIASES)?.brand).toBe("d'Alba");
  });

  it("is punctuation-insensitive on the brand side", () => {
    for (const t of ["d'alba serum", "dAlba serum", "d alba serum", "D'ALBA SERUM"]) {
      expect(attributeTitle(t, ALIASES)?.brand, t).toBe("d'Alba");
    }
  });

  it("handles hyphenated and bracketed titles without losing boundaries", () => {
    expect(attributeTitle("[Anua] Heartleaf 77% Soothing Toner - 250ml", ALIASES)?.brand).toBe("Anua");
  });
});

describe("alias table", () => {
  it("is sorted longest-first so specific aliases are tried before general ones", () => {
    for (let i = 1; i < ALIASES.length; i++) {
      expect(ALIASES[i - 1].alias.length).toBeGreaterThanOrEqual(ALIASES[i].alias.length);
    }
  });

  it("covers every brand in the universe", () => {
    const brands = new Set(KBEAUTY_COMPANIES.flatMap((c) => c.brands.map((b) => b.brand)));
    const covered = new Set(ALIASES.map((a) => a.brand));
    for (const b of brands) expect(covered.has(b), b).toBe(true);
  });
});

/**
 * Japan writes a Korean brand in KATAKANA — メディキューブ, 【イニスフリー】,
 * ANUA(アヌア) — so without katakana matching the Japanese ladder attributes
 * almost nothing and Japan renders as a market K-beauty has not reached.
 * Titles below are REAL, copied from live amazon.co.jp best-seller pages on
 * 2026-09-20.
 */
describe("katakana — how Japan writes a Korean brand", () => {
  const A = aliasesFrom(KBEAUTY_COMPANIES);

  it("matches a katakana-only brand", () => {
    expect(attributeTitle("メディキューブ ゼロ毛穴パッド2.0 (70 Pads) 化粧水 拭き取り化粧水", A)?.brand).toBe("medicube");
  });

  it("matches a brand set off by Japanese brackets", () => {
    expect(attributeTitle("【イニスフリー】ノーセバム ミネラル パウダー5G【ルースパウダー】正規品", A)?.brand).toBe("Innisfree");
  });

  it("matches the LATIN(カタカナ) form Japanese listings use", () => {
    expect(attributeTitle("ANUA(アヌア) アゼライン酸15 インテンスカーミングセラム 30ml 美容液", A)?.brand).toBe("Anua");
    expect(attributeTitle("CELIMAX(セリマックス) ビタA レチナールショットタイトニングブースター 15ml", A)?.brand).toBe("celimax");
  });

  it("matches a single-token Latin form the canonical name does not normalize to", () => {
    // "VT Cosmetics" normalizes to two tokens; the Japanese listing writes one.
    expect(attributeTitle("VTCOSMETICS(ブイティコスメテックス) フェイスマスク スキンケア 単品", A)?.brand).toBe("VT Cosmetics");
  });

  it("does NOT match a two-character katakana name — the Japanese 'Hera in therapy'", () => {
    // ヘラ is Hera, and also the everyday word for a spatula. The length floor
    // keeps it out; if this test ever fails, the floor was lowered and every
    // applicator in the ladder is about to be attributed to Amorepacific.
    expect(attributeTitle("シートマスク 付属のヘラで塗り広げてください 100g", A)).toBeNull();
    expect(attributeTitle("ラカ フェイスパウダー", A)).toBeNull();
  });

  it("still refuses a katakana brand glued to the next word with no separator", () => {
    // No boundary, no match — it goes to the unmapped queue for a human rather
    // than being guessed at.
    expect(attributeTitle("リンクルメディキューブクリーム", A)).toBeNull();
  });

  it("leaves Latin and Hangul matching unchanged", () => {
    expect(attributeTitle("medicube Zero Pore Pad 2.0", A)?.brand).toBe("medicube");
    expect(attributeTitle("메디큐브 제로 모공 패드", A)?.brand).toBe("medicube");
  });
});

/**
 * Keeping katakana would have BROKEN the Latin matching beside it, because
 * Japanese titles run the two scripts together with no space. These shapes are
 * real, from live amazon.co.jp ladders — and every one of them matched before
 * katakana was kept (the katakana simply vanished, leaving the Latin name
 * standing alone). Splitting at the change of script is what keeps both.
 */
describe("a change of script is a word boundary", () => {
  const A = aliasesFrom(KBEAUTY_COMPANIES);

  it("reads a Latin brand glued to the katakana that follows it", () => {
    expect(attributeTitle("COSRXアドバンスドスネイル96ムチンパワーエッセンス", A)?.brand).toBe("COSRX");
    expect(attributeTitle("【公式】ANUAアヌア ドクダミ77スージングトナー 250ml", A)?.brand).toBe("Anua");
  });

  it("reads a Latin brand preceded by katakana", () => {
    expect(attributeTitle("メディキューブMEDICUBE ゼロ毛穴パッド", A)?.brand).toBe("medicube");
  });

  it("reads a Latin brand glued to kanji, as it always did", () => {
    expect(attributeTitle("医薬部外品ANUA ドクダミトナー", A)?.brand).toBe("Anua");
    expect(attributeTitle("【MEDICUBE公式】ゼロ毛穴パッド2.0", A)?.brand).toBe("medicube");
  });

  it("splits a mixed-script alias and its title the same way", () => {
    // Su:m37 is written スム37° in Japan; alias and title both become "スム 37".
    expect(normalizeAlias("スム37")).toBe(normalizeTitle("スム37°").trim());
  });

  it("does not disturb Latin-only or Hangul-only titles", () => {
    expect(attributeTitle("medicube Zero Pore Pad 2.0", A)?.brand).toBe("medicube");
    expect(attributeTitle("메디큐브 제로 모공 패드", A)?.brand).toBe("medicube");
  });
});

/**
 * A GENERIC KATAKANA COMPOUND IS NOT A BRAND NAME.
 *
 * Japan writes Skinfood as スキンフード, which is also the ordinary katakana for
 * "skin food" and the Japanese product name of Weleda's Skin Food — a
 * long-running non-Korean staple of that shelf. Registering it credited
 * Weleda's slots to Skinfood, and through it to Goodai Global. English writes
 * the phrase as two tokens, so the Latin alias never had the exposure; a word
 * boundary is no defence once the whole phrase is one run.
 */
describe("generic katakana compounds are left unattributed", () => {
  const A = aliasesFrom(KBEAUTY_COMPANIES);

  it("does not credit Weleda's Skin Food to a Korean brand", () => {
    expect(attributeTitle("ヴェレダ WELEDA スキンフード 75mL 全身用保湿クリーム", A)).toBeNull();
    expect(attributeTitle("WELEDA(ヴェレダ) スキンフード 30mL", A)).toBeNull();
  });

  it("still reads Skinfood from its Latin or Hangul form", () => {
    expect(attributeTitle("SKINFOOD(スキンフード) ロイヤルハニー エッセンス", A)?.brand).toBe("Skinfood");
    expect(attributeTitle("스킨푸드 블랙슈가 마스크", A)?.brand).toBe("Skinfood");
  });

  it("uses the compound trade name for Etude, not the bare loanword", () => {
    // エチュード alone is the everyday word for a musical étude.
    expect(attributeTitle("ピアノ エチュード 楽譜集", A)).toBeNull();
    expect(attributeTitle("エチュードハウス プレイカラー アイシャドウ", A)?.brand).toBe("Etude");
  });
});
