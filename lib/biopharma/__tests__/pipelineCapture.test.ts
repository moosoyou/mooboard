import { describe, expect, it } from "vitest";
import {
  LEGACY_PAGE_CAP,
  PARSER_REPARSE,
  isPagedCapture,
  legacyNoise,
  pagedEra,
  planCapture,
  priorTrust,
  type EraRun,
  type PagedEra,
} from "../pipelineCapture";
import type { ProgramRow } from "../pipelineDiff";
import type { PipelineCoverage } from "../pipelineStats";

const row = (asset: string, indication = "Breast cancer", phase: ProgramRow["phase"] = "Phase 3"): ProgramRow => ({
  symbol: "AZN",
  assetKey: asset.toLowerCase(),
  asset,
  indication,
  phase,
  nctIds: ["NCT00000001"],
});

/** `n` distinct single-program assets, named from `start`. */
const rows = (n: number, start = 0): ProgramRow[] => Array.from({ length: n }, (_, i) => row(`Asset-${start + i}`));

const full = (total: number): PipelineCoverage => ({ read: total, total, truncated: false });
const NO_ERA: PagedEra = { since: null, rebaselined: new Map() };

describe("planCapture — truncated reads", () => {
  it("neither banks nor diffs a truncated read, and says what it read", () => {
    const plan = planCapture({
      symbol: "AZN",
      next: rows(40),
      coverage: { read: 1000, total: 1400, truncated: true },
      prior: { captureDate: "2026-09-29", rows: rows(90) },
      era: NO_ERA,
    });
    expect(plan.status).toBe("truncated");
    expect(plan.bank).toBe(false);
    expect(plan.changes).toEqual([]);
    expect(plan.note).toContain("read 1000 of 1400");
  });

  it("is truncated even with no prior — a partial read is never a baseline", () => {
    const plan = planCapture({
      symbol: "AZN",
      next: rows(40),
      coverage: { read: 1000, total: null, truncated: true },
      prior: null,
      era: NO_ERA,
    });
    expect(plan.status).toBe("truncated");
    expect(plan.bank).toBe(false);
    expect(plan.note).toContain("read 1000 of ?");
  });
});

describe("planCapture — ordinary captures", () => {
  it("does not bank an empty read", () => {
    const plan = planCapture({ symbol: "ZTS", next: [], coverage: full(0), prior: null, era: NO_ERA });
    expect(plan).toMatchObject({ status: "empty", bank: false, changes: [] });
  });

  it("banks a first capture as a baseline with no changes", () => {
    const plan = planCapture({ symbol: "ZLAB", next: rows(7), coverage: full(9), prior: null, era: NO_ERA });
    expect(plan).toMatchObject({ status: "baseline", bank: true, changes: [] });
  });

  it("diffs against a legacy prior when the old page held the whole registry", () => {
    // 150 active trials fit inside the old page of 200 — the legacy capture is
    // a complete read, so today's movement is real and must not be swallowed.
    const plan = planCapture({
      symbol: "SNY",
      next: [...rows(20), row("Newmab")],
      coverage: full(150),
      prior: { captureDate: "2026-09-27", rows: rows(20) },
      era: NO_ERA,
    });
    expect(plan.status).toBe("ok");
    expect(plan.bank).toBe(true);
    expect(plan.changes.map((c) => [c.kind, c.asset])).toEqual([["asset_new", "Newmab"]]);
  });

  it("still refuses a collapsed read on a trusted prior", () => {
    const plan = planCapture({
      symbol: "SNY",
      next: rows(5),
      coverage: full(150),
      prior: { captureDate: "2026-09-27", rows: rows(40) },
      era: NO_ERA,
    });
    expect(plan).toMatchObject({ status: "collapsed", bank: false, changes: [] });
  });
});

