import { describe, expect, it } from "vitest";
import { CONFERENCES, daysUntil, formatRange, isLive, upcomingConferences } from "../conferences";

const at = (iso: string) => new Date(iso + "T12:00:00Z");

describe("conference data integrity", () => {
  it("every entry has end >= start, an official source, and a verification date", () => {
    for (const c of CONFERENCES) {
      expect(Date.parse(c.end)).toBeGreaterThanOrEqual(Date.parse(c.start));
      expect(c.sourceUrl).toMatch(/^https:\/\//);
      expect(c.verifiedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("has no duplicate ids", () => {
    const ids = CONFERENCES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("daysUntil", () => {
  const esmo = CONFERENCES.find((c) => c.id === "esmo-2026")!;

  it("counts whole UTC days to the start date", () => {
    expect(daysUntil(esmo, at("2026-10-23"))).toBe(0);
    expect(daysUntil(esmo, at("2026-10-20"))).toBe(3);
    expect(daysUntil(esmo, at("2026-10-24"))).toBe(-1);
  });
});

describe("isLive", () => {
  const esmo = CONFERENCES.find((c) => c.id === "esmo-2026")!;

  it("is live across the whole range inclusive", () => {
    expect(isLive(esmo, at("2026-10-23"))).toBe(true);
    expect(isLive(esmo, at("2026-10-25"))).toBe(true);
    expect(isLive(esmo, at("2026-10-27"))).toBe(true);
    expect(isLive(esmo, at("2026-10-22"))).toBe(false);
    expect(isLive(esmo, at("2026-10-28"))).toBe(false);
  });
});

describe("upcomingConferences", () => {
  it("returns future + live conferences sorted by start date", () => {
    const list = upcomingConferences(at("2026-07-18"));
    expect(list.length).toBe(CONFERENCES.length);
    expect(list[0].id).toBe("esc-2026");
    const starts = list.map((c) => c.start);
    expect([...starts].sort()).toEqual(starts);
  });

  it("keeps recently-ended conferences for the recap window", () => {
    const list = upcomingConferences(at("2026-09-01"), 7);
    expect(list.some((c) => c.id === "esc-2026")).toBe(true); // ended Aug 31, 1 day ago
  });

  it("drops conferences ended beyond the recap window", () => {
    const list = upcomingConferences(at("2026-09-10"), 7);
    expect(list.some((c) => c.id === "esc-2026")).toBe(false); // ended Aug 31, 10 days ago
  });
});

describe("formatRange", () => {
  it("collapses the month when start and end share it", () => {
    expect(formatRange("2026-09-12", "2026-09-15")).toBe("Sep 12–15");
  });

  it("shows both months across a boundary", () => {
    expect(formatRange("2026-09-28", "2026-10-02")).toBe("Sep 28 – Oct 2");
  });
});
