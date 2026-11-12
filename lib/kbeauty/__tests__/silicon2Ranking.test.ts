import { describe, expect, it } from "vitest";
import {
  SILICON2_PERIODS,
  SILICON2_TOP10,
  allPeriods,
  brandTrajectory,
  rankedBrands,
  silicon2Universe,
  slotsByPeriod,
} from "../silicon2Ranking";

/**
 * TRANSCRIPTION QA. The ranks in silicon2Ranking.ts were read off an IR slide
 * by eye. The slide ALSO prints a ▲/▼/– arrow next to every brand, which is
 * redundant information — so transcribing the arrows separately and asserting
 * the DERIVED movement matches them is an independent check on the ranks. If a
 * rank was misread, at least one arrow will disagree.
 */
const SLIDE_ARROWS: Record<string, Record<string, "up" | "down" | "flat" | "entry">> = {
  "2023": {
    "Beauty of Joseon": "up", COSRX: "down", "Pyunkang Yul": "flat", heimish: "up",
    "SOME BY MI": "down", Anua: "entry", "rom&nd": "up", TOCOBO: "entry",
    "Round Lab": "entry", SKIN1004: "entry",
  },
  "2024": {
    "Beauty of Joseon": "flat", Anua: "up", COSRX: "down", "Round Lab": "up",
    TOCOBO: "up", TIRTIR: "entry", SKIN1004: "up", "Pyunkang Yul": "down",
    heimish: "down", numbuzin: "entry",
  },
  "2025": {
    "Beauty of Joseon": "flat", medicube: "entry", Anua: "down", "Dr.Althea": "entry",
    Biodance: "entry", SKIN1004: "up", "Round Lab": "down", TOCOBO: "down",
    COSRX: "down", "d'Alba": "entry",
  },
  "1Q2026": {
    medicube: "up", "Beauty of Joseon": "down", "Dr.Althea": "up", Biodance: "up",
    Anua: "down", celimax: "entry", "Round Lab": "flat", COSRX: "up",
    TOCOBO: "down", SKIN1004: "down",
  },
  // 2Q26 Results deck (2026-08-13), p.6 — printed glyphs, transcribed verbatim.
  // Round Lab is printed ▲ while ranked #7 in both 1Q2026 and 2Q2026.
  "2Q2026": {
    medicube: "flat", "Beauty of Joseon": "flat", "Dr.Althea": "flat", Biodance: "flat",
    Anua: "flat", COSRX: "up", "Round Lab": "up", SKIN1004: "up",
    celimax: "down", TOCOBO: "down",
  },
};

/**
 * The one place the slide disagrees with itself. Kept as an explicit, tested
 * exception rather than silently excluded, because it is the whole argument for
 * deriving movement from ranks instead of transcribing arrows: a glyph can be
 * wrong on a slide; a rank comparison cannot.
 */
const KNOWN_SLIDE_GLYPH_ERRORS: Record<string, Record<string, "up" | "down" | "flat">> = {
  "2Q2026": { "Round Lab": "flat" }, // printed ▲, actually #7 → #7
};

describe("transcription cross-check against the slide's own arrows", () => {
  for (const period of ["2023", "2024", "2025", "1Q2026", "2Q2026"] as const) {
    it(`${period}: every derived movement matches the printed arrow (or a documented glyph error)`, () => {
      const exceptions = KNOWN_SLIDE_GLYPH_ERRORS[period] ?? {};
      for (const b of rankedBrands(period)) {
        const printed = SLIDE_ARROWS[period][b.brand];
        expect(printed, `${b.brand} missing from transcribed arrows`).toBeDefined();
        const derived =
          b.move === "new" || b.move === "reentry" ? "entry" : b.move;
        if (b.brand in exceptions) {
          // The derivation must be what the ranks say, and it must actually
          // differ from the print — otherwise the exception is stale.
          expect(derived, `${period} ${b.brand} derived`).toBe(exceptions[b.brand]);
          expect(printed, `${period} ${b.brand}: exception no longer needed`).not.toBe(derived);
          continue;
        }
        expect(derived, `${period} ${b.brand} (rank ${b.rank}, prev ${b.prevRank})`).toBe(printed);
      }
    });
  }

  it("has no exceptions that the slide arrows no longer disagree with", () => {
    for (const [period, ex] of Object.entries(KNOWN_SLIDE_GLYPH_ERRORS)) {
      for (const brand of Object.keys(ex)) {
        expect(SLIDE_ARROWS[period]?.[brand], `${period} ${brand}`).toBeDefined();
      }
    }
  });
});

describe("table integrity", () => {
  it("every period has exactly 10 ranked brands", () => {
    for (const p of SILICON2_PERIODS) expect(SILICON2_TOP10[p], p).toHaveLength(10);
  });

  it("no brand appears twice within a period", () => {
    for (const p of SILICON2_PERIODS) {
      expect(new Set(SILICON2_TOP10[p]).size, p).toBe(10);
    }
  });

  it("covers 21 distinct brands across five periods", () => {
    expect(silicon2Universe()).toHaveLength(21);
  });
});

