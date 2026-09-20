import { describe, expect, it } from "vitest";
import { koreaIsOriginClaim, rankCandidates, tierOf, type CandidateSlot } from "../candidates";
import { aliasesFrom, attributeTitle } from "../attribution";
import { KBEAUTY_COMPANIES } from "../universe";

/**
 * Titles below are REAL, taken from live captures. The point of using real ones
 * is that the hard cases here are the ones that actually occurred: a Korean
 * brand whose title says nothing about Korea, and a French pharmacy brand whose
 * title says "Centella Asiatica" (La Roche-Posay).
 *
 * ERBORIAN GRADUATED. It was this file's canonical unmapped Korean brand — the
 * queue surfaced it at FR #13 for 27 of 30 days, and in Sept 2026 it was
 * researched, found to belong to the L'Occitane group, and added to the map. So
 * it now serves the opposite role here, as a title that must NOT be proposed,
 * and Sungboon Editor takes over as the unmapped case. That swap is the queue
 * working: a fixture moving from one side of this file to the other is what
 * success looks like.
 */
const SUNGBOON = "Sungboon Editor Green Tomato Centella Calming Serum 50ml";
const ERBORIAN_CC =
  "Erborian - CC Crème à la Centella Asiatica - Maquillage et Soin Illuminateur du Teint";
const LRP_CICAPLAST =
  "La Roche-Posay Cicaplast Balm B5 Skin Barrier Repair Cream with Centella Asiatica";
const MAYBELLINE = "Maybelline New York Sky High Mascara für extreme Länge & volles Volumen";
const DALBA = "d'alba Piedmont Trufa Blanca Double Serum Spray Facial Hidratante";

const slot = (o: Partial<CandidateSlot> & { asin: string }): CandidateSlot => ({
  marketplace: "US",
  node: "beauty",
  date: "2026-07-26",
  rank: 50,
  ...o,
});

/** The real predicate, built from the real universe map. */
const aliases = aliasesFrom(KBEAUTY_COMPANIES);
const isKnown = (t: string) => attributeTitle(t, aliases) != null;

