import { describe, it, expect } from "vitest";
import { normalizeNctSponsorPairs } from "../nctSponsor";

describe("normalizeNctSponsorPairs", () => {
  it("uppercases the nct id, trims, and maps to row shape", () => {
    expect(normalizeNctSponsorPairs([{ nctId: " nct00000001 ", sponsor: " Eli Lilly and Company " }])).toEqual([
      { nct_id: "NCT00000001", sponsor: "Eli Lilly and Company" },
    ]);
  });

  it("preserves the sponsor name verbatim (case + punctuation)", () => {
    expect(normalizeNctSponsorPairs([{ nctId: "NCT00000002", sponsor: "Memorial Sloan Kettering Cancer Center" }])).toEqual([
      { nct_id: "NCT00000002", sponsor: "Memorial Sloan Kettering Cancer Center" },
    ]);
  });

  it("dedupes on the composite (nct_id, sponsor) key — idempotent re-runs", () => {
    const rows = normalizeNctSponsorPairs([
      { nctId: "NCT00000001", sponsor: "Roche" },
      { nctId: "NCT00000001", sponsor: "Roche" },
      { nctId: "nct00000001", sponsor: "Roche" },
    ]);
    expect(rows).toEqual([{ nct_id: "NCT00000001", sponsor: "Roche" }]);
  });

  it("collapses to one sponsor per NCT (nct_id is the PK; first wins)", () => {
    const rows = normalizeNctSponsorPairs([
      { nctId: "NCT00000003", sponsor: "FirstCo" },
      { nctId: "NCT00000003", sponsor: "SecondCo" },
    ]);
    expect(rows).toEqual([{ nct_id: "NCT00000003", sponsor: "FirstCo" }]);
  });

  it("drops pairs missing either leg (never a half association)", () => {
    expect(normalizeNctSponsorPairs([
      { nctId: "NCT00000001", sponsor: "" },
      { nctId: "", sponsor: "Pfizer" },
      { nctId: "   ", sponsor: "Pfizer" },
      { nctId: "NCT00000001", sponsor: "   " },
    ])).toEqual([]);
  });

  it("returns [] for empty input", () => {
    expect(normalizeNctSponsorPairs([])).toEqual([]);
  });
});