describe("derived movement", () => {
  it("the first period is a baseline, not ten debuts — there is no prior to compare against", () => {
    expect(rankedBrands("2022").every((b) => b.move === "baseline")).toBe(true);
    expect(rankedBrands("2022").every((b) => b.delta === null)).toBe(true);
    expect(rankedBrands("2022").some((b) => b.isEntry)).toBe(false);
  });

  it("still reports a debut in any later period", () => {
    expect(rankedBrands("2023").some((b) => b.move === "new")).toBe(true);
  });

  it("delta is positive when a brand climbs", () => {
    // Beauty of Joseon 2022 #4 → 2023 #1
    const boj = rankedBrands("2023").find((b) => b.brand === "Beauty of Joseon")!;
    expect(boj.prevRank).toBe(4);
    expect(boj.delta).toBe(3);
    expect(b0(boj.move)).toBe("up");
  });

  it("tracks the headline reversal: medicube passes Beauty of Joseon in 1Q2026", () => {
    const q = rankedBrands("1Q2026");
    const mc = q.find((b) => b.brand === "medicube")!;
    const boj = q.find((b) => b.brand === "Beauty of Joseon")!;
    expect(mc.rank).toBe(1);
    expect(mc.prevRank).toBe(2);
    expect(boj.rank).toBe(2);
    expect(boj.prevRank).toBe(1);
  });

  it("tracks the 2Q2026 headline: COSRX rebounds 8 → 6 while the top five hold", () => {
    const q = rankedBrands("2Q2026");
    const cosrx = q.find((b) => b.brand === "COSRX")!;
    expect(cosrx.rank).toBe(6);
    expect(cosrx.prevRank).toBe(8);
    expect(cosrx.move).toBe("up");
    for (const b of q.slice(0, 5)) expect(b.move, b.brand).toBe("flat");
    // Round Lab: #7 → #7. The slide prints ▲; the ranks say otherwise.
    expect(q.find((b) => b.brand === "Round Lab")!.move).toBe("flat");
  });

  it("tracks the 3Q2026 headline: Dr.Althea rises to #2, celimax 9 → 6, no new entry", () => {
    const q = rankedBrands("3Q2026");
    const at = (b: string) => q.find((x) => x.brand === b)!;
    expect(at("medicube").move).toBe("flat");
    expect([at("Dr.Althea").prevRank, at("Dr.Althea").rank]).toEqual([3, 2]);
    expect([at("Beauty of Joseon").prevRank, at("Beauty of Joseon").rank]).toEqual([2, 3]);
    expect([at("celimax").prevRank, at("celimax").rank]).toEqual([9, 6]);
    expect(q.every((b) => !b.isEntry)).toBe(true);
  });

  it("COSRX's multi-year slide and partial recovery is intact", () => {
    expect(brandTrajectory("COSRX")).toEqual([1, 2, 3, 9, 8, 6, 7]);
  });

  it("a brand absent from a period reads as null, not zero", () => {
    expect(brandTrajectory("medicube")).toEqual([null, null, null, 2, 1, 1, 1]);
  });
});

describe("company roll-up", () => {
  it("counts the top-10 slots a brand set holds each period", () => {
    // The Goodai group's brands, as established in universe.ts.
    const goodai = ["Beauty of Joseon", "TIRTIR", "Round Lab", "SKIN1004"];
    const slots = slotsByPeriod(goodai);
    expect(slots["2022"]).toEqual([4]); // Beauty of Joseon only
    expect(slots["2024"]).toEqual([1, 4, 6, 7]); // all four in the top 10
    expect(slots["1Q2026"]).toEqual([2, 7, 10]);
    expect(slots["2Q2026"]).toEqual([2, 7, 8]);
    expect(slots["3Q2026"]).toEqual([3, 8, 9]);
  });

  it("returns an empty list for a period where the set holds nothing", () => {
    expect(slotsByPeriod(["nonexistent brand"])["2022"]).toEqual([]);
  });
});

describe("allPeriods", () => {
  it("returns every period oldest-first with 10 brands each", () => {
    const all = allPeriods();
    expect(all.map((p) => p.period)).toEqual([...SILICON2_PERIODS]);
    expect(all.every((p) => p.brands.length === 10)).toBe(true);
  });
});

/** tiny helper so the assertion above reads cleanly */
function b0(m: string) {
  return m;
}

/**
 * The 3Q26 deck (2026-11-11, p.6) prints no arrows, but it reprints four older
 * columns. Those reprints, read off the new slide, must equal what was stored
 * from earlier decks — an independent check that nothing was re-ranked.
 */
describe("3Q26 deck reprints the earlier columns unchanged", () => {
  const REPRINTED: Partial<Record<(typeof SILICON2_PERIODS)[number], string[]>> = {
    "2023": ["Beauty of Joseon", "COSRX", "Pyunkang Yul", "heimish", "SOME BY MI", "Anua", "rom&nd", "TOCOBO", "Round Lab", "SKIN1004"],
    "2024": ["Beauty of Joseon", "Anua", "COSRX", "Round Lab", "TOCOBO", "TIRTIR", "SKIN1004", "Pyunkang Yul", "heimish", "numbuzin"],
    "2025": ["Beauty of Joseon", "medicube", "Anua", "Dr.Althea", "Biodance", "SKIN1004", "Round Lab", "TOCOBO", "COSRX", "d'Alba"],
    "2Q2026": ["medicube", "Beauty of Joseon", "Dr.Althea", "Biodance", "Anua", "COSRX", "Round Lab", "SKIN1004", "celimax", "TOCOBO"],
  };
  for (const [period, brands] of Object.entries(REPRINTED)) {
    it(`${period} matches`, () => {
      expect(SILICON2_TOP10[period as keyof typeof SILICON2_TOP10]).toEqual(brands);
    });
  }
});