describe("rankCandidates", () => {
  it("never proposes a SKU that already resolves to a mapped brand", () => {
    // Both of these are now mapped — d'Alba always was, Erborian since Sept 2026.
    const r = rankCandidates(
      [
        slot({ asin: "B0DALBA0001", title: DALBA }),
        slot({ asin: "B0ERBOR0001", title: ERBORIAN_CC }),
        slot({ asin: "B0SUNGB0001", title: SUNGBOON }),
      ],
      isKnown,
    );
    expect(r.knownSkus).toBe(2);
    expect(r.candidates.map((c) => c.asin)).toEqual(["B0SUNGB0001"]);
  });

  it("counts bare slots separately — they cannot be judged, so they are not candidates", () => {
    const r = rankCandidates(
      [slot({ asin: "B0BARE00001" }), slot({ asin: "B0SUNGB0001", title: SUNGBOON })],
      isKnown,
    );
    expect(r.bareSlots).toBe(1);
    expect(r.scannedSlots).toBe(1);
    expect(r.candidates).toHaveLength(1);
  });

  it("groups one ASIN across marketplaces into a single candidate", () => {
    const r = rankCandidates(
      [
        slot({ asin: "B0SUNGB0001", title: SUNGBOON, marketplace: "FR", rank: 21 }),
        slot({ asin: "B0SUNGB0001", title: SUNGBOON, marketplace: "ES", rank: 27 }),
      ],
      isKnown,
    );
    expect(r.candidates).toHaveLength(1);
    expect(r.candidates[0].markets).toEqual(["ES", "FR"]);
    expect(r.candidates[0].bestRank).toBe(21);
    expect(r.candidates[0].bestMarket).toBe("FR");
    expect(r.candidates[0].sightings).toBe(2);
    expect(r.candidates[0].days).toBe(1);
  });

  it("counts DISTINCT capture dates as persistence, not raw sightings", () => {
    const r = rankCandidates(
      [
        slot({ asin: "B0X", title: SUNGBOON, marketplace: "FR", date: "2026-07-26" }),
        slot({ asin: "B0X", title: SUNGBOON, marketplace: "ES", date: "2026-07-26" }),
        slot({ asin: "B0X", title: SUNGBOON, marketplace: "FR", date: "2026-07-27" }),
      ],
      isKnown,
    );
    expect(r.candidates[0].days).toBe(2);
    expect(r.candidates[0].sightings).toBe(3);
    expect(r.dates).toEqual(["2026-07-27", "2026-07-26"]);
  });

  /**
   * THE LOAD-BEARING ORDERING RULE. A flat weighted sum ranked a #1 Maybelline
   * above a #64 Erborian, because 100 ranks of position outweighed one
   * formulation hint. Rank must order within a tier and never across one — the
   * queue exists to surface possible Korean brands, and a chart-topping mascara
   * is not a better lead than a mid-ladder Korean one.
   */
  it("never lets a signal-free #1 outrank a signalled #64", () => {
    const r = rankCandidates(
      [
        slot({ asin: "B0MAYBE0001", title: MAYBELLINE, marketplace: "DE", rank: 1 }),
        slot({ asin: "B0SUNGB0002", title: SUNGBOON, marketplace: "FR", rank: 64 }),
      ],
      isKnown,
    );
    expect(r.candidates[0].asin).toBe("B0SUNGB0002");
    expect(r.candidates[0].tier).toBe(1);
    expect(r.candidates[1].tier).toBe(0);
  });

  it("ranks evidence of Korea above a formulation hint", () => {
    const r = rankCandidates(
      [
        slot({ asin: "B0WEAK00001", title: LRP_CICAPLAST, rank: 3 }),
        slot({ asin: "B0STRONG001", title: "Jumiso Korean Sheet Mask Set", rank: 90 }),
      ],
      isKnown,
    );
    expect(r.candidates[0].asin).toBe("B0STRONG001");
    expect(r.candidates[0].strong).toContain("Korea");
    expect(r.candidates[1].tier).toBe(1);
  });

  it("treats Hangul in a title as strong evidence", () => {
    // Deliberately NOT a mapped brand — "아누아" would resolve to Anua and be
    // filtered out before scoring, which would test nothing.
    const r = rankCandidates([slot({ asin: "B0HAN000001", title: "가나다 수분 크림 250ml" })], isKnown);
    expect(r.candidates[0].strong).toContain("Hangul");
    expect(r.candidates[0].tier).toBe(2);
  });

  it("detects Korea across the collected locales, not just English", () => {
    for (const t of [
      "Crème coréenne à la Centella",
      "Serum coreano de caracol",
      "Koreanische Gesichtsmaske",
      "Made in Korea Facial Essence",
    ]) {
      const r = rankCandidates([slot({ asin: "B0LOCALE001", title: t })], isKnown);
      expect(r.candidates[0].strong, t).toContain("Korea");
      expect(r.candidates[0].tier, t).toBe(2);
    }
  });

  /**
   * `\b` is ASCII-only, so an accented letter reads as a word boundary and
   * `\bcorée\w*\b` matched inside French "décorée" — a decorated candle scored
   * as evidence of Korea, in the highest-confidence tier. Unicode boundaries fix
   * it without losing the inflected forms that make the signal work at all.
   */
  it("does not read Korea out of unrelated accented words", () => {
    for (const t of ["Bougie décorée à la main", "Boîte décorée pour cadeaux", "Corps décoré"]) {
      const r = rankCandidates([slot({ asin: "B0FALSE0001", title: t })], isKnown);
      expect(r.candidates[0].strong, t).not.toContain("Korea");
    }
  });

  /**
   * THE LOCALE RULE. The same ASIN is titled differently in every marketplace
   * and only some of those titles say "coreano"/"coréen" — both Centellian 24
   * and Mizon were found by their SPANISH titles alone. Judging one title per
   * ASIN made the outcome depend on which row the database returned first.
   */
  it("unions signals across every locale, not just the first row seen", () => {
    const forwards = rankCandidates(
      [
        slot({ asin: "B0MULTI0001", title: "Madeca Crema Time Reverse 50ml", marketplace: "DE", rank: 61 }),
        slot({ asin: "B0MULTI0001", title: "Madeca Crema Time Reverse, cuidado de la piel coreano", marketplace: "ES", rank: 70 }),
      ],
      isKnown,
    );
    const backwards = rankCandidates(
      [
        slot({ asin: "B0MULTI0001", title: "Madeca Crema Time Reverse, cuidado de la piel coreano", marketplace: "ES", rank: 70 }),
        slot({ asin: "B0MULTI0001", title: "Madeca Crema Time Reverse 50ml", marketplace: "DE", rank: 61 }),
      ],
      isKnown,
    );
    for (const r of [forwards, backwards]) {
      expect(r.candidates).toHaveLength(1);
      expect(r.candidates[0].strong).toContain("Korea");
      expect(r.candidates[0].tier).toBe(2);
      // The shown title must be the one carrying the evidence, and the link
      // follows the shown title — never the best-ranked market.
      expect(r.candidates[0].titleMarket).toBe("ES");
      expect(r.candidates[0].title).toContain("coreano");
      expect(r.candidates[0].bestMarket).toBe("DE");
    }
  });

  it("treats a SKU known in ANY locale as known, never queueing it from another", () => {
    const r = rankCandidates(
      [
        slot({ asin: "B0DALBA0001", title: "Doppelserum Weisse Trüffel 100ml", marketplace: "DE" }),
        slot({ asin: "B0DALBA0001", title: DALBA, marketplace: "ES" }),
      ],
      isKnown,
    );
    expect(r.knownSkus).toBe(1);
    expect(r.candidates).toHaveLength(0);
    expect(r.unmappedSkus).toBe(0);
  });

  it("counts SKUs and slots in separate units so a ratio never mixes them", () => {
    // One product, five marketplace-days. That is ONE unmapped SKU.
    const spread = ["US", "UK", "DE", "FR", "ES"].map((m) =>
      slot({ asin: "B0SPREAD001", title: MAYBELLINE, marketplace: m }),
    );
    const r = rankCandidates(spread, isKnown);
    expect(r.scannedSlots).toBe(5);
    expect(r.unmappedSkus).toBe(1);
    expect(r.candidates).toHaveLength(1);
  });

  it("tierOf ranks evidence over hints over nothing", () => {
    expect(tierOf(["Korea"], [])).toBe(2);
    expect(tierOf(["Korea"], ["ginseng"])).toBe(2);
    expect(tierOf([], ["ginseng"])).toBe(1);
    expect(tierOf([], [])).toBe(0);
  });

  /** La Roche-Posay is the false positive the tiering has to tolerate: it is
   *  correctly surfaced as a weak lead and correctly NOT called Korean. */
  it("marks an ingredient-only match as a hint, never as evidence", () => {
    const r = rankCandidates([slot({ asin: "B0LRP000001", title: LRP_CICAPLAST })], isKnown);
    expect(r.candidates[0].strong).toEqual([]);
    expect(r.candidates[0].weak).toContain("centella/cica");
    expect(r.candidates[0].tier).toBe(1);
  });

  it("reports the signalled subset, since most unrecognised SKUs are simply not K-beauty", () => {
    const r = rankCandidates(
      [
        slot({ asin: "B01", title: MAYBELLINE }),
        slot({ asin: "B02", title: "The Ordinary Glycolic Acid 7% Exfoliating Toner" }),
        slot({ asin: "B03", title: SUNGBOON }),
      ],
      isKnown,
    );
    expect(r.candidates).toHaveLength(3);
    expect(r.signalled).toBe(1);
  });

  /**
   * Truncation must only ever drop noise. Because the sort is tier-first, a
   * signalled candidate cannot be pushed out by unsignalled ones no matter how
   * many there are — on live data 164 candidates were held back and all six
   * signalled ones survived. If the sort ever became a flat score, a busy day
   * could silently truncate the only lead worth reading.
   */
  it("never truncates a signalled candidate while keeping an unsignalled one", () => {
    const noise = Array.from({ length: 40 }, (_, i) =>
      slot({ asin: `B0NOISE${String(i).padStart(3, "0")}`, title: `Plain Beauty Item ${i}`, rank: 1 }),
    );
    const lead = slot({ asin: "B0LEAD00001", title: "Nacific Korean Snail Repair Cream", rank: 99 });
    const r = rankCandidates([...noise, lead], isKnown, 5);
    expect(r.candidates).toHaveLength(5);
    expect(r.candidates[0].asin).toBe("B0LEAD00001");
    expect(r.truncated).toBe(36);
  });

  it("truncates to the limit and says how many it held back", () => {
    const slots = Array.from({ length: 10 }, (_, i) =>
      slot({ asin: `B0000000${i}0`, title: `Generic Beauty Product ${i}`, rank: i + 1 }),
    );
    const r = rankCandidates(slots, isKnown, 4);
    expect(r.candidates).toHaveLength(4);
    expect(r.truncated).toBe(6);
  });

  it("backfills an image from a later sighting when the first slot had none", () => {
    const r = rankCandidates(
      [
        slot({ asin: "B0IMG000001", title: SUNGBOON, marketplace: "FR" }),
        slot({ asin: "B0IMG000001", title: SUNGBOON, marketplace: "ES", image: "https://img/x.jpg" }),
      ],
      isKnown,
    );
    expect(r.candidates[0].image).toBe("https://img/x.jpg");
  });

  it("returns an empty, honest report for an empty window", () => {
    const r = rankCandidates([], isKnown);
    expect(r).toMatchObject({
      candidates: [],
      scannedSlots: 0,
      bareSlots: 0,
      knownSkus: 0,
      unmappedSkus: 0,
      signalled: 0,
      truncated: 0,
      dates: [],
    });
  });
});

