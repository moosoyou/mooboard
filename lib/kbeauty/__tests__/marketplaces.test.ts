import { describe, expect, it } from "vitest";
import { MARKETS, MARKET_LABEL, productUrl } from "../marketplaces";

/**
 * These links are the board's proof-of-work: they are how a reader checks that a
 * rank was read off a real listing rather than invented. So the thing that must
 * never break is the correspondence between the domain a rank was COLLECTED
 * from and the domain the link points AT. A US rank linking to amazon.de would
 * look fine and be quietly wrong.
 *
 * Verified live once by hand: /dp/B09V7Z4TJG on amazon.com returns "medicube
 * Toner Pads Zero Pore Pad 2.0", exactly the title banked against that ASIN.
 * The EU domains serve a bot-check interstitial to automated clients, so they
 * are pinned structurally here instead of over the network.
 */
describe("productUrl", () => {
  it("points at the same domain the marketplace was collected from", () => {
    for (const m of MARKETS) {
      expect(productUrl(m.marketplace, "B09V7Z4TJG"), m.marketplace).toBe(
        `https://www.${m.domain}/dp/B09V7Z4TJG`,
      );
    }
  });

  it("covers every collected marketplace — no market can chart without a link", () => {
    for (const m of MARKETS) {
      expect(productUrl(m.marketplace, "B000000000"), m.marketplace).not.toBeNull();
      expect(MARKET_LABEL[m.marketplace], m.marketplace).toBeTruthy();
    }
  });

  it("returns null for an unknown marketplace rather than guessing a domain", () => {
    // JP used to stand in here as "a market we do not collect". It is now one
    // of them, so the example moved to markets Amazon has and this board does
    // not — the assertion is about guessing, not about which codes exist.
    expect(productUrl("IT", "B09V7Z4TJG")).toBeNull();
    expect(productUrl("CA", "B09V7Z4TJG")).toBeNull();
    expect(productUrl("", "B09V7Z4TJG")).toBeNull();
  });

  it("links a Japanese rank to amazon.co.jp", () => {
    expect(productUrl("JP", "B09V7Z4TJG")).toBe("https://www.amazon.co.jp/dp/B09V7Z4TJG");
  });

  it("returns null for anything that is not an ASIN", () => {
    // A malformed key would produce a 404 that looks like the data is fake —
    // exactly the impression the links exist to prevent.
    for (const bad of ["", "B09V7Z4TJ", "B09V7Z4TJGX", "b09v7z4tjg", "B09V7Z4TJ_", "../etc"]) {
      expect(productUrl("US", bad), bad).toBeNull();
    }
  });

  it("keeps marketplace codes unique", () => {
    expect(new Set(MARKETS.map((m) => m.marketplace)).size).toBe(MARKETS.length);
    expect(new Set(MARKETS.map((m) => m.domain)).size).toBe(MARKETS.length);
  });
});
