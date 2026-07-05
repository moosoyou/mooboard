import { describe, it, expect } from "vitest";
import { diffMacro } from "../macroDiff";
import type { MacroSnapshot } from "../macroSnapshot";

function snap(over: Partial<MacroSnapshot> = {}): MacroSnapshot {
  return {
    capturedAt: over.capturedAt ?? "2026-07-06T21:00:00Z",
    regime: over.regime ?? "mixed",
    riskOn: over.riskOn ?? 2,
    riskOff: over.riskOff ?? 2,
    defensivePressure: over.defensivePressure ?? 1,
    rateDirection: over.rateDirection ?? "flat",
    vixBand: over.vixBand ?? "elevated",
    closes: over.closes ?? { spx: 5000, nbi: 4500, vix: 18, tnx: 4.5, dxy: 100 },
  };
}

describe("diffMacro", () => {
  it("cold start (no prior) is a baseline — zero changes", () => {
    expect(diffMacro(null, snap())).toEqual([]);
  });

  it("identical buckets — zero changes (raw level drift is never banked)", () => {
    const prev = snap({ closes: { spx: 5000, nbi: 4500, vix: 18, tnx: 4.5, dxy: 100 } });
    const next = snap({ closes: { spx: 5123, nbi: 4488, vix: 19, tnx: 4.52, dxy: 101 } }); // levels moved, buckets same
    expect(diffMacro(prev, next)).toEqual([]);
  });

  it("regime flip is HIGH, with the factual delta", () => {
    const changes = diffMacro(snap({ regime: "risk-on" }), snap({ regime: "risk-off" }));
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ kind: "regime", prev: "Risk-on", next: "Risk-off", severity: "high", detectedAt: "2026-07-06T21:00:00Z" });
  });

  it("vix-band cross is HIGH only when entering stressed, else MEDIUM", () => {
    expect(diffMacro(snap({ vixBand: "elevated" }), snap({ vixBand: "stressed" }))[0]).toMatchObject({ kind: "vix-band", severity: "high", next: "Stressed" });
    expect(diffMacro(snap({ vixBand: "elevated" }), snap({ vixBand: "calm" }))[0]).toMatchObject({ kind: "vix-band", severity: "medium", next: "Calm" });
  });

  it("rate-direction flip is MEDIUM", () => {
    const changes = diffMacro(snap({ rateDirection: "rising" }), snap({ rateDirection: "falling" }));
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ kind: "rate-direction", prev: "Rising", next: "Falling", severity: "medium" });
  });

  it("emits one change per flipped signal when several move at once", () => {
    const prev = snap({ regime: "risk-on", vixBand: "elevated", rateDirection: "rising" });
    const next = snap({ regime: "risk-off", vixBand: "stressed", rateDirection: "falling" });
    const kinds = diffMacro(prev, next).map((c) => c.kind);
    expect(kinds).toEqual(["regime", "vix-band", "rate-direction"]);
  });
});
