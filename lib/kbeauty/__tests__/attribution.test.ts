import { describe, expect, it } from "vitest";
import { aliasesFrom, attributeTitle, brandAttributor, normalizeAlias, normalizeTitle } from "../attribution";
import { MARKETS } from "../marketplaces";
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

  /**
   * Every brand must be matchable — EXCEPT one the map has deliberately
   * silenced, and then the silence has to be total and declared. A brand that
   * falls out of the table by accident (a name the normalizer ate, a floor it
   * failed) looks exactly like one that was excluded on purpose, and this is
   * the only place that tells them apart.
   */
  it("covers every brand the map has not deliberately silenced", () => {
    const covered = new Set(ALIASES.map((a) => a.brand));
    for (const c of KBEAUTY_COMPANIES) {
      for (const b of c.brands) {
        if (covered.has(b.brand)) continue;
        const names = [b.brand, b.brandKo, b.brandJa, ...(b.aliases ?? [])].filter(
          (x): x is string => !!x,
        );
        const banned = new Set((b.neverMatch ?? []).map(normalizeAlias));
        expect(
          names.every((n) => banned.has(normalizeAlias(n))),
          `${c.nameEn}/${b.brand} has no matchable name and did not declare why — list every form in neverMatch, or give it one that matches`,
        ).toBe(true);
      }
    }
  });

  it("names the brands that will never attribute, so the list stays deliberate", () => {
    const covered = new Set(ALIASES.map((a) => a.brand));
    const silent = KBEAUTY_COMPANIES.flatMap((c) => c.brands)
      .filter((b) => !covered.has(b.brand))
      .map((b) => b.brand)
      .sort();
    expect(silent).toEqual(["LUNA"]);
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
 * BIOHEAL BOH's Japanese name (added 2026-10-21) — the one in-map brand the
 * matcher missed across every banked title. Amazon.co.jp B0D82F2CXR spells the
 * brand only in katakana, with "(BOH)" as its only Latin brand text, so no key could
 * fire: 16 JP slot-days uncounted, including all 11 Facial skin care reads to
 * 21 Oct (#7 on the latest). バイオヒールボ is the brand's own Japanese name
 * (CJ OLIVE YOUNG Japan's press releases and official Qoo10 store). Checked
 * over 2,122 banked titles: 1 gained, 0 lost, 0 moved. "BOH" (three letters,
 * an ordinary token elsewhere) and bare バイオヒール ("bio-heal") are NOT keys.
 */
describe("BIOHEAL BOH's Japanese name", () => {
  const A = aliasesFrom(KBEAUTY_COMPANIES);
  // REAL — kb_asin, Amazon.co.jp, as banked.
  const BANKED = "バイオヒールボ(BOH)プロバイオダーム 3Dリフティング クリーム 50mL タンタンクリーム | 高保湿,ハリ,弾力,リフトアップ,エイジングケア,ペプチド,フェイスクリーム";

  it("reads the banked JP title by its katakana name, as a prefix", () => {
    expect(attributeTitle(BANKED, A, "JP")).toEqual({ brand: "BIOHEAL BOH", basis: "prefix", matched: "バイオヒールボ" });
  });

  it("leaves the closest banked titles as they were: Biodance's and Mediheal's own katakana", () => {
    // The only other banked JP titles near the key: バイオ… (Biodance) and …ヒール (Mediheal), each still its own brand's.
    expect(attributeTitle("【バイオダンス】バイオコラーゲンリアルディープマスク(4枚入り)|100%ハイドロゲルマスク|超低分子コラーゲン|ヒアルロン酸|ガラクトミセス|毛穴・ハリ|無添加|フェイスパック|韓国コスメ", A, "JP")?.brand).toBe("Biodance");
    expect(attributeTitle("MEDIHEAL(メディヒール) ティーツリー 30枚マスク 大容量 毎日使える 高保湿ケア うるおい肌 シートマスク フェイスマスク フェイスパック THE 365マスク", A, "JP")?.brand).toBe("Mediheal");
  });

  it("does not credit a generic bio-heal phrase, the bare letters BOH, or the name glued to the next word", () => {
    expect(attributeTitle("バイオヒール 美容液 30mL", A, "JP")).toBeNull();
    expect(attributeTitle("BOH Back of House Kitchen Towels, 12 Pack", A, "US")).toBeNull();
    expect(attributeTitle("バイオヒールボディクリーム 200g", A, "JP")).toBeNull();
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
 * Weleda's slots to Skinfood, and through it to Goodai Global. A word boundary
 * is no defence once the whole phrase is one run — and the Latin form turned
 * out to be one run too (below).
 */
describe("generic katakana compounds are left unattributed", () => {
  const A = aliasesFrom(KBEAUTY_COMPANIES);

  it("does not credit Weleda's Skin Food to a Korean brand", () => {
    expect(attributeTitle("ヴェレダ WELEDA スキンフード 75mL 全身用保湿クリーム", A)).toBeNull();
    expect(attributeTitle("WELEDA(ヴェレダ) スキンフード 30mL", A)).toBeNull();
  });

  it("does not credit Weleda's Skin Food written closed up in Latin either", () => {
    // Banked on Amazon DE (B07JK519V7, Facial skin care, from 2026-10-03) and
    // credited to Skinfood until the bare Latin name was denied — the only
    // Skinfood attribution in 74 banked days.
    expect(
      attributeTitle(
        "WELEDA Skin Food Light Feuchtigkeitscreme 75ml Gesichtspflege Körperpflege | Naturkosmetik intensiv beruhigend feuchtigkeitsspendend trockene Haut leichte Textur Bio-zertifiziert SkinFood Light",
        A,
        "DE",
      ),
    ).toBeNull();
    expect(attributeTitle("Weleda SkinFood Original Ultra-Rich Cream", A, "US")).toBeNull();
  });

  it("still reads Skinfood from its Hangul name and its own product lines", () => {
    expect(attributeTitle("스킨푸드 블랙슈가 마스크", A)?.brand).toBe("Skinfood");
    expect(attributeTitle("SKINFOOD Black Sugar Perfect Essential Scrub 2X", A, "US")?.brand).toBe("Skinfood");
    expect(attributeTitle("SKINFOOD Royal Honey Propolis Enrich Essence 50ml", A, "UK")?.brand).toBe("Skinfood");
    expect(attributeTitle("SKINFOOD Carrot Carotene Calming Water Pad", A, "US")?.brand).toBe("Skinfood");
  });

  it("pays for it on titles that carry only the bare Latin name", () => {
    // The accepted cost: the Japanese "LATIN(カタカナ)" shape and any listing
    // that names no product line go unattributed. A blank, never Weleda's slot.
    expect(attributeTitle("SKINFOOD(スキンフード) ロイヤルハニー エッセンス", A, "JP")).toBeNull();
  });

  it("uses the compound trade name for Etude, not the bare loanword", () => {
    // エチュード alone is the everyday word for a musical étude.
    expect(attributeTitle("ピアノ エチュード 楽譜集", A)).toBeNull();
    expect(attributeTitle("エチュードハウス プレイカラー アイシャドウ", A)?.brand).toBe("Etude");
  });
});

/**
 * DECLARED UNMATCHABLE NAMES.
 *
 * The length floors cannot catch a name that is long enough and still
 * collides. Aekyung's cushion line is LUNA; so is FOREO's flagship device,
 * which sells on every Western ladder this board reads. `neverMatch` keeps the
 * ownership fact and denies the matcher the key.
 */
describe("neverMatch", () => {
  const AEKYUNG = KBEAUTY_COMPANIES.find((c) => c.id === "aekyung")!;

  it("does not credit FOREO's device to a Korean ticker", () => {
    const al = aliasesFrom(KBEAUTY_COMPANIES);
    for (const t of [
      "FOREO LUNA 4 Facial Cleansing Brush",
      "FOREO LUNA mini 3 Smart Facial Cleansing Device",
      "LUNA by FOREO Deep Cleansing Silicone Brush",
    ]) {
      expect(attributeTitle(t, al)?.brand, t).not.toBe("LUNA");
    }
  });

  it("keeps the ownership fact even though nothing will match it", () => {
    const luna = AEKYUNG.brands.find((b) => b.brand === "LUNA");
    expect(luna).toBeTruthy();
    expect(luna!.neverMatch).toContain("LUNA");
  });

  it("removes the banned form in every script it is written in", () => {
    const al = aliasesFrom(KBEAUTY_COMPANIES);
    for (const banned of ["LUNA", "루나"]) {
      expect(
        al.some((a) => normalizeAlias(a.alias) === normalizeAlias(banned)),
        `${banned} is still a matching key`,
      ).toBe(false);
    }
  });

  it("leaves the company's other brands matchable", () => {
    const al = aliasesFrom(KBEAUTY_COMPANIES);
    expect(attributeTitle("AGE 20's Essence Cover Pact Long Stay", al)?.brand).toBe("AGE 20's");
  });

  it("every declared exclusion names a form the brand actually has", () => {
    for (const c of KBEAUTY_COMPANIES) {
      for (const b of c.brands) {
        const own = [b.brand, b.brandKo, b.brandJa, ...(b.aliases ?? [])]
          .filter((x): x is string => !!x)
          .map(normalizeAlias);
        for (const n of b.neverMatch ?? []) {
          expect(
            own,
            `${c.nameEn}/${b.brand} excludes "${n}", which is not one of its names — a typo here silently does nothing`,
          ).toContain(normalizeAlias(n));
        }
      }
    }
  });
});

/**
 * A COMMA IS NOT AN AMPERSAND.
 *
 * Every separator used to flatten to one space, so "SKIN&LAB" and "for Dry
 * Skin, Lab Tested" produced the identical needle. CeraVe charts in the US
 * Beauty Top 100 most weeks and was one adjacency away from being credited to
 * a Korean private company.
 *
 * The second half of each pair matters as much as the first: the fix must not
 * buy that by breaking the brands that are WRITTEN with punctuation.
 */
describe("clause punctuation does not assemble a brand name", () => {
  const al = aliasesFrom(KBEAUTY_COMPANIES);
  const brandOf = (t: string) => attributeTitle(t, al)?.brand ?? null;

  it("refuses a two-word brand assembled across a comma", () => {
    expect(brandOf("CeraVe Moisturizing Cream for Normal to Dry Skin, Lab Tested Formula")).toBeNull();
    expect(brandOf("Daily Moisturizer for Combination Skin, Lab Verified")).toBeNull();
  });

  /**
   * These four are the exact titles a reviewer reproduced the defect with, and
   * the last two are the half that makes it worse than a false positive: the
   * needle is 8 characters, longest-alias wins, and 78 mapped Latin aliases are
   * shorter — so it did not merely invent a brand, it took the slot away from
   * the brand that was really there and moved it to another company's roll-up.
   */
  it("does not steal a slot from the brand that is actually in the title", () => {
    expect(
      brandOf("La Roche-Posay Toleriane Double Repair Face Moisturizer for Sensitive Skin, Lab Tested, 3.38 Fl Oz"),
    ).toBeNull();
    expect(
      brandOf("Neutrogena Hydro Boost Water Gel Moisturizer for Dry Skin | Lab Tested | Fragrance Free | 50 ml"),
    ).toBeNull();
    expect(
      brandOf("COSRX Snail Mucin 96% Power Repair Essence for Sensitive Skin, Lab Tested, 100ml"),
    ).toBe("COSRX");
    expect(brandOf("Abib Heartleaf Spot Pad Calming Touch for Acne Skin | Lab Tested | 80 pads")).toBe(
      "Abib",
    );
  });

  it("refuses one assembled across a spaced dash or colon", () => {
    expect(brandOf("Korean Serum for Sensitive Skin — Lab Verified, Dermatologist Approved")).toBeNull();
    expect(brandOf("Gentle Cleanser for Oily Skin : Lab Grade Formula")).toBeNull();
  });

  it("still reads the brand that is actually written with the separator", () => {
    expect(brandOf("SKIN&LAB Dr. Vita Clinic C Serum")).toBe("SKIN&LAB");
    expect(brandOf("SKIN & LAB Red Serum Korean")).toBe("SKIN&LAB");
  });

  it("leaves brands whose own names carry punctuation matchable", () => {
    expect(brandOf("Dr. Jart+ Cicapair Tiger Grass Color Correcting Treatment")).toBe("Dr.Jart+");
    expect(brandOf("ma:nyo Bifida Biome Ampoule, Korean")).toBe("ma:nyo");
    expect(brandOf("Su:m37 Secret Essence 150ml")).toBe("Su:m37");
    expect(brandOf("AXIS-Y Dark Spot Correcting Glow Serum")).toBe("AXIS-Y");
    expect(brandOf("LABO-H Hair Loss Relief Shampoo — Scalp Care")).toBe("LABO-H");
  });

  it("keeps the Japanese bracket and parenthesis shapes reading", () => {
    expect(brandOf("【公式】ANUA(アヌア) ドクダミ77トナー 150ml")).toBe("Anua");
    expect(brandOf("COSRXアドバンスドスネイル96ムチンパワーエッセンス")).toBe("COSRX");
  });

  it("does not let a trailing clause swallow a brand that led the title", () => {
    expect(brandOf("medicube Zero Pore Pad 2.0, Korean Skincare")).toBe("medicube");
    expect(brandOf("Beauty of Joseon Relief Sun Rice + Probiotics, SPF50+")).toBe("Beauty of Joseon");
    expect(brandOf("Anua Heartleaf 77% Soothing Toner (Korean, 250ml)")).toBe("Anua");
  });

  /** The separator list is only safe while no brand name contains one. */
  it("no alias in the map contains a clause separator", () => {
    for (const a of aliasesFrom(KBEAUTY_COMPANIES)) {
      expect(a.alias, `${a.brand} would be permanently unmatchable`).not.toMatch(
        /[,;|(){}[\]"“”«»]/,
      );
    }
  });
});

/**
 * The second review pass. Every title below was reproduced against the live map
 * before the fix, and each one credits a Western product to a Korean ticker —
 * or, in the Mise-en-scène case, leaves a mapped brand permanently unreadable
 * while looking mapped.
 */
describe("collisions found by adversarial review", () => {
  const al = aliasesFrom(KBEAUTY_COMPANIES);
  const brandOf = (t: string) => attributeTitle(t, al)?.brand ?? null;

  it("does not credit Clinique's Beyond Perfecting line to LG H&H", () => {
    expect(brandOf("Clinique Beyond Perfecting Foundation + Concealer, 08 Beige, 1 fl oz")).toBeNull();
    expect(brandOf("Clinique Beyond Perfecting Super Concealer Camouflage 24 Hour Wear")).toBeNull();
  });

  it("does not read a brand out of ordinary sunscreen copy", () => {
    expect(
      brandOf("Zinc Oxide Mineral Sunscreen SPF 50, Creates a Real Barrier Against UVA and UVB Rays"),
    ).toBeNull();
    expect(brandOf("Baby Diaper Rash Cream, Forms a Real Barrier to Lock Out Wetness")).toBeNull();
  });

  it("does not credit Bite Beauty's Amuse Bouche to Shinsegae", () => {
    expect(brandOf("Bite Beauty Amuse Bouche Lipstick, Cashmere, 0.15 oz")).toBeNull();
  });

  it("does not read a supplement's 'Vitamin B Lab Tested' as a brand", () => {
    expect(brandOf("Hair Growth Vitamins with Biotin and Vitamin B Lab Tested Non-GMO 60 Capsules")).toBeNull();
  });

  /**
   * The first clause rule required whitespace on BOTH sides of a dash, so two
   * of the three common sellers' stylings walked straight through it. A slash
   * was not a separator at all.
   */
  it("breaks a clause on a one-sided dash and on a slash", () => {
    expect(brandOf("CeraVe Moisturizing Cream for Normal to Dry Skin- Lab Tested Formula, 19 oz")).toBeNull();
    expect(brandOf("Vanicream Daily Facial Moisturizer for Sensitive Skin -Lab Tested, Fragrance Free")).toBeNull();
    expect(brandOf("Korean Skincare Set for Dry Skin/Lab Tested/Cruelty Free Gift Box")).toBeNull();
  });

  it("keeps every brand whose own name carries a dash or colon", () => {
    expect(brandOf("AXIS-Y Dark Spot Correcting Glow Serum")).toBe("AXIS-Y");
    expect(brandOf("LABO-H Hair Loss Relief Shampoo")).toBe("LABO-H");
    expect(brandOf("Su:m37 Secret Essence 150ml")).toBe("Su:m37");
    expect(brandOf("ma:nyo Bifida Biome Ampoule")).toBe("ma:nyo");
    expect(brandOf("medicube AGE-R Booster Pro Device")).toBe("medicube");
    expect(brandOf("TORRIDEN Dive-In Low Molecular Hyaluronic Acid Serum")).toBe("TORRIDEN");
  });

  /** Diacritics are folded, not deleted: "Mise-en-scène" used to normalize to
   *  "mise en sc ne", which no listing produces. */
  it("reads an accented brand in the ASCII spelling Amazon actually uses", () => {
    for (const t of [
      "Mise en Scene Perfect Serum Original Hair Serum 80ml",
      "Mise-en-scene Perfect Repair Serum 70ml",
      "Mise-en-scène Perfect Serum Original 80ml",
    ]) {
      expect(brandOf(t), t).toBe("Mise-en-scène");
    }
  });

  /** Widening the separator set is only safe while no alias contains one. */
  it("no alias in the map contains a separator the normalizer would break on", () => {
    for (const a of aliasesFrom(KBEAUTY_COMPANIES)) {
      expect(a.alias, `${a.brand} would be permanently unmatchable`).not.toMatch(
        /[,;|/\\(){}[\]"“”«»]/,
      );
    }
  });
});

/**
 * NORMALIZATION MUST NOT EAT A SCRIPT.
 *
 * Folding diacritics with NFD also decomposes Hangul into Jamo and katakana
 * into base + dakuten. Neither is in the Latin combining-mark range being
 * stripped, so without recomposing they survive decomposed, fall outside KEEP,
 * and EVERY Korean and Japanese key normalizes to the empty string — silently
 * unmapping half the map while every Latin test still passes. It happened; the
 * existing script tests caught it. This is the direct guard.
 */
describe("normalization preserves every script the map is written in", () => {
  it("never reduces a real key to nothing", () => {
    for (const a of aliasesFrom(KBEAUTY_COMPANIES)) {
      expect(normalizeAlias(a.alias).replace(/\s+/g, ""), `${a.brand}: "${a.alias}"`).not.toBe("");
    }
  });

  it("keeps Hangul and katakana precomposed", () => {
    expect(normalizeAlias("달바")).toBe("달바");
    expect(normalizeAlias("메디큐브")).toBe("메디큐브");
    expect(normalizeAlias("メディキューブ")).toBe("メディキューブ");
    expect(normalizeAlias("ダルバ")).toBe("ダルバ");
  });

  it("folds a Latin diacritic to its base letter", () => {
    expect(normalizeAlias("scène")).toBe("scene");
    expect(normalizeAlias("Estée")).toBe("estee");
  });

  it("gives an alias and a title the same treatment", () => {
    for (const w of ["달바", "メディキューブ", "scène", "Su:m37", "SKIN&LAB"]) {
      expect(normalizeTitle(w).trim(), w).toBe(normalizeAlias(w));
    }
  });
});

/**
 * A NAME IS NOT ALWAYS ONE OWNER'S (2026-10-07).
 *
 * LG H&H bought Physiogel from GSK for Asia-Pacific and North America only;
 * in Europe the same name belongs to Klinge Pharma and Aristo Pharma. On a
 * European marketplace a Physiogel listing is not a K-brand listing at all, so
 * the matcher must not attribute it — finding "no owner" afterwards would
 * still count it as a K-brand slot ("parent not established").
 */
describe("territory-scoped brands", () => {
  const A = aliasesFrom(KBEAUTY_COMPANIES);
  const EU = ["UK", "DE", "FR", "ES"];
  const TITLES = [
    "PHYSIOGEL Daily Moisture Therapy Cream 150ml",
    "Physiogel Calming Relief A.I. Cream, 50 ml",
    "피지오겔 DMT 크림 150ml",
  ];

  it("reads Physiogel inside LG H&H's territory", () => {
    for (const m of ["US", "JP"]) for (const t of TITLES) expect(attributeTitle(t, A, m)?.brand, `${m} ${t}`).toBe("Physiogel");
  });

  it("does not attribute it anywhere else — not a K-brand slot", () => {
    for (const m of EU) for (const t of TITLES) expect(attributeTitle(t, A, m), `${m} ${t}`).toBeNull();
  });

  it("fails closed when the marketplace is unknown", () => {
    for (const t of TITLES) expect(attributeTitle(t, A), t).toBeNull();
  });

  it("scopes every name of the brand, Korean included, and nothing else", () => {
    const scoped = A.filter((a) => a.markets);
    expect([...new Set(scoped.map((a) => a.brand))]).toEqual(["Physiogel"]);
    expect(scoped.map((a) => a.needle).sort()).toEqual(["physiogel", "피지오겔"]);
    for (const a of scoped) expect(a.markets).toEqual(["US", "JP"]);
  });

  it("lets the next brand in the title win outside the territory", () => {
    // The scope removes Physiogel, not the listing: a bundle naming a brand
    // that IS readable on that marketplace still reads as that brand.
    const t = "Physiogel Calming Relief Cream + COSRX Snail Mucin Essence Set";
    expect(attributeTitle(t, A, "DE")?.brand).toBe("COSRX");
    expect(attributeTitle(t, A, "US")?.brand).toBe("Physiogel");
  });

  it("keys the memoized attributor by marketplace", () => {
    const attr = brandAttributor(A);
    const t = TITLES[0];
    expect(attr(t, "US")).toBe("Physiogel");
    expect(attr(t, "DE")).toBeNull();
    expect(attr(t, "US")).toBe("Physiogel");
    expect(attr(t)).toBeNull();
  });

  it("names only marketplaces the board reads", () => {
    const codes = MARKETS.map((m) => m.marketplace);
    for (const a of A) for (const m of a.markets ?? []) expect(codes, `${a.brand}: ${m}`).toContain(m);
  });
});

/**
 * ORDINARY PHRASES, the Beyond/Real Barrier rule applied to the rest of the map
 * (2026-10-07). Each name below is real and kept on record; only the matcher is
 * denied it, and each brand keeps a key that cannot occur in ordinary copy.
 */
describe("brand names that are ordinary phrases", () => {
  const A = aliasesFrom(KBEAUTY_COMPANIES);
  const brandOf = (t: string, m = "US") => attributeTitle(t, A, m)?.brand ?? null;

  it("reads Real Barrier from its own product lines, never from barrier copy", () => {
    expect(brandOf("Real Barrier Extreme Cream 50ml, Korean Barrier Moisturizer")).toBe("Real Barrier");
    expect(brandOf("REAL BARRIER Extreme Essence Toner 190ml", "UK")).toBe("Real Barrier");
    expect(brandOf("Real Barrier Aqua Soothing Gel Cream 50ml")).toBe("Real Barrier");
    expect(brandOf("Real Barrier Cicarelief Fade-in Serum")).toBe("Real Barrier");
    expect(brandOf("Real Barrier Control-T Tea Tree AC Cooling Cleansing Gel")).toBe("Real Barrier");
    expect(brandOf("Real Barrier Watery Hyal Cream")).toBe("Real Barrier");
    // Atopalm is NeoPharm's too; the longer, more specific line name wins.
    expect(brandOf("ATOPALM Real Barrier Extreme Cream 50ml")).toBe("Real Barrier");
    // Ordinary copy, including the soft-period shape a bare "Real Barrier
    // Cream" key would have assembled.
    expect(brandOf("Zinc Oxide Sunscreen SPF 50, Creates a Real Barrier Against UVA and UVB Rays")).toBeNull();
    expect(brandOf("Diaper Rash Ointment Forms a Real Barrier. Cream for Sensitive Skin")).toBeNull();
  });

  it("does not read Happy Bath, It's Skin or Dive-In out of ordinary copy", () => {
    expect(brandOf("Bubble Bath Bombs Gift Set for a Happy Bath Time, 12 Pack")).toBeNull();
    expect(brandOf("Pet Shampoo that Soothes Its Skin and Coat")).toBeNull();
    expect(brandOf("Hyaluronic Serum: Dive In to Deep Hydration")).toBeNull();
  });

  it("still reads those brands where they are named unambiguously", () => {
    expect(brandOf("해피바스 바디워시 900g")).toBe("Happy Bath");
    expect(brandOf("잇츠스킨 파워 10 포뮬라")).toBe("It's Skin");
    expect(brandOf("TORRIDEN DIVE-IN Low Molecular Hyaluronic Acid Serum")).toBe("TORRIDEN");
  });
});

/**
 * A SENTENCE BREAK ENDS A PHRASE (2026-10-07, the matcher branch's verify
 * finding). A period used to be a soft separator for every key, so a
 * multi-word key could be assembled out of the end of one sentence and the
 * start of the next: "creates a real barrier. Extreme protection SPF50+" was
 * credited to NeoPharm's Real Barrier Extreme. A full stop, '!', '?' or '…'
 * followed by a space (or ending the title), a Japanese 。！？, and the clause
 * breaks a colon or semicolon already were, now end a phrase for every key
 * with more than one word. The second half matters as much: a brand that is
 * itself written with a period (Dr.Jart+, Dr.Althea, Pra.L) still reads when
 * a title spaces it ("Dr. Jart+").
 */
describe("a sentence break ends a phrase", () => {
  const A = aliasesFrom(KBEAUTY_COMPANIES);
  const brandOf = (t: string, m = "US") => attributeTitle(t, A, m)?.brand ?? null;

  it("refuses a Real Barrier line assembled across a full stop, '!' or '?'", () => {
    for (const m of ["US", "UK"]) {
      expect(brandOf("Mineral Sunscreen Creates a Real Barrier. Extreme Protection SPF50+", m), m).toBeNull();
      expect(brandOf("Barrier Balm for Dry Hands, a real barrier. extreme cold relief", m), m).toBeNull();
    }
    expect(brandOf("Want a Real Barrier? Extreme Hydration Cream 50ml")).toBeNull();
    expect(brandOf("Finally a Real Barrier! Aqua Soothing Gel for Sunburn")).toBeNull();
    expect(brandOf("Forms a real barrier… Extreme comfort for chapped lips")).toBeNull();
  });

  it("refuses one across a spaced colon or a semicolon, as before", () => {
    expect(brandOf("Sun Cream: a Real Barrier: Extreme UV Protection")).toBeNull();
    expect(brandOf("Lip Balm; a Real Barrier; Extreme Repair")).toBeNull();
  });

  it("refuses the other multi-word keys across a sentence break too", () => {
    // "The Face Shop" is LG H&H's; "Round Lab" a Korean private company's.
    expect(brandOf("Gentle Foaming Cleanser for the Face. Shop the Full Routine")).toBeNull();
    expect(brandOf("Konjac Sponge, Soft and Round. Lab Tested for Sensitive Skin")).toBeNull();
    expect(brandOf("Exfoliating Toner for Dry Skin! Lab Tested, Fragrance Free")).toBeNull();
    // A Japanese full stop needs no space after it. (The map also keys
    // マデカクリーム alone, so the two-word key is shown on its own table.)
    const theMadeca = [{ alias: "ザ マデカクリーム", brand: "Centellian 24" }];
    expect(attributeTitle("ザ マデカクリーム 50ml", theMadeca)?.brand).toBe("Centellian 24");
    expect(attributeTitle("ザ。マデカクリーム配合の保湿ジェル", theMadeca)).toBeNull();
    expect(attributeTitle("大人気！ザ マデカクリーム！50ml", theMadeca)?.brand).toBe("Centellian 24");
  });

  it("still reads a key that sits wholly inside one sentence, whatever follows", () => {
    expect(brandOf("Real Barrier Extreme Cream 50ml. Korean Barrier Moisturizer")).toBe("Real Barrier");
    expect(brandOf("Barrier cream. Real Barrier Extreme Cream 50ml")).toBe("Real Barrier");
    expect(brandOf("Glow Serum: Propolis + Niacinamide by Beauty of Joseon.")).toBe("Beauty of Joseon");
    expect(brandOf("Beauty of Joseon. Relief Sun Rice + Probiotics SPF50+")).toBe("Beauty of Joseon");
    expect(brandOf("THE FACE SHOP Rice Water Bright Cleansing Foam! 150ml")).toBe("The Face Shop");
  });

  it("still reads the brands whose own names are written with a period, spaced or closed", () => {
    for (const t of ["Dr. Jart+ Cicapair Tiger Grass Cream", "Dr.Jart+ Cicapair Tiger Grass Cream", "Dr Jart+ Cicapair"]) {
      expect(brandOf(t), t).toBe("Dr.Jart+");
    }
    expect(brandOf("Dr. Althea 345 Relief Cream 50ml")).toBe("Dr.Althea");
    expect(brandOf("Dr. Groot Anti-Hair Loss Shampoo", "JP")).toBe("Dr.Groot");
    expect(brandOf("glam. D Bio Collagen Mask")).toBe("glam.D");
    expect(brandOf("LG Pra. L Derma LED Mask")).toBe("Pra.L");
  });

  it("keeps the prefix reading a title that opens with sentence punctuation", () => {
    expect(attributeTitle("... COSRX Snail Mucin 96% Essence", A, "US")).toMatchObject({ brand: "COSRX", basis: "prefix" });
    expect(attributeTitle("COSRX. Snail Mucin 96% Essence", A, "US")).toMatchObject({ brand: "COSRX", basis: "prefix" });
  });

  /**
   * The invariant behind the second half, over the whole map: every key reads
   * its own spelling, and a key written with sentence punctuation also reads
   * the spelling with a space after it. A key that a future edit spells with a
   * period cannot become unreadable by the rule.
   */
  it("lets every key in the map read its own spelling, spaced after its own punctuation too", () => {
    let punctuated = 0;
    for (const a of A) {
      const m = a.markets?.[0] ?? "US";
      // A key under the length floors ("VT") is in the table but never live.
      if (!attributeTitle(a.alias, [a], m)) continue;
      const spaced = a.alias.replace(/([.!?…])(?=\S)/g, "$1 ");
      if (spaced !== a.alias) punctuated++;
      for (const t of [`${a.alias} cream`, `${spaced} cream`]) {
        expect(attributeTitle(t, A, m)?.brand, `${a.brand}: "${t}"`).toBe(a.brand);
      }
    }
    // Dr.Jart+, Dr.Althea, Dr.Groot, Pra.L, glam.D and the rest: the check
    // above is not vacuous.
    expect(punctuated).toBeGreaterThanOrEqual(10);
  });

  it("works the same for a hand-built table with no precomputed needles", () => {
    const hand = [{ alias: "Real Barrier Extreme", brand: "Real Barrier" }, { alias: "Dr.Jart+", brand: "Dr.Jart+" }];
    expect(attributeTitle("Creates a Real Barrier. Extreme Protection", hand)).toBeNull();
    expect(attributeTitle("Real Barrier Extreme Cream", hand)?.brand).toBe("Real Barrier");
    expect(attributeTitle("Dr. Jart+ Ceramidin Cream", hand)?.brand).toBe("Dr.Jart+");
  });
});
