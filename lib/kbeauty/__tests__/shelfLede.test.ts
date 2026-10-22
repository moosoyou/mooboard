import { describe, expect, it } from "vitest";
import { brandMovements, describeMovement, shelfLede } from "../shelfLede";
import type { ShelfCapture } from "../shelf";

/** A valid 100-slot ladder with named K-beauty SKUs planted at given ranks. */
function ladder(
  market: string,
  date: string,
  planted: Record<number, { asin: string; brand: string }>,
): ShelfCapture {
  const slots = Array.from({ length: 100 }, (_, i) => {
    const rank = i + 1;
    const p = planted[rank];
    return p ? { rank, asin: p.asin, brand: p.brand, title: `${p.brand} product` } : { rank, asin: `F${market}${rank}` };
  });
  return { marketplace: market, node: "beauty", date, expectedSlots: 100, slots };
}

describe("brand movement", () => {
  it("counts climbs, falls and net SKU change across markets", () => {
    const prior = {
      US: ladder("US", "2026-07-25", { 40: { asin: "A", brand: "medicube" } }),
      ES: ladder("ES", "2026-07-25", { 41: { asin: "B", brand: "medicube" } }),
    };
    const today = {
      US: ladder("US", "2026-07-26", {
        10: { asin: "A", brand: "medicube" }, // ▲30
        20: { asin: "C", brand: "medicube" }, // new
      }),
      ES: ladder("ES", "2026-07-26", { 4: { asin: "B", brand: "medicube" } }), // ▲37
    };
    const { movements } = brandMovements(today, prior);
    const mc = movements.find((m) => m.brand === "medicube")!;
    expect(mc.climbs).toBe(2);
    expect(mc.falls).toBe(0);
    expect(mc.entries).toBe(1);
    expect(mc.netSkus).toBe(1); // 3 today vs 2 yesterday
    expect(mc.bestClimb).toBe(37);
    expect(mc.markets.sort()).toEqual(["ES", "US"]);
    expect(mc.best).toBe(4);
  });

  it("counts a dropped SKU as an exit and a negative net", () => {
    const prior = { US: ladder("US", "2026-07-25", { 30: { asin: "A", brand: "d'Alba" } }) };
    const today = { US: ladder("US", "2026-07-26", {}) };
    const { movements } = brandMovements(today, prior);
    const d = movements.find((m) => m.brand === "d'Alba")!;
    expect(d.exits).toBe(1);
    expect(d.netSkus).toBe(-1);
  });

  it("ranks the brand with the most movement first", () => {
    const prior = {
      US: ladder("US", "2026-07-25", {
        50: { asin: "A", brand: "medicube" },
        60: { asin: "B", brand: "Biodance" },
      }),
    };
    const today = {
      US: ladder("US", "2026-07-26", {
        5: { asin: "A", brand: "medicube" }, // ▲45
        58: { asin: "B", brand: "Biodance" }, // ▲2 (below threshold → flat)
      }),
    };
    const { movements } = brandMovements(today, prior);
    expect(movements[0].brand).toBe("medicube");
  });
});

describe("honest silence", () => {
  it("returns null on a baseline capture — no prior means no movement to report", () => {
    // This previously asserted the lede REPORTS on a baseline ("has entries by
    // construction"), which was the phantom-entry bug: it printed "+N SKUs ·
    // N new" for SKUs whose movement was never observed.
    const today = { US: ladder("US", "2026-07-26", { 5: { asin: "A", brand: "medicube" } }) };
    expect(shelfLede(today, undefined)).toBeNull();
  });

  it("returns null when nothing actually moved", () => {
    const same = { 5: { asin: "A", brand: "medicube" } };
    const prior = { US: ladder("US", "2026-07-25", same) };
    const today = { US: ladder("US", "2026-07-26", same) };
    expect(shelfLede(today, prior)).toBeNull();
  });

  it("returns null when no brand is attributed at all", () => {
    expect(shelfLede({ US: ladder("US", "2026-07-26", {}) })).toBeNull();
  });

  it("excludes a failed marketplace and names it as unread", () => {
    const prior = { US: ladder("US", "2026-07-25", { 40: { asin: "A", brand: "medicube" } }), FR: ladder("FR", "2026-07-25", {}) };
    const today = {
      US: ladder("US", "2026-07-26", { 10: { asin: "A", brand: "medicube" } }),
      FR: { marketplace: "FR", node: "beauty", date: "2026-07-26", expectedSlots: 100, slots: [] },
    };
    const lede = shelfLede(today, prior)!;
    expect(lede.unread).toEqual(["FR"]);
    // The failed market contributes nothing — it is not counted as an exit.
    expect(lede.top.exits).toBe(0);
  });
});

describe("describeMovement wording", () => {
  const base = {
    brand: "medicube", markets: ["US", "UK", "DE", "FR", "ES"],
    entries: 0, exits: 0, climbs: 0, falls: 0, netSkus: 0, bestClimb: 0, best: 2, momentum: 0,
  };

  it("states counts as facts, never as interpretation", () => {
    const s = describeMovement({ ...base, netSkus: 13, climbs: 11, entries: 8 });
    expect(s).toBe("+13 listings · 11 climbing · 8 new across 5 markets");
    // No forecasting or recommendation language anywhere.
    expect(s).not.toMatch(/accelerat|surg|momentum|buy|sell|strong|weak/i);
  });

  it("handles a decline without editorialising", () => {
    expect(describeMovement({ ...base, netSkus: -2, falls: 3, exits: 2, markets: ["US"] })).toBe(
      "−2 listings · 3 falling · 2 dropped across 1 market",
    );
    // A true minus sign (U+2212) like the rest of the board, and a singular for one.
    expect(describeMovement({ ...base, netSkus: -1, markets: ["US"] })).toBe("−1 listing across 1 market");
  });

  it("says 'steady' when nothing changed", () => {
    expect(describeMovement(base)).toBe("steady across 5 markets");
  });
});

