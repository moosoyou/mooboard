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

  it("picks the unit on the value as printed, so no band rounds into the next one's form", () => {
    expect(formatUsd(999_600_000)).toBe("$1.00bn"); // not "$1000mn"
    expect(formatUsd(999_400_000)).toBe("$999mn");
    expect(formatUsd(99_960_000)).toBe("$100mn"); // not "$100.0mn"
    expect(formatUsd(99_940_000)).toBe("$99.9mn");
    expect(formatUsd(996_000)).toBe("$1.0mn"); // not "$1.00mn"
    expect(formatUsd(994_000)).toBe("$0.99mn");
    // Something shipped: never printed as a zero.
    expect(formatUsd(4_000)).toBe("<$0.01mn");
    expect(formatUsd(5_000)).toBe("$0.01mn");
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
    // The unit is chosen on the rounded value: Jun 2026's devices, just under 100 t, read "100.0 t" beside "109 t".
    expect(formatTonnes(99_960)).toBe("100 t");
    expect(formatTonnes(99_940)).toBe("99.9 t");
    expect(formatTonnes(999.6)).toBe("1.0 t");
    expect(formatTonnes(999.4)).toBe("999 kg");
    expect(formatTonnes(null)).toBe("—");
  });
});