/**
 * Origin claim vs marketing positioning.
 *
 * Titles are REAL, from a live 7-day window. Western brands increasingly market
 * K-beauty positioning, and their wording explicitly disclaims origin — four of
 * the nine top-tier rows were L'Oréal and a generic seller riding the trend,
 * sitting alongside the genuine finds they were burying.
 */
describe("Korea signal — origin claim vs 'inspired by'", () => {
  const INSPIRED = [
    "L'Oreal Paris Glass Skin Hydrogel Face Masks, Korean Inspired, 4 Pcs | Korean Inspired Skincare",
    "L'Oréal Paris Revitalift Filler Sérum, molécules hydratantes, Inspiré de la science coréenne",
    "L'Oreal Paris Glass Skin Moisturiser, Revitalift Filler Liquid Cream 50ml | Korean Skincare Inspired",
  ];
  /**
   * The WORDING is what is under test here, and it is verbatim from live
   * Erborian and Centellian 24 listings. Both brands have since been mapped, so
   * their real titles would now be filtered before scoring and would test
   * nothing — the brand token is therefore an unmapped Korean brand carrying
   * the same claim. `ORIGIN_REAL` keeps the untouched titles for the pure
   * wording check, which is where their realness earns its keep.
   */
  const ORIGIN_REAL = [
    "Erborian - BB Crème au Ginseng 5-en-1 - Protection Solaire SPF 20 - Soin Cosmétique Coréen",
    "Erborian - CC Crème con Centella Asiática - Protección Solar SPF 30 - Cosmética Coreana",
    "CENTELLIAN 24 Madeca Crema Time Reverse (50 ml) - reduce arrugas, cuidado de la piel coreano",
  ];
  const ORIGIN = [
    "Dear Klairs - BB Crème au Ginseng 5-en-1 - Protection Solaire SPF 20 - Soin Cosmétique Coréen",
    "Mary&May - CC Crème con Centella Asiática - Protección Solar SPF 30 - Cosmética Coreana",
    "Nacific Crema Time Reverse (50 ml) - reduce arrugas, cuidado de la piel coreano",
  ];

  it("demotes 'Korean-inspired' to a hint — it is a claim of NOT being Korean", () => {
    for (const t of INSPIRED) {
      expect(koreaIsOriginClaim(t), t.slice(0, 40)).toBe(false);
      const r = rankCandidates([slot({ asin: "B0INSPIRED1", title: t })], isKnown);
      expect(r.candidates[0].strong, t.slice(0, 40)).not.toContain("Korea");
      expect(r.candidates[0].weak).toContain("Korea (inspired-by)");
      expect(r.candidates[0].tier).toBe(1);
    }
  });

  it("reads a genuine origin claim in every collected locale", () => {
    // Untouched live titles — the wording is the subject.
    for (const t of ORIGIN_REAL) expect(koreaIsOriginClaim(t), t.slice(0, 40)).toBe(true);
  });

  it("keeps a genuine origin claim as top-tier evidence", () => {
    for (const t of ORIGIN) {
      expect(koreaIsOriginClaim(t), t.slice(0, 40)).toBe(true);
      const r = rankCandidates([slot({ asin: "B0ORIGIN001", title: t })], isKnown);
      expect(r.candidates[0].strong, t.slice(0, 40)).toContain("Korea");
      expect(r.candidates[0].tier).toBe(2);
    }
  });

  it("one unqualified mention still counts — a distant 'inspired' does not disclaim it", () => {
    const t =
      "Made in Korea, authentic hanbang formula, 250ml. Not to be confused with Korean-inspired dupes.";
    expect(koreaIsOriginClaim(t)).toBe(true);
    const r = rankCandidates([slot({ asin: "B0BOTH00001", title: t })], isKnown);
    expect(r.candidates[0].tier).toBe(2);
  });

  it("ranks a real Korean brand above a Korean-inspired Western one", () => {
    const r = rankCandidates(
      [
        slot({ asin: "B0LOREAL001", title: INSPIRED[0], marketplace: "UK", rank: 3 }),
        slot({ asin: "B0KOREAN001", title: ORIGIN[0], marketplace: "FR", rank: 74 }),
      ],
      isKnown,
    );
    expect(r.candidates[0].asin).toBe("B0KOREAN001");
    expect(r.candidates[1].asin).toBe("B0LOREAL001");
  });
});

