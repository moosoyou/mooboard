import { describe, it, expect } from "vitest";
import { formatSiPct, formatSpreadPp } from "../positioningStats";

describe("formatSiPct", () => {
  it("renders a float fraction as a 1-decimal percent", () => {
    expect(formatSiPct(0.182)).toBe("18.2%");
    expect(formatSiPct(0.041)).toBe("4.1%");
    expect(formatSiPct(0)).toBe("0.0%");
  });
});

describe("formatSpreadPp", () => {
  it("signs the spread with an ASCII sign and a flat zero", () => {
    expect(formatSpreadPp(-3.1)).toBe("-3.1pp");
    expect(formatSpreadPp(2.4)).toBe("+2.4pp");
    expect(formatSpreadPp(0)).toBe("0.0pp");
  });
});
