import { describe, it, expect } from "vitest";
import type { MaterialChange } from "../trialDiff";
import { isTerminalStatus, isIntoTerminalTransition, keepUniverseChange } from "../activeFilter";

const chg = (over: Partial<MaterialChange>): MaterialChange => ({
  nctId: "NCT00000001",
  field: "enrollment",
  kind: "enrollment",
  prev: null,
  next: null,
  severity: "medium",
  detectedAt: "2026-07-01T00:00:00Z",
  ...over,
});

const status = (prev: string, next: string): MaterialChange =>
  chg({ field: "overallStatus", kind: "status", prev, next });

describe("isTerminalStatus", () => {
  it("is true only for Completed / Terminated / Withdrawn (case-insensitive)", () => {
    for (const s of ["COMPLETED", "TERMINATED", "WITHDRAWN", "completed", "Terminated"]) {
      expect(isTerminalStatus(s)).toBe(true);
    }
  });
  it("is false for active/suspended/unknown (SUSPENDED can resume)", () => {
    for (const s of ["RECRUITING", "ACTIVE_NOT_RECRUITING", "ENROLLING_BY_INVITATION", "SUSPENDED", "NOT_YET_RECRUITING", "", null, undefined]) {
      expect(isTerminalStatus(s)).toBe(false);
    }
  });
  it("strips a 'STATUS — whyStopped' suffix before matching", () => {
    expect(isTerminalStatus("TERMINATED — Lack of efficacy")).toBe(true);
    expect(isTerminalStatus("WITHDRAWN — No participants")).toBe(true);
  });
});

describe("isIntoTerminalTransition", () => {
  it("is true for a non-terminal → terminal status change (incl. whyStopped suffix)", () => {
    expect(isIntoTerminalTransition(status("RECRUITING", "TERMINATED — Lack of efficacy"))).toBe(true);
    expect(isIntoTerminalTransition(status("ACTIVE_NOT_RECRUITING", "COMPLETED"))).toBe(true);
  });
  it("is false for terminal → terminal (already dead, not the kill)", () => {
    expect(isIntoTerminalTransition(status("COMPLETED", "TERMINATED — X"))).toBe(false);
  });
  it("is false for a non-status change", () => {
    expect(isIntoTerminalTransition(chg({ field: "enrollment" }))).toBe(false);
  });
});

describe("keepUniverseChange (active-only rule)", () => {
  it("keeps ALL changes on an active trial", () => {
    expect(keepUniverseChange(chg({ field: "enrollment" }), "RECRUITING")).toBe(true);
    expect(keepUniverseChange(status("RECRUITING", "ACTIVE_NOT_RECRUITING"), "ACTIVE_NOT_RECRUITING")).toBe(true);
  });

  it("keeps the halt/completion transition even though the trial is now terminal", () => {
    // The change that killed it — highest signal, never suppressed.
    expect(keepUniverseChange(status("RECRUITING", "TERMINATED — Lack of efficacy"), "TERMINATED")).toBe(true);
    expect(keepUniverseChange(status("ACTIVE_NOT_RECRUITING", "COMPLETED"), "COMPLETED")).toBe(true);
  });

  it("drops admin-edit noise on an already-terminal trial", () => {
    expect(keepUniverseChange(chg({ field: "enrollment" }), "COMPLETED")).toBe(false);
    expect(keepUniverseChange(chg({ field: "primaryCompletion", kind: "date_shift" }), "TERMINATED")).toBe(false);
  });

  it("drops a terminal → terminal re-status on a dead trial (not the kill)", () => {
    expect(keepUniverseChange(status("COMPLETED", "TERMINATED — X"), "TERMINATED")).toBe(false);
  });

  it("keeps changes when the current status is unknown/unmapped (never over-filters)", () => {
    expect(keepUniverseChange(chg({ field: "enrollment" }), undefined)).toBe(true);
    expect(keepUniverseChange(chg({ field: "enrollment" }), "")).toBe(true);
  });
});
