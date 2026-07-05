import { describe, it, expect } from "vitest";
import { isoWeekId, isoWeekRange, isoWeekStartOf, enumerateWeeks, isoWeekLabel } from "../isoWeek";

const d = (iso: string) => new Date(iso);

describe("isoWeekId", () => {
  it("computes ISO week-year/number (incl. year-boundary weeks)", () => {
    expect(isoWeekId(d("2021-01-04T00:00:00Z"))).toBe("2021-W01"); // Mon of W01
    expect(isoWeekId(d("2021-01-03T12:00:00Z"))).toBe("2020-W53"); // Sun belongs to 2020-W53
    expect(isoWeekId(d("2020-12-31T00:00:00Z"))).toBe("2020-W53"); // 2020 has 53 weeks
    expect(isoWeekId(d("2016-01-01T00:00:00Z"))).toBe("2015-W53"); // Jan 1 → prior year
    expect(isoWeekId(d("2026-06-30T12:00:00Z"))).toBe("2026-W27");
  });
});

describe("isoWeekRange", () => {
  it("returns a half-open Mon..next-Mon window", () => {
    const r = isoWeekRange("2021-W01");
    expect(r).toEqual({ startIso: "2021-01-04T00:00:00.000Z", endIso: "2021-01-11T00:00:00.000Z" });
  });

  it("window is exactly 7 days and round-trips to its own id", () => {
    const r = isoWeekRange("2026-W27")!;
    expect(new Date(r.endIso).getTime() - new Date(r.startIso).getTime()).toBe(7 * 86_400_000);
    expect(isoWeekId(new Date(r.startIso))).toBe("2026-W27");
    expect(isoWeekId(new Date(new Date(r.endIso).getTime() - 1))).toBe("2026-W27"); // last ms still in-week
  });

  it("accepts a real W53 and rejects a non-existent one", () => {
    expect(isoWeekRange("2020-W53")).not.toBeNull(); // 2020 is a 53-week year
    expect(isoWeekRange("2021-W53")).toBeNull(); // 2021 has only 52 weeks
  });

  it("rejects malformed ids", () => {
    expect(isoWeekRange("2026-W1")).toBeNull(); // not zero-padded
    expect(isoWeekRange("2026-27")).toBeNull();
    expect(isoWeekRange("2026-W00")).toBeNull();
    expect(isoWeekRange("garbage")).toBeNull();
  });
});

describe("isoWeekStartOf", () => {
  it("snaps any day to its Monday 00:00 UTC", () => {
    expect(isoWeekStartOf(d("2026-07-01T18:30:00Z")).toISOString()).toBe("2026-06-29T00:00:00.000Z");
    expect(isoWeekStartOf(d("2026-06-29T00:00:00Z")).toISOString()).toBe("2026-06-29T00:00:00.000Z");
  });
});

describe("enumerateWeeks", () => {
  it("lists inclusive weeks ascending across a year boundary", () => {
    expect(enumerateWeeks("2025-12-20T00:00:00Z", "2026-01-10T00:00:00Z")).toEqual([
      "2025-W51",
      "2025-W52",
      "2026-W01",
      "2026-W02",
    ]);
  });

  it("returns a single week when from and to share a week, and [] when reversed", () => {
    expect(enumerateWeeks("2026-06-29T00:00:00Z", "2026-07-05T23:59:59Z")).toEqual(["2026-W27"]);
    expect(enumerateWeeks("2026-07-10T00:00:00Z", "2026-07-01T00:00:00Z")).toEqual([]);
  });
});

describe("isoWeekLabel", () => {
  it("labels the Mon–Sun span, null for a bad id", () => {
    expect(isoWeekLabel("2026-W27")).toBe("Jun 29 – Jul 5");
    expect(isoWeekLabel("nope")).toBeNull();
  });
});
