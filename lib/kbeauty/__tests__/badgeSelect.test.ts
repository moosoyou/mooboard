import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { badgeSelection, type SelectionInput } from "../badgeSelect";
import { calendarDates } from "../history";
import { STAYER_MIN } from "../persistence";
import type { LaneDay } from "../trackRecord";
import { attribute, resolve } from "./shelfFixtures";
import { K, laneDaysOf, readOf, track, type DayFn, type Read } from "./trackFixtures";

/**
 * B7 — the selection (badgeSelect.ts): the Track record's own fold and gate,
 * stayers in its top 20 that hold a rank on today's read, the first `cap` in
 * track-record order.
 */

const TODAY = "2026-10-21";
const every: DayFn = () => ({});

function select(read: Read, market: "US" | "JP", cap: number, o: { today?: string; laneDays?: LaneDay[] } = {}) {
  const input: SelectionInput = {
    market,
    cap,
    today: o.today ?? TODAY,
    captures: read.captures,
    runs: read.runs,
    laneDays: o.laneDays ?? laneDaysOf(read),
    attribute,
    resolve,
  };
  return badgeSelection(input);
}

/**
 * A US list read 1 Aug – 21 Oct: Anua at #1 every day but today (a stayer not
 * on today's read), medicube at #2 every day, a listing at #3 on 20 of the
 * last 30 reads (a regular), every other rank filler held all along.
 */
function usRead(): Read {
  const day: DayFn = (d, i) => ({
    place: {
      ...(d === TODAY ? {} : { 1: K("ANUA000001", "Anua Heartleaf toner") }),
      2: K("MEDI000002", "medicube Zero Pore Pad"),
      ...(i % 3 === 0 ? {} : { 3: K("REGU000003", "Regular listing") }),
    },
  });
  return readOf("2026-08-01", TODAY, { US: day, JP: every });
}

describe("B7 — stayers on today's read, in track-record order, the first `cap`", () => {
  it("is the track record's own top 20: its stayers that hold a rank today, the first cap of them (parity with buildTrackRecord)", () => {
    const read = usRead();
    const lane = track(read).lanes.find((l) => l.market === "US")!;
    for (const cap of [5, 10, 20]) {
      const s = select(read, "US", cap);
      if (!s.ok) throw new Error(s.reason);
      const want = lane.record.filter((r) => r.cls === "STAYER" && r.latestRank != null).slice(0, cap);
      expect(s.selected.map((x) => x.asin)).toEqual(want.map((r) => r.asin));
      expect(s.selected.map((x) => x.recordRank)).toEqual(want.map((r) => r.recordRank));
      expect(s.selected.every((x) => x.presence >= STAYER_MIN && x.latestRank >= 1 && x.latestRank <= 100 && x.windowTo === TODAY)).toBe(true);
      expect(s.basis).toMatchObject({ node: "beauty", window: { from: "2026-09-22", to: TODAY }, reads: 30, minReads: 14, cap });
      expect(s.selected.length).toBe(Math.min(cap, s.basis.available));
    }
  });

  it("never asks for a stayer absent from today's read, and never for a regular", () => {
    const s = select(usRead(), "US", 20);
    if (!s.ok) throw new Error(s.reason);
    const lane = track(usRead()).lanes.find((l) => l.market === "US")!;
    // Anua is in the track-record top 20 — a stayer — but not on today's read.
    expect(lane.record.find((r) => r.asin === "ANUA000001")).toMatchObject({ cls: "STAYER", latestRank: null, present: 29 });
    expect(s.selected.map((x) => x.asin)).not.toContain("ANUA000001");
    expect(s.basis.availableAsins).not.toContain("ANUA000001");
    expect(s.selected.map((x) => x.asin)).not.toContain("REGU000003");
    expect(s.selected[0]).toMatchObject({ asin: "MEDI000002", recordRank: 1, latestRank: 2, present: 30, reads: 30, top10Days: 30, presence: 1 });
    // Anua (#3) is passed over; the next stayer on today's read (#4) is asked for in its place.
    const anua = lane.record.find((r) => r.asin === "ANUA000001")!;
    expect(anua.recordRank).toBe(3);
    expect(s.selected.map((x) => x.recordRank).slice(0, 3)).toEqual([1, 2, 4]);
  });

  it("stands down when Beauty was not read today", () => {
    const read = readOf("2026-08-01", "2026-10-20", { US: every });
    expect(select(read, "US", 5)).toEqual({ ok: false, reason: "Beauty not read today" });
    expect(select(usRead(), "US", 5, { today: "2026-10-22" })).toEqual({ ok: false, reason: "Beauty not read today" });
  });

  it("holds a lane with a break in its 30 days: 'the 30 days include a break on {date}' (the track record's T7b shape)", () => {
    const read = readOf("2026-08-15", TODAY, { US: (d) => (d <= "2026-10-15" ? {} : d === TODAY ? { shift: 29 } : null), UK: every, ES: every });
    expect(read.ledger.calendar.US.breaks.map((b) => b.date)).toEqual([TODAY]);
    expect(select(read, "US", 5)).toMatchObject({ ok: false, reason: `the 30 days include a break on ${TODAY}` });
  });

  it("asks the US for 14 reads in the 30 days, Japan for 10", () => {
    const read = readOf("2026-10-09", TODAY, { US: every, JP: every });
    expect(select(read, "US", 5)).toMatchObject({ ok: false, reason: "too few reads: 13 reads in the 30 days (at least 14)" });
    const jp = select(read, "JP", 5);
    expect(jp).toMatchObject({ ok: true, basis: { reads: 13, minReads: 10 } });
    const thin = readOf("2026-10-13", TODAY, { JP: every });
    expect(select(thin, "JP", 5)).toMatchObject({ ok: false, reason: "too few reads: 9 reads in the 30 days (at least 10)" });
  });

  it("stands down with no stayer on today's read", () => {
    // A fifth of the list changes every day (under the break threshold): no listing holds 80% of the reads.
    const read = readOf("2026-08-01", TODAY, { US: (_d, i) => ({ shift: i * 20 }) });
    expect(read.ledger.calendar.US.breaks).toEqual([]);
    expect(select(read, "US", 5)).toMatchObject({ ok: false, reason: "no stayers on today's read" });
  });

  it("reads lane days from readLaneDays alone: the board's newest read there makes a lane stale", () => {
    const read = usRead();
    const newer = [...laneDaysOf(read), ...calendarDates("2026-10-22", "2026-10-24").map((d) => ({ marketplace: "UK", node: "beauty", capture_date: d, slots: 100, ranks: 100 }))];
    expect(select(read, "US", 5, { laneDays: newer })).toMatchObject({ ok: false, reason: expect.stringMatching(/^stale: latest read 2026-10-21, 3 days behind 2026-10-24$/) });
    const src = fs.readFileSync(path.resolve(__dirname, "../badgeSelect.ts"), "utf8");
    expect(src).not.toMatch(/readListingSpans|passportStore|\.supabase/);
    const route = fs.readFileSync(path.resolve(__dirname, "../../../app/api/cron/kbeauty-badge/route.ts"), "utf8");
    expect(route).toMatch(/readLaneDays\(NODES\.map\(\(n\) => n\.key\)\)/);
    expect(route).not.toMatch(/readListingSpans/);
  });
});