describe("more than one browse node", () => {
  it("counts a SKU on two ladders on the same day in one market as ONE sighting", () => {
    const r = rankCandidates(
      [
        slot({ asin: "B1", title: MAYBELLINE, node: "beauty", rank: 10 }),
        slot({ asin: "B1", title: MAYBELLINE, node: "beauty/face", rank: 4 }),
      ],
      isKnown,
    );
    const c = r.candidates[0];
    expect(c.sightings).toBe(1);
    expect(c.days).toBe(1);
    expect(c.markets).toEqual(["US"]);
    expect(c.nodes).toEqual(["beauty", "beauty/face"]);
    // Two slot rows were still scanned — the slot count is not a SKU count.
    expect(r.scannedSlots).toBe(2);
    expect(r.nodes).toEqual(["beauty", "beauty/face"]);
  });

  it("ranks a SKU by the ROOT ladder when it charts there, never by the easier sub-node", () => {
    const r = rankCandidates(
      [
        slot({ asin: "B1", title: MAYBELLINE, node: "beauty", rank: 70 }),
        slot({ asin: "B1", title: MAYBELLINE, node: "beauty/face", rank: 3 }),
      ],
      isKnown,
    );
    const c = r.candidates[0];
    expect(c.bestRank).toBe(70);
    expect(c.bestNode).toBe("beauty");
  });

  it("ranks a sub-node-only SKU in its own ladder and says which", () => {
    const r = rankCandidates([slot({ asin: "B1", title: MAYBELLINE, node: "beauty/face", rank: 3 })], isKnown);
    const c = r.candidates[0];
    expect(c.bestRank).toBe(3);
    expect(c.bestNode).toBe("beauty/face");
    expect(c.nodes).toEqual(["beauty/face"]);
  });

  it("surfaces a signalled SKU that charts ONLY in the sub-node — the gap this closes", () => {
    const r = rankCandidates(
      [
        slot({ asin: "KNOWN", title: DALBA, node: "beauty", rank: 5 }),
        // A real Korean brand the map does not carry. Verified unmapped against
        // the live universe — a title the map already knows would be filtered
        // before scoring and would test nothing.
        slot({ asin: "NEW1", title: "Sungboon Editor Green Tomato Serum, Korean skincare", node: "beauty/face", rank: 12 }),
      ],
      isKnown,
    );
    expect(r.knownSkus).toBe(1);
    expect(r.unmappedSkus).toBe(1);
    expect(r.candidates[0].asin).toBe("NEW1");
    expect(r.candidates[0].tier).toBe(2);
    expect(r.candidates[0].bestNode).toBe("beauty/face");
  });

  it("still reports a single-node scan as one node", () => {
    const r = rankCandidates([slot({ asin: "B1", title: MAYBELLINE })], isKnown);
    expect(r.nodes).toEqual(["beauty"]);
    expect(r.candidates[0].nodes).toEqual(["beauty"]);
  });
});

