import { describe, expect, it } from "vitest";
import { aliasesFrom, attributeTitle } from "../attribution";
import { buildIndex, resolveBrand } from "../bridge";
import { KBEAUTY_COMPANIES } from "../universe";
import { CORPUS_EXPORTED_ON, MATCHER_CORPUS } from "./matcherCorpus";

/**
 * TODAY'S ATTRIBUTIONS, PINNED — slot-days per owner per marketplace over the
 * whole banked shelf (74 capture days, every node), recomputed from the
 * exported corpus with the live map.
 *
 * This is the rule "verify a matcher change against the whole banked corpus,
 * not fixtures" turned into a test. A change to `attribution.ts` or to a name
 * in `universe.ts` that moves any banked slot from one owner to another — or
 * into or out of the K-brand count — fails here with the exact owner and
 * market. If the move is intended, re-pin AFTER and say what moved and why in
 * the commit, as the 2026-10-07 pass does below.
 *
 * Owners resolve as of each listing's last banked date on its own marketplace;
 * no ownership era begins or ends inside the window, so that is the owner of
 * every one of its days.
 */
const ALIASES = aliasesFrom(KBEAUTY_COMPANIES);
const INDEX = buildIndex(KBEAUTY_COMPANIES);

const slotDays = (days: Readonly<Record<string, number>>) => Object.values(days).reduce((a, b) => a + b, 0);

function ownerTable(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [m, , last, days, title] of MATCHER_CORPUS) {
    const brand = attributeTitle(title, ALIASES, m)?.brand;
    if (!brand) continue;
    const owner = resolveBrand(INDEX, brand, last, m)?.company.id ?? "unresolved";
    const k = `${owner} ${m}`;
    out[k] = (out[k] ?? 0) + slotDays(days);
  }
  return out;
}

/** Owner × marketplace → attributed slot-days, after the 2026-10-07 pass. */
const AFTER: Record<string, number> = {
  "able-cnc US": 18, "absolv-lab DE": 110, "absolv-lab ES": 108,
  "absolv-lab FR": 86, "absolv-lab JP": 20, "absolv-lab UK": 27,
  "absolv-lab US": 89, "amorepacific DE": 98, "amorepacific ES": 34,
  "amorepacific FR": 16, "amorepacific JP": 9, "amorepacific UK": 68,
  "amorepacific US": 42, "amorepacific-holdings JP": 15, "apr DE": 360,
  "apr ES": 946, "apr FR": 756, "apr JP": 29,
  "apr UK": 791, "apr US": 673, "arencia DE": 46,
  "arencia ES": 17, "arencia FR": 14, "arencia UK": 14,
  "arencia US": 18, "beauty-selection DE": 110, "beauty-selection ES": 188,
  "beauty-selection FR": 163, "beauty-selection UK": 152, "beauty-selection US": 159,
  "benow JP": 15, "boosters US": 37, "brand501 DE": 37, "brand501 US": 7, "craver DE": 13,
  "craver US": 14, "dalba-global DE": 165, "dalba-global ES": 325,
  "dalba-global FR": 16, "dalba-global JP": 19, "dalba-global UK": 37,
  "dalba-global US": 35, "dongkook DE": 16, "dongkook ES": 79,
  "dongkook UK": 16, "dongkook US": 14, "goodai-global DE": 166,
  "goodai-global ES": 9, "goodai-global FR": 5, "goodai-global JP": 5,
  "goodai-global UK": 141, "hi-nature DE": 48, "hi-nature ES": 17,
  "hi-nature FR": 16, "hi-nature UK": 18, "ifamily-sc JP": 20,
  "laka-cosmetics JP": 10, "lg-hnh JP": 2, "living-earth US": 18, "loccitane DE": 25,
  "loccitane ES": 118, "loccitane FR": 228, "loccitane UK": 9,
  "manyo JP": 5, "meditherapy US": 89, "memebox US": 10, "pfd ES": 48,
  "rael DE": 44, "the-founders DE": 162, "the-founders ES": 69,
  "the-founders JP": 112, "the-founders UK": 27, "the-founders US": 255,
  "the-pure-lab DE": 44, "the-pure-lab ES": 90, "the-pure-lab FR": 81,
  "the-pure-lab UK": 18, "the-pure-lab US": 83,
  "vt JP": 50,
};

/**
 * What the 2026-10-07 matcher pass moved, against HEAD c41a51a on the same
 * corpus (HEAD = AFTER + this). One listing, four slot-days, one owner: the
 * Weleda "SkinFood Light" listing on Amazon DE's Facial skin care ladder,
 * which HEAD credited to Skinfood and so to Goodai Global. Nothing else moved
 * — measured over all 43,095 banked slots, not only this corpus.
 *
 * The sentence-break rule that followed the same day (a multi-word key is not
 * assembled across ". ", "! ", "? " — `SENTENCE_END` in attribution.ts) moved
 * nothing further: re-measured against 31e775a over the same 43,095 slots and
 * all 1,678 banked (marketplace, title) variants, 0 owner rows, 0 listings and
 * 0 matched keys or prefix readings changed. So AFTER stands as pinned.
 */
const HEAD_MINUS_AFTER: Record<string, number> = { "goodai-global DE": 4 };

