import { describe, expect, it } from "vitest";
import { formatPct, formatPerKg, formatPp, formatTonnes, formatUsd } from "../tradeFormat";

describe("export figures are written in USD mn/bn", () => {
  it("scales to bn and mn", () => {
    // Made-up figures.
    expect(formatUsd(4_512_000_000)).toBe("$4.51bn");
    expect(formatUsd(731_400_000)).toBe("$731mn");
    expect(formatUsd(48_240_000)).toBe("$48.2mn");
    expect(formatUsd(4_800_000)).toBe("$4.8mn");
    expect(formatUsd(450_000)).toBe("$0.45mn");
    expect(formatUsd(0)).toBe("$0");
    expect(formatUsd(null)).toBe("—");
    expect(formatUsd(-2_000_000_000)).toBe("−$2.00bn");
  });

  it("writes changes with a sign and a true minus, and withheld as a dash", () => {
    expect(formatPct(0.1234)).toBe("+12.3%");
    expect(formatPct(-0.04)).toBe("−4.0%");
    expect(formatPct(0.00001)).toBe("0.0%");
    expect(formatPct(null)).toBe("—");
    expect(formatPp(1.44)).toBe("+1.4pp");
    expect(formatPp(-0.8)).toBe("−0.8pp");
    expect(formatPerKg(31.44)).toBe("$31.4/kg");
    expect(formatPerKg(null)).toBe("—");
  });
});

describe("weights are written in tonnes", () => {
  it("scales tonnes and falls back to kg under one tonne", () => {
    expect(formatTonnes(71_872_924)).toBe("71,873 t");
    expect(formatTonnes(48_200)).toBe("48.2 t");
    expect(formatTonnes(640)).toBe("640 kg");
    expect(formatTonnes(null)).toBe("—");
  });
});