describe("ranks never cross ladders", () => {
  const strongTitle = "Sungboon Editor Green Tomato Serum, Korean skincare";
  const otherStrong = "Hanbit Ginseng Glow Serum, Korean skincare 50ml";

  it("does not let an easy sub-node rank outscore a root rank on the same evidence", () => {
    const r = rankCandidates(
      [
        // Identical evidence, markets and days; only the ladder differs.
        slot({ asin: "SUB", title: strongTitle, node: "beauty/face", rank: 1 }),
        slot({ asin: "ROOT", title: otherStrong, node: "beauty", rank: 80 }),
      ],
      isKnown,
    );
    expect(r.candidates.map((c) => c.asin)).toEqual(["ROOT", "SUB"]);
    // The sub-node candidate's #1 contributed nothing to its score.
    expect(r.candidates.find((c) => c.asin === "SUB")!.score).toBeLessThan(
      r.candidates.find((c) => c.asin === "ROOT")!.score,
    );
  });

  it("still orders two root-ladder candidates by rank", () => {
    const r = rankCandidates(
      [
        slot({ asin: "LOW", title: strongTitle, node: "beauty", rank: 90 }),
        slot({ asin: "HIGH", title: otherStrong, node: "beauty", rank: 2 }),
      ],
      isKnown,
    );
    expect(r.candidates[0].asin).toBe("HIGH");
  });

  it("reports per-node coverage in days, not mere presence", () => {
    const r = rankCandidates(
      [
        slot({ asin: "A1", title: strongTitle, node: "beauty", date: "2026-09-18" }),
        slot({ asin: "A1", title: strongTitle, node: "beauty", date: "2026-09-19" }),
        slot({ asin: "A1", title: strongTitle, node: "beauty", date: "2026-09-20" }),
        slot({ asin: "A1", title: strongTitle, node: "beauty/face", date: "2026-09-20" }),
      ],
      isKnown,
    );
    expect(r.nodes).toEqual(["beauty", "beauty/face"]);
    expect(r.nodeDays).toEqual({ beauty: 3, "beauty/face": 1 });
  });
});

