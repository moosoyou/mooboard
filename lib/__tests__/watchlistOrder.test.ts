import { describe, expect, it } from "vitest";
import { prependNewSymbols, prependSymbol } from "../watchlistOrder";
import { PRESETS } from "../presets";

describe("watchlist ordering", () => {
  it("prepends a newly searched symbol", () => {
    expect(prependSymbol(["AAPL", "MSFT"], "nvda")).toEqual(["NVDA", "AAPL", "MSFT"]);
  });

  it("moves an existing searched symbol to the top without duplicating", () => {
    expect(prependSymbol(["AAPL", "MSFT", "NVDA"], "msft")).toEqual(["MSFT", "AAPL", "NVDA"]);
  });

  it("prepends new batch symbols in input order", () => {
    expect(prependNewSymbols(["AAPL", "MSFT"], ["nvda", "aapl", "tsla"])).toEqual([
      "NVDA",
      "TSLA",
      "AAPL",
      "MSFT",
    ]);
  });
});

describe("TradFi perp preset", () => {
  it("keeps known inactive/no-candle HL xyz markets out of the default preset", () => {
    const tradfi = PRESETS.find((p) => p.id === "tradfi");
    expect(tradfi?.symbols).toBeTruthy();
    expect(tradfi?.symbols).not.toContain("SOFTBANK-XYZ");
    expect(tradfi?.symbols).not.toContain("KIOXIA-XYZ");
    expect(tradfi?.symbols).toContain("NVDA-XYZ");
    expect(tradfi?.symbols).toContain("SMSN-XYZ");
  });
});