describe("planCapture — the transition from the single-page reader", () => {
  it("re-baselines a sponsor over the old cap instead of diffing its legacy slice", () => {
    // The legacy capture was a random 200 of 502: the full read would call
    // every asset outside that slice "new".
    const plan = planCapture({
      symbol: "AZN",
      next: rows(146),
      coverage: full(502),
      prior: { captureDate: "2026-09-27", rows: rows(60, 100) },
      era: NO_ERA,
    });
    expect(plan.status).toBe("rebaseline");
    expect(plan.bank).toBe(true);
    expect(plan.changes).toEqual([]);
    expect(plan.note).toContain(`one legacy page of ${LEGACY_PAGE_CAP} of 502`);
  });

  it("re-baselines a sponsor whose query was corrected, whatever its size", () => {
    // GSK: 3 subsidiary trials under the old query, 162 under GlaxoSmithKline.
    const plan = planCapture({
      symbol: "GSK",
      next: rows(119),
      coverage: full(162),
      prior: { captureDate: "2026-09-27", rows: rows(3, 500) },
      era: NO_ERA,
    });
    expect(plan.status).toBe("rebaseline");
    expect(plan.changes).toEqual([]);
    expect(plan.note).toContain("different CT.gov sponsor query");
  });

  it("diffs normally once the prior is the sponsor's own re-baseline", () => {
    const era = pagedEra([{ symbol: "AZN", captureDate: "2026-09-29", status: "rebaseline" }]);
    const plan = planCapture({
      symbol: "AZN",
      next: [...rows(146), row("Newmab")],
      coverage: full(503),
      prior: { captureDate: "2026-09-29", rows: rows(146) },
      era,
    });
    expect(plan.status).toBe("ok");
    expect(plan.changes.map((c) => [c.kind, c.asset])).toEqual([["asset_new", "Newmab"]]);
  });

  it("walks a whole switch: legacy day, first paged run, next day", () => {
    const log: EraRun[] = [];
    // Last legacy run (09-28): nothing paged-only in the log yet.
    const d0 = { captureDate: "2026-09-28" };

    // First paged run, 09-29. AZN is over the old cap -> rebaseline; SNY fits
    // under it -> its legacy prior is trusted and diffed.
    let era = pagedEra(log);
    const azn1 = planCapture({ symbol: "AZN", next: rows(146), coverage: full(502), prior: { ...d0, rows: rows(60) }, era });
    const sny1 = planCapture({ symbol: "SNY", next: rows(20), coverage: full(180), prior: { ...d0, rows: rows(20) }, era });
    expect(azn1.status).toBe("rebaseline");
    expect(sny1.status).toBe("ok");
    log.push({ symbol: "AZN", captureDate: "2026-09-29", status: azn1.status });
    log.push({ symbol: "SNY", captureDate: "2026-09-29", status: sny1.status });

    // 09-30: AZN diffs against its re-baseline. SNY has crossed 200 overnight,
    // but its 09-29 prior was a paged read — a capture on the switch day is
    // only vouched for by its own rebaseline, so SNY is re-baselined once
    // (the documented edge), never twice.
    era = pagedEra(log);
    const azn2 = planCapture({ symbol: "AZN", next: rows(146), coverage: full(502), prior: { captureDate: "2026-09-29", rows: rows(146) }, era });
    expect(azn2).toMatchObject({ status: "ok", changes: [] });
    const sny2 = planCapture({ symbol: "SNY", next: rows(21), coverage: full(201), prior: { captureDate: "2026-09-29", rows: rows(20) }, era });
    expect(sny2.status).toBe("rebaseline");
    log.push({ symbol: "SNY", captureDate: "2026-09-30", status: sny2.status });

    // 10-01: every capture after the switch day is paged; nothing re-baselines.
    era = pagedEra(log);
    const sny3 = planCapture({ symbol: "SNY", next: rows(21), coverage: full(230), prior: { captureDate: "2026-09-30", rows: rows(21) }, era });
    expect(sny3).toMatchObject({ status: "ok", changes: [] });
    // A brand-new symbol over 200 simply baselines.
    const nvs3 = planCapture({ symbol: "NVS", next: rows(146), coverage: full(368), prior: null, era });
    expect(nvs3.status).toBe("baseline");
  });

  it("diffs a symbol normally the day after its first-ever capture lands on the switch day", () => {
    // ZLAB: its query was corrected in the same release, but every legacy read
    // was empty, so nothing legacy was ever banked. Its switch-day capture is a
    // plain baseline written by the paged reader, and must be trusted on D+1 —
    // not re-baselined as a "different sponsor query", and not listed as
    // legacy noise.
    const log: EraRun[] = [];
    let era = pagedEra(log);
    const azn1 = planCapture({ symbol: "AZN", next: rows(146), coverage: full(502), prior: { captureDate: "2026-09-28", rows: rows(60) }, era });
    const zlab1 = planCapture({ symbol: "ZLAB", next: rows(7), coverage: full(9), prior: null, era });
    expect(azn1.status).toBe("rebaseline");
    expect(zlab1).toMatchObject({ status: "baseline", bank: true, changes: [] });
    log.push({ symbol: "AZN", captureDate: "2026-09-29", status: azn1.status });
    log.push({ symbol: "ZLAB", captureDate: "2026-09-29", status: zlab1.status });

    era = pagedEra(log);
    const zlab2 = planCapture({
      symbol: "ZLAB",
      next: [...rows(7), row("Newmab")],
      coverage: full(10),
      prior: { captureDate: "2026-09-29", rows: rows(7) },
      era,
    });
    expect(zlab2.status).toBe("ok");
    expect(zlab2.note).toBeUndefined();
    expect(zlab2.changes.map((c) => [c.kind, c.asset])).toEqual([["asset_new", "Newmab"]]);
    log.push({ symbol: "ZLAB", captureDate: "2026-09-30", status: zlab2.status });
    expect(legacyNoise(pagedEra(log))).toEqual({ symbols: ["AZN"], through: "2026-09-29" });
  });

  it("re-baselines a sponsor whose first paged read was truncated, on its next full read", () => {
    // 09-29: AZN truncated (not banked). The switch is dated by that row alone.
    const era = pagedEra([{ symbol: "AZN", captureDate: "2026-09-29", status: "truncated" }]);
    expect(era.since).toBe("2026-09-29");
    const plan = planCapture({
      symbol: "AZN",
      next: rows(146),
      coverage: full(502),
      prior: { captureDate: "2026-09-28", rows: rows(60) }, // still the legacy capture
      era,
    });
    expect(plan.status).toBe("rebaseline");
  });

  it("treats a capture with no reader coverage as unable to vouch for a legacy prior", () => {
    const plan = planCapture({
      symbol: "SNY",
      next: rows(20),
      coverage: undefined,
      prior: { captureDate: "2026-09-27", rows: rows(20) },
      era: NO_ERA,
    });
    expect(plan.status).toBe("rebaseline");
  });
});