/**
 * The 2026-10-21 pass (BIOHEAL BOH's Japanese name, バイオヒールボ) moves
 * nothing here, and the corpus stays the 2026-10-07 export it says it is:
 * Amazon.co.jp B0D82F2CXR, titled by the brand in katakana only, was first
 * banked with a title on 2026-10-15 (kb_asin_obs: JP Beauty 15, 20 and 21 Oct,
 * Facial skin care 21 Oct), so its slots to 7 Oct were untitled on the export.
 * The board counts them today only because it hydrates earlier untitled slots
 * from kb_asin retroactively. The gain is pinned on the real banked title in
 * attribution.test.ts ("BIOHEAL BOH's Japanese name"); checked over every
 * banked title (1,973 kb_asin, 149 earlier kb_asin_obs versions): 1 gained,
 * 0 lost, 0 moved to another owner.
 */

/**
 * The 2026-11-21 universe pass moves slots between owners and changes no
 * match: MEDITHERAPY and Dr.Melaxin left "Parent not established" for the
 * companies that sell them, with their keys unchanged. Every slot-day moved
 * is one the unresolved bucket held — DE 37 (Dr.Melaxin) to Brand501, US 96
 * to Brand501 7 (Dr.Melaxin) and Meditherapy 89 — so the K-brand total and
 * every other owner stand. LAKA followed the same day (JP 10, to Laka
 * Cosmetics), which leaves the bucket holding no banked slot. hince's 100% era
 * from 2026-11-10 starts after the corpus window, so LG H&H JP stays 2.
 */
const UNRESOLVED_BEFORE_2026_11_21: Record<string, number> = { "unresolved-indie DE": 37, "unresolved-indie JP": 10, "unresolved-indie US": 96 };

describe(`banked attributions (corpus exported ${CORPUS_EXPORTED_ON})`, () => {
  it("credits each owner on each marketplace exactly the pinned slot-days", () => {
    expect(ownerTable()).toEqual(AFTER);
  });

  it("moved exactly one listing against HEAD, out of Goodai Global on DE", () => {
    const moved = MATCHER_CORPUS.filter(([m, , , , t]) => !attributeTitle(t, ALIASES, m));
    // Two listings in the corpus attribute to nothing now: the near miss that
    // never attributed (Weleda's "Skin Food" on UK, two tokens) and the one
    // this pass took back.
    expect(moved.map(([m, asin]) => `${m} ${asin}`).sort()).toEqual(["DE B07JK519V7", "UK B000ORV3NC"]);
    const de = moved.find(([m]) => m === "DE")!;
    expect(de[4]).toMatch(/^WELEDA Skin Food Light/);
    expect(slotDays(de[3])).toBe(HEAD_MINUS_AFTER["goodai-global DE"]);
    const total = Object.values(AFTER).reduce((a, b) => a + b, 0);
    expect(total).toBe(8063);
    expect(total + Object.values(HEAD_MINUS_AFTER).reduce((a, b) => a + b, 0)).toBe(8067);
  });

  it("moved only the unresolved bucket's MEDITHERAPY, Dr.Melaxin and LAKA slots on 2026-11-21, to their sellers", () => {
    const moved = AFTER["brand501 DE"] + AFTER["brand501 US"] + AFTER["meditherapy US"] + AFTER["laka-cosmetics JP"];
    expect(moved).toBe(Object.values(UNRESOLVED_BEFORE_2026_11_21).reduce((a, b) => a + b, 0));
    expect(AFTER["brand501 DE"]).toBe(UNRESOLVED_BEFORE_2026_11_21["unresolved-indie DE"]);
    expect(AFTER["brand501 US"] + AFTER["meditherapy US"]).toBe(UNRESOLVED_BEFORE_2026_11_21["unresolved-indie US"]);
    expect(AFTER["laka-cosmetics JP"]).toBe(UNRESOLVED_BEFORE_2026_11_21["unresolved-indie JP"]);
    expect(Object.keys(AFTER).filter((k) => k.startsWith("unresolved"))).toEqual([]);
  });

  it("holds no BIOHEAL BOH title: its listing was first titled after the export, so the 2026-10-21 key moves nothing here", () => {
    expect(MATCHER_CORPUS.some(([, asin]) => asin === "B0D82F2CXR")).toBe(false);
    expect(MATCHER_CORPUS.filter(([m, , , , t]) => attributeTitle(t, ALIASES, m)?.brand === "BIOHEAL BOH")).toEqual([]);
  });

  it("banks no Physiogel listing yet, so its territory moves nothing today", () => {
    // The scope exists for the category lists (European moisturiser and sun
    // lists, where Physiogel is a pharmacy staple), not for anything banked.
    expect(MATCHER_CORPUS.some(([, , , , t]) => /physiogel/i.test(t))).toBe(false);
  });

  it("holds every listing the map attributes, so the table is the whole banked count", () => {
    for (const [m, asin, last, days, title] of MATCHER_CORPUS) {
      expect(last <= CORPUS_EXPORTED_ON, asin).toBe(true);
      expect(slotDays(days), asin).toBeGreaterThan(0);
      expect(title.length, asin).toBeGreaterThan(0);
      expect(["US", "UK", "DE", "FR", "ES", "JP"], asin).toContain(m);
    }
  });
});
