import { describe, it, expect } from "vitest";
import { groupDigest, digestKind, summarizeKinds, buildShareText } from "../digestGroup";
import type { UniverseChange } from "../../../components/biopharma/trialChange/changeFormat";
import type { MaterialChange } from "../trialDiff";

/** Minimal UniverseChange builder for the digest grouping tests. */
function ch(p: Partial<UniverseChange> & Pick<UniverseChange, "nctId" | "kind">): UniverseChange {
  return {
    nctId: p.nctId,
    field: p.field ?? "overallStatus",
    kind: p.kind,
    prev: p.prev ?? null,
    next: p.next ?? null,
    direction: p.direction,
    magnitudeDays: p.magnitudeDays,
    severity: p.severity ?? "medium",
    detectedAt: p.detectedAt ?? "2026-07-01T00:00:00.000Z",
    symbols: p.symbols ?? [],
    sponsor: p.sponsor ?? null,
  } as UniverseChange;
}

describe("digestKind", () => {
  it("collapses the three date kinds into one bucket and passes the rest through", () => {
    expect(digestKind("status")).toBe("status");
    expect(digestKind("enrollment")).toBe("enrollment");
    expect(digestKind("date_shift")).toBe("date");
    expect(digestKind("date_type_flip")).toBe("date");
    expect(digestKind("precision_increase")).toBe("date");
    expect(digestKind("phase")).toBe("phase");
    expect(digestKind("arm")).toBe("arm");
    expect(digestKind("results_posted")).toBe("results");
  });
});

describe("groupDigest", () => {
  it("empty input yields empty groups and zeroed totals", () => {
    const d = groupDigest([]);
    expect(d.groups).toEqual([]);
    expect(d.totalChanges).toBe(0);
    expect(d.sponsorCount).toBe(0);
    expect(d.kindTotals).toEqual({ status: 0, enrollment: 0, date: 0, phase: 0, arm: 0, results: 0 });
  });

  it("groups a company's trials under its lead ticker regardless of sponsor banking", () => {
    const d = groupDigest([
      ch({ nctId: "NCT1", kind: "status", field: "overallStatus", symbols: ["REGN"], sponsor: "Regeneron" }),
      ch({ nctId: "NCT2", kind: "enrollment", field: "enrollment", symbols: ["REGN"], sponsor: null }),
    ]);
    expect(d.groups).toHaveLength(1);
    expect(d.sponsorCount).toBe(1);
    const g = d.groups[0];
    expect(g.key).toBe("t:REGN");
    expect(g.symbols).toEqual(["REGN"]);
    expect(g.sponsor).toBe("Regeneron"); // first banked name wins
    expect(g.label).toBe("Regeneron");
    expect(g.count).toBe(2);
    expect(g.kindCounts).toEqual({ status: 1, enrollment: 1 });
  });

  it("groups ticker-less changes by sponsor name; falls back to an Unmapped bucket", () => {
    const d = groupDigest([
      ch({ nctId: "NCT3", kind: "status", symbols: [], sponsor: "Acme Bio" }),
      ch({ nctId: "NCT4", kind: "status", symbols: [], sponsor: null }),
    ]);
    const byLabel = Object.fromEntries(d.groups.map((g) => [g.label, g]));
    expect(byLabel["Acme Bio"].key).toBe("s:acme bio");
    expect(byLabel["Unmapped trials"].key).toBe("__unmapped__");
  });

  it("orders groups by high-severity then count, and sinks the unmapped bucket", () => {
    const d = groupDigest([
      ch({ nctId: "U1", kind: "status", symbols: [], sponsor: null, severity: "high" }), // unmapped, high
      ch({ nctId: "A1", kind: "enrollment", field: "enrollment", symbols: ["AAA"], severity: "medium" }),
      ch({ nctId: "A2", kind: "enrollment", field: "enrollment", symbols: ["AAA"], severity: "medium" }),
      ch({ nctId: "B1", kind: "status", symbols: ["BBB"], severity: "high" }),
    ]);
    // BBB (1 high) before AAA (0 high, 2 rows); unmapped last despite its high.
    expect(d.groups.map((g) => g.key)).toEqual(["t:BBB", "t:AAA", "__unmapped__"]);
  });

  it("sorts rows within a group by severity then newest-first", () => {
    const d = groupDigest([
      ch({ nctId: "N", kind: "enrollment", field: "enrollment", symbols: ["X"], severity: "medium", detectedAt: "2026-07-01T00:00:00.000Z" }),
      ch({ nctId: "N", kind: "status", symbols: ["X"], severity: "high", detectedAt: "2026-06-30T00:00:00.000Z" }),
      ch({ nctId: "N", kind: "enrollment", field: "enrollment", symbols: ["X"], severity: "medium", detectedAt: "2026-07-03T00:00:00.000Z" }),
    ]);
    const rows = d.groups[0].rows;
    expect(rows[0].severity).toBe("high"); // high first
    expect(rows[1].detectedAt).toBe("2026-07-03T00:00:00.000Z"); // then newer medium
    expect(rows[2].detectedAt).toBe("2026-07-01T00:00:00.000Z");
  });

  it("reuses the feed formatters for row label/delta and links CT.gov", () => {
    const d = groupDigest([
      ch({ nctId: "NCT9", kind: "status", field: "overallStatus", prev: "RECRUITING", next: "COMPLETED", symbols: ["Z"] }),
    ]);
    const r = d.groups[0].rows[0];
    expect(r.fieldLabel).toBe("Status");
    expect(r.delta).toBe("RECRUITING → COMPLETED");
    expect(r.sourceUrl).toBe("https://clinicaltrials.gov/study/NCT9");
  });

  it("kindTotals count every row across the digest", () => {
    const d = groupDigest([
      ch({ nctId: "1", kind: "status", symbols: ["A"] }),
      ch({ nctId: "2", kind: "date_shift", field: "primaryCompletion", symbols: ["A"] }),
      ch({ nctId: "3", kind: "date_type_flip", field: "primaryCompletion", symbols: ["B"] }),
    ]);
    expect(d.kindTotals.status).toBe(1);
    expect(d.kindTotals.date).toBe(2);
    expect(summarizeKinds(d.kindTotals)).toEqual([
      { label: "Status", count: 1 },
      { label: "Date shift", count: 2 },
    ]);
  });
});

describe("buildShareText", () => {
  it("emits a factual, source-tagged, sponsor-grouped block", () => {
    const d = groupDigest([
      ch({ nctId: "NCT100", kind: "status", field: "overallStatus", prev: "RECRUITING", next: "COMPLETED", symbols: ["REGN"], severity: "high" }),
      ch({ nctId: "NCT101", kind: "enrollment", field: "enrollment", prev: "850", next: "149", direction: "down", symbols: ["REGN"] }),
    ]);
    const txt = buildShareText(d, "Jun 27–Jul 4");
    expect(txt).toContain("Biopharma weekly digest — Jun 27–Jul 4");
    expect(txt).toContain("2 material trial changes · 1 sponsor");
    expect(txt).toContain("Status RECRUITING → COMPLETED [NCT100]");
    expect(txt).toContain("mooboard.xyz/digest");
    expect(txt).not.toMatch(/buy|sell|bullish|bearish|opportunity/i); // no framing
  });

  it("has an honest empty block", () => {
    const txt = buildShareText(groupDigest([]), "Jun 27–Jul 4");
    expect(txt).toContain("No material trial changes in the past 7 days");
  });
});