describe("pagedEra / isPagedCapture / priorTrust", () => {
  const era = pagedEra([
    { symbol: "PFE", captureDate: "2026-09-30", status: "rebaseline" },
    { symbol: "AZN", captureDate: "2026-09-29", status: "rebaseline" },
    { symbol: "AZN", captureDate: "2026-10-04", status: "rebaseline" },
    { symbol: "LLY", captureDate: "2026-10-02", status: "truncated" },
    { symbol: "SNY", captureDate: "2026-09-20", status: "ok" }, // ignored: not paged-only
  ]);

  it("dates the switch by the earliest paged-only status, and keeps each symbol's FIRST rebaseline", () => {
    expect(era.since).toBe("2026-09-29");
    expect(era.rebaselined.get("AZN")).toBe("2026-09-29");
    expect(era.rebaselined.get("PFE")).toBe("2026-09-30");
    expect(era.rebaselined.has("LLY")).toBe(false); // truncated dates the switch, isn't a rebaseline
  });

  it("classifies captures around the switch", () => {
    expect(isPagedCapture("AZN", "2026-09-28", era)).toBe(false); // legacy
    expect(isPagedCapture("AZN", "2026-09-29", era)).toBe(true); // its own rebaseline
    expect(isPagedCapture("SNY", "2026-09-29", era)).toBe(false); // switch day, ambiguous
    expect(isPagedCapture("SNY", "2026-09-30", era)).toBe(true); // strictly after
    expect(isPagedCapture("SNY", "2026-09-30", { since: null, rebaselined: new Map() })).toBe(false);
  });

  it("trusts a legacy prior only when the old page could hold the registry", () => {
    expect(priorTrust("SNY", "2026-09-28", LEGACY_PAGE_CAP, era)).toEqual({ trusted: true });
    expect(priorTrust("SNY", "2026-09-28", LEGACY_PAGE_CAP + 1, era).trusted).toBe(false);
    expect(priorTrust("GSK", "2026-09-28", 162, era).trusted).toBe(false);
    // Once paged, size no longer matters.
    expect(priorTrust("SNY", "2026-10-01", 900, era)).toEqual({ trusted: true });
    expect(priorTrust("GSK", "2026-10-01", 162, era)).toEqual({ trusted: true });
  });
});

