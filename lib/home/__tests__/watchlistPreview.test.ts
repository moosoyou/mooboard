import { describe, expect, it } from "vitest";
import type { Quote } from "../../types";
import { summarizeWatchlistPreview } from "../watchlistPreview";

function quote(partial: Partial<Quote> & { symbol: string; changePct: number }): Quote {
  return {
    symbol: partial.symbol,
    price: partial.price ?? 100,
    change: partial.change ?? partial.changePct,
    changePct: partial.changePct,
    high: partial.high ?? 101,
    low: partial.low ?? 99,
    open: partial.open ?? 100,
    prevClose: partial.prevClose ?? 100,
    t: partial.t ?? 1_800_000_000,
    name: partial.name,
    venue: partial.venue,
    funding: partial.funding,
    openInterestUsd: partial.openInterestUsd,
    volumeUsd: partial.volumeUsd,
  };
}

describe("watchlistPreview", () => {
  it("summarizes breadth, lead/lag, and display rows from live watchlist quotes", () => {
    const summary = summarizeWatchlistPreview(
      ["LLY", "NVO", "MRK", "AMGN"],
      [
        quote({ symbol: "LLY", name: "Eli Lilly", changePct: 2.5 }),
        quote({ symbol: "NVO", name: "Novo Nordisk", changePct: -1.2 }),
        quote({ symbol: "MRK", name: "Merck", changePct: 0.4 }),
      ],
      { assetClass: "equity" },
    );

    expect(summary).toMatchObject({
      tracked: 4,
      live: 3,
      advancers: 2,
      decliners: 1,
      statusLabel: "Positive breadth",
      primaryLine: "2 up / 1 down across 3 live names",
      focusLine: "Lead Eli Lilly +2.50%; lag Novo Nordisk -1.20%",
    });
    expect(summary.chips).toEqual(["3/4 live", "1 pending", "Avg +0.57%"]);
    expect(summary.rows.map((row) => row.symbol)).toEqual(["LLY", "NVO", "MRK"]);
    expect(summary.rows.map((row) => [row.symbol, row.roleLabel])).toEqual([
      ["LLY", "Lead"],
      ["NVO", "Drag"],
      ["MRK", "Watch"],
    ]);
  });

  it("marks crypto summaries with provider source chips when quote venue data exists", () => {
    const summary = summarizeWatchlistPreview(
      ["BTC-USD", "HYPE-USD"],
      [
        quote({ symbol: "BTC-USD", name: "Bitcoin", changePct: 1.1 }),
        quote({ symbol: "HYPE-USD", name: "Hyperliquid", changePct: 2.2, venue: "Hyperliquid" }),
      ],
      { assetClass: "crypto" },
    );

    expect(summary.primaryLine).toBe("2 up / 0 down across 2 live coins");
    expect(summary.chips).toContain("Source Hyperliquid");
    expect(summary.rows.map((row) => [row.symbol, row.roleLabel])).toEqual([
      ["HYPE-USD", "Lead"],
      ["BTC-USD", "Watch"],
    ]);
  });
});