/**
 * Japanese marks "Korean-STYLE" with a suffix rather than a word, and attaches
 * it to the end of the noun PHRASE: 韓国コスメ風 and 韓国スキンケア系 are both claims
 * that the product is NOT Korean, exactly like "Korean-inspired" in English.
 * Anchoring the suffix to 韓国 itself would have caught only the bare 韓国風.
 */
describe("Japanese origin claim versus Korean-style positioning", () => {
  const ORIGIN = ["【公式】ANUA ドクダミ77トナー 韓国コスメ", "韓国製 スキンケア セラム", "Made in Korea, 韓国コスメ"];
  const STYLE = ["韓国風メイク リップティント", "韓国コスメ風 チーク", "韓国スキンケア系 クリーム", "韓国っぽいメイクが叶う アイシャドウ", "韓国インスパイア フェイスパック"];

  for (const t of ORIGIN) {
    it(`reads an origin claim: ${t.slice(0, 24)}`, () => {
      expect(koreaIsOriginClaim(t)).toBe(true);
    });
  }

  for (const t of STYLE) {
    it(`demotes positioning: ${t.slice(0, 24)}`, () => {
      expect(koreaIsOriginClaim(t)).toBe(false);
    });
  }

  it("demotes the Korea signal to a hint on a Japanese style claim", () => {
    const r = rankCandidates([slot({ asin: "JPSTYLE001", title: "韓国風メイク リップティント 日本製" })], isKnown);
    expect(r.candidates[0].strong).not.toContain("Korea (JP)");
    expect(r.candidates[0].weak).toContain("Korea (inspired-by)");
    expect(r.candidates[0].tier).toBe(1);
  });

  it("treats a Japanese origin claim as strong evidence", () => {
    const r = rankCandidates([slot({ asin: "JPORIGIN01", title: "シカクリーム 韓国コスメ 正規品 50ml" })], isKnown);
    expect(r.candidates[0].strong).toContain("Korea (JP)");
    expect(r.candidates[0].tier).toBe(2);
  });

  it("does not read centella out of an unrelated katakana compound", () => {
    // シカ is a substring of ブラシカバー (brush cover). ツボクサ is the real term.
    const r = rankCandidates([slot({ asin: "JPBRUSH001", title: "ブラシカバー 化粧筆 収納 5枚組" })], isKnown);
    expect(r.candidates[0].weak).not.toContain("centella/cica");
    expect(r.candidates[0].tier).toBe(0);
  });
});