describe("legacyNoise", () => {
  it("is null until the paged reader has re-baselined something", () => {
    expect(legacyNoise({ since: null, rebaselined: new Map() })).toBeNull();
    expect(legacyNoise(pagedEra([{ symbol: "LLY", captureDate: "2026-09-29", status: "truncated" }]))).toBeNull();
  });

  it("suppresses every re-baselined symbol's changes through the switch day", () => {
    const era = pagedEra([
      { symbol: "PFE", captureDate: "2026-09-29", status: "rebaseline" },
      { symbol: "AZN", captureDate: "2026-09-29", status: "rebaseline" },
      { symbol: "GSK", captureDate: "2026-10-01", status: "rebaseline" },
    ]);
    expect(legacyNoise(era)).toEqual({ symbols: ["AZN", "GSK", "PFE"], through: "2026-09-29" });
  });
});

describe("planCapture — the combination-product parser fix", () => {
  const argx = (n: number, start = 0) => rows(n, start).map((r) => ({ ...r, symbol: "ARGX" }));
  const BEFORE = PARSER_REPARSE.before;

  it("lists only sponsors whose read changed and that have banked history", () => {
    for (const s of ["JNJ", "4578.T", "ARGX", "MRK.DE"]) expect(PARSER_REPARSE.symbols.has(s), s).toBe(true);
    // Nothing was ever banked for these, so they baseline on their own.
    expect(PARSER_REPARSE.symbols.has("HALO")).toBe(false);
    expect(PARSER_REPARSE.symbols.has("ZLAB")).toBe(false);
  });

  it("re-parses a listed sponsor under the old cap instead of diffing its old-parser prior", () => {
    const plan = planCapture({
      symbol: "ARGX",
      next: argx(36),
      coverage: full(44),
      prior: { captureDate: "2026-09-28", rows: argx(33) },
      era: NO_ERA,
    });
    expect(plan.status).toBe("reparse");
    expect(plan.bank).toBe(true);
    expect(plan.changes).toEqual([]);
    expect(plan.note).toMatch(/combination-product parser fix/);
  });

  it("lets a legacy re-baseline win for a listed sponsor over the cap — its history is noise anyway", () => {
    const plan = planCapture({
      symbol: "AZN",
      next: rows(310),
      coverage: full(502),
      prior: { captureDate: "2026-09-28", rows: rows(137) },
      era: NO_ERA,
    });
    expect(plan.status).toBe("rebaseline");
  });

  it("diffs a listed sponsor normally once its prior was written by the fixed parser", () => {
    const era = pagedEra([{ symbol: "ARGX", captureDate: BEFORE, status: "reparse" }]);
    const plan = planCapture({
      symbol: "ARGX",
      next: [...argx(36), ...argx(1, 99)],
      coverage: full(45),
      prior: { captureDate: BEFORE, rows: argx(36) },
      era,
    });
    expect(plan.status).toBe("ok");
    expect(plan.changes.map((c) => c.kind)).toEqual(["asset_new"]);
  });

  it("never touches a sponsor the fix did not change", () => {
    const plan = planCapture({
      symbol: "VRTX",
      next: rows(20),
      coverage: full(60),
      prior: { captureDate: "2026-09-28", rows: rows(20) },
      era: NO_ERA,
    });
    expect(plan.status).toBe("ok");
  });

  it("vouches for a switch-day reparse, so a sponsor at the cap that crosses it next day is not re-baselined", () => {
    // JNJ sat at 196 active trials on the switch day. Without the reparse
    // vouching for that capture, the strictly-after rule would call it legacy,
    // and crossing 200 the next day would re-baseline it and swallow a day.
    const era = pagedEra([
      { symbol: "AZN", captureDate: BEFORE, status: "rebaseline" },
      { symbol: "JNJ", captureDate: BEFORE, status: "reparse" },
    ]);
    expect(isPagedCapture("JNJ", BEFORE, era)).toBe(true);
    expect(priorTrust("JNJ", BEFORE, 203, era)).toEqual({ trusted: true });
  });

  it("keeps a re-parsed sponsor's earlier changes in the feed — only re-baselines are legacy noise", () => {
    const era = pagedEra([
      { symbol: "AZN", captureDate: BEFORE, status: "rebaseline" },
      { symbol: "ARGX", captureDate: BEFORE, status: "reparse" },
      { symbol: "JNJ", captureDate: BEFORE, status: "reparse" },
    ]);
    expect(legacyNoise(era)).toEqual({ symbols: ["AZN"], through: BEFORE });
    // A reparse alone still dates the switch, but suppresses nothing.
    expect(legacyNoise(pagedEra([{ symbol: "ARGX", captureDate: BEFORE, status: "reparse" }]))).toBeNull();
    expect(pagedEra([{ symbol: "ARGX", captureDate: BEFORE, status: "reparse" }]).since).toBe(BEFORE);
  });
});
