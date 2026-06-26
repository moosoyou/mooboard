import { describe, it, expect } from "vitest";
import { CATALYST_SEED, seedRows, seededLanes, type CatalystSeed } from "../catalystSeed";

const NOW = Date.parse("2026-06-24T00:00:00Z");
const DAY = 86400_000;

function seed(overrides: Partial<CatalystSeed> = {}): CatalystSeed {
  return {
    symbol: "LLY",
    company: "Eli Lilly",
    asset: "tirzepatide",
    indication: "HFpEF",
    phase: "Phase 3",
    eventType: "pdufa",
    eventLabel: "PDUFA target action date",
    dateISO: "2026-08-15",
    priority: "high",
    sourceLane: "fda-ema-sec",
    sourceStatus: "calendar-grade",
    sourceName: "Company IR",
    sourceUrl: "https://example.com/ir",
    verifiedISO: "2026-06-20",
    evidence: "Transcribed from IR press release.",
    watchNext: "Watch for FDA action.",
    ...overrides,
  };
}

describe("CATALYST_SEED integrity", () => {
  it("ships empty by default (no unsourced/fabricated rows)", () => {
    expect(CATALYST_SEED).toEqual([]);
  });

  it("every shipped row carries a real source url and verified date", () => {
    for (const s of CATALYST_SEED) {
      expect(s.sourceUrl).toMatch(/^https?:\/\//);
      expect(Number.isFinite(Date.parse(`${s.verifiedISO}T00:00:00Z`))).toBe(true);
    }
  });
});

describe("seedRows", () => {
  it("maps a forward-dated seed into a calendar row", () => {
    const rows = seedRows(NOW, [seed({ dateISO: "2026-08-15" })]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      symbol: "LLY",
      eventType: "pdufa",
      sourceLane: "fda-ema-sec",
      timingStartMs: Date.parse("2026-08-15T00:00:00Z"),
    });
    expect(rows[0].id).toBe("seed:LLY:pdufa:2026-08-15");
  });

  it("drops rows whose event date is already past the grace window", () => {
    const rows = seedRows(NOW, [seed({ dateISO: "2026-01-01" })]);
    expect(rows).toEqual([]);
  });

  it("keeps a month-level window and labels it as a month", () => {
    const rows = seedRows(NOW, [seed({ dateISO: "2026-09" })]);
    expect(rows[0].timingLabel).toBe("Sep 2026");
  });

  it("uses an explicit window label when provided", () => {
    const rows = seedRows(NOW, [seed({ dateISO: "2026-09", windowLabel: "2H 2026" })]);
    expect(rows[0].timingLabel).toBe("2H 2026");
  });

  it("falls back to now when verifiedISO is unparseable rather than producing NaN", () => {
    const rows = seedRows(NOW, [seed({ verifiedISO: "not-a-date" })]);
    expect(rows[0].lastVerified).toBe(NOW);
  });
});

describe("seededLanes", () => {
  it("reports which lanes the curated seed feeds", () => {
    const rows = seedRows(NOW, [
      seed({ sourceLane: "fda-ema-sec" }),
      seed({ dateISO: "2026-08-20", sourceLane: "congress", eventType: "conference" }),
    ]);
    const lanes = seededLanes(rows);
    expect(lanes.has("fda-ema-sec")).toBe(true);
    expect(lanes.has("congress")).toBe(true);
    expect(lanes.has("company-ir")).toBe(false);
  });
});
