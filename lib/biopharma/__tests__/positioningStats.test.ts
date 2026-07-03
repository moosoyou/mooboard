import { describe, it, expect } from "vitest";
import {
  computeSectorRelative,
  isPlainUsTicker,
  parseRevisions,
  parseShortInterest,
  ynum,
} from "../positioningStats";

describe("isPlainUsTicker", () => {
  it("accepts plain US tickers (incl. ADRs)", () => {
    for (const s of ["LLY", "MRK", "PFE", "ABBV", "JNJ", "NVO", "BIIB"]) {
      expect(isPlainUsTicker(s)).toBe(true);
    }
  });
  it("rejects non-US / non-equity shapes so they surface honest blanks", () => {
    for (const s of ["2269.HK", "AAPL-XYZ", "BTC-USD", "^NBI", "BRK.B", "7203.T", "EURUSD=X", ""]) {
      expect(isPlainUsTicker(s)).toBe(false);
    }
  });
});

describe("ynum", () => {
  it("extracts a finite raw number from Yahoo's {raw,fmt} wrapper", () => {
    expect(ynum({ raw: 0.182, fmt: "18.20%" })).toBe(0.182);
    expect(ynum({ raw: 0 })).toBe(0);
  });
  it("returns null for missing/NaN/non-numeric", () => {
    expect(ynum({ raw: null })).toBeNull();
    expect(ynum({ raw: NaN })).toBeNull();
    expect(ynum({})).toBeNull();
    expect(ynum(undefined)).toBeNull();
    expect(ynum("18%")).toBeNull();
  });
  it("accepts a bare finite number (test fixtures)", () => {
    expect(ynum(4.1)).toBe(4.1);
  });
});

describe("parseShortInterest", () => {
  it("parses both legs", () => {
    expect(parseShortInterest({ shortPercentOfFloat: { raw: 0.182 }, shortRatio: { raw: 4.1 } })).toEqual({
      percentOfFloat: 0.182,
      daysToCover: 4.1,
    });
  });
  it("keeps a present leg and nulls a missing one (never zero-fills)", () => {
    expect(parseShortInterest({ shortPercentOfFloat: { raw: 0.05 } })).toEqual({
      percentOfFloat: 0.05,
      daysToCover: null,
    });
    expect(parseShortInterest({ shortRatio: { raw: 2.0 } })).toEqual({
      percentOfFloat: null,
      daysToCover: 2.0,
    });
  });
  it("returns null when neither leg is present (→ '—', not fabricated)", () => {
    expect(parseShortInterest({})).toBeNull();
    expect(parseShortInterest(null)).toBeNull();
    expect(parseShortInterest({ shortPercentOfFloat: { raw: null } })).toBeNull();
  });
});

describe("parseRevisions", () => {
  const trend0y = {
    period: "0y",
    epsRevisions: { upLast30days: { raw: 1 }, downLast30days: { raw: 3 } },
    epsTrend: { current: { raw: 8.2 }, "30daysAgo": { raw: 8.6 }, "90daysAgo": { raw: 9.0 } },
  };

  it("picks the current-year (0y) trend and reads counts + signed direction", () => {
    const r = parseRevisions({ trend: [trend0y, { period: "+1y" }] });
    expect(r?.period).toBe("0y");
    expect(r?.up30d).toBe(1);
    expect(r?.down30d).toBe(3);
    // estimate fell 8.6 → 8.2 → negative direction
    expect(r?.epsPct30d).toBeLessThan(0);
    expect(r?.epsPct90d).toBeLessThan(0);
  });

  it("falls back to +1y when 0y is absent", () => {
    const r = parseRevisions({ trend: [{ period: "+1y", epsRevisions: { upLast30days: { raw: 2 }, downLast30days: { raw: 0 } } }] });
    expect(r?.period).toBe("+1y");
    expect(r?.up30d).toBe(2);
    expect(r?.down30d).toBe(0);
  });

  it("reads a narrowing loss (negative EPS rising) as an up revision", () => {
    const r = parseRevisions({
      trend: [{ period: "0y", epsTrend: { current: { raw: -1.5 }, "30daysAgo": { raw: -2.0 } } }],
    });
    expect(r?.epsPct30d).toBeGreaterThan(0);
  });

  it("nulls epsPct when the base is ~0 (percent change is meaningless)", () => {
    const r = parseRevisions({
      trend: [{ period: "0y", epsRevisions: { upLast30days: { raw: 1 } }, epsTrend: { current: { raw: 0.5 }, "30daysAgo": { raw: 0 } } }],
    });
    expect(r?.epsPct30d).toBeNull();
    expect(r?.up30d).toBe(1);
  });

  it("returns null when no trend / all fields missing", () => {
    expect(parseRevisions(null)).toBeNull();
    expect(parseRevisions({ trend: [] })).toBeNull();
    expect(parseRevisions({ trend: [{ period: "0y", epsRevisions: {}, epsTrend: {} }] })).toBeNull();
  });
});

describe("computeSectorRelative", () => {
  it("computes stock − bench spread in pp, rounded to 0.1", () => {
    const r = computeSectorRelative({ price: 300, changePct: -1.2 }, { price: 5000, changePct: 1.9 }, "^NBI");
    expect(r).toEqual({ stockPct: -1.2, benchPct: 1.9, spreadPp: -3.1, benchmark: "^NBI" });
  });
  it("returns null (not 0.0pp) when a leg is missing or unpriced", () => {
    expect(computeSectorRelative(null, { price: 5000, changePct: 1 }, "^NBI")).toBeNull();
    expect(computeSectorRelative({ price: 0, changePct: 1 }, { price: 5000, changePct: 1 }, "^NBI")).toBeNull();
    expect(computeSectorRelative({ price: 300, changePct: NaN }, { price: 5000, changePct: 1 }, "^NBI")).toBeNull();
    expect(computeSectorRelative({ price: 300, changePct: 1 }, { price: -1, changePct: 1 }, "^NBI")).toBeNull();
  });
});
