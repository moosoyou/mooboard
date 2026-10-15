import { describe, expect, it } from "vitest";
import { buildTradePayload, compare, countrySeries, lastShown } from "../trade";
import { MILESTONE_USD, growthScale, growthTicks, marketMap, valueTicks } from "../tradeMarketMap";
import { COUNTRY_CUBE_PARTNERS, DECLARED_NOT_DEMAND, REGIONS, countryGroupLabel } from "../tradeRegions";
import { syntheticRuns, syntheticTradeCells } from "../fixtures/tradeSynthetic";

const THROUGH = "2026-09";
const NOW = new Date("2026-10-16T00:00:00Z");
const cells = syntheticTradeCells({ through: THROUGH, months: 48 });
const payload = buildTradePayload({ cells, runs: syntheticRuns(THROUGH), now: NOW, keyConfigured: true, source: "banked" });
const END = lastShown(payload.bases.all.series.WORLD.total!);
const map = marketMap(payload.countries, "all", payload.periods, END)!;

describe("marketMap", () => {
  it("places every country read exactly once — on the plot, or named under it", () => {
    const named = [...map.points.map((p) => p.name), ...map.unread, ...map.noRate];
    expect(named).toHaveLength(COUNTRY_CUBE_PARTNERS.length);
    expect(new Set(named).size).toBe(named.length);
  });

  it("reads each point as compare's 12 months against the 12 before, and a year earlier the same way", () => {
    for (const p of map.points) {
      const s = countrySeries(payload.countries, "all", p.iso2);
      const c = compare(s, payload.periods, END, 12, 12);
      expect(p.value).toBe(c.value);
      expect(p.prior).toBe(c.prior);
      expect(p.pct).toBe(c.pct);
      expect(p.gain).toBe(c.value! - c.prior!);
      const b = compare(s, payload.periods, END - 12, 12, 12);
      expect(p.then).toEqual(b.value != null && b.pct != null ? { value: b.value, pct: b.pct } : null);
    }
  });

  it("leaves Malaysia — unread one month in the fixture — off the plot, named as not read", () => {
    expect(map.points.find((p) => p.iso2 === "MY")).toBeUndefined();
    expect(map.unread).toContain("Malaysia");
  });

  it("lists gains largest first, losses largest first, and milestones that crossed $100mn from below", () => {
    for (let i = 1; i < map.added.length; i++) expect(map.added[i - 1].gain).toBeGreaterThanOrEqual(map.added[i].gain);
    for (const p of map.added) expect(p.gain).toBeGreaterThan(0);
    for (let i = 1; i < map.lost.length; i++) expect(map.lost[i - 1].gain).toBeLessThanOrEqual(map.lost[i].gain);
    for (const p of map.crossed) {
      expect(p.value).toBeGreaterThanOrEqual(MILESTONE_USD);
      expect(p.prior).toBeLessThan(MILESTONE_USD);
    }
    expect(map.crossed).toEqual(map.points.filter((p) => p.value >= MILESTONE_USD && p.prior < MILESTONE_USD).sort((a, b) => b.value - a.value));
  });

  it("flags hubs and routes only where a region note says so, and names each country's bloc", () => {
    expect(Object.keys(DECLARED_NOT_DEMAND).sort()).toEqual(["AE", "HK", "KG", "KZ", "NL", "PL", "SG"]);
    for (const iso of Object.keys(DECLARED_NOT_DEMAND)) {
      const note = REGIONS.find((r) => r.members.some((m) => m.iso2 === iso))!.note ?? "";
      expect(note.length).toBeGreaterThan(0);
    }
    expect(countryGroupLabel("FR")).toBe("EU-27");
    expect(countryGroupLabel("AU")).toBe("Oceania");
    expect(countryGroupLabel("US")).toBe("Destination of its own");
    expect(countryGroupLabel("IN")).toBe("South Asia");
  });

  it("needs two years on the axis", () => {
    expect(marketMap(payload.countries, "all", payload.periods, 22)).toBeNull();
  });
});

describe("the map's scales", () => {
  it("puts doubling and halving the same distance from zero", () => {
    expect(growthScale(1)).toBeCloseTo(1, 12);
    expect(growthScale(-0.5)).toBeCloseTo(-1, 12);
    expect(growthScale(0)).toBe(0);
  });

  it("ticks only inside the range", () => {
    expect(growthTicks(-0.5, 1.2)).toEqual([-0.25, 0, 0.5, 1]);
    expect(valueTicks(2e6, 4e9)).toEqual([1e7, 1e8, 1e9]);
  });
});
