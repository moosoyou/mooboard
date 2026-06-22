import { describe, it, expect } from "vitest";
import { buildReadThrough, buildSoWhat, type SoWhatInput } from "../sowhat";

const base: SoWhatInput = {
  type: "clinical",
  impact: "positive",
  company: "Eli Lilly",
  diseaseArea: "Obesity",
  modality: "GLP-1",
  certainType: true,
  peers: [
    { symbol: "NVO", name: "Novo Nordisk" },
    { symbol: "AMGN", name: "Amgen" },
  ],
};

const allStrings = (o: object) =>
  Object.values(o).filter((v): v is string => typeof v === "string");

describe("buildSoWhat", () => {
  it("produces a structured, inferred scaffold mentioning the company", () => {
    const sw = buildSoWhat(base);
    expect(sw.inferred).toBe(true);
    expect(sw.whatChanged).toContain("Eli Lilly");
    expect(sw.whatChanged).toContain("clinical");
    expect(sw.watchNext).toBeTruthy();
  });

  it("never introduces a numeric value", () => {
    const sw = buildSoWhat(base);
    for (const s of allStrings(sw)) expect(s).not.toMatch(/\d/);
  });

  it("assigns beneficiary/loser only when direction is clear", () => {
    const pos = buildSoWhat(base);
    expect(pos.whoBenefits).toContain("Eli Lilly");
    expect(pos.whoIsHurt).toContain("Novo Nordisk");

    const unclear = buildSoWhat({ ...base, impact: "unclear" });
    expect(unclear.whoBenefits).toBeNull();
    expect(unclear.whoIsHurt).toBeNull();
  });

  it("caps interpretation confidence at medium and drops to low when unclear", () => {
    expect(buildSoWhat(base).confidence).toBe("medium");
    expect(buildSoWhat({ ...base, impact: "unclear" }).confidence).toBe("low");
  });
});

describe("buildReadThrough", () => {
  it("reports peers as unclear direction with low confidence (no fabricated call)", () => {
    const rt = buildReadThrough(base);
    expect(rt.confidence).toBe("low");
    expect(rt.peers.length).toBeGreaterThan(0);
    for (const p of rt.peers) expect(p.direction).toBe("unclear");
  });

  it("returns no peers when none are supplied", () => {
    const rt = buildReadThrough({ ...base, peers: [] });
    expect(rt.peers).toHaveLength(0);
  });
});
