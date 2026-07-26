import { describe, expect, it } from "vitest";
import { aliasesFrom, attributeTitle, normalizeTitle } from "../attribution";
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
