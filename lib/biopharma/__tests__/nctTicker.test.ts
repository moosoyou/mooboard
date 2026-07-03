import { describe, it, expect } from "vitest";
import { flattenAssociations, normalizeNctTickerPairs } from "../nctTicker";

describe("flattenAssociations", () => {
  it("expands a Map<nct, Set<symbol>> into one pair per association", () => {
    const map = new Map<string, Set<string>>([
      ["NCT00000001", new Set(["LLY"])],
      ["NCT00000002", new Set(["JNJ", "RO.SW"])],
    ]);
    const pairs = flattenAssociations(map);
    expect(pairs).toHaveLength(3);
    expect(pairs).toContainEqual({ nctId: "NCT00000001", symbol: "LLY" });
    expect(pairs).toContainEqual({ nctId: "NCT00000002", symbol: "JNJ" });
    expect(pairs).toContainEqual({ nctId: "NCT00000002", symbol: "RO.SW" });
  });

  it("emits an NCT with no symbols as zero pairs (still a universe member elsewhere)", () => {
    const map = new Map<string, Set<string>>([["NCT00000003", new Set()]]);
    expect(flattenAssociations(map)).toEqual([]);
  });

  it("returns [] for an empty map", () => {
    expect(flattenAssociations(new Map())).toEqual([]);
  });
});

describe("normalizeNctTickerPairs", () => {
  it("uppercases the nct id, trims, and maps to row shape", () => {
    expect(normalizeNctTickerPairs([{ nctId: " nct00000001 ", symbol: " LLY " }])).toEqual([
      { nct_id: "NCT00000001", symbol: "LLY" },
    ]);
  });

  it("preserves symbol case verbatim (canonical tickers like RO.SW / 4519.T)", () => {
    expect(normalizeNctTickerPairs([
      { nctId: "NCT00000002", symbol: "RO.SW" },
      { nctId: "NCT00000002", symbol: "4519.T" },
    ])).toEqual([
      { nct_id: "NCT00000002", symbol: "RO.SW" },
      { nct_id: "NCT00000002", symbol: "4519.T" },
    ]);
  });

  it("dedupes on the composite (nct_id, symbol) key — idempotent re-runs", () => {
    const rows = normalizeNctTickerPairs([
      { nctId: "NCT00000001", symbol: "LLY" },
      { nctId: "NCT00000001", symbol: "LLY" },
      { nctId: "nct00000001", symbol: "LLY" },
    ]);
    expect(rows).toEqual([{ nct_id: "NCT00000001", symbol: "LLY" }]);
  });

  it("keeps the same NCT under multiple tickers (many-to-many, not collapsed)", () => {
    const rows = normalizeNctTickerPairs([
      { nctId: "NCT00000002", symbol: "JNJ" },
      { nctId: "NCT00000002", symbol: "RO.SW" },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows).toContainEqual({ nct_id: "NCT00000002", symbol: "JNJ" });
    expect(rows).toContainEqual({ nct_id: "NCT00000002", symbol: "RO.SW" });
  });

  it("drops pairs missing either leg (never writes a half association)", () => {
    expect(normalizeNctTickerPairs([
      { nctId: "NCT00000001", symbol: "" },
      { nctId: "", symbol: "LLY" },
      { nctId: "   ", symbol: "LLY" },
      { nctId: "NCT00000001", symbol: "   " },
    ])).toEqual([]);
  });

  it("returns [] for empty input", () => {
    expect(normalizeNctTickerPairs([])).toEqual([]);
  });
});
