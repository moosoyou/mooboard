import { describe, it, expect } from "vitest";
import { crossHoldingsWithChanges, heldSymbolSet, matchedHeldSymbols } from "../holdingsCross";
import type { Holding } from "@/lib/usePortfolio";
import type { UniverseChange } from "@/components/biopharma/trialChange/changeFormat";

function hold(symbol: string): Holding {
  return { id: `${symbol}-1`, symbol, shares: 1, costBasis: 1 };
}

function chg(nctId: string, symbols: string[], extra: Partial<UniverseChange> = {}): UniverseChange {
  return {
    nctId,
    field: extra.field ?? "overallStatus",
    kind: extra.kind ?? "status",
    prev: extra.prev ?? null,
    next: extra.next ?? null,
    severity: extra.severity ?? "medium",
    detectedAt: extra.detectedAt ?? "2026-07-01T00:00:00.000Z",
    symbols,
    sponsor: extra.sponsor ?? null,
  } as UniverseChange;
}

describe("heldSymbolSet", () => {
  it("uppercases and de-dupes held tickers", () => {
    expect(heldSymbolSet([hold("regn"), hold("REGN"), hold(" bmy ")])).toEqual(new Set(["REGN", "BMY"]));
  });
});

describe("matchedHeldSymbols", () => {
  it("returns covered symbols the user holds (case-insensitive)", () => {
    const held = heldSymbolSet([hold("regn")]);
    expect(matchedHeldSymbols(chg("N1", ["REGN", "BMY"]), held)).toEqual(["REGN"]);
  });
  it("sponsor-only rows (no symbols) never match", () => {
    expect(matchedHeldSymbols(chg("N2", []), heldSymbolSet([hold("REGN")]))).toEqual([]);
  });
});

describe("crossHoldingsWithChanges", () => {
  const changes = [
    chg("N1", ["REGN"], { severity: "high" }),
    chg("N2", []), // sponsor-only → drop
    chg("N3", ["PFE", "BMY"]), // multi-ticker, BMY held
    chg("N4", ["MRK"]), // not held
    chg("N5", ["4523.T"]), // non-US, not held
  ];

  it("empty holdings yields no cross", () => {
    expect(crossHoldingsWithChanges([], changes)).toEqual([]);
  });

  it("returns only held-matching changes, tagged, in input order; drops sponsor-only", () => {
    const rows = crossHoldingsWithChanges([hold("REGN"), hold("bmy")], changes);
    expect(rows.map((r) => r.change.nctId)).toEqual(["N1", "N3"]); // order preserved, N2/N4/N5 excluded
    expect(rows[0].matchedSymbols).toEqual(["REGN"]);
    expect(rows[1].matchedSymbols).toEqual(["BMY"]); // only the held one of [PFE, BMY]
  });

  it("matches a non-US ticker if the user actually holds it", () => {
    const rows = crossHoldingsWithChanges([hold("4523.T")], changes);
    expect(rows.map((r) => r.change.nctId)).toEqual(["N5"]);
  });
});
