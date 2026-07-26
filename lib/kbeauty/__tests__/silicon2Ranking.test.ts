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
};

describe("transcription cross-check against the slide's own arrows", () => {
  for (const period of ["2023", "2024", "2025", "1Q2026"] as const) {
    it(`${period}: every derived movement matches the printed arrow`, () => {
      for (const b of rankedBrands(period)) {
        const printed = SLIDE_ARROWS[period][b.brand];
        expect(printed, `${b.brand} missing from transcribed arrows`).toBeDefined();
        const derived =
          b.move === "new" || b.move === "reentry" ? "entry" : b.move;
        expect(derived, `${period} ${b.brand} (rank ${b.rank}, prev ${b.prevRank})`).toBe(printed);
      }
    });
  }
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
  it("the first period is all debuts — there is no prior to compare against", () => {
    expect(rankedBrands("2022").every((b) => b.move === "new")).toBe(true);
    expect(rankedBrands("2022").every((b) => b.delta === null)).toBe(true);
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

  it("COSRX's multi-year slide and partial recovery is intact", () => {
    expect(brandTrajectory("COSRX")).toEqual([1, 2, 3, 9, 8]);
  });

  it("a brand absent from a period reads as null, not zero", () => {
    expect(brandTrajectory("medicube")).toEqual([null, null, null, 2, 1]);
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