describe("markets with no usable prior are excluded, not counted as gains", () => {
  const planted = { 10: { asin: "A", brand: "medicube" }, 20: { asin: "B", brand: "medicube" } };

  it("returns null when NO market has a usable prior", () => {
    // Every held rank would otherwise book as "+2 listings · 2 new".
    expect(shelfLede({ US: ladder("US", "2026-07-26", planted) }, undefined)).toBeNull();
  });

  it("names a no-prior market and excludes its rows from the read", () => {
    const prior = {
      US: { marketplace: "US", node: "beauty", date: "2026-07-25", expectedSlots: 100, slots: [] },
      UK: ladder("UK", "2026-07-25", { 40: { asin: "C", brand: "d'Alba" } }),
    };
    const today = {
      US: ladder("US", "2026-07-26", planted),
      UK: ladder("UK", "2026-07-26", { 10: { asin: "C", brand: "d'Alba" } }), // ▲30, real
    };
    const lede = shelfLede(today, prior)!;
    expect(lede.noPrior).toEqual(["US"]);
    // medicube's US rows contributed nothing — no fabricated entries.
    const mc = [lede.top, ...lede.runnersUp].find((m) => m.brand === "medicube");
    expect(mc).toBeUndefined();
    expect(lede.top.brand).toBe("d'Alba");
    expect(lede.top.climbs).toBe(1);
  });

  it("a no-prior market never yields a positive netSkus for its brands", () => {
    const lede = shelfLede(
      { US: ladder("US", "2026-07-26", planted), UK: ladder("UK", "2026-07-26", { 5: { asin: "C", brand: "d'Alba" } }) },
      { US: { marketplace: "US", node: "beauty", date: "2026-07-25", expectedSlots: 100, slots: [] },
        UK: ladder("UK", "2026-07-25", { 40: { asin: "C", brand: "d'Alba" } }) },
    )!;
    for (const m of [lede.top, ...lede.runnersUp]) expect(m.brand).not.toBe("medicube");
  });
});

describe("fabricated-loss guards", () => {
  const empty = (m: string, d: string): ShelfCapture => ({
    marketplace: m, node: "beauty", date: d, expectedSlots: 100, slots: [],
  });

  it("a market in priors but NOT captured today is named unread, not subtracted", () => {
    // Previously: never processed, so absent from unread/noPrior, yet its whole
    // prior ladder was subtracted — inventing a loss for every brand in it.
    const prior = {
      US: ladder("US", "2026-07-25", { 40: { asin: "A", brand: "medicube" } }),
      ES: ladder("ES", "2026-07-25", { 10: { asin: "Z", brand: "d'Alba" } }),
    };
    const today = { US: ladder("US", "2026-07-26", { 10: { asin: "A", brand: "medicube" } }) };
    const lede = shelfLede(today, prior)!;
    expect(lede.unread).toContain("ES");
    const dalba = [lede.top, ...lede.runnersUp].find((m) => m.brand === "d'Alba");
    expect(dalba).toBeUndefined(); // no fabricated -1
  });

  it("a SKU sliding into a blind rank band is NOT counted as a loss", () => {
    // Same ASIN both days; today it sits untitled (blind band) so carries no
    // brand. It has not left the chart — we simply cannot see it.
    const prior = { US: ladder("US", "2026-07-25", { 20: { asin: "SLIDE", brand: "medicube" } }) };
    const todayCap = ladder("US", "2026-07-26", {});
    todayCap.slots[84] = { rank: 85, asin: "SLIDE" }; // present, untitled
    const { movements } = brandMovements({ US: todayCap }, prior);
    const mc = movements.find((m) => m.brand === "medicube");
    // Either absent entirely, or present with no fabricated negative net.
    expect(mc?.netSkus ?? 0).toBeGreaterThanOrEqual(0);
  });

  it("an exits-only day still produces a lede", () => {
    // The notability sort ignored exits, so a purely-negative day was silent.
    const prior = {
      US: ladder("US", "2026-07-25", { 30: { asin: "A", brand: "d'Alba" }, 40: { asin: "B", brand: "d'Alba" } }),
    };
    const today = { US: ladder("US", "2026-07-26", {}) };
    const lede = shelfLede(today, prior);
    expect(lede).not.toBeNull();
    expect(lede!.top.brand).toBe("d'Alba");
    expect(lede!.top.exits).toBe(2);
  });

  it("an exit-only brand does not read 'across 0 markets'", () => {
    expect(describeMovement({
      brand: "d'Alba", markets: [], entries: 0, exits: 2, climbs: 0, falls: 0,
      netSkus: -2, bestClimb: 0, best: 999, momentum: 0,
    })).not.toContain("0 market");
  });

  it("a rejected capture today is excluded and named, never subtracted", () => {
    const prior = { US: ladder("US", "2026-07-25", { 10: { asin: "A", brand: "medicube" } }),
                    UK: ladder("UK", "2026-07-25", { 10: { asin: "C", brand: "d'Alba" } }) };
    const today = { US: empty("US", "2026-07-26"),
                    UK: ladder("UK", "2026-07-26", { 4: { asin: "C", brand: "d'Alba" } }) };
    const lede = shelfLede(today, prior)!;
    expect(lede.unread).toContain("US");
    const mc = [lede.top, ...lede.runnersUp].find((m) => m.brand === "medicube");
    expect(mc).toBeUndefined();
  });
});
